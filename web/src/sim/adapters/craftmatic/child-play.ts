/**
 * "Child play": the scenarios a five-year-old runs on a placed model, built
 * from a craftmatic pack's own facts. Per pack:
 *
 *   place-<size>-<turn>  for 100 % and 150 % at turns 0 and 90 (150 % only when
 *                        the pack's blocks resize): place with the wand, judge
 *                        it on the ground (`model-grounded`), walk from the
 *                        ground to every doorway side the model draws a walk to
 *                        (`door-approach-on-foot`, up to 100 %), tap every
 *                        moving part, walk every doorway's device lines from
 *                        both sides, Undo (nothing may be left);
 *   play-100-0           place at 100 %, board every ride by a tap and ride it
 *                        to the end, board every vehicle and drive 30 s (then
 *                        sneak off), summon and fly a flyer mount (sneak off in
 *                        the air), let the figures live 5 minutes (a seated one
 *                        is approached so it yields, then left so it retakes),
 *                        Undo.
 */

import type { Scenario, Step, StepContext, StepHandler, AnyStep } from '../../scenario/types.js';
import { teleport } from '../../script-host/facades.js';
import { approachSpots, findApproach, floorBelow, SIGHT_MARGIN, standsAt, walkFlood, walkReaches, walkRoute, type WalkNode } from '../../scenario/approach.js';
import { LINE_MIN_OUT, LINE_OUT, doorwayGeometry } from '../../../engine/interactive-walk.js';
import type { QuarterTurn } from '../../../engine/bedrock-collider-scale.js';
import { START_KEY } from './wand.js';
import { APPROACH_KEY, MODEL_BLAME_KEY, MODEL_ROUTE_KEY, type ModelBlame, type ModelRoute } from '../../scenario/runner.js';
import type { SimEngine } from '../../core/engine.js';
import { DEV_NAMESPACE, ixKeys, nsId } from './namespace.js';
import type { Addon } from '../../pack/pack.js';
import { readCraftmaticPack, type CraftmaticPack } from './pack-facts.js';
import { wandHandlers } from './wand.js';
import { COLLIDER_SLACK, FIGURE_TYPE, MODEL_FOOTHOLD, playHandlers, placedOf, staticDrawn, tapPart } from './play.js';
import { partVehicleTypes, registerAppearance, scriptedVehicleTypes, vehicleCourseHandlers } from './vehicle-course.js';
import { DrawnWalkWorld, drawnReaches, drawnTopOver, drawnWalkEngine, entityDrawn, packAppearance } from './drawn.js';
import { firstPersonSnapshot } from './snapshot.js';
import { boxCentreAim, lookAt, pick } from '../../input/touch.js';
import { pickBoxes } from '../../input/ray.js';
import { rayBox, type Box, type Vec3 } from '../../core/vec.js';
import { PLAYER_EYE_HEIGHT, PLAYER_HEIGHT, PLAYER_WIDTH, STEP_HEIGHT, tickPlayer, type PlayerState, type SolidQuery, type TickResult } from '../../physics/body.js';
import { quirkValue } from '../../quirks/registry.js';
import { plainText } from '../../script-host/text.js';
import { relayRounding } from '../../../engine/bedrock-collider-scale.js';
import { rayParallelepiped } from '../../../engine/oriented-box.js';
import type { SimEntity } from '../../entity/entity.js';
import type { DrawnBox } from './drawn.js';
import { groundedVerdict as modelGroundedVerdict, type GroundedVerdict } from '../../../engine/model-grounding.js';
import type { AddonAppearance } from './appearance.js';

/** Lines a craftmatic pack prints that are not faults (the wand's own progress and the pack's diagnostics it shows on purpose). */
export const CRAFTMATIC_ALLOWED_LINES: readonly RegExp[] = [/BRICK_WAND_READY/, /CRAFTMATIC_[A-Z_]+_READY/];

/**
 * Action-bar lines of a craftmatic pack another script may replace at once: the wand's closing progress line.
 * Its news is told in the chat ("Placed ...", `finalHoldTicks` later); 11374's pinball prompt ("press Play
 * pinball") replacing it after 13 ticks is the next instruction, not a stolen one (simulator triage 2026-09-30).
 */
export const CRAFTMATIC_YIELDING_LINES: readonly RegExp[] = [/\[Brick Wand\].*100 percent · done$/];

/**
 * How far a Survival child's tap reaches from the eye to the point it aims at, for `tap-boards-seat`: the device seated
 * from 2.75 blocks of a box and refused from 3.0 (quirk `tap-is-hit`, Saga round 30w), so a spot within 2.75 of the
 * drawn seat is one the device answers.
 */
export const SEAT_TAP_REACH = 2.75;
/** The most furniture seats one `tapSeats` step taps (a big house ships dozens; the first are judged). */
const SEAT_TAP_MAX = 24;
/** Ticks between one seat tap and the next (past the runtime's per-seat cooldown, `SEAT_TAP.COOLDOWN_TICKS` 6). */
const SEAT_TAP_PAUSE_TICKS = 10;
/** How long the child waits at an occupied seat for its figure to make room (figures.js yields within a few seconds). */
const SEAT_TAP_YIELD_TICKS = 100;
/**
 * How far round a seat point (x, z) and how far under it the drawn seat a child taps is looked for (blocks). The export
 * puts a furniture seat ON its surface (a mould's pan, a brick seat's top), so the only gap between a seat point and
 * its drawn seat the pipeline makes is the shell's half cell (< 0.5, `TODO(grid-floor-half-cell)`); a drawn top further
 * under is not this seat's (the floor under a figure's seat on a ledge the export cannot read).
 */
const SEAT_DRAWN_FOOT = 0.2, SEAT_DRAWN_BELOW = 0.55;

/**
 * Where a child taps a furniture seat: the top of what the model draws under the seat point (the highest drawn top
 * within `SEAT_DRAWN_FOOT` of it across, at most just over the seat point and at least `SEAT_DRAWN_BELOW` under it),
 * a hair inside the cushion; the seat point itself where nothing is drawn there.
 */
export function drawnSeatPoint(drawn: readonly DrawnBox[], seat: Vec3): { point: Vec3; drawn: boolean } {
  let top = -Infinity;
  for (const d of drawn) {
    const t = drawnTopOver(d, seat.x - SEAT_DRAWN_FOOT, seat.x + SEAT_DRAWN_FOOT, seat.z - SEAT_DRAWN_FOOT, seat.z + SEAT_DRAWN_FOOT);
    if (t !== undefined && t <= seat.y + 0.05 && t >= seat.y - SEAT_DRAWN_BELOW && t > top) top = t;
  }
  return top === -Infinity ? { point: { ...seat }, drawn: false } : { point: { x: seat.x, y: top - 0.01, z: seat.z }, drawn: true };
}

/** How long figures live in the play scenario (5 simulated minutes). */
export const FIGURE_LIFE_TICKS = 6000;

/** The adapter's step handlers for one pack (wand + play + the child-play extras). */
export function craftmaticHandlers(pack: CraftmaticPack, addon: Addon): Record<string, StepHandler> {
  const appearance = packAppearance(addon);
  // The course's handlers read a boat's drawn hull through this (they are built from the pack's facts alone).
  registerAppearance(pack.pack, appearance);
  // The vehicle course's steps too, so a regression case can drive a ship into the device's obstacle.
  return { ...wandHandlers(pack), ...playHandlers(pack, appearance), ...extraHandlers(pack, appearance), ...vehicleCourseHandlers(pack) };
}

/** A first-person picture a scenario took (`snapshot` step), for the CLI's `--shots`. */
export interface Snapshot { name: string; width: number; height: number; rgb: Uint8Array }

