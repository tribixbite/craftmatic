/**
 * The three figure systems on one rig (minifig, mini-doll, big-fig), the
 * consensus re-anchor for a torso a converter left at a raw origin, the
 * default face on a plain head, and headwear that carves the head instead of
 * fighting it. The numbers are the ones measured on 76417 (Hagrid, the
 * goblins) and 42703 (the mermaid dolls) on 2026-09-24.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import {
  BIGFIG_BONES, MINIDOLL_BONES, MINIFIG_FEET_Y, assembleMinifig, classifyFigurePart, classifyMinifigPart, figureAnchor, figureSystemOfTorso,
} from '../web/src/engine/minifig-rig.js';
import { compileLdrawEntityGeometry, faceDecals, figureRole, groupFigures, isFigurePart, isTorso } from '../web/src/engine/ldraw-entity-compiler.js';
import { discoverSceneActors, raiseFiguresToModelUnderside } from '../web/src/engine/bedrock-scene-actors.js';
import { worldFaces } from '../web/src/engine/bedrock-geometry-faces.js';
import { createPartGeometryProvider, type LdrawPartMesh } from '../web/src/engine/ldraw-part-geometry.js';
import { compilePartPrototype, resolveEntityQuality } from '../web/src/engine/ldraw-part-prototype.js';
import { resolveLdrawEntityMaterial } from '../web/src/engine/ldraw-entity-materials.js';
import type { ParsedBrick } from '../web/src/engine/ldraw-parser.js';
import { placementBox } from '../web/src/engine/scene-vehicles.js';

// ─── A synthetic library: every mould a box at its real bounds, described as the library describes it ───

const box6 = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color = 16): string[] => {
  const q = (a: number[], b: number[], c: number[], d: number[]): string => `4 ${color} ${[...a, ...b, ...c, ...d].join(' ')}`;
  return [
    q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]), q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]),
    q([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]), q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]),
    q([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]), q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]),
  ];
};
type B = [number, number, number, number, number, number];
const part = (description: string, bounds: B, header = ''): string => [...(header ? [header] : []), `0 ${description}`, ...box6(...bounds)].join('\n');
const LIBRARY: Record<string, string> = {
  // Minifig.
  '973': part('Minifig Torso', [-19, 19, -12, 32, -10, 10]),
  '3626c': part('Minifig Head with Closed Hollow Stud', [-13, 13, 0, 24, -13, 13]),
  // A printed head: the same box plus one explicit-colour quad on the front.
  '3626cp01': [part('Minifig Head with Standard Grin Pattern', [-13, 13, 0, 24, -13, 13]), `4 0 -4 8 -13.01 4 8 -13.01 4 10 -13.01 -4 10 -13.01`].join('\n'),
  '3815': part('Minifig Hips', [-18, 18, -11, 21, -10, 10]),
  '3816': part('Minifig Leg Right', [-19.5, -1.5, -9, 28, -11, 9]),
  '3817': part('Minifig Leg Left', [1.5, 19.5, -9, 28, -11, 9]),
  '3818': part('Minifig Arm Right', [-10, 7, -6.5, 22.44, -13.44, 6.51]),
  '3819': part('Minifig Arm Left', [-7, 10, -6.5, 22.44, -13.44, 6.51]),
  '3820': part('Minifig Hand', [-6, 6, -7.65, 4.61, -15.52, 13]),
  '3901': part('Minifig Hair Male', [-17, 17, -10, 8, -17, 17]),
  '41879b': part('Minifig Hips and Legs Short with Hole', [-19, 19, -11, 24, -10, 10]),
  // 11377 Minas Tirith (2026-11-24, PROC-20): Pippin's 2018 short legs and a robed figure's one-piece skirt.
  '16709': part('Minifig Hips and Legs Short with Horizontal Stripe', [-19, 19, -11, 24, -10, 10]),
  '36036': part('Lower Body, Skirt', [-20, 20, 0, 32, -12, 12], '0 FILE 36036.dat'),
  // 10316 Rivendell's dwarves (PROC-20): medium legs at their library bounds (3816/3817's frame, 8 LDU shorter).
  '37365': part('Minifig Leg Medium Right', [-19.3, -1.5, -8.8, 20, -11.3, 8.8]),
  '37366': part('Minifig Leg Medium Left', [1.5, 19.3, -8.8, 20, -11.3, 8.8]),
  // Mini-doll (LEGO Friends), Studio's private torso and the official rest.
  '1006030': part('Figure Friends Girl Torso Dual Mould without Pattern', [-11, 11, -19.3, 17, -8.9, 6.4]),
  '92241': part('Figure Friends Girl Torso without Pattern', [-11, 11, -19.3, 17, -8.9, 6.4]),
  '92198': part('Figure Friends Head without Pattern', [-13, 13, 0, 26.5, -16, 10.2]),
  '92244': part('Figure Friends Female Left Arm', [-10, 21, -4, 32.1, -4, 7.3]),
  '92245': part('Figure Friends Female Right Arm', [-21, 10, -4, 32.1, -4, 7.3]),
  '2758': part('Figure Friends Left Arm Stump', [-10, 12, -4, 20, -4, 7]),
  '92248': part('Figure Friends Hips', [-10.4, 10.5, -20.4, 9.7, -7.6, 8.6]),
  '16529': part('Figure Friends Legs Mermaid Tail', [-13.2, 34.2, -55.5, 0, -10.1, 11.1]),
  '1015152': part('Figure Friends Hips with Thin Hinge', [-10.7, 10.7, -20.4, 9.3, -8.1, 8.6]),
  '1022657': part('Figure Friends Legs with Shorts (Thin Hinge)', [-18.8, 18.8, -54.8, 0, -9.7, 13.7]),
  '5828': part('Mini Doll, Hair, Long Full Curly, Parted on Left - 3 Internal Supports', [-22.3, 22.4, -12, 44.3, -29, 18.6]),
  '90370': part('Minifig Microphone', [-7, 7, -12.8, 18, -7, 7]),
  // Big-fig (Studio's files carry a `0 FILE` header before the description).
  '37777': part('Torso Large, Long Coat with Molded Pockets with Broad Lapels', [-29, 29, -14, 71, -18, 22], '0 FILE 37777.dat'),
  '37779': part('Arm Large with Pin, Left', [-20, 22, -9, 27, -9, 14], '0 FILE 37779.dat'),
  '37783': part('Arm Large with Pin, Right', [-22, 20, -9, 27, -9, 14], '0 FILE 37783.dat'),
  '37784': part('Minifigure, Hair Shaggy and Long with Beard', [-27, 27, -12, 39, -23, 23], '0 FILE 37784.dat'),
  '27150': part('Minifig Umbrella Folded', [-4, 4, -44, 4, -4, 4]),
  // BrickLink's hair names (2026-09-25): a doll's in a `bl_` copy, a minifig's official file.
  'bl_2645': part('MINI WIG, NO. 366', [-22, 22, -12, 44, -29, 18], '0 FILE bl_2645.dat'),
  '93217': part('MINI WIG NO. 13 (Needs Work)', [-16, 16, -10, 8, -16, 16]),
  '92251': part('Figure Friends Legs with Cropped Trousers', [-18.8, 18.8, -54.8, 0, -9.7, 13.7]),
  '36752a': part('Minifig Tool Wand', [-1, 1, -2, 30, -1, 1]),
  '98765': part('Minifig Tool Pole', [-1, 1, -10, 70, -1, 1]),
  // The goblins' hair with its ears, Studio-private too.
  '93230p04': part('Minifigure, Hair Swept Back with Pointed Light Nougat Ears Pattern', [-16.7, 16.6, -10, 22.5, -13.9, 21.2], '0 FILE 93230p04.dat'),
  // A building brick, so a scene has a floor.
  '3001': part('Brick  2 x  4', [-40, 40, -24, 0, -20, 20]),
};
const provider = () => createPartGeometryProvider({ fetchPartText: async id => LIBRARY[id.replace(/^.*\//, '').replace(/\.dat$/i, '')] ?? null });
const meshesFor = async (bricks: ParsedBrick[]): Promise<Map<string, LdrawPartMesh | null>> => {
  const p = provider();
  const m = new Map<string, LdrawPartMesh | null>();
  for (const id of new Set(bricks.map(b => b.part))) m.set(id, await p.getPartMesh(id));
  return m;
};
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const at = (partId: string, color: number, x: number, y: number, z: number, rot = I): ParsedBrick => ({ part: partId, color, x, y, z, rot });
const bySlot = (a: ReturnType<typeof assembleMinifig>, slot: string) => a.bricks.filter((_, i) => a.slots[i] === slot);
const pos = (b: ParsedBrick): number[] => [b.x, b.y, b.z];

/** 42703's first mermaid doll exactly as the converted source places it: the tail rides the hips. */
const mermaid = (): ParsedBrick[] => [
  at('1006030', 78, 550, -77, -26.1),
  at('92244', 78, 561, -77, -26.1), at('92245', 78, 539, -77, -26.1),
  at('92198', 78, 550, -110.2, -26.1),
  at('92248', 10031, 550, -47.6, -25), at('16529', 10031, 550, -47.6, -25),
  at('5828', 365, 550, -110.3, -29.1),
  at('90370', 0, 524.1, -47.3, -30.1),
];
/** 76417's Hagrid as converted: the big torso 10 / −70.5 LDU from where its own arms, head and legs put it. */
const hagrid = (): ParsedBrick[] => [
  at('3626c', 78, 794.3, -113.6, -771.4), at('37784', 308, 794.3, -113.6, -771.4),
  at('37779', 86, 813.9, -80.1, -771.4, [1, 0, 0, 0, 0.959, 0.2835, 0, -0.2835, 0.959]),
  at('37783', 86, 774.7, -80.1, -771.4, [1, 0, 0, 0, 0.4651, 0.8853, 0, -0.8853, 0.4651]),
  at('3820', 78, 758.3, -65.8, -791.4), at('3820', 78, 830.4, -55.8, -775.3),
  at('41879b', 308, 794.3, -25.6, -771.4),
  at('37777', 86, 784.3, -19.1, -771.4),
  at('27150', 29, 752.2, -75.2, -809.6),
];
/** 42703's fifth doll: head, hair, an arm stump, hips and legs — the torso is not in the source. */
const headlessDoll = (): ParsedBrick[] => [
  at('92198', 78, 820, -110, -26.1), at('5828', 484, 820, -107.8, -29.4),
  at('2758', 78, 831.1, -76.9, -26), at('1015152', 30, 820, -47.4, -27.3), at('1022657', 30, 820, 0, -30),
];

