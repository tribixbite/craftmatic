/**
 * Lifting a piece group out of a placed building shell, re-making ONLY the lattice chunks it changed (SIM-06, D18 in
 * docs/sim-next-gen.md §3.10 and increment 12).
 *
 * A shell is compiled whole (grain plan, hidden-face cull, merge, coplanar separation) and only then split into
 * lattice chunks (`splitStaticShell`), so a cube is not any one part's and no chunk can be compiled alone. What makes
 * a lift cheap anyway, measured on 10261's 4,209 parts (2026-12-21, `scripts/_piece_group_lift_cost.ts`):
 *  - the first compile's GRAIN PLAN is pinned (`grainPlan`), so no other part changes grain (planned afresh, lifting
 *    one track piece re-cubed 7 of 16 chunks; pinned, 1), and its PROTOTYPE CACHE is kept (`prototypeCache`), so no
 *    mould is compiled again (~30 of ~60 s);
 *  - its FRAME is pinned (`originLdu`, `originLiftBlocks`): lifting the coaster end moved the automatic origin 260 LDU
 *    and every remaining chunk's cubes with it;
 *  - the whole-shell COPLANAR pass (~20 s of the ~22 s left) is skipped (`separateCoplanar: false`): the new
 *    unseparated compile is split and compared chunk by chunk, by what each DRAWS, with the unseparated compile of
 *    the shell before the lift. Only a chunk that draws differently is replaced, and it is separated on its own,
 *    against the shipped faces of the chunks around it (`separateCoplanarAgainst`), as the pack's cross-entity pass
 *    separates a door against the shell. Every other chunk is the shipped one, untouched.
 *
 * A pair between a re-made chunk and a standing one is resolved by pushing the re-made chunk's face (the standing
 * one is shipped), where the whole-entity pass would push the smaller face of the two: the plane is separated either
 * way, by the same push. Pairs inside the re-made chunk follow the whole-entity rule.
 *
 * Not here: re-laying the colliders (`buildColliderGrid` over the standing part boxes, 0.5 s on 10261), the world's
 * lift intent and the re-draw on the clients (`TODO(sim-piece-groups-carry)`).
 */
import { splitStaticShell, STANDARD_SHELL_LATTICE, type ShellLattice, type StaticShellChunk } from './bedrock-building-shell.js';
import { boneTransforms, cubeCorners, drawnCubeBox, separateCoplanarAgainst, worldFaces, type AuditActor, type CoplanarSeparation, type WorldFace } from './bedrock-geometry-faces.js';
import { shippedGeometryEntry } from './cross-entity-coplanar.js';
import { compileLdrawEntityGeometry, type CompileLdrawEntityOptions, type CompiledLdrawGeometry, type EntityKind } from './ldraw-entity-compiler.js';
import { createPrototypeCache, type GrainPlan, type PrototypeCache } from './ldraw-part-prototype.js';
import type { ParsedBrick } from './ldraw-parser.js';
import type { Vec3 } from './ldraw-part-geometry.js';

/** A geometry JSON bone and cube as the compiler writes them (what a drawn signature reads). */
interface JsonBone {
  name: string; pivot?: [number, number, number]; rotation?: [number, number, number]; parent?: string;
  cubes?: Array<{ origin: [number, number, number]; size: [number, number, number]; inflate?: number; rotation?: [number, number, number]; pivot?: [number, number, number] }>;
}

/**
 * What a chunk DRAWS, as one string: its root offset, then every cube as its colour and its eight drawn corners
 * (root-relative units, rounded to 0.01), sorted. Two chunks with the same signature draw the same picture from the
 * same root. The geometry JSON is no such measure: the compiler cuts each colour into meshes of `meshChunkCubes`
 * cubes and names a turned part's bone after its brick INDEX, so removing one brick renames bones and moves cubes
 * between meshes in every chunk while nothing drawn changes (10261, one track piece lifted: JSON differed in 16 of 16
 * chunks, the drawing in 1).
 */
