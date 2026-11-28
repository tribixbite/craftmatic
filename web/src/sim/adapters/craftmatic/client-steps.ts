/**
 * The craftmatic steps that look through the CLIENT's eye (web/src/sim/client):
 *
 *   snapshot           the picture the phone shows from the drawn camera with the device rules
 *                      (replaces child-play's server-eye `snapshot` when the CLI asks for the
 *                      rules): box-UV faces dropped (`uvFloor`), coplanar fights flagged as hatch
 *                      pixels, the LOD hull by the drawn camera's distance, the cull horizontal with
 *                      the 3-D reading beside it (Pixel 25f); judges `no-visible-hatch-near` (a hatch
 *                      within 8 blocks inside ONE actor; a cross-actor pair is noted, as
 *                      `_render_fault_audit.ts` counts them) and `no-dropped-face-in-view`;
 *   rideCoasterCamera  board the nearest coaster car by a hold and ride `laps` laps with the
 *                      client invariants running (`camera-continuous`, `camera-on-own-seat`,
 *                      `no-own-view-flash`), a per-tick trace and frames through every inversion
 *                      (COAST-06's device findings as assertions);
 *   cockpitEye         the vehicle course's cockpit check judged from the DRAWN pose: the vehicle
 *                      at full stick in the cockpit view (hotbar slot 9), the drawn camera against
 *                      the cockpit eye on the drawn vehicle (quirk `cockpit-draw-lag`, the 30k /
 *                      30l brackets re-derived per client profile and per candidate lag);
 *   walkAway           snapshots at distances from the placed model, each entity's full / hull /
 *                      gone state from the drawn camera (`lod-switch-under-cull`: a hull whose
 *                      switch is not under its actor's cull is never seen; COL-03 at 200 %), and the
 *                      share of the model's VISIBLE silhouette drawn (what a device reading by
 *                      eye measures: round 25f), with `cardinal` from the device protocol's spots.
 *
 * `coasterCameraScenarios` builds the `coaster-camera` scenario of a pack; `scripts/sim.ts` runs
 * it once per client profile (Pixel 3.5 ticks, Saga ~6: quirk `client-entity-lag`).
 */

import type { AnyStep, Scenario, Step, StepContext, StepHandler } from '../../scenario/types.js';
import type { SimEntity } from '../../entity/entity.js';
import type { Vec3 } from '../../core/vec.js';
import { rotateYaw } from '../../core/vec.js';
import { CORE_HANDLERS } from '../../scenario/runner.js';
import { teleport } from '../../script-host/facades.js';
import { lookAt } from '../../input/touch.js';
import { FLAT_GROUND_Y } from '../../world/voxel-world.js';
import { packText } from '../../pack/pack.js';
import { extractJsonAfter } from '../../pack/script-config.js';
import { PLAYER_EYE_HEIGHT } from '../../physics/body.js';
import type { UvFloorModel } from '../../../engine/figure-holes.js';
import { ACTOR_DRAW_CEILING_BLOCKS, ACTOR_DRAW_CEILING_SPREAD_BLOCKS, entityRenderCullBlocks } from '../../../engine/bedrock-lod-hull.js';
import { LANDMARK_VIEW_EDGE_BLOCKS } from '../../../engine/bedrock-building-shell.js';
import { attachClient, ClientView, drawnCameraLead, type ClientProfileName } from '../../client/camera.js';
import { CameraTrace } from '../../client/steps.js';
import { SEAT_EYE_SLACK, SEAT_SPEED_FLOOR, type ClientInvariantOptions } from '../../client/invariants.js';
import type { InvariantContext } from '../../scenario/invariants.js';
import type { AddonAppearance } from './appearance.js';
import { vehicleCameraEntry, type CraftmaticPack } from './pack-facts.js';
import { clientSnapshot, NEAR_BLOCKS, type ClientSnapshotResult, type SnapshotEntity } from './snapshot.js';
import { driverLookFrom, placedOf } from './play.js';
import { animatedPoses, drawnBoxes, drawnReaches } from './drawn.js';
import { CRAFTMATIC_ALLOWED_LINES, CRAFTMATIC_YIELDING_LINES, type Snapshot } from './child-play.js';
import { HOP_TAGS } from '../../../engine/bedrock-ride-hop.js';
import { cockpitLagFor, type CockpitClientLag } from '../../../engine/vehicle-free-look.js';
import { bareName, packFamily, retarget } from './namespace.js';

/** Whether `e` carries the family `<namespace>_<role>`. */
const hasRole = (e: SimEntity, ns: string, role: string): boolean => e.families().includes(packFamily(ns, role));

/** The family role every coaster car carries (`COASTER_FAMILY` of bedrock-coaster.ts is `craftmatic_coaster`; the adapter reads the pack's JSON, not the runtime). */
export const COASTER_CAR_ROLE = 'coaster';
/** The family role every scripted vehicle carries. */
export const SCRIPTED_VEHICLE_ROLE = 'vehicle';
/** The hotbar index of the cockpit view (slot 9). */
export const COCKPIT_SLOT = 8;
/** Ticks the cockpit check drives at full stick (the course's `COCKPIT_DRIVE_TICKS`). */
const COCKPIT_DRIVE_TICKS = 120;
/** A frame's size (small: a ride keeps a few hundred). */
const FRAME_SIZE = { width: 320, height: 180 };

/** What the client steps are asked to do. */
export interface ClientStepOptions {
  /** The box-UV floor rule for pictures (default `v`, the device's). */
  uvFloor?: UvFloorModel;
  /** Switch LOD hulls by the drawn camera (default true). */
  lod?: boolean;
  /** Paint hatch pixels into the pictures (the count is always taken). */
  paintHatch?: boolean;
  /** Keep frames (pictures) along a ride or a drive, in `state.frames`. */
  frames?: boolean;
  /** Candidate cockpit camera lags to re-derive the device brackets for (default 1.5, 3, 4: the two rounds' and the shipped one). */
  lags?: number[];
  /** Vertical field of view of the pictures, degrees (default the snapshot's 70; quirk `touch-screen-pick` records it as assumed). */
  fovDeg?: number;
}

/** A picture a client step took: child-play's `Snapshot` plus what it measured and the camera it was drawn from. */
export interface ClientShot extends Snapshot { metrics: ClientSnapshotResult['metrics']; camera: { mode: string; eye: Vec3; yaw: number; pitch: number; roll: number } }

