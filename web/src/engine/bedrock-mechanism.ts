/**
 * CRANK TRAINS: a display model that moves by one crank, made to move in
 * Minecraft (IX-06; docs/bedrock-interactivity.md, "Mechanisms (crank trains)").
 *
 * The model is ONE entity whose rig nests a bone per STAGE of the train, each
 * stage moving one bone of the one before it:
 *   - `spin`: the outer stage, a continuous turn about a ring's axis, run only
 *     while the train has finished its phase (11389: the whole ship spins on
 *     its stand's turntable);
 *   - `slide`: a move along an axis by a distance, over a WINDOW of the train's
 *     phase (the crew module's rack slides out from between the fuel tanks);
 *   - `turn`: a turn about an axis through a pivot by an angle, over a window
 *     that starts partway through the phase (the knob gear the rack carries
 *     turns the module a quarter as it travels).
 * The phase (0 docked .. 1 undocked) and the spin are two float actor
 * properties; the client eases the phase and accumulates the spin angle per
 * frame in Molang, so one property write per change animates smoothly at any
 * frame rate. The static half (the stand, the ring's fixed bottom) stays in the
 * building shell.
 *
 * The runtime (`mechanismsRuntime`, serialised into `scripts/mechanisms.js`)
 * runs the crank's order: undocking eases the phase out and only then starts
 * the spin; docking stops the spin first (the client coasts it back to its
 * rest angle), waits for it, then eases the phase back in. A tap or the touch
 * interact button ("Undock" / "Dock") toggles it; the state lives in dynamic
 * properties and survives a reload. A freshly placed model undocks at once,
 * so the motion is seen the moment it is placed.
 *
 * Segmentation (`findCrankTrain`) is read from the geometry; the set canon
 * (set-canon.ts `SET_MECHANISMS`) names the moulds that ARE the mechanism and
 * the envelope of the crew, which the source's connections cannot separate
 * from the hull it slides through.
 */

import type { ParsedBrick } from './ldraw-parser.js';
import { classifiedDescription, withClassifiedDescriptions, type LdrawPartMesh, type Vec3 } from './ldraw-part-geometry.js';
import type { EntityRig, RigBone } from './minifig-rig.js';
import { hingeChain, type HingeChainNames } from './hinge-rig.js';
import { partStem } from './part-id.js';
import { floatActorProperty } from './bedrock-json.js';
import { SIZE_EVENT_PREFIX, SIZE_STEPS } from './bedrock-placement-pack.js';
import { INTERACTIVE_SIZE_PROPERTY, INTERACTIVE_TURN_PROPERTY, interactiveCollision, placeHitBox, rotateAbout, type HitBox } from './bedrock-interactives.js';
import type { CanonCrankTrain, MechanismEnvelopeBox } from './set-canon.js';

declare const world: any;
declare const system: any;

// ─── Constants ───────────────────────────────────────────────────────────────

/** Ticks per second (the server's rate; the phase timers count ticks). */
const TICKS_PER_SECOND = 20;
/** Seconds the client takes over the whole dock phase (slide and turn): the rack's ~10 studs at a calm hand crank. */
const PHASE_SECONDS = 4;
/**
 * A stopped spin carries on FORWARD to its rest angle, as a hand-cranked ring spins down, and never reverses: it may
 * speed up to `RETURN_MAX_DEG_S` (pushed at `RETURN_PUSH_DEG_S2`), brakes on the curve that brings it in at
 * `RETURN_BRAKE_DEG_S2`, and creeps the last degrees at `RETURN_CREEP_DEG_S`. Until 2026-12-18 it coasted back by the
 * shorter way at a flat 90 degrees a second: on the Saga (round 18c) it reversed out of the spin and stopped dead,
 * which read as a snap.
 */
const RETURN_MAX_DEG_S = 150;
const RETURN_PUSH_DEG_S2 = 90;
const RETURN_BRAKE_DEG_S2 = 120;
const RETURN_CREEP_DEG_S = 8;

/**
 * One client frame of the stopped spin's coast (the TS twin of the Molang in `mechanismAnimation`, which the tests
 * hold to it): the new angle and rate from the angle (degrees, [0, 360)) and rate (degrees a second) now.
 */
export function coastStep(spinDeg: number, rateDegS: number, dt: number): { spin: number; rate: number } {
  const left = spinDeg <= 0 ? 0 : 360 - spinDeg;
  if (left <= 0) return { spin: 0, rate: 0 };
  const target = Math.min(RETURN_MAX_DEG_S, Math.max(RETURN_CREEP_DEG_S, Math.sqrt(2 * RETURN_BRAKE_DEG_S2 * left)));
  const rate = rateDegS + Math.max(-dt * RETURN_BRAKE_DEG_S2, Math.min(dt * RETURN_PUSH_DEG_S2, target - rateDegS));
  return dt * rate >= left ? { spin: 0, rate } : { spin: spinDeg + dt * rate, rate };
}

/** The most ticks the coast takes from any start angle, spinning at `startRateDegS` when stopped (degree steps). */
export function longestCoastTicks(startRateDegS: number): number {
  let worst = 0;
  for (let a = 0.25; a < 360; a += 1) {
    let st = { spin: a, rate: startRateDegS }, n = 0;
    while (st.spin !== 0 && n < 10_000) { st = coastStep(st.spin, st.rate, 1 / TICKS_PER_SECOND); n++; }
    worst = Math.max(worst, n);
  }
  return worst;
}

export const MECHANISM = {
  PHASE_SECONDS,
  /** The server's copy of the phase ease: `PHASE_SECONDS` in ticks. */
  PHASE_TICKS: PHASE_SECONDS * TICKS_PER_SECOND,
  RETURN_MAX_DEG_S,
  RETURN_PUSH_DEG_S2,
  RETURN_BRAKE_DEG_S2,
  RETURN_CREEP_DEG_S,
  /**
   * Ticks the runtime waits after stopping the spin before the module turns back: the longest coast to the rest
   * angle (from just past it, at the slowest spin a canon may ask for, `longestCoastTicks`) and a quarter second the
   * client may be behind the server.
   */
  STOP_TICKS: longestCoastTicks(0) + 5,
  /** The turn starts no earlier than this share of the slide and no later than `TURN_START_MAX` ("partway"). */
  TURN_START_MIN: 0.25,
  TURN_START_MAX: 0.75,
  /** The sweep's candidate starts, as a share of the slide. */
  TURN_START_STEP: 0.05,
  /** Samples along the phase the turn sweep tests (the slide and the turn together). */
  SWEEP_STEPS: 12,
  /** Two parts' boxes closer than this (LDU, every axis) touch: the floods' contact. */
  CONTACT_LDU: 0.5,
  /** A part is behind the ring's turning half (on the stand's side) when its centre is this far (LDU) past the half's centre. */
  BEHIND_LDU: 2,
  /** A gear whose centre is this close (LDU) to the ring's axis is the drive on it. */
  ON_AXIS_LDU: 4,
  /** Rays across the crew's axis in the "between the tanks" check, and how far each looks (share of the crew's slide length). */
  ENCLOSED_RAYS: 16,
  ENCLOSED_REACH: 0.5,
  /** Spin-angle samples (degrees) the swept tap box and culling box are measured at. */
  SWEEP_SPIN_STEP_DEG: 15,
  /** A second tap within this many ticks is the same tap reported twice (the interactives' rule). */
  DEBOUNCE_TICKS: 6,
  /** How often (ticks) the runtime looks for newly placed or reloaded mechanisms. */
  SYNC_TICKS: 10,
} as const;

