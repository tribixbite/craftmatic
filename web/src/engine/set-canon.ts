/**
 * Per-set canon: the few facts about a LEGO set that cannot be read from its
 * parts or its title, keyed by SET NUMBER.
 *
 * Everything else the playable export knows is inferred - vehicles from wheels
 * and hulls, figures from torsos, doors from leaf moulds, slides and lifts
 * from their moulds and geometry - and stays that way. This table is the ONE
 * place for a hint a set needs that inference cannot supply: which of its
 * small sub-builds is a MOUNT a figure rides (11390's Flying Nimbus, a golden
 * cloud that reads as a heap of yellow slopes to every detector), what it
 * flies like and what its rider does. Later hints (a seat, a facing, a scale)
 * belong here too, as new optional fields of `SetCanon`, never as a regex on
 * the title in a pipeline file (the 76252 / 10300 special cases in
 * playable-components.ts and playable-addon.ts predate this table).
 *
 * A canon entry NAMES a feature; it never keys on part ids or coordinates,
 * because the model file may not exist yet when the entry is written (11390
 * was written 2026-09-29 for a set released 2026-11-01) and a set has many
 * sources (LDR, MPD, LXF, .io) whose ids differ. The detector that finds the
 * feature (`bedrock-flyer.ts` `findMounts`) is generic and its failure is
 * loud: a canon mount none was found for is reported in the export, and the
 * export still succeeds without it.
 *
 * The set number is read from wherever the export gets its name: the LEGO
 * tab's label (`Dragon Ball: Shenron & Goku (11390-1)`), the CLI's `--label`
 * (the same text), the pack stem, or the source provenance's `setNum`.
 */

import colorClasses from './ldraw-color-classes.json' with { type: 'json' };

/** What a mount looks like: decides the colour family the detector wants and the in-game words. */
export type MountStyle = 'cloud';
/** How a mount moves under a player: `flyer` is the free-flying hover mount (bedrock-vehicle.ts `VehicleMotion`). */
export type MountMotion = 'flyer';
/** What the mount's own figure does with it: `orbit` flies a closed loop around the set on its own (bedrock-rides.ts). */
export type CompanionBehaviour = 'orbit';

export interface CanonMount {
  style: MountStyle;
  motion: MountMotion;
  /** The figure standing on the mount keeps it and flies it around the model; absent: the mount is only the player's to summon. */
  companion?: CompanionBehaviour;
  /** The mount's name in the pack (entity names, the export report); default: the style. */
  label?: string;
  /** The HUD word while riding (ASCII, no bare `%`); default: the label upper-cased. */
  hud?: string;
  /**
   * Where the mount is in the set's source, LDraw units, for a source where NO figure stands on it (the official
   * 11390 file sets Goku aside on the ground and fixes his Kintoun to the dragon's coil with a grey bracket): the
   * cluster of the style's colours nearest this point is the mount (only its colours join it, so a bracket or bar
   * of another colour does not make it the model), and a figure standing on nothing - else any figure left - rides
   * it. Used only when no figure is found standing on a mount.
   */
  at?: readonly [number, number, number];
}

export interface SetCanon {
  /** The LEGO set number without its `-1` suffix. */
  setNumber: string;
  /** The set's name, for the reader; nothing keys on it. */
  name: string;
  /** Mounts a figure of the set rides (each is found by `findMounts`, one figure each). */
  mounts?: CanonMount[];
  /**
   * The set is a LANDMARK meant to be shown at 400 %: its shell is split on the finer landmark lattice
   * (bedrock-building-shell.ts `shellLatticeFor`, `LANDMARK_SHELL_LATTICE`), so a player standing near it at 400 %
   * is within draw reach of the chunk roots of what they see (cull-400, the user 2026-11-25: "only do the 400%
   * fix for models we want 400% - like notre dame, sagrada familia, etc"). It costs ~2-3x the shell entities, so it
   * is named per set here, never inferred from a title.
   */
  landmark?: true;
  /** Brick-built creatures of the set that walk as figures (FIG-09; `CanonCreature`, creature-rig.ts). */
  creatures?: CanonCreature[];
}