function extraHandlers(pack: CraftmaticPack, appearance: AddonAppearance): Record<string, StepHandler> {
  return {
    /** The placed model stands on the ground, not over it on thin parts (`groundedVerdict`, PROC-20). */
    async modelGrounded(_step: AnyStep, ctx: StepContext) {
      const placed = placedOf(ctx);
      const v = groundedVerdict(staticDrawn(ctx, appearance, pack), placed.anchor.y, placed.sizePct / 100);
      ctx.note(`model-grounded: broad base ${v.hangBlocks.toFixed(2)} blocks up (${v.sinkBlocks.toFixed(2)} under the ground), ${(v.groundShare * 100).toFixed(2)} percent of the widest band's footprint on the ground`);
      if (v.hanging) ctx.violate({ invariant: 'model-grounded', message: v.message!, evidence: { hangBlocks: v.hangBlocks, groundShare: v.groundShare, at: placed.anchor } });
      // Sunk into the ground (WAND-07): the broad base starts more than a plate under the pin plane.
      if (v.sunk) ctx.violate({ invariant: 'model-sunk', message: v.message!, evidence: { sinkBlocks: v.sinkBlocks, at: placed.anchor } });
    },
    /**
     * Every doorway side a child can WALK to from where it placed over what the model draws, it reaches over the
     * pack's colliders too (`door-approach-on-foot`, `doorSideOnFoot`; PROC-20, 11388 Doors 4/6). Every part is still
     * closed here, as the child finds them; up to `DOOR_ON_FOOT_MAX_SIZE`.
     */
    // Triaged 2026-11-25 on packs rebuilt at 74984840 (`output/fav4-1124/k-base/`) and Pixel round 25e: 11388 Doors 4/6's
    // centre lane and 76457 Gate 1 were walked on the phone where an exactly axis-aligned lane stopped (`LANE_HEADING_DEG`);
    // 42670 Garage door 1's drawn route squeezed 0.03 past a planter (`judgeDoorSide` tight); 42670 Door 3 and 76457
    // Door 6's inner side are reached by no drawn flood (the model's), and their lanes are no longer judged.
    // gate-k (ca7dfc65 packs, 2026-11-25), all three the model's squeeze: 76269 Door 3 (+) every lane 0.08 under hanging
    // glass, 6194 Door 1 (-) every lane sliding along a facade into a collider pocket (`LaneOptions`), 910032 Door 4 (-)
    // its drawn route 0.025 past a bench's end into a dining nook (`routeSqueezedAt`).
    async doorwayOnFoot(_step: AnyStep, ctx: StepContext) {
      const ix = pack.interactives, placed = placedOf(ctx), from = ctx.state[START_KEY] as Vec3 | undefined;
      if (!ix || !from || placed.sizePct > DOOR_ON_FOOT_MAX_SIZE) return;
      const f = placed.sizePct / 100, k = Math.max(1, f), dim = ctx.player.dimension;
      const boxes = [...staticDrawn(ctx, appearance, pack), ...closedLeavesDrawn(ctx, appearance, pack)];
      // The same cubes widened by the colliders' own slack (`slackDrawn`): what the model leaves only by less than that.
      const slack = slackDrawn(boxes);
      const drawn = drawnWalkEngine(new DrawnWalkWorld(boxes, placed.from.y, MODEL_FOOTHOLD * f * f)) as unknown as SimEngine;
      const drawnSlack = drawnWalkEngine(new DrawnWalkWorld(slack, placed.from.y, MODEL_FOOTHOLD * f * f)) as unknown as SimEngine;
      // The straight lanes read every drawn top as footing: a part the export dices into small cubes (11388's 2 x 2
      // inverted corner slope in the arcade, 0.25-0.55 up) is no floor to the flood's foothold rule, yet the device's
      // player walks over it; a lane that crossed it read as the model's own wall.
      const anyTop = drawnWalkEngine(new DrawnWalkWorld(boxes, placed.from.y, 0)) as unknown as SimEngine;
      const area = { x0: Math.min(Math.floor(placed.from.x) - WALK_FLOOD_MARGIN, Math.floor(from.x) - 1), x1: Math.max(Math.ceil(placed.to.x) + WALK_FLOOD_MARGIN, Math.floor(from.x) + 1), z0: Math.min(Math.floor(placed.from.z) - WALK_FLOOD_MARGIN, Math.floor(from.z) - 1), z1: Math.max(Math.ceil(placed.to.z) + WALK_FLOOD_MARGIN, Math.floor(from.z) + 1) };
      const floods = { real: walkFlood(ctx.sim.engine, dim, from, area), drawn: walkFlood(drawn, dim, from, area), drawnSlack: walkFlood(drawnSlack, dim, from, area) };
      let judged = 0;
      for (const it of ix.items) {
        if (!it.leaf || !it.passSize || placed.sizePct < it.passSize || it.fixed) continue;
        const geo = doorwayGeometry({ dims: ix.dims }, it, f, placed.rotation as QuarterTurn);
        if (!geo.own.length) continue;
        const floorY = placed.anchor.y + geo.centre.y;
        const columns = new Map<string, Vec3>();
        for (const b of geo.own) columns.set(`${b.x},${b.z}`, { x: placed.anchor.x + b.x + 0.5, y: floorY, z: placed.anchor.z + b.z + 0.5 });
        // A double door is one doorway: one tap swings both leaves (`pairs`), so a side is reached when the child walks up
        // to ANY leaf of it. 11388's Door 4 leaf stands behind the arcade's column; its pair Door 6 is the way in.
        for (const j of it.pairs ?? []) {
          const other = ix.items[j];
          if (!other) continue;
          for (const b of doorwayGeometry({ dims: ix.dims }, other, f, placed.rotation as QuarterTurn).own) columns.set(`${b.x},${b.z}`, { x: placed.anchor.x + b.x + 0.5, y: floorY, z: placed.anchor.z + b.z + 0.5 });
        }
        for (const side of [-1, 1] as const) {
          const d = { columns: [...columns.values()], n: geo.n, side, floorY, k };
          const name = `${it.label} from ${side > 0 ? '+' : '-'} side`;
          const { side: v, lanes, tight } = judgeDoorSide(ctx.sim.engine, { drawn, drawnSlack, anyTop }, dim, from, floods, d);
          ctx.note(`door-approach-on-foot: ${name}: ${v.drawn ? `the model draws a walk to it, the colliders ${v.colliders ? 'too' : 'NOT'}` : 'no drawn walk to it (the model\'s, not judged)'}`);
          if (v.drawn) judged++;
          if (v.drawn && !v.colliders && tight) {
            ctx.note(`door-approach-on-foot: ${name}: the model's own walk to it clears its drawn geometry by less than the colliders' slack (${COLLIDER_SLACK} block) - the MODEL's squeeze, not judged${v.blame ? ` (${v.blame})` : ''}`);
            continue;
          }
          if (v.drawn && !v.colliders) {
            ctx.violate({ invariant: 'door-approach-on-foot', message: `${name}: the model draws a walk from the ground to the doorway, the pack's colliders do not${v.blame ? ` - ${v.blame}` : ''}`, evidence: { door: it.label, side, floorY, from } });
            continue;
          }
          // The device's straight walk (`doorLanesOnFoot`, judged by `judgeDoorSide`): the flood's zig-zag is not what a
          // child pushing forward takes.
          if (lanes?.squeezed) ctx.note(`door-approach-on-foot: ${name}: ${lanes.squeezed} straight lane(s) the model's walk arrives on only within the colliders' slack (${COLLIDER_SLACK} across, ${LANE_HEADROOM} overhead) of a part it cannot climb - the MODEL's squeeze, never failed`);
          if (!lanes?.drawn) continue;
          ctx.note(`door-approach-on-foot: ${name}: ${lanes.colliders} of ${lanes.drawn + lanes.squeezed} straight lanes the model lets a child walk from ${DOOR_LANE_OUT} blocks out reach the landing over the colliders (${lanes.drawn} with room to spare)`);
          if (lanes.colliders) continue;
          const r2 = (q: Vec3): string => `${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)}`;
          const stops = lanes.lanes.filter(l => !l.squeezed).slice(0, 3).map(l => `lane ${l.lateral}: from ${r2(l.start)} stopped at ${r2(l.stop)}, landing ${r2(l.goal)}`).join('; ');
          ctx.violate({ invariant: 'door-approach-on-foot', message: `${name}: none of the ${lanes.drawn} straight lanes the model lets a child walk up to the doorway gets there over the pack's colliders (${stops})`, evidence: { door: it.label, side, floorY, lanes: lanes.lanes.map(l => ({ lateral: l.lateral, stop: l.stop, goal: l.goal })) } });
        }
      }
      ctx.note(`door-approach-on-foot: ${judged} doorway side(s) the model's own walk reaches from the ground, judged over the colliders`);
    },
    /** A first-person picture: from where the child placed, looking at the model's centre (or from where it stands: `{ here: true }`). */
    async snapshot(step: AnyStep, ctx: StepContext) {
      const placed = placedOf(ctx);
      if (!step['here']) {
        const start = ctx.state['craftmatic.start'] as { x: number; y: number; z: number } | undefined;
        if (start) teleport(ctx.sim.host, ctx.player, start);
        lookAt(ctx.player, { x: (placed.from.x + placed.to.x + 1) / 2, y: (placed.from.y + placed.to.y) / 2, z: (placed.from.z + placed.to.z + 1) / 2 });
        await ctx.run(1);
      }
      const size = { width: 480, height: 270 };
      const shot: Snapshot = { name: String(step['name'] ?? 'shot'), ...size, rgb: firstPersonSnapshot(ctx.sim.engine, appearance, ctx.player, size) };
      ctx.state['snapshots'] = [...((ctx.state['snapshots'] as Snapshot[] | undefined) ?? []), shot];
    },
    /** Tap every moving part once; each must change its state (open/closed, turned). */
    async tapInteractives(_step: AnyStep, ctx: StepContext) {
      // Read the drawn geometry the static colliders stand for while every part is still as placed (closed).
      const drawnNow = staticDrawn(ctx, appearance, pack);
      // A walked run (`--walk`) asks every "no route on foot" again of what the MODEL draws (`DrawnWalkWorld`: no
      // collider, tread or guard), so an unreached target is attributed: the model's own, or the pack's (A-20).
      if (ctx.state[APPROACH_KEY] === 'walk' && !ctx.state[MODEL_ROUTE_KEY]) {
        const placed = placedOf(ctx), dim = ctx.player.dimension;
        // The closed doorway leaves are drawn too: a door the child reaches only THROUGH itself (a tap spot behind the
        // closed leaf) is the model's, not the pack's (10326 Door 4, 42670 Door 3, 71040 Door 1 read as the pack's
        // while the drawn route walked through the closed leaf; audit-doors2, TODO(walk-attribution)).
        const engine = drawnWalkEngine(new DrawnWalkWorld([...drawnNow, ...closedLeavesDrawn(ctx, appearance, pack)], placed.from.y, MODEL_FOOTHOLD * (placed.sizePct / 100) ** 2)) as unknown as SimEngine;
        // One flood per on-foot origin over the model's box and a margin round it, answering every target asked from there.
        const box = { x0: Math.floor(placed.from.x) - WALK_FLOOD_MARGIN, x1: Math.ceil(placed.to.x) + WALK_FLOOD_MARGIN, z0: Math.floor(placed.from.z) - WALK_FLOOD_MARGIN, z1: Math.ceil(placed.to.z) + WALK_FLOOD_MARGIN };
        const floods = new Map<string, WalkNode[]>();
        // The box takes in the origin too: the child may start outside it (the wand's spot).
        const within = (from: Vec3) => ({ x0: Math.min(box.x0, Math.floor(from.x) - 1), x1: Math.max(box.x1, Math.floor(from.x) + 1), z0: Math.min(box.z0, Math.floor(from.z) - 1), z1: Math.max(box.z1, Math.floor(from.z) + 1) });
        const route: ModelRoute = (from, goals) => {
          const k = `${from.x.toFixed(2)},${from.y.toFixed(2)},${from.z.toFixed(2)}`;
          let nodes = floods.get(k);
          if (!nodes) floods.set(k, nodes = walkFlood(engine, dim, from, within(from)));
          return goals.some(g => walkReaches(engine, dim, nodes!, g));
        };
        ctx.state[MODEL_ROUTE_KEY] = route;
        // Where the model's route to a target the pack keeps leaves the colliders' walk: the first node of the drawn
        // route the colliders' flood (same origin, same box) does not reach, with what the colliders stand there.
        const real = new Map<string, WalkNode[]>();
        const blame: ModelBlame = (from, goals) => {
          const k = `${from.x.toFixed(2)},${from.y.toFixed(2)},${from.z.toFixed(2)}`;
          let nodes = real.get(k);
          if (!nodes) real.set(k, nodes = walkFlood(ctx.sim.engine, dim, from, within(from)));
          return colliderBlame(ctx.sim.engine, engine, dim, from, goals, nodes);
        };
        ctx.state[MODEL_BLAME_KEY] = blame;
      }
      const IX = ixKeys(pack.namespace);
      const parts = [...ctx.sim.engine.entities.values()].filter(e => e.valid && typeof e.dynamic.get(IX.index) === 'number');
      for (const part of parts) {
        const idx = e2n(part.dynamic.get(IX.index));
        const label = pack.interactives?.items[idx]?.label ?? part.typeId;
        // A door of a stack held shut by the export (`fixed`, playable-addon.ts `chooseStackedDoors`) is meant not to move.
        if (pack.interactives?.items[idx]?.fixed) { ctx.note(`${label}: held shut (another door of its stack opens)`); continue; }
        const state = (): string => JSON.stringify([part.dynamic.get(IX.open), part.properties.get(nsId(pack.namespace, 'angle'))]);
        const before = state();
        // No spot over the pack's colliders picks the part: when the MODEL itself offers none either (no drawn floor
        // within reach with a clear line to it), the part is out of reach by the model's own geometry - noted, never
        // tapped from wherever the child happens to stand (that tap picks whatever is in front, a second false finding).
        if (!ctx.player.ridingOn && pick(ctx.sim.engine, ctx.player).entity !== part && !findApproach(ctx.sim.engine, ctx.player, part)) {
          const why = outOfReachByModel(ctx, part, staticDrawn(ctx, appearance, pack), parts);
          if (why) { ctx.note(`${label}: no standing spot within reach picks it - the MODEL's: ${why}`); await ctx.run(8); continue; }
        }
        if (!await tapPart(ctx, part, label, () => state() !== before, pack)) {
          const refused = part.dynamic.get(nsId(pack.namespace, 'ix_refused'));
          const text = `no tap on ${label} from any spot within reach changed it${refused ? ` (the part refused: ${String(refused)})` : ''}`;
          // A refusal ("behind a wall") is the runtime's line of sight over its colliders. When the MODEL's own drawn
          // geometry stands between the eye and the part from EVERY spot a tap picks it from, the part is hidden by
          // the model within reach (76417's Door 1 at 150 %, set back behind its arch): the model's, noted.
          const hidden = refused ? hiddenByModel(ctx, part, staticDrawn(ctx, appearance, pack)) : undefined;
          if (hidden) ctx.note(`${text} - the MODEL's: from all ${hidden} spots a tap picks it from, the model's own geometry stands between the eye and it`);
          else ctx.violate({ invariant: 'tap-moves-part', message: text, evidence: { part: part.typeId, state: before, at: part.location } });
        }
        // A double door's second leaf moves with the first: close the pair again so each leaf is tapped from rest.
        await ctx.run(8);
      }
      ctx.note(`tapped ${parts.length} moving parts`);
    },

    /**
     * `tap-boards-seat` (SEAT-04): every furniture seat the pack ships (`sceneSeatTypes`), tapped as a Survival child
     * taps it - standing on a free spot within `SEAT_TAP_REACH` of the seat as the model DRAWS it (`drawnSeatPoint`:
     * the cushion a child sees, which on a pack whose shell is drawn under the actors' frame is not where the seat
     * entity stands), seeing it over the drawn geometry, the finger on it: a tap is a HIT (quirk `tap-is-hit`), and
     * the tap must seat the child within a second. A seat someone occupies (a figure the source sat there, once the
     * child stands at it and it has not made room) must say so on the action bar, never nothing. `{ only: [labels] }`
     * taps only the seats whose placement label is one of them.
     */
    async tapSeats(step: AnyStep, ctx: StepContext) {
      const types = new Set(pack.sceneSeatTypes);
      if (!types.size) { ctx.note('tap-boards-seat: the pack ships no furniture seat'); return; }
      const engine = ctx.sim.engine, player = ctx.player, placed = placedOf(ctx), a = placed.anchor;
      const only = step['only'] as string[] | undefined;
      const rel = (v: Vec3): string => `${(v.x - a.x).toFixed(2)},${(v.y - a.y).toFixed(2)},${(v.z - a.z).toFixed(2)}`;
      // What the model draws, without the invisible seats' own token cubes (a seat entity's 1/8-block model).
      const drawn: DrawnBox[] = [];
      for (const e of engine.entities.values()) {
        if (!e.valid || e.isPlayer || FIGURE_TYPE.test(e.typeId) || types.has(e.typeId)) continue;
        drawn.push(...(entityDrawn(appearance, e) ?? []));
      }
      const opaque = drawn.filter(d => !d.glass).map(d => d.box), glass = drawn.filter(d => d.glass).map(d => d.box);
      const f = placed.sizePct / 100;
      const labelOf = (s: SimEntity): string => pack.placement.actors.find(x => x.typeId === s.typeId && Math.hypot(a.x + x.x * f - s.location.x, a.z + x.z * f - s.location.z) < 0.05)?.label ?? s.typeId;
      const all = [...engine.entities.values()].filter(e => e.valid && types.has(e.typeId));
      const seats = all.filter(s => !only || only.includes(labelOf(s))).slice(0, SEAT_TAP_MAX);
      const reach = quirkValue('tap-is-hit', 'serverReachSurvivalBlocks');
      let boarded = 0, judged = 0;
      for (const seat of seats) {
        const label = `${labelOf(seat)} at ${rel(seat.location)}`;
        const target = drawnSeatPoint(drawn, seat.location);
        const sunk = target.drawn ? `; its seat is drawn ${(seat.location.y - target.point.y).toFixed(2)} under the seat point` : '; nothing is drawn within a half block under it (tapped at its own box)';
        // The finger lands on the drawn seat; on a seat with nothing drawn right under it (a figure's seat on a ledge
        // the export cannot read), where its sitter sat - the middle of its own pick box.
        const aimAt = (pl: SimEntity, tg: SimEntity): Vec3 => (target.drawn ? target.point : boxCentreAim(pl, tg));
        const seen = (s: { feet: Vec3; aim: Vec3 }): boolean => {
          const eye = { x: s.feet.x, y: s.feet.y + PLAYER_EYE_HEIGHT, z: s.feet.z };
          const d = { x: s.aim.x - eye.x, y: s.aim.y - eye.y, z: s.aim.z - eye.z }, len = Math.hypot(d.x, d.y, d.z);
          const u = { x: d.x / len, y: d.y / len, z: d.z / len };
          return !opaque.some(b => rayBox(eye, u, b, len - SIGHT_MARGIN) !== undefined);
        };
        const throughGlass = (s: { feet: Vec3; aim: Vec3 }): boolean => {
          const eye = { x: s.feet.x, y: s.feet.y + PLAYER_EYE_HEIGHT, z: s.feet.z };
          const d = { x: s.aim.x - eye.x, y: s.aim.y - eye.y, z: s.aim.z - eye.z }, len = Math.hypot(d.x, d.y, d.z);
          const u = { x: d.x / len, y: d.y / len, z: d.z / len };
          return glass.some(b => rayBox(eye, u, b, len - SIGHT_MARGIN) !== undefined);
        };
        // A child steps where it sees the seat in the open before it looks through a window at it (a stable sort: nearest first otherwise).
        const spots = approachSpots(engine, player, seat, SEAT_TAP_REACH, [], { aim: aimAt, anyPick: true }).filter(seen)
          .sort((p, q) => Number(throughGlass(p)) - Number(throughGlass(q)));
        if (!spots.length) { ctx.note(`tap-boards-seat: ${label}: no free spot within ${SEAT_TAP_REACH} blocks sees it${sunk} - the MODEL's, not judged`); continue; }
        judged++;
        const s = spots[0]!;
        teleport(ctx.sim.host, player, s.feet);
        // A figure on the seat makes room for a child standing at it (figures.js); give it the time that takes.
        for (let t = 0; t < SEAT_TAP_YIELD_TICKS && seat.riderList().length; t += 10) await ctx.run(10);
        /** One tap along the look at `aim` from the spot: what it picked, what seated the child, what the action bar said. */
        const tapAt = async (aim: Vec3): Promise<{ what: string; on?: SimEntity; said?: string }> => {
          lookAt(player, aim);
          const since = engine.timeline.entries.length;
          const picked = pick(engine, player, reach);
          if (picked.entity) engine.emit('entityHitEntity', { damagingEntity: player, hitEntity: picked.entity });
          for (let t = 0; t < 20 && !player.ridingOn; t++) await ctx.run(1);
          const on = player.ridingOn;
          const said = engine.timeline.entries.slice(since).filter(e => e.kind === 'actionbar').map(e => plainText(e.text)).pop();
          // Off again, back on the spot (a teleport dismounts, quirk `tp-dismounts`), for the next tap.
          // Off again, then a moment (past the runtime's per-seat cooldown, `SEAT_TAP.COOLDOWN_TICKS`) before the next tap.
          if (on) teleport(ctx.sim.host, player, s.feet);
          await ctx.run(SEAT_TAP_PAUSE_TICKS);
          return { what: picked.entity ? (picked.entity === seat ? 'the seat' : picked.entity.typeId) : picked.blockedBy ?? 'nothing', ...(on ? { on } : {}), ...(said ? { said } : {}) };
        };
        const r = await tapAt(s.aim);
        const from = `from ${rel(s.feet)} (eye ${s.distance.toFixed(2)} from where it is tapped, ${spots.length} spot(s) see it)`;
        if (r.on && types.has(r.on.typeId)) {
          boarded++;
          ctx.note(`tap-boards-seat: ${label}: a tap ${from} seated the child${r.on === seat ? '' : ` on the seat beside it (${rel(r.on.location)})`}`);
          continue;
        }
        // Refused "behind a wall" where the line from the eye passes drawn GLASS: the child sees the seat through a window
        // it cannot reach through - the model's, noted.
        if (r.said && !r.on && throughGlass(s)) { ctx.note(`tap-boards-seat: ${label}: seen only through drawn glass ${from}; the tap said "${r.said}" - the MODEL's, not judged`); judged--; continue; }
        if (seat.riderList().length && r.said) { ctx.note(`tap-boards-seat: ${label}: occupied (${seat.riderList().map(q => q.typeId).join(', ')}); the tap ${from} said "${r.said}"`); continue; }
        // Which fault it is: the same spot's tap at the seat entity's own pick box (where the device's Mount prompt
        // shows, Pixel round 28a's bench) - boarding there means the drawn seat lies outside the box; not boarding
        // either means nothing answers a hit on the seat.
        const own = target.drawn ? await tapAt(boxCentreAim(player, seat)) : undefined;
        const ownText = own ? `; a tap at the seat entity's own pick box from there picked ${own.what} and ${own.on && types.has(own.on.typeId) ? 'BOARDED' : own.said ? `was refused: "${own.said}"` : 'boarded nothing'}` : '';
        ctx.violate({ invariant: 'tap-boards-seat', message: `${label}: a tap ${from} picked ${r.what} and ${r.on ? `put the child on ${r.on.typeId}` : r.said ? `was refused: "${r.said}"` : 'boarded nothing, saying nothing'}${sunk}${ownText}`, evidence: { seat: seat.typeId, at: seat.location, feet: s.feet, aim: s.aim, picked: r.what, riders: seat.riderList().map(q => q.typeId), ...(own ? { ownBox: { picked: own.what, boarded: !!own.on } } : {}) } });
      }
      ctx.note(`tap-boards-seat: ${boarded} of ${judged} seat(s) a child sees boarded by a tap (${seats.length} tapped of ${all.length})`);
    },

    /** Walk up to each seated figure (it yields its seat), step away (it should take it back). */
    async visitSeatedFigures(_step: AnyStep, ctx: StepContext) {
      const placed = placedOf(ctx);
      // Only a figure the SOURCE sat on a chair (`craftmatic:fig` mode `seated`) takes its seat back; a walker that sat
      // down on its own stands up for the child and walks on (figures.js `sit`). Until 2026-09-30 every riding figure
      // was expected to retake, and 10303's fig4 and 910032's fig3 - walkers on a bench - failed for doing as designed.
      const seated = [...ctx.sim.engine.entities.values()].filter(e => e.valid && FIGURE_TYPE.test(e.typeId) && e.ridingOn && figureMode(e, pack.namespace) === 'seated');
      const walkersSitting = [...ctx.sim.engine.entities.values()].filter(e => e.valid && FIGURE_TYPE.test(e.typeId) && e.ridingOn && figureMode(e, pack.namespace) !== 'seated');
      if (walkersSitting.length) ctx.note(`${walkersSitting.length} walking figure(s) sitting down of their own accord (${walkersSitting.map(e => e.typeId).join(', ')}): not visited, they do not retake a seat`);
      for (const fig of seated.slice(0, 4)) {
        const seat = fig.ridingOn!;
        // Walk up to it: a spot within reach from which a tap would pick it (where a child stands to look at it).
        const spot = findApproach(ctx.sim.engine, ctx.player, fig);
        if (!spot) { ctx.note(`${fig.typeId}: no standing spot within reach of it; not visited`); continue; }
        teleport(ctx.sim.host, ctx.player, spot.feet);
        await ctx.run(100);
        const yielded = !fig.ridingOn;
        teleport(ctx.sim.host, ctx.player, { x: placed.from.x - 6.5, y: placed.from.y, z: placed.from.z - 6.5 });
        let back = false;
        for (let t = 0; t < 900 && !back; t += 10) { await ctx.run(10); back = fig.ridingOn === seat; }
        ctx.note(`${fig.typeId}: ${yielded ? 'yielded its seat' : 'did not yield'} with the child beside it; ${back ? 'took it back' : 'did not take it back'} within 45 s`);
        if (yielded && !back) ctx.violate({ invariant: 'seated-figure-retakes', message: `${fig.typeId} yielded its seat and did not take it back within 45 s`, evidence: { seat: seat.typeId, at: seat.location } });
      }
    },
  };
}

