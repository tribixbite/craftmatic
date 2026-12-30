/**
 * Direct LDraw → Bedrock entity geometry compiler.
 *
 * Every placed part is instanced from a cached per-part cuboid PROTOTYPE
 * (`ldraw-part-prototype.ts`, compiled from the part's real `.dat` mesh) at
 * MINIFIG scale: a standing minifig (96 LDU, feet to head top) is as tall as
 * the 1.8-block player, so 1 block = 53.33 LDU and 1 stud = 6 units. Slopes, wheels, wedges and
 * canopies keep their shape; a plain brick is exactly one cuboid; studs are
 * added only where the model leaves them visible. Colours are the LDraw RGB
 * (`ldraw-entity-materials.ts`), and a piece is translucent because its
 * MATERIAL is, never because of its part id.
 *
 * Frame (see TASKS-BEDROCK-ADDON.md §2.2). Bedrock's entity frame is
 * left-handed: Blockbench's codec mirrors X and negates the X/Y rotation
 * angles when it writes a `.geo.json`. So the compiler works in a right-handed
 * RENDER frame R (Y up, nose → −Z, model's right → +X) reached from LDraw by
 * a proper rotation `A` (det +1), and only the final JSON step mirrors X:
 *
 *   world = A·(R_brick·p + t) = (A R_brick Aᵀ)·(A p) + A t
 *
 * A prototype cuboid (part-local, axis-aligned) is mapped by `A` (still
 * axis-aligned). When `M = A R Aᵀ` is a signed permutation the box is
 * transformed directly into the `body` bone; otherwise the brick gets its own
 * bone with `pivot = A t` and a ZYX Euler of `M`, written as `(−a, −b, c)`.
 *
 * Kept from the previous compiler: display-stand filtering, wheel-yaw
 * alignment, cockpit/seat detection, collision-box derivation and ≤ N cubes
 * per mesh. The mesh contract is now `meshes`: one geometry per LDraw colour,
 * because a cube carries BOX UV into a flat swatch (see step 8 and
 * `ldraw-entity-atlas.ts`) and so cannot address a second colour.
 */

import type { ParsedBrick } from './ldraw-parser.js';
import type { PlayableKind, VehicleFacing } from './playable-components.js';

/** What the compiler is building: a rideable vehicle, a minifig (NPC), or a static prop (a second object beside the vehicle). */
export type EntityKind = PlayableKind | 'figure' | 'prop';
import { getPartDims } from './ldraw-part-dims.js';
import { createPartGeometryProvider, type LdrawPartMesh, type LdrawStud, type PartGeometryProvider, type Vec3 } from './ldraw-part-geometry.js';
import {
  clampFigureQuality, createPrototypeCache, planPartGrains, resolveEntityQuality,
  type CompiledPartPrototype, type GrainPlan, type GrainPlanPart, type GrainPlanSummary, type LegoEntityQuality, type LegoEntityQualityName, type PartCuboid, type PartSkin,
  type PartDecomposition, type PrototypeCache,
} from './ldraw-part-prototype.js';
import { resolveLdrawEntityMaterial, type LdrawEntityMaterial } from './ldraw-entity-materials.js';
import { SWATCH_SIZE, vibrantAlbedo } from './ldraw-entity-atlas.js';
import { encodePngRgba } from './lego-resource-pack.js';
import { defaultDollFace, faceArtImage, isDollHead, orientFace, packFaceAtlas, rasterizeHeadFace, type BedrockFaceName, type FaceImage } from './head-face.js';
import { inferVehicleNose, type FacingDecision, type NoseDirection } from './vehicle-facing.js';
import { mouldFamilyId, assembleMinifig, classifyFigurePart, classifyMiniDollPart, seatedFigure, classifyMinifigPart, figureAnchor, figureSystemOfTorso, MINIDOLL_CANON, normaliseFigureDescription, type EntityRig, type FigureSystem, type MinifigSlot, type RigBone } from './minifig-rig.js';

const PACK_NAMESPACE = 'craftmatic';

// The scale lives in lego-scale.ts (shared with the block-export planner); re-exported for the tests and the CLI probes.
export { BEDROCK_UNITS_PER_LDU, LDU_PER_BLOCK, LDU_PER_MINIFIG, PLAYER_HEIGHT_BLOCKS, SEATED_EYE_HEIGHT_BLOCKS } from './lego-scale.js';
import { BEDROCK_UNITS_PER_LDU, SEATED_EYE_HEIGHT_BLOCKS } from './lego-scale.js';
import { visibleBoundsFor } from './bedrock-placement-pack.js';
import { partStem } from './part-id.js';
import { assertOfficialLibrary, getPartSourceLedger } from './ldraw-geometry.js';
import type { PartSourceEntry } from './part-source.js';
import { isAxisAligned, parallelepipedFromCorners } from './oriented-box.js';
import { planSeat, replanOnShipped, RIDER_EYE_ABOVE_SEAT, seesOut, type BoxBlocks, type SeatPlan } from './cockpit-seat.js';
import { isShipWheel, isSteeringWheel } from './steering-parts.js';
export { isShipWheel, isSteeringWheel } from './steering-parts.js';
import { hingeChain } from './hinge-rig.js';
import { planCreatureGait, type AssembledCreature, type CreatureGait, type CreatureLeg } from './creature-rig.js';
import { isVehiclePartBone, vehiclePartBones } from './vehicle-parts.js';
import { boneTransforms, coplanarSeparationOffset, cubeCorners, drawnCubeBox, IDENTITY as AFFINE_IDENTITY, separateCoplanarFaces, type CoplanarSeparation, type GeoEntryLike } from './bedrock-geometry-faces.js';

/**
 * Canopy / windscreen moulds — used for COCKPIT DETECTION only. Whether a
 * piece renders translucent is decided by its material's alpha.
 */
const CANOPY_PARTS = new Set([
  '35654', '65633', '4594', '2483', '2437', '3823', '4872', '57783',
  '62360', '84954', '92579', '98834', '4474', '2447', '50747', '62576',
  '23447', '30372', '58181', '48288', '60581', '60803', '59349', '87544',
  '3065', '3066', '3067',
]);

/** Seats the driver sits ON (steering wheels are ranked separately: the driver sits behind them). */
const SEAT_PARTS = new Set(['4079', '4079b', '33176', '58888', '14520']);
/** Minifig torsos: the anchor of a figure (a figure is torso + head + legs, everything else is dressing). */
const TORSO_PARTS = /^(973|3814|76382)(?![0-9])/;
/** Every part a minifig is built from, by id family - used when a description is unavailable. */
const FIGURE_PART_IDS = /^(973|3814|76382|3626|970|3815|3816|3817|41879|16968|3901|3625|3624|3833|2446|30370|3838|3846|4485|3962|3818|3819|983|3820|4498|2447|3878|30367|3899|6120|3900|30162|4522|3837|3836|4006|30173|30374|18041|2530|3849|3959|30375|30369|6246|6247|4349|4350|4351|4352|3835|3847|4497|59363|85975|93553|60752|62810|61190)(?![0-9])/;

/** `30372p79` → `30372`, `3626bp03` → `3626b`, `973ps1` → `973`: the mould behind a print. Composite (`c01`) and shape (`a`/`b`) suffixes are distinct moulds and stay. */
export function baseMould(part: string): string {
  return figureId(part).replace(/p[0-9a-z]+$/, '');
}

/** A Studio custom part id without its `bl_` prefix and `_torso`-style suffix (`bl_973pb5574c01_torso` → `973pb5574c01`). */
function figureId(part: string): string {
  return cleanPartId(part).replace(/^bl_/, '').replace(/_(torso|head|legs|hips|arm|hand)$/, '');
}

/** LDraw's own description says what a part is; `''` when the mesh is unresolved. */

/** A minifig body/clothing/accessory part, by the library description first and the id family second. */
export function isFigurePart(part: string, description: string): boolean {
  // BrickLink's `Minifigure, …` (a Studio-private part) folds onto LDraw's `Minifig …`.
  const d = normaliseFigureDescription(description);
  if (/^Minifig\b/i.test(d)) return !/^Minifig (Seat|Chair|Steering|Stand|Display|Bench)\b/i.test(d);
  if (/^(Figure|Friends|Duplo Figure|Technic Figure)\b/i.test(d)) return true;
  // A one-piece skirt or robe that replaces hips and legs (`36036 Lower Body, Skirt`): not one, it was dropped as
  // loose debris from 11377 and 10354 before the rig saw it (PROC-20).
  if (/^Lower Body\b/i.test(d)) return true;
  // Big-fig moulds: Studio's `Torso Large, …` / `Arm Large with Pin, …` and LDraw's `Bigfig …`.
  if (/^(Torso Large|Arm Large|Bigfig)\b/i.test(d)) return true;
  // BrickLink's mini-doll copies (`Mini Doll, Hair …`, `MINI WIG NO. 3`): the
  // doll vocabulary names them, the prefixes above do not. Ungrouped, 42639's
  // two wigs were left in the shell 4.4 LDU off their dolls' heads, past the
  // 4 LDU "worn on the head" catch, and both dolls walked bald (2026-09-26).
  if (classifyMiniDollPart(part, description) !== null) return true;
  // `mouldFamilyId` follows LDraw's `~Moved to <id>` retirement stubs, whose
  // description names no part at all. Without it `981`/`982` (the arms the
  // `.io`-derived museum places) match nothing and every figure loses both arms.
  return FIGURE_PART_IDS.test(mouldFamilyId(part, description)) || /_(torso|head|legs|hips)$/.test(cleanPartId(part));
}
/**
 * The anchor of a figure group: a minifig torso, a mini-doll torso or a
 * big-fig body (`figureSystemOfTorso`, minifig-rig.ts). The id families
 * cover a custom torso the library cannot describe.
 */
export const isTorso = (part: string, description: string): boolean =>
  figureSystemOfTorso(part, description) !== null || TORSO_PARTS.test(figureId(part)) || /_torso$/.test(cleanPartId(part));
export const isSeat = (part: string, description: string): boolean => SEAT_PARTS.has(baseMould(part)) || /^(Minifig )?(Seat|Chair|Bench)\b/i.test(description.replace(/^[~=_]+\s*/, ''));
/** A steering wheel or a ship's wheel: what a vehicle is steered by (steering-parts.ts). */
const isSteering = (part: string, description: string): boolean => isSteeringWheel(part, description) || isShipWheel(part, description);
/**
 * Translucent parts that are never a vehicle's glass, by description: engine
 * pistons, lamps and lenses, gems, flames, energy effects, balloons, plants.
 * The "largest translucent part" cockpit rule reads glass by size alone.
 */
export const NOT_GLASS = /\b(Engine|Cylinder|Piston|Light|Lamp|Lens|Jewel|Gem|Crystal|Flame|Fire|Lightsaber|Energy|Effect|Balloon|Bubble|Plant|Flower|Leaf|Leaves|Antenna|Minifig|Bottle|Cup|Ice|Dish|Cone|Bar)\b/i;
export const isCanopyMould = (part: string, description: string): boolean => CANOPY_PARTS.has(baseMould(part)) || /^(Windscreen|Canopy|Cockpit|Windshield)\b/i.test(description.replace(/^[~=_]+\s*/, ''));

/** Technic pins and axles buried inside the model: geometry weight without silhouette. */
const TECHNIC_INTERNAL = new Set([
  '2780', '3673', '3749', '6558', '32054', '4274', '43093', '3705', '3706', '3707', '3708', '6587',
  '61332', '65304', // Type-2 friction pins (76240: 106 + 24 placements, one buried cuboid each)
]);

/**
 * A connected group this big is a SUB-BUILD, not debris: a model displayed as
 * separate structures is normal, and only small pieces are candidates for
 * "floating". Whichever is larger, so a big model does not call a 200-part
 * outbuilding debris and a small one does not call half of itself a sub-build.
 */
const SUB_BUILD_MIN_PARTS = 200, SUB_BUILD_MIN_SHARE = 0.05;
/** Clear air around a fragment before a player would call it floating (one stud). */
const FLOATER_CLEARANCE_LDU = 20;

/**
 * What the placements actually break into: how many pieces, how many of those
 * are big enough to be sub-builds, and how much genuinely floats clear.
 *
 * Used by BOTH preparation paths — a building shell goes through
 * `prepareWholeModel`, which is the case this matters for.
 */
export function analyseOrphans(boxes: ReadonlyArray<{ min: Vec3; max: Vec3 }>, parts: readonly string[] = []): OrphanCensus {
  const groups = connectedClusters(boxes as Array<{ min: Vec3; max: Vec3 }>);
  const orphanGroups = groups.slice(1);
  const subBuildMin = Math.max(SUB_BUILD_MIN_PARTS, boxes.length * SUB_BUILD_MIN_SHARE);
  const subBuilds = groups.filter(group => group.length >= subBuildMin);
  const fragments = groups.filter(group => group.length < subBuildMin);
  /** Distance from a fragment to the nearest part of any sub-build, in LDU. */
  const clearanceOf = (group: readonly number[]): number => {
    let best = Infinity;
    for (const index of group) {
      const a = boxes[index]!;
      for (const build of subBuilds) for (const j of build) {
        const b = boxes[j]!;
        let squared = 0;
        for (let axis = 0; axis < 3; axis++) {
          const gap = Math.max(0, Math.max(b.min[axis]! - a.max[axis]!, a.min[axis]! - b.max[axis]!));
          squared += gap * gap;
        }
        if (squared === 0) return 0;
        if (squared < best) best = squared;
      }
    }
    return best === Infinity ? Infinity : Math.sqrt(best);
  };
  let floatingParts = 0, floatingGroups = 0, worstClearanceLdu = 0;
  const floaters: OrphanCensus['floaters'] = [];
  if (subBuilds.length) {
    for (const group of fragments) {
      const clearance = clearanceOf(group);
      if (clearance <= FLOATER_CLEARANCE_LDU) continue;
      floatingParts += group.length;
      floatingGroups++;
      if (Number.isFinite(clearance) && clearance > worstClearanceLdu) worstClearanceLdu = clearance;
      // Named, so the source can be repaired: a count alone left 76417's loose cubes unidentifiable (round 2026-10-28d).
      const centreLdu = [0, 1, 2].map(axis => group.reduce((s, i) => s + (boxes[i]!.min[axis]! + boxes[i]!.max[axis]!) / 2, 0) / group.length) as Vec3;
      floaters.push({ parts: group.map(i => parts[i] ?? '?'), centreLdu, clearanceLdu: clearance });
    }
  }
  floaters.sort((a, b) => b.clearanceLdu - a.clearanceLdu);
  return {
    clusters: orphanGroups.length, placements: orphanGroups.reduce((a, g) => a + g.length, 0),
    subBuilds: subBuilds.length, floatingParts, floatingGroups, worstClearanceLdu,
    floaters: floaters.slice(0, MAX_NAMED_FLOATERS),
  };
}

/** One floating piece for a warning: its parts (repeats counted), clearance in studs and centre in LDU. */
function describeFloater(f: OrphanCensus['floaters'][number]): string {
  const counts = new Map<string, number>();
  for (const p of f.parts) counts.set(p, (counts.get(p) ?? 0) + 1);
  const parts = [...counts].map(([p, n]) => (n > 1 ? `${n}x ${p}` : p)).join(' + ');
  return `${parts} ${(f.clearanceLdu / 20).toFixed(1)} studs clear at LDU ${f.centreLdu.map(v => Math.round(v)).join(',')}`;
}

/** How many floating pieces a census names (the worst first); the counts cover all of them. */
const MAX_NAMED_FLOATERS = 24;

/**
 * Connected pieces of a compiled entity that do not touch its main body -
 * exactly what a player reports as a "floating piece". Anything left here
 * after the stranding repair is loose in the SOURCE, so it is reported, not
 * hidden: 31141 ships 22 such placements in 9 pieces, 76435 ships 60 in 43.
 */
export interface OrphanCensus {
  clusters: number; placements: number;
  /** Groups big enough to be a sub-build rather than debris. */
  subBuilds: number;
  /** Parts in small groups with more than a stud of clear air around them. */
  floatingParts: number; floatingGroups: number;
  /** The furthest such group's clearance, in LDU. */
  worstClearanceLdu: number;
  /** The floating pieces, worst clearance first (at most `MAX_NAMED_FLOATERS`): part ids, centre and clearance in the source's LDU frame. */
  floaters: Array<{ parts: string[]; centreLdu: Vec3; clearanceLdu: number }>;
}

const WHEEL_PARTS = new Set(['56908', '44771', '44772', '87697', '92912', '15413', '41897', '23798', '23799']);

const IDENTITY: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function cleanPartId(part: string): string {
  return partStem(part);
}

// ─── Small linear algebra (row-major 3×3) ─────────────────────────────────────

type Mat3 = readonly number[];

function mul(a: Mat3, b: Mat3): number[] {
  const o = new Array<number>(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!;
  return o;
}
const transpose = (m: Mat3): number[] => [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!];
const apply = (m: Mat3, v: Vec3): Vec3 => [
  m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2],
  m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2],
  m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2],
];

/**
 * The exact signed permutation a NEAR-axis-aligned matrix means (entries snapped
 * to −1/0/1), or null when any entry is farther than `eps` from those values.
 * Converted sources carry float noise (`0.9983`, `-0.0189`) that would otherwise
 * cost a bone per brick for a rotation nobody can see.
 */
export function snapSignedPermutation(m: Mat3, eps = 0.01): number[] | null {
  const out = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const usedCols = new Set<number>();
  for (let r = 0; r < 3; r++) {
    let best = -1, bestAbs = 0;
    for (let c = 0; c < 3; c++) { const v = Math.abs(m[r * 3 + c]!); if (v > bestAbs) { bestAbs = v; best = c; } }
    if (best < 0 || Math.abs(bestAbs - 1) > eps || usedCols.has(best)) return null;
    for (let c = 0; c < 3; c++) if (c !== best && Math.abs(m[r * 3 + c]!) > eps) return null;
    usedCols.add(best);
    out[r * 3 + best] = m[r * 3 + best]! > 0 ? 1 : -1;
  }
  return out;
}

/** The signed permutation NEAREST a rotation (largest entry per row), for rotations up to 45° off-axis. */
function nearestSignedPermutation(m: Mat3): number[] | null {
  const out = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const usedCols = new Set<number>();
  for (let r = 0; r < 3; r++) {
    let best = -1, bestAbs = 0;
    for (let c = 0; c < 3; c++) { const v = Math.abs(m[r * 3 + c]!); if (v > bestAbs) { bestAbs = v; best = c; } }
    if (best < 0 || usedCols.has(best)) return null;
    usedCols.add(best);
    out[r * 3 + best] = m[r * 3 + best]! > 0 ? 1 : -1;
  }
  return out;
}

export interface LevelResult {
  bricks: ParsedBrick[];
  /** Rotation applied to every placement (row-major, LDraw frame), or null when the model was left as it was. */
  rotation: number[] | null;
  /** LDraw point the rotation was applied about. */
  centre: Vec3;
  /** Placements that were axis-aligned (within `snapSignedPermutation`'s tolerance) before / after. */
  alignedBefore: number;
  alignedAfter: number;
  /** Angle of the removed pose, degrees. */
  angleDeg: number;
}

/**
 * Level a POSED model. Mecabricks-lineage sources ship the whole model turned
 * to a display pose (76240 Tumbler: a 19° yaw plus a 3° pitch on 92% of its
 * placements), so no brick is axis-aligned, every brick costs a bone, and the
 * long-axis / nose logic reads a diagonal footprint. The dominant placement
 * rotation `Rc` is found by histogram; `G = Rc·Pᵀ` (P the signed permutation
 * nearest `Rc`) is that pose with the "which of the 24 axis frames" ambiguity
 * removed, so undoing it can never turn the model on its side; `Gᵀ` is then
 * applied to every placement about the model's centre. Applied only when it
 * at least doubles the axis-aligned placements (and reaches a fifth of them).
 */
export function levelModel(bricks: ParsedBrick[]): LevelResult {
  const n = bricks.length;
  const centre: Vec3 = n
    ? [bricks.reduce((a, b) => a + b.x, 0) / n, bricks.reduce((a, b) => a + b.y, 0) / n, bricks.reduce((a, b) => a + b.z, 0) / n]
    : [0, 0, 0];
  const alignedCount = (rot: Mat3 | null): number =>
    bricks.filter(b => snapSignedPermutation(rot ? mul(rot, b.rot ?? IDENTITY) : (b.rot ?? IDENTITY), 0.02) !== null).length;
  const alignedBefore = alignedCount(null);
  const keep = (): LevelResult => ({ bricks, rotation: null, centre, alignedBefore, alignedAfter: alignedBefore, angleDeg: 0 });
  if (n < 8 || alignedBefore >= n * 0.5) return keep();

  // Histogram of placement rotations (2-decimal key; the FIRST exact matrix
  // seen represents its bin, so the removed pose is not a rounded one).
  const hist = new Map<string, { R: number[]; count: number }>();
  for (const b of bricks) {
    const exact = [...(b.rot ?? IDENTITY)];
    const key = exact.map(v => Math.round(v * 100) / 100).join(',');
    const e = hist.get(key);
    if (e) e.count++; else hist.set(key, { R: exact, count: 1 });
  }
  const candidates = [...hist.values()].sort((a, b) => b.count - a.count).slice(0, 6);
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  let best: { Gt: number[]; aligned: number } | null = null;
  for (const { R: Rc } of candidates) {
    const P = nearestSignedPermutation(Rc);
    if (!P) continue;
    // Source matrices are not always exactly orthogonal: re-orthonormalise the rows (Gram–Schmidt) first.
    const r0 = norm([Rc[0]!, Rc[1]!, Rc[2]!]);
    const row1: Vec3 = [Rc[3]!, Rc[4]!, Rc[5]!];
    const d1 = dot(row1, r0);
    const r1 = norm([row1[0] - d1 * r0[0], row1[1] - d1 * r0[1], row1[2] - d1 * r0[2]]);
    const r2: Vec3 = [r0[1] * r1[2] - r0[2] * r1[1], r0[2] * r1[0] - r0[0] * r1[2], r0[0] * r1[1] - r0[1] * r1[0]];
    const Ro = [...r0, ...r1, ...r2];
    const G = mul(Ro, transpose(P));
    const Gt = transpose(G);
    const aligned = alignedCount(Gt);
    if (!best || aligned > best.aligned) best = { Gt, aligned };
  }
  // A clear improvement is enough: a curved spaceship keeps most of its parts at
  // real angles even when level (76286: 124 → 578 aligned of 2,077).
  if (!best || best.aligned < Math.max(alignedBefore * 2, n * 0.2)) return keep();
  const { Gt } = best;
  const leveled = bricks.map(b => {
    const rel: Vec3 = [b.x - centre[0], b.y - centre[1], b.z - centre[2]];
    const p = apply(Gt, rel);
    return { ...b, x: p[0] + centre[0], y: p[1] + centre[1], z: p[2] + centre[2], rot: mul(Gt, b.rot ?? IDENTITY) };
  });
  const trace = Gt[0]! + Gt[4]! + Gt[8]!;
  const angleDeg = Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180 / Math.PI;
  return { bricks: leveled, rotation: Gt, centre, alignedBefore, alignedAfter: best.aligned, angleDeg };
}

/**
 * ZYX Euler angles (degrees) with `M = Rz(c)·Ry(b)·Rx(a)` — three.js order
 * 'ZYX', which Blockbench uses for Bedrock bones. Exported for the tests.
 */
export function eulerZYX(m: Mat3): [number, number, number] {
  const m20 = Math.max(-1, Math.min(1, m[6]!));
  const b = Math.asin(-m20);
  let a: number, c: number;
  if (Math.abs(m20) < 0.99999) {
    a = Math.atan2(m[7]!, m[8]!);
    c = Math.atan2(m[3]!, m[0]!);
  } else {
    // Gimbal lock: fold the yaw into the roll.
    c = 0;
    a = m20 < 0 ? Math.atan2(m[1]!, m[4]!) : Math.atan2(-m[1]!, m[4]!);
  }
  const deg = (r: number): number => Math.round(r * 180 / Math.PI * 100) / 100;
  return [deg(a), deg(b), deg(c)];
}

/** Rotation from LDraw (Y down) into the render frame for a given nose direction. */
export function ldrawToRenderRotation(nose: '+x' | '-x' | '+z' | '-z'): number[] {
  switch (nose) {
    case '+z': return [1, 0, 0, 0, -1, 0, 0, 0, -1];
    case '-z': return [-1, 0, 0, 0, -1, 0, 0, 0, 1];
    case '+x': return [0, 0, -1, 0, -1, 0, -1, 0, 0];
    case '-x': return [0, 0, 1, 0, -1, 0, 1, 0, 0];
  }
}

// ─── Public types ─────────────────────────────────────────────────────────────

