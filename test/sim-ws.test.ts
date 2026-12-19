/**
 * The first network server (docs/sim-next-gen.md D16, SIM-07): `scripts/world-server.ts` runs as its own Bun process,
 * places 10261 with its wand and hosts it over WebSockets at 20 ticks a second; two clients join over real sockets
 * (Node's `WebSocket`), walk by inputs, and prove with the server's per-tick digests (`--digests`) that every tick
 * their replicas reach is the server's world, and that each sees the other.
 *
 * The walker's JOIN mode (increment 9): the walker session (`AddonSimSession`, as the page's Worker runs it) joins the
 * same kind of server over a real socket, walks by the page's inputs, keeps a replica whose sampled digests match the
 * server's, and draws a second, plain client's player as an entity whose poses move smoothly (interpolated
 * `INTERP_DELAY_TICKS` behind the newest snap, sim/runtime/interp.ts).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { readAddon } from '../web/src/sim/pack/pack.js';
import { GameClient } from '../web/src/sim/runtime/client.js';
import { socketTransport, type SocketLike } from '../web/src/sim/net/websocket.js';
import { AddonSimSession } from '../web/src/ui/addon-sim-worker.js';
import type { SimFrame, WalkerInput, WorkerToPage } from '../web/src/ui/addon-sim-client.js';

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
  const procs: ChildProcess[] = [];
  afterAll(() => { for (const p of procs) p.kill(); });

  it('two clients join 10261 over sockets, walk, and every tick their replicas reach is the server\'s world', async () => {
    const started = await startServer();
    procs.push(started.proc);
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

  it('the walker joins a world server: its player walks, its replica matches the server, another client is drawn smoothly (increment 9)', async () => {
    const started = await startServer();
    procs.push(started.proc);
    const b = readFileSync(PACK);
    const bytes = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    const posted: WorkerToPage[] = [];
    const session = new AddonSimSession(m => { posted.push(m); }, { clock: false });
    await session.receive({ type: 'join', bytes, url: started.url, name: 'Walker' });
    const errors = posted.filter(m => m.type === 'error');
    expect(errors).toEqual([]);
    const ready = posted.find(m => m.type === 'ready');
    expect(ready?.type === 'ready' && ready.info.joined).toEqual({ url: started.url, name: 'Walker' });
    expect(ready?.type === 'ready' && ready.info.sizePct).toBe(100);
    const remote = session.remoteSession!;
    expect(remote.client?.replica).toBeDefined();

    // A second, plain client joins and walks the whole time.
    const addon = await readAddon(bytes, PACK);
    const calWs = new WebSocket(started.url) as unknown as SocketLike;
    const cal = new GameClient(socketTransport(calWs), [addon], { name: 'Cal' });

    // The page's input: one WalkerInput per frame (as the page's animation frame sends them), one frame a tick.
    let seq = 0;
    const page = (forward: number): WalkerInput => ({ seq: ++seq, forward, strafe: 0, jump: false, sneak: false, sprint: false, autoJump: true, dyaw: seq === 1 ? 90 : 0, dpitch: 0, sneakMode: 'hold' });
    const frames: SimFrame[] = [];
    const step = async (forward: number): Promise<void> => {
      session.setInput(page(forward));
      frames.push(await session.tick());
      cal.sendInput({ ...WALK, yaw: 0 });
      await sleep(50);
    };
    for (let t = 0; t < 40; t++) await step(1);
    for (let t = 0; t < 30; t++) await step(0);
    // A few frames with no new page input: the last one is acknowledged within the round trip.
    for (let t = 0; t < 10; t++) { frames.push(await session.tick()); cal.sendInput({ ...WALK, yaw: 0 }); await sleep(50); }
    expect(posted.filter(m => m.type === 'error')).toEqual([]);

    // The own player moved (predicted, then confirmed), and every page input was seen by the end.
    const first = frames[0]!.player, last = frames[frames.length - 1]!.player;
    expect(Math.hypot(last.x - first.x, last.z - first.z)).toBeGreaterThan(3);
    expect(frames[frames.length - 1]!.seq).toBe(seq);
    // The replica is the server's world at every sampled tick, and the welcome was its only whole save.
    const client = remote.client!;
    expect(client.digestsChecked).toBeGreaterThanOrEqual(4);
    expect(client.digestMismatches).toBe(0);
    expect(client.resyncs).toBe(1);
    expect(client.refused).toBeUndefined();

    // The other player is in the walker's frames, drawn at a render time behind the newest snap, and between two
    // consecutive frames it never moves further than its speed allows over the render time that passed: a walk with
    // auto-jump climbs at most a jump's 0.42 blocks a tick up beside its 0.22 across (0.6 bounds both), and a snap that
    // arrived late is drawn later, never as a jump.
    const calId = cal.playerId!;
    expect(calId).toBeDefined();
    const seen = frames.map(f => ({ f, p: f.entities.find(e => e.id === calId) })).filter(x => x.p);
    expect(seen.length).toBeGreaterThanOrEqual(40);
    expect(seen[0]!.p!.typeId).toBe('minecraft:player');
    let worst = 0;
    for (let i = 1; i < seen.length; i++) {
      const a = seen[i - 1]!, c = seen[i]!;
      const dt = c.f.renderTick! - a.f.renderTick!;
      expect(dt).toBeGreaterThanOrEqual(0);
      const moved = Math.hypot(c.p!.x - a.p!.x, c.p!.y - a.p!.y, c.p!.z - a.p!.z);
      expect(moved).toBeLessThanOrEqual(0.6 * dt + 1e-6);
      worst = Math.max(worst, moved);
      // The render time stays behind the newest tick the replica holds.
      expect(c.f.renderTick!).toBeLessThanOrEqual(c.f.tick);
    }
    const p0 = seen[0]!.p!, p1 = seen[seen.length - 1]!.p!;
    expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeGreaterThan(3);
    expect(worst).toBeGreaterThan(0);

    // What only a hosted world has is refused with a status line, never silently.
    posted.length = 0;
    await session.receive({ type: 'teleport', x: 0, y: 0, z: 0 });
    await session.receive({ type: 'runStep', id: 7, step: { kind: 'wait', ticks: 1 } });
    expect(posted.some(m => m.type === 'status' && m.kind === 'error' && /Teleport is refused when joined/.test(m.text))).toBe(true);
    expect(posted.some(m => m.type === 'stepDone' && m.id === 7 && !m.ok && /refused when joined/.test(m.error ?? ''))).toBe(true);
    // Leave: the socket closes and the server drops the walker's player from Cal's replica.
    const walkerId = client.playerId!;
    await session.receive({ type: 'leave' });
    expect(posted.some(m => m.type === 'status' && /^Left ws:/.test(m.text))).toBe(true);
    for (let t = 0; t < 20; t++) { cal.update(); await sleep(50); }
    expect(cal.replica!.engine.entities.get(walkerId)).toBeUndefined();
    expect(cal.digestMismatches).toBe(0);
    calWs.close();
  }, 180_000);
});
