/**
 * The fullest room over real sockets: a TV, the glasses and eight phones, through the platform's room server with a fake
 * clock. Every snapshot every screen is sent is checked for who was told the secret: the meddlers' phones always, the TV
 * only when the glasses say they are opaque, the glasses and the wearer's own phone never.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createRoomServer } from '../../../../../apps/party-server/src/room-server';
import { packPose, quatFromYawPitch, restPose, type XrMode } from '../../../party-xr/src/pose';
import { manifest } from '../src/manifest';
import { KINDS, SLOTS, TIME, type Secret, type View } from '../src/model';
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
const NAMES = ['Ann', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Wilhelmina-RoseX'];

test('Something’s Off real room: the glasses, eight phones and a TV; a pick, an accusation and bait travel the sockets, no secret reaches the wearer, the glasses go round all eight, and the platform gets a result', async () => {
  let now = 1000;
  const server = createServer(), room = createRoomServer(server, [{ manifest, rules, actionLimits: { perPlayer: 256, maxBytes: 256, history: 'window' } }], { now: () => now, tickMs: 5, startDelayMs: 0, prepareTimeoutMs: 20000 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  const connect = async () => { const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); await new Promise<void>(resolve => peer.socket.once('open', resolve)); return peer; };
  try {
    const tv = await connect(); tv.send('room.create'); const created = await tv.take('room.welcome');
    tv.send('game.select', { gameId: manifest.id, settings: { hunt: 30 } }); let lobby = (await tv.take('room.state', packet => packet.room.gameId === manifest.id && packet.room.phase === 'lobby')).room;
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
    assert.equal(opening.phase, 'handoff'); assert.equal(opening.headsetId, specs.id); assert.deepEqual(opening.roster.map(seat => seat.name), NAMES); assert(opening.roster.every(seat => !seat.bot), 'eight people leave no room for computer meddlers');
    assert.equal(opening.saboteurs, 7); assert.equal(opening.turns, 8); assert.equal(opening.scene, null);

    let seq = 0, mode: XrMode = 'standin', told = 0, tvTold = 0;
    /** The glasses' held input: a worn headset at the wearer's spot. */
    const wear = (worn = true) => specs.peer.send('input.state', { roundId, seq: ++seq, payload: packPose({ ...restPose(mode), worn, head: { p: [0, 1.6, 0], q: quatFromYawPitch(0, 0) }, ray: { o: [0, 1.6, 0], d: [0, 0, -1] } }) });
    /** A snapshot leaves out the roster until it changes (the manifest's snapshot cache): keep the last one, as a screen does. */
    let merged = opening; const read = (packet: Packet) => merged = { ...merged, ...packet.publicView };
    const secrets = new Map<string, Secret>();
    /** Step the fake clock. Every screen must be sent the same public view, and the secret must go only where it may. */
    const advance = async (ms = 100, step = 100) => {
      for (let left = ms; left > 0; left -= step) {
        now += step; wear();
        const shots = await Promise.all(screens.map(peer => peer.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now))), view = read(shots[0]), open = (view.phase === 'live' || view.phase === 'paused') && view.stage !== null;
        for (const shot of shots.slice(1)) assert.deepEqual(shot.publicView, shots[0].publicView, 'every screen is sent the same public view');
        assert.equal(shots[1].privateView, null, 'the glasses are never sent the secret');
        assert.equal(shots[0].privateView !== null, open && view.spoilers, 'the TV is sent the secret only when the wearer cannot see it'); if (shots[0].privateView) tvTold++;
        phones.forEach((phone, index) => {
          const secret = shots[index + 2].privateView as Secret | null;
          assert.equal(secret !== null, open && phone.id !== view.wearer, `${phone.name}: a meddler is told, the wearer's own phone is not`);
          if (secret) { secrets.set(phone.id, secret); told++; }
        });
      }
      return merged;
    };
    const until = async (done: (view: View) => boolean, maxMs = 120000) => { for (let waited = 0; ; waited += 100) { const view = await advance(); if (done(view)) return view; assert(waited < maxMs, 'timed out'); } };

    let view = await until(seen => seen.phase === 'ready');
    const wearer = phones.find(phone => phone.id === view.wearer)!, [ann, bo] = phones.filter(phone => phone.id !== view.wearer);
    assert.equal((await ann.peer.act(roundId, { kind: 'start', turn: view.turn })).accepted, false, 'only whoever wears the glasses starts the turn');
    assert.equal((await wearer.peer.act(roundId, { kind: 'start', turn: view.turn })).accepted, true); view = await advance();
    assert.equal(view.phase, 'live'); assert.equal(view.stage, 'study'); assert.equal(view.scene?.length, SLOTS); assert.equal(view.spoilers, false, 'a stand-in is in the room with the TV');

    // Two phones want the same thing: the first gets it. The wearer's own phone cannot meddle, and nor can the glasses.
    const flip = KINDS.indexOf('flip'), paint = KINDS.indexOf('paint'), spot = view.scene!.findIndex(look => !look[3]);
    assert.equal((await ann.peer.act(roundId, { kind: 'pick', turn: view.turn, slot: spot, change: paint })).accepted, true);
    assert.match((await bo.peer.act(roundId, { kind: 'pick', turn: view.turn, slot: spot, change: flip })).reason, /taken/);
    assert.equal((await wearer.peer.act(roundId, { kind: 'pick', turn: view.turn, slot: 0, change: paint })).accepted, false); assert.equal((await specs.peer.act(roundId, { kind: 'pick', turn: view.turn, slot: 0, change: paint })).accepted, false);
    view = await advance(); assert.equal(view.locked, 1);
    assert.deepEqual(secrets.get(bo.id)!.changes.map(change => [change.by, change.a, change.kind, change.applied]), [[ann.id, spot, paint, false]], 'another meddler sees the claim');
    // The dark: Ann's change is made, and it chooses for the six who did not.
    view = await until(seen => seen.stage === 'dark'); assert.equal(view.scene, null, 'the cabinet is hidden while it changes');
    view = await until(seen => seen.stage === 'hunt', TIME.darkWait + 7 * TIME.darkEach + 5000); assert.equal(view.heard.length, 7); assert.equal(view.heard[0], paint, 'the first noise is the first choice'); assert.equal(view.locked, 7);
    const secret = secrets.get(ann.id)!, changed = new Set(secret.changes.flatMap(change => change.b === undefined ? [change.a] : [change.a, change.b])), innocent = Array.from({ length: SLOTS }, (_, slot) => slot).filter(slot => !changed.has(slot));
    assert.deepEqual(view.scene, secret.now); assert.notDeepEqual(view.scene![spot], secret.base[spot]);
    for (const event of view.events) assert.deepEqual(Object.keys(event).sort(), event.k === 'meddle' ? ['k', 'kind', 'n', 't'] : ['k', 'n', 's', 't'], 'nothing the glasses are sent says where or who');

    // The hunt. Only the glasses accuse; a right one names the culprit, a wrong one costs time and pays whoever baited it.
    assert.equal((await ann.peer.act(roundId, { kind: 'accuse', turn: view.turn, slot: spot })).accepted, false);
    assert.equal((await specs.peer.act(roundId, { kind: 'accuse', turn: view.turn, slot: spot })).accepted, true); view = await advance();
    assert.deepEqual(view.found, [{ a: spot, kind: paint, by: ann.id }]); assert.equal(view.tally.found, 1);
    assert.match((await bo.peer.act(roundId, { kind: 'rattle', turn: view.turn, slot: spot })).reason, /already know/);
    assert.equal((await bo.peer.act(roundId, { kind: 'rattle', turn: view.turn, slot: innocent[0] })).accepted, true); view = await advance();
    assert.deepEqual(view.events.filter(event => event.k === 'rattle').map(event => [event.s, event.by]), [[innocent[0], undefined]], 'a rattle never says who');
    const left = view.left; assert.equal((await specs.peer.act(roundId, { kind: 'accuse', turn: view.turn, slot: innocent[0] })).accepted, true); view = await advance();
    assert.equal(view.tally.wrong, 1); assert.equal(left - view.left, TIME.wrongCost + 100); assert.equal(view.events.at(-1)!.by, bo.id, 'the bait is credited once it has worked');
    assert.match((await specs.peer.act(roundId, { kind: 'accuse', turn: view.turn, slot: innocent[1] })).reason, /frozen/);
    // The glasses come off: the hunt pauses, and picks up when they are back.
    specs.peer.send('input.release', { roundId, seq: ++seq }); const before = view.left;
    for (let waited = 0; view.phase !== 'paused'; waited += 100) { now += 100; view = read(await tv.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now)); assert(waited < 10000, 'the turn should pause'); }
    assert.equal(view.pose, null); view = await until(seen => seen.phase === 'live'); assert(before - view.left < 3000, 'the clock waited for the glasses');
    // Time runs out: the reveal names everyone, pays the six who got away and the room for the wrong guess.
    view = await until(seen => seen.phase === 'recap'); const reveal = view.reveal!, seat = (id: string) => view.roster.findIndex(item => item.id === id);
    assert.equal(reveal.items.length, 7); assert.deepEqual(reveal.items.filter(item => item.found).map(item => item.by), [ann.id]); assert.deepEqual(reveal.base, secret.base);
    assert.equal(reveal.gains[seat(wearer.id)], 2, 'three for the repaint, less one for the wrong guess'); assert.equal(reveal.gains[seat(ann.id)], 1, 'caught: only the room’s share of the wrong guess'); assert(reveal.gains[seat(bo.id)] >= 1 + 2 + 1, 'the room’s share, the bait, and a survivor');
    assert(told > 300, 'the meddlers’ phones were sent the secret all turn'); assert.equal(tvTold, 0, 'and the TV, in the same room as a stand-in, never');

    // Turn two in opaque glasses: now the TV is in on it, and still neither the glasses nor the wearer's phone.
    mode = 'vr'; view = await until(seen => seen.turn === 2 && seen.phase === 'ready', 60000); const second = phones.find(phone => phone.id === view.wearer)!;
    assert.equal((await second.peer.act(roundId, { kind: 'start', turn: 2 })).accepted, true); view = await advance(500); assert.equal(view.spoilers, true); assert(tvTold > 0, 'the TV shows the secrets when the wearer cannot see it');
    view = await until(seen => seen.phase === 'recap', 120000); assert.equal(view.reveal!.items.length, 7); assert.equal(view.reveal!.items.some(item => item.found), false);

    // The glasses go round: each of the other six is named once, and passes from their own phone.
    const worn = [wearer.id, second.id];
    for (let turn = 3; turn <= 8; turn++) {
      view = await until(seen => seen.turn === turn && (seen.phase === 'handoff' || seen.phase === 'ready')); const next = phones.find(phone => phone.id === view.wearer)!; worn.push(next.id);
      const other = phones.find(phone => phone.id !== next.id)!; assert.match((await other.peer.act(roundId, { kind: 'skip', turn })).reason, /Give them a moment/);
      assert.equal((await next.peer.act(roundId, { kind: 'skip', turn })).accepted, true);
    }
    assert.equal(new Set(worn).size, 8, 'everyone wears the glasses once');
    view = await until(seen => seen.phase === 'finale'); assert.equal(view.scores.reduce((sum, score) => sum + score, 0) > 0, true);
    for (let waited = 0; room.roomView().phase !== 'results'; waited += 100) { now += 100; await delay(6); assert(waited < 40000, 'the round should complete'); }
    const result = (await tv.take('round.results', packet => packet.roundId === roundId)).outcome, best = Math.max(...view.scores);
    assert.deepEqual(result.rows.map((row: Packet) => row.playerId).sort(), phones.map(phone => phone.id).sort()); assert.deepEqual(result.winners.sort(), view.roster.filter((_, index) => view.scores[index] === best).map(item => item.id).sort());
  } finally { room.close(); await new Promise(resolve => server.close(resolve)); }
});
