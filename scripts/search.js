import { createIcon } from './icons.js';

const LOCAL_HOST_RE = /^(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\])(?::\d{1,5})?(?:[/?#].*)?$/i;
const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::\d{1,5})?(?:[/?#].*)?$/i;
const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:[/?#].*)?$/;
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

export function parseTypedUrl(rawInput) {
  const value = rawInput.trim();
  if (!value || /\s/.test(value)) {
    return null;
  }

  if (SCHEME_RE.test(value)) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'ftp:') {
        return parsed.href;
      }
    } catch {
      return null;
    }
    return null;
  }

  if (LOCAL_HOST_RE.test(value) || IPV4_RE.test(value)) {
    try {
      return new URL(`http://${value}`).href;
    } catch {
      return null;
    }
  }

  if (DOMAIN_RE.test(value)) {
    try {
      return new URL(`https://${value}`).href;
    } catch {
      return null;
    }
  }

  return null;
}

export async function initSearch({
  formEl,
  inputEl,
  engineSelectEl,
  modeBadgeEl,
  submitBtnEl,
  getState,
  updateState
}) {
  let engines = [];
  let defaultEngine = null;

  try {
    engines = await browser.search.get();
    defaultEngine = engines.find((e) => e.isDefault) || engines[0] || null;
  } catch {
    engines = [];
  }

  function populateEngines() {
    engineSelectEl.textContent = '';

    const defaultLabel = defaultEngine ? `Default (${defaultEngine.name})` : 'Default Search';
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = defaultLabel;
    engineSelectEl.appendChild(defaultOpt);

    for (const engine of engines) {
      const opt = document.createElement('option');
      opt.value = engine.name;
      opt.textContent = engine.name;
      engineSelectEl.appendChild(opt);
    }

    const savedName = getState().search?.engineName || '';
    const hasSaved = engines.some((e) => e.name === savedName);
    engineSelectEl.value = hasSaved ? savedName : '';
  }

  function getActiveEngineName() {
    const selected = engineSelectEl.value;
    if (selected) return selected;
    return defaultEngine?.name || 'Web Search';
  }

  function updateModeBadge() {
    const directUrl = parseTypedUrl(inputEl.value);
    if (directUrl) {
      modeBadgeEl.textContent = 'Open URL';
      modeBadgeEl.dataset.mode = 'url';
      modeBadgeEl.hidden = false;
    } else {
      modeBadgeEl.hidden = true;
      modeBadgeEl.dataset.mode = 'search';
    }
  }

  const searchIconHost = formEl.querySelector('.search-leading-icon');
  if (searchIconHost) {
    searchIconHost.replaceChildren(createIcon('search', 'icon'));
  }
  if (submitBtnEl) {
    submitBtnEl.replaceChildren(createIcon('arrow-right', 'icon'));
  }

  populateEngines();
  updateModeBadge();

  inputEl.addEventListener('input', updateModeBadge);

  engineSelectEl.addEventListener('change', async () => {
    const engineName = engineSelectEl.value || null;
    await updateState((draft) => {
      draft.search.engineName = engineName;
    });
    updateModeBadge();
    inputEl.focus();
  });

  async function executeSearchOrNavigate(newTab) {
    const raw = inputEl.value.trim();
    if (!raw) return;

    const directUrl = parseTypedUrl(raw);
    if (directUrl) {
      if (newTab) {
        window.open(directUrl, '_blank', 'noopener');
      } else {
        window.location.assign(directUrl);
      }
      return;
    }

    const engineName = engineSelectEl.value || undefined;
    const disposition = newTab ? 'NEW_TAB' : 'CURRENT_TAB';

    try {
      await browser.search.search({
        query: raw,
        ...(engineName ? { engine: engineName } : {}),
        disposition
      });
    } catch {
      if (browser.search?.query) {
        await browser.search.query({
          text: raw,
          disposition
        });
      }
    }
  }

  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    executeSearchOrNavigate(false);
  });

  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      executeSearchOrNavigate(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      inputEl.blur();
    }
  });
}
