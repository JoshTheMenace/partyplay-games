# Wall Gremlins: design

One person in XR glasses against a room of phones, with the TV showing what the wearer sees. It is the first game on [party-xr](../../party-xr/README.md) and the reference for the pattern. Read that README first; this file is only what is particular to the house.

This is the second version (4 December 2026). The first was a 7 × 7 grid maze with a key and a door; the owner's verdict was that it could work but needed a new shape. `output/xr-prototypes/wall-gremlins/demo-v1.mp4` is that version.

## The game in one paragraph

One of you wears the glasses and is let into Crookback House: eight crooked rooms on three floor levels. Find three cogs to wake the Great Door, then get out through it before the clock runs down. Everyone else is a gremlin living in the house's heating ducts. A gremlin's phone shows the room it is hiding above, through the vent, in 3D. From there it drags traps into the room, works the room's machine to change the way through the house, cuts the lights, bursts out of its vent, or winds up a clockwork bug and drives it at the wearer by thumb. Every trick makes the gremlin lean out of its vent for a moment, and the wearer carries a boxing glove on a spring: spot a gremlin and it gets bonked, and that phone sees stars. The TV shows the wearer's view, the house with its lid off, and how hard the wearer flinched. Then the glasses pass on.

## Roles and seats

| Seat | What it is | What it does |
| --- | --- | --- |
| The glasses | A device seat (lobby choice `{ xr: 'headset' }`), real or a stand-in. Never in the results. | Holds its pose as input; sends `hop` and `bonk`. |
| The wearer | The person whose turn it is: a phone seat. | Wears the glasses. Their phone rests, except **Start my turn** and **Pass the glasses on**. |
| Gremlins | Every other phone seat, plus computer gremlins up to two when fewer than two people are free. | `go` (run to a vent) and `play` from the phone; a held stick while their bug is out. |
| The TV | The host display. | Mirror, cutaway, clock, scores, feed, the flinch moment. |

