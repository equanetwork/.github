/**
 * A deterministic timeline for the Equa swap / route study.
 *
 * Everything is a sample of time, so playback, scrubbing and reversing agree.
 * The renderer owns pixel positions, scales and the route's docking target.
 *
 * coinFlight:       0 = issuer coin; 1 = token inside its swap row.
 * coinYawA/B:       radians, including complete turns (do not interpolate again).
 * stableA/B:        change the coin face after its first edge-on orientation.
 * coinPitch/Roll:   radians; the renderer may mirror roll for the second coin.
 * routeEntry:       0 = offscreen entry point; 1 = showcase position reached.
 * routeLift:        0 = docked route; 1 = enlarged showcase route.
 *                  Apply entry first, then blend showcase toward dock with lift.
 * routeTilt:        degrees.
 * brandMerge:       0 = equals sign; 1 = both bars combined into one brandmark.
 * brandFlight:      0 = merged mark at the coins; 1 = route-card brand position.
 * brandExtend:      0..1 leading-edge extension toward the card; tail stays put.
 * brandRetract:     0..1 trailing-edge catch-up after the leading edge arrives.
 * brandWidthScale:  compressed landing width, then a small rebound to natural width.
 * brandLanded:      switches on at the precise flight end for a seamless handoff.
 * routeHitX/Y:      signed unit offsets for the route card only, ~3px / 2px.
 * routeHitTilt:     degrees, added to routeTilt on the route card only.
 * impactX/Y:        signed unit offsets; multiply by about 6px / 4px respectively.
 * impactScale:     direct scale multiplier, applied to the swap interface only.
 * impactFlash:     0..1 stroke emphasis, never a full-screen flash.
 * All other opacity / draw values are 0..1.
 */

// R15 removes another 400 ms from the card's reading pause (600 -> 200 ms).
// Coin, brandmark and modal-entry timing stay on their accepted clocks.
export const duration = 5.6;

export const timings = Object.freeze({
  brandMergeStart: 1.1,
  brandMergeEnd: 1.65,
  brandFlightStart: 1.7,
  brandExtendEnd: 2.05,
  brandFlightEnd: 2.25,
  brandBouncePeak: 2.36,
  brandBounceEnd: 2.48,
  routeHitEnd: 2.6,
  readHoldStart: 2.6,
  readHoldEnd: 2.8,
  impactDockEnd: 3.25,
  popoutDockEnd: 3.7,
});

// Named positions for the study's scrub shortcuts; values are seconds.
export const moments = Object.freeze({
  impact: Object.freeze({ start: 0, merge: 1.5, flight: 1.95, stretch: 2.05, retract: 2.18, brandLanding: 2.25, hold: 2.7, landing: 3.32, final: duration }),
  popout: Object.freeze({ start: 0, merge: 1.5, flight: 1.95, stretch: 2.05, retract: 2.18, brandLanding: 2.25, hold: 2.7, landing: 3.3, final: duration }),
});

const PI = Math.PI;
const INITIAL_YAW = 0.42;
const FINAL_YAW = 4 * PI + 0.08;
const FLIGHT_START = 1.4;
const FLIGHT_END = 3.9;
const IMPACT_TIME = timings.impactDockEnd;
const SHAKE_START = IMPACT_TIME + 0.15;
// Controls become live after the panel settles; copy keeps its own clock.
export const interactionReadyTime = SHAKE_START + 0.45;
const SHAKE_END = interactionReadyTime;

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const progress = (time, start, end) => clamp((time - start) / (end - start));
const smooth = (value) => value * value * (3 - 2 * value);
const smoother = (value) => value * value * value * (value * (value * 6 - 15) + 10);
const outCubic = (value) => 1 - (1 - value) ** 3;
const fade = (time, start, end) => smooth(progress(time, start, end));

function phase(time, variant) {
  if (time < 1) return 'The issuer scene';
  if (time < timings.brandMergeEnd) return 'Two bars become one mark';
  if (time < timings.brandFlightStart) return 'Build the swap, bring the route forward';
  if (time < timings.brandExtendEnd) return 'The mark stretches into the route';
  if (time < timings.brandFlightEnd) return 'The trailing edge catches up';
  if (time < timings.routeHitEnd) return 'Brandmark lands + card settles';
  if (time < timings.readHoldEnd) return 'Hold: routed through Equa';
  if (variant === 'popout') {
    if (time < timings.popoutDockEnd) return 'Return to the swap';
  } else {
    if (time < IMPACT_TIME) return 'Lock the route into place';
    if (time < SHAKE_END) return 'Impact + settle';
  }
  return 'Equa, where you already swap';
}

/**
 * Sample the study at a time in seconds. Unknown variants use "impact".
 * Reduced motion always returns the complete, still final composition.
 */
