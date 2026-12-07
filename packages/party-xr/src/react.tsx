/**
 * The DOM pieces of an XR game: the lobby where a device says "I am the glasses", the 2D panel on the headset's page
 * (Enter, errors, the stand-in label), and the TV's visor frame. Shell primitives and tokens; styles are scoped `pxr-`.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ArcadeButton, Eyebrow, Panel, StatusNotice, usePhoneOrientation, type LobbyViewProps } from '../../party-ui/src/index';
import type { XrHeadset, XrHeadsetState } from './headset';
import { XR_INSET } from './layers';
import { isStandInSeat, splitXrSeats } from './seats';
import { xrSupport, type XrSupport } from './session';
import './xr.css';

/**
 * A value that changes at snapshot rate, handed on at most every `everyMs`: for DOM that sits over a 3D canvas. Thirty DOM
 * updates a second cost a TV real frame time; a HUD reads fine at ten.
 */
export function useSlowed<T>(value: T, everyMs = 100): T {
  const [shown, setShown] = useState(value), latest = useRef(value), last = useRef(0);
  latest.current = value;
  useEffect(() => {
    const wait = everyMs - (performance.now() - last.current);
    if (wait <= 0) { last.current = performance.now(); setShown(value); return; }
    const timer = setTimeout(() => { last.current = performance.now(); setShown(latest.current); }, wait);
    return () => clearTimeout(timer);
  }, [value, everyMs]);
  return shown;
}
/** Live state of a mounted headset (null until it mounts). */
export function useXrHeadset(headset: XrHeadset | null): XrHeadsetState | null {
  return useSyncExternalStore(headset ? headset.subscribe : subscribeNothing, () => headset ? headset.getState() : null);
}
const subscribeNothing = () => () => {};

/**
 * Put next to the headset seat's canvas. Before a session it offers Enter (a real click, as WebXR requires); on a
 * stand-in it labels the view as a preview and explains the controls. None of it is visible inside the session.
 */
export function XrHeadsetPanel({ headset, title, children }: { headset: XrHeadset | null; title: string; children?: ReactNode }) {
  const state = useXrHeadset(headset);
  if (!headset || !state) return null;
  const { link, support, enters, standIn } = state, kind = enters === 'ar' ? 'AR' : 'VR';
  return <div className="pxr-headset" data-xr-status={link.status} data-xr-standin={standIn}>
    {standIn ? <details className="pxr-standin"><summary>Stand-in headset · preview</summary><span>Move to aim, click or tap to pinch. Right-drag, two fingers or arrow keys look around. W A S D lean, R / F stand and duck.</span></details>
      : link.status === 'presenting' ? <div className="pxr-enter"><p>You are inside {title}. Take the glasses off or leave the session to come back here.</p><ArcadeButton tone="ghost" onClick={() => headset.exit()}>Leave {kind}</ArcadeButton></div>
      : <div className="pxr-enter"><p>{enters ? `Put the glasses on, then pinch this button.` : 'Checking this device…'}</p><ArcadeButton size="xl" tone="lime" disabled={!enters || link.status === 'starting'} onClick={() => void headset.enter()}>{link.status === 'starting' ? 'Starting…' : `Enter ${kind}`}</ArcadeButton></div>}
    {link.error && <StatusNotice tone="error">{link.error}</StatusNotice>}
    {!standIn && !support.secure && <StatusNotice tone="error">This page is not https, so the browser hides XR. Open the https address shown on the TV.</StatusNotice>}
    {children}
  </div>;
}

/**
 * Over the TV's mirror canvas (same parent, so the inset border lines up): a visor-style frame that says whose eyes the
 * room is looking through, the border of the outside view, and the game's own HUD as children.
 */
