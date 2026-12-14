/**
 * Driven vehicles' client-side motion: the wheels spin with the distance the
 * vehicle actually rolls, the front wheels steer with its turn rate, and the
 * body leans and squats - from the entity's own motion in Molang for a vehicle
 * the rider's client drives (a car, `input_ground_controlled`) or the server
 * moves (a hover rotorcraft), and from actor properties for one the
 * scripted-vehicle runtime teleports (a fixed-wing aircraft, a boat on its
 * swell), which knows its exact attitude.
 *
 * The rig is the compiler's (`CompileLdrawEntityOptions.vehicleRig`): every
 * bone hangs under `body`, each road wheel on its own `wheel_<n>` bone at its
 * axle. Angles follow the entity geometry's convention (the compiler's
 * `rotation = (-a, -b, c)` of a right-handed render frame, nose -Z, right +X):
 *
 *   - bone X +θ turns the top of a wheel toward the nose = rolling FORWARD,
 *     and lowers the nose of the body (so nose-UP is negative X);
 *   - bone Y +θ turns the nose to the vehicle's RIGHT;
 *   - bone Z +θ lifts the right side, i.e. rolls the body to its LEFT.
 *
 * Bedrock yaw grows clockwise seen from above (0 faces +Z, 90 faces -X), so a
 * rising `q.body_y_rotation` is a turn to the RIGHT. Molang trigonometry is in
 * degrees and every `v.` variable is set in `initialize` (an unset variable is
 * an error on every frame - pinball, 2026-09-24).
 */
import type { VehicleWheelBone } from './ldraw-entity-compiler.js';
import { floatActorProperty } from './bedrock-json.js';
import { pickVehiclePart, pickVehicleTap, vehicleSlideWorldPath, type VehiclePartParams, type VehiclePartRuntime, type VehicleSlideRuntime, type VehicleSlideSeatConfig } from './vehicle-parts.js';
import { COLLIDER_STATES, colliderBodyProbe, colliderFormKit, type ColliderBodyProbe, type EscapeOptions } from './collider-form.js';

declare const world: any;
declare const system: any;

/**
 * How a vehicle moves, for its animation (and its driver runtime): an aircraft
 * is a fixed wing or a rotor; a HOVER craft (a sail barge, a landspeeder, a
 * hovercraft) floats a fixed height over land and water alike; a FLYER is a
 * free-flying mount (11390's Flying Nimbus, set-canon.ts): the rotor's native
 * hover controller without its sound, flame or nose dip, hovering in place
 * when idle and bobbing gently.
 */
export type VehicleMotion = 'car' | 'boat' | 'plane' | 'rotor' | 'hover' | 'flyer';

/**
 * A flyer's idle bob, drawn by the client (Molang on the `body` bone, no
 * script): `AMPLITUDE_UNITS` geometry units (1/16 block) up and down over a
 * `DEGREES_PER_SECOND` sine, 120 = one breath every 3 s. A hover craft's bob
 * is the runtime's; a flyer is a native mount whose position the client owns.
 */
export const FLYER_BOB = { AMPLITUDE_UNITS: 1, DEGREES_PER_SECOND: 120 } as const;

const ROTOR_WORDS = /\b(helicopter|copter|heli|rotorcraft|gyrocopter|autogyro|drone|chopper|quadcopter)\b/i;
/**
 * Craft that float on repulsors or an air cushion instead of touching the
 * ground or displacing water. Jabba's Sail Barge is titled a "barge" but
 * hovers in the film (vehicle audit 2026-09-25: it shipped as a boat that
 * could not leave the water); a "speeder" is a hover bike, not a fixed wing.
 */
export const HOVER_WORDS = /\b(hover\w*|sail ?barge|land ?speeder|speeder(?: bike)?|pod ?racer|repulsor\w*|air ?cushion)\b/i;

/** The motion class of a playable kind: a hover title floats, an aircraft whose title names a rotorcraft hovers, any other flies on its wings. */
export function vehicleMotionOf(kind: 'car' | 'boat' | 'plane', label: string): VehicleMotion {
  if (HOVER_WORDS.test(label)) return 'hover';
  if (kind !== 'plane') return kind;
  return ROTOR_WORDS.test(label) ? 'rotor' : 'plane';
}

/** The lean/pitch/steer gains of each motion class, degrees per unit. Chosen to read on screen, not to model a suspension. */
export const VEHICLE_BODY_MOTION: Readonly<Record<VehicleMotion, {
  /** Roll per degree/second of yaw rate (positive = lean OUTWARD, a car's body roll; negative = bank INTO the turn). */
  rollPerYawRate: number; rollMax: number;
  /** Nose-up per block/s² of forward acceleration (a car squats; a boat's bow rises). */
  pitchPerAccel: number; pitchMax: number;
  /** Aircraft: nose follows the flight path angle; a rotorcraft instead dips its nose with forward speed. */
  flightPath: boolean; noseDownPerSpeed: number;
  /** Front wheels steer by this many degrees per degree/second of yaw rate, up to `steerMax`. */
  steerPerYawRate: number; steerMax: number;
}>> = {
  car: { rollPerYawRate: 0.045, rollMax: 4, pitchPerAccel: 0.35, pitchMax: 3, flightPath: false, noseDownPerSpeed: 0, steerPerYawRate: 0.35, steerMax: 28 },
  // A boat's lean, squat and swell come from the runtime (`boatStep`, the swell in `scriptedVehicleRuntime`) through the actor properties.
  boat: { rollPerYawRate: 0, rollMax: 0, pitchPerAccel: 0, pitchMax: 0, flightPath: false, noseDownPerSpeed: 0, steerPerYawRate: 0, steerMax: 0 },
  plane: { rollPerYawRate: -0.55, rollMax: 40, pitchPerAccel: 0, pitchMax: 30, flightPath: true, noseDownPerSpeed: 0, steerPerYawRate: 0.35, steerMax: 25 },
  rotor: { rollPerYawRate: -0.2, rollMax: 15, pitchPerAccel: 0, pitchMax: 14, flightPath: false, noseDownPerSpeed: 1.6, steerPerYawRate: 0, steerMax: 0 },
  // A hover craft's lean, pitch and bob come from the runtime (`carStep` on `HOVER`, the bob in `scriptedVehicleRuntime`).
  hover: { rollPerYawRate: 0, rollMax: 0, pitchPerAccel: 0, pitchMax: 0, flightPath: false, noseDownPerSpeed: 0, steerPerYawRate: 0, steerMax: 0 },
  // A flyer banks a little into a turn and keeps its nose level: a cloud has no nose to dip. Its bob is `FLYER_BOB`.
  flyer: { rollPerYawRate: -0.12, rollMax: 10, pitchPerAccel: 0, pitchMax: 0, flightPath: false, noseDownPerSpeed: 0, steerPerYawRate: 0, steerMax: 0 },
};

/** Round for Molang text, so the pack is stable byte for byte. */
const n = (v: number): string => String(Math.round(v * 10000) / 10000);

/**
 * The drive animation of one vehicle entity and the client-entity script lines
 * that feed it. `animations`/`animate`/`initialize`/`preAnimation` drop straight
 * into playable-addon's `ClientAnimations`; `file` is the resource pack's
 * `animations/<cid>.animation.json`.
 */
export function vehicleClientAnimation(cid: string, motion: VehicleMotion, wheels: readonly VehicleWheelBone[], scripted = motion === 'plane' || motion === 'boat' || motion === 'hover', parts?: { bones: Record<string, unknown>; initialize: string[]; preAnimation: string[] }): {
  id: string; file: unknown;
  client: { animations: Record<string, string>; animate: string[]; initialize: string[]; preAnimation: string[] };
} {
  const g = VEHICLE_BODY_MOTION[motion];
  const id = `animation.craftmatic.${cid}.drive`;
  const initialize = [
    'v.cm_wheel = 0.0;', 'v.cm_roll = 0.0;', 'v.cm_pitch = 0.0;', 'v.cm_steer = 0.0;',
    'v.cm_yaw_prev = q.body_y_rotation;', 'v.cm_yaw_rate = 0.0;', 'v.cm_speed_prev = 0.0;', 'v.cm_accel = 0.0;',
    'v.cm_dt = 0.05;', 'v.cm_dyaw = 0.0;', 'v.cm_dir = 1.0;',
  ];
  const preAnimation = [
    'v.cm_dt = math.max(q.delta_time, 0.001);',
    // Yaw rate from the body yaw, unwrapped across ±180, smoothed (degrees per second; + = turning right).
    'v.cm_dyaw = q.body_y_rotation - v.cm_yaw_prev;',
    'v.cm_dyaw = v.cm_dyaw > 180 ? v.cm_dyaw - 360 : (v.cm_dyaw < -180 ? v.cm_dyaw + 360 : v.cm_dyaw);',
    'v.cm_yaw_prev = q.body_y_rotation;',
    'v.cm_yaw_rate = math.lerp(v.cm_yaw_rate, math.clamp(v.cm_dyaw / v.cm_dt, -360, 360), 0.15);',
    // Rolling direction: the motion's component along the heading (forward = (-sin yaw, cos yaw)).
    'v.cm_dir = (q.movement_direction(0) * -math.sin(q.body_y_rotation) + q.movement_direction(2) * math.cos(q.body_y_rotation)) < -0.2 ? -1.0 : 1.0;',
    // Distance rolled, as degrees of a one-block wheel; a wheel of radius r turns v.cm_wheel / r.
    'v.cm_wheel = v.cm_wheel + v.cm_dir * q.ground_speed * v.cm_dt * 57.2958;',
    'v.cm_accel = math.lerp(v.cm_accel, (q.ground_speed - v.cm_speed_prev) / v.cm_dt * v.cm_dir, 0.1);',
    'v.cm_speed_prev = q.ground_speed;',
    `v.cm_roll = math.lerp(v.cm_roll, math.clamp(v.cm_yaw_rate * ${n(g.rollPerYawRate)}, -${n(g.rollMax)}, ${n(g.rollMax)}), 0.12);`,
    g.flightPath
      // Nose up = negative X: along the flight path angle, clamped.
      ? `v.cm_pitch = math.lerp(v.cm_pitch, -math.clamp(math.atan2(q.vertical_speed, math.max(q.ground_speed, 1.0)), -${n(g.pitchMax)}, ${n(g.pitchMax)}), 0.12);`
      : g.noseDownPerSpeed
        ? `v.cm_pitch = math.lerp(v.cm_pitch, math.clamp(q.ground_speed * ${n(g.noseDownPerSpeed)}, 0, ${n(g.pitchMax)}), 0.08);`
        : `v.cm_pitch = math.lerp(v.cm_pitch, -math.clamp(v.cm_accel * ${n(g.pitchPerAccel)}, -${n(g.pitchMax)}, ${n(g.pitchMax)}), 0.12);`,
    `v.cm_steer = math.lerp(v.cm_steer, math.clamp(v.cm_yaw_rate * ${n(g.steerPerYawRate)}, -${n(g.steerMax)}, ${n(g.steerMax)}), 0.2);`,
  ];
  if (scripted) {
    // A car, a boat or a fixed wing is moved by the scripted-vehicle runtime
    // (teleports), which writes its exact attitude - a boat's with its swell -
    // and wheel roll: nose-up pitch is negative X, a bank to the right (a
    // right turn) lowers the right side, i.e. negative Z.
    preAnimation.push(
      `v.cm_pitch = -q.property('${FLIGHT_PROPS.pitch}');`,
      `v.cm_roll = -q.property('${FLIGHT_PROPS.bank}');`,
      `v.cm_wheel = q.property('${FLIGHT_PROPS.wheel}');`,
    );
  }
  // A flyer breathes: its body rises and falls `FLYER_BOB.AMPLITUDE_UNITS` on a slow sine of the entity's life time.
  if (motion === 'flyer') { initialize.push('v.cm_bob = 0.0;'); preAnimation.push(`v.cm_bob = math.sin(q.life_time * ${n(FLYER_BOB.DEGREES_PER_SECOND)}) * ${n(FLYER_BOB.AMPLITUDE_UNITS)};`); }
  const bones: Record<string, unknown> = { body: { rotation: ['v.cm_pitch', 0, 'v.cm_roll'], ...(motion === 'flyer' ? { position: [0, 'v.cm_bob', 0] } : {}) } };
  for (const w of wheels) {
    const spin = `v.cm_wheel / ${n(Math.max(0.05, w.radiusBlocks))}`;
    bones[w.name] = { rotation: [spin, w.end === 1 && g.steerMax ? 'v.cm_steer' : 0, 0] };
  }
  // The doors, lids and cupboards the vehicle carries (vehicle-parts.ts `vehiclePartAnimation`).
  if (parts) { Object.assign(bones, parts.bones); initialize.push(...parts.initialize); preAnimation.push(...parts.preAnimation); }
  return {
    id,
    file: { format_version: '1.8.0', animations: { [id]: { loop: true, bones } } },
    client: { animations: { drive: id }, animate: ['drive'], initialize, preAnimation },
  };
}

// ─── Spaceship flight model (every scripted aircraft) ─────────────────────────

/**
 * Direct, spaceship-style control for every scripted aircraft (a fixed wing,
 * the X-wing, the Milano, any ship or spacecraft), in world blocks and
 * seconds. The user's words (2026-09-30): "more like spaceship less like
 * flight simulator ... there should be a way to go straight up or backwards".
 * Until then this was a flight model (take-off run, elevator pitch, stall,
 * landing) that a five-year-old on a touch phone could not fly. Now:
 *
 *   - the stick's forward/back is THRUST along the heading: forward up to
 *     `MAX_SPEED`, back straight BACKWARDS up to `REVERSE_SPEED`; hands off it
 *     slows to a stop (`BRAKE`) and HOVERS where it is - no stall, no glide,
 *     no take-off run, no lift that needs speed;
 *   - the stick's left/right TURNS it, at rest too (`TURN_RATE`);
 *   - Jump goes STRAIGHT UP (`CLIMB_SPEED`); Jump with the stick pulled back
 *     past `DESCEND_STICK`, or Jump pressed while the view looks down past
 *     `DIVE_PITCH_DEG` (the rider's camera, `VEHICLE_DYNAMIC.lookPitch`),
 *     goes STRAIGHT DOWN (`DESCEND_SPEED`) - the Nimbus's own "back + Jump"
 *     and "look down + Jump" (Sneak is the dismount and cannot be an input);
 *   - it settles onto the ground or water under it when it comes down there
 *     and lifts off again on Jump; on the ground it glides over a rise of up
 *     to `STEP_UP`;
 *   - with nobody aboard it brakes and sinks gently (`IDLE_SINK`) to the
 *     ground and parks, so an abandoned ship is never out of reach;
 *   - the body pitches with its climb and dive and banks into a turn
 *     (attitude only, drawn by the animation; nothing depends on it).
 *
 * A block in the way is the runtime's (`resolveMove`): a ship lifts itself
 * over a hill or a wall it is pushed into (`AUTO_CLIMB`), steps sideways round
 * a trunk it meets with a corner, and slides along a wall it meets at an
 * angle, instead of stopping dead.
 */
export const FLIGHT = {
  MAX_SPEED: 18, REVERSE_SPEED: 8, ACCEL: 12, BRAKE: 24,
  TURN_RATE: 80,
  CLIMB_SPEED: 8, DESCEND_SPEED: 8, VERTICAL_ACCEL: 24, IDLE_SINK: 3,
  AUTO_CLIMB: 8, STEP_UP: 1,
  /**
   * An empty ship sinking to park never comes down onto a player under its footprint (the rider who
   * just sneaked off and fell under it: the X-wing parked ON the child, Saga 30j s79, CMVT 15:28:07-11).
   * It holds `PARK_CLEARANCE` blocks over the head of anyone under it (a player is `PLAYER_HEIGHT`
   * tall, Minecraft's 1.8; the clearance is over a standing jump's 1.25) and sinks on when they walk out.
   */
  PLAYER_HEIGHT: 1.8, PARK_CLEARANCE: 1.5,
  PITCH_PER_CLIMB: 2.5, PITCH_PER_ACCEL: 0.8, PITCH_MAX: 20, BANK_PER_TURN: 0.25, BANK_MAX: 25, ATTITUDE_RATE: 60,
  /** Stick back past this (with Jump held) goes down instead of up. */
  DESCEND_STICK: -0.5,
  /** A view looking down past this many degrees when Jump is PRESSED goes down until Jump is let go. */
  DIVE_PITCH_DEG: 25,
  /** Sign of `inputInfo.getMovementVector().x` that means RIGHT (Minecraft's +x strafe is LEFT). */
  STICK_X_RIGHT: -1,
  /** Stick deflection under which an axis counts as centred. */
  DEADZONE: 0.15,
  /** Deflection that counts as FULL: a touch stick pushed to its rim reads 0.816 on the Pixel (2026-09-25). */
  STICK_FULL: 0.8,
} as const;
export type FlightParams = { readonly [K in keyof typeof FLIGHT]: number };

/**
 * One ship's state: world position, heading (degrees, Bedrock yaw), speed along
 * the heading (negative = backwards), vertical speed, whether it rests on the
 * ground, the attitude its animation shows, and the Jump latch (`jumpHeld`:
 * Jump was down last tick; `diving`: this press of Jump goes down).
 */
export interface FlightState { x: number; y: number; z: number; yaw: number; pitch: number; speed: number; vy: number; onGround: boolean; bank: number; jumpHeld: boolean; diving: boolean }
/**
 * The controlling rider's input this tick: the stick (`getMovementVector`,
 * forward = +y) and Jump; `rider` false = nobody aboard. `lookPitch` is where
 * the rider's VIEW looks (degrees, + = down), when a camera runtime reports it.
 */
export interface FlightInput { x: number; y: number; jump: boolean; rider: boolean; lookPitch?: number }
/** The ground under the ship: the top of the first solid or liquid block below (null: none within reach). */
export interface FlightTerrain { ground: number | null }
export type FlightEvent = 'takeoff' | 'landing';

/**
 * Advance one ship by `dt` seconds. Pure (the device runs this very text,
 * serialised into `scriptedVehicleRuntime`), so every behaviour above is
 * unit-tested off the device. Collisions are not here: the runtime sweeps
 * the footprint over the new pose and resolves it (`resolveMove`).
 */
export function flightStep(s: FlightState, input: FlightInput, terrain: FlightTerrain, P: FlightParams, dt: number): { state: FlightState; event?: FlightEvent } {
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  const toward = (v: number, target: number, rate: number): number => (v < target ? Math.min(target, v + rate) : Math.max(target, v - rate));
  const dz = (v: number): number => (Math.abs(v) < P.DEADZONE ? 0 : Math.max(-1, Math.min(1, v / P.STICK_FULL)));
  const rider = input.rider;
  const right = dz(rider ? input.x : 0) * P.STICK_X_RIGHT;
  const stick = dz(rider ? input.y : 0);
  const jump = rider && input.jump;
  let event: FlightEvent | undefined;
  // Jump's direction is decided as it is PRESSED by the view (look down = down) and
  // held until it is let go; the stick pulled back while it is held also goes down.
  const pressed = jump && !s.jumpHeld;
  const lookDown = (input.lookPitch ?? 0) > P.DIVE_PITCH_DEG;
  const diving = jump && (pressed ? lookDown : s.diving);
  const backDown = jump && stick <= P.DESCEND_STICK;
  const down = diving || backDown;
  // Thrust along the heading: forward, or straight backwards; hands off it stops and hovers.
  // While the stick is pulled back to go DOWN it gives no reverse thrust.
  const thrust = backDown ? 0 : stick;
  const target = thrust > 0 ? thrust * P.MAX_SPEED : thrust * P.REVERSE_SPEED;
  const braking = thrust === 0 || (Math.abs(s.speed) > 0.1 && Math.sign(thrust) !== Math.sign(s.speed));
  const before = s.speed;
  const speed = toward(s.speed, target, (braking ? P.BRAKE : P.ACCEL) * dt);
  // Turn at any speed, at rest too: a ship pivots on the spot.
  const turnRate = right * P.TURN_RATE;
  let yaw = s.yaw + turnRate * dt;
  yaw = ((yaw + 180) % 360 + 360) % 360 - 180;
  // Vertical: Jump up or down; hands off it holds its height; nobody aboard, it sinks gently and parks.
  const vTarget = jump ? (down ? -P.DESCEND_SPEED : P.CLIMB_SPEED) : rider ? 0 : -P.IDLE_SINK;
  let vy = toward(s.vy, vTarget, P.VERTICAL_ACCEL * dt);
  let onGround = s.onGround;
  if (onGround && vy > 0) { onGround = false; event = 'takeoff'; }
  const rad = yaw * Math.PI / 180;
  const x = s.x - Math.sin(rad) * speed * dt, z = s.z + Math.cos(rad) * speed * dt;
  let y = s.y + vy * dt;
  const g = terrain.ground;
  if (g !== null && y <= g) {
    // Down onto the ground or the water, or a rise under it while it rests there: it stands on it.
    if (!onGround && s.y > g + 0.01) event = 'landing';
    y = g; vy = 0; onGround = true;
  } else if (onGround && g !== null && g < s.y - 0.05) {
    // Off an edge while resting: it hovers there (a rider) or sinks on (nobody aboard).
    onGround = false;
  } else if (onGround && g === null) onGround = false;
  const accel = (speed - before) / dt;
  const pitch = toward(s.pitch, clamp(vy * P.PITCH_PER_CLIMB - accel * P.PITCH_PER_ACCEL, -P.PITCH_MAX, P.PITCH_MAX), P.ATTITUDE_RATE * dt);
  const bank = toward(s.bank, onGround ? 0 : clamp(turnRate * P.BANK_PER_TURN, -P.BANK_MAX, P.BANK_MAX), P.ATTITUDE_RATE * dt);
  return { state: { x, y, z, yaw, pitch, speed, vy, onGround, bank, jumpHeld: jump, diving }, ...(event ? { event } : {}) };
}

// ─── Boats ─────────────────────────────────────────────────────────────────────

/**
 * A boat on the water, run by the same script as the aircraft. Measured on
 * the Pixel (GameTest, 2026-09-25, 10365): the camel controller the boats used
 * (`input_ground_controlled` + `minecraft:buoyant`) floats but crawls at
 * 1.6-1.8 blocks/s on water whatever its movement value, and 1.26.30 rejects
 * the buoyant component's `simulate_fluid_physics`. So a boat is scripted:
 *
 *   - the stick's forward/back is the THROTTLE (forward up to `MAX_SPEED`,
 *     back slows it and then reverses at up to `REVERSE_SPEED`; hands off it
 *     coasts down on the water's drag);
 *   - left/right is the RUDDER, which bites with speed (a boat turns by moving
 *     water past its rudder) but keeps `RUDDER_AT_REST` of its bite at a
 *     standstill so a docked boat can still be pointed out;
 *   - Jump is a BOOST (`BOOST_SPEED` while held, cooling down after
 *     `BOOST_SECONDS`);
 *   - it rides the water's surface `DRAFT` deep, stops at a shore it runs
 *     into (beached: only reverse gets it off), and falls onto whatever is
 *     below when there is no water under it.
 */
export const BOAT = {
  MAX_SPEED: 8, BOOST_SPEED: 12, REVERSE_SPEED: 2.5, ACCEL: 3, BRAKE: 5, WATER_DRAG: 1.2, LAND_FRICTION: 12,
  TURN_RATE: 50, RUDDER_AT_REST: 0.35, RUDDER_SPEED: 4,
  BOOST_SECONDS: 3, BOOST_COOLDOWN: 4,
  DRAFT: 0.3, GRAVITY: 20,
  LEAN_PER_TURN: 0.12, LEAN_MAX: 7, SQUAT_PER_ACCEL: 1.2, SQUAT_MAX: 6,
  STICK_X_RIGHT: -1, DEADZONE: 0.15, STICK_FULL: 0.8,
} as const;
/** Every boat constant as a number (a per-type draft overrides `DRAFT`). */
export type BoatParams = { readonly [K in keyof typeof BOAT]: number };

