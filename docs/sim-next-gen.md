# The next simulator generation: one engine, three hosts

Status: DESIGN (2026-12-14). Nothing in this document is implemented unless a
section says "today". It is written to be executed in increments by later
sessions; each milestone is shippable and proved by `bun run test`.

Goal, in the user's words: "improve simulator as well ... architect the next
simulator gen that furthers the goal of it being standalone modular game world
web app (eventually mmorpg)."

Read with: [sim-engine.md](sim-engine.md) (the simulator as it is),
[physics-architecture.md](physics-architecture.md) (units, constants, the
serialised-runtime rules), the project guide's Gotchas (device-measured facts).

## 0. Summary

The simulator already has most of an engine's seams: a chunked voxel world, a
pure body integrator, an ordered system loop, input as data, a script host, and
a browser Worker session with a frame protocol. What stops it from being a game
world is not a missing renderer first; it is that **world state is not data**
(it cannot be hashed, saved, restored or replicated), and that **Bedrock's
rules are compiled into the lower layers** instead of being a profile applied
to them.

The proposal:

1. Make the state data: a digest, a codec, save/restore, a change journal.
2. Split the process into an authoritative `GameServer` and a `GameClient`
   that talk only through messages, first over a loopback, then a Worker, then
   a WebSocket. The walker becomes one client of it.
3. Pull Bedrock out of the lower layers behind a `RulesProfile` and a
   component resolver, so the `@minecraft/server` mock, the pack loader, the
   quirk registry and the phone client model are ONE adapter. The simulator's
   judging job runs on the `bedrock` profile and is pinned by golden digests,
   so it cannot drift while the engine is generalised.
4. Add a play client (voxel mesher + own-player prediction) to the existing
   Vite + Three.js app, then network multiplayer on a Bun server, then the
   MMO concerns (interest, sharding, persistence backends, script isolation).

The order is chosen so that every step also improves the simulator as a test
tool (replayable traces, save points, a second-player harness, cheaper long
runs), not only the game.

## 1. The architecture as it is

All paths are under `web/src/sim/` unless given in full. 19,100 lines in 79
files (`wc -l`, 2026-12-14); 9,289 of them are `adapters/craftmatic/`.

### 1.1 Modules

| Module | What it holds | Key symbols |
|---|---|---|
| `core/engine.ts` | the world object: tick counter, ordered systems, engine events, dimensions, entities, players, ticking areas, pack content | `SimEngine`, `EngineSystem`, `ORDER`, `EngineEvents`, `step` / `stepSync`, `spawnEntity`, `addPlayer`, `updateLoaded`, `loadedEntities` |
| `core/simulation.ts` | the assembled world: engine + physics + controls + script host + GameTest module | `Simulation`, `loadAddon`, `addPlayer`, `run`, `reloadScripts` |
| `core/timeline.ts` | everything the game says, with the script that said it; unmodelled API uses | `Timeline`, `unmodelledRanking` |
| `world/voxel-world.ts` | one dimension: sparse 16^3 sections of palette ids over a terrain generator, the loaded columns, the collision query | `VoxelWorld`, `BlockPalette`, `TerrainGenerator`, `solidsNear`, `flatTerrain` |
| `world/block-types.ts`, `molang.ts`, `mcstructure.ts`, `nbt.ts`, `liquids.ts`, `write-log.ts` | block shapes from Bedrock block JSON and a vanilla table; structures; water volumes; a bit per written block | `BlockTypes.shape`, `parseMcstructure`, `submersion`, `WriteLog` |
| `entity/` | entity types from Bedrock entity JSON with the device's refusals; the entity object; per-pack dynamic properties | `EntityDefinitions`, `SimEntity`, `DynamicStore` |
| `physics/body.ts` | the one per-tick integrator, pure | `tickPlayer`, `tickBody`, `moveBox`, `SolidQuery`, `PlayerState`, `WalkInput` |
| `physics/systems.ts`, `player-systems.ts`, `body-systems.ts` | the systems that apply it: players, native hover mounts, riders, mobs, effects, soft pushes | `installPhysics`, `installPlayerSystems`, `installBodySystems` |
| `input/` | held controls per player, drags, taps and holds, screen picks, round-tool replay | `ControlState`, `tap`, `interact`, `screenPick`, `runDeviceScript` |
| `script-host/` | the `@minecraft/server` mock, the module loader, the scheduler, commands, forms, the GameTest module, the generated API catalogue | `ScriptHost`, `ModuleLoader`, `Scheduler`, `guard`, `api-catalog.ts` |
| `client/` | what a phone's client draws: lagged entity poses, the eased / animated camera | `ClientView`, `PoseHistory`, `clientProfile` |
| `quirks/` | 83 device-measured facts with evidence; the per-tick cost model | `quirk`, `quirkValue`, `cost.ts` |
| `scenario/` | scenarios as data, the runner, invariants, approach planning, reports | `runScenario`, `coreInvariants`, `walkRoute` |
| `render/rasterizer.ts` | z-buffered quads to RGB (entity geometry only) | `rasterize` |
| `pack/` | `.mcaddon` reader, literal-preserving JSON, in-memory fixture packs | `readAddon`, `fixtureAddon` |
| `adapters/craftmatic/` | everything that knows what craftmatic ships: child play, regressions, vehicle course, hop, wand, appearance, snapshots | `childPlayScenarios`, `REGRESSIONS`, `craftmaticHandlers` |

Outside the folder, three things already run on it:

- `scripts/sim.ts` (the CLI) and `scripts/sim-gametest.ts`.
- `test/_sim-host.ts` (`simHost`): every runtime test's host.
- **The browser walker**: `web/src/ui/addon-sim-worker.ts` (`AddonSimSession`)
  runs a `Simulation` in a module Worker at 20 Hz (`SIM_TICK_MS`,
  `MAX_CATCHUP_TICKS` 3), `web/src/ui/addon-sim-client.ts` defines the
  message protocol (`PageToWorker`, `WorkerToPage`, `WalkerInput` with a
  monotonic `seq`, `SimFrame` acknowledging it, `interpolatePose`), and
  `web/src/ui/addon-preview.ts` draws it with Three.js.
  `test/addon-walk.test.ts` ("the walker's tick equals scripts/sim.ts's
  tick") pins parity. This is a single-player client/server pair in all but
  name, and it is the starting point of section 3.

### 1.2 The tick, as coded

`SimEngine.step()` increments `tick`, then awaits each system in `order`
(`ORDER`: loading 0, input 10, players 20, mounts 25, entities 30, riders 40,
effects 50, scripts 60, observers 90). The script system
(`ScriptHost.tick`, `script-host/host.ts`) delivers queued after-events, runs
due scheduler callbacks and job steps, then `await drain()` - one macrotask
(`setImmediate`, else `setTimeout 0`) per tick so every promise the tick
started settles before the next. `stepSync()` skips that await for worlds
whose scripts are synchronous. The tick length is fixed: `TICKS_PER_SECOND`
20 in `physics/body.ts`, the scripts' `Date` advances 50 ms a tick from a
fixed epoch (`EPOCH_MS`), `Math.random` is a seeded mulberry32
(`seededMath`).

### 1.3 What is already right for an engine

- `physics/body.ts` is pure and shared by the walker, the doorway harness and
  the simulator (physics-architecture.md section 6). Client-side prediction
  needs exactly this property.
- Input is data keyed by player id (`ControlState`), and the walker's input
  carries a sequence number the frame acknowledges.
- Systems are pluggable (`addSystem`); the client model is an observer system
  that changes no server state (`client/camera.ts`, `ORDER.observers`).
- More than one player per world works (`players: SimEntity[]`; the
  marketplace scenario plays two).
- Scripts see a controlled `Math`, `Date` and `console`
  (`script-host/module-loader.ts`).
- Persistence semantics exist in one form: `Simulation.reloadScripts()` is "a
  world reopened" - a fresh script context over the same blocks, entities and
  dynamic properties. Bedrock's rule (script state does not survive; dynamic
  properties do) is the rule a saved game needs.

## 2. Its real limits for a standalone game world

Each limit is stated with where it lives. None of them is a defect of the
simulator as a pack judge; they are what the next generation has to change.

### 2.1 Coupling to Bedrock below the adapter line

- **Entity semantics read Bedrock JSON at every call.** `SimEntity`
  (`entity/entity.ts`) keeps `components: Components` (raw JSON by
  `minecraft:*` name) and derives everything from it on demand: `scale()`,
  `collisionSize()`, `physics()`, `families()`, `rideable()`. It also carries
  device-quirk fields as first-class state (`pickStaleAt`, `ejectedTick`,
  `interactMountTick`, `clientInfo`, `simulated`).
- **The engine loads packs itself.** `SimEngine.loadAddon` walks `blocks/`,
  `entities/` and `structures/*.mcstructure`; `EngineEvents` are named after
  `world.afterEvents` (`entityHitEntity`, `playerInteractWithEntity`,
  `scriptEventReceive`).
- **The world's rules are quirk reads.** `quirkValue(` is called 19 times in
  `world/`, `entity/`, `physics/` and `input/` (simulation distance, dismount
  order, hover bursts, rider yaw lag, auto-jump ...). An unloaded column is a
  solid wall (`VoxelWorld.solidsNear`), block collision boxes are x-mirrored
  as the device reads them, and so on. A native game wants none of these as
  hard-coded behaviour; the pack judge wants all of them.
- **Player state lives in the mock.** Hotbar, selected slot, script camera,
  input permissions and control scheme are `PlayerExtra`, owned by
  `ScriptHost.players` (`script-host/facades.ts`, `host.ts`). The client
  model and the walker reach through `sim.host.playerState(p)`.
- **The core imports craftmatic in three places** (grep, 2026-12-14):
  `pack/pack.ts` -> `engine/zip-utils.js`, `quirks/autojump-course.ts` ->
  `engine/collider-form.js`, `quirks/registry.ts` ->
  `engine/bedrock-lod-hull.js`. Nothing enforces the dependency rule in
  sim-engine.md; it holds by review.
- **All gameplay is Bedrock script.** Vehicles, rides, coaster, pinball,
  figures, doors and the wand are serialised runtimes that see only `world`
  and `system` (physics-architecture.md section 5). The standalone game has
  no gameplay without the mock. Section 3.6 treats this as a decision, not a
  defect.

### 2.2 Determinism

- **Entity ids come from a process global.** `let nextEntityNumber = 1`
  (`entity/entity.ts:32`): the ids of a world depend on what ran earlier in
  the same process. `spawnEntity(…, id?)` exists so "a trace or digest that
  must repeat" can name its entities by hand.
- **State sits in module-level side tables** keyed by engine or entity:
  `input/drag.ts` (`clients`, `records`, `orbits`), `physics/body-systems.ts`
  (`collidableCache`), `client/camera.ts` (`BY_ENGINE`),
  `script-host/pack-context.ts` (`active`, `profiler`), `ScriptHost.facades`
  / `players`, the GameTest module's `states` / `contexts`. None of it can be
  enumerated, hashed or saved.
- **There is no state digest.** "The same pack and scenario give the same
  trace" (sim-engine.md) is checked through the timeline and individual
  assertions, not through a hash of the world.
