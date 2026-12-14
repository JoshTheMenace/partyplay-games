import { lazy, Suspense, useEffect, useRef } from 'react';
import { ToggleRow, type GameAudioProps, type GameClientModule } from '../../../party-ui/src/index';
import { XrLobbyView } from '../../../party-xr/src/react';
import { isHeadsetSeat } from '../../../party-xr/src/seats';
import { MUSIC_LEVEL } from './audio';
import { Sketchbook } from './sketch-view';
import { Phone } from './phone';
import { leader, standings } from './show';
import { TuningPanel } from './tune';
import { DEFAULT_SETTINGS, PACKS, TEAMS, type Action, type PrivateView, type PublicView, type Settings, type WireInput } from './types';
import './styles.css';
const Sky = lazy(() => import('./scene'));

// Lantern Lounge, already in this repository (made for Ichi): 32 bars at 78 BPM, looped without a gap.
const MUSIC = '/games/thin-air/music/lantern-lounge.mp3', LOOP = 32 * 4 * 60 / 78, LAME_DELAY = 1105;
const storedMute = () => { try { return localStorage.getItem('party.sound.muted') === 'true'; } catch { return false; } };
/** The TV's music bed. It waits for a gesture, follows the shell's sound switch and ducks while a drawing is on. */
function Music({ viewRole, publicView }: GameAudioProps<PublicView>) {
  const set = useRef<((drawing: boolean) => void) | null>(null), drawing = publicView?.phase === 'live' || publicView?.phase === 'paused' || publicView?.phase === 'recap';
  useEffect(() => {
    if (viewRole !== 'display' || typeof AudioContext === 'undefined') return;
    const context = new AudioContext(), gain = context.createGain(), abort = new AbortController();
    let muted = storedMute(), quiet = false, playing = false;
    gain.gain.value = 0; gain.connect(context.destination);
    const level = (seconds: number) => gain.gain.setTargetAtTime(muted || !playing ? 0 : quiet ? MUSIC_LEVEL.drawing : MUSIC_LEVEL.idle, context.currentTime, seconds / 3);
    const resume = () => { if (!muted && !document.hidden) void context.resume().catch(() => {}); };
    set.current = on => { quiet = on; level(on ? .5 : 2.5); };
    fetch(MUSIC, { signal: abort.signal }).then(response => response.arrayBuffer()).then(data => context.decodeAudioData(data)).then(buffer => {
      if (abort.signal.aborted) return;
      // Some decoders keep the MP3 encoder delay; skip it so the loop points land on the musical loop.
      const lead = buffer.duration - LOOP > .02 ? LAME_DELAY / buffer.sampleRate : 0, source = context.createBufferSource();
      source.buffer = buffer; source.loop = true; source.loopStart = lead; source.loopEnd = lead + Math.min(LOOP, buffer.duration - lead);
      source.connect(gain); source.start(0, lead); playing = true; level(2);
    }).catch(() => { /* Music is optional. */ });
    for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, resume, { signal: abort.signal });
    window.addEventListener('party-sound', event => { muted = !!(event as CustomEvent<{ muted: boolean }>).detail?.muted; level(.4); resume(); }, { signal: abort.signal });
    document.addEventListener('visibilitychange', () => { if (document.hidden) void context.suspend().catch(() => {}); else resume(); }, { signal: abort.signal });
    resume();
    return () => { set.current = null; abort.abort(); void context.close().catch(() => {}); };
  }, [viewRole]);
  useEffect(() => { set.current?.(drawing); }, [drawing]);
  return null;
}

const STEPS = [
  ['One wears the glasses', 'and pinches a secret card: a word, a saying, or something one of you wrote.'],
  ['They draw it in mid-air', 'Pinch, hold and move. The TV shows the drawing grow, never the word.'],
  ['Everyone else types guesses', 'Turn the drawing on your phone. The faster you guess, the more you score.'],
  ['Then the glasses move on', 'Laugh at the wrong guesses, and end the night in the gallery.'],
] as const;
const pick = <K extends keyof Settings>(settings: Partial<Settings>, key: K): Settings[K] => settings[key] ?? DEFAULT_SETTINGS[key];

