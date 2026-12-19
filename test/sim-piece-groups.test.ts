/**
 * The piece-group index (docs/sim-next-gen.md §3.10 D17, increment 10; SIM-06): the sub-assemblies a child can lift
 * out of a set. Inline fixtures pin each boundary kind - MPD sub-model instances (nested, a wrapper opened, an
 * embedded part and a shortcut that are NOT groups), LXFML sub-builds and groups (through the real LXF parser), coaster
 * track pieces, and the guessed connectivity fallback of a flat model - and two real favourites pin the corpus shape.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLDrawDocument, type ParsedBrick } from '../web/src/engine/ldraw-parser.js';
import {
  applyMeasuredBound, buildLxfPlacements, lxfmlTextOf, parseLxfWithDiagnostics, validateElementRow, validateMeasuredAlign,
  validatePartAlign, validatePrintRow, validateTable,
  ELEMENT_MAP_URL, MEASURED_ALIGN_URL, PART_MAP_URL, PRINT_MAP_URL, type LxfParseOptions,
} from '../web/src/engine/lxf-parser.js';
import type { LdrawPartMesh, Vec3 } from '../web/src/engine/ldraw-part-geometry.js';
import { createPartGeometryProvider } from '../web/src/engine/ldraw-part-geometry.js';
import { setLDrawRoot } from '../web/src/engine/ldraw-geometry.js';
import { isTrackPart } from '../web/src/engine/coaster-track.js';
import {
  allPieceGroups, buildPieceGroupIndex, loadPieceGroupMeshes, pieceGroupStats, type PieceGroup,
} from '../web/src/sim/adapters/craftmatic/piece-groups.js';

const I = '1 0 0 0 1 0 0 0 1';
/** A type-1 line at (x, y, z), identity rotation. */
const ref = (part: string, x = 0, y = 0, z = 0, colour = 16): string => `1 ${colour} ${x} ${y} ${z} ${I} ${part}`;

/**
 * main.ldr places ONE model.ldr (the wrapper), which places two towers, a car and a loose brick. A tower holds a
 * window sub-model and two bricks; the car holds an embedded PART (`9999 - 3001x.dat`, `!LDRAW_ORG Unofficial_Part`),
 * a shortcut and a Studio `IsSubModel False` assembly (each expanded by the parser into two parts) and a coaster track
 * piece.
 */
const MPD = [
  '0 FILE main.ldr', '0 Main', ref('model.ldr'),
  '0 FILE model.ldr', '0 Model', ref('tower.ldr', 0), ref('tower.ldr', 400), ref('car.ldr', 0, 0, 400), ref('3001.dat', 800, 0, 0),
  '0 FILE tower.ldr', '0 Tower', ref('window.ldr', 0, -48, 0), ref('3001.dat'), ref('3001.dat', 0, -24, 0),
  '0 FILE window.ldr', '0 Window', ref('60592.dat'), ref('60601.dat'),
  '0 FILE car.ldr', '0 Car', ref('9999 - 3001x.dat'), ref('hinge-shortcut.dat', 0, -24, 0), ref('26561.dat', 0, 40, 0), ref('970c00.dat', 0, -60, 0),
  '0 FILE 9999 - 3001x.dat', '0 Brick 2 x 4 stub', '0 !LDRAW_ORG Unofficial_Part', '4 16 0 0 0 1 0 0 1 0 1 0 0 1',
  '0 FILE hinge-shortcut.dat', '0 Hinge assembly', '0 !LDRAW_ORG Unofficial_Shortcut', ref('2429.dat'), ref('2430.dat', 0, -8, 0),
  // A Studio part-level assembly: `IsSubModel False` without `IsAssembly False`, so the parser expands it.
  '0 FILE 970c00.dat', '0 Hips and Legs', '0 Name: 970c00', '0 IsSubModel False', ref('3815.dat'), ref('3816.dat', 0, 12, 0),
].join('\n');

/** A synthetic mesh: a box of the given bounds (part-local LDU), with an optional description. */
function boxMesh(id: string, min: Vec3, max: Vec3, description = 'Brick'): LdrawPartMesh {
  return {
    partId: id, resolvedAs: id, triangles: [{ a: min, b: max, c: [min[0], max[1], min[2]], color: 16 }], studs: [],
    bounds: { min, max }, unresolvedRefs: [], description,
  };
}

const byLabel = (groups: readonly PieceGroup[], label: string): PieceGroup => {
  const g = groups.find(x => x.label === label);
  if (!g) throw new Error(`no group "${label}" among ${groups.map(x => x.label).join(', ')}`);
  return g;
};