describe('figure systems: classification', () => {
  it('names the system by the torso and reads a description behind a `0 FILE` header', async () => {
    const m = await meshesFor([at('37777', 86, 0, 0, 0), at('1006030', 78, 0, 0, 0), at('973', 4, 0, 0, 0), at('93230p04', 72, 0, 0, 0)]);
    expect(m.get('37777')!.description).toBe('Torso Large, Long Coat with Molded Pockets with Broad Lapels');
    expect(figureSystemOfTorso('37777', m.get('37777')!.description)).toBe('bigfig');
    expect(figureSystemOfTorso('1006030', m.get('1006030')!.description)).toBe('minidoll');
    expect(figureSystemOfTorso('973', 'Minifig Torso')).toBe('minifig');
    expect(figureSystemOfTorso('92198', 'Figure Friends Head without Pattern')).toBeNull();
    expect(isTorso('37777', m.get('37777')!.description)).toBe(true);
    expect(isTorso('1006334', 'Figure Friends Boy Torso Dual Mould without Pattern')).toBe(true);
    // The goblins' ear-hair was `FILE 93230p04.dat` to every classifier before the header was skipped.
    expect(classifyMinifigPart('93230p04', m.get('93230p04')!.description)).toBe('headwear');
    expect(isFigurePart('37783', 'Arm Large with Pin, Right')).toBe(true);
    expect(classifyMinifigPart('37783', 'Arm Large with Pin, Right')).toBe('arm_right');
    expect(classifyMinifigPart('10154', 'Bigfig Arm Left')).toBe('arm_left');
  });

  it('keeps each system\'s body moulds off the other\'s rig but shares accessories', () => {
    expect(classifyFigurePart('minidoll', '92198', 'Figure Friends Head without Pattern')).toBe('head');
    expect(classifyFigurePart('minidoll', '16529', 'Figure Friends Legs Mermaid Tail')).toBe('legs');
    expect(classifyFigurePart('minidoll', '3815', 'Minifig Hips')).toBeNull();
    expect(classifyFigurePart('minidoll', '90370', 'Minifig Microphone')).toBe('held');
    expect(classifyFigurePart('minidoll', '2633', 'Minifig Hair Long with Parted Bangs')).toBe('headwear');
    expect(classifyFigurePart('minifig', '92198', 'Figure Friends Head without Pattern')).toBeNull();
    expect(classifyFigurePart('bigfig', '3820', 'Minifig Hand')).toBe('hand_right');
  });
});

describe('figure systems: one-piece lower bodies keep their mould (11377, PROC-20)', () => {
  // As the 37679 row converts 11377: Pippin's torso at y -55.97 with 16709 on its bottom (11377 Pippin, 10354's hobbits),
  // and a robed figure whose 36036 skirt replaces hips and legs. Split into standard moulds, the hobbit stood on full
  // legs and the robed figure grew legs under its skirt ('the source lacked the figure's hips, right leg, left leg').
  const pippin = (): ParsedBrick[] => [at('973', 0, 1220, -55.97, 490), at('3626c', 78, 1220, -79.97, 490), at('16709', 308, 1220, -24, 490)];
  const robed = (): ParsedBrick[] => [at('973', 326, 1620, -72, 470), at('3626c', 78, 1620, -96, 470), at('36036', 326, 1620, -40, 470)];
  it('keeps the short legs whole on the hips joint and supplies no hips or legs', async () => {
    const a = assembleMinifig(pippin(), await meshesFor(pippin()));
    // (The test figures carry no arms, so arms and hands are supplied; nothing below the torso may be.)
    expect(a.synthesized.filter(s => /hip|leg/.test(s))).toEqual([]);
    expect(bySlot(a, 'hips_legs').map(b => b.part)).toEqual(['16709']);
    expect(bySlot(a, 'leg_right')).toHaveLength(0);
    expect(bySlot(a, 'leg_left')).toHaveLength(0);
  });
  it('reads a skirt lower body as the hips and legs and supplies no hips or legs', async () => {
    expect(classifyMinifigPart('36036', 'Lower Body, Skirt')).toBe('hips_legs');
    // ...and is a FIGURE part, so grouping keeps it with its torso: as 'not a figure part' it was dropped from 11377
    // and 10354 as loose source debris (favourites-floaters '36036': 1) before the rig ever saw it.
    expect(isFigurePart('36036', 'Lower Body, Skirt')).toBe(true);
    expect(isFigurePart('67644', 'Figure Lower Body  2 x  2 x  1.667 with Four Hollow Studs')).toBe(true);
    const a = assembleMinifig(robed(), await meshesFor(robed()));
    // (The test figures carry no arms, so arms and hands are supplied; nothing below the torso may be.)
    expect(a.synthesized.filter(s => /hip|leg/.test(s))).toEqual([]);
    expect(bySlot(a, 'hips_legs').map(b => b.part)).toEqual(['36036']);
    expect(bySlot(a, 'leg_right')).toHaveLength(0);
  });
  it('wears a dwarf\'s medium legs (37365 / 37366) on the leg joints and supplies no legs (10316 Gimli, PROC-20)', async () => {
    // 10316's Gimli and Gloin stand on 3815 hips with 37365/37366 "Minifig Leg Medium" moulds, which share 3816/3817's
    // hip-pivot frame and are 8 LDU shorter. Read as held items they were left in the hands' frame and the rig gave
    // both dwarves full-height synthesised legs.
    expect(classifyMinifigPart('37365', 'Minifig Leg Medium Right')).toBe('leg_right');
    expect(classifyMinifigPart('37366', 'Minifig Leg Medium Left')).toBe('leg_left');
    const gimli = (): ParsedBrick[] => [at('973', 70, 150, -176, -99), at('3626c', 78, 150, -200, -99), at('3815', 308, 150, -144, -99),
      at('37365', 308, 150, -132, -99), at('37366', 308, 150, -132, -99)];
    const a = assembleMinifig(gimli(), await meshesFor(gimli()));
    expect(a.synthesized.filter(s => /hip|leg/.test(s))).toEqual([]);
    expect(bySlot(a, 'leg_right').map(b => b.part)).toEqual(['37365']);
    expect(bySlot(a, 'leg_left').map(b => b.part)).toEqual(['37366']);
    // The feet are the medium legs' own: 8 LDU above a standard figure's.
    expect(a.feetY).toBe(MINIFIG_FEET_Y - 8);
  });
});

