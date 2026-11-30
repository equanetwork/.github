import { PAIRS } from './data.js';

const TURN_SECONDS = 0.8;
const DWELL_SECONDS = 6;

// Pair selection and automatic dwell own the timed turn; the renderer reads the director.
export function createIssuerCarousel({ director, gsap }) {
  const section = document.querySelector('#issuers');
  if (!section) throw new Error('Issuer carousel markup is missing.');
  const controls = section.querySelector('.carousel-controls');
  const content = section.querySelector('.issuers') || section;
  const panels = [...section.querySelectorAll('.step[data-step]')];
  const status = section.querySelector('.carousel-status');
  const current = section.querySelector('[data-carousel-current]');
  const total = section.querySelector('[data-carousel-total]');
  const issuerA = section.querySelector('[data-ticker="a"]');
  const issuerB = section.querySelector('[data-ticker="b"]');
  const cleanups = [];
  const wrap = index => ((index % PAIRS.length) + PAIRS.length) % PAIRS.length;
  let selected = wrap(Math.round(director.pair || 0));
  let rendered = selected;
  let visible = false;
  let reduced = !!director.reduced;
  let disposed = false;
  let turnTween = null;
  let hovered = false;
  let dwell = 0;
  let lastTime = null;

  director.pair = director.fromPair = director.toPair = selected;
  director.turn = 1;
  section.dataset.carouselMode = 'autoplay';
  if (status) status.setAttribute('aria-live', 'off');
  if (total) total.textContent = String(PAIRS.length).padStart(2, '0');

  function listen(element, type, handler) {
    if (!element) return;
    element.addEventListener(type, handler);
    cleanups.push(() => element.removeEventListener(type, handler));
  }

  function reason() {
    if (disposed) return 'disposed';
    if (reduced) return 'reduced-motion';
    if (!visible) return 'offscreen';
    if (document.hidden) return 'hidden-tab';
    if (hovered) return 'hover';
    const focused = document.activeElement;
    // Pointer clicks keep their native focus without permanently stopping
    // autoplay. Keyboard focus pauses it until focus leaves the carousel.
    if (focused && content.contains(focused) && focused.matches(':focus-visible')) return 'focus';
    return 'playing';
  }

  function reflectMode() {
    const mode = reason();
    const autoplay = mode === 'playing' ? 'playing' : 'paused';
    if (section.dataset.autoplay !== autoplay) section.dataset.autoplay = autoplay;
    if (section.dataset.autoplayReason !== mode) section.dataset.autoplayReason = mode;
    return mode;
  }

  function resetDwell() {
    dwell = 0;
    lastTime = null;
    reflectMode();
  }

  function showPair(index) {
    rendered = index;
    section.dataset.slide = String(index);
    panels.forEach(panel => {
      const active = Number(panel.dataset.step) === index;
      panel.classList.toggle('is-active', active);
      panel.setAttribute('aria-hidden', String(!active));
      panel.inert = !active;
    });
    const pair = PAIRS[index];
    if (issuerA) issuerA.textContent = pair.ia;
    if (issuerB) issuerB.textContent = pair.ib;
    if (current) current.textContent = String(index + 1).padStart(2, '0');
    if (status && status.dataset.slide !== String(index)) {
      const title = panels.find(panel => Number(panel.dataset.step) === index)?.querySelector('.step__meta').textContent.trim();
      status.textContent = `${title}. Slide ${index + 1} of ${PAIRS.length}.`;
      status.dataset.slide = String(index);
    }
  }

  function finishTurn() {
    director.turn = 1;
    director.pair = selected;
    director.fromPair = director.toPair = selected;
    turnTween = null;
    showPair(selected);
    resetDwell();
  }

  function settle() {
    if (disposed) return;
    turnTween?.kill();
    finishTurn();
  }

  function choose(index, manual = true) {
    if (disposed) return;
    // Finish an interrupted flip before starting from its destination.
    if (turnTween) settle();
    resetDwell();
    if (status) status.setAttribute('aria-live', manual ? 'polite' : 'off');
    const destination = wrap(index);
    if (destination === selected) return;
    director.fromPair = director.pair;
    director.toPair = destination;
    selected = destination;
    if (reduced || !visible) {
      finishTurn();
      return;
    }
    director.turn = 0;
    turnTween = gsap.to(director, {
      turn: 1,
      duration: TURN_SECONDS,
      ease: 'power2.inOut',
      onUpdate() {
        const index = director.turn < 0.5 ? director.fromPair : director.toPair;
        if (rendered !== index) showPair(index);
      },
      onComplete: finishTurn,
    });
  }

  listen(section.querySelector('[data-carousel="prev"]'), 'click', () => choose(selected - 1));
  listen(section.querySelector('[data-carousel="next"]'), 'click', () => choose(selected + 1));
  listen(controls, 'keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let destination;
    if (event.key === 'ArrowRight') destination = selected + 1;
    else if (event.key === 'ArrowLeft') destination = selected - 1;
    else if (event.key === 'Home') destination = 0;
    else if (event.key === 'End') destination = PAIRS.length - 1;
    else return;
    event.preventDefault();
    choose(destination);
  });
  listen(content, 'pointerenter', event => {
    if (event.pointerType === 'touch') return;
    hovered = true;
    resetDwell();
  });
  listen(content, 'pointerleave', () => {
    hovered = false;
    resetDwell();
  });
  listen(content, 'focusin', resetDwell);
  listen(content, 'focusout', resetDwell);
  listen(document, 'visibilitychange', () => {
    if (document.hidden && turnTween) settle();
    resetDwell();
  });

  function tick(time) {
    if (disposed) return;
    const elapsed = lastTime === null ? 0 : Math.min(0.1, Math.max(0, time - lastTime));
    lastTime = time;
    if (reflectMode() !== 'playing' || turnTween) return;
    dwell += elapsed;
    if (dwell >= DWELL_SECONDS) choose(selected + 1, false);
  }
  gsap.ticker.add(tick);
  showPair(selected);
  reflectMode();

  return {
    setVisible(value) {
      if (disposed || visible === !!value) return;
      visible = !!value;
      if (!visible && turnTween) settle();
      resetDwell();
    },
    setReduced(value) {
      if (disposed) return;
      reduced = !!value;
      if (reduced && turnTween) settle();
      resetDwell();
    },
    settle,
    getState() {
      return { selected, rendered, from: director.fromPair, to: director.toPair,
        turn: director.turn, visible, playing: reason() === 'playing', reason: reason(),
        elapsed: dwell, dwell: DWELL_SECONDS };
    },
    dispose() {
      if (disposed) return;
      settle();
      disposed = true;
      gsap.ticker.remove(tick);
      reflectMode();
      cleanups.forEach(remove => remove());
    },
  };
}
