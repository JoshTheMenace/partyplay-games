# Teapot Tiptoe: design

A hide-and-seek prototype for XR glasses and phones. One person wears the glasses and is the seeker. Everyone else is a mouse in a dollhouse, steered from a phone and seen there in third person, with the seeker looming over the house as a giant. The TV mirrors what the seeker sees.

Scope: one dollhouse, one complete loop (join, mark the glasses, turns in rotation, results, replay). Nothing here has run on real glasses.

## The house

4.2 m by 3.0 m in its own measure (12.6 m², against 1.44 m² for the single parlour of the first version), seven rooms, ten doorways, five mouse holes.

| Row | Rooms | Props a mouse can pass for |
| --- | --- | --- |
| North | Kitchen, Parlour, Bedroom | teapot, cooking pot; teapot, books, plant; lamp, books |
| Middle | Hallway, the full width | boot, plant |
| South | Bathroom, Nursery, Garden (a low fence, not walls, on its outer sides) | rubber duck, loo rolls; toy blocks, rubber duck; watering can, plant, boot |

Walls are 26 cm tall and stop both movement and sight; doorways are gaps in them. Tables, beds and benches are canopies: a mouse fits under one, a disguise does not, and it hides what is under it from above. Each room has one **gadget**: kettle, gramophone, alarm clock, cuckoo clock, tap, jack-in-the-box, birdbath.

## The loop

1. **Handoff.** The TV names who wears the glasses. The wearer sits down, looks at the floor and pinches to put the house there. It starts 1.9 m across (45% size).
2. **Start.** The wearer pinches **Start** under the sign. Their own phone has a Start button in case the pinch is not recognised.
3. **Hide, 45 seconds.** A dust sheet covers the house in the glasses and on the TV. The server sends the seeker's screens nothing about it. Mice run in from the five mouse holes.
4. **Hunt, 45, 90, 120 or 150 seconds** (90 by default). A turn ends early when every mouse is caught.
5. **Recap, 9 seconds.** Everyone is shown where they hid. Then the next person wears the glasses. After everyone has had a turn the standings show and the platform round ends.

## Searching a big house from a chair

The wearer needs about 2 m by 2 m of clear floor and never has to stand. The house is handled with bare hands:

- **Pinch the floor and pull**: the point of the house under the hand stays under it, so the house slides past like a map.
- **Pinch with both hands**: the point between the hands stays between them, the house turns as they turn and grows as they part (28% to 100% size).
- **Turn** and **Size** on the sign: a quarter turn, and the next of four sizes (32, 45, 64, 90%). Big targets for when two-handed tracking is poor.
- **Move it**, between turns: pick the house up and put it down again.

Every button is on the sign, which floats past the far side of the house and rises between turns to make room for **Start** and **Move it**. Nothing floats over the house, so a pinch there is always for the floor or for a suspect.

**A poke and a slide are never confused.** A pinch is one thing from the moment it starts. If it starts while a suspect is ringed it can only poke, and it pokes when the pinch lets go still on that suspect; sliding off calls it off. If it starts on bare floor it can only slide. Two pinching hands cancel both.

The server judges sight from the head pose **in the house's own frame and measure**. The glasses hold an unscaled frame that carries the slide and the turn, with the scaled house inside it; the pose leaves in that frame divided by the house's size, together with the size. So moving, turning or resizing the house is the same to the rules as the wearer moving their head: pulling the house closer is leaning in.

## Rules

**Sight.** A mouse, prop, crumb or puff of dust is *in sight* when a straight line from the seeker's head reaches it without crossing a wall or furniture. Looking through a doorway works; so does looking over a wall from above, which is how a seated wearer sees most floors. A strip behind each wall, the floor under canopies and whatever a wardrobe covers stay hidden until the house or the head moves.

**The gaze.** The head direction is a cone of light, 7° either side, and its pool on the floor is never wider than 30 cm: from far away it does not cover a room. A mouse that keeps moving inside it, in sight, for about 0.7 seconds is **spotted**: it loses its disguise and its crumb and is exposed (shown through furniture, unable to disguise) for 3 seconds. Phones warn at 11°.

**Disguise.** A mouse can become the kind of prop nearest to it in the room it is in, so a disguise belongs where it stands. Still, it is sent to the seeker's screens exactly as a real prop is. Moving, it slides at a third of running speed.

