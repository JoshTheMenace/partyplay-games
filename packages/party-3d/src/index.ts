import { Sprite, WebGLRenderer, type BufferGeometry, type Camera, type Scene, type SpriteMaterial } from 'three';
import { FrameMetrics, ResourceScope } from '../../party-runtime/src/index';
export type SceneMetrics = ReturnType<FrameMetrics['snapshot']> & { loadMs: number; calls: number; triangles: number; geometries: number; textures: number; pixelRatio: number };
export type Quality = 'low' | 'balanced';
// Three's global sprite quad holds a dispose listener for every renderer that drew it.
// Share one quad within each lifetime, so ending a round also releases its renderer.
const spriteQuads = new WeakMap<ResourceScope, BufferGeometry>();
export function scopedSprite(scope: ResourceScope, material: SpriteMaterial) {
  const sprite = new Sprite(material);
  let quad = spriteQuads.get(scope);
  if (!quad) {
    quad = scope.own(sprite.geometry.clone());
    spriteQuads.set(scope, quad);
  }
  sprite.geometry = quad;
  return sprite;
}

/** Caller owns scene assets. This scope owns the renderer, resize observer, and animation loop. */
export function mountThreeScene(canvas: HTMLCanvasElement, options: {
  signal: AbortSignal; scene: Scene; camera: Camera; quality?: Quality;
  resize(aspect: number): void; frame(nowMs: number, dtSeconds: number): void;
  onReady(): void; onError(error: unknown): void; onMetrics?(metrics: SceneMetrics): void;
  /** Minimum spacing for idle updates and draws in milliseconds. Zero, the first frame and immersive XR always run at full rate. */
  minFrameIntervalMs?(): number;
  /** Optional: called once with the new renderer, before shaders compile (shadow maps, tone mapping, a post-processing chain). */
  configure?(renderer: WebGLRenderer): void;
  /** Optional: draws the frame instead of the default `renderer.render(scene, camera)` (multi-pass rendering). The caller owns what it creates. */
  render?(renderer: WebGLRenderer, scene: Scene, camera: Camera): void;
}) {
  const scope = new ResourceScope(options.signal), frames = new FrameMetrics(), began = performance.now();
  if (scope.signal.aborted) return scope;
  let renderer: WebGLRenderer;
  try { renderer = new WebGLRenderer({ canvas, antialias: options.quality !== 'low', powerPreference: 'high-performance' }); }
  catch (error) { scope.dispose(); options.onError(error); return scope; }
  scope.defer(() => { renderer.setAnimationLoop(null); renderer.dispose(); renderer.forceContextLoss(); });
  try { options.configure?.(renderer); } catch (error) { scope.dispose(); options.onError(error); return scope; }
  let sized = false, warmed = false, ready = false, limited = false, previous = 0, reported = 0, loadMs = 0;
  const fail = (error: unknown) => { if (scope.signal.aborted) return; scope.dispose(); options.onError(error); };
  scope.listen(canvas, 'webglcontextlost', event => { event.preventDefault(); fail(new Error('Graphics context lost. Return to the lobby and start again.')); });
  renderer.debug.onShaderError = () => fail(new Error('A shader could not compile. Try low graphics quality or another browser.'));
  const resize = () => {
    // An XR session owns the framebuffer size while it presents.
    if (scope.signal.aborted || renderer.xr.isPresenting) return;
    const { width, height } = canvas.getBoundingClientRect(); sized = width > 0 && height > 0;
    if (!sized) return;
    if (limited) previous = 0;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, options.quality === 'low' ? 1 : 2));
    renderer.setSize(width, height, false); options.resize(width / height);
  };
  const observer = new ResizeObserver(resize); observer.observe(canvas); scope.defer(() => observer.disconnect());
  scope.listen(window, 'resize', resize); scope.listen(document, 'visibilitychange', () => { previous = 0; }); resize();
  renderer.setAnimationLoop(now => {
    // A presenting headset keeps drawing even when its 2D document reports hidden.
    if (scope.signal.aborted || !sized || !warmed || document.hidden && !renderer.xr.isPresenting) return;
    try {
      const interval = ready && !renderer.xr.isPresenting ? options.minFrameIntervalMs?.() ?? 0 : 0;
      // Draw both transitions immediately. Do not feed an idle gap to controls or active frame metrics.
      const delta = previous && (!limited || interval > 0) ? Math.max(0, now - previous) : 0;
      if (limited && delta > 0 && delta < interval) return;
      previous = now; limited = interval > 0;
      options.frame(now, Math.min(delta / 1000, .1));
      if (options.render) options.render(renderer, options.scene, options.camera); else renderer.render(options.scene, options.camera);
      if (!ready) { ready = true; loadMs = performance.now() - began; options.onReady(); }
      else if (delta && !limited) frames.record(delta);
      if (now - reported >= 1000) { reported = now; const { render, memory } = renderer.info; options.onMetrics?.({ ...frames.snapshot(), loadMs, calls: render.calls, triangles: render.triangles, geometries: memory.geometries, textures: memory.textures, pixelRatio: renderer.getPixelRatio() }); }
    } catch (error) { fail(error); }
  });
  void renderer.compileAsync(options.scene, options.camera).then(() => { if (!scope.signal.aborted) warmed = true; }).catch(fail);
  return scope;
}
