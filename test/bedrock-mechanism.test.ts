/**
 * Crank-train mechanisms (engine/bedrock-mechanism.ts, IX-06): a model driven
 * by one crank - 11389's ship slides its crew module out on a rack, turns it a
 * quarter and spins on its stand's ring. The segmentation is read from the
 * geometry with the set canon naming the moulds; the client animates the
 * phase and the spin in Molang; the runtime (`scripts/mechanisms.js`) runs
 * the docking sequence on the headless simulator (test/_sim-host.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MECHANISM, MECHANISM_FAMILY, MX_KEYS, MX_PHASE_PROPERTY, MX_SPIN_PROPERTY, findCrankTrain, mechanismAnimation, mechanismBehavior,
  mechanismHitBox, mechanismLangLines, mechanismRig, mechanismsScript, type CrankTrain, type MechanismRuntimeConfig,
} from '../web/src/engine/bedrock-mechanism.js';
import { INTERACTIVE_SIZE_PROPERTY, INTERACTIVE_TURN_PROPERTY } from '../web/src/engine/bedrock-interactives.js';
import { SET_MECHANISMS, mechanismCanonFor, type CanonCrankTrain } from '../web/src/engine/set-canon.js';
import { compileMolang, evaluateClientAnimations, initializeClientAnimations, type ClientAnimationSet, type MolangEnv } from '../web/src/ui/addon-preview-data.js';
import { boneTransforms, cubeCorners } from '../web/src/engine/bedrock-geometry-faces.js';
import { compileLdrawEntityGeometry } from '../web/src/engine/ldraw-entity-compiler.js';
import { BEDROCK_UNITS_PER_LDU } from '../web/src/engine/ldraw-entity-compiler.js';
import { createPartGeometryProvider, type LdrawPartMesh, type LdrawTriangle, type Vec3 } from '../web/src/engine/ldraw-part-geometry.js';
import type { ParsedBrick } from '../web/src/engine/ldraw-parser.js';
import { simHost } from './_sim-host.js';

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const brick = (part: string, x = 0, y = 0, z = 0, rot = I): ParsedBrick => ({ part, color: 4, x, y, z, rot });

/** A mesh of one axis-aligned box (two triangles per face), LDraw frame. */
function boxMesh(partId: string, description: string, min: Vec3, max: Vec3): LdrawPartMesh {
  const [n, x] = [min, max];
  const triangles: LdrawTriangle[] = [];
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3): void => { triangles.push({ a, b, c, color: 16 }, { a, b: c, c: d, color: 16 }); };
  quad([n[0], n[1], n[2]], [x[0], n[1], n[2]], [x[0], n[1], x[2]], [n[0], n[1], x[2]]);
  quad([n[0], x[1], n[2]], [x[0], x[1], n[2]], [x[0], x[1], x[2]], [n[0], x[1], x[2]]);
  quad([n[0], n[1], n[2]], [x[0], n[1], n[2]], [x[0], x[1], n[2]], [n[0], x[1], n[2]]);
  quad([n[0], n[1], x[2]], [x[0], n[1], x[2]], [x[0], x[1], x[2]], [n[0], x[1], x[2]]);
  quad([n[0], n[1], n[2]], [n[0], n[1], x[2]], [n[0], x[1], x[2]], [n[0], x[1], n[2]]);
  quad([x[0], n[1], n[2]], [x[0], n[1], x[2]], [x[0], x[1], x[2]], [x[0], x[1], n[2]]);
  return { partId, resolvedAs: partId, triangles, studs: [], bounds: { min, max }, unresolvedRefs: [], description } as unknown as LdrawPartMesh;
}

/**
 * A small crank-driven display: a base and a post (the stand) under a turntable whose bottom is fixed and whose
 * top carries a hull; two tanks on the hull with a module between them; a rack under the hull meshing with a
 * 12-tooth drive gear on the ring's axis, carrying (through a liftarm) a 4-knob gear whose axle holds the module.
 * The ring turns about LDraw Y (a turntable's own up); the stand is below it, the ship above.
 */