const e2n = (v: unknown): number => (typeof v === 'number' ? v : -1);

/** A figure's life mode as the placement wrote it (`craftmatic:fig`): `seated` (the source sat it) or `roam`. */
export function figureMode(e: SimEntity, namespace: string = DEV_NAMESPACE): string | undefined {
  const raw = e.dynamic.get(nsId(namespace, 'fig'));
  if (typeof raw !== 'string') return undefined;
  try { return (JSON.parse(raw) as { mode?: string }).mode; } catch { return undefined; }
}

/**
 * How many spots a tap picks `part` from, when the model's drawn (opaque) geometry blocks the line from the eye
 * to the aimed point from EVERY one of them (short of the last `SIGHT_MARGIN`, the part's own frame); undefined
 * when there is no such spot or any one of them sees the part.
 */
function hiddenByModel(ctx: StepContext, part: SimEntity, drawn: readonly DrawnBox[]): number | undefined {
  const spots = approachSpots(ctx.sim.engine, ctx.player, part);
  if (!spots.length) return undefined;
  const opaque = drawn.filter(d => !d.glass).map(d => d.box);
  for (const s of spots) {
    const eye = { x: s.feet.x, y: s.feet.y + PLAYER_EYE_HEIGHT, z: s.feet.z };
    const d = { x: s.aim.x - eye.x, y: s.aim.y - eye.y, z: s.aim.z - eye.z }, len = Math.hypot(d.x, d.y, d.z);
    const u = { x: d.x / len, y: d.y / len, z: d.z / len };
    if (!opaque.some(b => rayBox(eye, u, b, len - SIGHT_MARGIN) !== undefined)) return undefined;
  }
  return spots.length;
}

