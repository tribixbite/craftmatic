/**
 * Connector matching: when two LEGO connection points JOIN (docs/sim-next-gen.md §3.10 D19).
 *
 * Pure (no part cache, no DOM), shared by the viewer's connectivity audit (`connectivity-audit.ts`, which unions
 * pieces whose connectors coincide) and the simulator's snap judge (`sim/adapters/craftmatic/piece-snap.ts`, which
 * accepts a carried piece group only where one of its connectors meets a free opposite one). One rule, so the
 * audit's "these two are joined" and the judge's "this would join" can never disagree.
 *
 * The connectors come from the LDCad attachment table (`attachment-snaps.ts`, 413 parts) resolved through a part's
 * base mould (`snapsForPart`). Thresholds are the validated snap engine's (clego `scripts/ldcad_connectivity.py`):
 * two connectors meet within `SNAP_TOL_LDU` with axes parallel past `SNAP_PARALLEL`.
 */
import { ATTACHMENT_SNAPS, type SnapPoint } from './attachment-snaps.js';

/** Coincidence tolerance between two connectors, LDU. */
export const SNAP_TOL_LDU = 8;
/** |cos| between two connector axes above which they count as parallel. */
export const SNAP_PARALLEL = 0.95;
/** Male / female nominal radius slack, LDU. */
export const SNAP_RADIUS_TOL = 1.5;
/**
 * A clip grips a MALE cylinder no fatter than a technic axle. The reference engine matched a clip against any
 * cylinder of any gender; tightened here because a false union HIDES a real floater (the audit's failure direction)
 * and a false accept floats a build (the judge's).
 */
export const CLIP_MAX_RADIUS = 6.5;
/** Spatial-hash cell for connector lookups, LDU (>= the tolerance, so neighbours are within one cell). */
export const SNAP_CELL_LDU = 20;

const NO_SNAPS: readonly SnapPoint[] = [];
const snapCache = new Map<string, readonly SnapPoint[]>();

/**
 * Attachment points for a part id, falling back to its base mould.
 *
 * Printed/decorated variants share their base part's connectors, and the table generator drops any variant whose
 * snaps are identical to the base — so `3626bpb01` must resolve through `3626b` and then `3626`. Mirrors
 * `base_candidates()` in scripts/ldcad_connectivity.py.
 */
export function snapsForPart(partId: string): readonly SnapPoint[] {
  const key = partId.toLowerCase();
  const hit = snapCache.get(key);
  if (hit) return hit;
  let out: readonly SnapPoint[] = NO_SNAPS;
  for (const cand of snapNameCandidates(key)) {
    const t = ATTACHMENT_SNAPS[cand];
    if (t) { out = t; break; }
  }
  snapCache.set(key, out);
  return out;
}

function snapNameCandidates(id: string): string[] {
  const bare = id.replace(/\.dat$/, '');
  const out = [bare];
  const stripped = bare.startsWith('bl_') ? bare.slice(3) : bare;
  if (stripped !== bare) out.push(stripped);
  const m = /^(\d+)([a-z])?/.exec(stripped);
  if (m) {
    if (m[2]) out.push(m[1]! + m[2]);
    out.push(m[1]!);
  }
  return [...new Set(out)];
}

/** A connector placed in the world: which piece carries it, where, along which unit axis, and its family. */
export interface WorldSnap {
  piece: number;
  x: number; y: number; z: number;
  ax: number; ay: number; az: number;
  k: SnapPoint['k']; g: SnapPoint['g']; r: number;
}

const IDENTITY: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A part-local connector placed by a placement's row-major rotation `rot` and translation `t` (world = rot * p + t). */
export function placeSnap(piece: number, s: SnapPoint, rot: readonly number[] | undefined, t: readonly [number, number, number]): WorldSnap {
  const r = rot ?? IDENTITY;
  const [lx, ly, lz] = s.p;
  const [axl, ayl, azl] = s.a;
  return {
    piece,
    x: r[0]! * lx + r[1]! * ly + r[2]! * lz + t[0],
    y: r[3]! * lx + r[4]! * ly + r[5]! * lz + t[1],
    z: r[6]! * lx + r[7]! * ly + r[8]! * lz + t[2],
    ax: r[0]! * axl + r[1]! * ayl + r[2]! * azl,
    ay: r[3]! * axl + r[4]! * ayl + r[5]! * azl,
    az: r[6]! * axl + r[7]! * ayl + r[8]! * azl,
    k: s.k, g: s.g, r: s.r,
  };
}

/** Whether two connector axes are parallel (either sense). */
export function parallelAxes(a: WorldSnap, b: WorldSnap): boolean {
  return Math.abs(a.ax * b.ax + a.ay * b.ay + a.az * b.az) > SNAP_PARALLEL;
}

/**
 * Whether two connectors are a compatible pair (ignoring where they are): a male and a female cylinder of the same
 * radius, two clips, two fingers, or a clip on a thin male cylinder - all with parallel axes. `gen` connectors never
 * match: matching them needs LDCad group ids the table does not carry, and a groupless match would invent joints.
 */
export function snapsCompatible(a: WorldSnap, b: WorldSnap): boolean {
  if (a.k === 'gen' || b.k === 'gen') return false;
  if (a.k === 'cyl' && b.k === 'cyl') {
    return a.g !== b.g && a.g !== 'X' && b.g !== 'X'
      && Math.abs(a.r - b.r) <= SNAP_RADIUS_TOL && parallelAxes(a, b);
  }
  if (a.k === 'clp' && b.k === 'clp') return parallelAxes(a, b);
  if (a.k === 'fgr' && b.k === 'fgr') return parallelAxes(a, b);
  if ((a.k === 'clp' && b.k === 'cyl') || (a.k === 'cyl' && b.k === 'clp')) {
    const cyl = a.k === 'cyl' ? a : b;
    return cyl.g === 'M' && cyl.r <= CLIP_MAX_RADIUS && parallelAxes(a, b);
  }
  return false;
}

/** Whether two connectors JOIN: within `SNAP_TOL_LDU` of each other and compatible. */
export function snapsMeet(a: WorldSnap, b: WorldSnap): boolean {
  const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
  return d2 <= SNAP_TOL_LDU * SNAP_TOL_LDU && snapsCompatible(a, b);
}

const cellKey = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** A spatial hash of world connectors, for "which connectors are near this one". */
export interface SnapHash { snaps: readonly WorldSnap[]; buckets: Map<string, number[]> }

/** Bucket connectors by `SNAP_CELL_LDU` cell. */
export function hashSnaps(snaps: readonly WorldSnap[]): SnapHash {
  const buckets = new Map<string, number[]>();
  snaps.forEach((w, s) => {
    const k = cellKey(Math.round(w.x / SNAP_CELL_LDU), Math.round(w.y / SNAP_CELL_LDU), Math.round(w.z / SNAP_CELL_LDU));
    const list = buckets.get(k);
    if (list) list.push(s); else buckets.set(k, [s]);
  });
  return { snaps, buckets };
}

/** Indices (into `hash.snaps`) of the connectors that MEET `w` (`snapsMeet`), any piece. */
export function meetingSnaps(hash: SnapHash, w: WorldSnap): number[] {
  const cx = Math.round(w.x / SNAP_CELL_LDU), cy = Math.round(w.y / SNAP_CELL_LDU), cz = Math.round(w.z / SNAP_CELL_LDU);
  const out: number[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    for (const s of hash.buckets.get(cellKey(cx + dx, cy + dy, cz + dz)) ?? []) if (snapsMeet(w, hash.snaps[s]!)) out.push(s);
  }
  return out.sort((a, b) => a - b);
}
