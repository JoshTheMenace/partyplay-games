/**
 * The DOM pieces of an XR game: the lobby where a device says "I am the glasses", the 2D panel on the headset's page
 * (Enter, errors, the stand-in label), and the TV's visor frame. Shell primitives and tokens; styles are scoped `pxr-`.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { MAX_ROOM_PLAYERS } from '../../party-contract/src/index';
import { ArcadeButton, Eyebrow, Panel, StatusNotice, usePhoneOrientation, type LobbyViewProps } from '../../party-ui/src/index';
import type { XrHeadset, XrHeadsetState } from './headset';
import { XR_INSET } from './layers';
import { isStandInSeat, splitXrSeats } from './seats';
import { xrModeFor, xrSupport, type XrSupport } from './session';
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
export function XrHeadsetPanel({ headset, title, controls, children }: { headset: XrHeadset | null; title: string; controls?: ReactNode; children?: ReactNode }) {
  const state = useXrHeadset(headset);
  if (!headset || !state) return null;
  const { link, support, enters, standIn } = state, kind = enters === 'ar' ? 'AR' : 'VR';
  return <div className="pxr-headset" data-xr-status={link.status} data-xr-standin={standIn}>
    {standIn ? <details className="pxr-standin"><summary>Stand-in headset</summary><span>{controls ?? 'Aim with the mouse or a finger. Click or tap to pinch. Look around with a right drag, two fingers or arrow keys. Use WASD to lean and R or F for height.'}</span></details>
      : link.status === 'presenting' ? <div className="pxr-enter"><p>You are inside {title}. Take the glasses off or leave the session to come back here.</p><ArcadeButton tone="ghost" onClick={() => headset.exit()}>Leave {kind}</ArcadeButton></div>
      : <div className="pxr-enter"><p>{enters ? `Point at Enter and touch your thumb and index finger together to pinch.` : 'Checking this device…'}</p><ArcadeButton size="xl" tone="lime" disabled={!enters || link.status === 'starting'} onClick={() => void headset.enter()}>{link.status === 'starting' ? 'Starting…' : `Enter ${kind}`}</ArcadeButton></div>}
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
  /** Optional guidance for the host. Pass `null` to omit the note. */
  note?: ReactNode;
};
/**
 * Lobby for every screen of an XR game. The TV explains how to bring the glasses in and shows who is what. A device that
 * can open an immersive session and is not phone-shaped offers itself as the glasses with one tap; any device can be a
 * stand-in headset. Whoever joins as the glasses is the player who wears them, for the whole game; people on phones just
 * tap Ready and are never offered the glasses.
 */
