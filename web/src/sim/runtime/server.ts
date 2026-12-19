/**
 * The game server (docs/sim-next-gen.md §3.8, P2): the authoritative world. It owns a `Simulation`, admits clients
 * over any `Transport`, feeds each client's player from its INPUTS (intents, never positions: D12), ticks the world
 * and streams what every tick changed (core/journal.ts) to each client until the client acknowledges it.
 *
 * Per tick (`tickSync` / `tick`): the input phase (at most ONE queued input per client per tick, validated), the
 * world's tick, then one `snap` per client with every journal after its last acknowledged tick. A client more than
 * `MAX_BACKLOG_TICKS` behind gets a `resync` (a whole save) instead, so a stalled client costs bounded memory.
 *
 * An input carries the tick's actions too (a tap, a hold, a hotbar slot, look drags): `applyPlayerInput`
 * (runtime/actions.ts) re-does every pick from the ray. Beside each journal a snap carries the client's own
 * `PlayerView` (script camera, slot, the HUD lines for everyone or for that player).
 *
 * Not yet: interest management (every client gets the whole world, # TODO(net-interest)), form answers over the wire
 * (# TODO(net-forms): a host answers its own player's forms directly, the walker does), resuming a player by token,
 * a wall-clock pump (the caller ticks).
 */
import { HUD_LINE_KINDS, PROTOCOL, type CameraView, type ClientMessage, type HudLine, type PlayerInput, type PlayerView, type ServerMessage, type Transport, type WorldInfo } from '../net/protocol.js';
import { applyPlayerInput, type ActionRules } from './actions.js';
import { recordJournal, type TickJournal } from '../core/journal.js';
import { saveWorld } from '../core/save.js';
import { wireCopy } from '../core/wire.js';
import { worldDigest } from '../core/digest.js';
import { FLAT_GROUND_Y } from '../world/voxel-world.js';
import type { Simulation } from '../core/simulation.js';
import type { SimEntity } from '../entity/entity.js';
import type { Vec3 } from '../core/vec.js';

/**
 * Unacknowledged ticks a STALLED client may fall behind (its acknowledgements stopped advancing for as long) before
 * it is resynced with a whole save (2 s). A client that acknowledges but is behind - one that just loaded its welcome
 * while the world ran on - catches up from the journals already on their way; only past `MAX_BACKLOG_HARD_TICKS` is
 * it resynced anyway (it is not keeping up).
 */
export const MAX_BACKLOG_TICKS = 40;
export const MAX_BACKLOG_HARD_TICKS = 160;
/**
 * Ticks before a whole save the client has not acknowledged is sent again (a lost one must not stall it, but loading 10261 takes a client ~1 s: 2 s); each
 * further unacknowledged send doubles the wait, up to `RESYNC_RETRY_MAX_TICKS`. A client still LOADING a save is not
 * a lost one: at a fixed 10 ticks, two Node clients restoring 10261 (~1 s each) got a new save before they had
 * loaded the last, and spiralled (2026-12-18, test/sim-ws.test.ts).
 */
export const RESYNC_RETRY_TICKS = 40;
export const RESYNC_RETRY_MAX_TICKS = 160;
/** Inputs a client may have queued; a newer one past this is dropped (input rate is the only "speed" a client has). */
export const MAX_QUEUED_INPUTS = 8;

/**
 * Server options: where a new player stands, what players may do beyond walking (`ActionRules`), and every how many
 * ticks a snap carries the server's world digest at its tick (a client then proves its replica). A digest is a
 * whole-world hash on BOTH ends - every tick it starved two Node clients of 10261 into a resync spiral (2026-12-18) -
 * so it is a sampled self-check: 0 or absent is off. `info` is sent in every welcome (what the host says about the
 * world: a craftmatic server's placement record).
 */
export interface GameServerOptions extends ActionRules { spawnAt?: Vec3; digestEvery?: number; info?: WorldInfo }

/** One tick's journal and, once the tick has ended, the client's view of it. */
interface Pending { j: TickJournal; view: PlayerView | undefined }

