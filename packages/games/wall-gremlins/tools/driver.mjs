/**
 * A scripted wearer and scripted gremlins for Wall Gremlins, used by the QA flow and the demo recorder. They play through
 * the real controls: the wearer turns the stand-in headset's head toward a wisp, a gremlin or a trap and pinches; a gremlin
 * drags a trap from its tray onto a ring, taps a vent on its plan, pulls a lever, holds its steering pad.
 * Plain JavaScript on purpose (no imports from src): it reads the peek the scene exposes as `window.__wallGremlins`.
 */
const wait = ms => () => new Promise(done => setTimeout(done, ms)), shortest = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const yawOf = q => { const x = q[0], y = q[1], z = q[2], w = q[3]; return Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x)); };
/** The latest public view, from the TV page or the headset page. */
export const readView = page => page.evaluate(() => window.__wallGremlins?.view ?? null);
/** The house on show, as plain data: hop spots, vents (each with the machine its lever works, or -1), plan rectangle, furniture spots, rooms and machines. */
export const readHouse = page => page.evaluate(() => { const house = window.__wallGremlins?.house; return house ? { id: house.id, name: house.name, index: house.index, nodes: house.nodes, vents: house.vents.map((vent, at) => ({ ...vent, machine: house.machineAt(at) })), plan: house.plan, props: house.propSpots, exit: house.exit, start: house.start, rooms: house.rooms.map(room => ({ id: room.id, name: room.name, y: room.y, h: room.h })), machines: house.machines.map(machine => ({ id: machine.id, name: machine.name, kind: machine.kind, rooms: machine.rooms, clear: !!machine.clear })) } : null; });
/** Where an in-world button is, by name (a charm's id, gentle, tune, again, minus, plus, last, next, calibrate, done), or null while it is not shown. */
export const buttonAt = (page, name) => page.evaluate(wanted => { const at = window.__wallGremlins?.buttons?.()[wanted]; return at ? { x: at[0], y: at[1], z: at[2] } : null; }, name);
/** Point the stand-in's hand at a point in the house without turning the head, the way a person points at a button. False when it is not in front of them. */
export const aimAt = (page, point) => page.evaluate(p => {
  const input = window.__partyXrHeadset?.input, standIn = window.__partyXrStandIn, canvas = document.querySelector('canvas'); if (!input || !standIn || !canvas) return false;
  // Into the head's own frame: the offset turned by the conjugate of the head's rotation.
  const [qx, qy, qz, qw] = input.head.q, v = [p.x - input.head.p[0], p.y - input.head.p[1], p.z - input.head.p[2]], ux = -qx, uy = -qy, uz = -qz;
  const tx = 2 * (uy * v[2] - uz * v[1]), ty = 2 * (uz * v[0] - ux * v[2]), tz = 2 * (ux * v[1] - uy * v[0]), x = v[0] + qw * tx + uy * tz - uz * ty, y = v[1] + qw * ty + uz * tx - ux * tz, z = v[2] + qw * tz + ux * ty - uy * tx;
  if (z > -.05) return false;
  const tan = Math.tan(70 * Math.PI / 360); standIn.aim(x / -z / (tan * canvas.clientWidth / canvas.clientHeight), y / -z / tan); return true;
}, point);
/** Point at an in-world button by name and pinch it; the hand then drops out of sight. False while the button is not shown. */
export async function pinchButton(page, name, { pause = wait(50) } = {}) {
  const at = await buttonAt(page, name); if (!at || !await aimAt(page, at)) return false;
  await pause(); await pause(); await page.evaluate(() => window.__partyXrStandIn.tap()); await pause(); await pause(); await page.evaluate(() => window.__partyXrStandIn.aim(null)); return true;
}
/** The wearer's shortest way to a hop spot, both ends included. */
export const pathTo = (page, to) => page.evaluate(goal => { const peek = window.__wallGremlins, view = peek?.view; return view ? peek.route(view.wearer.node, goal) : null; }, to);
/** The wearer's next blink toward `goal` (default: the nearest cog, then the Great Door): the farthest wisp along the way. */
export const nextHop = (page, goal = null, single = false) => page.evaluate(([wanted, one]) => {
  const peek = window.__wallGremlins, view = peek?.view; if (!view || (view.turn.phase !== 'live' && view.turn.phase !== 'ready') || view.openAt) return null;
  const here = view.wearer.node, target = wanted ?? (view.cogs.length ? [...view.cogs].sort((a, b) => peek.route(here, a).length - peek.route(here, b).length)[0] : peek.house.exit), path = peek.route(here, target), reach = peek.hops(here);
  return !path || path.length < 2 ? null : !one && path[2] !== undefined && reach.includes(path[2]) ? path[2] : path[1];
}, [goal, single]);
/**
 * Turn the stand-in's head to look at a point in the house, over `steps` small eased looks with `pause` between them (so a
 * recorder can capture the turn and the flinch meter sees a person, not a snap). Resolves false if there is no stand-in.
 */
