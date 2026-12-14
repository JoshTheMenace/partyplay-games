/**
 * A hider's third-person view: their own mouse in the 3D house from a camera above and behind it, with the seeker looming
 * over the house as the giant they are. Loaded lazily, and only by a phone that is hiding; the map stands in while it loads
 * and for good where WebGL is missing. Budget for a mid-range phone: a house is three draw calls and under 28,000 triangles,
 * everything that moves is instanced (thirty-odd draw calls in the fullest room), no shadows, pixel ratio capped at 1.5
 * (1 on low, which a phone that cannot keep up drops to by itself), drawn 30 times a second.
 */
import { useEffect, useRef } from 'react';
import { xrQuality } from '../../../party-xr/src/quality';
import { CanvasTexture, Color, ConeGeometry, LinearFilter, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector2, Vector3, type WebGLRenderer } from 'three';
import { ResourceScope } from '../../../party-runtime/src/index';
import { mountThreeScene } from '../../../party-3d/src/index';
import { unpackPose } from '../../../party-xr/src/pose';
import { HOUSES } from './houses';
import { HX, HZ, RULES, SCALE, gazeOf, readCrumbs, readMice, readProps, readTune, type Own, type View } from './model';
import { buildHouse } from './house';
import { buildGiant } from './giant';
import { DUSK, nightStage } from './night';
import type { Shade } from './map';

/** `props`: the last props this phone was sent (they come about once a second). */
export type Feed = { view: View; own: Own; props: readonly number[]; path: [number, number][]; nowMs: number };
declare global { interface Window { __teapotTiptoeCamera?: { readonly yaw: number; readonly pitch: number; readonly awe: number; readonly giant: [number, number] | null; readonly frames: number } } }
const RAD = Math.PI / 180, clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

