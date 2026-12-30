/**
 * What a child does with a placed craftmatic model, as scenario steps with
 * their own checks: ride a slide and a lift, drive a vehicle, summon and fly
 * a mount, walk through the doorways, and let the figures live. Each step
 * finds its targets from the pack's facts, acts through the core steps (tap,
 * hold, walk, drive) and checks what a child would notice:
 *
 *   tap-boards-ride        a tap on a ride's seat or car seats the player;
 *   slide-rides-in-chute   a slide carries its rider in the chute, not on a rim;
 *   lift-car-in-model      a lift's car stays inside the model's box;
 *   funfair-seats-on-paths every seat of a drop tower or sky swing runs its own path, up to its own top;
 *   funfair-rider-aboard   every rider stays on their own seat the whole trip (a 100-block fall is nobody's choice);
 *   funfair-g-limit        the load on a rider stays inside the ride's documented limits (the drop's brake, the swing's lateral g);
 *   funfair-own-view       the rider keeps their own first person (no script camera is set on a funfair ride);
 *   rider-set-down         at a ride's end the rider stands free on a floor;
 *   driver-sees-ahead      a driver's eye sees out: the horizon ahead and
 *                          either side (`driverSeesOut` of `cockpit-seat.ts`,
 *                          the rule every compiled seat is placed by, over the
 *                          DRAWN geometry);
 *   mount-summoned         a tap on a flyer's companion puts the player on a mount;
 *   doorway-line           the device's straight walk through a doorway, from
 *                          both sides and every leaf column; a fall or a stop is
 *                          ATTRIBUTED: the model's (nothing drawn where the
 *                          player needed a floor, or drawn geometry where it hit
 *                          its head) or the pack's (colliders that disagree with
 *                          what the model draws);
 *   figures-stay           a figure stays inside the model's box;
 *   creature-walks         a brick-built creature (FIG-09, family `craftmatic_creature`) walks: it covers ground
 *                          over the figures' life, not a stand-in that never moves;
 *   creature-grounded      and it walks ON something: at every sample its collision box is clear of every solid
 *                          and a floor lies under its feet (within a step), never inside a wall or over a drop.
 */

import type { AnyStep, StepContext, StepHandler } from '../../scenario/types.js';
import { APPROACH_KEY, CORE_HANDLERS, FOOTING_KEY, FOOT_ORIGIN_KEY, findEntity, unloadedMatches } from '../../scenario/runner.js';
import { lookAngles, rotateYaw, type Box, type Vec3 } from '../../core/vec.js';
import type { SimEntity } from '../../entity/entity.js';
import { teleport } from '../../script-host/facades.js';
import { approachSpots, findApproach, floorBelow, standsAt, type ApproachSpot } from '../../scenario/approach.js';
import { lookAt, pick } from '../../input/touch.js';
import { ixKeys, nsId } from './namespace.js';
import { JUMP_PEAK, STEP_HEIGHT } from '../../physics/body.js';
import { LINE_MIN_OUT, LINE_OUT, doorwayGeometry, jumpHelps } from '../../../engine/interactive-walk.js';
import type { AddonAppearance } from './appearance.js';
import type { VoxelWorld } from '../../world/voxel-world.js';
import { driverViewWorld, drawnReaches, drawnTopOver, entityDrawn, type DrawnBox } from './drawn.js';
import { modelToWorld, vehicleCameraEntry, type CraftmaticPack, type PlacementFacts, type Placed } from './pack-facts.js';
import { cockpitCamera } from '../../../engine/vehicle-free-look.js';
import { collisionScaleAudit, describeBoxRow, describeDrift, describePlace, describeSeatRow, seatOnDrawn, seatOnTop, seatScaleAudit, seatScaleDrift, seats100 } from './seat-scale.js';
import { COLLIDER_KIT } from '../../../engine/collider-form.js';
import { PLACED_KEY } from './wand.js';
import { colliderSourceCells, treadBlocksFor } from '../../../engine/bedrock-placement-pack.js';
import { relayRounding, type QuarterTurn } from '../../../engine/bedrock-collider-scale.js';
import { CREATURE_FAMILY } from '../../../engine/creature-rig.js';

const r3 = (v: number): number => Math.round(v * 1000) / 1000;
const pt = (p: Vec3): Vec3 => ({ x: r3(p.x), y: r3(p.y), z: r3(p.z) });

/** `figuresLive` judges a creature's walk over at least this many ticks (a minute), and wants at least a block of it. */
const CREATURE_WALK_MIN_TICKS = 1200, CREATURE_WALK_MIN_BLOCKS = 1;

/** Ticks a child waits for a moving target (a flyer's companion on its orbit) to come within reach: two minutes. */
const REACH_WAIT_TICKS = 2400;

/**
 * Wait, as a child would, until some standing spot reaches `target` (a flyer's companion swoops low once a lap,
 * `FLYER.ORBIT_SWOOP_SHARE`); notes how long it took, or that it never came within reach (the tap then reports it).
 */
async function untilReachable(ctx: StepContext, target: SimEntity): Promise<void> {
  for (let t = 0; t < REACH_WAIT_TICKS; t += 10) {
    if (findApproach(ctx.sim.engine, ctx.player, target)) { if (t) ctx.note(`${target.typeId}: came within reach after ${t} ticks`); return; }
    await ctx.run(10);
  }
  ctx.note(`${target.typeId}: never within reach in ${REACH_WAIT_TICKS} ticks`);
}

/** The placement the wand made in this scenario (a step before must have placed). */
export function placedOf(ctx: StepContext): Placed {
  const p = ctx.state[PLACED_KEY] as Placed | undefined;
  if (!p) throw new Error('no placement: a `place` step must come first');
  return p;
}

/** How far (blocks at 100 %) past the model's footprint a living figure may stand before `figures-stay` fails it. */
export const FIGURE_STAY_MARGIN = 2;

/**
 * The world box (x/z; inclusive of a block's far side) `figures-stay` keeps a figure in: the MODEL's footprint -
 * the x/z extent of the collider cells the pack ships, else the grid less its margin - grown by
 * `FIGURE_STAY_MARGIN` blocks at the placed size, turned and sized like the placement (FIG-13, 2026-12-30). The
 * placement's own box was the GRID, which the export widened to hold a box-art line-up on the grass, so 11377's ten
 * figures 6-24 blocks east of the city stood "inside the model" to this check and `play-100-0` passed. Pure.
 */
export function figureStayBox(facts: PlacementFacts, placed: Placed): { x0: number; z0: number; x1: number; z1: number } {
  let x0 = facts.margin.x0, z0 = facts.margin.z0, x1 = facts.width - facts.margin.x1, z1 = facts.length - facts.margin.z1;
  if (facts.colliders) {
    const cells = colliderSourceCells(facts.colliders);
    if (cells.length) {
      x0 = Math.min(...cells.map(c => c.x)); z0 = Math.min(...cells.map(c => c.z));
      x1 = Math.max(...cells.map(c => c.x)) + 1; z1 = Math.max(...cells.map(c => c.z)) + 1;
    }
  }
  const m = FIGURE_STAY_MARGIN;
  const corners = [[x0 - m, z0 - m], [x1 + m, z0 - m], [x0 - m, z1 + m], [x1 + m, z1 + m]].map(([x, z]) => modelToWorld(facts, placed, { x: x!, y: 0, z: z! }));
  return { x0: Math.min(...corners.map(c => c.x)), z0: Math.min(...corners.map(c => c.z)), x1: Math.max(...corners.map(c => c.x)), z1: Math.max(...corners.map(c => c.z)) };
}

/** The ride seat of ride `index` (its idle seat carries the index). */
const rideSeat = (ctx: StepContext, pack: CraftmaticPack, index: number): SimEntity | undefined =>
  findEntity(ctx.sim, ctx.player, { type: pack.rides?.seatType ?? '-', where: e => e.dynamic.get(nsId(pack.namespace, 'ride')) === index });

/**
 * How far a point sits over the surface the model DRAWS under it: the point's
 * height less the highest drawn top within `radius` of it (x, z) and within
 * the band [y - 1, y + 0.5] - negative when the point is below that top (a
 * seat sunk into its chute). Undefined when nothing is drawn there. The
 * collider grid cannot answer this: a chute's rims and bed share a cell.
 */
// TODO(tilted-colliders): this reads a turned cube's CORNER box top (a sloped chute's highest corner), not its
// surface under the seat (`drawnTopOver`); the 10788 slide limits were measured against it, so it stays until re-measured.
export function heightOverDrawn(boxes: readonly DrawnBox[], p: Vec3, radius: number): number | undefined {
  let top = -Infinity;
  for (const { box: b } of boxes) {
    if (p.x < b.x0 - radius || p.x > b.x1 + radius || p.z < b.z0 - radius || p.z > b.z1 + radius) continue;
    if (b.y1 >= p.y - 1 && b.y1 <= p.y + 0.5) top = Math.max(top, b.y1);
  }
  return top === -Infinity ? undefined : p.y - top;
}

/** A slide's run-out in the world: its last two path points (the foot and the set-down point), when the last segment is level. */
function slideRunout(pack: CraftmaticPack, placed: Placed, index: number): { foot: Vec3; end: Vec3 } | undefined {
  const actor = pack.placement.actors.find(a => a.ridePath && (a as { ride?: number }).ride === index);
  const path = actor?.ridePath;
  if (!path || path.length < 2) return undefined;
  const [fx, fy, fz] = path[path.length - 2]!, [ex, ey, ez] = path[path.length - 1]!;
  if (Math.abs(fy - ey) > 1e-6) return undefined;
  return { foot: modelToWorld(pack.placement, placed, { x: fx, y: fy, z: fz }), end: modelToWorld(pack.placement, placed, { x: ex, y: ey, z: ez }) };
}

/** Whether a seat is on the run-out: past the foot along the run-out's direction, at its height. */
export function onRunout(at: Vec3, r: { foot: Vec3; end: Vec3 }): boolean {
  const dx = r.end.x - r.foot.x, dz = r.end.z - r.foot.z, len2 = dx * dx + dz * dz;
  if (len2 < 1e-9) return false;
  const t = ((at.x - r.foot.x) * dx + (at.z - r.foot.z) * dz) / len2;
  return t > 1e-3 && Math.abs(at.y - r.foot.y) < 0.05;
}

/**
 * How far a funfair rider may be from their seat while still aboard, blocks: `BASE` (a seated player hangs about a block under the
 * seat origin whatever the wand size: the rider is not scaled) plus `PER_SIZE` of the wand factor (the seat is). A rider who
 * stepped off a 100-block tower is metres away within a tick.
 */
export const ABOARD_BASE_BLOCKS = 1.25;
export const ABOARD_PER_SIZE = 1;
/** How far over its drawn chute a slide's seat may run (blocks at 100 %, times the size): the drawn geometry's own grain. */
export const SLIDE_SEAT_OVER_DRAWN = 0.2;
/** A mount turning less than this (degrees a tick, averaged over a second) after a swipe has stopped (the Saga's spin was 6.5). */
export const MOUNT_STILL_DEG_PER_TICK = 0.5;
/** A mount's turn for a swipe may miss the swipe by this (degrees): the drag reading's noise floor over a second of finger. */
export const MOUNT_TURN_SLACK_DEG = 15;

/**
 * The yaw the player SEES along (Bedrock: 0 faces +Z): a script camera's, from its location toward the point it
 * faces (or its rotation), else the player's own look. A native mount's chase camera looks along the heading its
 * driver holds, not the rider's look, which the carry leaves off the heading by every drag (quirk `rider-yaw-lag`).
 */
export function viewYaw(ctx: StepContext): number {
  const c = ctx.sim.host.playerState(ctx.player).camera;
  if (c.preset && c.preset !== 'minecraft:first_person') {
    if (c.location && c.facing) return Math.atan2(-(c.facing.x - c.location.x), c.facing.z - c.location.z) * 180 / Math.PI;
    if (c.rotation) return c.rotation.y;
  }
  return ctx.player.rotation.y;
}

/** Board a ride by a tap on `target` (or a hold), waiting a second for the runtime to seat the player. */
async function board(ctx: StepContext, target: SimEntity, how: 'tap' | 'hold', label: string): Promise<boolean> {
  await CORE_HANDLERS[how]!({ kind: how, target: { where: (e: SimEntity) => e === target, label } }, ctx);
  for (let t = 0; t < 20 && !ctx.player.ridingOn; t++) await ctx.run(1);
  if (!ctx.player.ridingOn) ctx.violate({ invariant: 'tap-boards-ride', message: `a ${how} on ${label} boarded nothing`, evidence: { target: target.typeId, at: pt(target.location), eye: pt(ctx.player.headLocation()) } });
  return !!ctx.player.ridingOn;
}

/** After a ride: the rider set down stays up (it does not drop more than a block once off). */
async function checkSetDown(ctx: StepContext, label: string): Promise<void> {
  const p = ctx.player, y0 = p.location.y;
  await ctx.run(20);
  if (p.ridingOn) return;
  if (y0 - p.location.y > 1) ctx.violate({ invariant: 'rider-set-down', message: `after ${label} the player dropped ${r3(y0 - p.location.y)} blocks from where the ride set it down`, evidence: { setDown: r3(y0), now: pt(p.location) } });
}

