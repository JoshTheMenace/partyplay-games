/** Real local WebSocket rooms with a stepped clock: a phone that joins before the glasses, and the maximum legal roster.
 * Whoever joined as the glasses is the detective every turn. Every snapshot every screen is sent is checked for it. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createRoomServer } from '../../../../../apps/party-server/src/room-server';
import { packPose, quatFromYawPitch, restPose, type XrMode } from '../../../party-xr/src/pose';
import { manifest, MAX_PHONES } from '../src/manifest';
import { CREWS, KINDS, TIME, detectivePay, type Secret, type View } from '../src/model';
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
type Seat = { name: string; peer: Peer; id: string };

/** A room server on a fake clock with the TV in it and the game chosen. */
async function open(settings: unknown) {
  const clock = { now: 1000 };
  const server = createServer(), room = createRoomServer(server, [{ manifest, rules, actionLimits: { perPlayer: 256, maxBytes: 256, history: 'window' } }], { now: () => clock.now, seed: () => 82, tickMs: 5, startDelayMs: 0, prepareTimeoutMs: 20000 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  const connect = async () => { const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); await new Promise<void>(resolve => peer.socket.once('open', resolve)); return peer; };
  const tv = await connect(); tv.send('room.create'); const created = await tv.take('room.welcome');
  tv.send('game.select', { gameId: manifest.id, settings }); const lobby = (await tv.take('room.state', packet => packet.room.gameId === manifest.id && packet.room.phase === 'lobby')).room;
  const join = async (name: string): Promise<Seat> => { const peer = await connect(); peer.send('room.join', { code: created.room.code, name }); return { name, peer, id: (await peer.take('room.welcome')).playerId as string }; };
  return { clock, room, tv, lobby, join, close: async () => { await room.close(); await new Promise(resolve => server.close(resolve)); } };
}
/**
 * Start the round everyone is ready for and step its fake clock. Every screen must be sent the same public view, in which the
 * glasses seat is the wearer of every turn. The glasses and the TV are never sent the secret. Every phone is, whenever the
 * cabinet is open: nobody on a phone is ever in the wearer's place.
 */
async function start({ clock, tv }: Awaited<ReturnType<typeof open>>, specs: Seat, phones: Seat[], previous = '') {
  tv.send('round.start'); const roundId = (await tv.take('round.prepare', packet => packet.roundId !== previous)).roundId as string, screens = [tv, specs.peer, ...phones.map(phone => phone.peer)];
  for (const peer of screens) peer.send('round.ready', { roundId });
  const opening = (await tv.take('game.snapshot', packet => packet.roundId === roundId)).publicView as View;
  const secrets = new Map<string, Secret>(), drive = { roundId, opening, secrets, mode: 'standin' as XrMode, seq: 0, told: 0, view: opening,
    /** A snapshot leaves out the roster until it changes (the manifest's snapshot cache): keep the last one, as a screen does. */
    read: (packet: Packet) => drive.view = { ...drive.view, ...packet.publicView },
    async advance(ms = 100, step = 100) {
      for (let left = ms; left > 0; left -= step) {
        clock.now += step;
        // The glasses' held input: a worn headset at the wearer's spot.
        specs.peer.send('input.state', { roundId, seq: ++drive.seq, payload: packPose({ ...restPose(drive.mode), worn: true, head: { p: [0, 1.6, 0], q: quatFromYawPitch(0, 0) }, ray: { o: [0, 1.6, 0], d: [0, 0, -1] } }) });
        const shots = await Promise.all(screens.map(peer => peer.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === clock.now))), view = drive.read(shots[0]), open = (view.phase === 'live' || view.phase === 'paused') && view.stage !== null;
        for (const shot of shots.slice(1)) assert.deepEqual(shot.publicView, shots[0].publicView, 'every screen is sent the same public view');
        assert.equal(view.wearer, view.phase === 'finale' || view.phase === 'done' ? null : specs.id, 'whoever joined as the glasses wears them');
        assert.equal(shots[1].privateView, null, 'the glasses are never sent the secret');
        assert.equal(shots[0].privateView, null, 'the TV never receives a secret');
        phones.forEach((phone, index) => {
          const secret = shots[index + 2].privateView as Secret | null;
          assert.equal(secret !== null, open, `${phone.name}: everyone on a phone is a meddler in every turn`);
          if (secret) { secrets.set(phone.id, secret); drive.told++; }
        });
      }
      return drive.view;
    },
    async until(done: (view: View) => boolean, maxMs = 120000) { for (let waited = 0; ; waited += 600) { const view = await drive.advance(600, 600); if (done(view)) return view; assert(waited < maxMs, 'timed out'); } },
  };
  return drive;
}

