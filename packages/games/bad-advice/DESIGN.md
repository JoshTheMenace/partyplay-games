# Bad Advice — design

A loud game of trust for XR glasses. One person wears them and stands at Professor Bodge's machine, which keeps
putting contraptions on the bench: a row of levers, ropes, bottles or snapping plants. Exactly one is right. Everyone
else knows something about which and shouts it. One or two of them are secretly lying and score when it goes wrong.
The wearer does the deed with their own hands, takes whatever the machine does to them, and at the end of their turn
points at whoever they think lied.

The rule that shapes everything: **no screen but an adviser's own phone is ever sent which thing is right or who
lies**, until that is over. The TV mirrors the wearer and knows what the wearer knows, in AR and VR alike.

## The place

Professor Bodge's workshop, at night: brick, pipes, a big round window, shelves of jars. The machine (the
"Bodge-o-Matic") is a brass boiler with two gauge eyes, a screen for a mouth that shows the task and the clock, a
chimney that puffs, cogs and bulbs. It is a character: it watches the wearer, grins when it works and gloats when it
does not. A curved bench stands between it and the wearer; each contraption rises out of the bench.

In VR the wearer stands in the workshop. In AR (a setting) the walls go and the machine, bench and contraption stand
in the wearer's own room. Everything is built in code from a handful of merged meshes; no downloaded art.

## A turn

Whoever is named puts the glasses on and pinches (or taps Start on their phone). Then, three contraptions by default
(a setting: 2, 3 or 4), each quicker to read than to solve:

1. **It comes up** (3 s). The machine names the job: "Pull the right lever".
2. **Advice** (30 s by default; 20 or 45 as a setting). Everyone shouts. The wearer points at a thing and pinches to
   take hold of it; holding the pinch for a second does the deed, and so does dragging the hand the way the thing
   moves (a lever comes down, a bottle goes up). Letting go early lets it spring back, and the room sees the half-pull,
   so "NOT THAT ONE" is part of the game.
3. **What happens** (5–6 s). Right: bulbs, a fanfare, confetti, the machine beams. Wrong (or out of time): the
   contraption does its worst and the right thing lights up, too late.

| Contraption | Deed | When it goes wrong |
| --- | --- | --- |
| The Lever Bank | pull a lever | the custard cannon fires in the wearer's face |
| The Rope Rack | cut a rope | the trapdoor opens under them |
| The Potion Bar | pour a bottle into the funnel | kaboom: purple smoke and soot |
| The Snapper Patch | feed a plant | it is very offended, swells up and spits |

They get harder: 3 things, then 4, then 5 things of which two must be done in the right order, then 6 (two in
order). A turn of two contraptions uses the 4 and the 5. A wrong first deed fails at once. Each failure is staged
for the room: the cannon is seen to aim before the cut to the wearer's custard-covered face; the wearer drops
through the trapdoor with their arms up, then hangs on its edge and looks out; the smoke clears on a sooty figure.

After the last contraption the **accusation** (15 s): every adviser's name card floats in front of the wearer, who
points at one and holds the pinch. Not choosing accuses nobody. Then the **reveal**, staged for the room: a drum roll
on the accused card, it flips (LIAR / HONEST), any other liar is unmasked, then the sums. The glasses pass on.

## Things, clues and lies

Every thing has a paint (red, yellow, blue) and a badge (star, moon, bolt), and a place in the row. The right thing
always shares its paint with another thing and its badge with another, so no single word names it.

- A **helper** gets one true clue per deed that never settles it alone: "It's blue." "It's not a star." "It's left
  of the middle." "It's not at either end." Two helpers always hold a pair that together names the thing; more
  helpers get other true clues. A helper who guesses beyond their clue can be wrong, and that is the liar's cover.
- A **liar** sees the right thing ringed, who their partner is, and what each helper was told, so they can lie
  around it.