- **Cross-runtime float identity is unmeasured.** `bun scripts/sim.ts` runs
  on JavaScriptCore; `vitest` and Chrome run V8. ECMAScript does not require
  `Math.sin`, `cos`, `atan2`, `hypot` or `pow` to be bit-identical across
  engines. The parity test compares two hosts on ONE runtime.
- **Async tick.** Script promises settle at a macrotask boundary whose
  ordering against other timers is the host's.

### 2.3 Tick model

- One macrotask per tick in `step()`. In a browser a nested `setTimeout(0)`
  is clamped to 4 ms (HTML timers), which would cap a Worker's fast-forward
  near 250 ticks/s; not measured here.
- The loop is all-or-nothing: no phases a server needs (drain input queues,
  simulate, flush replication, persist), no budget, no per-system timing.
  `ScriptHostOptions.costCounters` counts facade calls for the cost model
  only.
- 20 Hz is fixed, and should stay fixed (section 3.3), but nothing separates
  simulation rate from send rate or render rate except the walker's own
  interpolation.
- Unbounded per-world logs: `Timeline.entries` and `VoxelWorld.writes` only
  grow. Fine for a 6,000-tick scenario, not for a server that runs for days.

### 2.4 World storage

- `VoxelWorld.sections`: `Map<number, Uint32Array(4096)>` created on first
  write (or first read for `materialiseOnRead` generators), ids interned in
  one `BlockPalette` per engine. No revision per section, no dirty set, one
  `onWrite` callback slot, no serialisation.
- The loaded area is a `Set<string>` of `"cx,cz"` rebuilt every tick for every
  player (`SimEngine.updateLoaded`, `columnsAround`), and it is one set per
  dimension: there is no per-player interest.
- Entities are one `Map<string, SimEntity>` per engine.
  `loadedEntities()` filters the whole map on each call, and several systems
  call it each tick; `getEntities` is a linear scan (`entityMatches`). There
  is no spatial index.
- Terrain is a function of position only (`TerrainGenerator`); the only
  generator is `flatTerrain`. Liquids do not flow, there is no light, no
  block entities, no vanilla block behaviour beyond the shape table.

### 2.5 Rendering

- Headless: `render/rasterizer.ts` draws entity geometry quads; it does not
  draw the voxel world.
- Browser: `web/src/ui/addon-preview.ts` draws the pack's entity geometry
  (`AppearanceGroup`, bone matrices) and the collider boxes as
  `THREE.InstancedMesh`; `BlockChange` carries collision boxes, not a
  renderable block. There is no chunk mesher, no block textures, no lighting
  model for terrain.

### 2.6 Input

- `ControlState` is the right shape. What is missing is time: input is "the
  current held state", applied at the next tick, with no per-tick input queue,
  so a server cannot apply input N at tick T, and a client cannot replay
  unacknowledged inputs.
- Taps and holds are applied by the caller at once (`input/touch.ts` raises
  engine events directly); in the Worker they are `pendingTap` / `pendingHold`
  flags.

### 2.7 Networking

- None. The Worker protocol is the only message boundary and it is
  single-client: `AddonSimSession.frame()` sends every loaded entity's pose
  every tick (properties only when changed), the page keeps the last two
  frames. There is no join, no second observer, no interest filter, no
  reconciliation (the player pose in the frame is authoritative and the page
  draws it late).
- Scripts run in the host realm through `new Function`
  (`ModuleLoader.load`): no isolation, no CPU budget, and it needs
  `unsafe-eval` under a CSP. Acceptable for our own packs, not for content
  from other people on a shared server.

## 3. The next-generation architecture

### 3.1 Layers

Five layers, each allowed to import only from layers below it. The layer of a
directory is declared in ONE manifest and enforced by a test (increment 2), so
the rule stops depending on review.

```
L4  apps          scripts/sim.ts · scripts/world-server.ts · web/src/ui (walker, play client)
L3  judge         scenario (runner, invariants, approach, reports) · sim/adapters/craftmatic
                  (child play, regressions, vehicle course, appearance)
L2  bedrock       pack loader · definitions -> components · block JSON -> shapes · script-host (the mock)
                  quirks registry · phone client model · touch device model · GameTest module
                  `Simulation` (the assembler: engine + physics + mock)
L2  runtime       GameServer · GameClient · net (protocol, interest, prediction) · persist (world store)
L1  engine        world (chunks, palette, shapes, generators, journal) · entities (store, body spec, index)
                  physics (integrator, systems) · input (controls, input queue)
L0  kernel        vec · ids · rng · clock · system scheduler · events · state registry · codec · digest · rules
```

`bedrock` and `runtime` are siblings: `runtime` is written against L1 (a
`SimEngine` and its phases), so a world with the Bedrock adapter installed can
be served by `GameServer`, and a world without it (native content) can too.
The scenario runner is L3, not L1: it constructs a `Simulation`, calls the
mock's `teleport` and reads form constants (`scenario/runner.ts`,
`scenario/invariants.ts` imports), which is correct for a judge of packs.
`core/` is split by file in the manifest: `vec.ts`, `timeline.ts` are L0,
`engine.ts` is L1, `simulation.ts` is L2.

**Decision D1: evolve in place, no big-bang move.** The existing directories
stay where they are. The manifest maps today's folders to layers
(`core` -> L0/L1/L2 by file, `world` `entity` `physics` `input` -> L1,
`pack` `script-host` `quirks` `client` -> L2 bedrock, `scenario` `adapters`
-> L3; the phone-screen parts of `input/` - `screen.ts`, `device-script.ts`,
`scheme.ts` - are L2 by file) and
lists today's violations explicitly; each later increment removes entries.
New code goes in new folders (`kernel/`, `net/`, `persist/`, `runtime/`).
*Rejected:* a new package written beside the simulator and switched to at the
end. The simulator is in daily use as a release gate (`bun scripts/sim.ts`
before every phone round); two engines would diverge, and the value of this
codebase is its 83 measured quirks and its regression set, which only stay
true if they run on the code that changes.
*Rejected:* renaming `web/src/sim` to an engine name now. It breaks every
import and doc reference for no behaviour; revisit when the package is
extracted (P6).

### 3.2 Kernel (L0)

New folder `web/src/sim/kernel/`. No Bedrock strings, no DOM, no Node/Bun
API, no `quirks/` import.

```ts
// kernel/rules.ts - what the lower layers are told instead of reading quirks
export interface RulesProfile {
  readonly id: string;                         // 'bedrock-1.26' | 'native'
  readonly ticksPerSecond: 20;
  readonly simulationDistanceChunks: number;   // today quirkValue('simulation-distance', 'chunks')
  readonly unloadedBlocks: 'solid' | 'air';    // today: solid (VoxelWorld.solidsNear)
  readonly blockCollisionMirrorX: boolean;     // quirk block-collision-x-mirrored
  readonly positionPrecision: 'f64' | 'f32';   // quirk position-float32
  // grows one key per quirk read moved out of L1 (19 reads today)
}

// kernel/state.ts - replaces WeakMap<SimEngine, T> side tables
export interface StateSlot<T> { readonly key: string; init(): T; encode?(v: T): unknown; decode?(raw: unknown): T }
export interface StateRegistry {
  get<T>(slot: StateSlot<T>): T;               // created on first use, owned by the engine instance
  entries(): Iterable<[key: string, value: unknown, slot: StateSlot<unknown>]>;
}

// kernel/ids.ts
export interface IdAllocator { next(kind: 'entity' | 'player'): string; snapshot(): number; restore(n: number): void }

// kernel/digest.ts
export interface DigestOptions { includeTimeline?: boolean; region?: { dimension: string; columns: ReadonlySet<number> } }
export function worldDigest(engine: SimEngine, options?: DigestOptions): string;   // 16 hex chars, FNV-1a 64
```

`StateSlot` with no `encode` is declared transient (a cache); with one it is
saved and digested. Moving a side table into the registry forces the question
"is this state or a cache?" to be answered in code.

### 3.3 Tick and scheduler

**Decision D2: 20 Hz fixed simulation stays, in every profile.** Every
runtime constant in the project is per tick (physics-architecture.md section
9), Bedrock compatibility requires it, and 20 Hz with client interpolation is
what the walker already shows. *Rejected:* a variable or 60 Hz step - it would
fork every serialised runtime's tuning from the device's.

The step gains named phases; today's `ORDER` numbers map onto them unchanged,
so existing systems keep their place:

```ts
export type TickPhase = 'pre' | 'input' | 'simulate' | 'scripts' | 'post';
// pre: loading/interest (ORDER 0) · input: drain per-player input queues (10)
// simulate: players, mounts, entities, riders, effects (20-50) · scripts: (60)
// post: observers (90), then journal seal -> replication -> persistence

export interface TickReport { tick: number; ms: Partial<Record<string, number>> }  // per system, opt-in
export interface SimEngine {
  step(): Promise<void>;          // unchanged contract
  stepSync(): void;               // unchanged contract
  onSealed(listener: (j: TickJournal) => void): void;   // after 'post'; section 3.5
}
```

The promise drain stays a macrotask by default (it is what today's traces
were recorded under). **To measure before changing:** ticks/s of `step()` in
Bun, Node and a Chrome Worker on a fixture world (`scripts/_sim_bench.ts`,
P0). If the browser clamp is real and matters, the candidate is a
`MessageChannel` drain in browsers; it must leave every golden digest
unchanged.

### 3.4 World and chunks

Keep: 16^3 sections of interned palette ids, generators, `SolidQuery`,
`BlockTypes`' shape cache. Add revision and journal; change the loaded-area
representation; make shapes data-agnostic.

```ts
// world/chunk.ts
export interface Section { readonly ids: Uint32Array; rev: number }      // rev++ on every write
export type ColumnKey = number;                                           // packed (cx, cz), as sectionKey packs today

export interface BlockChange { x: number; y: number; z: number; id: number }
export interface VoxelWorld {
  // existing API unchanged: rawId, permutationAt, setPermutation, shapeOf, shapeAt, solidsNear, submersion ...
  sectionRev(sx: number, sy: number, sz: number): number;               // 0 = never written (pure generator output)
  writtenSections(): Iterable<{ sx: number; sy: number; sz: number; section: Section }>;
  drainChanges(): BlockChange[];                                          // this tick's writes, cleared at seal
}

// world/shapes.ts (L1) - what physics needs from a block, nothing about JSON
export interface ShapeSource { shape(typeId: string, states: Readonly<BlockStates>): BlockShape }
// BlockTypes (bedrock) implements ShapeSource; a native block registry can too.

// world/interest.ts (L1)
export interface InterestSet { readonly columns: ReadonlySet<ColumnKey> }
export function columnsAround(x: number, z: number, radiusChunks: number): ColumnKey[];   // numeric, no strings
```

`VoxelWorld.onWrite` and `writes: WriteLog` stay for their current users (undo
checks, test hosts); `drainChanges` is additive.

**Decision D3: "loaded" and "interest" become two things.** Simulation
loading (which columns tick; a rule of the profile) is separate from
replication interest (which columns a client is sent). Today one
`Set<string>` per dimension serves the first and nothing serves the second.