export function XrLobbyView<Settings>({ title, prefer, phones, players, playerId, isHost, connected, maxPlayers, cover, xrJoin, error, onChoice, onReady, children, note }: XrLobbyProps<Settings>) {
  const me = players.find(player => player.id === playerId), { headset, people } = splitXrSeats(players.filter(player => !player.standby)), mine = !!me && headset?.id === me.id;
  const [support, setSupport] = useState<XrSupport | null>(null);
  const { secureUrl, localHost } = xrJoin ?? {};
  const claiming = useRef(false), { phone } = usePhoneOrientation();
  useEffect(() => {
    let live = true;
    if (playerId) void xrSupport().then(value => { if (live) setSupport(value); });
    return () => { live = false; };
  }, [playerId]);
  const claim = (standIn: boolean) => { claiming.current = true; onChoice({ xr: 'headset', standIn }); };
  // Wait for the room to confirm. A second device racing us for the glasses must never accidentally ready as a phone.
  useEffect(() => {
    if (!connected || headset && !mine) claiming.current = false;
    if (!mine || !claiming.current) return;
    claiming.current = false;
    if (!me.ready) onReady(true);
  }, [connected, headset, mine, me, onReady]);
  const query = new URLSearchParams(location.search), code = query.get('join') ?? '';
  const standInInvite = !!code && query.get('standIn') === '1';
  const immersive = support && xrModeFor(support, { prefer });
  const suggest = !!me && !headset && !me.ready && (standInInvite || !!immersive && !phone);
  const roomFull = players.length >= MAX_ROOM_PLAYERS;
  const phoneLimit = (maxPlayers ?? MAX_ROOM_PLAYERS) - 1;
  const readyPhones = people.filter(p => p.ready).length, full = !me?.ready && readyPhones >= phoneLimit;
  if (!me) return <Panel className="pxr-lobby pxr-lobby-display">
    <div className="pxr-lobby-seats">
      <div data-filled={!!headset?.ready}><Eyebrow>The glasses</Eyebrow><strong>{headset?.name ?? (roomFull ? 'Use a joined device' : 'Join on one device')}</strong><span>{headset ? `${isStandInSeat(headset) ? 'Stand-in' : 'XR glasses'} · ${!headset.connected ? 'disconnected' : headset.ready ? 'ready' : 'waiting for Ready'}` : 'Choose “This device is the glasses”.'}</span></div>
      <div data-filled={readyPhones > 0}><Eyebrow>On phones</Eyebrow><strong>{people.length > 3 ? `${readyPhones} of ${Math.min(phoneLimit, people.length)} ready` : people.map(player => player.name).join(', ') || 'Friends or bots'}</strong><span>{headset ? `${headset.name} wears the glasses for the whole game. Everyone else joins by phone.` : 'Whoever joins as the glasses wears them for the whole game. Everyone else joins by phone.'}</span></div>
    </div>
    {!headset && !roomFull && <div className="pxr-steps">
      {secureUrl ? <p>Open <code>{secureUrl}</code> on the glasses and join with this room’s code.</p>
        : localHost ? <p>For real glasses, finish this room, stop hosting and open <b>Start PartyPlay XR.command</b>.</p>
        : <p>Real glasses need a secure connection. Start the server with <code>--https</code> on your local network.</p>}
      <p>Playing without glasses? {isHost ? <>Select <b>Open stand-in setup</b> or join on a spare screen. </> : null}Choose <b>Stand-in headset</b> and aim with a mouse or a finger.</p>
    </div>}
    {isHost && (note === undefined ? <p className="pxr-lobby-note">The TV shows the game. Your camera feed stays private.</p> : note)}
    {children}
  </Panel>;
  return <Panel className="pxr-lobby pxr-lobby-seat" data-code={code}>
    {cover && <img className="pxr-lobby-cover" src={cover} alt="" width="640" height="360"/>}
    <div className="pxr-seat-copy">
    {mine ? <>
      <Eyebrow>{isStandInSeat(me) ? 'Stand-in headset' : 'This device is the glasses'}</Eyebrow>
      <h1>{me.ready ? 'Glasses ready.' : 'Almost there.'}</h1>
      <p>You wear the glasses for the whole game, {me.name}. {isStandInSeat(me) ? `${standInInvite ? 'Keep both windows visible and start on the TV.' : 'This is the wearer’s screen.'} When ${title} starts, aim with the mouse or a finger and click or tap to pinch.` : `When ${title} starts, put the glasses on and pinch ${immersive ? 'Enter ' + immersive.toUpperCase() : 'Enter AR or Enter VR'}.`}</p>
      <div className="kp-row"><ArcadeButton size="lg" tone={me.ready ? 'ghost' : 'lime'} disabled={!connected} onClick={() => onReady(!me.ready)}>{me.ready ? 'Not ready' : 'Ready'}</ArcadeButton>{!me.ready && <ArcadeButton size="lg" tone="ghost" disabled={!connected} onClick={() => onChoice({ xr: 'phone' })}>Use as a phone instead</ArcadeButton>}</div>
    </> : <>
      <Eyebrow>{title}</Eyebrow>
      <h1>{me.ready ? `You’re in, ${me.name}.` : me.standby ? 'This device is watching.' : `Ready, ${me.name}?`}</h1>
      <p>{suggest ? standInInvite ? 'Choose the stand-in here. Keep both windows visible and start on the TV.' : 'This device supports XR. Are you wearing the glasses?' : me.standby && !full ? 'Tap Ready to play on this phone.' : phones}</p>
      {full ? <p role="status">{!headset && roomFull ? 'All seats are taken. Choose the glasses on a joined device, or close this page and ask the host to remove your seat.' : headset ? 'Phone seats are full. You can watch this round.' : 'Phone seats are full. You can watch or join as the glasses.'}</p>
        : me.ready && <p className="pxr-wait" role="status">{!headset ? roomFull ? 'Waiting for a joined device to choose the glasses seat.' : 'Waiting for someone to join as the glasses.' : !headset.ready ? 'Waiting for the glasses to get ready.' : `${headset.name} has the glasses. Watch the TV for the start.`}</p>}
      {suggest && <ArcadeButton size="xl" tone="lime" disabled={!connected} onClick={() => claim(standInInvite)}>{standInInvite ? 'Stand-in headset (no XR)' : 'These are the glasses'}</ArcadeButton>}
      <div className="kp-row"><ArcadeButton size={suggest && !headset ? 'lg' : 'xl'} tone={me.ready ? 'ghost' : suggest && !headset ? 'ghost' : 'lime'} disabled={!connected || full} onClick={() => onReady(!me.ready)}>{me.ready ? 'Not ready' : full ? 'Phone seats full' : 'I’m on a phone · Ready'}</ArcadeButton></div>
      {!me.ready && !headset && !standInInvite && <details className="pxr-more" open={full && roomFull || undefined}><summary>This device is the glasses</summary><div className="kp-row">
        {immersive && !suggest && <ArcadeButton tone="sky" disabled={!connected} onClick={() => claim(false)}>XR glasses</ArcadeButton>}
        <ArcadeButton tone="grape" disabled={!connected} onClick={() => claim(true)}>Stand-in headset (no XR)</ArcadeButton>
      </div><p className="kp-muted">{immersive ? 'Stand-in plays the wearer’s seat on this screen, for a try-out with no glasses.' : support?.secure === false ? 'This page is not https, so XR is unavailable here. A stand-in plays the wearer’s seat on this screen.' : 'This browser has no immersive XR. A stand-in plays the wearer’s seat on this screen.'}</p></details>}
    </>}
    {error && <StatusNotice tone="error">{error}</StatusNotice>}
    </div>
  </Panel>;
}
