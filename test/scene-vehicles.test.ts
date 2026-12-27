/**
 * Vehicle classification beyond the title words (engine/playable-components.ts:
 * craft words decided by parts, hover titles) and vehicles found standing in a
 * scene (engine/scene-vehicles.ts), on synthetic placements with known answers.
 */
import { describe, expect, it } from 'vitest';
import type { ParsedBrick } from '../web/src/engine/ldraw-parser.js';
import type { LdrawPartMesh, Vec3 } from '../web/src/engine/ldraw-part-geometry.js';
import { classifyVehicleKind, discoverPlayableComponents, isSceneryLabel, isWholeVehicleLabel, vehicleKindFromParts } from '../web/src/engine/playable-components.js';
import { findSceneVehicles, findWholeModelVehicles, SCENE_VEHICLES, vehicleApartFromScenery } from '../web/src/engine/scene-vehicles.js';

/** A part mesh that is just its box and its library description. */
const mesh = (description: string, min: Vec3, max: Vec3): LdrawPartMesh => ({
  partId: description, resolvedAs: description, triangles: [{ a: min, b: max, c: max } as never], studs: [], bounds: { min, max }, unresolvedRefs: [], description,
});

/** A scene builder: `add(part, description, box relative to the placement, at)`. */
function scene() {
  const bricks: ParsedBrick[] = [];
  const meshes = new Map<string, LdrawPartMesh | null>();
  const add = (part: string, description: string, min: Vec3, max: Vec3, at: Vec3): ParsedBrick => {
    if (!meshes.has(part)) meshes.set(part, mesh(description, min, max));
    const b: ParsedBrick = { part, color: 4, x: at[0], y: at[1], z: at[2] };
    bricks.push(b);
    return b;
  };
  return { bricks, meshes, add };
}

/** A town square: a baseplate, a building, a car on its wheels, a rowing boat with its oars, a barrow, a coaster car. */
function town() {
  const s = scene();
  // The ground: one 32 x 32 baseplate, its top at y = 0 (LDraw y is down).
  s.add('3811.dat', 'Baseplate 32 x 32', [-320, 0, -320], [320, 4, 320], [0, 0, 0]);
  // A building: 60 bricks stacked on the baseplate.
  for (let k = 0; k < 60; k++) s.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [-200 + (k % 3) * 80, -24 * Math.floor(k / 3), -200]);
  // A car 140 LDU long on four wheels (their bottoms on the baseplate), a chassis, a body and a steering wheel.
  const car: ParsedBrick[] = [];
  for (const [x, z] of [[110, -36], [230, -36], [110, 36], [230, 36]]) car.push(s.add('wheel.dat', 'Wheel 11mm D. x 6mm', [-8, -8, -4], [8, 8, 4], [x!, -8, z!]));
  car.push(s.add('plate.dat', 'Plate  4 x  8', [-70, -8, -40], [70, 0, 40], [170, -12, 0]));
  for (let k = 0; k < 8; k++) car.push(s.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [130 + (k % 2) * 80, -20 - 24 * Math.floor(k / 4), (k % 4 < 2 ? -20 : 20)]));
  car.push(s.add('3829.dat', 'Car Steering Wheel', [-10, -10, -4], [10, 0, 4], [150, -68, 0]));
  // A rowing boat lying on the ground: keel plates on the lowest layer, a hull on them, two oars beside it.
  const boat: ParsedBrick[] = [];
  for (let k = 0; k < 3; k++) boat.push(s.add('keel.dat', 'Plate  2 x  8', [-80, -8, -20], [80, 0, 20], [80, 0 - 0, 160 + k * 40]));
  for (let k = 0; k < 8; k++) boat.push(s.add('curve.dat', 'Slope Brick Curved  4 x  1', [-40, -24, -10], [40, 0, 10], [40 + (k % 2) * 80, -8, k < 4 ? 150 : 250]));
  for (const x of [60, 100]) boat.push(s.add('oar.dat', 'Minifig Tool Oar', [-4, -2, -40], [4, 2, 40], [x, -30, 290]));
  // A barrow: three wheels, 80 LDU long - too small to ride.
  for (const [x, z] of [[-60, 150], [-20, 130], [-20, 170]]) s.add('wheel.dat', 'Wheel 11mm D. x 6mm', [-8, -8, -4], [8, 8, 4], [x!, -8, z!]);
  for (let k = 0; k < 6; k++) s.add('3003.dat', 'Brick  2 x  2', [-20, -24, -20], [20, 0, 20], [-40, -16 - 24 * k, 150]);
  // A coaster car: four wheels under a ride chassis - the rail engine's, never a free car.
  for (const [x, z] of [[200, 200], [280, 200], [200, 250], [280, 250]]) s.add('wheel.dat', 'Wheel 11mm D. x 6mm', [-8, -8, -4], [8, 8, 4], [x!, -8, z!]);
  s.add('26021.dat', 'Train Base  4 x  5 Roller Coaster', [-60, -8, -40], [60, 0, 40], [240, -16, 225]);
  for (let k = 0; k < 8; k++) s.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [220 + (k % 2) * 40, -24 - 24 * Math.floor(k / 2), 225]);
  return { ...s, car, boat };
}