export interface LegoGeometryDiagnostics {
  /** Figures only: what the figure rig rebuilt (minifig-rig.ts), on which skeleton, and whether the frame moved off the torso. */
  minifig?: { parts: number; synthesized: string[]; dropped: string[]; system?: FigureSystem; reanchoredLdu?: Vec3 };
  /**
   * Figures only, and only when the pack asked for a finer grain than the
   * figure was given: every figure is clamped to `balanced` detail
   * (`clampFigureQuality`) - 8-13x fewer cuboids, at the cost of 0.05-0.09 of
   * six-view silhouette IoU on the head and hands.
   */
  figureQualityClamped?: { requestedMicrocellLdu: number; microcellLdu: number };
  sourcePartCount: number;
  uniquePartCount: number;
  resolvedPartCount: number;
  unresolvedParts: string[];
  prototypeCacheHits: number;
  cubeCount: number;
  opaqueCubeCount: number;
  translucentCubeCount: number;
  studCubeCount: number;
  /** Rotated cuboids drawing flat sloped faces over their steps (FID-10, `PartSkin`), over the cuboid budget. */
  skinCubeCount: number;
  /**
   * Square-peg studs (`studFacets` 1) that lost the atlas's stud-top disc: box
   * UV maps all six faces from one origin, so a cube can only carry the one
   * flat colour its geometry is textured with. 0 at `studFacets` >= 2, where
   * the fanned facets always shared one plain tile anyway.
   */
  studTopTilesDropped: number;
  /** Exposed studs that were NOT emitted because `maxStudCubes` was exceeded. */
  studsOmitted: number;
  rotatedBoneCount: number;
  meshCount: number;
  aabbFallbackParts: Array<{ part: string; count: number; reason: string }>;
  printFallbackParts: string[];
  /** Parts skipped as buried Technic internals. */
  skippedInternalCount: number;
  /**
   * Unique parts compiled coarser than the requested microcell to meet
   * `maxModelCubes` (until 2026-09-21 this counted whole-model doublings; the
   * budget is now spent per part - see `grainPlan`).
   */
  modelCoarsened: number;
  /** Placements × prototype cuboids at the requested microcell, before the cull and the merge. */
  cubesAtRequestedDetail: number;
  /**
   * How the cuboid budget was spent across the model's parts
   * (`planPartGrains`): the grain every part started at, how many parts and
   * placements ended at each cell, and the area-weighted six-view silhouette
   * fidelity before and after.
   */
  grainPlan: GrainPlanSummary;
  quality: LegoEntityQuality;
  pbr: boolean;
  /** Library names served by the alias ladder (a sibling mould / unprinted base stood in). */
  substitutedParts: Array<{ part: string; alias: string }>;
  /** Where every resolved `.dat` of this entity (and its sub-files) came from, with licence and author (BIZ-07). */
  partSources: PartSourceEntry[];
  /** Cuboids per exposed stud (1 = square; 3-4 = a rotated fan that reads round; 0 = omitted). */
  studFacets: number;
  /** Where the driver's EYES are (model units) and which evidence chose it (findCockpit, best first). */
  cockpit: { source: CockpitSource; units: [number, number, number]; detail: string };
  /** Vehicles only: whether a seated player fits the driver's seat, per wand size (cockpit-seat.ts). */
  seatPlan?: SeatPlan;
  /** Parts of the seated driver figure left out of the geometry because the player sits there. */
  driverFigureRemoved: number;
  /** Separate objects found beside the vehicle and classified (figures and secondary vehicles are offered as their own entities). */
  extras: Array<{ role: ExtraRole; placements: number; reason: string }>;
  /** The display pose removed from a posed source (null when the model was already level). */
  leveled: { angleDeg: number; alignedBefore: number; alignedAfter: number } | null;
  /** Placements left out because they form separate objects beside the vehicle (a standing driver, a display). */
  detached: { placements: number; groups: number };
  /**
   * Placements left out by the display-stand rule BEFORE the cluster test: a car
   * keeps only what sits inside its wheel envelope and above its wheel line; a
   * plane drops a small cluster far below its canopy. Was silent until
   * 2026-09-15, when 76240's base plate and minifigs turned out to be 20 % of
   * the silhouette the gate was measuring against.
   */
  displayDropped: { placements: number; rule: 'wheel-envelope' | 'stand-below-canopy' | null };
  /**
   * Placements the display-stand drop would have stranded and that were put
   * back so nothing hangs in mid-air (see the repair in
   * `prepareEntityPlacements`).
   */
  strandedRepaired: number;
  /**
   * Placements the stand drop CONTINUED into: parts touching the dropped stand
   * that hang below the hull's lower envelope (the Milano's two Technic-beam
   * mast stubs). Without this the stub is the model's lowest cuboid, the
   * render frame grounds the model on it, and the hull hovers a mast above
   * the ground on a thin stalk (Pixel, world 919, 2026-09-19).
   */
  standContinued: number;
  /**
   * Connected pieces of the compiled entity that do not touch its main body -
   * exactly what a player reports as a "floating piece". Anything left here
   * after the stranding repair is loose in the SOURCE, so it is reported, not
   * hidden: 31141 ships 22 such placements in 9 pieces, 76435 ships 60 in 43.
   */
  orphans: OrphanCensus;
  /** Body cuboids removed because every face was buried behind opaque cuboids (never visible from any viewpoint). */
  hiddenCubesCulled: number;
  /**
   * Plain (unprinted) minifig / mini-doll heads given the default face
   * (`faceDecals`). A converted source carries no head print — the LXFML
   * decoration is dropped — so without this every face is blank skin.
   */
  defaultFaces: number;
  /**
   * Heads whose face is drawn as a TEXTURE on a decal cube (`head-face.ts`):
   * `printed` from a printed LDraw head's own artwork, `art` from face art the
   * caller seeded for a head no library prints. `atlas` is the entity's face
   * texture size in texels ([0, 0] when none).
   */
  faceTextures?: { printed: number; art: number; default: number; atlas: [number, number] };
  /**
   * Head cuboid fragments removed under a figure's headwear (`carveHeads`):
   * a head cell that shares space with its hair would otherwise show through
   * the hair's coplanar faces as skin-coloured stripes.
   */
  headCubesCarved: number;
  /**
   * Box-UV cubes declared under one unit on some axis and rewritten to size + 2
   * with inflate -1 so the device draws every face (`boxUvSafeCube`). Same drawn
   * boxes, same cube count.
   */
  boxUvInflated: number;
  /**
   * The occupancy grid that cull ran on: the cell it sampled at, the cell the
   * quality asked for, and whether the 40 M-cell budget forced a coarser cell
   * (`coarsened`) or, at the very coarsest allowed cell, no cull at all
   * (`skipped`). Never silent: before 2026-09-19 an over-budget grid returned
   * an empty set with nothing recorded, so the cull had never run on 71043.
   */
  hiddenCull: Omit<HiddenCullPlan, 'hidden'>;
  /** Body cuboids absorbed by a same-colour face-adjacent neighbour (`mergeAlignedCuboids`, lossless). */
  mergedCubes: number;
  /**
   * Different-colour faces that shared a plane (z-fight hatching on the
   * device) and how they were separated (`separateCoplanarFaces`,
   * bedrock-geometry-faces.ts): pairs and area found, faces pushed out, pairs
   * left. Absent on a geometry compiled before 2026-09-25.
   */
  coplanar?: CoplanarSeparation;
  /** The parts that cost the most cuboids in total (prototype cuboids × placements), heaviest first. */
  heaviestParts: Array<{ part: string; placements: number; cubesEach: number; microcellLdu: number; cubes: number }>;
  /** Which LDraw end became the nose, with every vote that decided it (`vehicle-facing.ts`). */
  facing: FacingDecision;
  /**
   * `vehicleRig` compiles only: wheel/tyre placements found, the road wheels
   * they formed (one spinning bone each, its rolling radius in blocks, front
   * or rear half), and the placements that were not a road wheel (flat, not
   * round, or turned along the travel axis) and stayed on the body.
   */
  wheels?: { placements: number; bones: Array<{ name: string; radiusBlocks: number; parts: number; end: 1 | -1 }>; rejected: number };
}

/**
 * How LDraw world coordinates became model units: `units = ((A·p) − origin) · scale`
 * in the right-handed render frame; the JSON additionally mirrors X. Lets an
 * offline harness put the source triangles and the emitted cuboids in one frame.
 */
export interface LdrawToBedrockTransform {
  /** Row-major 3×3 rotation LDraw → render frame (det +1). */
  A: number[];
  /** Render-frame LDU subtracted before scaling (floor at y = 0, centred in X/Z). */
  origin: [number, number, number];
  /** Model units per LDU. */
  scale: number;
  /** Pose removed first: `p_level = level.rotation·(p − centre) + centre`, applied before `A`. */
  level?: { rotation: number[]; centre: [number, number, number] };
}

/**
 * One emitted geometry. Cubes carry box UV into a texture that is a single flat
 * colour, so a geometry holds exactly one material - the pack textures it with
 * that colour's swatch (`legoMaterialSwatchName`) and draws it opaque or
 * alpha-blended by `translucent`.
 */
export interface CompiledMesh {
  id: string;
  material: LdrawEntityMaterial;
  /** Alpha < 1: drawn with `entity_alphablend`, after every opaque mesh. */
  translucent: boolean;
  /**
   * The entity's FACE geometry (`head-face.ts`): decal cubes with per-face UV
   * into this atlas, drawn alpha-TESTED so only the ink shows. `material` is
   * then nominal (no swatch is made for it).
   */
  faceAtlas?: {
    png: Uint8Array; width: number; height: number;
    /** The same atlas at Vibrant Visuals' albedo (`vibrantAlbedo`), the colour layer of its texture set. */
    vibrantPng?: Uint8Array;
  };
}

export interface CompiledLdrawGeometry {
  value: unknown;
  transform: LdrawToBedrockTransform;
  /** Distinct opaque colours in the model, in first-appearance order. */
  materials: LdrawEntityMaterial[];
  /** Distinct translucent colours in the model. */
  canopyMaterials: LdrawEntityMaterial[];
  /** The emitted geometries and the one colour each of them carries. */
  meshes: CompiledMesh[];
  /** `meshes.map(m => m.id)`, in draw order. */
  meshIds: string[];
  seatPosition: [number, number, number];
  /**
   * The top of the geometry over the driver's seat, blocks above the floor:
   * the roof a rider sits ON when the model is too small to sit in. The whole
   * model's height is not that roof - 10300's "present" model carries a
   * 600-LDU pole at its tail, and a rider seated at the model's top floated
   * three blocks over the car (Pixel, 2026-09-25).
   */
  roofAtSeatBlocks: number;
  /** Vehicles only: the driver's seat measured against a player-sized body (cockpit-seat.ts). */
  seatPlan?: SeatPlan;
  /** Up to three passenger seats from the model's free seat moulds (entity frame, blocks, before the JSON X mirror like `seatPosition`). */
  passengerSeats: Array<[number, number, number]>;
  /** The INPUT placements the driver's seat and each passenger seat were read from (the seat census, seat-census.ts). */
  seatEvidence: SeatEvidence;
  collisionBox: { width: number; height: number };
  /** Entity extent in blocks (render frame: width across, length nose-to-tail). */
  sizeBlocks: { width: number; height: number; length: number };
  /** Height of the largest part's bottom (a boat's hull) over the origin, blocks at scale 1; 0 when the hull is the lowest thing. */
  keelBlocks: number;
  /** The LDraw nose direction the geometry was compiled with (explicit or inferred). */
  facing: NoseDirection;
  /** Indices into the INPUT `bricks` of every placement that made it into the geometry (after the stand, internal, cluster and driver-figure drops). */
  keptSourceIndices: number[];
  /** Separate objects beside the vehicle (figures, a second vehicle, props), levelled with the model; see EntityExtra. */
  extras: EntityExtra[];
  /** Where the entity's origin (floor centre) sits in the LEVELLED LDraw frame: the point a scene maps to the actor position. */
  originLdu: Vec3;
  /** Blocks the entity's origin sits ABOVE the model's floor (`originAboveModel`); the actor spawns that much higher than `originLdu`. 0 normally. */
  originLiftBlocks: number;
  /** The level pose the extras share (their `bricks` are already levelled); null when the source was level. */
  levelPose: { rotation: number[]; centre: Vec3 } | null;
  /**
   * Whole-model compiles only: every body cuboid's LDraw AABB (source frame), what a collider grid is measured
   * from; a turned part's cuboid also carries its oriented box (`obb`), which the collider grid lays instead.
   */
  partBoxesLdu?: Array<{ min: Vec3; max: Vec3; obb?: OrientedBoxLdu }>;
  /** Figures only: the torso's exact horizontal facing in the SOURCE frame (x, z), and what the rig rebuilt. */
  figure?: { facingLdu: [number, number]; synthesized: string[]; dropped: string[]; system: FigureSystem };
  /**
   * Creature figures only (FIG-09, creature-rig.ts): the name, the body's facing in the SOURCE frame, the planted legs
   * and the gait the client animation walks, planned at this compile's scale.
   */
  creature?: { name: string; facingLdu: [number, number]; legs: CreatureLeg[]; gait: CreatureGait; heightLdu: number; footprintRadiusLdu: number; hipHeightLdu: number };
  /** `vehicleRig` compiles only: the spinning road wheels (possibly none; the rig's `body` root is there either way). */
  wheelBones?: VehicleWheelBone[];
  /** `vehicleParts` compiles only: how many placements of each part made it into the geometry (0: the part is gone). */
  vehiclePartPlacements?: number[];
  diagnostics: LegoGeometryDiagnostics;
  /** Human-readable degradations worth surfacing in the export status. */
  warnings: string[];
}

export interface CompileLdrawEntityOptions {
  scale?: number;
  /** A scene vehicle keeps the loose props its cluster carries (`prepareEntityPlacements`). */
  attachLooseProps?: boolean;
  facing?: VehicleFacing;
  /** A plane flown as a rotorcraft (a helicopter): its facing reads its tail boom and lamps as a helicopter's (`InferNoseOptions.rotorcraft`). */
  rotorcraft?: boolean;
  userSeatAnchor?: { x: number; y: number; z: number };
  /**
   * Placements that are SEATS though no seat mould names them (audit A-02): the furniture seats and beds
   * `discoverSceneActors` finds in a whole-model vehicle (a camper's beds, a ship's benches). Each becomes a
   * passenger seat exactly as a free seat mould does (`findCockpit`), so it rides with the vehicle.
   */
  extraSeatBricks?: ReadonlySet<ParsedBrick>;
  /** Defaults to a provider over the shared `.dat` cache (`ldraw-geometry.ts`). */
  partGeometry?: PartGeometryProvider;
  quality?: LegoEntityQualityName | Partial<LegoEntityQuality>;
  /**
   * How a part's coarse lattice is merged into cuboids. `best-of` tries five
   * more axis orders and a largest-box-first pass and keeps the smallest;
   * every candidate tiles the SAME cells, so the geometry is identical and
   * only the count changes.
   *
   * Left unset it follows the MICROCELL, because the per-part saving and the
   * per-pack saving are different numbers and only the second one reaches the
   * device. `mergeAlignedCuboids` absorbs same-colour face-adjacent boxes
   * across part boundaries afterwards, and at a coarse grain it has already
   * taken most of what `best-of` would have won — measured with
   * `scripts/decomposition-pack-ab.ts` over the three golden models:
   *
   *   balanced (4 LDU):  10,828 -> 10,746 cuboids, **-0.8 %**, and 10300 gets
   *                      WORSE (+2.0 %) — a per-part win can hand the merge a
   *                      worse arrangement.
   *   high (2 LDU):      18,128 -> 17,150, **-5.4 %**, all three sets better
   *                      (-5.3 / -6.4 / -4.3 %), and 7140 loses a mesh.
   *
   * So: `best-of` at 2 LDU and finer, `greedy` at 4 LDU, and an explicit value
   * overrides both.
   */
  decomposition?: PartDecomposition;
  /**
   * Parts kept at or finer than `ldu` over the budget (`planPartGrains`
   * `pinned`): every other part plans as without it. A coaster's curved track
   * is the case (FID-02): left to the budget, 10303's track ships at 4 LDU.
   */
  pinGrain?: { ldu: number; parts: (partId: string) => boolean };
  /**
   * A prototype cache shared with other compiles (`createPrototypeCache`). A prototype depends only on its mesh,
   * grain, cuboid cap, hollowness, decomposition and surface mode (all in its key), so sharing changes no output; it
   * spares a re-compile of the same moulds about half its time (10261's shell: ~30 of ~60 s are prototypes, 2026-12-21
   * profile). Default: a fresh cache per compile. `diagnostics.prototypeCacheHits` counts this compile's hits only.
   */
  prototypeCache?: PrototypeCache;
  /**
   * Use THIS grain plan instead of planning one (SIM-06 lift, D18): the plan an earlier compile of the same model
   * reported through `onGrainPlan`. Lifting a piece group then leaves every other part at the grain it shipped with
   * (a fresh plan re-spends the freed budget: 10261's coarsened moulds went 162 -> 69 after lifting a coaster end),
   * and the planner's draft and stud-reserve passes are skipped. A part key the plan does not name compiles at the
   * requested grain. Fed back to the compile that produced it, the output is identical to that compile's.
   */
  grainPlan?: GrainPlan;
  /** Receives the grain plan this compile used (planned, or the `grainPlan` given). */
  onGrainPlan?: (plan: GrainPlan) => void;
  /** Recorded in diagnostics; the atlas is generated by the caller. */
  pbr?: boolean;
  /**
   * An explicit LDraw → render matrix (row-major 3×3, orthogonal; a mirror is
   * allowed) in place of the inferred nose. A building shell uses the point
   * reflection −I so its geometry lands on the block grid's own (mirrored)
   * frame at yaw 0; a figure uses the nose-−Z rotation of its own torso frame.
   */
  frame?: number[];
  /**
   * Compile EVERY placement as given: no levelling, no clustering, no stand
   * rules, no cockpit search. A building shell is one object however many
   * loose pieces it has; a rigged figure is already canonical.
   */
  wholeModel?: boolean;
  /**
   * A bone tree with pivots at the joints and the bone each placement belongs
   * to (minifig-rig.ts). Aligned parts are authored in their bone; a rotated
   * part gets its own child bone under it, so an animation that turns the
   * bone moves everything on it.
   */
  rig?: EntityRig;
  /**
   * Put the entity's origin one block above the model's top instead of at
   * its floor centre, so the block that lights it is open sky (a building
   * shell inside its own colliders was lit as light 0). See `originLiftBlocks`.
   */
  originAboveModel?: boolean;
  /**
   * Fixed entity origin in the input LDraw frame.  Library slots use one
   * shared figure origin so independently compiled head/torso/leg geometry
   * remains assembled when render controllers select them together.
   */
  originLdu?: Vec3;
  /**
   * Fixed `originLiftBlocks` (with `originAboveModel`) in place of the model's height + 1. A lift's re-compile (SIM-06)
   * passes the first compile's `originLdu` and `originLiftBlocks`, so the shell's frame - and with it every lattice
   * cell and chunk root - stays where it was although the model's bounds shrank: lifting 10261's coaster end moved
   * the automatic origin 260 LDU and every remaining chunk's cubes with it (2026-12-21).
   */
  originLiftBlocks?: number;
  /**
   * `false` skips the per-entity coplanar separation (`separateCoplanarFaces`), recording `diagnostics.coplanar` with
   * `passes: 0` and the offset it would have used. Only for a caller that separates the result itself: a lift's
   * re-compile separates just the shell chunks that changed (`shell-lift.ts`); on 10261 the whole-shell pass is
   * ~20 s of a ~22 s pinned re-compile (2026-12-21 profile). Shipped without it, two colours on one plane hatch.
   */
  separateCoplanar?: boolean;
  /** Keep LDraw inherited colour 16 symbolic instead of resolving it to the placement colour. */
  inheritMaterialId?: boolean;
  /**
   * Draw a printed head's face (or seeded face art) as a texture on a decal
   * cube (`head-face.ts`). Default true. The minifig creator turns it off: its
   * library slots carry prints as fixed-colour layer meshes.
   */
  faceTextures?: boolean;
  /**
   * Declare every box-UV cube at least `BOX_UV_MIN_DECLARED_SIZE` on each
   * axis (`boxUvSafeCube`: size + 2 with inflate -1, the same drawn box), so
   * the device draws all six of its faces. Default: on for EVERY kind.
   * Figures first (2 LDU grain = 0.6 units; user report 2026-09-29); shells,
   * vehicles and props since 2026-10-01: the McLaren (42172) showed its wheels
   * through bodywork striped yellow/black on the device, 22 % of its visible
   * surface dropped under the measured rule (`scripts/_box_uv_loss.ts`).
   * Every reader of shipped cubes takes the drawn box through `drawnCubeBox`
   * (bedrock-geometry-faces.ts): the LOD hull, the preview/sim appearance,
   * the hole and floor tools. Colliders and seats read the compiler's own
   * render cuboids, never the JSON.
   */
  boxUvFloorSafe?: boolean;
  /**
   * The rig slot of each placement in `bricks` (parallel; from
   * `assembleMinifig`). Headwear compiles surface-preserving (a thin hair
   * shell keeps every cell) and carves the head cells it covers.
   */
  figureSlots?: readonly MinifigSlot[];
  /**
   * A FIGURE that is a brick-built creature (FIG-09): its assembly (creature-rig.ts `assembleCreature`, planted, in
   * its own frame with its rig). The compile then runs on `creature.bricks`, not on the `bricks` passed, with the
   * entity's origin on the ground under the body's axis.
   */
  creature?: AssembledCreature;
  /**
   * A driven vehicle's rig (`vehicleWheelAssemblies`): every road wheel
   * (a wheel and the tyre on it) gets its own `wheel_<n>` bone pivoted on its
   * axle, and every bone of the model hangs under `body`, whose pivot is the
   * model's floor centre (its mid-height for an aircraft). The client
   * animation spins the wheels and leans, pitches and bobs the body
   * (`vehicleClientAnimation` in playable-addon.ts). Off: the flat bone list
   * every other entity has.
   */
  vehicleRig?: boolean;
  /**
   * `vehicleRig` only: the doors, lids and cupboards the vehicle carries (vehicle-parts.ts, audit A-02). Part `k`'s
   * placements (the SAME objects as in `bricks`) hang on its hinge chain (`vehiclePartBones(k)`, `hingeChain`) under
   * `body`, about the line through `pivotLdu` along `axisLdu` (source LDraw frame, levelled here with the model),
   * so the drive animation swings it and it rides with the vehicle.
   */
  vehicleParts?: ReadonlyArray<{ bricks: ReadonlySet<ParsedBrick>; pivotLdu: Vec3; axisLdu: Vec3 }>;
}

/** One spinning road wheel of a compiled vehicle: its bone, axle radius and how many placements ride on it. */
export interface VehicleWheelBone {
  name: string;
  /** Rolling radius in world blocks at the compiled scale (the tyre's outer radius). */
  radiusBlocks: number;
  /** Placements (wheel, tyre) on the bone. */
  parts: number;
  /** Axle centre in model units (entity frame, the JSON's mirrored X). */
  pivot: [number, number, number];
  /** +1 front half of the wheelbase, -1 rear: a front wheel can be steered by the animation. */
  end: 1 | -1;
}

/**
 * Group a vehicle's wheel and tyre placements into road wheels: placements
 * whose boxes share a centre (a tyre sits on its rim) form one wheel; its
 * axle is the box's SHORTEST side (a road wheel is wider across than it is
 * thick) and must be horizontal. A wheel lying flat, one whose two long sides
 * differ by more than a third (not round), or an axle along the travel axis is
 * not a road wheel and is left on the body — and counted, so nothing is
 * silently dropped.
 */
export function vehicleWheelAssemblies(
  boxes: ReadonlyArray<{ index: number; min: Vec3; max: Vec3 }>,
  travelAxis: 'x' | 'z',
): { wheels: Array<{ indices: number[]; centre: Vec3; radiusLdu: number; axle: 0 | 2 }>; rejected: number } {
  const groups: Array<{ indices: number[]; min: Vec3; max: Vec3 }> = [];
  const centreOf = (b: { min: Vec3; max: Vec3 }): Vec3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const volume = (b: { min: Vec3; max: Vec3 }): number => Math.max(0, b.max[0] - b.min[0]) * Math.max(0, b.max[1] - b.min[1]) * Math.max(0, b.max[2] - b.min[2]);
  for (const b of boxes) {
    // Same wheel: the boxes share at least half of the smaller one (a rim sits
    // inside its tyre, often set in along the axle, so the centres need not
    // coincide), with the axle heights within a quarter of the smaller radius.
    const g = groups.find(g => {
      const inter = { min: [0, 1, 2].map(k => Math.max(g.min[k]!, b.min[k]!)) as Vec3, max: [0, 1, 2].map(k => Math.min(g.max[k]!, b.max[k]!)) as Vec3 };
      const r = Math.min(Math.max(g.max[1] - g.min[1], 1), Math.max(b.max[1] - b.min[1], 1)) / 2;
      return volume(inter) >= 0.5 * Math.min(volume(g), volume(b)) && Math.abs(centreOf(g)[1] - centreOf(b)[1]) <= Math.max(4, r * 0.25);
    });
    if (g) {
      g.indices.push(b.index);
      for (let k = 0; k < 3; k++) { g.min[k] = Math.min(g.min[k]!, b.min[k]!); g.max[k] = Math.max(g.max[k]!, b.max[k]!); }
    } else groups.push({ indices: [b.index], min: [...b.min] as Vec3, max: [...b.max] as Vec3 });
  }
  const wheels: Array<{ indices: number[]; centre: Vec3; radiusLdu: number; axle: 0 | 2 }> = [];
  let rejected = 0;
  for (const g of groups) {
    const ext = [g.max[0] - g.min[0], g.max[1] - g.min[1], g.max[2] - g.min[2]];
    const axle = ext[0]! <= ext[2]! ? 0 : 2;
    const across = [ext[1]!, ext[axle === 0 ? 2 : 0]!];
    const round = Math.min(...across) >= Math.max(...across) * 0.66;
    // The axle must be the thinnest side, horizontal, and across the travel axis.
    const thin = ext[axle]! < Math.min(...across);
    const acrossTravel = (axle === 0 ? 'x' : 'z') !== travelAxis;
    if (!round || !thin || !acrossTravel) { rejected += g.indices.length; continue; }
    wheels.push({ indices: g.indices, centre: centreOf(g), radiusLdu: Math.max(...across) / 2, axle });
  }
  return { wheels, rejected };
}

// ─── Internal geometry records ────────────────────────────────────────────────

interface BedrockCube {
  origin: [number, number, number];
  size: [number, number, number];
  /** Per-cube rotation (degrees, Bedrock's mirrored frame) about `pivot` — used for stud facets. */
  pivot?: [number, number, number];
  rotation?: [number, number, number];
  /**
   * BOX UV: one origin into a texture that is a single flat colour, not six
   * face descriptors into an atlas. Box UV lays the six faces out in a cross
   * scaled by the cube's own size, which is why the geometry it belongs to
   * carries exactly one colour (`ldraw-entity-atlas.ts`). Measured worth:
   * 1.05 kB per cuboid on a Pixel 8 Pro, 34 % of a cuboid's 3.08 kB.
   */
  uv: [number, number] | FaceUv;
  /** Grows the drawn box on every side; set only by `boxUvSafeCube`. */
  inflate?: number;
}

/**
 * The smallest size, in model units, a box-UV cube may DECLARE on any axis
 * and still have every face drawn on the device.
 *
 * Bedrock floors a box-UV cube's size before it lays out the UV cross, and a
 * face whose floored rectangle collapses is simply not drawn. Measured on the
 * Pixel 8 Pro (26.51, 2026-09-29, `output/fig-faces-0929/probe/`, a test card
 * written over an installed figure): a 3 x 0.6 x 0.6 cube showed no front face
 * at all, a 0.6 x 3 x 0.6 one did (a side face goes when its HEIGHT floors to
 * 0, not its width), and a 0.6-unit cube was not drawn. At 0.3 units per LDU a
 * figure's 2 LDU grain is 0.6 units, so 84 % of the round-29b figure faces had
 * a collapsing side: the torso print showed the white body through it in
 * stripes, hair and heads had see-through slits (the user's "unclosed faces").
 */
export const BOX_UV_MIN_DECLARED_SIZE = 1;

/**
 * Prevent box-UV flooring from dropping faces. A cube with any size under
 * `BOX_UV_MIN_DECLARED_SIZE` is declared larger on every side (`size + 2`)
 * and pulled back with `inflate: -1`, so the UV is laid out from a size of at
 * least 2 while the drawn box is unchanged (the device probe's fixed row drew
 * all eight test cubes at their true size). Preserve zero extents too: this
 * pass runs AFTER coplanar separation and must not move its settled faces.
 * UV padding cannot repair missing source geometry or guarantee that a
 * degenerate face is visible from every view.
 * A per-face-UV cube (a face decal) names its own UV size and is left alone.
 * Mutates `cube`; returns whether it changed it.
 */
export function boxUvSafeCube(cube: { origin: [number, number, number]; size: [number, number, number]; uv: unknown; inflate?: number }): boolean {
  if (!Array.isArray(cube.uv) || cube.inflate !== undefined) return false;
  if (!cube.size.some(s => s < BOX_UV_MIN_DECLARED_SIZE)) return false;
  cube.origin = cube.origin.map(o => round(o - 1)) as [number, number, number];
  cube.size = cube.size.map(s => round(s + 2)) as [number, number, number];
  cube.inflate = -1;
  return true;
}
/**
 * Per-face UV, used ONLY by a face decal: the one face it lists is drawn from
 * that atlas rectangle and every other face of the cube is not drawn at all.
 */
type FaceUv = Partial<Record<BedrockFaceName, { uv: [number, number]; uv_size: [number, number] }>>;
interface BedrockBone {
  name: string;
  parent?: string;
  pivot: [number, number, number];
  rotation?: [number, number, number];
  cubes: BedrockCube[];
}

/** A cuboid in the render frame R, before the JSON mirror. */
/**
 * The cubes an entity SHIPS, as the seat planner's boxes (render frame, blocks; the JSON's X mirror undone): each
 * cube's drawn box (`drawnCubeBox`, after separation and the box-UV inflate) through its bone, a turned cube by its
 * corners' bounds, glass where its colour group is translucent.
 */
export function shippedSeatBoxes(
  groups: ReadonlyArray<{ translucent: boolean; items: ReadonlyArray<{ bone: string; cube: { origin: readonly number[]; size: readonly number[]; inflate?: unknown; rotation?: readonly number[]; pivot?: readonly number[] } }> }>,
  bones: GeoEntryLike['bones'],
): BoxBlocks[] {
  const transforms = boneTransforms(bones);
  const out: BoxBlocks[] = [];
  for (const g of groups) for (const { bone, cube } of g.items) {
    const d = drawnCubeBox(cube);
    const k = cubeCorners({ bone, origin: d.origin, size: d.size, ...(cube.rotation && cube.pivot ? { rotation: [cube.rotation[0]!, cube.rotation[1]!, cube.rotation[2]!], pivot: [cube.pivot[0]!, cube.pivot[1]!, cube.pivot[2]!] } : {}) }, transforms.get(bone) ?? AFFINE_IDENTITY);
    const xs = k.map(p => -p[0] / 16), ys = k.map(p => p[1] / 16), zs = k.map(p => p[2] / 16);
    // A turned cube also carries itself (`solid`, in the same frame): its corner box holds air beside it, and the
    // simulator and `_cockpit_view.ts` cast the driver's rays against the cube (`rayParallelepiped`).
    const solid = parallelepipedFromCorners(k.map((_, i) => [xs[i]!, ys[i]!, zs[i]!]));
    out.push({ min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)], max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)], glass: g.translucent, ...(solid && !isAxisAligned(solid) ? { solid } : {}) });
  }
  return out;
}

