/**
 * Runtime-synthesized sound for the headset and the TV: oscillators and filtered noise only, no audio files.
 * Follows the shell's Sound switch (`party.sound.muted`, the `party-sound` event) and unlocks on the first gesture.
 * A game keeps its effects as named recipes and calls `play(name)`; the demo recorder replays the same names offline to
 * give its video a soundtrack.
 */
export type ToneSpec = { type?: OscillatorType; from: number; to?: number; ms: number; at?: number; gain?: number; pan?: number; attack?: number };
export type NoiseSpec = { ms: number; at?: number; gain?: number; pan?: number; filter?: BiquadFilterType; from?: number; to?: number; q?: number };
export type SfxRecipe = (sfx: XrSfx, options: { pan: number; gain: number }) => void;
declare global { interface Window { /** Set by the demo recorder: every played effect is logged here and the player registers itself, so the soundtrack can be re-synthesized offline. */ __partyXrSfxLog?: { name: string; t: number; pan: number; gain: number }[]; __partyXrSfx?: object } }

export class XrSfx {
  context: BaseAudioContext | null = null;
  private output: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private off: (() => void)[] = [];
  /** Offset added to every start time: the recorder sets it while rendering offline. */
  origin = 0;
  /** `context` is supplied only by offline rendering; a live page creates its own on the first gesture. */
  constructor(readonly recipes: Record<string, SfxRecipe>, context?: BaseAudioContext) {
    if (context) { this.attach(context); return; }
    if (window.__partyXrSfxLog) window.__partyXrSfx = this;
    try { this.muted = localStorage.getItem('party.sound.muted') === 'true'; } catch { /* Storage unavailable. */ }
    const unlock = () => { if (!this.context) { try { this.attach(new AudioContext()); } catch { return; } } void (this.context as AudioContext).resume?.().catch(() => {}); };
    const sound = (event: Event) => { this.muted = (event as CustomEvent).detail?.muted === true; if (this.output) this.output.gain.value = this.muted ? 0 : .9; };
    for (const type of ['pointerdown', 'keydown', 'party-immersive']) { window.addEventListener(type, unlock); this.off.push(() => window.removeEventListener(type, unlock)); }
    window.addEventListener('party-sound', sound); this.off.push(() => window.removeEventListener('party-sound', sound));
    // A page that has already been clicked (Ready, Start game) may start audio without waiting for another gesture.
    if (navigator.userActivation?.hasBeenActive) unlock();
  }
  private attach(context: BaseAudioContext) {
    this.context = context; const limiter = context.createDynamicsCompressor(); this.output = context.createGain(); this.output.gain.value = this.muted ? 0 : .9;
    this.output.connect(limiter); limiter.connect(context.destination);
    this.noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate); const data = this.noiseBuffer.getChannelData(0); let seed = 22222;
    for (let i = 0; i < data.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; data[i] = seed / 2147483648 - 1; }
  }
  /** Play a named recipe. `pan` is −1 (left) to 1 (right): pass the direction of the thing that made the sound. */
  play(name: string, options: { pan?: number; gain?: number; delayMs?: number } = {}) {
    const pan = Math.max(-1, Math.min(1, options.pan ?? 0)), gain = options.gain ?? 1, delay = options.delayMs ?? 0;
    // Offline contexts start suspended. Fill their schedule before startRendering() without logging a second play.
    const offline = this.context && 'startRendering' in this.context;
    if (!offline) window.__partyXrSfxLog?.push({ name, t: performance.now() + delay, pan, gain });
    if (!this.context || !offline && this.context.state === 'suspended' || this.muted) return;
    const offset = this.origin;
    this.origin += delay / 1000;
    try { this.recipes[name]?.(this, { pan, gain }); }
    finally { this.origin = offset; }
  }
  private route(gain: number, pan: number, start: number, ms: number, attack: number) {
    const context = this.context!, envelope = context.createGain(), stereo = context.createStereoPanner(); stereo.pan.value = pan;
    // A scheduled noise source may round its start one sample earlier than the envelope.
    // Silence the node from creation so its default unity gain cannot leak a click.
    envelope.gain.value = 0;
    envelope.gain.setValueAtTime(0, start); envelope.gain.linearRampToValueAtTime(gain, start + attack); envelope.gain.exponentialRampToValueAtTime(.0001, start + ms / 1000);
    envelope.connect(stereo); stereo.connect(this.output!); return envelope;
  }
  tone({ type = 'sine', from, to = from, ms, at = 0, gain = .2, pan = 0, attack = .008 }: ToneSpec) {
    if (!this.context) return; const start = this.context.currentTime + this.origin + at / 1000, osc = this.context.createOscillator();
    osc.type = type; osc.frequency.setValueAtTime(from, start); osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + ms / 1000);
    osc.connect(this.route(gain, pan, start, ms, attack)); osc.start(start); osc.stop(start + ms / 1000 + .02);
  }
  noise({ ms, at = 0, gain = .2, pan = 0, filter = 'bandpass', from = 1200, to = from, q = 1 }: NoiseSpec) {
    if (!this.context || !this.noiseBuffer) return; const start = this.context.currentTime + this.origin + at / 1000, source = this.context.createBufferSource(), shape = this.context.createBiquadFilter();
    source.buffer = this.noiseBuffer; source.loop = true; shape.type = filter; shape.Q.value = q; shape.frequency.setValueAtTime(from, start); shape.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + ms / 1000);
    source.connect(shape); shape.connect(this.route(gain, pan, start, ms, .005)); source.start(start); source.stop(start + ms / 1000 + .02);
  }
  dispose() { for (const off of this.off.splice(0)) off(); const context = this.context as AudioContext | null; this.context = this.output = null; void context?.close?.().catch(() => {}); }
}
