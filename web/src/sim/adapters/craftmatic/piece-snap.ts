/**
 * Lift, carry and snap a piece group (docs/sim-next-gen.md §3.10 D18-D20, increment 11; SIM-06).
 *
 * THE SNAP JUDGE (D19). A carried group is placed on the LATTICE of the build it joins - whole steps of 20 LDU across
 * and 8 LDU up from the build's anchor, a quarter turn about the vertical - and is
 *  - ACCEPTED only where at least one of its connectors meets a FREE opposite connector of the build (within 8 LDU,
 *    axes parallel past |cos| 0.95: `snapsMeet`, the same rule the viewer's connectivity audit unions pieces by,
 *    `connector-match.ts`) and none of its parts overlaps a part already there;
 *  - otherwise REFUSED with a named reason: `overlap` (which group part, which build part), `no-connector-met`,
 *    `no-connectors` (no part of the group carries a connector: it cannot be judged) or `cannot-judge` (nothing met,
 *    and a part at the contact carries no connector, so the judge cannot say it is not joined).
 * A part's connectors (`connectorsOf`): the LDCad attachment table's (413 parts, through the base mould), the mesh's
 * own top studs (male, `LdrawPartMesh.studs`), and an anti-stud under every vertical stud at the part's bottom face
 * (female, `derived-antistud`): the table carries no anti-studs for a plain brick (3001 is not in it, 3003 lists only
 * its studs), and without them no brick could be stacked. A derived anti-stud is a GUESS about the underside (right
 * for bricks and plates; a jumper plate's centre stud has none under it): `basis` says which each connector is.
 * Overlap is judged on the parts' VOLUMES: each part's solid compiled to cuboids by the shell's own prototype
 * compiler (`compilePartPrototype` at `VOLUME_GRAIN_LDU`, cached per mould), each cuboid kept as the parallelepiped
 * the part's rotation makes of it; a pair overlaps where two of their cuboids interpenetrate deeper than
 * `OVERLAP_SLACK_LDU` (`parallelepipedPenetration`, the separating-axis test). Joined parts are judged too: a pin's
 * hole, a clip's gap and a hinge's finger slots are air in the volume (the compiler fills only closed interiors), and
 * a stud joint whose bodies sink into each other is exactly what must be refused (a "joined pair" exemption let a
 * brick sit a plate into the one under it, its anti-studs still within 8 LDU of the studs). Whole-part boxes
 * (`placementWorldBox`) only pick the candidate pairs (`touchingIndices` at a negative tolerance). Both refinements
 * were forced by 10261: judged by whole-part boxes its S-shaped ramp 26559 could not be put back where it came from
 * (its box swallows the clip plates under its slope), and judged by the boxes round turned cuboids it overlapped the
 * lift chain's links turned 40-60 degrees beside it. One exception: a group lifted from the site's source and put
 * back exactly HOME is not re-judged for overlap against the source's own parts (`SnapBuild.sourceParts`): the
 * set's builder placed those pairs so. Its joints are still required.
 *
 * CARRY (a minimal, simulator-side intent). A `BuildSite` is plain data: the placed parts, the source's piece-group
 * index, the carried group if any, the groups placed so far, and a journal of intents (`lift`, `snap`, `cancel`) with
 * their verdicts, every step a pure function returning a new site. It is not wired into the game protocol yet:
 * # TODO(sim-piece-groups-carry): carry the intents on `PlayerInput` (lift = a hold on a part of a group, the pose
 * from the look ray, snap = a tap) and apply them in the server's input phase (runtime/actions.ts), the parts held by
 * the world as a placed set's state slot (D10), once a placed set exists in the standalone world (P4, SIM-05).
 *
 * A CREATION IS A NEW SOURCE (D20). `creationMpd` writes the placed groups as an LDraw MPD, each group a section, so
 * the parser, the piece-group index, the exporter and the viewer read a creation as they read any set.
 *
 * What this does not do: re-draw the shell or re-lay colliders after a lift (D18). Increment 11 measured that cost
 * (scripts/_piece_group_lift_cost.ts): today a lift means a whole shell re-compile.
 */
