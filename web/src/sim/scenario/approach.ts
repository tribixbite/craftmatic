/**
 * Where a child would stand to touch something: a spot within reach of the
 * target where the player's box is free and stands on a floor, and from
 * whose eye the tap's ray picks THAT target first (no nearer entity box or
 * selectable block in the way). Searched on rings round the target's pick
 * point, nearest the player's current position first.
 *
 * No spot at all is a finding in itself: the target cannot be tapped by
 * anyone standing in the world (the tap-target-reachable invariant).
 */

import type { Vec3 } from '../core/vec.js';
import type { SimEngine } from '../core/engine.js';
import type { SimEntity } from '../entity/entity.js';
import { boxCentreAim, lookAt, nearPickPoint, pick } from '../input/touch.js';
import { PLAYER_EYE_HEIGHT, PLAYER_HEIGHT, PLAYER_WIDTH } from '../physics/body.js';
import { quirkValue } from '../quirks/registry.js';
import { pickBoxes, raycastBlocks } from '../input/ray.js';

/** A standing spot and how far its eye is from the target's pick point. */
export interface ApproachSpot { feet: Vec3; distance: number; /** The point the child aims at from `feet` (the pick box nearest its eye). */ aim: Vec3 }

/** Whether the player's box stands free at `feet` on something solid within a sixteenth under it. */
export function standsAt(engine: SimEngine, dimension: string, feet: Vec3): boolean {
  const w = engine.dimension(dimension), h = PLAYER_WIDTH / 2;
  if (!w.isLoaded(feet.x, feet.z)) return false;
  if (w.overlapping({ x0: feet.x - h, y0: feet.y, z0: feet.z - h, x1: feet.x + h, y1: feet.y + PLAYER_HEIGHT, z1: feet.z + h }, 0.01)) return false;
  return !!w.overlapping({ x0: feet.x - h, y0: feet.y - 0.07, z0: feet.z - h, x1: feet.x + h, y1: feet.y - 0.001, z1: feet.z + h }, 0.0005);
}

/** The floor a player dropped at (x, z) from `fromY` stands on, if any within `depth`. */
export function floorBelow(engine: SimEngine, dimension: string, x: number, fromY: number, z: number, depth = 4): number | undefined {
  const w = engine.dimension(dimension);
  // The highest collision top under each of the box's corners and centre; the player stands on the highest.
  const h = PLAYER_WIDTH / 2 - 0.01;
  let top = -Infinity;
  for (const [dx, dz] of [[0, 0], [-h, -h], [h, -h], [-h, h], [h, h]] as const) top = Math.max(top, w.supportBelow(x + dx, fromY, z + dz, Math.ceil(depth) + 1));
  return top > fromY - depth ? top : undefined;
}

/** How far above and below the target's pick point a standing floor is searched (blocks): a child reaches up to a shelf and down to the floor. */
const APPROACH_LEVELS = { above: 3, below: 3 };

/**
 * Every floor a player can stand on in the column at (x, z) between `top` and `bottom`: the collision tops
 * `floorBelow` finds scanning down in half-block steps, deduplicated.
 */
function floorsIn(engine: SimEngine, dimension: string, x: number, z: number, top: number, bottom: number): number[] {
  const out: number[] = [];
  for (let from = top; from >= bottom; from -= 0.5) {
    const y = floorBelow(engine, dimension, x, from, z, 0.5);
    if (y !== undefined && !out.some(o => Math.abs(o - y) < 1e-6)) out.push(y);
  }
  return out;
}

/** How a spot is chosen. */
export interface ApproachOptions {
  /**
   * Prefer spots IN FRONT of the target: nothing solid (a collision box) between the eye and the point aimed
   * at, short of the last `SIGHT_MARGIN`. What a child does when a moving part answers "it is behind a wall
   * from here - step in front of it": it moves to where it sees the part, not merely to the next spot the
   * tap ray reaches through a collider (a collider has no selection box, so the ray passes it).
   */
  inFront?: boolean;
  /**
   * Spots where the child may NOT stand (the feet given): a door that answers "something is standing in the
   * door - step out to close it" is closed from outside its doorway, so the child steps out of the doorway's
   * closed cells before it taps again.
   */
  notWhere?: (feet: Vec3) => boolean;
  /**
   * Where the child's finger lands, from wherever it stands (default: the centre of the target's nearest pick box,
   * `boxCentreAim`): the rings are searched round this point too. A furniture seat is tapped where the model DRAWS its
   * seat, which need not be inside the seat entity's pick box (SEAT-04, Pixel round 28a).
   */
  aim?: (player: SimEntity, target: SimEntity) => Vec3;
  /**
   * Keep every standing spot within reach of the aim, whatever the tap's ray picks from it (default: only the spots
   * from which it picks the target): for a check that judges what a tap at the aim picks.
   */
  anyPick?: boolean;
}

