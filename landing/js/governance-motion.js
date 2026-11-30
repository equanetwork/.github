import { originalMark, largerMark } from './governance-coin-model.js';

export const frameStart = 1.8;
export const governanceDuration = 2.25;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t*t*(3-2*t); };
const mix = (a,b,p) => a+(b-a)*p;
const grow = (a,b,p) => a*Math.pow(b/a,p);

export function sampleGovernance(time, flight, viewport) {
  const source = flight.source, target = flight.target;
  const travel = smooth(time/frameStart);
  const cx = target.x+target.width/2, cy = target.y+target.height/2;
  const rule = flight.rule ?? 1;
  // Mesh lines are centered on their vertices; CSS borders sit inside the box.
  const width = target.width-rule, height = target.height-rule;
  const cornerDistance = Math.max(...[0,viewport.width].flatMap(x => [0,viewport.height]
    .map(y => Math.hypot(x-cx,y-cy))));
  // The body clears the viewport as the larger mark reaches the panel. Its
  // separate scale preserves a circular coin without delaying the landing.
  const finalRadius = Math.max(source.R, cornerDistance/.785*1.08);
  const R = grow(source.R,finalRadius,travel);
  const faceWidth = grow(source.R*largerMark.width,width,travel);
  const faceHeight = grow(source.R*largerMark.height,height,travel);
  const finalYaw = Math.round(source.yaw/Math.PI)*Math.PI+Math.PI*2;
  const yaw = mix(source.yaw,finalYaw,travel);
  const firstEdge = Math.PI/2+Math.ceil((source.yaw-Math.PI/2)/Math.PI)*Math.PI;
  const coin = {...source,cx:mix(source.cx,cx,travel),cy:mix(source.cy,cy,travel),R,yaw,
    pitch:mix(source.pitch,0,travel),roll:mix(source.roll,0,travel),
    markScale:[faceWidth/(R*originalMark.width),faceHeight/(R*originalMark.height)],
    alpha:time<frameStart ? source.alpha : 0};
  return {coin,brand:yaw>=firstEdge,
    backdropAlpha:mix(1,.3,smooth(time/.45)),
    // This box is already the panel's final position and size on its first frame.
    frame:{...target,alpha:time>=frameStart ? 1 : 0},
    contentAlpha:smooth((time-frameStart)/(governanceDuration-frameStart)),
    phase:time<frameStart ? (yaw>=firstEdge ? 'equa-approach' : 'swap-token')
      : time<governanceDuration ? 'copy-reveal' : 'complete'};
}
