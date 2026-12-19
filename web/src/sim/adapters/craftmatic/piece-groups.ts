/**
 * The piece-group index of a LEGO source (docs/sim-next-gen.md §3.10, D17; increment 10, SIM-06).
 *
 * A piece group is a sub-assembly a child can lift whole out of a placed set and carry into a bigger build. D17: a
 * group is the SOURCE's own sub-model, never a geometric cut, because the source's builder chose those boundaries:
 *  - an LDraw MPD sub-model section (`mpd-section`), one group per INSTANCE (`ParsedBrick.sourceInstance`), nested
 *    as the sections nest;
 *  - an LXFML sub-build (`lxfml-subbuild`): the instruction tree's `<SubBuild>`s, nested as they nest, each holding
 *    the bricks its steps bring `<In>`; failing those, the `<GroupSystems>` `<Group>`s (`lxfml-group`);
 *  - a coaster or railway track piece (`track-piece`): every placement `coaster-track.ts` measures a running line
 *    for (`isTrackPart`), one part each, nested under the source group that holds it.
 * Parts no source group holds (a flat `.ldr`, or an MPD's loose top-level parts) fall back to GUESSED groups when
 * the part meshes are given: each figure the export recognises (`groupFigures`: a torso and the head, limbs, hair
 * and held items around it) is a `figure` group, and what is left splits into its connected pieces (`connectivity`:
 * `connectedClusters`, world part boxes within 4 LDU, the rule `stray-fragments.ts` drops debris by). Both are
 * flagged `guessed: true`; a model with no source groups is ALL guessed.
 *
 * NOT groups (D17): an MPD's embedded PART sections (`<set> - <mould>.dat` terminal meshes, Studio's
 * `IsSubModel False`, `isEmbeddedPartSection`) are placed as one part by the parser and never reach `sourcePath`;
 * a section the parser recursed that is still a part (an `Unofficial_Shortcut`, a Studio `IsSubModel False`
 * assembly such as a flexible axle or a hips-and-legs, or any section carrying its own type 2-5 geometry) is a
 * catalogue element, so its placements belong to the group around it.
 *
 * FIGURES: a figure is its own group only where the source made it one (a minifig sub-model, a `Figure1` sub-build);
 * every group then gets a `role` from the export's figure rule (`figure` when it holds a torso and at least half its
 * parts are figure parts), so a figure sub-model is recognisable as one. In the guessed remainder figures are always
 * split out first, before the connectivity pass, as the stray-fragment rule does.
 *
 * A lone top-level source group is the model's WRAPPER (10261's `coaster.ldr`, 76417's `Path` sub-build), not a
 * piece: it is opened and its children are the top level (`unwrapped` names it).
 *
 * Every group's `partIndices` is its whole subtree (lifting a group lifts its children), sorted. When the remainder
 * pass runs, every part is in exactly one TOP-LEVEL group; without meshes the remainder is listed in `ungrouped`.
 * Pure given its inputs; `loadPieceGroupMeshes` fetches the meshes through any `PartGeometryProvider`.
 *
 * What it does not read yet: an LXFML `<MultiBuild>` (a sub-build repeated N times names its bricks once), and
 * Studio `.io` sub-models beyond what the extracted MPD text carries. TODO(sim-piece-groups-multibuild).
 */
import { isEmbeddedPartSection, type LDrawDocument, type LDrawSection, type ParsedBrick } from '../../../engine/ldraw-parser.js';
import type { LdrawPartMesh, PartGeometryProvider } from '../../../engine/ldraw-part-geometry.js';
import { partStem } from '../../../engine/part-id.js';
import { isTrackPart } from '../../../engine/coaster-track.js';
import { connectedClusters, groupFigures, placementWorldBox } from '../../../engine/ldraw-entity-compiler.js';
import { parseXml, type XmlElement } from '../../../engine/byom/xml.js';

