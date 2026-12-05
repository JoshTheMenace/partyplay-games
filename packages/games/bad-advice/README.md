# Bad Advice

Prototype (2026-12-05). A loud game of trust. One person wears XR glasses and stands at Professor Bodge's machine, which puts a contraption on the bench: a row of levers, ropes, bottles or snapping plants, exactly one of them right. Everyone else is told something about which on their phone and shouts it. One or two of them are secretly lying and score when it goes wrong. The wearer does the deed with their own hand, takes the custard, and at the end of their turn points at whoever they think lied.

Design, rules, points and who is told what: [DESIGN.md](DESIGN.md). Shared XR pieces (seats, turns, the stand-in headset, the mirror, in-world UI): [party-xr](../../party-xr/README.md).

Status: playable from join to results in a normal build, catalogued as **in progress**. **Never tried on real glasses or with real hands**: there is no XR hardware on the development machine. See [What is not verified](#what-is-not-verified).

Demo: `output/xr-prototypes/bad-advice/demo.mp4` (88 s, 1920×1080, with sound), six stills in `output/xr-prototypes/bad-advice/shots/` (platform repository, not committed). The recorder's frames are kept beside it in `raw.mp4.frames/` (757 MB), so `tools/compose.mjs` can cut it again.

## How a turn plays

1. The TV names the wearer. They put the glasses on and see the workshop (or, in AR, the machine and its bench in their own room) with a card saying whose advice they are about to get. They pinch **Start** (or tap **Start my turn** on their own phone; it starts by itself after 30 seconds).
2. Every other phone is told its part for the whole turn: **helper** or **liar**. Nobody else is.
3. **Three contraptions** (2 or 4 in Settings), each harder than the last: 3 things, then 4, then 5 of which two must be done in order. For each:
   - It rises out of the bench and the machine names the job (3 s).
   - **Advice, 30 seconds** (20 or 45 in Settings). A helper's phone shows one true clue that is never enough alone ("It's blue", "It's not at either end"); a liar's shows the right thing, their partner and what each helper was told. Everyone shouts. Each adviser may tap one thing to plant a flag with their name on it over the bench, once, for good.
   - The wearer points at a thing and pinches to take hold; holding for a second does the deed, and so does dragging the hand the way the thing moves. Letting go early lets it spring back, and the room sees the half-pull.
   - Right: bulbs, fanfare, confetti. Wrong, or out of time: the custard cannon, the trapdoor, the kaboom or a very offended plant, and the right thing lights up too late.
4. **The accusation, 15 seconds.** Every adviser's name card floats in front of the wearer, who points at one and holds the pinch. Not choosing accuses nobody.
5. **The reveal.** A drum roll, the accused card turns over (LIAR or HONEST), any other liar is unmasked, then the sums: who earned what and why.
6. The glasses pass on. Everyone wears them once (twice in Settings; one or two people play two turns each), then final scores (any phone can start a rematch from there) and the platform's results screen.

## Trying it

All commands run from the platform root.

**With no glasses at all** (one computer is enough):

```sh
npm start                       # or an isolated build: npm run build:isolated -- my-run && HOST=127.0.0.1 npm run serve:isolated -- my-run 4460
```

Open the printed address, choose **Bad Advice** and **Play on this screen**: that window is the TV. In a second window open the same address, **Join with a code**, name it, open **This device is the glasses** and choose **Stand-in headset (no XR)**. Press **Start game** on the TV. In the stand-in window the mouse is the pointing hand and holding the button down is a held pinch; right-drag or the arrow keys turn the head. With no phones, three computer advisers hover by the machine, say their clues in speech bubbles and plant flags; one of them lies. A lone phone is always the wearer, so to advise as well join two phone-sized windows and press **I'm on a phone · Ready** in each: each has the glasses for one turn (work the stand-in window for both) and advises on the other's turn, beside two computer advisers.

**With the glasses:** WebXR needs https, so start with `npm start -- --https` and open the https address the TV's lobby shows in the glasses' browser. Join with the code, tap **These are the glasses**, and when the game starts pinch **Enter VR** (or **Enter AR** if Settings say "The machine in your own room (AR)"; each falls back to the other). Hand tracking is asked for; without it the ray is the gaze. Stand with an arm's length clear in front: the bench is drawn about a metre ahead, at the height of a table, and nothing needs walking to.

**Sandbox** (the real rules and scenes in one page, no room):

```sh
npx vite --config packages/games/bad-advice/dev/vite.config.mjs --host 127.0.0.1 --port 4461 --strictPort
# http://127.0.0.1:4461/?view=stage&phones=4      view=headset|tv|phone|stage; to=advice|bad|accuse|recap|… ; more at the top of dev/sandbox.tsx
```

## Roster

The glasses plus 0–8 phones (`players: 1–9`). The glasses are a device seat; people are the phone seats and take turns wearing them. Advisers are everyone but the wearer, and computer advisers make them up to three: alone, or with one phone, all three advisers are computers; with two phones, one person and two computers; with three, two people and one computer. From four phones up there are no computers, and from six up two liars. The smallest *good* room is four phones. Larger rooms than eight are not supported.

## Tests and tools

```sh
node --import tsx --test packages/games/bad-advice/tests/*.test.ts    # rules, who is told what, and the fullest room over real sockets
PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/games/bad-advice/tools/qa-room.mjs --port 4462 --mode solo   # or pass, phones, full
```

- `tests/rules.test.ts`: settings, the deal (no contraption gives itself away), clues and lies, a turn's shape, the held pinch and the pull, two-step contraptions and the clock, the accusation, nudges, who lies and how the part goes round, computer advisers, the glasses coming off, the whole evening and Play again.
- `tests/secrets.test.ts`: fails if a secret reaches the wearer or the TV. Two evenings that differ only in who lies, or only in which thing is right, must send the glasses and the TV identical views until the game tells everyone; a helper's phone holds a clue and no answer, a liar's the answer; the game has no display view at all.
- `tests/room.test.ts`: a TV, the glasses and eight phones over real sockets through the platform's room server, checking every snapshot each of them is sent.
- `tools/drive.mjs`: drives seats for scripts: the stand-in headset as a person (eased head turns, the ray brought onto a thing or a card, a held pinch), a phone's own controls, and a person with no browser.
- `tools/qa-room.mjs`: a real browser room in real time (`solo`, `pass`, `phones`, `full`), with the secrets and layout checked at every stage.
- `tools/demo.mjs`: the scenario for `packages/party-xr/tools/record-demo.mjs`: a real isolated room on a stepped clock. It records the demo and then plays the rest of the evening on the same clock (`BA_TAIL=0` stops after the recorded part).
- `tools/compose.mjs`: lays the recorded panes out as one captioned 1920×1080 video and cuts the stills.

No asset files: every model, texture and sound is made in code (`src/render/`, `src/audio.ts`); see `public/games/bad-advice/CREDITS.md`.

## What was tested

2026-12-05, on the development machine: Linux, no XR hardware, no physical phones. Every browser was headless Chromium drawing with software WebGL, and every phone an emulated one. Two isolated builds were used. Every real-time run below, and the emulated-WebXR check, used **`ba7`**, made from the final game source. The demo was recorded from **`ba6`**, the build before it: the final source differs from `ba6` by one line of `src/phone.tsx` (a thing picked on a phone while its contraption is still rising is no longer forgotten when the advice clock starts), which changes nothing the video shows. The real-time runs were served on 127.0.0.1:4462 (https on 4463); the demo ran the recorder's own server on 4464. The automated checks were run on the final source.

**Automated**

| Check | Result |
| --- | --- |
| `node --import tsx --test packages/games/bad-advice/tests/*.test.ts` | 17 of 17 pass: 12 rules, 4 secrets, 1 room on real sockets (a TV, the glasses, eight phones) |
| `node --import tsx --test packages/party-xr/tests/*.test.ts` | 12 of 12 pass |
| `npm run test:platform` | 141 pass, 0 fail, 1 skipped (it needs a packaged Mac app) |
| `npx tsc --noEmit` (the whole project) | clean |
| `npx oxlint game-modules/packages/games/bad-advice` | clean |
| `packages/party-xr/tools/emulated-xr.mjs --port 4462 --https-port 4463 --game bad-advice` | 19 of 19, run once: the session starts from Enter, two eyes are drawn, head pose and a hand pinch reach the game and the TV, glasses off and on, session end and re-entry |

**Real isolated rooms**

- **Four people, on the recorder's stepped clock** (`tools/demo.mjs` through `packages/party-xr/tools/record-demo.mjs`, build `ba6`; this is the demo video). The stand-in glasses, Sam's and Bo's phones in browsers, and Leo and Priya as people with no screen (sockets). 20 s a contraption, set through the host's real settings sheet. Bo passed turn 1 from the phone. Leo's turn was recorded whole: started by pinching the in-world button; the Rope Rack (Sam, dealt the liar's part, planted a flag on a wrong rope through the phone's controls, Bo and Priya on the right one; the stand-in cut the wrong rope: trapdoor); the Potion Bar (the right bottle); the Lever Bank (the first lever right, the second wrong: custard cannon); the accusation (the ray on Bo's card, then held on Sam's); the reveal (Sam caught; Sam 6, Bo 2, Leo 5, Priya 2). Then, not recorded but on the same clock: Priya and Sam passed, final scores, results ("Sam wins! Sam 6 Leo 5 Bo 2 Priya 2"), Play again, a second round at its first turn. The scenario's own checks passed: each deed's result, the reveal, the scores, and at every look no secret on the glasses or the TV and none in a public view. Two earlier takes on earlier builds dealt the same evening and ended the same way.
- **Two phones, in real time** (`tools/qa-room.mjs --mode phones`), run twice; both passed. Both runs: join, the settings sheet (45 s a contraption), mark the glasses, two turns in rotation, final scores, results, Play again, a second round ready with every score at zero. Turn 1 was started from the wearer's own phone, turn 2 by pinching the in-world button. On every contraption the adviser on a phone planted a flag through the phone's own controls and it appeared on the TV (twelve of twelve). The stand-in pointed, pinched and held: deeds the script knew to be wrong went wrong, and deeds it knew to be right worked, including a two-step contraption done in order. Hiding the stand-in's page paused the turn with the clock held and showing it resumed (27.7 s before, 27.5 s after; 29.1 s and 27.9 s in the second run).
  - First run: one warning. The stand-in's ray was not on the card when it pinched, so the first accusation was not made; the second turn's last contraption ran out so late that the accusation's 15 seconds had passed before the script got to it. Nobody was accused in that run ("Bo wins! Bo 9 Sam 7"). The stand-in drew 3.3 and 2.3 frames a second.
  - Second run: no warnings. Both accusations registered: one pointed at the phone the script knew was lying and caught them; the other hit an honest adviser and the computer liar got away ("Sam wins! Sam 9 Bo 4"). 4.1 and 2.9 frames a second.
- **Alone, in real time** (`--mode solo`), run once: passed with no warnings. The glasses and three computer advisers who spoke in bubbles and planted flags: both of the lone player's turns. With no phone the script cannot know the answer or the liar, so what follows is what happened to happen. Turn 1: a wrong deed, a right one, a third contraption left to run out of its 45 seconds (the result said "time"), and an accusation that registered on an honest computer adviser while the liar got away. Turn 2: a wrong deed, a right one, a wrong first step on the two-step contraption, and another accusation registered on an honest adviser. Final scores, results ("4 points!"), Play again, a second round. 3.8 and 5.9 frames a second. A computer liar being caught was not seen on this build (it was on an earlier one).
- **One phone passing every turn** (`--mode pass`), run once: passed. Both turns skipped from the phone, final scores, **Play again** on the phone starting another evening inside the round, both turns skipped again, results ("0 points!"), Play again from the TV, a second round.
- **Eight phones, the advertised maximum** (`--mode full`, ten pages in one headless browser), run once: passed with no warnings. Names up to 16 characters, phones at 390×844, 844×390, 320×568, 568×320 and 360×640, the TV at 1280×720. One turn with seven advisers, two of them liars: a flag from a phone on every contraption, each seen on the TV; the wrong deed on the first contraption registered, the second contraption was done right, and the third went right then wrong; no element overflowed on the TV or on the phone sizes checked; the accusation's 15 seconds passed before the script got to it, so nobody was accused; the reveal named both liars and paid them. Then the other seven people passed in turn (the rotation reached all eight), final scores, results ("A shared win!"), Play again, a second round. The stand-in drew 1 frame a second. The script shrinks the phones for the passing so the pages keep up.

In every one of those runs, at every stage it looked (ready, advice, result, accusation, sums, final scores; 64 looks across the five real-time runs), the script read what each page had been sent: the glasses and the TV never held a private view, the wearer's own phone never did, an adviser's phone did only while a turn was live, and no public view carried a key naming an answer, a liar, a clue or a plan.

**Layouts looked at** (screenshots in `output/xr-prototypes/bad-advice/qa-*/` and from the sandbox): the TV at 1280×720 with 3 and 7 advisers through every stage, and at 1920×1080 with 8 phones on the sums; phones at 390×844 and 844×390 as helper, liar and wearer through whole turns, and at 320×568 and 568×320 during the advice (sandbox) and after the reveal (the eight-phone room); the glasses' view through every stage, every contraption and all four failures.

**Earlier builds, and what they found.** None of this is counted above. The same checks had all passed on `ba4`. On `ba6` (the same game with name flags stacking differently, `src/render/world.ts`) solo, pass and emulated WebXR passed, but the two-phone run failed one step in two runs out of three (a flag from a phone that never reached the bench), and the eight-phone run failed outright once, when the machine was busy (load average above 12 on twelve cores: the ten pages fell minutes behind the game and the script compared pages a whole turn apart), and passed when rerun. The flag failures were a real bug and not the machine: a phone let you pick a thing while its contraption was still rising and forgot the pick when the advice clock started, so the button that plants the flag never came up. `ba7` fixes that. The real-time runs remain sensitive to how busy the machine is.

## What is not verified

- **Real glasses.** Nothing here has run on XR hardware. Unknown until it does: whether a tracked hand can hold a pinch steady on a thing a metre away for a second (the pull is there as the other way to do a deed, and is equally untried); whether three to six things on the bench, the flags over them and the speech bubbles are a comfortable size and all inside a narrow see-through field of view; whether the fuse on the bench lip and the head-locked line and arrow are enough when the sign is out of view; whether the bench sits at a sensible height and distance for people of different heights; what the splat on the visor is like to wear; how the machine, bench and contraption look standing in a real room in AR; whether the synthesized sounds carry on the glasses' speakers over a shouting room.
- **A real WebXR session.** Only the emulated one in the check above. Entering VR or AR on a real browser, hand-tracking permission, and the fallback from one to the other are untried.
- **Real phones.** Every phone was an emulated one in headless Chromium. Each phone draws the workshop in 3D; how that runs on an old phone, in a hand, with the screen dimmed, is unknown.
- **Normal speed.** Every real-time browser run drew under six frames a second (1 with ten pages open), so nothing has been seen moving at the speed it is meant to. The demo is exact (a stepped clock) but is not a measure of performance.
- **Whether it is fun.** No people have played it. Untried: whether helpers' clues give them enough to shout and liars enough cover; whether 30 seconds is long enough to argue and short enough to panic; whether one accusation a turn is the right amount of blame; whether the points make lying worth the risk; whether computer advisers are convincing liars.
- **Middle-sized rooms in a browser.** Browsers played rooms of the glasses alone, one phone, two phones, four people (the demo) and eight phones. Three and five to seven phones are covered by the rules tests only, as are the 2- and 4-contraption turns and "everyone wears them twice".
- **A network.** Everything ran on one machine over loopback.
