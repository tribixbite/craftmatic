import { describe, expect, it } from 'vitest';
import type { LdrawPartMesh, LdrawTriangle, Vec3 } from '../web/src/engine/ldraw-part-geometry.js';
import {
  LEGO_ENTITY_QUALITY, PLANNER_COARSEST_LDU, bestOfCuboids, compilePartPrototype, createPrototypeCache, downsample, fillInterior, greedyCuboids, greedyCuboidsOrdered,
  FAR_SLIVER_LDU, decomposeLattice, foldFarSlivers, maxBoxCuboids, planPartGrains, rasterizeSurface, resolveEntityQuality, silhouetteIoU, silhouetteReference, triangleBoxOverlap,
  type GrainPlanPart, type LegoEntityQuality, type PartSkin,
} from '../web/src/engine/ldraw-part-prototype.js';

// ─── Synthetic meshes (part-local LDU, LDraw −Y up) ───────────────────────────

const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, color = 16): LdrawTriangle[] => [
  { a, b, c, color }, { a, b: c, c: d, color },
];

function mesh(partId: string, triangles: LdrawTriangle[], studs: LdrawPartMesh['studs'] = []): LdrawPartMesh {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const t of triangles) for (const v of [t.a, t.b, t.c]) for (let i = 0; i < 3; i++) {
    min[i] = Math.min(min[i]!, v[i]!); max[i] = Math.max(max[i]!, v[i]!);
  }
  return { partId, resolvedAs: partId, triangles, studs, bounds: { min, max }, unresolvedRefs: [], description: '' };
}

/** Axis-aligned box [x0,x1]×[y0,y1]×[z0,z1]; `faces` selects which of the six to emit. */
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, faces = 'xXyYzZ', color = 16): LdrawTriangle[] {
  const t: LdrawTriangle[] = [];
  if (faces.includes('y')) t.push(...quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color)); // top (min Y)
  if (faces.includes('Y')) t.push(...quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], color)); // bottom
  if (faces.includes('z')) t.push(...quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], color));
  if (faces.includes('Z')) t.push(...quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color));
  if (faces.includes('x')) t.push(...quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], color));
  if (faces.includes('X')) t.push(...quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], color));
  return t;
}

/** 2×1 45° slope: 40 long (Z), 24 tall, 20 wide; high end at z=0, ramp down to z=40. Open bottom. */
function slope(): LdrawTriangle[] {
  const t: LdrawTriangle[] = [];
  t.push(...quad([-10, -24, 0], [10, -24, 0], [10, 0, 0], [-10, 0, 0]));            // back wall (z=0), full height
  t.push(...quad([-10, -24, 0], [10, -24, 0], [10, 0, 40], [-10, 0, 40]));          // the slanted face
  t.push({ a: [-10, -24, 0], b: [-10, 0, 0], c: [-10, 0, 40], color: 16 });       // side triangles
  t.push({ a: [10, -24, 0], b: [10, 0, 0], c: [10, 0, 40], color: 16 });
  return t;
}

/** Cylinder of radius r along X from x0 to x1 (a wheel), closed ends. */
function cylinderX(r: number, x0: number, x1: number, segments = 24): LdrawTriangle[] {
  const t: LdrawTriangle[] = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
    const p0: Vec3 = [x0, r * Math.cos(a0), r * Math.sin(a0)], p1: Vec3 = [x0, r * Math.cos(a1), r * Math.sin(a1)];
    const q0: Vec3 = [x1, r * Math.cos(a0), r * Math.sin(a0)], q1: Vec3 = [x1, r * Math.cos(a1), r * Math.sin(a1)];
    t.push(...quad(p0, p1, q1, q0));
    t.push({ a: [x0, 0, 0], b: p0, c: p1, color: 16 }, { a: [x1, 0, 0], b: q0, c: q1, color: 16 });
  }
  return t;
}

/** Flat wedge plate: right triangle footprint (x,z) ∈ {x≥0, z≥0, x+z≤40}, 8 tall, open bottom. */
function wedge(): LdrawTriangle[] {
  return [
    { a: [0, -8, 0], b: [40, -8, 0], c: [0, -8, 40], color: 16 },                         // top
    ...quad([0, -8, 0], [40, -8, 0], [40, 0, 0], [0, 0, 0]),                              // z=0 side
    ...quad([0, -8, 0], [0, -8, 40], [0, 0, 40], [0, 0, 0]),                              // x=0 side
    ...quad([40, -8, 0], [0, -8, 40], [0, 0, 40], [40, 0, 0]),                            // hypotenuse side
  ];
}

/**
 * A 4 LDU grain with a tight part cap, pinned explicitly: the decomposition
 * tests below are about what the lattice does at that grain and how the cap
 * coarsens, not about the shipped preset (which starts at 2 LDU with a
 * planner-sized cap since 2026-09-21).
 */
const Q: LegoEntityQuality = { maxModelCubes: 6144, maxPartCubes: 128, microcellLdu: 4, meshChunkCubes: 1024, maxStudCubes: 1536, studFacets: 4 };
/** 2 LDU under a 256-cuboid part cap, the grain/cap pair the dome test needs. */
const Q2: LegoEntityQuality = { ...Q, microcellLdu: 2, maxPartCubes: 256 };
const volume = (c: { min: Vec3; max: Vec3 }): number => (c.max[0] - c.min[0]) * (c.max[1] - c.min[1]) * (c.max[2] - c.min[2]);
const aabbVolume = (p: { boundsLdu: { min: Vec3; max: Vec3 } }): number => volume(p.boundsLdu);
const inside = (c: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }): boolean =>
  c.min.every((v, i) => v >= b.min[i]! - 1e-9) && c.max.every((v, i) => v <= b.max[i]! + 1e-9);

describe('triangleBoxOverlap', () => {
  it('detects crossing, touching and separated triangles', () => {
    expect(triangleBoxOverlap(-5, -5, 0, 5, -5, 0, 0, 5, 0, 1, 1, 1)).toBe(true);   // plane through the box
    expect(triangleBoxOverlap(-5, -5, 3, 5, -5, 3, 0, 5, 3, 1, 1, 1)).toBe(false);  // parallel plane outside
    expect(triangleBoxOverlap(-5, -5, 1, 5, -5, 1, 0, 5, 1, 1, 1, 1)).toBe(true);   // touching the face
    expect(triangleBoxOverlap(2, 2, 2, 3, 2, 2, 2, 3, 2, 1, 1, 1)).toBe(false);     // small triangle away
    expect(triangleBoxOverlap(1.5, 1.5, 0, 3, -3, 0, -3, 3, 0, 1, 1, 1)).toBe(true); // big triangle around a corner
  });
});

