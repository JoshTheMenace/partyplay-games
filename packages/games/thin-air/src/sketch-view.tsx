/** A turnable ink model. No second WebGL context, answer dictionary or extra network stream on the phone. */
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { ArcadeButton } from '../../../party-ui/src/index';
import { frameSketch, lines, LiveLine, type Line } from './sketch';
import { COLORS, type PublicView } from './types';
import { galleryProgress, nameOf, type finaleBeat } from './show';

function draw(ctx: CanvasRenderingContext2D, strokes: Line[], width: number, height: number, angle: number, progress: number) {
  ctx.clearRect(0, 0, width, height);
  const frame = frameSketch(strokes, width, height, angle);
  if (!frame) return;
  let left = Math.ceil(frame.count * progress);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const stroke of strokes) {
    if (left <= 0) break;
    const points = Math.min(left, stroke.pts.length);
    left -= points;
    if (!points) continue;
    const path = new Path2D();
    let z = 0;
    for (let i = 0; i < points; i++) {
      const [x, y, depth] = frame.project(stroke.pts[i]);
      z += depth;
      if (!i) path.moveTo(x, y);
      path.lineTo(x + .01, y);
    }
    const color = COLORS[stroke.c] ?? COLORS[0], radius = Math.max(2.6, height / 43) * (1 + z / points * .48);
    ctx.strokeStyle = color;
    ctx.globalAlpha = .12; ctx.lineWidth = radius * 2.7; ctx.stroke(path);
    ctx.globalAlpha = .29; ctx.lineWidth = radius * 1.65; ctx.stroke(path);
    ctx.globalAlpha = .96; ctx.lineWidth = radius; ctx.stroke(path);
    ctx.strokeStyle = '#fff6e5'; ctx.lineWidth = radius * .34; ctx.stroke(path);
  }
  ctx.globalAlpha = 1;
}

type Drawing = Pick<PublicView, 'rev' | 'ink' | 'pen'>;
/** A local file is offered only for already revealed, gallery-sized sketches. */
function saveCard(strokes: Line[], angle: number, word: string, artist: string) {
  const card = document.createElement('canvas');
  card.width = 1440; card.height = 1080;
  const ctx = card.getContext('2d');
  if (!ctx) return;
  const paper = ctx.createRadialGradient(720, 470, 0, 720, 470, 870);
  paper.addColorStop(0, '#243563'); paper.addColorStop(1, '#05071a');
  ctx.fillStyle = paper; ctx.fillRect(0, 0, card.width, card.height);
  ctx.fillStyle = '#8598e5';
  for (let i = 0; i < 110; i++) ctx.fillRect((i * 839) % 1440, (i * 719) % 1080, 2, 2);
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffdb69'; ctx.font = '44px "Lilita One", sans-serif';
  ctx.fillText('THIN AIR', 720, 92);
  ctx.fillStyle = '#fff6e5'; ctx.font = '84px "Lilita One", sans-serif'; ctx.fillText(word, 720, 946, 1300);
  ctx.font = 'bold 36px Nunito, sans-serif'; ctx.fillStyle = '#85e5ff'; ctx.fillText(`Drawn by ${artist}`, 720, 1018, 1200);
  // Draw on a transparent layer so the ink's clear operation leaves the night sky intact.
  const layer = document.createElement('canvas'); layer.width = 1320; layer.height = 740;
  draw(layer.getContext('2d')!, strokes, 1320, 740, angle, 1); ctx.drawImage(layer, 60, 110);
  const link = document.createElement('a');
  link.href = card.toDataURL(); link.download = 'thin-air.png'; link.click();
}