/** One boat's state: position, heading, speed along the heading (negative = astern), the boost timers, and the attitude its animation shows. */
export interface BoatState { x: number; y: number; z: number; yaw: number; speed: number; vy: number; afloat: boolean; boost: number; cooldown: number; pitch: number; bank: number }
/** The water under and ahead of a boat: the water's surface under it (null: none), the top of the ground under it, and whether land stands at the waterline ahead or astern. */
export interface BoatWater { surface: number | null; ground: number | null; shoreAhead: boolean; shoreAstern: boolean }
export type BoatEvent = 'beached' | 'boost' | 'launched';

/** Advance one boat by `dt` seconds (pure; the device runs this text). */
export function boatStep(s: BoatState, input: FlightInput, water: BoatWater, P: BoatParams, dt: number): { state: BoatState; event?: BoatEvent } {
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  const toward = (v: number, target: number, rate: number): number => (v < target ? Math.min(target, v + rate) : Math.max(target, v - rate));
  const dz = (v: number): number => (Math.abs(v) < P.DEADZONE ? 0 : Math.max(-1, Math.min(1, v / P.STICK_FULL)));
  const right = dz(input.rider ? input.x : 0) * P.STICK_X_RIGHT;
  const throttle = dz(input.rider ? input.y : 0);
  let event: BoatEvent | undefined;
  const afloat = water.surface !== null;
  let { speed, boost, cooldown, vy } = s;
  cooldown = Math.max(0, cooldown - dt);
  boost = Math.max(0, boost - dt);
  if (input.rider && input.jump && afloat && boost <= 0 && cooldown <= 0) { boost = P.BOOST_SECONDS; cooldown = P.BOOST_SECONDS + P.BOOST_COOLDOWN; event = 'boost'; }
  const top = boost > 0 ? P.BOOST_SPEED : P.MAX_SPEED;
  const before = speed;
  if (afloat) {
    const target = throttle > 0 ? throttle * top : throttle < 0 ? throttle * P.REVERSE_SPEED : 0;
    // Throttle toward the target; against the motion it brakes; hands off the water's drag slows it.
    const rate = throttle === 0 ? P.WATER_DRAG : Math.sign(target - speed) !== Math.sign(speed) && speed !== 0 ? P.BRAKE : P.ACCEL * (boost > 0 ? 2 : 1);
    speed = toward(speed, target, rate * dt);
  } else {
    // Aground: it slides to a halt; reverse only works with water astern.
    speed = toward(speed, throttle < 0 && !water.shoreAstern ? throttle * 1 : 0, P.LAND_FRICTION * dt);
  }
  if (water.shoreAhead && speed > 0) { speed = 0; event = 'beached'; }
  if (water.shoreAstern && speed < 0) speed = 0;
  const bite = clamp(Math.abs(speed) / P.RUDDER_SPEED, P.RUDDER_AT_REST, 1) * (afloat ? 1 : 0);
  // Astern the rudder turns the stern: the bow swings the other way.
  const turnRate = right * P.TURN_RATE * bite * (speed < -0.1 ? -1 : 1);
  let yaw = s.yaw + turnRate * dt;
  yaw = ((yaw + 180) % 360 + 360) % 360 - 180;
  const rad = yaw * Math.PI / 180;
  let x = s.x - Math.sin(rad) * speed * dt, z = s.z + Math.cos(rad) * speed * dt, y = s.y;
  if (afloat) { y = water.surface! - P.DRAFT; vy = 0; }
  else if (water.ground !== null && s.y + vy * dt <= water.ground) { y = water.ground; vy = 0; }
  else { vy -= P.GRAVITY * dt; y = s.y + vy * dt; }
  if (afloat && !s.afloat && s.vy < -1) event = 'launched';
  const accel = (speed - before) / dt;
  const bank = toward(s.bank, clamp(turnRate * Math.abs(speed) / P.MAX_SPEED * P.LEAN_PER_TURN * 10, -P.LEAN_MAX, P.LEAN_MAX), 20 * dt);
  const pitch = toward(s.pitch, clamp(accel * P.SQUAT_PER_ACCEL, -P.SQUAT_MAX, P.SQUAT_MAX), 10 * dt);
  return { state: { x, y, z, yaw, speed, vy, afloat, boost, cooldown, pitch, bank }, ...(event ? { event } : {}) };
}

// ─── Cars ──────────────────────────────────────────────────────────────────────

/**
 * A car on the ground, run by the same script as the boats and aircraft.
 * Measured on the Pixel (real rider, 2026-09-25): the camel controller the
 * cars used (`input_ground_controlled`) cannot be steered by a touch stick.
 * Under `player_relative` - the scheme that made the stick turn the rider -
 * the rider's yaw turned by itself about 36 degrees every 4 ticks with the
 * stick held straight, and the car drove full circles in every camera mode;
 * under the default and `player_relative_strafe` schemes it drove straight
 * but the stick's left/right slid it SIDEWAYS without turning it; and it
 * stopped dead the moment the stick was released. So a car is scripted:
 *
 *   - the stick's forward/back is throttle and brake, then reverse from a
 *     stop; hands off it coasts down (`COAST`); with nobody aboard it brakes (`BRAKE`);
 *   - left/right steers, with full lock by `STEER_FULL_SPEED` and less of it
 *     at speed (`STEER_FADE`), reversed when backing up; at a standstill it
 *     PIVOTS slowly on the spot (`PIVOT_RATE`), so a car nosed into a corner
 *     or wedged between two walls can always be turned out of it;
 *   - Jump is a short boost (`BOOST_SPEED` for `BOOST_SECONDS`, then
 *     `BOOST_COOLDOWN`);
 *   - it follows the ground: up a step of at most `STEP_UP` (eased at
 *     `CLIMB_RATE`), off an edge it falls, and in water it crawls at
 *     `WATER_SPEED`; the body pitches with the slope under its wheels.
 *
 * Walls are the runtime's (`resolveMove`, since 2026-09-30): a car pushed
 * into a wall of up to `RISE_MAX` + `STEP_UP` scrambles up it at `CLIMB_RATE`
 * and holds that height for up to `CLIMB_HOLD_TICKS` while it drives on
 * (out of a two-block pit, onto a kerb of blocks), steps sideways round a
 * trunk it meets with a corner, and slides along a wall it meets at an
 * angle. A higher wall stops it; reverse or the pivot turns it away.
 */
export const CAR = {
  MAX_SPEED: 19, REVERSE_SPEED: 5, ACCEL: 7, BRAKE: 14, COAST: 2.5,
  BOOST_SPEED: 26, BOOST_SECONDS: 1.5, BOOST_COOLDOWN: 3,
  STEER_RATE: 110, STEER_FULL_SPEED: 5, STEER_FADE: 12, PIVOT_RATE: 45,
  STEP_UP: 1.05, CLIMB_RATE: 6, GRAVITY: 20, WATER_SPEED: 2,
  RISE_MAX: 1.1, CLIMB_HOLD_TICKS: 40,
  LEAN_PER_TURN: 0.04, LEAN_MAX: 4, SQUAT_PER_ACCEL: 0.35, SQUAT_MAX: 3,
  STICK_X_RIGHT: -1, DEADZONE: 0.15, STICK_FULL: 0.8,
} as const;
/** Every car constant as a number. */
export type CarParams = { readonly [K in keyof typeof CAR]: number };

/** One car's state: position, heading, speed along the heading (negative = reversing), vertical speed, the boost timers, and the attitude its animation shows. */
export interface CarState { x: number; y: number; z: number; yaw: number; speed: number; vy: number; onGround: boolean; boost: number; cooldown: number; pitch: number; bank: number }
/** The ground the car stands on: the top of the solid ground under its centre, nose and tail (null: none within reach), whether its wheels are in water, and its wheelbase (blocks). */
export interface CarTerrain { ground: number | null; groundFront: number | null; groundRear: number | null; inWater: boolean; wheelbase: number }
export type CarEvent = 'boost' | 'landed';

/** Advance one car by `dt` seconds (pure; the device runs this text). */
export function carStep(s: CarState, input: FlightInput, terrain: CarTerrain, P: CarParams, dt: number): { state: CarState; event?: CarEvent } {
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  const toward = (v: number, target: number, rate: number): number => (v < target ? Math.min(target, v + rate) : Math.max(target, v - rate));
  const dz = (v: number): number => (Math.abs(v) < P.DEADZONE ? 0 : Math.max(-1, Math.min(1, v / P.STICK_FULL)));
  const right = dz(input.rider ? input.x : 0) * P.STICK_X_RIGHT;
  const throttle = dz(input.rider ? input.y : 0);
  let event: CarEvent | undefined;
  let { speed, boost, cooldown, vy, onGround, y } = s;
  cooldown = Math.max(0, cooldown - dt);
  boost = Math.max(0, boost - dt);
  if (input.rider && input.jump && onGround && boost <= 0 && cooldown <= 0) { boost = P.BOOST_SECONDS; cooldown = P.BOOST_SECONDS + P.BOOST_COOLDOWN; event = 'boost'; }
  const before = speed;
  let turnRate = 0;
  if (onGround) {
    const top = terrain.inWater ? P.WATER_SPEED : boost > 0 ? P.BOOST_SPEED : P.MAX_SPEED;
    const target = throttle > 0 ? throttle * top : throttle < 0 ? Math.max(throttle * P.REVERSE_SPEED, -top) : 0;
    // Against the motion the stick brakes first; hands off it coasts down.
    const braking = throttle !== 0 && Math.abs(speed) > 0.1 && Math.sign(throttle) !== Math.sign(speed);
    // Nobody aboard (the rider got out at speed): the brakes, not a coast. An empty time machine
    // coasted 200 blocks from 91 mph on the Pixel (2026-09-25) and left the loaded terrain.
    const rate = throttle === 0 ? (input.rider ? P.COAST : P.BRAKE) : braking ? P.BRAKE : P.ACCEL * (boost > 0 ? 2 : 1);
    speed = toward(speed, target, rate * dt);
    // Steering bites with speed (full lock by STEER_FULL_SPEED), fades at speed, and reverses backing up;
    // near a standstill the pivot takes over, so a stopped car still turns (out of a corner or a wedge).
    const slow = clamp(Math.abs(speed) / P.STEER_FULL_SPEED, 0, 1);
    const bite = slow / (1 + Math.abs(speed) / P.STEER_FADE);
    turnRate = right * Math.max(P.STEER_RATE * bite, P.PIVOT_RATE * (1 - slow)) * (speed < -0.1 ? -1 : 1);
  }
  let yaw = s.yaw + turnRate * dt;
  yaw = ((yaw + 180) % 360 + 360) % 360 - 180;
  const rad = yaw * Math.PI / 180;
  let x = s.x - Math.sin(rad) * speed * dt, z = s.z + Math.cos(rad) * speed * dt;
  const g = terrain.ground;
  if (onGround && g !== null && g >= y - 0.05) {
    // On the ground, or a step under the centre: ease up onto it.
    y = g > y ? Math.min(g, y + P.CLIMB_RATE * dt) : g;
    vy = 0;
  } else {
    // Off an edge (or spawned above the ground): fall until it lands.
    vy -= P.GRAVITY * dt;
    y = y + vy * dt;
    if (g !== null && y <= g) { y = g; vy = 0; if (!onGround) event = 'landed'; onGround = true; } else onGround = false;
    if (g === null) onGround = false;
  }
  const accel = (speed - before) / dt;
  // Pitch: the slope under the wheels (nose up positive), plus a squat on the throttle.
  const slope = terrain.groundFront !== null && terrain.groundRear !== null && terrain.wheelbase > 0
    ? Math.atan2(terrain.groundFront - terrain.groundRear, terrain.wheelbase) * 180 / Math.PI : 0;
  const pitch = toward(s.pitch, clamp(slope + clamp(accel * P.SQUAT_PER_ACCEL, -P.SQUAT_MAX, P.SQUAT_MAX), -30, 30), 60 * dt);
  // Body roll leans OUT of a turn: a right turn lowers the left side (negative bank).
  const bank = toward(s.bank, clamp(-turnRate * P.LEAN_PER_TURN * Math.min(1, Math.abs(speed) / P.STEER_FULL_SPEED), -P.LEAN_MAX, P.LEAN_MAX), 20 * dt);
  return { state: { x, y, z, yaw, speed, vy, onGround, boost, cooldown, pitch, bank }, ...(event ? { event } : {}) };
}

// ─── Hover craft ───────────────────────────────────────────────────────────────

/**
 * A hover craft (a sail barge, a landspeeder, a hovercraft) is a car that
 * floats: the same `carStep`, fed the top of whatever is under it - ground OR
 * water - plus `RIDE_HEIGHT`, so it crosses a lake and a beach alike. It
 * glides (a low `COAST`), steers gently, floats over anything up to
 * `STEP_UP` (a block and a half), and sinks slowly off an edge (`GRAVITY`).
 * No wheels roll. Chosen to read as the sail barge of the film: a slow, heavy
 * glide, not a sports car.
 */
export const HOVER = {
  MAX_SPEED: 12, REVERSE_SPEED: 4, ACCEL: 4, BRAKE: 8, COAST: 1.2,
  BOOST_SPEED: 18, BOOST_SECONDS: 2, BOOST_COOLDOWN: 4,
  STEER_RATE: 70, STEER_FULL_SPEED: 2, STEER_FADE: 20, PIVOT_RATE: 40,
  STEP_UP: 1.6, CLIMB_RATE: 3, GRAVITY: 6, WATER_SPEED: 12,
  RISE_MAX: 1, CLIMB_HOLD_TICKS: 40,
  LEAN_PER_TURN: 0.08, LEAN_MAX: 6, SQUAT_PER_ACCEL: 0.8, SQUAT_MAX: 4,
  STICK_X_RIGHT: -1, DEADZONE: 0.15, STICK_FULL: 0.8,
  /** Height the hull floats above the ground or the water, blocks. */
  RIDE_HEIGHT: 1,
} as const;
/** Every hover constant as a number: the car's plus `RIDE_HEIGHT`. */
export type HoverParams = CarParams & { readonly RIDE_HEIGHT: number };

// ─── Swept footprint (collision) ───────────────────────────────────────────────

/**
 * The swept-footprint collision test every scripted vehicle runs after its
 * step. Before 2026-09-25 the runtime probed only the centre line (the ground
 * under the vehicle and one block ahead of its nose), so a wingtip, a wide
 * hull or a car's corner passed straight through a tree trunk or a pier.
 *
 *   - `SPACING`: the most two probe points on the perimeter or vertically
 *     through the clear band are apart, blocks. Under one block, so a trunk
 *     or a one-block tree crown cannot slip between two probes.
 *   - `MAX_POINTS`: perimeter probes at most; a bigger vehicle spreads them
 *     (a 36-block barge's 100-block perimeter still gets 0.9 spacing).
 *   - `SWEEP_STEP`: the most a probe point travels between two tested poses,
 *     blocks, so a 32 blocks/s aircraft (1.6 blocks a tick) cannot jump a trunk.
 *   - `MAX_SUBSTEPS`: poses tested per tick at most.
 *   - `SUPPORT_MAX_ROWS` / `SUPPORT_MAX_COLS`: the most rows along and lines
 *     across a car's or hover craft's footprint where the step it stands on is
 *     read (at `SPACING` up to these; A-12): 41395 (13.5 long) 15 x 5 points,
 *     42172 at 400 % (112 long) 25 x 5.
 *   - `CELL_KEEP_TICKS`: how long the runtime keeps what it read of a block
 *     cell (its solid span, water, or unloaded), ticks. Every probe of every
 *     tick reads through it, and a cell read is the same cell the next tick:
 *     re-read every tick, the footprint support rows and the sweep cost the
 *     McLaren 42172 ~110-130 `getBlock` a tick plus their property reads in
 *     the simulator, 8-9 ms a tick at rest with its driver and 19-27 ms
 *     driving on the Saga (round 2026-11-19a; round 30m's runtime 1-2 ms), and
 *     the phone's server fell to ~16 ticks a second. A block changed under a
 *     vehicle is seen at most this late (half a second).
 */
export const FOOTPRINT = { SPACING: 0.9, MAX_POINTS: 128, SWEEP_STEP: 0.8, MAX_SUBSTEPS: 4, SUPPORT_MAX_ROWS: 24, SUPPORT_MAX_COLS: 4, CELL_KEEP_TICKS: 10 } as const;
export type FootprintParams = { readonly [K in keyof typeof FOOTPRINT]: number };

/** Where a vehicle is for the footprint test: its reference point (the model's base centre), heading and nose-up pitch, degrees (Bedrock yaw). */
export interface FootprintPose { x: number; y: number; z: number; yaw: number; pitch: number }
/**
 * A vehicle's footprint: half its length (along the nose) and half its width,
 * blocks, and the band of heights above the reference point that must stay
 * clear (`lo` above what it may climb or float over, `hi` its roof).
 */
export interface VehicleFootprint { halfLength: number; halfWidth: number; lo: number; hi: number }

/**
 * Sweep a vehicle's footprint from one pose to the next and report the first
 * probe that ENTERS a solid block: a point is blocked only when it is solid
 * at the new pose and was not at the old one, so a vehicle spawned half in a
 * wall can still drive out of it. Pure (the device runs this text; `solid`
 * is its block lookup), so it is unit-tested off the device.
 */
export function sweepFootprint(from: FootprintPose, to: FootprintPose, fp: VehicleFootprint, solid: (x: number, y: number, z: number) => boolean, P: FootprintParams): { blocked: boolean; checks: number; at?: [number, number, number] } {
  const L = Math.max(0.05, fp.halfLength), W = Math.max(0.05, fp.halfWidth);
  const rad = (d: number): number => d * Math.PI / 180;
  const pointAt = (pose: FootprintPose, a: number, s: number, h: number): [number, number, number] => {
    const r = rad(pose.yaw), fx = -Math.sin(r), fz = Math.cos(r);
    // The vehicle's right (a right turn raises yaw): (-cos, -sin) in Bedrock's frame.
    const rx = -Math.cos(r), rz = -Math.sin(r);
    // Pitched, the band tilts about its LOW end: nose up raises the nose and
    // leaves the tail at the base (an aircraft rotates on its main gear; tilted
    // about its centre the Milano's tail dipped into the runway at 12 degrees and
    // every take-off roll "crashed", Pixel GameTest 2026-09-25); nose down the
    // other way round.
    const lift = Math.max(0, a * Math.tan(rad(Math.max(-60, Math.min(60, pose.pitch)))));
    return [pose.x + fx * a + rx * s, pose.y + lift + h, pose.z + fz * a + rz * s];
  };
  let dyaw = to.yaw - from.yaw;
  while (dyaw > 180) dyaw -= 360;
  while (dyaw < -180) dyaw += 360;
  const span = Math.max(0, fp.hi - fp.lo);
  const levels: number[] = [];
  // Four samples over a tall ship left multi-block gaps (the Milano crossed
  // a tree crown for 28 ticks). Keep height spacing independent of hull size.
  const nLevels = Math.max(1, Math.ceil(span / P.SPACING) + 1);
  for (let k = 0; k < nLevels; k++) levels.push(fp.lo + (nLevels === 1 ? 0 : span * k / (nLevels - 1)));
  // Perimeter probes as (along, side) offsets, each edge at <= SPACING, with the
  // edge's outward normal, and the heights each is probed at. Only the boundary
  // that enters NEW space is probed - a point moving inward (or along its edge)
  // sweeps space the vehicle itself covered, which was clear:
  //   - a point moving OUTWARD horizontally (the bow straight ahead, the half of
  //     the perimeter that swings outward in a turn): its whole face, every level;
  //   - any other point whose height changes (falling, rising, pitching): only
  //     the face that leads vertically - the band's FLOOR level going down, its
  //     ROOF level going up. The rest of its column was the vehicle's own. Skipping
  //     these points let a car descending a hill drop its rear band into the
  //     ledge behind it (42172 course); probing them at every level multiplied a
  //     cruising Milano's probes nine-fold (2,376 a tick, 8,040 at 2x, where the
  //     Pixel measured 890 probes at 20-24 ms of a 50 ms tick, world 924,
  //     2026-09-25). `scripts/_sweep_checks.ts` prints the counts per move.
  const perimeter = 4 * (L + W);
  const spacing = Math.max(P.SPACING, perimeter / P.MAX_POINTS);
  const allLevels = levels, floorLevel = [levels[0]!], roofLevel = [levels[levels.length - 1]!];
  const offsets: Array<[number, number, number[]]> = [];
  /** The levels the boundary point (a, s) with outward normal (na, ns) must be probed at, or undefined for none. */
  const leading = (a: number, s: number, na: number, ns: number): number[] | undefined => {
    const p0 = pointAt(from, a, s, 0), p1 = pointAt(to, a, s, 0);
    const r = rad(from.yaw), fx = -Math.sin(r), fz = Math.cos(r), rx = -Math.cos(r), rz = -Math.sin(r);
    const nx = fx * na + rx * ns, nz = fz * na + rz * ns;
    if ((p1[0] - p0[0]) * nx + (p1[2] - p0[2]) * nz > 1e-6) return allLevels;
    const dy = p1[1] - p0[1];
    return dy < -1e-6 ? floorLevel : dy > 1e-6 ? roofLevel : undefined;
  };
  // The leading boundary is tested CONTINUOUSLY between its probes (VEH-16): each stretch of an edge between two
  // neighbouring probes, one of them leading, is walked cell by cell at the target pose (`segments`, below). Probes
  // alone left gaps of up to `SPACING`: a post met off square pokes its corner between two bow probes (a 1-block
  // post at 19 degrees, up to 0.26 deep; at 45 degrees, 0.45), and once one probe sat a hundredth inside it - put
  // there by a sidestep along the bow - the "already inside at the old pose" rule let that probe and the whole post
  // through the hull: 60221 and 10786 crossed the course's pier post for 32 and 22 ticks (engine run 2026-10-08).
  const segments: Array<[number, number, number, number, number[]]> = [];
  const edge = (a0: number, s0: number, a1: number, s1: number, na: number, ns: number): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(a1 - a0, s1 - s0) / spacing));
    let prev: [number, number, number[] | undefined] | undefined;
    for (let k = 0; k <= n; k++) {
      const a = a0 + (a1 - a0) * k / n, s = s0 + (s1 - s0) * k / n;
      const at = leading(a, s, na, ns);
      if (at) offsets.push([a, s, at]);
      // A stretch with an end moving OUTWARD is walked at every level; a face that only rises or sinks (the floor or
      // the roof level) is not: a corner cannot poke into it sideways, and walking it would add ~40 % to a climbing
      // Milano's probes (2,853 -> 4,047 a tick at 2x).
      if (prev && (prev[2] === allLevels || at === allLevels)) segments.push([prev[0], prev[1], a, s, allLevels]);
      prev = [a, s, at];
    }
  };
  edge(L, -W, L, W, 1, 0); edge(L, W, -L, W, 0, 1); edge(-L, W, -L, -W, -1, 0); edge(-L, -W, L, -W, 0, -1);
  const travel = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) + Math.abs(rad(dyaw)) * Math.hypot(L, W);
  const steps = Math.min(P.MAX_SUBSTEPS, Math.max(1, Math.ceil(travel / P.SWEEP_STEP)));
  // `checks` is the number of target boundary samples tested. It intentionally
  // does not count the old-pose confirmation or the lazy occupancy-cache
  // lookups, so telemetry remains comparable across overlap outcomes.
  let checks = 0;
  let occupiedAtFrom: Set<string> | undefined;
  const cellKey = (p: readonly number[]): string => `${Math.floor(p[0]!)}:${Math.floor(p[1]!)}:${Math.floor(p[2]!)}`;
  const originalOccupiedCells = (): Set<string> => {
    if (occupiedAtFrom) return occupiedAtFrom;
    occupiedAtFrom = new Set<string>();
    // Every probed point's whole column at the old pose: "already occupied" means by any of the old boundary.
    for (const [a, s] of offsets) for (const h of levels) {
      const p = pointAt(from, a, s, h);
      if (solid(p[0], p[1], p[2])) occupiedAtFrom.add(cellKey(p));
    }
    return occupiedAtFrom;
  };
  /** The boundary point (a, s, h) at `pose` if it ENTERS a solid there (solid now, clear at the old pose), else undefined. */
  const enters = (pose: FootprintPose, a: number, s: number, h: number): [number, number, number] | undefined => {
    const p = pointAt(pose, a, s, h);
    checks++;
    if (!solid(p[0], p[1], p[2])) return undefined;
    const q = pointAt(from, a, s, h);
    if (solid(q[0], q[1], q[2])) return undefined;
    // A source-placed vehicle may start partly inside the model it was
    // extracted from. While it rises and moves out, a trailing point may
    // enter a voxel another part of the original boundary already occupied.
    // Permit no new occupied voxel: a new crown or ceiling still blocks.
    if (p[1] > q[1] + 1e-6 && originalOccupiedCells().has(cellKey(p))) return undefined;
    return p;
  };
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const pose: FootprintPose = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t, yaw: from.yaw + dyaw * t, pitch: from.pitch + (to.pitch - from.pitch) * t };
    for (const [a, s, at] of offsets) for (const h of at) {
      const p = enters(pose, a, s, h);
      if (p) return { blocked: true, checks, at: p };
    }
    // Between neighbouring probes: every cell the stretch crosses that neither end lies in, tested once at the
    // middle of its share of the stretch (the ends' own cells are the probes'): about one extra lookup per slanted
    // stretch that crosses a cell corner.
    for (const [a0, s0, a1, s1, at] of segments) for (const h of at) {
      const P = pointAt(pose, a0, s0, h), Q = pointAt(pose, a1, s1, h);
      const cuts: number[] = [];
      let axes = 0;
      for (let ax = 0; ax < 3; ax++) {
        const u = P[ax]!, v = Q[ax]!;
        if (Math.floor(u) === Math.floor(v)) continue;
        axes++;
        for (let c = Math.floor(Math.min(u, v)) + 1; c <= Math.floor(Math.max(u, v)); c++) cuts.push((c - u) / (v - u));
      }
      // Only a stretch crossing cell lines on two axes (an edge slanted to the grid) can pass a cell neither end is
      // in while it is under a block long: that is the corner poke. A stretch along one axis crosses at most one
      // line at `SPACING` 0.9, so it has no cell between its ends.
      // TODO(sweep-wide-spacing): past `MAX_POINTS` a big hull's stretches pass a block (the Milano at 2x: 1.44), and
      // one along an axis can skip a whole trunk cell; walking those too cost the climbing 2x Milano 2,853 -> 3,933
      // probes a tick, so they are left to the known sampling limit (docs/physics-architecture.md).
      if (axes < 2 || cuts.length < 2) continue;
      cuts.sort((x, y) => x - y);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const m = (cuts[i]! + cuts[i + 1]!) / 2;
        if (cuts[i + 1]! - cuts[i]! < 1e-9) continue;
        const p = enters(pose, a0 + (a1 - a0) * m, s0 + (s1 - s0) * m, h);
        if (p) return { blocked: true, checks, at: p };
      }
    }
  }
  return { blocked: false, checks };
}

