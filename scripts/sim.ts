/**
 * The headless Bedrock simulator's CLI (web/src/sim, docs/sim-engine.md):
 * load built packs exactly as shipped, run their scripts against the mock
 * `@minecraft/server`, play scenarios with invariants, report.
 *
 * Usage:
 *   bun scripts/sim.ts <pack.mcaddon | dir>… [--scenario=child-play|regressions|<file.ts>]
 *        [--json=<out.json>] [--md=<out.md>] [--quick] [--only=<scenario substring>] [--shots=<dir>]
 *        [--new=<dir>]   (regressions: the current tree's packs, `<dir>/<stem>.mcaddon`)
 *        [--sets=a,b]    (regressions: only the cases whose pack is one of these sets; none = exit 0)
 *        [--allow-none]  (vehicles: packs with no scripted vehicle exit 0, still reported NOT TESTED)
 *        [--runtime=pack|tree]   (tree: each pack's figures/rides/vehicles scripts rebuilt from its own
 *                                 CONFIG with THIS tree's runtimes; regressions: the new side only)
 *        [--sizes=100,150,...]   (child-play: the wand sizes placed; default 100,150)
 *        [--walk]                (taps WALK the child to their spot with auto-jump instead of teleporting it;
 *                                 the report lists every tap target unreachable on foot)
 *   bun scripts/sim.ts --scenario=hop --coaster=<10261> --flyer=<nimbus> [--car=<42639>|same] [--slide=<10788>] [--json=] [--md=]
 *   bun scripts/sim.ts <packs> --scenario=input [--only=tap-occlusion] [--md=]
 *   bun scripts/sim.ts <pack> --scenario=input --device-script=<round tool or session file> [--device-args=<$1>]
 *        [--device-pin=x,y,z] [--tool-rev=<git rev>] [--md=]
 *   bun scripts/sim.ts <packs> --scenario=child-play --sneak-toggle      (only the doorway scenarios, sneak left ON)
 *   bun scripts/sim.ts <packs> --scenario=vehicles|input|child-play --cost (predicted ms/tick per phone)
 *
 *   marketplace  a STORE pack (X-02 profile + `_marketplace_pack.ts`) as a reviewer and a child play it: first join, wand into air only
 *                (prompt, clear spot, Cancel), exact Undo, no ticking area, two players, no trademark text; `--reference=<dir>`
 *                adds the collider-encoding parity (T02).
 *   child-play   (default) every craftmatic pack's generated scenarios: place at
 *                100/150 percent and turns 0/90, tap every part, walk every
 *                doorway, ride, drive, fly, let figures live 5 minutes, Undo.
 *   regressions  the 2026-09-29 device-bug set: each on the pack the device ran
 *                and on `--new=<dir>`'s build; packs on the command line are ignored.
 *   vehicles     every scripted car, hover craft and ship of each pack on the
 *                vehicle course (web/src/sim/adapters/craftmatic/vehicle-course.ts):
 *                stick forward into a step, a hill, a kerb, a wall, a tree, an
 *                angled wall and two pits; a ship's spaceship controls; the free look.
 *   hop          several packs in ONE world (web/src/sim/adapters/craftmatic/hop.ts):
 *                a flyer's cloud flown into a moving coaster train (and into a full
 *                one), a car parked at a slide's foot slid into.
 *   input        the client's hand (web/src/sim/adapters/craftmatic/input-probe.ts):
 *                per scripted vehicle the mount snap, a drag at rest and driving, a
 *                pitch drag and player_relative; the flyer's swipe and look-down +
 *                Jump; `tap-occlusion` (each moving part tapped on the screen at its
 *                drawn centre); with `--device-script=` an adb round's tools
 *                replayed on the Pixel's screen model after the placement (the
 *                device's `/tp` coordinates moved by `--device-pin=` onto the
 *                placement's anchor; `--tool-rev=` reads `scripts/` tools as they
 *                were at that revision, the round's version).
 *   coaster-camera  (package B, web/src/sim/client) ride each pack's coaster 3 laps per CLIENT
 *                profile (`--client=pixel|saga|both`, default both) with the drawn camera judged
 *                every tick: `camera-continuous`, `camera-on-own-seat`, `no-own-view-flash`
 *                (COAST-06); `--frames=<dir>` writes a PNG of the drawn view through every
 *                inversion and after every hand-back, plus the per-tick camera trace.
 *   walk-away    place at `--size=` (default 200) and look back from `--walk-away=a..b[:step]`
 *                blocks off the edge: each actor full / hull / gone from the drawn camera
 *                (`lod-switch-under-cull`, `model-vanishes`, COL-03 / FID-03), the share of the model's
 *                VISIBLE silhouette drawn (the band: at the device's ceiling spread) and the share of the
 *                shell's cubes drawn (far side included); `--bearings=N` walks N directions round the model
 *                (default 1, the low corner diagonal), `--sides` the device protocol's W/N/E/S spots
 *                (round 25f); `--frames=<dir>` keeps the pictures.
 *   <file.ts>    a module exporting `scenarios(pack: CraftmaticPack): Scenario[]`.
 *   --sneak-toggle  child-play runs only its doorway scenarios, with the touch
 *                sneak TOGGLE left on before the doorway lines (quirk
 *                `touch-sneak-toggle`).
 *   --cost       count the scripts' facade calls per tick and turn the vehicles'
 *                telemetry on: predicted ms/tick p50/p95 per phone (quirks/cost.ts),
 *                `tick-budget` warnings over 25 ms (never a failure).
 *   --shots      child-play also takes first-person pictures (after placing, after
 *                the figures lived) and writes them there as PNG.
 *   --uvfloor=v --hatch --lod   child-play's pictures through the CLIENT's eye with the device
 *                rules (the box-UV faces the device drops, coplanar fights as hatch pixels, the
 *                LOD hull by the drawn camera): `no-visible-hatch-near`, `no-dropped-face-in-view`
 *                per shot; `--hatch` also paints the hatch pixels magenta.
 *   --fov=       vertical field of view of the pictures (`--frames=`), degrees (default 70: the snapshot's assumed FOV).
 *   --client=    the client profile every client step reports for (default pixel; coaster-camera: both).
 *   --cars=      coaster-camera: ride each of these cars, 1 = the front car (`--cars=1,2,3`); default the nearest.
 *   --other-prop-lead= EXPERIMENT: the property lead for entities no player rides (COAST-06).
 *   --entity-lag= ticks the client draws entities behind the server, overriding the profile's (a sweep to match device frames, COAST-06).
 *   --laps=      coaster-camera: laps per ride (default 3).
 *   --prop-lead= ticks the client applies actor properties (a coaster car's pitch / roll / body bones) before
 *                the position sent with them, overriding the profile's (quirk `property-ahead-of-position`).
 *   --frames=    vehicles: `cockpitEye` judged from the DRAWN pose (always, since package B) also
 *                keeps a cockpit frame every 10 ticks there; `--lag=1.5,3,4` prints the lead this
 *                client would draw per candidate camera lag (the 30k / 30l brackets re-derived).
 *
 * Exit 1 for a failed, errored or unmodelled scenario, an unreadable pack,
 * a regression verdict FAIL / NOT TESTED, or no applicable selected cases. A
 * KNOWN-UNREPRODUCED regression (the case records why the simulator cannot show
 * the device bug, and the current pack passes) is listed apart and does not; nor
 * does an OPEN one (an open device defect, `open` on the case, reproduced on the
 * old pack and still on the current one: no fix has shipped).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readAddon } from '../web/src/sim/pack/pack.ts';
import { DOOR_LABEL, FAVOURITES, doorRouteCeiling } from './favourite-sets.ts';
import { runScenario, tapReachOf, type ScenarioResult } from '../web/src/sim/scenario/runner.ts';
import { markdownReport, regressionMarkdown, unmodelledTotals, type PackReport, type RegressionRow } from '../web/src/sim/scenario/report.ts';
import { childPlay, craftmaticHandlers, type Snapshot } from '../web/src/sim/adapters/craftmatic/child-play.ts';
import { readCraftmaticPack, type CraftmaticPack } from '../web/src/sim/adapters/craftmatic/pack-facts.ts';
import { REGRESSIONS, regressionCasesForSets, regressionVerdict } from '../web/src/sim/adapters/craftmatic/regressions.ts';
import { swapTreeRuntimes } from '../web/src/sim/adapters/craftmatic/runtime-swap.ts';
import { runMarketplace } from '../web/src/sim/adapters/craftmatic/marketplace.ts';
import { hopCases } from '../web/src/sim/adapters/craftmatic/hop.ts';
import { courseMarkdown, vehicleCourseHandlers, vehicleScenarios, type CourseRow } from '../web/src/sim/adapters/craftmatic/vehicle-course.ts';
import type { Scenario, StepHandler } from '../web/src/sim/scenario/types.ts';
import { execFileSync } from 'node:child_process';
import { INPUT_HANDLERS } from '../web/src/sim/input/steps.ts';
import { deviceScriptScenario, inputProbeHandlers, inputScenarios, sneakToggleScenarios, type DeviceScriptInput } from '../web/src/sim/adapters/craftmatic/input-probe.ts';
import { TICK_BUDGET_WARN_MS, parseCmvtSamples, predictedSagaMsFromReads, summarizeCost, type CostSummary } from '../web/src/sim/quirks/cost.ts';
import { COSTED_CALLS, type TickCost } from '../web/src/sim/script-host/host.ts';
import type { Simulation } from '../web/src/sim/core/simulation.ts';
import { VEHICLE_TELEMETRY_EVENT } from '../web/src/engine/bedrock-vehicle.ts';
import { attachClient, clientProfile, type ClientProfile, type ClientProfileName } from '../web/src/sim/client/camera.ts';
import { clientInvariants } from '../web/src/sim/client/invariants.ts';
import { clientSteps, coasterCameraScenarios, craftmaticSeatCamera, craftmaticSeatEye, walkAwayScenarios, type ClientShot } from '../web/src/sim/adapters/craftmatic/client-steps.ts';
import { packAppearance } from '../web/src/sim/adapters/craftmatic/drawn.ts';
import type { UvFloorModel } from '../web/src/engine/figure-holes.ts';
import type { RunOptions } from '../web/src/sim/scenario/runner.ts';

const args = process.argv.slice(2);
const flag = (n: string): string | undefined => args.find(a => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const mode = flag('scenario') ?? 'child-play';
const quick = args.includes('--quick');
const only = flag('only');
const shotsDir = flag('shots');
// `--sizes=`: child play's wand sizes; `--walk`: taps walk the child there (scenario/runner.ts `reachFor`).
const sizes = flag('sizes')?.split(',').map(Number).filter(n => Number.isFinite(n) && n > 0);
const approach = args.includes('--walk') ? 'walk' as const : 'teleport' as const;
const inputs = args.filter(a => !a.startsWith('--'));

// ─── Package B: the client's eye (web/src/sim/client) ───
const framesDir = flag('frames');
const clientFlag = flag('client') ?? (mode === 'coaster-camera' ? 'both' : 'pixel');
if (!['pixel', 'pixel-26.62', 'saga', 'saga-26.62', 'both'].includes(clientFlag)) { console.error('--client= is pixel, pixel-26.62, saga, saga-26.62 or both'); process.exit(2); }
/**
 * `saga-26.62` / `pixel-26.62`: each phone as Minecraft 1.26.62.1 draws it (`clientProfile`, derived from rounds 19c/19d
 * and 19f); `saga` is its 26.52 marker run, `pixel` its 26.51 one (both still what a phone on those versions draws).
 */
