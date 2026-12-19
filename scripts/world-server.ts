/**
 * The first network game server (docs/sim-next-gen.md D16, SIM-07): a Bun process that places a craftmatic pack with
 * its own wand (the same `place` step `scripts/sim.ts` runs), then hosts the world as a `GameServer` over WebSockets
 * at 20 ticks a second. Any page or process that speaks the protocol joins it (`net/websocket.ts`
 * `socketTransport` + `GameClient`; the walker page's Join, web/src/ui/addon-sim-remote.ts); each connection gets its
 * own player, standing where the builder placed from, and a welcome carrying the placement record (`placementInfo`).
 *
 *   bun scripts/world-server.ts <pack.mcaddon> [--port=7070] [--host=127.0.0.1] [--size=100] [--rotation=0] [--digests[=N]]
 *
 * `--port=0` takes a free port. The first line on stdout is `listening ws://<host>:<port>` (a test or a launcher waits
 * for it). `--digests[=N]` puts the server's world digest in the snap of every Nth tick (default 10), so a client can
 * prove its replica is the server's world (`GameClient.digestMismatches`); each costs a whole-world hash on both ends.
 *
 * Third-party packs on a shared server wait for a security review (SIM-07, the user 2026-12-14): this host runs a
 * pack's scripts in-process with `new Function` and is meant for the packs this repo builds, on a LAN or localhost.
 * # TODO(sim-isolation): script isolation before any pack from elsewhere.
 */
import { readFileSync } from 'node:fs';
import { readAddon } from '../web/src/sim/pack/pack.js';
import { readCraftmaticPack } from '../web/src/sim/adapters/craftmatic/pack-facts.js';
import { craftmaticHandlers } from '../web/src/sim/adapters/craftmatic/child-play.js';
import { PLACED_KEY } from '../web/src/sim/adapters/craftmatic/wand.js';
import { placementInfo } from '../web/src/sim/adapters/craftmatic/placement-info.js';
import type { Placed } from '../web/src/sim/adapters/craftmatic/pack-facts.js';
import { runScenario } from '../web/src/sim/scenario/runner.js';
import { GameServer } from '../web/src/sim/runtime/server.js';
import { PushTransport } from '../web/src/sim/net/websocket.js';
import type { Simulation } from '../web/src/sim/core/simulation.js';
import type { SimEntity } from '../web/src/sim/entity/entity.js';
import type { PlacementRotation } from '../web/src/engine/bedrock-placement-pack.js';

/** One server tick, milliseconds (Bedrock's 20 a second). */
const TICK_MS = 50;
/** Ticks the pump may run at once to catch up after a stall, before it drops the rest of the debt. */
const MAX_CATCHUP_TICKS = 5;

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => args.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const packPath = args.find(a => !a.startsWith('--'));
if (!packPath) { console.error('usage: bun scripts/world-server.ts <pack.mcaddon> [--port=7070] [--host=127.0.0.1] [--size=100] [--rotation=0] [--digests[=N]]'); process.exit(2); }
const port = Number(flag('port') ?? 7070);
const hostname = flag('host') ?? '127.0.0.1';
const size = Number(flag('size') ?? 100);
const rotation = Number(flag('rotation') ?? 0) as PlacementRotation;
const digestEvery = args.includes('--digests') ? 10 : Number(flag('digests') ?? 0);

// Load and place, as the CLI's child-play does; the builder stays in the world where it placed from.
const bytes = readFileSync(packPath);
const addon = await readAddon(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, packPath);
const pack = readCraftmaticPack(addon);
if (!pack) { console.error(`${packPath}: not a craftmatic pack (no scripts/placement.js CONFIG)`); process.exit(2); }
let sim: Simulation | undefined, builder: SimEntity | undefined;
const placed = await runScenario({ name: 'world-server', steps: [{ kind: 'place', size, rotation }] }, [addon], {
  handlers: craftmaticHandlers(pack, addon), prepare: (s, p) => { sim = s; builder = p; },
});
const failed = placed.steps.find(s => !s.ok);
if (failed || !sim || !builder) { console.error(`placement failed: ${failed?.error ?? 'no simulation'}`); process.exit(1); }
const placedRecord = placed.state[PLACED_KEY] as Placed | undefined;
if (!placedRecord) { console.error('placement failed: the wand left no placement record'); process.exit(1); }
const world = sim;
// The welcome carries the placement record, so a page that joins (the walker's join mode) draws the pack in its frame.
const server = new GameServer(world, { spawnAt: { ...builder.location }, digestEvery, info: placementInfo(placedRecord, pack.placement.label) });

// The wall-clock pump: one tick per 50 ms, catching up at most MAX_CATCHUP_TICKS after a stall.
let clockAt = performance.now(), pumping = false;
setInterval(() => {
  if (pumping) return;
  pumping = true;
  void (async () => {
    try {
      let due = Math.floor((performance.now() - clockAt) / TICK_MS);
      if (due > MAX_CATCHUP_TICKS) { clockAt += (due - MAX_CATCHUP_TICKS) * TICK_MS; due = MAX_CATCHUP_TICKS; }
      for (let i = 0; i < due; i++) { clockAt += TICK_MS; await server.tick(); }
    } catch (e) {
      console.error(`tick ${world.engine.tick} failed: ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
    } finally { pumping = false; }
  })();
}, TICK_MS / 2);

interface Conn { transport: PushTransport }
const bun = Bun.serve<Conn, undefined>({
  port, hostname,
  fetch(req, s) {
    if (s.upgrade(req, { data: undefined as unknown as Conn })) return undefined;
    return new Response(`craftmatic world server: ${pack.placement.label}, tick ${world.engine.tick}, ${server.clientCount} connected\n`, { headers: { 'content-type': 'text/plain' } });
  },
  websocket: {
    open(ws) {
      const t = new PushTransport(text => { ws.send(text); }, () => { ws.close(); });
      ws.data = { transport: t };
      server.connect(t);
    },
    message(ws, msg) { ws.data.transport.deliver(typeof msg === 'string' ? msg : new TextDecoder().decode(msg)); },
    close(ws) { server.disconnect(ws.data.transport); ws.data.transport.close(); },
  },
});
console.log(`listening ws://${bun.hostname}:${bun.port}`);
console.log(`${pack.placement.label} placed at ${size} percent, turn ${rotation}; tick ${world.engine.tick}${digestEvery ? `; a digest every ${digestEvery} ticks` : ''}`);
