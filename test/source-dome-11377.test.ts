/**
 * FID-11 (2026-12-30): the pale green blob in front of 11377 Minas Tirith's walls was the sand-green 49803 dome
 * (Brick Round 3 x 3 x 1 1/3 Dome Top) roofing the white rotunda, converted by clego with a learned alignment row for
 * LDD 49308 that tilted every dome ~25 degrees and lifted it 1.8 studs off its rotunda. clego e39633f7 drops that row
 * (Studio's own row applies) and republished the 44 DBIX files placing it. The source the export reads must carry
 * both 11377 domes upright, each with its open base on the part it caps (Studio's 49803 has its origin at the base).
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLDraw } from '../web/src/engine/ldraw-parser.js';

/** The published source (`CRAFTMATIC_FID11_SOURCE` points it at another copy, e.g. the pre-fix file, to see it fail). */
const SOURCE = process.env.CRAFTMATIC_FID11_SOURCE ?? 'C:/git/clego/lego_sets/DbixConvV3/11377.ldr';

describe('11377 source: the rotunda and tower domes sit on what they cap (FID-11)', () => {
  it.skipIf(!existsSync(SOURCE))('places both 49803 domes upright on the rotunda top and on the tower brick', () => {
    const bricks = parseLDraw(readFileSync(SOURCE, 'utf8'));
    const domes = bricks.filter(b => b.part.toLowerCase().replace(/\.dat$/, '') === '49803');
    expect(domes).toHaveLength(2);
    for (const d of domes) {
      // Upright: the dome's own y axis is world y (the tilted row put 0.9 here).
      expect(d.rot).toBeDefined();
      expect(Math.abs(d.rot![4]! - 1)).toBeLessThan(1e-3);
    }
    // The rotunda dome on the 77850 plates' top (y -328), centred on the ring; the tower dome on its 4733's top.
    const want: Array<[number, number, number]> = [[312.2, -328.1, 288.9], [478.5, -608.9, 601.1]];
    for (const w of want) {
      const near = Math.min(...domes.map(d => Math.hypot(d.x - w[0], d.y - w[1], d.z - w[2])));
      expect(near).toBeLessThan(1);
    }
    // And something stands under each base: the rotunda's three 77850 plates top out at -328 under the dome.
    const plates = bricks.filter(b => b.part.toLowerCase().replace(/\.dat$/, '') === '77850' && Math.abs(b.y + 328) < 0.5);
    expect(plates.length).toBeGreaterThanOrEqual(3);
  });
});