type SimClient = ClientProfileName | 'pixel-26.62' | 'saga-26.62';
const clientProfiles: SimClient[] = clientFlag === 'both' ? ['pixel', 'saga'] : [clientFlag as SimClient];
const uvFloorFlag = flag('uvfloor') as UvFloorModel | undefined;
const hatchFlag = args.includes('--hatch'), lodFlag = args.includes('--lod');
const lagsFlag = flag('lag')?.split(',').map(Number).filter(Number.isFinite);
/** `--prop-lead=N`: the client applies actor properties N ticks before the position (quirk `property-ahead-of-position`), overriding the profile's. */
const propLeadFlag = flag('prop-lead') !== undefined ? Number(flag('prop-lead')) : undefined;
/** `--other-prop-lead=N`: EXPERIMENT (COAST-06) - the lead for entities no player rides, the ridden one keeping the profile's (or --prop-lead's). */
const otherPropLeadFlag = flag('other-prop-lead') !== undefined ? Number(flag('other-prop-lead')) : undefined;
/** `--cars=1,2,3`: coaster-camera rides each of these cars from the front (1 = the front car) instead of the nearest. */
const carsFlag = flag('cars')?.split(',').map(n => Number(n) - 1).filter(n => Number.isInteger(n) && n >= 0);
/** Child-play's pictures go through the client when any device rule is asked for. */
const clientShots = !!(uvFloorFlag || hatchFlag || lodFlag);
const fovFlag = Number(flag('fov'));
const clientStepOptions = { ...(Number.isFinite(fovFlag) && fovFlag > 0 ? { fovDeg: fovFlag } : {}), ...(uvFloorFlag ? { uvFloor: uvFloorFlag } : {}), lod: lodFlag || mode === 'walk-away', paintHatch: hatchFlag, frames: !!framesDir, ...(lagsFlag?.length ? { lags: lagsFlag } : {}) };
/** The run options that attach the client and its invariants to a scenario. */
/** A finite number flag, or undefined. */
const numFlag = (name: string): number | undefined => { const v = flag(name); return v !== undefined && Number.isFinite(Number(v)) ? Number(v) : undefined; };
/** `--entity-lag=N`: the client draws entities N ticks behind the server (quirk `client-entity-lag`), overriding the profile's: a sweep that matches device frames (COAST-06). */
const entityLagFlag = numFlag('entity-lag');
/** `--laps=N`: coaster-camera laps per ride (default 3). */
const lapsFlag = numFlag('laps');
/** The client profile a run attaches: the named one with any `--prop-lead` / `--other-prop-lead` / `--entity-lag` override. */
const runProfile = (profile: SimClient): ClientProfile => ({
  ...clientProfile(profile),
  ...(propLeadFlag !== undefined && Number.isFinite(propLeadFlag) ? { propertyLeadTicks: propLeadFlag } : {}),
  ...(otherPropLeadFlag !== undefined && Number.isFinite(otherPropLeadFlag) ? { otherPropertyLeadTicks: otherPropLeadFlag } : {}),
  ...(entityLagFlag !== undefined ? { entityLagTicks: entityLagFlag } : {}),
});
/** The run options that attach the client and its invariants to a scenario. */
const clientRun = (profile: SimClient, pack?: CraftmaticPack): Pick<RunOptions, 'invariants' | 'prepare'> => ({ invariants: clientInvariants({ seatCamera: craftmaticSeatCamera(), ...(pack ? { seatEye: craftmaticSeatEye(pack) } : {}) }), prepare: (sim, player) => { attachClient(sim, player, runProfile(profile)); } });
/**
 * Two run-option sets in one: both `prepare` hooks run (cost telemetry, then the client camera) and the
 * invariants concatenate; every other key is taken from whichever set has it, the second winning.
 */