/** The actor property the client eases the dock phase to (0 docked .. 1 undocked). */
export const MX_PHASE_PROPERTY = 'craftmatic:mx_phase';
/** The actor property that runs the spin (1) or stops it at its rest angle (0). */
export const MX_SPIN_PROPERTY = 'craftmatic:mx_spin';
export const MECHANISM_FAMILY = 'craftmatic_mechanism';
/** The dynamic properties the placement writes on a spawned mechanism and the runtime keeps its state in. */
export const MX_KEYS = {
  index: 'craftmatic:mx', anchor: 'craftmatic:mx_anchor', rotation: 'craftmatic:mx_rotation', scale: 'craftmatic:mx_scale',
  state: 'craftmatic:mx_state', phase: 'craftmatic:mx_phase_now',
} as const;
/** The rig's root: the placement's quarter turn and wand size, about the entity origin (as the interactives' `ix_root`). */
const MX_ROOT_BONE = 'mx_root';
/** The interact button's words (lang keys, `mechanismLangLines`): shown while docked, and while undocked. */
export const MX_UNDOCK_TEXT = 'action.interact.craftmatic_undock';
export const MX_DOCK_TEXT = 'action.interact.craftmatic_dock';

// ─── Vector helpers ──────────────────────────────────────────────────────────

const IDENTITY: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const apply = (m: readonly number[], v: Vec3): Vec3 => [m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2], m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2], m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Unit vector, with float dust (|v| < 1e-12) set to 0 so an axis read off an identity frame is exact. */
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return a.map(v => (Math.abs(v / l) < 1e-12 ? 0 : v / l)) as Vec3; };
const toWorld = (b: ParsedBrick, v: Vec3): Vec3 => add([b.x, b.y, b.z], apply(b.rot ?? IDENTITY, v));
const unit = (i: number): Vec3 => [i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0];
const r3 = (v: number): number => Math.round(v * 1000) / 1000;
const r4 = (v: number): number => Math.round(v * 10000) / 10000;

interface Box { min: Vec3; max: Vec3 }
/** The eight corners of a placement's oriented part box, LDraw. */
function cornersOf(b: ParsedBrick, m: LdrawPartMesh): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [m.bounds.min[0], m.bounds.max[0]]) for (const y of [m.bounds.min[1], m.bounds.max[1]]) for (const z of [m.bounds.min[2], m.bounds.max[2]]) out.push(toWorld(b, [x, y, z]));
  return out;
}
function aabbOf(points: readonly Vec3[]): Box {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let i = 0; i < 3; i++) { if (p[i]! < min[i]!) min[i] = p[i]!; if (p[i]! > max[i]!) max[i] = p[i]!; }
  return { min, max };
}
const centreOf = (b: Box): Vec3 => scale(add(b.min, b.max), 0.5);
/** Boxes closer than `pad` on every axis (a negative overlap down to -pad still touches). */
const touching = (a: Box, b: Box, pad: number): boolean => [0, 1, 2].every(i => Math.min(a.max[i]!, b.max[i]!) - Math.max(a.min[i]!, b.min[i]!) > -pad);
const inBox = (p: Vec3, b: Box, pad: number): boolean => [0, 1, 2].every(i => p[i]! > b.min[i]! + pad && p[i]! < b.max[i]! - pad);
/** Where a ray from `o` along unit `d` enters a box, or Infinity (slab test). */
function rayBox(o: Vec3, d: Vec3, b: Box): number {
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]!) < 1e-12) { if (o[i]! < b.min[i]! || o[i]! > b.max[i]!) return Infinity; continue; }
    const a = (b.min[i]! - o[i]!) / d[i]!, c = (b.max[i]! - o[i]!) / d[i]!;
    t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
    if (t0 > t1) return Infinity;
  }
  return t0;
}

// ─── The model ───────────────────────────────────────────────────────────────

/** A spin about the ring's axis, run only while the phase holds at 1; it stops at its rest angle before the phase leaves 1. */
export interface SpinStage { kind: 'spin'; pivotLdu: Vec3; axisLdu: Vec3; periodSeconds: number; parent?: undefined }
/** A move along `axisLdu` by `distanceLdu` while the phase runs through `window`. */
export interface SlideStage { kind: 'slide'; pivotLdu: Vec3; axisLdu: Vec3; distanceLdu: number; window: [number, number]; parent: number }
/** A right-handed turn of `angleDeg` about `axisLdu` through `pivotLdu` while the phase runs through `window`. */
export interface TurnStage { kind: 'turn'; pivotLdu: Vec3; axisLdu: Vec3; angleDeg: number; window: [number, number]; parent: number }
/** One stage of a crank train; `parent` is the stage whose bone carries this one's (none: the rig's root). */
export type MechanismStage = SpinStage | SlideStage | TurnStage;

/** A part of the segmentation report: `#<index in the source (or the input)> <mould> <description> @ <x,y,z>`. */
export type MechanismPartRow = string;

/** What the segmentation found and why: the human check of IX-06 (shipped in the diagnostics as `mechanism`). */
export interface CrankTrainReport {
  label: string;
  ring: { turning: string; fixed: string; pivotLdu: Vec3; axisLdu: Vec3 };
  rack: string;
  turnGear: string;
  driveGear: string;
  spinPeriodSeconds: number;
  /** The slide's travel: the drive gear on the ring's axis runs to the rack's far end, less its own radius. */
  travelLdu: number;
  /** The turn's angle and start (share of the slide), with the sweep's count of sample points inside other parts per candidate. */
  turn: { angleDeg: number; startFraction: number; sweep: Array<{ sign: 1 | -1; start: number; hits: number }> };
  groups: { static: number; spin: number; slide: number; turn: number; unassigned: number };
  parts: { static: MechanismPartRow[]; spin: MechanismPartRow[]; slide: MechanismPartRow[]; turn: MechanismPartRow[]; unassigned: MechanismPartRow[] };
  /** How many parts each canon crew box took, in the canon's order. */
  crewBoxes: number[];
  /**
   * The share of rays across the crew's axis (perpendicular to the slide) from its turning part's centre that meet
   * the rest of the ship within half the crew's length: docked (it sits between the tanks) and undocked (it is out).
   */
  crewEnclosed: { docked: number; undocked: number };
}

