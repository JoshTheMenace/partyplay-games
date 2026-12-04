# Duck Duck Splat: design

A prototype, reworked on 2026-12-04. One person wears XR glasses and stands on a spot in a bakery; everyone else is a chef
behind the counter, throwing food at them from a phone. The wearer dodges with their real body, swats things back at whoever
threw them, wipes cream off their own view with a real hand, and ends the turn by punching a cake the whole room has charged.

Status and what was actually tested are in [README.md](README.md). This file is the rules, the numbers and the module map.

## What the rework changed, and why

The first version was a shooting gallery: phones pulled a 2D slingshot, the wearer could only dodge, a hit was a number, and
the wearer out-scored everybody. The concept survives (phones throw, the wearer dodges for real, the room watches). The rest:

| Before | Now |
| --- | --- |
| One-way: phones shoot, the wearer dodges | A fight: a swat sends it back and creams the thrower's phone; the cream cannon turns the tables; both hands punch the cake away |
| A hit was a number on a scoreboard | Cream over the wearer's view until a real hand wipes it off; a messier avatar on the TV; a replay of the best moment |
| A 2D slingshot, one kind of dodge | A 3D view from your own chef, a reticle and a dotted arc; five foods that each ask a different move |
| Sixty flat seconds | Warm-up, frenzy with volleys and the cannon, then one cake from the whole room |
| The wearer scored for every dodge and won every turn | The wearer defends a pot of spotless points; scripted evenings are in the tests |
| Booths, a slingshot that stretched | Chefs you can see, who wind up for at least 280 ms before anything leaves the hand |
| Nothing warned of a pie outside the view | An arrow at the edge of the view for every flight and every wind-up outside it, an approach ring, a whistle panned to its side |

## The loop

1. **Handoff.** The game names who wears the glasses next: on the TV, on their phone, in the glasses. The turn waits until
   the glasses are on a head. They may tap **Skip my turn**; after 12 seconds anyone may skip them.
2. **Ready.** "Feet on the spot. Pinch to start." The wearer pinches, or their own phone taps **Start my turn**, or the turn
   starts by itself after 30 s. The spot follows the wearer until this moment and never moves afterwards.
3. **Live**, 64 s (quick: 32 s), in four parts. The turn ends itself; the director's clock is only a backstop.

   | Part | Full | Quick | What happens |
   | --- | --- | --- | --- |
   | Warm-up | 0–14 s | 0–6 s | Pies only, slow reloads. Everyone learns the throw and the dodge. |
   | Frenzy | 14–50 s | 6–21 s | Everything flies. A volley at 23 s and 43 s (quick: one, at 18.5 s). The house lobs the cream cannon at 30 s (quick: 7 s), so the volley after it is the room’s answer once the phones are clean. |
   | Charge | 8 s | 5 s | Nobody throws. Every phone taps to charge one cake, one to four tiers. |
   | The Big One | 3.2 s of flight, 2.8 s of aftermath | same | It flies at the wearer. Both hands punch it away, or it buries them. |

4. **Recap**, 12 s. The TV replays the best moment of the turn in slow motion, then shows the tally. Then the next person.
   After everyone: **finale** with the standings and **Same again**, which restarts inside the same platform round so nobody
   re-enters XR. Otherwise the round completes and the platform shows results.

If the glasses come off or go silent mid-turn the clock stops, everything in the air fizzles and the turn resumes when they
are back. Turn direction, seats and the wearer's pose come from `packages/party-xr`.

## Space and units

WebXR axes: metres, +Y up, −Z forward, right-handed. The **spot** is the origin on the floor; the wearer faces −Z.

- **Ring**: radius 0.6 m around the spot. The wearer's feet stay inside it.
- **Chefs**: one per thrower on an arc 3.4 m from the spot, centred straight ahead, 16° apart and never more than 84° in all
  (eight chefs span ±42°). Left to right as the wearer sees them is roster order.
- **Aim window**: every thrower aims at a point on the upright plane through the spot that faces them: `u` sideways
  (−0.7…0.7 m) and `v` height (0.8…2.1 m). A pizza is never aimed lower than 12 cm under the wearer's standing eye height
  and a baguette never so high or low that its end misses a standing head (`clampAim`).
- **Standing height** is measured from the glasses as the turn starts and clamped to 1.15…1.9 m, so a child and a tall adult
  both get throws at their own head.
- **Head**: a 0.12 m sphere centred 0.07 m behind the eyes. **Hands**: a 0.10 m sphere at each palm (the index fingertip where
  a device reports no palm).

## Ammunition

