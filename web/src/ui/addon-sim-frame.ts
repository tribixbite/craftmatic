/**
 * What the walker's two sessions share (docs/sim-next-gen.md D14, increment 9): the hosted session
 * (`AddonSimSession`, a world of its own in the Worker) and the remote one (`RemoteSimSession`, a client of a world
 * server over a WebSocket) both
 * - sample the page's input into ONE `PlayerInput` a tick (`InputSampler`): the stick, the look drags summed since
 *   the last tick, a tap, a hold, a hotbar slot, the viewport and free-fly;
 * - and build each `SimFrame` from what a `GameClient` holds (`FrameTracker`): the props an entity sends only when
 *   they changed, the ids that left, the blocks written since the last frame as collision boxes, HUD lines and the
 *   script camera copied out of the engine's objects.
 */
import type { PlayerInput, CameraView, HudLine } from '../sim/net/protocol.js';
import type { VoxelWorld } from '../sim/world/voxel-world.js';
import { plainText } from '../sim/script-host/text.js';
import type { BlockChange, EntityPose, ScriptCamera, SimLine, WalkerInput } from './addon-sim-client.js';

/** The page's input before any arrived: standing still, auto-jump on, a keyboard's held sneak. */
export const idleWalkerInput = (): WalkerInput => ({ seq: 0, forward: 0, strafe: 0, jump: false, sneak: false, sprint: false, autoJump: true, dyaw: 0, dpitch: 0, sneakMode: 'hold' });

/**
 * The page's input between two ticks, sampled into one `PlayerInput` a tick. The page sends a `WalkerInput` every
 * animation frame (60 a second and more); the held controls are the latest, a look drag is SUMMED until the next
 * sample, and a tap, a hold or a slot is kept until one sample carries it (an action rides on exactly one input).
 */
export class InputSampler {
  /** The latest input (its look turn is moved into the drag sums). */
  input: WalkerInput = idleWalkerInput();
  /** The page's canvas and field of view, kept from the last input that carried one. */
  viewport: WalkerInput['viewport'];
  private slot: number | undefined;
  private tap = false;
  private tapAt: { x: number; y: number } | undefined;
  private hold = false;
  private drag = { yaw: 0, pitch: 0 };
  private dragPx = { dx: 0, dy: 0 };

  /** Start over (a new world). */
  reset(): void {
    this.input = idleWalkerInput();
    this.viewport = undefined;
    this.discard();
  }

  /**
   * Take one page input. `acceptDrags` false (no player yet, or a scenario step steering it) drops its look turn;
   * its actions are kept either way and dropped by `discard` when a step owns the tick.
   */
  set(i: WalkerInput, acceptDrags: boolean): void {
    this.input = { ...i, dyaw: 0, dpitch: 0 };
    if (i.slot !== undefined) this.slot = i.slot;
    if (i.tap) { this.tap = true; this.tapAt = i.tapAt; }
    if (i.hold) this.hold = true;
    if (i.viewport) this.viewport = i.viewport;
    if (!acceptDrags) return;
    // Drags add up until the next tick samples them: the server routes them (`sim/input/drag.ts`: the control scheme
    // and the seat decide whether a drag turns the look, only the pitch, or a client camera orbit).
    this.drag.yaw += i.dyaw; this.drag.pitch += i.dpitch;
    if (i.dragPx) { this.dragPx.dx += i.dragPx.dx; this.dragPx.dy += i.dragPx.dy; }
  }

  /** Drop every pending action and drag (a scenario step owns this tick's controls). */
  discard(): void {
    this.slot = undefined; this.tap = this.hold = false; this.tapAt = undefined;
    this.drag = { yaw: 0, pitch: 0 }; this.dragPx = { dx: 0, dy: 0 };
  }

  /** Turn free-fly on or off from here (the hosted session's teleport sets it). */
  setFly(fly: boolean): void { this.input = { ...this.input, fly }; }

  /** This tick's `PlayerInput` (without its seq, which the `GameClient` numbers); the pending actions are spent. */
  sample(): Omit<PlayerInput, 'seq'> {
    const i = this.input, d = this.drag, px = this.dragPx;
    const out: Omit<PlayerInput, 'seq'> = {
      forward: i.forward, strafe: i.strafe, jump: i.jump, sneak: i.sneak, sprint: i.sprint, autoJump: i.autoJump, sneakMode: i.sneakMode,
      ...(d.yaw || d.pitch ? { drag: { ...d } } : {}),
      ...(px.dx || px.dy ? { dragPx: { ...px } } : {}),
      ...(this.slot !== undefined ? { slot: this.slot } : {}),
      ...(this.tap ? { tap: this.tapAt ? { at: { ...this.tapAt } } : {} } : {}),
      ...(this.hold ? { hold: true } : {}),
      ...(this.viewport ? { viewport: { ...this.viewport } } : {}),
      ...(i.fly ? { fly: true } : {}),
    };
    this.discard();
    return out;
  }
}

