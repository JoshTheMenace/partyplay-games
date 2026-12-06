# Teapot Tiptoe

A hide-and-seek prototype for XR glasses and phones. One person wears the glasses and searches a whole dollhouse on the floor: seven rooms, searched from a chair by pulling the house past like a map. Everyone else is a mouse on a phone, seen in third person from above and behind, with the seeker looming over the house as a giant: fetch crumbs, set off the kettle, disguise as a teapot, freeze when the gaze lands on you. The TV mirrors what the seeker's head can see. Everyone takes a turn with the glasses.

**Status: prototype. It has never run on real glasses.** Everything below was checked with a stand-in headset (an ordinary browser page playing the wearer's seat) and emulated phones on a machine with software WebGL. Rules and design: [DESIGN.md](DESIGN.md). Shared XR pieces: [party-xr](../../party-xr/README.md).

## Try it

From the platform root. The game is in the normal catalogue, marked in progress.

**With no glasses, on one computer:**

1. `npm start`, open the printed address, choose **Teapot Tiptoe**, **Play on this screen**. This window is the TV.
2. Open the same address in a second window, **Join with a code**, type a name, open **This device is the glasses** and choose **Stand-in headset (no XR)**.
3. On the TV press **Start game**. In the stand-in window: move the mouse over the floor and click to put the house down, then click **Start**, under the sign that floats past the far side of the house.
4. Hunt. Right-drag or the arrow keys turn the head (the pool of light follows it); W A S D lean and step, R and F stand up and duck. Move the mouse over a suspect until it is ringed and click to poke it. Hold the button on bare floor and drag to slide the house. **Turn** and **Size** are on the sign too.

Four computer mice hide. To be a mouse yourself, join from a phone (or a third window) and tap **I'm on a phone · Ready**: push the stick to run (gently to tiptoe), drag the picture to turn the camera, **Disguise**, **Squeak**, **Map view**.

**With the glasses:** start the server with https (`npm start -- --https`, see the party-xr README), open the https address in the glasses' browser, join with the room code and choose **These are the glasses**. When the game starts, pinch **Enter AR**. Sit down with about 2 m by 2 m of clear floor in front of you, look at the floor and pinch to put the house there, then pinch **Start** under the sign past the far side of the house (the wearer's own phone has a Start button too). Pinch the floor and pull to slide the house; pinch with both hands to turn and resize it; pinch a ringed suspect to poke it.

**Settings** (TV, Settings, Game rules): turn length 45, 90, 120 or 150 seconds (90 by default); how many hiders computer mice fill the house up to (0 to 6, 4 by default).

## Who plays

The glasses are one seat and are a device, not a person. One to ten people join on phones. Each turn the game names who wears the glasses; the rest hide. Computer mice make the hiders up to the chosen number. They are there to be hunted: they score nothing and are not in the results. One seat alone (the glasses) plays one turn against computer mice.

## Develop

```sh
node --import tsx --test packages/games/teapot-tiptoe/tests/*.test.ts      # 21 rule tests and one real-socket room test
npx vite --config packages/games/teapot-tiptoe/dev/vite.config.mjs --port 4425 --host 127.0.0.1
#   /?view=headset | tv | phone      the real rules and views in one page, no room server (options: dev/sandbox.tsx)
```

Browser acceptance and the demo video run a real room from an isolated build (Playwright is not a dependency; point `PLAYWRIGHT_CORE` at it). Both start the party server themselves, bound to 127.0.0.1, on a clock they step (`tools/rig.mjs`), so game time is exact on a slow or busy machine:

```sh
npm run build:isolated -- teapot-tiptoe
export PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules
node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build teapot-tiptoe --phones 2 --seconds 90 --out output/xr-prototypes/teapot-tiptoe/qa-two
node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build teapot-tiptoe --phones 2 --sockets 8 --out output/xr-prototypes/teapot-tiptoe/qa-ten   # the full house
node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs --build teapot-tiptoe --draft       # rehearse the demo's script, no video
node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs --build teapot-tiptoe               # output/xr-prototypes/teapot-tiptoe/demo.mp4
```

`tools/room-bot.ts` is a socket phone for filling a served room by hand (`scripts/qa/room-bots.ts --hook`). `window.__teapotTiptoe` on the headset page (`view`, `placed`, `hold`, `aimed`, `at`, `project`, `button`) and `window.__teapotTiptoePhone` and `window.__teapotTiptoeCamera` on a hider's phone are read-only peeks for these scripts.

