/**
 * What lifting ONE piece group out of a placed set costs today (docs/sim-next-gen.md §3.10 D18, increment 11; SIM-06).
 *
 * D18 says disassembly removes the group's parts from the placed shell (a re-compile of the lattice chunks it touched,
 * `splitStaticShell`) and their colliders (`buildColliderGrid` over the rest). Before that design is final this script
 * measures, on one set (default 10261 Roller Coaster, its first-pick MPD) and for chosen groups (default: the first
 * track piece and the largest `coasterend` group):
 *  - the whole shell compile as the export runs it (`compileLdrawEntityGeometry` 'prop', shell quality, shell frame,
 *    origin above the model, the track's pinned grain) and its lattice split, with and without the group;
 *  - how many lattice chunks CHANGED between the two (same chunk id, different cubes; added; removed), against how
 *    many chunks the group's own part boxes reach - a whole re-compile can change chunks far from the lift (the grain
 *    plan and the hidden-face cull are global, the origin follows the model's bounds);
 *  - the collider grid laid over the remaining part boxes;
 *  - the same lift re-compiled the way the simulator will (SIM-06 lift, 2026-12-21): the first compile's grain plan
 *    PINNED (`grainPlan`), its prototype cache kept (`prototypeCache`) and its frame kept (`originLdu`,
 *    `originLiftBlocks`), so no mould is compiled again, no other part changes grain and no chunk's cubes move;
 *  - the per-chunk lift (`shell-lift.ts`, increment 12): the pinned compile without its coplanar pass, only the
 *    chunks that draw differently re-made and separated against their neighbours, judged chunk by chunk against the
 *    pinned whole re-compile above;
 *  - a LOCAL re-compile estimate: only the bricks within one lattice cell (13 blocks) of the group's bounds, i.e. what
 *    a per-chunk path would have to compile at least. It is a cost floor, not a correct result (the grain plan of a
 *    partial compile is not the whole shell's).
 *
 * Usage: bun scripts/_piece_group_lift_cost.ts [--file=<mpd>] [--groups=<label substr>,...] [--out=<dir>] [--repeat=N]
 * Output: `<out>/lift-cost.json` and a table on stdout. Default `<out>`: `output/piece-group-lift-<today>`.
 *
 * The shell input here is EVERY placement of the source (the export leaves figures, rides and interactives out of the
 * shell): the measurement is of the compile's scaling, so the slightly larger input makes it an upper bound.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { setLDrawMirror, setLDrawRoot } from '../web/src/engine/ldraw-geometry.ts';
import { parseLDrawDocument, type ParsedBrick } from '../web/src/engine/ldraw-parser.ts';
import { createPartGeometryProvider } from '../web/src/engine/ldraw-part-geometry.ts';
import { compileLdrawEntityGeometry, placementWorldBox, type CompiledLdrawGeometry } from '../web/src/engine/ldraw-entity-compiler.ts';
import { createPrototypeCache, type GrainPlan, type PrototypeCache } from '../web/src/engine/ldraw-part-prototype.ts';
import { liftFromShell, openShellForLifts, shellChunkDrawnSignature } from '../web/src/engine/shell-lift.ts';
import {
  LEGO_SHELL_QUALITY, SHELL_FRAME, STATIC_SHELL_CELL_BLOCKS, buildColliderGrid, shellLatticeFor, splitStaticShell, type StaticShellChunk,
} from '../web/src/engine/bedrock-building-shell.ts';
import { isTrackPart } from '../web/src/engine/coaster-track.ts';
import { LDU_PER_BLOCK } from '../web/src/engine/lego-scale.ts';
import type { SceneGridFrame } from '../web/src/engine/bedrock-scene-actors.ts';
import { BlockGrid } from '../src/schem/types.ts';
import { allPieceGroups, buildPieceGroupIndex, loadPieceGroupMeshes, type PieceGroup } from '../web/src/sim/adapters/craftmatic/piece-groups.ts';

const LDRAW_ROOT = 'C:/git/clego/extracted/studio_release/app/ldraw';
const LDRAW_REF = 'C:/git/clego/ldraw_ref';
setLDrawRoot(LDRAW_ROOT);
if (!process.env.CRAFTMATIC_LDRAW_REF && existsSync(LDRAW_REF)) process.env.CRAFTMATIC_LDRAW_REF = LDRAW_REF;
setLDrawMirror(null);

const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const FILE = flag('file') ?? 'C:/git/clego/lego_sets/LDR/10261 Roller Coaster.mpd';
const OUT = flag('out') ?? `output/piece-group-lift-${new Date().toISOString().slice(0, 10)}`;
const REPEAT = Math.max(1, Number(flag('repeat') ?? 1));
mkdirSync(OUT, { recursive: true });

const doc = parseLDrawDocument(readFileSync(FILE, 'utf8'));
const provider = createPartGeometryProvider({ document: doc });
let t = performance.now();
const meshes = await loadPieceGroupMeshes(doc.bricks, provider);
const meshMs = performance.now() - t;
t = performance.now();
const index = buildPieceGroupIndex({ bricks: doc.bricks, document: doc }, { meshes });
const indexMs = performance.now() - t;
const groups = allPieceGroups(index);

/** The groups to lift: by label substring, else the first track piece and the largest coasterend group. */
const chosen: PieceGroup[] = (() => {
  const wanted = flag('groups')?.split(',').filter(Boolean);
  if (wanted) return wanted.map(w => groups.find(g => g.label.includes(w)) ?? (() => { throw new Error(`no group matching "${w}"`); })());
  const track = groups.find(g => g.source.kind === 'track-piece')!;
  const end = groups.filter(g => /coasterend/.test(g.label)).sort((a, b) => b.partCount - a.partCount)[0]!;
  return [track, end];
})();

