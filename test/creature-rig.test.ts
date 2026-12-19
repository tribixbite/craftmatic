/**
 * FIG-09: brick-built creatures (web/src/engine/creature-rig.ts) - 11389's Rocky walks on his five limbs.
 *
 * A synthetic five-limbed creature made of boxes (a three-plate body, five bars clipped round it, one held level as
 * the set holds Rocky's claw) checks the general rule (body, limbs, hips, planting), the gait schedule (at least three
 * of five feet down at every phase; a planted foot holds still on the ground and stays level while the body walks,
 * through the same hinge composition the entity's bones use), the Molang the client runs against the TypeScript pose,
 * the canon's source corrections, and the walker's per-type step limit.
 */
import { describe, expect, it } from 'vitest';
import type { ParsedBrick } from '../web/src/engine/ldraw-parser.js';
import type { LdrawPartMesh, LdrawTriangle, Vec3 } from '../web/src/engine/ldraw-part-geometry.js';
import {
  CREATURE_FORWARD, CREATURE_GAIT, applyCreatureCorrections, assembleCreature, axisRotation, classifyCreature, creatureClientAnimations,
  creatureFigureTuning, creatureGaitPose, creatureMembers, planCreatureGait, type AssembledCreature, type CreatureGait,
} from '../web/src/engine/creature-rig.js';
import { SET_CANON } from '../web/src/engine/set-canon.js';
import { compileMolang, type MolangEnv } from '../web/src/ui/addon-preview-data.js';
import { FIGURE_TUNING, type FigureLifeConfig } from '../web/src/engine/bedrock-figure-life.js';
import { simulateFigureLife, type SimWorld } from '../web/src/sim/adapters/craftmatic/figure-life.js';
import { BEDROCK_UNITS_PER_LDU } from '../web/src/engine/lego-scale.js';

/** A box mesh whose faces are sampled on a `step` LDU grid (two triangles per grid square), so contact tests see its surface. */
function boxMesh(id: string, min: Vec3, max: Vec3, step = 2): LdrawPartMesh {
  const tris: LdrawTriangle[] = [];
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    const nu = Math.max(1, Math.ceil((max[u]! - min[u]!) / step)), nv = Math.max(1, Math.ceil((max[v]! - min[v]!) / step));
    for (const side of [min[axis]!, max[axis]!]) {
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const p = (a: number, b: number): Vec3 => { const q: Vec3 = [0, 0, 0]; q[axis] = side; q[u] = lerp(min[u]!, max[u]!, a / nu); q[v] = lerp(min[v]!, max[v]!, b / nv); return q; };
        tris.push({ a: p(i, j), b: p(i + 1, j), c: p(i + 1, j + 1), color: 16 }, { a: p(i, j), b: p(i + 1, j + 1), c: p(i, j + 1), color: 16 });
      }
    }
  }
  return { partId: id, resolvedAs: id, triangles: tris, studs: [], bounds: { min, max }, unresolvedRefs: [], description: id };
}

/** A row-major turn about LDraw Y by `yawDeg` (+X toward +Z), after a turn about Z by `pitchDeg` (+X toward +Y, down). */
function limbRotation(yawDeg: number, pitchDeg: number): number[] {
  const cy = Math.cos(yawDeg * Math.PI / 180), sy = Math.sin(yawDeg * Math.PI / 180);
  const cp = Math.cos(pitchDeg * Math.PI / 180), sp = Math.sin(pitchDeg * Math.PI / 180);
  const Ry = [cy, 0, -sy, 0, 1, 0, sy, 0, cy], Rz = [cp, -sp, 0, sp, cp, 0, 0, 0, 1];
  return [0, 1, 2].flatMap(i => [0, 1, 2].map(j => Ry[i * 3]! * Rz[j]! + Ry[i * 3 + 1]! * Rz[3 + j]! + Ry[i * 3 + 2]! * Rz[6 + j]!));
}

/**
 * The synthetic creature, standing at (100, ground 0, 50): a 40 x 8 x 40 body plate with a smaller plate above and
 * below it on the same axis, and five 30-LDU bars from the body's rim at bearings 0, 72, ... 288, pitched 50 degrees
 * down (their tips reach the ground) - except the one at bearing 72, held level (the set's raised claw).
 */