/** One connected client. */
interface Session {
  transport: Transport;
  player: SimEntity | undefined;
  /** The last tick the client said it holds. */
  ackTick: number;
  /** Journals after `ackTick` (oldest first), each with the client's view of its tick. */
  backlog: Pending[];
  queue: PlayerInput[];
  /** The highest input seq queued (an older resend is ignored) and the last one APPLIED (sent back as `ackSeq`). */
  queuedSeq: number;
  appliedSeq: number;
  /** The tick of the last whole save sent (welcome or resync), and when it was sent: until the client acknowledges a
   *  tick at or past it, the save is sent again every `RESYNC_RETRY_TICKS`. */
  saveTick: number;
  saveSentAt: number;
  /** The server tick at which the client's acknowledged tick last advanced. */
  ackAdvancedAt: number;
  /** The kind of the last whole save sent. */
  saveKind: 'welcome' | 'resync';
  /** Whole saves sent since the client last acknowledged one (the retry's backoff). */
  saveSends: number;
  /** A welcome was sent (a player the host admitted gets nothing until its client says hello). */
  welcomed: boolean;
}

/** The authoritative world and its clients. */
export class GameServer {
  private readonly sessions: Session[] = [];
  /** Timeline entries already handed out as HUD lines. */
  private linesSeen: number;

  constructor(readonly sim: Simulation, private readonly options: GameServerOptions = {}) {
    this.linesSeen = sim.engine.timeline.entries.length;
    recordJournal(sim).onSealed(j => { for (const s of this.sessions) if (s.player) s.backlog.push({ j, view: undefined }); });
  }

  /** Admit a client: it must say `hello` before anything else it sends is read. */
  connect(transport: Transport): void {
    const s: Session = { transport, player: undefined, ackTick: -1, backlog: [], queue: [], queuedSeq: 0, appliedSeq: 0, saveTick: 0, saveSentAt: 0, saveSends: 0, saveKind: 'welcome', ackAdvancedAt: 0, welcomed: false };
    this.sessions.push(s);
    transport.onMessage(m => this.receive(s, m as ClientMessage));
  }

  /**
   * Admit a client that plays a player the host already made (the walker's child, placed before anyone connected):
   * its `hello` is answered with the world, as a repeated hello is.
   */
  admit(transport: Transport, player: SimEntity): void {
    this.connect(transport);
    this.sessions[this.sessions.length - 1]!.player = player;
  }

  /** Connected clients (a client that has not said hello yet counts). */
  get clientCount(): number { return this.sessions.length; }

  /**
   * A client went away (its socket closed): its session is dropped and its player leaves the world (riders and
   * mounts let go, as `removeEntity` does). The other clients see the removal in the next journal.
   */
  disconnect(transport: Transport): void {
    const i = this.sessions.findIndex(s => s.transport === transport);
    if (i < 0) return;
    const [s] = this.sessions.splice(i, 1);
    const p = s!.player;
    if (!p) return;
    this.sim.engine.removeEntity(p);
    const k = this.sim.engine.players.indexOf(p);
    if (k >= 0) this.sim.engine.players.splice(k, 1);
  }

  /** The player a client plays (after its `hello`). */
  playerOf(transport: Transport): SimEntity | undefined { return this.sessions.find(s => s.transport === transport)?.player; }

  private send(s: Session, m: ServerMessage): void { s.transport.send(m); }

  /** Send the whole world (a welcome or a resync); journals from here on follow it. */
  private sendSave(s: Session, kind: 'welcome' | 'resync'): void {
    const save = saveWorld(this.sim);
    s.backlog = [];
    s.saveTick = save.tick;
    s.saveSentAt = this.sim.engine.tick;
    s.saveSends++;
    s.saveKind = kind;
    if (kind === 'welcome') s.welcomed = true;
    this.send(s, kind === 'welcome' ? { t: 'welcome', protocol: PROTOCOL, playerId: s.player!.id, save, ...(this.options.info ? { info: this.options.info } : {}) } : { t: 'resync', save });
  }

