/**
 * The headless simulator (web/src/sim, docs/sim-engine.md): its engine pieces
 * against the device facts they encode, a whole add-on built in memory and
 * run through the script host, and - where this machine has them - the
 * 2026-09-29 regression packs.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createZip } from '../web/src/engine/zip-utils.js';
import { compileCondition } from '../web/src/sim/world/molang.js';
import { isIntegerLiteral, parseJsonWithLiterals } from '../web/src/sim/pack/json.js';
import { EntityDefinitions } from '../web/src/sim/entity/definitions.js';
import { SimEntity } from '../web/src/sim/entity/entity.js';
import { BlockTypes } from '../web/src/sim/world/block-types.js';
import { rewriteModule } from '../web/src/sim/script-host/module-loader.js';
import { Simulation } from '../web/src/sim/core/simulation.js';
import { readAddon } from '../web/src/sim/pack/pack.js';
import { aimPoint, lookAt, tap } from '../web/src/sim/input/touch.js';
import { findEntity, runScenario, unloadedMatches } from '../web/src/sim/scenario/runner.js';
import { allQuirks, quirk, quirkValue } from '../web/src/sim/quirks/registry.js';
import { simHost, solidBelow } from './_sim-host.js';
import { PLAYER_HEIGHT as SIM_PLAYER_HEIGHT, PLAYER_WIDTH as SIM_PLAYER_WIDTH, STEP_HEIGHT as SIM_STEP_HEIGHT, tickPlayer, NO_INPUT } from '../web/src/sim/physics/body.js';
import { PLAYER_WIDTH_BLOCKS } from '../web/src/engine/addon-scale.js';
import { PLAYER_HEIGHT_BLOCKS } from '../web/src/engine/lego-scale.js';
import { STEP16 } from '../web/src/engine/bedrock-collider-scale.js';
import { FLAT_GROUND_Y } from '../web/src/sim/world/voxel-world.js';
import { pickBoxes, raycastEntities } from '../web/src/sim/input/ray.js';
import { REGRESSIONS, regressionVerdict } from '../web/src/sim/adapters/craftmatic/regressions.js';
import { craftmaticHandlers, figureMode, outOfReachByModel } from '../web/src/sim/adapters/craftmatic/child-play.js';
import { PLACED_KEY } from '../web/src/sim/adapters/craftmatic/wand.js';
import type { DrawnBox } from '../web/src/sim/adapters/craftmatic/drawn.js';
import { DEVICE_SHIFT_TOLERANCE, FLOOR_LEVEL_TOLERANCE, deviceShift, driverLookFrom, floorLevelInRecordedCell, holeFloor, judgeSide, MODEL_FOOTHOLD, onRunout } from '../web/src/sim/adapters/craftmatic/play.js';
import { relayRounding } from '../web/src/engine/bedrock-collider-scale.js';
import { findApproach, IN_FRONT_RINGS } from '../web/src/sim/scenario/approach.js';
import { NO_MARGIN, modelCorner, readCraftmaticPack, vehicleCameraEntry, type PlacementFacts } from '../web/src/sim/adapters/craftmatic/pack-facts.js';
import { swapTreeRuntimes } from '../web/src/sim/adapters/craftmatic/runtime-swap.js';
import { extractJsonAfter } from '../web/src/sim/pack/script-config.js';
import { ESCAPE_OPTIONS } from '../web/src/engine/collider-form.js';
import { firstPersonSnapshot } from '../web/src/sim/adapters/craftmatic/snapshot.js';
import type { AddonAppearance } from '../web/src/sim/adapters/craftmatic/appearance.js';

const enc = new TextEncoder();
const entityJson = (identifier: string, components: Record<string, unknown>, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ format_version: '1.26.30', 'minecraft:entity': { description: { identifier, ...(extra['description'] as object ?? {}) }, components, ...(extra['groups'] ? { component_groups: extra['groups'] } : {}), ...(extra['events'] ? { events: extra['events'] } : {}) } });

/** A tiny add-on: a manifest, two scripts that both write the action bar, a seat entity, a wall block with no selection box. */
async function miniAddon(scripts: Record<string, string>, entities: Record<string, string> = {}, blocks: Record<string, unknown> = {}): Promise<Uint8Array> {
  const manifest = { format_version: 2, header: { name: 'mini', uuid: '00000000-0000-0000-0000-000000000001', version: [1, 0, 0] }, modules: [{ type: 'data', uuid: '00000000-0000-0000-0000-000000000002', version: [1, 0, 0] }, { type: 'script', language: 'javascript', entry: 'scripts/main.js', uuid: '00000000-0000-0000-0000-000000000003', version: [1, 0, 0] }], dependencies: [{ module_name: '@minecraft/server', version: '2.9.0' }] };
  const files = [{ name: 'mini_BP/manifest.json', data: enc.encode(JSON.stringify(manifest)) }];
  for (const [p, t] of Object.entries(scripts)) files.push({ name: `mini_BP/scripts/${p}`, data: enc.encode(t) });
  for (const [p, t] of Object.entries(entities)) files.push({ name: `mini_BP/entities/${p}`, data: enc.encode(t) });
  for (const [p, t] of Object.entries(blocks)) files.push({ name: `mini_BP/blocks/${p}`, data: enc.encode(JSON.stringify(t)) });
  return createZip(files);
}

describe('the physics is the walk preview\'s, and the Minecraft facts agree with the exporter\'s', () => {
  it('the player box and the step are the exporter\'s numbers', () => {
    expect(SIM_PLAYER_WIDTH).toBe(PLAYER_WIDTH_BLOCKS);
    expect(SIM_PLAYER_HEIGHT).toBe(PLAYER_HEIGHT_BLOCKS);
    expect(SIM_STEP_HEIGHT).toBe(STEP16 / 16);
  });
  it('a player in the air falls to a floor and stands on it', () => {
    const floor = { solidsNear: () => [{ x0: -5, y0: -1, z0: -5, x1: 5, y1: 0, z1: 5 }] };
    let s = { x: 0, y: 3, z: 0, vx: 0, vy: 0, vz: 0, onGround: false, sneaking: false, tick: 0 };
    for (let i = 0; i < 40; i++) s = tickPlayer(floor, s, NO_INPUT).state;
    expect(s.y).toBeCloseTo(0, 6);
    expect(s.onGround).toBe(true);
  });
  it('slow falling falls about four times slower over the same drop', () => {
    const none = { solidsNear: () => [] };
    const fall = (slowFalling: boolean): number => { let s = { x: 0, y: 100, z: 0, vx: 0, vy: 0, vz: 0, onGround: false, sneaking: false, tick: 0 }; for (let i = 0; i < 40; i++) s = tickPlayer(none, s, { ...NO_INPUT, slowFalling }).state; return 100 - s.y; };
    expect(fall(false) / fall(true)).toBeGreaterThan(4);
  });
});

describe('world', () => {
  it('Molang permutation conditions', () => {
    const c = compileCondition("q.block_state('craftmatic:lo') == 3 && q.block_state('craftmatic:hi') == 16");
    expect(c({ 'craftmatic:lo': 3, 'craftmatic:hi': 16 })).toBe(true);
    expect(c({ 'craftmatic:lo': 2, 'craftmatic:hi': 16 })).toBe(false);
    expect(() => compileCondition('math.sin(1)')).toThrow();
  });
  it('a collision box may be an array (a floor + wall form); selection_box false passes rays', () => {
    const types = new BlockTypes();
    types.addDefinition('f.json', { 'minecraft:block': { description: { identifier: 'test:f', states: { 'test:lo': { values: { min: 0, max: 15 } } } }, components: { 'minecraft:collision_box': [{ origin: [-8, 0, -8], size: [16, 4, 16] }, { origin: [0, 4, -8], size: [8, 12, 16] }], 'minecraft:selection_box': false } } });
    const shape = types.shape('test:f', {});
    expect(shape.collision).toHaveLength(2);
    // Declared at origin x 0, size 8: the device stands it on the LOW-x half (x is mirrored,
    // quirk block-collision-x-mirrored, Pixel GameTest 2026-09-30).
    expect(shape.collision[1]).toEqual({ x0: 0, y0: 0.25, z0: 0, x1: 0.5, y1: 1, z1: 1 });
    expect(shape.selection).toHaveLength(0);
  });
});