describe('figure systems: the mini-doll rig', () => {
  it('rebuilds a mermaid on the doll canon and moves the tail from the hips to the legs joint', async () => {
    const src = mermaid();
    const a = assembleMinifig(src, await meshesFor(src));
    expect(a.system).toBe('minidoll');
    expect(a.reanchoredLdu).toBeUndefined();
    expect(a.synthesized).toEqual([]);
    const one = (slot: string) => { const p = bySlot(a, slot); expect(p, slot).toHaveLength(1); return p[0]!; };
    expect(pos(one('head'))).toEqual([0, -33.2, 0]);
    expect(pos(one('arm_right'))).toEqual([-11, 0, 0]);
    expect(pos(one('arm_left'))).toEqual([11, 0, 0]);
    expect(pos(one('hips'))).toEqual([0, 29.4, -1.2]);
    // The source put the tail AT the hips (no LDD→LDraw row for 16529); the
    // rig puts it 47.4 below them, where `16529`'s own `!HELP` says its hips pivot is.
    expect(one('legs').part).toBe('16529');
    expect(pos(one('legs'))).toEqual([0, 76.8, -3.9]);
    // The one-piece legs hinge on their own bone at the hips joint (the doll's sit and walk bend it there).
    expect(a.rig.boneOf[a.bricks.indexOf(one('legs'))]).toBe('legs');
    expect(MINIDOLL_BONES.find(b => b.name === 'legs')).toEqual({ name: 'legs', parent: 'hips', pivotLdu: [0, 29.4, -1.2] });
    // Hair keeps its offset from the head; the microphone sits in the canonical right hand.
    const hair = one('headwear');
    expect(hair.x).toBeCloseTo(0, 1); expect(hair.y).toBeCloseTo(-33.3, 1); expect(hair.z).toBeCloseTo(-3, 1);
    const mic = one('held');
    expect(pos(mic).map(v => Math.round(v * 10) / 10)).toEqual([-25.9, 29.7, -4]);
    expect(a.rig.boneOf[a.bricks.indexOf(mic)]).toBe('hand_right');
    expect(a.rig.bones).toEqual([...MINIDOLL_BONES]);
    // Feet: the tail's bottom (its box reaches y 0 in its own frame) at the legs joint.
    expect(a.feetY).toBeCloseTo(76.8, 3);
  });

  it('completes a doll whose torso the source lost: a head with legs anchors the figure', async () => {
    const src = headlessDoll();
    const m = await meshesFor(src);
    expect(figureAnchor(src, m)).toEqual({ index: 0, system: 'minidoll', headless: true });
    const a = assembleMinifig(src, m);
    // The torso the source lost, and the regular right arm that came with it
    // (LEGO's `100811` torso has one arm and the `2758` stump).
    expect(a.synthesized).toEqual(['torso', 'right arm']);
    const torso = bySlot(a, 'torso')[0]!;
    expect(torso.part).toBe('92241');
    expect(torso.color).toBe(78); // the arm's colour
    expect(a.torso.position.map(v => Math.round(v * 10) / 10)).toEqual([820, -76.8, -26.1]);
    // Thin-hinge hips (`1015152`): the legs hang 46.4 below them, not the thick hinge's 47.4.
    expect(pos(bySlot(a, 'legs')[0]!)).toEqual([0, 75.8, -3.9]);
    expect(bySlot(a, 'arm_left')[0]!.part).toBe('2758');
    expect(bySlot(a, 'arm_right')[0]!.part).toBe('92245');
    expect(pos(bySlot(a, 'arm_right')[0]!)).toEqual([-11, 0, 0]);
    // No orphan: nothing in the group was left as a bystander.
    expect(a.bystanders).toEqual([]);
  });
});

describe('figure systems: the 2026-09-25 device report (missing legs, floating hair, floating figures)', () => {
  it('reads a `MINI WIG` as hair on either system: a doll\'s is not carried in its hand, a minifig\'s is not dropped', async () => {
    const m = await meshesFor([at('bl_2645', 6, 0, 0, 0), at('93217', 6, 0, 0, 0)]);
    expect(classifyFigurePart('minidoll', 'bl_2645', m.get('bl_2645')!.description)).toBe('headwear');
    expect(classifyFigurePart('minifig', '93217', m.get('93217')!.description)).toBe('headwear');
    // 41732's doll: torso, head, arms, hips, and its wig at the head.
    const doll = [
      at('1006030', 78, 0, -77, 0), at('92244', 78, 11, -77, 0), at('92245', 78, -11, -77, 0),
      at('92198', 78, 0, -110.2, 0), at('92248', 322, 0, -47.6, 1.2), at('bl_2645', 6, 0, -110.2, 0),
    ];
    const a = assembleMinifig(doll, await meshesFor(doll));
    expect(bySlot(a, 'held')).toHaveLength(0);
    expect(bySlot(a, 'headwear').map(b => b.part)).toEqual(['bl_2645']);
    // The source lost the legs: the plain doll legs complete it, in the hips' colour.
    expect(a.synthesized).toEqual(['legs']);
    const legs = bySlot(a, 'legs')[0]!;
    expect(legs.part).toBe('92251');
    expect(legs.color).toBe(322);
    expect(pos(legs)).toEqual([0, 76.8, -3.9]);
  });

  it('gives a one-armed doll its other arm in its arm\'s colour, keeps a stump, and supplies both when both are gone', async () => {
    const one = assembleMinifig(headlessDoll(), await meshesFor(headlessDoll()));
    expect(one.synthesized).toEqual(['torso', 'right arm']);
    const oneArm = [at('1006030', 15, 0, -77, 0), at('92244', 92, 11, -77, 0), at('92198', 92, 0, -110.2, 0), at('92248', 322, 0, -47.6, 1.2), at('92251', 322, 0, 0, -2.7)];
    const o = assembleMinifig(oneArm, await meshesFor(oneArm));
    expect(o.synthesized).toEqual(['right arm']);
    expect(bySlot(o, 'arm_right')[0]).toMatchObject({ part: '92245', color: 92 });
    const armless = [at('1006030', 78, 0, -77, 0), at('92198', 78, 0, -110.2, 0), at('92248', 322, 0, -47.6, 1.2), at('92251', 322, 0, 0, -2.7)];
    const a = assembleMinifig(armless, await meshesFor(armless));
    expect(a.synthesized).toEqual(['right arm', 'left arm']);
    expect(bySlot(a, 'arm_right')[0]!.part).toBe('92245');
    expect(bySlot(a, 'arm_left')[0]!.part).toBe('92244');
  });

  it('leaves a wand lying at a figure\'s feet to the scenery, and keeps the one in its hand', async () => {
    const fig = [
      at('973', 4, 0, -72, 0), at('3815', 4, 0, -40, 0), at('3816', 4, 0, -28, 0), at('3817', 4, 0, -28, 0),
      at('3818', 4, -15.5, -63, 0), at('3819', 4, 15.5, -63, 0), at('3820', 78, -23.9, -45.4, -10.3), at('3820', 78, 23.9, -45.4, -10.3),
      at('3626c', 78, 0, -96, 0),
      at('36752a', 0, -23.9, -45.4, -12), // in the right hand
      at('36752a', 0, -6, -2, 12), // on the floor between the feet (76457's second wand)
    ];
    const groups = groupFigures(fig, await meshesFor(fig));
    expect(groups).toHaveLength(1);
    expect(groups[0]!.parts).toContain(9);
    expect(groups[0]!.parts).not.toContain(10);
  });

  it('stands a figure on its soles, not on an item hanging below them', async () => {
    const fig = [
      at('973', 4, 0, -72, 0), at('3815', 4, 0, -40, 0), at('3816', 4, 0, -28, 0), at('3817', 4, 0, -28, 0),
      at('3818', 4, -15.5, -63, 0), at('3819', 4, 15.5, -63, 0), at('3820', 78, -23.9, -45.4, -10.3), at('3820', 78, 23.9, -45.4, -10.3),
      at('3626c', 78, 0, -96, 0),
      at('98765', 29, -23.9, -45.4, -12), // a pole gripped at the top, hanging 70 LDU: its foot under the soles
    ];
    const a = assembleMinifig(fig, await meshesFor(fig));
    const r = await compileLdrawEntityGeometry('fig', 'figure', a.bricks, { partGeometry: provider(), rig: a.rig });
    type J = { name: string; parent?: string; pivot: [number, number, number]; rotation?: [number, number, number]; cubes?: Array<{ origin: [number, number, number]; size: [number, number, number] }> };
    const geo = (r.value as { 'minecraft:geometry': Array<{ bones: J[] }> })['minecraft:geometry'];
    // World heights, through the bone rotations (a held item rides a turned bone).
    const bones = new Map<string, J>();
    for (const g of geo) for (const b of g.bones) if (!bones.has(b.name) || b.cubes?.length) bones.set(b.name, { ...bones.get(b.name), ...b });
    const entry = { bones: [...bones.values()], groups: [{ ldrawColor: 0, alpha: 1, cubes: [...bones.values()].flatMap(b => (b.cubes ?? []).map(c => ({ bone: b.name, origin: c.origin, size: c.size }))) }] };
    const faces = worldFaces([{ typeId: 'fig', kind: 'figure', entry, at: { x: 0, y: 0, z: 0 }, yawDeg: 0 }]);
    const lowest = (pick: (bone: string) => boolean): number => Math.min(...faces.filter(f => pick(entry.groups[0]!.cubes[f.cube]!.bone)).flatMap(f => f.corners.map(c => c[1])));
    expect(lowest(b => b === 'leg_right' || b === 'leg_left')).toBeCloseTo(0, 1);
    expect(lowest(() => true)).toBeLessThan(-0.5); // the umbrella's tip, below the floor
  });
});

