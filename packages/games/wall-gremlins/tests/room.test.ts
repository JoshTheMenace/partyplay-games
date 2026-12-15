/** One wearer, over real sockets: a phone joins and readies before the glasses do, and the glasses seat still wears every turn of every game. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createRoomServer } from '../../../../../apps/party-server/src/room-server';
import { SnapshotDecoder } from '../../../party-contract/src/snapshot-cache';
import { packPose, restPose } from '../../../party-xr/src/pose';
import { manifest } from '../src/manifest';
import { TUNING, type View } from '../src/model';
import { rules } from '../src/server';

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
type Packet = Record<string, any>;
class Peer {
  packets: Packet[] = []; view: View | null = null; sequence = 0; decoder = new SnapshotDecoder(); check: (shot: Packet) => void = () => {};
  // Who is playing and the standings travel only when they change: a screen puts each snapshot back together, as the browser client does.
  constructor(public socket: WebSocket) { socket.on('message', data => { const packet = JSON.parse(data.toString()); if (packet.type !== 'game.snapshot') return void this.packets.push(packet); const shot = this.decoder.decode(packet, manifest.snapshotCache) ?? packet; this.view = shot.publicView; this.check(shot); }); socket.on('error', () => {}); }
  send(type: string, payload: Record<string, unknown> = {}) { this.socket.send(JSON.stringify({ v: '1.0', type, ...payload })); }
  async take(type: string, predicate: (packet: Packet) => boolean = () => true): Promise<Packet> {
    for (let attempt = 0; attempt < 800; attempt++) { const index = this.packets.findIndex(packet => packet.type === type && predicate(packet)); if (index >= 0) return this.packets.splice(index, 1)[0]; await delay(5); }
    throw Error(`Timed out waiting for ${type}: ${JSON.stringify(this.packets.filter(packet => packet.type === 'error'))}`);
  }
  async act(roundId: string, payload: unknown): Promise<Packet> { const actionId = String(++this.sequence); this.send('game.action', { roundId, actionId, retireThrough: this.sequence - 1, payload }); return this.take('action.ack', packet => packet.actionId === actionId); }
}

test('Wall Gremlins real room: a phone joins and readies first, then the glasses; the glasses seat wears every turn, scores, and still wears after Play again', async () => {
  let now = 1_000_000;
  const server = createServer(), room = createRoomServer(server, [{ manifest, rules, actionLimits: { perPlayer: 256, maxBytes: 256, history: 'window' } }], { now: () => now, tickMs: 5, startDelayMs: 0, prepareTimeoutMs: 20000, seed: () => 20261214 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  const peers: Peer[] = [], connect = async () => { const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); peers.push(peer); await new Promise<void>(resolve => peer.socket.once('open', resolve)); return peer; };
  try {
    const settings = { seconds: 60, turns: 2 }, tv = await connect(); tv.send('room.create'); const created = await tv.take('room.welcome');
    tv.send('game.select', { gameId: manifest.id, settings }); let lobby = (await tv.take('room.state', packet => packet.room.phase === 'lobby')).room;
    const join = async (name: string) => { const peer = await connect(); peer.send('room.join', { code: created.room.code, name }); return { peer, id: (await peer.take('room.welcome')).playerId as string }; };
    // The report: the phone is in the room and Ready before the glasses arrive.
    const ann = await join('Ann'); ann.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId }); await tv.take('room.state', packet => packet.room.players[0]?.ready);
    const glasses = await join('Glasses'), claim = () => { glasses.peer.send('lobby.choice', { lobbyId: lobby.lobbyId, payload: { xr: 'headset', standIn: true } }); glasses.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId }); };
    claim(); const seated = (await tv.take('room.state', packet => packet.room.players.length === 2 && packet.room.players.every((player: Packet) => player.ready))).room;
    assert.deepEqual(seated.players.map((player: Packet) => [player.name, player.lobbyChoice?.xr]), [['Ann', undefined], ['Glasses', 'headset']], 'the phone has the first seat');

    // Every snapshot every screen is sent, for both games: the wearer is the glasses seat and no phone is told anything else.
    const wrong = new Set<string>(); let shots = 0, roundId = '';
    const watch = (peer: Peer, label: string) => peer.check = shot => {
      const view = shot.publicView as View, running = view.turn.phase !== 'finale' && view.turn.phase !== 'done', say = (ok: boolean, what: string) => ok || wrong.add(`${label} ${view.turn.phase}: ${what}`);
      shots++; say(shot.privateView === null, 'a private view'); say(view.headsetId === glasses.id && view.turn.wearerName === 'Glasses', 'another wearer named'); say(view.turn.wearer === (running ? glasses.id : null), `wearer ${view.turn.wearer}`);
      say(view.people.length === 1 && view.people[0].id === ann.id && (!running || view.people[0].pack >= 0), 'the phone is not a gremlin'); say(!view.gremlins.some(gremlin => gremlin.id === glasses.id), 'the wearer among the gremlins'); say(view.turn.count === 2, `${view.turn.count} turns`);
    };
    const screens = [tv, ann.peer, glasses.peer]; screens.forEach((peer, index) => watch(peer, ['tv', 'phone', 'glasses'][index]));
    const begin = async () => { tv.send('round.start'); roundId = (await tv.take('round.prepare')).roundId; for (const peer of screens) { peer.view = null; peer.sequence = 0; peer.send('round.ready', { roundId }); } };
    let seq = 0;
    /** Move the clock a fifth of a second at a time, the stand-in headset reporting a worn pose, until the TV's view says so. */
    const reach = async (label: string, done: (view: View) => boolean, maxMs: number, worn = true) => {
      for (let passed = 0; passed <= maxMs; passed += 200) { if (tv.view && done(tv.view)) return tv.view; now += 200; if (worn) glasses.peer.send('input.state', { roundId, seq: seq++, payload: packPose({ ...restPose('standin'), worn: true, head: { p: [.1, 1.62, -.05], q: [0, 0, 0, 1] } }) }); await delay(8); }
      throw Error(`Timed out waiting for ${label}: ${JSON.stringify(tv.view?.turn)}`);
    };
    const refused = async (seat: { peer: Peer }, payload: unknown, reason: RegExp) => { const ack = await seat.peer.act(roundId, payload); assert.equal(ack.accepted, false); assert.match(ack.reason, reason); };
    /** One turn the wearer plays to the clock: only the glasses can start it. */
    const playTurn = async (index: number) => {
      let view = await reach('ready', value => value.turn.phase === 'ready' && value.turn.index === index, 12000); const turn = view.turn.id;
      await refused(ann, { k: 'start', turn }, /Put the glasses on first; then the wearer starts|Finish the lesson/); await refused(ann, { k: 'gentle', turn, on: true }, /Only the wearer/); await refused(ann, { k: 'pass', turn }, /a little longer|has the glasses on/);
      if (view.lesson) assert((await glasses.peer.act(roundId, { k: 'skip', turn })).accepted);
      assert((await glasses.peer.act(roundId, { k: 'start', turn })).accepted); view = await reach('live', value => value.turn.phase === 'live', 3000);
      await refused(glasses, { k: 'play', turn, kind: 'goo', node: 5 }, /wearer cannot play gremlin/); await refused(ann, { k: 'hop', turn, node: 1 }, /./);
      return reach('recap', value => value.turn.phase === 'recap', 100000);
    };

    await begin(); let view = await reach('first snapshot', value => value.turn.phase !== 'done', 1000);
    assert.equal(view.turn.wearer, glasses.id); assert.equal(view.turn.index, 0); assert.deepEqual(view.gremlins.map(gremlin => gremlin.bot), [false, true], 'one phone: a computer gremlin joins it');
    view = await playTurn(0); assert.equal(view.recap!.escaped, false);
    // Between the turns nothing is handed over: the same player is up again, in the next house.
    const firstHouse = view.turn.house; view = await reach('second turn', value => value.turn.index === 1, 12000); assert.notEqual(view.turn.phase, 'recap'); assert.equal(view.turn.wearer, glasses.id); assert.notEqual(view.turn.house, firstHouse);
    await playTurn(1); view = await reach('finale', value => value.turn.phase === 'finale', 12000);
    assert.deepEqual(view.standings.map(row => [row.name, row.wore]).sort(), [['Ann', false], ['Glasses', true]], 'the wearer has a row in the standings');
    // Another game inside the round, asked for by the phone: the glasses are still on the same head. A wearer who never starts can be skipped, to their own next turn and then the scores.
    assert((await ann.peer.act(roundId, { k: 'again', turn: view.turn.id })).accepted); view = await reach('a new game', value => value.turn.phase === 'handoff', 2000, false); assert.equal(view.turn.index, 0); assert.equal(view.turn.wearer, glasses.id);
    for (const index of [0, 1]) {
      view = await reach('a stuck turn', value => value.turn.index === index && value.turn.phase === 'handoff' && now - value.turn.phaseAt > TUNING.idleMs, TUNING.idleMs + 5000, false);
      assert.equal(view.turn.wearer, glasses.id); assert((await ann.peer.act(roundId, { k: 'pass', turn: view.turn.id })).accepted);
    }
    view = await reach('finale again', value => value.turn.phase === 'finale', 2000, false);
    // The platform's results: the configured two turns are done and the wearer is one of the rows.
    await reach('results', () => room.roomView().phase === 'results', 65000, false); const results = await tv.take('round.results', packet => packet.roundId === roundId);
    assert.equal(results.outcome.complete, true); assert.deepEqual(results.outcome.rows.map((row: Packet) => row.playerId).sort(), [ann.id, glasses.id].sort()); assert.match(results.outcome.rows.find((row: Packet) => row.playerId === glasses.id).label, /escapes · \d+ cogs?/);
    // Play again from the results: a fresh lobby and a fresh round, and the wearer is who it was.
    tv.send('game.select', { gameId: manifest.id, settings }); lobby = (await tv.take('room.state', packet => packet.room.phase === 'lobby' && packet.room.lobbyId !== lobby.lobbyId)).room;
    assert.deepEqual(lobby.players.map((player: Packet) => player.lobbyChoice?.xr), [undefined, 'headset'], 'the seats keep what they are');
    ann.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId }); claim(); await tv.take('room.state', packet => packet.room.lobbyId === lobby.lobbyId && packet.room.players.every((player: Packet) => player.ready));
    await begin(); view = await reach('the next game', value => value.turn.phase === 'ready', 5000); assert.equal(view.turn.wearer, glasses.id); assert.equal(view.turn.index, 0); assert.equal(view.lesson, null, 'the room remembers this wearer has had the lesson');
    await refused(ann, { k: 'start', turn: view.turn.id }, /Put the glasses on first; then the wearer starts/);
    assert(shots > 300, `${shots} snapshots were checked`); assert.deepEqual([...wrong], []);
  } finally { for (const peer of peers) peer.socket.terminate(); await room.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
