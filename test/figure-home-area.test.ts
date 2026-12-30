/**
 * A figure's home AREA is the MODEL's footprint, not the placement's grid (FIG-16, 2026-12-30).
 *
 * The placement runtime wrote every figure's home area as the whole grid box. The grid holds everything the model
 * places - a parked vehicle (41395's bus, 42663's car, 60446's plane, 60380's car) and margins - so a figure that
 * lives on the ground strolled onto the grass up to its 7-block stroll radius away from the building: 60380's
 * figures 2.4-2.7 blocks past the drawn model, 60446's figure 2 to the plane's centre 2.3 blocks past the
 * colliders, and the simulator's `figures-stay` (the collider footprint + 2) failed 5 favourites at fac2f4f5.
 * The export now ships the collider footprint grown by `FIGURE_AREA_MARGIN` (`figureHomeArea`) and the runtime
 * turns and sizes it like any model point; the judge reads the same footprint (`colliderFootprint`).
 */
import { describe, expect, it } from 'vitest';
import { BlockGrid } from '@craft/schem/types.js';
import { colliderFootprint, encodeColliderRuns, figureHomeArea, type PlacementColliders } from '../web/src/engine/bedrock-placement-pack.js';
import { FIGURE_AREA_MARGIN } from '../web/src/engine/bedrock-figure-life.js';
import { FIGURE_STAY_MARGIN, figureStayBox } from '../web/src/sim/adapters/craftmatic/play.js';
import type { PlacementFacts, Placed } from '../web/src/sim/adapters/craftmatic/pack-facts.js';
import { host } from './_placement-host.js';

/** A 12 x 2 x 6 grid whose colliders (a 4 x 4 floor plate) fill only x 6..9, z 1..4: the rest is grid, not model. */
function building(): PlacementColliders {
  const g = new BlockGrid(12, 2, 6);
  for (let x = 6; x < 10; x++) for (let z = 1; z < 5; z++) g.set(x, 0, z, 'craftmatic:collider[lo=0,hi=4]');
  const runs = encodeColliderRuns(g, 'craftmatic:collider');
  return { width: 12, height: 2, length: 6, block: 'craftmatic:collider', loState: 'craftmatic:lo', hiState: 'craftmatic:hi', runs: runs.runs, keptCells: 0 };
}

const tile = { identifier: 'craftmatic:t0', dx: 0, dy: 0, dz: 0, width: 12, height: 2, length: 6, nonAir: 16 };
const spec = () => ({ stem: 'home_area', label: 'Home area', width: 12, height: 2, length: 6, tiles: [tile],
  actors: [
    // On the model's floor plate.
    { typeId: 'craftmatic:home_area_fig1', label: 'Figure 1', x: 7.5, y: 0.25, z: 2.5, yaw: 0 },
    // On the ground 1.5 blocks west of the plate: outside the footprint grown by the area margin.
    { typeId: 'craftmatic:home_area_fig2', label: 'Figure 2', x: 4.5, y: 0, z: 2.5, yaw: 0 },
  ],
  colliders: building(), settleTicks: 1, finalHoldTicks: 1 });

const homeOf = (h: ReturnType<typeof host>, typeId: string): { home: number[]; area: number[] } =>
  JSON.parse(String(h.spawned.find(s => s.typeId === typeId)!.entity.getDynamicProperty('craftmatic:fig')));

describe('a figure\'s home area is the model footprint (FIG-16)', () => {
  it('reads the footprint from the collider cells and grows it by the area margin', () => {
    expect(colliderFootprint(building())).toEqual({ x0: 6, z0: 1, x1: 10, z1: 5 });
    const m = FIGURE_AREA_MARGIN;
    expect(figureHomeArea(building())).toEqual({ x0: 6 - m, z0: 1 - m, x1: 10 + m, z1: 5 + m });
    // The walker's area lies inside the judge's box with room for the body and a step's overshoot.
    expect(FIGURE_AREA_MARGIN).toBeLessThan(FIGURE_STAY_MARGIN);
    const facts = { width: 12, height: 2, length: 6, colliders: building(), margin: { x0: 0, x1: 0, z0: 0, z1: 0 } } as unknown as PlacementFacts;
    const placed: Placed = { anchor: { x: 0, y: 0, z: 0 }, corner: { x: 0, y: 0, z: 0 }, rotation: 0, sizePct: 100, from: { x: 0, y: 0, z: 0 }, to: { x: 11, y: 1, z: 5 } };
    expect(figureStayBox(facts, placed)).toEqual({ x0: 6 - FIGURE_STAY_MARGIN, z0: 1 - FIGURE_STAY_MARGIN, x1: 10 + FIGURE_STAY_MARGIN, z1: 5 + FIGURE_STAY_MARGIN });
  });

  it('writes the footprint, not the 12 x 6 grid, as the home area at 100 percent, holding a home outside it', async () => {
    const h = host(spec());
    await h.open({ action: 'Pin corner at my feet' }, { canceled: true });
    h.stepAside();
    await h.open({ action: 'Place' }, { selection: 0 });
    await h.flush(2000);
    // The pin is the player's feet (100, 64, 200); the footprint x 6..10, z 1..5 grown by 1.
    const on = homeOf(h, 'craftmatic:home_area_fig1');
    expect(on.area).toEqual([105, 200, 111, 206]);
    // A home outside the footprint keeps its own cell in the area (else the runtime puts it home, outside, forever).
    const beside = homeOf(h, 'craftmatic:home_area_fig2');
    expect(beside.home[0]).toBeCloseTo(104.5);
    expect(beside.area).toEqual([104, 200, 111, 206]);
  });

  it('turns and sizes the footprint like every model point (200 percent, turned 90)', async () => {
    const h = host(spec());
    await h.open({ action: 'Pin corner at my feet' }, { canceled: true });
    h.stepAside();
    await h.open({ action: 'Rotate' }, { canceled: true });
    await h.open({ action: 'Size' }, { canceled: true });
    await h.open({ action: 'Size' }, { canceled: true });
    await h.open({ action: 'Place' }, { selection: 0 });
    await h.flush(4000);
    // Turned 90: model (x, z) -> (6 - z, x); the grown box x 5..11, z 0..6 -> x 0..6, z 5..11, doubled, from the pin.
    const on = homeOf(h, 'craftmatic:home_area_fig1');
    expect(on.area).toEqual([100, 210, 112, 222]);
    expect(on.home[0]).toBeCloseTo(107);
    expect(on.home[2]).toBeCloseTo(215);
  });
});