describe('far-side slivers', () => {
  // Bounds end 0.0005 LDU past the 4 LDU plane (10261's float-noise shape); a
  // different colour in the last row stops greedy merging it into the row before.
  const bounds: Vec3 = [4.0005, 2, 2];
  const lattice = () => ({
    origin: [0, 0, 0] as Vec3, cell: 2, nx: 3, ny: 1, nz: 1,
    solid: new Uint8Array([1, 1, 1]), label: new Uint16Array([1, 1, 2]), colors: [4, 1],
  });
  const thinnest = (cs: ReadonlyArray<{ min: Vec3; max: Vec3 }>): number =>
    Math.min(...cs.flatMap(c => [0, 1, 2].map(a => c.max[a]! - c.min[a]!)));

  it('the plain greedy merge leaves a 0.0005 LDU sliver cuboid', () => {
    expect(thinnest(greedyCuboids(lattice(), bounds))).toBeLessThan(0.001);
  });

  it('folds a last row thinner than FAR_SLIVER_LDU into the row before it', () => {
    const cs = decomposeLattice(lattice(), bounds, 'greedy');
    expect(thinnest(cs)).toBeGreaterThan(FAR_SLIVER_LDU);
    expect(cs).toHaveLength(1);
    // The part's true extent is kept, and nothing reaches past it.
    expect(cs[0]!.max[0]).toBeCloseTo(4.0005, 9);
    expect(decomposeLattice(lattice(), bounds, 'best-of').every(c => c.max[0] - c.min[0] > FAR_SLIVER_LDU)).toBe(true);
  });

  it('extends only the boxes that absorbed a sliver', () => {
    // Row y=0 has a sliver cell at x=2; row y=1 (another colour) ends on the
    // plane with nothing beyond it and must stay short of the bound, clear of
    // any neighbouring part's face there.
    const lat = {
      origin: [0, 0, 0] as Vec3, cell: 2, nx: 3, ny: 2, nz: 1,
      solid: new Uint8Array([1, 1, 1, 1, 1, 0]), label: new Uint16Array([1, 1, 2, 3, 3, 0]), colors: [4, 1, 14],
    };
    const cs = decomposeLattice(lat, [4.0005, 4, 2], 'greedy');
    const row = (y: number) => cs.find(c => c.min[1] === y * 2)!;
    expect(row(0).max[0]).toBeCloseTo(4.0005, 9);
    expect(row(1).max[0]).toBe(4);
  });

  it('keeps a sliver cell whose neighbour is empty (never opens a hole)', () => {
    const lat = {
      origin: [0, 0, 0] as Vec3, cell: 2, nx: 3, ny: 1, nz: 1,
      solid: new Uint8Array([1, 0, 1]), label: new Uint16Array(3), colors: [],
    };
    const { lattice, foldedPlane } = foldFarSlivers(lat, [4.001, 2, 2]);
    expect(foldedPlane[0]).toBe(4);
    expect([...lattice.solid]).toEqual([1, 0, 1]);
    const full = foldFarSlivers({ ...lat, solid: new Uint8Array([1, 1, 1]) }, [4.001, 2, 2]);
    expect([...full.lattice.solid]).toEqual([1, 1, 0]);
    expect([...lat.solid]).toEqual([1, 0, 1]); // the input lattice is not mutated
  });
});

describe('compilePartPrototype', () => {
  it('compiles a closed box to exactly one cuboid equal to its AABB', () => {
    const p = compilePartPrototype(mesh('box', box(-10, 10, -24, 0, -10, 10)), Q);
    expect(p.source).toBe('exact-box');
    expect(p.cuboids).toEqual([{ min: [-10, -24, -10], max: [10, 0, 10], color: 16 }]);
    expect(p.metrics.fill).toBe(1);
  });

  it('fills an OPEN-BOTTOM box solid (LDraw parts have no underside face)', () => {
    const p = compilePartPrototype(mesh('brick', box(-20, 20, -24, 0, -10, 10, 'xXyzZ')), Q);
    expect(p.source).toBe('exact-box');
    expect(p.cuboids).toHaveLength(1);
  });

  it('keeps a through-hole open: a bore reachable from a side is air', () => {
    // A 40×40×40 block with a 12-wide square tunnel along X, open at both ends.
    const t: LdrawTriangle[] = [
      ...box(-20, 20, -40, 0, -20, 20, 'yYzZ'),
      // x faces with the tunnel cut out are approximated by four quads each
      ...quad([-20, -40, -20], [-20, -40, 20], [-20, -26, 20], [-20, -26, -20]), ...quad([-20, -14, -20], [-20, -14, 20], [-20, 0, 20], [-20, 0, -20]),
      ...quad([-20, -26, -20], [-20, -26, -6], [-20, -14, -6], [-20, -14, -20]), ...quad([-20, -26, 6], [-20, -26, 20], [-20, -14, 20], [-20, -14, 6]),
      ...quad([20, -40, -20], [20, -40, 20], [20, -26, 20], [20, -26, -20]), ...quad([20, -14, -20], [20, -14, 20], [20, 0, 20], [20, 0, -20]),
      ...quad([20, -26, -20], [20, -26, -6], [20, -14, -6], [20, -14, -20]), ...quad([20, -26, 6], [20, -26, 20], [20, -14, 20], [20, -14, 6]),
      // tunnel walls
      ...box(-20, 20, -26, -14, -6, 6, 'yYzZ'),
    ];
    const p = compilePartPrototype(mesh('tunnel', t), Q);
    expect(p.source).toBe('mesh-decomposition');
    const solid = p.cuboids.reduce((n, c) => n + volume(c), 0);
    // The 12-LDU bore quantises to 8 LDU at a 4-LDU microcell (a half-covered
    // cell is solid), so the air is 8×8×40 of 40×40×40: 4 % of the volume.
    expect(solid).toBe(aabbVolume(p) - 8 * 8 * 40);
    // …and the tunnel runs the whole length: no cuboid crosses the bore.
    for (const c of p.cuboids) {
      const crossesBore = c.min[1] < -14 && c.max[1] > -26 && c.min[2] < 6 && c.max[2] > -6;
      if (crossesBore) expect(c.min[1] >= -22 || c.max[1] <= -18 || c.min[2] >= -2 || c.max[2] <= 2).toBe(true);
    }
  });

  it('decomposes a 45° slope into a stair, not its AABB', () => {
    const p = compilePartPrototype(mesh('slope', slope()), Q);
    expect(p.source).toBe('mesh-decomposition');
    expect(p.cuboids.length).toBeGreaterThan(3);
    for (const c of p.cuboids) expect(inside(c, p.boundsLdu)).toBe(true);
    expect(p.cuboids.some(c => volume(c) === aabbVolume(p))).toBe(false);
    const fill = p.cuboids.reduce((n, c) => n + volume(c), 0) / aabbVolume(p);
    expect(fill).toBeGreaterThan(0.4);
    expect(fill).toBeLessThan(0.65);
    expect(p.boundsLdu).toEqual({ min: [-10, -24, 0], max: [10, 0, 40] });
  });

  it('decomposes a wheel (cylinder) into a round-ish stack, bounds exact', () => {
    const p = compilePartPrototype(mesh('wheel', cylinderX(24, -12, 12)), Q);
    expect(p.source).toBe('mesh-decomposition');
    expect(p.cuboids.length).toBeGreaterThan(4);
    expect(p.cuboids.length).toBeLessThanOrEqual(Q.maxPartCubes);
    const fill = p.cuboids.reduce((n, c) => n + volume(c), 0) / aabbVolume(p);
    expect(fill).toBeGreaterThan(0.7);
    expect(fill).toBeLessThan(0.9);
    expect(p.boundsLdu.min[1]).toBeCloseTo(-24, 6);
    expect(p.boundsLdu.max[2]).toBeCloseTo(24, 6);
  });

  it('decomposes a triangular wedge plate', () => {
    const p = compilePartPrototype(mesh('wedge', wedge()), Q);
    expect(p.source).toBe('mesh-decomposition');
    const fill = p.cuboids.reduce((n, c) => n + volume(c), 0) / aabbVolume(p);
    expect(fill).toBeGreaterThan(0.45);
    expect(fill).toBeLessThan(0.65);
  });

  it('keeps a translucent part as a shell when hollow', () => {
    const solid = compilePartPrototype(mesh('canopy', box(-20, 20, -24, 0, -20, 20, 'xXyzZ')), Q);
    const shell = compilePartPrototype(mesh('canopy', box(-20, 20, -24, 0, -20, 20, 'xXyzZ')), Q, { hollow: true });
    expect(solid.cuboids).toHaveLength(1);
    expect(shell.hollow).toBe(true);
    expect(shell.cuboids.length).toBeGreaterThan(1);
    expect(shell.metrics.fill).toBeLessThan(0.6);
  });

  it('keeps a thin tilted shell whole with preserveSurface, where the majority rule leaves holes', () => {
    // A hair-like cap: a 1 LDU thick slab, 40 wide, leaning 45° so it crosses
    // the 2 LDU lattice diagonally (the majority rule keeps half its cells).
    // Every surface triangle should land inside a cuboid.
    const c = Math.cos(Math.PI / 4), s = Math.sin(Math.PI / 4);
    const P = (x: number, u: number, v: number): Vec3 => [x, u * c - v * s, u * s + v * c];
    const t: LdrawTriangle[] = [];
    for (let i = -20; i < 20; i += 4) {
      t.push(...quad(P(i, -20, 0), P(i + 4, -20, 0), P(i + 4, 20, 0), P(i, 20, 0)));
      t.push(...quad(P(i, -20, 1), P(i + 4, -20, 1), P(i + 4, 20, 1), P(i, 20, 1)));
    }
    const m = mesh('cap', t);
    const inside = (p: { cuboids: Array<{ min: Vec3; max: Vec3 }> }): number => {
      let hit = 0;
      for (const tri of t) {
        const cx = (tri.a[0] + tri.b[0] + tri.c[0]) / 3, cy = (tri.a[1] + tri.b[1] + tri.c[1]) / 3, cz = (tri.a[2] + tri.b[2] + tri.c[2]) / 3;
        if (p.cuboids.some(b => cx >= b.min[0] - 1e-6 && cx <= b.max[0] + 1e-6 && cy >= b.min[1] - 1e-6 && cy <= b.max[1] + 1e-6 && cz >= b.min[2] - 1e-6 && cz <= b.max[2] + 1e-6)) hit++;
      }
      return hit / t.length;
    };
    const majority = compilePartPrototype(m, Q2, { hollow: true });
    const preserved = compilePartPrototype(m, Q2, { hollow: true, preserveSurface: true });
    expect(inside(majority)).toBeLessThan(1);
    expect(inside(preserved)).toBe(1);
    // Cached separately from the majority build.
    const cache = createPrototypeCache();
    cache.get(m, Q2, { hollow: true });
    cache.get(m, Q2, { hollow: true, preserveSurface: true });
    expect(cache.size).toBe(2);
  });

  it('gives a printed face its own cuboids in the explicit colour', () => {
    const t = [...box(-10, 10, -24, 0, -10, 10), ...quad([-8, -20, -10], [8, -20, -10], [8, -4, -10], [-8, -4, -10], 4)];
    const p = compilePartPrototype(mesh('printed', t), Q);
    const colors = new Set(p.cuboids.map(c => c.color));
    expect(colors.has(4)).toBe(true);
    expect(colors.has(16)).toBe(true);
    const red = p.cuboids.filter(c => c.color === 4);
    // The print sits on the z=-10 face only.
    for (const c of red) expect(c.min[2]).toBe(-10);
  });

  it('respects the part budget by coarsening, then falls back to the AABB with a reason', () => {
    const wheel = mesh('wheel', cylinderX(24, -12, 12));
    const tight = compilePartPrototype(wheel, { ...Q, maxPartCubes: 6 });
    expect(tight.metrics.coarsened).toBeGreaterThan(0);
    expect(tight.cuboids.length).toBeLessThanOrEqual(6);
    const impossible = compilePartPrototype(wheel, { ...Q, maxPartCubes: 1 });
    expect(impossible.source).toBe('aabb-fallback');
    expect(impossible.cuboids).toHaveLength(1);
    expect(impossible.cuboids[0]!.min).toEqual(wheel.bounds.min);
  });

  it('passes studs through and reports an empty part explicitly', () => {
    const stud = { center: [0, -24, 0] as Vec3, up: [0, -1, 0] as Vec3, radius: 6, height: 4 };
    const p = compilePartPrototype(mesh('brick', box(-10, 10, -24, 0, -10, 10), [stud]), Q);
    expect(p.studs).toEqual([stud]);
    const empty = compilePartPrototype({ ...mesh('nothing', []), bounds: { min: [0, 0, 0], max: [0, 0, 0] } }, Q);
    expect(empty.source).toBe('empty');
    expect(empty.cuboids).toEqual([]);
  });

  it('is deterministic and the cache instances once per (part, quality, hollow)', () => {
    const a = compilePartPrototype(mesh('slope', slope()), Q);
    const b = compilePartPrototype(mesh('slope', slope()), Q);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const cache = createPrototypeCache();
    const m = mesh('slope', slope());
    const first = cache.get(m, Q);
    expect(cache.get(m, Q)).toBe(first);
    expect(cache.get(m, Q, { hollow: true })).not.toBe(first);
    expect(cache.get(m, LEGO_ENTITY_QUALITY.high)).not.toBe(first);
    expect(cache.size).toBe(3);
    expect(cache.hits).toBe(1);
  });

  it('resolves quality names and partial overrides', () => {
    expect(resolveEntityQuality()).toEqual(LEGO_ENTITY_QUALITY.balanced);
    expect(resolveEntityQuality('ultra').microcellLdu).toBe(1);
    expect(resolveEntityQuality({ maxModelCubes: 99 })).toEqual({ ...LEGO_ENTITY_QUALITY.balanced, maxModelCubes: 99 });
  });
});

