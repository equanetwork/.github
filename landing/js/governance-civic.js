// Architectural detail grows around the already-landed rectangle. Every
// dimension derives from the measured panel and existing CSS size tokens.
export const civicDuration = 1.45;
const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => { const p = clamp(value); return 1 - (1 - p) ** 3; };
const NS = 'http://www.w3.org/2000/svg';

export function createCivicArt(host) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('preserveAspectRatio', 'none');
  Object.assign(svg.style, { display: 'block', width: '100%', height: '100%', overflow: 'visible' });
  host.append(svg);
  const strokes = [], surfaces = [];
  const line = (role, start, duration, low = false, filled = false) => {
    const path = document.createElementNS(NS, 'path');
    path.dataset.civicPart = role;
    path.setAttribute('fill', filled ? 'var(--ink-0)' : 'none');
    path.setAttribute('stroke', low ? 'var(--coin-lo)' : 'var(--coin-hi)');
    path.setAttribute('stroke-width', 'var(--rule)');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    path.setAttribute('pathLength', '1');
    path.setAttribute('stroke-dasharray', '1');
    svg.append(path);
    strokes.push({ path, start, duration });
    return path;
  };
  const columns = [0, 1].map(side => {
    // This grows with the shaft, replacing the inherited rectangle's vertical
    // rule with two intentional flutes instead of a third accidental contour.
    const surface = document.createElementNS(NS, 'rect');
    surface.dataset.civicPart = `shaft-surface-${side}`;
    surface.setAttribute('fill', 'var(--ink-0)');
    svg.append(surface);
    surfaces.push({ surface, start: .12 + side * .06, duration: .68, head: 0, foot: 0 });
    return {
      base: line(`base-${side}`, side * .06, .25, false, true),
      plinth: line(`plinth-${side}`, .04 + side * .06, .27, false, true),
      baseMolding: line(`base-molding-${side}`, .08 + side * .06, .29, false, true),
      shaft: [-1, 1].map((_, n) => line(`column-${side}-${n}`, .12 + side * .06, .68)),
      flutes: [-1, 1].map((_, n) => line(`flute-${side}-${n}`, .23 + side * .06, .61)),
      neck: line(`neck-${side}`, .65 + side * .06, .24, false, true),
      capital: line(`capital-${side}`, .7 + side * .06, .25, false, true),
      abacus: line(`abacus-${side}`, .74 + side * .06, .24, false, true),
    };
  });
  const cornice = line('cornice', .86, .34);
  const roof = line('pediment', .88, .48);
  const innerRoof = line('pediment-depth', 1.03, .38, true);
  // A small EQUA token replaces the wreath and freestanding roof mark.
  // Two clear rims and one quiet depth edge keep its small-size detail legible.
  const token = {
    depth: line('token-depth', 1.10, .25, true),
    face: line('token-face', 1.13, .28, false, true),
    rim: line('token-rim', 1.18, .24),
    mark: line('token-brandmark', 1.23, .22),
  };
  token.mark.setAttribute('stroke', 'var(--cream)');
  let geometryKey = '', disposed = false;

  function geometry() {
    const { width: W, height: H } = host.getBoundingClientRect();
    if (!(W > 0 && H > 0)) return false;
    const style = getComputedStyle(host);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const length = (name, fallback) => {
      const value = style.getPropertyValue(name).trim() || style.getPropertyValue(fallback).trim();
      const amount = parseFloat(value);
      return Number.isFinite(amount) ? amount * (value.endsWith('rem') ? rem : 1) : 0;
    };
    const w = length('--civic-column-width', '--sp-5');
    const roofH = Math.min(length('--civic-roof-height', '--sp-7'), W / 6);
    const rule = length('--rule', '--rule');
    const inset = rule / 2;
    const key = `${W}:${H}:${w}:${roofH}:${rule}`;
    if (key === geometryKey) return true;
    geometryKey = key;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const head = inset, foot = H - inset;
    const band = w * .16, cap = w * .84;
    const shaftHead = head + w * .6, shaftFoot = foot - w * .6;
    for (let side = 0; side < 2; side++) {
      const x = side ? W - inset : inset;
      const left = x - w / 2, right = x + w / 2;
      const p = columns[side];
      const box = (half, top, bottom) => `M ${x-half} ${top} H ${x+half} V ${bottom} H ${x-half} Z`;
      p.base.setAttribute('d', box(cap, foot-band, foot));
      p.plinth.setAttribute('d', box(w*.66, foot-w*.38, foot-band));
      p.baseMolding.setAttribute('d', `M ${x-w*.66} ${foot-w*.38} V ${foot-w*.44} Q ${x-w*.66} ${shaftFoot} ${left} ${shaftFoot} H ${right} Q ${x+w*.66} ${shaftFoot} ${x+w*.66} ${foot-w*.44} V ${foot-w*.38} Z`);
      p.shaft[0].setAttribute('d', `M ${left} ${shaftFoot} V ${shaftHead}`);
      p.shaft[1].setAttribute('d', `M ${right} ${shaftFoot} V ${shaftHead}`);
      for (let n = 0; n < 2; n++) {
        const fluteX = x + (n ? 1 : -1) * w * .18;
        p.flutes[n].setAttribute('d', `M ${fluteX} ${shaftFoot-band} V ${shaftHead+band}`);
      }
      p.neck.setAttribute('d', box(w*.52, head+w*.44, shaftHead));
      p.capital.setAttribute('d', `M ${x-w*.7} ${head+band} H ${x+w*.7} V ${head+w*.24} Q ${x+w*.7} ${head+w*.44} ${x+w*.52} ${head+w*.44} H ${x-w*.52} Q ${x-w*.7} ${head+w*.44} ${x-w*.7} ${head+w*.24} Z`);
      p.abacus.setAttribute('d', box(cap, head, head+band));
      const s = surfaces[side];
      s.surface.setAttribute('x', String(left));
      s.surface.setAttribute('width', String(w));
      s.head = shaftHead; s.foot = shaftFoot;
    }
    // The original top rule remains the upper cornice. An inset shelf and
    // double roof edge give depth without moving any of the landing corners.
    cornice.setAttribute('d', `M ${inset+cap} ${head} V ${head+band} H ${W-inset-cap} V ${head}`);
    roof.setAttribute('d', `M ${inset+cap} ${head} L ${W/2} ${-roofH} L ${W-inset-cap} ${head}`);
    // Trim the parallel inset slope above the cornice. Its old endpoints
    // extended below the top rule and cut diagonally through the horizontal band.
    const roofGap = length('--sp-1', '--rule');
    const innerEndY = head - roofGap;
    const slope = (roofH + head) / (W/2 - inset - cap);
    const innerEndX = inset + cap + (band + roofGap) / slope;
    innerRoof.setAttribute('d', `M ${innerEndX} ${innerEndY} L ${W/2} ${-roofH+band} L ${W-innerEndX} ${innerEndY}`);
    const smallRoof = roofH < length('--sp-5', '--sp-5') * 2;
    const diameter = Math.min(length(smallRoof ? '--sp-5' : '--sp-6', '--sp-5'), roofH * .64);
    const radius = diameter / 2;
    const depth = Math.min(length('--sp-1', '--rule'), diameter * .06);
    const cx = W/2 - depth/2, cy = -roofH * .44;
    const circle = r => `M ${cx} ${cy-r} A ${r} ${r} 0 1 1 ${cx} ${cy+r} A ${r} ${r} 0 1 1 ${cx} ${cy-r} Z`;
    // The short right-hand back edge conveys thickness without adding a third
    // full contour. A black front face naturally hides its concealed portion.
    token.depth.setAttribute('d', `M ${cx} ${cy-radius} H ${cx+depth} A ${radius} ${radius} 0 0 1 ${cx+depth} ${cy+radius} H ${cx}`);
    token.face.setAttribute('d', circle(radius));
    token.rim.setAttribute('d', circle(radius * .79));
    const markW = diameter * .44;
    const markH = markW * length('--mark-h', '--sp-3') / length('--mark-w', '--sp-5');
    token.mark.setAttribute('d', `M ${cx-markW/2} ${cy-markH/2} H ${cx+markW/2} V ${cy+markH/2} H ${cx-markW/2} Z`);
    return true;
  }

  function draw(time, { reduced = false, visible = true } = {}) {
    if (disposed) return;
    host.style.visibility = visible ? 'visible' : 'hidden';
    if (!visible || !geometry()) return;
    const t = reduced ? civicDuration : Math.max(0, Number.isFinite(time) ? time : 0);
    for (const { surface, start, duration, head, foot } of surfaces) {
      const height = (foot - head) * ease((t - start) / duration);
      surface.setAttribute('y', String(foot - height));
      surface.setAttribute('height', String(height));
    }
    for (const { path, start, duration } of strokes) {
      const progress = ease((t - start) / duration);
      path.style.strokeDashoffset = String(1 - progress);
      path.style.opacity = progress > 0 ? '1' : '0';
    }
    host.dataset.civicPhase = t >= civicDuration ? 'complete' : t < .88 ? 'columns' : 'roof';
  }

  draw(0, { visible: false });
  return { draw, dispose() { disposed = true; svg.remove(); } };
}