// ─── Collision response: never stuck ───────────────────────────────────────────

/**
 * What the runtime does when the swept footprint blocks a move (2026-09-30:
 * "it's too easy to get fully stuck in place by hills / blocks"). Until then a
 * blocked move stopped the vehicle dead where it stood, whatever the angle -
 * a car brushing a wall at 10 degrees, a wingtip clipping a trunk, a ship
 * nosing into a grassy slope all froze. Now the move is tried again in these
 * shapes, the first clear one taken:
 *
 *   - `climb`: the move raised by the runtime's climb allowance (a ship lifts
 *     itself over a hill or a wall it is pushed into; a car scrambles onto a
 *     kerb), forward progress kept;
 *   - `deflect`: when only ONE half of the footprint (left or right of the
 *     centre line, each swept on its own) meets the block - a trunk or a post
 *     met with a corner or a wingtip - the move stepped sideways away from it
 *     by `DEFLECT_SHARE` of its length (at least `MIN_SIDESTEP`), forward
 *     progress kept, or that sidestep alone where the forward part is still
 *     blocked. A SHIP (`climbFirst`) deflects only when the block is NARROW -
 *     the solid cells joined to the hit cell in its own horizontal plane
 *     (8-connected) number at most `NARROW_CELLS`: a trunk, a post, a pole, a
 *     tree's crown, never a wall or a hill of any shape - and lifts over
 *     everything else. Until 2026-10-07 the halves alone decided, and a wall
 *     met 19 degrees off square meets one half first: the X-wing flown into a
 *     2-high hill or a 10-high wall "deflected" sideways along it, 0.63 blocks
 *     a tick, for 13-50 blocks and never lifted (Saga 30j, CMVT 15:19:25-31,
 *     15:21:04-09, 15:22:15-17); the simulator's course met every wall
 *     square-on, where both halves block, and passed. A ground vehicle has
 *     no lift, and a sidestep along a wall met at an angle is its way along
 *     (the McLaren's slide-along, Saga 30j): it keeps the halves' rule;
 *   - `slide`: one world axis of the move only (Minecraft's walls run along
 *     the axes), else the move turned up to `GLANCE_MAX_DEG` toward a slanted
 *     wall's line and shortened by the cosine; the speed scaled by the share
 *     of the move it keeps - along a wall met at an angle; square across the
 *     whole nose, a sidestep (speed kept) toward the nearer side within
 *     `OPEN_SIDE` where what it met ENDS (`sideOpen`: a trunk dead centre,
 *     a slanted wall's stair step wider than a narrow car);
 *   - `rise`: straight up by the climb allowance where it stands (the face of
 *     a wall too high to climb in one move) - only while the move PUSHES
 *     (`MIN_PROGRESS` of horizontal travel): a turn on the spot never rises.
 *     Until 2026-10-07 it did, so the X-wing turned with its tail against a
 *     post climbed 4-6 blocks to the post's top (Saga 30j, CMVT 15:17:11,
 *     15:22:49);
 *   - `pivot`: a turn on the spot whose swing meets a block turns instead
 *     about the END that met it (the hit's side of the centre: the tail
 *     against a post stays put and the nose swings; a nose against a wall,
 *     the tail), so a ship parked against something can still be turned;
 *   - `rest` (tried first, A-12 2026-11-15): a move that SINKS and is blocked
 *     taken at the height it starts from, when that is clear - the band rests on
 *     what is under it, so it is supported there. Until then every candidate
 *     below carried the sink the band refused, and a long car hung on the
 *     course hill's step by its band (41395, 42172, 75397) could not even back
 *     off: `blocked` keeps only the turn and the vertical move;
 *   - `blocked`: none is clear. The vertical move and the turn are kept when
 *     they are clear on their own, so a vehicle against a wall still turns
 *     away and still comes down.
 *
 * `climbFirst` orders a ship's tries climb, deflect, rise, slide (over a
 * hill or a slanted wall rather than along it, round a trunk); a ground
 * vehicle deflects and slides first, then climbs and rises; the pivot comes
 * last in either (nothing else applies to a pure turn). A candidate that
 * moves less than `MIN_PROGRESS` is skipped. Pure, serialised; `sweep` is
 * `sweepFootprint`, passed in (a serialised function references nothing
 * outside itself).
 */
export const MOVE = { DEFLECT_SHARE: 0.7, MIN_SIDESTEP: 0.1, MIN_PROGRESS: 0.002, GLANCE_STEP_DEG: 20, GLANCE_MAX_DEG: 60, GLANCE_PROBE: 1.5, NARROW_CELLS: 12, OPEN_SIDE: 2.5, OPEN_STEP: 0.5 } as const;
export type MoveParams = { readonly [K in keyof typeof MOVE]: number };
export type MoveResolution = 'clear' | 'rest' | 'climb' | 'deflect' | 'slide' | 'rise' | 'pivot' | 'blocked';

export function resolveMove(
  from: FootprintPose, to: FootprintPose, fp: VehicleFootprint, solid: (x: number, y: number, z: number) => boolean,
  P: FootprintParams, M: MoveParams, opts: { climb: number; climbFirst: boolean }, sweep: typeof sweepFootprint,
): { pose: FootprintPose; how: MoveResolution; kept: number; checks: number; at?: [number, number, number] } {
  let checks = 0;
  const clear = (p: FootprintPose): { ok: boolean; at?: [number, number, number] } => {
    const r = sweep(from, p, fp, solid, P);
    checks += r.checks;
    return r.blocked ? { ok: false, ...(r.at ? { at: r.at } : {}) } : { ok: true };
  };
  const first = clear(to);
  if (first.ok) return { pose: to, how: 'clear', kept: 1, checks };
  const at = first.at;
  // Sinking into what is under the band: it rests there, and the rest of the move (ahead, back, the turn) goes on.
  if (to.y < from.y - 1e-6) {
    const level = { ...to, y: from.y };
    if (clear(level).ok) return { pose: level, how: 'rest', kept: 1, checks, ...(at ? { at } : {}) };
  }
  const dx = to.x - from.x, dz = to.z - from.z, len = Math.hypot(dx, dz);
  let dyaw = to.yaw - from.yaw;
  while (dyaw > 180) dyaw -= 360;
  while (dyaw < -180) dyaw += 360;
  const progress = (p: FootprintPose): number => (len > 1e-9 ? ((p.x - from.x) * dx + (p.z - from.z) * dz) / (len * len) : 0);
  const tryClimb = (): FootprintPose | undefined => {
    if (!(opts.climb > 0) || len < M.MIN_PROGRESS) return undefined;
    const p = { ...to, y: to.y + opts.climb };
    return clear(p).ok ? p : undefined;
  };
  /** A pose moved `s` blocks along its own right (Bedrock: (-cos yaw, -sin yaw)). */
  const aside = (p: FootprintPose, s: number): FootprintPose => {
    const r = p.yaw * Math.PI / 180;
    return { ...p, x: p.x - Math.cos(r) * s, z: p.z - Math.sin(r) * s };
  };
  /**
   * Whether the block met is NARROW: the solid cells joined to the hit cell in its own horizontal
   * plane (8-connected, so a diagonal of blocks is one wall) number at most `NARROW_CELLS`. A trunk
   * (1), a 2x2 pillar, a 3x3 crown are; a wall or a hill of any shape or angle is not. Cell reads
   * only, no sweep: the runtime caches a tick's block lookups.
   */
  const narrow = (): boolean => {
    if (!at) return false;
    const y = at[1];
    const seen = new Set<string>([`${Math.floor(at[0])},${Math.floor(at[2])}`]);
    const queue: Array<[number, number]> = [[Math.floor(at[0]), Math.floor(at[2])]];
    while (queue.length) {
      const [cx, cz] = queue.pop()!;
      for (let ddx = -1; ddx <= 1; ddx++) for (let ddz = -1; ddz <= 1; ddz++) {
        if (!ddx && !ddz) continue;
        const nx = cx + ddx, nz = cz + ddz, key = `${nx},${nz}`;
        if (seen.has(key) || !solid(nx + 0.5, y, nz + 0.5)) continue;
        seen.add(key);
        if (seen.size > M.NARROW_CELLS) return false;
        queue.push([nx, nz]);
      }
    }
    return true;
  };
  const tryDeflect = (): FootprintPose | undefined => {
    // A ship steps round a NARROW block only (it lifts over everything else); a ground vehicle has no lift,
    // and a sidestep along a wall met at an angle is its way along (the McLaren's slide-along, Saga 30j).
    if (len < M.MIN_PROGRESS || (opts.climbFirst && !narrow())) return undefined;
    // Which half meets the block: each half of the footprint swept on its own (centred a quarter width out).
    const halfFp = { ...fp, halfWidth: fp.halfWidth / 2 }, q = fp.halfWidth / 2;
    const blockedHalf = (s: number): boolean => { const r = sweep(aside(from, s), aside(to, s), halfFp, solid, P); checks += r.checks; return r.blocked; };
    const right = blockedHalf(q), left = blockedHalf(-q);
    // Both halves: a wall across the way (a slide's or a climb's); neither: nothing to step round.
    if (right === left) return undefined;
    const shift = (right ? -1 : 1) * M.DEFLECT_SHARE * Math.max(len, M.MIN_SIDESTEP);
    for (const p of [aside(to, shift), aside({ ...to, x: from.x, z: from.z }, shift)]) if (clear(p).ok) return p;
    return undefined;
  };
  /** Set when `trySlide` stepped sideways round something that ends beside the vehicle: the push goes on (speed kept). */
  let sidestepped = false;
  /**
   * The side (1 right, -1 left) where something square across the whole nose ENDS within `OPEN_SIDE` blocks: the
   * footprint stepped that far across in `OPEN_STEP` steps (every step swept from where it stands, so it never
   * steps through a wall beside it) finds room ahead: this tick's push is clear from there. The nearer side
   * wins, the right on a tie; undefined: a wall across the way.
   */
  const sideOpen = (): 1 | -1 | undefined => {
    if (len < M.MIN_PROGRESS) return undefined;
    // A cheap look first (cell reads, cached per tick): a side with no gap at all just past the nose - every point
    // from the centre line out to `OPEN_SIDE` past the side, at the band's floor, middle and roof, solid - is a
    // wall, and is not searched. Searched every tick a car pushed into a wall, the sweeps below raised its p95 from
    // ~50 probes a tick to ~450-780 (vehicle course, 2026-10-11).
    const r0 = from.yaw * Math.PI / 180, fx = -Math.sin(r0), fz = Math.cos(r0), rx = -Math.cos(r0), rz = -Math.sin(r0);
    const L = Math.max(0.05, fp.halfLength), ux = dx / len, uz = dz / len;
    const heights = [fp.lo + 0.05, (fp.lo + fp.hi) / 2, Math.max(fp.lo + 0.05, fp.hi - 0.05)];
    const gap = (sgn: number): boolean => {
      for (let b = 0; b <= fp.halfWidth + M.OPEN_SIDE + 1e-9; b += M.OPEN_STEP) {
        const x = from.x + fx * L + rx * sgn * b + dx + ux * 0.05, z = from.z + fz * L + rz * sgn * b + dz + uz * 0.05;
        let open = true;
        for (const h of heights) { checks++; if (solid(x, from.y + h, z)) { open = false; break; } }
        if (open) return true;
      }
      return false;
    };
    const reachable: Record<string, boolean> = { '1': gap(1), '-1': gap(-1) };
    // Then the search: the footprint stepped across `OPEN_STEP` at a time (each step swept from the last), and from
    // each place this tick's push swept ahead.
    for (let d = M.OPEN_STEP; d <= M.OPEN_SIDE + 1e-9; d += M.OPEN_STEP) {
      for (const sgn of [1, -1] as const) {
        if (!reachable[sgn]) continue;
        const at = aside(from, sgn * d);
        const across = sweep(aside(from, sgn * (d - M.OPEN_STEP)), at, fp, solid, P);
        checks += across.checks;
        // Blocked stepping across: nothing further that way is reachable.
        if (across.blocked) { reachable[sgn] = false; continue; }
        const ahead = sweep(at, { ...at, x: at.x + dx, z: at.z + dz }, fp, solid, P);
        checks += ahead.checks;
        if (!ahead.blocked) return sgn;
      }
    }
    return undefined;
  };
  const trySlide = (): FootprintPose | undefined => {
    const axes: Array<[number, FootprintPose]> = [
      [Math.abs(dx), { ...to, z: from.z }],
      [Math.abs(dz), { ...to, x: from.x }],
    ];
    axes.sort((a, b) => b[0] - a[0]);
    for (const [moved, p] of axes) if (moved >= M.MIN_PROGRESS && clear(p).ok) return p;
    // A wall across the way at a SLANT (a diagonal of blocks): one EDGE of the footprint has more room ahead
    // than the other (its outer quarter swept on its own up to `GLANCE_PROBE` blocks along the move: whole
    // halves both reach the diagonal's middle cells and read the same); the move is
    // turned toward the roomier side, `GLANCE_STEP_DEG` at a time up to `GLANCE_MAX_DEG`, shortened by the
    // cosine - the share of the push a real scrape along it keeps. A wall square across the way leaves both
    // halves the same room: no glance, so a car nosed into a wall does not crawl sideways along it.
    if (len < M.MIN_PROGRESS) return undefined;
    const ux = dx / len, uz = dz / len;
    const edgeFp = { ...fp, halfWidth: fp.halfWidth / 4 }, q = fp.halfWidth * 0.75;
    const room = (s: number): number => {
      let best = 0;
      for (let f = M.GLANCE_PROBE / 4; f <= M.GLANCE_PROBE + 1e-9; f += M.GLANCE_PROBE / 4) {
        const r = sweep(aside(from, s), aside({ ...from, x: from.x + ux * f, z: from.z + uz * f }, s), edgeFp, solid, P);
        checks += r.checks;
        if (r.blocked) break;
        best = f;
      }
      return best;
    };
    const right = room(q), left = room(-q);
    // The vehicle's right in the world (Bedrock: (-cos yaw, -sin yaw)).
    const ry = from.yaw * Math.PI / 180, rx = -Math.cos(ry), rz = -Math.sin(ry);
    if (Math.abs(right - left) < M.GLANCE_PROBE / 4 - 1e-9) {
      // Square across the WHOLE nose. Either a wall across the way (it holds, below: a car nosed into a wall does not
      // crawl along it) or something that ends within `OPEN_SIDE` of a side: a trunk met dead centre, or a stair
      // step of a slanted wall at least as wide as the vehicle - a narrow car (10303's, 10796's: 1.9-2.5 wide) sat
      // square in a 30-degree wall's two-block step, and centred on the course's trunk, and stopped dead where
      // every wider car glanced past (engine run 2026-10-08). The way out is the nearer side where the whole
      // footprint, stepped across (each step swept), has room ahead; the nearest wins, the right on a tie. It
      // steps that way by the deflect's share of the push and keeps its speed, as a deflect does.
      const open = sideOpen();
      if (!open) return undefined;
      const step = open * Math.max(M.DEFLECT_SHARE * len, M.MIN_SIDESTEP);
      const side = { ...to, x: from.x + rx * step, z: from.z + rz * step };
      if (!clear(side).ok) return undefined;
      sidestepped = true;
      return side;
    }
    // Turn the move toward the roomier half.
    const toward = right > left ? 1 : -1;
    for (let deg = M.GLANCE_STEP_DEG; deg <= M.GLANCE_MAX_DEG + 1e-9; deg += M.GLANCE_STEP_DEG) {
      const t = deg * Math.PI / 180, c = Math.cos(t), sn = Math.sin(t);
      const turned = [1, -1].map(sgn => ({ x: (dx * c - dz * sn * sgn) * c, z: (dx * sn * sgn + dz * c) * c }))
        .filter(d => (d.x * rx + d.z * rz) * toward > 0);
      for (const d of turned) {
        const p = { ...to, x: from.x + d.x, z: from.z + d.z };
        if (clear(p).ok) return p;
      }
    }
    // Pinned by a stair corner of the diagonal (every turned move meets it): edge sideways toward the room.
    const step = toward * Math.max(M.DEFLECT_SHARE * len, M.MIN_SIDESTEP);
    const side = { ...to, x: from.x + rx * step, z: from.z + rz * step };
    return clear(side).ok ? side : undefined;
  };
  const tryRise = (): FootprintPose | undefined => {
    // Only a PUSH rises (the face of a wall ahead): a turn on the spot against a post is not a reason to go up.
    if (!(opts.climb > 0) || len < M.MIN_PROGRESS) return undefined;
    const p = { x: from.x, y: from.y + opts.climb, z: from.z, yaw: from.yaw, pitch: to.pitch };
    return clear(p).ok ? p : undefined;
  };
  const tryPivot = (): FootprintPose | undefined => {
    if (len >= M.MIN_PROGRESS || Math.abs(dyaw) < 1e-3 || !at) return undefined;
    // Which end met the block: the hit's offset along the heading. The turn is retried about that end
    // (it stays where it is; the other end swings), i.e. the centre moves from end + L·f0 to end + L·f1.
    const r0 = from.yaw * Math.PI / 180, r1 = to.yaw * Math.PI / 180;
    const f0x = -Math.sin(r0), f0z = Math.cos(r0), f1x = -Math.sin(r1), f1z = Math.cos(r1);
    const end = (at[0] - from.x) * f0x + (at[2] - from.z) * f0z < 0 ? -1 : 1;
    const L = Math.max(0.05, fp.halfLength);
    const p = { ...to, x: from.x + end * L * (f0x - f1x), z: from.z + end * L * (f0z - f1z) };
    return clear(p).ok ? p : undefined;
  };
  // A ship goes OVER what it meets (climb, then up the face) before it scrapes along it; a trunk met with a
  // wingtip is still stepped round first. A ground vehicle steps round and slides before it scrambles up.
  // A pure turn reaches none of those (each needs a push) and pivots.
  const order: Array<[MoveResolution, () => FootprintPose | undefined]> = opts.climbFirst
    ? [['climb', tryClimb], ['deflect', tryDeflect], ['rise', tryRise], ['slide', trySlide], ['pivot', tryPivot]]
    : [['deflect', tryDeflect], ['slide', trySlide], ['climb', tryClimb], ['rise', tryRise], ['pivot', tryPivot]];
  for (const [how, attempt] of order) {
    const p = attempt();
    if (p) return { pose: p, how, kept: how === 'slide' ? (sidestepped ? 1 : Math.max(0, Math.min(1, progress(p)))) : how === 'rise' || how === 'pivot' ? 0 : 1, checks, ...(at ? { at } : {}) };
  }
  // Blocked: keep the turn and the vertical move where they are clear on their own.
  const fallbacks: FootprintPose[] = [
    { x: from.x, y: to.y, z: from.z, yaw: to.yaw, pitch: to.pitch },
    { x: from.x, y: to.y, z: from.z, yaw: from.yaw, pitch: to.pitch },
    { x: from.x, y: from.y, z: from.z, yaw: to.yaw, pitch: to.pitch },
  ];
  for (const p of fallbacks) if (clear(p).ok) return { pose: p, how: 'blocked', kept: 0, checks, ...(at ? { at } : {}) };
  return { pose: { ...from, pitch: to.pitch }, how: 'blocked', kept: 0, checks, ...(at ? { at } : {}) };
}

// ─── Headlights ────────────────────────────────────────────────────────────────

/**
 * Real light ahead of a driven vehicle at night, instead of the night vision
 * the riders used to get: ONE invisible light block (`minecraft:light_block_<LEVEL>`)
 * held `AHEAD` blocks in front of the nose at `HEIGHT` above the base, moved
 * when the vehicle crosses into a new cell (at most every `EVERY_TICKS`), and
 * removed when the rider leaves, the vehicle parks for `PARK_TICKS`, or day
 * comes. The cell is written to the vehicle's `craftmatic:headlight` dynamic
 * property, so a light left by a closed world is removed on the next load.
 * Only an AIR cell takes the light; a block in the way keeps the old one.
 * Night is the time of day from `DUSK` to `DAWN` (Minecraft ticks, 0 = sunrise).
 */