test('a phone joins and readies before the glasses: the glasses seat is the detective for all three turns, scores, and stays the detective after Play again', async () => {
  const table = await open({ hunt: 30 }), { clock, room, tv, lobby, join } = table;
  try {
    // The report: Ann is in the room and Ready on her phone before the glasses arrive.
    const ann = await join('Ann'); ann.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    await tv.take('room.state', packet => packet.room.players.length === 1 && packet.room.players[0].ready);
    const specs = await join('Dee'); specs.peer.send('lobby.choice', { lobbyId: lobby.lobbyId, payload: { xr: 'headset', standIn: true } }); specs.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    const bo = await join('Bo'), phones = [ann, bo]; bo.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    const everyone = (packet: Packet) => packet.room.players.length === 3 && packet.room.players.every((player: Packet) => player.ready);
    const seated = (await tv.take('room.state', packet => everyone(packet) && !!packet.room.players[1].lobbyChoice)).room;
    assert.deepEqual(seated.players.map((player: Packet) => [player.name, player.lobbyChoice?.xr]), [['Ann', undefined], ['Dee', 'headset'], ['Bo', undefined]], 'the phone has the first seat');
    const game = await start(table, specs, phones), { roundId, opening } = game, seat = (id: string) => opening.roster.findIndex(item => item.id === id);
    assert.equal(opening.phase, 'handoff'); assert.equal(opening.headsetId, specs.id); assert.equal(opening.wearer, specs.id); assert.equal(opening.turns, 3);
    assert.deepEqual(opening.roster.map(item => [item.name, item.bot]), [['Dee', false], ['Ann', false], ['Bo', false], ['Bot Pip', true]], 'the glasses are a named player and one computer makes three meddlers');

    let view = opening;
    for (let turn = 1; turn <= 3; turn++) {
      view = await game.until(seen => seen.turn === turn && seen.phase === 'ready'); assert.equal(view.index, turn - 1);
      // Nobody on a phone can take, start or skip the detective's turn.
      for (const phone of phones) for (const kind of ['start', 'skip']) assert.equal((await phone.peer.act(roundId, { kind, turn })).accepted, false);
      assert.equal((await specs.peer.act(roundId, { kind: 'start', turn })).accepted, true);
      view = await game.advance(); assert.equal(view.stage, 'study'); assert.equal(view.saboteurs, 3);
      assert.equal((await specs.peer.act(roundId, { kind: 'pick', turn, slot: 4, change: KINDS.indexOf('paint') })).accepted, false, 'the detective does not meddle');
      for (const [index, phone] of phones.entries()) assert.equal((await phone.peer.act(roundId, { kind: 'pick', turn, slot: 12 + index, change: KINDS.indexOf('paint') })).accepted, true);
      view = await game.until(seen => seen.stage === 'hunt');
      assert.equal((await ann.peer.act(roundId, { kind: 'accuse', turn, slot: 12 })).accepted, false);
      assert.equal((await specs.peer.act(roundId, { kind: 'accuse', turn, slot: 12 })).accepted, true);
      view = await game.until(seen => seen.phase === 'recap');
      const gains = view.reveal!.gains; assert.equal(gains[seat(specs.id)], detectivePay(1, 3, 0)); assert.equal(gains[seat(ann.id)], 0, 'caught'); assert(gains[seat(bo.id)] >= 2, 'got away with it');
    }
    view = await game.until(seen => seen.phase === 'finale'); assert.equal(view.turn, 3, 'the visit ends after the three turns the setting asks for');
    assert.equal(view.scores[seat(specs.id)], 3 * detectivePay(1, 3, 0));
    for (let waited = 0; room.roomView().phase !== 'results'; waited += 100) { clock.now += 100; await delay(6); assert(waited < 40000, 'the round should complete'); }
    const result = (await tv.take('round.results', packet => packet.roundId === roundId)).outcome;
    assert.deepEqual(result.rows.map((row: Packet) => row.playerId).sort(), [specs, ann, bo].map(item => item.id).sort(), 'the glasses player has a row in the results');
    assert.equal(result.rows.find((row: Packet) => row.playerId === specs.id).score, view.scores[seat(specs.id)]);

    // Play again from the results: the same seats, the same detective. Then Play again from a phone at the final scores.
    tv.send('game.select', { gameId: manifest.id, settings: { hunt: 30, length: 'single' } });
    const replay = (await tv.take('room.state', packet => packet.room.gameId === manifest.id && packet.room.phase === 'lobby' && packet.room.lobbyId !== lobby.lobbyId)).room;
    assert.deepEqual(replay.players.map((player: Packet) => [player.name, player.lobbyChoice?.xr]), [['Ann', undefined], ['Dee', 'headset'], ['Bo', undefined]]);
    for (const item of [ann, specs, bo]) item.peer.send('room.ready', { ready: true, lobbyId: replay.lobbyId });
    await tv.take('room.state', packet => packet.room.lobbyId === replay.lobbyId && everyone(packet));
    const again = await start(table, specs, phones, roundId);
    assert.equal(again.opening.wearer, specs.id); assert.equal(again.opening.turns, 1); assert.deepEqual(again.opening.roster, opening.roster); assert(again.opening.scores.every(score => score === 0));
    await again.until(seen => seen.phase === 'ready'); assert.equal((await specs.peer.act(again.roundId, { kind: 'start', turn: 1 })).accepted, true);
    view = await again.until(seen => seen.phase === 'finale'); assert.equal(view.turn, 1);
    assert.equal((await ann.peer.act(again.roundId, { kind: 'again', turn: 1 })).accepted, true);
    view = await again.advance(); assert.equal(view.phase, 'handoff'); assert.equal(view.turn, 2); assert.equal(view.wearer, specs.id); assert(view.scores.every(score => score === 0));
    view = await again.until(seen => seen.phase === 'ready'); assert.equal(view.wearer, specs.id);
    assert(game.told + again.told > 300, 'the phones were sent their parts all game');
  } finally { await table.close(); }
});

