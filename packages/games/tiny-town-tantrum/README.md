# Tiny Town Tantrum

One giant in XR glasses tries to stop a fleet of tiny cars from charging the Tickle Ray three times. Everyone else drives on a phone. The TV follows the giant from across town with a live inset of the wearer's view. See [DESIGN.md](DESIGN.md) for scoring, the simulation, tuning and where to change each part. Shared device support lives in [party-xr](../../party-xr/README.md).

## Play

1. Choose **Tiny Town Tantrum** on the TV. Join the room from one headset browser over HTTPS, claim the glasses seat and enter XR. Whoever joins as the glasses is the giant for the whole game, so decide who that is before you start. Up to 32 people join on phones and all of them drive in every turn. Playing alone in the glasses gives you four computer opponents.
2. Stay in one spot with clear space for both hands. Check your reach before each turn. Recenter or adjust the town's height, then select **I have room · start** in the glasses. A green arrow points toward Start or Play again when it’s out of view. Release the pinch before your first pat. Even solo, play waits for confirmation.
3. **Giant** — Pat the air over cars, swat sideways or pinch low to lift a car and let go to toss it. No need to hit a surface or reach beyond comfort. Aim and pinch high to mark a delayed pat from a distance. An aim ray and select input work without tracked joints. Three quick hits earn a bigger pat. Avoid touching the ray.
4. **Drivers** — Steer relative to your camera or hold **Route** for help. Follow the arrows to a yellow shop and back to the center. They guide you via a crossing when buildings block the way. A star battery counts twice. At a curb steer up to rejoin the streets. Press **Shield** with your other thumb to block a hit while steering. **Safe** means you’re already protected. Use **Boost** to escape and tap **Wriggle** if caught. Pull up to flattened shops to repair them.
5. The town wins on the third zap. The giant wins by running out the clock. Highest total score wins the match. **Play again** during the final standings resets scores and starts another game for the same giant without leaving XR.

For a short game choose **1 turn** and **45 seconds**. The default is three 60-second turns for the giant, and six is the longest. Districts rotate by default. You can pick one district or disable the four-car bot fill when at least one person joins on a phone. If the glasses stay off for a minute before a turn starts, a phone can skip that turn. The same giant has the next one.

If the drivers keep winning early, turn on **Expert drivers** in Game rules. Each zap needs 20% more charge rounded up. At 32 cars and 60 seconds this takes the target from 65 to 78. Boost, Shield and the scoring rules stay the same.

The TV plays a bouncing bass line and a faster final lap for the last ten seconds. The glasses and phones keep their own directional effects.

## Try it on a computer

In the second room window choose **Stand-in headset**. Click the start sign. Click on the town to pat, drag to swat or hold Shift while pressing to lift a car, then release to throw. Use the stand-in's scripted giant to practice on a phone. The keyboard controls for Boost or Wriggle and Shield are Space and Q respectively.

For an isolated build or a dev-only multi-view sandbox, run the matching commands from the platform root.

```sh
npm run build:isolated -- tiny-town-check
HOST=127.0.0.1 npm run serve:isolated -- tiny-town-check 4441

npx vite --config packages/games/tiny-town-tantrum/dev/vite.config.mjs --host 127.0.0.1 --port 4443
# http://127.0.0.1:4443/?view=stage&phones=3
# http://127.0.0.1:4443/?view=tv&phones=32&auto=1&drive=1&extraCharge=1
```

The [model credits](../../../public/games/tiny-town-tantrum/CREDITS.md) document the Blender assets. The catalog uses `cover.webp` from the [XR artwork](../../../public/games/XR-ART.md) collection.

## Verification and recording

The Node suite exercises the real rules, all 96 starting-position and district combinations, the 32-phone room over sockets with maximum-length names, input acceptance, pause, replay, the scripted opening at 20/24/30 fps, headset cues and sight lines through the actual model kit. The browser scripts below use the shared Playwright launcher. Run one room at a time against your isolated server. The recorder starts its own stepped room on a separate port.

```sh
GAME=packages/games/tiny-town-tantrum
export XR_OUT=output/astra-xr/tiny-town-tantrum
node --import tsx --test "$GAME"/tests/*.test.ts
node --import tsx "$GAME/tools/qa-room.mjs" --build tiny-town-check --port 4441 --mode full
node --import tsx packages/party-xr/tools/record-demo.mjs --build tiny-town-check --scenario "$GAME/tools/demo.mjs" --port 4442 --fps 20 --max-seconds 95 --keep-frames --out "$XR_OUT/raw.mp4"
node "$GAME/tools/compose.mjs" --phone-every 1 --stills 3,8,12,23,46
```

- **Room QA** seats the phones before the glasses. It uses `--mode solo` for one person and aim/select, `skip` for a turn the glasses leave waiting and an in-round rematch, `phones` for two human seats, three turns (two played, the last skipped), a pause and a resume, or `full` for 32 phone seats with long names. Full uses two browser phones and 30 socket drivers. It checks Shield during steering with two touches and with Up + Q, then waits for visible standings on every browser phone and the TV. Add `--extra-charge` to check Expert drivers and its target, and `--rejoin` to reload a phone and the TV mid-turn (allow a minute each under software WebGL). Output defaults to `$XR_OUT/qa-<mode>` and accepts `--out <dir>`.
- 2026-12-14: one wearer. `tools/demo.mjs` and the recording below predate that change and still expect a phone player to take the glasses.
- **Recording** drives both phones through their own controls. A socket seat wears the stand-in glasses. `TTT_TRIAL=1` runs a short framing check. `TTT_TAIL=1` adds a platform replay check off camera. Keep the frames for the composer.
- **Inspection** uses `window.__tttView` for the public room state and `window.__tttMetrics` for the scene. The phone exposes `__tttPhone.camera` with yaw, projected car x/y fractions and inward alignment. The glasses page exposes `__tttStart()`, which does what pinching the in-world Start or Play again button does. The stand-in also exposes `__tttGiant` with button targets and scripted hands, and the sandbox exposes `__room`.
- **Hardware checks remain open.** Use actual glasses and phones to judge tracking, reach, narrow-field legibility, frame timing, comfort, sound and haptics. Scripted drivers and stand-in poses measure repeatability and cannot establish human balance.