// ─── Creatures (FIG-09) ──────────────────────────────────────────────────────
// A brick-built creature (no minifig torso: 11389's Rocky is a steering-wheel
// body with five clipped-on limbs) is found and segmented by a GENERAL rule
// (creature-rig.ts `classifyCreature`: a body on an axis, three or more limbs
// reaching out from it to the ground). The canon only CONFIRMS one: it names
// the creature and says where in the source it stands, so nothing in an
// unnamed set (a plant, a lamp, a chair) is ever taken for an animal.

/**
 * A source placement the converter put in the wrong place, and where it goes. `part` is the part stem
 * (`partStem`), `at` where the faulty source puts its origin (LDU, matched within `CREATURE_CORRECTION_TOLERANCE_LDU`),
 * `to` the placement's corrected origin and row-major rotation. A correction that matches nothing (another source of
 * the set, already right) is skipped and reported, never forced.
 */
export interface CreatureCorrection { part: string; at: readonly [number, number, number]; to: { position: readonly [number, number, number]; rotation: readonly number[] }; why: string }

/** A brick-built creature the set's canon names (FIG-09). */
export interface CanonCreature {
  /** Its name in the pack (entity label, warnings). */
  name: string;
  /** A point on its body in the source, LDU: the creature is the connected cluster of small parts nearest it. */
  at: readonly [number, number, number];
  /** How far (LDU, horizontally) from `at` its parts may lie; default `CREATURE_REACH_LDU` (creature-rig.ts). */
  reachLdu?: number;
  /** Source placements to put right before anything reads the creature. */
  corrections?: readonly CreatureCorrection[];
}

/** How close (LDU) a source placement must be to a correction's `at` to be the one it means. */
export const CREATURE_CORRECTION_TOLERANCE_LDU = 3;

/** A placement pose: origin (LDU) and row-major rotation. */
interface CanonPose { position: readonly [number, number, number]; rotation: readonly number[] }

const mul3 = (a: readonly number[], b: readonly number[]): number[] => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!));
const app3 = (m: readonly number[], v: readonly number[]): [number, number, number] => [0, 1, 2].map(i => m[i * 3]! * v[0]! + m[i * 3 + 1]! * v[1]! + m[i * 3 + 2]! * v[2]!) as [number, number, number];
const r6 = (v: number): number => { const r = Math.round(v * 1e6) / 1e6; return r === 0 ? 0 : r; };
const tidy = (p: CanonPose): { position: [number, number, number]; rotation: number[] } => ({ position: p.position.map(r6) as [number, number, number], rotation: p.rotation.map(r6) });

/**
 * A pose from a source in a frame mirrored in Z (the clego `DbixConvV2` / `LDR` conversions of an LXFML) as the
 * fixed converter writes it: the origin's z negated and the rotation conjugated by the mirror, `S·M·S`. Measured on
 * 11389: the Rocky placements V3's solver left alone (the 3070b tile's rotation, the wheel, the plates) obey it.
 */
function unmirroredZ(p: CanonPose): CanonPose {
  const m = p.rotation;
  return { position: [p.position[0], p.position[1], -p.position[2]], rotation: [m[0]!, m[1]!, -m[2]!, m[3]!, m[4]!, -m[5]!, -m[6]!, -m[7]!, m[8]!] };
}

/** `pose` turned `deg` about the vertical line through `centre` (x, z), LDU: +X turns toward +Z (the bearing `atan2(z, x)` grows). */
function turnedPose(pose: CanonPose, centre: readonly [number, number], deg: number): CanonPose {
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
  const R = [c, 0, -s, 0, 1, 0, s, 0, c];
  const d = app3(R, [pose.position[0] - centre[0], 0, pose.position[2] - centre[1]]);
  return { position: [centre[0] + d[0], pose.position[1], centre[1] + d[2]], rotation: mul3(R, pose.rotation) };
}

