/**
 * What a screen shows, worked out from what that screen was sent: the public view, and the secret if it got one (a
 * meddler's phone, or a TV the wearer cannot see). Pure, so the same words and the same cabinet appear on every screen.
 */
import { COLOR_NAMES, KIND, KINDS, THINGS, deed, revealAt, revealLooks, withPick, type Happening, type Look, type RevealItem, type Secret, type View } from './model';

/** A ring round a slot: someone is pointing at it, has chosen it, or owns it. */
export type Mark = { slot: number; color: string; size?: number; pulse?: boolean };
/** A name above a slot. claim: chosen, not yet done. live: done and still hidden from the wearer. found: caught. paid: got away with it. */
export type Label = { slot: number; text: string; color: string; style: 'claim' | 'live' | 'found' | 'paid' };
export type Pick = { kind: number; a: number; b?: number };

export const seatOf = (view: View, id: string | null | undefined) => view.roster.find(seat => seat.id === id);
export const nameOf = (view: View, id: string | null | undefined) => seatOf(view, id)?.name ?? 'Someone';
/** Whoever wears the glasses, by name; someone playing alone is just "you" to themselves and "the wearer" to the TV. */
export const wearerName = (view: View) => view.wearer === view.headsetId ? 'The wearer' : nameOf(view, view.wearer);
export const playing = (view: View) => view.phase === 'live' || view.phase === 'paused';
/** Where the reveal has got to, or null outside it. */
export const revealNow = (view: View, nowMs: number) => view.phase === 'recap' && view.reveal ? revealAt(view.reveal.items.length, nowMs - view.phaseAt) : null;

/** The cabinet as this screen may draw it; null means the blinds are down. `pick` is a phone's own choice, shown before it is made. */
export function looksFor(view: View, secret: Secret | null, nowMs: number, pick: Pick | null = null): Look[] | null {
  const told = revealNow(view, nowMs);
  if (told && view.scene) return revealLooks(view.reveal!, view.scene, told.made);
  if (secret && playing(view)) return withPick(secret.now, pick, view.turn);
  return view.scene;
}
/** The names above things: everything a screen with the secret knows, or only what has been found. */
export function labelsFor(view: View, secret: Secret | null, nowMs: number, me: string | null = null): Label[] {
  const told = revealNow(view, nowMs), ends = (change: { a: number; b?: number }) => change.b === undefined ? [change.a] : [change.a, change.b];
  if (told) return view.reveal!.items.slice(0, told.made).flatMap(item => ends(item).map((slot): Label => ({ slot, text: nameOf(view, item.by), color: seatOf(view, item.by)?.color ?? '#fff6e5', style: item.found ? 'found' : 'paid' })));
  if (secret && playing(view)) return secret.changes.flatMap(change => ends(change).map((slot): Label => ({ slot, text: change.by === me ? 'You' : nameOf(view, change.by), color: seatOf(view, change.by)?.color ?? '#fff6e5', style: change.found ? 'found' : change.applied ? 'live' : 'claim' })));
  return view.found.flatMap(found => ends(found).map((slot): Label => ({ slot, text: nameOf(view, found.by), color: seatOf(view, found.by)?.color ?? '#fff6e5', style: 'found' })));
}
/** The colour of whoever changed a slot, as far as this screen knows; cream when it does not. */
export function culprit(view: View, secret: Secret | null, slot: number): string {
  const known: readonly { a: number; b?: number; by: string }[] = view.reveal?.items ?? secret?.changes ?? view.found;
  return seatOf(view, known.find(change => change.a === slot || change.b === slot)?.by)?.color ?? '#fff6e5';
}
const thing = (look: Look | undefined) => look ? THINGS[look[0]].name : 'thing';
/** One change as the reveal tells it: "Sam flipped the Teapot", and how it ended. */
export function revealLine(view: View, item: RevealItem): { who: string; color: string; did: string; verdict: string; found: boolean } {
  const reveal = view.reveal!, scene = view.scene ?? reveal.base, wearer = wearerName(view), stared = item.stared >= 1500 ? ` ${wearer} looked straight at it for ${Math.round(item.stared / 1000)} seconds.` : '';
  return {
    who: nameOf(view, item.by), color: seatOf(view, item.by)?.color ?? '#fff6e5', found: item.found,
    did: deed(KINDS[item.kind], reveal.base[item.a], scene[item.a], item.b === undefined ? undefined : reveal.base[item.b]),
    verdict: item.found ? `Caught! +${item.pay} to ${wearer}` : `Got away with it: +${item.pay}${item.dares ? ` (${item.dares} dare${item.dares > 1 ? 's' : ''})` : ''}.${stared}`,
  };
}
/** A line for the newest thing that happened, as much as this screen knows. */
export function eventLine(view: View, secret: Secret | null, event: Happening): { text: string; tone: 'sun' | 'lime' | 'coral' | 'sky' } | null {
  const look = (secret?.now ?? view.scene)?.[event.s ?? 0], wearer = wearerName(view);
  switch (event.k) {
    case 'meddle': return { text: `Something changed: ${KIND[KINDS[event.kind ?? 0]].heard}`, tone: 'sky' };
    case 'rattle': {
      const by = secret?.who.find(([n]) => n === event.n)?.[1], own = by && secret?.changes.some(change => change.by === by && (change.a === event.s || change.b === event.s));
      return { text: by ? own ? `${nameOf(view, by)} dares: rattles their own ${thing(look)}!` : `${nameOf(view, by)} sets bait: rattles the innocent ${thing(look)}` : `The ${thing(look)} rattled…`, tone: 'sun' };
    }
    case 'wrong': return { text: `Wrong! The ${thing(look)} is innocent. 4 seconds gone${event.by ? `, and ${nameOf(view, event.by)}’s bait pays off` : ''}`, tone: 'coral' };
    case 'found': return { text: `${wearer} caught ${nameOf(view, event.by)}’s ${KIND[KINDS[event.kind ?? 0]].label.toLowerCase()}: the ${thing(look)}!`, tone: 'lime' };
  }
}
/** "a splat, a clunk and a boop", for the wearer in the dark and the checklist afterwards. */
export const heardText = (kinds: readonly number[]) => kinds.map(kind => KIND[KINDS[kind]].heard);
export const paintName = (look: Look) => COLOR_NAMES[look[1]];