/**
 * The drawn cubes of every doorway leaf (a part with `blocking` cells) as it stands now: the leaves `staticDrawn`
 * leaves out (a doorway line walks through them open). Read while every part is still as placed (closed).
 */
function closedLeavesDrawn(ctx: StepContext, appearance: AddonAppearance, pack: CraftmaticPack): DrawnBox[] {
  const out: DrawnBox[] = [];
  for (const e of ctx.sim.engine.entities.values()) {
    if (!e.valid) continue;
    const ix = e.dynamic.get(ixKeys(pack.namespace).index);
    if (typeof ix !== 'number' || !(pack.interactives?.items[ix]?.blocking.length ?? 0)) continue;
    out.push(...(entityDrawn(appearance, e) ?? []));
  }
  return out;
}

/** How close (blocks) a colliders' walk node must stand to a drawn route node's floor to be the same floor: a step. */
const BLAME_SAME_FLOOR = 9 / 16;
/** How far round the placed model the MODEL route flood (`DrawnWalkWorld`) walks the ground (blocks). */
const WALK_FLOOD_MARGIN = 6;

/**
 * Where a drawn route to one of `goals` (each a spot the colliders' walk did not reach) first leaves the colliders'
 * walk `reached` from `from`: the two route nodes either side of the break, the floor the colliders stand there and
 * the blocks of that column, or undefined when no drawn route leaves it (A-20's attribution, and
 * `door-approach-on-foot`'s).
 */
export function colliderBlame(real: SimEngine, drawn: SimEngine, dim: string, from: Vec3, goals: readonly Vec3[], reached: readonly WalkNode[]): string | undefined {
  return colliderBreak(real, drawn, dim, from, goals, reached)?.text;
}

/** `colliderBlame`'s finding with the two drawn route nodes either side of the break (`a` the colliders' too, `b` not). */
export function colliderBreak(real: SimEngine, drawn: SimEngine, dim: string, from: Vec3, goals: readonly Vec3[], reached: readonly WalkNode[]): { a: WalkNode; b: WalkNode; text: string } | undefined {
  for (const g of goals) {
    const route = walkRoute(drawn, dim, from, g);
    if (!route) continue;
    // A node is the colliders' too when their flood stands in its column within a step of its floor.
    const i = route.findIndex(n => !reached.some(r => r.x === n.x && r.z === n.z && Math.abs(r.y - n.y) < BLAME_SAME_FLOOR));
    if (i <= 0) continue;
    const a = route[i - 1]!, b = route[i]!, w = real.dimension(dim);
    const at = (n: WalkNode): string => `${n.px.toFixed(2)},${n.y.toFixed(3)},${n.pz.toFixed(2)}`;
    const ours = floorBelow(real, dim, b.px, b.y + 1.3, b.pz, 3);
    const cells: string[] = [];
    for (let y = Math.floor(b.y) - 1; y <= Math.floor(b.y) + 2; y++) {
      const pm = w.palette.get(w.rawId(b.x, y, b.z));
      if (pm.typeId !== 'minecraft:air') cells.push(`${b.x},${y},${b.z} ${pm.typeId.replace(/^[a-z0-9_]+:/, '')}${Object.keys(pm.states).length ? JSON.stringify(pm.states) : ''}`);
    }
    return { a, b, text: `the drawn route leaves the colliders' walk from ${at(a)} to ${at(b)}: the colliders stand ${ours === undefined ? 'nothing within 3' : `at ${ours.toFixed(3)}`} there; blocks ${cells.join('; ') || 'none'}` };
  }
  return undefined;
}

