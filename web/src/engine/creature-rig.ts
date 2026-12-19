/**
 * Brick-built CREATURES as jointed, walking Bedrock entities (FIG-09).
 *
 * The figure engine knows three moulded skeletons (minifig-rig.ts: minifig, mini-doll, big-fig). A creature a set
 * BUILDS from ordinary parts - 11389's Rocky, the Eridian of Project Hail Mary: a small steering wheel for a body,
 * a dish capping it, five limbs clipped round the wheel's rim - has no torso any of them can read, so until FIG-09
 * the export's loose-part pass left him out as a stray piece. This module is the creature's own rig:
 *
 *   1. `applyCreatureCorrections`: a source placement the set canon proves misplaced is put right first (11389's
 *      fifth limb, set-canon.ts `ROCKY`), before anything reads the creature;
 *   2. `creatureMembers`: the creature's parts, the connected cluster of small parts at the canon's point;
 *   3. `classifyCreature`, the GENERAL rule (nothing in it names a set or a part): the BODY is what stands on the
 *      cluster's vertical axis plus what touches it without reaching out; each LIMB is a part that touches the body
 *      and reaches well past it, with whatever hangs on it (a held tile, a lower segment) as its chain; the HIP is
 *      where the limb meets the body, an ELBOW where two placements of one limb meet (a single bent moulding - a
 *      `93609` arm skeleton - is one rigid piece: its bend is not a joint, so it gets no elbow). Fewer than three
 *      limbs is not a creature;
 *   4. `assembleCreature`: the creature in its own frame (origin on the ground under the body's axis, LDraw axes,
 *      walking toward -Z), every limb PLANTED - turned about its lift axis until its lowest point stands on the
 *      ground the source stood it on - and a bone tree: `body`, then per limb a swing hinge and a lift hinge at the hip
 *      (hinge-rig.ts chains: tilt -> spin -> untilt, the spin turned about its own Y; device-proven by the
 *      interactives and the pinball flipper) and a knee hinge at an elbow;
 *   5. `planCreatureGait` / `creatureGaitPose` / `creatureClientAnimations`: a procedural wave gait locked to the
 *      ground the entity really covers.
 *
 * THE GAIT. N legs lift in turn around the body (a metachronal "ripple" wave, the gait slow multi-legged animals
 * walk with), leg k's phase offset k/N in the order of their bearings round the body. Each leg spends the DUTY
 * FACTOR β of a cycle planted and 1 - β swinging; β is chosen so that at least `minPlanted` feet are down at every
 * moment (for five legs, three: offsets 1/5 apart and a swing window of 0.25 put at most two in the air). In
 * stance the foot moves back relative to the body at exactly the body's speed, so it stays still on the ground;
 * in swing it lifts and is carried forward. The swing turns the leg about the axis r x d (r: hip to foot, d: the
 * walking direction), which moves the foot along d; the lift hinge follows the swing so the foot stays level, solved
 * to first order per leg (`CreatureLeg.stanceLiftPerSwing`, `leverLdu`). A rigid limb turned about a fixed hip moves
 * its foot on a sphere, level only across its own plan line, so (a) the creature is turned to walk where no leg points
 * along the walk, and (b) a leg that still reaches along it swings no further than keeps its foot within
 * `STANCE_DRIFT_MAX_LDU` of the ground (`maxSwingDeg`). The cycle length (blocks the body travels per gait cycle) is
 * the longest stride every leg can take within its own limit: D = min_k 2 · lever_k · A_k / β. The phase is the
 * distance walked divided by D, read from
 * `query.modified_distance_moved` at the measured 3.88 units per block (`MINIFIG_GAIT.unitsPerBlock`, Pixel
 * GameTest 2026-09-25), so the feet hold still on the ground at whatever speed the walker actually moves; the
 * cadence (cycles per second) follows from the speed. A turn on the spot (the walker turns before it walks) adds the
 * arc its feet would sweep, so a turning creature shuffles its feet instead of spinning on planted ones. The body
 * bobs once per step (N per cycle) and sways once per cycle. Standing still, the amount fades to zero and every foot
 * settles on the ground.
 *
 * Rocky walks on all FIVE limbs. In the film every limb of an Eridian is a leg that ends in a hand-like claw; the set
 * shows him with one limb (the claw) raised, which the rig re-poses standing, as the minifig rig re-poses every
 * figure standing. Holding two limbs up as hands and walking on three was considered: three legs cannot keep three
 * feet down while one swings, so he would stand on two whenever he steps, which reads as a stumble, not a skitter.
 *
 * TODO(creature-census): the rule runs only where a set's canon names a creature. Run over the corpus without canon
 * first (plants, lamps, chairs and coat stands have a body and radiating parts too) before letting it find creatures
 * on its own.
 *
 * Frame: LDraw (Y down) throughout; the entity compiler turns the frame into the render frame with
 * `ldrawToRenderRotation('-z')`, exactly as it does a minifig, so LDraw -Z is the entity's forward.
 */

import type { ParsedBrick } from './ldraw-parser.js';
import type { LdrawPartMesh, Vec3 } from './ldraw-part-geometry.js';
import type { EntityRig, RigBone } from './minifig-rig.js';
import { GAIT_FULL_SWING_SPEED, MINIFIG_GAIT } from './minifig-rig.js';
import { hingeChain } from './hinge-rig.js';
import { partStem } from './part-id.js';
import type { FigureTuning } from './bedrock-figure-life.js';
import { CREATURE_CORRECTION_TOLERANCE_LDU, type CanonCreature } from './set-canon.js';

type Mat3 = readonly number[];
const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): Vec3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const apply = (m: Mat3, v: Vec3): Vec3 => [
  m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2],
  m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2],
  m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2],
];
const mul = (a: Mat3, b: Mat3): number[] => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!));
const r3 = (v: number): number => { const r = Math.round(v * 1000) / 1000; return r === 0 ? 0 : r; };
const r5 = (v: number): number => { const r = Math.round(v * 1e5) / 1e5; return r === 0 ? 0 : r; };

/** LDraw up (Y is down). */
const UP: Vec3 = [0, -1, 0];
/** The creature's forward in its own frame: LDraw -Z, which `ldrawToRenderRotation('-z')` makes the entity's nose. */
export const CREATURE_FORWARD: Vec3 = [0, 0, -1];

/**
 * A right-handed rotation by `deg` about unit `axis` (Rodrigues), row-major. The hinge chains turn a spin bone the
 * same way (hinge-rig.ts: "a positive spin is a right-handed turn about the axis in the LDraw frame").
 */
