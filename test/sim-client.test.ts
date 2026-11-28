/**
 * The client's eye (web/src/sim/client, package B): the camera state machine
 * against the device facts it encodes, the drawn-pose history, the render
 * rules in the rasteriser, and - where this machine has the round-30m packs -
 * the coaster camera ridden on both client profiles.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Simulation } from '../web/src/sim/core/simulation.js';
import { SimEntity } from '../web/src/sim/entity/entity.js';
import { readAddon } from '../web/src/sim/pack/pack.js';
import { createZip } from '../web/src/engine/zip-utils.js';
import { runScenario } from '../web/src/sim/scenario/runner.js';
import { quirk, quirkValue } from '../web/src/sim/quirks/registry.js';
import { COASTER_RIDER_VIEW, coasterRuntimeConfig, coasterScript, type CoasterRoute, type CoasterRiderViewConfig } from '../web/src/engine/bedrock-coaster.js';
import { COCKPIT_CLIENT_LAGS, FREE_LOOK, cockpitEyeLead, cockpitLagFor } from '../web/src/engine/vehicle-free-look.js';
import { PoseHistory } from '../web/src/sim/client/draw-lag.js';
import { boneTransforms, mul, pivotRotation } from '../web/src/engine/bedrock-geometry-faces.js';
import { attachClient, cameraFrame, type ClientProfile, ClientView, clientProfile, drawnCameraLead, easeSteadyLagTicks, keyframeView, sampleAnimation, TICK_SECONDS } from '../web/src/sim/client/camera.js';
import { CAMERA_MAX_EYE_JUMP_BLOCKS, CAMERA_MAX_TURN_DEG, SEAT_EYE_SLACK, cameraFrameDelta, clientInvariants, eyeJumpExcess, scriptMeansContinuity } from '../web/src/sim/client/invariants.js';
import { CameraTrace } from '../web/src/sim/client/steps.js';
import { rasterizeDetailed, type RasterQuad } from '../web/src/sim/render/rasterizer.js';
import { buildAddonAppearance, lodDistanceOf } from '../web/src/sim/adapters/craftmatic/appearance.js';
import { actorLodState } from '../web/src/sim/adapters/craftmatic/snapshot.js';
import { craftmaticHandlers } from '../web/src/sim/adapters/craftmatic/child-play.js';
import { readCraftmaticPack } from '../web/src/sim/adapters/craftmatic/pack-facts.js';
import { packAppearance } from '../web/src/sim/adapters/craftmatic/drawn.js';
import { clientSteps, coasterCameraScenarios, craftmaticSeatCamera, walkAwayScenarios } from '../web/src/sim/adapters/craftmatic/client-steps.js';
import { coasterReplayWorld } from '../scripts/_coaster_replay.js';
import { COASTER_TEST_ORIGIN } from '../web/src/sim/adapters/craftmatic/coaster.js';

const enc = new TextEncoder();
const entityJson = (identifier: string, components: Record<string, unknown>): string =>
  JSON.stringify({ format_version: '1.26.30', 'minecraft:entity': { description: { identifier }, components } });

/** A tiny add-on with no scripts and one rideable box (the camera is driven from the test through the facade). */
async function miniAddon(entities: Record<string, string>): Promise<Uint8Array> {
  const manifest = { format_version: 2, header: { name: 'mini', uuid: '00000000-0000-0000-0000-00000000c001', version: [1, 0, 0] }, modules: [{ type: 'data', uuid: '00000000-0000-0000-0000-00000000c002', version: [1, 0, 0] }] };
  const files = [{ name: 'mini_BP/manifest.json', data: enc.encode(JSON.stringify(manifest)) }];
  for (const [p, t] of Object.entries(entities)) files.push({ name: `mini_BP/entities/${p}`, data: enc.encode(t) });
  return createZip(files);
}

const SEAT_BOX = { 'minecraft:collision_box': { width: 1, height: 1 }, 'minecraft:physics': { has_gravity: false, has_collision: false }, 'minecraft:rideable': { seat_count: 1, seats: [{ position: [0, 0.5, 0], lock_rider_rotation: 181 }] } };

/** A world with a player, the client attached, and the script-side camera facade of that player. */
async function world(profile: 'pixel' | 'saga' = 'pixel') {
  const sim = new Simulation();
  sim.loadAddon(await readAddon(await miniAddon({ 'seat.json': entityJson('x:seat', SEAT_BOX) }), 'client'));
  const player = sim.addPlayer('Viewer', { x: 0, y: 0, z: 0 });
  const client = attachClient(sim, player, profile);
  const camera = (sim.host.entity(player) as { camera: { setCamera: (p: string, o?: unknown) => void; playAnimation: (s: unknown, o?: unknown) => void; clear: () => void } }).camera;
  return { sim, player, client, camera };
}

