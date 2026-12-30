/**
 * Per-part cuboid prototypes for the Bedrock entity path.
 *
 * A prototype is compiled ONCE per unique part id (and quality) from the
 * part's local-space mesh (`ldraw-part-geometry.ts`) and then instanced for
 * every placement. It is an axis-aligned cuboid decomposition in part-local
 * LDU:
 *
 *   1. rasterize the stud-stripped surface onto a lattice ALIGNED TO THE PART'S
 *      AABB, at half the requested microcell (exact triangle/cell overlap —
 *      Akenine-Möller SAT — so a slanted face marks every cell it crosses and a
 *      flood fill cannot leak through it);
 *   2. fill the interior by flooding air in from the lattice boundary through
 *      the top and the four sides. LDraw parts are authored with an OPEN
 *      BOTTOM (+Y): a brick's underside cavity is reachable only from below, so
 *      it fills solid and the brick becomes one cuboid, while a Technic pin
 *      hole or a wheel's bore is reachable from a side and stays open.
 *      Translucent parts (`hollow`) flood from all six faces instead, so a
 *      windscreen keeps its thin shell and the driver stays visible;
 *   3. downsample 2×2×2 to the microcell (majority), keep the dominant EXPLICIT
 *      colour per cell so a printed face survives as its own cuboids;
 *   4. greedy-merge per colour into cuboids whose LDU extents are clamped to
 *      the part's true AABB — a box part is exactly one cuboid. The opt-in
 *      `best-of` decomposition tries five more axis orders and a
 *      largest-box-first pass on the same lattice and keeps the fewest.
 *
 * Budget: over `maxPartCubes` the microcell doubles (up to three times) and,
 * failing that, the part becomes its AABB — always with `source` saying so.
 * Everything here is deterministic; the same mesh and quality produce
 * byte-identical cuboids.
 */

import type { LdrawPartMesh, LdrawStud, LdrawTriangle, Vec3 } from './ldraw-part-geometry.js';

export interface LegoEntityQuality {
  /** Cap on cuboids for the whole entity (studs included). */
  maxModelCubes: number;
  /** Cap on cuboids per part prototype before it is coarsened / boxed. */
  maxPartCubes: number;
  /** Cuboid lattice size in LDU (4 = a fifth of a stud, half a plate). */
  microcellLdu: number;
  /** Cubes per Bedrock geometry (mobile renderers choke on one huge mesh). */
  meshChunkCubes: number;
  /** Cap on exposed-stud cuboids; studs are the first detail dropped over budget. */
  maxStudCubes: number;
  /** Cuboids fanned per stud so it reads round (4 = a 16-sided outline); 1 is a square peg. */
  studFacets: number;
}

/**
 * Craftmatic policy defaults for VEHICLES, figures and props, NOT Bedrock
 * engine limits (building shells have their own table,
 * `LEGO_SHELL_QUALITY` in bedrock-building-shell.ts).
 *
 * `microcellLdu` is the grain every part STARTS at; `maxModelCubes` is the
 * budget the entity must fit, and `planPartGrains` coarsens individual parts
 * — least visible loss per cuboid saved first — until it does. So the two
 * numbers no longer contradict each other the way the 2026-09-14 table did:
 * there `balanced` asked for 4 LDU under a 6,144 cap, and a 1,906-part
 * DeLorean fell to 8 LDU for EVERY part (5,401 cuboids), the same uniform
 * fall that put a 3,808-part coaster's hero track at 16 LDU. The budgets are
 * sized against the device (2026-09-21): ~480,000 resident cuboids across all
 * active packs and, separately, ~50k DRAWN cuboids for 60 fps / ~100k for 30
 * (`docs/bedrock-addon-guide.md`). A vehicle is always in view when ridden and
 * usually shares the pack with scenery, so `balanced` is a 5 % share.
 */
export const LEGO_ENTITY_QUALITY = {
  balanced: { maxModelCubes: 24576, maxPartCubes: 4096, microcellLdu: 2, meshChunkCubes: 1024, maxStudCubes: 6144, studFacets: 4 },
  high: { maxModelCubes: 49152, maxPartCubes: 4096, microcellLdu: 2, meshChunkCubes: 1024, maxStudCubes: 12288, studFacets: 4 },
  ultra: { maxModelCubes: 98304, maxPartCubes: 4096, microcellLdu: 1, meshChunkCubes: 1024, maxStudCubes: 16384, studFacets: 4 },
} as const satisfies Record<string, LegoEntityQuality>;

export type LegoEntityQualityName = keyof typeof LEGO_ENTITY_QUALITY;

export function resolveEntityQuality(quality?: LegoEntityQualityName | Partial<LegoEntityQuality>): LegoEntityQuality {
  if (!quality) return { ...LEGO_ENTITY_QUALITY.balanced };
  if (typeof quality === 'string') return { ...(LEGO_ENTITY_QUALITY[quality] ?? LEGO_ENTITY_QUALITY.balanced) };
  return { ...LEGO_ENTITY_QUALITY.balanced, ...quality };
}

/**
 * Coarsen a quality to `high`, field by field — the ceiling every FIGURE is
 * compiled at however fine the pack asked for.
 *
 * `high` and `ultra` exist to spend what is left of `maxModelCubes` after the
 * render cuboids ON A DENSE MODEL: a 6,000-part castle or a 2,000-part ship
 * fills the budget and a finer microcell is the only way to keep its grain. A
 * minifig is ~10 placements on the rig and never approaches that budget, so it
 * pays 8-13x the cuboids for very little: measured 2026-09-18, one ultra figure
 * is 1,257-1,751 cuboids where the same figures at balanced are 106-183 (76435
 * ships 10 figures in 1,296 cuboids total). What that buys, over 76286's four
 * figures, is six-view silhouette IoU against the figure's own source
 * triangles of 0.940-0.959 at 1 LDU, 0.904-0.932 at 2 LDU and 0.852-0.897 at
 * 4 LDU: the head and hands round off, the rest is unchanged.
 *
 * `high` is the clamp rather than `balanced` because it is FREE. Figures are
 * 9.5-24.7 % of an Ultra pack (11.4 % over a 16-pack corpus) and cuboids are
 * what the device's add-on memory ceiling is denominated in (see
 * `DEVICE_CUBOID_BUDGET` in playable-addon.ts) - but that ceiling is coarse:
 * 71043 lands at ~50.1k cuboids clamped to `high` against 48.7k clamped to
 * `balanced`, and 260,000 over either is the SAME 5 packs; 76286 is 13 packs
 * either way. `balanced` would give up 0.03 IoU per figure and buy no extra
 * pack. Drop to `balanced` only if a measurement shows a pack count actually
 * turning on it. (Since 2026-09-21 `balanced` and `high` both start at 2 LDU
 * and differ in budget, which a ~10-part figure never reaches, so the clamp
 * changes a figure only when the pack is `ultra`.)
 *
 * Field-by-field rather than "replace with high" so a caller that asked for
 * something COARSER than high keeps it.
 */
export function clampFigureQuality(quality: LegoEntityQuality): LegoEntityQuality {
  const b = LEGO_ENTITY_QUALITY.high;
  return {
    ...quality,
    maxModelCubes: Math.min(quality.maxModelCubes, b.maxModelCubes),
    maxPartCubes: Math.min(quality.maxPartCubes, b.maxPartCubes),
    microcellLdu: Math.max(quality.microcellLdu, b.microcellLdu),
    maxStudCubes: Math.min(quality.maxStudCubes, b.maxStudCubes),
    studFacets: Math.min(quality.studFacets, b.studFacets),
  };
}

/** An axis-aligned box in part-local LDU. `color` 16 means the placement's colour. */
export interface PartCuboid {
  min: Vec3;
  max: Vec3;
  color: number;
}

export type PrototypeSource = 'exact-box' | 'mesh-decomposition' | 'aabb-fallback' | 'empty';

export interface PrototypeMetrics {
  /** Occupied microcells after the fill. */
  solidCells: number;
  /** Microcells in the part's AABB. */
  aabbCells: number;
  /** solidCells / aabbCells — 1.0 for a box, ~0.5 for a 45° slope, ~0.79 for a cylinder. */
  fill: number;
  /** How many times the microcell was doubled to meet `maxPartCubes`. */
  coarsened: number;
  /** Flat sloped faces covered by `skins` (FID-10). */
  skinnedFaces?: number;
  /** Area (LDU squared) of the sloped faces `skins` cover. */
  skinnedSlopeArea?: number;
  /**
   * Area (LDU squared) of the sloped faces left as stair-steps: a doubly curved surface or a round part's side,
   * printed (multi-colour) faces, thin sheets, faces whose steps stand too far proud of the plane (a coarsened part)
   * or whose outline needs too many strips (`steppedBy`).
   */
  steppedSlopeArea?: number;
  /** `steppedSlopeArea` by reason (`curved`, `round`, `printed`, `narrow`, `inside`, `sheet`, `strips`, `proud`), LDU squared. */
  steppedBy?: Record<string, number>;
}

/**
 * One rotated thin cuboid lying on a FLAT sloped face of the part (FID-10), in part-local LDU.
 *
 * An axis-aligned decomposition turns every inclined face into stair-steps; on the device the thin step tops alias
 * into dashed stripes and a corner slope stepped in two axes draws as a checkered pyramid (21063's hillside, the
 * user's 2026-12-21 shot; `output/open-1230/FID-10/`). A skin draws the face as one plane at its true angle. The
 * steps stay under it: the skin's outer face is lifted by the steps' largest protrusion past the true plane, so no
 * step corner pokes through (`SKIN_MAX_PROUD_CELLS`).
 */
export interface PartSkin {
  /** Centre of the box. */
  centre: Vec3;
  /**
   * Unit axes of the box: two along the face, then the OUTWARD face normal. Right-handed
   * (`axes[0] × axes[1] = axes[2]`), so the box is a proper rotation of an axis-aligned one.
   */
  axes: [Vec3, Vec3, Vec3];
  /** Half extents along `axes`. */
  half: Vec3;
  /** LDraw colour; 16 is the placement's. */
  color: number;
}

export interface CompiledPartPrototype {
  partId: string;
  cuboids: PartCuboid[];
  /** Top studs the resolver recorded; the compiler emits those the model leaves exposed. */
  studs: LdrawStud[];
  source: PrototypeSource;
  boundsLdu: { min: Vec3; max: Vec3 };
  /** Microcell actually used (≥ the requested one after coarsening). */
  microcellLdu: number;
  hollow: boolean;
  metrics: PrototypeMetrics;
  /** Flat sloped faces drawn as rotated cuboids over the steps (`faceSkins`); absent when the part has none. */
  skins?: PartSkin[];
}

/**
 * How the coarse lattice is merged into cuboids. `greedy` is the shipped
 * scan-order merge. `best-of` also runs the other five axis orders and a
 * largest-box-first pass and keeps whichever needs the fewest cuboids; every
 * candidate tiles exactly the same cells, so the geometry is identical and
 * only the count changes (measured 2026-09-19 on 399 random parts: -7.4 %,
 * on the 69 costliest: -8.4 %; `scripts/part-decomposition-compare.ts`).
 */
export type PartDecomposition = 'greedy' | 'best-of';

export interface CompilePrototypeOptions {
  /** Shell-only decomposition: flood from all six faces (translucent parts). */
  hollow?: boolean;
  /** Merge strategy; defaults to the scan-order `greedy`. */
  decomposition?: PartDecomposition;
  /**
   * Keep every surface cell when coarsening: a coarse cell is solid when ANY
   * of its fine cells is, not when most are. The majority rule that keeps a
   * brick's edges crisp eats a THIN SHELL — a hair mould's 1-2 LDU cap loses
   * whole rows of cells wherever it crosses the 2 LDU lattice at an angle, and
   * the head underneath shows through the holes as stripes (Pixel 8 Pro,
   * 2026-09-24, 76417's goblins and 42703's dolls). The cost is a shell up to
   * one fine cell fatter than the mould, on the outside.
   */
  preserveSurface?: boolean;
}

/**
 * Upper bound on the fine lattice; above it the microcell is doubled first.
 * About 6 bytes a cell while a part compiles (the solid lattice, the fill's
 * reached map and its Int32 queue), so 12M is ~72 MB transient. It was 6M
 * until 2026-10-27, which a coaster's quarter-loop or elevated curve (80566,
 * 274 x 98 x 274 LDU: 7.36M cells at 2 LDU) exceeded: the part compiled at 4
 * LDU while the grain plan reported it at 2, and a pinned smooth track
 * (FID-02) left exactly the pieces it was for coarse. A 48 x 48 baseplate at
 * 2 LDU is ~2.4M.
 */
const MAX_FINE_CELLS = 12_000_000;
const MAX_COARSENING = 3;

// ─── Triangle / box overlap (Akenine-Möller separating-axis test) ─────────────

function axisTest(
  ax: number, ay: number, az: number,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  x2: number, y2: number, z2: number,
  hx: number, hy: number, hz: number,
): boolean {
  const p0 = ax * x0 + ay * y0 + az * z0;
  const p1 = ax * x1 + ay * y1 + az * z1;
  const p2 = ax * x2 + ay * y2 + az * z2;
  const lo = Math.min(p0, p1, p2), hi = Math.max(p0, p1, p2);
  const r = hx * Math.abs(ax) + hy * Math.abs(ay) + hz * Math.abs(az);
  return lo <= r && hi >= -r;
}