import { formatNumber, turnMatrix } from '../../../brickgen/emit/ldraw-writer.js';
import type { ParsedBrick } from '../../../engine/ldraw-parser.js';
import type { LdrawPartMesh, Vec3 } from '../../../engine/ldraw-part-geometry.js';
import { partStem } from '../../../engine/part-id.js';
import { placementWorldBox, touchingIndices } from '../../../engine/ldraw-entity-compiler.js';
import { createPrototypeCache, type LegoEntityQuality, type PrototypeCache } from '../../../engine/ldraw-part-prototype.js';
import { parallelepiped, parallelepipedPenetration, type Parallelepiped } from '../../../engine/oriented-box.js';
import { hashSnaps, meetingSnaps, placeSnap, snapsForPart, type SnapHash, type WorldSnap } from '../../../viewer/ldraw/connector-match.js';
import type { SnapPoint } from '../../../viewer/ldraw/attachment-snaps.js';
import { allPieceGroups, type PieceGroup, type PieceGroupIndex } from './piece-groups.js';

/** The lattice step across (x and z): one stud, LDU. */
export const LATTICE_ACROSS_LDU = 20;
/** The lattice step up (y): one plate, LDU. */
export const LATTICE_UP_LDU = 8;
/**
 * The grain (LDU) a part's volume is compiled at for the overlap test: the shell's own finest grain. Its majority-vote
 * cells keep the volume within a cell of the surface. Measured on 10261's largest coaster end put back where it came
 * from (1,929 parts against the 2,280 left): at 4 LDU 22 part pairs read deeper than 4 LDU into each other (hinge
 * fingers, clips, the lift chain), at 2 LDU one (the 61254 tyre in its car base 26021, 6.4 LDU).
 */
export const VOLUME_GRAIN_LDU = 2;
/** Volumes interpenetrating by no more than this (LDU, two volume grains: half a plate) do not overlap. */
export const OVERLAP_SLACK_LDU = 2 * VOLUME_GRAIN_LDU;
/** The prototype quality the volumes are compiled at (only the grain and the per-part cap matter here). */
const volumeQuality = (grainLdu: number): LegoEntityQuality => ({ maxModelCubes: Infinity, maxPartCubes: 4096, microcellLdu: grainLdu, meshChunkCubes: 1024, maxStudCubes: 0, studFacets: 1 });
/** Boxes this close (LDU) are in CONTACT, for naming a part the judge cannot judge. */
export const CONTACT_TOL_LDU = 0.5;
/** Two connectors of one part closer than this (LDU) are the same one (a table entry and a mesh stud). */
const SAME_CONNECTOR_LDU = 1;
/** A connector axis within this of vertical (|cos|) is a vertical one: a stud, an anti-stud. */
const VERTICAL_COS = 0.95;

/** Where a connector came from: the attachment table, the mesh's stud primitives, or a guessed anti-stud. */
export type ConnectorBasis = 'table' | 'mesh-stud' | 'derived-antistud';
/** A placed connector and its basis. */
export interface Connector extends WorldSnap { basis: ConnectorBasis }

type Meshes = ReadonlyMap<string, LdrawPartMesh | null>;
type Box = { min: Vec3; max: Vec3 };

/** One cuboid of a part's volume in the world: the box round it, and (when turned off the axes) its parallelepiped. */
export interface VolumeCell extends Box { turned?: Parallelepiped }

/** Part volumes as world cuboids, the moulds compiled once (`compilePartPrototype`) and shared by build and group. */
export interface PartVolumes {
  /** A placed part's solid as world cuboids; a part without geometry is its whole box (`placementWorldBox`). */
  cellsOf(b: ParsedBrick, mesh: LdrawPartMesh | null | undefined): VolumeCell[];
}

const IDENTITY: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Whether a rotation keeps boxes axis-aligned (every row has one non-zero entry): its cuboids ARE their boxes. */
const keepsAxes = (r: readonly number[]): boolean => [0, 3, 6].every(i => [r[i]!, r[i + 1]!, r[i + 2]!].filter(v => Math.abs(v) > 1e-6).length === 1);