/**
 * 11389 Rocky's two `93609` limbs, from the set's LXFML.
 *
 * Evidence (2026-12-18, FIG-09). `DbixConvV2/11389.ldr` (and `LDR/11389.ldr`) is the LXFML `DBIX_LXFML/11389.lxfml`
 * converted in a frame mirrored in Z against `DbixConvV3/11389.ldr`, the index's first pick (`unmirroredZ`). Rocky's
 * body is a small steering wheel (`bl_7610`, rim radius 22.3 LDU at y -35.4, centre x 270, z 70 in V3). In the LXFML
 * four limbs clip onto its rim at one radius (20 LDU) and one height (y -35.25), at bearings that in V3's frame are
 * 18 (`bl_3171` claw), 162 and 306 (`76116` arms) and 234 (`93609`) degrees: a regular pentagon with the slot at 90
 * empty. The second `93609` lies 35 LDU out along exactly that 90-degree bearing, unclipped (an instruction step's
 * "attach here" offset). V3 keeps the claw and both arms on the rim at those bearings (within 10 degrees, rim gaps
 * 1.2-1.4 LDU) but moved both `93609`s off it: one onto the dish top (10.9 LDU off the rim), the other to
 * (225.3, -54.25, 8.5), 75 LDU out, which the export's loose-part pass then left out. So the slot-234 `93609` goes
 * back to its LXFML pose and the other clips into the empty slot as that pose turned 216 degrees about the wheel's
 * axis (234 + 216 = 90). Nothing else of Rocky is moved. The 1 x 1 trans-clear tile (`3070b`) V3 moved along with
 * the far limb is left as the source has it: in the LXFML its box meets that limb's only at a corner (0.3-0.8 LDU
 * apart, 36 LDU from the limb's tip), so nothing shows Rocky holds it, and the loose-part pass leaves it out.
 */
const ROCKY_HUB: readonly [number, number] = [270, 70];
/** `DbixConvV2/11389.ldr` line 129, the slot-234 `93609`, in V2's own frame. */
const ROCKY_ARM_V2: CanonPose = { position: [258.232, -35.25, -53.8024], rotation: [-0.6077, -0.0186, -0.7939, -0.0135, 0.9998, -0.0132, 0.7941, 0.0027, -0.6078] };
const ROCKY_ARM_234 = unmirroredZ(ROCKY_ARM_V2);
const ROCKY: CanonCreature = {
  name: 'Rocky',
  at: [270, -35, 70],
  corrections: [
    { part: '93609', at: [225.316, -54.25, 8.4974], to: tidy(ROCKY_ARM_234), why: 'an arm skeleton 75 LDU off the body in DbixConvV3, back on the wheel rim at bearing 234 (the LXFML pose)' },
    { part: '93609', at: [270, -47.9552, 60.3069], to: tidy(turnedPose(ROCKY_ARM_234, ROCKY_HUB, 216)), why: 'the second arm skeleton, off the rim on the dish top in DbixConvV3, clipped into the empty rim slot at bearing 90' },
  ],
};
// ─── end Creatures ───────────────────────────────────────────────────────────

/**
 * The table. One entry per set that needs a hint; keep it small and say why.
 *
 * 11390 Dragon Ball: Shenron & Goku (LEGO Icons, 1,764 pieces, 2026-11-01):
 * Shenron coils around a rock pillar on a black stand; Goku rides his Flying
 * Nimbus (Kinto'un), a small brick-built golden cloud. The user's ask: the
 * cloud rideable like a flying carpet, Goku flying around the dragon on his
 * own cloud, and a new cloud for a player who taps him.
 *
 * 21061 Notre-Dame de Paris, 21063 Neuschwanstein Castle, 21065 Sagrada Familia (LEGO Architecture, the three
 * landmark buildings among the favourites): `landmark`, the sets the user wants shown at 400 % (2026-11-25).
 */
