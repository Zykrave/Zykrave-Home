import { CREAM_INK_LIGHT, CREAM_INK_DARK } from './storage.js';

export const FONT_OPTIONS = [
  {
    id: 'manrope',
    name: 'Manrope',
    tag: 'Geometric Sans',
    stack: "'Manrope', system-ui, -apple-system, sans-serif"
  },
  {
    id: 'space-grotesk',
    name: 'Space Grotesk',
    tag: 'Modern Display',
    stack: "'Space Grotesk', system-ui, -apple-system, sans-serif"
  },
  {
    id: 'lora',
    name: 'Lora',
    tag: 'Editorial Serif',
    stack: "'Lora', Georgia, serif"
  },
  {
    id: 'jetbrains-mono',
    name: 'JetBrains Mono',
    tag: 'Technical Mono',
    stack: "'JetBrains Mono', ui-monospace, monospace"
  }
];

export const THEME_PRESETS = {
  'cream-ink': {
    id: 'cream-ink',
    name: 'Cream Ink',
    light: { ...CREAM_INK_LIGHT },
    dark: { ...CREAM_INK_DARK }
  },
  'sage-paper': {
    id: 'sage-paper',
    name: 'Sage Paper',
    light: {
      background: '#E8EFE6',
      surface: '#F2F6F0',
      card: '#F8FAF7',
      text: '#162019',
      muted: '#405044',
      border: '#B8C8B5',
      accent: '#236B4E'
    },
    dark: {
      background: '#121814',
      surface: '#19211C',
      card: '#212B25',
      text: '#E9F0EA',
      muted: '#B6C5BA',
      border: '#3E4F43',
      accent: '#63C79B'
    }
  },
  'warm-clay': {
    id: 'warm-clay',
    name: 'Warm Clay',
    light: {
      background: '#F4EAE2',
      surface: '#FAF3ED',
      card: '#FDF9F6',
      text: '#221712',
      muted: '#59443B',
      border: '#D1BAAF',
      accent: '#B8472A'
    },
    dark: {
      background: '#1A1412',
      surface: '#231B18',
      card: '#2C221E',
      text: '#F5EAE3',
      muted: '#CEB8AD',
      border: '#50403A',
      accent: '#EB7D60'
    }
  },
  'nordic-slate': {
    id: 'nordic-slate',
    name: 'Nordic Slate',
    light: {
      background: '#E8EDF2',
      surface: '#F2F5F8',
      card: '#F9FBFD',
      text: '#141B24',
      muted: '#414F5F',
      border: '#B8C5D4',
      accent: '#1F5FC4'
    },
    dark: {
      background: '#11151B',
      surface: '#181E27',
      card: '#202834',
      text: '#E9EEF5',
      muted: '#B6C3D4',
      border: '#3F4C5F',
      accent: '#6FA3FF'
    }
  },
  'rose-vellum': {
    id: 'rose-vellum',
    name: 'Rose Vellum',
    light: {
      background: '#F3EAEF',
      surface: '#F9F3F6',
      card: '#FDF9FB',
      text: '#23161E',
      muted: '#574350',
      border: '#CDB7C4',
      accent: '#A1316C'
    },
    dark: {
      background: '#181216',
      surface: '#21191E',
      card: '#2A2026',
      text: '#F4EBF0',
      muted: '#CAB4C2',
      border: '#3A2C34',
      accent: '#E87AB3'
    }
  },
  'amoled-dark': {
    id: 'amoled-dark',
    name: 'AMOLED Dark',
    light: {
      background: '#F4F4F6',
      surface: '#FFFFFF',
      card: '#FFFFFF',
      text: '#111111',
      muted: '#666666',
      border: '#E2E2E6',
      accent: '#2B47E8'
    },
    dark: {
      background: '#000000',
      surface: '#080808',
      card: '#111111',
      text: '#F5F5F5',
      muted: '#9A9A9A',
      border: '#202020',
      accent: '#7B91FF'
    }
  }
};

