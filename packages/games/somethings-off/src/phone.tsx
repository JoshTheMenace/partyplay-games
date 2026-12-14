import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowLeftRight, Check, Crown, Lock, Moon, Search, Sparkles, Star, Sun } from 'lucide-react';
import { ArcadeButton, StatusNotice, type GameViewProps } from '../../../party-ui/src/index';
import { forward, unpackPose } from '../../../party-xr/src/pose';
import { XrSfx } from '../../../party-xr/src/sfx';
import { SOUNDS } from './audio';
import { Curio, ChangePair } from './curio';
import { COVER, Caption, Heard, Name, Scores, tint } from './hud';
import { BAY_NAMES, COLLECTIONS, COLS, CREWS, KIND, KINDS, PAY, PER_BAY, SLOTS, THINGS, clockText, kindValue, lookName, meddled, saltOf, slotName, slotOnRay, whyNot, withPick, type Action, type Pick, type Secret, type View } from './model';
import { nameOf, revealNow, wearerName } from './show';
import { useScreen } from './store';

type Props = GameViewProps<unknown, Action, View, Secret | null>;
type Act = (action: Action) => Promise<boolean>;
const SWAP = KINDS.indexOf('swap'), BAY_ICONS = [Star, Moon, Sun];
const at = (move: Pick | undefined, slot: number) => move && (move.a === slot || move.b === slot);
const same = (a: Pick | null, b?: Pick) => !!a && !!b && a.a === b.a && a.b === b.b && a.kind === b.kind;
const vote = (turn: number, move: Pick): Action => ({ kind: 'pick', turn, slot: move.a, change: move.kind, ...(move.b === undefined ? {} : { other: move.b }) });

export function Phone(props: Props) {
  return props.playerId === props.publicView.headsetId ? null : <Controls {...props}/>;
}

