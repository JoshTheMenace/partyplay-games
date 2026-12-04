/** The plan of the house on a gremlin's phone: where everyone is, what is lying in wait, and the vents it can run to. */
import type { PointerEvent } from 'react';
import { CHASM, DOORS, DUCTS, NODES, PLAN, ROOMS, TRAPDOOR, VENTS, crawl, crawlAt, doorOpen, ventNear } from './house';
import type { View } from './model';

const W = PLAN.x1 - PLAN.x0, H = PLAN.z1 - PLAN.z0, at = { x: 0, y: 0, z: 0, yaw: 0 };
export function PlanMap({ view, nowMs, me, onVent, className = '' }: { view: View; nowMs: number; me?: string | null; onVent?(vent: number): void; className?: string }) {
  const mine = view.gremlins.find(gremlin => gremlin.id === me), wearer = NODES[view.wearer.node];
  // A thumb is bigger than a vent on this plan: a tap anywhere picks the vent nearest to it.
  const tap = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect(), x = PLAN.x0 + (event.clientX - box.left) / box.width * W, z = PLAN.z0 + (event.clientY - box.top) / box.height * H, vent = ventNear(x, z);
    if (onVent && Math.hypot(VENTS[vent].x - x, VENTS[vent].z - z) < 2.6) onVent(vent);
  };
  return <svg className={`wg-plan ${className}`} viewBox={`${PLAN.x0} ${PLAN.z0} ${W} ${H}`} role="group" aria-label="Plan of the house. Tap a vent to run there." onPointerDown={tap}>
    {ROOMS.map(room => <polygon key={room.id} className="wg-plan-room" data-here={mine && VENTS[mine.vent].room === room.id} points={room.poly.map(point => point.join(',')).join(' ')} style={{ fill: room.tone }}/>)}
    <rect className="wg-plan-pit" x={CHASM.x0} y={10.1} width={CHASM.x1 - CHASM.x0} height={7.6}/>{view.machines.bridge === 1 && <rect className="wg-plan-bridge" x={CHASM.x0 - .1} y={CHASM.z - .55} width={CHASM.x1 - CHASM.x0 + .2} height={1.1}/>}
    {view.machines.trap === 1 && <rect className="wg-plan-pit" x={TRAPDOOR.x0} y={TRAPDOOR.z0} width={TRAPDOOR.x1 - TRAPDOOR.x0} height={TRAPDOOR.z1 - TRAPDOOR.z0}/>}
    {DUCTS.map((duct, index) => <line key={index} className="wg-plan-duct" x1={duct.a[0]} y1={duct.a[2]} x2={duct.b[0]} y2={duct.b[2]}/>)}
    {DOORS.map((door, index) => <circle key={index} className="wg-plan-door" data-open={doorOpen(index, view.machines) && (door.b !== 'out' || !!view.openAt)} cx={door.at[0]} cy={door.at[1]} r={.42}/>)}
    {ROOMS.map(room => { const spots = NODES.filter(node => node.room === room.id), x = spots.reduce((sum, node) => sum + node.x, 0) / spots.length, z = spots.reduce((sum, node) => sum + node.z, 0) / spots.length; return <text key={room.id} className="wg-plan-name" x={x} y={z + (room.id === 'rotunda' ? 1.5 : .3)}>{room.id === 'passage' ? 'Passage' : room.name}</text>; })}
    {view.cogs.map(node => <circle key={node} className="wg-plan-cog" cx={NODES[node].x} cy={NODES[node].z} r={.42}/>)}
    {view.traps.map(trap => <g key={trap.id} className="wg-plan-trap" data-kind={trap.kind} data-mine={trap.by === me} transform={`translate(${NODES[trap.node].x} ${NODES[trap.node].z})`}><circle r={.5}/><text y={.28}>{trap.kind === 'boo' ? '!' : trap.kind === 'goo' ? '~' : '?'}</text></g>)}
    {view.bugs.map(bug => <circle key={bug.id} className="wg-plan-bug" cx={bug.x} cy={bug.z} r={.36}/>)}
    {VENTS.map((vent, index) => <circle key={index} className="wg-plan-vent" data-mine={mine?.vent === index} cx={vent.x - vent.nx * .25} cy={vent.z - vent.nz * .25} r={.55} role="button" tabIndex={onVent ? 0 : -1} aria-label={`Vent in the ${ROOMS.find(room => room.id === vent.room)!.name}`} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') onVent?.(index); }}/>)}
    {view.gremlins.map(gremlin => {
      const vent = VENTS[gremlin.vent]; let x = vent.x - vent.nx * .25, z = vent.z - vent.nz * .25;
      if (nowMs < gremlin.arriveAt) { crawlAt(crawl(gremlin.from, gremlin.vent), (nowMs - gremlin.leftAt) / Math.max(1, gremlin.arriveAt - gremlin.leftAt), at); x = at.x; z = at.z; }
      return <circle key={gremlin.id} className="wg-plan-gremlin" data-me={gremlin.id === me} data-dazed={nowMs < gremlin.dazedUntil} cx={x} cy={z} r={gremlin.id === me ? .62 : .45} style={{ fill: gremlin.color }}/>;
    })}
    <g className="wg-plan-wearer" transform={`translate(${wearer.x} ${wearer.z})`}><circle className="wg-plan-pulse" r={1.1}/><circle r={.55}/></g>
  </svg>;
}
