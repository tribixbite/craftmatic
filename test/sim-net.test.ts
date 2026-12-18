/**
 * Server and client in one process (docs/sim-next-gen.md P2, first cut): a `GameServer` ticks the scripted fixture
 * world, a `GameClient` joins over a loopback with delay and loss, walks its player by INPUTS, and keeps a replica
 * that only the streamed tick journals move. Exit (a) of P2: every tick the replica reaches is the server's world at
 * that tick (equal `worldDigest`), at 0, 2 and 5 ticks of delay and 10 % loss, and the replica catches up once the
 * inputs stop.
 */
import { describe, expect, it } from 'vitest';
import { OPTIONS, world } from './_sim-world-fixture.js';
import { worldDigest } from '../web/src/sim/core/digest.js';
import { loopbackPair } from '../web/src/sim/net/loopback.js';
import { fromWire, toWire } from '../web/src/sim/core/wire.js';
import { GameServer, MAX_BACKLOG_TICKS, RESYNC_RETRY_TICKS } from '../web/src/sim/runtime/server.js';
import { GameClient } from '../web/src/sim/runtime/client.js';
import { stickToWorld } from '../web/src/sim/input/controls.js';

const WALK = { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false, autoJump: false, yaw: 45, pitch: 0 };
const STAND = { ...WALK, forward: 0 };

/** A server over the fixture world, one client over a loopback; the server's digest at every tick it reaches. */
function session(delayTicks: number, loss: number, seed = 7) {
  const h = world();
  h.run(5);
  const server = new GameServer(h.sim, { spawnAt: { x: 6.5, y: 64, z: -6.5 } });
  const net = loopbackPair({ delayTicks, loss, seed });
  server.connect(net.server);
  const client = new GameClient(net.client, [h.addon], { name: 'Net', restore: OPTIONS });
  const digests = new Map<number, string>();
  /** One tick of the whole system: the network moves, the server ticks, the client samples its next input. */
  const step = (input?: typeof WALK): void => {
    net.advance();
    server.tickSync();
    digests.set(h.engine.tick, worldDigest(h.engine));
    if (input) client.sendInput(input); else client.update();
  };
  return { h, server, client, net, digests, step };
}

describe('GameServer / GameClient over a loopback (sim next gen, P2 first cut)', () => {
  for (const [delay, loss] of [[0, 0], [2, 0], [5, 0], [0, 0.1], [2, 0.1], [5, 0.1]] as const) {
    it(`delay ${delay} ticks, loss ${loss * 100} %: every replica tick equals the server's, and it catches up`, () => {
      const { h, server, client, net, digests, step } = session(delay, loss);
      const mismatches: number[] = [];
      let lastChecked = -1, welcomeTick = -1;
      // The welcome is a save taken BETWEEN ticks (the joining player added): no server tick ended in that state.
      const check = (): void => {
        if (!client.replica || client.tick <= lastChecked) return;
        if (welcomeTick < 0) welcomeTick = client.tick;
        lastChecked = client.tick;
        if (client.tick === welcomeTick) return;
        if (worldDigest(client.replica.engine) !== digests.get(client.tick)) mismatches.push(client.tick);
      };
      for (let t = 0; t < 60; t++) { step(WALK); check(); }
      for (let t = 0; t < 10; t++) { step(STAND); check(); }
      for (let t = 0; t < 40; t++) { step(); check(); }
      expect(client.refused).toBeUndefined();
      expect(mismatches).toEqual([]);
      // Caught up: within the round trip of the server's tick, and every input was applied.
      expect(h.engine.tick - client.tick).toBeLessThanOrEqual(2 * delay + 2);
      expect(client.ackSeq).toBe(70);
      // The walk happened on the server, from inputs alone.
      const me = server.playerOf(net.server)!;
      expect(Math.hypot(me.location.x - 6.5, me.location.z + 6.5)).toBeGreaterThan(3);
      if (loss > 0) expect(net.stats.dropped).toBeGreaterThan(0);
    });
  }

  it('a client that stops acknowledging is resynced with a whole save, then follows again', () => {
    const { h, client, net, digests, step } = session(0, 0);
    for (let t = 0; t < 5; t++) step(WALK);
    // Cut the server's messages to the client for longer than the backlog allows.
    const real = net.server.send.bind(net.server);
    net.server.send = () => {};
    for (let t = 0; t < MAX_BACKLOG_TICKS + 5; t++) step(WALK);
    net.server.send = real;
    for (let t = 0; t < 2 * RESYNC_RETRY_TICKS; t++) step(STAND);
    expect(client.resyncs).toBeGreaterThanOrEqual(2);
    expect(h.engine.tick - client.tick).toBeLessThanOrEqual(2);
    expect(worldDigest(client.replica!.engine)).toBe(digests.get(client.tick));
  });

  it('validates inputs: stick values are clamped, a bad protocol is refused', () => {
    const { server, client, net, step } = session(0, 0);
    // The input sampled in tick 1 reaches the server in tick 2 (the welcome crosses it on the way).
    step({ ...WALK, forward: 50, strafe: -9 });
    step();
    const me = server.playerOf(net.server)!;
    expect(server.sim.controls.get(me.id).forward).toBe(1);
    expect(server.sim.controls.get(me.id).strafe).toBe(-1);
    expect(client.refused).toBeUndefined();
    const other = loopbackPair();
    server.connect(other.server);
    let reason = '';
    other.client.onMessage(m => { if ((m as { t: string }).t === 'refused') reason = (m as { reason: string }).reason; });
    other.client.send({ t: 'hello', protocol: 99, name: 'Old' });
    other.advance(); // the hello reaches the server
    other.advance(); // the refusal reaches the client
    expect(reason).toContain('protocol 99');
  });
});

