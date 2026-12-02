# Duck Duck Splat

An XR prototype for the PartyPlay collection. One person wears XR glasses, stands on a ring and dodges with their real head;
everyone else flings pies at them from a phone slingshot; the TV shows what the wearer sees. Design and module map:
[DESIGN.md](DESIGN.md). The shared XR layer it is built on: `packages/party-xr/README.md`.

Status: playable prototype, one arena, one complete loop. Nothing here has run on real glasses (see "Not verified").

## The game

- Everyone takes a 60-second turn in the glasses. Results list people; the glasses are a device.
- Phones: drag back for power, slide to aim, let go. A dotted arc and a ring show where it will land. One item at a time
  from a dealt tray (cream pie, tomato, rubber chicken, water balloon); reload is 2 to 5 seconds depending on the room.
- The wearer: dodge +1, close shave +2, swat with a hand +3, catch the house's golden doughnut +5. A hit is +3 to the
  thrower; a water-balloon splash +1.
- With fewer than three throwers, computer throwers fill in (setting). Alone with the glasses you play the computer.
- Safety: the ring is 0.6 m across the middle to the edge, nothing aims further than 0.7 m from its centre or lower than
  0.8 m, and the best score for a pie is the smallest dodge. The wearer is told to clear a space before every turn.

## Try it

From the platform root. Anything that says 4431 is a port of your choosing.

```sh
npm run build:isolated -- my-run
HOST=127.0.0.1 npm run serve:isolated -- my-run 4431            # add --https for real glasses (https on 4432)
```

**No glasses.** Open `http://127.0.0.1:4431/?game=duck-duck-splat` (the TV), **Add to library**, **Play on this screen**.
In a second window open the join address, enter a name, open **This device is the glasses** and choose **Stand-in
headset (no XR)**. Press **Start game** on the TV. In the stand-in window click to start your turn, hold **A** / **D** to
lean and **F** to duck (let go and you spring back), and sweep the mouse across a pie to swat it. With nobody on a phone,
three computer throwers play against you. Phones join the same address and tap **I'm on a phone · Ready**.

**With glasses.** Serve with `--https` and bind to the LAN (drop `HOST=127.0.0.1`). On the glasses open the https address,
accept the certificate warning, join with the room code and choose **These are the glasses**. When the game starts, the
page shows **Enter AR**; pinch it. Stand where you have room on every side, look where you want the booths, and pinch to
start. The ring is placed under you and stays there for the turn.

## Develop

```sh
node --import tsx --test packages/games/duck-duck-splat/tests/*.test.ts      # rules, and a whole evening over real sockets
npx vite --config packages/games/duck-duck-splat/dev/vite.config.mjs --host 127.0.0.1 --port 4439
```

The second command is the sandbox: the real rules and every screen in one page, no room server. Its parameters are at the
top of `dev/sandbox.tsx`, for example `?role=tv&stage=splat&hold=1`, `?role=phone&people=8&seat=0`, `?role=headset`.

- `tools/qa-flow.mjs`: a TV page, a stand-in headset page and phone pages play a whole evening on a served build through
  the real UI, throwing by touch, and write screenshots and `report.json`.
- `tools/record-demo.mjs`: records the demo video from a static build of the sandbox on a stepped fake clock
  (`dev/demo.ts` is the script; the commands are at the top of the file).
- `tools/room.mjs`: the Playwright helpers both use.

## Verified, and how

Exact counts and the evidence are in `output/xr-prototypes/duck-duck-splat/QA.md` in the platform checkout. In short: unit tests of the rules with a fake clock
(trajectories, hits, close shaves, the latency policy, swats, the balloon, the doughnut, the throw budget, turns, skips,
solo play); a socket-level evening on the platform's room server; and browser runs on an isolated build with a stand-in
headset page, a TV page and phone pages in headless Chromium with software WebGL.

## Not verified (needs real glasses)

- **Head-tracking latency and fairness.** The rules judge a pie against where the head was at the stamped instant and wait
  up to 150 ms for that pose. The policy is tested with simulated delay; the real delay, the real clock error between the
  glasses and the server, and whether a late splat feels fair are unknown.
- **Hands.** A swat is a tracked palm (or index fingertip) moving faster than 0.7 m/s within reach of a pie. Whether the
  glasses report hand joints in the browser, how well a fast hand tracks, and what a swat feels like are unknown. The game
  is complete without hands.
- **Comfort and safety of moving for real.** Sixty seconds of leaning and ducking in a living room has not been tried by a
  person. The ring size, the aim window and the turn length are guesses.
- **See-through blending.** Everything is bright and saturated and the in-world panels drop their dark fills on additive
  displays, but nobody has looked at it through optics. The visor splat covers about 40° of view for four seconds; that
  may be too much or too little on a narrow field of view.
- **Stereo performance.** About 50 draw calls and a few thousand triangles in view, no shadows or render targets. Frame
  rate on a headset chipset is unmeasured; the dev box renders in software.
- **Sound in the headset**, physical phones, and a real room of people.