describe('the client model: numbers and derivations', () => {
  it('a 0.1 s ease re-issued every tick settles two ticks behind its target; no ease, none', () => {
    expect(easeSteadyLagTicks(0.1)).toBe(2);
    expect(easeSteadyLagTicks(0)).toBe(0);
    expect(quirkValue('camera-ease-lag', 'ticks')).toBe(2);
  });

  it('the Pixel on 1.26.51: the eased per-tick coaster camera at lag 1.5 and the animation at 3.5 both rode the drawn seat under ONE entity lag', () => {
    const old = clientProfile('pixel-26.51');
    expect(old.entityLagTicks).toBe(3.5);
    expect(old.easeFactor).toBe(1);
    expect(old.basis).toBe('measured');
    expect(drawnCameraLead(23, COASTER_RIDER_VIEW.tickLag, COASTER_RIDER_VIEW.ease, old)).toBeCloseTo(0, 9);
    expect(drawnCameraLead(23, 3.5, 0, old)).toBeCloseTo(0, 9);
  });

  it('the Pixel on 1.26.52 rode as at 3.5 (round 2026-10-20c), though a camprobe run there read 5.3 (round 2026-10-20a, TODO(pixel-ride-lag)); the shipped Pixel animation lag is the 1.26.62 one, ~2 ticks ahead of a 26.52 Pixel (TODO(coaster-lag-version))', () => {
    const pixel = clientProfile('pixel');
    expect(pixel.entityLagTicks).toBe(3.5);
    expect(quirkValue('client-entity-lag', 'pixelProbe2652Ticks')).toBe(5.3);
    const pixelAnimLag = COASTER_RIDER_VIEW.clientTimings!.find(t => t.graphicsMode === pixel.device.graphicsMode && t.maxRenderDistance === pixel.device.maxRenderDistance)!.animLag;
    expect(drawnCameraLead(23, pixelAnimLag, 0, clientProfile('pixel-26.62'))).toBeCloseTo(0, 9);
    expect(drawnCameraLead(23, pixelAnimLag, 0, pixel)).toBeCloseTo(23 * TICK_SECONDS * (3.5 - pixelAnimLag), 9);
  });

  it('the Saga, MEASURED by marker (round 30zv): entity lag 5.7, half the ease, properties 4.1 early; the shipped default animation lag rides its drawn seat; of the older cockpit brackets it fits the 30k pair, the 30l pair read ~0.75 tick more lag', () => {
    const saga = clientProfile('saga');
    expect(saga.basis).toBe('measured');
    expect(saga.entityLagTicks).toBe(5.7); expect(saga.easeFactor).toBe(0.5); expect(saga.propertyLeadTicks).toBe(4.1);
    // The coaster planned at this client's 5.7 (its defaults until Minecraft 1.26.62.1 moved the Saga, round 19d): the
    // animation over its drawn seat. The defaults now follow the 1.26.62 Saga (`saga-26.62`, the test below the loop course).
    expect(drawnCameraLead(23, quirkValue('client-entity-lag', 'sagaTicks'), 0, saga)).toBeCloseTo(0, 9);
    expect(drawnCameraLead(23, COASTER_RIDER_VIEW.animLag, 0, clientProfile('saga-26.62'))).toBeCloseTo(0, 9);
    // The packs' order: vehicle-camera.js reads the vehicle before vehicles.js moves it (+1 tick on the server's clock).
    const cameraFirst = 1;
    const brackets = [
      { speed: 19.2, lag: 1.5, lo: 1.5 - 0.3, hi: 2.5 + 0.3 }, // McLaren 30k, `r19-cmp.jpg`: over the hood
      { speed: 17.9, lag: 1.5, lo: 1.5 - 0.3, hi: 2.0 + 0.3 }, // X-wing 30k, `r20-strip.jpg`: up the nose
      { speed: 19.2, lag: 4, lo: -1.0 - 0.3, hi: -1.0 + 0.3 }, // McLaren 30l, `r17-mcl-ck-sheet.jpg` f007-f011
      { speed: 17.9, lag: 4, lo: -1.5 - 0.3, hi: -1.0 + 0.3 }, // X-wing 30l, `r18-xw-ck-sheet.jpg`
    ];
    const lead = (b: typeof brackets[number]) => drawnCameraLead(b.speed, b.lag + cameraFirst, FREE_LOOK.COCKPIT_EASE_SECONDS, saga);
    // 30k (camera lag 1.5): the measured client puts the camera where the pictures did.
    for (const b of brackets.slice(0, 2)) { expect(lead(b)).toBeGreaterThanOrEqual(b.lo); expect(lead(b)).toBeLessThanOrEqual(b.hi); }
    // 30l (lag 4): the pictures trailed ~1 block; the measured client puts it ~0.3 behind. The gap (~0.75 tick) is open:
    // a cockpit run with the marker would say whether the cockpit camera's path differs (TODO(client-lag-saga)).
    for (const b of brackets.slice(2)) expect(lead(b)).toBeGreaterThan(b.hi);
    // The cockpit lag the vehicles ship (quirk `cockpit-draw-lag` 3) against this client: 5.7 - 1 - 1 = 3.7.
    expect(saga.entityLagTicks - cameraFirst - easeSteadyLagTicks(FREE_LOOK.COCKPIT_EASE_SECONDS, saga.easeFactor)).toBeCloseTo(3.7, 6);
  });

  it('the Pixel\'s cockpit lag (COCKPIT_CLIENT_LAGS) rides its drawn seat at 19.2 blocks/s, where the old 3 sat 2.4 blocks behind it (A-14)', () => {
    const pixel = clientProfile('pixel'), cameraFirst = 1;
    const lag = cockpitLagFor(pixel.device.graphicsMode, pixel.device.maxRenderDistance, COCKPIT_CLIENT_LAGS, FREE_LOOK.COCKPIT_TICK_LAG);
    expect(Math.abs(drawnCameraLead(19.2, lag + cameraFirst, FREE_LOOK.COCKPIT_EASE_SECONDS, pixel))).toBeLessThan(SEAT_EYE_SLACK / 2);
    // The lag every other client took until round 19c (the Saga's 26.52 reading) sat 2.4 blocks behind the Pixel's seat.
    expect(drawnCameraLead(19.2, quirkValue('cockpit-draw-lag', 'saga2652Ticks') + cameraFirst, FREE_LOOK.COCKPIT_EASE_SECONDS, pixel)).toBeLessThan(-2);
    // It is the Pixel's marker-measured per-tick coaster camera (the same 0.1 s ease at 1.5), less the camera-first tick.
    expect(lag + cameraFirst).toBeCloseTo(COASTER_RIDER_VIEW.tickLag, 9);
  });

  it('the invariants\' per-frame turn cap is the coaster camera\'s own', () => {
    expect(CAMERA_MAX_TURN_DEG).toBe(COASTER_RIDER_VIEW.maxTurn);
  });

  it('the quirk rows the client reads are modelled or partial with their gap stated', () => {
    expect(quirk('client-entity-lag').simulated).toBe('modelled');
    expect(quirk('camera-roll-animation-only').simulated).toBe('partial');
    expect(quirk('box-uv-sub-unit-faces').simulated).toBe('modelled');
    expect(quirk('coplanar-hatching').simulated).toBe('partial');
    expect(quirk('coplanar-hatching').gap).toContain('winner');
    expect(quirk('camera-animation-cut').simulated).toBe('modelled');
  });
});

describe('the camera frame and the animation sampling', () => {
  it('yaw 0 pitch 0 looks +Z with +Y up; a continuous pitch of 180 looks back upside down; a roll of 180 turns the up over', () => {
    const level = cameraFrame(0, 0, 0);
    expect(level.dir.z).toBeCloseTo(1); expect(level.up.y).toBeCloseTo(1);
    const over = cameraFrame(0, 180, 0);
    expect(over.dir.z).toBeCloseTo(-1); expect(over.up.y).toBeCloseTo(-1);
    const rolled = cameraFrame(0, 0, 180);
    expect(rolled.dir.z).toBeCloseTo(1); expect(rolled.up.y).toBeCloseTo(-1);
    // Pitch 90 looks straight down.
    expect(cameraFrame(0, 90, 0).dir.y).toBeCloseTo(-1);
  });

  it('interpolates Euler keyframes LINEARLY (the yaw never the short way round, the pitch continuous past 90) and the eye by arc', () => {
    const anim = { points: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 3 }], arcs: [0, 1, 4], progress: [{ alpha: 0, t: 0 }, { alpha: 1, t: 0.2 }], rotation: [{ x: 0, y: 170, z: 0, t: 0 }, { x: 360, y: -170, z: 0, t: 0.2 }] };
    const mid = sampleAnimation(anim, 0.1);
    // Half way: 2 blocks along the 4-block path (past the corner), the keyframe yaw through 0 (a 340-degree swing: the
    // chart flip the Pixel drew as a spin), drawn mirrored at 180 - 0, the pitch -180.
    expect(mid.eye).toEqual({ x: 1, y: 0, z: 1 });
    expect(mid.yaw).toBeCloseTo(180);
    expect(mid.pitch).toBeCloseTo(-180);
    expect(sampleAnimation(anim, 0).yaw).toBe(10);
    expect(sampleAnimation(anim, 1).eye).toEqual({ x: 1, y: 0, z: 3 }); // clamped past the end
  });

  it('draws a keyframe yaw MIRRORED, 180 - y (COAST-06, Pixel round 30zy camprobe `yaw`: a keyframe at 0 faced north where setCamera at 0 faced south, at 45 north-west against south-west)', () => {
    const still = (y: number) => ({ points: [{ x: 0, y: 0, z: 0 }, { x: 0.01, y: 0, z: 0 }], arcs: [0, 0.01], progress: [{ alpha: 0, t: 0 }, { alpha: 1, t: 2 }], rotation: [{ x: 0, y, z: 0, t: 0 }, { x: 0, y, z: 0, t: 2 }] });
    const facing = (yaw: number) => ({ x: -Math.sin(yaw * Math.PI / 180), z: Math.cos(yaw * Math.PI / 180) });
    // setCamera's yaw 0 faces +z (south); the keyframe at 0 faces -z (north).
    expect(facing(sampleAnimation(still(0), 1).yaw).z).toBeCloseTo(-1, 6);
    // 45: setCamera faces south-west (-x, +z); the keyframe north-west (-x, -z), 135 - not 225 (a plain half turn).
    const nw = facing(sampleAnimation(still(45), 1).yaw);
    expect(nw.x).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(nw.z).toBeCloseTo(-Math.SQRT1_2, 6);
    // +-90 is its own mirror: why every probe along 10303's x-aligned loops missed it.
    expect(Math.cos((sampleAnimation(still(-90), 1).yaw + 90) * Math.PI / 180)).toBeCloseTo(1, 6);
    expect(keyframeView({ x: 30, y: 45, z: 12 })).toEqual({ yaw: 135, pitch: -30, roll: 12 });
  });
});

