/** Maximum legal roster through a real local WebSocket server with a stepped clock. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createRoomServer } from '../../../../../apps/party-server/src/room-server';
import { packPose, quatFromYawPitch, restPose, type XrMode } from '../../../party-xr/src/pose';
import { manifest, MAX_PHONES } from '../src/manifest';
import { CREWS, KINDS, TIME, type Secret, type View } from '../src/model';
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
const NAMES = Array.from({ length: MAX_PHONES }, (_, i) => 'WWWWWWWWWWWWWW' + String(i).padStart(2, '0'));

test('63 phones and the glasses, end to end through results and replay with the TV always public', async () => {
  let now = 1000;
  const server = createServer(), room = createRoomServer(server, [{ manifest, rules, actionLimits: { perPlayer: 256, maxBytes: 256, history: 'window' } }], { now: () => now, seed: () => 82, tickMs: 5, startDelayMs: 0, prepareTimeoutMs: 20000 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  const connect = async () => { const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); await new Promise<void>(resolve => peer.socket.once('open', resolve)); return peer; };
  try {
    const tv = await connect(); tv.send('room.create'); const created = await tv.take('room.welcome');
    tv.send('game.select', { gameId: manifest.id, settings: { hunt: 30, length: 'single' } }); const lobby = (await tv.take('room.state', packet => packet.room.gameId === manifest.id && packet.room.phase === 'lobby')).room;
    const join = async (name: string) => { const peer = await connect(); peer.send('room.join', { code: created.room.code, name }); return { name, peer, id: (await peer.take('room.welcome')).playerId as string }; };
    const specs = await join('Glasses'), phones: Awaited<ReturnType<typeof join>>[] = []; for (const name of NAMES) phones.push(await join(name));
    const everyone = (packet: Packet) => packet.room.players.length === MAX_PHONES + 1 && packet.room.players.every((player: Packet) => player.ready);
    for (const seat of phones) seat.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    specs.peer.send('lobby.choice', { lobbyId: lobby.lobbyId, payload: { xr: 'headset', standIn: true } }); specs.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    await tv.take('room.state', packet => everyone(packet) && !!packet.room.players[0].lobbyChoice);
    tv.send('round.start'); const roundId = (await tv.take('round.prepare')).roundId as string, screens = [tv, specs.peer, ...phones.map(phone => phone.peer)];
    for (const peer of screens) peer.send('round.ready', { roundId });
    const opening = (await tv.take('game.snapshot', packet => packet.roundId === roundId)).publicView as View;
    assert.equal(opening.phase, 'handoff'); assert.equal(opening.headsetId, specs.id); assert.deepEqual(opening.roster.map(seat => seat.name), NAMES); assert(opening.roster.every(seat => !seat.bot), 'no filler seats');
    assert.equal(opening.saboteurs, CREWS.length); assert.equal(opening.turns, 1); assert.equal(opening.scene, null);

    let seq = 0, mode: XrMode = 'standin', told = 0;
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
        assert.equal(shots[0].privateView, null, 'the TV never receives a secret');
        phones.forEach((phone, index) => {
          const secret = shots[index + 2].privateView as Secret | null;
          assert.equal(secret !== null, open && phone.id !== view.wearer, `${phone.name}: a meddler is told, the wearer's own phone is not`);
          if (secret) { secrets.set(phone.id, secret); told++; }
        });
      }
      return merged;
    };
    const until = async (done: (view: View) => boolean, maxMs = 120000) => { for (let waited = 0; ; waited += 600) { const view = await advance(600, 600); if (done(view)) return view; assert(waited < maxMs, 'timed out'); } };

    let view = await until(seen => seen.phase === 'ready');
    const wearer = phones.find(phone => phone.id === view.wearer)!, meddlers = phones.filter(phone => phone.id !== view.wearer);
    const turn = view.turn, move = (kind: string, extra = {}) => ({ kind, turn, ...extra });
    assert.equal((await meddlers[0].peer.act(roundId, move('start'))).accepted, false);
    assert.equal((await wearer.peer.act(roundId, move('start'))).accepted, true);
    view = await advance();
    assert.equal(view.stage, 'study');
    const each = async (action: (secret: Secret) => unknown) => {
      const results = await Promise.all(meddlers.map(phone => phone.peer.act(roundId, action(secrets.get(phone.id)!))));
      assert.equal(results.length, MAX_PHONES - 1);
      for (const result of results) assert.equal(result.accepted, true, result.reason);
    };
    const vote = (secret: Secret) => move('pick', { slot: secret.slots[0], change: KINDS.indexOf('paint') });
    const first = secrets.get(meddlers[0].id)!, spot = first.slots[0], decoy = first.slots[1];
    assert.equal((await wearer.peer.act(roundId, vote(first))).accepted, false);
    assert.equal((await specs.peer.act(roundId, move('seal', { slot: spot }))).accepted, true);
    await each(vote);
    mode = 'ar'; view = await advance();
    assert.equal(view.locked, CREWS.length);
    for (const secret of secrets.values()) {
      assert.equal(secret.pick?.a, secret.slots[0]);
      assert.equal(secret.changes.find(change => change.crew === secret.crew)?.votes, secret.members);
    }
    view = await until(seen => seen.stage === 'dark');
    assert.equal(view.scene, null);
    await each(() => move('forecast', { found: 1 }));
    mode = 'vr'; view = await until(seen => seen.stage === 'hunt');
    assert.equal(view.heard.length, CREWS.length);
    assert.deepEqual(view.scene, secrets.get(meddlers[0].id)!.now);
    assert.equal((await specs.peer.act(roundId, move('scan'))).accepted, true);
    assert.equal((await wearer.peer.act(roundId, move('accuse', { slot: spot }))).accepted, false);
    assert.equal((await specs.peer.act(roundId, move('accuse', { slot: spot }))).accepted, true);
    view = await advance(); assert.equal(view.tally.found, 1); assert.equal(view.scan!.reduce((a, b) => a + b), 4);
    await each(() => move('rattle', { slot: decoy }));
    view = await advance();
    assert.equal(view.events.filter(e => e.k === 'rattle').length, 1);
    assert.equal(view.events.at(-1)?.by, undefined);
    const left = view.left;
    assert.equal((await specs.peer.act(roundId, move('accuse', { slot: decoy }))).accepted, true);
    view = await advance();
    assert.equal(view.tally.wrong, 1); assert.equal(left - view.left, TIME.wrongCost + 100);
    assert.match((await specs.peer.act(roundId, move('accuse', { slot: 2 }))).reason, /frozen/);
    specs.peer.send('input.release', { roundId, seq: ++seq }); const before = view.left;
    for (let waited = 0; view.phase !== 'paused'; waited += 100) {
      now += 100; view = read(await tv.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now));
      assert(waited < 10000, 'the turn should pause');
    }
    assert.equal(view.pose, null); view = await until(seen => seen.phase === 'live');
    assert(before - view.left < 1000, 'the clock waited for the glasses');
    view = await until(seen => seen.phase === 'recap');
    const reveal = view.reveal!, index = (id: string) => view.roster.findIndex(s => s.id === id);
    assert.equal(reveal.items.length, CREWS.length);
    assert.deepEqual(reveal.base, first.base);
    for (const phone of meddlers) {
      assert.equal(reveal.receipts[index(phone.id)].forecast, 2);
      assert.equal(reveal.receipts[index(phone.id)].bait, 3);
    }
    assert(told > 300);
    view = await until(seen => seen.phase === 'finale');
    assert.equal(view.reveal, null); assert.equal(view.scene, null);
    for (let waited = 0; room.roomView().phase !== 'results'; waited += 100) { now += 100; await delay(6); assert(waited < 40000, 'the round should complete'); }
    const result = (await tv.take('round.results', packet => packet.roundId === roundId)).outcome, best = Math.max(...view.scores);
    assert.deepEqual(result.rows.map((row: Packet) => row.playerId).sort(), phones.map(phone => phone.id).sort()); assert.deepEqual(result.winners.sort(), view.roster.filter((_, index) => view.scores[index] === best).map(item => item.id).sort());

    tv.send('game.select', { gameId: manifest.id, settings: { hunt: 30, length: 'single' } });
    const replay = (await tv.take('room.state', packet => packet.room.gameId === manifest.id && packet.room.phase === 'lobby' && packet.room.lobbyId !== lobby.lobbyId)).room;
    assert.equal(replay.players.length, MAX_PHONES + 1);
    assert.equal(replay.players[0].lobbyChoice.xr, 'headset');
    for (const peer of screens.slice(1)) peer.send('room.ready', { ready: true, lobbyId: replay.lobbyId });
    await tv.take('room.state', packet => packet.room.lobbyId === replay.lobbyId && everyone(packet));
    tv.send('round.start');
    const fresh = (await tv.take('round.prepare', packet => packet.roundId !== roundId)).roundId;
    for (const peer of screens) peer.send('round.ready', { roundId: fresh });
    const reset = (await tv.take('game.snapshot', packet => packet.roundId === fresh)).publicView as View;
    assert.equal(reset.turn, 1); assert(reset.scores.every(n => n === 0)); assert.equal(reset.reveal, null);
    assert.deepEqual(reset.roster, opening.roster);
  } finally { await room.close(); await new Promise(resolve => server.close(resolve)); }
});
