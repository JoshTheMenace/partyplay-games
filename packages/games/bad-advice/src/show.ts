/**
 * What a screen says about the game, in words: shared by the machine's sign in the 3D world, the TV's overlay and the
 * phones. Pure; given only views, so it can say nothing a screen was not sent.
 */
import type { XrPanelContent } from '../../../party-xr/src/ui';
import { KIND, KINDS, ORDINAL, clockText, revealAt, worth, type Result, type View } from './model';

export const playing = (view: View) => view.phase === 'live' || view.phase === 'paused';
export const stageOf = (view: View) => playing(view) ? view.stage : null;
export const seatOf = (view: View, id: string | null) => view.roster.find(seat => seat.id === id);
export const nameOf = (view: View, id: string | null) => seatOf(view, id)?.name ?? 'Someone';
export const solo = (view: View) => view.wearer === view.headsetId;
export const wearerName = (view: View) => solo(view) ? 'The wearer' : nameOf(view, view.wearer);
export const kindOf = (view: View) => view.rig ? KIND[KINDS[view.rig.kind]] : null;
/** Where the reveal has got to, or null outside it. */
export const revealNow = (view: View, nowMs: number) => view.phase === 'recap' && view.reveal ? revealAt(view.reveal, view.advisers, nowMs - view.phaseAt) : null;
/** The contraption's own disaster starts a moment after the wrong deed (or the buzzer). Seconds into it, or -1. */
export const failSeconds = (result: Result | null, stageMs: number) => result && !result.ok ? Math.max(-1, (stageMs - (result.why === 'time' ? 500 : 900)) / 1000) : -1;
/** The thing a disaster happens to: whatever was wrongly done, or (out of time) the thing that should have been. */
export const victimOf = (result: Result) => result.chosen >= 0 ? result.chosen : result.answer[0];
/** When the right thing is shown after a disaster, in milliseconds into the result. */
export const ANSWER_AT = 3300;
export const standings = (view: View) => view.roster.map((seat, index) => ({ ...seat, score: view.scores[index], gain: view.reveal?.gains[index] ?? 0 })).sort((a, b) => Number(a.bot) - Number(b.bot) || b.score - a.score);

export type Line = { eyebrow?: string; title: string; footer?: string; tone: NonNullable<XrPanelContent['tone']> };
/** The headline of the moment: what the machine's sign says, and the TV's caption. */
export function headline(view: View, nowMs: number): Line & { progress?: number } {
  const who = wearerName(view), stage = stageOf(view), kind = kindOf(view), told = revealNow(view, nowMs);
  if (view.phase === 'handoff') return { eyebrow: `Turn ${view.index + 1} of ${view.turns}`, title: solo(view) ? 'Glasses on!' : `${who}: glasses on!`, tone: 'sun' };
  if (view.phase === 'ready') return { eyebrow: solo(view) ? 'Ready when you are' : who, title: 'Pinch to start', tone: 'lime' };
  if (view.phase === 'paused') return { title: 'Paused', footer: 'Put the glasses back on', tone: 'coral' };
  if (view.phase === 'finale' || view.phase === 'done') return { eyebrow: 'That’s the evening', title: 'Thanks for the advice', tone: 'sun' };
  if (told) {
    const reveal = view.reveal!, seat = view.roster.findIndex(item => item.id === view.wearer), caught = reveal.caught;
    if (reveal.abandoned) return { eyebrow: 'Turn abandoned', title: 'No points', tone: 'cream' };
    if (told.beat === 'lead') return reveal.accused ? { eyebrow: `${who} accuses`, title: `${nameOf(view, reveal.accused)}…`, tone: 'sun' } : { eyebrow: `${who} accuses`, title: 'Nobody!', tone: 'cream' };
    if (told.beat === 'accused') return caught ? { eyebrow: 'Caught!', title: `${nameOf(view, reveal.accused)} LIED`, tone: 'lime' } : { eyebrow: 'Wrong!', title: `${nameOf(view, reveal.accused)} was honest`, tone: 'coral' };
    if (told.beat === 'liar') return { eyebrow: 'Got away with it', title: `${nameOf(view, told.focus)} LIED`, tone: 'coral' };
    return { eyebrow: `${who}: ${reveal.rounds.filter(Boolean).length} of ${reveal.rounds.length} worked`, title: `+${reveal.gains[seat] ?? 0} points`, tone: 'sun' };
  }
  if (stage === 'intro' && kind) return { eyebrow: `Contraption ${view.round + 1} of ${view.rounds}`, title: kind.name, footer: view.rig!.steps > 1 ? `${kind.task.replace('the right', `${view.rig!.steps} right`).replace(/(\w+)$/, '$1s')}, in order` : kind.task, tone: 'sun' };
  if (stage === 'advice' && kind) return { eyebrow: view.rig!.steps > 1 ? `${kind.task}: ${ORDINAL[view.done.length]} of ${view.rig!.steps}` : kind.task, title: clockText(view.left), progress: view.left / view.total, tone: view.left <= 8000 ? 'coral' : 'lime' };
  if (stage === 'result' && view.result && kind) return view.result.ok ? { eyebrow: `It worked: +${worth(view.round)}`, title: 'CORRECT!', tone: 'lime' } : { eyebrow: view.result.why === 'time' ? 'Too slow' : `Wrong ${kind.thing}`, title: kind.flop, tone: 'coral' };
  if (stage === 'accuse') return { eyebrow: 'Who lied to you? Point and hold', title: clockText(view.left), progress: view.left / view.total, tone: 'grape' };
  return { title: 'Bad Advice', tone: 'sun' };
}