/**
 * The rings (blocks from the target's pick point) a child stepping IN FRONT of a part also stands on (`inFront`),
 * inside the first ring of the ordinary search. A window set in a recess has its only clear view from right before
 * its pane: 3600's Window 8 refused every tap from the four spots the 1.2-block ring gave (each saw it past a wall's
 * edge) while a tap from 0.9 in front of it, in the room it looks into, opened it (`_ix_tap_probe`, census
 * 2026-11-07). Only the retry after a refusal searches them, so a part tapped from the ordinary first spot is
 * tapped from where it always was.
 */
export const IN_FRONT_RINGS: readonly number[] = [0.6, 0.9];

/** The last stretch (blocks) of a sight line that is the target's own frame, never a wall. */
export const SIGHT_MARGIN = 0.5;

/** Whether nothing solid stands between `eye` and `aim`, short of the last `SIGHT_MARGIN`. */
export function sightClear(engine: SimEngine, dimension: string, eye: Vec3, aim: Vec3): boolean {
  const d = { x: aim.x - eye.x, y: aim.y - eye.y, z: aim.z - eye.z }, len = Math.hypot(d.x, d.y, d.z);
  if (len <= SIGHT_MARGIN) return true;
  return !raycastBlocks(engine.dimension(dimension), eye, d, len - SIGHT_MARGIN, { useCollision: true });
}

/**
 * Find a spot from which a tap picks `target`, skipping spots within a block of
 * `exclude` (ones already tried). Leaves the player where it was (it looks and
 * moves only to test), and returns the spot (with the point the child aims at
 * from there) or undefined.
 *
 * The rings are searched round the pick point nearest the player; at every ring
 * point EVERY floor from `APPROACH_LEVELS.above` over the pick point down to
 * `below` under the player's eye level is a candidate, and from each the child
 * aims at the pick box nearest its eye. Until 2026-09-30 only three floor heights
 * were tried, all a little under eye level with the pick point, so a part lying
 * on the floor the child stands on (31141's Turnable 1), or a part a child looks
 * down at from a plinth (71040's gate), had no spot at all.
 */
export function findApproach(engine: SimEngine, player: SimEntity, target: SimEntity, reach = quirkValue('tap-is-hit', 'reachBlocks') - 0.5, exclude: readonly Vec3[] = [], options: ApproachOptions = {}): ApproachSpot | undefined {
  return approachSpots(engine, player, target, reach, exclude, options, 1)[0];
}

/**
 * Every spot (up to `limit`, best first) from which a tap picks `target` - `findApproach`'s search, all of it:
 * a failed tap is judged over every spot a child could have tried (is the part hidden by the MODEL from all of
 * them?). Leaves the player where it was.
 */
