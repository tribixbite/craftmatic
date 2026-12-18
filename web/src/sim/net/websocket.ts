/**
 * The game protocol over a WebSocket (docs/sim-next-gen.md D16, SIM-07): one `Transport` for each end. Every message
 * is its wire text (`core/wire.ts`), one WebSocket text frame per message.
 *
 * - `socketTransport` wraps a client's `WebSocket` (a browser's, Node's or Bun's global): sends made before the
 *   socket opens wait for it, sends after it closed are dropped (the protocol resends what matters).
 * - `PushTransport` is the server's end of one connection: the host's socket handler pushes each received text into
 *   it (`deliver`) and it sends through the function the host gives (Bun's `ServerWebSocket.send`).
 */
import { fromWire, toWire } from '../core/wire.js';
import type { Transport } from './protocol.js';

/** The part of a WebSocket the client end uses (browser, Node 22+ and Bun globals all have it). */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: 'open' | 'close', fn: () => void): void;
  addEventListener(type: 'message', fn: (e: { data: unknown }) => void): void;
}

/** WebSocket ready states (the standard's numbers). */
const CONNECTING = 0, OPEN = 1;

/** A client `Transport` over a WebSocket. */
export function socketTransport(ws: SocketLike): Transport {
  const waiting: string[] = [];
  const handlers: Array<(m: unknown) => void> = [];
  ws.addEventListener('open', () => { for (const t of waiting.splice(0)) ws.send(t); });
  ws.addEventListener('message', e => {
    if (typeof e.data !== 'string') return;
    let m: unknown;
    try { m = fromWire(e.data); } catch { return; }
    for (const h of handlers) h(m);
  });
  return {
    send(m: unknown): void {
      const text = toWire(m);
      if (ws.readyState === OPEN) ws.send(text);
      else if (ws.readyState === CONNECTING) waiting.push(text);
    },
    onMessage(fn: (m: unknown) => void): void { handlers.push(fn); },
    close(): void { ws.close(); },
  };
}

/** The server's end of one connection: texts are pushed in by the host's socket handler. */
export class PushTransport implements Transport {
  private readonly handlers: Array<(m: unknown) => void> = [];
  private closed = false;

  /** `sendText` writes one text frame to the peer; `onClose` is called once when either side closes. */
  constructor(private readonly sendText: (text: string) => void, private readonly onClose?: () => void) {}

  /** A text frame from the peer: parsed and handed to the listeners (a malformed frame is dropped). */
  deliver(text: string): void {
    if (this.closed) return;
    let m: unknown;
    try { m = fromWire(text); } catch { return; }
    for (const h of this.handlers) h(m);
  }

  send(m: unknown): void { if (!this.closed) this.sendText(toWire(m)); }
  onMessage(fn: (m: unknown) => void): void { this.handlers.push(fn); }
  close(): void { if (!this.closed) { this.closed = true; this.onClose?.(); } }
}
