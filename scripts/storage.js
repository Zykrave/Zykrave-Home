export const CREAM_INK_LIGHT = {
  background: '#F2EBDD',
  surface: '#F9F4EA',
  card: '#FBF8F1',
  text: '#14110E',
  muted: '#544C42',
  border: '#CFC3AE',
  accent: '#233ED9'
};

export const CREAM_INK_DARK = {
  background: '#171512',
  surface: '#211E19',
  card: '#2A2620',
  text: '#F7F2E8',
  muted: '#C2B8A8',
  border: '#443E35',
  accent: '#8EA2FF'
};

export const STORAGE_KEY = 'zykraveHomeState';

export function getDefaultShortcuts() {
  return {
    quickSearch: 'Ctrl+K',
    focusSearch: '/',
    openSettings: 'Ctrl+,',
    newPin: 'Alt+N',
    newCategory: 'Alt+C',
    toggleTheme: 'Alt+T',
    toggleSearchBar: 'Alt+S',
    pinModifier: 'none',
    categoryModifier: 'shift'
  };
}

export function createId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getDefaultState() {
  return {
    schemaVersion: 1,
    brandName: 'Zykrave Home',
    search: {
      engineName: null,
      hidden: false,
      suggestionsEnabled: true,
      webSuggestionsEnabled: true
    },
    shortcuts: getDefaultShortcuts(),
    categories: [
      {
        id: 'cat_quick',
        name: 'Quick Access',
        pins: [
          {
            id: 'pin_mdn',
            name: 'MDN Web Docs',
            url: 'https://developer.mozilla.org/',
            iconType: 'auto',
            iconKey: null
          },
          {
            id: 'pin_wiki',
            name: 'Wikipedia',
            url: 'https://www.wikipedia.org/',
            iconType: 'auto',
            iconKey: null
          },
          {
            id: 'pin_mozilla',
            name: 'Firefox Support',
            url: 'https://support.mozilla.org/',
            iconType: 'auto',
            iconKey: null
          }
        ]
      }
    ],
    theme: {
      mode: 'auto',
      preset: 'cream-ink',
      fontFamily: 'manrope',
      colors: {
        light: { ...CREAM_INK_LIGHT },
        dark: { ...CREAM_INK_DARK }
      },
      browserThemeEnabled: false
    },
    wallpaper: {
      type: 'none',
      color: '#F2EBDD',
      gradient: {
        kind: 'linear',
        angle: 135,
        stops: ['#F2EBDD', '#C5CEFA']
      },
      svgPreset: 'ink-waves',
      svgColor: '',
      mediaId: null,
      mimeType: null,
      dim: 0,
      blur: 0,
      playlist: {
        enabled: false,
        frequency: 'newtab',
        currentIndex: 0,
        lastRotatedDate: null,
        items: []
      }
    },
    widgets: {
      showClock: true,
      showDate: true,
      showGreeting: true,
      use24Hour: false,
      showSeconds: false,
      clockStyle: 'minimal',
      clockAnimation: 'calm',
      userName: ''
    },
    layout: {
      pinStyle: 'compact',
      iconSize: 'md',
      columns: 5,
      spacing: 'comfortable',
      pinGap: 18,
      centerVertically: false
    },
    icons: {
      autoFetchOnline: false
    }
  };
}

function mergeWithDefaults(saved) {
  const defaults = getDefaultState();
  if (!saved || typeof saved !== 'object') {
    return defaults;
  }

  return {
    schemaVersion: 1,
    brandName: typeof saved.brandName === 'string' && saved.brandName.trim()
      ? saved.brandName.trim()
      : defaults.brandName,
    search: {
      ...defaults.search,
      ...(saved.search || {})
    },
    shortcuts: {
      ...defaults.shortcuts,
      ...(saved.shortcuts || {})
    },
    categories: Array.isArray(saved.categories) ? saved.categories : defaults.categories,
    theme: {
      ...defaults.theme,
      ...(saved.theme || {}),
      colors: {
        light: { ...defaults.theme.colors.light, ...(saved.theme?.colors?.light || {}) },
        dark: { ...defaults.theme.colors.dark, ...(saved.theme?.colors?.dark || {}) }
      }
    },
    wallpaper: {
      ...defaults.wallpaper,
      ...(saved.wallpaper || {}),
      gradient: {
        ...defaults.wallpaper.gradient,
        ...(saved.wallpaper?.gradient || {}),
        stops: Array.isArray(saved.wallpaper?.gradient?.stops) && saved.wallpaper.gradient.stops.length >= 2
          ? saved.wallpaper.gradient.stops
          : [...defaults.wallpaper.gradient.stops]
      },
      playlist: {
        ...defaults.wallpaper.playlist,
        ...(saved.wallpaper?.playlist || {}),
        items: Array.isArray(saved.wallpaper?.playlist?.items)
          ? saved.wallpaper.playlist.items
          : []
      }
    },
    widgets: {
      ...defaults.widgets,
      ...(saved.widgets || {})
    },
    layout: {
      ...defaults.layout,
      ...(saved.layout || {})
    },
    icons: {
      ...defaults.icons,
      ...(saved.icons || {})
    }
  };
}

export async function loadState() {
  const result = await browser.storage.local.get(STORAGE_KEY);
  return mergeWithDefaults(result[STORAGE_KEY]);
}

export async function saveState(state) {
  await browser.storage.local.set({ [STORAGE_KEY]: state });
  return state;
}
