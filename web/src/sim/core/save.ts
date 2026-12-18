/**
 * Whole-world save and restore (docs/sim-next-gen.md §3.7, increment 3): a simulated world as plain JSON data
 * (`WorldSave`, format `cmw1`) and back. The first use of "state as data": the judge gets save points, and the
 * later server / client split replicates the same entity and block records.
 *
 * Decisions (the doc's):
 * - D8: blocks are saved by permutation KEY (type + states) through a save-local palette, never by the engine's
 *   palette id (which depends on the order permutations were first interned).
 * - D9: only WRITTEN blocks are saved; generated terrain comes back from the same generator (the restore's
 *   `SimulationOptions.terrain`, which the caller supplies as it did for the original).
 * - D10: script state is NOT saved. `restoreWorld` loads every script fresh over the restored state, as reopening a
 *   world does on the device (and as `Simulation.reloadScripts` models): timers, closures and module state are
 *   gone; a pack that needs continuity keeps it in dynamic properties.
 * - Content is referenced, not embedded: a save names its add-ons by pack uuid and version; `restoreWorld` refuses a
 *   save whose add-ons are not all supplied (never a partial world).
 *
 * Not yet saved (each a TODO, found by `test/sim-save.test.ts` "restore equals reopen" when it matters):
 * held controls (input, not world state), the timeline (a log), engine-side physics bookkeeping kept in side tables
 * keyed by entity object, # TODO(state-slot).
 */
import { Simulation, type SimulationOptions } from './simulation.js';
import { SimEntity, type ActiveEffect } from '../entity/entity.js';
import { behaviorPacks, type Addon } from '../pack/pack.js';
import type { BlockStates } from '../world/block-types.js';
import { permutationKey } from '../world/block-types.js';
import type { TickingArea } from './engine.js';
import type { HostWorldState } from '../script-host/host.js';
import type { Vec3 } from './vec.js';
import type { Components } from '../entity/definitions.js';
import type { DynamicStore } from '../entity/dynamic-store.js';
import { wireCopy } from './wire.js';

/** One entity as saved. */
export interface EntityState {
  id: string; typeId: string; dimension: string; isPlayer: boolean; nameTag: string;
  location: Vec3; rotation: { x: number; y: number }; velocity: Vec3;
  onGround: boolean; flying: boolean; simulated: boolean;
  clientInfo: { graphicsMode: string; maxRenderDistance: number; memoryTier: number };
  spawnTick: number; ejectedTick?: number; interactMountTick?: number; pickStaleAt?: Vec3;
  fall?: { startY: number; slowFell: boolean };
  tags: string[]; properties: Array<[string, number | boolean | string]>;
  /** Effective components as they are (a removed group can have stripped base components: not derivable from the groups). */
  components: Components; activeGroups: string[];
  effects: Array<[string, ActiveEffect]>;
  dynamic: ReturnType<DynamicStore['exportState']>;
  /** The mount it rides and the seat it holds, or null. */
  riding: { mount: string; seat: number } | null;
  /** A player's host-side state (hotbar, camera, scheme, permissions). */
  player?: { selectedSlot: number; items: Array<string | null>; controlScheme?: string; camera: Record<string, unknown>; permissions: Array<[string, boolean]> };
}

/** One dimension's written blocks: a save-local palette and `[x, y, z, paletteIndex]` quadruples as base64 Int32. */
export interface DimensionState { id: string; palette: Array<{ typeId: string; states: BlockStates }>; cells: string }

/** A whole world (`saveWorld`). */
export interface WorldSave {
  format: 'cmw1';
  tick: number;
  entityCounter: number;
  /** Every pack the world binds: its uuid (`name:<name>` for a pack without one) and version. */
  addons: Array<{ uuid: string; version: string }>;
  tickingAreas: TickingArea[];
  dimensions: DimensionState[];
  /** Entities in the engine's insertion order (systems iterate in it), players in `players` order among them. */
  entities: EntityState[];
  playerOrder: string[];
  host: HostWorldState;
}

/** `restoreWorld` options: the simulation's own (terrain, seed, ...), and a hook run before anything is restored. */
export interface RestoreOptions extends SimulationOptions {
  /** Run on the fresh simulation before the save is applied (a test interns other blocks first: palette independence). */
  beforeRestore?: (sim: Simulation) => void;
  /** Load the add-ons' scripts (default true). A REPLICA that only applies tick journals (core/journal.ts) runs none. */
  scripts?: boolean;
}

