/**
 * The game client (docs/sim-next-gen.md §3.8, P2): a REPLICA of the server's world, built from its `welcome` save
 * and moved forward only by the tick journals the server streams (core/journal.ts `applyJournal`); it runs no
 * scripts and no systems of its own. It sends its player's inputs, numbered, and resends every one the server has
 * not yet acknowledged, so a lost message costs only a later arrival.
 *
 * Own-player PREDICTION (D13): the client walks a detached copy of its own player ahead of the server - each sampled
 * input is applied at once through the SAME step the server's players system runs (`walkPlayerTick`) over the
 * replica's blocks. When a snap acknowledges input k, the server's player (now in the replica) is compared with what
 * the client predicted for k (`corrections` counts the disagreements), then the copy is rebased on it and every
 * input after k is replayed. A riding or flying player is not predicted (the server state is drawn). The auto-jump
 * decision the server carries between ticks is not replicated: a prediction with auto-jump on can disagree at a
 * jump (# TODO(net-predict-autojump)).
 *
 * The own player's SCREEN state arrives beside each journal (`PlayerView`): the script camera, the hotbar slot and
 * the HUD lines, applied with the journal of the same tick, so a line is taken exactly once however often its snap
 * is resent. Taps, holds and slots ride on the inputs (`PlayerInput`), picked on the server.
 *
 * Other entities are INTERPOLATED (D13, runtime/interp.ts) when the client is built with `interpolate`: the poses of
 * each replica tick are kept, and `drawnEntities(renderTick)` draws every entity but the own player between the two
 * ticks around a render time a `RenderClock` holds `INTERP_DELAY_TICKS` behind the newest snap.
 *
 * Not yet: form answers over the wire (# TODO(net-forms)).
 */
import {
  PROTOCOL, controlsOfInput, dragOfInput, lookOfInput,
  type CameraView, type ClientMessage, type HudLine, type PlayerInput, type ServerMessage, type Transport, type WorldInfo,
} from '../net/protocol.js';
import { PoseHistory, type PoseSample } from './interp.js';
import { applyJournal } from '../core/journal.js';
import { worldDigest } from '../core/digest.js';
import { restoreWorld, type RestoreOptions, type WorldSave } from '../core/save.js';
import type { Simulation } from '../core/simulation.js';
import { SimEntity } from '../entity/entity.js';
import { walkPlayerTick } from '../physics/player-systems.js';
import type { Vec3 } from '../core/vec.js';
import type { Addon } from '../pack/pack.js';

/**
 * Client options: the player's name, how a replica is built (terrain must match the server's: D9), a hook called
 * with each new replica (a welcome or a resync: the caller that draws the world starts over from it), and whether
 * to keep each tick's poses for `drawnEntities` (`interpolate`: a client that draws other entities; off, a replica
 * tick costs nothing more - the walker's hosted mode draws the replica as it is).
 */
export interface GameClientOptions { name?: string; restore?: Omit<RestoreOptions, 'scripts'>; onWorld?: (replica: Simulation) => void; interpolate?: boolean }

/** A connected client and its replica. */
export class GameClient {
  /** The replica world (undefined until the `welcome`). */
  replica: Simulation | undefined;
  /** The player this client plays. */
  playerId: string | undefined;
  /** The last input seq the server applied. */
  ackSeq = 0;
  /** Why the server refused this client, if it did. */
  refused: string | undefined;
  /**
   * Why a whole-world save from the server could not be loaded (a pack the save names was not supplied - another
   * pack than the server's - or a save this build cannot read). Set once; the client then stops asking for a world.
   */
  failed: string | undefined;
  /** What the host said about the world in its welcome (`WorldInfo`), if anything. */
  info: WorldInfo | undefined;
  /** Whole-world saves received (the welcome counts as the first). */
  resyncs = 0;
  /** Acknowledged inputs whose prediction was checked against the server, and how many disagreed. */
  predictionsChecked = 0;
  corrections = 0;
  /** Server digests compared with the replica at the same tick (a server sent with `digests`), and how many differed. */
  digestsChecked = 0;
  digestMismatches = 0;
  /** The own player's script camera (`{ tick }` alone: its own view) and hotbar slot, as of the replica's tick. */
  camera: CameraView = { tick: 0 };
  slot = 0;
  /** HUD lines received and not yet taken (`takeLines`). */
  private lines: HudLine[] = [];
  private seq = 0;
  private unacked: PlayerInput[] = [];
  /** The detached copy of the own player walked ahead of the server (undefined: not predicting). */
  private predictor: SimEntity | undefined;
  /** What the client predicted after each unacknowledged input: location and velocity. */
  private readonly predicted = new Map<number, { location: Vec3; velocity: Vec3 }>();
  /** Each recent replica tick's entity poses (`interpolate` only). */
  private readonly poses: PoseHistory | undefined;