export const COLOR_FIELDS = [
  { key: 'background', label: 'Background' },
  { key: 'surface', label: 'Surface' },
  { key: 'card', label: 'Card' },
  { key: 'text', label: 'Text' },
  { key: 'muted', label: 'Muted Text' },
  { key: 'border', label: 'Border' },
  { key: 'accent', label: 'Accent' }
];

export function normalizeHex(value) {
  if (typeof value !== 'string') return null;
  let hex = value.trim();
  if (!hex.startsWith('#')) hex = `#${hex}`;
  if (/^#[0-9a-fA-F]{3}$/.test(hex)) {
    const [, r, g, b] = hex;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return hex.toUpperCase();
  }
  return null;
}

export function hexToRgb(hex) {
  const normalized = normalizeHex(hex);
  if (!normalized) return null;
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16)
  };
}

function channelLuminance(c) {
  const srgb = c / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  return (
    0.2126 * channelLuminance(rgb.r) +
    0.7152 * channelLuminance(rgb.g) +
    0.0722 * channelLuminance(rgb.b)
  );
}

export function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickReadableForeground(bgHex) {
  const whiteRatio = contrastRatio(bgHex, '#FFFFFF');
  const darkRatio = contrastRatio(bgHex, '#171512');
  return whiteRatio >= darkRatio ? '#FFFFFF' : '#171512';
}

export function clearAdaptiveWallpaperText() {
  const root = document.documentElement;
  delete root.dataset.wallTone;
  const props = [
    '--wall-text',
    '--wall-muted',
    '--wall-accent',
    '--wall-text-shadow',
    '--wall-clock-surface',
    '--wall-clock-border'
  ];
  for (const prop of props) {
    root.style.removeProperty(prop);
  }
}

export function applyAdaptiveWallpaperText(luminanceInfo, themeState) {
  if (!luminanceInfo || typeof luminanceInfo.effectiveLuminance !== 'number') {
    clearAdaptiveWallpaperText();
    return;
  }

  const root = document.documentElement;
  const lum = Math.max(0, Math.min(1, luminanceInfo.effectiveLuminance));
  const prevTone = root.dataset.wallTone;

  // Hysteresis band prevents flickering on live video frames near the midpoint
  let useLightText;
  if (prevTone === 'light-text') {
    useLightText = lum <= 0.24;
  } else if (prevTone === 'dark-text') {
    useLightText = lum < 0.16;
  } else {
    useLightText = lum < 0.19;
  }

  const { palette } = getActivePalette(themeState);
  const accentLum = relativeLuminance(palette.accent);

  if (useLightText) {
    root.dataset.wallTone = 'light-text';
    root.style.setProperty('--wall-text', '#FAF7F2');
    root.style.setProperty('--wall-muted', 'rgba(250, 247, 242, 0.84)');
    root.style.setProperty(
      '--wall-text-shadow',
      '0 2px 14px rgba(0, 0, 0, 0.52), 0 1px 3px rgba(0, 0, 0, 0.42)'
    );
    root.style.setProperty('--wall-clock-surface', 'rgba(20, 18, 15, 0.58)');
    root.style.setProperty('--wall-clock-border', 'rgba(250, 247, 242, 0.22)');

    const accentContrast = (Math.max(accentLum, lum) + 0.05) / (Math.min(accentLum, lum) + 0.05);
    const adaptiveAccent = accentLum > lum && accentContrast >= 3.2 ? palette.accent : '#9DB0FF';
    root.style.setProperty('--wall-accent', adaptiveAccent);
  } else {
    root.dataset.wallTone = 'dark-text';
    root.style.setProperty('--wall-text', '#151310');
    root.style.setProperty('--wall-muted', 'rgba(21, 19, 16, 0.8)');
    root.style.setProperty(
      '--wall-text-shadow',
      '0 2px 14px rgba(255, 255, 255, 0.58), 0 1px 3px rgba(255, 255, 255, 0.45)'
    );
    root.style.setProperty('--wall-clock-surface', 'rgba(251, 248, 241, 0.72)');
    root.style.setProperty('--wall-clock-border', 'rgba(21, 19, 16, 0.16)');

    const accentContrast = (Math.max(accentLum, lum) + 0.05) / (Math.min(accentLum, lum) + 0.05);
    const adaptiveAccent = accentLum < lum && accentContrast >= 3.2 ? palette.accent : '#1E37B8';
    root.style.setProperty('--wall-accent', adaptiveAccent);
  }
}

