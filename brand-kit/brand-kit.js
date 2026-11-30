// Progressive enhancement. All initial artwork and downloads also work without JS.
const status = document.querySelector('#kit-status');
document.querySelectorAll('[data-asset]').forEach(card => {
  card.querySelectorAll('[data-variant]').forEach(button => {
    button.addEventListener('click', () => {
      const variant = button.dataset.variant;
      card.querySelector('img').src = `/brand-kit/assets/equa-${variant}.svg`;
      card.querySelector('.asset-preview').dataset.surface = button.dataset.surface;
      card.querySelectorAll('[data-variant]').forEach(option => option.setAttribute('aria-pressed', String(option === button)));
      card.querySelectorAll('[data-format]').forEach(link => {
        link.href = `/brand-kit/assets/equa-${variant}.${link.dataset.format}`;
        link.setAttribute('aria-label', `Download ${button.textContent} ${card.querySelector('h3').textContent.toLowerCase()} ${link.dataset.format.toUpperCase()}`);
      });
      status.textContent = `${card.querySelector('h3').textContent}: ${button.textContent} selected.`;
    });
  });
});
document.querySelectorAll('[data-guide-toggle]').forEach(input => {
  input.addEventListener('change', () => {
    document.getElementById(input.dataset.guideToggle).dataset.guides = String(input.checked);
  });
});
function selectLayout(layout) {
    const stacked = layout === 'stacked';
    document.querySelector('#collab-horizontal').hidden = stacked;
    document.querySelector('#collab-stacked').hidden = !stacked;
    document.querySelectorAll('[data-layout]').forEach(option => option.setAttribute('aria-pressed', String(option.dataset.layout === layout)));
    const link = document.querySelector('#template-download');
    link.href = `/brand-kit/assets/equa-collaboration-${stacked ? 'stacked-template' : 'template'}.svg`;
    link.innerHTML = `Download ${stacked ? 'stacked' : 'side-by-side'} template <span aria-hidden="true">↓</span>`;
    status.textContent = `${stacked ? 'Stacked' : 'Side-by-side'} collaboration layout selected.`;
}
let layoutChosen = false;
document.querySelectorAll('[data-layout]').forEach(button => {
  button.addEventListener('click', () => { layoutChosen = true; selectLayout(button.dataset.layout); });
});
const narrowLayout = matchMedia('(max-width: 36rem)');
if (narrowLayout.matches) selectLayout('stacked');
narrowLayout.addEventListener('change', event => { if (!layoutChosen) selectLayout(event.matches ? 'stacked' : 'horizontal'); });
const copyFeedback = new WeakMap();
async function copyText(text, button, feedback) {
  if (!copyFeedback.has(button)) copyFeedback.set(button, {html: button.innerHTML, timer: null});
  const state = copyFeedback.get(button);
  try {
    await navigator.clipboard.writeText(text);
    clearTimeout(state.timer);
    button.textContent = 'Copied ✓';
    status.textContent = feedback;
    state.timer = setTimeout(() => { button.innerHTML = state.html; }, 1800);
  } catch {
    status.textContent = `Copy unavailable. ${text}`;
    // Leave a selectable, visible fallback when clipboard permission is unavailable.
    const existing = button.parentElement.querySelector('[data-copy-fallback]');
    if (existing) existing.remove();
    const field = document.createElement('input');
    field.dataset.copyFallback = '';
    field.readOnly = true;
    field.value = text;
    field.setAttribute('aria-label', 'Select and copy');
    field.style.cssText = 'width:100%;min-width:0;background:var(--cream);color:var(--ink-0);border:0;padding:var(--sp-2);font-size:var(--fs-eyebrow)';
    button.parentElement.append(field);
    field.focus(); field.select();
  }
}
document.querySelectorAll('[data-copy]').forEach(button => {
  button.addEventListener('click', () => copyText(button.dataset.copy, button, `${button.dataset.copy} copied.`));
});
document.querySelector('[data-copy-link]').addEventListener('click', event => {
  event.preventDefault();
  const url = new URL(location.href); url.hash = 'collaborations';
  copyText(url.href, event.currentTarget, 'Collaboration guide link copied.');
});
if ('IntersectionObserver' in window) {
  const sections = document.querySelectorAll('.kit-section');
  const links = document.querySelectorAll('.kit-nav a');
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      links.forEach(link => {
        if (link.hash === `#${entry.target.id}`) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    });
  }, {rootMargin: '-12% 0px -65% 0px', threshold: 0});
  sections.forEach(section => observer.observe(section));
}