/** True when the triangle (vertices relative to the box centre) touches the box of half-size h. */
export function triangleBoxOverlap(
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  x2: number, y2: number, z2: number,
  hx: number, hy: number, hz: number,
): boolean {
  // 1. triangle AABB vs box
  if (Math.min(x0, x1, x2) > hx || Math.max(x0, x1, x2) < -hx) return false;
  if (Math.min(y0, y1, y2) > hy || Math.max(y0, y1, y2) < -hy) return false;
  if (Math.min(z0, z1, z2) > hz || Math.max(z0, z1, z2) < -hz) return false;
  // 2. triangle plane vs box
  const e0x = x1 - x0, e0y = y1 - y0, e0z = z1 - z0;
  const e1x = x2 - x1, e1y = y2 - y1, e1z = z2 - z1;
  const e2x = x0 - x2, e2y = y0 - y2, e2z = z0 - z2;
  const nx = e0y * e1z - e0z * e1y, ny = e0z * e1x - e0x * e1z, nz = e0x * e1y - e0y * e1x;
  const dist = nx * x0 + ny * y0 + nz * z0;
  const r = hx * Math.abs(nx) + hy * Math.abs(ny) + hz * Math.abs(nz);
  if (dist > r || dist < -r) return false;
  // 3. nine cross-product axes (box axis × triangle edge)
  for (const [ex, ey, ez] of [[e0x, e0y, e0z], [e1x, e1y, e1z], [e2x, e2y, e2z]] as const) {
    if (!axisTest(0, -ez, ey, x0, y0, z0, x1, y1, z1, x2, y2, z2, hx, hy, hz)) return false;
    if (!axisTest(ez, 0, -ex, x0, y0, z0, x1, y1, z1, x2, y2, z2, hx, hy, hz)) return false;
    if (!axisTest(-ey, ex, 0, x0, y0, z0, x1, y1, z1, x2, y2, z2, hx, hy, hz)) return false;
  }
  return true;
}

// ─── Rasterization ────────────────────────────────────────────────────────────

export interface Lattice {
  origin: Vec3;
  cell: number;
  nx: number; ny: number; nz: number;
  /** 1 where solid. */
  solid: Uint8Array;
  /** Colour palette index + 1 per cell (0 = none / inherit). */
  label: Uint16Array;
  colors: number[];
}

/** Map a colour id to a palette index; 16 (inherit) is never given a label. */
function labelFor(colors: number[], color: number): number {
  if (color === 16) return 0;
  let i = colors.indexOf(color);
  if (i < 0) { i = colors.length; colors.push(color); }
  return i + 1;
}

export function rasterizeSurface(triangles: LdrawTriangle[], min: Vec3, max: Vec3, cell: number): Lattice {
  const nx = Math.max(1, Math.ceil((max[0] - min[0]) / cell - 1e-9));
  const ny = Math.max(1, Math.ceil((max[1] - min[1]) / cell - 1e-9));
  const nz = Math.max(1, Math.ceil((max[2] - min[2]) / cell - 1e-9));
  const solid = new Uint8Array(nx * ny * nz);
  const label = new Uint16Array(nx * ny * nz);
  const colors: number[] = [];
  const h = cell / 2;
  const idx = (x: number, y: number, z: number): number => (y * nz + z) * nx + x;

  for (const t of triangles) {
    const lbl = labelFor(colors, t.color);
    const xs = [t.a[0], t.b[0], t.c[0]], ys = [t.a[1], t.b[1], t.c[1]], zs = [t.a[2], t.b[2], t.c[2]];
    // Both ends clamped: a face lying exactly on the AABB's max plane starts at
    // index n, which is one past the last cell — unclamped, its loop never ran
    // and every +X/+Z wall went missing (the flood then filled nothing).
    const clamp = (v: number, n: number): number => Math.max(0, Math.min(n - 1, v));
    const i0 = clamp(Math.floor((Math.min(...xs) - min[0]) / cell), nx), i1 = clamp(Math.floor((Math.max(...xs) - min[0]) / cell), nx);
    const j0 = clamp(Math.floor((Math.min(...ys) - min[1]) / cell), ny), j1 = clamp(Math.floor((Math.max(...ys) - min[1]) / cell), ny);
    const k0 = clamp(Math.floor((Math.min(...zs) - min[2]) / cell), nz), k1 = clamp(Math.floor((Math.max(...zs) - min[2]) / cell), nz);
    for (let j = j0; j <= j1; j++) {
      const cy = min[1] + (j + 0.5) * cell;
      for (let k = k0; k <= k1; k++) {
        const cz = min[2] + (k + 0.5) * cell;
        for (let i = i0; i <= i1; i++) {
          const cx = min[0] + (i + 0.5) * cell;
          if (!triangleBoxOverlap(
            t.a[0] - cx, t.a[1] - cy, t.a[2] - cz,
            t.b[0] - cx, t.b[1] - cy, t.b[2] - cz,
            t.c[0] - cx, t.c[1] - cy, t.c[2] - cz,
            h, h, h,
          )) continue;
          const n = idx(i, j, k);
          solid[n] = 1;
          // An explicit colour beats "inherit"; the first explicit colour wins.
          if (lbl && !label[n]) label[n] = lbl;
        }
      }
    }
  }
  return { origin: min, cell, nx, ny, nz, solid, label, colors };
}

/**
 * Flood air from the lattice boundary through empty cells; everything not
 * reached becomes solid. `sixSided` also floods from the bottom (+Y) face.
 */
export function fillInterior(lat: Lattice, sixSided: boolean): void {
  const { nx, ny, nz, solid } = lat;
  const total = nx * ny * nz;
  const reached = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0, tail = 0;
  const idx = (x: number, y: number, z: number): number => (y * nz + z) * nx + x;
  const seed = (n: number): void => { if (!solid[n] && !reached[n]) { reached[n] = 1; queue[tail++] = n; } };
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) { seed(idx(0, y, z)); seed(idx(nx - 1, y, z)); }
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { seed(idx(x, y, 0)); seed(idx(x, y, nz - 1)); }
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    seed(idx(x, 0, z));                       // top (LDraw −Y is up, lattice y=0 is min Y)
    if (sixSided) seed(idx(x, ny - 1, z));    // bottom
  }
  while (head < tail) {
    const n = queue[head++]!;
    const x = n % nx, rest = (n - x) / nx, z = rest % nz, y = (rest - z) / nz;
    if (x > 0) seed(n - 1);
    if (x < nx - 1) seed(n + 1);
    if (z > 0) seed(n - nx);
    if (z < nz - 1) seed(n + nx);
    if (y > 0) seed(n - nx * nz);
    if (y < ny - 1) seed(n + nx * nz);
  }
  for (let n = 0; n < total; n++) if (!reached[n]) solid[n] = 1;
}

/**
 * 2×2×2 majority downsample; a coarse cell takes its most frequent explicit
 * colour. With `preserveSurface`, ANY solid fine cell makes the coarse cell
 * solid (see `CompilePrototypeOptions.preserveSurface`).
 */
export function downsample(fine: Lattice, preserveSurface = false): Lattice {
  const cell = fine.cell * 2;
  const nx = Math.ceil(fine.nx / 2), ny = Math.ceil(fine.ny / 2), nz = Math.ceil(fine.nz / 2);
  const solid = new Uint8Array(nx * ny * nz);
  const label = new Uint16Array(nx * ny * nz);
  const counts = new Map<number, number>();
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    let filled = 0, present = 0;
    counts.clear();
    for (let dy = 0; dy < 2; dy++) for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) {
      const fx = x * 2 + dx, fy = y * 2 + dy, fz = z * 2 + dz;
      if (fx >= fine.nx || fy >= fine.ny || fz >= fine.nz) continue;
      present++;
      const n = (fy * fine.nz + fz) * fine.nx + fx;
      if (fine.solid[n]) {
        filled++;
        const l = fine.label[n]!;
        if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
      }
    }
    // Majority of the fine cells that exist (a truncated edge cell has fewer than 8).
    if (preserveSurface ? filled === 0 : filled * 2 < present) continue;
    const n = (y * nz + z) * nx + x;
    solid[n] = 1;
    let best = 0, bestCount = 0;
    for (const [l, c] of counts) if (c > bestCount || (c === bestCount && l < best)) { best = l; bestCount = c; }
    label[n] = best;
  }
  return { origin: fine.origin, cell, nx, ny, nz, solid, label, colors: fine.colors };
}

// ─── Greedy merge ─────────────────────────────────────────────────────────────

export function greedyCuboids(lat: Lattice, boundsMax: Vec3): PartCuboid[] {
  const { nx, ny, nz, solid, label, origin, cell } = lat;
  const seen = new Uint8Array(nx * ny * nz);
  const idx = (x: number, y: number, z: number): number => (y * nz + z) * nx + x;
  const same = (n: number, l: number): boolean => solid[n] === 1 && !seen[n] && label[n] === l;
  const out: PartCuboid[] = [];
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const n0 = idx(x, y, z);
    if (!solid[n0] || seen[n0]) continue;
    const l = label[n0]!;
    let sx = 1;
    while (x + sx < nx && same(idx(x + sx, y, z), l)) sx++;
    let sz = 1, ok = true;
    while (z + sz < nz && ok) {
      for (let xx = x; xx < x + sx; xx++) if (!same(idx(xx, y, z + sz), l)) { ok = false; break; }
      if (ok) sz++;
    }
    let sy = 1;
    ok = true;
    while (y + sy < ny && ok) {
      for (let zz = z; zz < z + sz && ok; zz++) for (let xx = x; xx < x + sx; xx++) if (!same(idx(xx, y + sy, zz), l)) { ok = false; break; }
      if (ok) sy++;
    }
    for (let yy = y; yy < y + sy; yy++) for (let zz = z; zz < z + sz; zz++) for (let xx = x; xx < x + sx; xx++) seen[idx(xx, yy, zz)] = 1;
    out.push({
      min: [origin[0] + x * cell, origin[1] + y * cell, origin[2] + z * cell],
      // Clamp the far side to the true AABB so a part 17 LDU wide is 17, not 20.
      max: [
        Math.min(boundsMax[0], origin[0] + (x + sx) * cell),
        Math.min(boundsMax[1], origin[1] + (y + sy) * cell),
        Math.min(boundsMax[2], origin[2] + (z + sz) * cell),
      ],
      color: l ? lat.colors[l - 1]! : 16,
    });
  }
  return out;
}

// ─── Alternative merges (same cells, fewer boxes) ─────────────────────────────

type AxisOrder = readonly [number, number, number];
/** The shipped greedy extends x, then z, then y — order [0, 2, 1]. */
const AXIS_ORDERS: AxisOrder[] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
/** Largest-box-first is quadratic in cells; above this it is skipped and `best-of` is the six greedy orders. */
const MAX_BOX_CELLS = 200_000;

const cellIndex = (lat: Lattice, x: number, y: number, z: number): number => (y * lat.nz + z) * lat.nx + x;

/** Grow a same-label box from (x, y, z) one axis at a time in `order`; returns its cell extents. */
function growBox(lat: Lattice, seen: Uint8Array, x: number, y: number, z: number, order: AxisOrder): [number, number, number] {
  const { solid, label } = lat;
  const dims = [lat.nx, lat.ny, lat.nz];
  const l = label[cellIndex(lat, x, y, z)]!;
  const same = (a: number, b: number, c: number): boolean => { const n = cellIndex(lat, a, b, c); return solid[n] === 1 && !seen[n] && label[n] === l; };
  const size: [number, number, number] = [1, 1, 1];
  const start = [x, y, z];
  const p = [0, 0, 0];
  for (const axis of order) {
    const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
    for (;;) {
      const next = start[axis]! + size[axis];
      if (next >= dims[axis]!) break;
      let ok = true;
      p[axis] = next;
      for (let i = 0; i < size[o1]! && ok; i++) for (let j = 0; j < size[o2]!; j++) {
        p[o1] = start[o1]! + i; p[o2] = start[o2]! + j;
        if (!same(p[0]!, p[1]!, p[2]!)) { ok = false; break; }
      }
      if (!ok) break;
      size[axis]++;
    }
  }
  return size;
}

function markBox(lat: Lattice, seen: Uint8Array, x: number, y: number, z: number, s: [number, number, number]): void {
  for (let yy = y; yy < y + s[1]; yy++) for (let zz = z; zz < z + s[2]; zz++) for (let xx = x; xx < x + s[0]; xx++) seen[cellIndex(lat, xx, yy, zz)] = 1;
}

function cellCuboid(lat: Lattice, boundsMax: Vec3, x: number, y: number, z: number, s: [number, number, number]): PartCuboid {
  const { origin, cell } = lat;
  const l = lat.label[cellIndex(lat, x, y, z)]!;
  return {
    min: [origin[0] + x * cell, origin[1] + y * cell, origin[2] + z * cell],
    // Clamp the far side to the true AABB, exactly as `greedyCuboids` does.
    max: [
      Math.min(boundsMax[0], origin[0] + (x + s[0]) * cell),
      Math.min(boundsMax[1], origin[1] + (y + s[1]) * cell),
      Math.min(boundsMax[2], origin[2] + (z + s[2]) * cell),
    ],
    color: l ? lat.colors[l - 1]! : 16,
  };
}

