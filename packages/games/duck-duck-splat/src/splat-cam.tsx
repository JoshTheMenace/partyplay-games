import { useState } from 'react';
import { ArcadeButton } from '../../../party-ui/src/index';
import { AMMO, type Clip, type View } from './model';
import { clipsOf, playhead, type Playback } from './replay';

type Selection = Playback & { recap?: Clip };
export type SplatCam = { playback: Selection | null; slider: HTMLInputElement | null; save: boolean };

/** A photo in progress can outlast the last recap, even when its clip misses the evening's cut. */
export function cameraClips(view: View, selection: Selection) {
  if (selection.phaseAt === view.phaseAt) return clipsOf(view);
  const clip = selection.recap;
  if (view.phase !== 'finale' || !clip || clip.turn !== view.turn) return [];
  return [clip, ...clipsOf(view).filter(other => other.turn !== clip.turn || other.replay.id !== clip.replay.id)];
}
const ANGLES = ['Face', 'Side', 'Counter'];

/** Time, camera and the saved picture belong to this phone. No room actions or uploads. */
export function SplatCamPanel({ view, cam, close, inShow }: { view: View; cam: SplatCam; close(): void; inShow: boolean }) {
  const state = cam.playback!, clips = cameraClips(view, state), [index, setIndex] = useState(state.index), clip = clips[index];
  const [playing, setPlaying] = useState(state.playingAt !== null), [angle, setAngle] = useState(state.angle);
  const seek = (ms: number, run: boolean) => {
    state.offset = ms;
    state.playingAt = run ? performance.now() : null;
    setPlaying(run);
  };
  return <section className="dds-camera" aria-label="Splat Cam">
    <header>
      <b>Splat Cam</b>
      <span><bdi>{view.base.roster[clip.wearer]?.name}</bdi> · {AMMO[clip.replay.kind].label}</span>
      <button type="button" onClick={close}>{inShow ? 'Back to show' : 'Scores'}</button>
    </header>
    <footer>
      <div>{ANGLES.map((label, index) => <button key={label} type="button" aria-pressed={angle === index} onClick={() => { state.angle = index; setAngle(index); }}>{label}</button>)}</div>
      <div className="dds-scrub"><button type="button" onClick={() => seek(Math.max(0, clip.replay.at - clip.t0 - 50), false)}>Impact</button>
        <input ref={slider => { cam.slider = slider; }} type="range" min={0} max={clip.t1 - clip.t0} defaultValue={state.offset} aria-label="Replay position" onChange={event => seek(Number(event.target.value), false)}/>
      </div>
      <div>
        <button type="button" onClick={() => seek(playhead(clip, state, performance.now()) - clip.t0, !playing)}>{playing ? 'Pause' : 'Play'}</button>
        {clips.length > 1 && <button type="button" onClick={() => { state.index = (state.index + 1) % clips.length; setIndex(state.index); seek(0, true); }}>Next clip</button>}
        <button type="button" onClick={() => { cam.save = true; }}>Save photo</button>
      </div>
    </footer>
  </section>;
}

export function SplatCamButton({ view, open }: { view: View; open(): void }) {
  return clipsOf(view).length ? <ArcadeButton tone="sky" onClick={open}>Splat Cam</ArcadeButton> : null;
}