/** How a compile is run: cold (a fresh prototype cache, its own plan) or as a lift (a kept cache, a pinned plan). */
interface CompileMode { cache?: PrototypeCache; plan?: GrainPlan; onPlan?: (plan: GrainPlan) => void; origin?: { ldu: number[]; liftBlocks: number } }

/** The shell compile exactly as `compileStaticProp` runs it for a shell at 100 % (balanced quality). */
const shellOptions = {
  frame: [...SHELL_FRAME], wholeModel: true, partGeometry: provider, quality: LEGO_SHELL_QUALITY.balanced,
  pinGrain: { ldu: 2, parts: isTrackPart }, originAboveModel: true,
};
const compileShell = (bricks: ParsedBrick[], mode: CompileMode = {}): Promise<CompiledLdrawGeometry> => compileLdrawEntityGeometry('lift_shell', 'prop', bricks, {
  ...shellOptions,
  ...(mode.cache ? { prototypeCache: mode.cache } : {}), ...(mode.plan ? { grainPlan: mode.plan } : {}), ...(mode.onPlan ? { onGrainPlan: mode.onPlan } : {}),
  ...(mode.origin ? { originLdu: mode.origin.ldu as [number, number, number], originLiftBlocks: mode.origin.liftBlocks } : {}),
});

/** A chunk's signatures: its offset (where its root sits), what it draws, and its geometry JSON (root-relative). */
const signature = (c: StaticShellChunk): { offset: string; cubes: string; json: string } => ({ offset: JSON.stringify(c.offsetBlocks), cubes: shellChunkDrawnSignature(c), json: JSON.stringify(c.geo.value) });
type Signature = ReturnType<typeof signature>;

/** The scene frame and grid holding every brick's box (the voxelizer's frame shape: x, -y, -z per block). */
function frameFor(bricks: readonly ParsedBrick[]): { frame: SceneGridFrame; grid: BlockGrid } {
  const boxes = bricks.map(b => placementWorldBox(b, meshes.get(b.part)));
  const lo = [0, 1, 2].map(a => Math.min(...boxes.map(x => x.min[a]!)));
  const hi = [0, 1, 2].map(a => Math.max(...boxes.map(x => x.max[a]!)));
  const frame: SceneGridFrame = { x: lo[0]! / LDU_PER_BLOCK, y: -hi[1]! / LDU_PER_BLOCK, z: -hi[2]! / LDU_PER_BLOCK, scale: 1, cellXZ: LDU_PER_BLOCK, cellY: LDU_PER_BLOCK };
  const dims = [0, 1, 2].map(a => Math.ceil((hi[a]! - lo[a]!) / LDU_PER_BLOCK) + 2);
  return { frame, grid: new BlockGrid(dims[0]!, dims[1]!, dims[2]!) };
}

interface Stage { compileMs: number; splitMs: number; colliderMs: number; chunks: number; cubes: number; colliders: number; originLdu: number[]; originLiftBlocks: number; partsCoarsened: number; placementsCoarsened: number }
const lattice = shellLatticeFor({});
const { frame, grid } = frameFor(doc.bricks);