describe('vehicles standing in a scene (findSceneVehicles)', () => {
  const t = town();
  const found = findSceneVehicles(t.bricks, t.meshes);
  it('finds the car on its wheels with every one of its placements and nothing of the ground', () => {
    const car = found.components.find(c => c.kind === 'car');
    expect(car).toBeDefined();
    expect(new Set(car!.bricks)).toEqual(new Set(t.car));
    expect(car!.provenance).toMatch(/4 wheels with a steering wheel/);
  });
  it('finds the boat by its oars and takes its keel plates (they lie on the lowest layer) and the oars with it', () => {
    const boat = found.components.find(c => c.kind === 'boat');
    expect(boat).toBeDefined();
    expect(new Set(boat!.bricks)).toEqual(new Set(t.boat));
  });
  it('leaves the building, the barrow and the coaster car, and says why', () => {
    expect(found.components).toHaveLength(2);
    const reasons = found.candidates.filter(c => !c.kind).map(c => c.reason);
    expect(reasons.some(r => /too small to ride/.test(r))).toBe(true);
    expect(reasons.some(r => /rail engine/.test(r))).toBe(true);
  });
  it('keeps every tuned number in one exported table', () => {
    expect(SCENE_VEHICLES.MIN_LENGTH).toBe(120);
    expect(SCENE_VEHICLES.MAX_SHARE).toBeLessThan(0.5);
  });
});

describe('titles that name a craft or a hover craft', () => {
  const describe_ = (d: Record<string, string>) => (part: string): string => d[part] ?? '';
  const winged = [...Array(30)].map((_, i) => ({ part: `w${i}.dat`, color: 1, x: i, y: 0, z: 0 }));
  it('treats "Explorer" and "Bounty" as a vehicle whose kind the parts decide, and not "Bounty Hunter"', () => {
    expect(isWholeVehicleLabel('Galaxy Explorer (10497-1)')).toBe(true);
    expect(isWholeVehicleLabel("Destiny's Bounty (70618-1)")).toBe(true);
    expect(isWholeVehicleLabel('Bounty Hunter Pursuit')).toBe(false); // a bounty HUNTER is a figure, not a craft
    expect(classifyVehicleKind('Galaxy Explorer (10497-1)', 'auto')).toBeNull();
    expect(classifyVehicleKind('Galaxy Explorer (10497-1)', 'auto', 'plane')).toBe('plane');
  });
  it('reads wings as a plane, road wheels as a car, a hull as a boat', () => {
    const wingDescs = Object.fromEntries(winged.map(b => [b.part, 'Wedge Plate  4 x  2 Wing Left']));
    expect(vehicleKindFromParts(winged, describe_(wingDescs)).kind).toBe('plane');
    const wheels = winged.slice(0, 6);
    expect(vehicleKindFromParts(wheels, describe_(Object.fromEntries(wheels.map(b => [b.part, 'Tyre  6/ 50 x  8'])))).kind).toBe('car');
    const hull = winged.slice(0, 3);
    expect(vehicleKindFromParts(hull, describe_(Object.fromEntries(hull.map(b => [b.part, 'Boat Hull Unitary 41 x 12 x 6'])))).kind).toBe('boat');
    expect(vehicleKindFromParts(hull, () => 'Brick  2 x  4').kind).toBeNull();
  });
  it('makes a winged "Explorer" one whole plane, and leaves a partless one static with a warning', () => {
    const wingDescs = Object.fromEntries(winged.map(b => [b.part, 'Wing 3 x 4']));
    const found = discoverPlayableComponents(winged, 'Galaxy Explorer (10497-1)', 'auto', describe_(wingDescs));
    expect(found.components).toHaveLength(1);
    expect(found.components[0]).toMatchObject({ kind: 'plane' });
    expect(found.components[0]!.provenance).toMatch(/kind from its parts: .*wings/);
    const bare = discoverPlayableComponents(winged, 'Galaxy Explorer (10497-1)', 'auto', () => 'Brick  1 x  1');
    expect(bare.components).toHaveLength(0);
    expect(bare.warnings[0]).toMatch(/names a craft/);
  });
  it('keeps a sail barge a hull-shaped vehicle (it floats: vehicleMotionOf) and classifies a bare "Landspeeder"', () => {
    expect(classifyVehicleKind("Jabba's Sail Barge (75397-1)", 'auto')).toBe('boat');
    expect(classifyVehicleKind('X-34 Landspeeder', 'auto')).toBe('boat');
    expect(isWholeVehicleLabel('X-34 Landspeeder')).toBe(true);
  });
});

