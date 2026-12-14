/**
 * Whole-world save and restore (docs/sim-next-gen.md, increment 3): a simulated world written out as plain data
 * (`saveWorld`) and read back over the same add-ons (`restoreWorld`) is the same world - the same `worldDigest`,
 * the same next entity id - and a restored world runs on as a REOPENED one does (scripts load fresh over the saved
 * state, decision D10: script state is not saved, as on the device).
 */
import { describe, expect, it } from 'vitest';
import { simHost, solidBelow } from './_sim-host.js';
import { worldDigest } from '../web/src/sim/core/digest.js';
import { restoreWorld, saveWorld, type WorldSave } from '../web/src/sim/core/save.js';
import type { Simulation } from '../web/src/sim/core/simulation.js';

const MOB = { components: { 'minecraft:physics': {}, 'minecraft:collision_box': { width: 0.6, height: 1.8 } } };
const CART = {
  components: {
    'minecraft:physics': {}, 'minecraft:collision_box': { width: 1, height: 1 },
    'minecraft:rideable': { seat_count: 1, family_types: ['player'], seats: [{ position: [0, 0.5, 0] }] },
  },
  groups: { fast: { 'minecraft:scale': { value: 2 } } },
};

/**
 * A script whose only memory is DYNAMIC PROPERTIES (it survives a reopen on the device, so it must survive a
 * restore): a world counter drives each mob's step; every 10th count lays a block and stamps the mob with a
 * per-pack entity property; the 30th tags the cart.
 */
const SCRIPT = `import { world, system } from "@minecraft/server";
system.runInterval(() => {
  const n = (world.getDynamicProperty('n') ?? 0) + 1;
  world.setDynamicProperty('n', n);
  const dim = world.getDimension('overworld');
  for (const e of dim.getEntities({ type: 'craftmatic:t_mob' })) {
    const p = e.location;
    e.teleport({ x: p.x + (n % 3) * 0.05, y: p.y, z: p.z });
    if (n % 10 === 0) { e.setDynamicProperty('stamp', n); dim.getBlock({ x: Math.floor(p.x), y: 64, z: 6 })?.setType('minecraft:gold_block'); }
  }
  if (n === 30) for (const c of dim.getEntities({ type: 'craftmatic:t_cart' })) c.addTag('thirty');
}, 1);
`;

const OPTIONS = { terrain: solidBelow(64), timeOfDay: 6000 };

/** The fixture world: a built wall, two mobs, a cart with a player seated in it, a walker, tags and properties. */
function world() {
  const h = simHost({ script: SCRIPT, entities: { 'craftmatic:t_mob': MOB, 'craftmatic:t_cart': CART }, terrain: OPTIONS.terrain, timeOfDay: OPTIONS.timeOfDay, loadRadius: 64 });
  h.fill({ x: -3, y: 64, z: 8 }, { x: 3, y: 66, z: 8 }, 'minecraft:oak_planks');
  h.spawn('craftmatic:t_mob', { x: 0.5, y: 70, z: 0.5 });
  h.spawn('craftmatic:t_mob', { x: 4.5, y: 64, z: -3.5 }, { yaw: 30, tags: ['blue'] });
  const cart = h.spawn('craftmatic:t_cart', { x: -4.5, y: 64, z: 2.5 });
  cart.addGroup('fast');
  cart.properties.set('craftmatic:p', 3);
  const rider = h.addPlayer('Rider', { x: -4.5, y: 64, z: 2.5 });
  h.seat(rider, cart);
  const walker = h.addPlayer('Walker', { x: -3.5, y: 64, z: 0.5 }, { yaw: -90 });
  h.controls(walker, { forward: 1 });
  return h;
}

/** The ids two worlds give their next spawned entity. */
const nextId = (sim: Simulation): string => sim.engine.spawnEntity('craftmatic:t_mob', 'overworld', { x: 9.5, y: 64, z: 9.5 }).id;

describe('saveWorld / restoreWorld (sim next gen, increment 3)', () => {
  it('a restored world is the same world: equal digest and the same next entity id', () => {
    const h = world();
    h.run(100);
    const save = saveWorld(h.sim);
    const back = restoreWorld(save, [h.addon], OPTIONS);
    expect(worldDigest(back.engine)).toBe(worldDigest(h.engine));
    expect(nextId(back)).toBe(nextId(h.sim));
  });

  it('a restored world runs on exactly as the original REOPENED does (scripts fresh over the saved state)', () => {
    const h = world();
    h.run(60);
    const back = restoreWorld(saveWorld(h.sim), [h.addon], OPTIONS);
    h.reload();
    // The walker keeps walking in both (controls are the player's, not saved: the test holds them again).
    const walk = (sim: Simulation): void => { const w = [...sim.engine.players].find(p => p.nameTag === 'Walker')!; sim.controls.set(w.id, { forward: 1 }); };
    walk(h.sim); walk(back);
    h.run(100);
    back.runSync(100);
    expect(worldDigest(back.engine)).toBe(worldDigest(h.engine));
  });

  it('does not depend on the palette: a world that interned other blocks first restores to the same digest', () => {
    const h = world();
    h.run(40);
    const save = saveWorld(h.sim);
    const back = restoreWorld(save, [h.addon], { ...OPTIONS, beforeRestore: sim => { for (const id of ['minecraft:diamond_block', 'minecraft:glass', 'minecraft:gold_block']) sim.engine.palette.intern(id, {}); } });
    expect(worldDigest(back.engine)).toBe(worldDigest(h.engine));
  });

  it('is plain JSON (format cmw1) that parses back to an equal save', () => {
    const h = world();
    h.run(20);
    const save = saveWorld(h.sim);
    expect(save.format).toBe('cmw1');
    const again = JSON.parse(JSON.stringify(save)) as WorldSave;
    expect(again).toEqual(save);
    expect(worldDigest(restoreWorld(again, [h.addon], OPTIONS).engine)).toBe(worldDigest(h.engine));
  });

  it('refuses a save whose add-on is not supplied, naming its uuid (never a partial world)', () => {
    const h = world();
    h.run(5);
    const save = saveWorld(h.sim);
    const uuid = save.addons[0]!.uuid;
    expect(uuid.length).toBeGreaterThan(0);
    expect(() => restoreWorld(save, [], OPTIONS)).toThrow(uuid);
  });
});