/** Scan-order greedy merge extending along the axes in `order` (`[0, 2, 1]` reproduces `greedyCuboids`). */
export function greedyCuboidsOrdered(lat: Lattice, boundsMax: Vec3, order: AxisOrder): PartCuboid[] {
  const { nx, ny, nz, solid } = lat;
  const seen = new Uint8Array(nx * ny * nz);
  const out: PartCuboid[] = [];
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const n = cellIndex(lat, x, y, z);
    if (!solid[n] || seen[n]) continue;
    const s = growBox(lat, seen, x, y, z, order);
    markBox(lat, seen, x, y, z, s);
    out.push(cellCuboid(lat, boundsMax, x, y, z, s));
  }
  return out;
}

/**
 * Largest-box-first: from every uncovered corner cell (no coverable same-label
 * cell at -x, -y or -z) grow a box in each of the six orders, take the largest,
 * mark it, repeat until every solid cell is covered. Deterministic.
 */
export function maxBoxCuboids(lat: Lattice, boundsMax: Vec3): PartCuboid[] {
  const { nx, ny, nz, solid, label } = lat;
  const seen = new Uint8Array(nx * ny * nz);
  const out: PartCuboid[] = [];
  let remaining = 0;
  for (let n = 0; n < solid.length; n++) if (solid[n]) remaining++;
  while (remaining > 0) {
    let best: { x: number; y: number; z: number; s: [number, number, number]; v: number } | null = null;
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      const n = cellIndex(lat, x, y, z);
      if (!solid[n] || seen[n]) continue;
      const l = label[n];
      const free = (a: number, b: number, c: number): boolean => { const m = cellIndex(lat, a, b, c); return solid[m] === 1 && !seen[m] && label[m] === l; };
      if ((x > 0 && free(x - 1, y, z)) || (y > 0 && free(x, y - 1, z)) || (z > 0 && free(x, y, z - 1))) continue;
      for (const order of AXIS_ORDERS) {
        const s = growBox(lat, seen, x, y, z, order);
        const v = s[0] * s[1] * s[2];
        if (!best || v > best.v) best = { x, y, z, s, v };
      }
    }
    if (!best) break; // unreachable while `remaining` > 0: the lowest uncovered cell has no free predecessor
    markBox(lat, seen, best.x, best.y, best.z, best.s);
    remaining -= best.v;
    out.push(cellCuboid(lat, boundsMax, best.x, best.y, best.z, best.s));
  }
  return out;
}

/** The fewest cuboids among the shipped greedy, the other five axis orders and largest-box-first; ties keep the earlier candidate. */
export function bestOfCuboids(lat: Lattice, boundsMax: Vec3): PartCuboid[] {
  let best = greedyCuboids(lat, boundsMax);
  for (const order of AXIS_ORDERS) {
    if (order[0] === 0 && order[1] === 2) continue; // the shipped order
    const c = greedyCuboidsOrdered(lat, boundsMax, order);
    if (c.length < best.length) best = c;
  }
  if (lat.solid.length <= MAX_BOX_CELLS) {
    const c = maxBoxCuboids(lat, boundsMax);
    if (c.length < best.length) best = c;
  }
  return best;
}

/**
 * Thickest far-side overhang (LDU) that is folded into the row before it.
 * Measured on 10261 (2026-09-28): 550 cubes of its pack were 0.0002-0.03 LDU
 * thick, every one the last lattice row of a part whose bounds end a float
 * hair past a grid plane (8.0005 on a 2 LDU grid). Such a sliver's outer face
 * sits that hair in front of its neighbour's, with the same normal: the two
 * z-fight on the device as stripes. Well under any grain, so folding it
 * changes no visible extent.
 */
export const FAR_SLIVER_LDU = 0.1;

/**
 * Fold a sliver last row into the row before it, per axis.
 *
 * When the lattice's last row along an axis covers less than
 * `FAR_SLIVER_LDU` of the part (its far plane is that close to the part's
 * true bound), each of its solid cells whose neighbour in the row before is
 * also solid is cleared: that neighbour's box, extended to the true bound by
 * the caller, covers it. A sliver cell with an EMPTY neighbour is kept, so the
 * fold can never open a hole. Returns a copy (the caller's lattice keeps its
 * cells for the metrics), the far plane of each folded axis, and per folded
 * axis a mask of the cells that absorbed a sliver.
 */
export function foldFarSlivers(lat: Lattice, boundsMax: Vec3): {
  lattice: Lattice;
  foldedPlane: [number | null, number | null, number | null];
  absorbed: [Uint8Array | null, Uint8Array | null, Uint8Array | null];
} {
  const dims = [lat.nx, lat.ny, lat.nz] as const;
  const foldedPlane: [number | null, number | null, number | null] = [null, null, null];
  const absorbed: [Uint8Array | null, Uint8Array | null, Uint8Array | null] = [null, null, null];
  let solid = lat.solid;
  for (const axis of [0, 1, 2] as const) {
    const n = dims[axis];
    if (n < 2) continue;
    const plane = lat.origin[axis]! + (n - 1) * lat.cell;
    const overhang = boundsMax[axis]! - plane;
    if (overhang <= 1e-9 || overhang >= FAR_SLIVER_LDU) continue;
    foldedPlane[axis] = plane;
    if (solid === lat.solid) solid = lat.solid.slice();
    const mask = absorbed[axis] = new Uint8Array(solid.length);
    const p = [0, 0, 0];
    const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
    for (let i = 0; i < dims[o1]!; i++) for (let j = 0; j < dims[o2]!; j++) {
      p[o1] = i; p[o2] = j;
      p[axis] = n - 1;
      const last = cellIndex(lat, p[0]!, p[1]!, p[2]!);
      if (!solid[last]) continue;
      p[axis] = n - 2;
      const before = cellIndex(lat, p[0]!, p[1]!, p[2]!);
      if (solid[before]) { solid[last] = 0; mask[before] = 1; }
    }
  }
  return { lattice: solid === lat.solid ? lat : { ...lat, solid }, foldedPlane, absorbed };
}

export function decomposeLattice(lat: Lattice, boundsMax: Vec3, strategy: PartDecomposition): PartCuboid[] {
  const { lattice, foldedPlane, absorbed } = foldFarSlivers(lat, boundsMax);
  const cuboids = strategy === 'best-of' ? bestOfCuboids(lattice, boundsMax) : greedyCuboids(lattice, boundsMax);
  const { origin, cell } = lat;
  // Cell index range a cuboid spans on one axis (its far side may be clamped to the bound).
  const span = (c: PartCuboid, a: number): [number, number] => [
    Math.round((c.min[a]! - origin[a]!) / cell),
    Math.ceil((c.max[a]! - origin[a]!) / cell - 1e-6) - 1,
  ];
  for (const c of cuboids) {
    for (const axis of [0, 1, 2] as const) {
      const plane = foldedPlane[axis], mask = absorbed[axis];
      if (plane === null || !mask || Math.abs(c.max[axis] - plane) >= 1e-9) continue;
      // Extend only a box that absorbed a sliver: one that merely ends on the
      // plane stays short of the bound, clear of a neighbour's face there.
      const [x0, x1] = span(c, 0), [y0, y1] = span(c, 1), [z0, z1] = span(c, 2);
      let hit = false;
      for (let y = y0; y <= y1 && !hit; y++) for (let z = z0; z <= z1 && !hit; z++) for (let x = x0; x <= x1; x++) {
        if (mask[cellIndex(lat, x, y, z)]) { hit = true; break; }
      }
      if (hit) c.max[axis] = boundsMax[axis];
    }
  }
  return cuboids;
}

// ─── Sloped-face skins (FID-10) ───────────────────────────────────────────────

/** A face within this angle of a lattice plane is axis-aligned already and keeps its cuboids. */
const SKIN_AXIS_TOLERANCE_COS = Math.cos(5 * Math.PI / 180);
/**
 * The narrowest a sloped face may be, across either in-plane direction, to get a skin. A curved slope's facets are 2-7
 * LDU across, so they are joined into bands at least this wide (FID-12); a round part's facets (16 round a 1 x 1
 * cylinder are 3.9 LDU each) keep their steps. The narrowest flat slope face in the corpus, a 1 x 1 cheese slope, is
 * 20 LDU wide.
 */
export const SKIN_MIN_FACE_LDU = 8;
/**
 * The furthest, in microcells, the steps may stand proud of the true plane for the skin to be lifted over them.
 * The stair's outer corners stand 0.7-1.1 cells past a slope face (majority downsampling keeps a cell that is half
 * outside: 3040b 1.41 LDU at 2 LDU, 3678b 2.15, 85984 2.06; `output/open-1230/FID-10/`); past 1.5 cells the face is
 * not the part's outer surface there (an overhang, a cut-out) and the skin would float.
 */
export const SKIN_MAX_PROUD_CELLS = 1.5;
/**
 * The furthest, in LDU, a skin may be lifted at any grain. The lift grows with the cell (3040b: 1.41 LDU at 2 LDU,
 * 2.83 at 4, 8.49 at 8): a part the grain planner coarsened to 8 LDU would draw its face a sixth of a stud in front
 * of where it is. 3 LDU keeps every slope at 2 LDU and a 45° slope at 4 LDU; a coarser part keeps its steps.
 */
export const SKIN_MAX_PROUD_LDU = 3;
/** The narrowest strip of an outline that ships as a skin, LDU, along either in-plane axis. */
export const SKIN_MIN_STRIP_LDU = 0.1;
/** The thinnest skin, LDU: where the steps already lie under the plane the skin still has a body. */
export const SKIN_MIN_THICKNESS_LDU = 0.5;
/**
 * The grid a NON-rectangular sloped face's outline is laid on, LDU, where the microcell is finer. A triangular face
 * (a corner slope, a hip) is strips stepping along its slanted edge; at the 2 LDU microcell 3045's two faces took 22
 * strips and 3048b 46, at 4 LDU 12 and 24, the outline stepping 2 LDU either side of the true edge on one plane
 * where the stair stepped 2 LDU on two (`output/open-1230/FID-10/`).
 */
export const SKIN_OUTLINE_GRID_LDU = 4;
/** A face whose outline needs more strips than this keeps its steps (a lacy print or a tiny-faceted outline). */
export const SKIN_MAX_STRIPS_PER_FACE = 24;
/** Two facets meeting at less than this angle are one surface (curved, or two flat faces at a shallow crease). */
const SKIN_CURVED_NEIGHBOUR_DEG = 25;
/**
 * The furthest a facet vertex of a curved slope's band may lie off the band's plane, LDU (FID-12). A band is a chord
 * of the curve, its plane through the facets' mean offset, so it bows both ways: on 15068 (radius 58) two 5.5 LDU
 * facets bow 0.07 LDU, on 37352's curved top (radius 20) two 7.7 LDU facets 0.6. Under the stair's own stand-off
 * (1.4 LDU at the 2 LDU grain), so the skin lifted over the steps stays within `SKIN_MAX_PROUD_LDU` of the curve.
 */
export const SKIN_BAND_MAX_BOW_LDU = 1;
/**
 * The least face area, LDU squared, a region-grown surface must cover per skin it ships. Measured per mould at 2 LDU
 * (`_slope_skin_census.ts`, output/open-1230b/FID-10b/census-growany): 50955's top 133 per skin, 41751's windscreen
 * 119, 87559 128, 76795 188, 5711 107; the organic moulds 15-42 (40379 tail 19, 28870 plant stem 15, elbows 41,
 * dishes 42). Without it 10316's prototype skins went 3,435 -> 15,330 for 40 percent more skinned area; at 80 they
 * go to 3,619 and 77092's 2,282 -> 3,316.
 */
export const SKIN_REGION_MIN_AREA_PER_SKIN = 80;
/** A region-grown facet whose normal is within this of horizontal, degrees, is a round part's side and keeps its stair (`round`). */
const SKIN_REGION_MIN_TILT_DEG = 10;
/** The most a band may turn across the facets it joins, degrees: a backstop to the bow on a tight curve of tiny facets. */
export const SKIN_BAND_MAX_DEG = 45;
/** How far (as |n · axis|, the sine of the angle) a facet's normal may lean off the surface's axis to count as turning about it. */
const SKIN_BAND_AXIS_TOLERANCE = 0.05;
/** A surface whose axis is within 20 degrees of vertical is a round part's side: its stair is columns, and it keeps it. */
const SKIN_BAND_VERTICAL_AXIS_COS = Math.cos(20 * Math.PI / 180);
/**
 * A surface whose outward planes turn further round their axis than this, degrees, is a closed tube (a pin, a wheel),
 * not a slope, and keeps its stair (`round`). Curved slopes turn 33-36 degrees, curved-top bricks 67 (37352), the
 * double curved slope 79756 157 and an arch's barrel vault 180: all banded.
 */
