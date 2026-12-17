/**
 * The scripted fixture world shared by the "state as data" tests (sim next gen: `test/sim-save.test.ts`,
 * `test/sim-journal.test.ts`): a built wall, two mobs a script moves, a group-scaled cart with a seated player, a
 * walking player, tags, actor and dynamic properties, and a script that lays blocks every 10th tick.
 */
import { simHost, solidBelow } from './_sim-host.js';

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

export const OPTIONS = { terrain: solidBelow(64), timeOfDay: 6000 };

/** The fixture world: a built wall, two mobs, a cart with a player seated in it, a walker, tags and properties. */
export function world() {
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