export function sample(time, variant = 'impact', reduced = false) {
  const t = reduced ? duration : clamp(Number.isFinite(time) ? time : 0, 0, duration);
  const mode = variant === 'popout' ? 'popout' : 'impact';
  const flight = smoother(progress(t, FLIGHT_START, FLIGHT_END));
  const yaw = INITIAL_YAW + (FINAL_YAW - INITIAL_YAW) * flight;
  const flightArc = flight > 0 && flight < 1 ? Math.sin(PI * flight) : 0;
  const brandMerge = smoother(progress(t, timings.brandMergeStart, timings.brandMergeEnd));
  const brandFlight = progress(t, timings.brandFlightStart, timings.brandFlightEnd) ** 3;
  const brandExtend = outCubic(progress(t, timings.brandFlightStart, timings.brandExtendEnd));
  const brandRetract = smoother(progress(t, timings.brandExtendEnd, timings.brandFlightEnd));
  const brandLanded = t >= timings.brandFlightEnd;
  const brandWidthScale = t < timings.brandFlightEnd ? 0.82
    : t < timings.brandBouncePeak
      ? 0.82 + 0.215 * outCubic(progress(t, timings.brandFlightEnd, timings.brandBouncePeak))
      : 1.035 - 0.035 * smoother(progress(t, timings.brandBouncePeak, timings.brandBounceEnd));
  let routeHitX = 0;
  let routeHitY = 0;
  let routeHitTilt = 0;

  // The arriving mark nudges only its card. Envelope reaches zero before reading.
  if (brandLanded && t < timings.routeHitEnd) {
    const recoil = progress(t, timings.brandFlightEnd, timings.routeHitEnd);
    const envelope = 0.3 * (1 - recoil) ** 3;
    routeHitX = Math.sin(recoil * PI * 6) * envelope;
    routeHitY = Math.sin(recoil * PI * 8) * envelope * 0.65;
    routeHitTilt = Math.sin(recoil * PI * 5) * envelope * 0.65;
  }

  let routeVisibility;
  let routeEntry;
  let routeLift;
  let routeTilt;
  let impactX = 0;
  let impactY = 0;
  let impactScale = 1;
  let impactFlash = 0;

  if (mode === 'popout') {
    routeVisibility = fade(t, 1.15, 1.4);
    routeEntry = 1;
    if (t < 2.05) {
      routeLift = smoother(progress(t, 1.3, 2.05));
    } else if (t < timings.readHoldEnd) {
      routeLift = 1;
    } else {
      routeLift = 1 - smoother(progress(t, timings.readHoldEnd, timings.popoutDockEnd));
    }
    routeTilt = routeLift > 0 && routeLift < 1 ? -2 * Math.sin(PI * routeLift) : 0;
  } else {
    routeVisibility = fade(t, 1.2, 1.5);
    routeEntry = outCubic(progress(t, 1.2, 2.05));
    const docking = progress(t, timings.readHoldEnd, IMPACT_TIME);
    routeLift = 1 - docking ** 3;
    routeTilt = -10 * (1 - routeEntry)
      - (docking > 0 && docking < 1 ? 2 * Math.sin(PI * docking) : 0);

    // The 150ms still beat makes the landing perceptible before recoil begins.
    if (t >= IMPACT_TIME && t < SHAKE_START) {
      impactScale = 1.008;
      impactFlash = 1;
    } else if (t >= SHAKE_START && t < SHAKE_END) {
      const recoil = progress(t, SHAKE_START, SHAKE_END);
      const envelope = (1 - recoil) ** 3;
      impactX = Math.sin(recoil * PI * 7) * envelope;
      impactY = Math.sin(recoil * PI * 9) * envelope * 0.8;
      impactScale = 1 + 0.008 * Math.cos(recoil * PI * 5) * envelope;
      impactFlash = (1 - recoil) ** 2;
    }
  }

  return {
    originOpacity: 1 - fade(t, 1, 1.8),
    coinFlight: flight,
    coinYawA: yaw,
    coinYawB: -yaw,
    stableA: Math.abs(yaw) >= PI / 2,
    stableB: Math.abs(-yaw) >= PI / 2,
    coinPitch: -0.13 * flightArc,
    coinRoll: 0.09 * flightArc,
    swapOpacity: fade(t, 1.85, 2.7),
    swapDraw: smoother(progress(t, 2, FLIGHT_END)),
    brandMerge,
    brandFlight,
    brandExtend,
    brandRetract,
    brandWidthScale,
    brandLanded,
    routeHitX,
    routeHitY,
    routeHitTilt,
    routeVisibility,
    routeLift,
    routeEntry,
    routeTilt,
    impactX,
    impactY,
    impactScale,
    impactFlash,
    headingOpacity: mode === 'popout' ? fade(t, 3.5, 4.6) : fade(t, IMPACT_TIME, 4.4),
    phaseLabel: phase(t, mode),
  };
}