/**
 * Where a ridden vehicle's driver looks from, when it is not the rider's own head: a SCRIPTED vehicle's
 * cockpit view is a camera at the pack's cockpit eye (hotbar 9, vehicle-free-look.ts `cockpitCamera`, here at
 * rest), which stands over the drawn rider where the eye left the cabin to see ahead (cockpit-seat.ts
 * `helmSeatPlan`, 2026-11-07). Undefined - the head - for a native mount, a vehicle with no cockpit eye, and
 * below 100 % on top of the model, where the cockpit view stands at the rider's own head (VEH-18).
 */
export function driverLookFrom(cam: { scripted?: boolean; eye?: [number, number, number]; onTop?: unknown } | undefined, pose: { x: number; y: number; z: number; yaw: number }, scale: number): Vec3 | undefined {
  if (!cam?.scripted || !cam.eye || (cam.onTop && scale < 1 - 1e-9)) return undefined;
  return cockpitCamera([{ ...pose, pitch: 0 }], 0, cam.eye, scale, { yaw: 0, pitch: 0 }, 89)?.location;
}

/** The ride steps, the vehicle, mount, doorway and figure steps for one pack. */
export function playHandlers(pack: CraftmaticPack, appearance: AddonAppearance): Record<string, StepHandler> {
  const IX = ixKeys(pack.namespace);
  return {
    /** Ride a slide: `{ index, board: 'tap' | 'hold' }`. */
    async rideSlide(step: AnyStep, ctx: StepContext) {
      const index = Number(step['index'] ?? 0);
      const seat = rideSeat(ctx, pack, index);
      if (!seat) throw new Error(`rideSlide: no seat for ride ${index}`);
      const f = placedOf(ctx).sizePct / 100;
      if (!await board(ctx, seat, (step['board'] as 'tap' | 'hold') ?? 'tap', `slide ${index + 1}'s seat`)) return;
      const drawn = staticDrawn(ctx, appearance, pack);
      // The seat must run IN the chute: never over the surface the model draws directly under it (29b ran on the
      // side rails, 30 LDU over the bed). # TODO(sim-slide): the drawn slope is coarse (its cubes step by a few LDU),
      // so the margin between a seat on the bed and one on the rails is small; part-level geometry would settle it.
      // The run-out (the path's last, level segment past the chute's foot, `RIDE.SLIDE_RUNOUT_LDU`) carries the rider
      // off the chute to where it is set down: it is not in the chute, and over a floor lower than the foot it
      // read as "running over the chute" (42652's slides, 0.45 over the floor under the run-out).
      const runout = slideRunout(pack, placedOf(ctx), index);
      let ticks = 0, worst = -Infinity, worstAt: Vec3 | undefined, reported = false;
      for (; ticks < 600 && ctx.player.ridingOn; ticks++) {
        await ctx.run(1);
        if (runout && onRunout(seat.location, runout)) continue;
        const h = heightOverDrawn(drawn, seat.location, 0);
        if (h === undefined) continue;
        if (h > worst) { worst = h; worstAt = { ...seat.location }; }
        if (!reported && h > SLIDE_SEAT_OVER_DRAWN * f && (reported = true)) ctx.violate({ invariant: 'slide-rides-in-chute', message: `slide ${index + 1}: the rider runs ${r3(h)} blocks over the chute the model draws`, evidence: { seat: pt(seat.location), over: r3(h), limit: SLIDE_SEAT_OVER_DRAWN * f } });
      }
      ctx.state['slideWorstOverDrawn'] = { worst: r3(worst), at: worstAt && pt(worstAt) };
      ctx.note(`slide ${index + 1}: rode ${ticks} ticks; the seat ran at most ${r3(worst)} blocks over the drawn chute`);
      await checkSetDown(ctx, `slide ${index + 1}`);
    },

    /**
     * Ride a drop tower or sky swing (rides/funfair-runtime.ts) with `riders` children, each on a seat of their own: the first
     * boards by a tap, the others are seated beside. Judges the trip tick by tick: every seat runs its own path
     * (`funfair-seats-on-paths`), every rider stays aboard (`funfair-rider-aboard`), the load stays inside the limits the
     * pack ships (`funfair-g-limit`), the view stays the rider's own (`funfair-own-view`), and the set-down is outside the
     * ring on a floor (`rider-set-down`). `{ index, riders }`.
     */
    async rideFunfair(step: AnyStep, ctx: StepContext) {
      const index = Number(step['index'] ?? 0), want = Math.max(1, Number(step['riders'] ?? 1));
      const facts = pack.funfair, ride = facts?.rides[index];
      if (!facts || !ride) throw new Error(`rideFunfair: no funfair ride ${index}`);
      const key = (n: string): string => nsId(pack.namespace, n);
      const seats = ctx.sim.engine.loadedEntities(ctx.player.dimension).filter(e => e.typeId === facts.seatType && e.dynamic.get(key('ride')) === index);
      if (seats.length < want) throw new Error(`rideFunfair: ride ${index} has ${seats.length} seat(s), ${want} riders asked`);
      const f = placedOf(ctx).sizePct / 100, C = facts.constants;
      const G = (C['GRAVITY'] ?? 9.81) * f;
      const flat = (e: SimEntity): number => Math.hypot(e.location.x - ctx.player.location.x, e.location.z - ctx.player.location.z);
      const mine = [...seats].sort((a, b) => flat(a) - flat(b))[0]!;
      if (!await board(ctx, mine, 'tap', `${ride.kind} ${index + 1}'s seat`)) return;
      // The other riders sit as world state on seats of their own (the tap boards the first, a second child the next).
      const riderOf = new Map<SimEntity, SimEntity>([[mine, ctx.player]]);
      for (const seat of seats.filter(s => s !== mine).slice(0, want - 1)) {
        const p = ctx.sim.addPlayer(`Rider ${riderOf.size + 1}`, seat.location);
        if (!seat.addRider(p, Math.max(ctx.sim.engine.tick, seat.spawnTick, p.spawnTick) + 1).ok) throw new Error('rideFunfair: could not seat an extra rider');
        riderOf.set(seat, p);
      }
      const paths = new Map<SimEntity, Vec3[]>();
      for (const seat of seats) { try { paths.set(seat, JSON.parse(String(seat.dynamic.get(key('ride_path'))))); } catch { /* none */ } }
      const lead = paths.get(mine);
      if (!lead || lead.length < 3) throw new Error('rideFunfair: the seat carries no foot/top/axis path');
      const axis = lead[2]!;
      const r0 = Math.hypot(lead[0]!.x - axis.x, lead[0]!.z - axis.z), expectedRise = lead[1]!.y - lead[0]!.y;
      const series: Vec3[] = [];
      const maxRise = new Map<SimEntity, number>(seats.map(s => [s, 0]));
      let aboardFault = false, viewFault = false, peakLoad = -Infinity, lowLoad = Infinity, peakHoriz = 0, fastestFall = 0, ticks = 0;
      for (; ticks < 3000 && ctx.player.ridingOn; ticks++) {
        await ctx.run(1);
        series.push({ ...mine.location });
        for (const seat of seats) maxRise.set(seat, Math.max(maxRise.get(seat)!, seat.location.y - (paths.get(seat)?.[0]?.y ?? seat.location.y)));
        // (On the tick the trip ends every rider is set down beside the ring: only a rider still aboard is judged.)
        for (const [seat, p] of ctx.player.ridingOn ? riderOf : []) {
          const away = Math.hypot(p.location.x - seat.location.x, p.location.y - seat.location.y, p.location.z - seat.location.z);
          if (!aboardFault && away > ABOARD_BASE_BLOCKS + ABOARD_PER_SIZE * f) {
            aboardFault = true;
            ctx.violate({ invariant: 'funfair-rider-aboard', message: `${ride.kind} ${index + 1}: a rider left their seat (${r3(away)} blocks from it) mid-ride`, evidence: { seat: pt(seat.location), rider: pt(p.location) } });
          }
        }
        const n = series.length;
        if (n >= 3) {
          const a = series[n - 1]!, b = series[n - 2]!, c = series[n - 3]!;
          const ay = (a.y - 2 * b.y + c.y) * 400, ax = (a.x - 2 * b.x + c.x) * 400, az = (a.z - 2 * b.z + c.z) * 400;
          peakLoad = Math.max(peakLoad, ay / G + 1); lowLoad = Math.min(lowLoad, ay / G + 1); peakHoriz = Math.max(peakHoriz, Math.hypot(ax, az) / G);
          fastestFall = Math.max(fastestFall, (b.y - a.y) * 20);
        }
        if (!viewFault && ticks % 20 === 0) {
          const cam = ctx.sim.host.playerState(ctx.player).camera;
          if (cam.preset && cam.preset !== 'minecraft:first_person') { viewFault = true; ctx.violate({ invariant: 'funfair-own-view', message: `${ride.kind} ${index + 1}: a script camera (${cam.preset}) was set on the rider; a funfair ride keeps their own first person`, evidence: { preset: cam.preset } }); }
        }
      }
      // Every seat ran its own path, to its own top.
      for (const seat of seats) {
        const path = paths.get(seat);
        if (!path || path.length < 3) continue;
        const rise = path[1]!.y - path[0]!.y;
        if (Math.abs(maxRise.get(seat)! - rise) > 0.05 * Math.max(1, f)) ctx.violate({ invariant: 'funfair-seats-on-paths', message: `${ride.kind} ${index + 1}: a seat rose ${r3(maxRise.get(seat)!)} blocks, its path says ${r3(rise)}`, evidence: { seat: pt(seat.location), path: path.map(pt) } });
      }
      // The load: the brake's peak and the free-fall floor (vertical), the lateral limit (horizontal).
      const limits = { brake: 1 + (C['DROP_BRAKE_G'] ?? 3) + 0.15, floor: 1 - (C['DROP_FALL_FRACTION'] ?? 0.9) - 0.15, lateral: (C['SWING_LATERAL_G'] ?? 1) * 1.1 };
      const bad = ride.kind === 'drop' ? (peakLoad > limits.brake || lowLoad < limits.floor || peakHoriz > 0.05) : (peakHoriz > limits.lateral || peakLoad > 1.25 || lowLoad < 0.75);
      if (bad) ctx.violate({ invariant: 'funfair-g-limit', message: `${ride.kind} ${index + 1}: the load left its limits (vertical ${r3(lowLoad)}..${r3(peakLoad)} g, horizontal ${r3(peakHoriz)} g; allowed ${JSON.stringify(limits)})`, evidence: { peakLoad: r3(peakLoad), lowLoad: r3(lowLoad), peakHoriz: r3(peakHoriz) } });
      ctx.note(`${ride.kind} ${index + 1}: ${riderOf.size} rider(s), ${ticks} ticks (${r3(ticks / 20)} s), rose ${r3(Math.max(...maxRise.values()))} of ${r3(expectedRise)} blocks, fastest fall ${r3(fastestFall)} blocks/s, vertical load ${r3(lowLoad)}..${r3(peakLoad)} g, horizontal ${r3(peakHoriz)} g`);
      if (ctx.player.ridingOn) { ctx.violate({ invariant: 'rider-set-down', message: `${ride.kind} ${index + 1}: still running after ${ticks} ticks`, evidence: {} }); return; }
      // Set down outside the ring, standing: every rider, not only the first.
      await ctx.run(40);
      for (const p of riderOf.values()) {
        const out = Math.hypot(p.location.x - axis.x, p.location.z - axis.z);
        if (out <= r0 + 0.25 * f) ctx.violate({ invariant: 'rider-set-down', message: `${ride.kind} ${index + 1}: a rider was set down ${r3(out)} blocks from the axis, inside the ring (radius ${r3(r0)})`, evidence: { at: pt(p.location), axis: pt(axis) } });
      }
      await checkSetDown(ctx, `${ride.kind} ${index + 1}`);
      for (const seat of seats) {
        const foot = paths.get(seat)?.[0];
        if (foot && Math.hypot(seat.location.x - foot.x, seat.location.y - foot.y, seat.location.z - foot.z) > 0.1 * f) ctx.violate({ invariant: 'funfair-seats-on-paths', message: `${ride.kind} ${index + 1}: a seat did not return to its foot`, evidence: { seat: pt(seat.location), foot: pt(foot) } });
      }
    },

    /** Ride a lift from floor to floor: `{ index, trips, board: 'tap' | 'hold', on: 'car' | 'seat' }` (default: a tap on the car). */
    async rideLift(step: AnyStep, ctx: StepContext) {
      const index = Number(step['index'] ?? 0), trips = Number(step['trips'] ?? 3);
      const ride = pack.rides?.rides[index];
      const placed = placedOf(ctx);
      const car = ride?.carType ? findEntity(ctx.sim, ctx.player, { type: ride.carType }) : undefined;
      const seat = rideSeat(ctx, pack, index);
      const how = (step['board'] as 'tap' | 'hold' | undefined) ?? 'tap';
      const target = step['on'] === 'seat' ? seat : car ?? seat;
      if (!target) throw new Error(`rideLift: no car or seat for ride ${index}`);
      const box: Box = { x0: placed.from.x - 1, y0: placed.from.y - 1, z0: placed.from.z - 1, x1: placed.to.x + 2, y1: placed.to.y + 2, z1: placed.to.z + 2 };
      let outside = false;
      for (let trip = 0; trip < trips; trip++) {
        if (!await board(ctx, target, how, `lift ${index + 1}'s ${target === car ? 'car' : 'seat'} (trip ${trip + 1})`)) return;
        let ticks = 0;
        for (; ticks < 1200 && ctx.player.ridingOn; ticks++) {
          await ctx.run(1);
          const c = car ?? seat!;
          const b = entityDrawn(appearance, c)?.map(d => d.box) ?? [c.aabb()];
          const top = Math.max(...b.map(q => q.y1));
          if (!outside && (top > box.y1 || c.location.x < box.x0 || c.location.x > box.x1 || c.location.z < box.z0 || c.location.z > box.z1)) {
            outside = true;
            ctx.violate({ invariant: 'lift-car-in-model', message: `lift ${index + 1}: its car draws up to y ${r3(top)}, over the model's top ${placed.to.y + 1}`, evidence: { car: c.typeId, at: pt(c.location), modelTop: placed.to.y + 1 } });
          }
        }
        ctx.note(`lift ${index + 1} trip ${trip + 1}: ${ticks} ticks, set down at ${JSON.stringify(pt(ctx.player.location))}`);
        await checkSetDown(ctx, `lift ${index + 1} trip ${trip + 1}`);
      }
    },

    /**
     * Every rideable's seat against the drawn vehicle at EVERY wand step, from the pack's JSON alone
     * (seat-scale.ts): the seat the device realises - the group's declared seat times its
     * `minecraft:scale` - must be in or on what that scale draws. One `seat-on-vehicle` violation per
     * seat and size off it. Needs no placement: `{ }`.
     */
    async seatsEverySize(_step: AnyStep, ctx: StepContext) {
      const { rows, skipped } = seatScaleAudit(pack.pack, appearance);
      const bad = rows.filter(r => !r.ok);
      for (const r of bad) ctx.violate({ invariant: 'seat-on-vehicle', message: describeSeatRow(r), evidence: { type: r.typeId, pct: r.pct, declared: pt(r.declared), seat: pt(r.seat), eye: pt(r.eye), verdict: r.place.verdict } });
      const types = new Set(rows.map(r => r.typeId)).size;
      ctx.note(`seats at every size: ${rows.length} seat-size rows over ${types} drawn rideable(s), ${bad.length} off the vehicle${skipped.length ? `; not judged: ${[...skipped].sort((x, y) => (x.typeId < y.typeId ? -1 : x.typeId > y.typeId ? 1 : 0)).map(s => `${s.typeId} (${s.why})`).join(', ')}` : ''}`);
      // The collision box the device realises (declared x scale, quirk `collision-box-scales-with-entity`) must
      // be the 100 % box scaled once at every step (COL-03; Saga 30l: 76286 at 200 % had 14 x 10 for 7 x 5).
      const boxes = collisionScaleAudit(pack.pack), twice = boxes.filter(r => !r.ok);
      for (const r of twice) ctx.violate({ invariant: 'collision-box-scale', message: describeBoxRow(r), evidence: { type: r.typeId, pct: r.pct, declared: r.declared, realised: r.realised, wanted: r.wanted } });
      ctx.note(`collision boxes at every size: ${boxes.length} entity-size rows over ${new Set(boxes.map(r => r.typeId)).size} sized entities, ${twice.length} scaled twice`);
    },

    /** Board a vehicle by a hold, check the driver's view, drive a course, sneak off: `{ type, ticks }`. */
    async driveVehicle(step: AnyStep, ctx: StepContext) {
      const type = String(step['type']);
      let v = findEntity(ctx.sim, ctx.player, { type });
      if (!v) {
        // A vehicle driven before this one can take the player out of loading range of the model, where the
        // rest of its vehicles still stand unloaded (census 2026-11-06: the second aircraft of 3222, 3368, 3658
        // and 8638 was "missing"). A child walks back to the model; so does the step, then looks again.
        const placed = ctx.state[PLACED_KEY] as Placed | undefined;
        if (placed && unloadedMatches(ctx.sim, ctx.player, { type }).length) {
          teleport(ctx.sim.host, ctx.player, { x: placed.anchor.x, y: placed.anchor.y + 1, z: placed.anchor.z });
          await ctx.run(20);
          ctx.note(`${type}: out of loading range after the vehicles before it; walked back to the model`);
          v = findEntity(ctx.sim, ctx.player, { type });
        }
      }
      if (!v) throw new Error(`driveVehicle: no ${type}`);
      await CORE_HANDLERS['hold']!({ kind: 'hold', target: { where: (e: SimEntity) => e === v, label: type } }, ctx);
      if (ctx.player.ridingOn !== v) { ctx.violate({ invariant: 'tap-boards-ride', message: `a hold on ${type} did not mount it`, evidence: { at: pt(v.location) } }); return; }
      await ctx.run(5);
      const drawn = entityDrawn(appearance, v);
      if (drawn && v.riders[0] === ctx.player) {
        const eye = ctx.player.headLocation();
        // The seat the device realises (quirk `seat-scales-with-entity`: the declared seat times the
        // vehicle's scale) must be in or on the drawn vehicle at 100 %, and at any other size sit where the
        // 100 % seat sits scaled once (seat-scale.ts; SEAT-01). The Saga saw 76286's rider at 200 % six
        // blocks over the hull and fourteen ahead when the pack wrote its seats pre-scaled.
        const index = v.riders.indexOf(ctx.player), scale = v.scale();
        const seat = v.seatWorld(index);
        const place = seatOnDrawn(seat, drawn);
        const base = v.def ? seats100(v.def) : [];
        const seat100 = base[index] ?? base[0];
        const rel = { x: seat.x - v.location.x, y: seat.y - v.location.y, z: seat.z - v.location.z };
        const drift = seat100 ? seatScaleDrift(rel, rotateYaw(seat100, v.rotation.y), scale) : undefined;
        // Below 100 % a vehicle's rider may ride on top of it instead (VEH-18, `seatOnTop`).
        const onTop = drift ? seatOnTop(seat, place, drift, scale, drawn) : false;
        const ok = Math.abs(scale - 1) < 1e-9 ? place.ok : (drift?.ok || onTop || (!drift && place.ok));
        const text = `${type} at scale ${r3(scale)}: the rider's seat ${JSON.stringify(pt(seat))} is ${describePlace(place)}${drift ? `; ${describeDrift(drift)}` : ''}`;
        if (!ok) ctx.violate({ invariant: 'seat-on-vehicle', message: text, evidence: { seat: pt(seat), eye: pt(eye), scale: r3(scale), hull: place.hull, verdict: place.verdict, ...(drift ? { drift: { dx: r3(drift.dx), dy: r3(drift.dy), dz: r3(drift.dz) } } : {}) } });
        else ctx.note(text);
        // Judged by the compiler's own rule for every seat (`driverSeesOut`, cockpit-seat.ts): the horizon
        // ahead and the view to either side, over the DRAWN geometry. The wider `VIEW` fan (the guessed seat's
        // test) is reported beside it: a real bonnet fills its low rays (42172: 6 of 15, device-good).
        const cockpit = driverLookFrom(vehicleCameraEntry(pack.pack, type), { ...v.location, yaw: v.rotation.y }, scale);
        const dv = driverViewWorld(drawn, cockpit ?? eye, v.rotation.y);
        const { ahead, view } = dv;
        const sides = `left ${dv.left.clear} of ${dv.left.total}, right ${dv.right.clear} of ${dv.right.total}`;
        ctx.state['driverView'] = { ...view, ahead, left: dv.left, right: dv.right };
        ctx.note(`${type}: the driver's eye sees the horizon ahead along ${ahead.clear} of ${ahead.total} rays, to the sides ${sides}, and out of ${view.clear} of ${view.total} of the wider fan`);
        if (!dv.seesOut) ctx.violate({ invariant: 'driver-sees-ahead', message: `${type}: the driver's eye sees the horizon ahead along ${ahead.clear} of ${ahead.total} rays (needs all) and to the sides ${sides} (needs 90 percent of each, nothing within a block; ${view.clear} of ${view.total} of the wider fan)`, evidence: { eye: pt(cockpit ?? eye), yaw: r3(v.rotation.y), ...(cockpit ? { from: 'cockpit camera' } : {}) } });
      }
      // First under the model's overhangs (a shelf, a balcony: a collider span starting 1-3 blocks over a floor the
      // car stands on) - 10797's car fell through the world under one on the Saga - then the open course.
      for (const target of overhangTargets(ctx, v).slice(0, Number(step['overhangs'] ?? 3))) await driveTo(ctx, v, target, 240);
      // The course: straight, a right sweep, straight, a left sweep, reverse - 30 s at the default.
      const total = Number(step['ticks'] ?? 600), leg = Math.max(20, Math.floor(total / 5));
      ctx.player.rotation.y = v.rotation.y;
      const legs = [{ forward: 1, turnPerTick: 0 }, { forward: 1, turnPerTick: 3 }, { forward: 1, turnPerTick: 0 }, { forward: 1, turnPerTick: -3 }, { forward: -1, turnPerTick: 0 }];
      const start = { ...v.location };
      let far = 0, lowest = v.location.y;
      for (const l of legs) {
        await CORE_HANDLERS['drive']!({ kind: 'drive', hold: { ...l, strafe: l.turnPerTick > 0 ? -1 : l.turnPerTick < 0 ? 1 : 0, ticks: leg } }, ctx);
        far = Math.max(far, Math.hypot(v.location.x - start.x, v.location.z - start.z));
        lowest = Math.min(lowest, v.location.y);
      }
      ctx.note(`${type}: drove ${total} ticks, at most ${r3(far)} blocks from its start, lowest y ${r3(lowest)} (start ${JSON.stringify(pt(start))}, end ${JSON.stringify(pt(v.location))})`);
      await CORE_HANDLERS['sneak']!({ kind: 'sneak' }, ctx);
      await ctx.run(60);
    },

    /**
     * Drive a ridden vehicle straight under a FIXTURE overhang: a row of the pack's own collider blocks
     * (`lo`/`hi` sixteenths, default 4..16: its underside 1.25 over the road) laid across the path
     * `ahead` blocks in front, the geometry of the host test that pins 10797's fall (Saga 2026-09-29,
     * `test/bedrock-vehicle.test.ts`). Where the device met its overhang is not recorded, so the
     * regression lays one: `{ type, ahead, lo, hi, ticks }`.
     */
    async driveUnderFixture(step: AnyStep, ctx: StepContext) {
      const type = String(step['type']);
      const v = findEntity(ctx.sim, ctx.player, { type });
      if (!v) throw new Error(`driveUnderFixture: no ${type}`);
      if (ctx.player.ridingOn !== v) await CORE_HANDLERS['hold']!({ kind: 'hold', target: { where: (e: SimEntity) => e === v, label: type } }, ctx);
      if (ctx.player.ridingOn !== v) throw new Error(`driveUnderFixture: could not mount ${type}`);
      const w = ctx.sim.engine.dimension(v.dimension), base = Math.floor(v.location.y + 1e-6);
      const yaw = v.rotation.y * Math.PI / 180, fx = -Math.sin(yaw), fz = Math.cos(yaw), ahead = Number(step['ahead'] ?? 6);
      const lo = Number(step['lo'] ?? 4), hi = Number(step['hi'] ?? 16), rise = Number(step['rise'] ?? 1);
      // The pack's own collider block and state names (`<ns>:collider`, `<ns>:lo`/`hi` or M03's compact pair, M14);
      // the kit encodes what the pack's scripts decode (M03).
      const colliders = { block: pack.placement.colliders?.block ?? nsId(pack.namespace, 'collider'), loState: pack.placement.colliders?.loState ?? nsId(pack.namespace, 'lo'), hiState: pack.placement.colliders?.hiState ?? nsId(pack.namespace, 'hi') };
      const block = ctx.sim.host.resolvePermutation(colliders.block, COLLIDER_KIT.encodeStates(colliders.loState, colliders.hiState, lo, hi));
      for (let d = 0; d < 5; d++) for (let side = -3; side <= 3; side++) {
        const x = Math.floor(v.location.x + fx * (ahead + d) - fz * side), z = Math.floor(v.location.z + fz * (ahead + d) + fx * side);
        w.setPermutation(x, base + rise, z, block);
      }
      ctx.note(`fixture overhang: ${colliders.block}[${lo},${hi}] at y ${base + rise}, ${ahead}-${ahead + 4} blocks ahead of ${type} at ${JSON.stringify(pt(v.location))}`);
      let lowest = v.location.y;
      for (let t = 0; t < Number(step['ticks'] ?? 120) && ctx.player.ridingOn === v; t++) {
        ctx.player.rotation.y = v.rotation.y;
        ctx.sim.controls.set(ctx.player.id, { forward: 0.6, strafe: 0 });
        await ctx.run(1);
        lowest = Math.min(lowest, v.location.y);
      }
      ctx.sim.controls.set(ctx.player.id, { forward: 0 });
      ctx.note(`drove under the fixture: ended at ${JSON.stringify(pt(v.location))}, lowest y ${r3(lowest)}`);
      await ctx.run(20);
    },

    /** Summon a flyer mount by a tap on its companion, climb, fly, sneak off in the air: `{ climbTicks, flyTicks }`. */
    async flyMount(step: AnyStep, ctx: StepContext) {
      const mount = pack.flyers[0];
      if (!mount) throw new Error('flyMount: the pack has no flyer mount');
      const companion = findEntity(ctx.sim, ctx.player, { where: e => mount.summonTypes.includes(e.typeId) && e.typeId !== mount.cloudType });
      if (!companion) throw new Error('flyMount: no companion to tap');
      await untilReachable(ctx, companion);
      await CORE_HANDLERS['tap']!({ kind: 'tap', target: { where: (e: SimEntity) => e === companion, label: companion.typeId } }, ctx);
      for (let t = 0; t < 20 && !ctx.player.ridingOn; t++) await ctx.run(1);
      if (!ctx.player.ridingOn) { ctx.violate({ invariant: 'mount-summoned', message: `a tap on ${companion.typeId} put the player on no mount` }); return; }
      await CORE_HANDLERS['jumpHold']!({ kind: 'jumpHold', ticks: Number(step['climbTicks'] ?? 60) }, ctx);
      await CORE_HANDLERS['drive']!({ kind: 'drive', hold: { forward: 1, ticks: Number(step['flyTicks'] ?? 40) } }, ctx);
      ctx.state['flyAltitude'] = r3(ctx.player.location.y);
      await CORE_HANDLERS['sneak']!({ kind: 'sneak' }, ctx);
      for (let t = 0; t < 1200 && !ctx.player.onGround; t++) await ctx.run(1);
      await ctx.run(20);
    },

    /**
     * Summon a flyer mount by a tap on its companion, let the seat settle, then ONE swipe at rest - the rider's
     * look turned `dragDeg` (default 84: the Saga's 400 px) over `dragTicks` (16: 0.8 s) - and hands off for
     * `watchTicks` (100). Records the mount's turn since the swipe began, its rate over the last second and the
     * look's offset from the heading at the end (`state.dragMount`). Saga 30l: the cloud spun at 6.5 degrees a
     * tick for 40 s, its controller chasing a look the seat carried round with it (quirks `hover-turn-chase`,
     * `rider-yaw-lag`): `{ dragDeg?, dragTicks?, watchTicks? }`.
     *   mount-steer-stops    the mount is still turning a second after the swipe ended;
     *   mount-steer-by-drag  the view's turn, once everything stopped, is not the swipe's, or the body's is neither
     *                        the swipe's nor nothing (within `MOUNT_TURN_SLACK_DEG`).
     */
    async dragMount(step: AnyStep, ctx: StepContext) {
      const mount = pack.flyers[0];
      if (!mount) throw new Error('dragMount: the pack has no flyer mount');
      const companion = findEntity(ctx.sim, ctx.player, { where: e => mount.summonTypes.includes(e.typeId) && e.typeId !== mount.cloudType });
      if (!companion) throw new Error('dragMount: no companion to tap');
      await CORE_HANDLERS['tap']!({ kind: 'tap', target: { where: (e: SimEntity) => e === companion, label: companion.typeId } }, ctx);
      for (let t = 0; t < 20 && !ctx.player.ridingOn; t++) await ctx.run(1);
      const v = ctx.player.ridingOn;
      if (!v) { ctx.violate({ invariant: 'mount-summoned', message: `a tap on ${companion.typeId} put the player on no mount` }); return; }
      // The seat's settle and the driver's mount probe (3 s), then the swipe.
      await ctx.run(60);
      const dragDeg = Number(step['dragDeg'] ?? 84), dragTicks = Math.max(1, Number(step['dragTicks'] ?? 16)), watchTicks = Number(step['watchTicks'] ?? 100);
      const wrap = (a: number): number => ((a + 180) % 360 + 360) % 360 - 180;
      // The VIEW is what the player sees (`viewYaw`: the chase camera), not the rider's reported look.
      let last = v.rotation.y, turned = 0, lastLook = viewYaw(ctx), lookTurned = 0;
      const rates: number[] = [];
      const tick = async (): Promise<void> => {
        await ctx.run(1);
        const d = wrap(v.rotation.y - last); last = v.rotation.y; turned += d; rates.push(Math.abs(d));
        const seen = viewYaw(ctx);
        lookTurned += wrap(seen - lastLook); lastLook = seen;
      };
      for (let t = 0; t < dragTicks; t++) { ctx.player.rotation = { x: ctx.player.rotation.x, y: wrap(ctx.player.rotation.y + dragDeg / dragTicks) }; await tick(); }
      const duringSwipe = r3(turned);
      for (let t = 0; t < watchTicks; t++) await tick();
      const lastSecond = rates.slice(-20), rate = r3(lastSecond.reduce((a, b) => a + b, 0) / Math.max(1, lastSecond.length));
      const out = { dragDeg, dragTicks, watchTicks, duringSwipe, turned: r3(turned), lookTurned: r3(lookTurned), lastSecondRatePerTick: rate, lookOffset: r3(wrap(ctx.player.rotation.y - v.rotation.y)) };
      ctx.state['dragMount'] = out;
      ctx.note(`${v.typeId} after one ${dragDeg}-degree swipe: the body turned ${out.turned} degrees (${duringSwipe} during the swipe), the view ${out.lookTurned}; ${rate} degrees/tick over the last second; the look ${out.lookOffset} off the heading`);
      if (rate > MOUNT_STILL_DEG_PER_TICK) ctx.violate({ invariant: 'mount-steer-stops', message: `${v.typeId} is still turning ${rate} degrees a tick ${(watchTicks / 20).toFixed(1)} s after a ${dragDeg}-degree swipe ended (the Saga's Nimbus spun at 6.5 for 40 s)`, evidence: out });
      else {
        // The VIEW (the chase camera) turns by the swipe and no more; the body turns by the swipe (since 2026-10-11:
        // forward flies along it, quirk `hover-stick-body-frame`) or, on a pack from before, not at all.
        const bodyOk = Math.abs(turned) <= MOUNT_TURN_SLACK_DEG || Math.abs(turned - dragDeg) <= MOUNT_TURN_SLACK_DEG;
        if (Math.abs(lookTurned - dragDeg) > MOUNT_TURN_SLACK_DEG || !bodyOk) ctx.violate({ invariant: 'mount-steer-by-drag', message: `${v.typeId}: a ${dragDeg}-degree swipe turned the view ${out.lookTurned} degrees and the body ${out.turned} (the view must turn by the swipe; the body by the swipe or not at all)`, evidence: out });
      }
      await ctx.run(2);
    },

    /** Walk the device's line through every doorway passable at the placed size (the door tapped open first): `{ only?: number[] }`. */
    async doorwayLines(step: AnyStep, ctx: StepContext) {
      const ix = pack.interactives;
      if (!ix) return;
      const placed = placedOf(ctx), f = placed.sizePct / 100, k = Math.max(1, f);
      const only = step['only'] as number[] | undefined;
      const statics = staticDrawn(ctx, appearance, pack), treads = treadKeys(ctx, pack);
      for (let i = 0; i < ix.items.length; i++) {
        const it = ix.items[i]!;
        if (only && !only.includes(i)) continue;
        if (it.passSize === undefined || !it.leaf || !it.passSize || placed.sizePct < it.passSize) continue;
        const leafEntity = findEntity(ctx.sim, ctx.player, { where: e => e.dynamic.get(IX.index) === i });
        if (!leafEntity) { ctx.note(`${it.label}: no entity`); continue; }
        if (leafEntity.dynamic.get(IX.open) !== true) await tapPart(ctx, leafEntity, it.label, () => leafEntity.dynamic.get(IX.open) === true, pack);
        if (leafEntity.dynamic.get(IX.open) !== true) { ctx.note(`${it.label}: no tap from any spot within reach opened it; its lines are not walked`); continue; }
        // A double door's other leaf must be open too (the pair moves together, but a leaf tapped on its own can leave it shut).
        for (const j of it.pairs ?? []) {
          const other = findEntity(ctx.sim, ctx.player, { where: e => e.dynamic.get(IX.index) === j });
          if (other && other.dynamic.get(IX.open) !== true) await tapPart(ctx, other, ix.items[j]?.label ?? `part ${j}`, () => other.dynamic.get(IX.open) === true, pack);
          if (other && other.dynamic.get(IX.open) !== true) ctx.note(`${it.label}: its pair ${ix.items[j]?.label ?? j} stays shut`);
        }
        // The harness's doorway (`doorwayGeometry`): the columns of the leaf's closed blocks at this size and turn,
        // the doorway's floor the lowest closed bottom, the walk's normal. Until 2026-09-30 the lines read the leaf's
        // corner `c` as the floor, which is the leaf's TOP when it hangs down (`u` negative: 60380's Door 1), and
        // sampled their own columns along the leaf.
        // What the lines meet: the static model, and every OTHER doorway leaf as it stands now - shut, since each door is
        // closed again after its lines. A stop on another door's closed leaf is the model's (5482's stacked doors at
        // 400 percent, census 2026-11-16: Door 3's lines walked into Door 2's shut leaf, which `staticDrawn` leaves out,
        // and blamed "nothing is drawn there" on the pack).
        const own = new Set([i, ...(it.pairs ?? [])]);
        const lineDrawn = [...statics, ...[...ctx.sim.engine.entities.values()].flatMap(e => {
          const j = e.dynamic.get(IX.index);
          if (!e.valid || typeof j !== 'number' || own.has(j) || !(ix.items[j]?.blocking.length) || e.dynamic.get(IX.open) === true) return [];
          return entityDrawn(appearance, e) ?? [];
        })];
        const geo = doorwayGeometry({ dims: ix.dims }, it, f, placed.rotation as QuarterTurn);
        // The cells the OTHER shut doors hold at this size and turn: a stop in one is on a shut door that shares this
        // doorway's cells - the model's overlapping doors (5482's Door 2 and Door 3 claim the same grid cells), never
        // the pack's, though at 400 percent a shut leaf's cell is a 4-block slab round a leaf under 2 blocks thick.
        const shutLeafCells = new Set<string>();
        for (const e of ctx.sim.engine.entities.values()) {
          const j = e.dynamic.get(IX.index);
          if (!e.valid || typeof j !== 'number' || own.has(j) || !(ix.items[j]?.blocking.length) || e.dynamic.get(IX.open) === true) continue;
          for (const b of doorwayGeometry({ dims: ix.dims }, ix.items[j]!, f, placed.rotation as QuarterTurn).own) shutLeafCells.add(`${placed.anchor.x + b.x},${placed.anchor.y + b.y},${placed.anchor.z + b.z}`);
        }
        // A door held shut by the export (`fixed`, the unchosen doors of a stack) has no closed cells of its own: its
        // leaf's boxes are STATIC colliders, laid whole-cell over the 100 % cells its leaf touches. A stop there is on
        // that shut door, the model's stack, as a stop on another door's shut leaf is.
        for (const [j, other] of ix.items.entries()) {
          if (own.has(j) || !other.fixed || !other.leaf) continue;
          for (const b of doorwayGeometry({ dims: ix.dims }, { ...other, blocking: leafCells100(other.leaf) }, f, placed.rotation as QuarterTurn).own) shutLeafCells.add(`${placed.anchor.x + b.x},${placed.anchor.y + b.y},${placed.anchor.z + b.z}`);
        }
        if (!geo.own.length) { ctx.note(`${it.label}: no closed blocks at ${placed.sizePct} percent; its lines are not walked`); continue; }
        const n = geo.n, floorY = placed.anchor.y + geo.centre.y;
        const columns = new Map<string, Vec3>();
        for (const b of geo.own) columns.set(`${b.x},${b.z}`, { x: placed.anchor.x + b.x + 0.5, y: floorY, z: placed.anchor.z + b.z + 0.5 });
        // Two starts per column and side: the harness's (`LINE_OUT` in to `LINE_MIN_OUT`) and the device round's
        // "porch", a teleport PORCH_OUT blocks out at the doorway's height (10326 Door 1 on the Saga, 29c).
        for (const side of [-1, 1] as const) {
          const outcomes: LineOutcome[] = [];
          for (const col of columns.values()) {
            outcomes.push(await deviceLine(ctx, lineDrawn, treads, it.label, col, n, side, floorY, k, LINE_OUT, LINE_MIN_OUT, 'line', shutLeafCells));
            outcomes.push(await deviceLine(ctx, lineDrawn, treads, it.label, col, n, side, floorY, k, PORCH_OUT, PORCH_OUT, 'porch', shutLeafCells));
          }
          judgeSide(ctx, outcomes);
        }
        // Close the door (and its pair) again, so the next doorway is walked with every other part at rest, as a
        // child finds it. 5482 stacks four doors in one column (census 2026-11-16): left open, Door 1 - the floor
        // under Door 2 - had swung away when Door 2's lines were walked, and they fell 5.4 blocks through it. The reset is
        // the harness's, not play being judged: a fall on the way to the closing tap (a spot on the open leaf of a
        // stacked door) is not reported, as the lines' own teleports are not.
        ctx.quiet(['no-unprotected-fall', 'player-not-in-solid']);
        for (const j of [i, ...(it.pairs ?? [])]) {
          const leaf = findEntity(ctx.sim, ctx.player, { where: e => e.dynamic.get(IX.index) === j });
          if (leaf && leaf.dynamic.get(IX.open) === true) await tapPart(ctx, leaf, ix.items[j]?.label ?? `part ${j}`, () => leaf.dynamic.get(IX.open) !== true, pack);
          if (leaf && leaf.dynamic.get(IX.open) === true) ctx.note(`${it.label}: ${ix.items[j]?.label ?? j} could not be closed again after its lines; later doorways are walked with it open`);
        }
        await ctx.run(2);
        ctx.quiet([]);
      }
    },

    /**
     * A device round's tap, replayed: stand at `feet`, look at `at` (both blocks from the MODEL's corner,
     * `Placed.corner` - the device's pinned corner on a pack without a margin, as the round's notes give
     * them), tap what the view picks, and require the part labelled `label` to change:
     * `{ label, feet, at, recordedCell? }`. A tap that picks something else or that the runtime refuses is a
     * `tap-in-plain-view` violation carrying the refusal record (`craftmatic:ix_refused`: the eyes, the part and the collider cell that cut the line).
     *
     * `recordedCell`: the device HUD gave only the block cell, so the pose is every FLOOR-LEVEL legal standing
     * spot in that cell (`floorLevelInRecordedCell`: feet within `FLOOR_LEVEL_TOLERANCE` of the recorded height -
     * a spot on a step or a rim higher in the same cell is a different pose), the exact point first when it is
     * legal itself, each tapped with the recorded aim; the tap must move the part from a strict MAJORITY of them.
     * With no floor-level legal spot the exact point is replayed as the device stood (inside a collider: the old
     * pack's case); a tap that then moves the part proves nothing about the device's pose, and the step records
     * the replay as NOT TESTED (`tapPoseOf(state, label).untested`) for the regression's judge.
     */
    async tapPartFrom(step: AnyStep, ctx: StepContext) {
      const placed = placedOf(ctx), label = String(step['label']);
      const feet = step['feet'] as Vec3, at = step['at'] as Vec3;
      const index = pack.interactives?.items.findIndex(it => it.label === label) ?? -1;
      const part = findEntity(ctx.sim, ctx.player, { where: e => e.dynamic.get(IX.index) === index });
      if (!part) throw new Error(`tapPartFrom: no ${label}`);
      const a = placed.corner;
      const recorded = { x: a.x + feet.x, y: a.y + feet.y, z: a.z + feet.z };
      const rel = (v: Vec3): Vec3 => pt({ x: v.x - a.x, y: v.y - a.y, z: v.z - a.z });
      const legalExact = standsAt(ctx.sim.engine, ctx.player.dimension, recorded);
      const poses: Vec3[] = !step['recordedCell'] ? [recorded]
        : [...(legalExact ? [recorded] : []), ...floorLevelInRecordedCell(approachSpots(ctx.sim.engine, ctx.player, part), recorded).map(s => s.feet)];
      const replayIllegal = !poses.length;
      if (replayIllegal) poses.push(recorded);
      const state = (): string => JSON.stringify([part.dynamic.get(IX.open), part.properties.get(nsId(pack.namespace, 'angle'))]);
      const failures: string[] = [];
      let moved = 0;
      for (const pose of poses) {
        teleport(ctx.sim.host, ctx.player, pose);
        await ctx.run(4);
        lookAt(ctx.player, { x: a.x + at.x, y: a.y + at.y, z: a.z + at.z });
        const before = state();
        const picked = pick(ctx.sim.engine, ctx.player);
        if (picked.entity) ctx.sim.engine.emit('entityHitEntity', { damagingEntity: ctx.player, hitEntity: picked.entity });
        await ctx.run(10);
        if (state() !== before) { moved++; continue; }
        const refused = part.dynamic.get(nsId(pack.namespace, 'ix_refused'));
        const what = picked.entity === part ? (refused ? `the runtime refused it: ${String(refused)}` : 'it did not move') : `the view picked ${picked.entity?.typeId ?? picked.blockedBy ?? 'nothing'}`;
        failures.push(`from ${JSON.stringify(rel(ctx.player.location))} - ${what}`);
      }
      const record: TapPose = { spots: poses.length, moved, exactLegal: legalExact, ...(replayIllegal ? { untested: `no floor-level legal standing spot in the recorded HUD cell of ${JSON.stringify(feet)}; the exact point (inside a collider) was replayed` } : {}) };
      ctx.state[`tapPose:${label}`] = record;
      const tally = `${moved} of ${poses.length} ${step['recordedCell'] ? 'floor-level spot(s) in the recorded HUD cell' : 'spot(s)'}${replayIllegal ? ' (the exact, illegal point)' : ''}`;
      if (moved * 2 > poses.length) { ctx.note(`${label}: the tap moved it from ${tally}`); return; }
      ctx.violate({ invariant: 'tap-in-plain-view', message: `${label}: a tap moved it from only ${tally}: ${failures.slice(0, 3).join('; ')}`, evidence: { recorded: feet, at, record, failures } });
    },

    /**
     * A device round's standing spot, replayed: `{ label, feet }` (blocks from the MODEL's corner,
     * `Placed.corner`: the device's pinned corner on a pack without a margin). The player is put there and
     * settles; standing within a step of the spot while the model draws nothing within a jump under its feet
     * is standing on an INVISIBLE FLOOR over the model's drop - a child walks on and off its edge (76417's Gate 1, Saga round 2026-09-30i): `invisible-floor`.
     * A spot inside a collider (a guard over the drop) is noted, not stood on. `carryFrom` moves the spot with a part
     * (below).
     */
    async standOver(step: AnyStep, ctx: StepContext) {
      const placed = placedOf(ctx), feet = step['feet'] as Vec3, label = String(step['label'] ?? 'the spot');
      let a = placed.corner;
      // `carryFrom: { label, root }`: the spot was recorded beside that part, whose root sat at `root` (from the model's
      // corner) in the pack the device ran; the spot moves with the part's whole-block move (`deviceShift`). A part
      // that moved by a fraction leaves the spot uncarried: recorded as `ctx.state['carry:<label>']`, nothing stood.
      const carryFrom = step['carryFrom'] as { label: string; root: Vec3 } | undefined;
      if (carryFrom) {
        const index = pack.interactives?.items.findIndex(it => it.label === carryFrom.label) ?? -1;
        const part = findEntity(ctx.sim, ctx.player, { where: e => e.dynamic.get(IX.index) === index });
        if (!part) throw new Error(`standOver: no ${carryFrom.label} to carry the spot from`);
        const carry = deviceShift({ x: part.location.x - a.x, y: part.location.y - a.y, z: part.location.z - a.z }, carryFrom.root);
        ctx.state[`carry:${label}`] = carry;
        if (!carry.carried) { ctx.note(`${label}: ${carryFrom.label} sits ${carry.residual} block off a whole-block move of the recorded pack's; the spot cannot be carried`); return; }
        if (carry.shift.x || carry.shift.y || carry.shift.z) ctx.note(`${label}: ${carryFrom.label} moved ${JSON.stringify(carry.shift)} from the recorded pack's (model-corner frame); the spot moves with it`);
        a = { x: a.x + carry.shift.x, y: a.y + carry.shift.y, z: a.z + carry.shift.z };
      }
      const k = Math.max(1, placed.sizePct / 100), statics = staticDrawn(ctx, appearance, pack);
      const p = ctx.player, w = ctx.sim.engine.dimension(p.dimension);
      const q = { x: a.x + feet.x, y: a.y + feet.y, z: a.z + feet.z };
      const stood = (v: Vec3): Vec3 => pt({ x: v.x - a.x, y: v.y - a.y, z: v.z - a.z });
      if (w.overlapping({ x0: q.x - 0.3, y0: q.y + 0.01, z0: q.z - 0.3, x1: q.x + 0.3, y1: q.y + 1.8, z1: q.z + 0.3 }, 0.001)) {
        ctx.note(`${label}: the spot ${JSON.stringify(feet)} is inside a collider; nobody stands there`);
        return;
      }
      ctx.quiet(['no-unprotected-fall', 'player-not-in-solid']);
      teleport(ctx.sim.host, p, { x: q.x, y: q.y + 0.01, z: q.z });
      p.onGround = false;
      for (let t = 0; t < 60 && !p.onGround; t++) await ctx.run(1);
      await ctx.run(2);
      ctx.quiet([]);
      const y = p.location.y;
      if (p.onGround && y >= q.y - STEP_HEIGHT && modelDropUnder(statics, { x: p.location.x, z: p.location.z }, y, k)) {
        ctx.violate({ invariant: 'invisible-floor', message: `${label}: the player stands at ${JSON.stringify(stood(p.location))} (anchor-relative) on colliders with nothing drawn within a jump under its feet`, evidence: { feet: stood(p.location), spot: feet } });
        return;
      }
      ctx.note(`${label}: from ${JSON.stringify(feet)} the player ${p.onGround && y >= q.y - STEP_HEIGHT ? 'stands on a drawn floor' : `came down to ${JSON.stringify(stood(p.location))}`}`);
    },

    /** Let the figures live: `{ ticks }`; each must stay inside the model's box. */
    async figuresLive(step: AnyStep, ctx: StepContext) {
      const placed = placedOf(ctx), ticks = Number(step['ticks'] ?? 6000);
      const stay = figureStayBox(pack.placement, placed);
      // The child steps back out of the way (a figure yields a seat to a player within reach).
      teleport(ctx.sim.host, ctx.player, { x: placed.from.x - 6.5, y: placed.from.y, z: placed.from.z - 6.5 });
      const figs = [...ctx.sim.engine.entities.values()].filter(e => e.valid && /_fig\d+$/.test(e.typeId));
      const out = new Set<string>();
      // A creature's walk (FIG-09): the ground it covered, and every sample where it stood in a solid or over nothing.
      const creatures = figs.filter(fg => fg.families().includes(CREATURE_FAMILY));
      const walked = new Map<string, { path: number; last: Vec3; samples: number; off: Array<{ at: Vec3; why: string }> }>(creatures.map(fg => [fg.id, { path: 0, last: { ...fg.location }, samples: 0, off: [] }]));
      for (let t = 0; t < ticks; t += 20) {
        await ctx.run(20);
        for (const fg of creatures) {
          const w = walked.get(fg.id)!;
          if (!fg.valid || fg.ridingOn) continue;
          const l = fg.location;
          w.path += Math.hypot(l.x - w.last.x, l.z - w.last.z);
          w.last = { ...l };
          w.samples++;
          const box = fg.components['minecraft:collision_box'] as { width?: number; height?: number } | undefined;
          const half = (box?.width ?? 0.6) * fg.scale() / 2, height = (box?.height ?? 1) * fg.scale();
          const dim = ctx.sim.engine.dimension(fg.dimension);
          if (dim.overlapping({ x0: l.x - half, y0: l.y + 0.01, z0: l.z - half, x1: l.x + half, y1: l.y + height, z1: l.z + half }, 0.01)) w.off.push({ at: pt(l), why: 'inside a solid' });
          else if (!dim.overlapping({ x0: l.x - half, y0: l.y - STEP_HEIGHT, z0: l.z - half, x1: l.x + half, y1: l.y - 0.001, z1: l.z + half }, 0.0005)) w.off.push({ at: pt(l), why: `nothing within ${STEP_HEIGHT} under its feet` });
        }
        for (const fg of figs) {
          // A figure on a mount is where its mount takes it: the flyer companion's orbit runs outside the model on purpose.
          // A canon creature (FIG-09) roams the ground the set puts it on (11389's Rocky, 22 studs from the ship):
          // `creature-walks` / `creature-grounded` judge it, not the model's footprint.
          // A line-up figure the export set on the ground beside the model (no floor had room) is its counted fallback.
          if (!fg.valid || out.has(fg.id) || fg.ridingOn || walked.has(fg.id) || pack.placement.lineUpGround.includes(fg.typeId)) continue;
          const l = fg.location;
          if (l.x < stay.x0 || l.x > stay.x1 || l.z < stay.z0 || l.z > stay.z1 || l.y < placed.from.y - 1) {
            out.add(fg.id);
            ctx.violate({ invariant: 'figures-stay', message: `${fg.typeId} stands off the model (more than ${FIGURE_STAY_MARGIN} blocks past its footprint)`, evidence: { at: pt(l), box: stay } });
          }
        }
      }
      ctx.note(`figures lived ${ticks} ticks: ${figs.length} figures, ${figs.filter(fg => fg.ridingOn).length} seated at the end`);
      for (const fg of creatures) {
        const w = walked.get(fg.id)!;
        ctx.note(`creature ${fg.typeId}: walked ${r3(w.path)} blocks over ${w.samples} samples; ${w.off.length} off the walkable ground`);
        // A creature that roams covers at least a block in its life (a stroll is 2-6 cells; idles last 3-9 s).
        if (ticks >= CREATURE_WALK_MIN_TICKS && w.path < CREATURE_WALK_MIN_BLOCKS) ctx.violate({ invariant: 'creature-walks', message: `${fg.typeId} walked only ${r3(w.path)} blocks in ${ticks} ticks`, evidence: { at: pt(fg.location), path: r3(w.path) } });
        // One sample in a solid or over a drop could be a step in progress; more than a tenth is walking off the ground.
        if (w.off.length > Math.max(1, w.samples * 0.1)) ctx.violate({ invariant: 'creature-grounded', message: `${fg.typeId} stood off the walkable ground in ${w.off.length} of ${w.samples} samples`, evidence: { first: w.off.slice(0, 5) } });
      }
    },
  };
}

