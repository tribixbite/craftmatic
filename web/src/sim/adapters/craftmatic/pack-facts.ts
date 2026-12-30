/**
 * What a CRAFTMATIC pack says about itself, read from its scripts' `CONFIG`
 * literals: the placement (dims, actors, sizes, the wand's item), the moving
 * parts (doorways with their leaves), the rides, the flyer mounts, the
 * scripted vehicles. The adapter builds scenarios from these facts; the
 * engine itself never reads them.
 */

import type { Addon, Pack } from '../../pack/pack.js';
import { behaviorPacks, packText } from '../../pack/pack.js';
import { extractJsonAfter } from '../../pack/script-config.js';
import type { PlacementActor, PlacementColliders } from '../../../engine/bedrock-placement-pack.js';
import type { InteractiveRuntimeConfig } from '../../../engine/bedrock-interactives.js';
import { rotatePlacementPoint, type PlacementRotation } from '../../../engine/bedrock-placement-pack.js';
import type { Vec3 } from '../../core/vec.js';
import { DEV_NAMESPACE } from './namespace.js';

/** The placement runtime's CONFIG, the fields scenarios use. */
export interface PlacementFacts {
  id: string;
  label: string;
  itemId: string;
  width: number; height: number; length: number;
  actors: PlacementActor[];
  sizes: number[];
  /** Whether the pack ships a collider grid (blocks can resize). */
  resizable: boolean;
  /** The shipped collider grid (run-length cells and tread plans), when there is one. */
  colliders: PlacementColliders | null;
  /**
   * How far (blocks at 100 %) the export widened the grid past the MODEL on each side (`craftmatic-diagnostics.json`
   * `accessMargin`: a door's access stair, `accessMarginFor`, or the border margin, `borderMarginFor`); zeros when it
   * was not. The model's own corner is this far in from the grid's (`Placed.corner`).
   */
  margin: GridMargin;
  /**
   * Figure types the export set on the ground beside the model because no floor on it had room for them
   * (`craftmatic-diagnostics.json` `lineUp.groundTypes`, FIG-13's counted fallback): `figures-stay` lets them be.
   */
  lineUpGround: string[];
}

/** A grid's widening past the model, blocks per horizontal side. */
export interface GridMargin { x0: number; x1: number; z0: number; z1: number }
/** No widening. */
export const NO_MARGIN: GridMargin = Object.freeze({ x0: 0, x1: 0, z0: 0, z1: 0 });