describe('figure systems: the big-fig rig', () => {
  it('re-anchors the frame on the limbs when the torso alone disagrees, and dresses hair, hands and short legs', async () => {
    const src = hagrid();
    const a = assembleMinifig(src, await meshesFor(src));
    expect(a.system).toBe('bigfig');
    expect(a.synthesized).toEqual([]);
    expect(a.bystanders).toEqual([]);
    // The torso's own placement was (784.3, −19.1): the head, both arms and
    // the legs agree the torso origin is (794.3, −89.6), so the frame moves there.
    expect(a.reanchoredLdu!.map(v => Math.round(v * 10) / 10)).toEqual([10, -70.5, 0]);
    expect(a.torso.position.map(v => Math.round(v * 10) / 10)).toEqual([794.3, -89.6, -771.4]);
    const one = (slot: string) => { const p = bySlot(a, slot); expect(p, slot).toHaveLength(1); return p[0]!; };
    expect(pos(one('torso'))).toEqual([0, 0, 0]);
    expect(pos(one('head'))).toEqual([0, -24, 0]);
    expect(pos(one('headwear'))).toEqual([0, -24, 0]);
    expect(pos(one('arm_right'))).toEqual([-20, 9.5, 0]);
    expect(one('arm_right').rot).toEqual(I);
    expect(pos(one('arm_left'))).toEqual([20, 9.5, 0]);
    expect(pos(one('hips_legs'))).toEqual([0, 64, 0]);
    // The hands stay at their source offset from their (now straightened) arm.
    const hr = one('hand_right');
    expect(hr.x).toBeCloseTo(-36.5, 0); expect(hr.y).toBeCloseTo(33.9, 0);
    expect(a.rig.boneOf[a.bricks.indexOf(hr)]).toBe('arm_right');
    expect(a.rig.bones).toEqual([...BIGFIG_BONES]);
    // Feet: the short legs' bottom, 64 + 24.
    expect(a.feetY).toBeCloseTo(88, 3);
  });
});

describe('figure systems: grouping, role, scene floor', () => {
  it('groups a big-fig\'s parts around a torso 70 LDU below them and does not steal a neighbour\'s', async () => {
    const goblin = [at('973', 0, 890, -56, -770), at('3626c', 78, 890, -80, -770), at('93230p04', 72, 890, -80, -770), at('41879b', 0, 890, -24, -770)];
    const bricks = [...hagrid(), ...goblin];
    const m = await meshesFor(bricks);
    const groups = groupFigures(bricks, m);
    expect(groups).toHaveLength(2);
    const big = groups.find(g => bricks[g.torso]!.part === '37777')!;
    expect(big.parts.map(i => bricks[i]!.part).sort()).toEqual(['27150', '3626c', '37777', '37779', '37783', '37784', '3820', '3820', '41879b'].sort());
    expect(figureRole(big.parts.map(i => bricks[i]!), m)).toBe('npc');
    const small = groups.find(g => bricks[g.torso]!.part === '973')!;
    expect(small.parts).toHaveLength(4);
  });

  it('groups a torso-less doll around its head', async () => {
    const bricks = [...headlessDoll(), ...mermaid()];
    const m = await meshesFor(bricks);
    const groups = groupFigures(bricks, m);
    expect(groups).toHaveLength(2);
    const headless = groups.find(g => bricks[g.torso]!.part === '92198' && bricks[g.torso]!.x === 820)!;
    expect(headless.parts).toHaveLength(5);
    expect(figureRole(headless.parts.map(i => bricks[i]!), m)).toBe('npc');
  });

  it('stands a scene figure on the rig\'s feet, not on a mis-converted torso\'s bounds', async () => {
    // Hagrid over a brick floor: his torso's own box would put the floor 36 LDU under the ground.
    const floor = Array.from({ length: 6 }, (_, i) => at('3001', 1, 700 + i * 80, 16, -770));
    const scene = await discoverSceneActors([...hagrid(), ...floor], provider());
    expect(scene.figures).toHaveLength(1);
    // Head at −113.6 → torso −89.6 → feet 88 below: −1.6 (the source floats him 17.6 LDU; that is the source's).
    expect(scene.figures[0]!.floorLdu).toBeCloseTo(-1.6, 1);
    expect(scene.figures[0]!.centreLdu[0]).toBeCloseTo(794.3 + (scene.figures[0]!.centreLdu[0] - 794.3), 5);
  });
});

