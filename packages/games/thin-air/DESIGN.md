# Thin Air: design

One person wears XR glasses and draws a secret word in mid-air with their fingers. Everyone else races to type what it is on their phone while the TV shows the drawing grow. Draw-and-guess is a genre; the name, the word list, the rules, the art, the sound and the UI here are original. How to run it, what was tested and the first-run checklist for real glasses are in the [README](README.md).

## The loop

A whole evening is one platform round, so the wearer never leaves XR between turns. The turn director is `packages/party-xr/src/turns.ts`; this game adds the cards, the ink, the guesses, the score and the show at the end.

| Phase | Glasses | TV | Phones |
| --- | --- | --- | --- |
| `handoff` | "Mira wears the glasses next" | "Mira, you're up!", the last crowd favourite, the hat | Wearer: "You're up", pass, sit out. Others: write a word for the hat |
| `ready` | One big card to pinch: "I am Mira". First time: a lesson by doing. Then the cards, one at a time | "Mira is learning the pen" with the lesson's four steps ticked off as she does them / "is choosing a card…" | Wearer: pass, or start with a surprise word. Others wait; after 40 s anybody may pass the glasses on |
| `live` (45, 70 or 90 s) | The word, the clock and a time bar in one strip; the newest guess above it; the palette at the waist | The drawing, letter blanks, hints, clock, who has it, the last five guesses | Type guesses, as many as they like |
| `paused` | "Paused: put the glasses back on" | "Paused", clock frozen | Guessing stays open |
| `recap` (11 s) | The word, how many got it, points for the drawing, who is next | The word turned over tile by tile, a full turn around the drawing, the wrong guesses | The word, their points, a vote for the funniest wrong guess |
| `finale` (48 s) | Final scores, **Play again** | The gallery, the awards, the final scores | Their place, their awards, **Play again** |

The glasses cannot tell whose head they are on, and the last wearer may still be looking when the next turn begins. So the cards stay hidden until the new wearer pinches "I am Mira", and nothing starts on a timer: only the wearer's choice (or the button on their own phone) starts the clock.

A turn ends when the clock runs out, when every guesser has it, or ten seconds after the wearer pinches **Done** ("last call"), so a slip of the hand cannot end a turn on the spot.

## Seats and roster

The glasses are a device seat, not a person (`party-xr/src/seats.ts`). People are the phone seats; the director names who wears. Scores belong to people. With no phones at all the glasses' seat is the only "person" (solo). Computer guessers top a small room up to three guessers (`bots: 'auto'`); they are not room seats, they are left out of the results, and they take an award only when no person earned it.

**Roster: 64 seats, the platform's ceiling: the glasses and up to 63 phones.** Nothing in the rules grows with the room except the roster itself. Everybody but the artist guesses at once, so a big room is not a long wait; only the wearing is limited, by the evening's length rather than by the room: quick is up to 6 drawings, standard is one each up to 12, long is two each up to 24. Play again and lobby replay both keep the queue. Everyone who wants a turn gets an offer before a repeat. Passing moves you to the back. Sitting out lasts until you volunteer or leave the room. Teams are there for the same reason: in a big room your side has a wearer every other turn. What a full room costs on the wire and on the screens is measured in the README.

## What keeps it fresh