const SKIN_BAND_MAX_SURFACE_DEG = 180;
/** The same reach for a surface some of whose planes were set aside (inner faces, sheets), over all its planes' unsigned directions. */
const SKIN_BAND_MAX_HOLLOW_REACH_DEG = 100;

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };

/** True when the lattice holds a solid cell at the point (outside the lattice is air). */
function solidAt(lat: Lattice, p: Vec3): boolean {
  const i = Math.floor((p[0] - lat.origin[0]) / lat.cell), j = Math.floor((p[1] - lat.origin[1]) / lat.cell), k = Math.floor((p[2] - lat.origin[2]) / lat.cell);
  if (i < 0 || j < 0 || k < 0 || i >= lat.nx || j >= lat.ny || k >= lat.nz) return false;
  return lat.solid[(j * lat.nz + k) * lat.nx + i] === 1;
}

/** A flat sloped face of a part, in its own frame: what `faceSkins` covers and `trimToSlopeFaces` cuts back to. */
export interface SlopeFace {
  /** In-plane axes, then the OUTWARD normal; right-handed. */
  axes: [Vec3, Vec3, Vec3];
  /** `axes[2] · p` on the face. */
  plane: number;
  /** The outline's bounds in the face's (u, v) = (`axes[0]`, `axes[1]`) coordinates. */
  u0: number; u1: number; v0: number; v1: number;
  /** Side of the outline's grid, LDU: the microcell, or `SKIN_OUTLINE_GRID_LDU` for a non-rectangular outline. */
  grid: number;
  /** The outline on that grid (`nu` x `nv`, row-major in u): 1 where the grid cell's centre is inside the face. */
  nu: number; nv: number; occ: Uint8Array;
  /** The outline merged into strips, cell ranges [i0, i1) x [j0, j1). */
  rects: Array<[number, number, number, number]>;
  color: number;
  area: number;
}

/**
 * A part's sloped faces to skin - flat ones, and the bands of a curved slope - and the sloped area left stepped by
 * reason.
 *
 * 1. Triangles whose normal is more than 5° off every lattice axis are grouped by plane (normal and offset).
 * 2. Its OUTWARD side is the one the filled fine lattice leaves empty one microcell off the plane; a plane with air on
 *    both sides is a thin sheet, with solid on both an inner face (a slope's hollow underside), and is skipped.
 * 3. Planes sharing an edge at under 25° are one surface. A single plane is a flat face. A surface turning about one
 *    non-vertical axis (a curved slope, FID-12) is cut into bands, each at least `SKIN_MIN_FACE_LDU` across and
 *    turning by at most `SKIN_BAND_MAX_DEG`, and each band is a flat face on its facets' mean plane. Any other surface
 *    keeps its stair: `curved` (a dome, a cone), `round` (a vertical cylinder, a closed tube).
 * 4. A face (or surface) mixing colours is a print and keeps its stair (`printed`). TODO(printed-slope): strips per
 *    colour would keep a simple print; the four favourites hold 15 LDU squared of printed slope in all
 *    (`_slope_skin_census.ts`, 2026-12-30), so it is not done.
 * 5. The face's outline is laid on a grid in its own plane and merged into strips (`slopeFace`): a rectangular face
 *    is exactly one strip, a triangular one (a corner slope) a handful, all on one plane, so the shading is one colour
 *    across the face and only its outline is stepped.
 */
export function slopeFaces(triangles: readonly LdrawTriangle[], fine: Lattice, cell: number): { faces: SlopeFace[]; keptBy: Record<string, number> } {
  interface Group { n: Vec3; d: number; tris: LdrawTriangle[]; area: number; colors: Set<number>; verts: Set<string> }
  const groups = new Map<string, Group>();
  const vkey = (v: Vec3): string => `${Math.round(v[0] * 100)},${Math.round(v[1] * 100)},${Math.round(v[2] * 100)}`;
  for (const t of triangles) {
    const raw = cross3(sub3(t.b, t.a), sub3(t.c, t.a));
    const len = Math.hypot(raw[0], raw[1], raw[2]);
    if (len < 1e-6) continue;
    let n: Vec3 = [raw[0] / len, raw[1] / len, raw[2] / len];
    if (Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])) >= SKIN_AXIS_TOLERANCE_COS) continue;
    // One sign per plane, whatever the winding: the outward side is decided from the lattice below.
    const lead = Math.abs(n[0]) > 1e-6 ? n[0] : Math.abs(n[1]) > 1e-6 ? n[1] : n[2];
    if (lead < 0) n = [-n[0], -n[1], -n[2]];
    const d = dot3(n, t.a);
    const key = `${Math.round(n[0] * 1000)},${Math.round(n[1] * 1000)},${Math.round(n[2] * 1000)},${Math.round(d * 10)}`;
    let g = groups.get(key);
    if (!g) { g = { n, d, tris: [], area: 0, colors: new Set(), verts: new Set() }; groups.set(key, g); }
    g.tris.push(t);
    g.area += len / 2;
    g.colors.add(t.color);
    for (const v of [t.a, t.b, t.c]) g.verts.add(vkey(v));
  }
  const faces: SlopeFace[] = [];
  /** Why each sloped face kept its steps, by area: the diagnostics' and the slope census's (`_slope_skin_census.ts`). */
  const keptBy: Record<string, number> = {};
  const kept = (area: number, why: string): void => { keptBy[why] = (keptBy[why] ?? 0) + area; };

  // 1. Planes that share an edge and turn by under `SKIN_CURVED_NEIGHBOUR_DEG` are one SURFACE: a curved slope's
  //    facets, a round part's, or two flat faces meeting at a shallow crease. Union-find over shared vertices, on the
  //    planes' unsigned normals, before anything is set aside: a dome's ring stays one surface even where some of its
  //    facets turn out to be inner faces.
  const list = [...groups.values()];
  const parent = list.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const cosCurved = Math.cos(SKIN_CURVED_NEIGHBOUR_DEG * Math.PI / 180);
  const byVertex = new Map<string, number[]>();
  list.forEach((g, i) => { for (const v of g.verts) { const l = byVertex.get(v); if (l) l.push(i); else byVertex.set(v, [i]); } });
  const sharedVerts = new Map<number, number>();
  for (const at of byVertex.values()) {
    for (let a = 0; a < at.length; a++) for (let b = a + 1; b < at.length; b++) {
      const i = at[a]!, j = at[b]!;
      const key = i * list.length + j;
      const n = (sharedVerts.get(key) ?? 0) + 1;
      sharedVerts.set(key, n);
      if (n !== 2) continue;
      const c = Math.abs(dot3(list[i]!.n, list[j]!.n));
      if (c >= cosCurved && c <= 0.99999) parent[find(i)] = find(j);
    }
  }

  // 2. The outward side of every plane: the side the filled lattice leaves empty one microcell off its centroid. A
  //    plane with air on both sides is a thin sheet, with solid on both an inner face (a slope's hollow underside).
  interface Oriented { g: Group; out: Vec3; plane: number; centroid: Vec3; idx: number }
  const patches = new Map<number, Oriented[]>();
  list.forEach((g, i) => {
    let cx = 0, cy = 0, cz = 0, wsum = 0;
    for (const t of g.tris) {
      const a = Math.hypot(...cross3(sub3(t.b, t.a), sub3(t.c, t.a))) / 2;
      cx += a * (t.a[0] + t.b[0] + t.c[0]) / 3; cy += a * (t.a[1] + t.b[1] + t.c[1]) / 3; cz += a * (t.a[2] + t.b[2] + t.c[2]) / 3; wsum += a;
    }
    const c: Vec3 = [cx / wsum, cy / wsum, cz / wsum];
    const plus = solidAt(fine, [c[0] + g.n[0] * cell, c[1] + g.n[1] * cell, c[2] + g.n[2] * cell]);
    const minus = solidAt(fine, [c[0] - g.n[0] * cell, c[1] - g.n[1] * cell, c[2] - g.n[2] * cell]);
    if (plus === minus) { kept(g.area, plus ? 'inside' : 'sheet'); return; }
    const o: Oriented = { g, out: plus ? [-g.n[0], -g.n[1], -g.n[2]] : g.n, plane: plus ? -g.d : g.d, centroid: c, idx: i };
    const r = find(i);
    const l = patches.get(r);
    if (l) l.push(o); else patches.set(r, [o]);
  });
  /** Every plane of each surface, the set-aside inner faces and sheets included: a surface of one plane is a flat face. */
  const surfaces = new Map<number, Group[]>();
  list.forEach((g, i) => { const r = find(i); const l = surfaces.get(r); if (l) l.push(g); else surfaces.set(r, [g]); });

  /** Planes sharing an edge (two vertices), by `list` index: the region growing below walks it. */
  const neighbours = new Map<number, number[]>();
  for (const [key, n] of sharedVerts) {
    if (n < 2) continue;
    const i = Math.floor(key / list.length), j = key % list.length;
    for (const [a, b] of [[i, j], [j, i]] as const) { const l = neighbours.get(a); if (l) l.push(b); else neighbours.set(a, [b]); }
  }
  /** A set of planes' best plane: the area-weighted mean normal through the mean offset, and the furthest vertex off it. */
  const fitPlane = (members: readonly Oriented[]): { e3: Vec3; plane: number; area: number; bow: number } => {
    const sum: Vec3 = [0, 0, 0];
    let area = 0;
    for (const o of members) { for (let k = 0; k < 3; k++) sum[k] += o.g.area * o.out[k]!; area += o.g.area; }
    const e3 = norm3(sum);
    const plane = members.reduce((a, o) => a + o.g.area * dot3(e3, o.centroid), 0) / area;
    let bow = 0;
    for (const o of members) for (const t of o.g.tris) for (const v of [t.a, t.b, t.c]) bow = Math.max(bow, Math.abs(dot3(e3, v) - plane));
    return { e3, plane, area, bow };
  };
  /**
   * A curved surface that is not a horizontal-axis cylinder - a rounded wedge's warped top (50955 / 50956), a cone, a
   * dome, an oblique fillet - cut into REGIONS grown over shared edges, each flat to within `SKIN_BAND_MAX_BOW_LDU`,
   * and each region skinned on its own plane (FID-12). A region whose outline needs a skin per under
   * `SKIN_REGION_MIN_AREA_PER_SKIN` of face (the small facets of an organic mould: a dragon tail section, a plant stem)
   * keeps its stair (`sparse`). Kept as a stair, 50955 / 50956's cone aliased into a diagonal
   * stipple on 77092's trunk once the grain plan moved them from 4 to 2 LDU (output/open-1230b/FID-10b/grain-diff.txt).
   * A facet whose normal is within `SKIN_REGION_MIN_TILT_DEG` of horizontal (a round part's side) has no step top to
   * alias and keeps its stair (`round`).
   */
  const growRegions = (patch: readonly Oriented[], colour: number): void => {
    const minTilt = Math.sin(SKIN_REGION_MIN_TILT_DEG * Math.PI / 180);
    const byIdx = new Map(patch.map(o => [o.idx, o]));
    const free = new Set<number>();
    for (const o of patch) {
      if (Math.abs(o.out[1]) < minTilt) kept(o.g.area, 'round'); else free.add(o.idx);
    }
    const seeds = [...free].map(i => byIdx.get(i)!).sort((a, b) => b.g.area - a.g.area || a.idx - b.idx);
    for (const seed of seeds) {
      if (!free.has(seed.idx)) continue;
      free.delete(seed.idx);
      const region: Oriented[] = [seed];
      let fit = fitPlane(region);
      for (;;) {
        // The free neighbour turning least off the region's normal, if the region stays flat with it.
        let best: Oriented | null = null, bestDot = -Infinity;
        for (const o of region) for (const j of neighbours.get(o.idx) ?? []) {
          if (!free.has(j)) continue;
          const c = byIdx.get(j)!;
          const d = dot3(c.out, fit.e3);
          if (d > bestDot) { bestDot = d; best = c; }
        }
        if (!best) break;
        const next = fitPlane([...region, best]);
        if (next.bow > SKIN_BAND_MAX_BOW_LDU) break;
        region.push(best);
        free.delete(best.idx);
        fit = next;
      }
      const face = slopeFace(region.flatMap(o => o.g.tris), colour, fit.area, fit.e3, fit.plane, null, cell);
      if (typeof face === 'string') kept(fit.area, face);
      else if (face.area / face.rects.length < SKIN_REGION_MIN_AREA_PER_SKIN) kept(fit.area, 'sparse');
      else faces.push(face);
    }
  };

  // 3. A plane alone is a flat face. A surface of several planes is drawn as BANDS when it turns about one axis that
  //    is not vertical - a curved slope, a curved roof tile, an arch top (FID-12) - each band one flat face through
  //    its facets, as a stud is fanned facets. A doubly curved surface (a dome, a cone), a vertical cylinder (a round
  //    brick's side: its steps are columns, with no step tops to alias) and a closed tube keep their stair.
  for (const [root, patch] of patches) {
    const planes = surfaces.get(root)!;
    if (planes.length === 1) {
      const o = patch[0]!;
      if (o.g.colors.size !== 1) { kept(o.g.area, 'printed'); continue; }
      const face = slopeFace(o.g.tris, [...o.g.colors][0]!, o.g.area, o.out, o.plane, null, cell);
      if (typeof face === 'string') kept(o.g.area, face); else faces.push(face);
      continue;
    }
    const patchArea = patch.reduce((a, o) => a + o.g.area, 0);
    // One outward facet left of a surface whose other planes are inner faces or sheets: no axis to band it by.
    if (patch.length < 2) { kept(patchArea, 'curved'); continue; }
    const colours = new Set(patch.flatMap(o => [...o.g.colors]));
    if (colours.size !== 1) { kept(patchArea, 'printed'); continue; }
    // The surface's axis, read off ALL its planes (the set-aside ones too, so a tube whose far side is an inner face
    // still reads as a tube): across the two that differ most. Every plane must hold it.
    let lo = { i: 0, j: 1, c: Infinity };
    for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) {
      const c = Math.abs(dot3(planes[i]!.n, planes[j]!.n));
      if (c < lo.c) lo = { i, j, c };
    }
    const axis = norm3(cross3(planes[lo.i]!.n, planes[lo.j]!.n));
    if (planes.some(g => Math.abs(dot3(g.n, axis)) > SKIN_BAND_AXIS_TOLERANCE)) {
      // Not a cylinder: a rounded wedge's warped top, a cone, a dome. Grown into flat regions (`growRegions`).
      growRegions(patch, [...colours][0]!);
      continue;
    }
    if (Math.abs(axis[1]) >= SKIN_BAND_VERTICAL_AXIS_COS) { kept(patchArea, 'round'); continue; }
    // A curved slope turns about one of the part's own horizontal edges. A surface turning about an oblique axis is
    // two or three facets of an organic mould (a horse, a plant) or a rounded wedge's cone: it keeps its stair.
    // A cylinder about an oblique axis (a fillet, two or three facets of an organic mould) is grown into regions too.
    if (Math.max(Math.abs(axis[0]), Math.abs(axis[2])) < SKIN_AXIS_TOLERANCE_COS) { growRegions(patch, [...colours][0]!); continue; }
    // Each outward plane's angle about the axis, from the first one's normal. Turning further than
    // `SKIN_BAND_MAX_SURFACE_DEG` the surface is a closed tube (a pin, a wheel), not a slope.
    const o0 = patch[0]!.out, o1 = cross3(axis, o0);
    const sorted = patch.map(o => ({ o, theta: Math.atan2(dot3(o.out, o1), dot3(o.out, o0)) * 180 / Math.PI }))
      .sort((a, b) => a.theta - b.theta);
    if (sorted[sorted.length - 1]!.theta - sorted[0]!.theta > SKIN_BAND_MAX_SURFACE_DEG) { kept(patchArea, 'round'); continue; }
    // A tube whose far side reads as inner faces or sheets (a hollow pin's slots) looks open from its outward planes
    // alone: read its reach from ALL its planes' unsigned directions (0-180 degrees). A slope's surface has no
    // set-aside plane (its underside is a surface of its own).
    if (planes.length > patch.length) {
      const r0 = planes[0]!.n, r1 = cross3(axis, r0);
      const dirs = planes.map(g => { const t = Math.atan2(dot3(g.n, r1), dot3(g.n, r0)) * 180 / Math.PI; return ((t % 180) + 180) % 180; }).sort((a, b) => a - b);
      let widestGap = 180 - dirs[dirs.length - 1]! + dirs[0]!;
      for (let k = 1; k < dirs.length; k++) widestGap = Math.max(widestGap, dirs[k]! - dirs[k - 1]!);
      if (180 - widestGap > SKIN_BAND_MAX_HOLLOW_REACH_DEG) { kept(patchArea, 'round'); continue; }
    }
    // A plane's width across the axis, in its own plane.
    const widthOf = (o: Oriented): number => {
      const across = cross3(axis, o.out);
      let a = Infinity, b = -Infinity;
      for (const t of o.g.tris) for (const v of [t.a, t.b, t.c]) { const w = dot3(v, across); a = Math.min(a, w); b = Math.max(b, w); }
      return b - a;
    };
    type Member = { o: Oriented; theta: number };
    /**
     * A band's plane: the area-weighted mean normal, square to the axis, through the facets' mean offset; and its bow,
     * the furthest any facet vertex lies off that plane.
     */
    const bandPlane = (b: readonly Member[]): { e3: Vec3; plane: number; area: number; bow: number } => {
      const sum: Vec3 = [0, 0, 0];
      let area = 0;
      for (const { o } of b) { for (let k = 0; k < 3; k++) sum[k] += o.g.area * o.out[k]!; area += o.g.area; }
      const along = dot3(sum, axis);
      const e3 = norm3([sum[0] - along * axis[0], sum[1] - along * axis[1], sum[2] - along * axis[2]]);
      const plane = b.reduce((a, { o }) => a + o.g.area * dot3(e3, o.centroid), 0) / area;
      let bow = 0;
      for (const { o } of b) for (const t of o.g.tris) for (const v of [t.a, t.b, t.c]) bow = Math.max(bow, Math.abs(dot3(e3, v) - plane));
      return { e3, plane, area, bow };
    };
    // Bands, in turn order: a band takes the next plane while it is narrower than `SKIN_MIN_FACE_LDU`, the two are
    // neighbours (under `SKIN_CURVED_NEIGHBOUR_DEG` apart) and the band stays flat to within `SKIN_BAND_MAX_BOW_LDU`.
    // A face already wide enough closes its band, so a wide flat face stays a band of its own, on its own true plane.
    const joins = (b: readonly Member[], width: number, e: Member): boolean => {
      const last = b[b.length - 1]!;
      return width < SKIN_MIN_FACE_LDU && e.theta - last.theta <= SKIN_CURVED_NEIGHBOUR_DEG
        && e.theta - b[0]!.theta <= SKIN_BAND_MAX_DEG && bandPlane([...b, e]).bow <= SKIN_BAND_MAX_BOW_LDU;
    };
    const bands: Member[][] = [];
    let band: Member[] = [], bandWidth = 0;
    for (const e of sorted) {
      if (band.length && !joins(band, bandWidth, e)) { bands.push(band); band = []; bandWidth = 0; }
      band.push(e);
      bandWidth += widthOf(e.o);
    }
    // A narrow last band joins the one before it where it stays flat enough.
    const prev = bands[bands.length - 1];
    if (prev && bandWidth < SKIN_MIN_FACE_LDU && band[0]!.theta - prev[prev.length - 1]!.theta <= SKIN_CURVED_NEIGHBOUR_DEG
      && band[band.length - 1]!.theta - prev[0]!.theta <= SKIN_BAND_MAX_DEG && bandPlane([...prev, ...band]).bow <= SKIN_BAND_MAX_BOW_LDU) prev.push(...band);
    else bands.push(band);
    const colour = [...colours][0]!;
    for (const b of bands) {
      const { e3, plane, area } = bandPlane(b);
      const face = slopeFace(b.flatMap(e => e.o.g.tris), colour, area, e3, plane, axis, cell);
      if (typeof face === 'string') kept(area, face); else faces.push(face);
    }
  }
  return { faces, keptBy };
}