const b64 = (a: Int32Array): string => {
  const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string): Int32Array => {
  const bin = atob(s), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int32Array(bytes.buffer);
};
/** A plain-data copy (no shared references with the live world). */
/** A deep copy that keeps every number exact (-0 included: `core/wire.ts`). */
const clone = <T>(v: T): T => wireCopy(v);

/** A pack's identity: its manifest uuid, or `name:<folder name>` for a pack without one (a test fixture). */
const packIdentity = (p: Addon['packs'][number]): string => p.uuid || `name:${p.name}`;
/** The pack identities an add-on carries (every pack: behaviour and resource). */
const packIds = (a: Addon): Array<{ uuid: string; version: string }> => a.packs.map(p => ({ uuid: packIdentity(p), version: p.version.join('.') }));

/** One entity as plain data (`saveWorld`, the tick journal's changed entities). */
export function entityStateOf(sim: Simulation, e: SimEntity): EntityState {
  const mount = e.ridingOn;
  const st: EntityState = {
    id: e.id, typeId: e.typeId, dimension: e.dimension, isPlayer: e.isPlayer, nameTag: e.nameTag,
    location: { ...e.location }, rotation: { ...e.rotation }, velocity: { ...e.velocity },
    onGround: e.onGround, flying: e.flying, simulated: e.simulated, clientInfo: { ...e.clientInfo },
    spawnTick: e.spawnTick,
    ...(e.ejectedTick !== undefined ? { ejectedTick: e.ejectedTick } : {}),
    ...(e.interactMountTick !== undefined ? { interactMountTick: e.interactMountTick } : {}),
    ...(e.pickStaleAt ? { pickStaleAt: { ...e.pickStaleAt } } : {}),
    ...(e.fall ? { fall: { ...e.fall } } : {}),
    tags: [...e.tags], properties: [...e.properties.entries()],
    components: clone(e.components), activeGroups: [...e.activeGroups],
    effects: [...e.effects.entries()].map(([k, v]) => [k, { ...v }]),
    dynamic: clone(e.dynamic.exportState()),
    riding: mount && mount.valid ? { mount: mount.id, seat: mount.riders.indexOf(e) } : null,
  };
  if (e.isPlayer) {
    const x = sim.host.playerState(e);
    st.player = {
      selectedSlot: x.selectedSlot, items: x.items.map(i => i ?? null),
      ...(x.controlScheme !== undefined ? { controlScheme: x.controlScheme } : {}),
      camera: clone(x.camera) as Record<string, unknown>, permissions: [...x.permissions.entries()],
    };
  }
  return st;
}

/**
 * Give an entity a saved state: `into` is updated in place, or (absent) a new entity is built - NOT yet in the
 * engine (the caller adopts it). Riding is the caller's too: it needs every entity of the record in place first.
 */
export function applyEntityState(sim: Simulation, st: EntityState, into?: SimEntity): SimEntity {
  const engine = sim.engine;
  const e = into ?? new SimEntity(st.typeId, st.dimension, st.location, st.spawnTick, st.isPlayer ? undefined : engine.definitions.get(st.typeId), st.isPlayer, st.id);
  e.dimension = st.dimension; e.location = { ...st.location };
  e.nameTag = st.nameTag;
  e.rotation = { ...st.rotation }; e.velocity = { ...st.velocity };
  e.onGround = st.onGround; e.flying = st.flying; e.simulated = st.simulated; e.clientInfo = { ...st.clientInfo };
  e.ejectedTick = st.ejectedTick;
  e.interactMountTick = st.interactMountTick;
  e.pickStaleAt = st.pickStaleAt ? { ...st.pickStaleAt } : undefined;
  e.fall = st.fall ? { ...st.fall } : undefined;
  e.tags.clear(); for (const t of st.tags) e.tags.add(t);
  e.properties.clear();
  for (const [k, v] of st.properties) e.properties.set(k, v);
  e.components = clone(st.components);
  e.activeGroups.length = 0; e.activeGroups.push(...st.activeGroups);
  e.effects.clear(); for (const [k, v] of st.effects) e.effects.set(k, { ...v });
  e.dynamic.importState(st.dynamic);
  if (st.player) {
    const x = sim.host.playerState(e);
    x.selectedSlot = st.player.selectedSlot;
    x.items.length = 0; st.player.items.forEach((it, i) => { x.items[i] = it ?? undefined; });
    if (st.player.controlScheme !== undefined) x.controlScheme = st.player.controlScheme;
    Object.assign(x.camera, clone(st.player.camera));
    x.permissions.clear(); for (const [k, v] of st.player.permissions) x.permissions.set(k, v);
  }
  return e;
}