export function axisRotation(axis: Vec3, deg: number): number[] {
  const [x, y, z] = norm(axis);
  const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), k = 1 - c;
  return [
    c + x * x * k, x * y * k - z * s, x * z * k + y * s,
    y * x * k + z * s, c + y * y * k, y * z * k - x * s,
    z * x * k - y * s, z * y * k + x * s, c + z * z * k,
  ];
}

/** `p` turned `deg` about the line through `pivot` along `axis`. */
export function rotateAbout(p: Vec3, pivot: Vec3, axis: Vec3, deg: number): Vec3 {
  return add(pivot, apply(axisRotation(axis, deg), sub(p, pivot)));
}

// ─── Tunables (each with its reason) ─────────────────────────────────────────

/** Default reach (LDU, horizontal) of a creature's parts from the canon's point: Rocky's limbs reach 60, his held tile 66. */
export const CREATURE_REACH_LDU = 90;
/** Two part boxes within this (LDU, every axis) are one cluster: the stray pass's own piece rule is 4. */
const MEMBER_TOUCH_LDU = 4;
/** A part bigger than this (LDU, box diagonal) is scenery, never a creature's: a base plate under its feet. */
const MEMBER_MAX_DIAGONAL_LDU = 160;
/** Two parts whose surfaces come this close (LDU, sampled vertices and triangle centres) are joined (a clip on a rim). */
const JOINT_TOUCH_LDU = 4;
/** A part whose box centre lies this close (LDU, in plan) to the axis is on the body's axis (wheel, dish, plates). */
const AXIAL_LDU = 10;
/** A limb reaches at least this far (LDU) past the body's own radius, and spans this much radially. */
const LIMB_REACH_PAST_BODY_LDU = 8;
const LIMB_RADIAL_SPAN_LDU = 15;
/** A limb already within this (LDU) of the ground is standing; others are planted. */
const PLANT_TOLERANCE_LDU = 1.5;
/** The furthest a limb is turned to plant it (degrees): past this it is reported short, never folded under the body. */
const PLANT_MAX_DEG = 80;
/**
 * How far (LDU) a planted foot may rise or sink through its stance: a fifth of a plate, 0.03 blocks at minifig scale.
 * A leg whose swing would take its foot further (it reaches along the walk) swings less; the stride follows the leg.
 */
const STANCE_DRIFT_MAX_LDU = 1.5;
/** The narrowest swing a leg's drift limit may leave it (degrees): under it the creature would only shuffle. */
const STANCE_MIN_SWING_DEG = 6;
/** The most the stance lift may follow the swing (degrees of lift per degree of swing): past it the lift would steer, not level. */
const STANCE_LIFT_MAX = 0.5;
/** Vertices sampled per part for the joint tests (a dense rim or clip keeps its shape at this count). */
const SAMPLES_PER_PART = 900;

/** The gait's fixed choices, each justified where it is used (see the module header). */
export const CREATURE_GAIT = {
  /** Largest swing of any leg either side of its rest pose, degrees: a leg kept within its clip's comfortable sweep. */
  maxSwingDeg: 22,
  /** Feet kept down at every moment: three for five or more legs (a stable support polygon), N - 1 for fewer. */
  minPlantedFor: (n: number): number => (n >= 5 ? 3 : Math.max(1, n - 1)),
  /** Upper bound on the swing share of a cycle: a quarter (β ≥ 0.75), the slow ripple gait's range (0.7-0.8). */
  maxSwingShare: 0.25,
  /** Foot clearance in swing, as a share of the hip's height over the ground, with a floor (LDU). */
  liftShareOfHip: 0.22,
  minLiftLdu: 3,
  /** Body bob (LDU, down at each footfall) and sway (degrees of roll, once per cycle). */
  bobLdu: 0.6,
  swayDeg: 1.5,
  /** A turn on the spot at this rate (degrees/second) shuffles the feet at full amount. */
  turnFullDegPerSecond: 90,
} as const;

// ─── Corrections ─────────────────────────────────────────────────────────────

/** What `applyCreatureCorrections` did. */
export interface CreatureCorrectionReport { applied: string[]; missed: string[] }

/**
 * `bricks` with every canon correction of `creatures` applied (a corrected placement is a COPY; the input array and
 * its bricks are untouched; the same array comes back when nothing applies). A correction matches the placement of
 * its part whose origin lies within `CREATURE_CORRECTION_TOLERANCE_LDU` of its `at`; one that matches nothing (a
 * source of the set that is already right, or another frame) is reported in `missed`.
 */
export function applyCreatureCorrections<T extends ParsedBrick>(bricks: T[], creatures: readonly CanonCreature[]): { bricks: T[]; report: CreatureCorrectionReport } {
  const report: CreatureCorrectionReport = { applied: [], missed: [] };
  let out: T[] | undefined;
  const taken = new Set<number>();
  for (const c of creatures) {
    for (const fix of c.corrections ?? []) {
      let best = -1, bestD = CREATURE_CORRECTION_TOLERANCE_LDU;
      bricks.forEach((b, i) => {
        if (taken.has(i) || partStem(b.part) !== fix.part) return;
        const d = Math.hypot(b.x - fix.at[0], b.y - fix.at[1], b.z - fix.at[2]);
        if (d <= bestD) { bestD = d; best = i; }
      });
      const where = `${fix.part} at ${fix.at.map(v => Math.round(v * 10) / 10).join(',')}`;
      if (best < 0) { report.missed.push(`${c.name}: ${where} (not in this source; ${fix.why})`); continue; }
      taken.add(best);
      out ??= [...bricks];
      out[best] = { ...bricks[best]!, x: fix.to.position[0], y: fix.to.position[1], z: fix.to.position[2], rot: [...fix.to.rotation] };
      report.applied.push(`${c.name}: ${where} -> ${fix.to.position.map(v => Math.round(v * 10) / 10).join(',')} (${fix.why})`);
    }
  }
  return { bricks: out ?? bricks, report };
}

// ─── Geometry helpers ────────────────────────────────────────────────────────

/** A placement's world point for a part-local point. */
const worldOf = (b: ParsedBrick, p: Vec3): Vec3 => { const r = apply(b.rot ?? IDENTITY, p); return [b.x + r[0], b.y + r[1], b.z + r[2]]; };

