import { createEquaGlobe } from './globe.js';
import { createGlobeConnections } from './globe-connections.js';

// The site's controller owns the pose and the ticker. This adapter only decides
// when another geographic projection is needed; it never advances longitude.
export async function createHeroGlobe(canvas, fallback, director, signal) {
  let renderer = null, disposed = false, lastFrame = -Infinity, lastPose = null;
  let frames = 0, dirty = true, reducedPose = null, observer = null;
  let connections = null, lastNetworkFrame = -1;
  const abort = new AbortController();
  function dispose() {
    if (disposed) return;
    disposed = true;
    abort.abort();
    observer?.disconnect();
    renderer?.destroy();
    signal?.removeEventListener('abort', dispose);
  }
  signal?.addEventListener('abort', dispose, { once: true });
  if (signal?.aborted) dispose();
  const finite = (value, defaultValue) => Number.isFinite(value) ? value : defaultValue;
  const readPose = () => ({
    longitude: finite(director.globeLongitude, -25),
    latitude: finite(director.globeLatitude, 12),
    roll: finite(director.globeRoll, -23.5),
  });
  const setStatus = status => { if (canvas) canvas.dataset.globeStatus = status; };
  const readView = () => {
    const rect = canvas.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height,
      viewportWidth: innerWidth, viewportHeight: innerHeight,
      insetTop: document.querySelector?.('.nav')?.getBoundingClientRect().bottom || 0 };
  };
  const inView = rect => rect.width > 0 && rect.height > 0
    && rect.left < innerWidth && rect.left + rect.width > 0
    && rect.top < innerHeight && rect.top + rect.height > 0;
  const showFallback = () => {
    if (disposed) return;
    if (canvas) canvas.hidden = true;
    if (fallback) fallback.hidden = false;
    setStatus('fallback');
  };
  // Keep the real layout box measurable, but never expose its default bitmap
  // or a different SVG while scripts, fonts or geography are still loading.
  if (canvas) { canvas.hidden = false; canvas.style.visibility = 'hidden'; }
  if (fallback) fallback.hidden = true;
  setStatus('loading');

  // Explicit controller step; call before draw from the site's shared ticker.
  function updateConnections() {
    if (disposed || !connections) return;
    if (director.reduced) {
      // Complete any in-progress arc even if its canvas is currently offscreen.
      // The next visible still frame must not retain a dangling animation tip.
      if (connections.settleActive()) dirty = true;
      return;
    }
    if (document.hidden) return;
    const view = readView();
    if (!inView(view)) return;
    connections.update(finite(director.globeConnectionTime, 0), readPose(), view);
  }

  function draw() {
    if (disposed) return;
    const opacity = director.reduced ? 1 : Math.max(0, Math.min(1, finite(director.intro, 1)));
    if (canvas) canvas.style.opacity = String(opacity);
    if (fallback) fallback.style.opacity = String(opacity);
    if (!renderer) return;
    const rect = readView();
    if (document.hidden || !inView(rect)) {
      setStatus('paused');
      lastFrame = -Infinity;
      return;
    }
    if (director.reduced) reducedPose ||= readPose();
    else reducedPose = null;
    const pose = reducedPose || readPose();
    const changed = !lastPose || Object.keys(pose).some(key => Math.abs(pose[key] - lastPose[key]) > .0001)
      || lastNetworkFrame !== (director.globeConnections?.frame ?? 0);
    const now = performance.now();
    setStatus(director.reduced ? 'still' : 'rotating');
    if (!dirty && (!changed || now - lastFrame < 1000 / 24)) return;
    try {
      renderer.draw(pose, director.globeConnections);
      const state = renderer.getState();
      if (!state.width || !state.height) return;
      lastPose = { ...pose };
      lastNetworkFrame = director.globeConnections?.frame ?? 0;
      lastFrame = now;
      dirty = false;
      frames++;
      canvas.hidden = false;
      canvas.style.visibility = 'visible';
      if (fallback) fallback.hidden = true;
      canvas.dataset.globeLongitude = pose.longitude.toFixed(3);
      canvas.dataset.globeFrames = String(frames);
      const network = director.globeConnections;
      if (network) {
        canvas.dataset.globeConnectionsTotal = String(network.total);
        canvas.dataset.globeConnectionsMissing = String(network.missing.size);
        canvas.dataset.globeConnectionsRevealed = String(network.revealed);
        canvas.dataset.globeConnectionsStarted = String(network.started || 0);
        canvas.dataset.globeConnectionsActive = String(network.active.length);
        canvas.dataset.globeConnectionsProgress = network.active.map(line => line.progress.toFixed(3)).join(',');
        canvas.dataset.globeConnectionsLengths = network.active.map(line => Math.round(line.visibleLength || 0)).join(',');
        canvas.dataset.globeConnectionsRegions = network.active.map(line => line.region || '').join(',');
        canvas.dataset.globeConnectionsRegionStarts = JSON.stringify(network.regionStarts || {});
        canvas.dataset.globeConnectionsReserve = JSON.stringify(network.reserveByRegion || {});
        canvas.dataset.globeConnectionsReserveSwaps = String(network.reserveSwaps || 0);
        canvas.dataset.globeConnectionsEligibleRegions = (network.eligibleRegions || []).join(',');
      }
    } catch {
      renderer.destroy();
      renderer = null;
      showFallback();
    }
  }

  try {
    if (!canvas || !globalThis.d3?.geoOrthographic) throw new Error('Globe renderer unavailable');
    const response = await fetch(new URL('../assets/globe/geography.json', import.meta.url), { signal: abort.signal });
    if (!response.ok) throw new Error('Globe geography unavailable');
    const data = await response.json();
    if (disposed) return { draw, updateConnections, getState: () => ({ disposed }), dispose };
    renderer = createEquaGlobe(canvas, data, globalThis.d3, readPose());
    connections = createGlobeConnections(data, globalThis.d3, readPose(), readView());
    director.globeConnections = connections.state;
    observer = new ResizeObserver(() => { dirty = true; });
    observer.observe(canvas);
    draw();
  } catch {
    renderer?.destroy();
    renderer = null;
    showFallback();
  }

  return {
    draw, updateConnections,
    getState: () => ({ ...renderer?.getState(), frames, fallback: !renderer, disposed }),
    dispose,
  };
}
