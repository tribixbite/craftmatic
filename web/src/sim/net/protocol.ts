/**
 * The game protocol (docs/sim-next-gen.md §3.8, P2): the messages a `GameClient` and a `GameServer` exchange, the
 * same over the in-process loopback (net/loopback.ts), a Worker and, later, a WebSocket. Every message is plain JSON.
 *
 * This first cut replicates the WHOLE world (no interest management yet, # TODO(net-interest): D15's per-client
 * chunk columns with hysteresis, `chunk` / `forget` messages):
 * - `welcome` carries a whole-world save (`WorldSave`, content referenced by pack uuid);
 * - every server tick sends one `snap` per client carrying EVERY tick journal the client has not acknowledged, so a
 *   lost or late snap costs nothing but bytes (journals are idempotent states, not operations: a re-applied one
 *   changes nothing); a client too far behind gets a `resync` (a fresh save) instead.
 *
 * Inputs are INTENTS (D12, "what the server validates"): stick values, buttons and an absolute look, never a
 * position. A client resends every input the server has not acknowledged (`ackSeq`), oldest first.
 */
import type { WorldSave } from '../core/save.js';
import type { TickJournal } from '../core/journal.js';

/** The protocol version both ends must speak. */
export const PROTOCOL = 1;

/** One tick of a player's hands, as sampled on the client. */
export interface PlayerInput {
  /** Monotonic per client, from 1. */
  seq: number;
  /** The move stick, each -1..1 (clamped by the server). */
  forward: number; strafe: number;
  jump: boolean; sneak: boolean; sprint: boolean; autoJump: boolean;
  /** The absolute look the client had when it sampled (degrees: yaw any, pitch clamped to ±90 by the server). */
  yaw: number; pitch: number;
}

/** Client to server. */
export type ClientMessage =
  | { t: 'hello'; protocol: number; name: string }
  | { t: 'input'; inputs: PlayerInput[] }
  | { t: 'ack'; tick: number };

/** Server to client. */
export type ServerMessage =
  | { t: 'welcome'; protocol: number; playerId: string; save: WorldSave }
  | { t: 'snap'; tick: number; ackSeq: number; journals: TickJournal[] }
  | { t: 'resync'; save: WorldSave }
  | { t: 'refused'; reason: string };

/** One end of a message channel. `send` never throws for a closed channel: the message is dropped. */
export interface Transport {
  send(m: unknown): void;
  onMessage(fn: (m: unknown) => void): void;
  close(): void;
}
