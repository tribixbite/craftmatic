/**
 * The walker's JOIN mode (docs/sim-next-gen.md increment 9, SIM-07): the page's player is a client of a REMOTE world
 * server (`scripts/world-server.ts`) over a WebSocket, instead of a world this thread hosts. `AddonSimSession`
 * (addon-sim-worker.ts) hands every page message to this session between a `join` and a `leave`.
 *
 * - The page's input is sampled into one `PlayerInput` a tick by the SAME `InputSampler` the hosted session uses,
 *   numbered and resent by the `GameClient` until the server acknowledges it.
 * - Every `SimFrame` is built from the client's REPLICA (moved only by the server's tick journals) and its
 *   `PlayerView` (script camera, slot, HUD lines): the own player at its PREDICTED position (D13), every other entity
 *   - figures, cars, other players - INTERPOLATED `INTERP_DELAY_TICKS` behind the newest snap on a wall-clock
 *   `RenderClock` (sim/runtime/interp.ts), so snaps that arrive irregularly over the socket do not stutter.
 * - The sneak latch (the phone's toggle button) is kept on the client by the server's own `ControlState` logic over
 *   the same inputs, so the HUD's button and the eye height do not wait for a round trip.
 * - The welcome's world record (`placementOfInfo`) gives the placement the page draws the pack in.
 *
 * Refused here, each with a status line, because only a world this thread hosts has them: the invariants (they
 * judge the SERVER's world; `violations` stays empty), the phone client model (`ClientView`: the frames carry no
 * `drawn`, the page draws the script camera as asked - # TODO(net-client-view)), teleport and respawn (inputs are
 * intents, D12: the server owns the position), scenario steps, fast-forward and pause (the server's clock runs the
 * world for every client), free-fly (a server grants it; `world-server.ts` does not), form answers (# TODO(net-forms):
 * a form's text arrives as a HUD line) and the unmodelled-API ranking (the server's own record).
 */
import { readAddon } from '../sim/pack/pack.js';
import { readCraftmaticPack, type CraftmaticPack } from '../sim/adapters/craftmatic/pack-facts.js';
import { placementOfInfo } from '../sim/adapters/craftmatic/placement-info.js';
import { GameClient } from '../sim/runtime/client.js';
import { INTERP_DELAY_TICKS, RenderClock } from '../sim/runtime/interp.js';
import { clientViewport } from '../sim/runtime/actions.js';
import { socketTransport, type SocketLike } from '../sim/net/websocket.js';
import { ControlState } from '../sim/input/controls.js';
import { screenPick } from '../sim/input/screen.js';
import { clientProfile, type ClientProfileName } from '../sim/client/camera.js';
import { FrameTracker, InputSampler, frameCamera, simLineOf } from './addon-sim-frame.js';
import {
  SIM_TICK_MS,
  type EntityPose, type PageToWorker, type ReadyInfo, type SimFrame, type SimHooks, type WalkerInput, type WorkerToPage,
} from './addon-sim-client.js';

/**
 * How long a join waits for the welcome, ms. The welcome is a whole-world save: restoring 10261 takes a Node client
 * about a second (test/sim-ws.test.ts) and a phone several times that; the server re-sends a lost one after 2 s.
 */
export const JOIN_TIMEOUT_MS = 30_000;
/** How often a waiting join resends its hello and looks for the welcome, ms (one game tick). */
const JOIN_POLL_MS = SIM_TICK_MS;

/**
 * The client-side modules a joined session consumes: drags, taps and the sneak toggle ride on inputs the SERVER
 * routes and picks with the same modules; the phone client model does not run on a replica yet.
 */
const JOINED_HOOKS: SimHooks = { clientCamera: false, drag: true, tapScreen: true, sneakToggle: true };

/** The id the client-side sneak latch keys its one player by. */
const SELF = 'self';

/** Options shared with the hosted session (`SessionOptions`, addon-sim-worker.ts). */
export interface RemoteSessionOptions { inline?: boolean; clock?: boolean }

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

/** A client of a remote world server, drawing frames for the walker page. */
export class RemoteSimSession {
  /** The server's address. */
  url = '';
  /** The player's name on the server. */
  name = '';
  /** The page player's game client (null before the join and after `dispose`). */
  client: GameClient | null = null;
  pack: CraftmaticPack | null = null;
  readonly hooks: SimHooks = JOINED_HOOKS;
  private ws: SocketLike | null = null;
  private closed = false;
  private disposed = false;
  private readonly sampler = new InputSampler();
  private readonly tracker = new FrameTracker();
  private readonly clock = new RenderClock();
  /** The client-side sneak latch: `ControlState` over the inputs sent, as the server latches them. */
  private readonly latch = new ControlState();
  /** The page's input seq each sampled input carried, by the client's input seq (pruned as acknowledged). */
  private readonly pageSeqOf = new Map<number, number>();
  private ackedPageSeq = 0;
  private flyRefused = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private pumping = false;
  private tickMs = 0;