/** A model that is one car and nothing else: four wheels, a chassis plate, `storeys` layers of body bricks. */
function wholeCar(storeys: number) {
  const s = scene();
  for (const [x, z] of [[-60, -36], [60, -36], [-60, 36], [60, 36]]) s.add('wheel.dat', 'Wheel 11mm D. x 6mm', [-8, -8, -4], [8, 8, 4], [x!, -8, z!]);
  s.add('plate.dat', 'Plate  4 x  8', [-80, -8, -40], [80, 0, 40], [0, -12, 0]);
  for (let k = 0; k < 4 * storeys; k++) s.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [(k % 2) * 80 - 40, -20 - 24 * Math.floor(k / 4), (k % 4 < 2 ? -20 : 20)]);
  s.add('3829.dat', 'Car Steering Wheel', [-10, -10, -4], [10, 0, 4], [0, -24 * storeys - 20, 0]);
  return s;
}

describe('a whole model that is a car its title does not name (findWholeModelVehicles, VEH-20)', () => {
  it('finds the whole car the scene finder leaves (a vehicle is at most a quarter of a scene)', () => {
    const car = wholeCar(3);
    expect(findSceneVehicles(car.bricks, car.meshes).components).toHaveLength(0);
    const whole = findWholeModelVehicles(car.bricks, car.meshes);
    expect(whole.components).toHaveLength(1);
    expect(whole.components[0]).toMatchObject({ kind: 'car' });
    expect(whole.components[0]!.bricks).toHaveLength(car.bricks.length);
    expect(whole.components[0]!.provenance).toMatch(/whole model stands on its own wheels/);
  });
  it('refuses a model taller than it is long (a robot on wheels)', () => {
    const tower = wholeCar(12);
    expect(findWholeModelVehicles(tower.bricks, tower.meshes).components).toHaveLength(0);
  });
  it('reads scenery titles, motorbikes and the Batwing', () => {
    expect(isSceneryLabel('The Batcave (6860-1)')).toBe(true);
    expect(isSceneryLabel('Pagani Utopia (76915-1)')).toBe(false);
    expect(classifyVehicleKind('Skull Motorbike (2259-1)', 'auto')).toBe('car');
    expect(classifyVehicleKind('Batwing Battle Over Gotham City (6863-1)', 'auto')).toBe('plane');
  });
});

/**
 * VEH-20 census class 1 (2026-11-16): planes on landing gear rode as cars (31060, 7345), a helicopter on three
 * wheels (6866) and a bike or trike with no title word were static, a train with no track was static (4841), and a
 * plane inside a scene stayed static (6863's Batwing, 76269's Quinjet). The kind is read from the GEOMETRY: wings
 * reaching past the body on both sides fly, a flat rotor on top hovers, a bike frame on two wheels drives.
 */