// ─── best-of decomposition ────────────────────────────────────────────────────

/** Dome of radius r (LDraw −Y up): stacked rings, a shape the scan-order greedy merges poorly. */
function dome(r = 30, rings = 12, segments = 24): LdrawTriangle[] {
  const t: LdrawTriangle[] = [];
  for (let j = 0; j < rings; j++) {
    const y0 = -r * Math.cos(j / rings * Math.PI / 2), y1 = -r * Math.cos((j + 1) / rings * Math.PI / 2);
    const r0 = r * Math.sin(j / rings * Math.PI / 2) || 0.01, r1 = r * Math.sin((j + 1) / rings * Math.PI / 2);
    for (let i = 0; i < segments; i++) {
      const a0 = i / segments * 2 * Math.PI, a1 = (i + 1) / segments * 2 * Math.PI;
      t.push(...quad([r0 * Math.cos(a0), y0, r0 * Math.sin(a0)], [r0 * Math.cos(a1), y0, r0 * Math.sin(a1)], [r1 * Math.cos(a1), y1, r1 * Math.sin(a1)], [r1 * Math.cos(a0), y1, r1 * Math.sin(a0)]));
    }
  }
  return t;
}

/** The set of (lattice cell, colour) a prototype's cuboids occupy, at its own microcell from its own AABB corner. */
function occupiedCells(p: { cuboids: Array<{ min: Vec3; max: Vec3; color: number }>; boundsLdu: { min: Vec3 }; microcellLdu: number }): Set<string> {
  const cells = new Set<string>();
  const o = p.boundsLdu.min, cell = p.microcellLdu;
  for (const c of p.cuboids) {
    const lo = c.min.map((v, i) => Math.round((v - o[i]!) / cell));
    // A flat part (zero extent on an axis) still occupies one cell row there.
    const hi = c.max.map((v, i) => Math.max(lo[i]! + 1, Math.ceil((v - o[i]!) / cell - 1e-9)));
    for (let y = lo[1]!; y < hi[1]!; y++) for (let z = lo[2]!; z < hi[2]!; z++) for (let x = lo[0]!; x < hi[0]!; x++) cells.add(`${x},${y},${z}:${c.color}`);
  }
  return cells;
}

