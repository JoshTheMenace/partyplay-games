# Bad Advice

A shared-display XR party game for **one headset and up to 63 phones**. The TV watches a toy inventor through the workshop camera and a live first-person inset. Phones receive private instructions, send flags and predict the final accusation. See [DESIGN.md](DESIGN.md) for the machines, clues, scoring and rematch rules.

## Play

Use the normal Partyplay room from a TV or host browser. Decide who wears the glasses before you start: that person joins on the glasses under their own name and chooses **This device is the glasses**. They wear them for the whole game, score with everyone else, and nobody on a phone is ever offered a turn in them. Use **Stand-in headset (no XR)** for mouse or touch. Phones can ready before the glasses arrive. A glasses-only room is supported through the same shared-display flow.

Real glasses require the secure room URL and a compatible immersive browser. See [XR setup](../../../../docs/party-platform/XR.md). Choose the workshop in VR or the bench in your room in AR. Face a clear space, stay in place and pinch to start. Point at a part or numbered plate, pinch for a second and release. In the stand-in, aim with the pointer and hold a click, then right-drag to look around.

A pinch locks onto one part or adviser. The label and highlight follow that choice if your hand drifts. Release before the bar fills to cancel, then pinch the new target. If you turn away from the bench, the yellow arrow points left or right to guide you back.

The TV plays a soft, syncopated march while the advisors speak. It pauses for the contraption and picks up speed for the accusation. The sound switch controls music and effects together.

## Implementation and tuning

- `src/server.ts` owns the turns, crews, scoring, reliable actions and presence changes. `src/deck.server.ts` builds the seeded deal. `src/bot.ts` paces computer speech and flags. These modules stay out of the browser entry.
- `src/model.ts` holds the shared action types, hand geometry, clock and pay table. `src/show.ts` formats public captions and the standings. `TIME` controls the introduction, payoff animations, second-pick minimum, prediction window, accusation and reveal beats. `HOLD` controls the 1 s hold, 800 ms accusation, optional 20 cm pull and release decay.
- `src/manifest.ts` uses all 64 room seats, with one reserved for the glasses, and caches only roster, crew mapping and adviser IDs by revision. Simulation runs at 30 Hz, snapshots at 20 Hz. `length` accepts `quick`, `party` and `tour`: one, two or three turns for the same wearer. `rounds` accepts 2, 3 or 4. `pace` accepts 20, 30 or 45 seconds. `xr` accepts `vr` or `ar`. Defaults are Party, three machines, 30 seconds, VR.
- `src/client.tsx` lazy-loads `scene.tsx` only for the TV and glasses. `src/phone.tsx` provides a 2D private instrument. `src/hud.tsx` owns public captions and the full score table. `src/wearer.ts` draws the immersive tutorial, scanner, grip feedback and rematch control through the XR UI.
- `src/render` builds the original geometry, character, props and effects procedurally. Static mounts share one mesh per row. Instanced contact shadows add one draw per eye. The TV camera in `src/render/framing.ts` clears the scientist’s hair during play and faces the cards during accusation. `PREVIEW` sets the initial stand-in pitch and field of view. Changing a machine disposes the prior geometry. The TV alone builds the scientist. The lobby’s **Use lighter 3D graphics** option applies to this screen on the next game load. `src/audio.ts` uses shared oscillator and noise recipes. The only illustrated asset is `/games/bad-advice/cover.webp` from the [XR artwork](../../../public/games/XR-ART.md) collection.

Keep the one-second hold usable for a stationary ray when changing pull distances. Adjust `GRAB` and the bench plate geometry together. Check the first and last of six choices from each hand. Avoid widening the scanner into ordinary part targets. Tune roles with `PAY` and `worth`. Re-run the full-room, prediction and recorded-deal tests when changing payouts.