function Controls({ roomId, roundId, publicView: view, privateView: secret, playerId, serverNowMs, sendAction, connected }: Props) {
  useScreen('phone', view, secret);
  const [notice, setNotice] = useState({ for: '', text: '' }), [busy, setBusy] = useState(false), sfx = useRef<XrSfx | null>(null);
  const { turn, phase, stage } = view, now = serverNowMs(), me = view.roster.findIndex(seat => seat.id === playerId);
  const wearing = view.wearer === playerId, who = wearerName(view), mine = secret?.changes.find(change => change.crew === secret.crew);
  const chapter = [roomId, roundId, playerId, turn, stage ?? phase].join('|');
  const pose = stage === 'hunt' && view.pose ? unpackPose(view.pose) : null;
  const aim = pose ? slotOnRay(pose.ray, view.scene) : -1;
  // Keep this warning visual. A whole crew's phones sounding together would give away the trick.
  const hot = !!pose && !!mine && !mine.found && !!(at(mine, aim) || at(mine, slotOnRay({ o: pose.head.p, d: forward(pose.head.q) }, view.scene)));
  useEffect(() => {
    const sound = sfx.current = new XrSfx(SOUNDS);
    return () => { sound.dispose(); sfx.current = null; };
  }, []);
  const act: Act = async action => {
    if (busy || connected === false || phase === 'paused') return false;
    setBusy(true);
    try {
      const result = await sendAction(action);
      setNotice({ for: chapter, text: result.accepted ? '' : result.reason ?? 'Try again.' });
      sfx.current?.play(result.accepted ? 'seal' : 'caught');
      return result.accepted;
    } catch {
      setNotice({ for: chapter, text: 'Lost connection. Try again.' });
      return false;
    } finally { setBusy(false); }
  };
  const error = notice.for === chapter && notice.text;
  const wrap = (children: ReactNode) => <div className="so-phone" data-phase={phase} data-stage={stage ?? 'none'} data-hot={hot} style={tint(view)}>
    <fieldset className="so-controls" disabled={busy || phase === 'paused' || connected === false} aria-busy={busy}
      onClickCapture={event => {
        if ((event.target as Element).closest('button')) {
          if (error) setNotice({ for: '', text: '' });
          sfx.current?.play('press');
        }
      }}>{children}</fieldset>
    {(connected === false || phase === 'paused') ? <div className="so-hold" role="status">{connected === false ? 'Reconnecting…' : 'Clock paused · Waiting for glasses'}</div>
      : error && <button className="so-error" type="button" onClick={() => setNotice({ for: '', text: '' })}><StatusNotice tone="error">{error} ×</StatusNotice></button>}
  </div>;
  const sheet = (children: ReactNode, art = true) => wrap(<div className="so-sheet">
    {art && <img src={COVER} alt=""/>}<div>{children}</div>
  </div>);

  if (phase === 'handoff' || phase === 'ready') return sheet(<>
    <p className="kp-eyebrow">{COLLECTIONS[view.collection].title} · {view.index + 1}/{view.turns}</p>
    {wearing ? <>
      <h1>You’re the detective!</h1>
      <p>Put the glasses on. Stay in place and look around. Mark two shelves, then pinch what changed.</p>
      <ArcadeButton size="lg" tone="lime" disabled={phase !== 'ready'} onClick={() => void act({ kind: 'start', turn })}>{phase === 'ready' ? 'Start my turn' : 'Waiting for glasses…'}</ArcadeButton>
      <ArcadeButton tone="ghost" onClick={() => void act({ kind: 'skip', turn })}>Skip my turn</ArcadeButton>
    </> : <>
      <h1><Name name={who}/> has the glasses</h1>
      <p>{view.grouped ? 'Vote on a trick with your crew. Most votes wins. First vote breaks a tie. Every voter can score.' : 'Secretly pick an exhibit and a trick. Bold changes pay more if they go unnoticed.'}</p>
      <p>Then predict the catch count and rattle decoys to fool the detective.</p>
      {now - view.phaseAt >= 12000 && <ArcadeButton tone="ghost" onClick={() => void act({ kind: 'skip', turn })}>Skip this turn</ArcadeButton>}
    </>}
  </>);

  if (phase === 'finale' || phase === 'done') return sheet(<>
    <Scores view={view} playerId={playerId} final/>
    {phase === 'finale' && <ArcadeButton size="lg" tone="lime" onClick={() => void act({ kind: 'again', turn })}>Play again</ArcadeButton>}
  </>, false);

  if (view.reveal) {
    const index = revealNow(view, now)?.index ?? -1, receipt = view.reveal.receipts[me];
    return sheet(index < view.reveal.items.length ? <Caption view={view} index={index}/> : <>
      <p className="kp-eyebrow">{view.reveal.abandoned ? 'Turn cancelled' : wearing ? 'Detective' : 'Meddler'} · {view.scores[me] ?? 0} total</p>
      <h1 className="so-gain">+{view.reveal.gains[me] ?? 0}</h1>
      {view.next && <p>{view.next === playerId ? 'You wear the glasses next!' : `Next up · ${nameOf(view, view.next)}`}</p>}
      {!view.reveal.abandoned && (wearing ? <p>{view.tally.found} caught · {view.tally.wrong} misses</p> : receipt && <>
        <p>Trick +{receipt.survival} · Dare +{receipt.dare}<br/>Bait +{receipt.bait} · Prediction +{receipt.forecast}</p>
        <p>Up to {PAY.cap} points per turn</p>
      </>)}
    </>, false);
  }
  if (!secret) return sheet(<>
    <p className="kp-eyebrow">{clockText(view.left)}</p>
    <h1>{wearing ? 'Eyes up, detective!' : 'Watch the cabinet'}</h1>
    <p>{stage === 'study' ? 'Point and pinch in the glasses to mark two shelves.' : 'Point at what changed and pinch. Hold up an open hand to scan.'}</p>
    <Heard view={view}/>
  </>);
  if (stage === 'dark') {
    const forecast = secret.forecast;
    return sheet(<>
      <p className="kp-eyebrow">Lights out · {clockText(view.left)}</p>
      <h1>{forecast === null ? 'How many will they catch?' : `Prediction locked · ${forecast}/${view.saboteurs}`}</h1>
      <p>Exact prediction earns +{PAY.forecast}</p>
      <div className="so-forecast">{Array.from({ length: view.saboteurs + 1 }, (_, n) =>
        <button type="button" key={n} data-forecast={n} aria-pressed={n === forecast} disabled={forecast !== null} onClick={() => void act({ kind: 'forecast', found: n, turn })}>{n}</button>)}</div>
      {mine && <><ChangePair before={secret.base[mine.a]} after={withPick(secret.base, mine, turn)[mine.a]}/>
        <p>{!mine.by ? 'House trick' : view.grouped ? CREWS[secret.crew] : 'Your trick'} · {KIND[KINDS[mine.kind]].label}</p></>}
    </>, false);
  }
  return wrap(<Desk key={chapter} {...{ chapter, view, secret, act, aim, hot }}/>);
}
type Draft = { tab: number; slot: number; swap: boolean };
function restore(chapter: string, initial: number): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem('so-draft') ?? 'null');
    if (saved?.chapter === chapter && BAY_NAMES[saved.tab] && Number.isInteger(saved.slot) && saved.slot >= -1 && saved.slot < SLOTS) return saved;
  } catch { /* A private browser may deny storage. */ }
  return { tab: Math.floor(initial / PER_BAY), slot: -1, swap: false };
}