/**
 * One flat face (a plane, or a band of a curved surface's facets) laid out as strips on its own plane, or the reason
 * it keeps its stair (`narrow`, `strips`).
 *
 * The in-plane frame takes `e1` along the band's axis where one is given; for a single plane a lattice axis lying in
 * it (every ordinary slope's edge), so the strips run along the part's own edges, else its horizontal. The outline is
 * laid on a grid in the plane - a cell is in when its centre is inside a triangle projected onto it - and merged into
 * strips: a rectangle (every ramp, every band of a straight curved slope) is one strip at any grid, a triangle's
 * strips step along its slanted edge, at the microcell or `SKIN_OUTLINE_GRID_LDU`.
 */
function slopeFace(tris: readonly LdrawTriangle[], color: number, area: number, e3: Vec3, plane: number, axis: Vec3 | null, cell: number): SlopeFace | string {
  const flatAxis = axis ? undefined : [0, 1, 2].find(k => Math.abs(e3[k]!) < 1e-3);
  const e1: Vec3 = axis
    ? norm3(sub3(axis, [e3[0] * dot3(axis, e3), e3[1] * dot3(axis, e3), e3[2] * dot3(axis, e3)]))
    : flatAxis !== undefined ? ([0, 1, 2].map(k => (k === flatAxis ? 1 : 0)) as Vec3) : norm3(cross3([0, 1, 0], e3));
  const e2 = cross3(e3, e1);
  const uv = (p: Vec3): [number, number] => [dot3(p, e1), dot3(p, e2)];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, projected = 0;
  const tri2: Array<[[number, number], [number, number], [number, number]]> = tris.map(t => {
    const a = uv(t.a), b = uv(t.b), cc = uv(t.c);
    for (const [u, v] of [a, b, cc]) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    projected += Math.abs((b[0] - a[0]) * (cc[1] - a[1]) - (b[1] - a[1]) * (cc[0] - a[0])) / 2;
    return [a, b, cc];
  });
  if (Math.min(u1 - u0, v1 - v0) < SKIN_MIN_FACE_LDU) return 'narrow';
  const rectangular = projected >= 0.98 * (u1 - u0) * (v1 - v0);
  const grid = rectangular ? cell : Math.max(cell, SKIN_OUTLINE_GRID_LDU);
  const nu = Math.max(1, Math.ceil((u1 - u0) / grid - 1e-9)), nv = Math.max(1, Math.ceil((v1 - v0) / grid - 1e-9));
  const inTri = (p: [number, number], [a, b, cc]: [[number, number], [number, number], [number, number]]): boolean => {
    const s1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const s2 = (cc[0] - b[0]) * (p[1] - b[1]) - (cc[1] - b[1]) * (p[0] - b[0]);
    const s3 = (a[0] - cc[0]) * (p[1] - cc[1]) - (a[1] - cc[1]) * (p[0] - cc[0]);
    const eps = 1e-6;
    return (s1 >= -eps && s2 >= -eps && s3 >= -eps) || (s1 <= eps && s2 <= eps && s3 <= eps);
  };
  const occ = new Uint8Array(nu * nv);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    // The centre of the cell as truncated by the outline's far edge.
    const p: [number, number] = [Math.min(u0 + (i + 0.5) * grid, (u0 + i * grid + u1) / 2), Math.min(v0 + (j + 0.5) * grid, (v0 + j * grid + v1) / 2)];
    if (rectangular || tri2.some(t => inTri(p, t))) occ[i * nv + j] = 1;
  }
  // Greedy strips: grow along v, then along u while the next column matches.
  const seen = new Uint8Array(nu * nv);
  const rects: Array<[number, number, number, number]> = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    if (!occ[i * nv + j] || seen[i * nv + j]) continue;
    let sj = 1;
    while (j + sj < nv && occ[i * nv + j + sj] && !seen[i * nv + j + sj]) sj++;
    let si = 1;
    for (;;) {
      if (i + si >= nu) break;
      let ok = true;
      for (let jj = j; jj < j + sj; jj++) if (!occ[(i + si) * nv + jj] || seen[(i + si) * nv + jj]) { ok = false; break; }
      if (!ok) break;
      si++;
    }
    for (let ii = i; ii < i + si; ii++) for (let jj = j; jj < j + sj; jj++) seen[ii * nv + jj] = 1;
    rects.push([i, i + si, j, j + sj]);
  }
  if (!rects.length || rects.length > SKIN_MAX_STRIPS_PER_FACE) return 'strips';
  return { axes: [e1, e2, e3], plane, u0, u1, v0, v1, grid, nu, nv, occ, rects, color, area };
}

/** True when the point's projection onto the face lands on its outline (a point on the rim counts for the cell it bounds). */
function onOutline(f: SlopeFace, p: Vec3): boolean {
  const u = dot3(p, f.axes[0]), v = dot3(p, f.axes[1]);
  if (u < f.u0 - 1e-6 || u > f.u1 + 1e-6 || v < f.v0 - 1e-6 || v > f.v1 + 1e-6) return false;
  const i = Math.floor((u - f.u0) / f.grid), j = Math.floor((v - f.v0) / f.grid);
  for (const [a, b] of [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]] as const) {
    if (a >= 0 && b >= 0 && a < f.nu && b < f.nv && f.occ[a * f.nv + b]) return true;
  }
  return false;
}

/**
 * Cut the coarse lattice back so no step stands more than `SKIN_MAX_PROUD_LDU` proud of a sloped face, and return
 * how deep under each face the cut reached (LDU, 0 where nothing was cut).
 *
 * At 2 LDU nothing is cut: the stair stands 1.41-2.15 LDU past a slope face. A part the grain planner coarsened
 * stands further out (3040b 2.83 LDU at 4, 8.49 at 8; 3678b 4.30 at 4), and a skin lifted over that would float in
 * front of the part. A cell is cut when its outer corner is past the limit and its centre is within half a cell's
 * reach of the face - a cell of the stair, not a feature standing on the face, which keeps its place and, standing
 * through the skin, leaves the face stepped (`faceSkins`). The skin then reaches down past the cut.
 */
