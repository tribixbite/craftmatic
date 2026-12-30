/**
 * The collider grid AT ANOTHER SIZE: what the Brick Wand's re-lay produces
 * from the shipped run-length grid, whether a player can walk it, and the
 * invisible steps ("treads") that restore a climb the scaling broke.
 *
 * Why treads exist. A player stays player-sized at every wand size (figures
 * are capped at 100 %, `figureSizeFactor`), while the model's risers grow
 * with it. A LEGO brick riser is 24 LDU = 0.45 blocks: a step at 100 %, a
 * jump at 200 % (0.9) and, at 300-400 % (1.35-1.8), more than Minecraft's
 * 1.25-block jump - unclimbable. Measured on the coaster (2026-09-21): at 1x
 * the walk reaches platforms 5.56 blocks up via one-block rises; at 200 %
 * those are two-block rises and the highest reachable surface drops to 1.25.
 * The re-lay itself is exact (test/bedrock-collider-scale.test.ts), so this
 * is physics, not a re-lay fault.
 *
 * The decision (user, 2026-09-21): "Invisible geometry that unlocks
 * interactivity and enhances gameplay is almost always desirable. Invisible
 * walls restrict rather than unlock player movement and actions without any
 * reason (sheer bug)." So a tread must UNLOCK movement and may never block
 * it. The rule below is the measurable form of that.
 *
 * THE RULE. A run of treads is planned for exactly one kind of edge:
 *   - `P`: a standing surface the reach walk (from the outside, over
 *     standable surfaces, climbing at most one jump per move - the same walk
 *     `measureSceneAccess` performs) has reached at the chosen size;
 *   - `Q`: a standable surface in a horizontally adjacent column whose rise
 *     from `P` at that size EXCEEDS the jump (the walk cannot make the move),
 *     and which the unassisted walk reaches by NO route (a second step the
 *     first step leads to needs no side hop restored);
 *   - and the same rise in the model's own 100 % grid is AT MOST the jump:
 *     the move a player makes at the scale the set was built for. A rise the
 *     100 % walk could not make is not restored: a sheer wall, a roof, a
 *     decorative ledge higher than a jump stays what it is.
 *     THE FINE WALK (SCALE-06, 2026-10-15). The 1-block grid keeps only a
 *     column's highest top, so a hill built of one-stud rock steps (21063
 *     Neuschwanstein) reads as a cliff over the jump in the 100 % grid while
 *     a minifig-scale player climbs it one stud at a time. When the export's
 *     own fine reach walk (`measureSceneAccess`, 5 x 4 LDU cells, at the
 *     pack's 100 %) reached the target column's top within half a block
 *     (`FINE_REACH_TOLERANCE16`), the rise is admitted too (`FineReachColumns`,
 *     `fineReachColumns`). A rise nothing at 100 % climbs, at the grid's
 *     resolution or the fine walk's, is still refused.
 * The run is laid back from `Q`'s boundary over floor the walk has reached -
 * `P`'s own level, then no higher: a stair's lower step, a landing, the
 * ground before a plinth - so a tread always stands on a surface the player
 * already reaches and is solid down to it (never floating, never bridging a
 * gap). Hops are half a block (`GENTLE_HOP16`, a slab's height, walked up
 * without a jump in every edition) when the floor allows that many treads,
 * else the fewest treads whose hops stay within the jump. A tread keeps the
 * player's full standing headroom above it, so a doorway it sits in stays
 * passable, and a jump-height hop keeps the jump's arc clear.
 *
 * NEVER BLOCK. After planning, the walk is run again from scratch and
 * compared with the walk before any tread: every surface reachable before
 * must still be reachable, the only exception being a floor block that now
 * carries a tread (reachable at the tread's height instead); every tread and
 * every `Q` must be reachable. A plan that would cut a surface off is
 * reverted (`verified: false` on the edge, counted under `unrestored.verify`),
 * so the emitted set of reachable surfaces is a strict superset of the
 * unassisted one whenever any tread is emitted.
 *
 * THE LATE PASS (2026-10-07, `latePass`). After the main plan and the
 * doorway pass the laying walk runs again, judging "reached" by a walk that
 * never drops more than 3 blocks (`SAFE_DROP16`), keying refused edges
 * exactly (source to target surface), targeting a tread-holding column at
 * another level, and laying a run from the GROUND onto the model wherever the
 * 100 % grid walks it (`edgeSweep`), all verified never to block. It only adds
 * to the main plan: 10261's lift hill and its west rim at 200 % (Pixel round
 * 2026-10-07j) were left as walls by the main rule because the grid walk
 * reached them by a 10-block drop off the track or round a corner.
 *
 * THE LANE PASS (2026-10-07, `lanePass`, only with a `lane` check). A child
 * on touch climbs with AUTO-JUMP alone (at most 1.2, sim/physics/body.ts) and
 * walks straight; every rise over that between two columns of a straight
 * climb gets a run in auto-jump hops, planned over the clearance FORMS' own
 * per-column tops and kept only when the per-tick walker with auto-jump
 * climbs it and no other straight walk into its columns gets shorter: 10261's
 * lift hill at 200 % (Pixel round 30k stopped at pin + 28.2).
 *
 * AT 100 % nothing changes: no rise can exceed the jump at the chosen size
 * while being within it at 100 %, so the planner emits nothing and the
 * structure tiles are untouched (the pipeline never sees the planner).
 *
 * Frame. Everything here is the runtime's own arithmetic (`placeColliders`
 * in bedrock-placement-pack.ts): the turned cell index (`rotatedCell`), the
 * world columns a cell owns at a size (`cellColumns`, centre-in-span at
 * f >= 1), and the per-row sixteenths a scaled span is cut into. Plans are
 * made per size step AND per quarter turn because at a fractional size the
 * column partition is not symmetric under a turn (at 150 % cells alternate
 * one and two blocks wide, and which cells are wide changes with the turn),
 * so a plan for one turn does not rotate into another's.
 */

import { JUMP_HEIGHT_BLOCKS, STEP_HEIGHT_BLOCKS } from './addon-scale.js';
import { PLAYER_HEIGHT_BLOCKS } from './lego-scale.js';
import { COLLIDER_KIT, type Box16, type ColliderForm } from './collider-form.js';
import { AUTO_JUMP_MAX_RISE, GRAVITY, VERTICAL_DRAG, WALK_SPEED } from '../sim/physics/body.js';

// ─── Collider pairs ───────────────────────────────────────────────────────────

/** Sequential index (1..136) of a `(lo, hi)` sixteenth pair with lo < hi; 0 is air. */
export function colliderPairIndex(lo: number, hi: number): number {
  let n = 1;
  for (let l = 0; l < lo; l++) n += 16 - l;
  return n + (hi - lo - 1);
}

/** Inverse of `colliderPairIndex`. */
export function colliderPairOf(index: number): [number, number] {
  let n = 1;
  for (let l = 0; l < 16; l++) {
    const span = 16 - l;
    if (index < n + span) return [l, l + 1 + (index - n)];
    n += span;
  }
  throw new Error(`collider pair index out of range: ${index}`);
}

// ─── The scaled grid ─────────────────────────────────────────────────────────

/**
 * One solid source cell of the shipped grid: the box [x, x+1] × [y+lo/16,
 * y+hi/16] × [z, z+1] in cells, or - with `v` - a clearance form of it
 * (collider-form.ts: a wall pulled back to its geometry; lo/hi are then the
 * form's states, not necessarily its extent).
 */
export interface SourceCell { x: number; y: number; z: number; lo: number; hi: number; v?: number }
export interface GridDims { width: number; height: number; length: number }
/**
 * A per-size carve (collider-carve.ts, SCALE-06): world block key `x,y,z` (from the pin, at one size and turn)
 * -> the form that block takes instead of the scaled cell's, or null for air. Applied after the scaled cells
 * and before the treads, by the runtime and by every reader of the laid grid. NEVER edited once a grid reads it:
 * grids over the same cells share their column builds by the carve's identity (`gridBuildKey`).
 */
export type SizeCarve = ReadonlyMap<string, ColliderForm | null>;
/** The quarter turns a pack with blocks may take (`placementRuntime`: block packs turn in 90° steps). */
export type QuarterTurn = 0 | 90 | 180 | 270;
export const QUARTER_TURNS: readonly QuarterTurn[] = [0, 90, 180, 270];

/**
 * The world columns one grid cell owns along an axis at scale `f` - the
 * runtime's `cellColumns`, verbatim: at f >= 1 a column belongs to the cell
 * whose scaled span holds its CENTRE (the wall lands on the nearest block
 * instead of dilating outward); below 100 % every column a cell touches.
 */
export function cellColumns(i: number, f: number): [number, number] {
  const a = i * f, b = (i + 1) * f;
  if (f < 1) return [Math.floor(a), Math.max(Math.floor(a), Math.ceil(b) - 1)];
  return [Math.ceil(a - 0.5), Math.max(Math.ceil(a - 0.5), Math.ceil(b - 0.5) - 1)];
}

/**
 * How far a wall can move when the wand re-lays the collider grid at size factor `f`: at f > 1 a world column
 * belongs to the cell whose scaled span holds its CENTRE (`cellColumns`), so a cell boundary at `i·f` lands on
 * the whole block `ceil(i·f - 1/2)`; the largest such shift over the grid, in blocks. 0 at 100 %, 200 %,
 * 300 % and 400 %; half a block at 150 %. Self-contained (no imports): the interactives runtime is handed
 * its source (`interactivesScript`), and the simulator's doorway attribution reads it too.
 */
export function relayRounding(f: number): number {
  if (f <= 1) return 0;
  let worst = 0;
  for (let i = 1; i <= 256; i++) worst = Math.max(worst, Math.abs(Math.ceil(i * f - 0.5) - i * f));
  return Math.round(worst * 1e6) / 1e6;
}

/** The cell index a source cell takes after the wand's quarter turn - the runtime's `cellAt`. */
export function rotatedCell(x: number, z: number, dims: GridDims, r: QuarterTurn): { x: number; z: number } {
  if (r === 90) return { x: dims.length - 1 - z, z: x };
  if (r === 180) return { x: dims.width - 1 - x, z: dims.length - 1 - z };
  if (r === 270) return { x: z, z: dims.width - 1 - x };
  return { x, z };
}

/** The source cell that a turned cell index came from (inverse of `rotatedCell`). */
export function sourceCellOf(i: number, j: number, dims: GridDims, r: QuarterTurn): { x: number; z: number } {
  if (r === 90) return { x: j, z: dims.length - 1 - i };
  if (r === 180) return { x: dims.width - 1 - i, z: dims.length - 1 - j };
  if (r === 270) return { x: dims.width - 1 - j, z: i };
  return { x: i, z: j };
}

/** The footprint in whole blocks at scale `f` after turn `r` - the runtime's `dims`. */
export function scaledDims(dims: GridDims, f: number, r: QuarterTurn): GridDims {
  const w = r % 180 ? dims.length : dims.width, l = r % 180 ? dims.width : dims.length;
  return { width: Math.max(1, Math.ceil(w * f)), height: Math.max(1, Math.ceil(dims.height * f)), length: Math.max(1, Math.ceil(l * f)) };
}

/**
 * Where the export's FINE reach walk (`measureSceneAccess` in bedrock-scene-actors.ts, at the pack's own 100 %)
 * stood, per SOURCE collider column: key `x * dims.length + z` (the unturned grid the pack ships), value the
 * reached floor tops in sixteenths of a source block over the grid's floor - the same unit as a source cell's
 * top `y * 16 + hi` (`ColumnBlock.src16`). Built by `fineReachColumns`.
 */
export type FineReachColumns = ReadonlyMap<number, readonly number[]>;

/**
 * How close (sixteenths of a source block) a fine-walk floor must be to a target column's top for the fine walk
 * to count as having climbed it: half a block. A collider's top is its geometry's rounded OUTWARD to a sixteenth
 * and the fine walk stands on a 4 LDU (0.075-block) cell, so the two readings of one surface differ by a
 * sixteenth or two; half a block keeps a lower step of the same column (a different surface) out.
 */
export const FINE_REACH_TOLERANCE16 = 8;

/**
 * The fine walk's reached floors (`SceneAccessMeasurement.reachedFloorsLdu`: LDraw x, y, z triples, the y the
 * floor's surface) in the collider grid's columns. `toGrid` is the export's OWN LDraw-to-grid map - the one
 * `buildColliderGrid` lays the colliders with (`sceneGridPoint` over the shell's frame) - so a floor lands in the
 * column, and at the height, its part's collider has; nothing is fitted by hand. Floors outside the grid are dropped.
 */
export function fineReachColumns(pointsLdu: ArrayLike<number>, toGrid: (p: [number, number, number]) => readonly number[], dims: GridDims): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (let k = 0; k + 2 < pointsLdu.length; k += 3) {
    const g = toGrid([pointsLdu[k]!, pointsLdu[k + 1]!, pointsLdu[k + 2]!]);
    const x = Math.floor(g[0]!), z = Math.floor(g[2]!), t = Math.round(g[1]! * 16);
    if (x < 0 || z < 0 || x >= dims.width || z >= dims.length || t < 0) continue;
    const key = x * dims.length + z;
    let tops = out.get(key);
    if (!tops) out.set(key, tops = []);
    if (!tops.includes(t)) tops.push(t);
  }
  for (const tops of out.values()) tops.sort((a, b) => a - b);
  return out;
}

/** The player's standing height in sixteenths: the space that must be clear above a surface. */
export const PLAYER_NEED16 = Math.ceil(PLAYER_HEIGHT_BLOCKS * 16);
/** The jump in sixteenths: the most a move between adjacent surfaces may rise. */
export const JUMP16 = Math.round(JUMP_HEIGHT_BLOCKS * 16);
/**
 * The auto-step in sixteenths: a rise up to this is walked; above it the
 * player JUMPS, and a jump needs the arc clear above the column it starts
 * from - the body rises the whole rise while still over that column, so the
 * origin's headroom must be at least the rise plus the player's height
 * (test/bedrock-vertical-scale.test.ts models the same). A one-block ledge
 * under a low ceiling is reachable by neither, however clear the ledge's own
 * headroom is.
 */
export const STEP16 = Math.floor(STEP_HEIGHT_BLOCKS * 16);
/**
 * Auto-jump's tallest rise in sixteenths (19: 1.1875, the last sixteenth within its 1.2,
 * sim/physics/body.ts `AUTO_JUMP_MAX_RISE`): what a child on touch climbs without pressing
 * jump. The lane pass makes every hop of a straight climb at most this.
 */
export const AUTO_JUMP16 = Math.floor(AUTO_JUMP_MAX_RISE * 16 + 1e-9);
/**
 * The preferred tread hop: half a block, a slab's height, which a player
 * walks up without jumping in every edition. The shared `STEP_HEIGHT_BLOCKS`
 * (0.6) is Java's auto-step and is not relied on here.
 */
export const GENTLE_HOP16 = 8;
/** The most treads one run may lay (a 1.25-block rise at 400 % is 80 sixteenths: nine half-block hops). */
export const MAX_TREADS_PER_RUN = 10;
/** Refused edges listed in a plan (the counts are complete; the list is a sample for diagnosis). */
export const MAX_REFUSED_REPORTED = 64;
/**
 * The deepest drop (sixteenths, 3 blocks: Minecraft's fall damage starts past
 * it) the late tread pass counts as a way a child walks. The reach walk takes
 * ANY drop, so a surface it reaches only by jumping off a coaster's track ten
 * blocks down reads as reachable and its riser is never restored: 10261's
 * lift hill at 200 % (x 27 -> 28, 9.38 -> 11.13 on z 4-5) - the Pixel player
 * stopped there on every try (round 2026-10-07j).
 */
const SAFE_DROP16 = 48;
/**
 * The deepest fall (sixteenths, 4 blocks) a surface the treads made reachable may lead a child to without a
 * guard (`guardPass`). The doorway drop guards' own limit (bedrock-interactives.ts `GUARD_DROP16` =
 * `STAIR_MAX_RISE16`, asserted equal in test/reach-guards.test.ts): Minecraft's fall damage is the distance
 * past 3 blocks in half-hearts, so 4 blocks costs at most one half-heart - the fall off a garden wall, no
 * worse than vanilla terrain - while the next block up starts to hurt and 10261's lift top is 43.5 (Pixel 30l).
 */
export const REACH_GUARD_DROP16 = 64;
/**
 * A reach guard's height over the edge it guards (sixteenths, 1.5 blocks): over the 1.25 jump and the
 * 1.2 auto-jump, so the rail cannot be climbed from the surface it guards - the doorway guards' `GUARD_HEIGHT16`.
 */
export const REACH_GUARD_HEIGHT16 = 24;
/** How often a guard column whose top a reached surface still steps onto is raised a block (`guardPass`). */
const GUARD_RAISES = 3;
/**
 * How far (sixteenths) a player WALKING straight off an edge has fallen by the time it is still over the k-th
 * column past the edge, k = 1, 2, 3 (index 0 is the edge itself): the fall Bedrock's gravity makes
 * (`GRAVITY`, `VERTICAL_DRAG`: y' = (y' - 0.08) x 0.98 a tick) in the ticks the stick walk (`WALK_SPEED`,
 * 0.216 blocks a tick) takes to cross k blocks, read at the last tick the body is still over that column
 * (rounded down: the least it has fallen there). 12, 53 and 105 today: 0.77, 3.35 and 6.59 blocks.
 *
 * Why the guard pass needs it (round 30m, COL-01): a walking body does not drop straight into the next column.
 * 10261's lift top at 200 % ends at world x 80 on the z 27 lane; the column past it holds a ledge 3.6 blocks
 * down (a fall within the limit, read column by column) and the one past that nothing for 43 blocks. The Pixel
 * walked off, crossed the ledge's column having fallen only a block, and fell the 43 (`rec/cm30m-top-s-east.mp4`;
 * the offline walker does the same). So a column CATCHES the body only when its top is no further down than
 * the body has fallen by the time it leaves that column; a body not caught by the third column has fallen past
 * `REACH_GUARD_DROP16` already (`walkOffDrop`).
 */
export const WALK_OFF_FALL16: readonly number[] = ((): number[] => {
  const out = [0];
  let y = 0, vy = 0, travel = 0;
  for (let k = 1; k <= 3; k++) {
    // The last tick the body's centre is still within k blocks of the edge: the fall at that tick.
    let fallen = 0;
    while (travel + WALK_SPEED < k) { travel += WALK_SPEED; vy = (vy - GRAVITY) * VERTICAL_DRAG; y += vy; fallen = -y; }
    out.push(Math.floor(fallen * 16));
  }
  return out;
})();

/** One world block of a scaled column, with the 100 % surface it came from. */
export interface ColumnBlock {
  /**
   * The block's row and VERTICAL EXTENT (sixteenths): the whole block for the
   * column logic here (surfaces, headroom, treads), which reads a clearance
   * form as the full block it sits in - conservative, a partial wall counts as
   * a wall. `form` says what the block really is.
   */
  row: number; lo: number; hi: number;
  /** The source cell's top in sixteenths of a SOURCE block (y·16 + hi) whose scaled top set `hi`; a tread carries the floor's. */
  src16: number;
  /** The clearance form laid here (absent: the full-footprint collider over lo..hi). */
  form?: ColliderForm;
}

interface Column {
  /**
   * The column's blocks, ascending by row. While `shared` is set this IS the shared build's frozen list (copied on
   * the first write, `ownBlocks`): a fresh grid over the same cells used to copy every column it read, and the
   * planner builds hundreds of grids, each reading every column of the footprint - most of them empty ground on a
   * small model beside a large one (7140's fuel cart, `TODO(tread-cost-sparse)`).
   */
  blocks: ColumnBlock[];
  /** Standable tops (sixteenths above the pin), ascending; computed on demand. */
  surfaces?: number[];
  /** The shared build this column was copied from, while nothing has written to it (`SharedColumn`). */
  shared?: SharedColumn;
}

/**
 * A column as the source cells lay it at one size, turn and carve, before any tread or guard is written: built once
 * and shared by every grid over the same cells (frozen - a grid copies the block list before it writes). The planner
 * builds a fresh grid after each change it judges (the cross pass's form grids, the guard passes' bases), and each
 * rebuilt every column it read from the cells: 20 % of 10326's export was `surfaces` -> `column` (2026-10-17 profile,
 * `output/scale06-1017/prof10326/`).
 */
interface SharedColumn {
  readonly blocks: readonly ColumnBlock[];
  /** Standable tops of the unwritten column, once some grid has computed them. */
  surfaces?: readonly number[];
}

/** One size / turn / dims / carve's shared column builds, by `colKey`: dense over the footprint and its ring, a `Map` off it. */
interface SharedBuild {
  readonly dense: Array<SharedColumn | undefined>;
  readonly outside: Map<number, SharedColumn>;
  /**
   * The dense keys of every column with a block before anything is written, grouped by ring row (`zz` = z + 1):
   * `rowXs[rowStart[zz] .. rowStart[zz + 1])` are their `xx` = x + 1, ascending. Built once, from the source cells
   * (`occupiedColumns`), for `reachOf`.
   */
  occupied?: { rowStart: Int32Array; rowXs: Int32Array };
  /** Some dense slot was built through a coordinate off the ring (`colKey` aliases there): `reachOf` then walks. */
  aliased?: true;
}
/**
 * Per source-cell list: its cells by 100 % column (read-only once built) and its shared column builds per size / turn
 * / dims / carve (`gridBuildKey`). Both were per grid; the planner builds hundreds of grids a plan.
 */
const sharedColumns = new WeakMap<readonly SourceCell[], { byColumn: Map<number, Map<number, SourceCell[]>>; builds: Map<string, SharedBuild> }>();
/** An identity per carve object, for the build key (a carve is never edited after it is planned). */
const carveIds = new WeakMap<SizeCarve, number>();
let nextCarveId = 1;
function gridBuildKey(dims: GridDims, f: number, r: QuarterTurn, carve: SizeCarve | undefined): string {
  let id = 0;
  if (carve) { id = carveIds.get(carve) ?? 0; if (!id) carveIds.set(carve, id = nextCarveId++); }
  return `${dims.width},${dims.height},${dims.length}|${f}|${r}|${id}`;
}

/**
 * The grid the runtime lays at one size and turn, evaluated column by column
 * from the source cells (a 400 % grid of a large set is tens of millions of
 * blocks; only the columns the walk visits are ever built). `f` >= 1 only:
 * below 100 % several cells share a block and no rise can exceed a jump.
 */
