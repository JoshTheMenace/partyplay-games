/**
 * A whole evening over real sockets: the platform's room server, a TV, a headset seat that streams stamped poses as held
 * input, and two phone seats that throw with reliable actions. Needs the platform checkout around the games repository.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createRoomServer } from '../../../../../apps/party-server/src/room-server';
import { packPose, restPose, unpackPose, type Vec3 } from '../../../party-xr/src/index';
import { manifest } from '../src/manifest';
import type { View } from '../src/model';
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
  const server = createServer(), room = createRoomServer(server, [{ manifest, rules, actionLimits: { perPlayer: 256, maxBytes: 1024, history: 'window' } }], { now: () => now, tickMs: 5, startDelayMs: 0, prepareTimeoutMs: 20000 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  const connect = async () => { const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); await new Promise<void>(resolve => peer.socket.once('open', resolve)); return peer; };
  try {
    const tv = await connect(); tv.send('room.create'); const created = await tv.take('room.welcome'); assert.equal(created.playerId, null, 'the TV is a display, not a seat');
    tv.send('game.select', { gameId: 'duck-duck-splat', settings: { turnSeconds: 30, bots: 'none' } });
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
    // The roster and booth order ride on a socket's first snapshot and again whenever they change.
    let base = first.publicView.base as View['base'], view = { ...first.publicView, base } as View;
    assert.deepEqual(base.roster.map(person => person.name).sort(), ['Jo', 'Mia']); assert.equal(base.headset, glasses.id); assert.equal(view.phase, 'handoff'); assert.equal(first.privateView, null);

    // The headset: a head at `head`, stamped with the server clock, sent as held input. `selects` is the pinch counter.
    let head: Vec3 = [0, 1.6, 0], selects = 0, worn = true;
    const pose = () => glasses.peer.send('input.state', { roundId, seq: ++glasses.peer.seq, payload: { k: 'h', t: now, p: packPose({ ...restPose('standin'), worn, selects, head: { p: head, q: [0, 0, 0, 1] } }) } });
    const read = (packet: Packet) => { base = packet.publicView.base ?? base; return view = { ...packet.publicView, base } as View; };
    /** Move the fake clock on in steps the simulation keeps up with, streaming poses, and return the TV's latest view. */
    const advance = async (ms: number, step = 50) => {
      for (const end = now + ms; now < end;) { now += Math.min(step, end - now); pose(); await glasses.peer.flush(); await delay(7); }
      return read(await tv.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now));
    };
    const until = async (done: (view: View) => boolean, step = 50, limitMs = 60000) => { for (const start = now; !done(await advance(step, step));) if (now - start > limitMs) throw Error(`Stuck in ${view.phase}`); return view; };

    for (let turn = 1; turn <= 2; turn++) {
      await until(v => v.phase === 'ready'); assert.equal(view.turn, turn);
      const wearer = base.roster[base.wearer], thrower = base.roster[base.throwers[0]], phones = { [mia.id]: mia.peer, [jo.id]: jo.peer }; assert.equal(base.throwers.length, 1); assert.notEqual(wearer.id, thrower.id);
      assert.equal(unpackPose(view.pose!).head.p[1], 1.6, 'the TV receives the wearer’s pose');
      assert.match((await phones[thrower.id].act(roundId, { type: 'start', turn })).reason, /Only the person wearing/);
      if (turn === 1) { selects++; await until(v => v.phase === 'live'); } else assert.equal((await phones[wearer.id].act(roundId, { type: 'start', turn })).accepted, true, 'the wearer’s own phone starts the turn');
      await until(v => v.phase === 'live' && now >= v.hands[base.throwers[0]][0], 100);
      // The slingshot stretching is public, so the wearer and the TV see who is taking aim.
      phones[thrower.id].send('input.state', { roundId, seq: ++phones[thrower.id].seq, payload: { k: 'p', u: .1, v: 1.5 } }); await phones[thrower.id].flush();
      assert.deepEqual((await advance(50)).pulls, [base.throwers[0], 100, 1500]);
      phones[thrower.id].send('input.release', { roundId, seq: ++phones[thrower.id].seq });
      // A pie at a head that stands still: a hit for the thrower.
      assert.equal((await phones[thrower.id].act(roundId, { type: 'throw', turn, u: 0, v: 1.6 })).accepted, true);
      const shot = (await advance(50)).shots[0]; assert.equal(shot.by, base.throwers[0]); assert.equal(view.pulls.length, 0);
      assert.match((await phones[thrower.id].act(roundId, { type: 'throw', turn, u: 0, v: 1.6 })).reason, /reloading/);
      assert.match((await phones[wearer.id].act(roundId, { type: 'throw', turn, u: 0, v: 1.6 })).reason, /wearing the glasses/);
      assert.match((await phones[thrower.id].act(roundId, { type: 'throw', turn: turn + 5, u: 0, v: 1.6 })).reason, /turn is over/);
      await until(v => v.results.some(result => result.id === shot.id), 50, 4000);
      assert.equal(view.results.find(result => result.id === shot.id)!.verdict, 'hit'); assert.equal(view.scores[base.throwers[0]], turn === 1 ? 3 : view.scores[base.throwers[0]]); assert.equal(view.tally.hits, 1);
      // The next one is dodged: the wearer leans half a metre while it is in the air.
      await until(v => now >= v.hands[base.throwers[0]][0], 100);
      assert.equal((await phones[thrower.id].act(roundId, { type: 'throw', turn, u: 0, v: 1.6 })).accepted, true);
      const second = (await advance(50)).shots[0], launched = now;
      await until(v => { head = [Math.min(.55, Math.max(0, (now - launched - 300) / 400 * .55)), 1.6, 0]; return v.results.some(result => result.id === second.id); }, 50, 4000);
      assert.equal(view.results.find(result => result.id === second.id)!.verdict, 'dodge'); assert.equal(view.turnScores[base.wearer], 1); head = [0, 1.6, 0];
      if (turn === 1) {
        // Glasses off: the clock stops, the room says so, and it carries on when they are back.
        worn = false; await until(v => v.phase === 'paused', 100); const left = view.left; await advance(3000, 500); assert.equal(view.left, left);
        assert.match((await phones[thrower.id].act(roundId, { type: 'throw', turn, u: 0, v: 1.6 })).reason, /Paused/);
        worn = true; await until(v => v.phase === 'live', 100);
      }
      // Nothing else happens: big steps to the end of the turn. The simulation drops steps it cannot keep up with; the clock does not.
      await until(v => v.phase === 'recap', 500); assert.equal(view.left, 0); assert.deepEqual([view.tally.hits, view.tally.dodges], [1, 1]);
      await until(v => v.phase !== 'recap', 500);
    }
    assert.equal(view.phase, 'finale'); assert.equal(view.base.wearer, -1); assert.deepEqual([...view.scores].sort(), [4, 4], 'each person: one dodge in the glasses, one hit on the other');
    assert.match((await mia.peer.act(roundId, { type: 'again', turn: 1 })).reason, /turn is over/);
    // Left alone, the finale hands over to the platform's results: people only, and it is a tie.
    for (let i = 0; i < 60 && !tv.packets.some(packet => packet.type === 'round.results'); i++) { now += 500; pose(); await glasses.peer.flush(); await delay(12); }
    const results = await tv.take('round.results', packet => packet.roundId === roundId), outcome = results.outcome;
    assert(outcome.complete); assert.deepEqual(outcome.rows.map((row: any) => row.playerId).sort(), [mia.id, jo.id].sort()); assert.deepEqual(outcome.rows.map((row: any) => row.rank), [1, 1]); assert.equal(outcome.winners.length, 2);
    assert(!outcome.rows.some((row: any) => row.playerId === glasses.id), 'the glasses are a device, not a person');
    // Play again: same room, same seats, the glasses still the glasses.
    const before = room.roomView().revision; tv.send('game.select', { gameId: 'duck-duck-splat', settings: { turnSeconds: 30, bots: 'none' } });
    const again = (await tv.take('room.state', packet => packet.room.revision > before && packet.room.phase === 'lobby' && packet.room.roundId === null)).room;
    assert.deepEqual(again.players.map((player: any) => player.id), [glasses.id, mia.id, jo.id]); assert.equal(room.roomView().code, created.room.code);
  } finally { await room.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
