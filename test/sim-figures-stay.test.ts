/**
 * The simulator's `figures-stay` (sim/adapters/craftmatic/play.ts `figureStayBox`) judges a living figure against the
 * MODEL's footprint, not the placement's grid (FIG-13, 2026-12-30). The export widened 11377's grid to 55 blocks to
 * hold its box-art line-up 6-24 blocks east of the city, so the ten figures on the grass stood "inside the model's
 * box" and `play-100-0` passed while the user's phone showed Gandalf among the trees.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readAddon } from '../web/src/sim/pack/pack.js';
import { readCraftmaticPack, NO_MARGIN, type PlacementFacts, type Placed } from '../web/src/sim/adapters/craftmatic/pack-facts.js';
import { FIGURE_STAY_MARGIN, figureStayBox } from '../web/src/sim/adapters/craftmatic/play.js';

const at = (facts: PlacementFacts, sizePct = 100): Placed => ({
  anchor: { x: 0, y: 0, z: 0 }, corner: { x: 0, y: 0, z: 0 }, rotation: 0, sizePct,
  from: { x: 0, y: 0, z: 0 }, to: { x: facts.width - 1, y: facts.height - 1, z: facts.length - 1 },
});

describe('figures-stay judges the model footprint (FIG-13)', () => {
  it('reads the grid less its margin when the pack ships no colliders, grown by the stay margin at the placed size', () => {
    const facts = { id: 'x', label: 'x', itemId: 'x', width: 20, height: 5, length: 10, actors: [], sizes: [100], resizable: false, colliders: null, margin: { x0: 2, x1: 3, z0: 1, z1: 0 } } as PlacementFacts;
    expect(figureStayBox(facts, at(facts))).toEqual({ x0: 2 - FIGURE_STAY_MARGIN, z0: 1 - FIGURE_STAY_MARGIN, x1: 17 + FIGURE_STAY_MARGIN, z1: 10 + FIGURE_STAY_MARGIN });
    const big = figureStayBox({ ...facts, margin: NO_MARGIN }, at(facts, 200));
    expect(big).toEqual({ x0: -2 * FIGURE_STAY_MARGIN, z0: -2 * FIGURE_STAY_MARGIN, x1: 2 * (20 + FIGURE_STAY_MARGIN), z1: 2 * (10 + FIGURE_STAY_MARGIN) });
  });

  const PACK = 'C:/git/craftmatic/output/fav-all-c67d4c76/11377-the-lord-of-the-rings-minas-tirith.mcaddon';
  it.skipIf(!existsSync(PACK))('puts 11377\'s c67d4c76 line-up (x 36-53 on a 55-wide grid) outside the box, its two city figures inside', async () => {
    const addon = await readAddon(readFileSync(PACK), PACK);
    const pack = readCraftmaticPack(addon)!;
    const facts = pack.placement;
    expect(facts.width).toBe(55);
    const box = figureStayBox(facts, at(facts));
    // The model's colliders end near x 31: the box stops there plus the margin, far short of the grid's 55.
    expect(box.x1).toBeLessThan(36);
    const figures = facts.actors.filter(a => /_fig\d+$/.test(a.typeId));
    const off = figures.filter(f => f.x < box.x0 || f.x > box.x1 || f.z < box.z0 || f.z > box.z1);
    expect(off).toHaveLength(10);
  });
});