describe('best-of decomposition', () => {
  const cases: Array<[string, LdrawTriangle[], { hollow?: boolean }]> = [
    ['slope', slope(), {}], ['wheel', cylinderX(24, -12, 12), {}], ['wedge', wedge(), {}], ['dome', dome(), {}],
    ['canopy', box(-20, 20, -24, 0, -20, 20, 'xXyzZ'), { hollow: true }],
    ['printed', [...box(-20, 20, -24, 0, -20, 20, 'xXyYzZ'), ...quad([-20, -24, -20], [20, -24, -20], [20, 0, -20], [-20, 0, -20], 4)], {}],
  ];

  it('tiles exactly the same cells as the greedy merge, in the same colours, with no more cuboids', () => {
    for (const [name, tris, opts] of cases) {
      const g = compilePartPrototype(mesh(name, tris), Q, opts);
      const b = compilePartPrototype(mesh(name, tris), Q, { ...opts, decomposition: 'best-of' });
      expect(b.microcellLdu, name).toBe(g.microcellLdu);
      expect(b.source, name).toBe(g.source);
      expect(b.cuboids.length, name).toBeLessThanOrEqual(g.cuboids.length);
      expect(occupiedCells(b), name).toEqual(occupiedCells(g));
      // Volume is a consequence of identical cells, but check it independently of the cell helper.
      const vol = (p: { cuboids: Array<{ min: Vec3; max: Vec3 }> }): number => p.cuboids.reduce((n, c) => n + volume(c), 0);
      expect(vol(b), name).toBeCloseTo(vol(g), 6);
    }
  });

  it('needs strictly fewer cuboids for a dome and leaves a box part alone', () => {
    const g = compilePartPrototype(mesh('dome', dome()), Q);
    const b = compilePartPrototype(mesh('dome', dome()), Q, { decomposition: 'best-of' });
    // 80 until 2026-12-30: one of its regions is skinned since FID-12 (`growRegions`), and the stair under it is trimmed.
    expect(g.cuboids.length).toBe(82);
    expect(b.cuboids.length).toBeLessThan(g.cuboids.length);
    const boxPart = compilePartPrototype(mesh('brick', box(-20, 20, -24, 0, -10, 10)), Q, { decomposition: 'best-of' });
    expect(boxPart.source).toBe('exact-box');
    expect(boxPart.cuboids).toHaveLength(1);
  });

  it('keeps a finer microcell where the greedy merge had to coarsen to meet the cap', () => {
    // At 2 LDU under a 256 cap the greedy dome exceeds the cap and coarsens to 4 LDU; best-of fits under it at 2 LDU.
    const g = compilePartPrototype(mesh('dome', dome()), Q2);
    const b = compilePartPrototype(mesh('dome', dome()), Q2, { decomposition: 'best-of' });
    expect(g.metrics.coarsened).toBe(1);
    expect(b.metrics.coarsened).toBe(0);
    expect(b.microcellLdu).toBe(2);
    expect(b.cuboids.length).toBeLessThanOrEqual(Q2.maxPartCubes);
  });

  it('is deterministic and keyed separately in the cache', () => {
    const a = compilePartPrototype(mesh('dome', dome()), Q, { decomposition: 'best-of' });
    const b = compilePartPrototype(mesh('dome', dome()), Q, { decomposition: 'best-of' });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const cache = createPrototypeCache();
    const m = mesh('dome', dome());
    const greedy = cache.get(m, Q);
    const best = cache.get(m, Q, { decomposition: 'best-of' });
    expect(best).not.toBe(greedy);
    expect(cache.get(m, Q, { decomposition: 'best-of' })).toBe(best);
    expect(cache.size).toBe(2);
  });

  it('exposes the lattice stages and the three merges, all covering the same cells', () => {
    const m = mesh('wedge', wedge());
    const fine = rasterizeSurface(m.triangles, m.bounds.min, m.bounds.max, Q.microcellLdu / 2);
    fillInterior(fine, false);
    const coarse = downsample(fine);
    const solid = Array.from(coarse.solid).reduce((n, v) => n + v, 0);
    const cellsOf = (cs: Array<{ min: Vec3; max: Vec3; color: number }>): Set<string> => occupiedCells({ cuboids: cs, boundsLdu: { min: m.bounds.min }, microcellLdu: Q.microcellLdu });
    const g = greedyCuboids(coarse, m.bounds.max);
    const ordered = greedyCuboidsOrdered(coarse, m.bounds.max, [0, 2, 1]);
    const mb = maxBoxCuboids(coarse, m.bounds.max);
    const best = bestOfCuboids(coarse, m.bounds.max);
    expect(ordered.length).toBe(g.length); // [0, 2, 1] is the shipped scan order
    expect(cellsOf(g).size).toBe(solid);
    for (const c of [ordered, mb, best]) expect(cellsOf(c)).toEqual(cellsOf(g));
    expect(best.length).toBe(Math.min(g.length, mb.length, ...[[0, 1, 2], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map(o => greedyCuboidsOrdered(coarse, m.bounds.max, o as [number, number, number]).length)));
  });
});

// ─── Sloped-face skins (FID-10) ──────────────────────────────────────────────

/** A skin's eight corners, part-local LDU. */
const skinCorners = (s: PartSkin): Vec3[] => {
  const out: Vec3[] = [];
  for (let k = 0; k < 8; k++) {
    const f = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1];
    out.push([0, 1, 2].map(i => s.centre[i]! + f[0]! * s.half[0] * s.axes[0][i]! + f[1]! * s.half[1] * s.axes[1][i]! + f[2]! * s.half[2] * s.axes[2][i]!) as Vec3);
  }
  return out;
};
const dotv = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('sloped-face skins', () => {
  // The slope's ramp runs from (y -24, z 0) down to (y 0, z 40): outward normal up (-Y) and forward (+Z).
  const N: Vec3 = (() => { const l = Math.hypot(40, 24); return [0, -40 / l, 24 / l]; })();
  const PLANE = dotv(N, [0, 0, 40]);

  for (const q of [Q2]) {
    it(`covers a flat slope face with one skin on the true plane, over every step (${q.microcellLdu} LDU)`, () => {
      const p = compilePartPrototype(mesh('slope', slope()), q);
      expect(p.skins).toHaveLength(1);
      const s = p.skins![0]!;
      // Right-handed axes, the third the outward normal.
      for (let i = 0; i < 3; i++) expect(s.axes[2][i]).toBeCloseTo(N[i]!, 6);
      const c = [s.axes[0][1] * s.axes[1][2] - s.axes[0][2] * s.axes[1][1], s.axes[0][2] * s.axes[1][0] - s.axes[0][0] * s.axes[1][2], s.axes[0][0] * s.axes[1][1] - s.axes[0][1] * s.axes[1][0]];
      for (let i = 0; i < 3; i++) expect(c[i]).toBeCloseTo(s.axes[2][i]!, 9);
      // It spans the whole face: 20 wide, 46.65 along the fall.
      expect([2 * s.half[0], 2 * s.half[1]].sort((a, b) => a - b).map(v => Math.round(v * 100) / 100)).toEqual([20, 46.65]);
      // Its outer face is on or just over the plane (by the steps' protrusion, at most 1.5 cells) and its inner
      // face reaches back to the plane.
      const outer = dotv(N, s.centre) + s.half[2], inner = dotv(N, s.centre) - s.half[2];
      expect(outer - PLANE).toBeGreaterThanOrEqual(-1e-9);
      expect(outer - PLANE).toBeLessThanOrEqual(1.5 * q.microcellLdu + 1e-9);
      expect(inner).toBeLessThanOrEqual(PLANE + 1e-9);
      // No step corner stands proud of the skin's outer face.
      for (const cb of p.cuboids) for (let k = 0; k < 8; k++) {
        const v: Vec3 = [k & 1 ? cb.max[0] : cb.min[0], k & 2 ? cb.max[1] : cb.min[1], k & 4 ? cb.max[2] : cb.min[2]];
        expect(dotv(N, v)).toBeLessThanOrEqual(outer + 1e-6);
      }
      expect(p.metrics.skinnedFaces).toBe(1);
    });
  }

  it('draws a triangular sloped face (a corner slope) as strips on one plane covering the triangle', () => {
    // Base square at y 0, apex over the (0, 0) corner: the inclined face is the triangle (40,0,0) (0,0,40) (0,-24,0).
    const tris: LdrawTriangle[] = [
      { a: [40, 0, 0], b: [0, 0, 40], c: [0, -24, 0], color: 16 },
      { a: [0, 0, 0], b: [40, 0, 0], c: [0, -24, 0], color: 16 },
      { a: [0, 0, 0], b: [0, 0, 40], c: [0, -24, 0], color: 16 },
    ];
    const p = compilePartPrototype(mesh('corner', tris), Q2);
    expect(p.skins!.length).toBeGreaterThan(1);
    expect(p.skins!.length).toBeLessThanOrEqual(24);
    const n0 = p.skins![0]!.axes[2];
    for (const s of p.skins!) for (let i = 0; i < 3; i++) expect(s.axes[2][i]).toBeCloseTo(n0[i]!, 9);
    // Outward: up and away from the apex corner.
    expect(n0[1]).toBeLessThan(0);
    expect(n0[0]).toBeGreaterThan(0);
    // The strips' area is the triangle's within 15 percent (their outline steps on the 2 LDU grid).
    const tri = 0.5 * Math.hypot(...([[0, 24, 40], [40, 24, 0]].reduce((a, b) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!]) as [number, number, number]));
    const area = p.skins!.reduce((sum, s) => sum + 4 * s.half[0] * s.half[1], 0);
    expect(area / tri).toBeGreaterThan(0.85);
    expect(area / tri).toBeLessThan(1.15);
  });

  it('ships no sliver skin where a triangular outline ends just past its grid', () => {
    // At 37.97 LDU the corner face's outline, on its own diagonal frame, ends 0.012 LDU past a 4 LDU grid line: the
    // last row's strip was a sliver that shipped as a hair-thin skin (the kind 29119 has at 8 LDU).
    const e = 37.97;
    const tris: LdrawTriangle[] = [
      { a: [e, 0, 0], b: [0, 0, e], c: [0, -24, 0], color: 16 },
      { a: [0, 0, 0], b: [e, 0, 0], c: [0, -24, 0], color: 16 },
      { a: [0, 0, 0], b: [0, 0, e], c: [0, -24, 0], color: 16 },
    ];
    {
      const p = compilePartPrototype(mesh('corner-sliver', tris), Q2);
      expect(p.skins?.length ?? 0).toBeGreaterThan(1);
      for (const s of p.skins!) expect(Math.min(2 * s.half[0], 2 * s.half[1])).toBeGreaterThanOrEqual(0.1);
    }
  });

  it('leaves a dome mostly stepped, axis-aligned faces and translucent parts stepped, and counts what it leaves', () => {
    // A dome's facets grow into regions (FID-12), but a region ships only where each of its skins covers
    // SKIN_REGION_MIN_AREA_PER_SKIN of face: this 24 x 12 facet hemisphere ships at most a couple.
    const d = compilePartPrototype(mesh('dome', dome()), Q2);
    expect(d.skins?.length ?? 0).toBeLessThanOrEqual(2);
    expect(d.metrics.steppedSlopeArea).toBeGreaterThan(1000);
    expect(d.metrics.steppedSlopeArea!).toBeGreaterThan(4 * (d.metrics.skinnedSlopeArea ?? 0));
    expect(compilePartPrototype(mesh('brick', box(-20, 20, -24, 0, -10, 10)), Q2).skins).toBeUndefined();
    // A wedge plate's flat top is axis-aligned; its diagonal side is a flat face off every axis and is skinned.
    const w = compilePartPrototype(mesh('wedge', wedge()), Q2);
    expect(w.skins).toHaveLength(1);
    expect(w.skins![0]!.axes[2].map(v => Math.round(v * 1000) / 1000 + 0)).toEqual([0.707, 0, 0.707]);
    expect(compilePartPrototype(mesh('glass', slope()), Q2, { hollow: true }).skins).toBeUndefined();
  });

  it('cuts a coarsened part\'s stair back so its skin stands at most 3 LDU proud, and reaches the skin down past the cut', () => {
    // Uncut, the stair stands further past the face the coarser the cell (31 degrees: 3.6 LDU at 4 LDU, more at 8),
    // and a skin lifted over it would float in front of the part.
    for (const q of [Q, { ...Q, microcellLdu: 8 }]) {
      const p = compilePartPrototype(mesh('slope', slope()), q);
      expect(p.skins).toHaveLength(1);
      const s = p.skins![0]!;
      const outer = dotv(N, s.centre) + s.half[2], inner = dotv(N, s.centre) - s.half[2];
      expect(outer - PLANE).toBeLessThanOrEqual(3 + 1e-9);
      expect(inner).toBeLessThan(PLANE);
      // No stair corner stands through the skin.
      for (const cb of p.cuboids) for (let k = 0; k < 8; k++) {
        const v: Vec3 = [k & 1 ? cb.max[0] : cb.min[0], k & 2 ? cb.max[1] : cb.min[1], k & 4 ? cb.max[2] : cb.min[2]];
        expect(dotv(N, v)).toBeLessThanOrEqual(outer + 1e-6);
      }
      // And nothing between the skin and the stair is open: every cuboid corner above the skin's inner face is under it.
      const gapCorners = p.cuboids.flatMap(cb => [0, 1, 2, 3, 4, 5, 6, 7].map(k => [k & 1 ? cb.max[0] : cb.min[0], k & 2 ? cb.max[1] : cb.min[1], k & 4 ? cb.max[2] : cb.min[2]] as Vec3));
      expect(Math.max(...gapCorners.map(v => dotv(N, v)))).toBeGreaterThanOrEqual(inner - 1e-6);
    }
  });

  it('leaves no hair-thin cuboid behind a cut stair cell (the far-sliver row goes with it)', () => {
    // The ramp ends 0.05 LDU past a 4 LDU grid plane: that last row folds into the cell before it only while that
    // cell is solid; with the cell cut, it shipped as a 0.05 LDU cuboid (11377: 25 -> 107 placed at 4 LDU).
    const tris: LdrawTriangle[] = [
      ...quad([-10, -24, 0], [10, -24, 0], [10, 0, 0], [-10, 0, 0]),
      ...quad([-10, -24, 0], [10, -24, 0], [10, 0, 40.05], [-10, 0, 40.05]),
      { a: [-10, -24, 0], b: [-10, 0, 0], c: [-10, 0, 40.05], color: 16 },
      { a: [10, -24, 0], b: [10, 0, 0], c: [10, 0, 40.05], color: 16 },
    ];
    for (const q of [Q, { ...Q, microcellLdu: 8 }]) {
      const p = compilePartPrototype(mesh('slope-sliver', tris), q);
      expect(p.skins).toHaveLength(1);
      for (const c of p.cuboids) expect(Math.min(c.max[0] - c.min[0], c.max[1] - c.min[1], c.max[2] - c.min[2])).toBeGreaterThanOrEqual(0.1);
    }
  });

  // ── Curved slopes (FID-12): bands of skins following the curve ──

  /**
   * A curved slope like 15068: 40 wide (X), the top an arc of radius 58 centred over the back wall that falls 16 LDU
   * over 40 (z -20 -> 20), `facets` flat facets, closed, solid. Profile in (z, y) with LDraw -Y up.
   */
  const R = 58, ZC = -20, YC = -16 + R;
  function curvedSlope(facets = 8, x0 = -20, x1 = 20): LdrawTriangle[] {
    const tMax = Math.asin(40 / R);
    const arc: Array<[number, number]> = Array.from({ length: facets + 1 }, (_, i) => {
      const t = tMax * i / facets;
      return [ZC + R * Math.sin(t), YC - R * Math.cos(t)];
    });
    // Profile, counter-clockwise: the arc from the back top (-20, -16) to the front foot (20, 0), then back along the
    // bottom and up the back wall.
    const profile: Array<[number, number]> = [...arc, [-20, 0]];
    const tris: LdrawTriangle[] = [];
    for (let i = 0; i < profile.length; i++) {
      const [za, ya] = profile[i]!, [zb, yb] = profile[(i + 1) % profile.length]!;
      tris.push(...quad([x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]));
    }
    // End caps: a fan from the back foot (the profile is convex).
    for (const x of [x0, x1]) for (let i = 0; i + 1 < arc.length; i++) {
      tris.push({ a: [x, 0, -20], b: [x, arc[i]![1], arc[i]![0]], c: [x, arc[i + 1]![1], arc[i + 1]![0]], color: 16 });
    }
    return tris;
  }
  const radial = (p: Vec3): number => Math.hypot(p[2] - ZC, p[1] - YC);

  it('draws a curved slope as bands of skins following the curve, over every step (FID-12)', () => {
    const p = compilePartPrototype(mesh('curved', curvedSlope()), Q2);
    // Eight facets of 5.5 degrees, 5.5 LDU across: the first is within 5 degrees of flat and stays a cuboid top; the
    // rest merge into bands at least 8 LDU across, fewer skins than facets.
    expect(p.skins?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(p.skins!.length).toBeLessThan(8);
    for (const s of p.skins!) {
      const n = s.axes[2];
      // Each band turns about the curve's axis (X) only, and faces out: up (-Y) and forward (+Z).
      expect(Math.abs(n[0])).toBeLessThan(1e-9);
      expect(n[1]).toBeLessThan(0);
      expect(n[2]).toBeGreaterThan(0);
      // Spans the part's width along the axis.
      const along = s.axes.findIndex(a => Math.abs(a[0]) > 0.999);
      expect(along).toBeGreaterThanOrEqual(0);
      expect(2 * s.half[along as 0 | 1]).toBeCloseTo(40, 6);
      // Lies on the curve: every corner of its outer face within 3 LDU outside the arc and 1.5 inside it.
      for (const v of skinCorners(s)) {
        const w = dotv(n, v) - dotv(n, s.centre);
        if (w < s.half[2] - 1e-9) continue;
        expect(radial(v)).toBeLessThanOrEqual(R + 3 + 1e-6);
        expect(radial(v)).toBeGreaterThanOrEqual(R - 1.5);
      }
      // No step corner over the band's outline stands proud of its outer face.
      const outer = dotv(n, s.centre) + s.half[2];
      const [e1, e2] = s.axes;
      for (const cb of p.cuboids) for (let k = 0; k < 8; k++) {
        const v: Vec3 = [k & 1 ? cb.max[0] : cb.min[0], k & 2 ? cb.max[1] : cb.min[1], k & 4 ? cb.max[2] : cb.min[2]];
        const d: Vec3 = [v[0] - s.centre[0], v[1] - s.centre[1], v[2] - s.centre[2]];
        if (Math.abs(dotv(d, e1)) > s.half[0] - 1e-6 || Math.abs(dotv(d, e2)) > s.half[1] - 1e-6) continue;
        expect(dotv(n, v)).toBeLessThanOrEqual(outer + 1e-6);
      }
    }
    // Neighbouring bands turn by under 25 degrees: one surface, not a crease.
    const angles = p.skins!.map(s => Math.atan2(s.axes[2][2], -s.axes[2][1]) * 180 / Math.PI).sort((a, b) => a - b);
    for (let i = 1; i < angles.length; i++) expect(angles[i]! - angles[i - 1]!).toBeLessThan(25);
    // The bands cover the arc past its flat first facet: 7 of the 8 facets' 40 x 5.5 LDU.
    const covered = p.skins!.reduce((a, s) => a + 4 * s.half[0] * s.half[1], 0);
    const facet = 2 * R * Math.sin(Math.asin(40 / R) / 16) * 40;
    expect(covered / (7 * facet)).toBeGreaterThan(0.9);
    expect(covered / (7 * facet)).toBeLessThan(1.1);
    expect(p.metrics.steppedBy?.curved ?? 0).toBe(0);
  });

  it('lets no step stand through a skin anywhere on its outer face, not only at the cuboids\' corners', () => {
    // A long stair box crossing a skin's outline between its corners stood up to 3 LDU through it: on the device the
    // face read dotted (77092's trunk wedges, output/open-1230b/FID-10b/r2/77092-v1spot-crop.png). Sampled on a
    // 0.5 LDU grid, 0.05 LDU off the outer face; a step further than 2 cells out is a feature on the face (it keeps
    // its place), anything closer must be under the skin.
    const corner: LdrawTriangle[] = [
      { a: [40, 0, 0], b: [0, 0, 40], c: [0, -24, 0], color: 16 },
      { a: [0, 0, 0], b: [40, 0, 0], c: [0, -24, 0], color: 16 },
      { a: [0, 0, 0], b: [0, 0, 40], c: [0, -24, 0], color: 16 },
    ];
    let samples = 0;
    for (const [name, tris] of [['curved', curvedSlope()], ['curved-wide', curvedSlope(12, -40, 40)], ['slope', slope()], ['corner', corner], ['wedge', wedge()], ['cone', coneWedge()]] as const) {
      for (const q of [Q2, Q]) {
        const p = compilePartPrototype(mesh(name, [...tris]), q);
        for (const s of p.skins ?? []) {
          const [e1, e2, e3] = s.axes;
          for (let a = -s.half[0]; a <= s.half[0] + 1e-9; a += 0.5) for (let b = -s.half[1]; b <= s.half[1] + 1e-9; b += 0.5) {
            const pt = [0, 1, 2].map(i => s.centre[i]! + a * e1[i]! + b * e2[i]! + (s.half[2] + 0.05) * e3[i]!);
            samples++;
            const hit = p.cuboids.find(c => pt.every((v, i) => v > c.min[i]! + 1e-6 && v < c.max[i]! - 1e-6));
            if (!hit) continue;
            // How far the box reaches past the sample along the normal: a feature stands more than 2 cells out.
            let reach = Infinity;
            for (let i = 0; i < 3; i++) { const d = e3[i]!; if (d > 1e-9) reach = Math.min(reach, (hit.max[i]! - pt[i]!) / d); else if (d < -1e-9) reach = Math.min(reach, (hit.min[i]! - pt[i]!) / d); }
            expect(reach, `${name} @${q.microcellLdu}`).toBeGreaterThan(2 * q.microcellLdu);
          }
        }
      }
    }
    expect(samples).toBeGreaterThan(1000);
  });

  /**
   * A rounded wedge's top (50955 / 50956 type): a quarter CONE, its rim an arc of radius 60 at y 0 rising to an arc
   * of radius 20 at y -16, `facets` facets round 90 degrees, closed and solid. Doubly curved in the sense that no one
   * axis is square to every facet normal, so the cylinder bands do not apply.
   */
  function coneWedge(facets = 12): LdrawTriangle[] {
    const Ro = 60, Ri = 20, H = -16;
    const at = (r: number, y: number, i: number): Vec3 => { const a = (i / facets) * Math.PI / 2; return [r * Math.cos(a), y, r * Math.sin(a)]; };
    const t: LdrawTriangle[] = [];
    for (let i = 0; i < facets; i++) {
      const o0 = at(Ro, 0, i), o1 = at(Ro, 0, i + 1), i0 = at(Ri, H, i), i1 = at(Ri, H, i + 1);
      t.push(...quad(i0, i1, o1, o0));                                                        // the cone
      t.push(...quad(at(Ri, H, i), at(Ri, H, i + 1), at(Ri, 0, i + 1), at(Ri, 0, i)));          // inner wall
      t.push(...quad(at(Ri, 0, i), at(Ri, 0, i + 1), o1, o0));                                // bottom
    }
    for (const i of [0, facets]) t.push({ a: at(Ri, 0, i), b: at(Ri, H, i), c: at(Ro, 0, i), color: 16 });  // end caps
    return t;
  }
  /** How far a point lies off the cone (along the profile's normal), LDU. */
  const offCone = (p: Vec3): number => {
    const r = Math.hypot(p[0], p[2]);
    // The profile line from (60, 0) to (20, -16), as (r, y): outward normal (16, -40) normalised.
    const l = Math.hypot(16, 40);
    return ((r - 60) * 16 + (p[1] - 0) * -40) / l;
  };

  it('draws a rounded wedge\'s cone as skins on near planes, over every step (FID-12, 77092\'s trunk stipple)', () => {
    // 77092's trunk read as a diagonal stipple at 9f8394a9: the planner moved 50955 / 50956 from 4 to 2 LDU, where their
    // cone, kept as a stair, aliases finely (output/open-1230b/FID-10b/grain-diff.txt).
    for (const q of [Q2, Q]) {
      const p = compilePartPrototype(mesh('cone-wedge', coneWedge()), q);
      expect(p.skins?.length ?? 0, `@${q.microcellLdu}`).toBeGreaterThanOrEqual(2);
      const coneArea = (Math.PI / 4) * (60 + 20) * Math.hypot(40, 16);
      const covered = p.skins!.filter(s => s.axes[2][1] < -0.1).reduce((a, s) => a + 4 * s.half[0] * s.half[1], 0);
      // At 2 LDU the cone is covered; at 4 its 4 LDU outline grid leaves stair cells the trim may not cut (their centres
      // fall outside the outline) standing too proud under some regions, which keep their steps, as a corner slope's do
      // at 4 LDU. TODO(coarse-outline-trim).
      expect(covered / coneArea, `@${q.microcellLdu}`).toBeGreaterThan(q.microcellLdu === 2 ? 0.75 : 0.3);
      for (const s of p.skins!) {
        if (s.axes[2][1] >= -0.1) continue;
        for (const v of skinCorners(s)) {
          const w = dotv(s.axes[2], v) - dotv(s.axes[2], s.centre);
          if (w < s.half[2] - 1e-9) continue;
          // The skin's lift over the steps (at most 3 LDU) plus its region's bow off the cone (at most 1).
          expect(Math.abs(offCone(v)), `@${q.microcellLdu}`).toBeLessThanOrEqual(3 + 1 + 1e-6);
        }
      }
      expect(p.metrics.steppedBy?.curved ?? 0, `@${q.microcellLdu}`).toBe(0);
    }
  });

  it('gives two flat faces meeting at under 25 degrees a skin each, on its own true plane (FID-12)', () => {
    // A double-pitch roof face, 40 wide: 16 degrees over the back half, 34 over the front, both 20 LDU deep.
    const y1 = -40 * 0 - 20 * Math.tan(34 * Math.PI / 180), y0 = y1 - 20 * Math.tan(16 * Math.PI / 180);
    const profile: Array<[number, number]> = [[-20, y0], [0, y1], [20, 0], [-20, 0]];
    const tris: LdrawTriangle[] = [];
    for (let i = 0; i < profile.length; i++) {
      const [za, ya] = profile[i]!, [zb, yb] = profile[(i + 1) % profile.length]!;
      tris.push(...quad([-20, ya, za], [20, ya, za], [20, yb, zb], [-20, yb, zb]));
    }
    for (const x of [-20, 20]) tris.push({ a: [x, 0, -20], b: [x, y0, -20], c: [x, y1, 0], color: 16 }, { a: [x, 0, -20], b: [x, y1, 0], c: [x, 0, 20], color: 16 });
    const p = compilePartPrototype(mesh('double-pitch', tris), Q2);
    expect(p.skins).toHaveLength(2);
    const tilts = p.skins!.map(s => Math.round(Math.atan2(s.axes[2][2], -s.axes[2][1]) * 180 / Math.PI * 1000) / 1000).sort((a, b) => a - b);
    expect(tilts).toEqual([16, 34]);
  });

  it('keeps a closed cylinder (a wheel) and a round brick\'s side stepped, and counts them as round (FID-12)', () => {
    const wheel = compilePartPrototype(mesh('wheel', cylinderX(24, -12, 12)), Q2);
    expect(wheel.skins).toBeUndefined();
    expect(wheel.metrics.steppedBy?.round ?? 0).toBeGreaterThan(1000);
    // A 2 x 2 round brick: its side's axis is vertical, so its facets have no step tops to alias.
    const tris: LdrawTriangle[] = [];
    const segs = 16, r = 20;
    for (let i = 0; i < segs; i++) {
      const a0 = i / segs * 2 * Math.PI, a1 = (i + 1) / segs * 2 * Math.PI;
      const p0: Vec3 = [r * Math.cos(a0), 0, r * Math.sin(a0)], p1: Vec3 = [r * Math.cos(a1), 0, r * Math.sin(a1)];
      tris.push(...quad(p0, p1, [p1[0], -24, p1[2]], [p0[0], -24, p0[2]]));
      tris.push({ a: [0, 0, 0], b: p0, c: p1, color: 16 }, { a: [0, -24, 0], b: [p0[0], -24, p0[2]], c: [p1[0], -24, p1[2]], color: 16 });
    }
    const round = compilePartPrototype(mesh('round', tris), Q2);
    expect(round.skins).toBeUndefined();
    expect(round.metrics.steppedBy?.round ?? 0).toBeGreaterThan(1000);
  });

  it('counts the skins in the grain plan and books a skin the coarser grain drops as a loss (skin-budget)', () => {
    // Without the loss term the planner saw a slope's skins as cuboids to save for nothing: on the four favourites'
    // plans at their shipped budget pressure it gave up 17-21 percent of the skinned slope area first
    // (`_skin_budget_policy.ts`, output/open-1230b/FID-10b/policy.txt).
    const parts: GrainPlanPart[] = [
      { key: 'curved', mesh: mesh('curved', curvedSlope()), placements: 30, hollow: false },
      { key: 'curved-wide', mesh: mesh('curved-wide', curvedSlope(12, -40, 40)), placements: 10, hollow: false },
      { key: 'wheel', mesh: mesh('wheel', cylinderX(24, -12, 12)), placements: 20, hollow: false },
      { key: 'slope', mesh: mesh('slope', slope()), placements: 20, hollow: false },
    ];
    const cache = createPrototypeCache();
    const free = planPartGrains(parts, Q2, cache, { decomposition: 'greedy', budget: Number.MAX_SAFE_INTEGER });
    // Every prototype's skins are in the plan's own cuboid sum.
    const at2 = parts.reduce((a, p) => { const pr = cache.get(p.mesh, Q2, { hollow: false, decomposition: 'greedy', preserveSurface: false }); return a + p.placements * (pr.cuboids.length + (pr.skins?.length ?? 0)); }, 0);
    expect(free.summary.cuboidsAtRequested).toBe(at2);
    expect(free.summary.skinsAtRequested).toBeGreaterThan(0);
    let strictly = 0;
    for (const share of [0.3, 0.4, 0.5, 0.6, 0.7]) {
      const budget = Math.round(free.summary.cuboidsAtRequested * share);
      const blind = planPartGrains(parts, Q2, cache, { decomposition: 'greedy', budget, skinAreaWeight: 0 });
      const weighed = planPartGrains(parts, Q2, cache, { decomposition: 'greedy', budget });
      for (const p of [blind, weighed]) if (p.summary.fits) expect(p.summary.cuboids).toBeLessThanOrEqual(budget);
      expect(weighed.summary.skinnedSlopeArea).toBeGreaterThanOrEqual(blind.summary.skinnedSlopeArea);
      if (weighed.summary.skinnedSlopeArea > blind.summary.skinnedSlopeArea) strictly++;
    }
    expect(strictly).toBeGreaterThan(0);
  });

  it('keeps a skin within its own geometry: no skin corner leaves the part AABB by more than its lift', () => {
    const p = compilePartPrototype(mesh('slope', slope()), Q2);
    const s = p.skins![0]!;
    const lift = s.half[2] * 2;
    for (const v of skinCorners(s)) for (let i = 0; i < 3; i++) {
      expect(v[i]).toBeGreaterThanOrEqual(p.boundsLdu.min[i]! - lift - 1e-6);
      expect(v[i]).toBeLessThanOrEqual(p.boundsLdu.max[i]! + lift + 1e-6);
    }
  });
});