/** Compile + split + lay colliders for one brick list; the best of REPEAT runs per stage. */
async function stage(bricks: ParsedBrick[], mode: () => CompileMode = () => ({})): Promise<{ stage: Stage; chunks: Map<string, Signature> }> {
  let best: Stage | undefined, chunks = new Map<string, Signature>();
  for (let r = 0; r < REPEAT; r++) {
    let s = performance.now();
    const geo = await compileShell(bricks, mode());
    const compileMs = performance.now() - s;
    s = performance.now();
    const split = splitStaticShell('lift_shell', geo, lattice);
    const splitMs = performance.now() - s;
    s = performance.now();
    const colliders = buildColliderGrid(grid, geo.partBoxesLdu ?? [], frame);
    const colliderMs = performance.now() - s;
    const cur: Stage = {
      compileMs, splitMs, colliderMs, chunks: split.chunks.length, cubes: geo.diagnostics.cubeCount + split.addedCubes, colliders: colliders.stats.colliders,
      originLdu: [...geo.originLdu], originLiftBlocks: geo.originLiftBlocks,
      partsCoarsened: geo.diagnostics.grainPlan.partsCoarsened, placementsCoarsened: geo.diagnostics.grainPlan.placementsCoarsened,
    };
    if (!best || cur.compileMs < best.compileMs) best = cur;
    chunks = new Map(split.chunks.map(c => [c.id, signature(c)]));
  }
  return { stage: best!, chunks };
}

const round = (v: number): number => Math.round(v);
console.log(`${FILE}: ${doc.bricks.length} parts; meshes ${round(meshMs)} ms, index ${round(indexMs)} ms (${groups.length} groups)`);
// The whole shell, cold every run; the LAST run's cache and plan are what the pinned lifts start from.
let kept: { cache: PrototypeCache; plan?: GrainPlan } = { cache: createPrototypeCache() };
const base = await stage([...doc.bricks], () => { const cache = createPrototypeCache(); kept = { cache }; return { cache, onPlan: p => { kept.plan = p; } }; });
console.log(`whole shell (coarsened parts ${base.stage.partsCoarsened}, placements ${base.stage.placementsCoarsened}): compile ${round(base.stage.compileMs)} ms, split ${round(base.stage.splitMs)} ms, colliders ${round(base.stage.colliderMs)} ms; ${base.stage.chunks} chunks, ${base.stage.cubes} cubes, ${base.stage.colliders} collider cells`);

// The per-chunk path (shell-lift.ts): opened once from the kept prototype cache (its own plan, the same as `base`'s),
// every lift below starts from this same state.
let t0 = performance.now();
const shell = await openShellForLifts('lift_shell', 'prop', doc.bricks, { ...shellOptions, prototypeCache: kept.cache }, lattice);
const openMs = performance.now() - t0;
console.log(`opened for lifts in ${round(openMs)} ms (warm cache; shipped compile + unseparated compile, split)`);

