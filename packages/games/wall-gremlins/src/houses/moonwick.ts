/** Moonwick Conservatory. Two perimeter loops surround an octagonal palm court. One dial runs both flower gates. */
import type { HouseDef, Look, P2, P3, Room } from '../house';

const rect = (x: number, z: number, w = 6): P2[] => [[x, z], [x + w, z], [x + w, z + 6], [x, z + 6]];
const room = (id: string, name: string, x: number, z: number, y: number, h: number, tone: string): Room => ({
  id, name, y, h, tone, open: true, poly: rect(x, z),
});
const split = (id: string, name: string, z: number, y: number, tone: string): Room => ({
  ...room(id, name, 9, z, y, 4, tone), open: false, floors: [rect(9, z, 2.1), rect(12.9, z, 2.1)],
});
const rooms: Room[] = [
  room('orchid', 'Orchids', 1, 1, .35, 3.9, '#ac4a89'),
  split('mist', 'Mist House', 1, .35, '#426fa4'),
  room('hive', 'Beehive', 17, 1, .35, 4.5, '#b16e32'),
  room('fern', 'Fern Walk', 1, 9, 0, 3.5, '#358065'),
  { ...room('palm', 'Palm Court', 9, 9, .55, 5.1, '#27808b'), poly: [[10, 9], [14, 9], [15, 10], [15, 14], [14, 15], [10, 15], [9, 14], [9, 10]] },
  room('moth', 'Moth Hall', 17, 9, 0, 3.8, '#674d9a'),
  room('shed', 'Potting Shed', 1, 17, 0, 3.3, '#ad5943'),
  split('pond', 'Lily Pond', 17, -.4, '#467095'),
  room('dawn', 'Sun Gate', 17, 17, 0, 4.2, '#c38745'),
];
const look = (wall: string, tint: string, floor: string, floorTint: string, ambient: string): Look =>
  ({ wall, wallTint: tint, dado: 'wood', dadoTint: '#37435a', rail: .91, floor, floorTint, ceiling: '#162348', ambient });
// Intersecting service runs in the gaps, with a branch at every room centreline.
const junctions: P3[] = [], pipes: P2[] = [], rails = [.45, 4, 8, 12, 16, 20, 23.55];
for (const [j, z] of rails.entries()) for (const [i, x] of rails.entries()) {
  if (i % 2 && j % 2) continue;
  const n = junctions.length; junctions.push([x, 3.6, z]);
  if (i && !(j % 2)) pipes.push([n - 1, n]);
  if (j && !(i % 2)) pipes.push([junctions.findIndex(([a, , b]) => a === x && b === rails[j - 1]), n]);
}