**Crumbs.** Up to ten lie around the house, a new one every 4 seconds. They cannot be picked up during the hide, so those 45 seconds are for finding a spot, not for scoring unseen. Once the hunt is on a mouse picks one up by touching it, runs a little slower, and scores by reaching any mouse hole.

**Gadgets.** Stepping up to a room's gadget sets it off, once a turn for each mouse: 2 points, and 5 more for all seven. Everyone hears it and the seeker's screens show which.

**Leads for the seeker.** The house is too big to search blind, so mice give themselves away:

- a **squeak** shows a ripple near where it came from (blurred by up to 14 cm);
- a plain mouse **running flat out** leaves a puff of dust every 11 cm that lasts 4.5 seconds, drawn where the head has sight of it, and sets any **door** it runs through swinging. A tiptoe (a gentle push on the stick) or a sliding disguise leaves neither;
- a **gadget** names its room, and a crumb dropped in a **mouse hole** chimes there.

**Poke.** The nearest suspect within about 4° of the pointing ray is ringed. A mouse, disguised or not, is caught and out for the turn. A real prop costs 8 seconds. One poke every 0.7 seconds.

**Rattle.** Tables, beds and benches ring like suspects. Rattling one spots every mouse under it; an empty one costs 4 seconds.

**Scores.** Seeker: 5 a catch, 5 more for catching everyone, 1 a spotting. Hider: 2 a crumb, 2 a gadget, 5 for all seven, 1, 2 or 3 a squeak (from cover, in sight, inside the gaze), 3 for surviving. Scores belong to people; the glasses are a device seat with no score.

**Computer mice** fill the house up to a chosen number of hiders (0 to 6, 4 by default; always at least one when nobody else hides). They are quarry and company, not rivals: they score nothing, the TV lists them without a number, and they have no row in the final standings or the results. One seat alone is told how many it caught. They do one or two jobs a turn (a crumb, sometimes a gadget), which are leads for the seeker, and then lurk. In the balance test a person who only fetches crumbs makes about 32 points in a 90 second turn.

## What each screen is sent

| Screen | Sent |
| --- | --- |
| TV and glasses (the public view) | The seeker's head pose and the house's size; props, mice, crumbs and dust **in sight of the head on this tick**, real and pretend props in one list with random ids; clock; scores; events. Nothing about the house during the hide. Everything after the turn ends. |
| A hider's phone | The public view plus every mouse, prop and crumb, its own state and how closely it is watched. |
| The wearer's own phone | The public view only. It is the seeker's device too. |

Sight is decided on every simulation tick and nothing lingers. Real props go through the same test as pretend ones, so coming into view does not give a pretend prop away, and a pretend prop gets a fresh id each time it disguises. A poke is accepted for half a second after its target was last shown. Events that are sounds are leads and are sent wherever they happen: a squeak (blurred), a gadget, a door, a mouse hole. None of them says which mouse.

The rule is tested on every tick of every rule test (`tests/harness.ts` `check()`): no mouse, prop, crumb or puff out of sight is in the seeker's view, the wearer's phone is exactly the empty seeker view, and nothing is sent before the hunt. `tests/room.test.ts` repeats it over real sockets.

## A hider's phone

