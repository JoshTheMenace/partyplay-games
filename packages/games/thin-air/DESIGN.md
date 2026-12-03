# Thin Air: design

Prototype, 2026-12-01. One person wears XR glasses and draws a secret word in mid-air with their fingers. Everyone else races to guess it on their phones while the TV shows the drawing grow. One mode, one complete loop. Draw-and-guess is a genre; the name, word list, rules, art and UI here are original.

## The loop

A whole evening is one platform round, so the wearer never leaves XR between turns. The turn director is `packages/party-xr/src/turns.ts`; this game adds the word, the ink, the guesses and the score.

| Phase | Glasses | TV | Phones |
| --- | --- | --- | --- |
| `handoff` | "Mira, put on the glasses" | Who is up, the scores | Wearer: "you draw". Others: "get ready to guess" |
| `ready` | "Pinch when you are Mira", then three word cards (medium, tricky, fiendish; or easy, medium, tricky with the Words setting on easy). Pinch one | "Mira is choosing…" | Wearer: a "surprise word" button in case a pinch will not register. Others wait |
| `live` (70 s) | The word, the clock, the palette, their ribbon | The drawing, letter blanks, clock, guesses, who has it | Type guesses, as many as they like |
| `paused` | (glasses off or lost) | "Waiting for the glasses", clock frozen | Guessing stays open |
| `recap` (9 s) | The word, who got it | The word, a turntable of the drawing, points won, the wrong guesses | The word, their points |
| `finale` (20 s) | Standings | Standings | Standings, "Play again" (starts a new evening inside the same round) |

The glasses cannot tell whose head they are on, and the last wearer may still be looking when the next turn begins. So the words stay hidden until the new wearer pinches "I am Mira", and nothing starts on a timer: only the wearer's choice (or the button on their own phone) starts the clock.

A turn ends when the clock runs out, when every guesser has it, or ten seconds after the wearer pinches **Done** ("last call"), so a slip of the hand cannot end a turn on the spot. Everyone wears the glasses once (`laps` setting 1–2); short rooms repeat until there have been three turns.

## Seats

The glasses are a device seat, not a person (`party-xr/src/seats.ts`). People are the phone seats; the director names who wears. Scores belong to people. With no phones at all the glasses' seat is the only "person" (solo trial). Computer guessers top the room up to three guessers (`bots: 'auto'`); they are not room seats and are left out of the final results.

Roster: the glasses plus 0–8 phones (`players: 1–9`). Tested sizes are in the README.

## Secrecy

The three choices and the chosen word live only in server state. They appear in exactly one projection: the private view of the headset seat. The wearer's own phone does not get the word, because it is lying on a table. The public view carries letter blanks (`_ _ _ _`, one letter filled at half time) and, from `recap` on, the word.

The guess feed is public, so it is filtered on the server: a wrong guess shows its text, a near miss shows only "Mira is close!", a correct guess shows only "Mira got it!". The guesser alone is told `close`. Nobody else learns which text was close.

## Guess matching (`src/match.ts`)

Generous, but never by accepting a different real word.

- Normalise: lower case, strip accents and punctuation, drop a leading article, fold simple plurals, compare with and without spaces.
- **Correct**: equals the word or one of its authored `alts` (airplane / aeroplane / plane); contains it as whole words ("a big balloon"); or is a safe typo: doubled letters (baloon), or one edit on words of 7+ letters and two on 10+, with the same first letter, and the guess is not another word the game knows.
- **Close**: within two edits (one for words under five letters, same first letter), a word of a multi-word answer ("ice" for ice cream), a 4+ letter stem ("snow" for snowman), or one of the word's authored `near` words (boat for ship).
- Anything else is wrong. A guess is 1–32 characters, one per 400 ms per person.

## Ink is data (`src/ink.ts`)

World frame: WebXR `local-floor`: metres, +Y up, −Z forward, origin on the floor where the session started. The stand-in uses the same frame with its head at (0, 1.6, 0).

- A point is three coordinates quantised to 2 mm in ±4.096 m, packed as six base64url characters. A stroke is one colour digit plus its points.
- **Glasses → server**: held input at up to 40 Hz carries the pose, the pen tip and the tail of the stroke being drawn: `{ turn, stroke number, colour, index of first point, up to 32 points, pen down }`. Held input is coalesced and can be dropped, so the tail overlaps and the server appends by index (`addTail`; a gap is joined with a straight run and later tails still line up). Pen up closes the stroke.
- **Server**: appends, simplifies a closed stroke (Ramer–Douglas–Peucker, 3 mm), and enforces caps: 320 points a stroke, 2400 points and 120 strokes a drawing (about 14.5 KB packed, under half of the 32 KiB message cap). Beyond the cap the pen runs dry; undo and clear give ink back.
- **Server → screens**: closed strokes are the `ink` field of the snapshot cache, so they travel only when a stroke closes, on undo/clear, and to a screen that joins or reloads. The open stroke travels as a 32-point tail in every snapshot; a screen that misses part of it draws a straight jump until the closed stroke replaces it.
- **The wearer's own line** never waits: the glasses draw their local points at once and drop them when the server's closed stroke with the same number arrives.

