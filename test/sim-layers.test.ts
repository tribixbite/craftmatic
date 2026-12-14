/**
 * The simulator's layer gate (docs/sim-next-gen.md, increment 2): every file under web/src/sim has a declared
 * layer (`web/src/sim/layers.ts`) and imports only from its own layer or below. Imports that break it today are
 * listed in `KNOWN_VIOLATIONS`; a new one fails, and a listed one that no longer occurs fails too (the list only
 * shrinks). Layers 0-2 never import the web UI, three.js or the DOM, listed or not.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FILE_LAYERS, KNOWN_VIOLATIONS, LAYERS, type Layer } from '../web/src/sim/layers.js';

const ROOT = 'web/src/sim';

/** Every .ts file under the simulator, as a path relative to it with forward slashes. */
function simFiles(dir = ROOT): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...simFiles(p));
    else if (name.endsWith('.ts')) out.push(relative(ROOT, p).split('\\').join('/'));
  }
  return out.sort();
}

/** A file's layer: its own entry, else its top folder's (the manifest itself and other top-level files: by file). */
const layerOf = (file: string): Layer | undefined => FILE_LAYERS[file] ?? (file.includes('/') ? LAYERS[file.split('/')[0]!] : undefined);

/** One import edge: `to` is a path under web/src/sim, or `outside:<path from the repo root>`, or a bare package. */
interface Edge { from: string; to: string }

/** Every import / export-from in a file (one statement per line in this code base; `import type` counts too). */
function importsOf(file: string): Edge[] {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const edges: Edge[] = [];
  for (const m of text.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
    const spec = m[1]!;
    if (!spec.startsWith('.')) { edges.push({ from: file, to: spec }); continue; }
    const target = posix.normalize(posix.join(posix.dirname(file), spec)).replace(/\.js$/, '.ts');
    edges.push({ from: file, to: target.startsWith('..') ? `outside:${posix.normalize(posix.join('web/src/sim', target))}` : target });
  }
  return edges;
}

/** Whether a bare or outside import is forbidden to layers 0-2 outright (UI, three.js, the DOM). */
const uiImport = (to: string): boolean => /^outside:web\/src\/ui\//.test(to) || to === 'three' || to.startsWith('three/');

/** The edges that break the layer rule (below layer 3: any import from outside the simulator too). */
function violations(): Edge[] {
  const out: Edge[] = [];
  for (const file of simFiles()) {
    const from = layerOf(file);
    if (from === undefined) continue;
    for (const e of importsOf(file)) {
      if (e.to.startsWith('outside:')) { if (from < 3) out.push(e); continue; }
      if (!e.to.includes('/') && !e.to.endsWith('.ts')) { if (from < 3 && uiImport(e.to)) out.push(e); continue; }
      const to = layerOf(e.to);
      if (to !== undefined && to > from) out.push(e);
    }
  }
  return out;
}

// `PRINT_SIM_VIOLATIONS=<file>` writes today's violations as JSON (to fill or prune `KNOWN_VIOLATIONS`).
if (process.env.PRINT_SIM_VIOLATIONS) writeFileSync(process.env.PRINT_SIM_VIOLATIONS, JSON.stringify(violations(), null, 1));

describe('the simulator\'s layers (sim next gen, increment 2)', () => {
  it('every file under web/src/sim has a layer', () => {
    expect(simFiles().filter(f => f !== 'layers.ts' && layerOf(f) === undefined)).toEqual([]);
  });
  it('every import goes to its own layer or below, or is a listed violation', () => {
    const listed = new Set(KNOWN_VIOLATIONS.map(v => `${v.from} -> ${v.to}`));
    expect(violations().map(e => `${e.from} -> ${e.to}`).filter(k => !listed.has(k))).toEqual([]);
  });
  it('every listed violation still occurs (the list only shrinks) and carries a TODO', () => {
    const now = new Set(violations().map(e => `${e.from} -> ${e.to}`));
    expect(KNOWN_VIOLATIONS.filter(v => !now.has(`${v.from} -> ${v.to}`)).map(v => `${v.from} -> ${v.to}`)).toEqual([]);
    expect(KNOWN_VIOLATIONS.filter(v => !/TODO\(/.test(v.todo))).toEqual([]);
  });
  it('layers 0-2 never import the web UI or three.js, listed or not', () => {
    expect(violations().filter(e => (layerOf(e.from) ?? 3) < 3 && uiImport(e.to))).toEqual([]);
  });
});

// The manifest's own folder must exist (a renamed folder would otherwise silently drop out of the gate).
describe('the manifest names real folders and files', () => {
  it('every LAYERS folder and FILE_LAYERS file exists', () => {
    expect(Object.keys(LAYERS).filter(f => { try { return !statSync(join(ROOT, f)).isDirectory(); } catch { return true; } })).toEqual([]);
    expect(Object.keys(FILE_LAYERS).filter(f => { try { return !statSync(join(ROOT, f)).isFile(); } catch { return true; } })).toEqual([]);
    void dirname;
  });
});