**Decision D4: no vanilla world simulation as a goal.** Flowing water, light
propagation, redstone and mob AI are not re-implemented to match Minecraft.
The native game defines its own (smaller) block behaviour set as engine
systems when a feature needs one. *Reason:* the anti-goals in ROADMAP.md
(do not micro-polish) and the size of that surface; the project's value is
LEGO content in a walkable world, not a Minecraft clone. The simulator keeps
reporting unknown vanilla blocks (`BlockTypes.unknownVanilla`).

### 3.5 Entities and components

**Decision D5: keep `SimEntity` as the entity object; add a resolved body
spec; no archetype ECS now.** ~9,300 lines of adapter and the whole facade
layer hold `SimEntity` references. The change is to stop L1 from parsing
`minecraft:*` JSON:

```ts
// entity/body-spec.ts (L1)
export interface BodySpec {
  width: number; height: number;          // realised box, blocks (scale applied)
  scale: number;
  gravity: boolean; collision: boolean;
  families: readonly string[];
  seats: readonly SeatDef[];              // realised, entity frame
  pushable: boolean; collidable: boolean;
  fluid: BodyFluid;                        // physics/body.ts
}
export interface ComponentResolver { resolve(entity: SimEntity): BodySpec }   // bedrock implements it from components

export class SimEntity {
  body: BodySpec;                          // recomputed by the resolver when components/groups change
  readonly ext: Map<string, unknown>;      // adapter-owned state by key (bedrock: pickStaleAt, ejectedTick ...)
  // collisionSize(), physics(), scale(), families() become thin reads of `body` (kept for callers)
}
```

`triggerEvent` / `addGroup` / `removeGroup` call the resolver once; the
systems in `physics/` read `e.body`. The Bedrock quirk fields move into `ext`
under the adapter's key, so the entity's saved form is {kernel fields, body
spec inputs, ext blobs}.

A spatial index is added behind the existing API:

```ts
// entity/index.ts (L1)
export interface EntityIndex {
  move(e: SimEntity): void;                                   // called where location is assigned
  inColumns(dimension: string, columns: Iterable<ColumnKey>): Iterable<SimEntity>;
  inBox(dimension: string, box: Box): Iterable<SimEntity>;
}
```

`loadedEntities()`, `getEntities` with a `location`+`maxDistance`/`volume`
filter, the tap pick and interest all read it. **To measure first:** entity
counts per favourite pack and the share of tick time in `loadedEntities` /
`entityMatches` (P0 bench); if the scans are under a few percent at 8 players
the index waits until P5.

*Rejected:* a structure-of-arrays ECS. The measured cost on phones is native
calls made by scripts (CLAUDE.md, "A native call is not free"), and here it
is facade guards and script callbacks, not iteration over a few hundred
entities. Revisit if a profile of a 50-player world says otherwise.

**Location writes.** `e.location = {...}` is assigned in many places. The
index and the dirty flags need one choke point. Convert `location`,
`rotation` and `velocity` to accessors on `SimEntity` that mark the entity
dirty for the tick (no caller changes); `TickJournal` reads the dirty set.

### 3.6 Scripting host and where gameplay lives

**Decision D6: the Bedrock Script API stays the first gameplay API of the
standalone game.** The mock becomes the `bedrock` adapter over the engine;
packs remain the content format; the same `.mcaddon` plays in Minecraft and
in the web world. *Reason:* every runtime is device-proved through this API
and shared by `toString()` serialisation (physics-architecture.md sections
5-6); a native rewrite forks them and loses the device as an oracle.
*Rejected:* porting the runtimes to a native engine API now.
*Consequence accepted:* gameplay inherits Bedrock's shape (teleport-driven
vehicles, 20 Hz scripts). Section 3.8 says how prediction copes.

What is native from the start is everything Bedrock has no concept of:
accounts, sessions, chat, parties, persistence, shards, and later RPG systems
(stats, inventory beyond a hotbar, quests). Those are engine systems with
their own state slots, exposed to scripts - if at all - as an additional
module (`@craftmatic/world`), never by bending the mock.

The host is put behind an interface so isolation can be swapped in later
without touching the mock:

```ts
// script-host/runtime.ts (L2 bedrock)
export interface ScriptRuntime {
  /** Evaluate a pack's entry module and its imports in one context. */
  load(pack: Pack, globals: ModuleGlobals): void;
  dispose(): void;
  /** Wall ms spent in this pack's code in the current tick, when the runtime can tell. */
  budgetUsedMs?(): number;
}
// InRealmRuntime = today's ModuleLoader (new Function). Default; the judge always uses it.
```

**Decision D7: isolation is deferred to P6 and designed for now.** Options
recorded: one Worker per pack with an RPC'd API (every call becomes async:
breaks the synchronous Script API, rejected); QuickJS compiled to WASM with
the facades as host functions (synchronous, the engine Bedrock itself embeds;
cost: marshalling every call - to be measured on `vehicles.js`); pre-reviewed
first-party packs only (what P5 ships with). The "unmodelled is never pass"
guard (`script-host/unmodelled.ts`) is unchanged in every option.

`PlayerExtra` moves from `ScriptHost.players` to an engine state slot
(`players.extra`), because the client model, the walker, replication and
saving all need it without reaching into the mock.

### 3.7 State as data: journal, codec, save

```ts
// kernel/journal.ts
export interface TickJournal {
  tick: number;
  blocks: ReadonlyMap<string /* dimension */, readonly BlockChange[]>;
  spawned: readonly string[]; removed: readonly string[];
  moved: ReadonlySet<string>;            // entity ids whose pose changed
  changed: ReadonlySet<string>;          // ids whose props / tags / body / riders changed
  lines: readonly TimelineEntry[];       // timeline entries of this tick
}

// kernel/codec.ts
export interface EntityState {
  id: string; typeId: string; dimension: string; isPlayer: boolean; name: string;
  pos: [number, number, number]; rot: [number, number]; vel: [number, number, number];
  onGround: boolean; flying: boolean;
  tags: string[]; props: Record<string, number | boolean | string>;
  groups: string[];                      // active component groups, in order (bedrock re-resolves the body)
  riding: { mount: string; seat: number } | null;
  effects: ActiveEffect[];
  dynamic: Record<string /* pack key */, Record<string, unknown>>;
  ext: Record<string, unknown>;          // adapter blobs, each encoded by its own slot
}
export interface SectionState { sx: number; sy: number; sz: number; rev: number; palette: string[]; ids: Uint8Array /* deflated u16|u32 indices into `palette` */ }
export interface WorldSave {
  format: 'cmw1'; rules: string; seed: number; tick: number; idCounter: number;
  generator: { id: string; params: unknown };
  addons: Array<{ uuid: string; version: string; sha256: string }>;   // content is referenced, not embedded
  dimensions: Array<{ id: string; sections: SectionState[] }>;
  entities: EntityState[];
  slots: Record<string, unknown>;        // every StateSlot with an encoder (world dynamic props, player extras ...)
}
export function saveWorld(sim: Simulation): WorldSave;
export function restoreWorld(save: WorldSave, addons: readonly Addon[], options?: SimulationOptions): Simulation;
```

Data-format decisions:

- **D8: a section's palette is local and keyed by `permutationKey` strings.**
  Global palette ids depend on interning order; a save must not. `deflate` is
  fflate's (already a dependency, 0.8.2).
- **D9: only written sections are saved.** Generator output is reproducible
  from `generator` + `seed`; `sectionRev` 0 means "ask the generator".
- **D10: script state is not saved.** `restoreWorld` loads the scripts fresh
  over restored state, which is what `Simulation.reloadScripts()` models and
  what the device does. Scheduler timers, closures and subscriptions are
  gone after a restore; a pack that needs continuity uses dynamic properties,
  as it must on the device. *Rejected:* snapshotting the JS heap (not possible
  in-realm; would tie saves to one script runtime).
- **D11: JSON-shaped first, binary later.** `WorldSave` and the wire messages
  are plain objects with typed arrays, which structured clone carries to a
  Worker for free and a WebSocket carries as JSON + base64 or as a small
  binary envelope. A compact binary encoding is added only against measured
  bytes per client per second (P5).

Stores:

```ts
// persist/store.ts (L2 runtime)
export interface WorldStore {
  readMeta(world: string): Promise<Omit<WorldSave, 'dimensions' | 'entities'> | undefined>;
  writeMeta(world: string, meta: Omit<WorldSave, 'dimensions' | 'entities'>): Promise<void>;
  readSections(world: string, dimension: string, column: ColumnKey): Promise<SectionState[]>;
  writeSections(world: string, dimension: string, column: ColumnKey, sections: SectionState[]): Promise<void>;
  readEntities(world: string, dimension: string, column: ColumnKey): Promise<EntityState[]>;
  writeEntities(world: string, dimension: string, column: ColumnKey, entities: EntityState[]): Promise<void>;
}
// MemoryStore (tests) · FsStore (Bun, one file per region of 32 x 32 columns) · OpfsStore (browser)
```

Column-granular reads are what lets a server load and unload terrain around
players; `saveWorld` / `restoreWorld` are the whole-world convenience built on
the same codec and are what the judge uses (save points in scenarios).

### 3.8 Server, client, replication

```ts
// net/protocol.ts (L2 runtime) - one protocol for loopback, Worker and WebSocket
export interface PlayerInput {
  seq: number;                             // monotonic per client (WalkerInput.seq today)
  forward: number; strafe: number; jump: boolean; sneak: boolean; sprint: boolean; autoJump: boolean;
  yaw: number; pitch: number;              // absolute look the client had when it sampled
  slot?: number;
  actions?: Array<{ kind: 'tap' | 'hold'; ray?: { origin: Vec3; dir: Vec3 }; target?: string } | { kind: 'useItem' } | { kind: 'formAnswer'; id: number; answer: FormAnswer }>;
}
export type ClientMessage =
  | { t: 'hello'; protocol: 1; name: string; token?: string; viewChunks: number }
  | { t: 'input'; inputs: PlayerInput[] }            // unacked inputs, oldest first (redundancy against loss)
  | { t: 'ack'; tick: number };

export interface EntityDelta { id: string; pos?: [number, number, number]; rot?: [number, number]; vel?: [number, number, number]; props?: Record<string, number | boolean | string>; riding?: { mount: string; seat: number } | null; scale?: number }
export type ServerMessage =
  | { t: 'welcome'; protocol: 1; playerId: string; tick: number; rules: string; addons: WorldSave['addons'] }
  | { t: 'chunk'; dimension: string; column: ColumnKey; sections: SectionState[] }
  | { t: 'forget'; dimension: string; column: ColumnKey }
  | { t: 'snap'; tick: number; ackSeq: number; self: EntityState; spawn: EntityState[]; update: EntityDelta[]; remove: string[]; blocks: BlockChange[]; lines: SimLine[]; forms: ShownForm[]; camera: ScriptCamera | null };

export interface Transport { send(m: unknown): void; onMessage(fn: (m: unknown) => void): void; close(): void }

// runtime/server.ts
export interface GameServer {
  readonly sim: Simulation;
  connect(transport: Transport): void;     // a client; 'hello' creates or resumes its player
  tick(): Promise<void>;                   // input phase -> sim.engine.step() -> build and send one snap per client
  start(): void; stop(): void;             // wall-clock pump (the Worker's startClock/pump, generalised)
}
// runtime/client.ts
export interface GameClient {
  readonly replica: ReplicaWorld;          // sections + entity states received; a SolidQuery for prediction
  sendInput(input: Omit<PlayerInput, 'seq'>): void;
  predictedSelf(): PlayerState;            // server state at ackSeq, unacked inputs replayed with tickPlayer
  drawnEntities(renderTimeTick: number): Iterable<EntityState>;   // interpolated between two snaps
}
```