describe('the drawn poses', () => {
  it('reads an entity a fractional lag back, interpolated, the yaw the short way round', async () => {
    const sim = new Simulation();
    sim.loadAddon(await readAddon(await miniAddon({ 'seat.json': entityJson('x:seat', SEAT_BOX) }), 'poses'));
    sim.addPlayer('P', { x: 0, y: 0, z: 0 });
    const e = sim.engine.spawnEntity('x:seat', 'overworld', { x: 0, y: 5, z: 0 });
    const h = new PoseHistory();
    for (let t = 1; t <= 10; t++) { await sim.run(1); e.location = { x: t, y: 5, z: 0 }; e.rotation.y = t < 6 ? 170 : -170; h.record(sim.engine); }
    const now = sim.engine.tick;
    expect(h.at(e, now - 3.5)?.x).toBeCloseTo(10 - 3.5);
    expect(h.at(e, now - 100)?.x).toBe(1); // before the history: the oldest
    expect(h.at(e, now + 5)?.x).toBe(10); // after it: the newest
    // Between yaw 170 (tick 5) and -170 (tick 6): through 180, not through 0.
    const y = h.at(e, 5.5 + (now - 10))!.yaw;
    expect(Math.abs(Math.abs(y) - 180)).toBeLessThan(1e-9);
    expect(h.velocityAt(e, now - 3)!.x).toBeCloseTo(1);
  });

  it('draws a rider on its drawn mount\'s seat, the mount `entityLagTicks` behind the server', async () => {
    const { sim, player, client } = await world('pixel');
    const mount = sim.engine.spawnEntity('x:seat', 'overworld', { x: 0, y: 5, z: 0 });
    await sim.run(2);
    expect(mount.addRider(player, sim.engine.tick).ok).toBe(true);
    for (let t = 1; t <= 12; t++) { mount.location = { x: t, y: 5, z: 0 }; mount.placeRiders(); await sim.run(1); }
    const drawn = client.drawnPose(mount);
    const lag = clientProfile('pixel').entityLagTicks;
    expect(drawn.x).toBeCloseTo(12 - lag);
    const feet = client.drawnPose(player);
    // The seat (0, 0.5, 0) on the drawn mount, the player's feet eyeAboveSeat - eye height below the seat point.
    expect(feet.x).toBeCloseTo(12 - lag);
    expect(feet.y).toBeCloseTo(5 + 0.5 + quirkValue('rider-eye-above-seat', 'eyeAboveSeatBlocks') - 1.62);
    expect(client.drawnVelocity(player).x).toBeCloseTo(1, 6);
  });

  it('reads an entity\'s actor properties at now - entityLag + propertyLead, held between ticks (quirk property-ahead-of-position)', async () => {
    // The property counts the ticks; the same world read with the lead at 0 and at 2.
    const drawnAt = async (lead: number) => {
      const sim = new Simulation();
      sim.loadAddon(await readAddon(await miniAddon({ 'seat.json': entityJson('x:seat', SEAT_BOX) }), 'props'));
      const player = sim.addPlayer('P', { x: 0, y: 0, z: 0 });
      const e = sim.engine.spawnEntity('x:seat', 'overworld', { x: 0, y: 5, z: 0 });
      const client = attachClient(sim, player, { ...clientProfile('pixel'), propertyLeadTicks: lead });
      for (let t = 1; t <= 12; t++) { e.properties.set('x:p', t); await sim.run(1); }
      return { value: client.drawnProperties(e)['x:p'], lag: client.profile.entityLagTicks };
    };
    const inStep = await drawnAt(0), ahead = await drawnAt(2);
    // The value of the last whole tick at or before now - lag (+ lead): applied, not interpolated (12 at now).
    expect(inStep.value).toBe(12 - Math.ceil(inStep.lag));
    expect(ahead.value).toBe(12 - Math.ceil(ahead.lag - 2));
    expect(quirk('property-ahead-of-position').values).toEqual({ pixelLeadTicks: 3.3, sagaLeadTicks: 4.1 });
  });

  it('poses a bone as the add-on preview does: T(position) T(pivot) R(bind + animated) S T(-pivot)', () => {
    const bones = [{ name: 'root', pivot: [0, 0, 0] as [number, number, number] }, { name: 'arm', parent: 'root', pivot: [0, 8, 0] as [number, number, number], rotation: [0, 0, 10] as [number, number, number] }];
    const pose = { rotation: [30, 0, 5] as const, position: [2, -1, 4] as const, scale: [1, 2, 1] as const };
    const posed = boneTransforms(bones, undefined, new Map([['arm', pose]])).get('arm')!;
    const expected = mul(translate3(2, -1, 4), mul(pivotRotation([30, 0, 15], [0, 8, 0]), mul(translate3(0, 8, 0), mul([1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0], translate3(0, -8, 0)))));
    posed.forEach((v, i) => expect(v).toBeCloseTo(expected[i]!, 9));
    // No pose: the bind pose alone, as before.
    const bind = boneTransforms(bones).get('arm')!;
    pivotRotation([0, 0, 10], [0, 8, 0]).forEach((v, i) => expect(bind[i]).toBeCloseTo(v, 9));
  });
});

const translate3 = (x: number, y: number, z: number): number[] => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

