# Duck Duck Splat

An XR prototype for the PartyPlay collection. One person wears XR glasses and stands on a spot in a bakery. Everyone else
is a chef behind the counter, throwing food at them from a phone. The wearer dodges with their real body, swats things back
at whoever threw them, wipes cream off their view with a real hand, and ends the turn by punching away a cake the whole room
has charged. The TV shows the wearer as an avatar getting messier, with their own view in a corner.

Rules, numbers and the module map: [DESIGN.md](DESIGN.md). The shared XR layer it is built on: `packages/party-xr/README.md`.

**Status (2026-12-04): a reworked, playable prototype with one complete loop. Nothing here has run on real glasses.** It has
been played end to end in real rooms by scripts through the real controls (see "Tested"), with a stand-in headset page in
place of the glasses.

## A turn

Everyone takes a turn in the glasses: about 64 seconds (a quick turn is 32).

1. **Warm-up.** Pies only. On a phone you look out from your own chef: drag to aim (a ring and a dotted arc show where it
   goes), let go to throw. Your chef winds up before anything leaves the hand, and the wearer can see it.
2. **Frenzy.** Everything flies, and each food asks a different move: duck under a pizza, lean round a baguette, swat a water
   balloon, be quick for a tomato. Twice, a **volley**: every chef holds an aim and they all throw together. Once, the house
   lobs the wearer a **cream cannon**: catch it, point, pinch, and the chefs get it back.
3. **The Big One.** Nobody throws. Every phone taps to charge one cake, up to four tiers, and then it flies. Both hands punch
   it away, or it buries the wearer.
4. **Replay.** The TV replays the best moment in slow motion and shows the tally. The glasses go to the next person.

A hit covers part of the wearer's view in cream until they pass a hand in front of their face. Something swatted with a
moving hand flies straight back: that chef's phone is a sheet of cream until they rub it clean with a finger.

Scoring in one line: the wearer starts each turn with 12 spotless points and loses one per splat, and earns more by
swatting back, spraying and punching the cake; a chef scores 2 for a hit. Your total is your turn in the glasses plus
everything you landed on the others.

Safety: feet stay on the spot. Nothing is aimed further than 0.7 m from it or lower than 0.8 m, nothing comes from behind,
nothing needs a step, a jump or a lunge, and anything outside the glasses' view gets an arrow at the edge of it. The wearer is
told to clear a space before every turn.

One to eight people, plus the glasses. With fewer than three throwers, computer chefs fill in; alone with the glasses you
play three of them.

## Try it

From the platform root. Use any free port for 4431.

```sh
npm run build:isolated -- my-run
HOST=127.0.0.1 npm run serve:isolated -- my-run 4431            # add --https for real glasses
```

**No glasses.** Open `http://127.0.0.1:4431/?game=duck-duck-splat` (the TV), **Add to library**, **Play on this screen**.
In a second window open the join address, enter a name, open **This device is the glasses** and choose **Stand-in headset
(no XR)**, then **Ready**. Phones join the same address and tap **I'm on a phone · Ready**. Press **Start game** on the TV.

In the stand-in window: click to start your turn. Hold **A** / **D** to lean and **F** to duck (let go and you spring
back). Sweep the mouse across a pie to swat it, and across cream to wipe it. **E** punches with both hands. Click and hold
to spray the cream cannon where the pointer is. With nobody on a phone, three computer chefs play against you.

