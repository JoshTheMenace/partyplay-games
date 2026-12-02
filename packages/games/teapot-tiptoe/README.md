# Teapot Tiptoe

A hide-and-seek prototype for XR glasses and phones. One person wears the glasses and hunts a dollhouse parlour on the floor. Everyone else is a mouse on a phone: carry crumbs, disguise as a teapot, freeze when the seeker's gaze lands on you. The TV mirrors what the seeker sees. Everyone takes a turn with the glasses.

**Status: prototype. It has never run on real glasses.** Everything below was checked with a stand-in headset (an ordinary browser page playing the wearer's seat) and emulated phones on a machine with software WebGL. Rules and design: [DESIGN.md](DESIGN.md). Shared XR pieces: [party-xr](../../party-xr/README.md).

## Try it

From the platform root. The game is in the normal catalogue, marked in progress.

**With no glasses, on one computer:**

1. `npm start`, open the printed address, choose **Teapot Tiptoe**, **Play on this screen**. This window is the TV.
2. Open the same address in a second window, **Join with a code**, type a name, open **This device is the glasses** and choose **Stand-in headset (no XR)**.
3. On the TV press **Start game**. In the stand-in window: move the mouse over the floor and click to put the parlour down, then click **Start**.
4. Hunt. Right-drag or the arrow keys turn the head (the pool of light follows it). W A S D step around, R and F stand up and duck. Move the mouse over a suspect until it is ringed and click to poke it.

Three computer mice hide. To be a mouse yourself, join from a phone and tap **I'm on a phone · Ready**.

**With the glasses:** start the server with https (`npm start -- --https`, see the party-xr README), open the https address in the glasses' browser, join with the room code and choose **These are the glasses**. When the game starts, pinch **Enter AR**. Look at the floor and pinch to put the parlour down, then pinch **Start**.

**Settings** (TV, Settings, Game rules): turn length 45, 90 or 120 seconds; how many hiders computer mice fill the room up to (0 to 4).

## Who plays

The glasses are one seat and are a device, not a person. One to eight people join on phones. Each turn the game names who wears the glasses; the rest hide. With fewer than three people hiding, computer mice make up the number. One seat alone (the glasses) plays one turn against three computer mice.

## Develop

```sh
node --import tsx --test packages/games/teapot-tiptoe/tests/*.test.ts      # rules (14) and one real-socket room test
npx vite --config packages/games/teapot-tiptoe/dev/vite.config.mjs --port 4425 --host 127.0.0.1
#   /?view=headset | tv | phone      the real rules and views in one page, no room server (dev/sandbox.tsx)
#   /demo.html                       the recorder's stage: four views of one room on a manual clock
```

Browser acceptance on a served build, and the demo video (Playwright is not a dependency; point `PLAYWRIGHT_CORE` at it):

```sh
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/teapot-tiptoe/tools/qa-flow.mjs --port 4421 --phones 2 --out output/xr-prototypes/teapot-tiptoe/qa-two
npx vite build --config packages/games/teapot-tiptoe/dev/vite.config.mjs --outDir /tmp/teapot-stage --emptyOutDir && cp -r public/fonts /tmp/teapot-stage/
npx vite preview --config packages/games/teapot-tiptoe/dev/vite.config.mjs --outDir /tmp/teapot-stage --port 4425 --host 127.0.0.1 --strictPort &
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs --port 4425 --out output/xr-prototypes/teapot-tiptoe
```

`window.__teapotTiptoe` on the headset page (`view`, `placed`, `stage`, `project`, `button`) and `window.__teapotTiptoePhone` on a hider's phone (`mouse`, `me`) are read-only peeks for these scripts.

## What is not known without glasses

- **Placing and scale.** The parlour is 1.2 m across and goes where the gaze meets the floor, between 0.9 and 1.6 m away, or on a real surface when the session offers hit testing. Whether that distance, that size and floor-level viewing are comfortable has not been tried. The hit-test and anchor paths have never run.
- **Pinch aim.** A suspect is ringed when it is within about 4° of the pointing ray. Mice and props are 8 to 12 cm; at 1.5 m that is 3° to 5°. Whether a hand ray is steady enough, and whether accidental pinches cost too much time, is untested.
- **See-through blending.** Colours are bright and the room's wash stays up on additive displays (`blend === 'additive'`), but dark details (mouse holes, eyes, piano keys) will vanish and the gaze light may not read at all. Not seen on any optics.
- **Stereo performance.** About 25 draw calls, one spotlight, no shadows, instanced props and mice. Frame rate on a glasses chipset is unmeasured; software WebGL here says nothing about it.
- **Sound.** The TV and the glasses both play each effect; the TV runs about 200 ms behind, which may sound like an echo to the wearer.
- **The gaze as a mechanic.** With a mouse, turning the head is deliberate. With a real head it is constant; 7° and 0.7 seconds are guesses.

## Evidence

`output/xr-prototypes/teapot-tiptoe/` (platform repository):

- `demo.mp4`: one turn, 63 seconds, 1280×720 at 30 fps, no sound. Recorded from the dev stage (`dev/demo.html`: the real rules on a manual clock and four real client views), one simulation step per frame. The seeker and the two phone mice are scripted with knowledge of where the mice are. `demo-capture.json` has the event timeline.
- `qa-solo/`, `qa-solo-90/`, `qa-two/`: screenshots and `report.json` from `tools/qa-flow.mjs` on an isolated build of the real server, with a stand-in headset page, a TV page and (in `qa-two`) two phone pages: join, mark the glasses, start, every turn, results, play again.
- `shots/`: the screenshots worth opening first.

Tested rosters: the glasses alone with three computer mice; the glasses with two phones and two computer mice (browser and real sockets); the glasses with three phones and one computer mouse (demo stage); one to eight phones in the rule tests. Nine seats in one real room has not been run.