const rows = [];
for (const g of chosen) {
  const lifted = new Set(g.partIndices);
  const rest = doc.bricks.filter((_, i) => !lifted.has(i));
  const after = await stage(rest);
  const pinned = await stage(rest, () => ({ cache: kept.cache, plan: kept.plan!, origin: { ldu: base.stage.originLdu, liftBlocks: base.stage.originLiftBlocks } }));
  const pinnedKept = [...base.chunks].filter(([id]) => pinned.chunks.has(id));
  const pinnedChanged = pinnedKept.filter(([id, sig]) => pinned.chunks.get(id)!.offset !== sig.offset || pinned.chunks.get(id)!.cubes !== sig.cubes).length;
  const pinnedJsonChanged = pinnedKept.filter(([id, sig]) => pinned.chunks.get(id)!.json !== sig.json).length;
  const jsonChanged = [...base.chunks].filter(([id, sig]) => after.chunks.has(id) && after.chunks.get(id)!.json !== sig.json).length;
  const pinnedRemoved = [...base.chunks.keys()].filter(id => !pinned.chunks.has(id)).length;
  // The per-chunk lift, judged chunk by chunk against the pinned whole re-compile (the same plan and frame, its own
  // whole-shell coplanar pass): a chunk "differs" if it draws other cubes from its root.
  t0 = performance.now();
  const chunked = await liftFromShell(shell.state, rest);
  const chunkedMs = performance.now() - t0;
  const chunkIds = new Set([...chunked.state.chunks.keys(), ...pinned.chunks.keys()]);
  const chunkedDiffer = [...chunkIds].filter(id => chunked.state.chunks.get(id) === undefined || pinned.chunks.get(id) === undefined
    || shellChunkDrawnSignature(chunked.state.chunks.get(id)!) !== pinned.chunks.get(id)!.cubes);
  const pairsLeft = Object.values(chunked.coplanar).reduce((n, r) => n + r.pairsLeft, 0);
  const keptChunks = [...base.chunks].filter(([id]) => after.chunks.has(id));
  const changed = keptChunks.filter(([id, sig]) => after.chunks.get(id)!.offset !== sig.offset || after.chunks.get(id)!.cubes !== sig.cubes).length;
  // Moved: the chunk's root moved (the shell's origin follows the model's bounds). Re-cubed: same root, other cubes.
  const moved = keptChunks.filter(([id, sig]) => after.chunks.get(id)!.offset !== sig.offset).length;
  const recubed = keptChunks.filter(([id, sig]) => after.chunks.get(id)!.offset === sig.offset && after.chunks.get(id)!.cubes !== sig.cubes).length;
  const removed = [...base.chunks.keys()].filter(id => !after.chunks.has(id)).length;
  const added = [...after.chunks.keys()].filter(id => !base.chunks.has(id)).length;
  // The group's own reach: lattice cells (in blocks, LDraw axes) its part boxes span, plus one cell of margin.
  const gboxes = g.partIndices.map(i => placementWorldBox(doc.bricks[i]!, meshes.get(doc.bricks[i]!.part)));
  const glo = [0, 1, 2].map(a => Math.min(...gboxes.map(x => x.min[a]!)));
  const ghi = [0, 1, 2].map(a => Math.max(...gboxes.map(x => x.max[a]!)));
  const cellLdu = STATIC_SHELL_CELL_BLOCKS * LDU_PER_BLOCK;
  const cellsSpanned = [0, 1, 2].reduce((n, a) => n * (Math.floor(ghi[a]! / cellLdu) - Math.floor(glo[a]! / cellLdu) + 1), 1);
  // The local re-compile floor: bricks whose boxes come within one lattice cell of the group's bounds.
  const near = rest.filter(b => {
    const bx = placementWorldBox(b, meshes.get(b.part));
    return [0, 1, 2].every(a => bx.max[a]! >= glo[a]! - cellLdu && bx.min[a]! <= ghi[a]! + cellLdu);
  });
  let s = performance.now();
  await compileShell(near);
  const localMs = performance.now() - s;
  const row = {
    group: g.label, kind: g.source.kind, parts: g.partCount, ...after.stage,
    chunksChanged: changed, chunksJsonChanged: jsonChanged, chunksMoved: moved, chunksRecubed: recubed, chunksRemoved: removed, chunksAdded: added, cellsSpannedByGroup: cellsSpanned,
    cubesDelta: after.stage.cubes - base.stage.cubes, collidersDelta: after.stage.colliders - base.stage.colliders,
    localBricks: near.length, localCompileMs: localMs,
    chunked: { totalMs: chunkedMs, ...chunked.timings, changed: chunked.changed.length, removed: chunked.removed.length, added: chunked.added.length, differFromWhole: chunkedDiffer, pairsLeft },
    pinned: { compileMs: pinned.stage.compileMs, splitMs: pinned.stage.splitMs, colliderMs: pinned.stage.colliderMs, chunksChanged: pinnedChanged, chunksJsonChanged: pinnedJsonChanged, chunksRemoved: pinnedRemoved, cubes: pinned.stage.cubes, partsCoarsened: pinned.stage.partsCoarsened, originLdu: pinned.stage.originLdu, originLiftBlocks: pinned.stage.originLiftBlocks },
  };
  rows.push(row);
  console.log(`lift ${g.label} (${g.source.kind}, ${g.partCount} parts): compile ${round(row.compileMs)} ms + split ${round(row.splitMs)} + colliders ${round(row.colliderMs)}; chunks drawing differently ${changed} (JSON differs ${jsonChanged}; root moved ${moved}, re-cubed in place ${recubed}) / removed ${removed} / added ${added} of ${base.stage.chunks} (group spans ${cellsSpanned} cells); origin ${base.stage.originLdu.join(',')} -> ${after.stage.originLdu.join(',')}, coarsened parts ${base.stage.partsCoarsened} -> ${after.stage.partsCoarsened}; cubes ${row.cubesDelta}, colliders ${row.collidersDelta}; local re-compile of ${near.length} bricks ${round(localMs)} ms`);
  console.log(`  per-chunk lift: ${round(chunkedMs)} ms (compile ${round(chunked.timings.compileMs)}, split + diff ${round(chunked.timings.splitMs)}, separate ${round(chunked.timings.separateMs)}); re-made ${chunked.changed.length}, removed ${chunked.removed.length}, added ${chunked.added.length}; chunks drawing other than the pinned whole re-compile: ${chunkedDiffer.length}${chunkedDiffer.length ? ` (${chunkedDiffer.join(', ')})` : ''}; coplanar pairs left ${pairsLeft}`);
  console.log(`  pinned plan + kept cache: compile ${round(pinned.stage.compileMs)} ms + split ${round(pinned.stage.splitMs)}; chunks drawing differently ${pinnedChanged} (JSON differs ${pinnedJsonChanged}) / removed ${pinnedRemoved}; origin ${pinned.stage.originLdu.join(',')}, lift ${pinned.stage.originLiftBlocks}`);
}
writeFileSync(`${OUT}/lift-cost.json`, JSON.stringify({ file: FILE, parts: doc.bricks.length, repeat: REPEAT, meshMs, indexMs, whole: base.stage, openForLiftsMs: openMs, lifts: rows }, null, 2));
console.log(`wrote ${OUT}/lift-cost.json`);