/** A volume reader over one prototype cache. */
export function partVolumes(cache: PrototypeCache = createPrototypeCache(), grainLdu = VOLUME_GRAIN_LDU): PartVolumes {
  const quality = volumeQuality(grainLdu);
  return {
    cellsOf(b, mesh) {
      if (!mesh || !mesh.triangles.length) return [placementWorldBox(b, mesh)];
      const r = b.rot ?? IDENTITY;
      const at = (p: readonly number[]): Vec3 => [r[0]! * p[0]! + r[1]! * p[1]! + r[2]! * p[2]! + b.x, r[3]! * p[0]! + r[4]! * p[1]! + r[5]! * p[2]! + b.y, r[6]! * p[0]! + r[7]! * p[1]! + r[8]! * p[2]! + b.z];
      const aligned = keepsAxes(r);
      return cache.get(mesh, quality).cuboids.map((c): VolumeCell => {
        const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
        const corners: Vec3[] = [];
        for (let k = 0; k < 8; k++) {
          const w = at([k & 1 ? c.max[0] : c.min[0], k & 2 ? c.max[1] : c.min[1], k & 4 ? c.max[2] : c.min[2]]);
          corners.push(w);
          for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, w[a]!); hi[a] = Math.max(hi[a]!, w[a]!); }
        }
        if (aligned) return { min: lo, max: hi };
        const o = corners[0]!, edge = (k: number): Vec3 => [corners[k]![0] - o[0], corners[k]![1] - o[1], corners[k]![2] - o[2]];
        const turned = parallelepiped(o, [edge(1), edge(2), edge(4)]);
        return turned ? { min: lo, max: hi, turned } : { min: lo, max: hi };
      });
    },
  };
}

/** The axis-aligned parallelepiped of a box (for the separating-axis test against a turned cuboid). */
const boxCell = (p: Box): Parallelepiped => parallelepiped(p.min, [[p.max[0] - p.min[0], 0, 0], [0, p.max[1] - p.min[1], 0], [0, 0, p.max[2] - p.min[2]]])!;

/** Whether two volumes interpenetrate deeper than `slack` somewhere (boxes first; turned cuboids by their own faces). */
function volumesOverlap(a: readonly VolumeCell[], b: readonly VolumeCell[], slack: number): boolean {
  for (const p of a) for (const q of b) {
    if (!(p.min[0] + slack < q.max[0] && q.min[0] + slack < p.max[0]
      && p.min[1] + slack < q.max[1] && q.min[1] + slack < p.max[1]
      && p.min[2] + slack < q.max[2] && q.min[2] + slack < p.max[2])) continue;
    if (!p.turned && !q.turned) return true;
    // A flat (zero-thickness) box has no parallelepiped: its overlap is the boxes' (already past the slack).
    const pp = p.turned ?? (p.min.every((v, k) => p.max[k]! > v) ? boxCell(p) : undefined);
    const qq = q.turned ?? (q.min.every((v, k) => q.max[k]! > v) ? boxCell(q) : undefined);
    if (!pp || !qq || parallelepipedPenetration(pp, qq) > slack) return true;
  }
  return false;
}

const near = (a: readonly number[], b: readonly number[]): boolean => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < SAME_CONNECTOR_LDU;

/**
 * A placed part's connectors in world LDU (see the module header for the three bases), `piece` naming the part.
 * Deterministic order: table connectors, then studs, then derived anti-studs, each in the source's order.
 */
