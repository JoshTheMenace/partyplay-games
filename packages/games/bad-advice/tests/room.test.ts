/**
 * A small tour and two large crews over real sockets through the platform room server, with a fake
 * clock. Whoever joined as the glasses wears them every turn, even when a phone joined the room first. Every snapshot every
 * screen is sent is checked for who was told the secret: the phones always, and the TV and the glasses never, in a stand-in,
 * see-through or opaque session alike.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createRoomServer } from '../../../../../apps/party-server/src/room-server';
import { normalize, packPose, quatFromYawPitch, restPose, sub, type Vec3, type XrMode } from '../../../party-xr/src/pose';
import { manifest, MAX_PHONES } from '../src/manifest';
import { KINDS, PAY, cardTargets, optionTargets, worth, type Secret, type View } from '../src/model';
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
const SMALL = ['Ann', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay', 'Wilhelmina-RoseX'], EYE: Vec3 = [0, 1.6, 0];

for (const count of [SMALL.length, 32, MAX_PHONES]) test(`Bad Advice sockets, ${count} phones, headset and TV from lobby through results`, async () => {
  const full = count > SMALL.length, rounds = count === MAX_PHONES ? 4 : 2;
  const NAMES = full ? Array.from({ length: count }, (_, i) => `WWWWWWWWWWWWWW${String(i).padStart(2, '0')}`) : SMALL;
  let now = 1000;
  const server = createServer(), room = createRoomServer(server, [{ manifest, rules, actionLimits: { perPlayer: 256, maxBytes: 256, history: 'window' } }], { now: () => now, tickMs: 5, startDelayMs: 0, prepareTimeoutMs: 20000 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert(address && typeof address !== 'string');
  const connect = async () => { const peer = new Peer(new WebSocket(`ws://127.0.0.1:${address.port}/ws`)); await new Promise<void>(resolve => peer.socket.once('open', resolve)); return peer; };
  try {
    const tv = await connect(); tv.send('room.create'); const created = await tv.take('room.welcome');
    tv.send('game.select', { gameId: manifest.id, settings: { rounds, pace: 20, length: full ? 'quick' : 'tour' } }); let lobby = (await tv.take('room.state', packet => packet.room.gameId === manifest.id && packet.room.phase === 'lobby')).room;
    const join = async (name: string) => { const peer = await connect(); peer.send('room.join', { code: created.room.code, name }); return { name, peer, id: (await peer.take('room.welcome')).playerId as string }; };
    // A phone that is in the room before the glasses is still a phone: joining as the glasses is what makes the wearer.
    const phones: Awaited<ReturnType<typeof join>>[] = []; if (!full) phones.push(await join(NAMES[0]));
    const specs = await join('Glasses'); for (const name of NAMES.slice(phones.length)) phones.push(await join(name));
    const glasses = (packet: Packet) => packet.room.players.find((player: Packet) => player.id === specs.id);
    const everyone = (packet: Packet) => packet.room.players.length === NAMES.length + 1 && packet.room.players.every((player: Packet) => player.ready);
    for (const seat of phones) seat.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    if (!full) {
      // The maximum-size game reserves its final ready place for the glasses.
      specs.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
      await tv.take('room.state', everyone); tv.send('round.start'); assert.match((await tv.take('error')).reason, /glasses/i);
      lobby = room.roomView(); specs.peer.send('room.ready', { ready: false, lobbyId: lobby.lobbyId });
      await tv.take('room.state', packet => glasses(packet)?.ready === false);
    }
    specs.peer.send('lobby.choice', { lobbyId: lobby.lobbyId, payload: { xr: 'headset', standIn: true } }); specs.peer.send('room.ready', { ready: true, lobbyId: lobby.lobbyId });
    await tv.take('room.state', packet => everyone(packet) && !!glasses(packet).lobbyChoice);
    tv.send('round.start'); const roundId = (await tv.take('round.prepare')).roundId as string, screens = [tv, specs.peer, ...phones.map(phone => phone.peer)];
    for (const peer of screens) peer.send('round.ready', { roundId });
    const opening = (await tv.take('game.snapshot', packet => packet.roundId === roundId)).publicView as View;
    assert.equal(opening.phase, 'handoff'); assert.equal(opening.headsetId, specs.id); assert.equal(opening.wearer, specs.id); assert.deepEqual(opening.roster.map(seat => seat.name), ['Glasses', ...NAMES]); assert(opening.roster.every(seat => !seat.bot), 'these rooms need no computer advisers');
    assert.equal(opening.advisers.length, 7); assert.equal(opening.turns, full ? 1 : 3); assert.equal(opening.rig, null); assert.equal(opening.rounds, rounds);

    let seq = 0, mode: XrMode = 'standin', told = 0, selects = 0, holding = false, aim: Vec3 | null = null, pinch = false;
    /** The glasses' held input: a worn headset at the wearer's spot, pointing at `aim`, pinching or not. */
    const wear = () => {
      if (pinch && !holding) selects++; holding = pinch; const d = aim ? normalize(sub(aim, EYE)) : [0, 0, -1] as Vec3;
      specs.peer.send('input.state', { roundId, seq: ++seq, payload: packPose({ ...restPose(mode), worn: true, head: { p: EYE, q: quatFromYawPitch(Math.atan2(-d[0], -d[2]), Math.asin(d[1])) }, ray: { o: EYE, d }, select: pinch, selects }) });
    };
    /** A snapshot leaves out the roster until it changes (the manifest's snapshot cache): keep the last one, as a screen does. */
    let merged = opening; const read = (packet: Packet) => merged = { roster: merged.roster, advisers: merged.advisers, crew: merged.crew, ...packet.publicView };
    const secrets = new Map<string, Secret>();
    /** Step the fake clock. Every screen must be sent the same public view, and the secret must go only where it may. */
    const advance = async (ms = 200, step = 200) => {
      for (let left = ms; left > 0; left -= step) {
        now += step; wear();
        const shots = await Promise.all(screens.map(peer => peer.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now))), view = read(shots[0]), open = (view.phase === 'live' || view.phase === 'paused') && view.stage !== null;
        for (const shot of shots.slice(1)) assert.deepEqual(shot.publicView, shots[0].publicView, 'every screen is sent the same public view');
        assert.equal(shots[0].privateView, null, 'the TV is never sent a secret'); assert.equal(shots[1].privateView, null, 'nor are the glasses');
        assert.equal(!!view.result, open && view.stage === 'result'); assert.equal(!!view.reveal, view.phase === 'recap');
        phones.forEach((phone, index) => {
          const secret = shots[index + 2].privateView as Secret | null;
          assert.equal(view.wearer === null || view.wearer === specs.id, true, 'nobody on a phone is ever the wearer');
          assert.equal(secret !== null, open, `${phone.name}: every phone is an adviser, and is told its part`);
          if (secret) { secrets.set(phone.id, secret); told++; }
        });
      }
      return merged;
    };
    const until = async (done: (view: View) => boolean, maxMs = 120000) => { for (let waited = 0; ; waited += 200) { const view = await advance(); if (done(view)) return view; assert(waited < maxMs, 'timed out'); } };
    /** Point, pinch and hold, then let go. */
    const hold = async (at: Vec3, ms = 1100) => { aim = at; pinch = false; await advance(200); pinch = true; await advance(ms); pinch = false; return advance(200); };

    let view = await until(seen => seen.phase === 'ready');
    const advisers = phones, [ann] = advisers, seat = (id: string) => merged.roster.findIndex(item => item.id === id);
    assert.equal((await ann.peer.act(roundId, { kind: 'start', turn: view.turn })).accepted, false, 'only whoever wears the glasses starts the turn');
    assert.equal((await ann.peer.act(roundId, { kind: 'skip', turn: view.turn })).accepted, false, 'and no phone can skip it');
    assert.equal((await specs.peer.act(roundId, { kind: 'start', turn: view.turn })).accepted, true); view = await advance();
    assert.equal(view.phase, 'live'); assert.equal(view.stage, 'intro'); assert.equal(view.rig!.options.length, rounds === 4 ? 3 : 4); assert.equal(view.result, null);

    // The phones know their parts: two liars who know the answer and each other, five helpers with a clue each.
    const liars = advisers.filter(phone => secrets.get(phone.id)!.liar), helpers = advisers.filter(phone => !secrets.get(phone.id)!.liar);
    if (full) {
      const card = view.crew[seat(liars[0].id)];
      let flags = 0, solves = 0;
      for (let round = 0; round < rounds; round++) {
        if (round) view = await until(v => v.round === round && v.stage === 'intro');
        const rig = view.rig!, answer = secrets.get(liars[0].id)!.answer!;
        solves += worth(answer.length);
        for (const [step, option] of answer.entries()) {
          const acks = await Promise.all(advisers.map(p => p.peer.act(roundId, { kind: 'nudge', round, turn: view.turn, option, step, stamp: round === 0 })));
          assert.equal(acks.filter(ack => ack.accepted).length, count); flags += acks.length;
          view = await until(v => v.stage === 'advice');
          assert.equal(view.nudges.length, 7); assert.equal(view.stamps.length, round === 0 ? 7 : 0);
          for (const p of advisers) {
            const secret = secrets.get(p.id)!, desk = view.crew[seat(p.id)], size = view.crew.filter(d => d === desk).length;
            assert.equal(secret.voters, size); assert.equal(secret.votes![option], size * (round === 0 ? 2 : 1));
          }
          if (!round) {
            assert((await specs.peer.act(roundId, { kind: 'scan', round, turn: view.turn, step })).accepted);
            view = await advance(); assert(view.scan); assert(!view.scanner);
          }
          view = await hold(optionTargets(KINDS[rig.kind], rig.options.length)[option].p);
        }
        assert.equal(view.result?.ok, true);
      }
      const deeds = rounds === 4 ? 6 : 3;
      assert.equal(flags, deeds * count);
      const bets = await Promise.all(advisers.map(p => p.peer.act(roundId, { kind: 'predict', card, turn: view.turn })));
      assert(bets.every(ack => ack.accepted));
      view = await until(v => v.stage === 'accuse'); assert.equal(view.ballots, count);
      view = await hold(cardTargets(7)[card].p); assert(view.reveal?.caught);
      assert.equal(view.scores[seat(specs.id)], solves + PAY.catch);
      assert.equal(view.scores[seat(helpers[0].id)], rounds * PAY.help + deeds * PAY.believed + PAY.stamp + PAY.predict);
    } else {
      assert.equal(liars.length, 2); assert.deepEqual(secrets.get(liars[0].id)!.partners, [liars[1].id]); assert.equal(secrets.get(helpers[0].id)!.answer, undefined); assert.equal(secrets.get(helpers[0].id)!.clues.length, 1);
      const right = secrets.get(liars[0].id)!.answer![0], wrong = right === 0 ? 1 : 0, spot = (option: number) => optionTargets(KINDS[view.rig!.kind], view.rig!.options.length)[option].p;
      // Nudges: one each, public, and not for the glasses.
      assert.equal((await helpers[0].peer.act(roundId, { kind: 'nudge', turn: view.turn, round: 0, option: right })).accepted, true);
      assert.equal((await liars[0].peer.act(roundId, { kind: 'nudge', turn: view.turn, round: 0, option: wrong })).accepted, true);
      assert.match((await helpers[0].peer.act(roundId, { kind: 'nudge', turn: view.turn, round: 0, option: wrong })).reason, /used it/);
      assert.equal((await specs.peer.act(roundId, { kind: 'nudge', turn: view.turn, round: 0, option: 0 })).accepted, false);
      view = await until(seen => seen.stage === 'advice'); assert.deepEqual(view.nudges.map(([adviser, option]) => [view.advisers[adviser], option]).sort(), [[helpers[0].id, right], [liars[0].id, wrong]].sort());
      // The glasses come off mid-advice: the clock waits.
      const before = (await advance(1000)).left; specs.peer.send('input.release', { roundId, seq: ++seq });
      for (let waited = 0; view.phase !== 'paused'; waited += 100) { now += 100; view = read(await tv.take('game.snapshot', packet => packet.roundId === roundId && packet.serverTime === now)); assert(waited < 10000, 'the turn should pause'); }
      assert.equal(view.pose, null); view = await until(seen => seen.phase === 'live'); assert(before - view.left <= 500, 'the clock waited for the glasses');
      // The deed, done from the glasses' pose alone: point at the right thing, pinch and hold.
      view = await hold(spot(right)); assert.deepEqual(view.result, { ok: true, chosen: right, answer: [right], why: 'done' });
      // The second contraption: the wearer does the thing the other liar points at.
      view = await until(seen => seen.round === 1 && seen.stage === 'advice'); const answer = secrets.get(liars[1].id)!.answer!, decoy = view.rig!.options.findIndex((_, option) => !answer.includes(option));
      assert.equal(answer.length, 2); assert.equal((await liars[1].peer.act(roundId, { kind: 'nudge', turn: view.turn, round: 1, option: decoy })).accepted, true);
      view = await hold(spot(decoy)); assert.deepEqual(view.result, { ok: false, chosen: decoy, answer, why: 'wrong' });
      // The accusation: the wearer points at a liar's card. The reveal names both, and pays everyone.
      view = await until(seen => seen.stage === 'accuse'); assert.equal(view.rig, null); assert.equal(secrets.get(liars[0].id)!.answer, undefined);
      view = await hold(cardTargets(7)[view.advisers.indexOf(liars[0].id)].p, 900); assert.equal(view.phase, 'recap');
      const reveal = view.reveal!;
      assert.deepEqual([reveal.accused, reveal.caught, reveal.rounds], [liars[0].id, true, [1, 0]]); assert.deepEqual([...reveal.liars].sort(), liars.map(phone => phone.id).sort());
      assert.equal(reveal.gains[seat(specs.id)], worth(1) + PAY.catch); assert.equal(reveal.gains[seat(helpers[0].id)], PAY.help + PAY.believed); assert.equal(reveal.gains[seat(helpers[1].id)], PAY.help);
      assert.equal(reveal.gains[seat(liars[0].id)], PAY.spoiled, 'caught'); assert.equal(reveal.gains[seat(liars[1].id)], PAY.spoiled + PAY.fooled + PAY.escape, 'got away with it');
      assert(told > 500, 'the advisers’ phones were sent their parts all turn');

      // Turn two in opaque glasses: the TV is still told nothing (the advance checks it), and new people lie.
      mode = 'vr'; aim = null; view = await until(seen => seen.turn === 2 && seen.phase === 'ready', 60000); assert.equal(view.wearer, specs.id);
      assert.equal((await specs.peer.act(roundId, { kind: 'start', turn: 2 })).accepted, true); view = await advance(500);
      const again = view.advisers.filter(id => secrets.get(id)?.liar); assert.equal(again.length, 2); assert(!again.includes(liars[0].id) && !again.includes(liars[1].id), 'the part goes round');
      view = await until(seen => seen.phase === 'recap', 120000); assert.deepEqual(view.reveal!.rounds, [0, 0]); assert.equal(view.reveal!.accused, null);

      // The third and last turn is theirs too. Nobody on a phone can take it or pass it.
      view = await until(seen => seen.turn === 3 && seen.phase === 'ready', 60000); assert.equal(view.wearer, specs.id);
      for (const kind of ['start', 'skip']) assert.equal((await ann.peer.act(roundId, { kind, turn: 3 })).accepted, false);
      assert.equal((await specs.peer.act(roundId, { kind: 'start', turn: 3 })).accepted, true);
    }
    view = await until(seen => seen.phase === 'finale', 240000); assert.equal(view.scores.reduce((sum, score) => sum + score, 0) > 0, true);
    for (let waited = 0; room.roomView().phase !== 'results'; waited += 100) { now += 100; await delay(6); assert(waited < 40000, 'the round should complete'); }
    const result = (await tv.take('round.results', packet => packet.roundId === roundId)).outcome, best = Math.max(...view.scores);
    assert.deepEqual(result.rows.map((row: Packet) => row.playerId).sort(), [specs, ...phones].map(seat => seat.id).sort()); assert.deepEqual(result.winners.sort(), view.roster.filter((_, index) => view.scores[index] === best).map(item => item.id).sort());
  } finally { room.close(); await new Promise(resolve => server.close(resolve)); }
});