export function trimToSlopeFaces(lat: Lattice, faces: readonly SlopeFace[], boundsMax?: Vec3): number[] {
  const h = lat.cell / 2;
  const cut = new Uint8Array(lat.solid.length);
  const depths = faces.map(f => {
    const e3 = f.axes[2];
    const reach = h * (Math.abs(e3[0]) + Math.abs(e3[1]) + Math.abs(e3[2]));
    let depth = 0;
    for (let y = 0; y < lat.ny; y++) for (let z = 0; z < lat.nz; z++) for (let x = 0; x < lat.nx; x++) {
      const n = (y * lat.nz + z) * lat.nx + x;
      if (!lat.solid[n]) continue;
      const centre: Vec3 = [lat.origin[0] + (x + 0.5) * lat.cell, lat.origin[1] + (y + 0.5) * lat.cell, lat.origin[2] + (z + 0.5) * lat.cell];
      const w = dot3(centre, e3) - f.plane;
      if (w + reach <= SKIN_MAX_PROUD_LDU + 1e-6 || w > reach || !onOutline(f, centre)) continue;
      lat.solid[n] = 0;
      cut[n] = 1;
      depth = Math.max(depth, reach - w);
    }
    return depth;
  });
  // A far-sliver row (`foldFarSlivers`) folds into the cell before it only while that cell is solid; behind a cut
  // cell it would ship as a cuboid a hair thick (11377: 76 more of them, drawn 0-0.01 units, the z-fighting kind),
  // so it goes with the cell it belonged to.
  if (boundsMax) {
    const dims = [lat.nx, lat.ny, lat.nz] as const;
    for (const axis of [0, 1, 2] as const) {
      const n = dims[axis];
      if (n < 2) continue;
      const overhang = boundsMax[axis]! - (lat.origin[axis]! + (n - 1) * lat.cell);
      if (overhang <= 1e-9 || overhang >= FAR_SLIVER_LDU) continue;
      const p = [0, 0, 0];
      const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
      for (let i = 0; i < dims[o1]!; i++) for (let j = 0; j < dims[o2]!; j++) {
        p[o1] = i; p[o2] = j;
        p[axis] = n - 2;
        const before = cellIndex(lat, p[0]!, p[1]!, p[2]!);
        if (!cut[before]) continue;
        p[axis] = n - 1;
        lat.solid[cellIndex(lat, p[0]!, p[1]!, p[2]!)] = 0;
      }
    }
  }
  return depths;
}

/**
 * The furthest `e3 · p` reaches over the part of an axis-aligned box that projects into the strip
 * [ua, ub] x [va, vb] of a face's (`e1`, `e2`) plane, or -Infinity where none of it does.
 *
 * A linear maximum over a convex polytope sits on one of its vertices, and each vertex is where three of the ten
 * bounding planes (the box's six, the strip's four) meet: every triple is solved and the feasible points compared.
 * The box's own corners are not enough - a long stair box crossing the strip's edge peaks where its edge leaves the
 * strip, between its corners, and stood up to 2.4 LDU through the skin there (the curved slope at 4 LDU; 77092's
 * trunk wedges read dotted).
 */
export function boxReachInStrip(box: { min: Vec3; max: Vec3 }, e1: Vec3, e2: Vec3, e3: Vec3, ua: number, ub: number, va: number, vb: number): number {
  const eps = 1e-6;
  const planes: Array<{ n: Vec3; d: number }> = [
    { n: [1, 0, 0], d: box.min[0] }, { n: [1, 0, 0], d: box.max[0] },
    { n: [0, 1, 0], d: box.min[1] }, { n: [0, 1, 0], d: box.max[1] },
    { n: [0, 0, 1], d: box.min[2] }, { n: [0, 0, 1], d: box.max[2] },
    { n: e1, d: ua }, { n: e1, d: ub }, { n: e2, d: va }, { n: e2, d: vb },
  ];
  let best = -Infinity;
  for (let a = 0; a < planes.length; a++) for (let b = a + 1; b < planes.length; b++) for (let c = b + 1; c < planes.length; c++) {
    const A = planes[a]!, B = planes[b]!, C = planes[c]!;
    // Cramer's rule: p = (dA (nB x nC) + dB (nC x nA) + dC (nA x nB)) / (nA . (nB x nC)).
    const bc = cross3(B.n, C.n);
    const det = dot3(A.n, bc);
    if (Math.abs(det) < 1e-9) continue;
    const ca = cross3(C.n, A.n), ab = cross3(A.n, B.n);
    const pt: Vec3 = [0, 1, 2].map(k => (A.d * bc[k]! + B.d * ca[k]! + C.d * ab[k]!) / det) as Vec3;
    if (pt[0] < box.min[0] - eps || pt[0] > box.max[0] + eps || pt[1] < box.min[1] - eps || pt[1] > box.max[1] + eps || pt[2] < box.min[2] - eps || pt[2] > box.max[2] + eps) continue;
    const u = dot3(pt, e1), v = dot3(pt, e2);
    if (u < ua - eps || u > ub + eps || v < va - eps || v > vb + eps) continue;
    best = Math.max(best, dot3(pt, e3));
  }
  return best;
}

/**
 * One skin per strip of each face, lifted by the steps' largest protrusion past the plane over the strips
 * (`boxReachInStrip`: anywhere on a box, not only its corners; at most `SKIN_MAX_PROUD_CELLS` cells and
 * `SKIN_MAX_PROUD_LDU`), so its outer face covers every step, and reaching back to the true plane - or down past the
 * cells `trimToSlopeFaces` cut (`cutDepth`). A box reaching more than two cells past the plane is a feature standing
 * on the face and keeps its place through the skin; a face a nearer step stands too far through keeps its steps.
 */
export function faceSkins(faces: readonly SlopeFace[], cuboids: readonly PartCuboid[], cell: number, cutDepth: readonly number[] = []): { skins: PartSkin[]; skinned: number; skinnedArea: number; proudArea: number; rejected: number[] } {
  const skins: PartSkin[] = [];
  let skinned = 0, skinnedArea = 0, proudArea = 0;
  /** Indices of the faces left stepped because something stands proud through them. */
  const rejected: number[] = [];
  faces.forEach((f, fi) => {
    const [e1, e2, e3] = f.axes;
    let proud = 0;
    // The strips' reach in the part frame, to skip boxes nowhere near them.
    const strips = f.rects.map(([i0, i1, j0, j1]) => [f.u0 + i0 * f.grid, Math.min(f.u1, f.u0 + i1 * f.grid), f.v0 + j0 * f.grid, Math.min(f.v1, f.v0 + j1 * f.grid)] as const);
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const [ua, ub, va, vb] of strips) for (const u of [ua, ub]) for (const v of [va, vb]) for (const w of [-2 * cell, 2 * cell]) {
      for (let k = 0; k < 3; k++) { const x = e1[k]! * u + e2[k]! * v + e3[k]! * (f.plane + w); lo[k] = Math.min(lo[k]!, x); hi[k] = Math.max(hi[k]!, x); }
    }
    for (const cb of cuboids) {
      if (cb.max[0] < lo[0] || cb.min[0] > hi[0] || cb.max[1] < lo[1] || cb.min[1] > hi[1] || cb.max[2] < lo[2] || cb.min[2] > hi[2]) continue;
      for (const [ua, ub, va, vb] of strips) {
        const w = boxReachInStrip(cb, e1, e2, e3, ua, ub, va, vb) - f.plane;
        if (w > proud && w <= 2 * cell) proud = w;
      }
    }
    if (proud > Math.min(SKIN_MAX_PROUD_CELLS * cell, SKIN_MAX_PROUD_LDU) + 1e-6) { proudArea += f.area; rejected.push(fi); return; }
    const outer = f.plane + proud;
    const inner = Math.min(outer - SKIN_MIN_THICKNESS_LDU, f.plane - (cutDepth[fi] ?? 0));
    const thickness = outer - inner, wc = outer - thickness / 2;
    for (const [i0, i1, j0, j1] of f.rects) {
      const ua = f.u0 + i0 * f.grid, ub = Math.min(f.u1, f.u0 + i1 * f.grid), va = f.v0 + j0 * f.grid, vb = Math.min(f.v1, f.v0 + j1 * f.grid);
      // A strip the outline's far edge truncates to a sliver (29119 at 8 LDU: under 0.05 LDU wide) would ship as a
      // hair-thin cuboid, the z-fighting kind; the step under it already draws that edge.
      if (ub - ua < SKIN_MIN_STRIP_LDU || vb - va < SKIN_MIN_STRIP_LDU) continue;
      const uc = (ua + ub) / 2, vc = (va + vb) / 2;
      skins.push({
        centre: [e1[0] * uc + e2[0] * vc + e3[0] * wc, e1[1] * uc + e2[1] * vc + e3[1] * wc, e1[2] * uc + e2[2] * vc + e3[2] * wc],
        axes: [e1, e2, e3],
        half: [(ub - ua) / 2, (vb - va) / 2, thickness / 2],
        color: f.color,
      });
    }
    skinned++;
    skinnedArea += f.area;
  });
  return { skins, skinned, skinnedArea, proudArea, rejected };
}

// ─── Compilation ──────────────────────────────────────────────────────────────

function aabbFallback(mesh: LdrawPartMesh, cell: number, coarsened: number, hollow: boolean): CompiledPartPrototype {
  const { min, max } = mesh.bounds;
  const aabbCells = Math.max(1, Math.ceil((max[0] - min[0]) / cell)) * Math.max(1, Math.ceil((max[1] - min[1]) / cell)) * Math.max(1, Math.ceil((max[2] - min[2]) / cell));
  return {
    partId: mesh.partId,
    cuboids: [{ min: [...min], max: [...max], color: 16 }],
    studs: mesh.studs,
    source: 'aabb-fallback',
    boundsLdu: { min: [...min], max: [...max] },
    microcellLdu: cell,
    hollow,
    metrics: { solidCells: aabbCells, aabbCells, fill: 1, coarsened },
  };
}

export function compilePartPrototype(
  mesh: LdrawPartMesh,
  quality: LegoEntityQuality,
  options: CompilePrototypeOptions = {},
): CompiledPartPrototype {
  const hollow = options.hollow ?? false;
  const { min, max } = mesh.bounds;
  if (mesh.triangles.length === 0) {
    return {
      partId: mesh.partId, cuboids: [], studs: mesh.studs, source: 'empty',
      boundsLdu: { min: [...min], max: [...max] }, microcellLdu: quality.microcellLdu, hollow,
      metrics: { solidCells: 0, aabbCells: 0, fill: 0, coarsened: 0 },
    };
  }

  let cell = quality.microcellLdu;
  let coarsened = 0;
  // A huge part (a 48×48 baseplate at 1 LDU) would need tens of millions of
  // fine cells; coarsen before allocating.
  const fineCells = (c: number): number =>
    Math.max(1, Math.ceil((max[0] - min[0]) / (c / 2))) * Math.max(1, Math.ceil((max[1] - min[1]) / (c / 2))) * Math.max(1, Math.ceil((max[2] - min[2]) / (c / 2)));
  while (fineCells(cell) > MAX_FINE_CELLS && coarsened < MAX_COARSENING) { cell *= 2; coarsened++; }

  for (;;) {
    const fine = rasterizeSurface(mesh.triangles, min, max, cell / 2);
    fillInterior(fine, hollow);
    const coarse = downsample(fine, options.preserveSurface ?? false);
    // Flat sloped faces (FID-10), found on the filled fine lattice; the stair is cut back under each before the merge
    // so a skin is never lifted more than `SKIN_MAX_PROUD_LDU` over it. A translucent part keeps its stepped shell:
    // TODO(translucent-slope): its skin would have to replace the steps, not cover them, or the glass doubles up. The
    // four favourites hold 0.0-1.2 percent of their sloped area in glass (`_slope_skin_census.ts`, 2026-12-30).
    const sloped = hollow ? null : slopeFaces(mesh.triangles, fine, cell);
    const uncut = sloped?.faces.length ? coarse.solid.slice() : null;
    let cutDepth = sloped?.faces.length ? trimToSlopeFaces(coarse, sloped.faces, max) : [];
    let cuboids = decomposeLattice(coarse, max, options.decomposition ?? 'greedy');
    let skinned = sloped ? faceSkins(sloped.faces, cuboids, cell, cutDepth) : null;
    if (sloped && uncut && skinned && skinned.rejected.some(fi => cutDepth[fi]! > 0)) {
      // A face something stands proud through gets no skin, so its stair must not be cut either: cut again for the
      // skinned faces only. Fewer cuts leave the skinned faces' own steps where they were.
      coarse.solid.set(uncut);
      const kept = sloped.faces.filter((_, fi) => !skinned!.rejected.includes(fi));
      cutDepth = trimToSlopeFaces(coarse, kept, max);
      cuboids = decomposeLattice(coarse, max, options.decomposition ?? 'greedy');
      const again = faceSkins(kept, cuboids, cell, cutDepth);
      skinned = { ...again, proudArea: again.proudArea + skinned.proudArea, rejected: skinned.rejected };
    }
    if (cuboids.length <= quality.maxPartCubes || coarsened >= MAX_COARSENING) {
      if (cuboids.length > quality.maxPartCubes) return aabbFallback(mesh, cell, coarsened, hollow);
      let solidCells = 0;
      for (let n = 0; n < coarse.solid.length; n++) solidCells += coarse.solid[n]!;
      const aabbCells = coarse.nx * coarse.ny * coarse.nz;
      const isBox = cuboids.length === 1 && cuboids[0]!.color === 16
        && cuboids[0]!.min.every((v, i) => Math.abs(v - min[i]!) < 1e-6)
        && cuboids[0]!.max.every((v, i) => Math.abs(v - max[i]!) < 1e-6);
      // A single AABB reached only by coarsening is a fallback, not a box part.
      const source: PrototypeSource = isBox ? (coarsened === 0 ? 'exact-box' : 'aabb-fallback') : 'mesh-decomposition';
      const skinMetrics = source === 'mesh-decomposition' && sloped && skinned
        ? {
          skinnedFaces: skinned.skinned, skinnedSlopeArea: skinned.skinnedArea,
          steppedSlopeArea: skinned.proudArea + Object.values(sloped.keptBy).reduce((a, b) => a + b, 0),
          steppedBy: { ...sloped.keptBy, ...(skinned.proudArea ? { proud: skinned.proudArea } : {}) },
        }
        : null;
      return {
        partId: mesh.partId,
        cuboids,
        studs: mesh.studs,
        source,
        boundsLdu: { min: [...min], max: [...max] },
        microcellLdu: cell,
        hollow,
        metrics: { solidCells, aabbCells, fill: solidCells / aabbCells, coarsened, ...(skinMetrics ?? {}) },
        ...(skinMetrics && skinned!.skins.length ? { skins: skinned!.skins } : {}),
      };
    }
    cell *= 2;
    coarsened++;
  }
}

