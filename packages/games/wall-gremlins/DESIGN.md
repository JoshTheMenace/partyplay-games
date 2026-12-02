# Wall Gremlins: design

A prototype of one idea: one person in XR glasses against a room of phones, with the TV showing what the wearer sees. It is the first game on [party-xr](../../party-xr/README.md) and the reference for the pattern. Read that README first; this file is only what is particular to the maze.

## The game in one paragraph

One of you wears the glasses and is dropped into a compact maze. Find the key, then the door whose keyhole has the same shape, before the clock runs out. Everyone else is a gremlin in the walls: a live map on the phone, an energy meter that refills, and six kinds of mischief to drop in the wearer's way. The TV mirrors the wearer's view, keeps the clock and the gremlins' scores, and shows a flinch meter whenever a scare goes off. Then the glasses pass to the next person. At the end the fastest escape and the top gremlin are both celebrated.

## Roles and seats

| Seat | What it is | What it does |
| --- | --- | --- |
| The glasses | A device seat (lobby choice `{ xr: 'headset' }`), real or a stand-in. Never in the results. | Sends its pose as held input; sends `hop` and `poke` actions. |
| The wearer | The person whose turn it is: a phone seat. | Wears the glasses. Their phone rests, except for **Start my turn** and **Pass the glasses on**. |
| Gremlins | Every other phone seat, plus computer gremlins up to two when fewer than two people are free. | `play` actions from the phone map. |
| The TV | The host display. | Mirror, clock, scores, feed, flinch meter, mini-map. |

Alone (no phones) the headset seat stands for the one person playing and two computer gremlins fill in. Tested rosters: the glasses alone, with one phone, with two phones (browser), and with three and four phones (rules tests). The manifest allows eight phones; more than two real phones has not been played in a browser.

## A turn