export const SET_CANON: Readonly<Record<string, SetCanon>> = {
  '11390': {
    setNumber: '11390', name: 'Dragon Ball: Shenron & Goku',
    // `at`: the official DbixConvV3/11390.ldr's Kintoun, 17 bright-light-yellow parts on a grey 99781 bracket off the
    // dragon's left coil (x -340..-262, y -364..-313, z 84..180); Goku stands apart at x -500 (output/new-11390-1214b/clusters.png).
    mounts: [{ style: 'cloud', motion: 'flyer', companion: 'orbit', label: 'Nimbus', hud: 'NIMBUS', at: [-305, -340, 135] }],
  },
  // 11389 Project Hail Mary (FIG-09): Rocky, the Eridian, walks on his five limbs (`ROCKY` above, the Creatures block).
  '11389': { setNumber: '11389', name: 'Project Hail Mary', creatures: [ROCKY] },
  '21061': { setNumber: '21061', name: 'Notre-Dame de Paris', landmark: true },
  '21063': { setNumber: '21063', name: 'Neuschwanstein Castle', landmark: true },
  '21065': { setNumber: '21065', name: 'Sagrada Familia', landmark: true },
};

/** `... (11390-1)` at the end of a label, as the LEGO tab and the CLI write it. */
const TRAILING_SET = /\((\d{4,7})(?:-\d{1,2})?\)\s*$/;
/** A set number anywhere in a stem or a file name (`11390-1-nimbus`, `11390.ldr`). */
const ANY_SET = /(?:^|[^\d])(\d{4,7})(?:-\d{1,2})?(?=$|[^\d])/;

/**
 * The set number an export is for, from the texts the export carries: the
 * label's trailing `(<set>-1)` first (the tab's own convention), then the
 * provenance's set number, then the first number in the stem or the label.
 * Only a number the canon TABLE knows is returned, so a title with a stray
 * number (`Ecto-1 (10274)`: 10274 is not in the table) never matches by
 * accident; a set the table does not name has no canon.
 */
export function canonSetNumber(label: string | undefined, stem?: string, setNum?: string): string | undefined {
  return setNumberIn(SET_CANON, label, stem, setNum);
}

/** The canon for an export, or undefined when the set has none (the common case). */
export function canonFor(label: string | undefined, stem?: string, setNum?: string): SetCanon | undefined {
  const n = canonSetNumber(label, stem, setNum);
  return n ? SET_CANON[n] : undefined;
}

/**
 * The colour family of each mount style, as LDraw colour codes plus a rule
 * for a code the list does not name (a source's own `!COLOUR`, rewritten to a
 * direct `0x2RRGGBB` by the parser). A cloud is the yellows and light oranges
 * (14 Yellow, 191 Bright Light Orange, 18/226 the light yellows, 46 Trans
 * Yellow), white and tan (a cloud's highlights and its underside), and trans
 * clear (a stand it may carry). Whether the real Nimbus is yellow or bright
 * light orange does not matter here: both are in.
 */
export const MOUNT_STYLE_COLOURS: Readonly<Record<MountStyle, { codes: readonly number[]; hue: readonly [number, number]; minSaturation: number; minLightness: number; whites: boolean }>> = {
  cloud: { codes: [14, 191, 18, 226, 15, 19, 46, 47], hue: [35, 65], minSaturation: 0.45, minLightness: 0.4, whites: true },
};

const DIRECT_OPAQUE = 0x2000000, DIRECT_ALPHA = 0x3000000;