export async function lookAt(page, point, { pause = wait(50), steps = 10 } = {}) {
  const state = await page.evaluate(() => { const peek = window.__partyXrHeadset, standIn = window.__partyXrStandIn; return peek?.input && standIn ? { q: peek.input.head.q, p: peek.input.head.p, yaw: standIn.yaw, pitch: standIn.pitch } : null; });
  if (!state) return false;
  const dx = point.x - state.p[0], dy = point.y - state.p[1], dz = point.z - state.p[2], rigYaw = yawOf(state.q) - state.yaw;
  const turn = shortest(Math.atan2(-dx, -dz) - rigYaw - state.yaw), pitch = Math.atan2(dy, Math.max(.3, Math.hypot(dx, dz)));
  for (let i = 1; i <= steps; i++) { const t = i / steps, eased = t * t * (3 - 2 * t); await page.evaluate(([yaw, tilt]) => { window.__partyXrStandIn.aim(null); window.__partyXrStandIn.look(yaw, tilt); }, [state.yaw + turn * eased, state.pitch + (pitch - state.pitch) * eased]); await pause(); }
  return true;
}
/** Look at a point and pinch: `settle` pauses hold the head still first, as a person does. */
export async function pinchAt(page, point, { pause = wait(50), steps = 10, settle = 2 } = {}) {
  if (!await lookAt(page, point, { pause, steps })) return false;
  for (let i = 0; i < settle; i++) await pause();
  await page.evaluate(() => window.__partyXrStandIn.tap()); await pause(); return true;
}
/** Blink to a hop spot through the real controls. */
export async function hopTo(page, node, options) { const house = await readHouse(page), spot = house?.nodes[node]; return !!spot && pinchAt(page, { x: spot.x, y: spot.y + 1.05, z: spot.z }, options); }
/** One blink toward `goal` (default: what the wearer needs next). Returns the spot, or null when there is nothing to do. */
export async function wearerMove(page, { goal = null, ...options } = {}) { const node = await nextHop(page, goal); if (node === null) return null; await hopTo(page, node, options); return node; }
/** Where things are, for the glove: the lesson's straw gremlin, a gremlin's grille, a trap's furniture or a fake cog, a clatterbug. */
export async function targetOf(page, what) {
  const view = await readView(page), house = await readHouse(page); if (!view || !house) return null;
  if (what.lesson) { const vent = view.lesson && house.vents[view.lesson.vent]; return vent ? { x: vent.x + vent.nx * .2, y: vent.y, z: vent.z + vent.nz * .2 } : null; }
  if (what.gremlin) { const gremlin = view.gremlins.find(item => item.id === what.gremlin || item.name === what.gremlin), vent = gremlin && house.vents[gremlin.vent]; return vent ? { x: vent.x + vent.nx * .1, y: vent.y, z: vent.z + vent.nz * .1 } : null; }
  if (what.trap !== undefined) { const trap = view.traps.find(item => item.id === what.trap || item.node === what.trap); if (!trap) return null; const spot = house.nodes[trap.node], prop = house.props[trap.node], room = house.rooms.find(item => item.id === spot.room); return trap.kind === 'decoy' ? { x: spot.x, y: spot.y + 1.25, z: spot.z } : { x: prop[0], y: trap.boo === 'spider' ? room.y + room.h - .25 : room.y + .5, z: prop[1] }; }
  if (what.bug) { const bug = view.bugs[0]; return bug ? { x: bug.x, y: bug.y + .2, z: bug.z } : null; }
  return null;
}
/** A startle on the stand-in: the head tips back and the body recoils for a fifth of a second, then settles. `size` 1 is a real jump. */
export async function flinch(page, { pause = wait(34), size = 1 } = {}) {
  const start = await page.evaluate(() => ({ yaw: window.__partyXrStandIn.yaw, pitch: window.__partyXrStandIn.pitch, at: [...window.__partyXrStandIn.position] }));
  const pose = (tilt, back) => page.evaluate(([yaw, pitch, x, y, z]) => { window.__partyXrStandIn.look(yaw, pitch); window.__partyXrStandIn.lean(x, y, z); }, [start.yaw, start.pitch + tilt * size, start.at[0], start.at[1] + back * .3 * size, start.at[2] + back * size]);
  for (const [tilt, back] of [[.12, .02], [.26, .045], [.4, .07], [.5, .09], [.54, .1], [.5, .1], [.4, .09], [.28, .07], [.16, .05], [.07, .025], [0, 0]]) { await pose(tilt, back); await pause(); }
}
/**
 * A person's head on the stand-in, for filming: it turns toward what it is told to look at the way a neck does (a damped
 * spring, never a snap), never holds perfectly still, and can be startled. Call `tick(dt)` once before every frame.
 */
