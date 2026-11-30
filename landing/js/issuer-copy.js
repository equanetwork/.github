// Match the aggregator copy's 1.15-second smooth fade and short upward travel.
// A 60ms stagger gives this section a little rhythm without changing the pan.
export const issuerCopyDuration = 1.33;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => value * value * (3 - 2 * value);

export function createIssuerCopy(section, director) {
  const copy = section.querySelector('.issuers__copy');
  const groups = [
    { elements: [copy.querySelector('.eyebrow')], delay: 0, rise: true },
    { elements: [copy.querySelector('.issuers__title')], delay: .06, rise: true },
    // The wrapper reveals the selected slide; the carousel still owns each
    // panel's opacity, is-active class and accessibility state.
    { elements: [copy.querySelector('.steps')], delay: .12, rise: true },
    { elements: [...copy.querySelectorAll('.carousel-controls')], delay: .18 },
    { elements: [...section.querySelectorAll('.pair__ticker')], delay: .12 },
  ];
  let lastProgress = -1, lastDistance = -1, lastReduced;

  function draw() {
    const css = getComputedStyle(document.documentElement);
    const value = css.getPropertyValue('--sp-1').trim();
    const distance = parseFloat(value) * (value.endsWith('rem') ? parseFloat(css.fontSize) : 1) * 3;
    const progress = director.reduced ? 1 : clamp(director.issuerCopy);
    if (progress === lastProgress && distance === lastDistance && director.reduced === lastReduced) return;
    lastProgress = progress; lastDistance = distance; lastReduced = director.reduced;
    for (const group of groups) {
      const opacity = smooth(clamp((progress * issuerCopyDuration - group.delay) / 1.15));
      for (const element of group.elements) {
        element.style.opacity = String(opacity);
        element.style.visibility = opacity > .001 ? 'visible' : 'hidden';
        element.style.transform = group.rise && !director.reduced
          ? `translateY(${distance * (1 - opacity)}px)` : 'none';
      }
    }
    copy.inert = progress < .999;
    section.dataset.copyReveal = progress >= .999 ? 'complete' : progress > 0 ? 'playing' : 'waiting';
    section.dataset.copyProgress = progress.toFixed(3);
  }

  return { draw };
}