/** `yaw` is shared with the controller, which turns the stick by it: the camera looks along (−sin yaw, −cos yaw), so yaw 0 has north up. */
export default function Third({ feed, yaw, pitch, stick, shade, onFail }: { feed(): Feed; yaw: { current: number }; pitch: { current: number }; stick: { readonly current: { x: number; y: number } }; shade: Shade; onFail(): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const scope = new ResourceScope(new AbortController().signal), scene = new Scene(), camera = new PerspectiveCamera(50, 1, .03, 60), house = buildHouse(scope, { cut: true }), giant = buildGiant(scope), cell = .08;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let low = xrQuality() === 'low';
    scene.background = new Color(DUSK); scene.add(house.group, giant.group, nightStage(scope, true));
    // The floor the seeker cannot see, laid over the house as a soft shadow: where it is safe to run.
    const shadeTexture = scope.own(new CanvasTexture(shade.canvas)); shadeTexture.magFilter = shadeTexture.minFilter = LinearFilter; shadeTexture.generateMipmaps = false;
    const shadow = new Mesh(scope.own(new PlaneGeometry(shade.nx * cell, shade.nz * cell).rotateX(-Math.PI / 2).translate(-HX + shade.nx * cell / 2, .004, -HZ + shade.nz * cell / 2)), scope.own(new MeshBasicMaterial({ map: shadeTexture, transparent: true, depthWrite: false, toneMapped: false })));
    // An arrow over this player's own mouse, so it is never lost among the others.
    const marker = new Mesh(scope.own(new ConeGeometry(.018, .035, 4).rotateX(Math.PI)), scope.own(new MeshBasicMaterial({ color: '#ffe56f', toneMapped: false, depthTest: false, transparent: true, depthWrite: false })));
    marker.renderOrder = 8; shadow.visible = false; shadow.renderOrder = 2; scene.add(shadow, marker);
    // The camera: the player turns and tilts it with a drag; under the gaze it drops low behind the mouse and looks up at the giant.
    let awe = 0, wide = 50, next = 0, draw = true, elapsed = 0, frames = 0, drewAt = 0, slow = 0, tune = readTune(undefined), rev = -1, drag: { id: number; x: number; y: number } | null = null, renderer: WebGLRenderer | null = null, onScreen: [number, number] | null = null;
    const target = new Vector3(), look = new Vector3(), at = new Vector3(), size = new Vector2(), puffs: { x: number; z: number; born: number }[] = [], last = { x: 0, z: 0, far: 0, slot: -1 };
    const element = canvas.current!;
    scope.listen(element, 'pointerdown', event => { if (drag || (event as PointerEvent).button) return; drag = { id: (event as PointerEvent).pointerId, x: (event as PointerEvent).clientX, y: (event as PointerEvent).clientY }; element.setPointerCapture(drag.id); });
    scope.listen(element, 'pointermove', raw => { const event = raw as PointerEvent; if (drag?.id !== event.pointerId) return; yaw.current -= (event.clientX - drag.x) * .008; pitch.current = clamp(pitch.current + (event.clientY - drag.y) * .006, 8 * RAD, 49 * RAD); drag.x = event.clientX; drag.y = event.clientY; });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) scope.listen(element, type, event => { if (drag?.id === (event as PointerEvent).pointerId) drag = null; });
    const peek = { get yaw() { return yaw.current; }, get pitch() { return pitch.current; }, get awe() { return awe; }, get giant() { return onScreen; }, get frames() { return frames; } };
    window.__teapotTiptoeCamera = peek; scope.defer(() => { if (window.__teapotTiptoeCamera === peek) delete window.__teapotTiptoeCamera; });
    mountThreeScene(element, {
      signal: scope.signal, scene, camera, quality: low ? 'low' : 'balanced',
      configure(made) { renderer = made; },
      resize(aspect) {
        next = 0;
        // A phone's own pixel ratio is often 3: a third-person view of a dollhouse does not need it.
        if (renderer) { const box = element.getBoundingClientRect(); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1 : 1.5)); renderer.setSize(box.width, box.height, false); }
        // A tall phone sees as much to either side as a wide one does.
        wide = clamp(2 * Math.atan(Math.tan(27 * RAD) * Math.max(1, 1.08 / aspect)) / RAD, 54, 68); camera.aspect = aspect; camera.updateProjectionMatrix();
      },
      frame(nowMs, dt) {
        // A phone that cannot keep up draws fewer pixels, not fewer frames: two seconds under twenty frames a second and it drops to the low setting by itself.
        const gap = nowMs - drewAt; drewAt = nowMs; slow = gap > 50 && gap < 1000 ? slow + gap : 0;
        if (!low && slow > 2000 && renderer) { low = true; const box = element.getBoundingClientRect(); renderer.setPixelRatio(1); renderer.setSize(box.width, box.height, false); }
        // Gate simulation and rendering together. Carry elapsed time so the camera still follows at the same speed.
        elapsed = Math.min(.1, elapsed + dt);
        draw = nowMs >= next - 1;
        if (!draw) return;
        next = (nowMs - next > 1000 / 30 ? nowMs : next) + 1000 / 30;
        dt = elapsed; elapsed = 0;
        const { view, own, props, path } = feed(), me = own.me, mice = readMice(own.mice), mine = mice.find(mouse => mouse.slot === me?.slot), colors: string[] = [], hunt = view.sub === 'hunt' && view.phase === 'live', h = HOUSES[view.house] ?? HOUSES[0];
        view.cast.forEach((person, i) => { const slot = view.tally[i * 4 + 3] ?? -1; if (slot >= 0) colors[slot] = person.color; });
        if (view.rev !== rev) { rev = view.rev; tune = readTune(view.tune); }
        const gaze = gazeOf(tune); house.show(h.index); house.light({ torch: view.rule === 1 });
        const pose = hunt && view.pose ? unpackPose(view.pose) : null, worn = pose?.worn ? pose : null, wearer = view.cast.find(person => person.id === view.wearer);
        // Dust behind this player's own mouse when it runs flat out: the same trail the seeker is shown, where they can see it.
        const moved = mine && me && last.slot === me.slot ? Math.hypot(mine.x - last.x, mine.z - last.z) : 0;
        if (mine && me && last.slot === me.slot) { last.far = me.dusty && hunt ? last.far + moved : 0; if (last.far >= RULES.dustGap) { last.far = 0; puffs.push({ x: last.x, z: last.z, born: nowMs }); } }
        if (mine && me) Object.assign(last, { x: mine.x, z: mine.z, slot: me.slot }); while (puffs.length && nowMs - puffs[0].born > RULES.dustMs) puffs.shift();
        // A mouse still in the game is shown the pads of the gadgets it has yet to set off, and the holes while it carries a crumb.
        house.draw({ props: readProps(props), mice, crumbs: readCrumbs(own.crumbs), dust: puffs.map(puff => ({ x: puff.x, z: puff.z, age: (nowMs - puff.born) / 1000 })), colors, me: me?.slot, rings: true, quake: view.quake, path, done: me && !me.caught ? view.sub === 'hide' ? me.scouted : me.done : undefined, carrying: !!me && me.carry > 0 && !me.caught }, nowMs, dt);
        house.effects(view.fx, colors, nowMs); house.gaze(worn?.head ?? null, gaze, .44);
        const watched = !!me && me.watch === 3 && !me.caught, stared = watched && !me.exposed && !!worn && !reduced.matches;
        giant.show(worn, view.scale / 1000 || SCALE.start, wearer?.color ?? '#ffd24a', dt, watched, 1.4, gaze);
        shadow.visible = !!worn; if (worn && shade.step(h, worn.head, 14)) shadeTexture.needsUpdate = true;
        // Follow the mouse as it is drawn (smoothed), from above and behind.
        const where = me ? house.where(me.slot) : null; if (where) {
          at.set(where.x, .042, where.z);
          target.lerp(at, frames && at.distanceToSquared(target) < .25 ? 1 - Math.exp(-dt / .085) : 1);
        }
        awe += ((stared ? 1 : 0) - awe) * (1 - Math.exp(-dt / .35));
        // Under the gaze with the stick let go, swing round to face the giant. (Never while the stick is held: the stick is relative to the camera.)
        if (stared && worn && !stick.current.x && !stick.current.y && !drag) { const want = Math.atan2(target.x - worn.head.p[0], target.z - worn.head.p[2]); yaw.current += Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) * (1 - Math.exp(-dt / .5)); }
        const tilt = pitch.current + (12 * RAD - pitch.current) * awe, back = .61 + .22 * awe, nod = clamp((26 * RAD - pitch.current) / (18 * RAD), 0, 1) * (1 - awe), lift = clamp((26 * RAD - tilt) / (18 * RAD), 0, 1);
        camera.position.set(target.x + Math.sin(yaw.current) * Math.cos(tilt) * back, target.y + Math.sin(tilt) * back + .02, target.z + Math.cos(yaw.current) * Math.cos(tilt) * back);
        // Looking down at the mouse from above; tilted low, up over the walls; under the gaze, up at the giant with the mouse still in the picture.
        const down = Math.atan2(camera.position.y - target.y - .064, Math.cos(tilt) * back), up = Math.atan2(giant.head.y - camera.position.y, Math.hypot(giant.head.x - camera.position.x, giant.head.z - camera.position.z));
        const rise = -down + nod * (down + 28 * RAD) + awe * (up + down) / 2, fov = clamp(wide + 22 * nod + awe * ((up + down) / RAD + 26 - wide), wide, 80);
        look.set(camera.position.x - Math.sin(yaw.current) * Math.cos(rise), camera.position.y + Math.sin(rise), camera.position.z - Math.cos(yaw.current) * Math.cos(rise)); camera.lookAt(look);
        if (Math.abs(camera.fov - fov) > .2) { camera.fov = fov; camera.updateProjectionMatrix(); }
        camera.updateMatrixWorld();
        // Whatever stands between the camera and the mouse is cut away around it; from down low, everything nearer than the mouse is.
        if (where) at.set(where.x, .042, where.z); else at.copy(target);
        marker.visible = !!where && !path.length; marker.position.set(at.x, .15 + Math.sin(nowMs / 220) * .009, at.z); marker.rotation.y = nowMs / 500;
        if (renderer) {
          renderer.getDrawingBufferSize(size);
          const depth = -look.copy(at).applyMatrix4(camera.matrixWorldInverse).z;
          at.project(camera);
          house.cut.at.value.set((at.x * .5 + .5) * size.x, (at.y * .5 + .5) * size.y, depth);
          house.cut.r.value = Math.max(.5 * size.x + .1 * size.y, size.y * (.218 + 1.1 * lift));
        }
        at.copy(giant.head).project(camera); onScreen = worn && at.z < 1 ? [at.x, at.y] : null; frames++;
      },
      render(made, drawScene, drawCamera) { if (draw) made.render(drawScene, drawCamera); },
      onReady() {}, onError: () => onFail(),
    });
    return () => scope.dispose();
  }, []);
  return <canvas ref={canvas} className="tt-view3d" aria-label="Your mouse in the house, from above and behind. Drag to turn the camera."/>;
}
