import { ArrowRight } from 'lucide-react';
import { PALETTE, THINGS, lookName, type Look } from './model';

/** Same shape and paint as the 3D piece, baked by tools/curios.mjs so phones need no WebGL. */
export function Curio({ look }: { look: Look }) {
  const [item, paint, size, flip, trim] = look, sprite = item * PALETTE.length + paint;
  const columns = 24, rows = Math.ceil(THINGS.length * PALETTE.length / columns);
  return <span className="so-curio" role="img" aria-label={lookName(look)} data-size={size} data-flip={flip}>
    <i style={{ backgroundSize: `${columns * 100}% ${rows * 100}%`, backgroundPosition: `${(sprite % columns) / (columns - 1) * 100}% ${Math.floor(sprite / columns) / (rows - 1) * 100}%` }}/>
    {!!trim && <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
      {trim === 1 ? <g fill="#fff" stroke="#132033" strokeWidth="2"><circle cx="39" cy="47" r="13"/><circle cx="65" cy="47" r="13"/><g fill="#17132d"><circle cx="43" cy="50" r="5"/><circle cx="63" cy="45" r="5"/></g><path d="M41 63q12 12 23 0" fill="none" strokeWidth="5"/></g>
        : trim === 2 ? <ellipse cx="50" cy="8" rx="31" ry="8" stroke="#ffdf4f" strokeWidth="6"/>
          : [-1, 1].map(side => <path key={side} transform={`translate(50 0) scale(${side} 1)`} fill="#fff0bd" stroke="#e0a026" strokeWidth="2" d="M24 50Q39 45 53 24Q58 39 48 46Q56 52 43 58Q48 64 25 65Z"/>)}
    </svg>}
  </span>;
}
export function ChangePair({ before, after }: { before: Look; after: Look }) {
  return <div className="so-pair"><Curio look={before}/><ArrowRight aria-hidden="true"/><Curio look={after}/></div>;
}
