// The accepted routing study plays on time while the page pans into its section.
// Captured viewport coordinates keep the source mark and coins visible throughout.
import { sample, duration, interactionReadyTime } from './swap-motion.mjs?v=20261109-early-swap';
import { createSwapTokens } from './swap-tokens.js';

// The preview label comes from the renderer whose paths are being reviewed.
export const PREVIEW_VERSION = 'R35 · Brand artwork';

const PI = Math.PI;
const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, amount) => a + (b - a) * amount;
const smooth = value => value * value * (3 - 2 * value);
const progress = (time, start, end) => clamp((time - start) / (end - start));
// Matches the section pan's GSAP power2.inOut ease. Sharing its clock keeps
// the path straight both on screen and against the moving page underneath.
const panEase = value => value < .5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;

export function createSwapScene() {
  const scene = document.querySelector('.swap-scene');
  const $ = selector => scene.querySelector(selector);
  const wrapper = $('.swap-layout');
  const panel = $('.swap-panel');
  const footer = $('.landing-swap-footer');
  const rows = ['.sell-row', '.buy-row'].map($);
  const controls = ['.direction', '.route-slot', '.swap-action', '.interface-note'].map($);
  const copy = $('.swap-copy');
  const route = $('.route-card');
  const routeMark = $('.route-provider .route-mark');
  const equals = $('.equals');
  const bars = [...equals.children];
  const tokenTargets = ['a', 'b'].map(lead => $(`[data-token="${lead}"]`));
  const slots = ['a', 'b'].map(lead => scene.querySelector(`[data-route-slot="${lead}"]`));
  const eqSlot = scene.querySelector('[data-route-slot="eq"]');
  const routeSlot = $('.route-slot');
  const phone = matchMedia('(max-width: 860px)');
  let layout, state, viewport, lastTime = 0, lastReduced = false, lastDepartureAlpha = 1, disposed = false;
  let snapshot = null, handoff = null;
  let clock = 0;
  const tokens = createSwapTokens();

  function setHandoff({ sourceMark, endY, flightDuration = 1.4 }) {
    handoff = { sourceMark: { ...sourceMark }, endY, flightDuration };
  }

  function clearHandoff() { handoff = null; }

  // Target positions are the viewport positions after the coordinated pan.
  // Their DOM boxes may still be a full section below the screen at the start.
  function destinationViewport() {
    return handoff && Number.isFinite(handoff.endY)
      ? { left: viewport.left, top: viewport.top + window.scrollY - handoff.endY }
      : viewport;
  }

  const visibility = (element, opacity) => {
    element.style.opacity = String(opacity);
    element.setAttribute('aria-hidden', String(opacity < .05));
    element.inert = opacity < .98;
  };

  function resize() {
    if (disposed) return;
    const W = wrapper.clientWidth, H = wrapper.clientHeight;
    if (!W || !H) return;
    const css = getComputedStyle(document.documentElement);
    const rem = parseFloat(css.fontSize);
    const token = name => {
      const value = css.getPropertyValue(name).trim();
      return parseFloat(value) * (value.endsWith('rem') ? rem : 1);
    };
    const unit = token('--sp-4');
    const small = token('--sp-1');
    const medium = token('--sp-2');
    const padding = token('--sp-5');
    const rule = parseFloat(getComputedStyle(panel).borderLeftWidth) || 1;
    // Restore untransformed geometry before measuring CSS-defined dimensions.
    panel.style.transform = 'none';
    rows.forEach(row => { row.style.transform = 'none'; });
    const panelW = panel.offsetWidth, panelH = panel.offsetHeight;
    const panelX = phone.matches ? W / 2 : W * .735;
    const panelY = phone.matches ? H - panelH / 2 - padding : H * .49;
    panel.style.left = `${panelX - panelW / 2}px`;
    panel.style.top = `${panelY - panelH / 2}px`;
    const rect = wrapper.getBoundingClientRect();
    const point = element => {
      const r = element.getBoundingClientRect();
      return { x: r.left - rect.left + r.width / 2, y: r.top - rect.top + r.height / 2, w: r.width, h: r.height };
    };
    const targets = tokenTargets.map(element => {
      const p = point(element);
      return { ...p, R: p.w / 2 - rule };
    });
    const start = slots.map(element => {
      const p = point(element);
      return { ...p, R: p.w / 2 };
    });
    const dock = point(routeSlot);
    Object.assign(route.style, { width: `${dock.w}px`, height: `${dock.h}px`, left: '0', top: '0', transform: 'none' });
    routeMark.style.transform = 'none';
    const cardRect = route.getBoundingClientRect();
    const markRect = routeMark.getBoundingClientRect();
    const mark = {
      x: markRect.left - cardRect.left + markRect.width / 2 - dock.w / 2,
      y: markRect.top - cardRect.top + markRect.height / 2 - dock.h / 2,
      w: markRect.width, h: markRect.height,
    };
    const eq = point(eqSlot);
    const thickness = Math.max(medium, eq.h * .236);
    const sourceMark = { x: eq.x, y: eq.y, w: eq.w, h: thickness, gap: (eq.h - thickness) / 2 };
    const show = {
      x: phone.matches ? W / 2 : W * .35,
      scale: phone.matches ? Math.min(1.1, (W - unit) / dock.w) : 1.5,
    };
    // The route receives the mark on the same horizontal axis as the old equals.
    show.y = sourceMark.y - mark.y * show.scale;
    layout = { W, H, phone: phone.matches, panelX, panelY, panelW, panelH, targets, start, dock, mark, sourceMark, show, unit, small, medium, rule };
    draw(lastTime, lastReduced, lastDepartureAlpha, clock);
  }

  function draw(timeSeconds, reduced = false, departureAlpha = 1, time = clock) {
    clock = time;
    lastTime = Math.max(0, Math.min(duration, Number.isFinite(timeSeconds) ? timeSeconds : 0));
    lastReduced = !!reduced;
    lastDepartureAlpha = reduced ? 1 : clamp(departureAlpha);
    if (!layout || disposed) return null;
    const L = layout, t = lastTime;
    // A still final composition fades in for reduced motion; source coins fade
    // out before their final counterparts fade in, without a spatial jump.
    const fade = smooth(progress(t, 1, 2));
    // Depart on the triggering gesture, with no initial hold. Both coins use
    // one arrival time; the longer displacement therefore travels faster.
    const flight = panEase(progress(t, 1, 1 + (handoff?.flightDuration ?? 1.4)));
    const flightArc = flight > 0 && flight < 1 ? Math.sin(PI * flight) : 0;
    const flightYaw = mix(.42, 4 * PI + .08, flight);
    state = reduced ? {
      ...sample(duration), originOpacity: 1 - fade, coinFlight: fade,
      swapOpacity: fade, swapDraw: 1, routeVisibility: fade, headingOpacity: fade,
      sourceBarOpacity: 1 - fade,
      phaseLabel: t < 1 ? 'The issuer scene' : t < 2 ? 'Reveal the swap' : 'Equa, where you already swap',
    } : {
      ...sample(t), sourceBarOpacity: t < 1 ? 1 : 0,
      coinFlight: flight, coinYawA: flightYaw, coinYawB: -flightYaw,
      coinPitch: -.13 * flightArc, coinRoll: .09 * flightArc,
      swapOpacity: smooth(progress(t, 1.85, 2)), swapDraw: 1,
    };
    const s = state;
    viewport = wrapper.getBoundingClientRect();
    scene.style.visibility = t > 0 ? 'visible' : 'hidden';
    scene.setAttribute('aria-hidden', String(s.swapOpacity < .05 && s.headingOpacity < .05));
    const controlsReady = t >= interactionReadyTime && s.swapOpacity * lastDepartureAlpha >= .98;
    scene.inert = !controlsReady;
    visibility(copy, s.headingOpacity);
    if (controlsReady) copy.inert = false;
    copy.style.transform = reduced ? 'none' : `translateY(${L.small * 3 * (1 - s.headingOpacity)}px)`;
    visibility(panel, s.swapOpacity * lastDepartureAlpha);
    if (footer) visibility(footer, s.swapOpacity * lastDepartureAlpha);
    // Assemble the interface in a short stagger; keep the token destinations
    // fixed so the travelling coins still arrive at their original positions.
    panel.style.clipPath = 'none';
    rows.forEach((row, index) => {
      const p = reduced ? 1 : progress(t, 1.93 + index * .08, 2.21 + index * .08);
      row.style.opacity = String(smooth(p));
      row.style.transform = `translateX(${L.unit * (1 - p) ** 3}px)`;
    });
    const controlsOpacity = reduced ? 1 : smooth(progress(t, 2.13, 2.38));
    controls.forEach(control => { control.style.opacity = String(controlsOpacity); });
    panel.dataset.assembly = reduced || t >= 2.38 ? 'complete' : t < 1.85 ? 'waiting' : 'building';
    const shakeX = s.impactX * L.medium, shakeY = s.impactY * L.small;
    panel.style.transform = `translate(${shakeX}px,${shakeY}px) scale(${s.impactScale})`;
    panel.style.borderColor = `rgba(242,237,228,${.7 + .3 * s.impactFlash})`;

    const source = handoff && !reduced ? {
      ...handoff.sourceMark,
      x: handoff.sourceMark.x - viewport.left,
      y: handoff.sourceMark.y - viewport.top,
    } : L.sourceMark;
    // During the pan the section moves behind the merging mark. Offsetting its
    // local coordinates keeps both bars on their captured horizontal screen line.
    const show = { ...L.show, y: source.y - L.mark.y * L.show.scale };
    const dock = transformPanelPoint(L.dock), lift = s.routeLift;
    const showX = show.x - (1 - s.routeEntry) * L.W * .72;
    const showY = show.y - (1 - s.routeEntry) * L.H * .42;
    const routeX = mix(dock.x, showX, lift) + s.routeHitX * L.small * .75;
    const routeY = mix(dock.y, showY, lift) + s.routeHitY * L.rule * 2;
    const routeScale = mix(s.impactScale, show.scale, lift);
    const routeAngle = s.routeTilt + s.routeHitTilt;
    visibility(route, s.routeVisibility * lastDepartureAlpha);
    route.style.transform = `translate(${routeX - L.dock.w / 2}px,${routeY - L.dock.h / 2}px) rotate(${routeAngle}deg) scale(${routeScale})`;

    const m = L.mark;
    const targetWidth = m.w * show.scale;
    const targetLeft = show.x + show.scale * (m.x - m.w / 2);
    const left = mix(source.x - source.w / 2, targetLeft, s.brandExtend);
    const right = mix(source.x + source.w / 2, targetLeft + targetWidth * s.brandWidthScale, s.brandRetract);
    const mergedH = mix(source.h, source.w * m.h / m.w, s.brandMerge);
    const stretchedH = mix(mergedH, L.rule * 2, s.brandExtend);
    const markH = mix(stretchedH, m.h * show.scale, s.brandRetract);
    equals.style.left = `${(left + right) / 2}px`;
    equals.style.top = `${source.y}px`;
    equals.style.transform = 'translate(-50%,-50%)';
    equals.style.opacity = !reduced && !s.brandLanded ? '1' : '0';
    bars.forEach((bar, index) => Object.assign(bar.style, {
      width: `${Math.max(0, right - left)}px`, height: `${markH}px`,
      transform: `translate(-50%,calc(-50% + ${(index ? 1 : -1) * source.gap * (1 - s.brandMerge)}px))`,
    }));
    routeMark.style.opacity = s.brandLanded ? '1' : '0';
    routeMark.style.transformOrigin = 'left center';
    routeMark.style.transform = `scaleX(${s.brandWidthScale})`;
    scene.dataset.routeTime = String(t);
    scene.dataset.phase = s.phaseLabel;
    snapshot = { time: t, reduced: !!reduced, state: { ...s }, geometry: {
      width: L.W, height: L.H, phone: L.phone, viewport: { x: viewport.left, y: viewport.top },
      targets: L.targets.map(p => ({ ...p })), sourceMark: { ...source },
      showcase: { ...show }, dock: { ...L.dock },
      route: { x: routeX, y: routeY, scale: routeScale, angle: routeAngle },
      mark: { left, right, y: source.y, height: markH, targetLeft, targetWidth },
    }, coins: {} };
    return s;
  }

  function transformPanelPoint(point) {
    const L = layout, s = state;
    return {
      x: L.panelX + (point.x - L.panelX) * s.impactScale + s.impactX * L.medium,
      y: L.panelY + (point.y - L.panelY) * s.impactScale + s.impactY * L.small,
    };
  }

  function coinPose(lead, startPose, sourceTicker) {
    if (!layout || !state || disposed || (lead !== 'a' && lead !== 'b')) return { pose: startPose, ticker: sourceTicker };
    const i = lead === 'b' ? 1 : 0, dir = i ? -1 : 1, L = layout, s = state;
    const target = transformPanelPoint(L.targets[i]);
    const destination = destinationViewport();
    const stableTicker = tokens.target(i);
    const alpha = startPose.alpha ?? 1;
    let pose, ticker;
    if (lastReduced) {
      const final = lastTime >= 1.5;
      const visibility = final ? smooth(progress(lastTime, 1.5, 2)) : 1 - smooth(progress(lastTime, 1, 1.5));
      pose = final ? { ...startPose, cx: destination.left + target.x, cy: destination.top + target.y,
        R: L.targets[i].R, yaw: dir * .08, pitch: 0, roll: 0, alpha: alpha * visibility }
        : { ...startPose, alpha: alpha * visibility };
      ticker = final ? stableTicker : sourceTicker;
    } else {
      const f = s.coinFlight, source = { x: startPose.cx - destination.left, y: startPose.cy - destination.top };
      const yawBase = dir * .42;
      const halfTurns = Math.round((startPose.yaw - yawBase) / PI);
      const residual = startPose.yaw - (yawBase + halfTurns * PI);
      const yaw = (i ? s.coinYawB : s.coinYawA) + halfTurns * PI + residual * (1 - f);
      // The incoming pair can already be several turns into its motion. Switch
      // tickers only at the first real edge-on crossing in this coin's direction.
      const edgeIndex = (startPose.yaw - PI / 2) / PI;
      const edge = PI / 2 + (dir > 0 ? Math.floor(edgeIndex) + 1 : Math.ceil(edgeIndex) - 1) * PI;
      ticker = dir * (yaw - edge) >= 0 ? stableTicker : sourceTicker;
      pose = { ...startPose,
        cx: destination.left + mix(source.x, target.x, f),
        cy: destination.top + mix(source.y, target.y, f),
        R: mix(startPose.R, L.targets[i].R, f) * mix(1, s.impactScale, f),
        yaw, pitch: mix(startPose.pitch ?? 0, 0, f) + s.coinPitch,
        roll: mix(startPose.roll ?? 0, 0, f) + dir * s.coinRoll, alpha,
      };
    }
    if (lastTime >= interactionReadyTime) {
      const selected = tokens.sample(i, clock, lastReduced);
      const live = document.documentElement.dataset.swapInteractive === 'true'
        ? panel.querySelector(`[data-live-token="${lead}"]`)?.getBoundingClientRect() : null;
      if (live?.width && live.height) {
        pose.cx = live.left + live.width / 2;
        pose.cy = live.top + live.height / 2;
        pose.R = live.width / 2 - L.rule;
      }
      ticker = selected.ticker;
      pose.yaw = selected.yaw;
      pose.alpha *= selected.alpha;
    }
    document.documentElement.dataset.swapTokenTransition = String(tokens.active);
    if (snapshot) snapshot.coins[lead] = { ticker, ...pose };
    return { pose, ticker };
  }

  const observer = new ResizeObserver(resize);
  observer.observe(wrapper);
  addEventListener('resize', resize);
  document.fonts.ready.then(() => { if (!disposed) resize(); });
  resize();
  return { draw, coinPose, resize, setHandoff, clearHandoff,
    setTokens(selection, time = clock, animate = true) {
      tokens.set(selection, time, animate && !lastReduced);
      panel.dataset.swapTokenSell = tokens.target(0) || '';
      panel.dataset.swapTokenBuy = tokens.target(1) || '';
    },
    getSnapshot: () => snapshot, dispose() {
    disposed = true;
    observer.disconnect();
    removeEventListener('resize', resize);
  } };
}
