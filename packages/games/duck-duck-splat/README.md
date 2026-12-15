# Duck Duck Splat

A food fight you dodge for real, for XR glasses and phones. One person wears the glasses and stands on a spot in a kitchen.
Everyone else, up to 32 people, is a chef throwing dinner at them from a phone. The wearer leans and ducks with their real
body, swats food back at whoever threw it, wipes cream off their own view with a real hand, and ends the turn by punching
away one big cake the whole room has charged. The TV shows the wearer as an avatar getting messier. Whoever joins as the
glasses wears them every turn, and the game ends with a show of its best splats.

**Hardware testing is still needed.** The current evidence comes from a stand-in headset, phone-sized browser pages,
simulated WebXR and socket players. See [the design](DESIGN.md) and [the shared XR layer](../../party-xr/README.md).
The recording and the test report for this revision live in `output/astra-xr/duck-duck-splat/demo.mp4` and `output/astra-xr/QA.md` in the platform checkout.

2026-12-14: one wearer. The glasses used to go round the room. The recording, the test reports and the measured figures below predate that change.

## A turn

Each turn is about a minute in the glasses (a quick turn is half that), in one of three kitchens.

1. **Ready.** The game names the wearer on the TV, on every phone and in the glasses, and tells them to stand where they can
   swing both arms. They pinch to start. Before their first turn they get a ten-second **lesson**, off the clock: lean away from
   a slow one, wipe the cream off, swat one back, punch a small big one.
2. **Warm-up.** The kitchen's plain food only. On a phone you look over your own chef's shoulder at the wearer: drag to aim (a
   ring the shape of the food and a dotted arc show where it goes), let go to throw. Your chef winds up before anything leaves
   the hand, and the wearer can see it.
3. **Frenzy.** The whole menu, and each food asks a different move: duck under a pizza, lean round a baguette, swat a water
   balloon, get your head through a sprinkle ring, never swat a jelly. A **volley** is called three seconds ahead and the whole
   counter throws together. Once a turn the house lobs the wearer the kitchen's **gadget** (a cream cannon, a wok lid or a
   service bell) to fight back with. Land three and your next throw is a **chef's special**, three at once.
4. **The big one.** Nobody throws. Every phone taps to charge one cake, up to four tiers, and then it flies. Both hands punch
   it away and every chef wears it, or it buries the wearer.
5. **Replay.** The TV replays the turn's best moment in slow motion and shows the tally. The wearer keeps the glasses on for their next turn.

A hit covers part of the wearer's view in cream until they pass a hand in front of their face (it also slides off by itself).
A swat sends food back to the chef. Swipe the cream off your phone until the meter fills. Two broad swipes through fresh
cream work better than rubbing one patch. If the cake comes back, every chef gets a turn to wipe.

After the last turn, the TV and phones replay up to three highlights. In the glasses, a miniature kitchen on a dessert stand
shows the same plays without moving your view. Watch the winners collect their awards, then check the final scores and
choose **Same again** for another game.

**Splat Cam** opens from a phone between turns or during the final show. Switch between Face, Side and Counter, drag the timeline to freeze a moment or tap **Impact** to jump to the instant before contact. **Save photo** downloads a JPEG of the chosen angle without the controls. The long edge is about 1440 pixels, or 960 with lighter graphics. All the movement comes from recorded poses. No camera footage is needed. The room keeps playing. Opening Splat Cam during a highlight freezes the moment you picked. You can finish a photo from the last turn after the show starts. **Back to show** catches up to the TV.

The wearer starts each normal turn with 12 spotless points and loses one per splat. Every three close shaves restore a lost point. Swats earn extra points. Chefs score two for a basic hit. Your total combines both roles.

Safety: feet stay on the spot. Nothing is aimed further than 0.7 m from it or lower than 0.8 m, what must be ducked needs a
bob of about 25 cm and never a crouch, nothing comes from behind, every throw has a visible wind-up, anything outside the
glasses' view gets an arrow at the edge of it, and cream never covers the view for long. Stepping, crouching or jumping out of
the way scores as a hit, so no rule rewards it. Nothing has to be met with a hand overhead or out to the side: what is
swatted arrives in front of the face. The wearer can make any turn a **gentle turn** (nothing to duck, slower food, sitting
is fine).

## Try it

From the platform root. The game is in the catalogue as **Duck Duck Splat**.