export class ScaledColliderGrid {
  readonly width: number;
  readonly height: number;
  readonly length: number;
  /**
   * The columns read so far, by `colKey`: a dense array over the footprint and its ring (the walk reads a column per
   * neighbouring surface, and a `Map` lookup there was 8 % of 76417's export), a `Map` for any key outside it.
   */
  private readonly columns: Array<Column | undefined>;
  private readonly columnsOutside = new Map<number, Column>();
  /** The source cells by 100 % column (`x · length + z`), shared by every grid over the same cells. */
  private readonly cellsByColumn: Map<number, SourceCell[]>;
  /** The column builds this grid shares with every other grid over the same cells, size, turn and carve. */
  private readonly shared: SharedBuild;
  /** Surface key stride: tops run 0..16·height (`key`). */
  readonly keyT: number;
  /**
   * Per dense `colKey`, what `surfaces` last returned there in one number: 0 not read since built or written, top + 1
   * for a column with exactly one standable top, -1 for none or several. The walk reads it (`singleTop`) instead of
   * the column's object: on a wide footprint of empty ground (7140's fuel cart at 400 %, ~22,600 columns) those
   * objects lie scattered over the heap, and reading them in the walk's breadth-first order cost more than the walk.
   */
  private readonly topCode: Int32Array;
  /** The dense keys of every column written since the grid was built (`write`, `erase`), for `reachOf`. */
  private readonly writtenKeys = new Set<number>();

  /** `carve`: the size's carve (`SizeCarve`), applied to every column as it is built. */
  constructor(readonly cells: readonly SourceCell[], readonly dims: GridDims, readonly f: number, readonly r: QuarterTurn, readonly carve?: SizeCarve) {
    if (f < 1) throw new Error(`ScaledColliderGrid needs a size factor of at least 1 (got ${f})`);
    const d = scaledDims(dims, f, r);
    this.width = d.width; this.height = d.height; this.length = d.length;
    this.keyT = 16 * this.height + 1;
    this.columns = new Array<Column | undefined>((this.width + 2) * (this.length + 2));
    this.topCode = new Int32Array(this.columns.length);
    let perCells = sharedColumns.get(cells);
    if (!perCells) sharedColumns.set(cells, perCells = { byColumn: new Map(), builds: new Map() });
    // Keyed `x · dims.length + z` as `buildColumn` reads it, so one list per `dims.length` the cells are read with.
    let byColumn = perCells.byColumn.get(dims.length);
    if (!byColumn) {
      perCells.byColumn.set(dims.length, byColumn = new Map());
      for (const c of cells) {
        const k = c.x * dims.length + c.z;
        let list = byColumn.get(k);
        if (!list) byColumn.set(k, list = []);
        list.push(c);
      }
    }
    const buildKey = gridBuildKey(dims, f, r, carve);
    let shared = perCells.builds.get(buildKey);
    if (!shared) perCells.builds.set(buildKey, shared = { dense: new Array<SharedColumn | undefined>(this.columns.length), outside: new Map() });
    this.shared = shared;
    this.cellsByColumn = byColumn;
  }

  /** Inside the laid footprint (the pad ring around it is the player's own ground). */
  inside(x: number, z: number): boolean { return x >= 0 && z >= 0 && x < this.width && z < this.length; }
  /** Inside the footprint or on the one-block ring around it, where the walk starts. */
  inRing(x: number, z: number): boolean { return x >= -1 && z >= -1 && x <= this.width && z <= this.length; }

  private colKey(x: number, z: number): number { return (x + 1) * (this.length + 2) + (z + 1); }
  /** A surface's identity: its column and its top. */
  key(x: number, z: number, t: number): number { return this.colKey(x, z) * this.keyT + t; }
  /** How many keys `key` can give: every column of the footprint and its ring, every top. */
  get keySpace(): number { return (this.width + 2) * (this.length + 2) * this.keyT; }
  /** Column index and top from a surface key. */
  unkey(key: number): { x: number; z: number; t: number } {
    const t = key % this.keyT, col = (key - t) / this.keyT;
    const zz = col % (this.length + 2), xx = (col - zz) / (this.length + 2);
    return { x: xx - 1, z: zz - 1, t };
  }

  /** The blocks of a world column, laid exactly as `placeColliders` lays them. */
  column(x: number, z: number): Column {
    const k = this.colKey(x, z);
    // `colKey` aliases off the ring exactly as it always has (the dense slots and the Map take the same keys).
    const dense = k >= 0 && k < this.columns.length;
    let col = dense ? this.columns[k] : this.columnsOutside.get(k);
    if (col) return col;
    // A dense slot read through a coordinate off the ring holds that coordinate's column for its ring one too.
    if (dense && !this.inRing(x, z)) this.shared.aliased = true;
    const built = dense ? this.shared.dense[k] : this.shared.outside.get(k);
    if (built) {
      col = { blocks: built.blocks as ColumnBlock[], shared: built, ...(built.surfaces ? { surfaces: built.surfaces as number[] } : {}) };
      if (dense) this.columns[k] = col; else this.columnsOutside.set(k, col);
      return col;
    }
    col = this.buildColumn(x, z);
    if (dense) this.columns[k] = col; else this.columnsOutside.set(k, col);
    const fresh: SharedColumn = { blocks: Object.freeze(col.blocks.map(b => Object.freeze(b))) };
    if (dense) this.shared.dense[k] = fresh; else this.shared.outside.set(k, fresh);
    col.blocks = fresh.blocks as ColumnBlock[];
    col.shared = fresh;
    return col;
  }

  /** A column as the source cells lay it, `placeColliders`'s way (no tread, guard or other write). */
  private buildColumn(x: number, z: number): Column {
    const col: Column = { blocks: [] };
    if (!this.inside(x, z)) return col;
    // The turned cell whose scaled span holds this column's centre (f >= 1).
    const i = Math.floor((x + 0.5) / this.f), j = Math.floor((z + 0.5) / this.f);
    const rotW = this.r % 180 ? this.dims.length : this.dims.width, rotL = this.r % 180 ? this.dims.width : this.dims.length;
    if (i >= rotW || j >= rotL) return col;
    const s = sourceCellOf(i, j, this.dims, this.r);
    const rows = new Map<number, ColumnBlock>();
    const pieces = new Map<number, Box16[]>();
    const cellsHere = this.cellsByColumn.get(s.x * this.dims.length + s.z) ?? [];
    const anyForm = cellsHere.some(c => c.v);
    for (const c of cellsHere) {
      if (!c.v) {
        // A full cell: the re-lay's row arithmetic directly (what `cellPieces` computes for it, without the allocation).
        const wy0 = (c.y + c.lo / 16) * this.f, wy1 = (c.y + c.hi / 16) * this.f;
        const src16 = c.y * 16 + c.hi;
        for (let wy = Math.floor(wy0); wy < Math.ceil(wy1); wy++) {
          const l = Math.max(0, Math.min(15, Math.floor((wy0 - wy) * 16)));
          const h = Math.max(l + 1, Math.min(16, Math.ceil((wy1 - wy) * 16)));
          if (anyForm) {
            const list = pieces.get(wy), b: Box16 = [0, 16, l, h, 0, 16];
            if (list) list.push(b); else pieces.set(wy, [b]);
          }
          const prev = rows.get(wy);
          if (!prev) rows.set(wy, { row: wy, lo: l, hi: h, src16 });
          else { prev.lo = Math.min(prev.lo, l); if (h > prev.hi || (h === prev.hi && src16 > prev.src16)) { prev.hi = h; prev.src16 = src16; } }
        }
        continue;
      }
      const boxes = COLLIDER_KIT.formBoxes(c.v, c.lo, c.hi);
      const top = Math.max(...boxes.map(b => b[3]));
      const src16 = c.y * 16 + top;
      // The re-lay's own pieces (collider-form.ts `cellPieces`), this column's only.
      COLLIDER_KIT.cellPieces(c.x, c.y, c.z, c.v ?? 0, c.lo, c.hi, this.dims, this.f, this.r, (wx, wy, wz, b) => {
        if (wx !== x || wz !== z) return;
        const l = b[2], h = b[3];
        const list = pieces.get(wy);
        if (list) list.push(b); else pieces.set(wy, [b]);
        const prev = rows.get(wy);
        // A block two cells share keeps min lo / max hi (the runtime's merge); the top's provenance follows the higher hi.
        if (!prev) rows.set(wy, { row: wy, lo: l, hi: h, src16 });
        else { prev.lo = Math.min(prev.lo, l); if (h > prev.hi || (h === prev.hi && src16 > prev.src16)) { prev.hi = h; prev.src16 = src16; } }
      });
    }
    for (const [wy, list] of pieces) {
      // Only a row a clearance form reached can be anything but full.
      if (list.every(b => b[0] === 0 && b[1] === 16 && b[4] === 0 && b[5] === 16)) continue;
      const form = COLLIDER_KIT.cover(list);
      if (form && form.v !== 0) rows.get(wy)!.form = form;
    }
    if (this.carve?.size) {
      for (const [wy, b] of [...rows]) {
        const key = `${x},${wy},${z}`;
        if (!this.carve.has(key)) continue;
        const form = this.carve.get(key);
        if (!form) { rows.delete(wy); continue; }
        const boxes = COLLIDER_KIT.formBoxes(form.v, form.lo, form.hi);
        const lo = Math.min(...boxes.map(q => q[2])), hi = Math.max(...boxes.map(q => q[3]));
        // The source top follows the block's own top down (sixteenths of a SOURCE block: a world sixteenth / f).
        b.src16 += (hi - b.hi) / this.f;
        b.lo = lo; b.hi = hi;
        if (form.v !== 0) b.form = form; else delete b.form;
      }
    }
    col.blocks = [...rows.values()].sort((p, q) => p.row - q.row);
    return col;
  }

  /** The block in `row` of a column, if solid. */
  blockAt(x: number, z: number, row: number): ColumnBlock | undefined {
    return this.column(x, z).blocks.find(b => b.row === row);
  }

  /** The solid block whose top is exactly `t` (sixteenths), if any; `t` = 0 is the ground, not a block. */
  blockWithTop(x: number, z: number, t: number): ColumnBlock | undefined {
    if (t <= 0) return undefined;
    const row = (t - 1) >> 4;
    const b = this.blockAt(x, z, row);
    return b && row * 16 + b.hi === t ? b : undefined;
  }

  /** True when no solid in the column overlaps the open span (a, b] of sixteenths. */
  clear(x: number, z: number, a: number, b: number): boolean {
    for (const bl of this.column(x, z).blocks) {
      const lo16 = bl.row * 16 + bl.lo, hi16 = bl.row * 16 + bl.hi;
      if (lo16 < b && hi16 > a) return false;
    }
    return true;
  }

  /**
   * The standable tops of a column, ascending: the ground (t = 0, the
   * player's own world under the pin and around it) and every solid's top,
   * each with the player's full height clear above it.
   */
  surfaces(x: number, z: number): number[] {
    const tops = this.readSurfaces(x, z);
    const k = this.colKey(x, z);
    if (k >= 0 && k < this.topCode.length) this.topCode[k] = tops.length === 1 ? tops[0]! + 1 : -1;
    return tops;
  }

  /** The column's only standable top (`surfaces`), or -1 when it has none or several: one typed read once known. */
  singleTop(x: number, z: number): number {
    const k = this.colKey(x, z);
    if (k >= 0 && k < this.topCode.length) { const c = this.topCode[k]!; if (c !== 0) return c > 0 ? c - 1 : -1; }
    const tops = this.surfaces(x, z);
    return tops.length === 1 ? tops[0]! : -1;
  }

  /** `surfaces` itself. */
  private readSurfaces(x: number, z: number): number[] {
    // The walk's hot path: a column read before, or one any grid over the same build has read, with no Column
    // object made for it (a fresh grid used to make one per column of the footprint).
    const k = this.colKey(x, z);
    if (k >= 0 && k < this.columns.length) {
      const read = this.columns[k];
      if (read) { if (read.surfaces) return read.surfaces; }
      else { const built = this.shared.dense[k]; if (built?.surfaces) return built.surfaces as number[]; }
    }
    const col = this.column(x, z);
    if (col.surfaces) return col.surfaces;
    const out: number[] = [];
    if (this.clear(x, z, 0, PLAYER_NEED16)) out.push(0);
    for (const b of col.blocks) {
      const t = b.row * 16 + b.hi;
      if (this.clear(x, z, t, t + PLAYER_NEED16)) out.push(t);
    }
    col.surfaces = out;
    // An unwritten column's tops are the same in every grid that shares its build.
    if (col.shared) col.shared.surfaces = Object.freeze(out);
    return out;
  }

  /**
   * Whether a player standing at `t` in a column can rise to `t2` in an
   * adjacent one: a step is walked; a jump needs the arc clear above the
   * origin; more than a jump is never made. Drops are always allowed.
   */
  canRise(x: number, z: number, t: number, t2: number): boolean {
    const rise = t2 - t;
    if (rise <= STEP16) return true;
    if (rise > JUMP16) return false;
    return this.clear(x, z, t, t2 + PLAYER_NEED16);
  }

  /**
   * A move from a surface to one in the ADJACENT column, which is what a walk
   * actually does. `canRise` only judges the origin column, so on its own it
   * let a walk DROP into a neighbour without asking whether the neighbour is
   * passable between the two heights — stepping through that column's own
   * floor into the underpass beneath it. A simulated player walking the same
   * blocks cannot make that move, and neither can one in game: every
   * disagreement between the two models on 10303 and 10261 was this
   * (`addon-walk.ts`, 2026-09-22).
   */
  canMove(x: number, z: number, t: number, nx: number, nz: number, t2: number): boolean {
    if (!this.canRise(x, z, t, t2)) return false;
    // Entering the neighbour at the origin's height and falling to t2: that
    // span of the neighbour column has to be free for the player's body.
    return t2 >= t || this.clear(nx, nz, t2, t + PLAYER_NEED16);
  }

  /** Replace (or add) a block of a column; the column's surfaces are recomputed on the next read. */
  write(x: number, z: number, block: ColumnBlock): void {
    const col = this.ownBlocks(x, z);
    this.forgetTops(x, z);
    const at = col.blocks.findIndex(b => b.row === block.row);
    if (at >= 0) col.blocks[at] = block; else { col.blocks.push(block); col.blocks.sort((p, q) => p.row - q.row); }
    col.surfaces = undefined;
    col.shared = undefined;
  }

  /** Remove a block from a column (undoing a tread's fill row). */
  erase(x: number, z: number, row: number): void {
    const col = this.ownBlocks(x, z);
    this.forgetTops(x, z);
    col.blocks = col.blocks.filter(b => b.row !== row);
    col.surfaces = undefined;
    col.shared = undefined;
  }

  /** A written column's tops are read again (`topCode`). */
  private forgetTops(x: number, z: number): void {
    const k = this.colKey(x, z);
    if (k >= 0 && k < this.topCode.length) this.topCode[k] = 0;
  }

  /**
   * A column about to be written: a fresh copy of its block list (`Column.blocks`), so a list once handed out - the
   * shared build's frozen one, or one `snapshotWrites` kept - is never edited.
   */
  private ownBlocks(x: number, z: number): Column {
    const col = this.column(x, z);
    col.blocks = col.blocks.slice();
    const k = this.colKey(x, z);
    if (k >= 0 && k < this.columns.length) this.writtenKeys.add(k);
    return col;
  }

  /**
   * The dense keys of the ring and footprint whose column has a block now, as rows: `rows(zz)` gives the `xx`
   * (x + 1) of row `zz` (z + 1), ascending. Undefined when a slot was read off the ring (`SharedBuild.aliased`), where
   * a column's key is not its ring coordinate's alone. `reachOf`'s columns that are not plain ground.
   */
  occupiedRows(): ((zz: number) => ArrayLike<number>) | undefined {
    const occupied = this.occupiedColumns();
    if (this.shared.aliased) return undefined;
    const stride = this.length + 2;
    const built = (zz: number): Int32Array => occupied.rowXs.subarray(occupied.rowStart[zz]!, occupied.rowStart[zz + 1]!);
    if (!this.writtenKeys.size) return built;
    // Rows a write touched: the built row less its written columns, plus the written columns that have a block now.
    const written = new Map<number, number[]>();
    for (const k of this.writtenKeys) {
      const zz = k % stride;
      let xs = written.get(zz);
      if (!xs) written.set(zz, xs = []);
      xs.push((k - zz) / stride);
    }
    const touched = new Map<number, number[]>();
    for (const [zz, wx] of written) {
      const mine = new Set(wx);
      const xs = [...built(zz)].filter(xx => !mine.has(xx));
      for (const xx of wx) if (this.columns[xx * stride + zz]!.blocks.length) xs.push(xx);
      touched.set(zz, xs.sort((a, b) => a - b));
    }
    return zz => touched.get(zz) ?? built(zz);
  }

  /**
   * The columns with a block before any write (`SharedBuild.occupied`): only a world column whose centre lies in a
   * source column that holds a cell can (`buildColumn`; a carve only edits blocks it finds), so those are built and
   * the ones with a block kept - work in the model's own columns, not the footprint's.
   */
  private occupiedColumns(): { rowStart: Int32Array; rowXs: Int32Array } {
    if (this.shared.occupied) return this.shared.occupied;
    const W = this.width, L = this.length, stride = L + 2, f = this.f, r = this.r, dims = this.dims;
    const rotW = r % 180 ? dims.length : dims.width, rotL = r % 180 ? dims.width : dims.length;
    const keys = new Set<number>();
    for (const sk of this.cellsByColumn.keys()) {
      const sz = sk % dims.length, sx = (sk - sz) / dims.length;
      const turned = rotatedCell(sx, sz, dims, r);
      const [x0, x1] = cellColumns(turned.x, f), [z0, z1] = cellColumns(turned.z, f);
      // One column wider each way than the span, and every column checked forwards as `buildColumn` maps it.
      for (let x = Math.max(0, x0 - 1); x <= Math.min(W - 1, x1 + 1); x++) {
        const i = Math.floor((x + 0.5) / f);
        if (i >= rotW) continue;
        for (let z = Math.max(0, z0 - 1); z <= Math.min(L - 1, z1 + 1); z++) {
          const j = Math.floor((z + 0.5) / f);
          if (j >= rotL) continue;
          const s = sourceCellOf(i, j, dims, r);
          if (s.x !== sx || s.z !== sz) continue;
          const k = this.colKey(x, z);
          if (keys.has(k)) continue;
          keys.add(k);
        }
      }
    }
    // Built through each column's own (ring) coordinate, as the walk reads it; the build is shared with every grid.
    const byRow: number[][] = Array.from({ length: stride }, () => []);
    for (const k of keys) {
      const zz = k % stride, xx = (k - zz) / stride;
      if (this.unwrittenBlocks(xx - 1, zz - 1).length) byRow[zz]!.push(xx);
    }
    const rowStart = new Int32Array(stride + 1);
    for (let zz = 0; zz < stride; zz++) { byRow[zz]!.sort((a, b) => a - b); rowStart[zz + 1] = rowStart[zz]! + byRow[zz]!.length; }
    const rowXs = new Int32Array(rowStart[stride]!);
    for (let zz = 0; zz < stride; zz++) rowXs.set(byRow[zz]!, rowStart[zz]!);
    return this.shared.occupied = { rowStart, rowXs };
  }

  /** A column's blocks as the source cells lay them, shared with every grid over the same build (`column`'s build). */
  private unwrittenBlocks(x: number, z: number): readonly ColumnBlock[] {
    const k = this.colKey(x, z);
    const built = this.shared.dense[k];
    if (built) return built.blocks;
    const col = this.buildColumn(x, z);
    const fresh: SharedColumn = { blocks: Object.freeze(col.blocks.map(b => Object.freeze(b))) };
    this.shared.dense[k] = fresh;
    return fresh.blocks;
  }

  /** The block lists of every column written since the grid was built, by dense key: what `replayed` lays again. */
  snapshotWrites(): ReadonlyMap<number, readonly ColumnBlock[]> {
    const out = new Map<number, readonly ColumnBlock[]>();
    for (const k of this.writtenKeys) out.set(k, this.columns[k]!.blocks);
    return out;
  }

  /** A grid of this one's class over the same build with `writes` (`snapshotWrites`) laid: this grid as it was then. */
  replayed(writes: ReadonlyMap<number, readonly ColumnBlock[]>): ScaledColliderGrid {
    const Kind = this.constructor as new (cells: readonly SourceCell[], dims: GridDims, f: number, r: QuarterTurn, carve?: SizeCarve) => ScaledColliderGrid;
    const g = new Kind(this.cells, this.dims, this.f, this.r, this.carve);
    for (const [k, blocks] of writes) { g.columns[k] = { blocks: blocks as ColumnBlock[] }; g.writtenKeys.add(k); }
    return g;
  }

  /** Every laid block, for comparison with the runtime's output (tests). Keyed `x,y,z` from the pin, value `[lo, hi]`. */
  allBlocks(): Map<string, [number, number]> {
    const out = new Map<string, [number, number]>();
    for (let x = 0; x < this.width; x++) for (let z = 0; z < this.length; z++) for (const b of this.column(x, z).blocks) out.set(`${x},${b.row},${z}`, [b.lo, b.hi]);
    return out;
  }
}

/**
 * The scaled grid with the jump of AUTO-JUMP (`AUTO_JUMP16`, 1.2) instead of the jump button's (1.25): what a
 * player who only walks climbs - adb's one finger and a child on touch. The cross pass judges what a run's
 * removal loses with it (`crossPass`).
 */
class AutoJumpGrid extends ScaledColliderGrid {
  override canRise(x: number, z: number, t: number, t2: number): boolean {
    return t2 - t <= AUTO_JUMP16 && super.canRise(x, z, t, t2);
  }
}

// ─── The reach walk ──────────────────────────────────────────────────────────

/** A read-only set of surface keys: what a walk reached (`SurfaceKeys`, or a plain `Set`). */
export interface SurfaceSet extends Iterable<number> {
  has(key: number): boolean;
  readonly size: number;
}

/** The most keys a walk marks in a bitmap (32 MB); a larger grid's walk keeps a `Set`. */
const SURFACE_BITMAP_MAX_KEYS = 2 ** 28;

/**
 * The surfaces one walk reached (`ReachResult.visited`). A walk's hot path is the membership test, one per
 * neighbouring surface: as a `Set<number>` it was 13 % of 76417's whole export (the 2026-10-17 profile,
 * `output/figsweep-1017/prof/`), the walk itself about 60 %. Membership is one bit per key of the grid's key space
 * (`ScaledColliderGrid.keySpace`); iteration runs over the keys in the order they were added - the order the `Set`
 * iterated in - so every caller sees exactly what it saw before.
 */
