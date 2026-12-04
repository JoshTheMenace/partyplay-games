# Tiny Town Tantrum: design

Prototype, 2026-12-04. One person wears XR glasses and is a giant having a tantrum over a toy town that floats at table height in front of them. Their real hands are the weapons. Everyone else is a tiny driver on a phone, seen in 3D from behind their own car, trying to charge the Tickle Ray in the middle of town. One mode, one complete loop. A giant over a small town is a genre idea; the name, rules, town, models, sounds and UI here are original.

Status, how to try it and what was tested: [README.md](README.md). Shared XR pieces: [party-xr](../../party-xr/README.md).

## Why this shape

- **The giant's verbs are things an arm already knows.** Slam, swat, pinch, lean in. No menus, no pointing ray, no buttons during a turn. Every verb is judged from motion, so the wearer is always moving, which is what makes them worth watching.
- **The town has a job, not just a hiding place.** Batteries from four corner shops to the ray in the middle means every driver must cross open street under the hands, again and again, and the best route is the most exposed one. Three zaps win; the clock running out loses. Both sides can win a turn and both sides score in every turn.
- **Nobody is ever out.** A squashed car pops back in 3.6 s. A car thrown off the island parachutes back in. A flattened shop is pumped back up by anyone who parks beside it. The cost of being hit is time and the battery on your roof, never the rest of the turn.
- **Three screens, three pictures.** The glasses see the town from above with their own hands in it. A phone sees the same town from street level with a giant in the sky. The TV watches the giant from a news helicopter. Nothing is secret, so there are no private views.

## The loop

A whole evening is one platform round, so the wearer never leaves XR between turns. The turn director is `packages/party-xr/src/turns.ts`; this game adds the town.

| Phase | Glasses | TV | Phones |
| --- | --- | --- | --- |
| `handoff` | The town appears in front of whoever puts them on | "Mira, you're the giant!" | Giant: "put on the glasses". Others: what to do |
| `ready` | A billboard behind the town, 1.25 m from the eyes with its card at eye level: **Clear a space first**, a big **I have room: start** button, and **Move town here / Higher / Lower** | "Mira is clearing a space…" | Giant: **Start my turn**, **Skip my turn**. Others can skip an absent giant after 12 s |
| `live` (90 s; 60 or 120 in Settings) | The town, their hands as cartoon gloves, a sign with the clock and the ray's charge, an arrow to the most dangerous battery when it is out of view | Helicopter shot, giant cam, standings, clock, ray meter, a breaking-news line | Third-person driving, stick and Boost |
| `paused` | (glasses off or lost) | "Waiting for the glasses", clock frozen | A toast; cars stop |
| `recap` (9 s) | Who won the turn, the tally, points | The same, with every person's gain | Their own gain |
| `finale` (20 s) | Standings | Standings | Standings, **Play again** (a new evening inside the same round) |

Everyone is the giant once (twice in Settings); rooms of one play two turns. With people in the room **a turn never starts by itself**: arms are about to swing, so the giant says there is room, in the glasses or on their own phone. A person playing alone has no phone to fall back on if a pinch will not register, so their turn starts after 30 seconds on the card. A giant who leaves the glasses off for a minute forfeits the turn (the town wins it, no bonus).

## The town

A 1.02 m × 0.64 m island: five blocks by three, 12 cm blocks, 7 cm streets. Four battery shops in the corners, the Tickle Ray on the plaza in the middle, towers, houses, cottages and a park between. All positions are in metres in the town's own space (origin at the plaza, y up from the street), which is the space the headset's pose is reported in (`frameOf: stage.group`), so the server never needs to know where the town is in the room.

**Placement and safety.** When the glasses go on, the town is placed 20 cm in front of the wearer's eyes (near edge) and 72 cm below them, clamped to 0.70–1.05 m off the floor: table height for anyone from a small child to a tall adult. The far edge is 84 cm away and the far corners about one metre, so every lot is within a standing arm's reach with a small lean, and nothing asks for a step: it plays standing in 2 m × 2 m. The wearer can re-centre it on themselves (**Move town here**) and nudge it up or down 5 cm at a time before starting. In AR the sky and clouds are hidden and the gloves are not drawn (the wearer sees their own hands); the town is small, opaque and below eye level, so the room stays visible around it.

## Judging the hands (`src/gesture.ts`, `src/sim.server.ts`)

The glasses send one stamped pose per rendered frame as their held input: head, both palms, both index fingertips, open/closed, pinching. The server keeps a short track per hand and reads gestures from consecutive samples. Nothing is judged on the wearer's device and nothing is trusted from a screen.

