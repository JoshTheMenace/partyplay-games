/**
 * A whole evening over real sockets: the platform's room server, a TV, a headset seat that streams stamped poses as held
 * input, and two phone seats that throw, tap and wipe with held counters. Needs the platform checkout around the games repository.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createRoomHub } from '../../../../../apps/party-server/src/room-hub';
import { createRoomServer } from '../../../../../apps/party-server/src/room-server';
import { packPose, restPose, unpackPose, type Vec3 } from '../../../party-xr/src/index';
import { manifest } from '../src/manifest';
import { AMMO, CAKE, KT, PLAN, POINTS, SWING_MS, TH, type View } from '../src/model';
import { rules } from '../src/server';

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
type Packet = Record<string, any>;
class Peer {
  packets: Packet[] = []; seq = 0; actions = 0;
  constructor(public socket: WebSocket) { socket.on('message', data => this.packets.push(JSON.parse(data.toString()))); socket.on('error', () => {}); }
  send(type: string, payload: Record<string, unknown> = {}) { this.socket.send(JSON.stringify({ v: '1.0', type, ...payload })); }
  async take(type: string, predicate: (packet: Packet) => boolean = () => true): Promise<Packet> {
    for (let attempt = 0; attempt < 1200; attempt++) {
      const index = this.packets.findIndex(packet => packet.type === type && predicate(packet));
      if (index >= 0) return this.packets.splice(index, 1)[0];
      await delay(5);
    }
    throw Error(`Timed out waiting for ${type}: ${JSON.stringify(this.packets.filter(packet => packet.type === 'error'))}`);
  }
  async flush() { this.send('clock.ping', { clientTime: 42 }); await this.take('clock.pong', packet => packet.clientTime === 42); }
  /** A reliable action in the platform's windowed sequence; resolves with the acknowledgement. */
  async act(roundId: string, payload: Record<string, unknown>) { const actionId = String(++this.actions); this.send('game.action', { roundId, actionId, retireThrough: this.actions - 1, payload }); return this.take('action.ack', packet => packet.actionId === actionId); }
}

