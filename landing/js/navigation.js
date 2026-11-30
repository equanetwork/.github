import { trackSectionLayout } from './section-layout.js?v=20261110-touch';

const PAN_SECONDS = 1.4;
const GESTURE_GAP = 220;
const WHEEL_THRESHOLD = 18;
const TOUCH_THRESHOLD = 32;
const EDGE = 2;

// One input burst starts one timed pan. The page still has real document
// sections, so tall content, the footer and the scrollbar remain reachable.
export function createSectionNavigation({ gsap, sections, onStart = () => {},
  onComplete = () => {}, onCancel = () => {}, isReduced = () => false,
  isComplete = () => false, onNativeScroll = () => {} }) {
  const root = document.documentElement;
  const pages = [...sections].filter(Boolean);
  const sectionLayoutChanged = trackSectionLayout(pages);
  const cleanups = [];
  let tween = null, active = null, disposed = false, count = 0;
  let touch = null;
  let blocking = true, releaseWanted = false, releaseTimer = null;
  const wheel = { last: -Infinity, total: 0, direction: 0, consumed: false, magnitude: 0, native: false };

  const maxScroll = () => Math.max(0, root.scrollHeight - innerHeight);
  const clampY = value => Math.max(0, Math.min(maxScroll(), value));
  const top = index => pages[index].getBoundingClientRect().top + scrollY;
  const destination = index => clampY(top(index));
  const listen = (target, type, handler, options) => {
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  };

  function indexAt(y = scrollY) {
    let index = 0;
    for (let i = 1; i < pages.length; i++) {
      if (y >= destination(i) - EDGE) index = i;
    }
    return index;
  }

  function updateState() {
    const index = active ? active.to : indexAt();
    root.dataset.navigation = active ? 'moving' : 'idle';
    root.dataset.section = pages[index]?.id || '';
    root.dataset.activeSection = pages[index]?.id || '';
    root.dataset.navigationCount = String(count);
  }

  function finish() {
    if (!active) return;
    const completed = active;
    tween = null;
    active = null;
    root.dataset.panProgress = '1.0';
    updateState();
    onComplete({ ...completed });
    if (releaseWanted) releaseWhenIdle();
  }

  function settle() {
    if (!active || disposed) return;
    tween?.kill();
    active.endY = destination(active.to);
    window.scrollTo(0, active.endY);
    finish();
  }

  function cancel() {
    if (!active || disposed) return;
    const cancelled = { ...active, scrollY };
    tween?.kill();
    tween = null;
    active = null;
    updateState();
    onCancel(cancelled);
    if (releaseWanted) releaseWhenIdle();
  }

  function releaseWhenIdle() {
    clearTimeout(releaseTimer);
    releaseTimer = null;
    if (disposed || !releaseWanted || !blocking || active || touch) return;
    const remaining = GESTURE_GAP - (performance.now() - wheel.last);
    if (remaining > 0) {
      releaseTimer = setTimeout(releaseWhenIdle, remaining);
      return;
    }
    // Even a returning non-passive listener keeps native scrolling dependent
    // on the main thread. Remove it only after its initiating input is over.
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('touchmove', onTouchMove);
    blocking = false;
  }

  function refreshCompletion(allTerminal) {
    if (disposed) return;
    releaseWanted = !!allTerminal;
    clearTimeout(releaseTimer);
    releaseTimer = null;
    if (releaseWanted) releaseWhenIdle();
    else if (!blocking) {
      window.addEventListener('wheel', onWheel, { passive: false });
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      blocking = true;
    }
  }

  function goTo(index, { force = false } = {}) {
    if (disposed || active || !pages.length || !Number.isFinite(index)) return false;
    sectionLayoutChanged();
    const to = Math.max(0, Math.min(pages.length - 1, Math.round(index)));
    const startY = scrollY, endY = destination(to), from = indexAt();
    if (Math.abs(startY - endY) <= EDGE) return false;
    if (force) refreshCompletion(false);
    if (!force && isComplete(to)) {
      onNativeScroll();
      pages[to].scrollIntoView({ behavior: isReduced() ? 'auto' : 'smooth', block: 'start' });
      return true;
    }
    const duration = isReduced() ? 0 : PAN_SECONDS;
    active = { from, to, startY, endY, duration, force };
    root.dataset.panProgress = '0.0';
    count++;
    root.dataset.navigationFrom = pages[from]?.id || '';
    root.dataset.navigationTo = pages[to]?.id || '';
    updateState();
    // Capture the visible source artwork before the first scroll write.
    onStart({ ...active });
    if (!active) return true;
    if (!duration) {
      window.scrollTo(0, endY);
      finish();
      return true;
    }
    const position = { y: startY };
    tween = gsap.to(position, { y: endY, duration, ease: 'power2.inOut',
      onUpdate: () => {
        root.dataset.panProgress = Math.max(0, Math.min(1, (position.y - startY) / (endY - startY))).toFixed(1);
        window.scrollTo(0, position.y);
      }, onComplete: finish });
    return true;
  }

  // Return the free-reading edge of the current section. A section taller
  // than the viewport must finish scrolling before its handoff can begin.
  function readingEdge(index, direction) {
    if (direction < 0) return destination(index);
    const rect = pages[index].getBoundingClientRect();
    return clampY(top(index) + Math.max(0, rect.height - innerHeight));
  }

  function hasNestedScroll(target, direction) {
    for (let element = target?.nodeType === 1 ? target : target?.parentElement;
      element && element !== document.body && element !== root; element = element.parentElement) {
      if (element.scrollHeight <= element.clientHeight + EDGE) continue;
      const overflow = getComputedStyle(element).overflowY;
      if (!/(auto|scroll|overlay)/.test(overflow)) continue;
      const room = direction > 0
        ? element.scrollHeight - element.clientHeight - element.scrollTop : element.scrollTop;
      if (room > EDGE) return true;
    }
    return false;
  }

  function unfinishedTarget(direction) {
    for (let index = indexAt() + direction; index >= 0 && index < pages.length; index += direction) {
      if (!isComplete(index)) return index;
    }
    return null;
  }

  function roomBefore(target, direction) {
    if (target === null) return 0;
    const edge = readingEdge(target - direction, direction);
    return Math.max(0, direction * (edge - scrollY));
  }

  const ignoresGesture = target => root.dataset.landingDialogOpen === 'true'
    || !!target?.closest?.('[data-landing-interactive]');

  const ignoresWheel = target => {
    if (root.dataset.landingDialogOpen === 'true') return true;
    const control = target?.closest?.(
      'select, textarea, input[type="number"], input[type="range"], [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="spinbutton"], [role="listbox"], [role="combobox"]');
    if (control?.contains(document.activeElement)) return true;
    const interactive = target?.closest?.('[data-landing-interactive]');
    // Form backgrounds and ordinary links/buttons do not consume a wheel.
    return !!interactive && !interactive.matches(
      '.landing-swap-host, .landing-swap-feedback-host, a, button, input, select, textarea');
  };

  function onWheel(event) {
    if (disposed || ignoresWheel(event.target) || event.defaultPrevented || event.ctrlKey || event.metaKey
      || !event.deltaY) return;
    const direction = Math.sign(event.deltaY);
    if (hasNestedScroll(event.target, direction)) return;
    const line = parseFloat(getComputedStyle(root).fontSize) || 16;
    let delta = event.deltaY * (event.deltaMode === 1 ? line : event.deltaMode === 2 ? innerHeight : 1);
    const magnitude = Math.abs(delta);
    // Safari can keep emitting a momentum tail between two deliberate swipes.
    // Rearm on a new impulse or reversal after landing, without queuing pans.
    // A mostly horizontal gesture with only vertical noise stays put.
    const target = unfinishedTarget(direction);
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 4 && magnitude < WHEEL_THRESHOLD) {
      if (active || wheel.consumed || target !== null) event.preventDefault();
      return;
    }
    const now = performance.now();
    const renewed = wheel.consumed && !active && (direction !== wheel.direction
      || (magnitude >= WHEEL_THRESHOLD * 2 && magnitude > wheel.magnitude * 2.5));
    if (now - wheel.last > GESTURE_GAP || renewed) {
      wheel.total = 0;
      wheel.direction = direction;
      wheel.consumed = false;
      wheel.native = false;
    }
    wheel.last = now;
    wheel.magnitude = magnitude;
    if (active || wheel.consumed) {
      event.preventDefault();
      wheel.consumed = true;
      return;
    }
    if (target === null) {
      if (!wheel.native || wheel.direction !== direction) onNativeScroll();
      wheel.native = true;
      wheel.direction = direction;
      return;
    }
    // Claim the first event when an unfinished boundary lies ahead. Native
    // touch/trackpad ownership cannot reliably be reclaimed later in a fling.
    event.preventDefault();
    wheel.native = false;
    const room = roomBefore(target, direction);
    if (room > EDGE) {
      // Read at the supplied speed, but never let inertia cross the edge.
      // Any movement beyond the edge belongs to this same handoff.
      window.scrollTo(0, scrollY + direction * Math.min(Math.abs(delta), room));
      delta = direction * Math.max(0, Math.abs(delta) - room);
      wheel.total = 0;
      wheel.direction = direction;
      if (!delta) return;
    }
    if (direction !== wheel.direction) {
      wheel.direction = direction;
      wheel.total = 0;
    }
    wheel.total += Math.abs(delta);
    if (wheel.total < WHEEL_THRESHOLD) return;
    wheel.consumed = true;
    goTo(target);
  }

  const isControl = target => !!target?.closest?.(
    'input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="tab"], [role="slider"]');

  function onKey(event) {
    if (disposed || ignoresGesture(event.target) || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') {
      if (active) { event.preventDefault(); cancel(); }
      return;
    }
    if (isControl(event.target)) return;
    const down = ['ArrowDown', 'PageDown', ' ', 'Spacebar'].includes(event.key);
    const up = ['ArrowUp', 'PageUp'].includes(event.key) || (down && event.shiftKey);
    if (!down && !up && event.key !== 'Home' && event.key !== 'End') return;
    if (active) { event.preventDefault(); return; }
    if (event.key === 'Home' || event.key === 'End') {
      const target = event.key === 'Home' ? 0 : pages.length - 1;
      if (isComplete(target)) { onNativeScroll(); return; }
      event.preventDefault();
      if (!event.repeat) goTo(target);
      return;
    }
    const direction = up ? -1 : 1;
    if (hasNestedScroll(event.target, direction)) return;
    const target = unfinishedTarget(direction);
    if (target === null) { onNativeScroll(); return; }
    if (event.repeat) { event.preventDefault(); return; }
    const index = indexAt(), room = roomBefore(target, direction);
    if (room > EDGE) {
      const pageKey = !event.key.startsWith('Arrow');
      if (pageKey && index !== pages.length - 1) {
        event.preventDefault();
        window.scrollTo(0, scrollY + direction * Math.min(room, innerHeight * .85));
      }
      return;
    }
    event.preventDefault(); goTo(target);
  }

  function onTouchStart(event) {
    if (disposed || ignoresTouch(event.target) || event.defaultPrevented || event.touches.length !== 1) { touch = null; return; }
    const point = event.touches[0];
    touch = { x: point.clientX, y: point.clientY, lastY: point.clientY,
      consumed: false, vertical: false, direction: 0, total: 0, owned: false,
      native: hasNestedScroll(event.target, 1) || hasNestedScroll(event.target, -1) };
  }

  const ignoresTouch = target => {
    if (root.dataset.landingDialogOpen === 'true' || isControl(target)) return true;
    const interactive = target?.closest?.('[data-landing-interactive]');
    return !!interactive && !interactive.matches('.landing-swap-host, .landing-swap-feedback-host');
  };

  function onTouchMove(event) {
    if (disposed || ignoresTouch(event.target) || !touch || event.touches.length !== 1) { touch = null; return; }
    if (touch.native) return;
    if (event.defaultPrevented || !event.cancelable) { touch.native = true; return; }
    if (active || touch.consumed) { event.preventDefault(); touch.consumed = true; return; }
    const point = event.touches[0], dx = point.clientX - touch.x, dy = touch.y - point.clientY;
    let delta = touch.lastY - point.clientY;
    const direction = Math.sign(delta || dy);
    const target = direction ? unfinishedTarget(direction) : unfinishedTarget(1) ?? unfinishedTarget(-1);
    if (!touch.owned && target === null) {
      onNativeScroll();
      touch.native = true;
      return;
    }
    // Keep the chosen ownership for this contact, including reversals and
    // its consumed tail, rather than handing momentum back midway through.
    touch.owned = true;
    event.preventDefault();
    touch.lastY = point.clientY;
    if (!touch.vertical && Math.abs(dy) <= Math.abs(dx)) return;
    touch.vertical = true;
    if (!delta) return;
    const room = roomBefore(target, direction);
    if (room > EDGE) {
      window.scrollTo(0, scrollY + direction * Math.min(Math.abs(delta), room));
      delta = direction * Math.max(0, Math.abs(delta) - room);
      touch.total = 0;
      touch.direction = direction;
      if (!delta) return;
    }
    if (target === null) {
      onNativeScroll();
      window.scrollTo(0, clampY(scrollY + delta));
      touch.total = 0;
      return;
    }
    if (direction !== touch.direction) {
      touch.direction = direction;
      touch.total = 0;
    }
    touch.total += Math.abs(delta);
    if (touch.total < TOUCH_THRESHOLD) return;
    touch.consumed = true;
    goTo(target);
  }

  listen(window, 'wheel', onWheel, { passive: false });
  listen(window, 'keydown', onKey);
  listen(window, 'touchstart', onTouchStart, { passive: true });
  listen(window, 'touchmove', onTouchMove, { passive: false });
  const endTouch = () => {
    touch = null;
    if (releaseWanted) releaseWhenIdle();
  };
  listen(window, 'touchend', endTouch, { passive: true });
  listen(window, 'touchcancel', endTouch, { passive: true });
  listen(window, 'scroll', () => { if (!active) updateState(); }, { passive: true });
  listen(window, 'resize', () => {
    if (sectionLayoutChanged()) settle();
    updateState();
  }, { passive: true });
  listen(document, 'visibilitychange', () => { if (document.hidden) settle(); });
  root.dataset.panProgress = '1.0';
  updateState();

  return {
    goTo, settle, refreshCompletion,
    getState: () => ({ moving: !!active, index: active?.to ?? indexAt(),
      section: pages[active?.to ?? indexAt()]?.id, count, transition: active ? { ...active } : null }),
    dispose() {
      if (disposed) return;
      cancel();
      disposed = true;
      clearTimeout(releaseTimer);
      cleanups.forEach(remove => remove());
      updateState();
    },
  };
}

