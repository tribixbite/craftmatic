/**
 * THE shared Minecraft-export pipeline — one implementation for every tab.
 *
 * Two sources feed it:
 *   • `bricks` — a parsed LDraw model (LEGO tab): voxelize → close 1-cell gaps
 *     → [optional light fill] → NBT → gzip.
 *   • `grid`   — a BlockGrid that already exists (Upload tab, generator, tiles):
 *     [optional light fill] → NBT → gzip. No voxelization, no gap fill; the
 *     grid IS the model and re-voxelizing it would be lossy.
 *
 * It runs in `schem-worker.ts` (off the main thread — see S3: 85 s of blocked
 * main thread and a 1.33 GB allocation peak) and, unchanged, inline when a
 * Worker can't be constructed. Both callers go through `ui/schem-export.ts`;
 * nothing else may re-implement voxelize/encode.
 *
 * BYTE-IDENTITY: with the shipped defaults (auto resolution, default profile,
 * light fill OFF) the bricks path is exactly the pre-S4 sequence — same
 * functions, same order, same `undefined` colorFn for LDraw-space models. The
 * 21063 reference sha256 gate depends on it.
 */

import type { PlacementDetail } from '../brickgen/levels/levels.js';
import { padGridTop, padGridXZ } from './grid-margin.js';
import { withoutBuildTools } from './build-tools.js';
import { labelHeuristicsAllowed, type PackProfile } from './pack-profile.js';
import type { ParsedBrick } from './ldraw-parser.js';
import type { LdrawPartMesh } from './ldraw-part-geometry.js';
import { voxelizeLDrawGeometry, seedDatTexts } from './ldraw-geometry.js';
import { voxelizeLDraw, fillSingleVoxelGaps, type VoxelizeOptions, type VoxelizeResult } from './ldraw-voxelizer.js';
import { encodeSchemBytes, encodeLitematicBytes } from './schem-encode.js';
import { addInteriorLights, type LightFillResult } from './light-fill.js';
import { applyBlockShapes, type ShapeHints, type ShapeStats } from './block-shapes.js';
import { applyDetailMaterials, type DetailMaterialsStats } from './schem-detail.js';
import { applyPartElements, type ElementStats } from './part-elements.js';
import { getBlockProfile, type BrickColorSpace } from './block-profiles.js';
import { BlockGrid } from '@craft/schem/types.js';
import type { BlockEntity } from '@craft/types/index.js';
import type { PackProvenance, PipelineStamp, SourceProvenance } from './pipeline-version.js';
import type { AccessScaleRecommendation } from './bedrock-scene-actors.js';
import type { BorderMarginEvidence } from './bedrock-interactives.js';
import { LDU_PER_BLOCK } from './lego-scale.js';
import type { SeatCensus, SeatCensusContext } from './seat-census.js';
import type { AddonScaleChoice, AddonScalePlan } from './addon-scale.js';
import type { PlayableAddonOptions } from './playable-addon.js';
import { ByomHintsError, byomComponentsFromHints, remapSceneRule, resolveByomHints, sceneRuleAllows, type ByomHints, type ResolvedByomHints } from './byom/hints.js';

/**
 * `mcpack` is the Bedrock Edition target: a behavior pack of `.mcstructure`
 * files (engine/mcpack.ts). It shares the whole grid-building path with the Java
 * formats and differs only in the encoder, which is the point — the alternative
 * was converting our `.schem` with an external tool, and that hop is where a
 * Java→Bedrock translation loses blocks and block states.
 */
export type SchemWorkerFormat = 'schem' | 'litematic' | 'guide' | 'mcpack' | 'live' | 'mcaddon' | 'display';

/** A parsed LDraw model that still needs voxelizing. */
export interface BrickSource {
  kind: 'bricks';
  bricks: ParsedBrick[];
  /** Which colour table to resolve brick colour ids through (CLAUDE.md "Color systems"). */
  colorSpace: BrickColorSpace;
  options: VoxelizeOptions;
}

/** An already-voxelized grid, transferred as raw parts (see BlockGrid.fromRaw). */
export interface GridSource {
  kind: 'grid';
  width: number;
  height: number;
  length: number;
  data: Uint16Array;
  palette: string[];
  blockEntities?: BlockEntity[];
}

export type SchemSource = BrickSource | GridSource;

export interface SchemWorkerInput {
  source: SchemSource;
  /**
   * Internal: `false` exports without the access margin (`accessMarginFor`).
   * The pipeline sets it itself when a widened grid laid no stair in the
   * margin, so the model keeps its own footprint; callers leave it unset.
   */
  accessMargin?: false;
  /**
   * Internal, tests only: `false` skips the collider tread planner (no `craftmatic-treads.json`, no tread runs in
   * the placement script). A shipped pack always plans its treads; a test that judges another stage (the vehicle
   * goldens) sets it so a building it happens to carry does not cost minutes of planning (VEH-24: 7140's fuel cart
   * became a building and its tread plan at the goldens' 1-stud cells took ~110 s per export).
   */
  colliderTreads?: false;
  format: SchemWorkerFormat;
  /** Block-mapping profile id (block-profiles.ts). */
  profile: string;
  /** Light up enclosed interiors after voxelization. */
  lightFill: boolean;
  lightCoverage?: 'sealed' | 'covered';
  lightStyle?: 'profile' | 'lantern' | 'sea_lantern';
  lightSpacing?: number;
  vehicleFacing?: 'auto' | '+x' | '-x' | '+z' | '-z';
  /**
   * Refine solid cells into partial Minecraft blocks (slabs, stairs) where the
   * geometry is genuinely partial — engine/block-shapes.ts. Bricks only: a grid
   * source is already blocks and carries no occupancy to refine from.
   * `false` reproduces the pre-2026-09-08 all-cubes output byte for byte.
   */
  shapes: boolean;
  /** Smooth slopes into tonally-matched stairs/slabs (HotSchem detail engine). */
  detailMaterials?: boolean;
  /** Absolute origin for /ldraw-parts fetches inside the worker (bricks only). */
  ldrawBase?: string;
  /**
   * Part name → `.dat` text already resolved on the main thread (`null` = a
   * known-definitive miss). Seeds the geometry resolver so exporting a model
   * that is already loaded and rendered fetches NOTHING. Bricks only; anything
   * absent from the map is fetched as before (with progress).
   */
  datTexts?: ReadonlyMap<string, string | null>;
  /**
   * Filename stem for the Bedrock pack (`format: 'mcpack'`). It becomes the
   * pack's display name, its structure identifiers and its deterministic
   * manifest UUIDs, so the same set always re-imports as an UPDATE rather than a
   * second pack with the same name.
   */
  packStem?: string;
  /** Human label for the pack (`Colosseum (10276)`); defaults to `packStem`. */
  packLabel?: string;
  /**
   * B03 (BIZ-31): the creator's own statements about a BYOM model, already parsed (`parseByomHints`). They
   * replace every title-derived choice - vehicles, doors, seats, figures - and so require explicit mode
   * (`packProfile.flags.explicitOnly`); a selector that resolves to nothing refuses the export (`ByomHintsError`).
   */
  byomHints?: ByomHints;
  /** Explicit whole-model vehicle override; auto preserves scenery. */
  vehicleMode?: 'auto' | 'car' | 'plane' | 'boat' | 'static';
  /** Number of passenger seats (1 for single driver, 2+ for co-pilot/passengers). */
  seatCount?: number;
  /** Cuboid budget for brick-compiled vehicle entities (ldraw-part-prototype.ts). */
  entityQuality?: 'balanced' | 'high' | 'ultra';
  /** Keep coaster/train track at this grain or finer over the shell budget (`trackGrainLdu`, FID-02). */
  trackGrainLdu?: number;
  /** Ground-vehicle chase camera style for the .mcaddon (default orbit). */
  cameraStyle?: 'orbit' | 'boom';
  /**
   * `.mcaddon`: distance level of detail for the shell/vehicle entities
   * (`engine/bedrock-lod-hull.ts`). `hull` (the default since the 2026-09-19 device
   * round verified the switch) adds a resident per-colour surface hull (+3-10 %
   * cuboids per entity) drawn past `lodDistance`; `none` ships the pre-LOD bytes.
   */
  lod?: 'none' | 'hull';
  /** `.mcaddon`: camera distance at which an LOD entity switches to its hull (default 32 blocks; measured switch 26-28 on the Pixel). */
  lodDistance?: number;
  /** `.mcaddon`: leave out the figures / second vehicle found beside the main vehicle. */
  mainVehicleOnly?: boolean;
  /**
   * `.mcaddon`: how the building (everything that is not a vehicle) is shown.
   * `bricks` (the default) compiles its parts as a static entity at the
   * vehicle pipeline's fidelity over invisible colliders; `blocks` ships the
   * coloured block structure as before.
   */
  buildingFidelity?: 'bricks' | 'blocks';
  /**
   * `.mcaddon`: the model scale as a multiplier of the minifig scale
   * (engine/addon-scale.ts). It MUST equal `LDU_PER_BLOCK / options.cellLDU`
   * of the brick source, so the entities land on the block grid; the caller
   * (ui/schem-export.ts, scripts/_playable_ref.ts) derives both from one plan.
   */
  modelScale?: number;
  /**
   * `.mcaddon`: the add-on scale choice `modelScale` was planned from (engine/addon-scale.ts), when the block cell
   * follows it. `auto` lets the pipeline plan it again from the model's GEOMETRY (`modelVehicleFromGeometry`): a
   * whole-model car its title does not name is a display vehicle too, sized like its titled build (audit A-01).
   * The caller's plan has no part meshes; the pipeline does. Absent: `modelScale` is used as given.
   */
  addonScaleChoice?: AddonScaleChoice;
  /**
   * `.mcaddon`: experimental override for a figure NPC's
   * `minecraft:collision_box.height` (device-919 roaming investigation,
   * `TASKS-BEDROCK-ADDON.md`). Default: computed per figure, clamped to
   * 1.0-1.8; see `figureBehavior` in `playable-addon.ts`.
   */
  figureCollisionHeight?: number;
  /**
   * `.mcpack` / `.mcaddon`: the export pipeline's identity (pipeline-version.ts),
   * shown in the pack NAME and written to `craftmatic-provenance.json`. The
   * main thread passes the build-injected stamp so the Worker bundle need not
   * carry the define; a CLI passes the stamp it computed from its tree. Absent,
   * the pack builders fall back to `currentPipelineStamp()`.
   */
  pipelineStamp?: PipelineStamp;
  /**
   * `.mcaddon`: X-02's `PackProfile` (frozen ids, release texts, `explicitOnly` ...), forwarded to `buildPlayableAddon`.
   * It holds functions (`deflate`), so it cannot cross a Worker boundary: set it only on an in-thread build (CLI, tests).
   */
  packProfile?: PackProfile;
  /** `.mcpack` / `.mcaddon`: the model file the bytes came from, with its sha256/12. */
  sourceProvenance?: SourceProvenance | null;
  /** `.mcaddon`: a landmark's detail level and suggested size for the Brick Wand (`brickgen/levels`, LSCALE). */
  detail?: PlacementDetail;
}