interface RenderCuboid {
  min: Vec3;
  max: Vec3;
  material: LdrawEntityMaterial;
  bone: string;
  /**
   * Set for the square-peg stud fallback (`studFacets` 1), which used to take a
   * stud-top tile on its up face. Box UV cannot address a second tile, so the
   * flag now only keeps the cube out of `mergeAlignedCuboids` and is counted in
   * `studTopTilesDropped` - never silently.
   */
  studTop?: boolean;
  /** Render-frame Euler (degrees) about `pivot`, for a cube that is itself rotated (stud facets). */
  rotation?: [number, number, number];
  pivot?: Vec3;
  /** Body cuboid placed directly (exact box); false for a cuboid inside a rotated bone. */
  aligned?: boolean;
  /**
   * For a cuboid inside a rotated bone (`aligned` false): the render-frame
   * AABB of where it is DRAWN. `min`/`max` hold it unrotated at its pivot,
   * which is not where it appears; the model's bounds and floor read this.
   */
  drawn?: { min: Vec3; max: Vec3 };
  /**
   * A face decal: its print, already laid out for the cube face it looks out
   * of (`orientFace`). Kept out of the carve, the cull and the merge, and
   * emitted into the entity's face geometry with per-face UV.
   */
  face?: { face: BedrockFaceName; width: number; height: number; rgba: Uint8Array };
}

/** World-LDraw AABB of a placed body cuboid, for stud exposure tests. */
/**
 * A body cuboid's world box. `obb` is set for a TURNED part (one whose rotation
 * is not a signed permutation): its local cuboid and the placement that turns
 * it, so a collider can be laid from where the cuboid IS rather than from the
 * axis-aligned box around it (`buildColliderGrid`: a tilted cuboid from its own
 * box, a yaw-turned one from its own box plus the bounding-box corners that are
 * steps, `yawStepKept`).
 */
interface WorldBox { min: Vec3; max: Vec3; brick: number; obb?: OrientedBoxLdu }

/** A part-local cuboid `min..max` placed by `world = R·v + t` (R row-major, LDraw source frame). */
export interface OrientedBoxLdu { R: readonly number[]; t: Vec3; min: Vec3; max: Vec3 }

/** Two-decimal rounding that never yields −0 (a mirrored zero would otherwise print as `-0`). */
const round = (v: number): number => { const r = Math.round(v * 100) / 100; return r === 0 ? 0 : r; };

// ─── Default faces and hair-over-head carving ────────────────────────────────

/** How far a face decal stands proud of the head's front (LDU) and how deep it sits into it. */
const DECAL_PROUD_LDU = 0.6, DECAL_EMBED_LDU = 0.3;
/** Below this relative luminance the skin is dark and the face is drawn white. */
const DARK_SKIN_LUMINANCE = 0.3;
/** A carved fragment thinner than this (LDU) is a rounding sliver, not geometry. */
const CARVE_SLIVER_LDU = 0.05;

/** A head mould with no print of its own: every triangle inherits the placement colour. */
const isPlainHead = (part: string, mesh: LdrawPartMesh): boolean =>
  isHeadPart(part, mesh.description) && mesh.triangles.length > 0 && mesh.triangles.every(t => t.color === 16);

/**
 * The default face for a plain head: two eyes and a mouth as thin cuboids on
 * the head's front (LDraw −Z), placed proud of the front-most compiled cell
 * under each feature so they sit on the head whatever grain it compiled at.
 * Proportions follow the classic print (eyes at 40 % of the height, 17 % of
 * the width off centre; a mouth at 66 %); the ink is black on any skin that
 * is not itself dark, white otherwise.
 *
 * Converted sources have no head prints — the DBIX LXFML carries the face as
 * an LDD `decoration` that the LDraw conversion drops, so every one of
 * 76417's twelve heads and 42703's five arrived as `3626c`/`92198` plain and
 * shipped as blank skin (Pixel 8 Pro, 2026-09-24). This is now the LAST
 * resort: the converters swap a decorated head for its printed LDraw part
 * (`ldd-print-map.json`), a printed head's face is a texture
 * (`texturedHeadFace`), and a head no library prints can carry seeded face
 * art. Only a head with none of those gets these cuboids, and only one a
 * FIGURE wears (`figureWornHeads`): a loose plain head - 21360's sweets - is
 * blank in the set and stays blank (FIG-14).
 * # TODO: a genuinely UNdecorated head ON a torso (a statue, 76417's gold
 * and grey busts) is blank in the set but still gets this face - the
 * conversion cannot yet tell it from a decorated head it could not resolve.
 */
export function faceDecals(proto: CompiledPartPrototype, skin: LdrawEntityMaterial): PartCuboid[] {
  const cubes = proto.cuboids;
  if (!cubes.length) return [];
  const lo = proto.boundsLdu.min, hi = proto.boundsLdu.max;
  const W = hi[0] - lo[0], H = hi[1] - lo[1];
  if (W < 8 || H < 8) return [];
  const cx = (lo[0] + hi[0]) / 2;
  const [r, g, b] = skin.rgb;
  const ink = (0.299 * r + 0.587 * g + 0.114 * b) / 255 < DARK_SKIN_LUMINANCE ? 15 : 0;
  const eyeW = W * 0.10, eyeH = H * 0.11, eyeDx = W * 0.17, eyeY = lo[1] + H * 0.40;
  const mouthW = W * 0.32, mouthH = H * 0.06, mouthY = lo[1] + H * 0.66;
  const rects: Array<[number, number, number, number]> = [
    [cx - eyeDx - eyeW / 2, cx - eyeDx + eyeW / 2, eyeY - eyeH / 2, eyeY + eyeH / 2],
    [cx + eyeDx - eyeW / 2, cx + eyeDx + eyeW / 2, eyeY - eyeH / 2, eyeY + eyeH / 2],
    [cx - mouthW / 2, cx + mouthW / 2, mouthY - mouthH / 2, mouthY + mouthH / 2],
  ];
  const out: PartCuboid[] = [];
  for (const [x0, x1, y0, y1] of rects) {
    let front = Infinity;
    for (const c of cubes) if (c.max[0] > x0 && c.min[0] < x1 && c.max[1] > y0 && c.min[1] < y1) front = Math.min(front, c.min[2]);
    if (!Number.isFinite(front)) continue;
    out.push({ min: [x0, y0, front - DECAL_PROUD_LDU], max: [x1, y1, front + DECAL_EMBED_LDU], color: ink });
  }
  return out;
}

/** A head whose face is a texture: its re-coloured prototype and the decal(s) that carry the print. */
interface TexturedHeadFace {
  proto: CompiledPartPrototype;
  /**
   * Part-local decal boxes, each proud of the head's cuboids under it, with
   * its piece of the print laid out for the cube face it looks out of. One for
   * a minifig head; a mini-doll head's face is TILED (`tileFaceDecals`).
   */
  tiles: Array<{ decal: PartCuboid; oriented: NonNullable<ReturnType<typeof orientFace>> }>;
  /** `default`: a plain doll head given the default doll face (`defaultDollFace`), not its own. */
  source: 'printed' | 'art' | 'default';
}

/** The side of a doll-face decal tile (LDU): about one compiled head cell. */
const FACE_TILE_LDU = 2;

/**
 * A face image cut into TILES that each sit proud of the head's own cuboids
 * UNDER them, instead of one flat decal in front of the head's front-most
 * cuboid. A mini-doll head is round in both directions - its front falls back
 * ~6 LDU from the nose to the cheeks and ~5 to the chin - so one flat decal
 * floated off the cheeks and chin and showed as a mask from any angle but
 * dead ahead. Tiles are FACE_TILE_LDU columns, split where the head's front
 * steps (runs of equal depth are merged), and only tiles with ink are kept.
 */
function tileFaceDecals(image: FaceImage, cuboids: readonly PartCuboid[]): Array<{ decal: PartCuboid; sub: FaceImage }> {
  const { rect } = image;
  const sx = image.width / (rect.x1 - rect.x0), sy = image.height / (rect.y1 - rect.y0);
  const out: Array<{ decal: PartCuboid; sub: FaceImage }> = [];
  const cols = Math.ceil((rect.x1 - rect.x0) / FACE_TILE_LDU - 1e-9), rows = Math.ceil((rect.y1 - rect.y0) / FACE_TILE_LDU - 1e-9);
  const texel = (ldu: number, scale: number, max: number): number => Math.max(0, Math.min(max, Math.round(ldu * scale)));
  for (let c = 0; c < cols; c++) {
    const x0 = rect.x0 + c * FACE_TILE_LDU, x1 = Math.min(rect.x1, x0 + FACE_TILE_LDU);
    const tx0 = texel(x0 - rect.x0, sx, image.width), tx1 = texel(x1 - rect.x0, sx, image.width);
    let run: { ty0: number; ty1: number; front: number } | null = null;
    const flush = (): void => {
      if (!run) return;
      const w = tx1 - tx0, h = run.ty1 - run.ty0;
      const rgba = new Uint8Array(Math.max(0, w * h * 4));
      let ink = false;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const s = ((run.ty0 + y) * image.width + tx0 + x) * 4, o = (y * w + x) * 4;
        rgba[o] = image.rgba[s]!; rgba[o + 1] = image.rgba[s + 1]!; rgba[o + 2] = image.rgba[s + 2]!; rgba[o + 3] = image.rgba[s + 3]!;
        if (image.rgba[s + 3]! >= 128) ink = true;
      }
      if (ink && w > 0 && h > 0) {
        const r = { x0: rect.x0 + tx0 / sx, x1: rect.x0 + tx1 / sx, y0: rect.y0 + run.ty0 / sy, y1: rect.y0 + run.ty1 / sy };
        out.push({
          decal: { min: [r.x0, r.y0, run.front - DECAL_PROUD_LDU], max: [r.x1, r.y1, run.front + DECAL_EMBED_LDU], color: 16 },
          sub: { width: w, height: h, rgba, rect: r },
        });
      }
      run = null;
    };
    for (let r = 0; r < rows; r++) {
      const y0 = rect.y0 + r * FACE_TILE_LDU, y1 = Math.min(rect.y1, y0 + FACE_TILE_LDU);
      const ty0 = texel(y0 - rect.y0, sy, image.height), ty1 = texel(y1 - rect.y0, sy, image.height);
      let front = Infinity;
      for (const q of cuboids) if (q.max[0] > x0 && q.min[0] < x1 && q.max[1] > y0 && q.min[1] < y1) front = Math.min(front, q.min[2]);
      if (!Number.isFinite(front) || ty1 <= ty0) { flush(); continue; }
      if (run && Math.abs(run.front - front) < 1e-6 && run.ty1 === ty0) { run.ty1 = ty1; continue; }
      flush();
      run = { ty0, ty1, front };
    }
    flush();
  }
  return out;
}

/**
 * A head's face as a TEXTURE (`head-face.ts`): a printed LDraw head's own
 * artwork, else face art seeded for its print id, else - for a plain
 * MINI-DOLL head - the default doll face; null when none applies or the face
 * does not look along a horizontal axis (then the caller falls back to the
 * cuboid print or the default minifig face).
 *
 * `frame` takes part-local directions to the render frame (A·R for an aligned
 * part, A for a rotated one, whose cube is authored unrotated in its bone).
 * The print's cuboids on the FRONT half take the head's own colour - the
 * decal draws that print sharper - while a back print (a dual-sided head's
 * second face) keeps its cuboids. A doll head's face is tiled over its curved
 * front (`tileFaceDecals`); a minifig head's is one decal. `defaultFace` false
 * withholds the default doll face (a loose head no figure wears, `figureWornHeads`).
 */
function texturedHeadFace(part: string, mesh: LdrawPartMesh, proto: CompiledPartPrototype, frame: Mat3, headPrint?: string, defaultFace = true): TexturedHeadFace | null {
  if (!proto.cuboids.length) return null;
  const printed = rasterizeHeadFace(mesh);
  const art = printed ? null : faceArtImage(part, mesh, headPrint);
  const doll = isDollHead(part, mesh);
  const fallback = defaultFace && !printed && !art && doll && mesh.triangles.length > 0 && mesh.triangles.every(t => t.color === 16) ? defaultDollFace(part, mesh) : null;
  const image: FaceImage | null = printed ?? art ?? fallback;
  if (!image) return null;
  const dir = (v: Vec3): Vec3 => apply(frame, v);
  const lay = (img: FaceImage): ReturnType<typeof orientFace> => orientFace(img, dir([0, 0, -1]), dir([1, 0, 0]), dir([0, 1, 0]));
  const midZ = (proto.boundsLdu.min[2] + proto.boundsLdu.max[2]) / 2;
  const front = Math.min(...proto.cuboids.map(c => c.min[2]));
  const cuboids = proto.cuboids.map(c => (c.color !== 16 && (c.min[2] + c.max[2]) / 2 < midZ ? { ...c, color: 16 } : c));
  const pieces = doll
    ? tileFaceDecals(image, proto.cuboids)
    : [{ decal: { min: [image.rect.x0, image.rect.y0, front - DECAL_PROUD_LDU] as Vec3, max: [image.rect.x1, image.rect.y1, front + DECAL_EMBED_LDU] as Vec3, color: 16 }, sub: image }];
  const tiles: TexturedHeadFace['tiles'] = [];
  for (const piece of pieces) {
    const oriented = lay(piece.sub);
    if (!oriented) return null;
    tiles.push({ decal: piece.decal, oriented });
  }
  if (!tiles.length) return null;
  return { proto: { ...proto, cuboids }, tiles, source: printed ? 'printed' : art ? 'art' : 'default' };
}

/** Axis-aligned box difference `box − cut`: up to six boxes, slivers dropped. */
function subtractBox(box: { min: Vec3; max: Vec3 }, cut: { min: Vec3; max: Vec3 }): Array<{ min: Vec3; max: Vec3 }> {
  const lo: Vec3 = [Math.max(box.min[0], cut.min[0]), Math.max(box.min[1], cut.min[1]), Math.max(box.min[2], cut.min[2])];
  const hi: Vec3 = [Math.min(box.max[0], cut.max[0]), Math.min(box.max[1], cut.max[1]), Math.min(box.max[2], cut.max[2])];
  if (hi[0] - lo[0] <= CARVE_SLIVER_LDU || hi[1] - lo[1] <= CARVE_SLIVER_LDU || hi[2] - lo[2] <= CARVE_SLIVER_LDU) return [box];
  const out: Array<{ min: Vec3; max: Vec3 }> = [];
  const keep = (min: Vec3, max: Vec3): void => {
    if (max[0] - min[0] > CARVE_SLIVER_LDU && max[1] - min[1] > CARVE_SLIVER_LDU && max[2] - min[2] > CARVE_SLIVER_LDU) out.push({ min, max });
  };
  // Slabs beside the intersection along X, then Y within the X band, then Z within both.
  keep([box.min[0], box.min[1], box.min[2]], [lo[0], box.max[1], box.max[2]]);
  keep([hi[0], box.min[1], box.min[2]], [box.max[0], box.max[1], box.max[2]]);
  keep([lo[0], box.min[1], box.min[2]], [hi[0], lo[1], box.max[2]]);
  keep([lo[0], hi[1], box.min[2]], [hi[0], box.max[1], box.max[2]]);
  keep([lo[0], lo[1], box.min[2]], [hi[0], hi[1], lo[2]]);
  keep([lo[0], lo[1], hi[2]], [hi[0], hi[1], box.max[2]]);
  return out;
}

const aabbOfCorners = (corners: Vec3[]): { min: Vec3; max: Vec3 } => {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const c of corners) for (let i = 0; i < 3; i++) { if (c[i]! < min[i]!) min[i] = c[i]!; if (c[i]! > max[i]!) max[i] = c[i]!; }
  return { min, max };
};

/** Determinant of a row-major 3x3 matrix. */
const det3 = (m: Mat3): number =>
  m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) - m[1]! * (m[3]! * m[8]! - m[5]! * m[6]!) + m[2]! * (m[3]! * m[7]! - m[4]! * m[6]!);

/**
 * A sloped-face skin (`PartSkin`, part-local LDraw LDU) as a render cuboid: the box axis-aligned at its centre, turned
 * by its own rotation about that centre (render-frame ZYX Euler, written to the JSON as a stud facet's is).
 *
 * An ALIGNED placement's cuboids are authored where they stand, so the skin goes through the placement (`R`, `t`)
 * and the frame (`A`). A turned placement's cuboids are authored unrotated at its pivot in its own `r<i>` bone, whose
 * rotation places them, so the skin goes through `A` only and sits at `A·t` + `A·c`. `drawn` is the render-frame box
 * of where it appears either way (the bounds and floor read it).
 */
function skinRenderCuboid(s: PartSkin, A: Mat3, R: Mat3, t: Vec3, aligned: boolean, bone: string, material: LdrawEntityMaterial): RenderCuboid {
  const frame = aligned ? mul(A, R) : A;
  const at = apply(A, t);
  const local = apply(frame, s.centre);
  const centre: Vec3 = [local[0] + at[0], local[1] + at[1], local[2] + at[2]];
  const axes = s.axes.map(a => apply(frame, a));
  // Columns are the box's axes in the render frame: Q maps the unturned box onto the face.
  const Q: Mat3 = [axes[0]![0], axes[1]![0], axes[2]![0], axes[0]![1], axes[1]![1], axes[2]![1], axes[0]![2], axes[1]![2], axes[2]![2]];
  const [a, b, c] = eulerZYX(Q);
  // Where it is drawn: its corners through the placement and the frame, whatever bone holds it.
  const worldFrame = mul(A, R);
  const drawnCorners: Vec3[] = [];
  for (let k = 0; k < 8; k++) {
    const f = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1];
    const p: Vec3 = [0, 1, 2].map(i => s.centre[i]! + f[0]! * s.half[0] * s.axes[0][i]! + f[1]! * s.half[1] * s.axes[1][i]! + f[2]! * s.half[2] * s.axes[2][i]!) as Vec3;
    const w = apply(worldFrame, p);
    drawnCorners.push([w[0] + at[0], w[1] + at[1], w[2] + at[2]]);
  }
  return {
    min: [centre[0] - s.half[0], centre[1] - s.half[1], centre[2] - s.half[2]],
    max: [centre[0] + s.half[0], centre[1] + s.half[1], centre[2] + s.half[2]],
    material, bone, rotation: [a, b, c], pivot: centre, aligned: false,
    drawn: aabbOfCorners(drawnCorners),
  };
}

const cornersOf = (min: Vec3, max: Vec3): Vec3[] => [
  [min[0], min[1], min[2]], [max[0], min[1], min[2]], [min[0], max[1], min[2]], [max[0], max[1], min[2]],
  [min[0], min[1], max[2]], [max[0], min[1], max[2]], [min[0], max[1], max[2]], [max[0], max[1], max[2]],
];

/**
 * A placement's world AABB from its resolved mesh, or from the dims table's box for a part with no geometry (the
 * same box the compiler draws for it). One definition for every census of a model's placements.
 */
export function placementWorldBox(b: ParsedBrick, mesh: LdrawPartMesh | null | undefined): { min: Vec3; max: Vec3 } {
  let lo: Vec3, hi: Vec3;
  if (mesh && mesh.triangles.length) { lo = mesh.bounds.min; hi = mesh.bounds.max; }
  else { const [sW, sH, sL] = getPartDims(b.part); lo = [-sL * 10, -sH * 8, -sW * 10]; hi = [sL * 10, 0, sW * 10]; }
  const R = b.rot ?? IDENTITY;
  return aabbOfCorners(cornersOf(lo, hi).map(v => { const r = apply(R, v); return [r[0] + b.x, r[1] + b.y, r[2] + b.z] as Vec3; }));
}

/**
 * Split placements into physically connected clusters (world AABBs of their
 * REAL part bounds within `tol` LDU) and return the indices to drop. A
 * flattened source has no submodel names yet still ships the driver standing
 * on the ground, a display stand or a service cart beside the vehicle; nothing
 * that does not touch the vehicle belongs to the entity. Kept: the largest
 * cluster and every cluster at least `keepFraction` of its size (two similar
 * vehicles both survive). A small cluster is dropped only when it also lies
 * OUTSIDE the kept clusters' bounding box (+`margin` LDU): a part floating
 * inside the body is a source defect to report, not a separate object, and a
 * minifig seated in or leaning on the vehicle stays.
 */
export function detachedClusters(
  boxes: Array<{ min: Vec3; max: Vec3 }>,
  options: { tol?: number; keepFraction?: number; margin?: number } = {},
): { drop: Set<number>; groups: number; clusters: number } {
  const tol = options.tol ?? 4, keepFraction = options.keepFraction ?? 0.4, margin = options.margin ?? 20;
  const n = boxes.length;
  if (n === 0) return { drop: new Set(), groups: 0, clusters: 0 };
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const CELL = 120;
  const cells = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const { min, max } = boxes[i]!;
    for (let x = Math.floor((min[0] - tol) / CELL); x <= Math.floor((max[0] + tol) / CELL); x++)
      for (let y = Math.floor((min[1] - tol) / CELL); y <= Math.floor((max[1] + tol) / CELL); y++)
        for (let z = Math.floor((min[2] - tol) / CELL); z <= Math.floor((max[2] + tol) / CELL); z++) {
          const key = `${x},${y},${z}`;
          const list = cells.get(key);
          if (list) list.push(i); else cells.set(key, [i]);
        }
  }
  const touches = (a: number, b: number): boolean => {
    const A = boxes[a]!, B = boxes[b]!;
    return A.min[0] - tol <= B.max[0] && A.max[0] + tol >= B.min[0]
      && A.min[1] - tol <= B.max[1] && A.max[1] + tol >= B.min[1]
      && A.min[2] - tol <= B.max[2] && A.max[2] + tol >= B.min[2];
  };
  for (const list of cells.values()) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!, b = list[j]!;
      const ra = find(a), rb = find(b);
      if (ra !== rb && touches(a, b)) parent[ra] = rb;
    }
  }
  const members = new Map<number, number[]>();
  for (let i = 0; i < n; i++) { const r = find(i); const m = members.get(r); if (m) m.push(i); else members.set(r, [i]); }
  const clusters = [...members.values()].sort((a, b) => b.length - a.length);
  const largest = clusters[0]!.length;
  const kept = clusters.filter(c => c.length >= largest * keepFraction);
  const keptBox = aabbOfCorners(kept.flatMap(c => c.flatMap(i => [boxes[i]!.min, boxes[i]!.max])));
  const drop = new Set<number>();
  let groups = 0;
  for (const c of clusters) {
    if (c.length >= largest * keepFraction) continue;
    const box = aabbOfCorners(c.flatMap(i => [boxes[i]!.min, boxes[i]!.max]));
    const inside = box.min[0] >= keptBox.min[0] - margin && box.max[0] <= keptBox.max[0] + margin
      && box.min[1] >= keptBox.min[1] - margin && box.max[1] <= keptBox.max[1] + margin
      && box.min[2] >= keptBox.min[2] - margin && box.max[2] <= keptBox.max[2] + margin;
    if (inside) continue;
    groups++;
    for (const i of c) drop.add(i);
  }
  return { drop, groups, clusters: clusters.length };
}

/**
 * Remove body cuboids no viewpoint can see. A dense model buries whole parts
 * (Technic frames, the inner faces of double-walled panels, pins) inside
 * others; at 6,144 cuboids that interior was what pushed the Tumbler to a
 * 32 LDU grain. Occupancy is sampled at `cell` LDU over the model: a sample is
 * occupied when its centre lies inside an OPAQUE, axis-aligned cuboid (a
 * rotated bone's box is an over-estimate, so it never occludes; a translucent
 * one is see-through). A cuboid is hidden when every sample in the one-cell
 * ring around it is occupied — including the ring of its own AABB for a
 * rotated cuboid, which is conservative because the box contains the shape.
 * Studs are tested on `worldBoxes` separately, so culling here changes no stud.
 */
export function cullHiddenCuboids(
  cuboids: Array<{ min: Vec3; max: Vec3; translucent: boolean; aligned: boolean; group?: string }>,
  cell: number,
): Set<number> {
  const hidden = new Set<number>();
  if (cuboids.length < 2) return hidden;
  // Cuboids that MOVE relative to each other (a figure's legs, arms and head
  // on their own animated bones) may only hide cuboids of their own group: a
  // hip cube buried between the legs at rest is in the open once a leg
  // swings, and 7140's pilot showed the world through his hips even at REST
  // where the leg cubes' sampled ring read as solid (fig-faces-0929).
  if (cuboids.some(c => c.group !== undefined)) {
    const byGroup = new Map<string, number[]>();
    cuboids.forEach((c, i) => { const k = c.group ?? ''; const list = byGroup.get(k); if (list) list.push(i); else byGroup.set(k, [i]); });
    for (const members of byGroup.values()) {
      const sub = cullHiddenCuboids(members.map(i => { const { group: _group, ...rest } = cuboids[i]!; return rest; }), cell);
      for (const j of sub) hidden.add(members[j]!);
    }
    return hidden;
  }
  const all = aabbOfCorners(cuboids.flatMap(c => [c.min, c.max]));
  const nx = Math.ceil((all.max[0] - all.min[0]) / cell) + 2, ny = Math.ceil((all.max[1] - all.min[1]) / cell) + 2, nz = Math.ceil((all.max[2] - all.min[2]) / cell) + 2;
  if (nx * ny * nz > CULL_GRID_CELL_BUDGET) return hidden; // the caller coarsens instead: cullHiddenCuboidsWithinBudget
  const occ = new Uint8Array(nx * ny * nz);
  const idx = (x: number, y: number, z: number): number => (x * ny + y) * nz + z;
  // Sample centres sit at (k + 0.5)·cell from one cell before the model's min.
  const origin: Vec3 = [all.min[0] - cell, all.min[1] - cell, all.min[2] - cell];
  const firstCentreAfter = (v: number, axis: number): number => Math.ceil((v - origin[axis]!) / cell - 0.5);
  const lastCentreBefore = (v: number, axis: number): number => Math.floor((v - origin[axis]!) / cell - 0.5);
  for (const c of cuboids) {
    if (!c.aligned || c.translucent) continue;
    const x0 = Math.max(0, firstCentreAfter(c.min[0], 0)), x1 = Math.min(nx - 1, lastCentreBefore(c.max[0], 0));
    const y0 = Math.max(0, firstCentreAfter(c.min[1], 1)), y1 = Math.min(ny - 1, lastCentreBefore(c.max[1], 1));
    const z0 = Math.max(0, firstCentreAfter(c.min[2], 2)), z1 = Math.min(nz - 1, lastCentreBefore(c.max[2], 2));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) occ[idx(x, y, z)] = 1;
  }
  cuboids.forEach((c, i) => {
    // Ring: samples within one cell outside the box, minus those inside it.
    const x0 = Math.max(0, firstCentreAfter(c.min[0] - cell, 0)), x1 = Math.min(nx - 1, lastCentreBefore(c.max[0] + cell, 0));
    const y0 = Math.max(0, firstCentreAfter(c.min[1] - cell, 1)), y1 = Math.min(ny - 1, lastCentreBefore(c.max[1] + cell, 1));
    const z0 = Math.max(0, firstCentreAfter(c.min[2] - cell, 2)), z1 = Math.min(nz - 1, lastCentreBefore(c.max[2] + cell, 2));
    const ix0 = firstCentreAfter(c.min[0], 0), ix1 = lastCentreBefore(c.max[0], 0);
    const iy0 = firstCentreAfter(c.min[1], 1), iy1 = lastCentreBefore(c.max[1], 1);
    const iz0 = firstCentreAfter(c.min[2], 2), iz1 = lastCentreBefore(c.max[2], 2);
    let ring = 0;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      if (x >= ix0 && x <= ix1 && y >= iy0 && y <= iy1 && z >= iz0 && z <= iz1) continue;
      ring++;
      if (!occ[idx(x, y, z)]) return;
    }
    if (ring > 0) hidden.add(i);
  });
  return hidden;
}

/**
 * Occupancy-grid cells `cullHiddenCuboids` may allocate (one byte each, so
 * 40 MB). The grid is dense and allocated up front; a 5,967-part castle at
 * 4 LDU wants 61.3 M cells, which is why the cell is coarsened rather than
 * the cull abandoned.
 */
export const CULL_GRID_CELL_BUDGET = 40_000_000;

/**
 * Occupancy cells the cull is allowed to sample at, coarsest last. Measured on
 * 71043 at ultra (2026-09-19, `scripts/_probe-geo-audit.ts`): 4 LDU needs
 * 61.3 M cells and used to BAIL; 6 LDU culls 219 cuboids (0.46 %), 8 LDU 262
 * (0.54 %), 12 LDU 338 (0.70 %) — and **16 LDU culls visible material**
 * (three exposed studs), so the ladder stops at 12.
 */
