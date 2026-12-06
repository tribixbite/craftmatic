/**
 * Whether a model stands on the ground on its broad base or hangs over it on thin parts (PROC-20), as ONE rule for
 * the simulator (`model-grounded`, which judges the drawn boxes of a placed pack) and the export (which names the
 * source parts that would hold the model up, `hangingPartsWarning`).
 *
 * The export grounds the shell on its LOWEST part (`SceneActors.groundLdu`), and the Pixel showed that this is what
 * the player sees (round 24c: the rule matched the phone on all six sets). So a part placed under the model's base
 * by its source - a misconverted row, a reconstruction's door hung through the base brick - holds the whole model up
 * on it. Each such case was a source fault (gate-k, 2026-11-25: 5582 6243 76417 76435), traced by hand with
 * `scripts/_lowest_parts.ts`; the export now names those parts so the next one is found at build time.
 */
import type { ParsedBrick } from './ldraw-parser.js';
import type { LdrawPartMesh } from './ldraw-part-geometry.js';
import type { SceneGridFrame } from './bedrock-scene-actors.js';
import { placementBox } from './scene-vehicles.js';
import { LDU_PER_BLOCK } from './lego-scale.js';

/** An axis-aligned box in blocks (y up). */
export interface GroundBox { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

/**
 * A placed model's footing: how far its broad base starts over the ground, what share of it reaches the ground, and
 * how far its broad base starts UNDER the ground (`sinkBlocks`, 0 when it starts at or over it).
 */
export interface GroundedVerdict { hanging: boolean; hangBlocks: number; groundShare: number; sunk: boolean; sinkBlocks: number; message?: string }

/** The raster cell (blocks at 100 %) the footprint per height band is counted on. */
const GROUND_CELL = 0.25;
/** A band whose footprint is at least this share of the model's widest band is its BROAD base. */
const BROAD_SHARE = 0.25;
/** A model is hanging when the ground band's footprint is under this share of the widest band... 1 percent passed
 * 42652 on one 2 x 2 post (1.3 percent) 4 blocks up (Pixel round 24b); a tree trunk under its house keeps several. */
const GROUND_SHARE_MIN = 0.02;
/** ...and its broad base starts at least this far over the ground (blocks at 100 %). 2 passed 11377's 2.8-block hover
 * on the Pixel (round 24a): the base was read in whole one-block bands, 2.81 -> 2; '> 1' passed 11388's plate a whole
 * block over the grass, a gap the Pixel showed (round 24b); 1 passed 11377's castle plate 0.75 blocks up on three
 * window frames (0.32 percent on the ground), a float with a wide shadow on the Pixel (round 25d). Half a block is two
 * bands: over every favourite gate run since the rule existed (gates f-i) no grounded model read 0.5-1 under 2 percent. */
const HANG_MIN_BLOCKS = 0.5;
/** The height band the footprint is counted in (blocks at 100 %): a quarter block, so a base is read to within it. */
const GROUND_BAND = 0.25;
/**
 * A model is SUNK when its broad base starts more than this far under the ground (blocks at 100 %): one plate (8 LDU)
 * at minifig scale, 0.15 blocks. The export lays the model's underside on the pin plane exactly (WAND-07, 2026-11-28),
 * so a grounded pack reads 0 to float noise; before that the voxel grid's row-0 rounding put the underside anywhere in
 * [-0.5, +0.5) blocks of the pin (5582 rebuilt with its fence raised 8 LDU drew its whole base 0.46 under the grass,
 * and the floating-only rule passed it). A plate is the least a child sees as "the base is in the ground"; a part
 * thinner than the base reaching under it (10316's hairs) does not count, only the broad base does.
 */
const SINK_MAX_BLOCKS = 8 / LDU_PER_BLOCK;

/** The least / greatest of `pick` over `items` by a loop: a `Math.min(...items.map(...))` spread overflows the stack
 * past a few hundred thousand items (a source read one box per drawn triangle is ~1M, TODO(grounded-warning-aabb)). */
function extreme<T>(items: readonly T[], pick: (item: T) => number, most: boolean): number {
  let v = most ? -Infinity : Infinity;
  for (const item of items) { const x = pick(item); if (most ? x > v : x < v) v = x; }
  return v;
}

/**
 * Whether boxes standing on `groundY` hang over it on thin parts. The boxes are rastered on a `GROUND_CELL` grid in
 * `GROUND_BAND` height bands (both times the size factor `f`) from `groundY`: the BROAD base is the lowest band whose
 * footprint is a quarter of the widest band's. It hangs when that base starts at least `HANG_MIN_BLOCKS` up and the
 * lowest band's footprint is under `GROUND_SHARE_MIN` of the widest: 11388's two flexible axles drawn straight down
 * from its bridge held the whole set 6 blocks up. A stilt house, a tree house on its trunk and a car on its wheels keep
 * far more than 1 % on the ground. Overlapping boxes count once.
 */
export function groundedVerdict(boxes: readonly GroundBox[], groundY: number, f: number): GroundedVerdict {
  if (!boxes.length) return { hanging: false, hangBlocks: 0, groundShare: 1, sunk: false, sinkBlocks: 0 };
  const cell = GROUND_CELL * f, band = GROUND_BAND * f;
  const top = extreme(boxes, b => b.y1, true);
  const bands = Math.max(1, Math.ceil((top - groundY) / band));
  const cells: Array<Set<string>> = Array.from({ length: bands }, () => new Set<string>());
  for (const b of boxes) {
    const k0 = Math.max(0, Math.floor((b.y0 - groundY) / band)), k1 = Math.min(bands - 1, Math.floor((b.y1 - groundY - 1e-6) / band));
    const i0 = Math.floor(b.x0 / cell), i1 = Math.ceil(b.x1 / cell), j0 = Math.floor(b.z0 / cell), j1 = Math.ceil(b.z1 / cell);
    for (let k = k0; k <= k1; k++) for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) cells[k]!.add(`${i},${j}`);
  }
  const area = cells.map(s => s.size);
  const widest = extreme(area, a => a, true);
  if (!widest) return { hanging: false, hangBlocks: 0, groundShare: 1, sunk: false, sinkBlocks: 0 };
  const broad = area.findIndex(a => a >= BROAD_SHARE * widest);
  const hangBlocks = broad * band, groundShare = area[0]! / widest;
  const hanging = hangBlocks >= HANG_MIN_BLOCKS * f && groundShare < GROUND_SHARE_MIN;
  const sinkBlocks = sinkUnderGround(boxes, groundY, f);
  const sunk = !hanging && sinkBlocks > SINK_MAX_BLOCKS * f;
  return {
    hanging, hangBlocks, groundShare, sunk, sinkBlocks,
    ...(hanging ? { message: `the model hangs ${hangBlocks.toFixed(1)} blocks over the ground: its broad base starts there and only ${(groundShare * 100).toFixed(2)} percent of its footprint reaches the ground (thin parts under it)` } : {}),
    ...(sunk ? { message: `the model is sunk ${sinkBlocks.toFixed(2)} blocks under the ground: its broad base starts that far below the pin plane` } : {}),
  };
}

