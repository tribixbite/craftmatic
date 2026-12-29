/**
 * Textures for a Bedrock LEGO entity: ONE flat swatch per LDraw colour.
 *
 * Why not an atlas any more. A cube in a Bedrock geometry can carry its UVs in
 * two forms: the per-face form (`uv: {north: {uv, uv_size}, …}`, six
 * descriptors) or **box UV** (`uv: [u, v]`, one origin, the six faces laid out
 * in a cross scaled by the cube's own size). Measured on a Pixel 8 Pro
 * (Bedrock 1.26.51.1) by rewriting all 48,093 cubes of the 71043 shell from
 * one form to the other — same cuboid count, file padded to the same byte
 * length — box UV costs **1.05 kB less per cuboid** (nativePss 1,280,812 →
 * 1,224,889 kB, a 50.7 MB saving, 34 % of the 3.08 kB a cuboid costs;
 * nativeAlloc agreed in sign but only by 8 %). Geometry parsed with 0 content
 * errors and the frame signature was unchanged.
 *
 * Box UV maps all six faces from one origin, so a cube can only carry ONE
 * tile. That is the whole reason this file no longer builds an atlas: cubes
 * are grouped by colour into one geometry per colour
 * (`ldraw-entity-compiler.ts`), and each of those geometries is textured with
 * a swatch that is a single flat colour. A uniform texture is sampled
 * identically at every cube size, at every mip level and under any filter or
 * wrap mode — which is what makes the size-scaled cross harmless. There is no
 * neighbouring tile to bleed from.
 *
 * Faces are FLAT colour. A part is several cuboids (a wheel is ~10), so a
 * per-cuboid seam or bevel would draw the decomposition, not the brick; the
 * LEGO read comes from real stud geometry and the material response instead.
 *
 * PBR (Vibrant Visuals): a `<name>_mer.png` (metalness / emissive / roughness
 * in R / G / B from `MATERIAL_PBR`), a flat `<name>_normal.png`, a darker
 * `<name>_vv.png` colour layer (`VIBRANT_ALBEDO_SCALE`) and a
 * `<name>.texture_set.json` binding the three. Vibrant Visuals reads the
 * texture set's colour layer; Fancy reads `<name>.png`, which stays the exact
 * LDraw colour.
 */

import { encodePngRgba } from './lego-resource-pack.js';
import type { LdrawEntityMaterial } from './ldraw-entity-materials.js';

/**
 * Swatch edge in pixels, and the `texture_width`/`texture_height` every
 * brick-compiled geometry declares. The content is uniform, so the value only
 * sets how many texels a cube's UV cross walks before it wraps — never which
 * colour it lands on. 16 keeps the PNG a legal, unremarkable entity texture
 * rather than a 1×1 edge case.
 */
export const SWATCH_SIZE = 16;

export interface EntityMaterialSwatch {
  /** Both texture dimensions, and what the geometry declares. */
  size: number;
  colorPng: Uint8Array;
  normalPng?: Uint8Array;
  merPng?: Uint8Array;
  /** `<name>_vv.png`, the colour layer the texture set names: `colorPng` x `VIBRANT_ALBEDO_SCALE`; only with `pbr`. */
  vibrantColorPng?: Uint8Array;
  /** Contents of `<name>.texture_set.json`; present only with `pbr`. */
  textureSetJson?: string;
}

export interface MaterialSwatchOptions {
  /** Emit MER + normal maps and the texture set. */
  pbr: boolean;
  /** Texture file stem the texture set refers to (relative to its own folder). */
  textureName: string;
}

/** Bedrock texture-set format version that Vibrant Visuals reads. */
const TEXTURE_SET_FORMAT = '1.16.100';

