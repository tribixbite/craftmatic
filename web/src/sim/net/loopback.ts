/**
 * An in-process channel pair for the game protocol (docs/sim-next-gen.md P2): what the server and the client say
 * to each other, delivered after a fixed DELAY in ticks and dropped at a seeded LOSS rate, so the replication can
 * be tested against a bad network deterministically. Messages are copied through their wire text on the way
 * (`core/wire.ts`: JSON keeping -0, NaN and Infinity exact; nothing is shared between the two ends).
 *
 * The pair keeps its own clock: `advance()` moves it one tick and delivers every message due by then, in the order
 * sent. Nothing is delivered between calls, so a test decides exactly when each end hears the other.
 */
import type { Transport } from './protocol.js';
import { fromWire, toWire } from '../core/wire.js';

/** Loopback options: delay in ticks each way (default 0: delivered at the next `advance`), loss 0..1, rng seed. */
export interface LoopbackOptions { delayTicks?: number; loss?: number; seed?: number }

/** A deterministic random source in [0, 1) (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A connected pair: `server` is the server's end, `client` the client's; `advance` delivers what is due. */
export interface LoopbackPair {
  server: Transport;
  client: Transport;
  /** Move the clock one tick and deliver every message due. */
  advance(): void;
  /** Messages sent / dropped so far (both directions). */
  readonly stats: { sent: number; dropped: number };
}

/** Make a loopback pair. */
export function loopbackPair(options: LoopbackOptions = {}): LoopbackPair {
  const delay = Math.max(0, Math.floor(options.delayTicks ?? 0));
  const loss = Math.min(1, Math.max(0, options.loss ?? 0));
  const rand = mulberry32(options.seed ?? 1);
  let now = 0;
  const stats = { sent: 0, dropped: 0 };
  /** Messages in flight: due tick, the receiving end, the text. */
  const flight: Array<{ due: number; to: End; text: string }> = [];
  class End implements Transport {
    peer!: End;
    closed = false;
    readonly handlers: Array<(m: unknown) => void> = [];
    send(m: unknown): void {
      if (this.closed || this.peer.closed) return;
      stats.sent++;
      if (loss > 0 && rand() < loss) { stats.dropped++; return; }
      flight.push({ due: now + 1 + delay, to: this.peer, text: toWire(m) });
    }
    onMessage(fn: (m: unknown) => void): void { this.handlers.push(fn); }
    close(): void { this.closed = true; }
  }
  const server = new End(), client = new End();
  server.peer = client; client.peer = server;
  return {
    server, client, stats,
    advance(): void {
      now++;
      const due = flight.filter(f => f.due <= now);
      for (let i = flight.length - 1; i >= 0; i--) if (flight[i]!.due <= now) flight.splice(i, 1);
      for (const f of due) if (!f.to.closed) for (const h of f.to.handlers) h(fromWire(f.text));
    },
  };
}
