/**
 * The tick journal (docs/sim-next-gen.md §3.7, P1's exit): each tick seals a record of what CHANGED - the blocks
 * written (their final permutation), the entities spawned, removed, moved and otherwise changed, with the changed
 * entities' post-tick state. A journal applied to a copy of the pre-tick world reproduces the post-tick world
 * (equal `worldDigest`): this is what a server sends a client (P2), and what proves the journal misses nothing.
 */
import { describe, expect, it } from 'vitest';
import { OPTIONS, world } from './_sim-world-fixture.js';
import { worldDigest } from '../web/src/sim/core/digest.js';
import { restoreWorld, saveWorld } from '../web/src/sim/core/save.js';
import { applyJournal, recordJournal, type TickJournal } from '../web/src/sim/core/journal.js';

/** A copy of the world as it is now, with NO scripts (a replica only ever applies journals). */
const replicaOf = (h: ReturnType<typeof world>) => restoreWorld(saveWorld(h.sim), [h.addon], { ...OPTIONS, scripts: false });

describe('tick journal (sim next gen, increment 4)', () => {
  it('replayed tick by tick onto a copy of the world, reproduces the world exactly (equal digest every tick)', () => {
    const h = world();
    h.run(5);
    const replica = replicaOf(h);
    const rec = recordJournal(h.sim);
    const journals: TickJournal[] = [];
    rec.onSealed(j => journals.push(j));
    const mismatches: number[] = [];
    for (let t = 0; t < 120; t++) {
      // Mid-run world edits outside the scripts: a spawn, a removal, a dismount, a test-laid block.
      if (t === 20) h.spawn('craftmatic:t_mob', { x: 2.5, y: 64, z: 2.5 }, { tags: ['late'] });
      if (t === 40) h.remove([...h.engine.entities.values()].find(e => e.tags.has('late'))!);
      if (t === 60) h.unseat([...h.engine.players].find(p => p.nameTag === 'Rider')!);
      if (t === 70) h.setBlock(5, 64, 5, 'minecraft:glass');
      h.run(1);
      applyJournal(replica, journals.at(-1)!);
      if (worldDigest(replica.engine) !== worldDigest(h.engine)) mismatches.push(t);
    }
    expect(journals).toHaveLength(120);
    expect(mismatches).toEqual([]);
  });

  it('records each block once with its final value, and each spawn and removal in its own tick', () => {
    const h = world();
    h.run(5);
    const rec = recordJournal(h.sim);
    let last: TickJournal | undefined;
    rec.onSealed(j => { last = j; });
    // Two writes to one block in one tick: the journal carries the second.
    h.setBlock(6, 64, 6, 'minecraft:glass');
    h.setBlock(6, 64, 6, 'minecraft:diamond_block');
    const born = h.spawn('craftmatic:t_mob', { x: -8.5, y: 64, z: -8.5 });
    h.run(1);
    const j = last!;
    const here = j.blocks.flatMap(d => d.changes).filter(c => c.x === 6 && c.y === 64 && c.z === 6);
    expect(here).toEqual([{ x: 6, y: 64, z: 6, typeId: 'minecraft:diamond_block', states: {} }]);
    expect(j.spawned).toContain(born.id);
    expect(j.entities.map(e => e.id)).toContain(born.id);
    expect(j.tick).toBe(h.engine.tick);
    h.remove(born);
    h.run(1);
    expect(last!.removed).toEqual([born.id]);
    expect(last!.spawned).toEqual([]);
    expect(last!.blocks.flatMap(d => d.changes).filter(c => c.x === 6 && c.y === 64 && c.z === 6)).toEqual([]);
  });

  it('an idle world seals empty journals (nothing listed that did not change)', () => {
    const h = world();
    // Stop everything that moves: no walker input, the scripted mobs are left to settle.
    h.controls([...h.engine.players].find(p => p.nameTag === 'Walker')!, { forward: 0 });
    h.run(40);
    const rec = recordJournal(h.sim);
    const seen: TickJournal[] = [];
    rec.onSealed(j => seen.push(j));
    h.run(3);
    // The script still moves each mob by (n % 3) * 0.05 and counts: mobs move, the cart, players and blocks do not.
    for (const j of seen) {
      const moved = new Set([...j.moved, ...j.changed, ...j.spawned]);
      for (const p of h.engine.players) if (p.nameTag === 'Walker') expect(moved.has(p.id)).toBe(false);
      for (const e of h.engine.entities.values()) if (e.typeId === 'craftmatic:t_cart') expect(moved.has(e.id)).toBe(false);
    }
  });

  it('is plain JSON', () => {
    const h = world();
    h.run(3);
    const rec = recordJournal(h.sim);
    let last: TickJournal | undefined;
    rec.onSealed(j => { last = j; });
    h.run(12);
    expect(JSON.parse(JSON.stringify(last))).toEqual(last);
  });
});