## Pen

1. **Fingers** (hand joints tracked): the pen is the pinch point; pinch and hold draws, release stops.
2. **Ray** (no joints, or the stand-in): the pen is where the pointing ray (hand, else head gaze) leaves an invisible sphere of 0.8 m around the head: a curved canvas at arm's length. Drawing with your nose works and is funny.

A pinch that starts on the palette or a word card presses it instead of drawing. Palette: six bright colours, undo, clear, done. It sits low in front of the wearer, follows them lazily, and answers only while they look down at it, so a stroke drawn low never lands on a button. The word, the clock and an ink warning sit above the drawing space, a glance up.

## What the TV shows

A drawing made in space is only readable from near where it was drawn. So the TV does **not** show the raw head camera (it jitters and it would show nothing while the wearer looks at the palette). It uses a **stabilised wearer's-side camera**: it stands where the wearer has been standing (smoothed over seconds), frames the whole drawing, and sways a few degrees so depth reads as parallax. A dot and a faint ray show where the pen is. A corner view circles the drawing with the wearer's avatar in it, so the room also sees the ink from the side while it is made. At the reveal the main camera takes one slow turn around the drawing, which is where the "it looked like THAT from the side?" joke lands.

The TV never draws the word cards or the word label: they exist only in the headset scene, and the data for them never reaches the TV.

## Look

Ribbons are world-space tubes (five sides), not screen-space lines: they are correct in both eyes without per-eye work. A hot white core falls off to the stroke colour at the silhouette; a second, larger additive shell is the glow. All closed strokes are one mesh; open stroke and the wearer's local stroke are one more each: six draw calls for the ink at any size. The TV adds a dark stage with a faint floor and dims ink that is further from the camera than the middle of the drawing; the glasses draw none of that (the real room is the stage). Colours are bright only: on additive see-through displays black is transparent. In-world panels come from the party-xr UI kit, which switches from dark plates to outlines when the session's blend mode is `additive`; the scene clears to transparent whenever the session is see-through.

## Sound

WebAudio only, synthesised at runtime through party-xr's `XrSfx` (`src/audio.ts`): a pen hum made of short grains whose pitch follows pen speed (glasses and TV), a tick for a wrong guess, two notes for a near miss, a chime for a correct one, a last-call warning, a reveal flourish. No music.

## Scoring

- Guesser: 100–500 by time left when they get it, +100 for the first.
- Wearer: 100 / 150 / 200 / 250 (easy / medium / tricky / fiendish) for every guesser who gets it.
- Results rank people. Ties share the win.

## Computer guessers (`src/bot.ts`)

Planned at turn start from the round seed. A bot waits for real ink, offers one to three wrong guesses from the word's own category, and then maybe (55–85%) the right word, never sooner than 14 s after ink first appears and often too late. It never sends the answer as a "wrong" guess.

## Module map

| File | Role |
| --- | --- |
| `src/manifest.ts`, `src/types.ts` | Manifest; wire and view types, palette, limits |
| `src/ink.ts` | Point packing, tails, simplification, caps (server and client) |
| `src/pen.ts` | Where the pen is (pinch point or ray on the canvas sphere) and its jitter filter |
| `src/match.ts` | Guess normalisation and judging (server) |
| `src/content.ts` | The word list (server only) |
| `src/bot.ts` | Computer guessers (server only) |
| `src/server.ts` | Rules: turns, word, ink, guesses, scores, projections |
| `src/client.tsx`, `src/phone.tsx`, `src/hud.tsx` | Module, phone screen, TV overlay |
| `src/scene.tsx` | One scene component: the TV's mirror and camera, the glasses' mount |
| `src/wearer.ts` | The wearer's pen, local line, word cards, palette, status and floating guesses |
| `src/ribbon.ts`, `src/audio.ts` | Ink meshes and shader; sound recipes |
| `dev/` | Sandbox: the real rules and scene in one page, no room server |
| `tools/` | Stand-in driver, scripted drawings, browser QA, demo recorder |

## What comes from party-xr, and what is worked around

Used as is: seats and the lobby (`parseXrSeat`, `validateXrStart`, `splitXrSeats`, `XrLobbyView`), the turn director (`stepXrTurns`, `startXrTurn`, `finishXrTurn`, `skipXrTurn`, `restartXrTurns`), the pose codec and `PoseTrack`, `mountXrHeadset` with its stand-in, `XrStage` (each turn's drawing sits under its wearer), the UI kit (`XrPanel`, `XrButton`, `XrHud`, `XrBanner`), `mountXrMirror` with its avatar and corner view, `XrMirrorFrame`, `XrHeadsetPanel`, `XrSfx`, `computerPlayers`.

Worked around locally (each is a request in `party-xr/REQUESTS.md`):

- The director starts a turn on any pinch. Here the word choice starts it, so the rules pass `selects: 0` and call `startXrTurn` themselves, with `readyMs: 0`.
- The mirror's main camera is first person. `mountTv` lets `mirror.show` drive the avatar from it, then moves the camera to the stabilised view.
- `XrUi` hovers the first button whose grown rectangle the ray is in, so buttons on one plane sit further apart than the hit slack.