/** A placement's world box from its mesh bounds (null without geometry). */
function boxOf(b: ParsedBrick, mesh: LdrawPartMesh | null | undefined): { min: Vec3; max: Vec3 } | null {
  if (!mesh || !mesh.triangles.length) return null;
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const x of [mesh.bounds.min[0], mesh.bounds.max[0]]) for (const y of [mesh.bounds.min[1], mesh.bounds.max[1]]) for (const z of [mesh.bounds.min[2], mesh.bounds.max[2]]) {
    const w = worldOf(b, [x, y, z]);
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, w[k]!); max[k] = Math.max(max[k]!, w[k]!); }
  }
  return { min, max };
}

/** A placement's surface samples in world space: its vertices and triangle centres, thinned to `SAMPLES_PER_PART`. */
function samplesOf(b: ParsedBrick, mesh: LdrawPartMesh | null | undefined): Vec3[] {
  if (!mesh) return [];
  const local: Vec3[] = [];
  const seen = new Set<string>();
  const push = (p: Vec3): void => { const k = `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)},${Math.round(p[2] * 2)}`; if (!seen.has(k)) { seen.add(k); local.push(p); } };
  for (const t of mesh.triangles) {
    push(t.a); push(t.b); push(t.c);
    push([(t.a[0] + t.b[0] + t.c[0]) / 3, (t.a[1] + t.b[1] + t.c[1]) / 3, (t.a[2] + t.b[2] + t.c[2]) / 3]);
  }
  const step = Math.max(1, Math.ceil(local.length / SAMPLES_PER_PART));
  const out: Vec3[] = [];
  for (let i = 0; i < local.length; i += step) out.push(worldOf(b, local[i]!));
  return out;
}

