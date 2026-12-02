/**
 * The maze as a three.js scene, built once and shared by the headset and the TV. About thirty draw calls: instanced walls,
 * posts and hop spots, one floor, one sky, small pooled props. No shadows, unlit or Lambert materials, no per-frame
 * allocation. `update` moves things to match the public view; nothing here decides a rule.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, Points, PointsMaterial, Quaternion, RepeatWrapping, SRGBColorSpace, Scene, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/index';
import { showOnlyTo } from '../../../party-xr/src/client';
import { DIRS, walled, wallSegments, type Cell, type Maze } from './maze';
import { CELL, TUNING, WALL_HEIGHT, WALL_THICK, cellCentre, type ScareKind, type View } from './model';
import { drawSymbol } from './symbols';

const SKY = '#1b1f4b', MAX_WALLS = 128, MAX_FAKE = 24, MAX_SPOTS = 13, ease = (t: number) => t * t * (3 - 2 * t);
/** Height of a hop target above its square, metres. */
export const HOP_HEIGHT = 1;
/** Heading (radians, 0 = −Z, positive = left) of each maze direction. */
export const DIR_YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
function texture(scope: ResourceScope, size: number, draw: (context: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size; draw(canvas.getContext('2d')!, size);
  const map = scope.own(new CanvasTexture(canvas)); map.colorSpace = SRGBColorSpace; return map;
}
/** A hop or poke the wearer could make: where to aim, and what it does. */
export type Target = { kind: 'hop' | 'poke'; cell: Cell; point: Vector3 };

export function buildWorld(scope: ResourceScope, scene: Scene, role: 'wearer' | 'room') {
  scene.background = new Color(SKY); scene.fog = new Fog(SKY, 7, 30);
  const sun = new HemisphereLight('#dfe4ff', '#4a3a78', 2.5), lamp = new DirectionalLight('#fff0cf', 1.5); lamp.position.set(4, 10, 3); scene.add(sun, lamp);
  const own = <T extends { dispose(): void }>(item: T) => scope.own(item), lambert = (color: string, extra: object = {}) => own(new MeshLambertMaterial({ color, ...extra })), glow = (color: string, extra: object = {}) => own(new MeshBasicMaterial({ color, fog: false, ...extra }));
  const tmp = new Object3D(), pivot = new Matrix4(), back = new Matrix4(), spin = new Matrix4(), matrix = new Matrix4(), tint = new Color();

  // Stars: one draw call of depth cue above the walls.
  const starPositions = new Float32Array(160 * 3); let seed = 7; const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 160; i++) { const a = rand() * Math.PI * 2, up = .15 + rand() * .8, r = 45; starPositions.set([Math.cos(a) * Math.cos(up) * r + 7, Math.sin(up) * r, Math.sin(a) * Math.cos(up) * r + 7], i * 3); }
  const starGeometry = own(new BufferGeometry()); starGeometry.setAttribute('position', new BufferAttribute(starPositions, 3));
  scene.add(new Points(starGeometry, own(new PointsMaterial({ color: '#fff6e5', size: .28, fog: false }))));

  // Floor: a checker of paving, one quad.
  const paving = texture(scope, 128, (c, s) => { c.fillStyle = '#2f8f97'; c.fillRect(0, 0, s, s); c.fillStyle = '#28808a'; c.fillRect(0, 0, s / 2, s / 2); c.fillRect(s / 2, s / 2, s / 2, s / 2); c.strokeStyle = 'rgba(5,7,26,.28)'; c.lineWidth = 4; c.strokeRect(0, 0, s / 2, s / 2); c.strokeRect(s / 2, s / 2, s / 2, s / 2); c.strokeRect(s / 2, 0, s / 2, s / 2); c.strokeRect(0, s / 2, s / 2, s / 2); });
  paving.wrapS = paving.wrapT = RepeatWrapping;
  const floor = new Mesh(own(new PlaneGeometry(1, 1)), lambert('#ffffff', { map: paving })); floor.rotation.x = -Math.PI / 2; scene.add(floor);

  // Walls: toy-brick panels, one instanced mesh; fake walls are a second one with the same look for the wearer.
  const bricks = texture(scope, 256, (c, s) => {
    c.fillStyle = '#8f86e8'; c.fillRect(0, 0, s, s); c.strokeStyle = '#5d55b8'; c.lineWidth = 5;
    for (let row = 0; row < 6; row++) { const y = row * s / 6; c.strokeRect(-4, y, s + 8, s / 6); for (let x = (row % 2 ? s / 6 : 0); x < s; x += s / 3) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + s / 6); c.stroke(); } }
    c.fillStyle = '#ffd9b8'; c.fillRect(0, 0, s, s * .07); c.fillStyle = '#4a3f9c'; c.fillRect(0, s * .9, s, s * .1);
  });
  const wallGeometry = own(new BoxGeometry(CELL - WALL_THICK, WALL_HEIGHT, WALL_THICK)), wallMaterial = lambert('#ffffff', { map: bricks });
  const walls = new InstancedMesh(wallGeometry, wallMaterial, MAX_WALLS), postGeometry = own(new BoxGeometry(WALL_THICK * 1.5, WALL_HEIGHT + .14, WALL_THICK * 1.5)), posts = new InstancedMesh(postGeometry, lambert('#ffd9b8'), 100);
  // The room is in on the joke: on the TV a fake wall is see-through pink. The wearer gets ordinary bricks that breathe a little.
  const fakes = new InstancedMesh(wallGeometry, role === 'room' ? lambert('#ff90ba', { map: bricks, transparent: true, opacity: .62 }) : wallMaterial, MAX_FAKE);
  walls.frustumCulled = posts.frustumCulled = fakes.frustumCulled = false; scene.add(walls, posts, fakes);

  // Hop spots: a glowing ball at waist height over every square the wearer can reach, with a faint disc under it. Waist
  // height, not the floor: aiming at the floor a metre away means staring at your feet, hop after hop. Wearer only.
  const spots = showOnlyTo(new InstancedMesh(own(new CircleGeometry(.42, 24).rotateX(-Math.PI / 2)), glow('#fff6e5', { transparent: true, opacity: .22, depthWrite: false }), MAX_SPOTS), 'wearer'); spots.frustumCulled = false; spots.count = 0;
  const orbs = showOnlyTo(new InstancedMesh(own(new SphereGeometry(.13, 14, 10)), glow('#fff6e5', { transparent: true, opacity: .85 }), MAX_SPOTS), 'wearer'); orbs.frustumCulled = false; orbs.count = 0;
  const aim = showOnlyTo(new Mesh(own(new TorusGeometry(.24, .035, 8, 28)), glow('#78d955')), 'wearer'); aim.visible = false;
  const pokeMark = showOnlyTo(new Mesh(own(new TorusGeometry(.34, .05, 8, 24)), glow('#ffd24a')), 'wearer'); pokeMark.visible = false;
  scene.add(spots, orbs, aim, pokeMark);

  // Signs with the keyhole shape: one atlas, one material per shape.
  const signAtlas = texture(scope, 512, (c, s) => { for (let i = 0; i < 4; i++) { const x = i % 2 * s / 2, y = Math.floor(i / 2) * s / 2; c.fillStyle = '#05071a'; c.fillRect(x, y, s / 2, s / 2); c.fillStyle = '#fff6e5'; c.font = `${s * .1}px "Lilita One", sans-serif`; c.textAlign = 'center'; c.fillText('EXIT', x + s / 4, y + s * .12); drawSymbol(c, i, x + s * .08, y + s * .15, s * .34); } });
  const signMaterials = [0, 1, 2, 3].map(i => { const map = own(signAtlas.clone()); map.repeat.set(.5, .5); map.offset.set(i % 2 * .5, .5 - Math.floor(i / 2) * .5); map.needsUpdate = true; return glow('#ffffff', { map }); });
  const doorGeometry = own(new BoxGeometry(1.1, 1.9, .12)), frameGeometry = own(new BoxGeometry(1.4, .2, .2)), signGeometry = own(new PlaneGeometry(.8, .8)), doorMaterial = lambert('#3fae5a'), frameMaterial = lambert('#ffd24a');
  function door() {
    const group = new Group(), slab = new Mesh(doorGeometry, doorMaterial), lintel = new Mesh(frameGeometry, frameMaterial), sign = new Mesh(signGeometry, signMaterials[0]);
    slab.position.set(0, .95, -CELL / 2 + .22); lintel.position.set(0, 2, -CELL / 2 + .24); sign.position.set(0, 1.25, -CELL / 2 + .29); group.add(slab, lintel, sign); group.visible = false; scene.add(group);
    return { group, sign };
  }
  const exitDoor = door(), decoys = [door(), door()];
  /** Stand a door against a wall of its cell (a free side if it has none) with the given keyhole. */
  function placeDoor(item: ReturnType<typeof door>, maze: Maze, cx: number, cy: number, symbol: number) {
    const wall = [0, 1, 2, 3].find(dir => walled(maze, [cx, cy], dir)) ?? 0, [x, z] = cellCentre(cx, cy);
    item.group.position.set(x, 0, z); item.group.rotation.y = DIR_YAW[wall]; item.sign.material = signMaterials[symbol % 4]; item.group.visible = true;
  }

  // The key: a gold loop and shaft that bob and turn, glowing through the dark.
  const gold = glow('#ffd24a'), key = new Group(), keySign = new Mesh(own(new PlaneGeometry(.42, .42)), signMaterials[0]);
  const loop = new Mesh(own(new TorusGeometry(.16, .05, 8, 20)), gold), shaft = new Mesh(own(new BoxGeometry(.08, .42, .08)), gold), tooth = new Mesh(own(new BoxGeometry(.18, .08, .08)), gold);
  loop.position.y = .3; shaft.position.y = -.05; tooth.position.set(.09, -.2, 0); keySign.position.y = .78; key.add(loop, shaft, tooth, keySign); key.visible = false; scene.add(key);

  // Pooled trap props.
  const slimeGeometry = own(new CircleGeometry(.62, 20).rotateX(-Math.PI / 2)), slimeMaterial = glow('#78d955', { transparent: true, opacity: .85, fog: true }), slimes = Array.from({ length: 8 }, () => { const mesh = new Mesh(slimeGeometry, slimeMaterial); mesh.visible = false; mesh.position.y = .03; scene.add(mesh); return mesh; });
  const boxGeometry = own(new BoxGeometry(.42, .42, .42)), ribbonGeometry = own(new BoxGeometry(.46, .1, .46)), boxMaterial = lambert('#b58aff'), ribbonMaterial = lambert('#ffd24a');
  const boxes = Array.from({ length: 8 }, () => { const group = new Group(); const body = new Mesh(boxGeometry, boxMaterial), ribbon = new Mesh(ribbonGeometry, ribbonMaterial); body.position.y = .21; ribbon.position.y = .21; group.add(body, ribbon); group.visible = false; scene.add(group); return group; });

  // The three scares, built once and shown one at a time. Googly eyes on everything.
  const cream = lambert('#fff6e5'), coral = lambert('#ff5748'), ink = own(new MeshBasicMaterial({ color: '#05071a' })), yellow = lambert('#ffd24a'), orange = lambert('#ffa260'), sheet = lambert('#f4f1ff', { emissive: '#8a86c8' });
  const ball = own(new SphereGeometry(1, 16, 12)), cone = own(new ConeGeometry(1, 1, 14)), cylinder = own(new CylinderGeometry(1, 1, 1, 12));
  const part = (geometry: BufferGeometry, material: MeshLambertMaterial | MeshBasicMaterial, x: number, y: number, z: number, sx: number, sy = sx, sz = sx) => { const mesh = new Mesh(geometry, material); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); return mesh; };
  const eyes = (y: number, z: number, gap: number, size: number) => [-1, 1].flatMap(side => [part(ball, cream, side * gap, y, z, size), part(ball, ink, side * gap, y, z + size * .7, size * .45)]);
  const jack = new Group(), spring = part(cylinder, yellow, 0, .55, 0, .05, 1, .05); jack.add(part(boxGeometry, coral, 0, .21, 0, 1.3), spring, part(ball, cream, 0, 1.3, 0, .27), part(cone, coral, 0, 1.72, 0, .2, .45, .2), part(ball, coral, 0, 1.27, .26, .07), ...eyes(1.38, .2, .11, .08));
  const chicken = new Group(); chicken.add(part(ball, yellow, 0, .85, 0, .3, .62, .3), part(ball, yellow, 0, 1.6, 0, .22), part(cone, orange, 0, 1.56, .28, .09, .26, .09), part(ball, coral, 0, 1.84, 0, .09, .12, .14), ...eyes(1.68, .16, .1, .075)); chicken.children[2].rotation.x = Math.PI / 2;
  const ghost = new Group(), shroud = new Mesh(own(new LatheGeometry([new Vector2(0, 1.9), new Vector2(.32, 1.78), new Vector2(.44, 1.4), new Vector2(.46, .7), new Vector2(.58, .25), new Vector2(.5, .12)], 16)), sheet); ghost.add(shroud, ...eyes(1.5, .36, .15, .09), part(ball, ink, 0, 1.22, .42, .09, .13, .05));
  const actors: Record<ScareKind, Group> = { jack, chicken, ghost }; for (const actor of Object.values(actors)) { actor.visible = false; scene.add(actor); }
  scope.defer(() => scene.clear());

  let rev = -1, fakeKey = '', twisting = false, sprungId = -1, segments: [number, number, boolean][] = [];
  const sprungAt = new Vector3();
  const centre = new Vector3(), look = new Vector3(), flat = new Quaternion(), UP = new Vector3(0, 1, 0), view0 = new Vector3();
  const place = (x: number, y: number, horizontal: boolean) => { tmp.position.set((x + (horizontal ? .5 : 0)) * CELL, WALL_HEIGHT / 2, (y + (horizontal ? 0 : .5)) * CELL); tmp.rotation.set(0, horizontal ? 0 : Math.PI / 2, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix(); return tmp.matrix; };
  function layWalls(view: View, turning: number) {
    const block = view.twist;
    if (block) { centre.set((block.bx + block.size / 2) * CELL, 0, (block.by + block.size / 2) * CELL); pivot.makeTranslation(centre.x, 0, centre.z); back.makeTranslation(-centre.x, 0, -centre.z); spin.makeRotationY(turning).premultiply(pivot).multiply(back); }
    segments.forEach(([x, y, horizontal], index) => {
      const inBlock = !!block && x >= block.bx && y >= block.by && x + (horizontal ? 1 : 0) <= block.bx + block.size && y + (horizontal ? 0 : 1) <= block.by + block.size;
      matrix.copy(place(x, y, horizontal)); if (inBlock) matrix.premultiply(spin); walls.setMatrixAt(index, matrix);
    });
    walls.instanceMatrix.needsUpdate = true;
  }
  /** Rebuild the instanced maze when the layout changed (a new turn, a twist). */
  function rebuild(view: View) {
    const { maze } = view; rev = view.rev; segments = wallSegments(maze).slice(0, MAX_WALLS); walls.count = segments.length;
    segments.forEach((_, index) => { tint.setHSL(.69 + (index * 37 % 9) * .004, .1, .93 + (index * 53 % 7) * .01); walls.setColorAt(index, tint); }); if (walls.instanceColor) walls.instanceColor.needsUpdate = true;
    let count = 0; for (let y = 0; y <= maze.h; y++) for (let x = 0; x <= maze.w; x++) if (count < 100) { tmp.position.set(x * CELL, (WALL_HEIGHT + .14) / 2, y * CELL); tmp.rotation.set(0, 0, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix(); posts.setMatrixAt(count++, tmp.matrix); }
    posts.count = count; posts.instanceMatrix.needsUpdate = true;
    floor.scale.set(maze.w * CELL, maze.h * CELL, 1); floor.position.set(maze.w * CELL / 2, 0, maze.h * CELL / 2); paving.repeat.set(maze.w / 2, maze.h / 2);
    placeDoor(exitDoor, maze, view.exit[0], view.exit[1], view.symbol); fakeKey = ''; layWalls(view, 0);
  }
  const targets: Target[] = Array.from({ length: MAX_SPOTS + 4 }, () => ({ kind: 'hop' as const, cell: [0, 0] as Cell, point: new Vector3() }));
  let targetCount = 0, darkness = 0;

  return {
    /** Legal hops and pokes from where the wearer stands, refreshed by `update`. */
    targets: () => targets.slice(0, targetCount),
    /** Mark the target the ray is on (or none). */
    mark(target: Target | null) { aim.visible = target?.kind === 'hop'; pokeMark.visible = target?.kind === 'poke'; if (!target) return; const ring = target.kind === 'hop' ? aim : pokeMark; ring.position.copy(target.point); ring.lookAt(look.set(view0.x, target.point.y, view0.z)); },
    /** Where the wearer's rig stands: the cell centre, or a short glide into it. */
    stand(view: View, nowMs: number, glideMs: number, out: Vector3) {
      const t = glideMs > 0 ? ease(Math.max(0, Math.min(1, (nowMs - view.wearer.hopAt) / glideMs))) : 1, [fx, fz] = cellCentre(view.wearer.fromX, view.wearer.fromY), [x, z] = cellCentre(view.wearer.cx, view.wearer.cy);
      return out.set(fx + (x - fx) * t, 0, fz + (z - fz) * t);
    },
    /** The heading that looks down the longest open corridor from a cell: where a new turn should face. */
    openHeading(maze: Maze, cell: Cell) { let best = 0, reach = -1; for (let dir = 0; dir < 4; dir++) { let steps = 0; for (let at = cell; steps < 7 && !walled(maze, at, dir); steps++) at = [at[0] + DIRS[dir][0], at[1] + DIRS[dir][1]]; if (steps > reach) { reach = steps; best = dir; } } return DIR_YAW[best]; },
    /** `wearerHead` and `gazeYaw` are the wearer's (or the mirrored) head position and heading in the world. */
    update(view: View, nowMs: number, dtSeconds: number, wearerHead: Vector3, gazeYaw: number) {
      view0.copy(wearerHead);
      if (view.rev !== rev) rebuild(view);
      // Walls in a twisting block swing from where they were to where the server already has them.
      const turn = view.twist ? 1 - ease(Math.max(0, Math.min(1, (nowMs - view.twist.at) / TUNING.twistMs))) : 0;
      if (view.twist || twisting) layWalls(view, turn * Math.PI / 2); twisting = !!view.twist;
      // Fake walls: panels on every open side of their cell.
      const fakeTraps = view.traps.filter(trap => trap.kind === 'wall'), nextFakeKey = `${view.rev}:${fakeTraps.map(trap => trap.id).join(',')}`, breathe = role === 'wearer' ? 1 + Math.sin(nowMs / 520) * .012 : 1;
      if (nextFakeKey !== fakeKey || role === 'wearer' && fakeTraps.length) {
        let count = 0;
        for (const trap of fakeTraps) for (let dir = 0; dir < 4 && count < MAX_FAKE; dir++) if (!walled(view.maze, [trap.cx, trap.cy], dir)) {
          const horizontal = dir === 0 || dir === 2; tmp.position.set((trap.cx + (dir === 1 ? 1 : horizontal ? .5 : 0)) * CELL, WALL_HEIGHT / 2 * breathe, (trap.cy + (dir === 2 ? 1 : horizontal ? 0 : .5)) * CELL); tmp.rotation.set(0, horizontal ? 0 : Math.PI / 2, 0); tmp.scale.set(1, breathe, 1); tmp.updateMatrix(); fakes.setMatrixAt(count++, tmp.matrix);
        }
        fakes.count = count; fakes.instanceMatrix.needsUpdate = true; fakeKey = nextFakeKey;
      }
      // Props.
      key.visible = !!view.key; if (view.key) { const [x, z] = cellCentre(view.key[0], view.key[1]); key.position.set(x, 1.05 + Math.sin(nowMs / 420) * .08, z); key.rotation.y = nowMs / 700; keySign.material = signMaterials[view.symbol % 4]; keySign.quaternion.copy(flat.setFromAxisAngle(UP, -key.rotation.y + Math.atan2(wearerHead.x - x, wearerHead.z - z))); }
      const slimeTraps = view.traps.filter(trap => trap.kind === 'slime'), boxTraps = view.traps.filter(trap => trap.kind === 'scare'), decoyTraps = view.traps.filter(trap => trap.kind === 'decoy');
      slimes.forEach((mesh, index) => { const trap = slimeTraps[index]; mesh.visible = !!trap; if (trap) { const [x, z] = cellCentre(trap.cx, trap.cy); mesh.position.set(x, .03, z); mesh.scale.setScalar(1 + Math.sin(nowMs / 300 + index) * .06); } });
      boxes.forEach((group, index) => { const trap = boxTraps[index]; group.visible = !!trap; if (trap) { const [x, z] = cellCentre(trap.cx, trap.cy); group.position.set(x, 0, z); group.rotation.y = index; group.scale.setScalar(1 + Math.max(0, Math.sin(nowMs / 190 + index * 2) - .92) * 1.2); } });
      decoys.forEach((item, index) => { const trap = decoyTraps[index]; item.group.visible = !!trap; if (trap) placeDoor(item, view.maze, trap.cx, trap.cy, trap.symbol ?? 0); });
      // The scare on stage: pops up with an overshoot, wobbles, and sinks away.
      for (const [kind, actor] of Object.entries(actors) as [ScareKind, Group][]) {
        const live = view.sprung?.kind === kind ? view.sprung : null; actor.visible = !!live; if (!live) continue;
        // It springs up right where the wearer is looking, an arm's length away, wherever its box was: a scare nobody sees is no scare.
        if (live.id !== sprungId) { sprungId = live.id; const [wx, wz] = cellCentre(view.wearer.cx, view.wearer.cy); sprungAt.set(wx - Math.sin(gazeYaw) * .85, 0, wz - Math.cos(gazeYaw) * .85); }
        const t = (nowMs - live.at) / 1000, life = TUNING.scareShowMs / 1000, x = sprungAt.x, z = sprungAt.z, popped = t < .22 ? 1.25 * Math.sin(t / .22 * Math.PI / 2) : 1 + .25 * Math.exp(-(t - .22) * 7) * Math.cos((t - .22) * 22), fade = Math.min(1, Math.max(0, (life - t) / .3));
        actor.position.set(x, kind === 'ghost' ? Math.sin(t * 3) * .12 : 0, z); actor.rotation.set(0, Math.atan2(wearerHead.x - x, wearerHead.z - z), kind === 'ghost' ? 0 : Math.sin(t * 17) * .16 * Math.exp(-t * 1.6)); actor.scale.set(fade, popped * fade, fade);
        if (kind === 'jack') spring.scale.y = .7 + .5 * popped;
      }
      // Lights out: the fog closes in and the lamps dim; the key and the signs keep glowing.
      const dark = nowMs < view.darkUntil ? 1 : 0; darkness += (dark - darkness) * Math.min(1, dtSeconds * 5);
      (scene.fog as Fog).near = 7 - darkness * 6.4; (scene.fog as Fog).far = 30 - darkness * 24.5; sun.intensity = 2.5 - darkness * 2; lamp.intensity = 1.5 - darkness * 1.4;
      // Hop and poke targets.
      targetCount = 0; let spotCount = 0;
      if (role === 'wearer' && view.turn.phase === 'live') {
        const from: Cell = [view.wearer.cx, view.wearer.cy], range = nowMs < view.wearer.slimedUntil ? TUNING.slimedRange : TUNING.hopRange, isFake = (cell: Cell) => fakeTraps.some(trap => trap.cx === cell[0] && trap.cy === cell[1]);
        for (let dir = 0; dir < 4; dir++) for (let at = from, step = 1; step <= TUNING.hopRange && !walled(view.maze, at, dir); step++) {
          at = [at[0] + DIRS[dir][0], at[1] + DIRS[dir][1]]; const [x, z] = cellCentre(at[0], at[1]), target = targets[targetCount++];
          if (isFake(at)) { target.kind = 'poke'; target.cell = at; target.point.set(x - DIRS[dir][0] * CELL / 2, 1.25, z - DIRS[dir][1] * CELL / 2); break; }
          if (step > range) { targetCount--; break; }
          target.kind = 'hop'; target.cell = at; target.point.set(x, HOP_HEIGHT, z);
          tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.position.set(x, .04, z); tmp.updateMatrix(); spots.setMatrixAt(spotCount, tmp.matrix);
          tmp.position.set(x, HOP_HEIGHT + Math.sin(nowMs / 400 + step) * .03, z); tmp.updateMatrix(); orbs.setMatrixAt(spotCount++, tmp.matrix);
        }
      }
      spots.count = orbs.count = spotCount; spots.instanceMatrix.needsUpdate = orbs.instanceMatrix.needsUpdate = true; if (!targetCount) { aim.visible = false; pokeMark.visible = false; }
    },
  };
}
export type World = ReturnType<typeof buildWorld>;