- Each adviser has **one silent nudge** per contraption, from the moment it starts to rise: tap a thing on the
  phone and a flag with their name stands over it in the wearer's world and on every screen. It cannot be moved.
  Flags on one thing stack; from the wearer's eye the sign is right above the tall things (ropes, levers, plants),
  so a stack that would climb onto the sign's words hangs down over the thing instead.

## Who lies

Roles are dealt per turn and hold for all its contraptions, so a liar can earn trust on the easy one and spend it on
the last. Always at least one liar: one among 3–4 advisers, two among 5–7. The part goes to whoever has lied least.
There is never a turn with none: the accusation always has a right answer.

## Points

| Who | For | Points |
| --- | --- | --- |
| Wearer | each contraption solved | 1, 2, 3, 4 (the later ones are worth more) |
| Wearer | accusing a liar | 3 |
| Helper | each contraption solved | 1 |
| Helper | their nudge stood on a thing the wearer rightly did | +1 |
| Liar | each contraption botched | 1, 2, 3, 4 |
| Liar | the wearer did the wrong thing they nudged | +1 |
| Liar | not being the one accused | 3 |

An abandoned turn (glasses left off for a minute) pays nobody.

## Rooms

Advisers are everyone but the wearer. Three is the fewest that makes a liar worth hunting, so computer advisers make
the number up: little propeller robots that hover by the machine, say their clue in a speech bubble in the wearer's
world (voices cannot be faked) and sometimes nudge. A lying one says something bold and false and points at a decoy;
before the last contraption it sometimes tells the truth instead.

| Phones | Advisers | Liars |
| --- | --- | --- |
| 0 (one person, glasses only) | 3 computer | 1 |
| 1 | 3 computer (the phone takes turns wearing) | 1 |
| 2 | 1 person + 2 computer | 1 |
| 3 | 2 people + 1 computer | 1 |
| 4–5 | 3–4 people | 1 |
| 6–8 | 5–7 people | 2 |

The smallest *good* room is the glasses and four phones: three human voices, one lying. Eight phones is the most.
Everyone wears the glasses once (twice as a setting; one or two people play two turns each).

## Screens

- **Glasses**: the bench and the machine in front of them; the mouth-screen shows the job and the clock; nudge flags
  and bubbles in the world; the name cards for the accusation, below the sign. A fuse along the bench lip burns down
  with the clock, for glasses too narrow to show bench and sign at once. Attached to the head, and brief: a line as
  each contraption comes up and as it ends, a computer adviser's words as it says them, an arrow at the edge of view
  toward whoever spoke or back to the bench, and whatever lands on the visor. The wearer is never moved: the
  trapdoor opens under them and only the room sees them fall.
- **TV**: a camera in the workshop on the wearer (drawn as a goggled figure in a coat of their own colour, arms out
  to their real hands) that cuts with the turn: the whole machine as a contraption comes up, high over their
  shoulder for the advice so every thing is clear of their head, from the thing's side for the deed, in front
  of their face (wherever they were looking) when a disaster lands on it, from the side for the trapdoor, a long
  lens on the cards, framed clear of the score panel and the inset. The wearer's own
  view is inset. Computer advisers' lines are also listed beside their names. It is sent only the public view.
- **Phones**: role and clue (or the answer) in large type, the row of things as tap targets for the nudge, and
  behind it a live 3D view from above and behind the wearer, framed into whatever the controls leave free. Once the
  deed is done the controls shrink to a strip and the view has the screen for the failure, the cards and the reveal.
  A liar's phone marks the right thing in the 3D view; a helper's marks what its clue rules out. Role text carries
  no colour or shape that a neighbour could read from across the sofa. The wearer's own phone shows Start and Skip,
  then "you have the glasses".

## What is server truth

The server judges the deed from the pose the glasses already send (the pointing ray, the pinch, the fingertip): there
is no "I pulled lever 3" message to forge, and the TV and phones animate the same grip the server sees. Speech bubbles
and nudges are public. Answers, clues and roles travel only in `playerView`, to advisers' phones, during the turn.