describe('the camera state machine', () => {
  it('an eased per-tick camera chasing a target moving a block a tick settles exactly two blocks behind it', async () => {
    const { sim, player, client, camera } = await world();
    let x = 0;
    for (let t = 0; t < 30; t++) {
      camera.setCamera('minecraft:free', { location: { x, y: 3, z: 0 }, rotation: { x: 0, y: 90 }, easeOptions: { easeTime: 0.1, easeType: 'Linear' } });
      await sim.run(1);
      x += 1;
    }
    const d = client.drawn(player);
    expect(d.mode).toBe('free');
    // The last target was x = 29; the drawn eye trails it by the ease's steady lag of 2.
    expect(29 - d.eye.x).toBeCloseTo(2, 3);
    expect(d.yaw).toBeCloseTo(90);
  });

  it('a setCamera without an ease is drawn at its target on the same frame', async () => {
    const { sim, player, client, camera } = await world();
    camera.setCamera('minecraft:free', { location: { x: 7, y: 3, z: 0 }, rotation: { x: 10, y: 45 } });
    await sim.run(1);
    const d = client.drawn(player);
    expect(d.eye).toEqual({ x: 7, y: 3, z: 0 }); expect(d.pitch).toBe(10); expect(d.yaw).toBe(45);
  });

  it('an animation sent from the player\'s own view is never drawn; armed by a set camera it plays from the frame it is issued, is cut by a setCamera, and shows the own view when it runs out first', async () => {
    const { sim, player, client, camera } = await world();
    const anim = (total: number) => camera.playAnimation({ controlPoints: [{ x: 0, y: 10, z: 0 }, { x: 0, y: 10, z: 10 }] }, { totalTimeSeconds: total, animation: { progressKeyFrames: [{ alpha: 0, timeSeconds: 0 }, { alpha: 1, timeSeconds: total }], rotationKeyFrames: [{ rotation: { x: 0, y: 0, z: 0 }, timeSeconds: 0 }, { rotation: { x: 360, y: 0, z: 0 }, timeSeconds: total }] } });
    // From the own view: dropped (quirk `camera-animation-needs-camera`, Pixel round 30zr, 4/4).
    anim(0.5);
    await sim.run(3);
    expect(client.drawn(player).mode).toBe('own');
    // Armed: one un-eased setCamera, then the animation on the next tick.
    camera.setCamera('minecraft:free', { location: { x: 0, y: 10, z: 0 }, rotation: { x: 0, y: 0 } });
    await sim.run(1);
    expect(client.drawn(player).mode).toBe('free');
    anim(0.5);
    await sim.run(1);
    expect(client.drawn(player).mode).toBe('animation');
    expect(client.drawn(player).eye.z).toBeCloseTo(0);
    await sim.run(5);
    const half = client.drawn(player);
    expect(half.eye.z).toBeCloseTo(5); expect(half.pitch).toBeCloseTo(-180); // half way: upside down, looking back
    // A setCamera takes over on its frame (the cut).
    camera.setCamera('minecraft:free', { location: { x: 1, y: 1, z: 1 }, rotation: { x: 0, y: 0 }, easeOptions: { easeTime: 0.1, easeType: 'Linear' } });
    await sim.run(1);
    expect(client.drawn(player).mode).toBe('free');
    // Left alone past its end, an animation reverts to the own view (the flash).
    anim(0.2);
    await sim.run(4);
    expect(client.drawn(player).mode).toBe('animation');
    await sim.run(2);
    expect(client.drawn(player).mode).toBe('own');
    expect(client.animationEndedTick(player)).toBe(sim.engine.tick);
    camera.clear();
    await sim.run(1);
    expect(client.drawn(player).mode).toBe('own');
    expect(client.requests(player).at(-1)?.kind).toBe('clear');
  });

  it('a continuity judgement: the script\'s own target decides whether a jump is a cut by design', () => {
    const base = { eye: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, ...cameraFrame(0, 0, 0), tick: 1, mode: 'free' as const };
    const near = { ...base, eye: { x: 0.5, y: 0, z: 0 } };
    const far = { ...base, eye: { x: 5, y: 0, z: 0 } };
    expect(scriptMeansContinuity(base, near)).toBe(true);
    expect(scriptMeansContinuity(base, far)).toBe(false);
    expect(scriptMeansContinuity(base, { ...base, ...cameraFrame(90, 0, 0) })).toBe(false);
    expect(cameraFrameDelta({ camera: base, seat: { x: 0, y: 0, z: 0 } }, { camera: far, seat: { x: 5, y: 0, z: 0 } }).jumpBlocks).toBeCloseTo(0);
  });

  it('an ease closing on a target that stopped is no jump; an eye that leaves its target is (favgate-e7da6e47 camera-continuous, 6 vehicles)', () => {
    // 10365's 30-block chase boom after the course's 90-degree drag (6 degrees a tick, cameraRecentre): the target stood
    // still from tick 1085, the drawn eye was still 6.2 blocks short of it and closed 3.07 then 1.55 then 0.77 - the
    // ease's own deceleration, which the judgement read as a 3.11-block jump "where the target moved 0".
    const base = { eye: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, ...cameraFrame(0, 0, 0), tick: 1, mode: 'free' as const };
    const at = (x: number, y: number, z: number) => ({ ...base, eye: { x, y, z } });
    const target = at(60.5, -33.6, -190.5), seat = { x: 51.78, y: -44.8, z: -160.32 };
    expect(eyeJumpExcess({ camera: at(54.36, -33.58, -189.54), target, seat }, { camera: at(57.43, -33.59, -190.02), target, seat })).toBeLessThanOrEqual(0);
    // The same 3-block move AWAY from a target the eye already sat on (an ease restarted from a stale pose) is one.
    expect(eyeJumpExcess({ camera: at(60.5, -33.6, -190.5), target, seat }, { camera: at(57.43, -33.59, -190.02), target, seat })).toBeGreaterThan(CAMERA_MAX_EYE_JUMP_BLOCKS);
    // And a cut past the target (overshooting it by 3) is the excess over the gap it closed.
    expect(eyeJumpExcess({ camera: at(59.5, -33.6, -190.5), target, seat }, { camera: at(63.5, -33.6, -190.5), target, seat })).toBeCloseTo(3, 3);
  });
});

describe('the rasteriser\'s device rules', () => {
  const quad = (y: number, key: string, owner: number, x0 = 0, x1 = 16, z0 = 0, z1 = 16): RasterQuad => ({
    // An upward-facing square at height y (model units), seen from above.
    corners: [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], normal: [0, 1, 0], key, owner,
  });
  // Straight down from two blocks over a one-block square: it covers ~17 x 17 of the 40 x 40 pixels.
  const cam = { eye: [0.5, 2, 0.5] as [number, number, number], at: [0.5, 0, 0.5] as [number, number, number], fovDeg: 60, width: 40, height: 40 };
  const paint = (q: RasterQuad) => ({ rgb: [q.key === 'red' ? 1 : 0, q.key === 'green' ? 1 : 0, 0] as [number, number, number], alpha: 1 });
  const count = (a: Uint8Array): number => a.reduce((n, v) => n + (v ? 1 : 0), 0);

  it('flags two coplanar faces of different colour that both reach a pixel as hatch, by actor', () => {
    const same = rasterizeDetailed([quad(0, 'red', 0), quad(0, 'green', 0)], paint, cam);
    expect(count(same.hatch)).toBeGreaterThan(100);
    expect(same.hatch.every(v => v === 0 || v === 1)).toBe(true);
    const cross = rasterizeDetailed([quad(0, 'red', 0), quad(0, 'green', 1)], paint, cam);
    expect(cross.hatch.some(v => v === 2)).toBe(true);
  });

  it('does not flag the same colour, faces separated by the export\'s 0.15 units, faces that only abut, or a fight hidden behind a nearer face', () => {
    expect(count(rasterizeDetailed([quad(0, 'red', 0), quad(0, 'red', 1)], paint, cam).hatch)).toBe(0);
    expect(count(rasterizeDetailed([quad(0, 'red', 0), quad(0.15, 'green', 0)], paint, cam).hatch)).toBe(0);
    expect(count(rasterizeDetailed([quad(0, 'red', 0, 0, 8), quad(0, 'green', 0, 8, 16)], paint, cam).hatch)).toBe(0);
    expect(count(rasterizeDetailed([quad(0, 'red', 0), quad(0, 'green', 0), quad(8, 'red', 2)], paint, cam).hatch)).toBe(0);
  });

  it('leaves a dropped face out of the picture and counts the pixels it would have covered', () => {
    const res = rasterizeDetailed([quad(0, 'red', 0), quad(4, 'green', 0)], paint, cam, { dropped: i => i === 1 });
    expect(count(res.dropped)).toBeGreaterThan(100);
    // Behind the dropped green face the red one shows: every pixel it would have covered that the red face reaches is
    // red, none green (the nearer green face projects a little larger: its rim shows the sky, as on the device).
    let covered = 0;
    for (let k = 0; k < res.width * res.height; k++) if (res.dropped[k] && Number.isFinite(res.depth[k])) { covered++; expect(res.rgb[k * 3]).toBeGreaterThan(100); expect(res.rgb[k * 3 + 1]).toBe(0); }
    expect(covered).toBeGreaterThan(100);
    expect(count(res.translucent)).toBe(0);
    const glass = rasterizeDetailed([quad(0, 'red', 0), quad(4, 'glass', 0)], q => ({ rgb: [0, 0, 1], alpha: q.key === 'glass' ? 0.4 : 1 }), cam);
    expect(count(glass.translucent)).toBeGreaterThan(100);
  });
});

