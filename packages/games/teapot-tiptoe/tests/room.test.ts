/**
 * A whole game over real sockets, through the platform's room server with a fake clock: a TV, two phones and a headset seat.
 * The seats join as the owner reported it on 2026-12-14: a phone first, then the glasses. The glasses seat is the giant throughout.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createRoomServer } from '../../../../../apps/party-server/src/room-server';
import { SnapshotDecoder } from '../../../party-contract/src/snapshot-cache';
import { packPose, restPose, type Vec3 } from '../../../party-xr/src/pose';
import { manifest } from '../src/manifest';
import { rules } from '../src/server';
import { houseOf } from '../src/houses';
import { upNext } from '../src/hud';
import { RULES, TALL, catchPoints, inSight, lookAt, players, readMice, readProps, readTune, type Own, type View } from '../src/model';

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
type Packet = Record<string, any>;
class Peer {
  packets: Packet[] = []; sequence = 0; decoder = new SnapshotDecoder(); check: (shot: Packet) => void = () => {};
  // Who is playing and the tuning travel only when they change: a screen puts each snapshot back together, as the browser client does.
  constructor(public socket: WebSocket) { socket.on('message', data => { const packet = JSON.parse(data.toString()), shot = packet.type === 'game.snapshot' ? this.decoder.decode(packet, manifest.snapshotCache) ?? packet : packet; if (packet.type === 'game.snapshot') this.check(shot); this.packets.push(shot); }); socket.on('error', () => {}); }
  send(type: string, payload: Record<string, unknown> = {}) { this.socket.send(JSON.stringify({ v: '1.0', type, ...payload })); }
  async take(type: string, predicate: (packet: Packet) => boolean = () => true): Promise<Packet> {
    for (let attempt = 0; attempt < 800; attempt++) {
      const index = this.packets.findIndex(packet => packet.type === type && predicate(packet));
      if (index >= 0) { const [found] = this.packets.splice(index, 1); this.packets = this.packets.filter(packet => packet.type !== 'game.snapshot' || packet.serverTime > (found.serverTime ?? 0)); return found; }
      await delay(5);
    }
    throw Error(`Timed out waiting for ${type}: ${JSON.stringify(this.packets.filter(packet => packet.type === 'error'))}`);
  }
  /** A reliable action through the game's windowed history, as the browser session sends it. */
  async act(roundId: string, payload: unknown): Promise<Packet> { const actionId = String(++this.sequence); this.send('game.action', { roundId, actionId, retireThrough: this.sequence - 1, payload }); return this.take('action.ack', packet => packet.actionId === actionId); }
}
/** A seated wearer south of the house, in the house's own measure at the size it starts at; the pose travels with that size. */
const SOUTH: Vec3 = [0, 2.4, 2.6], D = houseOf('dollhouse');
const pose = (head: Vec3, at: Vec3, worn = true, scale = .45) => ({ pose: packPose({ ...restPose(), worn, head: { p: head, q: lookAt(head, at) }, ray: { o: head, d: [0, -.6, -.8] } }), scale });

