# Wall Gremlins: design

One person in XR glasses against a room of phones, with the TV showing what the wearer sees. It was the first game on [party-xr](../../party-xr/README.md); read that README first. This file is what is particular to the game. What was measured and what was tested are in the [README](README.md).

History: the first version was a 7 × 7 grid maze (`demo-v1.mp4`); the owner's verdict was that it could work but needed a new shape. The second, Crookback House with cogs, a Great Door and gremlins in the vents, was the approved prototype (`demo-prototype.mp4`). This is that shape taken to a full game (7 December 2026): two houses, nine kinds of mischief, a lesson, charms, packs for a big room, sound, a tuning panel.

## The game in one paragraph

One of you wears the glasses and is let into a crooked old house. Find three cogs to wake the Great Door, then get out through it before the clock runs down. Everyone else is a gremlin in the heating ducts. A gremlin's phone looks down into the room it is hiding above. From there it drags traps into the room, works the room's machine to change the way through the house, cuts the lights, bursts out of its vent, drives a clockwork bug at the wearer by thumb, or picks a cog out of their pocket. Every trick makes the gremlin lean out of its vent for a moment, and the wearer carries a boxing glove on a spring: spot a gremlin and it gets bonked, and that phone sees stars. The TV shows the wearer's view, the house with its lid off, and how hard the wearer flinched. The same player wears the glasses all game, and each turn is a different house.

## Seats and roster

**One wearer (2026-12-14).** Whoever joins as the glasses is the player who wears them, for every turn of every game in the room. Nobody on a phone is ever offered the glasses, told they are next, or given a control that starts, skips or passes a turn of their own. Earlier versions passed the glasses round the phones; test records and films from before this date show that flow.

| Seat | What it is | What it does |
| --- | --- | --- |
| The glasses (the wearer) | The seat with the lobby choice `{ xr: 'headset' }`, real or a stand-in. A player: a name and a colour, a score, a row in the standings and the results. | Holds its pose as input; sends `hop`, `bonk`, and the buttons on its own cards: the charms that start a turn, **Skip lesson**, **Gentle turn**, **Tune the glasses**, **Play again**. |
| Gremlins | Every phone, every turn, plus computer gremlins to make two when fewer than two people are on phones. | `go` (run to a vent), `play` `wind` and `signal` from the phone, a held stick while their bug is out. |
| The TV | The host display. | Mirror, cutaway, clock, scores, feed, the flinch moment, the recap. |

**The roster is the platform's ceiling: 64 seats, the glasses and 63 phones.** The rules never needed a smaller number once two questions were answered.

*What does phone number thirty do?* There are never more than eight gremlins in the walls. With more than eight phones free, the phones are dealt into eight **packs** (Soot Sprites, Rust Buckets, …), each sharing one gremlin. One member **holds the paw** and plays exactly as a lone gremlin does; the paw passes round the pack every 12 to 20 seconds, with a countdown on every member's phone. Everyone else can look through any vent without moving the gremlin. **Signal** casts one vote for that destination, valid for eight seconds. The most votes wins, with ties going to the most recent signal. Following the signal saves 25% of the usual run, subject to a 400 ms minimum. Each signal also winds the spring. Winding between votes brings the pack’s energy refill from 75% to 125% of a lone gremlin’s rate if everyone helps. Anyone can rattle the grille once the pack’s 1.5-second wait ends. Mischief points go to the whole pack.

*Is the wearer buried?* No more than with eight phones. The room's total energy is the same from two gremlins to eight (the refill is per gremlin and slows as they multiply), a full house starts with less each, and only one scare is on stage at a time. Measured escape rates by room size are in the README.

*How long is a game?* The host picks **1, 2 or 3 turns** for the wearer (2 by default: about five minutes in the glasses at 2½-minute turns). The number of phones does not change it. Nothing is remembered about who wore: **Play again** starts another game with the same wearer.

Alone (no phones) the headset seat stands for the one person and two computer gremlins fill in.

## The houses