describe('the LOD switch and the cull from the camera', () => {
  it('reads a controller\'s switch distance either side of it', () => {
    expect(lodDistanceOf({ geometry: 'Array.g[query.distance_from_camera > 54]' })).toBe(54);
    expect(lodDistanceOf({ geometry: 'Array.g[query.distance_from_camera <= 54]' })).toBe(54);
    expect(lodDistanceOf({ geometry: 'Geometry.mesh_0' })).toBeUndefined();
  });

  it('an appearance carries each group\'s switch distance and whether it is the hull', () => {
    const sources = new Map<string, string>([
      ['rp/entity/x.entity.json', JSON.stringify({ 'minecraft:client_entity': { description: { identifier: 'x:lod', geometry: { mesh_0: 'geometry.x.mesh_0', hull: 'geometry.x.hull' }, textures: { t: 'textures/entity/craftmatic_swatch_4' }, render_controllers: ['controller.render.x.full', 'controller.render.x.hull'] } } })],
      ['rp/render_controllers/x.render_controllers.json', JSON.stringify({ render_controllers: {
        'controller.render.x.full': { arrays: { geometries: { 'Array.g': ['Geometry.mesh_0', 'Geometry.empty'] } }, geometry: 'Array.g[query.distance_from_camera > 54]', textures: ['Texture.t'] },
        'controller.render.x.hull': { arrays: { geometries: { 'Array.g': ['Geometry.hull', 'Geometry.empty'] } }, geometry: 'Array.g[query.distance_from_camera <= 54]', textures: ['Texture.t'] },
      } })],
      ['rp/models/entity/x.geo.json', JSON.stringify({ 'minecraft:geometry': [
        { description: { identifier: 'geometry.x.mesh_0' }, bones: [{ name: 'b', pivot: [0, 0, 0], cubes: [{ origin: [0, 0, 0], size: [16, 16, 16] }] }] },
        { description: { identifier: 'geometry.x.hull' }, bones: [{ name: 'b', pivot: [0, 0, 0], cubes: [{ origin: [0, 0, 0], size: [16, 16, 16] }] }] },
      ] })],
    ]);
    const app = buildAddonAppearance(sources);
    const entry = app.byType.get('x:lod')!;
    expect(entry.groups.map(g => [g.lodDistance, !!g.far])).toEqual([[54, false], [54, true]]);
    expect(actorLodState(entry, 70, 30, 30, true).state).toBe('full');
    expect(actorLodState(entry, 70, 60, 60, true).state).toBe('hull');
    expect(actorLodState(entry, 70, 60, 60, false).state).toBe('full');
    expect(actorLodState(entry, 70, 75, 75, true).state).toBe('gone');
    // A tall root: past the ceiling in 3-D, inside it horizontally - the horizontal verdict taken, the disagreement
    // reported. Pixel 25f: 21065's f0_1_n1 chunk, 85.7 blocks from the eye in 3-D and 67.8 horizontally from 40
    // blocks off the east edge, was drawn (the tall tower in `L21065-E-40.jpg`) beside its sibling one row down.
    const tall = actorLodState(entry, 70, 85.7, 67.8, true);
    expect(tall.state).not.toBe('gone'); expect(tall.cullDisagree).toBe(true);
    expect(actorLodState(entry, 70, 77.7, 76.0, true).state).toBe('gone');
  });
});

// ─── The coaster camera on a synthetic loop course (no corpus) ───

/** A 60-block station straight, one slightly helical vertical loop (radius 4), a 30-block exit straight: the coaster tests' `loopCourse`. */
function loopCourse(): CoasterRoute {
  const points: Array<[number, number, number]> = [];
  for (let z = 0; z <= 60 + 1e-9; z += 0.25) points.push([0, 0, z]);
  const r = 4, n = 120;
  for (let k = 1; k <= n; k++) { const a = k / n * 2 * Math.PI; points.push([1.5 * k / n, r - r * Math.cos(a), 60 + r * Math.sin(a)]); }
  for (let z = 60.25; z <= 90 + 1e-9; z += 0.25) points.push([1.5, 0, z]);
  return { label: 'Loop course', points, closed: false, maxSegmentLength: 0.5 };
}

/**
 * Ride the loop course on a client profile with the shipped coaster runtime (`coasterScript`) and an optional
 * camera override; the rider's head follows the car as the device reports it. Returns the drawn camera's trace.
 */
function rideLoop(profile: 'pixel' | 'saga' | ClientProfile, camera: Partial<CoasterRiderViewConfig> = {}, ticks = 700) {
  const config = coasterRuntimeConfig('craftmatic:test_cart', [loopCourse()]);
  config.types['craftmatic:test_cart']!.seat = [0, 0.35, 0];
  config.camera = { ...config.camera!, ...camera };
  const { h, entities, start } = coasterReplayWorld(coasterScript(config));
  const car = entities[0]!;
  const riderSim = h.addPlayer('rider0', { x: COASTER_TEST_ORIGIN.x, y: 0, z: COASTER_TEST_ORIGIN.z });
  const client = attachClient(h.sim, riderSim, profile);
  const rider = h.api(riderSim);
  // The head follows the car (quirk `rider-yaw-lag` is the riders system's; here the look is the car's).
  rider.getRotation = () => ({ x: 0, y: car.sim.rotation.y });
  start();
  h.run(1);
  h.seat(riderSim, car.sim);
  const trace = new CameraTrace(client, riderSim);
  for (let t = 0; t < ticks; t++) { h.run(1); trace.sample(); }
  return { trace, client, car: car.sim, rider: riderSim };
}