/** The smallest distance between two sample sets (brute force; a creature has a few thousand samples). */
function gapBetween(a: readonly Vec3[], b: readonly Vec3[]): number {
  let best = Infinity;
  for (const p of a) for (const q of b) {
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

const boxesTouch = (p: { min: Vec3; max: Vec3 }, q: { min: Vec3; max: Vec3 }, tol: number): boolean =>
  [0, 1, 2].every(i => q.min[i]! <= p.max[i]! + tol && q.max[i]! >= p.min[i]! - tol);

// ─── Membership ──────────────────────────────────────────────────────────────

/**
 * The indices of `bricks` that make up the canon's creature: the box-connected cluster (`MEMBER_TOUCH_LDU`) of
 * small parts (box diagonal under `MEMBER_MAX_DIAGONAL_LDU`) within `reachLdu` (horizontal) of its `at`, grown
 * from the part nearest `at`. Empty when no part lies near `at`.
 */
export function creatureMembers(bricks: readonly ParsedBrick[], meshes: ReadonlyMap<string, LdrawPartMesh | null>, creature: CanonCreature): number[] {
  const reach = creature.reachLdu ?? CREATURE_REACH_LDU;
  const at = creature.at;
  const near: Array<{ i: number; box: { min: Vec3; max: Vec3 } }> = [];
  bricks.forEach((b, i) => {
    const box = boxOf(b, meshes.get(b.part));
    if (!box) return;
    if (len(sub(box.max, box.min)) > MEMBER_MAX_DIAGONAL_LDU) return;
    const cx = (box.min[0] + box.max[0]) / 2, cz = (box.min[2] + box.max[2]) / 2, cy = (box.min[1] + box.max[1]) / 2;
    if (Math.hypot(cx - at[0], cz - at[2]) > reach || Math.abs(cy - at[1]) > reach) return;
    near.push({ i, box });
  });
  if (!near.length) return [];
  const dist = (k: number): number => {
    const { box } = near[k]!;
    const dx = Math.max(0, box.min[0] - at[0], at[0] - box.max[0]), dy = Math.max(0, box.min[1] - at[1], at[1] - box.max[1]), dz = Math.max(0, box.min[2] - at[2], at[2] - box.max[2]);
    return Math.hypot(dx, dy, dz);
  };
  let seed = 0;
  for (let k = 1; k < near.length; k++) if (dist(k) < dist(seed)) seed = k;
  if (dist(seed) > MEMBER_TOUCH_LDU * 4) return [];
  const inCluster = new Set<number>([seed]);
  for (let grew = true; grew;) {
    grew = false;
    for (let k = 0; k < near.length; k++) {
      if (inCluster.has(k)) continue;
      for (const j of inCluster) if (boxesTouch(near[k]!.box, near[j]!.box, MEMBER_TOUCH_LDU)) { inCluster.add(k); grew = true; break; }
    }
  }
  return [...inCluster].map(k => near[k]!.i).sort((a, b) => a - b);
}

/**
 * The stray pass's keeper for the canon's creatures (stray-fragments.ts `withoutStrayFragments`'s `figureLike`): a
 * creature's parts are a figure's, so a creature standing apart from its model (Rocky, 22 studs from 11389's ship)
 * stays. Undefined when the canon names none.
 */
export function canonCreatureKeeper(creatures: readonly CanonCreature[]): ((bricks: readonly ParsedBrick[], meshes: ReadonlyMap<string, LdrawPartMesh | null>) => number[]) | undefined {
  return creatures.length ? (bricks, meshes) => creatures.flatMap(c => creatureMembers(bricks, meshes, c)) : undefined;
}

// ─── Anatomy ─────────────────────────────────────────────────────────────────

/** One limb found by `classifyCreature`, in the SOURCE frame. Indices are into the parts given. */
export interface CreatureLimb {
  /** The part that clips onto the body. */
  root: number;
  /** Everything hanging on the limb past the root (a held tile, a lower segment), nearest first. */
  lower: number[];
  /** Where the limb meets the body (the centre of the root's samples touching the body), LDU. */
  hipLdu: Vec3;
  /** Where the lower segment meets the root, when there is one. */
  elbowLdu?: Vec3;
  /** The hip's bearing round the body's axis, degrees (`atan2(z, x)`). */
  bearingDeg: number;
}

/** A creature's anatomy (`classifyCreature`), SOURCE frame. */
export interface CreatureAnatomy {
  /** The body's vertical axis (x, z), LDU. */
  axis: [number, number];
  /** The ground the source stood it on: the lowest point of its limbs (LDraw y, the largest). */
  groundLdu: number;
  /** The body's radius round its axis (LDU): the widest axial part. */
  bodyRadiusLdu: number;
  /** Parts of the body (axial parts and what touches them without reaching out). */
  body: number[];
  /** Limbs ordered by bearing. */
  limbs: CreatureLimb[];
  /** Parts joined to neither body nor limb (reported; left out of the creature). */
  loose: number[];
}

/**
 * The general rule (module header, step 3). `parts` are the creature's placements (`creatureMembers`); `meshes`
 * resolves their geometry. A creature needs at least three limbs; anything else answers with the reason.
 */
export function classifyCreature(parts: readonly ParsedBrick[], meshes: ReadonlyMap<string, LdrawPartMesh | null>): { ok: true; anatomy: CreatureAnatomy } | { ok: false; reason: string } {
  const boxes = parts.map(b => boxOf(b, meshes.get(b.part)));
  const samples = parts.map(b => samplesOf(b, meshes.get(b.part)));
  const withGeometry = parts.map((_, i) => i).filter(i => boxes[i] && samples[i]!.length);
  if (withGeometry.length < 4) return { ok: false, reason: `${withGeometry.length} parts with geometry (a creature needs a body and three limbs)` };
  // The axis: the median of the parts' box centres in plan. A body is built round a stack on one axis (plates, a
  // wheel, a dish), so most centres share it however the limbs lean.
  const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2; };
  const centre = (i: number): Vec3 => { const b = boxes[i]!; return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]; };
  const axis: [number, number] = [median(withGeometry.map(i => centre(i)[0])), median(withGeometry.map(i => centre(i)[2]))];
  const radial = (p: Vec3): number => Math.hypot(p[0] - axis[0], p[2] - axis[1]);
  const axial = withGeometry.filter(i => Math.hypot(centre(i)[0] - axis[0], centre(i)[2] - axis[1]) <= AXIAL_LDU);
  if (!axial.length) return { ok: false, reason: 'no part stands on the cluster\'s axis (no body)' };
  const bodyRadiusLdu = Math.max(...axial.flatMap(i => samples[i]!.map(radial)));
  const axialSamples = axial.flatMap(i => samples[i]!);
  const rest = withGeometry.filter(i => !axial.includes(i));
  const roots: number[] = [], bodyExtra: number[] = [];
  const touchesBody = new Map<number, number>();
  for (const i of rest) {
    const gap = gapBetween(samples[i]!, axialSamples);
    touchesBody.set(i, gap);
    if (gap > JOINT_TOUCH_LDU) continue;
    const r = samples[i]!.map(radial);
    const reaches = Math.max(...r) >= bodyRadiusLdu + LIMB_REACH_PAST_BODY_LDU && Math.max(...r) - Math.min(...r) >= LIMB_RADIAL_SPAN_LDU;
    (reaches ? roots : bodyExtra).push(i);
  }
  if (roots.length < 3) return { ok: false, reason: `${roots.length} limb${roots.length === 1 ? '' : 's'} reach out from the body (a creature needs three)` };
  // What hangs on a limb: grown from the roots by surface contact, each part to the limb it touches most closely.
  const owner = new Map<number, number>();
  for (const r of roots) owner.set(r, r);
  const unowned = rest.filter(i => !roots.includes(i) && !bodyExtra.includes(i));
  for (let grew = true; grew;) {
    grew = false;
    for (const i of unowned) {
      if (owner.has(i)) continue;
      let bestLimb = -1, bestGap = JOINT_TOUCH_LDU;
      for (const [j, limb] of owner) {
        const g = gapBetween(samples[i]!, samples[j]!);
        if (g <= bestGap) { bestGap = g; bestLimb = limb; }
      }
      if (bestLimb >= 0) { owner.set(i, bestLimb); grew = true; }
    }
  }
  const loose = unowned.filter(i => !owner.has(i));
  const limbs: CreatureLimb[] = roots.map(root => {
    const near = samples[root]!.filter(p => axialSamples.some(q => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 <= (JOINT_TOUCH_LDU + 2) ** 2));
    const contact = near.length ? near : samples[root]!.filter(p => radial(p) <= Math.min(...samples[root]!.map(radial)) + 2);
    const hipLdu: Vec3 = [0, 1, 2].map(k => contact.reduce((s, p) => s + p[k]!, 0) / contact.length) as Vec3;
    const lower = [...owner].filter(([i, limb]) => limb === root && i !== root).map(([i]) => i)
      .sort((a, b) => gapBetween(samples[a]!, samples[root]!) - gapBetween(samples[b]!, samples[root]!));
    let elbowLdu: Vec3 | undefined;
    if (lower.length) {
      const first = samples[lower[0]!]!;
      const meet = samples[root]!.filter(p => first.some(q => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 <= (JOINT_TOUCH_LDU + 2) ** 2));
      if (meet.length) elbowLdu = [0, 1, 2].map(k => meet.reduce((s, p) => s + p[k]!, 0) / meet.length) as Vec3;
    }
    return { root, lower, hipLdu, ...(elbowLdu ? { elbowLdu } : {}), bearingDeg: Math.atan2(hipLdu[2] - axis[1], hipLdu[0] - axis[0]) * 180 / Math.PI };
  }).sort((a, b) => a.bearingDeg - b.bearingDeg);
  // The ground: the lowest point of the limbs (LDraw y down: the largest y).
  let groundLdu = -Infinity;
  for (const l of limbs) for (const i of [l.root, ...l.lower]) for (const p of samples[i]!) groundLdu = Math.max(groundLdu, p[1]);
  return { ok: true, anatomy: { axis, groundLdu, bodyRadiusLdu, body: [...axial, ...bodyExtra].sort((a, b) => a - b), limbs, loose } };
}

// ─── Assembly ────────────────────────────────────────────────────────────────

/** One planted limb of an assembled creature, CREATURE frame (LDU). */
export interface CreatureLeg {
  /** The leg's swing bone (the spin bone of its hip's swing hinge): `leg<k>`. */
  bone: string;
  /** Its lift bone, and its knee bone when it has an elbow. */
  liftBone: string;
  kneeBone?: string;
  /** Part stems, root first. */
  parts: string[];
  bearingDeg: number;
  hipLdu: Vec3;
  /** The planted foot: the limb's lowest point after planting. */
  footLdu: Vec3;
  elbowLdu?: Vec3;
  /** Unit swing axis (r x d) and lift axis (horizontal, perpendicular to the leg, a positive turn raises the foot). */
  swingAxis: Vec3;
  liftAxis: Vec3;
  /**
   * How far the planted foot moves along the walk per radian of swing (LDU), with the stance lift turning with it:
   * |r x d| for a leg square to the walk, less for one that also reaches along it (`stanceLiftPerSwing`).
   */
  leverLdu: number;
  /** The foot's horizontal distance from the hip, LDU. */
  reachLdu: number;
  /** The planting turn about the lift axis, degrees (negative: lowered); and how far over the ground the foot was left. */
  plantDeg: number;
  shortLdu: number;
  /**
   * Degrees of lift per degree of swing that keep the planted foot LEVEL through stance. A leg that also reaches
   * along the walk (r . d != 0) swings its foot on a cone, which rises or sinks as it sweeps (3 LDU at Rocky's stride
   * ends); the lift hinge turns it back, and the lift's own sideways reach along the walk is counted in `leverLdu`.
   */
  stanceLiftPerSwing: number;
  /**
   * The widest swing either side of rest (degrees) whose stance keeps this foot within `STANCE_DRIFT_MAX_LDU` of the
   * ground (never under `STANCE_MIN_SWING_DEG`, never over `CREATURE_GAIT.maxSwingDeg`): the gait's stride is the
   * longest every leg can take within its own limit.
   */
  maxSwingDeg: number;
}