/** What a Bedrock `.mcpack` export produced, for the status line. */
export interface McpackSummary {
  warnings?: string[];
  components?: string[];
  /** Short `/function` command that gives the model's BrickWand. */
  functionCommand: string;
  /** One `.mcstructure` per entry. */
  tileCount: number;
  /** Java block ids with no Bedrock equivalent (written as air). */
  unmapped: string[];
  /** The pack's provenance record (`craftmatic-provenance.json`), for the status line. */
  provenance?: PackProvenance;
  /**
   * `.mcaddon`: the measured size at which a player can actually walk through
   * the model (engine/bedrock-scene-actors.ts, `recommendAccessScale`), run
   * over the scene's own part meshes. A RECOMMENDATION carried as data - the
   * export was NOT resized by it - for the settings panel, the status line and
   * the pack's own `craftmatic-diagnostics.json`.
   */
  access?: AccessScaleRecommendation;
  /**
   * `.mcaddon`: every place in the source a figure is meant to sit and what
   * the pack gives the player there (engine/seat-census.ts).
   */
  seatCensus?: SeatCensus;
  /**
   * `.mcaddon`: the set's canon mounts (engine/set-canon.ts): each found and
   * built as a flyer, or missing and why. Only for a set with a canon.
   */
  mounts?: import('./playable-addon.js').MountReport;
  /** `.mcaddon`: the scale the pipeline planned from the geometry (`addonScaleChoice: 'auto'`); absent when it was given. */
  scale?: AddonScalePlan;
}

export type SchemWorkerOutput =
  | { type: 'progress'; phase: string; pct?: number }
  | {
      type: 'result';
      /** schem/litematic: the finished gzipped file bytes. */
      bytes?: Uint8Array;
      /** guide: raw grid so the main thread can render the HTML. */
      grid?: { width: number; height: number; length: number; data: Uint16Array; palette: string[] };
      width: number;
      height: number;
      length: number;
      nonAir: number;
      /** Non-zero only when the light-fill option was on. */
      lights: number;
      /** Present only when the block-shape pass ran. */
      shapes?: ShapeStats;
      /** Present only when the semantic-element pass ran (part-elements.ts). */
      elements?: ElementStats;
      /** Present only for `format: 'mcpack'`. */
      mcpack?: McpackSummary;
    }
  | { type: 'error'; message: string };

export type ProgressFn = (phase: string, pct?: number) => void;

export interface SchemPipelineResult {
  grid: BlockGrid;
  gridOrigin?: VoxelizeResult['gridOrigin'];
  bytes?: Uint8Array;
  nonAir: number;
  lights: number;
  lightFill?: LightFillResult;
  /** Non-null only when the block-shape pass ran (bricks source, shapes on). */
  shapes?: ShapeStats;
  /** Non-null only when slope detail materials pass ran. */
  detailMaterials?: DetailMaterialsStats;
  /** Non-null only when a mapped part was small enough for a Minecraft element. */
  elements?: ElementStats;
  /** Non-null only for `format: 'mcpack'`. */
  mcpack?: McpackSummary;
}

/** What every pack format stamps into itself: the pipeline's commit and the source it was built from. */
function packProvenanceFields(input: SchemWorkerInput): { pipelineStamp?: PipelineStamp; source?: SourceProvenance | null } {
  return {
    ...(input.pipelineStamp ? { pipelineStamp: input.pipelineStamp } : {}),
    ...(input.sourceProvenance !== undefined ? { source: input.sourceProvenance } : {}),
  };
}

/**
 * The add-on settings the caller chose, forwarded as given. A build whose movable
 * components were all rail (`railOnly`) ships its vehicle static.
 */
function addonSettingsFromInput(input: SchemWorkerInput, railOnly: boolean): Pick<PlayableAddonOptions,
  'stem' | 'vehicleMode' | 'vehicleFacing' | 'seatCount' | 'entityQuality' | 'trackGrainLdu' | 'cameraStyle' | 'lod'
  | 'lodDistance' | 'mainVehicleOnly' | 'modelScale' | 'figureCollisionHeight' | 'packProfile' | 'colliderTreads'> {
  return {
    stem: input.packStem ?? 'model',
    // Hints name the vehicles; a whole-model mode or a global nose beside them would second-guess them.
    vehicleMode: railOnly || input.byomHints ? 'static' : input.vehicleMode,
    vehicleFacing: input.byomHints ? 'auto' : input.vehicleFacing,
    seatCount: input.seatCount,
    entityQuality: input.entityQuality,
    ...(input.trackGrainLdu ? { trackGrainLdu: input.trackGrainLdu } : {}),
    cameraStyle: input.cameraStyle,
    lod: input.lod ?? 'hull',
    lodDistance: input.lodDistance,
    mainVehicleOnly: input.mainVehicleOnly,
    modelScale: input.modelScale,
    figureCollisionHeight: input.figureCollisionHeight,
    ...(input.packProfile ? { packProfile: input.packProfile } : {}),
    ...(input.colliderTreads === false ? { colliderTreads: false as const } : {}),
  };
}

/**
 * Build the grid and (unless `format === 'guide'`) encode it.
 * Pure with respect to the DOM — safe in a Worker and in Node tests.
 */
