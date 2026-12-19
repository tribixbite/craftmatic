/**
 * The piece-group census (docs/sim-next-gen.md increment 10, SIM-06): which sources carry their own sub-assemblies,
 * and how many parts a group has, over the user's favourite sets (and a corpus sample).
 *
 * Usage:
 *   bun scripts/_piece_group_census.ts [--sets=10261,76417] [--out=<dir>] [--all[=N]] [--no-meshes] [--mirror=<url>]
 *
 * Each favourite is read from the source the LEGO tab picks first (`firstPickSource`, as the favourites sweep
 * exports it) through `loadModelBricks` (the build's own loader), and indexed by `buildPieceGroupIndex`
 * (web/src/sim/adapters/craftmatic/piece-groups.ts). For a DbixConvV3 pick (an LDraw file converted from a DBIX
 * LXFML, flat) the ORIGINAL `DBIX_LXFML/<stem>.lxfml` is indexed too, so the census says what groups the
 * converter discarded.
 *
 * Meshes (for figure roles and the guessed remainder) come from the local Studio library and clego's `ldraw_ref/`
 * with the network mirror OFF (`--mirror=<url>` turns it on): a part missing locally falls back to its catalogue
 * box, which only moves a connected-piece boundary, never a source group.
 *
 * `--all[=N]` (default 300) adds a SYSTEMATIC sample of the models index: every k-th set in set-number order
 * (k = sets / N), from its first pick, source groups only (no meshes: the remainder pass is what takes time), so the
 * share of sources carrying sub-assemblies is measured over the whole index, not just the favourites.
 *
 * Output: `<out>/favourites.json`, `<out>/favourites.tsv`, `<out>/sample.json` (with --all) and the same tables on
 * stdout. Default `<out>`: `output/piece-group-census-<today>`.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { CORPUS_ROOT, FAVOURITES, firstPickSource, readModelsIndex } from './favourite-sets.ts';
import { installPublicAssetFetch, installXmlDomShim, loadModelBricks, type LoadedModel } from './model-source.ts';
import { setLDrawMirror, setLDrawRoot } from '../web/src/engine/ldraw-geometry.ts';
import { createPartGeometryProvider } from '../web/src/engine/ldraw-part-geometry.ts';
import {
  buildPieceGroupIndex, loadPieceGroupMeshes, pieceGroupStats, type PieceGroupIndex, type PieceGroupStats,
} from '../web/src/sim/adapters/craftmatic/piece-groups.ts';

const LDRAW_ROOT = 'C:/git/clego/extracted/studio_release/app/ldraw';
const LDRAW_REF = 'C:/git/clego/ldraw_ref';
setLDrawRoot(LDRAW_ROOT);
if (!process.env.CRAFTMATIC_LDRAW_REF && existsSync(LDRAW_REF)) process.env.CRAFTMATIC_LDRAW_REF = LDRAW_REF;
// Offline: the mirror is read when ldraw-geometry.ts LOADS (before this line runs), so an env var set here is too
// late - the first census run sat for minutes on network fetches. `--mirror=<url>` opts back in.
setLDrawMirror(process.argv.find(a => a.startsWith('--mirror='))?.slice('--mirror='.length) ?? null);

const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const today = new Date().toISOString().slice(0, 10);
const OUT = flag('out') ?? `output/piece-group-census-${today}`;
const SETS = flag('sets')?.split(',').filter(Boolean) ?? [...FAVOURITES];
const ALL = argv.some(a => a === '--all' || a.startsWith('--all='));
const SAMPLE = Number(flag('all') ?? 300);
const MESHES = !argv.includes('--no-meshes');
mkdirSync(OUT, { recursive: true });

/** One indexed source: the numbers, and the largest top-level source groups by name. */
interface SourceRow { file: string; src: string; stats: PieceGroupStats; largest: string[]; seconds: number }

/** Index one loaded model (meshes optional). */
async function indexOf(model: LoadedModel, withMeshes: boolean): Promise<PieceGroupIndex> {
  const meshes = withMeshes
    ? await loadPieceGroupMeshes(model.bricks, createPartGeometryProvider(model.document ? { document: model.document } : {}))
    : undefined;
  return buildPieceGroupIndex({ bricks: model.bricks, document: model.document, lxfml: model.lxfml }, { meshes });
}

/** Load + index one file, timed. */
async function row(file: string, src: string, withMeshes: boolean): Promise<SourceRow> {
  const started = Date.now();
  const model = await loadModelBricks(file);
  const index = await indexOf(model, withMeshes);
  const largest = index.groups.filter(g => !g.guessed && g.source.kind !== 'track-piece')
    .sort((a, b) => b.partCount - a.partCount).slice(0, 4).map(g => `${g.label} (${g.partCount})`);
  return { file, src, stats: pieceGroupStats(index), largest, seconds: Math.round((Date.now() - started) / 100) / 10 };
}

const pct = (v: number): string => `${(100 * v).toFixed(1)}%`;
const line = (set: string, r: SourceRow): string => [
  set, r.src, r.stats.sourceKind, r.stats.parts, r.stats.topLevel, r.stats.total, r.stats.sourceTopLevel,
  r.stats.trackPieces, r.stats.figures, r.stats.medianParts, r.stats.maxParts, r.stats.medianSourceParts,
  pct(r.stats.sourceCoverage), r.largest.join('; '),
].join('\t');
const HEADER = ['set', 'src', 'kind', 'parts', 'top', 'total', 'srcTop', 'track', 'figures', 'medTop', 'maxTop', 'medSrc', 'srcCover', 'largest source groups'].join('\t');

