/**
 * The reach walk on a small model in a wide footprint (`TODO(tread-cost-sparse)`, PERF-06, 2026-12-30).
 *
 * 7140's fuel cart stands in the X-wing's empty footprint: at 400 % ~22,600 of the ~22,700 surfaces the walk reaches
 * are the ground of columns with no block, and a tread plan walks ~700 times - ~160 s of planning for one small cart
 * at the goldens' 1-stud cells (`test/playable-golden-models.test.ts` turned its treads off for it). An UNWATCHED walk
 * (`walkScaledColliders` without `onBlocked`) now takes that ground a row segment at a time and walks only the columns
 * with a block surface by surface (`reachOf`); iterating its result walks in order then, on the grid as it stood.
 *
 * Guards: the cost (the grid's `surfaces` reads) scales with the occupied columns, not the footprint; and what it
 * returns is EXACTLY what the surface-by-surface walk returned - the set, its counts and its iteration order - on
 * random grids with forms, carves, written treads, bounded drops and a subclass that climbs less (the cross pass's
 * auto-jump grid), including a result read after the grid was written again.
 */
import { describe, expect, it } from 'vitest';
import {
  QUARTER_TURNS, ScaledColliderGrid, walkScaledColliders,
  type ColumnBlock, type GridDims, type QuarterTurn, type SizeCarve, type SourceCell,
} from '../web/src/engine/bedrock-collider-scale.js';
import { COLLIDER_KIT, type ColliderForm } from '../web/src/engine/collider-form.js';

/** The walk as it was before 2026-12-30, surface by surface over the grid's public reads: the reference. */
function referenceWalk(grid: ScaledColliderGrid, maxDrop16 = Infinity): { order: number[]; surfaces: number; columns: number; highest16: number } {
  const visited = new Set<number>(), order: number[] = [];
  const queue: Array<{ x: number; z: number; t: number }> = [];
  const push = (x: number, z: number, t: number): void => {
    const k = grid.key(x, z, t);
    if (visited.has(k)) return;
    visited.add(k); order.push(k); queue.push({ x, z, t });
  };
  for (let x = -1; x <= grid.width; x++) for (let z = -1; z <= grid.length; z++) {
    if (x !== -1 && z !== -1 && x !== grid.width && z !== grid.length) continue;
    for (const t of grid.surfaces(x, z)) push(x, z, t);
  }
  for (let h = 0; h < queue.length; h++) {
    const s = queue[h]!;
    for (const [nx, nz] of [[s.x + 1, s.z], [s.x - 1, s.z], [s.x, s.z + 1], [s.x, s.z - 1]] as const) {
      if (!grid.inRing(nx, nz)) continue;
      for (const t of grid.surfaces(nx, nz)) {
        if (visited.has(grid.key(nx, nz, t)) || s.t - t > maxDrop16) continue;
        if (grid.canMove(s.x, s.z, s.t, nx, nz, t)) push(nx, nz, t);
      }
    }
  }
  let surfaces = 0, highest16 = 0;
  const columns = new Set<number>();
  for (const k of order) {
    const { x, z, t } = grid.unkey(k);
    if (!grid.inside(x, z)) continue;
    surfaces++; columns.add(x * grid.length + z);
    if (t > highest16) highest16 = t;
  }
  return { order, surfaces, columns: columns.size, highest16 };
}

/** Counts every `surfaces` read: the walk's cost per column it visits. */
class CountingGrid extends ScaledColliderGrid {
  reads = 0;
  override surfaces(x: number, z: number): number[] { this.reads++; return super.surfaces(x, z); }
}

/** Climbs no more than auto-jump does (the cross pass's `AutoJumpGrid`): a subclass that changes `canRise`. */
class LowClimbGrid extends ScaledColliderGrid {
  override canRise(x: number, z: number, t: number, t2: number): boolean { return t2 - t <= 19 && super.canRise(x, z, t, t2); }
}

/** A deterministic generator (LCG). */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