function syntheticCreature(): { bricks: ParsedBrick[]; meshes: Map<string, LdrawPartMesh> } {
  const meshes = new Map<string, LdrawPartMesh>([
    ['body.dat', boxMesh('body', [-20, -8, -20], [20, 0, 20])],
    ['cap.dat', boxMesh('cap', [-10, -6, -10], [10, 0, 10])],
    ['limb.dat', boxMesh('limb', [0, -2, -2], [30, 2, 2])],
  ]);
  const cx = 100, cz = 50, hipY = -26;
  const bricks: ParsedBrick[] = [
    { part: 'body.dat', color: 28, x: cx, y: -22, z: cz },
    { part: 'cap.dat', color: 28, x: cx, y: -30, z: cz },
    { part: 'cap.dat', color: 28, x: cx, y: -16, z: cz },
  ];
  for (let k = 0; k < 5; k++) {
    const bearing = k * 72;
    const r = 19, b = bearing * Math.PI / 180;
    bricks.push({ part: 'limb.dat', color: 28, x: cx + r * Math.cos(b), y: hipY, z: cz + r * Math.sin(b), rot: limbRotation(bearing, k === 1 ? 0 : 50) });
  }
  return { bricks, meshes };
}

function assembled(): AssembledCreature {
  const { bricks, meshes } = syntheticCreature();
  const judged = classifyCreature(bricks, meshes);
  if (!judged.ok) throw new Error(judged.reason);
  return assembleCreature('Test', bricks, meshes, judged.anatomy);
}

/** A planted foot's world position (LDU, creature frame) with the body walked `s` LDU along the forward. */
function footAt(c: AssembledCreature, gait: CreatureGait, k: number, cycles: number, walkedLdu: number): Vec3 {
  const leg = c.legs[k]!, pose = creatureGaitPose(gait, cycles).legs[k]!;
  const apply = (m: number[], v: Vec3): Vec3 => [m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2], m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2], m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2]];
  const r: Vec3 = [leg.footLdu[0] - leg.hipLdu[0], leg.footLdu[1] - leg.hipLdu[1], leg.footLdu[2] - leg.hipLdu[2]];
  // The bones: the lift hinge is the swing hinge's CHILD, both through the hip (creature-rig.ts `assembleCreature`).
  const turned = apply(axisRotation(leg.swingAxis, pose.swingDeg), apply(axisRotation(leg.liftAxis, pose.liftDeg), r));
  return [leg.hipLdu[0] + turned[0] + CREATURE_FORWARD[0] * walkedLdu, leg.hipLdu[1] + turned[1], leg.hipLdu[2] + turned[2] + CREATURE_FORWARD[2] * walkedLdu];
}