/** Save a whole simulated world as plain JSON data. */
export function saveWorld(sim: Simulation): WorldSave {
  const engine = sim.engine;
  const dimensions: DimensionState[] = [];
  for (const d of engine.dimensionList()) {
    const palette: DimensionState['palette'] = [], index = new Map<string, number>(), cells: number[] = [];
    for (const [x, y, z] of d.writes.orderedBlocks()) {
      const p = d.permutationAt(x, y, z), key = permutationKey(p.typeId, p.states);
      let i = index.get(key);
      if (i === undefined) { i = palette.length; index.set(key, i); palette.push({ typeId: p.typeId, states: { ...p.states } }); }
      cells.push(x, y, z, i);
    }
    dimensions.push({ id: d.id, palette, cells: b64(Int32Array.from(cells)) });
  }
  const entities: EntityState[] = [];
  for (const e of engine.entities.values()) if (e.valid) entities.push(entityStateOf(sim, e));
  return {
    format: 'cmw1', tick: engine.tick, entityCounter: engine.entityCounter,
    addons: sim.addons.flatMap(packIds),
    tickingAreas: [...engine.tickingAreas.values()].map(a => ({ ...a })),
    dimensions, entities, playerOrder: engine.players.filter(p => p.valid).map(p => p.id),
    host: clone(sim.host.exportWorldState()),
  };
}

/**
 * A new simulation holding the saved world: `addons` must carry every pack the save names (by uuid; otherwise it
 * throws naming the missing uuid, before anything is built). Definitions and blocks load first, then the world's
 * state, then every script fresh (D10).
 */
export function restoreWorld(save: WorldSave, addons: readonly Addon[], options: RestoreOptions = {}): Simulation {
  if (save.format !== 'cmw1') throw new Error(`restoreWorld: unknown save format ${String(save.format)}`);
  const have = new Set(addons.flatMap(a => a.packs.map(packIdentity)));
  const missing = save.addons.filter(a => !have.has(a.uuid));
  if (missing.length) throw new Error(`restoreWorld: the save needs add-on pack(s) not supplied: ${missing.map(m => `${m.uuid} (${m.version})`).join(', ')}`);
  const { beforeRestore, scripts = true, ...simOptions } = options;
  const sim = new Simulation(simOptions);
  beforeRestore?.(sim);
  const engine = sim.engine;
  for (const a of addons) { sim.addons.push(a); engine.loadAddon(a); }
  engine.tick = save.tick;
  for (const a of save.tickingAreas) engine.tickingAreas.set(a.name, { ...a });
  for (const d of save.dimensions) {
    const w = engine.dimension(d.id);
    const perms = d.palette.map(p => engine.palette.intern(p.typeId, p.states));
    const cells = unb64(d.cells);
    for (let i = 0; i < cells.length; i += 4) w.setPermutation(cells[i]!, cells[i + 1]!, cells[i + 2]!, perms[cells[i + 3]!]!);
  }
  const byId = new Map<string, SimEntity>();
  const order = new Map(save.playerOrder.map((id, i) => [id, i]));
  // Players adopted in their saved order among themselves; every entity in the engine's saved insertion order.
  const players = save.entities.filter(s => s.isPlayer).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const playerQueue = [...players];
  for (const s of save.entities) {
    const st = s.isPlayer ? playerQueue.shift()! : s;
    const e = applyEntityState(sim, st);
    engine.adoptEntity(e);
    byId.set(e.id, e);
  }
  for (const st of save.entities) {
    if (!st.riding) continue;
    const rider = byId.get(st.id), mount = byId.get(st.riding.mount);
    if (!rider || !mount || st.riding.seat < 0) continue;
    mount.riders[st.riding.seat] = rider;
    rider.ridingOn = mount;
  }
  engine.entityCounter = save.entityCounter;
  sim.host.importWorldState(clone(save.host));
  engine.updateLoaded();
  if (scripts) for (const a of addons) if (behaviorPacks(a).length) sim.host.loadScripts(a);
  return sim;
}
