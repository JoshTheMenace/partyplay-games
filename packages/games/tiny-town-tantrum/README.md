# Tiny Town Tantrum

Prototype (2026-12-04). One person wears XR glasses and is a giant having a tantrum over a toy town that floats at table height in front of them: slam a flat hand to squash a car or flatten a building, swat sideways to send traffic flying, pinch a car to pick it up and toss it, lean in to stare down a street. Everyone else drives a little car on their phone, seen in 3D from behind it, fetching batteries for the Tickle Ray in the middle of town. Three zaps and the town wins the turn; if the clock runs out, the tantrum does. Everything squashed pops back.

Design, rules, the latency policy and the module map: [DESIGN.md](DESIGN.md). Shared XR pieces (seats, turns, the stand-in headset, the mirror, in-world UI): [party-xr](../../party-xr/README.md).

Status: playable from join to results in a normal build, catalogued as **in progress**. **Never tried on real glasses or with real hands**: there is no XR hardware on the development machine. See [What is not verified](#what-is-not-verified).

Demo: `output/xr-prototypes/tiny-town-tantrum/demo.mp4`, stills in `output/xr-prototypes/tiny-town-tantrum/shots/` (platform repository, not committed).

## How a turn plays

1. The TV names the giant. They put the glasses on and the town appears in front of them at table height, its near edge 20 cm away. A billboard behind it says **Clear a space first**.
2. They check their arms cannot reach anyone or anything, move the town if they want (**Move town here**, **Higher**, **Lower**) and pinch **I have room: start** (or tap **Start my turn** on their own phone). With people in the room nothing starts by itself.
3. For 90 seconds (60 or 120 in Settings) the giant slams, swats, pinches and stares. Drivers load a battery at a yellow corner shop and run it to the ray. A full ray zaps the giant: both hands go limp for a moment and drop what they hold.
4. Three zaps: the town wins the turn. Clock out: the tantrum wins. Either way everyone banks what they earned (squashes, swats, tosses and flattened shops for the giant; deliveries, pumping and zaps for the town).
5. The glasses pass to the next person. Everyone is the giant once (twice in Settings; one person alone plays two turns). Final standings show in the round, any phone can start a rematch without anyone leaving XR, and then the platform's results screen appears.

Rules worth saying out loud: a hand that rests on the town does nothing, and the ray stings a hand that touches it.

## Trying it

All commands run from the platform root.

**With no glasses at all** (one computer is enough):

```sh
npm start                       # or an isolated build: npm run build:isolated -- my-run && HOST=127.0.0.1 npm run serve:isolated -- my-run 4441
```

Open the printed address, choose **Tiny Town Tantrum** and **Play on this screen**: that window is the TV. In a second window open the same address, **Join with a code**, name it, open **This device is the glasses** and choose **Stand-in headset (no XR)**. Press **Start game** on the TV. In the stand-in window the mouse is the giant's right hand: it hovers over the cursor, **click** slams, **drag while down** swats, **Shift+click** pinches (hold to lift, release to throw). Click the **I have room: start** button in the scene to begin. The **Let the computer be the giant** checkbox hands both hands to a scripted giant, which is the quickest way to see the phone side. With nobody on a phone, four computer drivers play. Add phones by scanning the TV's code; computer drivers keep the town at four vehicles.

**With the glasses:** WebXR needs https, so start with `npm start -- --https` and open the https address the TV's lobby shows in the glasses' browser. Join with the code, tap **These are the glasses**, and when the game starts pinch **Enter AR** (it falls back to VR). The game asks for hand tracking and needs it: palms and index fingertips are the whole input. Stand somewhere with two metres clear in every direction.

**Sandbox** (the real rules and scenes in one page, no room):

```sh
npx vite --config packages/games/tiny-town-tantrum/dev/vite.config.mjs --host 127.0.0.1 --port 4441
# http://127.0.0.1:4441/?view=stage&phones=3      view=headset|tv|phone|stage; more options at the top of dev/sandbox.tsx
```

## Roster

The glasses plus 0–8 phones (`players: 1–9`). The glasses are a device seat; people are the phone seats and take turns wearing them. Alone, the glasses' seat is the only person and four computer drivers fill the town. With one to four people, computer drivers top the town up to four vehicles. With eight people there are seven vehicles and no computers. Larger rooms are not supported.

## Tests and tools

```sh
node --import tsx --test packages/games/tiny-town-tantrum/tests/*.test.ts    # gestures, rules, and the fullest room over real sockets
node --import tsx packages/games/tiny-town-tantrum/tools/balance.ts           # scripted giant vs computer drivers: who wins, and when
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/games/tiny-town-tantrum/tools/qa-room.mjs --port 4441 --mode solo   # or pass, phones, full
```

- `tools/drive.mjs`: drives seats for scripts. The giant through `window.__tttGiant` on a stand-in headset page (`auto(on)`, `play(moves)`, and where each in-world button is on screen); a phone through its own stick, steered by the computer driver's brain using what `window.__tttPhone` exposes (the public view and the camera's heading).
- `tools/qa-room.mjs`: a real browser room in real time. The modes that play turns need a machine that can render the stand-in headset at five frames a second or better (see below); `pass` does not.
- `tools/demo.mjs`: the scenario for `packages/party-xr/tools/record-demo.mjs`: a real isolated room on a stepped clock. It records the demo and can then play the rest of the evening on the same clock (passes, finale, results, Play again, second round); `TTT_TAIL=0` stops after the recorded part, which is how the delivered take was made.
- `tools/compose.mjs`: lays the recorded panes out as one captioned 1920×1080 video and cuts the stills.
- `tools/build-assets.py`: models every asset in Blender. See `public/games/tiny-town-tantrum/CREDITS.md`.