## What was tested

On 2026-12-04, on one isolated build of this source, with headless Chromium, software WebGL, a stand-in headset and emulated phones. None of it is a real device, and no people played.

- **Rules.** `tests/` (21 rule tests and one real-socket room test), the party-xr tests and the platform's XR and catalogue tests pass; typecheck and lint are clean for this folder. `npm run test:platform` passed (137, one skipped) on an earlier build of this rework and was not rerun after the last copy and layout fixes.
- **Real rooms on the stepped clock** (`tools/qa-flow.mjs`: join, mark the glasses, every turn, results, Play again). Three runs, each to the end with no dropped socket and no page error from the game:
  - the glasses alone against four computer mice;
  - two phones (844 × 390 and 568 × 320) with three computer mice, the second turn started from the wearer's own phone;
  - ten phones (two pages and eight socket phones): ten turns, then ten rows of results on a 1280 × 720 TV.

  In each, the stand-in slid, resized and turned the house with its one pointer, poked suspects and rattled furniture.
- **The demo video** (`tools/demo.mjs`) was recorded on the same build with three phones.
- **Map fallback.** A phone page with WebGL switched off opened on the flat map and its stick moved the mouse (dev sandbox, on an earlier build of this rework).
- **Emulated WebXR** (`packages/party-xr/tools/emulated-xr.mjs`). Eight steps pass: a secure context, the lobby's glasses button, a refused permission, an AR session with hand tracking, hit-test and anchors, the frame loop, two eyes, and the head pose reaching the game. The ninth expects the glasses to count as worn as soon as the session starts. This game waits until the house has been put down, so the check stopped there both times. Its later steps (a pinch as select, glasses off and on, leaving and re-entering) have not been walked for this game.

Not run: three to nine phones in a browser room; portrait phones in a real room; a 1920 × 1080 TV in a real room; anything with people. Scores in the ten-phone run came from scripts (51 to 76 for the socket phones), so the balance between seeker and hiders is a guess. On a phone the final standings scroll: with ten players the lower rows, which may include your own, start off screen.

On 2026-12-06 the hide went from 10 to 45 seconds and crumbs stopped being pickable during it. After that change the rule tests pass (22) and one two-phone room ran to the end on the stepped clock (two turns, results, Play again). The demo video is older and still shows a 10-second hide; `tools/demo.mjs` was edited for the new rule but not rerun.

## What is not known without glasses

- **Handling the house.** Sliding it with a pinch on the floor, and turning and resizing it with two hands, have never been tried with tracked hands. The maths is tested (`tests/rules.test.ts`, "holding the house") and the slide, **Turn** and **Size** were driven through the stand-in in a real room; the two-handed gesture has only ever run in that test, because the stand-in has one pointer. Whether a pinch on the floor at arm's length tracks steadily, and whether the house swimming under the wearer is comfortable, is unknown.
- **Poke against slide.** A pinch that starts on a ringed suspect can only poke and one that starts on bare floor can only slide. With a jittery hand ray the ring may flicker at the moment of the pinch, and the wearer will get the other one.
- **Size and distance.** The house starts 1.9 m across, placed where the gaze meets the floor. At the two larger sizes it is wider than the clear floor and lies under the wearer's own feet; whether that reads as "a map I am sitting on" or as a mistake is untested, as are the hit-test and anchor paths.
- **Pinch aim.** A suspect is ringed within about 4° of the pointing ray. Props are about 9 cm tall; at the starting size and 1.5 m that is under 2°. Shrinking the house makes aim harder and the gaze pool no wider: the wearer is meant to pull a room close, and whether they will is a guess.
- **See-through blending.** Colours are bright, but on additive displays dark details (mouse holes, eyes, the dust sheet) will thin out and the gaze light may not read at all. Not seen on any optics.
- **Stereo performance.** About 40 draw calls and 30 to 40 thousand triangles, no shadow maps, instanced props and mice. Frame rate on a glasses chipset is unmeasured; software WebGL here says nothing about it. The same is true of the phones' third-person view on a real mid-range phone.
- **Sound.** The TV and the glasses both play each effect; the TV runs about 200 ms behind, which may sound like an echo to the wearer.
- **The gaze as a mechanic.** With a mouse, turning the head is deliberate. With a real head it is constant; 7° and 0.7 seconds are guesses, and so is how well a seated head covers seven rooms in 90 seconds.