Decisions:

- **D12: server-authoritative state replication, not lockstep.** The server
  simulates; clients receive state. *Reason:* scripts and cross-runtime float
  differences (2.2) make bit-identical simulation on every client something
  that cannot be promised, and an MMO cannot trust clients anyway. Determinism
  is still required on ONE runtime (tests, replays, save/restore), which is
  what the digest enforces.
- **D13: predict only the own walking player, at first.** The client replays
  unacknowledged inputs through `tickPlayer` over its replica's collision
  (the same function, the same shapes). Entities, vehicles and rides are
  interpolated between snapshots, a fixed delay behind (start with 2 ticks).
  A player seated on a script-moved vehicle is carried by the interpolated
  mount. *To measure:* felt input latency driving a scripted car at 50 /
  100 / 200 ms round trip. If it is not acceptable, the pure steppers
  (`carStep`, `flightStep`, `boatStep`, `rideSubstep` - already pure and
  shared, physics-architecture.md section 6) are run on the client as
  prediction for the driver; that is why the "pure core first" rule matters
  here.
- **D14: the walker becomes a `GameClient`.** `AddonSimSession` is rebuilt on
  `GameServer` + a Worker `Transport`; `SimFrame` is derived from `snap` on
  the page side so `addon-preview.ts` changes little. The phone client model
  (`ClientView`, drawn poses, lagged camera) is a server-side observer today;
  it moves to the client side of the judge (it is a model of a CLIENT), fed by
  the same snapshots. The parity test in `test/addon-walk.test.ts` stays and
  gains a digest comparison.
- **D15: interest is per client, by chunk column, with hysteresis.** Enter
  radius `viewChunks`, leave radius `viewChunks + 1`. Entering a column sends
  `chunk` (written sections only; the client runs the generator for the
  rest) and `spawn` for its entities; leaving sends `forget`. An entity's
  column comes from `EntityIndex`. A mount and its riders are always in the
  same interest set as the viewer's own mount chain.
- **D16: the first network server is a Bun process**
  (`scripts/world-server.ts`, `Bun.serve` WebSocket), and the same
  `GameServer` class runs in a browser Worker for single-player. *Rejected
  for now:* Cloudflare Durable Objects as the simulation host. The Workers
  runtime disallows evaluating code from strings, which is how pack scripts
  load (`new Function` in `ModuleLoader`); verify against current Cloudflare
  documentation before any plan that relies on it. A Durable Object remains
  a candidate for the gateway, accounts and the `WorldStore` backend.

What the server validates: inputs are intents, never positions, so "speed
hacks" reduce to input rate; the server takes at most one `PlayerInput` per
tick per client (extra ones queue to a small bound, then drop), clamps stick
values to [-1, 1], re-does every tap/hold pick itself from the ray
(`input/touch.ts` already computes reach and occlusion), and answers a form
only if that form is pending for that player.

### 3.9 The judge stays first-class

The simulator's current job is protected by construction, not by intention:

1. **Golden digests.** Before any behaviour-neutral refactor, a set of
   fixture scenarios (in-memory packs from `pack/fixture.ts`, so CI needs no
   built `.mcaddon`) records `worldDigest` at fixed ticks in
   `test/sim-golden.test.ts`. A refactor that changes one is a behaviour
   change and must say so in its commit. Where built packs exist locally,
   `bun scripts/sim.ts <packs> --digest=<out.json>` records one digest per
   scenario for a before/after diff (same recipe as the favourites sweep:
   baseline from a clean tree).
2. **The `bedrock` profile is the default everywhere the judge runs.**
   `new Simulation()` with no options means today's behaviour, bit for bit.
   The `native` profile is opt-in and has its own tests.
3. **The quirk registry remains the single home of device facts** and stays
   in L2. L1 receives numbers through `RulesProfile` / resolvers built FROM
   the registry by the adapter (`bedrockRules()`), so "a device round changes
   one row" (sim-engine.md) is still true.
4. **"Unmodelled is never pass"** is untouched; the catalogue generator and
   `guard` do not move.
5. **The judge gains from each phase:** save points (start a regression at
   the tick before the bug instead of replaying 3,000 ticks), a second real
   client in scenarios (two-player marketplace cases through the protocol),
   replay files (inputs + digests) as device-round artefacts, and the
   walker showing exactly what a network client would see.

### 3.10 Building: blocks, then piece groups (SIM-05, SIM-06)

The user (2026-12-14): the world supports building block by block, and later taking a LEGO set APART to build
something larger - a bigger Hogwarts, a longer coaster track - starting with GROUPS of pieces, not single bricks.