describe('piece groups: an MPD with nested sub-models', () => {
  const doc = parseLDrawDocument(MPD);
  const index = buildPieceGroupIndex({ bricks: doc.bricks, document: doc });

  it('carries each sub-model INSTANCE on its placements (sourceInstance), and none on a flat file', () => {
    const towers = doc.bricks.filter(b => b.sourcePath?.includes('tower.ldr'));
    expect(new Set(towers.map(b => b.sourceInstance?.slice(0, 2).join(','))).size).toBe(2);
    expect(parseLDrawDocument(ref('3001.dat')).bricks[0]!.sourceInstance).toBeUndefined();
  });

  it('opens the lone wrapper sub-model and indexes the two tower instances, the car and its track piece', () => {
    expect(index.sourceKind).toBe('mpd');
    expect(index.unwrapped).toEqual(['model.ldr@0']);
    expect(index.groups.map(g => g.label)).toEqual(['tower #1', 'tower #2', 'car']);
    const [t1, t2] = [byLabel(index.groups, 'tower #1'), byLabel(index.groups, 'tower #2')];
    expect(t1.partCount).toBe(4);
    expect(t2.partCount).toBe(4);
    expect(t1.partIndices.some(i => t2.partIndices.includes(i))).toBe(false);
    // The window is a child of each tower; a tower's indices include its child's.
    expect(t1.children.map(c => c.label)).toEqual(['window']);
    expect(t1.children[0]!.partIndices.every(i => t1.partIndices.includes(i))).toBe(true);
    expect(t1.source).toEqual({ kind: 'mpd-section', path: 'model.ldr@0/tower.ldr@0' });
    expect(t2.source.path).toBe('model.ldr@0/tower.ldr@1');
    expect(t1.guessed).toBe(false);
  });

  it('an embedded part, a shortcut and a Studio part assembly are parts of the car, not groups; the track piece is its child', () => {
    expect(isTrackPart('26561.dat')).toBe(true);
    const car = byLabel(index.groups, 'car');
    // 9999 - 3001x (one terminal part) + the shortcut's two parts + the track piece + the hips-and-legs' two parts.
    expect(car.partCount).toBe(6);
    expect(car.children.map(c => [c.source.kind, c.role, c.partCount])).toEqual([['track-piece', 'track', 1]]);
    expect(allPieceGroups(index).some(g => /3001x|shortcut|970c00/.test(g.source.path))).toBe(false);
  });

  it('the wrapper\'s loose brick is ungrouped without meshes, and a guessed piece with them', () => {
    const loose = doc.bricks.findIndex(b => b.x === 800);
    expect(index.ungrouped).toEqual([loose]);
    const meshes = new Map(doc.bricks.map(b => [b.part, boxMesh(b.part, [-40, 0, -20], [40, 24, 20])] as const));
    const withMeshes = buildPieceGroupIndex({ bricks: doc.bricks, document: doc }, { meshes });
    expect(withMeshes.ungrouped).toEqual([]);
    const guessed = withMeshes.groups.filter(g => g.guessed);
    expect(guessed.map(g => [g.source.kind, g.partIndices])).toEqual([['connectivity', [loose]]]);
    const stats = pieceGroupStats(withMeshes);
    expect(stats.sourceTopLevel).toBe(3);
    expect(stats.sourceCoverage).toBeCloseTo((doc.bricks.length - 1) / doc.bricks.length, 6);
  });
});

describe('piece groups: a flat model falls back to guessed connectivity', () => {
  it('splits touching and separate bricks into connected pieces, every one flagged guessed', () => {
    const bricks: ParsedBrick[] = parseLDrawDocument([
      ref('3001.dat', 0, 0, 0), ref('3001.dat', 0, -24, 0), ref('3001.dat', 0, -48, 0), ref('3001.dat', 2000, 0, 0),
    ].join('\n')).bricks;
    const meshes = new Map([['3001.dat', boxMesh('3001', [-40, 0, -20], [40, 24, 20])]]);
    const index = buildPieceGroupIndex({ bricks }, { meshes });
    expect(index.sourceKind).toBe('flat');
    expect(index.groups.map(g => [g.label, g.source.kind, g.partIndices, g.guessed])).toEqual([
      ['Main body', 'connectivity', [0, 1, 2], true],
      ['Piece 2', 'connectivity', [3], true],
    ]);
    expect(pieceGroupStats(index).sourceCoverage).toBe(0);
  });

  it('a figure (torso + head) is its own guessed group, split out before the connectivity pass', () => {
    const bricks: ParsedBrick[] = parseLDrawDocument([
      ref('3001.dat', 0, 24, 0), ref('973.dat', 0, -32, 0), ref('3626b.dat', 0, -56, 0),
    ].join('\n')).bricks;
    const meshes = new Map([
      ['3001.dat', boxMesh('3001', [-40, 0, -20], [40, 24, 20])],
      ['973.dat', boxMesh('973', [-20, 0, -10], [20, 32, 10], 'Minifig Torso')],
      ['3626b.dat', boxMesh('3626b', [-12, -24, -12], [12, 0, 12], 'Minifig Head')],
    ]);
    const index = buildPieceGroupIndex({ bricks }, { meshes });
    const figure = index.groups.find(g => g.source.kind === 'figure');
    expect(figure?.role).toBe('figure');
    expect(figure?.guessed).toBe(true);
    expect(figure?.partIndices).toEqual([1, 2]);
    expect(index.groups.find(g => g.source.kind === 'connectivity')?.partIndices).toEqual([0]);
  });
});

