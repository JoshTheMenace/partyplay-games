/**
 * A person's phone: type guesses while someone draws, laugh at the wrong ones, write words for the hat, pass or sit out,
 * and start another evening. Portrait first; every state fits a 320-pixel phone with the keyboard open.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArcadeButton, Eyebrow, Panel, StatusNotice, TextInput, ToggleRow, type GameViewProps } from '../../../party-ui/src/index';
import { XrSfx } from '../../../party-xr/src/sfx';
import { SOUNDS } from './audio';
import { Clues, Mask } from './hud';
import { finaleBeat, leader, nameOf, ordinal, standings } from './show';
import { TuningPanel } from './tune';
import { GUESS_MAX, HAT, LAUGH_POINTS, TEAMS, TWISTS, type Action, type PhoneView, type PrivateView, type PublicView, type WireInput } from './types';

type Props = GameViewProps<WireInput, Action, PublicView, PrivateView>;
type Send = Props['sendAction'];
const VERDICT = { wrong: 'Not it', close: 'So close!', correct: 'Got it!' } as const;
const buzz = (pattern: number | number[]) => { try { navigator.vibrate?.(pattern); } catch { /* No motor, or not allowed: the sound and the screen say it too. */ } };

function Guessing({ view, mine, roundId, playerId, sendAction }: Pick<Props, 'roundId' | 'playerId' | 'sendAction'> & { view: PublicView; mine: PhoneView }) {
  // The half-typed guess survives a reload or a locked screen, scoped to this seat and turn.
  const key = `thin-air:${roundId}:${view.turn}:${playerId}`;
  const [text, setText] = useState(() => { try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; } }), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  useEffect(() => { try { sessionStorage.setItem(key, text); } catch { /* Private mode: the draft just does not persist. */ } }, [key, text]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const guess = text.trim(), field = event.currentTarget.querySelector('input'); if (!guess || busy) return;
    setBusy(true); const result = await sendAction({ kind: 'guess', turn: view.turn, text: guess }); setBusy(false);
    if (result.accepted) { setText(''); setError(null); } else setError(result.reason ?? 'That guess did not go through.');
    field?.focus();
  };
  const last = mine.mine.at(-1);
  return <form className="ta-guess" onSubmit={submit}>
    <label htmlFor="ta-guess">What is it?</label>
    <div className="ta-guess-row"><TextInput id="ta-guess" value={text} maxLength={GUESS_MAX} onChange={event => setText(event.target.value)} placeholder="Type a guess" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="send"/>
      <ArcadeButton type="submit" tone="lime" size="lg" disabled={!text.trim() || busy}>Guess</ArcadeButton></div>
    {error ? <StatusNotice tone="error">{error}</StatusNotice> : last?.kind === 'close' ? <p className="ta-close" role="status">So close! “{last.text}” is nearly it.</p> : <p className="ta-hint">Guess as often as you like. Faster is worth more.</p>}
    {!!mine.mine.length && <ol className="ta-mine" aria-label="Your guesses">{[...mine.mine].reverse().map((item, index) => <li key={mine.mine.length - index} data-kind={item.kind}><span>{item.text}</span><em>{VERDICT[item.kind]}</em></li>)}</ol>}
  </form>;
}

/** Words the room writes for each other. Open between turns, after you have guessed, and at the end for the next evening. */
function Hat({ view, mine, sendAction }: { view: PublicView; mine: PhoneView; sendAction: Send }) {
  const [text, setText] = useState(''), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (view.hat === undefined) return null;
  const full = mine.hat.length >= HAT.mine;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const word = text.trim(); if (word.length < HAT.min || busy) return;
    setBusy(true); const result = await sendAction({ kind: 'hat', text: word }); setBusy(false);
    if (result.accepted) { setText(''); setError(null); } else setError(result.reason ?? 'That one did not go in.');
  };
  return <form className="ta-hat-form" onSubmit={submit}>
    <label htmlFor="ta-hat">Write a word for somebody else to draw</label>
    <p className="ta-hint">A thing, a saying, an in-joke about somebody here. When yours comes up you sit that guess out and score with the artist.</p>
    <div className="ta-guess-row"><TextInput id="ta-hat" value={text} maxLength={HAT.max} disabled={full} onChange={event => setText(event.target.value)} placeholder={full ? 'Yours need drawing first' : 'Something drawable'} autoComplete="off" enterKeyHint="send"/>
      <ArcadeButton type="submit" tone="grape" disabled={full || text.trim().length < HAT.min || busy}>Into the hat</ArcadeButton></div>
    {error && <StatusNotice tone="error">{error}</StatusNotice>}
    {!!mine.hat.length && <ul className="ta-hat-mine" aria-label="Your words in the hat">{mine.hat.map(word => <li key={word}><span>{word}</span><button type="button" aria-label={`Take “${word}” back out`} onClick={() => void sendAction({ kind: 'unhat', text: word })}>×</button></li>)}</ul>}
    <p className="ta-hint">{view.hat} in the hat. You can have {HAT.mine} waiting.</p>
  </form>;
}

