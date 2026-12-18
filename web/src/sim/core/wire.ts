/**
 * The text form of simulator data (saves, journals, protocol messages): JSON, with the numbers JSON cannot spell
 * kept exact. `JSON.stringify` writes -0 as `0` and NaN / ±Infinity as `null`; a world state holding one (a coaster
 * car's `body_y` property is -0 after `-0 * cos(...)`, measured on 10261) then comes back different, and a replica
 * moved by journals no longer has the server's digest. `toWire` writes each of those as a tagged string and
 * `fromWire` reads it back as the number; every other value is plain JSON.
 *
 * The tag starts with a NUL character, which no game text carries (# TODO(wire-tag): a world whose scripts store a
 * string equal to a tag reads it back as a number; escape strings that start with NUL if one ever does).
 */

/** Tagged spellings of the numbers JSON drops. */
const TAG = '\u0000';
const NEG_ZERO = `${TAG}-0`, NAN = `${TAG}NaN`, POS_INF = `${TAG}Infinity`, NEG_INF = `${TAG}-Infinity`;

const replacer = (_k: string, v: unknown): unknown => {
  if (typeof v !== 'number' || (Number.isFinite(v) && !Object.is(v, -0))) return v;
  if (Object.is(v, -0)) return NEG_ZERO;
  if (Number.isNaN(v)) return NAN;
  return v > 0 ? POS_INF : NEG_INF;
};

const reviver = (_k: string, v: unknown): unknown => {
  if (typeof v !== 'string' || v.charCodeAt(0) !== 0) return v;
  switch (v) {
    case NEG_ZERO: return -0;
    case NAN: return Number.NaN;
    case POS_INF: return Number.POSITIVE_INFINITY;
    case NEG_INF: return Number.NEGATIVE_INFINITY;
    default: return v;
  }
};

/** Simulator data as text, every number exact. */
export function toWire(v: unknown): string { return JSON.stringify(v, replacer); }

/** Simulator data back from `toWire` text. */
export function fromWire<T = unknown>(text: string): T { return JSON.parse(text, reviver) as T; }

/** A deep copy through the wire form (plain data only: no functions, maps or class instances survive). */
export function wireCopy<T>(v: T): T { return v === undefined ? v : fromWire<T>(toWire(v)); }