/**
 * How far (blocks) a reconstructed standing spot's feet may sit from the recorded height and still be the device's
 * pose: two collider sixteenths, a plate's top (3/16) against a rounded HUD height. A spot on a rim or a step in the
 * same block cell (0.68 higher on 10326's Door 3 handrail band) is a different pose, never the device's.
 */
export const FLOOR_LEVEL_TOLERANCE = 2 / 16;

/**
 * How far (blocks) a part may sit off a whole-block move of where a device round recorded it and still carry the
 * round's poses: the poses stand among colliders laid on whole blocks, so only a whole-block move keeps them where they
 * were against the walls, the threshold and the leaf. Positions are printed to 1/1000 in the cases.
 */
export const DEVICE_SHIFT_TOLERANCE = 0.01;

/** A device pose carried to a rebuild (`deviceShift`). */
export interface DeviceShift { shift: Vec3; residual: number; carried: boolean }

/**
 * The whole-block shift that carries a device round's poses to a rebuilt pack, read from the part they were taken at:
 * `now` is the part's root in this pack and `recorded` its root in the pack the device ran, both from the model's
 * corner (`Placed.corner`). A rebuild whose model lost or gained a block row on a low side (76417 after the 2026-11-15
 * audit fixes: 27 x 27 -> 26 x 24, every part one block lower in x) moves every part and collider by whole blocks; a
 * part that moved by a FRACTION (its own leaf or hinge changed) cannot carry the poses (`carried` false), and the case
 * must report that, not replay from the wrong place.
 */