/** A segmented crank train: the moving placements with the stage each rides, and the static half. */
export interface CrankTrain {
  label: string;
  /** Spin, slide, turn: each stage's bone is the child of its `parent`'s. */
  stages: MechanismStage[];
  /** Every placement that moves, spin first, then slide, then turn. */
  bricks: ParsedBrick[];
  /** The innermost stage carrying each of `bricks` (parallel). */
  stageOf: number[];
  /** The eight corners of each of `bricks`' oriented part box, LDraw (parallel): the sweep's tap box and culling box. */
  cornersLdu: Vec3[][];
  /** The static half (the stand and the ring's fixed bottom): it stays in the shell. */
  fixed: ParsedBrick[];
  /** The entity origin: the moving assembly's bottom centre, LDraw. */
  anchorLdu: Vec3;
  report: CrankTrainReport;
}

export type CrankTrainResult = { ok: true; train: CrankTrain } | { ok: false; reason: string };

/**
 * Segment a crank-driven model (`canon` names its ring, rack and turn gear and the crew's envelope):
 *  1. RING: the canon's turning and fixed halves (the nearest pair); the spin axis is the turning half's own up
 *     (a turntable turns about its local Y), pointing to the fixed half; its pivot the turning half's centre.
 *  2. STATIC: a contact flood from the fixed half over parts BEHIND the turning half (on the stand's side), then
 *     over whatever else touches it (the stand's base, far below the ship).
 *  3. SPIN: a contact flood from the turning half over everything not static, then the loose parts in front of the
 *     ring within the ship's reach (an ornament the source left a hair off its mount).
 *  4. CREW: the rack (it slides) and the turn gear (it turns), and every non-static part inside a canon envelope
 *     box, measured in the train's own frame from the turn gear's centre; the drive gear on the ring's axis never
 *     slides. The slide axis is the rack's long axis, pointing to its end nearest the drive gear; the TRAVEL runs
 *     the drive gear to the rack's far end. The turn axis is the turn gear's thinnest axis (its axle).
 *  5. TURN WINDOW: the turning parts are swept through slide and turn for each sign and each start between
 *     `TURN_START_MIN` and `TURN_START_MAX`; the fewest sample points inside other parts wins, the earliest start
 *     on a tie (the reviews: "partway through the slide").
 * Fails with a reason, never a guess, when a named mould or the drive gear is missing.
 */
