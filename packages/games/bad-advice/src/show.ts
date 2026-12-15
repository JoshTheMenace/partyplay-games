/** Shared display language. No scene has access to a deal. */
import type { XrPanelContent } from '../../../party-xr/src/ui';
import { CREWS, KIND, KINDS, clockText, revealAt, worth, type Result, type View } from './model';

export const playing = (view: View) => view.phase === 'live' || view.phase === 'paused';
export const stageOf = (view: View) => playing(view) ? view.stage : null;
export const seatOf = (view: View, id: string | null) => view.roster.find(seat => seat.id === id) ?? CREWS.find(seat => seat.id === id);
export const nameOf = (view: View, id: string | null) => seatOf(view, id)?.name ?? 'Someone';
/** Nobody on a phone: the glasses and three computer advisers. */
export const solo = (view: View) => view.roster.every(seat => seat.bot || seat.id === view.headsetId);
/** Whoever joined as the glasses. They wear them for the whole game. */
export const wearerName = (view: View) => nameOf(view, view.headsetId);
export const kindOf = (view: View) => view.rig ? KIND[KINDS[view.rig.kind]] : null;
export const revealNow = (view: View, nowMs: number) => view.phase === 'recap' && view.reveal ? revealAt(view.reveal, view.advisers, nowMs - view.phaseAt) : null;
export const failSeconds = (result: Result | null, stageMs: number) => result && !result.ok ? Math.max(-1, (stageMs - (result.why === 'time' ? 350 : 550)) / 1000) : -1;
export const victimOf = (result: Result) => result.chosen >= 0 ? result.chosen : result.answer[0];
export const ANSWER_AT = 2400;
export const standings = (view: View) => view.roster.map((seat, index) => ({ ...seat, score: view.scores[index], gain: view.reveal?.gains[index] ?? 0 })).filter(row => !row.bot).sort((a, b) => b.score - a.score);
export function standingOf(view: View, player: string | null) {
  const people = standings(view), match = people.find(p => p.id === player);
  return match && `Rank ${people.findIndex(p => p.score === match.score) + 1} of ${people.length} · ${match.score} points`;
}
export function recordOf(view: View, desk: number) {
  let total = 0, right = 0;
  for (const step of view.evidence) {
    if (step[desk]) total++;
    if (step[desk] > 0) right++;
  }
  return total ? `${right}/${total} right` : 'No flags';
}

type Line = { eyebrow?: string; title: string; footer?: string; tone: NonNullable<XrPanelContent['tone']>; progress?: number };
export function headline(view: View, nowMs: number): Line {
  const who = wearerName(view), stage = stageOf(view), kind = kindOf(view), told = revealNow(view, nowMs);
  if (view.phase === 'handoff') return { eyebrow: `Turn ${view.index + 1} of ${view.turns}`, title: `${who}, glasses on!`, tone: 'sun' };
  if (view.phase === 'ready') return { eyebrow: who, title: 'Pinch to start', tone: 'lime' };
  if (view.phase === 'paused') return { title: 'Paused', footer: 'Put the glasses back on', tone: 'coral' };
  if (view.phase === 'finale' || view.phase === 'done') return { eyebrow: 'Workshop closed', title: 'Thanks for the advice', tone: 'sun' };
  if (told) {
    const reveal = view.reveal!, seat = view.roster.findIndex(item => item.id === view.headsetId);
    if (reveal.abandoned) return { eyebrow: 'Turn abandoned', title: 'No points', tone: 'cream' };
    if (told.beat === 'lead') return { eyebrow: `${who} accuses`, title: reveal.accused ? `${nameOf(view, reveal.accused)}…` : 'Nobody!', tone: 'sun' };
    if (told.beat === 'accused') return reveal.caught
      ? { eyebrow: 'Caught!', title: `${nameOf(view, reveal.accused)} lied`, tone: 'lime' }
      : { eyebrow: 'False alarm', title: `${nameOf(view, reveal.accused)} told the truth`, tone: 'coral' };
    if (told.beat === 'liar') return { eyebrow: 'Got away with it', title: `${nameOf(view, told.focus)} lied`, tone: 'coral' };
    return { eyebrow: `${who} solved ${reveal.rounds.filter(Boolean).length} of ${reveal.rounds.length}`, title: `+${reveal.gains[seat] ?? 0} points`, tone: 'sun' };
  }
  if (stage === 'intro' && kind) return { eyebrow: `Machine ${view.round + 1} of ${view.rounds}`, title: kind.name, footer: view.rig!.steps > 1 ? kind.task.replace('the right', 'two').replace(/(\w+)$/, '$1s in order') : kind.task, tone: 'sun' };
  if (stage === 'advice' && kind) return {
    eyebrow: view.rig!.steps > 1 ? `${kind.task} · ${view.done.length + 1}/2` : kind.task,
    title: clockText(view.left), progress: view.left / view.total, tone: view.left <= 7000 ? 'coral' : 'lime',
    footer: view.scan ? `Scan · ${view.scan}` : 'Point • pinch • hold',
  };
  if (stage === 'result' && view.result && kind) return view.result.ok
    ? { eyebrow: `+${worth(view.rig!.steps)} points`, title: 'It worked!', tone: 'lime' }
    : { eyebrow: view.result.why === 'time' ? 'Too slow' : `Wrong ${kind.thing}`, title: kind.flop, tone: 'coral' };
  if (stage === 'accuse') return { eyebrow: 'Who lied? Pinch and hold', title: clockText(view.left), progress: view.left / view.total, tone: 'grape' };
  return { title: 'Bad Advice', tone: 'sun' };
}