export function approachSpots(engine: SimEngine, player: SimEntity, target: SimEntity, reach = quirkValue('tap-is-hit', 'reachBlocks') - 0.5, exclude: readonly Vec3[] = [], options: ApproachOptions = {}, limit = Infinity): ApproachSpot[] {
  const saved = { loc: { ...player.location }, rot: { ...player.rotation } };
  const aimAt = options.aim ?? boxCentreAim;
  const a = aimAt(player, target);
  const rings = [...(options.inFront ? IN_FRONT_RINGS : []), 1.2, 1.8, 2.5, 3.2, 4].filter(r => r <= reach);
  let found = searchSpots(engine, player, target, reach, exclude, options, limit, saved.loc, { centre: a, rings, top: a.y + APPROACH_LEVELS.above, bottom: a.y - PLAYER_EYE_HEIGHT - APPROACH_LEVELS.below, aim: aimAt });
  if (!found.length && !options.aim) {
    // A part BIGGER than the reach (a 400 % door: a 10-block box whose middle stands 5 blocks over its floor; 60380's
    // turntable, 3.7 blocks across): no spot is within reach of a box's centre, yet a tap picks it at any point of a
    // box within reach (quirk `tap-is-hit`), as a child taps the near part of a big door. Searched only when the
    // centre search found nothing, so every part it serves keeps its spots (child play 2026-10-08: 41732 Door 2,
    // 76417 Door 2 and Gate 1, 60380 Turnable 1 had none at 400 %).
    const boxes = pickBoxes(target);
    if (boxes.length) {
      const x0 = Math.min(...boxes.map(b => b.x0)), x1 = Math.max(...boxes.map(b => b.x1)), z0 = Math.min(...boxes.map(b => b.z0)), z1 = Math.max(...boxes.map(b => b.z1));
      const y0 = Math.min(...boxes.map(b => b.y0)), y1 = Math.max(...boxes.map(b => b.y1)), half = Math.hypot(x1 - x0, z1 - z0) / 2;
      const near = { centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }, rings: FALLBACK_RINGS.filter(r => r <= reach + 1e-9).map(r => r + half), angles: FALLBACK_ANGLES, top: y1 + APPROACH_LEVELS.above, aim: nearPickPoint };
      found = searchSpots(engine, player, target, reach, exclude, options, limit, saved.loc, { ...near, bottom: y0 - PLAYER_EYE_HEIGHT - APPROACH_LEVELS.below });
      // A floor further under the part than `APPROACH_LEVELS.below` whose eye is still within reach of the box's near
      // point: the last resort, so every part an earlier search served keeps its spot. 5482's Window 7 (census
      // 2026-11-16) has its only floor 5.7 blocks under its box, the eye 4.1 under it and 4.4 from it, inside the
      // 4.5-block pick; the model's own reach test (`outOfReachByModel`) searched there and called it the pack's.
      if (!found.length) found = searchSpots(engine, player, target, reach, exclude, options, limit, saved.loc, { ...near, top: y0 - PLAYER_EYE_HEIGHT - APPROACH_LEVELS.below, bottom: y0 - PLAYER_EYE_HEIGHT - reach });
    }
  }
  player.location = saved.loc; player.rotation = saved.rot;
  return found;
}

/** One ring search of `approachSpots`: the rings round `centre`, every floor between `top` and `bottom`, the child aiming at `aim` from each. */
interface SpotSearch { centre: Vec3; rings: readonly number[]; /** Points per ring (16 by default). */ angles?: number; top: number; bottom: number; aim: (player: SimEntity, target: SimEntity) => Vec3 }

/**
 * The big-part search's rings (blocks past the boxes' half-diagonal) and points per ring: denser than the centre
 * search, as the floors a child reaches a big part from can be a narrow ledge (60380's turntable at 400 %: two
 * standable spots within reach, 5.5 blocks from its middle).
 */
const FALLBACK_RINGS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5];
const FALLBACK_ANGLES = 48;

/** The spots one `SpotSearch` finds (best first, up to `limit`), from which a tap at its aim picks `target`. Moves the player; the caller restores it. */
function searchSpots(engine: SimEngine, player: SimEntity, target: SimEntity, reach: number, exclude: readonly Vec3[], options: ApproachOptions, limit: number, from: Vec3, search: SpotSearch): ApproachSpot[] {
  const candidates: Array<ApproachSpot & { fromPlayer: number; clear?: boolean }> = [];
  for (const r of search.rings) {
    const n = search.angles ?? 16;
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * Math.PI * 2;
      const x = search.centre.x + Math.cos(ang) * r, z = search.centre.z + Math.sin(ang) * r;
      for (const y of floorsIn(engine, player.dimension, x, z, search.top, search.bottom)) {
        const feet = { x, y, z };
        if (!standsAt(engine, player.dimension, feet)) continue;
        player.location = feet;
        const aim = search.aim(player, target), eye = player.headLocation();
        const d = Math.hypot(eye.x - aim.x, eye.y - aim.y, eye.z - aim.z);
        if (d > reach) continue;
        candidates.push({ feet, aim, distance: d, fromPlayer: Math.hypot(x - from.x, z - from.z), ...(options.inFront ? { clear: sightClear(engine, player.dimension, eye, aim) } : {}) });
      }
    }
  }
  // "Step in front of it": with `inFront`, spots from which nothing solid stands between the eye and the part come first.
  candidates.sort((p, q) => (options.inFront ? Number(!!q.clear) - Number(!!p.clear) : 0) || p.distance - q.distance || p.fromPlayer - q.fromPlayer);
  const found: ApproachSpot[] = [];
  for (const c of candidates) {
    if (found.length >= limit) break;
    if (exclude.some(e => Math.hypot(e.x - c.feet.x, e.z - c.feet.z) < 1)) continue;
    if (options.notWhere?.(c.feet)) continue;
    player.location = { ...c.feet };
    lookAt(player, c.aim);
    if (options.anyPick || pick(engine, player).entity === target) found.push({ feet: c.feet, aim: c.aim, distance: c.distance });
  }
  return found;
}