/**
 * One side of a doorway as `doorSideOnFoot` reads it: the centres of the leaf's closed columns at the doorway's floor
 * (`floorY`), the walk's normal `n` (`doorwayGeometry`), which side (`-1` / `1`, as the doorway lines name them) and the
 * distance scale `k` (max(1, size factor)).
 */
export interface DoorwaySide { columns: readonly Vec3[]; n: { x: number; z: number }; side: -1 | 1; floorY: number; k: number }

/** Whether a side is walked to over the model's drawn geometry and over the pack's colliders, and where they part. */
export interface DoorSideOnFoot { drawn: boolean; colliders: boolean; blame?: string; breakAt?: WalkNode }

/**
 * The spots in front of a doorway's leaf on one side, in `engine`'s world: per closed column, `LINE_OUT` in to
 * `LINE_MIN_OUT` (x k) out along the normal in quarter blocks - where the doorway lines start - each at the floor
 * under it within a jump of the doorway's floor, where the player's box stands free.
 */
function doorwaySideSpots(engine: SimEngine, dim: string, d: DoorwaySide): Vec3[] {
  const out: Vec3[] = [];
  for (const c of d.columns) {
    for (let o = LINE_OUT * d.k; o >= LINE_MIN_OUT * d.k - 1e-9; o -= 0.25) {
      const x = c.x + d.n.x * d.side * o, z = c.z + d.n.z * d.side * o;
      const y = floorBelow(engine, dim, x, d.floorY + JUMP_RISE_BLOCKS * d.k, z, 2 * JUMP_RISE_BLOCKS * d.k);
      if (y === undefined || Math.abs(y - d.floorY) > JUMP_RISE_BLOCKS * d.k) continue;
      if (engine.dimension(dim).withAllLoaded(() => standsAt(engine, dim, { x, y, z }))) out.push({ x, y, z });
    }
  }
  return out;
}

/** How far (blocks) a doorway's approach spot may sit over or under the doorway's floor: a jump (the lines' start rule). */
const JUMP_RISE_BLOCKS = 1.25;

/** Whether a walk flood stands in a spot's own column within a step of its floor (not a neighbour's: `walkReaches` is laxer). */
const floodStandsAt = (nodes: readonly WalkNode[], g: Vec3): boolean =>
  nodes.some(n => n.x === Math.floor(g.x) && n.z === Math.floor(g.z) && Math.abs(n.y - g.y) <= STEP_HEIGHT + 1e-6);

/**
 * A doorway side ON FOOT from `from` (`door-approach-on-foot`, PROC-20): does a walk over what the MODEL draws reach a
 * spot in front of its leaf (`drawn`), and does the walk over the pack's colliders (`colliders`)? Both from floods
 * made once per scenario (`walkFlood`). A side the model lets a child walk to and the colliders do not is the pack's,
 * with `blame` naming where the drawn route leaves the colliders' walk. The doorway lines cannot see this: they START
 * on the landing (11388's Doors 4/6, Pixel round 25d: OK through the leaf, unreachable up its own steps).
 */
export function doorSideOnFoot(real: SimEngine, drawn: SimEngine, dim: string, from: Vec3, floods: { real: readonly WalkNode[]; drawn: readonly WalkNode[] }, d: DoorwaySide): DoorSideOnFoot {
  const drawnGoals = doorwaySideSpots(drawn, dim, d).filter(g => floodStandsAt(floods.drawn, g));
  if (!drawnGoals.length) return { drawn: false, colliders: doorwaySideSpots(real, dim, d).some(g => floodStandsAt(floods.real, g)) };
  if (doorwaySideSpots(real, dim, d).some(g => floodStandsAt(floods.real, g))) return { drawn: true, colliders: true };
  const cut = colliderBreak(real, drawn, dim, from, drawnGoals, floods.real);
  return { drawn: true, colliders: false, ...(cut ? { blame: cut.text, breakAt: cut.b } : {}) };
}

/**
 * The drawn cubes widened horizontally by `slack` (`COLLIDER_SLACK`; a turned cube to its corner box). The colliders
 * stand for the drawn geometry as supersets up to that slack, so a walk the model leaves only by less than it is the
 * MODEL's to deny, as a doorway stop and a tap spot already are (`colliderIsModels`, `outOfReachByModel`).
 * TODO(slack-phantom-footing): the widening also widens TOPS, into cells the colliders leave empty (they stand only
 * where geometry is): 910032 Door 4's widened world reached its - side over a floor plate's top widened into an empty
 * cell (gate-k, 2026-11-25). Stopping the widening at the cube's own cell faces was tried and refused: the same cut
 * removed the 0.45 step the 25d sheet fixture's widened flood climbs, and read the device-confirmed sheet as tight.
 */
export function slackDrawn(boxes: readonly DrawnBox[], slack = COLLIDER_SLACK): DrawnBox[] {
  return boxes.map(d => ({ box: { ...d.box, x0: d.box.x0 - slack, x1: d.box.x1 + slack, z0: d.box.z0 - slack, z1: d.box.z1 + slack }, glass: d.glass }));
}

/**
 * Whether a walk node stands within the colliders' slack of drawn geometry it cannot step onto: the player's box there,
 * widened by `COLLIDER_SLACK` across and `LANE_HEADROOM` over the head, from just over its feet, meets a drawn cube
 * (`obstacleIn`) whose top is more than a step (x k) over the node's floor. A collider may stand on such a spot, so a
 * drawn route that leaves the colliders' walk there squeezes past the model's own geometry (`judgeDoorSide` tight).
 * gate-k (2026-11-25): 910032 Door 4's - side - its drawn route steps into a pocket 0.025 past a bench's end (the bench's
 * collider band fills its cell), and the widened world still reached the side over a floor plate's top widened into a
 * cell the colliders leave empty (TODO(slack-phantom-footing)).
 */
export function routeSqueezedAt(drawn: SimEngine, dim: string, n: WalkNode, k: number): boolean {
  const w = drawn.dimension(dim) as unknown as { obstacleIn?: (box: Box, minTop: number) => boolean };
  if (!w.obstacleIn) throw new Error('routeSqueezedAt: the drawn world must answer obstacleIn (DrawnWalkWorld)');
  const half = PLAYER_WIDTH / 2 + COLLIDER_SLACK;
  return w.obstacleIn({ x0: n.px - half, x1: n.px + half, y0: n.y + 1e-3, y1: n.y + PLAYER_HEIGHT + LANE_HEADROOM, z0: n.pz - half, z1: n.pz + half }, n.y + STEP_HEIGHT * k);
}

/**
 * A doorway side's landing frame: `at(l, o)` is the point `l` across the doorway (the leaf's columns' own lateral
 * coordinate) and `o` out of the leaf along its normal on that side; `l0..l1` spans the columns and half a block (x k)
 * either side; `inward` points at the leaf (`doorLanesOnFoot`).
 */
function landingFrame(d: DoorwaySide): { l0: number; l1: number; base: number; inward: { x: number; z: number }; at: (l: number, o: number) => { x: number; z: number } } {
  const lat = { x: -d.n.z, z: d.n.x }, out = { x: d.n.x * d.side, z: d.n.z * d.side };
  const lats = d.columns.map(c => c.x * lat.x + c.z * lat.z);
  const centre = d.columns[0]!, base = centre.x * lat.x + centre.z * lat.z;
  return {
    l0: Math.min(...lats) - 0.5 * d.k, l1: Math.max(...lats) + 0.5 * d.k, base, inward: { x: -out.x, z: -out.z },
    at: (l, o) => ({ x: centre.x + lat.x * (l - base) + out.x * o, z: centre.z + lat.z * (l - base) + out.z * o }),
  };
}

/** The drawn worlds `judgeDoorSide` reads: the model as drawn, and widened by the colliders' slack (flood footing, and every top). */
export interface DoorSideWorlds { drawn: SimEngine; drawnSlack: SimEngine; anyTop: SimEngine }

