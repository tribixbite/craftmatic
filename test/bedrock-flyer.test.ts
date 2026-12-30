/**
 * Flyer mounts (engine/bedrock-flyer.ts, the `orbit` ride of
 * engine/bedrock-rides.ts, the `flyer` motion of engine/bedrock-vehicle.ts):
 * the detector on a fake scene of box parts, the orbit path's shape, and the
 * serialised runtimes on the headless simulator (test/_sim-host.ts) - the orbit that carries a figure,
 * the summon-and-fade of the player's clouds, and the client bob.
 */
import { describe, expect, it } from 'vitest';
import { FLYER, findMounts, flyerScript, flyerSeatTop, companionSeatDrop, modelBoxLdu, orbitPathLdu, type FlyerRuntimeConfig } from '../web/src/engine/bedrock-flyer.js';
import { RIDE, ridesScript } from '../web/src/engine/bedrock-rides.js';
import { companionSeatBehavior, mountCarBehavior } from '../web/src/engine/playable-addon.js';
import type { SimEntity } from '../web/src/sim/entity/entity.js';
import { simHost, solidBelow } from './_sim-host.js';
import { FLYER_BOB, VEHICLE_BODY_MOTION, vehicleClientAnimation } from '../web/src/engine/bedrock-vehicle.js';
import { SET_CANON } from '../web/src/engine/set-canon.js';
import type { SceneFigure } from '../web/src/engine/bedrock-scene-actors.js';
import type { LdrawPartMesh, LdrawTriangle, Vec3 } from '../web/src/engine/ldraw-part-geometry.js';
import type { ParsedBrick } from '../web/src/engine/ldraw-parser.js';

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const brick = (part: string, color: number, x: number, y: number, z: number, rot: number[] = I): ParsedBrick => ({ part, color, x, y, z, rot });

/** A mesh of one axis-aligned box (two triangles per face), LDraw frame, origin at the top like the library's bricks. */
function boxMesh(partId: string, description: string, min: Vec3, max: Vec3): LdrawPartMesh {
  const triangles: LdrawTriangle[] = [];
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3): void => { triangles.push({ a, b, c, color: 16 }, { a, b: c, c: d, color: 16 }); };
  const [n, x] = [min, max];
  quad([n[0], n[1], n[2]], [x[0], n[1], n[2]], [x[0], n[1], x[2]], [n[0], n[1], x[2]]);
  quad([n[0], x[1], n[2]], [x[0], x[1], n[2]], [x[0], x[1], x[2]], [n[0], x[1], x[2]]);
  quad([n[0], n[1], n[2]], [x[0], n[1], n[2]], [x[0], x[1], n[2]], [n[0], x[1], n[2]]);
  quad([n[0], n[1], x[2]], [x[0], n[1], x[2]], [x[0], x[1], x[2]], [n[0], x[1], x[2]]);
  quad([n[0], n[1], n[2]], [n[0], n[1], x[2]], [n[0], x[1], x[2]], [n[0], x[1], n[2]]);
  quad([x[0], n[1], n[2]], [x[0], n[1], x[2]], [x[0], x[1], x[2]], [x[0], x[1], n[2]]);
  return { partId, resolvedAs: partId, triangles, studs: [], bounds: { min, max }, unresolvedRefs: [], description } as LdrawPartMesh;
}

const MESHES = new Map<string, LdrawPartMesh>([
  ['3003.dat', boxMesh('3003', 'Brick  2 x  2', [-20, 0, -20], [20, 24, 20])],
  ['3024.dat', boxMesh('3024', 'Plate  1 x  1', [-10, 0, -10], [10, 8, 10])],
  ['973.dat', boxMesh('973', 'Minifig Torso', [-19, -12, -10], [19, 32, 10])],
  ['30374.dat', boxMesh('30374', 'Bar  4L Lightsaber Blade', [-4, 0, -4], [4, 100, 4])],
]);
const Y_TO_X = [0, 1, 0, -1, 0, 0, 0, 0, 1];
const GREY = 72, YELLOW = 14, ORANGE = 25, TRANS_CLEAR = 47;
const CLOUD_X = 200, CLOUD_TOP = -208;

/**
 * A scene like the Nimbus fixture: a 3 x 3 x 17 pillar of grey bricks (153),
 * a 20-part yellow cloud two studs off its flank at `CLOUD_X`, a minifig torso
 * standing on the cloud, and a 100-LDU clear bar joining pillar and cloud.
 */
