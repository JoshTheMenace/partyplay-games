/**
 * A person's phone: type guesses while someone draws, laugh at the wrong ones, write words for the hat, pass or sit out,
 * and start another evening. Portrait first; every state fits a 320-pixel phone with the keyboard open.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArcadeButton, Eyebrow, Panel, StatusNotice, TextInput, ToggleRow, type GameViewProps } from '../../../party-ui/src/index';
import { XrSfx } from '../../../party-xr/src/sfx';
import { Sketchbook, SketchView } from './sketch-view';
import { SOUNDS } from './audio';
import { Clues, Mask } from './hud';
import { finaleBeat, leader, nameOf, ordinal, standings } from './show';
import { TuningPanel } from './tune';
import { GUESS_MAX, HAT, LAUGH_POINTS, TEAMS, TWISTS, type Action, type PhoneView, type PrivateView, type PublicView, type WireInput } from './types';

type Props = GameViewProps<WireInput, Action, PublicView, PrivateView>;
type Send = Props['sendAction'];
const VERDICT = { wrong: 'Not it', close: 'So close!', correct: 'Got it!' } as const;
const buzz = (pattern: number | number[]) => { try { navigator.vibrate?.(pattern); } catch { /* No motor, or not allowed: the sound and the screen say it too. */ } };
/** Keep anything typed while the room was acknowledging the previous submission. */
export const clearSentDraft = (sent: string) => (current: string) => current === sent ? '' : current;

function useDraft(key: string) {
  const [text, setText] = useState(() => { try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; } });
  useEffect(() => { try { sessionStorage.setItem(key, text); } catch { /* Private mode: the draft just does not persist. */ } }, [key, text]);
  return [text, setText] as const;
}

function Guessing({ view, mine, roundId, playerId, sendAction }: Pick<Props, 'roundId' | 'playerId' | 'sendAction'> & { view: PublicView; mine: PhoneView }) {
  const [text, setText] = useDraft(`thin-air:${roundId}:${view.turn}:${playerId}`), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const guess = text.trim(), field = event.currentTarget.querySelector('input'); if (!guess || busy) return;
    setBusy(true); const result = await sendAction({ kind: 'guess', turn: view.turn, text: guess }); setBusy(false);
    if (result.accepted) { setText(clearSentDraft(text)); setError(null); } else setError(result.reason ?? 'That guess did not go through.');
    field?.focus();
  };
  const last = mine.mine.at(-1);
  return <form className="ta-guess" onSubmit={submit}>
    <label htmlFor="ta-guess" className="ta-sr">What is it?</label>
    <div className="ta-guess-row"><TextInput id="ta-guess" value={text} maxLength={GUESS_MAX} onChange={event => setText(event.target.value)} placeholder="Type a guess" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="send"/>
      <ArcadeButton type="submit" tone="lime" size="lg" disabled={!text.trim() || busy}>Guess</ArcadeButton></div>
    {error ? <StatusNotice tone="error">{error}</StatusNotice> : last?.kind === 'close' ? <p className="ta-close" role="status">So close! “{last.text}” is nearly it.</p> : <p className="ta-hint">Guess as often as you like. Faster earns more.</p>}
    {!!mine.mine.length && <ol className="ta-mine" aria-label="Your guesses">{[...mine.mine].reverse().map((item, index) => <li key={mine.mine.length - index} data-kind={item.kind}><span>{item.text}</span><em>{VERDICT[item.kind]}</em></li>)}</ol>}
  </form>;
}

