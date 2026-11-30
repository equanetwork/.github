// One fixed canvas carries the actual visible coins across a section pan.
// Controllers capture viewport poses before moving the page; renderers read them.
import { MeshCoin, loadCoinModel, TOKEN_TICKERS } from './coin-mesh.js';
import { PAIRS, HERO_COINS } from './data.js';
import { sampleGovernance } from './governance-motion.js';

const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, amount) => a + (b - a) * amount;
const smooth = value => value * value * (3 - 2 * value);
const TAU = Math.PI * 2, DOCK = 24 * Math.PI / 180;
const pairAt = index => PAIRS[Math.max(0, Math.min(PAIRS.length - 1, Math.round(index || 0)))];
const imageURL = ticker => new URL(`../assets/coins/${ticker.toLowerCase()}-study.svg`, import.meta.url).href;

export async function createCoinScene(canvas, fallback, director, swapScene, signal) {
  const hero = document.getElementById('hero');
  const issuers = document.getElementById('issuers');
  const route = document.getElementById('aggregators');
  const slots = Object.fromEntries(['a', 'b'].map(lead => [lead,
    issuers.querySelector(`[data-slot="coin-${lead}"]`)]));
  const routeSlots = Object.fromEntries(['a', 'b'].map(lead => [lead,
    route.querySelector(`[data-route-slot="${lead}"]`)]));
  // The cropped globe's composition supplies token locations in CSS. Their
  // existing animation remains independent of those responsive base poses.
  const heroAnchors = new Map(HERO_COINS.map(cfg => [cfg.t,
    hero.querySelector?.(`[data-hero-token="${cfg.t}"]`)]).filter(([, anchor]) => anchor));
  const phone = matchMedia('(max-width: 860px)');
  const renderers = new Map();
  let gpu = false, disposed = false, snapshot = [], layout, routeSourcePoses = null, routePoses = {};
  // Keep the completed half-turns after each carousel transition. Resetting the
  // controller's local progress must not snap a mesh back onto its front face.
  const carousel = { key: '', active: false, base: 0, rest: 0 };
  fallback.setAttribute('aria-hidden', 'true');

  const entry = (group, cfg, index) => {
    const image = document.createElement('img');
    image.alt = '';
    image.src = imageURL(cfg.t);
    image.dataset.token = cfg.t;
    image.dataset.group = group;
    if (cfg.lead) image.dataset.lead = cfg.lead;
    image.hidden = true;
    fallback.append(image);
    return { group, cfg, index, image };
  };
  const heroEntries = [...HERO_COINS]
    .sort((a, b) => Number(!!b.back) - Number(!!a.back))
    .map((cfg, index) => ({ cfg, index }))
    .filter(({ cfg }) => !heroAnchors.size || cfg.lead || heroAnchors.has(cfg.t))
    .map(({ cfg, index }) => entry('hero', cfg, index));
  const issuerEntries = ['a', 'b'].map((lead, index) => entry('issuer', {
    ...HERO_COINS.find(coin => coin.lead === lead), lead,
  }, index));
  const routeEntries = ['a', 'b'].map((lead, index) => entry('route', {
    t: PAIRS[0][lead], lead,
  }, index));
  const entries = [...heroEntries, ...issuerEntries, ...routeEntries];

  const slotRects = new Map();

  function resize() {
    slotRects.clear();
    if (disposed) return;
    const surface = gpu ? canvas : fallback;
    const css = getComputedStyle(hero);
    const root = getComputedStyle(document.documentElement);
    const fontSize = parseFloat(root.fontSize);
    const token = root.getPropertyValue('--sp-3').trim();
    layout = {
      W: surface.clientWidth, H: surface.clientHeight,
      pad: parseFloat(css.paddingLeft) || 0,
      unit: slots.a.getBoundingClientRect().width,
      bob: parseFloat(token) * (token.endsWith('rem') ? fontSize : 1),
    };
  }
  resize();
  const observer = new ResizeObserver(resize);
  [canvas, fallback, hero, issuers, route, ...Object.values(slots), ...Object.values(routeSlots), ...heroAnchors.values()]
    .filter(Boolean).forEach(element => observer.observe(element));
  addEventListener('resize', resize);
  document.fonts.ready.then(resize);
  signal?.addEventListener('abort', dispose, { once: true });
  if (signal?.aborted) dispose();

  try {
    const models = await Promise.all([...TOKEN_TICKERS, 'EQUA'].map(ticker => loadCoinModel(ticker, signal)));
    if (disposed) return { draw, resize, gpu: false, getSnapshot: () => [], dispose };
    for (const model of models) renderers.set(model.meta.ticker, new MeshCoin(canvas, model, {
      transparent: true,
      onLost: () => { gpu = false; canvas.hidden = true; },
      onRestore: () => { gpu = true; canvas.hidden = false; },
    }));
    gpu = true;
  } catch (error) {
    if (disposed) return { draw, resize, gpu: false, getSnapshot: () => [], dispose };
    canvas.hidden = true;
    console.warn('Static token scene:', error.message);
  }

  const atSlot = element => {
    let rect = slotRects.get(element);
    if (!rect) {
      const measured = element.getBoundingClientRect();
      rect = { left: measured.left, top: measured.top + scrollY, width: measured.width, height: measured.height };
      slotRects.set(element, rect);
    }
    return { cx: rect.left + rect.width / 2, cy: rect.top - scrollY + rect.height / 2, R: rect.width / 2 };
  };

  function carouselState() {
    const from = director.fromPair ?? director.pair ?? 0;
    const to = director.toPair ?? director.pair ?? 0;
    const turn = clamp(director.turn || 0);
    const key = `${from}:${to}`;
    // The controller can settle a turn and select its next destination in one
    // event, without a rendered frame at turn=1. Carry that completed half-turn
    // forward before adopting the next pair, including an offscreen settle.
    if (carousel.active && key !== carousel.key) {
      carousel.rest = carousel.base + 1;
      carousel.active = false;
    }
    if (from !== to && director.pair === from
        && (key !== carousel.key || (!carousel.active && turn < 1))) {
      carousel.key = key;
      carousel.base = carousel.rest;
      carousel.active = true;
    }
    if (carousel.active) {
      const state = { turn, angle: (carousel.base + turn) * Math.PI,
        pair: pairAt(turn < .5 ? from : to) };
      if (turn >= 1) {
        carousel.rest = carousel.base + 1;
        carousel.active = false;
      }
      return state;
    }
    return { turn: 0, angle: carousel.rest * Math.PI, pair: pairAt(director.pair) };
  }

  function draw() {
    if (!layout || disposed) return;
    const d = director, { W, H, pad, unit, bob: bobSize } = layout;
    const time = d.time || 0, reduced = d.reduced || !gpu, motion = reduced ? 0 : 1;
    const surface = gpu ? canvas : fallback;
    const heroRect = hero.getBoundingClientRect();
    const canvasRect = surface.getBoundingClientRect();
    const halfColumn = (heroRect.width - pad * 2) / 2;
    const centerX = heroRect.left + heroRect.width / 2;
    const reveal = clamp(d.issuerReveal || 0);
    const arriving = !!d.issuerEntered && (reveal < 1 || !!d.issuerFlight) && !reduced;
    const current = carouselState();
    const heroPoses = new Map();
    const governance = d.governanceFlight && !reduced
      ? sampleGovernance(d.governanceTime, d.governanceFlight, { width: W, height: H }) : null;
    // Share one canvas measurement across every token in this frame.
    const viewport = { width: surface.clientWidth, height: surface.clientHeight,
      pixelRatio: Math.min(devicePixelRatio || 1, 2) };
    let foregroundCoin = null;
    let first = true;
    snapshot = [];
    routePoses = {};

    function render(item, pose, ticker, hidden = false) {
      const visible = !!ticker && !hidden && pose.alpha > .002 && pose.R > .1
        && pose.cx + pose.R > canvasRect.left && pose.cx - pose.R < canvasRect.left + W
        && pose.cy + pose.R > canvasRect.top && pose.cy - pose.R < canvasRect.top + H;
      const hiddenImage = gpu || !visible;
      if (item.image.hidden !== hiddenImage) item.image.hidden = hiddenImage;
      if (item.group === 'route') {
        const owned = visible && (gpu || (item.image.complete && item.image.naturalWidth > 0 && item.image.dataset.token === ticker));
        const lead = item.cfg.lead;
        const anchor = route.querySelector(`[data-live-token="${lead}"]`);
        const original = route.querySelector(`[data-token="${lead}"]`);
        const renderedToken = owned ? ticker : '';
        if (anchor) {
          if (owned) {
            if (anchor.dataset.liveRendered !== 'true') anchor.dataset.liveRendered = 'true';
          } else if (anchor.dataset.liveRendered !== undefined) delete anchor.dataset.liveRendered;
          if (anchor.dataset.renderedToken !== renderedToken) anchor.dataset.renderedToken = renderedToken;
        }
        if (original && original.dataset.renderedToken !== renderedToken) original.dataset.renderedToken = renderedToken;
      }
      if (!visible) return;
      snapshot.push({ ...pose, group: item.group, lead: item.cfg.lead || null, ticker });
      if (gpu) {
        renderers.get(ticker).draw({ ...pose, cx: pose.cx - canvasRect.left,
          cy: pose.cy - canvasRect.top, clear: first }, viewport);
        first = false;
      } else {
        if (item.image.dataset.token !== ticker) {
          item.image.src = imageURL(ticker);
          item.image.dataset.token = ticker;
        }
        Object.assign(item.image.style, {
          width: `${pose.R * 2}px`, height: `${pose.R * 2}px`,
          left: `${pose.cx - pose.R - canvasRect.left}px`,
          top: `${pose.cy - pose.R - canvasRect.top}px`, opacity: String(pose.alpha),
        });
      }
    }

    for (const item of heroEntries) {
      const { cfg, index } = item;
      const pos = phone.matches ? { ...cfg, ...cfg.phone } : cfg;
      const anchor = heroAnchors.get(cfg.t);
      const base = anchor ? atSlot(anchor) : {
        cx: centerX + pos.x * halfColumn,
        cy: heroRect.top + heroRect.height / 2 + pos.y * heroRect.height / 2,
        R: unit * pos.s / 2,
      };
      const intro = smooth(clamp((d.intro ?? 1) * 1.7 - index * .07));
      // Smaller tokens suggest more distant layers. Keep their extra pointer
      // travel restrained, and derive it from the responsive resting diameter.
      const relativeSize = unit > 0 ? base.R * 2 / unit : pos.s;
      const parallaxStrength = mix(1.3, .55, clamp((relativeSize - .4) / .75));
      const parallaxX = -(d.mouseX || 0) * unit * .09 * parallaxStrength * motion;
      const parallaxY = -(d.mouseY || 0) * unit * .06 * parallaxStrength * motion;
      if (anchor) {
        const diagnostics = { parallaxStrength: parallaxStrength.toFixed(3),
          parallaxX: parallaxX.toFixed(3), parallaxY: parallaxY.toFixed(3) };
        for (const [name, value] of Object.entries(diagnostics)) {
          if (anchor.dataset[name] !== value) anchor.dataset[name] = value;
        }
      }
      const pose = {
        cx: base.cx + parallaxX,
        cy: base.cy + parallaxY
          + Math.sin(time * .7 + cfg.phase) * bobSize * motion,
        R: base.R * (reduced ? 1 : mix(.55, 1, intro)),
        yaw: pos.yaw + Math.sin(time * .32 + cfg.phase) * .85 * motion,
        pitch: .25 + Math.sin(time * .45 + cfg.phase) * .22 * motion,
        roll: reduced ? 0 : .12, alpha: intro,
      };
      if (cfg.lead) heroPoses.set(cfg.lead, pose);
      // The hero is a normal document section. Restore its own pair after the
      // one-time handoff so revisiting it never reveals empty artwork.
      render(item, pose, cfg.t, (!anchor && pos.hidden) || (arriving && !!cfg.lead));
    }

    for (const item of issuerEntries) {
      const { lead, phase } = item.cfg, dir = lead === 'a' ? 1 : -1;
      const target = arriving && d.issuerFlight?.targets?.[lead]
        ? d.issuerFlight.targets[lead] : atSlot(slots[lead]);
      const source = d.issuerFlight?.[lead] || heroPoses.get(lead);
      const facing = Math.cos(current.turn * Math.PI) ** 2;
      let ticker = current.pair[lead];
      let pose = { ...target,
        yaw: current.angle + dir * DOCK * facing,
        pitch: .25 + Math.sin(time * .5 + phase) * .04 * motion,
        roll: 0, alpha: d.issuerEntered ? (reduced ? reveal : 1) : 0,
      };
      if (arriving) {
        const arc = Math.sin(reveal * Math.PI);
        const sourceTicker = source.ticker || PAIRS[0][lead];
        const targetYaw = current.angle + dir * DOCK;
        // Match the current carousel face at the endpoint without adding every
        // historical turn to this flight. Keep one full turn in its direction.
        const turnDelta = ((targetYaw - source.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
        const yaw = source.yaw + smooth(reveal) * (turnDelta + TAU * dir);
        const edgeIndex = (source.yaw - Math.PI / 2) / Math.PI;
        const edge = Math.PI / 2 + (dir > 0 ? Math.floor(edgeIndex) + 1 : Math.ceil(edgeIndex) - 1) * Math.PI;
        ticker = dir * (yaw - edge) >= 0 ? current.pair[lead] : sourceTicker;
        pose = {
          cx: mix(source.cx, target.cx, reveal),
          cy: mix(source.cy, target.cy, reveal) - arc * unit * .22 * dir,
          R: mix(source.R, target.R, reveal) * (1 + arc * .22),
          yaw,
          pitch: mix(source.pitch, pose.pitch, reveal) + arc * .35,
          roll: mix(source.roll, 0, reveal), alpha: mix(source.alpha ?? 1, 1, reveal),
        };
      } else if (reduced) {
        pose.yaw = dir * DOCK;
        pose.pitch = .25;
        pose.alpha *= Math.abs(1 - current.turn * 2);
      }
      render(item, pose, ticker, !!d.routeFlight && !reduced);
    }

    if (d.routeFlight) routeSourcePoses = d.routeFlight;
    for (const item of routeEntries) {
      const lead = item.cfg.lead, dir = lead === 'a' ? 1 : -1;
      if (governance && lead === (d.governanceFlight.source.lead || 'a')) {
        foregroundCoin = { item, pose: governance.coin,
          ticker: governance.brand ? 'EQUA' : d.governanceFlight.source.ticker };
        continue;
      }
      const captured = d.routeFlight?.[lead];
      const resting = routeSourcePoses?.[lead];
      const source = captured ? { ...captured, alpha: d.routeEntered ? captured.alpha ?? 1 : 0 }
        : { ...atSlot(routeSlots[lead]), yaw: resting?.yaw ?? dir * .42,
          pitch: resting?.pitch ?? .25, roll: resting?.roll ?? 0,
          alpha: d.routeEntered ? 1 : 0 };
      const ticker = captured?.ticker || pairAt(d.routePair)[lead];
      const result = d.routeEntered && swapScene
        ? swapScene.coinPose(lead, source, ticker) : { pose: source, ticker };
      const pose = governance ? { ...result.pose, alpha: result.pose.alpha * governance.backdropAlpha } : result.pose;
      // The decorative handoff must not depend on catalog availability. Keep
      // the slot pose and use Equa artwork without changing live token faces.
      routePoses[lead] = { ...pose, group: 'route', lead, ticker: result.ticker || 'EQUA' };
      render(item, pose, result.ticker);
    }

    // Each mesh clears its own depth buffer. Painter order therefore owns
    // inter-token overlap: the departing coin must be the final draw at t=0.
    if (foregroundCoin) render(foregroundCoin.item, foregroundCoin.pose, foregroundCoin.ticker);

    if (gpu && first) {
      const gl = canvas.getContext('webgl2');
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    const visibleCoins = String(snapshot.length);
    const coinTickers = snapshot.map(coin => `${coin.group}:${coin.ticker}`).join(',');
    if (canvas.dataset.visibleCoins !== visibleCoins) canvas.dataset.visibleCoins = visibleCoins;
    if (canvas.dataset.coinTickers !== coinTickers) canvas.dataset.coinTickers = coinTickers;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    removeEventListener('resize', resize);
    signal?.removeEventListener('abort', dispose);
    for (const renderer of renderers.values()) renderer.dispose();
    for (const item of entries) item.image.remove();
    route.querySelectorAll('[data-live-rendered], [data-rendered-token]').forEach(anchor => {
      delete anchor.dataset.liveRendered;
      delete anchor.dataset.renderedToken;
    });
  }

  return {
    draw, resize, get gpu() { return gpu; }, getSnapshot: () => snapshot,
    getRouteSource: lead => routePoses[lead] ? { ...routePoses[lead] } : null, dispose,
  };
}