export function deviceShift(now: Vec3, recorded: Vec3, tolerance = DEVICE_SHIFT_TOLERANCE): DeviceShift {
  const d = { x: now.x - recorded.x, y: now.y - recorded.y, z: now.z - recorded.z };
  const shift = { x: Math.round(d.x) + 0, y: Math.round(d.y) + 0, z: Math.round(d.z) + 0 };
  const residual = Math.round(Math.max(Math.abs(d.x - shift.x), Math.abs(d.y - shift.y), Math.abs(d.z - shift.z)) * 1e6) / 1e6;
  return { shift, residual, carried: residual <= tolerance };
}

/** What `tapPartFrom` tapped from (`ctx.state['tapPose:<label>']`). */
export interface TapPose { spots: number; moved: number; exactLegal: boolean; untested?: string }

/** The `tapPartFrom` record of a part's tap, if the scenario ran one. */
export function tapPoseOf(state: Record<string, unknown>, label: string): TapPose | undefined {
  return state[`tapPose:${label}`] as TapPose | undefined;
}

/**
 * Every legal target-picking spot in the integer block cell a device HUD recorded whose feet stand at the recorded
 * FLOOR level (within `FLOOR_LEVEL_TOLERANCE`), nearest first.
 */
export function floorLevelInRecordedCell(spots: readonly ApproachSpot[], recorded: Vec3): ApproachSpot[] {
  return spots.filter(s => Math.floor(s.feet.x) === Math.floor(recorded.x) && Math.floor(s.feet.z) === Math.floor(recorded.z)
    && Math.abs(s.feet.y - recorded.y) <= FLOOR_LEVEL_TOLERANCE + 1e-9)
    .sort((p, q) => Math.hypot(p.feet.x - recorded.x, p.feet.y - recorded.y, p.feet.z - recorded.z)
      - Math.hypot(q.feet.x - recorded.x, q.feet.y - recorded.y, q.feet.z - recorded.z));
}