// ─── Silhouette fidelity and the per-part grain plan ─────────────────────────

describe('silhouetteIoU', () => {
  it('scores a box part as exact and a cylinder finer the finer the grain', () => {
    const brick = mesh('brick', box(-20, 20, -24, 0, -10, 10));
    expect(silhouetteIoU(silhouetteReference(brick), compilePartPrototype(brick, Q).cuboids)).toBeCloseTo(1, 3);
    const wheel = mesh('wheel', cylinderX(24, -12, 12));
    const ref = silhouetteReference(wheel);
    const at = (cell: number): number => silhouetteIoU(ref, compilePartPrototype(wheel, { ...Q, microcellLdu: cell, maxPartCubes: 4096 }).cuboids);
    const [c8, c4, c2] = [at(8), at(4), at(2)];
    expect(c8).toBeLessThan(c4);
    expect(c4).toBeLessThan(c2);
    expect(c2).toBeLessThan(1);
    expect(c8).toBeGreaterThan(0.6);
    expect(ref.areaLdu2).toBeGreaterThan(0);
  });
});

describe('large moulds keep the grain asked for', () => {
  it('compiles a coaster-quarter-sized part (274 x 98 x 274 LDU) at 2 LDU, not silently at 4 (FID-02)', () => {
    // 80566's bounds: 7.36M one-LDU fine cells at 2 LDU, over the old 6M lattice guard, so it was compiled at
    // 4 LDU while every grain plan listed it at 2 - and a pinned smooth track left it coarse (2026-10-27).
    const quarter = mesh('quarter', box(0, 274, -18, 80, 0, 274));
    const proto = compilePartPrototype(quarter, { ...Q, microcellLdu: 2, maxPartCubes: 4096 });
    expect(proto.microcellLdu).toBe(2);
    expect(proto.metrics.coarsened).toBe(0);
  });
});