function scene(options: { barColour?: number; cloudGrey?: number; figureOn?: 'cloud' | 'pillar' | 'air' | 'none' } = {}) {
  const bricks: ParsedBrick[] = [];
  for (let k = 0; k < 17; k++) for (const x of [-40, 0, 40]) for (const z of [-40, 0, 40]) bricks.push(brick('3003.dat', GREY, x, -24 - 24 * k, z));
  const cloud: ParsedBrick[] = [];
  for (const ix of [-30, -10, 10, 30]) for (const iz of [-30, -10, 10, 30]) cloud.push(brick('3024.dat', YELLOW, CLOUD_X + ix, -200, iz));
  for (const ix of [-10, 10]) for (const iz of [-10, 10]) cloud.push(brick('3024.dat', YELLOW, CLOUD_X + ix, CLOUD_TOP, iz));
  cloud.slice(0, options.cloudGrey ?? 0).forEach(b => { b.color = GREY; });
  bricks.push(...cloud);
  bricks.push(brick('30374.dat', options.barColour ?? TRANS_CLEAR, 60, -196, 0, Y_TO_X)); // x 60..160
  const figures: SceneFigure[] = [];
  const where = options.figureOn ?? 'cloud';
  if (where !== 'none') {
    const floor = where === 'cloud' ? CLOUD_TOP : where === 'pillar' ? -24 * 17 : -400;
    const x = where === 'cloud' ? CLOUD_X : where === 'air' ? 400 : 0; // 'air': off every part's footprint
    const torso = brick('973.dat', ORANGE, x, floor - 72, 0);
    bricks.push(torso);
    figures.push({ bricks: [torso], centreLdu: [x, floor - 48, 0], floorLdu: floor, facingLdu: [0, -1], tiltDeg: 0, seated: false });
  }
  return { bricks, figures, cloud };
}
const CANON = SET_CANON['11390']!.mounts!;

describe('findMounts', () => {
  it('finds the cloud under the figure: 20 parts, all cloud colours, its top under the soles', () => {
    const s = scene();
    const r = findMounts(s.bricks, MESHES, s.figures, CANON);
    expect(r.missing).toEqual([]);
    expect(r.mounts).toHaveLength(1);
    const m = r.mounts[0]!;
    expect(m.bricks).toHaveLength(20);
    expect(new Set(m.bricks)).toEqual(new Set(s.cloud));
    expect(m.colourShare).toBe(1);
    expect(m.figure).toBe(s.figures[0]);
    expect(m.topLdu).toEqual([CLOUD_X, CLOUD_TOP, 0]);
    expect(m.canon.style).toBe('cloud');
  });

  it('a translucent bar between the cloud and the model does not join them; an opaque one does, and the cloud is then the model', () => {
    const joined = scene({ barColour: YELLOW });
    const r = findMounts(joined.bricks, MESHES, joined.figures, CANON);
    expect(r.mounts).toEqual([]);
    expect(r.missing).toHaveLength(1);
    expect(r.missing[0]!.reason).toMatch(/over 80|largest/);
  });

  it('a cluster of the wrong colours is not the mount, and the report says how far off it is', () => {
    const s = scene({ cloudGrey: 12 });
    const r = findMounts(s.bricks, MESHES, s.figures, CANON);
    expect(r.mounts).toEqual([]);
    expect(r.missing[0]!.reason).toMatch(/40 percent .* cloud colours/);
  });

  it('a figure on the model itself, in the air, or no figure at all: nothing found, each with its reason', () => {
    expect(findMounts(scene({ figureOn: 'pillar' }).bricks, MESHES, scene({ figureOn: 'pillar' }).figures, CANON).missing[0]!.reason).toMatch(/153 parts \(over 80\)/);
    expect(findMounts(scene({ figureOn: 'air' }).bricks, MESHES, scene({ figureOn: 'air' }).figures, CANON).missing[0]!.reason).toMatch(/stands on no solid part/);
    expect(findMounts(scene({ figureOn: 'none' }).bricks, MESHES, [], CANON).missing[0]!.reason).toMatch(/no upright figure/);
    expect(findMounts(scene().bricks, MESHES, scene().figures, []).mounts).toEqual([]);
  });

  describe('a canon `at` hint finds a mount nobody stands on (the official 11390: Goku set aside, his Kintoun on a bracket)', () => {
    const AT = [{ ...CANON[0]!, at: [CLOUD_X, -204, 0] as [number, number, number] }];
    it('the figure set aside on the ground rides the cloud the hint names', () => {
      const s = scene({ figureOn: 'air' });
      const r = findMounts(s.bricks, MESHES, s.figures, AT);
      expect(r.missing).toEqual([]);
      expect(new Set(r.mounts[0]!.bricks)).toEqual(new Set(s.cloud));
      expect(r.mounts[0]!.figure).toBe(s.figures[0]);
      expect(r.mounts[0]!.topLdu).toEqual([CLOUD_X, CLOUD_TOP, 0]);
    });
    it('a cloud fixed to the model by an opaque part of another colour is still the cloud (only cloud colours join it)', () => {
      const s = scene({ barColour: GREY, figureOn: 'air' });
      const r = findMounts(s.bricks, MESHES, s.figures, AT);
      expect(r.missing).toEqual([]);
      expect(new Set(r.mounts[0]!.bricks)).toEqual(new Set(s.cloud));
    });
    it('without the hint, or with a hint where no cloud is, nothing changes', () => {
      const s = scene({ figureOn: 'air' });
      expect(findMounts(s.bricks, MESHES, s.figures, CANON).missing[0]!.reason).toMatch(/stands on no solid part/);
      const far = [{ ...CANON[0]!, at: [-900, -200, 0] as [number, number, number] }];
      expect(findMounts(s.bricks, MESHES, s.figures, far).mounts).toEqual([]);
    });
    it('the official 11390 canon names its Kintoun', () => {
      expect(SET_CANON['11390']!.mounts![0]!.at).toBeDefined();
    });
  });

  it('the model box leaves out what is excluded', () => {
    const s = scene();
    const all = modelBoxLdu(s.bricks, MESHES)!;
    const without = modelBoxLdu(s.bricks, MESHES, new Set([...s.cloud, s.figures[0]!.bricks[0]!]))!;
    expect(all.max[0]).toBe(CLOUD_X + 40);
    expect(without.max[0]).toBe(160); // the bar's far end
    expect(without.min[1]).toBe(-24 * 17);
  });
});