A flight is a ballistic lob from the chef's hand to the aim point with a fixed flight time, so it is a pure function of its
launch record and the clock. Screens draw it from the record and the server clock; no positions travel (`src/flight.ts`).

| Kind | Flight | Shape | The move it asks for |
| --- | --- | --- | --- |
| Cream pie | 1.35 s | 0.14 m ball | Lean or duck. |
| Tomato | 0.8 s | 0.08 m ball | Be quick. |
| Spinning pizza | 1.5 s, almost flat | a disc 0.8 m across, 8 cm thick | Too wide to lean round: duck. |
| Baguette | 1.5 s | a stick 0.84 m tall, 10 cm across | Too tall to duck: lean. |
| Water balloon | 1.9 s, high | 0.13 m ball | Bursts on arrival and soaks a head within 0.45 m: swat it. |
| Cream cannon | 2.4 s, from the house | 0.1 m | Catch it with a hand or your head. |
| The Big One | 3.2 s | a ball of 0.43–0.70 m radius | Punch it away with both hands. |

Each thrower is dealt a tray and sees the item in hand and the next one. The warm-up tray is pies; the frenzy tray is a
shuffle of pie ×3, tomato ×2, pizza ×2, baguette ×2 and a balloon. Reloading takes 2.2 s in the warm-up and 1.4 s in the
frenzy, multiplied by `throwers / 3` once there are more than three, so the room throws about as much however big it is. At
most five thrown things are in the air.

**The wind-up.** A chef holds the loaded item at the chest, raises it beside the hat while their phone is aiming, and swings
for exactly 280 ms (`SWING_MS`) between the throw being asked for and the item leaving the hand. The server holds the throw
for that long, so the tell is real on every screen and in every replay. Computer chefs wind up for 450–1100 ms.

**Throwing together.** Three seconds before a volley every phone is told to hold an aim. Whoever is still holding when the
count ends throws a pie at the same instant (1.15 s flights). A volley hit is worth one more point.

## Fighting back

- **Swat.** A hand moving at 0.7 m/s or more that touches a flight sends it back at its thrower, flat, in half a second: the
  thrower cannot dodge. Their phone is covered in cream and cannot throw until they have rubbed most of it clean (55% of the
  screen, at least half a second; nobody is locked out for more than 9 s; a computer chef takes 2.4 s). A swatted balloon
  bursts on the hand. A hand that has just swatted has cream on it for 450 ms, so a windmill is not a shield, and a still
  hand is not one either.
- **The cream cannon.** Once a turn the house lobs it to a point 0.3–0.4 m beside the head, toward the middle of the ring.
  Caught (a hand within 0.28 m or the head within 0.3 m), it lasts 6.5 s: a pinch sprays along the pointing ray, and a chef
  held within 11° of it for 0.3 s is creamed. Each chef scores once per cannon. The cannon is drawn on the pointing ray; when
  that ray starts at the eyes (gaze pointing, or the stand-in) it is held low and to the right, out of the line of sight.
- **The Big One.** Every tap from every phone goes into one cake: `throwers × 28` taps fill it (fewer in a quick turn), and
  the charge sets its tiers. A punch is a hand thrown at the cake (0.5 m/s toward it or faster) that lands on it. Both tracked
  hands must land within 450 ms of each other. One tracked hand is enough while the other is out of the cameras' sight, and
  with no hand tracked at all a pinch as the cake arrives does it, so the finale never depends on perfect tracking. Wiping
  your face is a hand moving across the cake, not at it, and does not count. Punched, it tumbles back over the counter and
  creams every chef 0.65 s later, when it lands.

## Cream on the view

A hit leaves a blob on the wearer's visor where it struck (a pizza smears wide, a baguette tall, a balloon is three drops,
the cake is everything). At most six blobs; each drips away by itself in 16 s, so a wearer whose hands are not tracked is
never blind for long. A palm 10–50 cm in front of the eyes moving across the face at 0.25 m/s or more wipes what is under
it; 0.3 s of wiping clears a blob. The server owns the blobs. The glasses run the same wipe on their own copy so cream
leaves under the hand without waiting for a round trip (`src/visor.ts`). Blobs are opaque cut-outs: no blending that close
to the eyes.

## Deciding a hit fairly (the latency policy)

Head position is the mechanic and it arrives late, so the rule is explicit. It is unchanged from the first version.

- The headset stamps every pose with its estimate of the server clock. The server keeps a second of stamped poses in
  party-xr's `PoseHistory`.
- A flight is checked every 8 ms of its life against the head **where it was at that instant**, interpolated between
  stamped samples, not where the server last heard it was. The server therefore waits for a sample at or after each instant,
  for at most **150 ms**. After that the last known head stands.