  private receive(s: Session, m: ClientMessage): void {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      if (m.protocol !== PROTOCOL) { this.send(s, { t: 'refused', reason: `protocol ${String(m.protocol)} (server speaks ${PROTOCOL})` }); return; }
      if (!s.player) s.player = this.sim.addPlayer(String(m.name ?? 'Player').slice(0, 32), this.options.spawnAt ?? { x: 0.5, y: FLAT_GROUND_Y, z: 0.5 });
      // A client repeats its hello until a world arrives. While a welcome is out and unacknowledged the repeats are
      // ignored (the client may still be loading it; the backed-off retry in `sendSnaps` re-sends a lost one).
      if (s.welcomed && s.ackTick < s.saveTick) return;
      this.sendSave(s, 'welcome');
      return;
    }
    if (!s.player) return;
    if (m.t === 'ack') {
      if (typeof m.tick !== 'number' || m.tick <= s.ackTick) return;
      s.ackTick = m.tick;
      s.ackAdvancedAt = this.sim.engine.tick;
      s.backlog = s.backlog.filter(b => b.j.tick > s.ackTick);
      return;
    }
    if (m.t === 'input' && Array.isArray(m.inputs)) {
      for (const i of m.inputs) {
        if (!i || typeof i.seq !== 'number' || i.seq <= s.queuedSeq) continue;
        if (s.queue.length >= MAX_QUEUED_INPUTS) break;
        s.queue.push(i);
        s.queuedSeq = i.seq;
      }
    }
  }

  /** The input phase: each client's next queued input becomes its player's held controls, look and actions. */
  private applyInputs(): void {
    for (const s of this.sessions) {
      const i = s.queue.shift();
      if (!i || !s.player?.valid) continue;
      applyPlayerInput(this.sim, s.player, i, this.options);
      s.appliedSeq = i.seq;
    }
  }

  /** The tick's HUD lines (every new timeline entry of a HUD kind), consumed once per tick. */
  private takeLines(): Array<HudLine & { target?: string }> {
    const entries = this.sim.engine.timeline.entries;
    const out: Array<HudLine & { target?: string }> = [];
    for (; this.linesSeen < entries.length; this.linesSeen++) {
      const e = entries[this.linesSeen]!;
      if (HUD_LINE_KINDS.has(e.kind)) out.push({ tick: e.tick, kind: e.kind, text: e.text, ...(e.source ? { source: e.source } : {}), ...(e.target ? { target: e.target } : {}) });
    }
    return out;
  }

  /** What one player sees this tick: the script camera, the slot, the lines for everyone or for it. */
  private viewOf(p: SimEntity, lines: ReadonlyArray<HudLine & { target?: string }>): PlayerView {
    const st = this.sim.host.playerState(p);
    const camera = wireCopy(st.camera) as CameraView;
    return {
      tick: this.sim.engine.tick, camera, slot: st.selectedSlot,
      lines: lines.filter(l => l.target === undefined || l.target === p.id).map(({ target: _t, ...l }) => l),
    };
  }

  /** After the world's tick: one snap per client, or a resync for a client too far behind. */
  private sendSnaps(): void {
    const lines = this.takeLines();
    const every = this.options.digestEvery ?? 0;
    const digest = every > 0 && this.sim.engine.tick % every === 0 ? worldDigest(this.sim.engine) : undefined;
    for (const s of this.sessions) {
      // The tick that just ended: its journal (sealed in the step) gets this client's view of it.
      if (s.player) for (const b of s.backlog) if (!b.view) b.view = this.viewOf(s.player, lines);
      if (!s.player || !s.welcomed) continue;
      const now = this.sim.engine.tick;
      const loading = s.ackTick < s.saveTick;
      if (!loading) s.saveSends = 0;
      // Too far behind on journals and stalled (or hopelessly behind), and not still loading a save: the world again.
      const stalled = now - s.ackAdvancedAt > MAX_BACKLOG_TICKS;
      if (!loading && (s.backlog.length > MAX_BACKLOG_HARD_TICKS || (stalled && s.backlog.length > MAX_BACKLOG_TICKS))) { this.sendSave(s, 'resync'); continue; }
      // The last whole save not yet acknowledged and old enough to have been lost: send it again, backing off.
      const wait = Math.min(RESYNC_RETRY_MAX_TICKS, RESYNC_RETRY_TICKS * 2 ** Math.max(0, s.saveSends - 1));
      // (A welcome is re-sent as a welcome: a client that lost it does not know its player yet.)
      if (loading && now - s.saveSentAt >= wait) { this.sendSave(s, s.saveKind); continue; }
      const sent = s.backlog.filter(b => b.view);
      this.send(s, { t: 'snap', tick: this.sim.engine.tick, ackSeq: s.appliedSeq, journals: sent.map(b => b.j), views: sent.map(b => b.view!), ...(digest ? { digest } : {}) });
    }
  }

  /** One server tick for worlds whose scripts are synchronous (`SimEngine.stepSync`). */
  tickSync(): void {
    this.applyInputs();
    this.sim.engine.stepSync();
    this.sendSnaps();
  }

  /** One server tick awaiting every script promise (`SimEngine.step`). */
  async tick(): Promise<void> {
    this.applyInputs();
    await this.sim.engine.step();
    this.sendSnaps();
  }
}