// ─── Walking there (TODO(sim-walk) closed 2026-10-08) ────────────────────────

/** How high a walked route may rise from one column to the next (blocks): auto-jump's reach (quirk `auto-jump`: at most 1.2). */
export const WALK_MAX_RISE = 1.2;
/**
 * How far a walked route may drop from one column to the next (blocks): with auto-jump's 1.25 peak taken on the way
 * (a jump at the lip), the fall stays inside the invariants' unprotected-fall limit of 3.
 */
export const WALK_MAX_DROP = 1.7;
/** How far round the start and the goal the route search looks (blocks). */
const WALK_SEARCH_MARGIN = 24;
/** The most nodes one route search visits (a guard for an open world). */
const WALK_MAX_NODES = 40000;

/** A standing node of the walk graph: a column, the floor the player stands on and the point in the column it stands at (`px`, `pz`). */
export interface WalkNode { x: number; z: number; y: number; px: number; pz: number }

/**
 * Where in a column a player may stand: the centre first, then the four quarter points. A column whose centre is
 * taken by a clearance form's band (a partial collider) can still be stood in beside it, as on the device.
 */
const STAND_POINTS: ReadonlyArray<readonly [number, number]> = [[0.5, 0.5], [0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]];

const nodeKey = (n: WalkNode): string => `${n.x},${n.z},${Math.round(n.y * 64)}`;

/** An edge of the walk graph, for `walkRoute`'s `refused` set: from one column's floor to the next column. */
export function walkEdgeKey(a: Pick<WalkNode, 'x' | 'z' | 'y'>, b: Pick<WalkNode, 'x' | 'z' | 'y'>): string {
  return `${a.x},${a.z},${Math.round(a.y * 64)}>${b.x},${b.z},${Math.round(b.y * 64)}`;
}

/**
 * A route of standing nodes from where the player stands to `goal` (feet), over the world's collision: 4-connected
 * columns, each step rising at most `WALK_MAX_RISE` (what auto-jump climbs) and dropping at most `WALK_MAX_DROP`,
 * the player's box free at every node (`standsAt`). The goal's own column is the last node, entered at the goal's
 * feet; undefined when no such route exists inside `WALK_SEARCH_MARGIN` of the start and the goal. Breadth first: the
 * fewest columns, not the shortest distance. The route is a PLAN; the integrator walking it decides (`walkTo`), and an
 * edge it could not walk (auto-jump refuses a rise the plan allowed: a band in the cell over a step raises it past
 * 1.2) is `refused` on the next plan (`walkEdgeKey`).
 */
export function walkRoute(engine: SimEngine, dimension: string, from: Vec3, goal: Vec3, refused: ReadonlySet<string> = new Set()): WalkNode[] | undefined {
  const fx = Math.floor(from.x), fz = Math.floor(from.z), gx = Math.floor(goal.x), gz = Math.floor(goal.z);
  const box = { x0: Math.min(fx, gx) - WALK_SEARCH_MARGIN, x1: Math.max(fx, gx) + WALK_SEARCH_MARGIN, z0: Math.min(fz, gz) - WALK_SEARCH_MARGIN, z1: Math.max(fz, gz) + WALK_SEARCH_MARGIN };
  return walkSearch(engine, dimension, from, box, goal, refused).route;
}

/**
 * Every standing node a walk reaches from `from` inside the columns `box` (the same graph as `walkRoute`: rises
 * within `WALK_MAX_RISE`, drops within `WALK_MAX_DROP`), flooded once: one answer for every goal asked from the same
 * place (`walkReaches`), where a `walkRoute` per goal would flood again for each unreachable one.
 */
export function walkFlood(engine: SimEngine, dimension: string, from: Vec3, box: { x0: number; x1: number; z0: number; z1: number }): WalkNode[] {
  return walkSearch(engine, dimension, from, box).nodes;
}

/** Whether a flood (`walkFlood`) reaches `goal`: a node in its column or the next, within a step of its feet, and the goal a free standing spot. */
export function walkReaches(engine: SimEngine, dimension: string, nodes: readonly WalkNode[], goal: Vec3): boolean {
  const gx = Math.floor(goal.x), gz = Math.floor(goal.z);
  return nodes.some(n => Math.abs(n.x - gx) <= 1 && Math.abs(n.z - gz) <= 1 && goal.y <= n.y + WALK_MAX_RISE + 1e-6 && goal.y >= n.y - WALK_MAX_DROP - 1e-6)
    && engine.dimension(dimension).withAllLoaded(() => standsAt(engine, dimension, goal));
}