/** Where a group's boundary came from. Only `connectivity` and `figure` are guessed. */
export type PieceGroupKind = 'mpd-section' | 'lxfml-subbuild' | 'lxfml-group' | 'track-piece' | 'connectivity' | 'figure';

/** What a group is, for the inventory: a figure, a track piece, or anything else built. */
export type PieceGroupRole = 'build' | 'figure' | 'track';

/** One liftable sub-assembly. */
export interface PieceGroup {
  /** Unique within its index: `g<n>` in depth-first order. */
  id: string;
  /** A name a child could read: the section / sub-build / group name, `#n` when siblings repeat it. */
  label: string;
  /**
   * The boundary's origin. `path`: the section chain with instance ordinals (`main.ldr/support6.ldr@3`), the
   * sub-build chain (`Path/Rock_Part`), `track:<mould>@<part index>`, `figure:<torso index>` or `cluster:<n>`.
   */
  source: { kind: PieceGroupKind; path: string };
  /** Indices into the source's bricks: this group and every descendant, ascending. */
  partIndices: number[];
  partCount: number;
  /** True for a boundary the source does not draw (a figure or connected piece found by geometry). */
  guessed: boolean;
  role: PieceGroupRole;
  children: PieceGroup[];
}

/** A source's piece groups. */
export interface PieceGroupIndex {
  /** `mpd`: sub-model sections were found; `lxfml`: sub-builds or groups; `flat`: neither (all groups guessed or track). */
  sourceKind: 'mpd' | 'lxfml' | 'flat';
  parts: number;
  /** The top level. With meshes, every part is in exactly one of these. */
  groups: PieceGroup[];
  /** Parts in no top-level group: only when no meshes were given (the remainder pass did not run). */
  ungrouped: number[];
  /** Source paths of lone top-level groups taken as the model's wrapper and opened (outermost first). */
  unwrapped: string[];
}

/** What the index reads: the placements, and the document they came from. */
export interface PieceGroupSource {
  bricks: readonly ParsedBrick[];
  /** The parsed LDraw document (`parseLDrawDocument`), for section headers. Absent for LXFML. */
  document?: LDrawDocument;
  /** The LXFML text (`lxfmlTextOf`) the bricks were parsed from; their `sourceRef`s name its `<Brick>`s. */
  lxfml?: string;
}

export interface PieceGroupOptions {
  /** Part meshes keyed by placed part id (`loadPieceGroupMeshes`): enables figure roles and the guessed remainder. */
  meshes?: ReadonlyMap<string, LdrawPartMesh | null>;
}

/** Fetch every placed part's mesh once, keyed by its placed id, for `buildPieceGroupIndex`. */
export async function loadPieceGroupMeshes(bricks: readonly ParsedBrick[], provider: PartGeometryProvider): Promise<Map<string, LdrawPartMesh | null>> {
  const meshes = new Map<string, LdrawPartMesh | null>();
  await Promise.all([...new Set(bricks.map(b => b.part))].map(async part => { meshes.set(part, await provider.getPartMesh(part)); }));
  return meshes;
}

/** A group under construction: its OWN parts (not its children's) and its children. */
interface Node {
  label: string;
  kind: PieceGroupKind;
  path: string;
  guessed: boolean;
  own: number[];
  children: Node[];
}

const node = (label: string, kind: PieceGroupKind, path: string, guessed = false): Node => ({ label, kind, path, guessed, own: [], children: [] });

/** A section name a child could read: no set prefix, no extension (`10261 - support6.ldr` -> `support6`). */
export function sectionLabel(name: string): string {
  return partStem(name).replace(/\.(ldr|mpd)$/i, '') || name;
}

/**
 * Whether a section the parser RECURSED into is a sub-model (a group) rather than a part it happens to expand: a
 * shortcut (`!LDRAW_ORG ... Shortcut`) and any section with its own geometry lines (2-5) are parts. Embedded part
 * definitions (`isEmbeddedPartSection`) are never recursed, so never asked.
 */
