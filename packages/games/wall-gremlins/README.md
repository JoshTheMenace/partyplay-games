# Wall Gremlins

An XR prototype for PartyPlay. One of you wears the glasses and explores Crookback House, a crooked old house of eight rooms, hunting three cogs to open its Great Door. Everyone else is a gremlin in its walls: watching through the vents on a phone, dragging traps and jump scares into the rooms, moving the house about, and driving a clockwork bug after the wearer. The wearer has a lantern that shows up fakes and a boxing glove for any gremlin caught peeking. The TV shows the wearer's view, the house with its lid off, and how hard they flinched.

Status: in progress, a prototype to try. This is the second version (4 December 2026), a ground-up revamp of the grid maze. [DESIGN.md](DESIGN.md) has the rules and the reasons; [party-xr](../../party-xr/README.md) is the foundation it is built on, and this game is the reference for that pattern.

Demo film: `output/xr-prototypes/wall-gremlins/demo.mp4` (the first version is `demo-v1.mp4` beside it), stills in `shots/`.

## Try it

From the platform root. [docs/party-platform/XR.md](../../../docs/party-platform/XR.md) has the full walkthrough, including the glasses.

```sh
npm start -- --https          # http on 4317 for the TV and phones, https on 4318 for the glasses
```

- **TV:** open `http://localhost:4317`, find **Wall Gremlins** under Discover (it is marked In progress), and play it on this screen.
- **Phones:** scan the code on the TV and tap **I'm on a phone · Ready**.
- **Glasses:** open `https://<this computer's address>:4318`, accept the certificate warning, **Join with a code**, then **These are the glasses**. When the game starts, pinch **Enter VR**.
- **No glasses:** join from another browser window or a spare phone and choose **This device is the glasses → Stand-in headset (no XR)**. Move the mouse to aim and click to pinch; right-drag or the arrow keys look around.
- **Alone:** the TV page in one window and a stand-in headset in another is a whole game. Two computer gremlins play the phones.

In the glasses: look at a blue wisp and pinch to blink there. Pinch at anything else to throw the glove. On a phone: drag a trap from the tray onto a ring in the vent view, tap a vent on the plan to run there, and try the four buttons underneath.

Host settings (Settings → Game rules): turn length, jump scares and the flinch meter on or off (off is the gentle game), blink or glide, the cutaway on the TV (turn it off for see-through glasses), computer gremlins.

## Check it

```sh
node --import tsx --test packages/games/wall-gremlins/tests/*.test.ts tests/xr-room.test.ts
npm run build:isolated -- wall-gremlins        # the stage below runs this build itself; do not serve it at the same time
export PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules
node --import tsx packages/games/wall-gremlins/tools/qa-flow.mjs --phones 2 --port 4413   # every kind of mischief, then a timeout, results, play again
node --import tsx packages/games/wall-gremlins/tools/qa-flow.mjs --phones 0 --port 4413   # alone with computer gremlins; Play again from inside the glasses
node --import tsx packages/games/wall-gremlins/tools/qa-flow.mjs --phones 0 --gentle --port 4413   # the same with scares off, a glide and the cutaway hidden
node --import tsx packages/games/wall-gremlins/tools/qa-flow.mjs --phones 8 --port 4413   # the biggest room
node --import tsx packages/games/wall-gremlins/tools/qa-layout.mjs --port 4415            # the phone at 320 × 568, 667 × 375, 844 × 390 and 390 × 844
node --import tsx packages/games/wall-gremlins/tools/demo.mjs --port 4412                 # the film (--fps 10 for a quick draft, --dry for stills only)
```

Each takes `--build <name>` for a build under another name, so two can run at once on different ports. On a busy machine run them one at a time: the room server drops a socket that misses its heartbeat in real time, stepped clock or not.

`tools/stage.mjs` is what makes these possible on a machine without a GPU: it runs the party server in-process, joins a TV, a stand-in headset and the phones through the real lobby, then freezes every clock (the server's and each page's) and moves them on together a step at a time. Nothing can time out, and each page shows what a fast machine would show at that instant. The QA flow steps coarsely and looks; the film steps one video frame at a time.

`dev/` is a look-around page for the house (`npx vite --config packages/games/wall-gremlins/dev/vite.config.mjs`); it is not part of any build.

## What was tested

All of this was on 4 December 2026, on a shared Linux machine with no GPU: headless Chromium, software WebGL, party-xr's stand-in headset. Screenshots and a `report.json` from each run are under `output/xr-prototypes/wall-gremlins/`.

Without a browser:

- `node --import tsx --test packages/games/wall-gremlins/tests/*.test.ts packages/party-xr/tests/*.test.ts tests/xr-platform.test.ts tests/xr-room.test.ts`: 47 tests, 47 pass. The game's 30 cover the house (every arrangement fair and reachable, no lever that seals the wearer in), the rules of every trap and trick, the flinch meter on synthetic head traces, the computer gremlins and an eight-person evening; `tests/xr-room.test.ts` plays the game through the real room runtime.
- `npm run test:platform`: 138 tests, 137 pass, 1 skipped (the packaged Mac app, which needs `PARTY_LOCAL_HOST_APP`).
- `npx tsc --noEmit` over the whole repository: no errors. `npm run lint`: no warnings in this game or in party-xr.

