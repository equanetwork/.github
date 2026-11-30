import { sample as sampleRoute, timings as routeTimings } from './swap-motion.mjs';

// Fit the approved route-mark motion inside the existing page pan. Its leading
// edge hits first; the tail catches up, compresses, and rebounds at that edge.
export const heroBrandTimings = Object.freeze({
  duration: 1.4, alignEnd: .32, splitStart: .98, splitEnd: 1.26,
});

const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, p) => a + (b - a) * p;
const smoother = p => p ** 3 * (p * (p * 6 - 15) + 10);

export function sampleHeroBrand(progress, { source, target, thin, finalThick }) {
  const t = clamp(progress) * heroBrandTimings.duration;
  const routeTime = t + routeTimings.brandFlightStart - heroBrandTimings.alignEnd;
  const { brandExtend, brandRetract, brandWidthScale } = sampleRoute(routeTime);
  const direction = target.left + target.width / 2 >= source.left + source.width / 2 ? 1 : -1;
  const targetLead = target.left + (direction > 0 ? target.width : 0);
  const sourceLead = source.left + (direction > 0 ? source.width : 0);
  const sourceTail = source.left + (direction < 0 ? source.width : 0);
  const lead = mix(sourceLead, targetLead, brandExtend);
  const tail = mix(sourceTail, targetLead - direction * target.width * brandWidthScale, brandRetract);
  const width = Math.abs(lead - tail);
  const cy = mix(source.top + source.height / 2, target.top + target.height / 2,
    smoother(clamp(t / heroBrandTimings.alignEnd)));
  const thickness = mix(mix(source.height, thin, brandExtend), finalThick, brandRetract);
  const split = smoother(clamp((t - heroBrandTimings.splitStart)
    / (heroBrandTimings.splitEnd - heroBrandTimings.splitStart)));
  const gap = (target.height - finalThick) * split;
  const phase = t < heroBrandTimings.alignEnd ? 'align'
    : routeTime < routeTimings.brandExtendEnd ? 'extend'
      : routeTime < routeTimings.brandFlightEnd ? 'retract'
        : routeTime < routeTimings.brandBounceEnd ? 'rebound'
          : t < heroBrandTimings.splitEnd ? 'split' : 'landed';
  return { left: Math.min(lead, tail), top: cy - (thickness + gap) / 2,
    width, height: thickness + gap, thickness, gap, phase, time: t };
}