export class SurfaceKeys implements SurfaceSet {
  private readonly bits: Uint32Array;
  private readonly order: number[] = [];
  constructor(keySpace: number) {
    if (!(keySpace >= 0 && keySpace <= SURFACE_BITMAP_MAX_KEYS)) throw new Error(`SurfaceKeys: key space ${keySpace} out of range`);
    this.bits = new Uint32Array(Math.ceil(keySpace / 32));
  }
  has(key: number): boolean {
    const word = this.bits[key >>> 5];
    return word !== undefined && key >= 0 && (word & (1 << (key & 31))) !== 0;
  }
  /** Mark `key` reached; false when it already was. */
  add(key: number): boolean {
    if (this.has(key)) return false;
    this.bits[key >>> 5]! |= 1 << (key & 31);
    this.order.push(key);
    return true;
  }
  get size(): number { return this.order.length; }
  [Symbol.iterator](): Iterator<number> { return this.order[Symbol.iterator](); }
}

export interface ReachResult {
  /** Surface keys (`grid.key`) reached, including the ring's ground, in the order the walk reached them. */
  visited: SurfaceSet;
  /** Reached surfaces inside the footprint. */
  surfaces: number;
  /** Columns inside the footprint with at least one reached surface. */
  columns: number;
  /** The highest reached top inside the footprint, sixteenths above the pin. */
  highest16: number;
}

/** A surface the walk stands on: a column and its top in sixteenths above the pin. */
export interface Surface { x: number; z: number; t: number }

/** The walk's four neighbours, as offsets (no array per step: the walk takes millions). */
const WALK_DX = [1, -1, 0, 0] as const, WALK_DZ = [0, 0, 1, -1] as const;

/**
 * The breadth-first walk over standable surfaces from the ring of ground
 * around the footprint, moving to a neighbouring column's surface at most one
 * jump up (any drop) - the block-grid form of `measureSceneAccess`'s walk.
 * `onBlocked` sees every neighbour surface the walk could NOT climb to, in
 * walk order, with the walk's own visited set; when it returns true it has
 * made that surface reachable (laying treads) and pushed what it laid.
 */
export function walkScaledColliders(
  grid: ScaledColliderGrid,
  onBlocked?: (from: Surface, to: Surface, push: (s: Surface) => void, visited: SurfaceSet) => boolean,
  maxDrop16 = Infinity,
): ReachResult {
  // Unwatched, only WHAT is reached matters until someone iterates it: `reachOf` finds that without walking the
  // plain ground surface by surface, and walks in order only when the order is asked for.
  if (!onBlocked) { const reach = reachOf(grid, maxDrop16); if (reach) return reach; }
  return walkInOrder(grid, onBlocked, maxDrop16);
}

/** `walkScaledColliders` surface by surface, in its order. */
function walkInOrder(
  grid: ScaledColliderGrid,
  onBlocked: ((from: Surface, to: Surface, push: (s: Surface) => void, visited: SurfaceSet) => boolean) | undefined,
  maxDrop16: number,
): ReachResult {
  // The walk is breadth-first over EVERY standable surface, and on a small model beside a large one (7140's fuel
  // cart in the X-wing's footprint, `TODO(tread-cost-sparse)`) nearly all of them are the ground of empty columns:
  // ~22,600 of 22,700 at 400 %, walked ~700 times a plan. Its order is load-bearing (`visited` iterates in it, and
  // `onBlocked` lays treads in it), so it is kept exactly; what is cut is the cost per surface - a move between two
  // surfaces at the same height needs no `canMove` (a level move is always walked: no rise, no drop), and the counts
  // below read each key arithmetically instead of through `unkey` and a `Set`.
  const space = grid.keySpace;
  const visited: SurfaceKeys | Set<number> = space <= SURFACE_BITMAP_MAX_KEYS ? new SurfaceKeys(space) : new Set<number>();
  const queue: Surface[] = [];
  const push = (s: Surface): void => {
    const k = grid.key(s.x, s.z, s.t);
    if (visited.has(k)) return;
    visited.add(k);
    queue.push(s);
  };
  const W = grid.width, L = grid.length;
  // The ring, in the order the walk has always seeded it (x outer, z inner): whole columns x = -1 and x = W, and
  // z = -1 / z = L between them.
  for (let x = -1; x <= W; x++) {
    if (x === -1 || x === W) { for (let z = -1; z <= L; z++) for (const t of grid.surfaces(x, z)) push({ x, z, t }); continue; }
    for (const t of grid.surfaces(x, -1)) push({ x, z: -1, t });
    for (const t of grid.surfaces(x, L)) push({ x, z: L, t });
  }
  if (!onBlocked) walkQueue(grid, visited, queue, maxDrop16);
  else for (let h = 0; h < queue.length; h++) {
    const s = queue[h]!;
    // +x, -x, +z, -z, the order the walk has always taken (and so the order `visited` iterates in).
    for (let d = 0; d < 4; d++) {
      const nx = s.x + WALK_DX[d]!, nz = s.z + WALK_DZ[d]!;
      if (nx < -1 || nz < -1 || nx > W || nz > L) continue;   // `grid.inRing`
      // Read once: `onBlocked` may lay a tread here, which replaces the column's list (never edits it) - the loop
      // goes on over the tops it started with, as the `for...of` it replaces did.
      const tops = grid.surfaces(nx, nz);
      for (let i = 0; i < tops.length; i++) {
        const t = tops[i]!;
        if (visited.has(grid.key(nx, nz, t))) continue;
        // A bounded walk (`maxDrop16`) never steps down further than that: neither moves nor offers the edge.
        if (s.t - t > maxDrop16) continue;
        if (t === s.t || grid.canMove(s.x, s.z, s.t, nx, nz, t)) { push({ x: nx, z: nz, t }); continue; }
        if (onBlocked && onBlocked(s, { x: nx, z: nz, t }, push, visited)) push({ x: nx, z: nz, t });
      }
    }
  }
  // The counts, from the keys (`grid.key`: column (x + 1)·(L + 2) + (z + 1), times `keyT`, plus the top).
  let surfaces = 0, highest16 = 0, columns = 0;
  const keyT = grid.keyT, stride = L + 2;
  const seen = new Uint8Array((W + 2) * stride);
  for (const k of visited) {
    // Integer arithmetic (keys are below 2^28): `%` on the doubles a `/` gives was most of this loop.
    const col = Math.floor(k / keyT), t = k - col * keyT;
    const xx = Math.floor(col / stride), zz = col - xx * stride;
    if (xx < 1 || zz < 1 || xx > W || zz > L) continue;   // `grid.inside`
    surfaces++;
    if (!seen[col]) { seen[col] = 1; columns++; }
    if (t > highest16) highest16 = t;
  }
  return { visited, surfaces, columns, highest16 };
}

/**
 * The walk's breadth-first loop when no `onBlocked` watches it (all but a plan's laying walks: ~700 of 713 on 7140's
 * 400 % plan): the same visits in the same order as the loop in `walkScaledColliders`, over plain number queues -
 * nothing outside sees a queued surface, so none is made an object.
 */
function walkQueue(grid: ScaledColliderGrid, visited: SurfaceKeys | Set<number>, seeds: readonly Surface[], maxDrop16: number): void {
  const W = grid.width, L = grid.length;
  const qx: number[] = [], qz: number[] = [], qt: number[] = [];
  for (const s of seeds) { qx.push(s.x); qz.push(s.z); qt.push(s.t); }
  for (let h = 0; h < qx.length; h++) {
    const x = qx[h]!, z = qz[h]!, st = qt[h]!;
    for (let d = 0; d < 4; d++) {
      const nx = x + WALK_DX[d]!, nz = z + WALK_DZ[d]!;
      if (nx < -1 || nz < -1 || nx > W || nz > L) continue;   // `grid.inRing`
      // Nearly every column has one top (the ground of an empty one): read as a number, no array.
      const one = grid.singleTop(nx, nz);
      const tops = one >= 0 ? undefined : grid.surfaces(nx, nz);
      const n = tops ? tops.length : 1;
      for (let i = 0; i < n; i++) {
        const t = tops ? tops[i]! : one;
        const k = grid.key(nx, nz, t);
        if (visited.has(k)) continue;
        if (st - t > maxDrop16) continue;
        // A level move is always walked (`canMove`: no rise, no drop).
        if (t !== st && !grid.canMove(x, z, st, nx, nz, t)) continue;
        visited.add(k);
        qx.push(nx); qz.push(nz); qt.push(t);
      }
    }
  }
}

/**
 * The cross pass's GATEWAY count (`crossPass`): in the breadth-first walk from the ring's ground over `g` (no drop
 * bound, no `onBlocked`), the surfaces first reached over one of `own` - a run's tread tops - bar those tops
 * themselves. The walk's own order (seeds x outer, z inner; +x, -x, +z, -z), so which route reaches a surface first
 * is the walk's. Over number queues and a bitmap, for the reason `walkQueue` gives (a `Map` per surface was most of it).
 */
function gatewayCount(g: ScaledColliderGrid, own: ReadonlySet<number>): number {
  const space = g.keySpace, W = g.width, L = g.length;
  const seen: SurfaceKeys | Set<number> = space <= SURFACE_BITMAP_MAX_KEYS ? new SurfaceKeys(space) : new Set<number>();
  /** Each queued surface, and whether the route that reached it first came over one of `own`. */
  const qx: number[] = [], qz: number[] = [], qt: number[] = [], qv: boolean[] = [];
  const seed = (x: number, z: number): void => {
    for (const t of g.surfaces(x, z)) { const k = g.key(x, z, t); if (!seen.has(k)) { seen.add(k); qx.push(x); qz.push(z); qt.push(t); qv.push(false); } }
  };
  for (let x = -1; x <= W; x++) {
    if (x === -1 || x === W) { for (let z = -1; z <= L; z++) seed(x, z); continue; }
    seed(x, -1); seed(x, L);
  }
  let count = 0;
  for (let h = 0; h < qx.length; h++) {
    const x = qx[h]!, z = qz[h]!, st = qt[h]!, through = qv[h]!;
    for (let d = 0; d < 4; d++) {
      const nx = x + WALK_DX[d]!, nz = z + WALK_DZ[d]!;
      if (nx < -1 || nz < -1 || nx > W || nz > L) continue;   // `g.inRing`
      const one = g.singleTop(nx, nz);
      const tops = one >= 0 ? undefined : g.surfaces(nx, nz);
      const n = tops ? tops.length : 1;
      for (let i = 0; i < n; i++) {
        const t = tops ? tops[i]! : one;
        const k = g.key(nx, nz, t);
        // A level move is always walked (`canMove`: no rise, no drop).
        if (seen.has(k) || (t !== st && !g.canMove(x, z, st, nx, nz, t))) continue;
        const mine = own.has(k), v = through || mine;
        seen.add(k);
        if (v && !mine) count++;
        qx.push(nx); qz.push(nz); qt.push(t); qv.push(v);
      }
    }
  }
  return count;
}

/**
 * A walk's reached set from `reachOf`: membership and size exact at once, iteration in the walk's own order - walked
 * then, on the grid as it stood (`replayed`), once.
 */
class ReachedSet implements SurfaceSet {
  private ordered: SurfaceSet | undefined;
  /** `unordered(test)`: whether any reached key passes `test`, visiting keys in no particular order. */
  constructor(readonly size: number, private readonly member: (key: number) => boolean, private readonly inOrder: () => SurfaceSet, readonly unordered: (test: (key: number) => boolean) => boolean) {}
  has(key: number): boolean { return this.member(key); }
  [Symbol.iterator](): Iterator<number> { return (this.ordered ??= this.inOrder())[Symbol.iterator](); }
}

/**
 * Whether any key of a walk's reached set passes `test`: the `for...of` with a `break` it replaces gives the same
 * answer whatever the order, so a `ReachedSet` answers without walking in order (`reachOf`).
 */
export function someReached(set: SurfaceSet, test: (key: number) => boolean): boolean {
  if (set instanceof ReachedSet) return set.unordered(test);
  for (const k of set) if (test(k)) return true;
  return false;
}

/**
 * What an UNWATCHED walk (`walkScaledColliders` without `onBlocked`) reaches, without walking the plain ground surface
 * by surface (`TODO(tread-cost-sparse)`, 2026-12-30). A column with no block is plain ground: its one surface is the
 * ground (t = 0), and a walk always moves between two such columns side by side (a level move, `canMove`). So the
 * ground of those columns is taken a row SEGMENT at a time - a maximal run of plain columns in one ring row - and only
 * the columns with a block (the model's, `occupiedRows`, and what the planner wrote) are walked surface by surface,
 * every move between the two kinds asked of the grid exactly as the walk asks it (`canMove`, `maxDrop16`). The set is
 * the walk's: a reach closure does not depend on the order it is found in. 7140's fuel cart at 400 %: ~22,600 of
 * ~22,700 surfaces are ground, in a few hundred segments.
 *
 * Membership, `size`, `surfaces`, `columns` and `highest16` are computed here; iterating `visited` walks in order
 * then, on a grid replaying the writes as they stood (`snapshotWrites`). Undefined - walk in order now - where the key
 * space takes a `Set` or a slot was read off the ring (`occupiedRows`).
 */
function reachOf(grid: ScaledColliderGrid, maxDrop16: number): ReachResult | undefined {
  const space = grid.keySpace;
  if (space > SURFACE_BITMAP_MAX_KEYS) return undefined;
  const rows = grid.occupiedRows();
  if (!rows) return undefined;
  const W = grid.width, L = grid.length, stride = L + 2, keyT = grid.keyT, ringRows = L + 2, ringCols = W + 2;
  // Ring coordinates as positions: xx = x + 1 in [0, W + 1], zz = z + 1 in [0, L + 1]; a dense key is xx·stride + zz.
  // The BLOCKED columns (any block), each with its tops read once: `slot[key]` = its index + 1, its tops
  // `tops[first[i] .. first[i + 1])`, ascending as `surfaces` gives them, and one reached flag per top.
  const slot = new Int32Array(ringCols * stride);
  const first: number[] = [0], tops: number[] = [];
  const segStart = new Int32Array(ringRows + 1);
  const segA: number[] = [], segB: number[] = [], segRow: number[] = [];
  for (let zz = 0; zz < ringRows; zz++) {
    const xs = rows(zz);
    let from = 0;
    for (let i = 0; i < xs.length; i++) {
      const xx = xs[i]!;
      slot[xx * stride + zz] = first.length;
      for (const t of grid.surfaces(xx - 1, zz - 1)) tops.push(t);
      first.push(tops.length);
      if (xx > from) { segA.push(from); segB.push(xx - 1); segRow.push(zz); }
      from = xx + 1;
    }
    if (from <= W + 1) { segA.push(from); segB.push(W + 1); segRow.push(zz); }
    segStart[zz + 1] = segA.length;
  }
  /** The segment holding plain position (xx, zz). */
  const segOf = (xx: number, zz: number): number => {
    let lo = segStart[zz]!, hi = segStart[zz + 1]! - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (segA[mid]! <= xx) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const segReached = new Uint8Array(segA.length);
  const topReached = new Uint8Array(tops.length);
  /** Reached segments and blocked tops (index into `tops`, with their column) not yet walked from. */
  const segQueue: number[] = [], qTop: number[] = [], qx: number[] = [], qz: number[] = [];
  let reachedTops = 0;
  const reachSeg = (g: number): void => { if (!segReached[g]) { segReached[g] = 1; segQueue.push(g); } };
  const reachTop = (j: number, x: number, z: number): void => { topReached[j] = 1; reachedTops++; qTop.push(j); qx.push(x); qz.push(z); };
  /** From plain ground at (x, z) into the blocked column (nx, nz): each of its tops the walk would step to. */
  const fromGround = (x: number, z: number, nx: number, nz: number): void => {
    const i = slot[(nx + 1) * stride + nz + 1]! - 1;
    for (let j = first[i]!; j < first[i + 1]!; j++) {
      const t = tops[j]!;
      if (topReached[j] || -t > maxDrop16) continue;
      if (t === 0 || grid.canMove(x, z, 0, nx, nz, t)) reachTop(j, nx, nz);
    }
  };
  // The ring's surfaces, every one a start.
  for (let xx = 0; xx <= W + 1; xx++) for (let zz = 0; zz <= L + 1; zz++) {
    if (xx !== 0 && zz !== 0 && xx !== W + 1 && zz !== L + 1) { zz = L; continue; }
    const i = slot[xx * stride + zz]! - 1;
    if (i < 0) { reachSeg(segOf(xx, zz)); continue; }
    for (let j = first[i]!; j < first[i + 1]!; j++) if (!topReached[j]) reachTop(j, xx - 1, zz - 1);
  }
  while (segQueue.length || qTop.length) {
    const g = segQueue.pop();
    if (g !== undefined) {
      const zz = segRow[g]!, a = segA[g]!, b = segB[g]!, z = zz - 1;
      // Along the row: the blocked column at each end (a segment is maximal).
      if (a > 0) fromGround(a - 1, z, a - 2, z);
      if (b < W + 1) fromGround(b - 1, z, b, z);
      // Across: every column of the rows either side over the segment's span.
      for (let side = -1; side <= 1; side += 2) {
        const nzz = zz + side;
        if (nzz < 0 || nzz > L + 1) continue;
        // The row's segments ending at or after `a`, while they start by `b`.
        let lo = segStart[nzz]!, hi = segStart[nzz + 1]!;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (segB[mid]! < a) lo = mid + 1; else hi = mid; }
        for (let h = lo; h < segStart[nzz + 1]! && segA[h]! <= b; h++) reachSeg(h);
        const xs = rows(nzz);
        lo = 0; hi = xs.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (xs[mid]! < a) lo = mid + 1; else hi = mid; }
        for (let i = lo; i < xs.length && xs[i]! <= b; i++) fromGround(xs[i]! - 1, z, xs[i]! - 1, nzz - 1);
      }
      continue;
    }
    const j0 = qTop.pop()!, x = qx.pop()!, z = qz.pop()!, t = tops[j0]!;
    for (let d = 0; d < 4; d++) {
      const nx = x + WALK_DX[d]!, nz = z + WALK_DZ[d]!;
      if (nx < -1 || nz < -1 || nx > W || nz > L) continue;   // `grid.inRing`
      const i = slot[(nx + 1) * stride + nz + 1]! - 1;
      if (i < 0) {
        // Plain ground: its one top, 0.
        if (t > maxDrop16) continue;
        if (t === 0 || grid.canMove(x, z, t, nx, nz, 0)) reachSeg(segOf(nx + 1, nz + 1));
        continue;
      }
      for (let j = first[i]!; j < first[i + 1]!; j++) {
        const t2 = tops[j]!;
        if (topReached[j] || t - t2 > maxDrop16) continue;
        if (t2 === t || grid.canMove(x, z, t, nx, nz, t2)) reachTop(j, nx, nz);
      }
    }
  }
  // The counts: plain columns reached a segment at a time, blocked ones by their tops.
  let surfaces = 0, columns = 0, highest16 = 0, size = reachedTops;
  for (let g = 0; g < segA.length; g++) {
    if (!segReached[g]) continue;
    size += segB[g]! - segA[g]! + 1;
    const zz = segRow[g]!;
    if (zz < 1 || zz > L) continue;
    const inside = Math.min(segB[g]!, W) - Math.max(segA[g]!, 1) + 1;
    if (inside > 0) { surfaces += inside; columns += inside; }
  }
  for (let zz = 1; zz <= L; zz++) {
    const xs = rows(zz);
    for (let n = 0; n < xs.length; n++) {
      const xx = xs[n]!;
      if (xx < 1 || xx > W) continue;   // `grid.inside`
      const i = slot[xx * stride + zz]! - 1;
      let any = false;
      for (let j = first[i]!; j < first[i + 1]!; j++) {
        if (!topReached[j]) continue;
        any = true; surfaces++;
        if (tops[j]! > highest16) highest16 = tops[j]!;
      }
      if (any) columns++;
    }
  }
  // Membership reads only what was read here: the grid may be written after.
  const member = (k: number): boolean => {
    if (!(k >= 0 && k < space)) return false;
    const col = Math.floor(k / keyT), t = k - col * keyT;
    const i = slot[col]! - 1;
    if (i >= 0) {
      for (let j = first[i]!; j < first[i + 1]!; j++) if (tops[j] === t) return topReached[j] === 1;
      return false;
    }
    if (t !== 0) return false;   // plain ground has one top, 0
    const xx = Math.floor(col / stride);
    return segReached[segOf(xx, col - xx * stride)] === 1;
  };
  /** Every reached key in no particular order: segment by segment, then the blocked columns' tops. */
  const unordered = (test: (key: number) => boolean): boolean => {
    for (let g = 0; g < segA.length; g++) {
      if (!segReached[g]) continue;
      const zz = segRow[g]!;
      for (let xx = segA[g]!; xx <= segB[g]!; xx++) if (test((xx * stride + zz) * keyT)) return true;
    }
    for (let zz = 0; zz < ringRows; zz++) {
      const xs = rows(zz);
      for (let n = 0; n < xs.length; n++) {
        const col = xs[n]! * stride + zz, i = slot[col]! - 1;
        for (let j = first[i]!; j < first[i + 1]!; j++) if (topReached[j] && test(col * keyT + tops[j]!)) return true;
      }
    }
    return false;
  };
  const writes = grid.snapshotWrites();
  const visited = new ReachedSet(size, member, () => walkInOrder(grid.replayed(writes), undefined, maxDrop16).visited, unordered);
  return { visited, surfaces, columns, highest16 };
}

// ─── Treads ──────────────────────────────────────────────────────────────────

/** A tread block as it ships: the FINAL collider pair of a world block the run changes. */
export interface TreadBlock { x: number; y: number; z: number; lo: number; hi: number }

/** Why a blocked rise the rule would restore could not be. */
export type UnrestoredReason = 'no-run' | 'headroom' | 'verify';

export interface TreadRun {
  /** The surface the run climbs from and the one it reaches. */
  from: Surface; to: Surface;
  /** The rise in the 100 % grid (source blocks) that qualified the edge, and at this size (blocks). */
  rise100: number; rise: number;
  /** Treads laid and the hop between them, sixteenths. */
  treads: number; hop16: number;
  /** Each tread's column, the floor it stands on and its top (sixteenths), from the one beside `to` back to the landing. */
  columns: Array<{ x: number; z: number; floor16: number; top16: number }>;
  /** Laid by the lane pass (an auto-jump climb of a straight lane, proved by the walk), not the reach rule. */
  lane?: true;
  /** Admitted by the FINE walk (`FineReachColumns`): `rise100` is over the jump in the 1-block grid, and the fine walk stood on the target's top. */
  fine?: true;
}