export const CULL_CELL_LADDER: readonly number[] = [4, 6, 8, 12];

/** What `cullHiddenCuboidsWithinBudget` did, for the compile diagnostics (hard rule 4: nothing silent). */
export interface HiddenCullPlan {
  hidden: Set<number>;
  /** The cell the cull actually sampled at (the coarsest tried when it was skipped). */
  cellLdu: number;
  /** The cell the caller asked for. */
  requestedCellLdu: number;
  /** Occupancy cells the chosen cell needs (`nx·ny·nz`). */
  gridCells: number;
  coarsened: boolean;
  /** Even `CULL_CELL_LADDER`'s coarsest cell did not fit the budget: nothing was culled. */
  skipped: boolean;
}

/**
 * Cull buried cuboids at the finest cell whose occupancy grid fits
 * `CULL_GRID_CELL_BUDGET`, coarsening up `CULL_CELL_LADDER` when the requested
 * cell does not fit. Before this the culler simply returned an empty set over
 * the budget, so it had **never run on the largest golden model** (71043 at
 * ultra bails at both 4 and 6.67 LDU); a coarser occupancy cell is strictly
 * more conservative about what it calls hidden in the ring test, which is why
 * coarsening is safe up to the measured 12 LDU limit.
 *
 * A model that already fits keeps the requested cell, so its result is
 * byte-identical to the previous behaviour.
 */
export function cullHiddenCuboidsWithinBudget(
  cuboids: Array<{ min: Vec3; max: Vec3; translucent: boolean; aligned: boolean; group?: string }>,
  cell: number,
): HiddenCullPlan {
  const base = { hidden: new Set<number>(), requestedCellLdu: cell };
  if (cuboids.length < 2) return { ...base, cellLdu: cell, gridCells: 0, coarsened: false, skipped: false };
  const all = aabbOfCorners(cuboids.flatMap(c => [c.min, c.max]));
  const cellsAt = (c: number): number =>
    (Math.ceil((all.max[0] - all.min[0]) / c) + 2) * (Math.ceil((all.max[1] - all.min[1]) / c) + 2) * (Math.ceil((all.max[2] - all.min[2]) / c) + 2);
  const ladder = [cell, ...CULL_CELL_LADDER.filter(c => c > cell)];
  for (const candidate of ladder) {
    const gridCells = cellsAt(candidate);
    if (gridCells > CULL_GRID_CELL_BUDGET) continue;
    return { ...base, hidden: cullHiddenCuboids(cuboids, candidate), cellLdu: candidate, gridCells, coarsened: candidate !== cell, skipped: false };
  }
  const coarsest = ladder[ladder.length - 1]!;
  return { ...base, cellLdu: coarsest, gridCells: cellsAt(coarsest), coarsened: coarsest !== cell, skipped: true };
}

// ─── Compiler ─────────────────────────────────────────────────────────────────

/**
 * Merge same-material, face-adjacent BODY cuboids into one. The union of the
 * boxes is unchanged, every face texture is a flat colour tile, and the shared
 * internal face was never visible - so the geometry is identical and the cube
 * count drops, which is what lets the whole-model budget loop keep a finer
 * microcell on a 2,000-part model. Repeated per axis until nothing merges.
 * Studs, rotated cubes and cuboids inside rotated bones are left alone.
 */
export function mergeAlignedCuboids(cuboids: RenderCuboid[], eps = 0.01): { cuboids: RenderCuboid[]; merged: number } {
  const eligible: RenderCuboid[] = [], rest: RenderCuboid[] = [];
  // A vehicle's wheel bone (`wheel_<n>`) is authored aligned like `body`, so its
  // cuboids merge too - but only with cuboids of the SAME bone, or a merged box
  // would spin half on the wheel and half on the body.
  // A vehicle part's un-tilt bone holds its cuboids aligned where they stand too (the chain cancels at rest).
  const mergeable = (bone: string): boolean => bone === 'body' || bone.startsWith('wheel_') || isVehiclePartBone(bone);
  for (const c of cuboids) (c.aligned && mergeable(c.bone) && !c.studTop && !c.rotation ? eligible : rest).push(c);
  let current = eligible;
  let merged = 0;
  const key = (v: number): string => String(Math.round(v / eps));
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (const axis of [0, 1, 2] as const) {
      const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
      const groups = new Map<string, RenderCuboid[]>();
      for (const c of current) {
        const k = `${c.bone === 'body' ? '' : `${c.bone}|`}${c.material.colorId}|${key(c.min[o1])}|${key(c.max[o1])}|${key(c.min[o2])}|${key(c.max[o2])}`;
        const g = groups.get(k);
        if (g) g.push(c); else groups.set(k, [c]);
      }
      const next: RenderCuboid[] = [];
      for (const g of groups.values()) {
        if (g.length === 1) { next.push(g[0]!); continue; }
        g.sort((a, b) => a.min[axis] - b.min[axis]);
        let acc = { ...g[0]!, min: [...g[0]!.min] as Vec3, max: [...g[0]!.max] as Vec3 };
        for (let i = 1; i < g.length; i++) {
          const c = g[i]!;
          if (Math.abs(c.min[axis] - acc.max[axis]) <= eps) { acc.max[axis] = Math.max(acc.max[axis], c.max[axis]); merged++; changed = true; }
          else if (c.min[axis] < acc.max[axis] - eps && c.max[axis] <= acc.max[axis] + eps) { merged++; changed = true; } // fully contained duplicate
          else { next.push(acc); acc = { ...c, min: [...c.min] as Vec3, max: [...c.max] as Vec3 }; }
        }
        next.push(acc);
      }
      current = next;
    }
    if (!changed) break;
  }
  return { cuboids: [...current, ...rest], merged };
}

// ─── Placement preparation: level, clusters, figures, stand rules ─────────────

export type ExtraRole = 'figure' | 'vehicle' | 'prop';

/** A separate object found beside the primary vehicle. */
export interface EntityExtra {
  role: ExtraRole;
  /** Indices into the INPUT `bricks`. */
  sourceIndices: number[];
  /** The placements, LEVELLED with the model (the frame `levelPose` describes). */
  bricks: ParsedBrick[];
  /** Centre of the object's real bounds, LDraw (levelled). */
  centreLdu: Vec3;
  /** The object's lowest point (LDraw Y is down, so this is the LARGEST y) - what it stands on. */
  floorLdu: number;
  /** A figure's facing: its torso's local −Z through the placement, horizontal unit vector (x, z). */
  facingLdu?: [number, number];
  reason: string;
  wheels: number;
  seats: number;
  figureParts: number;
}

/** Most passenger seats a vehicle offers beside its driver's. */
export const MAX_PASSENGER_SEATS = 3;

/**
 * A connected group of at most this many parts (`parts`, or `share` of the
 * vehicle's parts if more) that touches nothing else is LOOSE beside the
 * vehicle, not part of it: its glass is no cockpit (`findDriverSeat` steps
 * 4-5; 7345's spare canopy, census 2026-11-06).
 */
export const LOOSE_GLASS_GROUP = { parts: 3, share: 0.05 } as const;

/**
 * Indices into a compile's INPUT bricks: what the driver's seat and each
 * passenger seat were read from, and where the driver sits (its seat pan) in
 * the INPUT frame - the seat census's cockpit place when no part names it.
 */
export interface SeatEvidence { driver: number[]; passengers: number[][]; driverPointLdu: Vec3 }

/** A seated minifig's eye above the pan it sits on, LDU (the seat-mould rule: eye 51 over the mould origin, pan 8 over it). */
export const SEATED_EYE_ABOVE_PAN_LDU = 43;

/** A point of the LEVELLED frame back in the frame the model was given (`levelModel` turned it by `rotation` about `centre`). */
export function unlevelPoint(pose: { rotation: readonly number[]; centre: Vec3 } | null, p: Vec3): Vec3 {
  if (!pose) return p;
  const q = apply(transpose(pose.rotation), [p[0] - pose.centre[0], p[1] - pose.centre[1], p[2] - pose.centre[2]]);
  return [q[0] + pose.centre[0], q[1] + pose.centre[1], q[2] + pose.centre[2]];
}

export type CockpitSource = 'seated-figure' | 'seat-parts' | 'steering-wheel' | 'canopy-parts' | 'translucent-canopy' | 'default-cabin';

export interface PreparedEntityPlacements {
  level: LevelResult;
  /** The primary object's placements (levelled, Technic internals removed), parallel to `placedIdx`. */
  placed: ParsedBrick[];
  /** Indices into the INPUT `bricks`. */
  placedIdx: number[];
  meshes: Map<string, LdrawPartMesh | null>;
  displayDropped: { placements: number; rule: 'wheel-envelope' | 'stand-below-canopy' | null };
  /** Placements outside the primary object, and how many separate objects they formed. */
  detached: { placements: number; groups: number };
  extras: EntityExtra[];
  skippedInternalCount: number;
  /** Placements a display-stand drop would have stranded, and that were put back so nothing floats. */
  strandedRepaired: number;
  /** Placements the stand drop grew into because they hang off the stand below the hull (mast stubs). */
  standContinued: number;
  /**
   * Connected pieces of `placed` that do not touch the main body — what a
   * player sees as a floating piece. After the stranding repair these can only
   * come from the SOURCE (a converted model whose parts do not meet), so the
   * count is reported rather than fixed.
   */
  orphans: OrphanCensus;
  /** World-LDraw AABB of a placement from its REAL part bounds (dims-table box when unresolved). */
  worldBoundsOf: (b: ParsedBrick) => { min: Vec3; max: Vec3 };
}

/**
 * Indices of `pool` whose box touches any box of `seed`, at the same tolerance
 * `connectedClusters` uses. Grid-bucketed, so a repair pass over a whole model
 * costs the same order as one clustering.
 */
export function touchingIndices(
  boxes: Array<{ min: Vec3; max: Vec3 }>, seed: readonly number[], pool: readonly number[], tol = 4,
): number[] {
  const CELL = 120;
  const cells = new Map<string, number[]>();
  for (const i of seed) {
    const { min, max } = boxes[i]!;
    for (let x = Math.floor((min[0] - tol) / CELL); x <= Math.floor((max[0] + tol) / CELL); x++)
      for (let y = Math.floor((min[1] - tol) / CELL); y <= Math.floor((max[1] + tol) / CELL); y++)
        for (let z = Math.floor((min[2] - tol) / CELL); z <= Math.floor((max[2] + tol) / CELL); z++) {
          const key = `${x},${y},${z}`;
          const list = cells.get(key);
          if (list) list.push(i); else cells.set(key, [i]);
        }
  }
  const hit: number[] = [];
  for (const j of pool) {
    const B = boxes[j]!;
    const seen = new Set<number>();
    let touched = false;
    for (let x = Math.floor((B.min[0] - tol) / CELL); x <= Math.floor((B.max[0] + tol) / CELL) && !touched; x++)
      for (let y = Math.floor((B.min[1] - tol) / CELL); y <= Math.floor((B.max[1] + tol) / CELL) && !touched; y++)
        for (let z = Math.floor((B.min[2] - tol) / CELL); z <= Math.floor((B.max[2] + tol) / CELL) && !touched; z++) {
          for (const i of cells.get(`${x},${y},${z}`) ?? []) {
            if (seen.has(i)) continue;
            seen.add(i);
            const A = boxes[i]!;
            if (A.min[0] - tol <= B.max[0] && A.max[0] + tol >= B.min[0]
              && A.min[1] - tol <= B.max[1] && A.max[1] + tol >= B.min[1]
              && A.min[2] - tol <= B.max[2] && A.max[2] + tol >= B.min[2]) { touched = true; break; }
          }
        }
    if (touched) hit.push(j);
  }
  return hit;
}

/** Union-find over touching boxes: every connected group, largest first. */
export function connectedClusters(boxes: Array<{ min: Vec3; max: Vec3 }>, tol = 4): number[][] {
  const n = boxes.length;
  if (n === 0) return [];
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const CELL = 120;
  const cells = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const { min, max } = boxes[i]!;
    for (let x = Math.floor((min[0] - tol) / CELL); x <= Math.floor((max[0] + tol) / CELL); x++)
      for (let y = Math.floor((min[1] - tol) / CELL); y <= Math.floor((max[1] + tol) / CELL); y++)
        for (let z = Math.floor((min[2] - tol) / CELL); z <= Math.floor((max[2] + tol) / CELL); z++) {
          const key = `${x},${y},${z}`;
          const list = cells.get(key);
          if (list) list.push(i); else cells.set(key, [i]);
        }
  }
  const touches = (a: number, b: number): boolean => {
    const A = boxes[a]!, B = boxes[b]!;
    return A.min[0] - tol <= B.max[0] && A.max[0] + tol >= B.min[0]
      && A.min[1] - tol <= B.max[1] && A.max[1] + tol >= B.min[1]
      && A.min[2] - tol <= B.max[2] && A.max[2] + tol >= B.min[2];
  };
  for (const list of cells.values()) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!, b = list[j]!;
      const ra = find(a), rb = find(b);
      if (ra !== rb && touches(a, b)) parent[ra] = rb;
    }
  }
  const members = new Map<number, number[]>();
  for (let i = 0; i < n; i++) { const r = find(i); const m = members.get(r); if (m) m.push(i); else members.set(r, [i]); }
  return [...members.values()].sort((a, b) => b.length - a.length);
}

/** A minifig or mini-doll head mould, by description, id family or a custom part's `_head` suffix. */
export const isHeadPart = (part: string, description: string): boolean =>
  /^Minifig Head\b/i.test(normaliseFigureDescription(description)) || /^(3626|3625|3624)(?![0-9])/.test(mouldFamilyId(part, description)) || /_head$/.test(cleanPartId(part))
  || classifyMiniDollPart(part, description) === 'doll_head';

/**
 * How far from its torso a figure's parts may sit and still be its own, in
 * the torso frame: horizontal radius, and the vertical range (Y down: negative
 * is above the torso). A big-fig is bigger in every direction, and its torso
 * is the part a converter most often leaves at a raw origin (76417's `37777`
 * sits 70 LDU below its own shoulders), so its reach is wider still.
 */
/**
 * The lowest (torso frame, LDU, Y down) a loose accessory's origin may sit and
 * still join a figure: a minifig hand is 26.6 below the torso origin
 * (`MINIFIG_CANON`), its hips 32, its knees about 54, its soles 72. 48 keeps a
 * sword or broom held low and leaves an item on the floor to the scenery.
 */
export const HELD_BELOW_LDU = 48;

/**
 * How far in front of its torso a doll's legs may sit and still be its own:
 * the hips joint is 29.4 LDU below the torso and the legs 47.5 long from it
 * (`MINIDOLL_CANON`), so a seated doll's soles are ~48 forward; 60 keeps a
 * neighbour's legs (dolls stand 80 LDU apart) out.
 */
const SEATED_DOLL_LEGS_REACH = 60;

const GROUP_REACH: Record<FigureSystem, { radius: number; above: number; below: number }> = {
  minifig: { radius: 40, above: 48, below: 80 },
  minidoll: { radius: 40, above: 48, below: 100 },
  bigfig: { radius: 60, above: 130, below: 110 },
};

/**
 * Minifig parts grouped into figures around each torso: a part joins the
 * nearest torso within 40 LDU beside it and from 48 LDU above it (hair, a
 * helmet) to 80 LDU below (the feet) - measured in the TORSO'S OWN frame, not
 * the world's. A figure the source posed lying or pitched keeps its legs that
 * way: 10303's drop-track riders sit nose-down at 90°, so in world axes their
 * legs stood 44 LDU "beside" the torso, failed the 40 LDU radius and were left
 * in the building shell while the rig supplied standard legs (2026-09-21).
 * For an upright figure the two frames differ by a yaw and agree exactly.
 *
 * A placement the vocabulary cannot name that sits at a grouped head's origin
 * is that figure's headwear: every hair, hat and helmet mould is placed there.
 * Loose accessories stay ungrouped.
 */
export function groupFigures(bricks: ParsedBrick[], meshes: Map<string, LdrawPartMesh | null>): Array<{ torso: number; parts: number[] }> {
  const desc = (b: ParsedBrick): string => meshes.get(b.part)?.description ?? '';
  const torsos: number[] = [];
  bricks.forEach((b, i) => { if (isTorso(b.part, desc(b))) torsos.push(i); });
  const torsoSet = new Set(torsos);
  const groups = torsos.map(t => ({ torso: t, parts: [t] }));
  const grouped = new Set<number>();
  /** A placement's offset from the torso in the torso's frame (Y down, −Z forward). */
  const inTorsoFrame = (T: ParsedBrick, b: ParsedBrick): Vec3 => apply(transpose(T.rot ?? IDENTITY), [b.x - T.x, b.y - T.y, b.z - T.z]);
  const reachOf = torsos.map(t => GROUP_REACH[figureSystemOfTorso(bricks[t]!.part, desc(bricks[t]!)) ?? 'minifig']);
  bricks.forEach((b, i) => {
    if (torsoSet.has(i) || !isFigurePart(b.part, desc(b))) return;
    // A loose accessory (a wand, a tool, a cup) is carried only from hand
    // height: one lying at the figure's feet is the scenery's. 76457 places a
    // second wand at every figure's feet; grouped, it hung from the hand at
    // the figure's knees, set the entity's floor under the soles and walked
    // off with the figure (2026-09-25).
    const accessory = classifyMinifigPart(b.part, desc(b)) === 'held' && classifyMiniDollPart(b.part, desc(b)) === null;
    const dollLegs = classifyMiniDollPart(b.part, desc(b)) === 'doll_leg';
    let best = -1, bestD = Infinity;
    torsos.forEach((t, k) => {
      const [dx, dy, dz] = inTorsoFrame(bricks[t]!, b);
      const reach = reachOf[k]!;
      // A SEATED doll's one-piece legs: their origin is the sole, so bending
      // them 90 degrees at the hips swings it SEATED_DOLL_LEGS_REACH forward at
      // hip height (41703's seated boy: legs at 48 LDU in front of his torso,
      // left in the shell while the rig gave him plain trousers).
      const radius = dollLegs && reachOf[k] === GROUP_REACH.minidoll && dy >= 0 && dy <= MINIDOLL_CANON.hips!.position[1] + 20 ? SEATED_DOLL_LEGS_REACH : reach.radius;
      if (Math.hypot(dx, dz) > radius || dy < -reach.above || dy > (accessory ? Math.min(reach.below, HELD_BELOW_LDU) : reach.below)) return;
      const d = Math.hypot(dx, dz) + Math.abs(dy) * 0.25;
      if (d < bestD) { bestD = d; best = k; }
    });
    if (best >= 0) { groups[best]!.parts.push(i); grouped.add(i); }
  });
  // A head no torso claimed, with hips or legs of its own system under it, is
  // a figure whose torso the source lost (42703's fifth doll): it anchors a
  // group the rig completes with a synthesised torso (`figureAnchor`). The
  // head stands in for the torso at the system's head offset.
  bricks.forEach((b, i) => {
    if (torsoSet.has(i) || grouped.has(i) || !isHeadPart(b.part, desc(b))) return;
    const doll = classifyMiniDollPart(b.part, desc(b)) === 'doll_head';
    const reach = GROUP_REACH[doll ? 'minidoll' : 'minifig'];
    const headAbove = doll ? 33.2 : 24;
    const members: number[] = [];
    bricks.forEach((c, j) => {
      if (j === i || torsoSet.has(j) || grouped.has(j) || !isFigurePart(c.part, desc(c))) return;
      const [dx, dy, dz] = inTorsoFrame(b, c);
      const dyTorso = dy - headAbove;
      if (Math.hypot(dx, dz) > reach.radius || dyTorso < -reach.above || dyTorso > reach.below) return;
      members.push(j);
    });
    if (!members.length) return;
    const group = { torso: i, parts: [i, ...members] };
    if (!figureAnchor(group.parts.map(k => bricks[k]!), meshes)?.headless) return;
    groups.push(group);
    for (const k of group.parts) grouped.add(k);
  });
  if (!groups.length) return [];
  // Headwear the library cannot name: an ungrouped placement within 4 LDU of a grouped head's origin.
  const heads = groups.flatMap((g, k) => g.parts.filter(i => isHeadPart(bricks[i]!.part, desc(bricks[i]!))).map(i => ({ k, head: bricks[i]! })));
  if (heads.length) bricks.forEach((b, i) => {
    if (torsoSet.has(i) || grouped.has(i)) return;
    const worn = heads.find(h => Math.hypot(h.head.x - b.x, h.head.y - b.y, h.head.z - b.z) <= 4);
    if (worn) groups[worn.k]!.parts.push(i);
  });
  return groups;
}

/**
 * The indices of the heads a FIGURE wears: every head `groupFigures` puts in a group (a torso's, or a headless
 * figure's whose hips or legs stand under it). Any other head is loose - a sweet, a gem, a bust on a shelf - and a
 * plain one is blank in the set, so it gets no default face (`compileLdrawEntityGeometry`). 21360 places two plain
 * yellow heads under trans-pink fishbowls and four trans-red / trans-orange ones as sweets, all listed by BrickLink
 * as loose "Minifigure, Head (Plain)" parts; drawn with the default face, the fishbowl one read on the user's phone
 * as a figure sunk to the neck in its baseplate (FIG-14, 2026-12-27).
 */
export function figureWornHeads(bricks: ParsedBrick[], meshes: Map<string, LdrawPartMesh | null>): Set<number> {
  const desc = (b: ParsedBrick): string => meshes.get(b.part)?.description ?? '';
  const worn = new Set<number>();
  for (const g of groupFigures(bricks, meshes)) for (const i of g.parts) if (isHeadPart(bricks[i]!.part, desc(bricks[i]!))) worn.add(i);
  return worn;
}

/** What `repairFigureTorsos` moved: the torso part and its move in world LDU. */
export interface TorsoRepair { part: string; system: FigureSystem; offsetLdu: Vec3 }

/**
 * Move every figure torso a converter left at a raw origin to where its own
 * limbs and head put it — the rig's consensus re-anchor (`assembleMinifig`),
 * applied to the SOURCE placements so every consumer of a figure agrees:
 * the NPC path, the coaster's rider seats (a torso 70 LDU low sat inside
 * the chassis), the building shell a posed figure stays in, and the voxel
 * grid. 76417's big-fig `37777` has no LDD→LDraw alignment row and arrived
 * 10 / −70.5 LDU from its shoulders; a figure that agrees with itself is
 * returned untouched (the same objects, so identity-keyed sets stay valid).
 * A torso-less group has no torso to move.
 */
export function repairFigureTorsos(bricks: ParsedBrick[], meshes: Map<string, LdrawPartMesh | null>): { bricks: ParsedBrick[]; repairs: TorsoRepair[] } {
  const repairs: TorsoRepair[] = [];
  const replaced = new Map<number, ParsedBrick>();
  for (const g of groupFigures(bricks, meshes)) {
    const parts = g.parts.map(i => bricks[i]!);
    const root = figureAnchor(parts, meshes);
    if (!root || root.headless) continue;
    const a = assembleMinifig(parts, meshes);
    if (!a.reanchoredLdu) continue;
    const torso = bricks[g.torso]!;
    replaced.set(g.torso, { ...torso, x: a.torso.position[0], y: a.torso.position[1], z: a.torso.position[2] });
    repairs.push({ part: torso.part, system: a.system, offsetLdu: [a.torso.position[0] - torso.x, a.torso.position[1] - torso.y, a.torso.position[2] - torso.z] });
  }
  if (!replaced.size) return { bricks, repairs };
  return { bricks: bricks.map((b, i) => replaced.get(i) ?? b), repairs };
}

/** One line per repair, for the export warnings. */
export const describeTorsoRepairs = (repairs: readonly TorsoRepair[]): string =>
  repairs.map(r => `${r.part.replace(/\.dat$/i, '')} (${r.system}) moved ${Math.round(Math.hypot(...r.offsetLdu))} LDU to its limbs`).join('; ');

/**
 * Whether a torso group is a minifig that should LIVE (walk as an NPC) or a
 * display piece that stays in the block scenery: a group in ONE colour is a
 * statue (the museum's two light-grey figures on plinths, Pixel round 3),
 * and a group without legs is a bust or a partial figure - as an NPC it
 * rendered as a floating blob.
 */
export function figureRole(parts: ParsedBrick[], meshes: Map<string, LdrawPartMesh | null>): 'npc' | 'statue' | 'partial' {
  const colours = new Set(parts.map(b => b.color));
  const d = (b: ParsedBrick): string => normaliseFigureDescription(meshes.get(b.part)?.description ?? '');
  // The minifig rig (minifig-rig.ts) supplies missing legs, arms and a head,
  // so a figure only needs its torso plus one more BODY part to be one - the
  // IOModel2V2 museum has three figures with no legs (its arms DO exist -
  // they are `981`/`982`, resolved through the `~Moved to` redirect). A
  // lone torso with a hand beside it is not a figure.
  const bodyParts = parts.filter(b => /^(970|3815|3816|3817|41879|16968|3626|3625|3624|3818|3819)(?![0-9])/.test(mouldFamilyId(b.part, meshes.get(b.part)?.description ?? ''))
    || /^Minifig (Hips|Leg|Head|Arm|Hair|Hat|Helmet|Cap|Hood)\b/i.test(d(b)) || /_(head|legs|hips)$/.test(cleanPartId(b.part))
    // A mini-doll's head, hips, legs, arms or hair; a big-fig's arms, hands or hair-head.
    || (classifyMiniDollPart(b.part, meshes.get(b.part)?.description ?? '') ?? 'doll_torso') !== 'doll_torso'
    || /^(Arm Large|Bigfig (Arm|Hand))\b/i.test(d(b)));
  if (!bodyParts.length) return 'partial';
  // A statue wears a STANDARD head (minifig 3626 / 28621, mini-doll 92198) in the statue's colour. A one-colour
  // figure with a character head mould (C-3PO's 30480 "Protocol Droid") or with no head part at all (75397's Max
  // Rebo as Mecabricks writes him) is a character: both stood frozen in the shell as "statues" (audit 2026-11-15 A-13).
  const standardHead = parts.some(b => /^(3626|28621|92198)/.test(mouldFamilyId(b.part, meshes.get(b.part)?.description ?? '')));
  if (colours.size === 1 && parts.length >= 3 && standardHead) return 'statue';
  return 'npc';
}

/** A wheel or tyre by the library description (`Wheel 8mm D. x 6mm`, `Tyre 6/ 50 x 8`), else by the compiler's id list. */
const isWheelDescription = (description: string): boolean => /^[~=_]*\s*(Wheel|Tyre|Tire)\b/i.test(description) && !/^[~=_]*\s*Wheel (Holder|Arch|Cover|Hub)/i.test(description);
const isWheelPartWith = (meshes: Map<string, LdrawPartMesh | null>) => (b: ParsedBrick): boolean => {
  const p = cleanPartId(b.part);
  return WHEEL_PARTS.has(p) || p.includes('wheel') || p.includes('tire') || isWheelDescription(meshes.get(b.part)?.description ?? '');
};

function summariseExtras(extras: EntityExtra[]): string {
  const count = (role: ExtraRole): number => extras.filter(e => e.role === role).length;
  const parts: string[] = [];
  if (count('figure')) parts.push(`${count('figure')} figure${count('figure') === 1 ? '' : 's'}`);
  if (count('vehicle')) parts.push(`${count('vehicle')} secondary vehicle${count('vehicle') === 1 ? '' : 's'}`);
  if (count('prop')) parts.push(`${count('prop')} prop${count('prop') === 1 ? '' : 's'}`);
  return parts.join(', ') || 'nothing classified';
}

