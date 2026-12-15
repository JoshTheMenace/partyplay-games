# Duck Duck Splat: design

One person wears XR glasses and stands on a spot in a kitchen. Everyone else is a chef throwing food at them from a phone.
The wearer dodges with their real body, swats food back at whoever threw it, wipes cream off their own view with a real hand,
catches what the house lobs them to fight back with, and ends the turn by punching away one big cake the whole room has
charged. Whoever joins as the glasses wears them every turn; the TV shows the wearer getting messier.

2026-12-14: one wearer. The glasses used to go round the room, with a rota, a limit on wearers and a house credit for those
who never wore them. All of that is gone. Measured figures and test records in this file and the README predate the change.

How to try it, what was tested and the first-run checklist for real glasses are in [README.md](README.md). This file is the
rules, the numbers and the module map. The numbers live in `src/model.ts`; if this file and the code disagree, the code wins.

## The loop

1. **Handoff.** The wearer is whoever joined as the glasses, every turn (1, 3 or 5 turns, the host's setting; default 3).
   The game names them and the turn ("Turn 2 of 3") on the TV (with that kitchen's menu and what to do about each food), on
   every phone and in the glasses. The turn waits until the glasses are on a head. If they stay off for a minute, any phone
   may **Skip this turn**: the room moves on to the wearer's next turn, or to the scores. Nobody can skip a wearer who has them on.
2. **Ready.** "Pinch to start." Until the pinch the wearer has a row of big buttons in the glasses (23 cm by 17 cm at 1.5 m):
   **Measure my swat**, **Gentle turn** (theirs until they turn it off), **I know how** (no lesson; offered before the first
   turn) and **Tune**. The wearer pinches, or with anybody on a phone in the room the turn starts by itself after 30 s.
   A wearer with a panel open or measuring is not ready: a pinch then is not "go", the turn does not start itself and nobody
   is asked to skip them. The spot follows the wearer until this moment and never moves afterwards.
3. **The lesson**, before the wearer's first turn only, off the clock, 30 s at most (measured with scripted wearers: 10 to 14 s).
   Four moves, each learnt by doing it: a slow one to lean away from, cream to wipe off, one to swat back, a small big one to
   punch. A move that is not managed in three tries (two for the punch; one for the swat when no hand has been seen) is
   passed over, and glasses that drop out mid-try do not use a try up. Chefs' phones say "Hold fire".
4. **Live**, 64 s (quick: 32 s; Rush hour trims eight seconds from Full and opens straight into a frenzy), in parts. The turn ends itself.

   | Part | Full | Quick | What happens |
   | --- | --- | --- | --- |
   | Warm-up | 0–12 s | 0–5 s | The kitchen's plain food only, slow reloads. |
   | Frenzy | 12–50 s | 5–21 s | The whole menu. A volley at 22 s and 42 s (quick: 17 s). The house lobs the kitchen's gadget at 30 s (quick: 7 s). In the last 8 s the music doubles down. |
   | Charge | 8 s | 5 s | Nobody throws. Every phone taps to charge the big one, one to four tiers. |
   | The big one | 3.2 s of flight, 2.8 s of aftermath | same | It flies at the wearer. Punch it away with the tracked hands. If neither hand is tracked, pinch as it arrives. |

5. **Recap**, 12 s. The TV replays the turn's best moment in slow motion, then shows the tally. Then the wearer's next turn.
6. **The show**, after the last turn: a title, the night's three best moments again (two splats or swats, then the best big
   one, 7.8 s each), up to nine awards (3.6 s each; the winner takes the spot in their own colour, arms up, and the camera
   moves in), then the final scores with **Same again**, which restarts the evening inside the same platform round so nobody
   re-enters XR. Otherwise the round completes and the platform shows the results.

If the glasses come off or go silent for 1.5 s mid-turn the clock stops, everything in the air fizzles and the turn resumes
0.8 s after they are back; a turn left paused for 90 s is forfeited. Turn direction, seats and the wearer's pose come from
`packages/party-xr`.

## The roster: the glasses and up to 32 people

The manifest advertises 1 to 33 seats: the glasses, and up to thirty-two people on phones. Why 32 and not the platform's 64:

- **Six chefs stand at the counter at once** (16° apart, ±40°). More than that and the outer chefs leave the wearer's
  forward view, which the safety envelope forbids, and throws from a dozen hands at once are more than a wearer can read.
- **Everyone else runs the kitchen**: three food cards on their phone, tap one to put it on the pass; the next chef to reload
  throws it, and when it lands the cook scores a point too. **Shifts** change the counter on a three-second call (never
  shorter than seven seconds each), walking round the room and carrying on from turn to turn, so everybody gets the same
  share of the counter. **Everybody** charges the big one, and everybody is in the final scores.
- A full turn gives 31 chefs six shifts, so **each chef gets the counter in every full turn** (6 × 6 ≥ 31). Quick gives
  three shifts. A continuing group gets a counter slot or wears the glasses within two played Quick turns, even in Rush hour. At 64 most of the room would spend whole turns in the kitchen; that is where "nobody is idle"
  would stop being honest, so the roster stops at 32.
- The room throws about as much however big it is: reloads stretch with the counter, at most five thrown things are in the
  air (a volley is the six at the counter instead), and specials wait for room.
  If six phones release together, the last phone keeps its food and sees why. The throw sound follows
  the server response. Once the air clears the bar turns green again. Measured: 26.0 throws in a quick turn with
  eight people, 26.9 with thirty-two, and the same share of them land (27% and 26%).
- **The wearer's turns do not grow with the room** (host setting: 1, 3 or 5 turns; default 3, about 5 minutes). Their score
  is those turns added up and chefs score in every one, so there is nothing for the house to even up. **Same again** and the
  host's Play again are another game with the same wearer.

With fewer than three throwers, computer chefs fill the counter to three (setting: fill in / people only). With nobody on a
phone, the wearer plays against three of them. Computer chefs are never ranked and never win.

## Space and units

WebXR axes: metres, +Y up, −Z forward, right-handed. The **spot** is the origin on the floor; the wearer faces −Z.

- **Ring**: radius 0.6 m around the spot. A head outside it has taken a step; eyes more than 0.45 m under standing height are
  a crouch, more than 0.2 m over it a jump. A dodge made any of those ways counts as a hit for the chef, without the cream.
- **Chefs**: on an arc 3.4 m from the spot, centred straight ahead, 16° apart.
- **Aim window**: every thrower aims at a point on the upright plane through the spot that faces them: `u` sideways
  (±0.7 m at most) and `v` height (0.8…2.1 m). `clampAim` holds each shape inside what its dodge can do: what must be ducked
  is never lower than a bob clears, what must be leaned round is never so high or low that its end misses a standing head, a
  ring is centred where a head can stand in its hole.
- **Standing height** is measured from the glasses as the turn starts and held to 1.15…1.9 m (a gentle turn: from 0.95 m, so
  it can be played seated).
- **Head**: a 0.12 m sphere centred 0.07 m behind the eyes. **Hands**: a 0.10 m sphere at each palm.

## Three kitchens

A turn is played in one kitchen; the tour (default) moves on a kitchen every turn. Each has five foods, a gadget the house
lobs the wearer once a turn, its own music and its own big one.

| Kitchen | Plain food | Also on the menu | Gadget | The big one |
| --- | --- | --- | --- | --- |
| The Midnight Bakery | cream pie | tomato, spinning pizza, baguette, water balloon | cream cannon | The Big One |
| Neon Noodle Bar | steamed bun | hot chili, noodle plate, giant leek, boomerang prawn | wok lid | The Big Steamer |
| Sundae Service | ice-cream scoop | cherry, flying waffle, sprinkle ring, wobbly jelly | service bell | The Big Sundae |

A flight is a ballistic lob from the chef's hand to the aim point with a fixed flight time, so it is a pure function of its
launch record and the clock. Screens draw it from the record and the server clock; no positions travel (`src/flight.ts`).
How high it arcs belongs to the food. Anything slowed down (a gentle turn, Flight time turned up) flies the same curve more
slowly: its gravity falls with the square of the extra time, because at the food's own gravity a slower lob would climb to the
ceiling and drop on the head from above, out of a narrow display and out of reach of a hand the cameras can see. A practice
pie from the house (the lesson's, Measure my swat's) floats in almost flat, launched over the hearth and no more than 0.95 m
above the eyes it is for (`lobFrom`): at most 28° above the eye line and 23 cm above the eyes at arm's length for any wearer
from a seated 0.95 m to 1.9 m, where a chef's own pie comes in at 34° and 28 cm for eyes at 1.6 m.
The shape of a food is what the wearer has to do about it, and every screen draws food as that shape:

| Shape | Foods | Flight | The move |
| --- | --- | --- | --- |
| Ball | pie, bun, scoop | 1.3 s | Lean or duck. |
| Small fast ball | tomato, cherry, chili | 0.8 s | Be quick. A harder shot: it pays its chef 3. A chili also burns for 4 s: fan it out with a hand or it costs another point. |
| Disc, 0.8 m across | pizza, plate, waffle | 1.5 s, almost flat | Too wide to lean round: duck under it (a bob, never deep). |
| Stick, 0.84 m tall | baguette, leek | 1.5 s | Too tall to duck: lean round it. |
| Balloon | water balloon | 1.9 s | Bursts on arrival and soaks a head within 0.45 m: swat it. |
| Hook | boomerang prawn | 1.55 s | Curves in 0.55 m from the side: watch the ring, not the prawn. |
| Ring, 0.7 m across | sprinkle ring | 1.6 s | Get your head in the hole. |
| Sticky | wobbly jelly | 2.1 s | Do not swat it: it gums up the hand for 2.6 s. Lean. |

**The wind-up.** A chef holds the loaded item at the chest, raises it while their phone is aiming, and swings for exactly
280 ms (`SWING_MS`) between the throw being asked for and the item leaving the hand. The server holds the throw for that
long, so the tell is real on every screen and in every replay.

**Throwing together.** Three seconds before a volley every phone is told to hold an aim. Whoever at the counter is still
holding when the count ends throws the plain food at the same instant. A volley hit is worth one more.

**What a thrower earns and chooses**, so the twentieth throw is not the first:

- **The tray** shows what is in hand and what is next; **Swap** throws the other one first.
- **Stars**: three splats landed and the next throw is a **chef's special**, three at once, spread so that it asks for more of
  the same dodge and never a bigger one (round things as a column, sticks side by side, discs and rings one after another).
- **Golden hour** (house rule): one item in five is golden in the frenzy, worth two more to whoever comes out of it better.
- **Orders from the kitchen** (big rooms): see the roster.
- **Rank**: splats landed this evening show on every chef.

## Fighting back

- **Swat.** A hand moving at the swat speed (0.7 m/s by default; set from the wearer's own swing by Measure my swat) that
  touches a flight sends it back at its thrower, flat, in half a second. Their phone is covered in cream and cannot throw
  until they have rubbed it clean (nobody is locked out for more than 9 s; a computer chef takes 2.4 s). A swatted balloon
  pops clear. A hand that has just swatted has cream on it for 450 ms, so a windmill is not a shield, and a still hand is not
  one either. A hand that drops out of the cameras' view mid-swing carries on where it was going for 180 ms.
- **The gadget.** Once a turn the house lobs the kitchen's gadget to a point 0.3–0.4 m beside the head, toward the middle of
  the ring. Caught (a hand within 0.28 m or the head within 0.3 m), it lasts 6.5 s:
  - **Cream cannon**: a pinch sprays along the pointing ray; a chef held within 11° of it for 0.3 s is creamed (once each).
  - **Wok lid**: held up, it bounces back anything that comes within 0.34 m of the hand that holds it.
  - **Service bell**: one pinch rings it and creams the whole counter; worth 2.
- **The big one.** Every tap from every phone goes into it: 28 taps a chef fill it, and the charge sets its tiers. A punch is
  a hand thrown at it (0.5 m/s toward it or faster) that lands on it. Both tracked hands must land within 450 ms of each
  other. One tracked hand is enough while the other is out of the cameras' sight, and with no hand tracked at all a pinch as
  it arrives does it, so the finale never depends on perfect tracking. Punched, it tumbles back over the counter and creams
  every chef 0.65 s later.

## Cream on the view

A hit leaves a blob on the wearer's visor where it struck (a disc smears wide, a stick tall, a balloon is three drops, the
big one is everything). At most six blobs; each slides off by itself in 16 s, and faster the more of the view is covered, so
a wearer whose hands are not tracked is never blind for long. A palm 10–50 cm in front of the eyes moving across the face
at 0.25 m/s or more wipes what is under it; 0.3 s of wiping clears a blob. The server owns the blobs; the glasses run the
same wipe on their own copy so cream leaves under the hand without waiting for a round trip (`src/visor.ts`). Blobs are
bright opaque cut-outs, shaded toward their lower edge with a second bright tone and never with a dark fill: an additive
display cannot show dark, and blending that close to the eyes is costly.

## A gentle turn

Any wearer may ask for one (in the glasses or on their phone), and the host can make every turn gentle. Nothing that must be
ducked is thrown, everything flies a quarter slower, reloads are 30% longer, there are no specials, and the turn can be
played seated (eye height from 0.95 m). The TV and every phone say the turn is gentle.

## Deciding a hit fairly (the latency policy)

Head position is the mechanic and it arrives late, so the rule is explicit.

- The headset stamps every pose with its estimate of the server clock. The server keeps a second of stamped poses in
  party-xr's `PoseHistory`.
- A flight is checked every 8 ms of its life against the head **where it was at that instant**, interpolated between stamped
  samples, not where the server last heard it was. The server therefore waits for a sample at or after each instant, for at
  most **250 ms**. After that the last known head stands.
- A stamp is trusted only between 250 ms before its arrival and its arrival, so a wrong clock or a hostile client cannot
  rewrite the past.
- If the head has been silent for more than 400 ms, whatever is in the air fizzles and new throws are refused: a frozen head
  is not fair game.
- Contact is 4 cm inside the drawn head, in the wearer's favour, and the swat grace (4 cm by default) outside the drawn hand.
- A flight whose centre is 10 cm past the middle of the head along its line of travel is over. What has gone by the face
  cannot clip the back of a head that ducked under it.

The cost: a verdict reaches the screens up to 250 ms after the instant it describes. The TV and the phones draw 100 ms in
the past, so on a good network they show the splat on time. Measured with scripted players (`tools/balance.ts`): 26% of
throws land with no delay, and 30%, 22% and 31% with the pose 60, 120 and 250 ms late; the wearer's turn is worth 10.5,
12.7, 12.6 and 11.0. Delay moves the result inside the noise between evenings, not in one direction.

## The safety envelope

The wearer is moving for real with a display on their face. Each line holds by construction and has a test in
`tests/safety.test.ts`, run over every food of every kitchen, single and as a special, every house rule, a gentle turn, tall
and short wearers, and every limit of the tuning table.

- **Feet on the spot.** Nothing is aimed further than 0.7 m from the spot's axis, and every legal aim is escaped by a lean or
  a shallow bob from the spot. Gadgets are lobbed within arm's length and toward the middle. The big one comes to the spot.
  A dodge made by stepping out, crouching or jumping scores as landed: no rule rewards a step, a jump or a lunge.
- **No deep ducking.** Nothing is aimed below 0.8 m. What must be ducked is never lower than the duck depth (10 cm by
  default, never more than 14) under standing eye height, so clearing it is a bob of about 25 cm. A gentle turn has nothing
  to duck at all.
- **Nothing from behind.** Chefs stand within ±40° of straight ahead, the house is straight ahead, and a flight that has
  passed the head is over.
- **Nothing unannounced.** Every throw has a wind-up of at least 280 ms that every screen draws. Anything in the air outside
  the display, and any chef winding up outside it, gets an arrow at the edge of the view. Every flight has an approach ring
  that closes as it arrives and a whistle that lasts its flight, in the ear of the side it comes from. Volleys and shift
  changes are called three seconds ahead and the big one counts down.
- **Never blind for long.** Cream is capped at six blobs, slides off by itself, faster the more it covers, and is gone in
  20 s at the very most whatever the tuning. Measured: a middling wearer has most of the view clear for 93% of a turn.
- **The air is never fuller than a wearer can read**, and a big room throws no more than a small one.
- **A lost hand is not a penalty.** Hands only exist in front of the glasses' cameras. Dodging needs none; the wipe has the
  drip; the big one accepts one hand or a pinch; a hand lost mid-swing carries on for 180 ms.
- **Hands stay in front of the cameras.** What the wearer is taught to swat comes in under 30° above the eye line, never from
  overhead, and nothing slowed down climbs higher or arrives steeper than it does at full speed.
- **The tuning table cannot leave the envelope**: the limits of every number are part of it.
- The wearer is told to clear a space before every turn: on the TV, on their phone and in the glasses.

## Scoring

| Event | Points |
| --- | --- |
| The wearer starts each turn spotless | wearer +12 (quick turn: +6) |
| Direct hit | thrower +2 (a small fast one +3), wearer −1 spotless |
| …from a volley, as the first of a special, with a golden item | +1, +1, +2 more |
| Balloon soak (bursts within 0.45 m, no direct hit) | thrower +1, wearer −1 spotless |
| A jelly stuck to a swatting hand; a chili left to burn | thrower +1 |
| An order from the kitchen that lands | the cook +1 |
| Swatted or blocked back, or a balloon popped | wearer +1 (golden: +2 more) |
| A chef creamed with the cannon (once each); the bell rung | wearer +1; +2 |
| The big one punched away | wearer +3 and one a tier |
| The big one lands | every chef who tapped +1 and one a tier; wearer −1 and one a tier, spotless |

Spotless points stay between zero and the starting pot. Every third close shave restores one point if the wearer has lost any. Only the leading flight of a chef’s special can count as a close shave. The tally and cream marks still show every hit. The wearer’s total is their turns in the glasses; a chef’s is what they landed in every turn.

Phones use the same recorded poses as the TV. Splat Cam plays them locally at 55% speed and lets a player seek within the clip. Each view belongs to the current recap or final show and expires when the room moves on. Impact stops 50 ms before contact. The photo button renders that view again at a minimum of 1440 pixels on the long edge (960 in low graphics) without the controls.

**Awards** (each needs something to show for it, and one person takes at most one): Head Chef, Sharpshooter, Spotless, Cream
Magnet, Slugger, Own Medicine, Cake Boss, Sous of the Night, Butterfingers.

**Balance.** `tools/balance.ts` plays whole evenings with a scripted wearer and scripted and computer chefs and prints the
numbers the README quotes; `tests/balance.test.ts` holds bands round them. In short, with five people and quick turns: a
wearer who stands still is hit by 63% of throws and scores 4 against the best chef's 16; a middling one 26%, 10.5 against 8;
a sharp one 15%, 19 against 3. Wearing the glasses is worth winning but is not a gift.

## The tuning table

Thirteen numbers depend on real hands, heads and optics and have never met either: swat speed and grace, wipe distance and
speed, punch speed, the aim window, duck depth, flight time, cream drip time, and in the glasses' own drawing cream size,
arrow placement, sign height and banner height (`TUNE_SPEC` in `src/model.ts`, each with its limits and a line saying what to
watch for and which way to turn it). The host sets the game's starting values in the rules dialog; the wearer can change
any of them on the spot, in the glasses (**Tune**, before a turn), and it applies at once to every screen. Numbers turned in the glasses are also kept on the glasses and applied again at the next game.
**Measure my swat** sets the swat speed in under a minute: the house lobs up to nine slow pies beside the head, the wearer
swats five, and the speed becomes 40% of the middle swat's peak.

## Screens

Every screen builds the same world (`src/render/world.ts`) and differs only in camera and overlay.

- **Glasses**: the spot, the six chefs at the counter with name tags, flights with approach rings, cream on the visor, edge
  arrows, a sign over the chefs with the clock and the spotless pot, a one-line banner for each call, and a card with one row
  of buttons before the turn. What must be read is near the middle of the view: the card is straight ahead (so a pinch at it
  is "go": it is a button that does nothing, and wins the pinch from the row's four degrees of slack) and its buttons end 11°
  below; the banner rides 12° under the eye line and keeps to the wearer's heading with four degrees of slack, where the
  shared HUD waits for a thirty-degree turn. Only the sign is a glance up (about 18°), and nothing depends on reading it. In
  VR the kitchen surrounds the spot. In see-through AR the kitchen is not drawn and the chefs stand on the wearer's own
  floor.
- **TV**: a broadcast camera beside the wearer that widens with the roster, moves in for the charge and the big one, and
  cuts for the replay: side-on across the room while the food is thrown and flies, so the wind-up is in the picture, and in
  close on the wearer 450 ms before it lands on them (what ends at the counter stays side-on). The wearer is an avatar driven by head and hands (feet planted, so a lean reads as a lean) that keeps
  every splat of the turn on face, hair, glasses and shirt. An inset shows the wearer's own view, cream and all. Kitchen
  staff stand behind the counter as a crowd. Overlay: who is wearing, the clock, the scores, a feed of who did what to whom,
  and one call at a time. Nothing in this game is hidden from the wearer, so the TV may show everything, in AR too. The TV is
  the room's speaker: it plays every sound and the music.
- **Phones**: a third-person view over your own chef's shoulder, looking at the wearer's live avatar: not a top-down map.
  Drag to aim (a ring the size and shape of the item and a dotted arc show where it goes); let go to throw. Kitchen staff
  look from three metres up behind their own place, over the hats at the counter. Below: what is in hand, the move it asks
  for, the reload, what is next, stars. Swatted back, the screen is a sheet of cream a finger rubs holes in. In the kitchen:
  the three order cards. In the charge the whole screen is a tap pad. No phone is the wearer's: starting, measuring, a
  gentle turn and tuning are in the glasses.

## Sound

Everything is synthesised at run time (`src/audio.ts`): a whistle for each way of dodging that lasts the flight, a cue for
every event, a sting for each kitchen, and a music bed per kitchen that goes from warm-up to frenzy to a rush in the last
eight seconds, a drum for the charge and a tune for the show. The glasses play only what is coming at the wearer and what
their own body did, panned to the side it comes from with the angle stretched three times (the chefs stand close together);
the phones play their own thumb; the TV plays everything. `tools/sound-check.mjs` renders all of it offline and measures
level, clipping, how alike any two cues are and left from right.

## Wire

- Headset held input: `{ k: 'h', t, p, b? }`: a server-clock stamp, party-xr's packed pose, and whether a panel is open.
- Phone held input: `{ k: 'p', n, f, m, w, s, o, c, a? }`: counters, not actions, because an evening is one platform round and
  a keen thrower would run out of reliable actions. Throws and where the last was aimed, taps on the big one (the server
  accepts 16 a second), wipes, swaps, orders and the card ordered, and the aim while a finger is down. A count that does
  anything but go up by one is the room catching up with a phone, never a throw, so nothing is thrown by joining. A phone
  that reloads counts from nothing again and says so as it comes up, so its first throw afterwards is not lost.
- Actions: `start`, `skip`, `again`, `gentle`, `taught`, `calibrate` and `tune`, each with the game's turn id.
- Public view at 30 Hz. The slow part (`base`: roster, counter, kitchen, tuning, the recap's clip, the show) is sent only when
  it changes (`snapshotCache`); the fast part is the pose, ten numbers a chef, six a person, flights as launch records, the
  last verdicts, the visor, the marks on the avatar, scores and the tally. No private views.

## Modules

| File | Runs on | What |
| --- | --- | --- |
| `src/manifest.ts` | both | Platform manifest. |
| `src/model.ts` | both | The arena, the kitchens and their food, the shape of a turn, points, the tuning table, the latency numbers, wire types. |
| `src/flight.ts` | both | Trajectories, shapes and contact. Pure. |
| `src/visor.ts` | both | Cream blobs, wiping, dripping, and where an edge arrow goes. Pure. |
| `src/sim.server.ts` | server | State, verdicts against the pose history, swats, gadgets, the big one, shifts and the pass, the lesson, calibration, scoring, turns. |
| `src/show.server.ts` | server | The tape a clip is cut from, the evening's best clips, awards and the house's credit. |
| `src/bot.ts` | server | Computer chefs: three temperaments, with a wind-up. |
| `src/server.ts` | server | `GameRules`: validation and the adapter. |
| `src/client.tsx`, `src/art.tsx`, `src/tune.tsx` | browser | `GameClientModule`: lobby, rules dialog, instructions; the game's picture; the tuning panel. |
| `src/scene.tsx` | browser | The scene for all three roles: the headset, the TV's director, replay and show, and the mount. Lazy. |
| `src/phone.tsx` | browser | The phone's camera, aiming, the cream sheet, order cards, and its overlay. |
| `src/replay.ts`, `src/photo.ts`, `src/splat-cam.tsx` | browser | Reconstructs clips on the TV and phone. Frames three angles, seeks and saves clean pictures on the phone. |
| `src/punch.ts` | browser | Sampled hand motion for the stand-in's punch control. |
| `src/hud.tsx` | browser | The TV's overlay, standings, the turn tally, the awards, results. |
| `src/render/world.ts` | browser | What every screen draws, from the public view and a clock. |
| `src/render/chefs.ts`, `avatar.ts`, `eyes.ts`, `kit.ts` | browser | The chefs, the crowd and the wind-up; the wearer's avatar and its mess; the visor layer; models, geometry and textures. |
| `src/audio.ts` | browser | Synthesised sound and music. No audio files. |
| `art/build-models.py` | Blender | Builds the models under `public/games/duck-duck-splat/models/`. |
| `tests/` | node | Rules, the safety envelope, the party cases and the balance with a fake clock, and a room over real sockets. |
| `dev/` | dev only | Sandbox: the real rules and every screen in one page, no room server. |
| `tools/` | dev only | Balance numbers, the sound check, the draw-cost count, the scripted wearer and thumbs, the QA scenarios and the demo. |

## What comes from party-xr

Seats and the lobby, the turn director, the pose codec and `PoseHistory`, `mountXrHeadset` with the stand-in headset and
the in-world UI kit, `XrStage`, `mountXrMirror` with `PoseTrack`, the audience layers, `XrMirrorFrame`, `XrHeadsetPanel`,
`XrBanner`, `XrSfx`, the demo recorder and the emulated-WebXR check. Nothing in party-xr was changed for this game. The game
adds one layer of its own (7, "visor") for what only a first-person camera draws: cream, edge arrows and approach rings.