export async function runSchemPipeline(
  input: SchemWorkerInput,
  onProgress: ProgressFn = () => {},
): Promise<SchemPipelineResult> {
  // A brick separator is a tool from the box, not model content
  // (build-tools.ts): left out of every format before anything reads the bricks.
  let buildToolsRemoved = 0;
  // B03: the creator's hints are resolved over the model's placements as the creator saw them (their
  // indices count every placement), BEFORE build tools are dropped; `finalOf` maps them on below.
  let byom: ResolvedByomHints | undefined;
  if (input.byomHints) {
    if (labelHeuristicsAllowed(input)) throw new ByomHintsError(['Creator hints are only applied in explicit mode (packProfile.flags.explicitOnly = true): in dev mode a title or set number could still decide beside them.']);
    if (input.source.kind !== 'bricks') throw new ByomHintsError(['Creator hints select parts of a brick model; this input is a block grid.']);
    const r = resolveByomHints(input.byomHints, input.source.bricks);
    if (!r.ok) throw new ByomHintsError(r.errors);
    byom = r.resolved;
  }
  if (input.source.kind === 'bricks') {
    const kept = withoutBuildTools(input.source.bricks);
    if (kept.removed) { buildToolsRemoved = kept.removed; input = { ...input, source: { ...input.source, bricks: kept.bricks } }; }
  }
  // A pack leaves out the source's loose pieces well clear of the model (stray-fragments.ts, VIEW-02 A-08): they
  // would lie on the grass and widen the grid. Not with creator hints, whose part selections index the source as
  // given. The loaded geometry is seeded first, so the census reads the same parts the voxelizer will.
  let strayLine: string | undefined;
  /** The figures raised from below the model's base onto it (`raiseFiguresToModelUnderside`), for the warnings. */
  let lineUpLine: string | undefined;
  /**
   * FIG-13: the placements of the box-art LINE-UP (figures standing on no part beside the model,
   * `isLineUpFigure`). Left out of the voxel grid, so the grid is the model's and not widened to hold a row of
   * figures on the table; their figures spawn on the model's reachable floors (playable-addon.ts `planLineUpSpawns`).
   */
  let lineUpBricks: ReadonlySet<ParsedBrick> = new Set();
  /**
   * FIG-09: the brick-built creatures the set canon names (set-canon.ts `creatures`, creature-rig.ts). Their source
   * corrections are applied here, before the stray pass, which keeps their parts as it keeps a figure's, and
   * `discoverSceneActors` makes each one a walking figure. Only with the label heuristics allowed (dev mode): a
   * release profile's explicit mode takes no set number's word for anything.
   */
  let creatureCanon: readonly import('./set-canon.js').CanonCreature[] = [];
  const creatureLines: string[] = [];
  if (input.source.kind === 'bricks' && input.format === 'mcaddon' && !byom && labelHeuristicsAllowed(input)) {
    const { canonFor } = await import('./set-canon.js');
    const canon = canonFor(input.packLabel ?? input.packStem, input.packStem, input.sourceProvenance?.setNum);
    if (canon?.creatures?.length) {
      creatureCanon = canon.creatures;
      const { applyCreatureCorrections } = await import('./creature-rig.js');
      const fixed = applyCreatureCorrections(input.source.bricks, canon.creatures);
      if (fixed.report.applied.length) creatureLines.push(`Creatures (set canon ${canon.setNumber}): ${fixed.report.applied.length} source placement${fixed.report.applied.length === 1 ? '' : 's'} put right: ${fixed.report.applied.join('; ')}.`);
      if (fixed.report.missed.length) creatureLines.push(`Creatures (set canon ${canon.setNumber}): ${fixed.report.missed.length} correction${fixed.report.missed.length === 1 ? '' : 's'} matched nothing in this source and ${fixed.report.missed.length === 1 ? 'was' : 'were'} skipped: ${fixed.report.missed.join('; ')}.`);
      if (fixed.bricks !== input.source.bricks) input = { ...input, source: { ...input.source, bricks: fixed.bricks } };
    }
  }
  if (input.source.kind === 'bricks' && input.format === 'mcaddon' && !byom) {
    if (input.datTexts && input.datTexts.size > 0) seedDatTexts(input.datTexts);
    const { withoutStrayFragments, describeStrayReport } = await import('./stray-fragments.js');
    const { createPartGeometryProvider } = await import('./ldraw-part-geometry.js');
    // A canon creature's parts are a figure's to the stray pass (Rocky stands 22 studs from 11389's ship).
    const { canonCreatureKeeper } = await import('./creature-rig.js');
    const stray = await withoutStrayFragments(input.source.bricks, createPartGeometryProvider(), canonCreatureKeeper(creatureCanon));
    if (stray.report.parts) {
      strayLine = describeStrayReport(stray.report);
      input = { ...input, source: { ...input.source, bricks: stray.bricks } };
    }
    // A figure line-up standing BELOW the model's base would be the grid's floor and lift the shell off the ground
    // (41703, 42652, 11377; sim `model-grounded`, Pixel round 24a): raise it onto the model's underside first (PROC-20).
    const { raiseFiguresToModelUnderside } = await import('./bedrock-scene-actors.js');
    const bricksSource = input.source;
    if (bricksSource.kind === 'bricks') {
      const lineUp = await raiseFiguresToModelUnderside(bricksSource.bricks, createPartGeometryProvider());
      lineUpBricks = lineUp.lineUp.bricks;
      if (lineUp.raised.length) {
        const one = lineUp.raised.length === 1;
        lineUpLine = `Ground: ${lineUp.raised.length} figure${one ? '' : 's'} stood below the model's base (up to ${Math.round(Math.max(...lineUp.raised.map(r => -r.dyLdu)))} LDU) and ${one ? 'was' : 'were'} raised onto it, so the model stands on the ground.`;
        input = { ...input, source: { ...bricksSource, bricks: lineUp.bricks } };
      }
    }
  }
  const profile = getBlockProfile(input.profile);
  let grid: BlockGrid;
  let sourceOrigin: VoxelizeResult['gridOrigin'];
  let shapeStats: ShapeStats | undefined;
  let elementStats: ElementStats | undefined;
  /** The scale planned from the geometry (`addonScaleChoice: 'auto'`), for the summary. */
  let scalePlan: AddonScalePlan | undefined;
  /** Part meshes resolved before voxelizing (the scale plan needed them), reused by the add-on stages. */
  let earlyMeshes: { provider: import('./ldraw-part-geometry.js').PartGeometryProvider; meshes: Map<string, LdrawPartMesh | null> } | undefined;

  if (input.source.kind === 'grid') {
    const s = input.source;
    grid = BlockGrid.fromRaw(s.width, s.height, s.length, s.data, s.palette);
    if (s.blockEntities) grid.blockEntities.push(...s.blockEntities);
  } else {
    let s = input.source;
    const colorFn = profile.colorFn(s.colorSpace);
    const wantShapes = input.shapes === true;
    // Reuse the .dat texts the viewer already downloaded (see seedDatTexts):
    // the model on screen costs zero further network, and `.io` CustomParts —
    // which exist ONLY in the archive and used to hit the AABB box fallback
    // here — now voxelize from their real geometry.
    if (input.datTexts && input.datTexts.size > 0) {
      onProgress('reusing loaded part geometry');
      seedDatTexts(input.datTexts);
    }
    // A-01: the caller planned `auto` from the bricks and the title alone; with the part meshes the model's own
    // vehicle (a whole-model car whatever its title, or a titled vehicle apart from its scenery) sizes it, and the
    // block cell follows. Planned BEFORE voxelizing, so the grid, the entities and the colliders share the scale.
    if (input.format === 'mcaddon' && input.addonScaleChoice === 'auto' && !byom) {
      onProgress('sizing the model from its geometry');
      const replanned = await planScaleFromGeometry(input, s.bricks);
      earlyMeshes = replanned.early;
      scalePlan = replanned.plan;
      const { planResolutionAtCell, spanOfBricks } = await import('./schem-settings.js');
      const cell = planResolutionAtCell(spanOfBricks(s.bricks.filter(b => !lineUpBricks.has(b))), replanned.plan.lduPerBlock).cellLDU;
      if (Math.abs(cell - (s.options.cellLDU ?? NaN)) > 1e-9 || s.options.cellLDU === undefined) {
        s = { ...s, options: { ...s.options, cellLDU: cell } };
        input = { ...input, source: s, modelScale: Math.round(LDU_PER_BLOCK / cell * 1000) / 1000 };
      }
    }
    const options: VoxelizeOptions = wantShapes ? { ...s.options, shapes: true } : s.options;
    // The line-up's figures are entities that spawn on the model (FIG-13): the grid is the model's alone.
    const voxelBricks = lineUpBricks.size ? s.bricks.filter(b => !lineUpBricks.has(b)) : s.bricks;
    let hints: ShapeHints | undefined;
    try {
      const r = await voxelizeLDrawGeometry(voxelBricks, colorFn, options, onProgress);
      // Part geometry unavailable (most parts fell back) → bbox fallback. Judged
      // by the resolver's own fallback count, not by "fewer cells than bricks":
      // at minifig scale (53 LDU cells) a 192-part Senna is ~35 cells and the
      // old test threw the resolved geometry away - with its grid origin, so
      // every component and scene actor then failed to align.
      if (r.grid.countNonAir() > 0 && r.fallbackPartCount < voxelBricks.length * 0.5) {
        grid = r.grid;
        sourceOrigin = r.gridOrigin;
        hints = r.shapeHints;
      } else {
        grid = voxelizeLDraw(voxelBricks, colorFn, options).grid;
      }
    } catch {
      grid = voxelizeLDraw(voxelBricks, colorFn, options).grid;
    }
    onProgress('closing surface holes');
    fillSingleVoxelGaps(grid);
    // AFTER the gap fill, so a cell the fill just added counts as a neighbour:
    // giving up the top half of a cell is only safe when the top half is air.
    if (hints) {
      // Elements first: a window's glass is a pane, not a slab of glass, and
      // the pass zeroes the cells it declines so they still reach the slab
      // rules below.
      if (hints.element) {
        onProgress('placing window panes and fences');
        elementStats = applyPartElements(grid, hints);
      }
      onProgress('shaping partial blocks');
      shapeStats = applyBlockShapes(grid, hints);
    }
  }

  let detailStats: DetailMaterialsStats | undefined;
  if (input.detailMaterials) {
    onProgress('smoothing slopes with detail materials');
    detailStats = applyDetailMaterials(grid, { stairs: true, slabs: false });
  }

  let lightFill: LightFillResult | undefined;
  if (input.lightFill) {
    onProgress('lighting interiors');
    lightFill = addInteriorLights(grid, {
      coverage: input.lightCoverage,
      spacing: input.lightSpacing,
      lightBlock: input.lightStyle === 'sea_lantern' ? 'minecraft:sea_lantern' : profile.lightBlock,
      // A lantern is the partial-block form of a light, so it is only reached
      // when the shape passes are on — with them off the light fill behaves
      // exactly as it did before slice 6.
      ...(input.lightStyle === 'lantern' ? { floorLightBlock: 'minecraft:lantern[hanging=false]' }
        : input.lightStyle === 'sea_lantern' ? { floorLightBlock: 'minecraft:sea_lantern' }
        : input.shapes === true && profile.lightElement ? { floorLightBlock: profile.lightElement } : {}),
    });
  }

  const nonAir = grid.countNonAir();
  const lights = lightFill?.lights ?? 0;
  if (input.format === 'guide') return { grid, gridOrigin: sourceOrigin, nonAir, lights, lightFill, shapes: shapeStats, elements: elementStats, detailMaterials: detailStats };

  if (input.format === 'live') {
    onProgress('preparing live Bedrock delivery');
    const { encodeLiveGrid } = await import('./live-model.js');
    const { bedrockExportNotes } = await import('./bedrock-export-notes.js');
    return { grid, bytes: encodeLiveGrid(grid, input.packLabel ?? input.packStem ?? 'Imported build'), nonAir, lights,
      shapes: shapeStats, elements: elementStats, detailMaterials: detailStats,
      mcpack: { functionCommand: '', tileCount: 0, unmapped: [], warnings: bedrockExportNotes(grid) } };
  }

  if (input.format === 'mcaddon') {
    const { buildPlayableAddon, measureCoasterTrain } = await import('./playable-addon.js');
    const { bedrockExportNotes } = await import('./bedrock-export-notes.js');
    const { discoverPlayableComponents, isSceneryLabel, isWholeVehicleLabel, knownScreenAnchors, withPlayableBounds } = await import('./playable-components.js');
    const { DOOR_MAX_OFF_GRID_DEG, discoverSceneActors, settleLooseAccessories, applySceneDoors, measureSceneAccess, recommendAccessScale, runtimeDoorCandidates, sceneFloorPoint, sceneGridPoint, yawForFacing, actorGroundLdu, groundLiftWarning, groundedSceneFrame, sceneRowsNeeded } = await import('./bedrock-scene-actors.js');
    const { isFigurePart, isTorso, repairFigureTorsos, describeTorsoRepairs } = await import('./ldraw-entity-compiler.js');
    const { ACCESS_DOOR_MAX_OFF_GRID_DEG, accessMarginFor, borderMarginFor } = await import('./bedrock-interactives.js');
    const { createPartGeometryProvider } = await import('./ldraw-part-geometry.js');
    const label = input.byomHints?.title ?? input.packLabel ?? input.packStem ?? 'Imported build';
    const components = [];
    const warnings: string[] = bedrockExportNotes(grid);
    if (buildToolsRemoved) warnings.push(`Left out ${buildToolsRemoved} brick separator${buildToolsRemoved === 1 ? '' : 's'}: a tool from the box, not part of the model.`);
    warnings.push(...creatureLines);
    if (strayLine) warnings.push(strayLine);
    if (lineUpLine) warnings.push(lineUpLine);
    const screens = [];
    const figures: Array<{ bricks: ParsedBrick[]; x: number; y: number; z: number; facingLdu: [number, number]; seatIndex?: number; mountIndex?: number; creature?: import('./creature-rig.js').AssembledCreature; lineUp?: true }> = [];
    /** Flyer mounts the set's canon names and the detector found (set-canon.ts, bedrock-flyer.ts), and the ones it did not. */
    let mounts: { frame: NonNullable<typeof sourceOrigin>; items: import('./playable-addon.js').PlayableMount[] } | undefined;
    const mountsMissing: Array<{ style: string; label: string; reason: string }> = [];
    const seats: Array<{ x: number; y: number; z: number; yaw: number; label: string }> = [];
    const coasterRoutes: import('./bedrock-coaster.js').CoasterRoute[] = [];
    let sceneDoors: import('./bedrock-scene-actors.js').SceneDoor[] = [];
    let interactionNote: string | undefined;
    /** How far the grid was widened past the model for access stairs (`accessMarginFor`); undefined when it was not. */
    let accessMargin: { x0: number; x1: number; z0: number; z1: number } | undefined;
    /**
     * Of `accessMargin`, the part only a door's access stair asked for (wider than the border margin on some
     * side): the part exported again without when no stair used it. The border margin (`borderMarginFor`) stays.
     */
    let doorStairMargin: { x0: number; x1: number; z0: number; z1: number } | undefined;
    /** The access walk's floors at the pack's own 100 % (`measureSceneAccess` `keepReachAt`), for the tread planner (SCALE-06). */
    let accessReachLdu: Float64Array | undefined;
    /** The measured walk-through size (see `measureSceneAccess` below); undefined when no scene was discovered. */
    let access: AccessScaleRecommendation | undefined;
    /** The title's only vehicle is a train on its own railway track (it runs on the coaster engine instead). */
    let railOnly = false;
    let runtimeDoors: import('./bedrock-scene-actors.js').RuntimeDoorCandidate[] = [];
    let shell: { bricks: ParsedBrick[]; frame: NonNullable<typeof sourceOrigin> } | undefined;
    /**
     * The voxel grid's own integer row-0 cell (`gridOrigin.y`), kept when the entity frame is grounded on the model's
     * underside (`groundedSceneFrame`): what reads the voxel grid AS ROWS (aligning the scenery grid) stays on it.
     */
    let voxelRowY: number | undefined;
    let pinball: { plan: import('./bedrock-pinball.js').PinballPlan; frame: NonNullable<typeof sourceOrigin> } | undefined;
    // Slides and lifts (bedrock-rides.ts): paths in grid coordinates, the lift car's own bricks.
    let rides: { frame: NonNullable<typeof sourceOrigin>; items: Array<{ kind: import('./bedrock-rides.js').RideKind; label: string; path: Array<[number, number, number]>; exits?: Array<[number, number, number]>; startStop?: number; carBricks?: ParsedBrick[] }> } | undefined;
    // Drop towers and sky swings (rides/funfair-detect.ts): one path per rider seat in grid coordinates, the ring's own bricks.
    let funfair: { frame: NonNullable<typeof sourceOrigin>; items: Array<{ kind: import('./rides/funfair-detect.js').FunfairKind; label: string; seats: Array<{ path: Array<[number, number, number]>; exit: [number, number, number] }>; carBricks: ParsedBrick[] }> } | undefined;
    /** The moving parts (bedrock-interactives.ts): their own hinged entities on the shell's frame. Brick-accurate buildings only. */
    let interactives: { items: import('./bedrock-interactives.js').SceneInteractive[]; frame: NonNullable<typeof sourceOrigin> } | undefined;
    /** Every interactivity candidate and its verdict (engine/interactivity-stage.ts), for the diagnostics. */
    let interactivityReport: import('./interactivity-stage.js').InteractivityReport | undefined;
    /** A crank-train mechanism (bedrock-mechanism.ts, set canon `SET_MECHANISMS`): one moving entity on the shell's frame; its fixed half stays in the shell. */
    let mechanism: { train: import('./bedrock-mechanism.js').CrankTrain; frame: NonNullable<typeof sourceOrigin> } | undefined;
    const entityDoors = (input.buildingFidelity ?? 'bricks') === 'bricks';
    // Cells the door pass opens; the shell's colliders keep them open (bedrock-building-shell.ts `keepClear`).
    const doorClearedCells = new Set<number>();
    const leafActors: Array<{ bricks: ParsedBrick[]; frame: NonNullable<typeof sourceOrigin>; maxSizeExclusive: number; doorCandidateIndex: number; hideAt100: boolean; door: import('./bedrock-scene-actors.js').SceneDoor }> = [];
    /** What the seat census (seat-census.ts) reads from the stages below: the source, the scene's seats and every other owner of a placement. */
    const census: { source?: { bricks: ParsedBrick[]; meshes: Map<string, LdrawPartMesh | null> }; sceneSeats: Array<SeatCensusContext['sceneSeats'][number]>; owners: Array<SeatCensusContext['owners'][number]> } = { sceneSeats: [], owners: [] };
    if (input.source.kind === 'bricks') {
      // A figure torso a converter left at a raw origin is moved to its
      // limbs BEFORE anything reads the placements, so the vehicle finder,
      // the scene (NPCs, seats), the coaster's rider seats and the shell all
      // see the same figure (`repairFigureTorsos`). 76417's Hagrid sat 70 LDU
      // inside the vault cart's chassis until this ran.
      const partProvider = earlyMeshes?.provider ?? createPartGeometryProvider();
      const sourceMeshes = earlyMeshes?.meshes ?? new Map<string, LdrawPartMesh | null>();
      if (!earlyMeshes) await Promise.all([...new Set(input.source.bricks.map(b => b.part))].map(async part => { sourceMeshes.set(part, await partProvider.getPartMesh(part)); }));
      const repaired = repairFigureTorsos(input.source.bricks, sourceMeshes);
      if (repaired.repairs.length) warnings.push(`${repaired.repairs.length} figure torso${repaired.repairs.length === 1 ? '' : 's'} the source placed away from the figure's own limbs and head ${repaired.repairs.length === 1 ? 'was' : 'were'} moved to them: ${describeTorsoRepairs(repaired.repairs)} (a converted torso with no alignment row sits at its raw origin).`);
      const source = { ...input.source, bricks: repaired.bricks };
      /** The resolved hint placements -> the placements this export now holds (a torso may have been repaired). */
      const finalOf = new Map(input.source.bricks.map((b, i) => [b, repaired.bricks[i]!] as const));
      /** The line-up's placements as this export now holds them (FIG-13). */
      const lineUpFinal = new Set([...lineUpBricks].map(b => finalOf.get(b) ?? b));
      census.source = { bricks: source.bricks, meshes: sourceMeshes };
      // X-17: `labelHeuristicsAllowed(input)` gates every title / set-number site in this function.
      const heuristics = labelHeuristicsAllowed(input);
      // B03: with hints the creator decides what is a vehicle: no title discovery, no scene finder, no rail swap.
      const found = byom
        ? byomComponentsFromHints(byom, finalOf)
        : discoverPlayableComponents(source.bricks, label, input.vehicleMode ?? 'auto', part => sourceMeshes.get(part)?.description ?? '', input);
      warnings.push(...found.warnings);
      // A titled whole vehicle beside its own scenery (42663's camper and its picnic): the scenery stands apart
      // from the vehicle, read from the geometry (`vehicleApartFromScenery`, the split the scale plan made too).
      if (!byom && (input.vehicleMode ?? 'auto') === 'auto' && found.components.length === 1 && found.components[0]!.bricks.length === source.bricks.length) {
        const { vehicleApartFromScenery } = await import('./scene-vehicles.js');
        const whole = found.components[0]!;
        const apart = vehicleApartFromScenery(source.bricks, sourceMeshes, whole.kind);
        if (apart) {
          const { bounds: _b, seatAnchor: _s, longitudinalAxis: _l, ...rest } = whole;
          found.components[0] = withPlayableBounds({ ...rest, bricks: apart.bricks, provenance: `${whole.provenance}; ${apart.reason}` });
          warnings.push(`${label}: ${apart.reason}.`);
        }
      }
      if (byom?.hints.features.length) warnings.push(`${byom.hints.features.length} positional feature hint${byom.hints.features.length === 1 ? '' : 's'} (door/seat/slide/lift "at" a point) belong to mesh and photo models (the legolizer, B13) and were not applied to this brick model; select its parts with "doors"/"seats" instead.`);
      // A scene (a title naming no vehicle): the cars on its street and the
      // boats at its quay are found from the geometry (scene-vehicles.ts) and
      // become rideable where they stand; ride cars and trains stay the rail
      // engine's. Only in auto mode, and never for a title that IS a vehicle.
      if (!byom && (input.vehicleMode ?? 'auto') === 'auto' && !found.components.length && !(heuristics && isWholeVehicleLabel(label))) {
        const { geometryVehicles } = await import('./scene-vehicles.js');
        // The vehicles standing in it, and (no car or boat among them, no scenery title) the vehicle the model
        // itself is, over what they leave (VEH-20; one call shared with the scale plan, `modelVehicleFromGeometry`).
        const geo = geometryVehicles(source.bricks, sourceMeshes, heuristics && isSceneryLabel(label));
        for (const component of geo.inScene) found.components.push(withPlayableBounds({ ...component, label: `${label} ${component.label.toLowerCase()}` }));
        const judged = geo.candidates.filter(c => c.kind || c.wheels || c.oars || c.hull);
        if (judged.length) warnings.push(`Scene vehicles: ${judged.map(c => `${c.kind ?? 'not a vehicle'} (${c.parts} placements at ${c.centre.join(', ')} LDU: ${c.reason})`).join('; ')}.`);
        const alone = geo.whole.length === 1 && !geo.inScene.length;
        for (const component of geo.whole) found.components.push(withPlayableBounds({ ...component, label: alone ? label : `${label} ${component.label.toLowerCase()}` }));
        if (geo.whole.length) warnings.push(`Whole-model vehicle: ${geo.whole.map(c => c.provenance).join('; ')}.`);
      }
      // A train that stands on its own railway track runs ON it (the coaster
      // engine, driven: bedrock-coaster.ts `RAIL_TRAIN_PHYSICS`), not as a free
      // wheeled vehicle that would take the track away with it (10277 is titled
      // "Locomotive"). Only in auto mode: an explicit vehicle mode still wins.
      if (!byom && (input.vehicleMode ?? 'auto') === 'auto' && found.components.length) {
        const before = found.components.length;
        const { extractCoasterTrackRoutes } = await import('./coaster-track.js');
        for (let k = found.components.length - 1; k >= 0; k--) {
          const railway = extractCoasterTrackRoutes(found.components[k]!.bricks).routes.filter(route => route.family === 'train');
          if (!railway.length) continue;
          warnings.push(`Rail: ${found.components[k]!.label} stands on ${railway.length} railway line${railway.length === 1 ? '' : 's'} of its own; it runs on its track as a driven train instead of a free vehicle.`);
          found.components.splice(k, 1);
        }
        // Every vehicle the title found is a train on its own track: the add-on
        // must not make the whole model a free car again from the title.
        if (before && !found.components.length) railOnly = true;
      }
      const movable = new Set<ParsedBrick>();
      for (const component of found.components) for (const brick of component.bricks) movable.add(brick);
      // The building's own life: figures become NPCs, seats sittable, door leaves doors.
      // Vehicle components carry their own figures through the compiler's extras.
      const doorLeaves = new Set<ParsedBrick>();
      if (input.format === 'mcaddon' && !input.mainVehicleOnly) {
        onProgress('finding figures, seats and doors');
        const scene = await discoverSceneActors(source.bricks.filter(b => !movable.has(b)), partProvider, { creatures: creatureCanon });
        // Figures posed off upright stay in the geometry; say so rather than dropping them silently.
        warnings.push(...scene.warnings);
        // A model its source holds up on thin parts under its broad base hangs over the ground in game: the shell is
        // grounded on its lowest part. Named here with the sim's own rule (model-grounding.ts; PROC-20, gate-k's 5582
        // 6243 76417 76435, each a source placement fault found by hand until now). Figures stand on their own.
        if (sourceOrigin) {
          const { hangingPartsWarning } = await import('./model-grounding.js');
          const hanging = hangingPartsWarning(source.bricks.filter(b => !scene.figureBricks.has(b)), sourceMeshes, sourceOrigin);
          if (hanging) warnings.push(hanging);
        }
        // The display scatter: figure accessories outside every NPC that touch nothing (the
        // finished-model page's goblets and wands in front of 76417) are set down on the surface under them.
        const settled = settleLooseAccessories(source.bricks.filter(b => !movable.has(b)), scene.meshes, new Set([...scene.figureBricks, ...scene.doorBricks]),
          (b, description) => isFigurePart(b.part, description));
        if (settled.length) warnings.push(`Display scatter: ${settled.length} loose figure accessor${settled.length === 1 ? 'y' : 'ies'} touching nothing set down on the surface below (${[...new Set(settled.map(s => s.part.replace(/\.dat$/i, '')))].join(', ')}; up to ${Math.max(...settled.map(s => s.dropLdu))} LDU).`);
        // The size at which a player can actually walk through this model, over
        // the same placements the scene was found in (the vehicles are movable
        // and the figures standing in a doorway are not a wall). Costs
        // 0.1-4.6 s per set, which is why it lives HERE, in the Worker, and
        // never in the main-thread settings popover. It is a recommendation
        // and nothing more: the export's size is `input.modelScale`, untouched.
        onProgress('measuring the walk-through size');
        // The walk at the pack's own 100 % is kept: the tread planner admits a rise the 1-block collider grid reads
        // as a cliff where this fine walk climbed it (a hill of one-stud steps, 21063; SCALE-06).
        const packScale = sourceOrigin ? LDU_PER_BLOCK * sourceOrigin.scale / sourceOrigin.cellXZ : undefined;
        const accessMeasurement = measureSceneAccess(source.bricks.filter(b => !movable.has(b)), scene.meshes, { exclude: scene.figureBricks, ...(packScale !== undefined && entityDoors ? { keepReachAt: packScale } : {}) });
        // A set built around its minifigs is walked at 100 % (SCALE-04, audit A-15): `hasMinifigCue` is the scale plan's own evidence.
        const { hasMinifigCue } = await import('./addon-scale.js');
        access = recommendAccessScale(accessMeasurement, { minifigScale: hasMinifigCue(source.bricks) });
        accessReachLdu = accessMeasurement.reachedFloorsLdu;
        warnings.push(`Walk-through size: ${access.reason}`);
        if (!sourceOrigin && (scene.figures.length || scene.seats.length || scene.doors.length)) {
          warnings.push('Figures, seats and doors were found but the source geometry did not resolve, so they stay as blocks.');
        } else if (sourceOrigin) {
          // The entity frame grounded ON the model's underside (WAND-07): the voxelizer's row 0 is the integer cell
          // holding the lowest geometry, so the shell and everything laid with it stood up to half a block over or
          // under the pin plane (5582 +0.40, 77092 -0.48). Moved here, before anything is placed on the frame, the
          // shell, its colliders, doors, rides, the coaster, stairs and margins move together, and the figures and
          // seats measured from the underside (`sceneFloorPoint`) agree with them. Only for the brick-accurate shell:
          // the coloured-block export's voxels ARE its model, and its vanilla doors are cut into their rows.
          if (entityDoors) {
            voxelRowY = sourceOrigin.y;
            sourceOrigin = groundedSceneFrame(sourceOrigin, scene.groundLdu);
            // A lift of up to half a cell can carry the top past the grid's last row: add the rows, empty.
            const rows = sceneRowsNeeded(sourceOrigin);
            if (rows !== undefined && rows > grid.height) grid = padGridTop(grid, rows - grid.height);
          }
          // Access margin (bedrock-interactives.ts `accessMarginFor`, docs/bedrock-interactivity.md
          // "Access steps"): a door hung more than a jump over the ground near the model's edge
          // gets room past that edge for an invisible stair down to the ground. The grid and its
          // origin are widened together BEFORE anything is placed on the frame, so every actor,
          // seat, ride, door and collider lands exactly where it did, a margin further in.
          // The BORDER margin (`borderMarginFor`, SCALE-06): one empty cell past a side where the fine reach walk
          // stood on a border surface some size step turns into a wall (a rise over the jump at 400 %, within it at
          // 100 %), so a tread run can climb onto a model flush with the grid's edge there (Notre-Dame's plate at
          // 300 %, round 30zg). Side by side, the larger of the two margins is laid: a stair's margin is empty too.
          if (entityDoors) {
            const origin = sourceOrigin;
            const voxels = grid;
            const dims = { width: grid.width, height: grid.height, length: grid.length };
            const solidAt = (x: number, y: number, z: number): boolean => voxels.get(x, y, z) !== 'minecraft:air';
            const none = { x0: 0, x1: 0, z0: 0, z1: 0 };
            const doorMargin = scene.doors.length && input.accessMargin !== false ? accessMarginFor(scene.doors.filter(d => (d.offGridDeg ?? 0) <= ACCESS_DOOR_MAX_OFF_GRID_DEG).map(d => {
              const a = sceneGridPoint(origin, d.minLdu), b = sceneGridPoint(origin, d.maxLdu);
              return { min: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])] as [number, number, number], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])] as [number, number, number], normal: d.alongAxis === 'x' ? 'z' as const : 'x' as const };
            }), dims, solidAt) : none;
            const borderWhy: BorderMarginEvidence = {};
            const border = borderMarginFor(dims, accessReachLdu, p => sceneGridPoint(origin, p), undefined, borderWhy);
            const margin = { x0: Math.max(doorMargin.x0, border.x0), x1: Math.max(doorMargin.x1, border.x1), z0: Math.max(doorMargin.z0, border.z0), z1: Math.max(doorMargin.z1, border.z1) };
            if (margin.x0 || margin.x1 || margin.z0 || margin.z1) {
              grid = padGridXZ(grid, margin);
              sourceOrigin = { ...origin, x: origin.x - margin.x0 / origin.scale, z: origin.z - margin.z0 / origin.scale };
              accessMargin = margin;
              if (doorMargin.x0 > border.x0 || doorMargin.x1 > border.x1 || doorMargin.z0 > border.z0 || doorMargin.z1 > border.z1) {
                doorStairMargin = doorMargin;
                warnings.push(`Access margin: the grid is widened ${margin.x0}/${margin.x1} blocks at its low/high x and ${margin.z0}/${margin.z1} at its low/high z so an invisible stair can run from a door hung over the ground past the model's edge.`);
              }
              if (border.x0 || border.x1 || border.z0 || border.z1) {
                const sides = (['x0', 'x1', 'z0', 'z1'] as const).filter(s => border[s]).map(s => {
                  const e = borderWhy[s];
                  return `${{ x0: 'low x', x1: 'high x', z0: 'low z', z1: 'high z' }[s]}${e ? ` (a surface ${Math.round(e.rise * 100) / 100} blocks up at column ${e.x},${e.z})` : ''}`;
                });
                warnings.push(`Border margin: the model reaches the grid's edge at ${sides.join(', ')}, where it stands a step over the ground that a larger size turns into a wall, so the grid is widened a block there and an invisible step can climb onto it from the ground at any size.`);
              }
            }
          }
          const frame = sourceOrigin;
          const { extractCoasterTrackRoutes } = await import('./coaster-track.js');
          const sceneBricks = source.bricks.filter(b => !movable.has(b));
          const tracks = extractCoasterTrackRoutes(sceneBricks, {
            isGeometryAvailable: (_part, brick) => (scene.meshes.get(brick.part)?.triangles.length ?? 0) > 0,
          });
          warnings.push(...tracks.warnings.map(warning => `Coaster: ${warning}`));
          // The set's OWN ride cars, trains and lift, measured from the same
          // placements (coaster-assemblies.ts). Their bricks - the cars, the
          // riders posed in them, the lift platform and its counterweight -
          // become the moving entities and leave the static shell, so nothing
          // is drawn twice. A route with no detected car keeps the fabricated
          // cart below; a short open siding holding a train stays parked.
          const { detectCoasterAssemblies } = await import('./coaster-assemblies.js');
          const { coasterRoutesFromAssemblies } = await import('./bedrock-coaster.js');
          const assemblies = tracks.routes.length ? detectCoasterAssemblies(sceneBricks, scene.meshes, tracks) : undefined;
          if (assemblies) warnings.push(...assemblies.warnings.map(warning => `Coaster: ${warning}`));
          const own = assemblies ? coasterRoutesFromAssemblies(tracks, assemblies, sceneBricks, frame) : undefined;
          const riderBricks = new Set<ParsedBrick>();
          if (own) {
            warnings.push(...own.warnings.map(warning => `Coaster: ${warning}`));
            for (const i of own.movedIndices) movable.add(sceneBricks[i]!);
            for (const i of own.riderIndices) riderBricks.add(sceneBricks[i]!);
            census.owners.push({ label: 'coaster', use: 'coaster', bricks: new Set([...own.movedIndices].map(i => sceneBricks[i]!)), reason: "a ride car of the set's own coaster, or a rider in it" });
            for (const route of own.routes) {
              if (!route.vehicles) continue;
              const riders = route.vehicles.filter(car => car.rider.length).length;
              warnings.push(`Coaster: ${route.label} runs the set's own ${route.vehicles.length} car${route.vehicles.length === 1 ? '' : 's'} (${route.vehicles.map(car => car.chassis.replace(/\.dat$/i, '')).join(', ')}; ${riders} posed rider${riders === 1 ? '' : 's'} aboard${route.lift ? `; ${route.lift.kind} lift` : ''}).`);
            }
          }
          // The train is measured from the riders the source posed OFF upright
          // (nose-down on a drop, hanging in a loop): a figure a Bedrock actor
          // cannot stand in for is, on a coaster, a figure sitting in a car.
          // Their torso placements are the car positions — the cluster centre
          // shifts with hair and held items (10303: 115 LDU by centre, exactly
          // 120 by torso). Upright figures near the track are NOT riders here:
          // a queue on the platform would lengthen the train.
          const riderAnchors = scene.posedFigures.map(f => {
            const torso = f.bricks.find(b => isTorso(b.part, scene.meshes.get(b.part)?.description ?? ''));
            return sceneGridPoint(frame, torso ? [torso.x, torso.y, torso.z] : f.centreLdu);
          });
          // A seated rider's torso sits about 50 LDU off the running line on
          // 10303; 80 LDU admits larger cars and still rejects the next track over.
          const riderMaxOffset = 80 * frame.scale / Math.min(frame.cellXZ, frame.cellY);
          const plainRoutes: import('./bedrock-coaster.js').CoasterRoute[] = own ? own.routes : tracks.routes.map(route => ({
            label: route.label, closed: route.closed, points: route.points.map(point => sceneGridPoint(frame, [...point])),
            maxSegmentLength: route.maxSegmentLengthLdu * frame.scale / Math.min(frame.cellXZ, frame.cellY),
          }));
          for (const route of plainRoutes) {
            // The set's own cars ARE the train; only a route without them is
            // measured from its posed riders and given the fabricated cart.
            if (route.vehicles) { coasterRoutes.push(route); continue; }
            // A railway line with no train of the set's own on it stays scenery:
            // a coaster cart on train track would be invented, not measured.
            if (route.family === 'train') { warnings.push(`Rail: ${route.label} has no train of the set's own standing on it; it stays part of the build.`); continue; }
            const train = measureCoasterTrain({ points: route.points, closed: route.closed }, riderAnchors, riderMaxOffset);
            if (train) warnings.push(`Coaster: ${route.label} carries a measured train of ${train.count} cars at a ${train.spacing}-block pitch (${train.riders} posed rider${train.riders === 1 ? '' : 's'} on the track; pitches ${train.pitches.join(', ')}).`);
            coasterRoutes.push({ ...route, ...(train ? { cars: { count: train.count, spacing: train.spacing } } : {}) });
          }
          // A LEGO pinball machine (engine/pinball-table.ts): its flippers and
          // spare balls leave the shell and the machine becomes a playable game.
          const { detectPinballTable } = await import('./pinball-table.js');
          const pinTable = detectPinballTable(sceneBricks, scene.meshes);
          if (pinTable) {
            const { planPinball } = await import('./bedrock-pinball.js');
            const plan = planPinball(sceneBricks, pinTable, scene.meshes, p => sceneGridPoint(frame, p));
            for (const b of plan.moved) movable.add(b);
            pinball = { plan, frame };
            census.owners.push({ label: 'pinball', use: 'none', bricks: new Set(plan.moved), reason: 'part of the pinball table' });
          }
          /** An LDraw point in grid coordinates, its height up from the model's underside (`sceneFloorPoint`). */
          // Heights of what stands or sits on the model, from the underside the shell is laid on (`actorGroundLdu`).
          const groundLdu = actorGroundLdu(frame, scene.groundLdu);
          const groundWarning = groundLiftWarning(frame, scene.groundLdu, groundLdu);
          if (groundWarning) warnings.push(groundWarning);
          const grid3 = (p: readonly number[]): [number, number, number] => { const q = sceneFloorPoint(frame, groundLdu, [p[0]!, p[1]!, p[2]!]); return [q[0], q[1], q[2]]; };
          // A canon MOUNT (set-canon.ts, bedrock-flyer.ts): the small sub-build a
          // figure stands on that the player can summon a copy of and fly, and
          // whose figure flies it round the model. Its bricks and its figure's
          // leave the shell; the figure is that mount's companion, not a walker.
          // A canon mount none is found for is reported, never silent.
          // The canon is keyed on the set number in the label (the LEGO tab's
          // `Name (11390-1)`, the CLI's `--label`), the stem or the provenance.
          const { canonFor } = await import('./set-canon.js');
          const canon = heuristics ? canonFor(label, input.packStem, input.sourceProvenance?.setNum) : undefined;
          /** Figures that are a mount's companion, by mount index (left out of the walkers below). */
          const mountFigures = new Map<import('./bedrock-scene-actors.js').SceneFigure, number>();
          if (canon?.mounts?.length) {
            const { findMounts, modelBoxLdu, orbitPathLdu } = await import('./bedrock-flyer.js');
            // `CRAFTMATIC_MOUNT_TRACE=1` (CLI): print the search's reasoning per figure and per canon point.
            const mountTrace = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.['CRAFTMATIC_MOUNT_TRACE'] ? (line: string): void => { console.warn(`[mount] ${line}`); } : undefined;
            const search = findMounts(source.bricks.filter(b => !movable.has(b)), scene.meshes, scene.figures, canon.mounts, mountTrace);
            const items: import('./playable-addon.js').PlayableMount[] = [];
            for (const m of search.mounts) {
              for (const b of m.bricks) movable.add(b);
              for (const b of m.figure.bricks) movable.add(b);
              mountFigures.set(m.figure, items.length);
              // The orbit rings what stays: the model without the mount and its figure (and without the vehicles found above).
              const modelBox = modelBoxLdu(source.bricks.filter(b => !movable.has(b)), scene.meshes) ?? m.boxLdu;
              const pathLdu = m.canon.companion === 'orbit' ? orbitPathLdu(modelBox, m.topLdu, undefined, m.boxLdu.max[1] - m.boxLdu.min[1]) : [];
              items.push({ canon: m.canon, bricks: m.bricks, figure: { bricks: m.figure.bricks, facingLdu: m.figure.facingLdu }, top: grid3(m.topLdu), path: pathLdu.map(grid3), colourShare: m.colourShare });
              census.owners.push({ label: m.canon.label ?? m.canon.style, use: 'ride', bricks: new Set(m.bricks), reason: `the ${m.canon.style} mount a figure rides (set canon ${canon.setNumber})` });
            }
            if (items.length) mounts = { frame, items };
            for (const miss of search.missing) mountsMissing.push({ style: miss.canon.style, label: miss.canon.label ?? miss.canon.style, reason: miss.reason });
            warnings.push(`Mounts (set canon ${canon.setNumber}): ${[...search.mounts.map(m => `${m.canon.label ?? m.canon.style} found (${m.bricks.length} parts, ${Math.round(m.colourShare * 100)} percent ${m.canon.style} colours, figure at ${m.figure.centreLdu.map(Math.round).join(',')} LDU)`), ...search.missing.map(m => `${m.canon.label ?? m.canon.style} NOT found: ${m.reason}`)].join('; ')}.`);
          }
          // A crank-train MECHANISM (set canon `SET_MECHANISMS`, bedrock-mechanism.ts, IX-06): 11389's ship spins on
          // its stand's ring and slides its crew module out on a rack. What moves leaves the shell as one entity; the
          // stand stays. A canon mechanism the model does not have is reported, never silent; the export goes on.
          const { mechanismCanonFor } = await import('./set-canon.js');
          const mechanismCanon = heuristics ? mechanismCanonFor(label, input.packStem, input.sourceProvenance?.setNum) : undefined;
          if (mechanismCanon && entityDoors) {
            const { crankTrainSummary, findCrankTrain } = await import('./bedrock-mechanism.js');
            const candidates = source.bricks.filter(b => !movable.has(b) && !scene.figureBricks.has(b));
            const found = findCrankTrain(candidates, scene.meshes, mechanismCanon, { sourceIndex: new Map(source.bricks.map((b, i) => [b, i])) });
            if (found.ok) {
              mechanism = { train: found.train, frame };
              for (const b of found.train.bricks) movable.add(b);
              census.owners.push({ label: mechanismCanon.label, use: 'none', bricks: new Set(found.train.bricks), reason: `the moving half of the ${mechanismCanon.label} mechanism (set canon ${mechanismCanon.setNumber})` });
              warnings.push(crankTrainSummary(found.train));
            } else warnings.push(`${mechanismCanon.label} mechanism (set canon ${mechanismCanon.setNumber}) NOT built: ${found.reason}; the model stays still.`);
          }
          // A playground slide rides its chute; a dollhouse lift carries its car
          // between floors (bedrock-rides.ts). A lift's car leaves the shell and
          // moves as its own entity; a slide stays in the shell and is ridden.
          {
            const { findSlides, findLifts } = await import('./bedrock-rides.js');
            const rideBricks = source.bricks.filter(b => !movable.has(b));
            const found = [...findSlides(rideBricks, scene.meshes), ...findLifts(rideBricks, scene.meshes, scene.figureBricks)];
            if (found.length) {
              rides = { frame, items: found.map(r => ({ kind: r.kind, label: r.label,
                // A slide is part of the shell, so its running line uses the shell's exact grid frame. Measuring
                // from the model underside differed by the voxelizer's sub-cell row-0 rounding until the frame was
                // grounded on the underside (WAND-07); the two now agree, and the shell's frame stays the one a
                // chute is drawn in. Lift cars remain actor-grounded with their exits and figures.
                path: r.pathLdu.map(p => r.kind === 'slide' ? sceneGridPoint(frame, p) : grid3(p)),
                ...(r.exitsLdu ? { exits: r.exitsLdu.map(grid3) } : {}), ...(r.startStop !== undefined ? { startStop: r.startStop } : {}), ...(r.carBricks ? { carBricks: r.carBricks } : {}) })) };
              for (const r of found) for (const b of r.carBricks ?? []) movable.add(b);
              for (const r of found) if (r.carBricks?.length) census.owners.push({ label: r.label, use: 'ride', bricks: new Set(r.carBricks), reason: `the car of a ${r.kind}` });
              warnings.push(`Rides: ${found.map(r => r.kind === 'slide' ? `slide ${r.part} (${r.pathLdu.length} points)` : `lift on ${r.part} (${r.pathLdu.length} stops, car of ${r.carBricks?.length ?? 0} parts)`).join('; ')}.`);
            }
          }
          // A drop tower or a sky swing (rides/funfair-detect.ts): a mast with a ring of seats. The ring leaves
          // the shell and moves as one entity; every seat carries its own path (rides/funfair-runtime.ts).
          {
            const { findFunfairRides } = await import('./rides/funfair-detect.js');
            const found = findFunfairRides(source.bricks.filter(b => !movable.has(b)), scene.meshes, scene.figureBricks);
            if (found.length) {
              funfair = { frame, items: found.map(r => ({ kind: r.kind, label: r.label, seats: r.seats.map(q => ({ path: q.pathLdu.map(grid3), exit: grid3(q.exitLdu) })), carBricks: r.carBricks })) };
              for (const r of found) for (const b of r.carBricks) movable.add(b);
              for (const r of found) census.owners.push({ label: r.label, use: 'ride', bricks: new Set(r.carBricks), reason: `the ring of a ${r.kind === 'drop' ? 'drop tower' : 'sky swing'}` });
              warnings.push(`Funfair rides: ${found.map(r => `${r.label.toLowerCase()} on ${r.part} (${r.seats.length} seats, ring of ${r.carBricks.length} parts)`).join('; ')}.`);
            }
          }
          // A figure's feet and a seat's surface are grounded on the model's
          // UNDERSIDE (`scene.groundLdu`, the pin plane the shell and the
          // colliders stand on), not on the voxel grid's row-0 bottom: the
          // voxelizer's surface pass rounds a thin baseplate into row 0, so the
          // grid put the chalet's figures at y -0.15 - one plate under the pin
          // plane, and inside the grass at 400 % (2026-09-21). Doors keep
          // `sceneGridPoint`: they are cut into the block grid itself.
          // A seat that left with a ride car or a coaster (its mould is a car's
          // part, or its sitter is a car's rider) is that car's, not a fixed
          // seat standing where the car was parked.
          const riderOf = (i: number): boolean => scene.figures.some(f => f.seatIndex === i && f.bricks.some(b => riderBricks.has(b)));
          // B03: a creator's "seats" hint lists which detected seats may ship (the rest stay brick scenery).
          const seatRule = byom ? remapSceneRule(byom.seats, finalOf) : { mode: 'detect' as const };
          const keptSeats = scene.seats.map((s, i) => ({ s, i })).filter(({ s, i }) => !(s.brick && movable.has(s.brick)) && !riderOf(i) && sceneRuleAllows(seatRule, s.brick));
          const seatIndexOf = new Map(keptSeats.map(({ i }, k) => [i, k]));
          const sceneSeats = keptSeats.map(({ s }) => s);
          for (const f of scene.figures) {
            // A figure seated in a ride car (upright in a station, 10261) rides
            // in that car's entity, not as a wandering NPC.
            if (f.bricks.some(b => riderBricks.has(b))) continue;
            // B03: "figures": "none" keeps every source figure as bricks in the model.
            if (byom?.hints.figures === 'none') continue;
            const p = sceneFloorPoint(frame, groundLdu, [f.centreLdu[0], f.floorLdu, f.centreLdu[2]]);
            // A mount's companion rides its orbit seat (playable-addon.ts), never a chair.
            const mountIndex = mountFigures.get(f);
            const seatIndex = mountIndex === undefined && f.seatIndex !== undefined ? seatIndexOf.get(f.seatIndex) : undefined;
            // FIG-13: a box-art line-up figure spawns on the model's reachable floors (playable-addon.ts).
            const lineUp = seatIndex === undefined && mountIndex === undefined && f.bricks.some(b => lineUpFinal.has(b));
            figures.push({ bricks: f.bricks, x: p[0], y: p[1], z: p[2], facingLdu: f.facingLdu, ...(seatIndex !== undefined ? { seatIndex } : {}), ...(mountIndex !== undefined ? { mountIndex } : {}), ...(f.creature ? { creature: f.creature } : {}), ...(lineUp ? { lineUp: true as const } : {}) });
            for (const brick of f.bricks) movable.add(brick);
          }
          // A source-seated figure gives its seat up to a player who comes to it (bedrock-figure-life.ts), so it `yields`.
          keptSeats.forEach(({ s, i }) => {
            const sitter = scene.figures.find(f => f.seatIndex === i);
            census.sceneSeats.push({ ...(s.brick ? { brick: s.brick } : {}), part: s.part, surfaceLdu: s.surfaceLdu, ...(sitter ? { occupant: { label: 'a figure the source seated there', bricks: new Set(sitter.bricks), yields: true } } : {}) });
          });
          for (const s of sceneSeats) {
            const p = sceneFloorPoint(frame, groundLdu, s.surfaceLdu);
            seats.push({ x: p[0], y: p[1], z: p[2], yaw: yawForFacing(s.facingLdu), label: s.part === 'bed' ? 'Bed' : `Seat (${s.part})` });
          }
          // A-02: what each vehicle entity carries. A whole-model vehicle (half the model or more: a bus, a camper,
          // a ship) offers its furniture seats and beds as passenger seats, so they ride with it. A SCRIPTED
          // vehicle's doors, lids, cupboards, levers and turnables become bones of its own geometry that open on a
          // tap while it is parked and ride with it (vehicle-parts.ts); a native one's and every ride it carries
          // are reported as staying fixed, with why (`vehicleCarriedParts`). The stage below then judges only what
          // is not a vehicle's.
          const { vehicleCarriedParts } = await import('./interactivity-stage.js');
          const { findSlides } = await import('./bedrock-rides.js');
          const { MAX_PASSENGER_SEATS, isSeat } = await import('./ldraw-entity-compiler.js');
          const { isScriptedVehicle } = await import('./playable-addon.js');
          const { vehicleMotionOf } = await import('./bedrock-vehicle.js');
          const { interactiveNoun } = await import('./bedrock-interactives.js');
          const carrying: import('./interactivity-stage.js').CarryingVehicle[] = [];
          const vehicleBricks = new Set<ParsedBrick>();
          for (const component of found.components) {
            for (const b of component.bricks) vehicleBricks.add(b);
            // The same motion class the add-on compiles it as (playable-addon.ts): only a scripted vehicle answers a tap.
            const motionOf = component.motion ?? vehicleMotionOf(component.kind, component.label);
            const scripted = isScriptedVehicle(component.kind, motionOf);
            // A scripted vehicle's runtime answers a tap on its parts, and so does a native ROTORCRAFT's (vehicle-driver.js);
            // a slide is ridden from a scripted vehicle only (its runtime spawns the seat).
            const opens = scripted || motionOf === 'rotor';
            // A slide it carries (bedrock-rides.ts `findSlides`): on a scripted vehicle it is ridden while the vehicle is
            // parked, its path resolved against where the vehicle stands when a tap boards it (vehicle-parts.ts
            // `vehicleSlideWorldPath`); on a native one it stays fixed geometry, reported.
            const slidesFound = findSlides(component.bricks, sourceMeshes);
            if (scripted && slidesFound.length) component.vehicleSlides = slidesFound.map(r => ({ part: r.part, pathLdu: r.pathLdu, boxLdu: r.boxLdu! }));
            const slideNames = slidesFound.map(r => `slide ${r.part}`);
            const slideRides = scripted ? { slides: slideNames } : { rides: slideNames };
            if (component.bricks.length < source.bricks.length * 0.5) { carrying.push({ label: component.label, kind: component.kind, bricks: component.bricks, opens, ...slideRides }); continue; }
            const inside = await discoverSceneActors(component.bricks, partProvider);
            const passengerSeats: import('./bedrock-scene-actors.js').SceneSeat[] = [];
            const droppedSeats: Array<{ seat: import('./bedrock-scene-actors.js').SceneSeat; reason: string }> = [];
            inside.seats.forEach((seat, i) => {
              if (inside.figures.some(f => f.seatIndex === i)) droppedSeats.push({ seat, reason: 'a figure the source seated there keeps it' });
              else if (passengerSeats.length >= MAX_PASSENGER_SEATS) droppedSeats.push({ seat, reason: `the vehicle takes at most ${MAX_PASSENGER_SEATS} passenger seats` });
              else passengerSeats.push(seat);
            });
            // A seat MOULD is a passenger seat already (`findCockpit`); brick-built furniture and beds are added.
            const extra = passengerSeats.filter(seat => seat.brick && !isSeat(seat.brick.part, sourceMeshes.get(seat.brick.part)?.description ?? '')).map(seat => seat.brick!);
            if (extra.length) component.extraSeatBricks = extra;
            carrying.push({ label: component.label, kind: component.kind, bricks: component.bricks, passengerSeats, droppedSeats, opens, ...slideRides });
          }
          const carried = vehicleCarriedParts(carrying, sourceMeshes, b => isFigurePart(b.part, sourceMeshes.get(b.part)?.description ?? ''));
          warnings.push(...carried.warnings);
          found.components.forEach((component, i) => {
            const parts = carried.items[i] ?? [];
            if (parts.length) component.vehicleParts = parts.map(it => ({ kind: it.kind, part: it.part, noun: interactiveNoun(it), bricks: it.bricks, pivotLdu: it.pivotLdu, axisLdu: it.axisLdu, angleDeg: it.angleDeg, ...(it.slide ? { slide: true } : {}) }));
          });
          if (entityDoors) {
            // Every door, gate, hatch, opening window, cupboard, lever and
            // turnable becomes its own hinged entity of the exact LEGO parts,
            // at any angle to the grid (the bank's 45-degree doors included);
            // the vanilla-door path below is the coloured-block export's. One
            // stage decides it all and reports every candidate and verdict
            // (engine/interactivity-stage.ts); the report ships in the
            // diagnostics as `interactivity`.
            const { interactivityStage, interactivitySummary } = await import('./interactivity-stage.js');
            const owned = new Map<ParsedBrick, string>();
            for (const component of found.components) for (const brick of component.bricks) owned.set(brick, `part of ${component.label} (a ${component.kind ?? 'vehicle'} entity)`);
            for (const f of scene.figures) for (const brick of f.bricks) if (movable.has(brick) && !owned.has(brick)) owned.set(brick, 'part of a figure');
            if (pinball) for (const brick of pinball.plan.moved) if (!owned.has(brick)) owned.set(brick, 'part of the pinball table');
            for (const m of mounts?.items ?? []) for (const brick of m.bricks) if (!owned.has(brick)) owned.set(brick, `part of the ${m.canon.label ?? m.canon.style} a figure rides`);
            // The mechanism's parts are its own, both halves: a gear, a wheel or a turntable in it is no turnable of its own.
            if (mechanism) {
              for (const brick of mechanism.train.bricks) if (!owned.has(brick)) owned.set(brick, `part of the ${mechanism.train.label} mechanism (it moves)`);
              for (const brick of mechanism.train.fixed) if (!owned.has(brick)) owned.set(brick, `part of the ${mechanism.train.label} mechanism's stand (it stays in the shell)`);
            }
            for (const brick of movable) if (!owned.has(brick)) owned.set(brick, 'part of a ride car or its riders');
            // B03: a creator's "doors" hint limits which moving parts (doors, windows, hatches, levers, turnables) may move.
            if (byom && byom.doors.mode !== 'detect') {
              const doorRule = remapSceneRule(byom.doors, finalOf);
              for (const brick of source.bricks) if (!owned.has(brick) && !sceneRuleAllows(doorRule, brick)) owned.set(brick, "left static by the creator's doors hint");
            }
            const stage = interactivityStage({
              bricks: source.bricks.filter(b => !vehicleBricks.has(b)), meshes: scene.meshes, owned, seats: sceneSeats,
              seatPoints: seats.map(s => [s.x, s.y, s.z] as [number, number, number]), toGrid: p => sceneGridPoint(frame, p), groundPlane: true,
            });
            // A vehicle's own moving parts ride with it (verdict `rides`); what it leaves fixed is `excluded`.
            const totals = { ...stage.report.totals };
            for (const r of carried.rows) totals[r.verdict] += r.count;
            interactivityReport = { ...stage.report, rows: [...stage.report.rows, ...carried.rows], totals };
            for (const it of stage.items) census.owners.push({ label: it.kind, use: 'none', bricks: new Set(it.bricks), reason: `moves with a ${it.kind}`, ...(it.kind === 'turnable' ? { decoration: true } : {}) });
            if (stage.items.length) {
              interactives = { items: stage.items, frame };
              for (const it of stage.items) for (const b of it.bricks) doorLeaves.add(b);
            }
            warnings.push(...stage.warnings, interactivitySummary(label, interactivityReport));
          }
          // A leaf turned well off the grid cannot become a square vanilla door;
          // it stays the shell's exact LEGO geometry (DOOR_MAX_OFF_GRID_DEG).
          sceneDoors = entityDoors ? [] : scene.doors.filter(d => (d.offGridDeg ?? 0) <= DOOR_MAX_OFF_GRID_DEG);
          const skewed = entityDoors ? [] : scene.doors.filter(d => (d.offGridDeg ?? 0) > DOOR_MAX_OFF_GRID_DEG);
          if (skewed.length) warnings.push(`${skewed.length} door lea${skewed.length === 1 ? 'f' : 'ves'} stand${skewed.length === 1 ? 's' : ''} ${[...new Set(skewed.map(d => Math.round(d.offGridDeg ?? 0)))].join('/')} degrees off the block grid (${skewed.map(d => d.part).join(', ')}); a vanilla door can only stand square, so ${skewed.length === 1 ? 'it stays' : 'they stay'} exact LEGO geometry, closed.`);
          runtimeDoors = runtimeDoorCandidates(sceneDoors, frame);
          if (sceneDoors.length && !runtimeDoors.length) {
            interactionNote = 'A measured source door leaf remains under the two-block vanilla clearance even at 400%, so the wand will not claim a usable door.';
            warnings.push(`Interactive doors: ${interactionNote}`);
          }
          // A leaf usable at 100% is represented by the vanilla door in the
          // structure. A smaller but runtime-usable leaf must be partitioned
          // out of the monolithic shell so its exact geometry can disappear
          // at the same size where the vanilla permutation takes over.
          for (const d of sceneDoors) {
            const candidate = runtimeDoorCandidates([d], frame)[0];
            if (!candidate || !d.brick) continue;
            const doorCandidateIndex = runtimeDoors.findIndex(runtime => runtime.requiredSize === candidate.requiredSize && Math.abs(runtime.x - candidate.x) < 1e-6 && runtime.y === candidate.y && Math.abs(runtime.z - candidate.z) < 1e-6);
            if (doorCandidateIndex < 0) continue;
            doorLeaves.add(d.brick);
            // Even a 100%-usable leaf needs its source geometry at the smaller
            // 25/50/75% wand steps, where the structure is replaced by scaled
            // colliders and a vanilla two-block door no longer fits.
            leafActors.push({ bricks: [d.brick], frame, maxSizeExclusive: candidate.requiredSize, doorCandidateIndex, hideAt100: false, door: d });
          }
        }
      }
      // Brick-accurate building: every placement that is not a vehicle, a
      // figure or a door leaf is the shell's (bedrock-building-shell.ts).
      if (input.format === 'mcaddon' && (input.buildingFidelity ?? 'bricks') === 'bricks' && sourceOrigin) {
        const shellBricks = source.bricks.filter(b => !movable.has(b) && !doorLeaves.has(b));
        if (shellBricks.length) shell = { bricks: shellBricks, frame: sourceOrigin };
      } else if (input.format === 'mcaddon' && (input.buildingFidelity ?? 'bricks') === 'bricks' && !sourceOrigin && source.bricks.some(b => !movable.has(b))) {
        warnings.push('The building is exported as blocks: its part geometry did not resolve, so no brick-accurate shell could be compiled.');
      }
      for (const component of found.components) {
        onProgress(`preparing ${component.label}`);
        if (component.bricks.length === source.bricks.length) {
          components.push({ ...component, grid, bricks: component.bricks });
          grid = new BlockGrid(grid.width, grid.height, grid.length);
          continue;
        }
        const part = await voxelizeLDrawGeometry(component.bricks, profile.colorFn(source.colorSpace), source.options, onProgress);
        if (!sourceOrigin || !part.gridOrigin) throw new Error('Component alignment requires resolved source geometry.');
        const a = sourceOrigin, b = part.gridOrigin;
        const dx = (b.x - a.x) * a.scale, dy = (b.y - a.y) * a.scale, dz = (b.z - a.z) * a.scale;
        const ratio = a.scale / b.scale;
        components.push({ ...component, grid: part.grid, sceneScale: ratio, x: dx + part.grid.width * ratio / 2, y: dy, z: dz + part.grid.length * ratio / 2, bricks: component.bricks });
      }
      if (movable.size > 0 && movable.size < source.bricks.length) {
        // Rebuild scenery from its own source assembly. Subtracting a separate
        // vehicle voxel mask leaves gap-fill/bridge fragments and can erase
        // scenery where the two assemblies touch.
        onProgress('rebuilding scenery without movable components');
        const { byomHints: _hintsForWholeModel, ...sceneryInput } = input;
        const scenery = await runSchemPipeline({ ...sceneryInput, format: 'guide',
          source: { ...source, bricks: source.bricks.filter(b => !movable.has(b)) } }, onProgress);
        if (!sourceOrigin || !scenery.gridOrigin) throw new Error('Scenery alignment requires resolved source geometry.');
        // Voxel ROWS align on the voxel frame (`voxelRowY`), not on the underside-grounded entity frame.
        grid = alignVoxelGrid(scenery.grid, scenery.gridOrigin, voxelRowY === undefined ? sourceOrigin : { ...sourceOrigin, y: voxelRowY }, grid);
      }
      if (sceneDoors.length && sourceOrigin) {
        onProgress('cutting doorways and hanging doors');
        const hungDoors = new Set<import('./bedrock-scene-actors.js').SceneDoor>();
        const d = applySceneDoors(grid, sceneDoors, sourceOrigin, hungDoors, doorClearedCells);
        for (const leaf of leafActors) leaf.hideAt100 = hungDoors.has(leaf.door);
        if (d.doors) warnings.push(`${d.doors} door${d.doors === 1 ? '' : 's'} hung in ${sceneDoors.length - d.skippedSmall - d.skippedOutside} doorway${sceneDoors.length - d.skippedSmall - d.skippedOutside === 1 ? '' : 's'} (leaf cells opened: ${d.leavesCleared}, passage cells opened: ${d.passageCleared}${d.unreachable ? `, ${d.unreachable} with no room within three blocks` : ''}).`);
        if (d.skippedSmall) warnings.push(`${d.skippedSmall} door lea${d.skippedSmall === 1 ? 'f' : 'ves'} under two blocks tall left as blocks.`);
        if (d.skippedOutside) warnings.push(`${d.skippedOutside} door lea${d.skippedOutside === 1 ? 'f' : 'ves'} fell outside the export bounds.`);
      }
      // X-17: `input` carries the packProfile; knownScreenAnchors applies labelHeuristicsAllowed to it.
      if (sourceOrigin) for (const anchor of knownScreenAnchors(label, input)) {
        const [x, y, z] = sceneGridPoint(sourceOrigin, [anchor.ldraw[0], anchor.ldraw[1], anchor.ldraw[2]]);
        screens.push({ id: anchor.id, label: anchor.label, x, y, z });
      }
    }
    // A landmark set (set-canon.ts `landmark`) is split on the finer shell lattice so it draws near you at 400 %.
    // Keyed on the set number like the canon's mounts, but not behind the label heuristics: it changes only how the
    // shell is chunked, never what the export infers about the model.
    const landmark = (await import('./set-canon.js')).canonFor(label, input.packStem, input.sourceProvenance?.setNum)?.landmark === true;
    const pack = await buildPlayableAddon(grid, {
      ...addonSettingsFromInput(input, railOnly),
      label,
      // What this export found in the scene.
      components: components.length ? components : undefined, screens, figures, seats, shell,
      ...(coasterRoutes.length ? { coasterRoutes } : {}),
      ...(pinball ? { pinball } : {}),
      ...(rides ? { rides } : {}),
      ...(funfair ? { funfair } : {}),
      ...(mounts ? { mounts } : {}),
      ...(mountsMissing.length ? { mountsMissing } : {}),
      // Doors, levers and the way in.
      ...(interactives && shell ? { interactives } : {}),
      ...(mechanism && shell ? { mechanism } : {}),
      ...(interactivityReport ? { interactivityReport } : {}),
      ...(leafActors.length ? { leafActors: leafActors.map(({ door: _door, ...leaf }) => leaf) } : {}),
      ...(interactionNote ? { interactionNote } : {}),
      ...(access ? { access } : {}),
      ...(input.detail ? { detail: input.detail } : {}),
      ...(landmark ? { landmark: true } : {}),
      ...(accessMargin ? { accessMargin } : {}),
      ...(accessReachLdu ? { accessReachLdu } : {}),
      ...(runtimeDoors.length ? { runtimeDoorCandidates: runtimeDoors } : {}),
      ...(doorClearedCells.size ? { colliderKeepClear: doorClearedCells } : {}),
      ...packProvenanceFields(input),
      onProgress,
    });
    // A margin no stair used is only a bigger footprint: export again without it (the pipeline is
    // deterministic, so the rerun is this export minus the margin; it costs one more build, and only
    // for a set whose raised door turned out to be reached already or refused its stair).
    // Only the door stair's share is undone: the border margin (`borderMarginFor`) stays on the rerun, where
    // `doorStairMargin` is then unset, so this cannot recurse.
    if (doorStairMargin && pack.accessMarginUsed === false) {
      const again = await runSchemPipeline({ ...input, accessMargin: false }, onProgress);
      if (scalePlan && again.mcpack) again.mcpack.scale = scalePlan;
      again.mcpack?.warnings?.push(`Access margin: the grid was widened ${doorStairMargin.x0}/${doorStairMargin.x1} blocks at its low/high x and ${doorStairMargin.z0}/${doorStairMargin.z1} at its low/high z for a door hung over the ground, but no access stair used it; exported without it (a one-block border margin stays where a border step needs one).`);
      return again;
    }
    // The seat census: every place the source sits a figure, and what the pack made of it.
    let seatCensus: SeatCensus | undefined;
    if (census.source) {
      const { findSeatPlaces, takeSeatCensus, describeSeatCensus } = await import('./seat-census.js');
      seatCensus = takeSeatCensus(findSeatPlaces(census.source.bricks, census.source.meshes), { vehicles: pack.vehicleSeats, sceneSeats: census.sceneSeats, owners: census.owners });
      if (seatCensus.rows.length) warnings.push(describeSeatCensus(label, seatCensus));
    }
    return { grid, bytes: pack.bytes, nonAir, lights, shapes: shapeStats, elements: elementStats, detailMaterials: detailStats, mcpack: { functionCommand: pack.functionCommand, tileCount: pack.tileCount, unmapped: [], warnings: [...warnings, ...pack.warnings], components: pack.components.map(c => `${c.label} (${c.kind})`), provenance: pack.provenance, ...(access ? { access } : {}), ...(seatCensus ? { seatCensus } : {}), ...(pack.mounts ? { mounts: pack.mounts } : {}), ...(scalePlan ? { scale: scalePlan } : {}) } };
  }

  if (input.format === 'mcpack') {
    // Bedrock: same grid, different (little-endian, per-tile) encoder.
    const { buildMcpack } = await import('./mcpack.js');
    const { bedrockExportNotes } = await import('./bedrock-export-notes.js');
    const pack = await buildMcpack(grid, {
      stem: input.packStem ?? 'model',
      ...(input.packLabel ? { label: input.packLabel } : {}),
      ...packProvenanceFields(input),
      onProgress,
    });
    return {
      grid, bytes: pack.bytes, nonAir, lights, lightFill,
      shapes: shapeStats, elements: elementStats, detailMaterials: detailStats,
      mcpack: {
        functionCommand: pack.functionCommand,
        tileCount: pack.tiles.length,
        unmapped: pack.unmapped,
        warnings: bedrockExportNotes(grid),
        provenance: pack.provenance,
      },
    };
  }

  if (input.format === 'display') {
    const { buildDisplayEntitiesFunction, ldrawToDisplayEntities } = await import('./display-entities.js');
    onProgress('generating Java block_display entities');
    const tag = (input.packStem ?? 'craftmatic_model').replace(/[^a-zA-Z0-9_]/g, '_');
    const res = input.source.kind === 'bricks' && input.source.bricks.length > 0
      ? ldrawToDisplayEntities(input.source.bricks, { tag })
      : buildDisplayEntitiesFunction(grid, { tag });
    return {
      grid,
      bytes: new TextEncoder().encode(res.mcfunction),
      nonAir,
      lights,
      lightFill,
      shapes: shapeStats,
      elements: elementStats,
      detailMaterials: detailStats,
      mcpack: {
        functionCommand: res.spawnCommand,
        tileCount: res.boxCount,
        unmapped: [],
        warnings: [],
      },
    };
  }

  if (input.format !== 'schem' && input.format !== 'litematic') throw new Error(`Unsupported export format: ${input.format}`);
  onProgress(input.format === 'schem' ? 'writing NBT' : 'writing Litematica NBT');
  const bytes = input.format === 'schem' ? encodeSchemBytes(grid) : encodeLitematicBytes(grid);
  return { grid, bytes, nonAir, lights, lightFill, shapes: shapeStats, elements: elementStats, detailMaterials: detailStats };
}