/** A small model - stacked full cells, some clearance forms - in one corner region of a wide empty footprint. */
function sparseModel(rand: () => number, dims: GridDims, span: number): SourceCell[] {
  const cells: SourceCell[] = [];
  const x0 = 2 + Math.floor(rand() * (dims.width - span - 4)), z0 = 2 + Math.floor(rand() * (dims.length - span - 4));
  for (let x = x0; x < x0 + span; x++) for (let z = z0; z < z0 + span; z++) {
    if (rand() < 0.25) continue;
    const top = Math.floor(rand() * dims.height);
    for (let y = rand() < 0.2 ? 1 : 0; y <= top; y++) {
      if (rand() < 0.15) continue;   // overhangs and gaps: more than one top in a column
      const v = rand() < 0.2 ? 1 + Math.floor(rand() * (COLLIDER_KIT.VARIANTS.length - 1)) : 0;
      const lo = rand() < 0.2 ? Math.floor(rand() * 8) : 0, hi = rand() < 0.3 ? 8 + Math.floor(rand() * 8) : 16;
      cells.push({ x, y, z, lo, hi, ...(v ? { v } : {}) });
    }
  }
  return cells;
}

/** A carve over a few of the model's world blocks at this size and turn (air or a band), as `planSizeCarve` hands one. */
function someCarve(rand: () => number, grid: ScaledColliderGrid): SizeCarve {
  const carve = new Map<string, ColliderForm | null>();
  const all = [...grid.allBlocks().keys()];
  for (let i = 0; i < Math.min(40, all.length); i++) {
    const key = all[Math.floor(rand() * all.length)]!;
    carve.set(key, rand() < 0.6 ? null : { v: 1 + Math.floor(rand() * 13), lo: 0, hi: 8 + Math.floor(rand() * 8) });
  }
  return carve;
}

/** Writes like the planner's (treads on the ground beside the model and on its tops, some erased again), laid on every grid. */
function writeTreads(rand: () => number, grids: readonly ScaledColliderGrid[], count: number): void {
  const grid = grids[0]!;
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rand() * grid.width), z = Math.floor(rand() * grid.length);
    const blocks = grid.column(x, z).blocks;
    if (blocks.length && rand() < 0.3) { const row = blocks[Math.floor(rand() * blocks.length)]!.row; for (const g of grids) g.erase(x, z, row); continue; }
    const row = Math.floor(rand() * Math.min(grid.height, 6)), hi = 4 + Math.floor(rand() * 13);
    for (const g of grids) g.write(x, z, { row, lo: 0, hi, src16: row * 16 } satisfies ColumnBlock);
  }
}

/** Every key the walk could ask about, reached or not: each surface of the ring and footprint, and keys of no surface. */
function probeKeys(grid: ScaledColliderGrid): number[] {
  const out: number[] = [-1, grid.keySpace, grid.keySpace + 5];
  for (let x = -1; x <= grid.width; x++) for (let z = -1; z <= grid.length; z++) {
    for (const t of grid.surfaces(x, z)) out.push(grid.key(x, z, t));
    out.push(grid.key(x, z, 3));
  }
  return out;
}