export function createHead(page) {
  const head = { yaw: 0, pitch: 0, vy: 0, vp: 0, ty: 0, tp: 0, t: 0, joltAt: -9, jolt: 0, quick: .2 };
  const damp = (key, speed, target, time, dt) => { const omega = 2 / time, x = omega * dt, decay = 1 / (1 + x + .48 * x * x + .235 * x * x * x), change = head[key] - target, temp = (head[speed] + omega * change) * dt; head[speed] = (head[speed] - omega * temp) * decay; head[key] = target + (change + temp) * decay; };
  return {
    /** Start from wherever the stand-in is looking now. */
    async sync() { const now = await page.evaluate(() => ({ yaw: window.__partyXrStandIn.yaw, pitch: window.__partyXrStandIn.pitch })); head.yaw = head.ty = now.yaw; head.pitch = head.tp = now.pitch; head.vy = head.vp = 0; },
    /** Turn to look at a point in the house; `time` is roughly how long the turn takes to settle, in seconds; `lowest` stops the chin short of the chest. */
    async toward(point, time = .2, lowest = -1.2) {
      const state = await page.evaluate(() => { const peek = window.__partyXrHeadset, standIn = window.__partyXrStandIn; return peek?.input && standIn ? { q: peek.input.head.q, p: peek.input.head.p, yaw: standIn.yaw } : null; }); if (!state) return false;
      const dx = point.x - state.p[0], dy = point.y - state.p[1], dz = point.z - state.p[2], rigYaw = yawOf(state.q) - state.yaw;
      head.ty = head.yaw + shortest(Math.atan2(-dx, -dz) - rigYaw - head.yaw); head.tp = Math.max(lowest, Math.atan2(dy, Math.max(.3, Math.hypot(dx, dz)))); head.quick = time; return true;
    },
    /** Glance away from where it is aimed now, by radians (yaw positive is left, pitch positive is up). */
    glance(yaw, pitch = 0, time = .3) { head.ty += yaw; head.tp = Math.max(-1.2, Math.min(1.2, head.tp + pitch)); head.quick = time; },
    /** A startle: the head snaps back and the body recoils, then settles over half a second. `size` 1 is a real jump. */
    startle(size = 1) { head.joltAt = head.t; head.jolt = size; },
    /** How far the head still has to turn, in radians. */
    get off() { return Math.hypot(head.ty - head.yaw, head.tp - head.pitch); },
    async tick(dt) {
      head.t += dt; damp('yaw', 'vy', head.ty, head.quick, dt); damp('pitch', 'vp', head.tp, head.quick, dt);
      const t = head.t, since = t - head.joltAt, jolt = since < 0 || since > 1.2 ? 0 : head.jolt * (since < .09 ? since / .09 : Math.exp(-(since - .09) / .16));
      await page.evaluate(([yaw, pitch, x, y, z]) => { const standIn = window.__partyXrStandIn; if (!standIn) return; standIn.aim(null); standIn.look(yaw, pitch); standIn.lean(x, y, z); },
        [head.yaw + .013 * Math.sin(t * .83) + .006 * Math.sin(t * 2.1 + 1), head.pitch + .008 * Math.sin(t * 1.17 + 2) + .5 * jolt, .018 * Math.sin(t * .61), 1.6 + .007 * Math.sin(t * 1.7) + .03 * jolt, .012 * Math.sin(t * .47 + 1) + .1 * jolt]);
    },
  };
}
/** Where a point of the house is on a phone's plan, in page pixels. */
async function onPlan(phone, house, x, z) { const box = await phone.locator('.wg-phone-plan').boundingBox(); return box && { x: box.x + (x - house.plan.x0) / (house.plan.x1 - house.plan.x0) * box.width, y: box.y + (z - house.plan.z0) / (house.plan.z1 - house.plan.z0) * box.height }; }
/** Tap a vent on a gremlin's plan: it runs there through the ducts. */
export async function runTo(phone, house, vent) { const item = house.vents[vent], at = await onPlan(phone, house, item.x - item.nx * .25, item.z - item.nz * .25); if (!at) return false; await phone.mouse.click(at.x, at.y); return true; }
/** Drag a trap from the tray onto the ring over a hop spot, in `steps` moves with `pause` between them. `kind` is boo, goo or decoy. */
export async function dragTrap(phone, kind, node, { pause = wait(40), steps = 8 } = {}) {
  const from = await phone.locator(`.wg-token[data-kind=${kind}]`).boundingBox(), to = await phone.locator(`.wg-rings [data-node="${node}"]`).boundingBox(); if (!from || !to) return false;
  const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 }, b = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  await phone.mouse.move(a.x, a.y); await phone.mouse.down(); await pause();
  for (let i = 1; i <= steps; i++) { const t = i / steps, eased = t * t * (3 - 2 * t); await phone.mouse.move(a.x + (b.x - a.x) * eased, a.y + (b.y - a.y) * eased - Math.sin(t * Math.PI) * 30); await pause(); }
  await phone.mouse.up(); await pause(); return true;
}
/** Tap a trap, then tap a ring: the other way to place one. */
export async function tapTrap(phone, kind, node) { await phone.locator(`.wg-token[data-kind=${kind}]`).click(); await phone.locator(`.wg-rings [data-node="${node}"]`).click(); }
/** Pull one of the things under the tray: lever, pounce, snatch, dark, bug or rattle. */
export async function pull(phone, kind) { const box = await phone.locator(`.wg-pull[data-kind=${kind}]`).boundingBox(); if (!box) return false; await phone.mouse.click(box.x + box.width / 2, box.y + box.height / 2); return true; }
/** Hold the steering pad at (x, y), each −1…1 (y negative is forward), until `release` is called. */
export async function steer(phone, x, y) { const box = await phone.locator('.kp-steer-pad').boundingBox(); if (!box) return null; const cx = box.x + box.width / 2, cy = box.y + box.height / 2, r = (Math.min(box.width, box.height) - 56) / 2; await phone.mouse.move(cx, cy); await phone.mouse.down(); await phone.mouse.move(cx + x * r, cy + y * r); return { to: (nx, ny) => phone.mouse.move(cx + nx * r, cy + ny * r), release: () => phone.mouse.up() }; }
/** A free hop spot in the room a gremlin's vent looks into, nearest the wearer's way if it can be. */
export async function spotFor(page, name, { avoidCogs = false } = {}) {
  const view = await readView(page), house = await readHouse(page), gremlin = view?.gremlins.find(item => item.name === name || item.id === name); if (!gremlin || !house) return null;
  const room = house.vents[gremlin.vent].room, path = (await page.evaluate(() => { const peek = window.__wallGremlins, view = peek.view, here = view.wearer.node, goal = view.cogs.length ? [...view.cogs].sort((a, b) => peek.route(here, a).length - peek.route(here, b).length)[0] : peek.house.exit; return peek.route(here, goal); })) ?? [];
  const free = index => house.nodes[index].room === room && index !== view.wearer.node && index !== house.exit && !view.traps.some(trap => trap.node === index) && !(avoidCogs && view.cogs.includes(index));
  return path.slice(1).find(free) ?? house.nodes.map((_, index) => index).find(free) ?? null;
}