describe('the coaster camera drawn on each client (synthetic loop course)', () => {
  it('on the Pixel both cameras ride the drawn seat and the hand-back is continuous: no own view, the eye within half a block along the heading, and only the hand-back\'s own transient', () => {
    // The loop mode (not shipped since `native`) was tuned on the 1.26.51 Pixel: its client and its 3.5.
    const { trace } = rideLoop(clientProfile('pixel-26.51'), { mode: 'loop', animLag: 3.5, clientTimings: [] });
    const s = trace.summary(2);
    expect(s.animations).toBeGreaterThanOrEqual(1);
    expect(s.ownFrames).toBe(0);
    // The eased camera sits on the seat (lag 1.5 + ease 2 = 3.5) and so does the animation (3.5).
    const steady = trace.rows.filter(r => r.mode === 'free' && (r.speed ?? 0) > 2 && r.lead !== undefined && r.tick - trace.lastHandbackTick > 10);
    expect(steady.length).toBeGreaterThan(100);
    for (const r of steady) expect(Math.abs(r.lead!), `tick ${r.tick}`).toBeLessThan(0.5);
    for (const r of trace.rows.filter(r => r.mode === 'animation' && (r.speed ?? 0) > 2)) expect(Math.abs(r.lead!), `anim tick ${r.tick}`).toBeLessThan(0.75);
  }, 60_000);

  it('the hand-back blend (3.5 -> 1.5 over 4 ticks) drops the DRAWN camera behind the seat for a few frames even on the Pixel: the eased camera restarts from the un-eased hand-back pose', () => {
    // The shipped `handbackBlend` (4): the targets run from lag 3.5 to 1.5 while the ease adds its own 2, so the drawn
    // camera falls back ~1.25 ticks (0.3 block at the loop exit's ~5 blocks/s here, ~1.4 at a coaster's 23) and
    // catches up over ~6 ticks. An ease-aware hand-back - the first eased target one tick AHEAD of the steady lag
    // (0.5, then 1.5) - keeps the drawn camera on the seat. NOT a pack change here (the runtime is not package B's);
    // the measurement that says what to change (TODO(handback-ease), bedrock-coaster.ts `HANDBACK_BLEND`).
    const shipped = rideLoop(clientProfile('pixel-26.51'), { mode: 'loop', animLag: 3.5, clientTimings: [] });
    const after = (t: { trace: CameraTrace }) => t.trace.rows.filter(r => r.tick > t.trace.lastHandbackTick && r.tick <= t.trace.lastHandbackTick + 8 && r.lead !== undefined).map(r => r.lead!);
    const worstShipped = Math.max(...after(shipped).map(Math.abs));
    const noBlend = rideLoop(clientProfile('pixel-26.51'), { mode: 'loop', animLag: 3.5, clientTimings: [], handbackBlend: 1 });
    const worstNoBlend = Math.max(...after(noBlend).map(Math.abs));
    expect(after(shipped).length).toBeGreaterThan(0);
    // The blend's transient is worse than a plain hand-back's; both are behind the seat (negative lead).
    expect(Math.min(...after(shipped))).toBeLessThan(0);
    expect(worstShipped).toBeGreaterThan(worstNoBlend * 0.9);
  }, 60_000);

  it('legacy loop mode on the measured Saga: the per-tick camera rides 3.2 ticks AHEAD of the drawn car (5.7 - 1.5 - 1 of ease) and the animation, on the Saga timing, on it: a 3-tick cut at each animation start - why loop mode is retired', () => {
    // On 26.52 timing (the coaster's defaults then): loop mode was judged on that client.
    const { trace, client } = rideLoop('saga', { mode: 'loop', animLag: quirkValue('client-entity-lag', 'sagaTicks') });
    expect(client.profile.entityLagTicks).toBe(5.7);
    const steady = trace.rows.filter(r => r.mode === 'free' && (r.speed ?? 0) > 2 && r.lead !== undefined && r.tick - trace.lastHandbackTick > 10);
    const speedAt = (r: { speed?: number }) => (r.speed ?? 0) * TICK_SECONDS;
    const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };
    const ahead = client.profile.entityLagTicks - COASTER_RIDER_VIEW.tickLag - easeSteadyLagTicks(COASTER_RIDER_VIEW.ease, client.profile.easeFactor);
    expect(ahead).toBeCloseTo(3.2, 6);
    expect(steady.length).toBeGreaterThan(100);
    expect(Math.abs(median(steady.map(r => r.lead! / speedAt(r))) - ahead)).toBeLessThan(0.3);
    // The animation runs on the Saga's own timing (the default): on the drawn seat.
    const anim = trace.rows.filter(r => r.mode === 'animation' && (r.speed ?? 0) > 2);
    expect(anim.length).toBeGreaterThan(10);
    expect(Math.abs(median(anim.map(r => r.lead! / speedAt(r))))).toBeLessThan(0.5);
    // So the switch into the animation is a cut of ~3 ticks of motion in one frame.
    const starts = trace.rows.filter((r, i) => r.mode === 'animation' && i > 0 && trace.rows[i - 1]!.mode === 'free');
    expect(starts.length).toBeGreaterThanOrEqual(1);
    for (const r of starts) expect(r.jumpBlocks / speedAt(r), `tick ${r.tick}`).toBeGreaterThan(2);
    // The Pixel, on its own timing, shows none of it.
    const pixel = rideLoop('pixel', { mode: 'loop' });
    const pixelStarts = pixel.trace.rows.filter((r, i) => r.mode === 'animation' && i > 0 && pixel.trace.rows[i - 1]!.mode === 'free');
    for (const r of pixelStarts) expect(r.jumpBlocks, `pixel tick ${r.tick}`).toBeLessThan(0.5);
  }, 60_000);
  // Both phones as they run now (Minecraft 1.26.62.1): the defaults follow the Saga since round 19d, the Pixel's entry since 19f.
  for (const profile of ['pixel-26.62', 'saga-26.62'] as const) {
    it(`native mode (the default) on the ${profile}: the player's own view, and one animation per inversion that leaves and rejoins it with no cut and rides the drawn seat (COAST-06, the user 2026-10-18)`, () => {
      const { trace, client } = rideLoop(clientProfile(profile));
      // No per-tick script camera: the own view (drawn from the drawn seat by the client) or an animation, and one
      // tick of the arming free camera before each animation (quirk `camera-animation-needs-camera`: an animation
      // sent from the own view is never drawn, Pixel round 30zr).
      const free = trace.rows.filter(r => r.mode !== 'own' && r.mode !== 'animation');
      for (const r of free) {
        const i = trace.rows.indexOf(r);
        expect(r.mode, `${profile} tick ${r.tick}`).toBe('free');
        expect(trace.rows[i + 1]?.mode, `${profile} tick ${r.tick}: the arming camera is followed by its animation`).toBe('animation');
      }
      const s = trace.summary(2);
      expect(s.animations).toBeGreaterThanOrEqual(1);
      expect(trace.rows.filter(r => r.mode === 'own').length).toBeGreaterThan(300);
      // Each switch between the own view and the animation meets: under the per-frame caps the invariants judge by.
      let switches = 0;
      for (let i = 1; i < trace.rows.length; i++) {
        const a = trace.rows[i - 1]!, b = trace.rows[i]!;
        if (a.mode === b.mode) continue;
        switches++;
        expect(b.turnDeg, `${profile} tick ${b.tick} ${a.mode} -> ${b.mode}`).toBeLessThan(CAMERA_MAX_TURN_DEG);
        expect(b.jumpBlocks, `${profile} tick ${b.tick} ${a.mode} -> ${b.mode}`).toBeLessThan(CAMERA_MAX_EYE_JUMP_BLOCKS);
      }
      expect(switches).toBeGreaterThanOrEqual(2);
      // The animation rides the drawn seat on both phones: each client gets its own measured lag (`clientTimings`).
      const anim = trace.rows.filter(r => r.mode === 'animation' && (r.speed ?? 0) > 2 && r.lead !== undefined);
      expect(anim.length).toBeGreaterThan(10);
      const bound = () => 0.75;
      for (const r of anim) expect(Math.abs(r.lead!), `${profile} anim tick ${r.tick}`).toBeLessThan(bound());
      expect(client.profile.name).toBe(profile === 'pixel-26.62' ? 'pixel' : 'saga');
    }, 60_000);
  }

  it('native mode on the Saga at Minecraft 1.26.62.1 (`saga-26.62`, the same Fancy / 22 fingerprint): the animation rides the drawn seat, where the 26.52 lag 5.7 put the eye ~3 ticks BEHIND it, into the next car\'s rider (COAST-06, round 19d K)', () => {
    const { trace, client } = rideLoop(clientProfile('saga-26.62'));
    expect(client.profile.device).toEqual(clientProfile('saga').device);
    const anim = trace.rows.filter(r => r.mode === 'animation' && (r.speed ?? 0) > 2 && r.lead !== undefined);
    expect(anim.length).toBeGreaterThan(10);
    // The lead in TICKS of motion (blocks over blocks per tick): the course is slow, the coaster's drop 3-5x faster.
    const ticksAhead = (r: { lead?: number; speed?: number }) => r.lead! / ((r.speed ?? 0) * TICK_SECONDS);
    const median = (xs: number[]): number => { const s = [...xs].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; };
    for (const r of anim) expect(Math.abs(r.lead!), `saga-26.62 anim tick ${r.tick}`).toBeLessThan(0.5);
    expect(Math.abs(median(anim.map(ticksAhead)))).toBeLessThan(0.3);
    // The 26.52 Saga's plan (5.7) on this client: the eye behind the drawn seat by the lag difference.
    const old = rideLoop(clientProfile('saga-26.62'), { animLag: quirkValue('client-entity-lag', 'sagaTicks'), clientTimings: [] });
    const oldAnim = old.trace.rows.filter(r => r.mode === 'animation' && (r.speed ?? 0) > 2 && r.lead !== undefined);
    expect(oldAnim.length).toBeGreaterThan(10);
    expect(median(oldAnim.map(ticksAhead))).toBeLessThan(-(quirkValue('client-entity-lag', 'sagaTicks') - clientProfile('saga-26.62').entityLagTicks) + 0.5);
  }, 120_000);

  it('native mode on the Pixel at Minecraft 1.26.62.1 (`pixel-26.62`, the same Deferred / 24 fingerprint): the shipped Pixel lag 3 rides the drawn seat: a camprobe marker run read 3.2-3.6 in two sessions (round 20c), the 2.5 plan rode 0.4-0.9 tick ahead (rounds 20b, 20c) and 3.5 put the eye BEHIND, into the tail car\'s grey-haired rider (round 19f K) (COAST-06)', () => {
    const pixel2662 = clientProfile('pixel-26.62');
    expect(pixel2662.device).toEqual(clientProfile('pixel').device);
    expect(pixel2662.basis).toBe('derived');
    // DERIVED from rides on the same phone and version, plans on both sides of the seat: 19g 10303 (car 1's hair 1.76 x
    // its station width in the drop: the simulator's 2.0), 19g 10261 (the eye inside the rider ahead: 2.9), and 19f (a
    // graze into car 3's rider at a 3.5 plan: under ~2.3). 2.5 is the middle of 2.0-2.9. The cockpit (quirk
    // `cockpit-draw-lag` 0.5 = entity lag - played ease - the camera-first tick) then leaves 1 tick of the 2-tick ease.
    expect(pixel2662.entityLagTicks).toBe(quirkValue('client-entity-lag', 'pixel2662Ticks'));
    expect(pixel2662.entityLagTicks).toBe(3);
    expect(pixel2662.easeFactor).toBeCloseTo(0.75, 9);
    expect(pixel2662.entityLagTicks - quirkValue('cockpit-draw-lag', 'ticks') - 1 - easeSteadyLagTicks(0.1, pixel2662.easeFactor)).toBeCloseTo(0, 9);
    // The Pixel's shipped coaster timing is this client's lag (the fingerprint cannot see the version: TODO(coaster-lag-version)).
    const timing = COASTER_RIDER_VIEW.clientTimings!.find(t => t.graphicsMode === pixel2662.device.graphicsMode && t.maxRenderDistance === pixel2662.device.maxRenderDistance)!;
    expect(drawnCameraLead(23, timing.animLag, 0, pixel2662)).toBeCloseTo(0, 9);
    const { trace, client } = rideLoop(pixel2662);
    expect(client.profile.name).toBe('pixel');
    const anim = trace.rows.filter(r => r.mode === 'animation' && (r.speed ?? 0) > 2 && r.lead !== undefined);
    expect(anim.length).toBeGreaterThan(10);
    const ticksAhead = (r: { lead?: number; speed?: number }) => r.lead! / ((r.speed ?? 0) * TICK_SECONDS);
    const median = (xs: number[]): number => { const s = [...xs].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; };
    for (const r of anim) expect(Math.abs(r.lead!), `pixel-26.62 anim tick ${r.tick}`).toBeLessThan(0.5);
    expect(Math.abs(median(anim.map(ticksAhead)))).toBeLessThan(0.3);
    const rideAt = (animLag: number) => rideLoop(pixel2662, { clientTimings: [{ ...timing, animLag }] }).trace.rows
      .filter(r => r.mode === 'animation' && (r.speed ?? 0) > 2 && r.lead !== undefined);
    // The 19f pack's plan (3.5, the 26.51 marker reading) on this client: the eye behind the drawn seat by the difference.
    const plan19f = rideAt(quirkValue('client-entity-lag', 'pixel2651Ticks'));
    expect(plan19f.length).toBeGreaterThan(10);
    expect(median(plan19f.map(ticksAhead))).toBeLessThan(-(quirkValue('client-entity-lag', 'pixel2651Ticks') - pixel2662.entityLagTicks) + 0.5);
    // The 19g packs' plan (1.5, the 19f derivation) on this client: the eye AHEAD of the drawn seat by the difference,
    // which on the phone drew 10303's car 1 rider at 1.76 x its station width and put 10261's eye inside the rider ahead.
    const plan19g = rideAt(1.5);
    expect(plan19g.length).toBeGreaterThan(10);
    expect(median(plan19g.map(ticksAhead))).toBeGreaterThan(pixel2662.entityLagTicks - 1.5 - 0.3);
    expect(Math.min(...plan19g.map(r => r.lead!))).toBeGreaterThan(0);
  }, 120_000);

});

