/**
 * A player's input, applied on the SERVER in the input phase (docs/sim-next-gen.md P2, # net-actions): the held
 * controls and the look, then the tick's actions - the sneak mode, the look drags (routed by the seat and control
 * scheme, `sim/input/drag.ts`), the hotbar slot, a tap (a hit) and a hold (the interact). Every pick is re-done here
 * along the ray from the camera the player SEES (`sim/input/screen.ts`): a client says where its finger landed,
 * never what it touched.
 *
 * The same function serves a remote client (`GameServer`) and the walker's own player, so a tap in the walker and a
 * tap over a network go through one path.
 */
import {
  controlsOfInput, dragOfInput, dragPxOfInput, lookOfInput, slotOfInput, tapOfInput, viewportOfInput, type PlayerInput,
} from '../net/protocol.js';
import { stickToWorld } from '../input/controls.js';
import { dragPixels } from '../input/drag.js';
import { interact } from '../input/touch.js';
import { screenPick, tapScreen, type Viewport } from '../input/screen.js';
import { FLAT_GROUND_Y } from '../world/voxel-world.js';
import type { Simulation } from '../core/simulation.js';
import type { SimEntity } from '../entity/entity.js';

/** Free-fly speed (an inspection mode a server may grant), blocks per tick; sprint doubles it. */
export const FLY_SPEED = 0.45;

/** What a server lets its players do beyond walking. */
export interface ActionRules {
  /** Free-fly (`PlayerInput.fly`): the walker's inspection mode; a game server leaves it off. */
  allowFly?: boolean;
}

/**
 * The screen a pick projects through: the client's viewport (or a 1280 x 720, 75-degree default), aimed at the
 * crosshair (Bedrock's Split Controls, the QA phones' setting) unless a finger's point is given.
 */
export function clientViewport(v: { width: number; height: number; fovDeg: number } | undefined, touch: boolean): Viewport {
  return { name: 'client', width: v?.width ?? 1280, height: v?.height ?? 720, fovDeg: v?.fovDeg ?? 75, touchMode: touch ? 'touch' : 'crosshair' };
}

/**
 * Apply one validated input to its player for this tick. Call in the input phase, before the world's step: the
 * players system reads the controls and the queued drags in that step, the hit and interact events fire now (as a
 * touch's do, between ticks).
 */
export function applyPlayerInput(sim: Simulation, p: SimEntity, i: PlayerInput, rules: ActionRules = {}): void {
  const controls = controlsOfInput(i);
  if (i.sneakMode === 'hold' || i.sneakMode === 'toggle') {
    if (sim.controls.sneakMode(p.id) !== i.sneakMode) sim.controls.setSneakMode(p.id, i.sneakMode);
  }
  // `sneak` is the finger or key: in `toggle` mode the controls latch it (quirk `touch-sneak-toggle`).
  sim.controls.set(p.id, controls);
  p.rotation = lookOfInput(i, p.rotation);
  // A drag goes through the router: the control scheme and the seat decide whether it turns the look, only the
  // pitch, or a client camera orbit.
  const drag = dragOfInput(i);
  if (drag) sim.controls.drag(p.id, { yawDeg: drag.yaw, pitchDeg: drag.pitch });
  const px = dragPxOfInput(i);
  if (px) dragPixels(sim.controls, p.id, px.dx, px.dy);
  const slot = slotOfInput(i);
  if (slot !== undefined) sim.host.playerState(p).selectedSlot = slot;
  if (rules.allowFly && i.fly === true && !p.ridingOn) {
    // Free-fly: the engine hangs a flying player (`SimEntity.flying`) and the stick moves it.
    p.flying = true;
    const speed = FLY_SPEED * (controls.sprint ? 2 : 1);
    const w = stickToWorld(controls, p.rotation.y);
    const up = (controls.jump ? 1 : 0) - (controls.sneak ? 1 : 0);
    p.location = { x: p.location.x + w.x * speed, y: Math.max(FLAT_GROUND_Y - 2, p.location.y + up * speed), z: p.location.z + w.z * speed };
  } else if (rules.allowFly && p.flying) p.flying = false;
  // A tap is a hit, a hold the interact (quirks `tap-is-hit`, `hold-is-interact`), both picked along the ray from the
  // camera the player SEES: the script camera when one is active, else the eye.
  const viewport = viewportOfInput(i);
  const tap = tapOfInput(i);
  if (tap) tapScreen(sim.engine, p, tap.at ?? { x: 0, y: 0 }, clientViewport(viewport, !!tap.at), sim.host.playerState(p).camera);
  if (i.hold === true) {
    const r = screenPick(sim.engine, p, { x: 0, y: 0 }, clientViewport(viewport, false), sim.host.playerState(p).camera);
    if (r.entity) interact(sim.engine, p, r.entity, (a, b) => sim.host.before('playerInteractWithEntity', { player: sim.host.entity(a), target: sim.host.entity(b) }));
  }
}