export function isSubModelSection(section: LDrawSection): boolean {
  if (isEmbeddedPartSection(section)) return false;
  const headers = section.lines.slice(0, 30);
  if (headers.some(l => /^0\s+!LDRAW_ORG\s+(?:Unofficial_)?Shortcut\b/i.test(l))) return false;
  // Studio says so outright: `IsSubModel False` without `IsAssembly False` is a part-level ASSEMBLY the parser
  // expands (42172's `softaxleendtip.dat` flex segments, 910047's `970c07pb13.dat` hips-and-legs), not a sub-model.
  if (headers.some(l => /^0\s+IsSubModel\s+False\s*$/i.test(l))) return false;
  return !section.lines.some(l => /^[2-5]\s/.test(l));
}

/** MPD sub-model instances as a tree of nodes, from each placement's `sourcePath` + `sourceInstance`. */
function mpdTree(bricks: readonly ParsedBrick[], document: LDrawDocument | undefined): { roots: Node[]; held: Set<number> } {
  const roots: Node[] = [];
  const held = new Set<number>();
  const byKey = new Map<string, Node>();
  const isGroupSection = new Map<string, boolean>();
  const groupSection = (name: string): boolean => {
    let v = isGroupSection.get(name);
    if (v === undefined) {
      const section = document?.sections.get(name);
      // Without the document a recursed section can only be judged by its name: `.dat` sections are parts.
      v = section ? isSubModelSection(section) : !name.endsWith('.dat');
      isGroupSection.set(name, v);
    }
    return v;
  };
  bricks.forEach((b, index) => {
    const path = b.sourcePath ?? [];
    const inst = b.sourceInstance ?? [];
    let parent: Node | null = null;
    let key = '';
    let deepest: Node | null = null;
    for (let level = 1; level < path.length; level++) {
      const name = path[level]!;
      key += `/${name}@${inst[level - 1] ?? 0}`;
      if (!groupSection(name)) continue;
      let n = byKey.get(key);
      if (!n) {
        n = node(sectionLabel(name), 'mpd-section', key.slice(1));
        byKey.set(key, n);
        (parent ? parent.children : roots).push(n);
      }
      parent = n;
      deepest = n;
    }
    if (deepest) { deepest.own.push(index); held.add(index); }
  });
  return { roots, held };
}

/** Direct child elements with a tag. */
const childrenNamed = (el: XmlElement, tag: string): XmlElement[] => el.children.filter(c => c.tagName === tag);

/**
 * LXFML sub-builds (else groups) as a tree of nodes. A sub-build's own parts are the bricks its steps bring `<In>`
 * outside any nested sub-build; a brick named twice belongs to the first sub-build that names it.
 */