/**
 * Everything the compiler decides about WHICH placements are the vehicle,
 * in one place, so the CLI probes see exactly what the geometry sees:
 *
 *   1. level a posed source (`levelModel`) and straighten turned front wheels;
 *   2. resolve every unique part to its mesh (Technic internals included -
 *      an axle is what connects a wheel to the chassis);
 *   3. split the placements into physically connected objects on real part
 *      bounds (`connectedClusters`, 4 LDU);
 *   4. the largest object is the vehicle. Every other object is CLASSIFIED:
 *      a `figure` (a torso group plus at most a few carried/stood-on parts),
 *      a secondary `vehicle` (wheels or a seat and at least 12 parts, or a
 *      large object), or a `prop` (a stand, a crate, a plaque). A tiny
 *      cluster (≤ 3) inside the vehicle's own box is a floating source defect
 *      and stays attached; a cluster at least 40 % of the vehicle with no
 *      wheels of its own is treated as a split of the same vehicle;
 *   5. the display-stand rules run on the vehicle: a car keeps only what
 *      sits inside its wheel envelope and above its wheel line, a plane
 *      drops a small cluster far below its canopy. Whole figures dropped by
 *      those rules are re-offered as `figure` extras (76286's four figures
 *      stand on the plaque under the ship), the rest is the stand.
 *
 * The X-wing (7140) before this: its service cart stood under a wing, inside
 * the plane's bounding box, so it was "attached"; Biggs stood under the other
 * wing. Both are extras now.
 */
/**
 * The whole model as ONE object, as placed: meshes resolved, buried Technic
 * internals skipped, nothing levelled, clustered, classified or dropped. A
 * building shell keeps every loose piece (a signpost, a tree beside the
 * museum); a rigged figure arrives canonical from minifig-rig.ts.
 */
export async function prepareWholeModel(bricks: ParsedBrick[], provider: PartGeometryProvider): Promise<PreparedEntityPlacements> {
  const meshes = new Map<string, LdrawPartMesh | null>();
  await Promise.all([...new Set(bricks.map(b => b.part))].map(async part => { meshes.set(part, await provider.getPartMesh(part)); }));
  // A figure kept in a shell or riding a car at its source pose still gets
  // its torso where its limbs are (idempotent: a rigged figure arrives repaired).
  bricks = repairFigureTorsos(bricks, meshes).bricks;
  const placed: ParsedBrick[] = [], placedIdx: number[] = [];
  let skippedInternalCount = 0;
  bricks.forEach((b, i) => {
    if (TECHNIC_INTERNAL.has(cleanPartId(b.part))) { skippedInternalCount++; return; }
    placed.push(b); placedIdx.push(i);
  });
  const worldBoundsOf = (b: ParsedBrick): { min: Vec3; max: Vec3 } => placementWorldBox(b, meshes.get(b.part));
  const centre: Vec3 = bricks.length ? [
    bricks.reduce((s, b) => s + b.x, 0) / bricks.length, bricks.reduce((s, b) => s + b.y, 0) / bricks.length, bricks.reduce((s, b) => s + b.z, 0) / bricks.length,
  ] : [0, 0, 0];
  // A shell compiles every placement as given, so its loose pieces are the
  // SOURCE's (an exploded instruction layout, a converted model with gaps):
  // counted here so the export can say so instead of the player finding them.
  const wholeOrphans = analyseOrphans(placed.map(worldBoundsOf), placed.map(b => b.part));
  return {
    level: { bricks, rotation: null, centre, alignedBefore: bricks.length, alignedAfter: bricks.length, angleDeg: 0 },
    placed, placedIdx, meshes,
    displayDropped: { placements: 0, rule: null }, detached: { placements: 0, groups: 0 }, extras: [],
    skippedInternalCount, strandedRepaired: 0, standContinued: 0,
    // This early path has no sub-build analysis to report.
    orphans: wholeOrphans,
    worldBoundsOf,
  };
}

/**
 * `attachLooseProps`: a vehicle found IN A SCENE (scene-vehicles.ts) keeps the
 * loose things its cluster carries - a barrel on the deck, a crab on the
 * gunwale - instead of detaching them as display props: the scene chose the
 * members, and a detached prop is exported nowhere (10786's boat dropped two
 * with five parts, 2026-09-26). A whole-vehicle model still loses its stand.
 */
export async function prepareEntityPlacements(kind: EntityKind, bricks: ParsedBrick[], provider: PartGeometryProvider, placementOptions: { attachLooseProps?: boolean } = {}): Promise<PreparedEntityPlacements> {
  const level = levelModel(bricks);
  bricks = level.bricks;

  const uniqueAll = [...new Set(bricks.map(b => b.part))];
  const meshes = new Map<string, LdrawPartMesh | null>();
  await Promise.all(uniqueAll.map(async part => { meshes.set(part, await provider.getPartMesh(part)); }));
  // A seated figure inside a vehicle stays in its geometry at the source pose: its torso where its limbs are.
  bricks = repairFigureTorsos(bricks, meshes).bricks;
  const worldBoundsOf = (b: ParsedBrick): { min: Vec3; max: Vec3 } => placementWorldBox(b, meshes.get(b.part));
  const desc = (b: ParsedBrick): string => meshes.get(b.part)?.description ?? '';
  const isWheelPart = isWheelPartWith(meshes);

  // Wheel-yaw alignment (a car whose front wheels are turned in the source) is
  // applied to the whole placement set before anything measures it.
  const wheels = bricks.filter(isWheelPart);
  if (kind === 'car' && wheels.length >= 4) {
    const wheelZs = wheels.map(b => b.z);
    const midZw = (Math.min(...wheelZs) + Math.max(...wheelZs)) / 2;
    const front = wheels.filter(b => b.z < midZw), rear = wheels.filter(b => b.z >= midZw);
    if (front.length >= 2 && rear.length >= 2) {
      const fX = front.reduce((a, b) => a + b.x, 0) / front.length, fZ = front.reduce((a, b) => a + b.z, 0) / front.length;
      const rX = rear.reduce((a, b) => a + b.x, 0) / rear.length, rZ = rear.reduce((a, b) => a + b.z, 0) / rear.length;
      const yaw = Math.atan2(fX - rX, fZ - rZ);
      if (Math.abs(yaw) > 0.05 && Math.abs(yaw) < Math.PI * 0.45) {
        const cosT = Math.cos(-yaw), sinT = Math.sin(-yaw);
        const pivotX = (fX + rX) / 2, pivotZ = (fZ + rZ) / 2;
        const yawRot: number[] = [cosT, 0, sinT, 0, 1, 0, -sinT, 0, cosT];
        bricks = bricks.map(b => {
          const relX = b.x - pivotX, relZ = b.z - pivotZ;
          return { ...b, x: relX * cosT + relZ * sinT + pivotX, z: -relX * sinT + relZ * cosT + pivotZ, rot: mul(yawRot, b.rot ?? IDENTITY) };
        });
      }
    }
  }
  const boxes = bricks.map(worldBoundsOf);
  const figures = groupFigures(bricks, meshes);
  const figureOf = new Map<number, number>(); // placement → figure index
  figures.forEach((f, k) => { for (const i of f.parts) figureOf.set(i, k); });

  // 3-4. Objects.
  const clusters = connectedClusters(boxes);
  const primary = clusters[0] ?? [];
  // The vehicle's box grows as split-off clusters are attached (largest first), so
  // a piece floating between two decks that do not touch is inside it by the time it is judged.
  let primaryBox = primary.length ? aabbOfCorners(primary.flatMap(i => [boxes[i]!.min, boxes[i]!.max])) : { min: [0, 0, 0] as Vec3, max: [0, 0, 0] as Vec3 };
  const attached: number[] = [];
  const attach = (cluster: number[]): void => {
    attached.push(...cluster);
    primaryBox = aabbOfCorners([primaryBox.min, primaryBox.max, ...cluster.flatMap(i => [boxes[i]!.min, boxes[i]!.max])]);
  };
  const extras: EntityExtra[] = [];
  const makeExtra = (indices: number[], role: ExtraRole, reason: string): EntityExtra => {
    const box = aabbOfCorners(indices.flatMap(i => [boxes[i]!.min, boxes[i]!.max]));
    const torso = indices.find(i => isTorso(bricks[i]!.part, desc(bricks[i]!)));
    let facingLdu: [number, number] | undefined;
    if (torso !== undefined) {
      const f = apply(bricks[torso]!.rot ?? IDENTITY, [0, 0, -1]);
      const h = Math.hypot(f[0], f[2]);
      if (h > 0.5) facingLdu = [f[0] / h, f[2] / h];
    }
    return {
      role, sourceIndices: indices, bricks: indices.map(i => bricks[i]!),
      centreLdu: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2],
      floorLdu: box.max[1], ...(facingLdu ? { facingLdu } : {}), reason,
      wheels: indices.filter(i => isWheelPart(bricks[i]!)).length,
      seats: indices.filter(i => isSeat(bricks[i]!.part, desc(bricks[i]!))).length,
      figureParts: indices.filter(i => isFigurePart(bricks[i]!.part, desc(bricks[i]!))).length,
    };
  };
  /** Split a cluster into its figures (one extra each) and whatever is left. */
  const classify = (cluster: number[], inPrimaryBox: boolean): void => {
    const byFigure = new Map<number, number[]>();
    const rest: number[] = [];
    for (const i of cluster) { const f = figureOf.get(i); if (f === undefined) rest.push(i); else { const l = byFigure.get(f); if (l) l.push(i); else byFigure.set(f, [i]); } }
    const wheelCount = rest.filter(i => isWheelPart(bricks[i]!)).length;
    const seatCount = rest.filter(i => isSeat(bricks[i]!.part, desc(bricks[i]!))).length;
    const figureExtra = (parts: number[]): void => {
      const role = figureRole(parts.map(i => bricks[i]!), meshes);
      if (role === 'npc') extras.push(makeExtra(parts, 'figure', 'minifig torso with its head, legs and dressing'));
      else extras.push(makeExtra(parts, 'prop', role === 'statue' ? 'single-colour figure: a statue' : 'figure without legs: a bust or partial figure'));
    };
    if (byFigure.size && rest.length <= 4 + byFigure.size * 2) {
      // A figure (or a few standing together) with what it holds / stands on.
      for (const parts of byFigure.values()) figureExtra(parts);
      if (rest.length && placementOptions.attachLooseProps) attach(rest);
      else if (rest.length) extras.push(makeExtra(rest, 'prop', `${rest.length} part${rest.length === 1 ? '' : 's'} beside a figure`));
      return;
    }
    if (cluster.length <= 3 && inPrimaryBox) { attach(cluster); return; } // a floating source defect inside the body
    if (cluster.length >= primary.length * 0.4 && wheelCount === 0 && !byFigure.size) { attach(cluster); return; } // a split of the same vehicle
    for (const parts of byFigure.values()) figureExtra(parts);
    if (rest.length >= 12 && (wheelCount >= 2 || seatCount >= 1 || rest.length >= primary.length * 0.15)) {
      extras.push(makeExtra(rest, 'vehicle', wheelCount >= 2 ? `${wheelCount} wheels` : seatCount ? `${seatCount} seat${seatCount === 1 ? '' : 's'}` : `${rest.length} parts`));
    } else if (rest.length && placementOptions.attachLooseProps) {
      attach(rest);
    } else if (rest.length) {
      extras.push(makeExtra(rest, 'prop', `${rest.length} part${rest.length === 1 ? '' : 's'}, no wheels or seat`));
    }
  };
  for (let c = 1; c < clusters.length; c++) {
    const cluster = clusters[c]!;
    const box = aabbOfCorners(cluster.flatMap(i => [boxes[i]!.min, boxes[i]!.max]));
    const margin = 20;
    const inside = box.min[0] >= primaryBox.min[0] - margin && box.max[0] <= primaryBox.max[0] + margin
      && box.min[1] >= primaryBox.min[1] - margin && box.max[1] <= primaryBox.max[1] + margin
      && box.min[2] >= primaryBox.min[2] - margin && box.max[2] <= primaryBox.max[2] + margin;
    classify(cluster, inside);
  }
  let vehicleIdx = [...primary, ...attached].sort((a, b) => a - b);
  const detached = { placements: bricks.length - vehicleIdx.length, groups: extras.length };

  // 5. Display-stand rules on the vehicle. Figures are judged by their FEET so a
  //    figure standing on the plaque is dropped whole (and re-offered as an extra)
  //    instead of being cut at the waist and then discarded as floating debris.
  let displayRule: PreparedEntityPlacements['displayDropped']['rule'] = null;
  const footY = (i: number): number => { const f = figureOf.get(i); return f === undefined ? bricks[i]!.y : bricks[figures[f]!.torso]!.y + 72; };
  const vehicleWheels = vehicleIdx.filter(i => isWheelPart(bricks[i]!));
  let keep: number[] = vehicleIdx;
  if (kind === 'car' && vehicleWheels.length >= 4) {
    const wheelYs = vehicleWheels.map(i => bricks[i]!.y);
    const groundY = Math.max(...wheelYs) + 60;
    // A car's display stand is BELOW it. The height test alone says that.
    // The rule used to ALSO require every placement's ORIGIN to sit inside a
    // box 120 LDU (6 studs) around the outermost wheel CENTRES - narrower
    // than any real car's overhang. Measured 2026-09-18 on the sources the
    // device round shipped: 10337's body reaches 183 LDU past the front hubs
    // and 161 past the rear, so the whole nose, the rear wing and its two
    // struts went out as "display stand" (202 of 1299 placements) and the
    // wing's two plates were left hanging in mid-air - the floating slab in
    // `output/bedrock-entity-qa/device-2026-09-18/shots/car-view-3-front.jpg`.
    // 42172 lost 870 of 2892 the same way. Neither set HAS a display stand.
    const filtered = vehicleIdx.filter(i => footY(i) <= groundY + 40);
    if (filtered.length >= vehicleIdx.length * 0.6 && filtered.length < vehicleIdx.length) { keep = filtered; displayRule = 'wheel-envelope'; }
  } else if (kind === 'plane') {
    const canopyParts = vehicleIdx.filter(i => isCanopyMould(bricks[i]!.part, desc(bricks[i]!)));
    if (canopyParts.length) {
      const canopyY = canopyParts.reduce((a, i) => a + bricks[i]!.y, 0) / canopyParts.length;
      const stand = vehicleIdx.filter(i => footY(i) > canopyY + 250);
      if (stand.length > 0 && stand.length < vehicleIdx.length * 0.2) { keep = vehicleIdx.filter(i => footY(i) <= canopyY + 250); displayRule = 'stand-below-canopy'; }
    }
  }
  // A stand's mast reaches UP past the height line: the Milano's stand drops
  // 52 placements and leaves two Technic beams (`32524`) hanging under the
  // hull, and since the render frame grounds the model on its LOWEST cuboid
  // (step 6 of compileLdrawEntityGeometry) the hull then hovers a mast high
  // on a thin stalk. Grow the drop from the stand through touching placements
  // whose underside lies below the hull's lower envelope - the lowest point
  // of everything that does NOT touch the stand. Measured on 76286 before it
  // was built: this claims exactly the 2 beams, where a footprint rule
  // ("inside the stand's XZ") would have taken 80 hull plates.
  let standContinued = 0;
  if (displayRule === 'stand-below-canopy') {
    const kept0 = new Set(keep);
    let dropped = vehicleIdx.filter(i => !kept0.has(i));
    const onStand = new Set(touchingIndices(boxes, dropped, keep));
    const envelope = Math.max(...keep.filter(i => !onStand.has(i)).map(i => boxes[i]!.max[1]));
    for (let pass = 0; pass < 8 && Number.isFinite(envelope); pass++) {
      const hanging = touchingIndices(boxes, dropped, keep).filter(i => boxes[i]!.max[1] > envelope + 24);
      if (!hanging.length) break;
      const h = new Set(hanging);
      keep = keep.filter(i => !h.has(i));
      dropped = [...dropped, ...hanging];
      standContinued += hanging.length;
    }
    // The mast's own fittings - the pins in its top (76286: 3673 + 2 x 2780) -
    // touch nothing but the mast once it is gone. Left to the repair below
    // they would bridge the whole mast back (measured: 5 out, 5 back). A
    // stranded piece of at most 4 placements that touches the dropped set is
    // the stand's and goes with it; the repair only rescues real structure.
    if (standContinued) {
      const groups = connectedClusters(keep.map(i => boxes[i]!)).slice(1);
      const fittings = groups.filter(g => g.length <= 4).map(g => g.map(k => keep[k]!))
        .filter(members => touchingIndices(boxes, dropped, members).length > 0).flat();
      if (fittings.length) {
        const f = new Set(fittings);
        keep = keep.filter(i => !f.has(i));
        dropped = [...dropped, ...fittings];
        standContinued += fittings.length;
      }
    }
  }
  // A display-stand drop may not DISCONNECT the model: a piece that reached the
  // body only through a dropped placement would hang in mid-air (10337's rear
  // wing sat one block over the deck on its own in the 2026-09-18 device round,
  // its two struts having gone out with the "stand"). Grow each stranded piece
  // back through the dropped placements, one contact layer per pass, until it
  // meets the body again; a piece that is already loose in the SOURCE finds no
  // bridge and is left alone (and reported below).
  let strandedRepaired = 0;
  if (displayRule) {
    for (let pass = 0; pass < 8; pass++) {
      const groups = connectedClusters(keep.map(i => boxes[i]!));
      if (groups.length <= 1) break;
      const kept = new Set(keep);
      const droppedIdx = vehicleIdx.filter(i => !kept.has(i));
      if (!droppedIdx.length) break;
      const stranded = groups.slice(1).flatMap(g => g.map(k => keep[k]!));
      const bridge = touchingIndices(boxes, stranded, droppedIdx);
      if (!bridge.length) break;
      strandedRepaired += bridge.length;
      keep = [...keep, ...bridge].sort((a, b) => a - b);
    }
    if (keep.length === vehicleIdx.length) displayRule = null;
  }

  const keepSet = new Set(keep);
  const displayDroppedIdx = displayRule ? vehicleIdx.filter(i => !keepSet.has(i)) : [];
  if (displayDroppedIdx.length) {
    vehicleIdx = keep;
    // Whole figures on the stand become extras; the rest of the stand is a prop.
    const byFigure = new Map<number, number[]>();
    const stand: number[] = [];
    for (const i of displayDroppedIdx) { const f = figureOf.get(i); if (f === undefined) stand.push(i); else { const l = byFigure.get(f); if (l) l.push(i); else byFigure.set(f, [i]); } }
    for (const parts of byFigure.values()) extras.push(makeExtra(parts, 'figure', 'figure standing on the display stand'));
    if (stand.length) extras.push(makeExtra(stand, 'prop', `display stand (${displayRule})`));
  }
  const displayDropped = { placements: displayDroppedIdx.length, rule: displayRule };

  let skippedInternalCount = 0;
  const placedIdx: number[] = [];
  const placed: ParsedBrick[] = [];
  for (const i of vehicleIdx) {
    const b = bricks[i]!;
    if (TECHNIC_INTERNAL.has(cleanPartId(b.part))) { skippedInternalCount++; continue; }
    placedIdx.push(i); placed.push(b);
  }
  // What a player would see floating, AFTER every rule has run.
  //
  // The group count alone says nothing: a model may legitimately be several
  // sub-builds standing apart. 76417 Gringotts is TWO halves of 2,867 and
  // 1,511 parts about 115 studs apart in every one of its five sources - that
  // is how the set is displayed, not a fault. What a player calls a floating
  // piece is a SMALL group with clear air around it, and 76417 has 409 parts
  // in 50 of those, up to 43.7 studs clear. One number for both said "1,832
  // placements in 72 pieces", which cannot tell them apart and fired on 39 of
  // 40 sets.
  const orphans = analyseOrphans(placed.map(worldBoundsOf), placed.map(b => b.part));
  return { level: { ...level, bricks }, placed, placedIdx, meshes, displayDropped, detached, extras, skippedInternalCount, strandedRepaired, standContinued, orphans, worldBoundsOf };
}

// ─── Cockpit ──────────────────────────────────────────────────────────────────

interface CockpitFrame {
  nose: NoseDirection; isXLongitudinal: boolean; forwardSign: number; spanX: number; spanZ: number;
  /** A boat is driven from its stern (the helm, the tiller); a car or an aircraft from its front. Default car. */
  kind?: 'car' | 'plane' | 'boat';
}

/**
 * How far (LDU, horizontal) a figure or a seat mould may be from a steering
 * wheel and still be the one at it: a seated minifig's torso is 30 LDU behind
 * its wheel, a standing helmsman's about as far; 80 is two studs of slack
 * without reaching the next row of seats.
 */
export const DRIVER_REACH_LDU = 80;

/**
 * A helmsman at a ship's wheel stands AFT of it (the convention on a real
 * ship, and the only side a model's quarterdeck leaves room for), his eye
 * this far behind and above the hub, LDU: a standing minifig's eye is 85 over
 * its feet and a helm's hub about 50.
 */
export const HELM_EYE_LDU = { aft: 30, up: 35 } as const;

/**
 * A seated driver's eye at a car's steering wheel, LDU from the wheel's
 * origin: aft along the vehicle (its torso 30 LDU behind the wheel) and 20
 * over it.
 */
export const CAR_WHEEL_EYE_LDU = { aft: 30, up: 20 } as const;

/**
 * Where the driver's EYES are, from the best evidence available, in order:
 *   1. a seated figure inside the vehicle's footprint - eyes 11 LDU above the
 *      torso origin (the head's origin is 24 LDU up, the eyes half-way down
 *      the 24 LDU head); the figure nearest a steering wheel, else the
 *      front-most, is the driver and its parts come back in `driverParts`;
 *   2. a seat mould - a figure on it has its eyes 51 LDU above the seat (8
 *      hips, 32 torso, 11 to the eyes), centred over the seat;
 *   3. a steering wheel / stand - the driver sits 30 LDU behind it (aft
 *      along the vehicle, `CAR_WHEEL_EYE_LDU`), eyes 20 LDU above the wheel;
 *   4. the LARGEST windscreen / canopy mould - eyes at its centre;
 *   5. the largest translucent part big enough to be glass (≥ 30 LDU on two
 *      axes) - eyes at its centre; a lamp or an engine glow never qualifies;
 *   6. the default forward cabin (20 % forward, 35 % up).
 */
export function findCockpit(placed: ParsedBrick[], meshes: Map<string, LdrawPartMesh | null>, frame: CockpitFrame, isExtraSeat: (i: number) => boolean = () => false): Cockpit {
  const cockpit = findDriverSeat(placed, meshes, frame);
  // Passenger seats: every OTHER free seat mould (not the driver's, none a
  // figure already sits on), eyes 51 LDU above it like the driver's. A seated
  // figure stays in the model, so its seat is not offered to a player.
  // TODO(seat-passenger-figures): a passenger figure could leave the geometry
  // and ride its own seat as a figure entity that yields to a player (as scene
  // seats do, bedrock-figure-life.ts); needs the vehicle runtime to keep the
  // player in seat 0 when figures board first. Seen on 60446 (one figure).
  const desc = (b: ParsedBrick): string => meshes.get(b.part)?.description ?? '';
  const local = (b: ParsedBrick, v: Vec3): Vec3 => { const r = apply(b.rot ?? IDENTITY, v); return [b.x + r[0], b.y + r[1], b.z + r[2]]; };
  const torsos = groupFigures(placed, meshes).map(f => placed[f.torso]!);
  const passengers = placed
    .map((b, i) => ({ i, b }))
    .filter(({ i, b }) => isSeat(b.part, desc(b)) || isExtraSeat(i))
    .map(({ i, b }) => ({ i, eye: local(b, [0, -51, 0]) }))
    .filter(({ eye }) => Math.hypot(eye[0] - cockpit.eyeLdu[0], eye[2] - cockpit.eyeLdu[2]) > 15)
    .filter(({ eye }) => !torsos.some(t => Math.hypot(t.x - eye[0], t.z - eye[2]) < 20 && Math.abs(t.y - (eye[1] + 11)) < 40));
  return { ...cockpit, passengerEyesLdu: passengers.map(p => p.eye), passengerParts: passengers.map(p => p.i) };
}

/**
 * A vehicle's driver and passenger seats as `findCockpit` found them. The
 * `…Parts` are indices into the placements it was given: the evidence each
 * seat was read from (the driver figure's parts, the seat mould, the steering
 * wheel, the glass), so a census can say which source part became which seat.
 */
export interface Cockpit {
  source: CockpitSource;
  eyeLdu: Vec3;
  detail: string;
  /** The seated driver figure's parts: they leave the geometry, the player sits in their place. */
  driverParts: number[];
  /** The placement(s) the driver's seat was read from (the figure's torso and parts, a seat mould, a wheel, the glass); empty for the default cabin. */
  evidenceParts: number[];
  passengerEyesLdu: Vec3[];
  /** Parallel to `passengerEyesLdu`: the free seat mould each passenger seat was read from. */
  passengerParts: number[];
}