/**
 * The craftmatic seat-camera rule for `camera-on-own-seat`: a coaster car, or a scripted vehicle in the cockpit view.
 * `namespace` is the pack's (`CraftmaticPack.namespace`); without it the rule reads the role off whatever family the
 * mount carries (`<anything>_coaster`), for a run that has no single pack (a hop of several).
 */
export function craftmaticSeatCamera(namespace?: string): NonNullable<ClientInvariantOptions['seatCamera']> {
  return (player: SimEntity, mount: SimEntity, ctx: InvariantContext) => {
    const is = (role: string): boolean => (namespace === undefined ? mount.families().some(f => f.endsWith(`_${role}`)) : hasRole(mount, namespace, role));
    if (is(COASTER_CAR_ROLE)) return true;
    const client = ClientView.of(ctx.engine);
    // A scripted vehicle whose seat plan lifts the EYE off the seat (helmSeatPlan) is judged against that planned eye:
    // `craftmaticSeatEye`.
    return is(SCRIPTED_VEHICLE_ROLE) && !!client && client.sim.host.playerState(player).selectedSlot === COCKPIT_SLOT;
  };
}

/** Blocks a cockpit eye must stand over the drawn rider's eye (`eyeY`) to be a LOOKOUT the seat plan lifted (`helmSeatPlan`). */
export const LOOKOUT_LIFT_BLOCKS = 1;

/**
 * `camera-on-own-seat`'s planned eye for a pack (`ClientInvariantOptions.seatEye`): a scripted vehicle whose cockpit
 * eye the seat plan LIFTED off the seat (`helmSeatPlan`: the eye over the rider's own by more than
 * `LOOKOUT_LIFT_BLOCKS`; 75397's 10.26 over its base against the rider's 3.96) is meant at that eye on the DRAWN pose
 * (`driverLookFrom`), so the camera is judged there. The seat's eye judged it 6.47 "ahead" at 3.8 blocks/s, the drawn
 * velocity's vertical part read along the heading (TODO(helm-eye-judge), the vrun agent, A-14). Any other vehicle -
 * an eye beside or ahead of the seat included, the 30k/30l faults - is judged at its seat.
 */