**With no glasses, on one computer:**

1. `npm start` (or `npm run build:isolated -- my-run`, then `HOST=127.0.0.1 npm run serve:isolated -- my-run 4431`). Open the
   printed address, choose **Duck Duck Splat**, **Play on this screen**. This window is the TV.
2. Open the same address in a second window, **Join with a code**, type a name, open **This device is the glasses** and
   choose **Stand-in headset (no XR)**. Press **Start game** on the TV.
3. In the stand-in window: click to start your turn. Hold **A** / **D** to lean and **F** to duck (let go and you spring
   back). Sweep the mouse across food to swat it and across cream to wipe it. **E** punches with both hands. Click to use
   what you catch (hold it for the cream cannon).

On a touch screen, hold **Left**, **Right** or **Duck**, swipe through the food to swat, and tap **Punch** for the big one.
Let go to spring back to centre. Turn the screen sideways for a wider view.

Three computer chefs throw at a solo player. For two people, each joins as a phone in addition to the headset device.
One wears the glasses and sets their phone down. The other aims on the picture and lets go to throw.

**With the glasses:** see the first-run checklist below.

**Settings** (TV, Settings, Game rules; the host can change them between rounds):

| Setting | Choices | Default |
| --- | --- | --- |
| Kitchen | Kitchen tour (a different kitchen each turn), The Midnight Bakery, Neon Noodle Bar, Sundae Service | Kitchen tour |
| House rules | Classic; Rush hour (no warm-up, faster hands, one more volley); Golden hour (golden food is worth two more) | Classic |
| Each turn | Full (about a minute), Quick (half a minute) | Full |
| Turns for the wearer | 1, 3, 5 | 3 (about 5 minutes) |
| Computer chefs | Fill the counter to three, People only | Fill |
| In the glasses | See-through (the chefs in your room), Virtual (inside the kitchen) | See-through |
| Gentle turns for everyone | on, off (the wearer can ask for their own) | off |
| Teach the wearer before their first turn | on, off | on |
| Music on the TV | on, off | on |
| First-run tuning for real glasses | thirteen numbers, each with the symptom that says which way to turn it | see below |

## Who plays

The glasses are one seat, and whoever joins as them is a player: they wear the glasses every turn and have a row in the
scores. **Up to 32 more people** join on phones (the manifest says 1 to 33 players). Alone, the wearer plays against three
computer chefs.