function Desk({ chapter, view, secret, act, aim, hot }: { chapter: string; view: View; secret: Secret; act: Act; aim: number; hot: boolean }) {
  const { turn, collection } = view, hunt = view.stage === 'hunt', crew = view.grouped && !hunt;
  const mine = secret.changes.find(change => change.crew === secret.crew), pick = secret.pick;
  const [{ tab, slot, swap }, setDraft] = useState(() => restore(chapter, (hunt ? mine : pick)?.a ?? PER_BAY));
  const select = (slot: number, swap = false) => setDraft({ tab, slot, swap });
  useEffect(() => {
    try { sessionStorage.setItem('so-draft', JSON.stringify({ chapter, tab, slot, swap })); } catch { /* In-memory only. */ }
  }, [chapter, tab, slot, swap]);
  const choose = async (choice: Pick) => {
    if (await act(vote(turn, choice))) select(-1);
  };
  const occupied = (index: number) => secret.changes.find(c => at(c, index));
  const blocked = (index: number) => {
    const move = occupied(index);
    return !!(move && (move.crew !== secret.crew || hunt && (move.found || secret.dared)) || view.accused.includes(index) || secret.decoys.some(decoy => decoy.slot === index));
  };
  const look = slot >= 0 ? secret.now[slot] : null, kinds = !!look && !swap && !hunt;
  const complete = hunt && view.tally.found === view.saboteurs;
  const canDare = !!mine && !mine.found && !secret.dared;
  const dare = canDare && slot >= 0 && at(mine, slot), hasVote = same(pick, mine);
  const taken = slot >= 0 && blocked(slot);
  const slots = crew ? secret.slots : Array.from({ length: PER_BAY }, (_, index) => tab * PER_BAY + index);
  const goal = hunt ? complete ? 'Clean sweep!' : hot ? 'They’re onto you!' : !secret.left ? 'Watch the hunt' : mine?.found ? 'Caught! Try bait' : 'Rattle a decoy' :
    swap ? 'Swap with…' : kinds ? THINGS[look[0]].name : pick ? crew ? 'Vote saved' : 'Trick saved' : crew ? 'Vote on a trick' : 'Pick an exhibit';
  const sub = hunt ? `${view.tally.found}/${view.saboteurs} caught · ${secret.left} ${secret.left === 1 ? 'rattle' : 'rattles'}` :
    crew ? `${CREWS[secret.crew]} · ${secret.members} voters` : COLLECTIONS[collection].title;
  const status = (choice: Pick) => `${KIND[KINDS[choice.kind]].label} · ${THINGS[secret.base[choice.a][0]].name}`;
  const menu = kinds ? <div className="so-grid so-kinds">
    {KINDS.map((kind, index) => {
      const why = whyNot(kind, look), choice = { a: slot, kind: index }, on = same(pick, choice);
      const points = kindValue(index, collection);
      return <button type="button" key={kind} data-kind={kind} aria-pressed={on}
        disabled={!!why || taken || on} title={why ?? KIND[kind].hint}
        onClick={() => index === SWAP ? select(slot, true) : void choose(choice)}>
        {index === SWAP ? <ArrowLeftRight/> : <Curio look={why ? look : meddled(look, kind, saltOf(slot, turn))}/>}
        <b>{KIND[kind].label}</b>
        <span className="so-value" data-featured={points > KIND[kind].value}>{why ? <Lock/> : `+${points}`}</span>
      </button>;
    })}
  </div> : <div className="so-grid" data-crew={crew}>
    {slots.map(index => {
      const busy = blocked(index), own = at(mine, index), aimed = aim === index && hunt, mark = view.seals.some(([shelf]) => shelf === Math.floor(index / COLS));
      const Bay = BAY_ICONS[Math.floor(index / PER_BAY)], selected = slot === index, mineNow = hunt ? own : at(pick ?? undefined, index);
      const decoy = secret.decoys.find(entry => entry.slot === index);
      return <button type="button" key={index} data-slot={index} data-aimed={aimed} data-voted={mineNow} data-marked={mark}
        aria-label={`${slotName(index)} · ${lookName(secret.now[index])}${busy ? ' · taken' : ''}${mark ? ' · marked' : ''}`}
        aria-pressed={selected} disabled={busy || swap && selected || complete || hunt && !secret.left}
        onClick={() => swap ? void choose({ a: slot, b: index, kind: SWAP }) : select(index)}>
        <Curio look={secret.now[index]}/>
        {crew && <span className="so-item-label">{THINGS[secret.now[index][0]].name}</span>}
        {crew && <Bay className="so-bay-mark"/>}
        {aimed && <Search className="so-eye" aria-label="In their sights"/>}
        {decoy ? <span className="so-tag so-bait">{decoy.noticed ? '+1' : `${Math.ceil(decoy.left / 1000)}s`}</span> :
          busy ? <Lock className="so-tag"/> : mineNow ? <Check className="so-tag"/> : crew && own ? <Crown className="so-tag"/> : null}
      </button>;
    })}
    {crew && slots.length === 5 && <div className="so-tip">
      <Sparkles aria-hidden="true"/><strong>+1 bonus</strong>
      <span>{COLLECTIONS[collection].bonus.map(kind => KIND[kind].label).join(' or ')}</span>
    </div>}
  </div>;
  const hint = hunt ? <>
    <ArcadeButton size="lg" tone={dare ? 'coral' : 'sun'} disabled={complete || !look || !!secret.cool || !secret.left || taken}
      onClick={async () => { if (await act({ kind: 'rattle', turn, slot })) select(-1); }}>
      {complete ? 'Hunt complete' : !secret.left ? 'Rattles spent' : secret.cool ? `Next rattle · ${Math.ceil(secret.cool / 1000)}s` : !look ? 'Choose a target' : taken ? 'Pick another' : dare ? 'Dare · Rattle your trick' : `Bait · ${THINGS[look[0]].name}`}
    </ArcadeButton>
    <p>{complete || !secret.left ? `Bait +${secret.bait} · Predicted ${secret.forecast ?? '—'}/${view.saboteurs}` :
      taken ? 'Choose an unclaimed decoy' :
      dare ? `+${PAY.dare} if your trick survives` : look ? 'Bait · +1 if aimed at, +3 if accused in 8s' :
      secret.bait ? `Bait +${secret.bait} · Choose another` : canDare ? 'Bait +1 to +3 · Dare your own trick +1' :
      secret.dared && !mine?.found ? 'Dare sent · +1 if your trick survives' : 'Bait +1 if aimed at, +3 if accused in 8s'}</p>
  </> : swap ? <p>Pick a second exhibit to trade places.</p> : kinds ?
    <p>{taken ? 'Taken. Go back and pick another.' : 'Tap a trick. Earn its points if it stays hidden.'}</p> :
    crew && mine ? <>
      <p>{pick && !hasVote ? `You · ${status(pick)}` : pick ? `${mine.votes} backing ${status(mine)}` : 'Join the lead or pick your own trick.'}</p>
      {!hasVote && <ArcadeButton tone="sun" onClick={() => void choose(mine)}>Back {status(mine)} ({mine.votes})</ArcadeButton>}
      {hasVote && <p>Every voter shares the reward.</p>}
    </> : pick ? <p><b>{status(pick)} · +{kindValue(pick.kind, collection)}</b> if missed. Tap to change.</p> :
      <p>{crew ? 'Choose an exhibit, then vote for a trick.' : 'Pick a trick next. Gold shelves count changes.'}</p>;

  return <div className="so-desk" data-crew={crew}>
    <header>
      <div><p>{sub}</p><h1>{goal}</h1></div>
      <output className="kp-numeral" data-low={view.left < 5000}>{clockText(view.left)}</output>
    </header>
    <div className="so-rack">
      {(kinds || swap) ? <button className="so-back" type="button" onClick={() => swap ? select(slot) : select(-1)}><ArrowLeft/> {swap ? 'Tricks' : 'Exhibits'}</button> :
        crew ? <p className="so-crew-line">Most votes wins · First vote breaks ties</p> : null}
      {!kinds && !crew && <div className="so-bays">{BAY_NAMES.map((name, i) => {
        const Icon = BAY_ICONS[i];
        return <button type="button" key={name} data-bay={i} aria-pressed={tab === i} onClick={() => setDraft({ tab: i, slot: swap ? slot : -1, swap })}><Icon/>{name}</button>;
      })}</div>}
      {menu}
    </div>
    <footer>{hint}</footer>
  </div>;
}