/** Alignment tables read from the shipped assets (as test/byom-import.test.ts), so no test waits on fetch. */
const publicJson = (f: string): unknown => JSON.parse(readFileSync(`web/public/${f}`, 'utf-8'));
const SHIPPED_TABLES: LxfParseOptions['loaders'] = {
  partMap: async () => validateTable(publicJson('ldd-part-map.json'), PART_MAP_URL, validatePartAlign),
  measured: async () => applyMeasuredBound(validateTable(publicJson('ldd-measured-align.json'), MEASURED_ALIGN_URL, validateMeasuredAlign)),
  printMap: async () => validateTable(publicJson('ldd-print-map.json'), PRINT_MAP_URL, validatePrintRow),
  elementMap: async () => validateTable(publicJson('ldd-element-map.json'), ELEMENT_MAP_URL, validateElementRow),
};
const BONE = '1,0,0,0,1,0,0,0,1';
const brickXml = (ref: string, uuid: string, x: number): string =>
  `<Brick refID="${ref}" uuid="${uuid}" designID="3001"><Part refID="${ref}" designID="3001" materials="21,0"><Bone refID="${ref}" transformation="${BONE},${x},0,0"/></Part></Brick>`;
const BRICKS = '<Bricks>' + [0, 1, 2, 3, 4].map(i => brickXml(String(i), `u-${i}`, i * 0.8)).join('') + '</Bricks>';
const enc = (s: string): ArrayBuffer => new TextEncoder().encode(s).buffer as ArrayBuffer;

describe('piece groups: LXFML sub-builds and groups', () => {
  it('the LXF parser carries each placement\'s <Brick> identity (sourceRef: refID, else uuid)', () => {
    const table = validateTable({ 3001: ['3001.dat', 0, 0, 0, 0, 1, 0, 0] }, PART_MAP_URL, validatePartAlign);
    const measured = validateTable({}, MEASURED_ALIGN_URL, validateMeasuredAlign);
    const rec = { designID: '3001', materialId: 21, transformation: `${BONE},0,0,0`, boneCount: 1 };
    const { bricks } = buildLxfPlacements([{ ...rec, brickRef: '7' }, rec], table, measured);
    expect(bricks.map(b => b.sourceRef)).toEqual(['7', undefined]);
  });

  it('nests sub-builds as the instructions nest; an <In> outside every sub-build is left to the remainder', async () => {
    const xml = `<LXFML versionMajor="5" versionMinor="0">${BRICKS}<BuildingInstructions><BuildingInstruction><Steps>`
      + '<Step><SubBuild name="Tower"><Step><In brickRef="0"/><In brickRef="1"/>'
      + '<SubBuild name="Flag"><Step><In brickRef="u-2"/></Step></SubBuild></Step></SubBuild>'
      + '<SubBuild name="Figure1"><Step><In brickRef="3"/><In brickRef="0"/></Step></SubBuild>'
      + '<In brickRef="4"/></Step></Steps></BuildingInstruction></BuildingInstructions></LXFML>';
    const { bricks } = await parseLxfWithDiagnostics(enc(xml), { loaders: SHIPPED_TABLES });
    expect(bricks.map(b => b.sourceRef)).toEqual(['0', '1', '2', '3', '4']);
    expect(await lxfmlTextOf(enc(xml))).toBe(xml);
    const index = buildPieceGroupIndex({ bricks, lxfml: xml });
    expect(index.sourceKind).toBe('lxfml');
    expect(index.groups.map(g => [g.label, g.source.kind, g.partIndices])).toEqual([
      ['Tower', 'lxfml-subbuild', [0, 1, 2]],
      // brick 0 was claimed by Tower first: a brick belongs to the first sub-build that names it.
      ['Figure1', 'lxfml-subbuild', [3]],
    ]);
    expect(index.groups[0]!.children.map(c => [c.label, c.source.path, c.partIndices])).toEqual([['Flag', 'Tower/Flag', [2]]]);
    expect(index.ungrouped).toEqual([4]);
  });

  it('without sub-builds, <GroupSystems> groups are the boundaries (brickRefs or nested <Brick brickRef> members)', async () => {
    const xml = `<LXFML versionMajor="5" versionMinor="0">${BRICKS}<GroupSystems><BrickGroupSystem name="sel">`
      + '<Group refID="0" name="Wall" brickRefs="0,1"><Group refID="1" name="Door"><Brick brickRef="u-1"/></Group></Group>'
      + '<Group refID="2" name="Empty" transformation="1,0,0,0,1,0,0,0,1,0,0,0"/>'
      + '<Group refID="3" name="Roof" brickRefs="2,3"/></BrickGroupSystem></GroupSystems></LXFML>';
    const { bricks } = await parseLxfWithDiagnostics(enc(xml), { loaders: SHIPPED_TABLES });
    const index = buildPieceGroupIndex({ bricks, lxfml: xml });
    // The empty posing group is dropped; Door's member was claimed by Wall's brickRefs first.
    expect(index.groups.map(g => [g.label, g.source.kind, g.partIndices])).toEqual([
      ['Wall', 'lxfml-group', [0, 1]],
      ['Roof', 'lxfml-group', [2, 3]],
    ]);
    expect(index.ungrouped).toEqual([4]);
  });
});