function lxfmlTree(bricks: readonly ParsedBrick[], xml: string): { roots: Node[]; held: Set<number>; kind: 'lxfml-subbuild' | 'lxfml-group' | null } {
  const root = parseXml(xml);
  // Brick identity: a placement carries refID ?? uuid (`lxf-parser.ts`); a reference may name either.
  const alias = new Map<string, string>();
  for (const brick of root.querySelectorAll('Brick')) {
    const refId = brick.getAttribute('refID'), uuid = brick.getAttribute('uuid');
    const key = refId ?? uuid;
    if (key === null || brick.children.every(c => c.tagName !== 'Part')) continue;
    if (refId !== null) alias.set(refId, key);
    if (uuid !== null) alias.set(uuid, key);
  }
  const indicesOf = new Map<string, number[]>();
  bricks.forEach((b, i) => {
    if (b.sourceRef === undefined) return;
    const list = indicesOf.get(b.sourceRef);
    if (list) list.push(i); else indicesOf.set(b.sourceRef, [i]);
  });
  const held = new Set<number>();
  const claim = (n: Node, ref: string | null): void => {
    const key = ref === null ? undefined : alias.get(ref) ?? ref;
    for (const i of (key !== undefined ? indicesOf.get(key) : undefined) ?? []) {
      if (held.has(i)) continue;
      held.add(i);
      n.own.push(i);
    }
  };

  // Sub-builds: walk every BuildingInstruction; `<In>` outside any sub-build is the remainder's.
  const roots: Node[] = [];
  const walk = (el: XmlElement, current: Node | null, siblings: Node[], path: string): void => {
    for (const c of el.children) {
      if (c.tagName === 'SubBuild') {
        const name = c.getAttribute('name')?.trim() || `SubBuild ${c.getAttribute('refID') ?? siblings.length}`;
        const n = node(name, 'lxfml-subbuild', path ? `${path}/${name}` : name);
        siblings.push(n);
        walk(c, n, n.children, n.path);
      } else if (c.tagName === 'In') {
        if (current) claim(current, c.getAttribute('brickRef'));
      } else {
        walk(c, current, siblings, path);
      }
    }
  };
  for (const bi of root.querySelectorAll('BuildingInstruction')) walk(bi, null, roots, '');
  if (roots.some(hasParts)) return { roots, held, kind: 'lxfml-subbuild' };

  // Groups: `<Group brickRefs="1,2">` or nested `<Brick brickRef>` members; a hierarchical system nests groups.
  const groupRoots: Node[] = [];
  held.clear();
  const visitGroup = (g: XmlElement, siblings: Node[], path: string): void => {
    const name = g.getAttribute('name')?.trim() || `Group ${g.getAttribute('refID') ?? siblings.length}`;
    const n = node(name, 'lxfml-group', path ? `${path}/${name}` : name);
    siblings.push(n);
    for (const ref of (g.getAttribute('brickRefs') ?? '').split(',').map(s => s.trim()).filter(Boolean)) claim(n, ref);
    for (const member of childrenNamed(g, 'Brick')) claim(n, member.getAttribute('brickRef'));
    for (const sub of childrenNamed(g, 'Group')) visitGroup(sub, n.children, n.path);
  };
  for (const system of root.querySelectorAll('GroupSystems')) {
    for (const sys of system.children) for (const g of childrenNamed(sys, 'Group')) visitGroup(g, groupRoots, '');
  }
  if (groupRoots.some(hasParts)) return { roots: groupRoots, held, kind: 'lxfml-group' };
  held.clear();
  return { roots: [], held, kind: null };
}

/** Whether a node or any descendant holds a part. */
function hasParts(n: Node): boolean {
  return n.own.length > 0 || n.children.some(hasParts);
}

/** Drop nodes with no parts anywhere below them (an empty sub-build, a posing manipulator group). */
function prune(nodes: Node[]): Node[] {
  return nodes.filter(hasParts).map(n => ({ ...n, children: prune(n.children) }));
}

/** Every track placement becomes its own node, moved out of the node that held it (as its child) or to the top. */
function splitTrack(bricks: readonly ParsedBrick[], roots: Node[], held: Set<number>): Node[] {
  const trackNode = (i: number): Node => {
    const n = node(sectionLabel(bricks[i]!.part), 'track-piece', `track:${partStem(bricks[i]!.part)}@${i}`);
    n.own.push(i);
    return n;
  };
  const visit = (n: Node): void => {
    n.children.forEach(visit);
    const track = n.own.filter(i => isTrackPart(bricks[i]!.part));
    // A sub-model that IS one track piece stays as it is: a second node for the same part would say nothing.
    if (!track.length || (n.own.length === 1 && !n.children.length)) return;
    n.own = n.own.filter(i => !isTrackPart(bricks[i]!.part));
    n.children.push(...track.map(trackNode));
  };
  roots.forEach(visit);
  const top: Node[] = [];
  bricks.forEach((b, i) => {
    if (held.has(i) || !isTrackPart(b.part)) return;
    held.add(i);
    top.push(trackNode(i));
  });
  return [...roots, ...top];
}