/**
 * Vibrant Visuals' albedo is the LDraw colour times this (FID-08, the user's "colour wash-out").
 * LDraw colours are brighter than vanilla textures (White is 255,255,255 where white concrete is
 * ~207,213,214), and Vibrant Visuals' exposure blew them out pale. Measured on the Pixel 8 Pro
 * (1.26.71.1, round 2026-12-28a, `output/device-round-2026-12-28a/pixel/notes.md`): 21063's white tower
 * wall beside a white_concrete block read 153,176,220 vs 141,161,207 at x1.00, 143,164,207 vs 142,162,208
 * at x0.80 and 134,153,192 at x0.65. Roughness 0.36 / 0.70 / 1.00 changed nothing (round 2026-12-27a).
 * One factor for every colour keeps the hue and saturation; Fancy is untouched.
 */
export const VIBRANT_ALBEDO_SCALE = 0.8;

const clamp255 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));

/**
 * Packed RGBA scaled to Vibrant Visuals' albedo (`VIBRANT_ALBEDO_SCALE`), alpha unchanged. Every texture a
 * texture set names as its `color` goes through this, so a printed face and the plain swatch beside it stay
 * the same brightness under Vibrant Visuals.
 */
export function vibrantAlbedo(rgba: Uint8Array): Uint8Array {
  const out = new Uint8Array(rgba.length);
  for (let i = 0; i < rgba.length; i++) out[i] = i % 4 === 3 ? rgba[i]! : clamp255(rgba[i]! * VIBRANT_ALBEDO_SCALE);
  return out;
}

/**
 * Pack-wide file stem for a colour's swatch. A swatch is a pure function of the
 * LDraw colour id, so every entity in a pack shares one set of files: a
 * castle, its ten minifigs and a vehicle that all use Black emit
 * `craftmatic_swatch_0.png` once.
 */
export function legoMaterialSwatchName(material: LdrawEntityMaterial): string {
  return `craftmatic_swatch_${material.colorId}`;
}

/** The flat colour (+ PBR maps) one LDraw colour's geometry is textured with. */
export function generateLegoMaterialSwatch(material: LdrawEntityMaterial, options: MaterialSwatchOptions): EntityMaterialSwatch {
  const n = SWATCH_SIZE * SWATCH_SIZE;
  const [r, g, b] = material.rgb;
  const a = clamp255(material.alpha * 255);
  const color = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { color[i * 4] = r; color[i * 4 + 1] = g; color[i * 4 + 2] = b; color[i * 4 + 3] = a; }

  const swatch: EntityMaterialSwatch = { size: SWATCH_SIZE, colorPng: encodePngRgba(SWATCH_SIZE, SWATCH_SIZE, color) };
  if (!options.pbr) return swatch;

  const normal = new Uint8Array(n * 4), mer = new Uint8Array(n * 4);
  const merR = clamp255(material.metalness * 255), merG = clamp255(material.emissive * 255), merB = clamp255(material.roughness * 255);
  for (let i = 0; i < n; i++) {
    normal[i * 4] = 128; normal[i * 4 + 1] = 128; normal[i * 4 + 2] = 255; normal[i * 4 + 3] = 255;
    mer[i * 4] = merR; mer[i * 4 + 1] = merG; mer[i * 4 + 2] = merB; mer[i * 4 + 3] = 255;
  }
  swatch.normalPng = encodePngRgba(SWATCH_SIZE, SWATCH_SIZE, normal);
  swatch.merPng = encodePngRgba(SWATCH_SIZE, SWATCH_SIZE, mer);
  swatch.vibrantColorPng = encodePngRgba(SWATCH_SIZE, SWATCH_SIZE, vibrantAlbedo(color));
  swatch.textureSetJson = JSON.stringify({
    format_version: TEXTURE_SET_FORMAT,
    'minecraft:texture_set': {
      color: `${options.textureName}_vv`,
      metalness_emissive_roughness: `${options.textureName}_mer`,
      normal: `${options.textureName}_normal`,
    },
  }, null, 2) + '\n';
  return swatch;
}