export function findCrankTrain(bricks: readonly ParsedBrick[], sourceMeshes: ReadonlyMap<string, LdrawPartMesh | null>, canon: CanonCrankTrain, options: { sourceIndex?: ReadonlyMap<ParsedBrick, number> } = {}): CrankTrainResult {
  const meshes = withClassifiedDescriptions(sourceMeshes);
  const meshOf = (b: ParsedBrick): LdrawPartMesh | null => { const m = meshes.get(b.part); return m && m.triangles.length ? m : null; };
  const parts = bricks.filter(b => meshOf(b));
  const corners = new Map<ParsedBrick, Vec3[]>(parts.map(b => [b, cornersOf(b, meshOf(b)!)]));
  const boxes = new Map<ParsedBrick, Box>(parts.map(b => [b, aabbOf(corners.get(b)!)]));
  const centre = (b: ParsedBrick): Vec3 => centreOf(boxes.get(b)!);
  const description = (b: ParsedBrick): string => classifiedDescription(meshOf(b)!).replace(/^[~=_]+\s*/, '');
  const ofMould = (ids: readonly string[]): ParsedBrick[] => parts.filter(b => ids.includes(partStem(b.part)));
  const nearest = (list: ParsedBrick[], to: Vec3): ParsedBrick | undefined => list.reduce<ParsedBrick | undefined>((best, b) => (!best || Math.hypot(...sub(centre(b), to)) < Math.hypot(...sub(centre(best), to)) ? b : best), undefined);
  /** A part's own axis `i` in the world, and its extent along it. */
  const localAxis = (b: ParsedBrick, i: number): Vec3 => norm(apply(b.rot ?? IDENTITY, unit(i)));
  const extentOf = (b: ParsedBrick, i: number): number => { const m = meshOf(b)!; return m.bounds.max[i]! - m.bounds.min[i]!; };
  const meshCentre = (b: ParsedBrick): Vec3 => { const m = meshOf(b)!; return toWorld(b, scale(add(m.bounds.min, m.bounds.max), 0.5)); };

  // 1. The ring.
  const turning = ofMould(canon.ring.turning), fixedHalves = ofMould(canon.ring.fixed);
  if (!turning.length) return { ok: false, reason: `no ring top (${canon.ring.turning.join('/')}) in the model` };
  if (!fixedHalves.length) return { ok: false, reason: `no ring bottom (${canon.ring.fixed.join('/')}) in the model` };
  let ringT = turning[0]!, ringF = fixedHalves[0]!, best = Infinity;
  for (const t of turning) for (const f of fixedHalves) { const d = Math.hypot(...sub(centre(t), centre(f))); if (d < best) { best = d; ringT = t; ringF = f; } }
  const pivot = meshCentre(ringT);
  let axis = localAxis(ringT, 1);
  if (dot(axis, sub(meshCentre(ringF), pivot)) < 0) axis = scale(axis, -1) as Vec3;
  /** How far behind the turning half (toward the stand) a point is, along the spin axis. */
  const behind = (p: Vec3): number => dot(sub(p, pivot), axis);
  const fromAxis = (p: Vec3): number => { const v = sub(p, pivot); return Math.hypot(...sub(v, scale(axis, dot(v, axis)))); };

  // Contact neighbours on a coarse grid (the floods below ask for them a few thousand times).
  const CELL = 40;
  const grid = new Map<string, ParsedBrick[]>();
  for (const b of parts) {
    const bb = boxes.get(b)!;
    for (let x = Math.floor(bb.min[0] / CELL); x <= Math.floor(bb.max[0] / CELL); x++)
      for (let y = Math.floor(bb.min[1] / CELL); y <= Math.floor(bb.max[1] / CELL); y++)
        for (let z = Math.floor(bb.min[2] / CELL); z <= Math.floor(bb.max[2] / CELL); z++) { const k = `${x},${y},${z}`; const l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); }
  }
  const neighbours = (b: ParsedBrick): ParsedBrick[] => {
    const bb = boxes.get(b)!, out = new Set<ParsedBrick>(), pad = MECHANISM.CONTACT_LDU;
    for (let x = Math.floor((bb.min[0] - pad) / CELL); x <= Math.floor((bb.max[0] + pad) / CELL); x++)
      for (let y = Math.floor((bb.min[1] - pad) / CELL); y <= Math.floor((bb.max[1] + pad) / CELL); y++)
        for (let z = Math.floor((bb.min[2] - pad) / CELL); z <= Math.floor((bb.max[2] + pad) / CELL); z++)
          for (const o of grid.get(`${x},${y},${z}`) ?? []) if (o !== b && touching(bb, boxes.get(o)!, pad)) out.add(o);
    return [...out];
  };
  /** Grow `into` from `seeds` (already in it or not) over touching parts `admit` lets in. */
  const flood = (seeds: ParsedBrick[], into: Set<ParsedBrick>, admit: (b: ParsedBrick) => boolean): void => {
    for (const s of seeds) into.add(s);
    const queue = [...seeds];
    while (queue.length) for (const n of neighbours(queue.shift()!)) if (!into.has(n) && admit(n)) { into.add(n); queue.push(n); }
  };

  // 2-3. Static and spin.
  const hT = behind(centre(ringT));
  const staticSet = new Set<ParsedBrick>();
  flood([ringF], staticSet, b => b !== ringT && behind(centre(b)) > hT + MECHANISM.BEHIND_LDU);
  const spinSet = new Set<ParsedBrick>();
  flood([ringT], spinSet, b => !staticSet.has(b));
  // The rest of the stand: what touches it and was not reached from the ship (its base, far below the ring).
  flood([...staticSet], staticSet, b => !spinSet.has(b));
  // Loose parts in front of the ring within the ship's reach (radius and depth) ride with it.
  const reach = Math.max(...[...spinSet].flatMap(b => corners.get(b)!.map(fromAxis)));
  const depth = Math.min(...[...spinSet].flatMap(b => corners.get(b)!.map(behind)));
  for (const b of parts) {
    if (staticSet.has(b) || spinSet.has(b)) continue;
    const ps = corners.get(b)!;
    if (ps.every(p => fromAxis(p) <= reach && behind(p) >= depth && behind(p) <= hT + MECHANISM.BEHIND_LDU)) spinSet.add(b);
  }
  // The train's own parts, for the "every part once" check: what touches the ring through the stand or the ship.
  const component = new Set<ParsedBrick>();
  flood([ringT, ringF], component, () => true);
  const unassigned = [...component].filter(b => !staticSet.has(b) && !spinSet.has(b));

  // 4. The crew.
  const racks = ofMould(canon.rack);
  if (!racks.length) return { ok: false, reason: `no gear rack (${canon.rack.join('/')}) in the model` };
  const rack = racks.reduce((a, b) => (fromAxis(centre(b)) < fromAxis(centre(a)) ? b : a));
  const gears = ofMould(canon.turnGear);
  if (!gears.length) return { ok: false, reason: `no turn gear (${canon.turnGear.join('/')}) in the model` };
  const turnGear = nearest(gears, centre(rack))!;
  if (staticSet.has(rack) || staticSet.has(turnGear)) return { ok: false, reason: 'the rack or the turn gear is on the stand, not on the ring' };
  const rackLong = [0, 1, 2].reduce((a, i) => (extentOf(rack, i) > extentOf(rack, a) ? i : a), 0);
  let slideAxis = localAxis(rack, rackLong);
  const rackCentre = meshCentre(rack), rackHalf = extentOf(rack, rackLong) / 2;
  // The drive: a gear on the ring's axis (not the rack), the one nearest the rack.
  const drives = parts.filter(b => b !== rack && /\bGear\b/i.test(description(b)) && !/\bRack\b/i.test(description(b)) && fromAxis(meshCentre(b)) <= MECHANISM.ON_AXIS_LDU);
  const drive = nearest(drives, rackCentre);
  if (!drive) return { ok: false, reason: 'no gear on the ring\'s axis meshes with the rack (the drive that sets the travel)' };
  const driveThin = [0, 1, 2].reduce((a, i) => (extentOf(drive, i) < extentOf(drive, a) ? i : a), 0);
  const driveRadius = Math.max(...[0, 1, 2].filter(i => i !== driveThin).map(i => extentOf(drive, i))) / 2;
  const driveAt = dot(sub(meshCentre(drive), rackCentre), slideAxis);
  // The rack runs toward its end nearest the drive, until the drive meets its far end.
  if (driveAt < 0) slideAxis = scale(slideAxis, -1) as Vec3;
  const travel = Math.abs(driveAt) + rackHalf - driveRadius;
  if (!(travel > 0)) return { ok: false, reason: 'the drive gear is past the rack\'s far end: no travel' };
  const turnThin = [0, 1, 2].reduce((a, i) => (extentOf(turnGear, i) < extentOf(turnGear, a) ? i : a), 0);
  const turnPivot = meshCentre(turnGear);
  let turnAxis = localAxis(turnGear, turnThin);
  if (dot(turnAxis, sub(pivot, turnPivot)) > 0) turnAxis = scale(turnAxis, -1) as Vec3;
  const across = norm(cross(slideAxis, turnAxis));
  /** A part's box in the train's frame (slide, across, axial) from the turn gear's centre. */
  const frameBox = (b: ParsedBrick): Box => aabbOf(corners.get(b)!.map(p => { const v = sub(p, turnPivot); return [dot(v, slideAxis), dot(v, across), dot(v, turnAxis)] as Vec3; }));
  const inside = (fb: Box, e: MechanismEnvelopeBox): boolean =>
    e.slide[0] <= fb.min[0] && fb.max[0] <= e.slide[1] && e.across[0] <= fb.min[1] && fb.max[1] <= e.across[1] && e.axial[0] <= fb.min[2] && fb.max[2] <= e.axial[1];
  const slideSet = new Set<ParsedBrick>([rack]), turnSet = new Set<ParsedBrick>([turnGear]);
  const crewBoxes = canon.crew.map(() => 0);
  for (const b of parts) {
    if (staticSet.has(b) || b === rack || b === turnGear || b === drive) continue;
    const fb = frameBox(b);
    const k = canon.crew.findIndex(e => inside(fb, e));
    if (k < 0) continue;
    crewBoxes[k]!++;
    (canon.crew[k]!.turns ? turnSet : slideSet).add(b);
  }
  // The crew rides the ship: whatever of it the floods left out (a module touching nothing) is the ship's too.
  for (const b of [...slideSet, ...turnSet]) spinSet.delete(b);
  const unassignedLeft = unassigned.filter(b => !slideSet.has(b) && !turnSet.has(b) && !spinSet.has(b));

  // 5. The turn's sign and start, by a sweep of the turning parts through the slide and the turn.
  const samples: Vec3[] = [];
  for (const b of turnSet) {
    const c = centre(b);
    samples.push(c, ...corners.get(b)!.map(p => add(c, scale(sub(p, c), 0.75))));
  }
  const crew = new Set<ParsedBrick>([...slideSet, ...turnSet]);
  const sweptBox = aabbOf([...samples, ...samples.map(p => add(p, scale(slideAxis, travel)))]);
  const swing = Math.max(...samples.map(p => Math.hypot(...sub(p, turnPivot))));
  const region: Box = { min: sub(sweptBox.min, [swing, swing, swing]), max: add(sweptBox.max, [swing, swing, swing]) };
  const obstacles = parts.filter(b => !crew.has(b) && touching(boxes.get(b)!, region, 0)).map(b => boxes.get(b)!)
    // What the docked crew already sits in (a round tank's box around the module) does not count against it.
    .filter(bb => !samples.some(p => inBox(p, bb, 1)));
  const at = (p: Vec3, t: number, sign: number, start: number): Vec3 => {
    const shift = scale(slideAxis, travel * t);
    const turned = Math.min(1, Math.max(0, (t - start) / (1 - start)));
    return rotateAbout(add(p, shift), add(turnPivot, shift), turnAxis, sign * canon.turnDeg * turned);
  };
  const sweep: CrankTrainReport['turn']['sweep'] = [];
  for (const sign of [1, -1] as const) {
    for (let start = MECHANISM.TURN_START_MIN; start <= MECHANISM.TURN_START_MAX + 1e-9; start += MECHANISM.TURN_START_STEP) {
      let hits = 0;
      for (let s = 0; s <= MECHANISM.SWEEP_STEPS; s++) {
        const t = s / MECHANISM.SWEEP_STEPS;
        for (const p of samples) { const q = at(p, t, sign, start); if (obstacles.some(bb => inBox(q, bb, 1))) hits++; }
      }
      sweep.push({ sign, start: r3(start), hits });
    }
  }
  const chosen = sweep.reduce((a, b) => (b.hits < a.hits || (b.hits === a.hits && b.start < a.start) ? b : a));

  // Between the tanks? Rays across the crew's axis from the turning crew's centre, docked and undocked.
  const crewLength = Math.max(...[...turnSet].flatMap(b => corners.get(b)!.map(p => dot(p, slideAxis)))) - Math.min(...[...turnSet].flatMap(b => corners.get(b)!.map(p => dot(p, slideAxis))));
  const hull = parts.filter(b => spinSet.has(b)).map(b => boxes.get(b)!);
  const turnCentre = scale([...turnSet].reduce<Vec3>((s, b) => add(s, centre(b)), [0, 0, 0]), 1 / turnSet.size);
  const enclosed = (o: Vec3): number => {
    let met = 0;
    for (let k = 0; k < MECHANISM.ENCLOSED_RAYS; k++) {
      const a = (k / MECHANISM.ENCLOSED_RAYS) * Math.PI * 2;
      const d = norm(add(scale(across, Math.cos(a)), scale(turnAxis, Math.sin(a))));
      if (hull.some(bb => !inBox(o, bb, 0) && rayBox(o, d, bb) <= crewLength * MECHANISM.ENCLOSED_REACH)) met++;
    }
    return r3(met / MECHANISM.ENCLOSED_RAYS);
  };

  // The stages, and the moving placements in stage order.
  const stages: MechanismStage[] = [
    { kind: 'spin', pivotLdu: pivot, axisLdu: axis, periodSeconds: canon.spinPeriodSeconds },
    { kind: 'slide', pivotLdu: rackCentre, axisLdu: slideAxis, distanceLdu: travel, window: [0, 1], parent: 0 },
    { kind: 'turn', pivotLdu: turnPivot, axisLdu: turnAxis, angleDeg: chosen.sign * canon.turnDeg, window: [chosen.start, 1], parent: 1 },
  ];
  const order = (set: Set<ParsedBrick>): ParsedBrick[] => bricks.filter(b => set.has(b));
  const moving = [...order(spinSet), ...order(slideSet), ...order(turnSet)];
  const stageOf = moving.map(b => (turnSet.has(b) ? 2 : slideSet.has(b) ? 1 : 0));
  const movingBox = aabbOf(moving.flatMap(b => corners.get(b)!));
  const anchorLdu: Vec3 = [(movingBox.min[0] + movingBox.max[0]) / 2, movingBox.max[1], (movingBox.min[2] + movingBox.max[2]) / 2];
  // A row names the placement by its index in the SOURCE when the caller knows it (the input may be a filtered list).
  const indexOf = options.sourceIndex ?? new Map(bricks.map((b, i) => [b, i]));
  const row = (b: ParsedBrick): MechanismPartRow => `#${indexOf.get(b)} ${partStem(b.part)} ${description(b)} @ ${[b.x, b.y, b.z].map(v => Math.round(v)).join(',')}`;
  const named = (b: ParsedBrick): string => `${partStem(b.part)} ${description(b)}`;
  const report: CrankTrainReport = {
    label: canon.label,
    ring: { turning: named(ringT), fixed: named(ringF), pivotLdu: pivot.map(r3) as Vec3, axisLdu: axis.map(r4) as Vec3 },
    rack: named(rack), turnGear: named(turnGear), driveGear: named(drive),
    spinPeriodSeconds: canon.spinPeriodSeconds,
    travelLdu: r3(travel),
    turn: { angleDeg: chosen.sign * canon.turnDeg, startFraction: chosen.start, sweep },
    groups: { static: staticSet.size, spin: spinSet.size, slide: slideSet.size, turn: turnSet.size, unassigned: unassignedLeft.length },
    parts: { static: order(staticSet).map(row), spin: order(spinSet).map(row), slide: order(slideSet).map(row), turn: order(turnSet).map(row), unassigned: unassignedLeft.map(row) },
    crewBoxes,
    crewEnclosed: { docked: enclosed(turnCentre), undocked: enclosed(add(turnCentre, scale(slideAxis, travel))) },
  };
  return { ok: true, train: { label: canon.label, stages, bricks: moving, stageOf, cornersLdu: moving.map(b => corners.get(b)!), fixed: order(staticSet), anchorLdu, report } };
}

