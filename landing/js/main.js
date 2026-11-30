import { createDirector } from './director.js';
import { createPointerFollow } from './pointer-follow.js';
import { prepareFontStudy, bindFontStudy } from './font-study.js';
import { createCoinScene } from './coin-scene.js';
import { createHeroGlobe } from './hero-globe.js';
import { createSwapScene, PREVIEW_VERSION } from './swap-scene.js?v=20261109-early-swap';
import { createIssuerCarousel } from './carousel.js';
import { createIssuerCopy, issuerCopyDuration } from './issuer-copy.js';
import { createSectionNavigation } from './navigation.js?v=20261114-once';
import { trackSectionLayout } from './section-layout.js?v=20261110-touch';
import { duration as routeDuration, interactionReadyTime } from './swap-motion.mjs?v=20261109-early-swap';
import { sampleHeroBrand } from './hero-brand-motion.mjs';
import { createGovernanceScene, governanceArtDuration } from './governance-scene.js';
import { sampleGovernance, governanceDuration, frameStart } from './governance-motion.js';
import { PAIRS } from './data.js';

export function mountLanding({ onSwapReady = () => {} } = {}) {
const director = createDirector();
const abort = new AbortController();
const frames = new Set();
let disposed = false, failed = false, bootTimer;
let swapTokens;
const gsap = window.gsap;
const media = matchMedia('(prefers-reduced-motion: reduce)');
const forceReduced = new URLSearchParams(location.search).get('motion') === 'reduce';
// Local review link: inspect another longitude without waiting a full rotation.
const reviewLongitude = new URLSearchParams(location.search).get('globe-longitude');
if (reviewLongitude !== null && reviewLongitude.trim() !== ''
    && Number.isFinite(Number(reviewLongitude)) && Math.abs(Number(reviewLongitude)) <= 180) {
  director.globeLongitude = Number(reviewLongitude);
}
const root = document.documentElement;
director.governanceOption = root.dataset.governanceOption || 'civic';
root.dataset.swapInteractive = 'false';
const replayButton = document.querySelector('[data-replay-swap]');
const replayGovernanceButton = document.querySelector('[data-replay-governance]');
root.classList.add('has-js', 'is-loading');
const issuer = document.getElementById('issuers');
const swap = document.getElementById('aggregators');
const governance = document.getElementById('governance');
const hero = document.getElementById('hero');
const sections = [hero, issuer, swap, governance];
const completedSections = new Set([0]);
const sectionLayoutChanged = trackSectionLayout([...sections, swap.querySelector('.swap-layout')]);
const heroMark = document.querySelector('[data-slot="bar-hero"]');
const issuerMark = document.querySelector('[data-slot="eq"]');
const bar = document.getElementById('brandbar');
const barParts = [...bar.children];
const globeBounds = document.querySelector('.hero-globe');
let swapScene, scene, carousel, issuerCopy, navigation, intro, issuerTween, routeTween, brandFlight, pending = 0;
let globe, globeTime = null, pointerFollow;
let governanceScene, governanceTween, governanceResize, governanceArtTween;
const listen = (target, type, handler, options = {}) => {
  target.addEventListener(type, handler, { ...options, signal: abort.signal });
};
const nextFrame = callback => {
  const id = requestAnimationFrame(() => {
    frames.delete(id);
    if (!disposed && !failed) callback();
  });
  frames.add(id);
  return id;
};
function setSwapReady(ready) {
  if (disposed || failed || root.dataset.swapInteractive === String(ready)) return;
  root.dataset.swapInteractive = String(ready);
  onSwapReady(ready);
}

function setSwapTokens(selection) {
  if (disposed || failed) return;
  swapTokens = selection;
  swapScene?.setTokens(selection, director.time || 0, root.dataset.swapInteractive === 'true');
}


function setHeroTicker(visible) {
  director.heroTickerVisible = visible;
  const value = visible ? 'visible' : 'hidden';
  if (root.dataset.heroTicker !== value) root.dataset.heroTicker = value;
}

function recordCompletedSections() {
  if (navigation?.getState().moving) return;
  const issuerComplete = director.issuerEntered && issuer.dataset.reveal === 'complete'
    && !director.issuerFlight && director.issuerCopy >= 1;
  const swapComplete = director.routeEntered && swap.dataset.reveal === 'complete'
    && !director.routeFlight && director.route >= routeDuration;
  const governanceComplete = director.governanceEntered && !director.governanceFlight
    && director.governanceTime >= governanceDuration
    && director.governanceArtTime >= governanceArtDuration(director.governanceOption);
  if (issuerComplete) completedSections.add(1);
  if (swapComplete) completedSections.add(2);
  if (governanceComplete) completedSections.add(3);
  navigation?.refreshCompletion(completedSections.size === sections.length
    && issuerComplete && swapComplete && governanceComplete);
}

function syncHeroTicker() {
  // Arrival is the only point at which the band returns. A reverse pan can
  // already overlap the hero while still being in transit.
  const state = navigation?.getState();
  setHeroTicker(!!state && !state.moving && state.index === 0
    && Math.abs(hero.getBoundingClientRect().top) <= 2);
}

function settleIssuer() {
  issuerTween?.kill();
  director.issuerEntered = true;
  director.issuerReveal = 1;
  director.issuerBrand = 1;
  director.issuerCopy = 1;
  director.issuerFlight = null;
  brandFlight = null;
  issuerCopy?.draw();
  issuer.dataset.reveal = 'complete';
}

function rectAt(element, endY = scrollY) {
  const r = element.getBoundingClientRect();
  return { left: r.left, top: r.top + scrollY - endY, width: r.width, height: r.height };
}

function capturePair(group) {
  const pair = {};
  for (const coin of scene.getSnapshot()) {
    if (coin.group === group && coin.lead) pair[coin.lead] = { ...coin };
  }
  // Tall phone sections may have scrolled their coins away while reading.
  // Reveal the next composition directly instead of flying in from offscreen.
  const visible = p => p && p.alpha > .05 && p.cy > p.R * .35 && p.cy < innerHeight - p.R * .35
    && p.cx > 0 && p.cx < innerWidth;
  return visible(pair.a) && visible(pair.b) ? pair : null;
}

function enterIssuer(pair, endY, duration) {
  director.issuerEntered = true;
  director.issuerReveal = 0;
  director.issuerBrand = 0;
  director.issuerCopy = 0;
  director.issuerFlight = { ...pair, targets: Object.fromEntries(['a', 'b'].map(lead => {
    const r = rectAt(issuer.querySelector(`[data-slot="coin-${lead}"]`), endY);
    return [lead, { cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: r.width / 2 }];
  })) };
  const source = rectAt(heroMark), target = rectAt(issuerMark, endY);
  const css = getComputedStyle(root), rem = parseFloat(css.fontSize);
  // A tall phone may have already scrolled the eyebrow out of view. Do not
  // introduce a new mark from beyond the viewport in that case.
  const visibleMark = source.top >= 0 && source.top + source.height <= innerHeight;
  brandFlight = visibleMark ? { source, target,
    thin: parseFloat(css.getPropertyValue('--rule')) * rem * 2,
    finalThick: parseFloat(getComputedStyle(issuerMark, '::before').height),
  } : null;
  issuer.dataset.reveal = 'playing';
  issuerCopy.draw();
  issuerTween = gsap.timeline({ onComplete: () => {
    if (!navigation.getState().moving) { director.issuerFlight = null; brandFlight = null; }
    issuer.dataset.reveal = 'complete'; checkSections();
  } })
    .to(director, { issuerReveal: 1, duration, ease: 'power2.inOut' }, 0)
    .to(director, { issuerBrand: 1, duration, ease: 'none' }, 0)
    .to(director, { issuerCopy: 1, duration: issuerCopyDuration, ease: 'none' }, Math.max(0, duration - .55));
}

function settleSwap() {
  routeTween?.kill();
  director.routeEntered = true;
  director.route = routeDuration;
  director.routeFlight = null;
  swapScene.clearHandoff();
  swap.dataset.reveal = 'complete';
  setSwapReady(true);
}

function enterSwap(pair, endY, flightDuration) {
  setSwapReady(false);
  const source = rectAt(issuerMark), css = getComputedStyle(root), rem = parseFloat(css.fontSize);
  const h = Math.max(parseFloat(css.getPropertyValue('--sp-2')) * rem, source.height * .236);
  director.routeFlight = { ...pair, endY };
  director.routeEntered = true;
  swap.dataset.reveal = 'playing';
  director.route = 1;
  swapScene.setHandoff({ sourceMark: { x: source.left + source.width / 2, y: source.top + source.height / 2,
    w: source.width, h, gap: (source.height - h) / 2 }, endY, flightDuration });
  routeTween = gsap.to(director, { route: routeDuration, duration: routeDuration - 1,
    ease: 'none', onComplete: () => { settleSwap(); checkSections(); } });
}

function settleGovernanceArt() {
  governanceArtTween?.kill();
  director.governanceArtTime = governanceArtDuration(director.governanceOption);
}

function playGovernanceArt(delay = 0) {
  governanceArtTween?.kill();
  director.governanceArtTime = 0;
  if (director.reduced) settleGovernanceArt();
  else governanceArtTween = gsap.to(director, {
    governanceArtTime: governanceArtDuration(director.governanceOption),
    duration: governanceArtDuration(director.governanceOption), delay, ease: 'none',
    onComplete: scheduleCheck,
  });
  governanceScene?.draw();
}

function settleGovernance(finishArt = true) {
  governanceTween?.kill();
  director.governanceEntered = true;
  director.governanceTime = governanceDuration;
  director.governanceFlight = null;
  if (finishArt) settleGovernanceArt();
  swapScene?.draw(director.route, director.reduced || !scene.gpu);
  governanceScene?.draw();
}

function enterGovernance(source, endY) {
  const r = rectAt(governance.querySelector('.governance-panel'), endY);
  director.governanceEntered = true;
  director.governanceTime = 0;
  director.governanceFlight = { source: { ...source }, endY,
    rule: parseFloat(getComputedStyle(governance.querySelector('.governance-panel')).borderLeftWidth),
    target: { x: r.left, y: r.top, width: r.width, height: r.height } };
  playGovernanceArt(frameStart);
  governanceScene.draw();
  governanceTween = gsap.to(director, { governanceTime: governanceDuration,
    duration: governanceDuration, ease: 'none', onComplete: () => {
      settleGovernance(false); scheduleCheck();
    } });
}

function startNavigation({ from, to, endY, duration }) {
  sectionLayoutChanged();
  setHeroTicker(false);
  if (governanceArtTween?.isActive()) settleGovernanceArt();
  if (director.governanceFlight) settleGovernance();
  if (director.issuerEntered && (director.issuerReveal < 1 || director.issuerCopy < 1)) settleIssuer();
  if (director.routeEntered && director.route < routeDuration) settleSwap();
  carousel.setVisible(false);
  carousel.settle();
  // Settling changes controller state; update the swap layout before reading
  // its actual on-screen token, including departure during a route reveal.
  swapScene.draw(director.route, director.reduced || !scene.gpu);
  scene.draw();
  const pair = capturePair(from === 0 ? 'hero' : 'issuer');
  if (to === 1) {
    if (!director.issuerEntered && from === 0 && pair && !director.reduced) enterIssuer(pair, endY, duration);
    else settleIssuer();
  }
  if (to === 2) {
    director.routePair = director.pair;
    swap.dataset.sourcePair = `${PAIRS[director.routePair].a}/${PAIRS[director.routePair].b}`;
    if (!director.routeEntered && from === 1 && pair && !director.reduced) enterSwap(pair, endY, duration);
    else settleSwap();
  }
  if (to === 3) {
    const source = ['a', 'b'].map(lead => scene.getRouteSource?.(lead)
      || scene.getSnapshot().find(coin => coin.group === 'route' && coin.lead === lead))
      .find(pose => pose && pose.alpha > .05 && pose.cx > 0 && pose.cx < innerWidth
        && pose.cy > pose.R * .35 && pose.cy < innerHeight - pose.R * .35);
    if (!director.governanceEntered && from === 2 && source && !director.reduced && scene.gpu) enterGovernance(source, endY);
    else settleGovernance();
  }
  if (from === 2) { director.routeFlight = null; swapScene.clearHandoff(); }
  root.dataset.transition = `${sections[from]?.id || 'page'}-to-${sections[to].id}`;
}

function completeNavigation() {
  if (disposed || abort.signal.aborted) return;
  if (director.issuerReveal >= .999) { director.issuerFlight = null; brandFlight = null; }
  if (director.governanceFlight) {
    // Browsers quantize scroll offsets. Resolve that subpixel difference while
    // the coin is still approaching, before the final border transfer.
    const r = governance.querySelector('.governance-panel').getBoundingClientRect();
    director.governanceFlight.target = { x:r.left, y:r.top, width:r.width, height:r.height };
    director.governanceFlight.endY = scrollY;
  }
  root.dataset.transition = 'idle';
  checkSections();
}

function cancelNavigation() {
  if (disposed || abort.signal.aborted) return;
  if (director.issuerEntered) settleIssuer();
  if (director.routeEntered) settleSwap();
  if (director.governanceEntered) settleGovernance();
  root.dataset.transition = 'idle';
  checkSections();
}

function prepareNativeScroll() {
  if (disposed || failed) return;
  if (director.issuerEntered && (director.issuerFlight || director.issuerCopy < 1)) settleIssuer();
  if (director.routeEntered && (director.routeFlight || director.route < routeDuration)) settleSwap();
  if (director.governanceEntered && (director.governanceFlight || governanceArtTween?.isActive())) settleGovernance();
  checkSections();
}

function replaySwap() {
  // A review always starts with visible issuer coins. Direct hero-to-swap
  // navigation intentionally skips this flight in the normal website flow.
  navigation.settle();
  if (director.governanceFlight) settleGovernance();
  replayButton.disabled = true;
  settleIssuer();
  settleSwap();
  director.route = 0;
  director.routeEntered = false;
  setSwapReady(false);
  carousel.setVisible(false);
  carousel.settle();
  window.scrollTo(0, issuer.getBoundingClientRect().top + scrollY);
  swapScene.draw(0, director.reduced || !scene.gpu);
  drawBrand();
  scene.draw();
  nextFrame(() => {
    scene.draw();
    navigation.goTo(2, { force: true });
    replayButton.disabled = false;
  });
}

function replayGovernance() {
  navigation.settle();
  settleGovernance();
  settleIssuer();
  settleSwap();
  carousel.setVisible(false);
  director.governanceEntered = false;
  director.governanceTime = 0;
  director.governanceArtTime = 0;
  governance.querySelector('.governance-notice').textContent = '';
  window.scrollTo(0, swap.getBoundingClientRect().top + scrollY);
  swapScene.draw(director.route, director.reduced || !scene.gpu);
  scene.draw();
  governanceScene.draw();
  nextFrame(() => navigation.goTo(3, { force: true }));
}

function checkSections() {
  pending = 0;
  if (disposed || failed || !scene || !navigation || document.hidden) return;
  syncHeroTicker();
  const H = innerHeight, a = issuer.getBoundingClientRect(), b = swap.getBoundingClientRect(), c = governance.getBoundingClientRect();
  const moving = navigation.getState().moving;
  // Direct hashes and scrollbar navigation show settled content, never a late flight.
  if (!moving) {
    if (!director.issuerEntered && a.top < H * .65) settleIssuer();
    if (!director.routeEntered && b.top < H * .65) settleSwap();
    if (director.routeEntered && director.route < routeDuration && (b.bottom < 0 || b.top > H)) settleSwap();
    if (!director.governanceEntered && c.top < H * .65) settleGovernance();
    if (director.governanceFlight && (c.bottom <= 0 || c.top >= H
      || Math.abs(scrollY - director.governanceFlight.endY) > 2)) settleGovernance();
  }
  carousel.setVisible(!moving && director.issuerReveal >= .999 && director.issuerCopy >= .999 && !director.routeFlight
    && a.top < H * .65 && a.bottom > H * .25);
  recordCompletedSections();
}

function scheduleCheck() { if (!disposed && !failed && !pending) pending = nextFrame(checkSections); }

function drawBrand() {
  const p = director.issuerBrand;
  const flying = !!brandFlight && p < 1 && !director.reduced;
  const heroVisibility = flying ? 'hidden' : 'visible';
  const issuerVisibility = director.issuerEntered && director.issuerReveal >= .999
    && !director.routeFlight && !flying ? 'visible' : 'hidden';
  if (heroMark.style.visibility !== heroVisibility) heroMark.style.visibility = heroVisibility;
  if (issuerMark.style.visibility !== issuerVisibility) issuerMark.style.visibility = issuerVisibility;
  if (!flying) {
    if (bar.style.opacity !== '0') bar.style.opacity = '0';
    if (bar.dataset.brandPhase !== 'idle') bar.dataset.brandPhase = 'idle';
    return;
  }
  const state = sampleHeroBrand(p, brandFlight);
  bar.dataset.brandPhase = state.phase;
  bar.dataset.brandTime = state.time.toFixed(3);
  Object.assign(bar.style, { opacity: '1', width: `${state.width}px`, height: `${state.height}px`,
    transform: `translate(${state.left}px,${state.top}px)` });
  barParts.forEach((part, i) => Object.assign(part.style, { height: `${state.thickness}px`,
    top: i ? 'auto' : '0', bottom: i ? '0' : 'auto', opacity: '1', borderRadius: '0' }));
}

function draw(time) {
  if (disposed || failed) return;
  director.time = time;
  const elapsed = Math.min(.1, Math.max(0, time - (globeTime ?? time)));
  globeTime = time;
  if (document.hidden) return;
  const globeRect = globeBounds.getBoundingClientRect();
  if (!director.reduced && globeRect.bottom > 0 && globeRect.top < innerHeight
    && globeRect.right > 0 && globeRect.left < innerWidth) {
    // A full revolution takes three minutes; token motion retains its own pace.
    director.globeLongitude = ((director.globeLongitude + elapsed * 2 + 180) % 360) - 180;
    director.globeConnectionTime += elapsed;
  }
  globe?.updateConnections();
  globe?.draw();
  issuerCopy?.draw();
  const departureAlpha = director.governanceFlight && !director.reduced && scene.gpu
    ? sampleGovernance(director.governanceTime, director.governanceFlight,
      { width: innerWidth, height: innerHeight }).backdropAlpha : 1;
  swapScene.draw(director.route, director.reduced || !scene.gpu, departureAlpha, time);
  // The shared milestone switches DOM ownership before this frame's coin draw.
  if (director.routeEntered && director.route >= interactionReadyTime) setSwapReady(true);
  // WebGL loss also resolves an active flight into the accessible still layout.
  if (!scene.gpu && director.governanceFlight) settleGovernance();
  governanceScene?.draw();
  drawBrand();
  scene.draw();
}

async function boot() {
  await prepareFontStudy(abort.signal);
  if (disposed || failed) return;
  director.reduced = media.matches || forceReduced;
  swapScene = createSwapScene();
  if (swapTokens !== undefined) swapScene.setTokens(swapTokens, director.time || 0, false);
  const globeReady = createHeroGlobe(document.querySelector('.hero-globe__canvas'),
    document.querySelector('.hero-globe__fallback'), director, abort.signal);
  [scene, globe] = await Promise.all([
    createCoinScene(document.getElementById('coins'), document.getElementById('coin-fallback'), director, swapScene, abort.signal),
    globeReady,
  ]);
  if (disposed || failed) { scene.dispose(); globe.dispose(); return; }
  director.reduced ||= !scene.gpu;
  carousel = createIssuerCarousel({ director, gsap });
  carousel.setReduced(director.reduced);
  issuerCopy = createIssuerCopy(issuer, director);
  governanceScene = createGovernanceScene(governance, document.querySelector('.governance-outline'), director);
  governanceResize = new ResizeObserver(() => {
    const target = director.governanceFlight?.target;
    const box = governance.querySelector('.governance-panel').getBoundingClientRect();
    if (target && (Math.abs(target.width - box.width) > .5 || Math.abs(target.height - box.height) > .5)) settleGovernance();
  });
  governanceResize.observe(governance.querySelector('.governance-panel'));
  issuerCopy.draw();
  root.classList.remove('is-loading');
  delete root.dataset.typeLoading;
  root.dataset.motion = director.reduced ? 'reduced' : 'full';
  const introOffset = getComputedStyle(root).getPropertyValue('--sp-4').trim();
  intro = gsap.timeline()
    .to(director, { intro: 1, duration: director.reduced ? .35 : 1.5, ease: 'power2.out' }, 0)
    .from('.hero__eyebrow, .hero__title, .hero__foot', { opacity: 0, y: director.reduced ? 0 : introOffset,
      duration: .7, stagger: .1, ease: 'power2.out' }, 0);
  gsap.ticker.add(draw);
  navigation = createSectionNavigation({ gsap, sections, onStart: startNavigation,
    onComplete: completeNavigation, onCancel: cancelNavigation, isReduced: () => director.reduced,
    isComplete: index => completedSections.has(index), onNativeScroll: prepareNativeScroll });
  document.querySelector('[data-preview-version]').textContent = PREVIEW_VERSION;
  root.dataset.previewVersion = PREVIEW_VERSION;
  replayButton.disabled = false;
  listen(replayButton, 'click', replaySwap);
  replayGovernanceButton.disabled = false;
  listen(replayGovernanceButton, 'click', replayGovernance);
  bindFontStudy({
    signal: abort.signal,
    beforeChange() {
      navigation.settle();
      if (director.issuerFlight || (director.issuerEntered && director.issuerCopy < 1)) settleIssuer();
      if (director.routeFlight) settleSwap();
      if (director.governanceFlight) settleGovernance();
      else if (governanceArtTween?.isActive()) settleGovernanceArt();
      const section = sections[navigation.getState().index] || governance;
      return { section, top: section.getBoundingClientRect().top };
    },
    afterChange({ section, top }) {
      window.dispatchEvent(new Event('resize'));
      window.scrollTo(0, section.getBoundingClientRect().top + scrollY - top);
      scheduleCheck();
    },
  });
  const optionButtons = [...governance.querySelectorAll('[data-governance-option]')];
  const reflectOption = () => optionButtons.forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.governanceOption === director.governanceOption)));
  reflectOption();
  optionButtons.forEach(button => listen(button, 'click', () => {
    navigation.settle();
    settleGovernance();
    director.governanceOption = button.dataset.governanceOption;
    root.dataset.governanceOption = director.governanceOption;
    const url = new URL(location.href);
    url.searchParams.set('governance', director.governanceOption);
    url.hash = 'governance';
    history.replaceState(null, '', url);
    reflectOption();
    playGovernanceArt();
  }));
  listen(document, 'click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || root.dataset.landingDialogOpen === 'true' || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const id = link.getAttribute('href').slice(1);
    const index = sections.findIndex(section => section.id === id || (id === 'swap' && section === swap) || (id === 'top' && section === sections[0]));
    if (index < 0) return;
    event.preventDefault(); navigation.goTo(index);
  });
  listen(window, 'scroll', () => {
    syncHeroTicker();
    scheduleCheck();
  }, { passive: true });
  listen(window, 'resize', () => {
    if (!sectionLayoutChanged()) { scheduleCheck(); return; }
    navigation.settle();
    if (director.issuerFlight || (director.issuerEntered && director.issuerCopy < 1)) settleIssuer();
    if (director.routeFlight) settleSwap();
    if (director.governanceFlight) settleGovernance();
    else if (governanceArtTween?.isActive()) settleGovernanceArt();
    scheduleCheck();
  }, { passive: true });
  pointerFollow = createPointerFollow({ gsap, director });
  listen(window, 'pointermove', event => {
    pointerFollow.move(event.clientX, event.clientY, innerWidth, innerHeight, event.pointerType);
  }, { passive: true });
  listen(document, 'pointerleave', () => pointerFollow.center());
  listen(window, 'blur', () => pointerFollow.reset());
  listen(document, 'visibilitychange', () => {
    if (document.hidden) { navigation.settle(); pointerFollow.reset(); }
    [intro, issuerTween, routeTween, governanceTween, governanceArtTween].forEach(tween => document.hidden ? tween?.pause() : tween?.resume());
    if (!document.hidden) checkSections();
  });
  listen(media, 'change', () => {
    director.reduced = media.matches || forceReduced || !scene.gpu;
    root.dataset.motion = director.reduced ? 'reduced' : 'full';
    carousel.setReduced(director.reduced);
    if (director.reduced) {
      pointerFollow.reset();
      navigation.settle();
      intro?.progress(1);
      if (director.issuerEntered) settleIssuer();
      if (director.routeEntered) settleSwap();
      if (director.governanceEntered) settleGovernance();
    }
    checkSections();
  });
  document.fonts.ready.then(scheduleCheck);
  checkSections();
  // Direct option links open at the finished card and play only its illustration.
  if (location.hash === '#governance') {
    settleGovernance();
    playGovernanceArt();
  }
}

