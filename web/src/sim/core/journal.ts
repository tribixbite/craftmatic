/**
 * The tick journal (docs/sim-next-gen.md §3.7, P1; increment 4): what one tick CHANGED, as plain data. Sealed after
 * every other system (`ORDER.journal`), it lists
 * - the blocks written, per dimension, each once with its FINAL permutation (two writes to one block in a tick are
 *   one change; a write and its undo in the same tick is still a change, of the block to what it was);
 * - the entities spawned, removed, moved (location or rotation) and otherwise changed (anything else the digest
 *   reads: velocity, flags, tags, properties, groups, riding, effects, dynamic properties), with the post-tick
 *   state of every spawned, moved or changed one;
 * - the tick and the engine's next entity number.
 *
 * `applyJournal` puts one onto a copy of the pre-tick world (a REPLICA: `restoreWorld(..., { scripts: false })`) and
 * gives the post-tick world - equal `worldDigest`, `test/sim-journal.test.ts` checks it every tick. That is what a
 * server sends a client (P2) and what a world store appends.
 *
 * How changes are found: blocks through each dimension's `changes` log (one bit per block, drained at the seal);
 * entities by comparing each one's digest parts (`entityParts`) with the previous seal's - O(entities) string
 * building per tick, not the accessor-based dirty tracking the design names (# TODO(journal-dirty): replace the
 * comparison when a server's entity count makes it measurable). Changes made BETWEEN ticks (a test, a command) land
 * in the next tick's journal.
 *
 * Not in a journal (not in the digest either): script-host world state (time of day, world dynamic properties,
 * saved structures), ticking areas, a player's host-side state when nothing else about the player changed (its
 * hotbar alone), the timeline. # TODO(journal-host): a host-state section once replication needs it.
 */
import { entityParts } from './digest.js';
import { applyEntityState, entityStateOf, type EntityState } from './save.js';
import { ORDER } from './engine.js';
import { WriteLog } from '../world/write-log.js';
import type { Simulation } from './simulation.js';
import type { SimEntity } from '../entity/entity.js';
import type { BlockStates } from '../world/block-types.js';
import type { VoxelWorld } from '../world/voxel-world.js';

/** One written block and what it holds after the tick. */
export interface BlockChange { x: number; y: number; z: number; typeId: string; states: BlockStates }

/** What one tick changed (see the file comment). */
export interface TickJournal {
  tick: number;
  /** The engine's next entity number after the tick (a replica's next spawn gets the same id). */
  entityCounter: number;
  /** Per dimension that had writes, sorted by id; blocks in the write log's fixed order. */
  blocks: Array<{ dimension: string; changes: BlockChange[] }>;
  spawned: string[];
  removed: string[];
  /** Entities whose location or rotation changed (not spawned this tick). */
  moved: string[];
  /** Entities with any other change (not spawned this tick; an entity can be in both lists). */
  changed: string[];
  /** The post-tick state of every spawned, moved or changed entity, in the engine's order. */
  entities: EntityState[];
}

/** A running recorder (`recordJournal`). */
export interface JournalRecorder {
  /** Call `listener` with every journal sealed from now on. */
  onSealed(listener: (j: TickJournal) => void): void;
  /** Stop recording (the dimensions stop logging their writes; sealed listeners are not called again). */
  stop(): void;
}

/** Start sealing a journal at the end of every tick of `sim`. The first one covers what changed since this call. */
export function recordJournal(sim: Simulation): JournalRecorder {
  const engine = sim.engine;
  const listeners: Array<(j: TickJournal) => void> = [];
  let active = true;
  const dims: VoxelWorld[] = [];
  engine.onDimension(d => { if (active) { d.changes = new WriteLog(); dims.push(d); } });
  /** The previous seal's digest parts of each entity, by id. */
  let before = new Map<string, { pose: string; rest: string }>();
  const snapshot = (): Map<string, { pose: string; rest: string }> => {
    const m = new Map<string, { pose: string; rest: string }>();
    for (const e of engine.entities.values()) m.set(e.id, entityParts(e));
    return m;
  };
  before = snapshot();

  const seal = (): TickJournal => {
    const blocks: TickJournal['blocks'] = [];
    for (const d of [...dims].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      const log = d.changes;
      d.changes = new WriteLog();
      if (!log || !log.size) continue;
      const changes: BlockChange[] = [];
      for (const [x, y, z] of log.orderedBlocks()) {
        const p = d.permutationAt(x, y, z);
        changes.push({ x, y, z, typeId: p.typeId, states: { ...p.states } });
      }
      blocks.push({ dimension: d.id, changes });
    }
    const after = snapshot();
    const spawned: string[] = [], moved: string[] = [], changed: string[] = [], entities: EntityState[] = [];
    for (const e of engine.entities.values()) {
      const now = after.get(e.id)!, was = before.get(e.id);
      const isNew = !was, didMove = !!was && was.pose !== now.pose, didChange = !!was && was.rest !== now.rest;
      if (isNew) spawned.push(e.id);
      if (didMove) moved.push(e.id);
      if (didChange) changed.push(e.id);
      if (isNew || didMove || didChange) entities.push(entityStateOf(sim, e));
    }
    const removed = [...before.keys()].filter(id => !after.has(id));
    before = after;
    return { tick: engine.tick, entityCounter: engine.entityCounter, blocks, spawned, removed, moved, changed, entities };
  };

  engine.addSystem({
    name: 'journal', order: ORDER.journal,
    tick: () => {
      if (!active) return;
      const j = seal();
      for (const l of listeners) l(j);
    },
  });
  return {
    onSealed: l => { listeners.push(l); },
    stop: () => { active = false; for (const d of dims) d.changes = undefined; },
  };
}

/**
 * Apply one journal to a REPLICA holding the world as it was before that tick (`restoreWorld` with `scripts: false`,
 * then every earlier journal in order): blocks, removals, entity states, then riding, the tick and the entity
 * counter. The replica's systems do not run; its state is only what journals write.
 */
export function applyJournal(sim: Simulation, j: TickJournal): void {
  const engine = sim.engine;
  for (const d of j.blocks) {
    const w = engine.dimension(d.dimension);
    for (const c of d.changes) w.setPermutation(c.x, c.y, c.z, engine.palette.intern(c.typeId, c.states));
  }
  for (const id of j.removed) { const e = engine.entities.get(id); if (e) engine.removeEntity(e); }
  const touched: Array<[EntityState, SimEntity]> = [];
  for (const st of j.entities) {
    const have = engine.entities.get(st.id);
    const e = applyEntityState(sim, st, have);
    if (!have) engine.adoptEntity(e);
    touched.push([st, e]);
  }
  // Riding last, when every entity of the record exists: leave the old seat, take the new one.
  for (const [st, e] of touched) {
    const mount = st.riding ? engine.entities.get(st.riding.mount) : undefined;
    if (e.ridingOn && (e.ridingOn !== mount || e.ridingOn.riders.indexOf(e) !== st.riding?.seat)) e.ridingOn.removeRider(e);
    if (mount && st.riding && st.riding.seat >= 0 && e.ridingOn !== mount) {
      mount.riders[st.riding.seat] = e;
      e.ridingOn = mount;
    }
  }
  engine.tick = j.tick;
  engine.timeline.tick = j.tick;
  engine.entityCounter = j.entityCounter;
}
