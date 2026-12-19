import { loadState, saveState, STORAGE_KEY, getDefaultShortcuts } from '../scripts/storage.js';
import { createIcon } from '../scripts/icons.js';
import { initSearch } from '../scripts/search.js';
import { initPins } from '../scripts/pins.js';
import {
  applyPageTheme,
  applyAdaptiveWallpaperText,
  getActivePalette,
  syncBrowserTheme
} from '../scripts/theme.js';
import { initSettingsDrawer } from '../scripts/settings.js';
import {
  initWallpaper,
  getEffectiveWallpaper,
  computePlaylistRotation
} from '../scripts/wallpaper.js';
import { initWidgets, applyLayout } from '../scripts/widgets.js';

let appState = null;

function getState() {
  return appState;
}

async function updateState(mutator) {
  const next = structuredClone(appState);
  mutator(next);
  appState = await saveState(next);
  return appState;
}

function updateQuickModeIcon(resolvedMode) {
  const quickBtn = document.getElementById('quick-mode-btn');
  if (!quickBtn) return;
  quickBtn.replaceChildren(createIcon(resolvedMode === 'dark' ? 'sun' : 'moon', 'icon'));
  quickBtn.setAttribute(
    'aria-label',
    resolvedMode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
  );
}

function applyThemeAndButton(themeState) {
  const { resolved } = applyPageTheme(themeState);
  updateQuickModeIcon(resolved);
}