/** One line for the pack warnings: what the segmentation found. */
export function crankTrainSummary(train: CrankTrain): string {
  const r = train.report, g = r.groups;
  return `${r.label} mechanism (set canon): ${g.static} parts stay on the stand, ${g.spin} spin on ${r.ring.turning}, ${g.slide} slide ${Math.round(r.travelLdu)} LDU on ${r.rack} and ${g.turn} turn ${r.turn.angleDeg} degrees from ${Math.round(r.turn.startFraction * 100)} percent of the slide; spin ${r.spinPeriodSeconds} s a turn; the crew is ${Math.round(r.crewEnclosed.docked * 100)} percent enclosed docked, ${Math.round(r.crewEnclosed.undocked * 100)} percent undocked${g.unassigned ? `; ${g.unassigned} parts touching it are in no group` : ''}.`;
}

// ─── Rig and client animation ────────────────────────────────────────────────

/** The three bones of stage `k`'s chain (`hingeChain`): the stage's placements belong to `untilt`, the animation moves `spin`. */
export const stageBones = (k: number): HingeChainNames => ({ tilt: `mx${k}_tilt`, spin: `mx${k}`, untilt: `mx${k}_untilt` });

/**
 * The entity rig: a root at the anchor (the placement's turn and size), then one hinge chain per stage, each under
 * its parent stage's chain, so a stage moves everything its children carry. Every stage's moving bone turns (spin,
 * turn) or moves (slide) along the chain's axis: the tilt maps the bone's up onto it.
 */
export function mechanismRig(train: CrankTrain): EntityRig {
  const bones: RigBone[] = [{ name: MX_ROOT_BONE, pivotLdu: train.anchorLdu }];
  train.stages.forEach((st, k) => bones.push(...hingeChain(stageBones(k), st.pivotLdu, st.axisLdu, st.parent === undefined ? MX_ROOT_BONE : stageBones(st.parent).untilt)));
  return { bones, boneOf: train.stageOf.map(k => stageBones(k).untilt) };
}