## What was tested

Everything below ran on 2026-12-04 on the development box: headless Chromium with software WebGL, no GPU, no XR hardware, phones as emulated mobile viewports, and a machine shared with three other agents (load average 25–50 throughout).

**Rules and gestures** (`tests/`, 32 tests, all pass):

- `gesture.test.ts` (10): a hand that rests, hovers or drifts does nothing; one slam per fall, at roof height too, and only after a lift; a closed hand must come down hard; a swat needs speed near the ground; a tracking gap or an impossible jump judges nothing; a headset reporting five times a second still slams and swats; pinch and release carry the fingertip and the hand's velocity; stale or repeated stamps are ignored.
- `rules.test.ts` (21): validation; one person alone; computer drivers topping up and leaving; the turn waiting for the glasses and for Start; every verb and its recovery (flatten, squash, near miss, swat, parachute, pinch, carry, throw, wriggle, a lost hand's grip); the ray's sting and shelter; driving, walls and boost; the stare; shops, stock and pumping; zaps, limp hands and the town's win; the clock and the tantrum's win; rotation, finale and a rematch; a giant who walks off; late, stale and clock-skewed poses; eight people with every view JSON-safe through a whole turn.
- `room.test.ts` (1): the advertised maximum over real sockets through the platform's room server on a fake clock: a TV, the glasses and eight phones. Start is refused without glasses and to anyone but the giant; a stick drives a vehicle; a stamped slam squashes it and the resting palm does nothing more; the glasses coming off pause the turn; the clock runs out; the glasses go round all eight; the platform receives the result.

**Shared code**: party-xr's tests (12 pass) and `npm run test:platform` (138 run: 137 pass, 1 skipped, which is the packaged Mac app test). `tsc --noEmit` over this game's `src`, `tests`, `tools` and `dev`, and `oxlint` over this folder: both clean. The whole repository's `npm run typecheck` also exits clean, with the other prototypes' work in progress in the tree.

**Real rooms in real browsers** (`tools/qa-room.mjs` against an isolated build on 127.0.0.1, in real time; screenshots, reports and run logs in `output/xr-prototypes/tiny-town-tantrum/qa-<mode>/`):

- `solo`: passed twice. The TV creates the room and sets 60-second turns through the host's settings sheet; the stand-in glasses claim the headset seat; turn 1 starts from the in-world **I have room: start** button, turn 2 from the solo half-minute timer; four computer drivers win both turns by zapping; final standings; the platform's results screen; **Play again**; a second round reaches its first turn. No page errors, no layout overflow on the TV. The stand-in rendered at 1 to 1.5 frames a second there, so the giant's scripted hands did nothing in real time (the script reports that as a warning, not a failure).
- `phones` (two people, 120-second turns): no single run got through every step on this machine; between them the runs covered all but one. Seen in real browsers: two phones join (390×844 upright, 740×360 on its side) and ready up; the turn length set through the host's sheet; turn 1 started from the giant's own phone (**Start my turn**); the other person driving through the real stick; phone and TV layout checks clean mid-turn; the glasses coming off mid-turn stopping the clock (held at 1:12) and going back on resuming it; the driving phone reloading and getting its seat back; the TV reloading and coming back on the town; the glasses passing to the other person and turn 2 starting from the in-world button; final standings; the platform's results on all four screens ("Sam wins! Sam 112 Bo 102"). The one step no `phones` run reached is the in-round **Play again**: the starved phone page never landed the press inside the twenty seconds the final scores stay up. The `pass` run below covers that button. Most other attempts died early, when pages starved by other jobs on the machine lost their sockets. Page reloads took about two minutes each, so the reloaded phone came back after its turn had ended and the stick returning mid-turn was not seen. One run stopped with "Loading timed out for Bo": a phone needed longer than the platform's default 20 seconds to load its scene, and the manifest now allows 45, as the sibling XR games do.
- `pass` (one person on a phone, who passes every turn, so nothing depends on frame rate): passed. **Skip my turn** twice from the phone, final scores, **Play again** on the phone starting another evening inside the round (scores cleared, "Turn 1 of 2" again), two more passes, the platform's results screen, the host's **Play again**, and a second round reaching its first turn. No page errors, no overflow on the phone or the TV. Run three times, the last on a build of the tree as delivered.
- `full` (eight phones in browsers): tried once, did not get past loading. With ten software-rendered pages loading at once, one phone needed more than the 45-second allowance and the round stopped ("Loading timed out for Ed"), as it should. The advertised maximum is therefore covered over real sockets by `room.test.ts` and by the sandbox layouts below, not by a browser room.

**Emulated WebXR** (`packages/party-xr/tools/emulated-xr.mjs`: a real room whose glasses page is given Meta's emulator runtime, so the real session code runs with no hardware): 19 of 19 checks pass, screenshots and report in `output/xr-prototypes/tiny-town-tantrum/emulated/`. Support detection and the lobby's **These are the glasses**; a refused permission shown as a message; **Enter AR** starting an `immersive-ar` session with hand tracking; two eyes drawn, with the billboard, the Start button and the town in view; the head pose reaching the game and the TV's mirror; a tracked hand's fingertips, ray and pinch; glasses off and on; leaving the session and re-entering. A first attempt on a busier machine failed two checks: the session drew one frame in two seconds and the page's scene was rebuilt mid-session, which is what the shell does when a starved page's socket drops and reconnects (see the last item under [What is not verified](#what-is-not-verified)).

**The demo** (`tools/demo.mjs` through `packages/party-xr/tools/record-demo.mjs`): a real isolated room with a TV page, the stand-in glasses and three phone pages, lobby in real time, then every clock stepped one video frame at a time. The delivered take (the seventh) is a giant's whole 90-second turn with two people driving and two computer drivers, the recap, and the glasses passing on: 109 s, 3283 frames, 182 sound effects. The town zaps the giant twice and the tantrum wins on the clock. Its captions are the scenario's, retimed by hand through the free play so each zap, pinch and swat is named as it happens (`captions-as-recorded.json` beside the video is what the scenario wrote). The rest of the evening was not played in that take (`TTT_TAIL=0`); the real-time runs above cover it. The recorded panes and sound are kept beside the video (`raw.mp4.frames/`, 880 MB, safe to delete), so `tools/compose.mjs` can cut it again with other captions in minutes instead of recording for two and a half hours. Recording found two real bugs, both fixed and covered by tests: a headset clock a few milliseconds ahead of the server's turned an ordinary slam into a 2 m/s sideways swat (stamps were clamped one by one; they now share one offset), and a 60-second turn could not be won by the town (the ray's appetite now scales with the turn length).

**Sandbox** (`dev/`, the real rules and scenes in one page): phone layout upright and on its side, the between-turns card, the squashed and picked-up camera, the TV's recap and finale cards. Then the advertised maximum: eight people with the longest names the platform allows (16 characters, two of them all M and all W), on the TV, a 320×568 upright phone and a 568×245 sideways phone (what a phone on its side keeps once the shell's bar is drawn), each through a live turn, the recap, the handoff and the final scores, checked for sideways overflow, cards cut off by the screen, text sticking out of a card and the button's label. Screenshots and the report are in `output/xr-prototypes/tiny-town-tantrum/sandbox-max-roster/`. That pass found three flaws, all fixed: **Wriggle!** was a few pixels too wide for its button on the narrowest phone; eight final scores were taller than a sideways phone and hid the heading and the winner's row (two columns there now); and a 16-letter name without a space pushed the TV's final-scores card apart (names wrap inside cards now). What is left by design: the TV's scoreboard shortens an all-M name with an ellipsis, and the sideways final scores scroll by a few pixels when such a name wraps.

**Balance** (`tools/balance.ts`): the numbers in DESIGN.md, script against script.

## What is not verified

- **Real glasses, real hands, any of it.** No WebXR device has run this. The gesture thresholds (`HAND` in `src/model.ts`) are guesses made forgiving; they may fire too easily or not enough, and the pinch may be hard to land on a 3 cm car. Tracked palms may jitter enough to trip a swat while hovering low.
- **Hands at the edge of the cameras.** Reaching the far corners or the near edge may put hands outside the tracked volume. A lost hand is treated leniently (it keeps its grip for 0.7 s, then drops), but how often it happens is unknown.
- **Field of view.** On narrow glasses the town will not fit in view at this size and distance. The arrow cue covers the most dangerous battery; whether that is enough, or the town should be smaller or further away, needs a headset.
- **Table height and reach.** The placement numbers are from arithmetic, not from a body.
- **AR see-through.** Whether the opaque town reads well over a real room, and whether hiding the gloves there is right.
- **Frame rate in stereo** on a standalone headset. The scene is a few dozen draw calls and one 790 KB model, measured only in software rendering on a desktop.
- **Latency over real Wi-Fi.** The policy is implemented and unit tested; it has not been felt.
- **Fun.** Balance is tuned script against script (`tools/balance.ts`).
- **Physical phones.** Phone views were checked in emulated mobile viewports only.
- **A dropped connection while wearing.** The shell rebuilds a game's scene when its socket reconnects (`apps/party-client/src/round-runtime.tsx`). For the glasses that ends the immersive session, so a Wi-Fi drop long enough to close the socket should put the wearer back on the 2D page to pinch **Enter AR** again; the turn pauses while no pose arrives. This is platform behaviour shared by every XR game here, seen only as a side effect of a starved headless page, never on a headset.
