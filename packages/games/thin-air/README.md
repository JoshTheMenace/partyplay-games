# Thin Air

One person wears XR glasses and draws a secret word in mid-air with a pinch. Everyone else races to type what it is on their phone. The TV shows the drawing grow, and replays the evening's best at the end. Design and module map: [DESIGN.md](DESIGN.md). Shared XR pieces (seats, turns, the stand-in headset, the mirror, in-world UI): [party-xr](../../party-xr/README.md).

See the [current XR QA report](../../../../output/astra-xr/QA.md) and [Thin Air demo](../../../../output/astra-xr/thin-air/demo.mp4) in the platform checkout for this revision. The December 7 measurements, captures and videos below describe an earlier build. Physical glasses and phone testing remain open. Read [First run on real glasses](#first-run-on-real-glasses) before the first try.

## How a turn plays

1. The TV names who wears the glasses. That person puts them on and pinches **I am Mira**, so the last wearer never sees the next cards.
2. The first time you wear the glasses, draw a practice line, look down and pinch a colour, then pinch **Undo** and **Done** as they appear. The TV ticks off each step.
3. Cards come one at a time in the middle of the view: medium, tricky, fiendish, and sometimes one the room wrote. **Show me another card** flips; pinching the card starts the clock.
4. Pinch and hold to draw; let go to stop. The word and the clock sit in one strip above the drawing. A glance down finds the palette at the waist: six colours, Undo, Clear, Done.
5. Drag the sketch on a phone to look around a line. Tap Front to return to the original angle. Guess as often as you like. Wrong guesses go up on the TV. A near miss is told "so close". A right guess scores 100–500 by time left, plus 100 for the first. The room is given the pack after 30% of the turn and letters at 50% and 75%.
6. The turn ends on the clock (45, 70 or 90 seconds), when everybody has it, or ten seconds after **Done**. At the reveal the artist scores the room's average, weighted by how hard the card was, and every phone votes for the wrong guess that made it laugh.
7. After the last drawing, the TV, glasses and phones replay the best sketches line by line. Awards arrive one by one before everyone sees the final scores. Choose **Play again** to start a new round.

Rules worth saying out loud: no letters, no numbers.

## Trying it

All commands run from the platform root.

**With no glasses at all** (one computer is enough):

```sh
npm start                       # or: npm run build:isolated -- my-run && HOST=127.0.0.1 npm run serve:isolated -- my-run 4401
```

Open the printed address, choose **Thin Air** and **Play on this screen**: that window is the TV. In a second window open the same address, **Join with a code**, name it, open **This device is the glasses** and choose **Stand-in headset (no XR)**. Press **Start game** on the TV. In the stand-in window the mouse is the hand: move to aim, hold the left button to draw, scroll to move the pen nearer or further, right-drag or the arrow keys to look around (look down for the palette). With nobody on a phone, three computer guessers play. Join more windows as phones to guess.

**With the glasses:** WebXR needs https, so start with `npm start -- --https` and open the https address the TV's lobby shows in the glasses' browser. Join with the code, tap **These are the glasses**, and when the game starts pinch **Enter AR**. The game asks for hand tracking and draws from the pinch point of thumb and index; without hand joints it draws where the pointing ray (hand, else head gaze) meets an invisible sphere around the head.

**A full room around real glasses** (socket phones that guess, laugh and write hat words):

```sh
node --import tsx scripts/qa/room-bots.ts --port <port> --code <ROOM> --players 30 --hook packages/games/thin-air/tools/room-bots.ts
```

**Sandbox** (the real rules and scene in one page, no room):

```sh
npx vite --config packages/games/thin-air/dev/vite.config.mjs --host 127.0.0.1 --port 4400
# http://127.0.0.1:4400/?people=3      query options are listed at the top of dev/sandbox.tsx
```

## Settings (the host's Game rules, between rounds)

| Setting | Choices (default first) |
| --- | --- |
| Drawing time | 70, 45 or 90 seconds |
| Length | Everyone draws once (12 at most) · Quick: up to 6 drawings · Everyone draws twice (24 at most) |
| Cards | Medium, tricky, fiendish · Easy, medium, tricky |
| Pack | Everything, or one of 22 themed packs |
| Twists | Now and then · Every turn · None (one line, vanishing ink, invisible ink, rush job) |
| The hat | On. Two phones can write for each other if a third person or computer player can guess. |
| Two teams | Off (needs four or more phones) |
| A short lesson for first-time wearers | On |
| Computer guessers fill a small room | On. They top the room up to three guessers. Switching them off requires two phones. |

Between turns you can write a word for the hat, opt out of wearing the glasses, pass your turn or pass someone else's after 40 seconds without a start. Your phone keeps a half-written word when the drawing starts. A word already dealt stays on the card until the artist chooses or passes.

The final scores also have the **Leave me out of wearing the glasses** switch. If everyone sits out, one person must turn that switch off before **Play again** can reset the scores and gallery.

## Roster

**64 seats: the glasses and up to 63 phones**, the platform's ceiling. Everyone guesses at the same time except the artist and anyone who wrote the word. What is limited is how many people get to wear the glasses in one evening (6, 12 or 24 drawings by the Length setting); the wearing order and sit-out choices carry over Play again and lobby replay, so a big room gets round everybody over several evenings, and Teams gives every side a wearer every other turn. Solo is the glasses alone with three computer guessers.

The [historical measurements](#historical-measurements) include a full room.

## First run on real glasses

Nothing here has met a real hand or a real display. Every number that depends on one is in the **tuning panel**, which changes the game live and needs no code:

- **In the glasses**: while waiting to start a turn (before pinching "I am …"), pinch **Tune the glasses**. One number at a time with what to watch for, big **−** and **+**, **Back**/**Next**, and a practice pen so a change is felt at once.
- **On any phone**: between turns, open **Glasses tuning (for whoever is setting them up)**. This is the one to use while somebody else wears the glasses and says what they see.
- **On the glasses' own page**, before entering XR: the fold in the corner, or Settings.
- The TV cannot have a panel of its own: a display seat cannot send actions on this platform. The host's phone does the same job.

Values are kept on the glasses' device and relayed through the room, so they survive rounds and reloads. **Back to the starting values** (on a phone or the glasses' page) undoes everything.

The stand-in headset's window is 56° tall. Real displays vary, so check the size and position of the cards on the glasses first.

Do this once, in order. Each line names what to look for and which control to turn.

| # | Do this | If you see… | Turn |
| --- | --- | --- | --- |
| 1 | Enter AR. Look at the "I am …" card | Text too small, or the card cut off at the edge of the display | **Card size** up / down |
| | | Text hard to focus on, or doubled | **Card distance** up |
| | | The card sits too low or too high | **Card height** |
| 2 | Open **Tune the glasses** and draw a slow circle with the practice pen | The line wobbles though your hand is steady | **Pen smoothing** up |
| | | The line trails behind your fingers or rounds corners off | **Pen smoothing** down |
| | | Knots from tiny tremors / small dots do not appear | **Smallest pen step** up / down |
| 3 | Hold one long line for three seconds | It breaks into dashes | **Pinch release wait** up |
| | Let go | The line keeps going after you let go | **Pinch release wait** down |
| 4 | Draw a wide arc out to the side and back | The line ends as your hand nears the edge of the cameras' view | **Lost hand wait** up |
| | | Separate shapes get joined when your hand comes back | **Lost hand wait** down |
| 5 | Draw fast zigzags | Straight spikes shoot across the drawing | **Fastest hand accepted** down |
| | | Fast strokes are cut in two | **Fastest hand accepted** up |
| 6 | Look at the ink against the room | Hard to see / details run together | **Ink width** up / down |
| | | Washed out in a bright room / the halo smears small shapes | **Ink glow** up / down |
| 7 | Close tuning, start a turn, take the lesson. Look down for the palette | You must look too far down to find it | **Palette drop** down |
| | | Strokes drawn low land on the palette | **Palette drop** up |
| | | Colours hard to hit | **Palette size** up, or **Palette distance** down |
| | | The palette does not fit in the display | **Palette size** down |
| 8 | Hands down, draw by pointing or by looking (no tracked hand) | Ink appears too close or too far | **Gaze canvas distance** |

Also watch for, with no control to turn (tell the developer):

- **The word strip while drawing.** It sits above the middle and fades while a line is drawn. If it still covers the drawing on a narrow display, it needs to move.
- **Looking down at the palette.** It only answers while you look at it. Whether that feels natural or fussy needs a person.
- **Arm fatigue** over a 70-second turn; 45 seconds is in Settings.
- **See-through blending.** Colours are bright and nothing depends on a dark fill, but how thin glowing lines read against a lit room has not been seen.
- **Frame rate.** See the stereo cost below; if drawing stutters late in a long drawing, say how much ink was up.
- **Handing over.** The glasses cannot tell whose head they are on. "I am Mira" covers the cards; nothing stops the previous wearer from pinching it.
- **The same sound twice.** The TV and the glasses both play the pen and the chimes; whether that is pleasant in a room is unknown.
- **Phones**: native keyboards, autocorrect, and a phone that sleeps mid-guess, on real devices.

## Historical measurements

These measurements describe the 2026-12-07 build. The development machine used software rendering. Frame rate on physical glasses remains unmeasured.

### Fairness

`tools/balance.ts` plays whole evenings through the real rules with model guessers, not people. The model is the assumption to check first with a real room: the median time to solve a card is taken as 12 / 22 / 40 / 75 seconds by tier (easy to fiendish) with a log-normal spread of 0.7, and each hint cuts the remaining wait to 80%. Full output: `output/xr-prototypes/thin-air/balance.txt`.

| Eight people, 70 s, a random card | Guessers who got it | A guesser's turn | The artist's turn | Everybody got it | Turn lasted |
| --- | --- | --- | --- | --- | --- |
| Medium | 97% | 350 | 336 | 79% of turns | 52 s |
| Tricky | 84% | 268 | 382 | 38% | 64 s |
| Fiendish | 58% | 163 | 357 | 5% | 70 s |

- **Which card pays?** If every artist always took the same card: medium 331, tricky 380, fiendish 366 points a turn. Harder pays a little more and no card is a trap. If tricky and fiendish turn out twice as slow to solve as assumed, it flips to 335 / 220 / 174: then raise `LEVEL_FACTOR` in `src/types.ts` for those tiers, or play 90 seconds.
- **An artist's turn against a guesser's turn**: 1.13× with two people, 1.32× with four, 1.38× with eight, 1.41× with sixteen, 1.49× with 32, 1.46× with 63. Drawing is worth a little more than guessing at every size.
- **Does the best guesser win?** Skill against final rank: 0.55 with four people, 0.75 with eight, 0.87 with sixteen and with 32, 0.89 with 63.
- **Turn length** (eight people; guessers who got a tricky / a fiendish card): 45 s 68% / 40%, 70 s 84% / 59%, 90 s 90% / 71%. 70 seconds is the default because the last hint (75% of the turn) still leaves 17 seconds to use it.
- **Room size** hardly moves it, by design (the artist scores the room's average, not its total): medium 91–97%, tricky 83–87%, fiendish 58–63% from two people to 63.
- **Easy cards on**: 99% get an easy card, in 40 seconds on average. That is the “house” tier, which the default leaves out.

### Words

The 22 packs contain 1,763 cards, including 998 phrases. There are 249 easy, 439 medium, 467 tricky and 608 fiendish cards. The default deck has 1,514 cards, a card is not dealt to the same room twice until its deck runs out, and an evening of twelve drawings deals 36 at most.

### Your sketchbook

Your phone follows the gallery until you take control. Drag a sketch, pick a drawing with the arrows or scrub Replay to watch the artist build it at your own pace. The show continues for everyone else. You can also browse the drawings on the results screen. Turn the sketch and tap **Save art** to download a 1440 × 1080 PNG on this device. The card includes the revealed word and artist’s display name. The game never uploads the file.

### Sound

`tools/sound-check.mjs` renders every cue offline through the game's own player and limiter (`output/xr-prototypes/thin-air/sound/`: `report.md`, one WAV a cue, `all-cues.wav`).

- 30 cues, 34 renders. Peaks from −21.5 to −5.1 dBFS; median loudness −28.1 dBFS; nothing clips and nothing is silent.
- The loudest moment the game can make (the first right guess landing on the reveal, with the pen, the clock and last call sounding) peaks at −5.8 dBFS.
- No two cues are alike: the closest pair is the button press and the clock tick at 0.71 (1.00 is the same sound; the check fails above 0.8).
- Music is the existing `lantern-lounge.mp3`, on the TV only: −29.7 dB mean between turns, −38.9 dB while somebody draws, 10.9 dB under the median cue.

### Drawing cost

| Where | Draw calls | Triangles |
| --- | --- | --- |
| Glasses, stand-in (one eye): a card up | 9 | about 70 |
| Glasses, stand-in: drawing, palette open | 24 | 1,000 to 2,000 |
| Glasses, emulated two-eye session: waiting to start | 14 | 8 |
| Glasses, emulated two-eye session: hand ray on the card | 18 | 144 |
| TV, 63 phones, mid-drawing | 15 | 2,566 |

Two eyes cost exactly twice one eye's draw calls (7 and 9 a frame in the stand-in for the same two moments), so expect about 48 calls while drawing with the palette open. Ink is the only thing that grows: a drawing at the cap (2,400 points) is about 48,000 triangles an eye. No shadows, no post-processing, no second render pass, nothing that depends on a dark fill.

### A full room

From the 63-phone run (two phone pages, 61 socket phones, the TV at 1920×1080, the development machine at a load average of 40 to 55):

- Snapshots average 1,725 bytes with 63 phones. The platform sends twenty a second, so about 34 KiB a second to each phone and 2.1 MiB a second for the room. (The loaded machine managed 16.9 a second in this run: 28 KiB a second to each phone.)
- 917 guesses, hat words and votes: every one answered (18 of them with an honest refusal: a hat word already in the hat, a second guess sent before the first was answered). Acknowledged in 48 ms (median), 207 ms (95th percentile), 383 ms (worst).
- 34 to 44 of 62 computer guessers got each of six tricky cards.
- The TV shows the top eight and "and 55 more on their phones", the last five guesses, and both team totals; a phone shows its own place and score.

### The lesson

A scripted hand finishes the four steps (draw, colour, undo, done) in 9.7 seconds of game time; at the demo's unhurried pace it takes about 12. A person's first time is unmeasured.

## Historical checks and limitations

The 2026-12-07 checks used an isolated build, headless Chromium, software WebGL, a scripted stand-in headset, emulated phones and socket phones. See the [current XR QA report](../../../../output/astra-xr/QA.md) for later checks.

**In a real room** (`tools/qa-room.mjs`: the real room server and sockets on a stepped clock; reports and screenshots in `output/xr-prototypes/thin-air/qa-<mode>/`):

- **Solo** (the glasses and three computer guessers), 37 of 37 checks: the lesson by doing, ticked off step by step on the TV; a card, a drawing; a turn that runs out on the clock and one ended by **Done**; the gallery, awards and final scores; **Play again** pinched in the glasses starts a second evening; the platform's results; **Play again** on the TV starts a new round.
- **A typical room** (five people in two teams: phone pages at 390×844 and 320×568 and three socket phones; a sixth joins late), 49 of 49 checks:
  - the TV ticks the lesson off as the wearer does it;
  - the cards and the word are searched for in the TV's page, the public view, both phone pages and every socket phone's snapshots, while choosing and while drawing;
  - a typed wrong guess, a near miss, a right guess, the laugh vote;
  - a phone reloaded mid-turn keeps its seat, its guesses and its half-typed guess; the TV reloaded mid-drawing keeps the ink and replays no sounds; a dropped socket rejoins its seat and can still guess; a phone gone for twenty seconds is marked away and comes back;
  - the glasses taken off pause the clock and put back on resume it with the same time left; a pinch lost for one frame keeps the line going and a half-second lift ends it;
  - a refused turn passes the glasses on; a late joiner is seated and plays from the next evening; a phone that leaves for good is marked away and the evening goes on;
  - after the results the host presses **Play again**, removes the seat of the one who left (the platform starts a round only with every seat connected) and changes the rules (one pack, a twist every turn); the rematch plays by them with the late joiner in.
- **The maximum** (63 phones: two pages and 61 sockets, two teams, the TV at 1920×1080, six turns), 39 of 39 checks: a 64th phone is refused; every guess is answered; the TV's short scoreboard and feed; the finale; results; **Play again** with 63 phones starts a new round.
- **Layout** in all three: no sideways scroll and no clipped text on the TV at 1280×720 and 1920×1080 and on phones at 390×844 and 320×568, in the lobby, choosing, drawing, "you got it", the reveal, the finale and the results.

**Elsewhere**:

- Rules tests (41, in `tests/`): the word reaching only the headset seat until the reveal, the public feed, who may guess and when, strokes and their caps, a full house of 63 phones inside one message, scoring, Done and the last call, a whole evening with its gallery, awards and rematch, the wearing order, no card dealt twice, solo with computer guessers, refusing a turn, phones that drop, the hat, twists, the laugh vote, teams, the lesson relayed to the room, tuning, the filter, point packing, guess matching and near misses, the pen and the pinch latch. `tests/thin-air-room.test.ts` plays a turn over real sockets.
- Emulated WebXR (`packages/party-xr/tools/emulated-xr.mjs --game thin-air`), 19 of 19: a real `immersive-ar` session with two eyes, a hand's pinch as select, glasses off and on, session end and re-entry. It passed on the final build, and in nine of eleven runs over the day; twice, while two other recordings loaded the machine, the session was not running when the head-pose check began. A socket reconnect remounts the scene and ends its session by design (the wearer pinches Enter again); that is the likely cause and it was not caught in the act.
- Phone layout in the sandbox page: 320×568, 390×844, 568×320 (landscape) and a keyboard-height 320×300, through every phase, and 63 people at 360×740. At 320×300 the clock, the hint tiles, the guess box and the Guess button all fit without the platform's header; with it the button's lower edge is under the keyboard, and the keyboard's own Send key sends.
- The demo video was watched frame by frame.

**Not tested, and why**:

- **Real glasses**: optics, field of view, hand tracking quality, frame rate, see-through colours, comfort. Nothing has ever run on them.
- **Real phones**: native keyboards, autocorrect, a locked or sleeping phone waking up (a reload and a dropped socket stand in for it), mobile browsers' own chrome.
- **People**: whether the lesson takes under half a minute, whether tricky cards are tricky, whether the scoring feels fair, whether anything is funny. The fairness numbers come from a model.
- **A network**: everything ran on one machine over loopback. 63 phones on one home router is untested.
- **Landscape phones and a keyboard-height phone in a real room**: only in the sandbox page.
- **Timing on a reloaded page in the recorder**: the platform's hub answers a socket's first clock ping in real time, which under the recorder's stepped clock leaves a reloaded page on the wrong server time. The QA scenario sends that ping after the rejoin instead. In a real room the two clocks are one, so this is a property of the recorder; it is listed here because the reload checks depend on the workaround.

## Tests and tools

```sh
node --import tsx --test packages/games/thin-air/tests/*.test.ts      # rules, secrecy, ink, pen, matching, word list, filter, bots
node --import tsx --test tests/thin-air-room.test.ts                   # a turn over real sockets (platform repository)
node --import tsx packages/games/thin-air/tools/balance.ts             # scripted evenings on the real rules; prints the fairness numbers
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/thin-air/tools/sound-check.mjs
npm run build:isolated -- <run>
THIN_AIR_QA=solo XR_OUT=output/astra-xr/thin-air/qa-solo PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/party-xr/tools/record-demo.mjs \
  --build <run> --scenario packages/games/thin-air/tools/qa-room.mjs --port 4402 --fps 10 --max-seconds 20 --out output/astra-xr/thin-air/qa-solo/clip.mp4
```

- `tools/qa-room.mjs` uses a room on a stepped clock. Choose `solo`, `room` or `max` for `THIN_AIR_QA` and use a separate `XR_OUT` and clip path for each run. Screenshots and `report.json` go to `XR_OUT`.
- `tools/room-bots.ts`: Thin Air's phone side for the platform's socket bots.
- `tools/drive.mjs`, `tools/shapes.mjs`: drive a stand-in headset page (pinch a control, take the lesson, pick a card, draw with depth); scripted drawings.
- Set `XR_OUT=output/astra-xr/thin-air` for both `tools/demo.mjs` and `tools/compose.mjs`. Write the recording to `output/astra-xr/thin-air/raw.mp4` with `--keep-frames` before composing the demo.
- `tools/cover.mjs` renders the earlier `cover.webp` from `tools/cover.html`. The catalog uses `poster.webp` from the [XR artwork](../../../public/games/XR-ART.md) collection.

Scripts read `window.__thinAirTargets()` on the headset page (where each in-world control is on the stand-in's view, and what that seat has been told) and `window.__thinAirView()` (the public view a screen is showing). The first exists only on the headset seat's page.

## Historical captures and videos

The files under `output/xr-prototypes/thin-air/` document earlier builds. The [current demo](../../../../output/astra-xr/thin-air/demo.mp4) and [QA report](../../../../output/astra-xr/QA.md) live under `output/astra-xr/`.

- `demo.mp4`: the demo (100 seconds, 1920×1080, 30 frames a second, with sound). Every frame shows the TV, the glasses' own view and two phones, with a caption. One tricky card, “parachute”: the lesson, the cards, a word written for the hat, the drawing and the guesses, the last call and the reveal, then the gallery, the awards and the final scores. Recorded in a real room on a stepped clock with `tools/demo.mjs` and composed with `tools/compose.mjs`. Two people pass the glasses on off camera so that the artist is the one whose phone is away, which is why the drawing is numbered 3 of 3. `captions.json` is what the composer read; `raw.mp4` is the recorder's own uncaptioned cut. The 641 MB of recorded frames were deleted: composing again means recording again.
- `shots/`: eight stills from it (lobby, lesson, card, drawing, guesses, reveal, gallery, scores).
- `demo-prototype.mp4`: the prototype's video, kept for comparison; `prototype/` holds its old screenshots.
- `qa-solo/`, `qa-room/`, `qa-max/`: `report.json` (every check, the turns, the measured numbers) and screenshots of the TV, the glasses and the phones from the three real-room runs.
- `emulated/`: the emulated-WebXR check's report and screenshots.
- `sound/`: the sound check's report and the rendered cues.
- `balance.txt`: the fairness runs.
