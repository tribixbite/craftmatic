/**
 * Entity interpolation on the game client (docs/sim-next-gen.md D13, `net-interp`): entities other than the own
 * predicted player are drawn `INTERP_DELAY_TICKS` behind the newest snap, between the two snaps around the render
 * time; yaw goes the short way round, a teleport (and a spawn) is a cut, never a slide; the render clock runs on wall
 * time and absorbs irregular snap arrival.
 */
import { describe, expect, it } from 'vitest';
import {
  INTERP_DELAY_TICKS, PoseHistory, RENDER_CLOCK_MAX_WARP, RenderClock, SNAP_BLOCKS_PER_TICK, interpolateSnaps,
  type PoseSample, type PoseSnap,
} from '../web/src/sim/runtime/interp.js';

const pose = (id: string, x: number, yaw = 0, extra: Partial<PoseSample> = {}): PoseSample => ({
  id, typeId: 'test:mob', dimension: 'overworld', x, y: 64, z: 0, yaw, pitch: 0, scale: 1, riding: null, ...extra,
});
const snap = (tick: number, ...poses: PoseSample[]): PoseSnap => ({ tick, poses: new Map(poses.map(p => [p.id, p])) });
const byId = (list: PoseSample[]): Map<string, PoseSample> => new Map(list.map(p => [p.id, p]));

describe('interpolateSnaps (D13)', () => {
  it('draws an entity between two snaps at the render time', () => {
    const out = byId(interpolateSnaps(snap(10, pose('a', 0)), snap(11, pose('a', 0.2)), 10.25));
    expect(out.get('a')!.x).toBeCloseTo(0.05, 12);
    expect(out.get('a')!.y).toBe(64);
  });

  it('turns the yaw the short way round across 180 degrees', () => {
    const out = byId(interpolateSnaps(snap(10, pose('a', 0, 170)), snap(11, pose('a', 0, -170)), 10.5));
    // 170 -> -170 is 20 degrees through 180, not 340 degrees back through 0.
    expect(Math.abs(Math.abs(out.get('a')!.yaw) - 180)).toBeLessThan(1e-9);
    const quarter = byId(interpolateSnaps(snap(10, pose('a', 0, 170)), snap(11, pose('a', 0, -170)), 10.25));
    expect(quarter.get('a')!.yaw).toBeCloseTo(175, 9);
  });

  it('snaps a teleport: never drawn part-way, the old pose until the new snap\'s tick, then the new one', () => {
    const far = SNAP_BLOCKS_PER_TICK + 1;
    const a = snap(10, pose('a', 0)), b = snap(11, pose('a', far));
    expect(byId(interpolateSnaps(a, b, 10.5)).get('a')!.x).toBe(0);
    expect(byId(interpolateSnaps(a, b, 10.99)).get('a')!.x).toBe(0);
    expect(byId(interpolateSnaps(a, b, 11)).get('a')!.x).toBe(far);
    // Just under the threshold is still a lerp.
    const near = SNAP_BLOCKS_PER_TICK - 0.5;
    expect(byId(interpolateSnaps(a, snap(11, pose('a', near)), 10.5)).get('a')!.x).toBeCloseTo(near / 2, 12);
  });

  it('a change of dimension is a cut too', () => {
    const out = byId(interpolateSnaps(snap(10, pose('a', 0)), snap(11, pose('a', 1, 0, { dimension: 'nether' })), 10.5));
    expect(out.get('a')!.dimension).toBe('overworld');
    expect(out.get('a')!.x).toBe(0);
  });

  it('a spawn appears at its own pose once the render time reaches it; a removal stays until then', () => {
    const a = snap(10, pose('old', 3)), b = snap(11, pose('new', 5));
    const mid = byId(interpolateSnaps(a, b, 10.5));
    expect(mid.has('new')).toBe(false);
    expect(mid.get('old')!.x).toBe(3);
    const at = byId(interpolateSnaps(a, b, 11));
    expect(at.get('new')!.x).toBe(5);
    expect(at.has('old')).toBe(false);
  });
});

describe('PoseHistory', () => {
  it('picks the two snaps around the render time, holds the newest past it and the oldest before it', () => {
    const h = new PoseHistory();
    for (let t = 0; t <= 5; t++) h.recordPoses(t, [pose('a', t * 0.2)]);
    expect(byId(h.drawn(2.5)).get('a')!.x).toBeCloseTo(0.5, 12);
    expect(byId(h.drawn(9)).get('a')!.x).toBeCloseTo(1, 12);
    expect(byId(h.drawn(-3)).get('a')!.x).toBe(0);
    expect(h.latestTick).toBe(5);
    h.clear();
    expect(h.drawn(2)).toEqual([]);
    expect(h.latestTick).toBe(-1);
  });
});

describe('RenderClock', () => {
  it('starts the delay behind the newest snap and runs on wall time', () => {
    const c = new RenderClock();
    expect(c.advance(0, 100)).toBe(100 - INTERP_DELAY_TICKS);
    // 50 ms is one tick; the newest snap moved one tick too: still the delay behind.
    expect(c.advance(50, 101)).toBeCloseTo(101 - INTERP_DELAY_TICKS, 9);
  });

  it('absorbs irregular arrival: snaps in bursts of two every 100 ms (the delay\'s worth) draw at a steady rate', () => {
    const c = new RenderClock();
    let latest = 200;
    c.advance(0, latest);
    let prev = c.tick!;
    const steps: number[] = [];
    for (let ms = 10; ms <= 3000; ms += 10) {
      if (ms % 100 === 0) latest += 2;
      const t = c.advance(ms, latest);
      steps.push(t - prev);
      prev = t;
    }
    // Every 10 ms frame moves the render time forward by 0.2 tick within the warp bound: no stall, no jump.
    for (const s of steps) {
      expect(s).toBeGreaterThan(0.2 * (1 - RENDER_CLOCK_MAX_WARP) - 1e-9);
      expect(s).toBeLessThan(0.2 * (1 + RENDER_CLOCK_MAX_WARP) + 1e-9);
    }
  });

  it('never draws ahead of the newest snap, and starts over after a large jump (a resync)', () => {
    const c = new RenderClock();
    c.advance(0, 10);
    // No snap for a second: the render time stops at the newest snap.
    expect(c.advance(1000, 10)).toBe(10);
    // A resync far ahead: the clock jumps to the new delay point.
    expect(c.advance(1050, 500)).toBe(500 - INTERP_DELAY_TICKS);
  });
});