export function XrMirrorFrame({ label, inset = true, insetLabel = 'Outside view', live = true, children }: { label: string; inset?: boolean; insetLabel?: string; live?: boolean; children?: ReactNode }) {
  return <div className="pxr-visor" data-live={live}>
    <div className="pxr-vignette"/><i className="pxr-corner pxr-tl"/><i className="pxr-corner pxr-tr"/><i className="pxr-corner pxr-bl"/><i className="pxr-corner pxr-br"/>
    <p className="pxr-visor-label"><span className="pxr-dot" aria-hidden="true"/>{label}</p>
    {inset && <div className="pxr-inset" style={{ right: `${XR_INSET.right * 100}%`, bottom: `${XR_INSET.bottom * 100}%`, width: `${XR_INSET.width * 100}%`, aspectRatio: String(XR_INSET.aspect) }}><span>{insetLabel}</span></div>}
    {children}
  </div>;
}

export type XrLobbyProps<Settings> = LobbyViewProps<Settings> & {
  title: string;
  /** The session the game is designed for; only words on this screen depend on it. */
  prefer: 'vr' | 'ar';
  /** What phones do, in a sentence: "Phones are the gremlins." */
  phones: string;
  /** Extra lobby content for the display (rules, settings summary). */
  children?: ReactNode;
  /** Replaces the host's "… is a prototype" line on the display; `null` shows none. Default: that line. */
  note?: ReactNode;
};
/**
 * Lobby for every screen of an XR game. The TV explains how to bring the glasses in and shows who is what. A device that
 * can open an immersive session and is not phone-shaped offers itself as the glasses with one tap; any device can be a
 * stand-in headset. People on phones just tap Ready.
 */