/** The actor properties a mechanism carries: its phase and spin, and the placement's quarter turn and wand size (the interactives' own names). */
export function mechanismProperties(): Record<string, unknown> {
  return {
    [MX_PHASE_PROPERTY]: floatActorProperty([0, 1], 0),
    [MX_SPIN_PROPERTY]: floatActorProperty([0, 1], 0),
    [INTERACTIVE_TURN_PROPERTY]: floatActorProperty([0, 360], 0),
    [INTERACTIVE_SIZE_PROPERTY]: floatActorProperty([0.1, 8], 1),
  };
}

/** The share of a window `[a, b]` of the phase that has run, as Molang over `v.mx_phase`. */
const windowed = ([a, b]: [number, number]): string => (a <= 0 && b >= 1 ? 'math.clamp(v.mx_phase, 0, 1)' : `math.clamp((v.mx_phase - ${r4(a)}) / ${r4(b - a)}, 0, 1)`);

/**
 * The client animation. `pre_animation` eases `v.mx_phase` toward the phase property over `PHASE_SECONDS` and
 * advances `v.mx_spin` at 360 / period degrees a second while the spin property is on AND the phase has arrived;
 * with the spin off it carries on forward to 0, braking in (`coastStep`), and stops there. The root
 * bone carries the placement's turn and size (as `interactiveAnimation`'s does); each stage's moving bone follows
 * its stage: a spin or a turn about the bone's Y (negated: the geometry writer's convention, so a positive angle
 * is right-handed about the stage's axis), a slide along the bone's Y in geometry units.
 */
export function mechanismAnimation(typeId: string, train: CrankTrain, unitsPerLdu: number): { id: string; file: unknown; initialize: string[]; preAnimation: string[] } {
  const id = `animation.${typeId.replace(':', '.')}.mechanism`;
  const phase = `q.property('${MX_PHASE_PROPERTY}')`, spinOn = `q.property('${MX_SPIN_PROPERTY}')`;
  const size = `q.property('${INTERACTIVE_SIZE_PROPERTY}')`;
  const spin = train.stages.find((s): s is SpinStage => s.kind === 'spin');
  const phaseRate = r4(1 / MECHANISM.PHASE_SECONDS);
  const spinRate = r4(360 / (spin?.periodSeconds ?? 1));
  const bones: Record<string, unknown> = {
    [MX_ROOT_BONE]: { rotation: [0, `q.property('${INTERACTIVE_TURN_PROPERTY}')`, 0], scale: [size, size, size] },
  };
  train.stages.forEach((st, k) => {
    const bone = stageBones(k).spin;
    if (st.kind === 'spin') bones[bone] = { rotation: [0, '-v.mx_spin', 0] };
    else if (st.kind === 'slide') bones[bone] = { position: [0, `${windowed(st.window)} * ${r4(st.distanceLdu * unitsPerLdu)}`, 0] };
    else bones[bone] = { rotation: [0, `${windowed(st.window)} * (${r4(-st.angleDeg)})`, 0] };
  });
  return {
    id,
    file: { format_version: '1.8.0', animations: { [id]: { loop: true, bones } } },
    initialize: [`v.mx_phase = ${phase};`, 'v.mx_spin = 0;', 'v.mx_rate = 0;'],
    preAnimation: [
      `v.mx_phase = v.mx_phase + math.clamp(${phase} - v.mx_phase, -q.delta_time * ${phaseRate}, q.delta_time * ${phaseRate});`,
      // Spinning: forward at the canon's rate, wrapped. Stopped: `coastStep` - on forward to 0, braking in, then still
      // (Molang ternaries nest in brackets; `v.mx_left` is the way still to go, 0 at rest).
      `v.mx_run = (${spinOn} > 0.5 && v.mx_phase >= 0.999) ? 1 : 0;`,
      `v.mx_left = (v.mx_run > 0.5 || v.mx_spin <= 0) ? 0 : 360 - v.mx_spin;`,
      `v.mx_rate = (v.mx_run > 0.5) ? ${spinRate} : ((v.mx_left <= 0) ? 0 : v.mx_rate + math.clamp(math.clamp(math.sqrt(${r4(2 * MECHANISM.RETURN_BRAKE_DEG_S2)} * v.mx_left), ${MECHANISM.RETURN_CREEP_DEG_S}, ${MECHANISM.RETURN_MAX_DEG_S}) - v.mx_rate, -q.delta_time * ${MECHANISM.RETURN_BRAKE_DEG_S2}, q.delta_time * ${MECHANISM.RETURN_PUSH_DEG_S2}));`,
      `v.mx_spin = (v.mx_run > 0.5) ? math.mod(v.mx_spin + q.delta_time * v.mx_rate, 360) : ((v.mx_left <= 0 || q.delta_time * v.mx_rate >= v.mx_left) ? 0 : v.mx_spin + q.delta_time * v.mx_rate);`,
    ],
  };
}

/**
 * The tap box: every moving part's corners docked and undocked (slid and turned), turned through a whole spin,
 * as one square-footprint box about the entity origin (`toModel` maps LDraw to model blocks at 100 percent; the
 * placement's turn and size are applied per component group, `placeHitBox`). A spinning ship needs a box over all
 * of its sweep: a finger lands wherever the ship is drawn at that moment.
 */
export function mechanismHitBox(train: CrankTrain, toModel: (p: Vec3) => Vec3): HitBox {
  const pts = sweptPoints(train).map(toModel);
  const o = toModel(train.anchorLdu);
  const b = aabbOf(pts);
  return {
    width: r3(Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2])),
    height: r3(b.max[1] - b.min[1]),
    pivot: [r3((b.min[0] + b.max[0]) / 2 - o[0]), r3((b.min[1] + b.max[1]) / 2 - o[1]), r3((b.min[2] + b.max[2]) / 2 - o[2])],
  };
}

/** Every moving brick's box corners, docked and fully undocked, turned through a whole spin, LDraw. */
export function sweptPoints(train: CrankTrain): Vec3[] {
  const base = train.cornersLdu;
  const out: Vec3[] = [];
  const spin = train.stages[0]!;
  for (const undocked of [false, true]) {
    const placed = base.map((ps, k) => ps.map(p => (undocked ? posed(train, train.stageOf[k]!, p, 1) : p)));
    for (let deg = 0; deg < 360; deg += MECHANISM.SWEEP_SPIN_STEP_DEG) for (const ps of placed) for (const p of ps) out.push(spin.kind === 'spin' ? rotateAbout(p, spin.pivotLdu, spin.axisLdu, deg) : p);
  }
  return out;
}