/** The guessed remainder: figures first, then connected pieces of what is left. */
function guessRemainder(bricks: readonly ParsedBrick[], meshes: ReadonlyMap<string, LdrawPartMesh | null>, held: Set<number>, figureOf: Int32Array, torsoOf: number[]): Node[] {
  const out: Node[] = [];
  const figureParts = new Map<number, number[]>();
  bricks.forEach((_, i) => {
    if (held.has(i) || figureOf[i]! < 0) return;
    const list = figureParts.get(figureOf[i]!);
    if (list) list.push(i); else figureParts.set(figureOf[i]!, [i]);
  });
  let figureCount = 0;
  for (const [figure, parts] of figureParts) {
    const n = node(`Figure ${++figureCount}`, 'figure', `figure:${torsoOf[figure]}`, true);
    n.own = parts;
    for (const i of parts) held.add(i);
    out.push(n);
  }
  const rest = bricks.map((_, i) => i).filter(i => !held.has(i));
  const boxes = rest.map(i => placementWorldBox(bricks[i]!, meshes.get(bricks[i]!.part)));
  const clusters = connectedClusters(boxes).map(c => c.map(k => rest[k]!)).sort((a, b) => b.length - a.length || a[0]! - b[0]!);
  clusters.forEach((parts, k) => {
    const n = node(k === 0 ? 'Main body' : `Piece ${k + 1}`, 'connectivity', `cluster:${k}`, true);
    n.own = parts;
    for (const i of parts) held.add(i);
    out.push(n);
  });
  return out;
}