export function XrLobbyView<Settings>({ title, prefer, phones, players, playerId, isHost, connected, error, onChoice, onReady, children, note }: XrLobbyProps<Settings>) {
  const me = players.find(player => player.id === playerId), { headset, people } = splitXrSeats(players), mine = !!me && headset?.id === me.id;
  const [support, setSupport] = useState<XrSupport | null>(null), [secure, setSecure] = useState<{ url: string | null; port: number | null }>({ url: null, port: null }), secureUrl = secure.url, offered = useRef(false), { phone } = usePhoneOrientation();
  useEffect(() => { let live = true; void xrSupport().then(value => { if (live) setSupport(value); }); return () => { live = false; }; }, []);
  useEffect(() => { if (playerId) return; let live = true; fetch('/api/addresses').then(response => response.json()).then((data: { secureUrls?: string[]; securePort?: number | null }) => { if (live) setSecure({ url: data.secureUrls?.[0] ?? null, port: data.securePort ?? null }); }).catch(() => {}); return () => { live = false; }; }, [playerId]);
  const immersive = !!support && (support.vr || support.ar), claim = (standIn: boolean) => { onChoice({ xr: 'headset', standIn }); onReady(true); };
  // A headset browser that just joined is almost certainly the glasses: offer it once, prominently, and let the wearer confirm.
  const suggest = !!me && !headset && immersive && !phone && !me.ready;
  useEffect(() => { if (suggest && !offered.current) offered.current = true; }, [suggest]);
  const code = new URLSearchParams(location.search).get('join') ?? '';
  if (!me) return <Panel className="pxr-lobby pxr-lobby-display">
    <div className="pxr-lobby-seats">
      <div data-filled={!!headset}><Eyebrow>The glasses</Eyebrow><strong>{headset ? headset.name : 'Nobody yet'}</strong><span>{headset ? isStandInSeat(headset) ? 'Stand-in headset (preview)' : `XR glasses · ${headset.ready ? 'ready' : 'not ready'}` : 'One device must be the glasses'}</span></div>
      <div data-filled={people.length > 0}><Eyebrow>On phones</Eyebrow><strong>{people.length ? people.map(player => player.name).join(', ') : 'Nobody yet'}</strong><span>{people.length ? phones : `${phones} With nobody on a phone, computer players fill in.`}</span></div>
    </div>
    {!headset && <ol className="pxr-steps">
      <li><b>XR glasses:</b> open {secureUrl ? <code>{secureUrl.replace(/^https:\/\//, 'https://')}</code> : <em>the https address of this server</em>} in the glasses’ browser, accept the certificate warning, tap <b>Join with a code</b> and enter the room code. {!secureUrl && (secure.port ? `Its https port is ${secure.port}, but it is listening on this computer only: start it without HOST=127.0.0.1 so the glasses can reach it.` : location.protocol !== 'https:' && 'This server is running without https: restart it with --https (see docs/party-platform/XR.md).')}</li>
      <li><b>No glasses?</b> Join from any spare laptop, tablet or phone and choose <b>Stand-in headset</b>. It plays the wearer’s seat with a mouse or a finger.</li>
    </ol>}
    {isHost && (note === undefined ? <p className="pxr-lobby-note">{title} is a {prefer.toUpperCase()} prototype. The TV mirrors what the wearer sees; it receives no video.</p> : note)}
    {children}
  </Panel>;
  return <Panel className="pxr-lobby pxr-lobby-seat" data-code={code}>
    {mine ? <>
      <Eyebrow>{isStandInSeat(me) ? 'Stand-in headset · preview' : 'This device is the glasses'}</Eyebrow>
      <h1>{me.ready ? 'Glasses ready.' : 'Almost there.'}</h1>
      <p>{isStandInSeat(me) ? `This screen plays the wearer’s seat without XR. When ${title} starts, aim with the mouse or a finger and click or tap to pinch.` : `When ${title} starts, this page shows an Enter ${prefer.toUpperCase()} button. Put the glasses on and pinch it.`}</p>
      <div className="kp-row"><ArcadeButton size="lg" tone={me.ready ? 'ghost' : 'lime'} disabled={!connected} onClick={() => onReady(!me.ready)}>{me.ready ? 'Not ready' : 'Ready'}</ArcadeButton>{!me.ready && <ArcadeButton size="lg" tone="ghost" disabled={!connected} onClick={() => onChoice({ xr: 'phone' })}>Use as a phone instead</ArcadeButton>}</div>
    </> : <>
      <Eyebrow>{title}</Eyebrow>
      <h1>{me.ready ? `You’re in, ${me.name}.` : `Ready, ${me.name}?`}</h1>
      <p>{headset ? `${headset.name} is the glasses. ${phones}` : suggest ? 'This device can run XR. Is it the glasses?' : `${phones} One device still has to be the glasses.`}</p>
      {!me.ready && !headset && suggest && <ArcadeButton size="xl" tone="lime" disabled={!connected} onClick={() => claim(false)}>These are the glasses</ArcadeButton>}
      <div className="kp-row"><ArcadeButton size={suggest && !headset ? 'lg' : 'xl'} tone={me.ready ? 'ghost' : suggest && !headset ? 'ghost' : 'lime'} disabled={!connected} onClick={() => onReady(!me.ready)}>{me.ready ? 'Not ready' : 'I’m on a phone · Ready'}</ArcadeButton></div>
      {!me.ready && !headset && <details className="pxr-more"><summary>This device is the glasses</summary><div className="kp-row">
        {immersive && !suggest && <ArcadeButton tone="sky" disabled={!connected} onClick={() => claim(false)}>XR glasses</ArcadeButton>}
        <ArcadeButton tone="grape" disabled={!connected} onClick={() => claim(true)}>Stand-in headset (no XR)</ArcadeButton>
      </div><p className="kp-muted">{immersive ? 'Stand-in plays the wearer’s seat on this screen, for a try-out with no glasses.' : support?.secure === false ? 'This page is not https, so XR is unavailable here. A stand-in plays the wearer’s seat on this screen.' : 'This browser has no immersive XR. A stand-in plays the wearer’s seat on this screen.'}</p></details>}
    </>}
    {error && <StatusNotice tone="error">{error}</StatusNotice>}
  </Panel>;
}
