/**
 * Offline census of the box-art LINE-UP (FIG-13) over built packs' sources: for each pack's export summary
 * (`<stem>.json` beside the `.mcaddon`, its `file` field names the source), how many figures
 * `raiseFiguresToModelUnderside` names as the line-up, and how far the line-up stretched the grid (the source's
 * horizontal LDU span with and without the line-up's placements, in blocks at the pack's cell size).
 * The spawn result (on the model / on the ground) is the build's own `diagnostics.lineUp`; this answers the
 * question for sets not rebuilt.
 *
 * Usage: bun scripts/_lineup_census.ts <export summary .json>... [--json=out.json]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseLDraw } from '../web/src/engine/ldraw-parser.ts';
import { createPartGeometryProvider } from '../web/src/engine/ldraw-part-geometry.ts';
import { raiseFiguresToModelUnderside } from '../web/src/engine/bedrock-scene-actors.ts';
import { spanOfBricks } from '../web/src/engine/schem-settings.ts';
import { withoutStrayFragments } from '../web/src/engine/stray-fragments.ts';
import { setLDrawRoot } from '../web/src/engine/ldraw-geometry.ts';

// The library the CLI exports read (scripts/_playable_ref.ts), and clego's offline mirror copy.
setLDrawRoot('C:/git/clego/extracted/studio_release/app/ldraw');
process.env.CRAFTMATIC_LDRAW_REF ??= 'C:/git/clego/ldraw_ref';
process.env.CRAFTMATIC_LDRAW_MIRROR ??= 'off';

const flag = (name: string): string | undefined => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const files = process.argv.slice(2).filter(a => !a.startsWith('--'));
if (!files.length) { console.error('usage: bun scripts/_lineup_census.ts <export summary .json>... [--json=out.json]'); process.exit(2); }

const rows: unknown[] = [];
for (const summaryPath of files) {
  const summary = JSON.parse(readFileSync(summaryPath, 'utf8')) as { file: string; label: string; scale?: { cellLDU?: number }; entities?: Record<string, unknown> };
  const text = readFileSync(summary.file, 'utf8');
  // As the export reads it: the stray pass first (loose pieces far from the body leave), then the line-up pass.
  const stray = await withoutStrayFragments(parseLDraw(text), createPartGeometryProvider());
  const r = await raiseFiguresToModelUnderside(stray.bricks, createPartGeometryProvider());
  const cell = summary.scale?.cellLDU ?? 53.333;
  const all = spanOfBricks(r.bricks), model = spanOfBricks(r.bricks.filter(b => !r.lineUp.bricks.has(b)));
  const blocks = (s: { x: number; z: number }) => ({ x: Math.round(s.x / cell * 10) / 10, z: Math.round(s.z / cell * 10) / 10 });
  const row = { label: summary.label, lineUpFigures: r.lineUp.figures, lineUpParts: r.lineUp.bricks.size, spanBlocks: blocks(all), modelSpanBlocks: blocks(model), cellLDU: cell };
  rows.push(row);
  console.log(`${summary.label}: line-up ${row.lineUpFigures} figures (${row.lineUpParts} parts); span ${row.spanBlocks.x} x ${row.spanBlocks.z} -> ${row.modelSpanBlocks.x} x ${row.modelSpanBlocks.z} blocks`);
}
const out = flag('json');
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));
