/** The fullest room over real sockets: a TV, the glasses and eight phones, through the platform's room server with a fake clock. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createRoomServer } from '../../../../../apps/party-server/src/room-server';
import { packPose, quatFromYawPitch, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { manifest } from '../src/manifest';
import { DRIVE, FLAT, type View } from '../src/model';
import { rules } from '../src/server';

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
type Packet = Record<string, any>;
class Peer {
  packets: Packet[] = []; sequence = 0;
  constructor(public socket: WebSocket) { socket.on('message', data => this.packets.push(JSON.parse(data.toString()))); socket.on('error', () => {}); }
  send(type: string, payload: Record<string, unknown> = {}) { this.socket.send(JSON.stringify({ v: '1.0', type, ...payload })); }
  async take(type: string, predicate: (packet: Packet) => boolean = () => true): Promise<Packet> {
    for (let attempt = 0; attempt < 1200; attempt++) {
      const index = this.packets.findIndex(packet => packet.type === type && predicate(packet));
      if (index >= 0) { const [found] = this.packets.splice(index, 1); this.packets = this.packets.filter(packet => packet.type !== 'game.snapshot' || packet.serverTime > (found.serverTime ?? 0)); return found; }
      await delay(5);
    }
    throw Error(`Timed out waiting for ${type}: ${JSON.stringify(this.packets.filter(packet => packet.type === 'error'))}`);
  }
  /** A reliable action through the game's windowed history, as the browser session sends it. */
  async act(roundId: string, payload: unknown): Promise<Packet> { const actionId = String(++this.sequence); this.send('game.action', { roundId, actionId, retireThrough: this.sequence - 1, payload }); return this.take('action.ack', packet => packet.actionId === actionId); }
}
const NAMES = ['Ann', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];

