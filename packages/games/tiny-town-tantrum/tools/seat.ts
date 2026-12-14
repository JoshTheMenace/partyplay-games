/** Off-camera QA driver. Uses the same room protocol, Route input and skip action as the two visible phones. */
import { WebSocket } from 'ws';
import type { RoomView } from '../../../party-contract/src/protocol';
import type { View } from '../src/model';

export const longName = (i: number) => String(i + 1).padStart(2, '0') + (i % 2 ? 'M' : 'W').repeat(14);

export function joinDriver(base: string, code: string, name: string, fail: (reason: string) => void) {
  const url = new URL('/ws', base); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(url);
  let id = '', lobbyId = '', roundId = '', seq = 0, action = 0, last = -Infinity, settled = false;
  const send = (type: string, data: object) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ v: '1.0', type, ...data }));
  };
  const seat = {
    name, get id() { return id; }, close() { socket.close(); },
    skip(turn: number) { send('game.action', { roundId, actionId: String(++action), retireThrough: action - 1, payload: { kind: 'skip', turn } }); },
  };
  return new Promise<typeof seat>((resolve, reject) => {
    const timeout = setTimeout(() => error('No lobby acknowledgement'), 15000);
    const error = (reason: string) => {
      if (settled) { fail(`${name} · ${reason}`); return; }
      clearTimeout(timeout); socket.close(); reject(Error(reason));
    };
    socket.on('error', err => error(err.message));
    socket.on('open', () => send('room.join', { code, name }));
    socket.on('message', raw => {
      const packet = JSON.parse(raw.toString());
      if (packet.type === 'error' || packet.type === 'action.ack' && !packet.accepted) { error(packet.reason); return; }
      if (packet.type === 'room.welcome') id = packet.playerId;
      if (packet.room && id) {
        const room: RoomView = packet.room, self = room.players.find(player => player.id === id);
        if (room.phase === 'lobby' && room.lobbyId && room.lobbyId !== lobbyId) {
          lobbyId = room.lobbyId; send('room.ready', { ready: true, lobbyId });
        }
        if (!settled && self?.ready) { clearTimeout(timeout); settled = true; resolve(seat); }
      }
      if (packet.type === 'round.prepare') {
        roundId = packet.roundId; seq = action = 0; last = -Infinity;
        send('round.ready', { roundId });
      }
      if (packet.type === 'game.snapshot' && roundId === packet.roundId) {
        const view: View = packet.publicView;
        if (view.phase === 'live' && view.wearer !== id && packet.serverTime - last >= 140) {
          last = packet.serverTime;
          send('input.state', { roundId, seq: ++seq, payload: { k: 'd', x: 0, z: 0, b: 0, route: true } });
        }
      }
    });
  });
}