export function Phone(props: Props) {
  const { publicView: view, privateView, playerId, sendAction } = props, sfx = useRef<XrSfx | null>(null);
  const me = view.roster.findIndex(seat => seat.id === playerId), wearing = view.wearer === playerId, mine = privateView?.seat === 'phone' ? privateView : null, upNext = wearing && view.phase === 'handoff', gotIt = mine?.points != null, close = mine?.mine.at(-1)?.kind === 'close' ? mine.mine.length : 0;
  useEffect(() => { const player = new XrSfx(SOUNDS); sfx.current = player; return () => { sfx.current = null; player.dispose(); }; }, []);
  // The phone speaks up only for its own person: it is your turn, you got it, you are close.
  useEffect(() => { if (upNext) { sfx.current?.play('you'); buzz([140, 70, 140]); } }, [upNext, view.turn]);
  useEffect(() => { if (gotIt) { sfx.current?.play('right'); buzz(90); } }, [gotIt]);
  useEffect(() => { if (close) sfx.current?.play('close'); }, [close]);
  // The glasses' own page shows the scene and its Enter button; there is nothing to add here.
  if (!playerId || !mine || playerId === view.headsetId) return null;
  const name = view.roster.find(seat => seat.id === view.wearer)?.name ?? 'Someone', drawing = view.phase === 'live' || view.phase === 'paused', seconds = Math.ceil(view.remainingMs / 1000), twist = view.twist ? TWISTS[view.twist] : null;
  const rows = standings(view).filter(row => !row.bot), row = rows.find(item => item.index === me), act = (action: Action) => void sendAction(action);
  const head = <header className="ta-phone-head"><Eyebrow>{view.phase === 'finale' ? 'That’s the evening' : `Drawing ${view.index + 1} of ${view.turns}${drawing ? ` · ${wearing ? 'you draw' : `${name} draws`}` : ''}`}</Eyebrow>
    {row && <span className="ta-me" aria-label="Your score and place">{row.score}{rows[0].score > 0 && <small>{ordinal(row.place)} of {rows.length}</small>}</span>}
    {drawing && <output className="kp-numeral" data-low={seconds <= 10} aria-label="Seconds left">{seconds}</output>}</header>;
  const tune = <details className="ta-tune-fold"><summary>Glasses tuning (for whoever is setting them up)</summary><TuningPanel values={view.tuning} onChange={values => act({ kind: 'tune', values })}/></details>;
  const sit = <ToggleRow label="Leave me out of wearing the glasses" checked={mine.sit} onChange={on => act({ kind: 'sit', on })}/>;
  const hat = <Hat view={view} mine={mine} sendAction={sendAction}/>;
  let body: ReactNode;
  if (view.phase === 'finale') {
    const beat = finaleBeat(view, props.serverNowMs() - view.phaseAt), won = row?.place === 1, teams = view.teams, side = view.roster[me]?.team, lead = leader(teams);
    const prizes = (view.awards ?? []).filter(award => award.to === me), top = rows.slice(0, 5), shown = row && !top.includes(row) ? [...top, row] : top;
    body = <><h1>{teams && side !== undefined ? lead === null ? 'The teams tie!' : lead === side ? `Team ${TEAMS[side][0]} wins!` : `Team ${TEAMS[lead][0]} takes it` : won ? 'You win!' : row ? `You came ${ordinal(row.place)}` : 'Final scores'}</h1>
      {beat.part === 'gallery' || beat.part === 'intro' ? <p className="ta-hint">Look up: the evening’s best drawings are on the TV.</p> : null}
      {!!prizes.length && <ul className="ta-prizes">{prizes.map(award => <li key={award.title}><strong>{award.title}</strong><small>{award.note}</small></li>)}</ul>}
      <ol className="ta-rank">{shown.map(item => <li key={item.id} data-me={item.index === me}><i>{item.place}</i><b style={{ background: item.team === undefined ? item.color : TEAMS[item.team][1] }}/><span>{item.name}</span><strong>{item.score}</strong></li>)}</ol>
      <ArcadeButton size="lg" tone="lime" onClick={() => act({ kind: 'again', turn: view.turn })}>Play again</ArcadeButton><p className="ta-hint">Keeps the glasses, the scores start again, and the hat carries over.</p>{hat}{tune}</>;
  } else if (view.phase === 'recap') {
    const wrong = view.wrong ?? [], gain = view.gains?.[me] ?? 0;
    body = <><p className="ta-label">It was</p><h1 className="ta-answer">{view.word}</h1>
      <p className="ta-gain" data-zero={!gain}>{gain ? `+${gain} points` : wearing ? 'Nobody got it this time' : 'No points this turn'}</p>
      <p className="ta-hint">{view.got.length} of {view.of} got it{view.author !== undefined ? ` · ${view.author === me ? 'you' : nameOf(view, view.author)} wrote it` : ''}.</p>
      {!!wrong.length && <div className="ta-laughs"><p>Which wrong guess made you laugh? <small>The favourite wins {LAUGH_POINTS}.</small></p>
        <ul>{wrong.map(item => <li key={item.n}><button type="button" disabled={item.by === me} aria-pressed={mine.voted === item.n} onClick={() => act({ kind: 'laugh', turn: view.turn, n: item.n })}><span>“{item.text}”</span><small>{item.by === me ? 'yours' : nameOf(view, item.by)}</small>{item.laughs > 0 && <em>ha ×{item.laughs}</em>}</button></li>)}</ul></div>}
      {view.next === me && <StatusNotice>You wear the glasses next.</StatusNotice>}</>;
  } else if (!drawing) {
    // Passing keeps the same place in both phases, so a tap never lands on a button that has just changed meaning.
    const lines = twist && <p className="ta-twist"><b>Twist: {twist[0]}</b>{twist[1]}</p>;
    body = wearing ? <><h1>You’re up!</h1>
      {view.phase === 'handoff' ? <p>Put on the glasses. Keep this phone within reach.</p> : view.lesson ? <p>Follow the lesson in the glasses: draw a line, pick a colour, undo, done.</p> : <p>Pinch “I am {name}” in the glasses, then pinch the card you want to draw.</p>}{lines}
      <ArcadeButton tone="ghost" onClick={() => act({ kind: 'skip', turn: view.turn })}>Not this time: pass the glasses on</ArcadeButton>
      {view.phase === 'ready' && <ArcadeButton tone="ghost" onClick={() => act({ kind: 'go', turn: view.turn })}>Pinch not working? Start with a surprise word</ArcadeButton>}{sit}</>
      : <><h1>{view.phase === 'handoff' ? `${name} is up next` : view.lesson ? `${name} is learning the pen` : `${name} is choosing…`}</h1><p>You guess as soon as the drawing starts on the TV.</p>{lines}
        {view.nudge && <ArcadeButton tone="coral" onClick={() => act({ kind: 'skip', turn: view.turn })}>Taking too long: pass the glasses on</ArcadeButton>}{hat}{sit}{tune}</>;
  } else if (wearing) body = <><h1>Draw!</h1><p>Pinch and hold to draw in the air. No letters, no numbers.</p><p className="ta-gain">{view.got.length} of {view.of} got it</p></>;
  else if (mine.authored) body = <><Mask mask={view.mask}/><div className="ta-got" role="status"><h1>That’s yours!</h1><p>{name} is drawing “{mine.authored}”. Sit back: you score with the artist for everyone who gets it.</p><p className="ta-gain">{view.got.length} of {view.of} got it</p></div></>;
  else body = <><Mask mask={view.mask}/><Clues view={view}/>
    {gotIt ? <><div className="ta-got" role="status"><h1>You got it!</h1><p className="ta-gain">+{mine.points} points</p><p className="ta-hint">Keep it to yourself. {view.got.length} of {view.of} have it.</p></div>{hat}</>
      : <Guessing key={view.turn} view={view} mine={mine} roundId={props.roundId} playerId={playerId} sendAction={sendAction}/>}
    {view.phase === 'paused' && <StatusNotice>Paused: waiting for the glasses. You can keep guessing.</StatusNotice>}</>;
  return <Panel className="ta-phone" data-phase={view.phase}>{head}{body}</Panel>;
}
