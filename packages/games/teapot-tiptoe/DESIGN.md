# Teapot Tiptoe: design

Hide and seek for XR glasses and phones. One person wears the glasses and is the seeker: a giant over a toy house on the floor. Everyone else is a mouse in that house, steered from a phone and seen there in 3D from above and behind, with the seeker looming over the walls. The TV mirrors what the seeker's head can see. Whoever joins as the glasses is the seeker in every hunt; a whole evening is one platform round.

Nothing here has run on real glasses. What was tested, and how, is in the [README](README.md).

## The houses

Every house is 4.2 m by 3.0 m in its own measure, with 26 cm walls that stop movement and sight and doorways that are gaps in them. `src/houses.ts` holds all four plans. They share rules, routes and builders.

| House | Rooms | Doorways | Mouse holes | Gadgets (one a room) |
| --- | --- | --- | --- | --- |
| **The Dollhouse**: seven snug rooms and a garden | Kitchen, Parlour, Bedroom, Hallway, Bathroom, Nursery, Garden | 10 | 5 | kettle, gramophone, alarm clock, cuckoo clock, tap, jack-in-the-box, birdbath |
| **Cheddar Keep**: eight chambers round an open courtyard | Scullery, Great Hall, Armoury, Chapel, Courtyard, Bedchamber, Dungeon, Gatehouse, Treasury | 12 | 6 | cauldron, gong, anvil, bell, well, harp, chains, portcullis, treasure |
| **Tick-Tock Toys**: an open shop floor, aisles, a window and a back room | Stockroom, Workshop, Office, Tearoom, Toy Aisle, Game Aisle, Window | 7 | 6 | jack-in-the-box, robot, telephone, music box, drum, train, till |
| **Grand Macaron**, a hotel with two wings | Bakehouse, Honeymoon suite, Nursery, Spa, Parcel office, Grand lobby, Reading room, Palm court, Tea lounge, Music hall, Ballroom | 16 | 7 | kettle, alarm clock, music box, tap, till, bell, cuckoo clock, birdbath, telephone, harp, gramophone |

Each house has distinct sight lines. The Dollhouse has many small rooms, the Keep has an open middle the seeker can always see, and the toy shop has long aisles with shelves to stand behind. In Grand Macaron you can risk a beeline through the lobby or weave through connected suites out of sight. **House tour** (the default) plays a different house each turn and cycles after four.

Twenty kinds of prop stand about (teapot, books, plant, cooking pot, rubber duck, toy blocks, boot, watering can, lamp, loo rolls, goblet, helmet, candle, keg, crown, toy robot, ball, drum, teddy, rocket); each room has the kinds that belong in it, at least three props a room, more in a crowd (24 to 54). Tables, beds, benches, carts, tents and the like are **canopies**: a mouse fits under one, a disguise does not, and it hides what is under it from above.

## The loop