/** The line-up's fallback figure types the export reports (`lineUp.groundTypes`), or none. */
function lineUpGroundOf(pack: Pack): string[] {
  const path = [...pack.files.keys()].find(p => !p.includes('/') && p.endsWith('-diagnostics.json'));
  const text = path ? packText(pack, path) : undefined;
  if (!text) return [];
  try {
    const t = (JSON.parse(text) as { lineUp?: { groundTypes?: unknown } }).lineUp?.groundTypes;
    return Array.isArray(t) ? t.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** The margin the export reports in the behaviour pack's `craftmatic-diagnostics.json` (`accessMargin`), or none. */
function marginOf(pack: Pack): GridMargin {
  // The dev pack's `craftmatic-diagnostics.json`, or a rewritten product's `<namespace>-diagnostics.json` (X-03).
  const path = [...pack.files.keys()].find(p => !p.includes('/') && p.endsWith('-diagnostics.json'));
  const text = path ? packText(pack, path) : undefined;
  if (!text) return NO_MARGIN;
  try {
    const m = (JSON.parse(text) as { accessMargin?: Partial<GridMargin> }).accessMargin;
    if (!m) return NO_MARGIN;
    const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    return { x0: n(m.x0), x1: n(m.x1), z0: n(m.z0), z1: n(m.z1) };
  } catch {
    return NO_MARGIN;
  }
}

/** A ride as rides.js knows it. */
export interface RideFacts { index: number; kind: string; carType?: string; /** A slide a vehicle of this type carries: no seat is placed (the vehicle's runtime spawns one). */ onVehicle?: string }

export interface CraftmaticPack {
  pack: Pack;
  /** The namespace the pack's ids are written under: `craftmatic` for a dev pack, `<creator>_<pack>` once rewritten (X-03). */
  namespace: string;
  placement: PlacementFacts;
  interactives: InteractiveRuntimeConfig | null;
  rides: { seatType: string; rides: RideFacts[] } | null;
  /** Drop towers and sky swings (`scripts/rides-funfair.js`): one seat per rider, every seat of ride `index` carrying its own path. */
  funfair: { seatType: string; rides: RideFacts[]; /** The shipped constants (`FUNFAIR`): the checks judge the pack by its own numbers. */ constants: Record<string, number> } | null;
  /** Summonable flyer mounts: the cloud type and the types a tap on which summons it. */
  flyers: Array<{ cloudType: string; summonTypes: string[] }>;
  /** Vehicle types (family `craftmatic_vehicle`: scripted cars, boats, planes, and the native rotorcraft). */
  vehicleTypes: string[];
  /** Entity types that are native-controlled mounts (a rotorcraft, a flyer's cloud). */
  nativeMountTypes: string[];
  /** The scripts the pack ships (`scripts/*.js`). */
  scripts: string[];
  /**
   * The furniture seat types a child sits on (`scripts/figures.js` `seatTypes`: the chairs, benches, beds and figure
   * seats the export found): what `tap-boards-seat` taps (SEAT-04). Empty for a pack with none.
   */
  sceneSeatTypes: string[];
}

const config = (pack: Pack, path: string): Record<string, unknown> | undefined => {
  const t = packText(pack, path);
  return t ? extractJsonAfter(t, 'const CONFIG') as Record<string, unknown> | undefined : undefined;
};

/** The namespace of the placement's wand item id (`<ns>:<id>_brick_wand`); the dev name when the id has none. */
function namespaceOf(itemId: string): string {
  const i = itemId.indexOf(':');
  return i > 0 ? itemId.slice(0, i) : DEV_NAMESPACE;
}

/** Read a craftmatic add-on's facts; undefined when it has no placement script (not a craftmatic pack). */
export function readCraftmaticPack(addon: Addon): CraftmaticPack | undefined {
  for (const pack of behaviorPacks(addon)) {
    const placement = config(pack, 'scripts/placement.js');
    if (!placement) continue;
    const ix = config(pack, 'scripts/interactives.js') as InteractiveRuntimeConfig | undefined;
    const rides = config(pack, 'scripts/rides.js') as { seatType?: string; rides?: Array<{ kind?: string; carType?: string; onVehicle?: string }> } | undefined;
    const funfair = config(pack, 'scripts/rides-funfair.js') as { seatType?: string; rides?: Array<{ kind?: string; carType?: string }>; constants?: Record<string, number> } | undefined;
    const figures = config(pack, 'scripts/figures.js') as { seatTypes?: string[] } | undefined;
    const flyer = config(pack, 'scripts/flyer.js') as { mounts?: Array<{ cloudType?: string; summonTypes?: string[]; tapTypes?: string[] }> } | undefined;
    const nativeMountTypes: string[] = [], vehicleTypes: string[] = [];
    for (const [path, data] of pack.files) {
      if (!path.startsWith('entities/')) continue;
      const text = new TextDecoder().decode(data);
      const id = /"identifier"\s*:\s*"([^"]+)"/.exec(text)?.[1];
      if (!id) continue;
      // A scripted vehicle carries the family `craftmatic_vehicle`; a native mount drives by the hover controller at a non-zero flying speed.
      // The family carries the pack's own namespace (`craftmatic_vehicle`, or `<namespace>_vehicle` once rewritten, X-03).
      if (text.includes(`"${id.split(':')[0]}_vehicle"`)) vehicleTypes.push(id);
      else if (text.includes('minecraft:free_camera_controlled')) nativeMountTypes.push(id);
    }
    return {
      pack,
      namespace: namespaceOf(String(placement['itemId'] ?? '')),
      placement: {
        id: String(placement['id'] ?? ''), label: String(placement['label'] ?? ''), itemId: String(placement['itemId'] ?? ''),
        width: Number(placement['width'] ?? 1), height: Number(placement['height'] ?? 1), length: Number(placement['length'] ?? 1),
        actors: (placement['actors'] as PlacementActor[] | undefined) ?? [],
        sizes: (placement['sizes'] as number[] | undefined) ?? [100],
        resizable: !!placement['colliders'] || !((placement['tiles'] as unknown[] | undefined)?.length),
        colliders: (placement['colliders'] as PlacementColliders | undefined) ?? null,
        margin: marginOf(pack),
        lineUpGround: lineUpGroundOf(pack),
      },
      interactives: ix && Array.isArray(ix.items) ? ix : null,
      rides: rides?.seatType ? { seatType: rides.seatType, rides: (rides.rides ?? []).map((r, index) => ({ index, kind: String(r.kind ?? '?'), ...(r.carType ? { carType: r.carType } : {}), ...(r.onVehicle ? { onVehicle: r.onVehicle } : {}) })) } : null,
      funfair: funfair?.seatType ? { seatType: funfair.seatType, rides: (funfair.rides ?? []).map((r, index) => ({ index, kind: String(r.kind ?? '?'), ...(r.carType ? { carType: r.carType } : {}) })), constants: funfair.constants ?? {} } : null,
      flyers: (flyer?.mounts ?? []).map(m => ({ cloudType: String(m.cloudType ?? ''), summonTypes: m.summonTypes ?? m.tapTypes ?? [] })),
      vehicleTypes,
      nativeMountTypes,
      scripts: [...pack.files.keys()].filter(p => /^scripts\/[^/]+\.js$/.test(p)),
      sceneSeatTypes: [...(figures?.seatTypes ?? [])],
    };
  }
  return undefined;
}