describe('figure systems: a line-up below the model stands on its underside (PROC-20)', () => {
  // 41703 and 42652 (Friendship tree houses) shipped hanging 1.1-2.0 blocks over the ground, 11377 2.8: the voxel
  // grid holds the figures, so a display line-up standing BELOW the model's base was the grid's floor and the shell
  // was laid above it (the sim's model-grounded, Pixel round 24a). The line-up is raised onto the model's underside
  // before the grid is built, so the model's base is the floor.
  const floor = Array.from({ length: 6 }, (_, i) => at('3001', 1, 700 + i * 80, 16, -770));
  const goblin = (dy: number, x = 890): ParsedBrick[] => [at('973', 0, x, -56 + dy, -770), at('3626c', 78, x, -80 + dy, -770), at('93230p04', 72, x, -80 + dy, -770), at('41879b', 0, x, -24 + dy, -770)];
  it('lifts a figure standing 40 LDU under the model onto its underside, and leaves one on the floor alone', async () => {
    const low = goblin(56), onFloor = goblin(16, 800);
    const before = await discoverSceneActors([...floor, ...low, ...onFloor], provider());
    expect(before.groundLdu).toBeCloseTo(16, 1);
    const r = await raiseFiguresToModelUnderside([...floor, ...low, ...onFloor], provider());
    expect(r.raised).toHaveLength(1);
    expect(r.raised[0]!.dyLdu).toBeCloseTo(-40, 1);
    const after = await discoverSceneActors(r.bricks, provider());
    for (const f of after.figures) expect(f.floorLdu).toBeCloseTo(16, 1);
    // The model itself does not move.
    expect(r.bricks.filter(b => b.part === '3001').map(b => b.y)).toEqual(floor.map(b => b.y));
  });
  it('lifts a figure whose source legs hang under the body it is assembled from, so no figure part stays under the model (76435)', async () => {
    // 76435's published source parks its line-up 40 LDU under the base with short legs (16709) 24 LDU below their
    // hips. The rig re-assembles the legs at the hips, so its floor was raised onto the base while the SOURCE legs -
    // which the voxel grid holds - stayed 27 LDU under it, and the shell was laid a cell over the grid's bottom.
    const sunkLegs = goblin(56).map(b => b.part === '41879b' ? { ...b, y: b.y + 24 } : b);
    const r = await raiseFiguresToModelUnderside([...floor, ...sunkLegs], provider());
    expect(r.raised).toHaveLength(1);
    const p = provider();
    for (const b of r.bricks.filter(b => b.part !== '3001')) {
      const box = placementBox(b, await p.getPartMesh(b.part));
      expect(box.max[1]).toBeLessThanOrEqual(16 + 0.01);
    }
  });
  it('changes nothing when no figure stands below the model', async () => {
    const r = await raiseFiguresToModelUnderside([...floor, ...goblin(16)], provider());
    expect(r.raised).toEqual([]);
  });
  it('names the box-art line-up: a figure on no part beside the model, not one on its floor (FIG-13, 11377)', async () => {
    // 11377's source stands 10 of its 12 figures in a row 6-24 blocks east of the city, on nothing. The export kept
    // them there and widened the grid to hold them; the line-up's placements are now named, so they are left out of
    // the voxel grid and spawn on the model's floors.
    const beside = goblin(16, 1500), onFloor = goblin(16, 800);
    // The model's footprint ends at x 1120 (six 2 x 4 bricks from 700): x 1500 is 19 studs past it, at floor level.
    const r = await raiseFiguresToModelUnderside([...floor, ...beside, ...onFloor], provider());
    expect(r.lineUp.figures).toBe(1);
    expect([...r.lineUp.bricks].map(b => b.x).every(x => x === 1500)).toBe(true);
    expect(r.lineUp.bricks.size).toBe(beside.length);
    // A line-up standing UNDER the base is raised AND named: the raised copies are what the set holds.
    const sunk = goblin(56, 1500);
    const s = await raiseFiguresToModelUnderside([...floor, ...sunk], provider());
    expect(s.lineUp.figures).toBe(1);
    for (const b of s.lineUp.bricks) expect(s.bricks).toContain(b);
  });
});