**Blocks (SIM-05, P4).** Nothing new below L2: `setBlock` is already a journalled engine write (`WriteLog`,
increment 1), so a placed or broken block is saved (D9), digested and replicated like any script's write. What P4
adds is the player's side: an `input/build.ts` intent (`place {dimension, cell, face, block}` / `break {cell}`)
that the server validates - reach (the device's ~5 blocks in Survival, measured before it is a constant), the
cell is air (place) or not bedrock (break), the player's own box is not inside the new block - and then writes.
The client predicts the write and rolls it back on refusal (P2's prediction rule). An inventory is a state slot
(`slots.inventory`, D10 keeps it out of scripts); Creative skips it.

**Piece groups (SIM-06, after P4).** A group is a sub-assembly lifted whole out of a placed set, carried, and
snapped into a new build. Decisions:
- **D17: a group is the SOURCE's own sub-model**, never a geometric cut: an MPD section, an LXFML `<Group>` or
  sub-build, a coaster's track piece (`coaster-track.ts` already names each). The source's builder chose those
  boundaries, so a group is something a child recognises (a tower, a wall, a car). A model with no sub-models
  offers its connectivity components as the fallback, flagged as guessed: the export's own `connectedClusters`
  (part boxes within 4 LDU, the rule `stray-fragments.ts` drops debris by), after its figures (`groupFigures`) are
  split out - not the viewer's `auditConnectivity`, whose part cache only the browser fills (increment 10).
- **D18: a group carries its parts, not voxels.** `{ id, source: {set, path}, parts: PartRef[], connectors }`, its
  geometry compiled by the same entity compiler as the shell (`ldraw-entity-compiler.ts`), so a lifted tower draws
  exactly as it did in the set. Disassembly removes the group's parts from the placed shell (a re-compile of the
  chunks it touched: the lattice chunks, `splitStaticShell`) and their colliders (`buildColliderGrid` over the rest).
- **D19: the snap rule is the stud lattice plus the connector table.** A group is placed on the lattice of the
  build it joins - 20 LDU across, 8 LDU up, a quarter turn about y - and is ACCEPTED only where at least one of its
  connectors (studs, anti-studs and the LDCad attachment points `attachment-snaps.ts` already carries for 413
  parts) meets a free opposite connector within the audit's tolerance (TOL 8 LDU, |cos| > 0.95), and its parts
  overlap none already there. That is the physical-validity verifier of the ROADMAP applied at build time: a
  child cannot float a tower in mid-air, and a snap that the table cannot judge (a part without connectors) is
  refused with its reason rather than guessed.
- **D20: a built creation is a new source.** Its parts list is written as an LDraw MPD (each group a section),
  so the exporter, the viewer, the Bedrock pack and the judge all read it as they read any set.

Measured (increment 11): a lift was a WHOLE shell re-compile - 49-67 s on 10261's 4,209 parts - re-cubing every
lattice chunk, because the grain plan is global. Increment 12 made it per chunk (`web/src/engine/shell-lift.ts`):
8.7 s for a track piece or a 1,929-part coaster end, only the chunks that draw differently replaced. Re-laying the
colliders is cheap (0.5 s).
The group index (increment 10), the snap judge, the carry intents and the creation MPD (increment 11) are built;
the DBIX converter keeps the LXFML sub-builds as MPD sections (`TODO(sim-piece-groups-dbix)`, increment 10's census).

## 4. Phased plan

Each phase lists what is reused and what is written, and its exit test. A
phase is done when its tests pass under `bun run test`, `bun run typecheck:web`
is clean, `bun scripts/_physics_spec_check.ts` passes (run typecheck first;
it hangs on a syntax error), and the golden digests are unchanged unless the
phase says otherwise.

### P0 - Baseline and guards

- Written: `kernel/digest.ts`, engine-owned `IdAllocator`,
  `test/sim-digest.test.ts`, `test/sim-golden.test.ts`,
  `sim/layers.ts` + `test/sim-layers.test.ts`, `scripts/_sim_bench.ts`
  (ticks/s and ms per system for a fixture world at 1, 8, 32 players under
  Bun and Node; a Chrome Worker number by hand through the walker).
- Reused: everything.
- Exit: two runs in one process give equal digests; the layer test passes
  with every existing upward import listed by name (the three
  core->craftmatic imports, each L1 -> `quirks/` import, `core/engine.ts` -> `pack/`)
  and fails on any new one; the bench numbers are written into this
  document's section 6 table.

### P1 - State as data

- Written: `kernel/state.ts` (registry), `kernel/journal.ts`,
  `kernel/codec.ts`, `Section.rev`, `drainChanges`, accessor-based dirty
  tracking on `SimEntity`, `saveWorld` / `restoreWorld`, `persist/store.ts`
  with `MemoryStore` and `FsStore`.
- Moved (behaviour-neutral): the WeakMap side tables of `input/drag.ts`,
  `physics/body-systems.ts`, `client/camera.ts` into state slots;
  `PlayerExtra` from `ScriptHost.players` to a slot; `Timeline` gains an
  optional ring limit (off for scenarios, on for servers).
- Exit: save -> restore -> digest equal; restore + N ticks equals
  `reloadScripts()` + N ticks on the original (same digest); a journal
  replayed onto a copy of the pre-tick state reproduces the post-tick digest.

### P2 - Server and client, in process

- Written: `net/protocol.ts`, `net/loopback.ts`, `runtime/server.ts`,
  `runtime/client.ts` (`ReplicaWorld`, interpolation buffer, own-player
  prediction), per-player input queue in `input/` (`ControlState` stays as
  the per-tick view the systems read; the queue feeds it in the `input`
  phase).
- Rewritten: `web/src/ui/addon-sim-worker.ts` as a thin Worker host of
  `GameServer`; `addon-sim-client.ts` as `GameClient` + the `SimFrame`
  adapter.
- Reused: `tickPlayer`, `screenPick`, `tap` / `interact`, the scenario
  runner (a scenario's steps drive a client's inputs when run in "through the
  wire" mode; the default mode stays direct).
- Exit: over a loopback with 0, 2 and 5 ticks of artificial delay and 10 %
  message loss, (a) the replica's digest over the client's interest equals
  the server's digest over the same region once inputs stop, (b) the
  predicted own player equals the server's at every acked tick on a walk with
  jumps and a step (zero corrections at zero loss), (c) the walker parity
  test passes on the new session.

### P3 - The Bedrock seam

- Written: `kernel/rules.ts`, `bedrockRules()` in `quirks/`, `BodySpec` +
  `ComponentResolver`, `ShapeSource`, neutral engine events with the adapter
  mapping them to after-events, `BedrockContent.install(engine, addon)`
  taking over `SimEngine.loadAddon`'s body (the method stays as a delegate).
- Moved: the 19 quirk reads in L1 into profile keys or adapter-installed
  systems (hover mounts, dismount order and rider yaw lag are Bedrock
  behaviour: their systems move to L2 and are installed by the adapter;
  `tickPlayer` / `tickBody` and the generic players/entities systems stay).
  The three core->craftmatic imports are inverted or copied (`zip-utils` is
  generic: move it under `kernel/`; the two constants files: the registry
  owns the measured number and the exporter imports it, or the adapter
  injects it - decide per constant with the physics spec check in view).
- Exit: `test/sim-layers.test.ts` allow-list is empty for L0/L1; golden
  digests unchanged; a `native`-profile world with no pack and no script host
  runs a walking player (a new test), proving L1 stands without L2.

### P4 - The play client

- Written: `web/src/ui/play/` - a section mesher (greedy quads per section,
  re-meshed when the replica's `rev` changes, one material atlas), block
  appearance table for the vanilla shapes `BlockTypes` knows plus pack
  blocks, sky/fog/light kept simple, input mapping (keyboard + mouse, touch
  stick and buttons with the dark, mobile-first UI the project standard asks
  for), HUD for `lines` and forms; `OpfsStore`; a terrain generator beyond
  flat (seeded heightmap) registered by id.
- Reused: entity drawing from `addon-preview.ts` (appearance groups, bone
  matrices, materials) factored into a shared module; `GameServer` in a
  Worker; the wand and every runtime, unmodified, through packs.
- Exit (offline): mesher unit tests (quad count and bounds for known
  sections, re-mesh only on `rev` change); a headless "play session" test
  that joins, places a fixture pack with its wand, walks, saves to
  `MemoryStore`, restores and finds the model. Browser checks (frame time
  on the Pixel-class budget, touch controls) are manual gates recorded in
  the testing guide, as the walker's are.

### P5 - Network multiplayer

- Written: `net/ws.ts` (browser and Bun transports), `scripts/world-server.ts`,
  `net/interest.ts`, `EntityIndex`, per-client snapshot building with delta
  against the last acked snap, reconnect/resume by token, input rate bounds,
  chat as a native system, a server console (tick ms, clients, bytes/s).
- Exit: an integration test starts the server on an ephemeral port in the
  test process and connects 2-4 `GameClient`s over real WebSockets: both see
  each other move, a block one places reaches the other, a client outside
  another's interest receives nothing about it, a dropped connection resumes
  with the same player. A soak script (not in CI) runs 32 scripted clients
  for 10 minutes and prints tick ms percentiles and bytes/s per client.

### P6 - MMO concerns (design only until P5 numbers exist)

Region shards (one `GameServer` per region, entity and player hand-off across
the seam, a gateway that routes a client to its shard), script isolation and
per-pack CPU budgets (D7), a durable `WorldStore` backend, accounts, parties,
economy and RPG systems as native slots and systems, moderation, and package
extraction (`web/src/sim` becomes a workspace package with its own name).
Each needs measurements P5 produces: entities and players a single 20 Hz
shard sustains, script ms per pack per tick, bytes per client.

### Reuse versus rewrite, at a glance

| Area | Reused as is | Changed in place | New |
|---|---|---|---|
| Physics | `body.ts` | systems read `BodySpec`; Bedrock-only systems move to L2 | - |
| World | sections, palette, generators, `solidsNear` | `rev`, journal, numeric columns, `ShapeSource` | interest, codec, stores, non-flat generator |
| Entities | `SimEntity` API, definitions | `body`, `ext`, accessors | `EntityIndex`, `EntityState` |
| Scripts | mock, catalogue, guard, scheduler, GameTest module | `PlayerExtra` to a slot, events mapped | `ScriptRuntime` interface (isolation later) |
| Judge | scenarios, invariants, regressions, quirks, reports | optional through-the-wire mode, save points | golden digests |
| Browser | `addon-preview.ts` entity drawing, input handling | Worker session on `GameServer` | mesher, play UI, OPFS store |
| Net | `WalkerInput.seq`, `SimFrame`, `interpolatePose` ideas | - | protocol, server, client, transports |

## 5. Risks and what to measure

| Risk | Why it is real | Measure / mitigation |
|---|---|---|
| A refactor silently changes judged behaviour | the regression set depends on exact tick outcomes | golden digests (P0) before any P1-P3 move; one behaviour-neutral change per commit |
| Cross-runtime divergence (JSC vs V8) | `Math.sin`/`cos`/`hypot` are not specified bit-exact; the predicted path uses them: `stickToWorld` in `input/controls.ts` (`sin`, `cos`) and `tickPlayer` in `physics/body.ts` (`hypot`, 4 calls) | P0: the same fixture run under `bun` and under `node`, digests compared per 100 ticks; if they differ, find the first differing entity. Mitigations in order: replace `hypot` with `sqrt(x*x + z*z)` (`sqrt` IS specified exactly) under unchanged golden digests if it is bit-equal, kernel-owned `sin`/`cos` for the stick, and in any case a reconciliation tolerance (a correction under 1e-6 block is not applied) |
| Prediction mismatch on stairs, bands and steps | the client's replica must hold the same collision shapes as the server | P2 exit test (b); `chunk` carries permutations, and the client resolves shapes with the same `ShapeSource` |
| Script-moved vehicles feel laggy over a network | D13 interpolates them | P5: drive at 50/100/200 ms; fallback is client-side pure steppers |
| Per-tick allocation and scans at many players | `updateLoaded` builds strings per player per tick; `loadedEntities` filters the whole map | P0 bench at 1/8/32 players; numeric columns in P1, index in P5 or earlier if the bench says so |
| The macrotask drain caps throughput | one `setImmediate`/`setTimeout` per tick | P0 bench; change only with digests unchanged |
| Memory growth on a long-lived server | `Timeline.entries`, `WriteLog`, facade maps keyed by entity | ring limits (P1); the existing `scripts/_sim_memory_probe.ts` extended to a 1 h run |
| `new Function` under CSP and on untrusted content | pack scripts are evaluated from strings | first-party packs only until D7 is built; the play client's CSP documents `unsafe-eval` for the Worker only |
| Scope: Minecraft-clone creep | vanilla behaviour is a very large surface | D4; a block behaviour is added only for a feature that ships |
| Two protocols (walker and network) drifting | `SimFrame` exists today | D14: one protocol, `SimFrame` derived |
| Save format churn | first format is JSON-shaped | `format: 'cmw1'` and a version test that loads a checked-in tiny save |
| Side tables missed in the move to slots | state outside the registry is invisible to save and digest | P1 exit test "restore + N ticks == reload + N ticks" fails on any missed table that affects behaviour |

Numbers this design does not have and should not guess: ticks/s per runtime,
ms per system, entities per favourite pack at rest, snapshot bytes per client,
QuickJS marshalling cost. Section 6 is where they are recorded.

## 6. Measurements (to be filled by P0)

| Measurement | Bun | Node | Chrome Worker | Date / commit |
|---|---|---|---|---|
| `step()` ticks/s, empty fixture world, 1 player | | | | |
| `stepSync()` ticks/s, same | | | | |
| ms/tick by system, fixture vehicle pack, 1 / 8 / 32 players | | | | |
| digest equal across runtimes after 2,000 ticks (walk + vehicle fixture) | | | | |
| entities loaded, largest favourite pack placed (local packs only) | | | | |

## 7. The first increments

Each is one session, test first. None changes judged behaviour.

### Increment 1 - `worldDigest` and engine-owned entity ids

**DONE 2026-12-14.** `web/src/sim/core/digest.ts` (`worldDigest`; in `core/` until the kernel layer exists,
Increment 2), `WriteLog.orderedBlocks`, `DynamicStore.canonical`, `SimEngine.dimensionList` and the engine's
own entity counter. `test/sim-digest.test.ts` failed first exactly as predicted (two worlds, different ids),
passes with the counter; the golden digests are `test/fixtures/sim-golden-digests.json`. The 46 test files
that use the simulator all pass. Not yet in the digest: script-host state (# TODO(sim-digest-host)).

Why first: every later exit test is "the digests are equal". It also removes
the one process-global that makes two worlds in one process differ.

- Test first, `test/sim-digest.test.ts` (build worlds with `fixtureAddon` /
  `simHost` so no built pack is needed):
  1. *two worlds, one process, same digest* - build the same fixture world
     twice in the same test, spawn the same entities without explicit ids,
     run 200 ticks with the same held controls, expect equal
     `worldDigest`. **Fails today** once the digest exists, because
     `nextEntityNumber` is module state and the second world's ids differ
     (write the digest function first in the same session, see the failure,
     then fix the ids).
  2. *sensitivity* - one `setPermutation`, one entity moved by 1e-9, one tag
     added, one actor property changed: each changes the digest.
  3. *insensitivity* - reading blocks (which materialises
     `materialiseOnRead` sections) and calling `loadedEntities()` do not.
  4. *sync and async agree* - `run(200)` and `runSync(200)` on a script-free
     world give the same digest.
- Implement: `kernel/digest.ts` - FNV-1a 64 over, in order: tick; entities
  sorted by id (id, typeId, dimension, pos/rot/vel as float64 bits,
  onGround, valid, sorted tags, sorted props, active groups, riding, sorted
  effects, dynamic properties per pack sorted by key); per dimension the
  blocks that were WRITTEN, in a fixed order, each as its position and
  `permutationKey` string, never its palette id (ids depend on interning
  order). "Written" must mean recorded by `setPermutation`, not "the section
  exists": a `materialiseOnRead` generator creates sections on a read, and
  test 3 forbids a read from changing the digest. `WriteLog`
  (`world/write-log.ts`) answers `hasBlock` but does not enumerate, so the
  session adds an iterator to it (or a per-section written bitmap beside
  `Section.ids`) rather than scanning every existing section. Then
  `SimEngine` owns the counter: `spawnEntity` / `addPlayer` compute the id
  with today's formulas (`n * 17 + 4294967296`, `-(4294967295 - n)`) from an
  instance counter and pass it to the `SimEntity` constructor; the module
  global stays only as the fallback for entities constructed outside an
  engine.
- Risk to check in the session: any test that relies on ids being unique
  across engines in one process (`grep` for literal ids in `test/`); the
  first world of a process gets the same ids as today, so recorded traces
  and device-replay fixtures are unaffected.
- Also add `test/sim-golden.test.ts` with 3-4 fixture scenarios (a walk over
  a step, a mob falling, a rideable with a seated player, a scripted
  interval that teleports an entity) pinning digests at ticks 1, 50, 200.

### Increment 2 - the layer manifest and its gate

**DONE 2026-12-14.** `web/src/sim/layers.ts` + `test/sim-layers.test.ts` (failed first on the empty manifest:
no folder had a layer). 15 violations listed, each with a TODO: 7 reads of `quirks/registry` from L1
(`TODO(sim-layer-rules)`, the P3 RulesProfile), the engine loading packs, input/steps.ts being a judge's step
handler, and four imports from `web/src/engine`. Deviation: the digest stays in `core/digest.ts` as L1 (it
reads `SimEngine`/`SimEntity`), not in a `kernel/` folder; there is no `kernel/` yet. Folders split by file:
`core/` and `input/` (screen, device-script, scheme are L2). `render/` is L2.

Why second: it is small, and from here on every new file has a declared
layer.

- Test first, `test/sim-layers.test.ts`: reads `web/src/sim/layers.ts`
  (`LAYERS: Record<folder, 0 | 1 | 2 | 3>`, `FILE_LAYERS` for the folders
  split by file - `core/`, `input/` -, `KNOWN_VIOLATIONS: Array<{ from:
  string; to: string; todo: string }>`), parses every `import ... from` under
  `web/src/sim` (a regex over lines is enough; the code base writes one
  import per statement), and fails on (a) a folder with no layer, (b) an
  import from a higher layer or from outside `web/src/sim` that is not in
  `KNOWN_VIOLATIONS`, (c) a `KNOWN_VIOLATIONS` entry that no longer occurs
  (so the list can only shrink), (d) any import of `web/src/ui`, `three` or a
  DOM type from L0-L2. **Fails first** against an empty manifest; the
  session then fills the manifest with the truth: the three
  core->craftmatic imports, and every L1 -> `quirks/` import as a listed
  violation with its P3 TODO.
- Implement: the manifest, the test, and a `kernel/` folder holding the
  digest from increment 1 (move it there) plus a README line in
  sim-engine.md's architecture block.
- Deliberately not in this increment: fixing any violation.

### Increment 3 - the state codec and whole-world save / restore

**DONE 2026-12-14.** `web/src/sim/core/save.ts` (`saveWorld` / `restoreWorld`, format `cmw1`, L2: it builds a
`Simulation`), with `SimEngine.entityCounter` / `adoptEntity`, `DynamicStore.exportState` / `importState` and
`ScriptHost.exportWorldState` / `importWorldState` (time of day, world dynamic properties, saved structures). All
five tests in `test/sim-save.test.ts` pass; "restore equals reopen" passed first time on its fixture (a scripted
world whose memory is dynamic properties, a seated rider, a group-scaled cart), so it surfaced no hidden side-table
state there - a world with figures, vehicles and rides is not yet tried (# TODO(state-slot)). Deviations: blocks are
saved per dimension (a save-local palette + base64 Int32 cells), not per section with fflate; a pack without a uuid
(test fixtures) is identified as `name:<name>`; entity components are saved as they are (a removed group can strip
base components, so they are not derivable from the active groups).

Why third: it is the first use of "state as data", it gives the judge save
points, and replication (P2) reuses the same `EntityState` / `SectionState`.

- Test first, `test/sim-save.test.ts`:
  1. *round trip* - fixture world with a placed structure, a mob, a seated
     player, tags, actor properties, per-pack dynamic properties; run 100
     ticks; `restoreWorld(saveWorld(sim), addons)`; expect equal digests and
     an equal next entity id.
  2. *restore equals reopen* - on a world whose script keeps state only in
     dynamic properties: original `reloadScripts()` then 100 ticks versus
     restored copy then 100 ticks with the same inputs; expect equal
     digests. (D10's contract, stated as a test.)
  3. *palette independence* - restore into a `Simulation` that interned
     other permutations first; expect equal digest.
  4. *format* - `JSON.stringify` of the save with typed arrays base64'd
     parses back to an equal save; `format === 'cmw1'`.
  5. *honest failure* - a save naming an add-on that is not supplied throws
     with the add-on's uuid, never restores a partial world.
- Implement: `kernel/codec.ts` (`encodeEntity` / `decodeEntity`,
  `encodeSection` / `decodeSection` with fflate), `saveWorld` /
  `restoreWorld` in `core/` (they need `Simulation`), encoders for the state
  that today lives in `ScriptHost` (`worldDynamic`, `players`,
  `savedStructures`) exposed through narrow methods rather than by moving
  the fields yet. The side tables that test 2 shows to matter get a
  `TODO(state-slot)` and, if small, are moved in the same session.
- Expected finding: test 2 is the one likely to expose state nobody listed
  (scheduler-relative timing after reload, the GameTest module's maps,
  `pickStaleAt`). Each one found is either saved, or documented as script
  state that D10 says is not saved.

### Increment 4 - the tick journal

**DONE 2026-12-16.** `web/src/sim/core/journal.ts`: `recordJournal(sim)` seals a `TickJournal` after every tick
(`ORDER.journal` 95, after the observers) - blocks written per dimension with their final permutation (each
`VoxelWorld.changes` WriteLog, drained at the seal), entities spawned / removed / moved / changed, the post-tick
`EntityState` of each spawned, moved or changed one, the tick and the next entity number. `applyJournal(replica, j)`
applies one to a world restored with `restoreWorld(..., { scripts: false })`. `save.ts` now exports
`entityStateOf` / `applyEntityState` (the save and the journal share one entity codec); `digest.ts` exports
`entityParts` (pose vs rest). `test/sim-journal.test.ts` (4 tests) replays 120 ticks of the scripted fixture world
(script moves, block writes every 10th tick, a mid-run spawn, removal, dismount and a test-laid block) onto a replica
and compares digests EVERY tick: equal on the first run. Deviations: changed entities are found by comparing digest
parts with the previous seal (O(entities) per tick), not accessor dirty tracking (# TODO(journal-dirty), until a
server's entity count makes it measurable); host world state (time, world dynamic properties) and a player's
hotbar-only changes are not journalled, as they are not in the digest (# TODO(journal-host)). The fixture world is
shared with the save tests (`test/_sim-world-fixture.ts`).

### Increment 5 - P2 first cut: server and client over a loopback

**DONE 2026-12-16.** `net/protocol.ts` (`hello` / `input` / `ack`; `welcome` / `snap` / `resync` / `refused`;
`Transport`), `net/loopback.ts` (an in-process pair with a delay in ticks, a seeded loss rate and JSON copies),
`runtime/server.ts` (`GameServer`: input phase - one queued input per client per tick, stick values clamped, look
absolute - then the world's tick, then one `snap` per client carrying EVERY journal it has not acknowledged) and
`runtime/client.ts` (`GameClient`: a replica restored with `scripts: false`, moved only by journals; numbered inputs
resent until acknowledged). `test/sim-net.test.ts`: at 0 / 2 / 5 ticks of delay, with and without 10 % loss, every
tick the replica reaches has the server's digest at that tick, and it catches up to within the round trip.
Found by the loss cases and fixed: a lost `hello` or `welcome` stalled the client for good (the client now repeats
its hello until a world arrives; a repeated hello gets the world again as the same player), and a lost `resync` stalled
it until the backlog overflowed again (an unacknowledged whole save is re-sent every `RESYNC_RETRY_TICKS`).
Not yet (each a TODO in the files): interest management (`net-interest`: every client gets the whole world), own-player
prediction (`net-predict`, exit b), interpolation (`net-interp`), taps / holds / forms (`net-actions`), the walker as
a client (exit c), a wall-clock pump, the Bun WebSocket host (SIM-07).

### Increment 6 - own-player prediction (D13, P2 exit b)

**DONE 2026-12-16.** The players system's walking step is one exported function, `walkPlayerTick`
(physics/player-systems.ts); the validated input-to-controls mapping is `controlsOfInput` / `lookOfInput`
(net/protocol.ts). `GameClient` walks a detached copy of its own player ahead of the server with both, records the
prediction per input, and on each acknowledgement compares it with the server's player (`corrections`), rebases and
replays the unacknowledged inputs. `test/sim-net.test.ts`: a walk with a jump every 12 ticks over a one-block step at
0 / 2 / 5 ticks of delay has ZERO corrections over 90+ acknowledged inputs, and the drawn self equals the server once
it stands; with 10 % loss it agrees again once its inputs are acknowledged. A prediction that ignores Jump gives 5
corrections (checked by hand). Not predicted: riding or flying players; the auto-jump decision is not replicated
(`TODO(net-predict-autojump)`); a server tick with no queued input repeats the held controls, which the client cannot
know in advance (corrections under loss).

### Increment 7 - the walker as a `GameClient` (D14, P2 exit c)

**DONE 2026-12-18.** `AddonSimSession` (web/src/ui/addon-sim-worker.ts) places the pack on the server alone, then
hosts a `GameServer` over the placed world and the page player's `GameClient` over an in-worker loopback (no delay,
no loss; `GameServer.admit` takes the host's existing player). Each tick samples the page's input into ONE
`PlayerInput`: the stick, look drags (`drag`, `dragPx`, routed on the server by `sim/input/drag.ts`), `sneakMode`, a
hotbar `slot`, a `tap` (at a screen point or the crosshair), a `hold`, the `viewport`, and `fly` (granted by
`allowFly`). The server's input phase applies it through `runtime/actions.ts` `applyPlayerInput`, which re-does every
pick along the ray from the camera the player sees; an action rides on its input, so a resent input never taps twice.
Beside each journal a snap now carries the player's `PlayerView` (script camera, slot, HUD lines addressed to all or
to that player), applied with the journal of its tick, so a line is shown exactly once however often it is resent.
The frame the page draws is read from the replica and the view; the whole save of the welcome gives the page every
placed block in the first tick's frame.
Found by the parity test and fixed: JSON writes -0 as 0, and a coaster car's `body_y` property is -0 after the ride
math, so every replica tick differed from the server. Saves, journals and messages now go through `core/wire.ts`
(`toWire` / `fromWire`: JSON with -0, NaN and the infinities kept exact).
`test/addon-walk.test.ts` (10261, 600 ticks): the timeline, poses and unmodelled ranking equal the CLI's as before,
AND the replica's digest equals the server's at every tick, every input acknowledged, one welcome and no resync.
`test/sim-net.test.ts`: one tap = one hit on the entity the server picks; a slot comes back in the view; HUD lines
arrive exactly once at 2 ticks delay and 10 % loss, a line for another player never; the script camera arrives.
Cost: 3.0 ms a tick median against 0.8 ms on the direct session (10261, Node; the journal's whole-entity diff,
`TODO(journal-dirty)`).
Still read on the host side (TODOs in the worker): the phone client model `ClientView` observes the SERVER's world
(`net-client-view`, D14 moves it to the client), the sneak latch, form answers (`net-forms`), and the walker's
teleport / respawn / scenario steps, which act on the server as the host's own.

### Increment 8 - the Bun world server over WebSockets (D16, SIM-07)

**DONE 2026-12-18.** `scripts/world-server.ts <pack> [--port=] [--size=] [--rotation=] [--digests[=N]]` places the
pack with its own wand (the CLI's `place` step), then hosts the world as a `GameServer` over `Bun.serve` WebSockets
with a wall-clock pump at 20 ticks a second (catch-up capped at 5 ticks). `net/websocket.ts`: `socketTransport` (a
client's WebSocket: browser, Node or Bun) and `PushTransport` (the server's end of one connection); one wire-text
frame per message. `GameServer.disconnect` drops a closed connection's player; `digestEvery` puts the server's
world digest in every Nth snap and `GameClient.digestsChecked` / `digestMismatches` compare the replica at that tick.
`test/sim-ws.test.ts`: the server as its own Bun process on 10261, two Node clients join over real sockets, walk two
ways, and every sampled digest matches; each replica holds both players apart; a closed client's player leaves the
other's replica; one welcome each and no resync.
Found by that test and fixed in the protocol (each had made the two clients spiral into repeated whole-world saves,
up to 28 in 20 s): a digest EVERY tick is a whole-world hash on both ends (now sampled, default every 10th tick); a
whole save unacknowledged after 0.5 s was re-sent while the client was still loading it (~1 s for 10261) - the retry
now waits 2 s and doubles to 8 s; a client that had just loaded its welcome was resynced because the journals of its
loading second passed the 40-tick backlog (now only a STALLED client - acknowledgements not advancing for 40 ticks -
or one 160 ticks behind is resynced); and the client's repeated hello (its defence against a lost one) was answered
with a fresh welcome each time (now ignored while a welcome is out; a lost welcome is re-sent as a welcome).
Not yet: a page joining a remote server (the walker hosts its own world; a "join" mode needs the page to read
frames from a remote client), interpolation (`net-interp`), the phone client model on the client side
(`net-client-view`), interest management (`net-interest`), accounts / resuming a player, script isolation for
packs from elsewhere (`TODO(sim-isolation)`, the user's security condition for third-party packs).

Next: the walker's "join a server" mode (the page's `GameClient` over `socketTransport`), with interpolation; then
`TODO(sim-piece-groups)` (SIM-06).

### Increment 9 - the walker joins a remote world server, with interpolation (D13, D14, SIM-07)

**DONE 2026-12-18.** The LEGO tab's Walk add-on view has a **World server** panel (a ws:// field, default
`ws://localhost:7070`, remembered per browser; Join / Leave; on phones it sits in the HUD with the size panel). Join
sends the page's pack bytes and the URL to the simulator Worker; `AddonSimSession` (addon-sim-worker.ts) drops its own
world and routes every message to a `RemoteSimSession` (addon-sim-remote.ts): a `GameClient` over
`socketTransport(new WebSocket(url))`. The page's input is sampled into one `PlayerInput` a tick by the SAME
`InputSampler`, and frames are built with the same `FrameTracker` (addon-sim-frame.ts; both sessions share them). The
frame's own player is the client's PREDICTED position; the look is the server's, the page's unseen drags on top (a
frame's `seq` is the last page input the server acknowledged). The sneak latch runs on the client (`ControlState`
over the inputs sent, the server's own logic). The welcome now carries a `WorldInfo` record (`GameServerOptions.info`;
`world-server.ts` sends the placement - label, anchor, box, size, turn - through `adapters/craftmatic/placement-info.ts`),
so the page draws the pack at the size and turn the SERVER placed it; a server without one, another pack (the save
names a pack uuid not supplied: `GameClient.failed`), a refusal, a closed socket or no welcome in 30 s fail the join
with the reason in the panel. The HUD says "joined <url> as <name>". Other players are drawn as a 0.6 x 1.8 stand-in.
Refused in join mode, each with a status line (never silently): teleport, respawn, scenario steps (`stepDone` not ok),
fast-forward, pause, free-fly (stripped from the input), form answers; the invariants do not run (`violations` stays
empty), the unmodelled ranking is not replicated, and the phone client model (`ClientView`) is absent (`hooks.clientCamera`
false, frames carry no `drawn`; the page draws the script camera as asked).
Interpolation (`sim/runtime/interp.ts`, `GameClientOptions.interpolate`): the client records each replica tick's
entity poses (`PoseHistory`, 40 ticks, unchanged poses shared) and `drawnEntities(renderTick)` draws every entity but
the own player between the two ticks around the render time. `RenderClock` runs that time on the wall clock at the
game's rate, warping at most 20 % toward `INTERP_DELAY_TICKS` = 2 behind the newest snap (one late or lost snap is
ridden over: the next carries both journals; Bedrock's own client draws entities ~3 ticks behind), never past the
newest snap (a stall freezes, it does not run backwards), and starts over past 6 ticks off. Yaw goes the short way;
a move faster than `SNAP_BLOCKS_PER_TICK` = 8 (twice the 3.92 terminal fall speed) or a change of dimension is a cut,
drawn at the old pose until the render time reaches the new snap; a spawn appears at its own pose at its tick, a
removal stays until then. `SimFrame.renderTick` carries the render time; the page's Molang motion divides by it.
Tests: `test/sim-interp.test.ts` (between two snaps, yaw across 180, a teleport and a dimension change cut, spawn and
removal, the history, the clock: delay, bursts of two every 100 ms at a steady 0.8-1.2x rate, a stall held, a resync
restarted); `test/sim-ws.test.ts` "the walker joins a world server": the world server as a Bun process on 10261, the
walker session joins over Node's WebSocket, walks 2 s and stands 2 s; its player moved, every page input was
acknowledged, every sampled digest matches (4 or more checked), one welcome; a second plain client is in every frame as `minecraft:player`
and between consecutive frames never moves more than 0.6 blocks per render tick passed; teleport and a scenario step
are refused; Leave removes the walker's player from the other client's replica (~9 s). Checked in Chrome on a dev
server: two pages (1280 x 800 and 412 x 860) joined one server, each drew the other and the server's builder.
Measured: over localhost the render time ran 1.8-2.8 ticks behind the newest tick; a NEW client's welcome stalls the
server ~0.5 s (the whole-world save of 10261), every other client's drawing freezes at its newest snap and then cuts
forward (the clock restarts) - a cost of whole-world welcomes until interest management (`net-interest`).
Not yet: the phone client model on the client side (`net-client-view`), forms over the wire (`net-forms`), a page
joining a host on another machine (only localhost was run; the server binds 127.0.0.1 unless `--host=`), a browser
world server (D16's Worker host for single-player is the hosted mode, not a server others join), vehicles driven
over the network (D13's felt-latency measurement), interest management, accounts.

Next: `TODO(sim-piece-groups)` (SIM-06) - disassemble a set into piece groups for bigger builds.

### Increment 10 - the piece-group index (SIM-06)

**DONE 2026-12-18 (the index only; lift / carry / snap is next).** `buildPieceGroupIndex` (sim/adapters/craftmatic/
piece-groups.ts, L3: it reads the app's source parsers) returns a source's piece groups per D17 as a tree: `{ id,
label, source: { kind, path }, partIndices, partCount, guessed, role, children }`, a group's `partIndices` being its
whole subtree. Kinds: `mpd-section` (one group per sub-model INSTANCE, nested as the sections nest), `lxfml-subbuild`
(the instruction tree's `<SubBuild>`s, each holding the bricks its steps bring `<In>`; a brick named twice is the
first sub-build's), `lxfml-group` (`<GroupSystems>` groups, only where there is no sub-build), `track-piece` (every
placement `coaster-track.ts` measures a running line for, as a child of the group holding it), and the guessed
remainder: `figure` (the export's `groupFigures`) then `connectivity` (`connectedClusters`, part boxes within 4 LDU).
NOT groups: an MPD's embedded part sections (`isEmbeddedPartSection`, now exported from the parser and used by it), an
`Unofficial_Shortcut`, a Studio `IsSubModel False` assembly (42172's flexible axle segments, 910047's hips-and-legs:
the parser expands them, they are still parts) and any section with its own geometry lines. A LONE top-level source
group is the model's wrapper and is opened (`unwrapped`): 10261's `main.ldr` places one `coaster.ldr`, 76417's LXFML
one `Path` sub-build. Figures: a figure is a group where the source made it one (a `minifig 1` sub-model, a
`Figure1` sub-build); every group gets `role: 'figure'` when it holds a torso and at least half its parts are figure
parts, and in the guessed remainder each figure is split out before the connectivity pass.
The parser changes are additive: `ParsedBrick.sourceInstance` (which copy of each sub-model in `sourcePath`: 10261
places `support6.ldr` more than once), set only inside a sub-model so a flat file parses as before, and
`ParsedBrick.sourceRef` (the LXFML `<Brick>` refID, else uuid) with `lxfmlTextOf` factored out of the LXF parse.
D17's fallback is the export's `connectedClusters`, not the viewer's `auditConnectivity`: the latter reads a part
cache only the browser fills.
Census (`bun scripts/_piece_group_census.ts --all=300`, offline, `output/piece-group-census-2026-12-18c/`):
- **Favourites (45, first picks):** 6 carry source groups, all MPDs (10261, 10326, 21061, 21063, 21318, 76419);
  39 are flat. Mean share of parts in non-guessed groups 9.0 %; median of the per-set median source-group size 13
  parts. 10261: 19 top-level source groups (coasterend2 1,929, coasterend1 1,868, then the chain lift and the
  track slider), 288 in the tree, 44 track pieces, 99.5 % covered. 21318: 103 top-level, 89.1 %. 5 sets carry track
  pieces (10261, 10303, 10341, 60380, 76417).
- **The DBIX originals:** all 23 favourites picked from DbixConvV3 are flat because the CONVERTER drops the
  instruction tree; their `DBIX_LXFML/<stem>.lxfml` originals all carry sub-builds, covering a mean 84.1 % of the
  parts (median group 6 parts): 76417 Gringotts 3,030 / Rock_Part 1,557 / Dragon 267 (98.4 %), 42639 Mansion 2,187 /
  Car 146, 43267 one sub-build per doll, 76435 one per bag (Great hall, Basement, Entrance, Toilet). Many LDD
  sub-build names are generated (`Subbuild #IW`). `TODO(sim-piece-groups-dbix)`: write the sub-builds as MPD
  sections in the conversion (clego `reconvert_dbix.py`), or index the LXFML beside the LDraw pick.
- **Corpus sample (300 of 10,214 indexed sets: every 34th in set-number order, first pick, source groups only):**
  52 (17 %) carry source groups, every one an MPD - OMR 31 of 32, LDR 14 of 20, Studio `.io` 7 of 8; none from
  Mecabricks (0 of 68), ReconV3 (0 of 61), DbixConvV3 (0 of 56), Eurobricks / LDD `.lxf` (0 of 32) or IOModel2V2
  (0 of 11). Median group 18 parts. The flat majority gets only guessed groups, and on a well-built model the
  connectivity pass gives one main body plus figures and loose pieces (10303: main body 3,441 of 3,808).
Tests: `test/sim-piece-groups.test.ts` (an MPD with a wrapper, two tower instances with a nested window, a car holding
an embedded part, a shortcut, a Studio assembly and a track piece; a flat model's guessed pieces and a figure; LXFML
sub-builds and groups through the real LXF parser, refID and uuid references; 10261's first-pick MPD; 76417's DBIX
LXFML).
Not yet: lift / carry / snap (D18, D19), the LXFML `<MultiBuild>` (a repeated sub-build names its bricks once,
`TODO(sim-piece-groups-multibuild)`), splitting a flat model's main body (it is one connected piece by design; only
the source can say where its sub-assemblies are).

Next: increment 11 (below).

### Increment 11 - lift / carry / snap on 10261 (SIM-06)

**DONE 2026-12-19 (the judge, the intents and the creation file; not the world).**

**The lift cost (D18's open number), measured** (`bun scripts/_piece_group_lift_cost.ts`, 10261's first-pick MPD,
every placement as the shell input, balanced shell quality, track grain pinned at 2 LDU; `output/piece-group-lift-
2026-12-19b/lift-cost.json`, run on this PC with other load, so read the seconds as +-15 %):

| | shell compile | lattice split | colliders | chunks changed (of 16) | cubes | collider cells |
|---|---|---|---|---|---|---|
| whole set | 63.4 s | 1.9 s | 0.48 s | - | 78,108 | 3,933 |
| lift 26559 (1 track piece, spans 2 cells) | 67.0 s | 2.4 s | 0.55 s | 16 re-cubed in place, 0 moved | -956 | -10 |
| lift coasterend2 (1,929 parts, spans 18 cells) | 48.8 s | 1.5 s | 0.47 s | 14 re-cubed, 2 removed | -19,409 | -1,687 |

- No per-chunk path exists: the shell is compiled whole (grain plan, hidden-face cull, merge across parts) and only
  then split (`splitStaticShell`), so a cube is not one part's and a chunk cannot be re-made alone. A whole re-compile
  re-cubes EVERY chunk, even for one part: the budget-driven grain plan re-plans (coarsened moulds 162 -> 159 for the
  track piece, 162 -> 69 for the coaster end). No chunk root moved (roots follow the floor plane and the lattice,
  not the origin).
- A local re-compile is no cheaper: the bricks within one lattice cell (13 blocks) of the group are 2,271 / 1,935 of
  the 4,209 and took 57.9 s / 47.5 s - 10261's lattice cells are large against the model, and the compile cost is
  per part. So a per-chunk D18 needs (a) the first compile's grain plan PINNED for the re-compile (else neighbours
  change grain) and (b) a per-part cube provenance through the cull and merge, so a chunk is re-made from its own
  parts. Done in increment 12 (below). Re-laying colliders over the rest is already cheap (0.5 s).
- The simulator side is cheap: a build site over 10261 (24,577 connectors, 15,091 already taken) builds in 0.2 s; a
  lift 0.1-0.2 s; a snap judgement 3-100 ms warm, up to 0.4 s the first time a mould's volume is compiled.

**The snap judge (D19)**, `web/src/sim/adapters/craftmatic/piece-snap.ts` (L3), pure and typed:
- A pose is `{ turns: 0-3, cell: [i, j, k] }`: the group turns a quarter `turns` times about the vertical through
  its PIVOT (its first vertical connector) and the pivot goes to `anchor + cell * (20, 8, 20)` LDU, the anchor being a
  stud of the build (`poseNear` rounds a drop point to the nearest cell).
- ACCEPT where at least one group connector meets a FREE build connector (`snapsMeet`: within 8 LDU, |cos| > 0.95,
  compatible kinds; free = not already met by another build part) and no part's VOLUME overlaps; refusals are
  `overlap` (naming both parts), `no-connector-met`, `no-connectors` (the group carries none: cannot be judged) and
  `cannot-judge` (nothing met and a part at the contact has no connector).
- The connector rule is ONE module with the viewer's audit (`viewer/ldraw/connector-match.ts`, factored out of
  `connectivity-audit.ts`). A part's connectors: the LDCad table (413 parts), its mesh's studs, the studs its
  stud-GROUP primitives place (`stug-2x1` is "Stud Group 2 x 1", which the geometry provider had skipped as an
  "anti-stud" - 26559's only studs are two stud groups; recorded apart as `groupStuds` here, folded into
  `LdrawPartMesh.studs` by FID-07, so the packs draw them too), and an anti-stud DERIVED under
  every vertical stud at the part's bottom face (the table has none for a plain brick). On 10261: 5,960 table, 9,127
  stud, 9,490 derived connectors; 798 of 4,209 parts carry none.
- Overlap is by volume, not by box: each mould compiled once to prototype cuboids at 2 LDU (`compilePartPrototype`),
  turned cuboids as parallelepipeds (`parallelepipedPenetration`, SAT, new in `oriented-box.ts`), slack 4 LDU. Both
  were forced by 10261: by whole-part boxes the S-ramp 26559 could not be put back home (its box swallows the clip
  plates under its slope); by the boxes round turned cuboids it hit the lift chain's links; at 4 LDU grain 22 pairs
  of the coaster end read deeper than 4 LDU at home, at 2 LDU one (the 61254 tyre 6.4 LDU into its 26021 car base).
  A group lifted from the site's source and put back exactly HOME is not re-judged against the source's own parts
  (the set's builder placed them so); its joints are still required.
- 10261: the 26559 track piece (1 joint) and coasterend2 (8 joints) snap back home; a plate higher and in the middle
  of the set they are refused (`overlap`).

**Carry**: a `BuildSite` is plain data - the standing parts, the index, the carried group, the placed groups and a
journal - with `liftGroup` / `snapCarried` / `cancelCarry` as pure steps (a refused snap keeps the group in hand).
Not on the game protocol yet: `TODO(sim-piece-groups-carry)` (lift = a hold on a group's part, pose from the look ray,
snap = a tap, applied in the server's input phase, the parts a placed set's state slot (D10) once P4 places sets).

**A creation is a new source (D20)**: `creationMpd` writes the placed groups as an MPD (a main file placing one
section per group); the parser reads the same parts back (positions to 1e-4 LDU, direct colours kept) and the
piece-group index finds the sections as groups.

Tests: `test/sim-piece-snap.test.ts` (connectors incl. stud groups, the lattice, accept / overlap / mid-air /
no-connectors / occupied studs, the home rule, the carry journal, the MPD round trip, 10261), `test/oriented-box.test.ts`
(SAT), `test/connectivity-audit.test.ts` unchanged and passing.

Not done: any re-draw after a lift (the per-chunk re-compile is increment 12); lifting again after a snap (part
indices are the source's, `TODO(sim-piece-groups-lift-after-snap)`); anti-studs read from the part (tubes, `stug3-`/
`stug4-` underside groups) instead of derived; oriented volumes are exact but a part with no
geometry is still its box; the play client's build loop (P4).

### Increment 12 - the per-chunk lift (SIM-06, D18)

**DONE 2026-12-21.** `openShellForLifts` / `liftFromShell` (`web/src/engine/shell-lift.ts`, engine: the shell compiler
is the app's) keep a placed shell's compile state as plain data and re-make only the lattice chunks a lift changes.
Where the time went (`bun --cpu-prof-md` on 10261, ~60 s a compile): ~30 s compiling part prototypes (per mould,
thrown away after each compile), ~20 s the whole-shell coplanar separation, ~7 s the grain planner. So a lift:
1. **Pins the first compile's grain plan** (`grainPlan`, reported by `onGrainPlan`): no other part changes grain
   (one track piece lifted re-cubed 7 of 16 chunks planned afresh, 1 pinned) and the draft and planner are skipped.
2. **Keeps its prototype cache** (`prototypeCache`): no mould is compiled again. Pure cache; output unchanged.
3. **Pins its frame** (`originLdu`, new `originLiftBlocks`): lifting the coaster end moved the automatic origin 260 LDU
   and every remaining chunk's cubes with it.
4. **Skips the whole-shell coplanar pass** (`separateCoplanar: false`), splits, and compares each chunk by what it
   DRAWS (`shellChunkDrawnSignature`: root offset, colour and drawn corners of every cube, sorted) with the
   unseparated compile of the shell before the lift. The geometry JSON is no such measure: meshes of 1,024 cubes per
   colour and `r<brickIndex>` bone names shift for any removed brick (JSON differed in 16 of 16 chunks, the drawing in
   1). A chunk that draws differently is re-made and separated ALONE against the shipped faces of the chunks near it
   (`separateCoplanarAgainst`, as the pack's cross-entity pass separates a door); every other chunk stays as shipped.
   A boundary pair is resolved by pushing the re-made chunk's face where the whole-entity rule would push the
   smaller face: the plane is separated either way, by the same push.
Measured (`bun scripts/_piece_group_lift_cost.ts`, `output/piece-group-lift-2026-12-21d/`, other load on the PC):

| lift | fresh whole re-compile | pinned whole re-compile | per chunk (compile / split + diff / separate) | chunks | against the pinned whole re-compile |
|---|---|---|---|---|---|
| 26559 track piece (1 part) | 58.6 s | 23.3 s | 8.7 s (1.5 / 2.7 / 4.5) | 3 re-made | identical |
| coasterend2 (1,929 parts) | 49.2 s | 10.9 s | 8.7 s (0.9 / 1.1 / 6.8) | 10 re-made, 6 emptied | 35 of ~25,700 cubes in 5 chunks pushed the other way at a boundary (<= 0.16 units), 0 pairs left |

Opening a shell for lifts costs its compile plus one unseparated pinned compile (34 s warm on 10261).
Tests: `test/shell-lift.test.ts` (a 120-brick row in several chunks with a sunk tile: one chunk re-made and separated,
the others byte-identical, every chunk drawing what the pinned whole re-compile draws; an emptied chunk dropped and a
second lift from the returned state), `test/ldraw-entity-compiler.test.ts` (a plan fed back gives the same geometry
and compiles no prototype; a pinned plan keeps a lifted model's grains; a pinned frame).
Not yet: the world's lift intent and the re-draw on clients (`TODO(sim-piece-groups-carry)`); the separation step is
now the largest share (4.5-6.8 s: the neighbours' faces are re-read per re-made chunk) and the split re-reads every
chunk (`TODO(sim-lift-speed)`); a lift after a snap (`TODO(sim-piece-groups-lift-after-snap)`).

## 8. Open questions for the user

**Answered 2026-12-14 (the user):**
1. **Block by block: YES.** The world must support building block by block (SIM-05), and later DISASSEMBLING a
   LEGO set to build something larger - a bigger Hogwarts, a longer coaster track - starting with GROUPS of pieces
   (sub-assemblies) rather than single bricks (SIM-06). So D4 changes: P4 carries block placing and breaking, and a
   piece-group inventory follows it (the sources' sub-models - MPD sections, LXFML groups - and the coaster's track
   pieces are the natural first groups). Design: section 3.10 (D17-D20).
2. **Bun server: fine for now** (D16 stands).
3. **Third-party packs on a shared server: maybe, with the security concern.** D7 (script isolation) stays P6 and
   gates it: no other author's pack runs on a shared server until scripts are isolated (a separate realm or process
   per pack with a capability-limited API) and reviewed.

The original questions:

1. Is the standalone world's content ONLY packs the converter produces (plus
   a generated landscape), or should players also build block by block? It
   decides how much of a block-placing game P4 needs (D4 assumes the former,
   with the wand as the building tool).
2. Is a Bun process on a host we run acceptable for the first multiplayer
   server (D16), with Cloudflare kept for static hosting, gateway and
   storage?
3. Should third-party packs ever run on a shared server? It decides whether
   D7 (script isolation) is P6 or never.