/**
 * One doorway side, judged as `doorwayOnFoot` does (PROC-20):
 * - the flood over the model AS DRAWN (`doorSideOnFoot`): no drawn walk is the model's;
 * - a drawn walk the colliders' flood misses is the pack's - unless the flood over the model widened by the colliders'
 *   slack misses it too (`tight`): the model's own route squeezes past its geometry by less than a collider may stand
 *   off it. 42670's Garage door 1 (+ side): the drawn route passed a planter and its lamp post 0.03 block clear, beside
 *   the post's quarter-block collider band;
 * - only where both floods reach the side, the straight lanes (`doorLanesOnFoot`) over the model as drawn, every top
 *   footing. The lanes are NOT widened: tried, it dropped the lanes that pass and kept two that wander along a wall
 *   (76457 Door 2, + side at turn 90: 6 of 9 lanes -> 0 of 2), and widened by 0.2 the 25d sheet read as the model's. A side the model's own flood never
 *   reaches is not judged by its lanes: 42670's Door 3 (A-20's threshold stair, 3.4 blocks up) read "no drawn walk",
 *   yet its lanes climbed diced tread tops and were judged against the colliders. A lane counts only where its drawn
 *   walk keeps `COLLIDER_SLACK` clear of every drawn cube it cannot climb (`LaneOptions.clearance`): gate-k's 76269
 *   Door 3 lanes passed 0.08 under a hanging glass piece and 6194 Door 1's arrived only by sliding along a facade.
 * The widening is applied only where it excuses: the drawn flood that GATES the lanes stays exact, or the 25d 11388
 * pack's sheet (Doors 4/6, device-confirmed) reads as the model's (a 0.2 widening already closes its drawn flood).
 * The widened world finds footing the colliders never give (TODO(slack-phantom-footing)), so a side is also tight
 * where the drawn route leaves the colliders' walk at a spot within their slack of the model's own geometry
 * (`routeSqueezedAt`, the break node `colliderBreak` names): 910032 Door 4's - side, 0.025 past a bench's end.
 */
export function judgeDoorSide(real: SimEngine, worlds: DoorSideWorlds, dim: string, from: Vec3, floods: { real: readonly WalkNode[]; drawn: readonly WalkNode[]; drawnSlack: readonly WalkNode[] }, d: DoorwaySide): { side: DoorSideOnFoot; lanes?: DoorLanes; tight?: boolean } {
  const side = doorSideOnFoot(real, worlds.drawn, dim, from, floods, d);
  if (!side.drawn) return { side };
  if (!side.colliders) return { side, tight: (side.breakAt !== undefined && routeSqueezedAt(worlds.anyTop, dim, side.breakAt, d.k)) || !doorSideOnFoot(real, worlds.drawnSlack, dim, from, { real: floods.real, drawn: floods.drawnSlack }, d).drawn };
  return { side, lanes: doorLanesOnFoot(real, worlds.anyTop, dim, floods, d, { clearance: COLLIDER_SLACK, headroom: LANE_HEADROOM }) };
}

/** How far out (blocks at 100 %, x k) a straight lane to a doorway starts: where a child lines up on the door and pushes forward. */
export const DOOR_LANE_OUT = 6;
/** The lanes' spacing across a doorway (blocks at 100 %, x k): the leaf's columns and half a block either side. */
const DOOR_LANE_STEP = 0.1;
/**
 * How far (blocks at 100 %, x k) short of its landing spot a lane may stop and still have arrived. The landing is
 * the drawn spot nearest the leaf, from `LINE_MIN_OUT` out of the leaf's column centre - the face of its closed
 * cells - and the player's centre stops half its width (0.3) short of that face, plus the colliders' slack: at 0.25
 * the rebuilt 11388 Door 6 read as unreached while the per-tick walk stood on its sill (gate-j, `_walk_line.ts`).
 */
const DOOR_LANE_ARRIVE = 0.45;
/**
 * One straight lane toward a doorway side: where it starts, its landing spot, whether the colliders let a child walk
 * it, and whether the model's own walk only arrives brushing a part it cannot climb (`squeezed`, `LaneOptions`).
 */
export interface DoorLane { lateral: number; start: Vec3; goal: Vec3; colliders: boolean; stop: Vec3; squeezed?: boolean }
/**
 * A doorway side's straight lanes (`doorLanesOnFoot`): `drawn` counts the lanes the MODEL lets a child walk straight
 * from their start with room to spare, `squeezed` those its walk arrives on only by brushing a drawn cube it cannot
 * climb (`LaneOptions`), and `colliders` the lanes of either kind the colliders let a child walk. A side is the pack's
 * only when it has a lane with room (`drawn`) and the colliders pass none: a squeezed lane never fails a side, and
 * one the colliders pass still clears it (6194 Door 2's + side: its 6 passing lanes brush a post).
 */
export interface DoorLanes { drawn: number; colliders: number; squeezed: number; lanes: DoorLane[] }
/**
 * `doorLanesOnFoot`'s options. A lane has room only where its drawn walk, on the ground and more than
 * `LANE_CLEAR_REACH` short of the landing, keeps `clearance` (blocks) sideways and `headroom` over the head clear of
 * every drawn cube whose top is over a jump above its feet. The colliders stand for the drawn geometry as supersets up
 * to `COLLIDER_SLACK` across and a sixteenth up or down (`LANE_HEADROOM`), so a walk the model leaves closer than that
 * is the model's to deny, as a squeezed flood route is (`judgeDoorSide` tight). gate-k (2026-11-25): 76269 Door 3's
 * every lane passed 0.08 under a hanging glass piece and 0.01 beside a glass stand; 6194 Door 1's (a diagonal door at
 * a building's corner) ran into the facade and arrived only by sliding along it. The drawn world must answer
 * `obstacleIn` (`DrawnWalkWorld`). `headroom` defaults to `clearance`.
 */
export interface LaneOptions { clearance?: number; headroom?: number }
/**
 * The head clearance a lane needs over the model (blocks): a floor's collider top rounds up a sixteenth and a
 * ceiling's bottom down one. A quarter block (the sideways slack) was tried and refused: 11388's arcade ceiling over
 * its steps sits closer than that over every lane, and the 25d sheet (device-confirmed) read as the model's.
 */
export const LANE_HEADROOM = 2 / 16;
/**
 * How far (blocks at 100 %, x k) short of its landing a lane's walk is no longer held to `LaneOptions.clearance`: the
 * landing sits half a block out of the leaf's closed cells, and the leaf, its frame and a porch's sides stand that
 * close by design.
 */
const LANE_CLEAR_REACH = 1;

/**
 * A child pushing the stick straight along `dir` from `start` over `world` (the integrator, `tickPlayer`: auto-jump on,
 * Jump pressed whenever the move is blocked), until it ARRIVES at `goal` - within `DOOR_LANE_ARRIVE` x k along the
 * lane and a step of its floor - or stalls. The same walk over the drawn world and over the colliders.
 */
function walkLane(world: SolidQuery, start: Vec3, goal: Vec3, dir: { x: number; z: number }, k: number, brushes?: (s: PlayerState) => boolean): { ok: boolean; s: PlayerState; squeezed: boolean } {
  let last: PlayerState | undefined, squeezed = false;
  // The push as given first, then a fraction of a degree either side of it (`LANE_HEADING_DEG`).
  for (const deg of [0, LANE_HEADING_DEG, -LANE_HEADING_DEG]) {
    const r = walkLaneHeading(world, start, goal, dir, deg * Math.PI / 180, k, brushes);
    if (r.ok && !r.brushed) return { ok: true, s: r.s, squeezed: false };
    squeezed ||= r.ok;
    last ??= r.s;
  }
  return { ok: false, s: last!, squeezed };
}

/**
 * One `walkLane` push, the stick turned `turn` radians off the lane's axis (`dir`); arrival is still judged along `dir`.
 * `brushed`: `brushes` held on a grounded tick more than `LANE_CLEAR_REACH` short of the landing (`LaneOptions`).
 */
function walkLaneHeading(world: SolidQuery, start: Vec3, goal: Vec3, dir: { x: number; z: number }, turn: number, k: number, brushes?: (s: PlayerState) => boolean): { ok: boolean; s: PlayerState; brushed: boolean } {
  const along = (p: { x: number; z: number }): number => (p.x - goal.x) * dir.x + (p.z - goal.z) * dir.z;
  const c = Math.cos(turn), sn = Math.sin(turn);
  const move = { x: dir.x * c - dir.z * sn, z: dir.x * sn + dir.z * c };
  let s: PlayerState = { ...start, vx: 0, vy: 0, vz: 0, onGround: true, sneaking: false, tick: 0 };
  let jump = false, best = -Infinity, stall = 0, brushed = false;
  for (let t = 0; t < DOOR_LANE_OUT * k * 12 + LANE_STALL_TICKS + 20; t++) {
    const r: TickResult = tickPlayer(world, s, { move, jump, sneak: false, autoJump: true, facing: move });
    s = r.state;
    jump = (r.collided.x || r.collided.z) && s.onGround;
    const a = along(s);
    if (a >= -DOOR_LANE_ARRIVE * k && s.onGround && Math.abs(s.y - goal.y) <= STEP_HEIGHT * k + 1e-6) return { ok: true, s, brushed };
    if (brushes && !brushed && s.onGround && a < -LANE_CLEAR_REACH * k && brushes(s)) brushed = true;
    if (a > best + 1e-3) { best = a; stall = 0; } else if (++stall > LANE_STALL_TICKS) break;
  }
  return { ok: false, s, brushed };
}

/**
 * How far (degrees) off a lane's axis `walkLane` also pushes. A child's "straight" push is never exactly along a world
 * axis, and against a face the off-axis part SLIDES the body along it: a lane stopped dead by a collider a fraction of a
 * block into the player's box gets past it on the device. Pixel round 2026-11-25e (gate-j pack): 11388 Doors 4/6's lane
 * z origin+6.6, stopped for good at the arcade column's head band by an exactly axis-aligned walk, reached the sill on
 * the phone with the joystick held forward 8 s; 0.5-0.7 degrees reproduce the device's end (on the sill, Position z
 * 6006), and no heading within a degree reaches the 25d pack's sill, which the phone could not walk onto either.
 */
export const LANE_HEADING_DEG = 1;
/**
 * Ticks a lane walk may go without getting closer before it is called stopped: the slide off a face at
 * `LANE_HEADING_DEG` gains 0.075 block a second sideways, and the device rounds hold the stick 7-8 s (25d, 25e).
 */
const LANE_STALL_TICKS = 100;