async function runThemeFlowTransition(originEl, themeState, applyDomChanges) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    applyDomChanges();
    return;
  }

  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  if (originEl && typeof originEl.getBoundingClientRect === 'function') {
    const rect = originEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }
  }

  const maxRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  if (typeof document.startViewTransition === 'function') {
    const root = document.documentElement;
    root.classList.add('theme-rippling');
    const transition = document.startViewTransition(() => {
      applyDomChanges();
    });

    try {
      await transition.ready;
      const anim = root.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxRadius}px at ${x}px ${y}px)`
          ]
        },
        {
          duration: 540,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)'
        }
      );
      await anim.finished;
    } catch {
      // ignore if cancelled by another toggle
    } finally {
      await transition.finished.catch(() => {});
      root.classList.remove('theme-rippling');
    }
    return;
  }

  // Fallback radial wave for browsers without startViewTransition
  const { palette } = getActivePalette(themeState);
  const wave = document.createElement('div');
  wave.className = 'theme-flow-fallback';
  wave.style.backgroundColor = palette.background;
  wave.style.clipPath = `circle(0px at ${x}px ${y}px)`;
  document.body.appendChild(wave);

  const expand = wave.animate(
    [
      { clipPath: `circle(0px at ${x}px ${y}px)` },
      { clipPath: `circle(${maxRadius}px at ${x}px ${y}px)` }
    ],
    {
      duration: 300,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards'
    }
  );
  await expand.finished;
  applyDomChanges();

  const fade = wave.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 220,
    easing: 'ease-out',
    fill: 'forwards'
  });
  await fade.finished;
  wave.remove();
}

function updateWallpaperBodyClass(wallpaperState) {
  document.body.classList.toggle('has-wallpaper', Boolean(wallpaperState && wallpaperState.type !== 'none'));
}

function applyBrandName(name) {
  const displayName = (name || '').trim() || 'Zykrave Home';
  document.title = displayName;
  const brandBtn = document.getElementById('brand-name-btn');
  if (brandBtn) {
    brandBtn.textContent = displayName;
  }
}

function initBrandInlineEdit(onRename) {
  const container = document.getElementById('brand-container');
  const brandBtn = document.getElementById('brand-name-btn');
  if (!container || !brandBtn) return;

  brandBtn.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'brand-name-input';
    input.maxLength = 36;
    input.value = appState.brandName || 'Zykrave Home';
    input.setAttribute('aria-label', 'Workspace name');

    brandBtn.hidden = true;
    container.appendChild(input);
    input.focus();
    input.select();

    let finished = false;
    async function commit(save) {
      if (finished) return;
      finished = true;
      const nextName = save ? (input.value.trim() || 'Zykrave Home') : (appState.brandName || 'Zykrave Home');
      input.remove();
      brandBtn.hidden = false;
      if (save && nextName !== appState.brandName) {
        await onRename(nextName);
      }
      brandBtn.focus();
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        commit(false);
      }
    });

    input.addEventListener('blur', () => {
      commit(true);
    });
  });
}

function showToast(message, durationOrOpts = 2600) {
  const opts =
    typeof durationOrOpts === 'number' ? { durationMs: durationOrOpts } : (durationOrOpts || {});
  const durationMs = opts.durationMs ?? 2600;

  const region = document.getElementById('toast-region');
  const toast = document.createElement('div');
  toast.className = 'toast';

  const textSpan = document.createElement('span');
  textSpan.className = 'toast-message';
  textSpan.textContent = message;
  toast.appendChild(textSpan);

  let timerId = null;
  if (opts.actionLabel && typeof opts.onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action-btn';
    actionBtn.textContent = opts.actionLabel;
    actionBtn.addEventListener('click', async () => {
      actionBtn.disabled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      toast.remove();
      await opts.onAction();
    });
    toast.appendChild(actionBtn);
  }

  region.appendChild(toast);
  timerId = window.setTimeout(() => {
    toast.remove();
  }, durationMs);
}

function wireTopbarIcons() {
  const addPinBtn = document.getElementById('add-pin-btn');
  addPinBtn.prepend(createIcon('plus', 'icon'));

  const customizeBtn = document.getElementById('customize-btn');
  customizeBtn.replaceChildren(createIcon('pen-line', 'icon'));
}

async function init() {
  appState = await loadState();
  wireTopbarIcons();
  const rotation = computePlaylistRotation(appState.wallpaper);
  if (rotation) {
    await updateState((draft) => {
      draft.wallpaper.playlist.currentIndex = rotation.currentIndex;
      draft.wallpaper.playlist.lastRotatedDate = rotation.lastRotatedDate;
    });
  }

  const effectiveWallpaper = getEffectiveWallpaper(appState.wallpaper);

  applyBrandName(appState.brandName);
  applyThemeAndButton(appState.theme);
  applyLayout(appState.layout);
  updateWallpaperBodyClass(effectiveWallpaper);

  if (appState.theme.browserThemeEnabled) {
    syncBrowserTheme(appState.theme);
  }

  const widgetsController = initWidgets({
    containerEl: document.getElementById('hero-widgets'),
    clockEl: document.getElementById('widget-clock'),
    dateEl: document.getElementById('widget-date'),
    greetingEl: document.getElementById('widget-greeting')
  });
  widgetsController.update(appState.widgets);

  let lastLuminanceInfo = null;

  const wallpaperController = initWallpaper({
    layerEl: document.getElementById('wallpaper-layer'),
    mediaEl: document.getElementById('wallpaper-media'),
    dimEl: document.getElementById('wallpaper-dim'),
    onLuminanceChange: (info) => {
      lastLuminanceInfo = info;
      applyAdaptiveWallpaperText(info, appState.theme);
    }
  });
  await wallpaperController.render(effectiveWallpaper);

  let pinsController = null;

  const searchController = await initSearch({
    sectionEl: document.getElementById('search-section'),
    formEl: document.getElementById('search-form'),
    inputEl: document.getElementById('search-input'),
    engineSelectEl: document.getElementById('search-engine-select'),
    modeBadgeEl: document.getElementById('search-mode-badge'),
    submitBtnEl: document.getElementById('search-submit-btn'),
    suggestionsEl: document.getElementById('search-suggestions'),
    getState,
    updateState,
    onSelectCategory: (catId) => pinsController?.selectCategory(catId)
  });

  pinsController = initPins({
    boardEl: document.getElementById('pins-board'),
    categoryTabsEl: document.getElementById('category-tabs'),
    addPinBtn: document.getElementById('add-pin-btn'),
    modalHostEl: document.getElementById('modal-host'),
    contextMenuEl: document.getElementById('context-menu'),
    showToast,
    getState,
    updateState
  });

  const settingsDrawer = initSettingsDrawer({
    drawerHostEl: document.getElementById('settings-drawer-host'),
    openBtnEl: document.getElementById('customize-btn'),
    getState,
    updateState,
    onNewCategory: () => pinsController.openCategoryModal(),
    onImportBookmarks: () => pinsController.handleBookmarkImport(),
    onBrandNameChanged: (overrideName) => {
      applyBrandName(overrideName ?? appState.brandName);
    },
    onThemeChanged: async ({ originEl } = {}) => {
      const applyAll = async () => {
        applyThemeAndButton(appState.theme);
        const effWp = getEffectiveWallpaper(appState.wallpaper);
        if (effWp.type === 'svg') {
          await wallpaperController.render(effWp);
        } else {
          applyAdaptiveWallpaperText(lastLuminanceInfo, appState.theme);
        }
        await pinsController.render();
      };

      if (originEl) {
        await runThemeFlowTransition(originEl, appState.theme, applyAll);
      } else {
        await applyAll();
      }
    },
    onWallpaperChanged: async () => {
      const effWp = getEffectiveWallpaper(appState.wallpaper);
      updateWallpaperBodyClass(effWp);
      await wallpaperController.render(effWp);
    },
    onWidgetsChanged: (overrideWidgets) => {
      widgetsController.update(overrideWidgets || appState.widgets);
    },
    onLayoutChanged: (overrideLayout) => {
      applyLayout(overrideLayout || appState.layout);
    },
    onSearchChanged: ({ refreshPerm } = {}) => {
      if (refreshPerm) searchController.refreshPermissionCache();
      searchController.applyVisibility();
    },
    onExternalImport: (parsed) => {
      pinsController.openExternalImportPreview(parsed);
    },
    onRefreshSiteIcons: async (opts) => pinsController.syncAutoIcons(opts),
    onBackupRestored: async (restoredState) => {
      appState = restoredState;
      applyBrandName(appState.brandName);
      applyThemeAndButton(appState.theme);
      await syncBrowserTheme(appState.theme);
      applyLayout(appState.layout);
      searchController.applyVisibility();
      widgetsController.update(appState.widgets);
      const effWp = getEffectiveWallpaper(appState.wallpaper);
      updateWallpaperBodyClass(effWp);
      await wallpaperController.render(effWp);
      await pinsController.render();
    },
    wallpaperController,
    showToast
  });

  initBrandInlineEdit(async (nextName) => {
    await updateState((draft) => {
      draft.brandName = nextName;
    });
    applyBrandName(appState.brandName);
    settingsDrawer.refresh();
    showToast('Workspace renamed');
  });

  const quickModeBtn = document.getElementById('quick-mode-btn');
  quickModeBtn.addEventListener('click', async () => {
    const { resolved } = applyPageTheme(appState.theme);
    const nextMode = resolved === 'dark' ? 'light' : 'dark';
    await updateState((draft) => {
      draft.theme.mode = nextMode;
    });
    await Promise.all([
      runThemeFlowTransition(quickModeBtn, appState.theme, async () => {
        applyThemeAndButton(appState.theme);
        const effWp = getEffectiveWallpaper(appState.wallpaper);
        if (effWp.type === 'svg') {
          await wallpaperController.render(effWp);
        } else {
          applyAdaptiveWallpaperText(lastLuminanceInfo, appState.theme);
        }
        await pinsController.render();
      }),
      syncBrowserTheme(appState.theme)
    ]);
    settingsDrawer.refresh();
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', async () => {
    if (appState.theme.mode === 'auto') {
      applyThemeAndButton(appState.theme);
      if (appState.theme.browserThemeEnabled) {
        await syncBrowserTheme(appState.theme);
      }
      await pinsController.render();
      settingsDrawer.refresh();
    }
  });

  browser.storage.onChanged.addListener(async (changes, areaName) => {
    if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
    const next = await loadState();
    const prevCats = JSON.stringify(appState?.categories || []);
    const nextCats = JSON.stringify(next?.categories || []);
    appState = next;
    if (prevCats !== nextCats) {
      await pinsController.render();
    }
  });

  await pinsController.render();
  await pinsController.syncAutoIcons();

  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(target.isContentEditable);
  }

  function matchesShortcutCombo(e, combo) {
    if (!combo || typeof combo !== 'string') return false;
    const parts = combo.split('+').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return false;
    const targetKey = parts[parts.length - 1].toLowerCase();
    const wantCtrl = parts.some((p) => p.toLowerCase() === 'ctrl' || p.toLowerCase() === 'meta');
    const wantAlt = parts.some((p) => p.toLowerCase() === 'alt');
    const wantShift = parts.some((p) => p.toLowerCase() === 'shift');

    if (Boolean(e.ctrlKey || e.metaKey) !== wantCtrl) return false;
    if (Boolean(e.altKey) !== wantAlt) return false;
    if (Boolean(e.shiftKey) !== wantShift) return false;

    const pressedKey = e.key === ' ' ? 'space' : e.key.toLowerCase();
    return pressedKey === targetKey;
  }

  function matchesModifier(e, mod) {
    if (!mod || mod === 'off') return false;
    const hasCtrl = e.ctrlKey || e.metaKey;
    if (mod === 'none') return !hasCtrl && !e.altKey && !e.shiftKey;
    if (mod === 'shift') return !hasCtrl && !e.altKey && e.shiftKey;
    if (mod === 'alt') return !hasCtrl && e.altKey && !e.shiftKey;
    if (mod === 'ctrl') return hasCtrl && !e.altKey && !e.shiftKey;
    return false;
  }

  document.addEventListener('keydown', async (e) => {
    const sc = { ...getDefaultShortcuts(), ...(appState.shortcuts || {}) };
    const typing = isTypingTarget(e.target);
    const modalHost = document.getElementById('modal-host');
    const modalOpen = !modalHost.hidden;
    const menuOpen = !document.getElementById('context-menu').hidden;
    const drawerOpen = !document.getElementById('settings-drawer-host').hidden;

    // Quick pin search (works even while typing if it uses a modifier like Ctrl+K)
    if (sc.quickSearch && matchesShortcutCombo(e, sc.quickSearch) && (!typing || sc.quickSearch.includes('+'))) {
      e.preventDefault();
      if (modalOpen && modalHost.dataset.modalKind === 'quick-search') {
        pinsController.closeModal();
        return;
      }
      pinsController.openQuickPinSearch();
      return;
    }

    // Open/close Customize drawer
    if (sc.openSettings && matchesShortcutCombo(e, sc.openSettings) && (!typing || sc.openSettings.includes('+'))) {
      e.preventDefault();
      document.getElementById('customize-btn')?.click();
      return;
    }

    if (typing || modalOpen || menuOpen) return;

    // Focus search bar
    if (sc.focusSearch && matchesShortcutCombo(e, sc.focusSearch)) {
      if (searchController.focus()) {
        e.preventDefault();
      }
      return;
    }

    // Add new pin
    if (sc.newPin && matchesShortcutCombo(e, sc.newPin)) {
      e.preventDefault();
      document.getElementById('add-pin-btn')?.click();
      return;
    }

    // Create new category
    if (sc.newCategory && matchesShortcutCombo(e, sc.newCategory)) {
      e.preventDefault();
      pinsController.openCategoryModal();
      return;
    }

    // Toggle light/dark theme
    if (sc.toggleTheme && matchesShortcutCombo(e, sc.toggleTheme)) {
      e.preventDefault();
      document.getElementById('quick-mode-btn')?.click();
      return;
    }

    // Toggle search bar visibility
    if (sc.toggleSearchBar && matchesShortcutCombo(e, sc.toggleSearchBar)) {
      e.preventDefault();
      await updateState((draft) => {
        draft.search.hidden = !draft.search.hidden;
      });
      searchController.applyVisibility();
      settingsDrawer.refresh();
      showToast(appState.search.hidden ? 'Search bar hidden' : 'Search bar shown');
      return;
    }

    if (drawerOpen) return;

    // Digit1..Digit9 handles both pin launch and category switch reliably across keyboard layouts
    const digitMatch = /^Digit([1-9])$/.exec(e.code || '');
    if (digitMatch) {
      const idx = Number(digitMatch[1]) - 1;

      if (matchesModifier(e, sc.categoryModifier)) {
        const switched = await pinsController.selectCategoryByIndex(idx);
        if (switched) e.preventDefault();
        return;
      }

      if (matchesModifier(e, sc.pinModifier)) {
        const allPins = appState.categories.flatMap((c) => c.pins);
        const targetPin = allPins[idx];
        if (targetPin) {
          e.preventDefault();
          window.location.assign(targetPin.url);
        }
      }
    }
  });
}

init();