// ─── The round-30m packs, when this machine has them ───

const PACKS = 'C:/git/craftmatic/output/device-round-2026-10-08m/packs-6a8c7121';
const havePacks = existsSync(`${PACKS}/10303-loop-coaster.mcaddon`);

describe.skipIf(!havePacks)('the coaster camera on the round-30m 10303 (corpus)', () => {
  const load = async () => { const b = readFileSync(`${PACKS}/10303-loop-coaster.mcaddon`); return readAddon(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '10303'); };
  // `pixel` rides the 1.26.51 client: the Pixel evidence these tests compare with (round 09-30g ride4) predates its
  // 1.26.52 update (2026-10-01), on which it draws 2 ticks later (quirk `client-entity-lag`).
  const ride = async (profile: 'pixel' | 'saga') => {
    const addon = await load();
    const pack = readCraftmaticPack(addon)!;
    const client = profile === 'pixel' ? clientProfile('pixel-26.51') : profile;
    const [scenario] = coasterCameraScenarios(pack, profile, 1);
    const steps = scenario!.steps.map(s => (s.kind === 'rideCoasterCamera' ? { ...s, frames: false, maxTicks: 1500 } : s));
    return runScenario({ ...scenario!, steps }, [addon], { handlers: { ...craftmaticHandlers(pack, addon), ...clientSteps(pack, packAppearance(addon), {}, profile) }, invariants: clientInvariants({ seatCamera: craftmaticSeatCamera() }), prepare: (sim, player) => { attachClient(sim, player, client); } });
  };

  /** The 30m coaster cars' seat, Bedrock frame (`position` of the rideable): z 0.338 toward the nose. */
  const SEAT_Z = 0.338;

  it('rides on the Pixel client with no own-view flash and no continuity fault; the one seat offset it finds is the pack\'s: the camera eye 2 x the seat\'s z behind the drawn seat on level track', async () => {
    const r = await ride('pixel');
    const cc = r.state['coasterCamera'] as { ridden: number; animations: number; ownFrames: number; worstLead: number } | undefined;
    expect(cc, r.steps.filter(s => !s.ok).map(s => s.error).join('; ')).toBeDefined();
    expect(cc!.ridden).toBeGreaterThan(200);
    expect(cc!.animations).toBeGreaterThanOrEqual(1);
    expect(r.violations.filter(v => v.invariant === 'no-own-view-flash')).toHaveLength(0);
    expect(r.violations.filter(v => v.invariant === 'camera-continuous')).toHaveLength(0);
    // MEASURED 2026-10-08 on the 30m 10303: the coaster runtime reads the car's seat with +Z BACK (its `flat` seat,
    // bedrock-coaster.ts `carPose`) while the rideable component carries the same vector, which Bedrock reads with
    // +Z the NOSE (quirk `seat-z-is-nose`): the rider's drawn seat sits 2 x 0.338 = 0.676 blocks ahead of the camera's
    // eye on level track (0 on the vertical drop, where the heading has no horizontal part). The invariant reports it
    // as a seat offset of up to that size, never a lag (it does not grow with speed): a pack-side finding for the
    // coaster's seat frame (`renderSeatToEntity` is applied to vehicle seats, not the coaster car's), not the client's.
    const seat = r.violations.filter(v => v.invariant === 'camera-on-own-seat');
    for (const v of seat) {
      const lead = Number((v.evidence as { lead: number }).lead);
      expect(lead, v.message).toBeLessThan(0);
      expect(Math.abs(lead), v.message).toBeLessThanOrEqual(2 * SEAT_Z + 0.15);
    }
    const trace = r.state['cameraTrace'] as Array<{ mode: string; lead?: number; speed?: number; pitch: number }>;
    // In the straight vertical drop (pitch ~90, the fastest track) the drawn camera rides the drawn seat exactly.
    const drop = trace.filter(x => x.mode === 'free' && Math.abs(x.pitch) > 85 && (x.speed ?? 0) > 15 && x.lead !== undefined);
    expect(drop.length).toBeGreaterThan(5);
    for (const x of drop) expect(Math.abs(x.lead!)).toBeLessThan(0.15);
  }, 120_000);

  it('predicts the Saga\'s seat lead on the round-30m pack (the per-tick camera 3.2 ticks ahead at speed: 5.7 - 1.5 - 1 of ease) that the Pixel never showed', async () => {
    const r = await ride('saga');
    const cc = r.state['coasterCamera'] as { worstLead: number } | undefined;
    expect(cc).toBeDefined();
    const trace = r.state['cameraTrace'] as Array<{ mode: string; lead?: number; speed?: number; pitch: number }>;
    const drop = trace.filter(x => x.mode === 'free' && Math.abs(x.pitch) > 85 && (x.speed ?? 0) > 15 && x.lead !== undefined);
    expect(drop.length).toBeGreaterThan(5);
    // The measured Saga: 5.7 - tickLag 1.5 - the ease it plays (1 tick) = 3.2 ticks of motion ahead at 20+ blocks/s.
    const ahead = clientProfile('saga').entityLagTicks - COASTER_RIDER_VIEW.tickLag - easeSteadyLagTicks(COASTER_RIDER_VIEW.ease, clientProfile('saga').easeFactor);
    for (const x of drop) expect(Math.abs(x.lead! / (x.speed! * TICK_SECONDS) - ahead)).toBeLessThan(0.5);
    expect(r.violations.some(v => v.invariant === 'camera-on-own-seat' && Number((v.evidence as { lead: number }).lead) > 0.5)).toBe(true);
  }, 120_000);
});