**With glasses** (untested, see below). Serve with `--https` and bind to the LAN (drop `HOST=127.0.0.1`). On the glasses
open the https address, accept the certificate warning, join with the room code and choose **These are the glasses**. When
the game starts the page shows **Enter AR** (or **Enter VR**, by the host's **In the glasses** setting); pinch it. Stand
where you have room on every side, face where you want the chefs, and pinch to start. The spot is placed under you and
stays there for the turn.

Settings (host, **Settings → Game rules**): turn length (full / quick), computer chefs (fill in / none), in the glasses
(see-through: chefs in your room / virtual: the midnight bakery).

## Develop

```sh
node --import tsx --test packages/games/duck-duck-splat/tests/*.test.ts      # rules, scripted evenings, a room over real sockets
npx vite --config packages/games/duck-duck-splat/dev/vite.config.mjs --host 127.0.0.1 --port 4439
```

The second command is the sandbox: the real rules and every screen in one page, no room server. Its parameters are at the
top of `dev/sandbox.tsx`, for example `?role=tv&stage=frenzy&hold=1`, `?role=phone&people=8&seat=0`, `?role=headset`.

`tools/` drives real rooms through the XR demo recorder (`packages/party-xr/tools/record-demo.mjs`), which steps every
clock so a slow machine cannot change what happens. The commands are at the top of each file.

- `tools/driver.mjs`: a scripted wearer for the stand-in headset (springs for head and hands, a person's reaction delay),
  thumbs that drag and rub on phone pages, and seats that are only a socket.
- `tools/demo.mjs` and `tools/compose.mjs`: the demo scenario, and the step that lays out the four screens with captions.
- `tools/qa.mjs`: three QA scenarios (`DDS_QA=loop | solo | full`) that photograph every screen at each checkpoint.

Models are built by `art/build-models.py` (Blender) into `public/games/duck-duck-splat/models/kit.glb`. Credits:
`public/games/duck-duck-splat/CREDITS.md`. Everything is made in this repository; there is no music.

## Tested

Everything ran on the development box on 2026-12-04: headless Chromium with software WebGL, no XR hardware, phone pages
emulated at 390×844, on a shared machine under heavy load. The room runs used the XR demo recorder's stepped clock, so
every page saw steady time however slow the box was. The glasses were party-xr's stand-in headset page, moved like a
person by `tools/driver.mjs`.

**Automated, on the source as delivered.**

| Check | Result |
| --- | --- |
| `node --import tsx --test packages/games/duck-duck-splat/tests/*.test.ts` | 26 of 26 pass: the rules, scripted evenings for fairness, and one evening over real sockets |
| `node --import tsx --test packages/party-xr/tests/*.test.ts tests/xr-platform.test.ts tests/xr-room.test.ts` | 17 of 17 pass |
| `npm run test:platform` | 138 tests: 137 pass, 1 skipped, 0 fail |
| `npm run typecheck` (whole repository) | 0 errors |
| `npm run lint` (whole repository) | exit 0, nothing reported in this game |

**Real rooms.** Isolated builds served on 127.0.0.1; a TV page, the stand-in headset page and phone pages, each driven
through its real controls (the host's buttons and rules dialog, pinches and body movement on the stand-in, pointer drags,
rubs and taps on the phone pages). `tools/qa.mjs` checks what each screen says and photographs all four at every
checkpoint: `output/xr-prototypes/duck-duck-splat/qa/<run>/` holds the pictures, `report.json` and a recording.

| Run | Build | What was played | Result |
| --- | --- | --- | --- |
| `loop` | `c` | Two people on phone pages, the glasses, two computer chefs, quick turns in the virtual bakery. Join, mark the glasses, both turns in rotation (one started by a pinch, one from the wearer's phone), a swat-back creaming a phone that is then rubbed clean, both cakes charged to four tiers and punched, replays, final scores, the platform's results, **Play again**, and the next round's first turn. | 32 of 32 checks, no page errors |
| `full` | `e` | The advertised maximum: eight people (two phone pages, six seats that are only a socket) and the glasses. One whole quick turn with seven chefs throwing, another phone skipping an absent wearer after the 12 s wait, the rest skipping themselves, all eight named once, eight in the final standings, **Same again**. | 19 of 19 checks, no page errors |
| `solo` | `e` | The glasses alone against three computer chefs: a whole quick turn started by a pinch, the cake punched, replay, the platform's results, **Play again**, a new round. | 15 of 15 checks, no page errors |
| demo | `f` | Two phone pages, one socket seat as the wearer's own phone, the glasses and one computer chef: a full-length turn with the default rules. The video and stills in `output/xr-prototypes/duck-duck-splat/` are this run. | Every beat fired on cue (hit and wipe, swat-back, both volleys, cannon, cake punched); no page errors |

Build `f` is the source as delivered, less four style rules for small phones that were added after it (see the sandbox
note below). Build `e` differs from `f` by one line of TV layout (a call-out drawn lower while the cake is charged). Build
`c` is older than `e` by the quick turn's timing (cannon at 7 s instead of 9 s, volley at 18.5 s instead of 14.5 s), the
punched cake's flight back over the counter, and when the stand-in's key hint shows.

The demo room kept the default **See-through** setting, but the stand-in has no passthrough, so it draws the bakery like
the virtual setting does. No run shows the see-through picture.

The sandbox was used for layout: the TV with 0, 3, 4 and 8 people on phones, a phone at 390×844, 320×568 and 568×320
with eight people, and single frames that are hard to catch live. The small-phone pass found the final scores running off
a 320×568 screen with eight people, hiding **Same again**; the card now scrolls with its button pinned, and the aim hint
fits a 568×320 screen. Those rules were photographed in the sandbox only.

## Not tested

Nothing below can be known from this machine.

- **Real glasses at all.** No WebXR session of this game has been entered on a device. Entering AR or VR, the pinch, the
  pointing ray, hand joints and palms are exercised only through party-xr's stand-in and its own emulated-WebXR checks.
- **Whether a swat feels right.** A swat is a palm moving at 0.7 m/s or more that touches the flight. Whether real hand
  tracking reports a fast hand well enough, how often a hand leaves the cameras' view mid-swipe, and whether 4 cm of grace is
  right are unknown. The same goes for wiping (a palm 10–50 cm from the eyes) and for the two-handed punch.
- **Latency and fairness on a real network.** The policy (judge against the stamped head, wait at most 150 ms) is tested
  with simulated delay. The real delay, the real clock error between glasses and server, and whether cream that arrives a
  few frames after the pie has passed feels fair are unknown.
- **Comfort and safety of moving for real.** A minute of leaning, bobbing and swatting with a display on your face has not
  been tried by a person. The ring, the aim window, the 30 cm bob under a pizza and the turn length are reasoned, not felt.
- **The field of view.** Edge arrows are placed from the glasses' own projection, but nobody has looked at them through
  optics, or judged whether cream over a narrow view is funny or just annoying.
- **See-through.** In AR the bakery is not drawn and the chefs stand on the real floor. How they sit in a real room, how
  additive displays treat the colours, and whether the spot lands where the wearer is standing have not been seen.
- **Stereo frame rate.** The scene keeps to unlit and Lambert materials, no shadows, no render targets and a few dozen draw
  calls. Frame rate on a headset chipset is unmeasured; this machine renders in software.
- **Physical phones, sound in the room, and real people.** Phone screens were emulated at 390×844. Whether a room finds it
  funny, whether throwers stay busy at eight, and whether the scores feel fair to humans are all still to find out. The
  balance figures in DESIGN.md come from scripted players.