describe('own-player prediction (sim next gen P2, D13)', () => {
  /** A walk at yaw 45 with a jump every 12 ticks, over a one-block step laid across the path. */
  const walkWithStep = (delay: number, loss: number) => {
    const ses = session(delay, loss);
    const dir = stickToWorld({ forward: 1, strafe: 0 }, WALK.yaw);
    const l = Math.hypot(dir.x, dir.z);
    // The step: a row of blocks across the path 3 blocks ahead of the spawn, one block high on the ground (y 64).
    for (let k = -2; k <= 2; k++) {
      const x = Math.floor(6.5 + dir.x / l * 3 - dir.z / l * k), z = Math.floor(-6.5 + dir.z / l * 3 + dir.x / l * k);
      ses.h.setBlock(x, 64, z, 'minecraft:stone');
    }
    for (let t = 0; t < 70; t++) ses.step({ ...WALK, jump: t % 12 === 6 });
    // Standing (a client samples every frame) until the slide has stopped on both and the last input is acknowledged.
    for (let t = 0; t < 2 * delay + 40; t++) ses.step(STAND);
    return ses;
  };

  for (const delay of [0, 2, 5]) {
    it(`delay ${delay}: no loss, every acknowledged input was predicted exactly (zero corrections)`, () => {
      const { client, server, net } = walkWithStep(delay, 0);
      expect(client.predictionsChecked).toBeGreaterThan(90);
      expect(client.corrections).toBe(0);
      // The walk climbed the step (a jump got it up one block at some point).
      const me = server.playerOf(net.server)!;
      expect(Math.hypot(me.location.x - 6.5, me.location.z + 6.5)).toBeGreaterThan(4);
      expect(client.predictedSelf()!.location).toEqual(me.location);
    });
  }

  it('with 10 % loss the prediction is corrected where the server had to hold an input, and agrees once inputs are acknowledged', () => {
    const { client, server, net } = walkWithStep(2, 0.1);
    expect(client.predictionsChecked).toBeGreaterThan(20);
    expect(client.predictedSelf()!.location).toEqual(server.playerOf(net.server)!.location);
  });
});

