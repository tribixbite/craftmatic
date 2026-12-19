/**
 * FIG-09 (corpus): 11389 Project Hail Mary exported through the real pipeline (as `scripts/_playable_ref.ts` does)
 * ships Rocky as a walking creature: a figure entity in the creature family whose geometry carries five limb bones,
 * whose client walk keeps each planted foot still on the ground as the entity walks (posed through the shipped bones
 * with the offline bone model, `boneTransforms`), and who walks about the model on the simulator without standing in
 * a wall or over a drop. Skipped without clego's corpus and LDraw library.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readAddon, type Addon, type Pack } from '../web/src/sim/pack/pack.js';

const CORPUS = 'C:/git/clego/lego_sets';
const SOURCE = `${CORPUS}/DbixConvV3/11389.ldr`;
const LDRAW_ROOT = 'C:/git/clego/extracted/studio_release/app/ldraw';
const HAVE = existsSync(LDRAW_ROOT) && existsSync(SOURCE);
const LABEL = 'Project Hail Mary (11389-1)';

/** Build the pack in-process the way `_playable_ref.ts` does. */
async function buildPack(): Promise<{ bytes: ArrayBuffer; warnings: string[] }> {
  const { parseLDrawDocument, embeddedPartTexts } = await import('../web/src/engine/ldraw-parser.js');
  const { seedDatTexts, setLDrawRoot } = await import('../web/src/engine/ldraw-geometry.js');
  const { synthesizeLSynth } = await import('../web/src/engine/lsynth.js');
  const { runSchemPipeline } = await import('../web/src/engine/schem-pipeline.js');
  const { planResolutionAtCell, spanOfBricks, DEFAULT_SCHEM_SETTINGS } = await import('../web/src/engine/schem-settings.js');
  const { planAddonScale } = await import('../web/src/engine/addon-scale.js');
  const { LDU_PER_BLOCK } = await import('../web/src/engine/lego-scale.js');
  setLDrawRoot(LDRAW_ROOT);
  const doc = parseLDrawDocument(synthesizeLSynth(readFileSync(SOURCE, 'utf8')).text);
  seedDatTexts(embeddedPartTexts(doc));
  const scale = planAddonScale(doc.bricks, 'auto', LABEL);
  const plan = planResolutionAtCell(spanOfBricks(doc.bricks), scale.lduPerBlock);
  const result = await runSchemPipeline({
    source: { kind: 'bricks', bricks: doc.bricks, colorSpace: 'ldraw', options: { cellLDU: plan.cellLDU, maxDim: 700 } },
    format: 'mcaddon', packStem: '11389', packLabel: LABEL, profile: DEFAULT_SCHEM_SETTINGS.profile,
    lightFill: false, shapes: false, vehicleMode: 'auto', vehicleFacing: 'auto', entityQuality: 'balanced',
    buildingFidelity: 'bricks', modelScale: Math.round(LDU_PER_BLOCK / plan.cellLDU * 1000) / 1000, lod: 'hull',
  });
  const bytes = result.bytes!;
  return { bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, warnings: result.mcpack?.warnings ?? [] };
}

/** The file of `addon` whose path ends with `suffix`, parsed as JSON. */
function json(addon: Addon, suffix: RegExp): { pack: Pack; path: string; value: any } {
  for (const pack of addon.packs) for (const [path, data] of pack.files) if (suffix.test(path)) return { pack, path, value: JSON.parse(new TextDecoder().decode(data)) };
  throw new Error(`no file matching ${suffix}`);
}