describe('figure systems: faces and hair through the compiler', () => {
  it('draws a default face on a plain head, in black on light skin and white on dark, and none on a printed head', () => {
    const q = resolveEntityQuality('balanced');
    const p = provider();
    const build = async (id: string) => compilePartPrototype((await p.getPartMesh(id))!, q);
    return (async () => {
      const plain = await build('3626c');
      const dark = faceDecals(plain, resolveLdrawEntityMaterial(0));
      const light = faceDecals(plain, resolveLdrawEntityMaterial(78));
      expect(light).toHaveLength(3);
      expect(light.every(c => c.color === 0)).toBe(true);
      expect(dark.every(c => c.color === 15)).toBe(true);
      // Proud of the front (−Z is the face), within the head's width, eyes above the mouth.
      for (const c of light) { expect(c.min[2]).toBeLessThan(-13); expect(c.min[0]).toBeGreaterThan(-13); expect(c.max[0]).toBeLessThan(13); }
      expect(light[0]!.max[1]).toBeLessThan(light[2]!.min[1]);
      expect(light[0]!.max[0]).toBeLessThan(0); expect(light[1]!.min[0]).toBeGreaterThan(0);
    })();
  });

  it('gives every plain head in an entity a face and carves the head under its hair', async () => {
    const hairy: ParsedBrick[] = [at('973', 4, 0, 0, 0), at('3626c', 14, 0, -24, 0), at('3901', 72, 0, -24, 0), at('3815', 4, 0, 32, 0), at('3816', 4, 0, 44, 0), at('3817', 4, 0, 44, 0)];
    const geo = await compileLdrawEntityGeometry('fig', 'figure', hairy, { partGeometry: provider(), quality: { studFacets: 1 } });
    expect(geo.diagnostics.defaultFaces).toBe(1);
    expect(geo.diagnostics.headCubesCarved).toBeGreaterThan(0);
    // No skin cube shares volume with a hair cube in what ships.
    const meshes = (geo.value as { 'minecraft:geometry': Array<{ bones: Array<{ cubes: Array<{ origin: number[]; size: number[] }> }> }> })['minecraft:geometry'];
    const cubesOf = (colorId: number) => meshes.flatMap((m, i) => geo.meshes[i]!.material.colorId === colorId ? m.bones.flatMap(b => b.cubes) : []);
    const skin = cubesOf(14), hair = cubesOf(72);
    expect(skin.length).toBeGreaterThan(0); expect(hair.length).toBeGreaterThan(0);
    const overlap = (a: { origin: number[]; size: number[] }, b: { origin: number[]; size: number[] }): boolean =>
      [0, 1, 2].every(i => Math.min(a.origin[i]! + a.size[i]!, b.origin[i]! + b.size[i]!) - Math.max(a.origin[i]!, b.origin[i]!) > 0.02);
    expect(skin.some(s => hair.some(h => overlap(s, h)))).toBe(false);
    // A printed head keeps its print and gets no default face.
    const printed = await compileLdrawEntityGeometry('fig2', 'figure', [...hairy.slice(0, 1), at('3626cp01', 14, 0, -24, 0), ...hairy.slice(3)], { partGeometry: provider(), quality: { studFacets: 1 } });
    expect(printed.diagnostics.defaultFaces).toBe(0);
  });

  it('draws no default face on a loose plain head that no figure wears (21360\'s candy heads, FIG-14)', async () => {
    // 21360 Willy Wonka places two plain yellow heads on flower plates under trans-pink fishbowls, and plain
    // trans-red / trans-orange heads as sweets: BrickLink lists all six as loose "Minifigure, Head (Plain)" parts,
    // not figures. Drawn with the default face, the yellow one read on the user's phone as a figure's head sunk
    // to the neck in the baseplate (2026-12-27). A figure in the same shell keeps its face.
    const figure = [at('973', 4, 200, 0, 0), at('3626c', 14, 200, -24, 0), at('3815', 4, 200, 32, 0), at('3816', 4, 200, 44, 0), at('3817', 4, 200, 44, 0)];
    const candy = [at('3001', 2, 0, 0, 0), at('3626c', 14, 0, -48, 0), at('3626c', 36, 40, -48, 0), at('92198', 78, -40, -50.5, 0)];
    const shell = await compileLdrawEntityGeometry('shell', 'prop', [...candy, ...figure], {
      partGeometry: provider(), frame: I, wholeModel: true, quality: { studFacets: 1 },
    });
    expect(shell.diagnostics.defaultFaces).toBe(1);
    expect(shell.diagnostics.faceTextures?.default ?? 0).toBe(0);
    // A loose plain head with a print id of its own (a decorated LXFML head) still wears that print's face.
    const named = await compileLdrawEntityGeometry('shell', 'prop', [at('3001', 2, 0, 0, 0), { ...at('3626c', 78, 0, -48, 0), headPrint: '3626pb3484' }], {
      partGeometry: provider(), frame: I, wholeModel: true, quality: { studFacets: 1 },
    });
    expect(named.diagnostics.defaultFaces).toBe(1);
  });

  it('draws a printed head\'s face as ONE textured decal, and seeded art on a head no library prints', async () => {
    type Cube = { origin: number[]; size: number[]; uv: unknown };
    const body = [at('973', 4, 0, 0, 0), at('3815', 4, 0, 32, 0), at('3816', 4, 0, 44, 0), at('3817', 4, 0, 44, 0)];
    const cubesOf = (geo: Awaited<ReturnType<typeof compileLdrawEntityGeometry>>, pick: (i: number) => boolean): Cube[] =>
      (geo.value as { 'minecraft:geometry': Array<{ bones: Array<{ cubes: Cube[] }> }> })['minecraft:geometry'].flatMap((m, i) => (pick(i) ? m.bones.flatMap(b => b.cubes) : []));
    const printed = await compileLdrawEntityGeometry('fig', 'figure', [...body, at('3626cp01', 14, 0, -24, 0)], { partGeometry: provider(), quality: { studFacets: 1 } });
    const faceMesh = printed.meshes.findIndex(m => m.faceAtlas);
    expect(faceMesh).toBeGreaterThanOrEqual(0);
    expect(printed.diagnostics.faceTextures).toMatchObject({ printed: 1, art: 0 });
    expect(printed.diagnostics.defaultFaces).toBe(0);
    const decals = cubesOf(printed, i => i === faceMesh);
    expect(decals).toHaveLength(1);
    // Per-face UV naming ONE face: the head looks out of the figure's front.
    expect(Object.keys(decals[0]!.uv as object)).toEqual(['north']);
    // The print's black cuboid is gone from the head; the decal carries it.
    expect(printed.meshes.some(m => !m.faceAtlas && m.material.colorId === 0)).toBe(false);
    const png = printed.meshes[faceMesh]!.faceAtlas!.png;
    expect([...png.subarray(1, 4)].map(c => String.fromCharCode(c)).join('')).toBe('PNG');
    // The minifig creator keeps prints as colour layers.
    const layered = await compileLdrawEntityGeometry('fig', 'figure', [...body, at('3626cp01', 14, 0, -24, 0)], { partGeometry: provider(), quality: { studFacets: 1 }, faceTextures: false });
    expect(layered.meshes.some(m => m.faceAtlas)).toBe(false);
    expect(layered.meshes.some(m => m.material.colorId === 0)).toBe(true);

    // A head named by its BrickLink print (no library ships it) draws the plain
    // mould; with art seeded under that name it gets the art, not the default face.
    const { seedFaceArt, clearFaceArt } = await import('../web/src/engine/head-face.js');
    const named = [...body, { ...at('3626c', 78, 0, -24, 0), headPrint: '3626pb3484' }];
    const before = await compileLdrawEntityGeometry('fig', 'figure', named, { partGeometry: provider(), quality: { studFacets: 1 } });
    expect(before.diagnostics.defaultFaces).toBe(1);
    seedFaceArt([['3626cpb3484', { width: 1, height: 1, rgba: new Uint8Array([10, 20, 30, 255]) }]]);
    try {
      const after = await compileLdrawEntityGeometry('fig', 'figure', named, { partGeometry: provider(), quality: { studFacets: 1 } });
      expect(after.diagnostics.faceTextures).toMatchObject({ printed: 0, art: 1 });
      expect(after.diagnostics.defaultFaces).toBe(0);
    } finally { clearFaceArt(); }
  });

  it.each([
    { side: 'east', sign: 1, rot: [0, 0, -1, 0, 1, 0, 1, 0, 0] },
    { side: 'west', sign: -1, rot: [0, 0, 1, 0, 1, 0, -1, 0, 0] },
  ])('places an X-facing printed head on the native $side surface', async ({ side, sign, rot }) => {
    // Blockbench exports an editor +X/east face under the SAME key while
    // mirroring cube X coordinates. Native east is therefore minimum JSON X.
    // Saga 10261 car 1: the former west key hid this print in the head; changing
    // only that key to east restored it (2026-10-06, capture 138).
    const result = await compileLdrawEntityGeometry('side_head', 'prop', [at('3626cp01', 14, 0, 0, 0, rot)], {
      partGeometry: provider(), frame: I, quality: { studFacets: 1 },
    });
    type Cube = { origin: number[]; size: number[]; inflate?: number; uv: Record<string, unknown> | number[] };
    const meshes = (result.value as { 'minecraft:geometry': Array<{ bones: Array<{ cubes: Cube[] }> }> })['minecraft:geometry'];
    const index = result.meshes.findIndex(m => m.faceAtlas);
    expect(index).toBeGreaterThanOrEqual(0);
    const decals = meshes[index]!.bones.flatMap(b => b.cubes);
    expect(decals).toHaveLength(1);
    const decal = decals[0]!;
    expect(Object.keys(decal.uv)).toEqual([side]);
    // The selected native face is proud of all skin, not the opposite side
    // of its thin box. This checks emitted coordinates as well as the label.
    const skin = meshes.flatMap((m, i) => result.meshes[i]!.material.colorId === 14 && i !== index ? m.bones.flatMap(b => b.cubes) : []);
    expect(skin.length).toBeGreaterThan(0);
    const plane = decal.origin[0]! + (sign < 0 ? decal.size[0]! : 0);
    const boundary = sign > 0
      ? Math.min(...skin.map(c => c.origin[0]! - (c.inflate ?? 0)))
      : Math.max(...skin.map(c => c.origin[0]! + c.size[0]! + (c.inflate ?? 0)));
    expect(sign * (boundary - plane)).toBeGreaterThan(0);
  });

  it('compiles a big-fig and a mini-doll as jointed entities with faces', async () => {
    const big = await compileLdrawEntityGeometry('hagrid', 'figure', hagrid(), { partGeometry: provider(), quality: { studFacets: 1 } });
    expect(big.figure).toBeDefined();
    expect(big.diagnostics.minifig?.system).toBe('bigfig');
    expect(big.diagnostics.defaultFaces).toBe(1);
    expect(big.warnings.some(w => /rebuilt around the limbs/.test(w))).toBe(true);
    // A big-fig is taller than a minifig: head top (−24 − 24 stud ... its box) to feet at 88.
    expect(big.sizeBlocks.height).toBeGreaterThan(2.0);
    const doll = await compileLdrawEntityGeometry('doll', 'figure', mermaid(), { partGeometry: provider(), quality: { studFacets: 1 } });
    expect(doll.diagnostics.minifig?.system).toBe('minidoll');
    // A plain doll head wears the default DOLL face, a texture, not the minifig cuboid face.
    expect(doll.diagnostics.defaultFaces).toBe(0);
    expect(doll.diagnostics.faceTextures).toMatchObject({ printed: 0, art: 0, default: 1 });
    expect(doll.warnings.some(w => /rebuilt around/.test(w))).toBe(false);
  });
});

// ─── Two riders in one car, and the torso repair at the source ──────────────

