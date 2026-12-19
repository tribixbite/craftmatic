/**
 * Simulator scenarios for a pack with a crank-train mechanism (engine/bedrock-mechanism.ts, IX-06): placed, it
 * undocks at once and spins; a child's TAP docks it (the spin stops first, then the module turns back and slides
 * in); a HOLD (the interact button) undocks it again; Undo removes it. At 100 % and at 200 % turned 90 degrees.
 *
 * Usage: bun scripts/sim.ts <packs> --scenario=scripts/_mechanism_scenario.ts
 * A pack without a mechanism gets no scenario.
 */
import type { Scenario, Step, StepContext } from '../web/src/sim/scenario/types.ts';
import type { CraftmaticPack } from '../web/src/sim/adapters/craftmatic/pack-facts.ts';
import { MECHANISM, MECHANISM_FAMILY, MX_KEYS, MX_PHASE_PROPERTY, MX_SPIN_PROPERTY } from '../web/src/engine/bedrock-mechanism.ts';

const sel = { family: MECHANISM_FAMILY, label: 'the mechanism' };

/** The mechanism's state and properties, or why they are not what `want` says. */
function expectState(label: string, want: { state: string; phase: number; spin: number }): Step {
  return {
    kind: 'expect', label,
    check: (ctx: StepContext) => {
      const e = ctx.find(sel);
      if (!e) return 'no mechanism entity is placed';
      const state = e.dynamic.get(MX_KEYS.state), phase = e.properties.get(MX_PHASE_PROPERTY), spin = e.properties.get(MX_SPIN_PROPERTY);
      ctx.note(`${label}: state ${String(state)}, ${MX_PHASE_PROPERTY} ${String(phase)}, ${MX_SPIN_PROPERTY} ${String(spin)}`);
      return state === want.state && phase === want.phase && spin === want.spin ? undefined : `expected ${want.state} (phase ${want.phase}, spin ${want.spin}), found ${String(state)} (phase ${String(phase)}, spin ${String(spin)})`;
    },
  };
}

export function scenarios(pack: CraftmaticPack): Scenario[] {
  if (!pack.scripts.includes('scripts/mechanisms.js')) return [];
  const settle = MECHANISM.SYNC_TICKS + MECHANISM.PHASE_TICKS + 10;
  const cycle = (size: number, rotation: 0 | 90 | 180 | 270): Scenario => ({
    name: `mechanism-${size}-${rotation}`,
    description: `Place at ${size} percent turned ${rotation}: it undocks and spins; a tap docks it (spin first, then the module); the interact button undocks it; Undo.`,
    steps: [
      { kind: 'place', size, rotation } as Step,
      { kind: 'wait', ticks: settle },
      expectState('undocked after placing', { state: 'undocked', phase: 1, spin: 1 }),
      { kind: 'tap', target: sel },
      expectState('the tap stops the spin first', { state: 'stopping', phase: 1, spin: 0 }),
      { kind: 'wait', ticks: MECHANISM.STOP_TICKS + MECHANISM.PHASE_TICKS + 5 },
      expectState('docked', { state: 'docked', phase: 0, spin: 0 }),
      { kind: 'hold', target: sel },
      { kind: 'wait', ticks: MECHANISM.PHASE_TICKS + 5 },
      expectState('undocked again', { state: 'undocked', phase: 1, spin: 1 }),
      { kind: 'undo' } as Step,
    ],
  });
  return [cycle(100, 0), cycle(200, 90)];
}
