import { createId, getDefaultShortcuts } from './storage.js';
import { putMedia, deleteMedia, getMedia } from './db.js';
import { createIcon, createBrushStroke } from './icons.js';
import {
  THEME_PRESETS,
  FONT_OPTIONS,
  COLOR_FIELDS,
  normalizeHex,
  getActivePalette,
  getContrastWarnings,
  applyPageTheme,
  applyFontFamily,
  syncBrowserTheme
} from './theme.js';
import { CLOCK_STYLES, CLOCK_ANIMATIONS } from './widgets.js';
import { exportBackup, parseImportFile, applyZykraveBackup } from './backup.js';
import { createColorWheel } from './color-wheel.js';
import { SVG_WALLPAPER_PRESETS, buildGradientCss, getEffectiveWallpaper } from './wallpaper.js';
import { hasOnlineHostPermission, requestOnlineHostPermission } from './favicon-capture.js';

export function initSettingsDrawer({
  drawerHostEl,
  openBtnEl,
  getState,
  updateState,
  onNewCategory,
  onImportBookmarks,
  onBrandNameChanged,
  onThemeChanged,
  onWallpaperChanged,
  onWidgetsChanged,
  onLayoutChanged,
  onSearchChanged,
  onExternalImport,
  onRefreshSiteIcons,
  onBackupRestored,
  wallpaperController,
  showToast
}) {
  let isOpen = false;
  let lastFocused = null;
  let savedScrollTop = 0;
  const openSections = new Set(['appearance']);
  let saveTimer = null;
  let browserThemeTimer = null;

  function scheduleBrowserThemeSync(themeState) {
    window.clearTimeout(browserThemeTimer);
    browserThemeTimer = window.setTimeout(() => {
      syncBrowserTheme(themeState);
    }, 60);
  }

  function schedulePersist(mutator) {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(async () => {
      await updateState(mutator);
    }, 150);
  }

  async function deleteWallpaperMediaIfUnused(mediaId) {
    if (!mediaId) return;
    const wpState = getState().wallpaper;
    if (wpState?.mediaId === mediaId) return;
    const inPlaylist = wpState?.playlist?.items?.some((item) => item.mediaId === mediaId);
    if (!inPlaylist) {
      await deleteMedia(mediaId);
    }
  }

  function close() {
    if (!isOpen) return;
    const existingBody = drawerHostEl.querySelector('.drawer-body');
    if (existingBody) {
      savedScrollTop = existingBody.scrollTop;
    }
    isOpen = false;
    drawerHostEl.hidden = true;
    drawerHostEl.textContent = '';
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
      lastFocused = null;
    }
  }

  function refreshContrastBanner(bannerEl, palette) {
    const warnings = getContrastWarnings(palette);
    bannerEl.textContent = '';
    if (warnings.length === 0) {
      bannerEl.hidden = true;
      return;
    }

    bannerEl.hidden = false;
    const head = document.createElement('div');
    head.className = 'contrast-warning-head';
    head.append(
      createIcon('alert-triangle', 'icon'),
      document.createTextNode('Low text contrast detected')
    );

    const list = document.createElement('ul');
    list.className = 'contrast-warning-list';
    for (const w of warnings) {
      const li = document.createElement('li');
      li.textContent = `${w.label}: ${w.ratio}:1 (recommended ≥ ${w.min}:1)`;
      list.appendChild(li);
    }

    bannerEl.append(head, list);
  }

  function renderDrawerContents({ isInitialOpen = false } = {}) {
    if (!isOpen) return;
    const existingBody = drawerHostEl.querySelector('.drawer-body');
    if (existingBody) {
      savedScrollTop = existingBody.scrollTop;
    }

    let focusedControlIdx = -1;
    if (!isInitialOpen && drawerHostEl.contains(document.activeElement)) {
      const prevControls = Array.from(drawerHostEl.querySelectorAll('button, input, select'));
      focusedControlIdx = prevControls.indexOf(document.activeElement);
    }

    drawerHostEl.textContent = '';

    const state = getState();
    const { resolved, palette } = getActivePalette(state.theme);

    const backdrop = document.createElement('div');
    backdrop.className = 'drawer-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });

    const panel = document.createElement('aside');
    panel.className = isInitialOpen ? 'drawer-panel' : 'drawer-panel no-anim';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Customize Zykrave Home');

    const header = document.createElement('div');
    header.className = 'drawer-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'section-heading-wrap';
    const title = document.createElement('h2');
    title.className = 'drawer-title';
    title.textContent = 'Customize';
    titleWrap.append(title, createBrushStroke('brush-stroke'));

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn';
    closeBtn.setAttribute('aria-label', 'Close customize drawer');
    closeBtn.appendChild(createIcon('x', 'icon'));
    closeBtn.addEventListener('click', close);

    header.append(titleWrap, closeBtn);

    const body = document.createElement('div');
    body.className = 'drawer-body';
    body.addEventListener('scroll', () => {
      savedScrollTop = body.scrollTop;
    });

    // 1. Mode section
    const modeSection = document.createElement('section');
    modeSection.className = 'drawer-section';

    const modeHeading = document.createElement('h3');
    modeHeading.className = 'drawer-section-title';
    modeHeading.textContent = 'Color Mode';

    const modeGroup = document.createElement('div');
    modeGroup.className = 'segmented-control full-width';

    for (const opt of [
      { id: 'auto', label: 'Auto' },
      { id: 'light', label: 'Light' },
      { id: 'dark', label: 'Dark' }
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `segment-btn${state.theme.mode === opt.id ? ' active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.theme.mode = opt.id;
        });
        const updated = getState().theme;
        if (onThemeChanged) {
          await onThemeChanged({ originEl: btn });
        } else {
          applyPageTheme(updated);
        }
        await syncBrowserTheme(updated);
        renderDrawerContents();
      });
      modeGroup.appendChild(btn);
    }

    modeSection.append(modeHeading, modeGroup);

    // 2. Presets section
    const presetSection = document.createElement('section');
    presetSection.className = 'drawer-section';

    const presetHeading = document.createElement('h3');
    presetHeading.className = 'drawer-section-title';
    presetHeading.textContent = 'Theme Presets';

    const presetGrid = document.createElement('div');
    presetGrid.className = 'preset-grid';

    for (const preset of Object.values(THEME_PRESETS)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `preset-card${state.theme.preset === preset.id ? ' active' : ''}`;
      const sample = preset[resolved];

      const swatches = document.createElement('span');
      swatches.className = 'preset-swatches';
      for (const hex of [sample.background, sample.surface, sample.card, sample.accent]) {
        const dot = document.createElement('span');
        dot.className = 'preset-dot';
        dot.style.backgroundColor = hex;
        swatches.appendChild(dot);
      }

      const name = document.createElement('span');
      name.className = 'preset-name';
      name.textContent = preset.name;

      btn.append(swatches, name);
      btn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.theme.preset = preset.id;
          draft.theme.colors.light = { ...preset.light };
          draft.theme.colors.dark = { ...preset.dark };
          if (preset.id === 'amoled-dark') {
            draft.theme.mode = 'dark';
          }
        });
        const updated = getState().theme;
        if (preset.id === 'amoled-dark' && resolved !== 'dark' && onThemeChanged) {
          await onThemeChanged({ originEl: btn });
        } else {
          applyPageTheme(updated);
          onThemeChanged?.();
        }
        await syncBrowserTheme(updated);
        renderDrawerContents();
        showToast(`Applied ${preset.name}`);
      });

      presetGrid.appendChild(btn);
    }

    presetSection.append(presetHeading, presetGrid);

    // 2b. Font Style section
    const fontSection = document.createElement('section');
    fontSection.className = 'drawer-section';

    const fontHeading = document.createElement('h3');
    fontHeading.className = 'drawer-section-title';
    fontHeading.textContent = 'Font Style';

    const fontGrid = document.createElement('div');
    fontGrid.className = 'preset-grid';

    const activeFontId = state.theme.fontFamily || 'manrope';
    for (const fontOpt of FONT_OPTIONS) {
      const fBtn = document.createElement('button');
      fBtn.type = 'button';
      fBtn.className = `preset-card font-card${activeFontId === fontOpt.id ? ' active' : ''}`;
      fBtn.style.fontFamily = fontOpt.stack;

      const fName = document.createElement('span');
      fName.className = 'preset-name';
      fName.textContent = fontOpt.name;

      const fTag = document.createElement('span');
      fTag.className = 'wallpaper-meta';
      fTag.textContent = fontOpt.tag;

      fBtn.append(fName, fTag);
      fBtn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.theme.fontFamily = fontOpt.id;
        });
        applyFontFamily(fontOpt.id);
        renderDrawerContents();
        showToast(`Font set to ${fontOpt.name}`);
      });

      fontGrid.appendChild(fBtn);
    }

    fontSection.append(fontHeading, fontGrid);

    // 3. Custom Colors section
    const colorsSection = document.createElement('section');
    colorsSection.className = 'drawer-section';

    const colorsHeader = document.createElement('div');
    colorsHeader.className = 'drawer-section-header';

    const colorsHeading = document.createElement('h3');
    colorsHeading.className = 'drawer-section-title';
    colorsHeading.textContent = `Colors (${resolved === 'dark' ? 'Dark' : 'Light'} Palette)`;

    const resetColorsBtn = document.createElement('button');
    resetColorsBtn.type = 'button';
    resetColorsBtn.className = 'btn btn-secondary btn-xs';
    resetColorsBtn.append(createIcon('rotate-ccw', 'icon'), document.createTextNode('Reset'));
    resetColorsBtn.addEventListener('click', async () => {
      const cream = THEME_PRESETS['cream-ink'];
      await updateState((draft) => {
        draft.theme.preset = 'cream-ink';
        draft.theme.colors[resolved] = { ...cream[resolved] };
      });
      const updated = getState().theme;
      applyPageTheme(updated);
      await syncBrowserTheme(updated);
      onThemeChanged?.();
      renderDrawerContents();
      showToast(`Reset ${resolved} colors to Cream Ink`);
    });

    colorsHeader.append(colorsHeading, resetColorsBtn);

    const contrastBanner = document.createElement('div');
    contrastBanner.className = 'contrast-warning';
    contrastBanner.setAttribute('role', 'alert');
    refreshContrastBanner(contrastBanner, palette);

    const colorList = document.createElement('div');
    colorList.className = 'color-control-list';

    const liveThemeDraft = structuredClone(state.theme);
    let activeThemeWheelKey = null;
    const themeWheelHost = document.createElement('div');
    themeWheelHost.className = 'inline-wheel-card';
    themeWheelHost.hidden = true;

    for (const field of COLOR_FIELDS) {
      const row = document.createElement('div');
      row.className = 'color-row';

      const label = document.createElement('label');
      label.className = 'color-row-label';
      label.htmlFor = `color-picker-${field.key}`;
      label.textContent = field.label;

      const inputsWrap = document.createElement('div');
      inputsWrap.className = 'color-row-inputs';

      const wheelBtn = document.createElement('button');
      wheelBtn.type = 'button';
      wheelBtn.className = 'icon-btn';
      wheelBtn.title = `Open color wheel for ${field.label}`;
      wheelBtn.setAttribute('aria-label', `Open color wheel for ${field.label}`);
      wheelBtn.appendChild(createIcon('palette', 'icon'));

      const picker = document.createElement('input');
      picker.type = 'color';
      picker.id = `color-picker-${field.key}`;
      picker.className = 'color-picker';
      picker.value = normalizeHex(palette[field.key]) || '#000000';

      const hexInput = document.createElement('input');
      hexInput.type = 'text';
      hexInput.className = 'color-hex-input';
      hexInput.maxLength = 7;
      hexInput.setAttribute('aria-label', `${field.label} hex value`);
      hexInput.value = normalizeHex(palette[field.key]) || '#000000';

      function handleColorChange(newHex, immediateSave = false) {
        liveThemeDraft.preset = 'custom';
        liveThemeDraft.colors[resolved][field.key] = newHex;
        const { palette: activePalette } = applyPageTheme(liveThemeDraft);
        refreshContrastBanner(contrastBanner, activePalette);

        if (liveThemeDraft.browserThemeEnabled) {
          scheduleBrowserThemeSync(liveThemeDraft);
        }

        if (immediateSave) {
          window.clearTimeout(saveTimer);
          updateState((draft) => {
            draft.theme.preset = 'custom';
            draft.theme.colors[resolved][field.key] = newHex;
          }).then(() => {
            onThemeChanged?.();
          });
        } else {
          schedulePersist((draft) => {
            draft.theme.preset = 'custom';
            draft.theme.colors[resolved][field.key] = newHex;
          });
        }
      }

      wheelBtn.addEventListener('click', () => {
        if (activeThemeWheelKey === field.key) {
          activeThemeWheelKey = null;
          themeWheelHost.hidden = true;
          themeWheelHost.textContent = '';
          return;
        }
        activeThemeWheelKey = field.key;
        themeWheelHost.hidden = false;
        themeWheelHost.textContent = '';

        const headerLine = document.createElement('div');
        headerLine.className = 'slider-header';
        const titleSpan = document.createElement('span');
        titleSpan.textContent = `Color Wheel: ${field.label}`;
        const closeWheelBtn = document.createElement('button');
        closeWheelBtn.type = 'button';
        closeWheelBtn.className = 'icon-btn';
        closeWheelBtn.setAttribute('aria-label', 'Close color wheel');
        closeWheelBtn.appendChild(createIcon('x', 'icon'));
        closeWheelBtn.addEventListener('click', () => {
          activeThemeWheelKey = null;
          themeWheelHost.hidden = true;
          themeWheelHost.textContent = '';
        });
        headerLine.append(titleSpan, closeWheelBtn);

        const wheel = createColorWheel({
          initialHex: picker.value,
          onInput: (hex) => {
            picker.value = hex;
            hexInput.value = hex;
            handleColorChange(hex, false);
          },
          onChange: (hex) => {
            picker.value = hex;
            hexInput.value = hex;
            handleColorChange(hex, true);
          }
        });
        themeWheelHost.append(headerLine, wheel.element);
      });

      picker.addEventListener('input', () => {
        const hex = picker.value.toUpperCase();
        hexInput.value = hex;
        handleColorChange(hex, false);
      });

      picker.addEventListener('change', () => {
        const hex = picker.value.toUpperCase();
        hexInput.value = hex;
        handleColorChange(hex, true);
      });

      hexInput.addEventListener('input', () => {
        const normalized = normalizeHex(hexInput.value);
        if (normalized) {
          picker.value = normalized;
          handleColorChange(normalized, false);
        }
      });

      hexInput.addEventListener('change', () => {
        const normalized = normalizeHex(hexInput.value);
        if (normalized) {
          hexInput.value = normalized;
          picker.value = normalized;
          handleColorChange(normalized, true);
        } else {
          hexInput.value = picker.value.toUpperCase();
        }
      });

      inputsWrap.append(wheelBtn, picker, hexInput);
      row.append(label, inputsWrap);
      colorList.appendChild(row);
    }

    colorsSection.append(colorsHeader, contrastBanner, colorList, themeWheelHost);

    // 4. Firefox Browser Theme Switch
    const browserSection = document.createElement('section');
    browserSection.className = 'drawer-section';

    const browserHeading = document.createElement('h3');
    browserHeading.className = 'drawer-section-title';
    browserHeading.textContent = 'Firefox Browser Theme';

    const switchRow = document.createElement('label');
    switchRow.className = 'switch-row';

    const switchCopy = document.createElement('div');
    switchCopy.className = 'switch-copy';

    const switchTitle = document.createElement('span');
    switchTitle.className = 'switch-title';
    switchTitle.textContent = 'Color Firefox UI';

    const switchDesc = document.createElement('span');
    switchDesc.className = 'switch-desc';
    switchDesc.textContent = 'Apply active colors to tabs, toolbar, address bar, sidebar, and popups.';

    switchCopy.append(switchTitle, switchDesc);

    const toggleInput = document.createElement('input');
    toggleInput.type = 'checkbox';
    toggleInput.className = 'switch-input';
    toggleInput.checked = Boolean(state.theme.browserThemeEnabled);

    toggleInput.addEventListener('change', async () => {
      const enabled = toggleInput.checked;
      await updateState((draft) => {
        draft.theme.browserThemeEnabled = enabled;
      });
      await syncBrowserTheme(getState().theme);
      showToast(enabled ? 'Firefox theme updated' : 'Firefox theme reset to default');
    });

    switchRow.append(switchCopy, toggleInput);
    browserSection.append(browserHeading, switchRow);

    // 5. Wallpaper section
    const wallpaperSection = document.createElement('section');
    wallpaperSection.className = 'drawer-section';

    const wallpaperHeading = document.createElement('h3');
    wallpaperHeading.className = 'drawer-section-title';
    wallpaperHeading.textContent = 'Wallpaper';

    const wp = state.wallpaper || { type: 'none', color: '#F2EBDD', dim: 0, blur: 0 };
    const activeWpMode = wp.type === 'image' || wp.type === 'video' ? 'media' : wp.type;

    const wpModeGroup = document.createElement('div');
    wpModeGroup.className = 'segmented-control full-width';

    for (const opt of [
      { id: 'none', label: 'None' },
      { id: 'solid', label: 'Color' },
      { id: 'gradient', label: 'Gradient' },
      { id: 'svg', label: 'SVG' },
      { id: 'media', label: 'Media' }
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `segment-btn${activeWpMode === opt.id ? ' active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', async () => {
        if (opt.id === 'none') {
          const oldMediaId = getState().wallpaper?.mediaId;
          await updateState((draft) => {
            draft.wallpaper.type = 'none';
            draft.wallpaper.mediaId = null;
            draft.wallpaper.mimeType = null;
          });
          if (oldMediaId) await deleteWallpaperMediaIfUnused(oldMediaId);
          await onWallpaperChanged?.();
          renderDrawerContents();
        } else if (opt.id === 'solid') {
          const oldMediaId = getState().wallpaper?.mediaId;
          await updateState((draft) => {
            draft.wallpaper.type = 'solid';
            draft.wallpaper.color = draft.wallpaper.color || palette.background;
            draft.wallpaper.mediaId = null;
            draft.wallpaper.mimeType = null;
          });
          if (oldMediaId) await deleteWallpaperMediaIfUnused(oldMediaId);
          await onWallpaperChanged?.();
          renderDrawerContents();
        } else if (opt.id === 'gradient') {
          const oldMediaId = getState().wallpaper?.mediaId;
          await updateState((draft) => {
            draft.wallpaper.type = 'gradient';
            if (!draft.wallpaper.gradient) {
              draft.wallpaper.gradient = {
                kind: 'linear',
                angle: 135,
                stops: [palette.background, palette.accent]
              };
            }
            draft.wallpaper.mediaId = null;
            draft.wallpaper.mimeType = null;
          });
          if (oldMediaId) await deleteWallpaperMediaIfUnused(oldMediaId);
          await onWallpaperChanged?.();
          renderDrawerContents();
        } else if (opt.id === 'svg') {
          const oldMediaId = getState().wallpaper?.mediaId;
          await updateState((draft) => {
            draft.wallpaper.type = 'svg';
            draft.wallpaper.svgPreset = draft.wallpaper.svgPreset || 'ink-waves';
            draft.wallpaper.mediaId = null;
            draft.wallpaper.mimeType = null;
          });
          if (oldMediaId) await deleteWallpaperMediaIfUnused(oldMediaId);
          await onWallpaperChanged?.();
          renderDrawerContents();
        } else {
          if (wp.mediaId) {
            await onWallpaperChanged?.();
            renderDrawerContents();
          } else {
            wpFileInput.click();
          }
        }
      });
      wpModeGroup.appendChild(btn);
    }

    const wpFileInput = document.createElement('input');
    wpFileInput.type = 'file';
    wpFileInput.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,video/mp4,video/webm';
    wpFileInput.className = 'visually-hidden';

    wpFileInput.addEventListener('change', async () => {
      const file = wpFileInput.files?.[0];
      if (!file) return;

      const isVideo = file.type === 'video/mp4' || file.type === 'video/webm';
      const isImage = file.type.startsWith('image/');
      if (!isVideo && !isImage) {
        showToast('Please choose an image, GIF, MP4, or WebM file');
        return;
      }

      const oldMediaId = getState().wallpaper?.mediaId;
      const newMediaId = createId('wall');

      await putMedia(newMediaId, file, { name: file.name, mimeType: file.type });
      await updateState((draft) => {
        draft.wallpaper.type = isVideo ? 'video' : 'image';
        draft.wallpaper.mediaId = newMediaId;
        draft.wallpaper.mimeType = file.type;
      });

      if (oldMediaId && oldMediaId !== newMediaId) {
        await deleteWallpaperMediaIfUnused(oldMediaId);
      }

      await onWallpaperChanged?.();
      renderDrawerContents();
      showToast('Wallpaper saved locally');
    });

    wallpaperSection.append(wallpaperHeading, wpModeGroup, wpFileInput);

    if (activeWpMode === 'solid') {
      const wheelCard = document.createElement('div');
      wheelCard.className = 'inline-wheel-card';

      function applySolidLive(hex, persistImmediate) {
        const preview = { ...getState().wallpaper, type: 'solid', color: hex };
        wallpaperController?.render(preview);
        if (persistImmediate) {
          window.clearTimeout(saveTimer);
          updateState((draft) => {
            draft.wallpaper.type = 'solid';
            draft.wallpaper.color = hex;
          });
        } else {
          schedulePersist((draft) => {
            draft.wallpaper.type = 'solid';
            draft.wallpaper.color = hex;
          });
        }
      }

      const solidWheel = createColorWheel({
        initialHex: normalizeHex(wp.color) || palette.background,
        onInput: (hex) => applySolidLive(hex, false),
        onChange: (hex) => applySolidLive(hex, true)
      });

      wheelCard.appendChild(solidWheel.element);
      wallpaperSection.appendChild(wheelCard);
    }

    if (activeWpMode === 'gradient') {
      const gState = structuredClone(
        wp.gradient || { kind: 'linear', angle: 135, stops: [palette.background, palette.accent] }
      );
      let activeStopIdx = 0;

      const gradCard = document.createElement('div');
      gradCard.className = 'wallpaper-upload-card';

      const previewBar = document.createElement('div');
      previewBar.className = 'gradient-preview-bar';
      previewBar.style.backgroundImage = buildGradientCss(gState);

      const kindGroup = document.createElement('div');
      kindGroup.className = 'segmented-control full-width';
      for (const opt of [
        { id: 'linear', label: 'Linear' },
        { id: 'radial', label: 'Radial' }
      ]) {
        const kBtn = document.createElement('button');
        kBtn.type = 'button';
        kBtn.className = `segment-btn${gState.kind === opt.id ? ' active' : ''}`;
        kBtn.textContent = opt.label;
        kBtn.addEventListener('click', async () => {
          await updateState((draft) => {
            draft.wallpaper.type = 'gradient';
            draft.wallpaper.gradient.kind = opt.id;
          });
          await onWallpaperChanged?.();
          renderDrawerContents();
        });
        kindGroup.appendChild(kBtn);
      }

      const stopsRow = document.createElement('div');
      stopsRow.className = 'gradient-stops-row';

      function renderStopChips() {
        stopsRow.textContent = '';
        gState.stops.forEach((hex, idx) => {
          const stopBtn = document.createElement('button');
          stopBtn.type = 'button';
          stopBtn.className = `gradient-stop-btn${idx === activeStopIdx ? ' active' : ''}`;
          const dot = document.createElement('span');
          dot.className = 'preset-dot';
          dot.style.backgroundColor = hex;
          const lbl = document.createElement('span');
          lbl.textContent = `Stop ${idx + 1}`;
          stopBtn.append(dot, lbl);
          stopBtn.addEventListener('click', () => {
            activeStopIdx = idx;
            gradWheel.setHex(gState.stops[activeStopIdx]);
            renderStopChips();
          });
          stopsRow.appendChild(stopBtn);
        });

        if (gState.stops.length < 3) {
          const addStopBtn = document.createElement('button');
          addStopBtn.type = 'button';
          addStopBtn.className = 'btn btn-secondary btn-xs';
          addStopBtn.append(createIcon('plus', 'icon'), document.createTextNode('Stop'));
          addStopBtn.addEventListener('click', async () => {
            gState.stops.push(palette.accent);
            activeStopIdx = gState.stops.length - 1;
            await updateState((draft) => {
              draft.wallpaper.gradient.stops = [...gState.stops];
            });
            await onWallpaperChanged?.();
            renderDrawerContents();
          });
          stopsRow.appendChild(addStopBtn);
        } else {
          const rmStopBtn = document.createElement('button');
          rmStopBtn.type = 'button';
          rmStopBtn.className = 'btn btn-secondary btn-xs';
          rmStopBtn.append(createIcon('x', 'icon'), document.createTextNode('Stop 3'));
          rmStopBtn.addEventListener('click', async () => {
            gState.stops.pop();
            activeStopIdx = Math.min(activeStopIdx, gState.stops.length - 1);
            await updateState((draft) => {
              draft.wallpaper.gradient.stops = [...gState.stops];
            });
            await onWallpaperChanged?.();
            renderDrawerContents();
          });
          stopsRow.appendChild(rmStopBtn);
        }
      }

      function applyGradLive(persistImmediate) {
        previewBar.style.backgroundImage = buildGradientCss(gState);
        const preview = { ...getState().wallpaper, type: 'gradient', gradient: gState };
        wallpaperController?.render(preview);
        if (persistImmediate) {
          window.clearTimeout(saveTimer);
          updateState((draft) => {
            draft.wallpaper.type = 'gradient';
            draft.wallpaper.gradient = structuredClone(gState);
          });
        } else {
          schedulePersist((draft) => {
            draft.wallpaper.type = 'gradient';
            draft.wallpaper.gradient = structuredClone(gState);
          });
        }
      }

      const gradWheel = createColorWheel({
        initialHex: gState.stops[activeStopIdx] || palette.background,
        onInput: (hex) => {
          gState.stops[activeStopIdx] = hex;
          renderStopChips();
          applyGradLive(false);
        },
        onChange: (hex) => {
          gState.stops[activeStopIdx] = hex;
          renderStopChips();
          applyGradLive(true);
        }
      });

      renderStopChips();
      gradCard.append(previewBar, kindGroup, stopsRow, gradWheel.element);

      if (gState.kind !== 'radial') {
        const angleHeader = document.createElement('div');
        angleHeader.className = 'slider-header';
        const angleLabel = document.createElement('label');
        angleLabel.htmlFor = 'grad-angle-slider';
        angleLabel.textContent = 'Angle';
        const angleVal = document.createElement('span');
        angleVal.className = 'slider-value';
        angleVal.textContent = `${gState.angle || 135}°`;
        angleHeader.append(angleLabel, angleVal);

        const angleSlider = document.createElement('input');
        angleSlider.id = 'grad-angle-slider';
        angleSlider.type = 'range';
        angleSlider.min = '0';
        angleSlider.max = '360';
        angleSlider.step = '5';
        angleSlider.className = 'range-input';
        angleSlider.value = String(gState.angle ?? 135);
        angleSlider.addEventListener('input', () => {
          gState.angle = Number(angleSlider.value);
          angleVal.textContent = `${gState.angle}°`;
          applyGradLive(false);
        });
        angleSlider.addEventListener('change', () => {
          gState.angle = Number(angleSlider.value);
          applyGradLive(true);
        });
        gradCard.append(angleHeader, angleSlider);
      }

      wallpaperSection.appendChild(gradCard);
    }

    if (activeWpMode === 'svg') {
      const svgGrid = document.createElement('div');
      svgGrid.className = 'svg-picker-groups';

      const groups = [
        { label: 'Animated', mode: 'animated', icon: 'sparkles' },
        { label: 'Static', mode: 'static', icon: 'image' }
      ];

      for (const grp of groups) {
        const grpLabel = document.createElement('div');
        grpLabel.className = 'svg-group-label';
        grpLabel.textContent = grp.label;
        svgGrid.appendChild(grpLabel);

        const grid = document.createElement('div');
        grid.className = 'preset-grid';

        for (const preset of SVG_WALLPAPER_PRESETS.filter((p) => (p.mode || 'animated') === grp.mode)) {
          const cardBtn = document.createElement('button');
          cardBtn.type = 'button';
          cardBtn.className = `preset-card${preset.asset ? ' preset-card--thumb' : ''}${(wp.svgPreset || 'ink-waves') === preset.id ? ' active' : ''}`;

          if (preset.asset) {
            const thumb = document.createElement('img');
            thumb.className = 'preset-scene-thumb';
            thumb.src = preset.asset;
            thumb.alt = '';
            thumb.loading = 'lazy';
            thumb.decoding = 'async';
            cardBtn.appendChild(thumb);
          }

          const top = document.createElement('span');
          top.className = 'svg-preset-head';
          if (!preset.asset) {
            top.append(createIcon(grp.icon, 'icon'));
          }
          top.append(document.createTextNode(preset.name));

          const sub = document.createElement('span');
          sub.className = 'wallpaper-meta';
          sub.textContent = preset.desc;

          cardBtn.append(top, sub);
          cardBtn.addEventListener('click', async () => {
            await updateState((draft) => {
              draft.wallpaper.type = 'svg';
              draft.wallpaper.svgPreset = preset.id;
            });
            await onWallpaperChanged?.();
            renderDrawerContents();
          });
          grid.appendChild(cardBtn);
        }
        svgGrid.appendChild(grid);
      }

      const tintCard = document.createElement('div');
      tintCard.className = 'inline-wheel-card';

      const tintHeader = document.createElement('div');
      tintHeader.className = 'slider-header';
      const tintTitle = document.createElement('span');
      tintTitle.textContent = 'SVG Tint Color';
      const tintResetBtn = document.createElement('button');
      tintResetBtn.type = 'button';
      tintResetBtn.className = 'btn btn-secondary btn-xs';
      tintResetBtn.textContent = 'Use Accent';
      tintResetBtn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.wallpaper.svgColor = '';
        });
        await onWallpaperChanged?.();
        renderDrawerContents();
      });
      tintHeader.append(tintTitle, tintResetBtn);

      function applySvgTint(hex, persistImmediate) {
        const preview = { ...getState().wallpaper, type: 'svg', svgColor: hex };
        wallpaperController?.render(preview);
        if (persistImmediate) {
          window.clearTimeout(saveTimer);
          updateState((draft) => {
            draft.wallpaper.svgColor = hex;
          });
        } else {
          schedulePersist((draft) => {
            draft.wallpaper.svgColor = hex;
          });
        }
      }

      const svgWheel = createColorWheel({
        initialHex: normalizeHex(wp.svgColor) || palette.accent,
        onInput: (hex) => applySvgTint(hex, false),
        onChange: (hex) => applySvgTint(hex, true)
      });

      tintCard.append(tintHeader, svgWheel.element);
      wallpaperSection.append(svgGrid, tintCard);

      if (wallpaperController?.isReducedMotion()) {
        const motionNote = document.createElement('div');
        motionNote.className = 'info-note';
        motionNote.textContent = 'SVG animation is paused because Reduced Motion is enabled on your system.';
        wallpaperSection.appendChild(motionNote);
      }
    }

    if (activeWpMode === 'media') {
      const uploadCard = document.createElement('div');
      uploadCard.className = 'wallpaper-upload-card';

      const uploadActions = document.createElement('div');
      uploadActions.className = 'wallpaper-upload-actions';

      const chooseBtn = document.createElement('button');
      chooseBtn.type = 'button';
      chooseBtn.className = 'btn btn-secondary btn-sm';
      chooseBtn.append(createIcon('upload', 'icon'), document.createTextNode('Upload Image / GIF / Video'));
      chooseBtn.addEventListener('click', () => wpFileInput.click());

      uploadActions.appendChild(chooseBtn);

      if (wp.mediaId) {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'btn btn-secondary btn-sm';
        removeBtn.append(createIcon('trash', 'icon'), document.createTextNode('Remove'));
        removeBtn.addEventListener('click', async () => {
          const oldId = getState().wallpaper?.mediaId;
          await updateState((draft) => {
            draft.wallpaper.type = 'none';
            draft.wallpaper.mediaId = null;
            draft.wallpaper.mimeType = null;
          });
          if (oldId) await deleteWallpaperMediaIfUnused(oldId);
          await onWallpaperChanged?.();
          renderDrawerContents();
          showToast('Wallpaper removed');
        });
        uploadActions.appendChild(removeBtn);
      }

      const metaLine = document.createElement('span');
      metaLine.className = 'wallpaper-meta';
      metaLine.textContent = 'Stored locally in IndexedDB (PNG, JPG, WebP, GIF, MP4, WebM).';
      if (wp.mediaId) {
        getMedia(wp.mediaId).then((rec) => {
          if (rec?.name) {
            metaLine.textContent = `Active: ${rec.name} (${wp.type === 'video' ? 'Looping muted video' : wp.mimeType || 'Image'})`;
          }
        });
      }

      uploadCard.append(uploadActions, metaLine);

      if (
        wallpaperController?.isReducedMotion() &&
        (wp.type === 'video' || wp.mimeType === 'image/gif')
      ) {
        const motionNote = document.createElement('div');
        motionNote.className = 'info-note';
        motionNote.textContent = 'Motion is paused because Reduced Motion is enabled on your system.';
        uploadCard.appendChild(motionNote);
      }

      wallpaperSection.appendChild(uploadCard);
    }

    const playlistItems = wp.playlist?.items || [];
    const showEffectSliders = wp.type !== 'none' || (wp.playlist?.enabled && playlistItems.length > 0);

    if (showEffectSliders) {
      const dimWrap = document.createElement('div');
      dimWrap.className = 'slider-control';
      const dimHeader = document.createElement('div');
      dimHeader.className = 'slider-header';
      const dimLabel = document.createElement('label');
      dimLabel.htmlFor = 'wallpaper-dim-slider';
      dimLabel.textContent = 'Dim';
      const dimVal = document.createElement('span');
      dimVal.className = 'slider-value';
      dimVal.textContent = `${wp.dim || 0}%`;
      dimHeader.append(dimLabel, dimVal);

      const dimSlider = document.createElement('input');
      dimSlider.id = 'wallpaper-dim-slider';
      dimSlider.type = 'range';
      dimSlider.min = '0';
      dimSlider.max = '85';
      dimSlider.step = '1';
      dimSlider.className = 'range-input';
      dimSlider.value = String(wp.dim || 0);

      dimSlider.addEventListener('input', () => {
        const val = Number(dimSlider.value);
        dimVal.textContent = `${val}%`;
        const eff = getEffectiveWallpaper(getState().wallpaper);
        wallpaperController?.applyEffects({ ...eff, dim: val, blur: Number(blurSlider.value) });
        schedulePersist((draft) => {
          draft.wallpaper.dim = val;
        });
      });
      dimSlider.addEventListener('change', () => {
        const val = Number(dimSlider.value);
        window.clearTimeout(saveTimer);
        updateState((draft) => {
          draft.wallpaper.dim = val;
        });
      });

      dimWrap.append(dimHeader, dimSlider);

      const blurWrap = document.createElement('div');
      blurWrap.className = 'slider-control';
      const blurHeader = document.createElement('div');
      blurHeader.className = 'slider-header';
      const blurLabel = document.createElement('label');
      blurLabel.htmlFor = 'wallpaper-blur-slider';
      blurLabel.textContent = 'Blur';
      const blurVal = document.createElement('span');
      blurVal.className = 'slider-value';
      blurVal.textContent = `${wp.blur || 0}px`;
      blurHeader.append(blurLabel, blurVal);

      const blurSlider = document.createElement('input');
      blurSlider.id = 'wallpaper-blur-slider';
      blurSlider.type = 'range';
      blurSlider.min = '0';
      blurSlider.max = '24';
      blurSlider.step = '1';
      blurSlider.className = 'range-input';
      blurSlider.value = String(wp.blur || 0);

      blurSlider.addEventListener('input', () => {
        const val = Number(blurSlider.value);
        blurVal.textContent = `${val}px`;
        const eff = getEffectiveWallpaper(getState().wallpaper);
        wallpaperController?.applyEffects({ ...eff, dim: Number(dimSlider.value), blur: val });
        schedulePersist((draft) => {
          draft.wallpaper.blur = val;
        });
      });
      blurSlider.addEventListener('change', () => {
        const val = Number(blurSlider.value);
        window.clearTimeout(saveTimer);
        updateState((draft) => {
          draft.wallpaper.blur = val;
        });
      });

      blurWrap.append(blurHeader, blurSlider);
      wallpaperSection.append(dimWrap, blurWrap);
    }

    // 5b. Wallpaper Playlist subsection
    const plState = wp.playlist || { enabled: false, frequency: 'newtab', currentIndex: 0, items: [] };
    const plCard = document.createElement('div');
    plCard.className = 'wallpaper-upload-card';

    const plToggleRow = document.createElement('label');
    plToggleRow.className = 'switch-row compact playlist-toggle-row';
    const plToggleTitle = document.createElement('span');
    plToggleTitle.className = 'switch-title';
    plToggleTitle.textContent = 'Wallpaper playlist';
    const plToggleInput = document.createElement('input');
    plToggleInput.type = 'checkbox';
    plToggleInput.className = 'switch-input';
    plToggleInput.checked = Boolean(plState.enabled);
    plToggleInput.addEventListener('change', async () => {
      await updateState((draft) => {
        draft.wallpaper.playlist.enabled = plToggleInput.checked;
      });
      await onWallpaperChanged?.();
      renderDrawerContents();
    });
    plToggleRow.append(plToggleTitle, plToggleInput);

    const plFreqGroup = document.createElement('div');
    plFreqGroup.className = 'segmented-control full-width';
    for (const opt of [
      { id: 'newtab', label: 'Every New Tab' },
      { id: 'daily', label: 'Daily' }
    ]) {
      const fBtn = document.createElement('button');
      fBtn.type = 'button';
      fBtn.className = `segment-btn${(plState.frequency || 'newtab') === opt.id ? ' active' : ''}`;
      fBtn.textContent = opt.label;
      fBtn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.wallpaper.playlist.frequency = opt.id;
        });
        renderDrawerContents();
      });
      plFreqGroup.appendChild(fBtn);
    }

    const plActions = document.createElement('div');
    plActions.className = 'wallpaper-upload-actions';

    const plAddCurrentBtn = document.createElement('button');
    plAddCurrentBtn.type = 'button';
    plAddCurrentBtn.className = 'btn btn-secondary btn-xs';
    plAddCurrentBtn.append(createIcon('plus', 'icon'), document.createTextNode('Add Current'));
    plAddCurrentBtn.disabled = wp.type === 'none';
    plAddCurrentBtn.addEventListener('click', async () => {
      const currentWp = getState().wallpaper;
      if (!currentWp || currentWp.type === 'none') return;

      let itemName = 'Color';
      if (currentWp.type === 'gradient') itemName = 'Gradient';
      else if (currentWp.type === 'svg') {
        const preset = SVG_WALLPAPER_PRESETS.find((p) => p.id === currentWp.svgPreset);
        itemName = preset ? preset.name : 'SVG Motion';
      } else if (currentWp.mediaId) {
        const rec = await getMedia(currentWp.mediaId);
        itemName = rec?.name || (currentWp.type === 'video' ? 'Video' : 'Image');
      }

      await updateState((draft) => {
        draft.wallpaper.playlist.items.push({
          id: createId('pl'),
          name: itemName,
          type: currentWp.type,
          color: currentWp.color,
          gradient: currentWp.gradient ? structuredClone(currentWp.gradient) : null,
          svgPreset: currentWp.svgPreset,
          svgColor: currentWp.svgColor,
          mediaId: currentWp.mediaId || null,
          mimeType: currentWp.mimeType || null
        });
      });
      await onWallpaperChanged?.();
      renderDrawerContents();
      showToast(`Added "${itemName}" to playlist`);
    });

    const plFilesInput = document.createElement('input');
    plFilesInput.type = 'file';
    plFilesInput.multiple = true;
    plFilesInput.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,video/mp4,video/webm';
    plFilesInput.className = 'visually-hidden';

    const plUploadBtn = document.createElement('button');
    plUploadBtn.type = 'button';
    plUploadBtn.className = 'btn btn-secondary btn-xs';
    plUploadBtn.append(createIcon('upload', 'icon'), document.createTextNode('Upload Media'));
    plUploadBtn.addEventListener('click', () => plFilesInput.click());

    plFilesInput.addEventListener('change', async () => {
      const files = Array.from(plFilesInput.files || []);
      plFilesInput.value = '';
      if (files.length === 0) return;

      const addedItems = [];
      for (const file of files) {
        const isVideo = file.type === 'video/mp4' || file.type === 'video/webm';
        const isImage = file.type.startsWith('image/');
        if (!isVideo && !isImage) continue;

        const mediaId = createId('wall');
        await putMedia(mediaId, file, { name: file.name, mimeType: file.type });
        addedItems.push({
          id: createId('pl'),
          name: file.name,
          type: isVideo ? 'video' : 'image',
          mediaId,
          mimeType: file.type
        });
      }

      if (addedItems.length === 0) {
        showToast('No supported image or video files selected');
        return;
      }

      await updateState((draft) => {
        draft.wallpaper.playlist.items.push(...addedItems);
      });
      await onWallpaperChanged?.();
      renderDrawerContents();
      showToast(`Added ${addedItems.length} ${addedItems.length === 1 ? 'wallpaper' : 'wallpapers'} to playlist`);
    });

    plActions.append(plAddCurrentBtn, plUploadBtn, plFilesInput);

    const plList = document.createElement('div');
    plList.className = 'playlist-list';

    if (playlistItems.length === 0) {
      const emptyNote = document.createElement('span');
      emptyNote.className = 'wallpaper-meta';
      emptyNote.textContent = 'Playlist is empty. Upload images/videos or click Add Current.';
      plList.appendChild(emptyNote);
    } else {
      playlistItems.forEach((item, idx) => {
        const isCurrent =
          plState.enabled &&
          idx === Math.max(0, Math.min(Number(plState.currentIndex) || 0, playlistItems.length - 1));
        const row = document.createElement('div');
        row.className = `playlist-item${isCurrent ? ' active' : ''}`;

        const selectBtn = document.createElement('button');
        selectBtn.type = 'button';
        selectBtn.className = 'playlist-select-btn';
        selectBtn.title = 'Preview this wallpaper';

        const swatch = document.createElement('span');
        swatch.className = 'preset-dot';
        if (item.type === 'solid') {
          swatch.style.backgroundColor = item.color || '#F2EBDD';
        } else if (item.type === 'gradient') {
          swatch.style.backgroundImage = buildGradientCss(item.gradient);
        } else {
          swatch.style.backgroundColor = item.svgColor || palette.accent;
        }

        const label = document.createElement('span');
        label.className = 'playlist-item-name';
        label.textContent = item.name || item.type;

        const kindBadge = document.createElement('span');
        kindBadge.className = 'bookmark-folder-count';
        kindBadge.textContent = item.type;

        selectBtn.append(swatch, label, kindBadge);
        selectBtn.addEventListener('click', async () => {
          await updateState((draft) => {
            draft.wallpaper.playlist.enabled = true;
            draft.wallpaper.playlist.currentIndex = idx;
          });
          await onWallpaperChanged?.();
          renderDrawerContents();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'icon-btn danger';
        delBtn.title = 'Remove from playlist';
        delBtn.setAttribute('aria-label', `Remove ${item.name || 'wallpaper'} from playlist`);
        delBtn.appendChild(createIcon('trash', 'icon'));
        delBtn.addEventListener('click', async () => {
          const removedMediaId = item.mediaId;
          await updateState((draft) => {
            draft.wallpaper.playlist.items.splice(idx, 1);
            const nextLen = draft.wallpaper.playlist.items.length;
            if (nextLen === 0) {
              draft.wallpaper.playlist.currentIndex = 0;
            } else if (draft.wallpaper.playlist.currentIndex >= nextLen) {
              draft.wallpaper.playlist.currentIndex = nextLen - 1;
            }
          });
          if (removedMediaId) {
            await deleteWallpaperMediaIfUnused(removedMediaId);
          }
          await onWallpaperChanged?.();
          renderDrawerContents();
        });

        row.append(selectBtn, delBtn);
        plList.appendChild(row);
      });
    }

    plCard.append(plToggleRow, plFreqGroup, plActions, plList);
    wallpaperSection.appendChild(plCard);

    body.append(modeSection, presetSection, colorsSection, browserSection, wallpaperSection);

    // 6. Widgets section
    const widgetsSection = document.createElement('section');
    widgetsSection.className = 'drawer-section';

    const widgetsHeading = document.createElement('h3');
    widgetsHeading.className = 'drawer-section-title';
    widgetsHeading.textContent = 'Workspace & Widgets';

    const brandField = document.createElement('div');
    brandField.className = 'field';
    const brandLabel = document.createElement('label');
    brandLabel.htmlFor = 'brand-name-setting';
    brandLabel.textContent = 'Workspace name';
    const brandSettingInput = document.createElement('input');
    brandSettingInput.id = 'brand-name-setting';
    brandSettingInput.type = 'text';
    brandSettingInput.maxLength = 36;
    brandSettingInput.placeholder = 'Zykrave Home';
    brandSettingInput.value = state.brandName || 'Zykrave Home';

    brandSettingInput.addEventListener('input', () => {
      onBrandNameChanged?.(brandSettingInput.value.trim() || 'Zykrave Home');
      schedulePersist((draft) => {
        draft.brandName = brandSettingInput.value.trim() || 'Zykrave Home';
      });
    });
    brandSettingInput.addEventListener('change', () => {
      const next = brandSettingInput.value.trim() || 'Zykrave Home';
      brandSettingInput.value = next;
      window.clearTimeout(saveTimer);
      updateState((draft) => {
        draft.brandName = next;
      }).then(() => onBrandNameChanged?.(next));
    });
    brandField.append(brandLabel, brandSettingInput);

    const wState = state.widgets || {};

    function makeToggleRow(titleText, checked, onChange) {
      const row = document.createElement('label');
      row.className = 'switch-row compact';
      const label = document.createElement('span');
      label.className = 'switch-title';
      label.textContent = titleText;
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'switch-input';
      input.checked = Boolean(checked);
      input.addEventListener('change', () => onChange(input.checked));
      row.append(label, input);
      return row;
    }

    const clockToggle = makeToggleRow('Show clock', wState.showClock !== false, async (val) => {
      await updateState((draft) => {
        draft.widgets.showClock = val;
      });
      onWidgetsChanged?.();
    });

    const hourToggle = makeToggleRow('Use 24-hour clock', Boolean(wState.use24Hour), async (val) => {
      await updateState((draft) => {
        draft.widgets.use24Hour = val;
      });
      onWidgetsChanged?.();
    });

    const secondsToggle = makeToggleRow('Show seconds', Boolean(wState.showSeconds), async (val) => {
      await updateState((draft) => {
        draft.widgets.showSeconds = val;
      });
      onWidgetsChanged?.();
    });

    const clockStyleField = document.createElement('div');
    clockStyleField.className = 'field';
    const clockStyleLabel = document.createElement('span');
    clockStyleLabel.className = 'field-label';
    clockStyleLabel.textContent = 'Clock style';
    const clockStyleGrid = document.createElement('div');
    clockStyleGrid.className = 'chip-grid';
    const activeClockStyle = wState.clockStyle || 'minimal';
    for (const opt of CLOCK_STYLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `segment-btn chip-btn${activeClockStyle === opt.id ? ' active' : ''}`;
      btn.textContent = opt.name;
      btn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.widgets.clockStyle = opt.id;
        });
        onWidgetsChanged?.();
        renderDrawerContents();
      });
      clockStyleGrid.appendChild(btn);
    }
    clockStyleField.append(clockStyleLabel, clockStyleGrid);

    const clockAnimField = document.createElement('div');
    clockAnimField.className = 'field';
    const clockAnimLabel = document.createElement('span');
    clockAnimLabel.className = 'field-label';
    clockAnimLabel.textContent = 'Clock animation';
    const clockAnimGroup = document.createElement('div');
    clockAnimGroup.className = 'segmented-control full-width';
    const activeClockAnim = wState.clockAnimation || 'calm';
    for (const opt of CLOCK_ANIMATIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `segment-btn${activeClockAnim === opt.id ? ' active' : ''}`;
      btn.textContent = opt.name;
      btn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.widgets.clockAnimation = opt.id;
        });
        onWidgetsChanged?.();
        renderDrawerContents();
      });
      clockAnimGroup.appendChild(btn);
    }
    clockAnimField.append(clockAnimLabel, clockAnimGroup);

    const dateToggle = makeToggleRow('Show date', wState.showDate !== false, async (val) => {
      await updateState((draft) => {
        draft.widgets.showDate = val;
      });
      onWidgetsChanged?.();
    });

    const greetingToggle = makeToggleRow('Show greeting', wState.showGreeting !== false, async (val) => {
      await updateState((draft) => {
        draft.widgets.showGreeting = val;
      });
      onWidgetsChanged?.();
    });

    const nameRow = document.createElement('div');
    nameRow.className = 'field';
    const nameLabel = document.createElement('label');
    nameLabel.htmlFor = 'greeting-name-input';
    nameLabel.textContent = 'Greeting name (optional)';
    const nameInput = document.createElement('input');
    nameInput.id = 'greeting-name-input';
    nameInput.type = 'text';
    nameInput.maxLength = 32;
    nameInput.placeholder = 'e.g. Alex';
    nameInput.value = wState.userName || '';

    nameInput.addEventListener('input', () => {
      const val = nameInput.value;
      onWidgetsChanged?.({ ...getState().widgets, userName: val });
      schedulePersist((draft) => {
        draft.widgets.userName = val;
      });
    });
    nameInput.addEventListener('change', () => {
      window.clearTimeout(saveTimer);
      updateState((draft) => {
        draft.widgets.userName = nameInput.value.trim();
      }).then(() => onWidgetsChanged?.());
    });

    nameRow.append(nameLabel, nameInput);
    widgetsSection.append(
      widgetsHeading,
      brandField,
      clockToggle,
      hourToggle,
      secondsToggle,
      clockStyleField,
      clockAnimField,
      dateToggle,
      greetingToggle,
      nameRow
    );

    // 7. Layout section
    const layoutSection = document.createElement('section');
    layoutSection.className = 'drawer-section';

    const layoutHeading = document.createElement('h3');
    layoutHeading.className = 'drawer-section-title';
    layoutHeading.textContent = 'Layout';

    const lState = state.layout || {
      pinStyle: 'compact',
      iconSize: 'md',
      columns: 5,
      spacing: 'comfortable'
    };

    const pinStyleField = document.createElement('div');
    pinStyleField.className = 'field';
    const pinStyleLabel = document.createElement('span');
    pinStyleLabel.className = 'field-label';
    pinStyleLabel.textContent = 'Pin style';
    const pinStyleGroup = document.createElement('div');
    pinStyleGroup.className = 'segmented-control full-width';
    for (const opt of [
      { id: 'compact', label: 'Compact Tile' },
      { id: 'card', label: 'Bordered Card' }
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `segment-btn${(lState.pinStyle || 'compact') === opt.id ? ' active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.layout.pinStyle = opt.id;
        });
        onLayoutChanged?.();
        renderDrawerContents();
      });
      pinStyleGroup.appendChild(btn);
    }
    pinStyleField.append(pinStyleLabel, pinStyleGroup);

    const iconSizeField = document.createElement('div');
    iconSizeField.className = 'field';
    const iconSizeLabel = document.createElement('span');
    iconSizeLabel.className = 'field-label';
    iconSizeLabel.textContent = 'Pin icon size';
    const iconSizeGroup = document.createElement('div');
    iconSizeGroup.className = 'segmented-control full-width';
    for (const opt of [
      { id: 'sm', label: 'Small' },
      { id: 'md', label: 'Medium' },
      { id: 'lg', label: 'Large' }
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `segment-btn${lState.iconSize === opt.id ? ' active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.layout.iconSize = opt.id;
        });
        onLayoutChanged?.();
        renderDrawerContents();
      });
      iconSizeGroup.appendChild(btn);
    }
    iconSizeField.append(iconSizeLabel, iconSizeGroup);

    const colsWrap = document.createElement('div');
    colsWrap.className = 'slider-control';
    const colsHeader = document.createElement('div');
    colsHeader.className = 'slider-header';
    const colsLabel = document.createElement('label');
    colsLabel.htmlFor = 'layout-cols-slider';
    colsLabel.textContent = 'Columns';
    const colsVal = document.createElement('span');
    colsVal.className = 'slider-value';
    colsVal.textContent = String(lState.columns || 5);
    colsHeader.append(colsLabel, colsVal);

    const colsSlider = document.createElement('input');
    colsSlider.id = 'layout-cols-slider';
    colsSlider.type = 'range';
    colsSlider.min = '3';
    colsSlider.max = '8';
    colsSlider.step = '1';
    colsSlider.className = 'range-input';
    colsSlider.value = String(lState.columns || 5);

    colsSlider.addEventListener('input', () => {
      const cols = Number(colsSlider.value);
      colsVal.textContent = String(cols);
      onLayoutChanged?.({ ...getState().layout, columns: cols });
      schedulePersist((draft) => {
        draft.layout.columns = cols;
      });
    });
    colsSlider.addEventListener('change', () => {
      const cols = Number(colsSlider.value);
      window.clearTimeout(saveTimer);
      updateState((draft) => {
        draft.layout.columns = cols;
      });
    });
    colsWrap.append(colsHeader, colsSlider);

    const initialGap = Number.isFinite(Number(lState.pinGap))
      ? Number(lState.pinGap)
      : lState.spacing === 'compact'
        ? 10
        : lState.spacing === 'airy'
          ? 24
          : 18;

    const gapWrap = document.createElement('div');
    gapWrap.className = 'slider-control';
    const gapHeader = document.createElement('div');
    gapHeader.className = 'slider-header';
    const gapLabel = document.createElement('label');
    gapLabel.htmlFor = 'layout-pin-gap-slider';
    gapLabel.textContent = 'Pin spacing';
    const gapVal = document.createElement('span');
    gapVal.className = 'slider-value';
    gapVal.textContent = `${initialGap}px`;
    gapHeader.append(gapLabel, gapVal);

    const gapSlider = document.createElement('input');
    gapSlider.id = 'layout-pin-gap-slider';
    gapSlider.type = 'range';
    gapSlider.min = '4';
    gapSlider.max = '56';
    gapSlider.step = '2';
    gapSlider.className = 'range-input';
    gapSlider.value = String(initialGap);

    gapSlider.addEventListener('input', () => {
      const gap = Number(gapSlider.value);
      gapVal.textContent = `${gap}px`;
      onLayoutChanged?.({ ...getState().layout, pinGap: gap });
      schedulePersist((draft) => {
        draft.layout.pinGap = gap;
      });
    });
    gapSlider.addEventListener('change', () => {
      const gap = Number(gapSlider.value);
      window.clearTimeout(saveTimer);
      updateState((draft) => {
        draft.layout.pinGap = gap;
      });
    });
    gapWrap.append(gapHeader, gapSlider);

    const spacingField = document.createElement('div');
    spacingField.className = 'field';
    const spacingLabel = document.createElement('span');
    spacingLabel.className = 'field-label';
    spacingLabel.textContent = 'Section spacing';
    const spacingGroup = document.createElement('div');
    spacingGroup.className = 'segmented-control full-width';
    for (const opt of [
      { id: 'compact', label: 'Compact' },
      { id: 'comfortable', label: 'Comfortable' },
      { id: 'airy', label: 'Airy' }
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `segment-btn${lState.spacing === opt.id ? ' active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', async () => {
        await updateState((draft) => {
          draft.layout.spacing = opt.id;
        });
        onLayoutChanged?.();
        renderDrawerContents();
      });
      spacingGroup.appendChild(btn);
    }
    spacingField.append(spacingLabel, spacingGroup);

    const centerVerticalToggle = makeToggleRow(
      'Center content vertically',
      Boolean(lState.centerVertically),
      async (val) => {
        await updateState((draft) => {
          draft.layout.centerVertically = val;
        });
        onLayoutChanged?.();
      }
    );

    const manageCard = document.createElement('div');
    manageCard.className = 'wallpaper-upload-card';
    const manageRow = document.createElement('div');
    manageRow.className = 'wallpaper-upload-actions';

    const newCatBtn = document.createElement('button');
    newCatBtn.type = 'button';
    newCatBtn.className = 'btn btn-secondary btn-sm';
    newCatBtn.append(createIcon('folder-plus', 'icon'), document.createTextNode('New Category'));
    newCatBtn.addEventListener('click', () => onNewCategory?.());

    const importBmBtn = document.createElement('button');
    importBmBtn.type = 'button';
    importBmBtn.className = 'btn btn-secondary btn-sm';
    importBmBtn.append(createIcon('bookmark', 'icon'), document.createTextNode('Import Bookmarks'));
    importBmBtn.addEventListener('click', () => onImportBookmarks?.());

    manageRow.append(newCatBtn, importBmBtn);
    manageCard.appendChild(manageRow);

    layoutSection.append(
      layoutHeading,
      pinStyleField,
      iconSizeField,
      colsWrap,
      gapWrap,
      spacingField,
      centerVerticalToggle,
      manageCard
    );

    // 8. Site Icons section
    const iconsSection = document.createElement('section');
    iconsSection.className = 'drawer-section';

    const iconsHeading = document.createElement('h3');
    iconsHeading.className = 'drawer-section-title';
    iconsHeading.textContent = 'Site Icons';

    const onlineEnabled = state.icons?.autoFetchOnline === true;
    const onlineIconsToggle = makeToggleRow(
      'Auto-fetch online site icons',
      onlineEnabled,
      async (val) => {
        if (val) {
          // Call permissions.request before any other await so Firefox preserves the user gesture
          const granted = await requestOnlineHostPermission();
          if (!granted) {
            const toggleEl = onlineIconsToggle.querySelector('input');
            if (toggleEl) toggleEl.checked = false;
            await updateState((draft) => {
              draft.icons.autoFetchOnline = false;
            });
            showToast('Online icon permission was not granted');
            return;
          }
          await updateState((draft) => {
            draft.icons.autoFetchOnline = true;
          });
          await onRefreshSiteIcons?.({ forceOnline: false });
          renderDrawerContents();
          return;
        }

        await updateState((draft) => {
          draft.icons.autoFetchOnline = false;
        });
        renderDrawerContents();
      }
    );

    const iconsActionCard = document.createElement('div');
    iconsActionCard.className = 'wallpaper-upload-card';

    const iconsActionRow = document.createElement('div');
    iconsActionRow.className = 'wallpaper-upload-actions';

    const iconsMeta = document.createElement('span');
    iconsMeta.className = 'wallpaper-meta';

    if (!onlineEnabled) {
      iconsMeta.textContent =
        'Online icon fetching is off. Open-tab favicons, bundled icons, and letter tiles still work offline.';
    } else {
      iconsMeta.textContent = 'Checking site icon access...';
      hasOnlineHostPermission().then((granted) => {
        iconsActionRow.textContent = '';
        if (!granted) {
          iconsMeta.textContent =
            'Website access is currently disabled in Firefox. Turn the switch above off and back on to grant access.';
        } else {
          const refreshBtn = document.createElement('button');
          refreshBtn.type = 'button';
          refreshBtn.className = 'btn btn-secondary btn-sm';
          refreshBtn.append(
            createIcon('refresh-cw', 'icon'),
            document.createTextNode('Refresh All Site Icons')
          );
          refreshBtn.addEventListener('click', async () => {
            refreshBtn.disabled = true;
            try {
              const count = await onRefreshSiteIcons?.({ forceOnline: true });
              showToast(count ? `Updated ${count} site icons` : 'All site icons are up to date');
            } finally {
              refreshBtn.disabled = false;
            }
          });
          iconsActionRow.appendChild(refreshBtn);
          iconsMeta.textContent =
            'Online icon lookup is enabled. Icons are fetched once and cached locally in IndexedDB.';
        }
      });
    }

    iconsActionCard.append(iconsActionRow, iconsMeta);
    iconsSection.append(iconsHeading, onlineIconsToggle, iconsActionCard);

    // 9. Backup & Restore section
    const backupSection = document.createElement('section');
    backupSection.className = 'drawer-section';

    const backupHeading = document.createElement('h3');
    backupHeading.className = 'drawer-section-title';
    backupHeading.textContent = 'Backup & Restore';

    const backupCard = document.createElement('div');
    backupCard.className = 'wallpaper-upload-card';

    const backupActions = document.createElement('div');
    backupActions.className = 'wallpaper-upload-actions';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'btn btn-secondary btn-sm';
    exportBtn.append(createIcon('download', 'icon'), document.createTextNode('Export Backup'));
    exportBtn.addEventListener('click', async () => {
      exportBtn.disabled = true;
      try {
        await exportBackup(getState());
        showToast('Backup exported');
      } catch (err) {
        showToast(err?.message || 'Could not export backup', 4800);
      } finally {
        exportBtn.disabled = false;
      }
    });

    const importFileInput = document.createElement('input');
    importFileInput.type = 'file';
    importFileInput.accept = 'application/json,.json,.html,.htm,.txt';
    importFileInput.className = 'visually-hidden';

    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'btn btn-secondary btn-sm';
    importBtn.append(createIcon('upload', 'icon'), document.createTextNode('Import Backup / Links'));
    importBtn.addEventListener('click', () => importFileInput.click());

    importFileInput.addEventListener('change', async () => {
      const file = importFileInput.files?.[0];
      importFileInput.value = '';
      if (!file) return;
      try {
        const parsed = await parseImportFile(file);
        if (parsed.kind === 'zykrave-backup') {
          const restored = await applyZykraveBackup(parsed);
          await onBackupRestored?.(restored);
          renderDrawerContents();
          showToast('Zykrave Home backup restored');
        } else {
          close();
          onExternalImport?.(parsed);
        }
      } catch (err) {
        showToast(err?.message || 'Failed to import file', 4800);
      }
    });

    const backupNote = document.createElement('span');
    backupNote.className = 'wallpaper-meta';
    backupNote.textContent = 'Supports Zykrave Home JSON, browser HTML bookmarks, Firefox/Chrome JSON, nightTab, Bonjourr, Tabliss, Speed Dial, OneTab, and generic JSON link exports.';

    backupActions.append(exportBtn, importBtn, importFileInput);
    backupCard.append(backupActions, backupNote);
    backupSection.append(backupHeading, backupCard);

    // 8. Search Bar & Suggestions section
    const searchSection = document.createElement('section');
    searchSection.className = 'drawer-section';
    const searchHeading = document.createElement('h3');
    searchHeading.className = 'drawer-section-title';
    searchHeading.textContent = 'Search Bar & Suggestions';

    const sState = state.search || { hidden: false, suggestionsEnabled: true, webSuggestionsEnabled: true };

    function makeSearchToggle(label, checked, onToggle) {
      const row = document.createElement('label');
      row.className = 'switch-row compact';
      const span = document.createElement('span');
      span.className = 'switch-title';
      span.textContent = label;
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'switch-input';
      input.checked = Boolean(checked);
      input.addEventListener('change', () => onToggle(input.checked));
      row.append(span, input);
      return row;
    }

    const showSearchToggle = makeSearchToggle('Show search bar', !sState.hidden, async (visible) => {
      await updateState((draft) => {
        draft.search.hidden = !visible;
      });
      onSearchChanged?.();
      renderDrawerContents();
    });

    const suggestionsToggle = makeSearchToggle(
      'Show suggestions dropdown (pins, categories, bookmarks)',
      sState.suggestionsEnabled !== false,
      async (enabled) => {
        await updateState((draft) => {
          draft.search.suggestionsEnabled = enabled;
        });
        onSearchChanged?.();
      }
    );

    const webSugToggle = makeSearchToggle(
      'Include live web autocomplete suggestions',
      sState.webSuggestionsEnabled !== false,
      async (enabled) => {
        if (enabled) {
          const allowed = await hasOnlineHostPermission();
          if (!allowed) {
            const granted = await requestOnlineHostPermission();
            if (!granted) {
              showToast('Host permission is needed for live web suggestions.', 3600);
              renderDrawerContents();
              return;
            }
          }
        }
        await updateState((draft) => {
          draft.search.webSuggestionsEnabled = enabled;
        });
        onSearchChanged?.({ refreshPerm: true });
      }
    );

    const searchHint = document.createElement('p');
    searchHint.className = 'wallpaper-meta';
    searchHint.textContent = 'Hide the search bar for a cleaner look, or press your Focus Search shortcut to jump straight to typing.';

    searchSection.append(searchHeading, showSearchToggle, suggestionsToggle, webSugToggle, searchHint);

    // 9. Keyboard Shortcuts section
    const shortcutsSection = document.createElement('section');
    shortcutsSection.className = 'drawer-section';
    const shortcutsHeading = document.createElement('h3');
    shortcutsHeading.className = 'drawer-section-title';
    shortcutsHeading.textContent = 'Keyboard Shortcuts';

    const scDefaults = getDefaultShortcuts();
    const scState = { ...scDefaults, ...(state.shortcuts || {}) };

    function formatKeyEventCombo(e) {
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
      const parts = [];
      if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');

      let keyName = e.key;
      if (keyName === ' ') keyName = 'Space';
      else if (keyName.length === 1) keyName = keyName.toUpperCase();
      parts.push(keyName);
      return parts.join('+');
    }

    const shortcutDefs = [
      { id: 'quickSearch', label: 'Quick pin search' },
      { id: 'focusSearch', label: 'Focus search bar' },
      { id: 'openSettings', label: 'Open / close Customize' },
      { id: 'newPin', label: 'Add new pin' },
      { id: 'newCategory', label: 'Create new category' },
      { id: 'toggleTheme', label: 'Toggle light / dark theme' },
      { id: 'toggleSearchBar', label: 'Show / hide search bar' }
    ];

    const scList = document.createElement('div');
    scList.className = 'shortcut-list';

    shortcutDefs.forEach(({ id, label }) => {
      const row = document.createElement('div');
      row.className = 'shortcut-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'shortcut-label';
      nameEl.textContent = label;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shortcut-record-btn';
      btn.textContent = scState[id] || 'None';
      btn.title = 'Click and press a new key combination (Backspace to clear)';

      let listening = false;
      const stopListening = () => {
        listening = false;
        btn.classList.remove('is-recording');
        btn.textContent = getState().shortcuts?.[id] || 'None';
        document.removeEventListener('keydown', onKeyCapture, true);
      };

      const onKeyCapture = async (e) => {
        if (!listening) return;
        e.preventDefault();
        e.stopPropagation();

        if (e.key === 'Escape') {
          stopListening();
          return;
        }
        if (e.key === 'Backspace' || e.key === 'Delete') {
          listening = false;
          document.removeEventListener('keydown', onKeyCapture, true);
          await updateState((draft) => {
            draft.shortcuts = { ...scDefaults, ...(draft.shortcuts || {}), [id]: '' };
          });
          btn.classList.remove('is-recording');
          btn.textContent = 'None';
          showToast(`${label} shortcut cleared`);
          return;
        }

        const combo = formatKeyEventCombo(e);
        if (!combo) return;

        listening = false;
        document.removeEventListener('keydown', onKeyCapture, true);
        await updateState((draft) => {
          draft.shortcuts = { ...scDefaults, ...(draft.shortcuts || {}), [id]: combo };
        });
        btn.classList.remove('is-recording');
        btn.textContent = combo;
        showToast(`${label}: ${combo}`);
      };

      btn.addEventListener('click', () => {
        if (listening) {
          stopListening();
          return;
        }
        listening = true;
        btn.classList.add('is-recording');
        btn.textContent = 'Press keys...';
        document.addEventListener('keydown', onKeyCapture, true);
      });

      btn.addEventListener('blur', () => {
        if (listening) stopListening();
      });

      row.append(nameEl, btn);
      scList.appendChild(row);
    });

    // Number 1-9 modifiers for Pins & Categories
    function makeModifierSelect(label, key, value) {
      const row = document.createElement('div');
      row.className = 'shortcut-row';
      const nameEl = document.createElement('label');
      nameEl.className = 'shortcut-label';
      nameEl.htmlFor = `sc-mod-${key}`;
      nameEl.textContent = label;

      const select = document.createElement('select');
      select.id = `sc-mod-${key}`;
      select.className = 'field-select shortcut-mod-select';
      [
        { v: 'none', t: '1–9 (no modifier)' },
        { v: 'shift', t: 'Shift + 1–9' },
        { v: 'alt', t: 'Alt + 1–9' },
        { v: 'ctrl', t: 'Ctrl + 1–9' },
        { v: 'off', t: 'Disabled' }
      ].forEach(({ v, t }) => {
        const opt = document.createElement('option');
        opt.value = v;
        opt.textContent = t;
        select.appendChild(opt);
      });
      select.value = value;
      select.addEventListener('change', async () => {
        await updateState((draft) => {
          draft.shortcuts = { ...scDefaults, ...(draft.shortcuts || {}), [key]: select.value };
        });
        showToast(`${label} updated`);
      });

      row.append(nameEl, select);
      return row;
    }

    const pinModRow = makeModifierSelect('Open pinned site 1–9', 'pinModifier', scState.pinModifier);
    const catModRow = makeModifierSelect('Switch category 1–9', 'categoryModifier', scState.categoryModifier);

    const resetScBtn = document.createElement('button');
    resetScBtn.type = 'button';
    resetScBtn.className = 'btn btn-secondary btn-sm';
    resetScBtn.textContent = 'Reset Shortcuts to Default';
    resetScBtn.addEventListener('click', async () => {
      await updateState((draft) => {
        draft.shortcuts = getDefaultShortcuts();
      });
      renderDrawerContents();
      showToast('Shortcuts reset to defaults');
    });

    shortcutsSection.append(shortcutsHeading, scList, pinModRow, catModRow, resetScBtn);

    function buildAccordionCard({ id, icon, title: cardTitle, summary, sections }) {
      const expanded = openSections.has(id);
      const card = document.createElement('div');
      card.className = `accordion-card${expanded ? ' is-open' : ''}`;

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'accordion-trigger';
      trigger.setAttribute('aria-expanded', expanded ? 'true' : 'false');

      const iconWrap = document.createElement('span');
      iconWrap.className = 'accordion-icon';
      iconWrap.appendChild(createIcon(icon, 'icon'));

      const titleGroup = document.createElement('span');
      titleGroup.className = 'accordion-title-group';

      const titleEl = document.createElement('span');
      titleEl.className = 'accordion-title';
      titleEl.textContent = cardTitle;

      const summaryEl = document.createElement('span');
      summaryEl.className = 'accordion-summary';
      summaryEl.textContent = summary;

      titleGroup.append(titleEl, summaryEl);

      const chevron = document.createElement('span');
      chevron.className = 'accordion-chevron';
      chevron.appendChild(createIcon('chevron-down', 'icon'));

      trigger.append(iconWrap, titleGroup, chevron);

      const collapse = document.createElement('div');
      collapse.className = 'accordion-collapse';

      const inner = document.createElement('div');
      inner.className = 'accordion-inner';

      const content = document.createElement('div');
      content.className = 'accordion-content';
      content.append(...sections);

      inner.appendChild(content);
      collapse.appendChild(inner);
      card.append(trigger, collapse);

      trigger.addEventListener('click', () => {
        const nextOpen = !openSections.has(id);
        openSections.clear();

        for (const otherCard of body.querySelectorAll('.accordion-card.is-open')) {
          if (otherCard !== card) {
            otherCard.classList.remove('is-open');
            const otherTrigger = otherCard.querySelector('.accordion-trigger');
            if (otherTrigger) {
              otherTrigger.setAttribute('aria-expanded', 'false');
            }
          }
        }

        if (nextOpen) {
          openSections.add(id);
        }
        card.classList.toggle('is-open', nextOpen);
        trigger.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      });

      return card;
    }

    const activePresetName = THEME_PRESETS[state.theme.preset]?.name || 'Custom';
    const activeFontName =
      FONT_OPTIONS.find((f) => f.id === (state.theme.fontFamily || 'manrope'))?.name || 'Manrope';
    const wpSummary = wp.playlist?.enabled
      ? `Playlist (${wp.playlist.items?.length || 0})`
      : wp.type === 'none'
        ? 'None'
        : wp.type === 'svg'
          ? 'Animated SVG'
          : wp.type.charAt(0).toUpperCase() + wp.type.slice(1);
    const clockSummary =
      state.widgets?.showClock === false
        ? 'Clock hidden'
        : `${(state.widgets?.clockStyle || 'minimal').replace(/^./, (c) => c.toUpperCase())} · ${state.widgets?.clockAnimation || 'calm'}`;
    const layoutSummary = `${lState.columns || 5} cols · ${lState.spacing || 'comfortable'}`;

    body.append(
      buildAccordionCard({
        id: 'appearance',
        icon: 'palette',
        title: 'Theme & Colors',
        summary: `${activePresetName} · ${resolved === 'dark' ? 'Dark' : 'Light'}`,
        sections: [modeSection, presetSection, colorsSection, browserSection]
      }),
      buildAccordionCard({
        id: 'typography',
        icon: 'pen-line',
        title: 'Font Style',
        summary: activeFontName,
        sections: [fontSection]
      }),
      buildAccordionCard({
        id: 'wallpaper',
        icon: 'image',
        title: 'Wallpaper & Playlist',
        summary: wpSummary,
        sections: [wallpaperSection]
      }),
      buildAccordionCard({
        id: 'widgets',
        icon: 'sparkles',
        title: 'Workspace & Clock',
        summary: clockSummary,
        sections: [widgetsSection]
      }),
      buildAccordionCard({
        id: 'layout',
        icon: 'sliders',
        title: 'Layout & Categories',
        summary: layoutSummary,
        sections: [layoutSection]
      }),
      buildAccordionCard({
        id: 'icons',
        icon: 'globe',
        title: 'Site Icons',
        summary: state.icons?.autoFetchOnline === true ? 'Online fetch on' : 'Offline only',
        sections: [iconsSection]
      }),
      buildAccordionCard({
        id: 'search',
        icon: 'search',
        title: 'Search & Suggestions',
        summary: sState.hidden ? 'Search bar hidden' : sState.suggestionsEnabled !== false ? 'All suggestions on' : 'Suggestions off',
        sections: [searchSection]
      }),
      buildAccordionCard({
        id: 'shortcuts',
        icon: 'sparkles',
        title: 'Keyboard Shortcuts',
        summary: 'Click any key to rebind',
        sections: [shortcutsSection]
      }),
      buildAccordionCard({
        id: 'backup',
        icon: 'download',
        title: 'Backup & Restore',
        summary: 'Zykrave, HTML & extensions',
        sections: [backupSection]
      })
    );
    panel.append(header, body);
    backdrop.appendChild(panel);
    drawerHostEl.appendChild(backdrop);

    panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const focusable = Array.from(
        panel.querySelectorAll(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });

    body.scrollTop = savedScrollTop;
    window.requestAnimationFrame(() => {
      body.scrollTop = savedScrollTop;
    });

    if (isInitialOpen) {
      closeBtn.focus({ preventScroll: true });
    } else if (focusedControlIdx >= 0) {
      const nextControls = Array.from(drawerHostEl.querySelectorAll('button, input, select'));
      const targetEl = nextControls[focusedControlIdx];
      if (targetEl && typeof targetEl.focus === 'function') {
        targetEl.focus({ preventScroll: true });
      }
    }
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    lastFocused = document.activeElement;
    drawerHostEl.hidden = false;
    renderDrawerContents({ isInitialOpen: true });
  }

  openBtnEl.addEventListener('click', () => {
    if (isOpen) {
      close();
    } else {
      open();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) {
      const modalHost = document.getElementById('modal-host');
      if (modalHost && !modalHost.hidden) return;
      e.preventDefault();
      close();
    }
  });

  return {
    open,
    close,
    refresh: renderDrawerContents
  };
}
