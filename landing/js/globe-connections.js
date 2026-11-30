const clamp = value => Math.max(0, Math.min(1, value));
const hash = value => Math.imul((value + 1) ^ ((value + 1) >>> 16), 2654435761) >>> 0;
const africaBoundary = [[-20, 37.5], [11, 37.5], [32.5, 31.8], [34.5, 28], [32.5, 24],
  [36.2, 21], [41.8, 16], [43.2, 12.5], [52, 11], [52, -27], [32, -36], [-20, -36]];
function inPolygon([x, y], polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Approximate display regions, not political boundaries. Land/water is always
// decided first by the original spherical land geometry.
export function classifyGlobeRegion([longitude, latitude], isLand) {
  if (isLand) {
    if (latitude < -60) return 'Antarctica';
    if (longitude < -30) return latitude > 12 ? 'North America' : 'South America';
    // Follow the Red Sea approximately so Arabian land is never credited as Africa.
    if (inPolygon([longitude, latitude], africaBoundary)) return 'Africa';
    if (longitude < 45 && latitude >= 35) return 'Europe';
    if ((longitude > 110 && latitude < -10) || (longitude > 130 && latitude < 0)) return 'Oceania';
    return 'Asia';
  }
  if (latitude >= 66) return 'Arctic';
  if (latitude <= -55) return 'Southern';
  if (longitude >= -6 && longitude <= 44 && latitude >= 30 && latitude <= 46) return 'Mediterranean';
  if (longitude >= 20 && longitude < 147 && latitude < 30) return 'Indian';
  if (longitude >= -70 && longitude < 20) return 'Atlantic';
  return 'Pacific';
}

// All routes are baked into geography.json with exact coastline anchors.
// The static fallback and live renderer consume the same connected geometry.
export function connectionCatalog(data, geo) {
  const result = [];
  for (const family of ['routes', 'coastal', 'crossings']) {
    const lines = data[family].coordinates;
    lines.forEach((coordinates, index) => {
      const interpolate = geo.geoInterpolate(coordinates[0], coordinates[coordinates.length - 1]);
      result.push({ id: result.length, family, index, coordinates, interpolate, distance: interpolate.distance,
        samples: Array.from({ length: 33 }, (_, step) => interpolate(step / 32)), land: null, regions: null });
    });
  }
  return result;
}

function landIndex(data, geo) {
  const polygons = data.land.features.flatMap(feature =>
    (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates)
      .map(coordinates => ({ type: 'Polygon', coordinates })))
    .map(geometry => ({ geometry, bounds: geo.geoBounds(geometry) }));
  return point => polygons.some(({ geometry, bounds: [[west, south], [east, north]] }) =>
    point[1] >= south && point[1] <= north
    && (west <= east ? point[0] >= west && point[0] <= east : point[0] >= west || point[0] <= east)
    && geo.geoContains(geometry, point));
}

export function createGlobeConnections(data, geo, initialPose, initialView) {
  const catalog = connectionCatalog(data, geo), containsLand = landIndex(data, geo);
  // A modest reserve increase leaves enough long links for later continents,
  // rather than spending almost the entire animation pool in the first crop.
  const target = Math.round(catalog.length * .075);
  const classify = point => classifyGlobeRegion(point, containsLand(point));
  // Keep source arcs that can clear the projected gate, including lower-latitude
  // island spans. Actual visible length, not source-family size, decides a start.
  const ranked = catalog.filter(line => line.distance >= .16).sort((a, b) => hash(a.id) - hash(b.id));
  const state = { catalog, total: catalog.length, target, missing: new Set(), active: [],
    revealed: 0, started: 0, revision: 0, frame: 0, batches: 0, nextAt: .25, lastTime: 0,
    regionStarts: {}, regionLastServed: {}, regionNextAt: {}, cellLastServed: {}, eligibleRegions: [], reserveByRegion: {},
    nextRefreshAt: 2, reserveSwaps: 0 };
  const rendered = (line, view) => view.width >= 440 || line.family === 'routes' || line.index % 4 !== 0;

  function prepare(line) {
    if (line.regions) return;
    line.land = line.samples.map(containsLand);
    line.regions = line.samples.map((point, i) => classifyGlobeRegion(point, line.land[i]));
  }
  function prepareHome(line) {
    // Reserve allocation needs only a coarse home, not 33 exact coast tests for
    // every worldwide line at startup. Actual visible spans are classified lazily.
    // Coastal/crossing families originate inside one land region and are clipped
    // to the real land mask during eligibility checks and rendering.
    const weights = {};
    const samples = line.family === 'routes' ? [4, 8, 12, 16, 20, 24, 28] : [8, 16, 24];
    for (const i of samples) {
      const region = classifyGlobeRegion(line.samples[i], line.family !== 'routes' || containsLand(line.samples[i]));
      weights[region] = (weights[region] || 0) + line.distance / samples.length;
    }
    const waterRegions = new Set(['Arctic', 'Southern', 'Atlantic', 'Pacific', 'Indian', 'Mediterranean']);
    const homes = line.family === 'routes' ? Object.keys(weights).filter(region => waterRegions.has(region)) : [];
    line.homeRegion = (homes.length ? homes : Object.keys(weights)).sort((a, b) => weights[b] - weights[a])[0];
    const middle = line.samples[16];
    line.worldCell = `${Math.floor((middle[0] + 180) / 30)}:${Math.floor((middle[1] + 90) / 30)}`;
    line.regionWeights = weights;
  }
  for (const line of ranked) prepareHome(line);
  const byRegion = new Map();
  for (const line of ranked) if (line.homeRegion) {
    if (!byRegion.has(line.homeRegion)) byRegion.set(line.homeRegion, []);
    byRegion.get(line.homeRegion).push(line);
  }
  const regions = ['Africa', 'Antarctica', 'Arctic', 'Asia', 'Atlantic', 'Europe', 'Indian',
    'Mediterranean', 'North America', 'Oceania', 'Pacific', 'South America', 'Southern'];
  for (const region of regions) if (!byRegion.has(region)) byRegion.set(region, []);
  for (const region of regions) { state.regionStarts[region] = 0; state.regionLastServed[region] = -1; state.regionNextAt[region] = 0; }

  function projector(pose, view) {
    const projection = geo.geoOrthographic().clipAngle(90).precision(.25)
      .rotate([-pose.longitude, -pose.latitude, pose.roll])
      .translate([view.width / 2, view.height / 2]).scale(Math.min(view.width, view.height) * .465);
    return point => {
      if (geo.geoDistance(point, [pose.longitude, pose.latitude]) >= Math.PI / 2 - .002) return null;
      const p = projection(point), x = p[0] + view.left, y = p[1] + view.top;
      return x >= 0 && x <= view.viewportWidth && y >= (view.insetTop || 0) && y <= view.viewportHeight ? p : null;
    };
  }

  function visibility(line, project, view, landCheck = true) {
    if (!rendered(line, view)) return { visible: false, eligible: false, length: 0, spans: [] };
    if (!landCheck) return { visible: line.samples.some(point => !!project(point)), eligible: false, length: 0, spans: [] };
    const projected = line.samples.map(project);
    if (!projected.some(Boolean)) return { visible: false, eligible: false, length: 0, spans: [] };
    prepare(line);
    const minimum = Math.max(56, Math.min(128, view.width * .07));
    let length = 0, longest = 0, run = 0, first = -1, last = -1, prior = null, regionRun = null;
    const spans = [];
    const finishRegion = () => {
      if (regionRun && regionRun.longest >= minimum) {
        const middleIndex = Math.floor((regionRun.first + regionRun.last) / 2), point = projected[middleIndex];
        const x = point[0] + view.left, y = point[1] + view.top;
        spans.push({ ...regionRun, range: [regionRun.first / 32, regionRun.last / 32],
          cell: `${Math.min(2, Math.floor(x / view.viewportWidth * 3))}:${Math.min(2, Math.floor(y / view.viewportHeight * 3))}` });
      }
      regionRun = null;
    };
    for (let i = 0; i < projected.length; i++) {
      const p = projected[i] && (line.family === 'routes' || line.land[i]) ? projected[i] : null;
      if (p) { if (first < 0) first = i; last = i; }
      if (p && prior) { const segment = Math.hypot(p[0] - prior[0], p[1] - prior[1]); length += segment; run += segment; }
      else { longest = Math.max(longest, run); run = 0; }
      if (!p || regionRun?.region !== line.regions[i]) finishRegion();
      if (p) {
        if (!regionRun) regionRun = { region: line.regions[i], longest: 0, first: i, last: i };
        else { regionRun.longest += Math.hypot(p[0] - prior[0], p[1] - prior[1]); regionRun.last = i; }
      }
      prior = p;
    }
    finishRegion();
    longest = Math.max(longest, run);
    return { visible: true, eligible: line.distance >= .16 && spans.length > 0,
      length, longest, minimum, spans, range: [Math.max(0, first - 1) / 32, Math.min(32, last + 1) / 32] };
  }

  function reserveCounts() {
    const counts = Object.fromEntries(regions.map(region => [region, 0]));
    for (const id of state.missing) counts[catalog[id].homeRegion] = (counts[catalog[id].homeRegion] || 0) + 1;
    state.reserveByRegion = counts;
    return counts;
  }
  // Round-robin geographic reserves prevent the initial crop from consuming the
  // whole pool. Within each region, geographic cells spread the omissions out.
  function refill(project, view, initial = false, future = []) {
    const counts = reserveCounts(), cells = {};
    const useful = new Map();
    const isUseful = line => {
      if (!useful.has(line.id)) useful.set(line.id, initial ? visibility(line, project, view).eligible
        : future.some(p => visibility(line, p, view, false).visible));
      return useful.get(line.id);
    };
    for (const id of state.missing) { const line = catalog[id]; cells[line.worldCell] = (cells[line.worldCell] || 0) + 1; }
    const candidates = new Map();
    for (const region of regions) {
      candidates.set(region, byRegion.get(region).filter(line => !state.missing.has(line.id) && rendered(line, view)
        && (initial || !visibility(line, project, view, false).visible)));
    }
    while (state.missing.size < target) {
      const available = regions.filter(region => candidates.get(region).length);
      if (!available.length) break;
      available.sort((a, b) => counts[a] - counts[b] || state.regionStarts[a] - state.regionStarts[b] || a.localeCompare(b));
      const region = available[0], pool = candidates.get(region);
      pool.sort((a, b) => (cells[a.worldCell] || 0) - (cells[b.worldCell] || 0)
        || (b.regionWeights[region] || 0) - (a.regionWeights[region] || 0) || hash(a.id) - hash(b.id));
      // Prefer a useful visible/approaching span only after honoring geographic
      // reserves and cell diversity, never globally longest-first.
      const bestCellCount = cells[pool[0].worldCell] || 0;
      const chosen = pool.find(line => (cells[line.worldCell] || 0) === bestCellCount
        && isUseful(line)) || pool[0];
      state.missing.add(chosen.id); counts[region]++; cells[chosen.worldCell] = (cells[chosen.worldCell] || 0) + 1;
      pool.splice(pool.indexOf(chosen), 1);
    }
    state.reserveByRegion = counts;
  }
  if (initialView?.width) refill(projector(initialPose, initialView), initialView, true);
  else for (const line of ranked) { if (state.missing.size >= target) break; state.missing.add(line.id); }

  // A fixed quota can contain the wrong cells for a narrow crop. Refresh that
  // reserve before geography enters the viewport. Restoring and omitting both
  // happen wholly offscreen; there is no visible erase or density change.
  let refreshJob = null;
  function refreshReserves(time, pose, view, project) {
    const viewKey = [view.left, view.top, view.width, view.height, view.viewportWidth, view.viewportHeight, view.insetTop].join(':');
    if (refreshJob && refreshJob.viewKey !== viewKey) refreshJob = null;
    if (!refreshJob) {
      if (time < state.nextRefreshAt) return;
      const incoming = new Map(), stale = new Map();
      for (const region of regions) { incoming.set(region, []); stale.set(region, []); }
      refreshJob = { viewKey, incoming, stale, cursor: 0, project,
        future: [10, 25, 45].map(offset => projector({ ...pose, longitude: pose.longitude + offset }, view)) };
    }
    const { incoming, stale } = refreshJob;
    // Cold coastline tests are spread over small controller steps. This work
    // never blocks a render with a whole-network scan or owns another ticker.
    for (let count = 0; count < 8 && refreshJob.cursor < ranked.length; count++) {
      const line = ranked[refreshJob.cursor++];
      if (!line.homeRegion || !rendered(line, view) || visibility(line, refreshJob.project, view, false).visible) continue;
      let value = 0;
      for (const p of refreshJob.future) for (const span of visibility(line, p, view).spans) {
        if (span.region === line.homeRegion) value = Math.max(value, span.longest);
      }
      if (state.missing.has(line.id)) {
        if (!value) stale.get(line.homeRegion).push(line);
      } else if (value) incoming.get(line.homeRegion).push({ line, value });
    }
    if (refreshJob.cursor < ranked.length) return;
    // Recheck against the current view: rotation and page panning may have
    // changed visibility since this small background scan began.
    for (const region of regions) {
      incoming.set(region, incoming.get(region).filter(({ line }) => !state.missing.has(line.id)
        && !visibility(line, project, view, false).visible)
        .sort((a, b) => b.value - a.value || hash(a.line.id) - hash(b.line.id)));
      stale.set(region, stale.get(region).filter(line => state.missing.has(line.id)
        && !state.active.some(active => active.id === line.id) && !visibility(line, project, view, false).visible));
    }
    const order = regions.slice().sort((a, b) => state.regionLastServed[a] - state.regionLastServed[b]);
    let swaps = 0;
    while (swaps < 8) {
      let changed = false;
      for (const region of order) {
        if (!stale.get(region).length || !incoming.get(region).length) continue;
        const donor = stale.get(region).pop(), replacement = incoming.get(region).shift();
        state.missing.delete(donor.id);
        state.missing.add(replacement.line.id);
        swaps++; changed = true;
        if (swaps === 8) break;
      }
      if (!changed) break;
    }
    if (swaps) { state.reserveSwaps += swaps; state.revision++; state.frame++; reserveCounts(); }
    refreshJob = null;
    state.nextRefreshAt = time + 2;
  }

  // Reduced motion must freeze complete connections, never an unfinished tip
  // in the sea. Do not replenish here: settling cannot hide any other line.
  function settleActive() {
    if (!state.active.length) return 0;
    const settled = state.active.length;
    for (const active of state.active) {
      if (state.missing.delete(active.id)) state.revealed++;
    }
    state.active = [];
    state.revision++;
    state.frame++;
    refreshJob = null;
    reserveCounts();
    return settled;
  }

  function update(time, pose, view) {
    if (!Number.isFinite(time) || !view.width || !view.height) return state;
    if (time < state.lastTime) { state.nextAt = time + .25; state.active = []; }
    state.lastTime = time;
    const project = projector(pose, view);
    // Settling may temporarily reduce the omission budget. On resuming,
    // replenish it only with wholly offscreen routes, before ordinary growth.
    if (state.missing.size < target) {
      const before = state.missing.size;
      const future = [4, 12, 28].map(offset => projector({ ...pose, longitude: pose.longitude + offset }, view));
      refill(project, view, false, future);
      if (state.missing.size !== before) { state.revision++; state.frame++; }
    }
    refreshReserves(time, pose, view, project);
    if (!state.active.length && time < state.nextAt) return state;
    let completed = 0;
    for (const active of state.active) {
      const progress = clamp((time - active.started) / .85);
      if (progress !== active.progress) state.frame++;
      active.progress = progress;
      if (progress === 1) { state.missing.delete(active.id); state.revealed++; completed++; }
    }
    if (completed) {
      state.active = state.active.filter(active => active.progress < 1);
      const future = [4, 12, 28].map(offset => projector({ ...pose, longitude: pose.longitude + offset }, view));
      refill(project, view, false, future);
      state.revision++;
    }
    if (time + 1e-8 >= state.nextAt) {
      state.nextAt = (Math.floor((time + 1e-8) / .25) + 1) * .25;
      state.batches++;
      const candidates = [...state.missing].filter(id => !state.active.some(active => active.id === id))
        .flatMap(id => {
          const visible = visibility(catalog[id], project, view);
          return visible.eligible ? visible.spans.map(span => ({ id, ...span, range: visible.range })) : [];
        });
      state.eligibleRegions = [...new Set(candidates.map(candidate => candidate.region))].sort();
      candidates.sort((a, b) => (state.regionLastServed[a.region] ?? -1) - (state.regionLastServed[b.region] ?? -1)
        || (state.cellLastServed[`${a.region}:${a.cell}`] ?? -1) - (state.cellLastServed[`${b.region}:${b.cell}`] ?? -1)
        || b.longest - a.longest || hash(a.id) - hash(b.id));
      const chosen = candidates.find(candidate => time + 1e-8 >= (state.regionNextAt[candidate.region] || 0));
      if (chosen) {
        state.active.push({ id: chosen.id, started: time, progress: 0, range: chosen.range,
          visibleLength: chosen.longest, region: chosen.region, cell: chosen.cell });
        state.regionLastServed[chosen.region] = time;
        // Keep a continent's reserve alive through its visible window. Different
        // regions can overlap on adjacent beats; one area cannot burn its entire
        // stock of long lines in a short burst before it is fully in view.
        state.regionNextAt[chosen.region] = time + 1.5;
        state.cellLastServed[`${chosen.region}:${chosen.cell}`] = time;
        state.regionStarts[chosen.region] = (state.regionStarts[chosen.region] || 0) + 1;
        state.started++;
      }
      state.frame++;
    }
    return state;
  }
  return { state, update, settleActive, visibility, projector, classify, containsLand };
}

export function growingConnection(line, progress, active = null) {
  const [start, end] = active?.range || [0, 1];
  return { type: 'LineString', coordinates: [line.coordinates[0], line.interpolate(start + (end - start) * clamp(progress))] };
}
