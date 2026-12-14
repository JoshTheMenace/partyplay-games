/** Only public room facts enter the TV and glasses scene, including the first-person inset. */
import { Group, MeshLambertMaterial, Vector3, type Camera, type Object3D } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import type { XrPose } from '../../../../party-xr/src/pose';
import type { XrSfx } from '../../../../party-xr/src/sfx';
import type { XrBlend } from '../../../../party-xr/src/ui';
import { GRAB, KINDS, ORDINAL, cardPlace, cardTargets, aimAt, optionTargets, reachOf, type View } from '../model';
import { ANSWER_AT, failSeconds, headline, recordOf, revealNow, seatOf, stageOf, victimOf } from '../show';
import { buildAvatar, buildBots, buildCards, buildTags, type CardFace, type Mess, type Tag } from './cast';
import { buildFx } from './fx';
import { CREAM, CUSTARD, LIME, SUN, clamp, ease } from './kit';
import { buildRigs } from './rigs';
import { buildShop, type Mood } from './shop';

export type Role = 'wearer' | 'tv';
export type Frame = {
  view: View;
  pose: XrPose | null; nowMs: number; seconds: number; dt: number; camera: Camera;
  /** The glasses predict their own grip between snapshots; the other screens take the server's. */
  grip?: readonly [number, number] | null;
  blend?: XrBlend;
};
/** What a camera outside the wearer should be looking at. */
export type Shot = 'wide' | 'over' | 'deed' | 'react' | 'fall' | 'cards';
const GOO = '#7bd34e', SMOKE = '#8a63c9', HEAD = new Vector3(0, 1.6, 0), MOUTH = new Vector3(0, 2.0, -1.12), CHIMNEY = new Vector3(.42, 3.56, -2.35), CENTRE = new Vector3(0, 1.25, -1.05);

