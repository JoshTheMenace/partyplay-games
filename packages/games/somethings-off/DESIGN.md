# Something's Off: design

Working title; the id `somethings-off` is fixed. An XR-glasses prototype: one wearer, phones for everyone else, the TV as a mirror.

## The pitch

A memory game turned into sabotage. The wearer gets 20 seconds to memorise a cabinet of 27 curiosities. The lights go out, and every phone secretly changes one thing. Lights on: the wearer hunts, pointing at what changed and pinching to accuse it, while the phones rattle innocent things as bait and try to keep a straight face. Then the reveal replays every change and names who did it.

## A turn (about 90 seconds with the default 45-second hunt)

| Stage | Length | Wearer | Phones | TV |
| --- | --- | --- | --- | --- |
| Ready | until a pinch (30 s at most) | reads the card, pinches Start | the wearer's phone can start or pass | the three steps of a turn |
| Study | 20 s | looks, points to read names | tap a thing, tap what to do to it | over the wearer's shoulder; how many phones have chosen |
| Dark | 3 to 11 s, longer if someone is slow to choose | hears each change happen | watch their change go in; stragglers are chosen for | the blinds shudder; in VR it shows who is doing what |
| Hunt | 30, 45 or 60 s | points and pinches to accuse | rattle bait, dare, sweat | clock, found count, what was heard, a news line |
| Reveal | 2.4 s + 3.2 s a change + 5.5 s | watches each change again | captions, then their own winnings | camera pushes in on each change, names it, then the sums |

Everyone wears the glasses once (or twice, a setting; someone playing alone always gets two turns), in a shuffled order, then final scores, then the platform's results. Every turn deals a new cabinet.

## The place

Three tall display cases in an arc: the **Star**, **Moon** and **Sun** cases, each with three shelves of three things. That is 27 slots with names a person can say out loud ("Moon case, top shelf, left"), which matters when the room starts heckling.