test('Teapot Tiptoe real room: a phone joins and readies first, then the glasses; the glasses seat is the giant in both hunts, scores and is in the results, the seeker’s screens are never sent a hidden mouse, and Play again keeps the same giant', async () => {
  let now = 1000;
  const server = createServer(), room = createRoomServer(server, [{ manifest, rules, actionLimits: { perPlayer: 256, maxBytes: 256, history: 'window' } }], { now: () => now, tickMs: 5, startDelayMs: 0, prepareTimeoutMs: 20000 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  const connect = async () => { const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); await new Promise<void>(resolve => peer.socket.once('open', resolve)); return peer; };
  try {
    const settings = { seconds: 45, hiders: 3, house: 'dollhouse' }, tv = await connect(); tv.send('room.create'); const created = await tv.take('room.welcome');
    tv.send('game.select', { gameId: manifest.id, settings }); let lobby = (await tv.take('room.state', packet => packet.room.gameId === manifest.id && packet.room.phase === 'lobby')).room;
    const join = async (name: string) => { const peer = await connect(); peer.send('room.join', { code: created.room.code, name }); return { peer, id: (await peer.take('room.welcome')).playerId as string }; };
    // The report: Ann is in the room on her phone and Ready before anybody has joined as the glasses. No glasses yet: the start is refused with a sentence the TV can show.
    const ann = await join('Ann'); ann.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId }); await tv.take('room.state', packet => packet.room.players[0]?.ready);
    tv.send('round.start'); assert.match((await tv.take('error')).reason, /No glasses yet/); lobby = room.roomView();
    const specs = await join('Glasses'), claim = () => { specs.peer.send('lobby.choice', { lobbyId: lobby.lobbyId, payload: { xr: 'headset', standIn: true } }); specs.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId }); }; claim();
    const bo = await join('Bo'), phones = [ann, bo], screens = [tv, specs.peer, ann.peer, bo.peer]; bo.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    const claimed = (await tv.take('room.state', packet => packet.room.players.length === 3 && packet.room.players.every((player: Packet) => player.ready))).room;
    assert.deepEqual(claimed.players.map((player: Packet) => [player.name, player.lobbyChoice]), [['Ann', undefined], ['Glasses', { xr: 'headset', standIn: true }], ['Bo', undefined]], 'the phone has the first seat');
    // Every snapshot every screen is sent, in both games: the giant is the glasses seat, nobody else is shown seeking, and a phone's own view is a mouse's.
    const wrong = new Set<string>(); let checked = 0, roundId = '';
    for (const [i, peer] of screens.entries()) peer.check = shot => {
      const view = shot.publicView as View, over = view.phase === 'finale' || view.phase === 'done', say = (ok: boolean, what: string) => ok || wrong.add(`${['tv', 'glasses', 'Ann', 'Bo'][i]} ${view.phase}: ${what}`); checked++;
      say(view.wearer === (over ? null : specs.id) && view.headset === specs.id, `wearer ${view.wearer}`); say(players(view).every(person => (person.role === 'seek') === (!over && person.id === specs.id)), 'somebody else seeks');
      say(i < 2 ? shot.privateView === null : (shot.privateView as Own).role === 'hide', 'a private view that is not a mouse’s'); say(view.of === 2, `${view.of} hunts`);
    };
    const begin = async () => { tv.send('round.start'); roundId = (await tv.take('round.prepare')).roundId; for (const peer of screens) { peer.sequence = 0; peer.send('round.ready', { roundId }); } };
    await begin(); const first = await tv.take('game.snapshot', packet => packet.roundId === roundId), opening = first.publicView as View;
    assert.equal(first.privateView, null); assert.equal(opening.phase, 'handoff'); assert.equal(opening.wearer, specs.id); assert.deepEqual(opening.cast.map(person => person.name), ['Glasses', 'Ann', 'Bo', 'Bot Pip'], 'two phones and one computer mouse make the three hiders');
    assert.equal((await specs.peer.take('game.snapshot', packet => packet.roundId === roundId)).privateView, null, 'the glasses have no private view');

    let seq = 0;
    const look = (head: Vec3, at: Vec3 = [0, 0, 0], worn = true) => specs.peer.send('input.state', { roundId, seq: ++seq, payload: pose(head, at, worn) });
    /** Step the fake clock and return what each screen was sent at the new time. */
    const advance = async (ms = 100) => {
      let shots: Packet[] = [];
      for (let left = ms; left > 0; left -= 100) { now += 100; shots = await Promise.all(screens.map(peer => peer.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now))); }
      const [tvShot, specsShot, annShot, boShot] = shots; assert.deepEqual(specsShot.publicView, tvShot.publicView, 'the glasses and the TV are sent the same view');
      return { view: tvShot.publicView as View, own: { [ann.id]: annShot.privateView as Own, [bo.id]: boShot.privateView as Own } };
    };
    const until = async (done: (view: View) => boolean, eye: Vec3 | null = SOUTH, maxMs = 120000) => { for (let waited = 0; ; waited += 100) { if (eye) look(eye); const shot = await advance(); if (done(shot.view)) return shot; assert(waited < maxMs, 'timed out'); } };

    // Malformed poses and impossible sizes are refused; a worn one settles into "ready".
    specs.peer.send('input.state', { roundId, seq: ++seq, payload: [1, 2, 3] }); assert.match((await specs.peer.take('error')).reason, /Invalid headset pose/);
    specs.peer.send('input.state', { roundId, seq: ++seq, payload: pose(SOUTH, [0, 0, 0], true, 5) }); assert.match((await specs.peer.take('error')).reason, /Invalid scale/);
    let shot = await until(view => view.phase === 'ready');
    // Two hunts, the same giant in both. Ann's mouse is driven in the first and Bo's in the second; both hide in both.
    for (const [turn, hider] of phones.entries()) {
      const turnId = turn + 1;
      assert.equal(shot.view.wearer, specs.id); assert.deepEqual([shot.view.turn, shot.view.nth, shot.view.of], [turnId, turnId, 2]); for (const phone of phones) assert.equal(shot.own[phone.id].role, 'hide');
      // Nobody on a phone can start the giant's hunt, or skip it while the glasses are on a head.
      for (const phone of phones) { assert.equal((await phone.peer.act(roundId, { t: 'start', turn: turnId })).accepted, false, 'a phone cannot start the hunt'); assert.match((await phone.peer.act(roundId, { t: 'pass', turn: turnId })).reason, /only once the glasses have been off/); }
      assert.equal((await specs.peer.act(roundId, { t: 'start', turn: turnId })).accepted, true);
      shot = await advance(); assert.equal(shot.view.sub, 'hide'); assert.deepEqual([shot.view.props, shot.view.mice, shot.view.crumbs, shot.view.dust], [[], [], [], []], 'nothing about the house during the hide'); assert(shot.view.hide > 44000, 'forty-five seconds to hide');
      for (const phone of phones) assert.equal(readMice(shot.own[phone.id].mice).length, 3, 'each phone sees all three mice');
      // The hider runs in from its mouse hole for a second on a held stick, then lets go.
      const me = () => readMice(shot.own[hider.id].mice).find(mouse => mouse.slot === shot.own[hider.id].me!.slot)!, from = me();
      hider.peer.send('input.state', { roundId, seq: 1 + turn * 10, payload: { x: from.x > 0 ? -.7 : .7, y: from.z > 0 ? -.7 : .7 } }); shot = await advance(1000);
      assert(Math.hypot(me().x - from.x, me().z - from.z) > .12, 'held input moves the mouse into the house'); hider.peer.send('input.release', { roundId, seq: 2 + turn * 10 });
      // The wearer warms up on the dust sheet meanwhile, and tunes the glasses: the new number reaches every screen.
      shot = await until(view => view.drill.length > 0); assert.equal((await specs.peer.act(roundId, { t: 'poke', turn: turnId, id: shot.view.drill[0] })).accepted, true); shot = await advance(); assert.equal(shot.view.popped, 1);
      assert.equal((await hider.peer.act(roundId, { t: 'tune', turn: turnId, key: 'pool', value: 40 })).accepted, false); assert.equal((await specs.peer.act(roundId, { t: 'tune', turn: turnId, key: 'pool', value: turn ? 30 : 40 })).accepted, true); shot = await advance();
      assert.equal(readTune(shot.view.tune).pool, turn ? 30 : 40); assert.equal(shot.view.cast.length, 4, 'and the cast is still there');
      const hideFrom = now; shot = await until(view => view.sub === 'hunt'); assert(now - hideFrom > 40000, 'the hide ran its length'); assert(readProps(shot.view.props).length >= 5, 'the house appears');
      // Every tick of the hunt: a mouse the head cannot see is absent from the seeker's view.
      const unseen = (eye: Vec3, mouse: { x: number; z: number; kind: number }) => [[0, 0], [.004, 0], [-.004, 0], [0, .004], [0, -.004]].every(([dx, dz]) => !inSight(D, eye, mouse.x + dx, mouse.z + dz, mouse.kind >= 0 ? TALL.prop : TALL.mouse));
      const hidden = (current: typeof shot, eye: Vec3) => { for (const mouse of readMice(current.own[hider.id].mice)) if (!mouse.caught && !mouse.exposed && unseen(eye, mouse)) assert.equal([...readProps(current.view.props), ...readMice(current.view.mice)].some(item => Math.abs(item.x - mouse.x) < .0006 && Math.abs(item.z - mouse.z) < .0006), false, 'a hidden mouse was sent'); };
      // From twenty viewpoints around the house, low and high, compare what the phone knows with what the TV was sent in the same snapshot.
      for (let i = 0; i < 20; i++) { const eye: Vec3 = [Math.sin(i / 3) * 2.8, .5 + i % 3 * .8, Math.cos(i / 3) * 2.2]; look(eye); await advance(200); look(eye); shot = await advance(); hidden(shot, eye); }
      // The hider disguises; from a high look it is sent as one more prop, and poking it is a catch.
      const high: Vec3 = [me().x, 1.8, me().z + .3];
      assert.equal((await hider.peer.act(roundId, { t: 'disguise', turn: turnId, on: true })).accepted, true); look(high, [me().x, 0, me().z]); await advance(200); look(high, [me().x, 0, me().z]); shot = await advance();
      assert.equal(shot.own[hider.id].me!.kind >= 0, true); assert.equal(shot.own[hider.id].me!.watch, 3);
      const pretend = readProps(shot.view.props).find(prop => Math.abs(prop.x - me().x) < .002 && Math.abs(prop.z - me().z) < .002)!, real = readProps(shot.view.props).find(prop => prop !== pretend && !readMice(shot.own[hider.id].mice).some(mouse => Math.abs(mouse.x - prop.x) < .002 && Math.abs(mouse.z - prop.z) < .002))!;
      assert(pretend && real, 'the pretend prop is in the same list as the real ones'); assert.equal(readMice(shot.view.mice).some(mouse => mouse.slot === me().slot), false);
      assert.equal((await hider.peer.act(roundId, { t: 'poke', turn: turnId, id: pretend.id })).accepted, false, 'only the glasses poke');
      const left = shot.view.left; assert.equal((await specs.peer.act(roundId, { t: 'poke', turn: turnId, id: real.id })).accepted, true); look(high); shot = await advance();
      assert(shot.view.left <= left - RULES.missMs && shot.view.fx.some(item => item.t === 'miss'), 'a real prop costs time');
      assert.match((await specs.peer.act(roundId, { t: 'poke', turn: turnId, id: pretend.id })).reason, /Too quick/); look(high, [me().x, 0, me().z]); await advance(800);
      assert.equal((await specs.peer.act(roundId, { t: 'poke', turn: turnId, id: pretend.id })).accepted, true); look(high); shot = await advance();
      assert(shot.view.fx.some(item => item.t === 'catch' && item.slot === me().slot)); assert.equal(shot.own[hider.id].me!.caught, true); assert(players(shot.view).find(person => person.id === specs.id)!.turn >= catchPoints(3), 'the catch is the giant’s');
      // Caught, the hider's phone is a ghost's: it may squeak a decoy, and a stranger to the round may do nothing.
      assert.equal((await hider.peer.act(roundId, { t: 'squeak', turn: turnId })).accepted, true); assert.equal((await tv.act(roundId, { t: 'squeak', turn: turnId })).accepted, false, 'the TV is no player');
      assert.equal((await specs.peer.act(roundId, { t: 'poke', turn: turnId + 1, id: pretend.id })).accepted, false, 'a stale turn id is refused');
      // The glasses drop off the network for a moment longer than the grace: the room pauses and comes back.
      if (!turn) { specs.peer.send('input.release', { roundId, seq: ++seq }); shot = await until(view => view.phase === 'paused', null); assert.equal(shot.view.pose, null); shot = await until(view => view.phase === 'live'); }
      shot = await until(view => view.phase === 'recap'); assert.equal(shot.view.sub, 'over'); assert.equal(readMice(shot.view.mice).length, 3, 'everyone is revealed');
      // Between the hunts nothing is handed over: the same giant is up again.
      assert.equal(upNext(shot.view), turn ? '' : 'Hunt 2 of 2 is next.'); shot = await until(view => view.phase === (turn ? 'finale' : 'ready'));
    }
    // After the finale the platform takes over: the configured two hunts are done, and the result lists the giant with the two mice.
    for (let waited = 0; room.roomView().phase !== 'results'; waited += 100) { now += 100; await delay(6); assert(waited < 20000, 'the round should complete'); }
    const result = (await tv.take('round.results', packet => packet.roundId === roundId)).outcome;
    assert.equal(result.complete, true); assert.deepEqual(result.rows.map((row: Packet) => row.playerId).sort(), [ann.id, bo.id, specs.id].sort()); assert(result.rows.find((row: Packet) => row.playerId === specs.id).score >= 2 * catchPoints(3), 'the giant caught a mouse in each hunt');
    assert.equal(result.winners.length >= 1, true);
    // Play again from the results: a fresh lobby and a fresh round. The seats keep what they are, and the giant is who it was.
    tv.send('game.select', { gameId: manifest.id, settings }); lobby = (await tv.take('room.state', packet => packet.room.phase === 'lobby' && packet.room.lobbyId !== lobby.lobbyId)).room;
    assert.deepEqual(lobby.players.map((player: Packet) => player.lobbyChoice?.xr), [undefined, 'headset', undefined]);
    for (const phone of phones) phone.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId }); claim(); await tv.take('room.state', packet => packet.room.lobbyId === lobby.lobbyId && packet.room.players.every((player: Packet) => player.ready));
    await begin(); shot = await until(view => view.phase === 'ready'); assert.equal(shot.view.wearer, specs.id); assert.deepEqual([shot.view.nth, shot.view.of], [1, 2]); assert.deepEqual(players(shot.view).map(person => [person.name, person.score]), [['Glasses', 0], ['Ann', 0], ['Bo', 0], ['Bot Pip', 0]]);
    assert.equal((await ann.peer.act(roundId, { t: 'start', turn: shot.view.turn })).accepted, false); assert.equal((await specs.peer.act(roundId, { t: 'start', turn: shot.view.turn })).accepted, true);
    assert(checked > 5000, `${checked} snapshots were checked`); assert.deepEqual([...wrong], []);
  } finally { room.close(); await new Promise(resolve => server.close(resolve)); }
});
