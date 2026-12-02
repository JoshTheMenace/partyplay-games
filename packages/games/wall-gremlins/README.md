# Wall Gremlins

An XR prototype for PartyPlay: one of you wears the glasses and hunts for the way out of a maze; everyone else is a gremlin in the walls, dropping fake walls, slime and jump scares from their phones; the TV mirrors what the wearer sees and scores how hard they flinch. Status: in progress, a prototype to try. [DESIGN.md](DESIGN.md) has the rules and the reasons; [party-xr](../../party-xr/README.md) is the foundation it is built on.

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

Host settings (Settings → Game rules): turn length, jump scares on or off, blink or glide, the map on the TV, computer gremlins.

## Check it

```sh
node --import tsx --test packages/games/wall-gremlins/tests/*.test.ts tests/xr-room.test.ts
npm run build:isolated -- my-run && HOST=127.0.0.1 npm run serve:isolated -- my-run 4410 --https
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/wall-gremlins/tools/qa-flow.mjs --port 4410 --phones 2
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/wall-gremlins/tools/qa-flow.mjs --port 4410 --phones 0 --https-port 4411
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/party-xr/tools/emulated-xr.mjs --port 4410 --https-port 4411 --game wall-gremlins
```

The demo video is made with `node --import tsx packages/party-xr/tools/record-demo.mjs --build my-run --scenario packages/games/wall-gremlins/tools/demo.mjs` (on a build that is not being served).

## Limits

Nothing here has been on real glasses: session start, frame rate in stereo, the pinch, how the maze feels at human scale and the flinch thresholds are all unproven. Browser checks used a stand-in headset and an emulated XR device in headless Chromium with software WebGL. More than two real phones has only been played by the rules tests. See DESIGN.md for what is weak.
