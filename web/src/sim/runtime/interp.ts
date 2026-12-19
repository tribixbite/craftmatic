/**
 * Entity interpolation on the game client (docs/sim-next-gen.md D13, `net-interp`): every entity other than the
 * client's own predicted player is drawn a fixed delay behind the newest snap, between the two replica ticks around
 * the render time, so snaps that arrive irregularly over a real socket do not make the world stutter.
 *
 * - `PoseHistory` keeps the poses the replica had at each of its recent ticks (recorded by `GameClient` after each
 *   journal it applies; cleared by a resync).
 * - `interpolateSnaps` draws the poses between two of them: position, pitch and scale straight, yaw the SHORT way
 *   round; a teleport (faster than `SNAP_BLOCKS_PER_TICK`) or a change of dimension is a cut, and an entity that
 *   spawned or left between the two is drawn only on its own side of the cut - never a slide across the world.
 * - `RenderClock` turns wall time into the render tick: it runs at the game's rate, warps by at most
 *   `RENDER_CLOCK_MAX_WARP` toward `INTERP_DELAY_TICKS` behind the newest snap, never runs past the newest snap, and
 *   starts over after a jump of more than `RENDER_CLOCK_RESET_TICKS` (a resync, a long stall).
 *
 * A rider is interpolated as any other entity (its own recorded pose follows its mount's seat on the server), so a
 * player seated on a script-moved vehicle is carried by the interpolated mount within the same snaps.
 */
import type { SimEntity } from '../entity/entity.js';

/**
 * How far behind the newest snap other entities are drawn, ticks (100 ms). The server sends one snap a tick and each
 * snap carries every journal the client has not acknowledged, so a buffer of two ticks rides over one late or lost
 * snap (the next one brings both ticks) before the render time reaches the newest tick it holds. It is the doc's
 * starting value (D13); Bedrock's own client draws entities about 3 ticks behind its server (quirk
 * `client-entity-lag`, Pixel and Saga on 1.26.62), so two ticks is within what players already see.
 */
export const INTERP_DELAY_TICKS = 2;
/**
 * A move faster than this, blocks per tick, is a teleport and is drawn as a cut. Twice the fastest the engine moves
 * anything by physics - Bedrock's terminal fall speed is 3.92 blocks a tick - so a fall, a coaster drop or a sprint
 * is always interpolated and only a scripted jump is not. (The walker page cuts at the same 8 blocks a tick.)
 */
export const SNAP_BLOCKS_PER_TICK = 8;
/** Replica ticks of poses kept (2 s): far more than the delay, enough to draw through a short stall. */
export const INTERP_HISTORY_TICKS = 40;
/**
 * The render clock's largest correction toward its target, as a fraction of the game's rate (20 %): a speed change
 * of a fifth is not seen as a stutter, and it re-centres one tick of drift in five ticks.
 */
export const RENDER_CLOCK_MAX_WARP = 0.2;
/** A render time this many ticks off its target starts over at the target (a resync, or a stall longer than the warp can recover). */
export const RENDER_CLOCK_RESET_TICKS = 6;
/** One game tick, milliseconds (20 a second). */
const TICK_MS = 50;

/** One entity's drawn state at one tick. */
export interface PoseSample {
  id: string;
  typeId: string;
  dimension: string;
  x: number; y: number; z: number;
  /** Bedrock yaw and pitch, degrees. */
  yaw: number; pitch: number;
  /** `minecraft:scale` as the engine realises it. */
  scale: number;
  /** The entity it rides, or null. */
  riding: string | null;
}

/** Every entity's pose at one replica tick. */
export interface PoseSnap { tick: number; poses: ReadonlyMap<string, PoseSample> }