const combineRun = (a: Partial<RunOptions>, b: Partial<RunOptions>): Partial<RunOptions> => ({
  ...a, ...b,
  ...(a.invariants || b.invariants ? { invariants: [...(a.invariants ?? []), ...(b.invariants ?? [])] } : {}),
  ...(a.prepare || b.prepare ? { prepare: async (sim, player) => { await a.prepare?.(sim, player); await b.prepare?.(sim, player); } } : {}),
});
/** Write a scenario's pictures (`snapshots` and `frames`) as PNGs with a JSON of what each measured; returns how many. */
const writeShots = async (dir: string, prefix: string, r: ScenarioResult): Promise<number> => {
  let n = 0;
  mkdirSync(dir, { recursive: true });
  for (const key of ['snapshots', 'frames'] as const) {
    const shots = (r.state[key] as ClientShot[] | undefined) ?? [];
    if (!shots.length || !shots[0]!.rgb) continue;
    const index: Array<Record<string, unknown>> = [];
    for (const sh of shots) {
      const file = `${prefix}-${r.name}-${sh.name}.png`;
      await sharp(Buffer.from(sh.rgb), { raw: { width: sh.width, height: sh.height, channels: 3 } }).png().toFile(join(dir, file));
      index.push({ file, camera: sh.camera, metrics: sh.metrics ? { ...sh.metrics, entities: sh.metrics.entities.filter(e => e.state !== 'full' || e.cullDisagree).slice(0, 40) } : undefined });
      n++;
    }
    writeFileSync(join(dir, `${prefix}-${r.name}-${key}.json`), JSON.stringify(index, null, 1));
    r.state[key] = shots.map(sh => sh.name);
  }
  const trace = r.state['cameraTrace'];
  if (Array.isArray(trace) && trace.length) {
    const cols = Object.keys(trace[0] as object);
    writeFileSync(join(dir, `${prefix}-${r.name}-trace.tsv`), `${cols.join('\t')}\n${(trace as Array<Record<string, unknown>>).map(row => cols.map(c => String(row[c] ?? '')).join('\t')).join('\n')}\n`);
    r.state['cameraTrace'] = `${trace.length} rows`;
  }
  return n;
};
const packs = inputs.flatMap(p => (existsSync(p) && statSync(p).isDirectory() ? readdirSync(p).filter(f => f.endsWith('.mcaddon')).sort().map(f => join(p, f)) : [p]));

// `--runtime=tree`: run each pack's figures/rides/vehicles scripts as THIS tree builds them from the
// pack's own CONFIG (adapters/craftmatic/runtime-swap.ts) - a runtime fix measured on the packs a device ran.
const runtime = flag('runtime') ?? 'pack';
if (runtime !== 'pack' && runtime !== 'tree') { console.error('--runtime= is pack (as shipped) or tree (this tree\'s runtimes)'); process.exit(2); }
const load = async (file: string, swap = runtime === 'tree'): Promise<Awaited<ReturnType<typeof readAddon>>> => {
  const b = readFileSync(file);
  const addon = await readAddon(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, file);
  if (swap) swapTreeRuntimes(addon);
  return addon;
};
const statusLine = (r: ScenarioResult): string => `  ${r.name.padEnd(28)} ${r.status.padEnd(7)} ${String(r.violations.length).padStart(3)} violation(s) ${String(r.ticks).padStart(6)} ticks ${(r.ms / 1000).toFixed(1).padStart(6)} s${r.unmodelled.length ? `  unmodelled: ${r.unmodelled.map(u => u.member).join(', ')}` : ''}`;

let failed = 0;

