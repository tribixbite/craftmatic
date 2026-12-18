/**
 * The simulator's layer manifest (docs/sim-next-gen.md §3.1, increment 2): which layer each folder (or, for a
 * folder split by file, each file) of `web/src/sim` belongs to. A file may import only from its own layer or
 * below; `test/sim-layers.test.ts` enforces it, so the rule stops depending on review.
 *
 *   L0 kernel  - plain data and math (no Bedrock strings, no DOM)
 *   L1 engine  - world, entities, physics, input as controls
 *   L2 bedrock - pack loader, the `@minecraft/server` mock, quirks, the phone client model
 *   L3 judge   - scenarios, invariants, the craftmatic adapter
 */
export type Layer = 0 | 1 | 2 | 3;

/** Layer by top folder under web/src/sim. */
export const LAYERS: Readonly<Record<string, Layer>> = {
  world: 1, entity: 1, physics: 1, input: 1,
  pack: 2, 'script-host': 2, quirks: 2, client: 2, render: 2,
  // The game protocol, its loopback, and the server / client runtimes (sim next gen P2): they move whole Simulations.
  net: 2, runtime: 2,
  scenario: 3, adapters: 3,
};

/** Layer by file (path under web/src/sim) for folders split by file; wins over `LAYERS`. */
export const FILE_LAYERS: Readonly<Record<string, Layer>> = {
  'core/vec.ts': 0, 'core/timeline.ts': 0,
  // The text form of saves, journals and messages (JSON keeping every number exact).
  'core/wire.ts': 0,
  // The engine, and the digest that reads it (the doc's `kernel/digest.ts` would import L1 types: it stays here).
  'core/engine.ts': 1, 'core/digest.ts': 1,
  // The assembler: engine + physics + the Bedrock mock.
  'core/simulation.ts': 2,
  // Whole-world save / restore: it builds a Simulation and reads the host's state.
  'core/save.ts': 2,
  // The tick journal: entity states through save.ts, recorded over a Simulation.
  'core/journal.ts': 2,
  // The phone's screen and its scripted touches are the device model, not controls.
  'input/screen.ts': 2, 'input/device-script.ts': 2, 'input/scheme.ts': 2,
};

/**
 * Today's imports that break the rule, each with the TODO that removes it. The gate fails on a violation missing
 * here AND on an entry here that no longer occurs, so the list can only shrink.
 */
export const KNOWN_VIOLATIONS: ReadonlyArray<{ from: string; to: string; todo: string }> = [
  { from: 'client/invariants.ts', to: 'scenario/invariants.ts', todo: 'TODO(sim-layer-invariant-types): move the Invariant / InvariantContext types to an L2 (or L1) module both read' },
  { from: 'core/engine.ts', to: 'pack/pack.ts', todo: 'TODO(sim-layer-loader): P3 - the engine stops loading packs; the Bedrock adapter installs them (doc §3.6)' },
  { from: 'entity/definitions.ts', to: 'pack/json.ts', todo: 'TODO(sim-layer-json): the comment-tolerant JSON reader is plain data: move it to L0' },
  { from: 'entity/entity.ts', to: 'quirks/registry.ts', todo: 'TODO(sim-layer-rules): P3 - read the value from a RulesProfile built from the registry, not the registry (doc §3.1)' },
  { from: 'input/drag.ts', to: 'quirks/registry.ts', todo: 'TODO(sim-layer-rules): P3 - a RulesProfile value' },
  { from: 'input/drag.ts', to: 'input/scheme.ts', todo: 'TODO(sim-layer-input): split the drag routing (scheme, a device rule) from the drag as a control' },
  { from: 'input/steps.ts', to: 'scenario/types.ts', todo: 'TODO(sim-layer-input): input/steps.ts is a judge step handler: move it to scenario/ (L3)' },
  { from: 'input/steps.ts', to: 'input/screen.ts', todo: 'TODO(sim-layer-input): with steps.ts in scenario/, this edge goes' },
  { from: 'input/touch.ts', to: 'quirks/registry.ts', todo: 'TODO(sim-layer-rules): P3 - a RulesProfile value' },
  { from: 'pack/pack.ts', to: 'outside:web/src/engine/zip-utils.ts', todo: 'TODO(sim-layer-zip): a simulator-owned unzip (or zip-utils moved under a shared kernel) so the sim package has no app import' },
  { from: 'physics/body-systems.ts', to: 'quirks/registry.ts', todo: 'TODO(sim-layer-rules): P3 - a RulesProfile value' },
  { from: 'physics/player-systems.ts', to: 'quirks/registry.ts', todo: 'TODO(sim-layer-rules): P3 - a RulesProfile value' },
  { from: 'quirks/autojump-course.ts', to: 'outside:web/src/engine/collider-form.ts', todo: 'TODO(sim-layer-course): the autojump course builds craftmatic collider forms: move it to adapters/craftmatic (L3)' },
  { from: 'quirks/registry.ts', to: 'outside:web/src/engine/bedrock-lod-hull.ts', todo: 'TODO(sim-layer-ceiling): the actor draw ceiling is a measured device value: the registry should own it and bedrock-lod-hull.ts import it, not the reverse' },
  { from: 'world/voxel-world.ts', to: 'quirks/registry.ts', todo: 'TODO(sim-layer-rules): P3 - a RulesProfile value' },
];
