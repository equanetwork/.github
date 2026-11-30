// Local font study. Load a complete pair before changing the live composition.
export const fontCombos = {
  baseline: { heading: 'Archivo', pair: 'Archivo body · JetBrains Mono details', fonts: ['400 16px Archivo', '680 16px Archivo'] },
  grotesk: { heading: 'Space Grotesk', pair: 'Inter body · JetBrains Mono details', fonts: ['700 16px "Space Grotesk"', '650 16px "Space Grotesk"', '400 16px Inter', '620 16px Inter'] },
  rounded: { heading: 'Manrope', pair: 'Manrope body · JetBrains Mono details', fonts: ['700 16px Manrope', '650 16px Manrope', '400 16px Manrope'] },
  editorial: { heading: 'Instrument Serif', pair: 'Inter body · JetBrains Mono details', fonts: ['400 16px "Instrument Serif"', '400 16px Inter', '620 16px Inter'] },
};
const root = document.documentElement;
const loads = new Map();
const status = () => document.querySelector('[data-font-status]');
const valid = key => Object.hasOwn(fontCombos, key) ? key : 'baseline';
function loadPair(key) {
  if (!loads.has(key)) {
    const descriptors = [...fontCombos[key].fonts, '400 16px "JetBrains Mono"', '500 16px "JetBrains Mono"'];
    const task = Promise.all(descriptors.map(async descriptor => {
      const faces = await document.fonts.load(descriptor, 'Value in. Equa 1,000');
      if (!faces.length || faces.some(face => face.status !== 'loaded')) throw new Error('Font unavailable');
    }));
    loads.set(key, task);
    task.catch(() => loads.delete(key));
  }
  let timer;
  return Promise.race([loads.get(key), new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Font load timed out')), 8000);
  })]).finally(() => clearTimeout(timer));
}
function reflect() {
  const key = valid(root.dataset.fontCombo), combo = fontCombos[key];
  document.querySelectorAll('[data-font-choice]').forEach(select => { select.value = key; });
  document.querySelectorAll('[data-font-heading]').forEach(el => { el.textContent = combo.heading; });
  document.querySelectorAll('[data-font-pair]').forEach(el => { el.textContent = combo.pair; });
}
function saveChoice(key) {
  const url = new URL(location.href);
  url.searchParams.set('type', key);
  history.replaceState(null, '', url);
}
export async function prepareFontStudy(signal) {
  const requested = valid(root.dataset.fontCombo);
  root.dataset.fontCombo = requested;
  try { await loadPair(requested); }
  catch {
    if (signal?.aborted) return;
    root.dataset.fontCombo = 'baseline';
    await loadPair('baseline').catch(() => {});
    if (signal?.aborted) return;
    saveChoice('baseline');
    status().textContent = 'Font pair unavailable. Showing current fonts.';
  }
  if (signal?.aborted) return;
  root.dataset.fontReady = 'true';
  reflect();
}
export function bindFontStudy({ beforeChange, afterChange, signal }) {
  let revision = 0;
  const choices = [...document.querySelectorAll('[data-font-choice]')];
  choices.forEach(select => {
    select.disabled = false;
    select.addEventListener('change', async () => {
      const key = valid(select.value), current = ++revision;
      root.dataset.fontReady = 'false';
      root.dataset.fontPending = key;
      status().textContent = 'Loading fonts…';
      try {
        await loadPair(key);
        if (signal?.aborted || current !== revision) return;
        const anchor = beforeChange();
        root.dataset.fontCombo = key;
        saveChoice(key);
        reflect();
        // The selected faces are loaded; the resize callback measures the new
        // CSS layout synchronously, before another navigation can begin.
        afterChange(anchor);
        status().textContent = '';
      } catch {
        if (signal?.aborted || current !== revision) return;
        reflect();
        status().textContent = 'Font pair unavailable. Kept the current fonts.';
      }
      if (current === revision) {
        root.dataset.fontReady = 'true';
        delete root.dataset.fontPending;
      }
    }, { signal });
  });
}
