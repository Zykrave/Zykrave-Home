const SVG_NS = 'http://www.w3.org/2000/svg';

const BUNDLED_SITES = [
  {
    hosts: ['github.com', 'gist.github.com'],
    color: '#24292F',
    darkColor: '#F0F6FC',
    shapes: [
      {
        tag: 'path',
        d: 'M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4'
      },
      { tag: 'path', d: 'M9 18c-4.51 2-5-2-7-2' }
    ]
  },
  {
    hosts: ['gitlab.com'],
    color: '#E24329',
    shapes: [
      { tag: 'path', d: 'm22 13.29-3.33-10a.42.42 0 0 0-.14-.18.38.38 0 0 0-.22-.11.39.39 0 0 0-.23.07.42.42 0 0 0-.14.18l-2.26 6.67H8.32L6.1 3.26a.42.42 0 0 0-.1-.18.38.38 0 0 0-.26-.08.39.39 0 0 0-.23.07.42.42 0 0 0-.14.18L2 13.29a.74.74 0 0 0 .27.83L12 21l9.69-6.88a.71.71 0 0 0 .31-.83Z' }
    ]
  },
  {
    hosts: ['youtube.com', 'youtu.be', 'music.youtube.com'],
    color: '#DC2626',
    shapes: [
      { tag: 'rect', x: '2', y: '5', width: '20', height: '14', rx: '4' },
      { tag: 'polygon', points: '10 9 16 12 10 15 10 9', fill: 'currentColor' }
    ]
  },
  {
    hosts: ['developer.mozilla.org', 'mozilla.org', 'support.mozilla.org', 'addons.mozilla.org'],
    color: '#2B47E8',
    darkColor: '#7B91FF',
    shapes: [
      { tag: 'circle', cx: '12', cy: '12', r: '9' },
      { tag: 'path', d: 'M8 15V9l4 4 4-4v6' }
    ]
  },
  {
    hosts: ['wikipedia.org'],
    color: '#3A352F',
    darkColor: '#E5DEC9',
    shapes: [
      { tag: 'path', d: 'M4 6h3M11 6h2M17 6h3' },
      { tag: 'path', d: 'M5.5 6 9 18l3-9 3 9 3.5-12' }
    ]
  },
  {
    hosts: ['reddit.com'],
    color: '#EA580C',
    shapes: [
      { tag: 'circle', cx: '12', cy: '13', r: '7' },
      { tag: 'circle', cx: '9.5', cy: '12.5', r: '1', fill: 'currentColor' },
      { tag: 'circle', cx: '14.5', cy: '12.5', r: '1', fill: 'currentColor' },
      { tag: 'path', d: 'M9.5 16c1.5 1 3.5 1 5 0' },
      { tag: 'path', d: 'm12 6 2-3 3 1' },
      { tag: 'circle', cx: '18', cy: '4.5', r: '1.2' }
    ]
  },
  {
    hosts: ['x.com', 'twitter.com'],
    color: '#18181B',
    darkColor: '#F4F4F5',
    shapes: [
      { tag: 'path', d: 'M4 4l16 16' },
      { tag: 'path', d: 'M20 4 4 20' }
    ]
  },
  {
    hosts: ['discord.com'],
    color: '#5865F2',
    shapes: [
      { tag: 'path', d: 'M8.5 7.5c2.2-.8 4.8-.8 7 0' },
      { tag: 'path', d: 'M6 17c1.8 1.4 4.1 2 6 2s4.2-.6 6-2c1.2-3 1.4-6.3.4-9.5-1.5-1.1-3-1.5-4.4-1.7l-.5 1.1' },
      { tag: 'path', d: 'M6 17C4.8 14 4.6 10.7 5.6 7.5 7.1 6.4 8.6 6 10 5.8l.5 1.1' },
      { tag: 'circle', cx: '9.5', cy: '12.5', r: '1', fill: 'currentColor' },
      { tag: 'circle', cx: '14.5', cy: '12.5', r: '1', fill: 'currentColor' }
    ]
  },
  {
    hosts: ['spotify.com', 'open.spotify.com'],
    color: '#16A34A',
    shapes: [
      { tag: 'circle', cx: '12', cy: '12', r: '9' },
      { tag: 'path', d: 'M8 10c2.8-.9 6-.7 8.5.5' },
      { tag: 'path', d: 'M8.5 13c2.3-.7 4.9-.5 7 .5' },
      { tag: 'path', d: 'M9.2 15.8c1.7-.4 3.6-.3 5.2.4' }
    ]
  },
  {
    hosts: ['twitch.tv'],
    color: '#7C3AED',
    shapes: [
      { tag: 'path', d: 'M4 3h16v11l-4 4h-4l-3 3v-3H4z' },
      { tag: 'path', d: 'M11 8v4M15 8v4' }
    ]
  },
  {
    hosts: ['notion.so', 'notion.site'],
    color: '#1F1C18',
    darkColor: '#F2EBDD',
    shapes: [
      { tag: 'rect', x: '4', y: '4', width: '16', height: '16', rx: '2' },
      { tag: 'path', d: 'M8.5 16V8l7 8V8' }
    ]
  },
  {
    hosts: ['figma.com'],
    color: '#E11D48',
    shapes: [
      { tag: 'path', d: 'M9 3h3v6H9a3 3 0 0 1 0-6Z' },
      { tag: 'path', d: 'M12 3h3a3 3 0 0 1 0 6h-3V3Z' },
      { tag: 'path', d: 'M9 9h3v6H9a3 3 0 0 1 0-6Z' },
      { tag: 'circle', cx: '14.5', cy: '12', r: '2.5' },
      { tag: 'path', d: 'M9 15h3v3a3 3 0 0 1-3-3Z' }
    ]
  },
  {
    hosts: ['chatgpt.com', 'openai.com'],
    color: '#0D9488',
    shapes: [
      { tag: 'circle', cx: '12', cy: '12', r: '8' },
      { tag: 'path', d: 'M12 4v8l6.9 4M12 12l-6.9 4' }
    ]
  },
  {
    hosts: ['claude.ai', 'anthropic.com'],
    color: '#C26D45',
    shapes: [
      { tag: 'path', d: 'M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9' }
    ]
  },
  {
    hosts: ['mail.google.com', 'gmail.com', 'proton.me', 'mail.proton.me', 'outlook.live.com'],
    color: '#2563EB',
    shapes: [
      { tag: 'rect', x: '3', y: '5', width: '18', height: '14', rx: '2' },
      { tag: 'path', d: 'm3 7 9 6 9-6' }
    ]
  },
  {
    hosts: ['drive.google.com', 'docs.google.com', 'sheets.google.com'],
    color: '#2563EB',
    shapes: [
      { tag: 'path', d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z' },
      { tag: 'path', d: 'M14 2v6h6M8 13h8M8 17h6' }
    ]
  },
  {
    hosts: ['calendar.google.com'],
    color: '#2563EB',
    shapes: [
      { tag: 'rect', x: '3', y: '4', width: '18', height: '18', rx: '2' },
      { tag: 'path', d: 'M16 2v4M8 2v4M3 10h18' }
    ]
  },
  {
    hosts: ['google.com', 'duckduckgo.com', 'startpage.com', 'kagi.com'],
    color: '#2B47E8',
    darkColor: '#7B91FF',
    shapes: [
      { tag: 'circle', cx: '11', cy: '11', r: '7' },
      { tag: 'path', d: 'm20 20-3.5-3.5' }
    ]
  },
  {
    hosts: ['stackoverflow.com', 'stackexchange.com'],
    color: '#EA580C',
    shapes: [
      { tag: 'path', d: 'M6 15v4h12v-4' },
      { tag: 'path', d: 'M9 16h6M9.3 12.5l5.9 1.2M10.4 9l5.4 2.5M12.5 5.8l4.5 3.9' }
    ]
  },
  {
    hosts: ['news.ycombinator.com'],
    color: '#EA580C',
    shapes: [
      { tag: 'rect', x: '4', y: '4', width: '16', height: '16', rx: '3' },
      { tag: 'path', d: 'm9 8 3 5 3-5M12 13v4' }
    ]
  },
  {
    hosts: ['localhost', '127.0.0.1'],
    color: '#0D9488',
    shapes: [
      { tag: 'polyline', points: '7 8 3 12 7 16' },
      { tag: 'polyline', points: '17 8 21 12 17 16' },
      { tag: 'path', d: 'm14 5-4 14' }
    ]
  }
];

export function extractHostname(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function matchBundledSite(url) {
  const host = extractHostname(url);
  if (!host) return null;

  for (const entry of BUNDLED_SITES) {
    for (const candidate of entry.hosts) {
      if (host === candidate || host.endsWith(`.${candidate}`)) {
        return entry;
      }
    }
  }
  return null;
}

export function createBundledSiteIcon(entry, isDark = false) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('pin-bundled-svg');

  const strokeColor = isDark && entry.darkColor ? entry.darkColor : entry.color;
  svg.style.color = strokeColor;

  for (const shape of entry.shapes) {
    const el = document.createElementNS(SVG_NS, shape.tag);
    for (const [k, v] of Object.entries(shape)) {
      if (k !== 'tag') {
        el.setAttribute(k, v);
      }
    }
    svg.appendChild(el);
  }

  return svg;
}
