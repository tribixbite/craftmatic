/**
 * Lift / carry / snap of piece groups (docs/sim-next-gen.md §3.10 D18-D20, increment 11; SIM-06).
 *
 * Inline fixtures pin the D19 snap judge - a group is placed on the build's lattice (20 LDU across, 8 up, quarter turns
 * about y) and ACCEPTED only where one of its connectors meets a free opposite one and none of its parts overlaps a
 * part already there; every refusal names its reason - the carry intents over a build site, and the D20 creation
 * written as an LDraw MPD the parser reads back. A 10261 Roller Coaster case lifts a real track piece and a coaster
 * end and snaps them back where they came from (skipped where the corpus is absent).
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLDrawDocument, type ParsedBrick } from '../web/src/engine/ldraw-parser.js';
import type { LdrawPartMesh, LdrawStud, Vec3 } from '../web/src/engine/ldraw-part-geometry.js';
import { createPartGeometryProvider } from '../web/src/engine/ldraw-part-geometry.js';
import { setLDrawRoot } from '../web/src/engine/ldraw-geometry.js';
import { snapsForPart } from '../web/src/viewer/ldraw/connector-match.js';
import { allPieceGroups, buildPieceGroupIndex, loadPieceGroupMeshes } from '../web/src/sim/adapters/craftmatic/piece-groups.js';
import {
  LATTICE_ACROSS_LDU, LATTICE_UP_LDU, cancelCarry, carriedGroup, connectorsOf, creationMpd, judgeSnap, liftGroup, newBuildSite,
  poseNear, posedBricks, snapBuild, snapCarried, type SnapPose,
} from '../web/src/sim/adapters/craftmatic/piece-snap.js';

const I = '1 0 0 0 1 0 0 0 1';
const ref = (part: string, x = 0, y = 0, z = 0, colour = 16, rot = I): string => `1 ${colour} ${x} ${y} ${z} ${rot} ${part}`;
const bricksOf = (...lines: string[]): ParsedBrick[] => parseLDrawDocument(lines.join('\n')).bricks;

/** The 12 triangles of a closed box (so the volume compiler fills it solid). */
function boxTriangles(min: Vec3, max: Vec3): LdrawPartMesh['triangles'] {
  const v = (k: number): Vec3 => [k & 1 ? max[0] : min[0], k & 2 ? max[1] : min[1], k & 4 ? max[2] : min[2]];
  const quads = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  return quads.flatMap(([a, b, c, d]) => [{ a: v(a!), b: v(b!), c: v(c!), color: 16 }, { a: v(a!), b: v(c!), c: v(d!), color: 16 }]);
}

/** A box mesh (part-local LDU) with top studs at the given (x, z) on its top face y = min.y. */
function mesh(id: string, min: Vec3, max: Vec3, studsXZ: ReadonlyArray<[number, number]> = [], description = 'Brick'): LdrawPartMesh {
  const studs: LdrawStud[] = studsXZ.map(([x, z]) => ({ center: [x, min[1], z], up: [0, -1, 0], radius: 6, height: 4 }));
  return { partId: id, resolvedAs: id, triangles: boxTriangles(min, max), studs, bounds: { min, max }, unresolvedRefs: [], description };
}
/** 2 x 4 brick 3001 (origin on its top face, body to +y), its eight studs. */
const BRICK_2X4 = mesh('3001', [-40, 0, -20], [40, 24, 20], [-30, -10, 10, 30].flatMap(x => [[x, -10], [x, 10]] as Array<[number, number]>));
/** 1 x 2 tile 3069b: no studs, and not in the attachment table. */
const TILE_1X2 = mesh('3069b', [-20, 0, -10], [20, 8, 10], [], 'Tile 1 x 2 with Groove');
const MESHES = new Map<string, LdrawPartMesh | null>([['3001.dat', BRICK_2X4], ['3069b.dat', TILE_1X2]]);

