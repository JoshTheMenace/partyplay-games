/**
 * The place: Professor Bodge's workshop at night, the bench the contraptions stand on, and the machine itself, which is a
 * character: two gauge eyes that follow the wearer, a screen for a mouth, bulbs, cogs and a chimney. The machine and the
 * bench are the game and are drawn everywhere; the workshop round them is backdrop, hidden in see-through glasses where
 * the wearer's own room is the workshop.
 */
import { BackSide, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, RepeatWrapping, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { showOnlyTo } from '../../../../party-xr/src/layers';
import { XrPanel } from '../../../../party-xr/src/ui';
import { BENCH, SIGN } from '../model';
import { BRASS, CORAL, CREAM, DARK_BRASS, DARK_WOOD, FONT, INK, IRON, LIME, PI, STEEL, SUN, WOOD, arc, at, ball, box, clamp, cone, cyl, drawSymbol, ease, lathe, merge, paintTexture, ring, strip, type Part } from './kit';

export type Mood = 'idle' | 'think' | 'happy' | 'gloat' | 'alarm';
const COPPER = '#227d87', DARK_COPPER = '#194762', MACHINE_Z = -2.25, EYES: readonly [number, number, number][] = [[-.45, 2.08, -1.46], [.45, 2.08, -1.46]], SPAN = 1.02;
/** A cog lying in the XY plane. */
const cog = (r: number, teeth: number, paint: string): Part[] => [[at(cyl(r, r, .05, 20), [0, 0, 0], [PI / 2, 0, 0]), paint], [at(cyl(r * .3, r * .3, .08, 12), [0, 0, 0], [PI / 2, 0, 0]), DARK_BRASS], ...Array.from({ length: teeth }, (_, i): Part => { const a = i / teeth * PI * 2; return [at(box(r * .3, r * .26, .05), [Math.cos(a) * r * 1.08, Math.sin(a) * r * 1.08, 0], [0, 0, a]), paint]; })];

function wallpaper() {
  return paintTexture(1024, 512, (g, width, h) => {
    const w = width * 2; g.scale(.5, 1);
    const bricks = ['#493249', '#583750', '#513049', '#623e55'];
    g.fillStyle = '#321e35'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 12; row++) for (let x = -(row % 2) * 44; x < w; x += 88) { g.fillStyle = bricks[(row * 5 + Math.floor(x / 88) * 3 + 40) % 4]; g.fillRect(x + 2, row * 30 + 2, 84, 26); }
    // A warm glow low on the wall, as if the lamps hang there, and soot toward the ceiling.
    const glow = g.createLinearGradient(0, 0, 0, 360); glow.addColorStop(0, 'rgba(12,8,24,.62)'); glow.addColorStop(.55, 'rgba(12,8,24,.08)'); glow.addColorStop(1, 'rgba(255,190,110,.14)'); g.fillStyle = glow; g.fillRect(0, 0, w, 360);
    g.fillStyle = '#3d2620'; g.fillRect(0, 360, w, 152); for (let x = 0; x < w; x += 64) { g.fillStyle = x / 64 % 2 ? '#4a2f26' : '#452b23'; g.fillRect(x + 3, 372, 58, 136); }
    g.fillStyle = BRASS; g.fillRect(0, 356, w, 8);
    const sky = (x: number, y: number, r: number) => {
      g.fillStyle = BRASS; g.beginPath(); g.arc(x, y, r + 14, 0, PI * 2); g.fill(); const night = g.createLinearGradient(0, y - r, 0, y + r); night.addColorStop(0, '#171552'); night.addColorStop(1, '#398ed7');
      g.fillStyle = night; g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill(); g.fillStyle = CREAM; for (let i = 0; i < 22; i++) g.fillRect(x - r * .7 + (i * 53) % (r * 1.4), y - r * .7 + (i * 97) % (r * 1.4), 3, 3);
      g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(x + r * .3, y - r * .25, r * .26, 0, PI * 2); g.fill(); g.fillStyle = BRASS; g.fillRect(x - 5, y - r, 10, r * 2); g.fillRect(x - r, y - 5, r * 2, 10);
    };
    sky(700, 170, 105); sky(1348, 170, 105);
    const poster = (x: number, y: number, pw: number, ph: number, paper: string, ink: string, lines: string[], size: number) => {
      g.save(); g.translate(x, y); g.rotate(((x * 7) % 9 - 4) * .008); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(-pw / 2 + 5, -ph / 2 + 6, pw, ph); g.fillStyle = paper; g.fillRect(-pw / 2, -ph / 2, pw, ph);
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${size}px ${FONT}`; lines.forEach((line, i) => g.fillText(line, 0, (i - (lines.length - 1) / 2) * size * 1.05)); g.restore();
    };
    poster(420, 190, 170, 220, '#f4e4c1', '#8a2a2a', ['TRUST', 'NO', 'ONE'], 50); poster(1630, 180, 190, 150, SUN, INK, ['DANGER', 'CUSTARD'], 40); poster(1010, 70, 210, 70, CREAM, INK, ['BODGE & CO.'], 34);
    poster(230, 250, 130, 120, '#cfe6ff', '#1f3a6b', ['PULL', 'ME?'], 36); poster(1830, 250, 140, 110, '#ffd6e8', '#7a2350', ['DO NOT', 'PANIC'], 30);
    // A blackboard of sums that went wrong, and shelves of jars.
    g.fillStyle = WOOD; g.fillRect(1440, 60, 150, 230); g.fillStyle = '#24402f'; g.fillRect(1448, 68, 134, 214); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `22px ${FONT}`; g.textAlign = 'left';
    g.fillText('lever = ?', 1458, 96); g.fillText('2 + 2 = PIE', 1458, 130); g.beginPath(); g.moveTo(1462, 250); g.lineTo(1500, 170); g.lineTo(1540, 230); g.lineTo(1572, 150); g.stroke(); for (const s of [0, 1, 2]) drawSymbol(g, s, 1470 + s * 44, 200, 13);
    for (const [x0, count] of [[40, 5], [1900, 4]] as const) for (const y of [120, 220]) {
      g.fillStyle = DARK_WOOD; g.fillRect(x0 - 10, y, count * 36 + 14, 10);
      for (let i = 0; i < count; i++) { const jar = [CORAL, SUN, '#3f8cff', LIME, '#b58aff'][(i + y / 20) % 5]; g.fillStyle = jar; g.beginPath(); g.roundRect(x0 + i * 36, y - 44 + (i % 2) * 8, 26, 44 - (i % 2) * 8, 6); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x0 + i * 36 + 4, y - 38 + (i % 2) * 8, 5, 20); g.fillStyle = '#c9a26a'; g.fillRect(x0 + i * 36 + 6, y - 50 + (i % 2) * 8, 14, 7); }
    }
    // The way out, behind the wearer: the reaction shot looks this way.
    g.fillStyle = '#2b1a17'; g.fillRect(60, 196, 150, 316); g.fillStyle = '#6a4630'; g.fillRect(70, 206, 130, 306); g.fillStyle = '#7c5438'; for (let i = 0; i < 4; i++) g.fillRect(74 + i * 32, 210, 28, 298);
    g.fillStyle = BRASS; g.beginPath(); g.arc(186, 370, 8, 0, PI * 2); g.fill(); g.fillStyle = '#b5ecff'; g.beginPath(); g.arc(135, 262, 26, 0, PI * 2); g.fill(); poster(135, 172, 150, 34, LIME, INK, ['EXIT (IF YOU DARE)'], 17);
  });
}
function boards() {
  return paintTexture(1024, 1024, (g, w) => {
    const tones = ['#5e4032', '#674738', '#57392c', '#6d4b3a'];
    for (let row = 0; row < 16; row++) for (let x = -(row % 2) * 170; x < w; x += 340) { g.fillStyle = tones[(row * 7 + Math.floor(x / 340 + 9)) % 4]; g.fillRect(x, row * 64, 338, 62); }
    const shadow = g.createRadialGradient(w / 2, w / 2, 120, w / 2, w / 2, 510); shadow.addColorStop(0, 'rgba(255,200,120,.12)'); shadow.addColorStop(1, 'rgba(8,5,18,.72)'); g.fillStyle = shadow; g.fillRect(0, 0, w, w);
    // Where to stand: a painted ring, 1.1 m across on an 8 m floor, with two footprints.
    g.strokeStyle = SUN; g.lineWidth = 9; g.setLineDash([26, 14]); g.beginPath(); g.arc(w / 2, w / 2, 70, 0, PI * 2); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(255,210,74,.75)'; for (const side of [-1, 1]) { g.beginPath(); g.ellipse(w / 2 + side * 16, w / 2 + 4, 9, 20, 0, 0, PI * 2); g.fill(); }
    // Scorch marks from earlier experiments.
    for (const [x, y, r] of [[380, 300, 46], [700, 380, 34], [610, 220, 26]]) { const burn = g.createRadialGradient(x, y, 2, x, y, r); burn.addColorStop(0, 'rgba(10,6,14,.7)'); burn.addColorStop(1, 'rgba(10,6,14,0)'); g.fillStyle = burn; g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill(); }
  });
}
/** The machine and the bench in stage space, as two meshes' worth of parts: things that never move. */
function machineParts(): Part[] {
  const z = MACHINE_Z, band = (y: number, r: number): Part => [at(cyl(r, r, .07, 28), [0, y, z]), BRASS], rivets = (y: number, r: number): Part[] => Array.from({ length: 9 }, (_, i): Part => { const a = (i - 4) * .2; return [at(ball(.022, 6), [Math.sin(a) * r, y, z + Math.cos(a) * r]), DARK_BRASS]; });
  const dial = (side: number): Part[] => {
    const x = side * 1.16, y = 1.97, depth = z + .18;
    return [
      [at(cyl(.255, .225, .15, 20), [x, y, depth], [PI / 2, 0, 0]), DARK_COPPER],
      [at(cyl(.212, .216, .019, 24), [x, y, depth + .083], [PI / 2, 0, 0]), '#ffe9b7'],
      [at(ring(.223, .029, PI * 2, 24), [x, y, depth + .075]), BRASS],
      ...Array.from({ length: 11 }, (_, i): Part => {
        const a = i * .43 - .58;
        return [at(box(.044, .014, .012), [x + Math.cos(a) * .162, y + Math.sin(a) * .162, depth + .096], [0, 0, a]), i < 3 ? CORAL : INK];
      }),
      [at(box(.015, .18, .018), [x + side * .04, y + .048, depth + .099], [0, 0, -side * .7]), CORAL],
      [at(ball(.034, 8), [x, y, depth + .107]), DARK_BRASS],
      [at(cyl(.044, .05, .32, 10), [x, y - .37, depth]), BRASS],
    ];
  };
  return [
    ...dial(-1), ...dial(1),
    [at(lathe([[0, 0], [.82, 0], [.88, .12], [.88, .34], [.78, .46], [.78, 1.5], [.84, 1.6], [.84, 2.34], [.7, 2.64], [.42, 2.84], [0, 2.88]], 28), [0, 0, z]), COPPER], band(.4, .9), band(1.55, .86), band(2.36, .86), ...rivets(1.4, .79), ...rivets(2.26, .85),
    // The face: a frame for the mouth-screen, housings for the eyes, a brow.
    [at(box(1.02, .4, .08), [SIGN[0], SIGN[1], SIGN[2] - .05]), DARK_BRASS], [at(box(1.08, .05, .1), [0, SIGN[1] + .215, SIGN[2] - .04]), BRASS], [at(box(1.08, .05, .1), [0, SIGN[1] - .215, SIGN[2] - .04]), BRASS],
    ...EYES.flatMap(([x, y, ez]): Part[] => [[at(cyl(.2, .2, .14, 24), [x, y, ez - .06], [PI / 2, 0, 0]), BRASS], [at(cyl(.165, .165, .02, 24), [x, y, ez + .012], [PI / 2, 0, 0]), CREAM], [at(ring(.185, .022, PI * 2, 28), [x, y, ez + .016]), DARK_BRASS], [at(cyl(.05, .07, .22, 10), [x, y - .02, ez - .22], [PI / 2, 0, 0]), DARK_COPPER]]),
    // The checked brass band and bent whistle make Bodge recognisable from the wide TV camera.
    [at(cyl(.72, .82, .17, 26), [0, 2.48, z]), '#e87835'],
    [at(cyl(.75, .77, .027, 26), [0, 2.55, z]), BRASS],
    ...Array.from({ length: 11 }, (_, i): Part => {
      const a = (i - 5) * .24;
      return [at(box(.084, .154, .021), [Math.sin(a) * .799, 2.47, z + Math.cos(a) * .799], [0, a, .51]), '#ffdd6b'];
    }),
    ...[-1, 1].flatMap((side): Part[] => [
      [at(ring(.155, .042, PI * 1.05, 18), [side * .875, 2.26, z + .12], [0, 0, side > 0 ? -.66 : .66]), BRASS],
      [at(cyl(.095, .081, .11), [side * .81, 2.08, z + .06], [0, 0, PI / 2]), '#df624a'],
      [at(cyl(.065, .061, .5, 12), [side * 1.2, 1.49, z + 1.5]), '#227d87'],
      ...[1.24, 1.71].map((h): Part => [at(cyl(.079, .079, .044, 10), [side * 1.2, h, z + 1.5]), DARK_BRASS]),
      [at(cyl(.244, .245, .3, 14), [side * 1.2, 1.11, z + .38]), '#46e5dc'],
    ]),
    // Chimney, a pressure dome, side tanks and the pipes that feed the bench.
    [at(cyl(.13, .16, .8, 14), [.42, 3.05, z - .1]), DARK_COPPER], [at(cyl(.2, .14, .1, 14), [.42, 3.48, z - .1]), BRASS], [at(lathe([[0, 0], [.2, 0], [.2, .22], [.12, .36], [0, .4]], 14), [-.4, 2.72, z + .05]), BRASS], [at(ball(.05, 8), [-.4, 3.15, z + .05]), CORAL],
    ...[-1, 1].flatMap((side): Part[] => [[at(lathe([[0, 0], [.3, 0], [.3, 1.3], [.2, 1.5], [0, 1.52]], 16), [side * 1.2, 0, z + .25]), DARK_COPPER], [at(cyl(.31, .31, .06, 16), [side * 1.2, .7, z + .25]), BRASS], [at(ring(.36, .05, PI / 2, 24), [side * 1.2, 1.5, z + .25 + .36], [0, -PI / 2, PI / 2]), BRASS], [at(cyl(.05, .05, .9, 10), [side * 1.2, 1.86, z + 1.06], [PI / 2, 0, 0]), BRASS], [at(cyl(.05, .05, .96, 10), [side * 1.2, 1.4, z + 1.5]), BRASS], [at(ball(.07, 10), [side * 1.2, 1.86, z + 1.5]), DARK_BRASS], [at(cyl(.09, .09, .05, 12), [side * 1.2, BENCH.top + .03, z + 1.5]), DARK_BRASS]]),
  ];
}
function benchParts(): Part[] {
  const legs = [-.9, -.3, .3, .9].flatMap((yaw): Part[] => [BENCH.inner + .06, BENCH.outer - .06].map((r): Part => [at(box(.09, BENCH.top - .08, .09), [-Math.sin(yaw) * r, (BENCH.top - .08) / 2, -Math.cos(yaw) * r], [0, yaw, 0]), DARK_WOOD]));
  return [
    [at(arc(BENCH.inner, BENCH.outer, -SPAN, SPAN, 28, .07), [0, BENCH.top - .07, 0]), WOOD], [at(arc(BENCH.inner + .03, BENCH.inner + .06, -SPAN, SPAN, 28, .56), [0, BENCH.top - .63, 0]), DARK_WOOD], [at(arc(BENCH.inner - .012, BENCH.inner + .012, -SPAN, SPAN, 28, .05), [0, BENCH.top - .06, 0]), IRON],
    [at(arc(BENCH.outer - .03, BENCH.outer, -SPAN, SPAN, 28, .05), [0, BENCH.top, 0]), BRASS], [at(arc(BENCH.inner + .02, BENCH.outer - .02, -SPAN, SPAN, 28, .04), [0, .2, 0]), DARK_WOOD], ...legs,
    [at(arc(BENCH.inner + .016, BENCH.outer - .04, -SPAN + .04, SPAN - .04, 28, .003), [0, BENCH.top, 0]), '#334061'],
    [at(arc(BENCH.inner + .03, BENCH.inner + .04, -SPAN, SPAN, 28, .006), [0, BENCH.top, 0]), BRASS],
    [at(arc(BENCH.inner - .008, BENCH.inner + .008, -SPAN, SPAN, 28, .028), [0, BENCH.top - .112, 0]), BRASS],
    // Brass studs along the front, like an old shop counter.
    ...Array.from({ length: 15 }, (_, i): Part => { const yaw = (i - 7) * .135; return [at(ball(.02, 6), [-Math.sin(yaw) * (BENCH.inner + .028), BENCH.top - .2, -Math.cos(yaw) * (BENCH.inner + .028)]), BRASS]; }),
  ];
}
function clutter(): Part[] {
  const barrel = (x: number, zz: number, s = 1): Part[] => [[at(lathe([[0, 0], [.26, 0], [.32, .35], [.26, .7], [0, .7]], 14), [x, 0, zz], [0, 0, 0], s), WOOD], [at(cyl(.3, .3, .04, 14), [x, .2 * s, zz], [0, 0, 0], s), IRON], [at(cyl(.3, .3, .04, 14), [x, .5 * s, zz], [0, 0, 0], s), IRON]];
  const crate = (x: number, y: number, zz: number, s: number, turn: number): Part[] => [[at(box(s), [x, y + s / 2, zz], [0, turn, 0]), '#8a6238'], [at(box(s * 1.02, s * .12, s * 1.02), [x, y + s * .85, zz], [0, turn, 0]), DARK_WOOD], [at(box(s * 1.02, s * .12, s * 1.02), [x, y + s * .15, zz], [0, turn, 0]), DARK_WOOD]];
  return [
    ...barrel(-2.5, -1.5), ...barrel(-2.9, -.8, .8), ...crate(2.5, 0, -1.3, .6, .3), ...crate(2.55, .6, -1.25, .42, -.2), ...crate(2.95, 0, -.5, .5, .7),
    // Twin apothecary shelves frame the machine from the active camera.
    ...[-1, 1].flatMap((side): Part[] => [1.14, 1.64, 2.15].flatMap((y, row): Part[] => [
      [at(box(1.04, .065, .38), [side * 2.23, y, -2.35], [0, -side * .46, 0]), DARK_WOOD],
      ...Array.from({ length: 4 }, (_, column): Part[] => {
        const x = side * (1.92 + column * .21), zz = -2.48 + column * .096;
        const h = .2 + (column + row * 2) % 3 * .053;
        return [
          [at(lathe([[0, 0], [.062, 0], [.076, .024], [.072, h * .62], [.034, h * .76], [.034, h]], 9), [x, y + .03, zz]), ['#d65279', '#69baaf', '#a881dc', '#e89255'][(row + column) % 4]],
          [at(cyl(.036, .037, .04, 8), [x, y + h + .038, zz]), BRASS],
          [at(cyl(.076, .076, .05, 9), [x, y + h * .42, zz]), CREAM],
        ];
      }).flat(),
    ])),
    // A coat stand by the door, with the Professor's hat on it.
    [at(cyl(.03, .03, 1.8, 8), [1.5, .9, 2.9]), DARK_WOOD], [at(cyl(.24, .26, .05, 12), [1.5, .03, 2.9]), DARK_WOOD], [at(cyl(.18, .18, .02, 14), [1.5, 1.82, 2.9]), INK], [at(cyl(.11, .12, .2, 14), [1.5, 1.93, 2.9]), INK], [at(cyl(.115, .125, .04, 14), [1.5, 1.86, 2.9]), CORAL],
    // Lamps on cords.
    ...([[-1.7, -.5], [1.7, -.5], [0, 1.6]] as const).flatMap(([x, zz]): Part[] => [[at(cyl(.008, .008, 1, 5), [x, 3.4, zz]), INK], [at(cone(.26, .2, 14), [x, 2.92, zz]), '#2f6f6a'], [at(ball(.07, 8), [x, 2.82, zz]), '#fff0b8']]),
    // A tool wall's worth of shapes: a spanner, a saw, a ladder, leaning by the barrels.
    [at(box(.06, 1.9, .04), [-3.0, .95, .4], [0, 0, .12]), WOOD], [at(box(.06, 1.9, .04), [-2.6, .95, .4], [0, 0, .12]), WOOD], ...Array.from({ length: 5 }, (_, i): Part => [at(box(.4, .04, .04), [-2.76 - i * .04, .35 + i * .33, .4]), WOOD]), [at(cyl(.03, .03, .7, 6), [2.2, .5, .6], [0, 0, .5]), STEEL],
  ];
}

export type Shop = ReturnType<typeof buildShop>;
export function buildShop(scope: ResourceScope, parent: Object3D, shared: MeshLambertMaterial) {
  const group = new Group(), backdrop = new Group(), own = <G extends BufferGeometry>(geometry: G) => scope.own(geometry);
  parent.add(group); scope.defer(() => group.removeFromParent());
  group.add(new Mesh(own(merge(machineParts())), shared), new Mesh(own(merge(benchParts())), shared));
  // The mouth: a screen that says what to do and how long is left. It is in the world, so every screen reads the same thing.
  const sign = new XrPanel(.92, .32, { overlay: false }); sign.mesh.position.set(...SIGN); group.add(sign.mesh); scope.defer(() => sign.dispose());
  // Eyes: pupils that follow, lids that say what the machine thinks of you.
  const pupils = new Mesh(own(merge(EYES.flatMap(([x, y, z]): Part[] => [[at(cyl(.07, .07, .02, 16), [x, y, z + .03], [PI / 2, 0, 0]), INK], [at(cyl(.022, .022, .022, 8), [x + .025, y + .025, z + .034], [PI / 2, 0, 0]), CREAM]]))), shared);
  const lids = new Mesh(own(merge(EYES.map(([x, y, z]): Part => [at(box(.4, .34, .05), [x, y + .34, z + .05]), BRASS]))), shared), brows = EYES.map(([x, y, z], i) => { const brow = new Mesh(own(merge([[box(.4, .05, .06), DARK_BRASS]])), shared); brow.position.set(x, y + .24, z + .06); brow.userData.side = i ? 1 : -1; return brow; });
  const cogs = ([[-.98, 1.25, MACHINE_Z + .62, .3, 9, BRASS], [.98, 1.05, MACHINE_Z + .62, .24, 8, STEEL], [.72, 1.46, MACHINE_Z + .7, .16, 7, BRASS]] as const).map(([x, y, z, r, teeth, paint], i) => { const mesh = new Mesh(own(merge(cog(r, teeth, paint))), shared); mesh.position.set(x, y, z); mesh.userData.speed = (i % 2 ? -1 : 1) * .3 / r; return mesh; });
  group.add(pupils, lids, ...brows, ...cogs);
  // Bulbs over the mouth. One instanced mesh; each bulb is coloured by the pattern of the moment.
  const BULBS = 9, bulbs = scope.own(new InstancedMesh(own(new SphereGeometry(.034, 10, 8)), scope.own(new MeshBasicMaterial({ toneMapped: false })), BULBS)), dummy = new Object3D(), bulbColor = new Color();
  for (let i = 0; i < BULBS; i++) { dummy.position.set((i - (BULBS - 1) / 2) * .115, SIGN[1] + .2, SIGN[2] + .05); dummy.updateMatrix(); bulbs.setMatrixAt(i, dummy.matrix); bulbs.setColorAt(i, bulbColor.set(SUN)); } group.add(bulbs);
  // The fuse: a bright strip along the front of the bench that burns down with the clock, for a wearer looking at the things and not the screen.
  const SEG = 48, fuseColor = scope.own(new MeshBasicMaterial({ color: LIME, toneMapped: false, side: DoubleSide })), fuse = new Mesh(own(strip(BENCH.inner - .034, BENCH.inner - .006, SPAN - .04, -SPAN + .04, SEG, BENCH.top - .01)), fuseColor);
  fuse.visible = false; group.add(fuse);

  // The workshop: floorboards, a brick wall all the way round with its windows, posters and shelves painted on, lamps and clutter.
  const floor = new Mesh(own(new CircleGeometry(4.2, 40).rotateX(-PI / 2)), scope.own(new MeshLambertMaterial({ map: scope.own(boards()) })));
  // Software WebGL draws rubbish for a triangle with a corner exactly under a level camera: keep the fan's centre off the wearer's spot.
  floor.position.set(.013, 0, .009);
  const paper = scope.own(wallpaper()); paper.wrapS = RepeatWrapping; paper.repeat.x = -1;
  const wall = new Mesh(own(new CylinderGeometry(4, 4, 3.9, 48, 1, true)), scope.own(new MeshLambertMaterial({ map: paper, side: BackSide }))); wall.position.y = 1.95;
  backdrop.add(floor, wall, new Mesh(own(merge(clutter())), shared)); group.add(backdrop); showOnlyTo(backdrop, 'backdrop');
  const sky = new HemisphereLight('#fff0d6', '#6557aa', 1.32), sun = new DirectionalLight('#fff2d6', 2.12), rim = new DirectionalLight('#c1f3ff', 1.12);
  sun.position.set(2.4, 4, 1.55); sun.target.position.set(0, 1.1, -1.1);
  // Cool edge on the bench, soft fill on the inventor's face when we cut to the reaction.
  rim.position.set(-1.6, 2.9, -3.4); rim.target.position.set(0, 1.3, -.35);
  group.add(sky, sun, sun.target, rim, rim.target);

  const warm = new Color('#fff0d6'), red = new Color('#ff8a7a'), green = new Color('#d8ffc4'), want = new Vector3(), eye = new Vector3(), tones = { off: new Color('#4a3a2a'), sun: new Color(SUN), lime: new Color(LIME), coral: new Color(CORAL), cream: new Color(CREAM) };
  let lid = 0, tilt = 0, spin = 0, flash = 0, px = 0, py = 0;
  return {
    group, sign, background: new Color('#10132c'),
    /**
     * Every frame. `look` is where the eyes look (stage space); `fuse` how much of the clock is left (0–1), or null to hide it.
     */
    update(mood: Mood, look: Vector3, fuseLeft: number | null, seconds: number, dt: number) {
      const k = ease(dt, .12), lidWant = mood === 'gloat' ? .5 : mood === 'think' ? .22 : mood === 'alarm' ? -.02 : mood === 'happy' ? .12 : .06, tiltWant = mood === 'gloat' ? -.34 : mood === 'happy' ? .3 : mood === 'alarm' ? .22 : 0;
      lid += (lidWant - lid) * k; tilt += (tiltWant - tilt) * k; lids.position.y = -lid * .34 * (1 + (Math.sin(seconds * .7) > .985 ? 1.6 : 0)) - (mood === 'gloat' ? Math.abs(Math.sin(seconds * 14)) * .012 : 0);
      for (const brow of brows) { brow.rotation.z = tilt * brow.userData.side; brow.position.y = EYES[0][1] + .24 - lid * .2 + (mood === 'happy' ? .03 : 0); }
      // Pupils slide inside their dials toward whatever the machine is watching.
      eye.set(0, EYES[0][1], EYES[0][2]); want.copy(look).sub(eye); const far = Math.max(.3, want.length()), ax = clamp(want.x / far * .16, -.075, .075), ay = clamp(want.y / far * .16, -.075, .075);
      px += (ax - px) * ease(dt, .08); py += (ay - py) * ease(dt, .08); pupils.position.set(px + (mood === 'alarm' ? Math.sin(seconds * 40) * .006 : 0), py, 0); pupils.scale.setScalar(1);
      spin += dt * (mood === 'idle' ? .5 : mood === 'think' ? 1.4 : mood === 'alarm' ? 6 : 3); for (const mesh of cogs) mesh.rotation.z = spin * mesh.userData.speed;
      // Bulbs: a lazy chase when idle, a green chase on success and a steady red on failure.
      for (let i = 0; i < BULBS; i++) {
        const tone = mood === 'happy' ? (Math.floor(seconds * 3) + i) % 2 ? tones.lime : tones.cream : mood === 'gloat' || mood === 'alarm' ? tones.coral : (Math.floor(seconds * (mood === 'think' ? 5 : 1.6)) + i) % 3 ? tones.off : tones.sun;
        bulbs.setColorAt(i, tone);
      }
      bulbs.instanceColor!.needsUpdate = true;
      flash = mood === 'gloat' || mood === 'alarm' ? Math.min(1, flash + dt * 4) : Math.max(0, flash - dt * 2); sky.color.copy(warm).lerp(mood === 'happy' ? green : red, mood === 'happy' ? .5 : flash * .45);
      fuse.visible = fuseLeft !== null;
      if (fuseLeft !== null) { const left = clamp(fuseLeft), low = left < .34; fuse.geometry.setDrawRange(0, Math.max(1, Math.round(SEG * left)) * 6); fuseColor.color.set(low ? CORAL : left < .6 ? SUN : LIME);  }
    },
  };
}
