import { lazy, Suspense, useEffect, useState } from 'react';
import { ArcadeButton, Panel, ToggleRow, type GameClientModule, type GameViewProps } from '../../../party-ui/src/index';
import { XrLobbyView, isHeadsetSeat, useSlowed } from '../../../party-xr/src/dom';
import { Standings, useNow } from './hud';
import { MazeMap } from './map';
import { twistBlock } from './maze';
import { DEFAULT_SETTINGS, PLAYS, PLAY_ORDER, TUNING, clock, type Action, type PlayKind, type Settings, type View } from './model';
import './style.css';

const MazeScene = lazy(() => import('./scene'));
type Props = GameViewProps<number[] | null, Action, View, null>;

/** A gremlin's phone: the live map, an energy meter and six things to drop. */
function Phone({ publicView: live, playerId, sendAction, serverNowMs }: Props) {
  // Ten updates a second are plenty for a map and a meter, and easy on a phone's battery.
  const view = useSlowed(live, 100), now = useNow(serverNowMs), { turn } = view, me = view.gremlins.find(gremlin => gremlin.id === playerId), wearing = turn.wearer === playerId, name = turn.wearerName;
  const [kind, setKind] = useState<PlayKind>('wall'), [armed, setArmed] = useState<[number, number] | null>(null), [toast, setToast] = useState<{ text: string; ok: boolean; at: number } | null>(null);
  useEffect(() => { setArmed(null); }, [kind, turn.id]);
  useEffect(() => { if (!view.settings.scares && kind === 'scare') setKind('wall'); }, [view.settings.scares, kind]);
  const send = (action: Action, done: string) => void sendAction(action).then(result => setToast({ text: result.accepted ? done : result.reason ?? 'That did not work.', ok: result.accepted, at: Date.now() }));
  const drop = (cx: number, cy: number) => {
    if (kind === 'twist') { const block = twistBlock(view.maze, [cx, cy]), same = armed && twistBlock(view.maze, armed).bx === block.bx && twistBlock(view.maze, armed).by === block.by; if (!same) { setArmed([cx, cy]); setToast({ text: 'Tap the block again to twist it.', ok: true, at: Date.now() }); return; } setArmed(null); }
    send({ k: 'play', turn: turn.id, kind, cx, cy }, `${PLAYS[kind].name} ${kind === 'twist' ? 'done' : 'set'}.`);
  };
  const note = toast && Date.now() - toast.at < 3500 ? toast : null, energy = (me?.energy ?? 0) / 10, plays = PLAY_ORDER.filter(play => play !== 'scare' || view.settings.scares);
  if (turn.phase === 'finale' || turn.phase === 'done') return <Panel className="wg-phone wg-phone-card"><p className="kp-eyebrow">That’s the evening</p><h1>Final scores</h1><Standings view={view} me={playerId}/><ArcadeButton size="lg" tone="lime" onClick={() => send({ k: 'again', turn: turn.id }, 'Here we go again.')}>Play again</ArcadeButton><p className="kp-muted">Play again keeps the glasses in the maze. Or wait: the results come up by themselves.</p></Panel>;
  if (turn.phase === 'recap' && view.recap) return <Panel className="wg-phone wg-phone-card"><p className="kp-eyebrow">{view.recap.wearerName === 'You' ? 'Turn over' : `${view.recap.wearerName}’s turn`}</p><h1>{view.recap.escaped ? `Out in ${clock(view.recap.ms)}` : 'Time’s up'}</h1><p>{wearing ? `You scored ${view.recap.score}.` : me ? `Your mischief this turn: ${me.points}.` : `${view.recap.score} points.`}</p><p className="kp-muted">{turn.index + 1 < turn.count ? 'Next gremlin hunter coming up.' : 'Final scores next.'}</p></Panel>;
  if (wearing) return <Panel className="wg-phone wg-phone-card" data-testid="wg-wearer-phone">
    <p className="kp-eyebrow">Turn {turn.index + 1} of {turn.count}</p>
    {turn.phase === 'handoff' || turn.phase === 'ready' ? <><h1>You’re up!</h1><p>Put on the glasses. {turn.phase === 'ready' ? 'Pinch to start, or tap the button.' : 'The maze starts once they are on.'}</p>
      <ArcadeButton size="xl" tone="lime" disabled={turn.phase !== 'ready'} onClick={() => send({ k: 'start', turn: turn.id }, 'Go!')}>Start my turn</ArcadeButton>
      <ArcadeButton tone="ghost" onClick={() => send({ k: 'pass', turn: turn.id }, 'Passed on.')}>Pass the glasses on</ArcadeButton></>
      : <><h1>{turn.phase === 'paused' ? 'Paused' : 'You’re in the maze'}</h1><p className="wg-big-clock kp-numeral">{clock(turn.remainingMs)}</p><p>{turn.phase === 'paused' ? 'Put the glasses back on to carry on.' : 'Your phone rests while you wear the glasses.'}</p></>}
    {note && <p className="wg-toast" data-ok={note.ok} role="status">{note.text}</p>}
  </Panel>;
  if (!me) return <Panel className="wg-phone wg-phone-card"><h1>Watch the big screen</h1><p>You joined after this evening started. You will be a gremlin next time.</p></Panel>;
  if (turn.phase !== 'live') return <Panel className="wg-phone wg-phone-card"><p className="kp-eyebrow">You are a gremlin</p><h1>{turn.phase === 'paused' ? 'Paused' : `${name === 'You' ? 'The wearer' : name} is getting ready`}</h1><p>{turn.phase === 'paused' ? 'The glasses are off. Hold your mischief.' : 'When the clock starts, tap the map to drop things in their way. Not too close: two squares or more.'}</p><ul className="wg-plays-help">{plays.map(play => <li key={play}><b>{PLAYS[play].name} · {PLAYS[play].cost}</b>{PLAYS[play].hint}</li>)}</ul></Panel>;
  return <div className="wg-phone wg-board" data-testid="wg-gremlin-phone">
    <header><p><b>{name === 'You' ? 'The wearer' : name}</b> {view.wearer.hasKey ? 'has the key' : 'needs the key'}</p><output className="kp-numeral" data-low={turn.remainingMs <= 10000}>{clock(turn.remainingMs)}</output><p className="wg-points"><b>{me.points}</b> mischief</p></header>
    <MazeMap view={view} nowMs={now} me={playerId} picking={kind} hover={armed} onCell={kind === 'dark' ? undefined : drop} label="Maze map. Tap a square to drop the selected trap." className="wg-phone-map"/>
    <div className="wg-controls">
      <div className="wg-meter" role="meter" aria-label="Energy" aria-valuemin={0} aria-valuemax={TUNING.energyMax} aria-valuenow={Math.floor(energy)}><span style={{ width: `${energy * 10}%` }}/><b>{Math.floor(energy)} energy</b></div>
      <div className="wg-plays">{plays.map(play => { const ready = play === 'dark' ? now >= view.darkReadyAt : play === 'twist' ? now >= view.twistReadyAt : true, can = energy >= PLAYS[play].cost && ready;
        return <button key={play} type="button" className="wg-play" data-kind={play} aria-pressed={kind === play} data-can={can} onClick={() => { setKind(play); if (play === 'dark') send({ k: 'play', turn: turn.id, kind: 'dark', cx: 0, cy: 0 }, 'Lights out!'); }}><b>{PLAYS[play].name}</b><span>{PLAYS[play].cost}</span></button>; })}</div>
      <p className="wg-toast" data-ok={note?.ok ?? true} role="status">{note?.text ?? (kind === 'dark' ? PLAYS.dark.hint : `${PLAYS[kind].hint} Tap the map.`)}</p>
    </div>
  </div>;
}
function Settings({ settings, onChange, disabled }: { settings: Settings; onChange(settings: Settings): void; disabled: boolean }) {
  const value = { ...DEFAULT_SETTINGS, ...settings }, set = (patch: Partial<Settings>) => onChange({ ...value, ...patch });
  return <div className="wg-settings">
    <label>Turn length <select value={value.seconds} disabled={disabled} onChange={event => set({ seconds: Number(event.target.value) as Settings['seconds'] })}><option value={60}>1 minute (a quick taste)</option><option value={120}>2 minutes</option><option value={150}>2½ minutes</option><option value={180}>3 minutes</option></select></label>
    <ToggleRow label="Jump scares and the flinch meter" checked={value.scares} disabled={disabled} onChange={scares => set({ scares })}/>
    <label>How the wearer moves <select value={value.comfort} disabled={disabled} onChange={event => set({ comfort: event.target.value as Settings['comfort'] })}><option value="blink">Blink (most comfortable)</option><option value="glide">Short glide</option></select></label>
    <ToggleRow label="Map on the TV (turn off for see-through glasses)" checked={value.tvMap} disabled={disabled} onChange={tvMap => set({ tvMap })}/>
    <ToggleRow label="Computer gremlins when few people play" checked={value.bots === 'auto'} disabled={disabled} onChange={on => set({ bots: on ? 'auto' : 'off' })}/>
  </div>;
}
export const client: GameClientModule<number[] | null, Action, Settings, View, null> = {
  // The TV and the headset seat draw the maze in 3D; phones are ordinary 2D controllers.
  sceneSeat: seat => seat.viewRole === 'display' || isHeadsetSeat(seat),
  SceneView: props => <Suspense fallback={null}><MazeScene {...props}/></Suspense>,
  LobbyView: props => <XrLobbyView {...props} title="Wall Gremlins" prefer="vr" phones="People on phones are gremlins in the walls."><p className="pxr-lobby-note">Everyone takes a turn in the glasses. With one or nobody on a phone, computer gremlins fill in. Jump scares can be switched off in Settings → Game rules.</p></XrLobbyView>,
  DisplayView: () => null,
  ControllerView: props => props.playerId === props.publicView.headsetId ? null : <Phone {...props}/>,
  SettingsView: Settings,
  InstructionsView: ({ role }) => <div className="wg-how"><h2>One in the maze, the rest in the walls.</h2>
    <p><b>In the glasses:</b> look at a glowing ball and pinch to hop there. Find the key, then the door with the same shape. Pinch at a wall you do not trust: fake ones pop.</p>
    <p><b>On a phone:</b> you are a gremlin. Watch the map, spend energy, and tap a square at least two away from them to drop a fake wall, slime, a scare box or a decoy door. Twist turns a block of walls. Lights out is for everyone.</p>
    {role === 'display' && <p><b>The TV</b> shows what the wearer sees, and how hard they flinch.</p>}</div>,
  ResultsView: ({ publicView, playerId }) => <div className="wg-results"><p className="kp-eyebrow">That’s the evening</p><h1>Wall Gremlins</h1><Standings view={publicView} me={playerId}/></div>,
  prepare() {}, dispose() {},
};
export default client;
