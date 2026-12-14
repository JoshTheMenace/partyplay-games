import type { SfxRecipe, XrSfx } from './sfx';

type Band = {
  /** Position and duration in beats. Pitch is a MIDI note number. */
  note(beat: number, pitch: number, beats: number, level: number, voice?: OscillatorType, pan?: number): void;
  drum(beat: number, sound: 'kick' | 'hat' | 'brush', level: number): void;
};
export type Section = { bpm: number; beats: number; bars: number; play(band: Band, bar: number): void };

/** Music uses the same mute, clock, limiter and offline replay as the TV's effects. */
export function score<Key extends string>(sections: Record<Key, Section>) {
  const recipes: Record<string, SfxRecipe> = {};
  const name = (key: Key, bar: number) => `music/${key}/${bar}`;
  for (const key in sections) {
    const section = sections[key], beatMs = 60000 / section.bpm;
    for (let i = 0; i < section.bars; i++) recipes[name(key, i)] = (sfx, { gain }) => section.play({
      note(beat, pitch, beats, level, type = 'sine', pan = 0) {
        sfx.tone({ type, from: 440 * 2 ** ((pitch - 69) / 12), at: beatMs * beat, ms: beatMs * beats, gain: gain * level, pan });
      },
      drum(beat, sound, level) {
        const at = beatMs * beat, volume = level * gain;
        if (sound === 'kick') sfx.tone({ at, from: 136, to: 46, ms: 175, gain: volume });
        else if (sound === 'hat') sfx.noise({ at, filter: 'highpass', from: 6200, ms: 63, gain: volume, pan: .3 });
        else sfx.noise({ at, from: 1550, to: 730, ms: 162, gain: volume, pan: -.25 });
      },
    }, i);
  }
  return {
    recipes, sections,
    conductor(sfx: Pick<XrSfx, 'play'>) {
      let section: Key | null = null, next = 0, bar = 0;
      return (nowMs: number, key: Key | null) => {
        // Change songs on a bar line. Never replay a queue of bars after a slow frame or a hidden page.
        if (key !== section) { section = key; bar = 0; }
        if (key === null || nowMs + 70 < next) return;
        const { bpm, beats, bars } = sections[key], ms = beats * 60000 / bpm;
        if (nowMs - next > 120) next = nowMs;
        sfx.play(name(key, bar), { delayMs: Math.max(0, next - nowMs) });
        next += ms; bar = (bar + 1) % bars;
      };
    },
  };
}