Public snapshots carry the bench, poses, evidence, aggregate flags and a count of predictions. Each crew can see how many teammates have voted and the weight on each choice. Only the leading flag is public. Hidden roles and answers travel only to the appropriate phones. The answer becomes public on the machine result. The liar list enters the public recap for its staged flips. The headset and TV receive no secret. A draft stores only its selected number under the room round, player, turn, machine and step. Submitted actions are checked against the current turn and step.

## Validation from the platform root

```sh
node --import tsx --test packages/games/bad-advice/tests/*.test.ts
node_modules/.bin/oxlint --no-ignore game-modules/packages/games/bad-advice
```

The suite includes real loopback rooms with seven, 32 and 63 phone sockets (one of them with a phone that joins before the glasses), secrecy comparisons, generated clues, hit targets, score ties, reconnects, a fixed deal, React server rendering and Three object lifecycles. The scene test uses stubbed canvas paint and the real scene tree. Its six-part, 63-phone run reached 48 visible draw objects and 39,918 triangles per eye before frustum culling, excluding the headset HUD. It cannot measure GPU time, actual text legibility, hand tracking or comfort.

Use the coordinated isolated build and browser owner described in the platform handbook. For a build named `astra` served on port 4462, run one mode at a time.

```sh
node --import tsx packages/games/bad-advice/tools/qa-room.mjs --port 4462 --mode full --out output/astra-xr/bad-advice/qa-full
```

| Mode | Coverage |
| --- | --- |
| `full` | One quick turn, four machines, 63 phones with maximum-length names, two browser phones and 61 socket seats, six choices across phone sizes, 378 accepted flags, 63 predictions, accusation, scores and replay |
| `crew32` | Same flow with 32 phones, 192 flags and 32 predictions |
| `phones` | Two browser phones that join before the glasses and advise for both turns, in-world starts, pause and resume, flags, predictions, results and replay |
| `one` | One browser phone advising beside two computers |
| `solo` | Two headset-only turns with computer advice, a timeout and an accusation |

Every mode checks that the wearer is the glasses player on every turn and that no phone is shown a start or skip control.

`--out` wins over `XR_OUT`. Without either, the harness writes to `output/astra-xr/bad-advice/qa-<mode>`. Inspect the screenshots beside `report.json`. `window.__ba` exposes each page’s incoming view for inspection. `window.__baWearer` locates Start, Scan, targets and accusation cards for stand-in input. The report records the requested and hovered choices, sampled and rendered frames, and time left. Still captures run alongside input. Advisers submit predictions during the final result. The phone becomes read-only when the inventor can point at a card. `window.__baMetrics` reports renderer samples for the TV and glasses. The dev-only sandbox lives in `dev/` and supports `?view=phone&phones=63&rounds=4&skip=3&as=liar&to=advice&kind=hives&hold=1`. Its scripted room never enters the game entry.

## Recording

The scenario and the earlier recordings predate the one-wearer change of 2026-12-14: `tools/demo.mjs` still passes the glasses between phone players and needs rewriting before the next capture.

The recorder owner can capture the real stepped room with two phone pages at 20–30 fps. Use matching frame rates for capture and composition.

```sh
export XR_OUT=output/astra-xr/bad-advice
node --import tsx packages/party-xr/tools/record-demo.mjs \
  --build astra --scenario packages/games/bad-advice/tools/demo.mjs \
  --port 4464 --fps 24 --max-seconds 105 --keep-frames --out "$XR_OUT/raw.mp4"
node packages/games/bad-advice/tools/compose.mjs --fps 24 --phone-every 2 \
  --stills 3:ready,13:advice,28:scan,44:flags,58:accuse,64:reveal
```

Seed 1708 puts Leo in the glasses and Bo in the liar role. Sam and Bo both act through the phone UI. Priya participates over the room socket. The sequence uses levers, hives and plants, two mistakes, a scan, an accusation and the reveal. It then verifies platform results and replay off camera. `BA_TRIAL=1` gives a short opening check. `BA_TAIL=0` stops after the recorded turn. Check `demo-report.json` for accepted actions and errors. Browser and stand-in evidence is separate from tests on a real headset.