/** Compile-once, instance-many: keyed by part id, quality and hollowness. */
export interface PrototypeCache {
  get(mesh: LdrawPartMesh, quality: LegoEntityQuality, options?: CompilePrototypeOptions): CompiledPartPrototype;
  readonly size: number;
  readonly hits: number;
}

export function createPrototypeCache(): PrototypeCache {
  const map = new Map<string, CompiledPartPrototype>();
  let hits = 0;
  return {
    get(mesh, quality, options = {}) {
      const key = `${mesh.partId}|${mesh.resolvedAs}|${quality.microcellLdu}|${quality.maxPartCubes}|${options.hollow ? 'h' : 's'}|${options.decomposition ?? 'greedy'}|${options.preserveSurface ? 'p' : 'm'}`;
      const cached = map.get(key);
      if (cached) { hits++; return cached; }
      const built = compilePartPrototype(mesh, quality, options);
      map.set(key, built);
      return built;
    },
    get size() { return map.size; },
    get hits() { return hits; },
  };
}

// ─── Silhouette fidelity ──────────────────────────────────────────────────────

/**
 * The six orthographic views of the entity silhouette gate
 * (`scripts/_entity_silhouette.ts`): front, back, left, right, top and an
 * isometric. Each is a row-major 3x3 taking part-local LDU to (screen x,
 * screen y, depth).
 */
const SILHOUETTE_VIEWS: readonly number[][] = (() => {
  const s = Math.SQRT1_2;
  const yaw = [s, 0, s, 0, 1, 0, -s, 0, s];
  const p = Math.atan(Math.SQRT1_2), cp = Math.cos(p), sp = Math.sin(p);
  const pitch = [1, 0, 0, 0, cp, -sp, 0, sp, cp];
  const iso = [0, 1, 2].flatMap(i => [0, 1, 2].map(j => pitch[i * 3]! * yaw[j]! + pitch[i * 3 + 1]! * yaw[3 + j]! + pitch[i * 3 + 2]! * yaw[6 + j]!));
  return [
    [1, 0, 0, 0, 1, 0, 0, 0, 1], [-1, 0, 0, 0, 1, 0, 0, 0, -1],
    [0, 0, 1, 0, 1, 0, -1, 0, 0], [0, 0, -1, 0, 1, 0, 1, 0, 0],
    [1, 0, 0, 0, 0, 1, 0, -1, 0], iso,
  ];
})();

/** Longest bitmap side the silhouette scorer uses; bigger parts get fewer pixels per LDU. */
const SILHOUETTE_MAX_PX = 256;
/** Pixels per LDU the scorer asks for (a 2 LDU grain step is then 3 px), until `SILHOUETTE_MAX_PX` caps it. */
const SILHOUETTE_PX_PER_LDU = 1.5;
const SILHOUETTE_MIN_PX = 48;

/**
 * A part's own six-view silhouette, rasterised once so every candidate
 * prototype can be scored against it. `areaLdu2` is the mean silhouette area
 * over the six views, the weight a part's fidelity carries in a model.
 */
export interface SilhouetteReference {
  px: number;
  pxPerLdu: number;
  centre: Vec3;
  bitmaps: Uint8Array[];
  /** Silhouette pixels per view (mean over the six). */
  areaPx: number;
  areaLdu2: number;
}

type Tri3 = readonly [Vec3, Vec3, Vec3];

const applyM = (m: number[], v: Vec3): Vec3 => [
  m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2], m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2], m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2],
];

/** Scan-line rasterise triangles into a px x px bitmap through one view; no depth, silhouette only. */
function rasterizeSilhouette(tris: Iterable<Tri3>, view: number[], centre: Vec3, pxPerLdu: number, px: number, into: Uint8Array): void {
  const half = px / 2;
  for (const [a, b, c] of tris) {
    const pa = applyM(view, [a[0] - centre[0], a[1] - centre[1], a[2] - centre[2]]);
    const pb = applyM(view, [b[0] - centre[0], b[1] - centre[1], b[2] - centre[2]]);
    const pc = applyM(view, [c[0] - centre[0], c[1] - centre[1], c[2] - centre[2]]);
    const x0 = half + pa[0] * pxPerLdu, y0 = half - pa[1] * pxPerLdu;
    const x1 = half + pb[0] * pxPerLdu, y1 = half - pb[1] * pxPerLdu;
    const x2 = half + pc[0] * pxPerLdu, y2 = half - pc[1] * pxPerLdu;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-9) continue;
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(px - 1, Math.ceil(Math.max(y0, y1, y2)));
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(px - 1, Math.ceil(Math.max(x0, x1, x2)));
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const pxc = x + 0.5;
        const w0 = ((x1 - pxc) * (y2 - py) - (x2 - pxc) * (y1 - py)) / area;
        const w1 = ((x2 - pxc) * (y0 - py) - (x0 - pxc) * (y2 - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 >= -1e-6 && w1 >= -1e-6 && w2 >= -1e-6) into[y * px + x] = 1;
      }
    }
  }
}

/**
 * A box's silhouette in one view: the three faces that face the camera (one
 * per axis, chosen by the sign of the view's depth row) already cover the
 * projection, so six triangles are rasterised, not twelve. The three facing
 * away would do equally; a MIX of the two sets would not.
 */
function* boxSilhouetteTriangles(min: Vec3, max: Vec3, view: number[]): Generator<Tri3> {
  const pick = (axis: number, lo: number, hi: number): number => (view[6 + axis]! >= 0 ? hi : lo);
  const x = pick(0, min[0], max[0]), y = pick(1, min[1], max[1]), z = pick(2, min[2], max[2]);
  // The x face at `x` spans y and z; likewise for the other two.
  yield [[x, min[1], min[2]], [x, max[1], min[2]], [x, max[1], max[2]]];
  yield [[x, min[1], min[2]], [x, max[1], max[2]], [x, min[1], max[2]]];
  yield [[min[0], y, min[2]], [max[0], y, min[2]], [max[0], y, max[2]]];
  yield [[min[0], y, min[2]], [max[0], y, max[2]], [min[0], y, max[2]]];
  yield [[min[0], min[1], z], [max[0], min[1], z], [max[0], max[1], z]];
  yield [[min[0], min[1], z], [max[0], max[1], z], [min[0], max[1], z]];
}

/** True for a view whose rows are signed axes: a box projects to an axis-aligned rectangle in it. */
const isAxisView = (view: number[]): boolean => view.every(v => v === 0 || v === 1 || v === -1);

/**
 * Fill the rectangle a box projects to in an axis view (its corners' projected
 * extents), with the SAME coverage rule as `rasterizeSilhouette`: a pixel is
 * in when its centre is inside the rectangle, edges inclusive - so a box part
 * scores exactly 1 against its own triangles.
 */
function fillBoxRect(min: Vec3, max: Vec3, view: number[], centre: Vec3, pxPerLdu: number, px: number, into: Uint8Array): void {
  const half = px / 2, eps = 1e-6;
  const lo = applyM(view, [min[0] - centre[0], min[1] - centre[1], min[2] - centre[2]]);
  const hi = applyM(view, [max[0] - centre[0], max[1] - centre[1], max[2] - centre[2]]);
  const xa = half + Math.min(lo[0], hi[0]) * pxPerLdu, xb = half + Math.max(lo[0], hi[0]) * pxPerLdu;
  const ya = half - Math.max(lo[1], hi[1]) * pxPerLdu, yb = half - Math.min(lo[1], hi[1]) * pxPerLdu;
  const x0 = Math.max(0, Math.ceil(xa - 0.5 - eps)), x1 = Math.min(px - 1, Math.floor(xb - 0.5 + eps));
  const y0 = Math.max(0, Math.ceil(ya - 0.5 - eps)), y1 = Math.min(px - 1, Math.floor(yb - 0.5 + eps));
  if (x1 < x0) return;
  for (let y = y0; y <= y1; y++) into.fill(1, y * px + x0, y * px + x1 + 1);
}

/** Rasterise a part's triangles from the six views, once. Studs are excluded on both sides of the comparison. */
export function silhouetteReference(mesh: LdrawPartMesh): SilhouetteReference {
  const { min, max } = mesh.bounds;
  const centre: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 || 1;
  const px = Math.max(SILHOUETTE_MIN_PX, Math.min(SILHOUETTE_MAX_PX, Math.ceil(radius * 2 * SILHOUETTE_PX_PER_LDU)));
  const pxPerLdu = (px / 2) / radius;
  const tris: Tri3[] = mesh.triangles.map(t => [t.a, t.b, t.c] as const);
  let areaPx = 0;
  const bitmaps = SILHOUETTE_VIEWS.map(view => {
    const bmp = new Uint8Array(px * px);
    rasterizeSilhouette(tris, view, centre, pxPerLdu, px, bmp);
    for (let i = 0; i < bmp.length; i++) areaPx += bmp[i]!;
    return bmp;
  });
  areaPx /= SILHOUETTE_VIEWS.length;
  return { px, pxPerLdu, centre, bitmaps, areaPx, areaLdu2: areaPx / (pxPerLdu * pxPerLdu) };
}

/**
 * Mean six-view silhouette intersection-over-union of a cuboid set against
 * the part's reference silhouette: 1 for a box part's own box, lower the more
 * a grain rounds off a curve or fills a hole. The same measure the entity
 * silhouette gate reports, taken per part in part-local space.
 */
export function silhouetteIoU(ref: SilhouetteReference, cuboids: readonly PartCuboid[]): number {
  if (!cuboids.length) return ref.areaPx ? 0 : 1;
  let sum = 0;
  const scratch = new Uint8Array(ref.px * ref.px);
  for (let v = 0; v < SILHOUETTE_VIEWS.length; v++) {
    scratch.fill(0);
    const view = SILHOUETTE_VIEWS[v]!;
    if (isAxisView(view)) for (const c of cuboids) fillBoxRect(c.min, c.max, view, ref.centre, ref.pxPerLdu, ref.px, scratch);
    else for (const c of cuboids) rasterizeSilhouette(boxSilhouetteTriangles(c.min, c.max, view), view, ref.centre, ref.pxPerLdu, ref.px, scratch);
    const s = ref.bitmaps[v]!;
    let inter = 0, union = 0;
    for (let i = 0; i < s.length; i++) { if (s[i]! && scratch[i]!) inter++; if (s[i]! || scratch[i]!) union++; }
    sum += union ? inter / union : 1;
  }
  return sum / SILHOUETTE_VIEWS.length;
}

// ─── Per-part grain planning ──────────────────────────────────────────────────

/** One unique part (by id and hollowness) the model places, with how often. */
export interface GrainPlanPart {
  /** Cache key the caller instances by, e.g. `${partId}|${hollow}`. */
  key: string;
  mesh: LdrawPartMesh;
  placements: number;
  hollow: boolean;
  /** Compile with `preserveSurface` (a thin shell such as hair); the plan must count what will ship. */
  preserveSurface?: boolean;
}

export interface GrainPlanOptions {
  decomposition: PartDecomposition;
  /** Cuboids the plan must fit, INCLUDING `fixedCuboids`. */
  budget: number;
  /** Cuboids the plan cannot change (unresolved parts drawn as dims-table boxes). */
  fixedCuboids?: number;
  /**
   * Parts held at or finer than a grain whatever the budget: part key -> the
   * coarsest microcell (LDU) it may ship at. Applied AFTER the budget plan, so
   * every other part plans exactly as it would without the pin and the pinned
   * parts' extra cuboids sit OVER the budget (`pinnedExtraCuboids`). That makes
   * a pinned build a clean A/B against the default one: only the pinned parts
   * differ. Used for a coaster's track (FID-02, `trackGrainLdu`).
   */
  pinned?: ReadonlyMap<string, number>;
  /**
   * What one LDU squared of sloped face that loses its skin costs, in LDU squared of silhouette lost
   * (`SKIN_AREA_LOSS_WEIGHT`; 0 plans as if the skins were worth nothing but their cuboids).
   */
  skinAreaWeight?: number;
}