export function connectorsOf(b: ParsedBrick, mesh: LdrawPartMesh | null | undefined, piece: number): Connector[] {
  const t: [number, number, number] = [b.x, b.y, b.z];
  const local: Array<{ s: SnapPoint; basis: ConnectorBasis }> = snapsForPart(partStem(b.part)).map(s => ({ s, basis: 'table' }));
  const has = (g: SnapPoint['g'], p: readonly number[]): boolean => local.some(({ s }) => s.k === 'cyl' && s.g === g && near(s.p, p));
  // The mesh's drawn studs and the ones its stud-group primitives place (`groupStuds`, never drawn).
  const studs = [...(mesh?.studs ?? []), ...(mesh?.groupStuds ?? [])];
  for (const st of studs) {
    if (!has('M', st.center)) local.push({ s: { k: 'cyl', g: 'M', r: st.radius, p: st.center, a: st.up }, basis: 'mesh-stud' });
  }
  if (mesh && mesh.triangles.length) {
    const bottom = mesh.bounds.max[1];
    for (const st of studs) {
      // A stud rising up (LDraw -y) on a face above the part's bottom: an anti-stud sits under it on the bottom face.
      if (st.up[1] > -VERTICAL_COS || bottom <= st.center[1]) continue;
      const p: [number, number, number] = [st.center[0], bottom, st.center[2]];
      if (!has('F', p)) local.push({ s: { k: 'cyl', g: 'F', r: st.radius, p, a: [0, 1, 0] }, basis: 'derived-antistud' });
    }
  }
  return local.map(({ s, basis }) => ({ ...placeSnap(piece, s, b.rot, t), basis }));
}

/** Every connector of a part list, its pieces numbered by their index in the list. */
const connectorsOfAll = (bricks: readonly ParsedBrick[], meshes: Meshes): Connector[] => bricks.flatMap((b, i) => connectorsOf(b, meshes.get(b.part), i));

/** Indices of the connectors another piece's connector already meets (a stud under an anti-stud). */
function engaged(snaps: readonly Connector[], hash: SnapHash): Set<number> {
  const out = new Set<number>();
  snaps.forEach((s, i) => { if (meetingSnaps(hash, s).some(j => snaps[j]!.piece !== s.piece)) out.add(i); });
  return out;
}

/** The build a group snaps into: its parts, their boxes and connectors, which connectors are taken, and its lattice anchor. */
export interface SnapBuild {
  bricks: readonly ParsedBrick[];
  meshes: Meshes;
  /** Whole-part world boxes (candidate pairs for the overlap test). */
  boxes: Box[];
  /** The volume reader (shared with the groups judged against this build). */
  volumes: PartVolumes;
  snaps: Connector[];
  hash: SnapHash;
  /** Indices into `snaps` already joined to another part of the build: not free. */
  occupied: Set<number>;
  /** The lattice origin: a point every lattice pose's pivot lands on, plus whole steps. */
  anchor: Vec3;
  /**
   * How many of the leading parts are the SOURCE's own, where the source placed them (a site's set, less what was
   * lifted). A group put back at its home pose is not re-judged against them for overlap: the set's builder placed
   * those pairs so (10261's tyre sits 6.4 LDU into its car base by the volumes); its joints are still required.
   */
  sourceParts: number;
}

/** The first vertical connector (a stud or anti-stud), in piece order: a point on the parts' own stud lattice. */
function firstVertical(snaps: readonly Connector[], gender?: 'M'): Vec3 | undefined {
  const s = snaps.find(c => Math.abs(c.ay) > VERTICAL_COS && (!gender || c.g === gender));
  return s && [s.x, s.y, s.z];
}

/**
 * A build to snap into. `anchor` defaults to the build's first vertical stud (a point of its own stud lattice); a
 * build with none anchors at its first part's origin.
 */
export function snapBuild(bricks: readonly ParsedBrick[], meshes: Meshes, options: { anchor?: Vec3; volumes?: PartVolumes; sourceParts?: number } = {}): SnapBuild {
  const snaps = connectorsOfAll(bricks, meshes);
  const hash = hashSnaps(snaps);
  const first = bricks[0];
  const anchor = options.anchor ?? firstVertical(snaps, 'M') ?? (first ? [first.x, first.y, first.z] : [0, 0, 0]);
  return { bricks, meshes, boxes: bricks.map(b => placementWorldBox(b, meshes.get(b.part))), volumes: options.volumes ?? partVolumes(), snaps, hash, occupied: engaged(snaps, hash), anchor, sourceParts: options.sourceParts ?? 0 };
}