/**
 * How far (blocks, >= 0) the BROAD base of `boxes` starts under `groundY`: the same footprint bands as
 * `groundedVerdict`, but counted up from the lowest drawn box instead of from the ground, so what lies under the
 * ground is read too (`groundedVerdict` clamps it into the ground band). The broad base is the lowest band whose
 * footprint is `BROAD_SHARE` of the widest; its bottom is the lowest box starting in that band (exact when the base
 * is the lowest thing drawn, else to within a band).
 */
function sinkUnderGround(boxes: readonly GroundBox[], groundY: number, f: number): number {
  const lo = extreme(boxes, b => b.y0, false);
  if (lo >= groundY) return 0;
  const cell = GROUND_CELL * f, band = GROUND_BAND * f;
  const top = extreme(boxes, b => b.y1, true);
  const bands = Math.max(1, Math.ceil((top - lo) / band));
  const cells: Array<Set<string>> = Array.from({ length: bands }, () => new Set<string>());
  for (const b of boxes) {
    const k0 = Math.max(0, Math.floor((b.y0 - lo) / band)), k1 = Math.min(bands - 1, Math.floor((b.y1 - lo - 1e-6) / band));
    const i0 = Math.floor(b.x0 / cell), i1 = Math.ceil(b.x1 / cell), j0 = Math.floor(b.z0 / cell), j1 = Math.ceil(b.z1 / cell);
    for (let k = k0; k <= k1; k++) for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) cells[k]!.add(`${i},${j}`);
  }
  const area = cells.map(c => c.size);
  const widest = extreme(area, a => a, true);
  if (!widest) return 0;
  const broad = area.findIndex(a => a >= BROAD_SHARE * widest);
  const start = lo + broad * band;
  const starting = boxes.filter(b => b.y0 >= start - 1e-9 && b.y0 < start + band).map(b => b.y0);
  const bottom = starting.length ? extreme(starting, v => v, false) : start;
  return Math.max(0, groundY - bottom);
}

