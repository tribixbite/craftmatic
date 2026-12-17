/**
 * The game server (docs/sim-next-gen.md §3.8, P2): the authoritative world. It owns a `Simulation`, admits clients
 * over any `Transport`, feeds each client's player from its INPUTS (intents, never positions: D12), ticks the world
 * and streams what every tick changed (core/journal.ts) to each client until the client acknowledges it.
 *
 * Per tick (`tickSync` / `tick`): the input phase (at most ONE queued input per client per tick, validated), the
 * world's tick, then one `snap` per client with every journal after its last acknowledged tick. A client more than
 * `MAX_BACKLOG_TICKS` behind gets a `resync` (a whole save) instead, so a stalled client costs bounded memory.
 *
 * Not yet: interest management (every client gets the whole world, # TODO(net-interest)), taps / holds / forms as
 * input actions (# TODO(net-actions): the server re-does each pick from the ray, input/touch.ts), resuming a player
 * by token, a wall-clock pump (the caller ticks).
 */
import { PROTOCOL, type ClientMessage, type PlayerInput, type ServerMessage, type Transport } from '../net/protocol.js';
import { recordJournal, type TickJournal } from '../core/journal.js';
import { saveWorld } from '../core/save.js';
import { FLAT_GROUND_Y } from '../world/voxel-world.js';
import type { Simulation } from '../core/simulation.js';
import type { SimEntity } from '../entity/entity.js';
import type { Vec3 } from '../core/vec.js';

/** Unacknowledged ticks a client may fall behind before it is resynced with a whole save (2 s). */
export const MAX_BACKLOG_TICKS = 40;
/** Ticks before a resync the client has not acknowledged is sent again (a lost whole save must not stall it). */
export const RESYNC_RETRY_TICKS = 10;
/** Inputs a client may have queued; a newer one past this is dropped (input rate is the only "speed" a client has). */
export const MAX_QUEUED_INPUTS = 8;

/** Server options: where a new player stands. */
export interface GameServerOptions { spawnAt?: Vec3 }

/** One connected client. */
interface Session {
  transport: Transport;
  player: SimEntity | undefined;
  /** The last tick the client said it holds. */
  ackTick: number;
  /** Journals after `ackTick` (oldest first). */
  backlog: TickJournal[];
  queue: PlayerInput[];
  /** The highest input seq queued (an older resend is ignored) and the last one APPLIED (sent back as `ackSeq`). */
  queuedSeq: number;
  appliedSeq: number;
  /** The tick of the last whole save sent (welcome or resync), and when it was sent: until the client acknowledges a
   *  tick at or past it, the save is sent again every `RESYNC_RETRY_TICKS`. */
  saveTick: number;
  saveSentAt: number;
}

/** A finite number clamped to [lo, hi] (anything else is `fallback`). */
const clampNum = (v: unknown, lo: number, hi: number, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

/** The authoritative world and its clients. */
export class GameServer {
  private readonly sessions: Session[] = [];

  constructor(readonly sim: Simulation, private readonly options: GameServerOptions = {}) {
    recordJournal(sim).onSealed(j => { for (const s of this.sessions) if (s.player) s.backlog.push(j); });
  }

  /** Admit a client: it must say `hello` before anything else it sends is read. */
  connect(transport: Transport): void {
    const s: Session = { transport, player: undefined, ackTick: -1, backlog: [], queue: [], queuedSeq: 0, appliedSeq: 0, saveTick: 0, saveSentAt: 0 };
    this.sessions.push(s);
    transport.onMessage(m => this.receive(s, m as ClientMessage));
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
    this.send(s, kind === 'welcome' ? { t: 'welcome', protocol: PROTOCOL, playerId: s.player!.id, save } : { t: 'resync', save });
  }

  private receive(s: Session, m: ClientMessage): void {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      if (m.protocol !== PROTOCOL) { this.send(s, { t: 'refused', reason: `protocol ${String(m.protocol)} (server speaks ${PROTOCOL})` }); return; }
      // A repeated hello is a client whose welcome was lost: it gets the world again, as the same player.
      if (!s.player) s.player = this.sim.addPlayer(String(m.name ?? 'Player').slice(0, 32), this.options.spawnAt ?? { x: 0.5, y: FLAT_GROUND_Y, z: 0.5 });
      this.sendSave(s, 'welcome');
      return;
    }
    if (!s.player) return;
    if (m.t === 'ack') {
      if (typeof m.tick !== 'number' || m.tick <= s.ackTick) return;
      s.ackTick = m.tick;
      s.backlog = s.backlog.filter(j => j.tick > s.ackTick);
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

  /** The input phase: each client's next queued input becomes its player's held controls and look. */
  private applyInputs(): void {
    for (const s of this.sessions) {
      const i = s.queue.shift();
      if (!i || !s.player?.valid) continue;
      this.sim.controls.set(s.player.id, {
        forward: clampNum(i.forward, -1, 1), strafe: clampNum(i.strafe, -1, 1),
        jump: i.jump === true, sneak: i.sneak === true, sprint: i.sprint === true, autoJump: i.autoJump === true,
      });
      s.player.rotation = { x: clampNum(i.pitch, -90, 90, s.player.rotation.x), y: clampNum(i.yaw, -1e6, 1e6, s.player.rotation.y) };
      s.appliedSeq = i.seq;
    }
  }

  /** After the world's tick: one snap per client, or a resync for a client too far behind. */
  private sendSnaps(): void {
    for (const s of this.sessions) {
      if (!s.player) continue;
      const now = this.sim.engine.tick;
      if (s.backlog.length > MAX_BACKLOG_TICKS) { this.sendSave(s, 'resync'); continue; }
      // The last whole save not yet acknowledged and old enough to have been lost: send the world again.
      if (s.ackTick < s.saveTick && now - s.saveSentAt >= RESYNC_RETRY_TICKS) { this.sendSave(s, 'resync'); continue; }
      this.send(s, { t: 'snap', tick: this.sim.engine.tick, ackSeq: s.appliedSeq, journals: s.backlog });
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