/** The sRGB of an LDraw colour code: the LDConfig table, or a direct colour's own bits; null for a code nobody knows. */
export function ldrawColourRgb(code: number): [number, number, number] | null {
  if (code >= DIRECT_OPAQUE && code < DIRECT_OPAQUE + 0x1000000) return [(code >> 16) & 255, (code >> 8) & 255, code & 255];
  if (code >= DIRECT_ALPHA && code < DIRECT_ALPHA + 0x1000000) return [(code >> 16) & 255, (code >> 8) & 255, code & 255];
  const entry = (colorClasses as { colours: Record<string, { rgb: string }> }).colours[String(code)];
  if (!entry) return null;
  const hex = entry.rgb.replace('#', '');
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

/** Whether an LDraw colour code is see-through: the table's alpha, or a direct `0x3RRGGBB`. */
export function ldrawColourTranslucent(code: number): boolean {
  if (code >= DIRECT_ALPHA && code < DIRECT_ALPHA + 0x1000000) return true;
  const entry = (colorClasses as { colours: Record<string, { alpha?: number }> }).colours[String(code)];
  return entry?.alpha !== undefined && entry.alpha < 255;
}

/** Hue (degrees), saturation and lightness (0-1) of an sRGB triple. */
function hsl([r, g, b]: [number, number, number]): { h: number; s: number; l: number } {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2, d = max - min;
  if (d < 1e-9) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return { h, s, l };
}

/** Whether a placed colour belongs to a mount style's family (see `MOUNT_STYLE_COLOURS`). */
export function isMountColour(style: MountStyle, code: number): boolean {
  const family = MOUNT_STYLE_COLOURS[style];
  if (family.codes.includes(code)) return true;
  const rgb = ldrawColourRgb(code);
  if (!rgb) return false;
  const { h, s, l } = hsl(rgb);
  if (family.whites && s <= 0.12 && l >= 0.85) return true;
  return h >= family.hue[0] && h <= family.hue[1] && s >= family.minSaturation && l >= family.minLightness;
}

/**
 * The set number an export is for among the keys of `table` (`canonSetNumber`'s rule, shared by every per-set
 * table): the label's trailing `(<set>-1)` first, then the provenance's set number, then the first number in the
 * stem or the label; only a number the table knows is returned.
 */
function setNumberIn(table: Readonly<Record<string, unknown>>, label: string | undefined, stem?: string, setNum?: string): string | undefined {
  const candidates: string[] = [];
  const trailing = label ? TRAILING_SET.exec(label) : null;
  if (trailing) candidates.push(trailing[1]!);
  if (setNum) { const m = /^(\d{4,7})/.exec(setNum); if (m) candidates.push(m[1]!); }
  for (const text of [stem, label]) {
    if (!text) continue;
    const m = ANY_SET.exec(text);
    if (m) candidates.push(m[1]!);
  }
  return candidates.find(c => Object.prototype.hasOwnProperty.call(table, c));
}

// ─── Crank-train mechanisms (IX-06) ──────────────────────────────────────────
//
// A set whose display model MOVES by a crank (11389's ship slides its crew
// module out, turns it and spins) is described here, in its own table so it
// never shares an entry with the rest of the canon. The generic model is
// engine/bedrock-mechanism.ts (`findCrankTrain`): it derives the ring, the
// axes, the slide distance and the turn's start from the geometry; the entry
// names the moulds that ARE the mechanism and the envelope of the part that
// slides, which the source's connections cannot tell apart from the hull it
// slides through (docs/bedrock-interactivity.md, "Mechanisms (crank trains)").

/**
 * A box in a mechanism's own frame, LDU, measured from the centre of its turn gear: `slide` along the slide axis
 * (positive = the way the crew undocks), `axial` along the turn gear's axle (positive = away from the ring), and
 * `across` along `slide x axial`. A part whose box lies inside one of these boxes slides (and turns) with the crew.
 */
export interface MechanismEnvelopeBox {
  slide: readonly [number, number];
  across: readonly [number, number];
  axial: readonly [number, number];
  /** What it holds turns with the turn gear as well as sliding (the module and its axle); false: it only slides (the carriage on the rack). */
  turns: boolean;
}

/** A display model driven by one crank: a ring it spins on, a rack it slides on, a gear the slide turns. */
export interface CanonCrankTrain {
  /** The LEGO set number without its `-1` suffix. */
  setNumber: string;
  /** The set's name, for the reader. */
  name: string;
  /** What the mechanism is called in game (entity name, the action bar). */
  label: string;
  /** The ring the whole model spins on: the moulds of its turning half (the top) and of its fixed half (the bottom). */
  ring: { turning: readonly string[]; fixed: readonly string[] };
  /** The gear rack the crew slides on (its long axis is the slide axis; the drive gear on the ring's axis sets the travel). */
  rack: readonly string[];
  /** The gear the slide turns (its axle is the turn axis) and by how much, degrees. */
  turnGear: readonly string[];
  turnDeg: number;
  /** Seconds per revolution of the spin. */
  spinPeriodSeconds: number;
  /** Where the crew is, docked (`MechanismEnvelopeBox`): the module, its axle, and the carriage on the rack. */
  crew: readonly MechanismEnvelopeBox[];
}

/**
 * 11389 Project Hail Mary (LEGO Icons, 2026). The reviews (Brickset, Jay's Brick Blog): a crank on the front of
 * the stand turns an axle up the back of its arm; a gear on the ring's axis meshes with a Technic gear rack 1 x 13
 * (64781) carrying the crew module's axle and a 4-knob gear (32072). Turned clockwise, the rack slides the crew
 * module out from between the three fuel tanks; partway, Technic bushes turn the knob gear a quarter, so the module
 * turns 90 degrees as it travels; at the rack's end the ring (Technic Turntable 60 Tooth: 88738 top on 18939
 * bottom) takes the drive and the WHOLE ship spins on the stand. Reversed, the spin stops, the module turns back
 * and slides in to rest against the engine module. No tethers, no published ratio or speed.
 *
 * `spinPeriodSeconds` 10: no speed is published, and a hand-cranked display turns slowly. Ten seconds a turn
 * (36 degrees a second) moves the radiator tips, about 6 blocks from the axis at 100 percent, at ~3.8 blocks a
 * second - under a player's walking speed (4.3), so the ship reads as calm up close and still visibly turning
 * from across the room: the calm end of a 6-10 second band.
 *
 * `crew`: measured on the docked DbixConvV3 source (2026-12-18) from the turn gear's centre: the module (the
 * tiles, plates and bars of the first build step, a bar running through the beam 64871 that holds the tanks), its
 * axle (axle pin, joiner and axle 2 on the knob gear's line) and the carriage on the rack (hub, connectors, the
 * L-liftarm to the axle pin). The rack and the knob gear are always in. Boxes, because the source's Technic
 * connections are not in the joint table and the tanks' round bricks overlap the module's bounding boxes: a
 * contact flood took the whole ship (the export's `mechanism` report lists what each box took).
 */
export const SET_MECHANISMS: Readonly<Record<string, CanonCrankTrain>> = {
  '11389': {
    setNumber: '11389', name: 'Project Hail Mary', label: 'Hail Mary',
    ring: { turning: ['88738', '18938'], fixed: ['18939'] },
    rack: ['64781'],
    turnGear: ['32072'],
    turnDeg: 90,
    spinPeriodSeconds: 10,
    crew: [
      { slide: [-155, 161], across: [-41, 39], axial: [76, 144], turns: true },
      { slide: [-12, 12], across: [-11, 9], axial: [-33, 92], turns: true },
      { slide: [-132, 10], across: [-11, 31], axial: [-32, 11], turns: false },
    ],
  },
};

/** The crank-train canon for an export (`SET_MECHANISMS`), or undefined when the set has none. */
export function mechanismCanonFor(label: string | undefined, stem?: string, setNum?: string): CanonCrankTrain | undefined {
  const n = setNumberIn(SET_MECHANISMS, label, stem, setNum);
  return n ? SET_MECHANISMS[n] : undefined;
}