// ── Favourites ──────────────────────────────────────────────────────────────
const index = readModelsIndex();
installXmlDomShim();
installPublicAssetFetch();
const favRows: Array<{ set: string; pick?: SourceRow; lxfml?: SourceRow; error?: string }> = [];
console.log(HEADER);
for (const set of SETS) {
  const pick = firstPickSource(index[set]);
  if (!pick || !existsSync(pick.file)) { favRows.push({ set, error: pick ? `missing ${pick.file}` : 'not in index' }); console.log(`${set}\t-\t${favRows.at(-1)!.error}`); continue; }
  try {
    const r = await row(pick.file, String(pick.model.src), MESHES);
    const entry: (typeof favRows)[number] = { set, pick: r };
    console.log(line(set, r));
    // A converted DBIX pick: what its original LXFML says.
    if (/^DbixConvV3\//.test(pick.model.path)) {
      const original = `${CORPUS_ROOT}/DBIX_LXFML/${basename(pick.model.path).replace(/\.ldr$/i, '.lxfml')}`;
      if (existsSync(original)) {
        entry.lxfml = await row(original, 'dbix_lxfml', MESHES);
        console.log(line(`${set}*`, entry.lxfml));
      }
    }
    favRows.push(entry);
  } catch (err) {
    favRows.push({ set, error: err instanceof Error ? err.message : String(err) });
    console.log(`${set}\tERROR\t${favRows.at(-1)!.error}`);
  }
}

/** Headline numbers over a list of rows. */
function headline(rows: SourceRow[]): Record<string, number | string> {
  const withGroups = rows.filter(r => r.stats.sourceTopLevel > 0);
  const sizes = rows.flatMap(r => r.stats.medianSourceParts ? [r.stats.medianSourceParts] : []).sort((a, b) => a - b);
  const meanCover = rows.reduce((s, r) => s + r.stats.sourceCoverage, 0) / Math.max(1, rows.length);
  return {
    sources: rows.length,
    withSourceGroups: withGroups.length,
    mpd: rows.filter(r => r.stats.sourceKind === 'mpd').length,
    lxfml: rows.filter(r => r.stats.sourceKind === 'lxfml').length,
    flat: rows.filter(r => r.stats.sourceKind === 'flat').length,
    withTrackPieces: rows.filter(r => r.stats.trackPieces > 0).length,
    meanSourceCoverage: pct(meanCover),
    medianOfMedianSourceGroupParts: sizes.length ? sizes[sizes.length >> 1]! : 0,
  };
}
const picks = favRows.flatMap(r => (r.pick ? [r.pick] : []));
const originals = favRows.flatMap(r => (r.lxfml ? [r.lxfml] : []));
const summary = { date: today, meshes: MESHES, firstPicks: headline(picks), dbixOriginals: headline(originals), errors: favRows.filter(r => r.error).map(r => `${r.set}: ${r.error}`) };
console.log('\nfirst picks:', JSON.stringify(summary.firstPicks));
console.log('DBIX originals of the DbixConvV3 picks:', JSON.stringify(summary.dbixOriginals));
if (summary.errors.length) console.log('errors:', summary.errors.join(' | '));
writeFileSync(`${OUT}/favourites.json`, JSON.stringify({ summary, rows: favRows }, null, 2));
writeFileSync(`${OUT}/favourites.tsv`, [HEADER, ...favRows.flatMap(r => [
  ...(r.pick ? [line(r.set, r.pick)] : [`${r.set}\t-\t${r.error ?? ''}`]),
  ...(r.lxfml ? [line(`${r.set}*`, r.lxfml)] : []),
])].join('\n') + '\n');

// ── Corpus sample ───────────────────────────────────────────────────────────
if (ALL) {
  const numbers = Object.keys(index).filter(s => index[s]?.models?.length).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const step = Math.max(1, Math.floor(numbers.length / SAMPLE));
  const chosen = numbers.filter((_, i) => i % step === 0).slice(0, SAMPLE);
  console.log(`\nsample: ${chosen.length} of ${numbers.length} indexed sets (every ${step}th in set-number order), first picks, source groups only`);
  const rows: Array<{ set: string } & SourceRow> = [];
  const errors: string[] = [];
  for (const set of chosen) {
    const pick = firstPickSource(index[set])!;
    if (!existsSync(pick.file)) { errors.push(`${set}: missing`); continue; }
    try {
      const r = await row(pick.file, String(pick.model.src), false);
      rows.push({ set, ...r });
      console.log(line(set, r));
    } catch (err) {
      errors.push(`${set}: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`);
    }
  }
  const bySrc = new Map<string, SourceRow[]>();
  for (const r of rows) bySrc.set(r.src, [...(bySrc.get(r.src) ?? []), r]);
  const perSrc = Object.fromEntries([...bySrc].sort((a, b) => b[1].length - a[1].length).map(([src, list]) => [src, headline(list)]));
  const sample = { date: today, population: numbers.length, step, headline: headline(rows), perSrc, errors, rows };
  console.log('sample:', JSON.stringify(sample.headline));
  for (const [src, h] of Object.entries(perSrc)) console.log(`  ${src}: ${JSON.stringify(h)}`);
  if (errors.length) console.log(`errors (${errors.length}): ${errors.slice(0, 10).join(' | ')}`);
  writeFileSync(`${OUT}/sample.json`, JSON.stringify(sample, null, 2));
}