- A stamp is trusted only between 250 ms before its arrival and its arrival, so a wrong clock or a hostile client cannot
  rewrite the past.
- If the head has been silent for more than 400 ms, whatever is in the air fizzles and new throws are refused: a frozen head
  is not fair game.
- Contact is 4 cm inside the drawn head, in the wearer's favour, and 4 cm outside the drawn hand, because a swat is the
  wearer's best moment.
- A flight whose centre is 10 cm past the middle of the head along its line of travel is over. What has gone by the face
  cannot clip the back of a head that ducked under it.

The cost: a verdict reaches the screens 30–150 ms after the instant it describes. The TV and the phones draw 100 ms in the
past, so they show the splat on time. In the glasses the pie has by then passed the eyes, so the cream arrives a few frames
late.

## The safety envelope

The wearer is moving for real with a display on their face. These hold by construction and are tested:

- **Feet on the spot.** Nothing is aimed further than 0.7 m from the spot's axis. The cannon is lobbed to within 0.5 m of it
  and toward the middle. The cake comes to the spot. No rule rewards a step, a jump or a lunge, and a bigger dodge scores
  nothing a smaller one does not.
- **No deep ducking.** Nothing is aimed below 0.8 m. A pizza, the one thing that must be ducked, is never lower than 12 cm
  under standing eye height, so clearing it is a bob of about 30 cm.
- **Nothing from behind.** Chefs stand within ±42° of straight ahead, the house is straight ahead, and a flight that has
  passed the head is over.
- **Nothing unannounced.** Glasses have a narrow field of view. Anything in the air outside it, and any chef winding up
  outside it, gets an arrow at the edge of the view pointing at it. Every flight carries an approach ring that closes as it
  arrives and a whistle that lasts its flight, panned to its side.
- **Never blind for long.** Cream covers part of the view, never all of it for more than the cake's moment, and drips away.
- **A lost hand is not a penalty.** Hands only exist in front of the glasses' cameras. Nothing but the cannon's spray and a
  swat needs one; the cake accepts one hand or a pinch.
- The wearer is told to clear a space before every turn, on the TV, on their phone and in the glasses.

## Scoring

| Event | Points |
| --- | --- |
| The wearer starts each turn spotless | wearer +12 (quick turn: +6) |
| Direct hit | thrower +2, wearer −1 spotless |
| Hit from a volley | thrower +3, wearer −1 spotless |
| Balloon soak (bursts within 0.45 m, no direct hit) | thrower +1, wearer −1 spotless |
| Swatted back, or a balloon popped | wearer +1 |
| A chef creamed with the cannon (once each per cannon) | wearer +1 |
| The Big One punched away | wearer +3 and one a tier |
| The Big One lands | every chef who tapped +1 and one a tier; wearer −1 and one a tier, spotless |

Spotless points never go below zero. A dodge and a close shave are counted for the tally and score nothing: the pot is the
reward for dodging, and it does not grow with a bigger room. A person's total is their turn in the glasses plus everything
they landed in the others' turns. Results list people. Computer chefs are never listed and never win.

**Balance.** `tests/players.ts` plays whole evenings with scripted wearers and scripted phones. With four people at full
length, per turn: a wearer who stands still scores 6 and the best thrower 30; a novice 8 against 20; a keen wearer 16
against 11 (and tops the turn about two times in three); an ace 28 against 8. So the wearer's turn is worth winning but is
not a gift. With eight people a good wearer tops single turns more often, because the room's throws are split eight ways, while
over the evening seven turns of throwing outweigh one of wearing. `tests/rules.test.ts` holds these bands.

## Seats

The glasses take a player seat (only seats send held input) but are a device, not a person: the seat says so with
party-xr's lobby choice. People are the phone seats, one to eight. Each turn everyone but the wearer throws. With fewer than
three throwers, computer chefs make up the number (setting: fill in / none). Alone with only the glasses, the headset seat
stands for the solo player and three computer chefs throw.

## Screens

Every screen builds the same world (`src/render/world.ts`) and differs only in camera and overlay.

- **Glasses**: the spot, the chefs with name tags, flights with approach rings, cream on the visor, edge arrows, a sign above
  the counter with the clock and the spotless pot, a one-line banner for each call, and an in-world panel for handoff, ready,
  recap and finale. In VR the midnight bakery surrounds the spot. In see-through AR the bakery is not drawn and the chefs
  stand on the wearer's own floor. Bright saturated colours and cut-outs only: dark fills and blending vanish on additive
  displays.
