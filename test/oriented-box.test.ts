import { describe, expect, it } from 'vitest';
import { clipParallelepiped, isAxisAligned, parallelepiped, parallelepipedFromCorners, parallelepipedPenetration, rayParallelepiped } from '../web/src/engine/oriented-box.js';
import { drawnReaches, drawnTopOver, forwardViewWorld, type DrawnBox } from '../web/src/sim/adapters/craftmatic/drawn.js';

/** The eight corners of a cube turned `deg` about +Y around its centre, in `cubeCorners` order (bit 0 x, bit 1 y, bit 2 z). */
function turnedCorners(cx: number, cz: number, half: number, y0: number, y1: number, deg: number): number[][] {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const out: number[][] = [];
  for (let i = 0; i < 8; i++) {
    const lx = i & 1 ? half : -half, lz = i & 4 ? half : -half;
    out.push([cx + c * lx + s * lz, i & 2 ? y1 : y0, cz - s * lx + c * lz]);
  }
  return out;
}

describe('oriented boxes', () => {
  it('reads a parallelepiped from cube corners and tells a turned one from an aligned one', () => {
    expect(isAxisAligned(parallelepipedFromCorners(turnedCorners(0, 0, 1, 0, 1, 0))!)).toBe(true);
    expect(isAxisAligned(parallelepipedFromCorners(turnedCorners(0, 0, 1, 0, 1, 30))!)).toBe(false);
  });

  it('a plate turned 45 degrees is a diamond: its corner box is not a floor at the corners', () => {
    // A 2 x 2 plate centred at (0, 0), top at y 0.1, turned 45 degrees: its corner box spans +-1.414.
    const k = turnedCorners(0, 0, 1, 0, 0.1, 45);
    const solid = parallelepipedFromCorners(k)!;
    const xs = k.map(p => p[0]!), zs = k.map(p => p[2]!);
    const d: DrawnBox = { box: { x0: Math.min(...xs), y0: 0, z0: Math.min(...zs), x1: Math.max(...xs), y1: 0.1, z1: Math.max(...zs) }, glass: false, solid };
    // Over the centre: the plate's top.
    expect(drawnTopOver(d, -0.3, 0.3, -0.3, 0.3)).toBeCloseTo(0.1, 6);
    // Over the corner of its box (1.2, 1.2): nothing drawn (the diamond's edge is at |x| + |z| = 1.414).
    expect(drawnTopOver(d, 1.0, 1.4, 1.0, 1.4)).toBeUndefined();
    expect(drawnReaches(d, { x0: 1.0, y0: -1, z0: 1.0, x1: 1.4, y1: 1, z1: 1.4 })).toBe(false);
    expect(drawnReaches(d, { x0: -0.2, y0: -1, z0: -0.2, x1: 0.2, y1: 1, z1: 0.2 })).toBe(true);
    // An aligned cube (no `solid`) answers by its box, as before.
    const aligned: DrawnBox = { box: d.box, glass: false };
    expect(drawnTopOver(aligned, 1.0, 1.4, 1.0, 1.4)).toBe(0.1);
  });

  it('clips nothing from a box that misses', () => {
    const p = parallelepipedFromCorners(turnedCorners(0, 0, 1, 0, 1, 20))!;
    expect(clipParallelepiped(p, [5, 0, 5], [6, 1, 6])).toBeNull();
  });
});