/** Moved to `grid-margin.ts`, shared with the add-on builder; re-exported for existing callers. */
export { padGridXZ };

/** Keep separately voxelized assemblies in the original model's coordinate frame. */
export function alignVoxelGrid(source: BlockGrid, from: NonNullable<VoxelizeResult['gridOrigin']>,
  to: NonNullable<VoxelizeResult['gridOrigin']>, bounds: BlockGrid): BlockGrid {
  const result = new BlockGrid(bounds.width, bounds.height, bounds.length);
  for (let y = 0; y < source.height; y++) for (let z = 0; z < source.length; z++) for (let x = 0; x < source.width; x++) {
    const state = source.get(x, y, z);
    if (state === 'minecraft:air') continue;
    const px = Math.round((from.x + x / from.scale - to.x) * to.scale);
    const py = Math.round((from.y + y / from.scale - to.y) * to.scale);
    const pz = Math.round((from.z + z / from.scale - to.z) * to.scale);
    if (px >= 0 && py >= 0 && pz >= 0 && px < result.width && py < result.height && pz < result.length) result.set(px, py, pz, state);
  }
  return result;
}

/**
 * The add-on scale planned with the model's part meshes (`addonScaleChoice: 'auto'`, audit A-01): the bricks and
 * title decide first (a minifig, a microfigure, railway track); only when they leave a display vehicle or nothing
 * is the geometry asked for the vehicle the model is (`modelVehicleFromGeometry`, the call the vehicle discovery
 * makes too). Returns the meshes it resolved so the add-on stages need not resolve them again.
 */