/** Number repeated labels among siblings (`support6 #1`, `support6 #2`), recursively. */
function numberSiblings(nodes: Node[]): void {
  const counts = new Map<string, number>();
  for (const n of nodes) counts.set(n.label, (counts.get(n.label) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const n of nodes) {
    if (counts.get(n.label)! > 1 && n.kind !== 'connectivity') {
      const k = (seen.get(n.label) ?? 0) + 1;
      seen.set(n.label, k);
      n.label = `${n.label} #${k}`;
    }
    numberSiblings(n.children);
  }
}

/**
 * The piece-group index of a parsed source (module header). Deterministic: the same bricks, document and meshes
 * give the same ids, labels and order.
 */
export function buildPieceGroupIndex(source: PieceGroupSource, options: PieceGroupOptions = {}): PieceGroupIndex {
  const { bricks } = source;
  let roots: Node[] = [];
  let held = new Set<number>();
  let sourceKind: PieceGroupIndex['sourceKind'] = 'flat';
  if (source.lxfml !== undefined) {
    const tree = lxfmlTree(bricks, source.lxfml);
    if (tree.kind) { roots = prune(tree.roots); held = tree.held; sourceKind = 'lxfml'; }
  } else {
    const tree = mpdTree(bricks, source.document);
    if (tree.roots.length) { roots = prune(tree.roots); held = tree.held; sourceKind = 'mpd'; }
  }
  // A LONE top-level source group is the model's wrapper, not a liftable piece: 10261's `main.ldr` places one
  // `coaster.ldr` holding every part, 76417's LXFML one `Path` sub-build holding 98 % of them. Its children are the
  // groups; its own loose parts join the remainder.
  const unwrapped: string[] = [];
  while (roots.length === 1 && roots[0]!.children.length) {
    const wrapper = roots[0]!;
    unwrapped.push(wrapper.path);
    for (const i of wrapper.own) held.delete(i);
    roots = wrapper.children;
  }
  roots = splitTrack(bricks, roots, held);

  // Figure membership by the export's own rule (needs the meshes' descriptions).
  const figureOf = new Int32Array(bricks.length).fill(-1);
  const torsoOf: number[] = [];
  const meshes = options.meshes;
  if (meshes) {
    groupFigures(bricks as ParsedBrick[], meshes as Map<string, LdrawPartMesh | null>).forEach((g, k) => {
      torsoOf.push(g.torso);
      for (const i of g.parts) figureOf[i] = k;
    });
    roots.push(...guessRemainder(bricks, meshes, held, figureOf, torsoOf));
  }
  numberSiblings(roots);

  let nextId = 0;
  const torsos = new Set(torsoOf);
  const finish = (n: Node): PieceGroup => {
    const id = `g${nextId++}`;
    const children = n.children.map(finish);
    const partIndices = [...n.own, ...children.flatMap(c => c.partIndices)].sort((a, b) => a - b);
    const figureShare = partIndices.filter(i => figureOf[i]! >= 0).length / Math.max(1, partIndices.length);
    const role: PieceGroupRole = n.kind === 'track-piece' || (partIndices.length > 0 && partIndices.every(i => isTrackPart(bricks[i]!.part))) ? 'track'
      : n.kind === 'figure' || (partIndices.some(i => torsos.has(i)) && figureShare >= 0.5) ? 'figure' : 'build';
    return { id, label: n.label, source: { kind: n.kind, path: n.path }, partIndices, partCount: partIndices.length, guessed: n.guessed, role, children };
  };
  const groups = roots.map(finish);
  const covered = new Set(groups.flatMap(g => g.partIndices));
  const ungrouped = bricks.map((_, i) => i).filter(i => !covered.has(i));
  return { sourceKind, parts: bricks.length, groups, ungrouped, unwrapped };
}

/** Every group in the index, depth first. */
export function allPieceGroups(index: PieceGroupIndex): PieceGroup[] {
  const out: PieceGroup[] = [];
  const visit = (g: PieceGroup): void => { out.push(g); g.children.forEach(visit); };
  index.groups.forEach(visit);
  return out;
}

/** The census numbers of one index (`scripts/_piece_group_census.ts`). */
export interface PieceGroupStats {
  sourceKind: PieceGroupIndex['sourceKind'];
  parts: number;
  topLevel: number;
  total: number;
  /** Top-level groups the source drew (not guessed), track pieces excluded. */
  sourceTopLevel: number;
  trackPieces: number;
  figures: number;
  /** Parts per top-level group. */
  medianParts: number;
  maxParts: number;
  /** Parts per top-level SOURCE group (not guessed, not a track piece); 0 when there is none. */
  medianSourceParts: number;
  /** Share of the parts held by top-level groups that are not guessed (source groups and track pieces). */
  sourceCoverage: number;
}

const median = (values: number[]): number => {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/** Groups matching `test` with no matching ancestor (a figure sub-model's own figure child is not a second figure). */
function countOutermost(groups: readonly PieceGroup[], test: (g: PieceGroup) => boolean): number {
  return groups.reduce((n, g) => n + (test(g) ? 1 : countOutermost(g.children, test)), 0);
}

/** Summarise an index for the census. */
export function pieceGroupStats(index: PieceGroupIndex): PieceGroupStats {
  const all = allPieceGroups(index);
  const sourceTop = index.groups.filter(g => !g.guessed && g.source.kind !== 'track-piece');
  const known = index.groups.filter(g => !g.guessed).reduce((s, g) => s + g.partCount, 0);
  return {
    sourceKind: index.sourceKind,
    parts: index.parts,
    topLevel: index.groups.length,
    total: all.length,
    sourceTopLevel: sourceTop.length,
    trackPieces: all.filter(g => g.source.kind === 'track-piece').length,
    figures: countOutermost(index.groups, g => g.role === 'figure'),
    medianParts: median(index.groups.map(g => g.partCount)),
    maxParts: Math.max(0, ...index.groups.map(g => g.partCount)),
    medianSourceParts: median(sourceTop.map(g => g.partCount)),
    sourceCoverage: index.parts ? known / index.parts : 0,
  };
}