/**
 * Columns of the placement where a car fits UNDER something: a floor within a
 * block of the vehicle's own base, open above it for at least a block, then a
 * collider span whose underside is 1 to 3 blocks over the floor. Nearest the
 * vehicle first; one per 2 x 2 area.
 */
function overhangTargets(ctx: StepContext, v: SimEntity): Vec3[] {
  const placed = placedOf(ctx), w = ctx.sim.engine.dimension(v.dimension), base = v.location.y;
  const out: Vec3[] = [], seen = new Set<string>();
  // One target per 2 x 2 columns, the pairs counted from the MODEL's corner (`Placed.corner`), not the world's
  // parity: a pack whose grid carries a margin puts the model a block further in, and pairs counted in the world
  // then picked the other column of each pair - a different course (10303's car drove into its coaster train and
  // hopped aboard, round 30zh). Zero shift where the pack has no margin, so those courses are unchanged.
  const dx = Math.floor(placed.corner.x - placed.anchor.x), dz = Math.floor(placed.corner.z - placed.anchor.z);
  for (let x = placed.from.x; x <= placed.to.x; x++) for (let z = placed.from.z; z <= placed.to.z; z++) {
    const floor = w.supportBelow(x + 0.5, base + 1, z + 0.5, 4);
    if (!Number.isFinite(floor) || Math.abs(floor - base) > 1) continue;
    let under = Infinity;
    for (let y = Math.floor(floor + 0.01); y <= Math.floor(floor) + 4; y++) {
      for (const b of w.shapeAt(x, y, z).collision) { const y0 = y + b.y0; if (y0 >= floor + 0.01 && y0 < under) under = y0; }
    }
    const clear = under - floor;
    if (clear < 1 || clear > 3) continue;
    const key = `${(x - dx) >> 1},${(z - dz) >> 1}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ x: x + 0.5, y: floor, z: z + 0.5 });
  }
  return out.sort((a, b) => Math.hypot(a.x - v.location.x, a.z - v.location.z) - Math.hypot(b.x - v.location.x, b.z - v.location.z));
}

/**
 * Steer a ridden scripted vehicle toward a point with the stick: forward, and
 * the stick's side against the heading error (the car runtime steers by the
 * stick's x). Stops at the point, after `maxTicks`, or when the car stalls.
 */
async function driveTo(ctx: StepContext, v: SimEntity, target: Vec3, maxTicks: number): Promise<void> {
  let stall = 0, last = { ...v.location };
  for (let t = 0; t < maxTicks && ctx.player.ridingOn === v; t++) {
    const dx = target.x - v.location.x, dz = target.z - v.location.z, dist = Math.hypot(dx, dz);
    if (dist < 0.6) break;
    const want = lookAngles({ x: dx, y: 0, z: dz }).yaw;
    const err = ((want - v.rotation.y + 540) % 360) - 180;
    ctx.player.rotation.y = v.rotation.y;
    ctx.sim.controls.set(ctx.player.id, { forward: dist < 3 ? 0.5 : 1, strafe: Math.max(-1, Math.min(1, -err / 30)), jump: false });
    await ctx.run(1);
    if (Math.hypot(v.location.x - last.x, v.location.z - last.z) < 0.005) { if (++stall > 40) break; } else stall = 0;
    last = { ...v.location };
  }
  ctx.sim.controls.set(ctx.player.id, { forward: 0, strafe: 0 });
  await ctx.run(20);
  ctx.note(`drove toward the overhang at ${JSON.stringify(pt(target))}: ended ${r3(Math.hypot(target.x - v.location.x, target.z - v.location.z))} blocks from it at ${JSON.stringify(pt(v.location))}`);
}

/** A craftmatic figure's entity type (`..._fig<N>`). */
export const FIGURE_TYPE = /_fig\d+$/;

/**
 * Every drawn box the placement's STATIC collider grid stands for, for attributing a doorway fall or stop:
 * the static actors (the shell and props) and every moving part that is NOT a passage (a window, cabinet,
 * lever, turnable or hinged section: "their closed part boxes stay in the static colliders",
 * docs/bedrock-interactivity.md) at its pose when first read - read it before any tap, while the parts
 * stand as the placement laid them (closed). Doors and gates are left out: the runtime re-lays their
 * cells (air when open). Figures are left out: they walk, and no collider stands for them. Until
 * 2026-09-30 every moving part was left out, so a collider standing for 41395's closed hinged section
 * read as "nothing is drawn there, the pack's colliders".
 */
export function staticDrawn(ctx: StepContext, appearance: AddonAppearance, pack: CraftmaticPack): DrawnBox[] {
  const key = 'craftmatic.staticDrawn';
  const cached = ctx.state[key] as DrawnBox[] | undefined;
  if (cached) return cached;
  const out: DrawnBox[] = [];
  for (const e of ctx.sim.engine.entities.values()) {
    if (!e.valid || e.isPlayer || FIGURE_TYPE.test(e.typeId)) continue;
    const ix = e.dynamic.get(ixKeys(pack.namespace).index);
    if (typeof ix === 'number' && (pack.interactives?.items[ix]?.blocking.length ?? 0) > 0) continue;
    const d = entityDrawn(appearance, e);
    if (d) out.push(...d);
  }
  ctx.state[key] = out;
  return out;
}

/**
 * Tap a moving part until it answers, as a child would: from the nearest spot
 * that picks it, then - when the runtime refused (a part tapped from behind its
 * wall says so on the action bar) - from the next spot, up to four. Returns
 * whether `changed` became true.
 *
 * With `pack`, a doorway that refuses to close on the child ("something is standing in the door - step out to
 * close it") is tapped again from OUTSIDE its closed cells: the child steps out of the doorway, as told. Until
 * 2026-09-30 every next spot was picked by distance alone, and where the colliders leave the doorway open
 * around a diagonal leaf (76417's Door 3 turned 90, once its yaw-turned walls stopped laying their bounding
 * boxes) all four spots stood in it.
 */
export async function tapPart(ctx: StepContext, part: SimEntity, label: string, changed: () => boolean, pack: CraftmaticPack): Promise<boolean> {
  const tried: Vec3[] = [], log: string[] = [];
  await nearEnoughToLoad(ctx, part, label);
  for (let attempt = 0; attempt < 4; attempt++) {
    // After a refusal the child steps IN FRONT of the part (where nothing solid hides it), as the refusal tells it to,
    // and out of the doorway when that is what the refusal says.
    const refused = String(part.dynamic.get(nsId(pack.namespace, 'ix_refused')) ?? '');
    const notWhere = pack && /step out to close it/.test(refused) ? inDoorway(ctx, pack, part) : undefined;
    const spot = attempt === 0 ? undefined : findApproach(ctx.sim.engine, ctx.player, part, undefined, tried, { inFront: true, ...(notWhere ? { notWhere } : {}) });
    if (attempt > 0) { if (!spot) break; teleport(ctx.sim.host, ctx.player, spot.feet); await ctx.run(1); }
    // The pick is judged after the pack had its say (`expectHit: false`): a tap that lands on a FIGURE in front of the
    // part is forwarded to the part by the runtime (interactives `use`), and one on a double door's other leaf moves
    // both. A pick of anything else that leaves the part as it was is the wrong-pick failure, as before.
    const refusedBefore = String(part.dynamic.get(nsId(pack.namespace, 'ix_refused')) ?? '');
    await CORE_HANDLERS['tap']!({ kind: 'tap', target: { where: (e: SimEntity) => e === part, label }, expectHit: false }, ctx);
    tried.push({ ...ctx.player.location });
    const picked = (ctx.state['lastTap'] as { entity?: SimEntity; blockedBy?: string; distance?: number } | undefined);
    const eye = ctx.player.headLocation();
    log.push(`${attempt === 0 ? 'here' : `spot ${attempt}`} ${JSON.stringify(pt(ctx.player.location))}: ${picked?.entity === part ? 'picked it' : picked?.entity ? `picked ${picked.entity.typeId}` : picked?.blockedBy ? `a block ${picked.blockedBy}` : 'picked nothing'}`);
    await ctx.run(10);
    const moved = changed();
    if (picked?.entity !== part) {
      const what = picked?.entity ? picked.entity.typeId : picked?.blockedBy ? `the block ${picked.blockedBy}` : 'nothing';
      // A NEW refusal on the part (its "<tick> <text>" changed) means the forwarded tap reached it and the part said why
      // it did not move (the child standing on the leaf): the pick was right, the refusal is the next attempt's to solve.
      // (2ecb8240 sweep: 76417's figure 6 resting on Door 3 with the child's eye inside its box, distance 0.)
      const reached = String(part.dynamic.get(nsId(pack.namespace, 'ix_refused')) ?? '') !== refusedBefore;
      if (moved && picked?.entity) ctx.note(`tap on ${label} picked ${what}; the pack passed it on to ${label} (${FIGURE_TYPE.test(picked.entity.typeId) ? 'a figure in front of it, forwarded' : 'a part that moves with it: the other leaf of a double door'})`);
      else if (reached && picked?.entity) ctx.note(`tap on ${label} picked ${what}; passed on to ${label}, which refused: ${String(part.dynamic.get(nsId(pack.namespace, 'ix_refused')))}`);
      else ctx.violate({ invariant: 'tap-target-reachable', message: `tap on ${label} picked ${what}`, evidence: { target: part.typeId, targetAt: part.location, eye, distance: picked?.distance } });
    }
    if (moved) return true;
  }
  ctx.note(`${label}: no tap changed it; ${log.join('; ') || 'no spot to tap from'}`);
  return false;
}

/**
 * A part beyond the simulation distance of the child is not loaded (quirk `unloaded-entity-invisible`): no tap can
 * pick it, and a scenario's selector cannot even find it - 300-400 % placements put parts 100+ blocks from where the
 * child placed. The child goes over first, as a child walks up to a big model: to the ground just outside the
 * placement's box nearest the part when the part loads from there, else onto the floor under the part itself. In a
 * walked run (`--walk`) that spot becomes the child's on-foot origin (it is noted): reaching a part a whole
 * simulation distance away is not what the walk measures.
 */
async function nearEnoughToLoad(ctx: StepContext, part: SimEntity, label: string): Promise<void> {
  const engine = ctx.sim.engine;
  if (!part.valid || engine.isEntityLoaded(part)) return;
  const placed = ctx.state[PLACED_KEY] as Placed | undefined;
  const w = engine.dimension(part.dimension);
  const edge = placed ? { x: Math.min(Math.max(part.location.x, placed.from.x - 2), placed.to.x + 3), y: placed.from.y, z: Math.min(Math.max(part.location.z, placed.from.z - 2), placed.to.z + 3) } : undefined;
  // Outside the box only when that spot is outside it on some axis (the clamp leaves an inside point inside).
  const outside = edge && placed && (edge.x < placed.from.x || edge.x > placed.to.x + 1 || edge.z < placed.from.z || edge.z > placed.to.z + 1);
  const floor = w.supportBelow(part.location.x, part.location.y + 1, part.location.z, 64);
  const spots = [...(outside && edge ? [edge] : []), { x: part.location.x, y: Number.isFinite(floor) ? floor : part.location.y, z: part.location.z }];
  for (const at of spots) {
    // A spot the child can STAND at: the free floor nearest the candidate, searched outward a few blocks (a teleport
    // into a collider is the device's push, not a walk-up).
    const s = w.withAllLoaded(() => {
      for (const r of [0, 1, 2, 3]) for (let k = 0; k < (r ? 8 : 1); k++) {
        const x = at.x + r * Math.cos(k * Math.PI / 4), z = at.z + r * Math.sin(k * Math.PI / 4);
        for (let from = at.y + 3; from >= at.y - 6; from -= 0.5) {
          const y = floorBelow(engine, part.dimension, x, from, z, 0.5);
          if (y !== undefined && standsAt(engine, part.dimension, { x, y, z })) return { x, y, z };
        }
      }
      return undefined;
    });
    if (!s) continue;
    teleport(ctx.sim.host, ctx.player, s);
    ctx.player.onGround = true;
    await ctx.run(2);
    if (engine.isEntityLoaded(part)) break;
  }
  ctx.note(`${label}: beyond the simulation distance of the child; it went over to ${JSON.stringify(pt(ctx.player.location))} first`);
  if (ctx.state[APPROACH_KEY] === 'walk') { ctx.state[FOOT_ORIGIN_KEY] = { ...ctx.player.location }; ctx.state[FOOTING_KEY] = 'foot'; }
}

/**
 * Whether a player standing with its feet at a point overlaps the closed cells of the doorway `part` is a leaf
 * of, or of a leaf paired with it (the runtime refuses to close a pair on anyone standing in either), at the
 * placed size and turn; undefined for a part that is no doorway.
 */
function inDoorway(ctx: StepContext, pack: CraftmaticPack, part: SimEntity): ((feet: Vec3) => boolean) | undefined {
  const ix = pack.interactives, index = Number(part.dynamic.get(ixKeys(pack.namespace).index));
  const it = ix?.items[index];
  if (!ix || !it?.leaf || !it.blocking.length) return undefined;
  const placed = placedOf(ctx), f = placed.sizePct / 100, a = placed.anchor;
  const blocks = [it, ...(it.pairs ?? []).map(j => ix.items[j]).filter(o => !!o?.leaf && !!o.blocking.length)]
    .flatMap(o => doorwayGeometry({ dims: ix.dims }, o!, f, placed.rotation as QuarterTurn).own);
  return feet => blocks.some(b => feet.x + 0.3 > a.x + b.x && feet.x - 0.3 < a.x + b.x + 1 && feet.z + 0.3 > a.z + b.z && feet.z - 0.3 < a.z + b.z + 1 && feet.y + 1.8 > a.y + b.y && feet.y < a.y + b.y + 1);
}

/** A doorway finding for the report (the model's, or the pack's). */
export interface DoorwayFinding { kind: 'HOLE' | 'STOP'; where: string; model: boolean; [k: string]: unknown }
/** The doorway findings a scenario collected. */
export const doorwayFindings = (state: Record<string, unknown>): DoorwayFinding[] => (state['doorwayFindings'] as DoorwayFinding[] | undefined) ?? [];
const finding = (ctx: StepContext, f: DoorwayFinding): void => { ctx.state['doorwayFindings'] = [...doorwayFindings(ctx.state), f]; };

/** How far (blocks) drawn geometry may sit from a collider that stands for it: the colliders are supersets on a 1/16 grid, their forms a quarter block at the coarsest. */
export const COLLIDER_SLACK = 0.25;

/**
 * Whether every solid a box meets stands for drawn geometry: each collider box the probe overlaps has a drawn
 * cube within `COLLIDER_SLACK` of it (a collider is a superset of its geometry), plus `shift` horizontally - the
 * re-lay's rounding at the placed size (`relayRounding`: a wall re-laid at 150 % lands up to half a block from
 * the geometry it stands for). No solid at all counts as the model's (nothing of the pack's is in the way).
 */
function colliderIsModels(w: VoxelWorld, statics: readonly DrawnBox[], probe: Box, shift = 0): boolean {
  const g = COLLIDER_SLACK, h = g + shift;
  const solids = w.solidsNear(probe, 0, 0, 0).filter(sd => !sd.unloaded && sd.x1 > probe.x0 + 1e-3 && sd.x0 < probe.x1 - 1e-3 && sd.y1 > probe.y0 + 1e-3 && sd.y0 < probe.y1 - 1e-3 && sd.z1 > probe.z0 + 1e-3 && sd.z0 < probe.z1 - 1e-3);
  return solids.every(sd => boxHits(statics, { x0: sd.x0 - h, y0: sd.y0 - g, z0: sd.z0 - h, x1: sd.x1 + h, y1: sd.y1 + g, z1: sd.z1 + h }));
}

/**
 * The world blocks the placement's TREAD plan wrote (invisible steps the planner lays above 100 %,
 * `bedrock-collider-scale.ts`), keyed "x,y,z". A collider that is a tread stands for no geometry by
 * design, so a doorway line it stops is the pack's, and the report names the tread as the cause.
 */
function treadKeys(ctx: StepContext, pack: CraftmaticPack): ReadonlySet<string> {
  const placed = placedOf(ctx), key = `craftmatic.treads.${placed.sizePct}:${placed.rotation}`;
  const cached = ctx.state[key] as Set<string> | undefined;
  if (cached) return cached;
  const out = new Set<string>();
  if (pack.placement.colliders) {
    for (const b of treadBlocksFor(pack.placement.colliders, placed.sizePct, placed.rotation as QuarterTurn)) out.add(`${placed.anchor.x + b.x},${placed.anchor.y + b.y},${placed.anchor.z + b.z}`);
  }
  ctx.state[key] = out;
  return out;
}

/** The tread blocks among the solids a box overlaps ("x,y,z" of each). */
function treadsIn(w: VoxelWorld, treads: ReadonlySet<string>, probe: Box): string[] {
  if (!treads.size) return [];
  const out = new Set<string>();
  for (const sd of w.solidsNear(probe, 0, 0, 0)) {
    if (sd.unloaded || !sd.block) continue;
    if (!(sd.x1 > probe.x0 + 1e-3 && sd.x0 < probe.x1 - 1e-3 && sd.y1 > probe.y0 + 1e-3 && sd.y0 < probe.y1 - 1e-3 && sd.z1 > probe.z0 + 1e-3 && sd.z0 < probe.z1 - 1e-3)) continue;
    const k = `${sd.block.x},${sd.block.y},${sd.block.z}`;
    if (treads.has(k)) out.add(k);
  }
  return [...out];
}

/**
 * Whether the MODEL draws a floor at a doorway's level where a line's feet lost it (`drawnFloor`: a drawn top
 * within a step under the doorway's floor, under the player's footprint), and whether that floor's edge lies
 * within the re-lay's `rounding` (`edgeMoved`: the model's own edge, moved by the whole-block re-lay - 31141's
 * upper doors open over the street). The footprint is read a little ahead of `lostAt` (0.3, along the walk)
 * when the feet stood at the level and walked off it, and at `lostAt` itself when they never did; a top smaller than
 * `minFoothold` (block², `MODEL_FOOTHOLD` at the size) is no floor; a turned cube's top is read over the footprint itself
 * (`drawnTopOver`), never its corner box.
 */
export function holeFloor(statics: readonly DrawnBox[], lostAt: Vec3, n: { x: number; z: number }, side: -1 | 1, floorY: number, everStood: boolean, rounding: number, minFoothold = 0): { drawnFloor: boolean; edgeMoved: boolean } {
  const drawnFloorAt = (d: number): boolean => {
    const q = { x: lostAt.x - n.x * side * d, z: lostAt.z - n.z * side * d };
    return statics.some(b => {
      if ((b.box.x1 - b.box.x0) * (b.box.z1 - b.box.z0) < minFoothold) return false; const top = drawnTopOver(b, q.x - 0.3, q.x + 0.3, q.z - 0.3, q.z + 0.3); return top !== undefined && top >= floorY - STEP_HEIGHT && top <= floorY + 0.1; });
  };
  // A line that never stood at the level (the device's teleport into the air past the model's edge: 42670 Door 3's
  // porch at 200 percent, 5 blocks out) fell where it STARTED; its footprint there is the one to read. Read 0.3
  // ahead, it clipped a drawn edge the box never stood over and blamed the pack for the model's drop (A-04).
  const ahead = everStood ? 0.3 : 0;
  const drawnFloor = drawnFloorAt(ahead);
  return { drawnFloor, edgeMoved: drawnFloor && rounding > 0 && !drawnFloorAt(ahead + rounding) };
}

/**
 * The smallest drawn top (block², at 100 %; times the size squared) the simulator reads as a FLOOR where it asks what
 * the model draws (`holeFloor`, the MODEL route of `--walk`): about 2 x 2 studs less a margin. A flower's leaf, a
 * stud or an antenna tip at a doorway's level is not a floor a child stands on (41703 Door 1 at 400 %: 0.15-block
 * leaves past its ledge; 11371's front at 100 %).
 */
export const MODEL_FOOTHOLD = 0.25;

/** The device round's "porch": a teleport this far out (blocks at 100 %) at the doorway's height, then a walk in. */
export const PORCH_OUT = 2.5;

/** Whether any drawn cube reaches into `q` (a turned cube by its own shape, `drawnReaches`). */
const boxHits = (boxes: readonly DrawnBox[], q: Box): boolean => boxes.some(d => drawnReaches(d, q));

/**
 * What one device line did. A HOLE is judged at once (a fall anywhere a child walks is a fall); a STOP the pack
 * is blamed for is `pending` until the side is judged (`judgeSide`).
 */
export interface LineOutcome { crossed: boolean; pending?: { message: string; evidence: Record<string, unknown> } }

/**
 * Judge one side of a doorway from its lines. A child STEERS through a doorway: a straight line in one column
 * that meets a jamb, a step or a re-laid wall while another column from the same side crosses is not a door
 * nobody can use - the harness judges passability by a route (`walkThroughDoorway`) and only holes by its
 * lines (`doorwayHoles`). So a pack-attributed stop is a violation only when NO line from that side crossed;
 * otherwise it is a note (the finding is kept, marked `steered`). Until 2026-09-30 every stopped column was
 * a violation, and 38 of the favourites' 66 doorway findings were edge columns of doorways a child walks through.
 */
export function judgeSide(ctx: Pick<StepContext, 'note' | 'violate' | 'state'>, outcomes: readonly LineOutcome[]): void {
  const crossed = outcomes.some(o => o.crossed);
  for (const o of outcomes) {
    if (!o.pending) continue;
    if (crossed) ctx.note(`${o.pending.message} - but another column from this side crosses (a child steers through it; not a failure)`);
    else ctx.violate({ invariant: 'doorway-line', message: `${o.pending.message}; no column from this side crosses`, evidence: o.pending.evidence });
  }
  if (crossed) for (const f of doorwayFindings(ctx.state)) if (outcomes.some(o => o.pending && f['pendingMessage'] === o.pending.message)) f['steered'] = true;
}

/** Why a stop is the pack's: its treads, or colliders with nothing drawn near them. */
function stopCause(tread: readonly string[]): string {
  return tread.length ? `the pack's TREAD at ${tread.join(' ')} blocks it` : 'nothing is drawn there, the pack\'s colliders block it';
}

/**
 * Whether the MODEL has no floor under a footprint: nothing drawn tops out between a jump (`JUMP_PEAK`, scaled)
 * under `floorY` and a little over it. A pack collider that stops a line there, or takes the room to stand
 * there, guards the model's own drop (`planDropGuards`: 76417's Gate 1 opens 17 blocks over the grass) - the
 * line would have fallen; the attribution is the model's, as a HOLE there is.
 */
function modelDropUnder(statics: readonly DrawnBox[], q: { x: number; z: number }, floorY: number, k: number): boolean {
  return !statics.some(d => { const top = drawnTopOver(d, q.x - 0.3, q.x + 0.3, q.z - 0.3, q.z + 0.3); return top !== undefined && top >= floorY - JUMP_PEAK * k && top <= floorY + 0.1; });
}

/** How a stop's obstacle is the model's: as drawn, or within the re-lay's rounding of what is drawn. */
function modelsObstacle(w: VoxelWorld, statics: readonly DrawnBox[], probe: Box, rounding: number): 'drawn' | 'relay' | undefined {
  if (colliderIsModels(w, statics, probe)) return 'drawn';
  return rounding > 0 && colliderIsModels(w, statics, probe, rounding) ? 'relay' : undefined;
}

/** The note for an obstacle the model draws. */
const sealedText = (how: 'drawn' | 'relay', rounding: number, sizePct: number): string => how === 'drawn'
  ? 'the model draws geometry where the player\'s box needs room (SEALED)'
  : `the model draws geometry within ${rounding} block of it, the shift of the whole-block re-lay at ${sizePct} percent (SEALED, RELAY)`;

/**
 * One device line: stand the player `LINE_OUT` blocks out on one side, at the
 * doorway's floor (in the air if nothing is there - the device's teleport),
 * and walk straight through, jumping where a jump helps. A fall past a jump
 * within a block of the leaf is attributed and reported at once; a stop is
 * attributed and returned for its side to judge.
 */
async function deviceLine(ctx: StepContext, statics: readonly DrawnBox[], treads: ReadonlySet<string>, label: string, col: Vec3, n: { x: number; z: number }, side: -1 | 1, floorY: number, k: number, outMax: number, outMin: number, kind: 'line' | 'porch', shutLeafCells: ReadonlySet<string> = new Set()): Promise<LineOutcome> {
  const p = ctx.player, w = ctx.sim.engine.dimension(p.dimension), placed = placedOf(ctx), rounding = relayRounding(placed.sizePct / 100);
  const along = (q: Vec3): number => ((q.x - col.x) * n.x + (q.z - col.z) * n.z) * -side;
  // The start, as the harness (`doorwayColumnLines`) and the device's teleport pick it: the farthest spot from
  // `LINE_OUT` in to `LINE_MIN_OUT` where the player's box is free within a jump over the doorway's floor - in
  // the air when nothing is there (the device's "porch" on 10326 was a teleport into the air).
  let start: Vec3 | undefined;
  for (let out = outMax * k; out >= outMin * k - 1e-9 && !start; out -= 1 / 8) {
    for (let up = 0.01; up <= 1.25 * k + 1e-9; up += 1 / 16) {
      const q = { x: col.x + n.x * side * out, y: floorY + up, z: col.z + n.z * side * out };
      if (!w.overlapping({ x0: q.x - 0.3, y0: q.y, z0: q.z - 0.3, x1: q.x + 0.3, y1: q.y + 1.8, z1: q.z + 0.3 }, 0.001)) { start = q; break; }
    }
  }
  const where = `${label} column ${Math.floor(col.x)},${Math.floor(col.z)} from ${side > 0 ? '+' : '-'} side${kind === 'porch' ? ` (porch, ${outMax} out)` : ''}`;
  if (!start && kind === 'porch') return { crossed: false };
  if (!start) {
    // Who took the room: the colliders the player's box meets at the harness's start, each judged by whether the
    // model draws geometry within a collider's superset slack of it.
    const q = { x: col.x + n.x * side * outMax * k, z: col.z + n.z * side * outMax * k };
    const standBox = { x0: q.x - 0.3, y0: floorY + 0.05, z0: q.z - 0.3, x1: q.x + 0.3, y1: floorY + 1.8, z1: q.z + 0.3 };
    const how = modelsObstacle(w, statics, standBox, rounding);
    const tread = treadsIn(w, treads, standBox);
    if (how) { ctx.note(`${where}: no room to stand ${LINE_MIN_OUT}-${LINE_OUT} blocks out - the MODEL's: ${sealedText(how, rounding, placed.sizePct)}`); finding(ctx, { kind: 'STOP', where, model: true, noRoom: true, ...(how === 'relay' ? { relay: true } : {}) }); return { crossed: false }; }
    if (modelDropUnder(statics, q, floorY, k)) { ctx.note(`${where}: no room to stand ${LINE_MIN_OUT}-${LINE_OUT} blocks out - the MODEL's drop: nothing is drawn within a jump under the doorway's floor there (GUARD)`); finding(ctx, { kind: 'STOP', where, model: true, noRoom: true, guard: true }); return { crossed: false }; }
    const message = `${where}: no room to stand on this side; ${stopCause(tread)}`;
    finding(ctx, { kind: 'STOP', where, model: false, noRoom: true, pendingMessage: message, ...(tread.length ? { tread } : {}) });
    return { crossed: false, pending: { message, evidence: { treads: tread } } };
  }
  ctx.quiet(['no-unprotected-fall', 'player-not-in-solid']);
  teleport(ctx.sim.host, p, start);
  p.onGround = false;
  const end = { x: col.x - n.x * side * 1.5 * k, z: col.z - n.z * side * 1.5 * k };
  let lowestNear = floorY, best = -Infinity, stall = 0, last = -Infinity, fellAt: Vec3 | undefined, stoppedAt: Vec3 | undefined;
  // Where the feet lost the doorway's level: the first point off the ground after the last one standing at it
  // (the start itself when the line began over nothing - the device's teleport into the air).
  let lostAt: Vec3 = { ...start }, standing = false, everStood = false;
  // The harness's line (`doorwayColumnLines`) jumps where a jump helps (`jumpHelps`: blocked at the feet a
  // short reach ahead, free a jump up - a sill, a step, a tread); so does a child. A line that never jumped
  // stopped at every riser past the step height and reported it as a wall (2026-09-30 triage).
  let jump = false, jumps = 0;
  for (let t = 0; t < 200; t++) {
    p.rotation.y = lookAngles({ x: end.x - p.location.x, y: 0, z: end.z - p.location.z }).yaw;
    ctx.sim.controls.set(p.id, { forward: 1, strafe: 0, jump });
    const before = { ...p.location };
    await ctx.run(1);
    const dx = end.x - p.location.x, dz = end.z - p.location.z, dl = Math.hypot(dx, dz) || 1;
    const movedH = Math.hypot(p.location.x - before.x, p.location.z - before.z);
    jump = p.onGround && movedH < 0.1 && jumpHelps(w, p.location, dx / dl, dz / dl);
    if (jump) jumps++;
    const atLevel = p.onGround && p.location.y >= floorY - STEP_HEIGHT - 1e-6;
    if (atLevel) { standing = true; everStood = true; }
    else if (standing && !p.onGround) { lostAt = before; standing = false; }
    const a = along(p.location);
    if (Math.abs(a) <= 1.0 * k && p.location.y < lowestNear) { lowestNear = p.location.y; if (floorY - lowestNear > JUMP_PEAK * k) fellAt ??= { ...p.location }; }
    best = Math.max(best, a);
    if (a >= 1.5 * k) break;
    if (a > last + 1e-3) { last = a; stall = 0; } else if (++stall > 30) { stoppedAt = { ...p.location }; break; }
  }
  ctx.sim.controls.set(p.id, { forward: 0 });
  await ctx.run(2);
  ctx.quiet([]);
  const drop = floorY - lowestNear;
  if (fellAt) {
    // Attribute: does the model DRAW a floor at the doorway's level where the feet lost it? A drawn top within a
    // step under the doorway's floor, under the footprint a little ahead of that point, is a floor the colliders lost;
    // nothing drawn there is the model's own hole (or a start over nothing). Above 100 % the re-lay can move the
    // floor's edge by `relayRounding` (half a block at 150 %): when the drawn floor itself ends within that distance
    // further on, the drop is the model's own edge, moved by the re-lay (31141's upper doors open over the street).
    const { drawnFloor, edgeMoved } = holeFloor(statics, lostAt, n, side, floorY, everStood, rounding, MODEL_FOOTHOLD * (placed.sizePct / 100) ** 2);
    const text = `${where}: fell ${r3(drop)} blocks at the door plane (HOLE)`;
    const evidence = { start: pt(start), lostAt: pt(lostAt), fellAt: pt(fellAt), floorY: r3(floorY), lowest: r3(lowestNear), jumps };
    if (drawnFloor && !edgeMoved) ctx.violate({ invariant: 'doorway-line', message: `${text}; the model draws a floor where the feet lost it, the pack's colliders do not`, evidence });
    else if (edgeMoved) ctx.note(`${text} - the MODEL's drop: its drawn floor ends within ${rounding} block of where the feet lost it, the edge the ${placed.sizePct} percent re-lay moves (RELAY)`);
    else ctx.note(`${text} - the MODEL's: nothing is drawn at the doorway's level where the feet lost it (${standing || lostAt !== start ? `at ${JSON.stringify(pt(lostAt))}` : 'the line started over nothing'}; landed y ${r3(lowestNear)})`);
    finding(ctx, { kind: 'HOLE', where, drop: r3(drop), model: !drawnFloor || edgeMoved, ...(edgeMoved ? { relay: true } : {}), start: pt(start), lostAt: pt(lostAt), landed: r3(lowestNear) });
    return { crossed: false };
  }
  if (best >= 0.7 * k) return { crossed: true };
  const at = stoppedAt ?? p.location;
  // What stopped it: the collider the box meets a step ahead. A collider is a SUPERSET of the geometry it stands for
  // (up to its sixteenth grid and its form's shape), so drawn geometry within `COLLIDER_SLACK` of the box ahead makes
  // the obstacle the model's.
  const ahead = { x: at.x - n.x * side * 0.15, z: at.z - n.z * side * 0.15 };
  const probe = { x0: ahead.x - 0.3, y0: at.y + 0.05, z0: ahead.z - 0.3, x1: ahead.x + 0.3, y1: at.y + 1.8, z1: ahead.z + 0.3 };
  const hit = w.overlapping(probe, 0.001);
  const how = modelsObstacle(w, statics, probe, rounding);
  const tread = treadsIn(w, treads, probe);
  const text = `${where}: stopped ${r3(-Math.min(0, best))} blocks before the door plane${hit?.block ? ` on ${hit.block.typeId} at ${hit.block.x},${hit.block.y},${hit.block.z}` : ''}`;
  const shut = hit?.block && shutLeafCells.has(`${hit.block.x},${hit.block.y},${hit.block.z}`);
  if (shut) {
    ctx.note(`${text} - the MODEL's: another door's shut leaf holds that cell of this doorway (OVERLAP)`);
    finding(ctx, { kind: 'STOP', where, model: true, overlap: true, start: pt(start), stoppedAt: pt(at), block: hit?.block });
    return { crossed: false };
  }
  if (how) {
    ctx.note(`${text} - the MODEL's: ${sealedText(how, rounding, placed.sizePct)}`);
    finding(ctx, { kind: 'STOP', where, model: true, start: pt(start), stoppedAt: pt(at), block: hit?.block, ...(how === 'relay' ? { relay: true } : {}) });
    return { crossed: false };
  }
  // A stop the pack would be blamed for, on a line that LOST the doorway's level before it: it stands more than a jump
  // under the doorway's floor, where nothing it meets can be what keeps the child from the door - no jump climbs back
  // to it. The fall is the finding, judged as a hole is, by whether the model draws a floor where the feet left the
  // level (a stop on the model's own geometry stays the model's, above). 6164's Door 1 at 400
  // percent (census 2026-11-16): its porch lines start in the air 10 blocks out, fall 2.3 blocks to the ground and
  // walk into the tread under the doorway; that tread was blamed, while the model draws nothing in front of the door.
  if (floorY - at.y > JUMP_PEAK + 1e-6) {
    const { drawnFloor, edgeMoved } = holeFloor(statics, lostAt, n, side, floorY, everStood, rounding, MODEL_FOOTHOLD * (placed.sizePct / 100) ** 2);
    const text = `${where}: lost the doorway's level ${everStood ? `at ${JSON.stringify(pt(lostAt))}` : '(the line started over nothing)'} and stopped ${r3(floorY - at.y)} blocks under its floor, ${r3(-Math.min(0, best))} before the door plane`;
    const evidence = { start: pt(start), lostAt: pt(lostAt), stoppedAt: pt(at), floorY: r3(floorY), jumps };
    if (drawnFloor && !edgeMoved) ctx.violate({ invariant: 'doorway-line', message: `${text}; the model draws a floor where the feet lost it, the pack's colliders do not (HOLE)`, evidence });
    else ctx.note(`${text} - the MODEL's: ${edgeMoved ? `its drawn floor ends within ${rounding} block of where the feet lost it, the edge the ${placed.sizePct} percent re-lay moves (RELAY)` : 'nothing is drawn at the doorway\'s level where the feet lost it'}`);
    finding(ctx, { kind: 'HOLE', where, drop: r3(floorY - at.y), model: !drawnFloor || edgeMoved, ...(edgeMoved ? { relay: true } : {}), start: pt(start), lostAt: pt(lostAt), landed: r3(at.y) });
    return { crossed: false };
  }
  // Past the stopping face: the player's centre sits half its width (0.3) short of the face, so a footprint centred
  // 0.65 on lies wholly past it (the cell a guard fills), and the floor the player stands on is not read.
  const beyond = { x: at.x - n.x * side * 0.65, z: at.z - n.z * side * 0.65 };
  if (!tread.length && modelDropUnder(statics, beyond, floorY, k)) {
    ctx.note(`${text} - the MODEL's drop: nothing is drawn within a jump under the doorway's floor ahead, the pack's collider guards it (GUARD)`);
    finding(ctx, { kind: 'STOP', where, model: true, guard: true, start: pt(start), stoppedAt: pt(at), block: hit?.block });
    return { crossed: false };
  }
  const message = `${text}; ${stopCause(tread)}`;
  finding(ctx, { kind: 'STOP', where, model: false, pendingMessage: message, start: pt(start), stoppedAt: pt(at), block: hit?.block, ...(tread.length ? { tread } : {}) });
  return { crossed: false, pending: { message, evidence: { start: pt(start), stoppedAt: pt(at), treads: tread, jumps } } };
}

/** The 100 % grid cells (`[x, y, z, 0, 16]`) a leaf's closed box touches (`InteractiveRuntimeItem.leaf`, model blocks). */
function leafCells100(leaf: { c: number[]; a: number[]; u: number[]; n: number[]; t: number }): Array<[number, number, number, number, number]> {
  const pts: number[][] = [];
  for (const s of [0, 1]) for (const t of [0, 1]) for (const d of [-0.5, 0.5]) pts.push([0, 1, 2].map(i => leaf.c[i]! + s * leaf.a[i]! + t * leaf.u[i]! + d * leaf.t * leaf.n[i]!));
  const lo = [0, 1, 2].map(i => Math.floor(Math.min(...pts.map(p => p[i]!)) + 1e-6)), hi = [0, 1, 2].map(i => Math.ceil(Math.max(...pts.map(p => p[i]!)) - 1e-6) - 1);
  const out: Array<[number, number, number, number, number]> = [];
  for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) out.push([x, y, z, 0, 16]);
  return out;
}