  constructor(private readonly transport: Transport, private readonly addons: readonly Addon[], private readonly options: GameClientOptions = {}) {
    if (options.interpolate) this.poses = new PoseHistory();
    transport.onMessage(m => this.receive(m as ServerMessage));
    this.hello();
  }

  /** The seq of the last input sampled (`sendInput`), 0 before any. */
  get sentSeq(): number { return this.seq; }

  /** The replica's tick (-1 before the welcome). */
  get tick(): number { return this.replica?.engine.tick ?? -1; }

  private send(m: ClientMessage): void { this.transport.send(m); }

  /** Say hello (again, until a welcome or a refusal arrives: a lost hello or welcome must not leave it waiting). */
  private hello(): void { this.send({ t: 'hello', protocol: PROTOCOL, name: this.options.name ?? 'Player' }); }

  /** Load a whole-world save as the replica; false (with `failed` set) when it cannot be loaded. */
  private adopt(save: WorldSave): boolean {
    let replica: Simulation;
    try { replica = restoreWorld(save, this.addons, { ...this.options.restore, scripts: false }); } catch (e) {
      this.failed = e instanceof Error ? e.message : String(e);
      return false;
    }
    this.replica = replica;
    this.resyncs++;
    // A new world: the drawn history starts over from its first tick.
    this.poses?.clear();
    this.poses?.record(this.replica.engine.tick, this.replica.engine.entities.values());
    this.options.onWorld?.(this.replica);
    return true;
  }

  /** The HUD lines that arrived since the last call, oldest first. */
  takeLines(): HudLine[] { return this.lines.splice(0); }

  private receive(m: ServerMessage): void {
    if (!m || typeof m !== 'object' || this.failed) return;
    if (m.t === 'refused') { this.refused = m.reason; return; }
    if (m.t === 'welcome') { this.playerId = m.playerId; if (m.info) this.info = m.info; if (this.replica && m.save.tick <= this.tick) return; if (this.adopt(m.save)) this.send({ t: 'ack', tick: this.tick }); return; }
    if (m.t === 'resync') { if (this.replica && m.save.tick <= this.tick) return; if (this.adopt(m.save)) this.send({ t: 'ack', tick: this.tick }); return; }
    if (m.t !== 'snap' || !this.replica) return;
    // Journals in tick order; one already held is skipped, a gap stops (the next snap, or a resync, fills it).
    const views = new Map((m.views ?? []).map(v => [v.tick, v]));
    for (const j of [...m.journals].sort((a, b) => a.tick - b.tick)) {
      if (j.tick <= this.tick) continue;
      if (j.tick !== this.tick + 1) break;
      applyJournal(this.replica, j);
      this.poses?.record(this.tick, this.replica.engine.entities.values());
      const v = views.get(j.tick);
      if (v) { this.camera = v.camera; this.slot = v.slot; this.lines.push(...v.lines); }
    }
    if (m.digest && this.tick === m.tick) {
      this.digestsChecked++;
      if (worldDigest(this.replica.engine) !== m.digest) this.digestMismatches++;
    }
    if (m.ackSeq > this.ackSeq && this.tick === m.tick) {
      this.ackSeq = m.ackSeq;
      this.unacked = this.unacked.filter(i => i.seq > this.ackSeq);
      this.reconcile();
    }
    this.send({ t: 'ack', tick: this.tick });
  }

