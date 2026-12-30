/**
 * FID-09: 21065 Sagrada Familia's spire tips sit on their towers.
 *
 * Each of the 18 tan spires ends in a 28598 (Cone 2 x 2 x 3 Jagged, LDraw body y 0..72 under its origin) that
 * carries the finial (a 59900 cone, or the crown stack) on its tip. clego's dbix_align applied Studio's ldraw.xml
 * row for 28598 (ty -2.88) FORWARD, which put every cone 144 LDU low inside the tower under it, and the finials
 * floated 72 LDU over their towers on the user's phone (2026-12-27) and in every offline render. The row goes
 * INVERSE since 2026-12-30 (clego `_INVERSE_PRIOR_DEFAULT`, '28598|28598').
 *
 * Read from the local clego source the favourites build exports (`DbixConvV3/21065.ldr`), as the other
 * source-reading tests do; skipped where clego is not checked out (CI).
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { partStem } from '../web/src/engine/part-id.js';

const SOURCE_21065 = 'C:/git/clego/lego_sets/DbixConvV3/21065.ldr';
/** The cone's body length below its origin (LDU): its foot is at origin y + CONE_HEIGHT. */
const CONE_HEIGHT = 72;
/** How far across (LDU) a part may sit from the cone's axis and still be "on" it: half a stud. */
const ACROSS = 10;
/** The finial parts that stand on a spire's cone tip in this set. */
const FINIAL_PARTS = new Set(['59900', '39262', '85861', '89522']);
/** A bar through the cone's centre hole (the crown stacks' 87994 Bar 3L) is inside its body by design. */
const BARS_THROUGH = new Set(['87994']);
/** LDraw colour 19, tan: the spires' cones (the one dark green 28598 is a tree). */
const TAN = '19';

interface Placement { readonly colour: string; readonly stem: string; readonly x: number; readonly y: number; readonly z: number }

/** Every type-1 line of an LDraw file as a placement (origin and stem; the source is one flat model). */
function placements(text: string): Placement[] {
  const out: Placement[] = [];
  for (const line of text.split(/\r?\n/)) {
    const f = line.trim().split(/\s+/);
    if (f[0] !== '1' || f.length < 15) continue;
    out.push({ colour: f[1]!, stem: partStem(f.slice(14).join(' ')), x: Number(f[2]), y: Number(f[3]), z: Number(f[4]) });
  }
  return out;
}

describe.skipIf(!existsSync(SOURCE_21065))('21065 Sagrada Familia source: spire cones (FID-09)', () => {
  // Read inside the tests: a skipped describe still runs its body at collection, and CI has no clego checkout.
  const all = existsSync(SOURCE_21065) ? placements(readFileSync(SOURCE_21065, 'utf8')) : [];
  const cones = all.filter(p => p.stem === '28598' && p.colour === TAN);
  const onAxis = (cone: Placement, p: Placement): boolean => p !== cone && Math.abs(p.x - cone.x) <= ACROSS && Math.abs(p.z - cone.z) <= ACROSS;

  it('places the 18 tan spire cones', () => {
    expect(cones.length).toBe(18);
  });

  it('every spire cone stands on a part, holds no other part inside its body, and carries its finial on its tip', () => {
    const faults: string[] = [];
    for (const cone of cones) {
      const at = `cone at ${cone.x},${cone.y},${cone.z}`;
      // A part whose top (its origin) is the cone's foot: what the cone stands on.
      if (!all.some(p => onAxis(cone, p) && Math.abs(p.y - (cone.y + CONE_HEIGHT)) <= 1)) faults.push(`${at}: nothing under its foot`);
      // No other part's origin strictly inside the cone's body: a cone sunk into its tower has the tower's bricks here.
      const inside = all.filter(p => onAxis(cone, p) && p.y > cone.y + 4 && p.y < cone.y + CONE_HEIGHT - 4 && !BARS_THROUGH.has(p.stem));
      if (inside.length) faults.push(`${at}: ${inside.map(p => p.stem).join(', ')} inside its body`);
      // The nearest part over its tip (origin within 30 LDU above) is a finial, not more tower.
      const above = all.filter(p => onAxis(cone, p) && p.y < cone.y - 0.5 && p.y >= cone.y - 30).sort((a, b) => b.y - a.y)[0];
      if (!above || !FINIAL_PARTS.has(above.stem)) faults.push(`${at}: ${above ? above.stem : 'nothing'} over its tip, not a finial`);
    }
    expect(faults).toEqual([]);
  });
});
