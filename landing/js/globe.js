import { growingConnection } from './globe-connections.js';

/* Equa globe: geographic geometry projected from a rotating sphere.
 * d3-geo is passed in, so integration can share an existing vendored instance.
 * No renderer-owned animation loop: the caller owns playback and frame timing.
 */
export function createEquaGlobe(canvas, data, geo, initial = {}) {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) throw new Error('Canvas rendering is unavailable.');
  const pose = { longitude: -25, latitude: 12, roll: -5, ...initial };
  const projection = geo.geoOrthographic().clipAngle(90).precision(0.25);
  const path = geo.geoPath(projection, ctx);
  const rings = [];
  for (const feature of data.land.features) {
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const polygon of polygons) for (const ring of polygon) rings.push(ring);
  }
  const coast = { type: 'MultiLineString', coordinates: rings };
  const mobileCoastal = { type: 'MultiLineString', coordinates: data.coastal.coordinates.filter((_, i) => i % 4 !== 0) };
  const mobileCrossings = { type: 'MultiLineString', coordinates: data.crossings.coordinates.filter((_, i) => i % 4 !== 0) };
  let width = 0, height = 0, radius = 0, dpr = 1;
  let connectionState = null, cachedState = null, cachedRevision = -1, cachedSmall = false, network = null;
  function draw(update = {}, connections = connectionState) {
    connectionState = connections;
    Object.assign(pose, update);
    // Size and paint are one operation, including the first frame and resize.
    resize();
    if (!width || !height) return;
    projection.rotate([-pose.longitude, -pose.latitude, pose.roll]);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // Both visibility and foreshortening come from a physical 90-degree horizon.
    const stroke = (geometry, color, lineWidth) => {
      ctx.beginPath(); path(geometry); ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.stroke();
    };
    // Simplify the fine weave on small screens without changing coastline detail.
    const small = width < 440;
    if (connections && (connections !== cachedState || connections.revision !== cachedRevision || small !== cachedSmall)) {
      network = Object.fromEntries(['routes', 'coastal', 'crossings'].map(family => [family, {
        type: 'MultiLineString', coordinates: connections.catalog.filter(line => line.family === family
          && !connections.missing.has(line.id) && (!small || family === 'routes' || line.index % 4 !== 0)).map(line => line.coordinates),
      }]));
      cachedState = connections; cachedRevision = connections.revision; cachedSmall = small;
    }
    const coastal = network && connections ? network.coastal : small ? mobileCoastal : data.coastal;
    const crossings = network && connections ? network.crossings : small ? mobileCrossings : data.crossings;
    const fine = small ? 0.48 : 0.58;
    const growing = (family, color) => {
      for (const active of connections?.active || []) {
        const line = connections.catalog[active.id];
        if (line.family !== family || active.progress <= 0 || (small && family !== 'routes' && line.index % 4 === 0)) continue;
        stroke(growingConnection(line, active.progress, active), color, fine);
      }
    };
    stroke(network && connections ? network.routes : data.routes, 'rgba(242,237,228,0.40)', fine);
    growing('routes', 'rgba(242,237,228,0.40)');
    ctx.save();
    ctx.beginPath(); path(data.land); ctx.clip();
    stroke(coastal, 'rgba(242,237,228,0.48)', fine);
    growing('coastal', 'rgba(242,237,228,0.48)');
    stroke(crossings, 'rgba(242,237,228,0.44)', fine);
    growing('crossings', 'rgba(242,237,228,0.44)');
    ctx.restore();
    stroke(coast, 'rgba(242,237,228,0.84)', small ? 0.95 : 1.25);
    ctx.beginPath(); ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(242,237,228,0.84)'; ctx.lineWidth = small ? 0.9 : 1.1; ctx.stroke();
  }
  function resize() {
    const box = canvas.getBoundingClientRect();
    const nextDpr = Math.min(globalThis.devicePixelRatio || 1, 1.5,
      Math.sqrt(2400000 / Math.max(1, box.width * box.height)));
    if (width === box.width && height === box.height && dpr === nextDpr) return;
    width = box.width; height = box.height; radius = Math.max(0, Math.min(width, height) * 0.465);
    // The hero intentionally crops an oversized globe. Bound its backing store
    // instead of rendering an enormous offscreen bitmap on high-DPI displays.
    dpr = nextDpr;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    projection.translate([width / 2, height / 2]).scale(radius);
  }
  resize();
  return {
    draw, resize,
    getState: () => ({ ...pose, width, height, radius, pixelRatio: dpr }),
    destroy() {}
  };
}
