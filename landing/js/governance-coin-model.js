// The accepted EQUA asset stores the lathed body first, then the two raised
// rectangular faces. Scale only those faces; the body and its depth stay round.
export const markSurfaceStart = 23040;
export const markEdgeStart = 6144;
export const originalMark = { width: .48, height: .18334368540005047 };
export const largerMark = { width: 1.12, height: 1.12 / 2.618033988749895 };

export function validateEquaModel({meta, data}) {
  if (meta.surfaceVertices !== markSurfaceStart + 72 || meta.edgeCount !== markEdgeStart + 24)
    throw new Error('Unexpected EQUA geometry partition');
  const vertex = new Float32Array(data, 0, meta.surfaceVertices * 3);
  const edges = new Float32Array(data, meta.edgeOffset);
  const isCorner = (x,y,z) => Math.abs(Math.abs(x) - originalMark.width/2) < 1e-6
    && Math.abs(Math.abs(y) - originalMark.height/2) < 1e-6
    && (Math.abs(Math.abs(z)-.044)<1e-6 || Math.abs(Math.abs(z)-.111)<1e-6);
  for (let i=markSurfaceStart*3;i<vertex.length;i+=3)
    if (!isCorner(vertex[i],vertex[i+1],vertex[i+2])) throw new Error('Unexpected EQUA mark vertex');
  for (let i=markEdgeStart*14;i<edges.length;i+=14)
    if (!isCorner(...edges.subarray(i,i+3)) || !isCorner(...edges.subarray(i+3,i+6))) throw new Error('Unexpected EQUA mark edge');
}