/** An assembled creature: placements in its own frame, its rig, its legs. */
export interface AssembledCreature {
  name: string;
  bricks: ParsedBrick[];
  rig: EntityRig;
  legs: CreatureLeg[];
  /**
   * Where the creature frame's -Z (its walking forward) points in the SOURCE, horizontal unit (x, z): the direction
   * no leg points along (`assembleCreature` step 2). The actor's yaw is set from it, so it stands as the set has it.
   */
  facingLdu: [number, number];
  /** The creature frame's origin in the source (the axis on the ground), LDU. */
  originLdu: Vec3;
  /** Height of the planted creature (ground to its highest point) and its footprint radius, LDU. */
  heightLdu: number;
  footprintRadiusLdu: number;
  /** The hips' mean height over the ground, LDU. */
  hipHeightLdu: number;
  /** Source parts of the cluster joined to nothing (not shipped), as part stems. */
  dropped: string[];
}

/**
 * The creature in its own frame, planted and rigged (module header, step 4). `parts` are its placements
 * (`creatureMembers`) and `anatomy` is `classifyCreature`'s answer for them.
 */
export function assembleCreature(name: string, parts: readonly ParsedBrick[], meshes: ReadonlyMap<string, LdrawPartMesh | null>, anatomy: CreatureAnatomy): AssembledCreature {
  const origin: Vec3 = [anatomy.axis[0], anatomy.groundLdu, anatomy.axis[1]];
  const toFrame = (p: Vec3): Vec3 => sub(p, origin);
  // Every placement moved into the creature frame (a translation here; the facing turn follows the planting).
  const placed: ParsedBrick[] = parts.map(b => ({ ...b, x: b.x - origin[0], y: b.y - origin[1], z: b.z - origin[2], rot: [...(b.rot ?? IDENTITY)] }));
  const sampleCache = new Map<number, Vec3[]>();
  const samplesNow = (i: number): Vec3[] => { let s = sampleCache.get(i); if (!s) { s = samplesOf(placed[i]!, meshes.get(placed[i]!.part)); sampleCache.set(i, s); } return s; };
  const turnPlacement = (i: number, pivot: Vec3, R: Mat3): void => {
    const b = placed[i]!;
    const p = add(pivot, apply(R, sub([b.x, b.y, b.z], pivot)));
    placed[i] = { ...b, x: p[0], y: p[1], z: p[2], rot: mul(R, b.rot ?? IDENTITY) };
    sampleCache.delete(i);
  };

  // 1. Plant every limb: turn it about its lift axis until its lowest point stands on the ground (y = 0 here).
  const planted = anatomy.limbs.map(limb => {
    const hip = toFrame(limb.hipLdu);
    const chain = [limb.root, ...limb.lower];
    const pts = (): Vec3[] => chain.flatMap(samplesNow);
    // The tip (farthest point from the hip) sets the limb's direction, so the axis it is lowered about.
    const tip = pts().reduce((a, p) => (len(sub(p, hip)) > len(sub(a, hip)) ? p : a), pts()[0]!);
    const rh: Vec3 = [tip[0] - hip[0], 0, tip[2] - hip[2]];
    let liftAxis = len(rh) > 1e-6 ? norm(cross(rh, UP)) : norm(cross(CREATURE_FORWARD, UP));
    // A positive turn about the lift axis must RAISE the tip (LDraw y decreases).
    if (rotateAbout(tip, hip, liftAxis, 5)[1] > tip[1]) liftAxis = [-liftAxis[0], -liftAxis[1], -liftAxis[2]];
    const lowestAt = (deg: number): number => Math.max(...pts().map(p => rotateAbout(p, hip, liftAxis, deg)[1]));
    let plantDeg = 0;
    if (lowestAt(0) < -PLANT_TOLERANCE_LDU) {
      // Lower it in steps until its lowest point reaches the ground, then bisect that step. The lowest point is not
      // monotonic in the turn (a limb turned past straight down folds back up under the body), so the FIRST reach
      // is the plant; a limb that never reaches the ground within `PLANT_MAX_DEG` keeps the turn that brought it
      // lowest and is reported short.
      const STEP = 2;
      let bracket: [number, number] | undefined, best = 0, bestY = lowestAt(0);
      for (let deg = -STEP; deg >= -PLANT_MAX_DEG; deg -= STEP) {
        const y = lowestAt(deg);
        if (y > bestY) { bestY = y; best = deg; }
        if (y >= 0) { bracket = [deg, deg + STEP]; break; }
      }
      if (bracket) {
        let [lo, hi] = bracket; // lowestAt(lo) >= 0 > lowestAt(hi)
        for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (lowestAt(mid) >= 0) lo = mid; else hi = mid; }
        plantDeg = lo;
      } else plantDeg = best;
      const R = axisRotation(liftAxis, plantDeg);
      for (const i of chain) turnPlacement(i, hip, R);
    }
    let elbow = limb.elbowLdu ? toFrame(limb.elbowLdu) : undefined;
    if (elbow && plantDeg) elbow = rotateAbout(elbow, hip, liftAxis, plantDeg);
    return { limb, hip, chain, elbow, plantDeg };
  });
  const footOf = (chain: number[]): Vec3 => { const ps = chain.flatMap(samplesNow); return ps.reduce((a, p) => (p[1] > a[1] ? p : a), ps[0]!); };

  // 2. The facing. A rigid limb turned about a fixed hip carries its foot level only across its own plan direction,
  // so the walk goes where no leg points along it: the direction whose smallest angle to any leg's plan line is
  // largest (five legs 72 degrees apart leave at best 18 degrees; ties go to the source's own front, -Z). The
  // creature is turned so that direction is the frame's -Z, the entity's nose; `facingLdu` says where it points in
  // the source, so the placed creature stands exactly as the set has it.
  const plans = planted.map(p => { const f = footOf(p.chain); const h: Vec3 = [f[0] - p.hip[0], 0, f[2] - p.hip[2]]; return len(h) > 1e-6 ? norm(h) : null; }).filter((v): v is Vec3 => !!v);
  let bestDeg = -90, bestScore = -1;
  for (let tenth = 0; tenth < 3600; tenth++) {
    const deg = -90 + tenth / 10, d: Vec3 = [Math.cos(deg * Math.PI / 180), 0, Math.sin(deg * Math.PI / 180)];
    const score = Math.min(...plans.map(u => Math.abs(u[0] * d[2] - u[2] * d[0])));
    // Scanned from the source's -Z (bearing -90) round; a strict improvement keeps the first best, so a tie keeps -Z.
    if (score > bestScore + 1e-9) { bestScore = score; bestDeg = deg; }
  }
  const facing: [number, number] = [r5(Math.cos(bestDeg * Math.PI / 180)), r5(Math.sin(bestDeg * Math.PI / 180))];
  // The turn taking that bearing onto -Z (bearing -90): about +Y by (-90 - bearing) in the bearing sense.
  const turn = -90 - bestDeg, ct = Math.cos(turn * Math.PI / 180), st = Math.sin(turn * Math.PI / 180);
  const T: Mat3 = [ct, 0, -st, 0, 1, 0, st, 0, ct];
  for (let i = 0; i < placed.length; i++) turnPlacement(i, [0, 0, 0], T);
  for (const p of planted) { p.hip = apply(T, p.hip); if (p.elbow) p.elbow = apply(T, p.elbow); }

  // 3. The rig: `body`, then per limb a swing and a lift hinge at the hip and a knee at an elbow.
  const boneOf = new Array<string>(parts.length).fill('body');
  const bones: RigBone[] = [];
  const legs: CreatureLeg[] = [];
  const hipY = planted.reduce((s, p) => s + p.hip[1], 0) / Math.max(1, planted.length);
  bones.push({ name: 'body', pivotLdu: [0, r3(hipY), 0] });
  planted.forEach(({ limb, hip, chain, elbow, plantDeg }, k) => {
    const foot = footOf(chain);
    const r = sub(foot, hip);
    let swingAxis = norm(cross(r, CREATURE_FORWARD));
    if (len(cross(r, CREATURE_FORWARD)) < 1e-6) swingAxis = norm(cross(CREATURE_FORWARD, UP));
    // A positive swing must carry the foot FORWARD (along d): (axis x r) . d > 0.
    if (dot(cross(swingAxis, r), CREATURE_FORWARD) < 0) swingAxis = [-swingAxis[0], -swingAxis[1], -swingAxis[2]];
    // The lift axis of the PLANTED leg: horizontal, square to its plan direction, a positive turn raising the foot.
    const rp: Vec3 = [r[0], 0, r[2]];
    let liftAxis = len(rp) > 1e-6 ? norm(cross(rp, UP)) : norm(cross(CREATURE_FORWARD, UP));
    if (rotateAbout(foot, hip, liftAxis, 5)[1] > foot[1]) liftAxis = [-liftAxis[0], -liftAxis[1], -liftAxis[2]];
    const bone = `leg${k}`, liftBone = `leg${k}_lift`, kneeBone = limb.lower.length && elbow ? `leg${k}_knee` : undefined;
    bones.push(...hingeChain({ tilt: `${bone}_hip`, spin: bone, untilt: `${bone}_hip_u` }, hip.map(r3) as Vec3, swingAxis, 'body'));
    bones.push(...hingeChain({ tilt: `${liftBone}_t`, spin: liftBone, untilt: `${liftBone}_u` }, hip.map(r3) as Vec3, liftAxis, `${bone}_hip_u`));
    boneOf[limb.root] = `${liftBone}_u`;
    if (kneeBone && elbow) {
      bones.push(...hingeChain({ tilt: `${kneeBone}_t`, spin: kneeBone, untilt: `${kneeBone}_u` }, elbow.map(r3) as Vec3, liftAxis, `${liftBone}_u`));
      for (const i of limb.lower) boneOf[i] = `${kneeBone}_u`;
    } else for (const i of limb.lower) boneOf[i] = `${liftBone}_u`;
    // Stance, to first order: the foot is hip + R_swing(a) R_lift(b) (foot - hip) (the lift hinge is the swing
    // hinge's CHILD). Per degree each hinge moves it along the walk (e_d) and up or down (e_y). A rigid limb turned
    // about a fixed hip moves its foot on a sphere, so it can travel level along the walk only when it stands square
    // to the walk: one that also reaches along it (r . d != 0) rises or sinks as it sweeps, and the lift hinge can
    // only partly turn it back, since for such a leg the two hinges turn nearly the same way. The lift follows the
    // swing by -e_ya / e_yb (the level stance), bounded to `STANCE_LIFT_MAX` of the swing and kept only while it
    // leaves the swing at least half its own reach along the walk; what drift is left is the limb's (no knee).
    const moved = (axis: Vec3): Vec3 => sub(rotateAbout(foot, hip, axis, 1), foot);
    const ms = moved(swingAxis), ml = moved(liftAxis);
    const eda = dot(ms, CREATURE_FORWARD), edb = dot(ml, CREATURE_FORWARD), eya = ms[1], eyb = ml[1];
    let stanceLiftPerSwing = Math.abs(eyb) > 1e-6 ? Math.max(-STANCE_LIFT_MAX, Math.min(STANCE_LIFT_MAX, -eya / eyb)) : 0;
    if (eda + edb * stanceLiftPerSwing < 0.5 * eda) stanceLiftPerSwing = 0;
    // LDU of foot travel along the walk per degree of swing (with its lift), as a lever per radian.
    const leverLdu = (eda + edb * stanceLiftPerSwing) * 180 / Math.PI;
    // The widest swing whose stance keeps the foot within `STANCE_DRIFT_MAX_LDU` of the ground (the exact turn).
    const driftAt = (deg: number): number => {
      const q = add(hip, apply(axisRotation(swingAxis, deg), apply(axisRotation(liftAxis, stanceLiftPerSwing * deg), r)));
      return Math.abs(q[1] - foot[1]);
    };
    let maxSwingDeg: number = CREATURE_GAIT.maxSwingDeg;
    for (let a = 0.25; a <= CREATURE_GAIT.maxSwingDeg; a += 0.25) if (driftAt(a) > STANCE_DRIFT_MAX_LDU || driftAt(-a) > STANCE_DRIFT_MAX_LDU) { maxSwingDeg = a - 0.25; break; }
    legs.push({
      bone, liftBone, ...(kneeBone ? { kneeBone } : {}),
      parts: chain.map(i => partStem(parts[i]!.part)),
      bearingDeg: r3(Math.atan2(hip[2], hip[0]) * 180 / Math.PI),
      hipLdu: hip.map(r3) as Vec3, footLdu: foot.map(r3) as Vec3, ...(elbow ? { elbowLdu: elbow.map(r3) as Vec3 } : {}),
      swingAxis: swingAxis.map(r5) as Vec3, liftAxis: liftAxis.map(r5) as Vec3,
      leverLdu: r3(leverLdu), reachLdu: r3(Math.hypot(r[0], r[2])),
      plantDeg: r3(plantDeg), shortLdu: r3(Math.max(0, -foot[1])), stanceLiftPerSwing: r5(stanceLiftPerSwing),
      maxSwingDeg: r3(Math.max(STANCE_MIN_SWING_DEG, maxSwingDeg)),
    });
  });
  const kept = new Set([...anatomy.body, ...anatomy.limbs.flatMap(l => [l.root, ...l.lower])]);
  const keptIdx = parts.map((_, i) => i).filter(i => kept.has(i));
  const all = keptIdx.flatMap(samplesNow);
  const heightLdu = all.length ? -Math.min(...all.map(p => p[1])) : 0;
  const footprintRadiusLdu = all.length ? Math.max(...all.map(p => Math.hypot(p[0], p[2]))) : 0;
  return {
    name,
    bricks: keptIdx.map(i => placed[i]!),
    rig: { bones, boneOf: keptIdx.map(i => boneOf[i]!) },
    legs,
    facingLdu: facing,
    originLdu: origin.map(r3) as Vec3,
    heightLdu: r3(heightLdu),
    footprintRadiusLdu: r3(footprintRadiusLdu),
    hipHeightLdu: r3(-hipY),
    dropped: anatomy.loose.map(i => partStem(parts[i]!.part)),
  };
}

