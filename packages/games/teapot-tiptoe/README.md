# Teapot Tiptoe

Hide and seek for XR glasses and phones. One person wears the glasses and hunts through a toy house on the floor, a giant over it. Search all four houses from a chair by pulling the house past like a map. Each is 4.2 m by 3 m before scaling. Grand Macaron, an eleven-room hotel, has the most rooms. Everyone else, up to 32 people, is a mouse on a phone, seen in 3D from above and behind with the giant looming over the walls: fetch crumbs, set off the kettle, disguise as a teapot, freeze when the gaze lands on you, and come back as a ghost when caught. The TV mirrors what the seeker's head can see. Whoever joins as the glasses is the giant in every hunt.

**It has never run on real glasses or real phones.** Everything below was checked with a stand-in headset (an ordinary browser page playing the wearer's seat), emulated phones and an emulated WebXR device, on a machine with software WebGL. Rules and design: [DESIGN.md](DESIGN.md). Shared XR pieces: [party-xr](../../party-xr/README.md).

## Playing as a mouse

The camera starts behind your mouse, looking along the first yellow dots toward a practice pad. Drag the room to turn or tilt your view. Steer toward the yellow arrow on the stick when the trail bends out of sight. The stick stays relative to the camera, including as you turn it. Map view uses the same stick, with north up. Switch back to pick up where you left off, with the same direction and tilt.

During the 45, 60 or 90 second hide, follow the dotted path to two different purple pads and try a disguise in either order. The **Velvet paws** badge earns five seconds of quiet running. It suppresses dust and swinging doors only while running flat out in the hunt. The gaze and Shake still work. You can save the time by tiptoeing, wearing a disguise or waiting. A crumb turns the guide into the shortest walk through the house to a mouse hole. Drop a disguise to see the guide, as some paths go under tables.

## Try it

From the platform root. The game is in the catalogue as **Teapot Tiptoe**.

**With no glasses, on one computer:**

1. `npm start`, open the printed address, choose **Teapot Tiptoe**, **Play on this screen**. This window is the TV.
2. Open the same address in a second window, **Join with a code**, type a name, open **This device is the glasses** and choose **Stand-in headset (no XR)**.
3. On the TV press **Start game**. In the stand-in window: move the mouse over the floor and click to put the house down (or hold still for three seconds), then click **Start** under the sign that floats past the far side of the house.
4. For 45 seconds the house is under a dust sheet: click the dust bunnies on it. Then hunt. Right-drag or the arrow keys turn the head (the pool of light follows it); W A S D lean and step, R and F stand up and duck. Move the mouse over a suspect until it is ringed and click to poke it. Hold the button on bare floor and drag to slide the house. **Turn**, **Size** and **Shake** are on the sign.

Four computer mice hide. To be a mouse yourself, join from a phone (or a third window) and tap **I'm on a phone · Ready**: push the stick to run (gently to tiptoe), drag the picture to turn the camera, **Disguise**, **Squeak**, **Map view**.

**With the glasses:** see the first-run checklist below.

**Settings** (TV, Settings, Game rules):

| Setting | Choices | Default |
| --- | --- | --- |
| House | House tour (a different house each hunt), The Dollhouse, Cheddar Keep, Tick-Tock Toys, Grand Macaron | House tour |
| House rules | Classic, Lights out (the seeker has a torch), Crumb feast (twice the crumbs) | Classic |
| Time to hide | 45, 60 or 90 seconds. Never less than 45, and nothing ends it early | 45 |
| The hunt | 45, 90, 120 or 150 seconds | 90 |
| Computer mice fill the house to | 0 to 6 hiders | 4 |
| Hunts for the giant | 1 to 4, all for whoever joined as the glasses | 2 (about 5 minutes) |
| Music on the TV | on, off | on |
| First-run tuning for real glasses | fifteen numbers, each with the symptom that says which way to turn it | see DESIGN.md |

## Who plays

Whoever joins as the glasses is the giant: a player with a name and a score, who seeks in every hunt of the game. **Up to 32 more people** join on phones (the manifest says 1 to 33 players) and all of them hide in every hunt. Nobody on a phone is ever offered the glasses; who wears them is decided before the game starts, by who joins as the glasses. Computer mice make the hiders up to the chosen number; they score nothing and are not in the results. The glasses alone play against computer mice.

Why 32: every phone hides in one 12.6 m² house, about one mouse to every 0.4 m² of floor, among 54 props and six mouse holes. More than that and there is nowhere left to hide and no telling your own mouse from the crowd. **Hunts for the giant** sets the length of a game whatever the size of the room. Play again keeps the same giant. If the glasses stay off a head for a minute before a hunt, the phones are offered **Skip this hunt**; the same giant's next hunt follows, or the results.

## First run on real glasses: checklist

Nothing below has been tried on hardware. Each step says what should happen and which control to turn if it does not. Every control is in one table, reachable two ways without touching code: on the TV under **Settings → Game rules → First-run tuning for real glasses**, and in the glasses under **Tune** on the sign (between turns: **Prev / Next** pick a number, **Less / More** change it, it applies at once; **Defaults** undoes everything). What a pair of glasses was tuned to is remembered on that device and brought to every room it joins, where it wins over the host's table for the numbers that were changed, until **Defaults** is pinched in those glasses. **Pinch hold** and **Hand smoothing** act only in a real session; the stand-in has no hands to steady.

1. **Serve over https.** `npm start -- --https` on the host computer (a self-signed certificate: accept the warning once on the glasses). The TV opens the http address; the glasses open the https one. Phones join by the code or QR on the TV.
2. **Join and mark the glasses.** In the glasses' browser join with the room code and choose **These are the glasses**. Everybody else taps **I'm on a phone · Ready**. Start the game from the TV.
3. **Enter.** In the glasses, pinch **Enter AR** (allow the camera prompt). Sit down with about 2 m by 2 m of clear floor in front of you.
4. **Put the house down.** Look at the floor about 1.3 m ahead. A ghost of the house follows your gaze; a pinch puts it down, and so does holding your gaze still for 3 seconds.
   - The pinch is never picked up: keep looking, the gaze does it. Turn **Gaze to place** down to make that quicker.
   - The house lands before you are ready: **Gaze to place** up, or 0 for pinch only.
   - The house is under your knees or out of reach: **House distance**. Too big for the floor, or the mice will be too small to aim at: **House size**.
5. **Find the sign.** The clock and the buttons float past the far edge of the house. If the view cuts them off: **Sign height**. If text or rings are faint on the lenses: **Marker boldness**; if the whole house is washed out by the room: **House brightness**.
6. **Pinch Start.** If the pinch does not land, the hunt starts by itself after 45 seconds of sitting ready.
7. **Warm up (45 seconds).** Dust bunnies sit on the sheet over the house, one at a time. Point at one until it is ringed and pinch. The sign then asks you to slide the house (pinch the floor and pull) and to change its size.
   - The ring will not settle on the bunny: **Aim help** up. It jumps between things: down.
   - The pointing ray shakes: **Hand smoothing** up. It lags behind your hand: down.
   - Pinches fire when you did not mean them: **Pinch hold** up. They feel late or get lost: down.
   - The house jitters or swims while you pull it: **House smoothing**.
   - Two hands turning and stretching the house does nothing: use **Turn** and **Size** on the sign instead (two-handed tracking may simply not see both hands), and say so: it has only ever been tested as maths.
8. **Hunt.** Look around: the pool of light on the floor is your gaze. Mice that keep moving inside it are spotted.
   - Nobody is ever spotted: **Gaze cone** wider, or **Stare to spot** shorter. One glance spots everything: narrower, longer.
   - The pool is lost on the floor, or floods a room: **Light pool**.
   - A poke answers "It slipped out of sight": **Poke grace** up.
9. **Listen.** The TV should call the giant up before each hunt, stomp twice once the house is down and the glasses are on, and tick through the last seconds. If the TV and the glasses echo each other: **Sound in the glasses** to 0, or turn the TV down.
10. **Take the glasses off mid-turn.** The clock should stop within a few seconds and the TV should say so; putting them back on carries on. Then leave the session and enter again: you put the house down again and the turn carries on.
11. **The next hunt.** After a hunt the TV says which hunt is next; the glasses stay on the same head. Leave them off for a minute before a hunt and the phones should be offered **Skip this hunt**, and not before.
12. **Look at the phones.** A mouse should be easy to see from above and behind on a real phone held sideways. A phone that cannot hold twenty frames a second for two seconds drops its pixel count by itself; if the 3D view still stutters, **Map view** (top left) is always there. Say which phones needed it.

Write down the numbers that worked: they are the next defaults.

## Develop

The catalog uses `cover.webp` from the [XR artwork](../../../public/games/XR-ART.md) collection. The [game credits](../../../public/games/teapot-tiptoe/CREDITS.md) explain how the four houses, characters and sound were made.

```sh
node --import tsx --test packages/games/teapot-tiptoe/tests/*.test.ts      # the rule tests and one real-socket room test
npx vite --config packages/games/teapot-tiptoe/dev/vite.config.mjs --port 4425 --host 127.0.0.1
#   /?view=headset | tv | phone      the real rules and views in one page, no room server (options: dev/sandbox.tsx)
node --import tsx packages/games/teapot-tiptoe/tools/balance.ts 12        # what a turn pays, by room size
node --import tsx packages/games/teapot-tiptoe/tools/budget.ts            # triangles
```

Browser acceptance, the sound check and the demo video need Playwright (not a dependency; point `PLAYWRIGHT_CORE` at it). The acceptance flow and the demo start the party server themselves from an isolated build, bound to 127.0.0.1, on a clock they step (`tools/rig.mjs`), so game time is exact on a slow or busy machine. On a busy one a flow takes most of an hour and the demo several: run them detached. A flow exits non-zero on a console error it did not expect, a control off a phone's screen or a page wider than its screen:

```sh
npm run build:isolated -- teapot
export PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules
node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build teapot --phones 0 --seconds 90 --rule feast --tv 1920x1080 --out output/xr-prototypes/teapot-tiptoe/qa-solo   # the glasses alone
node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build teapot --phones 3 --tv 1920x1080 --out output/xr-prototypes/teapot-tiptoe/qa-room                        # a typical room
node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build teapot --phones 3 --party 1 --out output/xr-prototypes/teapot-tiptoe/qa-party      # what a party does to a room
node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build teapot --phones 2 --sockets 30 --hunts 3 --out output/xr-prototypes/teapot-tiptoe/qa-full   # the full house
node packages/games/teapot-tiptoe/tools/sound-check.mjs                    # every sound, rendered offline and measured
node packages/games/teapot-tiptoe/tools/cover.mjs                          # the earlier cover.png (needs the Vite page above)
node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs --build teapot --draft      # rehearse the demo's script, no video (--stop-after 15 instead: a short reel through the whole cutting room)
node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs --build teapot              # output/xr-prototypes/teapot-tiptoe/demo.mp4 and shots/
```

The local stepped tests and video use seed 20260910 for a repeatable hotel-first tour. Set `TEAPOT_SEED` to try another tour. Live rooms choose a fresh seed each game.

`tools/room-bot.ts` is a socket phone for filling a served room by hand (`scripts/qa/room-bots.ts --hook`). `window.__teapotTiptoe` on the headset page (`view`, `placed`, `hold`, `aimed`, `dwell`, `tune`, `at`, `project`, `button`) and `window.__teapotTiptoePhone` on a hider's phone are read-only peeks for these scripts.

## Verification of the current changes

The platform checkout keeps the latest report in `output/astra-xr/QA.md` and the hotel tour in `output/astra-xr/teapot-tiptoe/demo.mp4`. The current recorder waits for a deliberate look down before placing the hotel. A lost headset pauses the hide, stops mouse motion and preserves the time left.

The rule and room suite includes every spawn in all four houses, the two-pad walk and delivery path, private scoring and interruption of the hiding clock. The historical browser and budget figures below predate the new camera, characters, surfaces and shadows. Run `tools/budget.ts` for current geometry counts.

## Earlier verification

2026-12-14: everything in this section predates the one-wearer change. It was recorded when the glasses went round the people on phones, so its turns name phone players as wearers, one fewer mouse hid than there were phones, and `tools/demo.mjs` and the demo video still show a handover. Since the change, 44 rule tests, 3 placement tests and one real-socket room test (a phone joins before the glasses) pass, and two headless real-room runs of `tools/qa-flow.mjs` (2 phones with the skip check; the full house of 32) finished with no problems (`output/one-wearer/teapot-tiptoe/`); the giant now seeks in every hunt and scoring was not re-tuned, so in `tools/balance.ts 12` the scripted giant makes 8 to 14 points a hunt against a scripted mouse's 4 to 9.

On 2026-12-07, on one Linux machine with no GPU and no XR hardware: headless Chromium with software WebGL, a stand-in headset page for the glasses, emulated phones, and socket-only phones to fill big rooms. Every room was a real party-server room made from an isolated build and bound to 127.0.0.1, on a stepped clock (a tenth of a second a step from **Start game** on), so the game times below are exact although the machine was heavily loaded by other work throughout. Each run leaves a `report.json` and its pictures under `output/xr-prototypes/teapot-tiptoe/`. The runs were made on builds f4 to f10 of the same game as faults were found and fixed: f5 added two layout fixes the party and full-house runs had shown (a top bar wrapped by a long name on a narrow phone, 32 names on the TV's results), f6 kept the TV's cast list inside the picture at 1920×1080, f7 counts the gaze that puts the house down in real seconds, f8 gave the TV its five cues between turns, and f9 takes the last turn's cast list and the stopped clock off the TV's final standings (the list left out whoever wore the glasses last). f10 is f9 without one line that was not this game's: f9 had been built with the shared catalogue art file as it stood in the working tree, which by then asked for another game's new cover; the game picker on the TV got a 404 for it and the room flow rightly failed on that console error. Rules and scoring are the same in all seven, and f9 and f10 are the same game code. f8 to f10 were built from the committed platform and games (a8410a1, 371311a) plus this game's folder and its own catalogue lines, because another game in the shared checkout was mid-edit and did not compile.

**Rules.** `tests/*.test.ts`: 34 rule tests and one real-socket room test pass. They hold the hide at 45 seconds or more whatever anybody does (no action ends it early, no setting goes lower, and time with the glasses off does not count), and check that the glasses and the TV are sent only what the seeker's head can see, lights out included.

**Rooms, join to results to Play again:**

| Room | Run | What happened |
| --- | --- | --- |
| Solo: the glasses and four computer mice, Crumb feast, TV 1920×1080 | `qa-solo` (build f10) | One turn in The Dollhouse: house put down by a pinch, hide measured at 45.1 s, 6 dust bunnies popped, 7 pokes (two of the four mice caught), 2 rattles and a Shake in the hunt, results, Play again reached. 28 pictures, no console errors. |
| Typical: three phones (844×390, 568×320 and 390×844 with the name WWWWWWWWWWWWWWWW), TV 1920×1080 | `qa-room` (build f10, the final one) | Three turns, one in each house, each hide measured at 45.1 s; 34 dust bunnies popped, 9 pokes (two mice caught), 3 rattles, 3 Shakes, 3 hauntings by caught mice; results; Play again reached. 60 pictures, no console errors, no layout faults. The same flow played through on f7, f8 and f9 as well; on f9 it failed on the one console error described under the builds above. |
| A party: the same phones, TV 1280×720, and everything in the next paragraph | `qa-party` (build f10) | Three turns (one passed on), each hide played measured at 45.1 s, results, Play again, and a fourth turn in the changed house. 94 pictures, no console errors, no layout faults, no socket dropped. The TV's sound log held every cue between turns: the next wearer called up three times, the stomp three times, the hold and the release once each around the glasses coming off, the final standings once. |
| Full house: 32 people (two phone pages and 30 socket phones), three turns with the glasses | `qa-full` (build f10) | Three turns with 31 mice hiding at once, one in each house, each hide measured at 45.1 s; 6 mice caught, 40 crumbs brought home, 35 pranks, 4 hauntings; results for 32 (a tie at the top), Play again reached. 61 pictures, no socket dropped, no console errors, no layout faults. The lowest score was 10 and the highest 26. |

**What a party does to it** (`qa-party`, the numbers from build f10): the house was put down by a pinch (and, in an earlier run, by a steady look alone); a phone slept through 13.7 seconds of the hide and came back to its own mouse, which a computer had minded; a person arriving mid-turn was let in to watch and played the next game; the glasses came off mid-hunt (the turn paused, and 0.17 s of clock was lost when they went back on); a phone reloaded mid-hunt and had its mouse back in 0.6 s; a wearer said **Not this time** and the glasses went to the next person; a player went home, and the host removed their seat before **Play again**; the host changed one tuning number (Light pool, 30 to 40 cm) and the glasses played with it; between games the host chose Cheddar Keep and Lights out, and the next game used them. Names of 16 wide letters wrap on every screen.

**Layout.** No control off the screen and no sideways scroll on phones of 844×390, 568×320, 390×844 and 320×568 while hiding, at the finale or on the results; the finale shows the top nine of 32 and says the rest are on the phones. The first full-house run (build f4) showed that 32 names in two columns ran off the bottom of the TV's results; they are in four columns now, with **Play again** below them on a 1280×720 TV. That was checked in the dev sandbox (`?view=results&phones=32`, at 1280×720 and 1920×1080, and on phones of 844×390 and 320×568) and then in the second 32-person room (`qa-full` on f10, TV 1280×720, phones of 844×390 and 568×320).

**Emulated WebXR** (`packages/party-xr/tools/emulated-xr.mjs`, an emulated headset in Chromium, build f10): 19 of 19 steps pass. An immersive AR session starts with hand tracking; two eyes are drawn; the head pose reaches the game and the TV; a tracked hand's pinch is the select and reaches the TV; a hidden session reads as glasses off on both screens and comes back; the session ends and is entered again on the same page. This game counts the glasses as worn only once the house is on the floor, so the check passes because a steady look puts the house down without a pinch, the first time and again after re-entry. Three seconds of that look are now three real seconds however slowly the glasses draw (the emulated session drew under two frames a second here, which is what the check stumbled on before). At a machine load above 50 the shared tool itself sometimes stops early on a frame with no input yet; it passed twice on f7 and once on f10, each time at a load near 30.

**Sound** (`tools/sound-check.mjs`): all 47 event sounds and the 12 bars of music rendered offline. Events sit between -37.7 and -26.9 dB RMS (middle -30.5); the busiest second of a hunt peaks at -2.8 dB with nothing clipped; the music lies under all of it at -42 to -38 dB RMS; the two most alike sounds (bell and clock tick) are still told apart by the check's spectral distance. Five of the 47 were added after watching the first full recording of the demo, which was silent whenever the game was between turns: the TV now calls the next wearer up, stomps twice when the house is on the floor and the glasses are on, marks a hunt held up and let go again, and plays a fanfare under the final standings (build f8). A rule test holds every event and every cue to a sound of its own. Nobody has listened to any of it: the check measures, it does not hear.

**Fairness** (`tools/balance.ts 12`: twelve scripted evenings at each size, house tour, classic rules; points for one turn):

| People on phones | Mice in the house | Seeker scores | A hider scores | Mice caught |
| --- | --- | --- | --- | --- |
| 0 | 4 | 11.2 | (computer mice) | 79% |
| 2 | 4 | 9.9 | 6.8 | 69% |
| 3 | 4 | 12.0 | 4.9 | 79% |
| 5 | 4 | 11.1 | 4.1 | 77% |
| 9 | 8 | 12.3 | 4.6 | 70% |
| 17 | 16 | 10.6 | 6.3 | 55% |
| 32 | 31 | 14.9 | 8.3 | 34% |

The scripted seeker never misses a pinch and the scripted mice are timid, so a real seeker should score less and real mice more. Read it as: a turn with the glasses is worth about two turns as a mouse, everybody gets the same number of glasses turns in rooms of up to eight, and in bigger rooms the few who seek are a little ahead. That last part is a known unfairness; **Turns with the glasses** set to *everyone* removes it at the price of a longer evening.

**Cost of a frame** (counted in the page: draw calls and triangles for one frame early in a hunt; the stand-in draws one eye, real glasses draw the scene once for each eye):

| | Draw calls | Triangles |
| --- | --- | --- |
| Glasses, 4 mice | 16 to 27 | 21,000 to 36,000 |
| Glasses, 31 mice | 31 to 34 | 35,000 to 64,000 (so 62 to 68 calls and 70,000 to 128,000 triangles in stereo) |
| Glasses, a real two-eye session in the emulated headset (build f7; the houses have not changed since): The Dollhouse on the floor, before the mice | 21 | 25,415: the house's 12,506 twice, plus the sign |
| TV (the seeker's view and the outside view), 31 mice | 54 to 60 | 70,000 to 130,000 |
| A phone, 31 mice | 25 to 31 | 46,000 to 78,000 |

The top of each 31-mouse range is Tick-Tock Toys, the biggest house, in the full room on f10 (63,807 triangles in the glasses' one eye, 129,531 on the TV, 78,008 on a phone); the bottom is The Dollhouse on f4. A house by itself is 12,500 to 23,900 triangles in three draw calls (`tools/budget.ts`). Milliseconds were measured too and mean nothing here: software WebGL on a machine at a load of 40 to 70.

**Not tested:** anything on real glasses or real phones (next section); Crumb feast in a browser room other than the solo one; rooms between 4 and 31 phones in a browser (the rules and the balance script cover them); hide times of 60 and 90 seconds and hunts other than 45 and 90 seconds in a browser; more than one evening in a row on one room beyond Play again once.

**The demo video** (`output/xr-prototypes/teapot-tiptoe/demo.mp4`, 105 seconds, 1920×1080 at 30 frames a second, with sound; eight stills in `shots/`; the prototype's video is kept as `demo-prototype.mp4`). Every frame shows the TV, the glasses' view and two phones, with a caption. It is one real room on the stepped clock, recorded by `tools/demo.mjs` on build f9 (the same game code as f10): three phones, the stand-in headset, two computer mice, a house tour with the default 45-second hide and 90-second hunt, played from the lobby to the final standings. An evening of about eight minutes is cut to seven takes, and nothing is sped up. Of the first turn's hide the video shows the first twelve seconds and the last five, and a caption says that 28 seconds are cut; the second turn's hide is cut and its caption says so; 48 seconds of the first hunt are skipped with a caption; the third turn is joined at the start of its hunt, which its caption marks only by naming the turn. The hide itself was the full 45 seconds every time. The soundtrack is what the TV played (93 effects and bars of music, re-synthesized offline from the TV page's own log): mean -34.8 dB, peak -6.1 dB, nothing clipped. It is silent where the game is: in the lobby, which is the platform's; for ten seconds while the wearer slides and resizes the house, which the room does not hear; for the nine seconds of a turn's recap; and after the fanfare under the final standings.

The video was watched at one frame a second (twelve contact sheets) and eight frames at full size, not all 3,159 frames one by one. The first full recording was watched the same way and sent back: it was silent whenever the game was between turns (so the game got its five cues), the TV's final standings carried a list that left out the last wearer (fixed in f9), captions ran up to three seconds behind what they described, and the wearer looked away from the house for five seconds to press Size (both the recorder's faults, fixed there). What is still imperfect in the one kept: the caption for a catch comes about a second after the TV says "Caught Sam!", and the last caption two seconds before the standings appear; a gadget's line on the TV is replaced within a second by a golden crumb's; 42 of 12,636 pane pictures were a step old (a stutter of one frame each); and the glasses change hands in under two seconds, because a stand-in headset never comes off.

## What only real glasses and real phones can tell

- **Whether the hands work.** Every pinch, slide and poke was made by a mouse pointer or an emulated controller ray. Pinch detection, the reach of the pointing ray from a chair, lost hands, and how tiring a 90-second hunt is are all unknown. The two-handed turn and stretch has only been tested as arithmetic; **Turn** and **Size** on the sign are there because it may never work.
- **Whether the house can be seen.** Glasses add light and cannot draw black. Nothing depends on a dark fill (rings, labels and the gaze pool are bright and outlined), but how the dust sheet, the torch of **Lights out** and the ghosts read against a real room is unknown. **Marker boldness** and **House brightness** are the two controls.
- **Field of view.** The sign and the house were laid out to sit near the centre of a narrow view from a chair 1.3 m away at the default size. If the view is narrower than guessed, **House size**, **House distance** and **Sign height** move them.
- **Speed in stereo.** The frame counts above are draw calls and triangles; no frame rate here means anything (software WebGL). A session draws the scene once for each eye.
- **3D on real phones.** The mouse's view costs about the same as the glasses' one eye. A phone that falls under twenty frames a second drops its pixel count by itself, and **Map view** is always there, but neither has met a real phone, a notch, a browser bar or a thumb.
- **Gaze numbers.** The gaze cone, the stare time and the pool of light were tuned against scripted heads. Real heads wander more and real glasses report pose with noise.
- **Floor and anchors.** The house is placed where the gaze meets a floor assumed to be level and where WebXR says it is. Drift over a ten-minute turn, and a floor that is not where the glasses think, are unknown; leaving and re-entering puts the house down afresh.
- **Sound in two places.** The TV plays everything and the glasses play the seeker's own sounds. Whether that echoes in a real room is unknown (**Sound in the glasses**). Nobody has heard any of the 47 sounds or the music: they were measured, not listened to. The buttons on the sign make no click of their own; each one answers with what it does (the house turns, grows, shakes, starts), which may not be enough for a pinch that is never felt.
- **The room.** Whether a seated giant, a TV they can see, and phones held sideways make a good evening for more than a dozen people has not been tried by anybody.
