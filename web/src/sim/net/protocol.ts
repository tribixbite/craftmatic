/**
 * The game protocol (docs/sim-next-gen.md §3.8, P2): the messages a `GameClient` and a `GameServer` exchange, the
 * same over the in-process loopback (net/loopback.ts), a Worker and, later, a WebSocket. Every message is plain data, sent
 * as its wire text (`core/wire.ts`: JSON keeping -0, NaN and Infinity exact).
 *
 * This first cut replicates the WHOLE world (no interest management yet, # TODO(net-interest): D15's per-client
 * chunk columns with hysteresis, `chunk` / `forget` messages):
 * - `welcome` carries a whole-world save (`WorldSave`, content referenced by pack uuid);
 * - every server tick sends one `snap` per client carrying EVERY tick journal the client has not acknowledged, so a
 *   lost or late snap costs nothing but bytes (journals are idempotent states, not operations: a re-applied one
 *   changes nothing); a client too far behind gets a `resync` (a fresh save) instead.
 *
 * Inputs are INTENTS (D12, "what the server validates"): stick values, buttons, a look (absolute, or a drag the
 * server routes by the seat and control scheme) and the tick's ACTIONS - a tap, a hold, a hotbar slot - never a
 * position and never a pick: the server re-does every pick along the ray from the camera the player sees
 * (runtime/actions.ts). A client resends every input the server has not acknowledged (`ackSeq`), oldest first; an
 * action rides on its input, so it is applied exactly once, when that input is.
 *
 * Beside each tick's journal a snap carries that tick's `PlayerView` for the client's own player: what the world
 * journal does not hold because it is one player's screen, not the world - the script camera, the selected slot and
 * the HUD lines (chat, action bar, titles, forms, script errors) addressed to everyone or to that player.
 */
import type { WorldSave } from '../core/save.js';
import type { TickJournal } from '../core/journal.js';
import type { PlayerControls } from '../input/controls.js';
import type { TimelineKind } from '../core/timeline.js';

/** The protocol version both ends must speak. */
export const PROTOCOL = 1;

/** One tick of a player's hands, as sampled on the client. */
export interface PlayerInput {
  /** Monotonic per client, from 1. */
  seq: number;
  /** The move stick, each -1..1 (clamped by the server). */
  forward: number; strafe: number;
  jump: boolean; sneak: boolean; sprint: boolean; autoJump: boolean;
  /**
   * The absolute look the client had when it sampled (degrees: yaw any, pitch clamped to ±90 by the server). Omitted
   * by a client that turns by `drag` instead (the walker: a drag on a seat may orbit a camera rather than the look).
   */
  yaw?: number; pitch?: number;
  /** A look drag since the last input, degrees (+yaw right, +pitch down), routed by the server (`sim/input/drag.ts`). */
  drag?: { yaw: number; pitch: number };
  /** A finger's drag in screen pixels (+x right, +y down), turned at the phone's measured sensitivity. */
  dragPx?: { dx: number; dy: number };
  /** The sneak control's behaviour: `hold` (a key) or `toggle` (the phone's button). */
  sneakMode?: 'hold' | 'toggle';
  /** The hotbar slot to select this tick (0-8). */
  slot?: number;
  /** A TAP (a hit) this tick: at a screen point of `viewport` (Split Controls off), or the crosshair when `at` is absent. */
  tap?: { at?: { x: number; y: number } };
  /** A HOLD (the interact: mounts a rideable, opens a screen) at the crosshair this tick. */
  hold?: boolean;
  /** The screen the picks project through (pixels, vertical field of view in degrees). */
  viewport?: { width: number; height: number; fovDeg: number };
  /** Free-fly: an inspection mode a server grants only when it allows it (`GameServerOptions.allowFly`). */
  fly?: boolean;
}

/** The HUD line kinds a player's view carries (the rest of the timeline is the server's own record). */
export const HUD_LINE_KINDS: ReadonlySet<TimelineKind> = new Set<TimelineKind>(['chat', 'actionbar', 'title', 'form', 'console', 'script-error', 'content-log']);

/** One HUD line: the tick it appeared, its kind, its text as the script wrote it, and the script that wrote it. */
export interface HudLine { tick: number; kind: TimelineKind; text: string; source?: string }

/** The script camera a player has (Bedrock `setCamera` state as the mock keeps it); `{ tick }` alone = the own view. */
export interface CameraView { preset?: string; rotation?: { x: number; y: number }; location?: { x: number; y: number; z: number }; facing?: { x: number; y: number; z: number }; animation?: string; tick: number }

/** One tick of one player's screen state, sent beside that tick's journal. */
export interface PlayerView { tick: number; camera: CameraView; slot: number; lines: HudLine[] }

/** Client to server. */
export type ClientMessage =
  | { t: 'hello'; protocol: number; name: string }
  | { t: 'input'; inputs: PlayerInput[] }
  | { t: 'ack'; tick: number };