describe('orbitPathLdu', () => {
  const box = { min: [-60, -408, -60] as Vec3, max: [60, 0, 60] as Vec3 };
  const path = orbitPathLdu(box, [CLOUD_X, CLOUD_TOP, 0]);
  const r = Math.hypot(60, 60) + FLYER.ORBIT_MARGIN_LDU;

  it('is a closed loop of ORBIT_POINTS points on a circle just outside the footprint diagonal, starting nearest the mount', () => {
    expect(path).toHaveLength(FLYER.ORBIT_POINTS);
    for (const p of path) expect(Math.hypot(p[0], p[2])).toBeCloseTo(r, 6);
    expect(path[0]![0]).toBeCloseTo(r, 6); // the mount is at +x
    expect(path[0]![2]).toBeCloseTo(0, 6);
    const seg = Math.hypot(path[1]![0] - path[0]![0], path[1]![2] - path[0]![2]);
    const close = Math.hypot(path[0]![0] - path[path.length - 1]![0], path[0]![2] - path[path.length - 1]![2]);
    expect(close).toBeCloseTo(seg, 6);
  });

  it('turns one way the whole lap', () => {
    const cross = (k: number): number => { const a = path[k]!, b = path[(k + 1) % path.length]!, c = path[(k + 2) % path.length]!; return (b[0] - a[0]) * (c[2] - b[2]) - (b[2] - a[2]) * (c[0] - b[0]); };
    const sign = Math.sign(cross(0));
    for (let k = 0; k < path.length; k++) expect(Math.sign(cross(k))).toBe(sign);
  });

  it('flies in the upper third, rising and falling ORBIT_BOB_PERIODS times by ORBIT_BOB_LDU', () => {
    const y0 = box.max[1] - FLYER.ORBIT_HEIGHT_FRACTION * (box.max[1] - box.min[1]);
    const ys = path.map(p => p[1]);
    expect(Math.min(...ys)).toBeCloseTo(y0 - FLYER.ORBIT_BOB_LDU, 6);
    expect(Math.max(...ys)).toBeCloseTo(y0 + FLYER.ORBIT_BOB_LDU, 6);
    expect(y0).toBeLessThan(box.max[1] - (box.max[1] - box.min[1]) * 2 / 3); // LDraw y down: above the model's two-thirds line
    // The sine is exactly zero on four of the 64 points; count the sign changes between the others.
    const signs = ys.map(y => Math.abs(y - y0) < 1e-9 ? 0 : Math.sign(y - y0)).filter(s => s !== 0);
    let crossings = 0;
    for (let k = 0; k < signs.length; k++) if (signs[k] !== signs[(k + 1) % signs.length]) crossings++;
    expect(crossings).toBe(FLYER.ORBIT_BOB_PERIODS * 2);
  });

  describe('swoops low once a lap so a child on the ground can tap the companion (official 11390: an orbit 12 blocks up was out of reach)', () => {
    const tall = { min: [-200, -800, -150] as Vec3, max: [200, 0, 150] as Vec3 };
    const MOUNT_H = 105; // the Kintoun, ~1.97 blocks
    const swoop = orbitPathLdu(tall, [-300, -340, 135], FLYER, MOUNT_H);
    const ys = swoop.map(p => p[1]);
    it('at its lowest the mount\'s underside clears the ground by ORBIT_SWOOP_CLEAR_LDU, at the lap\'s start', () => {
      const low = tall.max[1] - MOUNT_H - FLYER.ORBIT_SWOOP_CLEAR_LDU;
      expect(Math.max(...ys)).toBeCloseTo(low, 6); // LDraw y down: the largest y is the lowest point
      expect(ys[0]).toBeCloseTo(low, 6);
    });
    it('spends the rest of the lap at the orbit height (the swoop is ORBIT_SWOOP_SHARE of the lap)', () => {
      const plain = orbitPathLdu(tall, [-300, -340, 135]);
      const same = swoop.filter((p, k) => Math.abs(p[1] - plain[k]![1]) < 1e-9).length;
      expect(same).toBeGreaterThanOrEqual(Math.floor(FLYER.ORBIT_POINTS * (1 - FLYER.ORBIT_SWOOP_SHARE)) - 1);
      // A spiral, never a dive: each segment falls or climbs at most 1.5 x its own horizontal run (56 degrees).
      for (let k = 0; k < swoop.length; k++) {
        const a = swoop[k]!, b = swoop[(k + 1) % swoop.length]!;
        expect(Math.abs(b[1] - a[1])).toBeLessThanOrEqual(1.5 * Math.hypot(b[0] - a[0], b[2] - a[2]));
      }
    });
  });
});