function release() {
  clearTimeout(bootTimer);
  abort.abort();
  frames.forEach(cancelAnimationFrame);
  frames.clear();
  pending = 0;
  [intro, issuerTween, routeTween, governanceTween, governanceArtTween].forEach(tween => tween?.kill());
  governanceResize?.disconnect();
  pointerFollow?.dispose();
  // Navigation cancellation invokes callbacks; disposal must make those inert.
  navigation?.dispose();
  swapScene?.dispose();
  carousel?.dispose();
  scene?.dispose();
  globe?.dispose();
  governanceScene?.dispose();
  gsap?.ticker.remove(draw);
}

function failOpen(error) {
  if (disposed || failed) return;
  failed = true;
  release();
  delete root.dataset.typeLoading;
  delete root.dataset.governanceForeground;
  document.querySelector('.governance-outline').hidden = true;
  document.querySelectorAll('.governance-content, .governance-content > *, .governance-panel').forEach(element => {
    element.removeAttribute('style'); element.inert = false; element.removeAttribute('aria-hidden');
  });
  document.querySelectorAll('.swap-scene, .swap-scene *, .issuers *, .hero *').forEach(element => {
    if (element.closest('.landing-swap-host, .landing-swap-footer, [data-landing-interactive]')) return;
    element.removeAttribute('style');
    if (element.matches('.step, .issuers__copy, .swap-scene, .swap-copy, .swap-panel, .route-card')) {
      element.hidden = false; element.inert = false; element.removeAttribute('aria-hidden');
    }
  });
  root.classList.remove('has-js', 'is-loading');
  const footer = document.querySelector('.landing-swap-footer');
  if (footer) {
    footer.style.opacity = '1'; footer.style.visibility = 'visible';
    footer.inert = false; footer.removeAttribute('aria-hidden');
  }
  root.dataset.swapInteractive = 'true';
  onSwapReady(true);
  console.error('Gesture scene initialization failed:', error);
}

bootTimer = setTimeout(() => failOpen(new Error('Landing animation initialization timed out.')), 12000);
boot().then(() => clearTimeout(bootTimer), failOpen);

return { setSwapTokens, dispose() {
  if (disposed) return;
  disposed = true;
  release();
  root.classList.remove('has-js', 'is-loading');
  for (const key of ['swapInteractive', 'swapTokenTransition', 'governanceForeground', 'heroTicker', 'motion',
    'navigation', 'navigationCount', 'navigationFrom', 'navigationTo', 'panProgress',
    'section', 'activeSection', 'transition', 'previewVersion', 'fontPending', 'fontReady']) {
    delete root.dataset[key];
  }
} };
}
