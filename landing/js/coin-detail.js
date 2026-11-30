// Optical detail uses the face-on CSS diameter, so a turn cannot change its size tier.
export function detailForDiameter(diameter, small, large) {
  const t = Math.max(0, Math.min(1, (diameter - small) / (large - small)));
  return t * t * (3 - 2 * t);
}

// The shared lathed body has seven rim/recess rings per side. Keep its outside
// and inner rim; taper only the intermediate bevel/recess contours. Exterior
// primary edges and side connectors are untagged. Internal silhouette segments must
// follow their whole contour's opacity, or tilted coins acquire stray arcs.
export function classifyCoinEdges(meta, data) {
  const edges = new Float32Array(data, meta.edgeOffset);
  const detail = new Float32Array(meta.edgeCount);
  for (let i = 0; i < meta.edgeCount; i++) {
    const e = edges.subarray(i * 14, i * 14 + 14);
    if (i < 6144) {
      const a = Math.hypot(e[0], e[1]), b = Math.hypot(e[3], e[4]);
      const circular = Math.abs(e[2] - e[5]) < 1e-5 && Math.abs(a - b) < 1e-5;
      if (circular && Math.abs(a - 1) > 1e-4 && Math.abs(a - .88) > 1e-4)
        // Only the convex outside bevel can contribute to the true perimeter.
        // Recess contours are internal even when adjacent faces turn away.
        detail[i] = a > .9 ? 4 : 1;
    } else if (meta.ticker !== 'EQUA') {
      // Keep side connectors. Fade duplicate floor contours, and let the raised
      // caps replace their outlines at small sizes.
      const floor = Math.abs(Math.abs(e[2]) - .044) < 1e-5
        && Math.abs(Math.abs(e[5]) - .044) < 1e-5;
      if (floor) detail[i] = 2;
      const top = Math.abs(Math.abs(e[2]) - .111) < 1e-5
        && Math.abs(Math.abs(e[5]) - .111) < 1e-5;
      if (top) detail[i] = 3;
    }
  }
  return detail;
}

export function classifyCoinFaces(meta, data) {
  const caps = new Float32Array(meta.surfaceVertices);
  if (meta.ticker === 'EQUA') return caps;
  const vertices = new Float32Array(data, 0, meta.surfaceVertices * 3);
  for (let i = 23040; i < meta.surfaceVertices; i += 3) {
    const z = [vertices[i*3+2], vertices[(i+1)*3+2], vertices[(i+2)*3+2]];
    if (z.every(value => Math.abs(value-z[0]) < 1e-5 && Math.abs(Math.abs(value)-.111) < 1e-5))
      caps.fill(1, i, i+3);
  }
  return caps;
}
