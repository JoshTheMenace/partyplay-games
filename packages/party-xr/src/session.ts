/**
 * Entering and leaving an immersive WebXR session on a three.js renderer. Browser only.
 * Everything optional is requested defensively: a missing feature, a refused permission or a session that ends is a state,
 * never an exception. See README "Entering XR" for what a game does with each state.
 */
import type { WebGLRenderer } from 'three';

export type XrSupport = { /** https or localhost; WebXR exists nowhere else. */ secure: boolean; vr: boolean; ar: boolean };
export type XrFeature = 'hand-tracking' | 'hit-test' | 'anchors';
export type XrStartOptions = {
  /** The session the game is designed for. */
  prefer: 'vr' | 'ar';
  /** Use the other kind when the preferred one is unsupported (default true): an AR game still runs in VR on a neutral stage. */
  fallback?: boolean;
  /** Requested as optional features; check `state.features` for what was granted. */
  features?: readonly XrFeature[];
  /** Eye buffer scale against the device's recommended size. Default .85: a mobile chipset draws everything twice. */
  framebufferScale?: number;
};
export type XrLinkState = {
  status: 'idle' | 'starting' | 'presenting';
  mode: 'vr' | 'ar' | null;
  /** `opaque` (VR, passthrough video composited by the device), `alpha-blend` (video passthrough) or `additive` (see-through optics: black is invisible). */
  blend: 'opaque' | 'additive' | 'alpha-blend';
  /** False while the session is hidden: glasses taken off, or a system dialog over it. */
  visible: boolean;
  /** Granted optional features, when the browser reports them. */
  features: readonly string[];
  /** A sentence for the wearer's 2D page when a start failed. */
  error: string | null;
};

export async function xrSupport(): Promise<XrSupport> {
  const xr = typeof navigator === 'undefined' ? undefined : navigator.xr;
  if (!globalThis.isSecureContext || !xr) return { secure: !!globalThis.isSecureContext, vr: false, ar: false };
  const ask = (mode: XRSessionMode) => xr.isSessionSupported(mode).catch(() => false);
  const [vr, ar] = await Promise.all([ask('immersive-vr'), ask('immersive-ar')]);
  return { secure: true, vr, ar };
}
/** The session kind a start would use: the preferred one, or the fallback. */
export function xrModeFor(support: XrSupport, options: Pick<XrStartOptions, 'prefer' | 'fallback'>): 'vr' | 'ar' | null {
  const other = options.prefer === 'vr' ? 'ar' : 'vr';
  return support[options.prefer] ? options.prefer : options.fallback !== false && support[other] ? other : null;
}
const explain = (error: unknown) => {
  const name = (error as { name?: string })?.name;
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'The browser blocked XR. Allow the permission prompt (AR also asks for the camera) and tap Enter again.'
    : name === 'NotSupportedError' ? 'This device refused that kind of session. Try the stand-in view instead.'
    : name === 'InvalidStateError' ? 'Another XR session is already running. Leave it, then tap Enter again.'
    : `XR could not start${error instanceof Error && error.message ? `: ${error.message}` : '.'}`;
};
/** Tells the shell an immersive session is presenting: its 2D document may report hidden, and held input must keep flowing. */
const announce = (active: boolean, visible = active) => window.dispatchEvent(new CustomEvent('party-immersive', { detail: { active, visible } }));

export class XrLink {
  state: XrLinkState = { status: 'idle', mode: null, blend: 'opaque', visible: false, features: [], error: null };
  support: XrSupport = { secure: !!globalThis.isSecureContext, vr: false, ar: false };
  session: XRSession | null = null;
  checked = false;
  /** Floor-level reference space of the running session. */
  space: XRReferenceSpace | null = null;
  private listeners = new Set<() => void>();
  constructor(private renderer: WebGLRenderer, readonly options: XrStartOptions, private signal: AbortSignal) {
    void xrSupport().then(support => { if (!signal.aborted) { this.checked = true; this.support = support; this.set({}); } });
    signal.addEventListener('abort', () => { this.listeners.clear(); void this.end(); }, { once: true });
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getState = () => this.state;
  private set(patch: Partial<XrLinkState>) { this.state = { ...this.state, ...patch }; for (const listener of this.listeners) listener(); }
  /** The kind of session `start` would open, or null when this device has none (use the stand-in). */
  get mode() { return xrModeFor(this.support, this.options); }
  /**
   * Call from a click or tap on the headset's 2D page. `requestSession` runs synchronously inside the gesture; support was
   * probed when the link was created.
   */
  async start(): Promise<boolean> {
    if (this.signal.aborted) return false;
    const mode = this.mode, xr = navigator.xr;
    if (this.state.status !== 'idle') return this.state.status === 'presenting';
    if (!mode || !xr) { this.set({ error: this.support.secure ? 'This browser has no immersive XR. It can still play as a stand-in headset.' : 'XR needs a secure page. Open the https address of this room on the glasses.' }); return false; }
    this.set({ status: 'starting', error: null });
    let session: XRSession | null = null;
    try {
      session = await xr.requestSession(mode === 'vr' ? 'immersive-vr' : 'immersive-ar', { optionalFeatures: ['local-floor', ...(this.options.features ?? [])] });
      this.signal.throwIfAborted();
      // Floor-level space; a device without one gets `local` lowered by a standing eye height.
      let space: XRReferenceSpace;
      try { space = await session.requestReferenceSpace('local-floor'); }
      catch { space = (await session.requestReferenceSpace('local')).getOffsetReferenceSpace(new XRRigidTransform({ x: 0, y: -1.6, z: 0 })); }
      this.signal.throwIfAborted();
      const xrManager = this.renderer.xr;
      xrManager.enabled = true; xrManager.setReferenceSpaceType('local'); xrManager.setFramebufferScaleFactor(this.options.framebufferScale ?? .85);
      await xrManager.setSession(session);
      this.signal.throwIfAborted();
      xrManager.setReferenceSpace(space);
      const live = this.session = session; this.space = space;
      live.addEventListener('end', () => {
        if (this.session !== live) return;
        this.session = this.space = null;
        // Let the headset send its unworn pose while the shell still accepts input from a hidden 2D page.
        this.set({ status: 'idle', mode: null, blend: 'opaque', visible: false, features: [] });
        announce(false);
      });
      live.addEventListener('visibilitychange', () => {
        if (this.session !== live) return;
        this.set({ visible: live.visibilityState === 'visible' });
        // Subscribers have now queued the released pose. Sleep can suspend even a 16 ms input timer.
        announce(true, this.state.visible);
      });
      announce(true);
      this.set({ status: 'presenting', mode, blend: (live.environmentBlendMode as XrLinkState['blend'] | undefined) ?? 'opaque', visible: live.visibilityState === 'visible', features: [...(live.enabledFeatures ?? [])] });
      return true;
    } catch (error) {
      this.session = this.space = null;
      try { await session?.end(); } catch { /* Already ended. */ }
      this.set({ status: 'idle', mode: null, error: explain(error) }); return false;
    }
  }
  /** Leave the session (the `end` event does the bookkeeping). Safe to call at any time. */
  async end() { try { await this.session?.end(); } catch { /* Already ended. */ } }
}