function findDriverSeat(placed: ParsedBrick[], meshes: Map<string, LdrawPartMesh | null>, frame: CockpitFrame): Omit<Cockpit, 'passengerEyesLdu' | 'passengerParts'> {
  const desc = (b: ParsedBrick): string => meshes.get(b.part)?.description ?? '';
  const xs = placed.map(b => b.x), zs = placed.map(b => b.z), ys = placed.map(b => b.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const along = (b: ParsedBrick): number => frame.isXLongitudinal ? (b.x - cx) * frame.forwardSign : (b.z - cz) * frame.forwardSign;
  const local = (b: ParsedBrick, v: Vec3): Vec3 => { const r = apply(b.rot ?? IDENTITY, v); return [b.x + r[0], b.y + r[1], b.z + r[2]]; };
  // A boat is driven from its stern, a car or an aircraft from its front: the end a driver is taken from when nothing else says.
  const boat = frame.kind === 'boat';
  const driverEnd = <T>(list: T[], key: (t: T) => number): T => list.reduce((a, b) => (boat ? key(b) < key(a) : key(b) > key(a)) ? b : a);
  const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

  // A boat's driver is never under its hull: 60221's diving yacht carries its
  // small underwater scooter (steering stand and all) stowed UNDER the hull, in
  // the same entity, and its wheel seated the player under the yacht. The
  // keel is the bottom of the largest part (the hull), LDraw Y down.
  let keelY = Infinity;
  if (boat) {
    let biggest = -1;
    for (const b of placed) {
      const m = meshes.get(b.part);
      if (!m || !m.triangles.length) continue;
      const box = aabbOfCorners(cornersOf(m.bounds.min, m.bounds.max).map(v => local(b, v)));
      const volume = (box.max[0] - box.min[0]) * (box.max[1] - box.min[1]) * (box.max[2] - box.min[2]);
      if (volume > biggest) { biggest = volume; keelY = box.max[1]; }
    }
  }
  const aboveKeel = (eye: Vec3): boolean => eye[1] < keelY;

  // The driver's eye at a wheel: AFT of it along the vehicle (the nose the
  // facing chose), never along the mould's own axes - a car's steering wheel
  // 30 LDU behind and 20 over it (`CAR_WHEEL_EYE_LDU`), a ship's helmsman
  // standing (`HELM_EYE_LDU`). The mould's local +Z was read as "behind" until
  // 2026-09-30: true of a 3829 stand set square, but 42639's 16091 (a
  // reinforced 2L wheel, turned so its local Z runs ACROSS the car) put the
  // driver 30 LDU to one side, off the car's centre line and against its door.
  const aft = frame.isXLongitudinal ? [-frame.forwardSign, 0] : [0, -frame.forwardSign];
  const wheelEye = (w: ParsedBrick): Vec3 => {
    const e = isShipWheel(w.part, desc(w)) ? HELM_EYE_LDU : CAR_WHEEL_EYE_LDU;
    return [w.x + aft[0]! * e.aft, w.y - e.up, w.z + aft[1]! * e.aft];
  };
  // The WHEEL itself over the keel, not only its eye: 60221's scooter wheel sits 5.6 LDU under the
  // hull's bottom and its eye 20 over it cleared the keel once the eye stopped following the
  // wheel's tilted axes (2026-09-30), seating the driver in the stowed scooter again.
  const wheels = placed.filter(b => isSteering(b.part, desc(b)) && aboveKeel([b.x, b.y, b.z]) && aboveKeel(wheelEye(b)));

  // 1. A figure in the vehicle: a whole one (a bust - 10365's figurehead - is
  //    decoration), inside the footprint, feet above the floor. With a wheel,
  //    only the figure AT it drives; a wheel nobody is at is the driver's
  //    place itself (a passenger figure does not take the controls). With no
  //    wheel, a figure the source SAT down before one standing, at the driving end.
  const figures = groupFigures(placed, meshes);
  const insideX0 = minX + frame.spanX * 0.08, insideX1 = maxX - frame.spanX * 0.08, insideZ0 = minZ + frame.spanZ * 0.08, insideZ1 = maxZ - frame.spanZ * 0.08;
  const legged = (f: { parts: number[] }): boolean => {
    const system = figureAnchor(f.parts.map(i => placed[i]!), meshes)?.system ?? 'minifig';
    return f.parts.some(i => { const slot = classifyFigurePart(system, placed[i]!.part, desc(placed[i]!)); return slot === 'hips' || slot === 'hips_legs' || slot === 'legs' || slot === 'leg_right' || slot === 'leg_left'; });
  };
  const seatedFigures = figures.filter(f => { const t = placed[f.torso]!; return t.x >= insideX0 && t.x <= insideX1 && t.z >= insideZ0 && t.z <= insideZ1 && t.y + 72 < maxY - 8 && legged(f) && aboveKeel([t.x, t.y, t.z]); });
  const reach = (b: { x: number; z: number }): number => wheels.length ? Math.min(...wheels.map(w => flat(w, b))) : Infinity;
  const figureDriver = wheels.length
    ? seatedFigures.filter(f => reach(placed[f.torso]!) <= DRIVER_REACH_LDU).reduce<typeof seatedFigures[number] | undefined>((a, b) => !a || reach(placed[b.torso]!) < reach(placed[a.torso]!) ? b : a, undefined)
    : seatedFigures.length ? (() => {
      const sitting = seatedFigures.filter(f => seatedFigure(f.parts.map(i => placed[i]!), meshes));
      return driverEnd(sitting.length ? sitting : seatedFigures, f => along(placed[f.torso]!));
    })() : undefined;
  if (figureDriver) {
    const torso = placed[figureDriver.torso]!;
    return { source: 'seated-figure', eyeLdu: local(torso, [0, -11, 0]), detail: `${seatedFigures.length} seated figure${seatedFigures.length === 1 ? '' : 's'}; driver torso ${cleanPartId(torso.part)} at ${Math.round(torso.x)}, ${Math.round(torso.y)}, ${Math.round(torso.z)}`, driverParts: figureDriver.parts, evidenceParts: figureDriver.parts };
  }
  // 2. Seat moulds: the one nearest a wheel, else - with no wheel - the one at the driving end.
  //    A ship's wheel is steered STANDING, so a seat mould away from the helm
  //    (10365's cabin chairs, 2.6 blocks aft of it) is not its helmsman's; a
  //    car's steering wheel keeps its nearest seat however far (75397's pilot
  //    seat is 6 blocks from its wheel, and the wheel's own spot is solid).
  const seats = placed.filter(b => isSeat(b.part, desc(b)) && aboveKeel(local(b, [0, -51, 0])));
  const helmOnly = wheels.length > 0 && wheels.every(w => isShipWheel(w.part, desc(w)));
  const seat = wheels.length
    ? seats.filter(b => !helmOnly || reach(b) <= DRIVER_REACH_LDU).reduce<ParsedBrick | undefined>((a, b) => !a || reach(b) < reach(a) ? b : a, undefined)
    : seats.length ? driverEnd(seats, along) : undefined;
  if (seat) {
    return { source: 'seat-parts', eyeLdu: local(seat, [0, -51, 0]), detail: `${seats.length} seat${seats.length === 1 ? '' : 's'}; ${cleanPartId(seat.part)} at ${Math.round(seat.x)}, ${Math.round(seat.y)}, ${Math.round(seat.z)}`, driverParts: [], evidenceParts: [placed.indexOf(seat)] };
  }
  // 3. A steering wheel or a ship's wheel nobody sits at: the driver's place is at it.
  if (wheels.length) {
    const w = driverEnd(wheels, along);
    return { source: 'steering-wheel', eyeLdu: wheelEye(w), detail: `${cleanPartId(w.part)} at ${Math.round(w.x)}, ${Math.round(w.y)}, ${Math.round(w.z)}`, driverParts: [], evidenceParts: [placed.indexOf(w)] };
  }
  // 4-5. Glass: the largest canopy mould, else the largest translucent part that is big enough to be glass.
  const boundsCentre = (b: ParsedBrick): { centre: Vec3; size: Vec3; volume: number } | null => {
    const m = meshes.get(b.part);
    if (!m || !m.triangles.length) return null;
    const box = aabbOfCorners(cornersOf(m.bounds.min, m.bounds.max).map(v => local(b, v)));
    const size: Vec3 = [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]];
    return { centre: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2], size, volume: size[0] * size[1] * size[2] };
  };
  const largest = (list: ParsedBrick[]): { brick: ParsedBrick; centre: Vec3 } | null => {
    let best: { brick: ParsedBrick; centre: Vec3; volume: number } | null = null;
    for (const b of list) { const c = boundsCentre(b); if (c && (!best || c.volume > best.volume)) best = { brick: b, centre: c.centre, volume: c.volume }; }
    return best;
  };
  // Glass lying loose beside the vehicle (a spare windscreen, a display piece: a connected group of a few parts
  // that touches nothing of the vehicle) is no cockpit: 7345's largest canopy mould stood 4.5 blocks to one side
  // of its chopper over nothing drawn, and seated the driver in the air there (census 2026-11-06, VEH-20).
  const onVehicle = (() => {
    const boxes = placed.map(b => { const c = boundsCentre(b); return c ? { min: [c.centre[0] - c.size[0] / 2, c.centre[1] - c.size[1] / 2, c.centre[2] - c.size[2] / 2] as Vec3, max: [c.centre[0] + c.size[0] / 2, c.centre[1] + c.size[1] / 2, c.centre[2] + c.size[2] / 2] as Vec3 } : { min: [b.x, b.y, b.z] as Vec3, max: [b.x, b.y, b.z] as Vec3 }; });
    const keep = new Set<ParsedBrick>(), loose = Math.max(LOOSE_GLASS_GROUP.parts, placed.length * LOOSE_GLASS_GROUP.share);
    for (const cluster of connectedClusters(boxes)) if (cluster.length > loose) for (const i of cluster) keep.add(placed[i]!);
    // A model of loose groups only (nothing passes the size) keeps every part: there is nothing to tell apart.
    return keep.size ? (b: ParsedBrick): boolean => keep.has(b) : (): boolean => true;
  })();
  const canopy = largest(placed.filter(b => isCanopyMould(b.part, desc(b)) && onVehicle(b)));
  if (canopy) return { source: 'canopy-parts', eyeLdu: canopy.centre, detail: `${cleanPartId(canopy.brick.part)} at ${Math.round(canopy.brick.x)}, ${Math.round(canopy.brick.y)}, ${Math.round(canopy.brick.z)}`, driverParts: [], evidenceParts: [placed.indexOf(canopy.brick)] };
  const glass = largest(placed.filter(b => {
    if (resolveLdrawEntityMaterial(b.color).alpha >= 1 || !onVehicle(b)) return false;
    // Clear parts that are not glass: 42172's trans-clear "Technic Engine
    // Cylinder Head" pistons won this rule and seated the driver in the engine
    // bay behind the cockpit (Saga 2026-09-26: the cockpit view was the dark
    // inside of the engine).
    if (NOT_GLASS.test(desc(b).replace(/^[~=_]+\s*/, ''))) return false;
    const c = boundsCentre(b);
    return !!c && [...c.size].sort((p, q) => q - p)[1]! >= 30;
  }));
  if (glass) return { source: 'translucent-canopy', eyeLdu: glass.centre, detail: `${cleanPartId(glass.brick.part)} at ${Math.round(glass.brick.x)}, ${Math.round(glass.brick.y)}, ${Math.round(glass.brick.z)}`, driverParts: [], evidenceParts: [placed.indexOf(glass.brick)] };
  // 6. Default forward cabin.
  const eye: Vec3 = frame.isXLongitudinal
    ? [cx + frame.forwardSign * frame.spanX * 0.2, minY + (maxY - minY) * 0.35, cz]
    : [cx, minY + (maxY - minY) * 0.35, cz + frame.forwardSign * frame.spanZ * 0.2];
  return { source: 'default-cabin', eyeLdu: eye, detail: 'no figure, seat, steering wheel or glass found', driverParts: [], evidenceParts: [] };
}

/**
 * What the driver-seat planner was asked and measured for one entity: the planned part boxes, the cubes the pack
 * ships, the question and the plan before and after `replanOnShipped`. A diagnostic: `_playable_ref.ts
 * --seat-fixture=<dir>` writes it as a test fixture (test/fixtures/seats), so a seat the simulator rejects can be
 * reproduced on the REAL boxes without the corpus.
 */
export interface SeatPlanProbe {
  cid: string;
  ask: { eye: Vec3; seat: Vec3; evidence: SeatEvidenceKind };
  planned: readonly BoxBlocks[];
  shipped: readonly BoxBlocks[];
  plan: SeatPlan;
  final: SeatPlan;
}
type SeatEvidenceKind = Parameters<typeof planSeat>[3];
let seatPlanProbe: ((probe: SeatPlanProbe) => void) | undefined;
/** Install (or clear, with undefined) the `SeatPlanProbe` listener; every compiled driver seat reports to it. */
export function setSeatPlanProbe(listener: ((probe: SeatPlanProbe) => void) | undefined): void { seatPlanProbe = listener; }