describe('entities load as the game loads them', () => {
  it('refuses a digit identifier and a dropped component, and drops a float property written as an integer', () => {
    const d = new EntityDefinitions();
    expect(d.load('a.json', entityJson('x:10303_cart', {}))).toBeUndefined();
    expect(d.load('b.json', entityJson('x:ball', { 'minecraft:pushable': {} }))).toBeUndefined();
    const refused = d.load('c.json', JSON.stringify({ 'minecraft:entity': { description: { identifier: 'x:door', properties: { 'x:angle': { type: 'float', range: [0.0, 90.0], default: 0 } } }, components: {} } }));
    expect(refused?.propertiesRefused).toBe(true);
    const ok = d.load('d.json', '{"minecraft:entity":{"description":{"identifier":"x:door2","properties":{"x:angle":{"type":"float","range":[0.0,90.0],"default":0.0}}},"components":{}}}');
    expect(ok?.propertiesRefused).toBe(false);
    expect(d.contentLog.join('\n')).toMatch(/may not begin with a digit[\s\S]*pushable[\s\S]*does not match the specified type 'float'/);
    expect(isIntegerLiteral(parseJsonWithLiterals('{"a":0}').numberLiterals.get('/a'))).toBe(true);
    expect(isIntegerLiteral(parseJsonWithLiterals('{"a":0.0}').numberLiterals.get('/a'))).toBe(false);
  });
  it('removing a component group removes its components even where the base declares them', () => {
    const d = new EntityDefinitions();
    const def = d.load('e.json', entityJson('x:car', { 'minecraft:rideable': { seat_count: 1 } }, { groups: { g: { 'minecraft:rideable': { seat_count: 2 } } }, events: { add: { add: { component_groups: ['g'] } }, drop: { remove: { component_groups: ['g'] } } } }))!;
    const e = new SimEntity('x:car', 'minecraft:overworld', { x: 0, y: 0, z: 0 }, 0, def);
    e.triggerEvent('add');
    expect(e.rideable()?.seatCount).toBe(2);
    e.triggerEvent('drop');
    expect(e.rideable()).toBeUndefined();
    expect(quirk('group-removal-strips-base').simulated).toBe('modelled');
  });
  it('a rideable given a size event is not picked until it has really moved; a teleport to its own spot does not count (quirk size-event-pick-needs-move, round 30zd)', () => {
    const d = new EntityDefinitions();
    const ride = { 'minecraft:rideable': { seat_count: 1, family_types: ['player'] }, 'minecraft:custom_hit_test': { hitboxes: [{ width: 4, height: 2, pivot: [0, 1, 0] }] } };
    const def = d.load('c.json', entityJson('x:car', ride, { groups: { 'craftmatic:size_50': { 'minecraft:scale': { value: 0.5 } } }, events: { 'craftmatic:size_50': { add: { component_groups: ['craftmatic:size_50'] } } } }))!;
    const car = new SimEntity('x:car', 'minecraft:overworld', { x: 0, y: 0, z: 0 }, 0, def);
    const picked = (): boolean => raycastEntities([car], { x: -3, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 6).length === 1;
    expect(picked()).toBe(true);
    car.triggerEvent('craftmatic:size_50');
    expect(picked()).toBe(false);
    car.location = { x: 0, y: 0, z: 0 };
    expect(picked()).toBe(false);
    car.location = { x: 0, y: 0.01, z: 0 };
    expect(picked()).toBe(true);
    car.location = { x: 0, y: 0, z: 0 };
    expect(picked()).toBe(true);
    expect(quirk('size-event-pick-needs-move').simulated).toBe('partial');
  });
  it('addRider refuses in the spawn tick, then seats; the seat\'s +Z is the nose and the eye is 1.12 over it', () => {
    const d = new EntityDefinitions();
    const def = d.load('s.json', entityJson('x:seat', { 'minecraft:rideable': { seat_count: 1, family_types: ['player'], seats: { position: [0, 0.5, 1] } } }))!;
    const seat = new SimEntity('x:seat', 'minecraft:overworld', { x: 0, y: 0, z: 0 }, 10, def);
    seat.rotation.y = 90;
    const p = new SimEntity('minecraft:player', 'minecraft:overworld', { x: 3, y: 0, z: 0 }, 0, undefined, true);
    expect(seat.addRider(p, 10)).toEqual({ ok: false, why: 'spawn-tick' });
    expect(seat.addRider(p, 11)).toEqual({ ok: true });
    // Yaw 90 faces -X: the nose offset (z 1) lands at x -1; the eye 1.12 over the seat is the feet 1.12 - 1.62 lower.
    expect(p.location.x).toBeCloseTo(-1, 9);
    expect(p.location.y).toBeCloseTo(0.5 + quirkValue('rider-eye-above-seat', 'eyeAboveSeatBlocks') - 1.62, 9);
  });
  it('a seat on a scaled entity is scaled with it and the eye offset is not (quirk seat-scales-with-entity, Saga 30k: 76286 at 200 %)', () => {
    const d = new EntityDefinitions();
    // 76286's shipped 200 % group (packs-78e06246): the seat written pre-scaled under scale 2.
    const def = d.load('m.json', entityJson('x:milano', { 'minecraft:rideable': { seat_count: 1, family_types: ['player'], seats: { position: [0, 4.58, 3.6] } } },
      { groups: { 'craftmatic:size_200': { 'minecraft:scale': { value: 2 }, 'minecraft:rideable': { seat_count: 1, family_types: ['player'], seats: { position: [0, 10.28, 7.2] } } } }, events: { 'craftmatic:size_200': { add: { component_groups: ['craftmatic:size_200'] } } } }))!;
    const ship = new SimEntity('x:milano', 'minecraft:overworld', { x: 0, y: 0, z: 0 }, 10, def);
    const p = new SimEntity('minecraft:player', 'minecraft:overworld', { x: 3, y: 0, z: 0 }, 0, undefined, true);
    expect(ship.addRider(p, 11)).toEqual({ ok: true });
    // 100 %: the eye at (0, 5.7, 3.6), as the Saga read it (`r27-strip.jpg`).
    expect(p.headLocation().y).toBeCloseTo(5.7, 9);
    expect(p.location.z).toBeCloseTo(3.6, 9);
    ship.triggerEvent('craftmatic:size_200');
    ship.placeRiders();
    // 200 %: the device read the eye at (0, 21.68, 14.4) = 2 x the declared seat + 1.12 (`r28-strip.jpg`).
    expect(ship.seatWorld(0)).toEqual({ x: 0, y: 20.56, z: 14.4 });
    expect(p.headLocation().y).toBeCloseTo(21.68, 9);
    expect(p.location.z).toBeCloseTo(14.4, 9);
    expect(quirk('seat-scales-with-entity').simulated).toBe('modelled');
  });

  it('realises a size group\'s collision box times its scale: the old pre-scaled 7 x 5 at 200 % is the Saga\'s 14 x 10 (quirk collision-box-scales-with-entity, round 30l)', () => {
    const defs = new EntityDefinitions();
    const load = (box200: { width: number; height: number }) => defs.load('entities/m.json', JSON.stringify({ format_version: '1.26.30', 'minecraft:entity': { description: { identifier: 'x:milano' },
      components: { 'minecraft:collision_box': { width: 3.5, height: 2.5 } },
      component_groups: { 'craftmatic:size_200': { 'minecraft:scale': { value: 2 }, 'minecraft:collision_box': box200 } }, events: { 'craftmatic:size_200': { add: { component_groups: ['craftmatic:size_200'] } } } } }))!;
    const ship = (box200: { width: number; height: number }): SimEntity => {
      const e = new SimEntity('x:milano', 'minecraft:overworld', { x: 0, y: 0, z: 0 }, 0, load(box200));
      expect(e.collisionSize()).toEqual({ width: 3.5, height: 2.5 });
      e.triggerEvent('craftmatic:size_200');
      return e;
    };
    // The packs before the fix: declared 7 x 5 (already doubled), realised 14 x 10 - the volume tests' box (`r21-hitbox-*.jpg`).
    expect(ship({ width: 7, height: 5 }).collisionSize()).toEqual({ width: 14, height: 10 });
    // Declared unscaled: the box is the 100 % box scaled once, and the pick / getAABB box follows it.
    const fixed = ship({ width: 3.5, height: 2.5 });
    expect(fixed.collisionSize()).toEqual({ width: 7, height: 5 });
    expect(fixed.aabb()).toEqual({ x0: -3.5, y0: 0, z0: -3.5, x1: 3.5, y1: 5, z1: 3.5 });
    expect(quirk('collision-box-scales-with-entity').simulated).toBe('modelled');
  });
});

describe('first-person entity snapshots use the device draw cull', () => {
  const appearance: AddonAppearance = {
    byType: new Map([['x:box', {
      typeId: 'x:box', cubeCount: 1,
      bones: [{ name: 'body', pivot: [0, 0, 0] }],
      groups: [{ colorHex: 0xff0000, alpha: 1, ldrawColor: 4, cubes: [{ bone: 'body', origin: [-32, -32, -32], size: [64, 64, 64] }] }],
    }]]),
    cubeCount: 1, materialMode: 'classic', notes: [],
  };
  const picture = async (box: { width: number; height: number }, at: { x: number; y: number; z: number }) => {
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'box.json': entityJson('x:box', { 'minecraft:collision_box': box, 'minecraft:physics': { has_gravity: false, has_collision: false } }) }), 'snapshot'));
    const player = sim.addPlayer('Camera', { x: 0, y: 0, z: 0 });
    sim.engine.spawnEntity('x:box', 'overworld', at);
    lookAt(player, { x: at.x, y: at.y, z: at.z });
    const withActor = firstPersonSnapshot(sim.engine, appearance, player, { width: 32, height: 32 });
    const empty = firstPersonSnapshot(sim.engine, { ...appearance, byType: new Map() }, player, { width: 32, height: 32 });
    return { drawn: withActor.some((v, i) => v !== empty[i]), eye: player.headLocation() };
  };

  it('draws a small-box actor through 64 blocks from the camera to its root, then culls it', async () => {
    const y = SIM_PLAYER_HEIGHT * 0.9;
    expect((await picture({ width: 0.1, height: 0.1 }, { x: 0, y, z: 63 })).drawn).toBe(true);
    expect((await picture({ width: 0.1, height: 0.1 }, { x: 0, y, z: 65 })).drawn).toBe(false);
  });

  it('culls on the HORIZONTAL camera-to-root distance: a root high over the camera still draws (Pixel 25f)', async () => {
    // Round 2026-11-25f: five landmark chunks 80-90 blocks from the eye in 3-D but 67-73 horizontally were drawn,
    // each with its sibling one cell row down (quirk `actor-draw-ceiling`).
    const first = await picture({ width: 0.1, height: 0.1 }, { x: 0, y: 0, z: 1 });
    expect((await picture({ width: 0.1, height: 0.1 }, { x: 0, y: first.eye.y + 65, z: 1 })).drawn).toBe(true);
    expect((await picture({ width: 0.1, height: 0.1 }, { x: 0, y: first.eye.y + 65, z: 65 })).drawn).toBe(false);
  });

  it('caps a large collision box at the measured 70-block actor ceiling', async () => {
    const y = SIM_PLAYER_HEIGHT * 0.9;
    expect((await picture({ width: 3.5, height: 2.5 }, { x: 0, y, z: 69 })).drawn).toBe(true);
    expect((await picture({ width: 3.5, height: 2.5 }, { x: 0, y, z: 71 })).drawn).toBe(false);
  });

  it('renders the actual actor scale while keeping its placement and camera-to-root culling fixed', async () => {
    const render = async (scale: number, geometryScale: number) => {
      const sim = new Simulation();
      sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'box.json': entityJson('x:box', {
        'minecraft:collision_box': { width: 3.5, height: 2.5 }, 'minecraft:scale': { value: scale },
        'minecraft:physics': { has_gravity: false, has_collision: false },
      }) }), 'scaled-snapshot'));
      const player = sim.addPlayer('Camera', { x: 0, y: 0, z: 0 });
      const at = { x: 1, y: 3, z: 12 };
      const entity = sim.engine.spawnEntity('x:box', 'overworld', at);
      entity.rotation.y = 90;
      lookAt(player, at);
      const base = appearance.byType.get('x:box')!;
      const imageAppearance: AddonAppearance = { ...appearance, byType: new Map([['x:box', {
        ...base,
        bones: [{ name: 'body', pivot: [8 * geometryScale, 0, 0], rotation: [12, 7, 18] }],
        groups: base.groups.map(group => ({ ...group, cubes: group.cubes.map(cube => ({
          ...cube,
          origin: cube.origin.map(v => v * geometryScale) as [number, number, number],
          size: cube.size.map(v => v * geometryScale) as [number, number, number],
          rotation: [5, -11, 8] as [number, number, number], pivot: [0, 8 * geometryScale, 0] as [number, number, number],
        })) })),
      }]]) };
      return firstPersonSnapshot(sim.engine, imageAppearance, player, { width: 64, height: 64 });
    };
    const scaledActor = await render(2, 1);
    expect(scaledActor).toEqual(await render(1, 2));
    expect(scaledActor).not.toEqual(await render(1, 1));
  });
});