/** The breadth-first walk search behind `walkRoute` (to `goal`) and `walkFlood` (no goal: every node reached). */
function walkSearch(engine: SimEngine, dimension: string, from: Vec3, box: { x0: number; x1: number; z0: number; z1: number }, goal?: Vec3, refused: ReadonlySet<string> = new Set()): { route?: WalkNode[]; nodes: WalkNode[] } {
  const fx = Math.floor(from.x), fz = Math.floor(from.z), gx = goal ? Math.floor(goal.x) : NaN, gz = goal ? Math.floor(goal.z) : NaN;
  const start: WalkNode = { x: fx, z: fz, y: from.y, px: from.x, pz: from.z };
  // A column point's floors, read once per band (a column is reached from up to four sides).
  const floorCache = new Map<string, number[]>();
  const floorsAt = (px: number, pz: number, top: number, bottom: number): number[] => {
    const k = `${px},${pz},${Math.round(top * 64)},${Math.round(bottom * 64)}`;
    let f = floorCache.get(k);
    if (!f) floorCache.set(k, f = floorsIn(engine, dimension, px, pz, top, bottom));
    return f;
  };
  const w = engine.dimension(dimension), h = PLAYER_WIDTH / 2;
  /**
   * Whether the player's box passes from one stand point to the next: free along the segment between them at the
   * HIGHER of the two floors (it climbs before it crosses, and crosses before it drops). Two standable columns can be
   * parted by a thin wall - a clearance form's band on each side of their shared face (10326's Door 1 stair).
   */
  const passes = (a: WalkNode, b: WalkNode): boolean => {
    const y = Math.max(a.y, b.y) + 0.01;
    const d = Math.hypot(b.px - a.px, b.pz - a.pz), n = Math.max(1, Math.ceil(d / 0.2));
    for (let i = 1; i <= n; i++) {
      const x = a.px + (b.px - a.px) * i / n, z = a.pz + (b.pz - a.pz) * i / n;
      if (w.overlapping({ x0: x - h, y0: y, z0: z - h, x1: x + h, y1: y + PLAYER_HEIGHT - 0.02, z1: z + h }, 0.01)) return false;
    }
    return true;
  };
  // The route is planned over every block the world holds, loaded or not: at 300-400 % the far side of a model is
  // beyond the simulation distance of the child standing at this side (it loads as the child walks there).
  return w.withAllLoaded(() => search());
  function search(): { route?: WalkNode[]; nodes: WalkNode[] } {
  const parent = new Map<string, { node: WalkNode; from?: string }>([[nodeKey(start), { node: start }]]);
  const queue: WalkNode[] = [start];
  for (let h = 0; h < queue.length && parent.size < WALK_MAX_NODES; h++) {
    const n = queue[h]!;
    if (goal && n.x === gx && n.z === gz && Math.abs(n.y - goal.y) < 0.6) {
      const route: WalkNode[] = [];
      for (let k: string | undefined = nodeKey(n); k; k = parent.get(k)!.from) route.unshift(parent.get(k)!.node);
      return { route, nodes: queue };
    }
    for (const [nx, nz] of [[n.x + 1, n.z], [n.x - 1, n.z], [n.x, n.z + 1], [n.x, n.z - 1]] as const) {
      if (nx < box.x0 || nx > box.x1 || nz < box.z0 || nz > box.z1) continue;
      const goalColumn = nx === gx && nz === gz;
      // Every floor at each stand point of the column (the goal's column: the goal's own feet).
      const options: Array<{ px: number; pz: number; y: number }> = [];
      if (goalColumn && goal) options.push({ px: goal.x, pz: goal.z, y: goal.y });
      else for (const [ox, oz] of STAND_POINTS) for (const y of floorsAt(nx + ox, nz + oz, n.y + WALK_MAX_RISE + 0.05, n.y - WALK_MAX_DROP)) options.push({ px: nx + ox, pz: nz + oz, y });
      for (const o of options) {
        if (o.y > n.y + WALK_MAX_RISE + 1e-6 || o.y < n.y - WALK_MAX_DROP - 1e-6) continue;
        const m: WalkNode = { x: nx, z: nz, y: o.y, px: o.px, pz: o.pz };
        const k = nodeKey(m);
        if (parent.has(k) || refused.has(walkEdgeKey(n, m)) || !standsAt(engine, dimension, { x: o.px, y: o.y, z: o.pz }) || !passes(n, m)) continue;
        parent.set(k, { node: m, from: nodeKey(n) });
        queue.push(m);
      }
    }
  }
  return { nodes: queue };
  }
}