/** A group being carried: its parts where they were, the pivot it turns about, and a label. */
export interface CarriedGroup {
  label: string;
  bricks: ParsedBrick[];
  meshes: Meshes;
  /** The group's first vertical connector (else its first part's origin): the point a pose puts on the lattice. */
  pivot: Vec3;
  /** How many connectors its parts carry (`no-connectors` when none). */
  connectors: number;
  /** Lifted from the site's source: `bricks` are then its HOME pose, where the source placed them (`SnapBuild.sourceParts`). */
  fromSource: boolean;
}

/** A group to carry, from its parts as they stand. */
export function carriedGroup(label: string, bricks: readonly ParsedBrick[], meshes: Meshes, fromSource = false): CarriedGroup {
  const snaps = connectorsOfAll(bricks, meshes);
  const first = bricks[0];
  return { label, bricks: [...bricks], meshes, pivot: firstVertical(snaps) ?? (first ? [first.x, first.y, first.z] : [0, 0, 0]), connectors: snaps.length, fromSource };
}

/** A lattice pose: quarter turns about the vertical through the pivot, then the pivot at `anchor + cell * step`. */
export interface SnapPose { turns: 0 | 1 | 2 | 3; cell: [number, number, number] }

const STEP: Vec3 = [LATTICE_ACROSS_LDU, LATTICE_UP_LDU, LATTICE_ACROSS_LDU];

/** Where a pose puts the pivot. */
const pivotAt = (build: SnapBuild, pose: SnapPose): Vec3 => [0, 1, 2].map(a => build.anchor[a]! + pose.cell[a]! * STEP[a]!) as Vec3;

/** Row-major 3 x 3 product. */
function mul(a: readonly number[], b: readonly number[]): number[] {
  const o: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!);
  return o;
}

/** The group's parts at a pose (new placements; the group is not changed). */
export function posedBricks(group: CarriedGroup, build: SnapBuild, pose: SnapPose): ParsedBrick[] {
  const T = turnMatrix(pose.turns), p = group.pivot, to = pivotAt(build, pose);
  return group.bricks.map(b => {
    const rel = [b.x - p[0], b.y - p[1], b.z - p[2]];
    // Exact quarter turns: T's entries are -1, 0, 1, so no float noise is added to a position or a rotation.
    return {
      ...b,
      x: T[0] * rel[0]! + T[1] * rel[1]! + T[2] * rel[2]! + to[0],
      y: T[3] * rel[0]! + T[4] * rel[1]! + T[5] * rel[2]! + to[1],
      z: T[6] * rel[0]! + T[7] * rel[1]! + T[8] * rel[2]! + to[2],
      rot: pose.turns ? mul(T, b.rot ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]) : b.rot,
    };
  });
}

/** The lattice pose nearest a point the pivot should go to (the carried group's drop point). */
export function poseNear(build: SnapBuild, _group: CarriedGroup, target: Vec3, turns: SnapPose['turns']): SnapPose {
  const cell = [0, 1, 2].map(a => Math.round((target[a]! - build.anchor[a]!) / STEP[a]!) + 0) as [number, number, number];
  return { turns, cell };
}

/** A part named in a verdict: its index (in the build, or in the group) and its id. */
export interface PartRef { index: number; part: string }
/** One joint an accepted snap makes: which group part's connector meets which build part's. */
export interface SnapJoint { groupPart: PartRef; buildPart: PartRef; kind: string }
/** Why a snap was refused (D19). */
export type SnapRefusal =
  | { reason: 'overlap'; groupPart: PartRef; buildPart: PartRef }
  | { reason: 'no-connector-met' }
  | { reason: 'no-connectors'; parts: string[] }
  | { reason: 'cannot-judge'; part: PartRef; side: 'group' | 'build' };
/** The judge's answer: accepted with its joints and placed parts, or refused with its reason and a sentence. */
export type SnapVerdict =
  | { ok: true; joints: SnapJoint[]; bricks: ParsedBrick[] }
  | ({ ok: false; message: string } & SnapRefusal);

