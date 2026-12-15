/** Shared display and immersive copy. Both are derived solely from the public projection. */
import { CREWS, KIND, KINDS, THINGS, deed, revealAt, revealLooks, scanLabels, type Happening, type RevealItem, type View } from './model';

export type Mark = { slot: number; color: string; size?: number; pulse?: boolean };
export const sealText = (count: number) => count < 0 ? 'Marked' : count ? `${count} left` : 'Clear';
export const seatOf = (view: View, id: string | null | undefined) => view.roster.find(seat => seat.id === id);
export const nameOf = (view: View, id: string | null | undefined) => seatOf(view, id)?.name ?? 'The house';
/** The detective: whoever joined as the glasses. */
export const wearerName = (view: View) => nameOf(view, view.headsetId);
export const playing = (view: View) => view.phase === 'live' || view.phase === 'paused';
export const revealNow = (view: View, nowMs: number) => view.phase === 'recap' && view.reveal ? revealAt(view.reveal.items.length, nowMs - view.phaseAt) : null;

/** Cache the re-enactment across animation frames until the next exhibit changes. */
export function cabinet() {
  let turn = -1, index = -1, shown: View['scene'] = null;
  return (view: View, nowMs: number) => {
    const told = revealNow(view, nowMs);
    if (!told || !view.scene) return view.scene;
    if (view.turn !== turn || told.made !== index) {
      turn = view.turn; index = told.made;
      shown = revealLooks(view.reveal!, view.scene, index);
    }
    return shown;
  };
}

export function revealLine(view: View, item: RevealItem) {
  const reveal = view.reveal!, scene = view.scene ?? reveal.base;
  const stare = item.stared >= 1500 ? ` In view for ${Math.round(item.stared / 1000)}s.` : '';
  return {
    who: nameOf(view, item.by),
    did: deed(KINDS[item.kind], reveal.base[item.a], scene[item.a], item.b === undefined ? undefined : reveal.base[item.b]),
    verdict: reveal.abandoned ? 'Turn cancelled' : item.found ? 'Caught by the detective!' :
      item.pay ? `+${item.pay} for ${view.grouped ? CREWS[item.crew] + ' voters' : 'the trick'}.${stare}` : 'The house slipped one past you.',
  };
}
export function eventLine(view: View, event: Happening) {
  const look = event.s === undefined ? null : view.scene?.[event.s], thing = look ? THINGS[look[0]].name : 'exhibit';
  switch (event.k) {
    case 'rattle': return `The ${thing} rattled. Bait or a bluff?`;
    case 'wrong': return event.by ? `${nameOf(view, event.by)} baited the ${thing}! −4s` : `The ${thing} is innocent. −4s`;
    case 'found': return `${nameOf(view, event.by)} caught! ${KIND[KINDS[event.kind!]].label} · ${thing}`;
    case 'seal': return 'Shelf marked! It will count changed objects during the hunt.';
    case 'scan': return 'Scan active · Counts drop as you solve the tricks.';
    case 'meddle': return KIND[KINDS[event.kind!]].label;
  }
}
export const scanText = (view: View) => scanLabels(view.collection).map((label, index) => `${label} ${view.scan?.[index] ?? 0}`).join('   ·   ');
export const clues = (view: View) => {
  const found = view.found.map(item => item.kind);
  return view.heard.map(kind => {
    const index = found.indexOf(kind);
    if (index >= 0) found.splice(index, 1);
    return { ...KIND[KINDS[kind]], solved: index >= 0 };
  });
};
/** Keep repeated clues legible on a single in-world sign. */
export function clueText(view: View) {
  const counts = new Map<string, number>();
  for (const { solved, label } of clues(view)) if (!solved) counts.set(label, 1 + (counts.get(label) ?? 0));
  return [...counts].map(([label, count]) => count > 1 ? `${count} × ${label}` : label).join(' · ');
}