| Verb | What the hand must do | What it does |
| --- | --- | --- |
| **Slam** | An open hand falling faster than 0.55 m/s (any hand at 1 m/s) that ends within 16 cm of the street. It may stop at roof height: nobody has a table to hit. The hand must lift 6 cm before it can slam again | Squashes vehicles within 7 cm of the palm (3.6 s flat, battery lost), bounces those within 12 cm, flattens the building on the lot under it (9 s; a shop 12 s) |
| **Swat** | A hand below 8.5 cm moving sideways faster than 0.6 m/s open, or 1.1 m/s closed | Sends vehicles within 6.5 cm of the sweep flying with the hand's velocity; off the island means a parachute back (3 s) |
| **Pinch** | A pinch starting within 7.5 cm of a vehicle, below 14 cm | Picks it up; it follows the fingertips. Release throws it with the hand's velocity. It wriggles free after 3.5 s, or after half a second of its driver mashing **Wriggle** |
| **Lean in** | The head within 60 cm of the spot it is looking at on the town | Vehicles within 7.5 cm of that spot drive at 60% speed. A boost breaks away |

**A still hand does nothing.** Every verb needs speed between two samples, a slam needs a fall and then a lift, and a hand that is lowered gently, rests on the town, slides slowly or hovers produces no gesture however long it stays (tested in `tests/gesture.test.ts` and `tests/rules.test.ts`). Resting a palm on the ray is worse than nothing: the ray stings a hand that touches it (1.5 s limp, drops what it holds) and shelters cars parked right beside it.

**Forgiving on purpose.** These thresholds have never met a real hand. They are set low (a relaxed downward pat is about 1 m/s; the slam needs 0.55), the catch areas are wide (a palm is about 8 cm; the squash radius is 7 cm around its centre, the pinch 7.5 cm around the fingertip), and a closed fist slams too if it comes down hard. They are all in `HAND` in `src/model.ts`.

**Latency and loss policy.**

- Each pose carries the server-clock time it was sampled. The headset's clock is trusted for the time *between* its samples, not for where they sit in server time: the server keeps one offset for the headset's clock and moves it only as far as it must to keep a stamp within the last 250 ms (`skew` in `src/server.ts`, in front of `PoseHistory(1000, 250)`). Speed is distance over stamped time, so jitter in delivery does not turn into fake speed. Clamping each stamp on its own did: with a clock that ran 17 ms ahead and poses that sometimes missed a tick, a 1.6 m/s slam was judged at 2.1 m/s and a fast one was thrown away as a tracking glitch (found in the demo recorder, now a test).
- Vehicles are judged **where the server has them now**, not rewound to when the hand moved. The lag favours the driver by the length of the round trip: a driver who saw the shadow and moved is safe. The shadow under each hand is drawn on every screen from the same pose, so it is an honest warning.
- Samples more than 300 ms apart, or a jump faster than 9 m/s, are a tracking gap: the track starts again and nothing is judged across the gap. (300 ms lets a headset that reports only four or five times a second still play; 9 m/s leaves room for a hard slap, which can pass 6 m/s, while a tracker finding the hand again elsewhere is usually far faster; a pose older than 400 ms has no hands at all.)
- A hand the cameras lose keeps its grip for 700 ms and then drops what it held. A lost hand never throws.
- A vehicle that has just come back is safe for 1.1 s.
- The headset's own gloves are drawn from the pose it just sent, so the wearer sees exactly what the server will judge.

## The town's side

Each phone drives one vehicle (car, van or truck by seat). The stick steers **relative to the camera**: up is away from the lens. Top speed 0.15 m/s (0.12 with a battery on the roof); **Boost** doubles it for 0.65 s every 3.5 s. Streets only: buildings and the island's kerb stop a car.

- Drive into a shop's loading bay to take its battery (the shop restocks in 6 s). Drive it to the plaza: one pip on the ray.
- The ray needs `2 × vehicles + 1` batteries per zap in a 90-second turn (9 with four vehicles), scaled with the turn's length (6 in a 60-second turn, 12 in a 120-second one) and never more than 12. A zap tickles the giant: both hands go limp for 2.6 s and drop what they hold. **Three zaps win the turn for the town.**
- A flattened shop sells nothing for 12 s unless vehicles park beside it and pump: each one adds three times the normal speed, so one car has it back in about 3 s.
- Being stared at slows you; being held, mash **Wriggle**.

**Scoring** (people only; computer drivers score nothing that counts):

| Giant | | Town | |
| --- | --- | --- | --- |
| Squash, swat or grab a vehicle | 15 | Deliver a battery | 20 |
| Flatten a shop / another building | 10 / 2 | Pump a shop back up | 10 |
| The clock runs out | 100 + 20 per zap not suffered | Each zap, every driver | 10 |
| | | Third zap, every driver | 40 |

**Balance** was set with `tools/balance.ts`, which plays whole turns in-process: the scripted giant against four computer drivers. In a 90-second turn a giant who does nothing loses in about 42 s; the scripted giant wins four or five turns in six. When it wins, the town is at two zaps with 21–26 of its 27 batteries delivered; when the town wins, it does so between 79 and 87 s. Either way the result is open until the last quarter minute. A 60-second turn (18 batteries) goes to the town about as often as to the giant; a 120-second turn (36) went to the scripted giant in eleven runs of twelve, the town reaching 26–34. These numbers are for a script against a script; real hands and real thumbs will move them.

