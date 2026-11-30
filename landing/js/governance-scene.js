import { sampleGovernance, governanceDuration, frameStart } from './governance-motion.js';
import { createScalesArt, scalesDuration } from './governance-scales.js';
import { createCivicArt, civicDuration } from './governance-civic.js';

export const governanceArtDuration = option => option === 'civic' ? civicDuration : scalesDuration;

export function createGovernanceScene(section, overlay, director) {
  const panel = section.querySelector('.governance-panel');
  const content = section.querySelector('.governance-content');
  const pieces = [...content.children];
  const scalesHost = section.querySelector('.governance-scales');
  const civicHost = section.querySelector('.governance-civic');
  const scales = createScalesArt(scalesHost);
  const civic = createCivicArt(civicHost);
  function draw() {
    const flight = director.governanceFlight;
    const playing = flight && !director.reduced && director.governanceTime < governanceDuration;
    const state = playing ? sampleGovernance(director.governanceTime, flight,
      { width: innerWidth, height: innerHeight }) : null;
    // This draw also runs synchronously on entry and every settle path, so
    // the canvas is promoted before the first moving frame and restored cleanly.
    document.documentElement.dataset.governanceForeground = String(!!state?.coin.alpha);
    const alpha = state?.contentAlpha ?? (director.governanceEntered ? 1 : 0);
    const artVisible = !!director.governanceEntered && (!playing || director.governanceTime >= frameStart);
    const option = director.governanceOption;
    scales.draw(director.governanceArtTime, { reduced: director.reduced, visible: artVisible && option === 'scales' });
    civic.draw(director.governanceArtTime, { reduced: director.reduced, visible: artVisible && option === 'civic' });
    section.dataset.artTime = director.governanceArtTime.toFixed(3);
    section.dataset.artPhase = !artVisible ? 'waiting' : option === 'scales' ? scalesHost.dataset.scalesPhase : civicHost.dataset.civicPhase;
    panel.style.borderColor = playing || !director.governanceEntered ? 'transparent' : '';
    overlay.hidden = !playing || !state.frame.alpha;
    if (playing) {
      const f = state.frame;
      Object.assign(overlay.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.width}px`, height: `${f.height}px` });
    }
    pieces.forEach(piece => {
      piece.style.opacity = String(alpha);
      piece.style.transform = director.reduced ? 'none' : `translateY(calc(var(--sp-3) * ${1 - alpha}))`;
    });
    content.inert = alpha < .999;
    content.setAttribute('aria-hidden', String(alpha < .001));
    section.dataset.governancePhase = state?.phase || (director.governanceEntered ? 'complete' : 'waiting');
    section.dataset.governanceTime = director.governanceTime.toFixed(3);
  }
  return { draw, dispose() { scales.dispose?.(); civic.dispose?.(); } };
}