// ─── Gait ────────────────────────────────────────────────────────────────────

/** One leg's share of the gait. */
export interface CreatureGaitLeg {
  bone: string;
  liftBone: string;
  kneeBone?: string;
  /** Phase offset in cycles (k / N, in bearing order). */
  phaseOffset: number;
  /** Swing amplitude either side of rest (degrees) and lift at mid-swing (degrees). */
  swingDeg: number;
  liftDeg: number;
  /** The leg's lever in blocks (foot travel along the walk per radian of swing). */
  leverBlocks: number;
  /** `CreatureLeg.stanceLiftPerSwing`: the lift that follows the swing so a planted foot stays level. */
  stanceLift: number;
}

/** The gait a creature walks with (`planCreatureGait`). Distances in blocks at the compiled scale. */
export interface CreatureGait {
  legs: CreatureGaitLeg[];
  /** β: the share of a cycle each foot is planted. */
  duty: number;
  /** D: blocks the body travels per gait cycle (each leg steps once). */
  cycleBlocks: number;
  /** Feet the gait keeps down at every moment. */
  minPlanted: number;
  /** Body bob (model units, down at each footfall) and sway (degrees of roll). */
  bobUnits: number;
  swayDeg: number;
  /** Blocks of foot travel a degree of turn on the spot counts as (the feet's mean distance from the axis x pi / 180). */
  turnBlocksPerDeg: number;
  /** `query.modified_distance_moved` units per block (`MINIFIG_GAIT.unitsPerBlock`, measured). */
  unitsPerBlock: number;
}