describe('piece snap: connectors of a placed part', () => {
  it('a 2 x 4 brick with no table entry has its eight studs (male) and eight anti-studs under them (female, derived)', () => {
    expect(snapsForPart('3001')).toEqual([]);
    const [b] = bricksOf(ref('3001.dat', 100, -24, 0));
    const c = connectorsOf(b!, BRICK_2X4, 0);
    expect(c.filter(s => s.g === 'M').map(s => [s.x, s.y, s.z]).sort()).toContainEqual([70, -24, -10]);
    expect(c.filter(s => s.g === 'M')).toHaveLength(8);
    expect(c.filter(s => s.g === 'F' && s.basis === 'derived-antistud').map(s => s.y)).toEqual(Array(8).fill(0));
  });

  it('a stud GROUP primitive (stug-2x1) is recorded as the part\'s groupStuds, its connectors, never as drawn studs', async () => {
    // A track-like end: one drawn stud and a 2 x 1 stud group turned a quarter about y, both on the part's top.
    const doc = parseLDrawDocument([
      '0 FILE main.ldr', ref('end.dat'),
      '0 FILE end.dat', '0 Track end', '0 !LDRAW_ORG Unofficial_Part', '4 16 -20 0 -20 20 0 -20 20 24 20 -20 24 20',
      `1 16 0 0 0 ${I} stud.dat`, '1 16 40 0 0 0 0 1 0 1 0 -1 0 0 stug-2x1.dat',
      '0 FILE stug-2x1.dat', '0 Stud Group  2 x  1', '0 !LDRAW_ORG Unofficial_Part', `1 16 0 0 10 ${I} stud.dat`, `1 16 0 0 -10 ${I} stud.dat`,
    ].join('\n'));
    const m = (await createPartGeometryProvider({ document: doc }).getPartMesh('end.dat'))!;
    expect(m.studs.map(s => s.center)).toEqual([[0, 0, 0]]);
    expect(m.groupStuds?.map(s => s.center.map(v => Math.round(v)))).toEqual([[50, 0, 0], [30, 0, 0]]);
    const c = connectorsOf(doc.bricks[0]!, m, 0);
    expect(c.filter(s => s.g === 'M').map(s => s.x)).toEqual([0, 50, 30]);
  });

  it('a part in the attachment table keeps its table connectors', () => {
    const [b] = bricksOf(ref('3003.dat'));
    const c = connectorsOf(b!, null, 0);
    expect(c.length).toBe(snapsForPart('3003').length);
    expect(c.every(s => s.basis === 'table')).toBe(true);
  });
});

describe('piece snap: the D19 judge', () => {
  const base = bricksOf(ref('3001.dat'));
  const build = snapBuild(base, MESHES, { anchor: [-30, 0, -10] });
  const group = carriedGroup('top', bricksOf(ref('3001.dat')), MESHES);
  const at = (cell: [number, number, number], turns: SnapPose['turns'] = 0): SnapPose => ({ cell, turns });

  it('the lattice: a pose puts the group pivot at the anchor plus whole steps of 20 / 8 LDU', () => {
    expect([LATTICE_ACROSS_LDU, LATTICE_UP_LDU]).toEqual([20, 8]);
    // The pivot is the group's first vertical connector: the stud at (-30, 0, -10) of the brick at the origin.
    expect(group.pivot).toEqual([-30, 0, -10]);
    const moved = posedBricks(group, build, at([1, -3, 0]));
    expect([moved[0]!.x, moved[0]!.y, moved[0]!.z]).toEqual([20, -24, 0]);
    expect(poseNear(build, group, [-9, -25, -11], 0)).toEqual(at([1, -3, 0]));
  });

  it('ACCEPTS a brick stacked on the studs, straight, overhanging by one stud and turned a quarter', () => {
    for (const pose of [at([0, -3, 0]), at([1, -3, 0]), at([1, -3, 0], 1)]) {
      const v = judgeSnap(build, group, pose);
      expect(v.ok, JSON.stringify(v)).toBe(true);
      if (v.ok) expect(v.joints.length).toBeGreaterThan(0);
    }
  });

  it('REFUSES a brick in mid-air: no connector met', () => {
    const v = judgeSnap(build, group, at([0, -6, 0]));
    expect(v).toMatchObject({ ok: false, reason: 'no-connector-met' });
  });

  it('REFUSES a brick inside the one already there, naming the part it overlaps', () => {
    const v = judgeSnap(build, group, at([0, 0, 0]));
    expect(v).toMatchObject({ ok: false, reason: 'overlap', buildPart: { index: 0, part: '3001.dat' } });
    if (!v.ok) expect(v.message).toMatch(/3001/);
  });

  it('REFUSES a group without connectors: it cannot be judged, and says which part', () => {
    const tile = carriedGroup('tile', bricksOf(ref('3069b.dat', 0, -8, 0)), MESHES);
    const v = judgeSnap(build, tile, { cell: [0, 0, 0], turns: 0 });
    expect(v).toMatchObject({ ok: false, reason: 'no-connectors', parts: ['3069b.dat'] });
  });

  it('a stud already under another part is not free: it cannot take a second joint', () => {
    const stacked = snapBuild(bricksOf(ref('3001.dat'), ref('3001.dat', 0, -24, 0)), MESHES, { anchor: [-30, 0, -10] });
    expect(stacked.occupied.size).toBeGreaterThan(0);
    // Every stud of the lower brick is taken by the upper brick's anti-studs.
    const lowerStuds = stacked.snaps.map((s, i) => [s, i] as const).filter(([s]) => s.piece === 0 && s.g === 'M');
    expect(lowerStuds.every(([, i]) => stacked.occupied.has(i))).toBe(true);
  });
});

