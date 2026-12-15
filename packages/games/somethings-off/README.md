# Something’s Off

One person wears XR glasses. Everyone else meddles on phones while the TV follows the detective. Study 27 exhibits, listen for a few telltale sounds, then catch the changes. A wobbly teapot might be bait. The Royal Duck might have grown wings.

The game supports **one headset and 0–63 phones**. Whoever joins as the glasses is the detective for the whole game and scores like everyone else. Everyone on a phone meddles and can score every turn. Computer meddlers make the number up to three. See [DESIGN.md](DESIGN.md) for scores, controls, privacy and tuning.

## Start a visit

1. Open Something’s Off on the TV. Choose **Play on this screen**.
2. On the glasses, join with the room code using the secure address shown in the lobby. Choose **This device is the glasses** then **XR glasses**. A desktop browser can instead choose **Stand-in headset**.
3. Friends join the same code on their phones and tap **I’m on a phone · Ready**. The host can choose a visit length, exhibition, 30/45/60 second hunt, VR shop or AR passthrough, and computer fill.
4. Start the game. Enter VR or AR on the headset when prompted. Stay in place, seated or standing. The same detective plays every turn, so decide who wears the glasses before you start.

For a short game, set **Visit length** to **One turn** and the hunt to **30 seconds**. The default visit is three turns, about five minutes. The long one is five. **Play again** keeps the same detective.

The TV plays a music-box waltz during study. It falls quiet at lights out so the trick sounds are easy to hear. A faster variation follows during the hunt. The glasses and phones play their own cues.

### Your first turn

- **Detective** · Pinch to start. Look left and right. During the 20-second study, point and pinch an exhibit to mark its entire shelf. You get two marks.
- **Meddlers** · Tap an exhibit and a trick. You can revise until the shutters close. In a larger group your crew votes on a shared trick. For a swap, check both exhibit names before backing the lead. Every voter can earn the survival reward.
- **Lights out** · The sounds and captions tell the detective which tricks happened. Phones get one chance to predict the exact number of catches.
- **Hunt** · Marked shelves show the number of unsolved objects. Raise an open hand for 0.9 seconds or pinch **Scan** to see a broader count. Point at an object and pinch to accuse it. A miss costs four seconds and one point.
- **Rattles** · Each meddler gets two, five seconds apart. **Next rattle** counts down to the second use. Bait on an innocent object lasts eight seconds. Get one point if the detective points at it for 0.4 seconds, or three total if they accuse it. Once per hunt you can rattle your own hidden trick instead for one extra point if it survives.
- **Reveal** · Watch the before and after replay. Check the phone for a breakdown of the score.

For a stand-in, right-drag or use the arrow keys to look around. Aim and click or tap to pinch. The TV displays the outside shot and an inset from the wearer’s viewpoint. No camera feed is sent.

## Development

From the platform checkout, run the focused rules, geometry, projection and room tests.

```sh
node --import tsx --test packages/games/somethings-off/tests/*.test.*
node_modules/.bin/oxlint game-modules/packages/games/somethings-off
```

The socket tests run their own loopback fixture. One seats a phone before the glasses and checks that the glasses seat is the detective for all three turns, scores, and stays the detective after Play again. The other checks every screen in a 64-seat round, acknowledgements, mode changes, privacy, scores and replay. The presentation tests exercise real React output and every model in every paint. The driver test uses the stand-in’s camera and hit testing to aim at both signs and all 27 exhibits with skipped frames. Canvas drawing, display fit and hardware frame time require separate checks.

### Browser QA

Use the platform checkout’s isolated build workflow in `docs/party-platform/3D-READINESS.md` and a single browser owner. For an existing isolated server, run a mode from the platform root.

```sh
export XR_OUT=output/astra-xr/somethings-off
node --import tsx packages/games/somethings-off/tools/qa-room.mjs --port 4450 --mode full
```

| Mode | Coverage |
| --- | --- |
| `solo` | Headset, computer opponents, an accusation using only the two public cabinets |
| `phones` | A phone that joins and readies before the glasses, a second phone, all three turns for the same detective, pause and resume. With `--quick`: one turn, then **Play again** on a phone at the final scores |
| `full` | 63 phones and the glasses with 16-character names, two browser phones plus 61 sockets, five different crew tricks, 63 predictions, 63 decoys, a catch and 64 standings |

All modes check results and the platform’s **Play again** flow, which keeps the same detective. `--quick` selects a single turn for a shorter check. `--out PATH` overrides `$XR_OUT/qa-<mode>`. Set `PLAYWRIGHT_CORE` as documented in [party-xr](../../party-xr/README.md) if needed.

The harness uses real-time room deadlines. The headset marks a shelf while the phones vote. A gesture waits for a new frame and a matching hit on the actual sign or exhibit. The report records target, rendered frame count, time remaining, accepted moves, scene metrics and layout. Inspect the screenshots for readability and animation timing. Check 320×568 and 390×844 phones, landscape, the small TV stage and 1080p.

### Stepped demonstration

```sh
export XR_OUT=output/astra-xr/somethings-off
node --import tsx packages/party-xr/tools/record-demo.mjs \
  --build RUN --scenario packages/games/somethings-off/tools/demo.mjs \
  --fps 24 --max-seconds 100 --keep-frames --out "$XR_OUT/raw.mp4"
node packages/games/somethings-off/tools/compose.mjs --fps 24 --phone-every 2 \
  --stills 3:ready,15:study,27:dark,35:scan,42:catch,63:reveal
```

2026-12-14: `tools/demo.mjs` predates the one-wearer change (it waits for a phone player to wear the glasses) and needs rewriting before it records again. The scenario uses the host settings panel, a stand-in, two phone pages and Mira’s pocket phone on a socket. It records Mira’s whole turn and the final scores. Other wearers pass outside the recording. The same room continues through platform results and into a fresh round. `SO_TRIAL=1` records just the opening. `SO_TAIL=0` skips the post-recording replay. The shared recorder uses a stepped room clock, including for the extra socket.

### Assets and local preview

The game’s hand-built shapes, case textures and sound recipes live in `src/render` and `src/audio.ts`. The phone atlas is a render of these same shapes. Regenerate it when changing a model, palette or index order with `node --import tsx packages/games/somethings-off/tools/curios.mjs`. It needs ffmpeg with WebP support. The [catalog illustration](../../../public/games/XR-ART.md) is served from `/games/somethings-off/cover.webp`.

The separate dev fixture uses `dev/vite.config.mjs`. Query `?view=phone&phones=63&to=hunt` for a large-room hand or `?view=headset&auto=0` to practise. `dev/sandbox.tsx` lists the other options. Only real platform rooms validate joins, preparation, snapshots and replay.

### Evidence limits

2026-12-14: screenshots, reports and videos recorded before this date predate the one-wearer change. They show the glasses passing between phone players, which no longer happens.

The stand-in and emulated phones cannot establish Android XR hand recognition, passthrough readability, stereo frame time, thermal behaviour, physical phone feel or group enjoyment. Validate these in person before claiming hardware readiness. See `docs/party-platform/XR.md` in the platform checkout.
