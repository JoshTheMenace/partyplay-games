/**
 * Scripted drawings for QA and the demo: each is a list of strokes, a stroke a colour index and points on the stand-in's
 * view (−1…1, y up). The driver aims the stand-in's pointer along them with the pinch held, so the ink goes through the
 * real pen, held input and rules. Kept to words a viewer can recognise from a few lines. `GUESSES` gives the demo a wrong
 * guess and a near miss for a word; the house's are the default.
 */
const arc = (cx, cy, rx, ry, from, to, steps = 24) => Array.from({ length: steps + 1 }, (_, i) => { const a = (from + (to - from) * i / steps) * Math.PI / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
const line = (...points) => points;
export const SHAPES = {
  'hot air balloon': [[2, arc(0, .22, .24, .34, -60, 240, 30)], [1, arc(0, .22, .1, .34, -72, 252, 24)], [2, line([-.12, -.075], [-.06, -.2], [.06, -.2], [.12, -.075])], [0, line([-.06, -.2], [-.05, -.36])], [0, line([.06, -.2], [.05, -.36])], [1, line([-.06, -.36], [.06, -.36], [.05, -.5], [-.05, -.5], [-.06, -.36])], [2, line([-.025, -.2], [0, -.11], [.025, -.2])], [0, [...arc(-.38, .3, .05, .08, 110, 280, 8), ...arc(-.32, .36, .06, .1, 160, 20, 10), ...arc(-.24, .32, .06, .1, 110, -70, 10), [-.39, .22]]]],
  sun: [[1, arc(0, .05, .16, .28, 0, 360, 36)], ...[0, 45, 90, 135, 180, 225, 270, 315].map(a => [1, line([Math.cos(a * Math.PI / 180) * .21, .05 + Math.sin(a * Math.PI / 180) * .37], [Math.cos(a * Math.PI / 180) * .31, .05 + Math.sin(a * Math.PI / 180) * .55])])],
  house: [[3, line([-.22, -.4], [-.22, .1], [.22, .1], [.22, -.4], [-.22, -.4])], [2, line([-.28, .1], [0, .55], [.28, .1])], [1, line([-.05, -.4], [-.05, -.12], [.07, -.12], [.07, -.4])], [4, line([.1, .0], [.18, .0], [.18, -.14], [.1, -.14], [.1, .0])], [2, line([.13, .34], [.13, .56], [.2, .56], [.2, .23])], [0, [...arc(.2, .68, .035, .05, 250, -60, 10), ...arc(.25, .82, .045, .06, 230, -80, 10)]], [4, line([-.42, -.42], [-.36, -.34], [-.32, -.42], [-.27, -.35], [-.22, -.42], [.22, -.42], [.27, -.35], [.32, -.42], [.37, -.34], [.42, -.42])]],
  fish: [[3, [...arc(-.03, 0, .26, .3, 20, 340, 30), [.38, .32], [.38, -.32], ...arc(-.03, 0, .26, .3, 20, 21, 1)]], [0, arc(-.16, .08, .02, .035, 0, 360, 10)], [1, arc(-.02, 0, .08, .2, -60, 60, 10)]],
  star: [[1, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => { const a = (90 + i * 36) * Math.PI / 180, r = i % 2 ? .13 : .3; return [Math.cos(a) * r, .05 + Math.sin(a) * r * 1.75]; })]],
  tree: [[4, [...arc(0, .25, .2, .3, -60, 240, 26), [-.1, -.01]]], [1, line([-.04, 0], [-.05, -.45], [.05, -.45], [.04, 0])], [2, arc(.07, .3, .025, .045, 0, 360, 8)], [2, arc(-.08, .2, .025, .045, 0, 360, 8)]],
  flower: [[1, arc(0, .22, .05, .09, 0, 360, 12)], ...[0, 72, 144, 216, 288].map(a => [5, arc(Math.cos((a + 90) * Math.PI / 180) * .1, .22 + Math.sin((a + 90) * Math.PI / 180) * .18, .055, .1, 0, 360, 12)]), [4, line([0, .04], [.01, -.45])], [4, [...arc(.08, -.2, .08, .08, 180, 20, 8), [0, -.28]]]],
  cat: [[1, arc(0, 0, .2, .32, 0, 360, 30)], [1, line([-.18, .14], [-.2, .5], [-.07, .3])], [1, line([.18, .14], [.2, .5], [.07, .3])], [4, arc(-.08, .06, .025, .045, 0, 360, 8)], [4, arc(.08, .06, .025, .045, 0, 360, 8)], [2, line([-.02, -.06], [.02, -.06], [0, -.1], [-.02, -.06])], [0, line([-.05, -.12], [-.3, -.06])], [0, line([.05, -.12], [.3, -.06])], [0, line([-.05, -.16], [-.3, -.22])], [0, line([.05, -.16], [.3, -.22])]],
  apple: [[2, [...arc(-.07, 0, .14, .3, 80, 280, 16), ...arc(.07, 0, .14, .3, -100, 100, 16), [-.045, .3]]], [1, line([0, .28], [.02, .48])], [4, [...arc(.09, .44, .07, .06, 180, 0, 8), ...arc(.09, .44, .07, .06, 0, -180, 8)]]],
  moon: [[1, [...arc(0, .05, .2, .36, 60, 300, 26), ...arc(.1, .05, .15, .31, 262, 98, 20)]]],
  heart: [[2, [[0, -.35], ...arc(-.11, .16, .11, .2, 200, 20, 14), ...arc(.11, .16, .11, .2, 160, -20, 14), [0, -.35]]]],
  balloon: [[2, arc(0, .18, .17, .34, 0, 360, 30)], [2, line([-.02, -.16], [0, -.2], [.02, -.16])], [0, [[0, -.2], [.03, -.3], [-.03, -.4], [.02, -.52]]]],
  cloud: [[0, [...arc(-.16, 0, .1, .16, 110, 280, 10), ...arc(-.04, .12, .12, .2, 160, 20, 12), ...arc(.12, .04, .12, .2, 110, -70, 12), [-.18, -.16]]]],
  umbrella: [[5, [...arc(0, .1, .3, .4, 0, 180, 24), ...arc(-.2, .1, .1, .08, 180, 0, 6), ...arc(0, .1, .1, .08, 180, 0, 6), ...arc(.2, .1, .1, .08, 180, 0, 6)]], [1, [[0, .1], [0, -.38], ...arc(.05, -.38, .05, .08, 180, 360, 8)]]],
  snowman: [[0, arc(0, -.25, .2, .25, 0, 360, 28)], [0, arc(0, .16, .14, .18, 0, 360, 24)], [0, arc(0, .44, .09, .12, 0, 360, 18)], [2, line([0, .43], [.09, .41])], [3, arc(-.03, .47, .01, .018, 0, 360, 6)], [3, arc(.03, .47, .01, .018, 0, 360, 6)]],
  rainbow: [[2, arc(0, -.2, .34, .7, 0, 180, 26)], [1, arc(0, -.2, .28, .58, 0, 180, 24)], [4, arc(0, -.2, .22, .46, 0, 180, 22)], [3, arc(0, -.2, .16, .34, 0, 180, 20)]],
  key: [[1, arc(-.2, 0, .1, .18, 0, 360, 20)], [1, line([-.1, 0], [.32, 0], [.32, -.14])], [1, line([.2, 0], [.2, -.12])]],
};
export const GUESSES = { 'hot air balloon': ['an upside down pear', 'balloon'] };

/**
 * Drawings with depth, for the demo and QA: a point is `[right, up, forward]` in metres from the wearer's eyes. Pass each
 * through `ahead` (drive.mjs) for `draw`. Made to be read from the side as well as from the front, which is what the TV shows.
 */
const Z = .56, RIM = .01, DOME = .09, R = .13, HANG = -.115;
const rib = (angle, steps = 16) => Array.from({ length: steps + 1 }, (_, i) => { const t = Math.PI * i / steps, a = angle * Math.PI / 180; return [Math.cos(a) * R * Math.cos(t), RIM + DOME * Math.sin(t), Z - Math.sin(a) * R * Math.cos(t)]; });
const rim = (steps = 30) => Array.from({ length: steps + 1 }, (_, i) => { const a = 2 * Math.PI * i / steps; return [Math.cos(a) * R, RIM + Math.abs(Math.sin(a * 3)) * .012, Z - Math.sin(a) * R]; });
const edge = angle => { const a = angle * Math.PI / 180; return [Math.cos(a) * R, RIM, Z - Math.sin(a) * R]; };
const circle = (x, y, z, r, steps = 12) => Array.from({ length: steps + 1 }, (_, i) => { const a = 2 * Math.PI * i / steps; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; });
/** Something for a word with no drawing of its own: a coil that comes towards the wearer, an arc behind it and a zigzag. Wobbly, as a hand is. */
const coil = Array.from({ length: 40 }, (_, i) => { const a = i * .42; return [Math.cos(a) * (.05 + i * .0022), -.07 + Math.sin(a) * (.05 + i * .0022), Z + .12 - i * .006]; });
export const SOLIDS = {
  doodle: [[1, coil], [3, Array.from({ length: 18 }, (_, i) => [-.2 + i * .023, .02 + Math.sin(i / 17 * Math.PI) * .09 + Math.sin(i * 1.9) * .004, Z + .14])], [2, [[-.18, -.2, Z - .08], [-.09, -.13, Z - .05], [0, -.21, Z - .02], [.09, -.13, Z + .02], [.18, -.2, Z + .06]]]],
  // A dome of ribs with its far side really further away, lines down to a figure. Tricky tier.
  parachute: [
    [2, rim()], [2, rib(0)], [1, rib(60)], [1, rib(120)],
    [0, [edge(210), [0, HANG, Z], edge(330)]], [0, [edge(150), [0, HANG, Z], edge(30)]],
    [3, circle(0, HANG - .03, Z, .022)], [3, [[0, HANG - .052, Z], [0, HANG - .11, Z]]],
    [3, [[-.04, HANG - .015, Z], [0, HANG - .068, Z], [.04, HANG - .015, Z]]], [3, [[-.034, HANG - .16, Z], [0, HANG - .11, Z], [.038, HANG - .152, Z]]],
  ],
};
/** What the demo's phones type before they get there: wrong guesses a person would make, then a near miss. */
export const DEMO_GUESSES = { parachute: { wrong: ['an umbrella', 'jellyfish', 'a lampshade', 'hot air balloon'], near: 'skydiving' } };
