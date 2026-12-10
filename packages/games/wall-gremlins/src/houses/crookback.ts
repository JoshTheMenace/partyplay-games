/**
 * Crookback House: eight crooked rooms on three floor levels. A bookcase that hides a passage, a round hall with a shutter
 * that covers one of its four doors, a trapdoor in the long gallery and a drawbridge over a split in the cellar floor.
 */
import type { HouseDef, P2 } from '../house';

const HUB: P2 = [14.2, 6], ring = (degrees: number, r = 3.1): P2 => [HUB[0] + Math.cos(degrees * Math.PI / 180) * r, HUB[1] + Math.sin(degrees * Math.PI / 180) * r];
const CHASM = { x0: 21, x1: 23.2, z: 15.6 }, TRAP = { x0: 7.3, x1: 8.7, z0: 5, z1: 7.4 };
export const crookback: HouseDef = {
  id: 'crookback', name: 'Crookback House', blurb: 'Eight crooked rooms, a secret passage and a drawbridge in the cellar.',
  rooms: [
    { id: 'foyer', name: 'Foyer', y: 0, h: 3.5, open: true, tone: '#8a5a9e', poly: [[1, 11.6], [6.6, 11.2], [8, 13.2], [7.6, 17.6], [2.2, 18.2], [.8, 15.2]] },
    { id: 'gallery', name: 'Long Gallery', y: 0, h: 2.8, tone: '#a8475a', poly: [[2.6, 10.3], [2.6, 6.3], [3.8, 5], [10.4, 5], [10.4, 7.4], [5.9, 7.4], [5, 8.3], [5, 10.3]],
      floors: [[[2.6, 10.3], [2.6, 6.3], [3.8, 5], [TRAP.x0, 5], [TRAP.x0, 7.4], [5.9, 7.4], [5, 8.3], [5, 10.3]], [[TRAP.x1, 5], [10.4, 5], [10.4, 7.4], [TRAP.x1, 7.4]]] },
    { id: 'library', name: 'Library', y: 0, h: 3.7, open: true, tone: '#3f7d62', poly: [[1, .9], [9, .7], [9.5, 4.1], [1.3, 4.2]] },
    { id: 'passage', name: 'Secret Passage', y: 0, h: 2.2, tone: '#6d5a52', poly: [[10.3, .8], [15.3, .6], [15.3, 2], [10.3, 2]] },
    // Sixteen sides: four flat door walls on the compass points with three short walls between each pair, so it reads as round.
    { id: 'rotunda', name: 'Rotunda', y: 0, h: 4.4, tone: '#2f7f8f', poly: [-15, 15, 35, 55, 75, 105, 125, 145, 165, 195, 215, 235, 255, 285, 305, 325].map(angle => ring(angle)) },
    { id: 'boiler', name: 'Boiler Room', y: -.9, h: 3.8, open: true, tone: '#9a6a3c', poly: [[9.3, 10.9], [17.4, 10.7], [18, 13.6], [17, 17.7], [9.1, 17.9]] },
    { id: 'gap', name: 'Gap', y: 0, h: 3.6, tone: '#5a6690', poly: [[19.4, 10.2], [25.2, 10], [25.4, 17.9], [19, 17.6]],
      floors: [[[19.4, 10.2], [CHASM.x0, 10.145], [CHASM.x0, 17.694], [19, 17.6]], [[CHASM.x1, 10.069], [25.2, 10], [25.4, 17.9], [CHASM.x1, 17.797]]] },
    { id: 'attic', name: 'Observatory', y: 1.2, h: 3, open: true, tone: '#4a5fa8', poly: [[19.6, 1], [25.2, .8], [25.4, 8], [19.4, 8.2]] },
  ],
  looks: {
    foyer: { wall: 'paper', wallTint: '#a98be0', dado: 'wood', dadoTint: '#6a4a44', rail: .95, floor: 'tile', floorTint: '#e6dcf4', ceiling: '#4a3a66', ambient: '#6a5a80' },
    gallery: { wall: 'paper', wallTint: '#c8506a', dado: 'wood', dadoTint: '#5c3c34', rail: .95, floor: 'wood', floorTint: '#a87860', ceiling: '#4a2c38', ambient: '#70505a' },
    library: { wall: 'paper', wallTint: '#7fc49c', dado: 'wood', dadoTint: '#5c4230', rail: .5, floor: 'wood', floorTint: '#a2764e', ceiling: '#33483e', books: 3, ambient: '#506a62' },
    passage: { wall: 'stone', wallTint: '#b09a8c', dado: 'stone', dadoTint: '#8a766a', rail: .95, floor: 'stone', floorTint: '#7c6c62', ceiling: '#3a302c', ambient: '#5a5450' },
    rotunda: { wall: 'paper', wallTint: '#6fcadc', dado: 'stone', dadoTint: '#c6dce0', rail: 1.05, floor: 'tile', floorTint: '#d6f2f6', ceiling: '#2c5060', ambient: '#4a6a78' },
    boiler: { wall: 'stone', wallTint: '#c88a5e', dado: 'stone', dadoTint: '#94603f', rail: .95, floor: 'stone', floorTint: '#6c666e', ceiling: '#3a261c', ambient: '#6c5444' },
    gap: { wall: 'stone', wallTint: '#8e9ac8', dado: 'stone', dadoTint: '#646e9a', rail: .95, floor: 'stone', floorTint: '#70789c', ceiling: '#22283e', ambient: '#4e5674' },
    attic: { wall: 'wood', wallTint: '#8c9ad4', dado: 'wood', dadoTint: '#5a6294', rail: .95, floor: 'wood', floorTint: '#a8947e', ceiling: '#2a3052', ambient: '#525c86' },
  },
  lamps: [
    { room: 'foyer', at: [4.4, 2.75, 14.7], color: '#ffc27a', power: 2.3, reach: 3, glow: 1.5 },
    { room: 'foyer', at: [1.1, 1.85, 14.2], color: '#ffc27a', power: 1.2, reach: 1.7, glow: .8 },
    { room: 'gallery', at: [2.78, 1.95, 8.9], color: '#ffb060', power: 1.5, reach: 2, glow: .9 },
    { room: 'gallery', at: [5.1, 1.95, 5.18], color: '#ffb060', power: 1.5, reach: 2, glow: .9 },
    { room: 'gallery', at: [9.5, 1.95, 7.22], color: '#ffb060', power: 1.5, reach: 2, glow: .9 },
    { room: 'gallery', at: [8, -2.2, 6.2], color: '#58ff8a', power: 1.6, reach: 2.4 },
    { room: 'library', at: [2.3, 1.1, 3.4], color: '#8dffa0', power: 1.5, reach: 1.7, glow: .7 },
    { room: 'library', at: [4.6, 1.05, 2.3], color: '#c58cff', power: 1.3, reach: 1.6 },
    { room: 'library', at: [5.4, 2.5, 1.2], color: '#8fb4ff', power: 2, reach: 3.4 },
    { room: 'library', at: [7.6, 2.9, 2.6], color: '#ffc98a', power: 1.5, reach: 2.6, glow: 1 },
    { room: 'passage', at: [11.4, 1.68, 1.76], color: '#ffd27a', power: 1.5, reach: 1.9, glow: .8 },
    { room: 'rotunda', at: [14.2, 4.1, 6], color: '#8fc8ff', power: 1.5, reach: 4 },
    { room: 'rotunda', at: [13.72, 2.42, 6], color: '#ffd27a', power: 1.2, reach: 2.3, glow: 1.1 },
    { room: 'boiler', at: [13, -.25, 15.55], color: '#ff7a1e', power: 3, reach: 3, glow: 1.6 },
    { room: 'boiler', at: [11.6, 1.5, 12.7], color: '#ffc27a', power: 1.4, reach: 2.6, glow: 1 },
    { room: 'boiler', at: [16.6, 1.3, 16.6], color: '#ff5a3a', power: 1.1, reach: 2, glow: .7 },
    { room: 'gap', at: [22.1, -2.6, 13.9], color: '#4dff86', power: .8, reach: 2.8 },
    { room: 'gap', at: [25, 2.05, 13.95], color: '#ffa94a', power: 1.7, reach: 2.4, glow: 1.1 },
    { room: 'gap', at: [25.05, 2.05, 17.25], color: '#ffa94a', power: 1.7, reach: 2.4, glow: 1.1 },
    { room: 'gap', at: [19.45, 2.1, 17], color: '#ffc27a', power: 1.2, reach: 2.2, glow: .8 },
    { room: 'attic', at: [20.8, 3.1, 1.6], color: '#9fc0ff', power: 2.4, reach: 4.2 },
    { room: 'attic', at: [24.7, 2.35, 7.3], color: '#ffc27a', power: 1.3, reach: 2.2, glow: .9 },
  ],
  machines: [
    { id: 'bookcase', name: 'Bookcase', verb: 'Slide the bookcase', kind: 'swing', rooms: ['library', 'passage'], at: [9.6, 1.4], states: 2, deal: [1, 1], door: 3 },
    { id: 'bridge', name: 'Drawbridge', verb: 'Work the drawbridge', kind: 'bridge', rooms: ['gap'], at: [22.1, CHASM.z], states: 2, deal: [2, 3], pit: 0, from: [CHASM.x0 - .08, CHASM.z], to: [CHASM.x1 + .08, CHASM.z] },
    { id: 'drum', name: 'Shutter', verb: 'Turn the shutter', kind: 'drum', rooms: ['rotunda'], at: HUB, states: 4, deal: [1, 1, 1, 1], r: 2.79, angles: [0, 90, 180, 270] },
    { id: 'trap', name: 'Trapdoor', verb: 'Drop the floor', kind: 'hatch', rooms: ['gallery'], at: [8, 6.2], states: 2, deal: [1, 0], pit: 1 },
  ],
  pits: [
    { room: 'gap', poly: [[CHASM.x0, 10.145], [CHASM.x1, 10.069], [CHASM.x1, 17.797], [CHASM.x0, 17.694]], depth: 6, glow: '#4dff86' },
    { room: 'gallery', poly: [[TRAP.x0, TRAP.z0], [TRAP.x1, TRAP.z0], [TRAP.x1, TRAP.z1], [TRAP.x0, TRAP.z1]], depth: 3, glow: '#58ff8a' },
  ],
  doors: [
    ['foyer', 'gallery', 3.8, 10.85, 1.5, 2.2], ['gallery', 'library', 6.4, 4.6, 1.5, 2.2], ['gallery', 'rotunda', 10.8, 6, 1.5, 2.3, 'drum=2'], ['library', 'passage', 9.7, 1.4, 1.3, 2, 'bookcase=0'],
    ['passage', 'rotunda', 14.2, 2.5, 1.5, 2.1, 'drum=3'], ['rotunda', 'attic', 18.3, 6, 1.5, 2.3, 'drum=0'], ['rotunda', 'boiler', 14.2, 9.9, 1.5, 2.3, 'drum=1'], ['foyer', 'boiler', 8.5, 15.2, 1.5, 2.2],
    ['boiler', 'gap', 18.3, 15.6, 1.5, 2.2], ['attic', 'gap', 24, 9.05, 1.5, 2.2], ['gap', 'out', 25.34, 15.6, 2.3, 2.9],
  ],
  nodes: [
    ['f0', 'foyer', 3.3, 16.4], ['f1', 'foyer', 3.8, 12.9], ['f2', 'foyer', 6.3, 15.2],
    ['g0', 'gallery', 3.8, 9.1], ['g1', 'gallery', 3.9, 6.4], ['g2', 'gallery', 6.4, 6.2], ['g3', 'gallery', 9.6, 6.2],
    ['l0', 'library', 6.4, 3.3], ['l1', 'library', 2.8, 2.5], ['l2', 'library', 8.1, 1.6],
    ['p0', 'passage', 11.6, 1.4], ['p1', 'passage', 14.2, 1.35],
    ['rw', 'rotunda', 12.3, 6], ['rn', 'rotunda', 14.2, 4.1], ['re', 'rotunda', 16.1, 6], ['rs', 'rotunda', 14.2, 7.9],
    ['a0', 'attic', 20.7, 6], ['a1', 'attic', 22.2, 2.9], ['a2', 'attic', 24, 6.7],
    ['b0', 'boiler', 14.2, 12.1], ['b1', 'boiler', 10.7, 15.1], ['b2', 'boiler', 16.2, 15.4], ['b3', 'boiler', 10.9, 12.4],
    ['w0', 'gap', 20, 15.6], ['w1', 'gap', 20.1, 11.8], ['x0', 'gap', 24.2, 15.6], ['x1', 'gap', 24, 11.3],
  ],
  start: 'f0', exit: 'x0', cogSpots: ['l1', 'p0', 'b3', 'a1', 'w1'],
  edges: [
    ['f0', 'f1'], ['f0', 'f2'], ['f1', 'f2'],
    ['f1', 'g0', 0], ['g0', 'g1'], ['g1', 'g2'], ['g2', 'g3', undefined, 'trap=1'], ['g2', 'l0', 1], ['g3', 'rw', 2],
    ['l0', 'l1'], ['l0', 'l2'], ['l1', 'l2'], ['l2', 'p0', 3], ['p0', 'p1'], ['p1', 'rn', 4],
    ['rw', 'rn'], ['rn', 're'], ['re', 'rs'], ['rs', 'rw'], ['re', 'a0', 5], ['rs', 'b0', 6],
    ['a0', 'a1'], ['a1', 'a2'], ['a0', 'a2'], ['a2', 'x1', 9],
    ['f2', 'b1', 7], ['b0', 'b1'], ['b0', 'b2'], ['b0', 'b3'], ['b1', 'b3'], ['b1', 'b2'], ['b2', 'w0', 8],
    ['w0', 'w1'], ['w0', 'x0', undefined, 'bridge=0'], ['x0', 'x1'],
  ],
  junctions: [
    [.35, 2.6, 13.6], [.5, 2.6, 10.85], [1.7, 2.6, 8.2], [1.9, 2.6, 4.65], [4.2, 2.6, .3], [5, 2.6, 4.6], [9.9, 2.6, 4.55], [10, 2.6, 3.2], [9.9, 2.6, .3], [12.8, 2.6, .2],
    [16.2, 2.6, .25], [17, 3.4, 3.2], [18.4, 2.6, 3.4], [18.5, 4.45, .3], [22.6, 4.45, .3], [25.9, 4.45, .3], [25.9, 4.45, 4.4], [25.9, 3.8, 9], [25.9, 3.8, 12.4], [18.5, 2.6, 9.2],
    [18.6, 2.6, 12.6], [12.2, 2.6, 10.2], [11.5, 2.6, 8.5], [7.9, 2.6, 8], [6.2, 2.6, 10.75], [.5, 2.6, 18.5], [4.85, 2.6, 18.5], [18.2, 2.6, 18.4],
  ],
  pipes: [[0, 1], [1, 2], [2, 3], [3, 5], [5, 6], [6, 7], [7, 8], [4, 8], [8, 9], [9, 10], [10, 11], [10, 13], [13, 14], [14, 15], [15, 16], [16, 17], [17, 18], [11, 12], [12, 19], [19, 20], [19, 21], [21, 22], [22, 23], [23, 24], [24, 1], [24, 21], [0, 25], [25, 26], [26, 27], [27, 20]],
  vents: [
    ['foyer', .9, 13.6, 0], ['foyer', 4.8, 17.9, 26], ['gallery', 2.6, 8.2, 2], ['gallery', 7.9, 7.4, 23], ['library', 4.2, .8, 4], ['library', 9.3, 3.2, 7], ['passage', 12.8, .7, 9],
    ['rotunda', 16.4, 3.8, 11], ['rotunda', 12, 8.2, 22], ['boiler', 12.2, 10.85, 21], ['boiler', 17.8, 12.4, 20], ['gap', 19.25, 13, 20], ['gap', 25.3, 12.4, 18], ['attic', 22.6, .9, 14], ['attic', 25.3, 4.4, 16],
  ],
};
