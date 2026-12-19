/**
 * The crank-train segmentation of a set (engine/bedrock-mechanism.ts `findCrankTrain`, IX-06) without building a
 * pack: which parts stay on the stand, spin, slide and turn, the stages' axes, travel and turn window, and the
 * sweep that chose the window. The human check of a canon `SET_MECHANISMS` entry; the pack ships the same report
 * in `craftmatic-diagnostics.json` as `mechanism`.
 *
 * Usage: bun scripts/_mechanism_report.ts <model.ldr|.mpd> [--label=<text, e.g. "Project Hail Mary (11389-1)">]
 *          [--json=<out.json>] [--groups=<out.json>]   (groups: source index -> static|spin|slide|turn, for a plot)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { embeddedPartTexts, parseLDrawDocument } from '../web/src/engine/ldraw-parser.ts';
import { seedDatTexts, setLDrawRoot } from '../web/src/engine/ldraw-geometry.ts';
import { discoverSceneActors } from '../web/src/engine/bedrock-scene-actors.ts';
import { crankTrainSummary, findCrankTrain } from '../web/src/engine/bedrock-mechanism.ts';
import { mechanismCanonFor } from '../web/src/engine/set-canon.ts';

setLDrawRoot('C:/git/clego/extracted/studio_release/app/ldraw');
const flag = (name: string): string | undefined => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const file = process.argv.slice(2).find(a => !a.startsWith('--'));
if (!file) { console.error('usage: bun scripts/_mechanism_report.ts <model> [--label=...] [--json=...] [--groups=...]'); process.exit(2); }
const canon = mechanismCanonFor(flag('label'), basename(file));
if (!canon) { console.error(`no SET_MECHANISMS entry for ${flag('label') ?? basename(file)}`); process.exit(2); }
const doc = parseLDrawDocument(readFileSync(file, 'utf8'));
seedDatTexts(embeddedPartTexts(doc));
const scene = await discoverSceneActors(doc.bricks);
const r = findCrankTrain(doc.bricks.filter(b => !scene.figureBricks.has(b)), scene.meshes, canon, { sourceIndex: new Map(doc.bricks.map((b, i) => [b, i])) });
if (!r.ok) { console.error(`no crank train: ${r.reason}`); process.exit(1); }
const t = r.train;
console.log(crankTrainSummary(t));
const { parts, sweep: _sweep, ...rest } = { ...t.report, sweep: undefined };
console.log(JSON.stringify({ ...rest, parts: undefined, stages: t.stages }, null, 1));
for (const [g, rows] of Object.entries(parts)) { console.log(`\n== ${g} (${rows.length})`); for (const row of rows) console.log(`  ${row}`); }
const json = flag('json');
if (json) writeFileSync(json, JSON.stringify({ report: t.report, stages: t.stages, anchorLdu: t.anchorLdu }, null, 1));
const groups = flag('groups');
if (groups) {
  const out: Record<string, string> = {};
  for (const b of t.fixed) out[String(doc.bricks.indexOf(b))] = 'static';
  t.bricks.forEach((b, k) => { out[String(doc.bricks.indexOf(b))] = t.stages[t.stageOf[k]!]!.kind; });
  writeFileSync(groups, JSON.stringify(out));
}