export function getContrastWarnings(palette) {
  const checks = [
    { fg: 'text', bg: 'background', label: 'Text on Background', min: 4.5 },
    { fg: 'text', bg: 'surface', label: 'Text on Surface', min: 4.5 },
    { fg: 'text', bg: 'card', label: 'Text on Card', min: 4.5 },
    { fg: 'muted', bg: 'background', label: 'Muted text on Background', min: 4.5 },
    { fg: 'muted', bg: 'surface', label: 'Muted text on Surface', min: 4.5 },
    { fg: 'muted', bg: 'card', label: 'Muted text on Card', min: 4.5 }
  ];

  const warnings = [];
  for (const check of checks) {
    const ratio = contrastRatio(palette[check.fg], palette[check.bg]);
    if (ratio < check.min) {
      warnings.push({
        label: check.label,
        ratio: Number(ratio.toFixed(2)),
        min: check.min
      });
    }
  }
  return warnings;
}

export function resolveThemeMode(mode) {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function getActivePalette(themeState) {
  const resolved = resolveThemeMode(themeState?.mode);
  const fallback = resolved === 'dark' ? CREAM_INK_DARK : CREAM_INK_LIGHT;
  const saved = themeState?.colors?.[resolved] || {};
  return {
    resolved,
    palette: {
      ...fallback,
      ...saved
    }
  };
}

export function applyFontFamily(fontId) {
  const match = FONT_OPTIONS.find((f) => f.id === fontId) || FONT_OPTIONS[0];
  document.documentElement.style.setProperty('--font-family', match.stack);
}

export function applyPageTheme(themeState) {
  const { resolved, palette } = getActivePalette(themeState);
  const root = document.documentElement;
  root.dataset.theme = resolved;

  applyFontFamily(themeState?.fontFamily || 'manrope');

  root.style.setProperty('--bg', palette.background);
  root.style.setProperty('--surface', palette.surface);
  root.style.setProperty('--card', palette.card);
  root.style.setProperty('--text', palette.text);
  root.style.setProperty('--muted', palette.muted);
  root.style.setProperty('--border', palette.border);
  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--accent-fg', pickReadableForeground(palette.accent));

  return { resolved, palette };
}

export function buildFirefoxThemeObject(palette) {
  const accentFg = pickReadableForeground(palette.accent);
  return {
    colors: {
      frame: palette.background,
      frame_inactive: palette.background,
      tab_background_text: palette.muted,
      tab_text: palette.text,
      tab_selected: palette.surface,
      tab_line: palette.accent,
      toolbar: palette.surface,
      toolbar_text: palette.text,
      toolbar_top_separator: palette.border,
      toolbar_bottom_separator: palette.border,
      toolbar_field: palette.card,
      toolbar_field_text: palette.text,
      toolbar_field_border: palette.border,
      toolbar_field_focus: palette.accent,
      toolbar_field_text_focus: palette.text,
      toolbar_field_highlight: palette.accent,
      toolbar_field_highlight_text: accentFg,
      icons: palette.muted,
      icons_attention: palette.accent,
      popup: palette.card,
      popup_text: palette.text,
      popup_border: palette.border,
      popup_highlight: palette.accent,
      popup_highlight_text: accentFg,
      sidebar: palette.surface,
      sidebar_text: palette.text,
      sidebar_border: palette.border,
      sidebar_highlight: palette.accent,
      sidebar_highlight_text: accentFg,
      ntp_background: palette.background,
      ntp_text: palette.text
    }
  };
}

export async function syncBrowserTheme(themeState) {
  if (!browser.theme) return;
  if (themeState?.browserThemeEnabled) {
    const { palette } = getActivePalette(themeState);
    await browser.theme.update(buildFirefoxThemeObject(palette));
  } else {
    await browser.theme.reset();
  }
}