- 37 things, each a distinct silhouette made in code: 32 curiosities (teapot, rubber duck, rocket, cactus, top hat, owl, globe, alarm clock, toy drum, chess king, sailing boat, robot and so on) and 5 silly stand-ins that only arrive as pranks (garden gnome, traffic cone, rubber chicken, plunger, banana). Each turn deals 27, each in one of its own paints; a few arrive already small, large, upside down or wearing a face, so no size, pose or pair of eyes gives a change away by itself.
- The cases stand 1.45 m from the wearer; the outer two are turned 44° in. Everything is within about 63° of straight ahead, so the whole hunt is a turn of the head and shoulders. The shelves are at 0.76, 1.18 and 1.6 m for a 1.6 m eye line (the cabinet is set to the wearer's own height each turn), so nothing is above the eyes and the lowest shelf is 30° down: no bending, no walking, no reaching. The cases stand outside a 2 × 2 m space; the wearer never goes to them.
- Hands only. Pointing is a ray from the hand (or the gaze on glasses without hand tracking); the nearest thing within 8° of the ray is the one meant, and it wears a ring and its name. A pinch accuses. The only button is Start, and any pinch presses it.
- Blinds hang in front of each case. They are down between turns and in the dark, which is what makes "lights out" work on glasses that cannot make the room dark.

### How it sits in AR

In see-through glasses only the cabinet, its things, the blinds and the signs are drawn; the shop around it (floor, tent walls, windows, bulbs) is on the backdrop layer and is left out, so the cases stand in the player's own room. Each turn the cabinet is placed round whoever is wearing the glasses when they go on: centred on their head, facing the way they face, floor at their eye height minus 1.6 m. They can stand anywhere with a little room to turn. The cases are virtual and 1.45 m away, so they may overlap a real sofa or wall; nothing needs to be cleared because nobody walks.

Narrow see-through optics show about one case at a time. Three things cope with that: a small arrow at the edge of view points at whatever just rattled, at the change the reveal is replaying, or back at the cabinet if the wearer has turned away; the clock is a sign over the middle case rather than a card in front of the eyes; and every change is big enough to see from the wearer's spot (below). In the dark the room cannot go dark, so the blinds come down instead and shudder with every change.

In VR the same cabinet stands in a small curiosity shop at night, and the dark is real.

## Changes

Each phone picks one thing and one of seven changes, from big buttons:

| Change | Worth if it survives | What the wearer hears |
| --- | --- | --- |
| Replace (a silly thing stands there instead) | 1 | a pop |
| Flip (upside down) | 1 | a clunk |
| Grow, Shrink (one size, of three: 0.62, 1, 1.42) | 2 | a stretch, a squeak |
| Face (googly eyes on, or off) | 2 | a boop |
| Repaint (a paint far from the old one) | 3 | a splat |
| Swap (trades places with another thing) | 3 | a shuffle |

- Bolder is worth less; subtler is worth more, and only if it survives the hunt. A found change pays its value to the wearer instead.
- Fair: every change is visible from the wearer's spot. Sizes differ by 40% or more, repaints move to a contrasting paint, faces are on the front, and there are no hidden sides (nothing can be turned to face the wall). A change that would do nothing is refused with a reason (a ball cannot be flipped; a giant thing cannot grow).
- Two phones cannot take the same thing: the second is told who got there first, on the phone and by the server.
- Quick: one tap on a thing (the phone zooms to that case), one tap on a change. A pick can be changed until it is made. Anyone who has not chosen ten seconds into the dark is chosen for.

## The dark

The public view carries no cabinet at all in the dark, only the order and the kind of each change as it is made (one every 1.3 s). The wearer hears each kind's own noise and reads "You heard: a clunk, a splat"; nothing says where. That list stays up through the hunt on the sign and the TV ("still hiding: a splat"), so the wearer knows what kind of difference to look for: it is the difference between guessing and deducing.

## The hunt

- Pinch at a changed thing: found. Its value goes to the wearer, the meddler gets nothing for it, and its noise is ticked off.
- Pinch at an innocent thing: wrong. The wearer loses a point and 4 seconds, their pinch freezes for 1.5 s, and every meddler gets a point.
- Phones are not finished. Each has three **rattles**. Rattling an innocent thing is **bait**: if the wearer accuses it within 8 seconds, the baiter gets 2 more. Rattling your own change is a **dare**: 1 more if it still survives. The wearer hears and sees every rattle but not whose it was.
- A phone whose change is under the wearer's gaze or ray gets a red frame, "They are looking right at it!", a heartbeat and a buzz.
- Finding everything ends the hunt early and pays a 3-point sweep.

## The reveal

The cabinet returns to how it was, then each change happens again in front of everyone, caught ones first and the best-paid survivor last: the thing puffs into its changed look, wears its culprit's name and colour, and a caption says who did what, whether it got away, and what it paid. For survivors the server has counted how long the wearer's head pointed straight at it: "Got away with it: +3. Mira looked straight at it for 4 seconds." Then the sums, then the glasses pass on. The glasses get the same reveal on a banner, with a ring on the thing and the arrow to find it.

## Who is told what

The rule the game stands on: **until a change is found or the turn ends, the wearer's device is sent the cabinet as it now is and never which things changed or who changed them.**

- `publicView` goes to every screen, glasses included. Study: the cabinet as dealt. Dark: no cabinet. Hunt: the cabinet as it now is. It lists found changes (with their culprits), rattles (without), and the kinds heard. It never holds the dealt cabinet during the hunt, a list of changes, or a culprit of anything unfound.
- `playerView` is the secret (the dealt cabinet, every change, who made it). Only a meddler's phone gets it. The glasses' seat and the wearer's own phone get `null`.
- The TV has no seat. `displayView` (an optional rule added to the contract for this) sends it the secret only when the room says the wearer cannot see it: the glasses report an opaque VR session, or the host chose "always". In AR, and with a stand-in, the TV gets `null` and shows exactly what the wearer may know. A "never" setting keeps it that way in VR too.
- `tests/secrets.test.ts` plays turns and fails if anything the glasses are sent differs between two rooms that differ only in the secret, or names a slot or a culprit early. `tests/room.test.ts` checks every snapshot on real sockets, per recipient.

The server judges everything: picks, accusations (only the glasses' seat may accuse), bait windows, stares, scores.

## Screens

- **Glasses.** The cabinet; a ring and a name on whatever is pointed at; a sign over the middle case with the clock, the found count and what is still hiding; short banners (found, wrong, ten seconds); the arrow cue. Nothing sits over the shelves while they are being memorised.
- **TV.** A camera above and behind the wearer, drawn from their head pose, with their avatar (head, hands, the ray), and their own view inset. During the reveal it pushes in on each change. It always has something to say: the steps before a turn, who has chosen, the shuddering blinds, the clock and news line in the hunt, the story in the reveal, the sums, the final scores.
- **Phones.** A real 3D view of the same room from above and behind the wearer, framed in whatever part of the screen the controls leave free, with the wearer's head, hands and ray in it. Tapping a thing zooms to its case. A meddler's phone shows every change and whose it is.

## Computer meddlers and playing alone

With "fill a small room" on (the default), computer meddlers bring the meddlers up to three. One person with the glasses and no phones gets three; two people get two. They choose at their own moment in the study, rattle now and then (more often a thing in the case the wearer is facing), and sometimes dare their own. They score, and are listed apart on the results.

## Settings

The hunt (30, 45, 60 s); turns each (1, 2); what the glasses show (a shop in VR, your own room in AR); what this TV shows (auto, always, never); computer meddlers (on, off).

## Decisions

- **A cabinet, not a room to walk round.** The brief's 2 × 2 m, hands-only, nothing-to-bend-for limits rule out most of a room. Shelves in an arc keep 27 things in reach of a head turn and give every slot a name.
- **The blinds do the hiding, not only the dark.** AR glasses cannot darken a room, and the TV must never show the cabinet mid-change.
- **Noises by kind.** Without them the hunt is a memory test with a coin flip at the end; with them it is detective work, and the room gets to hear its own mischief.
- **One change a phone, a fixed study.** With eight phones seven things change, which is a lot for 30 seconds; the default hunt is 45. Not tuned with people.
- **The TV is told through its own rule.** The alternative was to put the secret in the public view and trust the glasses' code not to draw it, which the tests could never prove.

## Not known without real glasses and real people

Whether 27 is the right number to memorise in 20 seconds; whether 8° of pointing forgiveness feels right with real hand tracking and tremor; whether the three changes worth 3 are really the hardest to spot; whether narrow see-through optics make the outer cases a chore; how the cabinet reads against a cluttered real room; whether the noises are distinct enough through a headset's speakers in a loud room.