## Computer players

- **Drivers** (`src/bot.ts`, server only). Rooms with fewer than four vehicles are topped up to four; `bots: off` removes them when at least two people play. A bot drives through the same steering input as a person: fetch, deliver, pump the nearest flattened shop when that is the quickest battery, and bolt when a hand hangs overhead, each with its own nerve and a slow reaction. They never score on the board.
- **The giant** cannot be a computer in a real room: the glasses are a device a person wears. For a room with no glasses at all, any laptop can be a **stand-in headset**: the mouse is the right hand (click slams, drag swats, Shift+click pinches). A checkbox there, "Let the computer be the giant", hands both hands to a scripted giant (`src/hands.ts`) that reaches with arm-like motion and sends the same stamped poses real glasses would. It exists for demos, QA and a phones-only try-out.

## Screens

- **Phone** (`src/scene.tsx` `mountPhone`, `src/phone.tsx`): a chase camera 21 cm behind and 20 cm above the player's own vehicle, pitched down about 36°, turning lazily to follow the heading (and not at all when you drive toward the lens). Buildings between the camera and the car fade to 20%. A hand's shadow is on the street while the hand still hovers, tightening and darkening as it drops; the landing is dust, a comic word (half size on phones, whose lens is a hand's width away) and a screen shake, and the phone buzzes when its own car is hit. Squashed or held, the camera swings to the far side of the car from the giant and tilts up, so the hand and the face behind it are both in shot; a sleeve that would pass within about 25 cm of the lens fades out. Between turns the card sits low and an upright phone's wide shot tilts down, so the giant and the town fill the screen above it.
- **TV** (`mountTv`, `src/hud.tsx`): a slow orbiting helicopter shot of the giant over the town from the far side, zooming a little toward whatever just happened, with the giant's own view inset bottom right (party-xr's mirror, with the camera placement overridden). No video is streamed: both are drawn from the pose. The giant on the TV is an avatar: head, striped body and sleeves follow the head and palms.
- **Glasses** (`src/wearer.ts`): everything is in the world, since an immersive session shows no DOM. The billboard stands 40 cm behind the town, leaning back to face the wearer, about 1.25 m from their eyes (party-xr's floor for readable text is 1.2 m). Narrow glasses see only a slice of it, so an arrow at the edge of view points at the loaded vehicle nearest the ray whenever it is out of sight, turning red when the next delivery would fire.

## Wire

Realtime, 30 Hz simulation and snapshots. Public view only: phases, the packed pose, one six-number tuple per vehicle (mm, degrees, state, flags), per-lot flat timers, shop stock, the ray, a short list of events for effects, scores. `roster` and `drivers` ride the snapshot cache (`rev`). Inputs: `{ k: 'h', t, p }` from the glasses, `{ k: 'd', x, z, b }` from a phone (stick in town axes, a press counter). Actions: `start`, `skip`, `again`, each carrying the turn number.

## Modules

| File | What |
| --- | --- |
| `src/model.ts` | The map, every tuning number, wire types. Shared by server and client |
| `src/gesture.ts` | Pure: stamped hand samples in, gestures out |
| `src/sim.server.ts` | One turn: hands, vehicles, shops, the ray, scoring. Server only |
| `src/bot.ts` | Computer drivers. Server only |
| `src/server.ts` | `GameRules`: seats, the turn director, validation, views |
| `src/hands.ts` | The stand-in's mouse hand and the scripted giant (client side) |
| `src/wearer.ts` | Placement, in-world UI, cue arrow, stand-in hands |
| `src/scene.tsx`, `src/chase.ts` | The three scenes: glasses, TV, phone |
| `src/render/*` | Asset kit, ground and sky, town, giant, effects, the shared world |
| `src/phone.tsx`, `src/hud.tsx`, `src/client.tsx`, `src/style.css` | DOM over the scenes; lobby, settings, results |
| `src/audio.ts` | Synthesized sound recipes |
| `tools/build-assets.py` | Blender script that models every asset into `public/games/tiny-town-tantrum/models/town.glb` |
| `tools/balance.ts`, `tools/drive.mjs`, `tools/qa-room.mjs`, `tools/demo.mjs`, `tools/compose.mjs` | Balance probe, seat drivers, room QA, the demo scenario and its video composer |
| `dev/` | A one-page sandbox on the real rules |

## Not built

- No physics between vehicles; a thrown car does not knock others over.
- The giant cannot pick up buildings or throw one car at another.
- One town layout. One giant avatar.
- No haptics beyond `navigator.vibrate` on phones.
- No music (sound effects only).