describe('brick-built creatures: the general rule (FIG-09)', () => {
  it('finds the body on its axis and five limbs reaching out from it, ordered round the body', () => {
    const { bricks, meshes } = syntheticCreature();
    const judged = classifyCreature(bricks, meshes);
    expect(judged.ok).toBe(true);
    if (!judged.ok) return;
    const a = judged.anatomy;
    expect(a.axis[0]).toBeCloseTo(100, 0);
    expect(a.axis[1]).toBeCloseTo(50, 0);
    expect(a.body).toEqual([0, 1, 2]);
    expect(a.limbs.map(l => l.root).sort()).toEqual([3, 4, 5, 6, 7]);
    const bearings = a.limbs.map(l => l.bearingDeg);
    expect([...bearings].sort((x, y) => x - y)).toEqual(bearings);
    expect(a.loose).toEqual([]);
  });

  it('is not a creature with fewer than three limbs', () => {
    const { bricks, meshes } = syntheticCreature();
    const judged = classifyCreature(bricks.slice(0, 5), meshes);
    expect(judged.ok).toBe(false);
    if (!judged.ok) expect(judged.reason).toMatch(/2 limbs reach out/);
  });

  it('plants every limb on the ground, the one the source held level included, and rigs a swing and a lift hinge at each hip', () => {
    const c = assembled();
    expect(c.legs).toHaveLength(5);
    for (const leg of c.legs) {
      expect(Math.abs(leg.footLdu[1])).toBeLessThan(0.6);
      expect(leg.shortLdu).toBe(0);
    }
    // The level limb is turned down onto the ground; the four pitched ones already stood on it.
    expect(c.legs.filter(l => l.plantDeg < -20)).toHaveLength(1);
    expect(c.legs.filter(l => l.plantDeg === 0)).toHaveLength(4);
    const names = new Set(c.rig.bones.map(b => b.name));
    for (let k = 0; k < 5; k++) for (const n of [`leg${k}`, `leg${k}_lift`, `leg${k}_hip`, `leg${k}_lift_u`]) expect(names.has(n), n).toBe(true);
    expect(c.rig.boneOf.filter(b => /^leg\d_lift_u$/.test(b))).toHaveLength(5);
    expect(c.rig.boneOf.filter(b => b === 'body')).toHaveLength(3);
    // The creature frame: origin on the ground the source stood it on (the pitched bars' lowest point), under the axis.
    expect(c.originLdu).toEqual([100, expect.closeTo(-1.73, 1), 50]);
    // It walks where no leg points along the walk: every leg's plan line at least 18 degrees off the facing.
    const off = c.legs.map(l => {
      const u = [l.footLdu[0] - l.hipLdu[0], l.footLdu[2] - l.hipLdu[2]], n = Math.hypot(u[0]!, u[1]!);
      return Math.asin(Math.min(1, Math.abs(u[0]! / n))) * 180 / Math.PI; // the frame's forward is -Z
    });
    expect(Math.min(...off)).toBeGreaterThan(17.9);
    expect(Math.hypot(...c.facingLdu)).toBeCloseTo(1, 4);
  });
});

