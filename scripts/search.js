import { createIcon } from './icons.js';
import { hasOnlineHostPermission, requestOnlineHostPermission } from './favicon-capture.js';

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

function getHostnameLabel(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

async function fetchWebSuggestions(query, engineName, signal) {
  const encoded = encodeURIComponent(query);
  const name = (engineName || '').toLowerCase();

  let endpoint;
  let parser;

  if (name.includes('google')) {
    endpoint = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encoded}`;
    parser = (data) => (Array.isArray(data?.[1]) ? data[1] : []);
  } else if (name.includes('wikipedia')) {
    endpoint = `https://en.wikipedia.org/w/api.php?action=opensearch&limit=6&namespace=0&format=json&search=${encoded}`;
    parser = (data) => (Array.isArray(data?.[1]) ? data[1] : []);
  } else {
    // DuckDuckGo autocomplete endpoint works cleanly without API keys for DDG/Brave/Bing/default
    endpoint = `https://duckduckgo.com/ac/?q=${encoded}&type=list`;
    parser = (data) => (Array.isArray(data?.[1]) ? data[1] : []);
  }

  const res = await fetch(endpoint, { signal });
  if (!res.ok) return [];
  const json = await res.json();
  return parser(json)
    .filter((item) => typeof item === 'string' && item.trim())
    .slice(0, 6);
}