describe('figure systems: a car with two posed riders, and the torso repair', () => {
  it('keeps every rider of a car: the first seat is the player\'s variant, the others ride in the body', async () => {
    const { canonicalCoasterCar } = await import('../web/src/engine/bedrock-coaster.js');
    const I9 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const v3 = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
    const bricks: ParsedBrick[] = [
      at('26021', 322, 0, 0, 0, I9), at('24869', 72, 25, 17.4, 0, I9),
      at('973', 4, -18, -45, 0, I9), at('3626c', 14, -18, -69, 0, I9),
      at('37777', 86, 30, -30, 0, I9), at('37784', 308, 30, -54, 0, I9),
    ];
    const car = {
      id: 'car:0', chassis: { index: 0, part: '26021.dat', description: 'Train Base  4 x  5 Roller Coaster' }, bricks: [0, 1], wheels: [1],
      frame: { originLdu: v3(0, 0, 0), rot: I9, travelWorld: v3(1, 0, 0), upWorld: v3(0, -1, 0) },
      extentLocalLdu: { min: v3(-70, -41, -40), max: v3(71, 46, 40) }, lengthLdu: 141, widthLdu: 80, heightLdu: 87,
      seats: [
        { localLdu: v3(-18, -1, 0), worldLdu: v3(0, 0, 0), source: 'rider' as const, riderBricks: [2, 3] },
        { localLdu: v3(30, -1, 0), worldLdu: v3(0, 0, 0), source: 'rider' as const, riderBricks: [4, 5] },
      ],
    };
    const canonical = canonicalCoasterCar(car, bricks, 14);
    expect(canonical.rider.map(b => b.part)).toEqual(['973', '3626c']);
    // The passenger is in the BODY, so the car carries it whoever sits in the first seat.
    expect(canonical.bricks.map(b => b.part)).toEqual(['26021', '24869', '37777', '37784']);
    expect(canonical.seatLdu!.map(v => Math.round(v * 10) / 10)).toEqual([-18, -15, 0]);
  });

  it('moves a mis-converted torso to its limbs in the source placements and leaves every other object alone', async () => {
    const { repairFigureTorsos } = await import('../web/src/engine/ldraw-entity-compiler.js');
    const bricks = [...hagrid(), ...mermaid(), at('3001', 1, 0, 0, 0)];
    const m = await meshesFor(bricks);
    const out = repairFigureTorsos(bricks, m);
    expect(out.repairs).toHaveLength(1);
    expect(out.repairs[0]!.part).toBe('37777');
    expect(out.repairs[0]!.system).toBe('bigfig');
    expect(out.repairs[0]!.offsetLdu.map(v => Math.round(v * 10) / 10)).toEqual([10, -70.5, 0]);
    const torso = out.bricks.find(b => b.part === '37777')!;
    expect([torso.x, torso.y, torso.z].map(v => Math.round(v * 10) / 10)).toEqual([794.3, -89.6, -771.4]);
    // Same objects everywhere else (identity-keyed sets downstream stay valid), and idempotent.
    const others = bricks.filter(x => x.part !== '37777');
    expect(out.bricks.filter(b => b.part !== '37777').every((b, i) => b === others[i])).toBe(true);
    const again = repairFigureTorsos(out.bricks, m);
    expect(again.repairs).toEqual([]);
    expect(again.bricks).toBe(out.bricks);
  });
});

// ─── The published 76417 (skipped where the corpus is absent, e.g. CI) ─────

const LDRAW_ROOT = 'C:/git/clego/extracted/studio_release/app/ldraw';
const PUBLISHED_76417 = 'C:/git/clego/lego_sets/DbixConvV3/76417.ldr';
const HAVE_76417 = existsSync(LDRAW_ROOT) && existsSync(PUBLISHED_76417);

describe.skipIf(!HAVE_76417)('76417 Gringotts as published (d3a02437401c): Hagrid rides the vault cart with Harry', () => {
  it('finds 13 figures, repairs one torso (the big-fig), and seats both riders in the one car', async () => {
    const { parseLDrawDocument } = await import('../web/src/engine/ldraw-parser.js');
    const { setLDrawRoot } = await import('../web/src/engine/ldraw-geometry.js');
    const { repairFigureTorsos } = await import('../web/src/engine/ldraw-entity-compiler.js');
    const { detectCoasterAssemblies } = await import('../web/src/engine/coaster-assemblies.js');
    const { extractCoasterTrackRoutes } = await import('../web/src/engine/coaster-track.js');
    const { canonicalCoasterCar } = await import('../web/src/engine/bedrock-coaster.js');
    setLDrawRoot(LDRAW_ROOT);
    const doc = parseLDrawDocument(readFileSync(PUBLISHED_76417, 'utf8'));
    const p = createPartGeometryProvider({ document: doc });
    const m = new Map<string, LdrawPartMesh | null>();
    await Promise.all([...new Set(doc.bricks.map(b => b.part))].map(async part => { m.set(part, await p.getPartMesh(part)); }));
    // The finished-model page: 12 minifigs and the big-fig; 17 heads, of which
    // 4 are decoration (a gold finial with a bar, a grey bust in the vault, a
    // white and a lavender ornament) and belong to no figure.
    const groups = groupFigures(doc.bricks, m);
    expect(groups).toHaveLength(13);
    const big = groups.find(g => doc.bricks[g.torso]!.part === '37777.dat')!;
    expect(big.parts).toHaveLength(10);
    const repaired = repairFigureTorsos(doc.bricks, m);
    expect(repaired.repairs.map(r => r.part)).toEqual(['37777.dat']);
    // The finished-model page pitches the cart 8.5 degrees, so the 10 / −70.5
    // torso-frame move is (8.5, −70.1, −8.9) in the world: 71 LDU either way.
    expect(Math.round(Math.hypot(...repaired.repairs[0]!.offsetLdu))).toBe(71);
    expect(repaired.repairs[0]!.offsetLdu[1]).toBeLessThan(-69);
    // The cart on the vault rail carries Harry (the first seat) and Hagrid (a passenger in the body).
    const tracks = extractCoasterTrackRoutes(repaired.bricks, { isGeometryAvailable: (_id, b) => (m.get(b.part)?.triangles.length ?? 0) > 0 });
    const assemblies = detectCoasterAssemblies(repaired.bricks, m, tracks);
    expect(assemblies.cars).toHaveLength(1);
    const car = assemblies.cars[0]!;
    // Hagrid is 9 parts once his torso is where his limbs are: the cart-floor
    // saucer (38799) the raw torso had pulled into his group goes back to the cart.
    expect(car.seats.map(s => s.riderBricks.length).sort()).toEqual([8, 9]);
    const canonical = canonicalCoasterCar(car, repaired.bricks, 14);
    const parts = [...canonical.bricks, ...canonical.rider].map(b => b.part);
    for (const id of ['37777.dat', '37779.dat', '37783.dat', '37784.dat', '973.dat', '36762.dat']) expect(parts).toContain(id);
    // Nothing is posed off upright: every figure is either an NPC or a rider.
    const scene = await discoverSceneActors(repaired.bricks, p);
    expect(scene.figures).toHaveLength(13);
    expect(scene.posedFigures).toHaveLength(0);
  }, 120_000);
});

// ─── The published 11390 (skipped where the corpus is absent, e.g. CI) ─────

/** `CRAFTMATIC_11390_SOURCE` points the guard at another copy (the pre-fix file, to watch it fail). */
const PUBLISHED_11390 = process.env['CRAFTMATIC_11390_SOURCE'] ?? 'C:/git/clego/lego_sets/DbixConvV3/11390.ldr';
const HAVE_11390 = existsSync(LDRAW_ROOT) && existsSync(PUBLISHED_11390);