/** Where a point carried by stage `k` is at `phase` (spin at rest), applying the stage and every parent stage, innermost first. */
export function posed(train: CrankTrain, k: number, p: Vec3, phase: number): Vec3 {
  const chain: number[] = [];
  for (let s: number | undefined = k; s !== undefined; s = train.stages[s]!.parent) chain.push(s);
  // Innermost first: a turn's pivot moves with the slide that carries it, so turn about the docked pivot, then slide.
  let q = p;
  for (const s of chain) {
    const st = train.stages[s]!;
    if (st.kind === 'spin') continue;
    const f = Math.min(1, Math.max(0, (phase - st.window[0]) / Math.max(1e-9, st.window[1] - st.window[0])));
    q = st.kind === 'slide' ? add(q, scale(st.axisLdu, st.distanceLdu * f)) : rotateAbout(q, st.pivotLdu, st.axisLdu, st.angleDeg * f);
  }
  return q;
}

/**
 * The geometry's culling box widened to the mechanism's whole sweep (a spun or undocked ship reaches past the
 * docked model's box), in model units about the entity origin: every mesh of `geometry` declares it.
 */
export function widenVisibleBounds(geometry: unknown, extentUnits: { min: Vec3; max: Vec3 }, padUnits: number): void {
  const list = (geometry as { 'minecraft:geometry'?: Array<{ description: Record<string, unknown> }> })['minecraft:geometry'] ?? [];
  const { min, max } = extentUnits;
  // `visible_bounds_width` is a diameter about the entity position on BOTH horizontal axes (bedrock-placement-pack.ts).
  const half = Math.max(Math.abs(min[0]), Math.abs(max[0]), Math.abs(min[2]), Math.abs(max[2])) + padUnits;
  for (const g of list) {
    g.description['visible_bounds_width'] = r3(half * 2 / 16);
    g.description['visible_bounds_height'] = r3((max[1] - min[1] + 2 * padUnits) / 16);
    g.description['visible_bounds_offset'] = [0, r3((min[1] + max[1]) / 2 / 16), 0];
  }
}

// ─── Behaviour ───────────────────────────────────────────────────────────────

/** The component group / event that sets the tap box and the button for a turn, a size and a state. */
export const mxHitGroupName = (rotation: number, pct: number, docked: boolean): string => `craftmatic:mxh_${rotation}_${pct}_${docked ? 'd' : 'u'}`;

/** The lang lines the interact button reads. */
export const mechanismLangLines = (): string[] => [`${MX_UNDOCK_TEXT}=Undock`, `${MX_DOCK_TEXT}=Dock`];

/**
 * The behaviour: static, unhurt, not pushed, tap- and interact-able, persistent. Its tap box and its interact
 * button ("Undock" while docked, "Dock" otherwise) are a component group per placement turn x wand size x state
 * (`mxHitGroupName`), which the runtime selects; the wand's own `craftmatic:size_<pct>` events select the turn-0
 * undocked group (a fresh placement undocks at once) until the runtime's first sync. Like an interactive it keeps
 * yaw 0 at scale 1: the rig's root turns and sizes it, so the world-aligned tap box means what the pack wrote.
 */
export function mechanismBehavior(typeId: string, hit: HitBox): unknown {
  const boxes = { closed: [hit], open: [hit] };
  const interact = (docked: boolean): unknown => ({ interactions: [{ interact_text: docked ? MX_UNDOCK_TEXT : MX_DOCK_TEXT, swing: true }] });
  const all: string[] = [];
  for (const r of [0, 90, 180, 270]) for (const pct of SIZE_STEPS) for (const docked of [true, false]) all.push(mxHitGroupName(r, pct, docked));
  const groups: Record<string, unknown> = {}, events: Record<string, unknown> = {};
  for (const r of [0, 90, 180, 270]) for (const pct of SIZE_STEPS) for (const docked of [true, false]) {
    const name = mxHitGroupName(r, pct, docked), f = pct / 100;
    groups[name] = {
      'minecraft:custom_hit_test': { hitboxes: [placeHitBox(hit, r, f)] },
      'minecraft:collision_box': interactiveCollision(boxes, f),
      'minecraft:interact': interact(docked),
    };
    events[name] = { remove: { component_groups: all.filter(n => n !== name) }, add: { component_groups: [name] } };
  }
  for (const pct of SIZE_STEPS) events[`${SIZE_EVENT_PREFIX}${pct}`] = { remove: { component_groups: all.filter(n => n !== mxHitGroupName(0, pct, false)) }, add: { component_groups: [mxHitGroupName(0, pct, false)] } };
  return { format_version: '1.26.30', 'minecraft:entity': {
    description: { identifier: typeId, is_spawnable: false, is_summonable: true, properties: mechanismProperties() },
    components: {
      'minecraft:type_family': { family: [MECHANISM_FAMILY] },
      'minecraft:persistent': {}, 'minecraft:nameable': {},
      'minecraft:health': { value: 20, max: 20 },
      'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
      'minecraft:fire_immune': {},
      'minecraft:knockback_resistance': { value: 1 },
      'minecraft:collision_box': interactiveCollision(boxes),
      'minecraft:custom_hit_test': { hitboxes: [hit] },
      'minecraft:physics': { has_gravity: false, has_collision: false },
      // NOT `minecraft:pushable`: format 1.26.30 dropped it and the whole entity then fails to load.
      'minecraft:pushable_by_block': {},
      'minecraft:interact': interact(false),
    },
    component_groups: groups, events,
  } };
}

// ─── Runtime ─────────────────────────────────────────────────────────────────

export interface MechanismRuntimeConfig {
  family: string;
  /** The pack's label, for the ready line in the content log. */
  label: string;
  /** One per mechanism entity type the pack ships (the placement writes the index into `craftmatic:mx`). */
  items: Array<{ type: string; label: string }>;
  /** The server's phase ease (`MECHANISM.PHASE_TICKS`) and the wait for a stopped spin (`MECHANISM.STOP_TICKS`). */
  phaseTicks: number;
  stopTicks: number;
}

/**
 * The runtime, serialised into `scripts/mechanisms.js` with `.toString()`: it may not reference anything outside
 * itself (its keys repeat `MX_KEYS` and the property names; the test checks the shipped text names them).
 *
 * States: `docked` -> (press) `undocking` (phase 1) -> `undocked` (spin on) -> (press) `stopping` (spin off; the
 * client coasts to its rest angle) -> after `stopTicks` `docking` (phase 0) -> `docked`. A press during a move turns
 * it round (`undocking` <-> `docking`, `stopping` -> `undocked`). The server keeps its own copy of the client's
 * phase ease to know when a move has ended. A freshly placed mechanism (no stored state) undocks at once; a
 * reloaded one lands where its last move was going.
 */