- **Words** (`src/content.ts`, server only): 1,763 entries written for this game, in four tiers (249 easy, 439 medium, 467 tricky, 608 fiendish) and 22 packs; 860 are phrases or sayings. Each entry carries the alternatives that count as right and the near words that earn "close". A turn offers one card of each of three tiers, from different packs: medium, tricky, fiendish by default (the owner's note: harder than "house"); the Cards setting swaps in easy, medium, tricky. The Pack setting keeps a whole evening to one theme. A room does not see a word twice until it has used most of the list (kept per room, across rounds).
- **The hat**: between turns any phone may write something for somebody else to draw (2–28 characters, up to three per phone, 189 in a full room). It is offered to a wearer as a fourth card, "written by the room", never to its own writer. The writer scores with the artist and sits out the guessing. The hat needs two people on phones and at least one other guesser, who can be a computer player. A card waits in the hat if everyone who could guess it is away. The hat survives Play again and a new round in the same room. Rude entries are refused.
- **Twists** (`twists: some | all | off`): one turn played by a different rule. One line (a new line wipes the last), vanishing ink (seven seconds a line), invisible ink (the artist cannot see their own drawing; the room can), rush job (half the clock). Under "some" a twist comes up on about a third of turns, never on the first, never twice running and never for somebody's first time in the glasses. The artist's points are multiplied by 1.5 on a twist turn.
- **Teams** (four or more phones): sides alternate down the wearing order. The TV shows each side's average, so uneven sides are fair, and the better side wins together.
- **The laugh vote**: at the reveal every phone may vote once for a wrong guess that is not its own; the favourite earns 150 and is shown while the glasses change heads.
- **The gallery and the awards**: the evening ends with its best-guessed drawings (three at most) and the one nobody got, each drawn again line by line, in the order it was made, with its artist and its funniest wrong guess; then awards (Sharpest eyes, Lightning thumbs, Clearest hand, Abstract genius, Class clown, Ghostwriter, So close), then the final scores. Play again deals a new evening without anyone leaving XR; the platform's results follow when nobody does.

## Looking at the ink

The phone and TV decode the same closed strokes and relayed open tail. A phone uses a 2D canvas to project the 3D points from its own angle. Turning one sketch changes only that screen. The artist’s phone stays on the drawing instructions, including during Invisible Ink. Replay and export use the finished gallery already supplied by the server.

## Secrecy

The cards and the chosen word live only in server state. They appear in exactly one projection: the private view of the headset seat. The wearer's own phone does not get the word, because it is lying on a table. In AR the wearer can see the real TV, so the TV never shows the cards or the word either: the data for them never reaches it. The public view carries letter blanks and, from `recap` on, the word. Hints are public and timed: the pack after 30% of the turn, a letter at 50%, more at 75%.

The guess feed is public, so it is filtered on the server: a wrong guess shows its text, a near miss shows only "Mira is close!", a right guess shows only "Mira got it!". The guesser alone is told which of their guesses was close. A word out of the hat is hidden from everybody but its writer until it is drawn.

`tests/rules.test.ts` searches every string the room and every phone receive for the cards and the word, while choosing and while drawing; `tools/qa-room.mjs` does the same in a real room against the TV's page, the phones' pages and every socket phone's snapshots.

## Guess matching and the filter (`src/match.ts`, `src/clean.ts`)

Generous, but never by accepting a different real word.

- Normalise: lower case, strip accents and punctuation, drop a leading article, fold simple plurals, compare with and without spaces.
- **Right**: equals the word or one of its authored alternatives; contains it as whole words ("a big balloon"); or is a safe typo: doubled letters, or one edit on words of 7+ letters and two on 10+, with the same first letter, and the guess is not another word the game knows.
- **Close**: an authored near word, a 4+ letter part of the answer or a word of a phrase, or an almost-spelling.
- Anything else is wrong. A guess is 1–32 characters, one per 400 ms per person.
- Profanity and slurs: a wrong guess that trips the filter is shown as a bleep in the feed and is left out of the laugh vote; a hat word that trips it is refused. The filter folds spacing, repeats and look-alike characters, and has an allow-list for innocent words that contain a rude one; the whole word list is checked against it in the tests.

## Scoring

- Guesser: 100 plus up to 400 for the time left when they get it, plus 100 for being first.
- Artist (and whoever wrote the word): the room's average guess score for the turn, times the card's factor: 0.7 easy, 1 medium, 1.5 tricky, 2.4 fiendish (1.5 for a hat word), times 1.5 on a twist turn. Averaging over everybody who could have guessed makes the artist's turn worth about the same in a room of 4 and a room of 63, and makes a card nobody gets worth nothing however hard it was.
- The laugh vote: 150 to the favourite wrong guess.
- Results rank people; ties share the win; with teams the side with the better average wins together.

The factors were set with `tools/balance.ts` (scripted guessers on the real rules); the numbers it measured are in the README.

## Ink is data (`src/ink.ts`)

World frame: WebXR `local-floor`: metres, +Y up, −Z forward. The stand-in uses the same frame with its head at (0, 1.6, 0).

- A point is three coordinates quantised to 2 mm in ±4.096 m, packed as six base64url characters. A stroke is one colour digit plus its points.
- **Glasses → server**: held input at up to 40 Hz carries the pose, the pen tip and the tail of the stroke being drawn: `{ turn, stroke number, colour, index of first point, up to 32 points, pen down }`. Held input is coalesced and can be dropped, so the tail overlaps and the server appends by index (`addTail`; a gap is joined with a straight run and later tails still line up). Pen up closes the stroke.
- **Server**: appends, simplifies a closed stroke (Ramer–Douglas–Peucker, 3 mm), and enforces caps: 320 points a stroke, 2,400 points and 120 strokes a drawing (14.4 KB packed, under half of the 32 KiB message cap). Beyond the cap the pen runs dry; undo and clear give ink back.
- **Server → screens**: closed strokes, the roster, the gallery and the tuning are snapshot-cache fields, so they travel only when they change and to a screen that joins or reloads. The open stroke travels as a 32-point tail in every snapshot.
- **The wearer's own line** never waits: the glasses draw their local points at once and drop them when the server's closed stroke with the same number arrives.
- **The gallery** keeps each drawing thinned to 400 points, so an evening's four drawings ride in the cache.

## The pen (`src/pen.ts`) and the tuning panel (`src/tuning.ts`)

1. **Fingers** (hand joints tracked): the pen is the pinch point of the hand that pinched; pinch and hold draws, release stops. A line belongs to the hand that began it.
2. **Ray** (no joints, or the stand-in): the pen is where the pointing ray (hand, else head gaze) leaves an invisible sphere around the head: a curved canvas at arm's length.

Real hand tracking flickers, so the pen is lenient in three ways, each a number in the tuning panel: a pinch that drops for less than the **release wait** (120 ms) does not break the line; a drawing hand that leaves the cameras' view is given the **lost-hand wait** (400 ms) to come back, and the points it would have drawn are kept; a sample that would need a hand faster than the **fastest hand accepted** (6 m/s) ends the line there instead of drawing a spike. A one-pole **smoothing** filter (35 ms) steadies the tip, and a **smallest step** (6 mm) keeps tremor out of the data.

Fourteen numbers depend on real hands and real optics: those five, the gaze canvas distance, ink width and glow, the cards' distance, size and height, and the palette's distance, drop and size. `TUNABLES` holds each with its range, its default and one line each for "raise it if…" and "lower it if…". They are edited without touching code in three places: **in the glasses** ("Tune the glasses" while waiting to start: one number at a time, big − and +, and a practice pen so a change is felt at once), **on any phone** (a fold under the waiting screen), and **on the glasses' own page** (a fold in the corner before entering XR, and under Settings). A change is relayed through the room (`tune` action → the cached `tuning` field), kept on the glasses' device, and survives rounds. The TV has no panel of its own because a display seat cannot send actions on this platform; the phone in the host's hand does the same job.

## In the glasses (`src/wearer.ts`)

One thing at a time, in the middle of the view; everything is bright outlines and never depends on a dark fill.

- **Unlock**: one card, 72 × 30 cm at 1.5 m.
- **The lesson** (first time only, about ten seconds for a scripted hand): draw a line, look down and pinch a colour, pinch Undo, pinch Done. Each step waits for the wearer to do it; the tool to pinch next is lit; "Skip the lesson" is always there. Each step done is sent to the room (the `step` action), and the TV ticks the four steps off as they happen, so everybody waiting learns the controls before their own turn.
- **The cards**: one card in the centre with its tier and pack, "Show me another card" beneath it. Three cards side by side would not fit a narrow display.
- **While drawing**: one strip above the drawing space (clock, how many have it, the word, a time bar) which fades to a fifth while a line is being drawn; the newest guess appears above it for two seconds; a right guess is never pushed off by a wrong one.
- **The palette**: six colours, Undo, Clear, Done, at waist height, tilted up at the eyes. It answers only while the wearer looks down at it, so a stroke drawn low never lands on a button, and the strip rises out of its way.
- A pinch that starts on a button presses it and is never ink, and neither is the rest of that pinch.
- **Cost**: the wearer's scene is two draw calls a layer of ink at any size, one for the sparks and one a panel: 9 calls on the cards, 24 with the palette up (measured in the README).

## What the TV shows (`src/scene.tsx`, `src/hud.tsx`)

A drawing made in space is only readable from near where it was drawn, and a flat screen has to work for its depth. The TV does not show the raw head camera. Its main view stands where the wearer has been standing (smoothed over seconds), frames all the ink and is never still: a slow sway turns depth into parallax. Under the drawing is a plate of light; the ink's glow lands on it, and ink further than the middle of the drawing is dimmer, so the room can tell which line is in front. A corner view circles the drawing from the far side with the wearer's avatar in it. A dot shows where the pen is; guesses and right answers throw sparks in the seat's colour.

At the reveal the word turns over tile by tile, the drawing flares, and the camera takes one full turn around it: this is where "it looked like THAT from the side?" lands. In the gallery the camera sweeps past each drawing as it is redrawn.

At 63 phones the TV shows the top eight and "and 55 more on their phones", a "got it" meter instead of a list, and the last five guesses; each phone shows its own place.

## Phones (`src/phone.tsx`)

One column that fits 320 px in both orientations with the keyboard open: the input and its button stay together at the top. A phone speaks up only for its own person (your turn, you got it, you are close). The draft of a guess is kept across a reload. Between turns: the hat, "leave me out of wearing the glasses", and the tuning fold.

## Sound (`src/audio.ts`)

Thirty cues synthesised at runtime through party-xr's `XrSfx`, one for every event: the pen's hum (pitch follows pen speed) and the pluck of a line landing, the tools, a wrong guess, a near miss, a right guess, the first right guess, a hint, the clock's last ticks, last call, pause and resume, the reveal and each letter tile, the laugh vote, the hand-over, a twist, a word in the hat, the nudge, the finale, each gallery drawing and each award, and "you're up" on a phone. `tools/sound-check.mjs` renders every cue offline and measures level, clipping and how unlike the others it is (numbers in the README). The music bed is a track already in the collection (`public/games/thin-air/music/lantern-lounge.mp3`), looped on its musical loop, on the TV only, at 0.26 between turns and 0.09 while a drawing is on.

## Surviving a party

- **Taking off the glasses** pauses the clock. Guessing stays open. The drawing stays fixed while the wearer moves. After tracking restarts it appears in front of them again and the next pinch starts a fresh line.
- **A phone that locks, sleeps or reloads** keeps its seat, guesses and draft. A disconnected phone shows as away at once and keeps its place for 20 seconds. After that it stops holding up the reveal and gets another chance to wear at the end. Correct guesses always count. The reveal fixes the guesser count and the artist’s score.
- **Somebody who refuses their turn** passes from their own phone, or sets "leave me out". After 40 seconds without a start anybody may pass the glasses on.
- **A pinch that will not register**: the wearer's own phone can start the turn with a surprise card.
- **Late joiners** watch the evening and are dealt in at the next round (the roster of a platform round is fixed); a phone that stays disconnected for 20 seconds loses its place in the wearing order. Before the next round the host removes that seat in the lobby, because the platform starts a round only with every seat connected.
- **Settings** change between rounds; Play again in the round keeps them.

## Computer guessers (`src/bot.ts`)

Planned at turn start from the round seed. A bot waits for real ink, offers one to three wrong guesses from the word's own pack, perhaps a near miss, and then maybe (55–85%) the right word, never sooner than 14 seconds of drawing and later for a harder card. It never sends the answer as a "wrong" guess. If the artist pinches Done, a bot whose answer was due within twenty more seconds gives it in the last call.

## Module map

| File | Role |
| --- | --- |
| `src/manifest.ts`, `src/types.ts` | Manifest; wire and view types, palette, limits, settings |
| `src/content.ts`, `src/match.ts`, `src/clean.ts` | The word list (server only); guess judging; the profanity filter |
| `src/ink.ts`, `src/pen.ts`, `src/tuning.ts` | Point packing, tails, simplification, caps; where the pen is and when it is down; the tunable numbers |
| `src/bot.ts`, `src/server.ts` | Computer guessers; the rules: turns, cards, ink, guesses, scores, the hat, twists, teams, the finale, projections |
| `src/show.ts` | Standings and the finale's running order, shared by every screen |
| `src/client.tsx`, `src/phone.tsx`, `src/hud.tsx`, `src/tune.tsx` | Module, lobby, settings, music; the phone; the TV overlay; the tuning panel |
| `src/scene.tsx`, `src/wearer.ts` | One scene component: the TV's view, the glasses' mount; the wearer's pen, cards, lesson, palette and tuning |
| `src/ribbon.ts`, `src/fx.ts`, `src/audio.ts` | Ink meshes and shader; sparks; sound recipes |
| `dev/` | Sandbox: the real rules and scene in one page, no room server |
| `tools/` | Stand-in driver, scripted drawings, real-room QA, socket phones, balance run, sound check, demo and cover |

## What comes from party-xr, and what is worked around

Used as is: seats and the lobby (`parseXrSeat`, `validateXrStart`, `XrLobbyView`), the turn director, the pose codec and `PoseTrack`, `mountXrHeadset` with its stand-in, `XrStage`, the UI kit (`XrPanel`, `XrButton`, `XrHud`, `XrBanner`), `mountXrMirror` with its avatar and corner view, `XrMirrorFrame`, `XrHeadsetPanel`, `XrSfx`, `computerPlayers`.

Added to party-xr for this game (opt-in, listed in its README and REQUESTS.md): an optional `note` on `XrLobbyView`.

Worked around locally:

- The director starts a turn on any pinch. Here the card starts it, so the rules pass `selects: 0` and call `startXrTurn` themselves, with `readyMs: 0`.
- The mirror's main camera is first person. `mountTv` lets `mirror.show` drive the avatar from it, then moves the camera to the stabilised view.
- The cards use their own `XrHud`, so their distance and size can be tuned without touching the shared default.