In a real isolated room, on the stepped stage. Every run in the table used the last build, `wall-gremlins-d`, except the film, which was recorded two CSS fixes earlier on `wall-gremlins-b`. Those fixes (below) touch only short or sideways phones and a finale with five or more people, and neither is in the film.

| Run | Build | Result |
| --- | --- | --- |
| `qa-flow --phones 0` (alone) | `-d` | Passed, 7 checks. Two computer gremlins set traps and scored a flinch, the wearer bonked one, got out, and **Play again** pinched inside the glasses started a second evening. |
| `qa-flow --phones 0 --gentle` | `-d` | Passed, 11 checks. The rules dialog turned jump scares off, chose the short glide and hid the cutaway: the TV drew no cutaway, one hop was watched carrying the head across (3.5 m in about 0.2 s), nothing jumped out and no flinch was scored, and the wearer still got out. |
| `qa-flow --phones 2` | `-d` | Passed, 26 checks. Turn 1 is a tour from a gremlin's phone, each thing placed through the phone and walked into: a boo trap dragged onto a ring and sprung, a jump scored on the flinch meter and paid to the gremlin, goo by two taps, a lever with every cog and the door still reachable, a bonk that put stars on the gremlin's phone, a clatterbug wound, driven by thumb and flipped, and lights out. Turn 2 runs out of time. Then rotation, a different house each turn, the finale, the platform's results, and **Play again** back to a lobby with the seats kept. |
| `qa-flow --phones 8` (the biggest room) | `-d` | Passed, 25 checks, with no connection dropped. Eight people each wore the glasses once, in eight different houses. In every turn all seven gremlin phones set a trap (by dragging and by two taps; one phone was 320 × 568 and one was sideways). Every wearer got out. The finale and the platform's results fit the TV, and **Play again** kept the nine seats and started a second evening. |
| `qa-layout` | `-d` | Passed, 16 layouts: the two cards before the clock starts, the gremlin's phone with the plan, and the same phone steering a clatterbug, each at 320 × 568, 667 × 375, 844 × 390 and 390 × 844. Nothing off the screen, no button under 44 px, no word broken in two. |
| `demo.mjs` (the film) | `-b` | 92.5 s, 1920 × 1080, 30 pictures a second, 34 sound effects, no page errors. Watched as contact sheets of every 1.5 s and frame by frame through the pounce. |

What those runs found, and what was done:

- **Eight people did not fit the TV's finale card or the results screen** (first eight-phone run, on `-b`: everything else passed). Five or more people now stand in two columns on a wide screen.
- **A 320 × 568 phone broke the four buttons' labels mid-word and pushed the last row off the screen; a phone held sideways clipped the plan.** Both layouts were rebuilt (see DESIGN.md, "The phone") and `qa-layout` now measures them.
- **The TV's socket was dropped twice in one eight-phone run** while the machine was busy with other work ("Connection lost. Reconnecting to your seat…"). The room server's heartbeat is in real time and the stepped clock cannot slow it. The TV rejoined by itself both times and the turn carried on; the flow now waits for that and reports it. This is the test machine, not the game, but it also shows a real TV recovering mid-turn.

Not tested:

- Anything on real glasses or a real phone (see Limits).
- The gentle rules with people on the phones. They were run alone with computer gremlins, so a person's phone without the boo trap and the pounce was not looked at. The setting that hides the cutaway is for see-through glasses, and no see-through glasses have shown it.
- A person joining or leaving mid-evening, and a phone reconnecting mid-turn, in a browser. The tests cover the glasses coming off (the turn pauses and resumes) and the turn order skipping a phone that has gone.
- Rosters of four to seven phones. Two and eight ran whole evenings and the film's room has three; the turn order and the energy refill scale between them by rule, not by a run.
- Sound, other than that the film's soundtrack was assembled from the game's own events. Nobody has listened to it on speakers in a room.
- The outside-view rectangle added to party-xr's mirror has no unit test (the mirror's render pass needs WebGL). It is exercised by every browser run above; the other XR games, which do not pass it, were not re-run.

## Limits

- **Nothing here has been on real glasses.** Session start, frame rate in stereo on a mobile GPU, hand-tracked pinches, how the rooms feel at human scale, whether the wisps and vents are comfortable to aim at, and the flinch meter's numbers are all unproven. The headset in every browser run was party-xr's stand-in, in headless Chromium with software WebGL.
- **No physical phone has held it.** Phone layouts were measured at 320 × 568, 667 × 375, 844 × 390 and 390 × 844 in an emulated browser; dragging was done with synthetic pointer events. Safe areas, browser bars that come and go, and real thumbs are unknown.
- **The flinch meter is tuned on synthetic head traces** (tests replay a still head, fidgeting, a look round, a twitch and a jump). It has never seen a real startle.
- **Frame cost is estimated, not measured on a device.** The house is built for stereo on a mobile GPU (baked vertex light, six shared materials, instancing, no shadows or lights), but the only renderer it has run on is SwiftShader.
- See DESIGN.md for what is weak in the design itself.