// ─── Real favourites (skipped where the corpus is absent, e.g. CI) ───────────
const LDRAW_ROOT = 'C:/git/clego/extracted/studio_release/app/ldraw';
/** 10261's first pick (`firstPickSource`): an MPD that wraps the model in one `coaster.ldr`. */
const MPD_10261 = 'C:/git/clego/lego_sets/LDR/10261 Roller Coaster.mpd';
/** The original DBIX LXFML 76417's DbixConvV3 first pick was converted from (the conversion is flat). */
const LXFML_76417 = 'C:/git/clego/lego_sets/DBIX_LXFML/76417.lxfml';

describe.skipIf(!existsSync(LDRAW_ROOT) || !existsSync(MPD_10261))('piece groups: 10261 Roller Coaster (first-pick MPD)', () => {
  it('opens the coaster wrapper; the two coaster ends are the largest source groups; 44 track pieces; figures are their own groups', async () => {
    setLDrawRoot(LDRAW_ROOT);
    const doc = parseLDrawDocument(readFileSync(MPD_10261, 'utf8'));
    const meshes = await loadPieceGroupMeshes(doc.bricks, createPartGeometryProvider({ document: doc }));
    const index = buildPieceGroupIndex({ bricks: doc.bricks, document: doc }, { meshes });
    expect(index.sourceKind).toBe('mpd');
    expect(index.unwrapped).toEqual(['10261 - coaster.ldr@0']);
    const stats = pieceGroupStats(index);
    expect(stats.parts).toBe(4209);
    expect(stats.trackPieces).toBe(44);
    expect(stats.sourceTopLevel).toBe(19);
    expect(stats.sourceCoverage).toBeGreaterThan(0.99);
    const top = index.groups.filter(g => !g.guessed && g.source.kind === 'mpd-section').sort((a, b) => b.partCount - a.partCount);
    expect(top.slice(0, 2).map(g => g.label).sort()).toEqual(['coasterend1', 'coasterend2']);
    expect(index.ungrouped).toEqual([]);
    expect(allPieceGroups(index).filter(g => g.role === 'figure').length).toBeGreaterThanOrEqual(6);
  }, 120_000);
});

describe.skipIf(!existsSync(LXFML_76417))('piece groups: 76417 Gringotts (original DBIX LXFML)', () => {
  it('the instruction tree gives Gringotts, Rock_Part and Dragon under the Path wrapper, covering 98 % of the parts', async () => {
    const xml = readFileSync(LXFML_76417, 'utf8');
    const { bricks } = await parseLxfWithDiagnostics(enc(xml), { loaders: SHIPPED_TABLES });
    const index = buildPieceGroupIndex({ bricks, lxfml: xml });
    expect(index.unwrapped).toEqual(['Path']);
    const source = index.groups.filter(g => g.source.kind === 'lxfml-subbuild').map(g => g.label);
    expect(source).toEqual(expect.arrayContaining(['Gringotts', 'Rock_Part', 'Dragon']));
    expect(pieceGroupStats(index).sourceCoverage).toBeGreaterThan(0.95);
  }, 60_000);
});
