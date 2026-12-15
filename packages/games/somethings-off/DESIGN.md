# Something’s Off · Design and tuning

A memory puzzle for one detective and a room of accomplices. Phones choose what changes, predict what will be caught, and try to trick the detective into accusing an innocent object. A fake wobble is most effective when the detective has good reason to be suspicious of that shelf.

## Cabinet

The detective sits or stands at the centre of three cases. Star is on the left, Moon straight ahead and Sun on the right. Each case has three shelves with three items each. The 27 slots sit 1.45 metres away. A pinching hand or controller supplies a ray, with gaze as a fallback. The closest exhibit within 7° is highlighted. The scene anchors to the wearer’s heading and eye height after handoff, re-entry and pause recovery. No walking, controller stick locomotion or forced camera turns are required.

The dealer shuffles a themed core, including the Royal Duck, and fills the remaining slots without replacement. There are 48 regular exhibits, five silly substitutes, eight paints, three sizes, upside-down variants and three accessories. Some exhibits already have faces or would look identical inverted, so those tricks are disabled. The original deal can already include accessories or unusual orientations. A pair of wings alone does not prove a change.

| Exhibition | Sample exhibits | Scan counts by | +1 survival bonus |
| --- | --- | --- | --- |
| Star Observatory | Saturn, telescope, space pet | Star, Moon, Sun | Halo, Repaint |
| Coral Arcade | Lighthouse, whale, shell | Top, middle, bottom shelves across cases | Flip, Swap |
| Glass Garden | Little fox, snail, sunflower | Left, middle, right column in each case combined | Grow, Shrink |
| Velvet Circus | Show rabbit, popcorn, big top | Star, Moon, Sun | Wings, Face |

`collection = -1` shuffles the four exhibitions and cycles through them. A fixed collection still deals a fresh arrangement every turn.

## One turn

1. **Handoff.** The same detective wears the glasses every turn: whoever joined as the glasses. Pinch to start. The shared director allows 30 seconds to read the instructions, then starts by itself. No phone can start or take the turn, or skip it while the glasses are on. If the glasses stay off for a minute before a turn, phones get **Skip this turn**, which moves to the same detective's next turn or the scores. Glasses that leave the room for 90 seconds before a turn starts forfeit that turn.
2. **Study.** The shutters rise for 20 seconds. Pinch any exhibit on each of two shelves to mark those rows. The marks are public, so a phone can plant a real trick nearby and later rattle a neighbour. Phones see rendered miniatures and previews. A trick may be revised until the deadline.
3. **Lights out.** The game locks votes, then plays a distinct sound and caption per trick. The shutters take 5.5–8.1 seconds to reopen, depending on how many tricks were chosen. Each phone may predict the exact number of catches once.
4. **Hunt.** The detective has 30, 45 or 60 seconds. Marked shelves show live counts of unsolved objects. Raise an open hand close to eye height for 900 ms or pinch the Scan panel for the exhibition’s three broader counts. A swap contributes two objects, but counts as one trick and either object solves it. Rattles give a location cue. A wrong pinch removes four seconds and freezes accusations for 1.5 seconds. An already-tried object cannot cost time twice. A sweep ends the hunt after 1.2 seconds.
5. **Reveal.** Reconstruct the original, then show each before/after pair, attribution and outcome. Time spent facing an undetected object is estimated from head direction within 9°. This is a geometric estimate, independent of eye tracking. Each reveal lasts 3.2 seconds. Scores remain up for 5.5 seconds.
6. **Rematch.** At the 12-second finale, any phone can start another visit. Scores reset and the detective stays the same. Waiting reaches platform results and the normal lobby replay, which keeps the glasses seat too. Nothing remembers who wore the glasses: only who joined as them.

## People and scoring

The headset occupies one of 64 seats and is a player: its owner’s name and colour are in the standings and the results. That player is the detective every turn. Everyone on a phone meddles every turn. Computer players fill to three meddlers by default, and always when there are no phones. Computer players never occupy a podium place.

Up to five meddlers can independently choose any unclaimed object or pair. Above five meddlers the server shuffles them into five balanced crews. Each crew receives five or six exhibits spread across the cabinet. A change must stay inside that hand, including both ends of a swap. Most votes wins. The earliest still-held vote breaks a tie. Reversing a swap is the same vote. Every crew member who voted earns the survival reward, even if they proposed a different trick. If nobody responds, the house supplies a trick and keeps the survival credit.