function toyModel(): { bricks: ParsedBrick[]; meshes: Map<string, LdrawPartMesh>; canon: CanonCrankTrain; named: Record<string, ParsedBrick> } {
  const meshes = new Map<string, LdrawPartMesh>([
    ['base.dat', boxMesh('base', 'Plate 16 x 16', [-160, 0, -160], [160, 8, 160])],
    ['post.dat', boxMesh('post', 'Technic Beam 11', [-10, -200, -10], [10, 0, 10])],
    ['bot.dat', boxMesh('bot', 'Technic Turntable 60 Tooth Bottom', [-60, -8, -60], [60, 8, 60])],
    ['top.dat', boxMesh('top', 'Technic Turntable 60 Tooth Top', [-60, -8, -60], [60, 8, 60])],
    ['hull.dat', boxMesh('hull', 'Plate 10 x 20', [-200, -8, -40], [200, 0, 40])],
    ['tank.dat', boxMesh('tank', 'Brick 2 x 12', [-125, -20, -20], [125, 20, 20])],
    ['module.dat', boxMesh('module', 'Brick 1 x 8', [-80, -10, -15], [80, 10, 15])],
    ['rack.dat', boxMesh('rack', 'Technic Gear Rack 1 x 8', [-80, -5, -10], [80, 5, 10])],
    ['gear12.dat', boxMesh('gear12', 'Technic Gear 12 Tooth', [-15, -4, -15], [15, 4, 15])],
    ['liftarm.dat', boxMesh('liftarm', 'Technic Beam 3', [-25, -9, -10], [25, 9, 10])],
    ['knob.dat', boxMesh('knob', 'Technic Gear 4 Knob', [-20, -5, -20], [20, 5, 20])],
  ]);
  const named = {
    base: brick('base.dat', 0, 0, 0), post: brick('post.dat', 0, 0, 0), bot: brick('bot.dat', 0, -208, 0), top: brick('top.dat', 0, -224, 0),
    hull: brick('hull.dat', 0, -232, 0),
    tankA: brick('tank.dat', -25, -280, 40), tankB: brick('tank.dat', -25, -280, -40),
    module: brick('module.dat', -20, -280, 0),
    gear12: brick('gear12.dat', 0, -244, 0),
    rack: brick('rack.dat', -60, -244, 25),
    liftarm: brick('liftarm.dat', 35, -248, 25),
    knob: brick('knob.dat', 50, -257, 0),
  };
  const canon: CanonCrankTrain = {
    setNumber: '0', name: 'toy', label: 'Toy',
    ring: { turning: ['top'], fixed: ['bot'] }, rack: ['rack'], turnGear: ['knob'], turnDeg: 90, spinPeriodSeconds: 10,
    crew: [
      // The module, from the knob gear's centre: x -100..60 (slide -150..10), y -290..-270 (axial 13..33), z -15..15.
      { slide: [-151, 11], across: [-16, 16], axial: [12, 34], turns: true },
      // The liftarm from the rack to the knob gear: x 10..60, y -257..-239 (axial -18..0), z 15..35 (across -35..-15).
      { slide: [-41, 11], across: [-36, -14], axial: [-19, 1], turns: false },
    ],
  };
  return { bricks: Object.values(named), meshes, canon, named };
}

const SOURCE_11389 = 'C:/git/clego/lego_sets/DbixConvV3/11389.ldr';
const LDRAW_ROOT = 'C:/git/clego/extracted/studio_release/app/ldraw';