/** The items whose box starts under a hanging model's broad base (`depthBlocks` under the base's own underside), deepest first, and the verdict. */
export interface UnderBroadBase<T> { verdict: GroundedVerdict; under: Array<{ item: T; depthBlocks: number }> }

/**
 * The verdict over labelled boxes grounded on their lowest box (as the export grounds a shell), and - when the model
 * hangs - every item whose box starts below its broad base, with how far below (blocks). Nothing when it stands.
 */
export function partsUnderBroadBase<T>(items: ReadonlyArray<{ box: GroundBox; item: T }>, f: number): UnderBroadBase<T> {
  if (!items.length) return { verdict: groundedVerdict([], 0, f), under: [] };
  const groundY = extreme(items, i => i.box.y0, false);
  const verdict = groundedVerdict(items.map(i => i.box), groundY, f);
  if (!verdict.hanging) return { verdict, under: [] };
  // The broad base's band starts at `baseY` (a quarter block's resolution); its own underside is the lowest box at or
  // over that band's floor, so a part's depth is measured from where the base really is.
  const bandY = groundY + verdict.hangBlocks;
  const below = (i: { box: GroundBox }): boolean => i.box.y0 < bandY - 1e-6;
  const rest = items.filter(i => !below(i));
  const baseY = rest.length ? extreme(rest, i => i.box.y0, false) : bandY;
  const under = items.filter(below).map(i => ({ item: i.item, depthBlocks: baseY - i.box.y0 }));
  under.sort((a, b) => b.depthBlocks - a.depthBlocks);
  return { verdict, under };
}

/** A part reaching at most this share of a voxel cell under the base sinks (fills no grid row): 10316's two 40239
 * hairs 25-27 LDU under it at a 53.3-LDU cell (0.51) - the sim reads the shipped pack grounded, 0.00 blocks - while
 * 11377's 3662 frames 32-40 LDU under (0.6-0.75) held its plate up on the Pixel (round 25d). Between the two. */
const SINKS_WITHIN_CELLS = 0.55;

/** How far over a hanging model's broad base (blocks, by the box reading) the parts read by their surface reach up. */
const SURFACE_READ_ABOVE_BLOCKS = 1;

/**
 * A placed part's drawn surface as small boxes (blocks, y up): points sampled over each triangle no further apart than
 * half a ground cell, each the centre of a box that wide - what the part covers, where its box covers its whole
 * extent. Undefined for a mesh without real triangles (the box stands).
 */
function surfaceBoxes(b: ParsedBrick, mesh: LdrawPartMesh, across: number, up: number): GroundBox[] | undefined {
  const r = b.rot ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const step = GROUND_CELL / 2, half = step / 2, out: GroundBox[] = [];
  const world = (v: readonly number[]): [number, number, number] => [
    (r[0]! * v[0]! + r[1]! * v[1]! + r[2]! * v[2]! + b.x) * across,
    -(r[3]! * v[0]! + r[4]! * v[1]! + r[5]! * v[2]! + b.y) * up,
    (r[6]! * v[0]! + r[7]! * v[1]! + r[8]! * v[2]! + b.z) * across,
  ];
  for (const t of mesh.triangles) {
    if (!t || !t.a || !t.b || !t.c) return undefined;
    const a = world(t.a), p = world(t.b), q = world(t.c);
    const edge = Math.max(Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]), Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]), Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
    const n = Math.max(1, Math.ceil(edge / step));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
      const u = i / n, v = j / n;
      const x = a[0] + (p[0] - a[0]) * u + (q[0] - a[0]) * v, y = a[1] + (p[1] - a[1]) * u + (q[1] - a[1]) * v, z = a[2] + (p[2] - a[2]) * u + (q[2] - a[2]) * v;
      out.push({ x0: x - half, x1: x + half, y0: y, y1: y + 1e-4, z0: z - half, z1: z + half });
    }
  }
  return out;
}

