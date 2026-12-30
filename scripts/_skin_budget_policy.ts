/**
 * What gives way first when the sloped-face skins (FID-10/12) are counted in the cuboid budget?
 *
 * Plans a source's parts with `planPartGrains` at the same budget PRESSURE its shipped shell had (the pack's
 * `grainPlan.budget / grainPlan.cuboidsAtRequested`, applied to this census's own sum, which also holds the figures
 * and props the shell leaves out), once per skin-area weight (`skinAreaWeight`, `SKIN_AREA_LOSS_WEIGHT` the shipped
 * one), and prints what each plan keeps: silhouette fidelity, skins, skinned slope area, placements coarsened.
 *
 * Usage: bun scripts/_skin_budget_policy.ts <model.io|.ldr|.mpd> <pack-export.json> [--weights=0,0.25,1] [--grain=2]
 */
import { readFileSync } from 'node:fs';
import { extractIoModel } from '../web/src/engine/io-extractor.ts';
import { setLDrawRoot } from '../web/src/engine/ldraw-geometry.ts';
import { parseLDraw } from '../web/src/engine/ldraw-parser.ts';
import { createPartGeometryProvider } from '../web/src/engine/ldraw-part-geometry.ts';
import { createPrototypeCache, planPartGrains, resolveEntityQuality, SKIN_AREA_LOSS_WEIGHT, type GrainPlanPart } from '../web/src/engine/ldraw-part-prototype.ts';
import { resolveLdrawEntityMaterial } from '../web/src/engine/ldraw-entity-materials.ts';
import { synthesizeLSynth } from '../web/src/engine/lsynth.ts';

setLDrawRoot('C:/git/clego/extracted/studio_release/app/ldraw');

const args = process.argv.slice(2);
const [file, packJson] = args.filter(a => !a.startsWith('--'));
if (!file || !packJson) { console.error('usage: bun scripts/_skin_budget_policy.ts <model> <pack-export.json> [--weights=0,0.25,1] [--grain=2]'); process.exit(2); }
const opt = (name: string): string | undefined => args.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const weights = (opt('weights') ?? `0,${SKIN_AREA_LOSS_WEIGHT},1`).split(',').map(Number);
const grain = Number(opt('grain') ?? 2);

interface ShellPlan { budget: number; cuboidsAtRequested: number }
const pack = JSON.parse(readFileSync(packJson, 'utf-8')) as { entities: Record<string, { grainPlan?: ShellPlan }> };
const shell = Object.entries(pack.entities).find(([k, e]) => /_shell$/.test(k) && e.grainPlan)?.[1].grainPlan;
if (!shell) { console.error(`${packJson}: no shell grain plan`); process.exit(2); }
const pressure = shell.budget / shell.cuboidsAtRequested;

const buf = readFileSync(file);
const text = /\.io$/i.test(file)
  ? (await extractIoModel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer)).text
  : buf.toString('utf-8');
const bricks = parseLDraw(synthesizeLSynth(text).text);
const provider = createPartGeometryProvider({});
const parts = new Map<string, GrainPlanPart>();
for (const b of bricks) {
  const hollow = resolveLdrawEntityMaterial(b.color).alpha < 1;
  const key = `${b.part.toLowerCase()}|${hollow ? 'h' : 's'}`;
  const p = parts.get(key);
  if (p) { p.placements++; continue; }
  const mesh = await provider.getPartMesh(b.part);
  if (!mesh?.triangles.length) continue;
  parts.set(key, { key, mesh, placements: 1, hollow });
}
const quality = { ...resolveEntityQuality('balanced'), microcellLdu: grain };
const cache = createPrototypeCache();
// The requested-grain sum, to scale the shell's pressure onto this part list.
const probe = planPartGrains([...parts.values()], quality, cache, { decomposition: 'greedy', budget: Number.MAX_SAFE_INTEGER });
const budget = Math.round(probe.summary.cuboidsAtRequested * pressure);
console.log(`${file}: ${bricks.length} placements, ${parts.size} parts; shell pressure ${shell.budget}/${shell.cuboidsAtRequested} = ${pressure.toFixed(3)} -> budget ${budget} of ${probe.summary.cuboidsAtRequested} (skins ${probe.summary.skinsAtRequested}, skinned ${probe.summary.skinnedSlopeAreaAtRequested} LDU2 at ${grain} LDU)`);
console.log('weight  fits  cuboids  skins  skinned-area(kept)   fidelity  placements-coarsened  steps');
for (const w of weights) {
  const plan = planPartGrains([...parts.values()], quality, cache, { decomposition: 'greedy', budget, skinAreaWeight: w });
  const s = plan.summary;
  const kept = s.skinnedSlopeArea / Math.max(1, s.skinnedSlopeAreaAtRequested);
  console.log(`${String(w).padEnd(7)} ${String(s.fits).padEnd(5)} ${String(s.cuboids).padStart(7)} ${String(s.skins).padStart(6)}  ${String(s.skinnedSlopeArea).padStart(9)} (${(100 * kept).toFixed(1)}%)  ${s.fidelity.toFixed(4)}  ${String(s.placementsCoarsened).padStart(8)}  ${s.steps}`);
}
