# Tiny Town Tantrum design

[Play and verification](README.md) · [XR conventions](../../party-xr/README.md)

A giant sees a miniature town within arm's reach. A driver sees that same giant filling the sky. A TV viewer sees both the person looming over the streets and what that person is looking at. The town has to repeatedly cross open streets to charge the Tickle Ray. It can take risks for double charge, draw a pat with an empty car, time a shield or reopen a flattened shop. The giant decides which streets to defend, when to interrupt a repair and where to spend a charged pat.

## Turns and seats

`src/server.ts` wraps the shared XR turn director. Whoever joined as the glasses is the giant for every turn (`xrWearerOrder`). That seat scores under the name typed in the lobby, and nobody on a phone is offered the glasses. The host chooses 1, 3 or 6 turns for the giant. Everyone on a phone drives in every turn. In-round rematches reset match points and keep the same giant. Bots fill to four cars by default, always when playing alone. They never enter the standings.

- **Handoff and ready.** A stable worn pose opens the placement controls. Only the glasses can confirm start. If the glasses stay off for a minute before a turn starts, a phone can skip that turn. The same giant has the next one, or the final scores follow. No ready countdown starts play.
- **Live.** Each turn lasts 45, 60, 90 or 120 seconds, ending immediately on the third zap. A lost headset pauses after a two-second grace period. The clock resumes after 800 ms back on. A minute away gives the town the turn without bonuses. An absent phone stops driving, collecting or scoring team bonuses and resets its input counter on return.
- **Recap and finale.** Seven seconds to see the winning side and gains, then the giant's next turn or a 16-second final scoreboard. **Play again** works in the glasses and on phones here. Otherwise the platform receives all scores and tied ranks. A platform replay in the same room resets the scores and keeps the same giant.

## Town and drivers

The 1.02 × 0.64 m island has a five-by-three block grid with seven-centimeter streets, four corner shops and the ray at the center. `src/model.ts` defines the map, collisions, spawn points, shortcuts and tuning. Two blocks open in each district. The same addresses drive art, physics and help.

| District | Landmark | Shortcut |
| --- | --- | --- |
| Spin City | Ferris wheel | Orange strips boost across the central streets |
| Bubble Bay | Lighthouse | Mint pools protect a car at two outer approaches |
| Moon Market | Observatory | Purple portals send a loaded car to the plaza |

The shop with a star changes every 10.5 seconds. Its battery gives two charge. A flattened shop takes 12 seconds to recover, with each driver nearby adding three times the base recovery rate. One driver brings that down to three seconds. Other buildings spring back after nine seconds.

A stick points relative to the chase camera. Holding **Route** with a neutral stick uses the street navigation in `src/bot.ts` at 80–98% speed. The driver still handles dodging, shortcuts, boosts and shields. Loaded cars travel at 80% speed. Boost doubles unloaded speed for 650 ms every 3.5 seconds. Shield blocks one hit for up to 1.45 seconds every 8.2 seconds. Street pads have a separate 3.6-second lockout.

The 32-phone limit puts 32 moving vehicles on a one-meter board. The starting grid offers 24 crossings and eight additional positions along the curbs, one for each. Higher traffic would need more road space or another job for extra players. Each shop rotates priority among waiting cars. The full-room test requires all 32 drivers to make a delivery in a Route-only run against a still giant.

The starting grid faces open streets. At an outer curb the camera turns toward an interior crossing so the player can steer up to get back into town. The street arrow and compass share a waypoint. They point to the nearest stocked shop, then guide loaded cars toward the ray via a plaza crossing where buildings block the direct route. A nearby hand warns vulnerable drivers and lights Shield when available. Pressing Shield with the other thumb leaves steering active.

Hits cost cargo and time. A flattened car pops up after 2.8 seconds. A throw uses gravity and lands with a 1.1-second daze or a 2.3-second parachute descent near the curb. Recovering drivers get 1.1 seconds of protection. Cars gently separate with less push in crowded streets. No one is eliminated.

## The giant