/**
 * The loss the grain planner books, per LDU squared, for a sloped face whose skin a coarser grain drops (FID-10): the
 * face goes back to the stair that aliased into dashed stripes on the phone. A skinned face's silhouette is the same
 * either way, so without this term the planner saw a slope's skins as cuboids it could save for nothing once the
 * skins were counted in the budget (`skin-budget`, 2026-12-30). Measured on the four favourites' plans at their
 * shipped budget pressure (`scripts/_skin_budget_policy.ts`, output/open-1230b/FID-10b/policy.txt): at weight 0 the
 * plans kept 96.6 / 83.4 / 83.2 / 78.6 percent of the skinned area (21063 / 10316 / 77092 / 11377); at 0.25 they keep
 * 100 / 101.5 / 101 / 96.6 for a silhouette fidelity +0.0003 / -0.0051 / -0.0014 / -0.0040; at 1 the last 3 percent
 * of 11377 costs another 0.0067. A quarter: the defect is shading on one face, seen from the one or two of the six
 * silhouette views that face it, where a silhouette loss is wrong shape in every view it shows in.
 */
export const SKIN_AREA_LOSS_WEIGHT = 0.25;

/**
 * The coarsest cell the planner will push any part to: a plate's height. The
 * old uniform coarsening could take a whole model to 32 or 64 LDU, and the
 * old 64-cuboid part cap put 10303's track moulds at 16; past 8 LDU a curved
 * or holed part is its bounding box in all but name, so a model that still
 * does not fit at 8 LDU is reported as over budget instead.
 */
export const PLANNER_COARSEST_LDU = 8;

/** What `planPartGrains` decided, for the compile diagnostics. */
export interface GrainPlanSummary {
  requestedMicrocellLdu: number;
  /** The coarsest cell a part may be pushed to: up to three doublings, never past `PLANNER_COARSEST_LDU` (unless the request itself is coarser). */
  coarsestMicrocellLdu: number;
  budget: number;
  fixedCuboids: number;
  /** Placements x prototype cuboids at the requested grain, before the cull and the merge. */
  cuboidsAtRequested: number;
  /** The same sum after the plan. */
  cuboids: number;
  /** Six-view silhouette IoU, weighted by placements x silhouette area, at the requested grain. */
  fidelityAtRequested: number;
  fidelity: number;
  partsCoarsened: number;
  placementsCoarsened: number;
  /** Unique parts per microcell, e.g. `{ "2": 185, "4": 86, "8": 27 }`. */
  partsAtGrain: Record<string, number>;
  placementsAtGrain: Record<string, number>;
  /** False when every part is at the coarsest cell and the sum is still over budget (pinned extra excluded). */
  fits: boolean;
  /** Unique parts / placements under a `pinned` grain, and the cuboids the pin added over the budget plan. */
  pinnedParts: number;
  pinnedPlacements: number;
  pinnedExtraCuboids: number;
  /** Coarsening steps taken. */
  steps: number;
  /** Sloped-face skins (FID-10) the plan counts, placements x skins per prototype; included in `cuboids`. */
  skins: number;
  skinsAtRequested: number;
  /** Sloped area the skins cover (LDU squared, placements x area), after the plan and at the requested grain. */
  skinnedSlopeArea: number;
  skinnedSlopeAreaAtRequested: number;
}

export interface GrainPlan {
  /** Microcell per part key. */
  grains: Map<string, number>;
  summary: GrainPlanSummary;
}

/**
 * Choose a microcell PER PART so the model fits `budget` cuboids, spending the
 * budget where it shows.
 *
 * Every part starts at the requested grain. While the sum of placements x
 * prototype cuboids is over budget, one part is coarsened one useful step
 * (the next cell at which its prototype actually has fewer cuboids, up to
 * three doublings), and the part chosen is the one whose step loses the least
 * VISIBLE fidelity per cuboid saved:
 *
 *     loss = placements x silhouetteArea x (IoU before - IoU after)
 *     save = placements x (cuboids before - cuboids after)
 *
 * with the six-view silhouette IoU of `silhouetteIoU`. Box parts never move
 * (one cuboid at any grain, nothing to save); a many-placement round brick
 * whose IoU barely changes between 4 and 8 LDU goes early; a rare, large,
 * curved hero part (a coaster's track) goes last.
 *
 * Measured on 10303 (3,495 placements, 298 moulds, 2026-09-21): uniform grains
 * give area-weighted IoU 0.930 at 8 LDU (15.1k cuboids), 0.949 at 4 (50.9k),
 * 0.967 at 2 (142k); this plan from a 2 LDU start reaches 0.957 at a 48k
 * budget - above uniform 4 LDU for fewer cuboids, with the track at 2-4 LDU -
 * where the uniform whole-model coarsening it replaces would have dropped
 * EVERY part to 4 LDU, and coarsening by the largest spender first (no
 * fidelity term) manages 0.949.
 *
 * Deterministic: ties go to the lexically smaller key. The prototypes it
 * compiles stay in `cache`, so instancing them afterwards costs nothing more.
 */
export function planPartGrains(parts: readonly GrainPlanPart[], quality: LegoEntityQuality, cache: PrototypeCache, options: GrainPlanOptions): GrainPlan {
  const requested = quality.microcellLdu;
  const ladder = Array.from({ length: MAX_COARSENING + 1 }, (_, i) => requested * 2 ** i)
    .filter((cell, i) => i === 0 || cell <= Math.max(requested, PLANNER_COARSEST_LDU));
  const fixed = options.fixedCuboids ?? 0;

  interface State {
    part: GrainPlanPart;
    ref: SilhouetteReference | null;
    /** Index into `ladder`. */
    level: number;
    /** Whether the part is a box AT THE FINEST GRAIN — see `measure`. Lazily decided. */
    boxAtFinest: boolean | null;
    /**
     * Memoised per ladder level: cuboids INCLUDING the sloped-face skins (a skin ships as a cuboid the cull and the
     * merge never remove, so a plan that left them out let a model pass the cap by its skin count), the skins alone,
     * the area they cover and the IoU.
     */
    at: Array<{ cuboids: number; skins: number; skinnedArea: number; iou: number } | undefined>;
  }
  const states: State[] = parts.map(part => ({ part, ref: null, level: 0, boxAtFinest: null, at: [] }));
  const skinWeight = options.skinAreaWeight ?? SKIN_AREA_LOSS_WEIGHT;
  const measure = (s: State, level: number): { cuboids: number; skins: number; skinnedArea: number; iou: number } => {
    const memo = s.at[level];
    if (memo) return memo;
    const proto = cache.get(s.part.mesh, { ...quality, microcellLdu: ladder[level]! }, { hollow: s.part.hollow, decomposition: options.decomposition, preserveSurface: s.part.preserveSurface ?? false });
    // Is this part genuinely a box, or did a COARSE grain merely collapse it to
    // one? `compilePartPrototype` reports `exact-box` for ANY single
    // bbox-filling cuboid, and its "reached only by coarsening" guard counts
    // only its own internal loop — the planner walks the ladder by passing
    // `microcellLdu`, so that guard never fires here. A 1x1 round brick is
    // therefore `exact-box` at 8 LDU, and taking the shortcut below told the
    // planner that turning a cylinder into a cube IMPROVES its silhouette
    // (1.000 against 0.931 at 4 LDU) while saving five cuboids. Round parts
    // were consequently coarsened FIRST and read as squares up close, which is
    // exactly the reported defect. Box-ness is decided at the finest grain,
    // where the label means what it says; everything else is measured.
    if (s.boxAtFinest === null) {
      const finest = level === 0
        ? proto
        : cache.get(s.part.mesh, { ...quality, microcellLdu: ladder[0]! }, { hollow: s.part.hollow, decomposition: options.decomposition, preserveSurface: s.part.preserveSurface ?? false });
      s.boxAtFinest = finest.source === 'exact-box';
    }
    // A box part's silhouette is its own box: exact at every grain, no raster needed.
    let iou = 1;
    if (proto.source !== 'empty' && !s.boxAtFinest) {
      s.ref ??= silhouetteReference(s.part.mesh);
      iou = silhouetteIoU(s.ref, proto.cuboids);
    }
    // A mirrored placement keeps its stair (no proper rotation to write a skin with), so this over-counts its skins:
    // the conservative side of the cap.
    const skins = proto.skins?.length ?? 0;
    const m = { cuboids: proto.cuboids.length + skins, skins, skinnedArea: skins ? proto.metrics.skinnedSlopeArea ?? 0 : 0, iou };
    s.at[level] = m;
    return m;
  };
  const weight = (s: State): number => s.part.placements * (s.ref?.areaLdu2 ?? 0);

  let total = fixed;
  for (const s of states) total += s.part.placements * measure(s, 0).cuboids;
  const cuboidsAtRequested = total;
  const sumOf = (f: (m: { skins: number; skinnedArea: number }) => number): number => states.reduce((sum, s) => sum + s.part.placements * f(measure(s, s.level)), 0);
  const skinsAtRequested = sumOf(m => m.skins), skinnedSlopeAreaAtRequested = sumOf(m => m.skinnedArea);
  const fidelityOf = (): number => {
    let num = 0, den = 0;
    for (const s of states) { const w = weight(s); num += w * measure(s, s.level).iou; den += w; }
    return den ? num / den : 1;
  };
  const fidelityAtRequested = fidelityOf();

  let steps = 0;
  while (total > options.budget) {
    let best: { s: State; level: number; priority: number } | null = null;
    for (const s of states) {
      const cur = measure(s, s.level);
      // The next coarser level that actually saves cuboids; a level that saves
      // nothing is skipped over rather than paid for.
      for (let level = s.level + 1; level < ladder.length; level++) {
        const next = measure(s, level);
        const save = s.part.placements * (cur.cuboids - next.cuboids);
        if (save <= 0) continue;
        // Silhouette lost, plus the sloped face that goes back to its stair where the coarser grain drops a skin.
        const loss = weight(s) * Math.max(0, cur.iou - next.iou) + skinWeight * s.part.placements * Math.max(0, cur.skinnedArea - next.skinnedArea);
        const priority = loss / save;
        if (!best || priority < best.priority || (priority === best.priority && s.part.key < best.s.part.key)) best = { s, level, priority };
        break;
      }
    }
    if (!best) break;
    total -= best.s.part.placements * (measure(best.s, best.s.level).cuboids - measure(best.s, best.level).cuboids);
    best.s.level = best.level;
    steps++;
  }
  const fitsBudget = total <= options.budget;

  // Pins go on after the plan: a pinned part is put back to the coarsest
  // ladder cell at or under its pin, and what that costs is reported, not
  // taken from the other parts.
  let pinnedParts = 0, pinnedPlacements = 0, pinnedExtraCuboids = 0;
  if (options.pinned?.size) {
    for (const s of states) {
      const pin = options.pinned.get(s.part.key);
      if (pin === undefined) continue;
      pinnedParts++;
      pinnedPlacements += s.part.placements;
      let target = 0;
      for (let level = 0; level < ladder.length && ladder[level]! <= pin; level++) target = level;
      if (s.level <= target) continue;
      const extra = s.part.placements * (measure(s, target).cuboids - measure(s, s.level).cuboids);
      total += extra;
      pinnedExtraCuboids += extra;
      s.level = target;
    }
  }

  const grains = new Map<string, number>();
  const partsAtGrain: Record<string, number> = {}, placementsAtGrain: Record<string, number> = {};
  let partsCoarsened = 0, placementsCoarsened = 0;
  for (const s of states) {
    const cell = ladder[s.level]!;
    grains.set(s.part.key, cell);
    partsAtGrain[cell] = (partsAtGrain[cell] ?? 0) + 1;
    placementsAtGrain[cell] = (placementsAtGrain[cell] ?? 0) + s.part.placements;
    if (s.level > 0) { partsCoarsened++; placementsCoarsened += s.part.placements; }
  }
  return {
    grains,
    summary: {
      requestedMicrocellLdu: requested, coarsestMicrocellLdu: ladder[ladder.length - 1]!, budget: options.budget, fixedCuboids: fixed,
      cuboidsAtRequested, cuboids: total, fidelityAtRequested: round4(fidelityAtRequested), fidelity: round4(fidelityOf()),
      partsCoarsened, placementsCoarsened, partsAtGrain, placementsAtGrain, fits: fitsBudget, steps,
      pinnedParts, pinnedPlacements, pinnedExtraCuboids,
      skins: sumOf(m => m.skins), skinsAtRequested,
      skinnedSlopeArea: Math.round(sumOf(m => m.skinnedArea)), skinnedSlopeAreaAtRequested: Math.round(skinnedSlopeAreaAtRequested),
    },
  };
}

const round4 = (v: number): number => Math.round(v * 10000) / 10000;