/** A fuselage along x (4 bricks, 3 layers), at `at`; `wings`: a left and a right wing reaching 160 past its sides. */
function aircraft(s: ReturnType<typeof scene>, at: Vec3, opts: { wings?: boolean; gear?: number; rotor?: boolean; cockpit?: boolean } = {}): ParsedBrick[] {
  const [ox, oy, oz] = at;
  const out: ParsedBrick[] = [];
  for (let k = 0; k < 12; k++) out.push(s.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [ox - 80 + (k % 4) * 80, oy - 16 - 24 * Math.floor(k / 4), oz]));
  if (opts.wings) {
    out.push(s.add('wingL.dat', 'Wing  3 x  8 Left', [-60, -8, -160], [60, 0, 0], [ox + 40, oy - 40, oz - 20]));
    out.push(s.add('wingR.dat', 'Wing  3 x  8 Right', [-60, -8, 0], [60, 0, 160], [ox + 40, oy - 40, oz + 20]));
    // Its cockpit: a windscreen on the fuselage's nose (a plane is flown from somewhere).
    if (opts.cockpit ?? true) out.push(s.add('windscreen.dat', 'Windscreen  2 x  4 x  2', [-20, -16, -20], [20, 0, 20], [ox - 100, oy - 88, oz]));
  }
  const gear = opts.gear ?? 0;
  const wheelsAt: Array<[number, number]> = gear === 3 ? [[-100, 0], [140, -16], [140, 16]] : gear === 4 ? [[-100, -16], [-100, 16], [140, -16], [140, 16]] : [];
  for (const [x, z] of wheelsAt) out.push(s.add('wheel.dat', 'Wheel 11mm D. x 6mm', [-8, -8, -4], [8, 8, 4], [ox + x, oy - 8, oz + z]));
  // A main rotor lying flat on the cabin roof, wider than the cabin.
  if (opts.rotor) out.push(s.add('2479.dat', 'Propellor  4 Blade  5 Diameter', [-65, -4, -65], [65, 4, 65], [ox, oy - 92, oz]));
  return out;
}

/**
 * VEH-24 (the user's phone, 2026-12-27): 60446 "Modular Galactic Spaceship" is a ship AND a ground module standing
 * apart from it; titled a spaceship, the whole model became one plane and flying it dragged the module along.
 */
describe('a titled aircraft beside its own ground build (VEH-24)', () => {
  /** The ship in the air over the ground, and an 8-brick pod on the ground, partly under its right wing's footprint. */
  const shipAndPod = () => {
    const s = scene();
    const ship = aircraft(s, [0, -100, 0], { wings: true });
    const pod: ParsedBrick[] = [];
    for (let k = 0; k < 8; k++) pod.push(s.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [-40 + (k % 2) * 80, -24 * Math.floor(k / 4), 170 + ((k >> 1) % 2) * 40]));
    return { s, ship, pod };
  };
  it('flies the ship alone: the pod standing apart is left out as scenery, even where a wing overhangs it', () => {
    const { s, ship, pod } = shipAndPod();
    const apart = vehicleApartFromScenery(s.bricks, s.meshes, 'plane');
    expect(apart).not.toBeNull();
    expect(new Set(apart!.bricks)).toEqual(new Set(ship));
    expect(new Set(apart!.scenery)).toEqual(new Set(pod));
    expect(apart!.reason).toMatch(/8 placements standing apart from the vehicle/);
  });
  it('keeps a plane whole when nothing stands apart from it', () => {
    const s = scene();
    aircraft(s, [0, -100, 0], { wings: true });
    expect(vehicleApartFromScenery(s.bricks, s.meshes, 'plane')).toBeNull();
  });
});