describe('findCrankTrain (the generic crank-train segmentation)', () => {
  it('splits a crank-driven model into the stand, the spinning ship and the sliding crew, each part once', () => {
    const { bricks, meshes, canon, named } = toyModel();
    const r = findCrankTrain(bricks, meshes, canon);
    if (!r.ok) throw new Error(r.reason);
    const t = r.train;
    expect(new Set(t.fixed)).toEqual(new Set([named.base, named.post, named.bot]));
    const groupOf = (b: ParsedBrick): string => t.stages[t.stageOf[t.bricks.indexOf(b)]!]!.kind;
    expect([named.top, named.hull, named.tankA, named.tankB, named.gear12].map(groupOf)).toEqual(['spin', 'spin', 'spin', 'spin', 'spin']);
    expect([named.rack, named.liftarm].map(groupOf)).toEqual(['slide', 'slide']);
    expect([named.knob, named.module].map(groupOf)).toEqual(['turn', 'turn']);
    // Every part in exactly one group, none left over.
    expect(t.bricks.length + t.fixed.length).toBe(bricks.length);
    expect(new Set([...t.bricks, ...t.fixed]).size).toBe(bricks.length);
    expect(t.report.groups).toMatchObject({ static: 3, spin: 5, slide: 2, turn: 2, unassigned: 0 });
  });

  it('derives the stages: the spin about the ring, the slide along the rack by its travel past the drive gear, the turn about the knob gear\'s axle', () => {
    const { bricks, meshes, canon } = toyModel();
    const r = findCrankTrain(bricks, meshes, canon);
    if (!r.ok) throw new Error(r.reason);
    const [spin, slide, turn] = r.train.stages;
    expect(spin).toMatchObject({ kind: 'spin', periodSeconds: 10 });
    // The ring's axis points from the turning top to the fixed bottom (LDraw +Y here), through the top's centre.
    expect(spin!.axisLdu).toEqual([0, 1, 0]);
    expect(spin!.pivotLdu).toEqual([0, -224, 0]);
    // The rack (x -140..20) slides toward its end nearest the drive gear (+X) until the gear (radius 15) meets its far end: 140 - 15.
    expect(slide).toMatchObject({ kind: 'slide', parent: 0 });
    expect(slide!.kind === 'slide' && slide!.distanceLdu).toBeCloseTo(125, 6);
    expect(slide!.axisLdu).toEqual([1, 0, 0]);
    // The knob gear turns a quarter about its axle (its thinnest axis), starting partway through the slide.
    expect(turn).toMatchObject({ kind: 'turn', parent: 1 });
    expect(turn!.kind === 'turn' && Math.abs(turn!.angleDeg)).toBe(90);
    expect(turn!.pivotLdu).toEqual([50, -257, 0]);
    expect(Math.abs(turn!.axisLdu[1])).toBeCloseTo(1, 9);
    const window = turn!.kind === 'turn' ? turn!.window : [0, 0];
    expect(window[0]).toBeGreaterThanOrEqual(MECHANISM.TURN_START_MIN);
    expect(window[0]).toBeLessThanOrEqual(MECHANISM.TURN_START_MAX);
    expect(window[1]).toBe(1);
  });

  it('names what is missing instead of guessing (no rack in the model)', () => {
    const { bricks, meshes, canon, named } = toyModel();
    const r = findCrankTrain(bricks.filter(b => b !== named.rack), meshes, canon);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/rack/);
  });

  it('is keyed on the set number like the rest of the canon', () => {
    expect(mechanismCanonFor('Project Hail Mary (11389-1)')?.label).toBe('Hail Mary');
    expect(mechanismCanonFor('Dragon Ball: Shenron & Goku (11390-1)')).toBeUndefined();
    expect(SET_MECHANISMS['11389']!.spinPeriodSeconds).toBeGreaterThanOrEqual(6);
    expect(SET_MECHANISMS['11389']!.spinPeriodSeconds).toBeLessThanOrEqual(10);
  });
});