/**
 * The gait for `legs` at `unitsPerLdu` geometry units per LDU (the compile's scale; 16 units = 1 block). See the
 * module header for the derivation of each number.
 */
export function planCreatureGait(legs: readonly CreatureLeg[], unitsPerLdu: number): CreatureGait {
  const n = legs.length;
  if (n < 1) throw new Error('planCreatureGait: no legs');
  // TODO(creature-size-gait): planned at the compiled scale. The wand's size groups scale the entity (a figure is
  // capped at player size from 100 %, scaled down below it), so under 100 % the feet slip in proportion, as the
  // minifig's walk does; `query.modified_distance_moved` is world distance, and no Molang query for the entity's
  // scale has been measured on the device.
  const blocksPerLdu = unitsPerLdu / 16;
  const minPlanted = CREATURE_GAIT.minPlantedFor(n);
  // The swing share s keeps at most n - minPlanted feet up: n legs 1/n apart put at most ceil(s n) in a window s.
  const swingShare = Math.min(CREATURE_GAIT.maxSwingShare, 0.75 * (n - minPlanted) / n);
  const duty = r5(1 - swingShare);
  // Stance sweeps every foot back by β·D; leg k may turn at most ±A_k (its own `maxSwingDeg`) to do it, so
  // β·D = min_k 2·lever_k·A_k: the longest stride all the legs can take without a foot slipping or sinking.
  const sweepMin = Math.min(...legs.map(l => 2 * l.leverLdu * blocksPerLdu * l.maxSwingDeg * Math.PI / 180));
  const cycleBlocks = r5(sweepMin / duty);
  const hipHeight = Math.max(...legs.map(l => -l.hipLdu[1]));
  const liftLdu = Math.max(CREATURE_GAIT.minLiftLdu, CREATURE_GAIT.liftShareOfHip * hipHeight);
  const meanFootRadius = legs.reduce((s, l) => s + Math.hypot(l.footLdu[0], l.footLdu[2]), 0) / n * blocksPerLdu;
  return {
    legs: legs.map((l, k) => {
      const lever = l.leverLdu * blocksPerLdu;
      return {
        bone: l.bone, liftBone: l.liftBone, ...(l.kneeBone ? { kneeBone: l.kneeBone } : {}),
        phaseOffset: r5(k / n),
        swingDeg: r3(duty * cycleBlocks / (2 * lever) * 180 / Math.PI),
        liftDeg: r3(Math.atan2(liftLdu, Math.max(1, l.reachLdu)) * 180 / Math.PI),
        leverBlocks: r5(lever),
        stanceLift: l.stanceLiftPerSwing,
      };
    }),
    duty, cycleBlocks, minPlanted,
    bobUnits: r3(CREATURE_GAIT.bobLdu * unitsPerLdu),
    swayDeg: CREATURE_GAIT.swayDeg,
    turnBlocksPerDeg: r5(meanFootRadius * Math.PI / 180),
    unitsPerBlock: MINIFIG_GAIT.unitsPerBlock,
  };
}

/** One leg's pose at a phase. */
export interface CreatureLegPose { swingDeg: number; liftDeg: number; kneeDeg: number; planted: boolean }

