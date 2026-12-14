/** The plan of the house on a gremlin's phone: the ducts it runs through, where everyone is, what is lying in wait. */
import type { PointerEvent } from 'react';
import { crawlAt, type House } from './house';
import type { Gremlin, View } from './model';

const at = { x: 0, y: 0, z: 0, yaw: 0 };
/** A room's name where its hop spots are, a word to a line when the room is narrow. */
function RoomName({ house, room }: { house: House; room: House['rooms'][number] }) {
  const spots = house.nodes.filter(node => node.room === room.id), x = spots.reduce((sum, node) => sum + node.x, 0) / spots.length, z = spots.reduce((sum, node) => sum + node.z, 0) / spots.length;
  const xs = room.poly.map(point => point[0]), wide = Math.max(...xs) - Math.min(...xs), words = room.name.length * .56 > wide ? room.name.split(' ') : [room.name];
  return <text className="wg-plan-name" x={x} y={z + .3 - (words.length - 1) * .45}>{words.map((word, line) => <tspan key={line} x={x} dy={line ? .9 : 0}>{word}</tspan>)}</text>;
}
export function PlanMap({ view, house, nowMs, mine, scout, onVent, className = '' }: { view: View; house: House; nowMs: number; mine?: Gremlin; scout?: number; onVent?(vent: number): void; className?: string }) {
  const { plan, nodes, vents, machines } = house, W = plan.x1 - plan.x0, H = plan.z1 - plan.z0, wearer = nodes[view.wearer.node] ?? nodes[house.start];
  // A thumb is bigger than a vent on this plan: a tap anywhere picks the vent nearest to it.
  const tap = (event: PointerEvent<SVGSVGElement>) => {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix || !event.isPrimary || event.button !== 0) return;
    const { x, y: z } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()), vent = house.ventNear(x, z);
    if (onVent && Math.hypot(vents[vent].x - x, vents[vent].z - z) < 2.6) onVent(vent);
  };
  /** A machine's way is shut in its present position. */
  const shut = (machine: number) => { const gate = machines[machine].door !== undefined ? house.doors[machines[machine].door!].gate : house.edges.find(edge => edge.gate?.m === machine)?.gate; return !!gate?.shut.includes(view.machines[machine]); };
  const points = (poly: readonly (readonly [number, number])[]) => poly.map(point => point.join(',')).join(' ');
  return <svg className={`wg-plan ${className}`} viewBox={`${plan.x0} ${plan.z0} ${W} ${H}`} role="group" aria-label={`Plan of ${house.name}. Tap a vent to ${scout === undefined ? 'run there' : 'scout the room'}.`} onPointerDown={tap}>
    {house.rooms.map(room => <polygon key={room.id} className="wg-plan-room" data-here={!!mine && vents[mine.vent]?.room === room.id} points={points(room.poly)} style={{ fill: room.tone }}/>)}
    {house.pits.map((pit, index) => { const hatch = machines.findIndex(machine => machine.kind === 'hatch' && machine.pit === index); return hatch >= 0 && !shut(hatch) ? null : <polygon key={index} className="wg-plan-pit" points={points(pit.poly)}/>; })}
    {machines.map((machine, index) => machine.kind === 'bridge' && !shut(index) ? <line key={index} className="wg-plan-bridge" x1={machine.from![0]} y1={machine.from![1]} x2={machine.to![0]} y2={machine.to![1]}/>
      : machine.kind === 'turntable' ? <line key={index} className="wg-plan-wall" x1={machine.at[0] - Math.cos(machine.angles![view.machines[index]] * Math.PI / 180) * machine.r!} y1={machine.at[1] - Math.sin(machine.angles![view.machines[index]] * Math.PI / 180) * machine.r!} x2={machine.at[0] + Math.cos(machine.angles![view.machines[index]] * Math.PI / 180) * machine.r!} y2={machine.at[1] + Math.sin(machine.angles![view.machines[index]] * Math.PI / 180) * machine.r!}/> : null)}
    {house.ducts.map((duct, index) => <line key={index} className="wg-plan-duct" x1={duct.a[0]} y1={duct.a[2]} x2={duct.b[0]} y2={duct.b[2]}/>)}
    {house.doors.map((door, index) => <circle key={index} className="wg-plan-door" data-open={house.doorOpen(index, view.machines) && (door.b !== 'out' || !!view.openAt)} cx={door.at[0]} cy={door.at[1]} r={.42}/>)}
    {house.rooms.map(room => <RoomName key={room.id} house={house} room={room}/>)}
    {view.cogs.map(node => <circle key={node} className="wg-plan-cog" cx={nodes[node].x} cy={nodes[node].z} r={.42}/>)}
    {view.traps.map(trap => <g key={trap.id} className="wg-plan-trap" data-kind={trap.kind} data-mine={trap.by === mine?.id} transform={`translate(${nodes[trap.node].x} ${nodes[trap.node].z})`}><circle r={.5}/><text y={.28}>{trap.kind === 'boo' ? '!' : trap.kind === 'goo' ? '~' : '?'}</text></g>)}
    {view.bugs.map(bug => <circle key={bug.id} className="wg-plan-bug" cx={bug.x} cy={bug.z} r={.36}/>)}
    {vents.map((vent, index) => <circle key={index} className="wg-plan-vent" data-mine={mine?.vent === index} data-scout={scout === index} cx={vent.x - vent.nx * .25} cy={vent.z - vent.nz * .25} r={.55} role="button" tabIndex={onVent ? 0 : -1} aria-label={`Vent in the ${house.room[vent.room].name}`} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onVent?.(index); } }}/>)}
    {mine?.signal && <circle className="wg-signal-ring" cx={vents[mine.signal.vent].x} cy={vents[mine.signal.vent].z} r={1.18}/>}
    {view.gremlins.map(gremlin => {
      const vent = vents[gremlin.vent]; if (!vent) return null; let x = vent.x - vent.nx * .25, z = vent.z - vent.nz * .25;
      if (nowMs < gremlin.arriveAt) { crawlAt(house.crawl(gremlin.from, gremlin.vent), (nowMs - gremlin.leftAt) / Math.max(1, gremlin.arriveAt - gremlin.leftAt), at); x = at.x; z = at.z; }
      return <circle key={gremlin.id} className="wg-plan-gremlin" data-me={gremlin.id === mine?.id} data-dazed={nowMs < gremlin.dazedUntil} cx={x} cy={z} r={gremlin.id === mine?.id ? .62 : .45} style={{ fill: gremlin.color }}/>;
    })}
    <g className="wg-plan-wearer" transform={`translate(${wearer.x} ${wearer.z})`}><circle className="wg-plan-pulse" r={1.1}/><circle r={.55}/></g>
  </svg>;
}