Alone (no phones) the headset seat stands for the one person and two computer gremlins fill in. The manifest allows the glasses plus eight phones. What has actually been played in a browser is listed in the [README](README.md#what-was-tested).

## The house

`src/house.ts` is the whole place as data: room polygons, floor heights, doorways, hop spots, machines, vents and ducts. Server, 3D and the phone plan all read it, and nothing in it is secret.

| Room | Shape | Landmark |
| --- | --- | --- |
| Foyer | Six-sided, chequered floor, 3.5 m ceiling | Grandfather clock, chandelier, round red rug. Every turn starts here. |
| Long Gallery | An L, low and red, with a trapdoor across its long arm | Portraits whose eyes are lit, a suit of armour |
| Library | Wide, book-lined on every wall, 3.7 m | A rolling ladder and the bookcase that is really a door |
| Secret Passage | A 1.4 m wide brick corridor behind the bookcase, 2.2 m ceiling | The short cut to the rotunda |
| Rotunda | Sixteen-sided (reads as round), 4.4 m, four doors on the compass points | A brass gremlin statue and the curved shutter on its rail |
| Boiler Room | Sunk 0.9 m: you step down into it from the foyer and the rotunda | The boiler's glow, steam, pipes |
| Observatory | Raised 1.2 m, dark blue, beams | The turning orrery, the round window, the telescope |
| Gap | Green-lit stone with a six-metre chasm down the middle | The drawbridge and, beyond it, the Great Door with its three cog sockets |

The rooms differ on purpose in outline, height, floor, colour and light, so the wearer can say "the red corridor" or "down in the boiler room" and so that a single still looks like somewhere. There are two ways from the start to almost anywhere (through the gallery or down through the boiler room), and the rotunda in the middle joins four rooms.

**Light is baked.** `build.ts` lights every vertex once from a list of lamps, with a little ambient and a darker ceiling. The only light that moves is the wearer's lantern, added per vertex in the shader. There are no three.js lights on the house, no shadows and no per-pixel lighting, so the whole shell and its furniture are six materials and about as many draw calls in each eye. Lamps, flames, eyes and wisps are one unlit mesh and one instanced mesh of soft additive discs (`fx.ts`). Lamps flicker in the vertex shader.

**Things move whether or not anyone plays:** the clock's pendulum, the orrery, steam from the boiler, motes rising out of the chasm, lamp flicker, and a pair of eyes blinking between the slats of any vent a gremlin is behind.

### Four machines

Each is worked from a vent in its room, takes 1.5 s to move, and rests 7 s before it can move again.

| Machine | Where | What the wearer sees | What it does to the way through |
| --- | --- | --- | --- |
| Bookcase | Library | A whole bookcase swings open or shut on a hinge | Opens or closes the library end of the secret passage |
| Shutter | Rotunda | A curved wooden door rides a quarter turn round its rail | Always covers exactly one of the rotunda's four doors: one way closes as another opens |
| Trapdoor | Long Gallery | Two floor hatches drop away or lift back | Cuts the gallery's long arm in two |
| Drawbridge | Gap | The bridge lifts or falls across the chasm | The only way to the Great Door from the boiler room side |

**The server keeps every layout fair.** A lever is refused ("That would seal them in") unless every remaining cog and the Great Door can still be reached from where the wearer stands. A machine never moves the wearer: the trapdoor and the bridge only change which blinks are offered, and nobody ever falls. Each turn starts from a seeded arrangement that is checked the same way and is never the same as the turn before.

## A turn

The [turn director](../../party-xr/README.md#turns) runs it: `handoff` (the TV and that person's phone say who is up) → `ready` (the glasses are on; a pinch, or **Start my turn** on the wearer's phone, starts it) → `live` → `recap` (8 s) → the next person → `finale` (a minute, or **Play again**, which starts a new evening inside the same round so the wearer stays in XR) → the platform's results. Taking the glasses off pauses the clock. Turn length is a host setting: 1, 2, 2½ (default) or 3 minutes.

Three of five cog spots are chosen for each turn, in three different rooms. The third cog wakes the house: the lamps pulse red, the Great Door's sockets are full, gremlins refill energy 1.6 times as fast, and the wearer runs for the door.

## The wearer

Hand tracking only: everything is head pose, the pointing ray and a pinch.

- **Blinking.** The house has 27 hop spots. Each one the wearer may go to from where they stand has a blue wisp at waist height. Look or point at one and pinch. A blink reaches the next spot, or the one after it when that is straight on or in the same open room, never round a corner and never more than 8.2 m. The wisp nearest the ray within a generous cone is chosen, so a wobbly pinch still lands.
- **The glove.** A pinch at anything that is not a wisp throws the boxing glove along the ray, on its spring, and back (0.9 s between throws). It dazes a gremlin at its vent for 5 s (that phone can do nothing and loses 2 energy; then it has 3 s to run before it can be bonked again), sets off a boo trap from a safe distance, pops a fake cog, and flips a clatterbug on its back. A pinch at nothing still throws it, because that is fun.
- **The lantern.** It hangs from the left hand when the glasses can see it, otherwise in the lower left of the view, and lights the house around the wearer. Within 4.6 m it gives things away: a fake cog wobbles green, and something inside a boo trap looks back with two yellow eyes.
- **Comfort.** The default is a blink: the wearer is simply at the new spot, over their own feet wherever in the real room they have drifted to. A host setting changes it to a 0.22 s glide. Nothing else ever moves the camera: no turning, no tilt, no falling, even when a trapdoor opens. Once at the start of a turn, while the wearer reads the start card, the house is turned so that the way they are physically facing looks up the foyer.
- **Lost hands.** Nothing depends on a hand being in view. With no tracked hand the ray comes from the head, the glove rides the lower right of the view and the lantern the lower left.
- **What they read**, all in the scene: a clock panel with the current goal above the line of sight, banners for what just happened (a scare out of view says which way to look), and cards between turns. The HUD is party-xr's: 1.5 m ahead, following lazily.

## The gremlins

A gremlin is always at one of 15 vents or running between two of them through the ducts (7 m/s; a long run is three or four seconds). It can only reach into the room its vent looks into, so where to be is the first decision.

**The phone**, top to bottom: the wearer's name, cogs and clock; the **vent camera**, a live 3D view of the room through the grille with a ring on every hop spot; the **plan** of the house with every gremlin, trap, cog and the wearer, on which a tap on a vent runs there; the energy meter; a tray of traps to **drag onto a ring** (or tap a trap, then a ring); and four things to pull. While the gremlin runs, the camera lifts the lid off the house and follows it along the duct. While its clatterbug is out, the camera rides behind the bug and the plan gives way to a steering pad. On a short phone (320 × 568) the tray stands beside the plan instead of under it, and on a phone held sideways the vent and plan take the left half and the controls the right, so nothing a gremlin needs is off the screen and no button is under 44 px.

Energy: 10 at most, 5 at the start of a turn, one point every `1.5 s × gremlins` (at least 2 s, at most 9 s), so the room's total stays about the same whatever its size.

| Play | Cost | What it does | Scores | The wearer's counter |
| --- | --- | --- | --- | --- |
| Boo trap | 3 | Hides beside a hop spot as a crate, a dust sheet or a cobweb on the ceiling. Springs when the wearer lands on that spot or the next one: a sock puppet on a spring, a bedsheet ghost, a rubber spider on a thread. | The flinch, 0 to 10 | It twitches when you are near, and in lantern light its eyes show. Bonk it first. |
| Goo | 2 | A puddle on a hop spot. Landing in it: single hops with a 1.1 s landing for 7 s. | 4 | It is a visible green puddle. Blink past it. |
| Fake cog | 3 | Looks like a cog from across the room. Taking it costs 8 s. Two at most in the house. | 6 | It wobbles green in lantern light. Bonk it. |
| Lever | 4 | Works the machine in this room. | Half the metres it adds to the wearer's way to what they need next, up to 8 | The banner says what moved; there is always another way. |
| Lights out | 4 | The whole house goes dark for 8 s (20 s between uses). The lantern, wisps, cogs and eyes still glow. | Nothing itself; a flinch in the dark scores half as much again | Keep going by lantern. |
| Clatterbug | 5 | A clockwork bug set down under the gremlin's vent, driven for 13 s with a steering pad. It keeps to the lanes the wearer can walk. Catching the wearer ties their laces (no blinking for 3 s) and is a scare. | 4, plus the flinch | Bonk it and it lies on its back. Or keep moving: it is slower than you. |
| Pounce | 3 | The gremlin bursts out of its own vent at the wearer's face, twice its size, and pulls up short of it. Only when the wearer is on the spot under the vent or the next one (8 s between pounces). | The flinch | Bonk gremlins before you walk under them. |

Every play except **Lights out** is done with a paw through the grille, so the gremlin hangs out of its vent for 2.6 s afterwards, flap up, wriggling, in its player's colour. That is when it is easiest to spot.

**Combos.** Two different gremlins landing something within 8 s of each other earn 3 extra each: a trap that catches a wearer sent round by someone else's lever, a pounce in someone else's dark. A phone shows "Combo open!" while a partner's hit is fresh.

**Scares are staged.** The trap rattles and a creak sounds for a quarter of a second; the lamps stutter; then the thing comes out with a flash and its own noise, turns to face the wearer, wobbles, and sinks back after three seconds. One scare is on stage at a time. They are slapstick only. The host setting **Jump scares and the flinch meter** removes boo traps and pouncing and leaves a clatterbug that only ties laces.

**The flinch meter** (`src/flinch.ts`) replaces the first version's, which compared peak head speed before and after a scare and so scored an ordinary quick look round as a jump. This one asks what kind of movement it was. A startle tips the head (it jerks back or ducks) and moves it bodily; looking round is mostly a turn about the neck. So the score is built from tilt rate and bodily recoil in the 0.12 to 1.1 s after the scare, each over what the head was already doing in the 0.6 s before; a turn counts half and only above 180°/s; and the eyes' own swing about the neck (11 cm) is taken off the recoil. A still head scores 0, a brisk look round about 12, a twitch about a third, a proper jump 90. A tenth of the score, rounded, goes to the gremlin. The numbers are still not calibrated on a real person.

**Computer gremlins** (`src/bot.ts`) use exactly the plays a phone has. Every three to six seconds each looks at the wearer's shortest way to what they need next and gets in it: a pounce if the wearer is under its vent, a lever if it forces a detour of more than three metres, a trap on the route through its own room, lights out when a boo trap is waiting, now and then a clatterbug, otherwise a run to a better vent.

## Scoring

The wearer: 10 a cog, 3 a bonk, 4 for a trap set off or a fake popped, and 40 plus the seconds left for getting out. A gremlin: the points above, summed over the turns they were not wearing. The finale names the fastest escape and the top gremlin; the platform's results rank people by the sum, with both in `winners`.

## The TV

The main picture is the wearer's view, first person, smoothed a little. In a corner sits the **cutaway**: the house with its lid off, seen from the south, with the wearer as a little figure carrying a lantern, every gremlin as a coloured glow scurrying through the ducts, and the traps where they wait. It follows the wearer, leans in when something springs, and takes the whole screen between turns. Over the top: the clock, the three cogs and what the wearer is doing; each gremlin's energy and mischief (a star while it is dazed); a feed of who did what; and the **flinch moment**: the scare's name as it springs, a needle that swings while the meter listens, then the verdict in big letters ("JUMPED A MILE", "NERVES OF STEEL") with the score and who it paid.

Showing the cutaway is a decision. In VR the wearer cannot see the TV, and a room that can see everything can shout directions, true or false. On see-through glasses the wearer could look at the TV, so the host setting **Cutaway of the house on the TV** turns it off: the cutaway goes, the feed stops saying where traps were left, and the mirrored view shows fakes and trap eyes only when the wearer's own lantern does.

## How it is built

```
src/manifest.ts   one headset seat + up to eight phones, 30 Hz simulation, 20 Hz snapshots
src/model.ts      settings, the public view, actions, tuning numbers
src/house.ts      Crookback House as data: rooms, doors, hop spots, machines, vents, ducts; routes and fairness (pure)
src/flinch.ts     the flinch meter (pure)
src/server.ts     rules: seats, turns, blinks, the glove, plays, bugs, combos, scoring, results
src/bot.ts        computer gremlins (server only)
src/client.tsx    the module: sceneSeat, lobby, the gremlin's phone, settings, instructions, results
src/scene.tsx     one component, two roles: mountXrHeadset for the glasses, mountXrMirror for the TV
src/vent.tsx      the phone's vent camera (loaded only by a phone that plays gremlin)
src/world.ts      the three.js house and everything that moves in it, shared by glasses, TV and phones
src/build.ts      walls, floors, ceilings, stairs and pits from the plan; baked vertex light; the six materials
src/dressing.ts   furniture, lamps, door frames, vent grilles: all in the same few meshes
src/actors.ts     the models of everything that moves
src/fx.ts         glowing things and soft sprites
src/hud.tsx       the TV's DOM, the standings, event lines
src/map.tsx       the plan on a gremlin's phone
src/audio.ts      every sound, synthesized
dev/              a look-around page for one room at a time (not part of any build)
tools/stage.mjs   a real room on a stepped clock: the base of the QA flow and the film
tools/driver.mjs  a scripted wearer and gremlins that use the real controls
tools/qa-flow.mjs the end-to-end browser check
tools/qa-layout.mjs  the phone at the four sizes the platform asks for, measured and photographed
tools/demo.mjs    the demo film
```

Coordinates: metres, +Y up, x east and z south on the plan. The wearer's rig stands on a hop spot; the pose is sent in world space (`frameOf: scene`), so the TV and the phones need no rig. Everything that decides the game is in `server.ts`: a client only asks to blink, bonk, run or play, and draws the public view. Nothing in the view is secret from the room, so there are no private views; what the wearer must not see is a matter of what each screen chooses to draw (`Who.reveal` in `world.ts`).

There are no model files: every shape is built in code from boxes, cylinders, cones and spheres into shared meshes, and every sound is synthesized. `public/games/wall-gremlins/` does not exist.

One addition to a shared package was needed: `mountXrMirror({ outside: { rect } })` in party-xr, so the cutaway can be bigger than the fixed inset and can move. It is opt-in and recorded in party-xr's README and REQUESTS.md.

## What is weak, and what I would do next

See the [README](README.md#limits) for what has not been verified. In the design itself:

- **Nobody has worn it.** Room sizes, wisp size and count, the HUD distance and the glove's aiming cone are all guesses made on a flat screen.
- **The flinch meter is reasoned, not measured.** It needs a dozen real startles on the real device.
- **One house.** Three of five cog spots and sixteen machine arrangements keep turns different for an evening, not for a month. A second house is mostly a second `house.ts` and dressing.
- **The models are built from primitives.** They read well at a glance and in motion; close up they are toys. A proper art pass would start with the gremlins and the three boo-trap characters.
- **Telling a fake cog is mostly colour.** In lantern light it turns green and wobbles; a wearer who cannot tell red from green has only the wobble. A change of shape (a cracked tooth) would be fairer.
- **A gremlin that is not leaning out is only a pair of eyes.** It can still be bonked, but in practice the glove is for the two and a half seconds after a trick.
- **Eight gremlins crowd fifteen vents.** Energy refill scales with the room, but the TV's list and the plan get busy.
- **Sound is stereo pan and distance only**, not spatial audio: a creak behind sounds like one in front. The banner says which way to look.