`src/house.ts` turns a house written as data (`src/houses/*.ts`: room polygons, floor heights, doorways, hop spots, machines, vents and ducts) into everything the server, the 3D and the phone plan need. Nothing in it is secret. The default setting is **the tour**: a different house each turn; the host can fix one.

| | Crookback House | Tatters Playhouse |
| --- | --- | --- |
| What it is | A crooked old house on three floor levels | A shut-down theatre |
| Rooms | Foyer, Long Gallery, Library, Secret Passage, Rotunda, Boiler Room (sunk), Observatory (raised), Gap | Box Office, Green Room, Backstage, Stalls, Stage (raised), Prop Cellar (sunk), Scene Dock |
| Hop spots / vents | 27 / 15 | 25 / 14 |
| Machines | **Bookcase** (opens the secret passage), **Shutter** (a curved door that always covers one of the rotunda's four ways), **Trapdoor** (cuts the gallery in two), **Drawbridge** (over the split in the cellar floor) | **Safety curtain** (between stalls and stage), **Revolve** (a wall of scenery that swings across the stage: forest one side, parlour the other), **Star trap** (a hole in the backstage floor), **Catwalk** (over the scene dock's loading slot) |
| Character | Narrow, dark, lots of corners; the rotunda in the middle joins four rooms | Big open rooms with long sight lines; the stage is a room you can be watched in from three sides |

**Moonwick Conservatory** has nine rooms, 32 hop spots, 17 vents and six possible cog positions. It offers two parallel routes around Palm Court. One three-position flower dial changes two gates. One side stays open even when the dial turns. The mist trap, lily walk, specimen case and blackout blind can change the longer routes.

Rooms differ on purpose in outline, height, floor, colour and light, so a wearer can say "the red corridor" or "down in the cellar" and a single still looks like somewhere.

**Every arrangement is fair, and nothing a gremlin does can seal the wearer in.** Three of the available cog spots are chosen for each turn, in different rooms, with a seeded machine arrangement never the same as the turn before. A lever is refused ("That would seal them in") unless every remaining cog and the Great Door can still be reached from where the wearer stands. A machine never moves the wearer: a trapdoor or a bridge only changes which blinks are offered, and nobody ever falls. A snatched cog goes back into the house at a spot the wearer can reach. `tests/house.test.ts` checks every arrangement either house can deal and every lever from every position.

**Light is baked.** `build.ts` lights every vertex once from a list of lamps. The only light that moves is the wearer's lantern, added per vertex in the shader. No three.js lights on the house, no shadows, no per-pixel lighting: the shell and its furniture are six materials. Lamps, flames, eyes and wisps are one unlit mesh and one instanced mesh of soft discs (`fx.ts`).

## A turn