  constructor(private readonly post: (m: WorkerToPage) => void, private readonly options: RemoteSessionOptions = {}) {}

  /**
   * Connect to `url` with the pack's bytes and wait for the welcome. Throws, naming the reason, when the URL is not a
   * WebSocket address, the runtime has no WebSocket, the bytes are not a craftmatic pack, the server refuses the
   * client, closes the socket, sends a world this pack cannot load or no placement record, or no welcome comes in
   * `JOIN_TIMEOUT_MS`.
   */
  async join(bytes: ArrayBuffer | Uint8Array, url: string, name: string, profile: ClientProfileName = 'pixel'): Promise<ReadyInfo> {
    if (!/^wss?:\/\//i.test(url)) throw new Error(`Join: "${url}" is not a WebSocket address (ws:// or wss://).`);
    if (typeof WebSocket === 'undefined') throw new Error('Join: this runtime has no WebSocket.');
    const addon = await readAddon(bytes, 'walker');
    const pack = readCraftmaticPack(addon);
    if (!pack) throw new Error('Join: not a craftmatic pack (no scripts/placement.js with a CONFIG literal).');
    this.url = url; this.name = name; this.pack = pack;
    this.post({ type: 'status', text: `Joining ${url} as ${name}…`, kind: 'info' });
    const ws = new WebSocket(url) as unknown as SocketLike;
    this.ws = ws;
    ws.addEventListener('close', () => { this.closed = true; });
    const client = new GameClient(socketTransport(ws), [addon], {
      name, interpolate: true,
      // A new world (the welcome, or a resync): the page is sent every block of the own player's dimension again and
      // the render clock starts over at the new world's tick. (The welcome names the player before it is loaded.)
      onWorld: r => {
        const pid = this.client?.playerId;
        this.tracker.reset(); this.clock.reset();
        this.tracker.watch(r.engine.dimension((pid ? r.engine.entities.get(pid)?.dimension : undefined) ?? 'overworld'));
      },
    });
    this.client = client;
    const t0 = performance.now();
    while (!client.replica) {
      if (this.disposed) throw new Error('Join: cancelled.');
      if (client.refused) throw new Error(`Join: ${url} refused this client: ${client.refused}`);
      if (client.failed) throw new Error(`Join: the world ${url} sent cannot be loaded with this pack: ${client.failed}`);
      if (this.closed) throw new Error(`Join: ${url} closed the connection (is bun scripts/world-server.ts running there?).`);
      if (performance.now() - t0 > JOIN_TIMEOUT_MS) throw new Error(`Join: no welcome from ${url} in ${JOIN_TIMEOUT_MS / 1000} s.`);
      client.update();
      await sleep(JOIN_POLL_MS);
    }
    const placed = placementOfInfo(client.info);
    if (typeof placed === 'string') throw new Error(`Join: ${placed}.`);
    const me = client.replica.engine.entities.get(client.playerId!);
    if (!me) throw new Error(`Join: the welcome from ${url} does not hold this client's player.`);
    this.post({
      type: 'status', kind: 'success',
      text: `Joined ${url} as ${name}: ${placed.label || 'the placed pack'} at ${placed.sizePct} percent, turn ${placed.rotation}. Other entities are drawn ${INTERP_DELAY_TICKS} ticks behind the newest snap; the invariants, the phone client model, teleport, respawn, scenario steps, fast-forward, pause, free-fly and forms are the host's and are refused here.`,
    });
    return {
      anchor: { ...placed.anchor }, from: { ...placed.from }, to: { ...placed.to }, sizePct: placed.sizePct, rotation: placed.rotation, playerId: me.id,
      vehicleTypes: [...pack.vehicleTypes], nativeMountTypes: [...pack.nativeMountTypes], hooks: this.hooks, client: clientProfile(profile),
      inline: !!this.options.inline, joined: { url, name },
    };
  }

  /** A message from the page while joined (`load`, `join` and `leave` are the router's). */
  async receive(m: PageToWorker): Promise<void> {
    switch (m.type) {
      case 'input': this.setInput(m.input); break;
      case 'teleport': this.refuse('Teleport', 'the server owns the player\'s position (inputs are intents, D12)'); break;
      case 'respawn': this.refuse('Respawn', 'the server owns the player\'s position (inputs are intents, D12)'); break;
      case 'pause': if (m.on) this.refuse('Pause', 'the server\'s clock runs the world for every client'); break;
      case 'fastForward': this.refuse('Fast-forward', 'the server\'s clock runs the world for every client'); break;
      case 'formAnswer': this.refuse('A form answer', 'forms are not sent over the wire yet (TODO(net-forms))'); break;
      case 'runStep':
        this.post({ type: 'stepDone', id: m.id, ok: false, error: `refused when joined to ${this.url}: scenario steps run on a world this page hosts`, notes: [], state: {} });
        break;
      default: break;
    }
  }

  private refuse(what: string, why: string): void {
    this.post({ type: 'status', text: `${what} is refused when joined to ${this.url}: ${why}. Leave to host the world here.`, kind: 'error' });
  }

  /** The page's latest input (free-fly is stripped: a server grants it, and this one is not asked). */
  setInput(i: WalkerInput): void {
    if (i.fly) {
      if (!this.flyRefused) this.refuse('Free-fly', 'a server grants it, and world-server.ts does not');
      this.flyRefused = true;
      i = { ...i, fly: false };
    } else this.flyRefused = false;
    this.sampler.set(i, !!this.client?.replica);
  }

  /** One frame: this tick's input sampled and sent, then the frame read from the replica at the render time. */
  async tick(): Promise<SimFrame> {
    const c = this.client;
    if (this.closed) throw new Error(`${this.url} closed the connection: Leave to host the world here, or Join again.`);
    if (!c?.replica || !c.playerId) throw new Error('not joined');
    const t0 = performance.now();
    const input = this.sampler.sample();
    if (input.sneakMode && this.latch.sneakMode(SELF) !== input.sneakMode) this.latch.setSneakMode(SELF, input.sneakMode);
    this.latch.set(SELF, { sneak: input.sneak === true });
    c.sendInput(input);
    this.pageSeqOf.set(c.sentSeq, this.sampler.input.seq);
    for (const [k, v] of this.pageSeqOf) if (k <= c.ackSeq) { this.ackedPageSeq = Math.max(this.ackedPageSeq, v); this.pageSeqOf.delete(k); }
    const frame = this.frame(c, t0);
    this.tickMs = performance.now() - t0;
    frame.ms = Math.round(this.tickMs * 100) / 100;
    return frame;
  }

  /** The frame the page draws now. */
  private frame(c: GameClient, now: number): SimFrame {
    const engine = c.replica!.engine;
    const me = engine.entities.get(c.playerId!);
    if (!me?.valid) throw new Error(`${this.url} removed this client's player.`);
    const renderTick = this.clock.advance(now, c.latestPoseTick);
    const entities: EntityPose[] = [];
    const ids = new Set<string>();
    for (const d of c.drawnEntities(renderTick)) {
      if (d.dimension !== me.dimension) continue;
      ids.add(d.id);
      const pose: EntityPose = { id: d.id, typeId: d.typeId, x: d.x, y: d.y, z: d.z, yaw: d.yaw, pitch: d.pitch, scale: d.scale, riding: d.riding };
      entities.push(this.tracker.withProps(pose, engine.entities.get(d.id)?.properties));
    }
    const removed = this.tracker.removedSince(ids);
    const self = c.predictedSelf()?.location ?? me.location;
    const aimed = screenPick(engine, me, { x: 0, y: 0 }, clientViewport(this.sampler.viewport, false), c.camera);
    const frame: SimFrame = {
      tick: engine.tick, seq: this.ackedPageSeq, ms: 0, renderTick,
      player: {
        x: self.x, y: self.y, z: self.z, yaw: me.rotation.y, pitch: me.rotation.x, onGround: me.onGround,
        sneaking: this.latch.get(SELF).sneak, flying: me.flying, riding: me.ridingOn?.id ?? null, slot: c.slot,
      },
      camera: frameCamera(c.camera),
      aim: aimed.entity ? { id: aimed.entity.id, typeId: aimed.entity.typeId, distance: aimed.distance ?? 0 } : null,
      entities, removed, lines: c.takeLines().map(simLineOf),
      violations: [], unmodelled: [],
    };
    if (this.tracker.hasBlocks) frame.blocks = this.tracker.blockChanges(engine.dimension(me.dimension));
    return frame;
  }

  /** Post one frame every game tick of wall time (the render clock interpolates; there is no catching up to do). */
  startClock(): void {
    this.stopClock();
    this.timer = setInterval(() => { void this.pump(); }, SIM_TICK_MS);
  }

  private stopClock(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private async pump(): Promise<void> {
    if (this.pumping || this.disposed) return;
    this.pumping = true;
    try {
      this.post({ type: 'frame', frame: await this.tick() });
    } catch (e) {
      this.post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
      this.stopClock();
    } finally { this.pumping = false; }
  }

  /** Leave: the clock stops and the socket closes (the server drops the player). */
  dispose(): void {
    this.disposed = true;
    this.stopClock();
    this.ws?.close();
    this.ws = null;
    this.client = null;
  }
}