describe('brick-built creatures: the wave gait (FIG-09)', () => {
  const c = assembled();
  const gait = planCreatureGait(c.legs, BEDROCK_UNITS_PER_LDU);

  it('keeps at least three of five feet planted at every phase, at most two in the air, each leg lifting in turn', () => {
    expect(gait.minPlanted).toBe(3);
    expect(gait.duty).toBeGreaterThanOrEqual(0.75);
    let fewest = 5;
    for (let i = 0; i < 5000; i++) {
      const planted = creatureGaitPose(gait, i / 5000).legs.filter(l => l.planted).length;
      fewest = Math.min(fewest, planted);
    }
    expect(fewest).toBeGreaterThanOrEqual(3);
    expect(gait.legs.map(l => l.phaseOffset)).toEqual([0, 0.2, 0.4, 0.6, 0.8]);
    // Every leg swings once a cycle, within the gait's largest swing.
    for (const l of gait.legs) expect(l.swingDeg).toBeLessThanOrEqual(CREATURE_GAIT.maxSwingDeg + 1e-6);
  });

  it('holds a planted foot still on the ground while the body walks (foot speed matches body speed), and keeps it level', () => {
    const blocksPerLdu = BEDROCK_UNITS_PER_LDU / 16;
    const cycleLdu = gait.cycleBlocks / blocksPerLdu;
    for (let k = 0; k < 5; k++) {
      const offset = gait.legs[k]!.phaseOffset;
      // Walk through this leg's whole stance: cycles from -offset (p = 0) to duty - offset.
      const samples: Vec3[] = [];
      for (let i = 0; i <= 50; i++) {
        const cycles = 1 - offset + gait.duty * i / 50 * 0.999;
        samples.push(footAt(c, gait, k, cycles, cycles * cycleLdu));
      }
      const along = samples.map(p => p[2]!), height = samples.map(p => p[1]!);
      // The body moves a whole stance (duty x cycle); the foot on the ground slips under 5 percent of that (the
      // hinges' first-order solve; the rest is the arc of a rigid limb), and rises or sinks no more than the drift
      // limit at either end of its stride (`STANCE_DRIFT_MAX_LDU`, 1.5 LDU: a fifth of a plate).
      const stanceLdu = gait.duty * cycleLdu;
      expect(stanceLdu).toBeGreaterThan(4);
      expect(Math.max(...along) - Math.min(...along), `leg ${k} slip`).toBeLessThan(0.05 * stanceLdu);
      expect(Math.max(...height.map(Math.abs)), `leg ${k} height`).toBeLessThan(1.6);
    }
  });

  it('lifts each foot clear of the ground in swing and carries it forward', () => {
    for (let k = 0; k < 5; k++) {
      const offset = gait.legs[k]!.phaseOffset;
      const mid = 1 - offset + gait.duty + (1 - gait.duty) / 2;
      const foot = footAt(c, gait, k, mid, 0);
      expect(foot[1], `leg ${k} lift`).toBeLessThan(-CREATURE_GAIT.minLiftLdu * 0.8);
      const start = footAt(c, gait, k, 1 - offset + gait.duty, 0), end = footAt(c, gait, k, 2 - offset - 1e-6, 0);
      // Forward is LDraw -Z: the foot ends the swing further forward than it began it.
      expect(end[2] - start[2]).toBeLessThan(0);
    }
  });

  it('settles every foot on the ground when it stands still', () => {
    for (let i = 0; i < 20; i++) for (const l of creatureGaitPose(gait, i / 20, 0).legs) {
      expect(l.swingDeg).toBeCloseTo(0, 9);
      expect(l.liftDeg).toBeCloseTo(0, 9);
    }
  });

  it('ships a client walk whose Molang is the TypeScript pose, locked to the ground walked and shuffling on a turn', () => {
    const anim = creatureClientAnimations('craftmatic:test_fig1', gait);
    const clip = (anim.file as { animations: Record<string, { bones: Record<string, { rotation?: unknown[]; position?: unknown[] }> }> }).animations[anim.id]!;
    const programs = new Map(Object.entries(clip.bones).map(([bone, ch]) => [bone, compileMolang(String(ch.rotation?.[1] ?? '0'))]));
    const init = anim.client.initialize.map(compileMolang), pre = anim.client.preAnimation.map(compileMolang);
    const env = (q: Record<string, number>, vars: Map<string, number>): MolangEnv => ({ vars, property: () => undefined, query: name => q[name] });
    // Walking at the minifig's full-swing speed and over: the pose at each distance is the TS pose at distance / cycle.
    const vars = new Map<string, number>();
    for (const p of init) p(env({ body_y_rotation: 0 }, vars));
    for (let i = 0; i < 40; i++) {
      const blocks = i * 0.037;
      const q = { body_y_rotation: 0, modified_distance_moved: blocks * gait.unitsPerBlock, modified_move_speed: 0.2, is_moving: 1, delta_time: 0.05 };
      for (const p of pre) p(env(q, vars));
      const want = creatureGaitPose(gait, blocks / gait.cycleBlocks);
      gait.legs.forEach((l, k) => {
        expect(-programs.get(l.bone)!(env(q, vars)), `leg ${k} swing at ${blocks}`).toBeCloseTo(want.legs[k]!.swingDeg, 3);
        expect(-programs.get(l.liftBone)!(env(q, vars)), `leg ${k} lift at ${blocks}`).toBeCloseTo(want.legs[k]!.liftDeg, 3);
      });
    }
    // Standing still: every leg at rest.
    const still = { body_y_rotation: 0, modified_distance_moved: 1.48 * gait.unitsPerBlock, modified_move_speed: 0, is_moving: 0, delta_time: 0.05 };
    for (const p of pre) p(env(still, vars));
    for (const l of gait.legs) expect(Math.abs(programs.get(l.bone)!(env(still, vars)))).toBeLessThan(1e-9);
    // Turning on the spot (the walker's 10.8 degrees a tick): the feet step though the body covers no ground.
    let lifted = 0;
    for (let i = 1; i <= 60; i++) {
      const q = { ...still, body_y_rotation: i * 10.8 - 360 * Math.round(i * 10.8 / 360) };
      for (const p of pre) p(env(q, vars));
      if (gait.legs.some(l => Math.abs(programs.get(l.liftBone)!(env(q, vars))) > 5)) lifted++;
    }
    expect(lifted).toBeGreaterThan(10);
  });
});

