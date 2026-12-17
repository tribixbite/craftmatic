/**
 * The game client (docs/sim-next-gen.md §3.8, P2): a REPLICA of the server's world, built from its `welcome` save
 * and moved forward only by the tick journals the server streams (core/journal.ts `applyJournal`); it runs no
 * scripts and no systems of its own. It sends its player's inputs, numbered, and resends every one the server has
 * not yet acknowledged, so a lost message costs only a later arrival.
 *
 * Not yet: own-player prediction (D13: unacknowledged inputs replayed through `tickPlayer` over the replica's
 * collision, # TODO(net-predict)), interpolation of other entities between snaps (# TODO(net-interp)), taps,
 * holds and form answers (# TODO(net-actions)).
 */
import { PROTOCOL, type ClientMessage, type PlayerInput, type ServerMessage, type Transport } from '../net/protocol.js';
import { applyJournal } from '../core/journal.js';
import { restoreWorld, type RestoreOptions, type WorldSave } from '../core/save.js';
import type { Simulation } from '../core/simulation.js';
import type { Addon } from '../pack/pack.js';

/** Client options: the player's name and how a replica is built (terrain must match the server's: D9). */
export interface GameClientOptions { name?: string; restore?: Omit<RestoreOptions, 'scripts'> }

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
  /** Whole-world saves received (the welcome counts as the first). */
  resyncs = 0;
  private seq = 0;
  private unacked: PlayerInput[] = [];

  constructor(private readonly transport: Transport, private readonly addons: readonly Addon[], private readonly options: GameClientOptions = {}) {
    transport.onMessage(m => this.receive(m as ServerMessage));
    this.hello();
  }

  /** The replica's tick (-1 before the welcome). */
  get tick(): number { return this.replica?.engine.tick ?? -1; }

  private send(m: ClientMessage): void { this.transport.send(m); }

  /** Say hello (again, until a welcome or a refusal arrives: a lost hello or welcome must not leave it waiting). */
  private hello(): void { this.send({ t: 'hello', protocol: PROTOCOL, name: this.options.name ?? 'Player' }); }

  private adopt(save: WorldSave): void {
    this.replica = restoreWorld(save, this.addons, { ...this.options.restore, scripts: false });
    this.resyncs++;
  }

  private receive(m: ServerMessage): void {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'refused') { this.refused = m.reason; return; }
    if (m.t === 'welcome') { if (this.replica && m.save.tick <= this.tick) return; this.playerId = m.playerId; this.adopt(m.save); this.send({ t: 'ack', tick: this.tick }); return; }
    if (m.t === 'resync') { if (this.replica && m.save.tick <= this.tick) return; this.adopt(m.save); this.send({ t: 'ack', tick: this.tick }); return; }
    if (m.t !== 'snap' || !this.replica) return;
    // Journals in tick order; one already held is skipped, a gap stops (the next snap, or a resync, fills it).
    for (const j of [...m.journals].sort((a, b) => a.tick - b.tick)) {
      if (j.tick <= this.tick) continue;
      if (j.tick !== this.tick + 1) break;
      applyJournal(this.replica, j);
    }
    if (m.ackSeq > this.ackSeq) {
      this.ackSeq = m.ackSeq;
      this.unacked = this.unacked.filter(i => i.seq > this.ackSeq);
    }
    this.send({ t: 'ack', tick: this.tick });
  }

  /** Sample one tick of input: numbered, kept until acknowledged, sent with every unacknowledged one. */
  sendInput(input: Omit<PlayerInput, 'seq'>): void {
    if (!this.replica && !this.refused) this.hello();
    this.unacked.push({ ...input, seq: ++this.seq });
    this.send({ t: 'input', inputs: this.unacked });
  }

  /** Resend unacknowledged inputs (call once a frame when no new input was sampled; a lost message is retried). */
  update(): void {
    if (!this.replica && !this.refused) this.hello();
    if (this.unacked.length) this.send({ t: 'input', inputs: this.unacked });
  }
}