export async function compileLdrawEntityGeometry(
  cid: string,
  kind: EntityKind,
  bricks: ParsedBrick[],
  options: CompileLdrawEntityOptions = {},
): Promise<CompiledLdrawGeometry> {
  const scale = options.scale ?? BEDROCK_UNITS_PER_LDU;
  const provider = options.partGeometry ?? createPartGeometryProvider();
  // A FIGURE is compiled at `balanced` however fine the pack's quality: a 1 LDU
  // minifig costs 8-13x the cuboids of a 4 LDU one for 0.05-0.09 of six-view
  // silhouette IoU, and cuboids are what the device's whole-add-on memory
  // ceiling is denominated in. See `clampFigureQuality` for the measurements.
  // Vehicles, props and building shells keep the quality the caller asked for.
  const requestedQuality = resolveEntityQuality(options.quality);
  const baseQuality = kind === 'figure' ? clampFigureQuality(requestedQuality) : requestedQuality;
  const figureQualityClamped = baseQuality.microcellLdu !== requestedQuality.microcellLdu
    ? { requestedMicrocellLdu: requestedQuality.microcellLdu, microcellLdu: baseQuality.microcellLdu }
    : undefined;
  // See `CompileLdrawEntityOptions.decomposition`: the per-pack saving is
  // -5.4 % at 2 LDU and -0.8 % at 4 LDU (where one of the three golden models
  // gets worse), so the default follows the grain the compile actually runs at.
  const decomposition: PartDecomposition =
    options.decomposition ?? (baseQuality.microcellLdu <= 2 ? 'best-of' : 'greedy');
  const warnings: string[] = [];

  // A figure is rebuilt on the minifig rig (minifig-rig.ts): canonical pose,
  // the parts a converted source lost supplied, joints for the walk animation.
  // The compile then runs on the canonical figure in its own torso frame.
  // A brick-built creature (FIG-09) compiles on its own rig, assembled by the scene (creature-rig.ts): planted limbs,
  // a swing and a lift hinge at every hip, its origin on the ground under its body's axis, facing LDraw -Z.
  if (kind === 'figure' && !options.rig && options.creature) {
    const c = options.creature;
    // `rig` is set, so the inner compile takes the rigged path below, not this branch again.
    const inner = await compileLdrawEntityGeometry(cid, 'figure', c.bricks, {
      ...options, partGeometry: provider, rig: c.rig, frame: ldrawToRenderRotation('-z'), wholeModel: true, originLdu: [0, 0, 0],
    });
    inner.creature = { name: c.name, facingLdu: c.facingLdu, legs: c.legs, gait: planCreatureGait(c.legs, scale), heightLdu: c.heightLdu, footprintRadiusLdu: c.footprintRadiusLdu, hipHeightLdu: c.hipHeightLdu };
    if (c.dropped.length) inner.warnings.push(`${cid}: ${c.dropped.length} part${c.dropped.length === 1 ? '' : 's'} of ${c.name}'s cluster joined to neither body nor limb and stay in the model (${c.dropped.slice(0, 4).join(', ')}).`);
    return inner;
  }
  if (kind === 'figure' && !options.rig) {
    const meshes = new Map<string, LdrawPartMesh | null>();
    await Promise.all([...new Set(bricks.map(b => b.part))].map(async part => { meshes.set(part, await provider.getPartMesh(part)); }));
    if (figureAnchor(bricks, meshes)) {
      const figure = assembleMinifig(bricks, meshes);
      const inner = await compileLdrawEntityGeometry(cid, 'figure', figure.bricks, {
        ...options, partGeometry: provider, rig: figure.rig, frame: ldrawToRenderRotation('-z'), wholeModel: true, figureSlots: figure.slots,
      });
      inner.figure = { facingLdu: figure.facingLdu, synthesized: figure.synthesized, dropped: figure.dropped, system: figure.system };
      inner.diagnostics.minifig = { parts: figure.bricks.length, synthesized: figure.synthesized, dropped: figure.dropped, system: figure.system, ...(figure.reanchoredLdu ? { reanchoredLdu: figure.reanchoredLdu } : {}) };
      if (figure.reanchoredLdu) {
        const o = figure.reanchoredLdu.map(v => Math.round(v * 10) / 10);
        inner.warnings.push(`${cid}: the source placed the ${figure.system} torso ${Math.round(Math.hypot(...figure.reanchoredLdu))} LDU (${o.join(', ')}) away from where its own limbs and head put the shoulders; the figure was rebuilt around the limbs (a converted torso with no alignment row sits at its raw origin).`);
      }
      if (figure.synthesized.length) inner.warnings.push(`${cid}: the source lacked the figure's ${figure.synthesized.join(', ')}; standard moulds were supplied.`);
      if (figure.dropped.length) inner.warnings.push(`${cid}: ${figure.dropped.length} part${figure.dropped.length === 1 ? '' : 's'} of the figure could not be placed on the rig (${figure.dropped.slice(0, 4).join(', ')}).`);
      // Not a failure: a part the minifig rig has no slot for (a mini-doll's
      // head or arms, caught in the same group) is kept where the source put
      // it. Said out loud because it means the group held two figure systems.
      if (figure.bystanders.length) inner.warnings.push(`${cid}: ${figure.bystanders.length} part${figure.bystanders.length === 1 ? '' : 's'} in the figure's group belong to no minifig slot and were left where the source put them (${figure.bystanders.slice(0, 4).join(', ')}).`);
      return inner;
    }
    warnings.push(`${cid}: no torso among the figure's parts; compiled as placed, without joints.`);
  }

  // 0-1. Level the pose, resolve meshes, split the placements into physically
  // connected objects, classify the secondary ones (figures, a service cart,
  // a display stand) and apply the display-stand rules - prepareEntityPlacements.
  const prepared = options.wholeModel || options.rig
    ? await prepareWholeModel(bricks, provider)
    : await prepareEntityPlacements(kind, bricks, provider, { attachLooseProps: options.attachLooseProps });
  const { level, meshes, displayDropped, detached, extras, strandedRepaired, standContinued, orphans } = prepared;
  const inputBricks = bricks;
  bricks = level.bricks;
  let placed = prepared.placed;
  let placedIdx = prepared.placedIdx;
  let uniqueParts = [...new Set(placed.map(b => b.part))];
  const skippedInternalCount = prepared.skippedInternalCount;
  if (displayDropped.placements) warnings.push(`${cid}: ${displayDropped.placements} placement${displayDropped.placements === 1 ? '' : 's'} left out as a display stand (${displayDropped.rule === 'wheel-envelope' ? 'below the wheel line' : 'a small cluster far below the canopy'}).`);
  if (strandedRepaired) warnings.push(`${cid}: ${strandedRepaired} placement${strandedRepaired === 1 ? '' : 's'} were put back after the display-stand drop: leaving them out would have left part of the model hanging in mid-air.`);
  if (standContinued) warnings.push(`${cid}: ${standContinued} placement${standContinued === 1 ? '' : 's'} hanging off the display stand below the hull (its mast) went out with it, so the model stands on its hull, not on a stalk.`);
  if (orphans.clusters && kind !== 'figure') {
    const structure = orphans.subBuilds > 1
      ? `the model is ${orphans.subBuilds} sub-builds standing apart (normal for a set displayed that way)`
      : `${orphans.placements} placement${orphans.placements === 1 ? '' : 's'} in ${orphans.clusters} piece${orphans.clusters === 1 ? '' : 's'} do not touch the rest of the model`;
    const floating = orphans.floatingParts
      ? ` ${orphans.floatingParts} part${orphans.floatingParts === 1 ? '' : 's'} in ${orphans.floatingGroups} piece${orphans.floatingGroups === 1 ? '' : 's'} float more than a stud clear of it${orphans.worstClearanceLdu ? `, up to ${(orphans.worstClearanceLdu / 20).toFixed(1)} studs` : ''} - those are loose in the SOURCE and will look like floating pieces in game (worst: ${orphans.floaters.slice(0, 5).map(describeFloater).join('; ')}; all in diagnostics \`orphans.floaters\`).`
      : ' Nothing floats clear of it.';
    warnings.push(`${cid}: ${structure};${floating}`);
  }
  if (detached.placements) warnings.push(`${cid}: ${detached.placements} placement${detached.placements === 1 ? '' : 's'} in ${detached.groups} separate object${detached.groups === 1 ? '' : 's'} beside the vehicle left out of it (${summariseExtras(extras)}).`);

  // 2. Frame: nose direction → A. The nose is INFERRED from the placements
  //    (driver parts, windscreen lean, tail lights, wheel asymmetry, canopy
  //    position, narrow end) unless the caller fixed it; see vehicle-facing.ts.
  const xs = placed.map(b => b.x), zs = placed.map(b => b.z);
  const spanX = Math.max(...xs) - Math.min(...xs), spanZ = Math.max(...zs) - Math.min(...zs);
  // A figure or prop is not a vehicle: its facing is the caller's (a figure's torso direction), else the convention.
  // An explicit frame (a building shell, a rigged figure) is not a vehicle
  // nose: the caller fixed the whole matrix and nothing is inferred.
  const facing: FacingDecision = options.frame
    ? { nose: '-z', axis: 'z', sign: -1, source: 'explicit', agreement: 1, votes: [] }
    : inferVehicleNose(placed, kind === 'figure' || kind === 'prop' ? 'car' : kind, {
      explicit: options.facing && options.facing !== 'auto' ? options.facing : (kind === 'figure' || kind === 'prop' ? '-z' : undefined),
      meshes,
      isWheel: isWheelPartWith(meshes),
      ...(options.rotorcraft && kind === 'plane' ? { rotorcraft: true } : {}),
    });
  const nose = facing.nose;
  const isXLongitudinal = facing.axis === 'x';
  const forwardSign = facing.sign;
  if (facing.source === 'convention') {
    warnings.push(`${cid}: front/rear direction was not identifiable from the parts; assumed the LDraw convention (nose toward ${nose}). Select an explicit vehicle facing if it drives backward.`);
  } else if (facing.agreement < 0.75) {
    warnings.push(`${cid}: facing evidence disagreed (${Math.round(facing.agreement * 100)}% agreement, chose nose ${nose}: ${facing.votes.map(v => v.signal).join(', ')}). Select an explicit vehicle facing if it drives backward.`);
  }
  const A: Mat3 = options.frame ?? ldrawToRenderRotation(nose);
  const At = transpose(A);
  // The rig's bones, pivots through the frame; every placement's bone by index.
  const rigBoneOf = (i: number): string => options.rig?.boneOf[placedIdx[i]!] ?? 'body';
  const rigParents = new Map<string, string | undefined>();
  for (const b of options.rig?.bones ?? []) rigParents.set(b.name, b.parent);

  // 3. Cockpit: ranked evidence on the PRIMARY object only (see findCockpit).
  //    A seated figure wins; the player then replaces that figure, so its
  //    parts leave the geometry (reported). The old average over every
  //    translucent part put the X-wing's rider under its tail: four engine
  //    glows and a service cart's lamps outvoted the one canopy.
  const cockpit = kind === 'figure' || kind === 'prop'
    ? { source: 'default-cabin' as const, eyeLdu: [0, 0, 0] as Vec3, detail: `${kind}: no rider`, driverParts: [], evidenceParts: [], passengerEyesLdu: [] as Vec3[], passengerParts: [] }
    : findCockpit(placed, meshes, { nose, isXLongitudinal, forwardSign, spanX, spanZ, kind },
      options.extraSeatBricks?.size ? (i => options.extraSeatBricks!.has(inputBricks[placedIdx[i]!]!)) : undefined);
  // Which INPUT placements the seats were read from, before the driver's figure leaves `placed`.
  const seatEvidence: SeatEvidence = {
    driver: cockpit.evidenceParts.map(i => placedIdx[i]!),
    passengers: cockpit.passengerParts.slice(0, MAX_PASSENGER_SEATS).map(i => [placedIdx[i]!]),
    driverPointLdu: unlevelPoint(level.rotation ? { rotation: level.rotation, centre: level.centre } : null, [cockpit.eyeLdu[0], cockpit.eyeLdu[1] + SEATED_EYE_ABOVE_PAN_LDU, cockpit.eyeLdu[2]]),
  };
  let driverFigureRemoved = 0;
  if (cockpit.driverParts.length) {
    const drop = new Set(cockpit.driverParts);
    driverFigureRemoved = drop.size;
    placed = placed.filter((_, i) => !drop.has(i));
    placedIdx = placedIdx.filter((_, i) => !drop.has(i));
    uniqueParts = [...new Set(placed.map(b => b.part))];
    warnings.push(`${cid}: the seated driver figure (${driverFigureRemoved} part${driverFigureRemoved === 1 ? '' : 's'}) was left out of the geometry; the player sits in its place.`);
  }

  // 3b. A driven vehicle's rig (`vehicleRig`): each road wheel on its own bone
  //     at its axle, every bone under `body`. Found on the FINAL placements
  //     (the driver figure is gone), in the levelled LDraw frame.
  const vehicleRig = !!options.vehicleRig && !options.rig && kind !== 'figure' && kind !== 'prop';
  // The vehicle's moving parts (vehicle-parts.ts): each placement of part k on its hinge chain's un-tilt bone, the
  // chain in the LEVELLED frame (a hinge levels with the model: p' = R (p - c) + c, a' = R a).
  const partBoneOf = new Map<number, string>();
  const partRigBones: RigBone[] = [];
  const vehiclePartPlacements: number[] = [];
  if (vehicleRig && options.vehicleParts?.length) {
    const R = level.rotation, c = level.centre;
    const lv = (p: Vec3): Vec3 => { if (!R) return p; const q = apply(R as Mat3, [p[0] - c[0], p[1] - c[1], p[2] - c[2]]); return [q[0] + c[0], q[1] + c[1], q[2] + c[2]]; };
    options.vehicleParts.forEach((part, k) => {
      const names = vehiclePartBones(k);
      let n = 0;
      placed.forEach((_, i) => { if (part.bricks.has(inputBricks[placedIdx[i]!]!)) { partBoneOf.set(i, names.untilt); n++; } });
      vehiclePartPlacements.push(n);
      partRigBones.push(...hingeChain(names, lv(part.pivotLdu), R ? apply(R as Mat3, part.axisLdu) : part.axisLdu, 'body'));
    });
    const lost = vehiclePartPlacements.flatMap((n, k) => (n ? [] : [k]));
    if (lost.length) warnings.push(`${cid}: ${lost.length} moving part${lost.length === 1 ? '' : 's'} (${lost.map(k => `part ${k}`).join(', ')}) left the geometry with their placements (a display stand, a figure or a separate object), so ${lost.length === 1 ? 'it does' : 'they do'} not open.`);
  }
  const wheelBoneOf = new Map<number, string>();
  const wheelPivotsLdu = new Map<string, Vec3>();
  const wheelPlan: Array<{ name: string; radiusLdu: number; parts: number; centre: Vec3 }> = [];
  let wheelPlacements = 0, wheelsRejected = 0;
  if (vehicleRig) {
    const isWheel = isWheelPartWith(meshes);
    const boxes = placed.flatMap((b, i) => {
      // A part that swings (a door, a turnable steering wheel) is never a road wheel.
      if (partBoneOf.has(i) || !isWheel(b)) return [];
      wheelPlacements++;
      const mesh = meshes.get(b.part);
      if (!mesh || mesh.bounds.max[1] - mesh.bounds.min[1] <= 0) { wheelsRejected++; return []; }
      const R: Mat3 = b.rot ?? IDENTITY;
      const box = aabbOfCorners(cornersOf(mesh.bounds.min, mesh.bounds.max).map(v => { const r = apply(R, v); return [r[0] + b.x, r[1] + b.y, r[2] + b.z] as Vec3; }));
      return [{ index: i, min: box.min, max: box.max }];
    });
    const found = vehicleWheelAssemblies(boxes, facing.axis);
    wheelsRejected += found.rejected;
    found.wheels.forEach((w, k) => {
      const name = `wheel_${k}`;
      for (const i of w.indices) wheelBoneOf.set(i, name);
      wheelPivotsLdu.set(name, w.centre);
      wheelPlan.push({ name, radiusLdu: w.radiusLdu, parts: w.indices.length, centre: w.centre });
    });
  }

  // 4. Instantiate prototypes into the render frame (body cuboids first, studs after exposure).
  //    Prototypes are compiled once per (part, grain, hollowness) and shared by
  //    the planning pass and the final pass through this one cache.
  const cache = options.prototypeCache ?? createPrototypeCache();
  const cacheHitsBefore = cache.hits;
  const quality: LegoEntityQuality = { ...baseQuality };
  const protoKey = (mesh: LdrawPartMesh, hollow: boolean, preserveSurface = false): string => `${mesh.partId}|${mesh.resolvedAs}|${hollow ? 'h' : 's'}${preserveSurface ? '|p' : ''}`;
  /** The rig slot of a PLACED index (the caller's slots are parallel to the input bricks). */
  const slotOf = (i: number): MinifigSlot | undefined => options.figureSlots?.[placedIdx[i]!];
  /** Headwear is a thin shell: compile it surface-preserving (see `CompilePrototypeOptions.preserveSurface`). */
  const surfaceOf = (i: number): boolean => slotOf(i) === 'headwear';
  const faceTexturesOn = options.faceTextures !== false;
  // A rigged figure or creature wears every head it holds; elsewhere (a shell, a vehicle, a prop) a head is a
  // figure's only when `groupFigures` puts it in one. A loose plain head is blank in the set (FIG-14).
  const wornHeads = options.rig ? null : figureWornHeads(placed, meshes);
  /** Whether a plain head at this PLACED index may get the default face: a figure wears it, or the source named its print. */
  const defaultFaceAllowed = (i: number): boolean => !wornHeads || wornHeads.has(i) || !!placed[i]!.headPrint;
  const instantiate =(grainOf: (key: string) => number, cullAndMerge: boolean) => {
    const renderCuboids: RenderCuboid[] = [];
    const worldBoxes: WorldBox[] = [];
    const studCandidates: Array<{ brick: number; s: LdrawStud; R: Mat3; t: Vec3; material: LdrawEntityMaterial; bone: string; aligned: boolean }> = [];
    const bones = new Map<string, { pivot: Vec3; rotation?: [number, number, number]; parent?: string }>();
    bones.set('body', { pivot: [0, 0, 0] });
    // A wheel bone holds its parts ALIGNED, authored where they stand (like `body`); only the animation turns it.
    for (const [name, p] of wheelPivotsLdu) bones.set(name, { pivot: apply(A, p), parent: 'body' });
    for (const b of [...(options.rig?.bones ?? []), ...partRigBones]) {
      // A static bone rotation is given in the LDraw frame and goes to the
      // render frame the same way a rotated part's does (M = A R A^T).
      const rotation = b.rotation ? eulerZYX(mul(mul(A, b.rotation as Mat3), At)) : undefined;
      bones.set(b.name, { pivot: apply(A, b.pivotLdu), ...(rotation ? { rotation } : {}), ...(b.parent ? { parent: b.parent } : {}) });
    }
    const aabbFallback = new Map<string, { count: number; reason: string }>();
    const perPart = new Map<string, { placements: number; cubesEach: number; microcellLdu: number }>();
    let rotatedBoneCount = 0;
    let unresolvedCount = 0;
    let defaultFaces = 0;
    let facePrinted = 0, faceArtCount = 0, faceDefault = 0;
    /** Face decals (render frame), kept apart from `renderCuboids` so no carve, cull or merge touches them. */
    const faceDecalCuboids: RenderCuboid[] = [];
    /** Sloped-face skins (FID-10), turned cubes added after the cull and the merge, as the stud facets are. */
    const skinCuboids: RenderCuboid[] = [];
    /** `renderCuboids` index range each placement's body cuboids occupy (for the head carve). */
    const cuboidRange: Array<[number, number]> = [];

    placed.forEach((b, brickIndex) => {
      let faceDecal: TexturedHeadFace | null = null;
      const mesh = meshes.get(b.part) ?? null;
      const material = resolveLdrawEntityMaterial(b.color);
      const rawR: Mat3 = b.rot ?? IDENTITY;
      const t: Vec3 = [b.x, b.y, b.z];
      const rawM = mul(mul(A, rawR), At);
      // Float noise in converted sources (`0.9983`) is snapped to the exact
      // permutation; a real rotation keeps its matrix and gets a bone.
      const snapped = snapSignedPermutation(rawM, 0.01);
      const aligned = snapped !== null;
      const M: Mat3 = snapped ?? rawM;
      const R: Mat3 = snapped ? mul(mul(At, snapped), A) : rawR;
      let bone = partBoneOf.get(brickIndex) ?? wheelBoneOf.get(brickIndex) ?? rigBoneOf(brickIndex);
      if (!aligned) {
        // A rotated part under a rig bone is that bone's child, so it turns with it
        // (a vehicle's rotated parts hang under `body` too, so the body lean carries them).
        const parent = bone === 'body' && !options.rig && !vehicleRig ? undefined : bone;
        bone = `r${brickIndex}`;
        const [ea, eb, ec] = eulerZYX(M);
        bones.set(bone, { pivot: apply(A, t), rotation: [ea, eb, ec], ...(parent ? { parent } : {}) });
        rotatedBoneCount++;
      }

      let proto: CompiledPartPrototype;
      if (!mesh) {
        // Explicit, diagnosed fallback: the dims table's box.
        unresolvedCount++;
        // Dims are in NAME order ("2 x 4": 2 wide along Z, 4 long along X).
        const [sW, sH, sL] = getPartDims(b.part);
        const hw = sL * 10, h = sH * 8, hl = sW * 10;
        proto = {
          partId: cleanPartId(b.part), cuboids: [{ min: [-hw, -h, -hl], max: [hw, 0, hl], color: 16 }], studs: [],
          source: 'aabb-fallback', boundsLdu: { min: [-hw, -h, -hl], max: [hw, 0, hl] }, microcellLdu: quality.microcellLdu, hollow: false,
          metrics: { solidCells: 0, aabbCells: 0, fill: 1, coarsened: 0 },
        };
        const entry = aabbFallback.get(proto.partId) ?? { count: 0, reason: 'no geometry resolved' };
        entry.count++;
        aabbFallback.set(proto.partId, entry);
      } else {
        const hollow = material.alpha < 1;
        const preserveSurface = surfaceOf(brickIndex);
        proto = cache.get(mesh, { ...quality, microcellLdu: grainOf(protoKey(mesh, hollow, preserveSurface)) }, { hollow, decomposition, preserveSurface });
        if (proto.source === 'aabb-fallback') {
          const entry = aabbFallback.get(proto.partId) ?? { count: 0, reason: `over ${quality.maxPartCubes} cuboids after coarsening` };
          entry.count++;
          aabbFallback.set(proto.partId, entry);
        }
        // A head's face: its print (or seeded face art) as a texture on one
        // decal cube; failing that, a plain head gets the default face in
        // cuboids, in an ink that reads on ITS skin.
        const face = faceTexturesOn && isHeadPart(b.part, mesh.description)
          // A rotated part's cuboids are authored unrotated in its own bone,
          // so its face looks out along A·(−Z); an aligned one along A·R·(−Z).
          ? texturedHeadFace(b.part, mesh, proto, aligned ? mul(A, R) : A, b.headPrint, defaultFaceAllowed(brickIndex))
          : null;
        if (face) {
          proto = face.proto;
          faceDecal = face;
          if (face.source === 'printed') facePrinted++; else if (face.source === 'art') faceArtCount++; else faceDefault++;
        } else if (isPlainHead(b.part, mesh) && defaultFaceAllowed(brickIndex)) {
          const decals = faceDecals(proto, material);
          if (decals.length) { proto = { ...proto, cuboids: [...proto.cuboids, ...decals] }; defaultFaces++; }
        }
      }

      const pp = perPart.get(proto.partId) ?? { placements: 0, cubesEach: proto.cuboids.length, microcellLdu: proto.microcellLdu };
      pp.placements++;
      perPart.set(proto.partId, pp);
      cuboidRange[brickIndex] = [renderCuboids.length, renderCuboids.length + proto.cuboids.length];
      for (const c of proto.cuboids as PartCuboid[]) {
        const cubeMaterial = c.color === 16 && options.inheritMaterialId ? resolveLdrawEntityMaterial(16)
          : c.color === 16 ? material : resolveLdrawEntityMaterial(c.color);
        // World LDraw box (for stud exposure): exact for aligned parts, the OBB's AABB otherwise.
        const world = aabbOfCorners(cornersOf(c.min, c.max).map(v => { const r = apply(R, v); return [r[0] + t[0], r[1] + t[1], r[2] + t[2]] as Vec3; }));
        worldBoxes.push(aligned ? { ...world, brick: brickIndex } : { ...world, brick: brickIndex, obb: { R: [...R], t: [...t] as Vec3, min: [...c.min] as Vec3, max: [...c.max] as Vec3 } });
        if (aligned) {
          const rb = aabbOfCorners(cornersOf(world.min, world.max).map(v => apply(A, v)));
          renderCuboids.push({ ...rb, material: cubeMaterial, bone, aligned: true });
        } else {
          // Unrotated box at the brick's origin; the bone's rotation about that pivot places it.
          const at = apply(A, t);
          const local = aabbOfCorners(cornersOf(c.min, c.max).map(v => apply(A, v)));
          renderCuboids.push({
            min: [local.min[0] + at[0], local.min[1] + at[1], local.min[2] + at[2]],
            max: [local.max[0] + at[0], local.max[1] + at[1], local.max[2] + at[2]],
            material: cubeMaterial, bone, aligned: false,
            drawn: aabbOfCorners(cornersOf(world.min, world.max).map(v => apply(A, v))),
          });
        }
      }
      // Flat sloped faces (FID-10): each skin is a box turned onto the face's plane, carried by its own per-cube
      // rotation about its centre exactly as a stud facet is. A mirrored placement (det -1) has no proper rotation
      // to write, so it keeps its steps.
      if (proto.skins?.length && det3(R) > 0) {
        for (const s of proto.skins) {
          const skinMaterial = s.color === 16 && options.inheritMaterialId ? resolveLdrawEntityMaterial(16)
            : s.color === 16 ? material : resolveLdrawEntityMaterial(s.color);
          skinCuboids.push(skinRenderCuboid(s, A, R, t, aligned, bone, skinMaterial));
        }
      }
      if (faceDecal) {
        // Each decal goes through the same transform as the head's own cuboids.
        for (const { decal, oriented } of faceDecal.tiles) {
          if (aligned) {
            const world = aabbOfCorners(cornersOf(decal.min, decal.max).map(v => { const r = apply(R, v); return [r[0] + t[0], r[1] + t[1], r[2] + t[2]] as Vec3; }));
            const rb = aabbOfCorners(cornersOf(world.min, world.max).map(v => apply(A, v)));
            faceDecalCuboids.push({ ...rb, material, bone, aligned: true, face: oriented });
          } else {
            const at = apply(A, t);
            const local = aabbOfCorners(cornersOf(decal.min, decal.max).map(v => apply(A, v)));
            faceDecalCuboids.push({
              min: [local.min[0] + at[0], local.min[1] + at[1], local.min[2] + at[2]],
              max: [local.max[0] + at[0], local.max[1] + at[1], local.max[2] + at[2]],
              material, bone, aligned: false, face: oriented,
            });
          }
        }
      }
      // A stud is the part's own colour: under `inheritMaterialId` that is the
      // inherited 16, like the part's own colour-16 cuboids. Taking the
      // placement colour made every creator head's top stud a fixed red print
      // layer (the library is compiled in a placeholder colour; Saga 2026-09-26).
      const studMaterial = options.inheritMaterialId ? resolveLdrawEntityMaterial(16) : material;
      for (const s of proto.studs) studCandidates.push({ brick: brickIndex, s, R, t, material: studMaterial, bone, aligned });
    });

    // Headwear carves the head: a head cell that shares space with its hair
    // is never visible, and where the two surfaces coincide the game draws
    // both and the skin shows through the hair as stripes. Aligned cuboids
    // only (a rotated hair rides its own child bone, whose cuboids are stored
    // unrotated); `worldBoxes` is rebuilt in step so the indices stay paired.
    let headCubesCarved = 0;
    const headIdx = placed.map((_, i) => i).filter(i => slotOf(i) === 'head' && cuboidRange[i]);
    const wearIdx = placed.map((_, i) => i).filter(i => slotOf(i) === 'headwear' && cuboidRange[i]);
    if (headIdx.length && wearIdx.length) {
      const cutters = wearIdx.flatMap(i => { const [s, e] = cuboidRange[i]!; return renderCuboids.slice(s, e).filter(c => c.aligned); });
      const carved: RenderCuboid[] = [], carvedWorld: WorldBox[] = [];
      const headRanges = headIdx.map(i => cuboidRange[i]!);
      renderCuboids.forEach((c, k) => {
        const range = headRanges.find(([s, e]) => k >= s && k < e);
        if (!range || !c.aligned) { carved.push(c); carvedWorld.push(worldBoxes[k]!); return; }
        let pieces: Array<{ min: Vec3; max: Vec3 }> = [{ min: c.min, max: c.max }];
        for (const cut of cutters) pieces = pieces.flatMap(p => subtractBox(p, cut));
        if (pieces.length === 1 && pieces[0] && pieces[0].min === c.min) { carved.push(c); carvedWorld.push(worldBoxes[k]!); return; }
        headCubesCarved++;
        for (const p of pieces) {
          carved.push({ ...c, min: p.min, max: p.max });
          carvedWorld.push({ ...aabbOfCorners(cornersOf(p.min, p.max).map(v => apply(At, v))), brick: worldBoxes[k]!.brick });
        }
      });
      renderCuboids.length = 0; renderCuboids.push(...carved);
      worldBoxes.length = 0; worldBoxes.push(...carvedWorld);
    }

    const heaviestParts = [...perPart].map(([part, v]) => ({ part, placements: v.placements, cubesEach: v.cubesEach, microcellLdu: v.microcellLdu, cubes: v.placements * v.cubesEach }))
      .sort((a, b) => b.cubes - a.cubes || a.part.localeCompare(b.part)).slice(0, 12);
    // The finest grain any placed part was compiled at (what the prototype SHIPPED, which can be coarser than asked):
    // every face of the entity lies on a plane of some part's grain, so the coplanar push is sized under it.
    let finestMicrocellLdu = Infinity;
    for (const v of perPart.values()) if (v.microcellLdu > 0 && v.microcellLdu < finestMicrocellLdu) finestMicrocellLdu = v.microcellLdu;
    if (!cullAndMerge) {
      // The planning pass: only the world boxes and stud candidates are needed
      // (for the stud reserve), so the cull and the merge are skipped.
      const cullPlan: HiddenCullPlan = { hidden: new Set(), cellLdu: 0, requestedCellLdu: 0, gridCells: 0, coarsened: false, skipped: false };
      return { renderCuboids, worldBoxes, studCandidates, bones, aabbFallback, rotatedBoneCount, unresolvedCount, hiddenCubesCulled: 0, cullPlan, mergedCubes: 0, heaviestParts, defaultFaces, headCubesCarved, faceDecalCuboids, facePrinted, faceArtCount, faceDefault, finestMicrocellLdu, skinCubeCount: 0 };
    }

    // Buried cuboids cost budget and draw calls for nothing: cull them. The
    // occupancy is sampled in the render frame, where aligned boxes are exact;
    // a rotated bone's cuboid is stored unrotated at its pivot, so its render
    // AABB here is not its world box — it is tested with the world AABB instead.
    // On a rig every animated bone is its own group (see cullHiddenCuboids); a
    // rotated part's `r<i>` bone belongs to the rig bone it hangs from.
    const rigidGroupOf = (bone: string): string => {
      let b = bone;
      for (let guard = 0; /^r\d+$/.test(b) && guard < 64; guard++) { const parent = bones.get(b)?.parent; if (!parent) break; b = parent; }
      return b;
    };
    // A vehicle's moving parts swing away from the body: each is its own group, as a figure's limbs are.
    const grouped = !!options.rig || partBoneOf.size > 0;
    const forCull = renderCuboids.map((c, i) => ({
      ...(c.aligned
        ? { min: c.min, max: c.max, translucent: c.material.alpha < 1, aligned: true }
        : { ...(() => { const wb = worldBoxes[i]!; return aabbOfCorners(cornersOf(wb.min, wb.max).map(v => apply(A, v))); })(), translucent: c.material.alpha < 1, aligned: false }),
      ...(grouped ? { group: rigidGroupOf(c.bone) } : {}),
    }));
    // Over the 40 M-cell budget the cell is COARSENED (up to 12 LDU), not the
    // cull abandoned - see cullHiddenCuboidsWithinBudget.
    const cullPlan = cullHiddenCuboidsWithinBudget(forCull, Math.min(4, quality.microcellLdu));
    const hidden = cullPlan.hidden;
    const visibleCuboids = hidden.size ? renderCuboids.filter((_, i) => !hidden.has(i)) : renderCuboids;
    // Lossless: same-colour face-adjacent body boxes become one (see mergeAlignedCuboids).
    const mergedResult = mergeAlignedCuboids(visibleCuboids);
    // The skins lie over the steps they cover; the cull and the merge never see them (a turned cube has no cell).
    mergedResult.cuboids.push(...skinCuboids);

    return { renderCuboids: mergedResult.cuboids, worldBoxes, studCandidates, bones, aabbFallback, rotatedBoneCount, unresolvedCount, hiddenCubesCulled: hidden.size, cullPlan, mergedCubes: mergedResult.merged, heaviestParts, defaultFaces, headCubesCarved, faceDecalCuboids, facePrinted, faceArtCount, faceDefault, finestMicrocellLdu, skinCubeCount: skinCuboids.length };
  };

  // 5. Exposed studs: a stud whose top is inside another part's box is covered.
  interface ExposedStud { centre: Vec3; up: Vec3; radius: number; height: number; material: LdrawEntityMaterial; bone: string }
  const findExposedStuds = (worldBoxes: WorldBox[], studCandidates: Array<{ brick: number; s: LdrawStud; R: Mat3; t: Vec3; material: LdrawEntityMaterial; bone: string; aligned: boolean }>): ExposedStud[] => {
    const CELL = 40;
    const hash = new Map<string, WorldBox[]>();
    const keyOf = (x: number, y: number, z: number): string => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
    for (const wb of worldBoxes) {
      for (let x = Math.floor(wb.min[0] / CELL); x <= Math.floor(wb.max[0] / CELL); x++)
        for (let y = Math.floor(wb.min[1] / CELL); y <= Math.floor(wb.max[1] / CELL); y++)
          for (let z = Math.floor(wb.min[2] / CELL); z <= Math.floor(wb.max[2] / CELL); z++) {
            const k = `${x},${y},${z}`;
            const list = hash.get(k);
            if (list) list.push(wb); else hash.set(k, [wb]);
          }
    }
    const covered = (p: Vec3, ownBrick: number): boolean => {
      const list = hash.get(keyOf(p[0], p[1], p[2]));
      if (!list) return false;
      for (const wb of list) {
        if (wb.brick === ownBrick) continue;
        if (p[0] > wb.min[0] + 0.5 && p[0] < wb.max[0] - 0.5 && p[1] > wb.min[1] + 0.5 && p[1] < wb.max[1] - 0.5 && p[2] > wb.min[2] + 0.5 && p[2] < wb.max[2] - 0.5) return true;
      }
      return false;
    };
    const exposed: ExposedStud[] = [];
    for (const cand of studCandidates) {
      const { s, R, t, brick, material, bone, aligned } = cand;
      const centerW = apply(R, s.center);
      const upW = apply(R, s.up);
      const probe: Vec3 = [
        centerW[0] + t[0] + upW[0] * (s.height + 2), centerW[1] + t[1] + upW[1] * (s.height + 2), centerW[2] + t[2] + upW[2] * (s.height + 2),
      ];
      if (covered(probe, brick)) continue;
      // An ALIGNED part's cuboids are authored where they stand in whatever bone
      // holds them - `body`, a wheel, or a rig bone (a door leaf's `ix_untilt`,
      // a figure's limbs) - so its studs are too. Only a turned part has its own
      // `r<i>` bone and is authored unrotated. Keyed on the bone name, the rig
      // case took the unrotated branch: 60616a's handle studs on a leaf turned
      // 180 degrees drew 0.9 block past its free edge (10326, 2026-09-30); a
      // symmetric layout (a head's stud, a hip's pair) hid the same error.
      if (aligned) {
        // Render frame: the stud's base centre and axis through the placement.
        exposed.push({ centre: apply(A, [centerW[0] + t[0], centerW[1] + t[1], centerW[2] + t[2]]), up: apply(A, upW), radius: s.radius, height: s.height, material, bone });
      } else {
        // Rotated bone: the cube is authored unrotated at the brick origin; the bone's rotation places it.
        const at = apply(A, t), c = apply(A, s.center);
        exposed.push({ centre: [c[0] + at[0], c[1] + at[1], c[2] + at[2]], up: apply(A, s.up), radius: s.radius, height: s.height, material, bone });
      }
    }
    return exposed;
  };

  // Whole-model budget, spent PER PART where it shows (planPartGrains): every
  // part starts at the requested grain and, while the model is over budget,
  // the part whose next coarser grain loses the least silhouette per cuboid
  // saved is coarsened - never the whole model at once.
  //
  // The studs' share of `maxModelCubes` is reserved before the body is
  // planned, from the exposed-stud count of a draft instantiation at the
  // requested grain. That count FALLS as parts coarsen (a stud seen through a
  // Technic hole is covered once the hole closes: 10303 exposes 2,616 studs at
  // 2 LDU and 1,280 after its balanced plan), so the reserve is re-measured on
  // the planned model and the body re-planned with what the studs gave back,
  // until the two agree within 1 % of the budget or the loop has run three
  // times. Every pass reuses the prototype cache; only the instancing repeats.
  const requestedFacets = Math.max(1, Math.round(quality.studFacets));
  const planParts = new Map<string, GrainPlanPart>();
  const pinned = new Map<string, number>();
  placed.forEach((b, i) => {
    const mesh = meshes.get(b.part);
    if (!mesh) return;
    const hollow = resolveLdrawEntityMaterial(b.color).alpha < 1;
    const preserveSurface = surfaceOf(i);
    const key = protoKey(mesh, hollow, preserveSurface);
    const entry = planParts.get(key);
    if (entry) entry.placements++; else planParts.set(key, { key, mesh, placements: 1, hollow, preserveSurface });
    if (options.pinGrain?.parts(b.part)) pinned.set(key, options.pinGrain.ldu);
  });
  const studReserveOf = (r: ReturnType<typeof instantiate>): number => Math.min(quality.maxStudCubes, findExposedStuds(r.worldBoxes, r.studCandidates).length * requestedFacets);
  // A given plan (a lift's re-compile, `options.grainPlan`) is used as it is: no draft, no planning, no reserve loop.
  const draft = options.grainPlan ? null : instantiate(() => quality.microcellLdu, false);
  let studReserve = draft ? studReserveOf(draft) : 0;
  let plan = options.grainPlan ?? planPartGrains([...planParts.values()], quality, cache, { decomposition, budget: Math.max(0, quality.maxModelCubes - studReserve), fixedCuboids: draft!.unresolvedCount, pinned });
  let built = instantiate(key => plan.grains.get(key) ?? quality.microcellLdu, true);
  for (let pass = 1; draft && pass < 3 && plan.summary.partsCoarsened; pass++) {
    const measured = studReserveOf(built);
    if (studReserve - measured <= quality.maxModelCubes * 0.01) break;
    studReserve = measured;
    plan = planPartGrains([...planParts.values()], quality, cache, { decomposition, budget: Math.max(0, quality.maxModelCubes - studReserve), fixedCuboids: draft.unresolvedCount, pinned });
    built = instantiate(key => plan.grains.get(key) ?? quality.microcellLdu, true);
  }
  options.onGrainPlan?.(plan);
  const grainPlan = plan.summary;
  if (grainPlan.pinnedParts) {
    warnings.push(`${cid}: ${grainPlan.pinnedPlacements} placement${grainPlan.pinnedPlacements === 1 ? '' : 's'} of ${grainPlan.pinnedParts} pinned part${grainPlan.pinnedParts === 1 ? '' : 's'} kept at ${options.pinGrain!.ldu} LDU or finer, ${grainPlan.pinnedExtraCuboids} cuboids over the ${quality.maxModelCubes}-cuboid budget.`);
  }
  if (!grainPlan.fits) {
    warnings.push(`${cid}: ${built.renderCuboids.length} cuboids exceed the ${quality.maxModelCubes} budget even with every part at ${grainPlan.coarsestMicrocellLdu} LDU; the pack keeps them all, expect a heavy entity.`);
  } else if (grainPlan.partsCoarsened) {
    warnings.push(`${cid}: ${grainPlan.placementsCoarsened} placement${grainPlan.placementsCoarsened === 1 ? '' : 's'} of ${grainPlan.partsCoarsened} part${grainPlan.partsCoarsened === 1 ? '' : 's'} compiled coarser than ${grainPlan.requestedMicrocellLdu} LDU to fit the ${quality.maxModelCubes}-cuboid budget (silhouette fidelity ${grainPlan.fidelity} against ${grainPlan.fidelityAtRequested} at full grain); the other ${grainPlan.placementsAtGrain[grainPlan.requestedMicrocellLdu] ?? 0} keep ${grainPlan.requestedMicrocellLdu} LDU.`);
  }
  const { renderCuboids, worldBoxes, studCandidates, bones, aabbFallback, rotatedBoneCount, hiddenCubesCulled, cullPlan, mergedCubes, heaviestParts, defaultFaces, headCubesCarved, faceDecalCuboids, facePrinted, faceArtCount, faceDefault, skinCubeCount } = built;
  if (cullPlan.skipped) {
    warnings.push(`${cid}: buried-cuboid culling was skipped - the model spans ${Math.round(Math.cbrt(cullPlan.gridCells))} cells a side even at ${cullPlan.cellLdu} LDU, over the ${CULL_GRID_CELL_BUDGET / 1_000_000} M-cell occupancy budget; a few hundred never-visible cuboids ship with it.`);
  }
  let studCubeCount = 0, studsOmitted = 0;
  const exposedStuds = findExposedStuds(worldBoxes, studCandidates);
  /**
   * A stud is a cylinder; Bedrock only has cuboids. One axis-aligned box reads
   * as a square peg, so a stud is emitted as `facets` equal rectangles fanned
   * about its axis (k·180°/facets), each spanning the disc's diameter with its
   * corners ON the circle (half-length r·cos(π/2N), half-width r·sin(π/2N)):
   * four give a 16-sided outline within 8 % of the true radius. The tops are
   * coplanar and share one flat tile, so the overlap cannot z-fight visibly.
   */
  const studCuboids = (st: ExposedStud, facets: number): RenderCuboid[] => {
    const u = st.up;
    const axis = Math.abs(u[1]) >= Math.abs(u[0]) && Math.abs(u[1]) >= Math.abs(u[2]) ? 1 : (Math.abs(u[0]) >= Math.abs(u[2]) ? 0 : 2);
    const sign = u[axis]! >= 0 ? 1 : -1;
    const a1 = (axis + 1) % 3, a2 = (axis + 2) % 3;
    const box = (h1: number, h2: number): { min: Vec3; max: Vec3 } => {
      const min: Vec3 = [0, 0, 0], max: Vec3 = [0, 0, 0];
      min[a1] = st.centre[a1]! - h1; max[a1] = st.centre[a1]! + h1;
      min[a2] = st.centre[a2]! - h2; max[a2] = st.centre[a2]! + h2;
      min[axis] = sign > 0 ? st.centre[axis]! : st.centre[axis]! - st.height;
      max[axis] = sign > 0 ? st.centre[axis]! + st.height : st.centre[axis]!;
      return { min, max };
    };
    if (facets <= 1) {
      // Square peg: the cylinder's AABB. It used to take the atlas's stud-top
      // tile on its up face; under box UV a cube carries one flat colour, so
      // the disc is gone and `studTopTilesDropped` reports it.
      return [{ ...box(st.radius, st.radius), material: st.material, bone: st.bone, studTop: true }];
    }
    const hl = st.radius * Math.cos(Math.PI / (2 * facets)), hw = st.radius * Math.sin(Math.PI / (2 * facets));
    const out: RenderCuboid[] = [];
    for (let k = 0; k < facets; k++) {
      const rotation: [number, number, number] = [0, 0, 0];
      rotation[axis] = k * 180 / facets;
      out.push({ ...box(hl, hw), material: st.material, bone: st.bone, ...(k === 0 ? {} : { rotation, pivot: [...st.centre] as Vec3 }) });
    }
    return out;
  };
  // Facets are the first detail traded for budget: 4 → 3 → 1 → none.
  // A pinned part's extra cuboids sit OVER the budget (`planPartGrains` `pinned`), so they are not the studs'
  // to pay: counted against the allowance, 10303's smooth track took all 1,290 studs (FID-02, 2026-10-27).
  // The sloped-face skins (FID-10) sit OVER the budget like a pinned part's extra cuboids: they are not the studs' to
  // pay, or every slope would square off the studs beside it.
  // TODO(skin-budget): the skins are not planned into `maxModelCubes`; the pack's total grows by `skinCubeCount`.
  const studBudget = Math.min(quality.maxStudCubes, Math.max(0, quality.maxModelCubes + grainPlan.pinnedExtraCuboids + skinCubeCount - renderCuboids.length));
  let studFacets = 0;
  for (const facets of [requestedFacets, 3, 1]) {
    if (facets > requestedFacets) continue;
    if (exposedStuds.length * facets <= studBudget) { studFacets = facets; break; }
  }
  if (exposedStuds.length && studFacets === 0) {
    studsOmitted = exposedStuds.length;
    warnings.push(`${cid}: ${exposedStuds.length} exposed studs exceed the stud budget (${studBudget}); studs omitted.`);
  } else {
    for (const st of exposedStuds) renderCuboids.push(...studCuboids(st, studFacets));
    studCubeCount = exposedStuds.length * studFacets;
  }

  // 6. Recentre: true geometric bounds in the render frame (floor at y = 0).
  // The VERTICAL bounds are what is DRAWN: a rotated bone's cuboid is stored
  // unrotated at its pivot (`drawn` holds where it appears). Reading the stored
  // box put 10365's origin 2.86 blocks under its lowest drawn point, so its
  // 1.2-block draft sank nothing and the ship hovered over the water (Saga
  // probe 2026-09-28). Across (x, z) the stored boxes still set the centre:
  // taken from the drawn boxes, a figure's raised arm pulled its centre - and
  // so its body, placed at the source feet - 0.26-0.55 blocks aside in 51 of
  // 452 compared actors (favourites sweep, 2026-09-28).
  // TODO(bounds): a vehicle's width/length (`sizeBlocks`, the swept footprint)
  // still read the stored boxes across; measure before switching them.
  const drawnBox = (c: RenderCuboid): { min: Vec3; max: Vec3 } => c.drawn ?? c;
  const stored = renderCuboids.length ? aabbOfCorners(renderCuboids.flatMap(c => [c.min, c.max])) : { min: [0, 0, 0] as Vec3, max: [0, 0, 0] as Vec3 };
  const drawnAll = renderCuboids.length ? aabbOfCorners(renderCuboids.flatMap(c => { const d = drawnBox(c); return [d.min, d.max]; })) : stored;
  const all = { min: [stored.min[0], drawnAll.min[1], stored.min[2]] as Vec3, max: [stored.max[0], drawnAll.max[1], stored.max[2]] as Vec3 };
  // A rigged figure stands on its FEET: its actor is placed at the source
  // figure's feet (bedrock-scene-actors `floorLdu`), so the geometry's y = 0
  // must be the lowest cube of its body, not of what it holds. A broom, wand
  // or tool a figure is grouped with can hang below its soles (76457: nine of
  // twelve figures carried an item 2.7 units under their feet), and taking the
  // floor from it stood the whole figure that far above every floor.
  const heldBone = (name: string): boolean => {
    for (let b: string | undefined = name, guard = 0; b && guard < 32; b = bones.get(b)?.parent, guard++) if (b === 'hand_right' || b === 'hand_left') return true;
    return false;
  };
  const bodyCubes = options.rig ? renderCuboids.filter(c => !heldBone(c.bone)) : [];
  const floorOf = bodyCubes.length ? Math.min(...bodyCubes.map(c => drawnBox(c).min[1])) : all.min[1];
  const automaticOrigin: Vec3 = [(all.min[0] + all.max[0]) / 2, floorOf, (all.min[2] + all.max[2]) / 2];
  const [midX, floorY, midZ] = options.originLdu ? apply(A, options.originLdu) : automaticOrigin;
  const totalWidth = (all.max[0] - all.min[0]) * scale / 16;
  const totalHeight = (all.max[1] - all.min[1]) * scale / 16;
  // The keel: where the hull BEGINS, in blocks over the origin - the lowest
  // height at which the model's horizontal cross-section reaches a quarter of
  // its widest. What hangs lower and thin - 10365's stand posts, 2.6 blocks
  // under its hull - is not what floats; a boat's draft is measured from here.
  // (The largest part's bottom was used first: on 10365 that is 14740, which
  // does not sit at the hull's bottom, and the ship rode with its waterline at
  // the hull's bottom edge on both phones, round 2026-09-29a.)
  let keelBlocks = 0;
  {
    const BIN_LDU = 2;
    const area: number[] = [];
    for (const c of renderCuboids) {
      const d = drawnBox(c);
      const foot = (d.max[0] - d.min[0]) * (d.max[2] - d.min[2]);
      if (foot <= 0) continue;
      const b0 = Math.max(0, Math.floor((d.min[1] - floorY) / BIN_LDU)), b1 = Math.max(b0, Math.ceil((d.max[1] - floorY) / BIN_LDU) - 1);
      for (let b = b0; b <= b1; b++) area[b] = (area[b] ?? 0) + foot;
    }
    const widest = Math.max(0, ...area.map(a => a ?? 0));
    const first = area.findIndex(a => (a ?? 0) >= widest * 0.25);
    if (widest > 0 && first > 0) keelBlocks = first * BIN_LDU * scale / 16;
  }
  // An entity is lit by the block at its own position. A building shell's
  // floor centre sits inside its collider volume (light 0: three of four
  // shells rendered near-black at noon on the Pixel, round 4), so the shell's
  // origin is put one block ABOVE its roof, in open sky, and the geometry is
  // authored that many blocks lower. The actor spawns `originLiftBlocks` up.
  const originLiftBlocks = options.originAboveModel ? (options.originLiftBlocks ?? Math.ceil(totalHeight) + 1) : 0;
  const toUnits = (v: Vec3): Vec3 => [(v[0] - midX) * scale, (v[1] - floorY) * scale - originLiftBlocks * 16, (v[2] - midZ) * scale];
  const totalLength = (all.max[2] - all.min[2]) * scale / 16;
  // The vehicle rig's root turns about the floor centre (a car leans and
  // squats on its wheels), an aircraft's about its mid-height (it banks
  // through its own middle). Bone pivots are absolute, so moving the root's
  // pivot moves nothing until an animation turns it.
  if (vehicleRig) bones.get('body')!.pivot = [midX, floorY + (kind === 'plane' ? (all.max[1] - all.min[1]) / 2 : 0), midZ];
  const wheelBones: VehicleWheelBone[] = wheelPlan.map(w => {
    const p = toUnits(apply(A, w.centre));
    // Front or rear half: along the nose axis, relative to the wheels' own middle.
    const ax = facing.axis === 'x' ? 0 : 2;
    const mid = wheelPlan.reduce((s, o) => s + o.centre[ax]!, 0) / Math.max(1, wheelPlan.length);
    return { name: w.name, radiusBlocks: round(w.radiusLdu * scale / 16), parts: w.parts, pivot: [round(-p[0]), round(p[1]), round(p[2])] as [number, number, number], end: ((w.centre[ax]! - mid) * facing.sign >= 0 ? 1 : -1) as 1 | -1 };
  });

  // 7. Seat + collision. The cockpit's EYE point (LDraw) goes through the same
  //    frame; the rider's origin sits SEATED_EYE_HEIGHT_BLOCKS below it.
  const cockpitUnits = toUnits(apply(A, cockpit.eyeLdu));
  // A seated figure, a seat mould or a steering wheel names WHERE the driver
  // sits across the car; only a volume (glass, a default cabin) is snapped to
  // the centre line. x 0 is the middle of everything the entity carries, not
  // the car's centre line: 42639's car carries a door raised at one side, and
  // the snap put its driver 0.28 off the wheel.
  const pinnedAcross = cockpit.source === 'seated-figure' || cockpit.source === 'seat-parts' || cockpit.source === 'steering-wheel';
  const seatX = !pinnedAcross && Math.abs(cockpitUnits[0] / 16) < 0.3 ? 0 : round(cockpitUnits[0] / 16);
  const seatY = Math.max(0.3, round(cockpitUnits[1] / 16 - SEATED_EYE_HEIGHT_BLOCKS));
  // A canopy or default cabin is a volume, not a seat: set the rider back a little so the eyes sit inside the glass.
  const seatZ = round(cockpitUnits[2] / 16 + (pinnedAcross ? 0 : 0.35));
  // The roof over the seat: the highest cuboid whose footprint covers the cockpit (0.3 blocks of slack), in blocks above the floor.
  const cockpitRender = apply(A, cockpit.eyeLdu), seatSlack = 0.3 * 16 / scale;
  let roofTop = -Infinity;
  for (const c of renderCuboids) {
    if (cockpitRender[0] < c.min[0] - seatSlack || cockpitRender[0] > c.max[0] + seatSlack || cockpitRender[2] < c.min[2] - seatSlack || cockpitRender[2] > c.max[2] + seatSlack) continue;
    roofTop = Math.max(roofTop, c.max[1]);
  }
  const roofAtSeatBlocks = Number.isFinite(roofTop) ? round((roofTop - floorY) * scale / 16) : round(totalHeight);
  // Passenger seats measured from the model's free seat moulds, in the same frame as the driver's.
  const passengerSeats: Array<[number, number, number]> = cockpit.passengerEyesLdu.slice(0, MAX_PASSENGER_SEATS).map(eye => {
    const u = toUnits(apply(A, eye));
    return [round(u[0] / 16), Math.max(0.3, round(u[1] / 16 - SEATED_EYE_HEIGHT_BLOCKS)), round(u[2] / 16)];
  });
  // Does a player-sized body fit that seat, and from which wand size (cockpit-seat.ts)?
  // Measured on every body box (a rotated part's box is its OBB's bounds), in the seat's own frame.
  /** The seat planner's question (eye, seat, evidence), kept so the plan can be re-asked on the shipped cubes below. */
  let seatAsk: { eye: Vec3; seat: Vec3; evidence: Parameters<typeof planSeat>[3]; boxes: BoxBlocks[] } | undefined;
  let seatPlan: SeatPlan | undefined = kind === 'figure' || kind === 'prop' ? undefined : (() => {
    const boxes = worldBoxes.map((wb): BoxBlocks => {
      const r = aabbOfCorners(cornersOf(wb.min, wb.max).map(v => apply(A, v)));
      const lo = toUnits(r.min), hi = toUnits(r.max);
      // A TURNED part's cuboid (`obb`) also carries itself: its box above is the bounds of a cube that is not there.
      const solid = wb.obb ? parallelepipedFromCorners(cornersOf(wb.obb.min, wb.obb.max).map(v => {
        const q = apply(wb.obb!.R as Mat3, v), u = toUnits(apply(A, [q[0] + wb.obb!.t[0], q[1] + wb.obb!.t[1], q[2] + wb.obb!.t[2]]));
        return [u[0] / 16, u[1] / 16, u[2] / 16];
      })) : null;
      return { min: [lo[0] / 16, lo[1] / 16, lo[2] / 16], max: [hi[0] / 16, hi[1] / 16, hi[2] / 16], glass: resolveLdrawEntityMaterial(placed[wb.brick]?.color ?? 16).alpha < 1, ...(solid && !isAxisAligned(solid) ? { solid } : {}) };
    });
    const eyeY = round(cockpitUnits[1] / 16);
    // A default cabin at minifig scale (a toy or doll car built round a figure) is judged by its view (cockpit-seat.ts `VIEW`).
    seatAsk = {
      boxes, eye: [seatX, eyeY, round(cockpitUnits[2] / 16)], seat: [seatX, round(eyeY - RIDER_EYE_ABOVE_SEAT), seatZ],
      evidence: cockpit.source === 'seated-figure' || cockpit.source === 'seat-parts' ? 'seat' : cockpit.source === 'steering-wheel' ? 'steering' : cockpit.source === 'default-cabin' && scale >= BEDROCK_UNITS_PER_LDU - 1e-9 ? 'none' : 'volume',
    };
    return planSeat(seatAsk.boxes, seatAsk.eye, seatAsk.seat, seatAsk.evidence);
  })();
  const collisionBox = {
    width: Math.min(3.5, Math.max(0.8, Math.round(totalWidth * 0.85 * 10) / 10)),
    height: Math.min(2.5, Math.max(0.8, Math.round(totalHeight * 0.8 * 10) / 10)),
  };

  // 8. Palettes (opaque / translucent by material alpha) and JSON cubes.
  //
  // Cubes carry BOX UV - one origin into a texture that is a single flat
  // colour - so a geometry can hold exactly ONE material, and the cubes are
  // grouped by colour here. See `ldraw-entity-atlas.ts` for the Pixel 8 Pro
  // A/B that bought the form: 1.05 kB less per cuboid, 34 % of the 3.08 kB a
  // cuboid costs in add-on memory.
  const opaque: LdrawEntityMaterial[] = [], translucent: LdrawEntityMaterial[] = [];
  const indexOf = (list: LdrawEntityMaterial[], m: LdrawEntityMaterial): number => {
    let i = list.findIndex(x => x.colorId === m.colorId);
    if (i < 0) { i = list.length; list.push(m); }
    return i;
  };

  /** Every cube of one LDraw colour: the unit a geometry (and its swatch) is cut from. */
  interface MaterialGroup { material: LdrawEntityMaterial; translucent: boolean; items: Array<{ bone: string; cube: BedrockCube }> }
  const groups = new Map<number, MaterialGroup>();
  /** Square-peg studs whose stud-top tile box UV cannot address (`studFacets` 1). */
  let studTopTilesDropped = 0;
  let translucentCubeCount = 0;
  for (const c of renderCuboids) {
    const isT = c.material.alpha < 1;
    if (isT) translucentCubeCount++;
    indexOf(isT ? translucent : opaque, c.material);
    if (c.studTop) studTopTilesDropped++;
    const lo = toUnits(c.min), hi = toUnits(c.max);
    const cube: BedrockCube = {
      // Bedrock's entity frame is mirrored in X relative to the render frame.
      origin: [round(-hi[0]), round(lo[1]), round(lo[2])],
      size: [round(hi[0] - lo[0]), round(hi[1] - lo[1]), round(hi[2] - lo[2])],
      // The swatch is uniform, so the size-scaled cross this walks lands on the
      // same colour at every cube size, mip level and wrap mode.
      uv: [0, 0],
    };
    if (c.rotation && c.pivot) {
      const p = toUnits(c.pivot);
      cube.pivot = [round(-p[0]), round(p[1]), round(p[2])];
      cube.rotation = [round(-c.rotation[0]), round(-c.rotation[1]), round(c.rotation[2])];
    }
    let group = groups.get(c.material.colorId);
    if (!group) { group = { material: c.material, translucent: isT, items: [] }; groups.set(c.material.colorId, group); }
    // A cuboid carries ONE material for all six faces (the six-face UVs it used
    // to emit were the same tile six times), so a colour id must resolve to one
    // appearance everywhere. If it ever did not, the swatch would silently
    // repaint part of the model - refuse instead of picking one.
    else if (group.material.rgb.join() !== c.material.rgb.join() || group.material.alpha !== c.material.alpha) {
      throw new Error(`${cid}: LDraw colour ${c.material.colorId} resolved to two appearances (${group.material.rgb.join()} @${group.material.alpha} vs ${c.material.rgb.join()} @${c.material.alpha}); a box-UV geometry can carry only one.`);
    }
    group.items.push({ bone: c.bone, cube });
  }
  if (!opaque.length) opaque.push(resolveLdrawEntityMaterial(7));
  if (studTopTilesDropped) {
    warnings.push(`${cid}: ${studTopTilesDropped} square-peg stud${studTopTilesDropped === 1 ? '' : 's'} lost the stud-top highlight - a box-UV cube carries one flat colour, and at studFacets 1 there is no fanned facet to read as round.`);
  }

  const jsonBone = (name: string): BedrockBone => {
    const b = bones.get(name)!;
    const p = toUnits(b.pivot);
    return {
      name,
      ...(b.parent ? { parent: b.parent } : {}),
      pivot: [round(-p[0]), round(p[1]), round(p[2])],
      ...(b.rotation ? { rotation: [round(-b.rotation[0]), round(-b.rotation[1]), round(b.rotation[2])] as [number, number, number] } : {}),
      cubes: [],
    };
  };

  // Culling box, shared by every mesh of this model. The recentring above puts
  // the cubes symmetrically about the entity position in X/Z and lifts them by
  // `originLiftBlocks`, so the render-frame AABB in blocks is exactly this. A
  // rotated bone's cuboids are authored unrotated at the pivot, so their true
  // extent can exceed that AABB by up to a cuboid diagonal; two blocks of
  // padding covers every LEGO part at 0.16 units/LDU.
  //
  // Every mesh chunk declares the WHOLE model's box on purpose: a chunk holds
  // an arbitrary slice of the cube list, so its cubes can sit anywhere in the
  // model, and chunks culled independently would tear a set apart. The box is
  // the 100 % one; `minecraft:scale` scales it with the model - see
  // `visibleBoundsFor`. (A "vanishes from above" report on the Pixel
  // was the tester falling back to the ground after an elevated /tp - not
  // culling.)
  const modelExtent = {
    min: [-totalWidth / 2, -originLiftBlocks, -totalLength / 2] as const,
    max: [totalWidth / 2, totalHeight - originLiftBlocks, totalLength / 2] as const,
  };
  const cullingBounds = visibleBoundsFor(modelExtent, 2);
  const description = (identifier: string) => ({
    identifier,
    // The geometry's texture is one flat colour end to end, so these only set
    // how many texels a box-UV cross walks before it wraps - never which
    // colour a face lands on.
    texture_width: SWATCH_SIZE,
    texture_height: SWATCH_SIZE,
    ...cullingBounds,
  });

  const geometryMeshes: unknown[] = [];
  const emittedMeshes: CompiledMesh[] = [];
  const chunk = quality.meshChunkCubes;
  const groupByBone = (items: Array<{ bone: string; cube: BedrockCube }>): BedrockBone[] => {
    const byBone = new Map<string, BedrockBone>();
    // A bone's parent chain must exist in the same geometry (empty bones are fine).
    const ensure = (name: string): BedrockBone => {
      let bone = byBone.get(name);
      if (!bone) {
        bone = jsonBone(name);
        byBone.set(name, bone);
        const parent = bones.get(name)?.parent;
        if (parent) ensure(parent);
      }
      return bone;
    };
    for (const item of items) ensure(item.bone).cubes.push(item.cube);
    // Parents before children, the order Bedrock's loader expects.
    const order = new Map<string, number>();
    const depth = (name: string): number => { const p = bones.get(name)?.parent; return p ? depth(p) + 1 : 0; };
    for (const name of byBone.keys()) order.set(name, depth(name));
    return [...byBone.values()].sort((a, b) => order.get(a.name)! - order.get(b.name)!);
  };
  // Opaque colours first, then the translucent ones: alpha-blended geometry
  // draws last, exactly as it did when there was one canopy mesh.
  const ordered = [...groups.values()].sort((a, b) => Number(a.translucent) - Number(b.translucent));
  // Two parts the source sinks into each other, or lays flush on the same
  // plane, leave faces of different colours on ONE plane; the device cannot
  // order them and draws the hatching and strobing a user reported on every
  // model (2026-09-25: 76417's shell 10,672 such pairs, 80 block faces).
  // Push each pair's winning face out, in the JSON cubes themselves (their
  // origin/size arrays are shared with the wrappers below).
  const coplanarEntry: GeoEntryLike = {
    groups: ordered.map(g => ({
      ldrawColor: g.material.colorId, alpha: g.material.alpha,
      cubes: g.items.map(it => ({ bone: it.bone, origin: it.cube.origin, size: it.cube.size, ...(it.cube.rotation && it.cube.pivot ? { rotation: it.cube.rotation, pivot: it.cube.pivot } : {}) })),
    })),
    bones: [...bones.keys()].map(name => { const b = jsonBone(name); return { name: b.name, pivot: b.pivot, ...(b.rotation ? { rotation: b.rotation } : {}), ...(b.parent ? { parent: b.parent } : {}) }; }),
  };
  // The face decals (emitted below) are never moved, but a fringe or visor on
  // their plane must be pushed in front of them, so they take part as a group.
  if (faceDecalCuboids.length) {
    coplanarEntry.groups.push({
      ldrawColor: null, alpha: 1, texture: { path: 'faces' },
      cubes: faceDecalCuboids.map(d => {
        const lo = toUnits(d.min), hi = toUnits(d.max);
        return {
          bone: d.bone, origin: [round(-hi[0]), round(lo[1]), round(lo[2])], size: [round(hi[0] - lo[0]), round(hi[1] - lo[1]), round(hi[2] - lo[2])],
          faceUv: { face: d.face!.face, uv: [0, 0], size: [1, 1] },
        };
      }),
    });
  }
  // The push is sized under the entity's finest grain (`coplanarSeparationOffset`): a model compiled small (10337's
  // car at 0.084 units per LDU) has grain planes closer together than the full push.
  const coplanarOffset = coplanarSeparationOffset(Number.isFinite(built.finestMicrocellLdu) ? built.finestMicrocellLdu : quality.microcellLdu, scale);
  // Skipped (`separateCoplanar: false`): `passes` 0 says it did not run; the offset is the one it would have used.
  const coplanar: CoplanarSeparation = options.separateCoplanar === false
    ? { pairsFound: 0, areaFound: 0, facesGrown: 0, pairsLeft: 0, passes: 0, offset: coplanarOffset }
    : separateCoplanarFaces(coplanarEntry, { offset: coplanarOffset });
  if (coplanar.pairsLeft) warnings.push(`${cid}: ${coplanar.pairsLeft} different-colour face pair${coplanar.pairsLeft === 1 ? '' : 's'} still share a plane after separation (may hatch on the device).`);
  // Last, once the separation has settled every cube's box: a cube declared
  // under one unit on any axis loses faces on the device (`boxUvSafeCube`).
  let boxUvInflated = 0;
  if (options.boxUvFloorSafe ?? true) {
    for (const group of ordered) for (const it of group.items) if (boxUvSafeCube(it.cube)) boxUvInflated++;
  }
  // The driver's view is planned on the part boxes BEFORE the separation above grew faces (up to 4 x 1/107 block) and
  // before the box-UV inflate: an eye that passed by less than that can look into a face the pack ships (census
  // 2026-11-06: 4768, 7344, 8487, 8638). A plan whose eye does not see out on the shipped cubes is asked again on them
  // (`replanOnShipped`), whether or not it saw out on the planned boxes (4997 and 8153 did not); a plan that sees out
  // on them is left exactly as it was.
  if (seatPlan && seatAsk) {
    const shipped = shippedSeatBoxes(ordered, coplanarEntry.bones);
    const redone = replanOnShipped(shipped, seatAsk, seatPlan);
    seatPlanProbe?.({ cid, ask: { eye: seatAsk.eye, seat: seatAsk.seat, evidence: seatAsk.evidence }, planned: seatAsk.boxes, shipped, plan: seatPlan, final: redone.plan });
    if (redone.replanned) {
      warnings.push(`${cid}: the driver's eye at (${seatPlan.eye.join(', ')}) does not see out on the cubes the pack ships; re-planned on them to (${redone.plan.eye.join(', ')})${seesOut(shipped, redone.plan.eye) ? '' : ', which still does not see out to both sides'}.`);
      seatPlan = redone.plan;
    }
  }
  for (const group of ordered) {
    for (let offset = 0; offset < group.items.length; offset += chunk) {
      const meshId = `geometry.${PACK_NAMESPACE}.${cid}_mesh_${emittedMeshes.length}`;
      emittedMeshes.push({ id: meshId, material: group.material, translucent: group.translucent });
      geometryMeshes.push({ description: description(meshId), bones: groupByBone(group.items.slice(offset, offset + chunk)) });
    }
  }
  // Faces: one geometry whose decal cubes each draw ONE face from an atlas of
  // this entity's face prints (per-face UV; every other face of a decal is
  // not drawn), alpha-tested so only the ink shows over the head's cuboids.
  let faceAtlasSize: [number, number] = [0, 0];
  if (faceDecalCuboids.length) {
    const atlas = packFaceAtlas(faceDecalCuboids.map(d => d.face!));
    faceAtlasSize = [atlas.width, atlas.height];
    const items = faceDecalCuboids.map((d, k) => {
      const lo = toUnits(d.min), hi = toUnits(d.max);
      const f = d.face!;
      const cube: BedrockCube = {
        origin: [round(-hi[0]), round(lo[1]), round(lo[2])],
        size: [round(hi[0] - lo[0]), round(hi[1] - lo[1]), round(hi[2] - lo[2])],
        uv: { [f.face]: { uv: [atlas.at[k]![0], atlas.at[k]![1]], uv_size: [f.width, f.height] } },
      };
      return { bone: d.bone, cube };
    });
    const meshId = `geometry.${PACK_NAMESPACE}.${cid}_mesh_${emittedMeshes.length}`;
    emittedMeshes.push({
      id: meshId, material: resolveLdrawEntityMaterial(16), translucent: false,
      faceAtlas: {
        png: encodePngRgba(atlas.width, atlas.height, atlas.rgba), width: atlas.width, height: atlas.height,
        vibrantPng: encodePngRgba(atlas.width, atlas.height, vibrantAlbedo(atlas.rgba)),
      },
    });
    geometryMeshes.push({
      description: { ...description(meshId), texture_width: atlas.width, texture_height: atlas.height },
      bones: groupByBone(items),
    });
  }
  if (!emittedMeshes.length) {
    const meshId = `geometry.${PACK_NAMESPACE}.${cid}_mesh_0`;
    emittedMeshes.push({ id: meshId, material: opaque[0]!, translucent: false });
    geometryMeshes.push({ description: description(meshId), bones: [jsonBone('body')] });
  }

  // 9. Diagnostics.
  const report = provider.report();
  // Official library mode: an export that used a name outside the redistributable library fails here (no-op in dev).
  assertOfficialLibrary(uniqueParts);
  const aabbFallbackParts = [...aabbFallback].map(([part, v]) => ({ part, ...v })).sort((a, b) => b.count - a.count || a.part.localeCompare(b.part));
  const diagnostics: LegoGeometryDiagnostics = {
    sourcePartCount: bricks.length,
    uniquePartCount: uniqueParts.length,
    resolvedPartCount: uniqueParts.filter(p => meshes.get(p) != null).length,
    unresolvedParts: report.unresolved,
    prototypeCacheHits: cache.hits - cacheHitsBefore,
    ...(figureQualityClamped ? { figureQualityClamped } : {}),
    cubeCount: renderCuboids.length,
    opaqueCubeCount: renderCuboids.length - translucentCubeCount,
    translucentCubeCount,
    studCubeCount,
    skinCubeCount,
    studTopTilesDropped,
    studsOmitted,
    rotatedBoneCount,
    meshCount: geometryMeshes.length,
    aabbFallbackParts,
    printFallbackParts: report.printFallbacks.map(f => f.part),
    skippedInternalCount,
    modelCoarsened: grainPlan.partsCoarsened,
    cubesAtRequestedDetail: grainPlan.cuboidsAtRequested,
    grainPlan,
    quality,
    pbr: options.pbr ?? false,
    substitutedParts: report.substitutions,
    partSources: getPartSourceLedger(uniqueParts),
    studFacets,
    cockpit: { source: cockpit.source, units: [round(cockpitUnits[0]), round(cockpitUnits[1]), round(cockpitUnits[2])], detail: cockpit.detail },
    ...(seatPlan ? { seatPlan } : {}),
    driverFigureRemoved,
    extras: extras.map(e => ({ role: e.role, placements: e.sourceIndices.length, reason: e.reason })),
    leveled: level.rotation ? { angleDeg: round(level.angleDeg), alignedBefore: level.alignedBefore, alignedAfter: level.alignedAfter } : null,
    detached,
    displayDropped,
    strandedRepaired,
    standContinued,
    orphans,
    hiddenCubesCulled,
    defaultFaces,
    ...(faceDecalCuboids.length ? { faceTextures: { printed: facePrinted, art: faceArtCount, default: faceDefault, atlas: faceAtlasSize } } : {}),
    headCubesCarved,
    boxUvInflated,
    hiddenCull: { cellLdu: cullPlan.cellLdu, requestedCellLdu: cullPlan.requestedCellLdu, gridCells: cullPlan.gridCells, coarsened: cullPlan.coarsened, skipped: cullPlan.skipped },
    mergedCubes,
    coplanar,
    heaviestParts,
    facing,
    ...(vehicleRig ? { wheels: { placements: wheelPlacements, bones: wheelBones.map(w => ({ name: w.name, radiusBlocks: w.radiusBlocks, parts: w.parts, end: w.end })), rejected: wheelsRejected } } : {}),
  };

  if (aabbFallbackParts.length) {
    const total = aabbFallbackParts.reduce((n, f) => n + f.count, 0);
    warnings.push(`${cid}: ${total} placement${total === 1 ? '' : 's'} of ${aabbFallbackParts.length} part${aabbFallbackParts.length === 1 ? '' : 's'} rendered as bounding boxes (${aabbFallbackParts.slice(0, 5).map(f => `${f.part}×${f.count}`).join(', ')}${aabbFallbackParts.length > 5 ? ', …' : ''}).`);
  }
  if (report.substitutions.length) {
    warnings.push(`${cid}: ${report.substitutions.length} part name${report.substitutions.length === 1 ? '' : 's'} stood in by a sibling mould (${report.substitutions.slice(0, 4).map(f => `${f.part}→${f.alias}`).join(', ')}${report.substitutions.length > 4 ? ', …' : ''}).`);
  }
  if (report.printFallbacks.length) {
    warnings.push(`${cid}: ${report.printFallbacks.length} printed part${report.printFallbacks.length === 1 ? '' : 's'} used the unprinted mould (${report.printFallbacks.slice(0, 4).map(f => f.part).join(', ')}${report.printFallbacks.length > 4 ? ', …' : ''}).`);
  }

  return {
    value: { format_version: '1.12.0', 'minecraft:geometry': geometryMeshes },
    transform: {
      A: [...A], origin: [midX, floorY, midZ], scale,
      ...(level.rotation ? { level: { rotation: [...level.rotation], centre: [...level.centre] as [number, number, number] } } : {}),
    },
    materials: opaque,
    canopyMaterials: translucent,
    meshes: emittedMeshes,
    meshIds: emittedMeshes.map(m => m.id),
    seatPosition: [seatX, seatY, seatZ],
    ...(seatPlan ? { seatPlan } : {}),
    roofAtSeatBlocks,
    passengerSeats,
    seatEvidence,
    collisionBox,
    sizeBlocks: { width: round(totalWidth), height: round(totalHeight), length: round(totalLength) },
    keelBlocks: round(keelBlocks),
    facing: nose,
    keptSourceIndices: placedIdx,
    extras,
    originLdu: apply(At, [midX, floorY, midZ]),
    originLiftBlocks,
    levelPose: level.rotation ? { rotation: [...level.rotation], centre: [...level.centre] as Vec3 } : null,
    ...(options.wholeModel ? { partBoxesLdu: worldBoxes.map(wb => (wb.obb ? { min: wb.min, max: wb.max, obb: wb.obb } : { min: wb.min, max: wb.max })) } : {}),
    ...(vehicleRig ? { wheelBones } : {}),
    ...(vehicleRig && options.vehicleParts?.length ? { vehiclePartPlacements } : {}),
    diagnostics,
    warnings,
  };
}