At 63 phones the five crews have 12 or 13 people each. A crew member can pick a different target and trick, back the leader, or change their vote. Each person still makes an independent prediction and chooses where and when to spend two rattles. Only crew phones show the silent warning when the detective looks at their trick. Phones track each active decoy, its remaining time and whether it has drawn attention. The TV can fit all 64 standings in three columns. Each phone shows its own rank above the scrollable list.

| Action | Award |
| --- | --- |
| Detective | `round(8 × caught / total) + 2 for a sweep − misses`, minimum 0 |
| Surviving Replace, Flip or Wings | 4 |
| Surviving Grow, Shrink, Face or Halo | 3 |
| Surviving Repaint or Swap | 2 |
| Featured survival bonus | 1 |
| Exact prediction | 2 |
| Bait | 1 after the detective points at the decoy for 400 ms continuously, upgraded to 3 total for an accusation within eight active seconds |
| Dare | 1 if your own trick still survives after you rattle it |

Each turn pays at most 10 per person. Phones have two personal rattles, five seconds between uses and at most one dare. A person cannot double up on a single active decoy. Echoes on the same target within half a second merge visually. Every qualifying baiter still earns credit, limited to once per person per accusation. A mistaken accusation never pays uninvolved phones. Caught players can continue setting bait and earning prediction points. Equal high scores share the win.

## Implementation and evidence

- `src/model.ts` contains the pure catalogue, positions, action/view types, legal transformations and tuning constants. `src/server.ts` owns the seeded deal, turn director, ballots, event stream, points and projections. `src/bot.ts` chooses legal targets, occasionally daring or baiting near the wearer’s view.
- `src/manifest.ts` uses a 30 Hz fixed step and 15 Hz snapshots. The roster, cabinet, score array and recap are revision-cached. The public cabinet is null during lights out. The TV and the glasses receive no private projection in any mode. Only a meddler receives that seat’s ballot, crew, prediction, current case file, rattle count and cooldown. A solved trick may be named before the reveal. A failed accusation can credit its baiter. AR mode switches cannot expose a separate TV secret.
- `src/phone.tsx` uses ordinary buttons and a 24-column WebP atlas. Only the TV and glasses mount Three. Reloading a phone restores the authoritative vote and accepted prediction. The unsubmitted draft is local to the same player, round, turn and stage. Tracking loss stops the game clock. After the director’s grace period the room visibly pauses. No return after 45 seconds cancels the turn without points.
- `src/wearer.ts` builds the in-world cards, marks, sign buttons, hand gesture, cursor and direction cue. `src/scene.tsx` uses the shared XR mounts and tracked avatar. `src/render/world.ts` instances repeated accessories, flags and floor details. `src/render/room.ts` merges fixed case geometry and builds shadows, velvet and patterned glass in memory. `src/show.ts` supplies public-only reveal captions and evidence. `src/audio.ts` supplies the synthesized sound recipes.
- A 27-piece selection of the heaviest models totals 40,700 triangles before trim, UI and room. Each model is one draw. The three accessory types use at most three additional draws. Aim for fewer than 65 headset draws and 100,000 triangles per eye during the hunt, with native refresh and no missed presses. Measure actual headset frame time on hardware. Browser stand-ins, geometry checks and server tests cannot establish thermal or stereo performance. The TV renders two views while the wearer is searching.

## Tuning after a room playtest

Start with the mystery tour and 45-second hunt. Compare caught fraction by collection, active crew size, trick choice, study time lost to tracking and the detective’s total against the median phone score: the points were balanced when everybody wore the glasses once, and now one player is the detective all game (2026-12-14, not re-tuned). A one-turn game is a quick challenge. The default visit is three turns, the long visit five, whatever the size of the room. The 30-second hunt favours experienced detectives.

If new players miss most changes, first try the 60-second option. Test whether they noticed the marked-shelf counters and scan before adjusting `TIME.study` or `SEALS`. If frequent misses feel punitive, tune `TIME.wrongCost` separately from `PAY.wrong`. If large-room play is noisy, adjust `TIME.rattleEvery` and the echo window before adding tricks. Compare how often a decoy draws the ray with how often it causes a miss before tuning `TIME.notice` and `PAY.notice`. Keep the 10-point ceiling and compare the roles again after changing payouts. Update visible copy, demo captions and assertions alongside timing or score changes.