export function shellChunkDrawnSignature(chunk: Pick<StaticShellChunk, 'geo' | 'offsetBlocks'>): string {
  const geometries = (chunk.geo.value as { 'minecraft:geometry': Array<{ bones: JsonBone[] }> })['minecraft:geometry'];
  const lines: string[] = [];
  geometries.forEach((g, gi) => {
    const mesh = chunk.geo.meshes[gi]!;
    const colour = mesh.faceAtlas ? `face${gi}` : `${mesh.material.colorId}/${mesh.material.alpha}`;
    const transforms = boneTransforms(g.bones.map(b => ({ name: b.name, pivot: b.pivot ?? [0, 0, 0], ...(b.rotation ? { rotation: b.rotation } : {}), ...(b.parent ? { parent: b.parent } : {}) })));
    for (const b of g.bones) for (const cube of b.cubes ?? []) {
      const d = drawnCubeBox(cube);
      const corners = cubeCorners({ bone: b.name, origin: d.origin, size: d.size, ...(cube.rotation ? { rotation: cube.rotation } : {}), ...(cube.pivot ? { pivot: cube.pivot } : {}) }, transforms.get(b.name)!);
      // `+ 0` turns -0 into 0, so a corner on a plane through the root reads the same from either side.
      lines.push(`${colour}|${corners.map(p => p.map(v => (Math.round(v * 100) / 100 + 0).toFixed(2)).join(',')).sort().join(';')}`);
    }
  });
  return `${chunk.offsetBlocks.join(',')}\n${lines.sort().join('\n')}`;
}

/** A shipped chunk with its drawn faces in the shell's frame (yaw 0, 100 %), read once and kept. */
interface ChunkFaces { faces: WorldFace[]; min: Vec3; max: Vec3 }

/** Everything a shell keeps between lifts. Plain data: the next lift starts from the state the last one returned. */
export interface ShellLiftState {
  shellId: string;
  kind: EntityKind;
  lattice: ShellLattice;
  /** The compile options every re-compile repeats (quality, frame, pins), without the lift's own. */
  options: CompileLdrawEntityOptions;
  cache: PrototypeCache;
  plan: GrainPlan;
  originLdu: Vec3;
  originLiftBlocks: number;
  /** The bricks standing in the shell now. */
  bricks: readonly ParsedBrick[];
  /** The chunks as shipped (separated), by id. */
  chunks: Map<string, StaticShellChunk>;
  /** Per chunk id, the drawn signature of the UNSEPARATED compile of `bricks` (what a lift's re-compile is compared with). */
  raw: Map<string, string>;
  faces: Map<string, ChunkFaces>;
}

export interface ShellLiftResult {
  state: ShellLiftState;
  /** Chunks that draw differently and were re-made (ids present before and after). */
  changed: string[];
  /** Chunks left with no cube. */
  removed: string[];
  /** Chunks that had no cube before. */
  added: string[];
  /** The coplanar pass of each re-made or added chunk. */
  coplanar: Record<string, CoplanarSeparation>;
  /** Milliseconds: the unseparated re-compile, its split and diff, the chunks' separation. */
  timings: { compileMs: number; splitMs: number; separateMs: number };
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The faces a chunk draws, placed where its actor stands, and their bounds. */
function chunkFaces(chunk: StaticShellChunk, index: number): ChunkFaces {
  const actor: AuditActor = { typeId: chunk.id, kind: 'shell', entry: shippedGeometryEntry(chunk.geo).entry, at: { x: chunk.offsetBlocks[0], y: chunk.offsetBlocks[1], z: chunk.offsetBlocks[2] }, yawDeg: 0 };
  const faces = worldFaces([actor]).map(f => ({ ...f, actor: index }));
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const f of faces) for (const c of f.corners) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, c[k]!); max[k] = Math.max(max[k]!, c[k]!); }
  return { faces, min, max };
}

/** The compile with this state's pins: its plan, cache and frame; `separate` false skips the coplanar pass. */
function pinnedCompile(state: Omit<ShellLiftState, 'bricks' | 'chunks' | 'raw' | 'faces'>, bricks: readonly ParsedBrick[], separate: boolean): Promise<CompiledLdrawGeometry> {
  return compileLdrawEntityGeometry(state.shellId, state.kind, [...bricks], {
    ...state.options, prototypeCache: state.cache, grainPlan: state.plan,
    originLdu: state.originLdu, originLiftBlocks: state.originLiftBlocks, separateCoplanar: separate,
  });
}

/** Split a compile into chunks by id. */
const chunksOf = (state: { shellId: string; lattice: ShellLattice }, geo: CompiledLdrawGeometry): Map<string, StaticShellChunk> =>
  new Map(splitStaticShell(state.shellId, geo, state.lattice).chunks.map(c => [c.id, c]));

/**
 * Compile a shell for lifting: the shipped compile (its own plan, recorded), then the same bricks once more with the
 * plan pinned and no coplanar pass, whose chunk signatures the first lift compares against. `options` are the shell's
 * compile options (`compileStaticProp`'s: frame, `wholeModel`, quality, `pinGrain`, `originAboveModel`).
 */