describe('planPartGrains', () => {
  const fine: LegoEntityQuality = { ...Q, microcellLdu: 2, maxPartCubes: 4096 };
  const parts = (): GrainPlanPart[] => [
    { key: 'wheel', mesh: mesh('wheel', cylinderX(24, -12, 12)), placements: 20, hollow: false },
    { key: 'slope', mesh: mesh('slope', slope()), placements: 20, hollow: false },
    { key: 'brick', mesh: mesh('brick', box(-20, 20, -24, 0, -10, 10)), placements: 100, hollow: false },
  ];
  const sum = (r: Record<string, number>): number => Object.values(r).reduce((a, b) => a + b, 0);

  it('keeps every part at the requested grain when the model already fits', () => {
    const plan = planPartGrains(parts(), fine, createPrototypeCache(), { decomposition: 'greedy', budget: 1_000_000 });
    expect([...plan.grains.values()]).toEqual([2, 2, 2]);
    expect(plan.summary).toMatchObject({ requestedMicrocellLdu: 2, coarsestMicrocellLdu: PLANNER_COARSEST_LDU, partsCoarsened: 0, placementsCoarsened: 0, fits: true, steps: 0 });
    expect(plan.summary.cuboids).toBe(plan.summary.cuboidsAtRequested);
    expect(plan.summary.fidelity).toBe(plan.summary.fidelityAtRequested);
    expect(plan.summary.partsAtGrain).toEqual({ '2': 3 });
  });

  it('does not read a coarse grain\'s collapsed cuboid as a perfect box', () => {
    // A 1x1-round-brick shape: 20 LDU across and 20 tall. At 8 LDU its lattice
    // is a single bbox-filling cell, and `compilePartPrototype` labels ANY such
    // cuboid `exact-box` — its "reached only by coarsening" guard counts only
    // its own internal loop, which the planner never triggers because it walks
    // the ladder by passing `microcellLdu`.
    const round = mesh('round', cylinderX(10, -10, 10));
    const coarse = compilePartPrototype(round, { ...fine, microcellLdu: 8 });
    expect(coarse.cuboids).toHaveLength(1);
    expect(coarse.source).toBe('exact-box'); // the trap, pinned deliberately

    // Reading that label as a perfect silhouette told the planner a cylinder
    // turned into a cube scored 1.000 against 0.931 at 4 LDU — better AND
    // cheaper — so round parts were coarsened first and read as squares up
    // close. Coarsening one must cost fidelity.
    const plan = planPartGrains(
      [{ key: 'round', mesh: round, placements: 50, hollow: false }],
      fine, createPrototypeCache(), { decomposition: 'greedy', budget: 60 },
    );
    expect(plan.grains.get('round')).toBeGreaterThan(2);
    expect(plan.summary.fidelity).toBeLessThan(0.99);
    expect(plan.summary.fidelity).toBeLessThan(plan.summary.fidelityAtRequested);
  });

  it('coarsens individual parts until the model fits, never a box part, never past a plate', () => {
    const cache = createPrototypeCache();
    const full = planPartGrains(parts(), fine, cache, { decomposition: 'greedy', budget: 1_000_000 }).summary.cuboidsAtRequested;
    const budget = Math.round(full * 0.4);
    const plan = planPartGrains(parts(), fine, cache, { decomposition: 'greedy', budget, fixedCuboids: 7 });
    expect(plan.summary.fits).toBe(true);
    expect(plan.summary.cuboids).toBeLessThanOrEqual(budget);
    expect(plan.summary.fixedCuboids).toBe(7);
    expect(plan.summary.partsCoarsened).toBeGreaterThan(0);
    expect(plan.summary.steps).toBeGreaterThan(0);
    // A box is one cuboid at any grain: nothing to save, so it is never touched.
    expect(plan.grains.get('brick')).toBe(2);
    for (const cell of plan.grains.values()) expect(cell).toBeLessThanOrEqual(PLANNER_COARSEST_LDU);
    expect(sum(plan.summary.partsAtGrain)).toBe(3);
    expect(sum(plan.summary.placementsAtGrain)).toBe(140);
    expect(plan.summary.fidelity).toBeLessThanOrEqual(plan.summary.fidelityAtRequested);
    expect(plan.summary.fidelity).toBeGreaterThan(0.5);
  });

  it('takes the step that loses the least silhouette per cuboid saved', () => {
    // Independently rank each part's first useful coarsening; the planner's one step must be the cheapest.
    const cache = createPrototypeCache();
    const candidates = parts().filter(p => p.key !== 'brick');
    const ranked = candidates.map(p => {
      const ref = silhouetteReference(p.mesh);
      const at = (cell: number) => { const c = cache.get(p.mesh, { ...fine, microcellLdu: cell }, { decomposition: 'greedy' }).cuboids; return { n: c.length, iou: silhouetteIoU(ref, c) }; };
      const cur = at(2);
      const next = [4, 8].map(at).find(m => m.n < cur.n)!;
      return { key: p.key, priority: (p.placements * ref.areaLdu2 * Math.max(0, cur.iou - next.iou)) / (p.placements * (cur.n - next.n)) };
    }).sort((a, b) => a.priority - b.priority);
    const total = planPartGrains(candidates, fine, cache, { decomposition: 'greedy', budget: 1_000_000 }).summary.cuboidsAtRequested;
    const plan = planPartGrains(candidates, fine, cache, { decomposition: 'greedy', budget: total - 1 });
    expect(plan.summary.steps).toBe(1);
    expect(plan.grains.get(ranked[0]!.key)).toBeGreaterThan(2);
    expect(plan.grains.get(ranked[1]!.key)).toBe(2);
  });

  it('keeps a pinned part at its grain over the budget and leaves every other part as planned (FID-02)', () => {
    const cache = createPrototypeCache();
    const full = planPartGrains(parts(), fine, cache, { decomposition: 'greedy', budget: 1_000_000 }).summary.cuboidsAtRequested;
    const budget = Math.round(full * 0.4);
    const free = planPartGrains(parts(), fine, cache, { decomposition: 'greedy', budget });
    const coarsened = [...free.grains].find(([key, cell]) => key !== 'brick' && cell > 2)![0];
    const pinnedPlan = planPartGrains(parts(), fine, cache, { decomposition: 'greedy', budget, pinned: new Map([[coarsened, 2]]) });
    expect(pinnedPlan.grains.get(coarsened)).toBe(2);
    for (const [key, cell] of free.grains) if (key !== coarsened) expect(pinnedPlan.grains.get(key)).toBe(cell);
    expect(pinnedPlan.summary.pinnedParts).toBe(1);
    expect(pinnedPlan.summary.pinnedPlacements).toBe(20);
    expect(pinnedPlan.summary.pinnedExtraCuboids).toBeGreaterThan(0);
    expect(pinnedPlan.summary.cuboids).toBe(free.summary.cuboids + pinnedPlan.summary.pinnedExtraCuboids);
    expect(pinnedPlan.summary.fits).toBe(true);
    expect(pinnedPlan.summary.fidelity).toBeGreaterThan(free.summary.fidelity);
    // A pin coarser than the plan's grain changes nothing.
    const loose = planPartGrains(parts(), fine, cache, { decomposition: 'greedy', budget, pinned: new Map([[coarsened, PLANNER_COARSEST_LDU]]) });
    expect([...loose.grains]).toEqual([...free.grains]);
    expect(loose.summary.pinnedExtraCuboids).toBe(0);
  });

  it('reports a model that cannot fit rather than coarsening past the floor', () => {
    const plan = planPartGrains(parts(), fine, createPrototypeCache(), { decomposition: 'greedy', budget: 10 });
    expect(plan.summary.fits).toBe(false);
    expect(plan.grains.get('wheel')).toBe(PLANNER_COARSEST_LDU);
    expect(plan.grains.get('slope')).toBe(PLANNER_COARSEST_LDU);
    expect(plan.grains.get('brick')).toBe(2);
    expect(plan.summary.cuboids).toBeGreaterThan(10);
  });

  it('is deterministic', () => {
    const a = planPartGrains(parts(), fine, createPrototypeCache(), { decomposition: 'best-of', budget: 300 });
    const b = planPartGrains(parts(), fine, createPrototypeCache(), { decomposition: 'best-of', budget: 300 });
    expect([...a.grains]).toEqual([...b.grains]);
    expect(a.summary).toEqual(b.summary);
  });
});
