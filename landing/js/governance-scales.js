// A deterministic illustration: the shared scene clock owns every movement.
// SVG drawing coordinates are independent of its responsive CSS dimensions.
export const scalesDuration = 2.4;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const p = clamp(value); return p * p * (3 - 2 * p); };
const drops = [{ start: .34, end: .78, y: 104 }, { start: 1.02, end: 1.46, y: 96 }];
const response = time => time <= 0 ? 0
  : 1 - Math.exp(-10 * time) * (Math.cos(16 * time) + .625 * Math.sin(16 * time));
const coin = y => `<g transform="translate(0 ${y})">
  <path d="M-20 0V6C-20 12 20 12 20 6V0" fill="var(--ink-0, #060606)"/>
  <path d="M-20 6C-20 12 20 12 20 6" stroke="var(--coin-lo, rgba(242,237,228,.4))"/>
  <ellipse rx="20" ry="5.5" fill="var(--ink-0, #060606)"/>
  <path d="M-16 0C-13 3 13 3 16 0" stroke="var(--coin-lo, rgba(242,237,228,.4))"/>
</g>`;
const pan = (side, count) => `<g data-scales-pan="${side}">
  <path d="M0 4L-54 118M0 4L54 118"/>
  <path d="M0 4V110" stroke="var(--coin-lo, rgba(242,237,228,.4))"/>
  <path d="M-56 120C-46 138-25 145 0 145S46 138 56 120" fill="var(--ink-0, #060606)"/>
  <ellipse cy="120" rx="56" ry="10" fill="var(--ink-0, #060606)"/>
  <path d="M-48 124C-27 132 27 132 48 124" stroke="var(--coin-lo, rgba(242,237,228,.4))"/>
  ${Array.from({length:count},(_,i)=>coin(112-i*8)).join('')}
  ${side==='right' ? drops.map((drop,i)=>`<g data-scales-drop="${i}">${coin(drop.y)}</g>`).join('') : ''}
  <circle r="3.5" fill="var(--ink-0, #060606)"/>
</g>`;

export function createScalesArt(host) {
  host.innerHTML = `<svg class="governance-scales-svg" viewBox="0 0 420 300" aria-hidden="true" focusable="false"
    style="display:block;width:100%;height:auto;overflow:visible">
    <g fill="none" stroke="var(--coin-hi, rgba(242,237,228,.84))" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">
      <g>
        <path d="M153 264V274C153 292 267 292 267 274V264" fill="var(--ink-0, #060606)"/>
        <ellipse cx="210" cy="264" rx="57" ry="13" fill="var(--ink-0, #060606)"/>
        <ellipse cx="210" cy="264" rx="48" ry="8" stroke="var(--coin-lo, rgba(242,237,228,.4))"/>
        <path d="M192 252V262C192 269 228 269 228 262V252Z" fill="var(--ink-0, #060606)"/>
        <ellipse cx="210" cy="252" rx="18" ry="5" fill="var(--ink-0, #060606)"/>
        <path d="M204 62V251C204 254 216 254 216 251V62Z" fill="var(--ink-0, #060606)"/>
        <path d="M212 75V249" stroke="var(--coin-lo, rgba(242,237,228,.4))"/>
        <path d="M207 49V39Q210 31 213 39V49"/>
        <path d="M201 49H219V63H201Z" fill="var(--ink-0, #060606)"/>
      </g>
      <g data-scales-beam>
        <path d="M84 66L202 59H218L336 66L218 73H202Z" fill="var(--ink-0, #060606)"/>
        <path d="M88 67H332" stroke="var(--coin-lo, rgba(242,237,228,.4))"/>
      </g>
      ${pan('left',3)}${pan('right',1)}
      <rect x="200" y="55" width="20" height="23" rx="2" fill="var(--ink-0, #060606)"/>
      <circle cx="210" cy="66.5" r="4.5"/>
      <path d="M202 78H218" stroke="var(--coin-lo, rgba(242,237,228,.4))"/>
    </g>
  </svg>`;
  const svg = host.querySelector('svg');
  const beam = host.querySelector('[data-scales-beam]');
  const pans = ['left','right'].map(side=>host.querySelector(`[data-scales-pan="${side}"]`));
  const falling = drops.map((_,i)=>host.querySelector(`[data-scales-drop="${i}"]`));
  let disposed = false;
  function draw(time, { reduced = false, visible = true } = {}) {
    if (disposed) return;
    const t = reduced ? scalesDuration : Math.max(0,Math.min(scalesDuration,Number.isFinite(time) ? time : 0));
    const angle = t >= scalesDuration ? 0 : -8 + 4 * response(t-drops[0].end) + 4 * response(t-drops[1].end);
    const radians = angle * Math.PI / 180;
    beam.setAttribute('transform',`rotate(${angle} 210 66)`);
    pans.forEach((group,i)=>{
      const direction = i ? 1 : -1;
      group.setAttribute('transform',`translate(${210 + direction * 126 * Math.cos(radians)} ${66 + direction * 126 * Math.sin(radians)})`);
    });
    falling.forEach((group,i)=>{
      const p = clamp((t-drops[i].start)/(drops[i].end-drops[i].start));
      group.setAttribute('transform',`translate(0 ${-78 * (1-p*p)})`);
      group.style.opacity = String(smooth(p/.18));
      group.style.visibility = t < drops[i].start ? 'hidden' : 'visible';
    });
    svg.style.visibility = visible ? 'visible' : 'hidden';
    host.dataset.scalesPhase = !visible ? 'waiting' : t >= scalesDuration ? 'balanced'
      : t < drops[0].start ? 'uneven' : t < drops[1].end ? 'balancing' : 'settling';
    host.dataset.scalesAngle = angle.toFixed(3);
    host.dataset.scalesCoins = `3:${1+drops.filter(drop=>t>=drop.end).length}`;
  }
  draw(0,{visible:false});
  return { draw, dispose() { disposed = true; host.replaceChildren(); } };
}
