import { BlockGrid } from '@craft/schem/types.js';
import { isGridMargin, marginToHold, padGridXZ, type GridMargin } from './grid-margin.js';
import { getBlockColor } from '@craft/blocks/colors.js';
import { createZip } from './zip-utils.js';
import { deterministicUuid, packIdentity, PACK_NAMESPACE, toBedrockIdentifier } from './mcpack.js';
import { currentPipelineStamp, packDisplayName, packProvenance, packVersionAt, provenanceSentence, unstampedPipeline, type PackProvenance, type PipelineStamp, type SourceProvenance } from './pipeline-version.js';
import { packIconPng } from './marketplace/pack-icon.js';
import { applyLangOverrides, labelHeuristicsAllowed, resolvePackFlags, type PackProfile } from './pack-profile.js';
import { compactColliderPalette, colliderStateNames, type ColliderStateEncoding } from './collider-form.js';
import { BRICK_BLOCK_COLOURS, BRICK_BLOCK_KINDS, brickBlockDefinition, brickBlockId, brickBlockPalette, brickBlockLangLines, brickBlockTextureFiles, brickBlockTextures, plateGeometry } from './marketplace/blocks.js';
import { BEDROCK_MAX_TILE, encodeMcstructureTile, planStructureTiles } from './mcstructure-encode.js';
import type { PlayableKind, VehicleFacing, VehicleMode } from './playable-components.js';
import { classifyVehicleKind, isWholeVehicleLabel } from './playable-components.js';
import type { PlacementDetail } from '../brickgen/levels/levels.js';
import { boardPointsOf, buildPlacementPackAssets, colliderSourceCells, encodeColliderRuns, geometryEntityBoxes, geometryHitBox, hitTestAtSize, placementAlias, SIZE_EVENT_PREFIX, SIZE_STEPS, sizeHitBox, visibleBoundsFor, treadInputs, withColliderTreadsAsync, withSizeGroups, type CarveSource, type HitTestBox, type PlacementActor, type PlacementColliders, type ShellMigration } from './bedrock-placement-pack.js';
import { companionSeatDrop, FLYER, flyerScript, flyerSeatTop, type FlyerRuntimeConfig } from './bedrock-flyer.js';
import type { CanonMount } from './set-canon.js';
import { buildPreviewGhost, type PreviewComponentPlacement } from './bedrock-preview-entity.js';
import { CONCRETE_COLORS, encodePngRgba, generateStudBlockPng, generateEntityLegoAtlasPng } from './lego-resource-pack.js';
import type { ParsedBrick } from './ldraw-parser.js';
import { compileLdrawEntityGeometry, ldrawToRenderRotation, unlevelPoint, type CompileLdrawEntityOptions, type CompiledLdrawGeometry, type EntityExtra, type EntityKind, type LegoGeometryDiagnostics } from './ldraw-entity-compiler.js';
import { BEDROCK_UNITS_PER_LDU, LDU_PER_BLOCK } from './lego-scale.js';
import { helmSeatPlan, passengerHeld, passengerSurface, renderSeatToEntity, riderVisibleSizes, roofMap, surfaceOnTop, RIDE_ON_TOP_BELOW, ROOF_SEAT_BELOW_SURFACE, RIDER_EYE_ABOVE_SEAT, seatAtOnTop, type RoofMap, type SeatPlan } from './cockpit-seat.js';
import type { VehicleSeatReport } from './seat-census.js';
import { normaliseYaw, sceneGridPoint, yawForFacing, type AccessScaleRecommendation, type SceneGridFrame } from './bedrock-scene-actors.js';
import { ScaledColliderGrid, fineReachColumns, walkScaledColliders, type DoorApproach, type FineReachColumns, type SourceCell } from './bedrock-collider-scale.js';
import { doorStacks } from './interactivity-stage.js';
import type { ModelBox } from './collider-carve.js';
import { MINIDOLL_CLIENT_ANIMATIONS, MINIFIG_ANIMATIONS, MINIFIG_BONES, MINIFIG_CLIENT_ANIMATIONS, figureClientAnimations } from './minifig-rig.js';
import { minifigFromSpec } from './minifig-rig.js';
import { CREATURE_FAMILY, creatureClientAnimations, creatureFigureTuning, type AssembledCreature } from './creature-rig.js';
import { creatorFigureBehavior, minifigWandScript } from './bedrock-minifig-wand.js';
import { MAX_PRINT_LAYERS, MINIFIG_CREATOR_COLOURS, POSE_PROPERTY, type MinifigLibrarySpec, type MinifigCreatorConfig, type CreatorSlot } from './minifig-creator-types.js';
import { CREATOR_POSES, creatorPoseAnimations, ldrawColourName } from './minifig-creator.js';
import { isTrackPart } from './coaster-track.js';
import { coasterRestingPoses, firstRestingPoses, liftCarRestingPoses, separateEntitiesFromNeighbours } from './cross-entity-coplanar.js';
import { isShellEntityId, COLLIDER_BLOCK_ID, COLLIDER_BLOCK_IDS, COLLIDER_BLOCKS_JSON, COLLIDER_TERRAIN_TEXTURE, LEGO_SHELL_QUALITY, SHELL_FRAME, STATIC_SHELL_CULL_MAX_SCALE, buildColliderGrid, colliderBlockDefinition, colliderBlockFile, shellBehavior, shellLatticeFor, splitStaticShell, type ShellCell, type ColliderSourceBox } from './bedrock-building-shell.js';
import { CLEARANCE_REFUSALS, applyColliderClearance, type ClearanceReport, type DoorwayRescue, type GridBox } from './collider-clearance.js';
import type { NoseDirection } from './vehicle-facing.js';
import type { Vec3 } from './ldraw-part-geometry.js';
import { generateLegoMaterialSwatch, legoMaterialSwatchName } from './ldraw-entity-atlas.js';
import { MATERIAL_PBR, resolveLdrawEntityMaterial, type LdrawEntityMaterial } from './ldraw-entity-materials.js';
import { ACTOR_DRAW_CEILING_BLOCKS, buildLodHull, DEFAULT_HULL_CELL_BLOCKS, LOD_CULL_MARGIN_BLOCKS, LOD_LARGEST_SIZE_FACTOR, LOD_EMPTY_GEOMETRY, LOD_EMPTY_GEOMETRY_ID, MIN_LOD_NEAREST_CUBE_BLOCKS, planLodSwitch, RENDER_CULL_BLOCKS_PER_UNIT, RENDER_CULL_MIN_UNITS, type CollisionBox, type LodHullInput } from './bedrock-lod-hull.js';
import type { PartGeometryProvider } from './ldraw-part-geometry.js';
import { resolveEntityQuality, type LegoEntityQuality, type LegoEntityQualityName } from './ldraw-part-prototype.js';
import { buildCoasterTrackPack, type TrackPackOptions } from './coaster-pack.js';
import type { GeneratedCoaster } from './coaster-design.js';
import { buildCoasterRideAssets, coasterDiagnostics, coasterParkedCarPoses, coasterRuntimeConfig, type CoasterRideAssets, type CoasterRoute } from './bedrock-coaster.js';
import { RIDE, ridesScript, type RideKind, type RideRuntimeConfig } from './bedrock-rides.js';
import { FUNFAIR } from './rides/funfair-physics.js';
import { funfairScript, type FunfairRuntimeConfig } from './rides/funfair-runtime.js';
import type { FunfairKind } from './rides/funfair-detect.js';
import { HOP, HOP_TAGS, hopKitConfig, hopRuntimeConfig, hopScript, type HopSource, type HopVacate } from './bedrock-ride-hop.js';
import { BALL_INITIALIZE, BALL_PRE_ANIMATION, PINBALL_ZONE_TEXTURE, pressFlashOverlay, ballAnimation, ballProperties, buttonPressAnimation, consoleAssets, consoleHideAnimation, pressProperties, flipperAnimation, flipperProperties, pinballPropBehavior, pinballRuntimeConfig, pinballScript, pinballZoneTexture, plungerAnimation, plungerProperties, zoneAssets, PINBALL_INTERACT_TEXT, type PinballPlan, type PinballRuntimeConfig } from './bedrock-pinball.js';
import { bedrockJsonText } from './bedrock-json.js';
import { DIMENSIONAL_SHIFT, VEHICLE_SOUNDS, BOARD, BOARD_OWNER_PROPERTY, BOARD_POINTS_PROPERTY, BOAT, PLACEMENT_TAG_PREFIX, CAR, FLIGHT, FLIGHT_INPUT_EVENT, FLIGHT_PROPS, FOOTPRINT, HEADLIGHTS, HOVER, HOVER_WORDS, MOVE, VEHICLE_DYNAMIC, VEHICLE_EGRESS, VEHICLE_TELEMETRY_EVENT, flightProperties, scriptedVehicleScript, vehicleClientAnimation, vehicleMotionOf, type ScriptedVehicleConfig, type ScriptedVehicleType, type VehicleMotion } from './bedrock-vehicle.js';
import { RIDE_OWNER_PROPERTY, VEHICLE_PART, bodyPivotOf, closesWhenMoving, pickVehiclePart, sourceToEntityBlocks, type VehiclePartParams, type VehicleSlideRuntime, vehiclePartAnimation, vehiclePartBoxes, vehiclePartProperties, vehiclePartProperty, type VehiclePartRuntime, type VehiclePartSpec } from './vehicle-parts.js';
import { COLLIDER_KIT, ESCAPE_OPTIONS } from './collider-form.js';
import { doorwayWalkSummary } from './interactive-walk.js';
import { COCKPIT_CLIENT_LAGS, FREE_LOOK, NATIVE_HEADING_PROPERTY, NATIVE_STEER, cockpitCamera, cockpitLagFor, type CockpitClientLag, freeLookStart, freeLookStep, nativeSteerStart, nativeSteerStep, type FreeLookParams, type NativeSteerParams } from './vehicle-free-look.js';
import { CAMERA_OWNER_TAG, CAMERA_SWEEP_TICKS, releaseOrphanCameras } from './camera-release.js';
import { shareScriptWorld } from './player-roster.js';
import { cellSpanLookup, colliderStandingTops, figureLifeScript, FIGURE_TUNING, fineReachFloors, lineUpGroundSpot, planLineUpSpawns, resolveFigureSpawn, seatTapConfig, separateFigureSpawns, type FigureSpawn, type FigureTuning, type SpanLookup } from './bedrock-figure-life.js';
import { MECHANISM, MECHANISM_FAMILY, mechanismAnimation, mechanismBehavior, mechanismHitBox, mechanismLangLines, mechanismRig, mechanismsScript, sweptPoints, widenVisibleBounds, type CrankTrain, type CrankTrainReport, type MechanismRuntimeConfig } from './bedrock-mechanism.js';
import { INTERACTIVE_FAMILY, INTERACTIVE_PROPERTY, OPEN_DEG, PASSAGE_KINDS, SWING_SECONDS, interactiveAnimation, interactiveBehavior, interactiveLangLines, interactiveRig, interactiveRuntimeItem, interactivesScript, interactiveHitboxes, interactiveNoun, separateHitboxes, SEAT_HIT_BOX, INTERACTIVE_TURN_PROPERTY, INTERACTIVE_SIZE_PROPERTY, type InteractiveHitboxes, linkSharedDoorways, pairDoubleDoors, planInteractiveColliders, accessAvoidCells, captureDoorwayNeighbours, type InteractiveColliderPlan, INTERACTIVE_REACH_NOTE, type InteractiveRuntimeConfig, type InteractiveRuntimeItem, type SceneInteractive } from './bedrock-interactives.js';
declare const world: any;
declare const system: any;
declare const ModalFormData: any;
export interface PlayableGridComponent {
    id: string;
    label: string;
    kind: PlayableKind;
    grid: BlockGrid;
    provenance: string;
    /** Found standing in a scene: the compiler keeps the loose props its cluster carries. */
    fromScene?: boolean;
    /** Convert this independently voxelized grid back to stationary-scene blocks. */
    sceneScale?: number;
    /** Longitudinal source axis; its sign is intentionally not inferred. */
    longitudinalAxis?: 'x' | 'z';
    forwardDirection?: Exclude<VehicleFacing, 'auto'>;
    seatAnchor?: { x: number; y: number; z: number };
    /** Explicit motion class (a creator hint, byom/hints.ts): wins over the label's hover / rotor words. */
    motion?: VehicleMotion;
    /** Explicit seat layout for this component (a creator hint); absent: `options.seatCount`. */
    seatCount?: number;
    /** Furniture and beds in it that ride as passenger seats (`CompileLdrawEntityOptions.extraSeatBricks`, audit A-02). */
    extraSeatBricks?: ParsedBrick[];
    /** The doors, lids and cupboards it carries, as bones of its own geometry (vehicle-parts.ts, audit A-02). */
    vehicleParts?: VehiclePartSpec[];
    /** The slides it carries (LDraw, source frame): ridden while it is parked (vehicle-parts.ts `VehicleSlideRuntime`). */
    vehicleSlides?: Array<{ part: string; pathLdu: Array<[number, number, number]>; boxLdu: { min: [number, number, number]; max: [number, number, number] } }>;
    /** Spawn center in the stationary model's block coordinates. */
    x?: number;
    y?: number;
    z?: number;
    bricks?: ParsedBrick[];
}
export interface PlayableScreenAnchor {
    id: string;
    label: string;
    x: number;
    y: number;
    z: number;
}
export interface PlayableAddonOptions {
    stem: string;
    label?: string;
    vehicleMode?: VehicleMode;
    /** Override ambiguous source orientation; auto uses verified metadata or the measured long axis. */
    vehicleFacing?: VehicleFacing;
    /** Number of passenger seats (1 for single driver, 2+ for co-pilot/passengers). Defaults to 1. */
    seatCount?: number;
    /** Exact, separately voxelized source components. Required for a vehicle embedded in a larger build. */
    components?: PlayableGridComponent[];
    screens?: PlayableScreenAnchor[];
    maxTile?: {
        x: number;
        y: number;
        z: number;
    };
    onProgress?: (phase: string, pct?: number) => void;
    /** Part geometry source for brick components; defaults to the shared `.dat` cache. */
    partGeometry?: PartGeometryProvider;
    /** Cuboid budget profile for brick components (default balanced). */
    entityQuality?: LegoEntityQualityName;
    /** Emit Vibrant Visuals texture sets (MER + normal) for brick components. Default true. */
    pbr?: boolean;
    /**
     * Ground-vehicle chase camera: `orbit` (follow_orbit, look input orbits the
     * camera) or `boom` (fixed_boom, camera stays on the vehicle's tail). Both
     * presets ship in the pack; this picks the one the runtime applies.
     */
    cameraStyle?: VehicleCameraStyle;
    /**
     * Ship ONLY the primary vehicle of each component. Off (the default), the
     * separate objects the compiler finds beside it - figures standing on the
     * display base, a service cart, a second vehicle - are exported as their
     * own entities and placed where the source put them: figures wander as
     * minifig NPCs, a wheeled object is rideable, a wheel-less one is a prop.
     */
    mainVehicleOnly?: boolean;
    /**
     * Figures found in the scenery (bedrock-scene-actors.ts), in grid
     * coordinates: each becomes a wandering minifig NPC; one with a `seatIndex`
     * spawns riding that seat; one with a `mountIndex` is the companion of that
     * mount in `mounts` and spawns riding its orbit seat (never a walker). One with a `creature` is a brick-built
     * creature (FIG-09, creature-rig.ts): it compiles on its own rig and walks on its own gait.
     */
    /**
     * `lineUp`: the figure stood in the source's box-art line-up on no part beside the model (`isLineUpFigure`,
     * FIG-13); it spawns on the model's reachable floors (`planLineUpSpawns`), not where the source put it.
     */
    figures?: Array<{ bricks: ParsedBrick[]; x: number; y: number; z: number; facingLdu: [number, number]; seatIndex?: number; mountIndex?: number; creature?: AssembledCreature; lineUp?: true }>;
    /** Free seats in the scenery, in grid coordinates: each gets an invisible rideable seat entity. */
    seats?: Array<{ x: number; y: number; z: number; yaw: number; label: string }>;
    /** Continuous measured 3D track routes; open routes safely reverse at their ends. */
    coasterRoutes?: CoasterRoute[];
    /**
     * The rails of a GENERATED coaster (`coaster-pack.ts`, WP-C02): the design the route in `coasterRoutes` came from,
     * built into lattice-chunk entities and their placement actors. Absent for every source model (their track is in the shell).
     */
    coasterTrack?: Pick<TrackPackOptions, 'car' | 'profile' | 'marginB' | 'groundB'> & { gen: GeneratedCoaster };
    /** A LEGO pinball machine read from the model (bedrock-pinball.ts): flippers, ball and console become a playable game. */
    pinball?: { plan: PinballPlan; frame: SceneGridFrame };
    /**
     * Slides and lifts (bedrock-rides.ts), in grid coordinates: a ride seat at
     * each start, a lift's car compiled from its own bricks on `frame`, and
     * `scripts/rides.js`.
     */
    rides?: { frame: SceneGridFrame; items: Array<{ kind: RideKind; label: string; path: Array<[number, number, number]>; exits?: Array<[number, number, number]>; startStop?: number; carBricks?: ParsedBrick[] }> };
    /**
     * Drop towers and sky swings (rides/funfair-detect.ts), in grid coordinates: one seat per rider, each with its
     * own path (foot, top, axis at the top) and exit, the ring compiled from its own bricks on `frame`, and
     * `scripts/rides-funfair.js` (a module of its own, so a pack without them is unchanged).
     */
    funfair?: { frame: SceneGridFrame; items: Array<{ kind: FunfairKind; label: string; seats: Array<{ path: Array<[number, number, number]>; exit: [number, number, number] }>; carBricks: ParsedBrick[] }> };
    /**
     * Flyer mounts the set's canon names (set-canon.ts) and the detector found
     * (bedrock-flyer.ts `findMounts`), in grid coordinates: each becomes a
     * rideable `flyer` vehicle the player summons by tapping its figure, and -
     * with a companion - an orbit ride (`scripts/rides.js`, kind `orbit`) that
     * carries that figure on the mount's own entity round `path`.
     */
    mounts?: { frame: SceneGridFrame; items: PlayableMount[] };
    /** Canon mounts the detector did NOT find: reported in the warnings and the diagnostics, never silent. */
    mountsMissing?: Array<{ style: string; label: string; reason: string }>;
    /**
     * Brick-accurate building: the scenery's placements (figures and door
     * leaves already taken out) compiled as one static entity over invisible
     * colliders (bedrock-building-shell.ts). `frame` is the voxelizer's grid
     * origin the scenery grid was built with.
     */
    shell?: { bricks: ParsedBrick[]; frame: SceneGridFrame };
    /**
     * The model's moving parts (bedrock-interactives.ts): doors, gates and
     * hatches that open and let the player through, windows and cupboards
     * that open, levers and turnables. Each ships as its own hinged entity on
     * the shell's frame; doorways are cut into the shell's colliders and their
     * closed cells are laid by `scripts/interactives.js`. Needs `shell`.
     */
    interactives?: { items: SceneInteractive[]; frame: SceneGridFrame };
    /** The interactivity stage's per-set report (engine/interactivity-stage.ts), written whole into `craftmatic-diagnostics.json`. */
    interactivityReport?: import('./interactivity-stage.js').InteractivityReport;
    /**
     * A crank-train mechanism (bedrock-mechanism.ts, IX-06): its moving placements become ONE entity whose nested
     * stages (spin, slide, turn) the client animates, driven by `scripts/mechanisms.js`. Needs `shell` (its fixed
     * half stays there).
     */
    mechanism?: { train: CrankTrain; frame: SceneGridFrame };
    /** Exact source door leaves rendered only below their vanilla-door size threshold. */
    leafActors?: Array<{ bricks: ParsedBrick[]; frame: SceneGridFrame; maxSizeExclusive: number; doorCandidateIndex: number; hideAt100: boolean }>;
    /**
     * Model scale as a multiplier of the minifig scale (engine/addon-scale.ts),
     * default 1. Every brick-compiled entity is authored at
     * `BEDROCK_UNITS_PER_LDU × modelScale` and the figures beside a vehicle are
     * placed at `LDU_PER_BLOCK / modelScale` LDU per block, so they agree with
     * a block grid voxelized at that cell. FIGURES are the exception: their
     * geometry is compiled at `figureModelScale(modelScale)`, never above 1×,
     * so a minifig stays player height in a 2× or 4× export (their POSITIONS
     * still follow the model, so they stand where the source put them).
     */
    modelScale?: number;
    /**
     * Distance level of detail for the brick-compiled shell and vehicle
     * entities: `none` (the default) ships the full model only, `hull` adds a
     * per-colour surface hull (`bedrock-lod-hull.ts`) and switches to it past
     * `lodDistance`.
     *
     * OFF BY DEFAULT ON PURPOSE. The hull is RESIDENT memory on top of the full
     * model (2.5-8 % of an entity's cuboids over the golden packs), the memory
     * ceiling is definition-side (`DEVICE_CUBOID_BUDGET`), and the frame-time
     * win at distance has not yet been measured on a device. Nothing shipped
     * changes byte-for-byte while this is `none`.
     */
    lod?: LodMode;
    /**
     * Camera distance, in blocks, from the NEAREST CUBE of an LOD entity past
     * which it may switch to its hull (default `DEFAULT_LOD_DISTANCE`).
     *
     * Mojang's Molang docs list `query.distance_from_camera` without a unit and
     * do not say whether a render controller's `geometry` field evaluates it.
     * The 2026-09-19 Pixel 8 Pro round settled both: it is evaluated, in blocks,
     * and it measures to the entity's ROOT (`output/device-919/lod/LOD-RESULT.md`).
     * A shell's root is above the model (`originAboveModel`), so 10303's ground
     * track is 45 blocks from it and 68.7 % of the model's skin was past the
     * old bare threshold of 32 — the hull drew for a camera standing at the
     * tracks (user report 2026-09-21). Each entity's controllers therefore
     * switch at `lodDistance + hull.radiusBlocks`, its reach from the root,
     * which puts the camera at least `lodDistance` from every cube — capped
     * under the actor's own render cull (`planLodSwitch`), or the hull is
     * dropped: an entity whose collision box culls it at 64 blocks cannot
     * show a hull switched at 146 (10303, the same day). Set explicitly, the
     * value is honoured as asked and only reported when unreachable.
     */
    lodDistance?: number;
    /**
     * Keep a model's TRACK (every routed coaster/train mould, `isTrackPart`)
     * at this grain or finer, over the shell's cuboid budget (FID-02). Unset,
     * the budget decides like any other part: 10303's curved track then ships
     * at 4 LDU. 2 is the smooth variant; the extra cuboids are reported in the
     * shell's `grainPlan.pinnedExtraCuboids` and the build's warnings.
     */
    trackGrainLdu?: number;
    /**
     * Experimental override for a figure NPC's `minecraft:collision_box.height`
     * (default: computed from the figure's own geometry, clamped to 1.0-1.8
     * blocks — see `figureBehavior`). Added for the chalet "figures do not
     * roam" investigation (`TASKS-BEDROCK-ADDON.md`): 6 of 7 chalet figures
     * never moved under a ~2.25-block ceiling; the working hypothesis is that
     * mob navigation needs two full air cells above a walkable block, which a
     * 1.8-tall box cannot fit under that ceiling. Unlike the normal clamp,
     * this bypasses it entirely so an experiment can go below 1.0.
     */
    figureCollisionHeight?: number;
    /** Compiled minifig creator library. Mini-dolls are rejected until their rig is measured. */
    minifigCreator?: MinifigLibrarySpec;
    /** Optional placement warning computed from semantic door geometry. */
    interactionNote?: string;
    /**
     * The measured size at which a player can walk through this model
     * (`recommendAccessScale`, run by schem-pipeline.ts over the scene's
     * meshes). It is written whole into `craftmatic-diagnostics.json` and its
     * step + reason go to the Brick Wand, which NAMES the step and never
     * applies it: no export changes size on its own.
     */
    access?: AccessScaleRecommendation;
    /** A landmark's detail level and suggested size, for the Brick Wand (`PlacementPackSpec.detail`). */
    detail?: PlacementDetail;
    /**
     * The model is a landmark meant to be shown at 400 % (set-canon.ts `landmark`, read by schem-pipeline.ts): its
     * shell is split on the landmark lattice (`shellLatticeFor`), as is every pack with a `detail` level. Absent:
     * the standard 13-block lattice, byte for byte as before.
     */
    landmark?: boolean;
    /**
     * How far (blocks) schem-pipeline.ts widened the grid past the model on
     * each horizontal side so an access stair from a raised door can run out
     * past its edge (`accessMarginFor`); reported in the diagnostics.
     */
    accessMargin?: { x0: number; x1: number; z0: number; z1: number };
    /**
     * The walk-through measurement's reached floors at the pack's own 100 % (`SceneAccessMeasurement.reachedFloorsLdu`,
     * LDraw x, y, z triples in the shell's source frame): the tread planner admits a rise the 1-block collider grid
     * reads over the jump where this fine walk stood on its top (bedrock-collider-scale.ts `fineReachColumns`, SCALE-06).
     */
    accessReachLdu?: Float64Array;
    /**
     * Internal, tests only: `false` skips the collider tread planner (no `craftmatic-treads.json`, no tread runs in
     * the placement script). A shipped pack always plans its treads; a test that judges another stage (the vehicle
     * goldens) sets it so a building it happens to carry does not cost minutes of planning (VEH-24: 7140's fuel cart
     * became a building and its tread plan at the goldens' 1-stud cells took ~110 s per export).
     */
    colliderTreads?: false;
    /** Existing invisible seat type exposed to the brick-wand manual chair placer. */
    manualSeatTypeId?: string;
    /** Small semantic LDraw doors that the placement wand may offer as interactive vanilla doors. */
    /** Grid cells the door pass opened (`applySceneDoors`), kept open by the shell's colliders. */
    colliderKeepClear?: ReadonlySet<number>;
    /**
     * Pull the shell's colliders back to its own geometry where it is certain
     * (collider-clearance.ts; default on). Off only to measure a pack as it
     * was before clearance.
     */
    colliderClearance?: boolean;
    runtimeDoorCandidates?: Array<{ x: number; y: number; z: number; requiredSize: number; lower: { id: string; states: Record<string, string | number | boolean> }; upper: { id: string; states: Record<string, string | number | boolean> } }>;
    /**
     * The export pipeline's identity (pipeline-version.ts): shown in both pack
     * NAMES and written in full to `craftmatic-provenance.json`. Defaults to the
     * stamp the Vite build injected (`unstamped` under vitest / a bare import);
     * a CLI passes the one it computed from its working tree.
     */
    pipelineStamp?: PipelineStamp;
    /**
     * X-02: makes this a release / Marketplace / BYOM pack (frozen ids, semver, injected clock and deflate,
     * release texts, no dev artefacts). Absent = the dev pack, unchanged. See `pack-profile.ts`.
     */
    packProfile?: PackProfile;
    /** The model file the pack was built from, with its sha256/12 (the index's convention). `null` when unknown. */
    source?: SourceProvenance | null;
}
/** `hull`: ship a per-colour surface hull beside the full model and switch to it at `lodDistance`. */
export type LodMode = 'none' | 'hull';

/** One flyer mount as the pipeline hands it over (bedrock-flyer.ts `SceneMount`, in grid coordinates). */
export interface PlayableMount {
    canon: CanonMount;
    /** The mount's own placements. */
    bricks: ParsedBrick[];
    /** The figure standing on it (also in `figures` with this mount's `mountIndex`); absent: nobody rides it in the source. */
    figure?: { bricks: ParsedBrick[]; facingLdu: [number, number] };
    /** The centre of the mount's top surface, grid coordinates. */
    top: [number, number, number];
    /** The companion's closed orbit, grid coordinates (bedrock-flyer.ts `orbitPathLdu`); empty without a companion. */
    path: Array<[number, number, number]>;
    /** Parts in the style's colour family, over all its parts. */
    colourShare: number;
}

/** What the export made of the set's canon mounts (`craftmatic-diagnostics.json` `mounts`, `PlayableAddonResult.mounts`). */
export interface MountReport {
    found: Array<{ style: string; label: string; parts: number; colourShare: number; flyer: string; companion?: string; orbitPoints?: number }>;
    missing: Array<{ style: string; label: string; reason: string }>;
}
/**
 * Default camera-to-nearest-cube distance, in blocks, past which the hull may
 * take over (`PlayableAddonOptions.lodDistance`). The controllers add each
 * entity's reach from its root on top of this.
 *
 * 96, up from 32 (2026-09-21): the hull is a 1-block voxelisation and must only
 * replace detail the viewer cannot resolve. Bedrock's default FOV is 70° over
 * the screen height, so a block at distance D covers H / (2·tan 35°·D) px: on
 * the Pixel 8 Pro's 1344-px-tall landscape screen that is 960 / D. At 32 a
 * hull cell was 30 px and a brick face (20 LDU = 0.375 block at minifig scale)
 * 11 px — brick detail in plain sight was swapped for 30-px voxels. At 96 a
 * hull cell is 10 px and a brick face 3.75 px, under the ~4 px at which brick
 * edges stop resolving on that screen.
 *
 * This is the distance the pack ASKS for. Whether an entity can honour it is
 * decided per entity by `planLodSwitch`: the client stops drawing an actor at
 * a distance set by its `minecraft:collision_box` (a 0.1-box shell at ~64
 * blocks from its root — 10303 vanished between the 60- and 70-block camera
 * stops on 2026-09-21), and the hull is the same actor, so a switch past that
 * cull is never reached. The "drawn at 128 blocks" of the 09-19 round was the
 * Milano, a vehicle with a metre-scale box. `--lod-distance` sets an explicit
 * distance that is honoured as asked, for the device A/B.
 */
export const DEFAULT_LOD_DISTANCE = 96;
export type VehicleCameraStyle = 'orbit' | 'boom';
export interface PlayableAddonResult {
    bytes: Uint8Array;
    functionCommand: string;
    tileCount: number;
    components: Array<{
        id: string;
        label: string;
        kind: PlayableKind | 'screen' | 'figure' | 'prop' | 'seat' | 'shell';
        provenance: string;
    }>;
    warnings: string[];
    /**
     * Whether an access stair was laid in the margin `options.accessMargin`
     * widened the grid by (absent without a margin): schem-pipeline.ts exports
     * again without the margin when none was, so a model keeps its footprint.
     */
    accessMarginUsed?: boolean;
    /** Geometry diagnostics per brick-compiled entity id (also written into the BP). */
    diagnostics: Record<string, LegoGeometryDiagnostics>;
    /** What built this pack and from which file — the record in `craftmatic-provenance.json`. */
    provenance: PackProvenance;
    /** Every rideable vehicle's seats and the source placements they were read from (the seat census, seat-census.ts). */
    vehicleSeats: VehicleSeatReport[];
    /** The set's canon mounts: what was found and built, and what was not (only when the set has a canon). */
    mounts?: MountReport;
}
const enc = new TextEncoder();
const text = (s: string) => enc.encode(s.endsWith('\n') ? s : `${s}\n`);
/** Pack JSON: `bedrockJsonText` keeps declared float values as float literals. */
const json = (v: unknown) => text(bedrockJsonText(v, 2));

/**
 * The dismount hint of every rideable entity a behaviour pack declares, as
 * `.lang` lines. While a player rides an entity with `minecraft:rideable`,
 * Bedrock shows the translation of `action.hint.exit.<identifier>` (the full
 * `namespace:name`, as vanilla's `action.hint.exit.horse` and CubeCraft's
 * `action.hint.exit.cubecraft:sitting.entity`); with no line for it the RAW
 * key is drawn under the hotbar - the Saga showed
 * `action.hint.exit.craftmatic:hogsmeade_76457_seat` on 76457's Bed and
 * 41732's chairs (device round 2026-09-26a). Read from the emitted behaviour
 * files rather than listed by hand at each call site, so no rideable - seat,
 * bed, car, coaster car, pinball console, a later one - can ship without it.
 */
/**
 * The per-size carve's inputs (collider-carve.ts, SCALE-06) from an export: the collider box list
 * `buildColliderGrid` took, through the same `sceneGridPoint` map, as model blocks at 100 % (each box's eight
 * corners, so the z mirror and the frame's offsets are the grid's own); and the shipped cells the doorway
 * planner, the sills and the guards laid PAST the geometry grid (`geometryRuns`: the grid right after
 * `buildColliderGrid`, before anything else changed it) - nothing is drawn in those, so the carve keeps them.
 * Clearance only trims, so a trimmed cell is not kept.
 */
export function colliderCarveSource(boxes: readonly ColliderSourceBox[], frame: SceneGridFrame, shipped: PlacementColliders, geometryRuns: string): CarveSource {
  const modelBoxes: ModelBox[] = boxes.map(b => {
    const ps = [0, 1].flatMap(i => [0, 1].flatMap(j => [0, 1].map(k => sceneGridPoint(frame, [i ? b.max[0] : b.min[0], j ? b.max[1] : b.min[1], k ? b.max[2] : b.min[2]]))));
    const axis = (q: number): [number, number] => [Math.min(...ps.map(p => p[q]!)), Math.max(...ps.map(p => p[q]!))];
    const [x0, x1] = axis(0), [y0, y1] = axis(1), [z0, z1] = axis(2);
    return [x0, x1, y0, y1, z0, z1] as const;
  });
  /** A cell's vertical extent, sixteenths (a clearance form's boxes, else its lo..hi). */
  const extent = (c: SourceCell): [number, number] => {
    if (!c.v) return [c.lo, c.hi];
    const fb = COLLIDER_KIT.formBoxes(c.v, c.lo, c.hi);
    return [Math.min(...fb.map(q => q[2])), Math.max(...fb.map(q => q[3]))];
  };
  const geometry = new Map<string, [number, number]>(colliderSourceCells({ ...shipped, runs: geometryRuns }).map(c => [`${c.x},${c.y},${c.z}`, extent(c)]));
  const protect = new Set<string>();
  for (const c of colliderSourceCells(shipped)) {
    const key = `${c.x},${c.y},${c.z}`, g = geometry.get(key), e = extent(c);
    // A floor + wall form (kind 1) is clearance's own: its wall may run past the geometry to the block top where no
    // player fits over it or over furniture on a floor (collider-clearance.ts rules 1 and 4), so its TOP proves
    // nothing; the planners lay full cells. Read as laid on purpose, 910004's (12, 4, 1) went uncarved at 400 %
    // and its 4-block column walled Door 5's porch (audit-doors2).
    const clearanceRaised = !!c.v && COLLIDER_KIT.VARIANTS[c.v]!.kind === 1;
    if (!g || e[0] < g[0] || (e[1] > g[1] && !clearanceRaised)) protect.add(key);
  }
  return { boxes: modelBoxes, protect };
}

export function rideableExitHintLines(files: ReadonlyArray<{ name: string; data: Uint8Array }>, bpPrefix: string): string[] {
    const dec = new TextDecoder();
    const lines: string[] = [];
    const seen = new Set<string>();
    for (const f of files) {
        if (!f.name.startsWith(`${bpPrefix}entities/`) || !f.name.endsWith('.json')) continue;
        const src = dec.decode(f.data);
        if (!src.includes('"minecraft:rideable"')) continue;
        const id = (JSON.parse(src) as { 'minecraft:entity'?: { description?: { identifier?: string } } })['minecraft:entity']?.description?.identifier;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        // A seat, a bed and the pinball console are sat on; everything else is ridden.
        const sat = /_seat(_\d+)?$|_bed(_\d+)?$|_chair|_bench|pinball_console$/.test(id);
        lines.push(`action.hint.exit.${id}=${sat ? 'Sneak to stand up' : 'Sneak to get off'}`);
    }
    return lines;
}
/** One event of a block material in the RP's `interactive_sounds.block_sounds` table: a sound name or its settings. */
export type BlockSoundEvent = string | { sound: string; sounds?: string; volume?: number; pitch?: number };
/** A block material's entry in the RP's `interactive_sounds.block_sounds` table (vanilla's shape). */
export interface BlockSoundEntry { events: Record<string, BlockSoundEvent>; pitch: number; volume: number }
/**
 * Vanilla's `interactive_sounds.block_sounds.normal`, VERBATIM: bedrock-samples
 * `resource_pack/sounds.json` (branch `main`, format 1.26.50), fetched
 * 2026-09-29, sha256 `e7a4d319e72c6fed951140f10aea5a311a8b2254bc8dfb8a85221608d2fc4afd`
 * (a copy is `output/fly-sound-ab-0929/vanilla/sounds.json` in the main
 * checkout). Its `fall` event carries both `sound` and `sounds` in vanilla;
 * that quirk is kept on purpose. This is the INTERACTIVE `normal` (step /
 * jump / land / fall), not the top-level `block_sounds.normal` (break / hit /
 * place / ...), which is not written. Re-copy it when vanilla changes this
 * entry (see `flySoundEvents`, TODO(fly-sound)).
 */
export const VANILLA_INTERACTIVE_NORMAL_BLOCK_SOUNDS: Readonly<BlockSoundEntry> = {
    events: {
        default: '',
        fall: { sound: 'fall.stone', sounds: 'fall.stone', volume: 0.4 },
        jump: { sound: 'jump.stone', volume: 0.12 },
        land: { sound: 'land.stone', volume: 0.22 },
        step: { sound: 'step.stone', volume: 0.3 },
    },
    pitch: 1.0,
    volume: 1.0,
};
/** The RP `sounds.json` that `flySoundEvents` writes. */
export interface FlySoundsJson { interactive_sounds: { block_sounds: { normal: BlockSoundEntry } } }
/**
 * The resource pack's `sounds.json` for EVERY pack whose behaviour pack
 * declares an entity: `interactive_sounds.block_sounds.normal` = vanilla's
 * interactive `normal` entry verbatim (`VANILLA_INTERACTIVE_NORMAL_BLOCK_SOUNDS`)
 * plus a silent `fly: ""`. Null only when the pack has no entity file.
 *
 * What it answers: the client logs `[Sound][verbose] No sound found for block
 * type 'normal' and event type 'fly'` for an entity moved through the air -
 * 3,101 lines in one Pixel round, 355 in a minute of flight on the Saga. The
 * source is ANY airborne entity, not only a `can_fly`/`movement.hover` one:
 * with only Goku's orbit placed (a ride car, its seat and a figure, none of
 * which hovers) the Saga logged 45-72/min. The line names the block-MATERIAL
 * table (`normal` is air's material), so the hook is that material's `fly`.
 *
 * MEASURED (Saga, Minecraft 26.52, 2026-09-29/30, `output/fly-sound-ab-0929/saga/_notes.txt`):
 * this entry (variant A) read 0 lines in every window - orbit idle 3 min,
 * standing beside the orbit, 60 s of flight, 3 min mounted idle - against 355
 * in the baseline's 60 s flight. A real silent sound definition named per
 * entity in both `entity_sounds` and `interactive_sounds.entity_sounds`
 * (variant B) read 404 in 60 s of flight: useless. The per-entity
 * `interactive_sounds.entity_sounds.entities.<id>.events.fly: { default: "" }`
 * this function wrote before, and the parrot-style `entity_sounds` `fly: ""`,
 * changed nothing on the Pixel or the Saga; neither is written.
 *
 * TODO(fly-sound): whether a pack's `block_sounds.normal` REPLACES vanilla's
 * entry or MERGES into it per event is unknown (documented nowhere found; the
 * A/B cannot tell the two apart). The entry carries vanilla's events
 * verbatim, so a replace loses nothing TODAY, but it would silently undo a
 * later vanilla change to `normal` for as long as the pack is active. A probe
 * shipping `normal` with ONLY `fly: ""` and listening for footsteps on stone
 * would settle it.
 */
export function flySoundEvents(files: ReadonlyArray<{ name: string; data: Uint8Array }>, bpPrefix: string): FlySoundsJson | null {
    const hasEntity = files.some(f => f.name.startsWith(`${bpPrefix}entities/`) && f.name.endsWith('.json'));
    if (!hasEntity) return null;
    const vanilla = VANILLA_INTERACTIVE_NORMAL_BLOCK_SOUNDS;
    return { interactive_sounds: { block_sounds: { normal: { events: { ...vanilla.events, fly: '' }, pitch: vanilla.pitch, volume: vanilla.volume } } } };
}
/**
 * Geometry serializer: MINIFIED, unlike every other file in the pack.
 *
 * `.geo.json` is 98-99 % of a pack's bytes (71043 ultra: 94.35 MB of 95.11 MB)
 * and pretty-printing costs 5.6-5.8x — 1,704-1,802 bytes per cuboid pretty,
 * about 310 minified. Sixteen test packs occupy 469 MB unpacked on a device;
 * minified they are ~82 MB. That is worth having for download size, for
 * storage and for the unzip on import.
 *
 * THIS DOES NOT REDUCE MINECRAFT'S RUNTIME MEMORY, and nothing here should be
 * "optimised" back on the theory that it would. Decisive A/B measured
 * 2026-09-18 on a Pixel 8 Pro (Bedrock 1.26.51.1): the SAME pack, identical
 * cuboids, shipped pretty (131.7 MB of JSON) and minified (23.0 MB) settled at
 * 947,571 kB vs 951,340 kB of native allocation - 0.4 % apart, the minified
 * one very slightly HIGHER. Retained memory tracks CUBOID COUNT
 * (native heap = 739 MB + 3.08 kB per cuboid), not file bytes. The fix for the
 * out-of-memory crash is fewer cuboids (see `DEVICE_CUBOID_BUDGET`), never
 * smaller files.
 *
 * Everything else in the pack stays pretty: manifests, entity definitions,
 * render controllers and `craftmatic-diagnostics.json` total ~0.15 MB and are
 * meant to be read by a human opening the archive.
 */
const geoJson = (v: unknown) => text(bedrockJsonText(v));
const safe = (s: string) => toBedrockIdentifier(s).slice(0, 48);
/**
 * A Bedrock ENTITY identifier's name part may not begin with a digit: the game
 * rejects the whole definition with "identifier cannot begin with a number"
 * and the entity simply does not exist in world. Measured on the device
 * 2026-09-21 — 10303's ride cart and manual seat never spawned, while the 13
 * entities that happened to carry a prefix were fine. Most LEGO set stems ARE
 * numeric, so every entity id must go through here; the per-kind letter keeps
 * ids distinct and matches what already-shipped packs use.
 */
const entityId = (raw: string, prefix: string) => /^[0-9]/.test(raw) ? `${prefix}_${raw}` : raw;
/**
 * Cuboids a phone can hold across ALL active add-on packs at once. Measured
 * 2026-09-18 on a Pixel 8 Pro (11.83 GB RAM, Bedrock 1.26.51.1): a world loads
 * 9 Ultra packs - 258,972 cuboids summed over the active packs, 1.58 GB
 * settled native heap - and dies on the 10th (281,185 cuboids) with
 * `libc++abi: terminating due to uncaught exception of type St9bad_alloc`
 * then `Fatal signal 6 (SIGABRT)`. That is an in-process OOM, not the
 * low-memory killer. Retained cost fits native heap = 739 MB + 3.08 kB per
 * cuboid and predicted three surviving configurations within 2 %.
 *
 * The ceiling is the CUBOID SUM over every active pack, NOT a pack count and
 * NOT a file size: minifying a pack's JSON moves its settled allocation by
 * 0.4 % (see `geoJson`). `maxModelCubes` caps ONE entity; nothing capped a
 * pack, and one measured pack shipped 82,163 cuboids over 12 entities without
 * a word of warning.
 *
 * Re-measured 2026-09-19 on the same phone with box-UV packs
 * (`output/device-919/ceiling/CEILING.md`): stacking 17 distinct Ultra packs
 * to 487,856 cuboids summed over the active packs loaded and ran at 60 fps
 * (median frame 16.7 ms, three sets placed) with nativePss 2.21 GB and
 * totalPss 2.99 GB - no bad_alloc, no low-memory kill. The slope was
 * 2.4-2.7 kB per cuboid, the on-device confirmation of the box-UV A/B. The run
 * stopped because it ran out of prepared packs, NOT because the device did, so
 * 480,000 is the highest OBSERVED SURVIVAL, not a crash point; the true box-UV
 * ceiling is above it and unmeasured. Only the definition side was exercised
 * (the 14 extra packs were activated, not placed) - the number of cuboids
 * DRAWN at once is a separate limit (~50-100k visible hold 60 fps, ~150k hold
 * 30) that this budget does not express.
 */
export const DEVICE_CUBOID_BUDGET = 480_000;
/** Warn about a pack's size once it is this share of the whole-device budget (fewer than 10 such packs fit). */
const PACK_CUBOID_WARN_SHARE = 0.1;
/** Locale-independent thousands separator, so the warning text is deterministic. */
const grouped = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/**
 * What a pack's cuboid total means for the player's device, in the terms they
 * can act in: the share of `DEVICE_CUBOID_BUDGET` it takes and how many packs
 * this size can be active together. `warning` is set only once the pack is a
 * large enough share for that count to matter — below it, the number is still
 * reported in `craftmatic-diagnostics.json`, never silently dropped.
 */
export function packCuboidBudget(label: string, cuboids: number, entities: number): {
    cuboids: number;
    entities: number;
    deviceCuboidBudget: number;
    shareOfDeviceBudget: number;
    packsThatFitTogether: number;
    warning?: string;
} {
    const share = cuboids / DEVICE_CUBOID_BUDGET;
    const fit = Math.floor(DEVICE_CUBOID_BUDGET / Math.max(1, cuboids));
    const out = {
        cuboids, entities,
        deviceCuboidBudget: DEVICE_CUBOID_BUDGET,
        shareOfDeviceBudget: Math.round(share * 1000) / 1000,
        packsThatFitTogether: fit,
    };
    if (share < PACK_CUBOID_WARN_SHARE) return out;
    const size = `${label}: ${grouped(cuboids)} cuboids across ${entities} entit${entities === 1 ? 'y' : 'ies'} - ${Math.round(share * 100)}% of the ~${grouped(DEVICE_CUBOID_BUDGET)}-cuboid budget a phone has for ALL of its add-on packs together (the highest sum a Pixel 8 Pro has survived with box-UV packs, 487,856 cuboids at 60 fps; the crash point is above it and unmeasured. Drawing many sets at once is a separate limit: ~150,000 visible cuboids hold 30 fps).`;
    // 2nd/3rd/4th…: `fit` is at most 10 here, because the warning needs a 10 % share.
    const nth = fit + 1 === 2 ? '2nd' : fit + 1 === 3 ? '3rd' : `${fit + 1}th`;
    return {
        ...out,
        warning: fit < 1
            ? `${size} This pack alone is past the highest sum a phone has been measured to survive; expect the world to run out of memory while it loads. Export at a lower quality, or split the model.`
            : `${size} About ${fit} pack${fit === 1 ? '' : 's'} this size can be active at once; a ${nth} takes the device past the highest sum measured to survive.`,
    };
}

function previewSamples(grid: BlockGrid, limit: number): Array<{ x: number; y: number; z: number }> {
    if (limit < 1) return [];
    const every = Math.max(1, Math.ceil(grid.countNonAir() / limit)), points = [];
    let seen = 0;
    for (let y = 0; y < grid.height; y++) for (let z = 0; z < grid.length; z++) for (let x = 0; x < grid.width; x++) {
        if (grid.get(x, y, z) !== 'minecraft:air' && seen++ % every === 0 && points.length < limit) points.push({ x: x + .5, y: y + .5, z: z + .5 });
    }
    return points;
}

/**
 * Entity JSON format. `free_camera_controlled` and the seat camera radius need
 * 1.26.30 (the version bedrock-samples' own horse and Happy Ghast declare);
 * the pack's `min_engine_version` is 1.26.40, so nothing older loads it anyway.
 */
export const ENTITY_FORMAT_VERSION = '1.26.30';
/** Aircraft component group that turns Jump into DESCEND (negative vertical velocity), and the events that toggle it. */
export const AIRCRAFT_DESCEND_GROUP = 'craftmatic:descending';
/** Every native speed of a SCRIPTED vehicle (car, hover craft, fixed wing, boat): zero, so only scripts/vehicles.js moves it. */
export const SCRIPTED_NATIVE_SPEED = 0;
/**
 * A rotorcraft's `minecraft:flying_speed`: the Happy Ghast's controller at
 * 0.3 flies ~38 blocks/s (the Nimbus, the same controller, measured 38.3 on
 * the Pixel 2026-09-29). A flyer mount takes `FLYER.FLYING_SPEED` instead.
 */
export const ROTOR_FLYING_SPEED = 0.3;
/** Aircraft component group holding the normal Jump = CLIMB action; added at spawn and by `descend_off`. */
export const AIRCRAFT_CLIMB_GROUP = 'craftmatic:climbing';
export const AIRCRAFT_DESCEND_ON = 'craftmatic:descend_on';
export const AIRCRAFT_DESCEND_OFF = 'craftmatic:descend_off';
/** Chase-camera boom length from the vehicle's longest side (blocks), 5..30. */
export function chaseRadius(size: { width: number; height: number; length: number }): number {
    const longest = Math.max(size.width, size.length, 1);
    return Math.min(30, Math.max(5, Math.round((longest + 2.5) * 10) / 10));
}

function componentLayout(kind: PlayableKind, grid: BlockGrid, requestedScale = 1, requestedAxis?: 'x' | 'z', requestedFacing: VehicleFacing = 'auto') {
    const scale = Number.isFinite(requestedScale) && requestedScale > 0 ? requestedScale : 1;
    const facing = requestedFacing === 'auto' ? undefined : requestedFacing;
    const longitudinalAxis = facing?.endsWith('x') ? 'x' : facing?.endsWith('z') ? 'z' : requestedAxis ?? (kind === 'car' && grid.width >= grid.length ? 'x' : 'z');
    const forwardSign = facing?.startsWith('-') ? -1 : 1;
    const width = (longitudinalAxis === 'x' ? grid.length : grid.width) * scale;
    const length = (longitudinalAxis === 'x' ? grid.width : grid.length) * scale;
    const height = grid.height * scale;
    // The world yaw at which the compiled entity's nose points along its LDraw
    // nose in the grid: the entity at yaw 0 faces world +Z, and the grid is
    // LDraw turned half a turn about X (`sceneGridPoint`: world Z is LDraw −Z),
    // so an LDraw −Z nose is yaw 0, +Z is 180, ±X keep ∓90 (`yawForFacing`).
    const actorYaw = yawForFacing(longitudinalAxis === 'x' ? [forwardSign, 0] : [0, forwardSign]);
    return { scale, longitudinalAxis, forwardSign, width, length, height, actorYaw };
}

/**
 * Whether scripts/vehicles.js moves this vehicle (bedrock-vehicle.ts): every
 * car (the 10300 time machine and a grid-only car included since 2026-09-25),
 * every hover craft, fixed wing and boat. Only a rotorcraft keeps a native
 * controller (the Happy Ghast hover).
 */
export function isScriptedVehicle(kind: PlayableKind, motion: VehicleMotion): boolean {
    return kind === 'car' || motion === 'plane' || motion === 'boat' || motion === 'hover';
}

/**
 * A scripted vehicle type as scripts/vehicles.js sees it: its mode, half its
 * length (the nose/bow probes), half its width and its height (the swept
 * footprint, `sweepFootprint`) from the shipped geometry, and a boat's draft:
 * its keel's height over the origin (`keelBlocks`: where the hull begins;
 * what hangs under it, like 10365's stand posts, goes under water) plus an
 * immersion of 12 % of its height, 0.3-2 blocks (a 3-block yacht rode visibly
 * high at a flat 0.3 on the Pixel; 10365 at keel + 1.2 showed its waterline at
 * the hull's bottom edge on both phones, round 2026-09-29a).
 * TODO(boats): 2 blocks for a 26-block ship is a judgement; see it on a device.
 */
export function scriptedTypeOf(kind: PlayableKind, motion: VehicleMotion, size: { width: number; height: number; length: number }, keelBlocks = 0, geometry?: unknown): ScriptedVehicleType {
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    const mode: ScriptedVehicleType['mode'] = motion === 'hover' ? 'hover' : kind === 'car' ? 'car' : motion === 'boat' ? 'boat' : 'plane';
    const board = geometry ? boardPointsOf(geometry) : [];
    return {
        mode, noseReach: r2(size.length / 2), halfWidth: r2(size.width / 2), height: r2(size.height),
        ...(mode === 'boat' ? { draft: r2(keelBlocks + Math.min(2, Math.max(0.3, size.height * 0.12))) } : {}),
        // Its drawn extremities, where board points stand while it is parked and empty (`BOARD`, VEH-17).
        ...(board.length ? { board } : {}),
    };
}

/** A driveable as the hop runtime sees it (bedrock-ride-hop.ts): its footprint from its size, blocks at 100 %, and how it waits once its rider hopped off. */
export function hopSourceOf(size: { width: number; height: number; length: number }, vacate: HopVacate): HopSource {
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    return { halfLength: r2(size.length / 2), halfWidth: r2(size.width / 2), height: r2(size.height), vacate };
}

/** A scripted vehicle as a hop source: its footprint; an aircraft hovers where it is left, a car, hover craft or boat stops. */
export function scriptedHopSource(type: ScriptedVehicleType): HopSource {
    return { halfLength: type.noseReach, halfWidth: type.halfWidth, height: type.height, vacate: type.mode === 'plane' ? 'hover' : 'stop' };
}

function behaviorEntity(id: string, kind: PlayableKind, grid: BlockGrid, sceneScale?: number, longitudinalAxis?: 'x' | 'z', facing: VehicleFacing = 'auto', seatAnchor?: {x:number;y:number;z:number}, seatCount = 1, seatPositionOverride?: [number, number, number], collisionBoxOverride?: { width: number; height: number }, entitySize?: { width: number; height: number; length: number }, motion: VehicleMotion = kind === 'plane' ? 'rotor' : kind, passengerSeats?: Array<[number, number, number]>, seatPlan?: SeatPlan, hitTest?: HitTestBox, roof?: RoofMap): unknown {
    const scripted = isScriptedVehicle(kind, motion);
    const layout = componentLayout(kind, grid, sceneScale, longitudinalAxis, facing);
    let seatX: number, seatY: number, seatZ: number;
    if (seatPositionOverride) {
        // The driver's seat the compiler measured from the model (cockpit-seat.ts):
        // the player sits there at every size. Where a player-sized body does not
        // fit at 100 % (a display car shrunk to its real length, 2.1 blocks tall),
        // the seat is anchored at the driver's EYE and vehicle-camera.js hides the
        // rider; until 2026-09-26 such a rider was sat on the ROOF like a kart
        // (Pixel rounds 2026-09-17 b/c), outside the car, looking down on it.
        [seatX, seatY, seatZ] = seatPlan ? seatPlan.seat : seatPositionOverride;
    } else {
        const seat = seatAnchor ?? { x: .5, y: .45, z: .5 };
        const ox = (seat.x - .5) * grid.width * layout.scale, oz = (seat.z - .5) * grid.length * layout.scale;
        // Mojang's vanilla horse geometry establishes -Z as model-forward. Keep
        // the source footprint fixed while its selected nose follows that axis:
        // the seat is authored for `layout.actorYaw` (along Z, a −Z nose is
        // yaw 0 and the grid offset is negated; +Z is yaw 180 and keeps it).
        seatX = layout.longitudinalAxis === 'x' ? layout.forwardSign * oz : layout.forwardSign * ox;
        seatZ = layout.longitudinalAxis === 'x' ? -layout.forwardSign * ox : layout.forwardSign * oz;
        seatY = Math.max(.35, Math.min(layout.height - .35, layout.height * seat.y));
    }
    // Vanilla third-person camera distance for a rider (Happy Ghast: 8 / 6),
    // sized to the vehicle so the player's own camera toggle is usable too.
    // A brick-compiled entity is at player scale (0.2 blocks per stud); the
    // scene grid is 12x that, so its size only stands in for the grid fallback.
    // Every rider may look all round. A scripted vehicle's camera orbits by the rider's drag and eases back
    // behind the nose (free look, vehicle-free-look.ts); a native mount (a rotorcraft, a flyer's cloud) flies
    // where its rider looks, so a drag steers it and tips the view for "look down + Jump". Its seat held the
    // rider at 0 until 2026-10-07, and on the Saga (round 30j) a drag on the Nimbus moved nothing: its HUD's
    // "LOOK DOWN + JUMP: DIVE" could not be done (quirk `native-mount-locked-look`).
    const cameraSeat = { lock_rider_rotation: FREE_LOOK.SEAT_LOCK_DEG, third_person_camera_radius: chaseRadius(entitySize ?? { width: layout.width, height: layout.height, length: layout.length }), camera_relax_distance_smoothing: 6 };
    // Passenger seats the model itself has (its free seat moulds, ldraw-entity-compiler `passengerSeats`):
    // the driver in seat 0, each passenger where the source put a seat; a model the rider sits ON sits them on it too.
    const measured = (passengerSeats ?? []).map(([x, y, z]) => [x, y, z] as [number, number, number]);
    // No free seat mould (most LEGO cars and ships build their seats from bricks):
    // a car or boat long enough gets passengers BEHIND the driver (the model's
    // nose is -Z), a block apart on a car, two on a ship, never past the tail.
    // A boat's driver is at its stern (the helm, ldraw-entity-compiler
    // `findDriverSeat`), so where there is no room behind, its passengers go
    // AHEAD of the helm instead, never past the bow (31109 lost two to that).
    // Each such seat sits on what the model draws there (`passengerSurface`, over the shipped geometry's roof
    // map): on the driver's line or else the centre line, on the deck nearest the driver's own pan - the pan
    // the evidence gave, before an eye that left the cabin (`AHEAD_FALLBACK`) lifted the driver's seat with
    // it - and a place with nothing under the body is not offered (census 2026-11-06, VEH-20).
    const length = entitySize?.length ?? layout.length;
    const fallback: Array<[number, number, number]> = [];
    if (!measured.length && seatCount <= 1 && seatPositionOverride && (kind === 'car' || kind === 'boat') && length >= 3.5) {
        const spacing = kind === 'boat' && length >= 8 ? 2 : 1;
        const lifted = seatPlan?.ahead?.fallback && !seatPlan.ahead.lookout ? seatPlan.ahead.moved?.[1] ?? 0 : 0;
        const pan = seatY - lifted + ROOF_SEAT_BELOW_SURFACE;
        const r2 = (v: number): number => Math.round(v * 100) / 100;
        /** The passenger at render-frame z, on the model (roof map in the entity frame), or null. */
        const placeAt = (z: number): [number, number, number] | null => {
            if (!roof) return [seatX, seatY, r2(z)];
            // Where the model already holds the seat at the driver's height (a car's back seat, a coaster car's
            // second row), it stays as it was.
            const here = renderSeatToEntity([seatX, 0, z]);
            if (passengerHeld(roof, here[0], here[2], seatY)) return [seatX, seatY, r2(z)];
            for (const x of seatX === 0 ? [0] : [seatX, 0]) {
                const e = renderSeatToEntity([x, 0, z]);
                const top = passengerSurface(roof, e[0], e[2], pan);
                if (top !== null) return [x, r2(top - ROOF_SEAT_BELOW_SURFACE), r2(z)];
            }
            return null;
        };
        for (let k = 1; fallback.length < 3 && seatZ + k * spacing <= length / 2 - 0.4; k++) { const p = placeAt(seatZ + k * spacing); if (p) fallback.push(p); }
        if (kind === 'boat') for (let k = 1; fallback.length < 3 && seatZ - k * spacing >= -length / 2 + 0.4; k++) { const p = placeAt(seatZ - k * spacing); if (p) fallback.push(p); }
    }
    const measuredPassengers = measured.length ? measured : fallback.slice(0, kind === 'car' ? 1 : 3);
    // A compiled model's seats are measured in its RENDER frame (nose toward -Z);
    // a rideable seat is in the ENTITY frame, whose +Z is the way the entity
    // faces - its nose. Measured on the Saga (2026-09-26): 42172's seat at z
    // +1.64 put the rider's eye 1.64 blocks AHEAD of the car's origin
    // (telemetry `riderAt`), and the X-wing's pilot seat at +1.71 sat the
    // player over its nose, in front of the canopy. X turns too: the geometry
    // is drawn at (-x, y, -z) of the render frame (its JSON x is the render x
    // negated, and Bedrock draws JSON x as world x - `drawnBoxes`, the one
    // convention every placed actor is measured by), so the rideable seat is
    // the render seat turned half round, both axes. Until 2026-09-30 x was
    // kept, and every seat off the centre line sat MIRRORED across it: 60380's
    // driver sat outside its cab wall (Pixel 30f: the cab to one side, open
    // road to the other; its drawn steering wheel at x -0.51, the seat +0.51),
    // 42639's behind the door on the far side of its steering wheel.
    const toEntity = (p: [number, number, number]): [number, number, number] => seatPositionOverride ? renderSeatToEntity(p) : p;
    const rideableComponent: Record<string, unknown> = measuredPassengers.length
        ? {
            seat_count: 1 + measuredPassengers.length, controlling_seat: 0, family_types: ['player'], interact_text: 'action.interact.mount', crouching_skip_interact: true,
            seats: [[seatX, seatY, seatZ] as [number, number, number], ...measuredPassengers].map((position, i) => ({ min_rider_count: i, max_rider_count: 1 + measuredPassengers.length, position: toEntity(position), ...cameraSeat })),
        }
        : seatCount <= 1
        ? { seat_count: 1, family_types: ['player'], interact_text: 'action.interact.mount', crouching_skip_interact: true, seats: { position: toEntity([seatX, seatY, seatZ]), ...cameraSeat } }
        : {
            seat_count: seatCount,
            controlling_seat: 0,
            family_types: ['player'],
            interact_text: 'action.interact.mount',
            crouching_skip_interact: true,
            seats: (() => {
                const latOffset = Math.min(0.45, Math.max(0.25, layout.width * 0.2));
                const driverX = layout.longitudinalAxis === 'x' ? seatX : seatX - latOffset;
                const driverZ = layout.longitudinalAxis === 'x' ? seatZ + latOffset : seatZ;
                const passX = layout.longitudinalAxis === 'x' ? seatX : seatX + latOffset;
                const passZ = layout.longitudinalAxis === 'x' ? seatZ - latOffset : seatZ;
                const seatList: Array<Record<string, unknown>> = [
                    { min_rider_count: 0, max_rider_count: 1, position: toEntity([driverX, seatY, driverZ]), ...cameraSeat },
                    { min_rider_count: 1, max_rider_count: 2, position: toEntity([passX, seatY, passZ]), ...cameraSeat },
                ];
                if (seatCount >= 4) {
                    const backZOffset = Math.min(1.2, Math.max(0.6, layout.length * 0.25));
                    seatList.push(
                        { min_rider_count: 2, max_rider_count: 3, position: toEntity([driverX, seatY, driverZ + backZOffset]), ...cameraSeat },
                        { min_rider_count: 3, max_rider_count: 4, position: toEntity([passX, seatY, passZ + backZOffset]), ...cameraSeat },
                    );
                }
                return seatList;
            })(),
        };
    // The drawn hull's tap box at 100 %: the shipped geometry's own drawn cubes (`geometryHitBox`; `sizeBlocks`
    // stops 0.5 block under 76286's drawn top), else a compiled model's extent (centred on the origin at the
    // floor), else the grid-built fallback's layout. A square of the longest reach: see `hullHitBox`.
    const hullHit = hitTest ?? sizeHitBox(entitySize ?? { width: layout.width, height: layout.height, length: layout.length });
    const common: Record<string, unknown> = {
        'minecraft:type_family': { family: ['craftmatic_vehicle', kind, ...(motion === 'hover' ? ['hover'] : motion === 'flyer' ? ['flyer'] : [])] },
        'minecraft:nameable': {}, 'minecraft:persistent': {},
        'minecraft:health': { value: 100, max: 100 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:fire_immune': {},
        // Bedrock exposes one horizontal diameter, not a rectangular box. Use
        // the transverse body width so a long car can still pass a doorway.
        // Clamp to practical navigation bounds (<= 3.5m wide, <= 2.5m tall) so oversized models
        // can navigate dunes, terrain steps, and doorways without clipping into terrain.
        'minecraft:collision_box': collisionBoxOverride ?? { width: Math.min(3.5, Math.max(0.8, layout.width * .85)), height: Math.min(2.5, Math.max(.8, layout.height * .8)) },
        // The touch / interact (Mount) target: the collision box above is clamped to 3.5 x 2.5 so a
        // hull can pass terrain, and until 2026-10-11 it was the ONLY pick target - the 200 % Milano
        // (realised 7 x 5) showed its Mount prompt only ~3 blocks from the hull centre, none at its
        // nose 15.5 blocks out (VEH-17, Pixel 30m). A hit-test box the size of the drawn hull is picked
        // for the interact too (Bedrock 1.21.60 changelog; quirk `custom-hit-test-pick`); every size
        // group re-declares it at that size (`withSizeGroups` `hitTest`: not scaled by `minecraft:scale`).
        // A SCRIPTED vehicle's box is clipped to a square 2 x `BOARD.HULL_HIT_HALF_MAX_BLOCKS` wide: the device
        // refuses the interact beyond ~12 blocks of the root in Creative, and in Survival a tap or hold reaches ~3 from
        // the eye to the box (quirks `interact-root-reach`, `tap-is-hit`; Pixel 30n, Saga 30u/30w); past that its far extremities are boarded through
        // board points the box must not hide.
        'minecraft:custom_hit_test': { hitboxes: scripted ? hitTestAtSize([hullHit], 1, BOARD.HULL_HIT_HALF_MAX_BLOCKS) : [hullHit] },
        'minecraft:rideable': rideableComponent,
        // Format 1.26.30 dropped `minecraft:pushable` from the schema (the whole
        // entity then fails to parse - measured on the Pixel's content log);
        // vanilla mobs declare `pushable_by_block` (pistons) and, only when they
        // may be shoved by entities, `pushable_by_entity`. A vehicle is not.
        'minecraft:pushable_by_block': {},
        // A rotorcraft's speed is the Happy Ghast's (movement 0.3, flying_speed
        // 0.083) scaled: at 1.35 the X-wing climbed 206 blocks in about a second
        // on the Pixel (vertical velocity scales with the flying speed). Every
        // other vehicle is scripted and overwrites this with zero below.
        'minecraft:movement': { value: .3, max: .6 },
        // Ridden vanilla mounts (horse, camel, Happy Ghast) are all tamed; the
        // `player_ride_tamed` goal that steers by rider input depends on it.
        'minecraft:is_tamed': {},
        'minecraft:conditional_bandwidth_optimization': { default_values: { max_optimized_distance: 160, max_dropped_ticks: 7, use_motion_prediction_hints: true } },
    };
    // No vehicle follows the vanilla CAMEL any more (`input_ground_controlled`):
    // a real rider on the Pixel could not steer it with a touch stick
    // (2026-09-25, bedrock-vehicle.ts `carStep`), and the 10300 time machine,
    // its last user, is scripted like every other car since.
    if (scripted) {
        // A CAR, a HOVER craft, a FIXED WING or a BOAT is moved by scripts/vehicles.js
        // (bedrock-vehicle.ts `carStep` / `flightStep` / `boatStep`): throttle,
        // steering, steps and walls; take-off speed, stick pitch, stall and
        // landing; rudder, boost and beaching. The
        // Happy Ghast rider components stay only so the seat behaves as a
        // ridden vehicle (Jump is an input, not a dismount - a plain rideable
        // dismounts on Jump, pinball 2026-09-24), with every native speed at
        // zero so nothing but the script moves it; no gravity (the script owns
        // the vertical), no body-follows-head (the script owns the heading).
        // A boat used to be the camel controller over `minecraft:buoyant`: it
        // floated but crawled at 1.6-1.8 blocks/s on water (Pixel GameTest,
        // 2026-09-25).
        Object.assign(common, {
            'minecraft:movement': { value: SCRIPTED_NATIVE_SPEED },
            'minecraft:physics': { has_gravity: false, has_collision: true },
            'minecraft:can_fly': {},
            'minecraft:jump.static': {},
            'minecraft:movement.hover': {},
            'minecraft:navigation.hover': { can_path_over_water: true, avoid_damage_blocks: false },
            'minecraft:free_camera_controlled': { strafe_speed_modifier: 0, backwards_movement_modifier: 0 },
            'minecraft:flying_speed': { value: SCRIPTED_NATIVE_SPEED },
            'minecraft:vertical_movement_action': { vertical_velocity: SCRIPTED_NATIVE_SPEED },
            'minecraft:behavior.player_ride_tamed': { priority: 1 },
        });
    } else {
        // Rotorcraft follow the vanilla HAPPY GHAST (bedrock-samples, format
        // 1.26.30): `free_camera_controlled` flies where the rider looks (pitch
        // included), `vertical_movement_action` makes Jump climb, hover
        // movement/navigation keep it airborne with no gravity. A FLYER (a
        // canon mount, 11390's Nimbus) is the same controller - device-proven -
        // styled as a cloud by the driver script (no rotor sound or flame).
        Object.assign(common, {
            'minecraft:physics': { has_gravity: false, has_collision: true },
            'minecraft:can_fly': {},
            'minecraft:jump.static': {},
            'minecraft:movement.hover': {},
            'minecraft:navigation.hover': { can_path_over_water: true, avoid_damage_blocks: false },
            'minecraft:free_camera_controlled': { strafe_speed_modifier: 1, backwards_movement_modifier: .5 },
            // A mount a child steers round a ten-block model cruises at ~11 blocks/s
            // (`FLYER.FLYING_SPEED`); the rotor keeps the ghast's 0.3 (~38 blocks/s).
            'minecraft:flying_speed': { value: motion === 'flyer' ? FLYER.FLYING_SPEED : ROTOR_FLYING_SPEED },
            // The vertical action lives in the climb/descend GROUPS below, never
            // in the base components: removing a group removes its components
            // outright, so a base +0.5 did not come back after one descend and
            // Jump then dismounted the rider (Pixel round 2026-09-17).
            'minecraft:behavior.player_ride_tamed': { priority: 1 },
            'minecraft:body_rotation_always_follows_head': {},
        });
    }
    // An aircraft's native vertical input is Jump = climb only; the vanilla
    // Happy Ghast descends by LOOKING down, and under the script chase camera
    // that pitch was reported not to reach the entity ("no way to fly
    // downwards"). `vertical_movement_action` with a NEGATIVE velocity moves
    // the entity down on Jump, so the driver script swaps this group in while
    // the rider pulls the stick back and holds Jump (vehicle-driver.js).
    const aircraftGroups = motion === 'rotor' || motion === 'flyer' ? {
        component_groups: {
            [AIRCRAFT_CLIMB_GROUP]: { 'minecraft:vertical_movement_action': { vertical_velocity: .5 } },
            [AIRCRAFT_DESCEND_GROUP]: { 'minecraft:vertical_movement_action': { vertical_velocity: -.5 } },
        },
        events: {
            'minecraft:entity_spawned': { add: { component_groups: [AIRCRAFT_CLIMB_GROUP] } },
            [AIRCRAFT_DESCEND_ON]: { remove: { component_groups: [AIRCRAFT_CLIMB_GROUP] }, add: { component_groups: [AIRCRAFT_DESCEND_GROUP] } },
            [AIRCRAFT_DESCEND_OFF]: { remove: { component_groups: [AIRCRAFT_DESCEND_GROUP] }, add: { component_groups: [AIRCRAFT_CLIMB_GROUP] } },
        },
    } : {};
    // In-game size steps (bedrock-placement-pack.ts): scale, collision box and the seats together.
    // At each wand size from 100 % the rider's eye stays on the scaled driver's eye (cockpit-seat.ts
    // `seatPositionAt`, a WORLD offset); below 100 % the rider sits ON TOP of the model (`seatAtOnTop` over `roof`,
    // VEH-18). The group declares it divided by its scale, because Bedrock scales a seat position with
    // `minecraft:scale` (SEAT-01, Saga 30k).
    return withSizeGroups(
        { format_version: ENTITY_FORMAT_VERSION, 'minecraft:entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, is_spawnable: true, is_summonable: true, ...(scripted ? { properties: flightProperties() } : {}) }, ...aircraftGroups, components: common } },
        common['minecraft:collision_box'] as { width: number; height: number },
        rideableComponent,
        { ...(seatPlan ? { seatAt: seatAtOnTop(roof) } : {}), hitTest: [hullHit], ...(scripted ? { hitTestMaxHalf: BOARD.HULL_HIT_HALF_MAX_BLOCKS } : {}) },
    );
}
/**
 * A minifig NPC: walks about, opens doors, looks at players, takes no damage.
 * Player-sized (a minifig IS player height at this scale) so it fits the
 * doorways and corridors of a minifig-scale building.
 */
/**
 * The model scale a FIGURE's geometry is compiled at: the model's scale, capped
 * at 1× so a minifig is never a giant. At 1× a standing minifig is
 * `LDU_PER_MINIFIG` = 96 LDU = `PLAYER_HEIGHT_BLOCKS` = 1.8 blocks by the one
 * shared scale (2.03 with hair, measured on the Pixel), i.e. the player's own
 * size - the rule "the minifigs should be capped to always be the same size as
 * a player". Below 1× the figure follows the model (a half-size set keeps
 * half-size figures; only a giant is forbidden). The wand's in-game size
 * steps apply the same cap at runtime (`withSizeGroups`, `playerSized`).
 */
export function figureModelScale(modelScale: number): number {
    return Math.min(1, Number.isFinite(modelScale) && modelScale > 0 ? modelScale : 1);
}

/** A figure NPC's collision box (see `figureBehavior`); its height is what scripts/figures.js keeps clear overhead. */
export function figureCollisionBox(size: { width: number; height: number; length: number }, collisionHeightOverride?: number): { width: number; height: number } {
    // No bigger than the player (0.6 x 1.8), who walks every room and doorway of
    // a minifig-scale build: at 0.9 x 2.0 six of seven chalet figures could not
    // path out of where they spawned (Pixel round 2026-09-17).
    // `collisionHeightOverride` (device-919 roaming experiment) replaces the
    // computed/clamped height outright rather than participating in the
    // 1.0-1.8 clamp, so a below-1.0 experimental value is not clamped back up.
    const height = collisionHeightOverride ?? Math.min(1.8, Math.max(1.0, Math.round(size.height * 10) / 10));
    return { width: Math.min(0.6, Math.max(0.4, Math.round(Math.max(size.width, size.length) * 0.8 * 10) / 10)), height };
}

function figureBehavior(id: string, size: { width: number; height: number; length: number }, collisionHeightOverride?: number, extraFamilies: readonly string[] = []): unknown {
    const collision = figureCollisionBox(size, collisionHeightOverride);
    return withSizeGroups({ format_version: ENTITY_FORMAT_VERSION, 'minecraft:entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, is_spawnable: true, is_summonable: true }, components: {
        // A creature (FIG-09) is a figure too (scripts/figures.js walks it) and says so (`CREATURE_FAMILY`).
        'minecraft:type_family': { family: ['craftmatic_figure', ...extraFamilies, 'mob'] },
        'minecraft:nameable': {}, 'minecraft:persistent': {},
        'minecraft:health': { value: 20, max: 20 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:fire_immune': {},
        'minecraft:collision_box': collision,
        'minecraft:physics': { has_gravity: true, has_collision: true },
        'minecraft:pushable_by_block': {},
        // No members at format 1.26.30: `is_pushable` belonged to the removed
        // `minecraft:pushable`. With them every figure failed to parse on the
        // Pixel ("is not present in the Schema") and the wand aborted on it.
        'minecraft:pushable_by_entity': {},
        'minecraft:movement': { value: 0.18 },
        'minecraft:movement.basic': {},
        'minecraft:navigation.walk': { can_path_over_water: false, avoid_water: true, avoid_damage_blocks: true, can_open_doors: true, can_pass_doors: true, avoid_portals: true },
        'minecraft:jump.static': {},
        'minecraft:can_climb': {},
        'minecraft:behavior.float': { priority: 0 },
        'minecraft:behavior.open_door': { priority: 1, close_door_after: true },
        // WHERE it walks is scripts/figures.js (bedrock-figure-life.ts), not a
        // vanilla stroll: the mob path-finder plans on whole cells and never
        // found a path over the partial-height collider floors (Chalet: 0 of 7
        // roamed), while figures on plain ground strolled 12 blocks off the
        // model under `minecraft:home`. The script plans over the real
        // collision spans, inside the model's footprint and the figure's own
        // floor, and moves it by velocity. Only the head goals stay vanilla.
        'minecraft:behavior.look_at_player': { priority: 7, look_distance: 6, probability: 0.08 },
        'minecraft:behavior.random_look_around': { priority: 8 },
        'minecraft:conditional_bandwidth_optimization': { default_values: { max_optimized_distance: 80, max_dropped_ticks: 10, use_motion_prediction_hints: true } },
    // Player-sized at every wand step at or above 100 %: a figure never becomes a giant (SizeGroupOptions).
    } } }, collision, undefined, { playerSized: true });
}

/** A static object beside the vehicle (a service cart without wheels, a crate): solid, immovable, unhurt. */
function propBehavior(id: string, collisionBox: { width: number; height: number }): unknown {
    return withSizeGroups({ format_version: ENTITY_FORMAT_VERSION, 'minecraft:entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, is_spawnable: true, is_summonable: true }, components: {
        'minecraft:type_family': { family: ['craftmatic_prop'] },
        'minecraft:nameable': {}, 'minecraft:persistent': {},
        'minecraft:health': { value: 100, max: 100 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:fire_immune': {},
        'minecraft:collision_box': collisionBox,
        'minecraft:physics': { has_gravity: true, has_collision: true },
        'minecraft:pushable_by_block': {},
        'minecraft:knockback_resistance': { value: 1 },
        'minecraft:conditional_bandwidth_optimization': { default_values: { max_optimized_distance: 80, max_dropped_ticks: 10, use_motion_prediction_hints: true } },
    } } }, collisionBox);
}

/** The number of rideable seats a behaviour file ships (its base `minecraft:rideable`). */
function shippedSeatCount(behavior: unknown): number {
    const ride = (behavior as { 'minecraft:entity'?: { components?: Record<string, { seat_count?: number } | undefined> } })['minecraft:entity']?.components?.['minecraft:rideable'];
    return ride?.seat_count ?? 0;
}

/**
 * A vehicle's seats for the seat census: which source placements (by
 * identity) its driver's seat and each passenger seat were read from.
 * `source(i)` maps an index into the compile's input to the source placement.
 */
function vehicleSeatReport(label: string, entity: string, kind: string, bricks: readonly ParsedBrick[], source: (i: number) => ParsedBrick, geo: CompiledLdrawGeometry, behavior: unknown, controls: string, toSource: (p: [number, number, number]) => [number, number, number] = p => p): VehicleSeatReport {
    return {
        label, entity, kind, bricks,
        driver: geo.seatEvidence.driver.map(source), driverSource: geo.diagnostics.cockpit.source,
        passengers: geo.seatEvidence.passengers.map(list => list.map(source)),
        seatCount: shippedSeatCount(behavior), controls, riderVisibleSizes: riderVisibleSizes(geo.seatPlan),
        driverPointLdu: toSource(geo.seatEvidence.driverPointLdu),
    };
}

/**
 * The invisible seat: a chair or bench in the build becomes something the
 * player can sit on. No gravity, no collision, unhurt; the rider's origin sits
 * 0.3 blocks under the seat surface so a seated player's eyes (1.12 over the
 * seat position, 0.82 over the pan) land where a seated minifig's are (43 LDU,
 * 0.81 blocks over the pan).
 */
export function seatBehavior(id: string): unknown {
    const rideable = { seat_count: 1, family_types: ['player', 'craftmatic_figure'], interact_text: 'action.interact.mount', crouching_skip_interact: true, seats: { position: [0, -0.3, 0], lock_rider_rotation: 181 } };
    return withSizeGroups({ format_version: ENTITY_FORMAT_VERSION, 'minecraft:entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, is_spawnable: true, is_summonable: true }, components: {
        'minecraft:type_family': { family: ['craftmatic_seat'] },
        'minecraft:nameable': {}, 'minecraft:persistent': {},
        'minecraft:health': { value: 20, max: 20 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:fire_immune': {},
        'minecraft:collision_box': { width: 0.5, height: 0.5 },
        // What a tap or a hold picks (quirk `custom-hit-test-pick`): `SEAT_HIT_BOX`, half a block under the seat surface
        // to half a block over it, so it covers the DRAWN seat (Pixel round 28a: the 0.5 collision box stood in the air
        // over 10316's chair and stool, and a tap on the cushion passed under it). Declared in the BASE components only:
        // a hit test re-declared by a size event is not picked (quirk `hit-test-size-event`), and it is not scaled.
        'minecraft:custom_hit_test': { hitboxes: [{ ...SEAT_HIT_BOX, pivot: [...SEAT_HIT_BOX.pivot] }] },
        'minecraft:physics': { has_gravity: false, has_collision: false },
        'minecraft:pushable_by_block': {},
        // A figure the source seated rides too (placement.js addRider); the sit animation plays while it does.
        'minecraft:rideable': rideable,
        'minecraft:conditional_bandwidth_optimization': { default_values: { max_optimized_distance: 80, max_dropped_ticks: 10, use_motion_prediction_hints: true } },
    // The rider (a player, or a figure capped at player size) does not grow with
    // the build, so the -0.3 offset under the pan is not scaled above 100 %: the
    // seat entity itself is spawned at the SCALED pan (`worldPoint`), and the
    // rider sits 0.3 blocks under it at every size.
    } } }, { width: 0.5, height: 0.5 }, rideable, { playerSized: true });
}
/**
 * A ride's seat (bedrock-rides.ts): the invisible seat's shape, for PLAYERS
 * only and in its own family, so a strolling figure never takes the slide
 * (figures sit on `craftmatic_seat`). The runtime moves it along the ride.
 */
/**
 * A ride seat's box (blocks at 100 %; the size groups scale it). It has no
 * collision (`has_collision: false`, no gravity) and is invisible, so the
 * box is only what a tap PICKS: a child's tap boards the ride when its ray
 * meets this box. A slide's seat idles on the chute's top bed between its
 * rims (a playground chute is 80 LDU = 1.5 blocks wide, its rims 0.56-0.71
 * high); the old 0.5 x 0.5 box was a target the middle third of the top band
 * wide, so the box is now the bed's width and the rims' height. A lift's seat
 * stands on its platform (100 LDU = 1.9 wide), whose car is tapped as well.
 */
const RIDE_SEAT_TAP_BOX = { width: 1.0, height: 0.6 } as const;
export function rideSeatBehavior(id: string): unknown {
    const rideable = { seat_count: 1, family_types: ['player'], interact_text: 'action.interact.mount', crouching_skip_interact: true, seats: { position: [0, -0.3, 0], lock_rider_rotation: 0 } };
    return withSizeGroups({ format_version: ENTITY_FORMAT_VERSION, 'minecraft:entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, is_spawnable: true, is_summonable: true }, components: {
        'minecraft:type_family': { family: ['craftmatic_ride'] },
        'minecraft:nameable': {}, 'minecraft:persistent': {},
        'minecraft:health': { value: 20, max: 20 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:fire_immune': {},
        'minecraft:collision_box': { ...RIDE_SEAT_TAP_BOX },
        'minecraft:physics': { has_gravity: false, has_collision: false },
        'minecraft:pushable_by_block': {},
        'minecraft:rideable': rideable,
        'minecraft:conditional_bandwidth_optimization': { default_values: { max_optimized_distance: 80, max_dropped_ticks: 10, use_motion_prediction_hints: true } },
    } } }, { ...RIDE_SEAT_TAP_BOX }, rideable, { playerSized: true });
}
/**
 * A scripted vehicle's BOARD POINT (bedrock-vehicle.ts `BOARD`, VEH-17): the invisible column scripts/vehicles.js
 * keeps under each far drawn extremity of a parked, empty vehicle and under both edges of its wings and long sides,
 * so a player beside its nose, a wing or a wingtip - out of Survival's ~3-block reach to the hull's box (Creative's
 * ~12 from its root), where the device refuses the interact (quirks `tap-is-hit`, `interact-root-reach`) - can board it.
 * One definition per pack. A RIDEABLE for the players only, so a hold on it is an interact the device sends (a
 * non-rideable custom entity raised none in GameTest, quirk `gametest-simulated-player`) and shows the Mount
 * prompt; the device seats the player on the point and the runtime moves them into the VEHICLE, as it does for a tap. No gravity,
 * no collision, never pushed; its pick box is a `BOARD.COLUMN_WIDTH` x `COLUMN_HEIGHT` column standing on its
 * origin at `pct` percent, declared in the BASE components of a type of its own per size step - never re-declared
 * by a size event: Saga 30y (2026-10-14) refused the 200 % columns sized by `craftmatic:size_200` wherever only the
 * 100 % column would have missed (quirk `hit-test-size-event`). It has no `minecraft:scale`: nothing of it is drawn.
 */
export function boardPointBehavior(id: string, pct = 100): unknown {
    const rideable = { seat_count: 1, family_types: ['player'], interact_text: 'action.interact.mount', crouching_skip_interact: true, seats: { position: [0, 0, 0], lock_rider_rotation: 0 } };
    const [column] = hitTestAtSize([{ width: BOARD.COLUMN_WIDTH, height: BOARD.COLUMN_HEIGHT, pivot: [0, BOARD.COLUMN_HEIGHT / 2, 0] }], pct / 100);
    const box = { width: 0.25, height: 0.25 };
    return { format_version: ENTITY_FORMAT_VERSION, 'minecraft:entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, is_spawnable: false, is_summonable: true }, components: {
        'minecraft:type_family': { family: ['craftmatic_board'] },
        'minecraft:nameable': {}, 'minecraft:persistent': {},
        'minecraft:health': { value: 20, max: 20 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:fire_immune': {},
        'minecraft:collision_box': { ...box },
        'minecraft:custom_hit_test': { hitboxes: [column] },
        'minecraft:physics': { has_gravity: false, has_collision: false },
        'minecraft:pushable_by_block': {},
        'minecraft:knockback_resistance': { value: 1 },
        'minecraft:rideable': rideable,
        'minecraft:conditional_bandwidth_optimization': { default_values: { max_optimized_distance: 80, max_dropped_ticks: 10, use_motion_prediction_hints: true } },
    } } };
}
/**
 * A flyer mount's companion seat (bedrock-flyer.ts, bedrock-rides.ts kind
 * `orbit`): the invisible seat the set's own FIGURE rides round the orbit.
 * Figures only - a player who taps it is given a cloud of their own by
 * scripts/flyer.js, never this one - and the rider's origin 0.3 under the seat
 * as on a chair (`seatBehavior`), so the seated figure's hips rest on the
 * mount's top, where the seat is placed. The ride runtime moves it.
 */
export function companionSeatBehavior(id: string): unknown {
    const rideable = { seat_count: 1, family_types: ['craftmatic_figure'], interact_text: 'action.interact.mount', crouching_skip_interact: true, seats: { position: [0, -0.3, 0], lock_rider_rotation: 0 } };
    return withSizeGroups({ format_version: ENTITY_FORMAT_VERSION, 'minecraft:entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, is_spawnable: false, is_summonable: true }, components: {
        'minecraft:type_family': { family: ['craftmatic_ride', 'craftmatic_companion'] },
        'minecraft:nameable': {}, 'minecraft:persistent': {},
        'minecraft:health': { value: 20, max: 20 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:fire_immune': {},
        'minecraft:collision_box': { width: 0.5, height: 0.5 },
        'minecraft:physics': { has_gravity: false, has_collision: false },
        'minecraft:pushable_by_block': {},
        'minecraft:rideable': rideable,
        'minecraft:conditional_bandwidth_optimization': { default_values: { max_optimized_distance: 80, max_dropped_ticks: 10, use_motion_prediction_hints: true } },
    } } }, { width: 0.5, height: 0.5 }, rideable, { playerSized: true });
}
/**
 * A flyer mount's companion entity: the mount's exact bricks, carried beside
 * the orbit seat by scripts/rides.js. No gravity (it flies), no collision (the
 * seat and its figure ride through nothing), a tappable box (a tap on it
 * summons the player's own mount), unhurt, never a spawn egg.
 */
export function mountCarBehavior(id: string, collisionBox: { width: number; height: number }): unknown {
    return withSizeGroups({ format_version: ENTITY_FORMAT_VERSION, 'minecraft:entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, is_spawnable: false, is_summonable: true }, components: {
        'minecraft:type_family': { family: ['craftmatic_prop', 'craftmatic_companion'] },
        'minecraft:nameable': {}, 'minecraft:persistent': {},
        'minecraft:health': { value: 100, max: 100 },
        'minecraft:damage_sensor': { triggers: [{ cause: 'all', deals_damage: 'no' }] },
        'minecraft:fire_immune': {},
        'minecraft:collision_box': collisionBox,
        'minecraft:physics': { has_gravity: false, has_collision: false },
        'minecraft:pushable_by_block': {},
        'minecraft:knockback_resistance': { value: 1 },
        'minecraft:conditional_bandwidth_optimization': { default_values: { max_optimized_distance: 80, max_dropped_ticks: 10, use_motion_prediction_hints: true } },
    } } }, collisionBox);
}
function seatClient(id: string): unknown {
    return { format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, materials: { default: 'entity_alphatest' }, textures: { default: 'textures/entity/craftmatic_seat' }, geometry: { default: `geometry.${PACK_NAMESPACE}.seat` }, render_controllers: ['controller.render.default'] } } };
}
const SEAT_GEOMETRY = { format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: `geometry.${PACK_NAMESPACE}.seat`, texture_width: 2, texture_height: 2, visible_bounds_width: 1, visible_bounds_height: 1, visible_bounds_offset: [0, 0.5, 0] }, bones: [{ name: 'seat', pivot: [0, 0, 0], cubes: [{ origin: [-1, 0, -1], size: [2, 1, 2], uv: [0, 0] }] }] }] };

const mat3 = (m: readonly number[], v: Vec3): Vec3 => [
    m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2],
    m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2],
    m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2],
];
const noseVector = (nose: NoseDirection): Vec3 => nose === '+x' ? [1, 0, 0] : nose === '-x' ? [-1, 0, 0] : nose === '+z' ? [0, 0, 1] : [0, 0, -1];
/** The axis nearest a horizontal LDraw direction. */
export function snapFacing(f: [number, number]): NoseDirection {
    return Math.abs(f[0]) >= Math.abs(f[1]) ? (f[0] < 0 ? '-x' : '+x') : (f[1] < 0 ? '-z' : '+z');
}

/**
 * Where a secondary object stands relative to its primary vehicle's actor:
 * the offset (blocks) and the world yaw it spawns with.
 *
 * Frames, all measured or proven on the Pixel: the compiler's render frame
 * R is right-handed (nose −Z, right +X, up +Y) with `units = (A·p − origin)`;
 * Minecraft's world (X east, Y up, Z south) is right-handed too, and an
 * entity at yaw 0 faces +Z, so a render-frame offset lands in the world at
 * yaw 0 as (−x, y, −z) - a half turn about Y, no mirror. A yaw θ then
 * rotates that with forward = (−sin θ, cos θ). The object's own yaw is the
 * world direction of the LDraw nose its geometry was compiled to.
 */
export function extraPlacement(primary: CompiledLdrawGeometry, extra: EntityExtra, nose: NoseDirection, primaryYaw: number, exactFacingLdu?: [number, number], lduPerBlock = LDU_PER_BLOCK): { dx: number; dy: number; dz: number; yaw: number } {
    const { A, origin } = primary.transform;
    const floorCentre: Vec3 = [extra.centreLdu[0], extra.floorLdu, extra.centreLdu[2]];
    const r = mat3(A, floorCentre);
    const bx = -(r[0] - origin[0]) / lduPerBlock, by = (r[1] - origin[1]) / lduPerBlock, bz = -(r[2] - origin[2]) / lduPerBlock;
    const th = primaryYaw * Math.PI / 180, cos = Math.cos(th), sin = Math.sin(th);
    const dx = bx * cos - bz * sin, dz = bx * sin + bz * cos;
    // A figure's exact torso direction (levelled LDraw, horizontal) beats the snapped nose.
    const nr = mat3(A, exactFacingLdu ? [exactFacingLdu[0], 0, exactFacingLdu[1]] : noseVector(nose));
    const wx0 = -nr[0], wz0 = -nr[2];
    const wx = wx0 * cos - wz0 * sin, wz = wx0 * sin + wz0 * cos;
    return { dx: Math.round(dx * 100) / 100, dy: Math.round(Math.max(0, by) * 100) / 100, dz: Math.round(dz * 100) / 100, yaw: normaliseYaw(Math.atan2(-wx || 0, wz) * 180 / Math.PI) };
}

/**
 * Where a component's entity stands inside the placement, in the MODEL's own
 * blocks: X/Z the footprint centre, Y the component's own FLOOR.
 *
 * Every actor coordinate a pack ships is scaled about the pin by the wand's
 * size factor (`worldPoint` in `bedrock-placement-pack.ts`: `anchor + p × f`),
 * so each one has to be a measurement INSIDE the model - a height above the
 * model's floor plane, which is the same `anchor.y` the structure tiles, the
 * collider grid and the ghost preview all stand on. Y used to default to a
 * constant 1 block: a lift that is not such a height, so the size factor
 * multiplied it and the model left the ground by `(f − 1) × 1` blocks. The
 * Milano 76286 is an aircraft (`has_gravity: false`), so nothing pulled it
 * back down and its landing gear hung 3 blocks up at 400 % - Pixel 8 Pro,
 * world 919, 2026-09-20,
 * `output/device-919/round-2026-09-20/shots/186-milano400-under.jpg`.
 *
 * A component that IS the whole model stands on the model's floor, y = 0, so
 * the ground contact survives every size step and every model scale: both
 * multiply the same zero. A component placed inside a larger scene keeps its
 * own floor height (`schem-pipeline.ts` passes the component grid's offset),
 * which is a real height in the model and so scales correctly with it.
 */
export function componentSpawnPoint(
    component: Pick<PlayableGridComponent, 'x' | 'y' | 'z'>,
    scene: { width: number; length: number },
): { x: number; y: number; z: number } {
    return { x: component.x ?? scene.width / 2, y: component.y ?? 0, z: component.z ?? scene.length / 2 };
}

/**
 * Whether a footprint (`reach` blocks round `at`) overlaps a vehicle's: `size` (blocks, the vehicle's own frame:
 * width across, length along) centred on `centre` and turned `yawDeg`, read as its axis-aligned bounds.
 */
export function overFootprint(at: { x: number; z: number }, reach: number, centre: { x: number; z: number }, size: { width: number; length: number }, yawDeg: number): boolean {
    const th = yawDeg * Math.PI / 180, c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
    const hx = (c * size.width + s * size.length) / 2, hz = (s * size.width + c * size.length) / 2;
    return Math.abs(at.x - centre.x) < hx + reach && Math.abs(at.z - centre.z) < hz + reach;
}

interface Box {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    state: string;
}
function greedyBoxes(grid: BlockGrid): Box[] {
    const seen = new Uint8Array(grid.totalBlocks);
    const boxes: Box[] = [];
    const at = (x: number, y: number, z: number) => (y * grid.length + z) * grid.width + x;
    for (let y = 0; y < grid.height; y++)
        for (let z = 0; z < grid.length; z++)
            for (let x = 0; x < grid.width; x++) {
                const idx = at(x, y, z), state = grid.get(x, y, z);
                if (seen[idx] || state === 'minecraft:air')
                    continue;
                let sx = 1;
                while (x + sx < grid.width && !seen[at(x + sx, y, z)] && grid.get(x + sx, y, z) === state)
                    sx++;
                let sz = 1, ok = true;
                while (z + sz < grid.length && ok) {
                    for (let xx = x; xx < x + sx; xx++)
                        if (seen[at(xx, y, z + sz)] || grid.get(xx, y, z + sz) !== state) {
                            ok = false;
                            break;
                        }
                    if (ok)
                        sz++;
                }
                let sy = 1;
                ok = true;
                while (y + sy < grid.height && ok) {
                    for (let zz = z; zz < z + sz; zz++)
                        for (let xx = x; xx < x + sx; xx++)
                            if (seen[at(xx, y + sy, zz)] || grid.get(xx, y + sy, zz) !== state) {
                                ok = false;
                                break;
                            }
                    if (ok)
                        sy++;
                }
                for (let yy = y; yy < y + sy; yy++)
                    for (let zz = z; zz < z + sz; zz++)
                        for (let xx = x; xx < x + sx; xx++)
                            seen[at(xx, yy, zz)] = 1;
                boxes.push({ x, y, z, sx, sy, sz, state });
            }
    return boxes;
}
function geometry(id: string, kind: PlayableKind, grid: BlockGrid, sceneScale?: number, longitudinalAxis?: 'x' | 'z', facing: VehicleFacing = 'auto'): {
    value: unknown;
    palette: string[];
    meshIds: string[];
    /** Cuboids this entity ships - the unit the device's add-on memory ceiling is counted in (`DEVICE_CUBOID_BUDGET`). */
    cubeCount: number;
} {
    const boxes = greedyBoxes(grid), cap = 16384;
    if (boxes.length > cap)
        throw new Error(`${id} needs ${boxes.length} geometry cuboids (export budget ${cap}); lower export resolution to preserve the complete model.`);
    const palette = [...new Set(boxes.map(b => b.state))];
    const layout = componentLayout(kind, grid, sceneScale, longitudinalAxis, facing), { scale } = layout;
    const cubes = boxes.map(b => {
        const colorIdx = palette.indexOf(b.state);
        // Map top face to embossed stud tile; sides and bottom to beveled seam tile
        const topFace = { uv: [0, 1 + colorIdx * 16], uv_size: [16, 16] };
        const sideFace = { uv: [16, 1 + colorIdx * 16], uv_size: [16, 16] };
        // Authored for `layout.actorYaw`: along Z a −Z nose (yaw 0) negates the
        // grid offsets, a +Z nose (yaw 180) keeps them; along X unchanged.
        const origin = layout.longitudinalAxis === 'x'
            ? [layout.forwardSign > 0 ? (b.z - grid.length / 2) * 16 * scale : (grid.length / 2 - b.z - b.sz) * 16 * scale,
                b.y * 16 * scale,
                layout.forwardSign > 0 ? (grid.width / 2 - b.x - b.sx) * 16 * scale : (b.x - grid.width / 2) * 16 * scale]
            : [layout.forwardSign < 0 ? (grid.width / 2 - b.x - b.sx) * 16 * scale : (b.x - grid.width / 2) * 16 * scale,
                b.y * 16 * scale,
                layout.forwardSign < 0 ? (grid.length / 2 - b.z - b.sz) * 16 * scale : (b.z - grid.length / 2) * 16 * scale];
        const size = layout.longitudinalAxis === 'x'
            ? [b.sz * 16 * scale, b.sy * 16 * scale, b.sx * 16 * scale]
            : [b.sx * 16 * scale, b.sy * 16 * scale, b.sz * 16 * scale];
        return { origin, size, uv: { north: sideFace, south: sideFace, east: sideFace, west: sideFace, up: topFace, down: sideFace } };
    });
    // Each render controller owns a small mesh. A single 8,000-cube mesh can
    // exceed 16-bit vertex/index ranges on mobile renderers (24 vertices/cube).
    // Partitioning preserves every cube and its coordinates without decimation.
    const meshIds: string[] = [], meshes = [];
    const atlasW = 32;
    const atlasH = 1 + palette.length * 16;
    // The cubes above are centred on the entity position in X/Z and stand on
    // y = 0, so this is the model's AABB in blocks. Each chunk declares the
    // WHOLE model's culling box, not its own slice: a chunk's cubes can sit
    // anywhere in the model, and chunks culled independently would tear the
    // build apart. Sized for 100 %: `minecraft:scale` scales it with the model
    // (`visibleBoundsFor`).
    const cullingBounds = visibleBoundsFor({
        min: [-layout.width / 2, 0, -layout.length / 2],
        max: [layout.width / 2, layout.height, layout.length / 2],
    }, 1);
    for (let offset = 0; offset < cubes.length; offset += 1024) {
        const meshId = `geometry.${PACK_NAMESPACE}.${id}_mesh_${meshIds.length}`;
        meshIds.push(meshId);
        meshes.push({ description: { identifier: meshId, texture_width: atlasW, texture_height: atlasH, ...cullingBounds }, bones: [{ name: 'body', pivot: [0, 0, 0], cubes: cubes.slice(offset, offset + 1024) }] });
    }
    return { value: { format_version: '1.12.0', 'minecraft:geometry': meshes }, palette, meshIds, cubeCount: cubes.length };
}
/**
 * The BlockGrid fallback keeps ONE texture for the whole entity: its cubes are
 * greedy voxel boxes that carry the embossed stud tile on top and the bevelled
 * seam tile on their sides, which box UV cannot address. Its meshes therefore
 * all bind the same per-entity atlas and draw with the default (alpha-blended)
 * material, because a single mesh mixes glass blocks with solids.
 */
function gridMeshBindings(id: string, meshIds: string[]): MeshBinding[] {
    return meshIds.map(geometryId => ({ geometryId, texture: `textures/entity/${id}`, translucent: false }));
}
/**
 * `opaqueMaterial` is `entity` for brick-compiled bodies (their translucent
 * colours get their own geometries, bound to `Material.blend`) and
 * `entity_alphablend` for the BlockGrid fallback, whose single mesh mixes
 * glass blocks with solids.
 */
/** Animations a client entity plays: the `animations` map and the `scripts.animate` list (a minifig's walk / look / sit). */
export interface ClientAnimations {
    animations: Record<string, string>;
    animate: Array<string | Record<string, string>>;
    /** Molang run once when the client creates the entity, and before every animation frame (an interactive's eased angle). */
    initialize?: string[];
    preAnimation?: string[];
    /** A render-controller `overlay_color` (Molang r/g/b/a) applied to every geometry: a tint the entity's own properties can drive (the pinball press flash). */
    overlayColor?: Record<string, string>;
}

/**
 * One geometry of a client entity: the texture it samples and whether it draws
 * alpha-blended. A brick-compiled geometry carries a single LDraw colour (box
 * UV - see `ldraw-entity-compiler.ts`), so its texture is that colour's flat
 * swatch and many geometries of the same colour share one file.
 */
interface MeshBinding {
    geometryId: string;
    /** Resource-pack path, without the extension. */
    texture: string;
    translucent: boolean;
    /** Cut-out texture (a face atlas): drawn with `entity_alphatest`, so only the ink shows. */
    alphaTest?: boolean;
}

/** The `textures` map plus the key each binding resolves to; identical paths share a key. */
function textureKeys(bindings: MeshBinding[]): { textures: Record<string, string>; keyOf: string[] } {
    const textures: Record<string, string> = {};
    const seen = new Map<string, string>();
    const keyOf = bindings.map(b => {
        let key = seen.get(b.texture);
        if (!key) {
            key = seen.size === 0 ? 'default' : `tex_${seen.size}`;
            seen.set(b.texture, key);
            textures[key] = b.texture;
        }
        return key;
    });
    return { textures, keyOf };
}

/** The `minecraft:collision_box` a behaviour document declares at 100 %, for the render-cull rule (`planLodSwitch`). */
function collisionBoxOf(behavior: unknown): CollisionBox | undefined {
    const box = (behavior as { 'minecraft:entity'?: { components?: { 'minecraft:collision_box'?: Partial<CollisionBox> } } } | null | undefined)?.['minecraft:entity']?.components?.['minecraft:collision_box'];
    return box && typeof box.width === 'number' && typeof box.height === 'number' ? { width: box.width, height: box.height } : undefined;
}
/**
 * A string for the game to SHOW - a form body or button, a chat line, an
 * action bar. The client passes every one of them through its localisation
 * formatter, where `%` opens a format argument (`%s`, `%1`, `%d`) and a `%`
 * that opens nothing is deleted: the wand rendered "at 100 %; 150 % makes"
 * as "at 100 ; 150  makes" and the Size button "100%" as "100" (Pixel 8 Pro,
 * `output/bedrock-entity-qa/round921/round921-21-wand-top.jpg`, `-20-size-menu`).
 * Mojang's own `en_US.lang` spells a literal percent `%%`
 * (`options.percent.format=%s%%`, `attribute.modifier.plus.1=+%d%% %s`,
 * `world_recovery.progress=… %4%% complete`), so `%%` is the lang-file
 * escape; whether a script form body honours the same escape has not been
 * seen on a device, and a `%%` that rendered literally would be worse than a
 * word. So the word, until a device round confirms `%%` - then this one
 * replacement changes. Applied at the hand-off to the wand; the diagnostics
 * JSON and the README keep the sign, nothing renders them in game.
 */
export function bedrockInGameText(s: string): string {
    return s.replace(/\s*%/g, ' percent');
}

/** A model label as players read it: whitespace runs collapsed to one space, trimmed. */
export function displayLabel(s: string): string {
    return s.replace(/\s+/g, ' ').trim();
}
/**
 * How a client entity's geometries are split between the full model and its LOD
 * hull. `fullCount` bindings come first (the model), the rest are the hull.
 */
interface LodBinding {
    fullCount: number;
    /**
     * Camera-to-ROOT distance the controllers test: `lodDistance` plus the
     * entity's reach from its root (`LodHull.radiusBlocks`), so the camera is
     * at least `lodDistance` from every cube when the hull draws.
     */
    distance: number;
}
function clientEntity(id: string, bindings: MeshBinding[], opaqueMaterial = 'entity_alphablend', animations?: ClientAnimations, lod?: LodBinding): unknown {
    const materials: Record<string, string> = { default: opaqueMaterial };
    if (bindings.some(b => b.translucent)) materials.blend = 'entity_alphablend';
    if (bindings.some(b => b.alphaTest)) materials.cutout = 'entity_alphatest';
    const { textures } = textureKeys(bindings);
    const geometryMap: Record<string, string> = {};
    bindings.forEach((b, i) => { geometryMap[`mesh_${i}`] = b.geometryId; });
    // One shared empty geometry, declared once here: every LOD controller
    // selects it for the half of the pair that must not draw.
    if (lod) geometryMap.empty = LOD_EMPTY_GEOMETRY_ID;
    return {
        format_version: '1.10.0',
        'minecraft:client_entity': {
            description: {
                identifier: `${PACK_NAMESPACE}:${id}`,
                materials,
                textures,
                geometry: geometryMap,
                render_controllers: bindings.map((_, i) => `controller.render.${PACK_NAMESPACE}.${id}_mesh_${i}`),
                ...(animations ? { animations: animations.animations, scripts: {
                    ...(animations.initialize ? { initialize: animations.initialize } : {}),
                    ...(animations.preAnimation ? { pre_animation: animations.preAnimation } : {}),
                    animate: animations.animate,
                } } : {}),
                spawn_egg: { base_color: '#151515', overlay_color: '#f5c542' },
            },
        },
    };
}
/**
 * One render controller per geometry. With an LOD, each controller picks
 * between its own geometry and the shared empty one by camera distance, using
 * the documented `arrays.geometries` + indexed-`Array` mechanism:
 *   - https://learn.microsoft.com/en-us/minecraft/creator/reference/content/schemasreference/schemas/minecraftschema_render_controllers_1.8.0
 *     (`arrays.geometries`, `"geometry": "Array.<name>[<expr>]"`; the index is
 *     `max(0, expr) % size`, so a boolean expression selects element 0 or 1)
 *   - https://learn.microsoft.com/en-us/minecraft/creator/reference/content/molangreference/examples/molangconcepts/queryfunctions
 *     (the Mojang example `"geometry": "query.is_sheared ? geometry.sheared : geometry.woolly"` —
 *     a query IS read in this field; `query.distance_from_camera` is the query used here)
 *
 * Both arrays are `[own geometry, empty]`, so the full-detail controllers index
 * on `distance > D` (far → empty) and the hull controllers on `distance <= D`
 * (near → empty). Verified on the Pixel 8 Pro 2026-09-19: the query IS
 * evaluated in a geometry field, its unit is blocks, the switch shows at 26-28
 * blocks for D = 32, and the content log stays clean. The query measures the
 * camera to the entity's ROOT, so D is `lodDistance + radiusBlocks`
 * (`LodBinding.distance`), never the bare option: a bare 32 flipped 10303 to
 * its hull for a camera standing at the tracks (2026-09-21).
 */
function meshControllers(id: string, bindings: MeshBinding[], lod?: LodBinding, overlayColor?: Record<string, string>): unknown {
    const controllers: Record<string, unknown> = {};
    const { keyOf } = textureKeys(bindings);
    bindings.forEach((b, i) => {
        const lodPair = lod
            ? {
                arrays: { geometries: { 'Array.g': [`Geometry.mesh_${i}`, 'Geometry.empty'] } },
                geometry: `Array.g[query.distance_from_camera ${i < lod.fullCount ? '>' : '<='} ${lod.distance}]`,
            }
            : { geometry: `Geometry.mesh_${i}` };
        controllers[`controller.render.${PACK_NAMESPACE}.${id}_mesh_${i}`] = {
            ...lodPair,
            materials: [{ '*': b.translucent ? 'Material.blend' : b.alphaTest ? 'Material.cutout' : 'Material.default' }],
            textures: [`Texture.${keyOf[i]}`],
            ...(overlayColor ? { overlay_color: overlayColor } : {}),
        };
    });
    return {
        format_version: '1.8.0',
        render_controllers: controllers,
    };
}
function screenClient(id: string): unknown { return { format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, materials: { default: 'entity_emissive_alpha' }, textures: { default: 'textures/entity/craftmatic_screen' }, geometry: { default: `geometry.${PACK_NAMESPACE}.control_screen` }, render_controllers: ['controller.render.default'] } } }; }
const SCREEN_GEOMETRY = { format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: `geometry.${PACK_NAMESPACE}.control_screen`, texture_width: 1, texture_height: 1, visible_bounds_width: 2, visible_bounds_height: 2, visible_bounds_offset: [0, 1, 0] }, bones: [{ name: 'screen', pivot: [0, 0, 0], cubes: [{ origin: [-8, 0, -1], size: [16, 16, 2], uv: [0, 0] }] }] }] };
function screenBehavior(id: string): unknown { return { format_version: '1.20.80', 'minecraft:entity': { description: { identifier: `${PACK_NAMESPACE}:${id}`, is_spawnable: false, is_summonable: true }, components: { 'minecraft:type_family': { family: ['craftmatic_screen'] }, 'minecraft:health': { value: 20, max: 20 }, 'minecraft:collision_box': { width: 1, height: 1 }, 'minecraft:physics': { has_gravity: false, has_collision: false }, 'minecraft:persistent': {}, 'minecraft:nameable': {}, 'minecraft:interact': { interactions: [{ interact_text: 'action.interact.craftmatic_screen' }] } } } }; }
const SCREEN_SCRIPT = `import { world, system, BlockPermutation } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
function* toggleNearby(origin, dimension, kind, player) {
  let changed=0;
  for(let x=-10;x<=10;x++)for(let y=-6;y<=6;y++)for(let z=-10;z<=10;z++){
    let block; try{block=dimension.getBlock({x:Math.floor(origin.x+x),y:Math.floor(origin.y+y),z:Math.floor(origin.z+z)});}catch{continue;} if(!block)continue;
    const id=block.typeId;
    if(kind==='lights' && (id==='minecraft:redstone_lamp'||id==='minecraft:lit_redstone_lamp')) { block.setPermutation(BlockPermutation.resolve(id==='minecraft:redstone_lamp'?'minecraft:lit_redstone_lamp':'minecraft:redstone_lamp')); changed++; }
    if(kind==='doors' && id.includes('_door')) { const p=block.permutation; const open=p.getState('open_bit'); if(typeof open==='boolean'){block.setPermutation(p.withState('open_bit',!open));changed++;} }
    if((x+y+z)%32===0)yield;
  } player.sendMessage('Updated '+changed+' nearby '+kind+'.');
}
world.afterEvents.playerInteractWithEntity.subscribe(async ev=>{
  if(ev.target.typeId!==SCREEN_TYPE)return;
  let response;
  try{response=await new ActionFormData().title(ev.target.getDynamicProperty?.('craftmatic:label')||ev.target.nameTag||'Craftmatic computer').body('Connected build controls').button('Toggle lights').button('Toggle doors').button('Scanner vision').button('Vehicle status').show(ev.player);}
  catch{ev.player.sendMessage('Computer controls are unavailable right now.');return;}
  if(response.canceled)return;
  if(response.selection===2){try{if(ev.player.getEffect('minecraft:night_vision')){ev.player.removeEffect('minecraft:night_vision');ev.player.sendMessage('Scanner vision disabled.');}else{ev.player.addEffect('minecraft:night_vision',12000,{showParticles:false});ev.player.sendMessage('Scanner vision enabled for 10 minutes.');}}catch{ev.player.sendMessage('Scanner vision is unavailable right now.');}return;}
  if(response.selection===3){const vehicles=ev.target.dimension.getEntities({location:ev.target.location,maxDistance:64,families:['craftmatic_vehicle']});if(!vehicles.length){ev.player.sendMessage('No vehicles online within 64 blocks.');return;}ev.player.sendMessage('Vehicles online: '+vehicles.length);for(const vehicle of vehicles){const p=vehicle.location;ev.player.sendMessage((vehicle.getDynamicProperty?.('craftmatic:label')||vehicle.nameTag||vehicle.typeId)+' @ '+Math.floor(p.x)+', '+Math.floor(p.y)+', '+Math.floor(p.z));}return;}
  system.runJob(toggleNearby(ev.target.location,ev.target.dimension,response.selection===0?'lights':'doors',ev.player));
});`;

/**
 * The 10300 time machine's time circuits. Since 2026-09-25 the car itself is
 * a scripted car like every other (scripts/vehicles.js, `carStep`): this
 * runtime no longer drives it. It sets the car's top speed (the
 * `topSpeedProperty` dynamic property the vehicle runtime reads) just past
 * the armed jump speed, puts the circuit's state on the vehicle HUD
 * (`hudProperty`), measures the speed from the position delta and makes the
 * jump when an armed car reaches it.
 */
function timeMachineRuntime(config: TimeMachineConfig) {
  const MPH_PER_BLOCK_TICK = 20 * 2.236936, PREPARED_TTL_TICKS = 1200;
  const AREA_PREFIX = `cm_t${Array.from(config.typeId).reduce((n: number, c: string) => (n * 33 + c.charCodeAt(0)) >>> 0, 5381).toString(36)}`;
  const states = new Map<string, any>();
  let areaCounter = 0;
  const waitTicks = (ticks: number) => new Promise<void>(resolve => system.runTimeout(resolve, ticks));
  const dimensions = () => ['overworld', 'nether', 'the_end'].flatMap(id => { try { return [world.getDimension(id)]; } catch { return []; } });
  const vehicles = () => dimensions().flatMap(d => { try { return d.getEntities({ type: config.typeId }).filter((e: any) => e.typeId === config.typeId); } catch { return []; } });
  /**
   * Speed of the car over the 2-tick interval, from its position delta: the
   * vehicle runtime moves it by teleports, so `getVelocity()` reads ~0. A jump
   * of more than `teleportBlocks` in 2 ticks is a teleport (a time jump, the
   * wand), not motion: 10 blocks is 100 blocks/s, past any armed speed.
   */
  const riddenVelocity = (state: any, vehicle: any): { x: number; y: number; z: number } => {
    let loc: any;
    try { loc = vehicle.location; } catch { return { x: 0, y: 0, z: 0 }; }
    const last = state.lastPos;
    state.lastPos = { x: loc.x, y: loc.y, z: loc.z };
    if (!last) return { x: 0, y: 0, z: 0 };
    const measured = { x: (loc.x - last.x) / 2, y: (loc.y - last.y) / 2, z: (loc.z - last.z) / 2 };
    return Math.hypot(measured.x, measured.y, measured.z) * 2 > config.teleportBlocks ? { x: 0, y: 0, z: 0 } : measured;
  };
  const readNumber = (entity: any, key: string) => { const value = entity.getDynamicProperty?.(key); return typeof value === 'number' && Number.isFinite(value) ? value : undefined; };
  const stateFor = (entity: any) => {
    let state = states.get(entity.id);
    if (!state) {
      const x = readNumber(entity, 'craftmatic:time_x'), y = readNumber(entity, 'craftmatic:time_y'), z = readNumber(entity, 'craftmatic:time_z');
      state = { destination: x === undefined || y === undefined || z === undefined ? undefined : { x, y, z }, threshold: readNumber(entity, 'craftmatic:time_mph') ?? 88,
        armed: false, hud: '',
        loading: false, configuring: false, ready: false, failed: false, inFlight: false, hadRider: false,
        areaId: undefined, areaDimension: undefined, preparedAt: 0 };
      states.set(entity.id, state);
      entity.setDynamicProperty?.('craftmatic:time_armed', false);
    }
    return state;
  };
  const removeArea = async (state: any) => {
    if (!state.areaId || !state.areaDimension) return;
    try { state.areaDimension.runCommand(`tickingarea remove ${state.areaId}`); } catch {}
    state.areaId = undefined; state.areaDimension = undefined; state.ready = false;
    await waitTicks(2);
  };
  const prepareDestination = async (vehicle: any, state: any) => {
    if (!state.destination || state.loading) return;
    state.loading = true; state.ready = false;
    await removeArea(state);
    const d = vehicle.dimension, p = state.destination, range = d.heightRange;
    const half = Math.max(config.width, config.length) / 2;
    const x0 = Math.floor(p.x - half), x1 = Math.ceil(p.x + half), z0 = Math.floor(p.z - half), z1 = Math.ceil(p.z + half);
    const y0 = Math.floor(p.y), y1 = Math.ceil(p.y + config.height);
    if (!range || y0 < range.min || y1 >= range.max) { state.loading = false; throw new Error(`Vehicle must fit between Y ${range?.min ?? '?'} and ${(range?.max ?? 0) - 1}.`); }
    const name = `${AREA_PREFIX}_${(++areaCounter).toString(36)}`;
    try {
      const result = d.runCommand(`tickingarea add ${x0} ${y0} ${z0} ${x1} ${y0} ${z1} ${name} true`);
      if (result?.successCount === 0) throw new Error('destination ticking area could not be created');
      state.areaId = name; state.areaDimension = d;
      await waitTicks(2);
      let loaded = false;
      const probes: any[] = [];
      for (let cx = Math.floor(x0 / 16); cx <= Math.floor(x1 / 16); cx++) for (let cz = Math.floor(z0 / 16); cz <= Math.floor(z1 / 16); cz++)
        probes.push({ x: Math.max(x0, Math.min(x1, cx * 16 + 8)), y: y0, z: Math.max(z0, Math.min(z1, cz * 16 + 8)) });
      for (let elapsed = 0; elapsed < 200; elapsed += 2) {
        try { loaded = probes.every(probe => !!d.getBlock(probe)); } catch { loaded = false; }
        if (loaded) break;
        await waitTicks(2);
      }
      if (!loaded) throw new Error('destination did not load within 10 seconds');
      const clear = Array.from({ length: y1 - y0 + 1 }, (_, dy) => dy).every(dy => { try { const block = d.getBlock({ x: Math.floor(p.x), y: y0 + dy, z: Math.floor(p.z) }); return !!block && ['minecraft:air', 'minecraft:cave_air', 'minecraft:void_air'].includes(block.typeId); } catch { return false; } });
      if (!clear) throw new Error('destination vehicle-height clearance is obstructed; choose open ground');
      state.ready = true; state.preparedAt = tick;
    } catch (error) {
      await removeArea(state);
      throw error;
    } finally { state.loading = false; }
  };
  const findVehicle = (player: any) => {
    const candidates = (() => { try { return player.dimension.getEntities({ type: config.typeId, location: player.location, maxDistance: 32 }).filter((e: any) => e.typeId === config.typeId); } catch { return []; } })();
    return candidates.find((vehicle: any) => { try { return vehicle.getComponent('minecraft:rideable')?.getRiders().some((rider: any) => rider.id === player.id); } catch { return false; } }) ?? candidates[0];
  };
  async function showTimeMachineControls(player: any) {
    const vehicle = findVehicle(player);
    if (!vehicle) { player.sendMessage('No 10300 Time Machine is mounted or within 32 blocks.'); return; }
    const state = stateFor(vehicle), here = vehicle.location, current = state.destination ?? { x: Math.floor(here.x), y: Math.floor(here.y), z: Math.floor(here.z) };
    if (state.configuring || state.loading || state.inFlight) { player.sendMessage('Time Machine controls are busy. Try again in a moment.'); return; }
    state.configuring = true;
    let response;
    try {
      response = await new ModalFormData().title('10300 Time Machine')
        .textField('Destination X', '0', { defaultValue: String(current.x) })
        .textField('Destination Y', '64', { defaultValue: String(current.y) })
        .textField('Destination Z', '0', { defaultValue: String(current.z) })
        .slider('Teleport speed (mph) · mph = blocks/sec × 2.236936', 10, 150, { defaultValue: state.threshold, valueStep: 1 }).show(player);
    } catch { state.configuring = false; player.sendMessage('Time Machine controls are unavailable right now.'); return; }
    if (response.canceled) { state.configuring = false; return; }
    const values = response.formValues ?? [], x = Number(values[0]), y = Number(values[1]), z = Number(values[2]), threshold = Number(values[3]);
    if (![x, y, z, threshold].every(Number.isFinite) || [x, y, z].some(value => Math.abs(value) >= 30000000) || threshold < 10 || threshold > 150) { state.configuring = false; player.sendMessage('Use coordinates within +/-29,999,999 and a speed from 10 to 150 mph.'); return; }
    await removeArea(state);
    state.destination = { x, y, z }; state.threshold = threshold; state.armed = true; state.failed = false; state.owner = player;
    try { state.hadRider = !!vehicle.getComponent('minecraft:rideable')?.getRiders?.().some((rider: any) => rider.id === player.id); } catch { state.hadRider = false; }
    for (const [key, value] of [['craftmatic:time_x', x], ['craftmatic:time_y', y], ['craftmatic:time_z', z], ['craftmatic:time_mph', threshold]] as const) vehicle.setDynamicProperty?.(key, value);
    vehicle.setDynamicProperty?.('craftmatic:time_armed', true);
    player.sendMessage(`Time circuit set to ${x}, ${y}, ${z} at ${threshold} mph. Loading destination…`);
    try { await prepareDestination(vehicle, state); player.sendMessage('Destination ready. Accelerate forward to engage.'); }
    catch (error) { state.armed = false; state.failed = true; vehicle.setDynamicProperty?.('craftmatic:time_armed', false); player.sendMessage(`Time circuit unavailable: ${error instanceof Error ? error.message : String(error)} Set the circuit again to retry.`); }
    finally { state.configuring = false; }
  }
  const teleport = async (vehicle: any, state: any, riders: any[]) => {
    state.armed = false; state.inFlight = true; vehicle.setDynamicProperty?.('craftmatic:time_armed', false);
    try { vehicle.dimension?.spawnParticle?.('minecraft:sonic_explosion', vehicle.location); } catch {}
    try { vehicle.dimension?.playSound?.('random.explode', vehicle.location, { volume: 1, pitch: 0.8 }); } catch {}
    try { vehicle.dimension?.playSound?.('beacon.activate', vehicle.location, { volume: 1, pitch: 1.2 }); } catch {}
    const p = state.destination, rotation = vehicle.getRotation?.();
    try {
      let moved = false;
      try { moved = vehicle.tryTeleport({ x: p.x, y: p.y, z: p.z }, { dimension: vehicle.dimension, rotation, checkForBlocks: true }); } catch {}
      if (!moved) { for (const rider of riders) rider.sendMessage?.('Time jump blocked at the destination. Set the circuit again to retry.'); return; }
      await waitTicks(1);
      const rideable = vehicle.getComponent('minecraft:rideable');
      let complete = true;
      for (const rider of riders) {
        let mounted = false;
        try { mounted = !!rideable?.getRiders?.().some((current: any) => current.id === rider.id); } catch {}
        if (!mounted) {
          try { rider.tryTeleport({ x: p.x, y: p.y + 1, z: p.z }, { dimension: vehicle.dimension, checkForBlocks: true }); mounted = rideable?.addRider?.(rider) !== false; } catch { mounted = false; }
        }
        complete = complete && mounted;
      }
      try { vehicle.dimension?.spawnParticle?.('minecraft:sonic_explosion', { x: p.x, y: p.y, z: p.z }); } catch {}
      try { vehicle.dimension?.playSound?.('beacon.power', { x: p.x, y: p.y, z: p.z }, { volume: 1, pitch: 1 }); } catch {}
      for (const rider of riders) rider.sendMessage?.(complete ? `Time jump complete at ${state.threshold} mph.` : 'Vehicle moved, but a rider could not be remounted. Move to open ground before trying again.');
    } finally { await removeArea(state); state.inFlight = false; }
  };
  let tick = 0;
  system.runInterval(() => {
    tick += 2;
    const seen = new Set<string>();
    for (const vehicle of vehicles()) {
      seen.add(vehicle.id);
      const state = stateFor(vehicle), rideable = vehicle.getComponent('minecraft:rideable'), riders = rideable?.getRiders?.() ?? [];
      const rider = riders.find((entity: any) => entity.typeId === 'minecraft:player') ?? riders[0];
      const velocity = riddenVelocity(state, vehicle);
      if (rider) state.hadRider = true;
      if (((state.hadRider && !rider) || (state.ready && tick - state.preparedAt > PREPARED_TTL_TICKS)) && state.areaId && !state.loading && !state.inFlight) {
        state.armed = false; vehicle.setDynamicProperty?.('craftmatic:time_armed', false); void removeArea(state);
        state.owner?.sendMessage?.('Time circuit expired or rider dismounted. Set it again before accelerating.');
      }
      // The car's top speed: just past the jump speed, so full stick reaches it (and 88 mph with the circuit off).
      const top = Math.max(88, state.threshold) * config.topMargin / 2.236936;
      if (state.top !== top) { state.top = top; try { vehicle.setDynamicProperty?.(config.topSpeedProperty, top); } catch {} }
      // The circuit's state on the vehicle HUD (scripts/vehicles.js appends it); written only when it changes.
      const hud = state.armed ? (state.ready ? `§d[ARMED ${state.threshold} MPH]§r` : '§e[LOADING DESTINATION]§r') : '§8[TIME CIRCUIT OFF]§r';
      if (state.hud !== hud) { state.hud = hud; try { vehicle.setDynamicProperty?.(config.hudProperty, hud); } catch {} }
      if (state.inFlight) continue;
      // Speed along the car's own heading (Bedrock yaw: forward = (-sin, cos)).
      let yaw = 0;
      try { yaw = vehicle.getRotation().y * Math.PI / 180; } catch {}
      const forwardMph = Math.max(0, velocity.x * -Math.sin(yaw) + velocity.z * Math.cos(yaw)) * MPH_PER_BLOCK_TICK;
      // (No spark trail over 60 mph: `minecraft:electric_spark_particle` reads a
      // `variable.direction` this script cannot pass, and logged three Molang
      // errors per spawn on the Pixel, 2026-09-25.)
      if (rider && state.armed && state.ready && !state.failed && forwardMph >= state.threshold) { state.inFlight = true; void teleport(vehicle, state, riders); }
    }
    for (const [id, state] of states) if (!seen.has(id)) { if (state.areaId && !state.inFlight) void removeArea(state); states.delete(id); }
  }, 2);
  return showTimeMachineControls;
}

/** What the time circuits know: the car type, its size (the destination clearance) and the vehicle runtime's hooks. */
interface TimeMachineConfig {
    typeId: string; width: number; height: number; length: number;
    /** Dynamic property the vehicle runtime reads as the car's top speed (`VEHICLE_DYNAMIC.topSpeed`). */
    topSpeedProperty: string;
    /** Dynamic property the vehicle runtime appends to its HUD (`VEHICLE_DYNAMIC.hud`). */
    hudProperty: string;
    /** Top speed as a multiple of the jump speed, so a full stick passes it (`TIME_MACHINE.TOP_MARGIN`). */
    topMargin: number;
    /** A move longer than this over 2 ticks is a teleport, not speed (`TIME_MACHINE.TELEPORT_BLOCKS`). */
    teleportBlocks: number;
}
/**
 * The time circuit's numbers: the car tops out 3 % past its jump speed (88 mph
 * by default, so 40.5 blocks/s), and a position jump over 10 blocks in 2 ticks
 * (100 blocks/s, past the 150 mph slider's 67) is a teleport.
 */
export const TIME_MACHINE = { TOP_MARGIN: 1.03, TELEPORT_BLOCKS: 10 } as const;
const timeMachineScript = (config: TimeMachineConfig) => `import { world, system } from "@minecraft/server";\nimport { ModalFormData } from "@minecraft/server-ui";\nconst showTimeMachineControls = (${timeMachineRuntime.toString()})(${JSON.stringify(config)});\nexport { showTimeMachineControls };\n`;

/**
 * What the rotorcraft driver script is told: its types, the boost-feedback
 * cooldown and the descend events. A `flyer` (a canon mount's cloud) rides the
 * same native controller with its own HUD word and cloud puffs in place of the
 * rotor's sound and flame.
 */
interface VehicleDriverConfig {
  vehicles: Array<{ typeId: string; kind: 'car' | 'plane' | 'boat'; label: string; motion?: 'rotor' | 'flyer'; hud?: string; /** A rotorcraft's doors and hatches (vehicle-parts.ts), part k on `craftmatic:vpart_<k>`. */ parts?: VehiclePartRuntime[] }>;
  /** The moving parts' constants and property prefix; absent: no native vehicle carries parts. */
  parts?: VehiclePartParams & { propertyPrefix: string };
  boostCooldownTicks: number; descendOn: string; descendOff: string; puffParticle?: string;
  /** The rider's look pitch (degrees down) past which the descend group goes in, so Jump dives (`FLYER.DIVE_PITCH_DEG`). */
  divePitchDeg: number;
  /** Ticks after boarding during which the HUD shows the mount's name and hint instead of the speed line (`FLYER.RIDE_HINT_TICKS`). */
  rideHintTicks: number;
  /** The HUD speed is the mean over the position changes of this many ticks (`DRIVER_SPEED_WINDOW_TICKS`). */
  speedWindowTicks: number;
  /** A position change longer than this between two samples is a teleport, not motion (`DRIVER_TELEPORT_BLOCKS`). */
  teleportBlocks: number;
  /** How far under the mount the HUD looks for the ground its ALT is measured from (`DRIVER_ALT_SCAN_BLOCKS`). */
  altScanBlocks: number;
  /** The drag reading's numbers (`FREE_LOOK`: the lag the look is read against, the mount's settle) and the steering's (`NATIVE_STEER`). */
  freeLook: FreeLookParams;
  steer: NativeSteerParams;
  /** The mount's dynamic property the held heading is written to every tick, for the chase camera (`NATIVE_HEADING_PROPERTY`). */
  headingProperty: string;
  /**
   * A player who leaves a native mount with no solid block within `dropBlocks` under the feet is given slow falling
   * for `ticks` (`FLYER.DISMOUNT_DROP_BLOCKS` / `DISMOUNT_SLOW_FALL_TICKS`, as off the flyer's cloud and the coaster).
   */
  dismountFloat: { dropBlocks: number; ticks: number };
}
/** Ticks between two Jump effects (sound and flame) of a rotorcraft. */
export const ROTOR_BOOST_COOLDOWN_TICKS = 30;
/**
 * The driver HUD's speed is the position delta over the changes of the last
 * `DRIVER_SPEED_WINDOW_TICKS` ticks, never over one 2-tick interval: a native
 * mount is client-authoritative and its server position moves in BURSTS, so a
 * per-interval delta read 0 / 24.9 / 60.2 / 99.0 mph on the Nimbus at ~10
 * blocks/s (Saga, 2026-09-29, `output/nimbus-saga-0929/flight-hud-strip.jpg`).
 * A mean between the first and the last position CHANGE inside the window is
 * the true speed whatever the burst cadence. A vehicle whose position has not
 * changed for a whole window is standing.
 */
export const DRIVER_SPEED_WINDOW_TICKS = 20;
/** A jump longer than this between two consecutive samples (2 ticks apart) is a teleport - the wand, a reload - and resets the window. */
export const DRIVER_TELEPORT_BLOCKS = 5;
/**
 * The native driver HUD's ALT is the height over the first solid block or
 * liquid within this many blocks under the mount (`--` past it, or over an
 * unloaded block), as a ship's is its height over the ground: the Nimbus
 * showed the world y (`ALT -59` on the ground of a flat world, Saga 30j).
 */
export const DRIVER_ALT_SCAN_BLOCKS = 64;
/**
 * The vanilla particle a flyer puffs: the white cloud an entity's water
 * evaporation makes (`minecraft:water_evaporation_actor_emitter`); the summon
 * and fade puffs of scripts/flyer.js are the same. TODO(flyer): the name is
 * from the vanilla resource pack's particle list, not yet seen on a device;
 * `spawnParticle` is wrapped, so a wrong name costs the puff and nothing else.
 */
export const FLYER_PUFF_PARTICLE = 'minecraft:water_evaporation_actor_emitter';
/** The summon's and the fade's sounds: vanilla sound ids (`firework.launch` is device-proven for the rotor's Jump). */
export const FLYER_SOUNDS = { spawn: 'random.pop', fade: 'random.fizz' } as const;

/**
 * Runs in the pack for the vehicles that keep a NATIVE controller - since
 * 2026-09-25 only a rotorcraft (the Happy Ghast hover) and a flyer's cloud;
 * every car, hover craft, boat and fixed wing is scripts/vehicles.js. Every
 * 2 ticks it swaps the climb/descend component group (stick back + Jump
 * descends), plays the rotor's effects, shows the HUD and logs telemetry.
 * Every tick it holds the mount's HEADING (`steer`: vehicle-free-look.ts
 * `nativeSteerStep`): the controller's own chase of the rider's look never
 * ends on this seat, because the device turns the look round with the mount
 * (the Nimbus spun for 40 s after one swipe, Saga 30l), so the script writes
 * the heading every tick; a drag turns the heading by the drag and stops.
 * The controller moves the mount in the BODY's frame (quirk
 * `hover-stick-body-frame`, Saga 30m), so the heading is where forward
 * flies; it is written to `headingProperty` too, and the chase camera
 * (vehicle-camera.js) looks along it - not along the rider's look, which
 * the carry leaves off the heading by every drag ever made.
 */
function vehicleDriverRuntime(config: VehicleDriverConfig, look: typeof freeLookStep, lookStart: typeof freeLookStart, steerStart: typeof nativeSteerStart, steer: typeof nativeSteerStep) {
  const MPH_PER_BLOCK_TICK = 20 * 2.236936;
  const telemetry = { on: false, every: 20 };
  try {
    system.afterEvents.scriptEventReceive.subscribe((ev: any) => {
      if (ev.id === 'craftmatic:vehicle_telemetry') { const m = String(ev.message || '').trim(); telemetry.on = m !== 'off'; telemetry.every = m === 'fast' ? 4 : 20; }
    }, { namespaces: ['craftmatic'] });
  } catch {}
  const vehiclesByType = new Map(config.vehicles.map((v: any) => [v.typeId, v]));
  const states = new Map<string, any>();
  /**
   * Speed of a rider-driven vehicle. A native mount's movement is client-authoritative,
   * so the server's `getVelocity()` reads ~0 while it visibly flies, and its position
   * arrives in bursts (several ticks of motion in one step, then nothing): a delta over
   * one 2-tick interval read up to 4x the true speed on the Nimbus (Saga, 2026-09-29).
   * Keep the positions at which it MOVED over the last `speedWindowTicks` and read the
   * mean between the first and the last of them; no move for a whole window is
   * standing. A jump over `teleportBlocks` between two samples is a teleport, not motion.
   */
  const riddenVelocity = (state: any, vehicle: any, now: number): { x: number; y: number; z: number } => {
    let reported = { x: 0, y: 0, z: 0 };
    try { reported = vehicle.getVelocity?.() ?? reported; } catch {}
    let loc: any;
    try { loc = vehicle.location; } catch { return reported; }
    const cur = { t: now, x: loc.x, y: loc.y, z: loc.z };
    const moves: Array<{ t: number; x: number; y: number; z: number }> = state.moves ?? (state.moves = []);
    const last = moves[moves.length - 1];
    if (!last) { moves.push(cur); return reported; }
    const step = Math.hypot(cur.x - last.x, cur.y - last.y, cur.z - last.z);
    if (step > config.teleportBlocks) { moves.length = 0; moves.push(cur); return reported; }
    if (step > 1e-4) {
      // The first move after a stand of more than a window: the motion began somewhere in
      // the last window, so the anchor is put a window back (a ramp up over a second, never
      // a spike from a stale anchor minutes old or from the burst read over 2 ticks).
      if (now - last.t > config.speedWindowTicks) { moves.length = 0; moves.push({ ...last, t: now - config.speedWindowTicks }); }
      moves.push(cur);
    }
    // Keep the oldest move inside the window and the one before it (two moves make a speed).
    while (moves.length > 2 && moves[1]!.t <= now - config.speedWindowTicks) moves.shift();
    const newest = moves[moves.length - 1]!, oldest = moves[0]!;
    const span = newest.t - oldest.t;
    if (newest.t <= now - config.speedWindowTicks || span <= 0) return reported;
    const measured = { x: (newest.x - oldest.x) / span, y: (newest.y - oldest.y) / span, z: (newest.z - oldest.z) / span };
    return Math.hypot(measured.x, measured.z) >= Math.hypot(reported.x, reported.z) ? measured : reported;
  };
  const dimensions = () => ['overworld', 'nether', 'the_end'].flatMap(id => {
    try { return [world.getDimension(id)]; } catch { return []; }
  });
  /** Height of `loc` over the first solid or liquid block under it within `altScanBlocks`, rounded; '--' when none is known (an unloaded block is not ground). */
  const altitude = (dim: any, loc: any): string => {
    const x = Math.floor(loc.x), z = Math.floor(loc.z), top = Math.floor(loc.y);
    for (let dy = 0; dy <= config.altScanBlocks; dy++) {
      let b: any;
      try { b = dim.getBlock({ x, y: top - dy, z }); } catch { return '--'; }
      if (!b) return '--';
      if (!b.isAir) return String(Math.max(0, Math.round(loc.y - (top - dy + 1))));
    }
    return '--';
  };
  const activeVehicles = () => dimensions().flatMap(d => config.vehicles.flatMap(v => {
    try { return d.getEntities({ type: v.typeId }).filter((e: any) => e.typeId === v.typeId).map((e: any) => ({ vehicle: e, config: v })); } catch { return []; }
  }));

  /**
   * Each ridden mount's drag steering (vehicle-free-look.ts `nativeSteerStep`), keyed by the mount: a new rider
   * starts it on the mount's heading with the seat's settle (quirk `mount-snaps-rider-yaw`). The heading is written
   * to the mount EVERY tick, so Bedrock's own chase of the rider's look (quirk `hover-turn-chase`, 0.144 of the
   * offset a tick) is undone each tick - on this seat the device turns the rider's look round with the mount, so
   * the chase never ends: one swipe spun the Nimbus at 6.5 degrees a tick for 40 s (Saga 30l, FIG-08). A drag turns
   * the heading by the drag and stops; the stick flies along the heading (the body's frame, Saga 30m) and the chase
   * camera looks along it (`headingProperty`), so forward flies where the view looks.
   */
  const steering = new Map<string, { riderId: string; state: any }>();
  system.runInterval(() => {
    const seen = new Set<string>();
    for (const { vehicle } of activeVehicles()) {
      let riders: any[] = [];
      try { riders = vehicle.getComponent('minecraft:rideable')?.getRiders?.() ?? []; } catch {}
      const rider = riders.find((e: any) => e.typeId === 'minecraft:player');
      if (!rider) continue;
      let id = '', riderId = '', vy = 0, pr: any = { x: 0, y: 0 };
      try { id = String(vehicle.id); vy = Number(vehicle.getRotation().y) || 0; } catch { continue; }
      try { riderId = String(rider.id); pr = rider.getRotation(); } catch {}
      seen.add(id);
      let st = steering.get(id);
      if (!st || st.riderId !== riderId) { st = { riderId, state: steerStart(vy, config.freeLook.MOUNT_SETTLE_TICKS, lookStart) }; steering.set(id, st); }
      const r = steer(st.state, { riderYaw: Number(pr.y) || 0, riderPitch: Number(pr.x) || 0 }, config.steer, config.freeLook, look);
      st.state = r.state;
      // A mount that refuses the Script API's rotation is left to its controller (nothing else turns it).
      try { vehicle.setRotation({ x: 0, y: r.yaw }); } catch {}
      // The chase camera's yaw (vehicle-camera.js): the heading forward flies along, never the carried look.
      try { vehicle.setDynamicProperty(config.headingProperty, r.yaw); } catch {}
    }
    for (const id of [...steering.keys()]) if (!seen.has(id)) steering.delete(id);
  }, 1);

  /** Whether a solid block lies within `dismountFloat.dropBlocks` under the feet at `loc` (an unloaded block counts as none: the effect is harmless on the ground). */
  const groundUnder = (dim: any, loc: any): boolean => {
    const x = Math.floor(loc.x), z = Math.floor(loc.z), feet = Math.floor(loc.y);
    for (let dy = 0; dy <= config.dismountFloat.dropBlocks; dy++) {
      try { const b = dim.getBlock({ x, y: feet - dy, z }); if (b && !b.isAir && !b.isLiquid) return true; } catch { /* unloaded: no ground known */ }
    }
    return false;
  };
  /**
   * The players aboard each mount at the last interval, so one who left (sneak, an eject) is seen at the next. The
   * Script API has no dismount event, so the riders are polled, as the flyer's cloud does (bedrock-flyer.ts). A
   * native rotorcraft hovers wherever it is left: a sneak off 6 blocks over the street dropped the census child
   * 6.51 blocks (6194, 2026-11-16), so a rider who leaves one in the air floats down.
   */
  const aboard = new Map<string, Map<string, any>>();
  const floatDown = (player: any): void => {
    // Off the mount and onto another (a hop, bedrock-ride-hop.ts): not falling.
    try { if (player.getComponent('minecraft:riding')?.entityRidingOn) return; } catch { /* not riding */ }
    let dim: any, loc: any;
    try { dim = player.dimension; loc = player.location; } catch { return; }
    if (groundUnder(dim, loc)) return;
    try { player.addEffect('slow_falling', config.dismountFloat.ticks, { amplifier: 0, showParticles: false }); } catch { /* no effect */ }
    try { player.onScreenDisplay.setActionBar('Floating down'); } catch { /* no HUD */ }
  };
  let tick = 0;
  system.runInterval(() => {
    tick += 2;
    const live = new Set<string>();
    for (const { vehicle, config: cfg } of activeVehicles()) {
      let riders: any[] = [];
      try { riders = vehicle.getComponent('minecraft:rideable')?.getRiders?.() ?? []; } catch {}
      // Who left since the last interval: floated down if nothing is under them.
      let vid = '';
      try { vid = String(vehicle.id); } catch { /* gone */ }
      if (vid) {
        live.add(vid);
        const now = new Map<string, any>();
        for (const r of riders) { try { if (r.typeId === 'minecraft:player') now.set(String(r.id), r); } catch { /* gone */ } }
        for (const [pid, p] of aboard.get(vid) ?? []) if (!now.has(pid)) floatDown(p);
        if (now.size) aboard.set(vid, now); else aboard.delete(vid);
      }
      const rider = riders.find((e: any) => e.typeId === 'minecraft:player') ?? riders[0];
      if (!rider) {
        // Nobody aboard ends the ride: the next rider, the same player back on this
        // cloud included, opens with the hint again. Left set, the rider compare below
        // never fired for a remount and the HUD went straight to the speed line
        // (Pixel, 2026-09-29, `output/nimbus-pixel-0929/dive-video-strip.jpg`).
        const idle = states.get(vehicle.id);
        if (idle) { idle.riderId = undefined; idle.rideStart = undefined; }
        continue;
      }
      const flyer = cfg.motion === 'flyer';
      let state = states.get(vehicle.id);
      if (!state) { state = { boostCooldown: 0 }; states.set(vehicle.id, state); }
      if (state.boostCooldown > 0) state.boostCooldown -= 2;
      // A new rider (or the same one back on) starts a ride: the HUD opens with the mount's name and hint.
      let riderId = '';
      try { riderId = String(rider.id); } catch {}
      if (state.riderId !== riderId) { state.riderId = riderId; state.rideStart = tick; }
      const vel = riddenVelocity(state, vehicle, tick);
      const mph = Math.hypot(vel.x, vel.z) * MPH_PER_BLOCK_TICK;
      let jump = false, forwardInput = 0, steerInput = 0, pitch = 0;
      try {
        const m = rider.inputInfo?.getMovementVector?.();
        forwardInput = m?.y ?? 0;
        steerInput = m?.x ?? 0;
        jump = !!(rider.isJumping || rider.inputInfo?.getButtonState?.('Jump') === 'Pressed');
      } catch {}
      try { pitch = Number(rider.getRotation?.()?.x) || 0; } catch {}
      // Descend: pull the stick BACK and hold Jump, or LOOK DOWN past `divePitchDeg` (pitch
      // is positive downwards) and hold Jump. The entity's `craftmatic:descending` group
      // makes Jump's vertical action negative while it is added (behaviorEntity); it is
      // removed the moment the stick returns and the look levels, so Jump climbs again.
      // The native hover controller does not turn the look pitch into descent on its
      // own (26.52, Saga 2026-09-29: "LOOK DOWN: DIVE" did nothing); the group does.
      const wantDescend = (jump && forwardInput < -0.1) || (cfg.kind === 'plane' && pitch > config.divePitchDeg);
      if (wantDescend !== !!state.descending) {
        state.descending = wantDescend;
        try { vehicle.triggerEvent?.(wantDescend ? config.descendOn : config.descendOff); } catch {}
      }
      // Jump feedback: the climb itself is native (`vertical_movement_action`).
      // A flyer puffs a cloud under itself instead of the rotor's flame and bang.
      if (jump && state.boostCooldown <= 0 && forwardInput >= 0 && !state.descending) {
        state.boostCooldown = config.boostCooldownTicks;
        if (flyer) {
          try { const l = vehicle.location; vehicle.dimension?.spawnParticle?.(config.puffParticle, { x: l.x, y: l.y - 0.1, z: l.z }); } catch {}
        } else {
          try { vehicle.dimension?.playSound?.('firework.launch', vehicle.location, { volume: 0.8, pitch: 1.2 }); } catch {}
          try { vehicle.dimension?.spawnParticle?.('minecraft:campfire_smoke_particle', vehicle.location); } catch {}
        }
      }
      // The rotor's sound, pitched with speed; a flyer leaves soft puffs behind it instead.
      if (forwardInput > 0.1 && mph > 1.5 && tick % 10 === 0) {
        if (flyer) {
          try { const l = vehicle.location; vehicle.dimension?.spawnParticle?.(config.puffParticle, { x: l.x + (Math.random() - 0.5) * 0.8, y: l.y - 0.1, z: l.z + (Math.random() - 0.5) * 0.8 }); } catch {}
        } else {
          try { vehicle.dimension?.playSound?.('elytra.loop', vehicle.location, { volume: 0.38, pitch: Math.min(1.8, 0.8 + (mph / 50) * 0.8) }); } catch {}
        }
      }
      // Telemetry (/scriptevent craftmatic:vehicle_telemetry on|fast|off): one CMVT line a second
      // (every 4 ticks with `fast`), with the rider's own yaw beside the vehicle's.
      if (telemetry.on && tick % telemetry.every === 0) {
        try {
          const l = vehicle.location, r = vehicle.getRotation?.() ?? { y: 0 };
          let riderYaw = NaN, riderPitch = NaN;
          try { const rr = rider.getRotation(); riderYaw = Math.round(rr.y); riderPitch = Math.round(rr.x); } catch {}
          // The steering beside the raw yaws: the heading the script holds, the look's offset from it (the carry
          // keeps it after a drag), the probe's verdict (carried / free / unknown) with its tries, a free body's
          // drag still to turn.
          const st = steering.get(String(vehicle.id))?.state;
          const steerRow = st ? { heading: Math.round(st.heading), off: Math.round(((riderYaw - st.heading + 180) % 360 + 360) % 360 - 180), verdict: st.verdict ?? 'unknown', tries: st.tries, probing: !!st.probe, budget: Math.round(st.budget) } : undefined;
          console.warn(`CMVT ${JSON.stringify({ type: vehicle.typeId, t: tick, x: Math.round(l.x * 100) / 100, y: Math.round(l.y * 100) / 100, z: Math.round(l.z * 100) / 100, yaw: Math.round(r.y), riderYaw, riderPitch, descending: !!state.descending, mph: Math.round(mph * 10) / 10, input: { x: Math.round(steerInput * 100) / 100, y: Math.round(forwardInput * 100) / 100, jump }, steer: steerRow })}`);
        } catch {}
      }
      // The HUD (ASCII only: the Pixel's HUD font drew emoji as empty boxes, 2026-09-25).
      // For the first `rideHintTicks` of a ride it is the mount's name and hint (the
      // summon's own action bar was overwritten by this line within 4 ticks); while the
      // descend group is in, Jump goes down, and the line says so. A drag steers: the rider is held in
      // the default control scheme (vehicle-camera.js `RIDER_SCHEME`), where a drag turns the look the
      // mount flies along and the stick's left/right strafes - it no longer turns (Saga 30k, the Nimbus).
      if (tick % 4 === 0) {
        const word = flyer ? cfg.hud || 'CLOUD' : 'HELI';
        const hint = tick - state.rideStart < config.rideHintTicks;
        const tag = state.descending ? ' · §a[JUMP: DESCEND]§r' : ' · §a[DRAG: STEER · JUMP: CLIMB · LOOK DOWN + JUMP: DIVE]§r';
        const aboard = riders.length > 1 ? ` · §d[${riders.length} ABOARD]§r` : '';
        const hud = hint ? `§e${word}!§r Drag to steer, Jump climbs, look down + Jump dives, sneak gets off`
          : `§l${word}§r §e${mph.toFixed(1)} mph§r · §bALT ${altitude(vehicle.dimension, vehicle.location)}§r${aboard}${tag}`;
        for (const r of riders) { try { r.onScreenDisplay?.setActionBar?.(hud); } catch {} }
      }
    }
  }, 2);
  try {
    world.afterEvents?.entityHitEntity?.subscribe?.((ev: any) => {
      try { if (vehiclesByType.has(ev.hitEntity?.typeId)) ev.hitEntity.dimension?.playSound?.('note.bell', ev.hitEntity.location, { volume: 0.8, pitch: 1.2 }); } catch {}
    });
  } catch {}
}

/**
 * A native ROTORCRAFT's doors and hatches (vehicle-parts.ts; audit A-02): the device flies it, so this runtime - shipped
 * in vehicle-driver.js only when a native vehicle carries parts, beside `vehicleDriverRuntime` and leaving it untouched -
 * answers a tap (a hit) on a PARKED one with the scripted vehicles' own pick (`pickVehiclePart`), and every
 * `CHECK_TICKS` shuts each swinging part of one that moves (its position stepped over `CLOSE_SPEED`, a teleport aside).
 * Its lean is not followed (a parked rotorcraft is level: its nose-down lean follows ground speed).
 */
function nativeVehiclePartsRuntime(config: VehicleDriverConfig, pickPart: typeof pickVehiclePart): void {
  const P = config.parts;
  if (!P) return;
  const CHECK_TICKS = 2;
  const byType = new Map<string, any>(config.vehicles.filter(v => v.parts?.length).map(v => [v.typeId, v]));
  const last = new Map<string, { x: number; y: number; z: number }>();
  const moving = new Set<string>();
  const valueOf = (e: any, i: number): number => { try { return Number(e.getProperty(P.propertyPrefix + i)) || 0; } catch { return 0; } };
  const sound = (e: any, id: string): void => { try { e.dimension.playSound(id, e.location, { volume: 1, pitch: 1 }); } catch { /* sound unknown */ } };
  system.runInterval(() => {
    const dims = new Map<string, any>();
    try { for (const pl of world.getAllPlayers()) if (pl) dims.set(pl.dimension.id, pl.dimension); } catch { /* none */ }
    for (const dim of dims.values()) for (const [type, cfg] of byType) {
      let list: any[] = [];
      try { list = dim.getEntities({ type }); } catch { continue; }
      for (const e of list) {
        let l: any;
        try { l = e.location; } catch { continue; }
        const q = last.get(e.id);
        last.set(e.id, { x: l.x, y: l.y, z: l.z });
        const step = q ? Math.hypot(l.x - q.x, l.y - q.y, l.z - q.z) / CHECK_TICKS : 0;
        const moves = step <= config.teleportBlocks && step * 20 > P.CLOSE_SPEED;
        if (!moves) { moving.delete(e.id); continue; }
        moving.add(e.id);
        cfg.parts.forEach((part: any, i: number) => {
          if (!part.closes || valueOf(e, i) === 0) return;
          try { e.setProperty(P.propertyPrefix + i, 0); sound(e, 'random.door_close'); } catch { /* not declared */ }
        });
      }
    }
  }, CHECK_TICKS);
  try {
    world.afterEvents.entityHitEntity.subscribe((ev: any) => {
      const vehicle = ev.hitEntity, player = ev.damagingEntity, cfg = byType.get(vehicle?.typeId);
      if (!cfg || player?.typeId !== 'minecraft:player' || moving.has(vehicle.id)) return;
      try {
        const loc = vehicle.location, yaw = Number(vehicle.getRotation().y) || 0;
        let k = 1;
        try { const sc = Number(vehicle.getComponent('minecraft:scale')?.value); if (Number.isFinite(sc) && sc > 0) k = sc; } catch { /* unscaled */ }
        const values: number[] = cfg.parts.map((_p: any, i: number) => valueOf(vehicle, i));
        const i = pickPart(cfg.parts, { x: loc.x, y: loc.y, z: loc.z, yaw }, k, player.getHeadLocation(), player.getViewDirection(), values.map(v => v !== 0), P);
        if (i < 0) return;
        const part = cfg.parts[i], next = part.kind === 'turnable' ? (values[i]! + part.angle) % 36000 : values[i] !== 0 ? 0 : part.angle;
        vehicle.setProperty(P.propertyPrefix + i, next);
        sound(vehicle, part.kind !== 'turnable' && part.kind !== 'lever' ? (next !== 0 ? 'random.door_open' : 'random.door_close') : 'random.click');
      } catch { /* left as it was */ }
    });
  } catch { /* not in this API */ }
}

export type { VehicleDriverConfig };

/** The driver's config for a pack: its vehicles and every constant it runs on. */
export function vehicleDriverConfig(vehicles: VehicleDriverConfig['vehicles'], parts?: VehicleDriverConfig['parts']): VehicleDriverConfig {
  return {
    ...(parts ? { parts } : {}),
    vehicles, boostCooldownTicks: ROTOR_BOOST_COOLDOWN_TICKS, descendOn: AIRCRAFT_DESCEND_ON, descendOff: AIRCRAFT_DESCEND_OFF, puffParticle: FLYER_PUFF_PARTICLE,
    divePitchDeg: FLYER.DIVE_PITCH_DEG, rideHintTicks: FLYER.RIDE_HINT_TICKS, speedWindowTicks: DRIVER_SPEED_WINDOW_TICKS, teleportBlocks: DRIVER_TELEPORT_BLOCKS,
    altScanBlocks: DRIVER_ALT_SCAN_BLOCKS, freeLook: FREE_LOOK, steer: NATIVE_STEER, headingProperty: NATIVE_HEADING_PROPERTY,
    dismountFloat: { dropBlocks: FLYER.DISMOUNT_DROP_BLOCKS, ticks: FLYER.DISMOUNT_SLOW_FALL_TICKS },
  };
}

/** `scripts/vehicle-driver.js`: the config, the runtime and the pure drag-steering functions it is handed (the text a pack ships). */
export const vehicleDriverScript = (config: VehicleDriverConfig): string =>
  `import { world, system } from "@minecraft/server";\n(${vehicleDriverRuntime.toString()})(${JSON.stringify(config)}, ${freeLookStep.toString()}, ${freeLookStart.toString()}, ${nativeSteerStart.toString()}, ${nativeSteerStep.toString()});\n`
  // A native rotorcraft's parts (`nativeVehiclePartsRuntime`): only in a pack where one carries them.
  + (config.parts ? `(${nativeVehiclePartsRuntime.toString()})(${JSON.stringify(config)}, ${pickVehiclePart.toString()});\n` : '');

/**
 * Chase camera preset, one per vehicle. A rider in first person sits INSIDE
 * the entity's geometry — the DeLorean's cabin walls and dashboard are opaque
 * cuboids at eye height — sees nothing and cannot steer. Every rider is put on
 * a `minecraft:follow_orbit` preset sized to the vehicle (radius from its
 * longest side, orbit pivot raised to mid-body) for as long as they ride.
 * `follow_orbit`'s default control scheme is "locked player relative strafe"
 * (learn.microsoft.com/minecraft/creator/documents/controlschemes): look input
 * still turns the PLAYER, which is what `input_ground_controlled` steers by, so
 * driving is unchanged. Presets live in the behavior pack's `cameras/presets/`.
 */
export function chaseCameraPreset(cid: string, kind: PlayableKind, size: { width: number; height: number; length: number }): { id: string; radius: number; value: unknown } {
    // follow_orbit has no block collision (measured on the Pixel: a 10-block
    // boom behind a car parked at a hillside put the camera inside the hill),
    // so the boom is kept short and the orbit pivot sits at the vehicle's roof
    // line, where it clears terrain most of the time.
    const radius = chaseRadius(size);
    const id = `${PACK_NAMESPACE}:${cid}_chase`;
    const pivotY = Math.round(Math.max(0.8, size.height * 0.75 + 0.5) * 100) / 100;
    // Control scheme (learn.microsoft.com/minecraft/creator/documents/controlschemes):
    // a ground vehicle steers with the joystick's left/right under
    // `player_relative` (the stick ROTATES the player, which is the yaw
    // `input_ground_controlled` follows); under the default locked scheme the
    // stick only strafes and the rider has to swipe to turn - reported as
    // "just forward and backwards" on the Tumbler. An aircraft keeps the locked
    // scheme: its look pitch is what climbs and dives under free_camera_controlled.
    const control_scheme = kind === 'plane' ? 'locked_player_relative_strafe' : 'player_relative';
    return {
        id, radius,
        value: { format_version: '1.21.0', 'minecraft:camera_preset': { identifier: id, inherit_from: 'minecraft:follow_orbit', radius, entity_offset: [0, pivotY, 0], control_scheme } },
    };
}

/**
 * Alternative chase camera for ground vehicles: `minecraft:fixed_boom` does not
 * orbit with look input, so the view stays on the vehicle's tail while the
 * joystick steers (`player_relative`). Shipped beside the orbit preset; the
 * runtime applies whichever `cameraStyle` chose. No `starting_rot_x`: the
 * 1.26.51 camera-preset schema rejects it and one bad preset fails the whole
 * pack's presets (Pixel round 2026-09-17, the only content-log error).
 */
export function boomCameraPreset(cid: string, size: { width: number; height: number; length: number }): { id: string; radius: number; value: unknown } {
    const radius = chaseRadius(size);
    const id = `${PACK_NAMESPACE}:${cid}_boom`;
    const pivotY = Math.round(Math.max(0.8, size.height * 0.75 + 0.5) * 100) / 100;
    return {
        id, radius,
        value: { format_version: '1.21.0', 'minecraft:camera_preset': { identifier: id, inherit_from: 'minecraft:fixed_boom', radius, entity_offset: [0, pivotY, 0], control_scheme: 'player_relative' } },
    };
}

/**
 * Runs in the pack: applies each vehicle's chase preset to its riders and
 * clears the camera on dismount. If the preset is rejected (a client without
 * the orbit presets) the vanilla `minecraft:third_person` preset stands in.
 */
/** Per-vehicle camera config serialised into the pack. */
export interface VehicleCameraConfig {
    typeId: string; preset: string; kind: 'car' | 'plane' | 'boat'; radius: number; height: number; pivotY: number;
    /** Flown by scripts/aircraft.js: the camera follows the AIRCRAFT's heading and nose (its pitch property), and the rider keeps the default control scheme so the stick's left/right reaches the script as input. */
    scripted?: boolean;
    /**
     * The wand size factors at which a player's body fits the driver's seat
     * (cockpit-seat.ts `riderVisibleSizes`): at any other size every player
     * aboard is made invisible, so the body does not stick through the roof
     * and flanks while the eye is the driver's. null/absent = always drawn.
     */
    riderVisibleSizes?: number[] | null;
    /**
     * The driver's eye over the vehicle's floor at 100 % (cockpit-seat.ts `SeatPlan.eye`), blocks.
     * The chase camera rises until its line of sight passes over a DRAWN rider's head: on
     * Gabby's doll cars the boom sat level with the rider's head and the player's own back
     * filled the view ahead (Saga, 2026-09-29).
     */
    eyeY?: number;
    /**
     * The driver's eye in the rideable seat's frame at 100 % (x across, y up, z toward the nose;
     * cockpit-seat.ts `SeatPlan.eye` turned by `renderSeatToEntity`): where the cockpit view's
     * camera stands (vehicle-free-look.ts `cockpitCamera`). Absent: the rider's own head.
     */
    eye?: [number, number, number];
    /**
     * Below `below` (a wand factor) the rider rides ON TOP of the vehicle, drawn (VEH-18,
     * cockpit-seat.ts `seatAtOnTop`): `roofs` maps each wand step below it (percent) to the
     * surface the driver sits on at 100 % frame (`surfaceOnTop`, which depends on the size: the
     * unscaled body needs more of a small model's air) and `eyeOverRoof` is the seated eye over
     * it, so the eye at factor f is roof x f + eyeOverRoof. The cockpit view stands at the
     * rider's own head there.
     */
    onTop?: { below: number; roofs: Record<string, number>; eyeOverRoof: number };
    /**
     * The farthest the chase camera may stand from the vehicle's ROOT, blocks, at every wand size
     * (`chaseMaxRootBlocks`): under the LOD switch where a hull ships, else under the actor's draw
     * ceiling. Absent: no limit but the boom's own cap.
     */
    maxRootBlocks?: number;
}

/**
 * The farthest the chase camera may stand from a vehicle's root (`VehicleCameraConfig.maxRootBlocks`): its LOD
 * switch where a hull ships (the render controller swaps to the hull past it, camera-to-ROOT), else the actor draw
 * ceiling past which nothing draws, less `FREE_LOOK.CHASE_LOD_MARGIN_BLOCKS`.
 */
export function chaseMaxRootBlocks(lodSwitchDistance?: number): number {
    return Math.round(((lodSwitchDistance ?? ACTOR_DRAW_CEILING_BLOCKS) - FREE_LOOK.CHASE_LOD_MARGIN_BLOCKS) * 10) / 10;
}

/** The camera fields a compiled vehicle's seat plan gives its `VehicleCameraConfig`: when the body is drawn, the eye height the chase camera clears, the cockpit view's eye. */
export function cameraSeatFields(plan: SeatPlan | undefined, roof?: RoofMap): Pick<VehicleCameraConfig, 'riderVisibleSizes' | 'eyeY' | 'eye' | 'onTop'> {
    // The driver's surface at each step below 100 % (`roof` and the seat in the ENTITY frame, its pan 0.3 over the seat).
    const roofs: Record<string, number> = {};
    const seat = plan ? renderSeatToEntity(plan.seat) : undefined;
    for (const pct of SIZE_STEPS) {
        const f = pct / 100;
        if (!roof || !seat || f >= RIDE_ON_TOP_BELOW - 1e-6) continue;
        const top = surfaceOnTop(roof, seat[0], seat[2], seat[1] + ROOF_SEAT_BELOW_SURFACE, f);
        if (top !== null) roofs[String(pct)] = top;
    }
    return {
        riderVisibleSizes: riderVisibleSizes(plan),
        // A lookout eye (`helmSeatPlan`) stands over the drawn rider: the chase camera clears the rider's own head.
        ...(plan ? { eyeY: plan.ahead?.lookout ? Math.round((plan.seat[1] + RIDER_EYE_ABOVE_SEAT) * 100) / 100 : plan.eye[1], eye: renderSeatToEntity(plan.eye) } : {}),
        ...(Object.keys(roofs).length ? { onTop: { below: RIDE_ON_TOP_BELOW, roofs, eyeOverRoof: Math.round((RIDER_EYE_ABOVE_SEAT - ROOF_SEAT_BELOW_SURFACE) * 1000) / 1000 } } : {}),
    };
}

/** What the camera runtime is told: its vehicles, the scripted vehicles' pitch property, the hop's claim, and the free look's numbers and outputs. */
export interface VehicleCameraRuntimeConfig {
    vehicles: VehicleCameraConfig[];
    pitchProperty?: string;
    /** The hop's claim tag and grace (bedrock-ride-hop.ts), and the tag this runtime marks a rider it made invisible with (`HOP_TAGS.hidden`: hop.js lifts it). */
    hop?: { claimTag: string; graceTicks: number; hiddenTag?: string };
    /** FREE_LOOK (vehicle-free-look.ts). */
    freeLook: FreeLookParams;
    /** The vehicle's dynamic property the view's pitch is written to (`VEHICLE_DYNAMIC.lookPitch`). */
    lookPitchProperty: string;
    /** A native mount's dynamic property its driver writes the held heading to (`NATIVE_HEADING_PROPERTY`): the chase camera's yaw. Absent: the rider's look (packs before 2026-10-11). */
    nativeHeadingProperty?: string;
    /** `/scriptevent craftmatic:vehicle_telemetry on|fast|off`: a `CMCAM` content-log line per rider. */
    telemetryEvent: string;
    /** A regular expression (source) of block ids the chase camera sees through besides air and liquids (`CHASE_PASSABLE_BLOCKS`). */
    passableBlocks: string;
    /**
     * The tag put on a rider given this runtime's camera (`CAMERA_OWNER_TAG`), swept every `CAMERA_SWEEP_TICKS`
     * (`releaseOrphanCameras`): a camera left on a player who rides nothing is cleared even when this runtime lost
     * them (VEH-19). Absent (a hand-built config): no tag, no sweep.
     */
    cameraRelease?: { tag: string; hidden?: string; every: number };
    /**
     * The cockpit and chase cameras' pose lag per client (`COCKPIT_CLIENT_LAGS`, A-14); a client none matches takes
     * `freeLook.COCKPIT_TICK_LAG`. Absent (packs before 2026-11-15): every client takes it.
     */
    cockpitClientLags?: CockpitClientLag[];
}

/**
 * Blocks the chase camera's line of sight passes through besides air and liquids: plants, the headlight's
 * light block, rails, carpets, snow layers, torches, signs, buttons. Anything else pulls the camera in.
 */
export const CHASE_PASSABLE_BLOCKS = '(short_grass|tall_grass|^minecraft:grass$|fern|flower|tulip|poppy|dandelion|orchid|allium|bluet|daisy|cornflower|lily|rose|sapling|dead_bush|vine|seagrass|kelp|sugar_cane|bamboo_sapling|light_block|rail|carpet|snow_layer|torch|sign|button|lever|pressure_plate|tripwire|web|redstone_wire|cave_air|structure_void)';

/**
 * Runs in the pack. Measured on the Pixel (1.26.45, 2026-09-15): a camera
 * preset's `control_scheme` key is ignored, but `/controlscheme` works, and
 * under `player_relative` the joystick's left/right ROTATES the rider (the
 * heading a native mount flies along) instead of strafing. Neither
 * `follow_orbit` nor `fixed_boom` turns with the rider, so every scripted
 * vehicle gets a script-driven `minecraft:free` chase camera placed behind it
 * every tick (eased). Since 2026-09-30 that camera has FREE LOOK
 * (vehicle-free-look.ts): a drag orbits it round the vehicle (yaw and pitch),
 * and a second after the last drag, while the vehicle moves, it eases back
 * behind the nose. The cockpit view (hotbar slot 9) of a scripted vehicle is
 * a free camera at the driver's eye (`cockpitCamera`) turned by the same
 * offsets, so it looks round and eases back to the front in yaw and pitch;
 * the rider is made invisible while it is theirs (a camera at the eye draws
 * the rider's own head round it, as the coaster's). Switching views starts
 * the new one on the nose, and so does a mount (the seat's turn of the rider
 * is not a drag, `MOUNT_SETTLE_TICKS`). A native mount (a rotorcraft, a
 * flyer's cloud) flies along its BODY (quirk `hover-stick-body-frame`, Saga
 * 30m), whose heading its driver turns by the rider's drag and writes to
 * `nativeHeadingProperty`: the chase camera looks along that heading with
 * the rider's pitch (since 2026-10-11; the rider's own look is carried off
 * it by every drag, quirk `rider-yaw-lag`). Its cockpit view is the rider's
 * own first person (# TODO(nimbus-cockpit): that is the carried look, off
 * the flight by the drags); its rider is held in the default control
 * scheme, where a drag turns that look (`RIDER_SCHEME`). Every chase camera
 * stands within `maxRootBlocks` of its vehicle's root (the LOD switch, VEH-06).
 * Everything is cleared on dismount. If the free camera is rejected, the
 * vanilla third person stands in.
 */
function vehicleCameraRuntime(config: VehicleCameraRuntimeConfig, look: typeof freeLookStep, lookStart: typeof freeLookStart, cockpitView: typeof cockpitCamera, releaseOrphans?: typeof releaseOrphanCameras, lagFor?: typeof cockpitLagFor) {
  const byType = new Map(config.vehicles.map((v: any) => [v.typeId, v] as const));
  /**
   * Whether the player HOPPED off within the grace (scripts/hop.js, bedrock-ride-hop.ts): the hop handed
   * the view back itself, and the new mount (a coaster car, another pack's car) may already have set its
   * own camera this tick, which a second clear here would wipe.
   */
  const hopped = (player: any): boolean => {
    if (!config.hop) return false;
    try {
      const tag = player.getTags().find((t: string) => t.startsWith(config.hop!.claimTag));
      const tick = tag === undefined ? NaN : Number(tag.slice(config.hop.claimTag.length).split(':')[0]);
      return Number.isFinite(tick) && Number(system.currentTick) - tick <= config.hop.graceTicks;
    } catch { return false; }
  };
  const tracked = new Map<string, { typeId: string; chase: boolean }>();
  /**
   * Each rider's free look (vehicle-free-look.ts), the vehicle position it last saw (for the speed), the view it
   * was in last tick (a switch starts the new view on the nose), and the vehicle's last poses (the cockpit camera's lag).
   */
  const looks = new Map<string, { look: any; at?: { x: number; y: number; z: number }; view?: 'chase' | 'cockpit'; poses: any[]; lookPitch?: number; lag?: number; lagAt?: number; vehicleId?: string; size?: number }>();
  /**
   * The pose lag for a rider's client (`cockpitClientLags`, A-14): the graphics mode and render distance re-read every
   * `LAG_EVERY` ticks (the settings can change), each read a native call.
   */
  const LAG_EVERY = 200;
  /** The most a driven vehicle moves in a tick, blocks (a ship's 32 blocks/s is 1.6): past it the lagged poses restart. */
  const POSE_JUMP_BLOCKS = 4;
  const poseLag = (player: any, fl: { lag?: number; lagAt?: number }, tick: number): number => {
    if (fl.lag !== undefined && fl.lagAt !== undefined && tick - fl.lagAt < LAG_EVERY) return fl.lag;
    let graphicsMode = '', maxRenderDistance = NaN;
    try { graphicsMode = String(player.graphicsMode); } catch { /* not reported */ }
    try { maxRenderDistance = Number(player.clientSystemInfo.maxRenderDistance); } catch { /* not reported */ }
    fl.lag = lagFor ? lagFor(graphicsMode, maxRenderDistance, config.cockpitClientLags, config.freeLook.COCKPIT_TICK_LAG) : config.freeLook.COCKPIT_TICK_LAG;
    fl.lagAt = tick;
    return fl.lag;
  };
  const telemetry = { on: false, every: 20 };
  try {
    system.afterEvents.scriptEventReceive.subscribe((ev: any) => {
      if (ev.id === config.telemetryEvent) { const m = String(ev.message || '').trim(); telemetry.on = m !== 'off'; telemetry.every = m === 'fast' ? 4 : 20; }
    }, { namespaces: ['craftmatic'] });
  } catch {}
  const applyPreset = (player: any, preset: string): boolean => {
    try { player.camera.setCamera(preset); return true; } catch {}
    try { player.camera.setCamera('minecraft:third_person'); return true; } catch {}
    return false;
  };
  // Every rider is held in the game's DEFAULT control scheme (`clear`:
  // locked_player_relative_strafe), where a touch drag turns the PLAYER's look.
  // A native mount's rider (a rotorcraft, a flyer's cloud) was held in
  // `player_relative` until 2026-10-07 so the stick's left/right turned it, and
  // under that scheme a drag turns the CAMERA only (Microsoft Learn, "Control
  // Schemes": "Drag on the screen to rotate the camera when using the
  // third-person Follow Orbit camera") - with this script's free camera it
  // turned nothing: on the Saga (round 30k) the Nimbus's `riderYaw`/`riderPitch`
  // stayed constant through every drag at seat lock 181 as at lock 0, so its
  // "look down + Jump" could not dive, while the same drags turned the X-wing's
  // and McLaren's riders (held in `clear`). Under the default scheme a drag
  // turns the rider, the hover controller flies where the rider looks (as a
  // vanilla Happy Ghast), and the stick's left/right strafes. Quirk
  // `control-scheme-drag-to-camera`; the simulator fails a rider held in a
  // scheme whose drag turns only the camera.
  const RIDER_SCHEME = 'clear';
  const passable = new RegExp(config.passableBlocks);
  /** Whether the block at `p` lets the camera's line through: air, liquid, an unloaded block, or a plant/light/carpet (`passableBlocks`). */
  const seeThrough = (dim: any, p: { x: number; y: number; z: number }): boolean => {
    let b: any;
    try { b = dim.getBlock({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }); } catch { return true; }
    if (!b || b.isAir || b.isLiquid) return true;
    return passable.test(String(b.typeId));
  };
  /**
   * The camera point `to`, pulled toward `from` (the vehicle's pivot) to `CHASE_WALL_MARGIN` short of the first
   * solid block on the line between them, marched in `CHASE_WALL_STEP`s. A pivot that starts inside a block (a
   * hull sunk into a slope) is not a wall: the march looks for solid only once it has been in the clear.
   */
  const inFrontOfWalls = (vehicle: any, from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): { x: number; y: number; z: number } => {
    let dim: any;
    try { dim = vehicle.dimension; } catch { return to; }
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz);
    if (!dim || len < 1e-6) return to;
    const n = Math.max(1, Math.ceil(len / config.freeLook.CHASE_WALL_STEP));
    let open = false;
    for (let k = 0; k <= n; k++) {
      const d = len * k / n, p = { x: from.x + dx * k / n, y: from.y + dy * k / n, z: from.z + dz * k / n };
      if (seeThrough(dim, p)) { open = true; continue; }
      if (!open) continue;
      const keep = Math.max(0, d - config.freeLook.CHASE_WALL_MARGIN) / len;
      return { x: from.x + dx * keep, y: from.y + dy * keep, z: from.z + dz * keep };
    }
    return to;
  };
  /** A seated player's head top over its eye, and the clearance the chase camera's line of sight keeps over it, blocks. */
  const HEAD_ABOVE_EYE = 0.22, HEAD_CLEAR = 0.25;
  /** Whether the rider rides ON TOP of the vehicle at this size (VEH-18: below 100 %, drawn on the roof). */
  const onTopAt = (cfg: any, size: number): boolean => !!cfg.onTop && size < cfg.onTop.below - 1e-6;
  /**
   * `lagged`: a scripted vehicle's pose `poseLag` ticks back (`cockpitView` with no eye), so the chase camera rides the
   * vehicle as the client DRAWS it, eased as the cockpit is (A-14). On the server's own pose with a 0.15 s ease the
   * Pixel profile's drawn eye ran 1-3 blocks a frame against the drawn seat whenever the vehicle stopped or the
   * ease caught up (`camera-continuous`, the simulator's vehicle course).
   */
  const chase = (player: any, vehicle: any, cfg: any, size: number, drawn: boolean, offset: { yaw: number; pitch: number }, lagged?: { location: { x: number; y: number; z: number }; rotation: { x: number; y: number } } | null, cut = false): boolean => {
    let yaw = 0, pitch = 0;
    try { const r = player.getRotation(); yaw = r.y; pitch = r.x; } catch {}
    if (cfg.scripted) {
      // A scripted vehicle: the view is the vehicle's heading and nose turned by the rider's free look
      // (a drag orbits it; it eases back behind the nose a second after the last drag while moving).
      if (lagged) { yaw = lagged.rotation.y; pitch = lagged.rotation.x; }
      else {
        try { yaw = vehicle.getRotation().y; } catch {}
        try { pitch = -Number(vehicle.getProperty(config.pitchProperty)) || 0; } catch { pitch = 0; }
      }
      // Only an AIRCRAFT's boom follows its nose (a climb or a dive stays in frame). A car's, a hover craft's and a
      // boat's body pitch is the drawn squat, slope and swell: a 25-block boom swung 1.3 blocks a tick with 42172's
      // squat as it pulled away (the simulator's `camera-continuous`, Saga profile, A-14). Their boom stays level.
      if (cfg.kind !== 'plane') pitch = 0;
      yaw += offset.yaw;
      pitch = Math.max(-80, Math.min(80, pitch + offset.pitch));
    } else if (config.nativeHeadingProperty) {
      // A native mount: the view's yaw is the HEADING the driver holds (vehicle-driver.js writes it every tick),
      // which a drag turns and forward flies along (the controller moves in the body's frame, quirk
      // `hover-stick-body-frame`); the rider's own look is carried round with every turn of the mount and stays
      // off it by every drag ever made (quirk `rider-yaw-lag`; Saga 30m: the view on the look, forward along the
      // body, 94 degrees apart). The pitch stays the rider's: look down + Jump dives.
      try { const h = Number(vehicle.getDynamicProperty(config.nativeHeadingProperty)); if (Number.isFinite(h)) yaw = h; } catch {}
    }
    const rad = yaw * Math.PI / 180;
    // Bedrock yaw: 0 faces +Z, 90 faces -X; forward = (-sin, cos).
    const fx = -Math.sin(rad), fz = Math.cos(rad);
    let v: any;
    try { v = vehicle.location; } catch { return false; }
    if (lagged) v = lagged.location;
    // The boom and its heights grow with the vehicle's size (`minecraft:scale`), the boom capped under the actor
    // draw ceiling: at the 100 % boom for every size the Milano was a toy at 50 % and the camera stood on its hull
    // at 400 % (Saga 30l item 2). The seat's own `third_person_camera_radius` is not this camera's.
    // Below 100 % a rider on top (VEH-18) is a full-size player on a toy car: the boom is at least
    // `ON_TOP_CHASE_BOOM_BLOCKS` and the camera faces the rider's eye, not the shrunk car's pivot.
    const roofNow = cfg.scripted && onTopAt(cfg, size) ? cfg.onTop.roofs[String(Math.round(size * 100))] : undefined;
    const onTopEye = typeof roofNow === 'number' ? roofNow * size + cfg.onTop.eyeOverRoof : undefined;
    const radius0 = Math.max(Math.min(cfg.radius * size, config.freeLook.CHASE_BOOM_MAX_BLOCKS), onTopEye !== undefined ? config.freeLook.ON_TOP_CHASE_BOOM_BLOCKS : 0);
    const height0 = cfg.height * size, pivotY = onTopEye ?? cfg.pivotY * size;
    /** The camera and the point it faces for the boom and its height shortened by `k`. */
    const boom = (k: number): { location: { x: number; y: number; z: number }; facingLocation: { x: number; y: number; z: number } } => {
      const radius = radius0 * k, height = height0 * k;
      if (cfg.scripted) {
        // A scripted vehicle: the boom trails along its NOSE in 3D, so a climbing
        // or diving aircraft stays in frame (the level boom looked at the sky with
        // the Milano under the frame's edge in a steep climb, Pixel 2026-09-25).
        const prad = pitch * Math.PI / 180, cp = Math.cos(prad), sp = -Math.sin(prad);
        const location = { x: v.x - fx * cp * radius, y: v.y + pivotY + height * 0.5 - sp * radius, z: v.z - fz * cp * radius };
        const facingLocation = { x: v.x + fx * cp * radius, y: v.y + pivotY + sp * radius, z: v.z + fz * cp * radius };
        // Over the rider's head: the boom's midpoint (the vehicle) must pass HEAD_CLEAR over a drawn
        // rider's head top (the eye stays on the scaled driver's eye, so it is eyeY x size; on top of
        // the model below 100 %, the roof's eye, VEH-18).
        const eyeOver = onTopEye ?? (typeof cfg.eyeY === 'number' ? cfg.eyeY * size : null);
        if (eyeOver !== null && drawn) {
          const headTop = v.y + eyeOver + HEAD_ABOVE_EYE + HEAD_CLEAR;
          location.y = Math.max(location.y, 2 * headTop - facingLocation.y);
        }
        // A view dragged upward swings the boom low: keep the camera over the vehicle's base.
        location.y = Math.max(location.y, v.y + 0.5 * size);
        return { location, facingLocation };
      }
      const location = { x: v.x - fx * radius, y: v.y + height, z: v.z - fz * radius };
      if (cfg.kind === 'plane') {
        // A native aircraft: the camera looks along the held heading (above) and the rider's pitch.
        const prad = pitch * Math.PI / 180, cp = Math.cos(prad);
        return { location, facingLocation: { x: location.x + fx * cp * radius * 2, y: location.y - Math.sin(prad) * radius * 2, z: location.z + fz * cp * radius * 2 } };
      }
      return { location, facingLocation: { x: v.x, y: v.y + pivotY, z: v.z } };
    };
    // Never past the vehicle's LOD switch: `query.distance_from_camera` is the camera-to-ROOT distance (quirk
    // `lod-switch-camera-root`), and a boom that sets the camera beyond the switch shows the coarse hull - the
    // 400 % Milano's 48-block boom stood 58 from the root, past its 54-block switch, and the hull's cuboids filled
    // the view (Saga 30m, VEH-06). The boom and its height are shortened together until the camera is within
    // `maxRootBlocks` of the root; whatever the head clearance still adds is pulled in along the line to the root.
    let { location, facingLocation } = boom(1);
    const maxRoot = typeof cfg.maxRootBlocks === 'number' && cfg.maxRootBlocks > 0 ? cfg.maxRootBlocks : Infinity;
    const fromRoot = (p: { x: number; y: number; z: number }): number => Math.hypot(p.x - v.x, p.y - v.y, p.z - v.z);
    let k = 1;
    for (let i = 0; i < 4 && fromRoot(location) > maxRoot; i++) { k *= maxRoot / fromRoot(location); ({ location, facingLocation } = boom(k)); }
    // # TODO(chase-400): at 400 % the 76286 Milano (72 blocks across) is drawn in full from 50 blocks but no longer
    // fits the frame (sim `milano-chase-400-30m`: 28 percent of the picture, screen x -2.49..2.49, the camera 18.6
    // over its tail); a tighter framing or the cockpit view as the default at 300/400 % is unmeasured on a phone.
    const over = fromRoot(location);
    if (over > maxRoot) location = { x: v.x + (location.x - v.x) * maxRoot / over, y: v.y + (location.y - v.y) * maxRoot / over, z: v.z + (location.z - v.z) * maxRoot / over };
    // Never behind a wall: the first solid block on the line from the vehicle's pivot to the camera pulls the
    // camera in to `CHASE_WALL_MARGIN` short of it (Saga 30j s68: a ship parked tail-first by a wall put the
    // chase camera behind it, the wall's texture filling the view). A native plane's view keeps its direction.
    const pulled = inFrontOfWalls(vehicle, { x: v.x, y: v.y + pivotY, z: v.z }, location);
    if (cfg.kind === 'plane' && !cfg.scripted) facingLocation = { x: facingLocation.x + pulled.x - location.x, y: facingLocation.y + pulled.y - location.y, z: facingLocation.z + pulled.z - location.z };
    location = pulled;
    // A scripted vehicle's chase camera rides the lagged pose with the cockpit's 0.1 s ease since 2026-11-15 (A-14);
    // a native mount keeps the server's pose and the 0.15 s ease (its body is drawn by the game, not teleported).
    // # TODO(chase-ease): what the simulator still reads (`camera-continuous`, both profiles) is the ease's TAIL after
    // a fast drag at rest on a long boom: the finger orbits the target 2-3 blocks a frame (meant), and the drawn eye
    // runs on 1.5-3 blocks for a frame or two once it stops (42172, 10337, 41395 `cameraRecentre`). A shorter ease
    // would end it and was not measured on a phone (the 0.1 s is what every lag was measured with): a device question.
    const easeTime = lagged ? config.freeLook.COCKPIT_EASE_SECONDS : 0.15;
    try { player.camera.setCamera('minecraft:free', cut ? { location, facingLocation } : { location, facingLocation, easeOptions: { easeTime, easeType: 'Linear' } }); return true; } catch { return false; }
  };
  // Measured on the Pixel 2026-09-16: a scheme set ONCE from the script on a
  // native mount did not take (the ride's own scheme lands after it, and a
  // remount reverted a chat-set scheme). So a native mount's rider has it
  // re-applied every 10 ticks while riding, through both command paths; a
  // scripted vehicle's rider is set once on mount (enough on every device round).
  const scheme = (player: any, value: string): void => {
    try { player.runCommand(`controlscheme @s ${value}`); } catch {}
    try { player.runCommandAsync?.(`controlscheme @s ${value}`)?.catch?.(() => {}); } catch {}
  };
  let schemeTick = 0;
  // Riders this script made invisible (a body that does not fit the seat at the vehicle's size).
  const hidden = new Set<string>();
  const sizeOf = (vehicle: any): number => {
    try { const s = Number(vehicle.getComponent('minecraft:scale')?.value); return Number.isFinite(s) && s > 0 ? s : 1; } catch { return 1; }
  };
  const hiddenTag = config.hop?.hiddenTag;
  /** Make a rider invisible (refreshed: the effect is short, so a rider this runtime loses track of shows again). */
  const hide = (player: any, id: string): void => {
    if (!hidden.has(id) || schemeTick % 20 === 0) { try { player.addEffect('invisibility', 60, { amplifier: 0, showParticles: false }); } catch {} }
    if (!hidden.has(id) && hiddenTag) { try { player.addTag(hiddenTag); } catch {} }
    hidden.add(id);
  };
  /** Show a rider this runtime hid. */
  const show = (player: any, id: string): void => {
    try { player.removeEffect('invisibility'); } catch {}
    if (hiddenTag) { try { player.removeTag(hiddenTag); } catch {} }
    hidden.delete(id);
  };
  system.runInterval(() => {
    // Who rides one of this pack's vehicles, asked of the PLAYERS (a handful) rather than every entity of three
    // dimensions: every pack with vehicles runs this each tick, and a world binding them all scanned its whole
    // entity list ~3 x 13 times a tick for the one or two riders it holds (2026-10-18, the user's lag).
    const riding = new Map<string, { player: any; vehicle: any; cfg: any }>();
    let everyone: any[] = [];
    try { everyone = world.getAllPlayers().filter(Boolean); } catch {}
    for (const player of everyone) {
      let vehicle: any;
      try { vehicle = player.getComponent('minecraft:riding')?.entityRidingOn; } catch { vehicle = undefined; }
      if (!vehicle) continue;
      let cfg: any;
      try { cfg = byType.get(vehicle.typeId); } catch { cfg = undefined; }
      if (cfg) riding.set(player.id, { player, vehicle, cfg });
    }
    for (const [id, { player, vehicle, cfg }] of riding) {
      const t = tracked.get(id);
      // The free look (scripted vehicles): read the rider's look and the vehicle's motion, move or ease the offsets.
      let fl = looks.get(id);
      // A new mount starts settling: the device turns the rider onto the seat's heading over its first ticks,
      // which is not a drag (Saga 30k: the chase camera opened where the player had been looking, `MOUNT_SETTLE_TICKS`).
      if (!t || t.typeId !== cfg.typeId || !fl) { fl = { look: lookStart(config.freeLook.MOUNT_SETTLE_TICKS), poses: [] }; looks.set(id, fl); }
      let offset = { yaw: 0, pitch: 0 }, dragging = false, recentring = false;
      let cockpit = false;
      try { cockpit = player.selectedSlotIndex === 8; } catch {}
      // Entering either view starts it on the nose (Saga 30j: the chase camera came back where the cockpit's drag left it).
      const view: 'chase' | 'cockpit' = cockpit ? 'cockpit' : 'chase';
      const switched = fl.view !== undefined && fl.view !== view;
      if (switched) fl.look = lookStart();
      fl.view = view;
      if (cfg.scripted) {
        let pr: any = { x: 0, y: 0 }, vy = 0, at: any, nose = 0;
        try { pr = player.getRotation(); } catch {}
        try { vy = vehicle.getRotation().y; at = vehicle.location; } catch {}
        try { nose = -Number(vehicle.getProperty(config.pitchProperty)) || 0; } catch {}
        const speed = fl.at && at ? Math.hypot(at.x - fl.at.x, at.z - fl.at.z) * 20 : 0;
        fl.at = at ? { x: at.x, y: at.y, z: at.z } : fl.at;
        // The lagged poses belong to ONE vehicle and one stretch of motion: another vehicle of the same type (a
        // remount), or a jump no drive makes in a tick (a /tp, a placement), starts them again - kept, the lagged
        // chase camera swung 20-40 blocks back to the old spot for the lag's ticks (simulator vehicle course, A-14).
        let vid = '';
        try { vid = String(vehicle.id); } catch {}
        const prev = fl.poses[fl.poses.length - 1];
        if (fl.vehicleId !== vid || (at && prev && Math.hypot(at.x - prev.x, at.y - prev.y, at.z - prev.z) > POSE_JUMP_BLOCKS)) fl.poses = [];
        fl.vehicleId = vid;
        if (at) { fl.poses.push({ x: at.x, y: at.y, z: at.z, yaw: vy, pitch: nose }); if (fl.poses.length > config.freeLook.COCKPIT_HISTORY) fl.poses.shift(); }
        // Both views: a drag moves the offsets, and they ease back to the nose a second after the last drag while moving.
        const step = look(fl.look, { playerYaw: Number(pr.y) || 0, playerPitch: Number(pr.x) || 0, vehicleYaw: vy, speed }, config.freeLook, 0.05);
        fl.look = step.state;
        dragging = step.dragging; recentring = step.recentring;
        offset = { yaw: fl.look.yaw, pitch: fl.look.pitch };
        // The view's pitch for a ship's "look down + Jump" (bedrock-vehicle.ts `flightStep`): the dragged pitch over the vehicle's nose.
        const viewPitch = Math.round((nose + fl.look.pitch) * 10) / 10;
        if (fl.lookPitch === undefined || Math.abs(viewPitch - fl.lookPitch) >= 0.5) {
          try { vehicle.setDynamicProperty(config.lookPitchProperty, viewPitch); fl.lookPitch = viewPitch; } catch {}
        }
        if (telemetry.on && Number(system.currentTick) % telemetry.every === 0) {
          try { console.warn(`CMCAM ${JSON.stringify({ type: vehicle.typeId, t: Number(system.currentTick), mode: view, riderYaw: Math.round(Number(pr.y) * 10) / 10, riderPitch: Math.round(Number(pr.x) * 10) / 10, vehicleYaw: Math.round(vy * 10) / 10, yawOff: Math.round(fl.look.yaw * 10) / 10, pitchOff: Math.round(fl.look.pitch * 10) / 10, dragging, recentring, speed: Math.round(speed * 10) / 10, viewPitch })}`); } catch {}
        }
      }
      // Every vehicle is watched from the script-driven chase camera with its rider in the default scheme
      // (`RIDER_SCHEME`): a scripted vehicle reads the stick's left/right itself (the default strafe scheme leaves
      // it in the movement vector) and a drag orbits its camera; on a native mount a drag turns the look, which its
      // driver reads to turn the heading the camera looks along and the mount flies along. Before 2026-09-16 an aircraft kept the orbit preset, whose drag orbited the
      // CAMERA and never turned the rider; until 2026-10-07 a native mount's rider was held in `player_relative`,
      // whose drag does the same (Saga 30k, the Nimbus).
      if (!t || t.typeId !== cfg.typeId) {
        scheme(player, RIDER_SCHEME);
        tracked.set(id, { typeId: cfg.typeId, chase: true });
        // Marked as given a script camera, so the sweep below (in every pack) clears it if this runtime ever loses them.
        if (config.cameraRelease) { try { player.addTag(config.cameraRelease.tag); } catch {} }
        try { player.sendMessage('§7Drag the screen to look around. Hotbar slot 9: cockpit view. Any other slot: chase camera.'); } catch {}
      } else if (schemeTick % 10 === 0 && !cfg.scripted) {
        scheme(player, RIDER_SCHEME);
      }
      // A body that does not fit the driver's seat at this size is hidden; the eye stays the driver's. A scripted
      // vehicle's cockpit view hides it too: its camera stands at the eye, inside the rider's own head. Below
      // 100 % the rider sits ON TOP and is drawn (VEH-18), its cockpit view from its own head.
      const size = sizeOf(vehicle);
      // A deliberate jump of the view - chase to cockpit or back, a new vehicle or a restarted stretch of poses (a /tp), or a new size (the boom
      // and the eye scale with it) - is a CUT, set without the ease: eased, the drawn camera swept the whole jump a
      // frame or more after the target (20-40 blocks on the Saga profile when a size step grew the boom, A-14).
      const cut = cfg.scripted && (switched || fl.poses.length <= 1 || (fl.size !== undefined && Math.abs(fl.size - size) > 1e-6));
      fl.size = size;
      const onTop = onTopAt(cfg, size);
      const unfit = !onTop && Array.isArray(cfg.riderVisibleSizes) && !cfg.riderVisibleSizes.some((v: number) => Math.abs(v - size) < 0.01);
      if (unfit || (cockpit && cfg.scripted)) hide(player, id);
      else if (hidden.has(id)) show(player, id);
      // Hotbar slot 9 is the COCKPIT view: the rider sees from the seat. Sneak is Dismount and Jump is the
      // vehicle's, so a hotbar slot is the one free touch input. A native mount's is the rider's own first person.
      const now = tracked.get(id);
      if (cockpit) {
        const ownHead = onTop || !Array.isArray(cfg.eye);
        const cam = cfg.scripted ? cockpitView(fl.poses, poseLag(player, fl, schemeTick), ownHead ? [0, 0, 0] : cfg.eye, size, offset, config.freeLook.COCKPIT_PITCH_MAX) : null;
        // Without a measured eye, or on top of the model, the camera stands at the rider's own head (the seat the game put it in).
        if (cam && ownHead) { try { cam.location = player.getHeadLocation(); } catch {} }
        let placed = false;
        if (cam) { try { player.camera.setCamera('minecraft:free', cut ? { location: cam.location, rotation: cam.rotation } : { location: cam.location, rotation: cam.rotation, easeOptions: { easeTime: config.freeLook.COCKPIT_EASE_SECONDS, easeType: 'Linear' } }); placed = true; } catch {} }
        // What the cockpit camera was SENT (telemetry, once a second): the lag this client took, what it reports, the
        // camera against the vehicle's live pose in the vehicle's frame (x right, z to the nose). Round 19c's CMCAM line
        // had neither, so the eye's place had to be read off pictures (VEH-06).
        if (cam && telemetry.on && Number(system.currentTick) % telemetry.every === 0) {
          try {
            const at = vehicle.location, vy = Number(vehicle.getRotation().y) || 0, r = vy * Math.PI / 180;
            const dx = cam.location.x - at.x, dz = cam.location.z - at.z, rd = (n: number): number => Math.round(n * 100) / 100;
            let graphicsMode = '', maxRenderDistance = NaN;
            try { graphicsMode = String(player.graphicsMode); } catch { /* not reported */ }
            try { maxRenderDistance = Number(player.clientSystemInfo.maxRenderDistance); } catch { /* not reported */ }
            console.warn(`CMCKP ${JSON.stringify({ type: vehicle.typeId, t: Number(system.currentTick), lag: fl.lag, graphicsMode, maxRenderDistance, cut, camRight: rd(dx * Math.cos(r) + dz * Math.sin(r)), camUp: rd(cam.location.y - at.y), camNose: rd(-dx * Math.sin(r) + dz * Math.cos(r)), camYaw: rd(cam.rotation.y), camPitch: rd(cam.rotation.x), vehicleYaw: rd(vy) })}`);
          } catch { /* gone */ }
        }
        if (!placed && now && now.chase) { try { player.camera.clear(); } catch {} }
        if (now) now.chase = false;
        continue;
      }
      if (now) now.chase = true;
      // A scripted vehicle's chase camera on the same lagged pose (no eye, no offsets: the boom adds them).
      const lagged = cfg.scripted && lagFor ? cockpitView(fl.poses, poseLag(player, fl, schemeTick), [0, 0, 0], 1, { yaw: 0, pitch: 0 }, 80) : null;
      if (!chase(player, vehicle, cfg, size, !unfit, offset, lagged, cut) && !t) applyPreset(player, cfg.preset);
    }
    schemeTick++;
    if (tracked.size) {
      let players: any[] = [];
      try { players = world.getAllPlayers().filter(Boolean); } catch {}
      for (const id of [...tracked.keys()]) {
        if (riding.has(id)) continue;
        const player = players.find((p: any) => p.id === id);
        const hop = player ? hopped(player) : false;
        if (player && !hop) { try { player.camera.clear(); } catch {} scheme(player, 'clear'); }
        // A rider who HOPPED is the new mount's now, its invisibility too: hop.js lifted ours before the new
        // mount saw the rider, and that mount (a coaster car, whose camera stands at the eye) may have hidden it
        // again already - removing the effect here showed the rider's own head round the coaster's camera for
        // ~6 s (Saga 30j, the X-wing flown into 10261's train).
        if (player && hidden.has(id) && !hop) show(player, id);
        else if (player && hidden.has(id) && hiddenTag) { try { player.removeTag(hiddenTag); } catch {} }
        hidden.delete(id);
        tracked.delete(id);
        looks.delete(id);
      }
    }
    // A camera left on a player who rides nothing - this runtime's after it lost them (a reload mid-ride), another
    // pack's, or a clear the client dropped while an ease still ran - is cleared again here (VEH-19).
    if (config.cameraRelease && releaseOrphans && schemeTick % config.cameraRelease.every === 0) {
      const hiddenTag = config.cameraRelease.hidden ?? config.hop?.hiddenTag;
      releaseOrphans(world, { camera: config.cameraRelease.tag, ...(hiddenTag ? { hidden: hiddenTag } : {}) });
    }
  }, 1);
  try { world.afterEvents?.playerLeave?.subscribe?.((ev: any) => { tracked.delete(ev.playerId); looks.delete(ev.playerId); }); } catch {}
}

/** `scripts/vehicle-camera.js`: the chase camera and free look runtime with its config (exported for the runtime tests). */
export const vehicleCameraScript = (config: VehicleCameraRuntimeConfig) =>
  `import { world, system } from "@minecraft/server";\n(${vehicleCameraRuntime.toString()})(${JSON.stringify(config)}, ${freeLookStep.toString()}, ${freeLookStart.toString()}, ${cockpitCamera.toString()}, ${releaseOrphanCameras.toString()}, ${cockpitLagFor.toString()});\n`;

function blockRgb(state: string): [
    number,
    number,
    number
] { return getBlockColor(state) ?? [145, 145, 140]; }
function blockAlpha(state: string): number {
    const id = state.split('[', 1)[0]!;
    return id === 'minecraft:glass' || id === 'minecraft:glass_pane' || /_stained_glass(?:_pane)?$/.test(id) ? 96 : 255;
}
const PNG_CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { // TODO(dry-crc): use zip-utils crc32
    let c = n;
    for (let k = 0; k < 8; k++)
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
} return t; })();
function pngCrc(data: Uint8Array) { let c = 0xffffffff; for (const b of data)
    c = PNG_CRC_TABLE[(c ^ b) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function u32(n: number) { return Uint8Array.of(n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255); }
function concat(...parts: Uint8Array[]) { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) {
    o.set(p, i);
    i += p.length;
} return o; }
function pngChunk(name: string, data: Uint8Array) { const n = enc.encode(name), body = concat(n, data); return concat(u32(data.length), body, u32(pngCrc(body))); }
/** A 2×2 fully transparent RGBA PNG (the invisible seat entity's texture). */
export function transparentPng(): Uint8Array {
    const w = 2, h = 2, raw = new Uint8Array(h * (1 + w * 4));
    let a = 1, b = 0; for (const v of raw) { a = (a + v) % 65521; b = (b + a) % 65521; }
    const z = concat(Uint8Array.of(0x78, 0x01), Uint8Array.of(1, raw.length & 255, raw.length >>> 8, (~raw.length) & 255, ((~raw.length) >>> 8) & 255), raw, u32((b << 16) | a));
    return concat(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), pngChunk('IHDR', concat(u32(w), u32(h), Uint8Array.of(8, 6, 0, 0, 0))), pngChunk('IDAT', z), pngChunk('IEND', new Uint8Array()));
}
function palettePng(palette: string[]): Uint8Array { const w = 16, h = Math.max(1, Math.ceil(palette.length / 16)), raw = new Uint8Array(h * (1 + w * 4)); for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    for (let x = 0; x < w; x++) {
        const [r, g, b] = blockRgb(palette[y * 16 + x] ?? 'gray'), o = y * (1 + w * 4) + 1 + x * 4;
        raw.set([r, g, b, blockAlpha(palette[y * 16 + x] ?? 'gray')], o);
    }
} let a = 1, b = 0; for (const v of raw) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
} const blocks: Uint8Array[] = []; for (let p = 0; p < raw.length;) {
    const len = Math.min(65535, raw.length - p), last = p + len === raw.length;
    blocks.push(Uint8Array.of(last ? 1 : 0, len & 255, len >>> 8, (~len) & 255, ((~len) >>> 8) & 255), raw.slice(p, p + len));
    p += len;
} const z = concat(Uint8Array.of(0x78, 0x01), ...blocks, u32((b << 16) | a)); return concat(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), pngChunk('IHDR', concat(u32(w), u32(h), Uint8Array.of(8, 6, 0, 0, 0))), pngChunk('IDAT', z), pngChunk('IEND', new Uint8Array())); }
/** What `emitCompiledEntity` reads of a compiled entity: a `CompiledLdrawGeometry` is one; so is a rail chunk (`coaster-pack.ts`). */
export type EmittableGeometry = LodHullInput & { diagnostics: { cubeCount: number; coplanar?: { offset?: number } } };

/**
 * The quality a VEHICLE carved out of a model is compiled at (FID-02, audit 2026-11-15 A-03): the vehicle preset
 * (`LEGO_ENTITY_QUALITY`, its start grain and per-part cap), with the cuboid and stud budgets raised to the share of
 * the building shell's (`LEGO_SHELL_QUALITY`) that its placements would have spent as static geometry, and never
 * lowered below the preset. A whole-model vehicle (42172: 3,899 of 3,918 placements) thus takes the shell's ~49k
 * where it had the preset's 24,576: the pack ships about the cuboids the same model ships as a building (the shell
 * is left with what the vehicle did not take), so the device's resident budget (`DEVICE_CUBOID_BUDGET`) and its
 * ~50-100k drawn cuboids for 60 fps (docs/bedrock-addon-guide.md) are spent as they were for the building. A scene
 * car of a tenth of a scene keeps the preset, as before.
 *
 * TODO(vgrain): 42172 needs ~222k cuboids for every part at 2 LDU and still ships 2,011 placements coarsened
 * (fidelity 0.881 against 0.927); past this budget the options are splitting a vehicle across attached child actors
 * (each actor costs ~40 kB, guide "Per-Actor cost") or a device-measured larger vehicle budget. Riding frame rate at
 * ~45-50k cuboids beside scenery is not device-measured.
 */
export function vehicleEntityQuality(name: LegoEntityQualityName | undefined, vehicleParts: number, modelParts: number): LegoEntityQuality {
    const base = resolveEntityQuality(name);
    const share = modelParts > 0 ? Math.min(1, Math.max(0, vehicleParts / modelParts)) : 0;
    const shell = LEGO_SHELL_QUALITY[name ?? 'balanced'];
    return {
        ...base,
        maxModelCubes: Math.max(base.maxModelCubes, Math.round(shell.maxModelCubes * share)),
        maxStudCubes: Math.max(base.maxStudCubes, Math.round(shell.maxStudCubes * share)),
    };
}

export async function buildPlayableAddon(grid: BlockGrid, options: PlayableAddonOptions): Promise<PlayableAddonResult> {
    // The lattice the building shell is split on: the landmark one only for a model meant to be seen at 400 % (cull-400).
    const shellLattice = shellLatticeFor({ landmarkDetail: !!options.detail, canonLandmark: !!options.landmark });
    // A pack of figures alone (a custom minifig from minifigFromSpec) has no blocks and is still a pack.
    if (!grid.countNonAir() && !options.components?.some(c => c.grid.countNonAir()) && !options.figures?.length && !options.minifigCreator)
        throw new Error('Nothing to export — the model has no blocks.');
    // The label as players read it (wand titles, forms, the item name): runs of
    // whitespace collapsed, so a punctuation-stripped label ("Bank  Collectors",
    // round 30i) reads once-spaced. The uuid is unaffected: `packIdentity`
    // reduces the label to its words either way.
    const label = displayLabel(options.label ?? options.stem), id = safe(options.stem), mode = options.vehicleMode ?? 'auto';
    // One scale for everything compiled from parts (engine/addon-scale.ts).
    const modelScale = Number.isFinite(options.modelScale) && options.modelScale! > 0 ? options.modelScale! : 1;
    const unitsPerLdu = BEDROCK_UNITS_PER_LDU * modelScale;
    const lduPerBlock = LDU_PER_BLOCK / modelScale;
    // Figures are compiled at the CAPPED scale (never above 1×): a minifig is the player's size, not a giant.
    const figureUnitsPerLdu = BEDROCK_UNITS_PER_LDU * figureModelScale(modelScale);
    // X-17: the set-number / title heuristics below (time machine, whole-vehicle title, Batcave) are one switch.
    const heuristics = labelHeuristicsAllowed(options);
    const isTimeMachine = heuristics && /\b10300\b|delorean|de lorean|time machine/i.test(`${id} ${label}`);
    const shortAlias = placementAlias(id);
    const components = options.components?.slice() ?? [];
    const warnings: string[] = [];
    if (!components.length && (mode === 'car' || mode === 'plane' || mode === 'boat'))
        components.push({ id, label, kind: mode, grid, provenance: 'explicit whole-model vehicle override' });
    // A title with only a craft word ("Galaxy Explorer") has no kind without its parts: a grid-only export stays static.
    const titleKind = heuristics && mode === 'auto' && isWholeVehicleLabel(label) ? classifyVehicleKind(label, mode) : null;
    if (!components.length && titleKind)
        components.push({ id, label, kind: titleKind, grid, provenance: 'whole model identified by source title' });
    if (!components.length && heuristics && mode === 'auto' && /76252|batcave shadow/i.test(label))
        warnings.push('Batmobile source component was not supplied; the Batcave remains static rather than making the whole cave driveable.');
    const bp = `Craftmatic_${id}_BP/`, rp = `Craftmatic_${id}_RP/`, files: Array<{
        name: string;
        data: Uint8Array;
    }> = [];
    // A BUILD instant, readable as a UTC date in the game's Technical details
    // (pipeline-version.ts): a re-export at another scale or quality must rank
    // newer than the installed pack even when the pipeline did not change.
    const profile = options.packProfile;
    const flags = resolvePackFlags(profile);
    // M03: the collider blocks' state spelling (`compactColliderStates`: two 12-value states, <= 10,000 permutations) and our own brick blocks.
    const colliderEncoding: ColliderStateEncoding = flags.compactColliderStates ? 'pair' : 'legacy';
    const colliderStates = colliderStateNames(colliderEncoding);
    const clock = profile?.clock ?? Date.now();
    const version = profile?.version ?? packVersionAt(clock);
    // Provenance: the pipeline stamp goes in both pack NAMES so an older pack
    // is readable at a glance in Minecraft's pack list, and in full into
    // `craftmatic-provenance.json` (also spread into the diagnostics).
    // A release pack (`devStamp: false`) carries no dev stamp and no source file name; its instants come from the injected clock.
    const builtAt = profile?.clock !== undefined ? new Date(clock).toISOString() : undefined;
    const pipelineStamp = flags.devStamp ? options.pipelineStamp ?? currentPipelineStamp() : unstampedPipeline('release build: no dev stamp', new Date(clock).toISOString());
    const nameStamp = flags.devStamp ? pipelineStamp : null;
    const source = flags.devStamp ? options.source ?? null : null;
    const provenance = packProvenance({ stamp: pipelineStamp, source, version, ...(builtAt ? { builtAt } : {}) });
    // Manifest UUIDs are keyed on the model's IDENTITY, not on `id`: `id` is the
    // 12-char name stem, so every Hogwarts set shipped one BP/RP uuid and a
    // second import could never be activated beside the first (see packIdentity).
    // The identity takes the RAW label — never the stamped display name below.
    // A stamp in it would make every pipeline build a NEW pack beside the old
    // one instead of an upgrade, which is the stale-folder trap the stamp exists
    // to expose (pinned by "different stamps, same uuid" in playable-addon.test).
    const identity = packIdentity(options.stem, options.label);
    // A profile's frozen uuids replace the label-derived ones (a release's identity is minted once, never derived from a label).
    const frozen = profile?.identity?.uuids;
    const bpHeader = frozen?.bpHeader ?? deterministicUuid(`craftmatic.addon.bp.header:${identity}`), rpHeader = frozen?.rpHeader ?? deterministicUuid(`craftmatic.addon.rp.header:${identity}`);
    const bpDataUuid = frozen?.bpData ?? deterministicUuid(`craftmatic.addon.bp.data:${identity}`), bpScriptUuid = frozen?.bpScript ?? deterministicUuid(`craftmatic.addon.bp.script:${identity}`);
    const rpResourcesUuid = frozen?.rpResources ?? deterministicUuid(`craftmatic.addon.rp.resources:${identity}`);
    const texts = profile?.texts;
    files.push({ name: bp + 'manifest.json', data: json({ format_version: 2, header: { name: texts?.packName ?? packDisplayName(label, 'Playable', nameStamp), description: texts?.bpDescription ?? `Place with /function ${shortAlias}; ride vehicles and use computer screens.${nameStamp ? ` ${provenanceSentence(nameStamp, source)}` : ''}`, uuid: bpHeader, version, min_engine_version: [1, 26, 40] }, modules: [{ type: 'data', uuid: bpDataUuid, version }, { type: 'script', language: 'javascript', entry: 'scripts/main.js', uuid: bpScriptUuid, version }], dependencies: [{ uuid: rpHeader, version }, { module_name: '@minecraft/server', version: '2.9.0' }, { module_name: '@minecraft/server-ui', version: '2.1.0' }] }) });
    const pbr = options.pbr ?? true;
    // A profile pack scopes its resources to the world and makes the two packs depend on each other (Marketplace rules, plan A 7.4); the dev pack's RP stands alone.
    const rpManifest = {
        format_version: 2,
        header: {
            name: texts?.packName ? `${texts.packName} Resources` : packDisplayName(label, 'Playable Resources', nameStamp),
            description: texts?.rpDescription ?? (profile
                ? 'Brick geometry from the parts, one flat 16x16 colour swatch per colour; printed faces are the only images.'
                : `Brick geometry from the LDraw parts, one flat 16x16 colour swatch per LEGO colour; printed faces are the only images. ${provenanceSentence(pipelineStamp, source)}`),
            uuid: rpHeader, version, min_engine_version: [1, 26, 40],
            ...(profile ? { pack_scope: 'world' } : {}),
        },
        modules: [{ type: 'resources', uuid: rpResourcesUuid, version }],
        ...(profile ? { dependencies: [{ uuid: bpHeader, version }] } : {}),
    };
    const rpManifestFile = { name: rp + 'manifest.json', data: json(rpManifest) };
    files.push(rpManifestFile);
    // A release ships neither file inside the pack (Microsoft's validator: UNKJSON:101); its identity is in release.json.
    if (flags.packNotes) files.push({ name: `${bp}craftmatic-provenance.json`, data: json(provenance) });
    const diagnostics: Record<string, LegoGeometryDiagnostics> = {};
    /** The compiler's "front/rear direction" note is a VEHICLE's; for a prop, a figure or a shell it says nothing. */
    const FACING_NOTE = /front\/rear direction/;
    /** Keep a compile's diagnostics and, unless told not to, its warnings without the facing note. */
    const recordCompiled = (cid: string, geo: CompiledLdrawGeometry, keepWarnings = true): void => {
        diagnostics[cid] = geo.diagnostics;
        if (keepWarnings) warnings.push(...geo.warnings.filter(w => !FACING_NOTE.test(w)));
    };
    /**
     * A static prop on the grid's own frame at the SHELL's quality: the shell, its interactives and
     * door leaves, the pinball parts and lift cars share every option but these few, which each
     * site passes in `extra` (origin above the model, a rig, a pinned grain, another frame). The
     * lift car deliberately keeps its origin at the floor (10788's tap fix), so `originAboveModel`
     * is never defaulted here.
     */
    const compileStaticProp = (cid: string, bricks: ParsedBrick[], extra: CompileLdrawEntityOptions = {}): Promise<CompiledLdrawGeometry> =>
        compileLdrawEntityGeometry(cid, 'prop', bricks, {
            scale: unitsPerLdu, frame: [...SHELL_FRAME], wholeModel: true, partGeometry: options.partGeometry,
            quality: LEGO_SHELL_QUALITY[options.entityQuality ?? 'balanced'], pbr, ...extra,
        });
    /** Cuboids of the BlockGrid-fallback entities, which have no `LegoGeometryDiagnostics` to carry them. */
    let fallbackCuboids = 0;
    // Bundle authentic embossed LEGO stud & seam textures for Minecraft concrete blocks
    const terrainTextures: Record<string, { textures: string }> = {};
    // The 17 concrete swatches sit at VANILLA texture paths: a Marketplace pack must not override them (`vanillaTextures: false`).
    for (const [colorName, [r, g, b]] of flags.vanillaTextures ? Object.entries(CONCRETE_COLORS) : []) {
        files.push({ name: `${rp}textures/blocks/concrete_${colorName}.png`, data: generateStudBlockPng(r, g, b, false) });
        terrainTextures[`concrete_${colorName}`] = { textures: `textures/blocks/concrete_${colorName}` };
    }
    if (flags.packIcons) {
        // A release brands BOTH packs with the product's own 256x256 icon (CPACKICON:101 wants one in every pack).
        const icon = packIconPng(profile?.identity?.namespace ?? PACK_NAMESPACE, profile?.deflate);
        files.push({ name: `${rp}pack_icon.png`, data: icon }, { name: `${bp}pack_icon.png`, data: icon });
    } else {
        files.push({
            name: `${rp}pack_icon.png`,
            data: generateStudBlockPng(220, 32, 32, true),
        });
    }
    const scenery = components.some(c => c.grid === grid) ? new BlockGrid(grid.width, grid.height, grid.length) : grid;
    // What the structure tiles carry: the coloured scenery, or (brick-accurate
    // buildings) invisible colliders under the shell entity - see below.
    let structureGrid = scenery;
    let plan = planStructureTiles(scenery, id, options.maxTile ?? BEDROCK_MAX_TILE);
    /** The collider grid, run-length coded, so the wand can re-lay it at another size (bedrock-placement-pack.ts). */
    let placementColliders: PlacementColliders | undefined;
    /** `options.accessReachLdu` in the shipped collider grid's source columns, for the tread planner (`fineReachColumns`). */
    let fineReach: FineReachColumns | undefined;
    /** What the per-size carve cuts the scaled grid to (collider-carve.ts): the drawn boxes and the cells to keep. */
    let carveSource: CarveSource | undefined;
    /** The moving parts' runtime (`scripts/interactives.js`) and their diagnostics; set with the shell. */
    let interactiveConfig: InteractiveRuntimeConfig | undefined;
    let interactiveReport: unknown[] | undefined;
    /** The crank-train mechanism's runtime (`scripts/mechanisms.js`) and its segmentation report; set with the shell. */
    let mechanismConfig: MechanismRuntimeConfig | undefined;
    let mechanismReport: CrankTrainReport | undefined;
    /** What clearance applied and refused (collider-clearance.ts), for the diagnostics. */
    let clearanceReport: ClearanceReport | undefined;
    /** Whether an access stair took a column of `options.accessMargin` (false when none did, or no doorway was planned). */
    let accessMarginUsed = false;
    /** Each doorway's approach, floor and closed cells (100 % grid): the scaled tread planner keeps runs off them (`planColliderTreads`). */
    let doorApproaches: DoorApproach[] = [];
    /** What the doorway walk found at 100 % (`doorwayWalkSummary`), for the wand. */
    let ixWalkNote: string | undefined;
    const actors: PlacementActor[] = [];
    /** Collision height of every figure NPC type, for scripts/figures.js (bedrock-figure-life.ts). */
    const figureBodies: Record<string, number> = {};
    /** Per-type walker tuning of this pack's creatures (FIG-09): their own step height, and no chairs. */
    const creatureTuning: Record<string, Partial<FigureTuning>> = {};
    const extraComponents: PlayableAddonResult['components'] = [];
    /** One global shell compile, drawn by several locally rooted lattice-cell actors (bedrock-building-shell.ts `splitStaticShell`). */
    let spatialShell: {
        aggregateId: string; maxScale: number; cellBlocks: number; radiusLimitBlocks: number;
        /** Present only on a landmark (`shellLatticeFor`); a standard pack's diagnostics are unchanged. */
        lattice?: 'landmark';
        /** The old whole-model type, kept as a geometry-less definition the runtime migrates. */
        legacy: { id: string; cubes: number; migration: string };
        actors: Array<{ id: string; cell: ShellCell; cubes: number; meshes: number; bones: number; radiusBlocks: number; offsetBlocks: [number, number, number]; oversizedCubes: number; buriedRootCubes: number }>;
    } | undefined;
    /** Old whole-model shells the placement runtime turns into chunks when a saved world loads one. */
    const shellMigrations: ShellMigration[] = [];
    const vehicleSeats: VehicleSeatReport[] = [];
    /**
     * Every entity this pack declares gets a `texts/en_US.lang` name (and, if
     * `is_spawnable`, a spawn-egg name too) — otherwise Bedrock shows the raw
     * translation key (`entity.craftmatic:f_10303loop_10303_fig1.name`) on its
     * nameplate, spawn egg and creative-inventory tooltip, with nothing logged.
     * Previously only the minifig creator wand + figure had a lang file; every
     * other entity in a model pack (figures, vehicles, shells, the coaster
     * cart, seats, the preview ghost) had none (2026-09-21 pack audit).
     */
    const localisedEntities: Array<{ identifier: string; label: string; spawnable: boolean }> = [];
    const addEntityName = (identifier: string, entityLabel: string, spawnable: boolean): void => {
        localisedEntities.push({ identifier, label: entityLabel, spawnable });
    };
    /** Behaviour + client entity + geometry + render controllers + colour/PBR swatches for one brick-compiled entity. */
    let minifigsEmitted = 0;
    /** Swatch stems already written: a colour is a pack-wide file, not a per-entity one. */
    const emittedSwatches = new Set<string>();
    /**
     * Write one LDraw colour's swatch files once per pack: the exact colour (`<name>.png`, what Fancy draws) and,
     * with `pbr`, the Vibrant Visuals colour layer, MER, normal and the texture set binding them. Every emitter
     * (shell meshes, minifig prints, the wand's colour list) shares the stem, so they must all write the SAME
     * set: until 2026-12-28 the minifig and colour-list emitters wrote only `<name>.png`, and whichever ran first
     * decided whether a colour had a texture set at all.
     */
    const emitSwatch = (material: LdrawEntityMaterial, name: string): void => {
        if (emittedSwatches.has(name)) return;
        emittedSwatches.add(name);
        const swatch = generateLegoMaterialSwatch(material, { pbr, textureName: name });
        files.push({ name: `${rp}textures/entity/${name}.png`, data: swatch.colorPng });
        if (swatch.merPng && swatch.normalPng && swatch.vibrantColorPng && swatch.textureSetJson) {
            files.push(
                { name: `${rp}textures/entity/${name}_vv.png`, data: swatch.vibrantColorPng },
                { name: `${rp}textures/entity/${name}_mer.png`, data: swatch.merPng },
                { name: `${rp}textures/entity/${name}_normal.png`, data: swatch.normalPng },
                { name: `${rp}textures/entity/${name}.texture_set.json`, data: text(swatch.textureSetJson) },
            );
        }
    };
    // The engine default stays `none` (unit tests and golden packs pin the bare
    // form); the PRODUCT default is `hull` at the pipeline/CLI entry since the
    // 2026-09-19 device round: switch seen at 26-28 blocks for the then-default 32,
    // zero content-log errors, near-frame p90 33 -> 17 ms (`output/device-919/lod/LOD-RESULT.md`).
    // That 32 was a root distance and put the hull in front of a camera standing
    // at 10303's tracks; see `DEFAULT_LOD_DISTANCE` and `LodBinding.distance`.
    const lodMode: LodMode = options.lod ?? 'none';
    const lodExplicit = Number.isFinite(options.lodDistance) && options.lodDistance! > 0;
    const lodDistance = lodExplicit ? options.lodDistance! : DEFAULT_LOD_DISTANCE;
    /**
     * Per-entity LOD hull accounting, reported in `craftmatic-diagnostics.json`
     * (nothing silent). `switchDistance` is the camera-to-root distance the
     * controllers test: `lodDistance + radiusBlocks`, capped under the actor's
     * render cull by `planLodSwitch`; `hullWindowBlocks` is how far the camera
     * can travel with the hull on screen before the actor stops drawing.
     */
    const lodHulls: Record<string, { cuboids: number; colours: number; geometries: number; cellBlocks: number; shareOfEntity: number; radiusBlocks: number; switchDistance: number; requestedSwitchDistance: number; renderCullBlocks: number; nearestCubeBlocks: number; hullWindowBlocks: number; switchSource: 'requested' | 'render-cull' }> = {};
    /**
     * Entities whose hull was built and then NOT shipped, because the actor
     * culls before the hull could take over at an acceptable distance. The
     * cuboids saved are named so the decision is auditable from the pack.
     */
    const lodSkipped: Record<string, { reason: string; radiusBlocks: number; requestedSwitchDistance: number; renderCullBlocks: number; latestSwitchDistance: number; nearestCubeBlocks: number; collisionBox: CollisionBox | null; hullCuboidsNotShipped: number }> = {};
    let lodEmptyEmitted = false;
    /** The shared empty geometry file, written once per pack (LOD controllers and the legacy shell stub bind it). */
    const emitLodEmptyGeometry = (): void => {
        if (lodEmptyEmitted) return;
        lodEmptyEmitted = true;
        files.push({ name: `${rp}models/entity/craftmatic_lod_empty.geo.json`, data: geoJson(LOD_EMPTY_GEOMETRY) });
    };
    /** Face-atlas textures already written, by name: the chunks of one shell share one atlas file. */
    const emittedFaceAtlases = new Set<string>();
    /** Every compiled entity's geometry and the index of its `.geo.json` in `files`, by type id (`separateEntitiesFromNeighbours`). */
    const shippedGeometries = new Map<string, { fileIndex: number; geo: EmittableGeometry }>();
    /**
     * Emit one compiled entity's four files (+ swatches, LOD hull).
     * `faceAtlasName` binds a face atlas under a shared name instead of the
     * entity's own: a split shell's chunks each carry the SAME atlas bytes
     * (the split copies the mesh), so one PNG serves them all.
     */
    const emitCompiledEntity = (ecid: string, geo: EmittableGeometry, behavior: unknown, animations?: ClientAnimations, lodEligible = false, faceAtlasName?: string): void => {
        // `faceArt: false` REFUSES rather than dropping a face: face art / head prints are not cleared for a release pack.
        if (!flags.faceArt && geo.meshes.some(m => m.faceAtlas)) throw new Error(`PackProfile faceArt is false but ${ecid} carries a face atlas (head print or face art).`);
        if (animations === MINIFIG_CLIENT_ANIMATIONS || animations === MINIDOLL_CLIENT_ANIMATIONS) minifigsEmitted++;
        const atlasName = faceAtlasName ?? `${ecid}_faces`;
        // Each geometry holds one LDraw colour and is textured with that
        // colour's flat swatch (box UV: `ldraw-entity-compiler.ts`).
        // A face geometry (`faceAtlas`) samples the entity's own face atlas,
        // alpha-tested (head-face.ts).
        const bindings: MeshBinding[] = geo.meshes.map(m => ({
            geometryId: m.id,
            texture: m.faceAtlas ? `textures/entity/${atlasName}` : `textures/entity/${legoMaterialSwatchName(m.material)}`,
            translucent: m.translucent,
            ...(m.faceAtlas ? { alphaTest: true } : {}),
        }));
        for (const m of geo.meshes) if (m.faceAtlas) {
            const name = atlasName;
            if (emittedFaceAtlases.has(name)) continue;
            emittedFaceAtlases.add(name);
            files.push({ name: `${rp}textures/entity/${name}.png`, data: m.faceAtlas.png });
            if (pbr) {
                // Printed ink remains the compiler's exact RGBA atlas for Fancy.
                // It is plastic too, so declare the same uniform ABS surface
                // response as the head below it, and the same Vibrant Visuals
                // albedo as the swatches (`<name>_vv.png`, FID-08), or a print
                // would draw brighter than the head it is printed on.
                // Microsoft permits an inline MER value and an omitted normal;
                // that avoids a differently sized companion image and preserves
                // the deliberately flat face layer.
                const abs = MATERIAL_PBR.abs;
                const vibrant = m.faceAtlas.vibrantPng !== undefined;
                if (vibrant) files.push({ name: `${rp}textures/entity/${name}_vv.png`, data: m.faceAtlas.vibrantPng! });
                files.push({ name: `${rp}textures/entity/${name}.texture_set.json`, data: json({
                    format_version: '1.16.100',
                    'minecraft:texture_set': {
                        color: vibrant ? `${name}_vv` : name,
                        metalness_emissive_roughness: [abs.metalness, abs.emissive, abs.roughness].map(value => Math.round(value * 255)),
                    },
                }) });
            }
        }
        // Distance LOD (opt-in): a per-colour surface hull of the cubes that were
        // just emitted, bound after the full-detail geometries and selected by
        // camera distance in the render controllers. A figure is never hulled -
        // it is already clamped to a few hundred cuboids and the player stands
        // next to it.
        let lod: LodBinding | undefined;
        if (lodMode === 'hull' && lodEligible) {
            const hull = buildLodHull(ecid, geo, { cellBlocks: DEFAULT_HULL_CELL_BLOCKS });
            if (hull) {
                // The query measures to the ROOT; the plan adds the entity's reach
                // so the camera is at least `lodDistance` from its nearest cube,
                // then fits the switch under the actor's render cull — or drops
                // the hull, since a hull the actor culls before showing is only
                // resident cuboids (10303's 760, 2026-09-21).
                const radiusBlocks = Math.round(hull.radiusBlocks * 10) / 10;
                const collisionBox = collisionBoxOf(behavior);
                // Planned for the largest wand size: the switch is a fixed root distance, the reach grows with the size (FID-03).
                const plan = planLodSwitch({ lodDistance, radiusBlocks: hull.radiusBlocks, largestSizeFactor: LOD_LARGEST_SIZE_FACTOR, collisionBox, explicit: lodExplicit });
                if (plan.ship) {
                    lod = { fullCount: bindings.length, distance: plan.switchDistance };
                    for (const mesh of hull.meshes) bindings.push({
                        geometryId: mesh.id,
                        texture: `textures/entity/${legoMaterialSwatchName(mesh.material)}`,
                        translucent: mesh.translucent,
                    });
                    files.push({ name: `${rp}models/entity/${ecid}_lod.geo.json`, data: geoJson(hull.value) });
                    emitLodEmptyGeometry();
                    lodHulls[ecid] = {
                        cuboids: hull.cuboids, colours: hull.colours, geometries: hull.meshes.length, cellBlocks: hull.cellBlocks,
                        shareOfEntity: Math.round(hull.cuboids / Math.max(1, geo.diagnostics.cubeCount) * 1000) / 1000,
                        radiusBlocks, switchDistance: plan.switchDistance, requestedSwitchDistance: plan.requestedSwitchDistance,
                        renderCullBlocks: plan.renderCullBlocks, nearestCubeBlocks: plan.nearestCubeBlocks, hullWindowBlocks: plan.hullWindowBlocks, switchSource: plan.switchSource,
                    };
                } else {
                    lodSkipped[ecid] = {
                        reason: plan.reason, radiusBlocks, requestedSwitchDistance: plan.requestedSwitchDistance, renderCullBlocks: plan.renderCullBlocks,
                        latestSwitchDistance: plan.latestSwitchDistance, nearestCubeBlocks: plan.nearestCubeBlocks, collisionBox: collisionBox ?? null, hullCuboidsNotShipped: hull.cuboids,
                    };
                }
            }
        }
        // The geometry file's index, so the cross-entity separation (below, once every entity is placed) can rewrite it.
        shippedGeometries.set(`${PACK_NAMESPACE}:${ecid}`, { fileIndex: files.length + 2, geo });
        files.push(
            { name: `${bp}entities/${ecid}.json`, data: json(behavior) },
            { name: `${rp}entity/${ecid}.entity.json`, data: json(clientEntity(ecid, bindings, 'entity', animations, lod)) },
            { name: `${rp}models/entity/${ecid}.geo.json`, data: geoJson(geo.value) },
            { name: `${rp}render_controllers/${ecid}.render_controllers.json`, data: json(meshControllers(ecid, bindings, lod, animations?.overlayColor)) },
        );
        // One swatch per LDraw colour: exact LDraw RGBA, plus the PBR maps.
        // Shared by every entity in the pack that uses the colour.
        for (const mesh of geo.meshes) {
            if (mesh.faceAtlas) continue; // textured by its own atlas, above
            emitSwatch(mesh.material, legoMaterialSwatchName(mesh.material));
        }
    };
    /**
     * The OLD whole-model shell's entity type, kept defined with NO geometry
     * once the shell ships as lattice chunks: a saved world still holds that
     * type, and the placement runtime migrates each such actor into the chunks
     * the moment it loads (`shellMigrations`, bedrock-placement-pack.ts). The
     * behaviour document is the shell's own (same collision box and size
     * groups, so the old actor's `minecraft:scale` still reads); the client
     * entity binds the shared empty geometry, so nothing is drawn and no LOD
     * hull is planned. Costs a definition, not a cuboid.
     */
    const emitLegacyShellStub = (ecid: string, behavior: unknown, swatchMaterial: LdrawEntityMaterial): void => {
        emitLodEmptyGeometry();
        // The swatch is one a chunk already emitted (the chunks go first), so the texture path resolves.
        const bindings: MeshBinding[] = [{ geometryId: LOD_EMPTY_GEOMETRY_ID, texture: `textures/entity/${legoMaterialSwatchName(swatchMaterial)}`, translucent: false }];
        files.push(
            { name: `${bp}entities/${ecid}.json`, data: json(behavior) },
            { name: `${rp}entity/${ecid}.entity.json`, data: json(clientEntity(ecid, bindings, 'entity')) },
            { name: `${rp}render_controllers/${ecid}.render_controllers.json`, data: json(meshControllers(ecid, bindings)) },
        );
    };
    /** A driven vehicle's wheel spin and body motion (bedrock-vehicle.ts): writes the animation file, returns what the client entity plays. */
    const emitDriveAnimation = (ecid: string, motion: VehicleMotion, geo: CompiledLdrawGeometry, scripted = motion === 'plane' || motion === 'boat', parts?: Parameters<typeof vehicleClientAnimation>[4]): ClientAnimations => {
        const anim = vehicleClientAnimation(ecid, motion, geo.wheelBones ?? [], scripted, parts);
        files.push({ name: `${rp}animations/${ecid}.animation.json`, data: json(anim.file) });
        return anim.client;
    };
    let creatorConfig: MinifigCreatorConfig | undefined;
    if (options.minifigCreator) {
        if (Object.keys(options.minifigCreator.slots.minidoll).length) throw new Error('Mini-doll creator export is unavailable: canonical doll rig positions are not measured.');
        const source = options.minifigCreator.slots.minifig;
        const library: MinifigCreatorConfig['library'] = { minifig: {}, minidoll: {} };
        const geometry: Record<string, string> = {}, controllers: Record<string, unknown> = {}, printTextures: Record<string, string> = {};
        const colourIds = options.minifigCreator.colours ?? MINIFIG_CREATOR_COLOURS;
        const colourMaterials = colourIds.map(color => resolveLdrawEntityMaterial(color));
        // Opaque colours draw with `entity`, translucent ones with `entity_alphablend`.
        // One blend material for the whole figure (the old default) let every
        // part show through every other on the device - the torso's neck through
        // the face, the print through the back - and dropped whole parts from
        // the picture a few blocks off (Saga, 2026-09-26).
        const materialOf = (m: { alpha: number }): string => (m.alpha < 1 ? 'Material.blend' : 'Material.default');
        const slotMaterials = colourMaterials.map(materialOf);
        const emptyGeometryId = `geometry.${PACK_NAMESPACE}.${id}_mf_empty`;
        geometry.empty = emptyGeometryId;
        // The slot a library part is compiled in is placed in the slot's
        // DEFAULT colour, so what a placement colour still decides (a plain
        // head's drawn face: dark ink on a light skin) matches the default figure.
        const defaultColours: Partial<Record<CreatorSlot, number>> = { torso: 4, arms: 4, head: 14, hands: 14, hips: 1, legs: 1 };
        /** Every rig bone's pivot as the compiled geometries place it; the empty geometry repeats them. */
        const bonePivots = new Map<string, number[]>();
        let cuboids = 0;
        for (const [slot, entries] of Object.entries(source) as Array<[CreatorSlot, NonNullable<typeof source[CreatorSlot]>]>) {
            const optional = slot === 'hair' || slot === 'held_right' || slot === 'held_left' || slot === 'back';
            const emitted: Array<[string, string, string]> = optional ? [['', 'None', '']] : [];
            if (optional) geometry[`${slot}_0`] = emptyGeometryId;
            const c = defaultColours[slot] ?? 0;
            for (let index = 0; index < entries.length; index++) {
                const entry = entries[index]!;
                const spec = slot === 'torso' ? { torso: { part: entry.part, color: c } }
                    : slot === 'head' ? { torso: { part: '973', color: 4 }, head: { part: entry.part, color: c } }
                    : slot === 'hair' ? { torso: { part: '973', color: 4 }, hair: { part: entry.part, color: c } }
                    : slot === 'hips' ? { torso: { part: '973', color: 4 }, hips: { part: entry.part, color: c } }
                    : slot === 'legs' ? (() => { if (entry.part !== '3816') throw new Error(`Creator legs require an explicit known pair; unsupported base ${entry.part}.`); return { torso: { part: '973', color: 4 }, legs: { right: '3816', left: '3817', color: c } }; })()
                    : slot === 'arms' ? (() => { if (entry.part !== '3818') throw new Error(`Creator arms require an explicit known pair; unsupported base ${entry.part}.`); return { torso: { part: '973', color: 4 }, arms: { right: '3818', left: '3819', color: c } }; })()
                    : slot === 'hands' ? { torso: { part: '973', color: 4 }, hands: { part: entry.part, color: c } }
                    : slot === 'held_right' ? { torso: { part: '973', color: 4 }, heldRight: { part: entry.part, color: c } }
                    : slot === 'held_left' ? { torso: { part: '973', color: 4 }, heldLeft: { part: entry.part, color: c } }
                    : { torso: { part: '973', color: 4 }, cape: { part: entry.part, color: c } };
                const assembled = minifigFromSpec(spec as Parameters<typeof minifigFromSpec>[0]);
                const wanted = slot === 'torso' ? 'torso' : slot === 'head' ? 'head' : slot === 'hair' ? 'headwear' : slot === 'back' ? 'back' : slot.startsWith('held') ? 'held' : slot;
                const inSlot = (i: number): boolean => assembled.slots[i] === wanted || (wanted === 'arms' && assembled.slots[i]!.startsWith('arm_')) || (wanted === 'hands' && assembled.slots[i]!.startsWith('hand_')) || (wanted === 'legs' && assembled.slots[i]!.startsWith('leg_'));
                const bricks = assembled.bricks.filter((_, i) => inSlot(i));
                if (!bricks.length) { warnings.push(`${entry.part}: no ${slot} geometry was produced; omitted from creator library.`); continue; }
                const cid = `${id}_mf_${slot}_${index}`;
                const geo = await compileLdrawEntityGeometry(cid, 'figure', bricks, { scale: figureUnitsPerLdu, partGeometry: options.partGeometry, quality: options.minifigCreator.quality ?? options.entityQuality, rig: { bones: assembled.rig.bones, boneOf: assembled.rig.boneOf.filter((_, i) => inSlot(i)) }, wholeModel: true, pbr,
                    // Canonical minifig feet are y=72 LDU. Every library slot
                    // shares that origin; never recenter a head at its own floor.
                    originLdu: [0, 72, 0], inheritMaterialId: true, faceTextures: false });
                diagnostics[cid] = geo.diagnostics; cuboids += geo.diagnostics.cubeCount;
                const printMeshes = geo.meshes.filter(candidate => candidate.material.colorId !== 16);
                if (printMeshes.length > MAX_PRINT_LAYERS) {
                    warnings.push(`${entry.part}: rejected from creator library; ${printMeshes.length} fixed print layers exceed the ${MAX_PRINT_LAYERS}-layer limit.`);
                    continue;
                }
                for (const g of (geo.value as { 'minecraft:geometry': Array<{ bones: Array<{ name: string; pivot?: number[] }> }> })['minecraft:geometry'])
                    for (const b of g.bones) if (b.pivot && !bonePivots.has(b.name)) bonePivots.set(b.name, b.pivot);
                files.push({ name: `${rp}models/entity/${cid}.geo.json`, data: geoJson(geo.value) });
                const mesh = geo.meshes.find(candidate => candidate.material.colorId === 16); if (!mesh) { warnings.push(`${entry.part}: no inherited-colour base mesh was produced; omitted from creator library.`); continue; }
                const key = `${slot}_${emitted.length}`; geometry[key] = mesh.id;
                // A printed part has one symbolic/base-colour mesh plus one or
                // more explicit-colour meshes.  Main geometry remains slot
                // tinted; each print layer gets its own fixed swatch controller.
                for (const [layer, print] of printMeshes.entries()) {
                    const printKey = `${key}_print_${layer}`;
                    geometry[printKey] = print.id;
                    const textureKey = `print_${slot}_${emitted.length}_${layer}`;
                    const textureName = legoMaterialSwatchName(print.material);
                    printTextures[textureKey] = `textures/entity/${textureName}`;
                    emitSwatch(print.material, textureName);
                    controllers[`controller.render.${PACK_NAMESPACE}.${id}_mf_${slot}_${emitted.length}_print_${layer}`] = { arrays: { geometries: { 'Array.p': ['Geometry.empty', `Geometry.${printKey}`] } }, geometry: `Array.p[q.property('craftmatic:${slot}') == ${emitted.length}]`, materials: [{ '*': materialOf(print.material) }], textures: [`Texture.${textureKey}`] };
                }
                emitted.push([entry.part, entry.label ?? entry.part, entry.group ?? 'Other']);
            }
            library.minifig[slot] = emitted;
            if (emitted.length) controllers[`controller.render.${PACK_NAMESPACE}.${id}_mf_${slot}`] = {
                arrays: {
                    geometries: { 'Array.g': emitted.map((_, i) => `Geometry.${slot}_${i}`) },
                    textures: { 'Array.swatch': colourIds.map((_, i) => `Texture.sw_${i}`) },
                    materials: { 'Array.mat': slotMaterials },
                },
                geometry: `Array.g[q.property('craftmatic:${slot}')]`,
                textures: [`Array.swatch[q.property('craftmatic:c_${slot}')]`],
                materials: [{ '*': `Array.mat[q.property('craftmatic:c_${slot}')]` }],
            };
        }
        // The empty geometry (index 0 of an optional slot, and every print layer
        // when its part is not chosen) carries the rig's bones at the SAME pivots
        // as every compiled part. Bedrock derives `armor_offset.default_neck` from
        // a geometry's `head` bone; with the empty one's head at the origin, every
        // head and hair geometry logged "model already has a locator … that
        // doesn't exactly match" (one content-log error each, Pixel and Saga).
        files.push({ name: `${rp}models/entity/${id}_mf_empty.geo.json`, data: geoJson({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: emptyGeometryId, texture_width: 1, texture_height: 1, visible_bounds_width: 1, visible_bounds_height: 1, visible_bounds_offset: [0, 0, 0] }, bones: MINIFIG_BONES.map(b => ({ name: b.name, ...(b.parent ? { parent: b.parent } : {}), pivot: bonePivots.get(b.name) ?? [0, 0, 0] })) }] }) });
        const swatchIcons: string[] = [];
        const textures: Record<string, string> = { ...printTextures };
        for (let i = 0; i < colourIds.length; i++) {
            const name = legoMaterialSwatchName(colourMaterials[i]!);
            textures[`sw_${i}`] = `textures/entity/${name}`;
            swatchIcons.push(`textures/entity/${name}`);
            emitSwatch(colourMaterials[i]!, name);
        }
        // Named colours with their swatch as the button icon: the wand's colour
        // list read "Colour 0 … Colour 378" on the device.
        const colours = colourIds.map((color, i) => [color, bedrockInGameText(ldrawColourName(color)), swatchIcons[i]!] as [number, string, string]);
        const firstTranslucent = colourMaterials.findIndex(m => m.alpha < 1);
        const defaults: Record<string, number> = { 'craftmatic:family': 0, [POSE_PROPERTY]: 0 };
        for (const slot of Object.keys(library.minifig) as CreatorSlot[]) { defaults[`craftmatic:${slot}`] = 0; defaults[`craftmatic:c_${slot}`] = Math.max(0, colours.findIndex(([color]) => color === (defaultColours[slot] ?? 0))); }
        const figureId = `${PACK_NAMESPACE}:${entityId(`${id}_minifig`, 'f')}`;
        creatorConfig = { id, label, itemId: `${PACK_NAMESPACE}:${id}_minifig_wand`, shortAlias: `mf_${id.slice(-6)}`, figureType: figureId, library, colours, firstTranslucentColour: firstTranslucent < 0 ? colours.length : firstTranslucent, defaults: { minifig: defaults, minidoll: defaults }, presets: options.minifigCreator.presets ?? [], worldCap: 200, savedCap: 100, pageSize: 8, poses: CREATOR_POSES.map(p => [bedrockInGameText(p.name), !!p.still]) };
        // An int property's range must be WIDER than one value: Bedrock refuses
        // `[0, 0]` ("range max is less than range min", Pixel 2026-09-25) and with
        // it the entity's WHOLE property component, so every `q.property` failed
        // and the wand could not set `craftmatic:draft`. A slot with one entry
        // (or none) keeps [0, 1]; the wand only ever writes listed indices.
        // `creatorFigureBehavior` (bedrock-minifig-wand.ts) builds it, shared with the simulator tests.
        const creatorBehavior = creatorFigureBehavior(creatorConfig, ENTITY_FORMAT_VERSION);
        // A released creator figure walks with the set's own figures (scripts/figures.js,
        // bedrock-figure-life.ts): no vanilla stroll, which never pathed over the
        // collider floors and wandered off a model. The runtime skips a figure
        // while it is a draft (`craftmatic:draft`), so editing one holds it still.
        figureBodies[figureId] = 1.8;
        // Poses layer over the rig's own walk and sit, each gated on `craftmatic:pose`.
        // No `look`: on the Saga (2026-09-26) it turned a creator head 60-90 degrees
        // off its body (face on the side, torso print square on), for a draft with
        // no look target and for the pack's reference NPC alike, so the face was
        // never where the body faced. TODO(figures): the same animation drives
        // every set figure's head (MINIFIG_CLIENT_ANIMATIONS, minifig-rig.ts);
        // measure its sign against the Z-mirrored geometry frame on the device.
        const pose = creatorPoseAnimations(id, figureUnitsPerLdu);
        files.push({ name: `${bp}entities/${id}_minifig.json`, data: json(creatorBehavior) }, { name: `${rp}entity/${id}_minifig.entity.json`, data: json({ format_version: '1.10.0', 'minecraft:client_entity': { description: { identifier: figureId, materials: { default: 'entity', blend: 'entity_alphablend' }, textures, geometry, render_controllers: Object.keys(controllers), animations: { walk: MINIFIG_CLIENT_ANIMATIONS.animations.walk, sit: MINIFIG_CLIENT_ANIMATIONS.animations.sit, ...pose.animations }, scripts: { animate: [...MINIFIG_CLIENT_ANIMATIONS.animate.filter(a => a !== 'look'), ...pose.animate] } } } }) }, { name: `${rp}animations/${id}_minifig.animation.json`, data: json(MINIFIG_ANIMATIONS) }, { name: `${rp}animations/${id}_minifig_pose.animation.json`, data: json(pose.file) }, { name: `${rp}render_controllers/${id}_minifig.render_controllers.json`, data: json({ format_version: '1.8.0', render_controllers: controllers }) }, { name: `${bp}items/${id}_minifig_wand.json`, data: json({ format_version: '1.20.80', 'minecraft:item': { description: { identifier: `${PACK_NAMESPACE}:${id}_minifig_wand`, menu_category: { category: 'items' } }, components: { 'minecraft:icon': 'brick', 'minecraft:max_stack_size': 1 } } }) });
        addEntityName(figureId, `${label} Custom Minifig`, true);
        warnings.push(`${label}: creator library compiled ${cuboids} cuboids across ${Object.values(library.minifig).reduce((n, a) => n + a.length, 0)} selectable minifig parts. Mini-dolls are excluded because their canonical rig is unmeasured.`);
    }
    // Brick-accurate building: the scenery's parts compiled as one static
    // entity on the grid's own frame, over invisible colliders that follow
    // the part heights (bedrock-building-shell.ts).
    if (options.shell && options.shell.bricks.length && scenery.countNonAir()) {
        const rawShell = `${id}_shell`;
        const shellId = entityId(rawShell, 'b');
        options.onProgress?.(`compiling ${label} brick geometry`, 72);
        try {
            const sgeo = await compileStaticProp(shellId, options.shell.bricks, {
                ...(options.trackGrainLdu ? { pinGrain: { ldu: options.trackGrainLdu, parts: isTrackPart } } : {}),
                // Lit from open sky above the roof, not from inside the colliders (Pixel round 4: three shells near-black).
                originAboveModel: true,
            });
            recordCompiled(shellId, sgeo);
            const at = sceneGridPoint(options.shell.frame, sgeo.originLdu);
            // Split the FINISHED geometry, not its input parts: the grain,
            // hidden-face, merge and coplanar plans still run exactly once.
            // Original collider boxes and aggregate diagnostics remain below.
            const split = splitStaticShell(shellId, sgeo, shellLattice);
            warnings.push(...split.warnings);
            // Cubes cut to stay in draw reach of their cell's root at 400 % (A-18) are resident cuboids like any other.
            if (split.addedCubes) {
                diagnostics[shellId] = { ...diagnostics[shellId]!, cubeCount: diagnostics[shellId]!.cubeCount + split.addedCubes };
                warnings.push(`${label}: ${split.cutCubes} shell cube${split.cutCubes === 1 ? '' : 's'} reached past the ${shellLattice.radiusLimitBlocks}-block draw target from ${split.cutCubes === 1 ? 'its' : 'their'} cell root at ${STATIC_SHELL_CULL_MAX_SCALE * 100} percent and ${split.cutCubes === 1 ? 'was' : 'were'} cut along the longest axis into pieces within it (+${split.addedCubes} cuboids, the same drawn boxes).`);
            }
            const chunked = split.chunks.some(chunk => chunk.id !== shellId);
            for (const [index, chunk] of split.chunks.entries()) {
                const chunkLabel = chunked ? `${label} bricks ${index + 1}` : `${label} bricks`;
                // Every chunk carries the same face atlas bytes (the split copies the mesh): one file under the shell's name.
                // A lattice chunk never ships a distance hull: each switches on the camera's distance to ITS OWN root,
                // so a model's far chunks drew as 1-block voxels beside its near chunks in full detail - the
                // "blockier models" the user saw from 15 blocks off 76457 after the 13-block lattice (2026-10-12)
                // made every chunk's reach small enough for `planLodSwitch` to ship one (FID-03, 2026-10-22).
                emitCompiledEntity(chunk.id, chunk.geo, shellBehavior(chunk.id, chunk.geo.sizeBlocks), undefined, !chunked, chunked ? `${shellId}_faces` : undefined);
                addEntityName(`${PACK_NAMESPACE}:${chunk.id}`, chunkLabel, false);
                actors.push({ typeId: `${PACK_NAMESPACE}:${chunk.id}`, label: chunkLabel,
                    x: at[0] + chunk.offsetBlocks[0], y: at[1] + sgeo.originLiftBlocks + chunk.offsetBlocks[1], z: at[2] + chunk.offsetBlocks[2], yaw: 0 });
                extraComponents.push({ id: chunk.id, label: chunkLabel, kind: 'shell', provenance: chunked
                    ? `lattice cell ${chunk.cell.join(',')} (${shellLattice.cellBlocks}-block cells${shellLattice.kind === 'landmark' ? ', the landmark lattice' : ''}) of one ${options.shell.bricks.length}-part global compile, ${index + 1}/${split.chunks.length}`
                    : `${options.shell.bricks.length} parts compiled as the building's visible geometry` });
            }
            if (chunked && lodMode === 'hull') warnings.push(`${label}: the building's ${split.chunks.length} lattice chunks ship no distance hull - each would switch on its own root's distance and draw voxels beside its full-detail neighbours; they draw in full until the actor cull.`);
            if (chunked) {
                // A saved world may still hold the whole-model actor of an
                // earlier pack: its type stays defined, drawing nothing, and
                // the runtime migrates each one into these chunks on load.
                emitLegacyShellStub(shellId, shellBehavior(shellId, sgeo.sizeBlocks), sgeo.meshes[0]!.material);
                addEntityName(`${PACK_NAMESPACE}:${shellId}`, `${label} bricks`, false);
                shellMigrations.push({ legacyTypeId: `${PACK_NAMESPACE}:${shellId}`, chunks: split.chunks.map(chunk => ({ typeId: `${PACK_NAMESPACE}:${chunk.id}`, offset: chunk.offsetBlocks })) });
                spatialShell = { aggregateId: shellId, maxScale: STATIC_SHELL_CULL_MAX_SCALE, cellBlocks: shellLattice.cellBlocks, radiusLimitBlocks: shellLattice.radiusLimitBlocks,
                    ...(shellLattice.kind === 'landmark' ? { lattice: 'landmark' as const } : {}),
                    legacy: { id: shellId, cubes: 0, migration: 'The old whole-model type is defined with no geometry; the placement runtime replaces a loaded one with these chunks (shellMigrations in placement.js).' },
                    actors: split.chunks.map(chunk => ({ id: chunk.id, cell: chunk.cell, cubes: chunk.geo.diagnostics.cubeCount, meshes: chunk.geo.meshes.length, bones: chunk.bones,
                        radiusBlocks: chunk.radiusBlocks, offsetBlocks: chunk.offsetBlocks, oversizedCubes: chunk.oversizedCubes, buriedRootCubes: chunk.buriedRootCubes })) };
            }
            // The model's moving parts, each its own hinged entity on the
            // shell's frame (bedrock-interactives.ts). A part that is not a
            // doorway keeps its closed geometry in the colliders (a cupboard,
            // a window pane, a turntable's load); a doorway's closed cells are
            // laid by the runtime, so its boxes stay out of the static grid.
            const staticIxBoxes: Array<{ min: Vec3; max: Vec3 }> = [];
            const compiledIx: Array<{ it: SceneInteractive; typeId: string; label: string; hit: InteractiveHitboxes; boxes: ColliderSourceBox[] }> = [];
            const ixCounts = new Map<string, number>();
            // Tap boxes that follow each part's own shape, kept off each other
            // and off the seats before anything is compiled (bedrock-interactives.ts).
            const ixFrame = options.interactives?.frame;
            // The pipeline hands them in already separated (it.hit); a caller that did not gets them shaped and separated here.
            const ixHits = (options.interactives?.items ?? []).map(it => ({ origin: sceneGridPoint(ixFrame!, it.anchorLdu), hit: it.hit ?? interactiveHitboxes(it, p => sceneGridPoint(ixFrame!, p)) }));
            const separated = (options.interactives?.items ?? []).every(it => it.hit) ? { shrunk: 0, dropped: 0 } : separateHitboxes(ixHits, (options.seats ?? []).map(s => [s.x, s.y, s.z]));
            if (separated.shrunk || separated.dropped) warnings.push(`${label}: ${separated.shrunk} tap box shrink step${separated.shrunk === 1 ? '' : 's'} and ${separated.dropped} dropped box${separated.dropped === 1 ? '' : 'es'} keep the moving parts' tap boxes off each other and off the seats.`);
            for (const [ixIndex, it] of (options.interactives?.items ?? []).entries()) {
                // A part separation emptied (a caller that did not filter them out, as the pipeline does) keeps its own boxes rather than none.
                const hit = ixHits[ixIndex]!.hit.closed.length && ixHits[ixIndex]!.hit.open.length ? ixHits[ixIndex]!.hit : interactiveHitboxes(it, p => sceneGridPoint(ixFrame!, p));
                const noun = interactiveNoun(it);
                const n = (ixCounts.get(noun) ?? 0) + 1;
                ixCounts.set(noun, n);
                const ixId = entityId(`${id}_${noun.toLowerCase().replace(/[^a-z]+/g, '_')}_${n}`, 'x');
                const typeId = `${PACK_NAMESPACE}:${ixId}`;
                const ixLabel = `${noun} ${n}`;
                options.onProgress?.(`compiling ${label} ${ixLabel.toLowerCase()}`, 73);
                try {
                    const igeo = await compileStaticProp(ixId, it.bricks, {
                        rig: interactiveRig(it.bricks.length, it.pivotLdu, it.axisLdu, it.anchorLdu), originLdu: it.anchorLdu,
                    });
                    recordCompiled(ixId, igeo, false);
                    // A sliding part (a drawer, a roller or sliding door) eases its distance; a hinged one its angle.
                    const rate = (it.slide ? Math.abs(it.angleDeg) : Math.max(Math.abs(it.angleDeg), OPEN_DEG[it.kind])) / SWING_SECONDS;
                    const anim = interactiveAnimation(typeId, rate, it.slide ? unitsPerLdu : undefined);
                    emitCompiledEntity(ixId, igeo, interactiveBehavior(typeId, it, hit), { animations: { turn: anim.id }, animate: ['turn'], initialize: anim.initialize, preAnimation: anim.preAnimation });
                    files.push({ name: `${rp}animations/${ixId}.animation.json`, data: json(anim.file) });
                    addEntityName(typeId, `${label} ${ixLabel.toLowerCase()}`, false);
                    const at = sceneGridPoint(options.interactives!.frame, igeo.originLdu);
                    actors.push({ typeId, label: `${label} ${ixLabel.toLowerCase()}`, x: at[0], y: at[1] + igeo.originLiftBlocks, z: at[2], yaw: 0, interactive: compiledIx.length });
                    extraComponents.push({ id: ixId, label: `${label} ${ixLabel.toLowerCase()}`, kind: 'shell', provenance: `${it.bricks.length} source placement${it.bricks.length === 1 ? '' : 's'} (${it.part}) hinged at the measured ${it.kind === 'turnable' ? 'spin axis' : 'hinge'}` });
                    if (!PASSAGE_KINDS.has(it.kind)) staticIxBoxes.push(...(igeo.partBoxesLdu ?? []));
                    compiledIx.push({ it, typeId, label: ixLabel, hit, boxes: igeo.partBoxesLdu ?? [] });
                } catch (e) {
                    warnings.push(`${label}: ${ixLabel.toLowerCase()} (${it.part}) could not be compiled (${e instanceof Error ? e.message : String(e)}); it is missing from the build.`);
                }
            }
            // Doors stacked in one doorway (interactivity-stage.ts `doorStacks`): only one of a stack can work, so the
            // one that leads somewhere opens and the rest are held shut (`fixed`), their closed boxes static colliders.
            for (const k of chooseStackedDoors(compiledIx, { scenery, staticBoxes: [...(sgeo.partBoxesLdu ?? []), ...staticIxBoxes], frame: options.shell.frame, keepClear: options.colliderKeepClear })) {
                compiledIx[k] = { ...compiledIx[k]!, it: { ...compiledIx[k]!.it, fixed: true } };
                staticIxBoxes.push(...compiledIx[k]!.boxes);
                warnings.push(`${label}: ${compiledIx[k]!.label.toLowerCase()} is held shut: it stands on another door's leaf in the same doorway, and the other one leads further.`);
            }
            // A crank-train mechanism (bedrock-mechanism.ts, IX-06): its moving half is ONE entity on the shell's frame,
            // nested stages under a root that takes the placement's turn and size. It lays no colliders: it moves.
            if (options.mechanism) {
                const train = options.mechanism.train;
                const mxId = entityId(`${id}_mechanism`, 'x');
                const typeId = `${PACK_NAMESPACE}:${mxId}`;
                const mxLabel = `${label} ${train.label.toLowerCase()}`;
                options.onProgress?.(`compiling ${label} ${train.label.toLowerCase()} mechanism`, 73);
                try {
                    const mgeo = await compileStaticProp(mxId, train.bricks, { rig: mechanismRig(train), originLdu: train.anchorLdu });
                    recordCompiled(mxId, mgeo, false);
                    // The culling box covers the whole sweep (spun, undocked) at the largest wand size: the rig's root
                    // scales the geometry, `minecraft:scale` does not, so the declared box does not grow with the size.
                    const grow = Math.max(...SIZE_STEPS) / 100, o = mgeo.originLdu, lift = mgeo.originLiftBlocks * 16;
                    const swept = sweptPoints(train).map(p => [(p[0] - o[0]) * unitsPerLdu * grow, (-(p[1] - o[1]) * unitsPerLdu - lift) * grow, (p[2] - o[2]) * unitsPerLdu * grow] as Vec3);
                    const lo: Vec3 = [Math.min(...swept.map(p => p[0])), Math.min(...swept.map(p => p[1])), Math.min(...swept.map(p => p[2]))];
                    const hi: Vec3 = [Math.max(...swept.map(p => p[0])), Math.max(...swept.map(p => p[1])), Math.max(...swept.map(p => p[2]))];
                    widenVisibleBounds(mgeo.value, { min: lo, max: hi }, 2 * 16);
                    const hit = mechanismHitBox(train, p => sceneGridPoint(options.mechanism!.frame, p));
                    const anim = mechanismAnimation(typeId, train, unitsPerLdu);
                    emitCompiledEntity(mxId, mgeo, mechanismBehavior(typeId, hit), { animations: { mechanism: anim.id }, animate: ['mechanism'], initialize: anim.initialize, preAnimation: anim.preAnimation });
                    files.push({ name: `${rp}animations/${mxId}.animation.json`, data: json(anim.file) });
                    addEntityName(typeId, mxLabel, false);
                    const at = sceneGridPoint(options.mechanism.frame, mgeo.originLdu);
                    actors.push({ typeId, label: mxLabel, x: at[0], y: at[1] + mgeo.originLiftBlocks, z: at[2], yaw: 0, mechanism: 0 });
                    extraComponents.push({ id: mxId, label: mxLabel, kind: 'shell', provenance: `${train.bricks.length} source placements on ${train.stages.length} nested stages (${train.stages.map(s => s.kind).join(' > ')}); ${train.fixed.length} stay in the shell (set canon crank train)` });
                    mechanismConfig = { family: MECHANISM_FAMILY, label, items: [{ type: typeId, label: train.label }], phaseTicks: MECHANISM.PHASE_TICKS, stopTicks: MECHANISM.STOP_TICKS };
                    mechanismReport = train.report;
                } catch (e) {
                    warnings.push(`${label}: the ${train.label} mechanism could not be compiled (${e instanceof Error ? e.message : String(e)}); its parts are missing from the build.`);
                }
            }
            const colliderBoxes = [...(sgeo.partBoxesLdu ?? []), ...staticIxBoxes];
            const colliders = buildColliderGrid(scenery, colliderBoxes, options.shell.frame, options.colliderKeepClear);
            // The grid as the drawn geometry lays it, before the doorway planner and clearance change it: the
            // per-size carve keeps every cell the planners lay PAST it (an access stair, a sill: nothing drawn).
            const geometryRuns = encodeColliderRuns(colliders.grid, COLLIDER_BLOCK_ID).runs;
            // The part geometry per cell goes along so a threshold tread or stair stands on a floor, never on a wall's rim (`standingTop16`).
            // What stands in the open air around the model, which an access stair may not take
            // (`accessAvoidCells`): the ride paths and their exits, the coaster track, the mounts'
            // tops and orbits, the vehicles' footprints, every figure and every seat.
            const avoid = compiledIx.length ? accessAvoidCells({
                points: [
                    ...(options.figures ?? []).map(f => [f.x, f.y, f.z] as const),
                    ...(options.seats ?? []).map(q => [q.x, q.y, q.z] as const),
                    ...(options.mounts?.items ?? []).map(m => m.top),
                    ...(options.rides?.items ?? []).flatMap(r => r.exits ?? []),
                    ...(options.funfair?.items ?? []).flatMap(r => r.seats.map(q => q.exit)),
                ],
                paths: [
                    ...(options.rides?.items ?? []).map(r => r.path),
                    ...(options.funfair?.items ?? []).flatMap(r => r.seats.map(q => q.path)),
                    ...(options.coasterRoutes ?? []).map(r => r.points),
                    ...(options.mounts?.items ?? []).map(m => m.path),
                ],
                boxes: (options.components ?? []).map(c => {
                    const p = componentSpawnPoint(c, grid), r = c.sceneScale ?? 1;
                    return { min: [p.x - c.grid.width * r / 2, p.y, p.z - c.grid.length * r / 2] as const, max: [p.x + c.grid.width * r / 2, p.y + c.grid.height * r, p.z + c.grid.length * r / 2] as const };
                }),
            }) : undefined;
            const ixPlans: Array<InteractiveColliderPlan | null> = compiledIx.length ? planInteractiveColliders(colliders.grid, compiledIx.map(c => c.it), options.shell.frame, colliders.layers, avoid) : [];
            doorApproaches = ixPlans.flatMap(pl => pl?.approach.length && pl.blocking.length ? [{ columns: pl.approach, floor16: pl.floor16, cells: pl.blocking }] : []);
            // Did any access stair take a column of the margin the pipeline widened the grid by?
            const m = options.accessMargin;
            if (m) {
                const W = colliders.grid.width, L = colliders.grid.length;
                accessMarginUsed = ixPlans.some(pl => pl?.stairColumns?.some(([x, z]) => x < m.x0 || x >= W - m.x1 || z < m.z0 || z >= L - m.z1));
            }
            const shellIxFrame = options.shell.frame;
            /**
             * The runtime items of the compiled moving parts (blocking cells from the doorway plans, hinge, normal, leaf,
             * tap boxes, double-door pairs). One builder for the pack's config and for clearance's doorway rescue, which
             * walks the same doorways over trial grids (collider-clearance.ts `DoorwayRescue`).
             */
            const buildIxItems = (): InteractiveRuntimeItem[] => {
                // Blocks per LDU of this model (its collider frame): the opening is measured at the model's own scale.
                const ixBlocksPerLdu = shellIxFrame.scale / shellIxFrame.cellXZ;
                const items: InteractiveRuntimeItem[] = compiledIx.map((c, k) => interactiveRuntimeItem(c.it, c.typeId, c.label, ixPlans[k] ?? null, ixBlocksPerLdu));
                linkSharedDoorways(items);
                // The hinge in the model's block frame (the walk preview swings the leaf about it; the runtime ignores it).
                items.forEach((item, k) => {
                    const it = compiledIx[k]!.it, f = shellIxFrame;
                    const p = sceneGridPoint(f, it.pivotLdu), q = sceneGridPoint(f, [it.pivotLdu[0] + it.axisLdu[0] * LDU_PER_BLOCK, it.pivotLdu[1] + it.axisLdu[1] * LDU_PER_BLOCK, it.pivotLdu[2] + it.axisLdu[2] * LDU_PER_BLOCK]);
                    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(d[0]!, d[1]!, d[2]!) || 1;
                    item.pivot = [p[0], p[1], p[2]].map(v => Math.round(v * 1e4) / 1e4) as [number, number, number];
                    item.axis = d.map(v => Math.round(v / l * 1e4) / 1e4) as [number, number, number];
                    if (it.leaf) {
                        const nq = sceneGridPoint(f, [it.pivotLdu[0] + it.leaf.normal[0] * LDU_PER_BLOCK, it.pivotLdu[1] + it.leaf.normal[1] * LDU_PER_BLOCK, it.pivotLdu[2] + it.leaf.normal[2] * LDU_PER_BLOCK]);
                        const nd = [nq[0] - p[0], nq[1] - p[1], nq[2] - p[2]], nl = Math.hypot(nd[0]!, nd[1]!, nd[2]!) || 1;
                        item.normal = nd.map(v => Math.round(v / nl * 1e4) / 1e4) as [number, number, number];
                        // The closed leaf in model blocks: the runtime's occupancy test (`obstructed`).
                        const q4 = (v: number[]): number[] => v.map(x => Math.round(x * 1e4) / 1e4);
                        const c0 = sceneGridPoint(f, it.leaf.corner), ca = sceneGridPoint(f, [it.leaf.corner[0] + it.leaf.along[0], it.leaf.corner[1] + it.leaf.along[1], it.leaf.corner[2] + it.leaf.along[2]]), cu = sceneGridPoint(f, [it.leaf.corner[0] + it.leaf.up[0], it.leaf.corner[1] + it.leaf.up[1], it.leaf.corner[2] + it.leaf.up[2]]);
                        item.leaf = { c: q4(c0), a: q4([ca[0] - c0[0], ca[1] - c0[1], ca[2] - c0[2]]), u: q4([cu[0] - c0[0], cu[1] - c0[1], cu[2] - c0[2]]), n: q4(item.normal), t: Math.round(it.leaf.thicknessLdu * f.scale / f.cellXZ * 1e4) / 1e4 };
                    }
                    // The tap boxes the entity ships (turn 0, 100 %): the runtime's line-of-sight test.
                    item.hit = { c: compiledIx[k]!.hit.closed, o: compiledIx[k]!.hit.open };
                    // A sliding part: model blocks per LDU along its axis (the Walk add-on moves it by this).
                    if (it.slide) item.slide = Math.round(l / LDU_PER_BLOCK * 1e5) / 1e5;
                });
                pairDoubleDoors(items);
                return items;
            };
            if (options.colliderClearance !== false) {
                // Clearance (collider-clearance.ts, docs/bedrock-interactivity.md):
                // pull every wall back to its own geometry where it is certain,
                // AFTER the doorway cut (which reasons on full cells) and with
                // every passage leaf closed; then re-read each doorway's
                // neighbours so a trimmed one is restored trimmed.
                const frame = options.shell.frame;
                const { leaves, leafPlanes, heldLeafPlanes } = clearanceLeaves(compiledIx.map(c => c.it), frame);
                const approaches = ixPlans.flatMap(pl => pl?.approach.length ? [{ columns: pl.approach, floor16: pl.floor16 }] : []);
                // The doorway rescue (collider-clearance.ts `DoorwayRescue`): a walkable-top trim refused near a doorway is
                // judged by that doorway's own 100 % walk - the same walk the wand's door count reads below.
                const rescueItems = compiledIx.length ? buildIxItems() : [];
                const rescueDims = { width: colliders.grid.width, height: colliders.grid.height, length: colliders.grid.length };
                const rescue: DoorwayRescue | undefined = rescueItems.some(it => it.passSize !== undefined && it.blocking.length) ? {
                    // A held-shut door is no doorway (it is not in `leaves` either): only the working leaves are rescued.
                    doorways: compiledIx.map(c => PASSAGE_KINDS.has(c.it.kind) && !c.it.fixed ? clearanceLeaves([c.it], frame).leaves[0] ?? null : null),
                    verdicts: g => doorwayWalkSummary({
                        cells: colliderSourceCells({ ...rescueDims, runs: encodeColliderRuns(g, COLLIDER_BLOCK_ID).runs }),
                        dims: rescueDims,
                        interactives: { family: INTERACTIVE_FAMILY, property: INTERACTIVE_PROPERTY, label, dims: rescueDims, colliders: { block: COLLIDER_BLOCK_ID, loState: colliderStates.lo, hiState: colliderStates.hi }, items: rescueItems, turnProperty: INTERACTIVE_TURN_PROPERTY, sizeProperty: INTERACTIVE_SIZE_PROPERTY },
                    }).verdicts,
                } : undefined;
                clearanceReport = applyColliderClearance({ grid: colliders.grid, layers: colliders.layers, leaves, leafPlanes, heldLeafPlanes, closedCells: ixPlans.flatMap(pl => pl?.blocking ?? []), approaches, ...(rescue ? { rescue } : {}) });
                captureDoorwayNeighbours(colliders.grid, ixPlans);
                const r = clearanceReport;
                warnings.push(`${label}: clearance - ${r.applied.wall} collider${r.applied.wall === 1 ? '' : 's'} pulled back to the walls' own geometry and ${r.applied.ceiling} low ceiling${r.applied.ceiling === 1 ? '' : 's'} raised to standing height (${r.freedBlocks} blocks freed); refused where not certain: ${CLEARANCE_REFUSALS.filter(k => r.refused[k]).map(k => `${r.refused[k]} ${k}`).join(', ') || 'none'}${r.rescued.trims ? `; ${r.rescued.trims} standing top${r.rescued.trims === 1 ? '' : 's'} trimmed to open ${r.rescued.doorways.map(d => compiledIx[d]?.label ?? `#${d}`).join(', ')} (its own walk)` : ''}${r.verified ? '' : ' (the leak check could not run on a grid this size: nothing trimmed)'}.`);
            }
            if (compiledIx.length) {
                const items = buildIxItems();
                interactiveConfig = { family: INTERACTIVE_FAMILY, property: INTERACTIVE_PROPERTY, label, dims: { width: colliders.grid.width, height: colliders.grid.height, length: colliders.grid.length }, colliders: { block: COLLIDER_BLOCK_ID, loState: colliderStates.lo, hiState: colliderStates.hi }, items, turnProperty: INTERACTIVE_TURN_PROPERTY, sizeProperty: INTERACTIVE_SIZE_PROPERTY, seatBox: { width: SEAT_HIT_BOX.width, height: SEAT_HIT_BOX.height, pivot: [...SEAT_HIT_BOX.pivot] } };
                interactiveReport = compiledIx.map((c, k) => ({
                    type: c.typeId, kind: c.it.kind, part: c.it.part, label: c.label, parts: c.it.bricks.length, angleDeg: items[k]!.angle,
                    offGridDeg: c.it.offGridDeg, ...(items[k]!.opening ? { openingBlocks: items[k]!.opening } : {}),
                    ...(items[k]!.passSize !== undefined ? { passSize: items[k]!.passSize } : {}),
                    blockingCells: items[k]!.blocking.length, cleared: ixPlans[k]?.cleared ?? 0, passageCleared: ixPlans[k]?.passageCleared ?? 0, thresholdTreads: ixPlans[k]?.treads ?? 0, stairTreads: ixPlans[k]?.stairTreads ?? 0, stairs: ixPlans[k]?.stairs ?? [], hitboxes: { closed: c.hit.closed.length, open: c.hit.open.length },
                    ...(c.it.sweep ? { sweepHits: c.it.sweep } : {}),
                }));
                warnings.push(interactiveSummary(label, items));
            }
            structureGrid = colliders.grid;
            plan = planStructureTiles(structureGrid, id, options.maxTile ?? BEDROCK_MAX_TILE);
            const runs = encodeColliderRuns(structureGrid, COLLIDER_BLOCK_ID);
            placementColliders = { width: structureGrid.width, height: structureGrid.height, length: structureGrid.length, block: COLLIDER_BLOCK_ID, loState: colliderStates.lo, hiState: colliderStates.hi, runs: runs.runs, keptCells: runs.keptCells };
            if (colliderBoxes.length) carveSource = colliderCarveSource(colliderBoxes, options.shell.frame, placementColliders, geometryRuns);
            // The fine walk's floors through the SAME map the colliders were laid with (`buildColliderGrid`: `sceneGridPoint` over the shell's frame).
            if (options.accessReachLdu?.length) {
                const shellFrame = options.shell.frame;
                fineReach = fineReachColumns(options.accessReachLdu, p => sceneGridPoint(shellFrame, p), placementColliders);
            }
            if (interactiveConfig) {
                // Walk every doorway at 100 % over the blocks this pack ships, so
                // the wand's door count is the walk's, not the leaf measurement's
                // (device 2026-09-24d: "6/6 clear" against 5 walkable, 41732).
                const walks = doorwayWalkSummary({ cells: colliderSourceCells(placementColliders), dims: interactiveConfig.dims, interactives: interactiveConfig });
                if (walks.note) { ixWalkNote = walks.note; warnings.push(`${label}: ${walks.note}`); }
                // Minecraft only hands a tap on an entity to the script within the player's reach
                // (device 2026-09-24e: nothing from 3.5 blocks and more), so say where to stand.
                ixWalkNote = [INTERACTIVE_REACH_NOTE, ixWalkNote].filter(Boolean).join(' ');
                if (interactiveReport) interactiveReport = interactiveReport.map((r, k) => ({ ...(r as object), ...(walks.verdicts[k] ? { walk100: walks.verdicts[k] } : {}) }));
            }
            files.push(
                // The full collider and its clearance forms (collider-form.ts): one block each.
                ...COLLIDER_BLOCK_IDS.map((_, v) => ({ name: `${bp}blocks/${colliderBlockFile(v)}`, data: json(colliderBlockDefinition(v, colliderEncoding)) })),
                // Only `sound` belongs here: the BP block already declares
                // `minecraft:material_instances` with this texture, which wins
                // for a data-driven block, so RP `blocks.json`'s own `textures`
                // key is silently ignored (dead config left in for the next
                // editor to trust). Trim it here rather than at
                // COLLIDER_BLOCKS_JSON's definition, which other packs/tests share.
                { name: `${rp}blocks.json`, data: json({ format_version: COLLIDER_BLOCKS_JSON.format_version, ...Object.fromEntries(COLLIDER_BLOCK_IDS.map(bid => [bid, { sound: COLLIDER_BLOCKS_JSON[COLLIDER_BLOCK_ID].sound }])) }) },
                { name: `${rp}textures/blocks/craftmatic_collider.png`, data: transparentPng() },
            );
            Object.assign(terrainTextures, COLLIDER_TERRAIN_TEXTURE);
            warnings.push(`${label}: brick-accurate building - ${sgeo.diagnostics.cubeCount} cuboids at ${sgeo.diagnostics.quality.microcellLdu} LDU over ${colliders.stats.colliders} invisible collider blocks (${colliders.stats.partial} part-height, ${colliders.stats.kept} doors/lights kept; laid from the shell's own geometry: ${colliders.stats.emptyVoxelsDropped} voxel cells with nothing to see dropped, ${colliders.stats.geometryBlocksAdded} geometry blocks the voxels missed added; ${colliders.stats.turnedBoxes} tilted cuboids laid from their own box, sparing ${colliders.stats.turnedCellsSpared} cells their bounding boxes held; ${colliders.stats.yawBoxes} cuboids turned about the vertical laid from their own box, ${colliders.stats.yawRunsKept} of their bounding-box corners kept as steps and ${colliders.stats.yawRunsDropped} dropped as floors over a drop or wall corners, sparing ${colliders.stats.yawCellsSpared} cells).`);
        } catch (e) {
            warnings.push(`${label}: the brick-accurate building could not be compiled (${e instanceof Error ? e.message : String(e)}); exported as blocks.`);
        }
    }
    // A door too small for a vanilla two-block opening cannot stay inside the
    // monolithic shell: the shell cannot hide only that leaf when the wand is
    // enlarged. Compile the exact source placement as its own static actor on
    // the same source/grid frame, then let PlacementActor retire it precisely
    // when runtimeDoorCandidates hangs the interactive vanilla permutation.
    for (const [index, leaf] of (options.leafActors ?? []).entries()) {
        if (!leaf.bricks.length) continue;
        const leafId = entityId(`${id}_door_leaf_${index + 1}`, 'd');
        options.onProgress?.(`compiling ${label} door leaf ${index + 1}`, 74);
        try {
            const lgeo = await compileStaticProp(leafId, leaf.bricks, { originAboveModel: true });
            recordCompiled(leafId, lgeo);
            // No hull: a leaf is drawn in its building's doorway, and a voxel leaf in a full-detail wall is the
            // same mixed detail as a hulled shell chunk (FID-03).
            emitCompiledEntity(leafId, lgeo, shellBehavior(leafId, lgeo.sizeBlocks), undefined, false);
            addEntityName(`${PACK_NAMESPACE}:${leafId}`, `${label} door leaf`, false);
            const at = sceneGridPoint(leaf.frame, lgeo.originLdu);
            actors.push({
                typeId: `${PACK_NAMESPACE}:${leafId}`,
                label: `${label} door leaf`,
                x: at[0], y: at[1] + lgeo.originLiftBlocks, z: at[2], yaw: 0,
                maxSizeExclusive: leaf.maxSizeExclusive,
                doorCandidateIndex: leaf.doorCandidateIndex,
                hideAt100: leaf.hideAt100,
            });
            extraComponents.push({ id: leafId, label: `${label} door leaf`, kind: 'shell', provenance: `${leaf.bricks.length} exact source door placement${leaf.bricks.length === 1 ? '' : 's'} visible below ${leaf.maxSizeExclusive}%` });
        } catch (e) {
            warnings.push(`${label}: a source door leaf could not be compiled (${e instanceof Error ? e.message : String(e)}); its interactive vanilla replacement remains available at ${leaf.maxSizeExclusive}%.`);
        }
    }
    let timeMachineConfig: TimeMachineConfig | undefined;
    const driverVehicles: VehicleDriverConfig['vehicles'] = [];
    /** Whether a native rotorcraft carries moving parts (vehicle-driver.js then answers a tap on them). */
    let nativePartsShipped = false;
    /** Fixed-wing aircraft and boats moved by scripts/vehicles.js (bedrock-vehicle.ts), with half their length for the bow probe. */
    const scriptedTypes: ScriptedVehicleConfig['types'] = {};
    /** The slides scripted vehicles carry, in vehicle order: each is a `slide` ride of rides.js on that vehicle (`VehicleSlideRuntime`). */
    const vehicleSlides: Array<{ typeId: string; label: string; part: string; runtime: VehicleSlideRuntime }> = [];
    /** Whether any scripted vehicle carries moving parts (`scripts/vehicles.js` then gets their constants). */
    let vehiclePartsShipped = false;
    const cameraVehicles: VehicleCameraConfig[] = [];
    /** Native driveables (a rotorcraft, a flyer's cloud) as hop sources; the scripted ones are added from `scriptedTypes` below. */
    const nativeHopSources: Record<string, HopSource> = {};
    const unmapped = new Set<string>();
    const cameraStyle: VehicleCameraStyle = options.cameraStyle ?? 'orbit';
    /** Writes the orbit preset (and, for ground vehicles, the boom preset) and returns the id the runtime applies. */
    const emitCameraPresets = (cid: string, kind: PlayableKind, size: { width: number; height: number; length: number }): VehicleCameraConfig => {
        const chase = chaseCameraPreset(cid, kind, size);
        files.push({ name: `${bp}cameras/presets/${cid}_chase.json`, data: json(chase.value) });
        const base = { typeId: `${PACK_NAMESPACE}:${cid}`, kind, radius: chase.radius, height: Math.round((size.height * 0.75 + 1.5) * 100) / 100, pivotY: Math.round(Math.max(0.5, size.height * 0.5) * 100) / 100 };
        if (kind === 'plane') return { ...base, preset: chase.id };
        const boom = boomCameraPreset(cid, size);
        files.push({ name: `${bp}cameras/presets/${cid}_boom.json`, data: json(boom.value) });
        return { ...base, preset: cameraStyle === 'boom' ? boom.id : chase.id };
    };
    // M03: our own brick blocks (`flags.brickBlocks`), the replacement for the vanilla concrete overrides a Marketplace pack must not ship.
    if (flags.brickBlocks) {
        Object.assign(terrainTextures, brickBlockTextures(PACK_NAMESPACE));
        for (const t of brickBlockTextureFiles(PACK_NAMESPACE)) files.push({ name: `${rp}${t.path}`, data: t.data });
        const brickSounds: Record<string, { sound: string }> = {};
        for (const colour of BRICK_BLOCK_COLOURS) for (const kind of BRICK_BLOCK_KINDS) {
            files.push({ name: `${bp}blocks/${kind}_${colour}.json`, data: json(brickBlockDefinition(PACK_NAMESPACE, colour, kind)) });
            brickSounds[brickBlockId(PACK_NAMESPACE, colour, kind)] = { sound: 'stone' };
        }
        files.push({ name: `${rp}models/blocks/${PACK_NAMESPACE}_plate.geo.json`, data: json(plateGeometry(PACK_NAMESPACE)) });
        // RP blocks.json is written once: merge into the collider entry's file when the shell branch already wrote it.
        const existing = files.findIndex(f => f.name === `${rp}blocks.json`);
        if (existing >= 0) files[existing] = { name: `${rp}blocks.json`, data: json({ ...JSON.parse(new TextDecoder().decode(files[existing]!.data)), ...brickSounds }) };
        else files.push({ name: `${rp}blocks.json`, data: json({ format_version: COLLIDER_BLOCKS_JSON.format_version, ...brickSounds }) });
    }
    // Registered after the shell block above, which may add the collider tile.
    files.push({ name: `${rp}textures/terrain_texture.json`, data: json({ resource_pack_name: `craftmatic_${id}`, texture_name: 'atlas.terrain', texture_data: terrainTextures }) });
    // M03: the compact collider spelling reaches the structure tiles too (their palette entries carry the block states).
    let tileGrid = structureGrid;
    {
        const before = structureGrid.reversePalette();
        let after = before;
        if (flags.compactColliderStates) after = compactColliderPalette(after);
        // M03 / T02-fix: the pack's own brick blocks stand where the dev pack places vanilla concrete.
        if (flags.brickBlocks) after = brickBlockPalette(after, PACK_NAMESPACE);
        if (after.some((entry, k) => entry !== before[k])) tileGrid = BlockGrid.fromRaw(structureGrid.width, structureGrid.height, structureGrid.length, structureGrid.rawData, after);
    }
    for (let i = 0; i < plan.length; i++) {
        const tile = plan[i]!, out = encodeMcstructureTile(tileGrid, tile);
        for (const state of out.unmapped) unmapped.add(state);
        files.push({ name: `${bp}structures/${PACK_NAMESPACE}/${tile.name}.mcstructure`, data: out.bytes });
        options.onProgress?.(`encoding structure ${i + 1}/${plan.length}`, Math.round((i + 1) / plan.length * 70));
    }
    // Every placement the model's static and vehicle geometry is built from: a vehicle's cuboid budget is its share of the shell's (`vehicleEntityQuality`).
    const modelParts = components.reduce((n, c) => n + (c.bricks?.length ?? 0), 0) + (options.shell?.bricks.length ?? 0);
    // A VEHICLE-ONLY pack (no shell, no colliders, nothing in the structure): what stands beside its vehicle stands
    // on the world's ground, and the grid is the footprint the wand places. Its display line-up (10365's eight
    // figures beside the hull, on a table the export does not ship) is set down on that ground and the grid widened
    // to hold it after the loop (`marginToHold`), as a scene's line-up is set down on the surface below
    // (`resolveFigureSpawn`), which needs colliders this pack does not have.
    const vehicleOnly = !options.shell && !placementColliders && !structureGrid.countNonAir();
    /** Each extra placed beside a vehicle-only pack's vehicle: its actor index and footprint (blocks, grid frame). */
    const besideVehicle: Array<{ actor: number; halfX: number; halfZ: number }> = [];
    /** The line-up figures set down on the ground, with the height they were lifted to (blocks), for the warning. */
    const groundedLineUp: Array<{ label: string; drop: number }> = [];
    for (const c of components) {
        const rawCid = safe(`${id}_${c.id}`).length === `${id}_${c.id}`.length ? safe(`${id}_${c.id}`) : safe(`${id.slice(0, 24)}_${c.id.slice(0, 12)}_${deterministicUuid(`${id}:${c.id}`).slice(0, 8)}`);
        const cid = entityId(rawCid, 'v');
        const fullTypeId = `${PACK_NAMESPACE}:${cid}`;
        const requestedFacing = options.vehicleFacing && options.vehicleFacing !== 'auto' ? options.vehicleFacing : c.forwardDirection ?? 'auto';
        // A brick component's nose is inferred by the compiler from its parts
        // (vehicle-facing.ts) and comes back resolved; a grid-only component
        // has no parts to read, so an unspecified car facing stays a guess.
        let ldrawGeo: CompiledLdrawGeometry | undefined;
        let facing: VehicleFacing = requestedFacing;
        // Its doors, lids and cupboards ride as bones of its own geometry - on a SCRIPTED vehicle, whose runtime opens
        // them on a tap (vehicle-parts.ts); the motion is the one decided below once the geometry exists.
        const motion0 = c.motion ?? vehicleMotionOf(c.kind, c.label);
        // A native ROTORCRAFT's too: vehicle-driver.js answers a tap on its parts (`vehicleDriverRuntime`).
        const carriedParts = c.bricks?.length && c.vehicleParts?.length && (isScriptedVehicle(c.kind, motion0) || motion0 === 'rotor') ? c.vehicleParts.slice(0, VEHICLE_PART.MAX) : [];
        if (c.bricks && c.bricks.length > 0) {
            options.onProgress?.(`compiling ${c.label} geometry`);
            ldrawGeo = await compileLdrawEntityGeometry(cid, c.kind, c.bricks, {
                scale: unitsPerLdu,
                facing: requestedFacing,
                // A helicopter's slim end is its tail boom, its round lamps no exhaust (vehicle-facing.ts).
                ...(c.kind === 'plane' && motion0 === 'rotor' ? { rotorcraft: true } : {}),
                userSeatAnchor: c.seatAnchor,
                partGeometry: options.partGeometry,
                quality: vehicleEntityQuality(options.entityQuality, c.bricks.length, modelParts),
                pbr,
                // Spinning wheels and a body that leans (bedrock-vehicle.ts).
                vehicleRig: true,
                attachLooseProps: c.fromScene === true,
                ...(c.extraSeatBricks?.length ? { extraSeatBricks: new Set(c.extraSeatBricks) } : {}),
                ...(carriedParts.length ? { vehicleParts: carriedParts.map(part => ({ bricks: new Set(part.bricks), pivotLdu: part.pivotLdu, axisLdu: part.axisLdu })) } : {}),
            });
            facing = ldrawGeo.facing;
        } else if (c.kind === 'car' && facing === 'auto') {
            warnings.push(`${c.label}: front/rear direction was not identifiable from source geometry; select an explicit vehicle facing if it drives backward.`);
        }
        const layout = componentLayout(c.kind, c.grid, c.sceneScale, c.longitudinalAxis, facing);
        const componentIsTimeMachine = isTimeMachine && c.kind === 'car' && !timeMachineConfig;
        // A fixed wing (brick-compiled) is flown by scripts/vehicles.js; a rotorcraft and a grid-only aircraft keep the hover controller.
        const motion: VehicleMotion = c.motion ?? (ldrawGeo ? vehicleMotionOf(c.kind, c.label) : HOVER_WORDS.test(c.label) ? 'hover' : c.kind === 'plane' ? 'rotor' : c.kind);
        // Every car is scripted (bedrock-vehicle.ts `carStep`), the time machine and a grid-only car included.
        const scripted = isScriptedVehicle(c.kind, motion);
        if (componentIsTimeMachine)
            timeMachineConfig = { typeId: fullTypeId, width: layout.width, height: layout.height, length: layout.length, topSpeedProperty: VEHICLE_DYNAMIC.topSpeed, hudProperty: VEHICLE_DYNAMIC.hud, topMargin: TIME_MACHINE.TOP_MARGIN, teleportBlocks: TIME_MACHINE.TELEPORT_BLOCKS };
        if (scripted)
            scriptedTypes[fullTypeId] = scriptedTypeOf(c.kind, motion, ldrawGeo?.sizeBlocks ?? { width: layout.width, height: layout.height, length: layout.length }, ldrawGeo?.keelBlocks ?? 0, ldrawGeo?.value);
        else if (c.kind === 'car' || c.kind === 'plane' || c.kind === 'boat') {
            driverVehicles.push({ typeId: fullTypeId, kind: c.kind, label: c.label });
            nativeHopSources[fullTypeId] = hopSourceOf(ldrawGeo?.sizeBlocks ?? { width: layout.width, height: layout.height, length: layout.length }, 'native');
        }
        // Each carried part as the runtime picks and turns it: its drawn box closed and open (the client's own pose).
        const partAnims = carriedParts.map(part => ({ angle: part.angleDeg, ...(part.slide ? { slide: true } : {}) }));
        let partRuntime: VehiclePartRuntime[] = [];
        if (ldrawGeo && carriedParts.length && (scripted || motion === 'rotor')) {
            const boxes = vehiclePartBoxes(ldrawGeo.value, partAnims, unitsPerLdu);
            partRuntime = carriedParts.map((part, k) => ({ kind: part.kind, noun: part.noun, angle: part.angleDeg, closes: closesWhenMoving(part.kind), closed: boxes[k]?.closed ?? [], open: boxes[k]?.open ?? [] }));
            const bodyPivot = bodyPivotOf(ldrawGeo.value);
            if (scripted) {
                scriptedTypes[fullTypeId] = { ...scriptedTypes[fullTypeId]!, parts: partRuntime, ...(bodyPivot ? { bodyPivot } : {}) };
                vehiclePartsShipped = true;
            } else {
                // A native rotorcraft: vehicle-driver.js picks and turns them (its own body lean is not followed: a parked rotorcraft is level).
                const entry = driverVehicles.find(d => d.typeId === fullTypeId);
                if (entry) { entry.parts = partRuntime; nativePartsShipped = true; }
            }
        }
        // Its slides (vehicle-parts.ts `VehicleSlideRuntime`): ridden while it is parked, the path turned to where it stands
        // when a tap boards it. Their ride indices in rides.js are given below, after the building's rides and orbits.
        if (scripted && ldrawGeo && c.vehicleSlides?.length) {
            const geo = ldrawGeo;
            const slides: VehicleSlideRuntime[] = c.vehicleSlides.map(sl => {
                const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(n => sourceToEntityBlocks(geo.transform, [(n & 1 ? sl.boxLdu.max : sl.boxLdu.min)[0], (n & 2 ? sl.boxLdu.max : sl.boxLdu.min)[1], (n & 4 ? sl.boxLdu.max : sl.boxLdu.min)[2]]));
                const box = [0, 1, 2].map(a => Math.min(...corners.map(q => q[a]!))).concat([0, 1, 2].map(a => Math.max(...corners.map(q => q[a]!))));
                return { ride: -1, path: sl.pathLdu.map(q => sourceToEntityBlocks(geo.transform, q)), box };
            });
            const bodyPivot = scriptedTypes[fullTypeId]!.bodyPivot ?? bodyPivotOf(ldrawGeo.value);
            scriptedTypes[fullTypeId] = { ...scriptedTypes[fullTypeId]!, slides, ...(bodyPivot ? { bodyPivot } : {}) };
            for (const [k, sl] of c.vehicleSlides.entries()) vehicleSlides.push({ typeId: fullTypeId, label: c.label, part: sl.part, runtime: slides[k]! });
            vehiclePartsShipped = true;
        }
        // Where its parts and slides are (centre x, z, then bottom and top y), so a board column stands under one the
        // clipped hull hit box leaves out, lifted to a part too high for a column on the base (8097's hatch).
        {
            const t = scriptedTypes[fullTypeId];
            // A slide keeps its column on the base (x, z only): it is tapped looking up from the ground (`SLIDE_REACH_BLOCKS`).
            const r = (q: number): number => Math.round(q * 1000) / 1000;
            const tapAt: Array<[number, number] | [number, number, number, number]> = t ? [
                ...(t.parts ?? []).map(p => p.closed).filter(b => b.length >= 6).map(b => [r((b[0]! + b[3]!) / 2), r((b[2]! + b[5]!) / 2), r(b[1]!), r(b[4]!)] as [number, number, number, number]),
                ...(t.slides ?? []).map(sl => sl.box).filter(b => b.length >= 6).map(b => [r((b[0]! + b[3]!) / 2), r((b[2]! + b[5]!) / 2)] as [number, number]),
            ] : [];
            if (t && tapAt.length) scriptedTypes[fullTypeId] = { ...t, tapAt };
        }
        // A scripted vehicle whose driver's eye left the cabin keeps its rider at the helm (`helmSeatPlan`).
        if (ldrawGeo && scripted && ldrawGeo.seatPlan !== helmSeatPlan(ldrawGeo.seatPlan)) {
            ldrawGeo = { ...ldrawGeo, seatPlan: helmSeatPlan(ldrawGeo.seatPlan) };
            warnings.push(`${c.label}: the driver's eye left the cabin to see ahead; the rider stays at the helm and the eye is the cockpit view's (hotbar 9) alone.`);
        }
        if (ldrawGeo) {
            warnings.push(...ldrawGeo.warnings);
            diagnostics[cid] = ldrawGeo.diagnostics;
            // What a rider below 100 % sits on, read from the geometry the pack ships (VEH-18).
            const mainRoof = ldrawGeo.seatPlan ? roofMap(geometryEntityBoxes(ldrawGeo.value)) : undefined;
            const mainBehavior = behaviorEntity(cid, c.kind, c.grid, c.sceneScale, c.longitudinalAxis, facing, c.seatAnchor, c.seatCount ?? options.seatCount ?? 1, ldrawGeo.seatPosition, ldrawGeo.collisionBox, ldrawGeo.sizeBlocks, motion, ldrawGeo.passengerSeats, ldrawGeo.seatPlan, geometryHitBox(ldrawGeo.value), mainRoof);
            // One float actor property per carried part, beside the vehicle's own (`vehiclePartProperties`).
            if (partRuntime.length) {
                const description = (mainBehavior as { 'minecraft:entity': { description: { properties?: Record<string, unknown> } } })['minecraft:entity'].description;
                description.properties = { ...(description.properties ?? {}), ...vehiclePartProperties(partRuntime.length) };
                const lost = partRuntime.flatMap((part, k) => (part.closed.length ? [] : [`${part.noun.toLowerCase()} ${carriedParts[k]!.part}`]));
                if (lost.length) warnings.push(`${c.label}: ${lost.length} of its moving parts drew nothing in the vehicle's geometry (${lost.join(', ')}); a tap never picks ${lost.length === 1 ? 'it' : 'them'}.`);
            }
            emitCompiledEntity(cid, ldrawGeo, mainBehavior, emitDriveAnimation(cid, motion, ldrawGeo, scripted, partRuntime.length ? vehiclePartAnimation(partAnims, unitsPerLdu) : undefined), true);
            vehicleSeats.push(vehicleSeatReport(c.label, cid, c.kind, c.bricks!, i => c.bricks![i]!, ldrawGeo, mainBehavior, `${scripted ? 'scripted' : 'native'} ${motion}`));
            cameraVehicles.push({ ...emitCameraPresets(cid, c.kind, ldrawGeo.sizeBlocks), ...(scripted ? { scripted: true } : {}), ...cameraSeatFields(ldrawGeo.seatPlan, mainRoof) });

            // Secondary objects the compiler found beside the vehicle (see
            // EntityExtra): figures wander as minifig NPCs, a wheeled second
            // vehicle is rideable, a wheel-less one is a static prop. They are
            // placed relative to the vehicle's actor in its own levelled frame,
            // so they stand where the source put them, and turn with the wand.
            const extras = options.mainVehicleOnly ? [] : ldrawGeo.extras.filter(e => e.role !== 'prop');
            const primaryPos = componentSpawnPoint(c, grid);
            let figureIndex = 0, subIndex = 0;
            for (const extra of extras) {
                const ekind: EntityKind = extra.role === 'figure' ? 'figure' : extra.wheels >= 2 ? 'car' : 'prop';
                const ecid = `${cid}_${ekind === 'figure' ? `fig${++figureIndex}` : `sub${++subIndex}`}`;
                const elabel = ekind === 'figure' ? `${c.label} figure ${figureIndex}` : ekind === 'car' ? `${c.label} vehicle ${subIndex}` : `${c.label} prop ${subIndex}`;
                options.onProgress?.(`compiling ${elabel}`);
                let egeo: CompiledLdrawGeometry;
                try {
                    egeo = await compileLdrawEntityGeometry(ecid, ekind, extra.bricks, {
                        scale: ekind === 'figure' ? figureUnitsPerLdu : unitsPerLdu,
                        ...(extra.facingLdu ? { facing: snapFacing(extra.facingLdu) } : {}),
                        partGeometry: options.partGeometry, quality: options.entityQuality, pbr,
                        ...(ekind === 'car' ? { vehicleRig: true } : {}),
                    });
                } catch (e) {
                    warnings.push(`${elabel}: could not be compiled (${e instanceof Error ? e.message : String(e)}); left out.`);
                    continue;
                }
                recordCompiled(ecid, egeo);
                // A second vehicle is a scripted car: its rider stays at the helm an eye left (`helmSeatPlan`).
                if (ekind === 'car' && egeo.seatPlan !== helmSeatPlan(egeo.seatPlan)) egeo = { ...egeo, seatPlan: helmSeatPlan(egeo.seatPlan) };
                if (ekind === 'figure') figureBodies[`${PACK_NAMESPACE}:${ecid}`] = figureCollisionBox(egeo.sizeBlocks, options.figureCollisionHeight).height;
                const extraRoof = ekind === 'car' && egeo.seatPlan ? roofMap(geometryEntityBoxes(egeo.value)) : undefined;
                const behavior = ekind === 'figure' ? figureBehavior(ecid, egeo.sizeBlocks, options.figureCollisionHeight)
                    : ekind === 'prop' ? propBehavior(ecid, egeo.collisionBox)
                    : behaviorEntity(ecid, 'car', c.grid, c.sceneScale, c.longitudinalAxis, egeo.facing, undefined, 1, egeo.seatPosition, egeo.collisionBox, egeo.sizeBlocks, 'car', egeo.passengerSeats, egeo.seatPlan, geometryHitBox(egeo.value), extraRoof);
                emitCompiledEntity(ecid, egeo, behavior, ekind === 'figure' && egeo.figure ? figureClientAnimations(egeo.figure.system) : ekind === 'car' ? emitDriveAnimation(ecid, 'car', egeo, true) : undefined, ekind !== 'figure');
                // A second vehicle's seats, its placements named by the parent's own (the extra's are levelled copies).
                if (ekind === 'car') vehicleSeats.push(vehicleSeatReport(elabel, ecid, 'car', extra.sourceIndices.map(i => c.bricks![i]!), i => c.bricks![extra.sourceIndices[i]!], egeo, behavior, 'scripted car', p => unlevelPoint(ldrawGeo!.levelPose, p)));
                addEntityName(`${PACK_NAMESPACE}:${ecid}`, elabel, true);
                if (ekind === 'car') {
                    scriptedTypes[`${PACK_NAMESPACE}:${ecid}`] = scriptedTypeOf('car', 'car', egeo.sizeBlocks, 0, egeo.value);
                    cameraVehicles.push({ ...emitCameraPresets(ecid, 'car', egeo.sizeBlocks), scripted: true, ...cameraSeatFields(egeo.seatPlan, extraRoof) });
                }
                // A rigged figure faces exactly where its torso pointed (not the nearest axis).
                const place = extraPlacement(ldrawGeo, extra, egeo.facing, layout.actorYaw, egeo.figure?.facingLdu, lduPerBlock);
                const at = { x: primaryPos.x + place.dx, y: primaryPos.y + place.dy, z: primaryPos.z + place.dz };
                // A figure's footprint is its body (`figureCollisionBox`); a second vehicle's or prop's its whole
                // reach, whichever way it is turned.
                const reach = ekind === 'figure' ? figureCollisionBox(egeo.sizeBlocks, options.figureCollisionHeight).width / 2 : Math.max(egeo.sizeBlocks.width, egeo.sizeBlocks.length) / 2;
                // A vehicle-only pack's figure clear of the vehicle's footprint stands on the ground the vehicle
                // stands on: the display stand it was lifted on is not exported, and nothing would catch it (no
                // colliders). One over the hull keeps its height (it may stand on deck).
                if (vehicleOnly && ekind === 'figure' && place.dy > 0 && !overFootprint(at, reach, primaryPos, ldrawGeo.sizeBlocks, layout.actorYaw)) {
                    groundedLineUp.push({ label: elabel, drop: place.dy });
                    at.y = primaryPos.y;
                }
                actors.push({ typeId: `${PACK_NAMESPACE}:${ecid}`, label: elabel, ...at, yaw: place.yaw });
                if (vehicleOnly) besideVehicle.push({ actor: actors.length - 1, halfX: reach, halfZ: reach });
                extraComponents.push({ id: ecid, label: elabel, kind: ekind, provenance: `${extra.role} beside ${c.label} (${extra.reason})` });
            }
            const left = ldrawGeo.extras.length - extras.length;
            if (options.mainVehicleOnly && ldrawGeo.extras.some(e => e.role !== 'prop')) warnings.push(`${c.label}: ${ldrawGeo.extras.filter(e => e.role !== 'prop').length} separate object${ldrawGeo.extras.filter(e => e.role !== 'prop').length === 1 ? '' : 's'} beside the vehicle left out (main vehicle only).`);
            else if (left) warnings.push(`${c.label}: ${left} prop${left === 1 ? '' : 's'} beside the vehicle (a stand, a plaque) not exported.`);
        } else {
            files.push({ name: `${bp}entities/${cid}.json`, data: json(behaviorEntity(cid, c.kind, c.grid, c.sceneScale, c.longitudinalAxis, facing, c.seatAnchor, c.seatCount ?? options.seatCount ?? 1, undefined, undefined, undefined, motion)) });
            cameraVehicles.push({ ...emitCameraPresets(cid, c.kind, { width: layout.width, height: layout.height, length: layout.length }), ...(scripted ? { scripted: true } : {}) });
            const geo = geometry(cid, c.kind, c.grid, c.sceneScale, c.longitudinalAxis, facing);
            fallbackCuboids += geo.cubeCount;
            files.push({ name: `${rp}entity/${cid}.entity.json`, data: json(clientEntity(cid, gridMeshBindings(cid, geo.meshIds))) }, { name: `${rp}models/entity/${cid}.geo.json`, data: geoJson(geo.value) }, { name: `${rp}render_controllers/${cid}.render_controllers.json`, data: json(meshControllers(cid, gridMeshBindings(cid, geo.meshIds))) }, { name: `${rp}textures/entity/${cid}.png`, data: generateEntityLegoAtlasPng(geo.palette, blockRgb, blockAlpha) });
        }
        addEntityName(fullTypeId, c.label, true);
        actors.push({ typeId: fullTypeId, label: c.label, ...componentSpawnPoint(c, grid), yaw: layout.actorYaw });
    }
    if (groundedLineUp.length) {
        const r2 = (v: number): number => Math.round(v * 100) / 100;
        warnings.push(`${label}: ${groundedLineUp.length} figure${groundedLineUp.length === 1 ? '' : 's'} of the line-up beside the vehicle stood on no part of it (set down on the ground: ${groundedLineUp.map(f => `${f.label.replace(`${label} `, '')} ${r2(f.drop)}`).join(', ')}).`);
    }
    /** How far the grid was widened to hold the line-up beside a vehicle-only pack's vehicle; undefined when it was not. */
    let lineUpMargin: GridMargin | undefined;
    if (vehicleOnly && besideVehicle.length) {
        const m = marginToHold(besideVehicle.map(b => ({ x: actors[b.actor]!.x, z: actors[b.actor]!.z, halfX: b.halfX, halfZ: b.halfZ })), grid);
        // Everything after this loop is measured on the grid's frame too (scene figures, seats, rides, screens,
        // a coaster, doors); a pack carrying any of it is not vehicle-only in fact, and is left as it was.
        const onFrame = (options.figures?.length ?? 0) + (options.seats?.length ?? 0) + (options.screens?.length ?? 0) + (options.coasterRoutes?.length ?? 0)
            + (options.rides?.items.length ?? 0) + (options.funfair?.items.length ?? 0) + (options.mounts?.items.length ?? 0) + (options.leafActors?.length ?? 0)
            + (options.runtimeDoorCandidates?.length ?? 0) + (options.interactives?.items.length ?? 0) + (options.pinball ? 1 : 0);
        if (isGridMargin(m) && onFrame) {
            warnings.push(`${label}: what stands beside the vehicle reaches past the grid (${m.x0}/${m.x1} blocks at its low/high x, ${m.z0}/${m.z1} at its low/high z), and the grid was not widened because the pack places scene content on it too.`);
        } else if (isGridMargin(m)) {
            // The grid and every actor move together, as `padGridXZ` moves the voxelizer's origin in the scene
            // pipeline: the vehicle and its line-up keep their places relative to each other, a margin further in
            // from the grid's low corner. A component placed at the grid's centre is pinned to its old centre first.
            const before = grid;
            components.forEach((c, i) => {
                const p = componentSpawnPoint(c, before);
                components[i] = { ...c, x: p.x + m.x0, z: p.z + m.z0 };
            });
            for (const a of actors) { a.x += m.x0; a.z += m.z0; }
            grid = padGridXZ(grid, m);
            lineUpMargin = m;
            warnings.push(`${label}: the grid is widened ${m.x0}/${m.x1} blocks at its low/high x and ${m.z0}/${m.z1} at its low/high z to hold the line-up beside the vehicle, so every figure spawns inside the placed footprint.`);
        }
    }
    // Flyer mounts (set-canon.ts, bedrock-flyer.ts): the mount's geometry as a
    // rideable `flyer` vehicle the player summons by tapping its figure, and -
    // with a companion - that figure riding it round an orbit: an invisible
    // figures-only seat carried along the loop by scripts/rides.js (kind
    // `orbit`) with the mount's own entity alongside, as a lift carries its car.
    /** The orbit seat actor each mount's figure rides (`rideOf`), by mount index. */
    const mountSeatActor = new Map<number, number>();
    /** Orbit rides, appended after the slides and lifts in `scripts/rides.js` (their `ride` index counts from there). */
    const orbitRides: Array<{ carType: string; seatType: string; riderType?: string }> = [];
    const flyerMounts: FlyerRuntimeConfig['mounts'] = [];
    const mountReport: MountReport | undefined = options.mounts || options.mountsMissing?.length ? { found: [], missing: (options.mountsMissing ?? []).map(m => ({ ...m })) } : undefined;
    /** The figure entity type of the companion of mount `mi` (the figure with that `mountIndex`), for the runtimes that re-seat and listen to it. */
    const mountFigureType = (mi: number): string | undefined => {
        const k = (options.figures ?? []).findIndex(f => f.mountIndex === mi);
        return k >= 0 ? `${PACK_NAMESPACE}:${entityId(`${id}_fig${k + 1}`, 'f')}` : undefined;
    };
    for (const [mi, m] of (options.mounts?.items ?? []).entries()) {
        const style = m.canon.style, mountLabel = m.canon.label ?? style;
        const rawFlyer = `${id}_${style}`, flyerId = entityId(rawFlyer, 'v'), flyerType = `${PACK_NAMESPACE}:${flyerId}`;
        // The mount's nose is where its figure faced (a cloud has no nose of its own).
        const nose = snapFacing(m.figure?.facingLdu ?? [0, -1]);
        options.onProgress?.(`compiling ${label} ${mountLabel}`);
        let geo: CompiledLdrawGeometry;
        try {
            // Every placement kept, origin at the floor centre (no cockpit search, no stand rule: `wholeModel`); a `body` bone for the drive animation's bob.
            geo = await compileLdrawEntityGeometry(flyerId, 'plane', m.bricks, { scale: unitsPerLdu, frame: ldrawToRenderRotation(nose), wholeModel: true, vehicleRig: true, partGeometry: options.partGeometry, quality: options.entityQuality, pbr });
        } catch (e) {
            const reason = `could not be compiled (${e instanceof Error ? e.message : String(e)})`;
            warnings.push(`${label}: the ${mountLabel} ${reason}; left out.`);
            mountReport?.missing.push({ style, label: mountLabel, reason });
            continue;
        }
        recordCompiled(flyerId, geo);
        // The rider sits ON the mount: the seat at its top surface (a riding
        // player's eye is `SEATED_EYE_HEIGHT_BLOCKS` over it), player-sized at
        // 100 % and scaled with the mount's size steps like any vehicle seat.
        // On the drawn surface over the seat column, not the mount's tallest point (`flyerSeatTop`: 11390's curl).
        const seatTop: [number, number, number] = [0, Math.round(flyerSeatTop(geometryEntityBoxes(geo.value), geo.sizeBlocks.height) * 100) / 100, 0];
        const flyerBehavior = behaviorEntity(flyerId, 'plane', new BlockGrid(1, 1, 1), undefined, undefined, 'auto', undefined, 1, seatTop, geo.collisionBox, geo.sizeBlocks, 'flyer', [], undefined, geometryHitBox(geo.value));
        emitCompiledEntity(flyerId, geo, flyerBehavior, emitDriveAnimation(flyerId, 'flyer', geo, false), true);
        addEntityName(flyerType, `${label} ${mountLabel}`, true);
        const hud = bedrockInGameText(m.canon.hud ?? mountLabel.toUpperCase());
        driverVehicles.push({ typeId: flyerType, kind: 'plane', label: `${label} ${mountLabel}`, motion: 'flyer', hud });
        nativeHopSources[flyerType] = hopSourceOf(geo.sizeBlocks, 'native');
        cameraVehicles.push({ ...emitCameraPresets(flyerId, 'plane', geo.sizeBlocks), riderVisibleSizes: null });
        extraComponents.push({ id: flyerId, label: `${label} ${mountLabel}`, kind: 'plane', provenance: `flyer mount (${m.bricks.length} placements, ${Math.round(m.colourShare * 100)} percent ${style} colours): tap its figure to summon one` });
        const found: MountReport['found'][number] = { style, label: mountLabel, parts: m.bricks.length, colourShare: Math.round(m.colourShare * 1000) / 1000, flyer: flyerType };
        const summonTypes: string[] = [];
        const riderType = mountFigureType(mi);
        if (m.figure && m.canon.companion === 'orbit' && m.path.length >= 3) {
            const carId = entityId(`${rawFlyer}_ride_car`, 'l'), carType = `${PACK_NAMESPACE}:${carId}`;
            const seatId = entityId(`${rawFlyer}_ride`, 'r'), seatType = `${PACK_NAMESPACE}:${seatId}`;
            try {
                options.onProgress?.(`compiling ${label} ${mountLabel} companion`);
                // The companion's cloud: the same bricks on the same nose, origin over the model so open sky lights it (a lift car's recipe).
                const cgeo = await compileStaticProp(carId, m.bricks, { frame: ldrawToRenderRotation(nose), originAboveModel: true });
                recordCompiled(carId, cgeo, false);
                emitCompiledEntity(carId, cgeo, mountCarBehavior(carId, cgeo.collisionBox));
                addEntityName(carType, `${label} ${mountLabel} (companion)`, false);
                files.push({ name: `${bp}entities/${seatId}.json`, data: json(companionSeatBehavior(seatId)) }, { name: `${rp}entity/${seatId}.entity.json`, data: json(seatClient(seatId)) });
                addEntityName(seatType, `${label} ${mountLabel} orbit`, false);
                const rideIndex = (options.rides?.items.length ?? 0) + orbitRides.length;
                // The loop starts at the point nearest the mount's source position: the
                // seat begins there and the cloud is shifted with it by the same offset,
                // so the runtime's car offset is the cloud's origin under its top.
                const start = m.path[0]!;
                const carAt = sceneGridPoint(options.mounts!.frame, cgeo.originLdu);
                const shift = [start[0] - m.top[0], start[1] - m.top[1], start[2] - m.top[2]] as const;
                const carLabel = `${label} ${mountLabel} (companion)`;
                const carYaw = yawForFacing(m.figure.facingLdu);
                const car = { x: carAt[0] + shift[0], y: carAt[1] + cgeo.originLiftBlocks + shift[1], z: carAt[2] + shift[2] };
                // The lap was planned at the mount box's TOP; the seat drops to the drawn surface over its own column
                // (`companionSeatDrop`), so the figure sits ON the cloud, not over its tallest curl (FIG-12). The seat's
                // column is read in the car's entity frame: the inverse of Bedrock's yaw turn (+X toward +Z).
                const th = carYaw * Math.PI / 180, wx = start[0] - car.x, wz = start[2] - car.z;
                const seatInCar: [number, number, number] = [wx * Math.cos(th) + wz * Math.sin(th), start[1] - car.y, -wx * Math.sin(th) + wz * Math.cos(th)];
                const drop = companionSeatDrop(geometryEntityBoxes(cgeo.value), seatInCar);
                const seatPath = m.path.map(p => [p[0], p[1] - drop, p[2]] as [number, number, number]);
                const seatStart = seatPath[0]!;
                actors.push({ typeId: carType, label: carLabel, x: car.x, y: car.y, z: car.z, yaw: carYaw, ride: rideIndex });
                actors.push({ typeId: seatType, label: `${label} ${mountLabel} orbit`, x: seatStart[0], y: seatStart[1], z: seatStart[2], yaw: carYaw, ride: rideIndex, ridePath: seatPath });
                if (drop > 0) warnings.push(`${label}: the ${mountLabel} companion's seat sits on the drawn cloud over its column, ${Math.round(drop * 100) / 100} blocks under the mount's top.`);
                mountSeatActor.set(mi, actors.length - 1);
                orbitRides.push({ carType, seatType, ...(riderType ? { riderType } : {}) });
                extraComponents.push({ id: seatId, label: `${label} ${mountLabel} orbit`, kind: 'seat', provenance: `orbit: the figure flies its ${mountLabel} round the model on its own (${m.path.length} points, ${RIDE.ORBIT_SPEED} blocks/s at 100 percent)` });
                summonTypes.push(carType, seatType);
                found.companion = seatType; found.orbitPoints = m.path.length;
            } catch (e) {
                warnings.push(`${label}: the ${mountLabel} companion could not be compiled (${e instanceof Error ? e.message : String(e)}); its figure walks instead.`);
            }
        }
        if (riderType) summonTypes.push(riderType);
        // Nothing to tap (no figure on it): the mount is still a spawn egg in the creative inventory.
        if (summonTypes.length) flyerMounts.push({ cloudType: flyerType, summonTypes, ...(found.companion ? { seatType: found.companion } : {}), label: bedrockInGameText(mountLabel) });
        mountReport?.found.push(found);
    }
    if (mountReport) {
        for (const f of mountReport.found) warnings.push(`${label}: ${f.label} - a ${f.style} mount of ${f.parts} placements; tap ${f.companion ? 'its figure or its cloud' : 'nothing yet (no figure stands on it)'} to summon one${f.companion ? `; the figure flies its own round the model (${f.orbitPoints} points)` : ''}.`);
        for (const m of mountReport.missing) warnings.push(`${label}: the canon names a ${m.style} mount (${m.label}) and none was found: ${m.reason}. Exported without it.`);
    }
    // Figures found in the scenery: one minifig NPC type each, standing where the source put them.
    const figureKindCounts: Record<string, number> = {};
    /** Actor index of each scene figure, so a seated one can be told which seat actor to ride. */
    const figureActorIndex = new Map<number, number>();
    // Where each standing figure spawns, decided over the colliders this pack
    // ships (bedrock-figure-life.ts `resolveFigureSpawn`): a figure on nothing
    // (the box-art line-up beside the model) is set down on the surface below,
    // one standing inside a collider column on the roomiest free column
    // nearby, instead of falling at placement or being lifted onto a roof.
    // A cell is read whole, by its form's vertical extent, as the placement's
    // spawn lift reads it; `figureCellAt` also answers, per figure, what lies
    // under that figure's own footprint (`cellSpanLookup`, FIG-01).
    const figureCellAt = placementColliders ? (() => {
        const cells = new Map(colliderSourceCells(placementColliders).map(c => [`${c.x},${c.y},${c.z}`, c]));
        return (x: number, y: number, z: number) => cells.get(`${x},${y},${z}`);
    })() : undefined;
    const figureSpanAt: SpanLookup | undefined = figureCellAt ? cellSpanLookup(figureCellAt) : undefined;
    const spawnFixes: Array<{ label: string; spawn: FigureSpawn }> = [];
    /** The box-art line-up's figures (FIG-13): their actor index, body height and half width, spawned on the model below. */
    const lineUpActors: Array<{ actor: number; label: string; body: number; half: number }> = [];
    /** What became of the line-up (`craftmatic-diagnostics.json` `lineUp`), when the set had one. */
    let lineUpReport: { figures: number; onModel: number; ground: number; candidates: number; groundTypes: string[] } | undefined;
    for (const [k, fig] of (options.figures ?? []).entries()) {
        const rawFig = `${id}_fig${k + 1}`;
        const fcid = entityId(rawFig, 'f');
        const flabel = `${label} figure ${k + 1}`;
        options.onProgress?.(`compiling ${flabel}`);
        let fgeo: CompiledLdrawGeometry;
        try {
            fgeo = await compileLdrawEntityGeometry(fcid, 'figure', fig.bricks, { scale: figureUnitsPerLdu, facing: snapFacing(fig.facingLdu), partGeometry: options.partGeometry, quality: options.entityQuality, pbr, ...(fig.creature ? { creature: fig.creature } : {}) });
        } catch (e) {
            warnings.push(`${flabel}: could not be compiled (${e instanceof Error ? e.message : String(e)}); left out.`);
            continue;
        }
        recordCompiled(fcid, fgeo);
        if (fgeo.creature) {
            // A creature (FIG-09): its own walk (creature-rig.ts), its own family, its own step height for the walker.
            const anim = creatureClientAnimations(`${PACK_NAMESPACE}:${fcid}`, fgeo.creature.gait);
            files.push({ name: `${rp}animations/${fcid}.animation.json`, data: json(anim.file) });
            emitCompiledEntity(fcid, fgeo, figureBehavior(fcid, fgeo.sizeBlocks, options.figureCollisionHeight, [CREATURE_FAMILY]), anim.client);
            creatureTuning[`${PACK_NAMESPACE}:${fcid}`] = creatureFigureTuning(fgeo.creature.hipHeightLdu * figureUnitsPerLdu / 16, FIGURE_TUNING);
        } else emitCompiledEntity(fcid, fgeo, figureBehavior(fcid, fgeo.sizeBlocks, options.figureCollisionHeight), fgeo.figure ? figureClientAnimations(fgeo.figure.system) : undefined);
        figureBodies[`${PACK_NAMESPACE}:${fcid}`] = figureCollisionBox(fgeo.sizeBlocks, options.figureCollisionHeight).height;
        addEntityName(`${PACK_NAMESPACE}:${fcid}`, fgeo.creature ? `${label} ${fgeo.creature.name}` : flabel, true);
        // A rigged figure faces exactly where its torso pointed; an unrigged one the nearest axis it was compiled to.
        const yaw = fgeo.figure ? yawForFacing(fgeo.figure.facingLdu) : fgeo.creature ? yawForFacing(fgeo.creature.facingLdu) : (() => {
            const nose = snapFacing(fig.facingLdu);
            return yawForFacing(nose === '+x' ? [1, 0] : nose === '-x' ? [-1, 0] : nose === '+z' ? [0, 1] : [0, -1]);
        })();
        let at = { x: fig.x, y: fig.y, z: fig.z };
        // A mount's companion spawns riding its orbit seat (mode `seated`, never a walker); with no seat built it walks like the rest.
        const mountSeat = fig.mountIndex !== undefined ? mountSeatActor.get(fig.mountIndex) : undefined;
        if (mountSeat !== undefined) {
            const seat = actors[mountSeat]!;
            actors.push({ typeId: `${PACK_NAMESPACE}:${fcid}`, label: flabel, x: seat.x, y: seat.y, z: seat.z, yaw, rideOf: mountSeat });
            figureActorIndex.set(k, actors.length - 1);
            extraComponents.push({ id: fcid, label: flabel, kind: 'figure', provenance: `minifig riding the set's ${options.mounts!.items[fig.mountIndex!]!.canon.label ?? 'mount'} (companion)` });
            figureKindCounts['figure'] = (figureKindCounts['figure'] ?? 0) + 1;
            continue;
        }
        if (fig.lineUp && figureSpanAt && placementColliders && fig.seatIndex === undefined) {
            // FIG-13: planned with the rest of the line-up once every other figure stands (below).
            lineUpActors.push({ actor: actors.length, label: flabel, body: figureBodies[`${PACK_NAMESPACE}:${fcid}`]!, half: figureCollisionBox(fgeo.sizeBlocks, options.figureCollisionHeight).width / 2 });
        } else if (figureSpanAt && figureCellAt && placementColliders && fig.seatIndex === undefined) {
            const { width, length } = placementColliders;
            const half = figureCollisionBox(fgeo.sizeBlocks, options.figureCollisionHeight).width / 2;
            const carried = cellSpanLookup(figureCellAt, { x0: at.x - half, x1: at.x + half, z0: at.z - half, z1: at.z + half });
            const spawn = resolveFigureSpawn(figureSpanAt, at, figureBodies[`${PACK_NAMESPACE}:${fcid}`]!,
                (x, z) => x >= 0 && z >= 0 && x < width && z < length,
                { maxUp: FIGURE_TUNING.maxUp, maxDown: FIGURE_TUNING.maxDown, minRoom: FIGURE_TUNING.minRoamCells, carried });
            if (spawn.kind !== 'kept') spawnFixes.push({ label: flabel, spawn });
            at = { x: spawn.x, y: spawn.y, z: spawn.z };
        }
        actors.push({ typeId: `${PACK_NAMESPACE}:${fcid}`, label: flabel, x: at.x, y: at.y, z: at.z, yaw });
        figureActorIndex.set(k, actors.length - 1);
        extraComponents.push({ id: fcid, label: flabel, kind: 'figure', provenance: fgeo.creature ? `brick-built creature (${fgeo.creature.name}): ${fgeo.creature.legs.length} limbs on a wave gait, ${Math.round(fgeo.creature.gait.duty * 100)} percent duty, ${fgeo.creature.gait.cycleBlocks} blocks per cycle` : fig.seatIndex !== undefined ? 'minifig sitting in the build' : 'minifig standing in the build' });
        figureKindCounts['figure'] = (figureKindCounts['figure'] ?? 0) + 1;
    }
    // FIG-13: the box-art line-up stands on the model's reachable floors, spread out, never inside a collider; where
    // no floor has room it is set on the ground just beside the model (`lineUpGroundSpot`), and the warning counts it.
    if (lineUpActors.length && figureSpanAt && figureCellAt && placementColliders) {
        const { width, length } = placementColliders;
        const inGrid = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < width && z < length;
        const lineUpSet = new Set(lineUpActors.map(l => l.actor));
        const existing = [...figureActorIndex.values()].filter(a => !lineUpSet.has(a) && actors[a]!.rideOf === undefined).map(a => actors[a]!);
        const floors = fineReach?.size ? fineReachFloors(fineReach, length) : colliderStandingTops(figureSpanAt, placementColliders);
        const body = Math.max(...lineUpActors.map(l => l.body)), half = Math.max(...lineUpActors.map(l => l.half));
        const plan = planLineUpSpawns(figureSpanAt, floors, lineUpActors.length, body, existing, {
            maxUp: FIGURE_TUNING.maxUp, maxDown: FIGURE_TUNING.maxDown, allowed: inGrid,
            onModel: (x, y, z) => y >= 0 && figureCellAt(x, y, z) !== undefined,
            carriedAt: (x, z) => cellSpanLookup(figureCellAt, { x0: x + 0.5 - half, x1: x + 0.5 + half, z0: z + 0.5 - half, z1: z + 0.5 + half }),
        });
        const grounded: string[] = [], groundTypes: string[] = [];
        lineUpActors.forEach((l, i) => {
            const spot = plan.spots[i];
            const a = actors[l.actor]!;
            if (spot) Object.assign(a, { x: spot.x, y: spot.y, z: spot.z });
            else { Object.assign(a, lineUpGroundSpot(a, width, length, grounded.length)); grounded.push(l.label.replace(`${label} `, '')); groundTypes.push(a.typeId); }
        });
        lineUpReport = { figures: lineUpActors.length, onModel: lineUpActors.length - grounded.length, ground: grounded.length, candidates: plan.candidates, groundTypes };
        warnings.push(`${label}: ${lineUpActors.length} figure${lineUpActors.length === 1 ? '' : 's'} of the box-art line-up beside the model spawn on its reachable floors (${lineUpActors.length - grounded.length} on the model, spread over ${plan.candidates} roomy floor spots${grounded.length ? `; ${grounded.length} found no floor with room and stand on the ground beside it: ${grounded.join(', ')}` : ''}).`);
    }
    // Two standing figures recorded on one spot spawn inside each other (76435's 1 and 8): move the later one aside.
    if (figureSpanAt && placementColliders) {
        const standing = [...figureActorIndex.entries()].filter(([k]) => options.figures?.[k]?.seatIndex === undefined).map(([, a]) => a);
        const { width, length } = placementColliders;
        const sep = separateFigureSpawns(figureSpanAt, standing.map(a => ({ x: actors[a]!.x, y: actors[a]!.y, z: actors[a]!.z, body: figureBodies[actors[a]!.typeId] ?? 1.8 })),
            (x, z) => x >= 0 && z >= 0 && x < width && z < length, { maxUp: FIGURE_TUNING.maxUp, maxDown: FIGURE_TUNING.maxDown });
        for (const i of sep.moved) Object.assign(actors[standing[i]!]!, sep.at[i]!);
        if (sep.moved.length || sep.stuck.length) {
            warnings.push(`${label}: ${sep.moved.length} figure${sep.moved.length === 1 ? '' : 's'} recorded inside another moved beside it (${sep.moved.map(i => actors[standing[i]!]!.label.replace(`${label} `, '')).join(', ') || 'none'})${sep.stuck.length ? `; ${sep.stuck.length} had no free spot and stay overlapping (${sep.stuck.map(i => actors[standing[i]!]!.label.replace(`${label} `, '')).join(', ')})` : ''}.`);
        }
    }
    if (spawnFixes.length) {
        const r2 = (v: number): number => Math.round(v * 100) / 100;
        const grounded = spawnFixes.filter(f => f.spawn.kind === 'grounded'), moved = spawnFixes.filter(f => f.spawn.kind === 'moved');
        warnings.push(`${label}: ${grounded.length} figure${grounded.length === 1 ? '' : 's'} stood on no part (set down on the surface below: ${grounded.map(f => `${f.label.replace(`${label} `, '')} ${r2(f.spawn.drop)}`).join(', ') || 'none'}); ${moved.length} stood inside a collider column (moved to the roomiest free spot beside it: ${moved.map(f => `${f.label.replace(`${label} `, '')} ${r2(f.spawn.shift)} across, ${r2(-f.spawn.drop)} up`).join(', ') || 'none'}).`);
    }
    // Seats: one invisible rideable type shared by every chair and bench.
    const seatList = options.seats ?? [];
    // Manual brick-chair placement needs a real type even when the source had
    // no recognisable mould seat.  It is deliberately separate from inferred
    // seats: the wand owns its lifecycle and placement location.
    const coasterId = entityId(`${id}_coaster_cart`, 'c');
    const coasterConfig = options.coasterRoutes?.length
      ? coasterRuntimeConfig(`${PACK_NAMESPACE}:${coasterId}`, options.coasterRoutes) : undefined;
    let coasterCuboids = 0;
    let coasterRide: CoasterRideAssets | undefined;
    if (coasterConfig) {
        // The set's own ride cars, lift platform and counterweight compiled
        // from their bricks, the fabricated grey cart only where a route has
        // no car of its own, the placement actors and the runtime script
        // (bedrock-coaster.ts). Compiled entities go through emitCompiledEntity
        // so their swatches, controllers and diagnostics are the pack's own.
        options.onProgress?.(`compiling ${label} coaster ride`, 76);
        coasterRide = await buildCoasterRideAssets(coasterConfig, options.coasterRoutes!, {
            namespace: PACK_NAMESPACE, label, bp, rp, modelScale, unitsPerLdu, pbr, partGeometry: options.partGeometry,
            quality: LEGO_SHELL_QUALITY[options.entityQuality ?? 'balanced'], onProgress: options.onProgress,
        });
        for (const entity of coasterRide.compiled) {
            diagnostics[entity.id] = entity.geo.diagnostics;
            emitCompiledEntity(entity.id, entity.geo, entity.behavior, entity.animations);
            extraComponents.push({ id: entity.id, label: entity.label, kind: entity.role === 'car' ? 'car' : 'prop',
                provenance: entity.role === 'car' ? `the set's own ride car (${entity.cuboids} cuboids, ${entity.riders} posed rider variant${entity.riders === 1 ? '' : 's'})` : `the set's own lift ${entity.role} (${entity.cuboids} cuboids)` });
        }
        if (coasterRide.cartTypeUsed) {
            const texture = generateLegoMaterialSwatch(resolveLdrawEntityMaterial(71), { pbr: false, textureName: 'craftmatic_coaster' });
            files.push({ name: `${rp}textures/entity/craftmatic_coaster.png`, data: texture.colorPng });
        }
        files.push(...coasterRide.files);
        for (const name of coasterRide.names) addEntityName(name.identifier, name.label, false);
        actors.push(...coasterRide.actors);
        warnings.push(...coasterRide.warnings);
        coasterCuboids = coasterRide.cartCuboids;
    }
    // A generated coaster's rails: lattice chunks of our own geometry, each a static entity at its root (coaster-pack.ts).
    let coasterTrackEntities = 0;
    if (options.coasterTrack) {
        const track = buildCoasterTrackPack(options.coasterTrack.gen, { ...options.coasterTrack, idPrefix: entityId(`${id}_track`, 'c'), label, namespace: PACK_NAMESPACE });
        for (const entity of track.entities) {
            emitCompiledEntity(entity.id, entity.geo, entity.behavior);
            addEntityName(`${PACK_NAMESPACE}:${entity.id}`, entity.label, false);
            coasterCuboids += entity.cuboids;
        }
        coasterTrackEntities = track.entities.length;
        actors.push(...track.actors);
        warnings.push(...track.warnings, `${label}: ${track.mesh.stats.chunks} rail chunks, ${track.mesh.stats.cubes} cuboids (${track.mesh.stats.ties} ties, ${track.mesh.stats.railPieces} rail pieces).`);
    }
    // Pinball: flippers and the ball as their own entities, a console seat in
    // front, and the game runtime (bedrock-pinball.ts).
    let pinballConfig: PinballRuntimeConfig | undefined;
    if (options.pinball) {
        const { plan, frame } = options.pinball;
        try {
            options.onProgress?.(`compiling ${label} pinball`, 77);
            const flipperTypes: string[] = [];
            for (const [i, f] of plan.flippers.entries()) {
                const fid = entityId(`${id}_pinball_flipper_${f.side}`, 'p');
                const typeId = `${PACK_NAMESPACE}:${fid}`;
                const geo = await compileStaticProp(fid, f.bricks, { originAboveModel: true, rig: f.rig });
                recordCompiled(fid, geo, false);
                const anim = flipperAnimation(typeId);
                emitCompiledEntity(fid, geo, pinballPropBehavior(typeId, { width: 0.5, height: 0.3 }, flipperProperties()), { animations: { flip: anim.id }, animate: ['flip'] });
                files.push({ name: `${rp}animations/${fid}.animation.json`, data: json(anim.file) });
                addEntityName(typeId, `${label} ${f.side} flipper`, false);
                const at = sceneGridPoint(frame, geo.originLdu);
                actors.push({ typeId, label: `${label} ${f.side} flipper`, x: at[0], y: at[1] + geo.originLiftBlocks, z: at[2], yaw: 0, pinball: true });
                flipperTypes[i] = typeId;
                extraComponents.push({ id: fid, label: `${label} ${f.side} flipper`, kind: 'shell', provenance: `${f.bricks.length} source placements swung about the playfield normal` });
            }
            // The plunger: its own entity, drawn back along the lane by `pull`.
            let plungerType: string | undefined;
            if (plan.plunger) {
                const pid = entityId(`${id}_pinball_plunger`, 'p');
                plungerType = `${PACK_NAMESPACE}:${pid}`;
                const pgeo = await compileStaticProp(pid, plan.plunger.bricks, { originAboveModel: true, rig: plan.plunger.rig });
                recordCompiled(pid, pgeo, false);
                const panim = plungerAnimation(plungerType, plan.map, plan.plunger.strokeLdu);
                emitCompiledEntity(pid, pgeo, pinballPropBehavior(plungerType, { width: 0.5, height: 0.3 }, plungerProperties()), { animations: { pull: panim.id }, animate: ['pull'] });
                files.push({ name: `${rp}animations/${pid}.animation.json`, data: json(panim.file) });
                addEntityName(plungerType, `${label} plunger`, false);
                const pat = sceneGridPoint(frame, pgeo.originLdu);
                actors.push({ typeId: plungerType, label: `${label} plunger`, x: pat[0], y: pat[1] + pgeo.originLiftBlocks, z: pat[2], yaw: 0, pinball: true });
                extraComponents.push({ id: pid, label: `${label} plunger`, kind: 'shell', provenance: `${plan.plunger.bricks.length} source placements drawn back along the launch lane` });
            }
            // The cabinet's flipper buttons: each its own entity, pressed in while its flipper is up.
            const cabinetButtons: { left?: string; right?: string } = {};
            for (const b of plan.buttons) {
                const cbid = entityId(`${id}_pinball_cabinet_button_${b.side}`, 'p');
                const cbType = `${PACK_NAMESPACE}:${cbid}`;
                const cbgeo = await compileStaticProp(cbid, b.bricks, { originAboveModel: true, rig: b.rig });
                recordCompiled(cbid, cbgeo, false);
                const cbanim = buttonPressAnimation(cbType, plan.map, b.strokeLdu, b.inward);
                emitCompiledEntity(cbid, cbgeo, pinballPropBehavior(cbType, { width: 0.3, height: 0.3 }, pressProperties()), { animations: { press: cbanim.id }, animate: ['press'], overlayColor: pressFlashOverlay() });
                files.push({ name: `${rp}animations/${cbid}.animation.json`, data: json(cbanim.file) });
                addEntityName(cbType, `${label} ${b.side} flipper button`, false);
                const cbat = sceneGridPoint(frame, cbgeo.originLdu);
                actors.push({ typeId: cbType, label: `${label} ${b.side} flipper button`, x: cbat[0], y: cbat[1] + cbgeo.originLiftBlocks, z: cbat[2], yaw: 0, pinball: true });
                extraComponents.push({ id: cbid, label: `${label} ${b.side} flipper button`, kind: 'shell', provenance: `${b.bricks.length} source placements pressed in along the table's width` });
                cabinetButtons[b.side] = cbType;
            }
            // The ball: it stands on the serve point and its animation draws it
            // where the runtime's properties say (bedrock-pinball.ts), so its
            // culling box has to cover the whole table, not the ball.
            const bid = entityId(`${id}_pinball_ball`, 'p');
            const ballType = `${PACK_NAMESPACE}:${bid}`;
            const bgeo = await compileStaticProp(bid, [plan.ballBrick], { originAboveModel: true, rig: plan.ballRig });
            recordCompiled(bid, bgeo, false);
            const tableReach = (plan.table.grid.rows + plan.table.grid.cols) * plan.table.grid.cell * Math.hypot(...plan.map.u);
            const ballBounds = visibleBoundsFor({ min: [-tableReach, -tableReach, -tableReach], max: [tableReach, tableReach, tableReach] });
            for (const g of (bgeo.value as { 'minecraft:geometry': Array<{ description: Record<string, unknown> }> })['minecraft:geometry']) Object.assign(g.description, ballBounds);
            const banim = ballAnimation(ballType, plan.map);
            emitCompiledEntity(bid, bgeo, pinballPropBehavior(ballType, { width: 0.3, height: 0.3 }, ballProperties()), { animations: { move: banim.id }, animate: ['move'], initialize: BALL_INITIALIZE, preAnimation: BALL_PRE_ANIMATION });
            files.push({ name: `${rp}animations/${bid}.animation.json`, data: json(banim.file) });
            addEntityName(ballType, `${label} ball`, false);
            const bat = sceneGridPoint(frame, bgeo.originLdu);
            const ballEntityModel: [number, number, number] = [bat[0], bat[1] + bgeo.originLiftBlocks, bat[2]];
            actors.push({ typeId: ballType, label: `${label} ball`, x: ballEntityModel[0], y: ballEntityModel[1], z: ballEntityModel[2], yaw: 0, pinball: true });
            const cid = entityId(`${id}_pinball_console`, 'p');
            const consoleType = `${PACK_NAMESPACE}:${cid}`;
            const ca = consoleAssets(consoleType);
            files.push(
                { name: `${bp}entities/${cid}.json`, data: json(ca.behavior) },
                { name: `${rp}entity/${cid}.entity.json`, data: json(ca.client) },
                { name: `${rp}models/entity/${cid}.geo.json`, data: geoJson(ca.geometry) },
                { name: `${rp}animations/${cid}.animation.json`, data: json(consoleHideAnimation(consoleType)) },
                // Solid LEGO yellow, so the pad reads as the thing to tap.
                { name: `${rp}textures/entity/craftmatic_pinball_console.png`, data: generateLegoMaterialSwatch(resolveLdrawEntityMaterial(14), { pbr: false, textureName: 'craftmatic_pinball_console' }).colorPng },
            );
            addEntityName(consoleType, `${label} - Play pinball`, false);
            actors.push({ typeId: consoleType, label: `${label} - Play pinball`, x: plan.consoleModel[0], y: plan.consoleModel[1], z: plan.consoleModel[2], yaw: plan.consoleYaw, pinball: true });
            // The tap targets: spawned by the runtime in front of a seated
            // player's head, on the line of sight to each flipper and the
            // plunger, never placed. Drawn as faint outlines.
            const zoneTexture = pinballZoneTexture();
            files.push({ name: `${rp}textures/entity/${PINBALL_ZONE_TEXTURE}.png`, data: encodePngRgba(zoneTexture.width, zoneTexture.height, zoneTexture.rgba) });
            const zid = entityId(`${id}_pinball_button`, 'p');
            const buttonType = `${PACK_NAMESPACE}:${zid}`;
            const za = zoneAssets(buttonType, plan.zones.flipperBox, 'flipper');
            files.push(
                { name: `${bp}entities/${zid}.json`, data: json(za.behavior) },
                { name: `${rp}entity/${zid}.entity.json`, data: json(za.client) },
                { name: `${rp}models/entity/${zid}.geo.json`, data: geoJson(za.geometry) },
            );
            // The outline's press flash (its own render controller; bedrock-pinball.ts `zoneAssets`).
            if (za.renderControllers) files.push({ name: `${rp}render_controllers/${zid}.render_controllers.json`, data: json(za.renderControllers) });
            addEntityName(buttonType, `${label} flipper button`, false);
            // The invisible pick boxes taps actually hit (see bedrock-pinball.ts `zoneAt`).
            const emitZone = (zoneId: string, typeId: string, box: { width: number; height: number }, role: 'flipper' | 'plunger' | 'pick', name: string): void => {
                const a = zoneAssets(typeId, box, role);
                files.push(
                    { name: `${bp}entities/${zoneId}.json`, data: json(a.behavior) },
                    { name: `${rp}entity/${zoneId}.entity.json`, data: json(a.client) },
                    { name: `${rp}models/entity/${zoneId}.geo.json`, data: geoJson(a.geometry) },
                );
                addEntityName(typeId, name, false);
            };
            const kid = entityId(`${id}_pinball_pick`, 'p');
            const pickType = `${PACK_NAMESPACE}:${kid}`;
            emitZone(kid, pickType, plan.zones.pickFlipperBox, 'pick', `${label} flipper pick`);
            let plungerButtonType: string | undefined, plungerPickType: string | undefined;
            if (plan.zones.specs.some(z => z.role === 'plunger')) {
                const qid = entityId(`${id}_pinball_plunger_button`, 'p');
                plungerButtonType = `${PACK_NAMESPACE}:${qid}`;
                const qa = zoneAssets(plungerButtonType, plan.zones.plungerBox, 'plunger');
                files.push(
                    { name: `${bp}entities/${qid}.json`, data: json(qa.behavior) },
                    { name: `${rp}entity/${qid}.entity.json`, data: json(qa.client) },
                    { name: `${rp}models/entity/${qid}.geo.json`, data: geoJson(qa.geometry) },
                );
                addEntityName(plungerButtonType, `${label} plunger button`, false);
                const qkid = entityId(`${id}_pinball_plunger_pick`, 'p');
                plungerPickType = `${PACK_NAMESPACE}:${qkid}`;
                emitZone(qkid, plungerPickType, plan.zones.pickPlungerBox, 'pick', `${label} plunger pick`);
            }
            // The flipper spin is authored in the render frame; a mirrored frame reverses it.
            const f = SHELL_FRAME;
            const det = f[0]! * (f[4]! * f[8]! - f[5]! * f[7]!) - f[1]! * (f[3]! * f[8]! - f[5]! * f[6]!) + f[2]! * (f[3]! * f[7]! - f[4]! * f[6]!);
            pinballConfig = pinballRuntimeConfig(plan, { console: consoleType, ball: ballType, flippers: flipperTypes, button: buttonType, pick: pickType, plunger: plungerType, plungerButton: plungerButtonType, plungerPick: plungerPickType, cabinetButtons }, ballEntityModel, Math.sign(det) || 1, label);
            files.push({ name: `${bp}scripts/pinball.js`, data: text(pinballScript(pinballConfig)) });
            warnings.push(...plan.warnings.map(w => `Pinball: ${w}`));
            warnings.push(`Pinball: ${label} is playable - sit on the yellow pad in front of the machine ("${PINBALL_INTERACT_TEXT}"). Tap the flipper buttons on the cabinet's sides (or a hotbar slot left or right of the middle) to flip; drag a finger down the screen (or pull the stick back) to draw the plunger and let go to fire - the further it is drawn, the harder the shot. Sneak to leave. ${plan.table.bumpers.length} bumpers, ${plan.flippers.length} flippers, ${plan.table.tiltDeg.toFixed(1)} degree playfield tilt read from the model.`);
        } catch (e) {
            pinballConfig = undefined;
            warnings.push(`${label}: the pinball game could not be built (${e instanceof Error ? e.message : String(e)}); the machine ships as a static model.`);
        }
    }
    const manualSeatId = options.shell ? entityId(`${id}_manual_seat`, 's') : undefined;
    if (manualSeatId) {
        files.push(
            { name: `${bp}entities/${manualSeatId}.json`, data: json(seatBehavior(manualSeatId)) },
            { name: `${rp}entity/${manualSeatId}.entity.json`, data: json(seatClient(manualSeatId)) },
        );
        addEntityName(`${PACK_NAMESPACE}:${manualSeatId}`, `${label} Seat`, true);
    }
    if (manualSeatId || seatList.length) files.push(
        { name: `${rp}models/entity/craftmatic_seat.geo.json`, data: geoJson(SEAT_GEOMETRY) },
        { name: `${rp}textures/entity/craftmatic_seat.png`, data: transparentPng() },
    );
    if (seatList.length) {
        const rawSeat = `${id}_seat`;
        const seatId = entityId(rawSeat, 's');
        files.push(
            { name: `${bp}entities/${seatId}.json`, data: json(seatBehavior(seatId)) },
            { name: `${rp}entity/${seatId}.entity.json`, data: json(seatClient(seatId)) },
        );
        addEntityName(`${PACK_NAMESPACE}:${seatId}`, `${label} Seat`, true);
        const seatActorStart = actors.length;
        for (const [k, seat] of seatList.entries()) {
            actors.push({ typeId: `${PACK_NAMESPACE}:${seatId}`, label: seat.label, x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw });
            extraComponents.push({ id: `${seatId}_${k + 1}`, label: seat.label, kind: 'seat', provenance: 'seat mould in the build' });
        }
        // A figure the source seated rides its seat once both are spawned (placement.js).
        for (const [k, fig] of (options.figures ?? []).entries()) {
            const figActor = figureActorIndex.get(k);
            if (fig.seatIndex === undefined || figActor === undefined || fig.seatIndex >= seatList.length) continue;
            actors[figActor]!.rideOf = seatActorStart + fig.seatIndex;
        }
    }
    // Slides and lifts (bedrock-rides.ts): a ride seat at each ride's start,
    // a lift's car as its own entity of its exact bricks, and scripts/rides.js.
    // A mount companion's orbit (above) is a ride of the same script, listed
    // after them; it needs the script and the seat geometry, not the player seat.
    let ridesConfig: RideRuntimeConfig | undefined;
    /** The ride seat a scripted vehicle's slide spawns (scripts/vehicles.js `slides`); absent: no vehicle carries a slide. */
    let vehicleSlideSeat: import('./vehicle-parts.js').VehicleSlideSeatConfig | undefined;
    if (options.rides?.items.length || orbitRides.length || vehicleSlides.length) {
        const rideSeatId = entityId(`${id}_ride`, 'r');
        const rideSeatType = `${PACK_NAMESPACE}:${rideSeatId}`;
        files.push(
            { name: `${bp}entities/${rideSeatId}.json`, data: json(rideSeatBehavior(rideSeatId)) },
            { name: `${rp}entity/${rideSeatId}.entity.json`, data: json(seatClient(rideSeatId)) },
        );
        if (!(manualSeatId || seatList.length)) files.push(
            { name: `${rp}models/entity/craftmatic_seat.geo.json`, data: geoJson(SEAT_GEOMETRY) },
            { name: `${rp}textures/entity/craftmatic_seat.png`, data: transparentPng() },
        );
        addEntityName(rideSeatType, `${label} Ride`, true);
        const rideList: RideRuntimeConfig['rides'] = [];
        for (const [i, r] of options.rides?.items.entries() ?? []) {
            let carType: string | undefined;
            if (r.kind === 'lift' && r.carBricks?.length) {
                const carId = entityId(`${id}_lift_car_${i + 1}`, 'l');
                try {
                    options.onProgress?.(`compiling ${label} lift car`, 78);
                    // Origin at the car's floor, and a hit box over its whole body: a tap on
                    // the car boards the lift (rides.js). With the origin a block over the
                    // car (for its light) and a 0.5 x 0.3 box there, a tap on the platform
                    // a child can see met nothing (10788, 2026-09-29).
                    const geo = await compileStaticProp(carId, r.carBricks);
                    recordCompiled(carId, geo, false);
                    carType = `${PACK_NAMESPACE}:${carId}`;
                    const carBox = { width: Math.round(Math.min(3.5, Math.max(0.5, Math.min(geo.sizeBlocks.width, geo.sizeBlocks.length))) * 100) / 100, height: Math.round(Math.min(3.5, Math.max(0.3, geo.sizeBlocks.height)) * 100) / 100 };
                    emitCompiledEntity(carId, geo, pinballPropBehavior(carType, carBox));
                    addEntityName(carType, `${label} lift car`, false);
                    const at = sceneGridPoint(options.rides!.frame, geo.originLdu);
                    actors.push({ typeId: carType, label: `${label} lift car`, x: at[0], y: at[1] + geo.originLiftBlocks, z: at[2], yaw: 0, ride: i });
                    extraComponents.push({ id: carId, label: `${label} lift car`, kind: 'prop', provenance: `the set's own lift car: ${r.carBricks.length} source placements between ${r.path.length} floors` });
                } catch (e) {
                    carType = undefined;
                    warnings.push(`${label}: the lift car could not be compiled (${e instanceof Error ? e.message : String(e)}); the lift carries the rider alone.`);
                }
            }
            rideList.push({ kind: r.kind, ...(carType ? { carType } : {}), ...(r.startStop !== undefined ? { startStop: r.startStop } : {}) });
            const start = r.kind === 'lift' ? r.path[r.startStop ?? 0]! : r.path[0]!;
            const rideLabel = r.kind === 'slide' ? `${label} slide` : `${label} lift`;
            actors.push({ typeId: rideSeatType, label: rideLabel, x: start[0], y: start[1], z: start[2], yaw: 0, ride: i, ridePath: r.path, ...(r.exits ? { rideExits: r.exits } : {}) });
            extraComponents.push({ id: `${rideSeatId}_${i + 1}`, label: rideLabel, kind: 'seat', provenance: r.kind === 'slide' ? `slide: sit at the top to slide down its chute (${r.path.length} points)` : `lift: sit in the car to ride to the next floor (${r.path.length} stops)` });
        }
        for (const o of orbitRides) rideList.push({ kind: 'orbit', carType: o.carType, seatType: o.seatType, ...(o.riderType ? { riderType: o.riderType } : {}) });
        // A vehicle's slides: no seat is placed (the vehicle moves); its runtime spawns one where the vehicle is parked.
        for (const sl of vehicleSlides) {
            sl.runtime.ride = rideList.length;
            rideList.push({ kind: 'slide', onVehicle: sl.typeId });
            extraComponents.push({ id: `${rideSeatId}_v${sl.runtime.ride + 1}`, label: `${sl.label} slide`, kind: 'seat', provenance: `slide ${sl.part} on ${sl.label}: tap it beside the parked vehicle to slide down its chute (${sl.runtime.path.length} points)` });
        }
        if (vehicleSlides.length) {
            vehicleSlideSeat = { seatType: rideSeatType, keys: { index: 'craftmatic:ride', path: 'craftmatic:ride_path', scale: 'craftmatic:ride_scale', owner: RIDE_OWNER_PROPERTY } };
            warnings.push(`${label}: ${vehicleSlides.length} slide${vehicleSlides.length === 1 ? '' : 's'} on a vehicle (${vehicleSlides.map(v => `${v.part} on ${v.label}`).join(', ')}): tap it beside the parked vehicle to ride it.`);
        }
        ridesConfig = { seatType: rideSeatType, rides: rideList, constants: RIDE, hop: hopKitConfig(PACK_NAMESPACE), ...(flags.compactColliderStates ? { colliderStates: { lo: colliderStates.lo, hi: colliderStates.hi } } : {}) };
        if (options.rides?.items.length) warnings.push(`${label}: rides - ${rideList.filter(r => r.kind === 'slide').length} slide(s) and ${rideList.filter(r => r.kind === 'lift').length} lift(s); sit on one to ride it.`);
    }
    // Drop towers and sky swings (rides/funfair-runtime.ts): one invisible seat per rider carrying its own path, the
    // ring as its own entity of its exact bricks (a tap on it boards the nearest free seat), and scripts/rides-funfair.js.
    let funfairConfig: FunfairRuntimeConfig | undefined;
    if (options.funfair?.items.length) {
        const funSeatId = entityId(`${id}_funfair`, 'f');
        const funSeatType = `${PACK_NAMESPACE}:${funSeatId}`;
        files.push(
            { name: `${bp}entities/${funSeatId}.json`, data: json(rideSeatBehavior(funSeatId)) },
            { name: `${rp}entity/${funSeatId}.entity.json`, data: json(seatClient(funSeatId)) },
        );
        // The seat's shared geometry and texture are written once: by the ride block above, or here.
        if (!(manualSeatId || seatList.length) && !ridesConfig) files.push(
            { name: `${rp}models/entity/craftmatic_seat.geo.json`, data: geoJson(SEAT_GEOMETRY) },
            { name: `${rp}textures/entity/craftmatic_seat.png`, data: transparentPng() },
        );
        addEntityName(funSeatType, `${label} Ride`, true);
        const funList: FunfairRuntimeConfig['rides'] = [];
        for (const [i, r] of options.funfair.items.entries()) {
            let carType: string | undefined;
            const carId = entityId(`${id}_funfair_ring_${i + 1}`, 'g');
            try {
                options.onProgress?.(`compiling ${label} ${r.label.toLowerCase()} ring`, 78);
                // The ring's origin is the ring's own (a swing turns it about that point: its ring is centred on the mast axis).
                const geo = await compileStaticProp(carId, r.carBricks);
                recordCompiled(carId, geo, false);
                carType = `${PACK_NAMESPACE}:${carId}`;
                const carBox = { width: Math.round(Math.min(3.5, Math.max(0.5, Math.min(geo.sizeBlocks.width, geo.sizeBlocks.length))) * 100) / 100, height: Math.round(Math.min(3.5, Math.max(0.3, geo.sizeBlocks.height)) * 100) / 100 };
                emitCompiledEntity(carId, geo, pinballPropBehavior(carType, carBox));
                addEntityName(carType, `${label} ${r.label.toLowerCase()} ring`, false);
                const at = sceneGridPoint(options.funfair.frame, geo.originLdu);
                actors.push({ typeId: carType, label: `${label} ${r.label.toLowerCase()} ring`, x: at[0], y: at[1] + geo.originLiftBlocks, z: at[2], yaw: 0, ride: i });
                extraComponents.push({ id: carId, label: `${label} ${r.label.toLowerCase()} ring`, kind: 'prop', provenance: `the ring of the ${r.label.toLowerCase()}: ${r.carBricks.length} source placements carrying ${r.seats.length} seats` });
            } catch (e) {
                carType = undefined;
                warnings.push(`${label}: the ${r.label.toLowerCase()} ring could not be compiled (${e instanceof Error ? e.message : String(e)}); the seats ride alone.`);
            }
            funList.push({ kind: r.kind, ...(carType ? { carType } : {}) });
            for (const [k, q] of r.seats.entries()) {
                const seatLabel = `${label} ${r.label.toLowerCase()} seat ${k + 1}`;
                const start = q.path[0]!;
                actors.push({ typeId: funSeatType, label: seatLabel, x: start[0], y: start[1], z: start[2], yaw: 0, ride: i, ridePath: q.path, rideExits: [q.exit] });
                extraComponents.push({ id: `${funSeatId}_${i + 1}_${k + 1}`, label: seatLabel, kind: 'seat', provenance: `${r.label.toLowerCase()}: tap the seat or the ring to board; it departs a few seconds after the first rider sits` });
            }
        }
        funfairConfig = { seatType: funSeatType, rides: funList, constants: FUNFAIR, ...(flags.compactColliderStates ? { colliderStates: { lo: colliderStates.lo, hi: colliderStates.hi } } : {}) };
        warnings.push(`${label}: funfair rides - ${funList.filter(r => r.kind === 'drop').length} drop tower(s) and ${funList.filter(r => r.kind === 'swing').length} sky swing(s); tap a seat to board.`);
    }
    // scripts/flyer.js (bedrock-flyer.ts): a tap on a mount's figure, cloud or seat summons the player's own cloud; empty ones fade.
    const flyerConfig: FlyerRuntimeConfig | undefined = flyerMounts.length ? {
        mounts: flyerMounts,
        sizeEvents: SIZE_STEPS.map(pct => ({ pct, event: `${SIZE_EVENT_PREFIX}${pct}` })),
        particle: FLYER_PUFF_PARTICLE, spawnSound: FLYER_SOUNDS.spawn, fadeSound: FLYER_SOUNDS.fade,
        constants: { EMPTY_DESPAWN_TICKS: FLYER.EMPTY_DESPAWN_TICKS, CLOUD_CAP: FLYER.CLOUD_CAP, TAP_COOLDOWN_TICKS: FLYER.TAP_COOLDOWN_TICKS, SPAWN_AHEAD_BLOCKS: FLYER.SPAWN_AHEAD_BLOCKS, DISMOUNT_DROP_BLOCKS: FLYER.DISMOUNT_DROP_BLOCKS, DISMOUNT_SLOW_FALL_TICKS: FLYER.DISMOUNT_SLOW_FALL_TICKS },
    } : undefined;
    const screens = options.screens ?? [], rawScreenId = `${id}_control_screen`;
    const screenId = entityId(rawScreenId, 's');
    if (screens.length) {
        files.push({ name: `${bp}entities/${screenId}.json`, data: json(screenBehavior(screenId)) }, { name: `${rp}entity/${screenId}.entity.json`, data: json(screenClient(screenId)) }, { name: `${rp}models/entity/control_screen.geo.json`, data: geoJson(SCREEN_GEOMETRY) }, { name: `${rp}textures/entity/craftmatic_screen.png`, data: palettePng(['cyan']) });
        addEntityName(`${PACK_NAMESPACE}:${screenId}`, `${label} Control Screen`, false);
        for (const s of screens)
            actors.push({ typeId: `${PACK_NAMESPACE}:${screenId}`, label: s.label, x: Math.round(s.x), y: Math.round(s.y), z: Math.round(s.z) });
    }
    // Coplanar faces BETWEEN entities (A-17): every placed compiled entity is separated from the shell chunks it sits
    // in and from the entities before it, its own geometry JSON rewritten (cross-entity-coplanar.ts). The per-entity
    // pass in the compiler cannot see a door leaf flush with its frame or a turntable on its floor.
    // A coaster car is separated where the runtime parks it (the platform, the loading bay), with its measured wheelbase.
    // A lift car is separated at each of its stops (the path its ride seat carries).
    const parkedCars = coasterConfig && coasterRide ? coasterRestingPoses(coasterParkedCarPoses({ ...coasterConfig, types: coasterRide.types })) : undefined;
    const liftCars = ridesConfig ? liftCarRestingPoses(ridesConfig.rides, new Map(actors.flatMap(a => a.typeId === ridesConfig!.seatType && a.ride !== undefined && a.ridePath ? [[a.ride, a.ridePath] as const] : []))) : undefined;
    const crossCoplanar = separateEntitiesFromNeighbours(actors, new Map([...shippedGeometries].map(([t, s]) => [t, s.geo])), isShellEntityId, firstRestingPoses(parkedCars, liftCars));
    for (const typeId of crossCoplanar.changed) {
        const s = shippedGeometries.get(typeId)!;
        files[s.fileIndex] = { name: files[s.fileIndex]!.name, data: geoJson(s.geo.value) };
    }
    {
        const rows = Object.values(crossCoplanar.entities);
        const found = rows.reduce((n, r) => n + r.pairsFound, 0), left = rows.reduce((n, r) => n + r.pairsLeft, 0);
        if (found) warnings.push(`${label}: ${found} different-colour face pair${found === 1 ? '' : 's'} BETWEEN entities (a part's face on the shell's plane) separated over ${crossCoplanar.changed.length} entit${crossCoplanar.changed.length === 1 ? 'y' : 'ies'}${left ? `; ${left} left (may hatch on the device)` : ''}.`);
    }
    // One animation file serves every minifig entity: the rig's bone names are shared.
    if (minifigsEmitted) files.push({ name: `${rp}animations/craftmatic_minifig.animation.json`, data: json(MINIFIG_ANIMATIONS) });
    if (unmapped.size) warnings.push(`${unmapped.size} block type${unmapped.size === 1 ? '' : 's'} had no Bedrock equivalent and ${unmapped.size === 1 ? 'was' : 'were'} omitted: ${[...unmapped].join(', ')}`);
    if (modelScale !== 1) warnings.push(`${label}: exported at ${modelScale}× minifig scale (1 block = ${Math.round(lduPerBlock * 100) / 100} LDU) - blocks, colliders and vehicles alike; figures ${modelScale > 1 ? 'stay at 1× (player-sized, never giants)' : 'follow the model'}.`);
    // ── Pack cuboid budget ───────────────────────────────────────────────────
    // `maxModelCubes` caps ONE entity. Nothing capped a PACK, and the device's
    // ceiling is the cuboid sum over every add-on the world has active
    // (`DEVICE_CUBOID_BUDGET`) - so a pack of a dozen entities, each of them
    // under its own budget, could quietly take a third of the phone. The total
    // always goes into `craftmatic-diagnostics.json`; the warning fires once
    // the pack is a large enough share of the budget for the count of packs to
    // matter. The placement ghost (<= 120 cuboids) and the invisible seat and
    // screen stubs are not counted: they are noise at this scale.
    const figuresClamped = Object.values(diagnostics).filter(d => d.figureQualityClamped).length;
    if (figuresClamped) {
        const to = Object.values(diagnostics).find(d => d.figureQualityClamped)!.figureQualityClamped!;
        warnings.push(`${label}: ${figuresClamped} figure${figuresClamped === 1 ? ' was' : 's were'} compiled at ${to.microcellLdu} LDU rather than the pack's ${to.requestedMicrocellLdu} LDU - at the finer grain a minifig costs 8-13× the cuboids (the phone's add-on memory budget) and gains only a rounder head and hands.`);
    }
    // Hull cuboids are RESIDENT beside the full model (add-on memory is
    // definition-side), so they count against the device budget like any other.
    const lodCuboids = Object.values(lodHulls).reduce((n, h) => n + h.cuboids, 0);
    // The aggregate shell diagnostics (keyed by the whole-model id) count the
    // chunks' cubes once; the old whole-model type ships as a definition with
    // no geometry, so it is an entity in the count and no cuboid.
    const packCuboids = Object.values(diagnostics).reduce((n, d) => n + d.cubeCount, 0) + fallbackCuboids + lodCuboids + coasterCuboids;
    const entityCount = Object.keys(diagnostics).length + (spatialShell ? spatialShell.actors.length : 0) + (fallbackCuboids ? 1 : 0) + (coasterRide?.cartTypeUsed ? 1 : 0) + coasterTrackEntities;
    const budget = packCuboidBudget(label, packCuboids, entityCount);
    if (budget.warning) warnings.push(budget.warning);
    if (lodCuboids) {
        const switches = Object.entries(lodHulls).map(([id, h]) => `${id} at ${h.switchDistance} (reach ${h.radiusBlocks}, culls at ${h.renderCullBlocks}${h.switchSource === 'render-cull' ? `, capped from ${h.requestedSwitchDistance}` : ''}${h.hullWindowBlocks <= 0 ? ', NEVER DRAWN: the switch is past the cull' : ''})`).join(', ');
        warnings.push(`${label}: distance LOD on - ${lodCuboids} extra hull cuboids over ${Object.keys(lodHulls).length} entit${Object.keys(lodHulls).length === 1 ? 'y' : 'ies'} (${Math.round(lodCuboids / Math.max(1, packCuboids) * 100)}% of this pack, ${Math.round(lodCuboids / DEVICE_CUBOID_BUDGET * 1000) / 10}% of the device budget), resident beside the full model. The hull takes over once the camera is more than ${lodDistance} blocks from a model's nearest cube; query.distance_from_camera reads in blocks to the entity ROOT (Pixel 8 Pro, 2026-09-19), so each entity switches at ${lodDistance} plus its reach from the root at the largest wand size (${LOD_LARGEST_SIZE_FACTOR * 100} percent: the switch does not grow with the size, the reach does), capped ${LOD_CULL_MARGIN_BLOCKS} blocks under the distance its collision box lets the client draw it to (${RENDER_CULL_BLOCKS_PER_UNIT} blocks per unit of box diagonal, at least ${RENDER_CULL_BLOCKS_PER_UNIT * RENDER_CULL_MIN_UNITS}; Pixel 8 Pro, 2026-09-21): ${switches}.`);
    }
    // A hull the actor culls before it could take over is dropped, and the
    // pack says so, with the collision box that would let it ship.
    if (Object.keys(lodSkipped).length) {
        const boxFor = (requested: number): string => (Math.ceil((requested + LOD_CULL_MARGIN_BLOCKS) / (RENDER_CULL_BLOCKS_PER_UNIT * Math.sqrt(3)) * 10) / 10).toFixed(1);
        const dropped = Object.entries(lodSkipped).map(([id, s]) => `${id} (${s.hullCuboidsNotShipped} hull cuboids not shipped: ${s.reason}; a ${boxFor(s.requestedSwitchDistance)} x ${boxFor(s.requestedSwitchDistance)} collision box would draw it to ${s.requestedSwitchDistance + LOD_CULL_MARGIN_BLOCKS}+ blocks)`).join('; ');
        warnings.push(`${label}: distance LOD dropped for ${Object.keys(lodSkipped).length} entit${Object.keys(lodSkipped).length === 1 ? 'y' : 'ies'} - the client stops drawing the whole actor before its hull could take over at ${MIN_LOD_NEAREST_CUBE_BLOCKS}+ blocks from its nearest cube, so the model pops out at that cull whether or not a hull ships: ${dropped}.`);
    }
    // Every fidelity degradation is inspectable from the pack itself.
    if (flags.diagnostics && (Object.keys(diagnostics).length || coasterConfig || options.access || mountReport)) files.push({ name: `${bp}craftmatic-diagnostics.json`, data: json({
        // The provenance record (pipeline stamp, source file + hash, build
        // instant) is spread in whole, so one file answers "which build made this".
        ...provenance, label,
        // The set's canon mounts (set-canon.ts): found and built, or missing and why - never silent.
        ...(mountReport ? { mounts: mountReport } : {}),
        // `fallbackCuboids` are the BlockGrid-fallback entities' cuboids, which have no per-entity diagnostics of their own.
        pack: { ...budget, fallbackCuboids, figuresClampedToBalanced: figuresClamped, lodCuboids },
        // `query.distance_from_camera` is evaluated in a geometry field and reads
        // in blocks to the entity root (device round 2026-09-19); `distance` is the
        // nearest-cube option and each entity's `switchDistance` adds its reach,
        // capped under the actor's render cull (`renderCull`, device round
        // 2026-09-21) or the hull is dropped (`skipped`).
        lod: {
            mode: lodMode, distance: lodDistance, explicitDistance: lodExplicit, cuboids: lodCuboids,
            note: lodMode === 'hull' ? 'query.distance_from_camera is in blocks to the entity ROOT (Pixel 8 Pro 2026-09-19); each entity switches at distance + its radiusBlocks, capped marginBlocks under its renderCullBlocks (switchDistance), or ships no hull (skipped)' : 'off',
            renderCull: {
                blocksPerUnitDiagonal: RENDER_CULL_BLOCKS_PER_UNIT, minUnits: RENDER_CULL_MIN_UNITS, marginBlocks: LOD_CULL_MARGIN_BLOCKS, minNearestCubeBlocks: MIN_LOD_NEAREST_CUBE_BLOCKS,
                evidence: 'Pixel 8 Pro, Bedrock 1.26.51, 2026-09-21 (output/bedrock-entity-qa/round921): 10303 shell, collision box 0.1 x 0.1, drawn at the 60-block stop and absent at 70/86/100/168 while its 0.6 x 1.8 figures were drawn at 100 and gone at 168; visible_bounds (177 x 189) and simulation distance ruled out (the player stood at the model). The 64-per-unit constant is Java\'s shouldRenderAtSqrDistance rule; Bedrock\'s is undocumented and the clamp at one unit is inferred.',
            },
            entities: lodHulls, skipped: lodSkipped,
        },
        // The measured walk-through size, whole: the recommended step, what it
        // was measured on (door leaves or wall openings), the representative
        // doorway, the interior headroom and how far up the model a player
        // still reaches at that size. A recommendation - this pack was NOT
        // resized by it (`modelScale` is what it was exported at).
        ...(options.access ? { access: options.access } : {}),
        // The grid widened past the model for access stairs (blocks per side), when it was.
        ...(options.accessMargin ? { accessMargin: { ...options.accessMargin, used: accessMarginUsed } } : {}),
        // Not an `accessMargin`: the line-up is part of the model, so the model's corner is the grid's (`Placed.corner`).
        ...(lineUpMargin ? { lineUpMargin } : {}),
        // FIG-13: the box-art line-up spawned on the model (how many stand on it, how many on the ground beside it).
        ...(lineUpReport ? { lineUp: lineUpReport } : {}),
        entities: diagnostics,
        ...(spatialShell ? { spatialShell } : {}),
        ...(coasterConfig && coasterRide ? { coaster: coasterDiagnostics(coasterConfig, coasterRide) } : {}),
        // The moving parts: class, hinge angle, the opening a player passes and
        // the smallest wand size at which it can (0 = none), the collider cells
        // the closed leaf lays and what the doorway cut opened.
        ...(interactiveReport ? { interactives: interactiveReport } : {}),
        ...(options.interactivityReport ? { interactivity: options.interactivityReport } : {}),
        // The crank-train mechanism's segmentation (bedrock-mechanism.ts `CrankTrainReport`): every part per group, the stages, the sweep.
        ...(mechanismReport ? { mechanism: mechanismReport } : {}),
        // Clearance (collider-clearance.ts): counts, and EVERY proposal as
        // [x, y, z, rule (0 wall, 1 ceiling), from v, lo, hi, to v, lo, hi, refused reason or ''].
        ...(clearanceReport ? { clearance: { ...clearanceReport, entries: clearanceReport.entries.map(e => [e.x, e.y, e.z, e.rule === 'wall' ? 0 : 1, e.from.v, e.from.lo, e.from.hi, e.to.v, e.to.lo, e.to.hi, e.refused ?? '']) } } : {}),
    }) });
    // A Bedrock entity identifier may not begin with a digit: the engine drops
    // the WHOLE definition, so the entity simply never exists in game and
    // nothing is logged. `entityId()` guards each id, but a new path can forget
    // it — the door leaf did, and only a set with BOTH a numeric stem and a
    // door (31084) ever revealed it. Refuse to emit such a pack instead of
    // shipping one that is broken on the device.
    for (const file of files) {
        if (!/\/entities\/[^/]+\.json$/.test(file.name)) continue;
        const parsed = JSON.parse(new TextDecoder().decode(file.data)) as {
            'minecraft:entity'?: { description?: { identifier?: string } };
        };
        const identifier = parsed['minecraft:entity']?.description?.identifier ?? '';
        if (/^[0-9]/.test(identifier.split(':')[1] ?? '')) {
            throw new Error(
                `Bedrock rejects the entity identifier '${identifier}' in ${file.name}: `
                + 'an identifier may not begin with a digit. Build it through entityId().',
            );
        }
    }

    const previewPoints = previewSamples(scenery, components.length ? 90 : 120);
    const perVehicle = Math.floor((120 - previewPoints.length) / Math.max(1, components.length));
    for (const c of components) {
        const scale = componentLayout(c.kind, c.grid, c.sceneScale, c.longitudinalAxis).scale;
        const at = componentSpawnPoint(c, grid);
        for (const p of previewSamples(c.grid, perVehicle)) previewPoints.push({
            x: at.x + (p.x - c.grid.width / 2) * scale,
            y: at.y + p.y * scale,
            z: at.z + (p.z - c.grid.length / 2) * scale,
        });
    }
    // Ghost preview of the whole placement: scenery plus each vehicle at its scene position.
    options.onProgress?.('building placement preview', 85);
    const ghost = buildPreviewGhost(id, scenery, components.map((c): PreviewComponentPlacement => ({
        grid: c.grid, scale: componentLayout(c.kind, c.grid, c.sceneScale, c.longitudinalAxis).scale,
        ...componentSpawnPoint(c, grid),
    })));
    files.push(
        { name: `${bp}entities/${id}_preview.json`, data: json(ghost.behavior) },
        { name: `${rp}entity/${id}_preview.entity.json`, data: json(ghost.clientEntity) },
        { name: `${rp}models/entity/${id}_preview.geo.json`, data: geoJson(ghost.geometry) },
        { name: `${rp}render_controllers/${id}_preview.render_controllers.json`, data: json(ghost.renderControllers) },
        { name: `${rp}textures/entity/${id}_preview.png`, data: ghost.texturePng },
    );
    addEntityName(ghost.typeId, `${label} Preview`, false);
    // Plan the treads in yielding steps: 16 size x turn plans run for minutes on a large set.
    const doorCells = interactiveConfig ? interactiveConfig.items.flatMap(item => item.blocking) : undefined;
    // The doorways a 200 % doorway carve opens round (`planDoorwayCarve`): every leaf with a passable size.
    const carveDoorways = interactiveConfig ? interactiveConfig.items.filter(it => it.leaf && it.passSize && it.blocking.length).map(it => ({ cells: it.blocking, passSize: it.passSize! })) : [];
    const carveWith = carveSource && carveDoorways.length ? { ...carveSource, doorways: carveDoorways } : carveSource;
    // `CRAFTMATIC_TREAD_INPUTS=<file>`: write the planner's inputs, to replay its plans without a rebuild (`scripts/_tread_replay.ts`).
    const treadInputsFile = typeof process !== 'undefined' ? process.env?.['CRAFTMATIC_TREAD_INPUTS'] : undefined;
    if (treadInputsFile && placementColliders) {
      const { writeFileSync } = await import('node:fs');
      writeFileSync(treadInputsFile, JSON.stringify(treadInputs(placementColliders, [], doorCells ?? [], fineReach, carveWith, doorApproaches)));
    }
    // A small shell in a wide footprint (7140's fuel cart in the X-wing's, at 1-stud cells) no longer costs its empty
    // ground per walk (`reachOf`, PERF-06: 162 -> 75 s for its 16 plans, the plans identical).
    // TODO(tread-cost-runs): what is left grows with the runs judged, not the footprint - the cross and lane passes'
    // per-tick lane walks (`colliderLaneWalk`, ~30 % of a 400 % plan), the gateway walk per run (`gatewayCount`, in
    // order, so still over every surface) and the swap pass's second plan (`TODO(tread-swap-cost)`).
    const plannedTreads = placementColliders && options.colliderTreads !== false ? await withColliderTreadsAsync(placementColliders, [], doorCells ?? [], fineReach, carveWith, doorApproaches) : undefined;
    // Board points (bedrock-vehicle.ts `BOARD`, VEH-17): one invisible rideable type per size step for every scripted vehicle
    // with drawn extremities. Named here, before the placement script, because Undo must remove them with their vehicle.
    const boardIds = Object.values(scriptedTypes).some(t => t.board?.length)
        ? Object.fromEntries(SIZE_STEPS.map(pct => [String(pct), entityId(`${id}_board_${pct}`, 'b')]))
        : undefined;
    const placement = buildPlacementPackAssets({ stem: id, label, width: grid.width, height: grid.height, length: grid.length,
        tiles: plan.map(tile => ({ identifier: `${PACK_NAMESPACE}:${tile.name}`, dx: tile.x, dy: tile.y, dz: tile.z, width: tile.width, height: tile.height, length: tile.length, nonAir: tile.nonAir })), actors, previewPoints,
        ...(shellMigrations.length ? { shellMigrations } : {}),
        preview: { typeId: ghost.typeId },
        ...(placementColliders ? { colliders: placementColliders } : {}),
        // A doorway's threshold keeps the steps that climb to it from either side (`planColliderTreads` `doorCells`).
        ...(doorCells ? { doorCells } : {}),
        ...(plannedTreads ? { plannedTreads } : {}),
        ...(timeMachineConfig ? { vehicleControls: true } : {}),
        // M07: a release / Marketplace profile builds only into air (absent: the dev wand).
        ...(flags.marketplacePlacement ? { marketplacePlacement: true } : {}),
        ...(boardIds ? { boardTypes: Object.values(boardIds).map(b => `${PACK_NAMESPACE}:${b}`), boardOwnerProperty: BOARD_OWNER_PROPERTY, boardPointsProperty: BOARD_POINTS_PROPERTY } : {}),
        ...(options.interactionNote || ixWalkNote ? { interactionNote: bedrockInGameText([options.interactionNote, ixWalkNote].filter(Boolean).join(' ')) } : {}),
        // The wand names the measured walk-through step and quotes the reason
        // whole - spelt for Bedrock's text formatter, which deletes a bare `%`.
        // The levels' texts (suggested size, what the other levels add), spelt for Bedrock's text formatter.
        ...(options.detail ? { detail: { ...options.detail, suggestion: { ...options.detail.suggestion, text: bedrockInGameText(options.detail.suggestion.text) }, otherLevels: options.detail.otherLevels.map(o => ({ ...o, text: bedrockInGameText(o.text) })) } } : {}),
        ...(options.access ? { access: { ...(options.access.sizePct !== undefined ? { sizePct: options.access.sizePct } : {}), reason: bedrockInGameText(options.access.reason) } } : {}),
        ...(manualSeatId || options.manualSeatTypeId ? { manualSeatTypeId: manualSeatId ? `${PACK_NAMESPACE}:${manualSeatId}` : options.manualSeatTypeId } : {}),
        ...(options.runtimeDoorCandidates ? { runtimeDoorCandidates: options.runtimeDoorCandidates } : {}) });
    // The tread planner's report is a diagnostic: no runtime reads it, and a release ships no diagnostics.
    files.push(...placement.files.filter(file => flags.diagnostics || !file.name.endsWith('-treads.json')).map(file => ({
        ...file, name: bp + file.name,
        ...(creatorConfig && file.name.endsWith('.mcfunction') ? {
            data: text(`${new TextDecoder().decode(file.data)}\ngive @s ${creatorConfig.itemId} 1\n`),
        } : {}),
    })));
    if (timeMachineConfig) files.push({ name: `${bp}scripts/time-machine.js`, data: text(timeMachineScript(timeMachineConfig)) });
    if (driverVehicles.length) files.push({ name: `${bp}scripts/vehicle-driver.js`, data: text(vehicleDriverScript(vehicleDriverConfig(driverVehicles, nativePartsShipped ? { ...VEHICLE_PART, propertyPrefix: vehiclePartProperty(0).replace(/0$/, '') } : undefined))) });
    if (flyerConfig) files.push({ name: `${bp}scripts/flyer.js`, data: text(flyerScript(flyerConfig)) });
    // Each chase camera stays under its vehicle's LOD switch (the hull planned for its entity above) at every size.
    for (const c of cameraVehicles) c.maxRootBlocks = chaseMaxRootBlocks(lodHulls[c.typeId.replace(`${PACK_NAMESPACE}:`, '')]?.switchDistance);
    if (cameraVehicles.length) files.push({ name: `${bp}scripts/vehicle-camera.js`, data: text(vehicleCameraScript({ vehicles: cameraVehicles, pitchProperty: FLIGHT_PROPS.pitch, hop: { claimTag: HOP_TAGS.claim, graceTicks: HOP.BOARD_GRACE_TICKS, hiddenTag: HOP_TAGS.hidden }, freeLook: FREE_LOOK, lookPitchProperty: VEHICLE_DYNAMIC.lookPitch, nativeHeadingProperty: NATIVE_HEADING_PROPERTY, telemetryEvent: VEHICLE_TELEMETRY_EVENT, passableBlocks: CHASE_PASSABLE_BLOCKS, cameraRelease: { tag: CAMERA_OWNER_TAG, hidden: HOP_TAGS.hidden, every: CAMERA_SWEEP_TICKS }, cockpitClientLags: [...COCKPIT_CLIENT_LAGS] })) });
    // HOP (bedrock-ride-hop.ts): fly or drive one of this pack's driveables into another mountable and ride that.
    const hopSources: Record<string, HopSource> = { ...nativeHopSources, ...Object.fromEntries(Object.entries(scriptedTypes).map(([t, v]) => [t, scriptedHopSource(v)])) };
    const hasHop = Object.keys(hopSources).length > 0;
    if (hasHop) files.push({ name: `${bp}scripts/hop.js`, data: text(hopScript(hopRuntimeConfig(PACK_NAMESPACE, hopSources))) });
    // The runtime places a board point only where an extremity lies past the interact's root reach.
    let boardConfig: ScriptedVehicleConfig['board'];
    if (boardIds) {
        // One point type per size step, its column declared at that size (`boardPointBehavior`).
        boardConfig = { types: Object.fromEntries(Object.entries(boardIds).map(([pct, b]) => [pct, `${PACK_NAMESPACE}:${b}`])), ownerProperty: BOARD_OWNER_PROPERTY, pointsProperty: BOARD_POINTS_PROPERTY, placementTagPrefix: PLACEMENT_TAG_PREFIX, params: BOARD };
        for (const [pct, boardId] of Object.entries(boardIds)) files.push(
            { name: `${bp}entities/${boardId}.json`, data: json(boardPointBehavior(boardId, Number(pct))) },
            { name: `${rp}entity/${boardId}.entity.json`, data: json(seatClient(boardId)) },
        );
        // The invisible seat's model and texture, unless a seat or a ride already wrote them.
        if (!files.some(f => f.name === `${rp}models/entity/craftmatic_seat.geo.json`)) files.push(
            { name: `${rp}models/entity/craftmatic_seat.geo.json`, data: geoJson(SEAT_GEOMETRY) },
            { name: `${rp}textures/entity/craftmatic_seat.png`, data: transparentPng() },
        );
        for (const type of Object.values(boardConfig.types)) addEntityName(type, `${label} Boarding point`, false);
    }
    if (Object.keys(scriptedTypes).length) files.push({ name: `${bp}scripts/vehicles.js`, data: text(scriptedVehicleScript({
        types: scriptedTypes, flight: FLIGHT, boat: BOAT, car: CAR, hover: HOVER, footprint: FOOTPRINT, move: MOVE, headlights: HEADLIGHTS, shift: DIMENSIONAL_SHIFT, sounds: VEHICLE_SOUNDS,
        props: FLIGHT_PROPS, dynamic: VEHICLE_DYNAMIC,
        // The shell's colliders are solid only over their lo..hi sixteenths: a car drives ON a plate floor, not a block above it.
        ...(placementColliders ? { colliders: { block: placementColliders.block, loState: placementColliders.loState, hiState: placementColliders.hiState } } : {}),
        inputEvent: FLIGHT_INPUT_EVENT, telemetryEvent: VEHICLE_TELEMETRY_EVENT,
        // A rider who gets off is set down on a walkable floor beside the hull (SEAT-05, `vehicleEgress`).
        egress: VEHICLE_EGRESS, escape: ESCAPE_OPTIONS,
        ...(boardConfig ? { board: boardConfig } : {}),
        ...(vehiclePartsShipped ? { parts: { ...VEHICLE_PART, propertyPrefix: vehiclePartProperty(0).replace(/0$/, '') } } : {}),
        ...(vehicleSlideSeat ? { slides: vehicleSlideSeat } : {}),
    })) });
    if (interactiveConfig) files.push({ name: `${bp}scripts/interactives.js`, data: text(interactivesScript(interactiveConfig)) });
    if (mechanismConfig) files.push({ name: `${bp}scripts/mechanisms.js`, data: text(mechanismsScript(mechanismConfig)) });
    if (ridesConfig) files.push({ name: `${bp}scripts/rides.js`, data: text(ridesScript(ridesConfig)) });
    if (funfairConfig) files.push({ name: `${bp}scripts/rides-funfair.js`, data: text(funfairScript(funfairConfig)) });
    // Figure life (bedrock-figure-life.ts): where every figure NPC walks, pauses and sits.
    const figureTypes = Object.keys(figureBodies);
    const scenerySeatTypes = [...new Set(actors.filter(a => /_seat$/.test(a.typeId)).map(a => a.typeId))];
    /**
     * The wand's "Add seat here" seat (`manualSeatId`, every shell pack) boards on a tap and sets its rider down
     * safely through the same runtime (SEAT-04), so a pack whose only seat it is ships figures.js too.
     */
    const manualSeatTypes = manualSeatId ? [`${PACK_NAMESPACE}:${manualSeatId}`] : [];
    const tapSeats = scenerySeatTypes.length > 0 || manualSeatTypes.length > 0;
    const shipsFigureLife = figureTypes.length > 0 || tapSeats;
    if (shipsFigureLife) files.push({ name: `${bp}scripts/figures.js`, data: text(figureLifeScript({
        figureTypes, bodyHeights: figureBodies, bodyHeight: 1.8,
        ...(Object.keys(creatureTuning).length ? { typeTuning: creatureTuning } : {}),
        ...(creatorConfig ? { draftTypes: [creatorConfig.figureType] } : {}),
        seatTypes: scenerySeatTypes,
        ...(tapSeats ? { seatSafety: { lift: RIDE.SETDOWN_LIFT_BLOCKS, reach: RIDE.SETDOWN_REACH_BLOCKS, drop: RIDE.SETDOWN_DROP_BLOCKS } } : {}),
        // A tap boards a furniture seat (SEAT-04) - the wand's "Add seat here" seat too, which figures never borrow.
        ...(tapSeats ? { seatTap: seatTapConfig(manualSeatTypes) } : {}),
        interactiveFamily: INTERACTIVE_FAMILY,
        colliders: placementColliders ? { block: placementColliders.block, loState: placementColliders.loState, hiState: placementColliders.hiState } : undefined,
        tuning: FIGURE_TUNING,
    })) });
    // texts/en_US.lang: one name per entity this pack declares (localisedEntities,
    // built up throughout the function above), plus the creator wand item name
    // when a minifig creator is present. Unconditional — a plain model pack
    // (no minifig creator) still has spawnable figures/vehicles/seats that need
    // this file just as much as the creator entity did.
    const langLines: string[] = [];
    if (creatorConfig) langLines.push(`item.${creatorConfig.itemId}=${label} Minifig Creator Wand`);
    for (const e of localisedEntities) {
        langLines.push(`entity.${e.identifier}.name=${e.label}`);
        if (e.spawnable) langLines.push(`item.spawn_egg.entity.${e.identifier}.name=${e.label} Spawn Egg`);
    }
    if (interactiveConfig) langLines.push(...interactiveLangLines());
    if (mechanismConfig) langLines.push(...mechanismLangLines());
    if (flags.brickBlocks) langLines.push(...brickBlockLangLines(PACK_NAMESPACE));
    // Every rideable's dismount hint (seats, beds, cars, coaster cars, the pinball console), or the raw key shows.
    langLines.push(...rideableExitHintLines(files, bp));
    files.push(
        { name: `${rp}texts/languages.json`, data: json(['en_US']) },
        { name: `${rp}texts/en_US.lang`, data: text(applyLangOverrides(langLines, texts?.lang).join('\n')) },
    );
    // sounds.json: vanilla's interactive `normal` block sounds plus a silent `fly` (`flySoundEvents`), for every
    // pack with an entity: silences the content log's `event type 'fly'` line from any airborne entity (Saga A/B).
    const flySounds = flySoundEvents(files, bp);
    if (flySounds) files.push({ name: `${rp}sounds.json`, data: json(flySounds) });
    if (creatorConfig) files.push(
        { name: `${bp}scripts/minifig-wand.js`, data: text(minifigWandScript(creatorConfig)) },
        { name: `${bp}functions/${creatorConfig.shortAlias}.mcfunction`, data: text(`give @s ${creatorConfig.itemId}`) },
        { name: `${bp}MINIFIG-CREATOR.txt`, data: text(`Minifig Creator\n\nActivate both packs and rejoin. /function ${placement.shortAlias} gives both wands. /function ${creatorConfig.shortAlias} gives only the Minifig Creator Wand. Select it in your hotbar or use it to open the creator; your draft stands ahead and to the right of you. Choose compiled parts and colours and a pose, save a figure or copy its portable mf1 code, then place it where it stands, where you look or on the seat you look at, walking about or standing still. Sneak-use places a walking copy where you look. Use the wand on your own placed figure to edit, move or remove it; Done or closing the wand lets it go back to what it was doing. Undo in the wand menu takes back edits, placing, removing and deleting a saved figure. Mini-dolls are not supported. Special PBR finishes are not yet supported by creator swatches.`) },
    );
    const mainImports = [
        "import './placement.js';",
        ...(driverVehicles.length ? ["import './vehicle-driver.js';"] : []),
        ...(cameraVehicles.length ? ["import './vehicle-camera.js';"] : []),
        ...(Object.keys(scriptedTypes).length ? ["import './vehicles.js';"] : []),
        ...(creatorConfig ? ["import './minifig-wand.js';"] : []),
        ...(coasterConfig ? ["import './coaster.js';"] : []),
        ...(pinballConfig ? ["import './pinball.js';"] : []),
        ...(interactiveConfig ? ["import './interactives.js';"] : []),
        ...(mechanismConfig ? ["import './mechanisms.js';"] : []),
        ...(ridesConfig ? ["import './rides.js';"] : []),
        ...(funfairConfig ? ["import './rides-funfair.js';"] : []),
        ...(flyerConfig ? ["import './flyer.js';"] : []),
        ...(hasHop ? ["import './hop.js';"] : []),
        ...(shipsFigureLife ? ["import './figures.js';"] : []),
    ].join('\n');
    // The README's flying-cloud paragraph, in the helicopter paragraph's voice, only for a pack that has a mount.
    const flyerReadme = flyerMounts.length ? ` Flying ${flyerMounts.map(m => m.label).join(' and ')}: tap the figure riding it (or the cloud under them) and a cloud of your own puffs into being beside you, with you on it. Push the joystick to fly where you look; Jump climbs straight up; pull the joystick BACK while holding Jump, or look down while holding Jump, to descend. It hovers in place when you let go. Dismount (sneak) leaves you where you are - in the air you float gently down - and the cloud waits there for you; an empty cloud fades away after a minute, and only a few can be about at once. The figure keeps its own cloud and flies a lap round the set on it.` : '';
    files.push({ name: `${bp}scripts/main.js`, data: text(`${mainImports}\nconst SCREEN_TYPE = ${JSON.stringify(PACK_NAMESPACE + ':' + screenId)};\n${SCREEN_SCRIPT}`) }, ...(flags.packNotes ? [{ name: `${bp}README.txt`, data: text(texts?.readme ?? `${label}\n\nImport this .mcaddon, activate both packs, rejoin the world. Find '${label} Brick Wand' in Creative inventory or run /function ${placement.shortAlias}. Select the wand in your hotbar: the first time, the preview follows wherever you look (no menu). Use the wand again, or switch away and back, for the menu - Place is at the top - to pin a position, rotate, resize or place; "View preview in world" shows a translucent ghost of the whole build standing at the pin, turned to the chosen rotation and size; rotate (90 degree steps for a build with blocks, 15 degree steps for a vehicle or figure alone), pick a size from 25% to 400%, place, and undo if needed. At another size the building, its vehicles and props take that size and a brick-accurate building's invisible walkable blocks are re-laid to match (its vanilla doors and lights are left out); the set's figures stay player-sized above 100% (a minifig is never a giant) and only shrink with a size below 100%; a coloured-block export keeps its blocks at 100%. Placement shows a progress bar above the hotbar.\nCars, hover craft and boats: interact to ride (placed smaller than 100% you ride on top of it where a minifig would not fit inside either). Push the joystick (or A/D) LEFT and RIGHT to steer, forward and back to drive, brake and reverse; stopped, LEFT and RIGHT turn the car on the spot; press Jump for a short boost; touch hotbar slot 8 for a dimensional shift - the car (or hover craft) jumps 20 blocks ahead and drops from a few blocks up onto whatever is there, the way out of a chasm or a forest; the Dismount (sneak) button gets you out. A car does not get stuck: it slides along a wall it brushes, steps round a tree it clips and scrambles up a kerb or out of a pit up to two blocks high; a higher wall stops it - back up or turn. A hover craft floats over land and water alike. At night a light runs ahead of the nose. Planes and spaceships fly like a spaceship: push the joystick forward to fly forward and back to fly straight BACKWARDS, LEFT and RIGHT to turn (even standing still); Jump goes straight UP; hold Jump with the joystick pulled back - or drag the view to look down and then press Jump - to go straight DOWN; let go of everything and it stops and hovers in the air. Fly it into a hill or a wall and it lifts itself over. Get out in the air and it floats gently down to the ground and waits there. Every car, boat and ship: drag the screen to look around; let go and, while you are moving, the view swings back behind you after a second. Helicopters: push the joystick LEFT and RIGHT to turn and forward to fly; Jump climbs straight up; pull the joystick BACK while holding Jump, or look down while holding Jump, to descend. Dismount (sneak) exits. Figures from the set walk about on their own; a second vehicle in the set is rideable too (export with "main vehicle only" to leave them out). Vehicles resist damage. While you ride, a chase camera sized to the vehicle follows you (drag to look around; hotbar slot 9 is the view from the seat); it clears when you dismount.${hasHop ? ' Drive or fly into something you can sit in - a chair, a roller-coaster car (even a moving one), a slide, another vehicle - with a free seat, and you hop straight onto it (onto the front-most free car of a coaster train); the one you left waits where you left it (a plane hovers in the air until you come back).' : ''}${ridesConfig?.rides.some(r => r.kind === 'slide') ? ' A slide whose foot has a car (or a coaster car, or a chair) with a free seat parked at it drops you straight into that seat.' : ''}${isTimeMachine ? ' 10300 Time Machine: use DeLorean controls on the Brick Wand to set destination coordinates and a teleport speed (88 mph by default).' : ''}${flyerReadme} Buildings: the set's figures walk about on their own; its doors, gates, trap doors, opening windows and cupboards are the set's own LEGO parts and swing open and shut when you tap them (a doorway you can walk through once it is open, when a minifig would fit it at the size you placed it - smaller ones open but stay blocked, and the message says which size to use); tap a turntable, a steering wheel or a rotor to turn it and a lever to flip it; its chairs and benches can be sat on (interact, sneak to get up); open doors stay open after a reload. A brick-accurate building is drawn by entities standing on invisible blocks that follow the LEGO floors and walls - a large building by several, each drawing its own ${shellLattice.cellBlocks}-block cell so no part of it is culled while you stand near it; undo removes all of them with the blocks. Computer screens: interact for lights, doors, scanner vision, and vehicle locations.\n`) }] : []));
    // Derive the capability from the completed resource pack. Coaster cars,
    // lift platforms and other generated actors are not necessarily present in
    // the initial component list, but their emitted texture sets still require
    // the manifest opt-in for Vibrant Visuals.
    const emitsPbr = pbr && files.some(file => file.name.startsWith(`${rp}textures/`) && file.name.endsWith('.texture_set.json'));
    rpManifestFile.data = json({ ...rpManifest, ...(emitsPbr ? { capabilities: ['pbr'] } : {}) });
    // Every script takes the pack's one shared player roster (PIN-02: one roster read a pack, not ~30 `getAllPlayers` calls a tick).
    shareScriptWorld(files, bp);
    options.onProgress?.('packaging playable .mcaddon', 90);
    // A profile build is reproducible: entries sorted, and the injected compressor when one is given (BIZ-51).
    const bytes = await createZip(files, { alwaysDeflate: true, ...(profile ? { deterministic: true } : {}), ...(profile?.deflate ? { deflate: profile.deflate } : {}) });
    return { bytes, functionCommand: `/function ${placement.shortAlias}`, tileCount: plan.length, components: [...components.map(c => ({ id: c.id, label: c.label, kind: c.kind, provenance: c.provenance })), ...extraComponents, ...screens.map(s => ({ id: s.id, label: s.label, kind: 'screen' as const, provenance: 'source-aligned interaction anchor' }))], warnings, diagnostics, provenance, vehicleSeats, ...(mountReport ? { mounts: mountReport } : {}), ...(options.accessMargin ? { accessMarginUsed } : {}) };
}

/** One warning line for the moving parts: counts by class and, for doorways, at which wand size each can be walked through. */
export function interactiveSummary(label: string, items: readonly InteractiveRuntimeItem[]): string {
    const counts = new Map<string, number>();
    for (const it of items) counts.set(it.kind, (counts.get(it.kind) ?? 0) + 1);
    const plural = (k: string, n: number): string => `${n} ${k === 'hatch' ? (n === 1 ? 'hatch' : 'hatches') : `${k}${n === 1 ? '' : 's'}`}`;
    const parts = [...counts].map(([k, n]) => plural(k, n)).join(', ');
    const doorways = items.filter(it => it.passSize !== undefined);
    const bySize = new Map<number, number>();
    for (const d of doorways) bySize.set(d.passSize!, (bySize.get(d.passSize!) ?? 0) + 1);
    const pass = [...bySize].sort((a, b) => (a[0] || 1e9) - (b[0] || 1e9)).map(([size, n]) => size ? `${n} from ${size} %` : `${n} at no wand size (too small; they open but stay blocked)`).join(', ');
    return `${label}: moving parts - ${parts}; tap to open, close or turn. ${doorways.length ? `Doorways passable (a player needs an opening of 0.75 x 1.8 blocks): ${pass}.` : 'No doorway to walk through.'}`;
}

// ── Measured coaster train ───────────────────────────────────────────────────

/** Riders whose arc positions differ by less than this sit in the SAME car (two seats abreast). */
export const COASTER_SAME_CAR_ARC = 0.5;
/** Consecutive car pitches must agree within this fraction to be one train. */
export const COASTER_PITCH_TOLERANCE = 0.08;
/** Most cars a route may declare (`resolveCoasterCars` rejects more). */
const COASTER_MAX_CARS = 8;

export interface CoasterTrainMeasurement {
    /** Cars in the longest consistent run of riders (2..8). */
    count: number;
    /** Their mean arc pitch, model blocks (rounded to 1e-3). */
    spacing: number;
    /** Riders that projected onto the route within `maxOffset`. */
    riders: number;
    /** Every consecutive pitch in the chosen run, model blocks. */
    pitches: number[];
}

/**
 * Derive a route's train from the SOURCE's own evidence: the riders it posed
 * along the track. Nothing here assumes a pitch — a train is a measurement of
 * the set, and a set with no measurable train gets the single device-proved
 * cart (`undefined`).
 *
 * Rule: each rider anchor (the torso placement, in the same model blocks as
 * the route) is projected onto the route polyline; anchors further than
 * `maxOffset` from it are not riders. Anchors within `COASTER_SAME_CAR_ARC` of
 * each other along the arc share a car (two seats abreast). The remaining car
 * positions are sorted by arc, and the longest run of consecutive pitches that
 * agree within `COASTER_PITCH_TOLERANCE` of their running mean is the train:
 * its car count and mean pitch. Fewer than two cars in a run is no train.
 *
 * 10303 Loop Coaster: three riders posed nose-down (tilt 90°) on the vertical
 * drop, torsos at identical x/z exactly 120 LDU apart, project to three car
 * positions 2.25 blocks apart at that pack's 53.33-LDU cell, so the rule
 * returns `{ count: 3, spacing: 2.25 }`. Riders standing beside the track are
 * not passed in (only figures posed OFF upright are — see schem-pipeline.ts),
 * so a queue on the platform cannot lengthen the train.
 */
export function measureCoasterTrain(route: { points: readonly Vec3[]; closed: boolean }, riders: readonly Vec3[], maxOffset: number): CoasterTrainMeasurement | undefined {
    const points = route.points;
    if (points.length < 2 || riders.length < 2 || !(maxOffset > 0)) return undefined;
    // Cumulative arc length of the polyline.
    const cumulative = [0];
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!, b = points[i]!;
        cumulative.push(cumulative[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    // Nearest point on the polyline for each rider: (arc, perpendicular distance).
    const arcs: number[] = [];
    for (const r of riders) {
        let best = { d: Infinity, arc: 0 };
        for (let i = 1; i < points.length; i++) {
            const a = points[i - 1]!, b = points[i]!;
            const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
            const t = len2 > 0 ? Math.max(0, Math.min(1, ((r[0] - a[0]) * ab[0] + (r[1] - a[1]) * ab[1] + (r[2] - a[2]) * ab[2]) / len2)) : 0;
            const d = Math.hypot(r[0] - (a[0] + ab[0] * t), r[1] - (a[1] + ab[1] * t), r[2] - (a[2] + ab[2] * t));
            if (d < best.d) best = { d, arc: cumulative[i - 1]! + Math.sqrt(len2) * t };
        }
        if (best.d <= maxOffset) arcs.push(best.arc);
    }
    if (arcs.length < 2) return undefined;
    arcs.sort((a, b) => a - b);
    // Riders abreast in one car collapse to that car's mean arc.
    const cars: number[] = [];
    let group: number[] = [arcs[0]!];
    for (let i = 1; i <= arcs.length; i++) {
        const arc = arcs[i];
        if (arc !== undefined && arc - group[group.length - 1]! < COASTER_SAME_CAR_ARC) { group.push(arc); continue; }
        cars.push(group.reduce((s, v) => s + v, 0) / group.length);
        if (arc !== undefined) group = [arc];
    }
    if (cars.length < 2) return undefined;
    // Longest run of consecutive pitches that agree with their running mean.
    let best: { start: number; length: number } = { start: 0, length: 0 };
    let start = 0, sum = 0;
    for (let i = 1; i < cars.length; i++) {
        const pitch = cars[i]! - cars[i - 1]!;
        // Pitches already in the run: cars[start..i-1] hold i-1-start of them.
        const inRun = i - 1 - start;
        const mean = inRun > 0 ? sum / inRun : pitch;
        if (inRun > 0 && Math.abs(pitch - mean) > COASTER_PITCH_TOLERANCE * mean) { start = i - 1; sum = 0; }
        sum += pitch;
        const length = i - start;
        if (length > best.length) best = { start, length };
    }
    if (best.length < 1) return undefined;
    const pitches = Array.from({ length: Math.min(best.length, COASTER_MAX_CARS - 1) }, (_, k) => cars[best.start + k + 1]! - cars[best.start + k]!);
    const spacing = Math.round(pitches.reduce((s, v) => s + v, 0) / pitches.length * 1000) / 1000;
    if (!(spacing > 0)) return undefined;
    return { count: pitches.length + 1, spacing, riders: arcs.length, pitches: pitches.map(p => Math.round(p * 1000) / 1000) };
}

/**
 * The closed leaves clearance protects (collider-clearance.ts rule 3, DOOR: no trim in a cell a closed leaf's
 * mid-plane crosses, so no slot opens beside it), as grid boxes and mid-planes, index-aligned: every passage part
 * (door, window, hatch) of the scene that can OPEN. A door held shut (`fixed`, `chooseStackedDoors`) is static
 * geometry - its closed boxes are laid as colliders like any wall - so its cells are trimmed to it like a wall's: kept
 * as a closed leaf, the sliver of 3600's held Door 2 in the next column stayed a full-footprint collider two blocks
 * tall and hid Window 8 from every spot within reach (census 2026-11-19).
 */
export function clearanceLeaves(items: readonly SceneInteractive[], frame: SceneGridFrame): { leaves: GridBox[]; leafPlanes: Array<{ c: Vec3; a: number[]; u: number[] } | null>; heldLeafPlanes: Array<{ c: Vec3; a: number[]; u: number[] }> } {
    const passages = items.filter(it => PASSAGE_KINDS.has(it.kind) && !it.fixed);
    const plane = (it: SceneInteractive): { c: Vec3; a: number[]; u: number[] } | null => {
        if (!it.leaf) return null;
        const c0 = sceneGridPoint(frame, it.leaf.corner), ca = sceneGridPoint(frame, [it.leaf.corner[0] + it.leaf.along[0], it.leaf.corner[1] + it.leaf.along[1], it.leaf.corner[2] + it.leaf.along[2]]), cu = sceneGridPoint(frame, [it.leaf.corner[0] + it.leaf.up[0], it.leaf.corner[1] + it.leaf.up[1], it.leaf.corner[2] + it.leaf.up[2]]);
        return { c: c0, a: [ca[0] - c0[0], ca[1] - c0[1], ca[2] - c0[2]], u: [cu[0] - c0[0], cu[1] - c0[1], cu[2] - c0[2]] };
    };
    const leaves: GridBox[] = passages.map(it => {
        const b = it.boundsLdu, ps = [0, 1].flatMap(i => [0, 1].flatMap(j => [0, 1].map(k => sceneGridPoint(frame, [i ? b.max[0] : b.min[0], j ? b.max[1] : b.min[1], k ? b.max[2] : b.min[2]]))));
        return { x0: Math.min(...ps.map(p => p[0])), y0: Math.min(...ps.map(p => p[1])), z0: Math.min(...ps.map(p => p[2])), x1: Math.max(...ps.map(p => p[0])), y1: Math.max(...ps.map(p => p[1])), z1: Math.max(...ps.map(p => p[2])) };
    });
    const leafPlanes = passages.map(plane);
    // A held door's top is its edge, never a floor clearance keeps (collider-clearance.ts `heldLeafPlanes`).
    const heldLeafPlanes = items.filter(it => PASSAGE_KINDS.has(it.kind) && it.fixed).map(plane).filter((q): q is NonNullable<typeof q> => !!q);
    return { leaves, leafPlanes, heldLeafPlanes };
}

/**
 * Which doors of each stack in one doorway (interactivity-stage.ts `doorStacks`) to hold SHUT (indices into `compiled`):
 * every one but the door whose opening lets the 100 % walk reach the most surfaces of the model, the lowest on a tie.
 * Each candidate is judged on the collider grid as it would ship - the others' closed boxes static, its own doorway
 * cut by the doorway planner - walked from outside with its leaf open. Keeping the lowest by rule cost 5582 its upper
 * storey and 5482 its door tower (census 2026-11-16); a stack is rare, so the extra grids cost little.
 */
export function chooseStackedDoors(compiled: ReadonlyArray<{ it: SceneInteractive; boxes: ColliderSourceBox[] }>, ctx: { scenery: Parameters<typeof buildColliderGrid>[0]; staticBoxes: readonly ColliderSourceBox[]; frame: SceneGridFrame; keepClear?: Parameters<typeof buildColliderGrid>[3] }): Set<number> {
    const stacks = doorStacks(compiled.map(c => c.it), p => sceneGridPoint(ctx.frame, p));
    const held = new Set(stacks.flatMap(g => g.slice(1)));
    if (!stacks.length) return held;
    const reachWith = (fixed: ReadonlySet<number>): number => {
        const cg = buildColliderGrid(ctx.scenery, [...ctx.staticBoxes, ...[...fixed].flatMap(k => compiled[k]!.boxes)], ctx.frame, ctx.keepClear);
        planInteractiveColliders(cg.grid, compiled.map((c, k) => fixed.has(k) ? { ...c.it, fixed: true } : c.it), ctx.frame, cg.layers);
        const dims = { width: cg.grid.width, height: cg.grid.height, length: cg.grid.length };
        const cells = colliderSourceCells({ ...dims, runs: encodeColliderRuns(cg.grid, COLLIDER_BLOCK_ID).runs });
        return walkScaledColliders(new ScaledColliderGrid(cells, dims, 1, 0)).surfaces;
    };
    for (const stack of stacks) {
        let best = stack[0]!, bestReach = -1;
        for (const c of stack) {
            const fixed = new Set([...held].filter(k => !stack.includes(k)).concat(stack.filter(k => k !== c)));
            const reach = reachWith(fixed);
            if (reach > bestReach) { best = c; bestReach = reach; }
        }
        for (const k of stack) if (k === best) held.delete(k); else held.add(k);
    }
    return held;
}