if (import.meta.vitest) {
  const { describe, it, expect, vi, afterEach } = import.meta.vitest;
  let navigation;
  afterEach(() => {
    navigation?.dispose();
    navigation = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function fixture(completed = [0], reduced = false) {
    const done = new Set(completed), tweens = [];
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('innerWidth', 1000);
    vi.stubGlobal('innerHeight', 800);
    vi.stubGlobal('scrollX', 0);
    vi.stubGlobal('scrollY', 0);
    const root = { dataset: {}, scrollHeight: 4000 };
    const doc = Object.assign(new EventTarget(), { documentElement: root, hidden: false,
      body: {}, activeElement: null });
    const browser = Object.assign(new EventTarget(), { scrollTo: vi.fn((x, y) => {
      globalThis.scrollY = y;
    }) });
    vi.spyOn(browser, 'addEventListener');
    vi.spyOn(browser, 'removeEventListener');
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', browser);
    vi.stubGlobal('getComputedStyle', () => ({ fontSize: '16px', overflowY: 'visible' }));
    const sections = ['hero', 'issuers', 'aggregators', 'governance'].map((id, index) => ({
      id, getBoundingClientRect: () => ({ top: index * 800 - scrollY, left: 0, width: 1000, height: 800 }),
      scrollIntoView: vi.fn(() => { globalThis.scrollY = index * 800; }),
    }));
    const callbacks = { onStart: vi.fn(), onComplete: vi.fn(), onNativeScroll: vi.fn() };
    navigation = createSectionNavigation({ sections, ...callbacks, isReduced: () => reduced,
      isComplete: index => done.has(index), gsap: { to: (position, options) => {
        const tween = { position, options, kill: vi.fn() };
        tweens.push(tween);
        return tween;
      } } });
    const dispatch = (type, properties) => {
      const event = Object.assign(new Event(type, { cancelable: true }), properties);
      browser.dispatchEvent(event);
      return event;
    };
    return { done, tweens, sections, browser, ...callbacks,
      advance: milliseconds => { now += milliseconds; },
      wheel: deltaY => dispatch('wheel', { deltaY, deltaX: 0, deltaMode: 0 }),
      key: (key, repeat = false) => dispatch('keydown', { key, repeat }),
      touch: (type, clientY) => dispatch(type, { touches: [{ clientX: 100, clientY }] }),
      finish() {
        const { position, options } = tweens.at(-1);
        position.y = options.y;
        options.onUpdate();
        options.onComplete();
      },
    };
  }

  describe('completed section navigation', () => {
    it('retains the first wheel threshold, capture-before-scroll and original timed pan', () => {
      const state = fixture();
      state.onStart.mockImplementation(() => expect(scrollY).toBe(0));
      expect(state.wheel(17).defaultPrevented).toBe(true);
      expect(state.tweens).toHaveLength(0);
      state.advance(20);
      state.wheel(1);
      expect(state.tweens).toHaveLength(1);
      expect(state.tweens[0].options).toMatchObject({ y: 800, duration: 1.4, ease: 'power2.inOut' });
      expect(state.onStart).toHaveBeenCalledWith(expect.objectContaining({ from: 0, to: 1 }));
      state.finish();
      expect(scrollY).toBe(800);
      expect(state.onComplete).toHaveBeenCalledOnce();
    });

    it('moves continuously through a completed prefix and clamps before the first unfinished pan', () => {
      const state = fixture([0, 1, 2]);
      state.wheel(1000);
      expect(scrollY).toBe(1000);
      expect(state.tweens).toHaveLength(0);
      state.wheel(610);
      expect(scrollY).toBe(1600);
      expect(state.tweens).toHaveLength(0);
      state.wheel(8);
      expect(state.tweens).toHaveLength(1);
      expect(state.onStart).toHaveBeenCalledWith(expect.objectContaining({ from: 2, to: 3, startY: 1600 }));
    });

    it('uses one native scroll for completed explicit navigation without replaying or counting a pan', () => {
      const state = fixture([0, 1]);
      state.onNativeScroll.mockImplementation(() => expect(scrollY).toBe(0));
      expect(navigation.goTo(1)).toBe(true);
      expect(state.sections[1].scrollIntoView).toHaveBeenCalledExactlyOnceWith({ behavior: 'smooth', block: 'start' });
      expect(state.onNativeScroll).toHaveBeenCalledOnce();
      expect(state.onStart).not.toHaveBeenCalled();
      expect(state.tweens).toHaveLength(0);
      expect(navigation.getState()).toMatchObject({ index: 1, count: 0, moving: false });
    });

    it('allows explicit replay to force the original pan into a completed target', () => {
      const state = fixture([0, 1]);
      navigation.goTo(1, { force: true });
      expect(state.onStart).toHaveBeenCalledWith(expect.objectContaining({ to: 1, force: true }));
      expect(state.tweens).toHaveLength(1);
      expect(state.sections[1].scrollIntoView).not.toHaveBeenCalled();
      expect(navigation.getState().count).toBe(1);
    });

    it('passes reverse scrolling and repeated keys through natively, then permits a native second descent', () => {
      const state = fixture([0, 1, 2, 3]);
      globalThis.scrollY = 2400;
      expect(state.wheel(-500).defaultPrevented).toBe(false);
      expect(state.key('PageUp', true).defaultPrevented).toBe(false);
      expect(state.key('Home').defaultPrevented).toBe(false);
      globalThis.scrollY = 0;
      state.advance(221);
      expect(state.wheel(1500).defaultPrevented).toBe(false);
      expect(state.key('End').defaultPrevented).toBe(false);
      expect(state.tweens).toHaveLength(0);
      expect(state.onStart).not.toHaveBeenCalled();
    });

    it('consumes the initiating wheel tail after completion but releases a fresh return gesture', () => {
      const state = fixture();
      state.wheel(18);
      state.finish();
      state.done.add(1);
      state.advance(20);
      expect(state.wheel(2).defaultPrevented).toBe(true);
      expect(state.onNativeScroll).not.toHaveBeenCalled();
      state.advance(221);
      expect(state.wheel(-40).defaultPrevented).toBe(false);
      expect(state.onNativeScroll).toHaveBeenCalledOnce();
      expect(state.tweens).toHaveLength(1);
    });

    it('retains the first touch threshold and consumes that contact until a fresh native return', () => {
      const state = fixture();
      state.touch('touchstart', 600);
      expect(state.touch('touchmove', 569).defaultPrevented).toBe(true);
      expect(state.tweens).toHaveLength(0);
      state.touch('touchmove', 568);
      expect(state.tweens).toHaveLength(1);
      state.finish();
      state.done.add(1);
      expect(state.touch('touchmove', 550).defaultPrevented).toBe(true);
      state.touch('touchend', 550);
      state.touch('touchstart', 500);
      expect(state.touch('touchmove', 540).defaultPrevented).toBe(false);
      expect(state.onNativeScroll).toHaveBeenCalledOnce();
      expect(state.tweens).toHaveLength(1);
    });

    it('uses the broadly supported auto behavior for completed reduced-motion navigation', () => {
      const state = fixture([0, 1], true);
      navigation.goTo(1);
      expect(state.sections[1].scrollIntoView).toHaveBeenCalledExactlyOnceWith({ behavior: 'auto', block: 'start' });
      expect(state.tweens).toHaveLength(0);
    });

    it('waits for both the consumed wheel tail and touch contact before removing only the blockers', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const state = fixture();
      state.wheel(18);
      state.finish();
      [1, 2, 3].forEach(index => state.done.add(index));
      navigation.refreshCompletion(true);
      state.advance(100);
      vi.advanceTimersByTime(100);
      expect(state.wheel(2).defaultPrevented).toBe(true);
      state.advance(120);
      vi.advanceTimersByTime(120);
      expect(state.browser.removeEventListener).not.toHaveBeenCalled();
      state.touch('touchstart', 600);
      state.advance(100);
      vi.advanceTimersByTime(100);
      expect(state.browser.removeEventListener).not.toHaveBeenCalled();
      state.touch('touchend', 600);
      expect(state.browser.removeEventListener.mock.calls.map(([type]) => type)).toEqual(['wheel', 'touchmove']);
      expect(state.wheel(10).defaultPrevented).toBe(false);
    });

    it('rearms the blocking listeners for forced replay and does not release them until completion is refreshed', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const state = fixture([0, 1, 2, 3]);
      navigation.refreshCompletion(true);
      expect(state.browser.removeEventListener).toHaveBeenCalledTimes(2);
      navigation.goTo(1, { force: true });
      for (const type of ['wheel', 'touchmove']) {
        expect(state.browser.addEventListener.mock.calls.filter(([name]) => name === type)).toHaveLength(2);
      }
      expect(state.wheel(1).defaultPrevented).toBe(true);
      state.finish();
      state.advance(221);
      vi.advanceTimersByTime(221);
      expect(state.browser.removeEventListener).toHaveBeenCalledTimes(2);
      navigation.refreshCompletion(true);
      expect(state.browser.removeEventListener).toHaveBeenCalledTimes(4);
    });
  });
}
