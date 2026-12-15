# Wall Gremlins

One of you wears the glasses and is let into a crooked old house, hunting three cogs to open its Great Door. Everyone else is a gremlin in its walls: looking down into the rooms from the vents on a phone, leaving traps and jump scares, moving the house about, picking the wearer's pocket and driving a clockwork bug after them. The wearer has a lantern that shows a fake for what it is and a boxing glove for any gremlin caught leaning out. The TV shows the wearer's view, the house with its lid off, and how hard they flinched. Whoever joins as the glasses wears them for the whole game: each turn is the same player in a different house, and nobody on a phone is ever offered the glasses.

The tour includes **Moonwick Conservatory**. Turn one flower dial to change two gates, open the mist trap, fold the lily walk or send the wearer the long way round Moth Hall. In large rooms, tap the plan to scout through another vent. Signal it to your pack for a shortcut. Following the signal saves a quarter of the trip, down to a minimum of 0.4 seconds.

Consult `output/astra-xr/QA.md` for checks on this revision and `output/astra-xr/wall-gremlins/demo.mp4` for its demo. The measurements and screenshots below describe earlier runs with a stand-in headset, emulated phones and software rendering. Read [First run on real glasses](#first-run-on-real-glasses) before using physical hardware.

[DESIGN.md](DESIGN.md) has the rules and the reasons. [party-xr](../../party-xr/README.md) is the foundation.

Historical demo and stills are in `output/xr-prototypes/wall-gremlins/demo.mp4` and `output/xr-prototypes/wall-gremlins/shots/`.

## Try it

From the platform root. [docs/party-platform/XR.md](../../../docs/party-platform/XR.md) has the full walkthrough, including the glasses.

```sh
npm start -- --https          # http on 4317 for the TV and phones, https on 4318 for the glasses
```

- **TV:** open `http://localhost:4317`, pick **Wall Gremlins**, and play it on this screen.
- **Phones:** scan the code on the TV and tap **I'm on a phone · Ready**.
- **Glasses:** open `https://<this computer's address>:4318`, accept the certificate warning, **Join with a code**, then **These are the glasses**. When the game starts, pinch **Enter VR**.
- **No glasses:** join from another browser window and choose **This device is the glasses → Stand-in headset (no XR)**. Move the mouse to aim and click to pinch; right-drag or the arrow keys look around.
- **Alone:** the TV page in one window and a stand-in headset in another is a whole game. Two computer gremlins play the phones.

In the glasses, keep your feet still. Follow the arrow to a glowing wisp, point and pinch thumb to index finger to blink there. Aim and pinch to bonk the straw gremlin, then look at the cog and pinch to pop the fake. **Skip lesson** goes straight to the charms. On a phone, **Tap a glowing ring** places your first boo trap, or goo in Gentle. Dim rings are closed. If all rings are closed, tap a room name to run to a vent there, or tap a dot to pick a specific vent.

Each screen follows its own **Reduce motion** setting. In the glasses this keeps movement on instant blinks. A phone stays at its current grille while its gremlin travels and cuts to the new vent on arrival. The TV keeps a steady overhead map.

## Settings (the host's Game rules, between rounds)

| Setting | Choices | Default |
| --- | --- | --- |
| Turn length | 1, 2, 2½ or 3 minutes (the wearer's first turn in a room is 30 s longer) | 2½ |
| House | The tour (a different house each turn), Crookback House, Tatters Playhouse, Moonwick Conservatory | The tour |
| Turns for the wearer | 1, 2 or 3. The player who joined as the glasses plays all of them, however many phones are in the room; the default game is about five minutes in the glasses | 2 |
| Jump scares and the flinch meter | On, or off for the gentle game. The wearer can also pinch **Gentle turn** in the glasses for a turn of their own | On |
| How the wearer moves | Blink, or a short glide | Blink |
| Gremlins and traps on the TV | Auto (hidden when the glasses are see-through, because the wearer can then see the TV), always, never | Auto |
| Computer gremlins | Fill in when fewer than two people are on phones, or never | Fill in |
| Tune the glasses | The tuning panel (below) | |

## Roster

**The glasses and up to 63 phones: the platform's ceiling of 64 seats.** The glasses seat is a player: it has a name and a colour in the lobby, scores its escapes and has a row in the standings. Everybody on a phone is a gremlin every turn. There are never more than eight gremlins in the walls. With nine or more phones they are dealt into eight packs that share a gremlin each: one member holds the paw and plays, for 12 to 20 seconds at a time, and the rest scout, rattle and wind the spring that refills the pack's energy. Hold **Wind** to keep refilling. The next driver sees a countdown before the paw changes hands. Each new deal gives the first shifts to the players with the least time driving so far, including previous evenings in that room. A rattle starts a 1.5-second wait for the whole pack. So the wearer faces the same house whether eight people or sixty are against them, and nobody's phone is idle. The 63-phone room was played end to end (see [What was tested](#what-was-tested-and-what-was-not)). Why this number and not a smaller one is in [DESIGN.md](DESIGN.md#seats-and-roster).

## First run on real glasses

Nothing here has met a real head, a real hand or a real display. Every number that depends on one is in the **tuning panel**, which changes the game live and needs no code. It opens in three places:

- **On the host screen**: Settings → Game rules → **Tune the glasses**, between rounds.
- **On any phone**, between turns: **Tune the glasses**. Use this one while somebody else wears the glasses and says what they see.
- **Inside the glasses**, on the card before a turn starts: **Tune the glasses**. One number at a time with what to watch for, big **−** and **+**, **Last** and **Next**, **Done**. Outside Gentle, the wearer can choose **Set flinch** here. **Stop calibration** ends the exercise early. The turn waits while the panel is in use.

A change applies to the room at once. The glasses remember the numbers between evenings.

The stand-in headset has a 70° vertical field of view. Check the card size and button placement on the actual glasses before starting.

Do this once, in order.

| # | Do this | If you see… | Turn |
| --- | --- | --- | --- |
| 1 | Enter VR and look at the first card | Text too small, or the card cut off at the edge of the display | **HUD size** up / down |
| | | Text hard to focus on, or doubled | **HUD distance** up |
| | | Cards hang inside walls and furniture | **HUD distance** down |
| 2 | The lesson's first step: point at a wisp | Wisps are hard to see or to hit | **Wisp size** up |
| | | Wisps hide the room behind them | **Wisp size** down |
| | | You point at a wisp and nothing lights up | **Aiming cone** up |
| | | The wrong thing lights up when two are close together | **Aiming cone** down |
| 3 | Pinch once | One pinch hops or bonks twice | **Pinch wait** up |
| | | Quick pinches are ignored | **Pinch wait** down |
| 4 | Cross the biggest room | It takes too many pinches | **Longest hop** up |
| | | Far wisps are too small to pinch | **Longest hop** down |
| 5 | During the timed turn, blink toward a suspected fake cog | A fake only shows what it is when you are on top of it | **Lantern reach** up |
| | | The lantern gives every trap away from across the room | **Lantern reach** down |
| 6 | **Set flinch** outside Gentle. Look around calmly for twelve seconds, then flinch in place at three cues. Keep your feet still. Stop whenever you like. | It sets the four flinch numbers from that person. Afterwards: calm looking scores as a twitch | **Head tip ignored** up |
| | | A real flinch scores under 70 | **Sensitivity** up |
| 7 | Have a gremlin **Snatch** while you carry a cog | You look straight at the thief and it still gets away | **Thief-catching gaze** up |
| | | Thieves are caught without being looked at | **Thief-catching gaze** down |
| 8 | Only if you prefer a glide to a blink (Game rules) | A glide feels like a lurch / makes you queasy | **Glide time** up / down, or go back to blink |

Also watch for, with no control to turn (tell the developer):

- **Frame rate.** See the drawing cost below. Say which house and room if it stutters.
- **See-through.** The game asks for VR. In an AR session the house is still drawn all round you; lights out dims it instead of going black, and the TV hides the gremlins. Whether a house drawn over your living room is pleasant or muddy has not been seen.
- **Hands at the edge.** The glove and the lantern ride your hands while the cameras see them and drop to the corners of the view when they do not. Whether that swap is distracting needs a person.
- **Pointing or looking.** With a hand up the ray comes from the hand; with none, from the head. Which one people reach for is unknown.
- **The same sound twice.** The TV and the glasses both play the cues; whether that is pleasant in a room is unknown.
- **Scare loudness on your TV.** The levels were measured, not heard.
- **One wearer.** The glasses cannot tell whose head they are on: whoever joined as the glasses is the same player all game.
- **Phones**: the perch camera is 3D. It was only ever drawn by software here; a phone that cannot draw it gets the plan and the buttons.

## Historical measurements

2026-12-14: everything from here to the end of "Historical room checks and screenshots" predates the one-wearer change. Those runs passed the glasses from person to person and started turns from the wearer's own phone; neither exists any more. `output/one-wearer/wall-gremlins/` has the runs made after the change.

Models and scripts, not people. They show whether the rules treat room sizes and houses evenly and what each trick is worth; the absolute numbers need players.

### Fairness

`tools/balance.ts`, 200 turns a row, 150-second turns, scripted wearers of three skills against the computer gremlin's own judgement on every phone.

Escape rate and median time to escape for each scripted group

| Room | Crookback | Playhouse | Moonwick |
| --- | --- | --- | --- |
| 1 person (2 computer gremlins) | 87% / 88 s | 95% / 79 s | 91% / 87 s |
| 2 people | 94% / 95 s | 95% / 77 s | 88% / 93 s |
| 3 people | 92% / 94 s | 91% / 76 s | 86% / 87 s |
| 4 people | 87% / 99 s | 87% / 87 s | 83% / 92 s |
| 6 people | 86% / 94 s | 83% / 91 s | 81% / 98 s |
| 8 people | 88% / 91 s | 83% / 86 s | 77% / 93 s |
| 9 people (8 gremlins) | 87% / 92 s | 72% / 85 s | 82% / 90 s |
| 20 people (8 packs) | 83% / 94 s | 77% / 87 s | 77% / 87 s |
| 63 people (8 packs) | 80% / 93 s | 81% / 83 s | 76% / 90 s |
| 5 people, a first-timer in the glasses | 47% / 131 s | 46% / 121 s | 47% / 130 s |
| 5 people, a sharp wearer | 100% / 61 s | 100% / 54 s | 100% / 63 s |
| 5 people, gentle rules | 84% / 99 s | 79% / 88 s | 84% / 96 s |

Regular wearers escaped in 72% to 95% of the trials. The first-timer models escaped just under half the time, including their extra 30 seconds.

Across 5,400 regular turns the gremlins averaged 17.2 combo points per turn. The lever paid 1.63 points per energy, the clatterbug 1.50 and the snatch 0.63. Of 8,029 snatches, the wearer spotted 5,584 and the thief stole 1,262 cogs. A stolen cog also costs the wearer time. The simulation winds the spring in big rooms and leaves shortcut voting to human scouts.

### Sound

`tools/sound-check.mjs` renders all 47 cues offline through the game's own synth and measures them (`output/xr-prototypes/wall-gremlins/sound/report.md`, with a WAV of every cue).

- Ordinary cues sit at a median of −29 dBFS RMS. The six scares start within 30 ms, are at least 3 dB above that median, peak under −4 dBFS and keep less than a quarter of their energy above 4 kHz.
- The loudest single cue peaks at −7.7 dBFS. The loudest moment the game can make (a pounce as the last cog wakes the house, with the heartbeat, the clock, a rattling grille and the flinch drum roll) peaks at −3.7 dBFS, and with the music bed under it −1.7 dBFS: no clipping.
- Every pair of cues was compared in 20 ms slices across 24 bands. The closest pair is lights out and a wrong-note boo at 0.80 likeness, the limit the check allows; nothing is closer.
- Music (two tracks reused from Hijinks; none made or downloaded): the dread bed plays 11 dB under the median cue during a turn, lifts when the house wakes or the last half minute starts, and the comic track takes over for the recap and finale.

### Drawing cost

`tools/qa-room.mjs` reads the renderer's own counters after every blink and keeps the dearest frame of the run. One eye drew 34 to 38 calls and 32,800 to 38,700 triangles in every run, from solo to 63 phones.

| Where | Draw calls | Triangles |
| --- | --- | --- |
| Glasses, stand-in (one eye): the dearest frame of any of the twelve runs below | 38 | 38,700 |
| TV (the mirror and the cutaway together): the dearest frame of any run | 69 | 83,600 |
| Glasses, emulated two-eye session (both eyes together): the lesson in the Foyer | 60 | 62,800 |

party-xr's budget for a view is under about 60 draw calls and 100,000 triangles. One eye is well inside it, and it does not grow with the room: eight gremlins are eight gremlins whether eight phones or sixty-three drive them. Two eyes draw the same scene twice: the emulated session measured 60 calls and 62,800 triangles for both eyes in the first room, and the dearest stand-in frame doubles to about 76 calls and 77,000 triangles. That is 30 to 38 calls an eye; if the budget is read as the whole frame, the dearest frame is a little over on calls and well under on triangles. No lights, no shadows, no post-processing, nothing that depends on a dark fill; the only second pass is the TV's cutaway. No frame has been timed on real glasses.

### The lesson and the first trap

The scripted stand-in finishes the lesson's three steps in 2.9 to 3.8 s of doing (a script aims instantly; a person has the card to read, and half a minute is the budget). A first-time gremlin's phone opens with a boo trap in hand and one line of coaching; the scripted phone placed its first trap 2.5 s after the clock started with a single tap.

## Historical room checks and screenshots

All twelve runs passed on the earlier build, in real isolated rooms (the real room server and client, a stand-in headset, phone pages at 390 × 844 and 320 × 568, socket phones for the rest of the roster) on a stepped clock, headless Chromium with software WebGL. `output/xr-prototypes/wall-gremlins/qa-*/` holds each run's screenshots and `report.json`.

| Run | What it covers | Result |
| --- | --- | --- |
| `--mode solo` | Alone with two computer gremlins: a number changed in the host's rules reaches the room; the lesson; a whole turn out through the Great Door against the computer's goo, boo trap, clatterbug, combo and a snatch caught by a look; the finale; **Play again** pinched inside the glasses; the tuning panel inside the glasses; **Set flinch** in 29 s; a turn that runs out of time; the platform's results; Play again from the lobby | Passed, 17 checks |
| `--mode solo --gentle` | The same alone on gentle rules (scares off, a glide instead of a blink, the TV's cutaway hidden): nothing jumped out and no flinch was scored | Passed, 20 checks |
| `--mode room` (five phones) | Turn 1: the lesson, then each trick placed from a phone and walked into (boo and flinch, goo, a snatch caught by a look, a lever, the glove). Turn 2: clatterbug, lights out, a fake, a rattle, a pounce, a snatch left unseen; then a phone reloaded, the TV reloaded, the glasses off and on, the glasses' page reloaded, a hand lost mid-pinch, a socket dropped. Turn 3 refused. Turn 4 gentle for one, started from the phone, with a late joiner and a leaver. Turn 5: nobody picks the glasses up and a gremlin moves the room on. Finale with honours, results, new rules through the host's dialog, the host removing the leaver's seat as the lobby asks, and Play again with the late joiner in. | Passed, 43 checks. Earlier tries failed on the rematch for two reasons in the script (an off-screen button, then the leaver's seat left at the table); nothing in the game changed for it. |
| `--mode sweep --phones 2` | A quick evening at each room size: lobby, lesson, both page phones play (390 × 844 and 320 × 568, upright and sideways), recap, a different wearer each turn, finale, results, Play again with people who have not worn going first. At two phones one computer gremlin fills in | Passed, 25 checks |
| `--mode sweep --phones 3` | | Passed, 29 checks |
| `--mode sweep --phones 4` | | Passed, 32 checks |
| `--mode sweep --phones 6` | | Passed, 36 checks |
| `--mode sweep --phones 7` | | Passed, 38 checks |
| `--mode sweep --phones 8` | | Passed, 40 checks. The first try at 7 and at 8 failed in the script, not the game: it reached for goo (3 energy) one second into a turn, and a gremlin in a full room starts with 2. It now places a boo trap, as the phone's first screen suggests. |
| `--mode max` (63 phones, TV at 1920 × 1080) | Eight packs of 8, 8, 8, 8, 8, 8, 7 and 7; a 64th phone turned away; four wearers; winding and the paw on both page phones; the TV's list, plan and finale ("and 55 more") on one screen; results; Play again with people who have not worn going first | Passed, 33 checks. The 61 socket phones sent 7,958 actions; 98% were accepted and the rest were honest refusals (a rattle while running the ducts or seeing stars). Every socket stayed connected. |
| `--mode sweep --phones 5 --gentle` | A five-phone evening on gentle rules, five wearers in turn, long names | Passed, 34 checks |
| `--mode max --gentle` (63 phones, TV at 1920 × 1080) | The full room on gentle rules: eight packs, a 64th phone turned away, four wearers, results, Play again | Passed, 33 checks. The 61 socket phones sent 14,114 actions; 98% were accepted and every socket stayed connected. |
| Emulated WebXR (`packages/party-xr/tools/emulated-xr.mjs`) | The real session path on an emulated two-eye device | Passed, 19 of 19: a secure context with `navigator.xr`, the lobby's one-tap "These are the glasses", a refused permission, session start from Enter, two eyes drawing, head pose into the game and on to the TV, a hand pinch as the select with the hand's ray, glasses off and on, session end and re-entry, no page errors |

What the first full passes found, all fixed: the phone board overflowed short screens; a pinch meant for a wisp could land on a "Skip the lesson" button (**Skip lesson** now sits beside the prompt above the aiming area); the lesson's fake cog could be dealt onto the wearer's own spot; the tuning panel and a calibration were cut short by the turn starting itself; "Move on without …" sat below a long list on the waiting phone; a wearer whose phone had left stalled the evening until somebody pressed it (they are now passed over after 20 seconds); the flinch replay covered the gremlin list on the TV; the Playhouse's scenery trees poked through their wall. Watching the film frame by frame found four more: a machine worked in another room moved where nobody could see it (the TV's cutaway now swings to it), phones were nearly blank during the recap (they show the table so far), a thief caught by a look was told "Bonked!" (now "Red-pawed!"), and the TV's first-turn line wrapped.

Not tested, because it cannot be here:

- **Real glasses**: optics, field of view, hand tracking quality, comfort, frame rate, see-through.
- **Real phones**: touch, real GPUs, sleeping and waking as a phone really does it (a reload, a hidden page and a dropped socket were scripted instead).
- **People**: whether the lesson teaches in half a minute, whether a scare is funny, whether scouts like signalling and winding. The flinch meter has only ever scored a script.
- **Sound by ear**: levels and likeness were measured; nobody has listened on TV speakers.

## Tests and tools

```sh
node --import tsx --test packages/games/wall-gremlins/tests/*.test.ts    # rules, houses, flinch meter, packs, lesson cues, ring projection, and a real room where a phone joins before the glasses
node --import tsx --test tests/xr-room.test.ts                           # the platform's own room test of this game
node --import tsx packages/games/wall-gremlins/tools/balance.ts 200      # the fairness tables above
PLAYWRIGHT_CORE=<dir> node packages/games/wall-gremlins/tools/sound-check.mjs

npm run build:isolated -- wall-gremlins
PLAYWRIGHT_CORE=<dir> node --import tsx packages/games/wall-gremlins/tools/qa-room.mjs --mode solo [--gentle]   # alone with computer gremlins
PLAYWRIGHT_CORE=<dir> node --import tsx packages/games/wall-gremlins/tools/qa-room.mjs --mode room             # five phones, every trick, every party mishap
PLAYWRIGHT_CORE=<dir> node --import tsx packages/games/wall-gremlins/tools/qa-room.mjs --mode sweep --phones 3 # a quick evening at any size
PLAYWRIGHT_CORE=<dir> node --import tsx packages/games/wall-gremlins/tools/qa-room.mjs --mode max              # 63 phones
PLAYWRIGHT_CORE=<dir> node --import tsx packages/games/wall-gremlins/tools/demo.mjs                            # the film
PLAYWRIGHT_CORE=<dir> node --import tsx packages/games/wall-gremlins/tools/cover.mjs                           # the earlier cutaway illustration
```

`tests/house.test.ts` is the fairness proof: for all three houses, every arrangement that can be dealt has three cogs and the Great Door within reach, every lever from every position either keeps it so or is refused, and a snatched cog always lands where the wearer can walk.

`dev/` is a look-around page for one room at a time and the scoped typecheck (`npx tsc -p dev/tsconfig.check.json` from this folder); it is not part of any build.

## Assets

The room geometry, moving props and effects are procedural. The catalog uses `poster.webp` from the [XR artwork](../../../public/games/XR-ART.md) collection. `tools/cover.mjs` regenerates the earlier cutaway image in `cover.webp`. The two tracks in `public/games/wall-gremlins/music/` also appear in `public/games/hijinks/music/`.