export type World = ReturnType<typeof buildWorld>;
export function buildWorld(scope: ResourceScope, parent: Object3D, role: Role, sfx: XrSfx) {
  const shared = scope.own(new MeshLambertMaterial({ vertexColors: true })), shop = buildShop(scope, parent, shared), group = shop.group, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rigs = buildRigs(scope, group, shared), fx = buildFx(scope, group, reduced, role === 'wearer'), avatar = role === 'tv' ? buildAvatar(scope, group) : { head: new Group(), update() {} }, bots = buildBots(scope, group), tags = buildTags(scope, group, role === 'tv' ? 1.32 : 1), cards = buildCards(scope, group);
  const play = (name: string, pan = 0) => { sfx.play(name, { pan }); }, look = new Vector3(), head = new Vector3(), spot = new Vector3(), tagList: Tag[] = [], rings: { option: number; color: string }[] = [];
  let key = '', t = 0, rig: View['rig'] = null, rigKey = '', rise = 0, cardRise = 0, faces: CardFace[] = [], mess: Mess = null, messTurn = -1, drop = 0, steam = 0, ticked = 0;
  let nudges = 0, stamps = 0, says = 0, dones = 0, gripAt = -1, beat = '', fired = new Set<string>();
  const tagsByOption = Array.from({ length: 6 }, () => [] as number[]);
  const pool = Array.from({ length: 8 }, (): Tag => ({ at: new Vector3(), color: CREAM, style: 'flag', text: '' }));
  const put = (option: number, y: number, text: string, color: string, style: Tag['style']) => {
    const tag = pool[tagList.length]; tag.at.set(...optionTargets(KINDS[rig!.kind], rig!.options.length)[option].p).setY(y);
    tag.text = text; tag.color = color; tag.style = style; tagList.push(tag);
  };
  /** Do something once per stage. */
  const once = (name: string, when: boolean, run: () => void) => { if (when && !fired.has(name)) { fired.add(name); run(); } };
  const world = {
    group, shop, rigs, fx, avatar, head: avatar.head,
    /** How hard a camera outside the wearer should shake (never the wearer's own). */
    shake: 0,
    shot: 'wide' as Shot, focus: new Vector3(0, 1.3, -1),
    /** The cards shot has closed in on one card. */
    tight: false,
    /** The thing the wearer points at, or the card, or -1: for the wearer's hover label. */
    hover: -1,
    update(frame: Frame) {
      const { view, pose, dt } = frame, additive = frame.blend === 'additive', seconds = reduced ? 0 : frame.seconds, stage = stageOf(view), live = view.phase === 'live', told = revealNow(view, frame.nowMs), wearer = seatOf(view, view.wearer);
      // The stage clock: the server's, carried forward between snapshots.
      const now = `${view.turn}|${view.round}|${stage}|${view.phase === 'recap'}`; if (now !== key) { key = now; t = view.t; fired = new Set(); ticked = 0; if (stage === 'intro') { play('rise'); fx.puff(CENTRE, CREAM, 7, .5, .9, .7, .5); nudges = says = dones = 0; } if (stage === 'accuse') play('cards'); }
      else if (live) { t += dt * 1000; if (Math.abs(t - view.t) > 250) t = view.t; } else t = view.t;
      if (view.turn !== messTurn) { messTurn = view.turn; mess = null; fx.clear(); }
      if (pose) head.set(...pose.head.p); else head.copy(HEAD);
      const kind = view.rig ? KINDS[view.rig.kind] : null, result = stage === 'result' ? view.result : null, fail = failSeconds(result, t), victim = result ? victimOf(result) : -1;

      // The contraption: up in the intro, there for the advice and the result, gone into the bench after.
      if (view.rig) { rig = view.rig; rigKey = `${view.turn}|${view.round}`; rise = stage === 'intro' ? clamp(t / 1500) : 1; } else { rise = Math.max(0, rise - dt / .4); if (rise <= 0) rig = null; }
      const grip = frame.grip !== undefined ? frame.grip : view.grip, pointing = live && pose ? reachOf(pose) : null;
      // A pinch locks onto its first target even if the ray drifts across another one.
      const hover = grip?.[0] ?? (pointing && view.rig && stage === 'advice' ? aimAt(pointing, optionTargets(kind!, view.rig.options.length), option => !view.done.includes(option)) : pointing && stage === 'accuse' ? aimAt(pointing, cardTargets(view.advisers.length)) : -1);
      world.hover = hover;
      // Never stack a crowd over a choice. Three or more flags collapse to a count, with names on the TV.
      rings.length = 0; tagList.length = 0;
      const crowded = !!view.rig && view.rig.options.length > 4;
      if (view.rig && kind) {
        const y = Math.min(GRAB[kind][0] + GRAB[kind][1] + .085, 1.4);
        if (result && t >= ANSWER_AT) result.answer.forEach((option, step) => {
          rings.push({ option, color: LIME }); put(option, y, view.rig!.steps > 1 ? ORDINAL[step] : 'Right', LIME, 'mark');
        });
        else {
          for (const list of tagsByOption) list.length = 0;
          for (const [desk, option] of view.nudges) tagsByOption[option].push(desk);
          tagsByOption.forEach((desks, option) => {
            if (desks.length > 2) { put(option, y, `${desks.length} flags`, SUN, 'flag'); return; }
            desks.forEach((desk, i) => {
              const seat = seatOf(view, view.advisers[desk])!;
              const label = seat.name;
              put(option, y - (desks.length - i - 1) * .092, `${view.stamps.includes(desk) ? '★ ' : ''}${label}`, seat.color, 'flag');
            });
          });
        }
      }
      const done = result && result.chosen >= 0 && !view.done.includes(result.chosen) ? [...view.done, result.chosen] : view.done;
      rigs.update({ rig, key: rigKey, rise, hover: stage === 'advice' ? hover : -1, grip: stage === 'advice' ? grip : null, done: view.rig ? done : [], fail, victim, rings, seconds, dt, camera: frame.camera });
      tags.update(view.rig ? tagList : [], dt, crowded ? .8 : 1, additive);

      // Noises for things the room did.
      if (view.stamps.length > stamps) play('stamp'); else if (view.nudges.length > nudges) play('nudge');
      once('scan', !!view.scan && stage === 'advice', () => play('scan'));
      stamps = view.stamps.length; nudges = view.nudges.length; if (view.says.length > says) play('say'); says = view.says.length;
      const pan = (option: number) => role === 'wearer' && view.rig ? clamp(rigs.grab(option).x * 1.2, -1, 1) : 0;
      if (view.rig && done.length > dones && kind) play(kind, pan(done[done.length - 1])); dones = view.rig ? done.length : 0;
      const holding = stage === 'advice' && grip ? grip[0] : -1; if (holding >= 0 && holding !== gripAt) play('creak', pan(holding)); gripAt = holding;
      if ((stage === 'advice' || stage === 'accuse') && live && view.left <= 5000 && view.left > 0 && Math.ceil(view.left / 1000) !== ticked) { ticked = Math.ceil(view.left / 1000); play('tick'); }

      // The result: it worked, or the contraption does its worst.
      if (result?.ok) { once('right', t >= 250, () => { play('right'); fx.confetti(spot.set(0, 2.05, -1.15)); fx.puff(CHIMNEY, CREAM, 4, .5, 1.4, .2, 1.2); }); once('more', t >= 900, () => fx.confetti(spot.set(0, 1.5, -.9))); }
      else if (result && kind) {
        once('wrong', true, () => play(result.why === 'time' ? 'alarm' : 'wrong'));
        const land = (color: string, what: Mess) => () => { mess = what; fx.splat(color); fx.puff(role === 'wearer' ? spot.copy(head).lerp(CENTRE, .67) : head, color, 7, .24, .8, .6, .25); world.shake = 1; play('splat'); };
        if (kind === 'levers') { once('aim', fail >= 0, () => play('cannon')); once('fire', fail >= .5, () => { fx.flash(MOUTH, SUN, 1.1); fx.puff(MOUTH, CUSTARD, 3, .3, .5, .2, .1); fx.throw(MOUTH, head, CUSTARD, .24, land(CUSTARD, 'custard')); }); }
        else if (kind === 'ropes') { once('open', fail >= 0, () => { play('trapdoor'); world.shake = .5; }); once('dust', fail >= .95, () => { fx.puff(spot.set(head.x, .2, head.z), '#b9a58c', 8, .5, 1.1, .9, .7); world.shake = .8; }); }
        else if (kind === 'bottles') { once('fizz', fail >= 0, () => play('fizz')); once('bang', fail >= .7, () => { play('kaboom'); fx.flash(CENTRE, '#e9c8ff', 4); fx.puff(CENTRE, SMOKE, 10, .9, 2.2, 1.3, .5); fx.puff(spot.copy(head).lerp(CENTRE, .4), SMOKE, 5, .7, 1.8, .5, .4); fx.splat('#3a2f52', 3.4); mess = 'soot'; world.shake = 1.2; }); }
        else if (kind === 'bells') {
          once('chime', fail >= 0, () => play('chimes'));
          for (let i = 0; i < 3; i++) once(`note${i}`, fail >= .15 + i * .38, () => {
            fx.puff(rigs.grab(victim), '#6ce5ff', 5, .15, .95, .4, .58);
            fx.flash(rigs.grab(victim), '#b6ffff', .65);
          });
        } else if (kind === 'keys') {
          once('spring', fail >= 0, () => play('spring'));
          once('burst', fail >= .38, () => { fx.confetti(rigs.grab(victim)); fx.puff(rigs.grab(victim), '#efadff', 6, .22, 1.1, .6, .9); });
        } else if (kind === 'cakes' || kind === 'hives') {
          const jam = kind === 'cakes', color = jam ? '#f52966' : '#ffa933';
          once('wind', fail >= 0, () => play(jam ? 'cakes' : 'swarm'));
          once('stick', fail >= (jam ? .28 : .61), () => {
            fx.puff(rigs.grab(victim), color, 5, .18, 1, .5, .7);
            fx.throw(rigs.grab(victim), head, color, .36, land(color, jam ? 'jam' : 'honey'));
          });
        } else { once('swell', fail >= 0, () => play('swell')); once('spit', fail >= .62, () => { play('spit'); fx.throw(rigs.grab(victim), head, GOO, .26, land(GOO, 'goo')); }); once('hmph', fail >= 1.6, () => play('hmph')); }
      }
      // The trapdoor takes the wearer with it, as the room sees it; then they hang on its edge and look out, and climb back for the next thing.
      const fallen = kind === 'ropes' && fail >= .32, hang = fallen && fail >= 1.9; drop += ((fallen ? hang ? 1.3 : 2.6 : 0) - drop) * ease(dt, hang ? .28 : fallen ? .11 : .45);
      world.shake = Math.max(0, world.shake - dt * 2.2);
      avatar.update(pose, wearer?.color ?? '#28c6e7', mess, drop, hang, seconds, dt);

      // The computer advisers at their perches, and what each has said.
      const robots = view.advisers.map((id, index) => ({ seat: seatOf(view, id), index })).filter(item => item.seat?.bot);
      bots.update(view.phase === 'finale' || view.phase === 'done' ? [] : robots.map(({ seat, index }) => ({ name: seat!.name, color: seat!.color, says: view.rig ? view.says.find(([adviser]) => adviser === index)?.[1] ?? '' : '', shy: !!told && told.shown.includes(seat!.id) && view.reveal!.liars.includes(seat!.id) })), seconds, dt, additive);

      // The cards: up for the accusation, turned over one by one in the reveal.
      const showing = stage === 'accuse' || !!told && !view.reveal!.abandoned; cardRise = showing ? stage === 'accuse' ? clamp(t / 700) : 1 : Math.max(0, cardRise - dt / .35);
      if (showing) faces = view.advisers.map((id, index): CardFace => {
        const seat = seatOf(view, id), lied = !!told && view.reveal!.liars.includes(id), turned = !!told && told.shown.includes(id);
        return { name: seat?.name ?? '?', color: seat?.color ?? CREAM, bot: !!seat?.bot, accused: !!told && view.reveal!.accused === id, verdict: turned ? lied ? 'liar' : 'honest' : null, fill: stage === 'accuse' && grip && grip[0] === index ? grip[1] / 100 : 0,
          gain: told?.beat === 'sums' ? view.reveal!.gains[view.roster.findIndex(item => item.id === id)] ?? 0 : null, ask: stage === 'accuse', hot: stage === 'accuse' && hover === index, drum: !!told && (told.beat === 'lead' || told.beat === 'liar' && told.t < 700) && told.focus === id, record: recordOf(view, index) };
      });
      else if (cardRise <= 0) faces = [];
      cards.update(faces, cardRise, seconds, dt, additive);
      if (told) { const next = `${told.beat}|${told.focus}`; if (next !== beat) { beat = next; if (!view.reveal!.abandoned) play(told.beat === 'lead' ? 'drum' : told.beat === 'sums' ? 'sums' : told.beat === 'liar' || view.reveal!.caught ? 'liar' : 'honest'); } } else beat = '';
      once('finale', view.phase === 'finale', () => { play('fanfare'); fx.confetti(spot.set(0, 2.05, -1.15)); });

      // The machine: what it thinks, what it watches, what its mouth says.
      const mood: Mood = result ? result.ok ? 'happy' : fail < 0 ? 'alarm' : 'gloat' : stage === 'intro' || stage === 'advice' || stage === 'accuse' ? 'think' : view.phase === 'finale' ? 'happy' : 'idle';
      if (stage === 'advice' && grip && view.rig) look.copy(rigs.grab(grip[0])); else look.copy(head);
      steam += dt; if (steam > (mood === 'idle' ? 1.6 : .7)) { steam = 0; fx.puff(CHIMNEY, CREAM, 1, .34, 1.6, .08, .7); }
      shop.update(mood, look, stage === 'advice' || stage === 'accuse' ? view.left / view.total : null, seconds, dt);
      // The wearer's own cards hang in front of the sign: it keeps quiet behind them.
      shop.sign.mesh.visible = !(role === 'wearer' && (view.phase === 'ready' || view.phase === 'finale' || told?.beat === 'sums'));
      const line = headline(view, frame.nowMs); shop.sign.set({ eyebrow: line.eyebrow, title: line.title, footer: line.footer, tone: line.tone, ...(line.progress === undefined ? {} : { progress: line.progress }) }, frame.blend ?? 'opaque');
      fx.update(dt);

      // Where a camera outside the wearer should look.
      const focusCard = told && told.focus ? view.advisers.indexOf(told.focus) : -1;
      world.tight = showing && focusCard >= 0 && told!.beat !== 'sums';
      if (showing) { world.shot = 'cards'; if (world.tight) world.focus.set(...cardPlace(view.advisers.length, focusCard).p); else world.focus.set(0, 1.5, -1.2); }
      // A wrong deed is watched from over their shoulder until it lands on them, then from the machine's side of the bench.
      else if (result && !result.ok && fail >= 0 && kind === 'ropes') { world.shot = 'fall'; world.focus.copy(head); }
      else if (result && !result.ok && kind !== 'bells' && kind !== 'keys' && fail >= (kind === 'levers' ? .7 : kind === 'bottles' ? 1 : .86)) { world.shot = 'react'; world.focus.copy(head); }
      else if (stage === 'advice' && grip && view.rig) { world.shot = 'deed'; world.focus.copy(rigs.grab(grip[0])); }
      else { world.shot = stage === 'advice' || result && !result.ok ? 'over' : 'wide'; world.focus.set(0, 1.35, -1); }
    },
  };
  return world;
}