export const HEADLIGHTS = { LEVEL: 14, AHEAD: 2, HEIGHT: 1, EVERY_TICKS: 2, PARK_TICKS: 100, DUSK: 12500, DAWN: 23500 } as const;
export type HeadlightParams = { readonly [K in keyof typeof HEADLIGHTS]: number };

// ─── Dimensional shift (VEH-21) ────────────────────────────────────────────────

/**
 * The way out of a chasm, a forest or a wedge (the user, 2026-12-14): the
 * driver of a CAR or HOVER CRAFT touches hotbar slot `SLOT` + 1 (slot 8) and
 * the vehicle, rider aboard, jumps `DISTANCE` blocks ahead along its heading
 * and is dropped from `DROP_HEIGHT` blocks over the highest surface there
 * (the top of a tree or a hill: never inside one), then falls to it under the
 * vehicle's own gravity. The touch is a BUTTON: the hotbar is put back on the
 * slot it was on, and a second touch inside `COOLDOWN_TICKS` does nothing.
 *
 * The surface is read scanning DOWN from `SCAN_UP` over the vehicle's base for
 * `SCAN_UP + SCAN_DOWN` blocks; where that start is inside a solid (a cliff
 * taller than `SCAN_UP`), or the body would not fit over the drop point (up to
 * `ROOM_RAISE` blocks higher), or the column is not loaded or is void, the
 * shift is refused with a line in the action bar - never a vehicle dropped
 * into unloaded terrain (an unloaded block is not air: CLAUDE.md).
 * `SOUND` (the enderman's teleport) plays where it left and where it arrives.
 * A ship flies over anything and a boat needs water ahead: neither shifts.
 */
export const DIMENSIONAL_SHIFT = {
  SLOT: 7, DISTANCE: 20, DROP_HEIGHT: 3, SCAN_UP: 32, SCAN_DOWN: 64, ROOM_RAISE: 6,
  COOLDOWN_TICKS: 20, NOTE_TICKS: 40, SOUND: 'mob.endermen.portal', VOLUME: 0.8,
} as const;
export type DimensionalShiftParams = { readonly [K in keyof typeof DIMENSIONAL_SHIFT]: (typeof DIMENSIONAL_SHIFT)[K] extends string ? string : number };

// ─── Event sounds ──────────────────────────────────────────────────────────────

/** One vehicle event's sound: a vanilla sound id, its volume, and (a landing) the least fall that sounds at all. */
export interface VehicleSound { sound: string; volume: number; minFallBlocks?: number }

/**
 * What each scripted vehicle plays on each of its events, by mode. Until
 * 2026-12-14 every mode shared one table written for boats: a car's boost
 * SPLASHED (`random.splash`), every landing - each one-block step a car rolls
 * off - rang the experience orb (`random.orb`), and a wall clanged an anvil:
 * the user's "weird sound effects" on the McLaren. A car's landing now sounds
 * only from a real drop (`minFallBlocks`); small steps are silent.
 */
export const VEHICLE_SOUNDS: Readonly<Record<'car' | 'hover' | 'plane' | 'boat', Readonly<Partial<Record<string, VehicleSound>>>>> = {
  car: { boost: { sound: 'firework.launch', volume: 0.7 }, landed: { sound: 'land.stone', volume: 0.8, minFallBlocks: 2.5 }, blocked: { sound: 'dig.stone', volume: 0.5 } },
  hover: { boost: { sound: 'firework.launch', volume: 0.7 }, landed: { sound: 'land.stone', volume: 0.6, minFallBlocks: 2.5 }, blocked: { sound: 'dig.stone', volume: 0.5 } },
  plane: { takeoff: { sound: 'firework.launch', volume: 0.5 }, landing: { sound: 'land.stone', volume: 0.6 }, blocked: { sound: 'dig.stone', volume: 0.5 } },
  boat: { boost: { sound: 'random.splash', volume: 0.7 }, launched: { sound: 'random.splash', volume: 0.7 }, beached: { sound: 'dig.sand', volume: 0.7 }, blocked: { sound: 'dig.stone', volume: 0.5 } },
};

/** Whether it is dark enough for headlights at this time of day (0-24000). */
export function isNightTime(timeOfDay: number, P: HeadlightParams): boolean {
  const t = ((timeOfDay % 24000) + 24000) % 24000;
  return t >= P.DUSK && t < P.DAWN;
}

/** The block cell the headlight stands in: `AHEAD` past the nose along the heading, `HEIGHT` above the base. */
export function headlightCell(x: number, y: number, z: number, yaw: number, noseReach: number, P: HeadlightParams): [number, number, number] {
  const r = yaw * Math.PI / 180, d = noseReach + P.AHEAD;
  return [Math.floor(x - Math.sin(r) * d), Math.floor(y + P.HEIGHT), Math.floor(z + Math.cos(r) * d)];
}

// ─── The scripted-vehicle runtime (cars, hover craft, boats and aircraft) ──────

/** Actor properties the vehicle runtime writes and a scripted vehicle's drive animation reads. */
export const FLIGHT_PROPS = { pitch: 'craftmatic:fl_pitch', bank: 'craftmatic:fl_bank', wheel: 'craftmatic:fl_wheel' } as const;

/** `description.properties` of a scripted vehicle (float literals: see bedrock-json.ts). */
export function flightProperties(): Record<string, unknown> {
  return {
    [FLIGHT_PROPS.pitch]: floatActorProperty([-90, 90], 0),
    [FLIGHT_PROPS.bank]: floatActorProperty([-90, 90], 0),
    [FLIGHT_PROPS.wheel]: floatActorProperty([0, 100000], 0),
  };
}

/**
 * Test and tuning hook: `/scriptevent craftmatic:flight_input {"x":0,"y":-1,"jump":true,"ticks":40}`
 * drives every scripted vehicle (or the one whose entity `id` is given) as if
 * its rider held that input. Measured on the Pixel (2026-09-25): a GameTest
 * simulated player's stick never reaches `inputInfo` (every sample read
 * 0, 0 while it drove), so the device test drives a scripted vehicle this way.
 * The rail runtime (`bedrock-coaster.ts`) listens to the SAME event for a
 * driven train: `y` is its stick, `id` any of its cars.
 */
export const FLIGHT_INPUT_EVENT = 'craftmatic:flight_input';
/** `/scriptevent craftmatic:vehicle_telemetry on|off`: one `CMVT {json}` content-log line per scripted or driven vehicle per second. */
export const VEHICLE_TELEMETRY_EVENT = 'craftmatic:vehicle_telemetry';
/**
 * Dynamic properties another runtime may set on a scripted vehicle: its top
 * speed in blocks/s (the time machine raises it to its armed speed), a line
 * appended to the HUD (the time circuit's state), the cell of its headlight,
 * and `hold`: its rider HOPPED onto another mount (bedrock-ride-hop.ts), so
 * an aircraft hovers where it was left and a car, hover craft or boat stops,
 * until a rider is aboard again. `lookPitch`: where the driver's VIEW looks
 * (degrees, + = down), written every tick by the camera runtime
 * (vehicle-free-look.ts) - a ship's Jump pressed while it looks down goes down.
 */
export const VEHICLE_DYNAMIC = { topSpeed: 'craftmatic:top_speed', hud: 'craftmatic:vehicle_hud', headlight: 'craftmatic:headlight', hold: 'craftmatic:hop_hold', lookPitch: 'craftmatic:look_pitch' } as const;

/**
 * Where a player who gets off a scripted vehicle is set down (SEAT-05; `vehicleEgress`, run by
 * `scriptedVehicleRuntime` the tick after it sees a rider gone). Bedrock sets the rider down about its SEAT
 * (quirk `dismount-near-seat`): off 76286 at 200 % on the ground that was ~10 blocks up, inside the drawn
 * hull, and the player fell ~9 blocks (Pixel round 30l, `output/device-round-2026-10-07l/pixel/notes.md`
 * item 5, `62b`). So the runtime moves the player to a walkable floor BESIDE the hull at the vehicle's own
 * ground level:
 *   - `MARGIN` 0.5: blocks of clearance between the hull's footprint and the body (0.3 half wide), so the
 *     set-down is clear of the drawn hull, not grazing it;
 *   - `SPACING` 1: blocks between candidate spots round the footprint (a body is 0.6 wide; a gap a body fits
 *     through is never stepped over);
 *   - `MAX_CANDIDATES` 64: spots tried, nearest the seat first - the driver's own side - a 400 % ship's whole
 *     ring is ~270, and each spot costs a walk-exit probe on the one tick of the dismount;
 *   - `ABOVE_BASE` 1 / `DROP` 3: a spot's floor lies at most a block over the vehicle's base and at most the
 *     no-damage fall (the rides' `SETDOWN_DROP_BLOCKS`) under it: the ground the vehicle stands on, never a
 *     balcony at the seat's height nor a pit;
 *   - `AIRBORNE_BLOCKS` 3: a vehicle with no ground or water within this under its base is in the air; its
 *     rider is put beside the hull at the seat's height and floats down under slow falling for
 *     `SLOW_FALL_TICKS` 600 (30 s covers a 90-block drop at ~3 blocks/s; the flyer's own float,
 *     `FLYER.DISMOUNT_SLOW_FALL_TICKS`);
 *   - `NATIVE_REACH` 2: blocks (times the vehicle's scale) from the seat beyond which the player was moved on
 *     purpose (a `/tp`, a hop's set-down) and is left alone, as `SEAT_EGRESS.NATIVE_REACH_BLOCKS`;
 *   - `RINGS` 3: rings of spots tried, each `SPACING` farther out than the last, the inner ring first: a boat's
 *     bank or a kerb a block or two off the hull is reached, never preferred over a floor right beside it;
 *   - `SHORE_ABOVE` 1.5: blocks over a boat's water surface a shore's floor may lie - Minecraft's water surface
 *     sits 8/9 into its block, so the ground beside a pool is 1.11 over it (the GameTest arena's shore, the
 *     vehicle course's bank) and a keel-relative `ABOVE_BASE` never reached it: every boat set its rider down
 *     in the water with a bank beside it (vehicle course, 2026-10-11);
 *   - `FLOAT_MARGIN` 1.5: blocks of clearance between the footprint and a body set down to FLOAT beside a vehicle
 *     in the air: the empty ship then sinks to its own x/z beside a rider who cannot step aside mid-air, and at
 *     `MARGIN` 0.5 the 7140 X-wing parked with its drawn engines "touching" the child (Saga 30m item 5,
 *     `e07-strip.jpg`; the sim measured the body box 0.50 clear of the drawn tail, and the player's drawn arms
 *     reach ~0.45 from its centre, past the 0.3 box). 1.5 leaves over a block of air between skin and hull.
 * Every spot must be reached from the seat in a straight line at body height through no solid
 * (`VehicleEgressProbe.lineClear`): the 42172 McLaren parked between two walls 4 blocks apart set its rider
 * down on the far side of the west wall, the nearest ring spot (Saga 30m item 5, `e06-strip.jpg`).
 */
export const VEHICLE_EGRESS = { MARGIN: 0.5, SPACING: 1, MAX_CANDIDATES: 64, ABOVE_BASE: 1, DROP: 3, AIRBORNE_BLOCKS: 3, SLOW_FALL_TICKS: 600, NATIVE_REACH: 2, RINGS: 3, SHORE_ABOVE: 1.5, FLOAT_MARGIN: 1.5 } as const;

/**
 * BOARD POINTS: how a big scripted vehicle is boarded from beside its far extremities (VEH-17).
 *
 * The device refuses the interact (a hold, the Mount prompt) beyond ~12 blocks of the entity's ROOT, whatever
 * hit box the press picks (quirk `interact-root-reach`, Pixel round 30n: the 200 % Milano mounted from 12 blocks
 * of its root and never from its nose 16 out or its wingtips ~30 out, although its `minecraft:custom_hit_test`
 * covered the whole hull). No box on the vehicle can lift that. So while a scripted vehicle stands PARKED and
 * EMPTY, `scriptedVehicleRuntime` keeps one small invisible rideable - a board point, one entity definition per
 * pack - under each drawn extremity (nose, tail, either side: `ScriptedVehicleType.board`) that lies farther than
 * `MIN_REACH_BLOCKS` from the root at the vehicle's live size. A hold on a point is NOT cancelled: the device seats
 * the player on the point and the runtime moves them into the VEHICLE a tick later (`addRider`, as rides.js `board()`);
 * a tap on it is caught and does the same. (Cancelling the hold, round 30o's build, boarded from the nose but never
 * from a wingtip on the Saga, while the on-screen Mount button - a native mount on the point - seated every time:
 * the native route is the one measured to work. With `/scriptevent craftmatic:vehicle_telemetry on` each board
 * event is a `CMVT {"board":...}` content-log line and a chat line, so a device round sees which route fired.) The
 * points go as soon as a rider is aboard or the vehicle moves, and come back where it parks.
 *   - `MIN_REACH_BLOCKS` 4 = `HULL_HIT_HALF_MAX_BLOCKS`: the vehicle's own hit box is clipped to a square 8 wide
 *     (its corners 5.7 from the root), so it never covers - and so never hides - a board point; an extremity within
 *     4 is covered by that box and boarded directly. In SURVIVAL the reach from the root is ~6, not Creative's 12
 *     (Saga round 30u: a hull tap seated at 6.0 blocks from the 100 % Milano's root, never at 6.5; a hold there showed
 *     the Mount prompt over the 16-wide box and raised no event at all), so the box was cut from 16 to 8: a prompt
 *     the device then refuses is worse than no prompt;
 *   - `COLUMN_WIDTH` 2 / `COLUMN_HEIGHT` 3: a point's hit box at 100 %, blocks (the size groups scale it with the
 *     vehicle: 8 x 12 at 400 %), standing on the vehicle's BASE under the tip - a child stands on the ground there,
 *     and the Milano's wingtips are ~12 blocks up at 200 %;
 *   - `OUTSET_BLOCKS` 0.5: how far the column's outer face stands past the drawn tip (not scaled). A child beside the
 *     tip looking UP at it meets the column face within a block or two of the eye: the ray from an eye 0.1 outside
 *     the face to a tip 10 blocks up crosses that face ~1.7 blocks up, inside the tap and hold reach; a face AT the
 *     tip is crossed at the tip itself, out of reach (the first offline run picked nothing at the 200 % wingtip);
 *   - `CHECK_TICKS` 5: how often a parked vehicle's points are checked (moved, resized, gone, a player seated on
 *     one natively), so the per-tick cost of a parked vehicle stays a map lookup;
 *   - `SWEEP_TICKS` 200: how often every point in the world is checked against its owner - a point whose vehicle
 *     is gone (retired by the wand, killed) or that survived a world reload (the runtime's map starts empty) is
 *     removed, so points never pile up;
 *   - `STILL_SPEED` 0.05 blocks/tick: a vehicle slower than this, with nobody aboard, is parked;
 *   - `RETRIES` 2 / `RETRY_TICKS` 2: `addRider` refused (quirk `add-rider-spawn-tick`) is retried, then the
 *     `ride` command is the last resort, as the placement's seat retries.
 *   - between the hull box and a tip, more columns stand along the axis (a wing, a long nose or tail), one column
 *     width apart, so along it they touch (a cap of 4, planned for a root reach, stood 172 columns round a 400 %
 *     Milano; 39 / 67 / 72 / 99 at 100-400 % now);
 *   - `MERGE_BLOCKS` 0.5: a column whose middle is within this of one already placed is skipped (the tail's profile
 *     spans the wings behind the root, so its columns meet theirs); a face moves at most this far, inside the margin
 *     between `BOX_REACH_BLOCKS` and the measured ~3 (skipping every column whose middle is inside another's box
 *     stood 60 at 400 % but could move a face half a column, 4 blocks there);
 *   - ACROSS the axis those columns stand under the drawn EDGES, not the middle (`BoardPoint.along` holds the drawn
 *     span): each outer face `OUTSET_BLOCKS` past its edge, more between them while two faces are farther apart than
 *     twice `BOX_REACH_BLOCKS`. In Survival a tap or hold reaches ~3 blocks from the eye to the BOX (Saga 30w: from
 *     a 2-wide column seated at 2-3.75 from its centre, 8/8, refused at 4 and 5, 0/4; 30v's 8-wide hull: seated 2.5
 *     from its face, refused at 3.0; quirk `tap-is-hit` Survival 3). Round 30w's columns under the chord's MIDDLE
 *     seated a child under the wing 20/20 and one standing 1.5 off its leading edge 0/16 (the nearest face 3.5-4 away);
 *     the edge columns of round 30y seated 40/40 from 1.5 off either edge and 36/40 from 2.5. A column takes the
 *     WIDEST span drawn under its own width along the axis: from one sample at its centre the x 11 column of the
 *     Milano stood 1.69 behind the drawn edge (30y's two misses at 2.5 off);
 *   - `BOX_REACH_BLOCKS` 2.5: the Survival reach to a column's box planned for, under the measured 2.75-3.0;
 *   - `ALONG_STEP_BLOCKS` 0.5: the profile's sampling step at 100 % (`boardPointsOf`).
 * A child standing INSIDE a column (under a wing) is picked: Saga 30w, 20/20 from an eye inside the 100 % column.
 * Each size step is its own point TYPE (`BoardRuntimeConfig.types`): 30y's 200 % columns, sized by a size event,
 * were picked by their 100 % box (quirk `hit-test-size-event`). A rotorcraft (native) has no board points.
 */
export const BOARD = { MIN_REACH_BLOCKS: 4, HULL_HIT_HALF_MAX_BLOCKS: 4, COLUMN_WIDTH: 2, COLUMN_HEIGHT: 3, OUTSET_BLOCKS: 0.5, BOX_REACH_BLOCKS: 2.5, MERGE_BLOCKS: 0.5, ALONG_STEP_BLOCKS: 0.5, CHECK_TICKS: 5, SWEEP_TICKS: 200, STILL_SPEED: 0.05, RETRIES: 2, RETRY_TICKS: 2 } as const;
export type BoardParams = typeof BOARD;
/** The dynamic property a board point carries: its vehicle's entity id. */
export const BOARD_OWNER_PROPERTY = 'craftmatic:board_of';
/**
 * The dynamic property a vehicle carries: the JSON list of the ids of the board points it stands now (A-05, PROC-19).
 * Undo reads it to retire every point with its vehicle, also one in a chunk nobody has loaded yet.
 */
export const BOARD_POINTS_PROPERTY = 'craftmatic:board_points';
/** The prefix of the Brick Wand's placement tags (`cmu_<alias>_...`): a board point carries its vehicle's, so Undo's tag sweep takes it. */
export const PLACEMENT_TAG_PREFIX = 'cmu_';

/**
 * One drawn extremity of a vehicle at 100 %, in its entity frame at yaw 0 (blocks; +z is the nose, +x the side
 * Bedrock's yaw turns toward +z), with the horizontal axis it is extreme along (`dx`, `dz`: a unit vector).
 * `along[i]`: the span across the axis, `[lo, hi]`, of what is drawn at `i x ALONG_STEP_BLOCKS` out from the root,
 * null where nothing is (`boardPointsOf`); without it only the tip is boarded.
 */
export interface BoardPoint { x: number; z: number; dx: number; dz: number; along?: Array<readonly [number, number] | null> }

/**
 * What the runtime needs to keep board points: the point's entity type for each size step (percent -> type id), the
 * owner property, the constants. One TYPE per size, its column declared at that size in its base components, never a
 * size event: Saga 30y (2026-10-14) refused taps on 200 % columns sized by `craftmatic:size_200` exactly where only the
 * 100 % column would have been missed (10 of 11), while the 400 % group was never refused (quirk `hit-test-size-event`).
 */
export interface BoardRuntimeConfig {
  types: Readonly<Record<string, string>>; ownerProperty: string; params: BoardParams;
  /** `BOARD_POINTS_PROPERTY`: the vehicle's list of its standing points' ids (absent in an older pack: no list). */
  pointsProperty?: string | undefined;
  /** `PLACEMENT_TAG_PREFIX`: the vehicle tags a point copies (absent: none). */
  placementTagPrefix?: string | undefined;
}

/**
 * Where a vehicle's board points stand at a pose (pure; the runtime and the tests call it): for every extremity
 * farther than `MIN_REACH_BLOCKS` from the root at scale `k`, the column's BASE centre in the world: on the vehicle's
 * base, its outer face `OUTSET_BLOCKS` past the drawn tip; then, with the point's `along` profile, a column every
 * `COLUMN_WIDTH x k` back toward the root while its middle is still past
 * `MIN_REACH_BLOCKS`, columns under both edges of what is drawn there and between them (`acrossCentres`; none where
 * nothing is). `yawDeg` is Bedrock's
 * (0 faces +z; +x turns toward +z: the colliders' and `drawnBoxes`' turn).
 */
export function boardPointPlaces(points: readonly BoardPoint[], pose: { x: number; y: number; z: number; yaw: number }, k: number, P: BoardParams, tapAt?: ReadonlyArray<readonly number[]>): Array<{ x: number; y: number; z: number }> {
  // Columns in the entity frame first (deduplicated there), turned into the world at the end; `lift`: how far over the
  // vehicle's base a column stands (only a high part's, below).
  const cols: Array<{ x: number; z: number; lift?: number }> = [];
  const half = P.COLUMN_WIDTH * k / 2;
  // A column within `MERGE_BLOCKS` of one already placed is skipped (the tail's profile spans the wings behind the root).
  const put = (ex: number, ez: number): void => { if (!cols.some(q => Math.abs(q.x - ex) < P.MERGE_BLOCKS && Math.abs(q.z - ez) < P.MERGE_BLOCKS)) cols.push({ x: ex, z: ez }); };
  // Along its own axis, the column's middle is half its width in from its outer face, which stands past the tip.
  const back = half - P.OUTSET_BLOCKS;
  const far = points.filter(p => Math.abs(p.x * p.dx + p.z * p.dz) * k > P.MIN_REACH_BLOCKS);
  // Every tip first, so no side column displaces one.
  for (const p of far) put(p.x * k - p.dx * back, p.z * k - p.dz * back);
  for (const p of far) {
    if (!p.along?.length) continue;
    const tip = Math.abs(p.x * p.dx + p.z * p.dz) * k;
    // The sides: back from the tip column toward the root, one column width apart (touching), under what is drawn
    // across at each distance.
    for (let m = tip - back - 2 * half; m > P.MIN_REACH_BLOCKS; m -= 2 * half) {
      // The widest span drawn anywhere under the column's own width along the axis (every sample it covers), so a
      // jagged outline never leaves a column behind an edge half a column along (Saga 30y: the x 10.5 sample stood
      // the x 11 column 1.69 inside the drawn edge, 0 of 4 from 2.5 off it).
      let span: [number, number] | null = null;
      const i0 = Math.max(0, Math.ceil((m - half) / k / P.ALONG_STEP_BLOCKS - 1e-9));
      const i1 = Math.min(p.along.length - 1, Math.floor((m + half) / k / P.ALONG_STEP_BLOCKS + 1e-9));
      for (let i = i0; i <= i1; i++) {
        const a = p.along[i];
        if (a) span = span ? [Math.min(span[0], a[0]), Math.max(span[1], a[1])] : [a[0], a[1]];
      }
      if (!span) continue;
      // Under each drawn edge, its outer face OUTSET past it, and between them while two faces are farther apart
      // than a child reaches from either (`BOX_REACH_BLOCKS`): beside the wing a face is within reach, under it too.
      const lo = span[0] * k + back, hi = span[1] * k - back;
      const n = hi <= lo ? 1 : 1 + Math.ceil((hi - lo) / (2 * half + 2 * P.BOX_REACH_BLOCKS));
      for (let i = 0; i < n; i++) {
        const across = n === 1 ? (span[0] + span[1]) * k / 2 : lo + (hi - lo) * i / (n - 1);
        if (p.dx) put(p.dx * m, across); else put(across, p.dz * m);
      }
    }
  }
  const r = pose.yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  // A part or slide it carries (`ScriptedVehicleType.tapAt`, its box's centre at 100 %) that the hull's hit box no
  // longer covers at this size and turn - the box is world-aligned and clipped to `HULL_HIT_HALF_MAX_BLOCKS` either
  // way, so the test is on the WORLD offset - and that no column stands under yet: a column under it, so a tap on it
  // raises an event (41395's interior window at 150 %, 6 blocks out over the middle of the bus, under no edge).
  // A part whose box bottom (`[x, z, bottom, top]`, 100 %) sits over a base column's top (`COLUMN_HEIGHT`) gets its
  // column LIFTED so it spans the part (its top at the part's top, never under the base): 8097 Slave I's hatch, 4.1..5.5
  // over its base at 100 %, was tapped above 100 % from level with it (standing on the model beside it), over the top
  // of a column standing on the base, with the hull box past the tap's reach - no event (vehicle-part-tap-scaled).
  // A ground column under it then does not count as one standing under it. A two-number entry (an older pack) is
  // on the base, as before.
  // # TODO(vehicle-part-tap-scaled): a part inside the hull box's footprint but over its 100 % top above 100 % (the box a
  // size event re-declares may not be picked, quirk `hit-test-size-event`) gets no column; none ships today.
  for (const t of tapAt ?? []) {
    const px = t[0]!, pz = t[1]!, bottom = t[2], top = t[3];
    const ex = px * k, ez = pz * k;
    if (Math.max(Math.abs(ex * c - ez * s), Math.abs(ex * s + ez * c)) <= P.HULL_HIT_HALF_MAX_BLOCKS) continue;
    const lift = bottom !== undefined && top !== undefined && bottom > P.COLUMN_HEIGHT ? Math.max(0, top - P.COLUMN_HEIGHT) * k : 0;
    if (cols.some(q => Math.abs(q.x - ex) <= half && Math.abs(q.z - ez) <= half && Math.abs((q.lift ?? 0) - lift) <= P.MERGE_BLOCKS)) continue;
    if (lift > 0) cols.push({ x: ex, z: ez, lift }); else put(ex, ez);
  }
  return cols.map(q => ({ x: pose.x + q.x * c - q.z * s, y: pose.y + (q.lift ?? 0), z: pose.z + q.x * s + q.z * c }));
}
export type VehicleEgressParams = typeof VEHICLE_EGRESS;

