/**
 * The placement record a craftmatic world server sends in its welcome (`WorldInfo`, net/protocol.ts), so a page that
 * JOINS the world (the walker's join mode, docs/sim-next-gen.md increment 9) draws the pack in the placement's frame
 * - the pin frame is world minus `anchor` - at the size and turn the server placed it, which the page cannot know
 * from the pack bytes alone. `scripts/world-server.ts` writes it with `placementInfo`; the walker reads it with
 * `placementOfInfo`, which names what is missing rather than guessing.
 */
import type { WorldInfo, WorldInfoValue } from '../../net/protocol.js';
import type { PlacementRotation } from '../../../engine/bedrock-placement-pack.js';
import type { Placed } from './pack-facts.js';
import type { Vec3 } from '../../core/vec.js';

/** The `kind` a craftmatic placement record carries. */
export const PLACEMENT_INFO_KIND = 'craftmatic-placement';

/** What a joining page needs of the server's placement. */
export interface JoinedPlacement {
  /** The pack's placement label (the wand's name for it). */
  label: string;
  /** The grid's pinned corner and the placed box (world blocks, inclusive). */
  anchor: Vec3; from: Vec3; to: Vec3;
  sizePct: number;
  rotation: PlacementRotation;
}

const vecInfo = (v: Vec3): { [key: string]: WorldInfoValue } => ({ x: v.x, y: v.y, z: v.z });

/** The welcome's record of a placement. */
export function placementInfo(placed: Placed, label: string): WorldInfo {
  return { kind: PLACEMENT_INFO_KIND, label, anchor: vecInfo(placed.anchor), from: vecInfo(placed.from), to: vecInfo(placed.to), sizePct: placed.sizePct, rotation: placed.rotation };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function vecOf(v: WorldInfoValue | undefined): Vec3 | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  return isNum(v['x']) && isNum(v['y']) && isNum(v['z']) ? { x: v['x'], y: v['y'], z: v['z'] } : undefined;
}

/** The placement a welcome's `info` describes, or why it does not describe one. */
export function placementOfInfo(info: WorldInfo | undefined): JoinedPlacement | string {
  if (!info) return 'the server sent no world record (not a craftmatic world server: start it with bun scripts/world-server.ts <pack>)';
  if (info['kind'] !== PLACEMENT_INFO_KIND) return `the server's world record is "${String(info['kind'])}", not a craftmatic placement`;
  const anchor = vecOf(info['anchor']), from = vecOf(info['from']), to = vecOf(info['to']);
  const sizePct = info['sizePct'], rotation = info['rotation'], label = info['label'];
  if (!anchor || !from || !to) return 'the server\'s placement record has no anchor or box';
  if (!isNum(sizePct) || sizePct <= 0) return 'the server\'s placement record has no size';
  if (rotation !== 0 && rotation !== 90 && rotation !== 180 && rotation !== 270) return `the server's placement record has turn ${String(rotation)}`;
  return { label: typeof label === 'string' ? label : '', anchor, from, to, sizePct, rotation };
}