describe('actions and the player view over the wire (sim next gen P2, net-actions)', () => {
  it('a tap at the crosshair hits what the SERVER picks along its ray; a hotbar slot comes back in the view', () => {
    const h = world();
    h.run(5);
    // North of the cart (-4.5, 64, 2.5; 2 x 2 blocks at its group's scale), facing it (yaw 0 = +z), looking down at
    // its front face under the seated rider.
    const server = new GameServer(h.sim, { spawnAt: { x: -4.5, y: 64, z: 0 } });
    const net = loopbackPair({ delayTicks: 1 });
    server.connect(net.server);
    const client = new GameClient(net.client, [h.addon], { name: 'Tapper', restore: OPTIONS });
    const hits: string[] = [];
    h.engine.on('entityHitEntity', e => { hits.push(`${e.damagingEntity.typeId}>${e.hitEntity.typeId}`); });
    const look = { ...STAND, yaw: 0, pitch: 35 };
    const step = (i: Parameters<GameClient['sendInput']>[0]): void => { net.advance(); server.tickSync(); client.sendInput(i); };
    for (let t = 0; t < 6; t++) step(look);
    expect(hits).toEqual([]);
    step({ ...look, tap: {}, slot: 4 });
    for (let t = 0; t < 6; t++) step(look);
    // Exactly one hit, though the tapping input was resent until acknowledged.
    expect(hits).toEqual(['minecraft:player>craftmatic:t_cart']);
    expect(h.sim.host.playerState(server.playerOf(net.server)!).selectedSlot).toBe(4);
    expect(client.slot).toBe(4);
    // A slot out of range and a tap with a non-numeric point are refused / read as the crosshair, never thrown on.
    step({ ...look, slot: 99, tap: { at: { x: Number.NaN, y: 1 } } });
    for (let t = 0; t < 4; t++) step(look);
    expect(client.slot).toBe(4);
    expect(hits.length).toBe(2);
  });

  it('HUD lines reach their player exactly once under delay and loss; a line for another player does not', () => {
    const { h, server, client, net, step } = session(2, 0.1, 11);
    for (let t = 0; t < 10; t++) step(STAND);
    const walker = h.engine.players.find(p => p.nameTag === 'Walker')!;
    const got: string[] = [];
    for (let t = 0; t < 30; t++) {
      if (t % 5 === 0) {
        h.engine.timeline.add('chat', `all ${t}`);
        h.engine.timeline.add('actionbar', `mine ${t}`, { target: server.playerOf(net.server)!.id });
        h.engine.timeline.add('chat', `walker ${t}`, { target: walker.id });
        h.engine.timeline.add('note', `server only ${t}`);
      }
      step(STAND);
      got.push(...client.takeLines().map(l => l.text));
    }
    for (let t = 0; t < 30; t++) { step(STAND); got.push(...client.takeLines().map(l => l.text)); }
    const want = [0, 5, 10, 15, 20, 25].flatMap(t => [`all ${t}`, `mine ${t}`]);
    expect(got).toEqual(want);
    expect(net.stats.dropped).toBeGreaterThan(0);
  });

  it('the script camera a player has is in its view', () => {
    const { h, server, client, net, step } = session(1, 0);
    for (let t = 0; t < 5; t++) step(STAND);
    expect(client.camera.preset).toBeUndefined();
    const st = h.sim.host.playerState(server.playerOf(net.server)!);
    st.camera = { preset: 'minecraft:free', location: { x: 1, y: 70, z: 2 }, rotation: { x: 10, y: 20 }, tick: h.engine.tick };
    for (let t = 0; t < 4; t++) step(STAND);
    expect(client.camera).toMatchObject({ preset: 'minecraft:free', location: { x: 1, y: 70, z: 2 }, rotation: { x: 10, y: 20 } });
  });
});

describe('the wire text (core/wire.ts)', () => {
  it('keeps -0, NaN and both infinities exact, and every other value as JSON has it', () => {
    const v = { a: -0, b: Number.NaN, c: Infinity, d: -Infinity, e: [0, -0, 1.5, 'x', null, true], f: { g: -0 } };
    const back = fromWire<typeof v>(toWire(v));
    expect(Object.is(back.a, -0)).toBe(true);
    expect(Number.isNaN(back.b)).toBe(true);
    expect([back.c, back.d]).toEqual([Infinity, -Infinity]);
    expect(Object.is(back.e[0], 0) && Object.is(back.e[1], -0)).toBe(true);
    expect(back.e.slice(2)).toEqual([1.5, 'x', null, true]);
    expect(Object.is(back.f.g, -0)).toBe(true);
    expect(JSON.parse(toWire({ n: 2, s: 'plain' }))).toEqual({ n: 2, s: 'plain' });
  });

  it('a -0 property reaches the replica as -0 (the replica keeps the server digest)', () => {
    const { h, client, digests, step } = session(0, 0);
    for (let t = 0; t < 3; t++) step(STAND);
    const cart = [...h.engine.entities.values()].find(e => e.typeId === 'craftmatic:t_cart')!;
    cart.properties.set('craftmatic:p', -0);
    for (let t = 0; t < 3; t++) step(STAND);
    expect(Object.is(client.replica!.engine.entities.get(cart.id)!.properties.get('craftmatic:p'), -0)).toBe(true);
    // The client holds the tick before the server's (the last snap is still on the wire).
    expect(worldDigest(client.replica!.engine)).toBe(digests.get(client.tick));
  });
});