`src/wearer.ts` anchors the near edge 20 cm ahead, with the ground 72 cm below eye level clamped to 70–105 cm from the floor. The board faces the wearer after handoff, re-entry and pause recovery. Recenter or use 5 cm height steps up to 25 cm either way. The sign stands 1.47 m ahead. The scene keeps camera motion under the wearer's control. A green edge arrow points to Start or Play again. During play the arrow points to the loaded car nearest the ray. The gloves, reticle and cue use the same pose after board placement. A UI pinch must end before a new pinch can pat the town.

`src/gesture.ts` reads consecutive hand samples. `src/sim.server.ts` resolves contact and scoring in town coordinates.

| Input | Effect |
| --- | --- |
| Pat down in open air | An open palm crossing 0.55 m/s within 16 cm of the road can squash cars in a 7 cm radius and flatten a lot. Lift 6 cm to rearm. A resting hand does nothing. |
| Sweep low | A sideways open hand above 0.6 m/s within 8.5 cm of the ground swats along its path. |
| Pinch low | Start within 7.5 cm of a car and below 14 cm to lift it. Release to toss. The hold lasts at most 3.5 seconds and each Wriggle removes 500 ms. |
| Aim and select | With fingers higher up, or joints unavailable, mark the street for a pat in 460 ms. The warning gives drivers a chance to dodge. Cooldown is 1.15 seconds. |
| Look close | Looking at a spot from within 60 cm slows unprotected cars nearby to 60% speed. Boost escapes. |

Three hits, each within 4.8 seconds of the previous one, charge the next pat to 1.65 times its normal radius. Popping a driver's shield counts toward this chain. A mega pat spends the chain after resolving every car in its radius. A crowded shop cannot immediately recharge that same pat. Touching the center ray stings one hand for 1.5 seconds. A zap disables both hands for 2.6 seconds, releases held cars and primes a mega pat when the giant recovers.

### Tracking and network policy

The server adjusts a shared clock offset to keep stamps within 250 ms of server time while preserving differences between samples. It judges current car positions, so moving out of the shadow in time works. A hand gap over 300 ms or jump above 9 m/s resets the gesture. A pose older than 400 ms clears tracks. A lost grip gets 700 ms of grace, then drops the car without throwing it. Ready selections cannot carry into live play.

Simulation runs at 30 Hz and public snapshots at 20 Hz. The cache revision covers roster and drivers. Each car packs millimeter x/z/y, heading, state, flags and two cooldowns in tenths of a second. Phone state carries stick, boost press count and optional Route. The headset sends stamped packed poses. Reliable start, skip, again and shield actions carry the current turn. No private view is needed.

## Scoring and tuning

| Giant earns | Points | Driver earns | Points |
| --- | ---: | --- | ---: |
| Hit empty / loaded car | 3 / 6 before scaling | Deliver normal / star battery | 20 / 30 |
| Flatten building / shop | 1 / 3 | Repair shop / block hit | 10 / 8 |
| Survive to timeout | 40 + 5 per zap avoided | Each zap / town win | 5 / 40 per connected driver |

The first six hits pay full points. Further hits scale by `min(1, sqrt(4 / cars))`, rounded to at least one. Intercepting a star adds two points and popping a shield is worth one. The giant earns at most eight points per pat, including flattened buildings and popped shields. Every affected car still reacts and every successful block still pays its driver in full.

`zapNeed` grows with fleet size and turn length. At 60 seconds, four cars need seven charge per zap and 32 need 65. `shopDelay` starts at six seconds and shrinks above four cars to keep the counters moving. **Expert drivers** adds `ceil(need / 5)` charge to each zap without changing controls, cooldowns or points. Use it when the group consistently wins with time to spare. At capacity the 45 / 60 / 90 / 120 second targets rise from 48 / 65 / 97 / 129 to 58 / 78 / 117 / 155.

2026-12-14: the probe results below predate the one-wearer change. They were measured when one phone player wore the glasses, so N phones meant N − 1 cars and every player was the giant once. Now all N drive and the glasses seat is the giant in every turn. Scoring is unchanged.

```sh
# phones, seconds, optional headset sample interval in ms, optional active defense
tools=packages/games/tiny-town-tantrum/tools
nice -n 10 node --import tsx "$tools/balance.ts" 32 60 33
nice -n 10 node --import tsx "$tools/balance.ts" 32 60 33 defend
# Full fleet, two seeds per district, four turn lengths and four giant strategies
nice -n 10 node --import tsx "$tools/traffic.ts" --seeds 6 > traffic-standard.csv
nice -n 10 node --import tsx "$tools/traffic.ts" --seeds 6 --groups mixed,regular,all,practiced --extra-charge > traffic-extra.csv
```