The mouse is followed from 0.9 m behind (in the house's measure) and above, looking down at 40°. Dragging the picture turns the camera and tilts it between 8° and 64°; tilted low it looks up over the walls. **The stick is relative to the camera**: up the screen is away from it. Anything between the camera and the mouse is cut away in a dithered disc around the mouse. Floor the seeker cannot see lies under a soft shadow, the gaze is a pool of light with its cone, and the seeker is drawn as a giant from the mirrored head pose: head in glasses, shoulders, hands, pointing ray (head and shoulders 1.4 times life size, because a phone is small).

Under the gaze the status bar says FREEZE, the border flashes, the phone buzzes, and when the stick is let go the camera drops behind the mouse and looks up at the giant. A small map sits in the corner with everything the old top-down map showed. The map is the whole view where WebGL is missing, where the 3D view fails to start, or when the player chooses **Map view**.

Budget for a mid-range phone: about 25 draw calls, no shadow maps, pixel ratio capped at 1.5 (1 on the low graphics setting), drawn 30 times a second, three.js loaded only by a phone that hides.

## Frames and scale

Metres, +Y up, −Z north, right-handed (WebXR axes). The origin is the middle of the house floor: x ∈ [−2.1, 2.1], z ∈ [−1.5, 1.5]. A mouse is 6 cm long, props about 9 cm tall, walls 26 cm.

Simulation 30 Hz, snapshots 30 Hz. The headset's held input is `{ pose, scale }`: the packed pose from `party-xr` in the house's frame and measure, and the size the wearer shows the house at. A phone's stick is held input; start, poke (a suspect's id, or a table's), disguise and squeak are actions carrying the turn number. The TV scales the mirror's rig by one over the size, so its outside view shows the wearer at giant scale.

## Roster

The glasses plus one to ten phones (`players` 1 to 11). One seat alone is the glasses playing one turn against computer mice. Tested rosters are listed in the README.

## Modules

| File | Role |
| --- | --- |
| `src/model.ts` | Shared, pure: rooms, walls, doors, furniture, holes, gadgets, sight and cone maths, aim, view types and their unpackers. |
| `src/sim.server.ts` | State, a turn, movement, sight, spotting, leads, scoring, the public and private projections. |
| `src/bot.ts` | Computer mice: routes across a floor grid through the doorways, a job or two, disguise in sight, freeze when watched. |
| `src/server.ts` | `GameRules` wiring and input, action and settings validation. |
| `src/client.tsx` | Client module: lobby (party-xr's), settings, instructions, results. |
| `src/hud.tsx` | Words every screen shares (headline, news, standings) and the TV's HUD. |
| `src/phone.tsx`, `src/phone3d.tsx`, `src/map.ts` | The hider's controller: the third-person view (lazy), the corner map and map fallback, stick, Disguise, Squeak. |
| `src/scene.tsx` | One scene for both roles: `mountXrHeadset` for the glasses (placing, sliding, turning, sizing, aim and poke, the sign), `mountXrMirror` for the TV. |
| `src/house.ts`, `src/giant.ts` | The 3D house built in code (floors, walls, furniture, instanced props, mice, crumbs, dust, doors, the gaze light) and the seeker as a giant. No downloaded assets. |
| `src/audio.ts` | Synthesised effects (party-xr's `XrSfx`). |
| `dev/` | The real scene and rules in a page with no room server (`sandbox.tsx`). |
| `tools/` | Browser drivers, the acceptance flow, a socket phone for big rooms and the demo recorder. |

## Decisions

- **Move the house, not the wearer.** A house big enough to hide in is bigger than a safe play space. Sliding it like a map keeps the wearer seated and makes "which room am I searching" a deliberate act the mice can read.
- **The pose is in the house's frame, divided by its size.** One rule ("what can this head see") then covers leaning, sliding, turning and resizing, and neither the server nor the TV needs to know where the house stands in the room.
- **A capped pool, not a bare cone.** Shrinking the house would otherwise turn the gaze into a floodlight.
- **Walls block sight.** In the one-room version they did not. Here they are what makes rooms, doorways and "pull it closer and look over the wall" matter.
- **Sight is occlusion only, not field of view.** Culling by view direction would make props pop in and out on the TV and would tell real from pretend.
- **Leads cost the mouse nothing unless it hurries.** Dust and doors come only from running flat out as a plain mouse, so the fast way to points is the loud one.
- **Computer mice score nothing.** They did score at first, and in real-room runs a computer mouse that survived every turn finished above the people, who each hide one turn fewer than it does. A stand-in should never win, so it is quarry only.
- **Buttons on the sign, not over the house.** Start used to float over the middle of the house, where a pinch meant for the floor behind it did nothing.
- **A wrong poke costs time, not a life.** Hand pinches misfire; a time cost survives that, a limited stock of pokes would not.
- **Spotting needs a stare.** Human reaction plus network delay is about 0.4 seconds, so anything faster punishes the phone, not the player.
- **Caught is out for the turn.** Turns are short and the catch should matter.
- **The turn starts with a button, not any pinch.** The pinch that puts the house down would otherwise start the clock.
- **The phone's camera swings to the giant only with the stick let go.** The stick is relative to the camera, so turning the camera under a held stick would steer the mouse.
- **Phone buttons act on pointer-down.** Browsers send `click` only for the first finger, and the first finger is on the stick.