1. **Handoff.** The TV and the phones name the wearer: the player who joined as the glasses, every time. The wearer sits down and looks at the floor; a pinch, or a steady look of three seconds, puts the house there. It starts 1.85 m across (44% size).
2. **Start.** The wearer pinches **Start** under the sign. After 45 seconds of sitting ready the turn starts by itself, so a pinch the cameras miss cannot hold up the room.
3. **Hide: 45 seconds, always.** 60 and 90 are on offer; nothing shorter is, and nothing ends it early (it is the first part of the turn's own clock, which only stops while the glasses are off). A dust sheet covers the house in the glasses and on the TV, and the server sends the seeker's screens nothing about the house.
4. **Hunt: 45, 90, 120 or 150 seconds** (90 by default). It ends early when every mouse is caught.
5. **Recap, 9 seconds.** Everyone is shown where they hid. Then the same wearer's next hunt is called ("Hunt 2 of 2"). After the last one the standings show for 9 seconds and the platform round ends.

### The 45 seconds, designed

The hide is the longest stretch in which the wearer cannot play the real game, so it is their lesson, and it is the mice's planning time.

- **The wearer warms up on the dust sheet.** Dust bunnies sit on it one at a time. The first is in the middle, in easy reach: look, point, pinch. The later ones are anywhere, so the wearer has to slide the house to reach them. Three pops earn a second **Shake** for the hunt and seven a third, so the practice pays. Sliding, **Size** and **Turn** all work under the sheet, and the sign prompts whichever of pop, slide and size the wearer has not done yet. A first-time wearer has poked, slid and resized before the hunt starts, in well under half a minute, without reading anything.
- **The mice scout.** Try a disguise and visit two separate gadget pads in either order to earn Velvet paws. Only your phone gets that progress and a route to the next pad. The hunt starts with five seconds of silent running if you earned it. Actual sprinting consumes the time and suppresses dust and swinging doors. Crumbs, gadgets, exposure, the gaze and Shake still work normally. The warm-up gives no points and never shortens the hide.
- **The TV** says "No peeking", counts down, and counts the wearer's pops. In AR the wearer can see the TV: it shows the sheet.

## Searching a big house from a chair

The wearer needs about 2 m by 2 m of clear floor and never has to stand. The glasses have no controllers: every input is a head pose, a pointing hand or a pinch.

- **Pinch the floor and pull**: the point of the house under the hand stays under it, so the house slides past like a map.
- **Pinch with both hands**: the point between the hands stays between them, the house turns as they turn and grows as they part (28% to 100%).
- **Turn** and **Size** on the sign: a quarter turn, and the next of four sizes (32, 44, 64, 90%). Big targets for when two-handed tracking is poor.
- **Move it**, between turns: pick the house up and put it down again.
- **Shake**, in the hunt: see below.
- **Tune**, between turns: the tuning table, one number at a time.

Every button is on the sign, which floats past the house's far edge wherever the house has been slid, turned or stretched to, at a height the wearer can tune, so the clock and the buttons sit with the far rooms near the middle of a narrow view. Nothing floats over the house: a pinch there is always for the floor or for a suspect. Buttons are 19 to 50 cm wide with 4° of aim help and take precedence over what is behind them.

**A poke and a slide are never confused.** A pinch is one thing from the moment it starts. If it starts while a suspect is ringed it can only poke, and it pokes when the pinch lets go still on that suspect; sliding off calls it off. If it starts on bare floor it can only slide. Two pinching hands cancel both.

**A lost hand is not a mistake.** Tracking sees hands only in front of the cameras. A hand that disappears mid-pinch ends a slide where it is and cancels a poke; nothing costs time unless a pinch was completed on a real prop.

The server judges sight from the head pose **in the house's own frame and measure**. The glasses hold an unscaled frame that carries the slide and the turn, with the scaled house inside it; the pose leaves in that frame divided by the house's size, together with the size. So moving, turning or resizing the house is the same to the rules as the wearer moving their head: pulling the house closer is leaning in.

## Rules

**Sight.** A mouse, prop, crumb or puff of dust is *in sight* when a straight line from the seeker's head reaches it without crossing a wall or furniture. Looking through a doorway works; so does looking over a wall from above, which is how a seated wearer sees most floors. A strip behind each wall, the floor under canopies and whatever a wardrobe covers stay hidden until the house or the head moves.

**The gaze.** The head direction is a cone of light, 7° either side, and its pool on the floor is never wider than 30 cm: from far away it does not cover a room. A mouse that keeps moving inside it, in sight, for about 0.7 seconds is **spotted**: it loses its disguise and its crumb and is exposed (shown through furniture, unable to disguise) for 3 seconds. Phones warn at 11°.

**Disguise.** A mouse can become the kind of prop nearest to it in the room it is in, so a disguise belongs where it stands. Still, it is sent to the seeker's screens exactly as a real prop is. Moving, it slides at a third of running speed.

**Crumbs.** Ten or more lie around the house (more in a crowd), a new one every few seconds once the hunt is on. A mouse picks one up by touching it, runs a little slower, and scores 3 by reaching any mouse hole. **The golden crumb** appears 16 seconds into the hunt, far from every hole, and its room is announced to everybody, the seeker included: 9 points for whoever dares, and another one 26 seconds after it gets home.

**Gadgets.** Stepping up to a room's gadget sets it off, once a turn for each mouse: 2 points, and 5 more for all of a house's gadgets. Everyone hears it and the seeker's screens show which.

**Leads for the seeker.** The house is too big to search blind, so mice give themselves away:

- a **squeak** shows a ripple near where it came from (blurred by up to 14 cm);
- a plain mouse **running flat out** leaves puffs of dust that last 4.5 seconds, drawn where the head has sight of them, and sets any **door** it runs through swinging. A tiptoe (a gentle push on the stick) or a sliding disguise leaves neither;
- a **gadget** names its room, and a crumb dropped in a **mouse hole** chimes there.

**Poke.** The nearest suspect within about 4° of the pointing ray is ringed. A mouse, disguised or not, is caught. A real prop costs 8 seconds. One poke every 0.7 seconds.

**Rattle.** Tables, beds, benches and the other canopies ring like suspects. Rattling one spots every mouse under it; an empty one costs 4 seconds.

**Shake.** One pinch on the sign and the whole house rattles for 1.3 seconds: the phones buzz and say "Shake! Freeze!". When it lands, every mouse still on the move yelps (a ripple near it, on the seeker's screens too) and loses its disguise. The ones that froze in time are safe. One Shake a turn, up to three with the warm-up.

**Ghosts.** A caught mouse is not out of the evening's fun: it comes back as a ghost that floats through walls. Next to a real prop it can **Haunt**: it takes hold of the prop and slides it about for 2.6 seconds, which to the seeker is a disguised mouse on the move. If the seeker pokes that prop within 7 seconds the ghost scores 3 ("Fooled!") and the seeker has lost the 8 seconds of a wrong poke. A ghost's squeak is a decoy: it sounds the same and pays nothing. Five seconds' rest between haunts.

**House rules**, chosen by the host:

- **Classic.** As above.
- **Lights out.** The house is dark. The seeker's screens are sent only what stands within 62 cm of the middle of the gaze: a torch. Dust, doors and noises matter far more.
- **Crumb feast.** Twice the crumbs, twice as often: a scramble that favours bold mice.

**Scores.** Seeker: a catch pays 3 in a small house and less in a crowd (12 divided by the number of hiders, between 1 and 3), 5 more for catching everyone, 1 for the first spotting of each mouse. The glow lasts three seconds. Rattling again during the glow keeps the same target and time limit. Hider: 3 a crumb, 9 the golden one, 2 a gadget, 5 for all of them, 1, 2 or 3 a squeak (from cover, in sight, inside the gaze), 3 for fooling the seeker as a ghost, 5 for surviving. Scores belong to people; the glasses are a device seat with no score.

**Computer mice** fill the house up to a chosen number of hiders (0 to 6, 4 by default; always at least one when nobody else hides). They are quarry and company, not rivals: they score nothing, the TV lists them without a number, and they have no row in the final standings or the results. One seat alone is told how many it caught. They do one or two jobs a turn, run out of sight, tiptoe in it, freeze when the gaze comes near, are sometimes too greedy to stop, and haunt a prop now and then once caught.

## Who plays, and how many

The glasses are one seat, and whoever joined as them is a player: the giant in every hunt, with a name, a colour and a row in the standings. **Up to 32 people** join on phones (`players` 1 to 33) and nobody on a phone is ever given the glasses. Everybody on a phone hides at once, so a full house is 32 mice in one 12.6 m² house: about one mouse to 0.4 m² of floor, with 54 props to hide among and six holes to queue at. Past that the houses have nowhere left to hide and a phone's own mouse is hard to pick out, so 32 is where the roster stops; the platform's ceiling is 64.

**Hunts for the giant** sets how many hunts the one wearer plays (1 to 4; 2 by default, about 5 minutes). Nothing remembers who wore, so Play again keeps the same giant. In a crowd the stock of props and crumbs grows, dust trails thin out, and a catch pays less, so a turn with the glasses pays about the same at every room size (measured: README).

## A real party

- **A phone that sleeps, locks or drops.** After 3 seconds without it, its mouse is minded by the computer until the phone returns. It drops any crumb, hides and freezes. It cannot pick up food, trigger gadgets, haunt or score while the computer is in charge. The player keeps points already earned.
- **A phone that reloads** comes back to the same seat and the same mouse.
- **The glasses come off, or the session ends.** The clock, house and mouse abilities freeze at the first missed sample. The screens show Paused. An interruption over 2.5 seconds requires a steady headset for 600 ms to resume. A session can be ended and entered again mid-evening: the house is put down again and the turn carries on. Ninety seconds unworn in a turn ends that turn.
- **Nobody puts the glasses on.** Once they have been off a head for a minute before a hunt starts, the phones are offered **Skip this hunt** ("… is not coming?"). It moves to the same giant's next hunt, or to the results. No phone can start, end or skip a hunt while the glasses are on a head.
- **Late joiners** watch the game in progress (the platform tells them "You are watching this round") and play from the next game. **Leavers**: their mouse carries on by itself for the turn. Before **Play again** the platform's lobby asks the host to remove a leaver's seat.
- **Long names and small screens.** A name of sixteen wide letters wraps or is cut short on every screen, never pushing anything off it. A phone's view starts under the platform's bar even when a long name wraps that bar onto two rows. The results put 32 names in four columns on a TV; the finale shows the top nine and says the rest are on the phones, where each phone leads with its own place.
- **Between games** the host can change house, house rule, times, the number of turns, music and tuning; Play again keeps the room.

## Tuning for real glasses

Every number that depends on real hands and real optics is in one table, `TUNE_SPEC` in `src/model.ts`, with a range, a step and a sentence saying which way to turn it for which symptom. The same table is shown in two places, and neither needs code:

- **On the host screen**: Settings, Game rules, "First-run tuning for real glasses". Values travel with the room's settings.
- **In the glasses**: **Tune** on the sign between turns. One number at a time with Prev, Less, More, Next, Defaults and Done as pinch buttons. A change applies at once, for everybody.

Four of the fifteen are rules the server judges by (gaze cone, light pool, stare to spot, poke grace); the rest belong to the glasses (aim help, pinch hold, hand smoothing, house smoothing, house size and distance, gaze-to-place time, sign height, marker boldness, house brightness, sound in the glasses). What a pair of glasses was tuned to is remembered on that device and comes back the next evening, until Defaults.

Nothing the wearer must read depends on a dark fill: on see-through lenses black is transparent. Text on the sign and the sheet is light on a saturated panel or dark on a bright one, rings and the light pool are bright with a boldness control, and the house's own brightness can be raised against a bright room.

## What each screen is sent

| Screen | Sent |
| --- | --- |
| TV and glasses (the public view) | The seeker's head pose and the house's size; props, mice, crumbs and dust **in sight of the head on this tick** (in Lights out, also inside the torch), real and pretend props in one list with random ids; clock; scores; events. Nothing about the house during the hide. Everything after the turn ends. |
| A hider's phone | The public view plus every mouse, prop and crumb, its own state and how closely it is watched. |

Sight is decided on every simulation tick and nothing lingers. Real props go through the same test as pretend ones, so coming into view does not give a pretend prop away, and a pretend prop gets a fresh id each time it disguises. A haunted prop is a real prop to the seeker's screens: no flag says a ghost is moving it. A poke is accepted for half a second after its target was last shown. Events that are sounds are leads and are sent wherever they happen: a squeak and a yelp (blurred), a gadget, a door, a mouse hole, the golden crumb's room. None of them says which mouse.

The rule is tested on every tick of every rule test (`tests/harness.ts` `check()`): no mouse, prop, crumb or puff out of sight is in the seeker's view, the wearer is always the glasses seat and no phone is ever sent the seeker's part, and nothing is sent before the hunt. `tests/room.test.ts` repeats it over real sockets.

## A hider's phone

The camera follows the mouse from 0.61 m behind and above. It eases back to 0.83 m while the giant watches. A cutaway centered on the moving mouse keeps it visible under furniture. A gold arrow on the minimap follows the camera. Dragging the picture turns the camera and tilts it; tilted low it looks up over the walls. **The stick is relative to the camera**: up the screen is away from it. Anything between the camera and the mouse is cut away in a dithered disc around the mouse. Floor the seeker cannot see lies under a soft shadow, the gaze is a pool of light with its cone, and the seeker is drawn as a giant from the mirrored head pose: head in glasses, shoulders, hands, pointing ray.

Under the gaze the status bar says Freeze, the border flashes, the phone buzzes, and when the stick is let go the camera drops behind the mouse and looks up at the giant. A small map sits in the corner. The map is the whole view where WebGL is missing, where the 3D view fails to start, or when the player chooses **Map view**.

Two thumbs: the stick on the left; **Squeak** and **Disguise** (or, for a ghost, **Haunt**) on the right, acting on pointer-down so they work while the other thumb holds the stick. Budget for a mid-range phone: instanced props and mice, no shadow maps, pixel ratio capped at 1.5 (1 on the low graphics setting, and a phone that goes two seconds under twenty frames a second drops to 1 by itself), three.js loaded only by a phone that hides. Measured costs are in the README.

## Sound

Every event has its own synthesized sound (`src/audio.ts`, 47 of them: each gadget of each house, catch, miss, spot, squeak, yelp, door, dust-bunny pop, the rumble and the thump of a Shake, fooled, golden crumb, crumb home, skip, clock ticks, the sheet lifting, time, and five cues for the room between turns: the giant called up for a hunt, the giant's two footfalls when the house is on the floor and the glasses are on, a hunt held up because the glasses came off, the hunt let go again, and a fanfare for the final standings). A haunted prop is silent on purpose: a sound would tell the seeker which prop is the ghost's. The TV plays all of them, the events panned to where they happened, with a quiet three-part music bed (tiptoe steps for the hide, a walking bass for the hunt, a hurry for the last ten seconds) that the host can switch off. The glasses play the wearer's own pokes and the clock by default, every event or nothing by the tuning table, so a TV in the same room does not echo; the cues between turns and the music are the TV's alone. `tools/sound-check.mjs` renders every sound offline and fails on clipping, on a sound far louder or quieter than the rest, on music that is not well under the effects, and on two event sounds too alike to tell apart.

## Frames and scale

Metres, +Y up, −Z north, right-handed (WebXR axes). The origin is the middle of the house floor: x ∈ [−2.1, 2.1], z ∈ [−1.5, 1.5]. A mouse is 6 cm long, props about 9 cm tall, walls 26 cm.

Simulation 30 Hz, snapshots 30 Hz. The headset's held input is `{ pose, scale }`: the packed pose from `party-xr` in the house's frame and measure, and the size the wearer shows the house at. A phone's stick is held input; start, pass, poke (a suspect's id, a table's or a dust bunny's), shake, disguise, squeak, haunt and tune are actions carrying the turn number. Who is playing and the tuning travel only when they change (`rev`). The TV scales the mirror's rig by one over the size, so its outside view shows the wearer at giant scale.

## Modules

| File | Role |
| --- | --- |
| `src/model.ts` | Shared, pure: measures, rules' numbers, the tuning table, sight and cone maths, aim, holding the house, view types and their unpackers. |
| `src/houses.ts` | The four plans (rooms, walls, doorways, furniture, holes, gadgets), the floor grid, routes through the doorways. |
| `src/sim.server.ts` | State, a turn, movement, sight, spotting, leads, ghosts, the Shake, scoring, the public and private projections. |
| `src/bot.ts` | Computer mice, their ghosts, and the mind that hides a person's mouse while their phone is away. |
| `src/server.ts` | `GameRules` wiring and input, action and settings validation. |
| `src/client.tsx`, `src/tune.tsx` | Client module: lobby (party-xr's), settings with the tuning table, instructions, results. |
| `src/hud.tsx` | Words every screen shares (headline, news, standings) and the TV's HUD. |
| `src/phone.tsx`, `src/phone3d.tsx`, `src/map.ts` | The hider's controller: the third-person view (lazy), the corner map and map fallback, stick, Disguise, Squeak, Haunt. |
| `src/scene.tsx` | One scene for both roles: `mountXrHeadset` for the glasses (placing, sliding, turning, sizing, aim and poke, the sign, Tune), `mountXrMirror` for the TV. |
| `src/build.ts`, `src/house.ts`, `src/giant.ts`, `src/night.ts` | Every model, built in code: walls, furniture, the twenty props, mice, the dust bunny; the house as three draw calls and instances; the seeker as a giant. No downloaded assets. |
| `src/audio.ts` | Synthesized effects and the music bed (party-xr's `XrSfx`). |
| `dev/` | The real scene and rules in a page with no room server (`sandbox.tsx`), and the page that draws the catalogue cover (`cover.tsx`). |
| `tools/` | Browser drivers, the stepped-clock rig, the acceptance flow, a socket phone for big rooms, the balance and triangle counts, the sound check, the cover and the demo recorder. |

## Decisions

- **Move the house, not the wearer.** A house big enough to hide in is bigger than a safe play space. Sliding it like a map keeps the wearer seated and makes "which room am I searching" a deliberate act the mice can read.
- **The pose is in the house's frame, divided by its size.** One rule ("what can this head see") then covers leaning, sliding, turning and resizing, and neither the server nor the TV needs to know where the house stands in the room.
- **The hide cannot be shortened.** The owner's rule. It is part of the turn's clock rather than a phase of its own, so there is no code path that skips it, and the settings refuse anything under 45.
- **The warm-up pays.** A lesson nobody has to take is skipped; a second Shake is worth 3 seconds of anybody's attention.
- **A steady look places the house.** The first pinch of the evening is the one most likely to be missed, and before the house is down there is nothing else to do: three seconds of looking at one spot does it too (tunable, 0 for pinch only).
- **A capped pool, not a bare cone.** Shrinking the house would otherwise turn the gaze into a floodlight.
- **Sight is occlusion only, not field of view.** Culling by view direction would make props pop in and out on the TV and would tell real from pretend.
- **Leads cost the mouse nothing unless it hurries.** Dust and doors come only from running flat out as a plain mouse, so the fast way to points is the loud one.
- **Ghosts, not spectators.** Turns are short but a mouse caught in the first ten seconds of a 150-second hunt would otherwise sit out most of it. A ghost can still score, only by fooling the seeker, and its tool is the game's own question: which of these props is real?
- **A Shake rewards the wearer for learning, and punishes greed, not hiding.** A mouse that is still is always safe from it.
- **A catch pays less in a crowd.** Thirty-one mice are far easier to find than three; without this the glasses would be worth five turns as a mouse.
- **Computer mice score nothing.** They did score at first, and in real-room runs a computer mouse that survived every turn finished above the people. A stand-in should never win, so it is quarry only.
- **Buttons on the sign, not over the house.** A pinch meant for the floor behind a floating button did nothing.
- **A wrong poke costs time, not a life.** Hand pinches misfire; a time cost survives that, a limited stock of pokes would not.
- **Spotting needs a stare.** Human reaction plus network delay is about 0.4 seconds, so anything faster punishes the phone, not the player.
- **The turn starts with a button, not any pinch.** The pinch that puts the house down would otherwise start the clock.
- **The phone's camera swings to the giant only with the stick let go.** The stick is relative to the camera, so turning the camera under a held stick would steer the mouse.
- **Music is quiet, on the TV only, and has a switch.** The glasses carry the sounds the wearer acts on; a bed there would mask them.
