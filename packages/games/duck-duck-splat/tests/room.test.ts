/**
 * A whole game over real sockets: the platform's room server, a TV, a headset seat that streams stamped poses as held
 * input, and two phone seats that throw, tap and wipe with held counters. Needs the platform checkout around the games repository.
 * The seats join as the owner reported it on 2026-12-14: a phone first, then the glasses. The glasses seat wears throughout.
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

test('real room: a phone joins and readies first, then the glasses: the glasses seat wears every turn, scores and is in the results, and going again keeps the same wearer', async () => {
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
    // Mia joins on her phone and says so by tapping Ready, before anybody has joined as the glasses: the host cannot start.
    const mia = await seat('Mia'); mia.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    await tv.take('room.state', packet => packet.room.players.length === 1 && packet.room.players[0].ready);
    tv.send('round.start'); assert.match((await tv.take('error')).reason, /No glasses yet/);
    // Then Josh joins as the glasses, and Jo on another phone.
    const glasses = await seat('Josh'), jo = await seat('Jo');
    glasses.peer.send('lobby.choice', { lobbyId: lobby.lobbyId, payload: { xr: 'headset', standIn: true } }); glasses.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId }); jo.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    const seated = (await tv.take('room.state', packet => packet.room.players.length === 3 && packet.room.players.every((player: any) => player.ready) && packet.room.players.some((player: any) => player.lobbyChoice?.xr === 'headset'))).room;
    assert.deepEqual(seated.players.find((player: any) => player.id === glasses.id).lobbyChoice, { xr: 'headset', standIn: true });
    tv.send('round.start'); const preparing = await tv.take('round.prepare'), roundId = preparing.roundId as string, screens = [tv, glasses.peer, mia.peer, jo.peer];
    for (const peer of screens) peer.send('round.ready', { roundId });
    const first = await tv.take('game.snapshot', packet => packet.roundId === roundId);
    // The roster and who stands where ride on a socket's first snapshot and again whenever they change.
    let base = first.publicView.base as View['base'], view = { ...first.publicView, base } as View;
    assert.deepEqual(base.roster.map(person => person.name), ['Josh', 'Mia', 'Jo'], 'the wearer first, under the name they joined with, then the phones'); assert.equal(base.headset, glasses.id); assert.equal(base.length, 'quick'); assert.equal(view.phase, 'handoff'); assert.equal(first.privateView, null);
    assert.equal(base.roster[base.wearer].id, glasses.id, 'the first to join is not the first to wear'); assert.deepEqual(base.turnOf, [1, 3]); assert.deepEqual(base.throwers.map(index => base.roster[index].id), [mia.id, jo.id]);

    // The headset: a head at `head`, stamped with the server clock, sent as held input. `selects` is the pinch counter.
    let head: Vec3 = [0, 1.6, 0], selects = 0, worn = true;
    const pose = () => glasses.peer.send('input.state', { roundId, seq: ++glasses.peer.seq, payload: { k: 'h', t: now, p: packPose({ ...restPose('standin'), worn, selects, head: { p: head, q: [0, 0, 0, 1] } }) } });
    const wore = new Set<string>(), read = (packet: Packet) => { base = packet.publicView.base ?? base; if (base.wearer >= 0) wore.add(base.roster[base.wearer].id); return view = { ...packet.publicView, base } as View; };
    /** Move the fake clock on in steps the simulation keeps up with, streaming poses, and return the TV's latest view. */
    const advance = async (ms: number, step = 50) => {
      for (const end = now + ms; now < end;) { now += Math.min(step, end - now); pose(); await glasses.peer.flush(); await delay(7); }
      const latest = await tv.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now);
      // The TV is sent more snapshots than this looks at, and the roster and who stands where ride only on the one where they changed: the ones passed over are read for that.
      tv.packets = tv.packets.filter(packet => !(packet.type === 'game.snapshot' && packet.roundId === roundId && packet.serverTime < now && read(packet)));
      return read(latest);
    };
    const until = async (done: (view: View) => boolean, step = 50, limitMs = 60000) => { for (const start = now; !done(await advance(step, step));) if (now - start > limitMs) throw Error(`Stuck in ${view.phase} ${view.stage}`); return view; };
    const phones = { [mia.id]: mia.peer, [jo.id]: jo.peer }, held = new Map<string, Record<string, unknown>>();
    /** A phone's whole held state: counters for throws, taps and wipes, and the aim while a finger is down. */
    const hold = async (id: string, change: Record<string, unknown>) => { const next = { k: 'p', n: 0, f: [0, 1.6], m: 0, w: 0, s: 0, o: 0, c: 0, ...held.get(id), ...change }; if (!('a' in change)) delete (next as Record<string, unknown>).a; held.set(id, next); phones[id].send('input.state', { roundId, seq: ++phones[id].seq, payload: next }); await phones[id].flush(); return next as { n: number; m: number; w: number }; };

    for (let turn = 1; turn <= 3; turn++) {
      await until(v => v.phase === 'ready'); assert.equal(view.turn, turn); assert.deepEqual(base.turnOf, [turn, 3]);
      const w = base.wearer, by = base.throwers[0], wearer = base.roster[w], thrower = base.roster[by]; assert.equal(wearer.id, glasses.id, 'the same wearer every turn'); assert.equal(thrower.id, mia.id); assert.equal(view.skipAt, 0, 'no phone can skip a wearer who has the glasses on');
      assert.equal(unpackPose(view.pose!).head.p[1], 1.6, 'the TV receives the wearer’s pose');
      // Nothing about the glasses is on a phone: no starting the turn, no wearer's choices.
      assert.match((await phones[thrower.id].act(roundId, { type: 'start', turn })).reason, /Choose an action/); assert.match((await phones[thrower.id].act(roundId, { type: 'gentle', turn })).reason, /whoever wears/);
      selects++; await until(v => v.phase === 'live');
      // The last turn is left to play itself out: the wearer stands there, nobody throws, and the big one lands.
      if (turn === 3) { await until(v => v.phase === 'recap', 250); await until(v => v.phase !== 'recap', 500); break; }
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
    // Three turns were set and three were played, all by the glasses seat. The game ends with a show, and the wearer has a score.
    assert.equal(view.phase, 'finale'); assert.equal(view.turn, 3); assert.equal(base.wearer, -1); assert(base.show && base.show.clips.length >= 1 && base.show.awards.length >= 1, 'the game ends with a show'); assert.equal(view.scores.length, 3); assert(view.scores[0] > 0 && view.scores[1] > 0);
    assert.match((await mia.peer.act(roundId, { type: 'again', turn: 1 })).reason, /turn is over/);
    // Same again, from a phone: another game inside the round, from nothing, with the same wearer.
    assert.equal((await jo.peer.act(roundId, { type: 'again', turn: view.turn })).accepted, true); await advance(100);
    assert.equal(base.roster[base.wearer].id, glasses.id); assert.deepEqual(base.turnOf, [1, 3]); assert.equal(view.turn, 4); assert.deepEqual(view.scores, [0, 0, 0]);
    // The glasses are put down. After a wait a phone can move the room on, to the wearer's next turn each time: nobody is handed the glasses.
    worn = false; assert.match((await mia.peer.act(roundId, { type: 'skip', turn: 4 })).reason, /Give them a moment/);
    for (const [turn, { peer }] of [[4, mia], [5, jo]] as const) { await until(v => v.skipAt > 0 && now >= v.skipAt, 500, 70000); assert.equal((await peer.act(roundId, { type: 'skip', turn })).accepted, true); await advance(100); assert.equal(view.turn, turn + 1); assert.equal(view.phase, 'handoff'); assert.equal(base.roster[base.wearer].id, glasses.id); assert.deepEqual(base.turnOf, [turn - 2, 3]); }
    // Picked up again for the last turn, which plays itself out.
    worn = true; await until(v => v.phase === 'ready'); selects++; await until(v => v.phase === 'recap', 250); await until(v => v.phase !== 'recap', 500); assert.equal(view.phase, 'finale'); assert(view.scores[0] > 0);
    // Left alone, the finale hands over to the platform's results: everybody who played, the wearer among them.
    for (let i = 0; i < 400 && !tv.packets.some(packet => packet.type === 'round.results'); i++) { now += 500; pose(); await glasses.peer.flush(); await delay(12); }
    const results = await tv.take('round.results', packet => packet.roundId === roundId), outcome = results.outcome;
    assert(outcome.complete); assert.deepEqual(outcome.rows.map((row: any) => row.playerId).sort(), [glasses.id, mia.id, jo.id].sort()); assert.deepEqual(outcome.rows.map((row: any) => row.score).sort(), [...view.scores].sort());
    assert.equal(outcome.rows.find((row: any) => row.playerId === glasses.id).score, view.scores[0], 'whoever joined as the glasses is a player with a row of their own');
    // From the first snapshot to the last, on every screen: the wearer was the glasses seat, and no phone was sent a view of its own.
    assert.deepEqual([...wore], [glasses.id]);
    for (const { peer } of [mia, jo]) { const shots = peer.packets.filter(packet => packet.type === 'game.snapshot'); assert(shots.length > 100); assert(shots.every(packet => packet.privateView === null && (!packet.publicView.base || packet.publicView.base.wearer < 0 || packet.publicView.base.roster[packet.publicView.base.wearer].id === glasses.id))); }
    // Play again: same room, same seats. The phones are ready first again, and the glasses seat still wears.
    const before = room.roomView().revision; tv.send('game.select', { gameId: 'duck-duck-splat', settings });
    const again = (await tv.take('room.state', packet => packet.room.revision > before && packet.room.phase === 'lobby' && packet.room.roundId === null)).room;
    assert.deepEqual(again.players.map((player: any) => player.id), [mia.id, glasses.id, jo.id]); assert.equal(room.roomView().code, created.room.code);
    for (const { peer } of [mia, jo, glasses]) peer.send('room.ready', { ready: true, lobbyId: again.lobbyId });
    await tv.take('room.state', packet => packet.room.lobbyId === again.lobbyId && packet.room.players.every((player: any) => player.ready));
    tv.send('round.start'); const next = (await tv.take('round.prepare')).roundId as string; assert.notEqual(next, roundId); for (const peer of screens) peer.send('round.ready', { roundId: next });
    const opening = (await tv.take('game.snapshot', packet => packet.roundId === next)).publicView as View;
    assert.equal(opening.base.roster[opening.base.wearer].id, glasses.id); assert.deepEqual(opening.base.turnOf, [1, 3]); assert.equal(opening.phase, 'handoff');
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