describe('reach walk over a sparse footprint (TODO(tread-cost-sparse), PERF-06)', () => {
  it('walks a small model in a wide empty footprint by its occupied columns, not surface by surface', () => {
    // A 3 x 3 tower in a 100 x 100 footprint at 400 %: 404 x 404 ring columns, ~150 of them with a block.
    const dims = { width: 100, height: 6, length: 100 };
    const cells: SourceCell[] = [];
    for (let x = 40; x < 43; x++) for (let z = 60; z < 63; z++) for (let y = 0; y < 3; y++) cells.push({ x, y, z, lo: 0, hi: 16 });
    const grid = new CountingGrid(cells, dims, 4, 90);
    const reach = walkScaledColliders(grid);
    const ref = referenceWalk(new ScaledColliderGrid(cells, dims, 4, 90));
    expect([reach.surfaces, reach.columns, reach.highest16, reach.visited.size]).toEqual([ref.surfaces, ref.columns, ref.highest16, ref.order.length]);
    expect(reach.surfaces).toBe(400 * 400 - 12 * 12);   // the ground round the tower; its top is past a jump
    // The surface-by-surface walk read ~4 x 163,000 columns' tops (one per neighbour of every surface); this reads the
    // ring's (1,612) and the tower's (144) once each, and a few more for the moves between them.
    expect(grid.reads).toBeLessThan(5000);
    // Asked for its order, it walks then - and gives the reference's order exactly.
    expect([...reach.visited]).toEqual(ref.order);
  });

  it('reaches exactly what the surface-by-surface walk reaches, in its order, on random sparse grids', () => {
    const rand = rng(20261230);
    let cases = 0;
    for (let trial = 0; trial < 8; trial++) {
      const dims = { width: 14 + Math.floor(rand() * 10), height: 3 + Math.floor(rand() * 3), length: 12 + Math.floor(rand() * 10) };
      const cells = sparseModel(rand, dims, 5);
      for (const f of [1, 1.5, 2, 3, 4]) {
        const r = QUARTER_TURNS[Math.floor(rand() * 4)]! as QuarterTurn;
        const carve = rand() < 0.5 ? someCarve(rand, new ScaledColliderGrid(cells, dims, f, r)) : undefined;
        const Kind = rand() < 0.3 ? LowClimbGrid : ScaledColliderGrid;
        // The reference walks a twin grid given the same writes.
        const grid = new Kind(cells, dims, f, r, carve), twin = new Kind(cells, dims, f, r, carve);
        const maxDrop = [Infinity, 48, 64][Math.floor(rand() * 3)]!;
        if (rand() < 0.7) writeTreads(rand, [grid, twin], 5 + Math.floor(rand() * 60));
        const reach = walkScaledColliders(grid, undefined, maxDrop);
        const ref = referenceWalk(twin, maxDrop);
        // Written again after the walk: the result still answers for the grid as it was.
        writeTreads(rand, [grid], 20);
        expect([reach.surfaces, reach.columns, reach.highest16, reach.visited.size]).toEqual([ref.surfaces, ref.columns, ref.highest16, ref.order.length]);
        const inRef = new Set(ref.order);
        for (const k of probeKeys(twin)) expect(reach.visited.has(k)).toBe(inRef.has(k));
        expect([...reach.visited]).toEqual(ref.order);
        cases++;
      }
    }
    expect(cases).toBe(40);
  });

  it('keeps a walled courtyard of plain ground out of reach where the only way in is a drop past the bound', () => {
    // A 10 x 10 wall 5 blocks high round a courtyard of empty columns, a 1-block staircase up its outside: the
    // courtyard is reached only by dropping 5 blocks off the wall's top, which a 3-block bound refuses.
    const dims = { width: 20, height: 6, length: 20 };
    const cells: SourceCell[] = [];
    for (let x = 5; x <= 14; x++) for (let z = 5; z <= 14; z++) {
      if (x !== 5 && x !== 14 && z !== 5 && z !== 14) continue;
      for (let y = 0; y < 5; y++) cells.push({ x, y, z, lo: 0, hi: 16 });
    }
    // Steps 1-4 blocks high along the wall's north face (z 4, x 6-9), the last a block under its top.
    for (let h = 1; h <= 4; h++) for (let y = 0; y < h; y++) cells.push({ x: 5 + h, y, z: 4, lo: 0, hi: 16 });
    for (const maxDrop of [Infinity, 48]) {
      const grid = new ScaledColliderGrid(cells, dims, 1, 0), twin = new ScaledColliderGrid(cells, dims, 1, 0);
      const reach = walkScaledColliders(grid, undefined, maxDrop);
      const ref = referenceWalk(twin, maxDrop);
      expect(reach.highest16).toBe(80);   // the wall's top, up the steps
      const courtyard = grid.key(9, 9, 0);
      expect(reach.visited.has(courtyard)).toBe(new Set(ref.order).has(courtyard));
      expect(reach.visited.has(courtyard)).toBe(maxDrop === Infinity);
      expect([reach.surfaces, reach.columns, reach.highest16, reach.visited.size]).toEqual([ref.surfaces, ref.columns, ref.highest16, ref.order.length]);
      expect([...reach.visited]).toEqual(ref.order);
    }
  });
});
