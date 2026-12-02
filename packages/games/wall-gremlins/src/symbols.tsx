/** The four keyhole shapes. One set of paths (in a 100-unit box) draws them on canvas textures and in the DOM. */
export const SYMBOLS: readonly { name: string; path: string; color: string }[] = [
  { name: 'star', color: '#ffd24a', path: 'M50 6 61.8 36.6 94.6 38.2 68.9 58.7 77.6 90.3 50 72.4 22.4 90.3 31.1 58.7 5.4 38.2 38.2 36.6Z' },
  { name: 'moon', color: '#28c6e7', path: 'M64 8A44 44 0 1 0 92 70 36 36 0 1 1 64 8Z' },
  { name: 'heart', color: '#ff5748', path: 'M50 90C16 64 6 46 6 31A22 22 0 0 1 50 22 22 22 0 0 1 94 31C94 46 84 64 50 90Z' },
  { name: 'gem', color: '#78d955', path: 'M50 5 92 50 50 95 8 50Z' },
];
export function Symbol({ index, size = '1em' }: { index: number; size?: string }) {
  const symbol = SYMBOLS[index % SYMBOLS.length];
  return <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={symbol.name} style={{ verticalAlign: '-.15em' }}><path d={symbol.path} fill={symbol.color} stroke="#05071a" strokeWidth="6" strokeLinejoin="round"/></svg>;
}
/** Draw a symbol into a square of `size` pixels at (x, y). */
export function drawSymbol(context: CanvasRenderingContext2D, index: number, x: number, y: number, size: number) {
  const symbol = SYMBOLS[index % SYMBOLS.length];
  context.save(); context.translate(x, y); context.scale(size / 100, size / 100); context.lineJoin = 'round';
  const path = new Path2D(symbol.path); context.fillStyle = symbol.color; context.fill(path); context.lineWidth = 7; context.strokeStyle = '#05071a'; context.stroke(path); context.restore();
}