Why 32 and not the platform's 64. Six chefs stand at the counter at a time: more would leave the wearer's forward view, which
the safety envelope forbids, and would be more than a wearer can read. Everybody else runs the kitchen: they order food onto
a chef's tray from three cards and score when it lands, and everybody taps to charge the big one. **Shifts** change the
counter every few seconds on a three-second call, so with 32 chefs a full turn's six shifts put every one of them at the
counter (6 × 6 ≥ 32). A Quick turn has time for three shifts. With the same people present, everyone gets a place at the
counter within two played Quick turns: the rota carries on from one turn to the next. At 64 most people would spend entire
turns waiting for a place at the counter.
The room throws about as much however big it is (at most five things in the air; measured 26.0 throws a quick turn
with eight people and 26.9 with thirty-two), so the wearer is not buried. The wearer plays a set number of turns (the
host's setting), however many people are on phones.

**People coming and going.** A phone that locks, sleeps or reloads comes back to its own seat and carries on. Somebody who
joins mid-round watches it and plays the next. In a big room a gone phone is not given a place at the counter. If the glasses
stay off the wearer's head for a minute before a turn, any phone can **Skip this turn**: the room moves on to the wearer's next
turn, or to the scores. Nobody can skip a wearer who has them on. Somebody who has left for good keeps
their seat until the host takes it away: back in the lobby the TV says "Wait for disconnected players or remove their
seats", and **Remove** is beside their name in the host's list.

## First run on real glasses: checklist

Nothing below has been tried on hardware. Each step says what should happen and which number to turn if it does not. All
thirteen numbers are in one table that can be opened two ways without touching code: on the TV under **Settings → Game
rules → First-run tuning for real glasses** (the game's starting values), and in the glasses with **Tune** before a turn.
A change applies at once to every screen. Numbers turned in the glasses are also
remembered by the glasses and applied again at the next game (**Reset** in the glasses forgets them).

1. **Serve over https.** `npm start -- --https` on the host computer (a self-signed certificate: accept the warning once on
   the glasses). The TV opens the http address; the glasses open the https one. Phones join by the code or QR on the TV.
2. **Join and mark the glasses.** In the glasses' browser join with the room code and choose **These are the glasses**.
   Everybody else taps **I'm on a phone · Ready**. For a first look choose **In the glasses: Virtual** and **Each turn: Full**
   in the rules, then start the game from the TV.
3. **Enter.** In the glasses pinch **Enter VR** (or **Enter AR**; allow the prompts, hand tracking among them). Stand with
   about 2 m by 2 m of clear floor and face where the chefs should stand: they are 3.4 m in front of you, so in a small room
   in see-through they will stand past the wall. The spot is put under your feet and follows you until you start; after
   that it does not move.
4. **Read the card.** Straight ahead: "*Name*, you're up", then "Pinch to start" with four buttons under it. All of it
   should be readable without moving your head. If the buttons are cut off at the bottom, say so: the card's height is
   party-xr's (12 cm under the eye line at 1.5 m) and is not in the table.
5. **Measure my swat** (under a minute). Point at the button until it lights and pinch. Slow pies float in beside your
   head, nine at most, a little above eye height: swat five as you would in a game. The card then says "Set to *x* m/s" (40%
   of your middle swat).
   - A pie is over the top of the display or above where your hand is tracked as you reach for it: say so. Practice pies come
     in at most 28° above the eye line (23 cm above the eyes at arm's length); that is `gravityOf` and `lobFrom` in the
     source, not a number in the table.
   - No swat counts at all: the cameras may lose a fast hand. Open **Tune**, turn **Swat speed** down by hand and **Swat
     grace** up, and note what speed real tracking reports.
   - The pinch on a button is not picked up: the buttons are 23 cm by 17 cm at 1.5 m (9° by 6.5°) and take a pinch 10 cm
     outside their edge.
6. **Pinch to start** (pinch at the card or at nothing; with anybody on a phone in the room, the turn starts by itself after
   30 seconds). The first turn begins with the lesson, one line at a time on the banner:
   - **Lean out of its way.** A slow pie with a ring that closes as it arrives. If the ring or the pie is outside the
     display until late: **Flight time** up (slower food flies the same curve, so this never makes it come from higher).
   - **Wave a hand past your face.** Cream is put on your view. If one splat hides the whole display: **Cream size** down. If
     cream only wipes with the hand almost on the glasses: **Wipe distance** up. If it takes frantic waving: **Wipe speed**
     down. On see-through lenses the cream should read as bright, solid shapes; say if it is faint or see-through.
   - **Swat it back, open hand.** If the hand plainly reached it and it still hit: **Swat grace** up.
   - **Both hands: punch it away.** If a real shove does not send it back: **Punch speed** down. With one hand in view, one
     hand is enough; with none, a pinch as it arrives does it.
7. **Play the turn.** Watch for:
   - The banner (one line, 12° under the eye line, following your heading). Below the display: **Banner height** up. Over
     the food: down.
   - The sign over the chefs (the clock and your spotless points). Above the display: **Sign height** down.
   - The arrows at the edge of the view when a chef outside it winds up. Cut off: **Arrow placement** down.
   - Ducking under a pizza, plate or waffle should be a bob. If it feels deep or wobbly: **Duck depth** down. If dodging the
     widest throws feels like a lunge or a step: **Aim window** down.
   - Cream that will not wipe (no hand seen) should slide off by itself: **Cream drip time**.
   - The whistle of each throw should come from the side of the chef who threw it.
8. **Take the glasses off mid-turn.** The clock should stop within 1.5 s ("Paused" on the TV), and resume just after they are
   back on. End the XR session and enter again: the turn should still be there.
9. **The next turn.** After the replay the wearer's next turn is named. A measured swat speed stays for the game, until
   they measure again or turn the number by hand.
10. **Try see-through.** Change **In the glasses** between rounds. The kitchen is not drawn; the chefs stand on your floor,
    and the real TV is in view (it hides nothing in this game).

Write down what you changed: `TUNE_SPEC` in `src/model.ts` holds the defaults.

| Number | Default (limits) | Turn it when |
| --- | --- | --- |
| Swat speed | 0.7 m/s (0.3–1.5) | Real swats are ignored: down. A resting or drifting hand swats: up. Or use Measure my swat. |
| Swat grace | 4 cm (0–14) | The hand plainly reached the food and it still hit: up. Food bounces off a hand nowhere near: down. |
| Wipe distance | 50 cm (30–70) | Cream only wipes with the hand almost on the glasses: up. A swat at arm's length wipes it: down. |
| Wipe speed | 0.25 m/s (0.1–0.6) | Wiping takes frantic waving: down. Cream vanishes when a hand drifts by: up. |
| Punch speed | 0.5 m/s (0.2–1.2) | A real two-handed shove does not send the big one back: down. Held-up hands do: up. |
| Aim window | 70 cm (35–70) | Dodging the widest throws feels like a lunge or a step: down. Never above 70. |
| Duck depth | 10 cm (4–14) | Ducking feels deep or wobbly: down. A nod clears everything: up. Never above 14. |
| Flight time | 100% (80–160) | Food arrives before it can be read through the glasses: up. Everything is easy: down. |
| Cream drip time | 16 s (6–20) | Cream that cannot be wiped stays too long: down. Never above 20. |
| Cream size (glasses) | 100% (40–140) | One splat hides the whole display: down. A splat is hardly noticed: up. |
| Arrow placement (glasses) | 80% (40–95) | The arrows are cut off at the edge of the display: down. They sit on the chefs: up. |
| Sign height (glasses) | 235 cm (150–300) | The clock is above the top of the display: down. It hides the wind-ups: up. |
| Banner height (glasses) | −8 cm (−40–20) | The calls are below the bottom of the display: up. They cover the food: down. |

The limits are part of the safety envelope: `tests/safety.test.ts` runs every line of it at each end of every number.

## Earlier measurements

The scripted and computer players below benchmark an earlier version of these rules. The current build changes counter rotations, the rush schedule and the spotless bonus. Use the current tests and room reports for these changes.

### Fairness

`tools/balance.ts`: whole evenings with a scripted wearer (a reaction delay, a chance of misreading the food, springs for
head and hands) and scripted and computer chefs. Quick turns, three evenings each; full turns, two.

| Quick turns, five people | Throws a turn | Land | View mostly clear | Wearer's turn | Best chef | Big one punched |
| --- | --- | --- | --- | --- | --- | --- |
| A wearer who stands still | 21.7 | 63% | 69% of the turn | 4.2 | 15.6 | 0% |
| A novice | 22.6 | 36% | 90% | 6.6 | 11.0 | 33% |
| Middling | 21.9 | 26% | 93% | 10.5 | 7.9 | 47% |
| Sharp | 19.7 | 15% | 97% | 18.7 | 3.1 | 100% |

| Room, middling wearer | Throws (quick / full) | Land | Wearer's turn | Best chef |
| --- | --- | --- | --- | --- |
| 1 person, three computer chefs | 15.7 / 43.0 | 23% / 23% | 11.0 / 9.5 | 6.3 / 14.0 |
| 3 people | 17.6 / 42.7 | 28% / 31% | 12.3 / 15.0 | 6.3 / 17.0 |
| 5 people | 21.9 / 53.0 | 26% / 30% | 10.5 / 17.3 | 7.9 / 16.1 |
| 8 people | 26.0 / 62.9 | 27% / 26% | 11.4 / 19.1 | 7.9 / 12.2 |
| 16 people, four wear | 25.6 / 61.0 | 29% / 30% | 10.8 / 21.4 | 7.2 / 12.1 |
| 32 people, four wear | 26.9 / 59.3 | 26% / 34% | 12.3 / 17.5 | 5.8 / 8.8 |

House rules and kitchens, quick turns, five people, middling wearer (throws, share that land, wearer's turn): classic 21.9,
26%, 10.5; rush hour 14.7, 28%, 8.2; golden hour 21.0, 29%, 12.7; gentle turns 19.1, 26%, 11.7; bakery only 21.5, 29%, 12.0;
noodle bar only 22.1, 20%, 11.9; sundae parlour only 21.3, 32%, 7.1. The parlour is the hardest on the wearer in quick turns
and level with the others in full ones (14.2 against 16.5 and 14.5).

What each food does (full turns, all kitchens; share that land, share swatted back): cream pie 35%, 14%; steamed bun 29%,
13%; ice-cream scoop 30%, 13%; tomato 17%, 14%; hot chili 12%, 24%; cherry 26%, 3%; spinning pizza 37%, 29%; noodle plate
32%, 30%; flying waffle 36%, 21%; baguette 31%, 30%; giant leek 28%, 26%; water balloon 60% (most of it the soak), 46%;
boomerang prawn 27%, 17%; sprinkle ring 21%, 70%; wobbly jelly 43%, never swatted.

### Latency

The policy is in DESIGN.md: a flight is judged against the head where it was at that instant, and the server waits up to
250 ms for the pose that says so. With the pose arriving 0, 60, 120 and 250 ms late (quick turns, five people): 26%, 30%, 22%
and 31% of throws land and the wearer's turn is worth 10.5, 12.7, 12.6 and 11.0; in full turns 30%, 28%, 30%, 30% and 17.3,
18.3, 14.2, 17.5. Delay moves the result inside the noise between evenings, not in one direction.

### Sound

`tools/sound-check.mjs` renders all 66 event sounds and 52 bars of music offline and measures them: **no problems found**.
Event sounds sit between −42.9 and −25.1 dB RMS (middle −34.4); a busy second (rush-hour music, a volley of whistles, splats,
a swat, a cheer) peaks at −3.5 dB with no clipped samples. The two most alike event sounds are the throw and the swat's
whoosh (0.116, where 0 is the same sound); the two most alike whistles within one kitchen are the sprinkle ring's and the
bell's (0.664). Left from right: a whistle from a chef 8° to one side is 6.2 dB louder in that ear, 17.3 dB at 16°, and in
that ear only at 24°. Listen: `output/xr-prototypes/duck-duck-splat/sound/sounds.wav`.

### The lesson

The stand-in completed all four moves in 10.8 seconds in the recorded two-person test `qa-loop-c`. Earlier scripted lessons took 9.6 to 13.6 seconds. Practice ends at 30 seconds even if the wearer misses a move. The practice pies were first lobbed like a chef's from the hearth at the food's own gravity: they climbed
to 3.6 m and came down 62° above the eye line, 78 cm above the eyes at arm's length, where no camera sees a hand, and the
scripted wearer of one real room missed all three. They now float in from no more than 0.95 m above the eyes: at most 28°
and 23 cm for eyes from a seated 0.95 m to 1.6 m (24° and 19 cm at 1.9 m), against 34° and 28 cm for a chef's own pie.
A first-time chef sees a drag hint as the warm-up starts.

## Drawing cost on this revision

The 26 held views in `tools/cost.mjs` use the real WebGL draw calls, balanced graphics, two or 32 phone seats,
a 960×540 stand-in headset and a 1280×720 TV. The table shows the largest value in each column with 32 phone
seats. Calls and triangles can peak on different frames. The TV draws the outside view and a first-person inset.

| Kitchen | Calls per eye | Triangles per eye | TV calls | TV triangles |
| --- | ---: | ---: | ---: | ---: |
| Midnight Bakery | 34 | 79,238 | 82 | 177,511 |
| Neon Noodle Bar | 35 | 80,058 | 80 | 180,776 |
| Sundae Service | 40 | 82,347 | 87 | 184,584 |

The headset figures come from one view on a desktop using software rendering. They do not measure headset frame rate.
See `output/astra-xr/duck-duck-splat/cost-d.log` for all samples.

## Checking this revision

The automated rules cover hand timing, the reachable range of dishes, calibration, missed packets, credits, counter
rotations, bots, scoring ties, cameras, replay seeks and real room traffic. The room scenarios run through the usual
player controls and use extra sockets to fill larger rooms.

| Scenario | What to look for |
| --- | --- |
| `loop` | The wearer plays three turns against two phones, completes the lesson, the phones use Splat Cam, see the show and start again. |
| `full` | Two browser phones and 30 socket chefs rotate through a full counter, order and charge together; phones skip the turns the wearer does not start. |
| `solo` | The glasses play against computer chefs through results and replay. |
| `party` | Reload, tracking loss, late arrivals, a skipped turn, a seated turn and a change of rules between rounds. |
| `pinch` | The wearer points at the cards in the glasses and presses each button with a pinch. |
| `qa-touch.mjs` | Touch controls work on the stand-in, including a short tap and cancel. |
| `qa-room.mjs` | In real time, a phone joins and readies before the glasses do: the glasses' player wears every turn, through the results and Play again. |

Each room report records the actions attempted and what the screens showed. See the run list in `output/astra-xr/QA.md`
for builds, modes actually exercised, failures and follow-up checks. The separate photo check covers 18 views,
including a 320-pixel phone, a 568×320 landscape phone and five saved images. It uses real replay data with
an isolated renderer. It does not assess hand tracking.

### Hardware and playtest limits

- **Real glasses at all.** No WebXR session of this game has been entered on a device. Entering AR or VR, the pinch, the
  pointing ray, palms and fingertips are exercised only through party-xr's stand-in and its emulated-WebXR check.
- **Whether a swat, a wipe and a punch feel right.** Whether real hand tracking reports a fast hand well enough, how often a
  hand leaves the cameras' view mid-swing, and every threshold in the tuning table. Measure my swat has only ever measured
  a script.
- **The view through optics.** Cream is drawn 0.6 m from the eyes; whether it reads as cream on an additive display, whether
  a narrow view makes it funny or only annoying, where the banner, the sign and the edge arrows fall in a real field of
  view, and whether the card's buttons are comfortable to pinch.
- **Comfort and safety of moving for real.** A minute of leaning, bobbing and swatting with a display on your face has not
  been tried by a person. The ring, the aim window, the bob and the turn length are reasoned and tested as numbers, not felt.
- **See-through.** The stand-in has no passthrough and draws the kitchen as the virtual setting does, so no run shows the
  see-through picture: chefs on a real floor, 3.4 m away in a room that may be smaller, colours on additive lenses.
- **Latency and fairness on a real network.** The policy is tested with simulated delay. The real delay, the clock error
  between glasses and server, and whether cream that arrives a few frames after the pie passed feels fair are unknown.
- **Stereo frame rate.** Only draw calls and triangles are measured.
- **Physical phones, sound in a room, and real people.** Phones were emulated; a phone that locks or sleeps was stood in for
  by a page that reloads and a socket that drops. Whether a room finds it funny, whether thirty phones stay busy, and
  whether the scores feel fair to humans are still to find out.

## Tests and tools

```sh
node --import tsx --test packages/games/duck-duck-splat/tests/*.test.ts     # rules, safety, party cases, balance bands, a room over real sockets
node --import tsx packages/games/duck-duck-splat/tools/balance.ts 3 quick   # the fairness tables above (or: 2 full)
npx vite --config packages/games/duck-duck-splat/dev/vite.config.mjs --host 127.0.0.1 --port 4439   # the sandbox
```

The sandbox is the real rules and every screen in one page, with no room server. Its parameters are at the top of
`dev/sandbox.tsx`, for example `?role=tv&people=32&stage=frenzy&hold=1`, `?role=phone&people=8&seat=1`, `?role=headset`.
`npx vite build --config packages/games/duck-duck-splat/dev/vite.config.mjs --outDir <dir>` makes a static copy for the tools
that need one served.

`tools/` (the command for each is at the top of the file):

- `driver.mjs`: a scripted wearer for the stand-in headset (springs for head and hands, a person's reaction delay), thumbs
  that drag, rub and tap on phone pages, and seats that are only a socket.
- `qa.mjs`: the five real-room scenarios above (`DDS_QA=loop | solo | full | party | pinch`), on the recorder's stepped clock.
- `qa-room.mjs`: the phone-first room above, against a served build.
- `demo.mjs` and `compose.mjs`: the demo scenario, and the step that lays out the four screens with captions and sound.
- `balance.ts`, `sound-check.mjs`, `cost.mjs`: the measurements above.

The server and pages run on a shared stepped clock during recordings. A timed-out virtual player still disconnects.
A slow render on the test machine no longer spends the room's heartbeat allowance. The room also uses the same clock for
a reconnecting player's first reply. Normal rooms keep using wall time. The recorder writes its frame count,
cuts and disconnects to `timeline.json` in the raw frames directory.

Run Blender 5.2 with `art/build-models.py` to regenerate the kit and kitchens in `public/games/duck-duck-splat/models/`.
The [model credits](../../../public/games/duck-duck-splat/CREDITS.md) and [cover art notes](../../../public/games/XR-ART.md) identify how each asset was made.

## Evidence

Open `output/astra-xr/index.html` in the platform checkout to review the finished recording. Switch between the TV,
glasses and two phones on the same timeline. The older recordings and sound measurements remain in
`output/xr-prototypes/duck-duck-splat/` for comparison.
