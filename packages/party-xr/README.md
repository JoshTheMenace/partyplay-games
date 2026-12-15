Status: ready for games

Verified on 2026-12-01 in real browsers with the XR Lab fixture: lobby, stand-in headset, turns, the TV mirror, in-world UI, and the emulated-WebXR check (session start, stereo, poses, pinch select, hidden, end, re-entry). From here a breaking change gets a dated entry under **Changes**. The demo recorder is documented under [Running it](#running-it).

Game agents: do not edit this package. Append what you need to [REQUESTS.md](REQUESTS.md) (date, game id, what, why).

## Changes

- 2026-12-13. `xrHeadset: true` reserves a single headset place and marks an XR game for the catalog. The lobby receives the optional `cover` and `maxPlayers` props from the platform. Readiness follows confirmation from the room. Keep headset-only messages in the device seat’s private view.
- `onPose(packed, pose, sampledAtMs, view?)` receives the frame after placement and before rendering. Use the same sample to update hands in board space. A release outside the frame loop has no `view`. After a loss of joint tracking the fingers must open before another joint pinch registers.
- Short pinches survive a missed frame. Hidden, interrupted and ended sessions release held input. When using the stand-in, the `controls` prop on `XrHeadsetPanel` can explain game-specific controls. The outside view builds an articulated wearer only when the game shows one.
- `freezeRoom` in `tools/room.mjs` aligns the server with page clocks. `stepped: true` on a test app also paces snapshots and heartbeats against the test clock. The recorder writes `timeline.json` beside captured frames, including takes, errors and disconnects. Real-time QA scripts can use `captureStill(page, path)` to take a PNG of the current viewport without Playwright’s layout wait.

- 2026-12-07, additive (thin-air): `tools/emulated-xr.mjs` takes an optional `--probe "<expression>"`, evaluated on the headset page once the emulated device is drawing two eyes; the value is logged and saved as `probe` in report.json. Left out, the check is exactly as before.
- 2026-12-06, additive (thin-air): `XrLobbyView` takes an optional `note` that replaces the host's "… is a prototype" line on the display (`null` shows none). Left out, the line is exactly as before.
- 2026-12-04, additive (tiny-town-tantrum): a `tools/record-demo.mjs` scenario may set `phoneEvery` to photograph the phone panes every Nth video frame. The default is 3 (ten pictures a second), as before; `phoneEvery: 1` gives the phones the video's full frame rate, for games whose phones show fast 3D.
- 2026-12-04, additive (wall-gremlins): `mountXrMirror({ outside: { rect } })` puts the outside view in a rectangle of your own (`{ right, bottom, width, aspect }` as fractions of the canvas, read every frame; default `XR_INSET`, so nothing changes unless you pass it). Draw your own border and pass `inset={false}` to `XrMirrorFrame`.
- 2026-12-01: first ready version.
- 2026-12-02, additive: `roundXrSeats(players)` for `rules.create` (a headset is always returned; see Seats).
- 2026-12-02, additive: `XrHeadset.ready` (report not-worn until the game says so), `XrMirror.parts` (the avatar's pieces by name), `outside.clearFog`, and `XrHud` now drifts after a gaze held far above or below level.
- 2026-12-02, for your QA scripts: launch headless Chromium with `--disable-gpu-rasterization --disable-accelerated-2d-canvas` as well as the swiftshader flags (`launch()` in `tools/room.mjs` does). Without them a page with a 2D canvas or a busy HUD can freeze for a minute and drop its connection. See Running it.
- 2026-12-02, additive: `useSlowed(value, everyMs)` (in `dom` and `client`) hands a snapshot-rate value to DOM at most ten times a second; use it for HUDs over the canvas.
- 2026-12-02, additive: `party-xr/src/dom` is the light entry for `client.tsx` (no three.js; import `XrLobbyView` from there so phones do not download it). `mountXrMirror({ view: { place } })` places the main camera. `XrUi` hovers the button actually pointed at when several are within reach. `neutralStage` is a square that fades to the background, which fixes the blank half-screen in software WebGL when the wearer stands on its centre: remove any offset you added as a workaround. `XR_INSET` moved to `layers.ts` (still exported from `client`).
- 2026-12-01, additive (nothing to update): `XrHand.palm` and `.open`; `XrPose.palms` and `.open` beside `hands`; `onPose` gets a third argument `sampledAtMs` and `mountXrHeadset` takes `clock`; `PoseHistory`; `skipXrTurn`; `XrHeadset.standIn`. The packed pose is now 17 integers plus 6 per tracked hand: go through `unpackPose`, never index it.

# party-xr: one person in XR glasses, everyone else on phones

One device is a pair of XR glasses, running the same web client as every phone. The person wearing it has one role; the people on phones have another; the TV mirrors what the wearer sees so the room can follow. This package is everything those games share.

- [Mental model](#mental-model)
- [Imports](#imports)
- [Seats and the lobby](#seats-and-the-lobby)
- [Turns](#turns)
- [The wearer's side](#the-wearers-side): entering XR, input, the stand-in headset, in-world UI
- [The mirror](#the-mirror): pose track, TV mount, who sees what, AR stages
- [Flinch meter](#flinch-meter), [computer players](#computer-players), [sound](#sound)
- [Performance rules for stereo](#performance-rules-for-stereo)
- [How to start an XR game](#how-to-start-an-xr-game)
- [Running it](#running-it): https, trying it without glasses, emulated WebXR, the demo recorder
- [What is unverified without hardware](#what-is-unverified-without-hardware)

## Mental model

- **The glasses are a browser.** Chrome on Android XR supports WebXR (sessions, hit test, hand input, anchors). There is no native app. WebXR exists only on https or localhost, so the server has an opt-in https listener ([Running it](#running-it)).
- **The glasses take a player seat, but the seat is a device, not a person.** Only seats may send held input, and the headset's pose is held input. People are the phone seats. Scores and results list people.
- **The TV gets no video.** The headset sends its pose (17 to 29 integers) about 40 times a second; the server puts it in the public view; the TV draws the same scene from that pose, a moment later, interpolated. This is cheap, works for AR and VR alike, and lets a game decide what the room may see.
- **Inside a session there is no DOM.** Whatever the wearer must read or press is drawn in the scene with the UI kit here. The headset's 2D page only holds the Enter button.
- **A whole evening is one platform round.** The shell tears the scene down at results, which ends the XR session. So turns, recaps and the final standings are phases of your own game state ([Turns](#turns)), and the platform's results screen appears once, at the very end.
- **Hands are the input.** The target glasses have no controllers. `select` is a pinch, the pointing ray comes from the pinching hand, fingertips are available where the device tracks them, and head gaze is the fallback ray. A game must be fully playable with head pose plus one select. Make pinch targets large.
- **Any screen can stand in for the glasses.** The same code path runs on a laptop or phone with a mouse or a finger. It is how you test, how the owner tries a game before wearing anything, and how the demo video is made.

## Imports

From a game's `src/` (three levels below `packages/`):

```ts
// Server rules, model files and tests: pure, no three.js, no DOM.
import { parseXrSeat, splitXrSeats, validateXrStart, unpackPose, packPose, createXrTurns, stepXrTurns /* … */ } from '../../../party-xr/src/index';
// client.tsx, which every seat downloads: the pure half plus the DOM pieces. No three.js, so phones stay light.
import { XrLobbyView, isHeadsetSeat /* … */ } from '../../../party-xr/src/dom';
// Scene files, loaded lazily by the TV and the headset only: three.js, WebXR, React. Re-exports everything.
import { mountXrHeadset, mountXrMirror, XrHeadsetPanel, XrMirrorFrame, PoseTrack /* … */ } from '../../../party-xr/src/client';
```

Keep `client` out of anything a phone loads: import your scene with `lazy(() => import('./scene'))` and let only that file (and what it imports) use `client`.

| File | What it holds |
| --- | --- |
| `pose.ts` | `XrPose`, `packPose` / `unpackPose`, `mixPose`, small vector and quaternion helpers |
| `seats.ts` | `parseXrSeat`, `splitXrSeats`, `roundXrSeats`, `validateXrStart`, `isHeadsetSeat`, `isStandInSeat`, `computerPlayers`, `computerFill` |
| `turns.ts` | The turn director: `createXrTurns`, `stepXrTurns`, `finishXrTurn`, `startXrTurn`, `skipXrTurn`, `restartXrTurns`, `xrWearerOrder`, `xrTurnOrder`, `xrWearer`, `xrRemainingMs` |
| `flinch.ts` | `HeadMotion` (headset), `FlinchMeter` and `flinchScore` (server) |
| `track.ts` | `PoseTrack`: interpolation of mirrored poses on the TV; `PoseHistory`: where the head was at time t, on the server |
| `session.ts` | `xrSupport`, `XrLink`: starting and ending an immersive session |
| `input.ts` | `XrInput`, `XrHand`, the session reader |
| `standin.ts` | The stand-in headset and its scripting hook |
| `headset.ts` | `mountXrHeadset`: the wearer's mount |
| `mirror.ts` | `mountXrMirror`: the TV's mount, the avatar, the outside view |
| `layers.ts` | `XR_LAYERS`, `showOnlyTo`: wearer-only, room-only, backdrop |
| `dom.ts` | The light entry for `client.tsx`: `index` + `react.tsx` + support probing, without three.js |
| `stage.ts` | `XrStage` (AR placement, hit test, anchor), `neutralStage` |
| `ui.ts` | `XrUi`, `XrPanel`, `XrButton`, `XrHud`, `XrBanner`, `rayOnPanel` |
| `sfx.ts` | `XrSfx`: synthesized sound |
| `react.tsx`, `xr.css` | `XrLobbyView`, `XrHeadsetPanel`, `XrMirrorFrame`, `useXrHeadset` |

Axes and units are WebXR's everywhere: metres, +Y up, −Z forward, right-handed. `Vec3` is `[x, y, z]`, `Quat` is `[x, y, z, w]`. Heading (`yawOf`) is radians about +Y, 0 looking down −Z, positive turning left.

## Seats and the lobby

A seat declares what it is through the platform's lobby choice:

```ts
type XrSeat = { xr: 'phone' } | { xr: 'headset'; standIn: boolean };
```

A seat that never chose is a phone. In your rules:

```ts
parseLobbyChoice: raw => parseXrSeat(raw),
validateStart: players => validateXrStart(players, { minPeople: 0, maxPeople: 8 }),   // exactly one headset, else a clear message
```

`splitXrSeats(players)` gives `{ headset, people }` (headset may be null) from a roster on the client. In `rules.create` use `roundXrSeats(ctx.players)`, where the headset is never null: a real room has one because `validateStart` insists, and the platform's registry contract test, which creates rounds from bare players with no lobby choices, gets its first seat as the device. Results: build `Outcome.rows` from people only. In a solo game (`people` is empty) the headset seat stands for the one person playing.

On the client, give the shell these two things:

```tsx
// Only the TV and the headset seat mount the 3D scene. Phones keep an ordinary 2D ControllerView.
sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
LobbyView: props => <XrLobbyView {...props} title="My Game" prefer="ar" phones="Phones throw the pies."/>,
```

`sceneSeat` is a small platform addition (see the end of this file): a per-seat alternative to `sceneRoles`. `XrLobbyView` is the lobby for every screen:

- **TV:** who is the glasses, who is on phones, and how to bring the glasses in (it reads the https address from `/api/addresses`).
- **A device that can open an immersive session and is not phone-shaped:** one large button, "These are the glasses". Phone-shaped devices are not offered it up front, because Chrome on an ordinary Android phone also reports XR support.
- **Any device:** "This device is the glasses" → "Stand-in headset (no XR)".
- **Phones:** one Ready button.

Set `xrHeadset: true` on shared-display XR manifests. For eight player phones use `players: { min: 1, max: 9 }` (the headset alone is a legal room, with computer players), `orientation: { controller: 'any', personalView: 'any' }`, `timing: 'realtime'`, `input: ['state', 'action']`, a `simulation` profile (30 Hz steps and 30 Hz snapshots are enough for a mirror), `privatePlayerViews: true` if the wearer has secrets, `supportsSolo: false`.

## Turns

`turns.ts` is a pure state machine you keep inside your game state. It handles when the wearer's clock runs; your game handles everything else. **One player wears the glasses for the whole game: the seat that joined as the glasses.** A game may give them several turns, but never offers the glasses to a phone player, names a next wearer or puts a start or skip control on a phone. People decide who wears them before they start the game.

```
handoff ──worn for settleMs──▶ ready ──select, or startXrTurn, or readyMs──▶ live ──time up / finishXrTurn──▶ recap ──recapMs──▶ handoff (their next turn) … ──▶ finale ──finaleMs──▶ done
                                                                                    │  ▲
                                                             headset silent graceMs ▼  │ worn again for settleMs
                                                                                   paused ──abandonMs──▶ recap
```

```ts
// create
const { headset, people } = roundXrSeats(ctx.players);
state.turns = createXrTurns(xrWearerOrder(headset.id, TURNS), ctx.nowMs);   // the glasses seat, once per turn
state.roster = [headset, ...people];                                        // the wearer is a scored player

// tick
const pose = state.pose;   // the unpacked headset pose, or null
for (const event of stepXrTurns(state.turns, nowMs, pose && { worn: pose.worn, selects: pose.selects }, CONFIG)) {
  if (event === 'start') beginTurn(state, nowMs);        // also: 'ready' 'pause' 'resume' 'timeout' 'abandon' 'next' 'finale' 'done'
  if (event === 'next') buildNextLevel(state);
  if (event === 'done') state.complete = true;            // rules.outcome(state).complete → the platform's results
}
```

- `xrWearer(turns)` is the glasses seat while a turn is on, null in the finale; `turns.turn` is a turn id for your actions to carry (reject stale ones); `xrRemainingMs(turns, nowMs, CONFIG)` is the clock, frozen while paused.
- `handoff`: show "Sam, glasses on!" on the TV, with the name the glasses seat joined under. The director waits until the headset reports `worn`.
- `ready`: the wearer sees "Pinch to start" in-world. A pinch starts the turn. So does `startXrTurn(turns, nowMs, CONFIG)`, which you can wire to an action only the glasses seat may send (a button on the stand-in's page, say) in case the pinch is not recognised. `readyMs` (default 30 s, 0 = never) starts it anyway.
- `live` → `paused`: when the headset is taken off, loses its session or its connection for longer than `graceMs`, the clock stops and is credited back to the moment it went quiet. It resumes when the headset is worn again. Show a "Paused" state everywhere.
- `finishXrTurn(turns, nowMs)`: your game ends the turn early (won, lost).
- `skipXrTurn(turns, nowMs)`: the glasses left the room and are not coming back for this turn. From `handoff` or `ready` it drops that turn with no recap and returns `'next'` or `'finale'`. Never offer it to a phone.
- `finale`: draw your final standings in your own scene and DOM, in-round. `done` is when you complete the outcome.
- `restartXrTurns(turns, order, nowMs)`: Play again inside the same round with the same wearer, so they never leave XR. Turn ids keep counting.
- `xrTurnOrder(ids, seed)` is a seeded shuffle for dealing phone-side parts. It is not a wearing order.

`XR_TURN_DEFAULTS` holds the timings; spread it and override.

## The wearer's side

```ts
const headset = mountXrHeadset(canvas, {
  signal: scope.signal, scene,
  session: { prefer: 'ar', fallback: true, features: ['hand-tracking', 'hit-test', 'anchors'], framebufferScale: .85 },
  standIn: isStandInSeat(me),                         // the seat's lobby choice
  frameOf: stage.group,                               // omit in a VR game that moves the rig
  frame(view) { /* every frame, before drawing */ },
  onPose: packed => props.setInput(packed),           // or merge it into your own held-input object
  onReady: props.onReady, onError: props.onError,
});
```

Other options: `quality` (defaults to the local `xrQuality()` setting), `fov`, `near`, `far` for the 2D preview camera, `clock` (see [Judging a moment](#the-mirror)), `configure(renderer)` and `onMetrics`.

`mountXrHeadset` wraps `mountThreeScene` (same readiness barrier, metrics and cleanup) and gives you:

| Member | Use |
| --- | --- |
| `rig` | A group at the wearer's origin on the floor; the camera is its child. Move the rig to move the wearer (teleport). Call `teleported()` afterwards. |
| `camera` | The 2D preview camera; in a session three.js drives the eyes from it. Parent something here to glue it to the visor (a splat). |
| `ui`, `hud` | The in-world UI, already wearer-only. |
| `link` | The session (`link.state`, `link.session`, `link.space`), for hit tests and anchors. |
| `enter()`, `exit()` | Start (from a click) and leave the session. `XrHeadsetPanel` calls them for you. |
| `ready` | Set `headset.ready = false` while the wearer is not ready to play although the glasses are on (still placing an AR stage). The pose then says `worn: false` and the turn director waits; set it back to true and the turn reaches `ready` with a fresh select count, so the placing pinch does not start it. |
| `standIn` | The stand-in's controls (`look`, `lean`, `aim`, `tap`…), for a starting view: an AR table game calls `headset.standIn.look(0, -.5)` so a stand-in opens looking down at the stage. |
| `subscribe`, `getState` | For React: `useXrHeadset(headset)`. |

### `XrView`, once per frame

```ts
type XrView = {
  nowMs: number; dtSeconds: number;
  input: XrInput;          // world space: aim and hit-test with this
  local: XrInput;          // the rig's own space (the floor-level tracking space)
  presenting: boolean;     // an immersive session is drawing (false: 2D preview or stand-in)
  blend: 'opaque' | 'alpha-blend' | 'additive';
  passthrough: boolean;    // the real room is visible; the backdrop layer is hidden
  hover: XrButton | null; uiUsed: boolean;   // a button took this frame's press: ignore it in the game
  xrFrame: XRFrame | null;
};
type XrInput = {
  mode: 'vr' | 'ar' | 'standin'; worn: boolean;
  head: { p: Vec3; q: Quat };
  ray: { o: Vec3; d: Vec3 }; rayFrom: 'hand' | 'gaze' | 'pointer';
  select: boolean; pressed: boolean; released: boolean; selects: number; selectHand: 'left' | 'right' | null;
  hands: { left?: XrHand; right?: XrHand };   // XrHand = { tip, pinch, pinching, palm, open }
};
```

- **Select** is the session's `selectstart` / `selectend`: a pinch with tracked hands, a trigger if a controller ever appears, a click or tap on the stand-in. `pressed` is true for one frame. If a browser tracks hand joints but never fires `select` for them, a thumb-to-index pinch measured from the joints is used instead (it switches itself off at the first real event).
- **Placement on return**. `frame.resumed` is true on the first worn frame after entering, a visibility or reference-space reset, or prolonged loss of tracking. Use it to place a board relative to the wearer’s new pose. Brief tracking losses release a grip but keep the board in place.
- **The ray** follows the pinching hand. `selectHand` identifies that hand even after release. Use `select` to tell whether the pinch is held. Between pinches it stays on that hand while tracked, otherwise it uses the next valid ray, preferring the right hand, then head gaze. Design for a ray that wobbles: `XrUi` grows every button by about four degrees; do the same for your own targets (snap to the nearest valid one).
- **Hands** exist only with hand tracking. `tip` is the index fingertip; `pinch` is the midpoint of thumb and index, which is where air-drawn ink should come from; `pinching` is measured from the joints; `palm` is the palm centre and `open` says the fingers are extended (a swat, a wave). The stand-in synthesizes a right hand 45 cm along its pointer ray, pinching while the button is held, so hand games work with a mouse.
- **`blend`**: on `additive` (see-through optics) black is invisible and dark content disappears. Keep AR content bright and saturated; the UI kit already drops dark fills there. `opaque` and `alpha-blend` can show anything.

### Entering XR

`XrHeadsetPanel` is the DOM for the headset's 2D page. Render it next to the canvas in your `SceneView`:

```tsx
return <><canvas ref={canvas}/>{wearer ? <XrHeadsetPanel headset={headset} title="My Game"/> : <XrMirrorFrame label="Through Sam's eyes"/>}</>;
```

It shows **Enter VR / Enter AR** (WebXR needs a real click), the reason if a start failed (permission denied, not https, unsupported), and on a stand-in a dashed "Stand-in headset · preview" label with the controls. What the link does for you: probes support up front so `requestSession` runs inside the click; asks for `local-floor` and every optional feature as optional; falls back to `local` lowered by 1.6 m; reports `visible: false` when the glasses come off; cleans up on `end`; allows re-entry on the same renderer. A real headset's 2D page is never `worn`; a stand-in is `worn` while its page is visible. While a session presents, the package fires a `party-immersive` window event, which the shell uses to keep held input flowing even if the 2D document reports hidden.

### The stand-in headset

| Device | Aim (the "hand") | Pinch | Look | Move the head |
| --- | --- | --- | --- | --- |
| Mouse | move | left button (hold to drag) | right-drag, arrow keys | W A S D lean and step, R / F taller / duck |
| Touch | one finger | touching (a quick tap is a short pinch) | two fingers; tilting the phone on https | |
| Keys | | Space, Enter | arrows | W A S D R F |

With no pointer over the view the ray is head gaze, which is how you test the gaze fallback. Scripts drive it through `window.__partyXrStandIn` (`look(yaw, pitch)`, `lean(x, y, z)`, `aim(x, y)` or `aim(null)`, `press()`, `release()`, `tap()`), present only while a stand-in view is mounted.

### In-world UI

```ts
const clock = headset.ui.panel(.5, .16, { eyebrow: 'Time', title: '2:30', tone: 'sun', progress: 1 });
clock.mesh.position.set(0, .34, 0); headset.hud.group.add(clock.mesh);                 // HUD: x right, y up, metres, floating 1.5 m ahead
const go = headset.ui.button(.7, .32, { title: 'Pinch to start', tone: 'lime' }, () => props.sendAction({ kind: 'start', turn }));
const banner = new XrBanner(headset.ui.panel(1, .26)); headset.hud.group.add(banner.panel.mesh);
// in frame(view):
clock.set({ eyebrow: 'Time', title: label, progress });                                 // redraws only when it changed
banner.update(view.nowMs); if (found) banner.show({ title: 'Key found!', tone: 'lime' }, view.nowMs);
if (!view.hover) headset.ui.point(view.input.ray, distanceToMyTarget, valid ? 'valid' : 'invalid', view.input.rayFrom === 'hand');
```

- `XrPanel`: `eyebrow`, `title`, `lines`, `footer`, `tone`, `progress`. Text shrinks to fit. One canvas texture and one draw call each. `overlay: false` for a sign that should sit in the world and be hidden by walls.
- `XrButton`: a panel with `onSelect`. At 1.5 m make it at least 0.3 m tall. `enabled = false` takes it out of hit testing. The hit area is the button grown by about four degrees; where grown areas overlap, the button the ray is actually inside wins, then the nearest centre.
- `XrHud`: follows the head lazily (it turns only after the head has turned about 30°) and stays level unless the wearer keeps looking more than about 25° up or down, when it drifts after their gaze so a card is never out of sight. For text the wearer must not miss, use `XrBanner.hold(...)` in the HUD (pause, connection lost) and `hide()`.
- The cursor is drawn for you on a hovered button; place it yourself for world targets with `ui.point(ray, distance, state, fromHand)`; `null` hides it.
- Reading size: body text needs about 1.2° of height. The defaults are sized for the HUD distance; keep titles short.

## The mirror

**Server.** Validate the pose in `parseInput`, keep it in state, publish it:

```ts
parseInput: raw => raw === null ? null : packPose(unpackPose(raw)),      // throws on anything malformed
neutralInput: () => null,
// tick:   state.pose = raw ? unpackPose(raw) : null;
// publicView: { pose: state.pose && packPose(state.pose), … }           // the wire form, 17–29 integers
```

**TV.**

```ts
const track = new PoseTrack();
// effect on [publicView, snapshotTime]:
track.push(props.snapshotTime, view.pose ? unpackPose(view.pose) : null, performance.now());
const mirror = mountXrMirror(canvas, {
  signal: scope.signal, scene, outside: true,
  frame(nowMs, dt) {
    mirror.rig.position.set(wearer.x, 0, wearer.z);                       // where the wearer's rig is (VR); leave at the origin for an AR stage
    mirror.show(track.sample(props.serverNowMs()), dt);                   // interpolated, never extrapolated
  },
  onReady: props.onReady, onError: props.onError,
});
```

`mountXrMirror` draws a first-person view from the mirrored head (smoothed a little, because raw head motion is tiring to watch) and, in a corner, an outside view with an avatar of the wearer: head with glasses, shoulders, fingertips, pointing beam. `view: { place(camera, head, yaw) {…} }` replaces the first-person main view with a camera you place each frame (a steady view of an air drawing, a wide shot of a dodge); the avatar still follows the pose and is drawn in that view too. `outside: { place(camera, head, yaw) {…}, clearFog: true }` positions that camera yourself (a top-down view over maze walls) and can draw it without the scene's fog; `outside: false` or `mirror.inset = false` removes it. `mirror.parts` names the avatar's pieces (`head`, `body`, `hands`, `beam`): a game with no pointing hides the beam with `mirror.parts.beam.visible = false`. `XrMirrorFrame` is the DOM over the canvas: a visor frame, a label, the inset's border, and your HUD as children. One trap: the shell styles every `<canvas>` inside the scene surface as `width: 100%; height: 100%`, so a 2D canvas in your HUD (a mini-map) needs a selector with two classes to keep its own size. Expect the TV to run 150 to 250 ms behind the wearer.

The mirror follows small movements smoothly. The TV cuts directly to the new pose after a mode change, a change in worn status, or a head movement over 1.5 metres in one snapshot. This keeps the camera out of walls during a blink. The rule applies only to the mirror. Server-side pose history keeps its own timing.

**The pose** the TV receives:

```ts
type XrPose = {
  worn: boolean; mode: 'vr' | 'ar' | 'standin';
  head: { p: Vec3; q: Quat }; ray: { o: Vec3; d: Vec3 };
  select: boolean; selects: number; selectHand?: 'left' | 'right';
  jolt: { turn: number; move: number };        // peak head speed over the last 250 ms: °/s and m/s
  hands?: { left?: Vec3; right?: Vec3 };       // index fingertips
  palms?: { left?: Vec3; right?: Vec3 };       // palm centres of the same hands
  open?: { left?: boolean; right?: boolean };  // fingers extended
};
```

It is expressed in the game's **mirror frame**: the rig by default, or the object you pass as `frameOf`. The server uses it too: gaze cones, ducking under something, swatting with a fingertip are all arithmetic on `pose.head`, `pose.ray` and `pose.hands` (`forward(q)`, `rotate`, `yawOf`, `sub`, `length`). The pose reaches the server at up to 40 Hz and the TV at your snapshot rate, so decide hits with a little tolerance and do not expect to rebuild a fast stroke from it: for fine drawing, collect points on the headset and send them in an action.

**Judging a moment.** The pose is 20 to 150 ms old when the server reads it. When a hit depends on where the head or a hand was at an instant (something arriving at the face), stamp the pose and ask the history:

```ts
// headset:  mountXrHeadset({ clock: props.serverNowMs, onPose: (packed, _pose, sampledAtMs) => props.setInput({ t: Math.round(sampledAtMs), p: packed }), … })
// server:   state.history.push(input.t, pose, nowMs);                      // every tick; the stamp is clamped to the last 300 ms
//           const then = state.history.at(impactMs);                        // interpolated; wait until history.latestMs >= impactMs
```

### Who sees what

```ts
showOnlyTo(secretWordPanel.mesh, 'wearer');   // only the headset and a stand-in
showOnlyTo(scoreboard, 'room');               // only the TV
showOnlyTo(floor, 'backdrop');                // TV, stand-in, VR; hidden in see-through AR
```

Layers hide pixels, not data. A secret must be absent from `publicView` and travel in `playerView(state, headsetId)`, which arrives as `SceneViewProps.privateView` on the headset only. Tag an object after building it; children added later are not tagged.

**In AR the wearer can see the real TV through the glasses.** The TV must never show what the wearer is not supposed to know: not in the mirror, not in the DOM HUD, not in the outside view. If the room needs a secret the wearer must not have, put it on the phones.

### AR stages

```ts
const stage = new XrStage(scope);                                           // parent your content to stage.group, on both screens
const backdrop = neutralStage(scope, 1.6); backdrop.floor.position.y = -.75; stage.group.add(backdrop.floor); scene.background = new Color(backdrop.color);
// headset:  headset.rig.add(stage.group)      TV:  mirror.rig.add(stage.group)   (the TV's rig stays at the origin)
// headset, in frame(view), while placing:
const found = stage.surface(headset.link, view.xrFrame);                    // real surface under the gaze, when hit-test exists
if (view.input.pressed && !view.uiUsed) found ? stage.placeOn(found, view.local.head) : stage.placeAhead(view.local.head, .8, .75);
stage.track(headset.link, view.xrFrame);                                    // follows the anchor, if the session gave one
```

Pass an optional third argument to `stage.surface`, such as `(p, up) => up > .94 && p[1] < view.local.head.p[1] - .35`, to choose the first hit on a suitable horizontal surface below the eyes. `up` is the vertical component of the surface normal. Check the user’s gaze and range before placing a fallback.

Pass `frameOf: stage.group` to `mountXrHeadset`. The pose then arrives relative to the stage, the TV leaves `mirror.rig` at the origin, and nobody needs to know where the real table is. `placeAhead` needs no surface and is what a stand-in and a device without hit test use. For a game that plays around the wearer's body rather than on a table, `stage.placeAt([head.x, 0, head.z], yawOf(head.q))` at the start of a turn puts the stage origin under the wearer, facing their way.

## Flinch meter

The headset turns its own tracking (display rate, exact timestamps) into `pose.jolt`, a peak held for 250 ms. The server compares that channel before and after a moment:

```ts
state.meter.feed(nowMs, pose?.jolt ?? null, state.openFlinches);   // every tick
const flinch = state.meter.open(nowMs);                             // when the scare fires
// after flinch.until (1.6 s):  flinchScore(flinch)  → 0–100
```

About 60°/s over the wearer's own baseline scores a third; a real jump scores 80 and up; a head that was already whipping around earns less. `HeadMotion` is the headset half; `mountXrHeadset` already runs it.

## Computer players

Every prototype must be playable by one person with glasses and a TV. `computerFill(humans, wanted)` says how many to add; `computerPlayers(n)` returns `{ id: 'bot-1', name: 'Bot Pip', color, bot: true }` records with stable names and colours. They are never room seats: keep them in your state, run them from `tick`, show them in your views, and leave them out of `Outcome.rows` (rows need a seat id). The Vite guard keeps any `src/bot.ts` out of the browser.

## Sound

```ts
const sfx = new XrSfx({
  pop: (s, { pan, gain }) => { s.tone({ from: 520, to: 140, ms: 160, gain: .3 * gain, pan }); s.noise({ ms: 90, from: 2400, gain: .2 * gain, pan }); },
});
scope.defer(() => sfx.dispose());
sfx.play('pop', { pan: -0.4 });   // pan: −1 left … 1 right, the direction of the thing relative to the listener's heading
```

Oscillators and filtered noise play through a common limiter. They follow the shell’s Sound switch and unlock on the first gesture or on entering XR. Give the TV and the headset each their own `XrSfx`.

For a TV score, `src/score.ts` turns written bars into ordinary sound recipes. Merge the returned recipes into the TV player, create one conductor per mount and call it with the frame time and a section name. Pass `null` to stop scheduling. The conductor schedules up to 70 ms ahead and skips missed bars when a screen wakes. The recording uses the same scheduled times. See the music-box waltz in Something’s Off and the change of pace in Tiny Town Tantrum.

## Performance rules for stereo

The glasses are a mobile chipset drawing every frame twice. Software WebGL on the dev box tells you what a frame looks like and nothing about frame rate on glasses.

- Budget: under about 60 draw calls and 100k triangles in view. `InstancedMesh` for anything repeated; share materials and geometries.
- `MeshBasicMaterial` or `MeshLambertMaterial`. No shadows, no post-processing, no render targets, no transparent overdraw near the eyes. One or two lights.
- Textures 1024 or smaller; UI panels redraw only when their content changes (`XrPanel.set` is already change-checked). Do not redraw a canvas texture every frame.
- No allocation in `frame`: reuse vectors. A garbage-collection pause is a dropped stereo frame.
- The TV and headset read `xrQuality()` at mount. Pass `quality: xrQuality()` when mounting a 3D phone view directly. The per-device **Use lighter 3D graphics** switch stores `party.xr.quality`. Older installs fall back to `party.sceneQuality`, then `balanced`. Low disables antialiasing, caps pixel ratio at one and limits the immersive framebuffer scale to .72. Leave the normal scale at .85 unless text is unreadable.
- Never move the wearer's camera for them except by a teleport they asked for. No smooth turning, no forced rotation, no falling, no acceleration. If you animate a move, keep it short and offer blink as the default.
- Keep text 1.2 m or farther away and near eye level; nothing the wearer must read at the edge of view.
- DOM over the canvas is not free either. A HUD that follows every snapshot repaints thirty times a second; pass the view through `useSlowed(view, 100)` before rendering DOM from it, and keep large blurred shadows off anything that changes. (`XrMirrorFrame` paints its vignette once, on its own layer.)
- Check `renderer.info` through `onMetrics` on both mounts.

## How to start an XR game

1. Copy the shape of `packages/games/wall-gremlins` (the reference game): `manifest.ts`, `model.ts` (types shared by both sides), `server.ts`, `client.tsx`, a lazily imported `scene.tsx`, `style.css`, `tests/`.
2. Manifest as described under [Seats](#seats-and-the-lobby). Register the game in both platform registries and the catalog with status `in-progress`.
3. Server: `parseLobbyChoice`, `validateStart`, `parseInput` and `neutralInput` as above; `roundXrSeats` in `create`; `stepXrTurns` in `tick`; the packed pose in `publicView`; wearer secrets in `playerView`; people-only rows in `outcome`.
4. Client module: `sceneSeat`, `LobbyView`, a `ControllerView` that returns null for the headset seat and the phone UI for people, a `DisplayView` for anything the TV shows outside the scene.
5. Scene: one component for both roles. Build the world once; `viewRole === 'controller'` mounts `mountXrHeadset` and renders `XrHeadsetPanel`; `'display'` mounts `mountXrMirror` and renders `XrMirrorFrame`. Read changing props through a ref; key the effect on `roundId` and `signal`.

```tsx
export default function GameScene(props: SceneViewProps<Settings, View, Secret>) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(props), track = useRef(new PoseTrack()), [headset, setHeadset] = useState<XrHeadset | null>(null);
  latest.current = props;
  const wearer = props.viewRole === 'controller';
  useEffect(() => { const view = props.publicView; if (view && props.snapshotTime !== null) track.current.push(props.snapshotTime, view.pose ? unpackPose(view.pose) : null, performance.now()); }, [props.publicView, props.snapshotTime]);
  useEffect(() => {
    const scope = new ResourceScope(props.signal), scene = new Scene(), world = buildWorld(scope, scene);
    const ready = () => latest.current.onReady(), fail = (error: unknown) => latest.current.onError(error);
    if (wearer) setHeadset(mountXrHeadset(canvas.current!, {
      signal: scope.signal, scene, session: { prefer: 'vr', features: ['hand-tracking'] }, standIn: isStandInSeat(props.players.find(player => player.id === props.playerId)!),
      frame(view) { world.update(latest.current.publicView, latest.current.privateView, view); },
      onPose: packed => latest.current.setInput(packed), onReady: ready, onError: fail,
    }));
    else { const mirror = mountXrMirror(canvas.current!, { signal: scope.signal, scene, frame(nowMs, dt) { world.update(latest.current.publicView, null, null); mirror.show(track.current.sample(latest.current.serverNowMs()), dt); }, onReady: ready, onError: fail }); }
    return () => { setHeadset(null); scope.dispose(); };
  }, [props.roundId, props.signal]);
  return <><canvas ref={canvas} aria-label="Game view"/>{wearer ? <XrHeadsetPanel headset={headset} title="My Game"/> : <XrMirrorFrame label="Through their eyes"/>}</>;
}
```

6. Tests: your rules with a fake clock, a turn played over real sockets (see `tests/xr-room.test.ts` in the platform), then a real browser with a stand-in headset page, a TV page and phone pages.

## Running it

All commands run from the platform root (the `partyplace` checkout). `docs/party-platform/XR.md` has the owner's walkthrough.

### https for the glasses

WebXR exists only on https or localhost. The server has an opt-in second listener for the same rooms; plain http is unchanged, and phones and the TV can stay on it.

```sh
npm start -- --https                                   # http on PORT (4317), https on PORT + 1
npm run build:isolated -- my-run                       # add --3d to include the XR Lab fixture
npm run serve:isolated -- my-run 4410 --https          # http 4410, https 4411
```

`PARTY_HTTPS=1` is the environment form; `PARTY_HTTPS_PORT` and `PARTY_TLS_DIR` (default `output/tls`) override the port and where the certificate lives. The certificate is self-signed, made once with `openssl` for this machine's addresses and reused. On the glasses, open `https://<this machine's address>:<https port>`, accept the browser's warning once (Advanced → Proceed), tap **Join with a code**, enter the room code and a name, then **These are the glasses**. When the game starts the page shows **Enter VR** or **Enter AR**; the browser asks permission the first time (AR also asks for the camera).

### Without glasses

Join the room from any spare laptop, tablet or phone, open **This device is the glasses** and choose **Stand-in headset (no XR)**. With a stand-in headset and computer players, one person can play a whole game alone on one computer: the TV page in one window, the stand-in in another.

Desktop Chrome with Meta's Immersive Web Emulator extension is another way to poke at the real session path by hand.

### Browser helpers and the emulated-WebXR check

Set `XR_OUT` to a separate directory for each QA run to collect `browser-stats.json` when the browser closes. Each row represents a page, in opening order. The report includes sampled WebGL submissions, scene preparation and action acknowledgement times, and the size and timing of snapshots. `RealMs` uses the QA machine’s clock. `PageMs` and `GameMs` can follow the scenario clock. A stepped run measures draw cost and game timing. Measure frame rate and input lag on the actual device.

`tools/room.mjs` has the Playwright helpers every script here uses (`launch`, `openPage`, `hostGame`, `joinSeat`, `readyPhone`, `claimHeadset`, `standIn`). Playwright is not a dependency: set `PLAYWRIGHT_CORE` to a directory that contains `playwright-core`.

**Use `launch()` from that file, or copy its flags.** On a machine with no GPU, headless Chromium with software WebGL also routes 2D canvases and ordinary page painting through the software GPU and compiles a shader on the CPU for every new kind of shape. The first time a page shows a 2D map or a busy HUD it freezes, for up to a minute under load; the room server's heartbeat then drops it and you see "Connection lost" and a scene that reloads for ever. It looks like a game bug and is not. `--disable-gpu-rasterization --disable-accelerated-2d-canvas` beside the swiftshader flags removes it (measured here: a 57-second freeze became none). `openPage` also sets the shell's graphics preference to low (`localStorage['party.sceneQuality'] = 'low'`); read it in your scene and pass it as `quality` so software frames stay cheap.

```sh
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/party-xr/tools/emulated-xr.mjs \
  --port 4410 --https-port 4411 --game xr-lab --via-picker "XR Lab"        # a catalogued game: --game <id> only
```

It gives the headset page of a real room an emulated XR device (Meta's IWER, fetched from a CDN when the script runs, never a dependency or part of a build) and checks the session path end to end: support detection, the lobby's one-tap offer, a refused permission, Enter, stereo frames, head pose into the game and on to the TV, a hand pinch as select with the hand's ray and fingertips, a controller trigger, hidden and visible, session end, re-entry. It writes `report.json` and screenshots under `output/xr-prototypes/emulated/<game>/`. It proves the code path against the WebXR API. It proves nothing about a real device.

For a gameplay check with one tracked hand, serve the same isolated build and run the matching game scenario. The default is the right hand. Run again with `--hand left` and a different output directory to test just the left hand. This uses the browser's real XR session path and the room server. The scenarios in `packages/games/<id>/tools/qa-hand.mjs` move the emulated hand and read game state. For example, Thin Air completes the lesson, draws in stereo, and has the other phone enter the answer.

```sh
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/party-xr/tools/one-hand.mjs \
  --port 4410 --https-port 4411 --game thin-air --out output/xr-prototypes/hand/thin-air
```

Both XR checks can use a local copy of the IWER 2.9.2 browser bundle via `IWER_BUNDLE=/path/to/iwer.min.js`. Real-device comfort, occlusion, reach, optics and thermal performance still need a physical pass.

QA scripts can read `window.__partyXrHeadset` (`state`, `input` in world space, `local` in tracking space, `pose`, `frames`) on the headset page and `window.__partyXrMirror` (`pose`, `frames`) on the TV.

### Demo recorder

`tools/record-demo.mjs` makes one MP4 of a scripted session of any XR game: the TV mirror large, the wearer's own view and two phones beside it, each labelled, with the game's own sound effects as the soundtrack.

```sh
npm run build:isolated -- my-demo-run                         # a build nobody is serving
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/party-xr/tools/record-demo.mjs \
  --build my-demo-run --scenario packages/games/<id>/tools/demo.mjs --port 4412      # → output/xr-prototypes/<id>/demo.mp4
```

The recorder defaults to 1280 × 720 H.264 at 30 fps with a 120-second limit. Set the destination, rate and limit with `--out <file.mp4>`, `--fps 30` and `--max-seconds 120`. Add `--keep-frames` to retain the captures beside the video, or `--frames-only` for games with their own composer. The latter saves the captures, timeline and available soundtrack in `<file.mp4>.frames` and skips the generic layout.

**How it stays smooth on a machine that renders in software:** nothing runs in real time. The recorder starts the party server in its own process on a clock it owns, makes the room through the ordinary lobby, and then freezes every page's clock (Date, `performance.now`, timers, `requestAnimationFrame`). For each video frame it moves all the clocks on by exactly one thirtieth of a second, lets the server tick, lets each page run that slice, and takes the picture the compositor already drew (the DevTools screencast). Producing a frame may take a second; the video plays at true speed. Expect roughly ten to thirty minutes of work for a hundred seconds of video, depending on how busy the machine is.

A scenario is a module whose default export looks like this (see `packages/games/duck-duck-splat/tools/demo.mjs`):

```js
export default {
  game: 'my-game', title: 'My Game · XR prototype', phones: ['Sam', 'Bo'],       // viaPicker: 'XR Lab' for a QA fixture
  subtitle: 'A line for the top right', note: 'Two lines under the TV pane',      // both optional
  async lobby({ tv, headset, phones, click, readyPhone }) { /* real time, optional: change settings through the real UI; leave everyone Ready */ },
  async play(ctx) {
    await ctx.seconds(3);                         // show the lobby
    await ctx.tap(ctx.tv, 'Start game');
    await ctx.until(async () => (await readMyView(ctx.tv))?.phase === 'ready', 40);
    await ctx.standIn('tap');                     // the wearer pinches
    await ctx.standIn('look', 0.4, -0.2); await ctx.frame(10);
    await ctx.tap(ctx.phones[0].page, 'Throw');   // a button by its text; or { selector: '.my-map' }
  },
};
```

`ctx` has `tv`, `headset`, `phones: [{ name, page }]`, `frame(n)`, `seconds(s)`, `until(test, maxSeconds)`, `standIn(method, …args)`, `tap(page, text | { selector })`, `tapAt(page, x, y)`, `rect(page, target)` and `record(on)`.

Rules for `play`, because the pages are frozen:

- Time moves only when you call `ctx.frame`, `ctx.seconds` or `ctx.until`. A plain `sleep` shows nothing happening.
- Do not use Playwright's `click()`, `fill()` or `waitFor()`: they wait for animation frames a frozen page does not produce. `page.evaluate` is fine. Press things with `ctx.tap`, `ctx.tapAt` and `ctx.standIn`.
- Read state with `page.evaluate` (expose your public view on `window` from your scene, as Wall Gremlins does with `window.__wallGremlins`) and wait with `ctx.until`.
- A scripted wearer should hold its head still for a few frames before a pinch that matters to a head-motion measure, as a person does.
- The soundtrack needs your sounds to go through `XrSfx.play(name)`; the recorder logs the TV's and re-synthesizes them offline.

When it is done, extract frames and look at them: `ffmpeg -i demo.mp4 -vf fps=1/8 frame-%02d.png`.

## What is unverified without hardware

No XR hardware exists on the development machine. Until someone wears the glasses, these are unproven: session start on the real browser; frame rate in stereo; pinch as `select` and the hand ray; hand joints; permission prompts; how `additive` blending looks; hit test and anchors; audio in the headset; whether the 2D document reports hidden during a session (handled defensively, see above).

## Platform additions this package relies on

- `GameClientModule.sceneSeat(seat)`: per-seat scene policy (`packages/party-ui`, `packages/party-runtime/src/scene-policy.ts`, `apps/party-client/src/round-runtime.tsx`).
- `party-immersive` window event → `PartySession.immersive`: held input continues during a session (`packages/party-client/src/session.ts`, `apps/party-client/src/main.tsx`); `mountThreeScene` keeps drawing while presenting (`packages/party-3d`).
- Opt-in https listener and `secureUrls` in `/api/addresses` (`apps/party-server`).