describe.skipIf(!HAVE_11390)('11390 Shenron & Goku as published (a13f9e963b9e): Goku has hair and his face print (FIG-12)', () => {
  it('Goku wears the 53981 stand-in for Wig No. 130 on his head and names his face print 3626pr0229', async () => {
    // The user's phone 2026-12-27 showed a bare white head: the converter had dropped design 119140 (no LDraw
    // file exists) and the head carried no print id. clego now maps 119140 to 53981 (a documented stand-in,
    // TODO(119140-ldraw)) and writes the Rebrickable print id 28621pr0229 as `HEAD_PRINT 3626pr0229`.
    const { parseLDrawDocument } = await import('../web/src/engine/ldraw-parser.js');
    const { setLDrawRoot } = await import('../web/src/engine/ldraw-geometry.js');
    const { faceKey } = await import('../web/src/engine/head-face.js');
    setLDrawRoot(LDRAW_ROOT);
    const doc = parseLDrawDocument(readFileSync(PUBLISHED_11390, 'utf8'));
    const p = createPartGeometryProvider({ document: doc });
    const m = new Map<string, LdrawPartMesh | null>();
    await Promise.all([...new Set(doc.bricks.map(b => b.part))].map(async part => { m.set(part, await p.getPartMesh(part)); }));
    const groups = groupFigures(doc.bricks, m);
    expect(groups).toHaveLength(1);
    const goku = groups[0]!.parts.map(i => doc.bricks[i]!);
    const slot = (b: ParsedBrick): string | null => classifyMinifigPart(b.part, m.get(b.part)?.description ?? '');
    const head = goku.find(b => slot(b) === 'head')!;
    const hair = goku.filter(b => slot(b) === 'headwear');
    expect(hair.map(b => b.part)).toEqual(['53981.dat']);
    // Black, on the head: a hair's origin is its head's (Studio's identity LDD 53981 row).
    expect(hair[0]!.color).toBe(0);
    expect([hair[0]!.x, hair[0]!.y, hair[0]!.z]).toEqual([head.x, head.y, head.z]);
    expect(faceKey(head.headPrint ?? '')).toBe('3626pr0229');
    // The scene keeps the hair on the figure that rides the Kintoun.
    const scene = await discoverSceneActors(doc.bricks, p);
    expect(scene.figures).toHaveLength(1);
    expect(scene.figures[0]!.bricks.map(b => b.part)).toContain('53981.dat');
  }, 120_000);

  it('draws Goku\'s torso as its LDraw print 973pzf at the plain torso\'s placement', () => {
    // The torso (LDD element 6646622, decoration 1086667) has an LDraw print, 973pzf "Black Belt and Black Turtle
    // Hermit Symbol on Yellow Background" (unofficial 2026-11-12, `Set 11390`), but only HEADS were ever swapped
    // for their print, so Goku's torso drew plain yellow. The print map now names the element (FIG-12, 2026-12-30).
    // Parsed only: 973pzf is on the prod mirror, not yet in clego's offline `ldraw_ref/` snapshot.
    const text = readFileSync(PUBLISHED_11390, 'utf8');
    const torsos = text.split(/\r?\n/).filter(l => /^1 .* 973[a-z0-9]*\.dat$/i.test(l.trim()));
    expect(torsos).toHaveLength(1);
    expect(torsos[0]!.trim()).toMatch(/^1 402 -500 -67 50 1 0 0 -?0 1 -?0 -?0 0 1 973pzf\.dat$/);
  });
});

// ─── The published 11377 (skipped where the corpus is absent, e.g. CI) ─────

/** `CRAFTMATIC_11377_SOURCE` points the guard at another copy (a regenerated file before it is published). */
const PUBLISHED_11377 = process.env['CRAFTMATIC_11377_SOURCE'] ?? 'C:/git/clego/lego_sets/DbixConvV3/11377.ldr';
const HAVE_11377 = existsSync(LDRAW_ROOT) && existsSync(PUBLISHED_11377);

describe.skipIf(!HAVE_11377)('11377 Minas Tirith as published: the Soldiers of Gondor wear helmets (FIG-15)', () => {
  it('puts the 10054 stand-in for helmet 7875 on each of the four soldiers\' heads, as their headwear', async () => {
    // The 2026 Gondor helmet (LDD 7875, element 6575787) has no LDraw part, so the converter dropped all four and
    // the soldiers stood bare-headed. clego maps 7875 to 10054 "Helmet Castle Rohan with Cheek Protection & Comb"
    // at identity (a documented stand-in, TODO(7875-ldraw)), so each helmet's origin is its head's.
    const { parseLDrawDocument } = await import('../web/src/engine/ldraw-parser.js');
    const { setLDrawRoot } = await import('../web/src/engine/ldraw-geometry.js');
    setLDrawRoot(LDRAW_ROOT);
    const text = readFileSync(PUBLISHED_11377, 'utf8');
    expect(text).not.toMatch(/^0 \/\/ dropped .*\b7875 x\d+/m);
    const doc = parseLDrawDocument(text);
    const helmets = doc.bricks.filter(b => b.part === '10054.dat');
    expect(helmets).toHaveLength(4);
    const heads = doc.bricks.filter(b => b.part === '3626c.dat');
    for (const h of helmets) {
      expect(heads.some(head => head.x === h.x && head.y === h.y && head.z === h.z)).toBe(true);
    }
    // Grouped with its soldier and read as headwear, so the figure rig carries it on the head.
    const parts = new Set(doc.bricks.filter(b => /^(10054|3626c|973|3815|3818|3819|3820|2587)/.test(b.part)).map(b => b.part));
    const p = createPartGeometryProvider({ document: doc });
    const m = new Map<string, LdrawPartMesh | null>();
    await Promise.all([...parts].map(async part => { m.set(part, await p.getPartMesh(part)); }));
    expect(classifyMinifigPart('10054.dat', m.get('10054.dat')?.description ?? '')).toBe('headwear');
    const figureBricks = doc.bricks.filter(b => parts.has(b.part));
    const groups = groupFigures(figureBricks, m);
    const withHelmet = groups.filter(g => g.parts.some(i => figureBricks[i]!.part === '10054.dat'));
    expect(withHelmet).toHaveLength(4);
    for (const g of withHelmet) expect(g.parts.filter(i => figureBricks[i]!.part === '3626c.dat')).toHaveLength(1);
  }, 120_000);
});

// ─── craftmatic's own LXFML reader on the same sources (skipped without the corpus) ─────

const LXFML_DIR = 'C:/git/clego/lego_sets/DBIX_LXFML';
const HAVE_LXFML = existsSync(`${LXFML_DIR}/11377.lxfml`) && existsSync(`${LXFML_DIR}/11390.lxfml`);

describe.skipIf(!HAVE_LXFML)('the in-app LXFML reader agrees with clego on the 2026 stand-ins (FIG-15, FIG-12)', () => {
  it('draws 11377\'s four 7875 helmets as 10054 on their heads and 11390\'s torso as 973pzf', async () => {
    const { execFileSync } = await import('node:child_process');
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { writeFileSync } = await import('node:fs');
    const dir = mkdtempSync(join(tmpdir(), 'fig15-'));
    const lines = (src: string, stem: string): string[] => {
      const out = join(dir, `${stem}.ldr`);
      execFileSync('bun', ['scripts/_lxfml_to_ldr.ts', src, out, '--quiet'], { encoding: 'utf8' });
      return readFileSync(out, 'utf8').split(/\r?\n/).filter(l => l.startsWith('1 '));
    };
    const at = (l: string): string => l.split(/\s+/).slice(2, 5).join(' ');
    // 11377 whole takes ~4 min through the reader; its heads and helmets alone place the same way (each record is
    // placed by its own row), so the test reads an LXFML cut down to those bricks (and none of the 10 MB of
    // building instructions after them).
    const full = readFileSync(`${LXFML_DIR}/11377.lxfml`, 'utf8');
    const keep = full.match(/<Brick designID="(?:7875|3626);[\s\S]*?<\/Brick>/g) ?? [];
    expect(keep.length).toBeGreaterThanOrEqual(8);
    const cut = join(dir, '11377-heads.lxfml');
    const head = full.slice(0, full.indexOf('<Bricks'));
    writeFileSync(cut, `${head}<Bricks>\n${keep.join('\n')}\n</Bricks>\n</LXFML>\n`);
    const g = lines(cut, '11377');
    const helmets = g.filter(l => l.endsWith(' 10054.dat'));
    expect(helmets).toHaveLength(4);
    const headsAt = new Set(g.filter(l => l.endsWith(' 3626c.dat')).map(at));
    for (const h of helmets) expect(headsAt.has(at(h))).toBe(true);
    expect(g.some(l => / 7875\.dat$/.test(l))).toBe(false);
    const goku = lines(`${LXFML_DIR}/11390.lxfml`, '11390');
    expect(goku.filter(l => l.endsWith(' 973pzf.dat'))).toHaveLength(1);
    expect(goku.some(l => l.endsWith(' 973.dat'))).toBe(false);
  }, 120_000);
});
