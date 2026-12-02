/** The top-down map: every gremlin's view of the maze on their phone, and the small map on the TV. Canvas 2D. */
import { useEffect, useRef } from 'react';
import { forward, unpackPose } from '../../../party-xr/src/index';
import { twistBlock, wallSegments } from './maze';
import { TUNING, type PlayKind, type View } from './model';
import { drawSymbol } from './symbols';

type Props = { view: View; nowMs: number; /** The gremlin looking, to mark their own traps. */ me?: string | null; picking?: PlayKind | null; hover?: [number, number] | null; onCell?(cx: number, cy: number): void; label: string; className?: string };
export function MazeMap({ view, nowMs, me, picking, hover, onCell, label, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, side = Math.max(120, Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2)));
    if (canvas.width !== side) canvas.width = canvas.height = side;
    const context = canvas.getContext('2d')!, { maze } = view, pad = side * .04, cell = (side - pad * 2) / maze.w, at = (c: number) => pad + c * cell;
    context.clearRect(0, 0, side, side); context.fillStyle = '#141a44'; context.beginPath(); context.roundRect(0, 0, side, side, side * .05); context.fill();
    for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) if ((x + y) % 2) { context.fillStyle = 'rgba(255,246,229,.035)'; context.fillRect(at(x), at(y), cell, cell); }
    // Where a trap may not go while the gremlin is choosing one: too close to the wearer.
    if (picking && picking !== 'dark' && picking !== 'twist') { context.fillStyle = 'rgba(255,87,72,.16)'; for (let y = 0; y < maze.h; y++) for (let x = 0; x < maze.w; x++) if (Math.max(Math.abs(x - view.wearer.cx), Math.abs(y - view.wearer.cy)) < TUNING.keepAway) context.fillRect(at(x), at(y), cell, cell); }
    if (picking === 'twist' && hover) { const block = twistBlock(maze, hover); context.fillStyle = 'rgba(181,138,255,.22)'; context.strokeStyle = '#b58aff'; context.lineWidth = cell * .06; context.setLineDash([cell * .2, cell * .12]); context.fillRect(at(block.bx), at(block.by), cell * block.size, cell * block.size); context.strokeRect(at(block.bx), at(block.by), cell * block.size, cell * block.size); context.setLineDash([]); }
    if (view.twist) { context.fillStyle = `rgba(181,138,255,${.35 * Math.max(0, 1 - (nowMs - view.twist.at) / TUNING.twistMs)})`; context.fillRect(at(view.twist.bx), at(view.twist.by), cell * view.twist.size, cell * view.twist.size); }
    const icon = (cx: number, cy: number, draw: (x: number, y: number, r: number) => void) => draw(at(cx) + cell / 2, at(cy) + cell / 2, cell * .34);
    // The way out and the key.
    icon(view.exit[0], view.exit[1], (x, y, r) => { context.fillStyle = '#78d955'; context.beginPath(); context.roundRect(x - r, y - r * 1.15, r * 2, r * 2.3, r * .35); context.fill(); drawSymbol(context, view.symbol, x - r * .7, y - r * .7, r * 1.4); });
    if (view.key) icon(view.key[0], view.key[1], (x, y, r) => { context.strokeStyle = '#ffd24a'; context.lineWidth = r * .34; context.lineCap = 'round'; context.beginPath(); context.arc(x - r * .45, y, r * .42, 0, Math.PI * 2); context.moveTo(x, y); context.lineTo(x + r, y); context.moveTo(x + r * .62, y); context.lineTo(x + r * .62, y + r * .45); context.stroke(); });
    for (const trap of view.traps) icon(trap.cx, trap.cy, (x, y, r) => {
      if (trap.kind === 'wall') { context.fillStyle = '#ff90ba'; context.fillRect(x - r, y - r, r * 2, r * 2); context.strokeStyle = '#05071a'; context.lineWidth = r * .12; context.beginPath(); for (let row = -1; row <= 1; row++) { context.moveTo(x - r, y + row * r * .66); context.lineTo(x + r, y + row * r * .66); } context.moveTo(x, y - r); context.lineTo(x, y - r * .66); context.moveTo(x - r * .5, y - r * .66); context.lineTo(x - r * .5, y); context.moveTo(x + r * .5, y); context.lineTo(x + r * .5, y + r * .66); context.stroke(); }
      if (trap.kind === 'slime') { context.fillStyle = '#78d955'; context.beginPath(); context.ellipse(x, y + r * .15, r, r * .7, 0, 0, Math.PI * 2); context.arc(x - r * .5, y - r * .35, r * .35, 0, Math.PI * 2); context.arc(x + r * .55, y - r * .2, r * .28, 0, Math.PI * 2); context.fill(); }
      if (trap.kind === 'scare') { context.fillStyle = '#b58aff'; context.beginPath(); context.roundRect(x - r * .85, y - r * .85, r * 1.7, r * 1.7, r * .3); context.fill(); context.fillStyle = '#05071a'; context.font = `900 ${r * 1.5}px Nunito, sans-serif`; context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText('!', x, y + r * .08); }
      if (trap.kind === 'decoy') { context.strokeStyle = '#ffa260'; context.lineWidth = r * .28; context.setLineDash([r * .5, r * .3]); context.beginPath(); context.roundRect(x - r * .8, y - r, r * 1.6, r * 2, r * .3); context.stroke(); context.setLineDash([]); drawSymbol(context, trap.symbol ?? 0, x - r * .55, y - r * .55, r * 1.1); }
      const owner = view.gremlins.find(gremlin => gremlin.id === trap.by); context.strokeStyle = owner?.color ?? '#fff6e5'; context.lineWidth = cell * (trap.by === me ? .09 : .04); context.beginPath(); context.arc(x, y, cell * .44, 0, Math.PI * 2); context.stroke();
    });
    context.strokeStyle = '#fff6e5'; context.lineWidth = Math.max(2, cell * .11); context.lineCap = 'round'; context.beginPath();
    for (const [x, y, horizontal] of wallSegments(maze)) { context.moveTo(at(x), at(y)); context.lineTo(at(x + (horizontal ? 1 : 0)), at(y + (horizontal ? 0 : 1))); }
    context.stroke();
    // The wearer: an arrow pointing where their head is turned.
    const glide = Math.min(1, (nowMs - view.wearer.hopAt) / 250), wx = at(view.wearer.fromX + (view.wearer.cx - view.wearer.fromX) * glide) + cell / 2, wy = at(view.wearer.fromY + (view.wearer.cy - view.wearer.fromY) * glide) + cell / 2;
    let heading = 0; if (view.pose) { try { const look = forward(unpackPose(view.pose).head.q); heading = Math.atan2(look[0], -look[2]); } catch { /* Keep the last drawn heading. */ } }
    context.save(); context.translate(wx, wy); context.rotate(heading); context.fillStyle = nowMs < view.wearer.slimedUntil ? '#78d955' : '#ffd24a'; context.strokeStyle = '#05071a'; context.lineWidth = cell * .07; context.lineJoin = 'round';
    context.beginPath(); context.moveTo(0, -cell * .4); context.lineTo(cell * .3, cell * .32); context.lineTo(0, cell * .16); context.lineTo(-cell * .3, cell * .32); context.closePath(); context.fill(); context.stroke(); context.restore();
    if (nowMs < view.darkUntil) { context.fillStyle = 'rgba(5,7,26,.5)'; context.beginPath(); context.roundRect(0, 0, side, side, side * .05); context.fill(); }
  });
  const pick = (event: React.PointerEvent<HTMLCanvasElement>, done: (cx: number, cy: number) => void) => {
    const box = event.currentTarget.getBoundingClientRect(), pad = box.width * .04, cell = (box.width - pad * 2) / view.maze.w, cx = Math.floor((event.clientX - box.left - pad) / cell), cy = Math.floor((event.clientY - box.top - pad) / cell);
    if (cx >= 0 && cy >= 0 && cx < view.maze.w && cy < view.maze.h) done(cx, cy);
  };
  return <canvas ref={ref} className={`wg-map ${className ?? ''}`} role={onCell ? 'button' : 'img'} aria-label={label} onPointerDown={onCell && (event => pick(event, onCell))}/>;
}