/** A set figure: the rider type an orbit carries and re-seats, and what a child taps to summon a cloud. */
const FIGURE_TYPE = { components: { 'minecraft:type_family': { family: ['craftmatic_figure'] }, 'minecraft:collision_box': { width: 0.6, height: 1.8 } } };

describe('the orbit ride runtime', () => {
  /**
   * `scripts/rides.js` (ridesScript) on the headless simulator (test/_sim-host.ts): an
   * orbit seat of the pack's own companion-seat type with its path, a cloud car of the
   * pack's own mount-car type beside it, and one figure of the rider type nearby.
   */
  function world(options: { seated?: boolean; path?: Array<{ x: number; y: number; z: number }> } = {}) {
    const path = options.path ?? [{ x: 10, y: 20, z: 0 }, { x: 0, y: 21, z: 10 }, { x: -10, y: 20, z: 0 }, { x: 0, y: 19, z: -10 }];
    const h = simHost({
      script: ridesScript({ seatType: 'craftmatic:t_ride', rides: [{ kind: 'orbit', carType: 'craftmatic:t_car', seatType: 'craftmatic:t_orbit', riderType: 'craftmatic:t_fig1' }], constants: RIDE }),
      entities: { 'craftmatic:t_orbit': companionSeatBehavior('t_orbit') as Record<string, unknown>, 'craftmatic:t_car': mountCarBehavior('t_car', { width: 1, height: 0.5 }) as Record<string, unknown>, 'craftmatic:t_fig1': FIGURE_TYPE },
    });
    const seat = h.spawn('craftmatic:t_orbit', path[0]!, { dynamic: { 'craftmatic:ride': 0, 'craftmatic:ride_scale': 1, 'craftmatic:ride_path': JSON.stringify(path) } });
    const car = h.spawn('craftmatic:t_car', { x: 10, y: 19.5, z: 0.5 }, { dynamic: { 'craftmatic:ride': 0 } });
    // Standing near the orbit's start, inside the re-seat reach (ORBIT_RESEAT_REACH) and 2 blocks under the seat.
    const figure = h.spawn('craftmatic:t_fig1', { x: 12, y: 18, z: 0 });
    if (options.seated) h.seat(figure, seat);
    return { h, seat, car, figure, path, get riders() { return seat.riderList(); }, run: (n: number) => h.run(n) };
  }

  it('starts by itself, carries the cloud at its offset, faces along the loop and wraps round', () => {
    const w = world({ seated: true });
    w.run(RIDE.ORBIT_ADOPT_TICKS + 2);
    const start = w.seat.location;
    expect(Math.hypot(start.x - 10, start.z)).toBeGreaterThan(0.05); // moving
    expect(w.car.location.y - w.seat.location.y).toBeCloseTo(-0.5, 6);
    expect(w.car.location.z - w.seat.location.z).toBeCloseTo(0.5, 6);
    expect(w.figure.rotation.y).toBeCloseTo(w.seat.rotation.y, 6);
    // The diamond's lap is ~57 blocks at 3 blocks/s: after 30 s it has wrapped and is still on the loop (7.07 at a mid-edge, 10 at a corner).
    w.run(600);
    expect(Math.hypot(w.seat.location.x, w.seat.location.z)).toBeGreaterThan(7);
    expect(Math.hypot(w.seat.location.x, w.seat.location.z)).toBeLessThan(10.1);
  });

  it('puts its figure on the seat when it is off, and a figure a player is holding is not fought for every tick', () => {
    const w = world();
    expect(w.riders).toHaveLength(0);
    w.run(RIDE.ORBIT_ADOPT_TICKS + 2);
    expect(w.riders).toEqual([w.figure]);
    // Teleported up onto the seat, and riding along with it since.
    expect(Math.abs(w.figure.location.y - 20)).toBeLessThan(1.5);
    // Knocked off: put back after ORBIT_RESEAT_TICKS.
    w.h.unseat(w.figure);
    w.run(2);
    expect(w.riders).toHaveLength(0);
    w.run(RIDE.ORBIT_RESEAT_TICKS + 1);
    expect(w.riders).toEqual([w.figure]);
  });

  /** The longest run of consecutive ticks the seat stood still at the path's first point, over `ticks`. */
  function longestHoldAtStart(w: ReturnType<typeof world>, ticks: number): number {
    const p0 = w.path[0]!;
    let run = 0, best = 0;
    for (let k = 0; k < ticks; k++) {
      w.run(1);
      const l = w.seat.location;
      run = Math.hypot(l.x - p0.x, l.y - p0.y, l.z - p0.z) < 1e-6 ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best;
  }

  it('holds still at the bottom of its swoop for ORBIT_DWELL_TICKS each lap, so a child taps it (Saga 14a: Goku passed too fast)', () => {
    // The flyer's swooping lap starts at its lowest point (orbitPathLdu): here 3 blocks under the rest of the loop.
    const w = world({ seated: true, path: [{ x: 10, y: 18, z: 0 }, { x: 0, y: 21, z: 10 }, { x: -10, y: 21, z: 0 }, { x: 0, y: 21, z: -10 }] });
    // The lap is ~58 blocks at 3 blocks/s, ~390 ticks: two laps' worth of ticks pass the start at least once.
    expect(longestHoldAtStart(w, 900)).toBeGreaterThanOrEqual(RIDE.ORBIT_DWELL_TICKS);
  });

  it('never holds on a lap whose start is not its lowest point (no swoop: a plain orbit keeps moving)', () => {
    expect(longestHoldAtStart(world({ seated: true }), 900)).toBeLessThanOrEqual(1);
  });

  it('serialises into a module that names only Script API globals', () => {
    const src = ridesScript({ seatType: 'x:y', rides: [{ kind: 'orbit', carType: 'x:c', seatType: 'x:s', riderType: 'x:f' }], constants: RIDE });
    expect(() => new Function('world', 'system', src.replace(/^import.*\n/, ''))).not.toThrow();
  });
});

describe('the summon-and-fade runtime', () => {
  const CLOUD = 'craftmatic:t_cloud', FIG = 'craftmatic:t_fig1', CAR = 'craftmatic:t_car', SEAT = 'craftmatic:t_orbit';
  /** The summoned cloud: a player seat, the vehicle family and the wand's size events the summon copies. */
  const CLOUD_TYPE = {
    components: { 'minecraft:type_family': { family: ['craftmatic_vehicle'] }, 'minecraft:collision_box': { width: 1, height: 0.5 }, 'minecraft:rideable': { seat_count: 1, family_types: ['player'], seats: [{ position: [0, 0.5, 0] }] } },
    component_groups: { 'craftmatic:size_100': { 'minecraft:scale': { value: 1 } }, 'craftmatic:size_200': { 'minecraft:scale': { value: 2 } } },
    events: { 'craftmatic:size_100': { add: { component_groups: ['craftmatic:size_100'] } }, 'craftmatic:size_200': { add: { component_groups: ['craftmatic:size_200'] } } },
  };
  /**
   * `scripts/flyer.js` (flyerScript) on the headless simulator: the companion figure,
   * its cloud car and seat (the pack's own companion types) standing where the orbit
   * left them, and a child on the ground (solid at and under `groundY`) who taps them.
   * Every summoned cloud's triggered events are recorded, and every `addEffect` the
   * runtime makes on the player (the call, as it was made).
   */
  function world(options: { sizeFactor?: number; groundY?: number } = {}) {
    const groundY = options.groundY ?? 0; // the ground's top block: every block at or under it is solid
    const config: FlyerRuntimeConfig = {
      mounts: [{ cloudType: CLOUD, summonTypes: [FIG, CAR, SEAT], seatType: SEAT, label: 'Nimbus' }],
      sizeEvents: [100, 200].map(pct => ({ pct, event: `craftmatic:size_${pct}` })),
      particle: 'minecraft:test_puff', spawnSound: 'random.pop', fadeSound: 'random.fizz',
      constants: { EMPTY_DESPAWN_TICKS: FLYER.EMPTY_DESPAWN_TICKS, CLOUD_CAP: FLYER.CLOUD_CAP, TAP_COOLDOWN_TICKS: FLYER.TAP_COOLDOWN_TICKS, SPAWN_AHEAD_BLOCKS: FLYER.SPAWN_AHEAD_BLOCKS, DISMOUNT_DROP_BLOCKS: FLYER.DISMOUNT_DROP_BLOCKS, DISMOUNT_SLOW_FALL_TICKS: FLYER.DISMOUNT_SLOW_FALL_TICKS },
    };
    const h = simHost({
      script: flyerScript(config), terrain: solidBelow(groundY + 1),
      entities: { [CLOUD]: CLOUD_TYPE, [FIG]: FIGURE_TYPE, [CAR]: mountCarBehavior('t_car', { width: 1, height: 0.5 }) as Record<string, unknown>, [SEAT]: companionSeatBehavior('t_orbit') as Record<string, unknown>, 'craftmatic:t_prop': FIGURE_TYPE },
    });
    const spawned: SimEntity[] = [], removed: SimEntity[] = [];
    const events = new Map<SimEntity, string[]>();
    h.engine.on('entitySpawn', ({ entity }) => {
      if (entity.typeId !== CLOUD) return;
      spawned.push(entity);
      const list: string[] = [];
      events.set(entity, list);
      const api = h.api(entity), trigger = api.triggerEvent;
      api.triggerEvent = (name: string) => { list.push(name); return trigger(name); };
    });
    h.engine.on('entityRemove', ({ entity }) => { if (entity.typeId === CLOUD) removed.push(entity); });
    const seat = h.spawn(SEAT, { x: 30, y: 20, z: 0 }, { dynamic: { 'craftmatic:ride_scale': options.sizeFactor ?? 1 } });
    const figure = h.spawn(FIG, { x: 30, y: 20, z: 0 });
    const car = h.spawn(CAR, { x: 30, y: 19.5, z: 0 });
    const player = h.addPlayer('Child', { x: 0.5, y: groundY + 1, z: 0.5 });
    const effects: Array<{ id: string; ticks: number; options: unknown }> = [];
    const api = h.api(player), addEffect = api.addEffect;
    api.addEffect = (id: string, ticks: number, opts: unknown) => { effects.push({ id, ticks, options: opts }); return addEffect(id, ticks, opts); };
    let hudFrom = 0;
    const live = (): SimEntity[] => spawned.filter(c => c.valid);
    /**
     * A tap (a hit or a press) is delivered in the next tick's script phase. The cloud cannot take a
     * rider in the tick it spawned (quirk `add-rider-spawn-tick`), so the runtime boards the player 2
     * ticks later (its own `runTimeout`): a touch runs those 3 ticks, and the child is aboard after it.
     */
    const touch = (event: 'entityHitEntity' | 'playerInteractWithEntity', target: SimEntity): void => {
      if (event === 'entityHitEntity') h.engine.emit(event, { damagingEntity: player, hitEntity: target });
      else h.engine.emit(event, { player, target });
      h.run(3);
    };
    /** Move a cloud (and whoever rides it) to height `y`, as flying up or down does. */
    const flyTo = (cloud: SimEntity, y: number): void => { cloud.location = { ...cloud.location, y }; cloud.placeRiders(); };
    return {
      h, player, figure, car, seat, live, removed, effects, flyTo,
      get events() { return events; },
      /** The last action-bar line the child was shown since `clearHud`, or ''. */
      get hud(): string { return h.lines('actionbar', 'Child').slice(hudFrom).at(-1) ?? ''; },
      clearHud: () => { hudFrom = h.lines('actionbar', 'Child').length; },
      stat: (key: string): number => h.host.stats.get(key) ?? 0,
      tap: (target: SimEntity) => touch('playerInteractWithEntity', target),
      hit: (target: SimEntity) => touch('entityHitEntity', target),
      run: (n: number) => h.run(n),
    };
  }

  it('a tap on the figure summons a cloud ahead of the player, mounts them, puffs and sounds', () => {
    const w = world();
    const stood = { ...w.player.location };
    w.tap(w.figure);
    expect(w.live()).toHaveLength(1);
    const c = w.live()[0]!;
    expect(c.location.z - stood.z).toBeCloseTo(FLYER.SPAWN_AHEAD_BLOCKS, 6); // yaw 0 faces +z
    expect(c.riderList()).toEqual([w.player]);
    expect(w.player.ridingOn).toBe(c);
    expect(w.stat('particle minecraft:test_puff')).toBeGreaterThan(0);
    expect(w.stat('sound random.pop')).toBeGreaterThan(0);
    // The mount's name and hint are the driver HUD's (vehicle-driver.js, RIDE_HINT_TICKS): a one-shot here was overwritten within 4 ticks.
    expect(w.hud).toBe('');
    expect(w.events.get(c)).toEqual([]); // 100 %: no size event
  });

  it('a rider who leaves a cloud in the air floats down: slow falling for DISMOUNT_SLOW_FALL_TICKS and a HUD line; on the ground nothing', () => {
    const w = world({ groundY: 0 });
    w.tap(w.figure);
    w.run(10);
    const cloud = w.live()[0]!;
    w.flyTo(cloud, 40); // flew up
    w.h.controls(w.player, { sneak: true }); w.run(1); w.h.controls(w.player, { sneak: false }); // sneak: off
    expect(w.player.ridingOn).toBeUndefined();
    w.run(10);
    expect(w.effects).toEqual([{ id: 'slow_falling', ticks: FLYER.DISMOUNT_SLOW_FALL_TICKS, options: { amplifier: 0, showParticles: false } }]);
    expect(w.hud).toBe('Floating down');
    // Back on, down to the ground, off again: no effect (a solid block within DISMOUNT_DROP_BLOCKS under the feet).
    w.effects.length = 0; w.clearHud();
    w.h.seat(w.player, cloud); w.run(10);
    w.h.unseat(w.player);
    w.player.location = { ...w.player.location, y: 1 + FLYER.DISMOUNT_DROP_BLOCKS - 0.5 };
    w.run(10);
    expect(w.effects).toEqual([]);
    expect(w.hud).toBe('');
    // The fade's eject counts as leaving too.
    w.h.seat(w.player, cloud); w.run(10);
    w.h.api(cloud).getComponent('minecraft:rideable').ejectRiders(); w.run(10);
    expect(w.effects.map(e => e.id)).toEqual(['slow_falling']);
  });

  it('a tap on the cloud or its seat, or a hit, summons too; a stranger does not', () => {
    const w = world();
    w.tap(w.car); w.h.unseat(w.player); w.run(FLYER.TAP_COOLDOWN_TICKS + 1);
    w.hit(w.seat); w.h.unseat(w.player); w.run(FLYER.TAP_COOLDOWN_TICKS + 1);
    w.tap(w.h.spawn('craftmatic:t_prop', { x: 0, y: 0, z: 0 }));
    expect(w.live()).toHaveLength(2);
  });

  it('a second tap inside the cooldown, or a tap while already aboard a cloud, gives nothing', () => {
    const w = world();
    w.tap(w.figure); w.tap(w.figure);
    expect(w.live()).toHaveLength(1);
    w.run(FLYER.TAP_COOLDOWN_TICKS + 1);
    w.tap(w.figure); // still aboard
    expect(w.live()).toHaveLength(1);
  });

  it('a summoned cloud takes the placed size of the companion seat beside the tapped figure', () => {
    const w = world({ sizeFactor: 2 });
    w.tap(w.figure);
    expect(w.events.get(w.live()[0]!)).toEqual(['craftmatic:size_200']);
  });

  it('an empty cloud fades after EMPTY_DESPAWN_TICKS, a ridden one never; the fade puffs and sounds', () => {
    const w = world();
    w.tap(w.figure);
    const c = w.live()[0]!;
    w.run(FLYER.EMPTY_DESPAWN_TICKS + 20);
    expect(w.live()).toHaveLength(1); // ridden all along
    w.h.api(c).getComponent('minecraft:rideable').ejectRiders();
    w.run(FLYER.EMPTY_DESPAWN_TICKS - 20);
    expect(w.live()).toHaveLength(1);
    w.run(40);
    expect(w.live()).toHaveLength(0);
    expect(w.stat('sound random.fizz')).toBeGreaterThan(0);
  });

  it('at most CLOUD_CAP summoned clouds: the oldest fades when one more is summoned', () => {
    const w = world();
    const summoned: SimEntity[] = [];
    for (let i = 0; i < FLYER.CLOUD_CAP + 3; i++) {
      w.tap(w.figure);
      summoned.push(w.player.ridingOn!);
      w.h.unseat(w.player);
      w.run(FLYER.TAP_COOLDOWN_TICKS + 1);
    }
    expect(w.live()).toHaveLength(FLYER.CLOUD_CAP);
    expect(w.removed).toEqual(summoned.slice(0, 3));
  });

  it('serialises into a module that names only Script API globals', () => {
    const src = flyerScript({ mounts: [{ cloudType: 'x:c', summonTypes: ['x:f'], label: 'Cloud' }], sizeEvents: [], particle: 'p', spawnSound: 's', fadeSound: 'f', constants: FLYER });
    expect(src).toMatch(/^import \{ world, system \} from '@minecraft\/server';/);
    expect(() => new Function('world', 'system', src.replace(/^import.*\n/, ''))).not.toThrow();
  });
});

describe('the flyer motion', () => {
  it('banks a little, never dips its nose, and bobs on the body bone by FLYER_BOB', () => {
    expect(VEHICLE_BODY_MOTION.flyer.noseDownPerSpeed).toBe(0);
    expect(VEHICLE_BODY_MOTION.flyer.rollPerYawRate).toBeLessThan(0);
    const anim = vehicleClientAnimation('t_cloud', 'flyer', []);
    const bones = (anim.file as any).animations[anim.id].bones;
    expect(bones.body.position).toEqual([0, 'v.cm_bob', 0]);
    expect(anim.client.initialize).toContain('v.cm_bob = 0.0;');
    expect(anim.client.preAnimation.some(l => l.includes(`q.life_time * ${FLYER_BOB.DEGREES_PER_SECOND}`) && l.includes(`* ${FLYER_BOB.AMPLITUDE_UNITS}`))).toBe(true);
    // A native mount: no scripted attitude properties in the animation.
    expect(anim.client.preAnimation.some(l => l.includes('q.property'))).toBe(false);
    // A rotor keeps its nose dip and no bob.
    const rotor = vehicleClientAnimation('t_heli', 'rotor', []);
    expect((rotor.file as any).animations[rotor.id].bones.body.position).toBeUndefined();
  });
});

describe('the flyer seat sits on the drawn surface over its column, not at the mount\'s tallest point (sim seats-every-size, official 11390)', () => {
  const box = (min: [number, number, number], max: [number, number, number]) => ({ min, max });
  it('a cloud with a tall curl at one edge seats its rider on the middle, 1.97 up, not the curl\'s 3.46', () => {
    const cloud = [box([-1.5, 0, -1], [1.5, 1.97, 1]), box([1.2, 0, -0.5], [1.5, 3.46, 0.5])];
    expect(flyerSeatTop(cloud, 3.46)).toBeCloseTo(1.97, 6);
  });
  it('nothing drawn over the centre: the whole height (the old seat)', () => {
    expect(flyerSeatTop([box([1, 0, 1], [2, 2, 2])], 2)).toBe(2);
  });
});

describe('the companion seat drops from the mount box top to the drawn cloud over its own column (FIG-12, the user\'s phone 2026-12-27)', () => {
  const box = (min: [number, number, number], max: [number, number, number]) => ({ min, max });
  // The official 11390 companion car (origin over the model): the cloud drawn -5.00..-1.54, its flat middle ~1.4 up
  // from the underside, the curl at -z up to the box top; the seat on the box top, 0.19 off the origin in z.
  const car = [box([-0.9, -5, -0.1], [0.9, -3.6, 1.8]), box([0, -5, -1.6], [0.8, -1.54, -0.2])];
  it('a seat planned at the curl\'s height over the flat middle drops by the difference', () => {
    expect(companionSeatDrop(car, [0.02, -1.54, 0.19])).toBeCloseTo(2.06, 6);
  });
  it('the column is the seat\'s own, not the origin\'s: a seat over the curl does not drop', () => {
    expect(companionSeatDrop(car, [0.4, -1.54, -1.0])).toBe(0);
  });
  it('nothing drawn under the seat, or a seat already under the drawn top: no drop', () => {
    expect(companionSeatDrop(car, [5, -1.54, 5])).toBe(0);
    expect(companionSeatDrop(car, [0.02, -4, 0.19])).toBe(0);
  });
  it('flyerSeatTop reads a column off the origin when asked', () => {
    expect(flyerSeatTop(car, 9, [0.02, 0.19])).toBeCloseTo(-3.6, 6);
    expect(flyerSeatTop(car, 9)).toBeCloseTo(-1.54, 6);
  });
});
