# Duck Duck Splat: design

A prototype. One person wears XR glasses and stands on a spot; everyone else flings pies at them from a phone; the TV
shows what the wearer sees. The joke is the wearer: a grown adult ducking and swatting at nothing while the room watches.

Status and what was actually tested are in [README.md](README.md). This file is the design and the module map.

## The loop

1. **Handoff.** The game names who wears the glasses next. Their phone says so; the TV says so. The turn waits until the
   glasses are on a head.
2. **Ready.** In the glasses: "Clear a space. Stay on the ring. Pinch to start." The wearer pinches (or their own phone
   taps Start, or it starts by itself after 30 s).
3. **Live, 60 s.** Phones are slingshots. The wearer dodges with their real head and swats with their real hands.
   Three times a turn the house lobs a golden doughnut that the wearer wants to catch.
4. **Recap, 8 s.** The turn's tally, then the next person. After everyone: **finale** with standings and "Same again",
   which restarts inside the same platform round so nobody re-enters XR. Otherwise the round completes and the platform
   shows results.

Somebody who would rather not wear the glasses taps **Skip my turn** on their phone; after 12 seconds of waiting anyone
can skip them.

Turn direction, seats and the wearer's pose come from `packages/party-xr`.

## Space and units

WebXR axes: metres, +Y up, −Z forward, right-handed. The **spot** is the origin on the floor; the wearer faces −Z.

- **Ring**: radius 0.6 m around the spot. The wearer's feet stay inside it. Nothing aims further than 0.7 m from the
  spot's axis and nothing rewards a step or a lunge: the best score for a pie is a *close shave*, the smallest dodge.
- **Aim window**: every thrower aims at a point on a vertical plane through the spot, facing their booth:
  `u` (sideways, −0.7…0.7 m) and `v` (height, 0.8…2.1 m). Ducking never has to go below 0.8 m of head height, and a
  kneeling wearer is out of every thrower's window.
- **Booths**: one per thrower on an arc 3.4 m from the spot, centred straight ahead, at most ±42° wide, so the wearer
  never has to turn round and narrow glasses keep most of the action in view. A booth shows its owner's name and colour
  and a slingshot that visibly stretches while that phone is pulling back. That is the wearer's main tell.
- **Head**: a 0.12 m sphere centred 0.07 m behind the eyes. **Hands**: a 0.10 m sphere at each tracked palm (the index
  fingertip where a device reports no palm). A hand swats only while it moves faster than 0.7 m/s: a still hand is not a
  shield. An open hand is not required, because that test is unproven on real hands.

## Ammunition

A flight is a ballistic lob from the booth to the aim point with a fixed flight time, so it is a pure function of
`(launch, aim, kind, t)`; clients draw it from the launch record and the server clock, with no per-frame positions on
the wire (`src/flight.ts`).

| Kind | Flight | Size | Behaviour |
| --- | --- | --- | --- |
| Cream pie | 1.5 s | 0.14 m | The plain lob. |
| Tomato | 0.9 s | 0.08 m | Fast and flat. Small. |
| Rubber chicken | 1.9 s | 0.15 m | Weaves side to side on the way and straightens out at the end, so it is hard to read. |
| Water balloon | 2.0 s | 0.12 m | High and slow, bursts at the wearer: anything within 0.45 m is splashed, so it needs a bigger dodge. Swatting it bursts it in your own face. |
| Golden doughnut | 2.6 s | 0.16 m | Thrown by the house from the star above the booths, floats in 0.3–0.4 m beside the head. Head-butt or grab it. |

Each thrower is dealt a shuffled tray (pie, pie, tomato, pie, chicken, tomato, pie, balloon) and sees the current and
the next item. After a throw they reload for `clamp(0.9 s × throwers, 2 s, 5 s)`, so the room throws at most about 1.4
things a second however big it is, and at most five are in the air. It is about timing, not spam.

## Deciding a hit fairly (the latency policy)

Head position is the mechanic and it arrives late, so the rule is explicit:

- The headset stamps every pose with its estimate of the server clock (`mountXrHeadset`'s `clock`). The server keeps a
  second of stamped poses in the foundation's `PoseHistory`.
- A flight is checked against the head **where it was at that instant**, interpolated between stamped samples, not
  where the server last heard it was. The server therefore waits for a sample at or after each instant, for at most
  **150 ms**. After that the last known head stands.
- A stamp is trusted only between 250 ms before its arrival and its arrival, so a wrong clock or a hostile client
  cannot rewrite the past.
- If the head has been silent for more than 400 ms when a flight would be decided, that flight is void and new throws
  are refused: a frozen head is not fair game. (The turn director separately pauses the clock when the glasses drop.)
- The hit radius is 4 cm inside the drawn contact, in the wearer's favour, to absorb clock error.

The cost is that a verdict reaches the screens 30–150 ms after the instant it describes. The TV mirror already draws
100 ms in the past, so it shows the splat on time. In the glasses the pie has by then passed behind the eyes, so the
splat arrives a few frames late. That is the honest trade; predicting the splat in the headset is the obvious next step.

## Scoring

| Event | Points |
| --- | --- |
| Direct hit | thrower +3 |
| Balloon splash (within 0.45 m, no direct hit) | thrower +1 |
| Close shave: missed by less than 0.18 m | wearer +2 |
| Dodge: it would have hit the head where it was at launch, and missed | wearer +1 |
| Swat | wearer +3 (a swatted balloon is a splash instead) |
| Golden doughnut caught | wearer +5 |

A person's total is their turn as wearer plus their throws in everyone else's turns. Results list people. Computer
throwers are never listed and never win.

## Seats

The glasses take a player seat (only seats send held input) but are a device, not a person: the seat says so with the
foundation's lobby choice. People are the phone seats, one to eight. With fewer than three throwers the game adds
computer throwers up to three (setting: auto / none). Alone with only the glasses, the headset seat stands for the solo
player.

## Screens

- **Glasses** (`SceneView`, headset seat only): ring, booths, flights, visor splats, an approach ring on every flight
  that closes on it as it arrives, a clock sign above the booths, a one-line banner for each verdict, and the in-world
  panel for handoff, ready, recap and finale. Until the turn starts the ring re-centres under the wearer if they walk or
  turn well away; once play starts it never moves. Objects are bright and saturated; nothing relies on dark colours, which vanish on additive
  see-through glasses. In VR a small striped stage with a visible edge replaces the room.
- **TV** (`SceneView` on the display, `DisplayView` on top): the wearer's view re-rendered from the relayed pose with
  the same splats, an outside view of the wearer's head and hands with the flights coming in, the clock, the scores and
  a feed of who hit whom. Nothing in this game is hidden from the wearer, so the TV shows everything.
- **Phones** (`ControllerView`, 2D, no three.js): a view from your booth toward the wearer, the slingshot, your tray,
  your reload, and what your last throw did. Portrait first; usable in short landscape.

## Wire

- Headset held input: `{ k: 'h', t, p }`: server-clock stamp and the foundation's packed pose. 40 Hz at most (the
  platform's held-input cadence), millimetre precision.
- Phone held input while pulling: `{ k: 'p', u, v }`. The throw itself is a reliable action
  `{ type: 'throw', turn, u, v }` so it is accepted or refused with a reason.
- Other actions: `start` (the wearer's own phone, in ready), `skip` (the named wearer, or anyone after a wait) and
  `again` (anyone, in the finale).
- Public view at 30 Hz: the latest pose, pulls, flights as launch records, the last few verdicts, per-thrower reload and
  tray, scores. No private views.

## Modules

| File | Runs on | What |
| --- | --- | --- |
| `src/manifest.ts` | both | Platform manifest. |
| `src/model.ts` | both | Constants, types, booth layout, settings. |
| `src/flight.ts` | both | Trajectories and the closest-approach maths. Pure. |
| `src/sim.server.ts` | server | State, verdicts against the pose history, scoring, throw budget, the house doughnut. |
| `src/bot.ts` | server | Computer throwers. |
| `src/server.ts` | server | `GameRules`. |
| `src/client.tsx` | browser | `GameClientModule`: lobby, settings, instructions. |
| `src/phone.tsx` | browser | The slingshot and every phone state. |
| `src/hud.tsx` | browser | The TV's overlay, standings, the turn tally, results. |
| `src/scene.tsx`, `src/render/world.ts` | browser | The 3D scene for the glasses and the TV. Lazy. |
| `src/audio.ts` | browser | WebAudio synthesis: whistles, splats, swat, crowd. |
| `dev/` | dev only | Sandbox: real rules and scene in one page, no room server. |
| `tools/` | dev only | Browser QA flow, the demo recorder and their shared Playwright helpers. |

## What comes from party-xr

Seats and the lobby (`parseXrSeat`, `validateXrStart`, `XrLobbyView`), the turn director (`stepXrTurns`, `startXrTurn`,
`skipXrTurn`, `restartXrTurns`), the pose codec and `PoseHistory`, computer-player records, `mountXrHeadset` with the
stand-in headset and the in-world UI kit, `XrStage`, `mountXrMirror` with `PoseTrack` and the outside view, the audience
layers, `XrMirrorFrame`, `XrHeadsetPanel` and `XrSfx`. The game adds one layer of its own (7, "visor") for things only a
first-person camera draws: visor splats and approach rings.
