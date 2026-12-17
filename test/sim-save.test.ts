/**
 * Whole-world save and restore (docs/sim-next-gen.md, increment 3): a simulated world written out as plain data
 * (`saveWorld`) and read back over the same add-ons (`restoreWorld`) is the same world - the same `worldDigest`,
 * the same next entity id - and a restored world runs on as a REOPENED one does (scripts load fresh over the saved
 * state, decision D10: script state is not saved, as on the device).
 */
import { describe, expect, it } from 'vitest';
import { OPTIONS, world } from './_sim-world-fixture.js';
import { worldDigest } from '../web/src/sim/core/digest.js';
import { restoreWorld, saveWorld, type WorldSave } from '../web/src/sim/core/save.js';
import type { Simulation } from '../web/src/sim/core/simulation.js';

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