describe('a vehicle whose KIND the geometry decides (VEH-20 census class 1)', () => {
  it('a plane on its landing gear flies: wings reaching past the body on both sides beat the wheels it stands on', () => {
    const s = scene();
    aircraft(s, [0, 0, 0], { wings: true, gear: 4 });
    const whole = findWholeModelVehicles(s.bricks, s.meshes);
    expect(whole.components).toHaveLength(1);
    expect(whole.components[0]).toMatchObject({ kind: 'plane', motion: 'plane' });
    expect(whole.components[0]!.bricks).toHaveLength(s.bricks.length);
    expect(whole.components[0]!.provenance).toMatch(/wings/);
  });
  it('a helicopter on three wheels hovers: a flat rotor on top, nothing over it', () => {
    const s = scene();
    aircraft(s, [0, 0, 0], { gear: 3, rotor: true });
    const whole = findWholeModelVehicles(s.bricks, s.meshes);
    expect(whole.components).toHaveLength(1);
    expect(whole.components[0]).toMatchObject({ kind: 'plane', motion: 'rotor' });
    expect(whole.components[0]!.provenance).toMatch(/rotor/);
  });
  it('a plane that is most of a scene (6863) is found in it; the building stays', () => {
    const s = scene();
    s.add('3811.dat', 'Baseplate 32 x 32', [-320, 0, -320], [320, 4, 320], [0, 0, 0]);
    for (let k = 0; k < 20; k++) s.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [-200 + (k % 2) * 80, -24 * Math.floor(k / 2), -280]);
    const plane = aircraft(s, [60, -200, 100], { wings: true });
    const found = findSceneVehicles(s.bricks, s.meshes);
    expect(plane.length / s.bricks.length).toBeGreaterThan(SCENE_VEHICLES.MAX_SHARE);
    expect(found.components).toHaveLength(1);
    expect(found.components[0]).toMatchObject({ kind: 'plane', motion: 'plane' });
    expect(new Set(found.components[0]!.bricks)).toEqual(new Set(plane));
  });
  it('a two-wheeled bike drives, whole or in a scene; a two-wheeled cart without a bike frame does not', () => {
    const bike = (s: ReturnType<typeof scene>, at: Vec3, frame: boolean): ParsedBrick[] => {
      const out = [s.add(frame ? 'bike.dat' : 'cart.dat', frame ? 'Bike  2 Wheel Motorcycle Frame  2 x  6 x  3' : 'Plate  2 x  6', [-60, -50, -10], [60, 0, 10], [at[0], at[1] - 20, at[2]])];
      for (const x of [-70, 70]) out.push(s.add('spoked.dat', 'Wheel  6 x 14 Spoked with Stub Axles', [-20, -20, -4], [20, 20, 4], [at[0] + x, at[1] - 20, at[2]]));
      for (let k = 0; k < 14; k++) out.push(s.add('3023.dat', 'Plate  1 x  2', [-10, -8, -20], [10, 0, 20], [at[0] - 50 + (k % 7) * 20 - 10 * Math.floor(k / 7), at[1] - 70 - 8 * Math.floor(k / 7), at[2]]));
      return out;
    };
    const one = scene();
    bike(one, [0, 0, 0], true);
    const whole = findWholeModelVehicles(one.bricks, one.meshes);
    expect(whole.components).toHaveLength(1);
    expect(whole.components[0]).toMatchObject({ kind: 'car' });
    expect(whole.components[0]!.provenance).toMatch(/bike/);
    const town2 = town();
    const ridden = bike(town2, [-250, 0, 250], true);
    const inScene = findSceneVehicles(town2.bricks, town2.meshes).components.find(c => c.bricks.includes(ridden[0]!));
    expect(inScene).toMatchObject({ kind: 'car' });
    const cart = scene();
    bike(cart, [0, 0, 0], false);
    expect(findWholeModelVehicles(cart.bricks, cart.meshes).components).toHaveLength(0);
  });
  it('a train with no track of its own drives on land as a car; one standing on its track is the rail engine\'s', () => {
    const train = (withTrack: boolean): ReturnType<typeof scene> => {
      const s = scene();
      // The base rides on a block over each axle (the wheels' tops at -24), the body on the base.
      s.add('92340.dat', 'Train Base  6 x 24', [-240, -8, -60], [240, 0, 60], [0, -48, 0]);
      for (const x of [-200, -120, 120, 200]) {
        s.add('3004.dat', 'Brick  1 x  2', [-10, -24, -60], [10, 0, 60], [x, -24, 0]);
        for (const z of [-50, 50]) s.add('57878.dat', 'Train Wheel with Closed Centre for Wheel Bogie', [-12, -12, -4], [12, 12, 4], [x, -12, z]);
      }
      for (let k = 0; k < 12; k++) s.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [-200 + (k % 6) * 80, -56, (k < 6 ? -20 : 20)]);
      if (withTrack) for (const x of [-160, 0, 160]) s.add('track.dat', 'Train Track  9V Straight', [-80, 0, -64], [80, 8, 64], [x, 0, 0]);
      return s;
    };
    const free = train(false);
    const found = findWholeModelVehicles(free.bricks, free.meshes);
    expect(found.components).toHaveLength(1);
    expect(found.components[0]).toMatchObject({ kind: 'car' });
    expect(found.components[0]!.provenance).toMatch(/no track/);
    const railed = train(true);
    expect(findWholeModelVehicles(railed.bricks, railed.meshes).components).toHaveLength(0);
  });
  it('false finds: a tower with wings at its sides, a car with a spoiler, a ceiling fan under a roof', () => {
    // A tower (taller than long) with a wing at each side: not a plane.
    const tower = scene();
    for (let k = 0; k < 40; k++) tower.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [(k % 2) * 80 - 40, -24 * Math.floor(k / 2), 0]);
    tower.add('wingL.dat', 'Wing  3 x  8 Left', [-60, -8, -160], [60, 0, 0], [0, -200, -20]);
    tower.add('wingR.dat', 'Wing  3 x  8 Right', [-60, -8, 0], [60, 0, 160], [0, -200, 20]);
    tower.add('windscreen.dat', 'Windscreen  2 x  4 x  2', [-20, -16, -20], [20, 0, 20], [0, -480, 0]);
    expect(findWholeModelVehicles(tower.bricks, tower.meshes).components).toHaveLength(0);
    // A creature spreading wing parts as fins, with no windscreen, seat, wheel or propeller to fly it from (76269's
    // Leviathan): not a plane.
    const beast = scene();
    aircraft(beast, [0, 0, 0], { wings: true, cockpit: false });
    for (let k = 0; k < 6; k++) beast.add('3023.dat', 'Plate  1 x  2', [-10, -8, -20], [10, 0, 20], [-100 + k * 20, -96, 0]);
    expect(findWholeModelVehicles(beast.bricks, beast.meshes).components).toHaveLength(0);
    // A car with a spoiler wing centred on its roof stays a car.
    const car = wholeCar(3);
    car.add('spoiler.dat', 'Wing  2 x  4 Right', [-20, -8, -40], [20, 0, 40], [60, -100, 0]);
    expect(findWholeModelVehicles(car.bricks, car.meshes).components[0]).toMatchObject({ kind: 'car' });
    // A flat propeller under a roof (a fan in a room on wheels, the roof 66 over it) is no main rotor: the car stays a car.
    const room = wholeCar(3);
    room.add('2479.dat', 'Propellor  4 Blade  5 Diameter', [-65, -4, -65], [65, 4, 65], [0, -22, 0]);
    expect(findWholeModelVehicles(room.bricks, room.meshes).components[0]).toMatchObject({ kind: 'car' });
  });
});

