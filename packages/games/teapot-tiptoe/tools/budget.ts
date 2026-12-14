/**
 * What the houses cost to draw, counted from the same builders the game uses (no browser):
 *
 *   node --import tsx packages/games/teapot-tiptoe/tools/budget.ts
 *
 * Triangles of each house's two merged meshes and of every instanced model. The README quotes these next to the draw calls
 * and frame times measured in a browser.
 */
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PROPS, bunny, details, doorLeaf, furniture, mouse, walls } from '../src/build';
import { HOUSES } from '../src/houses';
import { KINDS } from '../src/model';

const tris = (parts: BufferGeometry[]) => { const merged = mergeGeometries(parts); if (!merged?.index) throw Error('These parts do not merge.'); if ([...merged.attributes.position.array].some(n => !Number.isFinite(n))) throw Error('A part has a broken position.'); return Math.round(merged.index.count / 3); };
for (const h of HOUSES) { const wall = tris(walls(h)), stuff = tris(furniture(h)); console.log(`${h.name.padEnd(16)} walls ${String(wall).padStart(6)}  furniture ${String(stuff).padStart(6)}  floor 2  = ${wall + stuff + 2} triangles in 3 draw calls`); }
console.log(`props            ${PROPS.map((build, i) => `${KINDS[i]} ${tris(build())}`).join(', ')}`);
console.log(`mouse ${tris(mouse()) + tris(details())}, door ${tris(doorLeaf())}, dust bunny ${tris(bunny())}`);