  /** Sample one tick of input: numbered, kept until acknowledged, sent with every unacknowledged one, and predicted. */
  sendInput(input: Omit<PlayerInput, 'seq'>): void {
    if (!this.replica && !this.refused && !this.failed) this.hello();
    const i = { ...input, seq: ++this.seq };
    this.unacked.push(i);
    this.send({ t: 'input', inputs: this.unacked });
    if (!this.predictor) this.rebase();
    this.predict(i);
  }

  /** The own player as the server has it in the replica (undefined before the welcome). */
  private self(): SimEntity | undefined { return this.playerId ? this.replica?.engine.entities.get(this.playerId) : undefined; }

  /** Start the predicting copy over from the server's player (none while it rides, flies or is absent). */
  private rebase(): void {
    const me = this.self();
    if (!me?.valid || me.ridingOn || me.flying) { this.predictor = undefined; return; }
    const c = new SimEntity(me.typeId, me.dimension, me.location, me.spawnTick, undefined, true, me.id);
    c.rotation = { ...me.rotation }; c.velocity = { ...me.velocity }; c.onGround = me.onGround;
    for (const [k, v] of me.effects) c.effects.set(k, { ...v });
    this.predictor = c;
  }

  /** Walk the copy one tick under an input, as the server will, and remember where it ended. */
  private predict(i: PlayerInput): void {
    const c = this.predictor, replica = this.replica;
    if (!c || !replica) return;
    c.rotation = lookOfInput(i, c.rotation);
    // A walking player's drag turns its look (the drag router's own-view case); a seat's other routings are never
    // predicted, as a riding player is not.
    const d = dragOfInput(i);
    if (d) c.rotation = { x: Math.max(-90, Math.min(90, c.rotation.x + d.pitch)), y: c.rotation.y + d.yaw };
    walkPlayerTick(replica.engine.dimension(c.dimension), c, controlsOfInput(i), false);
    this.predicted.set(i.seq, { location: { ...c.location }, velocity: { ...c.velocity } });
  }

  /** Check the acknowledged input's prediction against the server, rebase, replay the inputs after it. */
  private reconcile(): void {
    const me = this.self(), was = this.predicted.get(this.ackSeq);
    if (me && was) {
      this.predictionsChecked++;
      const same = (a: Vec3, b: Vec3): boolean => a.x === b.x && a.y === b.y && a.z === b.z;
      if (!same(was.location, me.location) || !same(was.velocity, me.velocity)) this.corrections++;
    }
    for (const k of [...this.predicted.keys()]) if (k <= this.ackSeq) this.predicted.delete(k);
    this.rebase();
    for (const i of this.unacked) this.predict(i);
  }

  /** Where the client draws its own player: the prediction, or the server's state when it is not predicting. */
  predictedSelf(): { location: Vec3; velocity: Vec3 } | undefined {
    const c = this.predictor ?? this.self();
    return c ? { location: { ...c.location }, velocity: { ...c.velocity } } : undefined;
  }

  /** The newest replica tick whose poses are held for drawing (-1: none, or `interpolate` is off). */
  get latestPoseTick(): number { return this.poses?.latestTick ?? -1; }

  /**
   * Every entity but the own player as drawn at `renderTick` (fractional replica ticks, from a `RenderClock`):
   * interpolated between the two replica ticks around it (runtime/interp.ts). Throws on a client built without
   * `interpolate` - drawing the bare replica instead would hide the missing option.
   */
  drawnEntities(renderTick: number): PoseSample[] {
    if (!this.poses) throw new Error('GameClient.drawnEntities: this client keeps no poses (construct it with { interpolate: true })');
    return this.poses.drawn(renderTick).filter(p => p.id !== this.playerId);
  }

  /** Resend unacknowledged inputs (call once a frame when no new input was sampled; a lost message is retried). */
  update(): void {
    if (!this.replica && !this.refused && !this.failed) this.hello();
    if (this.unacked.length) this.send({ t: 'input', inputs: this.unacked });
  }
}