The [turn director](../../party-xr/README.md#turns) runs it: `handoff` (the TV and the glasses say the wearer is up, or goes again) → `ready` → `live` → `recap` (9 s) → the same wearer's next turn → `finale` (a minute, or **Play again**) → the platform's results. Taking the glasses off pauses the clock.

**Ready is where a turn is made the wearer's own.** In the glasses, in this order:

1. **The lesson** plays on the wearer's first turn in this room. Keep your feet still. Follow the arrow, point at a glowing wisp and pinch thumb to index finger to blink there. Aim and pinch to bonk the straw gremlin, then look at the cog and pinch to pop the fake. Only the current target type is active. The practice lantern reaches the fake from either landing spot. **Skip lesson**, beside the prompt above the aiming area, takes the wearer to the charms.
2. **A charm**: one of three, pinched from a card. **Galoshes** (goo and tied laces hold half as long), **Long wick** (the lantern gives things away from much further), **Quick glove** (winds back twice as fast, gremlins see stars longer). Pinching one starts the clock. A second turn is a reason to try another.
3. **Tune the glasses** is on the same card (see below). Opening it holds the turn.

The turn starts automatically after 90 s for an unfinished lesson, 12 s after finishing or skipping the lesson, or 30 s on a returning wearer's charm card, so a wearer who cannot find the button is not stuck. Only the glasses start a turn. If the glasses have been off for 75 s before a turn starts, every phone gets **Skip this turn** (never while the wearer has them on): the room moves to the same wearer's next turn, or to the scores after the last one. It never hands the glasses to anybody.

**First turns are kinder.** The wearer's first turn in a room is 30 s longer, and gremlins refill a quarter slower than they do on later turns.

**Gentle rules for one.** The host setting turns jump scares off for everybody. The wearer can choose Gentle in the glasses. Gentle also stops calibration and hides Set flinch. Gentle is a complete game: no boo traps, no pouncing, a clatterbug that only ties laces, no flinch meter; goo, fake cogs, levers, lights out, rattles and pocket-picking remain, and every gremlin starts with at least enough energy for goo.

The third cog wakes the house: the lamps pulse red, the door's sockets are full, gremlins refill 1.6 times as fast, the music lifts, and the wearer runs for the door.

## The wearer

Hands only: everything is head pose, the pointing ray and a pinch.

- **Blinking.** Each hop spot the wearer may go to has a wisp at waist height. Point or look at one and pinch. A blink reaches the next spot, or the one after it when that is straight on or in the same open room; never round a corner, never more than 8.2 m. The wisp nearest the ray within a generous cone is chosen, so a wobbly pinch still lands.
- **The glove.** A pinch at anything that is not a wisp throws the boxing glove along the ray, on its spring, and back (0.9 s between throws). It dazes a gremlin at its vent for 5 s (that phone can do nothing and loses 2 energy; then it has 3 s to run), sets off a boo trap from a safe distance, pops a fake cog and flips a clatterbug on its back.
- **The lantern.** It hangs from the left hand when the glasses can see it, otherwise low in the left of the view. Within 4.6 m it gives things away: something inside a boo trap looks back with two eyes, and a fake cog shows what it is.
- **A fake is told by shape, not colour.** In lantern light a fake has a bite out of its rim, five fat teeth at odd angles where a cog has eight even ones, a square hole where a cog's is round, and a luggage label on a string. It also wobbles. The green tint is the least of it.
- **Looking is a move.** A paw in the wearer's pocket takes 2.2 s. Looking at that vent for a quarter of a second stops it, dazes the thief and scores. A rattled grille is a gremlin asking the wearer to look the wrong way.
- **Comfort.** The default is a blink: the wearer is simply at the new spot. A host setting makes it a 0.22 s glide. Nothing else ever moves the camera: no turning, no tilt, no falling. Once, as a turn is made ready, the house is turned so that the way the wearer is really facing looks up the first room.
- **Lost hands.** Nothing depends on a hand being in view. With no tracked hand the ray comes from the head, the glove rides low right and the lantern low left. A pinch that is still held when its hand is lost does nothing more; the next pinch works.
- **What they read**, all in the scene and near the centre: a small clock with the cog count just above the line of sight, one line for what just happened (a scare out of view says which way to look), and cards between turns. All of it is drawn light on its own opaque panel.

## The gremlins

A gremlin is always at a vent or running between two through the ducts (7 m/s). It can only reach into the room its vent looks into, so where to be is the first decision.

**The phone.** The top of the screen is **the perch**: a third-person view from above the grille with the ceiling off, looking down into the room at an angle, leaning toward the wearer when they are in it. The camera frames every landing spot. Each ring has a separate 44 px target and a line back to its spot if it had to move. Dim rings reject both taps and drops. Under it: the **plan** of the house (tap a vent to run there), the energy meter, a tray of traps to **drag onto a ring** (or tap a trap, then a ring), and the things to pull. While the gremlin runs, the camera follows it over the house. While its clatterbug is out, the camera rides behind the bug and the plan gives way to a steering pad. A **coach line** says the one thing worth doing next until the phone has placed its first trap. A phone that cannot draw 3D gets the plan and the buttons.

Energy: 10 at most. The start is 16 shared between the gremlins (at least 2, at most 5 each). One point every `1.5 s × gremlins` (at least 3 s, at most 12 s), so the room's total is the same whatever its size.

| Play | Cost | What it does | Pays | The wearer's counter |
| --- | --- | --- | --- | --- |
| Boo trap | 2 | Hides beside a hop spot as a crate, a dust sheet or a cobweb. Springs when the wearer comes close: a sock puppet on a spring, a bedsheet ghost, a rubber spider on a thread. | A tenth of the flinch | It twitches when you are near and in lantern light its eyes show. Bonk it first. |
| Goo | 3 | A puddle on a hop spot: short, slow hops for 7 s. | 4 | It is a visible puddle. Blink past it. Galoshes. |
| Fake cog | 3 | Looks like a cog from across the room. Taking it costs 8 s. Two at most. | 6 | Its shape in lantern light. Bonk it. |
| Lever | 4 | Works the machine in this room. | Half the metres it adds to the wearer's way, up to 8 | There is always another way. |
| Lights out | 4 | The house goes dark for 8 s (20 s between uses). Lantern, wisps, cogs and eyes still glow. | Nothing itself; a scare in the dark pays half as much again | Keep going by lantern. In see-through glasses the room only dims. |
| Clatterbug | 4 | A clockwork bug driven for 13 s with a steering pad. Catching the wearer ties their laces for 3 s and is a scare. | 6, plus the flinch | Bonk it. Or keep moving: it is slower than you. |
| Pounce | 3 | The gremlin bursts out of its vent at the wearer and pulls up short. Only when they are right below (8 s between). | A tenth of the flinch | Bonk gremlins before you walk under them. |
| Snatch | 4 | A paw in the wearer's pocket for 2.2 s. If they do not look, a cog goes back into the house. Twice a turn at most. | 16 | Look at it. |
| Rattle | 0 | Shakes the grille. Wait 1.5 s between rattles, shared by the pack. | Nothing | Decide whether it is a thief or a decoy. |

Every play except lights out is done with a paw through the grille, so the gremlin hangs out of its vent for 2.6 s afterwards, in its player's colour. That is when the glove finds it.

**Combos.** Two different gremlins landing something within 4 s of each other earn 3 extra each: a trap that catches a wearer sent round by someone else's lever, a snatch from a wearer in someone else's goo. A phone shows that a combo is open while a partner's hit is fresh.

**Scares are staged and slapstick.** The trap rattles and a creak sounds for a quarter of a second; the lamps stutter; then the thing comes out with its own noise, wobbles, and sinks back after three seconds. One scare is on stage at a time.

**The flinch meter** (`src/flinch.ts`) asks what kind of movement followed a scare. A startle tips the head and moves it bodily; looking round is mostly a turn about the neck. The score is built from tilt rate and bodily recoil in the 0.12 to 1.1 s after the scare, each over what the head was already doing before; a turn counts only above a threshold; and the eyes' own swing about the neck is taken off the recoil. The wearer can use **Set flinch** in the glasses or on their own phone outside Gentle. Look around calmly for twelve seconds, then flinch in place on each of three cues. Keep your feet still. **Stop calibration** ends the exercise early.

**Computer gremlins** (`src/bot.ts`) use exactly the plays a phone has. Every few seconds each looks at the wearer's shortest way to what they need next and gets in it: a pocket picked when the wearer is stuck, a pounce if they are under its vent, a lever if it forces a real detour, a trap on the route through its own room, lights out when a boo trap is waiting, now and then a clatterbug, otherwise a run to a better vent. `tools/room-bots.ts` gives the same judgement to socket phones for the big-room checks.

## Scoring and awards

The wearer: 8 a cog, 3 a bonk, 4 for a trap set off or a fake popped, 5 for catching a thief, and 20 plus a point for every 3 s left for getting out. A gremlin: the points above, summed over every turn. The wearer's turns are summed too. A clean escape is worth about two good turns as a gremlin, a ratio set when everybody wore once and not re-tuned for one wearer: by `tools/balance.ts` a regular wearer makes about 90 a turn against 35 to 50 for each of two to four gremlins and 15 to 20 for each of six or more, so the wearer usually tops the table and the phones race each other. The highest score wins. A faster escape breaks a tie. Players still tied share the rank, and an evening with no points has no winner. A scare that springs before time runs out still pays when the flinch meter finishes during the recap, including combo points for both packs.

The finale gives up to five awards, funny before worthy: **Biggest jump** (with whose trap it was), **Fastest out**, **Chief gremlin**, **Light fingers**, **Most bonked**, **Glove of the night**.

## The TV

The main picture is the wearer's view, first person, smoothed a little. In a corner sits **Inside the walls**: the house with its lid off, with the wearer as a little figure carrying a lantern, every gremlin as a coloured creature in the ducts, and the traps where they wait. It follows the wearer, leans in on whatever just happened (a trap springing, a machine moving in another room, a paw in a pocket, the Great Door opening) and takes the whole screen between turns. Around it: the clock and the three cogs; each gremlin or pack with its energy and mischief (a star while dazed); a feed of who did what; and **the flinch moment**: the scare's name as it springs, the wearer's head replayed as a little figure through the jump, then the verdict stamped in big letters with the score and who it paid. Escapes and time-outs each get their own stamp and sting, and the recap card lists what that turn's gremlins got away with, while every phone shows the table so far with its own row marked. Before a turn the TV shows the lesson's step, so the room learns the game by watching one person learn it. The lobby explains both seats in two lines.

**In AR the wearer can see the TV, so the TV must not tell.** With `Gremlins and traps on the TV` on auto, a see-through session turns on **hush**: the cutaway drops gremlins, traps and fakes; the feed stops saying where things were left; and the mirrored view shows fakes and trap eyes only when the wearer's own lantern does. The host can force either way.

## AR and VR

The game asks for a VR session and takes an AR one if that is all the glasses offer. It is honest about the difference: this is a game about being inside a house that is not there, so in see-through the house is drawn opaque around the wearer (walls, floor and ceiling fill the view) and only the brightness changes. Nothing depends on a dark fill reading as dark: lights out dims the baked light and tints it rather than painting black, text sits on its own panels, and wisps, cogs and eyes are bright shapes. What AR adds is the wearer's own hands and feet when they look down, and the risk that they read the TV, which hush removes.

## Sound

Every cue is synthesized in `src/audio.ts` (47 of them: one for each thing that can happen, with a distinct shape for each scare) and played through party-xr's `XrSfx`, panned by where it happened. `tools/sound-check.mjs` renders each one offline and measures level, clipping, how fast it starts, where its pitch sits and how like every other cue it is; the README has the numbers. A scare starts within 30 ms and stands above the ordinary cues, but stays under −4 dBFS with little above 4 kHz: startling, not painful, on TV speakers.

The music is two tracks already in this repository (copied from Hijinks; no music was made or downloaded): a dread bed that plays quietly under a turn and lifts when the house wakes or the last half minute begins, and a comic one that breaks in for the recap and the finale.

## The tuning panel

`src/tuning.ts` is every number that depends on a real head, real hands and real optics: four flinch numbers, wisp size, longest hop, aiming cone, HUD size and distance, glide time, pinch wait, the thief-catching gaze and the lantern's reach. Each has a plain-words hint for when to raise and when to lower it. The room keeps one copy. It can be opened in three places without touching code: the host's Game rules on the TV, **Tune the glasses** on any phone between turns, and inside the glasses on the charm card (minus, plus, last, next, done, and set flinch outside Gentle). A change applies at once and the glasses remember it between evenings. Touching it holds the turn.

## Surviving a party

- **A phone that locks, sleeps, reloads or drops** comes back to the same gremlin, energy and paw; its traps stay where they were. A pack's paw moves on if its holder is gone.
- **A late joiner** watches this round and their phone says so: the roster of a platform round is fixed, so they are dealt in when the host plays again from the results. **A leaver's** traps stay where they are; a pack's paw skips them. Before the next game the platform's lobby asks the host to remove their seat (**Remove** beside their name); it will not start with a disconnected seat at the table.
- **Glasses off** pauses the clock. **Session ended and re-entered**, or the glasses' page reloaded, resumes the same turn. **A hand lost mid-pinch** releases cleanly.
- **Gentle for one, an idle wearer**: see *A turn*.
- **Host changes rules between rounds**; **Play again** in the finale (from the TV, a phone or inside the glasses) starts a new game in the same round with the same wearer, who stays in XR.

## Module map

```
src/manifest.ts   one headset seat + up to 63 phones, 30 Hz simulation, 20 Hz snapshots
src/model.ts      settings, the public view, actions, the rules' numbers
src/tuning.ts     the owner's numbers for real glasses
src/house.ts      a house from data: routes, sight, fairness (pure)
src/houses/       crookback.ts, playhouse.ts, moonwick.ts, index.ts (the tour)
src/flinch.ts     the flinch meter and its calibration (pure)
src/server.ts     rules: seats, packs, turns, lesson, blinks, the glove, plays, bugs, combos, scoring, awards
src/bot.ts        computer gremlins
src/client.tsx    the module: lobby, the gremlin's phone, the wearer's phone, settings, results, music
src/scene.tsx     one component, two roles: mountXrHeadset for the glasses, mountXrMirror for the TV
src/vent.tsx      the phone's perch camera (loaded only by a phone that plays gremlin)
src/world.ts      the three.js house and everything that moves in it, shared by glasses, TV and phones
src/build.ts      walls, floors, ceilings, stairs and pits from the plan; baked vertex light; the materials
src/dressing.ts   furniture, lamps, door frames, vent grilles
src/actors.ts     everything that moves: gremlins, boo characters, glove, lantern, cogs and fakes, machines
src/fx.ts         glowing things and soft sprites
src/hud.tsx       the TV's DOM: lists, feed, flinch card, stamps, recap, finale
src/map.tsx       the plan on a gremlin's phone
src/tune.tsx      the tuning panel for the host and phones
src/audio.ts      every sound, synthesized; the music levels
tools/            stage.mjs (a real room on a stepped clock), driver.mjs (a scripted wearer), room-bots.ts (socket phones),
                  qa-room.mjs, balance.ts, sound-check.mjs, cover.mjs, demo.mjs
```

Coordinates: metres, +Y up, x east and z south on the plan. The pose is sent in world space, so the TV and the phones need no rig. Everything that decides the game is in `server.ts`: a client only asks, and draws the public view. Nothing in the view is secret from the room; what the wearer must not see is a matter of what each screen chooses to draw (`Who.reveal` in `world.ts`, and hush).

There are no model files. Every shape is built in code into a handful of shared meshes, which is why each eye costs a few dozen draw calls (measured in the README). The only files under `public/games/wall-gremlins/` are the cover and the two music tracks.

From party-xr the game uses the turn director, `mountXrHeadset`, `mountXrMirror` (with `outside: { rect }`, added for this game's cutaway in the prototype), `XrUi`, `XrHud`, `XrSfx` and the stand-in. This pass changed nothing in any shared package.

## What is weak

- **Nobody has worn it.** Every tuning default is a guess made on a flat screen; the panel exists so the first evening on real glasses can fix them. See the README's first-run checklist.
- **The models are built in code.** They are characterful and cheap to draw, and they hold up on the TV and at arm's length; a sculpted gremlin would be better close up.
- **The snatch pays its thief least on the model**: 0.6 points an energy against 1.2 to 1.6 for everything else, because the model's regular wearer looks at a paw six times in ten. It also costs the wearer time, which the table does not count, and nobody knows yet how often real people look. `snatchPoints` in `src/model.ts` is the number to move.
- **Sound is stereo pan and distance only**: a creak behind sounds like one in front. The banner says which way to look.
