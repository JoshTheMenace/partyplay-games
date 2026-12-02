# Teapot Tiptoe: design

A hide-and-seek prototype for XR glasses and phones. One person wears the glasses and is the seeker. Everyone else is a mouse in a dollhouse parlour, steered from a phone. The TV mirrors what the seeker sees.

Scope: one room, one complete loop (join, mark the glasses, turns in rotation, results, replay). Nothing here has run on real glasses.

## The loop

1. **Handoff.** The TV names who wears the glasses. The wearer puts them on, looks at the floor or a table and pinches to put the parlour down (about 1.2 m across). They can pick it up and put it down again before the turn.
2. **Start.** The wearer pinches the bell. Their own phone has a Start button in case the pinch is not recognised.
3. **Hide, 7 seconds.** A dust sheet covers the parlour in the glasses and on the TV. The server sends the seeker's screens nothing about the room. Mice run out of the two mouse holes.
4. **Hunt, 45, 90 or 120 seconds.** The seeker leans, crouches and walks around the parlour. A turn ends early when every mouse is caught.
5. **Recap, 8 seconds.** Survivors are revealed where they stood. Then the next person wears the glasses. After everyone has had a turn the standings show and the platform round ends.

## Rules

**Sight.** The server knows the seeker's head position in the parlour's own frame. A mouse or prop is *in sight* when a straight line from the head reaches it without crossing furniture. Tables hide what is under them from above and show it to a seeker who crouches. Walls never hide anything: they are drawn from the inside only, so the seeker can look in from any side.

**The gaze.** The seeker's head direction is a cone of light, 7° either side. A mouse that keeps moving inside the cone, in sight, for about 0.7 seconds is **spotted**: it flashes, loses its disguise and its crumb, and is exposed (shown through furniture, unable to disguise) for 2.6 seconds. A fast sweep of the head spots nobody; a stare does. Phones warn at 11°, so a hider has time to let go of the stick.

**Disguise.** A mouse can become the kind of prop nearest to it: a teapot, a stack of books or a plant. Disguised and still, it is sent to the seeker's screens exactly as a real prop is. Disguised and moving, it is a teapot sliding across the floor at a third of running speed. A disguise does not fit under a table.

**Crumbs.** Five crumbs lie around the room, some in the open and some under tables. A mouse picks one up by touching it and scores by carrying it to either mouse hole. Crumbs are public: the seeker sees them vanish.

**Squeak.** A hider can squeak every 7 seconds. The seeker hears it from roughly the right place and sees a ripple there (the server blurs the position by up to 10 cm). It pays 1 point from cover, 2 in sight, 3 inside the gaze cone.

**Poke.** The seeker points (hand ray, or head gaze) and pinches. Aim is forgiving: the nearest suspect within about 4° of the ray is chosen and ringed before the pinch. A mouse, disguised or not, is caught and out for the turn. A real prop costs 6 seconds. Pokes are limited to one every 0.7 seconds; pinching at nothing costs nothing.

**Scores.** Seeker: 3 per catch, plus 2 for catching everyone. Hider: 2 per crumb, squeak points, 3 for surviving the turn. Scores belong to people; the glasses are a device seat with no score. Computer mice fill the room up to three hiders and are listed apart.

## What each screen is sent

| Screen | Sent |
| --- | --- |
| TV and glasses (the public view) | The seeker's head pose; props and mice **in sight of the head**, real and pretend props in one list with random ids; crumbs; clock; scores; blurred squeaks. Nothing about the room during the hide. Everything after the turn ends. |
| A hider's phone | The public view plus every mouse, its own state and how closely it is watched. |
| The wearer's own phone | The public view only. It is the seeker's device too. |

Real props go through the same sight test as pretend ones, so appearing from behind the sofa does not give a pretend prop away. A pretend prop gets a fresh id each time it disguises. Sight is decided on every simulation tick and nothing lingers: a mouse that ducks behind the sofa is gone from the next snapshot. (A first version kept a sighting for 200 ms to avoid flicker; the room test caught it sending the hidden position.) A poke is still accepted for half a second after its target was last shown, so the seeker is not punished for the delay. What still tells them apart is what the seeker's eyes can see: a prop that moves, or one that was not there before.

## Frames and scale

Metres, +Y up, −Z north, right-handed (WebXR axes). The origin is the middle of the parlour floor; the floor is x, z ∈ [−0.6, 0.6]. The headset reports its head pose in this frame, so the server and the TV never need to know where in the real room the parlour stands. A mouse is 6 cm long, props 7 to 11 cm tall, the sofa 16 cm: readable at arm's length and in the mirror.

Simulation 30 Hz, snapshots 20 Hz. The headset's pose is held input (the packed pose from `party-xr`); a phone's stick is held input; start, poke, disguise and squeak are actions carrying the turn number.

## Roster

The glasses plus up to eight phones (`players` 1 to 9). One seat alone is the glasses playing against three computer mice. Tested rosters are listed in the README.

## Modules

| File | Role |
| --- | --- |
| `src/model.ts` | Shared, pure: room, furniture, sight and cone maths, aim, view types and their unpackers. |
| `src/sim.server.ts` | State, a turn, movement, sight, spotting, scoring, the public and private projections. |
| `src/bot.ts` | Computer mice: path on a grid, carry crumbs, disguise in sight, freeze when watched, sometimes too greedy. |
| `src/server.ts` | `GameRules` wiring and input, action and settings validation. |
| `src/client.tsx` | Client module: lobby (party-xr's), settings, instructions, results. |
| `src/hud.tsx` | Words every screen shares (headline, news, standings) and the TV's HUD. |
| `src/phone.tsx`, `src/map.ts` | The hider's controller: a top-down map with shadows and the gaze, stick, Disguise, Squeak. |
| `src/scene.tsx` | One scene for both roles: `mountXrHeadset` for the glasses (placing, in-world sign and buttons, aim and poke), `mountXrMirror` for the TV. |
| `src/parlour.ts` | The 3D parlour built in code: room, furniture, instanced props, mice, crumbs, confetti, the gaze light, markers. |
| `src/audio.ts` | Synthesised squeak, sting, catch, boing, bell, tick (party-xr's `XrSfx`). |
| `dev/` | The real scene and rules in a page with no room server (`sandbox.tsx`), and the recorder's four-view stage (`demo.tsx`). |
| `tools/` | Browser drivers, the acceptance flow and the demo recorder. |

## Decisions

- **A cone, not a fixed pool.** Leaning in close narrows the watched patch and frees the rest of the room; standing back covers more but shows less. That trade is the seeker's whole game.
- **Sight is occlusion only, not field of view.** Culling by view direction would make props pop in and out on the TV and would tell real from pretend.
- **A wrong poke costs time, not a life.** Hand pinches misfire; a small time cost survives that, a limited stock of pokes would not.
- **Spotting needs a stare.** Human reaction plus network delay is about 0.4 seconds, so anything faster punishes the phone, not the player.
- **Caught is out for the turn.** Turns are short and the catch should matter. A respawn would be the first thing to try if waiting proves dull.
- **The turn starts with a button, not any pinch.** The pinch that puts the parlour down would otherwise start the clock. The headset reports itself as not worn until the parlour stands somewhere (`headset.ready`), and the turn director is given no selects: a pinch on “Move it” while the turn is ready would start it too.
- **The wearer's sign floats on the far side of the room.** A head-level HUD is out of view while looking down at the floor, so the clock sits just above the far wall and turns to face the wearer as they walk round.
- **Phone buttons act on pointer-down.** Browsers send `click` only for the first finger, and the first finger is on the stick.