describe('a line of sight past a turned cube reads the cube, not its corner box (census 2026-11-06, 9396)', () => {
  // A 2 x 2 x 2 cube centred at (0, 1, 4), turned 45 degrees: a diamond whose corner box spans x +-1.414.
  const k = turnedCorners(0, 4, 1, 0, 2, 45);
  const solid = parallelepipedFromCorners(k)!;
  const xs = k.map(p => p[0]!), zs = k.map(p => p[2]!);
  const turned: DrawnBox = { box: { x0: Math.min(...xs), y0: 0, z0: Math.min(...zs), x1: Math.max(...xs), y1: 2, z1: Math.max(...zs) }, glass: false, solid };
  it('rayParallelepiped meets the cube where it is and misses the air at its corner box', () => {
    // Straight at the centre: meets the near vertex at z 4 - 1.414.
    expect(rayParallelepiped([0, 1, 0], [0, 0, 1], solid)).toBeCloseTo(4 - Math.SQRT2, 6);
    // Along x = 1.3, near the corner box's edge: the diamond is only 0.114 deep either side of z 4 there.
    expect(rayParallelepiped([1.3, 1, 0], [0, 0, 1], solid)).toBeCloseTo(4 - (Math.SQRT2 - 1.3), 6);
    // Over the cube: misses.
    expect(rayParallelepiped([0, 2.5, 0], [0, 0, 1], solid)).toBeUndefined();
    // Out of reach: misses.
    expect(rayParallelepiped([0, 1, 0], [0, 0, 1], solid, 2)).toBeUndefined();
    // From inside: meets at 0.
    expect(rayParallelepiped([0, 1, 4], [0, 0, 1], solid)).toBe(0);
  });
  it('forwardViewWorld counts a diagonal ray past the diamond, through its corner box, as clear', () => {
    // The diamond's south-east edge lies on x - z = -(4 - SQRT2) = -2.586; a ray along (1, 0, 1) on x - z = -2.4
    // crosses the corner box (at x 0.5, z 2.9) and stays outside that edge. Bedrock yaw -45 looks along (+x, +z).
    const fan = { yaw: [0], pitch: [0] };
    expect(forwardViewWorld([turned], { x: 0, y: 1, z: 0 }, 0, fan).clear).toBe(0);
    expect(forwardViewWorld([turned], { x: 0, y: 1, z: 2.4 }, -45, fan).clear).toBe(1);
    expect(forwardViewWorld([{ box: turned.box, glass: false }], { x: 0, y: 1, z: 2.4 }, -45, fan).clear).toBe(0);
  });
});


describe('parallelepipedPenetration (SAT)', () => {
  const box = (o: [number, number, number], s: [number, number, number]) => parallelepiped(o, [[s[0], 0, 0], [0, s[1], 0], [0, 0, s[2]]])!;
  it('is the least overlap for axis-aligned boxes, and <= 0 for touching or apart ones', () => {
    expect(parallelepipedPenetration(box([0, 0, 0], [10, 10, 10]), box([7, 2, 2], [10, 4, 4]))).toBeCloseTo(3, 9);
    expect(parallelepipedPenetration(box([0, 0, 0], [10, 10, 10]), box([10, 0, 0], [5, 5, 5]))).toBeLessThanOrEqual(0);
    expect(parallelepipedPenetration(box([0, 0, 0], [10, 10, 10]), box([20, 0, 0], [5, 5, 5]))).toBeLessThan(0);
  });
  it('a box turned 45 degrees beside a corner does not overlap where its corner box would', () => {
    // A 10 x 10 square turned 45 degrees about y, centred at (15, 15): its corner box (15 +- 7.07) reaches 2.07 into
    // the 0..10 box, the square itself stops at x + z = 22.9, clear of the box's corner at x + z = 20.
    const h = 10 / Math.SQRT2;
    const turned = parallelepiped([15, 0, 15 - h], [[h, 0, h], [0, 10, 0], [-h, 0, h]])!;
    expect(15 - h).toBeLessThan(10);
    expect(parallelepipedPenetration(box([0, 0, 0], [10, 10, 10]), turned)).toBeLessThan(0);
    expect(parallelepipedPenetration(box([0, 0, 0], [10, 10, 10]), parallelepiped([15, 0, 15 - h - 4], [[h, 0, h], [0, 10, 0], [-h, 0, h]])!)).toBeGreaterThan(0);
  });
});