/**
 * The device's walk to a doorway (Pixel round 25d, 11388 Doors 4/6): a child lines up on the door from `DOOR_LANE_OUT`
 * blocks out and pushes straight toward it, auto-jump on and Jump pressed when blocked. Per lane across the leaf's
 * columns (every `DOOR_LANE_STEP`), the landing spot is the drawn standing spot nearest the leaf (`LINE_MIN_OUT` to
 * `LINE_OUT` out, within a jump of the doorway's floor) and the start the floor `DOOR_LANE_OUT` out, no higher than
 * the landing, that both floods reach from the ground. A lane is the MODEL's when the same straight walk over the drawn
 * world (`drawn`, which must answer `solidsNear`: `DrawnWalkWorld`) arrives - with `options.clearance`, without brushing
 * what it cannot climb (`LaneOptions`) - and it is then walked over the colliders. A side whose drawn lanes ALL stop
 * over the colliders is the pack's: the planner's flood (`doorSideOnFoot`) may still find a zig-zag the device's
 * straight walk never takes.
 */
export function doorLanesOnFoot(real: SimEngine, drawn: SimEngine, dim: string, floods: { real: readonly WalkNode[]; drawn: readonly WalkNode[] }, d: DoorwaySide, options: LaneOptions = {}): DoorLanes {
  const frame = landingFrame(d), { base, inward } = frame;
  const lanes: DoorLane[] = [];
  let drawnLanes = 0, squeezed = 0;
  const w = real.dimension(dim), dw = drawn.dimension(dim) as unknown as SolidQuery & { obstacleIn?: (box: Box, minTop: number) => boolean };
  const clear = options.clearance ?? 0, head = options.headroom ?? clear;
  if ((clear > 0 || head > 0) && !dw.obstacleIn) throw new Error('doorLanesOnFoot: a clearance needs a drawn world that answers obstacleIn (DrawnWalkWorld)');
  // The player's box widened by the clearance sideways and the headroom over the head, from just over its feet: a drawn
  // cube in it whose top is over a jump above the feet is a wall or a hanging part the walk brushes (`LaneOptions`).
  const half = PLAYER_WIDTH / 2 + clear;
  const brushes = clear > 0 || head > 0 ? (s: PlayerState): boolean => dw.obstacleIn!({ x0: s.x - half, x1: s.x + half, y0: s.y + 1e-3, y1: s.y + PLAYER_HEIGHT + head, z0: s.z - half, z1: s.z + half }, s.y + JUMP_RISE_BLOCKS * d.k) : undefined;
  for (let l = frame.l0; l <= frame.l1 + 1e-9; l += DOOR_LANE_STEP * d.k) {
    const at = (o: number) => frame.at(l, o);
    // The landing spot: the drawn standing spot nearest the leaf, within a jump of the doorway's floor.
    let goal: Vec3 | undefined;
    for (let o = LINE_MIN_OUT * d.k; o <= LINE_OUT * d.k + 1e-9 && !goal; o += 0.25 * d.k) {
      const q = at(o), y = floorBelow(drawn, dim, q.x, d.floorY + JUMP_RISE_BLOCKS * d.k, q.z, 2 * JUMP_RISE_BLOCKS * d.k);
      if (y !== undefined && Math.abs(y - d.floorY) <= JUMP_RISE_BLOCKS * d.k && standsAt(drawn, dim, { ...q, y })) goal = { ...q, y };
    }
    if (!goal) continue;
    // The start: the floor `DOOR_LANE_OUT` out, at or under the landing (the ground a child comes from), in each world.
    const p = at(DOOR_LANE_OUT * d.k);
    const drawnY = floorBelow(drawn, dim, p.x, goal.y + 0.05, p.z, 4 * d.k), realY = floorBelow(real, dim, p.x, goal.y + 0.05, p.z, 4 * d.k);
    if (drawnY === undefined || realY === undefined) continue;
    const startDrawn = { ...p, y: drawnY }, start = { ...p, y: realY };
    if (!standsAt(drawn, dim, startDrawn) || !floodStandsAt(floods.drawn, startDrawn)) continue;
    // A start the colliders' walk never reaches is the flood check's finding, not this lane's.
    if (!w.withAllLoaded(() => standsAt(real, dim, start)) || !floodStandsAt(floods.real, start)) continue;
    const model = walkLane(dw, startDrawn, goal, inward, d.k, brushes);
    if (!model.ok && !model.squeezed) continue;
    if (model.ok) drawnLanes++; else squeezed++;
    const walked = w.withAllLoaded(() => walkLane(w as unknown as SolidQuery, start, goal!, inward, d.k));
    lanes.push({ lateral: Math.round((l - base) * 100) / 100, start, goal, colliders: walked.ok, stop: { x: walked.s.x, y: walked.s.y, z: walked.s.z }, ...(model.ok ? {} : { squeezed: true }) });
  }
  return { drawn: drawnLanes, colliders: lanes.filter(x => x.colliders).length, squeezed, lanes };
}

/** The largest placed size (percent) `doorwayOnFoot` floods: a flood of the whole model is bounded at 100 %. */
// TODO(door-on-foot-sizes): not judged above 100 % (checked 2026-11-25). The question it asks - does the pack serve a
// walk the MODEL draws? - has no drawn reference there: the model's own steps scale with the wand (a 0.3-block step is
// a 1.2-block wall at 400 %, past the player's jump), so above 100 % the drawn flood reaches almost nothing, while the
// pack's planned treads and carved colliders add routes the drawn model never had (SCALE-06); the reference at those
// sizes is the tread plan's own reach, which `_walk_line.ts` and the planner's reach gates already judge. The flood's
// node cap (`WALK_MAX_NODES` 40,000 over a model 4 x as long and wide) also cuts large models short. A device-proven
// per-size reference (a route a phone walked at 200-400 %) is what would make it honest.
const DOOR_ON_FOOT_MAX_SIZE = 100;

/** How short of the aim another part's pick box may start and still be behind the target (the aim lies ON its box). */
const OTHER_PART_EPSILON = 1e-3;

/** The lattice step (blocks) `outOfReachByModel` stands the child on, across the reach round a part. */
export const MODEL_REACH_STEP = 0.25;

/**
 * Why no child could tap `part` whatever the pack's colliders did, judged over what the MODEL draws: every standing
 * spot within tap reach - a lattice over the reach round the part's pick boxes, on every drawn opaque top and the
 * ground the model stands on, with a player's box free of drawn opaque geometry - either has its eye out of reach of
 * the nearest pick box or something between the eye and it: an opaque static drawn cube, or ANOTHER moving part's
 * pick box (a tap is picked by hit box: it takes that part). Returns the reason, or undefined when some spot sees the part in reach: the
 * pack then denies a spot the model offers, its own fault (`tap-target-reachable` stands).
 *
 * The census case (2026-11-07): two recon_v3 brick-tub reconstructions stack 9-11 windows in one column, a block
 * apart (5482's Windows 1-11, 5508's 5-13): the upper ones hang over no floor, and from the floors in reach of them
 * the windows below stand in the line.
 */
export function outOfReachByModel(ctx: StepContext, part: SimEntity, statics: readonly DrawnBox[], parts: readonly SimEntity[]): string | undefined {
  const boxes = pickBoxes(part);
  if (!boxes.length) return undefined;
  const reach = quirkValue('tap-is-hit', 'reachBlocks') - 0.5;
  const lo = { x: Math.min(...boxes.map(b => b.x0)) - reach, y: Math.min(...boxes.map(b => b.y0)) - reach - PLAYER_EYE_HEIGHT, z: Math.min(...boxes.map(b => b.z0)) - reach };
  const hi = { x: Math.max(...boxes.map(b => b.x1)) + reach, y: Math.max(...boxes.map(b => b.y1)) + reach, z: Math.max(...boxes.map(b => b.z1)) + reach };
  const near = (b: DrawnBox['box']): boolean => b.x1 > lo.x && b.x0 < hi.x && b.y1 > lo.y && b.y0 < hi.y && b.z1 > lo.z && b.z0 < hi.z;
  const opaque = statics.filter(d => !d.glass && near(d.box));
  // Another moving part takes a tap aimed through its PICK box (the tap is picked by hit box, glass or not).
  const others = parts.filter(e => e !== part && e.valid).flatMap(e => pickBoxes(e)).filter(near);
  const placed = placedOf(ctx), ground = placed.from.y;
  // A collider's top is laid in sixteenths of a 100 percent block (`lo`/`hi`) and the re-lay rounds a non-whole size
  // further: at a size the pack's floor may sit this far under the drawn top, so a spot within reach of the part by
  // less than that is the model's to deny (as `COLLIDER_SLACK` is across). 5482's Window 3 at 400 percent (census
  // 2026-11-16): 4.47 from its pane on the drawn floor, 4.72 on the collider a quarter block under it.
  const f = (placed.sizePct ?? 100) / 100, sink = Math.max(1, f) / 16 + relayRounding(f);
  const blocks = (eye: Vec3, aim: Vec3): boolean => {
    const d = { x: aim.x - eye.x, y: aim.y - eye.y, z: aim.z - eye.z }, len = Math.hypot(d.x, d.y, d.z);
    if (len <= SIGHT_MARGIN) return false;
    const u = { x: d.x / len, y: d.y / len, z: d.z / len }, max = len - SIGHT_MARGIN;
    const hit = (b: DrawnBox): boolean => b.solid ? rayParallelepiped([eye.x, eye.y, eye.z], [u.x, u.y, u.z], b.solid, max) !== undefined : rayBox(eye, u, b.box, max) !== undefined;
    // `SIGHT_MARGIN` spares the target's own frame, which is drawn geometry. Another moving part's pick box is not:
    // the pick takes the first box the ray enters, up to the aim itself (5482's stacked windows, census 2026-11-16:
    // Window 11's box sat 0.05 over Window 10's and every tap from the one floor in reach entered it in the last
    // half block, so the device picks Window 11; skipping that half block called Window 10 the pack's to serve).
    return opaque.some(hit) || others.some(b => rayBox(eye, u, b, len - OTHER_PART_EPSILON) !== undefined);
  };
  let floors = 0, inReach = 0;
  for (let x = lo.x; x <= hi.x + 1e-9; x += MODEL_REACH_STEP) for (let z = lo.z; z <= hi.z + 1e-9; z += MODEL_REACH_STEP) {
    const tops = new Set<number>([ground]);
    for (const d of opaque) { const t = drawnTopOver(d, x - 0.3, x + 0.3, z - 0.3, z + 0.3); if (t !== undefined && t >= lo.y && t <= hi.y) tops.add(t); }
    for (const t of tops) {
      // The player's box with the colliders' superset slack round it: a spot the drawn cubes leave free only by less
      // than a collider's slack is the model's to deny, as a doorway stop is (`COLLIDER_SLACK`, `modelsObstacle`).
      const g = COLLIDER_SLACK;
      const body = { x0: x - 0.3 - g, x1: x + 0.3 + g, y0: t + 0.01, y1: t + PLAYER_HEIGHT, z0: z - 0.3 - g, z1: z + 0.3 + g };
      if (opaque.some(d => drawnReaches(d, body, 0.001))) continue;
      floors++;
      const eye = { x, y: t + PLAYER_EYE_HEIGHT, z };
      // The finger lands on the nearest pick box, inside it (as `nearPickPoint` aims).
      for (const b of boxes) {
        const aim = { x: Math.max(b.x0, Math.min(eye.x, b.x1)), y: Math.max(b.y0, Math.min(eye.y, b.y1)), z: Math.max(b.z0, Math.min(eye.z, b.z1)) };
        if (Math.hypot(aim.x - eye.x, aim.y - eye.y, aim.z - eye.z) > reach) continue;
        // ... and still within reach from the eye `sink` lower, where the pack's floor may stand it.
        const low = eye.y - sink, aimLow = Math.max(b.y0, Math.min(low, b.y1));
        if (Math.hypot(aim.x - eye.x, aimLow - low, aim.z - eye.z) > reach) continue;
        inReach++;
        if (!blocks(eye, aim)) return undefined;
      }
    }
  }
  return inReach
    ? `from all ${inReach} spots on a floor the model draws within reach of it, the model's own geometry or another moving part stands between the eye and it`
    : `no floor the model draws puts the eye within reach of it (${floors} floors searched round it)`;
}

