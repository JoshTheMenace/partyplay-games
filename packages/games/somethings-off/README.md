# Something's Off

Prototype (2026-12-05). A memory game turned into sabotage. One person wears XR glasses and gets 20 seconds to memorise a cabinet of 27 curiosities standing in an arc around them. The lights go out and every phone secretly changes one thing: flips it, shrinks it, repaints it, gives it googly eyes, swaps it. Lights on: the wearer hunts, pointing at what changed and pinching to accuse it, while the phones rattle innocent things as bait. Then every change is replayed with its culprit's name on it.

Design, rules, who is told what, and how the cabinet sits in AR: [DESIGN.md](DESIGN.md). Shared XR pieces (seats, turns, the stand-in headset, the mirror, in-world UI): [party-xr](../../party-xr/README.md).

Status: playable from join to results in a normal build, catalogued as **in progress**. **Never tried on real glasses or with real hands**: there is no XR hardware on the development machine. See [What is not verified](#what-is-not-verified).

Demo: `output/xr-prototypes/somethings-off/demo.mp4`, stills in `output/xr-prototypes/somethings-off/shots/` (platform repository, not committed).

## How a turn plays

1. The TV names the wearer. They put the glasses on; the cabinet appears round them behind striped blinds, set to their own height and facing the way they face. They pinch **Start** (any pinch will do, or **Start my turn** on their own phone; it starts by itself after 30 seconds).
2. **Study, 20 seconds.** The blinds go up. Pointing at a thing shows its name. Meanwhile every other phone taps one thing in its own 3D view of the room and chooses what to do to it: Replace or Flip (worth 1 if it survives), Grow, Shrink or Face (2), Repaint or Swap (3). Two phones cannot take the same thing.
3. **Dark.** Blinds down, lights out (in see-through glasses only the blinds). The changes are made one at a time and each kind makes its own noise, so the wearer learns "a clunk, a splat, a boop" but not where.
4. **Hunt, 45 seconds** (30 or 60 in Settings). The wearer points and pinches. Right: the change's value is theirs. Wrong: a point and 4 seconds gone, and every phone gets a point. Each phone has three rattles: bait on an innocent thing (2 more if the wearer accuses it within 8 seconds) or a dare on its own change (1 more if it still survives). A phone whose change is being stared at goes red.
5. **Reveal.** The cabinet goes back to how it was, then each change happens again with its culprit's name: who did it, whether it got away, and how long the wearer looked straight at it. Then the sums.
6. The glasses pass on. Everyone wears them once (twice in Settings; someone playing alone always gets two turns), then final scores (any phone can start a rematch from there) and the platform's results screen.

## Trying it

All commands run from the platform root.

**With no glasses at all** (one computer is enough):

```sh
npm start                       # or an isolated build: npm run build:isolated -- my-run && HOST=127.0.0.1 npm run serve:isolated -- my-run 4450
```

Open the printed address, choose **Something's Off** and **Play on this screen**: that window is the TV. In a second window open the same address, **Join with a code**, name it, open **This device is the glasses** and choose **Stand-in headset (no XR)**. Press **Start game** on the TV. In the stand-in window the mouse is the pointing hand and a click is a pinch; right-drag or the arrow keys turn the head. With no phones, three computer meddlers do the meddling. To meddle yourself, join from a third window (a phone-sized one) and press **I'm on a phone · Ready**: you and the stand-in then take turns with the glasses.

**With the glasses:** WebXR needs https, so start with `npm start -- --https` and open the https address the TV's lobby shows in the glasses' browser. Join with the code, tap **These are the glasses**, and when the game starts pinch **Enter VR** (or **Enter AR** if Settings say "Your own room"; each falls back to the other). Hand tracking is asked for; without it the ray is the gaze. Stand anywhere with room to turn: nothing needs walking to.

**Sandbox** (the real rules and scenes in one page, no room):

```sh
npx vite --config packages/games/somethings-off/dev/vite.config.mjs --host 127.0.0.1 --port 4451 --strictPort
# http://127.0.0.1:4451/?view=stage&phones=3      view=headset|tv|phone|stage; more options at the top of dev/sandbox.tsx
```

## Roster

The glasses plus 0–8 phones (`players: 1–9`). The glasses are a device seat; people are the phone seats and take turns wearing them. Alone, the glasses' seat is the only person and three computer meddlers change things. With one to three people, computer meddlers top the meddlers up to three. With eight people seven things change every turn and there are no computers. Larger rooms are not supported.

## Tests and tools

```sh
node --import tsx --test packages/games/somethings-off/tests/*.test.ts    # rules, who is told what, and the fullest room over real sockets
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/games/somethings-off/tools/qa-room.mjs --port 4450 --mode solo   # or pass, phones, full
```

- `tests/rules.test.ts`: the deal, every kind of change, a turn's shape and length, choosing, the dark, the hunt, rattles, stares, pauses, solo, one phone, eight phones, skipping, settings.
- `tests/secrets.test.ts`: fails if a secret reaches the wearer's device. Two rooms that differ only in who did what, or only in which thing changed, must send the glasses byte-identical views; the glasses' seat and the wearer's own phone get no private view; the TV gets one only when the wearer cannot see it.
- `tests/room.test.ts`: a TV, the glasses and eight phones over real sockets through the platform's room server, checking every snapshot each of them is sent.
- `tools/drive.mjs`: drives seats for scripts: the stand-in headset as a person (eased head turns, the ray brought onto a thing, a pinch), a phone tapped where it drew a thing, and a person with no browser.
- `tools/qa-room.mjs`: a real browser room in real time (`solo`, `pass`, `phones`, `full`). Pointing and baiting need a machine that draws the stand-in at five frames a second or better; below that the steps it could not fit into a hunt are reported as warnings.
- `tools/demo.mjs`: the scenario for `packages/party-xr/tools/record-demo.mjs`: a real isolated room on a stepped clock. It records the demo and then plays the rest of the evening on the same clock (`SO_TAIL=0` stops after the recorded part).
- `tools/compose.mjs`: lays the recorded panes out as one captioned 1920×1080 video and cuts the stills (`--stills 3:ready,17:study`).

No asset files: every model, texture and sound is made in code (`src/render/things.ts`, `src/render/room.ts`, `src/audio.ts`).

## What was tested

2026-12-05, on the development machine: Linux, no XR hardware, no physical phones. Every browser was headless Chromium drawing with software WebGL, and every phone an emulated one. Every browser run below used the isolated build `so-c`, served on 127.0.0.1. One type annotation and the QA tools changed after it was built; a rebuild of the final source (`so-d`) was compared with it file by file and is identical.

**Automated**

| Check | Result |
| --- | --- |
| `node --import tsx --test packages/games/somethings-off/tests/*.test.ts` | 21 of 21 pass: 16 rules, 4 secrets, 1 room on real sockets (a TV, the glasses, eight phones) |
| `node --import tsx --test packages/party-xr/tests/*.test.ts` | 12 of 12 pass |
| `npm run test:platform` | 139 pass, 0 fail, 1 skipped (it needs a packaged Mac app) |
| `npx tsc --noEmit` (the whole project) | clean |
| `npx oxlint game-modules/packages/games/somethings-off` | clean |

**Real isolated rooms**

- **The demo take, on a stepped clock** (`packages/party-xr/tools/record-demo.mjs` with `tools/demo.mjs`, port 4452). A TV at 1280×720, the stand-in glasses, two phone pages and a third person on a bare socket. The host's settings sheet (hunt 30 s, this TV "always"), join, mark the glasses, ready up. Turn 1 passed. Turn 2 played by the stand-in, moved like a person: two phones chose through their own 3D views (a flip, a repaint) and a computer meddler made the third change; the dark; a baited wrong accusation; one change found by pointing and pinching; a long look at an unfound one, which turned that phone red; the reveal; the sums. Turn 3 passed, final scores, the platform's results, **Play again**, and a second round as far as its first hand-on with every score at zero. At each stage the script read what the glasses' page had been sent: never a secret. The video is turn 2.
- **Alone, in real time** (`tools/qa-room.mjs --mode solo`, port 4450). One person as the stand-in and three computer meddlers: two turns, final scores, results, Play again, a second round. Neither the glasses nor the TV held a secret at ready, study, dark or hunt (a stand-in is not VR, so "auto" keeps the TV in the dark too). The stand-in drew 2 to 5 frames a second, so nothing was accused and all six changes survived.
- **Two phones, in real time** (`--mode phones`, port 4450). Join, settings, two turns in rotation (one started from the wearer's phone, one by a pinch), a phone choosing in each, final scores, results ("Bo wins!"), Play again, a second round. In turn 1 the wearer found a phone's change by pointing and pinching at 3.5 frames a second. Three warnings, all the machine's speed: both baits ran out of hunt, and turn 2's pointing never reached its target at 2.9 frames a second. The secrets held throughout: glasses and TV none, the wearer's phone none, the meddler's phone all. The first attempt at this run stopped in the script's bait step after the hunt had ended; the script now reports that as a warning.
- **Skipping every turn, in real time** (`--mode pass`, port 4450). One phone: two turns passed, final scores, a rematch started from the final scores, two more passed, the platform's results, Play again, a second round.
- **Emulated WebXR** (`packages/party-xr/tools/emulated-xr.mjs --port 4454 --https-port 4455 --game somethings-off`; the emulator is IWER's Quest 3, fetched from a CDN when the script runs). 19 of 19 checks on the first run: https and `navigator.xr`, "These are the glasses", a refused permission, entering VR with hand tracking, two eyes drawn, the head pose into the game and on to the TV, a pinch as the select, glasses off and on, leaving and re-entering, no page errors.

Each real-time run also checked the TV at 1280×720 (and a phone at 390×844 or 844×390) for sideways scroll and clipped text at every stage: none.

**Layouts, looked at one by one** (the sandbox running the real rules with its clock held)

- The TV with eight people and 16-character names, at 1280×720 and 1920×1080: ready, study, dark, hunt, reveal, sums, final scores.
- Phones at 320×568, 568×320, 390×844 and 844×390 with two people, and at 320×568 and 568×320 with eight: study, choosing, chosen, hunt, rattling, reveal, sums, final scores.
- The glasses (the stand-in at 1280×720): reveal, sums, final scores.

**The fullest room** was not run in browsers: nine 3D pages are more than this machine can draw. It is covered by `tests/room.test.ts` (real sockets through the platform's room server, every snapshot checked for each recipient) and by the eight-person layouts above.

**The demo video** was watched from start to finish as one frame every two seconds, and at full size at eight moments.

## What is not verified

- **Anything on real glasses or with real hands.** Standing comfort, whether 27 things read from 1.45 m through real optics, the 8° of pointing forgiveness with real hand tracking, the arrow at the edge of view, the noises through a headset's speakers.
- **AR.** No see-through session was ever started, real or emulated: the emulated check enters VR, the default. Leaving the shop out, how the cabinet sits in a real room and the blinds standing in for the dark have not been seen. What the TV is told in AR is covered by `tests/secrets.test.ts`, and by the stand-in runs, where the TV was sent no secret.
- **Physical phones.** Touch, the 3D view's frame rate and the buzz are untried on a real device.
- **A hunt at real speed.** A whole hunt (bait, a wrong accusation, a find, a stare) was only driven on the stepped clock. In real time one find landed at 3.5 frames a second and no bait did. Nobody has played a turn by hand.
- **More than two phone pages in a browser room.** Three people at most (two pages and a socket); eight only over sockets and in layouts.
- **In a browser:** hunts of 45 and 60 seconds (every browser run set 30), two turns each, the TV's "never" setting, computer meddlers switched off, a phone dropping out and coming back. Taking the glasses off mid-hunt is in the rules tests but was not reached in a browser.
- **Sound, by ear.** The effects are synthesized and the video's soundtrack is rebuilt from the log of effects played; nobody has listened to either.
- **Tuning.** Twenty seconds, 27 things, what each change is worth, the 4-second penalty and the computer meddlers' habits have never met a player.
