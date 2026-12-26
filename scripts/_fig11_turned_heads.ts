/**
 * FIG-11 survey: which favourite figures have a head turned more than a quarter turn away from its headwear
 * (the case `assembleMinifig` now handles by keeping headwear on the torso frame). Read-only.
 * Usage: bun scripts/_fig11_turned_heads.ts <set>   (ONE set per process: a set's embedded part texts are
 * seeded globally and change how a later set's parts classify - the whole-list run lost 10316's two heads)
 */
import { existsSync, readFileSync } from 'node:fs';
import { extractIoModel } from '../web/src/engine/io-extractor.ts';
import { embeddedPartTexts, parseLDrawDocument, type ParsedBrick } from '../web/src/engine/ldraw-parser.ts';
import { synthesizeLSynth } from '../web/src/engine/lsynth.ts';
import { seedDatTexts, setLDrawRoot } from '../web/src/engine/ldraw-geometry.ts';
import { createPartGeometryProvider } from '../web/src/engine/ldraw-part-geometry.ts';
import { discoverSceneActors } from '../web/src/engine/bedrock-scene-actors.ts';
import { classifyFigurePart, facingTurnDeg, figureAnchor } from '../web/src/engine/minifig-rig.ts';
import { FAVOURITES, firstPickSource, readModelsIndex } from './favourite-sets.ts';

const CLEGO = 'C:/git/clego';
setLDrawRoot(`${CLEGO}/extracted/studio_release/app/ldraw`);
if (!process.env.CRAFTMATIC_LDRAW_REF && existsSync(`${CLEGO}/ldraw_ref`)) process.env.CRAFTMATIC_LDRAW_REF = `${CLEGO}/ldraw_ref`;

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** a^T * b for row-major 3x3. */
const tMul = (a: number[], b: number[]): number[] => {
  const r = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j]! += a[k * 3 + i]! * b[k * 3 + j]!;
  return r;
};

const index = readModelsIndex();
const sets = process.argv.slice(2).length ? process.argv.slice(2) : [...FAVOURITES];
let total = 0;
for (const set of sets) {
  const pick = firstPickSource(index[set]);
  if (!pick || !existsSync(pick.file)) { console.log(`${set}: no source`); continue; }
  const bytes = readFileSync(pick.file);
  let text: string; let custom = new Map<string, string>();
  if (/\.io$/i.test(pick.file)) {
    const io = await extractIoModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    text = io.text; custom = io.customParts;
  } else text = bytes.toString('utf8');
  const doc = parseLDrawDocument(synthesizeLSynth(text).text);
  seedDatTexts([...embeddedPartTexts(doc), ...custom]);
  const scene = await discoverSceneActors(doc.bricks, createPartGeometryProvider());
  const desc = (b: ParsedBrick): string => scene.meshes.get(b.part)?.description ?? '';
  const hits: string[] = [];
  scene.figures.forEach((f, k) => {
    const root = figureAnchor(f.bricks, scene.meshes);
    if (!root) return;
    const head = f.bricks.find(b => classifyFigurePart(root.system, b.part, desc(b)) === 'head');
    if (!head) return;
    const torso = f.bricks[root.index]!;
    const headVsTorso = facingTurnDeg(tMul(torso.rot ?? I, head.rot ?? I));
    for (const hw of f.bricks.filter(b => classifyFigurePart(root.system, b.part, desc(b)) === 'headwear')) {
      const deg = facingTurnDeg(tMul(head.rot ?? I, hw.rot ?? I));
      if (deg > 90) hits.push(`fig${k + 1} head ${head.part} vs ${hw.part} (${desc(hw).slice(0, 40)}) ${deg.toFixed(0)} deg; head vs torso ${headVsTorso.toFixed(0)} deg`);
    }
  });
  total += hits.length;
  console.log(`${set}: ${scene.figures.length} figures, ${hits.length} turned${hits.length ? `\n  ${hits.join('\n  ')}` : ''}`);
}
console.log(`TOTAL turned headwear: ${total}`);