// ─── The round-25f landmark packs at 400 %, when this machine has them (COL-03, TODO(cull-400-sim) closed) ───

const PACKS_25F = 'C:/git/craftmatic/output/device-round-2026-11-25f/packs';
const have25f = existsSync(`${PACKS_25F}/21061-notredame-de-paris.mcaddon`);

/** How the Pixel drew a landmark from one spot in round 25f, by eye (`pixel-25f/notes.md`, `shots/L<set>-<side>-<d>.jpg`). */
type Reading = 'whole' | 'most' | 'half' | 'nothing';
/** The share of the model's visible silhouette each reading means (a "nothing" still draws the base plate's strip). */
const READING_BAND: Record<Reading, [number, number]> = { whole: [0.85, 1], most: [0.55, 1], half: [0.25, 0.7], nothing: [0, 0.25] };
/** Round 25f, per side: the reading at 10, 20, 30, 40 (and 50 where shot) blocks off that edge. */
const DEVICE_25F: Record<string, { file: string; sides: Record<'W' | 'N' | 'E' | 'S', Reading[]> }> = {
  '21061': { file: '21061-notredame-de-paris', sides: { W: ['whole', 'whole', 'whole', 'whole', 'nothing'], N: ['whole', 'whole', 'whole', 'whole'], E: ['whole', 'whole', 'whole', 'nothing'], S: ['whole', 'whole', 'whole', 'whole'] } },
  '21063': { file: '21063-neuschwanstein-castle', sides: { W: ['whole', 'whole', 'whole', 'whole', 'whole'], N: ['most', 'most', 'most', 'most'], E: ['most', 'most', 'most', 'most'], S: ['whole', 'whole', 'whole', 'whole'] } },
  '21065': { file: '21065-sagrada-familia', sides: { W: ['whole', 'whole', 'whole', 'most', 'nothing'], N: ['most', 'most', 'most', 'most'], E: ['most', 'most', 'most', 'most'], S: ['whole', 'whole', 'whole', 'half'] } },
};
/**
 * The spots where the nominal ceiling (70, horizontal) misreads the device and only the measured BAND holds: the
 * chunk columns there sit 69.6 (21061 E-40: the apse, gone on the device), 73.1-73.4 (21063 S-40: the castle,
 * drawn) and 71.5-72.5 (21065 N-40: the crossing, drawn) blocks from the camera - inside the 69-73.5 spread.
 */
const BAND_ONLY_25F = new Set(['21061 E-40', '21063 S-40', '21065 N-40']);

describe.skipIf(!have25f)('the 400 % landmark walk-away against Pixel round 25f (corpus)', () => {
  for (const [set, { file, sides }] of Object.entries(DEVICE_25F)) {
    it(`${set} at 400 percent: the visible share drawn from each 25f spot matches the device reading (whole / most / half / nothing)`, async () => {
      const b = readFileSync(`${PACKS_25F}/${file}.mcaddon`);
      const addon = await readAddon(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, set);
      const pack = readCraftmaticPack(addon)!;
      const [scenario] = walkAwayScenarios(pack, 400, 10, 50, 10, 1, { cardinal: true });
      expect(scenario).toBeDefined();
      const r = await runScenario(scenario!, [addon], { handlers: { ...craftmaticHandlers(pack, addon), ...clientSteps(pack, packAppearance(addon), { lod: true }, 'pixel') }, prepare: (sim, player) => { attachClient(sim, player, 'pixel'); } });
      const rows = r.state['walkAway'] as Array<{ side?: string; distance: number; visibleShare?: number; visibleBand?: [number, number] }> | undefined;
      expect(rows, r.steps.filter(s => !s.ok).map(s => s.error).join('; ')).toBeDefined();
      const misread: string[] = [];
      for (const [side, readings] of Object.entries(sides)) {
        readings.forEach((reading, i) => {
          const d = (i + 1) * 10, spot = `${set} ${side}-${d}`;
          const row = rows!.find(x => x.side === side && x.distance === d);
          const [lo, hi] = READING_BAND[reading];
          const v = row?.visibleShare, band = row?.visibleBand;
          // The band [share at the spread's low ceiling, share at its high one] always holds the device's reading.
          const bandOk = !!band && band[0] <= hi + 1e-9 && band[1] >= lo - 1e-9;
          const nominalOk = v !== undefined && v >= lo - 1e-9 && v <= hi + 1e-9;
          if (!bandOk || (!BAND_ONLY_25F.has(spot) && !nominalOk)) misread.push(`${spot} device ${reading}: sim ${v} band ${JSON.stringify(band)}`);
        });
      }
      expect(misread).toEqual([]);
    }, 600_000);
  }
});

/** A SimEntity is importable (the facade path the client wraps is the host's): the type is used by the world helper. */
void SimEntity;