// ─── --cost: facade counts and the vehicles' telemetry, turned into predicted ms/tick ───
const costOn = args.includes('--cost');
/** One scenario's cost: the predicted ms/tick from the telemetry and the facade calls per tick by script. */
interface CostRow { pack: string; scenario: string; summary: CostSummary; calls: Array<{ source: string; p50: number; p95: number; max: number; getBlockMax: number }>; maxTick?: { tick: number; calls: number } }
const costRows: CostRow[] = [];
/** The run options --cost adds: counters on, the timeline kept, the vehicles' telemetry switched on before the first step. */
const costOptions = (capture: { sim?: Simulation }): { costCounters?: boolean; keepTimeline?: boolean; prepare?: (sim: Simulation) => void } => (!costOn ? {} : {
  costCounters: true, keepTimeline: true,
  prepare: sim => { capture.sim = sim; sim.engine.emit('scriptEventReceive', { id: VEHICLE_TELEMETRY_EVENT, message: 'fast' }); },
});
const pctOf = (xs: number[], p: number): number => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]!; };
/** Fold one finished scenario into the cost table (prints its line). */
const recordCost = (pack: string, r: ScenarioResult, sim: Simulation | undefined): void => {
  if (!costOn || !sim) return;
  const text = (r.timeline ?? []).filter(e => e.kind === 'console').map(e => e.text).join('\n');
  const summary = summarizeCost(parseCmvtSamples(text));
  const log: TickCost[] = sim.host.costLog;
  const sources = new Set(log.flatMap(t => Object.keys(t.bySource)));
  const calls = [...sources].map(source => {
    const per = log.map(t => COSTED_CALLS.reduce((n, c) => n + (t.bySource[source]?.[c] ?? 0), 0));
    return { source, p50: pctOf(per, 0.5), p95: pctOf(per, 0.95), max: Math.max(0, ...per), getBlockMax: Math.max(0, ...log.map(t => t.bySource[source]?.getBlock ?? 0)) };
  }).sort((a, b) => b.max - a.max);
  const totals = log.map(t => ({ tick: t.tick, calls: Object.values(t.bySource).reduce((n, by) => n + COSTED_CALLS.reduce((m, c) => m + (by[c] ?? 0), 0), 0) }));
  const maxTick = totals.reduce<{ tick: number; calls: number } | undefined>((m, t) => (!m || t.calls > m.calls ? t : m), undefined);
  costRows.push({ pack, scenario: r.name, summary, calls, ...(maxTick ? { maxTick } : {}) });
  const s = summary;
  console.log(`      cost (PREDICTED): ${s.movingSamples ? `sweepChecks p50 ${s.sweepChecksP50} p95 ${s.sweepChecksP95}; Pixel ${s.predicted.pixel.p50}/${s.predicted.pixel.p95} ms, Saga ${s.predicted.saga.p50}/${s.predicted.saga.p95} ms (p50/p95) over ${s.movingSamples} moving samples` : 'no moving vehicle telemetry'}; busiest tick ${maxTick ? `${maxTick.tick}: ${maxTick.calls} calls` : '-'}`);
  for (const w of s.warnings) console.log(`      WARN ${w}`);
  // The block reads per tick by script, and the Saga's predicted floor from them (`SAGA_MS_PER_BLOCK_READ`, round
  // 2026-11-19a): the sweep-check line saw 2.9 ms where the Saga measured 19-27 for a runtime reading ~120 cells a tick.
  for (const source of sources) {
    const reads = log.map(t => t.bySource[source]?.getBlock ?? 0);
    const p50 = pctOf(reads, 0.5), p95 = pctOf(reads, 0.95);
    if (!p95) continue;
    const floor = Math.round(predictedSagaMsFromReads(p95) * 10) / 10;
    console.log(`      ${source}: getBlock p50 ${p50} / p95 ${p95} a tick; Saga PREDICTED floor ${Math.round(predictedSagaMsFromReads(p50) * 10) / 10} / ${floor} ms`);
    if (floor > TICK_BUDGET_WARN_MS) console.log(`      WARN tick-budget: ${source} reads ${p95} blocks a tick (p95): Saga predicted floor ${floor} ms, over ${TICK_BUDGET_WARN_MS}`);
  }
};
/** The cost table (markdown). */
const costMarkdown = (): string => {
  if (!costOn) return '';
  const lines = ['', '## Predicted cost per tick (quirks/cost.ts: PREDICTED from device telemetry, never measured here)', '',
    '| pack | scenario | moving samples | sweepChecks p50 / p95 | Pixel ms p50 / p95 | Saga ms p50 / p95 | busiest tick (calls) | top script: calls/tick p50 / p95 / max (getBlock max) |', '|---|---|---|---|---|---|---|---|'];
  for (const c of costRows) {
    const s = c.summary, top = c.calls[0];
    lines.push(`| ${c.pack} | ${c.scenario} | ${s.movingSamples} | ${s.movingSamples ? `${s.sweepChecksP50} / ${s.sweepChecksP95}` : '-'} | ${s.movingSamples ? `${s.predicted.pixel.p50} / ${s.predicted.pixel.p95}` : '-'} | ${s.movingSamples ? `${s.predicted.saga.p50} / ${s.predicted.saga.p95}` : '-'} | ${c.maxTick ? `${c.maxTick.tick} (${c.maxTick.calls})` : '-'} | ${top ? `${top.source}: ${top.p50} / ${top.p95} / ${top.max} (${top.getBlockMax})` : '-'} |`);
  }
  const warns = costRows.flatMap(c => c.summary.warnings.map(w => `- ${c.pack} \`${c.scenario}\`: ${w}`));
  lines.push('', warns.length ? '### tick-budget warnings' : 'No `tick-budget` warning (predicted p95 under 25 ms everywhere).', '', ...warns);
  return `${lines.join('\n')}\n`;
};
/** Every note of the results, for the markdown of the input scenarios (the replay log and the probes' readings). */
const notesMarkdown = (reports: readonly PackReport[]): string => {
  const lines = ['', '## Notes', ''];
  for (const r of reports) for (const res of r.results) for (const n of res.notes) lines.push(`- **${r.pack}** \`${res.name}\`: ${n.replace(/\|/g, '\\|')}`);
  return `${lines.join('\n')}\n`;
};