/** A placement as the wand made it: where, how turned, how big. */
export interface Placed {
  /** The grid's pinned corner (world): where every pack-frame point (colliders, treads, doorway cells) is laid from. */
  anchor: Vec3;
  /**
   * The MODEL's corner in the world: the anchor moved in past the export's margin (`PlacementFacts.margin`, the
   * low world x and z sides at the placed turn and size; `modelCorner`). A device round's spots are given from the
   * pinned corner of a pack WITHOUT a margin, i.e. from the model's corner: read them from here, so a pack with a
   * margin and one without are judged at the same model point. Equal to `anchor` when the pack has none.
   */
  corner: Vec3;
  rotation: PlacementRotation;
  sizePct: number;
  /** The world box it covers (inclusive blocks). */
  from: Vec3; to: Vec3;
}

/** A model point (blocks at 100 % from the model's corner) where the wand put it: the runtime's `worldPoint`. */
export function modelToWorld(facts: PlacementFacts, placed: Placed, v: Vec3): Vec3 {
  const q = rotatePlacementPoint(v, facts.width, facts.length, placed.rotation);
  const f = placed.sizePct / 100;
  return { x: placed.anchor.x + q.x * f, y: placed.anchor.y + q.y * f, z: placed.anchor.z + q.z * f };
}

/**
 * The model's corner in the world for a placement at `anchor` (`Placed.corner`): the lowest world x and z of the
 * model's own box (the grid less its margin) turned and sized like the placement; y is the anchor's.
 */
export function modelCorner(facts: PlacementFacts, placed: Omit<Placed, 'corner'>): Vec3 {
  const m = facts.margin;
  const at = { ...placed, corner: placed.anchor };
  const a = modelToWorld(facts, at, { x: m.x0, y: 0, z: m.z0 });
  const b = modelToWorld(facts, at, { x: facts.width - m.x1, y: 0, z: facts.length - m.z1 });
  return { x: Math.min(a.x, b.x), y: placed.anchor.y, z: Math.min(a.z, b.z) };
}

/** A model-frame direction turned like the placement (no translation). */
export function modelDirToWorld(facts: PlacementFacts, placed: Placed, d: Vec3): Vec3 {
  const o = rotatePlacementPoint({ x: 0, y: 0, z: 0 }, facts.width, facts.length, placed.rotation);
  const q = rotatePlacementPoint(d, facts.width, facts.length, placed.rotation);
  return { x: q.x - o.x, y: q.y - o.y, z: q.z - o.z };
}

/** Every vehicle's kind (`car`, `plane`, `boat`) in `scripts/vehicle-camera.js`, by type id; empty when it ships none. */
export function vehicleCameraKinds(pack: Pack): Map<string, string> {
  const text = packText(pack, 'scripts/vehicle-camera.js');
  const at = text ? text.indexOf('({"vehicles":') : -1;
  if (!text || at < 0) return new Map();
  const cfg = extractJsonAfter(text.slice(at), '(') as { vehicles?: Array<{ typeId?: string; kind?: string }> } | undefined;
  return new Map((cfg?.vehicles ?? []).filter(c => c.typeId).map(c => [c.typeId!, String(c.kind ?? '?')]));
}

/**
 * A vehicle's entry in `scripts/vehicle-camera.js` (the camera runtime's first argument, `({"vehicles": ...})`):
 * whether its runtime is scripted, and the cockpit eye (hotbar slot 9) in the rideable seat's frame at 100 %
 * (playable-addon.ts `VehicleCameraConfig.eye`). Undefined when the pack ships no camera runtime or no entry.
 */
export function vehicleCameraEntry(pack: Pack, typeId: string): { scripted?: boolean; eye?: [number, number, number]; onTop?: unknown } | undefined {
  const text = packText(pack, 'scripts/vehicle-camera.js');
  const at = text ? text.indexOf('({"vehicles":') : -1;
  if (!text || at < 0) return undefined;
  const cfg = extractJsonAfter(text.slice(at), '(') as { vehicles?: Array<{ typeId?: string; scripted?: boolean; eye?: [number, number, number]; onTop?: unknown }> } | undefined;
  return cfg?.vehicles?.find(c => c.typeId === typeId);
}