async function planScaleFromGeometry(input: SchemWorkerInput, bricks: ParsedBrick[]): Promise<{ plan: AddonScalePlan; early?: { provider: import('./ldraw-part-geometry.js').PartGeometryProvider; meshes: Map<string, LdrawPartMesh | null> } }> {
  const { planAddonScale } = await import('./addon-scale.js');
  const label = input.byomHints?.title ?? input.packLabel ?? input.packStem ?? 'Imported build';
  const first = planAddonScale(bricks, 'auto', label, input);
  if ((first.cue !== 'none' && first.cue !== 'vehicle') || (input.vehicleMode ?? 'auto') !== 'auto') return { plan: first };
  const { createPartGeometryProvider } = await import('./ldraw-part-geometry.js');
  const { classifyVehicleKind, isSceneryLabel, isWholeVehicleLabel } = await import('./playable-components.js');
  const { modelVehicleFromGeometry } = await import('./scene-vehicles.js');
  const provider = createPartGeometryProvider();
  const meshes = new Map<string, LdrawPartMesh | null>();
  await Promise.all([...new Set(bricks.map(b => b.part))].map(async part => { meshes.set(part, await provider.getPartMesh(part)); }));
  const heuristics = labelHeuristicsAllowed(input);
  const titledKind = heuristics && isWholeVehicleLabel(label) ? classifyVehicleKind(label, 'auto') : null;
  const vehicle = modelVehicleFromGeometry(bricks, meshes, titledKind, heuristics && isSceneryLabel(label));
  return { plan: vehicle ? planAddonScale(bricks, 'auto', label, input, vehicle) : first, early: { provider, meshes } };
}