describe.skipIf(!existsSync(SOURCE_11389) || !existsSync(LDRAW_ROOT))('11389 Project Hail Mary (the DbixConvV3 source)', () => {
  it('11389: the crew module between the fuel tanks slides out, the stand stays, every ship part lands in one group', async () => {
    const { parseLDrawDocument } = await import('../web/src/engine/ldraw-parser.js');
    const { setLDrawRoot } = await import('../web/src/engine/ldraw-geometry.js');
    const { discoverSceneActors } = await import('../web/src/engine/bedrock-scene-actors.js');
    setLDrawRoot(LDRAW_ROOT);
    const doc = parseLDrawDocument(readFileSync(SOURCE_11389, 'utf8'));
    const scene = await discoverSceneActors(doc.bricks);
    const r = findCrankTrain(doc.bricks.filter(b => !scene.figureBricks.has(b)), scene.meshes, SET_MECHANISMS['11389']!);
    if (!r.ok) throw new Error(r.reason);
    const t = r.train, idx = (b: ParsedBrick): number => doc.bricks.indexOf(b);
    const inStage = (kind: string): number[] => t.bricks.filter((_, k) => t.stages[t.stageOf[k]!]!.kind === kind).map(idx).sort((a, b) => a - b);
    // The crew: the module and its carriage, source placements 0-50 (the first build step) but 17, a cylinder on the hull.
    const crew = [...inStage('slide'), ...inStage('turn')].sort((a, b) => a - b);
    expect(crew).toEqual(Array.from({ length: 51 }, (_, i) => i).filter(i => i !== 17));
    expect(inStage('slide')).toEqual([25, 26, 27, 28, 29, 30, 31]);
    // The 16091 "steering wheel" and the 18939 turntable bottom are the mechanism's, so no turnable claims them.
    expect(crew).toContain(33);
    expect(t.fixed.map(idx)).toContain(457);
    expect(inStage('spin')).toContain(450);
    // Every part of the ship and stand in exactly one group, none left over; the side builds and Grace stay out.
    expect(t.report.groups.unassigned).toBe(0);
    expect(new Set([...t.bricks, ...t.fixed]).size).toBe(t.bricks.length + t.fixed.length);
    expect(t.bricks.every(b => b.x > 650)).toBe(true);
    // Docked, the module sits between the tanks (most rays across its axis meet the hull); undocked, it is out.
    expect(t.report.crewEnclosed.docked).toBeGreaterThanOrEqual(0.5);
    expect(t.report.crewEnclosed.undocked).toBeLessThanOrEqual(0.25);
    // The travel: the 12-tooth drive gear on the ring's axis reaches the rack's far end, ~10 studs.
    const slide = t.stages[1]!;
    expect(slide.kind === 'slide' && slide.distanceLdu).toBeGreaterThan(180);
    expect(slide.kind === 'slide' && slide.distanceLdu).toBeLessThan(210);
  }, 120_000);
});

/** A client animation set built from what `mechanismAnimation` ships (the same programs the preview reads from a pack). */
function clientSet(train: CrankTrain): ClientAnimationSet {
  const anim = mechanismAnimation('craftmatic:t_mx', train, BEDROCK_UNITS_PER_LDU);
  const clip = (anim.file as { animations: Record<string, { bones: Record<string, Record<string, unknown[]>> }> }).animations[anim.id]!;
  const bones = new Map(Object.entries(clip.bones).map(([bone, ch]) => [bone, Object.fromEntries(Object.entries(ch).map(([k, v]) => [k, v.map(x => (typeof x === 'number' ? () => x : compileMolang(String(x))))])) as never]));
  return { typeId: 'craftmatic:t_mx', initialize: anim.initialize.map(compileMolang), preAnimation: anim.preAnimation.map(compileMolang), clips: [{ name: 'mech', id: anim.id, bones }] };
}

function toyTrain(): CrankTrain {
  const { bricks, meshes, canon } = toyModel();
  const r = findCrankTrain(bricks, meshes, canon);
  if (!r.ok) throw new Error(r.reason);
  return r.train;
}