const refuse = (r: SnapRefusal, message: string): SnapVerdict => ({ ok: false, message, ...r });

/** Judge a carried group at a lattice pose against a build (module header). Pure. */
export function judgeSnap(build: SnapBuild, group: CarriedGroup, pose: SnapPose): SnapVerdict {
  if (!group.connectors) {
    const parts = group.bricks.map(b => b.part);
    return refuse({ reason: 'no-connectors', parts }, `${group.label}: no part carries a connector (${parts.slice(0, 3).join(', ')}${parts.length > 3 ? ', ...' : ''}), so the snap cannot be judged.`);
  }
  const placed = posedBricks(group, build, pose);
  const gsnaps = connectorsOfAll(placed, group.meshes);
  const internal = engaged(gsnaps, hashSnaps(gsnaps));
  // Joints: a FREE group connector meeting a FREE build connector.
  const joints: SnapJoint[] = [];
  const joined = new Set<string>();
  gsnaps.forEach((s, i) => {
    if (internal.has(i)) return;
    for (const j of meetingSnaps(build.hash, s)) {
      if (build.occupied.has(j)) continue;
      const bs = build.snaps[j]!;
      const key = `${s.piece}:${bs.piece}`;
      if (!joined.has(key)) joints.push({ groupPart: { index: s.piece, part: placed[s.piece]!.part }, buildPart: { index: bs.piece, part: build.bricks[bs.piece]!.part }, kind: `${s.k}${s.g}-${bs.k}${bs.g}` });
      joined.add(key);
    }
  });
  // Overlap: the placed parts' boxes against the build's, in one index space (build first, then the group).
  const gboxes = placed.map(b => placementWorldBox(b, group.meshes.get(b.part)));
  const boxes = [...build.boxes, ...gboxes];
  const n = build.boxes.length;
  const groupIdx = gboxes.map((_, i) => n + i), buildIdx = build.boxes.map((_, i) => i);
  const volumeOf = new Map<number, VolumeCell[]>();
  const vol = (k: number): VolumeCell[] => {
    let v = volumeOf.get(k);
    if (!v) volumeOf.set(k, v = k < n ? build.volumes.cellsOf(build.bricks[k]!, build.meshes.get(build.bricks[k]!.part)) : build.volumes.cellsOf(placed[k - n]!, group.meshes.get(placed[k - n]!.part)));
    return v;
  };
  // Home: a source group back exactly where the source placed it is not re-judged against the source's own parts.
  const home = group.fromSource && placed.every((p, i) => {
    const o = group.bricks[i]!;
    // Within float noise: the pose subtracts and re-adds the pivot.
    return Math.abs(p.x - o.x) < 1e-6 && Math.abs(p.y - o.y) < 1e-6 && Math.abs(p.z - o.z) < 1e-6
      && (p.rot ?? IDENTITY).every((v, k) => Math.abs(v - (o.rot ?? IDENTITY)[k]!) < 1e-9);
  });
  for (const bi of touchingIndices(boxes, groupIdx, buildIdx, -OVERLAP_SLACK_LDU)) {
    if (home && bi < build.sourceParts) continue;
    // Which group part overlaps it by VOLUME.
    const gi = touchingIndices(boxes, [bi], groupIdx, -OVERLAP_SLACK_LDU).map(k => k - n)
      .find(k => volumesOverlap(vol(n + k), vol(bi), OVERLAP_SLACK_LDU));
    if (gi === undefined) continue;
    const groupPart = { index: gi, part: placed[gi]!.part }, buildPart = { index: bi, part: build.bricks[bi]!.part };
    return refuse({ reason: 'overlap', groupPart, buildPart }, `${group.label}: ${groupPart.part} would be inside ${buildPart.part} (build part ${bi}).`);
  }
  if (joints.length) return { ok: true, joints, bricks: placed };
  // Nothing met. If a part at the contact carries no connector, the judge cannot say it is not joined.
  const pieceHas = (snaps: readonly Connector[]): Set<number> => new Set(snaps.map(s => s.piece));
  const buildHas = pieceHas(build.snaps), groupHas = pieceHas(gsnaps);
  const touchingBuild = touchingIndices(boxes, groupIdx, buildIdx, CONTACT_TOL_LDU);
  const mute = touchingBuild.find(bi => !buildHas.has(bi));
  if (mute !== undefined) {
    const part = { index: mute, part: build.bricks[mute]!.part };
    return refuse({ reason: 'cannot-judge', part, side: 'build' }, `${group.label}: it rests on ${part.part}, which carries no connector, so the snap cannot be judged.`);
  }
  if (touchingBuild.length) {
    const muteGroup = touchingIndices(boxes, touchingBuild, groupIdx, CONTACT_TOL_LDU).map(k => k - n).find(k => !groupHas.has(k));
    if (muteGroup !== undefined) {
      const part = { index: muteGroup, part: placed[muteGroup]!.part };
      return refuse({ reason: 'cannot-judge', part, side: 'group' }, `${group.label}: its ${part.part} touches the build but carries no connector, so the snap cannot be judged.`);
    }
  }
  return refuse({ reason: 'no-connector-met' }, `${group.label}: none of its connectors meets a free connector of the build here.`);
}