// ─── --device-script: an adb round's tools, read from disk (or from git at --tool-rev) ───
const deviceFile = flag('device-script');
const toolRev = flag('tool-rev');
/** A tool's text by the path a round script names: Git Bash paths (`/c/...`) read as Windows ones; `scripts/` tools at `--tool-rev` when given. */
const readTool = (path: string): string | undefined => {
  const p = path.replace(/^\/([a-zA-Z])\//, (_m, d: string) => `${d.toUpperCase()}:/`);
  if (toolRev && /[\\/]craftmatic[\\/]scripts[\\/][^\\/]+$/.test(p)) {
    try { return execFileSync('git', ['show', `${toolRev}:scripts/${basename(p)}`], { encoding: 'utf8' }); } catch { return undefined; }
  }
  return existsSync(p) ? readFileSync(p, 'utf8') : undefined;
};
const devicePin = flag('device-pin')?.split(',').map(Number);
const deviceInput = (): DeviceScriptInput | undefined => {
  if (!deviceFile) return undefined;
  const text = readTool(resolve(deviceFile).replace(/\\/g, '/'));
  if (text === undefined) { console.error(`--device-script: cannot read ${deviceFile}`); process.exit(2); }
  const devArgs = flag('device-args');
  return { file: resolve(deviceFile).replace(/\\/g, '/'), text, args: devArgs !== undefined ? [devArgs] : [], readTool, ...(devicePin?.length === 3 && devicePin.every(Number.isFinite) ? { pin: { x: devicePin[0]!, y: devicePin[1]!, z: devicePin[2]! } } : {}) };
};
/** The input module's step handlers on top of a pack's. */
const withInput = (pack: CraftmaticPack, addon: Awaited<ReturnType<typeof readAddon>>, base: Record<string, StepHandler>): Record<string, StepHandler> => ({ ...base, ...INPUT_HANDLERS, ...inputProbeHandlers(pack, addon, deviceInput()) });

if (mode === 'regressions') {
  const newDir = flag('new');
  if (!newDir) { console.error('--scenario=regressions needs --new=<dir> (the current tree\'s packs)'); process.exit(2); }
  // `--sets=a,b`: only the cases whose pack is one of those sets (a gate over named sets builds only theirs).
  const setsFlag = flag('sets');
  const forSets = setsFlag ? regressionCasesForSets(REGRESSIONS, setsFlag.split(',').filter(Boolean)) : REGRESSIONS;
  const selected = forSets.filter(c => !only || c.id.includes(only));
  if (!selected.length && setsFlag) { console.log(`Regression selection: no case names a pack of --sets=${setsFlag}; nothing to judge`); process.exit(0); }
  if (!selected.length) { console.error(`--scenario=regressions selected no cases${only ? ` for --only=${only}` : ''}`); process.exit(2); }
  console.log(`Regression selection: ${selected.length}/${REGRESSIONS.length} case(s)${only ? ` (--only=${only})` : ''}`);
  const rows: RegressionRow[] = [];
  let notTested = 0;
  const known: string[] = [], open: string[] = [];
  for (const c of selected) {
    // The OLD side is always the pack as the device ran it (it must reproduce); only the new side takes `--runtime`.
    const run = async (file: string, swap: boolean): Promise<RegressionRow['old']> => {
      if (!existsSync(file)) return { error: `missing ${file}` };
      const addon = await load(file, swap);
      const pack = readCraftmaticPack(addon);
      if (!pack) return { error: `${file} is not a craftmatic pack` };
      const r = await runScenario(c.scenario(pack), [addon], { handlers: withInput(pack, addon, craftmaticHandlers(pack, addon)) });
      const j = c.judge(r, pack);
      const failedSteps = r.steps.filter(s => !s.ok).map(s => `${s.label}: ${s.error}`);
      if (r.status === 'unknown' || r.status === 'error' || failedSteps.length) {
        return { error: `${file}: ${r.status}${failedSteps.length ? `; ${failedSteps.join('; ')}` : ''}${r.unmodelled.length ? `; unmodelled ${r.unmodelled.map(u => u.member).join(', ')}` : ''}` };
      }
      // A targeted symptom can be fixed while another invariant fails. Put
      // that failure first so a red verdict never prints only success text.
      const otherFailures = r.status === 'fail' && !j.reproduced
        ? r.violations.map(v => `[${v.invariant}] ${v.message}`).join('; ')
        : '';
      const evidence = otherFailures ? `${otherFailures}; targeted check: ${j.evidence}` : j.evidence;
      return { reproduced: j.reproduced, ...(j.attribution ? { attribution: j.attribution } : {}), ...(j.untested ? { untested: j.untested } : {}), evidence, status: r.status, ms: r.ms };
    };
    const oldR = await run(c.oldPack, false), newR = await run(resolve(newDir, `${c.newStem}.mcaddon`), runtime === 'tree');
    const v = regressionVerdict(c, oldR, newR), verdict = v.verdict;
    if (v.failing) failed++;
    if (v.notTested) notTested++;
    if (v.known) known.push(c.id);
    if (v.open) open.push(c.id);
    rows.push({ id: c.id, title: c.title, evidence: c.evidence, expectNew: c.expectNew, old: oldR, new: newR, verdict, ...(c.limits ? { limits: c.limits } : {}) });
    console.log(`${c.id}: old ${'error' in oldR ? oldR.error : oldR.reproduced ? `REPRODUCED${oldR.attribution ? ` (${oldR.attribution})` : ''}` : 'not reproduced'}; new ${'error' in newR ? newR.error : newR.reproduced ? `REPRODUCED${newR.attribution ? ` (${newR.attribution})` : ''}` : 'not reproduced'} -> ${verdict}`);
    for (const [k, x] of [['old', oldR], ['new', newR]] as const) if (!('error' in x)) console.log(`    ${k}: ${x.evidence.slice(0, 300)}`);
  }
  const md = regressionMarkdown(rows);
  if (flag('md')) writeFileSync(flag('md')!, md);
  if (flag('json')) writeFileSync(flag('json')!, JSON.stringify(rows, null, 1));
  console.log(`\n${rows.length} selected regression(s); ${failed - notTested} failed; ${notTested} not tested; ${known.length} known-unreproduced; ${open.length} open.`);
  // Listed on their own: these pass only their current-pack check (the old pack never showed the device bug here).
  if (known.length) console.log(`KNOWN-UNREPRODUCED (not failing the run): ${known.join(', ')}`);
  // Open device defects reproduced on both packs: the simulator shows them; no fix has shipped yet.
  if (open.length) console.log(`OPEN (reproduced, not fixed; not failing the run): ${open.join(', ')}`);
  process.exit(failed ? 1 : 0);
}

if (mode === 'hop') {
  const named = async (n: string): Promise<Awaited<ReturnType<typeof load>> | undefined> => { const f = flag(n); return f ? load(f) : undefined; };
  const slide = await named('slide');
  // `--car=same`: the slide pack's own car (a set with both, 10797).
  const cases = hopCases({ coaster: await named('coaster'), flyer: await named('flyer'), slide, car: flag('car') === 'same' ? slide : await named('car') });
  if (!cases.length) { console.error('--scenario=hop needs --coaster= and --flyer=, and/or --slide= and --car='); process.exit(2); }
  const report: PackReport = { pack: 'hop', results: [], ms: 0 };
  const t0 = performance.now();
  for (const c of cases) {
    if (only && !c.scenario.name.includes(only)) continue;
    const r = await runScenario(c.scenario, c.addons, { handlers: c.handlers });
    report.results.push(r);
    if (r.status !== 'pass') failed++;
    console.log(statusLine(r));
    for (const v of r.violations) console.log(`      [${v.invariant}] ${v.message.slice(0, 220)}`);
    for (const st of r.steps.filter(x => !x.ok)) console.log(`      step ${st.label} ERROR: ${st.error}`);
    for (const n of r.notes) console.log(`      ${n.slice(0, 260)}`);
  }
  report.ms = Math.round(performance.now() - t0);
  if (flag('md')) writeFileSync(flag('md')!, markdownReport([report]));
  if (flag('json')) writeFileSync(flag('json')!, JSON.stringify([report], null, 1));
  if (!report.results.length) console.error('hop: NOT TESTED — no scenarios matched');
  process.exit(failed || !report.results.length ? 1 : 0);
}

if (!packs.length) { console.error('usage: bun scripts/sim.ts <pack.mcaddon | dir>… [--scenario=child-play|regressions|vehicles|coaster-camera|walk-away|<file.ts>] [--json=] [--md=] [--quick] [--only=] [--new=<dir>] [--runtime=pack|tree] [--client=pixel|pixel-26.62|saga|saga-26.62|both] [--frames=<dir>] [--lag=1.5,3,4] [--prop-lead=N] [--entity-lag=N] [--laps=N] [--cars=1,2,3] [--uvfloor=v] [--hatch] [--lod] [--walk-away=a..b[:step]] [--bearings=N] [--sides] [--size=200]'); process.exit(2); }

// `coaster-camera` and `walk-away` (package B): the drawn camera judged every tick, per client profile.
if (mode === 'coaster-camera' || mode === 'walk-away') {
  const reports: PackReport[] = [];
  const walk = (flag('walk-away') ?? '40..120').split(/\.\.|:/).map(Number);
  const size = Number(flag('size') ?? 200);
  const summary: string[] = [];
  for (const file of packs) {
    const t0 = performance.now();
    const report: PackReport = { pack: basename(file), results: [], ms: 0 };
    try {
      const addon = await load(file);
      const pack = readCraftmaticPack(addon);
      if (!pack) { report.error = 'not a craftmatic pack'; failed++; reports.push(report); continue; }
      report.label = pack.placement.label;
      for (const profile of clientProfiles) {
        const scenarios = (mode === 'coaster-camera' ? coasterCameraScenarios(pack, profile, lapsFlag ?? 3, carsFlag) : walkAwayScenarios(pack, size, walk[0] ?? 40, walk[1] ?? 120, walk[2] ?? 10, Number(flag('bearings') ?? 1), { cardinal: args.includes('--sides') })).filter(s => !only || s.name.includes(only));
        if (!scenarios.length) { console.log(`${report.pack}: nothing to run for ${mode} (${mode === 'coaster-camera' ? 'no coaster cars' : `no ${size} percent size`})`); continue; }
        for (const s of scenarios) {
          const fresh = await load(file);
          const p = readCraftmaticPack(fresh)!;
          const appearance = packAppearance(fresh);
          const r = await runScenario(s, [fresh], { handlers: { ...craftmaticHandlers(p, fresh), ...clientSteps(p, appearance, clientStepOptions, profile) }, ...clientRun(profile, p) });
          const written = framesDir ? await writeShots(framesDir, basename(file, '.mcaddon'), r) : 0;
          for (const key of ['snapshots', 'frames', 'cameraTrace'] as const) if (Array.isArray(r.state[key])) r.state[key] = `${(r.state[key] as unknown[]).length} (not written: no --frames=)`;
          report.results.push(r);
          if (r.status !== 'pass') failed++;
          console.log(statusLine(r) + (written ? `  ${written} picture(s) -> ${framesDir}` : ''));
          for (const v of r.violations) console.log(`      [${v.invariant}] ${v.message.slice(0, 260)}`);
          for (const st of r.steps.filter(x => !x.ok)) console.log(`      step ${st.label} ERROR: ${st.error}`);
          for (const n of r.notes) console.log(`      ${n.slice(0, 400)}`);
          const cc = r.state['coasterCamera'] as Record<string, unknown> | undefined;
          if (cc) summary.push(`| ${report.pack} | ${profile} | ${cc['entityLagTicks']} | ${cc['laps']} | ${cc['animations']} | ${Number(cc['worstTurnDeg']).toFixed(1)} | ${Number(cc['worstJumpBlocks']).toFixed(2)} | ${Number(cc['worstLead']).toFixed(2)} | ${cc['ownFrames']} | ${r.status} | ${r.violations.length} |`);
          const wa = r.state['walkAway'] as Array<Record<string, number>> | undefined;
          // Each row: full/hull/gone actors, the visible share drawn (its band at the device's ceiling spread), the cube share.
          if (wa) summary.push(`| ${report.pack} | ${profile} | ${size} | ${(wa as Array<Record<string, unknown>>).map(x => `${x['side'] !== undefined ? `${x['side']} ` : x['bearing'] !== undefined ? `b${x['bearing']} ` : ''}${x['distance']}: ${x['full']}/${x['hull']}/${x['gone']} (visible ${Math.round(Number(x['visibleShare']) * 100)} [${(x['visibleBand'] as number[] | undefined)?.map(v => Math.round(v * 100)).join('-') ?? '-'}], cubes ${Math.round(Number(x['shellCubeShare']) * 100)} percent)`).join(', ')} | ${r.status} | ${r.violations.length} |`);
        }
      }
    } catch (e) { failed++; report.error = (e as Error).message; console.log(`${report.pack}: ERROR ${report.error}`); }
    report.ms = Math.round(performance.now() - t0);
    reports.push(report);
  }
  const head = mode === 'coaster-camera'
    ? ['| pack | client | entity lag | laps | animations | worst turn deg/frame | worst eye jump | worst seat lead | own-view frames | status | violations |', '|---|---|---|---|---|---|---|---|---|---|---|']
    : ['| pack | client | size | distance: full/hull/gone | status | violations |', '|---|---|---|---|---|---|'];
  const table = `## ${mode === 'coaster-camera' ? 'The coaster camera, drawn' : `Walking away at ${size} percent`}\n\n${[...head, ...summary].join('\n')}\n`;
  console.log(`\n${table}`);
  if (flag('md')) writeFileSync(flag('md')!, `${table}\n${markdownReport(reports)}`);
  if (flag('json')) writeFileSync(flag('json')!, JSON.stringify(reports, null, 1));
  if (!reports.some(r => r.results.length)) console.error(`${mode}: NOT TESTED — no scenarios ran`);
  process.exit(failed || !reports.some(r => r.results.length) ? 1 : 0);
}


if (mode === 'marketplace') {
  // T02: a store-ready pack played as a Marketplace reviewer and a child would (adapters/craftmatic/marketplace.ts).
  // `--reference=<dir>`: the same models built without brickBlocks / compactColliderStates, matched by file name, for the collider parity scenario.
  const referenceDir = flag('reference');
  const reports: PackReport[] = [];
  for (const file of packs) {
    const t0 = performance.now();
    const report: PackReport = { pack: basename(file), results: [], ms: 0 };
    try {
      const b = readFileSync(file);
      const refFile = referenceDir ? join(referenceDir, basename(file)) : undefined;
      if (refFile && !existsSync(refFile)) console.log(`${report.pack}: no reference twin at ${refFile}; collider parity NOT TESTED`);
      const { pack, results } = await runMarketplace(new Uint8Array(b), { source: file, ...(only ? { only } : {}), ...(quick ? { quick: true } : {}), ...(refFile && existsSync(refFile) ? { reference: new Uint8Array(readFileSync(refFile)) } : {}) });
      report.label = pack?.placement.label;
      console.log(`${report.pack}: ${results.length} marketplace scenarios`);
      for (const r of results) {
        report.results.push(r);
        if (r.status !== 'pass') failed++;
        console.log(statusLine(r));
        for (const v of r.violations) console.log(`      [${v.invariant}] ${v.message.slice(0, 260)}`);
        for (const st of r.steps.filter(x => !x.ok)) console.log(`      step ${st.label} ERROR: ${st.error}`);
        for (const n of r.notes) console.log(`      note: ${n.slice(0, 200)}`);
      }
    } catch (e) { failed++; report.error = (e as Error).message; console.log(`${report.pack}: ERROR ${report.error}`); }
    report.ms = Math.round(performance.now() - t0);
    reports.push(report);
  }
  console.log(`
${reports.length} packs; ${reports.flatMap(r => r.results).length} scenarios; ${failed} failed.`);
  if (flag('md')) writeFileSync(flag('md')!, markdownReport(reports));
  if (flag('json')) writeFileSync(flag('json')!, JSON.stringify(reports.map(r => ({ ...r, results: r.results.map(x => { const { timeline: _t, ...rest } = x; return rest; }) })), null, 1));
  if (!reports.some(r => r.results.length)) console.error('marketplace: NOT TESTED — no scenarios ran');
  process.exit(failed || !reports.some(r => r.results.length) ? 1 : 0);
}

if (mode === 'vehicles') {
  const reports: PackReport[] = [], rows: CourseRow[] = [];
  let selected = 0;
  for (const file of packs) {
    const t0 = performance.now();
    const report: PackReport = { pack: basename(file), results: [], ms: 0 };
    try {
      const addon = await load(file);
      const pack = readCraftmaticPack(addon);
      if (!pack) { report.error = 'not a craftmatic pack'; failed++; reports.push(report); continue; }
      report.label = pack.placement.label;
      const scenarios = vehicleScenarios(pack).filter(s => !only || s.name.includes(only));
      selected += scenarios.length;
      console.log(`${report.pack}: ${scenarios.length} scripted vehicle(s)`);
      for (const s of scenarios) {
        const fresh = await load(file);
        const p = readCraftmaticPack(fresh)!;
        const capture: { sim?: Simulation } = {};
        const scen = costOn ? { ...s, allowLines: [...(s.allowLines ?? []), /CMVT|CMCAM/] } : s;
        // The client's `cockpitEye` (judged from the DRAWN pose) takes the course's step kind over; the course's other steps stay its own.
        const profile = clientProfiles[0]!;
        const { cockpitEye } = clientSteps(p, packAppearance(fresh), clientStepOptions, profile);
        const r = await runScenario(scen, [fresh], { handlers: withInput(p, fresh, { ...craftmaticHandlers(p, fresh), ...vehicleCourseHandlers(p), cockpitEye: cockpitEye! }), ...combineRun(costOptions(capture), clientRun(profile, p)) });
        if (framesDir) await writeShots(framesDir, basename(file, '.mcaddon'), r);
        for (const key of ['snapshots', 'frames', 'cameraTrace'] as const) if (Array.isArray(r.state[key])) r.state[key] = `${(r.state[key] as unknown[]).length} (not written: no --frames=)`;
        report.results.push(r);
        rows.push(...((r.state['course'] as CourseRow[] | undefined) ?? []));
        if (r.status !== 'pass') failed++;
        console.log(statusLine(r));
        recordCost(report.pack, r, capture.sim);
        delete r.timeline;
        for (const v of r.violations) console.log(`      [${v.invariant}] ${v.message.slice(0, 220)}`);
        for (const st of r.steps.filter(x => !x.ok)) console.log(`      step ${st.label} ERROR: ${st.error}`);
        for (const n of r.notes) console.log(`      ${n.slice(0, 400)}`);
      }
    } catch (e) { failed++; report.error = (e as Error).message; console.log(`${report.pack}: ERROR ${report.error}`); }
    report.ms = Math.round(performance.now() - t0);
    reports.push(report);
  }
  const table = courseMarkdown(rows, 'The vehicle course (stick forward only)');
  console.log(`\n${table}`);
  if (flag('md')) writeFileSync(flag('md')!, `${table}\n${markdownReport(reports)}${costMarkdown()}`);
  if (flag('json')) writeFileSync(flag('json')!, JSON.stringify({ course: rows, reports, ...(costOn ? { cost: costRows } : {}) }, null, 1));
  if (!selected) {
    console.error(`vehicles: NOT TESTED — no scripted vehicles matched${only ? ` --only=${only}` : ''} in ${reports.length} pack(s)`);
    // `--allow-none`: packs with no vehicle are not a failure (a gate over named sets that may have none).
    process.exit(args.includes('--allow-none') ? 0 : 1);
  }
  process.exit(failed ? 1 : 0);
}

if (mode === 'input') {
  const reports: PackReport[] = [];
  const device = deviceInput();
  let selected = 0;
  for (const file of packs) {
    const t0 = performance.now();
    const report: PackReport = { pack: basename(file), results: [], ms: 0 };
    try {
      const addon = await load(file);
      const pack = readCraftmaticPack(addon);
      if (!pack) { report.error = 'not a craftmatic pack'; failed++; reports.push(report); continue; }
      report.label = pack.placement.label;
      // A device-script run replays the script only; otherwise every input scenario of the pack.
      const scenarios = (device ? [deviceScriptScenario(device)] : inputScenarios(pack)).filter(s => !only || s.name.includes(only));
      selected += scenarios.length;
      console.log(`${report.pack}: ${scenarios.length} input scenario(s)`);
      for (const s of scenarios) {
        const fresh = await load(file);
        const p = readCraftmaticPack(fresh)!;
        const capture: { sim?: Simulation } = {};
        const scen = costOn ? { ...s, allowLines: [...(s.allowLines ?? []), /CMVT|CMCAM/] } : s;
        const r = await runScenario(scen, [fresh], { handlers: withInput(p, fresh, craftmaticHandlers(p, fresh)), ...costOptions(capture) });
        report.results.push(r);
        if (r.status !== 'pass') failed++;
        console.log(statusLine(r));
        for (const v of r.violations) console.log(`      [${v.invariant}] ${v.message.slice(0, 260)}`);
        for (const st of r.steps.filter(x => !x.ok)) console.log(`      step ${st.label} ERROR: ${st.error}`);
        for (const n of r.notes) console.log(`      ${n.slice(0, 400)}`);
        recordCost(report.pack, r, capture.sim);
        delete r.timeline;
      }
    } catch (e) { failed++; report.error = (e as Error).message; console.log(`${report.pack}: ERROR ${report.error}`); }
    report.ms = Math.round(performance.now() - t0);
    reports.push(report);
  }
  if (flag('md')) writeFileSync(flag('md')!, `${markdownReport(reports, 'Simulator input run')}${notesMarkdown(reports)}${costMarkdown()}`);
  if (flag('json')) writeFileSync(flag('json')!, JSON.stringify({ reports, ...(costOn ? { cost: costRows } : {}) }, null, 1));
  if (!selected) { console.error(`input: NOT TESTED — no input scenarios matched${only ? ` --only=${only}` : ''}`); process.exit(1); }
  process.exit(failed ? 1 : 0);
}

let custom: ((pack: CraftmaticPack) => Scenario[]) | undefined;
if (mode !== 'child-play') {
  const mod = await import(pathToFileURL(resolve(mode)).href) as { scenarios?: (pack: CraftmaticPack) => Scenario[] };
  if (typeof mod.scenarios !== 'function') { console.error(`${mode} exports no scenarios(pack) function`); process.exit(2); }
  custom = mod.scenarios;
}

const reports: PackReport[] = [];
for (const file of packs) {
  const t0 = performance.now();
  const report: PackReport = { pack: basename(file), results: [], ms: 0 };
  try {
    const addon = await load(file);
    const cp = childPlay(addon, { quick, shots: !!shotsDir, ...(sizes?.length ? { sizes } : {}) });
    if (!cp) { failed++; report.error = 'not a craftmatic pack (no scripts/placement.js)'; reports.push(report); console.log(`${report.pack}: ${report.error}`); continue; }
    report.label = cp.pack.placement.label;
    const base = custom ? custom(cp.pack) : cp.scenarios;
    // `--sneak-toggle`: only the doorway scenarios, each with the touch sneak toggle left ON before its lines.
    const scenarios = (args.includes('--sneak-toggle') ? sneakToggleScenarios(base) : base).filter(s => !only || s.name.includes(only));
    console.log(`${report.pack}: ${scenarios.length} scenarios`);
    for (const s of scenarios) {
      // Each scenario on a fresh world: the add-on is read again so no state leaks between them. With a device
      // rule asked for (--uvfloor/--hatch/--lod) the pictures are the CLIENT's (client-steps.ts `snapshot`).
      const fresh = await load(file);
      const capture: { sim?: Simulation } = {};
      const scen = costOn ? { ...s, allowLines: [...(s.allowLines ?? []), /CMVT|CMCAM/] } : s;
      const profile = clientProfiles[0]!;
      const handlers = { ...cp.handlers, ...INPUT_HANDLERS, ...(clientShots ? { snapshot: clientSteps(cp.pack, packAppearance(fresh), clientStepOptions, profile)['snapshot']! } : {}) };
      const r = await runScenario(scen, [fresh], { handlers, approach, ...combineRun(costOptions(capture), clientShots ? clientRun(profile, cp.pack) : {}) });
      recordCost(report.pack, r, capture.sim);
      delete r.timeline;
      // Pictures go to --shots as PNG files; the report keeps their names only.
      const shots = (r.state['snapshots'] as Snapshot[] | undefined) ?? [];
      if (shots.length && shotsDir) {
        if (clientShots) await writeShots(shotsDir, basename(file, '.mcaddon'), r);
        else {
          mkdirSync(shotsDir, { recursive: true });
          for (const sh of shots) await sharp(Buffer.from(sh.rgb), { raw: { width: sh.width, height: sh.height, channels: 3 } }).png().toFile(join(shotsDir, `${basename(file, '.mcaddon')}-${r.name}-${sh.name}.png`));
        }
      }
      r.state['snapshots'] = shots.map(sh => sh.name);
      report.results.push(r);
      if (r.status !== 'pass') failed++;
      console.log(statusLine(r));
      for (const v of r.violations) console.log(`      [${v.invariant}] ${v.message.slice(0, 220)}`);
      for (const st of r.steps.filter(x => !x.ok)) console.log(`      step ${st.label} ERROR: ${st.error}`);
    }
  } catch (e) { failed++; report.error = (e as Error).message; console.log(`${report.pack}: ERROR ${report.error}`); }
  report.ms = Math.round(performance.now() - t0);
  reports.push(report);
}
const ranking = unmodelledTotals(reports.flatMap(r => r.results));
console.log(`\n${reports.length} packs; ${reports.flatMap(r => r.results).length} scenarios; ${failed} failed. Unmodelled: ${ranking.length ? ranking.map(u => `${u.member} x${u.count}`).join(', ') : 'none'}`);
if (flag('md')) writeFileSync(flag('md')!, `${markdownReport(reports)}${args.includes('--sneak-toggle') ? notesMarkdown(reports) : ''}${costMarkdown()}`);
if (flag('json')) writeFileSync(flag('json')!, JSON.stringify(costOn ? { reports, cost: costRows } : reports, null, 1));
if (!reports.some(r => r.results.length)) console.error(`${mode}: NOT TESTED — no scenarios ran`);
// `--door-ceilings` (with `--walk`): the doors per favourite not reached on foot where the model draws a route, against
// `FAVOURITE_DOOR_ROUTES_PACK_AT_100` (audit 2026-11-15 A-20; the ceiling only goes down).
let ceilingOver = 0;
if (args.includes('--door-ceilings')) {
  for (const r of reports) {
    const set = basename(r.pack).replace(/\.mcaddon$/, '').split('-')[0]!;
    if (!FAVOURITES.includes(set)) continue;
    const doors = new Set(r.results.filter(x => x.name.startsWith('place-100')).flatMap(x => tapReachOf(x.state)).filter(t => !t.onFoot && t.byModel === false && DOOR_LABEL.test(t.label)).map(t => t.label));
    const c = doorRouteCeiling(set, doors.size);
    if (c.over) { ceilingOver++; console.log(`DOOR CEILING ${set}: ${doors.size} door(s) the pack's colliders keep from a walk the model draws (${[...doors].join(', ')}), ceiling ${c.ceiling}`); }
    else if (c.under) console.log(`DOOR CEILING ${set}: ${doors.size} below its ceiling ${c.ceiling} - lower FAVOURITE_DOOR_ROUTES_PACK_AT_100`);
  }
  console.log(`door ceilings: ${ceilingOver ? `${ceilingOver} favourite(s) over` : 'none over'}`);
}
process.exit(failed || ceilingOver || !reports.some(r => r.results.length) ? 1 : 0);
