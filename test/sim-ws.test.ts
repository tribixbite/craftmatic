/**
 * The first network server (docs/sim-next-gen.md D16, SIM-07): `scripts/world-server.ts` runs as its own Bun process,
 * places 10261 with its wand and hosts it over WebSockets at 20 ticks a second; two clients join over real sockets
 * (Node's `WebSocket`), walk by inputs, and prove with the server's per-tick digests (`--digests`) that every tick
 * their replicas reach is the server's world, and that each sees the other.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { readAddon } from '../web/src/sim/pack/pack.js';
import { GameClient } from '../web/src/sim/runtime/client.js';
import { socketTransport, type SocketLike } from '../web/src/sim/net/websocket.js';

/** The round-30m build of 10261 (the walker parity subject); the test skips without it. */
const PACK = ['output/device-round-2026-10-08m/packs-6a8c7121', '../../../output/device-round-2026-10-08m/packs-6a8c7121']
  .map(d => `${d}/10261-roller-coaster.mcaddon`).find(p => existsSync(p)) ?? 'output/device-round-2026-10-08m/packs-6a8c7121/10261-roller-coaster.mcaddon';

const WALK = { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false, autoJump: true, yaw: -90, pitch: 0 };
const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

/** Start the server; resolve with its ws:// address once it prints it. */
function startServer(): Promise<{ proc: ChildProcess; url: string }> {
  const proc = spawn('bun', ['scripts/world-server.ts', PACK, '--port=0', '--digests'], { stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve, reject) => {
    let out = '', err = '';
    proc.stdout!.on('data', (d: Buffer) => {
      out += d.toString();
      const m = /listening (ws:\/\/\S+)/.exec(out);
      if (m) resolve({ proc, url: m[1]! });
    });
    proc.stderr!.on('data', (d: Buffer) => { err += d.toString(); });
    proc.on('error', reject);
    proc.on('exit', code => reject(new Error(`world-server exited ${code}: ${err || out}`)));
  });
}

describe.skipIf(!existsSync(PACK))('the Bun world server over WebSockets (SIM-07)', () => {
  let proc: ChildProcess | undefined;
  afterAll(() => { proc?.kill(); });

  it('two clients join 10261 over sockets, walk, and every tick their replicas reach is the server\'s world', async () => {
    const started = await startServer();
    proc = started.proc;
    const b = readFileSync(PACK);
    const addon = await readAddon(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, PACK);
    const join = (name: string): { client: GameClient; ws: SocketLike } => {
      const ws = new WebSocket(started.url) as unknown as SocketLike;
      return { client: new GameClient(socketTransport(ws), [addon], { name }), ws };
    };
    const a = join('Ann'), c = join('Cal');
    // A client samples one input a frame; here one per server tick, for 2 s walking then 1 s standing.
    for (let t = 0; t < 40; t++) { a.client.sendInput(WALK); c.client.sendInput({ ...WALK, yaw: 0 }); await sleep(50); }
    for (let t = 0; t < 20; t++) { a.client.sendInput({ ...WALK, forward: 0 }); c.client.sendInput({ ...WALK, forward: 0 }); await sleep(50); }
    for (let t = 0; t < 20; t++) { a.client.update(); c.client.update(); await sleep(50); }
    for (const { client } of [a, c]) {
      expect(client.refused).toBeUndefined();
      expect(client.replica).toBeDefined();
      expect(client.ackSeq).toBe(60);
      // A digest every 10th tick (`--digests`): a whole-world hash on both ends is a sampled self-check.
      expect(client.digestsChecked).toBeGreaterThanOrEqual(4);
      // Kept up: the welcome was the only whole save.
      expect(client.resyncs).toBe(1);
      expect(client.digestMismatches).toBe(0);
    }
    // Each replica holds both joined players, apart (they walked different ways).
    for (const { client } of [a, c]) {
      const ann = client.replica!.engine.entities.get(a.client.playerId!), cal = client.replica!.engine.entities.get(c.client.playerId!);
      expect(ann?.valid && cal?.valid).toBe(true);
      expect(Math.hypot(ann!.location.x - cal!.location.x, ann!.location.z - cal!.location.z)).toBeGreaterThan(2);
    }
    // Cal leaves: within a second Ann's replica no longer holds Cal's player, and still equals the server.
    c.ws.close();
    for (let t = 0; t < 20; t++) { a.client.update(); await sleep(50); }
    expect(a.client.replica!.engine.entities.get(c.client.playerId!)).toBeUndefined();
    expect(a.client.digestMismatches).toBe(0);
    a.ws.close();
  }, 180_000);
});
