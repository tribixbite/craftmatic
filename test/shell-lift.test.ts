import { describe, expect, it } from 'vitest';
import { LEGO_SHELL_QUALITY, SHELL_FRAME, splitStaticShell } from '../web/src/engine/bedrock-building-shell.js';
import { compileLdrawEntityGeometry } from '../web/src/engine/ldraw-entity-compiler.js';
import { createPartGeometryProvider } from '../web/src/engine/ldraw-part-geometry.js';
import type { ParsedBrick } from '../web/src/engine/ldraw-parser.js';
import { liftFromShell, openShellForLifts, shellChunkDrawnSignature } from '../web/src/engine/shell-lift.js';

/** A closed box's six quads (LDraw type-4 lines), colour 16. */
const box6 = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): string[] => {
  const q = (...p: number[][]): string => `4 16 ${p.map(v => v.join(' ')).join(' ')}`;
  return [
    q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]), q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]),
    q([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]), q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]),
    q([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]), q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]),
  ];
};
const LIBRARY: Record<string, string> = {
  // A 1x1 brick without studs (20 x 24 x 20, origin at its top), so the test is about cubes, not stud facets.
  'b11': ['0 Test Brick 1 x 1', ...box6(-10, 10, -24, 0, -10, 10)].join('\n'),
  // A 1x1 tile (20 x 8 x 20), sunk flush into a brick's top: a different-colour pair on one plane.
  't11': ['0 Test Tile 1 x 1', ...box6(-10, 10, -8, 0, -10, 10)].join('\n'),
};
const provider = () => createPartGeometryProvider({ fetchPartText: async id => LIBRARY[id.replace(/^.*\//, '')] ?? null });

/**
 * A row of 120 bricks along x (2,400 LDU, ~45 blocks: several 13-block lattice cells), alternating blue and green so
 * no two merge across a cell, and a red tile sunk into brick 110's top (its top face on the brick's).
 */
const row = (): ParsedBrick[] => {
  const bricks: ParsedBrick[] = Array.from({ length: 120 }, (_, i) => ({ part: 'b11.dat', color: i % 2 ? 1 : 2, x: i * 20, y: 0, z: 0 }));
  bricks.push({ part: 't11.dat', color: 4, x: 110 * 20, y: -16, z: 0 });
  return bricks;
};
const options = () => ({
  frame: [...SHELL_FRAME], wholeModel: true, partGeometry: provider(), quality: LEGO_SHELL_QUALITY.balanced, originAboveModel: true,
});

describe('lifting a piece group re-makes only the chunks it changed (SIM-06 lift-chunks)', () => {
  it('replaces the changed chunk, leaves the others as shipped, and draws what a whole re-compile draws', async () => {
    const { state } = await openShellForLifts('row', 'prop', row(), options());
    expect(state.chunks.size).toBeGreaterThanOrEqual(3);
    const before = new Map([...state.chunks].map(([id, c]) => [id, JSON.stringify(c.geo.value)]));
    // Lift brick 112: it sits in the same chunk as the sunk tile at the row's far end.
    const keep = row().filter((_, i) => i !== 112);
    const lift = await liftFromShell(state, keep);
    expect(lift.changed).toHaveLength(1);
    expect(lift.removed).toEqual([]);
    expect(lift.added).toEqual([]);
    const [changed] = lift.changed;
    // Every other chunk is the shipped one, unchanged.
    for (const [id, json] of before) if (id !== changed) expect(JSON.stringify(lift.state.chunks.get(id)!.geo.value)).toBe(json);
    // The re-made chunk was separated on its own: the tile's face and the brick's are pushed apart.
    expect(lift.coplanar[changed!]!.pairsFound).toBeGreaterThan(0);
    expect(lift.coplanar[changed!]!.pairsLeft).toBe(0);
    // And every chunk draws what the whole shell re-compiled (same plan, same frame, its own coplanar pass) draws.
    const whole = await compileLdrawEntityGeometry('row', 'prop', keep, {
      ...options(), grainPlan: state.plan, originLdu: state.originLdu, originLiftBlocks: state.originLiftBlocks,
    });
    const reference = new Map(splitStaticShell('row', whole).chunks.map(c => [c.id, shellChunkDrawnSignature(c)]));
    expect([...lift.state.chunks.keys()].sort()).toEqual([...reference.keys()].sort());
    for (const [id, c] of lift.state.chunks) expect(shellChunkDrawnSignature(c)).toBe(reference.get(id));
  });

  it('drops a chunk left empty and lifts again from the returned state', async () => {
    const { state } = await openShellForLifts('row', 'prop', row(), options());
    // The first ten bricks: the row's first cell (~13 blocks = ~690 LDU = ~34 bricks) keeps the rest of its bricks.
    const first = await liftFromShell(state, row().filter((_, i) => i >= 10));
    expect(first.changed).toHaveLength(1);
    // Then everything up to brick 60: the first cell empties.
    const second = await liftFromShell(first.state, row().filter((_, i) => i >= 60));
    expect(second.removed.length).toBeGreaterThanOrEqual(1);
    for (const id of second.removed) expect(second.state.chunks.has(id)).toBe(false);
    expect(second.state.bricks).toHaveLength(61);
  });
});