function mechanismsRuntime(config: MechanismRuntimeConfig): void {
  const K = { index: 'craftmatic:mx', anchor: 'craftmatic:mx_anchor', rotation: 'craftmatic:mx_rotation', scale: 'craftmatic:mx_scale', state: 'craftmatic:mx_state', phase: 'craftmatic:mx_phase_now' };
  const P = { phase: 'craftmatic:mx_phase', spin: 'craftmatic:mx_spin', turn: 'craftmatic:turn', size: 'craftmatic:size' };
  const SIZES = [25, 50, 75, 100, 150, 200, 300, 400];
  const DEBOUNCE = 6;
  interface Rec { e: any; label: string; state: string; phase: number; timer: number; r: number; pct: number }
  const live = new Map<string, Rec>();
  const lastUse = new Map<string, number>();
  const step = 1 / Math.max(1, config.phaseTicks);
  const valid = (e: any): boolean => { try { return typeof e.isValid === 'function' ? e.isValid() : e.isValid !== false; } catch { return false; } };
  const itemOf = (e: any): number | undefined => {
    let i: any; try { i = e.getDynamicProperty(K.index); } catch { return undefined; }
    if (typeof i === 'number' && config.items[i] && config.items[i]!.type === e.typeId) return i;
    const k = config.items.findIndex(it => it.type === e.typeId);
    return k >= 0 ? k : undefined;
  };
  const setProp = (e: any, name: string, v: number): void => { try { e.setProperty(name, v); } catch { /* property component missing: the content log says why */ } };
  const say = (p: any, s: string): void => { try { p?.onScreenDisplay?.setActionBar(s); } catch { /* player left */ } };
  const sound = (e: any, id: string): void => { try { e.dimension.playSound(id, e.location, { volume: 1, pitch: 1 }); } catch { /* sound unknown */ } };
  /** Select the tap box and the button for the placement's turn and size and the state (`mxHitGroupName`). */
  const group = (rec: Rec): void => {
    const docked = rec.state === 'docked' || rec.state === 'docking';
    try { rec.e.triggerEvent(`craftmatic:mxh_${rec.r}_${rec.pct}_${docked ? 'd' : 'u'}`); } catch { /* event missing: an older pack */ }
  };
  const enter = (rec: Rec, state: string): void => {
    rec.state = state;
    try { rec.e.setDynamicProperty(K.state, state); rec.e.setDynamicProperty(K.phase, rec.phase); } catch { /* entity gone */ }
    group(rec);
  };
  const toggle = (rec: Rec, player: any): void => {
    const s = rec.state;
    if (s === 'docked' || s === 'docking') {
      setProp(rec.e, P.phase, 1); enter(rec, 'undocking');
      sound(rec.e, 'tile.piston.out'); say(player, `${rec.label}: undocking`);
    } else if (s === 'undocking') {
      setProp(rec.e, P.phase, 0); enter(rec, 'docking');
      sound(rec.e, 'tile.piston.in'); say(player, `${rec.label}: docking`);
    } else if (s === 'undocked') {
      // The spin stops first; the module turns back and slides in once it has come to rest.
      setProp(rec.e, P.spin, 0); rec.timer = config.stopTicks; enter(rec, 'stopping');
      sound(rec.e, 'tile.piston.in'); say(player, `${rec.label}: docking`);
    } else if (s === 'stopping') {
      setProp(rec.e, P.spin, 1); enter(rec, 'undocked');
      sound(rec.e, 'tile.piston.out'); say(player, `${rec.label}: undocking`);
    }
  };
  /** Take up a mechanism: its placement's turn and size, and its state (fresh: undock now; reloaded: where it was going). */
  const adopt = (e: any): Rec | undefined => {
    const i = itemOf(e);
    if (i === undefined) return undefined;
    let r: any, f: any, stored: any;
    try { r = e.getDynamicProperty(K.rotation); f = e.getDynamicProperty(K.scale); stored = e.getDynamicProperty(K.state); } catch { return undefined; }
    const turn = [0, 90, 180, 270].includes(r) ? r : 0;
    const factor = typeof f === 'number' && f > 0 ? f : 1;
    const pct = SIZES.includes(Math.round(factor * 100)) ? Math.round(factor * 100) : 100;
    const rec: Rec = { e, label: config.items[i]!.label, state: 'docked', phase: 0, timer: 0, r: turn, pct };
    setProp(e, P.turn, turn); setProp(e, P.size, factor);
    if (stored === undefined) {
      setProp(e, P.spin, 0); setProp(e, P.phase, 1); enter(rec, 'undocking');
    } else if (stored === 'undocked' || stored === 'undocking') {
      rec.phase = 1; setProp(e, P.phase, 1); setProp(e, P.spin, 1); enter(rec, 'undocked');
    } else {
      setProp(e, P.phase, 0); setProp(e, P.spin, 0); enter(rec, 'docked');
    }
    live.set(e.id, rec);
    return rec;
  };
  const use = (player: any, target: any): void => {
    if (!target || !target.typeId || itemOf(target) === undefined) return;
    const now = system.currentTick;
    if (now - (lastUse.get(target.id) ?? -100) < DEBOUNCE) return;
    lastUse.set(target.id, now);
    const rec = live.get(target.id) ?? adopt(target);
    if (rec) toggle(rec, player);
  };
  world.afterEvents.playerInteractWithEntity.subscribe((ev: any) => use(ev.player, ev.target));
  world.afterEvents.entityHitEntity.subscribe((ev: any) => { if (ev.damagingEntity && ev.damagingEntity.typeId === 'minecraft:player') use(ev.damagingEntity, ev.hitEntity); });
  // Every tick: the server's copy of the client's ease, and the stop timer.
  system.runInterval(() => {
    for (const [id, rec] of live) {
      if (!valid(rec.e)) { live.delete(id); continue; }
      if (rec.state === 'undocking') {
        rec.phase = Math.min(1, rec.phase + step);
        if (rec.phase >= 1 - 1e-9) { rec.phase = 1; setProp(rec.e, P.spin, 1); enter(rec, 'undocked'); }
      } else if (rec.state === 'docking') {
        rec.phase = Math.max(0, rec.phase - step);
        if (rec.phase <= 1e-9) { rec.phase = 0; enter(rec, 'docked'); }
      } else if (rec.state === 'stopping') {
        rec.timer--;
        if (rec.timer <= 0) { setProp(rec.e, P.phase, 0); enter(rec, 'docking'); }
      }
    }
  }, 1);
  // Sync: take up newly placed and reloaded mechanisms.
  system.runInterval(() => {
    for (const id of ['overworld', 'nether', 'the_end']) {
      let list: any[] = [];
      try { list = world.getDimension(id).getEntities({ families: [config.family] }); } catch { continue; }
      for (const e of list) {
        if (live.has(e.id)) continue;
        let placed: any; try { placed = e.getDynamicProperty(K.anchor); } catch { continue; }
        if (!placed) continue; // the placement writes its record right after the spawn
        adopt(e);
      }
    }
  }, 10);
  console.warn(`CRAFTMATIC_MECHANISMS_READY ${config.label} ${config.items.length}`);
}

/** The behaviour pack's `scripts/mechanisms.js`. */
export function mechanismsScript(config: MechanismRuntimeConfig): string {
  return `import { world, system } from '@minecraft/server';\nconst CONFIG = ${JSON.stringify(config)};\n(${mechanismsRuntime.toString()})(CONFIG);\n`;
}