/**
 * The pose of every leg and the body at `cycles` (distance walked plus turn, divided by the cycle length) and
 * `amount` (0 standing .. 1 walking). The client animation (`creatureClientAnimations`) evaluates exactly this.
 */
export function creatureGaitPose(gait: CreatureGait, cycles: number, amount = 1): { legs: CreatureLegPose[]; bobUnits: number; rollDeg: number } {
  const b = gait.duty;
  const frac = (v: number): number => v - Math.floor(v);
  const legs = gait.legs.map(l => {
    const p = frac(cycles + l.phaseOffset);
    if (p < b) {
      const swing = amount * l.swingDeg * (1 - 2 * p / b);
      return { swingDeg: swing, liftDeg: l.stanceLift * swing, kneeDeg: 0, planted: true };
    }
    const s = (p - b) / (1 - b);
    const swing = -amount * l.swingDeg * Math.cos(Math.PI * s);
    const step = amount * l.liftDeg * Math.sin(Math.PI * s);
    return { swingDeg: swing, liftDeg: l.stanceLift * swing + step, kneeDeg: -0.5 * step, planted: amount === 0 };
  });
  const n = gait.legs.length;
  return {
    legs,
    bobUnits: -gait.bobUnits * amount * (1 - Math.cos(2 * Math.PI * n * cycles)) / 2,
    rollDeg: gait.swayDeg * amount * Math.sin(2 * Math.PI * cycles),
  };
}

/** The client animation of a creature entity: the walk clip's file and what the client entity plays. */
export interface CreatureClientAnimations {
  id: string;
  file: unknown;
  client: { animations: Record<string, string>; animate: Array<string | Record<string, string>>; initialize: string[]; preAnimation: string[] };
}

/**
 * The Molang walk for `gait`, its id under `typeId`. Each frame's `pre_animation` keeps the turn walked on the spot
 * (`v.cr_turn`, blocks), the amount (`v.cr_amt`) and every leg's phase (`v.cr_p<k>`); the clip turns each leg's swing
 * and lift spin bones (`rotation: [0, -angle, 0]`, the hinge convention: a positive angle is a right-handed turn about
 * the hinge axis, `interactiveAnimation`), bends a knee against the lift, and bobs and sways the body.
 */
export function creatureClientAnimations(typeId: string, gait: CreatureGait): CreatureClientAnimations {
  const id = `animation.${typeId.replace(':', '.')}.creature_walk`;
  const b = gait.duty, w = r5(1 - b), n = gait.legs.length;
  const num = (v: number): string => String(r5(v));
  const bones: Record<string, unknown> = {
    body: {
      position: [0, `-${num(gait.bobUnits)} * v.cr_amt * (1 - math.cos(${num(360 * n)} * v.cr_phase)) / 2`, 0],
      rotation: [0, 0, `${num(gait.swayDeg)} * v.cr_amt * math.sin(360 * v.cr_phase)`],
    },
  };
  gait.legs.forEach((l, k) => {
    const p = `v.cr_p${k}`, s = `(${p} - ${num(b)}) / ${num(w)}`;
    const swing = `v.cr_amt * (${p} < ${num(b)} ? ${num(l.swingDeg)} * (1 - 2 * ${p} / ${num(b)}) : -${num(l.swingDeg)} * math.cos(180 * ${s}))`;
    const step = `v.cr_amt * (${p} < ${num(b)} ? 0 : ${num(l.liftDeg)} * math.sin(180 * ${s}))`;
    // Positive angles are right-handed turns about the hinge axes; the channel is negated (`interactiveAnimation`).
    bones[l.bone] = { rotation: [0, `-(${swing})`, 0] };
    bones[l.liftBone] = { rotation: [0, `-(${num(l.stanceLift)} * ${swing} + ${step})`, 0] };
    if (l.kneeBone) bones[l.kneeBone] = { rotation: [0, `0.5 * (${step})`, 0] };
  });
  const pre = [
    // The turn since the last frame, wrapped to [-180, 180]: walked as the arc the feet sweep (`turnBlocksPerDeg`).
    `v.cr_dyaw = query.body_y_rotation - v.cr_yaw; v.cr_dyaw = v.cr_dyaw - 360 * math.round(v.cr_dyaw / 360); v.cr_yaw = query.body_y_rotation;`,
    `v.cr_turn = v.cr_turn + math.abs(v.cr_dyaw) * ${num(gait.turnBlocksPerDeg)};`,
    // Full amount at the minifig's full-swing speed (`GAIT_FULL_SWING_SPEED`) or a turn at `turnFullDegPerSecond`.
    `v.cr_amt = math.clamp(math.clamp(query.modified_move_speed / ${num(GAIT_FULL_SWING_SPEED)}, 0, 1) * query.is_moving + math.abs(v.cr_dyaw) / math.max(query.delta_time, 0.001) / ${num(CREATURE_GAIT.turnFullDegPerSecond)}, 0, 1);`,
    `v.cr_phase = (query.modified_distance_moved / ${num(gait.unitsPerBlock)} + v.cr_turn) / ${num(gait.cycleBlocks)};`,
    gait.legs.map((l, k) => `v.cr_p${k} = math.mod(v.cr_phase + ${num(l.phaseOffset)}, 1);`).join(' '),
  ];
  return {
    id,
    file: { format_version: '1.8.0', animations: { [id]: { loop: true, bones } } },
    client: {
      animations: { walk: id },
      animate: [{ walk: '!query.is_riding' }],
      initialize: ['v.cr_yaw = query.body_y_rotation; v.cr_turn = 0;'],
      preAnimation: pre,
    },
  };
}

/** The family every creature entity carries beside `craftmatic_figure` (the simulator's `figuresLive` reads it). */
export const CREATURE_FAMILY = 'craftmatic_creature';

/**
 * The walker's per-type tuning for a creature (scripts/figures.js `typeTuning`): it steps up and down no more than
 * 0.8 of its hip height (a small creature does not climb what a minifig climbs: Rocky's hips stand 0.66 blocks up,
 * so 0.53), never more than the figures' own `base` limits, and it never sits on a chair.
 */
export function creatureFigureTuning(hipHeightBlocks: number, base: Pick<FigureTuning, 'maxUp' | 'maxDown'>): Partial<FigureTuning> {
  const step = Math.round(Math.max(0.1, 0.8 * hipHeightBlocks) * 100) / 100;
  return { maxUp: Math.min(base.maxUp, step), maxDown: Math.min(base.maxDown, step), seatChance: 0 };
}
