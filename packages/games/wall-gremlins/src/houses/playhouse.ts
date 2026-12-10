/**
 * The Tatters Playhouse: a shut-down theatre. A safety curtain between the stalls and the stage, a revolve that turns a
 * wall of scenery across the stage, a star trap in the backstage floor and a catwalk over the scene dock's loading slot.
 */
import type { HouseDef } from '../house';

const TRAP = { x0: 9.2, x1: 10.6 }, SLOT = { z0: 5.2, z1: 7.4 };
export const playhouse: HouseDef = {
  id: 'playhouse', name: 'Tatters Playhouse', blurb: 'A shut-down theatre: a safety curtain, a revolving stage and a catwalk.',
  rooms: [
    { id: 'box', name: 'Box Office', y: 0, h: 3.2, open: true, tone: '#b0563c', poly: [[1, 13.5], [6, 13.5], [6, 18.5], [1, 18.5]] },
    { id: 'green', name: 'Green Room', y: 0, h: 3, open: true, tone: '#4f8a54', poly: [[1, 6.5], [6, 6.5], [6, 12], [1, 12]] },
    { id: 'backstage', name: 'Backstage', y: 0, h: 3.2, tone: '#6a5a8a', poly: [[1, 1], [21.8, 1], [21.8, 4.6], [1, 4.6]],
      floors: [[[1, 1], [TRAP.x0, 1], [TRAP.x0, 4.6], [1, 4.6]], [[TRAP.x1, 1], [21.8, 1], [21.8, 4.6], [TRAP.x1, 4.6]]] },
    { id: 'stalls', name: 'Stalls', y: 0, h: 4.6, open: true, tone: '#a8324a', poly: [[7, 7], [14, 7], [14, 18.5], [7, 18.5]] },
    { id: 'stage', name: 'Stage', y: .5, h: 4.3, tone: '#c79a3a', poly: [[15.2, 6.2], [21.8, 6.2], [21.8, 12.8], [15.2, 12.8]] },
    { id: 'cellar', name: 'Prop Cellar', y: -.8, h: 3.3, open: true, tone: '#5c6e7a', poly: [[15.4, 14.8], [21.6, 14.8], [21.6, 18.5], [15.4, 18.5]] },
    { id: 'dock', name: 'Scene Dock', y: 0, h: 4, tone: '#4a6690', poly: [[23.4, 1], [27.4, 1], [27.4, 14.5], [23.4, 14.5]],
      floors: [[[23.4, 1], [27.4, 1], [27.4, SLOT.z0], [23.4, SLOT.z0]], [[23.4, SLOT.z1], [27.4, SLOT.z1], [27.4, 14.5], [23.4, 14.5]]] },
  ],
  looks: {
    box: { wall: 'paper', wallTint: '#e08a5c', dado: 'wood', dadoTint: '#6e3f30', rail: 1, floor: 'tile', floorTint: '#f0d8c0', ceiling: '#5a3226', ambient: '#7a5a4a' },
    green: { wall: 'paper', wallTint: '#8ecf86', dado: 'wood', dadoTint: '#4f5a3a', rail: .95, floor: 'carpet', floorTint: '#7fb08a', ceiling: '#2e4a34', ambient: '#55705a' },
    backstage: { wall: 'stone', wallTint: '#a394c8', dado: 'wood', dadoTint: '#4c3f5c', rail: 1.1, floor: 'wood', floorTint: '#8c7a70', ceiling: '#2c2440', ambient: '#565070' },
    stalls: { wall: 'velvet', wallTint: '#d8405c', dado: 'wood', dadoTint: '#6a2c34', rail: 1.1, floor: 'carpet', floorTint: '#c0506a', ceiling: '#4a1c2c', ambient: '#74485a' },
    stage: { wall: 'velvet', wallTint: '#4a4a7c', dado: 'wood', dadoTint: '#3c2c26', rail: .5, floor: 'wood', floorTint: '#c8a070', ceiling: '#1c1a2c', ambient: '#66607a' },
    cellar: { wall: 'stone', wallTint: '#9ab0bc', dado: 'stone', dadoTint: '#66788a', rail: .95, floor: 'stone', floorTint: '#727c88', ceiling: '#232c36', ambient: '#4c5a66' },
    dock: { wall: 'wood', wallTint: '#8ea4d0', dado: 'stone', dadoTint: '#5a6a94', rail: 1.2, floor: 'stone', floorTint: '#7a84a4', ceiling: '#20283e', ambient: '#4c5878' },
  },
  lamps: [
    { room: 'box', at: [3.5, 2.6, 16], color: '#ffc27a', power: 2.2, reach: 2.8, glow: 1.4 },
    { room: 'box', at: [1.2, 1.9, 14.2], color: '#ff9a5a', power: 1.2, reach: 1.8, glow: .8 },
    { room: 'green', at: [3.5, 2.5, 9.2], color: '#ffe0a0', power: 1.9, reach: 2.8, glow: 1.2 },
    { room: 'green', at: [5.7, 1.5, 7.4], color: '#fff0c0', power: 1.4, reach: 1.7, glow: .9 },
    { room: 'backstage', at: [3.5, 2.7, 2.8], color: '#b9a0ff', power: 1.5, reach: 2.6, glow: .9 },
    { room: 'backstage', at: [9.9, -2, 2.8], color: '#c58cff', power: 1.6, reach: 2.4 },
    { room: 'backstage', at: [14.4, 2.7, 2.8], color: '#ffc27a', power: 1.6, reach: 2.8, glow: 1 },
    { room: 'backstage', at: [20.4, 2.4, 1.5], color: '#8fb4ff', power: 1.4, reach: 2.4, glow: .8 },
    { room: 'stalls', at: [10.5, 4.1, 12.8], color: '#ffcf8a', power: 2.6, reach: 4.4, glow: 1.8 },
    { room: 'stalls', at: [7.3, 2, 9], color: '#ff9a6a', power: 1.2, reach: 1.9, glow: .8 },
    { room: 'stalls', at: [7.3, 2, 16.6], color: '#ff9a6a', power: 1.2, reach: 1.9, glow: .8 },
    { room: 'stalls', at: [13.6, 1, 9.5], color: '#fff2c0', power: 1.6, reach: 2.2 },
    { room: 'stage', at: [18.5, 4.4, 9.5], color: '#fff0c8', power: 2.8, reach: 4.2 },
    { room: 'stage', at: [15.7, .9, 9.5], color: '#ffd27a', power: 1.5, reach: 2.2, glow: 1 },
    { room: 'stage', at: [21.3, 3.4, 12.3], color: '#7ab0ff', power: 1.4, reach: 2.6, glow: .8 },
    { room: 'cellar', at: [18.5, 1.6, 16.8], color: '#9fe0ff', power: 1.7, reach: 2.8, glow: 1 },
    { room: 'cellar', at: [15.8, .6, 18], color: '#ff7a4a', power: 1.1, reach: 1.8, glow: .7 },
    { room: 'dock', at: [25.4, 3.5, 3], color: '#9fc0ff', power: 2, reach: 3.4, glow: 1 },
    { room: 'dock', at: [25.4, -2.4, 6.3], color: '#ff8a3a', power: 1, reach: 2.6 },
    { room: 'dock', at: [27.1, 2.1, 10.2], color: '#ffa94a', power: 1.6, reach: 2.4, glow: 1.1 },
    { room: 'dock', at: [23.7, 2.1, 13.4], color: '#ffa94a', power: 1.6, reach: 2.4, glow: 1.1 },
  ],
  machines: [
    { id: 'curtain', name: 'Safety curtain', verb: 'Work the safety curtain', kind: 'rise', rooms: ['stalls'], at: [14.6, 9.5], states: 2, deal: [1, 1], door: 4 },
    { id: 'bridge', name: 'Catwalk', verb: 'Swing the catwalk', kind: 'bridge', rooms: ['dock'], at: [25.4, 6.3], states: 2, deal: [2, 3], pit: 0, from: [25.4, SLOT.z0 - .08], to: [25.4, SLOT.z1 + .08] },
    { id: 'turn', name: 'Revolve', verb: 'Turn the revolve', kind: 'turntable', rooms: ['stage'], at: [18.5, 9.5], states: 2, deal: [1, 1], r: 2.95, angles: [-45, 45], clear: true },
    { id: 'trap', name: 'Star trap', verb: 'Spring the star trap', kind: 'hatch', rooms: ['backstage'], at: [9.9, 2.8], states: 2, deal: [1, 0], pit: 1 },
  ],
  pits: [
    { room: 'dock', poly: [[23.4, SLOT.z0], [27.4, SLOT.z0], [27.4, SLOT.z1], [23.4, SLOT.z1]], depth: 5, glow: '#ff8a3a' },
    { room: 'backstage', poly: [[TRAP.x0, 1], [TRAP.x1, 1], [TRAP.x1, 4.6], [TRAP.x0, 4.6]], depth: 3, glow: '#c58cff' },
  ],
  doors: [
    ['box', 'stalls', 6.5, 16, 1.5, 2.2], ['box', 'green', 3.5, 12.75, 1.5, 2.2], ['green', 'backstage', 3.5, 5.55, 1.5, 2.2], ['backstage', 'stage', 18.5, 5.4, 1.5, 2.2],
    ['stalls', 'stage', 14.6, 9.5, 2.4, 2.6, 'curtain=0'], ['stalls', 'cellar', 14.7, 16.6, 1.5, 2.2], ['cellar', 'stage', 18.5, 13.8, 1.5, 2.2], ['stage', 'dock', 22.6, 9.5, 1.5, 2.2],
    ['backstage', 'dock', 22.6, 2.8, 1.5, 2.2], ['dock', 'out', 25.4, 14.5, 2.3, 2.9],
  ],
  nodes: [
    ['b0', 'box', 2.4, 17.1], ['b1', 'box', 3.5, 14.7], ['b2', 'box', 4.8, 16.2],
    ['g0', 'green', 3.5, 10.8], ['g1', 'green', 4.8, 8.9], ['g2', 'green', 3.5, 7.6],
    ['k0', 'backstage', 3.5, 3], ['k1', 'backstage', 7.2, 2.8], ['k2', 'backstage', 12.6, 2.8], ['k3', 'backstage', 18.5, 3.1],
    ['s0', 'stalls', 8.5, 16], ['s1', 'stalls', 8.6, 9.6], ['s2', 'stalls', 12.3, 9.5], ['s3', 'stalls', 12.3, 16.5],
    ['tw', 'stage', 16.3, 9.5], ['tn', 'stage', 18.5, 7.3], ['te', 'stage', 20.7, 9.5], ['ts', 'stage', 18.5, 11.7],
    ['c0', 'cellar', 16.6, 16.6], ['c1', 'cellar', 18.5, 15.9], ['c2', 'cellar', 20.4, 17.3],
    ['d0', 'dock', 25.4, 3.2], ['d1', 'dock', 26.4, 1.9], ['d2', 'dock', 25.4, 9.5], ['x0', 'dock', 25.4, 12.9],
  ],
  start: 'b0', exit: 'x0', cogSpots: ['g1', 'k2', 's1', 'c2', 'd1'],
  edges: [
    ['b0', 'b1'], ['b0', 'b2'], ['b1', 'b2'], ['b2', 's0', 0], ['b1', 'g0', 1],
    ['g0', 'g1'], ['g0', 'g2'], ['g1', 'g2'], ['g2', 'k0', 2],
    ['k0', 'k1'], ['k1', 'k2', undefined, 'trap=1'], ['k2', 'k3'], ['k3', 'tn', 3], ['k3', 'd0', 8],
    ['s0', 's1'], ['s0', 's3'], ['s1', 's2'], ['s2', 's3'], ['s2', 'tw', 4], ['s3', 'c0', 5],
    ['c0', 'c1'], ['c1', 'c2'], ['c0', 'c2'], ['c1', 'ts', 6],
    ['tw', 'tn', undefined, 'turn=1'], ['tn', 'te', undefined, 'turn=0'], ['te', 'ts', undefined, 'turn=1'], ['ts', 'tw', undefined, 'turn=0'], ['te', 'd2', 7],
    ['d0', 'd1'], ['d0', 'd2', undefined, 'bridge=0'], ['d2', 'x0'],
  ],
  junctions: [
    [.4, 3.3, 15.5], [.4, 3.3, 9], [.4, 3.3, .4], [5.5, 3.3, .4], [12.6, 3.3, .4], [20, 3.3, .4], [22.6, 3.3, .4], [28, 3.3, .4], [28, 3.3, 3.2], [28, 3.3, 11],
    [22.6, 3.3, 5.4], [22.6, 3.3, 11.8], [22.6, 3.3, 13.8], [22.4, 3.3, 16.6], [16.6, 3.3, 13.8], [14.6, 3.3, 13.8], [14.6, 3.3, 5.6], [16.6, 3.3, 5.4], [20.8, 3.3, 5.4], [10.5, 3.3, 5.8],
    [6.5, 3.3, 5.8], [6.5, 3.3, 9.5], [6.5, 3.3, 12.75], [.4, 3.3, 19.1], [3.5, 3.3, 19.1], [10.5, 3.3, 19.1], [14.6, 3.3, 19.1], [.4, 3.3, 12.75], [6.5, 3.3, 19.1], [.4, 3.3, 5.75],
  ],
  pipes: [[23, 0], [0, 27], [27, 1], [1, 29], [29, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [6, 10], [10, 18], [18, 17], [17, 16], [16, 19], [19, 20], [20, 21], [21, 22], [20, 29], [22, 27], [22, 28], [28, 24], [28, 25], [24, 23], [25, 26], [26, 15], [15, 16], [15, 14], [14, 12], [12, 13], [12, 11], [11, 10]],
  vents: [
    ['box', 1, 15.5], ['box', 3.5, 18.5], ['green', 1, 9], ['green', 6, 9.5], ['backstage', 5.5, 1], ['backstage', 12.6, 1], ['backstage', 20, 1],
    ['stalls', 10.5, 7], ['stalls', 10.5, 18.5], ['stage', 20.8, 6.2], ['stage', 16.6, 12.8], ['cellar', 21.6, 16.6], ['dock', 27.4, 3.2], ['dock', 27.4, 11],
  ],
};