/** The signed turn from `from` to `to`, degrees, the short way round: in [-180, 180). */
export function shortestTurn(from: number, to: number): number {
  return ((to - from + 180) % 360 + 360) % 360 - 180;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Whether `a` -> `b` over `ticks` is a cut (a teleport or another dimension), not a move to interpolate. */
function isCut(a: PoseSample, b: PoseSample, ticks: number): boolean {
  return a.dimension !== b.dimension || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > SNAP_BLOCKS_PER_TICK * Math.max(1, ticks);
}

/**
 * The poses drawn at `renderTick` between snap `a` and the later snap `b` (render time clamped to [a.tick, b.tick]).
 * An entity in both is interpolated (yaw the short way), unless the move between them is a cut: then it stays at its
 * `a` pose until the render time reaches `b`, and is at its `b` pose from there. An entity only in `b` (a spawn) is
 * drawn from `b`'s tick on at its own pose; one only in `a` (a removal) until then.
 */
export function interpolateSnaps(a: PoseSnap | undefined, b: PoseSnap, renderTick: number): PoseSample[] {
  if (!a || b.tick <= a.tick) return [...b.poses.values()];
  const span = b.tick - a.tick;
  const t = Math.max(0, Math.min(1, (renderTick - a.tick) / span));
  const reached = t >= 1;
  const out: PoseSample[] = [];
  for (const pb of b.poses.values()) {
    const pa = a.poses.get(pb.id);
    if (!pa) { if (reached) out.push(pb); continue; }
    if (reached) { out.push(pb); continue; }
    if (t <= 0 || isCut(pa, pb, span)) { out.push(pa); continue; }
    out.push({
      ...pa,
      x: lerp(pa.x, pb.x, t), y: lerp(pa.y, pb.y, t), z: lerp(pa.z, pb.z, t),
      yaw: pa.yaw + shortestTurn(pa.yaw, pb.yaw) * t, pitch: lerp(pa.pitch, pb.pitch, t), scale: lerp(pa.scale, pb.scale, t),
    });
  }
  if (!reached) for (const pa of a.poses.values()) if (!b.poses.has(pa.id)) out.push(pa);
  return out;
}

/** An entity's pose now. */
export function poseOf(e: SimEntity): PoseSample {
  return {
    id: e.id, typeId: e.typeId, dimension: e.dimension, x: e.location.x, y: e.location.y, z: e.location.z,
    yaw: e.rotation.y, pitch: e.rotation.x, scale: e.scale(), riding: e.ridingOn?.id ?? null,
  };
}

const samePose = (a: PoseSample, b: PoseSample): boolean =>
  a.x === b.x && a.y === b.y && a.z === b.z && a.yaw === b.yaw && a.pitch === b.pitch && a.scale === b.scale && a.riding === b.riding && a.dimension === b.dimension && a.typeId === b.typeId;

/** The poses of the replica's recent ticks, oldest first. */
export class PoseHistory {
  private readonly snaps: PoseSnap[] = [];

  /** The newest tick recorded (-1: none). */
  get latestTick(): number { return this.snaps.length ? this.snaps[this.snaps.length - 1]!.tick : -1; }

  /** Forget every tick (a resync: the new world's ticks start over). */
  clear(): void { this.snaps.length = 0; }

  /** Record the valid entities of a replica at its tick. */
  record(tick: number, entities: Iterable<SimEntity>): void {
    const poses: PoseSample[] = [];
    for (const e of entities) if (e.valid) poses.push(poseOf(e));
    this.recordPoses(tick, poses);
  }

  /**
   * Record poses at a tick. A tick at or before the newest replaces the history from there (a world that went back:
   * a resync). An unchanged pose shares the previous tick's object, so a world of still shell chunks costs one map a tick.
   */
  recordPoses(tick: number, poses: Iterable<PoseSample>): void {
    while (this.snaps.length && this.snaps[this.snaps.length - 1]!.tick >= tick) this.snaps.pop();
    const prev = this.snaps[this.snaps.length - 1]?.poses;
    const map = new Map<string, PoseSample>();
    for (const p of poses) {
      const old = prev?.get(p.id);
      map.set(p.id, old && samePose(old, p) ? old : p);
    }
    this.snaps.push({ tick, poses: map });
    while (this.snaps.length > INTERP_HISTORY_TICKS) this.snaps.shift();
  }

  /** The poses drawn at a render tick: between the two recorded ticks around it; the newest past it, the oldest before it. */
  drawn(renderTick: number): PoseSample[] {
    const n = this.snaps.length;
    if (!n) return [];
    const last = this.snaps[n - 1]!, first = this.snaps[0]!;
    if (renderTick >= last.tick) return [...last.poses.values()];
    if (renderTick <= first.tick) return [...first.poses.values()];
    let i = n - 1;
    while (i > 0 && this.snaps[i]!.tick > renderTick) i--;
    return interpolateSnaps(this.snaps[i], this.snaps[i + 1]!, renderTick);
  }
}

/**
 * The render time, ticks (fractional), from the wall clock: `INTERP_DELAY_TICKS` behind the newest snap, advancing at
 * the game's rate with a bounded warp toward that target, never past the newest snap.
 */
export class RenderClock {
  /** The render tick last returned (undefined before the first `advance`). */
  tick: number | undefined;
  private at = 0;

  constructor(private readonly delayTicks = INTERP_DELAY_TICKS) {}

  /** Start over at the next `advance`. */
  reset(): void { this.tick = undefined; }

  /** The render tick at wall time `nowMs` (any monotonic milliseconds), given the newest tick the replica holds. */
  advance(nowMs: number, latestTick: number): number {
    const target = latestTick - this.delayTicks;
    let next: number;
    if (this.tick === undefined) next = target;
    else {
      const dt = Math.max(0, nowMs - this.at) / TICK_MS;
      // A rate between 1 - warp and 1 + warp, proportional to the error up to the bound; then held at the newest
      // snap, so a stall with no snaps freezes the drawing there and is not mistaken for a render time far ahead of
      // its target (which would start it over BEHIND what it already drew).
      const warp = Math.max(-RENDER_CLOCK_MAX_WARP, Math.min(RENDER_CLOCK_MAX_WARP, target - (this.tick + dt)));
      next = Math.min(this.tick + dt * (1 + warp), latestTick);
      if (Math.abs(target - next) > RENDER_CLOCK_RESET_TICKS) next = target;
    }
    this.at = nowMs;
    this.tick = Math.min(next, latestTick);
    return this.tick;
  }
}