describe('brick-built creatures: 11389 Rocky canon and the walker (FIG-09)', () => {
  it("puts Rocky's two arm skeletons back on the wheel rim, at bearings 234 and 90, and reports a source they do not match", () => {
    const canon = SET_CANON['11389']!.creatures!;
    const rot = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const source: ParsedBrick[] = [
      { part: '93609.dat', color: 28, x: 225.316, y: -54.25, z: 8.4974, rot },
      { part: '93609.dat', color: 28, x: 270, y: -47.9552, z: 60.3069, rot },
      { part: '4740.dat', color: 28, x: 270, y: -53.25, z: 70, rot },
    ];
    const { bricks, report } = applyCreatureCorrections(source, canon);
    expect(report.applied).toHaveLength(2);
    expect(report.missed).toEqual([]);
    expect(source[0]!.x).toBe(225.316); // the input is untouched
    const bearing = (b: ParsedBrick): number => Math.atan2(b.z - 70, b.x - 270) * 180 / Math.PI;
    expect(bearing(bricks[0]!)).toBeCloseTo(-126.0, 0);
    expect(bearing(bricks[1]!)).toBeCloseTo(90, 0);
    for (const b of bricks.slice(0, 2)) {
      expect(Math.hypot(b.x - 270, b.z - 70)).toBeCloseTo(20.0, 0);
      expect(b.y).toBe(-35.25);
      // Still a rotation (rows of unit length).
      for (let i = 0; i < 3; i++) expect(Math.hypot(b.rot![i * 3]!, b.rot![i * 3 + 1]!, b.rot![i * 3 + 2]!)).toBeCloseTo(1, 3);
    }
    expect(bricks[2]).toBe(source[2]);
    const other = applyCreatureCorrections([source[2]!], canon);
    expect(other.report.missed).toHaveLength(2);
    expect(other.bricks).toEqual([source[2]]);
  });

  it('finds the creature at the canon point and leaves a base plate under its feet out of it', () => {
    const { bricks, meshes } = syntheticCreature();
    meshes.set('base.dat', boxMesh('base', [-200, 0, -200], [200, 8, 200], 40));
    const withBase = [...bricks, { part: 'base.dat', color: 2, x: 100, y: 0, z: 50 }];
    const members = creatureMembers(withBase, meshes, { name: 'Test', at: [100, -22, 50] });
    expect(members).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(creatureMembers(withBase, meshes, { name: 'Test', at: [600, -22, 50] })).toEqual([]);
  });

  it("walks a creature no higher than its own legs step (its type's tuning), where a minifig climbs", () => {
    // A ground floor with a half-block slab over most of the area: the minifig (0.6 step) roams onto it, the creature
    // (hips 0.4 blocks up: a 0.32 step) keeps to the ground beside it.
    const cells = [];
    for (let x = 3; x < 10; x++) for (let z = 0; z < 10; z++) cells.push({ x, y: 0, z, lo: 0, hi: 8 });
    const tuning = creatureFigureTuning(0.4, FIGURE_TUNING);
    expect(tuning).toEqual({ maxUp: 0.32, maxDown: 0.32, seatChance: 0 });
    const config: Omit<FigureLifeConfig, 'colliders' | 'interactiveFamily'> = {
      figureTypes: ['craftmatic:a_fig1', 'craftmatic:a_fig2'], seatTypes: [], bodyHeights: {}, bodyHeight: 1.8, tuning: FIGURE_TUNING,
      typeTuning: { 'craftmatic:a_fig2': tuning },
    };
    const w: SimWorld = { cells, area: [0, 0, 10, 10], ground: 0, figures: [
      { typeId: 'craftmatic:a_fig1', at: { x: 1.5, y: 0, z: 4.5 } },
      { typeId: 'craftmatic:a_fig2', at: { x: 1.5, y: 0, z: 6.5 } },
    ] };
    const [minifig, creature] = simulateFigureLife(w, config, 6000, 11);
    const path = (t: typeof minifig): number => t!.reduce((s, p, i, a) => (i ? s + Math.hypot(p.x - a[i - 1]!.x, p.z - a[i - 1]!.z) : 0), 0);
    expect(Math.max(...minifig!.map(p => p.y))).toBeGreaterThan(0.4);
    expect(Math.max(...creature!.map(p => p.y))).toBeLessThan(0.1);
    expect(path(creature)).toBeGreaterThan(3);
  });
});