/** How many of the parts under the base a warning names. */
const WARNING_PARTS = 6;

/**
 * The export warning for a model its source places on thin parts under its broad base (`partsUnderBroadBase` over
 * the bricks' placement boxes, at the pack's 100 %), naming the parts with how far under the base they reach (LDU)
 * and where they are; undefined when the model stands on its base. `bricks` are what the shell is grounded on:
 * figures left out (the export raises a line-up onto the underside, and a figure is its own entity).
 */
export function hangingPartsWarning(bricks: readonly ParsedBrick[], meshes: ReadonlyMap<string, LdrawPartMesh | null | undefined>, frame: SceneGridFrame): string | undefined {
  // Blocks at the pack's 100 %, y up (LDraw y is down): the grid's own scale per LDU on each axis.
  const across = frame.scale / frame.cellXZ, up = frame.scale / frame.cellY;
  const boxed = bricks.map(b => {
    const p = placementBox(b, meshes.get(b.part));
    return { box: { x0: p.min[0] * across, x1: p.max[0] * across, z0: p.min[2] * across, z1: p.max[2] * across, y0: -p.max[1] * up, y1: -p.min[1] * up }, item: b };
  });
  // A part's BOX overstates what it covers when the part is curved or lies turned (77092's windscreens on their sides:
  // their boxes put 2.3 percent of the footprint on the ground, over the line, where the drawn shells - what the sim
  // and the player see - put well under it). The parts low enough to decide the ground bands are read by their drawn
  // surface instead (`surfaceBoxes`); everything over them keeps its box.
  const first = partsUnderBroadBase(boxed, 1);
  const groundY = extreme(boxed, i => i.box.y0, false);
  const lowTop = groundY + first.verdict.hangBlocks + SURFACE_READ_ABOVE_BLOCKS;
  const items = boxed.flatMap(i => {
    const mesh = meshes.get(i.item.part);
    const surface = i.box.y0 < lowTop && mesh ? surfaceBoxes(i.item, mesh, across, up) : undefined;
    return surface?.length ? surface.map(box => ({ box, item: i.item })) : [i];
  });
  const { verdict, under: sampled } = partsUnderBroadBase(items, 1);
  // One row per part (a surface read gives many), at its deepest.
  const deepest = new Map<ParsedBrick, number>();
  for (const u of sampled) deepest.set(u.item, Math.max(deepest.get(u.item) ?? 0, u.depthBlocks));
  const all = [...deepest].map(([item, depthBlocks]) => ({ item, depthBlocks })).sort((a, b) => b.depthBlocks - a.depthBlocks);
  // A part reaching about half a voxel cell or less under the base fills no grid row of its own (the voxelizer
  // centres cells), so the shell still starts at the base and the part sinks.
  const under = all.filter(u => u.depthBlocks / up > SINKS_WITHIN_CELLS * frame.cellY);
  if (!verdict.hanging || !under.length) return undefined;
  const named = under.slice(0, WARNING_PARTS).map(({ item: b, depthBlocks }) =>
    `${b.part.replace(/\.dat$/i, '')} (${Math.round(depthBlocks / up)} LDU under it, at LDU ${[b.x, b.y, b.z].map(v => Math.round(v)).join(',')})`);
  return `Ground: the source holds the model up on thin parts - its broad base starts ${verdict.hangBlocks.toFixed(2)} blocks over its lowest part and only ${(verdict.groundShare * 100).toFixed(2)} percent of its footprint reaches the ground, so it hangs that far over the ground in game (sim model-grounded). Under the base: ${named.join(', ')}${under.length > WARNING_PARTS ? ` and ${under.length - WARNING_PARTS} more` : ''}. A source placement fault: check them with scripts/_lowest_parts.ts.`;
}