// ─── Carry: a build site and its intents ──────────────────────────────────────────────────────────

/** A group placed into the site by an accepted snap: its label and parts as placed. */
export interface PlacedGroup { label: string; bricks: ParsedBrick[] }

/** One intent and its outcome. */
export type SiteEvent =
  | { intent: 'lift'; group: string; parts: number }
  | { intent: 'snap'; group: string; pose: SnapPose; ok: boolean; reason?: string }
  | { intent: 'cancel'; group: string };

/** A build site: plain data, every intent a pure step returning a new site. */
export interface BuildSite {
  name: string;
  /** The parts standing in the site now (the source's, less what was lifted, plus what was placed). */
  bricks: ParsedBrick[];
  index: PieceGroupIndex;
  meshes: Meshes;
  /** The build the carried group would snap into (the standing parts). */
  build: SnapBuild;
  /** The group in hand: the index's group, its parts as lifted, and the parts the lift removed (for a cancel). */
  carried?: { group: CarriedGroup; source: PieceGroup; removed: number[]; before: ParsedBrick[] };
  /** Groups placed by accepted snaps, in order (D20's sections). */
  placed: PlacedGroup[];
  journal: SiteEvent[];
}

/** A site over a placed source and its piece-group index. */
export function newBuildSite(name: string, bricks: readonly ParsedBrick[], index: PieceGroupIndex, meshes: Meshes): BuildSite {
  return { name, bricks: [...bricks], index, meshes, build: snapBuild(bricks, meshes, { sourceParts: bricks.length }), placed: [], journal: [] };
}

/**
 * Lift a group of the source's index out of the site (its whole subtree). Throws when a group is already carried or
 * the id is unknown: an intent the server would refuse before it reached the world.
 * # TODO(sim-piece-groups-lift-after-snap): part indices are the SOURCE's, so a group can be lifted only before any
 * snap has changed `bricks`; a placed group's own parts are not re-indexed as a liftable group yet.
 */
export function liftGroup(site: BuildSite, groupId: string): BuildSite {
  if (site.carried) throw new Error(`${site.name}: ${site.carried.group.label} is already carried`);
  if (site.placed.length || site.bricks.length !== site.index.parts) throw new Error(`${site.name}: lifting after a snap is not supported yet (TODO(sim-piece-groups-lift-after-snap))`);
  const source = allPieceGroups(site.index).find(g => g.id === groupId);
  if (!source) throw new Error(`${site.name}: no group ${groupId}`);
  const lifted = new Set(source.partIndices);
  const bricks = site.bricks.filter((_, i) => !lifted.has(i));
  return {
    ...site, bricks, build: snapBuild(bricks, site.meshes, { anchor: site.build.anchor, volumes: site.build.volumes, sourceParts: bricks.length }),
    carried: { group: carriedGroup(source.label, source.partIndices.map(i => site.bricks[i]!), site.meshes, true), source, removed: source.partIndices, before: site.bricks },
    journal: [...site.journal, { intent: 'lift', group: source.label, parts: source.partCount }],
  };
}

