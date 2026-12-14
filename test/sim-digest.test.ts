/**
 * The world digest (docs/sim-next-gen.md, increment 1): one hash over the
 * whole simulated world's state - tick, every entity, every WRITTEN block -
 * so two runs can be proved to end in the same world, and later a save /
 * restore or a server / client split can be proved to change nothing.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { simHost, solidBelow } from './_sim-host.js';
import { worldDigest } from '../web/src/sim/core/digest.js';

/** A falling mob type with a box (physics on). */
const MOB = { components: { 'minecraft:physics': {}, 'minecraft:collision_box': { width: 0.6, height: 1.8 } } };

/** A script that teleports every `craftmatic:t_mob` 0.1 east each tick and tags it on tick 50. */
const SCRIPT = `import { world, system } from "@minecraft/server";
let n = 0;
system.runInterval(() => {
  n++;
  for (const e of world.getDimension('overworld').getEntities({ type: 'craftmatic:t_mob' })) {
    const p = e.location;
    e.teleport({ x: p.x + 0.1, y: p.y, z: p.z });
    if (n === 50) e.addTag('fifty');
  }
}, 1);
`;

/** One world: stone below 64, two mobs dropped from a height, a player holding the stick forward. */
function world(script = true) {
  const h = simHost({ ...(script ? { script: SCRIPT } : {}), entities: { 'craftmatic:t_mob': MOB }, terrain: solidBelow(64), loadRadius: 64 });
  h.spawn('craftmatic:t_mob', { x: 0.5, y: 70, z: 0.5 });
  h.spawn('craftmatic:t_mob', { x: 4.5, y: 66, z: -3.5 }, { yaw: 30 });
  const p = h.addPlayer('Walker', { x: -3.5, y: 64, z: 0.5 }, { yaw: -90 });
  h.controls(p, { forward: 1 });
  h.setBlock(2, 64, 2, 'minecraft:oak_planks');
  return h;
}

describe('worldDigest (sim next gen, increment 1)', () => {
  it('two worlds built alike in ONE process end with the same digest (entity ids are the engine\'s, not a process global)', () => {
    const a = world(), b = world();
    a.run(200);
    b.run(200);
    expect(worldDigest(a.engine)).toBe(worldDigest(b.engine));
  });

  it('changes with any block write, entity move, tag or actor property', () => {
    const base = (): ReturnType<typeof world> => { const h = world(false); h.run(20); return h; };
    const ref = worldDigest(base().engine);
    expect(worldDigest(base().engine)).toBe(ref);
    const block = base(); block.setBlock(9, 64, 9, 'minecraft:stone');
    expect(worldDigest(block.engine)).not.toBe(ref);
    const moved = base(); const m = [...moved.engine.entities.values()].find(e => !e.isPlayer)!; m.location = { ...m.location, x: m.location.x + 1e-9 };
    expect(worldDigest(moved.engine)).not.toBe(ref);
    const tagged = base(); [...tagged.engine.entities.values()][0]!.tags.add('x');
    expect(worldDigest(tagged.engine)).not.toBe(ref);
    const prop = base(); [...prop.engine.entities.values()].find(e => !e.isPlayer)!.properties.set('craftmatic:p', 1);
    expect(worldDigest(prop.engine)).not.toBe(ref);
    const dyn = base(); [...dyn.engine.entities.values()].find(e => !e.isPlayer)!.dynamic.set('k', 'v');
    expect(worldDigest(dyn.engine)).not.toBe(ref);
  });

  it('does not change when the world is only READ (blocks far away, the loaded-entity list)', () => {
    const h = world(false);
    h.run(20);
    const before = worldDigest(h.engine);
    for (let x = -40; x <= 40; x += 7) h.block(x, 60, x);
    h.engine.loadedEntities();
    expect(worldDigest(h.engine)).toBe(before);
  });

  it('a script-free world reaches the same digest stepped synchronously or awaited', async () => {
    const a = world(false), b = world(false);
    a.run(200);
    await b.runAsync(200);
    expect(worldDigest(a.engine)).toBe(worldDigest(b.engine));
  });
});

/**
 * Golden digests: the fixture world above at ticks 1, 50 and 200, with and without its script. A change to the
 * engine that moves any entity or block in it shows here first; an INTENDED change regenerates the file with
 * `UPDATE_SIM_GOLDEN=1 bunx vitest run test/sim-digest.test.ts` and says why in its commit.
 */
describe('golden world digests (a refactor that changes nothing keeps them)', () => {
  const GOLDEN = 'test/fixtures/sim-golden-digests.json';
  it('the fixture world, scripted and not, at ticks 1, 50 and 200', () => {
    const now: Record<string, string> = {};
    for (const scripted of [true, false]) {
      const h = world(scripted);
      let t = 0;
      for (const at of [1, 50, 200]) { h.run(at - t); t = at; now[`${scripted ? 'scripted' : 'plain'}@${at}`] = worldDigest(h.engine); }
    }
    if (process.env.UPDATE_SIM_GOLDEN === '1' || !existsSync(GOLDEN)) { writeFileSync(GOLDEN, JSON.stringify(now, null, 1) + '\n'); return; }
    expect(now).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')));
  });
});