export async function initSearch({
  sectionEl,
  formEl,
  inputEl,
  engineSelectEl,
  modeBadgeEl,
  submitBtnEl,
  suggestionsEl,
  getState,
  updateState,
  onSelectCategory
}) {
  let engines = [];
  let defaultEngine = null;
  let currentItems = [];
  let selectedIdx = -1;
  let debounceTimer = null;
  let activeAbort = null;
  let hasOnlinePermissionCache = null;

  try {
    engines = await browser.search.get();
    defaultEngine = engines.find((e) => e.isDefault) || engines[0] || null;
  } catch {
    engines = [];
  }

  function applyVisibility() {
    if (!sectionEl) return;
    const hidden = Boolean(getState().search?.hidden);
    sectionEl.hidden = hidden;
    document.body.classList.toggle('search-hidden', hidden);
    if (hidden) {
      closeSuggestions();
    }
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

  function closeSuggestions() {
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    currentItems = [];
    selectedIdx = -1;
    if (suggestionsEl) {
      suggestionsEl.hidden = true;
      suggestionsEl.textContent = '';
    }
    inputEl.setAttribute('aria-expanded', 'false');
    inputEl.removeAttribute('aria-activedescendant');
  }

  function updateHighlight() {
    if (!suggestionsEl) return;
    const rows = suggestionsEl.querySelectorAll('.suggestion-item');
    rows.forEach((row, idx) => {
      const active = idx === selectedIdx;
      row.classList.toggle('is-active', active);
      row.setAttribute('aria-selected', active ? 'true' : 'false');
      if (active) {
        inputEl.setAttribute('aria-activedescendant', row.id);
        row.scrollIntoView({ block: 'nearest' });
      }
    });
    if (selectedIdx < 0) {
      inputEl.removeAttribute('aria-activedescendant');
    }
  }

  async function executeSearchOrNavigate(rawText, newTab) {
    const raw = (rawText ?? inputEl.value).trim();
    if (!raw) return;

    const directUrl = parseTypedUrl(raw);
    if (directUrl) {
      closeSuggestions();
      if (newTab) {
        window.open(directUrl, '_blank', 'noopener');
      } else {
        window.location.assign(directUrl);
      }
      return;
    }

    const engineName = engineSelectEl.value || undefined;
    const disposition = newTab ? 'NEW_TAB' : 'CURRENT_TAB';
    closeSuggestions();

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

  async function activateSuggestion(item, newTab = false) {
    if (!item) return;
    if (item.kind === 'enable-web') {
      const granted = await requestOnlineHostPermission();
      hasOnlinePermissionCache = granted;
      if (granted) {
        await updateState((draft) => {
          draft.search.webSuggestionsEnabled = true;
        });
        scheduleSuggestions();
      }
      inputEl.focus();
      return;
    }

    if (item.kind === 'category') {
      closeSuggestions();
      inputEl.value = '';
      updateModeBadge();
      onSelectCategory?.(item.categoryId);
      return;
    }

    if (item.kind === 'pin' || item.kind === 'bookmark') {
      closeSuggestions();
      if (newTab) {
        window.open(item.url, '_blank', 'noopener');
      } else {
        window.location.assign(item.url);
      }
      return;
    }

    if (item.kind === 'web' || item.kind === 'url') {
      inputEl.value = item.value;
      updateModeBadge();
      await executeSearchOrNavigate(item.value, newTab);
    }
  }

  function renderSuggestions(items, showEnableWebPrompt) {
    if (!suggestionsEl) return;
    currentItems = items;
    selectedIdx = -1;
    suggestionsEl.textContent = '';

    if (items.length === 0 && !showEnableWebPrompt) {
      suggestionsEl.hidden = true;
      inputEl.setAttribute('aria-expanded', 'false');
      return;
    }

    items.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `search-suggestion-${idx}`;
      btn.className = 'suggestion-item';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', 'false');

      const iconName =
        item.kind === 'pin'
          ? 'globe'
          : item.kind === 'bookmark'
            ? 'bookmark'
            : item.kind === 'category'
              ? 'folder'
              : item.kind === 'url'
                ? 'external-link'
                : 'search';

      const iconSpan = document.createElement('span');
      iconSpan.className = 'suggestion-icon';
      iconSpan.appendChild(createIcon(iconName, 'icon'));

      const textWrap = document.createElement('span');
      textWrap.className = 'suggestion-text';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'suggestion-title';
      titleSpan.textContent = item.title;
      textWrap.appendChild(titleSpan);

      if (item.subtitle) {
        const subSpan = document.createElement('span');
        subSpan.className = 'suggestion-subtitle';
        subSpan.textContent = item.subtitle;
        textWrap.appendChild(subSpan);
      }

      const tagSpan = document.createElement('span');
      tagSpan.className = 'suggestion-tag';
      tagSpan.textContent = item.tag;

      btn.append(iconSpan, textWrap, tagSpan);
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });
      btn.addEventListener('click', (e) => {
        activateSuggestion(item, e.ctrlKey || e.metaKey);
      });
      btn.addEventListener('mouseenter', () => {
        selectedIdx = idx;
        updateHighlight();
      });

      suggestionsEl.appendChild(btn);
    });

    if (showEnableWebPrompt) {
      const footer = document.createElement('button');
      footer.type = 'button';
      footer.className = 'suggestion-enable-web';
      footer.append(
        createIcon('sparkles', 'icon'),
        document.createTextNode('Enable live web autocomplete suggestions')
      );
      footer.addEventListener('mousedown', (e) => e.preventDefault());
      footer.addEventListener('click', () => activateSuggestion({ kind: 'enable-web' }));
      suggestionsEl.appendChild(footer);
    }

    suggestionsEl.hidden = false;
    inputEl.setAttribute('aria-expanded', 'true');
  }

  async function gatherLocalSuggestions(query) {
    const q = query.toLowerCase();
    const state = getState();
    const items = [];

    const directUrl = parseTypedUrl(query);
    if (directUrl) {
      items.push({
        kind: 'url',
        value: directUrl,
        title: `Open ${directUrl}`,
        subtitle: 'Direct URL navigation',
        tag: 'URL'
      });
    }

    // Categories
    for (const cat of state.categories || []) {
      if (cat.name.toLowerCase().includes(q)) {
        items.push({
          kind: 'category',
          categoryId: cat.id,
          title: cat.name,
          subtitle: `${cat.pins.length} pinned ${cat.pins.length === 1 ? 'site' : 'sites'}`,
          tag: 'Category'
        });
      }
      if (items.length >= 10) break;
    }

    // Pins
    for (const cat of state.categories || []) {
      for (const pin of cat.pins || []) {
        if (
          pin.name.toLowerCase().includes(q) ||
          pin.url.toLowerCase().includes(q)
        ) {
          items.push({
            kind: 'pin',
            url: pin.url,
            title: pin.name,
            subtitle: `${cat.name} · ${getHostnameLabel(pin.url)}`,
            tag: 'Pin'
          });
        }
        if (items.length >= 12) break;
      }
      if (items.length >= 12) break;
    }

    // Bookmarks (only if permission already granted)
    if (browser.bookmarks?.search) {
      try {
        const bmGranted = await browser.permissions.contains({ permissions: ['bookmarks'] });
        if (bmGranted) {
          const results = await browser.bookmarks.search(query);
          const seenUrls = new Set(items.filter((i) => i.url).map((i) => i.url));
          for (const bm of results.slice(0, 6)) {
            if (!bm.url || !/^https?:/i.test(bm.url) || seenUrls.has(bm.url)) continue;
            seenUrls.add(bm.url);
            items.push({
              kind: 'bookmark',
              url: bm.url,
              title: bm.title || getHostnameLabel(bm.url),
              subtitle: getHostnameLabel(bm.url),
              tag: 'Bookmark'
            });
          }
        }
      } catch {
        // bookmarks API unavailable or denied
      }
    }

    return items.slice(0, 7);
  }

  async function refreshSuggestions() {
    const state = getState();
    if (state.search?.hidden || state.search?.suggestionsEnabled === false) {
      closeSuggestions();
      return;
    }

    const query = inputEl.value.trim();
    if (!query) {
      closeSuggestions();
      return;
    }

    if (activeAbort) {
      activeAbort.abort();
    }
    const abort = new AbortController();
    activeAbort = abort;

    const localItems = await gatherLocalSuggestions(query);
    if (abort.signal.aborted) return;

    const webEnabled = state.search?.webSuggestionsEnabled !== false;
    if (hasOnlinePermissionCache === null) {
      hasOnlinePermissionCache = await hasOnlineHostPermission();
    }
    const canFetchWeb = webEnabled && hasOnlinePermissionCache && !parseTypedUrl(query) && query.length >= 2;
    const showEnablePrompt = webEnabled && !hasOnlinePermissionCache && !parseTypedUrl(query);

    renderSuggestions(localItems, showEnablePrompt);

    if (canFetchWeb) {
      try {
        const webResults = await fetchWebSuggestions(query, getActiveEngineName(), abort.signal);
        if (abort.signal.aborted) return;
        const existingTitles = new Set(localItems.map((i) => i.title.toLowerCase()));
        const webItems = webResults
          .filter((term) => !existingTitles.has(term.toLowerCase()))
          .map((term) => ({
            kind: 'web',
            value: term,
            title: term,
            subtitle: '',
            tag: getActiveEngineName()
          }));
        renderSuggestions([...localItems, ...webItems].slice(0, 10), false);
      } catch {
        // Network error or aborted — keep local suggestions visible
      }
    }
  }

  function scheduleSuggestions() {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      refreshSuggestions();
    }, 110);
  }

  const searchIconHost = formEl.querySelector('.search-leading-icon');
  if (searchIconHost) {
    searchIconHost.replaceChildren(createIcon('search', 'icon'));
  }
  if (submitBtnEl) {
    submitBtnEl.replaceChildren(createIcon('arrow-right', 'icon'));
  }

  if (suggestionsEl) {
    suggestionsEl.setAttribute('role', 'listbox');
    inputEl.setAttribute('role', 'combobox');
    inputEl.setAttribute('aria-autocomplete', 'list');
    inputEl.setAttribute('aria-expanded', 'false');
    inputEl.setAttribute('aria-controls', suggestionsEl.id);
  }

  populateEngines();
  updateModeBadge();
  applyVisibility();

  inputEl.addEventListener('input', () => {
    updateModeBadge();
    scheduleSuggestions();
  });

  inputEl.addEventListener('focus', () => {
    if (inputEl.value.trim()) {
      scheduleSuggestions();
    }
  });

  inputEl.addEventListener('blur', () => {
    window.setTimeout(closeSuggestions, 120);
  });

  engineSelectEl.addEventListener('change', async () => {
    const engineName = engineSelectEl.value || null;
    await updateState((draft) => {
      draft.search.engineName = engineName;
    });
    updateModeBadge();
    inputEl.focus();
    if (inputEl.value.trim()) {
      scheduleSuggestions();
    }
  });

  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    if (selectedIdx >= 0 && currentItems[selectedIdx]) {
      activateSuggestion(currentItems[selectedIdx], false);
    } else {
      executeSearchOrNavigate(inputEl.value, false);
    }
  });

  inputEl.addEventListener('keydown', (e) => {
    const dropdownOpen = suggestionsEl && !suggestionsEl.hidden && currentItems.length > 0;
    if (e.key === 'ArrowDown' && dropdownOpen) {
      e.preventDefault();
      selectedIdx = selectedIdx < currentItems.length - 1 ? selectedIdx + 1 : 0;
      updateHighlight();
      return;
    }
    if (e.key === 'ArrowUp' && dropdownOpen) {
      e.preventDefault();
      selectedIdx = selectedIdx > 0 ? selectedIdx - 1 : currentItems.length - 1;
      updateHighlight();
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (selectedIdx >= 0 && currentItems[selectedIdx]) {
        activateSuggestion(currentItems[selectedIdx], true);
      } else {
        executeSearchOrNavigate(inputEl.value, true);
      }
      return;
    }
    if (e.key === 'Escape') {
      if (dropdownOpen) {
        e.preventDefault();
        closeSuggestions();
      } else {
        e.preventDefault();
        inputEl.blur();
      }
    }
  });

  return {
    applyVisibility,
    focus: () => {
      if (getState().search?.hidden) return false;
      inputEl.focus();
      inputEl.select();
      return true;
    },
    refreshPermissionCache: () => {
      hasOnlinePermissionCache = null;
    }
  };
}