export const client: GameClientModule<WireInput, Action, Settings, PublicView, PrivateView> = {
  // The TV and the glasses' seat mount the 3D scene; phones keep a plain 2D screen.
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  LobbyView: props => <XrLobbyView {...props} title="Thin Air" prefer="ar" phones="Drag the sketch to turn it. Type your guess before the ink fades." note={null}>
    <ol className="ta-steps">{STEPS.map(([title, text], index) => <li key={title}><i>{index + 1}</i><b>{title}</b><span>{text}</span></li>)}</ol>
    <p className="ta-lobby-note">One to sixty-three people on phones. On your own? Computer guessers fill the room. First time in the glasses? A short lesson comes before your first card.</p>
  </XrLobbyView>,
  AudioView: Music,
  DeviceSettingsView: () => <div className="ta-device"><h3>Glasses tuning</h3><TuningPanel/></div>,
  SceneView: props => <Suspense fallback={null}><Sky {...props}/></Suspense>,
  // The TV's overlay lives inside the scene's mirror frame, so it lines up with the canvas.
  DisplayView: () => null,
  ControllerView: Phone,
  SettingsView: ({ settings, onChange, disabled }) => {
    const choose = <K extends keyof Settings>(key: K, label: string, options: readonly (readonly [Settings[K] & (string | number), string])[]) => <label>{label} <select value={pick(settings, key) as string | number} disabled={disabled} onChange={event => onChange({ ...settings, [key]: options.find(option => String(option[0]) === event.target.value)![0] })}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>;
    const toggle = (key: 'hat' | 'teams' | 'tutorial', label: string) => <ToggleRow label={label} checked={pick(settings, key)} disabled={disabled} onChange={on => onChange({ ...settings, [key]: on })}/>;
    return <div className="ta-settings">
      {choose('seconds', 'Drawing time', [[45, '45 seconds'], [70, '70 seconds'], [90, '90 seconds']])}
      {choose('length', 'Length', [['quick', 'Quick: up to 6 drawings'], ['standard', 'Everyone draws once (12 at most)'], ['long', 'Everyone draws twice (24 at most)']])}
      {choose('words', 'Cards', [['hard', 'Medium, tricky, fiendish'], ['easy', 'Easy, medium, tricky']])}
      {choose('pack', 'Pack', PACKS)}
      {choose('twists', 'Twists', [['some', 'Now and then'], ['all', 'Every turn'], ['off', 'None']])}
      {toggle('hat', 'The hat: phones write words for each other')}
      {toggle('teams', 'Two teams (four or more phones)')}
      {toggle('tutorial', 'A short lesson for first-time wearers')}
      <ToggleRow label="Computer guessers fill a small room" checked={pick(settings, 'bots') === 'auto'} disabled={disabled} onChange={on => onChange({ ...settings, bots: on ? 'auto' : 'off' })}/>
    </div>;
  },
  InstructionsView: ({ role }) => role === 'display'
    ? <><h2>Draw it out of thin air.</h2><p>One of you wears the glasses and pinches a secret card. Pinch and hold to draw it in mid-air: no letters, no numbers. Everyone else types guesses on a phone. The faster you get it, the more it is worth, and the artist scores for everyone who does. Harder cards pay the artist more.</p>
      <p>Hints arrive as the clock runs: first the pack, then letters. Now and then a twist changes one turn: one line only, vanishing ink, invisible ink, half the time. After each drawing, tap the wrong guess that made you laugh. Phones can write words for each other to draw. The evening ends in a gallery of its best drawings.</p></>
    : <><h2>Guess what is being drawn.</h2><p>Drag the drawing on your phone to turn it. Guess as often as you like. In the gallery, scrub through a sketch and save it from your favourite angle. When it is your turn, put on the glasses, pinch the big button, pinch a card, then pinch and hold to draw. Look down for colours, Undo and Done.</p><p>Would rather not wear them? Pass when it is your turn, or switch on “Leave me out of wearing the glasses”.</p></>,
  ResultsView: ({ outcome, publicView, playerId }) => {
    const seats = new Map(publicView.roster.map(seat => [seat.id, seat])), bots = standings(publicView).filter(row => row.bot), teams = publicView.teams, lead = leader(teams), mine = outcome.rows.find(row => row.playerId === playerId);
    const top = outcome.rows.slice(0, 10), shown = mine && !top.includes(mine) ? [...top, mine] : top;
    return <div className="ta-results"><div className="ta-exhibit"><p className="kp-eyebrow">Thin Air</p>
      <h1>{teams ? lead === null ? 'The teams tie!' : `Team ${TEAMS[lead][0]} wins!` : outcome.rows.length === 1 ? `${outcome.rows[0].score} points!` : outcome.winners.length === 1 ? `${seats.get(outcome.winners[0])?.name ?? 'Someone'} wins!` : 'A shared win!'}</h1>
      <Sketchbook view={publicView}/></div>
      <div className="ta-final-ranks">
      {teams && <p className="ta-teams">{TEAMS.map(([name, color], index) => <span key={name} style={{ borderColor: color }}><b style={{ background: color }}/>{name}<strong>{teams[index]}</strong></span>)}</p>}
      <ol className="ta-rank">{shown.map(row => { const seat = seats.get(row.playerId); return <li key={row.playerId} data-me={row.playerId === playerId} data-win={outcome.winners.includes(row.playerId)}><i>{row.rank}</i><b style={{ background: seat?.team === undefined ? seat?.color : TEAMS[seat.team][1] }}/><span>{seat?.name ?? 'Player'}</span><strong>{row.score}</strong></li>; })}</ol>
      {outcome.rows.length > shown.length && <p className="ta-hint">and {outcome.rows.length - shown.length} more</p>}
      {!!bots.length && <p className="ta-hint">Computer guessers: {bots.map(row => `${row.name} ${row.score}`).join(' · ')}</p>}</div></div>;
  },
  prepare() {}, dispose() {},
};
export default client;