export async function openShellForLifts(
  shellId: string, kind: EntityKind, bricks: readonly ParsedBrick[], options: CompileLdrawEntityOptions,
  lattice: ShellLattice = STANDARD_SHELL_LATTICE,
): Promise<{ state: ShellLiftState; geo: CompiledLdrawGeometry }> {
  const cache = options.prototypeCache ?? createPrototypeCache();
  let plan: GrainPlan | undefined;
  const geo = await compileLdrawEntityGeometry(shellId, kind, [...bricks], { ...options, prototypeCache: cache, onGrainPlan: p => { plan = p; } });
  const base = { shellId, kind, lattice, options, cache, plan: plan!, originLdu: geo.originLdu, originLiftBlocks: geo.originLiftBlocks };
  const chunks = chunksOf(base, geo);
  const raw = new Map([...chunksOf(base, await pinnedCompile(base, bricks, false))].map(([id, c]) => [id, shellChunkDrawnSignature(c)]));
  const ids = [...chunks.keys()];
  const faces = new Map(ids.map((id, i) => [id, chunkFaces(chunks.get(id)!, i)]));
  return { state: { ...base, bricks: [...bricks], chunks, raw, faces }, geo };
}

/** Boxes that overlap, each grown by `pad`. */
const near = (a: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }, pad: number): boolean =>
  [0, 1, 2].every(k => a.max[k]! + pad >= b.min[k]! && b.max[k]! + pad >= a.min[k]!);

/**
 * Lift: the shell keeps only `keep` (the standing bricks less the lifted group, in their order). Re-compiles them
 * with the pins and no coplanar pass, re-makes every chunk that draws differently from before (separated against the
 * standing chunks around it), drops a chunk left empty, and returns the new state with what changed.
 */
export async function liftFromShell(state: ShellLiftState, keep: readonly ParsedBrick[]): Promise<ShellLiftResult> {
  let t = now();
  const geo = await pinnedCompile(state, keep, false);
  const compileMs = now() - t;
  t = now();
  const after = chunksOf(state, geo);
  const raw = new Map([...after].map(([id, c]) => [id, shellChunkDrawnSignature(c)]));
  const changed = [...after.keys()].filter(id => state.raw.has(id) && state.raw.get(id) !== raw.get(id));
  const added = [...after.keys()].filter(id => !state.raw.has(id));
  const removed = [...state.raw.keys()].filter(id => !after.has(id));
  const splitMs = now() - t;

  // TODO(sim-lift-speed): 2026-12-27 the separation reads each face once and re-reads only pushed cubes, and the split
  // no longer walks every cube per chunk: 10261 lifts 5.8 / 6.8 s (were 8.0 / 9.0), outputs byte-identical. Left: each
  // re-made chunk is separated from scratch (2.8-5.0 s; its first full coplanar pass over 20,000-50,000 own faces),
  // and the split + signatures still read EVERY chunk (0.9-1.5 s): restrict both to the cells the lift can change.
  t = now();
  const chunks = new Map(state.chunks);
  const faces = new Map(state.faces);
  for (const id of removed) { chunks.delete(id); faces.delete(id); }
  // Actor indices for the faces: stable per id, past every index in use.
  let nextIndex = Math.max(-1, ...[...faces.values()].map(f => f.faces[0]?.actor ?? -1)) + 1;
  const coplanar: Record<string, CoplanarSeparation> = {};
  const remake = [...changed, ...added];
  for (const id of remake) { chunks.delete(id); faces.delete(id); }
  for (const id of remake) {
    const chunk = after.get(id)!;
    const own = chunkFaces(chunk, 0);
    // The faces of the standing chunks (and of the chunks re-made before this one) near it; a face farther than the
    // pushes can reach can neither pair with one of its faces nor bury one.
    const fixed: WorldFace[] = [];
    for (const f of faces.values()) if (near(f, own, 1)) fixed.push(...f.faces);
    const shipped = shippedGeometryEntry(chunk.geo);
    const actor: AuditActor = { typeId: id, kind: 'shell', entry: shipped.entry, at: { x: chunk.offsetBlocks[0], y: chunk.offsetBlocks[1], z: chunk.offsetBlocks[2] }, yawDeg: 0 };
    const offset = chunk.geo.diagnostics.coplanar?.offset;
    const r = separateCoplanarAgainst([actor], fixed, offset !== undefined ? { offset } : {});
    if (r.facesGrown) shipped.writeBack();
    coplanar[id] = r;
    chunks.set(id, chunk);
    faces.set(id, chunkFaces(chunk, nextIndex++));
  }
  const separateMs = now() - t;
  return {
    state: { ...state, bricks: [...keep], chunks, raw, faces },
    changed, removed, added, coplanar,
    timings: { compileMs, splitMs, separateMs },
  };
}