/** Words the room writes for each other. Open between turns, after you have guessed, and at the end for the next evening. */
function Hat({ view, mine, sendAction, draft }: { view: PublicView; mine: PhoneView; sendAction: Send; draft: ReturnType<typeof useDraft> }) {
  const [text, setText] = draft, [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (view.hat === undefined) return null;
  const full = mine.hat.length >= HAT.mine;
  const edit = async (kind: 'hat' | 'unhat', word: string) => {
    if (busy || word.length < HAT.min || kind === 'hat' && full) return;
    setBusy(true); setError(null);
    try {
      const result = await sendAction({ kind, text: word });
      if (!result.accepted) setError(result.reason ?? 'The hat didn’t change. Try again.');
      else if (kind === 'hat') setText(clearSentDraft(text));
    } catch { setError('Couldn’t reach the room. Try again.'); }
    finally { setBusy(false); }
  };
  return <form className="ta-hat-form" onSubmit={event => { event.preventDefault(); void edit('hat', text.trim()); }}>
    <label htmlFor="ta-hat">Write a word for somebody else to draw</label>
    <p className="ta-hint">A thing, a saying, an in-joke about somebody here. When yours comes up you sit that guess out and score with the artist.</p>
    <div className="ta-guess-row"><TextInput id="ta-hat" value={text} maxLength={HAT.max} disabled={full} onChange={event => setText(event.target.value)} placeholder={full ? 'Yours need drawing first' : 'Something drawable'} autoComplete="off" enterKeyHint="send"/>
      <ArcadeButton type="submit" tone="grape" disabled={full || text.trim().length < HAT.min || busy}>Into the hat</ArcadeButton></div>
    {error && <StatusNotice tone="error">{error}</StatusNotice>}
    {!!mine.hat.length && <ul className="ta-hat-mine" aria-label="Your words in the hat">{mine.hat.map(word => <li key={word}><span>{word}</span><button type="button" disabled={busy} aria-label={`Take “${word}” back out`} onClick={() => void edit('unhat', word)}>×</button></li>)}</ul>}
    <p className="ta-hint">{view.hat} in the hat. You can have {HAT.mine} waiting.</p>
  </form>;
}

export function Phone(props: Props) {
  const { playerId, privateView } = props;
  if (!playerId || privateView?.seat !== 'phone' || playerId === props.publicView.headsetId) return null;
  return <Controller key={`${props.roundId}:${playerId}`} {...props} playerId={playerId} mine={privateView}/>;
}

function Controller(props: Props & { playerId: string; mine: PhoneView }) {
  const { publicView: view, mine, playerId, sendAction } = props, sfx = useRef<XrSfx | null>(null);
  // Keep the draft and its pending save alive even while the artist starts a drawing and the form goes away.
  const draft = useDraft(`thin-air:hat:${props.roundId}:${playerId}`);
  const me = view.roster.findIndex(seat => seat.id === playerId), wearing = view.wearer === playerId, upNext = wearing && view.phase === 'handoff', gotIt = mine.points != null, close = mine.mine.at(-1)?.kind === 'close' ? mine.mine.length : 0;
  useEffect(() => { const player = new XrSfx(SOUNDS); sfx.current = player; return () => { sfx.current = null; player.dispose(); }; }, []);
  // The phone speaks up only for its own person: it is your turn, you got it, you are close.
  useEffect(() => { if (upNext) { sfx.current?.play('you'); buzz([140, 70, 140]); } }, [upNext, view.turn]);
  useEffect(() => { if (gotIt) { sfx.current?.play('right'); buzz(90); } }, [gotIt]);
  useEffect(() => { if (close) sfx.current?.play('close'); }, [close]);
  const name = view.roster.find(seat => seat.id === view.wearer)?.name ?? 'Someone', drawing = view.phase === 'live' || view.phase === 'paused', seconds = Math.ceil(view.remainingMs / 1000), twist = view.twist ? TWISTS[view.twist] : null;
  // The room already sends a fresh view throughout the show. Use the same clock as the TV.
  const beat = view.phase === 'finale' ? finaleBeat(view, props.serverNowMs() - view.phaseAt) : null;
  const presenting = beat && beat.part !== 'scores';
  const rows = presenting ? [] : standings(view).filter(row => !row.bot), row = rows.find(item => item.index === me), act = (action: Action) => void sendAction(action);
  const side = view.roster[me]?.team;
  const head = presenting ? null : <header className="ta-phone-head"><div className="ta-drawing">
    <Eyebrow>{beat ? 'Final scores' : `Drawing ${view.index + 1} of ${view.turns}`}</Eyebrow>
    {drawing && <strong>{wearing ? 'You draw' : `${name} draws`}</strong>}
    {view.teams && side !== undefined && <span className="ta-my-team" style={{ background: TEAMS[side][1] }}>Team {TEAMS[side][0]} · {view.teams[side]} avg</span>}
  </div>
    {row && <span className="ta-me" aria-label="Your score and place">{row.score}{rows[0].score > 0 && <small>{ordinal(row.place)} of {rows.length}</small>}</span>}
    {drawing && <output className="kp-numeral" data-low={seconds <= 10} aria-label="Seconds left">{seconds}</output>}</header>;
  const tune = <details className="ta-tune-fold"><summary>Glasses tuning (for whoever is setting them up)</summary><TuningPanel values={view.tuning} onChange={values => act({ kind: 'tune', values })}/></details>;
  const sit = <ToggleRow label="Leave me out of wearing the glasses" checked={mine.sit} onChange={on => act({ kind: 'sit', on })}/>;
  const hat = <Hat key={view.turn} view={view} mine={mine} sendAction={sendAction} draft={draft}/>;
  let body: ReactNode;
  if (beat) {
    const won = row?.place === 1, teams = view.teams, lead = leader(teams);
    const awards = view.awards ?? [], top = rows.slice(0, 5), shown = row && !top.includes(row) ? [...top, row] : top;
    const prizes = beat.part === 'awards' ? awards.slice(0, beat.item).reverse() : presenting ? [] : awards.filter(award => award.to === me);
    const result = teams && side !== undefined ? lead === null ? 'The teams tie!' : lead === side ? `Team ${TEAMS[side][0]} wins!` : `Team ${TEAMS[lead][0]} takes it`
      : won ? rows[1]?.place === 1 ? 'You share first!' : 'You win!' : row ? `You came ${ordinal(row.place)}` : 'Final scores';
    const title = { intro: 'That’s the evening', gallery: 'Tonight’s gallery', awards: 'Tonight’s awards', scores: result }[beat.part];
    body = <><h1 aria-live="polite">{title}</h1>
      {beat.part === 'intro' ? <div className="ta-encore">
        <img src="/games/thin-air/poster.webp" width={512} height={288} alt=""/>
        <b>{view.gallery.length ? 'Up next, tonight’s gallery' : awards.length ? 'Up next, the awards' : 'Final scores coming up'}</b>
      </div> : <Sketchbook view={view} beat={beat}/>}
      {!!prizes.length && <ul className="ta-prizes" aria-live="polite">{prizes.map(award => <li key={award.title} data-me={award.to === me}>
        <strong>{award.title}</strong>{presenting && <b>{award.to === me ? 'You' : nameOf(view, award.to)}</b>}<small>{award.note}</small>
      </li>)}</ul>}
      {!presenting && <ol className="ta-rank">{shown.map(item => <li key={item.id} data-me={item.index === me}><i>{item.place}</i><b style={{ background: item.team === undefined ? item.color : TEAMS[item.team][1] }}/><span>{item.name}</span><strong>{item.score}</strong></li>)}</ol>}
      {sit}
      {view.needsArtist && <StatusNotice>Turn off “Leave me out” to take the glasses.</StatusNotice>}
      <ArcadeButton size="lg" tone="lime" disabled={view.needsArtist} onClick={() => act({ kind: 'again', turn: view.turn })}>Play again</ArcadeButton><p className="ta-hint">Scores start again and the hat carries over.</p>{hat}{tune}</>;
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
  else if (mine.authored) body = <><SketchView view={view} key={view.turn}/><Mask mask={view.mask}/><div className="ta-got" role="status"><h1>That’s yours!</h1><p>{name} is drawing “{mine.authored}”. Sit back: you score with the artist for everyone who gets it.</p><p className="ta-gain">{view.got.length} of {view.of} got it</p></div></>;
  else body = <><SketchView view={view} key={view.turn}/><Mask mask={view.mask}/><Clues view={view}/>
    {gotIt ? <><div className="ta-got" role="status"><h1>You got it!</h1><p className="ta-gain">+{mine.points} points</p><p className="ta-hint">Keep it to yourself. {view.got.length} of {view.of} have it.</p></div>{hat}</>
      : <Guessing key={`guess-${view.turn}`} view={view} mine={mine} roundId={props.roundId} playerId={playerId} sendAction={sendAction}/>}
    {view.phase === 'paused' && <StatusNotice>Paused: waiting for the glasses. You can keep guessing.</StatusNotice>}</>;
  return <Panel className="ta-phone" data-phase={view.phase} data-finale={beat?.part}>{head}{body}</Panel>;
}