export const moonwick: HouseDef = {
  id: 'moonwick', name: 'Moonwick Conservatory', blurb: 'A garden after dark. One dial works both flower gates over the mist.',
  rooms, junctions, pipes,
  looks: {
    orchid: look('velvet', '#994c8d', 'wood', '#947259', '#6e4f78'),
    mist: look('stone', '#809bb2', 'stone', '#6a7893', '#425d86'),
    hive: look('wood', '#ae7647', 'tile', '#ffcf80', '#815741'),
    fern: look('paper', '#699278', 'wood', '#987451', '#476659'),
    palm: look('stone', '#408f99', 'tile', '#b6e0d5', '#455c8a'),
    moth: look('velvet', '#75508d', 'carpet', '#6c5886', '#604780'),
    shed: look('wood', '#ad7658', 'stone', '#a38976', '#755d5e'),
    pond: look('stone', '#5c808c', 'wood', '#b1896e', '#416586'),
    dawn: look('paper', '#d57873', 'tile', '#ffcb9c', '#784558'),
  },
  lamps: [
    { room: 'shed', at: [4, 2.8, 20], color: '#ffcb81', power: 1.8, reach: 3.5, glow: 1.2 },
    { room: 'fern', at: [4, 2.8, 12], color: '#ffe2a6', power: 1.7, reach: 3.5, glow: 1.2 },
    { room: 'orchid', at: [4, 3.5, 4], color: '#ffb8d7', power: 1.9, reach: 3.8, glow: 1.6 },
    { room: 'mist', at: [12, -.3, 4], color: '#6beaf3', power: 2.4, reach: 3.1, glow: 1.4 },
    { room: 'mist', at: [12, 3.6, 4], color: '#f6d4a0', power: 1.6, reach: 3.6, glow: 1.1 },
    { room: 'hive', at: [20, 3.5, 4], color: '#ffbf52', power: 2.2, reach: 3.7, glow: 1.6 },
    { room: 'palm', at: [12, 4.7, 12], color: '#98d6ff', power: 2.8, reach: 4.2, glow: 2 },
    { room: 'palm', at: [12, 1, 9.5], color: '#74e7bc', power: 1.5, reach: 2.2, glow: 1.1 },
    { room: 'moth', at: [20, 3.2, 12], color: '#e5c1ff', power: 2.3, reach: 3.4, glow: 1.4 },
    { room: 'pond', at: [12, 2.7, 20], color: '#81dedb', power: 2.3, reach: 3.9, glow: 1.6 },
    { room: 'dawn', at: [20, 3.65, 20], color: '#ffd68a', power: 2.2, reach: 3.5, glow: 1.6 },
  ],
  machines: [
    { id: 'iris', name: 'Flower gates', verb: 'Turn the flower dial', kind: 'iris', rooms: ['palm', 'orchid'], at: [12, 12], states: 3, deal: [1, 2, 1] },
    { id: 'mist', name: 'Mist trap', verb: 'Open the mist trap', kind: 'hatch', rooms: ['mist'], at: [12, 4], states: 2, deal: [2, 1], pit: 0 },
    { id: 'walk', name: 'Lily walk', verb: 'Lift the lily walk', kind: 'bridge', rooms: ['pond', 'shed'], at: [12, 20], states: 2, deal: [2, 1], from: [11, 20], to: [13, 20], pit: 1 },
    { id: 'case', name: 'Specimen case', verb: 'Swing the specimen case', kind: 'swing', rooms: ['moth'], at: [16, 12], states: 2, deal: [1, 2], door: 5 },
    { id: 'shade', name: 'Blackout blind', verb: 'Pull the blackout blind', kind: 'rise', rooms: ['fern'], at: [4, 16], states: 2, deal: [1, 3], door: 6 },
  ],
  pits: [
    { room: 'mist', poly: rect(11.1, 1, 1.8), depth: 4, glow: '#5debbd' },
    { room: 'pond', poly: rect(11.1, 17, 1.8), depth: 2.4, glow: '#40a9ef', water: true },
  ],
  doors: [
    ['orchid', 'mist', 8, 4, 2, 2.45, 'iris=0'], ['mist', 'hive', 16, 4, 2, 2.45, 'iris=2'],
    ['fern', 'orchid', 4, 8, 1.7, 2.3], ['moth', 'hive', 20, 8, 1.7, 2.4],
    ['fern', 'palm', 8, 12, 1.8, 2.55], ['palm', 'moth', 16, 12, 1.6, 2.55, 'case=0'],
    ['shed', 'fern', 4, 16, 1.8, 2.4, 'shade=0'], ['moth', 'dawn', 20, 16, 1.8, 2.4],
    ['shed', 'pond', 8, 20, 1.8, 2.4], ['pond', 'dawn', 16, 20, 1.8, 2.4],
    ['dawn', 'out', 20, 23, 2.3, 2.9],
  ],
  nodes: [
    ['s0', 'shed', 3.1, 21.6], ['s1', 'shed', 4, 18.45], ['s2', 'shed', 5.6, 20],
    ['f0', 'fern', 4, 13.65], ['f1', 'fern', 2.25, 12], ['f2', 'fern', 4, 10.35], ['f3', 'fern', 5.65, 12],
    ['o0', 'orchid', 4, 5.65], ['o1', 'orchid', 2.4, 2.65], ['o2', 'orchid', 5.65, 4],
    ['w0', 'mist', 10.1, 4], ['w1', 'mist', 10.1, 1.98], ['w2', 'mist', 13.9, 4], ['w3', 'mist', 13.9, 5.9],
    ['h0', 'hive', 18.35, 4], ['h1', 'hive', 21.6, 2.35], ['h2', 'hive', 20, 5.65],
    ['p0', 'palm', 10.3, 12], ['p1', 'palm', 12, 10.9], ['p2', 'palm', 13.7, 12], ['p3', 'palm', 12, 13.5],
    ['m0', 'moth', 20, 10.4], ['m1', 'moth', 21.65, 12], ['m2', 'moth', 20, 13.65], ['m3', 'moth', 18.35, 12],
    ['l0', 'pond', 10.1, 20], ['l1', 'pond', 10.1, 21.75], ['l2', 'pond', 13.9, 20], ['l3', 'pond', 13.9, 18.25],
    ['d0', 'dawn', 18.4, 20], ['d1', 'dawn', 20, 18.5], ['d2', 'dawn', 20, 21.6],
  ],
  start: 's0', exit: 'd2', cogSpots: ['f1', 'o1', 'w1', 'h1', 'p1', 'm1'],
  edges: [
    ['s0', 's1'], ['s1', 's2'], ['s2', 's0'], ['s1', 'f0', 6], ['s2', 'l0', 8],
    ['f0', 'f1'], ['f1', 'f2'], ['f2', 'f3'], ['f3', 'f0'], ['f2', 'o0', 2], ['f3', 'p0', 4],
    ['o0', 'o1'], ['o1', 'o2'], ['o0', 'o2'], ['o2', 'w0', 0],
    ['w0', 'w1'], ['w0', 'w2', undefined, 'mist=1'], ['w2', 'w3'], ['w2', 'h0', 1],
    ['h0', 'h1'], ['h0', 'h2'], ['h2', 'h1'], ['h2', 'm0', 3],
    ['p0', 'p1'], ['p1', 'p2'], ['p2', 'p3'], ['p3', 'p0'], ['p2', 'm3', 5],
    ['m0', 'm1'], ['m1', 'm2'], ['m2', 'm3'], ['m3', 'm0'], ['m2', 'd1', 7],
    ['l0', 'l1'], ['l0', 'l2', undefined, 'walk=0'], ['l2', 'l3'], ['l2', 'd0', 9],
    ['d0', 'd1'], ['d0', 'd2'], ['d1', 'd2'],
  ],
  vents: [
    ['orchid', 1, 4], ['orchid', 4, 1], ['mist', 10, 1], ['mist', 14, 7], ['hive', 20, 1], ['hive', 23, 4],
    ['fern', 1, 11], ['fern', 7, 14.3], ['palm', 12, 9], ['palm', 12, 15], ['moth', 23, 12], ['moth', 17, 9.9],
    ['shed', 1, 20], ['shed', 4, 23], ['pond', 10.15, 23], ['pond', 13.85, 17], ['dawn', 23, 20],
  ],
};
