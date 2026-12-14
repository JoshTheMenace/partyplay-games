/** Per-game, server-only memory. Each room keeps at most one current roster, with waiting players first. */
export type XrRotation = { order: string[]; waiting: number };

export function createXrRotationStore(limit = 200) {
  const rooms = new Map<string, { roundId: string; rotation: XrRotation }>();
  return {
    start({ roomId, roundId }: { roomId: string; roundId: string }, seeded: readonly string[]): XrRotation {
      const room = rooms.get(roomId), previous = room?.roundId === roundId ? undefined : room?.rotation;
      // Preserve the queue across rounds. New arrivals follow those still waiting and precede repeats.
      const newcomers = new Set(seeded);
      const waiting = previous?.order.slice(0, previous.waiting).filter(id => newcomers.delete(id)) ?? [];
      const served = previous?.order.slice(previous.waiting).filter(id => newcomers.delete(id)) ?? [];
      const rotation = { order: [...waiting, ...newcomers, ...served], waiting: waiting.length + newcomers.size };
      rooms.delete(roomId);
      rooms.set(roomId, { roundId, rotation });
      if (rooms.size > limit) rooms.delete(rooms.keys().next().value!);
      return rotation;
    },
    clear() { rooms.clear(); },
  };
}

/** Call when this person actually receives the handoff. Passing still moves the queue forward. */
export function offerXrTurn(rotation: XrRotation, id: string) {
  const { order } = rotation, at = order.indexOf(id);
  if (at < 0) return;
  if (!rotation.waiting) rotation.waiting = order.length;
  if (at < rotation.waiting) rotation.waiting--;
  order.splice(at, 1);
  order.push(id);
}