/**
 * A model point that must be reachable on foot - a coaster's boarding
 * platform, a doorway threshold - in model blocks at 100 % from the model's
 * corner (the frame `PlacementActor` positions use).
 */
export interface ReachTarget { label: string; x: number; y: number; z: number }
/**
 * A doorway's APPROACH in the 100 % grid (bedrock-interactives.ts `InteractiveColliderPlan`): the columns in front of
 * and behind its leaf where a player stands to walk through, its floor (absolute sixteenths) and its closed cells.
 */
export interface DoorApproach { columns: ReadonlyArray<readonly [number, number]>; floor16: number; cells: ReadonlyArray<readonly (number | undefined)[]> }

/** How far out (blocks at 100 %, scaled by max(1, f)) a doorway's column line starts: the harness's and the simulator's `LINE_OUT`. */
export const DOOR_LINE_OUT = 1.5;
/** The nearest (blocks at 100 %, scaled) a column line may start where `DOOR_LINE_OUT` has no room: `LINE_MIN_OUT`. */
export const DOOR_LINE_MIN_OUT = 0.5;
/** How far past its column's centre (blocks at 100 %, scaled) a line must walk to have CROSSED the doorway (the simulator's 0.7). */
export const DOOR_LINE_CROSSED = 0.7;

/**
 * One doorway's column lines at a size and turn, from its 100 % approach (`DoorApproach`), as the simulator's
 * `doorwayLines` walks them (sim/adapters/craftmatic/play.ts `deviceLine`): per SIDE of the leaf, one line per world
 * column of its closed cells, starting `DOOR_LINE_OUT` out on that side and walking `dir` through the column.
 * `floorY` is the doorway's floor (blocks) and `k` the distance scale (max(1, f)). The leaf's normal is not in the
 * approach, so it is read from where the approach columns stand round the closed cells: their offsets from the
 * cells' centre, folded onto one direction (a 45-degree door's approach is sampled along its diagonal, so it gives a
 * diagonal normal). A side with no approach column has no line.
 */
export interface DoorLineSide { side: 1 | -1; dir: { x: number; z: number }; columns: Array<{ x: number; z: number }> }
export function doorApproachLines(a: DoorApproach, dims: GridDims, f: number, rotation: QuarterTurn): { floorY: number; k: number; sides: DoorLineSide[] } {
  const cells = a.cells.map(c => [c[0]!, c[2]!] as const);
  const cx = cells.reduce((s, c) => s + c[0] + 0.5, 0) / Math.max(1, cells.length), cz = cells.reduce((s, c) => s + c[1] + 0.5, 0) / Math.max(1, cells.length);
  const offsets = a.columns.map(([x, z]) => ({ x: x + 0.5 - cx, z: z + 0.5 - cz })).filter(v => Math.hypot(v.x, v.z) > 1e-9);
  const sides: DoorLineSide[] = [];
  const floorY = a.floor16 * f / 16, k = Math.max(1, f);
  if (!cells.length || !offsets.length) return { floorY, k, sides };
  const u0 = offsets[0]!;
  let ux = 0, uz = 0;
  for (const v of offsets) { const s = Math.sign(v.x * u0.x + v.z * u0.z) || 1; ux += v.x * s; uz += v.z * s; }
  const len = Math.hypot(ux, uz) || 1;
  ux /= len; uz /= len;
  // The 100 % direction turned as `rotatedCell` turns a cell index.
  const turn = (x: number, z: number): { x: number; z: number } =>
    rotation === 90 ? { x: -z, z: x } : rotation === 180 ? { x: -x, z: -z } : rotation === 270 ? { x: z, z: -x } : { x, z };
  const u = turn(ux, uz);
  const columns = new Map<string, { x: number; z: number }>();
  for (const [x, z] of cells) {
    const t = rotatedCell(x, z, dims, rotation);
    const [x0, x1] = cellColumns(t.x, f), [z0, z1] = cellColumns(t.z, f);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) columns.set(`${i},${j}`, { x: i, z: j });
  }
  for (const side of [1, -1] as const) {
    if (!offsets.some(v => (v.x * ux + v.z * uz) * side > 1e-9)) continue;
    sides.push({ side, dir: { x: -u.x * side, z: -u.z * side }, columns: [...columns.values()] });
  }
  return { floorY, k, sides };
}

export interface ReachTargetResult extends ReachTarget {
  /** The world column the point lands in at this size and turn, and the columns around it searched (radius in blocks). */
  column: { x: number; z: number; radius: number };
  /** A reached surface exists within the radius whose top is within a block (at 100 %) of the point's height. */
  reachedBefore: boolean;
  reachedAfter: boolean;
  /** The reached top nearest the point's height within the radius, blocks at 100 %, after treads; null when none is reached there. */
  nearestAfter: number | null;
}

export interface TreadPlan {
  sizePct: number;
  rotation: QuarterTurn;
  /** The blocks to set after the re-lay, in a deterministic order: the treads' and the reach guards'. */
  blocks: TreadBlock[];
  /** Of `blocks`, the reach guards' (`guardPasses`): what is left of `blocks` without them is the treads'. */
  guardBlocks: TreadBlock[];
  runs: TreadRun[];
  unrestored: Record<UnrestoredReason, number>;
  /** The first `MAX_REFUSED_REPORTED` edges the rule covered but no run could serve, with why. */
  refused: Array<{ from: Surface; to: Surface; rise100: number; reason: UnrestoredReason }>;
  /**
   * Distinct surfaces the rule wanted restored that stay unreachable with the
   * treads laid - the honest measure of what the planner could not do (a
   * refused edge whose target another column's run reached costs nothing).
   */
  refusedUnreached: number;
  /** The walk before any tread and after them. */
  before: Omit<ReachResult, 'visited'>;
  after: Omit<ReachResult, 'visited'>;
  /**
   * The never-block invariant held: every surface reachable before is
   * reachable after, save floor blocks that now carry a tread, and every
   * tread and restored surface is reachable. False only if even one run at a
   * time could not be verified, in which case `blocks` is empty.
   */
  verified: boolean;
  targets?: ReachTargetResult[];
  /**
   * The reach guards (`guardPasses`): invisible rails where a reached surface meets a fall of more than
   * `REACH_GUARD_DROP16`. Their blocks are in `blocks`; absent when no guard was laid.
   */
  guards?: ReachGuardReport;
}

/** What the reach guard passes did for one size and turn. */
export interface ReachGuardReport {
  /** Columns that got a guard (`capped` of them a fresh surface's own column on the footprint's border) and the blocks those guards wrote (also in `TreadPlan.blocks`). */
  columns: number;
  capped: number;
  /** Of `columns`, those the second pass over the FORM grid added: edges the full-cell reading hides (0 without a lane check). */
  formColumns: number;
  blocks: number;
  /** Edges over a fall that got no guard: the column is a doorway's, or a guard there would block a route (`verify`). */
  unguarded: { door: number; verify: number };
  /** Edges over a fall off the footprint's border left open: the border column is a doorway's, or its cap failed the check (`TODO(reach-guards)`). */
  pastEdge: number;
  /** A sample of the guarded columns (world blocks from the pin; the guard's span in sixteenths). */
  sample: Array<{ x: number; z: number; lo16: number; hi16: number; drop16: number; cap?: true }>;
}

/** The blocks a run writes (final pairs) with what was there, for a revert; `null` = air. */
interface RunEdit {
  writes: Array<{ x: number; z: number; block: ColumnBlock; previous: ColumnBlock | null }>;
  columns: Array<{ x: number; z: number; floor16: number; top16: number }>;
  run: TreadRun;
  to: Surface;
  /** The floor surface before the lowest tread, where the climb starts. */
  landing: Surface;
  treadSurfaces: Surface[];
  /**
   * The same climb with the jump's own hops, when this run SOFTENED them to auto-jump's (`planRunCore`): what the
   * cross pass judges instead should this run's side shorten a walk in (`crossPass`).
   */
  hard?: RunEdit;
  /**
   * Laid by the late pass's edge sweep (`edgeSweep`): a way up from the ground onto a surface the plan reaches
   * some other way already. The cross pass judges it as it does a fine run (`crossPass`).
   */
  edge?: true;
}

const noVisited = (r: ReachResult): Omit<ReachResult, 'visited'> => ({ surfaces: r.surfaces, columns: r.columns, highest16: r.highest16 });

/** A LEGO plate's height at 100 % on a microscale set (sixteenths): 21063's east plate strip, 76419's south yard. */
const PLATE16_AT_100 = 5;
/**
 * A cross probe whose feet start at most this high (blocks) starts on the GROUND, the way in from outside
 * (`crossLaneProbes` puts feet 0.01 over a floor): on it or a step over it (a carved plate edge sits a
 * sixteenth or two high); under a per-size carve (`carved`), on a base plate at the size, at most an auto-jump.
 * At 300 % 21063's east plate strip stands 15/16 high, and one fine run laid across its whole width at z 42
 * walled off the flank the Pixel climbed (round 30zi: 10.3 blocks) while a step's 9/16 never probed it. Without
 * a carve (200 %) the plate's 10/16 changed the device-proven routes' plan (21063's lanes over 2 blocks 26 -> 20,
 * 2026-10-16), so it stays a step there until a device round judges it. Not every floor: the hill runs above
 * 76419's south shore at 300 % climb more than their sides cost.
 */
const groundProbeY = (f: number, carved: boolean): number =>
  (carved ? Math.min(AUTO_JUMP16, Math.max(STEP16, Math.round(PLATE16_AT_100 * f))) : STEP16) / 16 + 0.01;
/**
 * A fine run the cross pass would revert is kept when it is the first way (breadth first from the ground) to at
 * least this many surfaces per tread, and to `CROSS_GATEWAY_MIN` at least (`crossPass`'s `gateway`): measured,
 * 21063's flank run 115 for 8 treads (kept), 76419's boathouse run 8 for 8 (reverted).
 */
const CROSS_GATEWAY_PER_TREAD = 3, CROSS_GATEWAY_MIN = 16;
/** A straight walk a run must leave no shorter (`crossLaneProbes`): feet start (world blocks from the pin) and direction. */
interface CrossProbe { from: { x: number; y: number; z: number }; dir: { x: number; z: number } }
/**
 * The cross-lane walks a run must leave no shorter: into each column it writes, along x and z both ways, from
 * the column two out on its highest floor `reach` stands on at most an auto-jump over the column's old floor.
 * A start on the run itself is the run's own lane, never probed (its old floor is under a tread). `g` is the
 * FORM grid the walks are judged over (the lane pass's, the cross pass's).
 */
function crossLaneProbes(g: ScaledColliderGrid, visited: SurfaceSet, columns: RunEdit['columns']): CrossProbe[] {
  const out: CrossProbe[] = [];
  for (const c of columns) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const sx = c.x - 2 * dx, sz = c.z - 2 * dz;
    if (columns.some(o => o.x === sx && o.z === sz)) continue;
    const floors = g.surfaces(sx, sz).filter(t => t <= c.floor16 + AUTO_JUMP16 && visited.has(g.key(sx, sz, t)));
    if (!floors.length) continue;
    out.push({ from: { x: sx + 0.5, y: Math.max(...floors) / 16 + 0.01, z: sz + 0.5 }, dir: { x: dx, z: dz } });
  }
  return out;
}

/** Where a model point lands in the laid grid at this size and turn (the runtime's `pointAt` then `× f`). */
function targetColumn(t: ReachTarget, dims: GridDims, f: number, r: QuarterTurn): { x: number; z: number } {
  const q = r === 90 ? { x: dims.length - t.z, z: t.x } : r === 180 ? { x: dims.width - t.x, z: dims.length - t.z } : r === 270 ? { x: t.z, z: dims.width - t.x } : { x: t.x, z: t.z };
  return { x: Math.floor(q.x * f), z: Math.floor(q.z * f) };
}

/** The reached top nearest a target's height within `radius` columns and a block (at 100 %) of it; null when none. */
function targetReached(grid: ScaledColliderGrid, reach: ReachResult, at: { x: number; z: number }, radius: number, y16: number, f: number): number | null {
  let best: number | null = null;
  for (let x = at.x - radius; x <= at.x + radius; x++) for (let z = at.z - radius; z <= at.z + radius; z++) {
    if (!grid.inside(x, z)) continue;
    for (const t of grid.surfaces(x, z)) {
      if (!reach.visited.has(grid.key(x, z, t)) || Math.abs(t - y16) > 16 * f) continue;
      if (best === null || Math.abs(t - y16) < Math.abs(best - y16)) best = t;
    }
  }
  return best;
}

/** Where a run is planned: the grid and the column protections earlier runs set on it (`planRunCore`). */
interface RunGround {
  g: ScaledColliderGrid;
  /** A tread an earlier run laid stands in this column (at a level that matters for a surface at `t`). */
  treadAt(x: number, z: number, t: number): boolean;
  /** The column holds a tread or an earlier run's arrival (its `to` or landing) near the level `t`: never converted. */
  taken(x: number, z: number, t: number): boolean;
  isTreadTop(s: Surface): boolean;
  /** A tread-holding column is a target at another level (the late and lane passes). */
  stacked(): boolean;
}

/**
 * The lane pass's physical check (`planColliderTreads` `lane`): how far, in blocks along `dir` (a unit x/z
 * step), the per-tick player with AUTO-JUMP walks straight from `from` (feet, world blocks from the pin) over
 * the shipped colliders WITH THEIR FORMS and `treads` laid, at most `limit`; its feet falling a block under the
 * highest they stood ends the walk (off the lane). `colliderLaneWalk` (bedrock-placement-pack.ts) builds it over
 * the walk preview's world.
 */
export type LaneWalk = (treads: readonly TreadBlock[], from: { x: number; y: number; z: number }, dir: { x: number; z: number }, limit: number) => number;
/**
 * Whether a doorway column line crosses (bedrock-placement-pack.ts `colliderDoorLine` / `walkDoorLine`) over the shipped
 * forms with `treads` laid: `col` a world column, `dir` the walk, `floorY` the doorway's floor (blocks), `k` the scale.
 */
export type DoorLineWalk = (treads: readonly TreadBlock[], col: { x: number; z: number }, dir: { x: number; z: number }, floorY: number, k: number) => boolean;
/**
 * The lane pass's inputs (`planColliderTreads` `lane`): the walk, and the source cells WITH their clearance forms;
 * `doorLine`, the doorway column lines the door-line pass keeps open (`doorLinePass`).
 */
export interface TreadLaneCheck { walk: LaneWalk; cells: readonly SourceCell[]; doorLine?: DoorLineWalk }
/**
 * A lane walk is judged from the run's LANDING column (where its lowest tread is climbed from) to `LANE_PAST`
 * blocks into the column past the riser's top: a run is kept only when the walk gets there with it and did not
 * without it, and a candidate whose walk gets there already (the forms climb where the grid reads a wall) is
 * not given one.
 */
export const LANE_PAST = 0.6;
/** How far a cross-lane walk goes (blocks): from two columns out, past the column a run writes. */
export const LANE_CROSS = 3.5;
/** A cross-lane walk a run shortens by more than this (blocks) rejects the run: under a tick of walking, noise. */
export const LANE_SLACK = 0.1;
/** The most rounds the lane pass makes (each climbs at least one more riser of some lane; 10261's lift hill at 200 % has 12). */
export const LANE_ROUNDS = 32;

/**
 * Plan the treads for one size step and quarter turn. Pure: the same cells
 * give the same plan. See the module header for the rule. `fine`: the export's
 * fine reach walk per source column (`fineReachColumns`); without it the 100 %
 * rule reads the 1-block grid alone, as it always did. `carve`: the size's carve
 * (collider-carve.ts), which every grid the plan reads is laid with; the lane
 * walk must be built over it too (`colliderLaneWalk`).
 *
 * `approaches`: each doorway's approach (`DoorApproach`). As the 100 % stair planner refuses a tread in another
 * doorway's approach above that doorway's floor (`treadRefusal`, bedrock-interactives.ts), no run here lays a tread
 * in a doorway's approach standing more than a step over that doorway's floor, unless the run arrives AT that doorway
 * (its own cells or approach, within a step of its floor): a run past a door is a wall across its line. The census
 * of 2026-11-16 found 2504's 150 % run up to a 2.8-block ledge laid 1-3 blocks in front of Door 2 (treads to 3.75
 * blocks, every porch line stopped at its foot), and 5482's 400 % facade run across Door 3's line.
 */
export function planColliderTreads(cells: readonly SourceCell[], dims: GridDims, sizePct: number, rotation: QuarterTurn, targets: readonly ReachTarget[] = [], doorCells: ReadonlyArray<readonly (number | undefined)[]> = [], lane?: TreadLaneCheck, fine?: FineReachColumns, carve?: SizeCarve, approaches: readonly DoorApproach[] = []): TreadPlan {
  // TODO(tread-swap-cost): a plan whose swap pass keeps a swap is planned twice. Measured 2026-11-19 on 42670's 16
  // plans (replay, one process per size): 149 s before gen-reach, 273 s without the second plan, ~320 s with it.
  // The second plan is not optional: of 72 plans over 7 favourites where a swap was kept, the plan without it
  // reached more in 2 (41732 200 % turn 270: its top; 21063 400 % turn 0: 344 surfaces), and no cheap signal found
  // so far tells those two apart (a surface the walk reached before the swap pass and lost at the end happens in all
  // of them). Plan only the passes after the swap pass again, from a snapshot, once the plan state can be copied.
  const stats = { swaps: 0 };
  const plan = planTreadsOnce(cells, dims, sizePct, rotation, targets, doorCells, lane, fine, carve, approaches, true, stats);
  if (!stats.swaps) return plan;
  const without = planTreadsOnce(cells, dims, sizePct, rotation, targets, doorCells, lane, fine, carve, approaches, false, stats);
  return reachesMore(without, plan) ? without : plan;
}

/**
 * Whether plan `a` reaches higher than `b`, or as high and more surfaces. A plan whose swap pass kept a swap is
 * planned again without it and the one that reaches more ships: a swap judged as it is laid can still cost reach in
 * the passes after it - 41732 at 200 % turn 270 handed its top's climb to fine runs that the cross pass then reverted
 * as each other's spares (6.81 -> 6.31 blocks).
 */
const reachesMore = (a: TreadPlan, b: TreadPlan): boolean => a.after.highest16 > b.after.highest16 || (a.after.highest16 === b.after.highest16 && a.after.surfaces > b.after.surfaces);