export function craftmaticSeatEye(pack: CraftmaticPack): NonNullable<ClientInvariantOptions['seatEye']> {
  return (_player: SimEntity, mount: SimEntity, ctx: InvariantContext) => {
    const cfg = vehicleCameraEntry(pack.pack, mount.typeId) as ({ eyeY?: number } & ReturnType<typeof vehicleCameraEntry>) | undefined;
    if (!cfg?.scripted || !cfg.eye || typeof cfg.eyeY !== 'number' || cfg.eye[1] - cfg.eyeY <= LOOKOUT_LIFT_BLOCKS) return undefined;
    const client = ClientView.of(ctx.engine);
    if (!client) return undefined;
    const pose = client.drawnPose(mount);
    return driverLookFrom(cfg, { x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw }, pose.scale || mount.scale());
  };
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * How near the model's edge (blocks) a child may stand and still expect to see it (`model-vanishes`, PROC-20). Not
 * the ~64-block actor cull itself: past it EVERY actor goes (over the 57 favgate-41e9850b packs at 400 %, 48 vanish
 * within 64 blocks of a corner, the McLaren from 53). Within 30 the camera is near the model's own cubes, so a
 * vanishing shell is the lattice's roots sitting too deep: 10 favourites at 400 % draw nothing from 20 blocks off a
 * corner (the 13-block lattice puts a 400 % root 26 blocks inside the model). Round 24a lost 21065 at 400 % from 50
 * blocks off its front, which the ceiling alone explains. The user (2026-11-25) wants the 400 % fix only for models
 * meant to be seen at 400 %: a landmark's shell is split on the landmark lattice, sized so a camera this far off any
 * cube is within draw reach of its chunk's root (`LANDMARK_VIEW_EDGE_BLOCKS`, the same constant). Every other model
 * keeps the standard lattice and may still vanish here at 400 % (TODO(cull-400), by the user's choice).
 */
export const VANISH_EDGE_BLOCKS = LANDMARK_VIEW_EDGE_BLOCKS;

/** A side of the model the device protocol walks (round 25f `side.sh`): west (-x), north (-z), east (+x), south (+z). */
export type CardinalSide = 'W' | 'N' | 'E' | 'S';
/** The device protocol looks at the model's middle this many blocks over the feet (`/tp ... facing <cx> -40 <cz>` from y -60). */
export const CARDINAL_LOOK_UP_BLOCKS = 20;
/** The size of the shell-only pictures the visible share is counted on (a silhouette share; the reading is by eye). */
const VISIBLE_SHARE_SIZE = { width: 240, height: 135 } as const;

/** One walk-away distance as `vanishVerdict` reads it: how many of the model's shell actors draw (full or hull). */
export interface VanishRow { distance: number; shellDrawn: number; shellTotal: number }

/**
 * The first walk-away distance within `maxEdge` blocks of the model's edge at which NONE of its shell actors draws
 * (full or hull): the model has vanished whole while in plain sight. Undefined when it never does, or has no shell.
 */
export function vanishVerdict(rows: readonly VanishRow[], maxEdge = VANISH_EDGE_BLOCKS): VanishRow | undefined {
  return rows.find(r => r.shellTotal > 0 && r.shellDrawn === 0 && r.distance <= maxEdge);
}
const pt = (p: Vec3): Vec3 => ({ x: r2(p.x), y: r2(p.y), z: r2(p.z) });

/** Whether a pack has coaster cars (an entity declaring the coaster family). */
export function hasCoasterCars(pack: CraftmaticPack): boolean {
  for (const [path, data] of pack.pack.files) if (path.startsWith('entities/') && new TextDecoder().decode(data).includes(`"${packFamily(pack.namespace, COASTER_CAR_ROLE)}"`)) return true;
  return false;
}

/**
 * Whether the drawn camera eye is inside a drawn, opaque cube of the rider's own car or of another coaster entity, each
 * drawn as the client draws it: its drawn pose and its property-driven bones (pitch, roll, body offset, the hidden
 * posed rider) on the properties the client applies (quirk `property-ahead-of-position`). Only entities whose root
 * is within `reach` blocks of the eye are drawn. `otherClear` is the smallest rung of `EYE_CLEAR_LADDER` (blocks, a
 * cube round the eye) that another car's opaque cube reaches into, or Infinity: the camera grazing the car ahead
 * (COAST-06) is a near miss the point test cannot see. `aheadClear` / `behindClear` split it by the other car's train
 * rank against the rider's own (`HOP_TAGS.rank`, 0 the front car): ahead is a lower rank.
 */
export function eyeInsideCoasterCars(engine: InvariantContext['engine'] | StepContext['sim']['engine'], view: ClientView, appearance: AddonAppearance, player: SimEntity, namespace: string, reach = 6): { own: boolean; other: boolean; otherClear: number; aheadClear: number; behindClear: number } {
  const eye = view.drawn(player).eye, own = player.ridingOn;
  const around = (r: number) => ({ x0: eye.x - r, y0: eye.y - r, z0: eye.z - r, x1: eye.x + r, y1: eye.y + r, z1: eye.z + r });
  const probe = around(0.01);
  const out = { own: false, other: false, otherClear: Infinity, aheadClear: Infinity, behindClear: Infinity };
  const rankTag = retarget(namespace, HOP_TAGS.rank);
  const rankOf = (e: SimEntity | undefined): number => {
    for (const tag of e?.tags ?? []) if (tag.startsWith(rankTag)) return Number(tag.slice(rankTag.length));
    return NaN;
  };
  const ownRank = rankOf(own);
  for (const e of engine.loadedEntities(player.dimension)) {
    if (e === player || !hasRole(e, namespace, COASTER_CAR_ROLE)) continue;
    const entry = appearance.byType.get(e.typeId);
    if (!entry) continue;
    const p = view.drawnPose(e);
    const fromCamera = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
    if (fromCamera > reach * Math.max(1, p.scale)) continue;
    const poses = animatedPoses(appearance.animations?.get(e.typeId), view.drawnProperties(e), { distanceFromCamera: fromCamera, modelScale: p.scale });
    const boxes = drawnBoxes(entry, { x: p.x, y: p.y, z: p.z }, p.yaw, p.scale, 'near', poses).filter(d => !d.glass);
    const inside = boxes.some(d => drawnReaches(d, probe));
    if (inside) { if (e === own) out.own = true; else out.other = true; }
    if (e !== own) {
      for (const r of EYE_CLEAR_LADDER) {
        const q = around(r);
        if (!boxes.some(d => drawnReaches(d, q))) continue;
        out.otherClear = Math.min(out.otherClear, r);
        const rank = rankOf(e);
        if (rank < ownRank) out.aheadClear = Math.min(out.aheadClear, r);
        else if (rank > ownRank) out.behindClear = Math.min(out.behindClear, r);
        break;
      }
    }
  }
  return out;
}

/** The rungs (half-widths, blocks) `eyeInsideCoasterCars` measures another car's clearance from the eye on. */
export const EYE_CLEAR_LADDER: readonly number[] = [0.01, 0.1, 0.2, 0.3, 0.5, 0.75, 1];

/** Blocks from the eye within which a drawn pixel counts as covering the rider's view (the car's own body, close). */
export const NEAR_COVER_BLOCKS = 1;
/** The most of an animation frame the near cover may fill before it counts as blocked: 10303 on packs-38fb625a drew worst 0.35 with the body in step and 39 frames over 0.4 (worst 0.57) at the measured property lead 3.3, the device's picture (2026-10-19, `output/device-round-2026-10-19zs/offline/cover-old-lead*.txt`). */
export const VIEW_COVER_MAX_SHARE = 0.4;

/** The step handlers. `profile` names the client whose numbers the steps report (the client itself is attached by `prepare`, or here on first use). */
export function clientSteps(pack: CraftmaticPack, appearance: AddonAppearance, options: ClientStepOptions = {}, profile: ClientProfileName = 'pixel'): Record<string, StepHandler> {
  const client = (ctx: StepContext): ClientView => ClientView.of(ctx.sim.engine) ?? attachClient(ctx.sim, ctx.player, profile);
  const shotOf = (ctx: StepContext, name: string, size = { width: 480, height: 270 }): ClientShot => {
    const r = clientSnapshot(ctx.sim.engine, appearance, ctx.player, client(ctx), { ...size, uvFloor: options.uvFloor ?? 'v', lod: options.lod ?? true, paintHatch: !!options.paintHatch, ...(options.fovDeg ? { fovDeg: options.fovDeg } : {}) });
    return { name, width: r.width, height: r.height, rgb: r.rgb, metrics: r.metrics, camera: { mode: r.camera.mode, eye: pt(r.camera.eye), yaw: r2(r.camera.yaw), pitch: r2(r.camera.pitch), roll: r2(r.camera.roll) } };
  };
  const keep = (ctx: StepContext, key: 'snapshots' | 'frames', shot: ClientShot): void => { ctx.state[key] = [...((ctx.state[key] as ClientShot[] | undefined) ?? []), shot]; };
  /** Judge a picture's near hatch and dropped faces. */
  const judge = (ctx: StepContext, shot: ClientShot): void => {
    const m = shot.metrics;
    if (m.hatchNear.sameActor > 0) ctx.violate({ invariant: 'no-visible-hatch-near', message: `${shot.name}: ${m.hatchNear.sameActor} hatch pixel(s) within ${NEAR_BLOCKS} blocks inside one actor (${m.hatchPixels} in the picture, ${(100 * m.hatchShareOfImage).toFixed(2)} percent of its drawn pixels)`, evidence: { shot: shot.name, hatchNear: m.hatchNear, hatchPixels: m.hatchPixels, camera: shot.camera } });
    if (m.hatchNear.crossActor > 0) ctx.note(`${shot.name}: ${m.hatchNear.crossActor} cross-actor hatch pixel(s) within ${NEAR_BLOCKS} blocks (two placed actors sharing a plane: the placement's, reported as _render_fault_audit.ts counts them)`);
    if (m.droppedNearPixels > 0) ctx.violate({ invariant: 'no-dropped-face-in-view', message: `${shot.name}: ${m.droppedNearPixels} pixel(s) within ${NEAR_BLOCKS} blocks show a box-UV face the device drops (${(100 * m.droppedNearShare).toFixed(2)} percent of the near silhouette)`, evidence: { shot: shot.name, droppedNearPixels: m.droppedNearPixels, droppedNearShare: m.droppedNearShare, camera: shot.camera } });
    const disagree = m.entities.filter(e => e.cullDisagree);
    if (disagree.length) ctx.note(`${shot.name}: ${disagree.length} actor(s) culled by the 3-D camera-to-root distance but not horizontally (the horizontal verdict is the device's, Pixel 25f), or the reverse: ${disagree.slice(0, 4).map(e => `${bareName(e.typeId)} 3-D ${r2(e.dist3d)} / horizontal ${r2(e.distHorizontal)} vs cull ${r2(e.cullBlocks)}`).join('; ')}`);
  };
  /** A scripted vehicle's camera config in `scripts/vehicle-camera.js`: the cockpit eye and the runtime's cockpit lag. */
  const cameraCfg = (typeId: string, device?: { graphicsMode: string; maxRenderDistance: number }): { eye?: [number, number, number]; cockpitLag: number; cameraFirst: boolean } | undefined => {
    const text = packText(pack.pack, 'scripts/vehicle-camera.js');
    const at = text ? text.indexOf('({"vehicles":') : -1;
    if (!text || at < 0) return undefined;
    const cfg = extractJsonAfter(text.slice(at), '(') as { vehicles?: Array<{ typeId?: string; eye?: [number, number, number] }>; freeLook?: { COCKPIT_TICK_LAG?: number }; cockpitClientLags?: CockpitClientLag[] } | undefined;
    const v = cfg?.vehicles?.find(c => c.typeId === typeId);
    if (!v) return undefined;
    // The camera runtime reads the vehicle's pose when IT runs: imported before vehicles.js in main.js it reads the
    // pose before this tick's move (one more tick of lag on the server's clock; the course's `cameraFirst`).
    const main = packText(pack.pack, 'scripts/main.js') ?? '';
    const camAt = main.indexOf('vehicle-camera.js'), moveAt = main.indexOf('vehicles.js');
    // The lag the runtime picks for this client (`cockpitClientLags`, A-14); a pack without the table, its one lag.
    const fallback = Number(cfg?.freeLook?.COCKPIT_TICK_LAG ?? 3);
    const cockpitLag = device ? cockpitLagFor(device.graphicsMode, device.maxRenderDistance, cfg?.cockpitClientLags, fallback) : fallback;
    return { ...(v.eye ? { eye: v.eye } : {}), cockpitLag, cameraFirst: camAt >= 0 && moveAt >= 0 && camAt < moveAt };
  };

  return {
    /** The picture the phone shows: from where the child placed, looking at the model's centre (or from here: `{ here: true }`); `{ name, width, height }`. */
    async snapshot(step: AnyStep, ctx: StepContext) {
      const placed = placedOf(ctx);
      if (!step['here']) {
        const start = ctx.state['craftmatic.start'] as Vec3 | undefined;
        if (start) teleport(ctx.sim.host, ctx.player, start);
        lookAt(ctx.player, { x: (placed.from.x + placed.to.x + 1) / 2, y: (placed.from.y + placed.to.y) / 2, z: (placed.from.z + placed.to.z + 1) / 2 });
        await ctx.run(1);
      }
      const shot = shotOf(ctx, String(step['name'] ?? 'shot'), { width: Number(step['width'] ?? 480), height: Number(step['height'] ?? 270) });
      keep(ctx, 'snapshots', shot);
      judge(ctx, shot);
      const m = shot.metrics;
      ctx.note(`${shot.name} (client ${client(ctx).profile.name}): ${m.drawnPixels} drawn px, hatch ${m.hatchPixels} (near same-actor ${m.hatchNear.sameActor}, cross ${m.hatchNear.crossActor}), dropped near ${m.droppedNearPixels}, translucent ${m.translucentPixels}; actors full ${m.entities.filter(e => e.state === 'full').length} / hull ${m.entities.filter(e => e.state === 'hull').length} / gone ${m.entities.filter(e => e.state === 'gone').length}`);
    },

    /**
     * Board the nearest coaster car (a hold: the vanilla rideable mounts on the interact) and ride `laps` laps
     * (default 3) with the client invariants running; `{ laps, maxTicks, frames, car }`. `car` boards the car of that
     * rank from the train's front (its `HOP_TAGS.rank` tag, 0 = the front car): cars 2-3 stuttered on the device. A lap is a return to within 3
     * blocks of the boarding point after the car has been 15 blocks away.
     */
    async rideCoasterCamera(step: AnyStep, ctx: StepContext) {
      const laps = Number(step['laps'] ?? 3), maxTicks = Number(step['maxTicks'] ?? 9000);
      const frames = step['frames'] !== undefined ? !!step['frames'] : !!options.frames;
      const rank = step['car'] !== undefined ? Number(step['car']) : undefined;
      const rankTag = retarget(pack.namespace, HOP_TAGS.rank);
      const sel = { family: packFamily(pack.namespace, COASTER_CAR_ROLE), where: (e: SimEntity) => !!e.rideable() && !e.riderList().length && (rank === undefined || e.tags.has(`${rankTag}${rank}`)), label: rank === undefined ? 'a coaster car' : `coaster car ${rank + 1} from the front` };
      const car = ctx.find(sel);
      // A car asked for by rank must exist: a ride of no car would pass every camera invariant.
      if (!car && rank !== undefined) throw new Error(`no empty ${sel.label} (no car tagged ${rankTag}${rank})`);
      if (!car) { ctx.note('no empty coaster car to board'); return; }
      if (rank !== undefined) ctx.note(`boarded ${sel.label} (${car.typeId})`);
      await CORE_HANDLERS['hold']!({ kind: 'hold', target: sel, label: 'board the coaster' }, ctx);
      if (ctx.player.ridingOn !== car) { ctx.violate({ invariant: 'tap-boards-ride', message: `a hold on ${car.typeId} did not seat the child`, evidence: { car: car.typeId, at: pt(car.location) } }); return; }
      const view = client(ctx);
      const trace = new CameraTrace(view, ctx.player);
      const start = { ...car.location };
      let away = false, lapsDone = 0, t = 0;
      // Frames the drawn eye spends inside a car's bodywork, by camera mode (Saga 30zs: its own car's, through the loops).
      const inside = { own: new Map<string, number>(), other: new Map<string, number>() };
      const insideTicks: number[] = [];
      // Frames per clearance rung from the eye to another car (`EYE_CLEAR_LADDER`), by camera mode, and the ticks under 0.3.
      const clearFrames = new Map<string, number>();
      const closeTicks: number[] = [];
      const nearShares: number[] = [];
      const worstNear = { share: 0, tick: -1 };
      for (; t < maxTicks && ctx.player.ridingOn === car && lapsDone < laps; t++) {
        await ctx.run(1);
        const row = trace.sample();
        const hit = eyeInsideCoasterCars(ctx.sim.engine, view, appearance, ctx.player, pack.namespace);
        // How much of an animation frame is drawn within NEAR_COVER_BLOCKS of the eye: the car's own body pushed over
        // the camera (Pixel 30zs: the dark-navy slab across the loops) covers most of it; the seat view only its foot.
        if (row.mode === 'animation') {
          const small = clientSnapshot(ctx.sim.engine, appearance, ctx.player, view, { width: 96, height: 54, uvFloor: options.uvFloor ?? 'v', lod: options.lod ?? true });
          let near = 0;
          for (let k = 0; k < small.depth.length; k++) if (small.depth[k]! < NEAR_COVER_BLOCKS) near++;
          const share = near / small.depth.length;
          nearShares.push(share);
          if (share > worstNear.share) { worstNear.share = share; worstNear.tick = t; }
        }
        if (hit.own) { inside.own.set(row.mode, (inside.own.get(row.mode) ?? 0) + 1); insideTicks.push(t); }
        if (hit.other) inside.other.set(row.mode, (inside.other.get(row.mode) ?? 0) + 1);
        for (const [side, r] of [['ahead', hit.aheadClear], ['behind', hit.behindClear]] as const) {
          if (!Number.isFinite(r)) continue;
          const key = `${row.mode}:${side}<=${r}`;
          clearFrames.set(key, (clearFrames.get(key) ?? 0) + 1);
        }
        if (hit.otherClear <= 0.3) closeTicks.push(t);
        const d = Math.hypot(car.location.x - start.x, car.location.y - start.y, car.location.z - start.z);
        if (d > 15) away = true;
        else if (away && d < 3) { away = false; lapsDone++; ctx.note(`lap ${lapsDone} at tick ${ctx.sim.engine.tick}`); }
        if (frames && trace.interesting(row)) keep(ctx, 'frames', shotOf(ctx, `lap${lapsDone + 1}-t${String(t).padStart(5, '0')}-${row.mode}`, FRAME_SIZE));
      }
      const s = trace.summary(SEAT_SPEED_FLOOR);
      const eyeInOwnCar = Object.fromEntries(inside.own), eyeInOtherCar = Object.fromEntries(inside.other);
      const meanNear = nearShares.length ? nearShares.reduce((a, b) => a + b, 0) / nearShares.length : 0;
      const coveredFrames = nearShares.filter(v => v > VIEW_COVER_MAX_SHARE).length;
      const viewCover = { frames: nearShares.length, mean: r2(meanNear), worst: r2(worstNear.share), worstAt: worstNear.tick, over: coveredFrames };
      const eyeClearOther = Object.fromEntries([...clearFrames].sort(([a], [b]) => a.localeCompare(b)));
      const out = { profile: view.profile.name, entityLagTicks: view.profile.entityLagTicks, propertyLeadTicks: view.profile.propertyLeadTicks, laps: lapsDone, ...s, ridden: t, car: car.typeId, stillRiding: ctx.player.ridingOn === car, eyeInOwnCar, eyeInOtherCar, eyeClearOther, closeTicks, viewCover };
      const count = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
      if (coveredFrames) ctx.violate({ invariant: 'coaster-view-clear', message: `${coveredFrames} animation frame(s) draw more than ${VIEW_COVER_MAX_SHARE} of the view within ${NEAR_COVER_BLOCKS} block of the eye (worst ${r2(worstNear.share)} at ride tick ${worstNear.tick}): the car's own body over the camera (Pixel/Saga round 30zs, the loops)`, evidence: viewCover });
      ctx.note(`view cover within ${NEAR_COVER_BLOCKS} block of the eye through the animations (client ${view.profile.name}, property lead ${view.profile.propertyLeadTicks}): ${nearShares.length} frame(s), mean ${r2(meanNear)}, worst ${r2(worstNear.share)} at ride tick ${worstNear.tick}, ${coveredFrames} over ${VIEW_COVER_MAX_SHARE}`);
      ctx.note(`eye inside bodywork (client ${view.profile.name}, property lead ${view.profile.propertyLeadTicks}): own car ${count(eyeInOwnCar)} frame(s) ${JSON.stringify(eyeInOwnCar)}, another car ${count(eyeInOtherCar)} ${JSON.stringify(eyeInOtherCar)}${insideTicks.length ? `; own-car ticks ${insideTicks.slice(0, 12).join(',')}${insideTicks.length > 12 ? '...' : ''}` : ''}`);
      // Two notes: the CLI prints a note's first 400 characters, and the rung table alone can fill them.
      ctx.note(`eye within 0.3 block of another car (client ${view.profile.name}): ${closeTicks.length} frame(s)${closeTicks.length ? ` at ride ticks ${closeTicks.slice(0, 40).join(',')}${closeTicks.length > 40 ? '...' : ''}` : ''}`);
      ctx.note(`eye clearance to another car (client ${view.profile.name}): frames per mode and rung ${JSON.stringify(eyeClearOther)}`);
      ctx.state['coasterCamera'] = out;
      ctx.state['cameraTrace'] = trace.rows.map(r => ({ ...r, ...(r.lead !== undefined ? { lead: r2(r.lead) } : {}), ...(r.speed !== undefined ? { speed: r2(r.speed) } : {}), turnDeg: r2(r.turnDeg), jumpBlocks: r2(r.jumpBlocks), pitch: r2(r.pitch), yaw: r2(r.yaw) }));
      ctx.note(`coaster camera (client ${view.profile.name}, entity lag ${view.profile.entityLagTicks}): ${lapsDone} lap(s) in ${t} ticks, ${s.animations} inversion animation(s); worst turn ${r2(s.worstTurnDeg)} deg/frame, worst eye jump ${r2(s.worstJumpBlocks)} blocks, worst seat lead ${r2(s.worstLead)} blocks at tick ${s.worstLeadAt}, own-view frames while riding ${s.ownFrames}`);
      if (lapsDone < laps) ctx.note(`only ${lapsDone} of ${laps} laps in ${t} ticks${ctx.player.ridingOn === car ? '' : ' (the child is no longer aboard)'}`);
    },

    /**
     * The cockpit view at full speed, judged from the DRAWN pose: the vehicle spawned on the flat world and driven
     * forward in hotbar slot 9; each tick the drawn camera against the cockpit eye on the vehicle's DRAWN pose,
     * along the heading; `{ type }`. Replaces the course's target-arithmetic `cockpitEye` when the client runs.
     */
    async cockpitEye(step: AnyStep, ctx: StepContext) {
      const typeId = String(step['type']);
      const view = client(ctx);
      const cfg = cameraCfg(typeId, view.profile.device);
      if (!cfg?.eye) { ctx.note(`${typeId}: no cockpit eye in vehicle-camera.js (the cockpit camera stands at the rider's head)`); return; }
      // The course's `board`: a low car's seated rider has its feet under the road, judged by the vehicle's own band there.
      ctx.quiet(['player-not-in-solid', 'nothing-below-ground']);
      const v = ctx.sim.engine.spawnEntity(typeId, 'overworld', { x: 60.5, y: FLAT_GROUND_Y, z: -400.5 });
      v.rotation = { x: 0, y: -90 };
      await ctx.run(2);
      const r = v.addRider(ctx.player, ctx.sim.engine.tick);
      if (!r.ok) throw new Error(`could not seat the child on ${typeId}: ${r.why}`);
      ctx.player.rotation = { x: 0, y: -90 };
      await ctx.run(2);
      ctx.sim.host.playerState(ctx.player).selectedSlot = COCKPIT_SLOT;
      const eye = cfg.eye;
      let worst = 0, worstAt: Record<string, number> = {}, top = 0;
      const frames = step['frames'] !== undefined ? !!step['frames'] : !!options.frames;
      for (let t = 0; t < COCKPIT_DRIVE_TICKS; t++) {
        ctx.sim.controls.set(ctx.player.id, { forward: 1, strafe: 0, jump: false });
        await ctx.run(1);
        const camera = view.drawn(ctx.player);
        if (camera.mode === 'own') continue;
        // The cockpit eye on the DRAWN vehicle (its pose on the client), in the seat frame turned by the drawn yaw.
        const dp = view.drawnPose(v);
        const o = rotateYaw({ x: eye[0] * dp.scale, y: eye[1] * dp.scale, z: eye[2] * dp.scale }, dp.yaw);
        const drawnEye = { x: dp.x + o.x, y: dp.y + o.y, z: dp.z + o.z };
        const vel = view.drawnVelocity(v), speed = Math.hypot(vel.x, vel.y, vel.z) * 20;
        top = Math.max(top, speed);
        const yaw = dp.yaw * Math.PI / 180, fx = -Math.sin(yaw), fz = Math.cos(yaw);
        const lead = (camera.eye.x - drawnEye.x) * fx + (camera.eye.z - drawnEye.z) * fz;
        if (speed >= SEAT_SPEED_FLOOR && Math.abs(lead) > Math.abs(worst)) { worst = lead; worstAt = { t, speed: r2(speed), lead: r2(lead) }; }
        if (frames && t % 10 === 9) keep(ctx, 'frames', shotOf(ctx, `${bareName(typeId)}-cockpit-t${String(t).padStart(3, '0')}`, FRAME_SIZE));
      }
      ctx.sim.controls.set(ctx.player.id, { forward: 0, strafe: 0, jump: false });
      // The brackets re-derived: the lead this client would draw at the top speed for each candidate camera lag
      // (the pack's own first), with the camera-first order's extra tick and the ease's own 2 (quirk `camera-ease-lag`).
      const lags = options.lags ?? [cfg.cockpitLag, 1.5, 3, 4];
      const perLag = Object.fromEntries([...new Set(lags)].map(L => [String(L), r2(drawnCameraLead(top, L + (cfg.cameraFirst ? 1 : 0), 0.1, view.profile))]));
      const out = { profile: view.profile.name, entityLagTicks: view.profile.entityLagTicks, cockpitLag: cfg.cockpitLag, cameraFirst: cfg.cameraFirst, topSpeed: r2(top), worstLead: r2(worst), at: worstAt, predictedLeadPerLag: perLag };
      ctx.state['cockpitEye'] = { ...((ctx.state['cockpitEye'] as Record<string, unknown> | undefined) ?? {}), [typeId]: out };
      ctx.note(`${typeId} cockpit eye (DRAWN, client ${view.profile.name} lag ${view.profile.entityLagTicks}, camera lag ${cfg.cockpitLag}${cfg.cameraFirst ? ' +1 camera-first' : ''}) at up to ${out.topSpeed} blocks/s: worst ${out.worstLead} blocks ${worst >= 0 ? 'ahead of' : 'behind'} the drawn seat; predicted lead per camera lag at that speed: ${Object.entries(perLag).map(([L, l]) => `${L} -> ${l}`).join(', ')}`);
      if (Math.abs(worst) > SEAT_EYE_SLACK) ctx.violate({ invariant: 'cockpit-eye-on-seat', message: `${typeId}: the cockpit camera is DRAWN ${out.worstLead} blocks ${worst >= 0 ? 'AHEAD of' : 'behind'} the drawn seat at ${worstAt['speed']} blocks/s on the ${view.profile.name} client (entity lag ${view.profile.entityLagTicks}, camera lag ${cfg.cockpitLag}${cfg.cameraFirst ? ' + 1' : ''}, ease 2)`, evidence: out });
      ctx.sim.host.playerState(ctx.player).selectedSlot = 0;
      v.removeRider(ctx.player);
      ctx.sim.engine.removeEntity(v);
      await ctx.run(2);
    },

    /**
     * Pictures from `from` to `to` blocks (every `step`) away from the placed model's centre, the child standing on
     * the ground, looking at it: each actor's full / hull / gone state from the drawn camera; `{ from, to, step }`.
     * `bearings` (default 1) walks that many directions round the model, the first the low-x / low-z CORNER diagonal
     * (as before), the others evenly spaced from it, each from where its ray leaves the model's footprint.
     * `cardinal: true` walks instead the device protocol's four sides (round 25f `side.sh`): W, N, E, S, each on the
     * line through the grid's middle (pinned corner + half the extent, rounded down), `d` blocks off that edge at a
     * block's centre (an integer `/tp`), looking at the middle 20 blocks over the feet.
     * Each row counts the shell's CUBES drawn (`shellCubeShare`: of the whole pack, the far side's included, so it
     * reads ~50 percent from one side when every visible cube is drawn) and the share of the model's VISIBLE
     * silhouette drawn (`visibleShare`: shell pixels with the cull / without it, from the same camera - what a
     * device reading by eye measures), with `visibleBand` the same share at the low and high ends of the device's
     * measured ceiling spread (`ACTOR_DRAW_CEILING_SPREAD_BLOCKS`). Round 25f: the predictions quoted to the device were
     * cube shares (20-50 percent where the Pixel drew the model whole), the sim's pessimism (COL-03).
     */
    async walkAway(step: AnyStep, ctx: StepContext) {
      const from = Number(step['from'] ?? 40), to = Number(step['to'] ?? 120), stride = Math.max(1, Number(step['step'] ?? 10));
      const bearings = Math.max(1, Math.floor(Number(step['bearings'] ?? 1)));
      const cardinal = step['cardinal'] === true;
      const placed = placedOf(ctx);
      const centre = { x: (placed.from.x + placed.to.x + 1) / 2, y: (placed.from.y + placed.to.y) / 2, z: (placed.from.z + placed.to.z + 1) / 2 };
      const halfX = (placed.to.x + 1 - placed.from.x) / 2, halfZ = (placed.to.z + 1 - placed.from.z) / 2;
      const half = Math.hypot(halfX * 2, halfZ * 2) / 2;
      const isShell = (e: SnapshotEntity): boolean => /_shell(_|$)/.test(e.typeId);
      const cubesOf = (e: SnapshotEntity): number => appearance.byType.get(e.typeId)?.cubeCount ?? 0;
      // Every shell cube the pack draws (each chunk type is placed once): an unloaded chunk counts as not drawn.
      const packShellCubes = [...appearance.byType.values()].filter(t => /_shell(_|$)/.test(t.typeId)).reduce((n, t) => n + t.cubeCount, 0);
      type Row = { bearing: number; side?: CardinalSide; distance: number; full: number; hull: number; gone: number; disagree: number; shellCubes: number; shellCubesDrawn: number; visibleShare: number; visibleBand: [number, number]; entities: SnapshotEntity[] };
      const rows: Row[] = [];
      const hulls = new Map<string, { lodDistance: number; cullBlocks: number; seenHull: boolean }>();
      // The walk's lines: bearings round the centre, or the device protocol's four sides.
      type Line = { bearingDeg: number; side?: CardinalSide; feet: (d: number) => Vec3; look: (feet: Vec3) => Vec3 };
      const lines: Line[] = [];
      if (cardinal) {
        const w = placed.to.x + 1 - placed.from.x, l = placed.to.z + 1 - placed.from.z;
        const mx = placed.from.x + Math.floor(w / 2), mz = placed.from.z + Math.floor(l / 2);
        const at = (x: number, z: number): Vec3 => ({ x: x + 0.5, y: placed.from.y, z: z + 0.5 });
        const look = (feet: Vec3): Vec3 => ({ x: mx, y: feet.y + CARDINAL_LOOK_UP_BLOCKS, z: mz });
        lines.push({ bearingDeg: 180, side: 'W', feet: d => at(placed.from.x - d, mz), look }, { bearingDeg: 270, side: 'N', feet: d => at(mx, placed.from.z - d), look },
          { bearingDeg: 0, side: 'E', feet: d => at(placed.from.x + w + d, mz), look }, { bearingDeg: 90, side: 'S', feet: d => at(mx, placed.from.z + l + d), look });
      } else {
        for (let b = 0; b < bearings; b++) {
          // Bearing 0 is the low-x / low-z corner diagonal, `half` (the footprint's half diagonal) from the centre.
          const a = Math.PI * 5 / 4 + b * 2 * Math.PI / bearings;
          const u = b === 0 ? { x: -Math.SQRT1_2, z: -Math.SQRT1_2 } : { x: Math.cos(a), z: Math.sin(a) };
          const edge = b === 0 ? half : Math.min(Math.abs(u.x) > 1e-9 ? halfX / Math.abs(u.x) : Infinity, Math.abs(u.z) > 1e-9 ? halfZ / Math.abs(u.z) : Infinity);
          // `d` is the distance from the model's edge, as a child walks it; the camera-to-root distances are per actor.
          lines.push({ bearingDeg: Math.round(((a * 180 / Math.PI) % 360 + 360) % 360), feet: d => ({ x: centre.x + u.x * (edge + d), y: placed.from.y, z: centre.z + u.z * (edge + d) }), look: feet => ({ x: centre.x, y: feet.y + PLAYER_EYE_HEIGHT, z: centre.z }) });
        }
      }
      const many = cardinal || bearings > 1;
      // The visible share: the shell's drawn pixels under a ceiling over its pixels with none, from this camera.
      const shellPixels = (ceilingBlocks: number): number => clientSnapshot(ctx.sim.engine, appearance, ctx.player, client(ctx), { ...VISIBLE_SHARE_SIZE, uvFloor: options.uvFloor ?? 'v', lod: options.lod ?? true, ceilingBlocks, include: id => /_shell(_|$)/.test(id), ...(options.fovDeg ? { fovDeg: options.fovDeg } : {}) }).metrics.drawnPixels;
      for (const line of lines) {
        const { bearingDeg } = line;
        for (let d = from; d <= to + 1e-9; d += stride) {
          const feet = line.feet(d);
          teleport(ctx.sim.host, ctx.player, feet);
          ctx.player.onGround = true;
          lookAt(ctx.player, line.look(feet));
          await ctx.run(1);
          const shot = shotOf(ctx, `walk-away-${line.side ? `${line.side}-` : bearings > 1 ? `b${String(bearingDeg).padStart(3, '0')}-` : ''}${String(Math.round(d)).padStart(3, '0')}`);
          keep(ctx, 'frames', shot);
          const all = shellPixels(Infinity);
          const of = (ceiling?: number): number => (all ? r2(shellPixels(ceiling ?? ACTOR_DRAW_CEILING_BLOCKS) / all) : 0);
          const visibleShare = of(), visibleBand: [number, number] = [of(ACTOR_DRAW_CEILING_SPREAD_BLOCKS.low), of(ACTOR_DRAW_CEILING_SPREAD_BLOCKS.high)];
          const m = shot.metrics;
          for (const e of m.entities) {
            if (e.lodDistance === undefined) continue;
            const h = hulls.get(e.id) ?? { lodDistance: e.lodDistance, cullBlocks: e.cullBlocks, seenHull: false };
            if (e.state === 'hull') h.seenHull = true;
            hulls.set(e.id, h);
          }
          const shells = m.entities.filter(isShell);
          rows.push({ bearing: bearingDeg, ...(line.side ? { side: line.side } : {}), distance: d, full: m.entities.filter(e => e.state === 'full').length, hull: m.entities.filter(e => e.state === 'hull').length, gone: m.entities.filter(e => e.state === 'gone').length, disagree: m.entities.filter(e => e.cullDisagree).length,
            shellCubes: packShellCubes, shellCubesDrawn: shells.filter(e => e.state !== 'gone').reduce((n, e) => n + cubesOf(e), 0), visibleShare, visibleBand, entities: m.entities });
        }
      }
      const share = (r: Row): number => (r.shellCubes ? r2(r.shellCubesDrawn / r.shellCubes) : 0);
      ctx.state['walkAway'] = rows.map(r => ({ ...(many ? { bearing: r.bearing } : {}), ...(r.side ? { side: r.side } : {}), distance: r.distance, full: r.full, hull: r.hull, gone: r.gone, disagree: r.disagree, shellCubeShare: share(r), visibleShare: r.visibleShare, visibleBand: r.visibleBand }));
      // The model's own shell may not vanish whole while the child stands within sight of it (round 24a, 21065 at 400 %),
      // from any bearing walked.
      for (const bearing of [...new Set(rows.map(r => r.bearing))]) {
        const mine = rows.filter(r => r.bearing === bearing);
        const vanished = vanishVerdict(mine.map(r => ({ distance: r.distance, shellDrawn: r.entities.filter(e => isShell(e) && e.state !== 'gone').length, shellTotal: r.entities.filter(isShell).length })));
        if (vanished) ctx.violate({ invariant: 'model-vanishes', message: `from ${vanished.distance} blocks off its edge${many ? ` (bearing ${bearing} degrees)` : ''} none of the model's ${vanished.shellTotal} shell actors draws (each root past the actor draw ceiling): the model has vanished whole within ${VANISH_EDGE_BLOCKS} blocks`, evidence: { ...vanished, ...(many ? { bearing } : {}) } });
      }
      // A hull is planned to be seen for a chunk of travel before its actor culls (bedrock-lod-hull.ts); a switch at or
      // past the REALISED cull (the box times the size) is a hull that never draws.
      for (const [id, h] of hulls) {
        if (h.lodDistance >= h.cullBlocks) ctx.violate({ invariant: 'lod-switch-under-cull', message: `${id}: the LOD hull switches at ${h.lodDistance} blocks but the actor culls at ${r2(h.cullBlocks)} (realised box): the hull is never drawn`, evidence: { id, lodDistance: h.lodDistance, cullBlocks: h.cullBlocks } });
      }
      const never = [...hulls].filter(([, h]) => !h.seenHull && h.lodDistance < h.cullBlocks).length;
      ctx.note(`walk-away ${from}..${to} by ${stride} (client ${client(ctx).profile.name}): ${rows.map(r => `${r.side ? `${r.side} ` : bearings > 1 ? `b${r.bearing} ` : ''}${r.distance}: ${r.full}/${r.hull}/${r.gone}${r.disagree ? ` (${r.disagree} cull 3-D/horizontal disagree)` : ''}${r.shellCubes ? ` visible ${Math.round(r.visibleShare * 100)} percent (${Math.round(r.visibleBand[0] * 100)}-${Math.round(r.visibleBand[1] * 100)}), cubes ${Math.round(share(r) * 100)} percent` : ''}`).join('; ')} (full/hull/gone; visible = share of the model's silhouette drawn, the band at the device's ceiling spread; cubes = of the whole pack, far side included); ${hulls.size} actor(s) with a hull${never ? `, ${never} whose hull the walk never reached (switch under the cull, but past ${to} blocks from the edge)` : ''}`);
    },
  };
}

/** The `coaster-camera` scenario of a pack (none when it has no coaster cars): place, ride 3 laps with frames, Undo. */
export function coasterCameraScenarios(pack: CraftmaticPack, profile: ClientProfileName, laps = 3, cars?: readonly number[]): Scenario[] {
  if (!hasCoasterCars(pack)) return [];
  // `cars`: one scenario per car rank from the front (0 = the front car); without it, the nearest car.
  return (cars?.length ? cars : [undefined]).map(car => {
    const steps: Step[] = [{ kind: 'place', size: 100, rotation: 0 }, { kind: 'wait', ticks: 40 }, { kind: 'rideCoasterCamera', laps, frames: true, ...(car !== undefined ? { car } : {}) }, { kind: 'undo' }];
    return {
      name: `coaster-camera-${profile}${car !== undefined ? `-car${car + 1}` : ''}`,
      description: `Ride the coaster ${laps} laps${car !== undefined ? ` in car ${car + 1} from the front` : ''} watching the DRAWN camera on the ${profile} client: continuous frame to frame, on the drawn seat, never the rider's own view (COAST-06).`,
      steps, allowLines: [...CRAFTMATIC_ALLOWED_LINES], yieldingLines: [...CRAFTMATIC_YIELDING_LINES],
    };
  });
}

/**
 * The `walk-away` scenario: place at `size`, walk from `from` to `to` blocks off the model's edge (COL-03 / FID-03);
 * `options.cardinal` walks the device protocol's four sides instead of the bearings.
 */
export function walkAwayScenarios(pack: CraftmaticPack, size: number, from: number, to: number, stride = 10, bearings = 1, options: { cardinal?: boolean } = {}): Scenario[] {
  if (!pack.placement.sizes.includes(size)) return [];
  const cardinal = !!options.cardinal;
  return [{
    name: `walk-away-${size}${cardinal ? '-sides' : ''}`,
    description: `Place at ${size} percent and look back from ${from} to ${to} blocks off the edge${cardinal ? ' from the middle of each side (W, N, E, S)' : bearings > 1 ? ` on ${bearings} bearings` : ''}: each actor full / hull / gone from the drawn camera, and the share of the visible model drawn.`,
    steps: [{ kind: 'place', size, rotation: 0 }, { kind: 'wait', ticks: 40 }, { kind: 'walkAway', from, to, step: stride, ...(cardinal ? { cardinal: true } : bearings > 1 ? { bearings } : {}) }, { kind: 'undo' }],
    allowLines: [...CRAFTMATIC_ALLOWED_LINES], yieldingLines: [...CRAFTMATIC_YIELDING_LINES],
  }];
}

/** The realised cull of an entity type at a wand size (for a report row): the 100 % box times the size. */
export function realisedCullBlocks(box: { width: number; height: number } | undefined, sizePct: number): number {
  const k = sizePct / 100;
  return entityRenderCullBlocks(box ? { width: box.width * k, height: box.height * k } : undefined);
}
