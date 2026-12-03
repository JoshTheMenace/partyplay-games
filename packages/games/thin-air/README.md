# Thin Air

Prototype (2026-12-02). One person wears XR glasses and draws a secret word in mid-air with a pinch. Everyone else races to guess it on their phones. The TV shows the drawing grow. Design and module map: [DESIGN.md](DESIGN.md). Shared XR pieces (seats, turns, the stand-in headset, the mirror, in-world UI): [party-xr](../../party-xr/README.md).

Status: playable from join to results in a normal build, catalogued as **in progress**. Never tried on real glasses: there is no XR hardware on the development machine. See [What is not verified](#what-is-not-verified).

## How a turn plays

1. The TV names who wears the glasses. That person puts them on and pinches **I am Mira**, which keeps the previous wearer from seeing the next words.
2. Three words appear in the glasses only: medium, tricky, fiendish (the Words setting swaps in easy, medium, tricky). Pinch one. (If a pinch will not register, the wearer's own phone has a "surprise word" button, and a "pass the glasses on" button.)
3. Pinch and hold to draw; release to stop. The word and the clock float above the drawing space. A glance down finds the palette: six colours, Undo, Clear, Done.
4. Phones type guesses, as many as they like. A wrong guess shows on the TV and drifts past in the glasses. A near miss tells only that player "So close!". A correct guess scores 100–500 by time left, plus 100 for the first.
5. The turn lasts 70 seconds (45 or 90 in Settings), or ends when every guesser has it, or ten seconds after **Done**. Then the reveal, and the wearer scores 150 / 200 / 250 for each person who got it (100 for an easy word).
6. Everyone wears the glasses once (twice in Settings; small rooms play at least three turns). Final standings show in the round, any phone can start a rematch without anyone leaving XR, and then the platform's results screen appears.

Rules worth saying out loud: no letters, no numbers.

## Trying it

All commands run from the platform root.

**With no glasses at all** (one computer is enough):

```sh
npm start                       # or an isolated build: npm run build:isolated -- my-run && HOST=127.0.0.1 npm run serve:isolated -- my-run 4441
```

Open the printed address, choose **Thin Air** and **Play on this screen**: that window is the TV. In a second window open the same address, **Join with a code**, name it, open **This device is the glasses** and choose **Stand-in headset (no XR)**. Press **Start game** on the TV. In the stand-in window the mouse is the hand: move to aim, hold the left button to draw, right-drag or the arrow keys to look around (look down for the palette). With nobody on a phone, three computer guessers play. Add phones by scanning the TV's code; with one or two people, computer guessers top the room up to three guessers.

**With the glasses:** WebXR needs https, so start with `npm start -- --https` and open the https address the TV's lobby shows in the glasses' browser. Join with the code, tap **These are the glasses**, and when the game starts pinch **Enter AR**. The game asks for hand tracking. It draws from the pinch point of thumb and index; without hand joints it draws where the pointing ray (hand, else head gaze) meets an invisible sphere 0.8 m around the head.

**Sandbox** (the real rules and scene in one page, no room; this is also how the demo video is made):

```sh
npx vite --config packages/games/thin-air/dev/vite.config.mjs --host 127.0.0.1 --port 4400
# http://127.0.0.1:4400/?people=2      query options are listed at the top of dev/sandbox.tsx
```

## Roster

The glasses plus 0–8 phones (`players: 1–9`). Tested: rules at 0, 1, 2, 3, 4 and 8 phones; real sockets with the glasses and 3 phones plus a late TV; real browsers solo (glasses and computer guessers) and with 2 phones; layout at 8 phones with 16-character names. Larger rooms are not supported and were not tried.

## Tests and tools

```sh
node --import tsx --test packages/games/thin-air/tests/*.test.ts      # ink, matching, word list, bots, rules (24 tests)
node --import tsx --test tests/thin-air-room.test.ts                   # a turn over real sockets (platform repository)
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/thin-air/tools/qa-room.mjs --port 4441 --mode solo     # or --mode phones
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/thin-air/tools/record-demo.mjs --port 4400              # needs the sandbox running
```

- `tools/drive.mjs`: drives a stand-in headset page (pinch a control, draw strokes, type a guess).
- `tools/shapes.mjs`: scripted line drawings of sixteen simple words and one tricky one (the demo's hot air balloon).
- `tools/qa-room.mjs`: the browser flows above; screenshots and `report.json` go to `output/xr-prototypes/thin-air/qa-<mode>/`.
- `tools/record-demo.mjs`: steps the sandbox's clock one video frame at a time and encodes `output/xr-prototypes/thin-air/demo.mp4` with a synthesized soundtrack.

Scripts read `window.__thinAirTargets()` on the headset page: where each in-world control is on the stand-in's view, and what that seat has been told (its word and choices). It exists only on the headset seat's page.

## What is not verified

Everything below needs real glasses on a real head.

- **Fingertip precision and jitter.** Ink comes from the pinch point through a 35 ms low-pass, 6 mm minimum step and 3 mm simplification. Whether lines look steady or shaky is unknown; `PenFilter` in `src/pen.ts` is the knob.
- **Holding a pinch.** A stroke lasts as long as `select` stays down. If tracking drops the pinch mid-stroke the line breaks into pieces. There is no debounce on release yet.
- **Reach and fatigue.** 70 seconds of drawing at arm's length may be tiring; the palette sits 0.62 m away and low, the word cards 1.5 m away. All untested for comfort and for field of view: on a narrow display the three word cards will not fit in view at once.
- **See-through blending.** Colours are bright and the UI kit drops dark fills on additive displays, but how thin glowing tubes read against a lit room has not been seen.
- **Stereo performance.** The ink is at most six draw calls and about 30,000 triangles; panels add about fifteen more. Frame rate on the glasses is unmeasured. Software WebGL here says nothing about it.
- **Handing over.** The glasses cannot tell whose head they are on. The "I am Mira" pinch covers the words; nothing stops the previous wearer from pinching it.
- **Pinch against the palette.** Buttons take a pinch only while the wearer looks down at them. Whether that feels natural or fussy needs a person.
- **Sound in the headset**, and whether hearing the TV and the glasses play the same chime is annoying.

Also not done: a profanity filter on guesses (they show on the TV), physical phones and native keyboards, more than one language.

## Evidence (2026-12-02)

Under `output/xr-prototypes/thin-air/` in the platform checkout:

- `demo.mp4`: one complete turn on a tricky word, 71 s, 1920×1080, recorded from the sandbox with a stepped clock.
- `qa-solo/`, `qa-phones/`: screenshots and `report.json` of the two browser flows on isolated build `thinair-e` (index hash `d7f52d7c…`): both passed.
- `dev/`: sandbox screenshots, including the TV at eight phones with 16-character names (1280×720 and 1920×1080) and a phone at 390×844 and 320×568.
- `sheets/`, `demo-check/`: contact sheets of the above and frames extracted from the finished video.