/** One plan (`planColliderTreads`); `swap` runs the swap pass, and `stats.swaps` counts the swaps it kept. */
function planTreadsOnce(cells: readonly SourceCell[], dims: GridDims, sizePct: number, rotation: QuarterTurn, targets: readonly ReachTarget[], doorCells: ReadonlyArray<readonly (number | undefined)[]>, lane: TreadLaneCheck | undefined, fine: FineReachColumns | undefined, carve: SizeCarve | undefined, approaches: readonly DoorApproach[], swap: boolean, stats: { swaps: number }): TreadPlan {
  const f = sizePct / 100;
  /**
   * The fine walk stood on the top `src16` of the source column under world column `q` (this size and turn):
   * the rise onto it is one the model's own scale climbs, however the 1-block grid reads the column.
   */
  const fineClimbed = (q: { x: number; z: number }, src16: number): boolean => {
    if (!fine?.size) return false;
    const s = sourceCellOf(Math.floor((q.x + 0.5) / f), Math.floor((q.z + 0.5) / f), dims, rotation);
    return (fine.get(s.x * dims.length + s.z) ?? []).some(t => Math.abs(t - src16) <= FINE_REACH_TOLERANCE16);
  };
  const unrestored: Record<UnrestoredReason, number> = { 'no-run': 0, headroom: 0, verify: 0 };
  const refused: TreadPlan['refused'] = [];
  const refusedTargets: Surface[] = [];
  /** Each refused edge's reason (`refuseKey`), so a late-pass restoration can take it back out of `unrestored`. */
  const failedReason = new Map<string, UnrestoredReason>();
  const refuseKey = (p: Surface, q: Surface): string => `${p.x},${p.z},${p.t}>${q.x},${q.z},${q.t}`;
  /** Every edge refused for want of a run (`no-run`), in refusal order: the swap pass tries them again. */
  const noRunEdges = new Map<string, { p: Surface; q: Surface }>();
  const refuse = (p: Surface, q: Surface, reason: UnrestoredReason): void => {
    unrestored[reason]++;
    failedReason.set(refuseKey(p, q), reason);
    if (reason === 'no-run') noRunEdges.set(refuseKey(p, q), { p, q });
    refusedTargets.push(q);
    if (refused.length < MAX_REFUSED_REPORTED) refused.push({ from: p, to: q, rise100: (q.t - p.t) / 16 / f, reason });
  };
  if (f < 1) {
    // Below 100 % several cells share a block and no rise can exceed the jump; the walk is not defined here.
    const none = { surfaces: 0, columns: 0, highest16: 0 };
    return { sizePct, rotation, blocks: [], guardBlocks: [], runs: [], unrestored, refused, refusedUnreached: 0, before: none, after: none, verified: true };
  }
  const grid = new ScaledColliderGrid(cells, dims, f, rotation, carve);
  const before = walkScaledColliders(grid);
  /** The unassisted walk taking no drop past `SAFE_DROP16`: what the late pass counts as reached already. */
  const beforeSafe = walkScaledColliders(grid, undefined, SAFE_DROP16);
  /** The reach guards' final blocks and report (`guardPasses`, last): empty until they run. */
  let guardBlocks: TreadBlock[] = [];
  let guardReport: ReachGuardReport | undefined;
  /** The lane pass's FORM grid with every tread laid (set when the plan has a lane check): the second guard pass reads it. */
  let formGrid: ScaledColliderGrid | undefined;
  const report = (after: ReachResult, edits: readonly RunEdit[], verified: boolean): TreadPlan => {
    const finalBlocks = new Map<string, TreadBlock>();
    for (const e of edits) for (const w of e.writes) finalBlocks.set(`${w.x},${w.block.row},${w.z}`, { x: w.x, y: w.block.row, z: w.z, lo: w.block.lo, hi: w.block.hi });
    for (const b of guardBlocks) finalBlocks.set(`${b.x},${b.y},${b.z}`, b);
    const blocks = [...finalBlocks.values()].sort((p, q) => p.x - q.x || p.z - q.z || p.y - q.y);
    const radius = Math.ceil(f);
    const targetResults = targets.map((t): ReachTargetResult => {
      const at = targetColumn(t, dims, f, rotation), y16 = Math.round(t.y * f * 16);
      const nearest = targetReached(grid, after, at, radius, y16, f);
      return { ...t, column: { ...at, radius }, reachedBefore: targetReached(grid, before, at, radius, y16, f) !== null, reachedAfter: nearest !== null, nearestAfter: nearest === null ? null : blocksAt100(nearest, f) };
    });
    const unreached = new Set<number>();
    for (const q of refusedTargets) { const k = grid.key(q.x, q.z, q.t); if (!after.visited.has(k)) unreached.add(k); }
    const guardKeys = new Set(guardBlocks.map(b => `${b.x},${b.y},${b.z}`));
    return { sizePct, rotation, blocks, guardBlocks: blocks.filter(b => guardKeys.has(`${b.x},${b.y},${b.z}`)), runs: edits.map(e => e.run), unrestored, refused, refusedUnreached: unreached.size, before: noVisited(before), after: noVisited(after), verified, ...(targets.length ? { targets: targetResults } : {}), ...(guardReport ? { guards: guardReport } : {}) };
  };
  if (f === 1) return report(before, [], true);

  const treadFloor = new Map<number, number>();   // column key → the floor top a tread replaced there
  const arrivals = new Set<number>();             // columns earlier runs arrive at (their `to` and landing), never converted
  const colKey = (x: number, z: number): number => (x + 1) * (grid.length + 2) + (z + 1);
  /** The world columns at this size and turn a 100 % column covers. */
  const worldColumns = (x100: number, z100: number): number[] => {
    const turned = rotatedCell(x100, z100, dims, rotation);
    const [x0, x1] = cellColumns(turned.x, f), [z0, z1] = cellColumns(turned.z, f), out: number[] = [];
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) out.push(colKey(x, z));
    return out;
  };
  /** Per world column, the doorways (their floor at this size, world sixteenths, at 100 %, and index) whose approach it is. */
  const approachAt = new Map<number, Array<{ d: number; floor16: number; floor100: number }>>();
  /** The 100 % grid's collider spans per column (absolute sixteenths): what the model itself stands in an approach (`newWallAt`). */
  const spans100 = new Map<string, Array<[number, number]>>();
  if (approaches.length) for (const c of cells) {
    const k = `${c.x},${c.z}`, list = spans100.get(k), sp: [number, number] = [c.y * 16 + c.lo, c.y * 16 + c.hi];
    if (list) list.push(sp); else spans100.set(k, [sp]);
  }
  /**
   * Whether a tread of top `top16` (world sixteenths) in world column (x, z) is a WALL the model never had there: at
   * the model's own scale it stands more than a step over the 100 % column's top under it (or the doorway's floor,
   * where the column is lower). A tread that
   * restores the model's own riser - a stair of the model past the door, ramped over the floor before it - stands
   * within a step of what a 100 % player meets in that column, and is kept.
   */
  const newWallAt = (x: number, z: number, top16: number, floor100: number): boolean => {
    const s = sourceCellOf(Math.floor((x + 0.5) / f), Math.floor((z + 0.5) / f), dims, rotation);
    const at100 = top16 / f;
    let top100 = 0;
    for (const [lo, hi] of spans100.get(`${s.x},${s.z}`) ?? []) if (lo < at100) top100 = Math.max(top100, hi);
    return at100 > Math.max(top100, floor100) + STEP16;
  };
  /** Per doorway, every world column of its approach and its closed cells: where a run may arrive at it. */
  const doorwayColumns = approaches.map(() => new Set<number>());
  approaches.forEach((a, d) => {
    const floor16 = Math.round(a.floor16 * f);
    // A door turned off the grid axes (6194's 45-degree Door 1) has its approach sampled along the diagonal normal,
    // one cell per step: the cells a 0.6-wide body crosses between two diagonal neighbours are not in it, and a tread
    // laid there stood across every line through the doorway (census 2026-11-16, 150 %). Fill each diagonal step's
    // two corner cells; an axis-aligned approach has none, so it is unchanged.
    const own = [...a.columns.map(([x, z]) => [x, z] as const), ...a.cells.map(c => [c[0]!, c[2]!] as const)];
    const columns = new Map<string, readonly [number, number]>(a.columns.map(c => [`${c[0]},${c[1]}`, c]));
    for (const p of own) for (const q of own) if (Math.abs(p[0] - q[0]) === 1 && Math.abs(p[1] - q[1]) === 1) {
      for (const c of [[p[0], q[1]], [q[0], p[1]]] as const) if (!a.cells.some(k => k[0] === c[0] && k[2] === c[1])) columns.set(`${c[0]},${c[1]}`, c);
    }
    for (const [x, z] of columns.values()) for (const k of worldColumns(x, z)) {
      doorwayColumns[d]!.add(k);
      const list = approachAt.get(k);
      if (list) { if (!list.some(e => e.d === d)) list.push({ d, floor16, floor100: a.floor16 }); } else approachAt.set(k, [{ d, floor16, floor100: a.floor16 }]);
    }
    for (const c of a.cells) for (const k of worldColumns(c[0]!, c[2]!)) doorwayColumns[d]!.add(k);
  });
  /**
   * Whether a run arriving at `q` with treads `tops` in `cols` stands across another doorway's line: a tread in a
   * doorway's approach more than a step over that doorway's floor, a wall the 100 % model never stood there
   * (`newWallAt`), on a run that does not arrive at that doorway.
   */
  /** The edges refused for crossing a doorway's approach, retried as gateways by `approachPass`; set while it lays one. */
  const approachDeferred = new Map<string, { p: Surface; q: Surface }>();
  let approachAllowed = false;
  /**
   * Set when the last `planRun` was refused for crossing an approach. Such a refusal is about THAT target surface: it
   * must not mark the edge key `failed`, which is per source surface and direction, or every other level of the
   * neighbour column is never tried from there (10326 at 150 % turn 180 lost a level the base plan reached that way).
   */
  let lastRefusalApproach = false;
  const crossesApproach = (q: Surface, cols: ReadonlyArray<{ x: number; z: number }>, tops: readonly number[]): boolean => {
    if (!approachAt.size) return false;
    const qk = colKey(q.x, q.z);
    return cols.some((c, k) => (approachAt.get(colKey(c.x, c.z)) ?? []).some(e =>
      tops[k]! > e.floor16 + STEP16 && newWallAt(c.x, c.z, tops[k]!, e.floor100) && !(doorwayColumns[e.d]!.has(qk) && Math.abs(q.t - e.floor16) <= STEP16)));
  };
  const failed = new Set<number>();               // edges refused, never retried
  const edgeKey = (p: Surface, q: Surface): number => grid.key(p.x, p.z, p.t) * 4 + (q.x > p.x ? 0 : q.x < p.x ? 1 : q.z > p.z ? 2 : 3);
  const edits: RunEdit[] = [];
  /** Whether a surface is the top of a tread some run laid (a tread is never another run's target). */
  const isTreadTop = (s: Surface): boolean => treadFloor.has(colKey(s.x, s.z)) && edits.some(e => e.columns.some(c => c.x === s.x && c.z === s.z && c.top16 === s.t));
  /** Set only during `latePass`: a column holding a tread is then a target at another level. */
  let stackedTargets = false;

  /**
   * The 100 % rule and the geometry of one run; a reason when the rule applies
   * but the run cannot be laid. A run whose start `p` is the surface an
   * EARLIER run climbed to ABSORBS that run: a ledge one block wide between
   * the ground and a higher surface can only be climbed by one continuous
   * staircase from the ground through the ledge, never by two runs that each
   * need the ledge as their own floor. The earlier run is reverted, the
   * combined run planned over the freed floor, and the earlier run put back
   * unless the combined one is GENTLE (walked without a jump): a steeper
   * merged staircase would replace a gentle climb another column of the same
   * riser already serves, so it is refused instead. Put back WHERE IT STOOD in
   * the run order: put back last (until 2026-11-19), it went with the runs laid
   * after a later pass's mark when that pass undid them (the late pass's batch,
   * a refused approach chain) and its climb was lost without a check - 41732 at
   * 400 % lost 34 surfaces and 0.62 blocks of height that way.
   */
  const planRun = (p: Surface, q: Surface, visited: SurfaceSet): RunEdit | UnrestoredReason | 'no-rule' => {
    lastRefusalApproach = false;
    const ownerAt = edits.findIndex(e => e.to.x === p.x && e.to.z === p.z && e.to.t === p.t);
    if (ownerAt < 0) return planRunCore(p, q, visited);
    const owner = edits[ownerAt]!;
    revert(owner); edits.splice(ownerAt, 1);
    const result = planRunCore(p, q, visited);
    if (typeof result !== 'string' && result.run.hop16 <= GENTLE_HOP16) return result;
    edits.splice(ownerAt, 0, owner); apply(owner);
    return typeof result === 'string' ? result : 'no-run';
  };
  /**
   * `on`: the grid planned over and the column protections that apply there - the main plan's own by default;
   * the lane pass plans over the FORM grid with its own (`RunGround`). `maxHop16`: the tallest hop a run may
   * make (the jump; the lane pass passes auto-jump's `AUTO_JUMP16`).
   */
  // The main plan's protections are per COLUMN, whatever the level (as they always were).
  const mainGround: RunGround = {
    g: grid, isTreadTop: s => isTreadTop(s), stacked: () => stackedTargets,
    treadAt: (x, z) => treadFloor.has(colKey(x, z)),
    taken: (x, z) => treadFloor.has(colKey(x, z)) || arrivals.has(colKey(x, z)),
  };
  const planRunCore = (p: Surface, q: Surface, visited: SurfaceSet, maxHop16 = JUMP16, on: RunGround = mainGround): RunEdit | UnrestoredReason | 'no-rule' => {
    const { g } = on;
    // A tread is reached by its own run and is never a target; a column another run arrives at (its
    // `to` or its landing) is never converted, so a later run cannot break an earlier one's approach.
    // (`latePass` lifts the column rule for a surface at another level than the column's tread.)
    if (!g.inside(q.x, q.z) || (on.treadAt(q.x, q.z, q.t) && (!on.stacked() || on.isTreadTop(q)))) return 'no-rule';
    const qb = g.blockWithTop(q.x, q.z, q.t);
    if (!qb) return 'no-rule';
    const pSrc = p.t > 0 ? g.blockWithTop(p.x, p.z, p.t)?.src16 : 0;
    if (pSrc === undefined) return 'no-rule';
    const rise100 = (qb.src16 - pSrc) / 16;
    // Over the jump in the 1-block grid: restored only where the fine walk climbed onto that top at 100 %.
    const byFine = rise100 > JUMP_HEIGHT_BLOCKS + 1e-9;
    if (byFine && !fineClimbed(q, qb.src16)) return 'no-rule';
    const rise16 = q.t - p.t;
    const dx = p.x - q.x, dz = p.z - q.z;
    // The straight run of REACHABLE floor back from p, away from q: each column's highest reached surface no
    // higher than the one before it (p's own level, a lower step, the ground before a plinth), inside the
    // footprint and clear of other treads and of columns earlier runs arrive at. `floors[k]` is column k's
    // surface; the run may end on the ring's ground. A narrow ledge thus takes its staircase from the floor
    // below it instead of having none.
    const floors: number[] = [p.t];
    const columnAt = (k: number): { x: number; z: number } => ({ x: p.x + k * dx, z: p.z + k * dz });
    const reachedFloor = (x: number, z: number, atMost: number): number | undefined => {
      let best: number | undefined;
      for (const t of g.surfaces(x, z)) if (t <= atMost && visited.has(g.key(x, z, t)) && (best === undefined || t > best)) best = t;
      return best;
    };
    for (let k = 1; k <= MAX_TREADS_PER_RUN; k++) {
      const c = columnAt(k);
      if (!g.inRing(c.x, c.z)) break;
      const t = reachedFloor(c.x, c.z, floors[k - 1]!);
      if (t === undefined) break;
      floors.push(t);
      // The landing may be on the ring or a protected column; a tread column may not.
      if (!g.inside(c.x, c.z) || on.taken(c.x, c.z, t)) break;
    }
    if (on.taken(p.x, p.z, p.t)) return 'no-run';
    // `n` treads occupy columns 0..n-1 and land on column n. The fewest treads whose hops are gentle, else the
    // fewest whose hops are within a jump; every tread must clear the floor it stands on.
    const hopFor = (n: number): number => Math.ceil((q.t - floors[n]!) / (n + 1));
    const feasible = (n: number): boolean => {
      const hop = hopFor(n);
      if (hop > maxHop16) return false;
      for (let k = 1; k <= n; k++) if (q.t - k * hop < floors[k - 1]! + 1) return false;
      return true;
    };
    // The jump's own hop of 1.25 is climbed only by pressing jump, and a child on touch does not: the Pixel (round
    // 30zm) stopped at the foot of 21063's 400 % south run, three treads of 1.25 where four of 1.0 fit in the same
    // columns. So a run that would be laid with jump-height hops, and whose foot is the GROUND (the pin plane: the way
    // onto the model from outside), takes the fewest treads whose hops AUTO-JUMP climbs (`AUTO_JUMP16`, 1.1875)
    // instead, when they fit. Only a run that is laid ANYWAY, and only from the ground: offered to every run, the
    // softer hops made runs feasible that the jump's could not lay (headroom) - on 21063's 300 % plate (z 38-40, x 30-32,
    // landing on the ground east of the model) one stood 1.31 over the flank lane the Pixel climbed, and that climb
    // fell 10.38 -> 2.19 blocks (2026-10-17).
    let n = -1;
    for (let cand = 1; cand < floors.length && n < 0; cand++) if (feasible(cand) && hopFor(cand) <= GENTLE_HOP16) n = cand;
    const gentle = n >= 1;
    for (let cand = 1; cand < floors.length && n < 0; cand++) if (feasible(cand)) n = cand;
    if (n < 1) return 'no-run';
    /** The tread tops and landing of the run of `m` treads, or 'headroom' where the game would not let the player climb it. */
    const layout = (m: number): { hop16: number; tops: number[]; landing: Surface } | 'headroom' => {
      const hop16 = hopFor(m);
      const tops: number[] = [];
      for (let k = 1; k <= m; k++) tops.push(q.t - k * hop16);
      const landing = { ...columnAt(m), t: floors[m]! };
      // A jump-height hop needs its arc clear above the column it starts from (the landing for the lowest tread).
      if (hop16 > STEP16 && !g.clear(landing.x, landing.z, landing.t, tops[m - 1]! + PLAYER_NEED16)) return 'headroom';
      for (let k = 1; k <= m; k++) {
        const { x, z } = columnAt(k - 1), next = k === 1 ? q.t : tops[k - 2]!;
        // Open from the floor to the tread's own standing headroom - and, when the next hop up is a jump, to the
        // arc of that jump - so the tread never reduces headroom below the player's and every hop is one the game allows.
        if (!g.clear(x, z, floors[k - 1]!, (hop16 > STEP16 ? next : tops[k - 1]!) + PLAYER_NEED16)) return 'headroom';
      }
      return { hop16, tops, landing };
    };
    const laid = layout(n);
    if (laid === 'headroom') return 'headroom';
    const treadColumns = (m: number): Array<{ x: number; z: number }> => Array.from({ length: m }, (_, k) => columnAt(k));
    const approachKey = refuseKey(p, q);
    const approachBypass = approachAllowed;
    if (!approachBypass && crossesApproach(q, treadColumns(n), laid.tops)) { approachDeferred.set(approachKey, { p, q }); lastRefusalApproach = true; return 'no-run'; }
    /** The edit that lays the run of `m` treads (`at`: its layout). */
    const build = (m: number, at: { hop16: number; tops: number[]; landing: Surface }): RunEdit => {
      const { hop16, tops, landing } = at;
      const writes: RunEdit['writes'] = [];
      const columns: RunEdit['columns'] = [];
      const treadSurfaces: Surface[] = [];
      for (let k = 1; k <= m; k++) {
        const { x, z } = columnAt(k - 1), top = tops[k - 1]!, floor16 = floors[k - 1]!;
        const floorBlock = floor16 > 0 ? g.blockWithTop(x, z, floor16) : undefined;
        const floorRow = floorBlock ? floorBlock.row : -1;
        const topRow = (top - 1) >> 4, topHi = top - 16 * topRow;
        const src16 = floorBlock ? floorBlock.src16 : 0;
        const put = (row: number, lo: number, hi: number): void => { writes.push({ x, z, block: { row, lo, hi, src16 }, previous: g.blockAt(x, z, row) ?? null }); };
        // Solid from the floor up to the tread's top: the floor block raised, full rows between, the top row cut at the tread.
        if (floorBlock && topRow === floorRow) put(floorRow, floorBlock.lo, topHi);
        else {
          if (floorBlock) put(floorRow, floorBlock.lo, 16);
          for (let row = floorRow + 1; row < topRow; row++) put(row, 0, 16);
          put(topRow, 0, topHi);
        }
        columns.push({ x, z, floor16, top16: top });
        treadSurfaces.push({ x, z, t: top });
      }
      return { writes, columns, treadSurfaces, to: q, landing, run: { from: p, to: q, rise100, rise: rise16 / 16, treads: m, hop16, columns: columns.map(c => ({ ...c })), ...(byFine ? { fine: true as const } : {}) } };
    };
    const hard = build(n, laid);
    /**
     * Whether the softened run's sides cost no straight walk in from the ground more than the jump-height run's do:
     * the same probes as the cross pass (two columns out, `crossLaneProbes`, starting on the ground), each walked
     * with every laid run plus one or the other. Decided HERE, as the run is laid, so every later pass plans around
     * the run that stays: decided in the cross pass after the lane pass, 21063's 400 % climb at x 42 (to 10.0 blocks)
     * went back to its jump-height form without the gentle lane ramp the lane pass had laid beside it in that form,
     * and was reverted (2026-10-17). Without a lane walk (the grid-only callers) nothing judges a side: the jump's.
     */
    const softSideHolds = (soft: RunEdit): boolean => {
      if (!lane) return false;
      const probes = crossLaneProbes(g, visited, soft.columns).filter(pr => pr.from.y <= groundProbeY(f, !!carve?.size) + 1e-9);
      if (!probes.length) return true;
      const withSoft = laidTreadBlocks(soft), withHard = laidTreadBlocks(hard);
      return probes.every(pr => lane.walk(withSoft, pr.from, pr.dir, LANE_CROSS) >= lane.walk(withHard, pr.from, pr.dir, LANE_CROSS) - LANE_SLACK);
    };
    if (!gentle && laid.hop16 > AUTO_JUMP16) {
      for (let cand = n + 1; cand < floors.length; cand++) {
        if (floors[cand] !== 0 || !feasible(cand) || hopFor(cand) > AUTO_JUMP16) continue;
        const soft = layout(cand);
        if (soft !== 'headroom' && (approachBypass || !crossesApproach(q, treadColumns(cand), soft.tops))) { const out = { ...build(cand, soft), hard }; if (softSideHolds(out)) return out; }
        break;
      }
    }
    return hard;
  };
  /** The tread blocks of every laid run, plus `extra` (a candidate not laid yet): what a lane walk is walked over. */
  const laidTreadBlocks = (extra?: RunEdit): TreadBlock[] => {
    const out = new Map<string, TreadBlock>();
    for (const e of extra ? [...edits, extra] : edits) for (const w of e.writes) out.set(`${w.x},${w.block.row},${w.z}`, { x: w.x, y: w.block.row, z: w.z, lo: w.block.lo, hi: w.block.hi });
    return [...out.values()];
  };
  const apply = (e: RunEdit): void => {
    for (const w of e.writes) grid.write(w.x, w.z, w.block);
    for (const c of e.columns) treadFloor.set(colKey(c.x, c.z), c.floor16);
    arrivals.add(colKey(e.to.x, e.to.z)); arrivals.add(colKey(e.landing.x, e.landing.z));
  };
  const revert = (e: RunEdit): void => {
    for (let i = e.writes.length - 1; i >= 0; i--) {
      const w = e.writes[i]!;
      if (w.previous) grid.write(w.x, w.z, w.previous); else grid.erase(w.x, w.z, w.block.row);
    }
    for (const c of e.columns) treadFloor.delete(colKey(c.x, c.z));
    // Arrivals are rebuilt from the runs that remain (another run may share a column).
    arrivals.clear();
    for (const o of edits) if (o !== e) { arrivals.add(colKey(o.to.x, o.to.z)); arrivals.add(colKey(o.landing.x, o.landing.z)); }
  };
  /** The never-block invariant against the unassisted walk, for the grid as it stands. */
  /**
   * Every surface the unassisted walk reached still is, save a floor a tread now covers. `laneToo`: a lane run's
   * tread covers a floor as well (the lane pass keeps its floors apart from `treadFloor`; after it, the cross pass).
   * `prior`: judge only what a change TAKES - a surface reached before the change and not after. The cross pass
   * passes the walk as the grid stood before its revert: a lane run's treads can also cover a second surface in
   * a column (a ledge over its floor), which neither exemption names, so the absolute check was already false
   * when the cross pass started and every revert was refused (76419 at 200 % under the per-size carve: the
   * boathouse run stood, every turn).
   */
  const neverBlocks = (after: ReachResult, laneToo = false, prior?: ReachResult): boolean => {
    const laneFloors = new Set<string>();
    if (laneToo) for (const e of edits) if (e.run.lane) for (const c of e.columns) laneFloors.add(`${c.x},${c.z},${c.floor16}`);
    const lost: Surface[] = [];
    for (const k of before.visited) {
      if (after.visited.has(k) || (prior && !prior.visited.has(k)) || givenUp.has(k)) continue;
      const { x, z, t } = grid.unkey(k);
      if (treadFloor.get(colKey(x, z)) !== t && !laneFloors.has(`${x},${z},${t}`)) {
        if (pocketFrom === undefined || laneToo || prior) return false;
        lost.push({ x, z, t });
      }
    }
    return !lost.length || groundPockets(lost, edits.slice(pocketFrom));
  };
  /**
   * Set while the late pass lays and verifies its runs: the index of its first run. A run it lays from the ground may
   * then cut off a POCKET (`groundPockets`) - the one case where never-block gives way.
   */
  let pocketFrom: number | undefined;
  /** The pockets the late pass's runs cut off, given up for good: no later check counts them lost again. */
  const givenUp = new Set<number>();
  /** The ground at this size, as the cross pass reads it (`groundProbeY`): the pin plane, or a carved base plate. */
  const ground16 = Math.floor(groundProbeY(f, !!carve?.size) * 16);
  /**
   * Whether every lost surface is in a POCKET a late run from the ground cut off: a 4-connected patch of surfaces at
   * the level of that run's own floor, touching its tread line, no more surfaces than it has treads, the run's foot
   * at most the ground (`ground16`). 21063's 300 % east flank (lane x 30.5, which the Pixel climbed to 6.25 on
   * auto-jump in rounds 30zm/30zn) is a run of 5 treads up from the base plate that walls 3 plate cells under the
   * castle's overhang behind its top tread; never-block refused it once the late pass met it (the climb fell to
   * 0.94), and the base plan had it only because an undo dropped another run by accident (`planRun`).
   */
  const groundPockets = (lost: readonly Surface[], runs: readonly RunEdit[]): boolean => {
    const left = new Map(lost.map(s => [`${s.x},${s.z},${s.t}`, s]));
    while (left.size) {
      const [firstKey, first] = left.entries().next().value as [string, Surface];
      left.delete(firstKey);
      const patch = [first];
      for (let i = 0; i < patch.length; i++) {
        const s = patch[i]!;
        for (const [nx, nz] of [[s.x + 1, s.z], [s.x - 1, s.z], [s.x, s.z + 1], [s.x, s.z - 1]] as const) {
          const k = `${nx},${nz},${s.t}`, n = left.get(k);
          if (n) { left.delete(k); patch.push(n); }
        }
      }
      const cut = runs.some(e => e.landing.t <= ground16 && e.columns.length >= patch.length && e.columns.some(c => c.floor16 === first.t
        && patch.some(s => Math.abs(s.x - c.x) + Math.abs(s.z - c.z) === 1)));
      if (!cut) return false;
    }
    return true;
  };
  const holds = (after: ReachResult): boolean => {
    if (!neverBlocks(after)) return false;
    for (const e of edits) {
      if (!after.visited.has(grid.key(e.to.x, e.to.z, e.to.t))) return false;
      for (const s of e.treadSurfaces) if (!after.visited.has(grid.key(s.x, s.z, s.t))) return false;
    }
    return true;
  };
  /**
   * One walk that lays a run at every blocked rise the rule covers; `verifyEach` checks the invariant per run and
   * reverts breakers. `retry` (the late pass) keys edges EXACTLY - source surface to target surface - and tries
   * each once: the main walk's `failed` key is per source surface and direction, so one refusal toward a
   * neighbour column (its lower level, say) silently skipped every other level of it - 10261's lift hill at
   * 200 %, where the riser 53 -> 54 shares its key with the platform level under it. An edge the main walk
   * refused is retried against the grid as it now stands and is not counted twice.
   */
  const layingWalk = (verifyEach: boolean, retry?: Set<string>): void => {
    walkScaledColliders(grid, (p, q, push, visited) => {
      // Only a surface the unassisted walk cannot reach AT ALL is restored: a
      // stair's second step is reached by its first even when a side hop onto
      // it is past the jump, and a tread there would be clutter, not a way up.
      // The late pass walks and judges "reached" without a drop past `SAFE_DROP16`.
      if ((retry ? beforeSafe : before).visited.has(grid.key(q.x, q.z, q.t))) return false;
      const ek = edgeKey(p, q), rk = refuseKey(p, q);
      if (retry) { if (retry.has(rk)) return false; retry.add(rk); }
      else if (failed.has(ek)) return false;
      // Refused before (counted in `unrestored`): a second refusal is not counted again.
      const counted = !!retry && failedReason.has(rk);
      const e = planRun(p, q, visited);
      if (e === 'no-rule') return false;
      if (typeof e === 'string') { if (!counted) { refuse(p, q, e); if (!lastRefusalApproach) failed.add(ek); } return false; }
      apply(e); edits.push(e);
      if (verifyEach && !holds(walkScaledColliders(grid))) { revert(e); edits.pop(); if (!counted) { refuse(p, q, 'verify'); failed.add(ek); } return false; }
      // A refused edge restored now is no longer unrestored.
      if (counted) { const was = failedReason.get(rk)!; if (unrestored[was] > 0) unrestored[was]--; failedReason.delete(rk); }
      for (const s of e.treadSurfaces) push(s);
      return true;
    }, retry ? SAFE_DROP16 : Infinity);
  };
  /**
   * DOORWAY THRESHOLDS. A doorway joins two places, and the walk above counts
   * its threshold (the floor of a leaf's column) reached from whichever side
   * gets there first - so once one side has a way up (the model's own stair,
   * an access stair, bedrock-interactives.ts `planThresholdStairs`), the rule
   * "restore only what is reached by no route" drops the other side's climb:
   * 31141's front ledge lost its treads at 150-200 % when a stair up to Door
   * 2's back appeared, and the door read ONE-WAY from the front. So after the
   * main plan, every blocked rise from a REACHED surface into a threshold
   * surface of `doorCells`' world columns is restored by the same rule (within
   * the jump at 100 %, laid back over reached floor), each run verified
   * against the unassisted walk (never block) and reverted if it fails.
   */
  const doorColumns = new Set<number>();
  for (const c of doorCells) {
    const turned = rotatedCell(c[0]!, c[2]!, dims, rotation);
    const [x0, x1] = cellColumns(turned.x, f), [z0, z1] = cellColumns(turned.z, f);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) doorColumns.add(colKey(x, z));
  }
  /**
   * The runs that hold the columns a run from `p` up to `q` would be laid in (its tread line back from `p`, the
   * landing past it, and `q`'s own column), lifted off the grid newest first with every later run that writes over
   * one of their cells: where they stand, a refused run judged later finds its columns taken (41732 at 300 % turn 90).
   */
  const liftBlockers = (p: Surface, q: Surface): Array<{ at: number; e: RunEdit }> => {
    const dx = p.x - q.x, dz = p.z - q.z;
    const line = new Set<number>([colKey(q.x, q.z)]);
    for (let k = 0; k <= MAX_TREADS_PER_RUN + 1; k++) line.add(colKey(p.x + k * dx, p.z + k * dz));
    const lifted = new Set<number>();
    edits.forEach((o, i) => { if (o.columns.some(c => line.has(colKey(c.x, c.z))) || line.has(colKey(o.to.x, o.to.z)) || line.has(colKey(o.landing.x, o.landing.z))) lifted.add(i); });
    if (!lifted.size) return [];
    // Closed over later runs writing a lifted run's cells: a revert puts back what a cell held before its run.
    for (let grew = true; grew;) {
      grew = false;
      const cellsOf = new Set<string>();
      for (const i of lifted) for (const w of edits[i]!.writes) cellsOf.add(`${w.x},${w.block.row},${w.z}`);
      edits.forEach((o, i) => { if (!lifted.has(i) && i > Math.min(...lifted) && o.writes.some(w => cellsOf.has(`${w.x},${w.block.row},${w.z}`))) { lifted.add(i); grew = true; } });
    }
    const out = [...lifted].sort((a, b) => b - a).map(at => ({ at, e: edits[at]! }));
    for (const { at, e } of out) { revert(e); edits.splice(at, 1); }
    return out;
  };
  /** Lay lifted runs back where they stood, oldest first. */
  const putBack = (lifted: ReadonlyArray<{ at: number; e: RunEdit }>): void => {
    for (const { at, e } of [...lifted].sort((a, b) => a.at - b.at)) { edits.splice(at, 0, e); apply(e); }
  };
  /**
   * Of the runs `liftBlockers` lifted for run `e`, lay back every one `e` does not need (none of its columns,
   * landing, arrival or cells is one of `e`'s), and return those still lifted. The line `liftBlockers` clears runs
   * the whole run's possible length, and a run lifted there that `e` never touched was laid again elsewhere or
   * not at all: 76419 at 200 % lost its fine run onto the south yard (x 0-3, z 15) to a swap at x 13-15, and the
   * walks north at x 1.5 and 2.5 stopped 0.8-1.0 blocks lower.
   */
  const keepUnneeded = (lifted: Array<{ at: number; e: RunEdit }>, e: RunEdit): Array<{ at: number; e: RunEdit }> => {
    const need = new Set<number>([colKey(e.to.x, e.to.z), colKey(e.landing.x, e.landing.z), ...e.columns.map(c => colKey(c.x, c.z))]);
    const cells = new Set(e.writes.map(w => `${w.x},${w.block.row},${w.z}`));
    const clash = (o: RunEdit): boolean => o.columns.some(c => need.has(colKey(c.x, c.z))) || need.has(colKey(o.to.x, o.to.z))
      || need.has(colKey(o.landing.x, o.landing.z)) || o.writes.some(w => cells.has(`${w.x},${w.block.row},${w.z}`));
    const still = lifted.filter(l => clash(l.e));
    // A run that wrote a cell a later run still lifted writes over stays lifted too (that run's revert expects it gone).
    for (let grew = true; grew;) {
      grew = false;
      const held = new Set(still.flatMap(l => l.e.writes.map(w => `${w.x},${w.block.row},${w.z}`)));
      for (const l of lifted) if (!still.includes(l) && still.some(t => t.at > l.at) && l.e.writes.some(w => held.has(`${w.x},${w.block.row},${w.z}`))) { still.push(l); grew = true; }
    }
    putBack(lifted.filter(l => !still.includes(l)));
    return still;
  };
  /**
   * Undo everything since `snapshot` (the runs as they stood): every run laid since goes, newest first, and every run
   * of the snapshot that is missing - absorbed into a merged run (`planRun`) along the way - comes back where it stood.
   */
  const rollback = (snapshot: readonly RunEdit[]): void => {
    const was = new Set(snapshot);
    for (let i = edits.length - 1; i >= 0; i--) if (!was.has(edits[i]!)) { revert(edits[i]!); edits.splice(i, 1); }
    const now = new Set(edits);
    snapshot.forEach((e, i) => { if (!now.has(e)) { edits.splice(i, 0, e); apply(e); } });
  };
  /**
   * THE APPROACH PASS. A run refused for standing across a doorway's line (`crossesApproach`) is judged against
   * what it would open, after the main walk has laid every other way up: laid alone, and climbed on from by another
   * laying walk that may cross approaches too (a staircase up a facade past a door is several runs), it is kept
   * when the walk then reaches ANY surface nothing else reached; otherwise it and every run laid after it go. Rounds
   * repeat while one is kept (a refused edge whose foot only a kept run reaches is tried in the next round).
   * Exploration first: 10326's 300 % ramp beside its back doors is the only way to the museum's upper floor, and
   * 42670's 400 % facade runs the only way onto its upper storeys; 2504's 150 % run across Door 2's line opened
   * nothing the plan did not reach already, and stays refused. Each kept chain is verified (`holds`). A refused run
   * whose columns an earlier run has taken since (`no-run` when it is retried) is retried with those runs lifted
   * (`liftBlockers`), kept only where the walk then reaches MORE surfaces than with them (41732 at 300 % turn 90); a
   * chain that is not kept is undone whole, a run it absorbed included (`rollback`).
   */
  const approachPass = (): void => {
    for (let round = 0; round < LANE_ROUNDS; round++) {
      let kept = false;
      for (const [rk, { p, q }] of [...approachDeferred]) {
        const reach = walkScaledColliders(grid);
        if (reach.visited.has(grid.key(q.x, q.z, q.t))) { approachDeferred.delete(rk); continue; }
        if (!reach.visited.has(grid.key(p.x, p.z, p.t))) continue;
        const snapshot = [...edits];
        approachAllowed = true;
        let e = planRun(p, q, reach.visited);
        approachDeferred.delete(rk);
        let displaced: Array<{ at: number; e: RunEdit }> = [];
        if (e === 'no-run') {
          displaced = liftBlockers(p, q);
          if (displaced.length) {
            e = planRun(p, q, walkScaledColliders(grid).visited);
            if (typeof e === 'string') { putBack(displaced); displaced = []; }
            else displaced = keepUnneeded(displaced, e);
          }
        }
        const mark = edits.length;
        if (typeof e !== 'string') { apply(e); edits.push(e); layingWalk(false); }
        approachAllowed = false;
        if (typeof e === 'string') continue;
        const walked = walkScaledColliders(grid);
        let opens = false;
        for (const k of walked.visited) if (!reach.visited.has(k)) { opens = true; break; }
        if (opens && (!displaced.length || walked.visited.size > reach.visited.size) && holds(walked)) {
          kept = true;
          // Judged against what it replaces: a run of the chain (not the retried one) that crosses an approach and
          // opens nothing the rest of the plan does not reach goes again, newest first - with every refusal lifted
          // the chain walk lays each refused column of a face at once (the terrace guard: 12 runs for 1).
          let size = walked.visited.size;
          for (let i = edits.length - 1; i > mark; i--) {
            const r = edits[i]!;
            if (!crossesApproach(r.to, r.columns, r.columns.map(c => c.top16))) continue;
            revert(r); edits.splice(i, 1);
            const without = walkScaledColliders(grid);
            if (without.visited.size >= size && holds(without)) { size = without.visited.size; continue; }
            edits.splice(i, 0, r); apply(r);
          }
          // Restored after all: no longer unrestored, nor listed as refused.
          const was = failedReason.get(rk);
          if (was !== undefined) { if (unrestored[was] > 0) unrestored[was]--; failedReason.delete(rk); }
          const at = refused.findIndex(r => refuseKey(r.from, r.to) === rk);
          if (at >= 0) refused.splice(at, 1);
          continue;
        }
        rollback(snapshot);
      }
      if (!kept) break;
    }
  };
  /**
   * THE SWAP PASS. A rise refused for want of a run (`no-run`) is often refused only because an earlier run holds a
   * column the run needs - its tread line, its landing or its foot (the arrival of a run that cannot be merged with
   * it). Which run takes a column is then the order the laying walk met them in, and a later fix that changes the
   * order takes one storey and gives another (42670 at 400 % turn 180: a one-tread run onto 45,15 took the foot of
   * the only climb to the 320 level). So, after the late pass: each such refused edge whose target is still
   * unreached lifts the runs that hold its columns (`liftBlockers`), is laid, and the laying walk runs again over
   * the freed columns (a lifted run's own rise is laid again where it still fits). Kept only where the target is
   * then reached, nothing reached before is lost (bar a floor a tread now covers and the lifted runs' own tread
   * tops) and the plan holds; otherwise everything goes back as it was.
   */
  let swapsKept = 0;
  const swapPass = (): void => {
    // A swap that is not kept puts the grid back exactly, so the walks are redone only after a kept one.
    let reach = walkScaledColliders(grid);
    for (const [rk, { p, q }] of [...noRunEdges]) {
      const qk = grid.key(q.x, q.z, q.t);
      if (reach.visited.has(qk) || !reach.visited.has(grid.key(p.x, p.z, p.t))) continue;
      const blocksBefore = laidTreadBlocks();
      const allLifted = liftBlockers(p, q);
      if (!allLifted.length) continue;
      const snapshot = [...edits];
      // What the walk reaches with the blockers lifted, without walking again: the walk before the lift plus the
      // floors their treads covered. A full walk per candidate was most of the pass's time (42670 at 400 % turn 180:
      // 1,413 lifts for 5 swaps, 26 s of a 41 s plan); whatever this over-reads, the checks below walk for real.
      const floorsFreed = new Set(allLifted.flatMap(l => l.e.columns.map(c => grid.key(c.x, c.z, c.floor16))));
      const freed: SurfaceSet = { has: k => reach.visited.has(k) || floorsFreed.has(k), size: reach.visited.size + floorsFreed.size, [Symbol.iterator]: () => [...reach.visited, ...floorsFreed][Symbol.iterator]() };
      const e = planRun(p, q, freed);
      if (typeof e === 'string') { putBack(allLifted); continue; }
      const lifted = keepUnneeded(allLifted, e);
      apply(e); edits.push(e); layingWalk(false);
      const walked = walkScaledColliders(grid);
      const liftedTops = new Set(lifted.flatMap(l => l.e.treadSurfaces.map(s => grid.key(s.x, s.z, s.t))));
      const loses = (was: ReachResult, now: ReachResult): boolean => {
        for (const k of was.visited) {
          if (now.visited.has(k) || liftedTops.has(k)) continue;
          const s = grid.unkey(k);
          if (treadFloor.get(colKey(s.x, s.z)) !== s.t) return true;
        }
        return false;
      };
      let lost = loses(reach, walked);
      // Nor may it shorten a straight walk in from the ground into any column it changed (the cross pass's walks,
      // `crossLaneProbes`) unless it is worth its sides, as the cross pass keeps a gateway: it reaches higher than
      // the plan did, or at least `CROSS_GATEWAY_MIN` more surfaces. Swaps that won 1-2 surfaces cost 21063's 300 %
      // east lane z 9.5 (7.13 -> 2.19 blocks) and north lane x 31.5; 10326's 150 % turn 180 swap that gives back a
      // whole level (2.62 -> 3.58 blocks) shortens one such walk and stays.
      const worthSides = walked.highest16 > reach.highest16 || walked.visited.size - reach.visited.size >= CROSS_GATEWAY_MIN;
      if (!lost && lane && !worthSides) {
        const was = new Set(snapshot);
        const changed = [...lifted.flatMap(l => l.e.columns), ...edits.filter(o => !was.has(o)).flatMap(o => o.columns)];
        const probes = crossLaneProbes(grid, reach.visited, changed).filter(pr => pr.from.y <= groundProbeY(f, !!carve?.size) + 1e-9);
        const now = laidTreadBlocks();
        lost = probes.some(pr => lane.walk(now, pr.from, pr.dir, LANE_CROSS) < lane.walk(blocksBefore, pr.from, pr.dir, LANE_CROSS) - LANE_SLACK);
      }
      if (!lost && walked.visited.has(qk) && holds(walked)) {
        noRunEdges.delete(rk);
        const was = failedReason.get(rk);
        if (was !== undefined) { if (unrestored[was] > 0) unrestored[was]--; failedReason.delete(rk); }
        const at = refused.findIndex(r => refuseKey(r.from, r.to) === rk);
        if (at >= 0) refused.splice(at, 1);
        reach = walked; swapsKept++;
        continue;
      }
      // Back as it was: the runs laid since the lift go (the ones laid back included), then every lifted run returns.
      rollback(snapshot);
      putBack(allLifted);
    }
  };
  const doorwayPass = (): void => {
    if (!doorColumns.size) return;
    let reach = walkScaledColliders(grid);
    for (const ck of doorColumns) {
      const x = Math.floor(ck / (grid.length + 2)) - 1, z = ck % (grid.length + 2) - 1;
      if (!grid.inside(x, z)) continue;
      for (const t of grid.surfaces(x, z)) {
        const q = { x, z, t };
        for (const [px, pz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]] as const) {
          if (!grid.inRing(px, pz)) continue;
          for (const tp of grid.surfaces(px, pz)) {
            const p = { x: px, z: pz, t: tp };
            if (!reach.visited.has(grid.key(px, pz, tp)) || grid.canMove(px, pz, tp, x, z, t)) continue;
            const ek = edgeKey(p, q);
            if (failed.has(ek)) continue;
            const e = planRun(p, q, reach.visited);
            if (e === 'no-rule') continue;
            if (typeof e === 'string') { refuse(p, q, e); if (!lastRefusalApproach) failed.add(ek); continue; }
            apply(e); edits.push(e);
            const walked = walkScaledColliders(grid);
            if (!holds(walked)) { revert(e); edits.pop(); refuse(p, q, 'verify'); failed.add(ek); continue; }
            reach = walked;
          }
        }
      }
    }
  };
  /**
   * THE LATE PASS. The main laying walk restores the rises it meets as it
   * walks; a surface it reaches only through a LATER run (the doorway pass)
   * has its own blocked rises never looked at, and the main plan never
   * targets a column holding a tread at any height. Both left 10261's lift
   * hill at 200 % with one riser unrestored (x 53 -> 54, 1.375 in the shipped
   * forms, 1.875 as the planner reads them): the hill's top is reached only
   * after the doorway pass, and the device player stopped there on every try
   * (Pixel round 2026-10-07j). So after the main plan and the doorway pass,
   * the laying walk runs again - verified run by run against the unassisted
   * walk (never block), reverted where it fails - with a tread-holding column
   * a target at another level than its tread's top (the run writes behind
   * `p`, never in the target's column), until a pass lays nothing new. It runs
   * last, so it only adds to the main plan.
   * A player walking STRAIGHT up a lane of 10261's lift hill still stopped
   * at x 39.7 at 200 % after this pass (that lane rises 1.75 every second
   * column; the plan reaches the top from the next lane), and at x 28.2 with
   * auto-jump alone: the LANE PASS below takes it, over the forms' own tops
   * (a run planned over full cells made the walk worse, x 30.7).
   */
  const latePass = (): void => {
    stackedTargets = true;
    const mark = edits.length, stats = { ...unrestored }, reasons = new Map(failedReason);
    pocketFrom = mark;
    /**
     * THE MODEL'S EDGE FROM THE GROUND. A rise from the ground (the pin plane)
     * onto the model that the 100 % rule covers but this size breaks is
     * restored even where the surface is reached some other way: a child
     * walks up to a model from wherever it stands. 10261's base at 200 % is a
     * 1.5-block rim along its west side (0.75 at 100 %), reached by the grid
     * walk only round the corner, and the Pixel player could not climb it at
     * z 7339-7344 (round 2026-10-07j). Only from the ground: there the walk
     * and the device read the same flat floor, so a tread cannot hide a riser
     * the planner's full-cell reading of a clearance form does not see. A
     * refusal is not counted: the surface is reached.
     */
    const edgeSweep = (retried: Set<string>): void => {
      const reach = walkScaledColliders(grid, undefined, SAFE_DROP16);
      for (const k of reach.visited) {
        const p = grid.unkey(k);
        if (p.t !== 0) continue;
        for (const [nx, nz] of [[p.x + 1, p.z], [p.x - 1, p.z], [p.x, p.z + 1], [p.x, p.z - 1]] as const) {
          if (!grid.inside(nx, nz)) continue;
          for (const t of grid.surfaces(nx, nz)) {
            const q = { x: nx, z: nz, t };
            if (t <= 0 || !reach.visited.has(grid.key(nx, nz, t)) || grid.canMove(p.x, p.z, 0, nx, nz, t)) continue;
            const rk = refuseKey(p, q);
            if (retried.has(rk)) continue;
            retried.add(rk);
            if (!grid.surfaces(p.x, p.z).includes(0)) continue;
            // The core planner, never `planRun`: its merge with an earlier run could not be undone by `until`'s revert.
            const e = planRunCore(p, q, reach.visited);
            if (typeof e === 'string') continue;
            e.edge = true;
            if (e.hard) e.hard.edge = true;
            apply(e); edits.push(e);
          }
        }
      }
    };
    const until = (verifyEach: boolean): void => {
      const retried = new Set<string>(), edged = new Set<string>();
      for (let pass = 0; pass < 16; pass++) {
        const count = edits.length;
        layingWalk(verifyEach, retried);
        // Verified as a batch by `latePass` (and, on its slow path, run by run below).
        if (!verifyEach) edgeSweep(edged);
        else {
          const mark = edits.length;
          edgeSweep(edged);
          for (let i = edits.length - 1; i >= mark; i--) {
            const e = edits[i]!;
            if (holds(walkScaledColliders(grid))) break;
            revert(e); edits.splice(i, 1);
          }
        }
        if (edits.length === count) break;
      }
    };
    // Fast: lay every late run, then verify once; only when that fails, again one verified run at a time.
    until(false);
    if (edits.length > mark && !holds(walkScaledColliders(grid))) {
      for (let i = edits.length - 1; i >= mark; i--) revert(edits[i]!);
      edits.length = mark;
      Object.assign(unrestored, stats);
      failedReason.clear();
      for (const [k, v] of reasons) failedReason.set(k, v);
      until(true);
    }
    stackedTargets = false;
    pocketFrom = undefined;
    if (edits.length > mark) {
      const now = walkScaledColliders(grid);
      for (const k of before.visited) {
        if (now.visited.has(k)) continue;
        const { x, z, t } = grid.unkey(k);
        if (treadFloor.get(colKey(x, z)) !== t) givenUp.add(k);
      }
    }
  };
  /**
   * THE CROSS PASS (SCALE-06, Saga round 30zi). A run the FINE walk admitted (`TreadRun.fine`: a rise over the
   * jump in the 1-block grid that the model's own scale climbs) is laid where the per-tick player may already
   * walk - the forms and the drawn studs climb where the grid reads a wall - and a run is a staircase one column
   * wide whose SIDES are walls as tall as its treads. 76419's fine runs along its south plate row at 200 % rose
   * three blocks across the boathouse slip, and the Saga stopped against the side of one where 30zg had walked
   * up the shore. So, after the lane pass, every fine run must leave each straight walk from the GROUND into a
   * column it writes, from two columns out along x and z (`crossLaneProbes`), no shorter than it was without
   * that run (`LANE_CROSS`, `LANE_SLACK`), over the shipped forms with every other tread laid. A run that shortens
   * one is reverted, newest first, unless it is the gateway to enough of the model (`CROSS_GATEWAY_PER_TREAD`),
   * the walk over the forms (climbing auto-jump's 1.2) then loses any surface (a climb is worth its sides), a
   * later run writes over it (it is that run's floor), or its removal takes a surface the unassisted walk reached. It runs after
   * the lane pass because a lane run can climb on from a fine run's top (21061 at 150 %: 8.46 -> 4.46 blocks when
   * it ran before). A reverted run is counted `verify`. Without `lane` (the grid-only callers) it checks nothing.
   * TODO(cross-pass-main): the jump-rule runs are not judged (76419 has one along the same row at x 16-19, a
   * 2-block side; months of device rounds stand on them) - judge them too once a round shows one in the way.
   */
  const crossPass = (): void => {
    if (!lane || !edits.some(e => e.run.fine || e.edge)) return;
    /** The forms with every run laid, and the walk over them (the probes' floors); rebuilt after a run is swapped. */
    const laidForms = (): { fg: ScaledColliderGrid; reach: ReachResult } => {
      const fg = new ScaledColliderGrid(lane.cells, dims, f, rotation, carve);
      for (const e of edits) for (const w of e.writes) fg.write(w.x, w.z, { ...w.block });
      return { fg, reach: walkScaledColliders(fg, undefined, SAFE_DROP16) };
    };
    let { fg, reach } = laidForms();
    /**
     * The forms with EVERY run laid, climbing only what auto-jump climbs (`AutoJumpGrid`), and the walk over them:
     * the same for every run judged until one is reverted,
     * so built once per revert (it was rebuilt per run, twice - here and in `gateway` - and was most of the pass's
     * cost: 76417 at 300 % under the carve, ~140 runs judged, 39 of a 57 s plan).
     */
    interface AllLaid { grid: AutoJumpGrid; reach: ReachResult; under: Map<RunEdit, Array<{ x: number; z: number; row: number; block: ColumnBlock | undefined }>> }
    let allLaid: AllLaid | undefined;
    const withEveryRun = (): AllLaid => {
      if (!allLaid) {
        // Laid run by run, keeping what each run's writes covered, so `formReach(e)` can lift one run off and back.
        const grid = new AutoJumpGrid(lane.cells, dims, f, rotation, carve);
        const under = new Map<RunEdit, Array<{ x: number; z: number; row: number; block: ColumnBlock | undefined }>>();
        for (const e of edits) {
          under.set(e, e.writes.map(w => ({ x: w.x, z: w.z, row: w.block.row, block: grid.blockAt(w.x, w.z, w.block.row) })));
          for (const w of e.writes) grid.write(w.x, w.z, { ...w.block });
        }
        allLaid = { grid, reach: walkScaledColliders(grid), under };
      }
      return allLaid;
    };
    /**
     * The walk over the forms with every run laid but `skip`: the shared grid with that run's writes lifted off
     * (what they covered put back) and laid again after. Exact because a run a later one writes over is never
     * judged (it is that run's floor), so nothing laid after `skip` sits in its cells.
     */
    const formReach = (skip?: RunEdit): ReachResult => {
      const all = withEveryRun();
      if (!skip) return all.reach;
      const g = all.grid, under = all.under.get(skip)!;
      for (let i = under.length - 1; i >= 0; i--) { const u = under[i]!; if (u.block) g.write(u.x, u.z, { ...u.block }); else g.erase(u.x, u.z, u.row); }
      const r = walkScaledColliders(g);
      for (const w of skip.writes) g.write(w.x, w.z, { ...w.block });
      return r;
    };
    const blocksOf = (skip?: RunEdit): TreadBlock[] => {
      const out = new Map<string, TreadBlock>();
      for (const e of edits) if (e !== skip) for (const w of e.writes) out.set(`${w.x},${w.block.row},${w.z}`, { x: w.x, y: w.block.row, z: w.z, lo: w.block.lo, hi: w.block.hi });
      return [...out.values()];
    };
    /**
     * The surfaces a run is the GATEWAY to: in the breadth-first walk from the ground over the forms with every run
     * laid (climbing auto-jump's 1.2, `AutoJumpGrid`), those first reached over one of the run's treads.
     */
    const gateway = (e: RunEdit): number => {
      const g = withEveryRun().grid;
      return gatewayCount(g, new Set(e.treadSurfaces.map(q => g.key(q.x, q.z, q.t))));
    };
    let reverted = false;
    for (let i = edits.length - 1; i >= 0; i--) {
      const e = edits[i]!;
      // A lane run had its own cross walks (`lanePass`); a run a later one writes over is that run's floor.
      if ((!e.run.fine && !e.edge) || e.run.lane) continue;
      const mine = new Set(e.writes.map(w => `${w.x},${w.block.row},${w.z}`));
      if (edits.slice(i + 1).some(o => o.writes.some(w => mine.has(`${w.x},${w.block.row},${w.z}`)))) continue;
      // Only walks that start on the GROUND: the way in from outside. Judged on every reached floor, the pass also
      // took the hill runs above 76419's south shore at 300 % (the straight climb there 7.25 -> 4.44 blocks), and
      // those climb more than their sides cost.
      const probes = crossLaneProbes(fg, reach.visited, e.columns).filter(pr => pr.from.y <= groundProbeY(f, !!carve?.size) + 1e-9);
      if (!probes.length) continue;
      const withRun = blocksOf(), withoutRun = blocksOf(e);
      const worse = probes.some(pr => lane.walk(withRun, pr.from, pr.dir, LANE_CROSS) < lane.walk(withoutRun, pr.from, pr.dir, LANE_CROSS) - LANE_SLACK);
      if (!worse) continue;
      // A SOFTENED run (`RunEdit.hard`) is judged against its jump-height form, the run the jump rule lays. Where its
      // side shortens a walk in MORE than that form's, it goes back to the jump's hops and is judged as that: auto-jump
      // climbs the softened one, so the walk below counts what it opens and would keep it whatever its side costs - on
      // 21063's 300 % east edge (z 39-40) two softened runs walled the flank lanes the Pixel climbed (10.38 -> 2.19
      // blocks; a tread 1.31 over the plate where the jump's stood 1.19, which auto-jump climbs). Where it costs no
      // more, it stays: judged against no run, 21063's 400 % climb at x 42 (to 10.0) went, its foot on the column where
      // the lane pass lays a gentle ramp beside the jump form (2026-10-17). The swap keeps the never-block invariant on
      // the full-cell grid as a revert does; where it would not, the softened run is judged as it is.
      if (e.hard) {
        const withHard = withoutRun.concat(e.hard.writes.map(w => ({ x: w.x, y: w.block.row, z: w.z, lo: w.block.lo, hi: w.block.hi })));
        // An EDGE run's softened form that costs no more than its jump form is still judged against no run below:
        // the plan reaches its top some other way, and its side is a wall a walk in from the ground meets (21063
        // at 400 %: the edge run along z 91 stopped the walks north at x 36.5-38.5, 7.56 -> 1.25 blocks, and a walk
        // west along its top fell 4 blocks off its end).
        const softOk = !probes.some(pr => lane.walk(withRun, pr.from, pr.dir, LANE_CROSS) < lane.walk(withHard, pr.from, pr.dir, LANE_CROSS) - LANE_SLACK);
        if (softOk && !e.edge) continue;
        if (!softOk) {
          const prior = walkScaledColliders(grid);
          revert(e); apply(e.hard); edits[i] = e.hard;
          if (neverBlocks(walkScaledColliders(grid), true, prior)) {
            allLaid = undefined; reverted = true;
            ({ fg, reach } = laidForms());
            // Judge the jump-height form next, at this index.
            i++;
            continue;
          }
          revert(e.hard); apply(e); edits[i] = e;
        }
      }
      // Kept when the walk over the FORMS loses any surface without it (bar its own tread tops; judged before the
      // gateway, which costs a walk of its own and only matters for a run that loses nothing): a climb is worth
      // its sides. Judged on the full-cell grid, a wall's rim read as a floor offered a way round that the shipped
      // forms do not, and 21061's 150 % reach fell 8.46 -> 4.25 blocks. The walk climbs only auto-jump's 1.2, as a
      // child on touch does: with the jump's 1.25 it found a way up 21063's east flank at 200 % without the run
      // there, the pass took the run, and the climb the Pixel walked to the lawn (round 30zi) stopped 3.7 blocks
      // up instead of 8.1.
      const reachWith = formReach(), reachWithout = formReach(e);
      const own = new Set(e.treadSurfaces.map(s => fg.key(s.x, s.z, s.t)));
      if (someReached(reachWith.visited, k => !own.has(k) && !reachWithout.visited.has(k))) continue;
      // Kept when it is the GATEWAY to enough of the model: 21063's east-flank run at 200 % is the first way to 115
      // surfaces (the road and the lawn the Pixel walked to in round 30zi); removed, the climb there stopped 3.7
      // blocks up instead of 8.1, though a grid walk found other ways round. 76419's boathouse run is the first way
      // to 8, a hut roof, and goes.
      if (gateway(e) >= Math.max(CROSS_GATEWAY_MIN, CROSS_GATEWAY_PER_TREAD * e.columns.length)) continue;
      // Never block on the full-cell grid too; what the other runs climb to is judged on the forms above (the
      // lane runs were proved there, and the full-cell reading can strand one the forms still reach).
      const prior = walkScaledColliders(grid);
      revert(e); edits.splice(i, 1);
      if (!neverBlocks(walkScaledColliders(grid), true, prior)) { edits.splice(i, 0, e); apply(e); continue; }
      refuse(e.run.from, e.run.to, 'verify');
      reverted = true;
      allLaid = undefined;
    }
    // The second guard pass reads the lane pass's form grid: lay it again without the reverted runs.
    if (reverted && formGrid) {
      formGrid = new ScaledColliderGrid(lane.cells, dims, f, rotation, carve);
      for (const e of edits) for (const w of e.writes) formGrid.write(w.x, w.z, { ...w.block });
    }
  };
  /**
   * THE DOOR-LINE PASS (IX-04, PROC-19). Last before the guards: every column line of every doorway (`doorApproachLines`,
   * walked as the simulator's `doorwayLines` walks it, `lane.doorLine`) that crosses over the shipped forms WITHOUT a
   * tread must still cross with every run laid. The rule above keeps a tread out of an approach only where it is a
   * wall the 100 % model never had there (`newWallAt`), and reads that wall in 100 % sixteenths: a tread within a
   * step of the model's own top at 100 % is a riser f times that at the wand's size. 71043 at 400 % (since gen-reach
   * ceaec7f1 changed which run takes those columns first) laid an 8-tread run along the row in front of both leaves of
   * its double door, up a carved ledge 4 blocks over the doorway's floor: each tread within 9/16 of the 100 % sill
   * under it, 2 blocks over it at 400 %, and no line from that side reached either door (the simulator's place-400-0
   * and place-400-90, 32 violations each). So, per doorway with a stopped line, the runs that write into its approach
   * go, newest first, each only where its removal crosses a stopped line again and the full-cell walk loses nothing
   * reached before it (`neverBlocks`, as the cross pass reverts); a run a later one writes over is that run's floor and
   * stays. A reverted run is counted `verify`. Without a door-line walk (the grid-only callers) it checks nothing.
   */
  const doorLinePass = (): void => {
    const walkLine = lane?.doorLine;
    if (!walkLine || !approachAt.size) return;
    const blocksOf = (list: readonly RunEdit[]): TreadBlock[] => {
      const out = new Map<string, TreadBlock>();
      for (const e of list) for (const w of e.writes) out.set(`${w.x},${w.block.row},${w.z}`, { x: w.x, y: w.block.row, z: w.z, lo: w.block.lo, hi: w.block.hi });
      return [...out.values()];
    };
    let reverted = false;
    approaches.forEach((a, d) => {
      const { floorY, k, sides } = doorApproachLines(a, dims, f, rotation);
      // The lines that cross with no tread laid: the doorway as the model and its forms leave it.
      const open = sides.flatMap(s => s.columns.filter(c => walkLine([], c, s.dir, floorY, k)).map(c => ({ c, dir: s.dir })));
      const stopped = (treads: readonly TreadBlock[]): number => open.reduce((n, l) => n + (walkLine(treads, l.c, l.dir, floorY, k) ? 0 : 1), 0);
      let count = stopped(blocksOf(edits));
      for (let i = edits.length - 1; i >= 0 && count > 0; i--) {
        const e = edits[i]!;
        if (!e.writes.some(w => (approachAt.get(colKey(w.x, w.z)) ?? []).some(x => x.d === d))) continue;
        const mine = new Set(e.writes.map(w => `${w.x},${w.block.row},${w.z}`));
        if (edits.slice(i + 1).some(o => o.writes.some(w => mine.has(`${w.x},${w.block.row},${w.z}`)))) continue;
        const without = stopped(blocksOf(edits.filter(o => o !== e)));
        if (without >= count) continue;
        const prior = walkScaledColliders(grid);
        revert(e); edits.splice(i, 1);
        if (!neverBlocks(walkScaledColliders(grid), true, prior)) { edits.splice(i, 0, e); apply(e); continue; }
        refuse(e.run.from, e.run.to, 'verify');
        count = without;
        reverted = true;
      }
    });
    // The second guard pass reads the lane pass's form grid: lay it again without the reverted runs.
    if (reverted && formGrid && lane) {
      formGrid = new ScaledColliderGrid(lane.cells, dims, f, rotation, carve);
      for (const e of edits) for (const w of e.writes) formGrid.write(w.x, w.z, { ...w.block });
    }
  };
  /**
   * THE LANE PASS (2026-10-07). Every pass above restores a surface only where the grid walk does not reach
   * it, and the grid walk climbs a jump (1.25) and takes any detour; a child on touch climbs by AUTO-JUMP
   * alone (Bedrock's touch default: an obstacle over 0.5 and at most 1.2 over the feet, sim/physics/body.ts
   * `autoJumpWanted`) and walks straight. 10261's lift hill at 200 % is reached by the grid walk from the next
   * lane, while a straight lane rises 1.25 at x 28.5 and 1.75 every second column from x 40 - the Pixel's
   * auto-jump-only climb stopped at pin + 28.2 on three tries (round 30k), as `_walk_line.ts --jump=auto` does.
   *
   * So, last: every rise between two surfaces the safe walk reaches, in adjacent columns of a straight LANE,
   * that is taller than auto-jump (`AUTO_JUMP16`) while within the 100 % rule, is offered a run whose hops
   * auto-jump climbs. A lane is a climb that continues: the column behind the foot holds a reached surface at
   * most an auto-jump under it, and the column past the top one at most an auto-jump over it - a hill or a
   * stair, not a wall's rim over a drop. Bottom up.
   *
   * The grid reads a clearance form as its whole cell, and at 200 % a form's columns differ by up to a block
   * (10261's x 30 is 12.0 where the grid reads 12.875), so a run planned on the grid alone raised lanes the
   * forms keep lower and the straight walk got WORSE (x 39.7 -> 30.7, tried twice). So each run is kept only
   * when `lane.walk` - the per-tick player with auto-jump over the shipped FORMS and every tread so far - walks
   * the lane from the run's landing into the column past the riser's top with it and did not without it
   * (`LANE_PAST`), and no straight walk INTO a column it writes, from two columns out along x or z, gets shorter
   * (`LANE_CROSS`, `LANE_SLACK`: a tread on another lane's approach is a new riser there); and the whole pass is
   * verified never to block over the form grid (all at once, then run by run when the batch fails), so it only
   * adds. Without `lane` (the grid-only callers) the pass lays nothing: certain-only.
   */
  const lanePass = (): void => {
    if (!lane) return;
    const walk = lane.walk;
    // The FORM grid: each column read from its OWN pieces of a clearance form, with every tread laid so far.
    const fg = new ScaledColliderGrid(lane.cells, dims, f, rotation, carve);
    for (const e of edits) for (const w of e.writes) fg.write(w.x, w.z, { ...w.block });
    const fBefore = walkScaledColliders(fg);
    let reach = walkScaledColliders(fg, undefined, SAFE_DROP16);
    /** Column key -> the floors lane treads replaced there (a column may hold treads at two levels). */
    const laneFloor = new Map<number, Set<number>>();
    const laneEdits: RunEdit[] = [];
    // The lane pass's protections are per column AND level: a tread laid under a track (10261's lower level, 10
    // blocks down) does not stop a run on the track over it. Within a body height of another run's tread or
    // arrival, the column is taken.
    const near = (t: number, spans: ReadonlyArray<readonly [number, number]>): boolean => spans && spans.some(([a, b]) => t >= a - PLAYER_NEED16 && t <= b + PLAYER_NEED16);
    const laneSpans = (x: number, z: number, arrivalsToo: boolean): Array<readonly [number, number]> => {
      const out: Array<readonly [number, number]> = [];
      for (const e of laneEdits) {
        for (const c of e.columns) if (c.x === x && c.z === z) out.push([c.floor16, c.top16]);
        if (arrivalsToo) for (const a of [e.to, e.landing]) if (a.x === x && a.z === z) out.push([a.t, a.t]);
      }
      return out;
    };
    const ground: RunGround = {
      g: fg, stacked: () => true,
      treadAt: (x, z, t) => near(t, laneSpans(x, z, false)),
      taken: (x, z, t) => near(t, laneSpans(x, z, true)),
      isTreadTop: q => laneEdits.some(e => e.columns.some(c => c.x === q.x && c.z === q.z && c.top16 === q.t)),
    };
    const reachedNear = (x: number, z: number, lo: number, hi: number): boolean => fg.inRing(x, z) && fg.surfaces(x, z).some(t => t >= lo && t <= hi && reach.visited.has(fg.key(x, z, t)));
    /**
     * This round's candidates, bottom up: a riser over auto-jump (and within two) from a REACHED surface `p` to
     * the next column's surface `q` (reached or not - a run makes it so, as every pass restores the unreached
     * under the 100 % rule), the lane continuing either side; each edge offered once over the whole pass.
     */
    const tried = new Set<string>();
    const scan = (): Array<{ p: Surface; q: Surface }> => {
      const out: Array<{ p: Surface; q: Surface }> = [];
      for (const k of reach.visited) {
        const p = fg.unkey(k);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = p.x + dx, nz = p.z + dz;
          if (!fg.inside(nx, nz)) continue;
          for (const t of fg.surfaces(nx, nz)) {
            const rise = t - p.t;
            if (rise <= AUTO_JUMP16 || rise > 2 * AUTO_JUMP16) continue;
            if (!reachedNear(p.x - dx, p.z - dz, p.t - AUTO_JUMP16, p.t)) continue;
            if (!fg.inRing(nx + dx, nz + dz) || !fg.surfaces(nx + dx, nz + dz).some(u => u >= t && u <= t + AUTO_JUMP16)) continue;
            const key = `${p.x},${p.z},${p.t}>${nx},${nz},${t}`;
            if (tried.has(key)) continue;
            tried.add(key);
            out.push({ p, q: { x: nx, z: nz, t } });
          }
        }
      }
      return out.sort((a, b) => a.p.t - b.p.t || a.p.x - b.p.x || a.p.z - b.p.z || a.q.x - b.q.x || a.q.z - b.q.z);
    };
    /** Every tread block laid so far, the main plan's then the lane pass's (the final pair per block). */
    let laidCache: { count: number; last: RunEdit | undefined; blocks: TreadBlock[] } | undefined;
    const laidBlocks = (): TreadBlock[] => {
      // Rebuilt only when the lane runs changed (thousands of walks read it between changes).
      const last = laneEdits[laneEdits.length - 1];
      if (laidCache && laidCache.count === laneEdits.length && laidCache.last === last) return laidCache.blocks;
      const out = new Map<string, TreadBlock>();
      for (const e of [...edits, ...laneEdits]) for (const w of e.writes) out.set(`${w.x},${w.block.row},${w.z}`, { x: w.x, y: w.block.row, z: w.z, lo: w.block.lo, hi: w.block.hi });
      laidCache = { count: laneEdits.length, last, blocks: [...out.values()] };
      return laidCache.blocks;
    };
    /**
     * Whether the auto-jump walker, starting on the run's landing (its column centre, its floor), walks along the
     * lane into the column past `q` (`LANE_PAST` into it): the lane is climbed.
     */
    const climbs = (e: RunEdit): boolean => {
      const dx = e.to.x - e.landing.x, dz = e.to.z - e.landing.z, n = Math.abs(dx) + Math.abs(dz);
      const dir = { x: Math.sign(dx), z: Math.sign(dz) }, goal = n + 0.5 + LANE_PAST;
      return walk(laidBlocks(), { x: e.landing.x + 0.5, y: e.landing.t / 16 + 0.01, z: e.landing.z + 0.5 }, dir, goal) >= goal - 1e-6;
    };
    const noteFloors = (e: RunEdit): void => {
      for (const c of e.columns) {
        const k = colKey(c.x, c.z);
        let set = laneFloor.get(k);
        if (!set) laneFloor.set(k, set = new Set());
        set.add(c.floor16);
      }
    };
    const laneApply = (e: RunEdit): void => {
      for (const w of e.writes) fg.write(w.x, w.z, w.block);
      noteFloors(e);
      laneEdits.push(e);
    };
    const laneRevert = (e: RunEdit): void => {
      for (let i = e.writes.length - 1; i >= 0; i--) {
        const w = e.writes[i]!;
        if (w.previous) fg.write(w.x, w.z, w.previous); else fg.erase(w.x, w.z, w.block.row);
      }
      laneEdits.splice(laneEdits.indexOf(e), 1);
      laneFloor.clear();
      for (const o of laneEdits) noteFloors(o);
    };
    /** Never block, over the form grid: every surface reached before the pass still is, save a floor a lane tread now covers. */
    const laneHolds = (): boolean => {
      const after = walkScaledColliders(fg);
      for (const k of fBefore.visited) {
        if (after.visited.has(k)) continue;
        const { x, z, t } = fg.unkey(k);
        if (!laneFloor.get(colKey(x, z))?.has(t)) return false;
      }
      return true;
    };
    const layRound = (candidates: ReadonlyArray<{ p: Surface; q: Surface }>, verifyEach: boolean): void => {
      for (const { p, q } of candidates) {
        // An earlier run may have raised p's column (then p is no longer a top) or made the rise climbable.
        if (p.t > 0 && !fg.blockWithTop(p.x, p.z, p.t)) continue;
        if (!fg.surfaces(q.x, q.z).includes(q.t) || q.t - p.t <= AUTO_JUMP16) continue;
        const e = planRunCore(p, q, reach.visited, AUTO_JUMP16, ground);
        if (typeof e === 'string') continue;
        // Already climbed from where the run would start (the forms climb where the grid reads a wall): no run.
        if (climbs(e)) continue;
        // Every straight lane INTO a column the run raises, from two columns out in each direction: a run must
        // not stop a walk it was not laid for (a tread on another lane's approach is a new riser there).
        // TODO(lane-pass-cost): the `was` walks repeat between runs that touch nothing near them; cache them per
        // probe until a run writes within its reach (~10 s per size and turn at 200-400 % on 10261, ~10,000 walks).
        const probes = crossLaneProbes(fg, reach.visited, e.columns);
        const was = probes.map(pr => walk(laidBlocks(), pr.from, pr.dir, LANE_CROSS));
        laneApply(e);
        const worse = probes.some((pr, i) => walk(laidBlocks(), pr.from, pr.dir, LANE_CROSS) < was[i]! - LANE_SLACK);
        if (worse || !climbs(e) || (verifyEach && !laneHolds())) laneRevert(e);
      }
    };
    /** Rounds until one lays nothing: a run up one riser reaches the foot of the next. */
    const lay = (verifyEach: boolean): void => {
      for (let round = 0; round < LANE_ROUNDS; round++) {
        const count = laneEdits.length;
        layRound(scan(), verifyEach);
        if (laneEdits.length === count) break;
        reach = walkScaledColliders(fg, undefined, SAFE_DROP16);
      }
    };
    lay(false);
    if (laneEdits.length && !laneHolds()) {
      for (let i = laneEdits.length - 1; i >= 0; i--) laneRevert(laneEdits[i]!);
      tried.clear();
      reach = walkScaledColliders(fg, undefined, SAFE_DROP16);
      lay(true);
    }
    // Into the plan: the main grid takes the lane treads as the runtime lays them (its row replaced). They are
    // proved by the walk and the form grid; the full-cell grid's own reach is reported, not re-judged.
    for (const e of laneEdits) {
      const writes = e.writes.map(w => ({ x: w.x, z: w.z, block: w.block, previous: grid.blockAt(w.x, w.z, w.block.row) ?? null }));
      for (const w of writes) grid.write(w.x, w.z, w.block);
      edits.push({ ...e, writes, run: { ...e.run, lane: true } });
    }
    // Every tread of the plan is laid in it (the main plan's at the start, the lane runs as they were kept).
    formGrid = fg;
  };
  /**
   * THE REACH GUARDS (2026-10-08, after Pixel round 30l; every reached edge and the form grid since 2026-10-11,
   * after round 30m). Every pass above makes surfaces reachable that the model, at this size, did not let a
   * child walk to - and the edges of that new reach are nobody's design: the lane pass took the Pixel player up
   * 10261's lift hill at 200 % to pin + (69.2, 42), and walking straight on past the top, where the track curves
   * away, it walked off the model at x ~81 and fell 43.5 blocks. Before the pass that edge was out of reach on
   * foot. And the model's own reach grows past its design with the size: a ledge a minifig drops off is, at
   * 200-400 %, a fall of two to four times its height for a player who stays player-sized. So, last: wherever a
   * surface the walk with the treads reaches meets a neighbouring column the body walks into at its height and,
   * walking straight on, falls more than `REACH_GUARD_DROP16` (`walkOffDrop`: a column catches the body only when
   * its top is no further down than the body has fallen while still over it, `WALK_OFF_FALL16`; the Pixel crossed
   * a ledge 3.6 blocks under 10261's lift top and fell the 43 past it, round 30m), that column gets a guard -
   * its empty cells filled from the surface's top to `REACH_GUARD_HEIGHT16` over it, as bedrock-interactives.ts
   * `planDropGuards` guards a doorway over a drop at export. The 100 % grid gets none (no plan is made there:
   * whatever it reaches is the model's own, at the scale the set was built for). Until 2026-10-11 only a FRESH
   * surface - reached now and NOT by the unassisted walk (`before`, which takes any jump, detour and drop) - was
   * guarded (COL-01).
   *
   * Certain only, never blocking. The grid here reads a clearance form as its whole cell, which over-reads
   * solid: a column it calls open is open and a fall it measures is at least that deep, so a guard stands only
   * over a certain fall. But a fall the full-cell reading HIDES is a fall all the same: 10261's lift top at
   * 200 % (round 30m, pin + (79.5, 43.6, 27.7) then +x) ends, in the shipped forms, at world x 80 on the z 27
   * lane - the form of cell (40, 13) covers only its north half - while this grid reads world columns 80 and 81
   * solid to 43.6 there, so the guard stood at x 82 and the device walked off at x 80 and fell 43 blocks. So
   * when the plan has the lane check it runs the SAME pass a second time over the FORM grid (every form as its
   * own pieces per world column, the treads and the first pass's guards laid), where that lane ends at an open
   * column; a column the form grid calls open holds no geometry either (a form is a superset of its geometry),
   * so its guards are as certain. Never in a doorway's column. A guard whose top a reached surface still steps
   * onto is raised a block (at most `GUARD_RAISES` times). And the guards are verified as a batch, then by
   * halves down to one column: every surface the walk reached with the treads that was reached before them,
   * and every surface reached without a fall past the limit, must still be reached, and no guard's top may be -
   * a column that fails is left unguarded and counted (`unguarded.verify`).
   * A column past the footprint cannot hold a guard (the runtime re-lays and clears only its boxes), so a fresh
   * surface on the border over a fall is CAPPED instead: the guard stands over its own top and the next column
   * in becomes the edge (10261 at 200 %: the lift's north side runs along z 0). A surface of the model's OWN
   * reach on the border is never capped (a cap gives up the column, and the model's reach is kept whole), and a
   * border edge left open (a doorway's column, the model's own, a cap that fails the check) is counted as
   * `pastEdge` (`TODO(reach-guards)`: a guard ring outside the footprint would need the runtime's boxes widened).
   */
  /** One guard column: its spans (merged where they overlap; each is clear, as every span is), and the writes laying it. */
  interface Guard { x: number; z: number; spans: Array<[number, number]>; drop16: number; edges: number; caps: Surface[]; writes: Array<{ block: ColumnBlock; previous: ColumnBlock | null }>; laid: boolean }
  const mergeSpans = (spans: ReadonlyArray<readonly [number, number]>): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (const [a, b] of [...spans].sort((p, q) => p[0] - q[0])) {
      const last = out[out.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b); else if (b > a) out.push([a, b]);
    }
    return out;
  };
  /** Lay a guard's spans in grid `g` (a solid already in a row - a slab's underside, a capped surface's own top - is joined, not replaced). */
  const layGuard = (g: ScaledColliderGrid, guard: Guard): void => {
    guard.writes = [];
    for (const [a, b] of guard.spans) {
      for (let row = Math.floor(a / 16); row * 16 < b; row++) {
        const l = Math.max(0, a - row * 16), h = Math.min(16, b - row * 16);
        if (h <= l) continue;
        const previous = g.blockAt(guard.x, guard.z, row) ?? null;
        const block: ColumnBlock = previous ? { row, lo: Math.min(l, previous.lo), hi: Math.max(h, previous.hi), src16: previous.src16 } : { row, lo: l, hi: h, src16: a };
        guard.writes.push({ block, previous });
        g.write(guard.x, guard.z, block);
      }
    }
    guard.laid = true;
  };
  const unlayGuard = (g: ScaledColliderGrid, guard: Guard): void => {
    for (let i = guard.writes.length - 1; i >= 0; i--) {
      const w = guard.writes[i]!;
      if (w.previous) g.write(guard.x, guard.z, w.previous); else g.erase(guard.x, guard.z, w.block.row);
    }
    guard.writes = [];
    guard.laid = false;
  };
  /** The highest top at or under `t` in a column of `g` (the ground, 0, when none). */
  const topUnder = (g: ScaledColliderGrid, x: number, z: number, t: number): number => {
    let landing = 0;
    for (const b of g.column(x, z).blocks) { const top = b.row * 16 + b.hi; if (top <= t && top > landing) landing = top; }
    return landing;
  };
  /**
   * The fall (sixteenths) a player walking straight off surface `s` toward (dx, dz) takes, by `WALK_OFF_FALL16`:
   * column k past the edge catches the body when its top is no further down than the body has fallen while still
   * over it; a solid the body meets in column k while still over column k - 1 (anything in the column from the
   * body's height then to the top of its head) stops it, and it drops in column k - 1; past the footprint there
   * is only the ground. Not caught by the last column of the table, the body has fallen past the limit already.
   */
  const walkOffDrop = (g: ScaledColliderGrid, s: Surface, dx: number, dz: number): number => {
    let previous = 0;
    for (let k = 1; k < WALK_OFF_FALL16.length; k++) {
      const x = s.x + k * dx, z = s.z + k * dz;
      const inside = g.inside(x, z);
      if (k > 1 && inside && !g.clear(x, z, s.t - WALK_OFF_FALL16[k - 1]!, s.t + PLAYER_NEED16)) return s.t - previous;
      const top = inside ? topUnder(g, x, z, s.t) : 0;
      if (top >= s.t - WALK_OFF_FALL16[k]!) return s.t - top;
      previous = top;
    }
    return s.t - previous;
  };
  /** The guards laid so far, by the pass that laid them, and the counts the report carries. */
  const guardsLaid: Guard[] = [];
  const guardCounts = { capped: 0, formColumns: 0, unguarded: { door: 0, verify: 0 }, pastEdge: 0 };
  /**
   * One guard pass over grid `g` with its treads laid: `base` is the unassisted walk over that grid (what is
   * the model's own reach there), `prior` the guards an earlier pass laid, written into `g` first so they read
   * as walls and are never laid twice. Returns the guards this pass kept (their writes are in `g`).
   */
  const guardPass = (g: ScaledColliderGrid, base: ReachResult, prior: readonly Guard[]): Guard[] => {
    for (const p of prior) layGuard(g, { ...p, spans: p.spans.map(([a, b]) => [a, b] as [number, number]), writes: [], laid: false });
    const reached = walkScaledColliders(g);
    const top16 = g.height * 16;
    /** Every reached surface inside the footprint, high enough that a fall from it can pass the limit; fresh = not the model's own reach. */
    const standing: Array<Surface & { fresh: boolean }> = [];
    for (const k of reached.visited) {
      const s = g.unkey(k);
      if (g.inside(s.x, s.z) && s.t > REACH_GUARD_DROP16) standing.push({ ...s, fresh: !base.visited.has(k) });
    }
    if (!standing.length) return [];
    // In a fixed order (the plan is pure).
    standing.sort((p, q) => p.x - q.x || p.z - q.z || p.t - q.t);
    const unguarded = { door: 0, verify: 0 };
    let pastEdge = 0;
    const guards = new Map<number, Guard>();
    const add = (x: number, z: number, span: [number, number], drop16: number, cap?: Surface): void => {
      const ck = colKey(x, z);
      let guard = guards.get(ck);
      if (!guard) guards.set(ck, guard = { x, z, spans: [], drop16, edges: 0, caps: [], writes: [], laid: false });
      if (cap) guard.caps.push(cap);
      guard.spans = mergeSpans([...guard.spans, span]);
      guard.drop16 = Math.max(guard.drop16, drop16);
      guard.edges++;
    };
    const sides = (s: Surface): Array<readonly [number, number]> => [[s.x + 1, s.z], [s.x - 1, s.z], [s.x, s.z + 1], [s.x, s.z - 1]];
    // 1. THE FOOTPRINT'S BORDER. Past it there is no column to guard (the runtime re-lays and clears only its
    //    boxes), so a fresh surface on the border over a fall to the ground is CAPPED: its own column takes the
    //    guard over its top, and the next column in becomes the edge, held by a wall instead of a fall. It gives up
    //    a column of the reach the treads made - never the model's own, whose border edge stays open (`pastEdge`).
    for (const s of standing) {
      const out = sides(s).filter(([nx, nz]) => !g.inside(nx, nz)).length;
      if (!out) continue;
      if (!s.fresh || doorColumns.has(colKey(s.x, s.z))) { pastEdge += out; continue; }
      // A column with two fresh border surfaces (a deck over a deck) caps both.
      add(s.x, s.z, [s.t, Math.min(top16, s.t + REACH_GUARD_HEIGHT16)], s.t, s);
    }
    for (const guard of guards.values()) layGuard(g, guard);
    const capped = new Set<number>([...guards.values()].flatMap(guard => guard.caps.map(c => g.key(c.x, c.z, c.t))));
    // 2. EVERY OTHER EDGE, read with the caps laid: a column the body walks into at a reached surface's height
    //    and, walking straight on, falls more than the limit (`walkOffDrop`) takes a guard over that surface's top.
    const edged = new Set<number>();
    for (const s of standing) {
      if (capped.has(g.key(s.x, s.z, s.t))) continue;
      for (const [nx, nz] of sides(s)) {
        if (!g.inside(nx, nz)) continue;
        const ck = colKey(nx, nz);
        // A capped column is a wall now (should anything step onto its top, the raise and the check below see it).
        if (guards.get(ck)?.caps.length) continue;
        // A wall or a step up within the body's height: the body does not go over an edge into this column.
        if (!g.clear(nx, nz, s.t, s.t + PLAYER_NEED16)) continue;
        const drop16 = walkOffDrop(g, s, nx - s.x, nz - s.z);
        if (drop16 <= REACH_GUARD_DROP16) continue;
        if (doorColumns.has(ck)) { unguarded.door++; continue; }
        add(nx, nz, [s.t, Math.min(top16, s.t + REACH_GUARD_HEIGHT16)], drop16);
        edged.add(ck);
      }
    }
    // Laid only after every edge is read: a guard laid early would read as a wall to the next surface's edge.
    for (const ck of edged) layGuard(g, guards.get(ck)!);
    const all = [...guards.values()];
    // What the guards must keep: the old reach that survived the treads, every run's target and tread (the treads'
    // own never-block rule), and every surface walked to without a fall past the limit, with the treads and
    // without any guard - save a capped surface itself, and save the LEDGE a guard stands over: the highest top
    // under the guard's foot in its column (10261's ledge 3.6 blocks under the lift top, which the walk-off
    // overshoots and the guard now keeps the body from dropping onto) and any surface there within a body's
    // height under the foot (its headroom is the guard's). Those are given up from this side; anything reached
    // only through them still has to be reached, or the guard fails the check below.
    for (const guard of all) unlayGuard(g, guard);
    const shadowed = (k: number): boolean => {
      const s = g.unkey(k), guard = guards.get(colKey(s.x, s.z));
      return !!guard && guard.spans.some(([a]) => s.t <= a && (s.t > a - PLAYER_NEED16 || s.t === topUnder(g, s.x, s.z, a)));
    };
    const keep: number[] = [...walkScaledColliders(g, undefined, REACH_GUARD_DROP16).visited].filter(k => !capped.has(k) && !shadowed(k));
    for (const k of reached.visited) if (base.visited.has(k)) keep.push(k);
    for (const e of edits) for (const s of [e.to, ...e.treadSurfaces]) { const k = g.key(s.x, s.z, s.t); if (reached.visited.has(k)) keep.push(k); }
    for (const guard of all) layGuard(g, guard);
    const topReached = (guard: Guard, walked: ReachResult): boolean => guard.spans.some(([, b]) => walked.visited.has(g.key(guard.x, guard.z, b)));
    // A guard a reached surface steps onto is no rail: raise it a block (the walk is redone after each round).
    for (let raise = 0; raise < GUARD_RAISES; raise++) {
      const walked = walkScaledColliders(g);
      const hit = all.filter(guard => topReached(guard, walked));
      if (!hit.length) break;
      for (const guard of hit) { unlayGuard(g, guard); guard.spans = mergeSpans(guard.spans.map(([a, b]) => [a, Math.min(top16, b + 16)] as [number, number])); layGuard(g, guard); }
    }
    const fine = (): boolean => {
      const walked = walkScaledColliders(g);
      return keep.every(k => walked.visited.has(k)) && !all.some(guard => guard.laid && topReached(guard, walked));
    };
    // Verified as a batch, then by halves: a half that fails is split until the failing columns stand alone.
    const settle = (batch: Guard[]): void => {
      for (const guard of batch) if (!guard.laid) layGuard(g, guard);
      if (fine()) return;
      for (const guard of batch) unlayGuard(g, guard);
      if (batch.length === 1) { if (batch[0]!.caps.length) pastEdge += batch[0]!.edges; else unguarded.verify += batch[0]!.edges; return; }
      const mid = batch.length >> 1;
      settle(batch.slice(0, mid));
      settle(batch.slice(mid));
    };
    if (!fine()) { for (const guard of all) unlayGuard(g, guard); settle(all); }
    guardCounts.unguarded.door += unguarded.door; guardCounts.unguarded.verify += unguarded.verify; guardCounts.pastEdge += pastEdge;
    return all.filter(guard => guard.laid);
  };
  /**
   * The guard passes: over the full-cell grid, then - with the lane check, which brings the forms - over the
   * form grid with the first pass's guards laid. The form grid's own unassisted walk is its base (the main
   * plan's `before` is the full-cell grid's).
   */
  const guardPasses = (): void => {
    const first = guardPass(grid, before, []);
    guardsLaid.push(...first);
    if (formGrid) {
      const second = guardPass(formGrid, walkScaledColliders(new ScaledColliderGrid(lane!.cells, dims, f, rotation, carve)), first);
      guardsLaid.push(...second);
      guardCounts.formColumns = second.length;
    }
    if (!guardsLaid.length) return;
    guardCounts.capped = guardsLaid.filter(guard => guard.caps.length).length;
    const out = new Map<string, TreadBlock>();
    for (const guard of guardsLaid) for (const w of guard.writes) out.set(`${guard.x},${w.block.row},${guard.z}`, { x: guard.x, y: w.block.row, z: guard.z, lo: w.block.lo, hi: w.block.hi });
    guardBlocks = [...out.values()];
    guardReport = {
      columns: guardsLaid.length, capped: guardCounts.capped, formColumns: guardCounts.formColumns, blocks: guardBlocks.length, unguarded: guardCounts.unguarded, pastEdge: guardCounts.pastEdge,
      sample: guardsLaid.slice(0, MAX_REFUSED_REPORTED).map(guard => ({ x: guard.x, z: guard.z, lo16: guard.spans[0]![0], hi16: guard.spans[guard.spans.length - 1]![1], drop16: guard.drop16, ...(guard.caps.length ? { cap: true as const } : {}) })),
    };
  };
  // Fast path: one laying walk, then a single verification from scratch.
  layingWalk(false);
  let after = walkScaledColliders(grid);
  if (holds(after)) { approachPass(); doorwayPass(); latePass(); if (swap) { swapPass(); stats.swaps = swapsKept; } lanePass(); crossPass(); doorLinePass(); guardPasses(); return report(walkScaledColliders(grid), edits, true); }
  // Slow path: undo everything and re-plan one run at a time, each verified
  // against the unassisted walk, until a pass lays nothing new.
  for (let i = edits.length - 1; i >= 0; i--) revert(edits[i]!);
  edits.length = 0; failed.clear(); arrivals.clear();
  unrestored['no-run'] = 0; unrestored.headroom = 0; unrestored.verify = 0; refused.length = 0; refusedTargets.length = 0; failedReason.clear(); noRunEdges.clear();
  for (let pass = 0; pass < 64; pass++) {
    const count = edits.length;
    layingWalk(true);
    if (edits.length === count) break;
  }
  after = walkScaledColliders(grid);
  if (holds(after)) { approachPass(); doorwayPass(); latePass(); if (swap) { swapPass(); stats.swaps = swapsKept; } lanePass(); crossPass(); doorLinePass(); guardPasses(); return report(walkScaledColliders(grid), edits, true); }
  for (let i = edits.length - 1; i >= 0; i--) revert(edits[i]!);
  edits.length = 0;
  return report(walkScaledColliders(grid), [], false);
}

/** Sixteenths above the pin as blocks at 100 % (comparable across sizes), two decimals. */
export const blocksAt100 = (t16: number, f: number): number => Math.round(t16 / 16 / f * 100) / 100;
