const SVG_NS = 'http://www.w3.org/2000/svg';

// Exact 24x24 Lucide icon geometry (lucide.dev), bundled locally with zero network requests.
const ICON_PATHS = {
  search: [
    { tag: 'circle', cx: '11', cy: '11', r: '8' },
    { tag: 'path', d: 'm21 21-4.3-4.3' }
  ],
  'arrow-right': [
    { tag: 'path', d: 'M5 12h14' },
    { tag: 'path', d: 'm12 5 7 7-7 7' }
  ],
  plus: [
    { tag: 'path', d: 'M5 12h14' },
    { tag: 'path', d: 'M12 5v14' }
  ],
  'folder-plus': [
    { tag: 'path', d: 'M12 10v6' },
    { tag: 'path', d: 'M9 13h6' },
    {
      tag: 'path',
      d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'
    }
  ],
  'pen-line': [
    { tag: 'path', d: 'M13 21h8' },
    {
      tag: 'path',
      d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z'
    }
  ],
  edit: [
    {
      tag: 'path',
      d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z'
    },
    { tag: 'path', d: 'm15 5 4 4' }
  ],
  trash: [
    { tag: 'path', d: 'M3 6h18' },
    { tag: 'path', d: 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6' },
    { tag: 'path', d: 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2' },
    { tag: 'line', x1: '10', x2: '10', y1: '11', y2: '17' },
    { tag: 'line', x1: '14', x2: '14', y1: '11', y2: '17' }
  ],
  grip: [
    { tag: 'circle', cx: '9', cy: '12', r: '1' },
    { tag: 'circle', cx: '9', cy: '5', r: '1' },
    { tag: 'circle', cx: '9', cy: '19', r: '1' },
    { tag: 'circle', cx: '15', cy: '12', r: '1' },
    { tag: 'circle', cx: '15', cy: '5', r: '1' },
    { tag: 'circle', cx: '15', cy: '19', r: '1' }
  ],
  bookmark: [
    { tag: 'path', d: 'm19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z' }
  ],
  upload: [
    { tag: 'path', d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' },
    { tag: 'polyline', points: '17 8 12 3 7 8' },
    { tag: 'line', x1: '12', x2: '12', y1: '3', y2: '15' }
  ],
  download: [
    { tag: 'path', d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' },
    { tag: 'polyline', points: '7 10 12 15 17 10' },
    { tag: 'line', x1: '12', x2: '12', y1: '15', y2: '3' }
  ],
  x: [
    { tag: 'path', d: 'M18 6 6 18' },
    { tag: 'path', d: 'm6 6 12 12' }
  ],
  'chevron-down': [
    { tag: 'path', d: 'm6 9 6 6 6-6' }
  ],
  'external-link': [
    { tag: 'path', d: 'M15 3h6v6' },
    { tag: 'path', d: 'M10 14 21 3' },
    { tag: 'path', d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }
  ],
  'arrow-left': [
    { tag: 'path', d: 'm12 19-7-7 7-7' },
    { tag: 'path', d: 'M19 12H5' }
  ],
  'arrow-up': [
    { tag: 'path', d: 'm5 12 7-7 7 7' },
    { tag: 'path', d: 'M12 19V5' }
  ],
  'arrow-down': [
    { tag: 'path', d: 'M12 5v14' },
    { tag: 'path', d: 'm19 12-7 7-7-7' }
  ],
  sun: [
    { tag: 'circle', cx: '12', cy: '12', r: '4' },
    { tag: 'path', d: 'M12 2v2' },
    { tag: 'path', d: 'M12 20v2' },
    { tag: 'path', d: 'm4.93 4.93 1.41 1.41' },
    { tag: 'path', d: 'm17.66 17.66 1.41 1.41' },
    { tag: 'path', d: 'M2 12h2' },
    { tag: 'path', d: 'M20 12h2' },
    { tag: 'path', d: 'm6.34 17.66-1.41 1.41' },
    { tag: 'path', d: 'm19.07 4.93-1.41 1.41' }
  ],
  moon: [
    { tag: 'path', d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }
  ],
  folder: [
    {
      tag: 'path',
      d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'
    }
  ],
  sliders: [
    { tag: 'line', x1: '4', x2: '4', y1: '21', y2: '14' },
    { tag: 'line', x1: '4', x2: '4', y1: '10', y2: '3' },
    { tag: 'line', x1: '12', x2: '12', y1: '21', y2: '12' },
    { tag: 'line', x1: '12', x2: '12', y1: '8', y2: '3' },
    { tag: 'line', x1: '20', x2: '20', y1: '21', y2: '16' },
    { tag: 'line', x1: '20', x2: '20', y1: '12', y2: '3' },
    { tag: 'line', x1: '2', x2: '6', y1: '14', y2: '14' },
    { tag: 'line', x1: '10', x2: '14', y1: '8', y2: '8' },
    { tag: 'line', x1: '18', x2: '22', y1: '16', y2: '16' }
  ],
  'alert-triangle': [
    {
      tag: 'path',
      d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3'
    },
    { tag: 'path', d: 'M12 9v4' },
    { tag: 'path', d: 'M12 17h.01' }
  ],
  'rotate-ccw': [
    { tag: 'path', d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' },
    { tag: 'path', d: 'M3 3v5h5' }
  ],
  image: [
    { tag: 'rect', width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2' },
    { tag: 'circle', cx: '9', cy: '9', r: '2' },
    { tag: 'path', d: 'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21' }
  ],
  sparkles: [
    {
      tag: 'path',
      d: 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z'
    },
    { tag: 'path', d: 'M20 3v4' },
    { tag: 'path', d: 'M22 5h-4' },
    { tag: 'path', d: 'M4 17v2' },
    { tag: 'path', d: 'M5 18H3' }
  ],
  palette: [
    {
      tag: 'path',
      d: 'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z'
    },
    { tag: 'circle', cx: '13.5', cy: '6.5', r: '.5', fill: 'currentColor' },
    { tag: 'circle', cx: '17.5', cy: '10.5', r: '.5', fill: 'currentColor' },
    { tag: 'circle', cx: '6.5', cy: '12.5', r: '.5', fill: 'currentColor' },
    { tag: 'circle', cx: '8.5', cy: '7.5', r: '.5', fill: 'currentColor' }
  ],
  check: [
    { tag: 'path', d: 'M20 6 9 17l-5-5' }
  ],
  globe: [
    { tag: 'circle', cx: '12', cy: '12', r: '10' },
    { tag: 'path', d: 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20' },
    { tag: 'path', d: 'M2 12h20' }
  ],
  'refresh-cw': [
    { tag: 'path', d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' },
    { tag: 'path', d: 'M21 3v5h-5' },
    { tag: 'path', d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' },
    { tag: 'path', d: 'M8 16H3v5' }
  ]
};

export function createIcon(name, className = 'icon') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  svg.dataset.icon = name;

  const shapes = ICON_PATHS[name] || [];
  for (const shape of shapes) {
    const el = document.createElementNS(SVG_NS, shape.tag);
    for (const [key, val] of Object.entries(shape)) {
      if (key !== 'tag') {
        el.setAttribute(key, val);
      }
    }
    svg.appendChild(el);
  }

  return svg;
}

export function createBrushStroke(className = 'brush-stroke') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 10');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute(
    'd',
    'M2 6.4C28 3.2 76 2.1 118 4.4C115 6.2 72 6.8 3 8.2C1.2 8.2 0.8 6.8 2 6.4Z'
  );
  path.setAttribute('fill', 'currentColor');
  svg.appendChild(path);
  return svg;
}