/**
 * What the host says about the world it serves, beside the save in a welcome: plain data the protocol does not read
 * (a craftmatic world server sends its placement record - label, anchor, box, size, turn - so a page that joins can
 * draw the pack in the placement's frame). A client validates what it needs from it.
 */
export type WorldInfo = { [key: string]: WorldInfoValue };
/** One value of `WorldInfo` (JSON data). */
export type WorldInfoValue = string | number | boolean | null | WorldInfoValue[] | { [key: string]: WorldInfoValue };

/** Server to client. */
export type ServerMessage =
  | { t: 'welcome'; protocol: number; playerId: string; save: WorldSave; info?: WorldInfo }
  /** `digest`: the server's `worldDigest` at `tick`, sent on the ticks a server is asked to (`GameServerOptions.digestEvery`). */
  | { t: 'snap'; tick: number; ackSeq: number; journals: TickJournal[]; views: PlayerView[]; digest?: string }
  | { t: 'resync'; save: WorldSave }
  | { t: 'refused'; reason: string };

/** One end of a message channel. `send` never throws for a closed channel: the message is dropped. */
export interface Transport {
  send(m: unknown): void;
  onMessage(fn: (m: unknown) => void): void;
  close(): void;
}

/** A finite number clamped to [lo, hi] (anything else is `fallback`). */
const clampNum = (v: unknown, lo: number, hi: number, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

/**
 * The held controls an input means, validated (stick values clamped to [-1, 1], buttons strictly boolean). The
 * server applies these; a client predicting its own walk applies the SAME function to the same input.
 */
export function controlsOfInput(i: PlayerInput): PlayerControls {
  return {
    forward: clampNum(i.forward, -1, 1), strafe: clampNum(i.strafe, -1, 1),
    jump: i.jump === true, sneak: i.sneak === true, sprint: i.sprint === true, autoJump: i.autoJump === true,
  };
}

/** The look an input asks for (pitch clamped to ±90; a non-number keeps the previous value). */
export function lookOfInput(i: PlayerInput, prev: { x: number; y: number }): { x: number; y: number } {
  return { x: clampNum(i.pitch, -90, 90, prev.x), y: clampNum(i.yaw, -1e6, 1e6, prev.y) };
}

/** Largest look drag one input may carry, degrees per axis (a client cannot spin a player faster than a hand). */
export const MAX_DRAG_DEG = 180;
/** Largest finger drag one input may carry, pixels per axis. */
export const MAX_DRAG_PX = 4000;

/** An input's look drag, validated (each axis clamped; absent or non-numeric = none). */
export function dragOfInput(i: PlayerInput): { yaw: number; pitch: number } | undefined {
  if (!i.drag || typeof i.drag !== 'object') return undefined;
  const yaw = clampNum(i.drag.yaw, -MAX_DRAG_DEG, MAX_DRAG_DEG), pitch = clampNum(i.drag.pitch, -MAX_DRAG_DEG, MAX_DRAG_DEG);
  return yaw || pitch ? { yaw, pitch } : undefined;
}

/** An input's finger drag, validated. */
export function dragPxOfInput(i: PlayerInput): { dx: number; dy: number } | undefined {
  if (!i.dragPx || typeof i.dragPx !== 'object') return undefined;
  const dx = clampNum(i.dragPx.dx, -MAX_DRAG_PX, MAX_DRAG_PX), dy = clampNum(i.dragPx.dy, -MAX_DRAG_PX, MAX_DRAG_PX);
  return dx || dy ? { dx, dy } : undefined;
}

/** An input's hotbar slot, validated (an integer 0-8, else none). */
export function slotOfInput(i: PlayerInput): number | undefined {
  return Number.isInteger(i.slot) && (i.slot as number) >= 0 && (i.slot as number) <= 8 ? i.slot : undefined;
}

/** An input's screen, validated (sane pixel sizes and a field of view of 10-170 degrees; absent = none). */
export function viewportOfInput(i: PlayerInput): { width: number; height: number; fovDeg: number } | undefined {
  const v = i.viewport;
  if (!v || typeof v !== 'object') return undefined;
  return { width: clampNum(v.width, 16, 16384, 1280), height: clampNum(v.height, 16, 16384, 720), fovDeg: clampNum(v.fovDeg, 10, 170, 75) };
}

/** An input's tap point, validated (finite pixels; absent = the crosshair). */
export function tapOfInput(i: PlayerInput): { at?: { x: number; y: number } } | undefined {
  if (!i.tap || typeof i.tap !== 'object') return undefined;
  const at = i.tap.at;
  return at && typeof at === 'object' && Number.isFinite(at.x) && Number.isFinite(at.y) ? { at: { x: at.x, y: at.y } } : {};
}