describe('the client animation (Molang)', () => {
  it('eases the dock phase over PHASE_SECONDS, spins only once undocked, and coasts back to its rest angle when the spin is stopped', () => {
    const train = toyTrain();
    const set = clientSet(train);
    const props: Record<string, number> = { [MX_PHASE_PROPERTY]: 0, [MX_SPIN_PROPERTY]: 0, [INTERACTIVE_TURN_PROPERTY]: 0, [INTERACTIVE_SIZE_PROPERTY]: 1 };
    const dt = 0.05;
    const env: MolangEnv = { property: n => props[n], query: n => (n === 'delta_time' ? dt : undefined), vars: new Map() };
    initializeClientAnimations(set, env);
    const frame = () => evaluateClientAnimations(set, env);
    const spinBone = 'mx0', slideBone = 'mx1', turnBone = 'mx2';
    // Docked and still.
    expect(frame().get(slideBone)!.position[1]).toBe(0);
    // Undock with the spin already asked for: it may not spin until the phase has arrived.
    props[MX_PHASE_PROPERTY] = 1; props[MX_SPIN_PROPERTY] = 1;
    const frames = Math.round(MECHANISM.PHASE_SECONDS / dt);
    for (let i = 0; i < frames - 2; i++) expect(frame().get(spinBone)!.rotation[1]).toBe(0);
    for (let i = 0; i < 4; i++) frame();
    const out = frame();
    const slide = train.stages[1]!, turn = train.stages[2]!;
    expect(out.get(slideBone)!.position[1]).toBeCloseTo((slide.kind === 'slide' ? slide.distanceLdu : 0) * BEDROCK_UNITS_PER_LDU, 6);
    expect(Math.abs(out.get(turnBone)!.rotation[1])).toBeCloseTo(90, 6);
    // Spinning: 360 / period degrees a second.
    const a0 = env.vars.get('mx_spin')!;
    for (let i = 0; i < 20; i++) frame();
    expect(env.vars.get('mx_spin')! - a0).toBeCloseTo(360 / train.report.spinPeriodSeconds, 6);
    // Stop: it coasts on to its rest angle (0) within STOP_TICKS, and the phase holds.
    props[MX_SPIN_PROPERTY] = 0;
    for (let i = 0; i < MECHANISM.STOP_TICKS; i++) frame();
    expect(env.vars.get('mx_spin')).toBe(0);
    expect(frame().get(slideBone)!.position[1]).toBeGreaterThan(0);
  });

  it('a stopped spin carries on FORWARD to rest and eases in, never reversing or stopping dead (IX-06, Saga 18c snap)', () => {
    const train = toyTrain();
    const set = clientSet(train);
    const dt = 0.05;
    // Every start angle the ship may be at when Dock is pressed, a few degrees past rest the worst.
    for (const start of [3, 45, 100, 179, 181, 270, 357]) {
      const props: Record<string, number> = { [MX_PHASE_PROPERTY]: 1, [MX_SPIN_PROPERTY]: 1, [INTERACTIVE_TURN_PROPERTY]: 0, [INTERACTIVE_SIZE_PROPERTY]: 1 };
      const env: MolangEnv = { property: n => props[n], query: n => (n === 'delta_time' ? dt : undefined), vars: new Map() };
      initializeClientAnimations(set, env);
      for (let i = 0; i < 2 * MECHANISM.PHASE_TICKS; i++) evaluateClientAnimations(set, env);
      env.vars.set('mx_spin', start);
      evaluateClientAnimations(set, env);
      props[MX_SPIN_PROPERTY] = 0;
      let prev = env.vars.get('mx_spin')!, prevStep = 360 / train.report.spinPeriodSeconds * dt, lastStep = Infinity;
      let ticks = 0;
      while (env.vars.get('mx_spin')! !== 0 && ticks < 400) {
        evaluateClientAnimations(set, env);
        ticks++;
        const now = env.vars.get('mx_spin')!;
        const step = now === 0 ? 360 - prev : now - prev;
        expect(step, `start ${start}: never backwards`).toBeGreaterThanOrEqual(0);
        // The speed changes by at most the brake or the push a tick: no jump.
        expect(Math.abs(step - prevStep), `start ${start} tick ${ticks}`).toBeLessThanOrEqual(MECHANISM.RETURN_BRAKE_DEG_S2 * dt * dt + 1e-9 + (now === 0 ? prevStep : 0));
        prevStep = step; lastStep = step; prev = now;
      }
      expect(ticks, `start ${start}: at rest within STOP_TICKS`).toBeLessThanOrEqual(MECHANISM.STOP_TICKS - 5);
      // It arrives slowly: the last step is the braked tail, not the cruise (the 18c coast stopped dead at 90 a second).
      expect(lastStep / dt, `start ${start}: arrives slowly`).toBeLessThanOrEqual(MECHANISM.RETURN_MAX_DEG_S / 5);
      // And stays.
      for (let i = 0; i < 20; i++) evaluateClientAnimations(set, env);
      expect(env.vars.get('mx_spin')).toBe(0);
    }
  });

  it('draws the crew moved by the travel along the slide axis at phase 1, turned a quarter about the knob gear\'s axle, the stand untouched', async () => {
    const { meshes } = toyModel();
    const train = toyTrain();
    // The toy's boxes as LDraw part files (one quad per face), read by the real part provider.
    const dat = (m: LdrawPartMesh): string => {
      const [n, x] = [m.bounds.min, m.bounds.max];
      const q = (...p: Vec3[]): string => `4 16 ${p.map(v => v.join(' ')).join(' ')}`;
      return [`0 ${m.description}`,
        q([n[0], n[1], n[2]], [x[0], n[1], n[2]], [x[0], n[1], x[2]], [n[0], n[1], x[2]]), q([n[0], x[1], n[2]], [n[0], x[1], x[2]], [x[0], x[1], x[2]], [x[0], x[1], n[2]]),
        q([n[0], n[1], n[2]], [n[0], x[1], n[2]], [x[0], x[1], n[2]], [x[0], n[1], n[2]]), q([n[0], n[1], x[2]], [x[0], n[1], x[2]], [x[0], x[1], x[2]], [n[0], x[1], x[2]]),
        q([n[0], n[1], n[2]], [n[0], n[1], x[2]], [n[0], x[1], x[2]], [n[0], x[1], n[2]]), q([x[0], n[1], n[2]], [x[0], x[1], n[2]], [x[0], x[1], x[2]], [x[0], n[1], x[2]])].join('\n');
    };
    const provider = createPartGeometryProvider({ fetchPartText: async id => { const m = meshes.get(id.replace(/^.*\//, '')); return m ? dat(m) : null; } });
    const geo = await compileLdrawEntityGeometry('t_mx', 'prop', train.bricks, { partGeometry: provider, wholeModel: true, rig: mechanismRig(train), originLdu: train.anchorLdu });
    const value = geo.value as { 'minecraft:geometry': Array<{ bones: Array<{ name: string; parent?: string; pivot: [number, number, number]; rotation?: [number, number, number]; cubes?: Array<{ origin: number[]; size: number[] }> }> }> };
    const bones = value['minecraft:geometry'].flatMap(g => g.bones);
    const set = clientSet(train);
    /** The drawn corners of the cubes a stage's bone carries (every toy part is square to the grid: no per-part bones). */
    const cornersOf = (bone: string, phase: number): number[][] => {
      const props: Record<string, number> = { [MX_PHASE_PROPERTY]: phase, [MX_SPIN_PROPERTY]: 0, [INTERACTIVE_TURN_PROPERTY]: 0, [INTERACTIVE_SIZE_PROPERTY]: 1 };
      const env: MolangEnv = { property: n => props[n], query: n => (n === 'delta_time' ? 0.05 : undefined), vars: new Map() };
      initializeClientAnimations(set, env);
      const poses = evaluateClientAnimations(set, env);
      const T = boneTransforms(bones.map(b => ({ name: b.name, pivot: b.pivot, ...(b.rotation ? { rotation: b.rotation } : {}), ...(b.parent ? { parent: b.parent } : {}) })), undefined, poses);
      return bones.filter(b => b.name === bone && b.cubes?.length).flatMap(b => b.cubes!.flatMap(c => cubeCorners({ bone: b.name, origin: c.origin as Vec3, size: c.size as Vec3 } as never, T.get(b.name)!)));
    };
    const centre = (pts: number[][]): number[] => [0, 1, 2].map(i => pts.reduce((s, p) => s + p[i]!, 0) / pts.length);
    const extent = (pts: number[][], i: number): number => Math.max(...pts.map(p => p[i]!)) - Math.min(...pts.map(p => p[i]!));
    const slide = train.stages[1]!;
    const d = (slide.kind === 'slide' ? slide.distanceLdu : 0) * BEDROCK_UNITS_PER_LDU;
    // The carriage (rack and liftarm) moves by the travel along the slide axis, LDraw X (the JSON's X, mirrored).
    const r0 = centre(cornersOf('mx1_untilt', 0)), r1 = centre(cornersOf('mx1_untilt', 1));
    expect(r0.length && Math.hypot(r1[0]! - r0[0]!, r1[1]! - r0[1]!, r1[2]! - r0[2]!)).toBeCloseTo(d, 3);
    expect(Math.abs(r1[0]! - r0[0]!)).toBeCloseTo(d, 3);
    // The module, long along X docked, lies along Z once turned a quarter about the knob gear's vertical axle.
    const m0 = cornersOf('mx2_untilt', 0), m1 = cornersOf('mx2_untilt', 1);
    expect(extent(m0, 0)).toBeGreaterThan(extent(m0, 2));
    expect(extent(m1, 2)).toBeGreaterThan(extent(m1, 0));
    expect(extent(m1, 2)).toBeCloseTo(extent(m0, 0), 3);
    // The ring top and the hull (spin group, spin 0) do not move with the phase.
    expect(centre(cornersOf('mx0_untilt', 1))).toEqual(centre(cornersOf('mx0_untilt', 0)));
  });
});

describe('the mechanism entity', () => {
  it('shows Undock or Dock on the interact button by its state, at every placement turn and wand size, with float properties', () => {
    const train = toyTrain();
    const hit = mechanismHitBox(train, p => [p[0] / 53.33, -p[1] / 53.33, p[2] / 53.33]);
    const doc = mechanismBehavior('craftmatic:t_mx', hit) as { 'minecraft:entity': { description: { properties: Record<string, { type: string; default: unknown }> }; components: Record<string, unknown>; component_groups: Record<string, Record<string, { interactions?: Array<{ interact_text: string }> }>>; events: Record<string, unknown> } };
    const ent = doc['minecraft:entity'];
    expect(ent.description.properties[MX_PHASE_PROPERTY]!.type).toBe('float');
    expect(ent.description.properties[MX_SPIN_PROPERTY]!.type).toBe('float');
    const groups = Object.entries(ent.component_groups);
    expect(groups).toHaveLength(4 * 8 * 2);
    for (const [name, g] of groups) {
      const text = g['minecraft:interact']!.interactions![0]!.interact_text;
      expect(text).toBe(name.endsWith('_d') ? 'action.interact.craftmatic_undock' : 'action.interact.craftmatic_dock');
      expect(ent.events[name]).toBeDefined();
    }
    expect(ent.events['craftmatic:size_200']).toBeDefined();
    expect(mechanismLangLines()).toEqual(expect.arrayContaining(['action.interact.craftmatic_undock=Undock', 'action.interact.craftmatic_dock=Dock']));
    expect(JSON.stringify(ent.components['minecraft:type_family'])).toContain(MECHANISM_FAMILY);
  });
});

describe('the runtime (scripts/mechanisms.js on the simulator)', () => {
  const TYPE = 'craftmatic:t_mx';
  function world() {
    const train = toyTrain();
    const config: MechanismRuntimeConfig = { family: MECHANISM_FAMILY, label: 'Toy', items: [{ type: TYPE, label: 'Toy' }], phaseTicks: MECHANISM.PHASE_TICKS, stopTicks: MECHANISM.STOP_TICKS };
    const hit = mechanismHitBox(train, p => [p[0] / 53.33, -p[1] / 53.33, p[2] / 53.33]);
    const h = simHost({ script: mechanismsScript(config), entities: { [TYPE]: mechanismBehavior(TYPE, hit) as Record<string, unknown> } });
    const e = h.spawn(TYPE, { x: 10, y: 0, z: 10 }, { dynamic: { [MX_KEYS.index]: 0, [MX_KEYS.anchor]: { x: 5, y: 0, z: 5 }, [MX_KEYS.rotation]: 90, [MX_KEYS.scale]: 2 } });
    const player = h.addPlayer('Child', { x: 8, y: 0, z: 8 });
    /** Every property write the runtime makes, in order, as `name=value`. */
    const writes: string[] = [];
    const api = h.api(e), setProperty = api.setProperty;
    api.setProperty = (n: string, v: number) => { writes.push(`${n.replace('craftmatic:', '')}=${v}`); return setProperty.call(api, n, v); };
    const state = (): unknown => h.api(e).getDynamicProperty(MX_KEYS.state);
    return {
      h, e, player, writes, state,
      tap: () => { h.engine.emit('entityHitEntity', { damagingEntity: player, hitEntity: e }); h.run(1); },
      press: () => { h.engine.emit('playerInteractWithEntity', { player, target: e }); h.run(1); },
    };
  }

  it('a fresh placement takes its turn and size, undocks at once and spins only once the module is out', () => {
    const w = world();
    w.h.run(12);
    expect(w.e.properties.get(INTERACTIVE_TURN_PROPERTY)).toBe(90);
    expect(w.e.properties.get(INTERACTIVE_SIZE_PROPERTY)).toBe(2);
    expect(w.e.properties.get(MX_PHASE_PROPERTY)).toBe(1);
    expect(w.e.properties.get(MX_SPIN_PROPERTY)).toBe(0);
    expect(w.state()).toBe('undocking');
    w.h.run(MECHANISM.PHASE_TICKS);
    expect(w.state()).toBe('undocked');
    expect(w.e.properties.get(MX_SPIN_PROPERTY)).toBe(1);
    // The button now says Dock (the undocked group at this turn and size).
    expect(w.e.activeGroups).toContain('craftmatic:mxh_90_200_u');
  });

  it('a tap docks: the spin stops first, the phase holds STOP_TICKS, then the module turns back and slides in; an interact undocks again', () => {
    const w = world();
    w.h.run(12 + MECHANISM.PHASE_TICKS);
    w.writes.length = 0;
    w.tap();
    expect(w.state()).toBe('stopping');
    expect(w.writes).toEqual(['mx_spin=0']);
    w.h.run(MECHANISM.STOP_TICKS - 2);
    expect(w.e.properties.get(MX_PHASE_PROPERTY)).toBe(1);
    w.h.run(3);
    expect(w.writes).toEqual(['mx_spin=0', 'mx_phase=0']);
    expect(w.state()).toBe('docking');
    w.h.run(MECHANISM.PHASE_TICKS);
    expect(w.state()).toBe('docked');
    expect(w.e.activeGroups).toContain('craftmatic:mxh_90_200_d');
    // A tap within the debounce is the same tap reported twice.
    w.writes.length = 0;
    w.press();
    w.press();
    expect(w.writes).toEqual(['mx_phase=1']);
    expect(w.state()).toBe('undocking');
    w.h.run(MECHANISM.PHASE_TICKS + 1);
    expect(w.writes).toEqual(['mx_phase=1', 'mx_spin=1']);
    expect(w.state()).toBe('undocked');
  });

  it('keeps its state across a world reload, finishing a move it was in', () => {
    const w = world();
    w.h.run(12 + MECHANISM.PHASE_TICKS);
    w.tap();
    w.h.run(MECHANISM.STOP_TICKS + 2);
    expect(w.state()).toBe('docking');
    w.h.reload();
    w.h.run(12);
    // A move cut short by the reload lands where it was going: docked, still.
    expect(w.state()).toBe('docked');
    expect(w.e.properties.get(MX_PHASE_PROPERTY)).toBe(0);
    expect(w.e.properties.get(MX_SPIN_PROPERTY)).toBe(0);
  });

  it('serialises into a module that names only Script API globals', () => {
    const src = mechanismsScript({ family: MECHANISM_FAMILY, label: 'x', items: [{ type: 'x:y', label: 'x' }], phaseTicks: 80, stopTicks: 45 });
    expect(() => new Function('world', 'system', src.replace(/^import.*\n/, ''))).not.toThrow();
  });
});