describe('piece snap: carry intents over a build site', () => {
  it('lift -> carried -> a refused snap keeps it carried -> an accepted snap places it; cancel puts a lift back', () => {
    const doc = parseLDrawDocument([
      '0 FILE main.ldr', ref('base.ldr'), ref('tower.ldr', 0, -24, 0),
      '0 FILE base.ldr', ref('3001.dat'),
      '0 FILE tower.ldr', ref('3001.dat'), ref('3001.dat', 0, -24, 0),
    ].join('\n'));
    const index = buildPieceGroupIndex({ bricks: doc.bricks, document: doc }, { meshes: MESHES });
    const tower = allPieceGroups(index).find(g => g.label === 'tower')!;
    let site = newBuildSite('fixture', doc.bricks, index, MESHES);
    site = liftGroup(site, tower.id);
    expect(site.carried?.group.label).toBe('tower');
    expect(site.bricks).toHaveLength(1);
    expect(cancelCarry(site).bricks).toHaveLength(3);

    const anchor = site.build.anchor;
    expect(anchor).toEqual([-30, 0, -10]);
    const refused = snapCarried(site, { cell: [0, -10, 0], turns: 0 });
    expect(refused.verdict).toMatchObject({ ok: false, reason: 'no-connector-met' });
    expect(refused.site.carried).toBeDefined();
    const placed = snapCarried(refused.site, { cell: [0, -3, 0], turns: 2 });
    expect(placed.verdict.ok).toBe(true);
    expect(placed.site.carried).toBeUndefined();
    expect(placed.site.bricks).toHaveLength(3);
    expect(placed.site.placed.map(p => p.label)).toEqual(['tower']);
    expect(placed.site.journal.map(e => e.intent)).toEqual(['lift', 'snap', 'snap']);
  });
});

describe('piece snap: a source group put back home is not re-judged against the source\'s own overlaps', () => {
  it('home: accepted though it sat a plate (8 LDU) into its neighbour in the source; one stud along: refused for the overlap', () => {
    // The source: a base brick, a "wheel" brick sunk a plate into it (as 10261's tyre sits in its car base), and on
    // top of it the group to lift. The sunk pair is the source's; put back home, the group is accepted.
    const doc = parseLDrawDocument([
      '0 FILE main.ldr', ref('base.ldr'), ref('top.ldr'),
      '0 FILE base.ldr', ref('3001.dat'),
      '0 FILE top.ldr', ref('3001.dat', 0, -16, 0), ref('3001.dat', 0, -40, 0),
    ].join('\n'));
    const index = buildPieceGroupIndex({ bricks: doc.bricks, document: doc }, { meshes: MESHES });
    const top = allPieceGroups(index).find(g => g.label === 'top')!;
    const site = liftGroup(newBuildSite('home', doc.bricks, index, MESHES), top.id);
    const group = site.carried!.group;
    const home = poseNear(site.build, group, group.pivot, 0);
    // The sunk brick's anti-studs are 8 LDU under the base's studs: within the 8 LDU tolerance, so they meet.
    const atHome = judgeSnap(site.build, group, home);
    expect(atHome.ok, JSON.stringify(atHome)).toBe(true);
    expect(judgeSnap(site.build, group, { ...home, cell: [home.cell[0] + 1, home.cell[1], home.cell[2]] })).toMatchObject({ ok: false, reason: 'overlap' });
    // The same parts judged as a group from elsewhere (not lifted from this source): refused at the same pose.
    const stranger = carriedGroup('stranger', group.bricks, MESHES);
    expect(judgeSnap(site.build, stranger, home)).toMatchObject({ ok: false, reason: 'overlap' });
  });
});

