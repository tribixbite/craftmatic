/**
 * One hash over a simulated world's whole STATE (docs/sim-next-gen.md,
 * increment 1): the tick, every entity, and every block that was WRITTEN in
 * each dimension. Two runs that end in the same world give the same digest;
 * any difference in that state changes it. Later increments prove a save /
 * restore, a server / client split or a refactor changed nothing by it.
 *
 * What is in it, in a fixed order:
 * - the tick;
 * - entities sorted by id: id, type, dimension, location / rotation /
 *   velocity as float64 BITS (a 1e-9 move counts), onGround, valid, flying,
 *   name tag, sorted tags, sorted actor properties, active component groups
 *   (sorted), the mount it rides and its riders by seat, sorted effects, and
 *   its dynamic properties (`DynamicStore.canonical`: the engine view and
 *   each pack's own values);
 * - per dimension (sorted by id), the written blocks in section order, each
 *   as its position and permutation KEY (type + sorted states) - never its
 *   palette id, which depends on the order permutations were first seen.
 *
 * What is NOT in it: blocks only generated (terrain, or a section a
 * `materialiseOnRead` generator filled on a READ): reading the world must not
 * change its digest; the timeline (a log, not state); script-host state
 * (world dynamic properties, scoreboards, pending timeouts: a later
 * increment, # TODO(sim-digest-host)).
 *
 * The hash is FNV-1a over UTF-16 code units in two independent 32-bit lanes
 * (different offset bases and a cross-mix), printed as 16 hex digits: cheap
 * (no BigInt), deterministic across runtimes, not cryptographic.
 */
import type { SimEngine } from './engine.js';
import type { SimEntity } from '../entity/entity.js';
import { permutationKey } from '../world/block-types.js';

/** An incremental two-lane FNV-1a hasher. */
class Fnv2 {
  private a = 0x811c9dc5 | 0;
  private b = 0x050c5d1f | 0;
  /** Feed a string, then a separator so `"ab","c"` and `"a","bc"` differ. */
  str(s: string): void {
    let a = this.a, b = this.b;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193);
      b = Math.imul(b ^ (c + 0x9e37), 0x01000193) ^ (a >>> 15);
    }
    a = Math.imul(a ^ 0x1f, 0x01000193);
    b = Math.imul(b ^ 0x1e, 0x01000193);
    this.a = a; this.b = b;
  }
  hex(): string { return (this.a >>> 0).toString(16).padStart(8, '0') + (this.b >>> 0).toString(16).padStart(8, '0'); }
}

const view = new DataView(new ArrayBuffer(8));
/** A number's exact float64 bits as hex (so -0, NaN payloads and 1e-9 moves all count). */
const bits = (n: number): string => { view.setFloat64(0, n); return view.getUint32(0).toString(16) + ':' + view.getUint32(4).toString(16); };
const vec = (v: { x: number; y: number; z: number }): string => `${bits(v.x)},${bits(v.y)},${bits(v.z)}`;
/** A JSON value with object keys sorted (dynamic properties and effects hold plain data). */
export const canonicalJson = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, (x as Record<string, unknown>)[k]])) : x));

/**
 * One entity's state as the digest reads it, in two parts (the tick journal, core/journal.ts, tells a MOVE from any
 * other change by them): `pose` is its location and rotation, `rest` everything else the digest reads.
 */
export function entityParts(e: SimEntity): { pose: string; rest: string } {
  const props = [...e.properties.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${typeof v}:${typeof v === 'number' ? bits(v) : String(v)}`);
  const effects = [...e.effects.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${canonicalJson(v)}`);
  return {
    pose: `${vec(e.location)};${bits(e.rotation.x)},${bits(e.rotation.y)}`,
    rest: [
      vec(e.velocity), `g${+e.onGround}v${+e.valid}f${+e.flying}`, e.nameTag,
      [...e.tags].sort().join('|'), props.join('|'), [...e.activeGroups].sort().join('|'),
      e.ridingOn?.id ?? '', e.riders.map(r => r?.id ?? '').join('|'),
      effects.join('|'), e.dynamic.canonical(),
    ].join(';'),
  };
}

/** One entity's whole state as the digest reads it. */
function entityState(e: SimEntity): string {
  const { pose, rest } = entityParts(e);
  return [e.id, e.typeId, e.dimension, pose, rest].join(';');
}

/** The world's digest: 16 hex digits over its tick, entities and written blocks (see the file comment). */
export function worldDigest(engine: SimEngine): string {
  const h = new Fnv2();
  h.str(`tick ${engine.tick}`);
  const entities = [...engine.entities.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const e of entities) h.str(entityState(e));
  for (const d of [...engine.dimensionList()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    h.str(`dim ${d.id}`);
    for (const [x, y, z] of d.writes.orderedBlocks()) {
      const p = d.permutationAt(x, y, z);
      h.str(`${x},${y},${z}=${permutationKey(p.typeId, p.states)}`);
    }
  }
  return h.hex();
}