/** A placed model's footing (`engine/model-grounding.ts`, the ONE rule the export's `hangingPartsWarning` uses too). */
export type { GroundedVerdict };

/**
 * Whether a placed model stands on the ground or hangs over it on thin parts (`model-grounded`, PROC-20): the engine's
 * `groundedVerdict` over the drawn boxes (blocks, world frame) from `groundY`, at the size factor `f`.
 */
export function groundedVerdict(boxes: readonly DrawnBox[], groundY: number, f: number): GroundedVerdict {
  return modelGroundedVerdict(boxes.map(d => d.box), groundY, f);
}

/** The Overworld build height the wand allows, blocks (-64..319). */
const WORLD_HEIGHT_BLOCKS = 384;

/** What child play builds: `quick` (short drives and lives), `shots` (pictures), `sizes` (the wand sizes placed; default 100 and 150). */
export interface ChildPlayOptions { quick?: boolean; shots?: boolean; sizes?: readonly number[] }

/** The wand sizes child play places at by default (COL-01 / SCALE-05 ask 300 and 400 too: `--sizes=100,150,200,300,400`). */
export const CHILD_PLAY_SIZES: readonly number[] = [100, 150];

/** The child-play scenarios for one pack. */
export function childPlayScenarios(pack: CraftmaticPack, options: ChildPlayOptions = {}): Scenario[] {
  const out: Scenario[] = [];
  const variants: Array<[number, 0 | 90]> = [];
  // 100 % always; another size only where the pack's blocks resize and the wand offers it.
  for (const size of options.sizes ?? CHILD_PLAY_SIZES) {
    if (size !== 100 && !(pack.placement.resizable && pack.placement.sizes.includes(size))) continue;
    variants.push([size, 0], [size, 90]);
  }
  const common = { allowLines: [...CRAFTMATIC_ALLOWED_LINES], yieldingLines: [...CRAFTMATIC_YIELDING_LINES] };
  const partVehicles = partVehicleTypes(pack);
  const slideVehicles = scriptedVehicleTypes(pack).filter(t => t.slides.length);
  for (const [size, rot] of variants) {
    const steps: Step[] = [{ kind: 'place', size, rotation: rot }, { kind: 'wait', ticks: 40 }, { kind: 'modelGrounded' }];
    if (pack.interactives?.items.length) steps.push({ kind: 'doorwayOnFoot' }, { kind: 'tapInteractives' }, { kind: 'doorwayLines' });
    // A vehicle's own doors, lids and cupboards (vehicle-parts.ts, A-02): opened on the parked vehicle at this size and turn.
    if (partVehicles.length) steps.push({ kind: 'vehicleParts' });
    // A vehicle's slides: ridden from a tap while it is parked at this size and turn (A-02).
    if (slideVehicles.length) steps.push({ kind: 'vehicleSlides' });
    steps.push({ kind: 'undo' });
    out.push({ name: `place-${size}-${rot}`, description: `Place at ${size} percent, turn ${rot}; tap every moving part; walk every doorway; Undo.`, steps, ...common });
  }
  const play: Step[] = [{ kind: 'place', size: 100, rotation: 0 }, { kind: 'wait', ticks: 40 }];
  if (options.shots) play.push({ kind: 'snapshot', name: 'placed' });
  for (const r of pack.rides?.rides ?? []) {
    // A vehicle's slide has no placed seat: the `vehicleSlides` step rides it from a tap on the parked vehicle.
    if (r.onVehicle) continue;
    if (r.kind === 'slide') play.push({ kind: 'rideSlide', index: r.index, board: 'tap' });
    if (r.kind === 'lift') play.push({ kind: 'rideLift', index: r.index, trips: 3 });
  }
  for (const r of pack.funfair?.rides ?? []) play.push({ kind: 'rideFunfair', index: r.index, riders: 2 });
  // A flyer's cloud is a vehicle type too, but none is placed: it is SUMMONED by a tap, and `flyMount` flies it.
  const summoned = new Set(pack.flyers.map(f => f.cloudType));
  for (const t of pack.vehicleTypes) if (!summoned.has(t)) play.push({ kind: 'driveVehicle', type: t, ticks: options.quick ? 200 : 600 });
  if (pack.flyers.length) play.push({ kind: 'flyMount' });
  play.push({ kind: 'figuresLive', ticks: options.quick ? 1200 : FIGURE_LIFE_TICKS });
  if (options.shots) play.push({ kind: 'snapshot', name: 'figures-lived' });
  play.push({ kind: 'visitSeatedFigures' }, { kind: 'undo' });
  out.push({ name: 'play-100-0', description: 'Ride every ride by a tap, drive every vehicle 30 s, fly the mount, let the figures live 5 minutes, visit the seated ones, Undo.', steps: play, ...common });
  // A drop tower or sky swing at every wand size placed, with two riders each on a seat of their own (BIZ-20: every
  // length of the ride scales with the size and no time does).
  if (pack.funfair?.rides.length) {
    for (const [size, rot] of variants) {
      // The wand refuses a build taller than the world (384 blocks, -64..319): a tower of 100 blocks has no 400 percent.
      if (rot !== 0 || pack.placement.height * size / 100 > WORLD_HEIGHT_BLOCKS) continue;
      out.push({ name: `funfair-${size}`, description: `Place at ${size} percent; ride every drop tower and sky swing with two riders by a tap; Undo.`, steps: [{ kind: 'place', size, rotation: 0 }, { kind: 'wait', ticks: 40 }, ...pack.funfair.rides.map(r => ({ kind: 'rideFunfair', index: r.index, riders: 2 }) as Step), { kind: 'undo' }], ...common });
    }
  }
  // Every rideable's seat at every wand step (25-400 %), from the JSON: the fault grows with the size
  // (76286's rider was inside the hull's envelope at 150 % and six blocks over it at 200 %, Saga 30k),
  // so the sizes a scenario places at cannot stand for the rest.
  out.push({ name: 'seats-every-size', description: 'Every rideable seat, as the device realises it, in or on the drawn vehicle at every wand size (SEAT-01).', steps: [{ kind: 'seatsEverySize' }], ...common });
  // A Survival child taps every chair, bench, bed and figure seat where the model draws it (SEAT-04, Pixel round 28a).
  if (pack.sceneSeatTypes.length) out.push({ name: 'tap-seats-100', description: 'Place at 100 percent; tap every furniture seat where it is drawn, from where a child stands within Survival reach: the tap boards it (SEAT-04); Undo.', steps: [{ kind: 'place', size: 100, rotation: 0 }, { kind: 'wait', ticks: 40 }, { kind: 'tapSeats' }, { kind: 'undo' }], ...common });
  return out;
}

/** Read a pack and build its child-play scenarios with their handlers (undefined for a non-craftmatic pack). */
export function childPlay(addon: Addon, options: ChildPlayOptions = {}): { pack: CraftmaticPack; scenarios: Scenario[]; handlers: Record<string, StepHandler> } | undefined {
  const pack = readCraftmaticPack(addon);
  if (!pack) return undefined;
  return { pack, scenarios: childPlayScenarios(pack, options), handlers: craftmaticHandlers(pack, addon) };
}

