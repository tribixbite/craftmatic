/**
 * Where do a model's sloped faces go: skinned (FID-10) or left as stair-steps, and why?
 *
 * Compiles every unique (part, hollowness) of a source at one grain through the real part compiler and sums, over
 * the placements, the sloped area it skins, the area it leaves stepped by reason (`curved`, `round`, `printed`,
 * `narrow`, `inside`, `sheet`, `strips`, `proud`, and `translucent` for a hollow part, which gets no skins), the
 * skins it adds and the body cuboids. Used to decide what the curved-slope bands (FID-12) cover and what they cost,
 * part by part, before a pack is built. It is the PROTOTYPE count: the pack's cull and merge come after, and the
 * grain planner may coarsen a part (read the pack's `skinCubeCount` for what shipped).
 *
 * Usage: bun scripts/_slope_skin_census.ts <model.io|.ldr|.mpd> [--grain=2] [--top=25] [--json=<out.json>]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { extractIoModel } from '../web/src/engine/io-extractor.ts';
import { setLDrawRoot } from '../web/src/engine/ldraw-geometry.ts';
import { parseLDraw } from '../web/src/engine/ldraw-parser.ts';
import { createPartGeometryProvider } from '../web/src/engine/ldraw-part-geometry.ts';
import { compilePartPrototype, resolveEntityQuality } from '../web/src/engine/ldraw-part-prototype.ts';
import { resolveLdrawEntityMaterial } from '../web/src/engine/ldraw-entity-materials.ts';
import { synthesizeLSynth } from '../web/src/engine/lsynth.ts';

setLDrawRoot('C:/git/clego/extracted/studio_release/app/ldraw');

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
if (!file) { console.error('usage: bun scripts/_slope_skin_census.ts <model.io|.ldr|.mpd> [--grain=2] [--top=25] [--json=<out.json>]'); process.exit(2); }
const opt = (name: string): string | undefined => args.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const grain = Number(opt('grain') ?? 2);
const top = Number(opt('top') ?? 25);

const buf = readFileSync(file);
const text = /\.io$/i.test(file)
  ? (await extractIoModel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer)).text
  : buf.toString('utf-8');
const bricks = parseLDraw(synthesizeLSynth(text).text);

/** Placements per (part, hollow). */
const uses = new Map<string, { part: string; hollow: boolean; placements: number }>();
for (const b of bricks) {
  const hollow = resolveLdrawEntityMaterial(b.color).alpha < 1;
  const key = `${b.part.toLowerCase()}|${hollow ? 'h' : 's'}`;
  const u = uses.get(key);
  if (u) u.placements++; else uses.set(key, { part: b.part, hollow, placements: 1 });
}

const provider = createPartGeometryProvider({});
const quality = { ...resolveEntityQuality('balanced'), microcellLdu: grain };
interface Row { part: string; description: string; hollow: boolean; placements: number; cubesEach: number; skinsEach: number; skinnedArea: number; stepped: Record<string, number> }
const rows: Row[] = [];
const totals = { placements: 0, cubes: 0, skins: 0, skinnedArea: 0, stepped: {} as Record<string, number> };
let unresolved = 0;
const started = performance.now();
for (const u of uses.values()) {
  const mesh = await provider.getPartMesh(u.part);
  if (!mesh?.triangles.length) { unresolved += u.placements; continue; }
  const p = compilePartPrototype(mesh, quality, { hollow: u.hollow });
  const m = p.metrics;
  // A hollow (translucent) part is never searched for faces: count its inclined area as one reason of its own.
  const stepped: Record<string, number> = { ...(m.steppedBy ?? {}) };
  if (u.hollow) {
    const solid = compilePartPrototype(mesh, quality);
    stepped.translucent = (solid.metrics.skinnedSlopeArea ?? 0) + (solid.metrics.steppedSlopeArea ?? 0);
  }
  const row: Row = { part: u.part, description: mesh.description, hollow: u.hollow, placements: u.placements, cubesEach: p.cuboids.length, skinsEach: p.skins?.length ?? 0, skinnedArea: m.skinnedSlopeArea ?? 0, stepped };
  rows.push(row);
  totals.placements += u.placements;
  totals.cubes += u.placements * row.cubesEach;
  totals.skins += u.placements * row.skinsEach;
  totals.skinnedArea += u.placements * row.skinnedArea;
  for (const [why, a] of Object.entries(stepped)) totals.stepped[why] = (totals.stepped[why] ?? 0) + u.placements * a;
}

const steppedTotal = Object.values(totals.stepped).reduce((a, b) => a + b, 0);
const share = (a: number): string => `${(100 * a / Math.max(1, totals.skinnedArea + steppedTotal)).toFixed(1)}%`;
console.log(`${file}: ${bricks.length} placements, ${uses.size} part/hollow keys, ${unresolved} placements unresolved; grain ${grain} LDU; ${((performance.now() - started) / 1000).toFixed(1)} s`);
console.log(`  body cuboids ${totals.cubes}, skins ${totals.skins} (${(100 * totals.skins / Math.max(1, totals.cubes)).toFixed(2)}% of the body)`);
console.log(`  sloped area: skinned ${Math.round(totals.skinnedArea)} LDU2 (${share(totals.skinnedArea)}), stepped ${Math.round(steppedTotal)} (${share(steppedTotal)})`);
for (const [why, a] of Object.entries(totals.stepped).sort((x, y) => y[1] - x[1])) console.log(`    stepped ${why.padEnd(12)} ${String(Math.round(a)).padStart(9)} LDU2  ${share(a)}`);
const steppedOf = (r: Row): number => Object.values(r.stepped).reduce((a, b) => a + b, 0);
console.log(`  top ${top} parts by stepped area x placements:`);
for (const r of [...rows].sort((a, b) => b.placements * steppedOf(b) - a.placements * steppedOf(a)).slice(0, top)) {
  const why = Object.entries(r.stepped).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ');
  console.log(`    ${r.part.padEnd(16)} x${String(r.placements).padStart(4)}${r.hollow ? ' glass' : '      '}  cubes ${String(r.cubesEach).padStart(4)}  skins ${String(r.skinsEach).padStart(3)}  skinned ${String(Math.round(r.skinnedArea)).padStart(5)}  stepped ${why}  ${r.description}`);
}
const json = opt('json');
if (json) writeFileSync(json, JSON.stringify({ file, grain, placements: bricks.length, unresolved, totals, rows }, null, 1));