/** A world point, blocks. */
interface EgressPoint { x: number; y: number; z: number }

/** What `vehicleEgress` needs to know about the vehicle and the player (world blocks, the vehicle at its wand size). */
export interface VehicleEgressInput {
  /** The vehicle's origin and Bedrock yaw (degrees; 0 faces +Z). */
  pose: { x: number; y: number; z: number; yaw: number };
  /** Its footprint: half length along the nose, half width, height - already times its scale. */
  halfLength: number; halfWidth: number; height: number;
  /** Its `minecraft:scale` (the native reach scales with it). */
  scale: number;
  /** Where the rider's feet were while seated (the tick before). */
  seat: EgressPoint;
  /** Where the player is now (Bedrock's own set-down). */
  current: EgressPoint;
  /** No ground or water within `AIRBORNE_BLOCKS` under the base. */
  airborne: boolean;
  /** Afloat on water (a boat's waterline height, else undefined). */
  waterline?: number | undefined;
}

/** The world probes `vehicleEgress` asks (the runtime builds them from its block reads and the collider body probe). */
export interface VehicleEgressProbe {
  /** The highest floor top under a body standing at (x, z), at most `top` and at least `top - depth`; null for none. */
  floor(x: number, z: number, top: number, depth: number): number | null;
  /** Whether a player's body (0.6 x 1.8) with its feet at `q` meets nothing solid. */
  free(q: EgressPoint): boolean;
  /** Whether `q` (on its floor, or falling at most `fall` onto one) has a walking exit (`ColliderBodyProbe.hasWalkExit`). */
  walkExit(q: EgressPoint, fall: number): boolean;
  /** Whether the body at `q` stands in water (its feet or head). */
  wet(q: EgressPoint): boolean;
  /** The collider body probe's last-resort way out from `from` (`ColliderBodyProbe.escape`), or undefined. */
  escape(from: EgressPoint): EgressPoint | undefined;
  /**
   * Whether a body passes in a straight line from `from` to `to` at the higher of their two heights through no
   * solid (knee to head: a step under the knee is walked over, a wall is not). A start inside an obstruction may
   * first leave it; once clear the line may not enter one again - a spot beyond a wall is never reached THROUGH it.
   */
  lineClear(from: EgressPoint, to: EgressPoint): boolean;
}

/**
 * How a set-down was decided: `native` Bedrock's own spot was already outside the hull and walkable; `moved`
 * the player went somewhere on purpose (left alone); `beside` a walkable floor beside the hull; `escape` the
 * body probe's flood or exterior; `plain` a floor beside the hull the walk-exit probe could not confirm (it
 * reads a plant as a block); `float` the vehicle is in the air (beside it, slow falling); `swim` afloat with
 * no shore beside it (beside it, at the waterline); `none` nothing found (left where Bedrock put it).
 */
export type VehicleEgressHow = 'native' | 'moved' | 'beside' | 'escape' | 'plain' | 'float' | 'swim' | 'none';

/**
 * SERIALISED (into `scripts/vehicles.js`, an argument of `scriptedVehicleRuntime`). Where a player who left a
 * scripted vehicle should stand: never inside the hull (its footprint, under its top), never a fall past
 * `DROP`, beside the vehicle at its ground level, the spot nearest the seat first. Pure: the world is read
 * through `probe`. The hull is an entity, which no block probe sees, so "outside the hull" is the footprint
 * test here; the spots are on a ring `MARGIN` + half a body outside it.
 */
export function vehicleEgress(input: VehicleEgressInput, probe: VehicleEgressProbe, P: VehicleEgressParams): { at: EgressPoint; how: VehicleEgressHow } {
  const BODY_HALF = 0.3;
  const { pose, seat, current } = input;
  const rad = pose.yaw * Math.PI / 180, fx = -Math.sin(rad), fz = Math.cos(rad), rx = -Math.cos(rad), rz = -Math.sin(rad);
  const k = Math.max(1, input.scale);
  // Moved on purpose (a /tp out of the seat, another runtime's set-down): not ours to correct.
  const reach = P.NATIVE_REACH * k;
  if (Math.hypot(current.x - seat.x, current.z - seat.z) > reach + Math.max(input.halfLength, input.halfWidth) || current.y > seat.y + reach) return { at: current, how: 'moved' };
  /** Inside the hull: within its footprint and under its top (under the hull counts: it parks there). */
  const inHull = (q: EgressPoint): boolean => {
    const dx = q.x - pose.x, dz = q.z - pose.z;
    return Math.abs(dx * fx + dz * fz) < input.halfLength + BODY_HALF && Math.abs(dx * rx + dz * rz) < input.halfWidth + BODY_HALF && q.y < pose.y + input.height;
  };
  // Where the rider starts out from: under the seat, at the vehicle's base (afloat: the swimmer's waterline). Every
  // set-down must be reached from here in a straight line through no solid (`lineClear`): the nearest ring spot to
  // a car parked between two walls lies beyond a wall (42172, Saga 30m item 5).
  const from = { x: seat.x, y: input.waterline ?? pose.y, z: seat.z };
  if (!inHull(current) && !input.airborne && !probe.wet(current) && probe.walkExit(current, P.DROP) && probe.lineClear(from, current)) return { at: current, how: 'native' };
  /**
   * A ring of spots round the footprint `margin` + half a body outside it, in the vehicle's frame (a along the nose,
   * b along its right), nearest the seat first, at most `MAX_CANDIDATES`.
   */
  const ringAt = (margin: number): Array<{ x: number; z: number }> => {
    const L = input.halfLength + margin + BODY_HALF, W = input.halfWidth + margin + BODY_HALF;
    const ring: Array<{ x: number; z: number; d: number }> = [];
    const add = (a: number, b: number): void => {
      const x = pose.x + fx * a + rx * b, z = pose.z + fz * a + rz * b;
      if (ring.some(q => Math.abs(q.x - x) < 1e-6 && Math.abs(q.z - z) < 1e-6)) return;
      ring.push({ x, z, d: Math.hypot(x - seat.x, z - seat.z) });
    };
    const nA = Math.max(1, Math.ceil(2 * L / P.SPACING)), nB = Math.max(1, Math.ceil(2 * W / P.SPACING));
    for (let i = 0; i <= nA; i++) { const a = -L + 2 * L * i / nA; add(a, W); add(a, -W); }
    for (let i = 0; i <= nB; i++) { const b = -W + 2 * W * i / nB; add(L, b); add(-L, b); }
    ring.sort((p, q) => p.d - q.d);
    return ring.slice(0, Math.max(1, P.MAX_CANDIDATES));
  };
  if (input.airborne) {
    // In the air: beside the hull at the seat's height (never inside it, never under it where it parks), floating
    // down, `FLOAT_MARGIN` clear of the footprint: the empty ship sinks to its own x/z beside the falling rider.
    for (const s of ringAt(P.FLOAT_MARGIN)) {
      const q = { x: s.x, y: seat.y, z: s.z };
      if (probe.free(q) && probe.lineClear({ x: seat.x, y: seat.y, z: seat.z }, q)) return { at: q, how: 'float' };
    }
    return { at: current, how: 'float' };
  }
  const nearest = ringAt(P.MARGIN)[0]!;
  // A floor lies at most `ABOVE_BASE` over the base - afloat, up to `SHORE_ABOVE` over the water's surface (the
  // swimmer's waterline is half a block under it): a bank beside a pool stands 1.11 over its surface.
  const top = Math.max(pose.y + P.ABOVE_BASE, input.waterline !== undefined ? input.waterline + 0.5 + P.SHORE_ABOVE : -Infinity);
  const depth = top - (pose.y - P.DROP);
  const standAt = (s: { x: number; z: number }): EgressPoint | undefined => {
    const y = probe.floor(s.x, s.z, top, depth);
    if (y === null) return undefined;
    const q = { x: s.x, y, z: s.z };
    return probe.free(q) && !probe.wet(q) ? q : undefined;
  };
  // 1. A walkable floor beside the hull reached from the seat, the inner ring first, the spot nearest the seat first.
  const stands: EgressPoint[] = [];
  for (let ringNo = 0; ringNo < Math.max(1, P.RINGS); ringNo++) {
    for (const s of ringAt(P.MARGIN + ringNo * P.SPACING)) {
      const q = standAt(s);
      if (!q) continue;
      if (probe.walkExit(q, 0) && probe.lineClear(from, q)) return { at: q, how: 'beside' };
      stands.push(q);
    }
  }
  // 2. Afloat with no shore within reach: in the water beside the hull, at its waterline.
  if (input.waterline !== undefined) {
    const q = { x: nearest.x, y: input.waterline, z: nearest.z };
    return { at: probe.free(q) ? q : current, how: 'swim' };
  }
  // 3. Walled in beside it (a car in a garage): the body probe's walk-connected flood, else the model's exterior.
  const out = probe.escape({ x: nearest.x, y: pose.y, z: nearest.z });
  if (out && !inHull(out) && !probe.wet(out)) return { at: out, how: 'escape' };
  // 4. A floor beside it that the walk-exit probe could not confirm (it reads a plant as a block), still never one
  // beyond a wall.
  const plain = stands.find(q => probe.lineClear(from, q));
  if (plain) return { at: plain, how: 'plain' };
  return { at: current, how: 'none' };
}

/** One scripted vehicle type as the runtime sees it. */
export interface ScriptedVehicleType {
  mode: 'plane' | 'boat' | 'car' | 'hover';
  /** Half its length (where its bow or nose is probed), blocks at scale 1. */
  noseReach: number;
  /** Half its width, blocks at scale 1 (the footprint's side). */
  halfWidth: number;
  /** Its height, blocks at scale 1 (the top of the footprint band). */
  height: number;
  /** A boat's keel depth under the surface, blocks. */
  draft?: number;
  /** Per-type overrides of the car (or hover) constants, e.g. the time machine's top speed. */
  car?: Partial<Record<keyof typeof CAR, number>>;
  /** Its drawn extremities at 100 % (`boardPointsOf`), where board points stand while it is parked and empty (`BOARD`). */
  board?: BoardPoint[];
  /** The doors, lids and cupboards it carries, part k on the actor property `craftmatic:vpart_<k>` (vehicle-parts.ts). */
  parts?: VehiclePartRuntime[];
  /** Its `body` bone's pivot, entity frame at 100 % (blocks): where the drive animation's lean turns the body (the pick follows it). */
  bodyPivot?: number[];
  /** The slides it carries, ridden while it is parked (vehicle-parts.ts `VehicleSlideRuntime`). */
  slides?: VehicleSlideRuntime[];
  /**
   * Where its parts and slides are (their boxes' centres x, z at 100 %, entity frame, then the box's bottom and top y):
   * a board column stands under one the hull hit box leaves out, lifted to a part too high for one on the base
   * (`boardPointPlaces`). Older packs carry only x, z.
   */
  tapAt?: Array<[number, number] | [number, number, number, number]>;
}

/** What the scripted-vehicle runtime is told about the pack. */
export interface ScriptedVehicleConfig {
  /** Every scripted vehicle type. */
  types: Record<string, ScriptedVehicleType>;
  flight: FlightParams;
  boat: BoatParams;
  car: CarParams;
  hover: HoverParams;
  footprint: FootprintParams;
  move: MoveParams;
  headlights: HeadlightParams;
  /** Hotbar slot 8's dimensional shift (`DIMENSIONAL_SHIFT`); absent in an older or hand-built config: no shift. */
  shift?: DimensionalShiftParams | undefined;
  /** Each mode's event sounds (`VEHICLE_SOUNDS`); absent: silent. */
  sounds?: typeof VEHICLE_SOUNDS | undefined;
  props: typeof FLIGHT_PROPS;
  dynamic: typeof VEHICLE_DYNAMIC;
  /** The building shell's collider block: its `lo`/`hi` states are the solid span in sixteenths (bedrock-building-shell.ts). */
  colliders?: { block: string; loState: string; hiState: string } | undefined;
  inputEvent: string;
  telemetryEvent: string;
  /** Where a rider who gets off is set down (`VEHICLE_EGRESS`); absent in a hand-built test config: no set-down. */
  egress?: VehicleEgressParams | undefined;
  /** The collider body probe's last-resort bounds (`ESCAPE_OPTIONS`), for a set-down walled in beside the hull. */
  escape?: EscapeOptions | undefined;
  /** The pack's board point entity (`BOARD`); absent in an older pack or a hand-built test config: no board points. */
  board?: BoardRuntimeConfig | undefined;
  /** The moving parts' constants (`VEHICLE_PART`) and property prefix; absent: no type carries parts. */
  parts?: (VehiclePartParams & { propertyPrefix: string }) | undefined;
  /** The ride seat a slide on a vehicle spawns (rides.js runs it); absent: no type carries a slide. */
  slides?: VehicleSlideSeatConfig | undefined;
}

/**
 * Runs in the pack: one pure step per tick for every scripted vehicle
 * (`carStep` for a car, `carStep` on `HOVER` for a hover craft, `flightStep`
 * for a ship, `boatStep` for a boat), the swept footprint over the new pose
 * and its collision response (`resolveMove`: climb, deflect, slide, rise),
 * then a teleport to it (the rider rides along, as on the coaster: 20 Hz
 * teleports are interpolated by the client) and the attitude written to the
 * actor properties its drive animation reads. Nobody aboard: a ship brakes
 * and sinks gently to the ground, a boat drifts to a stop, a car brakes;
 * parked, they stay put. The HUD shows speed and what to do next; at night a
 * light block runs ahead of the nose (`HEADLIGHTS`).
 *
 * Block probes read a SOLID SPAN per block: a collider block's `lo..hi`
 * sixteenths, a bottom slab's lower half, a top slab's upper half, a full
 * block otherwise; plants, torches, snow layers and light blocks are passed.
 */