- **TV**: a broadcast camera beside the wearer that widens with the roster, moves in for the charge and the cake, and cuts
  for the replay. The wearer is an avatar driven by head and hands (feet planted, so a lean reads as a lean), and keeps every
  splat on face and shirt until the turn ends. An inset shows the wearer's own view, cream and all. Overlay: who is wearing,
  the clock and the part of the turn, the scores, a feed of who did what to whom. Nothing in this game is hidden from the
  wearer, so the TV may show everything, in AR too.
- **Phones**: a 3D view from behind your own chef's place, looking at the wearer's live avatar. Drag to aim: a ring the size
  of the item and a dotted arc show where it goes; let go to throw. Below: what is in hand, the move it asks for, the reload,
  what is next. Swatted back, the screen is a sheet of cream that a finger rubs holes in. In the charge the whole screen is a
  tap pad with the cake's tiers. The wearer's own phone says to put it down, and can start or skip the turn.

## Wire

- Headset held input: `{ k: 'h', t, p }`: a server-clock stamp and party-xr's packed pose, 40 Hz at most.
- Phone held input: `{ k: 'p', n, f, m, w, a? }`: counters, not actions, because an evening is one platform round and a keen
  thrower would run out of reliable actions. `n` counts throws and `f` is where throw `n` was aimed; `m` counts taps on the
  cake (the server accepts 16 a second); `w` counts wipes of a creamed screen; `a` is the aim while a finger is down, which
  is what raises the chef's arm on every other screen.
- Actions: `start` (the wearer's own phone, or the headset seat), `skip` (the named wearer, or anyone after 12 s) and `again`
  (anyone, in the finale). Each carries the game's turn id.
- Public view at 30 Hz: the latest pose and its stamp, one row of ten numbers per chef (`TH`), flights as launch records, the
  last ten verdicts, the visor's blobs, the marks on the avatar, the cannon, the cake, scores, the tally and the replay. A
  full room of eight is under 4 kB between events. No private views.

## Modules

| File | Runs on | What |
| --- | --- | --- |
| `src/manifest.ts` | both | Platform manifest. |
| `src/model.ts` | both | The arena, the ammunition table, the shape of a turn, points, the latency numbers, wire types. |
| `src/flight.ts` | both | Trajectories, shapes and contact. Pure. |
| `src/visor.ts` | both | Cream blobs, wiping, dripping, and where an edge arrow goes. Pure. |
| `src/sim.server.ts` | server | State, verdicts against the pose history, swats and returns, the cannon, the cake, scoring, turns. |
| `src/bot.ts` | server | Computer chefs: three temperaments, with a wind-up. |
| `src/server.ts` | server | `GameRules`: validation and the adapter. |
| `src/client.tsx` | browser | `GameClientModule`: lobby, settings, instructions. |
| `src/scene.tsx` | browser | The scene for all three roles: the headset, the TV's director and replay, and the mount. Lazy. |
| `src/phone.tsx` | browser | The phone's camera, aiming, the cream sheet, and its overlay. |
| `src/hud.tsx` | browser | The TV's overlay, standings, the turn tally, results. |
| `src/render/world.ts` | browser | What every screen draws, from the public view and a clock. |
| `src/render/chefs.ts`, `avatar.ts`, `eyes.ts`, `kit.ts` | browser | The chefs and their wind-up; the wearer's avatar and its mess; the visor layer; geometry and textures. |
| `src/audio.ts` | browser | Synthesized sound: whistles, splats, swats, the pump. No audio files, no music. |
| `art/build-models.py` | Blender | Builds `public/games/duck-duck-splat/models/kit.glb` (the bakery, the chef, the wearer's head). |
| `tests/` | node | Rules with a fake clock, scripted evenings, and a room over real sockets. |
| `dev/` | dev only | Sandbox: the real rules and every screen in one page, no room server. |
| `tools/` | dev only | The scripted wearer and thumbs, the demo scenario, the QA scenarios and the video composer. |

## What comes from party-xr

Seats and the lobby (`parseXrSeat`, `validateXrStart`, `splitXrSeats`, `XrLobbyView`), the turn director (`stepXrTurns`,
`startXrTurn`, `skipXrTurn`, `finishXrTurn`, `restartXrTurns`), the pose codec and `PoseHistory`, computer-player records,
`mountXrHeadset` with the stand-in headset and the in-world UI kit, `XrStage`, `mountXrMirror` with `PoseTrack`, the
audience layers, `XrMirrorFrame`, `XrHeadsetPanel`, `XrBanner`, `XrSfx` and the demo recorder. Nothing in party-xr was
changed for this game. The game adds one layer of its own (7, "visor") for what only a first-person camera draws: cream,
edge arrows and approach rings.