test('63 phones and the glasses, end to end through results and replay with the TV always public', async () => {
  const table = await open({ hunt: 30, length: 'single' }), { clock, room, tv, lobby, join } = table;
  try {
    const specs = await join('Glasses'), phones: Seat[] = []; for (const name of NAMES) phones.push(await join(name));
    const everyone = (packet: Packet) => packet.room.players.length === MAX_PHONES + 1 && packet.room.players.every((player: Packet) => player.ready);
    for (const seat of phones) seat.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    specs.peer.send('lobby.choice', { lobbyId: lobby.lobbyId, payload: { xr: 'headset', standIn: true } }); specs.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    await tv.take('room.state', packet => everyone(packet) && !!packet.room.players[0].lobbyChoice);
    const game = await start(table, specs, phones), { roundId, opening, secrets } = game, { advance, until } = game;
    assert.equal(opening.phase, 'handoff'); assert.equal(opening.headsetId, specs.id); assert.deepEqual(opening.roster.map(seat => seat.name), ['Glasses', ...NAMES]); assert(opening.roster.every(seat => !seat.bot), 'no filler seats');
    assert.equal(opening.saboteurs, CREWS.length); assert.equal(opening.turns, 1); assert.equal(opening.scene, null);

    let view = await until(seen => seen.phase === 'ready');
    const turn = view.turn, move = (kind: string, extra = {}) => ({ kind, turn, ...extra });
    assert.equal((await phones[0].peer.act(roundId, move('start'))).accepted, false);
    assert.equal((await specs.peer.act(roundId, move('start'))).accepted, true);
    view = await advance();
    assert.equal(view.stage, 'study');
    const each = async (action: (secret: Secret) => unknown) => {
      const results = await Promise.all(phones.map(phone => phone.peer.act(roundId, action(secrets.get(phone.id)!))));
      assert.equal(results.length, MAX_PHONES);
      for (const result of results) assert.equal(result.accepted, true, result.reason);
    };
    const vote = (secret: Secret) => move('pick', { slot: secret.slots[0], change: KINDS.indexOf('paint') });
    const first = secrets.get(phones[0].id)!, spot = first.slots[0], decoy = first.slots[1];
    assert.equal((await phones[0].peer.act(roundId, move('seal', { slot: spot }))).accepted, false);
    assert.equal((await specs.peer.act(roundId, move('seal', { slot: spot }))).accepted, true);
    await each(vote);
    game.mode = 'ar'; view = await advance();
    assert.equal(view.locked, CREWS.length);
    for (const secret of secrets.values()) {
      assert.equal(secret.pick?.a, secret.slots[0]);
      assert.equal(secret.changes.find(change => change.crew === secret.crew)?.votes, secret.members);
    }
    view = await until(seen => seen.stage === 'dark');
    assert.equal(view.scene, null);
    await each(() => move('forecast', { found: 1 }));
    game.mode = 'vr'; view = await until(seen => seen.stage === 'hunt');
    assert.equal(view.heard.length, CREWS.length);
    assert.deepEqual(view.scene, secrets.get(phones[0].id)!.now);
    assert.equal((await specs.peer.act(roundId, move('scan'))).accepted, true);
    assert.equal((await phones[0].peer.act(roundId, move('accuse', { slot: spot }))).accepted, false);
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
    specs.peer.send('input.release', { roundId, seq: ++game.seq }); const before = view.left;
    for (let waited = 0; view.phase !== 'paused'; waited += 100) {
      clock.now += 100; view = game.read(await tv.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === clock.now));
      assert(waited < 10000, 'the turn should pause');
    }
    assert.equal(view.pose, null); view = await until(seen => seen.phase === 'live');
    assert(before - view.left < 1000, 'the clock waited for the glasses');
    view = await until(seen => seen.phase === 'recap');
    const reveal = view.reveal!, index = (id: string) => view.roster.findIndex(s => s.id === id);
    assert.equal(reveal.items.length, CREWS.length);
    assert.deepEqual(reveal.base, first.base);
    for (const phone of phones) {
      assert.equal(reveal.receipts[index(phone.id)].forecast, 2);
      assert.equal(reveal.receipts[index(phone.id)].bait, 3);
    }
    assert.equal(reveal.gains[index(specs.id)], detectivePay(1, CREWS.length, 1));
    assert(game.told > 300);
    view = await until(seen => seen.phase === 'finale');
    assert.equal(view.reveal, null); assert.equal(view.scene, null);
    for (let waited = 0; room.roomView().phase !== 'results'; waited += 100) { clock.now += 100; await delay(6); assert(waited < 40000, 'the round should complete'); }
    const result = (await tv.take('round.results', packet => packet.roundId === roundId)).outcome, best = Math.max(...view.scores);
    assert.deepEqual(result.rows.map((row: Packet) => row.playerId).sort(), [specs, ...phones].map(seat => seat.id).sort()); assert.deepEqual(result.winners.sort(), view.roster.filter((_, index) => view.scores[index] === best).map(item => item.id).sort());

    tv.send('game.select', { gameId: manifest.id, settings: { hunt: 30, length: 'single' } });
    const replay = (await tv.take('room.state', packet => packet.room.gameId === manifest.id && packet.room.phase === 'lobby' && packet.room.lobbyId !== lobby.lobbyId)).room;
    assert.equal(replay.players.length, MAX_PHONES + 1);
    assert.equal(replay.players[0].lobbyChoice.xr, 'headset');
    for (const seat of [specs, ...phones]) seat.peer.send('room.ready', { ready: true, lobbyId: replay.lobbyId });
    await tv.take('room.state', packet => packet.room.lobbyId === replay.lobbyId && everyone(packet));
    const reset = (await start(table, specs, phones, roundId)).opening;
    assert.equal(reset.turn, 1); assert(reset.scores.every(n => n === 0)); assert.equal(reset.reveal, null); assert.equal(reset.wearer, specs.id);
    assert.deepEqual(reset.roster, opening.roster);
  } finally { await table.close(); }
});
