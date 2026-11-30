import { classifyCoinEdges, classifyCoinFaces, detailForDiameter } from './coin-detail.js';
import { PAIRS } from './data.js';
import { markSurfaceStart, markEdgeStart, validateEquaModel } from './governance-coin-model.js';
export const TOKEN_TICKERS = [...new Set([...PAIRS.flatMap(pair => [pair.a, pair.b]), 'PYUSD', 'USDG', 'USD1'])];
// Physical 3D coin rendered as two-tone visible edges. No runtime dependencies.
// Pose is supplied by the caller; this renderer never owns animation state.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in float aCap;
flat out float vFill;
uniform float uDetail;
uniform mat3 uRotation;
uniform vec2 uScale;
uniform vec2 uOffset;
uniform vec2 uMarkScale;
uniform int uMarkSurfaceStart;
void main() {
  vec3 position = aPosition;
  if (gl_VertexID >= uMarkSurfaceStart) position.xy *= uMarkScale;
  float face = abs((uRotation * vec3(0.,0.,1.)).z);
  vFill = aCap * (1. - uDetail) * smoothstep(0., .24, face);
  vec3 p = uRotation * position;
  gl_Position = vec4(p.xy * uScale + uOffset, -p.z * .25, 1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform vec4 uInk;
uniform vec4 uHigh;
flat in float vFill;
out vec4 color;
void main() { color = vec4(mix(uInk.rgb, uHigh.rgb, vFill * uHigh.a), uInk.a); }
`;
const edgeVertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 aStart;
layout(location=1) in vec3 aEnd;
layout(location=2) in vec3 aNormal0;
layout(location=3) in vec3 aNormal1;
layout(location=4) in vec2 aFlags;
layout(location=5) in float aDetail;
uniform float uDetail;
uniform mat3 uRotation;
uniform vec2 uScale;
uniform vec2 uOffset;
uniform vec2 uViewport;
uniform float uPixelRatio;
uniform vec2 uMarkScale;
uniform int uMarkEdgeStart;
out float vSide;
flat out float vTone;
flat out float vDetail;
const vec2 corners[6] = vec2[6](vec2(0,-1),vec2(1,-1),vec2(1,1),vec2(0,-1),vec2(1,1),vec2(0,1));
void main() {
  bool mark = gl_InstanceID >= uMarkEdgeStart;
  vec2 scale = mark ? uMarkScale : vec2(1.);
  vec3 normal0 = mark ? normalize(vec3(aNormal0.xy / scale, aNormal0.z)) : aNormal0;
  vec3 normal1 = mark ? normalize(vec3(aNormal1.xy / scale, aNormal1.z)) : aNormal1;
  float f0 = (uRotation * normal0).z, f1 = (uRotation * normal1).z;
  bool silhouette = (f0 > 0.) != (f1 > 0.);
  if (aFlags.x < .5 && !silhouette) { gl_Position = vec4(2.,2.,2.,1.); vSide=0.; vTone=0.; return; }
  vec3 a = uRotation * vec3(aStart.xy * scale, aStart.z);
  vec3 b = uRotation * vec3(aEnd.xy * scale, aEnd.z);
  vec2 sa = a.xy * uScale + uOffset, sb = b.xy * uScale + uOffset;
  vec2 delta = (sb-sa) * uViewport;
  float segmentLength = length(delta);
  if (segmentLength < .001) { gl_Position = vec4(2.,2.,2.,1.); vSide=0.; vTone=0.; return; }
  vec2 normal = vec2(-delta.y,delta.x) / segmentLength;
  vec2 corner = corners[gl_VertexID];
  float extent = 1.25 * uPixelRatio;
  vec2 xy = mix(sa,sb,corner.x) + normal * corner.y * extent * 2. / uViewport;
  gl_Position = vec4(xy, -mix(a.z,b.z,corner.x) * .25 - .00008, 1.);
  vSide = corner.y * 1.25;
  vTone = aFlags.y;
  // Detail fades continuously with size. At the side-on beat both versions
  // are identical; no model upload or asynchronous changeover is involved.
  float face = abs((uRotation * vec3(0.,0.,1.)).z);
  float faceWeight = smoothstep(0., .24, face);
  // A mesh silhouette can be an internal recess contour, not just the outside
  // of the coin. Restoring those individual segments creates half-ring arcs.
  // Fade internal contours uniformly. Only the convex outside bevel may keep
  // its silhouette; the primary rim and side connectors remain untagged.
  bool outsideSilhouette = aDetail > 3.5 && silhouette;
  vDetail = aDetail > .5 && !outsideSilhouette ? mix(1., uDetail, faceWeight) : 1.;
}`;
const edgeFragment = `#version 300 es
precision highp float;
in float vSide;
flat in float vTone;
flat in float vDetail;
uniform vec4 uHigh;
uniform vec4 uLow;
uniform float uAlpha;
out vec4 color;
void main() {
  float coverage = 1. - smoothstep(.25, .95, abs(vSide));
  color = mix(uLow,uHigh,vTone);
  color.a *= coverage * uAlpha * vDetail;
}`;
function program(gl, vs, fs) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const p=gl.createProgram(), v=compile(gl.VERTEX_SHADER,vs), f=compile(gl.FRAGMENT_SHADER,fs);
  gl.attachShader(p,v); gl.attachShader(p,f); gl.linkProgram(p);
  gl.deleteShader(v); gl.deleteShader(f);
  if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return { p, uniforms: Object.fromEntries(['uRotation','uScale','uOffset','uViewport','uPixelRatio','uHigh','uLow','uInk','uAlpha','uMarkScale','uMarkSurfaceStart','uMarkEdgeStart','uDetail'].map(n=>[n,gl.getUniformLocation(p,n)])) };
}
const rgba = value => {
  if (value.startsWith('#')) return [...value.slice(1).match(/../g).map(v=>parseInt(v,16)/255),1];
  const values=value.match(/[\d.]+/g).map(Number);
  return [values[0]/255,values[1]/255,values[2]/255,values[3]??1];
};
const modelPromises = new Map();
export function loadCoinModel(ticker = 'USDT', signal) {
  const canonical = [...TOKEN_TICKERS, 'EQUA'].find(value => value.toLowerCase() === ticker.toLowerCase());
  if (!canonical) throw new Error(`Unknown coin: ${ticker}`);
  ticker = canonical;
  if (!modelPromises.has(ticker)) {
    const binaryType = typeof DecompressionStream === 'function' ? 'bin.gz' : 'bin';
    const promise = Promise.all(['json', binaryType].map(async ext => {
      const response = await fetch(new URL(`../assets/coins/${ticker.toLowerCase()}-study.${ext}`, import.meta.url), { signal });
      if (!response.ok) throw new Error(`Coin model: HTTP ${response.status}`);
      if (ext === 'json') return response.json();
      const bytes = await response.arrayBuffer(), magic = new Uint8Array(bytes, 0, 2);
      // Accept either a raw .gz response or one decompressed by the server.
      return magic[0] === 31 && magic[1] === 139
        ? new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
        : bytes;
    })).then(([meta, data]) => {
      const model = {meta, data};
      // A cancelled mount must not leave a pending cache entry for its successor.
      if (!signal?.aborted) modelPromises.set(ticker, Promise.resolve(model));
      return model;
    });
    return promise;
  }
  return modelPromises.get(ticker);
}
export class MeshCoin {
  constructor(canvas, {meta,data}, {onLost=()=>{},onRestore=()=>{},transparent=false}={}) {
    if (meta.ticker === 'EQUA') validateEquaModel({meta, data});
    this.canvas=canvas; this.meta=meta; this.data=data;
    this.transparent=transparent;
    this.gl=canvas.getContext('webgl2',{alpha:transparent,antialias:true,powerPreference:'low-power'});
    if (!this.gl) throw new Error('WebGL 2 unavailable');
    this.rotation=new Float32Array(9);
    this.pose={yaw:.6,pitch:.24,roll:-.16,radius:.4};
    this.lost=false;
    this.handleLost=e=>{e.preventDefault();this.lost=true;onLost();};
    this.handleRestored=()=>{this.lost=false;this.init();this.draw(this.pose);onRestore();};
    canvas.addEventListener('webglcontextlost',this.handleLost);
    canvas.addEventListener('webglcontextrestored',this.handleRestored);
    this.init();
  }
  init() {
    const gl=this.gl, {meta,data}=this;
    this.surface=program(gl,vertex,fragment); this.edge=program(gl,edgeVertex,edgeFragment);
    this.surfaceVAO=gl.createVertexArray(); gl.bindVertexArray(this.surfaceVAO);
    this.surfaceBuffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,this.surfaceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data,0,meta.surfaceVertices*3),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
    this.capBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.capBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,classifyCoinFaces(meta,data),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,1,gl.FLOAT,false,0,0);
    this.edgeVAO=gl.createVertexArray();gl.bindVertexArray(this.edgeVAO);
    this.edgeBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.edgeBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data,meta.edgeOffset),gl.STATIC_DRAW);
    [3,3,3,3,2].forEach((size,i)=>{
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,56,i*12);gl.vertexAttribDivisor(i,1);
    });
    this.detailBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.detailBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,classifyCoinEdges(meta,data),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(5);gl.vertexAttribPointer(5,1,gl.FLOAT,false,0,0);gl.vertexAttribDivisor(5,1);
    gl.bindVertexArray(null);
    const css=getComputedStyle(this.canvas);
    this.ink=rgba(css.getPropertyValue('--ink-0').trim());
    this.high=rgba(css.getPropertyValue('--coin-hi').trim());
    this.low=rgba(css.getPropertyValue('--coin-lo').trim());
    const root=getComputedStyle(document.documentElement), rem=parseFloat(root.fontSize);
    const pixels=name=>{const value=root.getPropertyValue(name).trim();return parseFloat(value)*(value.endsWith('rem')?rem:1);};
    this.detailSmall=pixels('--sp-8');this.detailLarge=pixels('--sp-9');
  }
  setModel({meta, data}) {
    this.meta = meta;
    this.data = data;
    if (this.lost) return; // Context recovery uploads the newly selected model.
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.surfaceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data, 0, meta.surfaceVertices * 3), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data, meta.edgeOffset), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.capBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, classifyCoinFaces(meta,data), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.detailBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, classifyCoinEdges(meta,data), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.draw(this.pose);
  }
  draw(pose={}, viewport=null) {
    Object.assign(this.pose,pose);
    if(this.lost) return;
    const {yaw,pitch,roll,radius,cx:centerX,cy:centerY,R,alpha=1,clear=true}=this.pose, gl=this.gl, c=this.canvas;
    const dpr=viewport?.pixelRatio ?? Math.min(devicePixelRatio||1,2);
    const w=Math.round((viewport?.width ?? c.clientWidth)*dpr),h=Math.round((viewport?.height ?? c.clientHeight)*dpr);
    if(!w||!h) return;
    if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
    const cy=Math.cos(yaw),sy=Math.sin(yaw),ct=Math.cos(pitch),st=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
    const rotation=this.rotation;
    rotation[0]=cr*cy-sr*st*sy;rotation[1]=sr*cy+cr*st*sy;rotation[2]=-ct*sy;
    rotation[3]=-sr*ct;rotation[4]=cr*ct;rotation[5]=st;
    rotation[6]=cr*sy+sr*st*cy;rotation[7]=sr*sy-cr*st*cy;rotation[8]=ct*cy;
    const r=R===undefined?Math.min(w,h)*radius:R*dpr;
    const offset=[centerX===undefined?0:2*centerX*dpr/w-1,centerY===undefined?0:1-2*centerY*dpr/h];
    gl.viewport(0,0,w,h);gl.clearColor(...(this.transparent?[0,0,0,0]:this.ink));gl.clearDepth(1);gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT|(clear?gl.COLOR_BUFFER_BIT:0));
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);
    const use=({p,uniforms:u})=>{
      gl.useProgram(p);gl.uniformMatrix3fv(u.uRotation,false,rotation);gl.uniform2f(u.uScale,2*r/w,2*r/h);gl.uniform2f(u.uOffset,...offset);
      const equa=this.meta.ticker==='EQUA';
      // EQUA retains the approved governance border and body throughout approach.
      gl.uniform1f(u.uDetail,equa ? 1 : detailForDiameter(2*r/dpr,this.detailSmall,this.detailLarge));
      gl.uniform2f(u.uMarkScale,...(equa ? this.pose.markScale || [1,1] : [1,1]));
      gl.uniform1i(u.uMarkSurfaceStart,equa ? markSurfaceStart : 2147483647);
      gl.uniform1i(u.uMarkEdgeStart,equa ? markEdgeStart : 2147483647);
      return u;
    };
    const surfaceUniforms=use(this.surface);gl.uniform4f(surfaceUniforms.uInk,...this.ink.slice(0,3),alpha);gl.uniform4fv(surfaceUniforms.uHigh,this.high);
    gl.bindVertexArray(this.surfaceVAO);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.colorMask(true,true,true,true);gl.depthMask(true);
    gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);
    gl.drawArrays(gl.TRIANGLES,0,this.meta.surfaceVertices);
    gl.disable(gl.POLYGON_OFFSET_FILL);gl.colorMask(true,true,true,true);gl.depthMask(false);
    const u=use(this.edge);gl.bindVertexArray(this.edgeVAO);
    gl.uniform2f(u.uViewport,w,h);gl.uniform1f(u.uPixelRatio,dpr);gl.uniform4fv(u.uHigh,this.high);gl.uniform4fv(u.uLow,this.low);gl.uniform1f(u.uAlpha,alpha);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLES,0,6,this.meta.edgeCount);
    gl.depthMask(true);gl.bindVertexArray(null);
  }
  dispose() {
    const gl=this.gl;
    for(const p of [this.surface,this.edge]) gl.deleteProgram(p.p);
    for(const b of [this.surfaceBuffer,this.edgeBuffer,this.detailBuffer,this.capBuffer]) gl.deleteBuffer(b);
    for(const v of [this.surfaceVAO,this.edgeVAO]) gl.deleteVertexArray(v);
    this.canvas.removeEventListener('webglcontextlost',this.handleLost);
    this.canvas.removeEventListener('webglcontextrestored',this.handleRestored);
  }
}