describe.skipIf(!HAVE)('11389 Rocky walks as a creature (FIG-09, corpus)', () => {
  let built: Promise<{ bytes: ArrayBuffer; warnings: string[] }> | undefined;
  const pack = (): Promise<{ bytes: ArrayBuffer; warnings: string[] }> => (built ??= buildPack());

  it('ships Rocky as a creature figure with five limb bones, his misplaced limb clipped back on', async () => {
    const { bytes, warnings } = await pack();
    expect(warnings.some(w => /^Creatures \(set canon 11389\): 2 source placements put right/.test(w)), 'the canon correction').toBe(true);
    expect(warnings.some(w => /^Creature Rocky: 13 parts, 5 limbs/.test(w)), 'Rocky found').toBe(true);
    expect(warnings.filter(w => /Left out .* loose parts/.test(w)).join(' ')).not.toMatch(/39262|bl_7610|76116|4740/);
    const addon = await readAddon(bytes, '11389');
    const behaviour = json(addon, /entities\/.*_fig\d+\.json$/);
    // Of the pack's figures, the one in the creature family is Rocky.
    const creatures: string[] = [];
    for (const p of addon.packs) for (const [path, data] of p.files) {
      if (!/entities\/.*_fig\d+\.json$/.test(path)) continue;
      const e = JSON.parse(new TextDecoder().decode(data))['minecraft:entity'];
      if ((e.components['minecraft:type_family']?.family ?? []).includes('craftmatic_creature')) creatures.push(e.description.identifier);
    }
    void behaviour;
    expect(creatures).toHaveLength(1);
    const id = creatures[0]!.split(':')[1]!;
    const geo = json(addon, new RegExp(`models/entity/${id}\\.geo\\.json$`)).value['minecraft:geometry'] as Array<{ bones: Array<{ name: string }> }>;
    const bones = new Set(geo.flatMap(g => g.bones.map(b => b.name)));
    expect([0, 1, 2, 3, 4].every(k => bones.has(`leg${k}`) && bones.has(`leg${k}_lift`))).toBe(true);
    expect(bones.has('leg5')).toBe(false);
    // Every limb carries geometry: some cube hangs under each leg's lift bone.
    const parentOf = new Map(geo.flatMap(g => (g.bones as Array<{ name: string; parent?: string }>).map(b => [b.name, b.parent])));
    const under = (bone: string, leg: string): boolean => { for (let b: string | undefined = bone; b; b = parentOf.get(b)) if (b === leg) return true; return false; };
    for (let k = 0; k < 5; k++) {
      const cubes = geo.flatMap(g => (g.bones as Array<{ name: string; cubes?: unknown[] }>).filter(b => under(b.name, `leg${k}`)).flatMap(b => b.cubes ?? []));
      expect(cubes.length, `leg${k} cubes`).toBeGreaterThan(0);
    }
  }, 600_000);

  it("walks his shipped bones so a planted foot stays put on the ground while he walks", async () => {
    const { bytes } = await pack();
    const addon = await readAddon(bytes, '11389');
    const { compileMolang } = await import('../web/src/ui/addon-preview-data.js');
    const { boneTransforms, apply, drawnCubeBox } = await import('../web/src/engine/bedrock-geometry-faces.js');
    let id = '';
    for (const p of addon.packs) for (const [path, data] of p.files) {
      if (!/entities\/.*_fig\d+\.json$/.test(path)) continue;
      const e = JSON.parse(new TextDecoder().decode(data))['minecraft:entity'];
      if ((e.components['minecraft:type_family']?.family ?? []).includes('craftmatic_creature')) id = e.description.identifier.split(':')[1];
    }
    const client = json(addon, new RegExp(`entity/${id}\\.entity\\.json$`)).value['minecraft:client_entity'].description;
    const animId = client.animations.walk as string;
    const anim = json(addon, new RegExp(`animations/${id}\\.animation\\.json$`)).value.animations[animId];
    const geos = json(addon, new RegExp(`models/entity/${id}\\.geo\\.json$`)).value['minecraft:geometry'] as Array<{ bones: Array<{ name: string; parent?: string; pivot: [number, number, number]; rotation?: [number, number, number]; cubes?: Array<{ origin: number[]; size: number[]; inflate?: number }> }> }>;
    const bones = geos[0]!.bones.map(b => ({ name: b.name, pivot: b.pivot, ...(b.rotation ? { rotation: b.rotation } : {}), ...(b.parent ? { parent: b.parent } : {}) }));
    const parentOf = new Map(bones.map(b => [b.name, b.parent]));
    const legOf = (bone: string): number => { for (let b: string | undefined = bone; b; b = parentOf.get(b)) { const m = /^leg(\d)$/.exec(b); if (m) return Number(m[1]); } return -1; };
    // Each leg's lowest drawn cube corner in the bind pose: its foot, followed through the walk.
    const feet = new Map<number, { bone: string; corner: [number, number, number]; y: number }>();
    const bind = boneTransforms(bones);
    for (const g of geos) for (const b of g.bones) for (const c of b.cubes ?? []) {
      const k = legOf(b.name);
      if (k < 0) continue;
      const box = drawnCubeBox({ origin: c.origin, size: c.size, inflate: c.inflate });
      for (const dx of [0, 1]) for (const dy of [0, 1]) for (const dz of [0, 1]) {
        const corner: [number, number, number] = [box.origin[0] + dx * box.size[0], box.origin[1] + dy * box.size[1], box.origin[2] + dz * box.size[2]];
        const y = apply(bind.get(b.name)!, corner)[1];
        const now = feet.get(k);
        if (!now || y < now.y) feet.set(k, { bone: b.name, corner, y });
      }
    }
    expect([...feet.keys()].sort()).toEqual([0, 1, 2, 3, 4]);
    const programs = Object.entries(anim.bones as Record<string, { rotation?: unknown[]; position?: unknown[] }>).map(([bone, ch]) => ({
      bone, rotation: (ch.rotation ?? [0, 0, 0]).map(v => compileMolang(String(v))), position: (ch.position ?? [0, 0, 0]).map(v => compileMolang(String(v))),
    }));
    const vars = new Map<string, number>();
    const env = (q: Record<string, number>) => ({ vars, property: () => undefined, query: (name: string) => q[name] });
    for (const line of client.scripts.initialize as string[]) compileMolang(line)(env({ body_y_rotation: 0 }));
    const pre = (client.scripts.pre_animation as string[]).map(compileMolang);
    // Walk 2 blocks in 1/100-block steps at a full-swing speed; track every foot in the WORLD (JSON z is the world's
    // -z: forward is JSON -Z, so a body walking s blocks carries a still foot to JSON z + 16 s).
    const track = new Map<number, Array<{ s: number; z: number; y: number }>>();
    for (let i = 0; i <= 200; i++) {
      const s = i / 100;
      const q = { body_y_rotation: 0, modified_distance_moved: s * 3.88, modified_move_speed: 0.2, is_moving: 1, delta_time: 0.05 };
      for (const p of pre) p(env(q));
      const poses = new Map(programs.map(p => [p.bone, { rotation: p.rotation.map(f => f(env(q))) as [number, number, number], position: p.position.map(f => f(env(q))) as [number, number, number], scale: [1, 1, 1] as [number, number, number] }]));
      const world = boneTransforms(bones, undefined, poses);
      for (const [k, f] of feet) {
        const at = apply(world.get(f.bone)!, f.corner);
        (track.get(k) ?? track.set(k, []).get(k)!).push({ s, z: at[2] - 16 * s, y: at[1] });
      }
    }
    for (const [k, t] of track) {
      // A planted step: the foot within a quarter unit of the lowest it gets. Over each run of planted samples the
      // foot's world z may move at most a tenth of the distance walked in that run (the hinges' first-order solve).
      const ground = Math.min(...t.map(p => p.y));
      let run: typeof t = [], checked = 0;
      const flush = (): void => {
        if (run.length >= 5) {
          const walked = 16 * (run[run.length - 1]!.s - run[0]!.s), drift = Math.max(...run.map(p => p.z)) - Math.min(...run.map(p => p.z));
          expect(drift, `leg ${k} slips ${drift} units over ${walked} walked`).toBeLessThan(Math.max(0.35, 0.1 * walked));
          checked++;
        }
        run = [];
      };
      for (const p of t) { if (p.y < ground + 0.25) run.push(p); else flush(); }
      flush();
      expect(checked, `leg ${k} planted steps`).toBeGreaterThan(1);
      // And it lifts in between: the foot rises off the ground every cycle.
      expect(Math.max(...t.map(p => p.y)) - ground, `leg ${k} lift`).toBeGreaterThan(0.5);
    }
  }, 600_000);

  it('walks about the model on the simulator, on walkable ground', async () => {
    const { bytes } = await pack();
    const addon = await readAddon(bytes, '11389');
    const { runScenario } = await import('../web/src/sim/scenario/runner.js');
    const { readCraftmaticPack } = await import('../web/src/sim/adapters/craftmatic/pack-facts.js');
    const { CRAFTMATIC_ALLOWED_LINES, craftmaticHandlers } = await import('../web/src/sim/adapters/craftmatic/child-play.js');
    const p = readCraftmaticPack(addon)!;
    const r = await runScenario({ name: 'rocky-walks', allowLines: [...CRAFTMATIC_ALLOWED_LINES], steps: [{ kind: 'place', size: 100, rotation: 0 }, { kind: 'wait', ticks: 40 }, { kind: 'figuresLive', ticks: 2400 }] }, [addon], { handlers: craftmaticHandlers(p, addon) });
    expect(r.violations.map(v => `${v.invariant}: ${v.message}`)).toEqual([]);
    const note = r.notes.find(n => /creature .*: walked/.test(n));
    expect(note, r.notes.join('\n')).toBeDefined();
    const walked = Number(/walked ([\d.]+) blocks/.exec(note!)![1]);
    expect(walked).toBeGreaterThan(3);
    expect(note).toMatch(/; 0 off the walkable ground$/);
  }, 600_000);
});