describe('wing parts that do not mirror each other are leaves or roofs, not wings (VEH-20 census: 21318, 10354, 71043)', () => {
  it('a low house with a seat inside and wing parts sticking out unevenly at both sides is not a plane', () => {
    const s = scene();
    // A long, low house (not taller than long): 3 courses of 8 bricks along x, 3 rows across z.
    for (let k = 0; k < 72; k++) s.add('3001.dat', 'Brick  2 x  4', [-40, -24, -20], [40, 0, 20], [-280 + (k % 8) * 80, -24 * Math.floor(k / 24), -40 + 40 * (Math.floor(k / 8) % 3)]);
    s.add('chair.dat', 'Minifig Chair', [-10, -20, -10], [10, 0, 10], [0, -72, 0]);
    // Leaf-like wing parts reaching 160 past each side, at places along the house that do not mirror each other.
    for (const x of [-260, -40, 180]) s.add('wingL.dat', 'Wing  3 x  8 Left', [-60, -8, -160], [60, 0, 0], [x, -30, -60]);
    for (const x of [-150, 90]) s.add('wingR.dat', 'Wing  3 x  8 Right', [-60, -8, 0], [60, 0, 160], [x, -54, 60]);
    expect(findWholeModelVehicles(s.bricks, s.meshes).components).toHaveLength(0);
  });
});