describe('the script host', () => {
  it('rewrites imports and exports for the shared context', () => {
    const r = rewriteModule("import { world, system as s } from '@minecraft/server';\nimport './other.js';\nexport function f() {}\nconst x = 1;\nexport { x as y };");
    expect(r.body).toContain('const { world, system: s } = __import("@minecraft/server");');
    expect(r.body).toContain('__import("./other.js");');
    expect(r.body).toContain('__exports["f"] = f;');
    expect(r.body).toContain('__exports["y"] = x;');
  });

  it('loads every script together, names the script behind each line, records unmodelled API, and catches an action bar taken over', async () => {
    const bytes = await miniAddon({
      'main.js': "import './a.js';\nimport './b.js';\n",
      'a.js': "import { world, system } from '@minecraft/server';\nsystem.runTimeout(() => { for (const p of world.getAllPlayers()) p.onScreenDisplay.setActionBar('Hint from A'); }, 5);\n",
      'b.js': "import { world, system } from '@minecraft/server';\nsystem.runTimeout(() => { for (const p of world.getAllPlayers()) { p.onScreenDisplay.setActionBar('HUD from B'); try { p.applyDamage(1); } catch {} if (p.someMemberBedrockLacks !== undefined) throw new Error('should be undefined'); } }, 7);\n",
    });
    const addon = await readAddon(bytes, 'mini');
    const r = await runScenario({ name: 'stolen', steps: [{ kind: 'wait', ticks: 20 }] }, [addon], { keepTimeline: true });
    const bars = r.timeline!.filter(e => e.kind === 'actionbar');
    expect(bars.map(b => b.source)).toEqual(['scripts/a.js', 'scripts/b.js']);
    expect(r.violations.map(v => v.invariant)).toContain('actionbar-not-stolen');
    expect(r.unmodelled.map(u => u.member)).toEqual(['Player.applyDamage']);
    expect(r.status).toBe('fail');
    expect(r.violations.some(v => v.invariant === 'no-script-error')).toBe(false);
  });

  it('a tap passes a block with no selection box and hits the seat behind it; a stone wall hides it', async () => {
    const seat = entityJson('x:seat', { 'minecraft:collision_box': { width: 1, height: 0.6 }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const glassless = { 'minecraft:block': { description: { identifier: 'x:collider' }, components: { 'minecraft:collision_box': true, 'minecraft:selection_box': false } } };
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'seat.json': seat }, { 'c.json': glassless }), 'mini'));
    const p = sim.addPlayer('Child', { x: 0.5, y: FLAT_GROUND_Y, z: 0.5 });
    const target = sim.engine.spawnEntity('x:seat', 'overworld', { x: 3.5, y: FLAT_GROUND_Y + 1, z: 0.5 });
    const w = sim.engine.dimension('overworld');
    await sim.run(2);
    w.setPermutation(2, FLAT_GROUND_Y + 1, 0, sim.host.resolvePermutation('x:collider'));
    expect(tap(sim.engine, p, target).entity).toBe(target);
    w.setPermutation(2, FLAT_GROUND_Y + 1, 0, sim.host.resolvePermutation('minecraft:stone'));
    const r = tap(sim.engine, p, target);
    expect(r.entity).toBeUndefined();
    expect(r.blockedBy).toMatch(/minecraft:stone/);
  });

  it('finds a spot for a part bigger than the reach and taps it where it is near (400 % doors and 60380 Turnable 1, child play 2026-10-08)', async () => {
    // A tall door (a 400 % door is 10 blocks): three 1.4-wide, 14-tall tap boxes on the floor. Every box's centre stands 7 blocks over
    // the floor, out of reach from anywhere a child stands; the device picks any point of a box within reach.
    const door = entityJson('x:door', { 'minecraft:custom_hit_test': { hitboxes: [-1.4, 0, 1.4].map(dz => ({ width: 1.39, height: 14, pivot: [0, 7, dz] })) }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    // A 400 % turntable: one 3.7-wide, 0.8-tall box with its top 1.6 over the floor, centre 1.85 from its edge.
    const table = entityJson('x:table', { 'minecraft:custom_hit_test': { hitboxes: [{ width: 3.72, height: 0.8, pivot: [0, 1.2, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'door.json': door, 'table.json': table }), 'mini'));
    const p = sim.addPlayer('Child', { x: 0.5, y: FLAT_GROUND_Y, z: 0.5 });
    const target = sim.engine.spawnEntity('x:door', 'overworld', { x: 12.5, y: FLAT_GROUND_Y, z: 0.5 });
    await sim.run(2);
    const spot = findApproach(sim.engine, p, target);
    expect(spot).toBeDefined();
    // It aims at the door where it is near (the eye's height), not at a middle 5 blocks up.
    p.location = { ...spot!.feet };
    expect(Math.abs(aimPoint(p, target).y - p.headLocation().y)).toBeLessThan(0.5);
    expect(tap(sim.engine, p, target).entity).toBe(target);
    // A child standing in front of a part it CAN tap at the middle still aims there (every tap before keeps its aim).
    const plate = sim.engine.spawnEntity('x:table', 'overworld', { x: 30.5, y: FLAT_GROUND_Y, z: 0.5 });
    await sim.run(2);
    const near = findApproach(sim.engine, p, plate);
    expect(near).toBeDefined();
    p.location = { ...near!.feet };
    expect(tap(sim.engine, p, plate).entity).toBe(plate);
  });

  it('finds a standing spot for a part lying on the floor the child stands on (31141 Turnable 1, 2026-09-30 triage)', async () => {
    // A flat part at foot level: its pick box is 0.2 tall on the ground. The approach used to try floors only a
    // little under eye level with the pick point - all of them under the ground here - and found no spot at all.
    const plate = entityJson('x:plate', { 'minecraft:custom_hit_test': { hitboxes: [{ width: 0.9, height: 0.2, pivot: [0, 0.1, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'plate.json': plate }), 'mini'));
    const p = sim.addPlayer('Child', { x: 0.5, y: FLAT_GROUND_Y, z: 0.5 });
    const target = sim.engine.spawnEntity('x:plate', 'overworld', { x: 12.5, y: FLAT_GROUND_Y, z: 0.5 });
    await sim.run(2);
    const spot = findApproach(sim.engine, p, target);
    expect(spot).toBeDefined();
    expect(spot!.feet.y).toBeCloseTo(FLAT_GROUND_Y, 6);
    // From there the tap picks it.
    p.location = { ...spot!.feet };
    expect(tap(sim.engine, p, target).entity).toBe(target);
    // A child told to step out of a doorway never picks a spot the doorway holds (`notWhere`): every spot
    // within 2 blocks of the part refused, the next is farther out.
    const out = findApproach(sim.engine, p, target, undefined, [], { notWhere: f => Math.hypot(f.x - 12.5, f.z - 0.5) < 2 });
    expect(out).toBeDefined();
    expect(Math.hypot(out!.feet.x - 12.5, out!.feet.z - 0.5)).toBeGreaterThanOrEqual(2);
    expect(findApproach(sim.engine, p, target, undefined, [], { notWhere: () => true })).toBeUndefined();
  });

  it('steps in front of a refused part from inside the first ring, and only then (IN_FRONT_RINGS, 3600 Window 8, census 2026-11-07, IX-05)', async () => {
    // 3600's window is seen clear only from the room right before its pane, under a block from it; the ordinary
    // search starts at 1.2 and stood the child past a wall's edge four times over.
    const pane = entityJson('x:pane', { 'minecraft:custom_hit_test': { hitboxes: [{ width: 0.4, height: 1, pivot: [0, 1, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'pane.json': pane }), 'mini'));
    const p = sim.addPlayer('Child', { x: 0.5, y: FLAT_GROUND_Y, z: 0.5 });
    const target = sim.engine.spawnEntity('x:pane', 'overworld', { x: 12.5, y: FLAT_GROUND_Y, z: 0.5 });
    await sim.run(2);
    const flat = (s: { feet: { x: number; z: number } }): number => Math.hypot(s.feet.x - 12.5, s.feet.z - 0.5);
    // The ordinary search keeps its first ring: a part any ring serves is tapped from where it always was.
    const ordinary = findApproach(sim.engine, p, target);
    expect(ordinary).toBeDefined();
    expect(flat(ordinary!)).toBeGreaterThan(1.2 - 1e-6);
    // Told to step in front of it, the child also stands inside that ring, nearest first.
    const inFront = findApproach(sim.engine, p, target, undefined, [], { inFront: true });
    expect(inFront).toBeDefined();
    expect(flat(inFront!)).toBeLessThanOrEqual(IN_FRONT_RINGS[IN_FRONT_RINGS.length - 1]! + 1e-6);
    p.location = { ...inFront!.feet };
    expect(tap(sim.engine, p, target).entity).toBe(target);
  });

  it('calls a part no floor the model draws can reach the MODEL\'s, and one the model offers a clear spot for the pack\'s (outOfReachByModel, 5482/5508 window stacks, census 2026-11-07, IX-05)', async () => {
    const pane = entityJson('x:pane', { 'minecraft:custom_hit_test': { hitboxes: [{ width: 0.4, height: 1, pivot: [0, 0.5, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const crate = entityJson('x:crate', { 'minecraft:custom_hit_test': { hitboxes: [{ width: 4, height: 4, pivot: [0, 2, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'pane.json': pane, 'crate.json': crate }), 'mini'));
    const p = sim.addPlayer('Child', { x: 0.5, y: FLAT_GROUND_Y, z: 0.5 });
    // A window hung 8 blocks over the ground, over nothing the model draws.
    const g = FLAT_GROUND_Y;
    const target = sim.engine.spawnEntity('x:pane', 'overworld', { x: 12.5, y: g + 8, z: 0.5 });
    await sim.run(2);
    const ctx = { sim, player: p, state: { [PLACED_KEY]: { from: { x: 0, y: g, z: 0 } } } } as unknown as Parameters<typeof outOfReachByModel>[0];
    expect(outOfReachByModel(ctx, target, [], [target])).toMatch(/no floor the model draws puts the eye within reach/);
    // A floor the model draws 2.5 under it: a child standing there sees it in reach - the pack's to serve.
    const floor: DrawnBox = { box: { x0: 10, x1: 15, y0: g + 5.3, y1: g + 5.5, z0: -2, z1: 3 }, glass: false };
    expect(outOfReachByModel(ctx, target, [floor], [target])).toBeUndefined();
    // Another moving part's pick box round it takes every tap aimed at it from that floor: the model's again.
    const around = sim.engine.spawnEntity('x:crate', 'overworld', { x: 12.5, y: g + 6.5, z: 0.5 });
    await sim.run(1);
    expect(outOfReachByModel(ctx, target, [floor], [target, around])).toMatch(/another moving part stands between the eye and it/);
  });

  it('counts another moving part stacked within half a block of the aim as hiding the target (5482 Window 10 under Window 11, census 2026-11-16, IX-05)', async () => {
    // Two windows in one stack: the lid's pick box sits 0.05 over the target's and overhangs it by 0.05 toward the
    // only floor the model draws. Every tap from that floor enters the lid in the last half block before the aim, so
    // the device picks the lid; the model's sight test skipped that half block (SIGHT_MARGIN, meant for the frame
    // touching the target's own box) and called the part the pack's to serve.
    const pane = entityJson('x:pane', { 'minecraft:custom_hit_test': { hitboxes: [{ width: 0.4, height: 1, pivot: [0, 0.5, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const lid = entityJson('x:lid', { 'minecraft:custom_hit_test': { hitboxes: [{ width: 0.5, height: 1, pivot: [0, 0.5, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'pane.json': pane, 'lid.json': lid }), 'mini'));
    const p = sim.addPlayer('Child', { x: 0.5, y: FLAT_GROUND_Y, z: 0.5 });
    const g = FLAT_GROUND_Y;
    const target = sim.engine.spawnEntity('x:pane', 'overworld', { x: 12.5, y: g + 8, z: 0.5 });
    const above = sim.engine.spawnEntity('x:lid', 'overworld', { x: 12.5, y: g + 9.05, z: 0.5 });
    await sim.run(2);
    const ctx = { sim, player: p, state: { [PLACED_KEY]: { from: { x: 0, y: g, z: 0 } } } } as unknown as Parameters<typeof outOfReachByModel>[0];
    // A ledge the model draws beside the stack, half a block over the target's top.
    const ledge: DrawnBox = { box: { x0: 12.9, x1: 14, y0: g + 9.3, y1: g + 9.5, z0: 0.2, z1: 0.8 }, glass: false };
    expect(outOfReachByModel(ctx, target, [ledge], [target])).toBeUndefined();
    expect(outOfReachByModel(ctx, target, [ledge], [target, above])).toMatch(/another moving part stands between the eye and it/);
  });

  it('leaves the MODEL a spot in reach only by less than the colliders\' sixteenth at the size (5482 Window 3 at 400 percent, census 2026-11-16, IX-05)', async () => {
    // A collider's top is laid in sixteenths of a 100 percent block, so at 400 percent it may sit a quarter block under
    // the drawn top: an eye 4.4 under the pane on the drawn ledge is 4.65 from it on the collider. That spot is the
    // model's to deny at 400 percent, and still the pack's to serve at 100 (4.46).
    const pane = entityJson('x:pane', { 'minecraft:custom_hit_test': { hitboxes: [{ width: 0.4, height: 1, pivot: [0, 0.5, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'pane.json': pane }), 'mini'));
    const p = sim.addPlayer('Child', { x: 0.5, y: FLAT_GROUND_Y, z: 0.5 });
    const g = FLAT_GROUND_Y;
    const target = sim.engine.spawnEntity('x:pane', 'overworld', { x: 12.5, y: g + 8, z: 0.5 });
    await sim.run(2);
    const ledge: DrawnBox = { box: { x0: 12.2, x1: 12.8, y0: g + 1.78, y1: g + 1.98, z0: 0.2, z1: 0.8 }, glass: false };
    const at = (sizePct: number) => ({ sim, player: p, state: { [PLACED_KEY]: { from: { x: 0, y: g, z: 0 }, sizePct } } } as unknown as Parameters<typeof outOfReachByModel>[0]);
    expect(outOfReachByModel(at(100), target, [ledge], [target])).toBeUndefined();
    expect(outOfReachByModel(at(400), target, [ledge], [target])).toMatch(/no floor the model draws puts the eye within reach/);
  });

  it('finds a standing spot more than three blocks under a part when the reach allows it (5482 Window 7, census 2026-11-16, IX-05)', async () => {
    // A window whose only floor in reach is a ledge 5.2 under the pick box's bottom: the eye stands 3.6 under it,
    // inside the 4.5-block reach, yet every search scanned floors only 3 blocks under the eye and found none.
    const pane = entityJson('x:pane', { 'minecraft:custom_hit_test': { hitboxes: [{ width: 0.3, height: 0.9, pivot: [0, 0.45, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'pane.json': pane }), 'mini'));
    const g = FLAT_GROUND_Y;
    const p = sim.addPlayer('Child', { x: 0.5, y: g, z: 0.5 });
    // The ground is out of reach: the window hangs 12.2 blocks up; the ledge (a stone column) tops out 5.2 under it.
    const w = sim.engine.dimension('overworld');
    const stone = sim.host.resolvePermutation('minecraft:stone');
    for (let y = g; y < g + 7; y++) w.setPermutation(12, y, 3, stone);
    const target = sim.engine.spawnEntity('x:pane', 'overworld', { x: 12.5, y: g + 12.2, z: 4.6 });
    await sim.run(2);
    const spot = findApproach(sim.engine, p, target);
    expect(spot).toBeDefined();
    expect(spot!.feet.y).toBeCloseTo(g + 7, 6);
    p.location = { ...spot!.feet };
    expect(tap(sim.engine, p, target).entity).toBe(target);
  });

  it('reads a hit-test box as declared under minecraft:scale, where the collision box is scaled (quirk custom-hit-test-pick, VEH-17)', async () => {
    // A 200 % vehicle: its size group doubles the scale and declares a 4-wide hit-test box over its 2-wide collision box
    // (declared unscaled, realised 4). The pick box is the declared 4, not 8: a pack writes each group's box at that size.
    const hull = entityJson('x:hull', { 'minecraft:collision_box': { width: 2, height: 1 }, 'minecraft:custom_hit_test': { hitboxes: [{ width: 2, height: 1, pivot: [0, 0.5, 0] }] }, 'minecraft:physics': { has_gravity: false, has_collision: false } },
      { groups: { 'craftmatic:size_200': { 'minecraft:scale': { value: 2 }, 'minecraft:collision_box': { width: 2, height: 1 }, 'minecraft:custom_hit_test': { hitboxes: [{ width: 4, height: 2, pivot: [0, 1, 0] }] } } }, events: { 'craftmatic:size_200': { add: { component_groups: ['craftmatic:size_200'] } } } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'hull.json': hull }), 'mini'));
    const v = sim.engine.spawnEntity('x:hull', 'overworld', { x: 20.5, y: FLAT_GROUND_Y, z: 0.5 });
    await sim.run(2);
    expect(pickBoxes(v)[0]!.x1 - pickBoxes(v)[0]!.x0).toBeCloseTo(2, 6);
    v.triggerEvent('craftmatic:size_200');
    const [box] = pickBoxes(v);
    expect(box!.x1 - box!.x0).toBeCloseTo(4, 6);
    expect(box!.y1 - box!.y0).toBeCloseTo(2, 6);
    expect(box!.y0).toBeCloseTo(FLAT_GROUND_Y, 6);
    // The collision box IS scaled (quirk `collision-box-scales-with-entity`): the realised 4 equals the declared hit test here.
    expect(v.collisionSize()).toEqual({ width: 4, height: 2 });
  });

  it('a rider that gets off is set on the floor one block to -z, then +z, then a diagonal; walled in, at the seat 0.2 up (quirk dismount-free-spot, Pixel GameTest 2026-09-30)', async () => {
    // The moulded seat's shape: rider 0.3 under the seat entity. Sunk: the seat entity AT the ground top (run 2 `sunk03`).
    const seat = entityJson('x:seat', { 'minecraft:rideable': { seat_count: 1, family_types: ['player'], seats: { position: [0, -0.3, 0] } }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'seat.json': seat }), 'mini'));
    const w = sim.engine.dimension('overworld');
    const stone = sim.host.resolvePermutation('minecraft:stone');
    const G = FLAT_GROUND_Y;
    const wall = (x: number, z: number): void => { w.setPermutation(x, G, z, stone); w.setPermutation(x, G + 1, z, stone); };
    // Seat A open (sunk); seat B with -z walled; seat C with +-z walled; seat D walled on all eight sides.
    const seats = [0, 10, 20, 30].map(x => sim.engine.spawnEntity('x:seat', 'overworld', { x: x + 0.5, y: G, z: 0.5 }));
    wall(10, -1); wall(20, -1); wall(20, 1);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) wall(30 + dx!, dz!);
    const players = seats.map((_, i) => sim.addPlayer(`Child${i}`, { x: i * 10 + 0.5, y: G, z: 3.5 }));
    await sim.run(2);
    seats.forEach((s, i) => expect(s.addRider(players[i]!, sim.engine.tick).ok).toBe(true));
    await sim.run(1);
    for (const p of players) sim.controls.set(p.id, { sneak: true });
    await sim.run(1);
    for (const p of players) { sim.controls.set(p.id, { sneak: false }); expect(p.ridingOn).toBeUndefined(); }
    const at = (i: number) => ({ dx: players[i]!.location.x - seats[i]!.location.x, y: players[i]!.location.y, dz: players[i]!.location.z - seats[i]!.location.z });
    expect(at(0)).toEqual({ dx: 0, y: G, dz: -1 });
    expect(at(1)).toEqual({ dx: 0, y: G, dz: 1 });
    expect(at(2)).toEqual({ dx: 1, y: G, dz: -1 });
    expect(at(3).dx).toBe(0);
    expect(at(3).dz).toBe(0);
    expect(quirk('dismount-free-spot').simulated).toBe('partial');
  });

  it('a rider leaving a seat high in a big hull is set down about the SEAT, not the origin: with no floor near it, it falls from the seat\'s height (quirk dismount-near-seat, Pixel 30l: ~9 blocks off the 200 % Milano)', async () => {
    // 76286 at 200 %: the seat declared (0, 4.58, 3.6), realised x 2 (seat-scales-with-entity), the hull parked on the ground.
    const ship = entityJson('x:ship', { 'minecraft:rideable': { seat_count: 1, family_types: ['player'], seats: { position: [0, 4.58, 3.6] } }, 'minecraft:scale': { value: 2 }, 'minecraft:physics': { has_gravity: false, has_collision: false } });
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'ship.json': ship }), 'mini'));
    const G = FLAT_GROUND_Y;
    const v = sim.engine.spawnEntity('x:ship', 'overworld', { x: 0.5, y: G, z: 0.5 });
    const p = sim.addPlayer('Child', { x: 3.5, y: G, z: 0.5 });
    await sim.run(2);
    expect(v.addRider(p, sim.engine.tick).ok).toBe(true);
    await sim.run(1);
    const seatY = v.seatWorld(0).y;
    expect(seatY).toBeCloseTo(G + 9.16, 6);
    sim.controls.set(p.id, { sneak: true });
    await sim.run(1);
    sim.controls.set(p.id, { sneak: false });
    expect(p.ridingOn).toBeUndefined();
    // Set down at the seat entity's point would have been the ground; about the seat it is in the air, 0.2 over the seat.
    expect(p.location.y).toBeGreaterThan(G + 8);
    await sim.run(60);
    expect(p.location.y).toBeCloseTo(G, 3);
    expect(quirk('dismount-near-seat').simulated).toBe('partial');
  });

  it('a player teleported into a block falls through it, pushed sideways only where a side is free (quirk teleport-into-floor, Pixel GameTest 2026-09-30)', async () => {
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }), 'mini'));
    const w = sim.engine.dimension('overworld');
    const stone = sim.host.resolvePermutation('minecraft:stone');
    const G = FLAT_GROUND_Y;
    // A 3 x 3 pad at x -1..1 and a single block at x 10, both one block over the ground.
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.setPermutation(x, G, z, stone);
    w.setPermutation(10, G, 0, stone);
    const centred = sim.addPlayer('Centred', { x: 0.5, y: G + 1 - 0.34, z: 0.5 });
    const edge = sim.addPlayer('Edge', { x: 11.0, y: G + 1 - 0.1, z: 0.5 });
    await sim.run(40);
    // Device (run1 QTP 2 and 16): the centred player ends at the pad's bottom, unmoved sideways (-0.66 from the target);
    // the edge player is pushed +x off the block (0.64 on the device) and lands on the ground under it.
    expect(centred.location.y).toBeCloseTo(G, 6);
    expect(centred.location.x).toBeCloseTo(0.5, 6);
    expect(edge.location.y).toBeCloseTo(G, 6);
    expect(edge.location.x - 11.0).toBeGreaterThan(0.3);
    expect(edge.location.x - 11.0).toBeLessThan(0.8);
    expect(quirk('teleport-into-floor').values?.['pushBlocksPerTick']).toBe(0.1);
  });

  it('lets a yielding status line be replaced at once, and still catches an instruction taken over', async () => {
    const bytes = await miniAddon({
      'main.js': "import './a.js';\nimport './b.js';\n",
      'a.js': "import { world, system } from '@minecraft/server';\nsystem.runTimeout(() => { for (const p of world.getAllPlayers()) p.onScreenDisplay.setActionBar('[Wand] 100 percent · done'); }, 5);\n",
      'b.js': "import { world, system } from '@minecraft/server';\nsystem.runTimeout(() => { for (const p of world.getAllPlayers()) p.onScreenDisplay.setActionBar('press Play'); }, 8);\n",
    });
    const run = async (yieldingLines?: RegExp[]) => runScenario({ name: 'y', steps: [{ kind: 'wait', ticks: 20 }], ...(yieldingLines ? { yieldingLines } : {}) }, [await readAddon(bytes, 'mini')]);
    expect((await run()).violations.map(v => v.invariant)).toContain('actionbar-not-stolen');
    expect((await run([/percent · done$/])).violations.map(v => v.invariant)).not.toContain('actionbar-not-stolen');
  });

  it('system.run from an event handler runs at the end of the same tick; from other code, in the next tick (Microsoft\'s contract)', async () => {
    const bytes = await miniAddon({
      'main.js': [
        "import { world, system } from '@minecraft/server';",
        "system.afterEvents.scriptEventReceive.subscribe(ev => { const at = system.currentTick; system.run(() => console.warn(ev.id + ' handler ' + at + ' ran ' + system.currentTick)); });",
        "system.runTimeout(() => { const at = system.currentTick; system.run(() => console.warn('timeout ' + at + ' ran ' + system.currentTick)); }, 3);",
      ].join('\n'),
    });
    const sim = new Simulation();
    await sim.loadAddonBytes(bytes, 'mini');
    sim.addPlayer();
    await sim.run(2);
    sim.engine.emit('scriptEventReceive', { id: 'test:ping', message: '' });
    await sim.run(4);
    const lines = sim.engine.timeline.of('console').map(e => e.text);
    expect(lines).toContain('[warn] test:ping handler 3 ran 3');
    expect(lines).toContain('[warn] timeout 3 ran 4');
  });

  it('fails a rider held in a control scheme whose drag turns only the camera, and passes the default scheme (Saga 30k: the Nimbus in player_relative ignored every drag)', async () => {
    const seat = entityJson('x:mount', { 'minecraft:collision_box': { width: 1, height: 0.6 }, 'minecraft:physics': { has_gravity: false, has_collision: false }, 'minecraft:rideable': { seat_count: 1, family_types: ['player'], seats: { position: [0, 0.5, 0], lock_rider_rotation: 181 } } });
    const ride = (scheme: string): string => "import { world, system } from '@minecraft/server';\n"
      + "system.runTimeout(() => { const p = world.getAllPlayers()[0]; const m = world.getDimension('overworld').spawnEntity('x:mount', p.location); system.runTimeout(() => { m.getComponent('minecraft:rideable').addRider(p); p.runCommand('controlscheme @s " + scheme + "'); }, 2); }, 2);\n";
    const run = async (scheme: string) => runScenario({ name: 'scheme', steps: [{ kind: 'wait', ticks: 12 }] }, [await readAddon(await miniAddon({ 'main.js': ride(scheme) }, { 'mount.json': seat }), 'mini')]);
    const held = await run('set player_relative');
    expect(held.violations.map(v => v.invariant)).toContain('rider-drag-reaches-look');
    expect((await run('set camera_relative')).violations.map(v => v.invariant)).toContain('rider-drag-reaches-look');
    expect((await run('clear')).violations.map(v => v.invariant)).not.toContain('rider-drag-reaches-look');
  });

  it('an entity left outside the loaded area is invisible to findEntity and listed by unloadedMatches until the player walks back (census 2026-11-06)', async () => {
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'main.js': '' }, { 'box.json': entityJson('x:box', {}) }), 'unloaded-entity'));
    const player = sim.addPlayer('Driver', { x: 0, y: 0, z: 0 });
    const box = sim.engine.spawnEntity('x:box', 'overworld', { x: 3, y: 0, z: 0 });
    expect(findEntity(sim, player, { type: 'x:box' })).toBe(box);
    expect(unloadedMatches(sim, player, { type: 'x:box' })).toEqual([]);
    player.location = { x: 5000, y: 0, z: 0 };
    await sim.run(5);
    expect(findEntity(sim, player, { type: 'x:box' })).toBeUndefined();
    expect(unloadedMatches(sim, player, { type: 'x:box' })).toEqual([box]);
    player.location = { x: 0, y: 0, z: 0 };
    await sim.run(5);
    expect(findEntity(sim, player, { type: 'x:box' })).toBe(box);
  });

  it('getBlock outside the loaded area is undefined, never air', async () => {
    const bytes = await miniAddon({ 'main.js': "import { world, system } from '@minecraft/server';\nsystem.run(() => { const d = world.getDimension('overworld'); console.warn('near ' + (d.getBlock({ x: 0, y: -61, z: 0 })?.typeId) + ' far ' + (d.getBlock({ x: 5000, y: -61, z: 0 }) === undefined)); });\n" });
    const r = await runScenario({ name: 'unloaded', steps: [{ kind: 'wait', ticks: 3 }] }, [await readAddon(bytes, 'mini')], { keepTimeline: true });
    expect(r.timeline!.find(e => e.kind === 'console')?.text).toBe('[warn] near minecraft:grass_block far true');
  });
});

describe('a native hover mount on a lock-181 seat (Saga 30l: one swipe spun the Nimbus)', () => {
  it('chases a dragged look it carries round with itself: 6.5 degrees a tick at a 45-degree offset, as the device measured (quirks `hover-turn-chase`, `rider-yaw-lag`)', () => {
    const MOUNT = 'x:cloud';
    const h = simHost({
      entities: { [MOUNT]: { components: {
        'minecraft:collision_box': { width: 1.9, height: 0.8 }, 'minecraft:physics': { has_gravity: false, has_collision: true },
        'minecraft:movement.hover': {}, 'minecraft:free_camera_controlled': { strafe_speed_modifier: 1, backwards_movement_modifier: 0.5 }, 'minecraft:flying_speed': { value: 0.0725 },
        'minecraft:rideable': { seat_count: 1, family_types: ['player'], seats: [{ position: [0, 0.68, 0], lock_rider_rotation: 181 }] },
      } } },
      terrain: solidBelow(64),
    });
    const cloud = h.spawn(MOUNT, { x: 0, y: 64, z: 0 });
    const rider = h.addPlayer('Rider', cloud.location);
    h.seat(rider, cloud);
    h.run(10);
    const wrap = (a: number): number => ((a + 180) % 360 + 360) % 360 - 180;
    // The Saga's swipe: 84 degrees over 16 ticks, then nothing.
    for (let t = 0; t < 16; t++) { rider.rotation = { x: 0, y: wrap(rider.rotation.y + 84 / 16) }; h.run(1); }
    const rates: number[] = [], offsets: number[] = [];
    let last = cloud.rotation.y;
    for (let t = 0; t < 80; t++) { h.run(1); rates.push(wrap(cloud.rotation.y - last)); last = cloud.rotation.y; offsets.push(wrap(rider.rotation.y - cloud.rotation.y)); }
    // Steady: the cloud turns 6.5 a tick toward a look that stays 45 ahead of it (84 less six ticks of carry at 6.5).
    const steadyRate = rates.slice(-20).reduce((a, b) => a + b, 0) / 20, steadyOffset = offsets.slice(-20).reduce((a, b) => a + b, 0) / 20;
    expect(steadyRate).toBeGreaterThan(6); expect(steadyRate).toBeLessThan(7);
    expect(steadyOffset).toBeGreaterThan(42); expect(steadyOffset).toBeLessThan(48);
    expect(quirkValue('hover-turn-chase', 'offsetShareTurnedPerTick') * steadyOffset).toBeCloseTo(steadyRate, 1);
  });
});

describe('the quirk registry', () => {
  it('names its evidence for every fact, and says what it cannot simulate', () => {
    for (const q of allQuirks()) { expect(q.evidence.length).toBeGreaterThan(10); if (q.simulated === 'partial') expect(q.gap).toBeTruthy(); }
    expect(allQuirks().some(q => q.simulated === 'device-only')).toBe(true);
    expect(() => quirk('no-such-fact' as never)).toThrow();
  });
});

// The device-bug regression set, where this machine has the packs the device ran (the output folders are local).
const regressionPacks = REGRESSIONS.every(c => existsSync(c.oldPack));

describe('historical regression replay inputs', () => {
  it('carries a device pose to a rebuild by the whole-block shift of the part it was taken at, and refuses a part that moved by a fraction', () => {
    // 76417's Gate 1 sat at x 10.836 from the model's corner on the 30k pack and 9.836 on the 530b6d3f gate's (the grid
    // lost a block on its low-x side): the device's spots move with it, so the replay stands where the device stood.
    expect(deviceShift({ x: 9.836, y: 17.132, z: 2.113 }, { x: 10.836, y: 17.132, z: 2.113 })).toEqual({ shift: { x: -1, y: 0, z: 0 }, residual: 0, carried: true });
    expect(deviceShift({ x: 10.836, y: 17.132, z: 2.113 }, { x: 10.836, y: 17.132, z: 2.113 })).toMatchObject({ shift: { x: 0, y: 0, z: 0 }, carried: true });
    // Moved by a fraction of a block against the colliders it stood among: the pose cannot be carried over.
    const off = deviceShift({ x: 10.6, y: 17.132, z: 2.113 }, { x: 10.836, y: 17.132, z: 2.113 });
    expect(off.carried).toBe(false);
    expect(off.residual).toBeGreaterThan(DEVICE_SHIFT_TOLERANCE);
  });

  it('replays the 76417 Gate 1 and Door 3 device poses from the parts, never from fixed model-corner points alone', () => {
    for (const id of ['gate1-throwout-76417', 'door3-figure-inside-76417-30r']) {
      const c = REGRESSIONS.find(x => x.id === id)!;
      const steps = c.scenario({ namespace: 'craftmatic', interactives: { items: [] } } as never).steps;
      // The old fixed `tapPartFrom` opened Gate 1 from the 30k pack's corner-relative spot; a rebuild moved the gate.
      expect(steps.some(s => s.kind === 'tapPartFrom'), id).toBe(false);
    }
    // The Saga's 30i standing spot outside Gate 1 moves with the gate too.
    const floor = REGRESSIONS.find(x => x.id === 'gate1-invisible-floor-76417')!;
    const stand = floor.scenario({ namespace: 'craftmatic', interactives: { items: [] } } as never).steps.find(s => s.kind === 'standOver');
    expect(stand).toMatchObject({ carryFrom: { label: 'Gate 1', root: { x: 11.836, y: 17.132, z: 2.113 } } });
  });

  it('boards the lift car and replays a tap only from floor-level legal spots inside the recorded HUD cell', () => {
    const lift = REGRESSIONS.find(c => c.id === 'gabby-lift-cap')!;
    const liftStep = lift.scenario({ rides: { rides: [{ index: 0, kind: 'lift' }] } } as never).steps.find(s => s.kind === 'rideLift');
    expect(liftStep).toMatchObject({ kind: 'rideLift', on: 'car' });

    // 10326 Door 3 (30h) is replayed at the /tp echo exactly, inside the corridor's floor collider as the device
    // stood: no HUD-cell reconstruction (none of that cell's legal spots is at its height in any pack).
    const door = REGRESSIONS.find(c => c.id === 'door3-tap-10326')!;
    const doorScenario = door.scenario({} as never);
    const doorTap = doorScenario.steps.find(s => s.kind === 'tapPartFrom');
    expect(doorTap).toMatchObject({ feet: { x: 4.6, y: 0.2, z: 2.4 }, at: { x: 6.5, y: 1.2, z: 2.35 } });
    expect((doorTap as { recordedCell?: boolean }).recordedCell).toBeUndefined();
    expect(doorScenario.invariants).not.toContain('player-not-in-solid');

    const recorded = { x: 10.6, y: -59.8, z: -3.6 };
    const spot = (x: number, y: number, z: number) => ({ feet: { x, y, z }, aim: { x: 12, y: -58, z: -3 }, distance: 2 });
    const floor = floorLevelInRecordedCell([
      spot(11.01, -59.8, -3.4), // adjacent x cell: never a reconstruction of this HUD cell
      spot(10.65, -59.12, -3.55), // 0.68 higher in the same cell (10326's handrail band): not the device's pose
      spot(10.9, -59.1, -3.1), // a step up in the same cell: not the device's pose either
      spot(10.7, -59.8125, -3.5), // a plate top: the floor the device stood on
      spot(10.2, -59.75, -3.9),
    ], recorded);
    expect(floor.map(s => s.feet)).toEqual([{ x: 10.7, y: -59.8125, z: -3.5 }, { x: 10.2, y: -59.75, z: -3.9 }]);
    expect(FLOOR_LEVEL_TOLERANCE).toBeLessThan(0.68);
    expect(floorLevelInRecordedCell([spot(11.01, -59.8, -3.4)], recorded)).toEqual([]);
  });

  it('judges a regression: NOT TESTED fails, KNOWN-UNREPRODUCED passes only on a passing current pack', () => {
    const side = (reproduced: boolean, extra: { status?: string; untested?: string; attribution?: string } = {}) => ({ reproduced, evidence: 'e', status: extra.status ?? (reproduced ? 'fail' : 'pass'), ms: 1, ...extra });
    const pass = { expectNew: 'pass' as const };
    expect(regressionVerdict(pass, side(true), side(false))).toMatchObject({ verdict: 'OK', failing: false });
    expect(regressionVerdict(pass, side(true), side(true))).toMatchObject({ verdict: 'FAIL', failing: true });
    // An old pack that does not reproduce proves nothing unless the case knows why.
    expect(regressionVerdict(pass, side(false), side(false))).toMatchObject({ failing: true, notTested: true });
    const known = { ...pass, knownUnreproduced: true, limits: 'the device cadence is not modelled' };
    expect(regressionVerdict(known, side(false), side(false))).toMatchObject({ failing: false, known: true });
    expect(regressionVerdict(known, side(false), side(false)).verdict).toMatch(/^KNOWN-UNREPRODUCED/);
    expect(regressionVerdict(known, side(false), side(true))).toMatchObject({ failing: true, known: false });
    // A current pack whose run could not set up the device's conditions is NOT TESTED, never a pass.
    expect(regressionVerdict(pass, side(true), side(false, { untested: 'no floor-level spot' }))).toMatchObject({ failing: true, notTested: true });
    expect(regressionVerdict(pass, { error: 'missing' }, side(false))).toMatchObject({ failing: true, notTested: true });
    // An OPEN device defect: reproduced on both packs is listed apart, not failing; fixed is OK with a reminder; an open
    // case whose old pack no longer reproduces guards nothing (NOT TESTED).
    const open = { ...pass, open: 'round 30m' };
    expect(regressionVerdict(open, side(true), side(true))).toMatchObject({ failing: false, open: true });
    expect(regressionVerdict(open, side(true), side(true)).verdict).toMatch(/^OPEN \(round 30m/);
    expect(regressionVerdict(open, side(true), side(false))).toMatchObject({ failing: false, known: false });
    expect(regressionVerdict(open, side(true), side(false)).verdict).toMatch(/^OK .*drop `open`/);
    expect(regressionVerdict(open, side(false), side(true))).toMatchObject({ failing: true, notTested: true });
  });

  it('round 30m\'s open device defects are cases: open ones reproduce, the unreproduced one says what is missing, a fixed one guards', () => {
    // Fixed since 2026-10-11 and guarding as normal cases: the set-down is reached from the seat (SEAT-05,
    // `vehicleEgress` `lineClear`), the Nimbus steers (FIG-08), the 400 % Milano's chase camera stays under its LOD
    // switch (VEH-06), the 10261 top's east edge is guarded (COL-01), the 400 % shell lattice draws (COL-03).
    const FIXED_30M = new Set(['mclaren-walls-30m', 'nimbus-steer-30m', 'milano-chase-400-30m', 'top-east-fall-10261-30m', 'shell-unseen-400-10261-30m']);
    const ids = ['nimbus-steer-30m', 'milano-chase-400-30m', 'xwing-air-park-30m', 'mclaren-walls-30m', 'top-east-fall-10261-30m', 'shell-unseen-400-10261-30m'];
    for (const id of ids) {
      const c = REGRESSIONS.find(x => x.id === id);
      expect(c, id).toBeDefined();
      expect(c!.oldPack).toContain('device-round-2026-10-08m/packs-6a8c7121/');
      // Fixed since (2026-10-11): a normal case, neither open nor known-unreproduced.
      if (FIXED_30M.has(id)) { expect(c!.open, id).toBeUndefined(); expect(c!.knownUnreproduced, id).toBeFalsy(); continue; }
      // Either an open defect the simulator shows, or a known-unreproduced one with its missing model: never both.
      expect(!!c!.open !== !!c!.knownUnreproduced, id).toBe(true);
      if (c!.knownUnreproduced) expect(c!.limits, id).toMatch(/\S{20,}|.{40,}/);
    }
    // Fixed 2026-10-11 (VEH-17, the hit-test box over the drawn hull): a plain regression case now - the old pack must
    // still reproduce and the current one must not.
    const fixed = REGRESSIONS.find(x => x.id === 'milano-mount-reach-200-30m');
    expect(fixed).toBeDefined();
    expect(fixed!.oldPack).toContain('device-round-2026-10-08m/packs-6a8c7121/');
    expect(fixed!.open).toBeUndefined();
    expect(fixed!.knownUnreproduced).toBeUndefined();
    expect(fixed!.expectNew).toBe('pass');
    // Round 30n (VEH-17 at 400 %, the 12-block root reach, quirk `interact-root-reach`): first seen on the 30n pack,
    // fixed by the board points.
    const at400 = REGRESSIONS.find(x => x.id === 'milano-mount-reach-400-30n');
    expect(at400?.oldPack).toContain('device-round-2026-10-12n/packs-53e3caf3/');
    expect(at400?.expectNew).toBe('pass');
    expect(at400?.open).toBeUndefined();
  });
});

describe('the runtime swap (--runtime=tree)', () => {
  it('rebuilds a shipped figures.js from its own CONFIG with the current runtime, filling what an older config lacks', () => {
    // A figures.js as an older build shipped it: its CONFIG has the rides' set-down limits and no escape bounds.
    const config = { figureTypes: [], seatTypes: ['craftmatic:a_seat'], interactiveFamily: 'craftmatic_interactive', bodyHeights: {}, bodyHeight: 1.8,
      tuning: {}, seatSafety: { lift: 0.05, reach: 2, drop: 3 } };
    const old = ["import { world, system } from '@minecraft/server';", `const CONFIG = ${JSON.stringify(config)};`, '(function old() {})();', ''].join('\n');
    const files = new Map([['scripts/figures.js', new TextEncoder().encode(old)], ['scripts/other.js', new TextEncoder().encode('// untouched')]]);
    const addon = { source: 'fixture', packs: [{ kind: 'behavior' as const, folder: '', name: 'bp', uuid: '', version: [], scriptModules: {}, files }] };
    expect(swapTreeRuntimes(addon)).toEqual(['scripts/figures.js']);
    const text = new TextDecoder().decode(files.get('scripts/figures.js')!);
    expect(text).toContain('routeClear');
    expect((extractJsonAfter(text, 'const CONFIG') as typeof config & { seatSafety: { escape: unknown } }).seatSafety.escape).toEqual(ESCAPE_OPTIONS);
    expect(new TextDecoder().decode(files.get('scripts/other.js')!)).toBe('// untouched');
  });
});

describe.skipIf(!regressionPacks)('the 2026-09-29 regression set reproduces on the packs the device ran', () => {
  for (const c of REGRESSIONS) {
    it(`${c.id}${c.limits ? ' (known not reproduced)' : ''}`, async () => {
      const b = readFileSync(c.oldPack);
      const addon = await readAddon(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, c.oldPack);
      const pack = readCraftmaticPack(addon)!;
      const r = await runScenario(c.scenario(pack), [addon], { handlers: craftmaticHandlers(pack, addon) });
      const j = c.judge(r, pack);
      // A case whose device situation the simulator cannot build says so in `limits`; it must not claim a reproduction.
      expect(j.reproduced).toBe(!c.limits);
      expect(j.untested).toBeUndefined();
      if (c.expectNew === 'reproduce-as-model') expect(j.attribution).toBe('model');
    });
  }
});

describe('craftmatic adapter judgements (simulator triage 2026-09-30)', () => {
  const ctx = () => {
    const notes: string[] = [], violations: string[] = [];
    return { notes, violations, c: { note: (t: string) => { notes.push(t); }, violate: (v: { message: string }) => { violations.push(v.message); }, state: {} as Record<string, unknown> } };
  };
  it('a doorway side fails on a stopped column only when no column from that side crosses (a child steers)', () => {
    const stop = { crossed: false, pending: { message: 'Door 1 column 3,4 from + side: stopped', evidence: {} } };
    const a = ctx();
    judgeSide(a.c, [stop, { crossed: true }]);
    expect(a.violations).toEqual([]);
    expect(a.notes[0]).toMatch(/another column from this side crosses/);
    const b = ctx();
    judgeSide(b.c, [stop, { crossed: false }]);
    expect(b.violations).toEqual(['Door 1 column 3,4 from + side: stopped; no column from this side crosses']);
  });
  it('a line that started over nothing is judged by the floor under its START, not a body width ahead (A-04, 42670 Door 3 at 200)', () => {
    // 42670 Door 3 at 200 percent (favsweep-4e5963dc): the porch start is 5 blocks out, the player's box at
    // z 4.2-4.8, the model's drawn porch floor begins at z 5.0. The feet never stood; reading the floor 0.3 ahead
    // clipped the drawn edge by 0.1 and called the model's own drop a pack HOLE.
    const porch: DrawnBox[] = [{ box: { x0: 58.5, y0: -58, z0: 5, x1: 76.5, y1: -57.7, z1: 17 }, glass: false }];
    const start = { x: 65.478, y: -57.365, z: 4.5 }, n = { x: 0, z: 1 };
    expect(holeFloor(porch, start, n, -1, -57.375, false, 0)).toEqual({ drawnFloor: false, edgeMoved: false });
    // Standing on that floor and walking off its edge: the floor is read a little ahead of where the feet lost it.
    expect(holeFloor(porch, { x: 65.478, y: -57.375, z: 4.8 }, n, -1, -57.375, true, 0).drawnFloor).toBe(true);
    // A start right over a drawn floor that has no collider is still the pack's hole.
    expect(holeFloor(porch, { x: 65.478, y: -57.365, z: 6 }, n, -1, -57.375, false, 0).drawnFloor).toBe(true);
    // 41703 Door 1 at 400 percent: the start past the ledge stood over a flower's 0.15-block leaves at the doorway's
    // level. A top smaller than a foothold (`MODEL_FOOTHOLD`, times the size squared) is no floor.
    const leaf: DrawnBox[] = [{ box: { x0: 88.299, y0: -39.647, z0: 35.001, x1: 88.449, y1: -39.412, z1: 36.036 }, glass: false }];
    expect(holeFloor(leaf, { x: 88.5, y: -39.49, z: 35.5 }, n, 1, -39.5, false, 0, MODEL_FOOTHOLD * 16).drawnFloor).toBe(false);
    expect(holeFloor(porch, { x: 65.478, y: -57.365, z: 6 }, n, -1, -57.375, false, 0, MODEL_FOOTHOLD * 4).drawnFloor).toBe(true);
  });
  it('the re-lay moves a wall by up to half a block at 150 percent, none at whole sizes', () => {
    expect([1, 1.5, 2, 3, 4].map(relayRounding)).toEqual([0, 0.5, 0, 0, 0]);
    expect(relayRounding(0.5)).toBe(0);
  });
  it('a slide seat past the chute foot, at its height, is on the run-out', () => {
    const r = { foot: { x: 0, y: 5, z: 0 }, end: { x: 0.45, y: 5, z: 0 } };
    expect(onRunout({ x: 0.2, y: 5, z: 0 }, r)).toBe(true);
    expect(onRunout({ x: -0.2, y: 5.3, z: 0 }, r)).toBe(false);
    expect(onRunout({ x: 0.2, y: 5.4, z: 0 }, r)).toBe(false);
  });
  it('a device spot is read from the MODEL\'s corner: the anchor past the pack\'s margin at every turn and size, the anchor itself without one (round 30zh)', () => {
    // A 10 x 8 grid widened 1 at low x, 2 at high x, 3 at low z, 0 at high z: the model is 7 x 5.
    const facts = { width: 10, length: 8, margin: { x0: 1, x1: 2, z0: 3, z1: 0 } } as PlacementFacts;
    const placed = (rotation: 0 | 90 | 180 | 270, sizePct = 100) => ({ anchor: { x: 100, y: -60, z: 200 }, rotation, sizePct, from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } });
    expect(modelCorner(facts, placed(0))).toEqual({ x: 101, y: -60, z: 203 });
    expect(modelCorner(facts, placed(0, 200))).toEqual({ x: 102, y: -60, z: 206 });
    // Turned: the side that lands lowest in world x / z is the one whose margin counts (90: x' = L - z, z' = x).
    expect(modelCorner(facts, placed(90))).toEqual({ x: 100, y: -60, z: 201 });
    expect(modelCorner(facts, placed(180))).toEqual({ x: 102, y: -60, z: 200 });
    expect(modelCorner(facts, placed(270))).toEqual({ x: 103, y: -60, z: 202 });
    expect(modelCorner({ ...facts, margin: NO_MARGIN }, placed(90, 150))).toEqual({ x: 100, y: -60, z: 200 });
  });
  it('reads a figure\'s life mode from the placement\'s record: only a source-seated one retakes', () => {
    const e = { dynamic: new Map<string, unknown>([['craftmatic:fig', JSON.stringify({ mode: 'seated' })]]) } as unknown as SimEntity;
    expect(figureMode(e)).toBe('seated');
    expect(figureMode({ dynamic: new Map() } as unknown as SimEntity)).toBeUndefined();
  });
});

describe('the driver\'s view is judged from where the device draws it (driverLookFrom, census 2026-11-07, VEH-20)', () => {
  it('reads a scripted vehicle\'s cockpit eye from vehicle-camera.js and judges the view from that camera, else from the head', () => {
    const script = 'import { world } from "@minecraft/server";\n(function (c) {})({"vehicles":[{"typeId":"craftmatic:ship_boat","scripted":true,"eye":[0,9,-2]},{"typeId":"craftmatic:heli_plane","eye":[0,2,1]}]}, 1);\n';
    const pack = { kind: 'behavior', folder: '', name: 'p', uuid: 'u', version: [1, 0, 0], scriptModules: {}, files: new Map([['scripts/vehicle-camera.js', new TextEncoder().encode(script)]]) };
    const ship = vehicleCameraEntry(pack as never, 'craftmatic:ship_boat');
    expect(ship).toMatchObject({ scripted: true, eye: [0, 9, -2] });
    // Yaw 0 faces +z (the eye's z is toward the nose): the camera stands 9 up and 2 aft of the root, scaled with the vehicle.
    const at = driverLookFrom(ship, { x: 10, y: 64, z: 20, yaw: 0 }, 1)!;
    expect(at.x).toBeCloseTo(10, 6);
    expect(at.y).toBeCloseTo(73, 6);
    expect(at.z).toBeCloseTo(18, 6);
    expect(driverLookFrom(ship, { x: 10, y: 64, z: 20, yaw: 0 }, 2)!.y).toBeCloseTo(82, 6);
    // A native mount's cockpit view is the rider's own first person; below 100 % on top the camera is the head.
    expect(driverLookFrom(vehicleCameraEntry(pack as never, 'craftmatic:heli_plane'), { x: 0, y: 0, z: 0, yaw: 0 }, 1)).toBeUndefined();
    expect(driverLookFrom({ ...ship, onTop: { below: 1 } }, { x: 0, y: 0, z: 0, yaw: 0 }, 0.5)).toBeUndefined();
    expect(driverLookFrom({ ...ship, onTop: { below: 1 } }, { x: 0, y: 0, z: 0, yaw: 0 }, 1)).toBeDefined();
    expect(vehicleCameraEntry(pack as never, 'craftmatic:none')).toBeUndefined();
  });
});