export function scriptedVehicleRuntime(config: ScriptedVehicleConfig, flight: typeof flightStep, boat: typeof boatStep, car: typeof carStep, sweep: typeof sweepFootprint, night: typeof isNightTime, lightCell: typeof headlightCell, resolve: typeof resolveMove, egress?: typeof vehicleEgress, body?: ColliderBodyProbe, places?: typeof boardPointPlaces, pickPart?: typeof pickVehiclePart, slidePath?: typeof vehicleSlideWorldPath, pickTap?: typeof pickVehicleTap): void {
  const F = config.flight, B = config.boat, C = config.car, H = config.hover, FP = config.footprint, MV = config.move, HL = config.headlights, DYN = config.dynamic;
  const COL = config.colliders;
  const typeIds = Object.keys(config.types);
  const states = new Map<string, any>();
  const overrides = new Map<string, { x: number; y: number; jump: boolean; ticks: number }>();
  let telemetry = false;
  const MPH = 2.236936;
  /** Ticks a new driver sees the controls hint in the action bar (5 s); then only the speed and any warning. */
  const HUD_HINT_TICKS = 100;
  /** Ticks after a climb or a rise the HUD still says the vehicle is lifting over (two of its 4-tick writes). */
  const HUD_LIFT_TICKS = 8;
  const dims = (): any[] => ['overworld', 'nether', 'the_end'].flatMap(id => { try { return [world.getDimension(id)]; } catch { return []; } });
  // Plants, torches, snow layers and light blocks are passed through; everything else solid is ground.
  const PASSABLE = /(^|:)(air|cave_air|void_air|light_block.*|short_grass|tall_grass|grass|fern|large_fern|.*_flower|dandelion|poppy|torch|.*_torch|snow_layer|vine|seagrass|kelp|kelp_plant|lily_pad)$/;
  /**
   * What the runtime read of each block cell - a SNAPSHOT `{ water, span }` (undefined: not loaded) - and the tick
   * it was read, kept `FOOTPRINT.CELL_KEEP_TICKS` (the probes of one tick and of the next ticks re-read the same
   * cells many times; each `getBlock` and each of a block's properties is a native call). Purged as it ages.
   */
  let cells = new Map<string, { t: number; b: any }>();
  const KEEP = Math.max(1, Math.round(Number(FP.CELL_KEEP_TICKS) || 1));
  let cellTick = 0;
  /** Start a tick: the clock the kept cells age by, and every `KEEP` ticks the aged ones dropped. */
  const ageCells = (tick: number): void => {
    cellTick = tick;
    if (tick % KEEP !== 0) return;
    const kept = new Map<string, { t: number; b: any }>();
    for (const [k, v] of cells) if (tick - v.t < KEEP) kept.set(k, v);
    cells = kept;
  };
  const liveWater = (b: any): boolean => !!b && (b.isLiquid === true || /water/.test(String(b.typeId)));
  /** The solid span of a LIVE block as fractions of its cell [lo, hi], or null (passable, air or water). */
  const liveSpan = (b: any): [number, number] | null => {
    if (!b || b.isAir || liveWater(b)) return null;
    const id = String(b.typeId);
    if (PASSABLE.test(id)) return null;
    if (COL && id === COL.block) {
      let lo = 0, hi = 16;
      try { [lo, hi] = body ? body.readSpan(b.permutation) : [Number(b.permutation.getState(COL.loState)), Number(b.permutation.getState(COL.hiState))]; } catch { /* full */ }
      return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? [lo / 16, hi / 16] : [0, 1];
    }
    if (/_slab$/.test(id)) {
      let half = '';
      try { half = String(b.permutation.getState('minecraft:vertical_half')); } catch { /* a double slab */ }
      if (half === 'bottom') return [0, 0.5];
      if (half === 'top') return [0.5, 1];
    }
    return [0, 1];
  };
  const blockOf = (dim: any, x: number, y: number, z: number): any => {
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    const key = `${dim.id}|${bx},${by},${bz}`;
    const had = cells.get(key);
    if (had && cellTick - had.t < KEEP) return had.b;
    let live: any;
    try { live = dim.getBlock({ x: bx, y: by, z: bz }); } catch { live = undefined; }
    let b: any;
    try { b = live ? { water: liveWater(live), span: liveSpan(live) } : undefined; } catch { b = undefined; }
    cells.set(key, { t: cellTick, b });
    return b;
  };
  /** A cell snapshot's water / solid span (`blockOf`). */
  const isWater = (b: any): boolean => !!b && b.water === true;
  const spanOf = (b: any): [number, number] | null => (b ? b.span : null);
  /** Whether a point is inside a block's solid span. */
  const solidAt = (dim: any, x: number, y: number, z: number): boolean => {
    const s = spanOf(blockOf(dim, x, y, z));
    if (!s) return false;
    const f = y - Math.floor(y);
    return f >= s[0] && f < s[1];
  };
  /**
   * The top of the first solid span scanning down from the cell holding `y`,
   * within `depth` blocks (null: none, or unloaded). With water counted
   * (`water`), a water block's surface stops the scan too: an aircraft lands
   * on either, a hover craft floats over either.
   */
  const topBelow = (dim: any, x: number, y: number, z: number, depth: number, water: boolean): number | null => {
    const top = Math.floor(y);
    for (let by = top; by >= top - depth; by--) {
      const b = blockOf(dim, x, by, z);
      if (!b) return null;
      if (water && isWater(b)) return by + 0.9;
      const s = spanOf(b);
      if (s) return by + s[1];
    }
    return null;
  };
  const solidTop = (dim: any, x: number, y: number, z: number, depth: number): number | null => topBelow(dim, x, y, z, depth, false);
  /**
   * The ground under a vehicle whose base is at `footY`: scanning down from a step's
   * height over the base, a span whose top is a climbable step or lower is the ground; a
   * higher span whose underside is over the base is an OVERHANG it passes under, not
   * ground; a higher span the base is inside is a wall, reported by its top. With water
   * counted, a water block's surface is ground too (a ship settles on it, a hover craft
   * floats over it). Null: nothing within `depth`, or unloaded. Reading an overhang's
   * top as ground turned into "no ground": 10797's doll car (1 block tall) drove under a
   * collider and fell through the world to y -104 (Saga, 2026-09-29).
   */
  const groundUnder = (dim: any, px: number, pz: number, footY: number, stepUp: number, depth: number, water: boolean): number | null => {
    const top = Math.floor(footY + stepUp + 0.2);
    for (let by = top; by >= top - depth; by--) {
      const b = blockOf(dim, px, by, pz);
      if (!b) return null;
      if (water && isWater(b)) return by + 0.9;
      const s = spanOf(b);
      if (!s) continue;
      const lo = by + s[0], hi = by + s[1];
      if (hi <= footY + stepUp + 1e-6 || lo <= footY + 0.05) return hi;
    }
    return null;
  };
  /**
   * A boat's water: the surface under it (the top of the highest water block
   * within a block of its WATERLINE, origin + draft), the ground under it,
   * land at the waterline ahead / astern. The window follows the waterline,
   * not the origin: a hull whose keel sits over hanging parts (10365's stand
   * posts) carries a draft of several blocks, and a window at its origin would
   * start under the surface and read a deeper block as the top.
   */
  const waterAt = (dim: any, st: any, reach: number, draft: number): any => {
    const rad = st.yaw * Math.PI / 180, fx = -Math.sin(rad), fz = Math.cos(rad);
    let surface: number | null = null;
    const waterline = st.y + draft;
    for (let by = Math.floor(waterline + 1); by >= Math.floor(waterline - 2); by--) { if (isWater(blockOf(dim, st.x, by, st.z))) { surface = by + 0.9; break; } }
    const line = surface ?? st.y + draft;
    const landAt = (d: number): boolean => { const px = st.x + fx * d, pz = st.z + fz * d; return solidAt(dim, px, line - 0.1, pz) || solidAt(dim, px, line + 0.4, pz); };
    return { surface, ground: surface === null ? solidTop(dim, st.x, st.y + 0.5, st.z, 48) : null, shoreAhead: landAt(reach + 0.3), shoreAstern: landAt(-(reach + 0.3)) };
  };
  const SH = config.shift;
  /** Per driver, the hotbar slot held before slot 8 was touched (the shift puts it back). */
  const slotBefore = new Map<string, number>();
  /** Per vehicle, the tick it last shifted (`COOLDOWN_TICKS`), and a line its HUD shows for `NOTE_TICKS`. */
  const shiftedAt = new Map<string, number>();
  const shiftNote = new Map<string, { text: string; until: number }>();
  /**
   * Where a ground vehicle's dimensional shift lands it (`DIMENSIONAL_SHIFT`): `DISTANCE` ahead along its heading,
   * `DROP_HEIGHT` over the highest surface there (raised up to `ROOM_RAISE` more until its body fits), or the action
   * bar line saying why not (unloaded, void, a cliff over the scan, no room).
   */
  const shiftTarget = (dim: any, st: any, kind: any, k: number): { x: number; y: number; z: number } | string => {
    const rad = st.yaw * Math.PI / 180, fx = -Math.sin(rad), fz = Math.cos(rad), rx = -Math.cos(rad), rz = -Math.sin(rad);
    const x = st.x + fx * SH!.DISTANCE, z = st.z + fz * SH!.DISTANCE;
    const hover = kind.mode === 'hover';
    const start = st.y + SH!.SCAN_UP;
    const at = blockOf(dim, x, start, z);
    if (!at) return '§c[SHIFT: NOT LOADED THERE YET]§r';
    if (spanOf(at)) return '§c[SHIFT: A CLIFF THERE - TURN AND TRY AGAIN]§r';
    const top = topBelow(dim, x, start, z, SH!.SCAN_UP + SH!.SCAN_DOWN, hover);
    if (top === null) return '§c[SHIFT: NO GROUND THERE YET]§r';
    const base = top + (hover ? config.hover.RIDE_HEIGHT : 0) + SH!.DROP_HEIGHT;
    const L = kind.noseReach * k, W = kind.halfWidth * k, h = Math.max(0.5, kind.height * k);
    // The body's room over the drop point: its footprint's corners, edges and centre, base to roof.
    const fits = (y: number): boolean => {
      for (const a of [-L, 0, L]) for (const s of [-W, 0, W]) for (let dy = 0.05; dy < h; dy += 0.5) {
        const px = x + fx * a + rx * s, pz = z + fz * a + rz * s;
        const b = blockOf(dim, px, y + dy, pz);
        if (!b || solidAt(dim, px, y + dy, pz)) return false;
      }
      return true;
    };
    for (let lift = 0; lift <= SH!.ROOM_RAISE; lift++) if (fits(base + lift)) return { x, y: base + lift, z };
    return '§c[SHIFT: NO ROOM THERE - TURN AND TRY AGAIN]§r';
  };
  /** Remove the light a vehicle holds (only if it is still a light block: never someone's block placed since). */
  const clearLight = (e: any, st: any): void => {
    let at: string | undefined = st?.light;
    if (!at) { try { const v = e.getDynamicProperty(DYN.headlight); if (typeof v === 'string' && v) at = v; } catch { /* none */ } }
    if (!at) return;
    const [x, y, z] = at.split(',').map(Number);
    try {
      const b = e.dimension.getBlock({ x, y, z });
      if (b && /light_block/.test(String(b.typeId))) b.setType('minecraft:air');
    } catch { /* unloaded: the property keeps it for the next load */ return; }
    if (st) st.light = undefined;
    try { e.setDynamicProperty(DYN.headlight, undefined); } catch { /* gone */ }
  };
  /** Move the light to `cell` (air only). */
  const placeLight = (e: any, st: any, cell: [number, number, number]): void => {
    const key = cell.join(',');
    if (st.light === key) return;
    let b: any;
    try { b = e.dimension.getBlock({ x: cell[0], y: cell[1], z: cell[2] }); } catch { return; }
    if (!b || !(b.isAir || /light_block/.test(String(b.typeId)))) return;
    clearLight(e, st);
    try { b.setType(`minecraft:light_block_${HL.LEVEL}`); }
    catch { try { e.dimension.runCommand(`setblock ${cell[0]} ${cell[1]} ${cell[2]} light_block ["block_light_level"=${HL.LEVEL}]`); } catch { return; } }
    st.light = key;
    try { e.setDynamicProperty(DYN.headlight, key); } catch { /* unsaved */ }
  };
  system.afterEvents.scriptEventReceive.subscribe((ev: any) => {
    if (ev.id === config.telemetryEvent) { telemetry = String(ev.message || '').trim() !== 'off'; console.warn(`CMVT ${JSON.stringify({ telemetry })}`); return; }
    if (ev.id !== config.inputEvent) return;
    let m: any;
    try { m = JSON.parse(ev.message || '{}'); } catch { return; }
    for (const dim of dims()) for (const t of typeIds) {
      let list: any[] = [];
      try { list = dim.getEntities({ type: t }); } catch { continue; }
      for (const e of list) if (!m.id || e.id === m.id) overrides.set(e.id, { x: Number(m.x) || 0, y: Number(m.y) || 0, jump: !!m.jump, ticks: Math.max(1, Number(m.ticks) || 20) });
    }
  }, { namespaces: ['craftmatic'] });
  /** A rider as last seen aboard: the vehicle, where the rider's feet were, the vehicle's pose, scale and type. */
  interface Aboard { player: any; vid: string; dim: any; seat: { x: number; y: number; z: number }; pose: { x: number; y: number; z: number; yaw: number }; k: number; type: string }
  /**
   * Players aboard a scripted vehicle last tick, by id (SEAT-05). A player missing from every vehicle's riders
   * this tick got off (there is no dismount event, quirk `no-dismount-event`) and is set down by `setDown`.
   */
  const aboard = new Map<string, Aboard>();
  /** This tick's riders (player ids) and every vehicle's pose as last read. */
  let seen = new Set<string>();
  const poses = new Map<string, { x: number; y: number; z: number; yaw: number }>();
  /**
   * Put a player who got off a vehicle on a walkable floor beside it (`vehicleEgress`): Bedrock sets the rider
   * down about its seat, which in a big hull is high up and inside it (Pixel 30l: ~9 blocks off 76286 at 200 %).
   */
  const setDown = (rec: Aboard): void => {
    const E = config.egress, kind = config.types[rec.type];
    if (!E || !egress || !kind) return;
    const p = rec.player;
    try { if (p.isValid === false || (typeof p.isValid === 'function' && !p.isValid())) return; } catch { return; }
    let riding: any;
    try { riding = p.getComponent('minecraft:riding')?.entityRidingOn; } catch { riding = undefined; }
    // On another mount already: a hop (bedrock-ride-hop.ts) or a seat of its own choosing.
    if (riding) return;
    let current: { x: number; y: number; z: number };
    try { const l = p.location; current = { x: l.x, y: l.y, z: l.z }; } catch { return; }
    const dim = rec.dim, k = rec.k, pose = poses.get(rec.vid) ?? rec.pose;
    const vs = states.get(rec.vid);
    const afloat = kind.mode === 'boat' && !!vs?.afloat;
    const isWet = (q: { x: number; y: number; z: number }): boolean => isWater(blockOf(dim, q.x, q.y + 0.2, q.z)) || isWater(blockOf(dim, q.x, q.y + 1.6, q.z));
    // TODO(egress-plants): the collider body probe reads any non-air block - a short grass or a flower - as a
    // full block, so on a planted lawn a spot's floor can read a block high (the player then drops that block) and
    // its walk exit can fail (`vehicleEgress` then falls back to `plain`, a floor beside the hull). The fix belongs
    // in `colliderBodyProbe` (collider-form.ts),
    // shared with the seats, rides and doors.
    const probe = {
      floor: (x: number, z: number, top: number, depth: number): number | null => {
        if (body) { try { return body.floorTop(dim, x, z, top, depth) ?? null; } catch { return null; } }
        return solidTop(dim, x, top, z, Math.ceil(depth));
      },
      free: (q: { x: number; y: number; z: number }): boolean => {
        try { return body ? body.bodyFree(dim, q) : !solidAt(dim, q.x, q.y + 0.1, q.z) && !solidAt(dim, q.x, q.y + 1, q.z) && !solidAt(dim, q.x, q.y + 1.7, q.z); } catch { return false; }
      },
      walkExit: (q: { x: number; y: number; z: number }, fall: number): boolean => { try { return !!body && body.hasWalkExit(dim, q, fall); } catch { return false; } },
      wet: isWet,
      escape: (from: { x: number; y: number; z: number }): { x: number; y: number; z: number } | undefined => {
        if (!body || !config.escape) return undefined;
        try { return body.escape(dim, from, config.escape)?.at; } catch { return undefined; }
      },
      // A straight line at body height, read through the runtime's solid spans (plants passed, as the drive does):
      // three parallel lines across the body's width, at its knee (over a 9/16 step), chest and head, every 1/8 block.
      lineClear: (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean => {
        const h = Math.max(from.y, to.y), dx = to.x - from.x, dz = to.z - from.z, len = Math.hypot(dx, dz);
        const n = Math.max(1, Math.ceil(len / 0.125)), px = len > 0 ? -dz / len : 0, pz = len > 0 ? dx / len : 0;
        let clear = false;
        for (let i = 0; i <= n; i++) {
          const x = from.x + dx * i / n, z = from.z + dz * i / n;
          let blocked = false;
          for (const o of [-0.29, 0, 0.29]) for (const up of [0.6, 1.2, 1.75]) if (!blocked && solidAt(dim, x + px * o, h + up, z + pz * o)) blocked = true;
          // Still leaving an obstruction the start sat in, or a wall met after open ground.
          if (!blocked) clear = true;
          else if (clear) return false;
        }
        return clear;
      },
    };
    const res = egress({
      pose, halfLength: kind.noseReach * k, halfWidth: kind.halfWidth * k, height: kind.height * k, scale: k,
      seat: rec.seat, current,
      airborne: groundUnder(dim, pose.x, pose.z, pose.y, 0.5, E.AIRBORNE_BLOCKS, true) === null,
      // A boat afloat: its waterline (origin + draft), the swimmer's feet half a block under it.
      waterline: afloat ? pose.y + (kind.draft ?? B.DRAFT) * k - 0.5 : undefined,
    }, probe, E);
    if (res.how === 'native' || res.how === 'moved' || res.how === 'none') {
      if (res.how === 'none') console.warn(`[craftmatic vehicle] no safe set-down for ${p.id} off ${rec.type}; left where Bedrock put it at ${current.x},${current.y},${current.z}`);
      else if (telemetry) console.warn(`CMVT ${JSON.stringify({ dismount: res.how, type: rec.type, at: current })}`);
      return;
    }
    let moved = false;
    try { moved = p.tryTeleport(res.at, { dimension: dim, checkForBlocks: true, keepVelocity: false }) === true; } catch { moved = false; }
    if (!moved) { try { p.teleport(res.at, { dimension: dim, keepVelocity: false }); moved = true; } catch { moved = false; } }
    // In the air: float down beside the hull (no fall damage), as off the flyer's cloud.
    if (moved && res.how === 'float') { try { p.addEffect('slow_falling', E.SLOW_FALL_TICKS, { amplifier: 0, showParticles: false }); } catch { /* no effect */ } }
    if (telemetry) console.warn(`CMVT ${JSON.stringify({ dismount: res.how, type: rec.type, from: current, at: res.at, moved })}`);
  };
  // ─── Board points (`BOARD`, VEH-17): invisible rideables under a parked, empty vehicle's far extremities ───
  const BD = config.board && places ? config.board : undefined;
  /** A vehicle's board points as last placed: the pose/size key they were placed for, and the point entities. */
  interface Board { vehicle: any; key: string; points: any[]; want: number }
  const boards = new Map<string, Board>();
  const alive = (x: any): boolean => { try { return typeof x.isValid === 'function' ? !!x.isValid() : x.isValid !== false; } catch { return false; } };
  /**
   * Write the ids of the points vehicle `e` stands on it (`pointsProperty`): Undo retires them with the vehicle even
   * where a point's chunk is not loaded (A-05). An empty list clears the property.
   */
  const recordBoard = (e: any, ids: string[]): void => {
    if (!BD?.pointsProperty) return;
    try { e.setDynamicProperty(BD.pointsProperty, ids.length ? JSON.stringify(ids) : undefined); } catch { /* gone */ }
  };
  const dropBoard = (vid: string): void => {
    const b = boards.get(vid);
    if (!b) return;
    // A point that cannot be removed now (its chunk unloaded) stays listed for Undo.
    const kept: string[] = [];
    for (const p of b.points) { try { p.remove(); } catch { try { if (typeof p.id === 'string') kept.push(p.id); } catch { /* gone */ } } }
    boards.delete(vid);
    if (alive(b.vehicle)) recordBoard(b.vehicle, kept);
  };
  /** Every board point type of this pack, one per size step (`BoardRuntimeConfig.types`). */
  const boardTypes: string[] = BD ? Object.values(BD.types) : [];
  const isBoard = (typeId: unknown): boolean => typeof typeId === 'string' && boardTypes.includes(typeId);
  /** The point type whose column is declared nearest a live scale (its size is its TYPE, never a size event). */
  const boardTypeAt = (k: number): string | undefined => {
    let best: string | undefined, gap = Infinity;
    for (const [pct, type] of Object.entries(BD?.types ?? {})) {
      const d = Math.abs(Number(pct) - k * 100);
      if (d < gap) { gap = d; best = type; }
    }
    return best;
  };
  /** What `player` rides now, if anything. */
  const ridingOn = (player: any): any => { try { return player.getComponent('minecraft:riding')?.entityRidingOn; } catch { return undefined; } };
  // ─── Moving parts (vehicle-parts.ts, audit A-02): doors, lids and cupboards drawn by the vehicle's own bones ───
  const PT = config.parts && pickPart ? config.parts : undefined;
  /** Each part's value per vehicle, read from its actor properties once a session (they persist with the world), then kept. */
  const partValues = new Map<string, number[]>();
  const partsOf = (e: any, kind: ScriptedVehicleType): number[] => {
    let v = partValues.get(e.id);
    if (!v) {
      v = (kind.parts ?? []).map((_p, i) => { try { return Number(e.getProperty(PT!.propertyPrefix + i)) || 0; } catch { return 0; } });
      partValues.set(e.id, v);
    }
    return v;
  };
  const setPart = (e: any, kind: ScriptedVehicleType, i: number, value: number): void => {
    try { e.setProperty(PT!.propertyPrefix + i, value); } catch { return; }
    partsOf(e, kind)[i] = value;
    const part = kind.parts![i]!;
    const swings = part.kind !== 'turnable' && part.kind !== 'lever';
    try { e.dimension.playSound(swings ? (value !== 0 ? 'random.door_open' : 'random.door_close') : 'random.click', e.location, { volume: 1, pitch: 1 }); } catch { /* sound unknown */ }
  };
  /** Close every part that swings out of the hull (`closesWhenMoving`): the vehicle is moving. */
  const closeParts = (e: any, kind: ScriptedVehicleType): void => {
    const values = partsOf(e, kind);
    kind.parts!.forEach((part, i) => { if (part.closes && values[i] !== 0) setPart(e, kind, i, 0); });
  };
  /**
   * A TAP on a parked vehicle that meant one of its parts (`pickVehiclePart`: near the eye, under the view) opens or
   * closes it (a turnable turns a step) and is answered: true. Moving, or no part meant: false, and the tap boards.
   */
  /** A slide's seat this runtime spawned and the tick it did, by `<vehicle id>:<slide>` (rides.js removes it at the foot). */
  const slideSeats = new Map<string, { seat: any; at: number }>();
  const say = (player: any, line: string): void => { try { player.onScreenDisplay.setActionBar(line); } catch { /* left */ } };
  /**
   * Ride slide `j` of the parked `vehicle` (vehicle-parts.ts `VehicleSlideRuntime`): its path turned to where the vehicle
   * stands now, a ride seat spawned at its top carrying it (rides.js's own keys: index, path, scale, and the owner so the
   * foot's hop skips this vehicle and the seat goes once ridden), the vehicle's placement tags copied (Undo takes it), and
   * the player seated `RETRY_TICKS` later (quirk `add-rider-spawn-tick`), checked and retried, then the ride command.
   */
  const rideSlide = (player: any, vehicle: any, kind: ScriptedVehicleType, j: number, pose: { x: number; y: number; z: number; yaw: number }, k: number): void => {
    const SL = config.slides, slide = kind.slides?.[j];
    if (!SL || !slide || !slidePath) return;
    const key = `${vehicle.id}:${j}`, held = slideSeats.get(key);
    if (held && alive(held.seat)) {
      let busy = false;
      try { busy = (held.seat.getComponent('minecraft:rideable')?.getRiders?.() ?? []).length > 0; } catch { busy = false; }
      if (busy) { say(player, 'Someone is on the slide - wait for them to reach the bottom'); return; }
      try { held.seat.remove(); } catch { /* gone */ }
    }
    const path = slidePath(slide.path, pose, k);
    if (path.length < 2) return;
    let seat: any;
    try { seat = vehicle.dimension.spawnEntity(SL.seatType, path[0]); } catch { return; }
    try {
      seat.setDynamicProperty(SL.keys.index, slide.ride);
      seat.setDynamicProperty(SL.keys.path, JSON.stringify(path));
      seat.setDynamicProperty(SL.keys.scale, k);
      seat.setDynamicProperty(SL.keys.owner, vehicle.id);
    } catch { try { seat.remove(); } catch { /* gone */ } return; }
    const prefix = config.board?.placementTagPrefix;
    if (prefix) { try { for (const t of vehicle.getTags()) if (String(t).startsWith(prefix)) seat.addTag(t); } catch { /* untagged */ } }
    slideSeats.set(key, { seat, at: system.currentTick });
    const retry = config.board?.params.RETRY_TICKS ?? 2, tries = config.board?.params.RETRIES ?? 2;
    let n = 0;
    const attempt = (): void => {
      if (!alive(player) || !alive(seat)) return;
      if (ridingOn(player)?.id === seat.id) return;
      let ok = false;
      try { ok = seat.getComponent('minecraft:rideable')?.addRider?.(player) === true; } catch { ok = false; }
      if (ok) return;
      if (n++ < tries) { system.runTimeout(attempt, retry); return; }
      const l = seat.location;
      try { player.runCommand(`ride @s start_riding @e[type=${SL.seatType},c=1,x=${l.x},y=${l.y},z=${l.z},r=1]`); } catch { /* left */ }
    };
    system.runTimeout(attempt, retry);
    // A seat nobody took (every attempt refused) would stand where the vehicle WAS: it goes after three seconds empty.
    system.runTimeout(() => {
      if (!alive(seat)) return;
      let riders = 0;
      try { riders = (seat.getComponent('minecraft:rideable')?.getRiders?.() ?? []).length; } catch { riders = 0; }
      if (!riders) { try { seat.remove(); } catch { /* gone */ } slideSeats.delete(key); }
    }, 60);
    // At the foot rides.js sets the rider down through `colliderBodyProbe`, which reads blocks only: a slide on a
    // vehicle's roof (41395's, its foot 4.5 blocks up on the bus) then leaves the rider standing on air over the hull.
    // So once off the seat the rider is set down beside the hull the way a dismount is (`setDown`, `vehicleEgress`),
    // the foot standing for the seat they left; a set-down on solid ground beside the vehicle stays where it is.
    const foot = path[path.length - 1]!, vid = vehicle.id, dim = vehicle.dimension, type = String(vehicle.typeId);
    let on = false, ticks = 0;
    const watch = (): void => {
      if (!alive(player) || ticks++ > 1200) return;
      const riding = ridingOn(player)?.id === seat.id;
      if (riding) on = true;
      else if (on) { setDown({ player, vid, dim, seat: foot, pose: { ...pose }, k, type }); return; }
      else if (ticks > 60) return;
      system.runTimeout(watch, 1);
    };
    system.runTimeout(watch, 1);
    if (telemetry) console.warn(`CMVT ${JSON.stringify({ slide: j, ride: slide.ride, top: path[0] })}`);
  };
  const tapPart = (player: any, vehicle: any): boolean => {
    if (!PT || !player || player.typeId !== 'minecraft:player' || !vehicle) return false;
    const kind = config.types[String(vehicle.typeId)];
    const parts = kind?.parts ?? [], slides = kind?.slides ?? [];
    if (!kind || (!parts.length && !slides.length)) return false;
    const st = states.get(vehicle.id);
    const moving = !!st && (Math.abs(st.speed || 0) > PT.CLOSE_SPEED || Math.abs(st.vy || 0) > PT.CLOSE_SPEED);
    // A rider of this very vehicle taps from inside it: its parts answer, never its slide (they would leave the wheel).
    const aboard = ridingOn(player)?.id === vehicle.id;
    if (moving && (!slides.length || aboard)) return false;
    let eye: any, dir: any, loc: any, yaw = 0, k = 1;
    try { eye = player.getHeadLocation(); dir = player.getViewDirection(); loc = vehicle.location; yaw = Number(vehicle.getRotation().y) || 0; } catch { return false; }
    try { const sc = Number(vehicle.getComponent('minecraft:scale')?.value); if (Number.isFinite(sc) && sc > 0) k = sc; } catch { /* unscaled */ }
    const values = partsOf(vehicle, kind);
    // The body's leftover lean (a parked car's last squat), which the drive animation draws (`vehicleClientAnimation`).
    let pitch = 0, bank = 0;
    try { pitch = Number(vehicle.getProperty(config.props.pitch)) || 0; bank = Number(vehicle.getProperty(config.props.bank)) || 0; } catch { /* level */ }
    const pose = { x: loc.x, y: loc.y, z: loc.z, yaw, pitch, bank, ...(kind.bodyPivot ? { pivot: kind.bodyPivot } : {}) };
    // A part the view ray enters, else a slide it enters (looked up at from the ground), else a part by the cone
    // (`pickVehicleTap`); a rider of this vehicle never starts its slide (they would leave the wheel).
    const usable = aboard ? [] : slides;
    let meant: { part: number } | { slide: number } | null;
    if (pickTap) meant = pickTap(pickPart!, parts, usable, pose, k, eye, dir, values.map(v => v !== 0), moving, PT);
    else { const q = moving ? -1 : pickPart!(parts, pose, k, eye, dir, values.map(v => v !== 0), PT); meant = q >= 0 ? { part: q } : null; }
    if (!meant) return false;
    if ('slide' in meant) {
      // A slide: refused while the vehicle moves (its path would leave the chute behind), else ridden from where it stands.
      if (moving) { say(player, 'The slide works when the vehicle is parked - wait for it to stop'); return true; }
      rideSlide(player, vehicle, kind, meant.slide, { x: loc.x, y: loc.y, z: loc.z, yaw }, k);
      return true;
    }
    const i = meant.part;
    const part = parts[i]!;
    setPart(vehicle, kind, i, part.kind === 'turnable' ? (values[i]! + part.angle) % 36000 : values[i] !== 0 ? 0 : part.angle);
    if (telemetry) console.warn(`CMVT ${JSON.stringify({ part: i, kind: part.kind, value: partsOf(vehicle, kind)[i] })}`);
    return true;
  };
  /**
   * Seat `player` in `vehicle` (from a board point). A player the device mounted on the point is taken off it FIRST and
   * added to the vehicle `RETRY_TICKS` later: ejected and added in one tick, the Pixel (round 30p, Sneak off: 13 of 13
   * holds) reported `addRider` true and left the player standing under the hull. Every `addRider` is CHECKED
   * `RETRY_TICKS` later by what the player rides (a `true` is not a seat), retried, then the ride command.
   */
  const seatIn = (player: any, vehicle: any): void => {
    let tries = 0;
    const retry = (): boolean => {
      if (tries++ >= BD!.params.RETRIES) return false;
      system.runTimeout(attempt, BD!.params.RETRY_TICKS);
      return true;
    };
    const attempt = (): void => {
      if (!alive(player) || !alive(vehicle)) return;
      const on = ridingOn(player);
      if (on?.id === vehicle.id) { dropBoard(vehicle.id); return; }
      if (on) {
        // Off the point (or whatever else) first; the vehicle takes the player a couple of ticks later.
        try { on.getComponent('minecraft:rideable')?.ejectRider?.(player); } catch { /* already off */ }
        boardLog('off', player, on);
        system.runTimeout(attempt, BD!.params.RETRY_TICKS);
        return;
      }
      let ride: any;
      try { ride = vehicle.getComponent('minecraft:rideable'); } catch { return; }
      if (!ride) return;
      try { if ((ride.getRiders?.() ?? []).some((r: any) => r?.typeId === 'minecraft:player')) return; } catch { /* treat as free */ }
      let ok = false;
      try { ok = ride.addRider(player) === true; } catch { ok = false; }
      boardLog('seat', player, vehicle, { ok, tries });
      if (ok) {
        // Confirmed only by what the player then rides (a `true` was not a seat on the Pixel, 30p).
        system.runTimeout(() => {
          if (!alive(player) || !alive(vehicle)) return;
          const seated = ridingOn(player)?.id === vehicle.id;
          boardLog('check', player, vehicle, { seated, tries });
          if (seated) { dropBoard(vehicle.id); return; }
          if (!retry()) command();
        }, BD!.params.RETRY_TICKS);
        return;
      }
      // Refused in a spawn tick (quirk `add-rider-spawn-tick`): again a couple of ticks later, then the command.
      if (!retry()) command();
    };
    const command = (): void => {
      const l = vehicle.location;
      try { player.runCommand(`ride @s start_riding @e[type=${vehicle.typeId},c=1,x=${l.x},y=${l.y},z=${l.z},r=1]`); } catch { /* left */ }
      boardLog('command', player, vehicle);
    };
    attempt();
  };
  /** With telemetry on: one `CMVT {"board":...}` content-log line per board event, echoed to the player's chat (a phone's content log may not cover the session). */
  const boardLog = (how: string, player: any, point: any, extra?: Record<string, unknown>): void => {
    if (!telemetry) return;
    let d = -1;
    try { const a = player.location, b = point.location; d = Math.round(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 10) / 10; } catch { /* gone */ }
    const line = `CMVT ${JSON.stringify({ board: how, point: point?.id ?? null, dist: d, ...extra })}`;
    console.warn(line);
    try { player.sendMessage?.(line); } catch { /* not a player */ }
  };
  /** A hold or a tap on a board point: off the point if the device seated them on it, into its vehicle. */
  const boardFrom = (player: any, point: any, tap = false): void => {
    if (!BD || !player || player.typeId !== 'minecraft:player' || !point || !isBoard(point.typeId)) return;
    // A rider of anything but a board point is never pulled out by a tap on another vehicle's point (Saga 30u: seated in
    // the McLaren, a tap toward the Milano hit its point and moved the player across, 2 of 2).
    const on = ridingOn(player);
    if (on && !isBoard(on.typeId)) return;
    let owner: unknown;
    try { owner = point.getDynamicProperty(BD.ownerProperty); } catch { owner = undefined; }
    let vehicle: any;
    try { vehicle = typeof owner === 'string' ? world.getEntity(owner) : undefined; } catch { vehicle = undefined; }
    if (!vehicle || !alive(vehicle)) {
      try { point.getComponent('minecraft:rideable')?.ejectRider?.(player); } catch { /* not on it */ }
      try { point.remove(); } catch { /* gone */ }
      return;
    }
    // A tap on a point under a parked vehicle's door, meant for the door, opens it instead (`tapPart`).
    if (tap && !on && tapPart(player, vehicle)) return;
    // `seatIn` takes the player off the point first, a tick apart from the seating.
    seatIn(player, vehicle);
  };
  /**
   * Keep vehicle `e`'s board points: none while it is `busy` (a rider aboard, moving); every `CHECK_TICKS` while it
   * is parked and empty, placed for its pose and live size (re-placed when either changed, or one went missing),
   * and a player the device seated on a point natively (a hold, or the Mount button) moved into the vehicle.
   */
  const tendBoard = (e: any, dim: any, kind: ScriptedVehicleType, busy: boolean, loc: any, yaw: number): void => {
    if (!BD || !kind.board?.length) return;
    if (busy) { dropBoard(e.id); return; }
    if ((tick + (e.id.length % BD.params.CHECK_TICKS)) % BD.params.CHECK_TICKS !== 0) return;
    let k = 1;
    try { const s = Number(e.getComponent('minecraft:scale')?.value); if (Number.isFinite(s) && s > 0) k = s; } catch { /* unscaled */ }
    const key = `${Math.round(loc.x * 4)},${Math.round(loc.y * 4)},${Math.round(loc.z * 4)},${Math.round(yaw)},${k}`;
    const b = boards.get(e.id);
    // A point whose spawn failed (its chunk not yet loaded after a world reload: the Pixel listed 2 of 4 in round 30o)
    // is placed again at the next check, with the rest, until every one stands.
    if (b && b.key === key && b.points.length === b.want && b.points.every(alive)) {
      for (const p of b.points) {
        let on: any[] = [];
        try { on = p.getComponent('minecraft:rideable')?.getRiders?.() ?? []; } catch { on = []; }
        for (const r of on) if (r?.typeId === 'minecraft:player') { boardLog('native', r, p); boardFrom(r, p); }
      }
      return;
    }
    dropBoard(e.id);
    if (!b) {
      // First placement by THIS runtime: points of this vehicle left by an earlier one (a world reopened) go first,
      // so a reload never doubles them until the sweep.
      // As far as any column can stand: a tip, or a side column under what is drawn across from the axis.
      const step = BD.params.ALONG_STEP_BLOCKS;
      const far = (p: BoardPoint): number => (p.along ?? []).reduce((m: number, a, i) => (a === null ? m : Math.max(m, Math.hypot(i * step, Math.max(Math.abs(a[0]), Math.abs(a[1]))))), Math.hypot(p.x, p.z));
      // A lifted column (a high part's, `boardPointPlaces`) stands up to the part's top over the base.
      const high = (kind.tapAt ?? []).reduce((m, t) => Math.max(m, Number(t[3]) || 0), 0) * k;
      const reach = kind.board.reduce((m, p) => Math.max(m, far(p)), 0) * k + BD.params.COLUMN_WIDTH * k + 2 + high;
      const old: any[] = [];
      for (const type of boardTypes) { try { old.push(...dim.getEntities({ type, location: { x: loc.x, y: loc.y, z: loc.z }, maxDistance: reach })); } catch { /* not loaded */ } }
      for (const p of old) { try { if (p.getDynamicProperty(BD.ownerProperty) === e.id) p.remove(); } catch { /* gone */ } }
    }
    const at = places!(kind.board, { x: loc.x, y: loc.y, z: loc.z, yaw }, k, BD.params, kind.tapAt);
    if (!at.length) { boards.set(e.id, { vehicle: e, key, points: [], want: 0 }); return; }
    const type = boardTypeAt(k), points: any[] = [];
    if (!type) { boards.set(e.id, { vehicle: e, key, points: [], want: 0 }); return; }
    // The vehicle's placement tag goes on each point: Undo's tag sweep then takes a point wherever it loads (A-05).
    let tags: string[] = [];
    const prefix = BD.placementTagPrefix;
    if (prefix) try { tags = (e.getTags?.() ?? []).filter((t: unknown) => typeof t === 'string' && t.startsWith(prefix)); } catch { tags = []; }
    for (const q of at) {
      let p: any;
      try { p = dim.spawnEntity(type, q); } catch { continue; }
      try { p.setDynamicProperty(BD.ownerProperty, e.id); } catch { /* the sweep removes an ownerless point */ }
      for (const t of tags) { try { p.addTag(t); } catch { /* untagged: still owned and listed */ } }
      points.push(p);
    }
    boards.set(e.id, { vehicle: e, key, points, want: at.length });
    recordBoard(e, points.map(p => { try { return p.id as string; } catch { return ''; } }).filter(Boolean));
  };
  /** Every board point in the loaded world that is not one this runtime keeps (its vehicle gone, or left by a reload): removed. */
  const sweepBoards = (): void => {
    if (!BD) return;
    const kept = new Set<string>();
    for (const [vid, b] of boards) {
      if (!alive(b.vehicle)) { dropBoard(vid); continue; }
      for (const p of b.points) { try { kept.add(p.id); } catch { /* gone */ } }
    }
    for (const dim of dims()) {
      const list: any[] = [];
      for (const type of boardTypes) { try { list.push(...dim.getEntities({ type })); } catch { /* not loaded */ } }
      for (const p of list) { try { if (!kept.has(p.id)) p.remove(); } catch { /* gone */ } }
    }
  };
  if (BD) {
    // A HOLD on a point is the interact: left to mount the player on the point natively (the route the Mount button
    // proved on the Saga, 30o), then moved into the vehicle a tick later (before-event callbacks are restricted);
    // `tendBoard` catches a native mount this misses. A TAP is a hit (quirk `tap-is-hit`).
    try {
      world.beforeEvents.playerInteractWithEntity.subscribe((ev: any) => {
        if (!isBoard(ev.target?.typeId)) return;
        const player = ev.player, point = ev.target;
        system.run(() => { boardLog('hold', player, point); boardFrom(player, point); });
      });
    } catch { /* not in this API: the native mount on the point is moved into the vehicle by `tendBoard` */ }
    try { world.afterEvents.entityHitEntity.subscribe((ev: any) => { if (isBoard(ev.hitEntity?.typeId)) { boardLog('tap', ev.damagingEntity, ev.hitEntity); boardFrom(ev.damagingEntity, ev.hitEntity, true); } }); } catch { /* not in this API */ }
    /**
     * The HULL boards too (VEH-17, Saga 30t). A tap on the vehicle itself is a hit, which nothing answered: only its
     * board points did, and a child taps the ship it sees. A hold under the 100 % Milano ~7 blocks from its root showed
     * the Mount prompt in Survival and seated nobody (tap, hold and the Mount button alike; Creative seated). So a hit
     * on a scripted vehicle seats a player who rides nothing, and a hold is checked `RETRY_TICKS` later and seated by
     * script when the native mount has not taken. `seatIn` refuses a vehicle a player already rides.
     * A hold the device refuses (Survival, past ~6 blocks from the root) raises NO script event (Saga 30u/30v: no
     * `hull-hold` line in either session), so the hold path is only a fallback; reach is kept by the hit box's size
     * (`BOARD.HULL_HIT_HALF_MAX_BLOCKS`) and the board points. A rider of another vehicle is left alone: a deliberate
     * HOLD switches them natively and driving into this vehicle is the hop (VEH-12), both kept (Saga 30v).
     */
    const boardHull = (how: string, player: any, vehicle: any): void => {
      if (!player || player.typeId !== 'minecraft:player' || !vehicle || !config.types[String(vehicle.typeId)]) return;
      // A tap meant for one of its doors or cupboards opens it (a rider's too); a hold always boards.
      if (how === 'hull-tap' && tapPart(player, vehicle)) return;
      if (ridingOn(player)) return;
      boardLog(how, player, vehicle);
      seatIn(player, vehicle);
    };
    try { world.afterEvents.entityHitEntity.subscribe((ev: any) => boardHull('hull-tap', ev.damagingEntity, ev.hitEntity)); } catch { /* not in this API */ }
    try {
      world.beforeEvents.playerInteractWithEntity.subscribe((ev: any) => {
        const player = ev.player, vehicle = ev.target;
        if (!vehicle || !config.types[String(vehicle.typeId)]) return;
        // The native mount, when the device allows it, has taken by then; `boardHull` leaves a seated player alone.
        system.runTimeout(() => { if (alive(player) && alive(vehicle)) boardHull('hull-hold', player, vehicle); }, BD.params.RETRY_TICKS);
      });
    } catch { /* not in this API */ }
  }
  // This pack's vehicles by dimension id. A family query per dimension every `FLEET_RESCAN_TICKS`, and the ones
  // spawned (the wand) or loaded with their chunk in between come from the events. Querying every tick cost 13 % of
  // the scripts' busy time on both phones (round 30zq profile: three dimensions x 13 packs, each query returning every pack's
  // vehicles, PIN-02); a vehicle removed between scans fails `alive` and is skipped.
  const FLEET_RESCAN_TICKS = 20;
  const fleet = new Map<string, Map<string, any>>();
  let fleetScannedAt = -Infinity;
  const enlist = (e: any): void => {
    let dimId: string;
    try { if (!config.types[String(e.typeId)]) return; dimId = e.dimension.id; } catch { return; }
    let ofDim = fleet.get(dimId);
    if (!ofDim) fleet.set(dimId, ofDim = new Map());
    ofDim.set(e.id, e);
  };
  try { world.afterEvents.entitySpawn.subscribe((ev: any) => enlist(ev.entity)); } catch { /* the rescan finds it */ }
  try { world.afterEvents.entityLoad.subscribe((ev: any) => enlist(ev.entity)); } catch { /* the rescan finds it */ }
  /** The night flag, read every `FLEET_RESCAN_TICKS` (a native call per pack per tick otherwise; a second late is nothing). */
  let isNight = false;
  let tick = 0, busyMs = 0, busyTicks = 0;
  system.runInterval(() => {
    tick++;
    ageCells(tick);
    seen = new Set();
    const started = Date.now();
    if (tick - fleetScannedAt >= FLEET_RESCAN_TICKS) {
      fleetScannedAt = tick;
      try { isNight = night(world.getTimeOfDay(), HL); } catch { /* no clock */ }
      for (const dim of dims()) {
        // One query per dimension for every scripted type (per type, 60367's seven vehicle types made 21 queries a tick).
        let list: any[] = [];
        try { list = dim.getEntities({ families: ['craftmatic_vehicle'] }); } catch { continue; }
        const ofDim = new Map<string, any>();
        for (const e of list) { try { if (config.types[String(e.typeId)]) ofDim.set(e.id, e); } catch { /* gone */ } }
        fleet.set(dim.id, ofDim);
      }
    }
    for (const dim of dims()) {
      const ofDim = fleet.get(dim.id);
      if (!ofDim || !ofDim.size) continue;
      const list: any[] = [];
      for (const [id, e] of ofDim) { if (alive(e)) list.push(e); else ofDim.delete(id); }
      for (const e of list) {
        const type = String(e.typeId), kind = config.types[type];
        if (!kind) continue;
        let loc: any, rot: any;
        try { loc = e.location; rot = e.getRotation(); } catch { continue; }
        let st = states.get(e.id);
        if (!st || Math.hypot(loc.x - st.x, loc.z - st.z) > 3 || Math.abs(loc.y - st.y) > 3) {
          // First sight, or moved by something else (the wand, a /tp, a test, a time jump): start from where it stands.
          const light = st?.light;
          if (kind.mode === 'plane') {
            const g = groundUnder(dim, loc.x, loc.z, loc.y, 0.5, 4, true);
            const onGround = g !== null && Math.abs(loc.y - g) < 1;
            st = { x: loc.x, y: onGround ? g : loc.y, z: loc.z, yaw: rot.y, pitch: 0, speed: 0, vy: 0, onGround, bank: 0, jumpHeld: false, diving: false, wheel: 0 };
          } else if (kind.mode === 'car' || kind.mode === 'hover') {
            st = { x: loc.x, y: loc.y, z: loc.z, yaw: rot.y, speed: 0, vy: 0, onGround: true, boost: 0, cooldown: 0, pitch: 0, bank: 0, wheel: 0 };
          } else {
            st = { x: loc.x, y: loc.y, z: loc.z, yaw: rot.y, speed: 0, vy: 0, afloat: false, boost: 0, cooldown: 0, pitch: 0, bank: 0, wheel: 0 };
          }
          st.light = light;
          st.parked = 0;
          // The wand's size (`minecraft:scale`) scales the footprint and the probes.
          let scale = 1;
          try { const s = Number(e.getComponent('minecraft:scale')?.value); if (Number.isFinite(s) && s > 0) scale = s; } catch { /* unscaled */ }
          st.scale = scale;
          // TODO(vehicle-scale-cache): read once at first sight (or after a jump): a size event that lands after the
          // runtime first saw the vehicle (a wand resize of a parked one) leaves the footprint and probes at the old
          // size until it is moved by something else. The set-down reads the live scale (`liveK` below).
        }
        const k = st.scale || 1;
        // Moving: its doors, lids and cupboards swing shut (a JS check each tick; native calls only when one closes).
        if (PT && kind.parts?.length && Math.abs(st.speed || 0) > PT.CLOSE_SPEED) closeParts(e, kind);
        let riders: any[] = [];
        try { riders = e.getComponent('minecraft:rideable')?.getRiders?.() ?? []; } catch { /* none */ }
        const driver = riders.find((r: any) => r && r.typeId === 'minecraft:player');
        // Who is aboard, and where they sit: a player missing next tick got off (`setDown`).
        poses.set(e.id, { x: loc.x, y: loc.y, z: loc.z, yaw: rot.y });
        // The set-down reads the LIVE scale: `st.scale` is read once at first sight, and a size event that lands
        // after it (a wand resize, a placement whose event follows the spawn) would leave it at the old size.
        let liveK = k;
        if (riders.length) { try { const s = Number(e.getComponent('minecraft:scale')?.value); if (Number.isFinite(s) && s > 0) liveK = s; } catch { /* unscaled */ } }
        for (const r of riders) {
          if (!r || r.typeId !== 'minecraft:player') continue;
          let at: any;
          try { at = r.location; } catch { continue; }
          seen.add(r.id);
          aboard.set(r.id, { player: r, vid: e.id, dim, seat: { x: at.x, y: at.y, z: at.z }, pose: { x: loc.x, y: loc.y, z: loc.z, yaw: rot.y }, k: liveK, type });
        }
        // Board points under a parked, empty vehicle's far extremities; none while anyone rides or it moves (`BOARD`).
        if (BD) tendBoard(e, dim, kind, riders.length > 0 || Math.abs(st.speed || 0) > BD.params.STILL_SPEED || Math.abs(st.vy || 0) > BD.params.STILL_SPEED, loc, rot.y);
        const input: { x: number; y: number; jump: boolean; rider: boolean; lookPitch?: number } = { x: 0, y: 0, jump: false, rider: !!driver };
        if (driver) {
          try { const v = driver.inputInfo?.getMovementVector?.(); input.x = v?.x ?? 0; input.y = v?.y ?? 0; } catch { /* no input */ }
          try { input.jump = !!(driver.isJumping || driver.inputInfo?.getButtonState?.('Jump') === 'Pressed'); } catch { /* no input */ }
          // Where the driver's VIEW looks (the camera runtime's free look), else the rider's own pitch.
          if (kind.mode === 'plane') {
            let look: unknown;
            try { look = e.getDynamicProperty(DYN.lookPitch); } catch { /* none */ }
            if (typeof look === 'number' && Number.isFinite(look)) input.lookPitch = look;
            else { try { input.lookPitch = Number(driver.getRotation().x) || 0; } catch { /* none */ } }
          }
        }
        const o = overrides.get(e.id);
        if (o) { input.x = o.x; input.y = o.y; input.jump = o.jump; input.rider = true; if (--o.ticks <= 0) overrides.delete(e.id); }
        // Left by a HOP (its rider flew or drove into another mount, bedrock-ride-hop.ts): an aircraft
        // hovers where it was left, holding its state (a rider back aboard flies on at the speed it had);
        // a car, hover craft or boat stops where it is. A rider aboard again ends the hold.
        let held = false;
        try { held = e.getDynamicProperty(DYN.hold) === true; } catch { /* none */ }
        if (held && input.rider) { try { e.setDynamicProperty(DYN.hold, undefined); } catch { /* gone */ } held = false; }
        if (held) {
          if (kind.mode === 'plane') { states.set(e.id, st); continue; }
          st.speed = 0;
          if (st.vy !== undefined) st.vy = 0;
          try { e.setDynamicProperty(DYN.hold, undefined); } catch { /* gone */ }
        }
        // Hotbar slot 8 on a ground vehicle: the dimensional shift (VEH-21, `DIMENSIONAL_SHIFT`). The touch is a button:
        // the hotbar goes back to the slot it was on; the jump takes this whole tick (no physics on top of it).
        if (SH && driver && (kind.mode === 'car' || kind.mode === 'hover')) {
          let slot = -1;
          try { slot = Number(driver.selectedSlotIndex); } catch { /* no hotbar */ }
          if (slot === SH.SLOT) {
            const back = slotBefore.get(driver.id) ?? 0;
            try { driver.selectedSlotIndex = back; } catch { /* left */ }
            const last = shiftedAt.get(e.id);
            if (last === undefined || tick - last >= SH.COOLDOWN_TICKS) {
              const to = shiftTarget(dim, st, kind, k);
              if (typeof to === 'string') shiftNote.set(e.id, { text: to, until: tick + SH.NOTE_TICKS });
              else {
                shiftedAt.set(e.id, tick);
                try { dim.playSound(SH.SOUND, { x: st.x, y: st.y, z: st.z }, { volume: SH.VOLUME }); } catch { /* no sound */ }
                st.x = to.x; st.y = to.y; st.z = to.z;
                st.speed = 0; st.vy = 0; st.onGround = false;
                st.climbHold = 0; st.climbBase = undefined; st.climbSpent = false;
                try { e.teleport({ x: st.x, y: st.y, z: st.z }, { rotation: { x: 0, y: st.yaw }, keepVelocity: false }); } catch { /* unloaded */ }
                try { dim.playSound(SH.SOUND, { x: st.x, y: st.y, z: st.z }, { volume: SH.VOLUME }); } catch { /* no sound */ }
                shiftNote.set(e.id, { text: '§d[SHIFTED]§r', until: tick + SH.NOTE_TICKS });
                states.set(e.id, st);
                continue;
              }
            }
          } else if (slot >= 0) slotBefore.set(driver.id, slot);
        }
        const noseReach = kind.noseReach * k;
        // Headlights: a driver at night, moving or lately moved.
        st.parked = Math.abs(st.speed) > 0.2 || Math.abs(input.y) > 0.15 ? 0 : (st.parked || 0) + 1;
        if (isNight && input.rider && st.parked < HL.PARK_TICKS && kind.mode !== 'plane') {
          if (tick % HL.EVERY_TICKS === 0) placeLight(e, st, lightCell(st.x, st.y, st.z, st.yaw, noseReach, HL));
        } else if (st.light || (tick % 40 === 0 && !input.rider)) clearLight(e, st);
        const rad = st.yaw * Math.PI / 180, fx = -Math.sin(rad), fz = Math.cos(rad);
        const reach = noseReach + 0.5;
        // Terrain that is not loaded (no block to read under the vehicle or at its nose) is not
        // "no ground": hold still until it loads. An empty car ran off the loaded area on the
        // Pixel and fell 250 blocks through the unread ground (2026-09-25).
        if (!blockOf(dim, st.x, st.y - 0.5, st.z) || !blockOf(dim, st.x + fx * reach, st.y, st.z + fz * reach)) {
          st.speed = 0;
          if (st.vy !== undefined) st.vy = 0;
          states.set(e.id, st);
          continue;
        }
        let r: any, ground: number | null = null;
        let fp: { halfLength: number; halfWidth: number; lo: number; hi: number } | undefined;
        // The collision response's climb allowance this tick (blocks) and its order (`resolveMove`).
        let climb = 0, climbFirst = false;
        if (kind.mode === 'plane') {
          // Parked, nobody at the controls: nothing to integrate.
          if (!input.rider && st.onGround && Math.abs(st.speed) < 0.05) { states.set(e.id, st); continue; }
          ground = groundUnder(dim, st.x, st.z, st.y, F.STEP_UP, st.onGround ? 3 : 48, true);
          r = flight(st, input, { ground }, F, 0.05);
          // Nobody aboard and sinking to park: never down onto a player under its footprint (the rider who
          // just sneaked off fell straight under it and the X-wing parked ON the child, Saga 30j s79). It
          // holds `PARK_CLEARANCE` over the highest head under it, level, and sinks on when they walk out.
          if (!input.rider && r.state.y < st.y) {
            let players: any[] = [];
            try { players = dim.getPlayers(); } catch { /* none */ }
            const L = noseReach, W = kind.halfWidth * k, rx = -Math.cos(rad), rz = -Math.sin(rad);
            let floor: number | null = null;
            for (const p of players) {
              let pl: any;
              try { pl = p.location; } catch { continue; }
              const dx = pl.x - st.x, dz = pl.z - st.z;
              // Under the hull: within the footprint (a step of margin) and below the base. Standing on it is not under it.
              if (Math.abs(dx * fx + dz * fz) > L + 0.5 || Math.abs(dx * rx + dz * rz) > W + 0.5 || pl.y >= st.y) continue;
              const top = pl.y + F.PLAYER_HEIGHT + F.PARK_CLEARANCE;
              floor = floor === null ? top : Math.max(floor, top);
            }
            if (floor !== null && r.state.y < floor) {
              // Hold where it is (never lifted by someone walking under a lower hull), level, still to sink.
              r.state.y = Math.min(st.y, floor); r.state.vy = 0; r.state.onGround = false;
              r.state.pitch = st.pitch < 0 ? Math.min(0, st.pitch + F.ATTITUDE_RATE * 0.05) : Math.max(0, st.pitch - F.ATTITUDE_RATE * 0.05);
            }
          }
          r.state.wheel = st.wheel + (r.state.onGround ? r.state.speed * 0.05 * 57.2958 : 0);
          // The whole airframe must clear, on the ground too: a ship lifts itself over a step (`resolveMove`'s climb)
          // rather than sliding its hull through it. A band that skipped the step's height on the ground let half the
          // Milano's hull through a one-block step, and points already inside were then never counted aloft (the
          // sweep blocks only on ENTERING a solid; simulator vehicle course, 2026-09-30).
          fp = { halfLength: noseReach, halfWidth: kind.halfWidth * k, lo: 0.1, hi: Math.max(0.2, kind.height * k - 0.1) };
          // A ship pushed into a hill or a wall lifts itself over it (a rider's ship only: an empty one sinks to park).
          if (input.rider) { climb = F.AUTO_CLIMB * 0.05; climbFirst = true; }
        } else if (kind.mode === 'car' || kind.mode === 'hover') {
          // Parked, nobody at the wheel, on the ground: nothing to integrate.
          if (!input.rider && st.onGround && Math.abs(st.speed) < 0.02) { states.set(e.id, st); continue; }
          const hover = kind.mode === 'hover';
          const base: any = hover ? H : C;
          // Per-type overrides (the time machine's top speed), then the live top speed another runtime set.
          let P: any = kind.car ? { ...base, ...kind.car } : base;
          try { const top = Number(e.getDynamicProperty(DYN.topSpeed)); if (Number.isFinite(top) && top > 0) P = { ...P, MAX_SPEED: top, BOOST_SPEED: Math.max(P.BOOST_SPEED, top) }; } catch { /* none */ }
          const lift = hover ? H.RIDE_HEIGHT : 0;
          const noseX = st.x + fx * reach, noseZ = st.z + fz * reach, tailX = st.x - fx * reach, tailZ = st.z - fz * reach;
          // What it stands on: SOLID ground for a car (water is not a road); ground or water for a hover craft, plus its ride height.
          // Scanning down from a step's height over its base, a span whose top is a climbable
          // step or lower is the ground; a higher span whose underside is over the base is an
          // OVERHANG the car passes under, not ground; a higher span the base is inside is a
          // wall, reported by its top. Reading an overhang's top as "a wall under the centre"
          // turned into "no ground": 10797's doll car (1 block tall) drove under a collider
          // and fell through the world to y -104 (Saga, 2026-09-29).
          const footY = st.y - lift;
          const below = (px: number, pz: number, depth: number): number | null => {
            const g = groundUnder(dim, px, pz, footY, P.STEP_UP, depth, hover);
            return g === null ? null : g + lift;
          };
          ground = below(st.x, st.z, st.onGround ? 4 : 48);
          // It stands on the highest step under its WHOLE footprint, not only under its centre (A-12, 2026-11-15): a
          // long car met the course hill's next step with its nose while its centre was still on the road, and the band
          // over the step refused it (41395, 42172, 75397 trapped). Rows along it and lines across it
          // (`FOOTPRINT.SUPPORT_*`), each read from a step's height down to the cell under the base (three cells, cached per tick: the one it stands on counts, or a long hull partly over a kerb drops off it and climbs back on, tick after tick);
          // a wall there (higher than a step) is the sweep's, not ground. A wall under the CENTRE keeps its meaning.
          {
            const L = Math.max(0, noseReach - 0.05), W = Math.max(0, kind.halfWidth * k - 0.05), rx = -Math.cos(rad), rz = -Math.sin(rad);
            const rows = Math.max(1, Math.min(Number(FP.SUPPORT_MAX_ROWS) || 24, Math.ceil(2 * L / FP.SPACING)));
            const cols = Math.max(1, Math.min(Number(FP.SUPPORT_MAX_COLS) || 4, Math.ceil(2 * W / FP.SPACING)));
            let support: number | null = null;
            for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
              const a = -L + 2 * L * i / rows, sd = -W + 2 * W * j / cols;
              const px = st.x + fx * a + rx * sd, pz = st.z + fz * a + rz * sd;
              const g = groundUnder(dim, px, pz, footY, P.STEP_UP, 2, hover);
              // A step has air on it: a top with more solid right over it is a WALL's face, read one block at a time
              // (the window ends a step over the base), and taking it climbed a parked car up a 3-high wall its
              // footprint overlapped, a block every few ticks (42172, regression mclaren-walls-30m).
              if (g !== null && g <= footY + P.STEP_UP + 1e-6 && (support === null || g > support) && !solidAt(dim, px, g + 0.1, pz) && !solidAt(dim, px, g + 0.6, pz)) support = g;
            }
            if (support !== null && (ground === null || (ground - st.y <= P.STEP_UP && support + lift > ground))) ground = support + lift;
          }
          const groundFront = below(noseX, noseZ, 4), groundRear = below(tailX, tailZ, 4);
          // Scrambling up a wall (`resolveMove` climbed or rose last tick): while the stick still pushes,
          // the car HOLDS the height it climbed to until its wheels find ground there - its centre is
          // still over the pit or the road it climbed out of - for at most `CLIMB_HOLD_TICKS`.
          const pushing = Math.abs(input.y) >= P.DEADZONE;
          const standing = ground !== null && ground >= st.y - 0.05;
          // Letting go ends a climb (and a spent one: the next push may try again); standing on ground
          // again ends it too, and a new climb counts its height from there.
          if (!pushing) st.climbSpent = false;
          if (st.climbHold > 0 && (!pushing || standing)) st.climbHold = 0;
          if (standing) st.climbBase = undefined;
          const holding = st.climbHold > 0;
          r = car(st, input, {
            // A wall under the centre (the base inside a solid) is not "no ground": it holds its height; nor is
            // the drop under a car still scrambling over a wall's top.
            ground: ground !== null && ground - st.y > P.STEP_UP ? st.y : holding && (ground === null || ground < st.y) ? st.y : ground,
            groundFront, groundRear,
            inWater: !hover && isWater(blockOf(dim, st.x, st.y + 0.2, st.z)), wheelbase: 2 * reach,
          }, P, 0.05);
          // A car pushed into a wall scrambles up it, to `RISE_MAX` over where it started climbing - once
          // per push: a wall still in the way at the top is too high, and it drops back (`climbSpent`).
          // The last step is cut to what is left of `RISE_MAX`, so the climb ends exactly there (three whole steps of
          // 0.3 stopped 42172 at 0.9, its band's bottom a float's width inside a two-block kerb's top, simulator 2026-09-30).
          const left = P.RISE_MAX - (st.y - (st.climbBase ?? st.y));
          if (pushing && !st.climbSpent && left > 0.01) climb = Math.min(P.CLIMB_RATE * 0.05, left);
          // Signed distance rolled, as degrees of a one-block wheel (wrapped into the property's range).
          r.state.wheel = hover ? 0 : (((st.wheel + (r.state.onGround ? r.state.speed * 0.05 * 57.2958 : 0)) % 100000) + 100000) % 100000;
          fp = { halfLength: noseReach, halfWidth: kind.halfWidth * k, lo: P.STEP_UP - lift + 0.05, hi: Math.max(P.STEP_UP - lift + 0.1, kind.height * k - 0.1) };
        } else {
          const draft = (kind.draft ?? B.DRAFT) * k;
          const w = waterAt(dim, st, noseReach, draft);
          r = boat(st, input, w, { ...B, DRAFT: draft }, 0.05);
          r.state.wheel = 0;
          // From just above the waterline: a bank, a pier or a moored hull alongside.
          fp = { halfLength: noseReach, halfWidth: kind.halfWidth * k, lo: draft + 0.05, hi: Math.max(draft + 0.5, Math.min(kind.height * k, draft + 3)) };
        }
        const ns = r.state;
        // The swept footprint and its response: a corner, a wingtip or the hull's side meeting a block is
        // not a dead stop - the move climbs, steps round, slides along or rises (`resolveMove`); only a
        // move none of those clears is blocked.
        let sweepChecks = 0, how = 'clear';
        if (fp && (Math.hypot(ns.x - st.x, ns.z - st.z) > 1e-4 || Math.abs(ns.yaw - st.yaw) > 1e-3 || Math.abs(ns.y - st.y) > 1e-4)) {
          const solid = (x: number, y: number, z: number): boolean => solidAt(dim, x, y, z);
          // A ship's band tilts with its nose (an airframe pitched up clears what is under its tail); a car's and a
          // hover craft's stays LEVEL: a car pitched nose-up on a kerb's edge would let its nose pass while its
          // body between the wheels went through the edge (42172 on a two-block kerb, simulator 2026-09-30).
          const tilt = kind.mode === 'plane' || kind.mode === 'boat';
          const from = { x: st.x, y: st.y, z: st.z, yaw: st.yaw, pitch: tilt ? st.pitch || 0 : 0 };
          const res = resolve(from, { x: ns.x, y: ns.y, z: ns.z, yaw: ns.yaw, pitch: tilt ? ns.pitch || 0 : 0 }, fp, solid, FP, MV, { climb, climbFirst }, sweep);
          sweepChecks = res.checks;
          how = res.how;
          if (how !== 'clear') {
            if (Math.abs(res.pose.y - ns.y) > 1e-6 && ns.vy !== undefined) ns.vy = 0;
            ns.x = res.pose.x; ns.y = res.pose.y; ns.z = res.pose.z; ns.yaw = res.pose.yaw;
            ns.speed = how === 'slide' ? ns.speed * res.kept : how === 'climb' || how === 'deflect' || how === 'rest' ? ns.speed : 0;
            // Resting on what is under its band: on the ground there (a car's throttle and steering work only on the ground).
            if (how === 'rest' && ns.onGround !== undefined) ns.onGround = true;
            if (how === 'blocked') r.event = kind.mode === 'boat' ? 'beached' : 'blocked';
            r.hit = res.at;
          }
        }
        // A car that climbed or rose this tick holds that height while it drives on (`CLIMB_HOLD_TICKS`).
        // Blocked at the top of a climb: the wall is too high; the hold ends (it drops back) and the push is spent.
        if (kind.mode === 'car' || kind.mode === 'hover') {
          const spent = how === 'blocked' && (!!st.climbSpent || climb > 0 || (st.climbHold || 0) > 0);
          if (how === 'climb' || how === 'rise') { ns.climbBase = st.climbBase ?? st.y; ns.climbHold = (kind.mode === 'hover' ? H : C).CLIMB_HOLD_TICKS; }
          else { ns.climbHold = spent ? 0 : Math.max(0, (st.climbHold || 0) - 1); ns.climbBase = st.climbBase; }
          // Spent stays spent while the stick still pushes and the car has not got anywhere: dropped back from a wall
          // too high, it must not bob up it again and again; backing off, turning away or letting go clears it.
          ns.climbSpent = spent || (!!st.climbSpent && Math.hypot(ns.x - st.x, ns.z - st.z) < 0.05);
        }
        states.set(e.id, ns);
        ns.light = st.light; ns.parked = st.parked; ns.scale = st.scale; ns.how = how;
        // The last tick it climbed or rose: the HUD (written every 4 ticks) shows "LIFTING OVER" for the
        // `HUD_LIFT_TICKS` after one, so a rise that alternates with a creep is not sampled away (the X-wing lifted
        // over a hill with no hint drawn once, simulator 2026-10-07).
        ns.lifting = how === 'climb' || how === 'rise' ? tick : st.lifting;
        // Ticks the current driver has been aboard (the controls hint shows only at first).
        ns.aboard = driver ? (st.aboard || 0) + 1 : 0;
        // A boat rides a gentle swell and a hover craft bobs on its cushion (drawn only: the state keeps the calm line).
        const afloat = kind.mode === 'boat' && ns.afloat;
        const bob = kind.mode === 'hover' && ns.onGround;
        const swell = afloat ? { heave: Math.sin(tick * 0.16) * 0.04, roll: Math.sin(tick * 0.11) * 2, pitch: Math.sin(tick * 0.13) * 1.2 }
          : bob ? { heave: Math.sin(tick * 0.12) * 0.08, roll: Math.sin(tick * 0.07) * 1, pitch: Math.sin(tick * 0.09) * 0.6 } : { heave: 0, roll: 0, pitch: 0 };
        try { e.teleport({ x: ns.x, y: ns.y + swell.heave, z: ns.z }, { rotation: { x: 0, y: ns.yaw }, keepVelocity: false }); } catch { /* unloaded */ }
        try { e.setProperty(config.props.pitch, Math.max(-90, Math.min(90, ns.pitch + swell.pitch))); } catch { /* not declared */ }
        try { e.setProperty(config.props.bank, Math.max(-90, Math.min(90, ns.bank + swell.roll))); } catch { /* not declared */ }
        try { e.setProperty(config.props.wheel, ns.wheel % 100000); } catch { /* not declared */ }
        if (r.event) {
          // Soft sounds, each mode its own (`VEHICLE_SOUNDS`): a five-year-old bumps into things all the time.
          let snd: any = config.sounds?.[kind.mode as 'car' | 'hover' | 'plane' | 'boat']?.[r.event];
          // A landing sounds only from a real drop: the fall speed it had (`st.vy`) against the speed a fall of
          // `minFallBlocks` reaches under this mode's gravity (a one-block kerb a car rolls off is silent).
          if (snd && snd.minFallBlocks !== undefined) {
            const g = kind.mode === 'hover' ? H.GRAVITY : C.GRAVITY;
            if (-(st.vy || 0) < Math.sqrt(2 * g * snd.minFallBlocks)) snd = undefined;
          }
          // A held stick against a wall would repeat the thud every tick: once per contact.
          if (snd && (r.event !== st.lastEvent || tick - (st.lastEventTick || 0) > 20)) {
            try { e.dimension.playSound(snd.sound, { x: ns.x, y: ns.y, z: ns.z }, { volume: snd.volume }); } catch { /* no sound */ }
            ns.lastEventTick = tick;
          } else ns.lastEventTick = st.lastEventTick;
          ns.lastEvent = r.event;
        } else { ns.lastEvent = undefined; ns.lastEventTick = st.lastEventTick; }
        // Where the rider's eye and feet are, relative to the vehicle's origin in its own frame
        // (right, up, forward): measures the seated eye height the seat plan assumes (cockpit-seat.ts).
        let riderAt: Record<string, number> | null = null;
        if (telemetry && tick % 20 === 0 && driver) {
          try {
            const at = e.location, head = driver.getHeadLocation(), feet = driver.location;
            const yr = (e.getRotation().y) * Math.PI / 180, cx = Math.cos(yr), sx = Math.sin(yr);
            const local = (p: any): [number, number] => { const dx = p.x - at.x, dz = p.z - at.z; return [Math.round((dx * cx + dz * sx) * 100) / 100, Math.round((-dx * sx + dz * cx) * 100) / 100]; };
            const [hx, hz] = local(head), [fx2, fz2] = local(feet);
            riderAt = { eyeX: hx, eyeY: Math.round((head.y - at.y) * 100) / 100, eyeZ: hz, feetX: fx2, feetY: Math.round((feet.y - at.y) * 100) / 100, feetZ: fz2 };
          } catch { riderAt = null; }
        }
        if (telemetry && tick % 20 === 0) console.warn(`CMVT ${JSON.stringify({ type, id: e.id, t: tick, riderAt, x: Math.round(ns.x * 100) / 100, y: Math.round(ns.y * 100) / 100, z: Math.round(ns.z * 100) / 100, yaw: Math.round(ns.yaw), speed: Math.round(ns.speed * 100) / 100, vy: ns.vy === undefined ? null : Math.round(ns.vy * 100) / 100, pitch: Math.round(ns.pitch), input, event: r.event ?? null, how, hit: r.hit ?? null, rider: !!driver, light: ns.light ?? null, night: isNight, sweepChecks, msPerTick: busyTicks ? Math.round(busyMs / busyTicks * 100) / 100 : 0 })}`);
        if (driver && tick % 4 === 0) {
          let hud: string;
          if (kind.mode === 'plane') {
            const alt = ground === null ? '--' : String(Math.max(0, Math.round(ns.y - ground)));
            // The controls hint only at first (the bar covers the middle of a phone's screen); then what it is doing.
            const going = ns.vy > 0.5 ? ' §a[UP]§r' : ns.vy < -0.5 && input.rider ? ' §a[DOWN]§r' : '';
            const hint = ns.aboard < HUD_HINT_TICKS ? '§7[STICK: FLY + TURN · JUMP: UP · BACK + JUMP: DOWN · DRAG: LOOK]§r'
              : r.event === 'blocked' ? '§c[BLOCKED: TURN OR BACK UP]§r' : tick - (ns.lifting ?? -HUD_LIFT_TICKS) < HUD_LIFT_TICKS ? '§e[LIFTING OVER]§r' : '';
            hud = `§lFLY§r §e${(Math.abs(ns.speed) * MPH).toFixed(0)} mph${ns.speed < -0.1 ? ' §c[BACK]' : ''}§r · §bALT ${alt}§r${going}${hint ? ` · ${hint}` : ''}`;
          } else if (kind.mode === 'car' || kind.mode === 'hover') {
            // The controls hint only for the first `HUD_HINT_TICKS` aboard: the bar sits across the middle
            // of a phone's screen, over the car the chase camera frames (Gabby's doll cars, Saga 2026-09-29).
            const note = shiftNote.get(e.id);
            const hint = note && tick < note.until ? note.text : r.event === 'blocked' ? `§c[BLOCKED: TURN OR BACK UP${SH ? ' · SLOT 8: SHIFT AHEAD' : ''}]§r` : tick - (ns.lifting ?? -HUD_LIFT_TICKS) < HUD_LIFT_TICKS ? '§e[CLIMBING]§r' : ns.boost > 0 ? '§a[BOOST]§r' : ns.cooldown > 0 ? `§8[BOOST ${ns.cooldown.toFixed(1)}s]§r` : ns.aboard < HUD_HINT_TICKS ? `§7[STICK: DRIVE + STEER · JUMP: BOOST · DRAG: LOOK${SH ? ' · SLOT 8: SHIFT AHEAD' : ''}]§r` : '';
            hud = `§l${kind.mode === 'hover' ? 'HOVER' : 'CAR'}§r §e${(Math.abs(ns.speed) * MPH).toFixed(0)} mph${ns.speed < -0.1 ? ' §c[REV]' : ''}§r${hint ? ` · ${hint}` : ''}`;
          } else {
            const hint = !ns.afloat ? '§c[AGROUND: STICK BACK]§r' : r.event === 'beached' || ns.speed === 0 && input.y > 0.15 ? '§c[SHORE AHEAD]§r' : ns.boost > 0 ? '§a[BOOST]§r' : ns.cooldown > 0 ? `§8[BOOST ${ns.cooldown.toFixed(1)}s]§r` : ns.aboard < HUD_HINT_TICKS ? '§7[STICK: THROTTLE + RUDDER · JUMP: BOOST · DRAG: LOOK]§r' : '';
            hud = `§lBOAT§r §e${(Math.abs(ns.speed) * MPH).toFixed(0)} mph${ns.speed < -0.1 ? ' §c[ASTERN]' : ''}§r${hint ? ` · ${hint}` : ''}`;
          }
          if (ns.light) hud += ' · §e[LIGHTS]§r';
          try { const extra = e.getDynamicProperty(DYN.hud); if (typeof extra === 'string' && extra) hud += ` · ${extra}`; } catch { /* none */ }
          for (const rr of riders) { try { rr.onScreenDisplay?.setActionBar?.(hud); } catch { /* not a player */ } }
        }
      }
    }
    // Riders who got off since the last tick: set down beside their vehicle.
    for (const [pid, rec] of aboard) {
      if (seen.has(pid)) continue;
      aboard.delete(pid);
      setDown(rec);
    }
    if (BD && tick % BD.params.SWEEP_TICKS === 0) sweepBoards();
    busyMs += Date.now() - started; busyTicks++;
    if (busyTicks >= 20) { busyMs = busyMs / busyTicks; busyTicks = 1; }
  }, 1);
}

/** `scripts/vehicles.js`: the runtime with the pure models' and helpers' own text. */
export function scriptedVehicleScript(config: ScriptedVehicleConfig): string {
  // The collider body probe the seats and rides use, over this pack's collider states: the set-down's floors, room and walk exits.
  const probe = `(${colliderBodyProbe.toString()})((${colliderFormKit.toString()})(), ${JSON.stringify(config.colliders?.loState ?? COLLIDER_STATES.lo)}, ${JSON.stringify(config.colliders?.hiState ?? COLLIDER_STATES.hi)})`;
  return `import { world, system } from "@minecraft/server";\n(${scriptedVehicleRuntime.toString()})(${JSON.stringify(config)}, ${flightStep.toString()}, ${boatStep.toString()}, ${carStep.toString()}, ${sweepFootprint.toString()}, ${isNightTime.toString()}, ${headlightCell.toString()}, ${resolveMove.toString()}, ${vehicleEgress.toString()}, ${probe}, ${boardPointPlaces.toString()}, ${pickVehiclePart.toString()}, ${vehicleSlideWorldPath.toString()}, ${pickVehicleTap.toString()});\n`;
}