The [turn director](../../party-xr/README.md#turns) runs it: `handoff` (the TV and the person's phone say who is up) → `ready` (the glasses are on; a pinch, or **Start my turn** on the wearer's phone, starts it) → `live` → `recap` (8 s) → the next person → `finale` (a minute, or **Play again**, which starts a new evening inside the same round so the wearer stays in XR) → the platform's results. Taking the glasses off pauses the clock.

A fresh maze is generated for every turn: 7 × 7 squares of 2 m, a perfect maze with nine extra openings so a blocked corridor always has a way round, the start in a corner, the exit as far away as the maze allows and the key well off the direct line. Turn length is a host setting: 1, 2, 2½ (default) or 3 minutes.

## The wearer

- **Moving.** Every square the wearer can reach in a straight line (up to three squares, no wall in between) has a glowing ball floating at waist height. Look at one, or point at it, and pinch: you are there. The ball nearest the ray within about twenty degrees is chosen, so a wobbly pinch still lands. Balls are at waist height, not on the floor, because aiming at the floor a metre away means staring at your feet all game.
- **Comfort.** The default is a blink: the wearer is simply at the new spot. A host setting changes it to a 0.22 s glide. Nothing else ever moves the camera: no turning, no forced rotation, no falling. At the start of a turn, while the wearer reads the start card, the maze is turned once so that the way they are physically facing looks down the longest corridor.
- **Poking.** If a corridor ends in a wall you do not trust, pinch at it. A fake wall pops. A real one goes bonk.
- **What they read**, all in the scene: a clock panel with the current goal, banners for what just happened, and cards between turns. The HUD floats 1.5 m ahead, follows lazily, and drifts after a gaze held far up or down.

## The gremlins

Energy: 10 at most, 5 at the start of a turn, one point every `1.5 s × gremlins` (at least 2 s, at most 9 s), so the room's total stays about the same whatever its size. A trap must land at least two squares (king moves) from the wearer, never on the start, the key or the exit, one to a square, three of your own at most.

| Play | Cost | What it does | Scores | The wearer's counter |
| --- | --- | --- | --- | --- |
| Fake wall | 3 | Walls off a square. Looks like any wall. | A point per second it stands after the wearer first has it in view, up to 12 | It breathes very slightly. Poke it. The TV shows it see-through pink, so the room knows. |
| Slime | 2 | Stepping in it: one-square hops and a long pause between them for 8 s | 5 | It is a visible green puddle. Go round, or hop over a different way. |
| Scare box | 3 | A gift box. When the wearer stops beside it or steps on it, a jack-in-the-box, a rubber chicken or a bedsheet ghost springs up with a noise, an arm's length in front of wherever they are looking. | The flinch, 0 to 10 | The box is visible and twitches. Brace, or keep away. |
| Decoy door | 4 | A second EXIT door with the wrong keyhole shape. Walking into it costs 8 s. | 8 | The key shows the right shape. Read the sign. |
| Twist | 5 | Turns a 3 × 3 block of walls a quarter turn. Refused if the wearer is in the block or it would seal them from the key or the exit. | The extra squares it adds to their route, up to 8 | The rumble comes from its direction; the route may now be shorter. |
| Lights out | 4 | Eight seconds of darkness for the wearer (20 s between uses). | Nothing itself; a flinch in the dark scores ×1.5 | The key, the doors and the hop balls still glow. |

**The flinch meter.** The headset reports how fast the wearer's head is turning and moving (a peak held for a quarter second). When a scare springs, the server compares the 1.6 s after it with the 0.6 s before: about 60°/s over the wearer's own baseline scores a third, a real jump scores 80 and up, a head that was already whipping about earns less. The score goes on the TV and a tenth of it, rounded, to the gremlin. Scares are slapstick only. The host setting **Jump scares and the flinch meter** removes the scare box entirely for a gentler game.

**Computer gremlins** think every 3.5 to 7 s: they look at the wearer's shortest route to what they need next and drop something a few squares along it, a decoy in a dead end, a twist ahead, lights out when a scare is waiting.

## Scoring

The wearer: 60 plus the seconds left for getting out, 20 for the key without the door, 0 otherwise. A gremlin: the points above, summed over the turns they were not wearing. The finale names the fastest escape and the top gremlin; the platform's results rank people by the sum, with both in `winners`.

## The TV

It shows the wearer's view, first person, smoothed a little, in a visor frame; a small view from straight above with an arrow for the wearer; the clock and whether they have the key; each gremlin's energy and points; a feed of who did what; the flinch meter; and, by default, the map with every trap.

Showing the map is a decision. In VR the wearer cannot see the TV, and a room that can see the truth can shout directions, true or false, which is half the fun; fake walls are drawn see-through pink on the TV for the same reason. On see-through glasses the wearer could look at the TV, so the host setting **Map on the TV** turns the map off. (The pink walls in the mirror remain; a see-through build of this game would need a second look at that.)

## How it is built

```
src/manifest.ts   one headset seat + up to eight phones, 30 Hz simulation, 20 Hz snapshots
src/model.ts      settings, the public view, actions, tuning numbers
src/maze.ts       grid, generation, routes, hops, the twist (pure; shared by server and client)
src/server.ts     rules: seats, turns, hops, plays, flinch, scoring, results
src/bot.ts        computer gremlins (server only)
src/client.tsx    the module: sceneSeat, lobby, the phone, settings, instructions, results
src/scene.tsx     one component, two roles: mountXrHeadset for the glasses, mountXrMirror for the TV
src/world.ts      the three.js maze, shared by both
src/hud.tsx       the TV's DOM, the standings, event lines
src/map.tsx       the 2D map on phones and on the TV
src/audio.ts      every sound, synthesized
tools/driver.mjs  a scripted wearer and gremlins that use the real controls
tools/qa-flow.mjs the end-to-end browser check
tools/demo.mjs    the scenario for the demo recorder
```

Coordinates: metres, +Y up. Square (cx, cy) has its centre at ((cx + ½) × 2, 0, (cy + ½) × 2); cy grows along +Z; "north" on the map is −Z. The wearer's rig stands on a square's centre; the pose is sent in world space (`frameOf: scene`), so the TV needs no rig. Everything that decides the game is in `server.ts`: the client only asks to hop or poke and draws the public view. Nothing in the view is secret (the TV shows it all), so there are no private views.

Budget: about 30 draw calls and under 10k triangles in view: instanced walls, posts, hop balls and discs; one floor quad; one star field; pooled props; unlit or Lambert materials, no shadows. Text panels redraw only when their text changes.

## What is weak, and what I would do next

- **Nobody has worn it.** Blink-hopping through 2 m corridors may feel cramped or fine; the hop balls may be too small or too many at arm's length; the HUD distance and size are guesses. Half an hour with the glasses will change these numbers.
- **The flinch thresholds are invented.** They need a dozen real startles to calibrate, per device.
- **The wearer has little agency against the room.** A second verb would help: a limited "sniff" that outlines traps for two seconds, or a shout-proof compass.
- **Gremlins can swamp a small maze** with five or more phones; the energy refill scales but the maze does not.
- **The decoy door is the weakest trap**: it only works on a wearer who has not looked at the key.
- **Sound is stereo pan only**, not spatial audio; a rumble from behind sounds like one from ahead.
- Next: a larger or multi-room maze, a co-op variant where one phone is the wearer's guide, real spatial audio, and a proper art pass.