test('real room: a headset seat and two phones play both turns, the finale and the results, and the room goes again with its seats', async () => {
  let now = 1000;
  // Registered exactly as the platform registers it: no raised action limit, because throws, taps and wipes are held counters.
  const server = createServer(), room = createRoomServer(server, [{ manifest, rules }], { now: () => now, tickMs: 5, startDelayMs: 0, prepareTimeoutMs: 20000 }), settings = { length: 'quick', bots: 'none', world: 'vr', lesson: false, kitchen: 'bakery' };
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  const connect = async () => { const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); await new Promise<void>(resolve => peer.socket.once('open', resolve)); return peer; };
  try {
    const tv = await connect(); tv.send('room.create'); const created = await tv.take('room.welcome'); assert.equal(created.playerId, null, 'the TV is a display, not a seat');
    tv.send('game.select', { gameId: 'duck-duck-splat', settings });
    const lobby = (await tv.take('room.state', packet => packet.room.gameId === 'duck-duck-splat' && packet.room.phase === 'lobby')).room;
    const seat = async (name: string) => { const peer = await connect(); peer.send('room.join', { code: created.room.code, name }); return { peer, id: (await peer.take('room.welcome')).playerId as string }; };
    const glasses = await seat('Glasses'), mia = await seat('Mia'), jo = await seat('Jo');
    // Nobody is the glasses yet: the host cannot start.
    for (const { peer } of [glasses, mia, jo]) peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    await tv.take('room.state', packet => packet.room.players.length === 3 && packet.room.players.every((player: any) => player.ready));
    tv.send('round.start'); assert.match((await tv.take('error')).reason, /No glasses yet/);
    glasses.peer.send('room.ready', { ready: false, lobbyId: lobby.lobbyId }); glasses.peer.send('lobby.choice', { lobbyId: lobby.lobbyId, payload: { xr: 'headset', standIn: true } }); glasses.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    const seated = (await tv.take('room.state', packet => packet.room.players.every((player: any) => player.ready) && packet.room.players.some((player: any) => player.lobbyChoice?.xr === 'headset'))).room;
    assert.deepEqual(seated.players.find((player: any) => player.id === glasses.id).lobbyChoice, { xr: 'headset', standIn: true });
    tv.send('round.start'); const preparing = await tv.take('round.prepare'), roundId = preparing.roundId as string, screens = [tv, glasses.peer, mia.peer, jo.peer];
    for (const peer of screens) peer.send('round.ready', { roundId });
    const first = await tv.take('game.snapshot', packet => packet.roundId === roundId);
    // The roster and who stands where ride on a socket's first snapshot and again whenever they change.
    let base = first.publicView.base as View['base'], view = { ...first.publicView, base } as View;
    assert.deepEqual(base.roster.map(person => person.name).sort(), ['Jo', 'Mia']); assert.equal(base.headset, glasses.id); assert.equal(base.length, 'quick'); assert.equal(view.phase, 'handoff'); assert.equal(first.privateView, null);

    // The headset: a head at `head`, stamped with the server clock, sent as held input. `selects` is the pinch counter.
    let head: Vec3 = [0, 1.6, 0], selects = 0, worn = true;
    const pose = () => glasses.peer.send('input.state', { roundId, seq: ++glasses.peer.seq, payload: { k: 'h', t: now, p: packPose({ ...restPose('standin'), worn, selects, head: { p: head, q: [0, 0, 0, 1] } }) } });
    const read = (packet: Packet) => { base = packet.publicView.base ?? base; return view = { ...packet.publicView, base } as View; };
    /** Move the fake clock on in steps the simulation keeps up with, streaming poses, and return the TV's latest view. */
    const advance = async (ms: number, step = 50) => {
      for (const end = now + ms; now < end;) { now += Math.min(step, end - now); pose(); await glasses.peer.flush(); await delay(7); }
      return read(await tv.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now));
    };
    const until = async (done: (view: View) => boolean, step = 50, limitMs = 60000) => { for (const start = now; !done(await advance(step, step));) if (now - start > limitMs) throw Error(`Stuck in ${view.phase} ${view.stage}`); return view; };
    const phones = { [mia.id]: mia.peer, [jo.id]: jo.peer }, held = new Map<string, Record<string, unknown>>();
    /** A phone's whole held state: counters for throws, taps and wipes, and the aim while a finger is down. */
    const hold = async (id: string, change: Record<string, unknown>) => { const next = { k: 'p', n: 0, f: [0, 1.6], m: 0, w: 0, s: 0, o: 0, c: 0, ...held.get(id), ...change }; if (!('a' in change)) delete (next as Record<string, unknown>).a; held.set(id, next); phones[id].send('input.state', { roundId, seq: ++phones[id].seq, payload: next }); await phones[id].flush(); return next as { n: number; m: number; w: number }; };

    for (let turn = 1; turn <= 2; turn++) {
      await until(v => v.phase === 'ready'); assert.equal(view.turn, turn);
      const w = base.wearer, by = base.throwers[0], wearer = base.roster[w], thrower = base.roster[by]; assert.equal(base.throwers.length, 1); assert.notEqual(wearer.id, thrower.id);
      assert.equal(unpackPose(view.pose!).head.p[1], 1.6, 'the TV receives the wearer’s pose');
      assert.match((await phones[thrower.id].act(roundId, { type: 'start', turn })).reason, /Only the person wearing/);
      if (turn === 1) { selects++; await until(v => v.phase === 'live'); } else assert.equal((await phones[wearer.id].act(roundId, { type: 'start', turn })).accepted, true, 'the wearer’s own phone starts the turn');
      await until(v => v.phase === 'live' && now >= v.th[by][TH.readyAt], 100); assert.equal(view.clean, PLAN.quick.clean); assert.equal(view.turnScores[w], PLAN.quick.clean);
      // A finger down: the chef's arm goes up on every screen, aimed where the phone is aiming.
      const start = await hold(thrower.id, { a: [.1, 1.5] }); await advance(100); assert(view.th[by][TH.windAt] > 0); assert.deepEqual([view.th[by][TH.u], view.th[by][TH.v]], [100, 1500]);
      // Let go: one more on the throw counter. The pie leaves after the swing and hits a head that stands still.
      await hold(thrower.id, { n: start.n + 1, f: [0, 1.6] }); await advance(SWING_MS + 100); const shot = view.shots.find(item => item.by === by)!; assert(shot, 'the pie is in the air'); assert.equal(shot.kind, 'pie', 'the warm-up is the kitchen’s plain food'); assert.equal(view.kt[by * KT.size + KT.n], start.n + 1);
      await until(v => v.results.some(result => result.id === shot.id), 50, 4000);
      assert.equal(view.results.find(result => result.id === shot.id)!.verdict, 'hit'); assert.equal(view.turnScores[by], POINTS.hit); assert.equal(view.clean, PLAN.quick.clean - 1); assert.equal(view.tally.taken, 1); assert(view.cream.length > 0, 'cream on the visor'); assert(view.marks.length > 0, 'and on the avatar');
      // The next one is dodged as its shape asks: ducked if it is flat, leaned out of otherwise, while it is in the air.
      await until(v => now >= v.th[by][TH.readyAt], 100); await hold(thrower.id, { n: start.n + 2, f: [0, 1.6] }); await advance(SWING_MS + 100);
      const second = view.shots.find(item => item.by === by)!, launched = second.t0, flat = AMMO[second.kind].shape === 'disc';
      await until(v => { const k = Math.min(1, Math.max(0, (now - launched - 200) / 400)); head = flat ? [0, 1.6 - .35 * k, 0] : [.55 * k, 1.6, 0]; return v.results.some(result => result.id === second.id); }, 50, 4000);
      assert(['dodge', 'wide', 'shave'].includes(view.results.find(result => result.id === second.id)!.verdict), `a ${second.kind} was ${view.results.find(result => result.id === second.id)!.verdict}`); assert.equal(view.clean, PLAN.quick.clean - 1); head = [0, 1.6, 0];
      if (turn === 1) {
        // Glasses off: the clock stops, the room says so, and it carries on when they are back.
        worn = false; await until(v => v.phase === 'paused', 100); const left = view.left; await advance(3000, 500); assert.equal(view.left, left);
        worn = true; await until(v => v.phase === 'live', 100);
      }
      // The room charges the big cake with taps, at a thumb's pace.
      await until(v => v.stage === 'charge', 250); let taps = (held.get(thrower.id) as { m: number }).m;
      await until(v => { void hold(thrower.id, { m: ++taps }); return v.stage === 'cake'; }, 100, 8000); assert(view.kt[by * KT.size + KT.pumps] > 20, `${view.kt[by * KT.size + KT.pumps]} taps counted`); assert.equal(view.cake[1], CAKE.tiers);
      const cake = view.shots.find(item => item.kind === 'cake')!; assert.equal(cake.tiers, CAKE.tiers);
      // Turn one stands there and is buried. Turn two has no hands in view, and pinches as it arrives.
      if (turn === 2) { await until(() => now >= cake.t0 + 2300, 50); selects++; }
      await until(v => v.results.some(result => result.id === cake.id), 50, 5000); const landed = view.results.find(result => result.id === cake.id)!;
      assert.equal(landed.verdict, turn === 1 ? 'land' : 'punch'); assert.equal(view.tally.cake, turn === 1 ? -1 : 1);
      if (turn === 1) { assert.equal(view.clean, 0); assert.equal(view.turnScores[by], POINTS.hit + POINTS.cakeLand + CAKE.tiers); } else assert.equal(view.turnScores[w], PLAN.quick.clean - 1 + POINTS.cakePunch + CAKE.tiers);
      await until(v => v.phase === 'recap', 250); assert.equal(view.left, 0); assert.equal(base.clip?.replay.kind, 'cake', 'the turn’s best moment comes back for the replay'); assert.equal(base.clip?.replay.verdict, landed.verdict);
      await until(v => v.phase !== 'recap', 500);
    }
    assert.equal(view.phase, 'finale'); assert.equal(base.wearer, -1); assert(base.show && base.show.clips.length >= 1 && base.show.awards.length >= 1, 'the evening ends with a show'); assert.equal(view.scores.length, 2); assert(view.scores.every(score => score > 0));
    assert.match((await mia.peer.act(roundId, { type: 'again', turn: 1 })).reason, /turn is over/);
    // Left alone, the finale hands over to the platform's results: people only.
    for (let i = 0; i < 400 && !tv.packets.some(packet => packet.type === 'round.results'); i++) { now += 500; pose(); await glasses.peer.flush(); await delay(12); }
    const results = await tv.take('round.results', packet => packet.roundId === roundId), outcome = results.outcome;
    assert(outcome.complete); assert.deepEqual(outcome.rows.map((row: any) => row.playerId).sort(), [mia.id, jo.id].sort()); assert.deepEqual(outcome.rows.map((row: any) => row.score).sort(), [...view.scores].sort());
    assert(!outcome.rows.some((row: any) => row.playerId === glasses.id), 'the glasses are a device, not a person');
    // Play again: same room, same seats, the glasses still the glasses.
    const before = room.roomView().revision; tv.send('game.select', { gameId: 'duck-duck-splat', settings });
    const again = (await tv.take('room.state', packet => packet.room.revision > before && packet.room.phase === 'lobby' && packet.room.roundId === null)).room;
    assert.deepEqual(again.players.map((player: any) => player.id), [glasses.id, mia.id, jo.id]); assert.equal(room.roomView().code, created.room.code);
  } finally { await room.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
});

test('real room: a screen that connects or reconnects is told the room’s own clock, before it has joined', async () => {
  // The replay and the show are timed from the server's clock. A screen's first ping goes out before it has joined a room, so the
  // hub answers it: with the clock the rooms run on, or a recorded room (a stepped clock) plays the show to nobody after a reconnect.
  const server = createServer(), hub = createRoomHub(server, [{ manifest, rules }], { roomOptions: { now: () => 123456 } });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  try {
    const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); await new Promise<void>(resolve => peer.socket.once('open', resolve));
    peer.send('clock.ping', { clientTime: 7 }); assert.equal((await peer.take('clock.pong')).serverTime, 123456); peer.socket.close();
  } finally { await hub.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