export function SketchView({ view, card }: { view: Drawing; card?: { word: string; artist: string; replay?: number } }) {
  const canvas = useRef<HTMLCanvasElement>(null), drag = useRef<{ id: number; x: number; angle: number } | null>(null);
  const [angle, setAngle] = useState(0), [manual, setProgress] = useState(1);
  const [startAt, play] = useState<number | null>(null);
  const progress = card?.replay ?? manual;
  const hold = card?.replay === undefined ? undefined : () => setProgress(progress);
  const control = useRef({ angle: 0, progress: 1 });
  useEffect(() => {
    if (startAt === null) return;
    let last = performance.now(), frame = 0, at = startAt;
    const run = (now: number) => {
      at = Math.min(1, at + Math.max(0, now - last) / 4200);
      last = now;
      setProgress(at);
      if (at < 1) frame = requestAnimationFrame(run); else play(null);
    };
    frame = requestAnimationFrame(run);
    return () => cancelAnimationFrame(frame);
  }, [startAt]);
  const data = useRef({ rev: -1, closed: [] as Line[], live: new LiveLine(), strokes: [] as Line[] });
  useEffect(() => {
    const el = canvas.current!, ctx = el.getContext('2d');
    if (!ctx) return;
    const paint = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
        el.width = Math.round(w * ratio); el.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw(ctx, data.current.strokes, w, h, control.current.angle, control.current.progress);
    };
    const obs = new ResizeObserver(paint); obs.observe(el);
    render.current = paint;
    return () => { obs.disconnect(); render.current = null; };
  }, []);
  const render = useRef<(() => void) | null>(null);
  const { rev, ink, pen } = view;
  useEffect(() => {
    const cache = data.current;
    const changed = rev !== cache.rev;
    if (changed) { cache.closed = lines(ink); cache.rev = rev; }
    const open = cache.live.read(pen);
    if (!changed && (open ? open === cache.strokes.at(-1) : cache.strokes === cache.closed) &&
      angle === control.current.angle && progress === control.current.progress) return;
    cache.strokes = open ? [...cache.closed, open] : cache.closed;
    control.current = { angle, progress };
    render.current?.();
  }, [rev, ink, pen, angle, progress]);
  const turn = (a: number) => setAngle(Math.round(Math.min(180, Math.max(-180, a))));
  const occupied = !!ink.length || !!pen?.d;
  return <div className="ta-sketch" data-gallery={!!card}>
    <div className="ta-paper">
      <canvas ref={canvas} role="slider" aria-label="Rotate the drawing" aria-valuenow={angle} aria-valuetext={angle ? `${angle} degrees` : 'Front view'} aria-valuemin={-180} aria-valuemax={180} tabIndex={0}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, angle };
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onPointerMove={e => {
          const start = drag.current;
          if (start?.id === e.pointerId) turn(start.angle + (e.clientX - start.x) * 270 / e.currentTarget.clientWidth);
        }}
        onKeyDown={e => {
          if (e.key === 'Home') turn(0);
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') turn(angle + (e.key === 'ArrowRight' ? 15 : -15));
          else return;
          e.preventDefault();
        }}/>
      {!occupied && <span className="ta-empty-ink">Waiting for the first line…</span>}
      {occupied && (!angle ? <span className="ta-drag-hint" aria-hidden="true">↔ Drag to turn</span> : <button type="button" className="ta-reset" onClick={() => turn(0)}>↺ Front</button>)}
    </div>
    {card && <div className="ta-print">
      <button type="button" className="ta-play" onClick={() => play(startAt === null ? manual % 1 : null)}>{startAt !== null ? 'Pause' : manual === 1 ? 'Replay' : 'Play'}</button>
      <input aria-label="Replay drawing" type="range" min="0" max="100" value={Math.round(progress * 100)}
        onPointerDown={hold} onFocus={hold} onChange={event => { play(null); setProgress(event.target.valueAsNumber / 100); }}/>
      <ArcadeButton size="sm" tone="sky" onClick={() => saveCard(data.current.strokes, angle, card.word, card.artist)}>Save art</ArcadeButton>
    </div>}
  </div>;
}

export function Sketchbook({ view, beat }: { view: PublicView; beat?: ReturnType<typeof finaleBeat> }) {
  const [chosen, setPage] = useState<number | null>(null);
  const [reduced] = useState(() => typeof window === 'undefined' ? null : window.matchMedia?.('(prefers-reduced-motion: reduce)'));
  const gallery = view.gallery;
  const page = chosen ?? (!beat || beat.part === 'intro' ? 0 : beat.part === 'gallery' ? beat.item : gallery.length - 1);
  const item = gallery[page];
  if (!item) return null;
  const artist = nameOf(view, item.by);
  // Claim the page before a drag, key press or tap can cross a change of drawing.
  const auto = chosen === null ? beat : undefined;
  const claim = auto ? (event: SyntheticEvent) => {
    if ((event.target as Element).closest('button, input, canvas')) setPage(page);
  } : undefined;
  const replay = auto && !reduced?.matches ? galleryProgress(auto) : undefined;
  return <section className="ta-book" aria-label="Sketchbook" onPointerDownCapture={claim} onFocusCapture={claim} onClickCapture={claim} onChangeCapture={claim}>
    <div className="ta-book-nav">
      {gallery.length > 1 && <button aria-label="Previous drawing" onClick={() => setPage((page + gallery.length - 1) % gallery.length)}>‹</button>}
      <p aria-live="polite"><b>{item.word}</b><span>{artist} · {page + 1} of {gallery.length}</span></p>
      {gallery.length > 1 && <button aria-label="Next drawing" onClick={() => setPage((page + 1) % gallery.length)}>›</button>}
    </div>
    <SketchView key={page} view={{ rev: page, ink: item.ink, pen: null }} card={{ word: item.word, artist, replay }}/>
    {beat?.part === 'gallery' && <p className="ta-book-story"><b>{item.got ? `${item.got} of ${item.of} got it` : 'Nobody got it'}</b>
      {item.best && <span>Best wrong guess · “{item.best}”</span>}</p>}
  </section>;
}
