/** A person's phone: type guesses while someone draws, see the reveal and the scores, start a rematch. Portrait first. */
import { useEffect, useState, type FormEvent } from 'react';
import { ArcadeButton, Eyebrow, Panel, StatusNotice, TextInput, type GameViewProps } from '../../../party-ui/src/index';
import { Mask, standings } from './hud';
import { GUESS_MAX, type Action, type PrivateView, type PublicView, type WireInput } from './types';

type Props = GameViewProps<WireInput, Action, PublicView, PrivateView>;
const VERDICT = { wrong: 'Not it', close: 'So close!', correct: 'Got it!' } as const;

function Guessing({ view, mine, roundId, playerId, sendAction }: Pick<Props, 'roundId' | 'playerId' | 'sendAction'> & { view: PublicView; mine: Extract<PrivateView, { seat: 'phone' }> }) {
  // The half-typed guess survives a reload, scoped to this seat and turn.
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

export function Phone(props: Props) {
  const { publicView: view, privateView, playerId, sendAction } = props;
  // The glasses' own page shows the scene and its Enter button; there is nothing to add here.
  if (!playerId || privateView?.seat !== 'phone' || playerId === view.headsetId) return null;
  const me = view.roster.findIndex(seat => seat.id === playerId), wearing = view.wearer === playerId, name = view.roster.find(seat => seat.id === view.wearer)?.name ?? 'Someone';
  const drawing = view.phase === 'live' || view.phase === 'paused', seconds = Math.ceil(view.remainingMs / 1000), guessers = view.roster.length - 1;
  const head = <header className="ta-phone-head"><Eyebrow>Turn {view.index + 1} of {view.turns}{drawing ? ` · ${wearing ? 'you draw' : `${name} draws`}` : ''}</Eyebrow>{drawing && <output className="kp-numeral" data-low={seconds <= 10} aria-label="Seconds left">{seconds}</output>}</header>;
  if (view.phase === 'finale') {
    const rows = standings(view).filter(row => !row.bot), best = rows[0]?.score ?? 0;
    return <Panel className="ta-phone">{head}<h1>{view.scores[me] === best ? 'You win!' : 'Final scores'}</h1>
      <ol className="ta-rank">{rows.map(row => <li key={row.id} data-me={row.id === playerId}><b style={{ background: row.color }}/><span>{row.name}</span><strong>{row.score}</strong></li>)}</ol>
      <ArcadeButton size="lg" tone="lime" onClick={() => void sendAction({ kind: 'again', turn: view.turn })}>Play again</ArcadeButton><p className="ta-hint">Keeps the glasses on: no need to set up again.</p></Panel>;
  }
  if (view.phase === 'recap') return <Panel className="ta-phone">{head}<p className="ta-label">It was</p><h1 className="ta-answer">{view.word}</h1>
    <p className="ta-gain" data-zero={!view.gains?.[me]}>{view.gains?.[me] ? `+${view.gains[me]} points` : wearing ? 'Nobody got it this time' : 'No points this turn'}</p>
    <p className="ta-hint">{view.got.length} of {guessers} got it. You have {view.scores[me]} points.</p></Panel>;
  // Passing keeps the same place in both phases, so a tap never lands on a button that has just changed meaning.
  const pass = <ArcadeButton tone="ghost" onClick={() => void sendAction({ kind: 'skip', turn: view.turn })}>Not this time: pass the glasses on</ArcadeButton>;
  if (wearing) return <Panel className="ta-phone">{head}
    {view.phase === 'handoff' ? <><h1>You’re up!</h1><p>Put on the glasses. Leave this phone face down.</p>{pass}</>
      : view.phase === 'ready' ? <><h1>Pick your word</h1><p>Pinch “I am {name}” in the glasses, then pinch one of the three words.</p>{pass}<ArcadeButton tone="ghost" onClick={() => void sendAction({ kind: 'go', turn: view.turn })}>Pinch not working? Start with a surprise word</ArcadeButton></>
        : <><h1>Draw!</h1><p>Pinch and hold to draw in the air. No letters, no numbers.</p><p className="ta-gain">{view.got.length} of {guessers} got it</p></>}</Panel>;
  if (!drawing) return <Panel className="ta-phone">{head}<h1>{view.phase === 'handoff' ? `${name} is up next` : `${name} is choosing…`}</h1><p>Get your thumbs ready. You guess as soon as the drawing starts on the TV.</p></Panel>;
  return <Panel className="ta-phone">{head}<Mask mask={view.mask}/>
    {privateView.points !== null ? <div className="ta-got" role="status"><h1>You got it!</h1><p className="ta-gain">+{privateView.points} points</p><p className="ta-hint">Keep it to yourself and enjoy the rest. {view.got.length} of {guessers} have it.</p></div>
      : <Guessing key={view.turn} view={view} mine={privateView} roundId={props.roundId} playerId={playerId} sendAction={sendAction}/>}
    {view.phase === 'paused' && <StatusNotice>Paused: waiting for the glasses. You can keep guessing.</StatusNotice>}</Panel>;
}