test('Tiny Town Tantrum real room: the glasses, eight phones and a TV; a slam and a stick travel the sockets, the glasses go round all eight, and the platform gets a result', async () => {
  let now = 1000;
  const server = createServer(), room = createRoomServer(server, [{ manifest, rules, actionLimits: { perPlayer: 256, maxBytes: 256, history: 'window' } }], { now: () => now, tickMs: 5, startDelayMs: 0, prepareTimeoutMs: 20000 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  const connect = async () => { const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); await new Promise<void>(resolve => peer.socket.once('open', resolve)); return peer; };
  try {
    const tv = await connect(); tv.send('room.create'); const created = await tv.take('room.welcome');
    tv.send('game.select', { gameId: manifest.id, settings: { seconds: 60 } }); let lobby = (await tv.take('room.state', packet => packet.room.gameId === manifest.id && packet.room.phase === 'lobby')).room;
    const join = async (name: string) => { const peer = await connect(); peer.send('room.join', { code: created.room.code, name }); return { name, peer, id: (await peer.take('room.welcome')).playerId as string }; };
    const specs = await join('Glasses'), phones: Awaited<ReturnType<typeof join>>[] = []; for (const name of NAMES) phones.push(await join(name));
    const everyone = (packet: Packet) => packet.room.players.length === 9 && packet.room.players.every((player: Packet) => player.ready);
    // No glasses yet: the start is refused.
    for (const seat of [specs, ...phones]) seat.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    await tv.take('room.state', everyone); tv.send('round.start'); assert.match((await tv.take('error')).reason, /glasses/i);
    lobby = room.roomView(); specs.peer.send('room.ready', { ready: false, lobbyId: lobby.lobbyId }); await tv.take('room.state', packet => packet.room.players[0]?.ready === false);
    specs.peer.send('lobby.choice', { lobbyId: lobby.lobbyId, payload: { xr: 'headset', standIn: true } }); specs.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    await tv.take('room.state', packet => everyone(packet) && !!packet.room.players[0].lobbyChoice);
    tv.send('round.start'); const roundId = (await tv.take('round.prepare')).roundId as string, screens = [tv, specs.peer, ...phones.map(phone => phone.peer)];
    for (const peer of screens) peer.send('round.ready', { roundId });
    const opening = (await tv.take('game.snapshot', packet => packet.roundId === roundId)).publicView as View;
    assert.equal(opening.phase, 'handoff'); assert.equal(opening.headsetId, specs.id); assert.deepEqual(opening.roster.map(seat => seat.name), NAMES); assert(opening.roster.every(seat => !seat.bot), 'eight people leave no room for computer drivers');
    assert.equal(opening.drivers.length, 7); assert.equal(opening.turns, 8); assert.equal(opening.drivers.includes(opening.wearer!), false);

    let seq = 0, hand: Vec3 | null = null;
    /** The glasses' held input: a worn headset over the near edge, with at most a right hand. */
    const wear = (worn = true) => specs.peer.send('input.state', { roundId, seq: ++seq, payload: { k: 'h', t: now, p: packPose({ ...restPose(), worn, head: { p: [0, .72, .55], q: quatFromYawPitch(0, -.9) }, ray: { o: [0, .72, .55], d: [0, -.78, -.62] }, ...(hand ? { hands: { right: [hand[0], hand[1], hand[2] - .08] }, palms: { right: hand }, open: { right: true } } : {}) }) } });
    /** A snapshot leaves out the roster and the drivers until they change (the manifest's snapshot cache): keep the last ones, as a screen does. */
    let merged = opening; const read = (packet: Packet) => merged = { ...merged, ...packet.publicView };
    /** Step the fake clock; every screen must be sent the same public view at the new time. */
    const advance = async (ms = 100, step = 100) => {
      for (let left = ms; left > 0; left -= step) { now += step; wear(); const shots = await Promise.all(screens.map(peer => peer.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now))); for (const shot of shots) assert.equal(shot.privateView, null); assert.deepEqual(shots[9].publicView, shots[0].publicView, 'a phone and the TV are sent the same view'); read(shots[0]); }
      return merged;
    };
    const until = async (done: (view: View) => boolean, maxMs = 120000) => { for (let waited = 0; ; waited += 100) { const view = await advance(); if (done(view)) return view; assert(waited < maxMs, 'timed out'); } };

    let view = await until(seen => seen.phase === 'ready');
    const giant = phones.find(phone => phone.id === view.wearer)!, driver = phones.find(phone => phone.id !== view.wearer)!, me = () => view.cars[view.drivers.indexOf(driver.id)];
    assert.equal((await driver.peer.act(roundId, { kind: 'start', turn: view.turn })).accepted, false, 'only the giant says there is room');
    // With people in the room the turn never starts by itself: arms are about to swing.
    view = await advance(35000, 500); assert.equal(view.phase, 'ready');
    assert.equal((await giant.peer.act(roundId, { kind: 'start', turn: view.turn })).accepted, true); view = await advance(); assert.equal(view.phase, 'live'); assert.equal(view.remainingMs, 60000 - 100);

    // A held stick drives a vehicle; letting go stops it.
    const from = me(); driver.peer.send('input.state', { roundId, seq: 1, payload: { k: 'd', x: from[0] > 0 ? -100 : 100, z: 0, b: 0 } }); view = await advance(1500);
    assert(Math.abs(me()[0] - from[0]) > 60, 'a second and a half on the stick moves the vehicle'); driver.peer.send('input.release', { roundId, seq: 2 }); view = await advance(500);
    // The giant's hand: raised over that vehicle, then brought down flat in a fifth of a second. Stamped samples, one a snapshot.
    const [x, z] = [me()[0] / 1000, me()[1] / 1000]; hand = [x, .3, z]; view = await advance(200, 40);
    for (let step = 1; step <= 5; step++) { hand = [x, .3 - .27 * step / 5, z]; view = await advance(40, 40); } view = await advance(120, 40);
    assert(view.events.some(event => event.k === 'squash' && event.by === driver.id), 'the slam squashed the vehicle under it'); assert.equal(me()[4], FLAT);
    // The hand stays where it landed: nothing more happens, and the vehicle pops back.
    const squashed = view.tally.squashed; view = await until(seen => seen.cars[seen.drivers.indexOf(driver.id)][4] === DRIVE, 8000); assert.equal(view.tally.squashed, squashed, 'a resting palm squashes nothing more');
    hand = null;
    // The glasses come off: the turn pauses, and picks up when they are back.
    specs.peer.send('input.release', { roundId, seq: ++seq }); const before = view.remainingMs;
    for (let waited = 0; view.phase !== 'paused'; waited += 100) { now += 100; view = read(await tv.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now)); assert(waited < 10000, 'the turn should pause'); }
    assert.equal(view.pose, null); view = await until(seen => seen.phase === 'live'); assert(before - view.remainingMs < 5000, 'the clock waited for the glasses');
    // Nobody delivers a battery: the clock runs out and the tantrum wins the turn.
    view = await until(seen => seen.phase === 'recap'); assert.equal(view.won, 'giant'); const mine = view.roster.findIndex(seat => seat.id === giant.id);
    assert(view.gains![mine] >= 160, 'the giant banks the survival bonus and the squash'); assert.equal(view.tally.squashed, squashed);

    // The glasses go round: each of the other seven is named once, and passes from their own phone.
    const giants = [giant.id];
    for (let turn = 2; turn <= 8; turn++) {
      view = await until(seen => seen.turn === turn && (seen.phase === 'handoff' || seen.phase === 'ready')); const wearer = view.wearer, next = phones.find(phone => phone.id === wearer)!; giants.push(next.id);
      const other = phones.find(phone => phone.id !== next.id)!; assert.match((await other.peer.act(roundId, { kind: 'skip', turn })).reason, /Give them a moment/);
      assert.equal((await next.peer.act(roundId, { kind: 'skip', turn })).accepted, true);
    }
    assert.equal(new Set(giants).size, 8, 'everyone is the giant once');
    view = await until(seen => seen.phase === 'finale'); assert(view.scores[mine] >= 160); assert.equal(Math.max(...view.scores), view.scores[mine]);
    for (let waited = 0; room.roomView().phase !== 'results'; waited += 100) { now += 100; await delay(6); assert(waited < 40000, 'the round should complete'); }
    const result = (await tv.take('round.results', packet => packet.roundId === roundId)).outcome;
    assert.deepEqual(result.rows.map((row: Packet) => row.playerId).sort(), phones.map(phone => phone.id).sort()); assert.deepEqual(result.winners, [giant.id]);
  } finally { room.close(); await new Promise(resolve => server.close(resolve)); }
});