/** A HUD line as a frame carries it (colour codes stripped). */
export const simLineOf = (l: HudLine): SimLine => ({ tick: l.tick, kind: l.kind, text: plainText(l.text), ...(l.source ? { source: l.source } : {}) });

/** The script camera a frame carries: a copy out of the engine's objects, or null for the player's own view. */
export function frameCamera(cam: CameraView): ScriptCamera | null {
  return cam.preset ? { ...cam, ...(cam.rotation ? { rotation: { ...cam.rotation } } : {}), ...(cam.location ? { location: { ...cam.location } } : {}), ...(cam.facing ? { facing: { ...cam.facing } } : {}) } : null;
}

/**
 * What the page has already been sent, so a frame carries only what changed: each entity's props (sent on the tick
 * they change), the ids drawn last frame (an id missing now is `removed`), and the blocks written since the last
 * frame (`blockChanges`).
 */
export class FrameTracker {
  private readonly propsSent = new Map<string, string>();
  private seenIds = new Set<string>();
  private readonly dirtyBlocks = new Map<string, [number, number, number]>();

  /** Start over (a new world). */
  reset(): void { this.propsSent.clear(); this.seenIds = new Set(); this.dirtyBlocks.clear(); }

  /** A new replica (a welcome or a resync): every block it holds is drawn, then every block written into it. */
  watch(dim: VoxelWorld): void {
    for (const [x, y, z] of dim.writes.orderedBlocks()) this.dirtyBlocks.set(`${x},${y},${z}`, [x, y, z]);
    dim.onWrite = (x, y, z) => { this.dirtyBlocks.set(`${x},${y},${z}`, [x, y, z]); };
  }

  /** Whether any block was written since the last `blockChanges`. */
  get hasBlocks(): boolean { return this.dirtyBlocks.size > 0; }

  /** Put an entity's props on its pose when they changed since they were last sent. */
  withProps(pose: EntityPose, props: ReadonlyMap<string, number | boolean | string> | undefined): EntityPose {
    if (props?.size) {
      const obj = Object.fromEntries(props);
      const key = JSON.stringify(obj);
      if (this.propsSent.get(pose.id) !== key) { this.propsSent.set(pose.id, key); pose.props = obj; }
    }
    return pose;
  }

  /** The ids drawn last frame and not now (their sent props are forgotten); `ids` becomes the drawn set. */
  removedSince(ids: Set<string>): string[] {
    const removed = [...this.seenIds].filter(id => !ids.has(id));
    for (const id of removed) this.propsSent.delete(id);
    this.seenIds = ids;
    return removed;
  }

  /**
   * The blocks written since the last call, as the boxes the physics collides with. Full cubes stacked in a column
   * are merged into one box (the placement's first frame is the whole collider grid: tens of thousands of blocks at
   * 100 %, over a million cells at 400 %).
   */
  blockChanges(w: VoxelWorld): BlockChange[] {
    const cells = [...this.dirtyBlocks.values()].sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
    this.dirtyBlocks.clear();
    const out: BlockChange[] = [];
    let run: BlockChange | null = null, runTop = -Infinity;
    for (const [x, y, z] of cells) {
      const id = w.rawId(x, y, z);
      const typeId = w.palette.get(id).typeId;
      const shape = id === 0 ? undefined : w.shapeOf(id);
      const boxes = (shape?.collision ?? []).map(b => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1] as [number, number, number, number, number, number]);
      const full = boxes.length === 1 && boxes[0]![0] === 0 && boxes[0]![1] === 0 && boxes[0]![2] === 0 && boxes[0]![3] === 1 && boxes[0]![4] === 1 && boxes[0]![5] === 1;
      if (full && run && run.x === x && run.z === z && run.typeId === typeId && y === runTop + 1) { run.boxes[0]![4] += 1; runTop = y; continue; }
      run = full ? { x, y, z, typeId, boxes } : null;
      runTop = y;
      out.push({ x, y, z, typeId, boxes });
    }
    return out;
  }
}