/** Snap the carried group at a pose: on ACCEPT it joins the site's parts; on refusal it stays in hand. */
export function snapCarried(site: BuildSite, pose: SnapPose): { site: BuildSite; verdict: SnapVerdict } {
  const carried = site.carried;
  if (!carried) throw new Error(`${site.name}: nothing is carried`);
  const verdict = judgeSnap(site.build, carried.group, pose);
  const event: SiteEvent = { intent: 'snap', group: carried.group.label, pose, ok: verdict.ok, ...(verdict.ok ? {} : { reason: verdict.reason }) };
  if (!verdict.ok) return { site: { ...site, journal: [...site.journal, event] }, verdict };
  const bricks = [...site.bricks, ...verdict.bricks];
  const { carried: _held, ...rest } = site;
  return {
    site: { ...rest, bricks, build: snapBuild(bricks, site.meshes, { anchor: site.build.anchor, volumes: site.build.volumes, sourceParts: site.build.sourceParts }), placed: [...site.placed, { label: carried.group.label, bricks: verdict.bricks }], journal: [...site.journal, event] },
    verdict,
  };
}

/** Put the carried group back where it was lifted from. */
export function cancelCarry(site: BuildSite): BuildSite {
  const carried = site.carried;
  if (!carried) return site;
  const { carried: _held, ...rest } = site;
  return { ...rest, bricks: carried.before, build: snapBuild(carried.before, site.meshes, { anchor: site.build.anchor, volumes: site.build.volumes, sourceParts: carried.before.length }), journal: [...site.journal, { intent: 'cancel', group: carried.group.label }] };
}

// ─── D20: a creation as an LDraw MPD ───────────────────────────────────────────────────────────────

/** A name safe in an MPD `0 FILE` line and a type-1 reference (as the brickgen writer names its files). */
const fileSafe = (label: string): string => label.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'group';

/** An LDraw colour token: a direct colour (`0x2RRGGBB`, `0x3RRGGBB`) in hex, a palette code in decimal. */
const colourToken = (c: number): string => (c >= 0x2000000 ? `0x${c.toString(16).toUpperCase()}` : String(c));

/**
 * A creation's placed groups as an LDraw MPD (D20): a main file placing one section per group at identity, each
 * section holding its group's parts in world LDU. Section names are unique (`_2`, `_3` on a repeated label). Numbers
 * are written as the brickgen writer writes them (`formatNumber`: at most 4 decimals), so a part reads back where it
 * was to 1e-4 LDU.
 */
export function creationMpd(name: string, groups: ReadonlyArray<{ label: string; bricks: readonly ParsedBrick[] }>): string {
  const used = new Map<string, number>();
  const files = groups.map(g => {
    const base = fileSafe(g.label);
    const k = (used.get(base) ?? 0) + 1;
    used.set(base, k);
    return `${k > 1 ? `${base}_${k}` : base}.ldr`;
  });
  const main = `${fileSafe(name)}.ldr`;
  const identity = '0 0 0 1 0 0 0 1 0 0 0 1';
  const lines = [`0 FILE ${main}`, `0 ${name}`, `0 Name: ${main}`, '0 Author: craftmatic', ...files.map(f => `1 16 ${identity} ${f}`), ''];
  groups.forEach((g, k) => {
    lines.push(`0 FILE ${files[k]}`, `0 ${g.label}`, `0 Name: ${files[k]}`);
    for (const b of g.bricks) {
      const r = b.rot ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
      lines.push(`1 ${colourToken(b.color)} ${[b.x, b.y, b.z, ...r].map(formatNumber).join(' ')} ${b.part}`);
    }
    lines.push('');
  });
  return lines.join('\n');
}