Six fixed seeds per case, 60-second turns, 33 ms samples. The town won all passive-giant probes. Against the scripted giant, the second row samples a nearby palm every 300 ms and boosts when loaded.

| Town wins out of six | 2 phones | 5 | 10 | 16 | 32 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Route alone | 1 | 0 | 4 | 3 | 3 |
| Route plus active defense | 5 | 6 | 6 | 6 | 6 |

The four computer drivers won three of six against the scripted giant in solo. In the 32-phone defense test the scripted giant scored 80–114 points.

### At 31 cars

`traffic.ts` drives all 31 phones using public snapshots, held inputs and the same danger cue as the phone UI. Each driver samples every 100 ms. Add 100 ms of modeled delay to their reaction. The **mixed** group has 16 boosters and 10 shield users. **All** has 31 of each. Both react in 230–650 ms. **Practiced** narrows that to 110–290 ms. Six other profiles vary usage, timing and time spent holding Route.

The **aware** giant samples five possible aim points about every two seconds, with up to 4.5 cm error on each axis. **Focused** scans all cars about every 1.6 seconds with up to 2.6 cm error. Both see positions four ticks late, lead traffic, favor star cargo and mix physical gestures with remote pats. **Select** uses the same precise aim with no tracked hands.

| Giant wins out of six | 45 s | 60 s | 90 s | 120 s |
| --- | ---: | ---: | ---: | ---: |
| Casual vs Route alone | 2 | 3 | 4 | 2 |
| Aware vs mixed | 3 | 3 | 2 | 3 |
| Focused vs all | 6 | 3 | 5 | 4 |
| Select vs all | 5 | 5 | 4 | 4 |
| Focused vs practiced | 0 | 0 | 0 | 0 |
| Expert drivers · aware vs all | 4 | 3 | 2 | 3 |
| Expert drivers · focused vs practiced | 3 | 5 | 6 | 5 |
| Expert drivers · select vs practiced | 6 | 5 | 3 | 3 |

At 60 seconds, spending the chain after the splash moved aware vs mixed and focused vs all from 6/6 to 3/6. In 216 matched turns the eight-point cap changed only the giant’s points. The giant placed first or tied in 114 of 117 wins and zero of 99 losses, down from 12 of 99 losses before the cap. Across all four time limits, the giant still led 12 of 391 standard turns the town won. The match awards points individually.

A separate 24-seed check at 60 seconds gave aware vs mixed and focused vs all 11 wins each. Select vs all won 21. Against practiced drivers, focused and select both lost every standard run, then won 20 and 18 respectively with Expert drivers. Reproduce a case by adding `--seeds 24 --seconds 60 --giants focused --groups practiced` to the tool invocation, with or without `--extra-charge`.

Use these scripted cases to test sensitivity. The panel assumes intact tracking and consistent attention. Players who frequently let go of Route reached just 81–85% of the target against the casual giant. Keep Expert off for new groups, explain Route, and measure completion time, wins and points in real groups before adjusting charge again. Preserve comfortable gesture thresholds.

## Rendering and assets

`src/scene.tsx` mounts the glasses, TV mirror and chase camera. `src/render/` draws an instanced toy town, animated landmarks, the articulated giant and pooled effects. Pure-white parts of the model kit take each instance's colour while the trim keeps its own paint in the same draw. Phone buildings and the ray fade when they obscure the car, then return to full opacity in overview. `src/audio.ts` synthesizes event cues. `src/client.tsx`, `src/phone.tsx`, `src/hud.tsx` and `src/style.css` own lobby settings, controls, TV news and results.

Rebuild the original model kit from the platform root with Blender 5.2.

```sh
blender --background --python packages/games/tiny-town-tantrum/tools/build-assets.py -- public/games/tiny-town-tantrum/models/town.glb
```

The CPU scene test loads the actual kit at maximum traffic across all districts. Its peak was 45 mesh submissions and 59,934 triangles before frustum culling and in-world UI. Profile both eyes on physical glasses before treating that estimate as a frame-time budget.