describe('piece snap: a creation is a new source (D20)', () => {
  it('writes each placed group as an MPD section that the parser reads back with the same parts', () => {
    const groups = [
      { label: 'Tower 1', bricks: bricksOf(ref('3001.dat', 0, -24, 0, 4), ref('3001.dat', 20, -48, 0, 0x2ff8800, '0 0 1 0 1 0 -1 0 0')) },
      { label: 'Base', bricks: bricksOf(ref('3069b.dat', -10, 0, 0.5, 15)) },
    ];
    const text = creationMpd('My build', groups);
    const doc = parseLDrawDocument(text);
    const want = groups.flatMap(g => g.bricks);
    expect(doc.bricks.map(b => [b.part, b.color, b.x, b.y, b.z, b.rot])).toEqual(want.map(b => [b.part, b.color, b.x, b.y, b.z, b.rot ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]]));
    const index = buildPieceGroupIndex({ bricks: doc.bricks, document: doc });
    expect(index.groups.map(g => [g.label, g.partCount])).toEqual([['tower_1', 2], ['base', 1]]);
  });
});

// ─── 10261 Roller Coaster (first-pick MPD; skipped where the corpus is absent) ─────────────────────
const LDRAW_ROOT = 'C:/git/clego/extracted/studio_release/app/ldraw';
const MPD_10261 = 'C:/git/clego/lego_sets/LDR/10261 Roller Coaster.mpd';

describe.skipIf(!existsSync(LDRAW_ROOT) || !existsSync(MPD_10261))('piece snap: 10261 Roller Coaster', () => {
  it('a lifted track piece and a coaster end snap back where they were, and are refused a plate higher or inside the set', async () => {
    setLDrawRoot(LDRAW_ROOT);
    const doc = parseLDrawDocument(readFileSync(MPD_10261, 'utf8'));
    const meshes = await loadPieceGroupMeshes(doc.bricks, createPartGeometryProvider({ document: doc }));
    const index = buildPieceGroupIndex({ bricks: doc.bricks, document: doc }, { meshes });
    const groups = allPieceGroups(index);
    const track = groups.find(g => g.source.kind === 'track-piece')!;
    const end = groups.filter(g => /coasterend/.test(g.label)).sort((a, b) => b.partCount - a.partCount)[0]!;
    for (const g of [track, end]) {
      let site = newBuildSite('10261', doc.bricks, index, meshes);
      site = liftGroup(site, g.id);
      const carried = site.carried!;
      // Back where it came from: the pose whose pivot is the group's own original pivot.
      const back = poseNear(site.build, carried.group, carried.group.pivot, 0);
      const home = judgeSnap(site.build, carried.group, back);
      expect(home.ok, `${g.label}: ${JSON.stringify(home).slice(0, 400)}`).toBe(true);
      // A plate higher: nothing it stands on reaches its anti-studs.
      const up = judgeSnap(site.build, carried.group, { ...back, cell: [back.cell[0], back.cell[1] - 1, back.cell[2]] });
      expect(up.ok, `${g.label} up: ${JSON.stringify(up).slice(0, 300)}`).toBe(false);
      // Into the middle of what is left of the set.
      const rest = site.bricks;
      const mid = rest[rest.length >> 1]!;
      const inside = judgeSnap(site.build, carried.group, poseNear(site.build, carried.group, [mid.x, mid.y, mid.z], 0));
      expect(inside).toMatchObject({ ok: false, reason: 'overlap' });
    }
  }, 180_000);
});
