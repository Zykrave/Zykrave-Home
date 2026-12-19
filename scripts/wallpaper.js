import { getMediaUrl } from './db.js';
import { relativeLuminance } from './theme.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const SVG_WALLPAPER_PRESETS = [
  // Animated (compositor-only transform/opacity, zero filters)
  { id: 'ink-waves', name: 'Ink Waves', desc: 'Flowing layered waves', mode: 'animated' },
  { id: 'floating-orbs', name: 'Orbital Rings', desc: 'Soft drifting rings', mode: 'animated' },
  { id: 'constellation', name: 'Constellation', desc: 'Delicate drifting nodes', mode: 'animated' },
  { id: 'aurora-ribbons', name: 'Silk Ribbons', desc: 'Sweeping curved arcs', mode: 'animated' },
  { id: 'topo-lines', name: 'Topography', desc: 'Undulating contour lines', mode: 'animated' },
  { id: 'soft-hex', name: 'Drift Hex', desc: 'Slow floating hex outlines', mode: 'animated' },
  { id: 'starlight', name: 'Starlight', desc: 'Calm twinkling dots', mode: 'animated' },
  { id: 'horizon-grid', name: 'Horizon Arcs', desc: 'Gliding minimal curves', mode: 'animated' },
  // Static scenes (0% idle CPU/GPU load)
  { id: 'static-blue-moon', name: 'Blue Moon Peaks', desc: 'Flat mountain & moon', mode: 'static', asset: '../assets/wallpapers/blue-moon-peaks.svg' },
  { id: 'static-midnight-ridge', name: 'Midnight Ridge', desc: 'Dark indigo mountain night', mode: 'static', asset: '../assets/wallpapers/midnight-ridge.jpg' },
  { id: 'static-winter-pines', name: 'Winter Pines', desc: 'Misty slate forest peaks', mode: 'static', asset: '../assets/wallpapers/winter-pines.jpg' },
  { id: 'static-orbital-dunes', name: 'Orbital Dunes', desc: 'Ringed planet & dunes', mode: 'static', asset: '../assets/wallpapers/orbital-dunes.svg' },
  { id: 'static-lunar-horizon', name: 'Lunar Horizon', desc: 'Crescent Earth & moon', mode: 'static', asset: '../assets/wallpapers/lunar-horizon.svg' },
  { id: 'static-eclipse-peaks', name: 'Eclipse Horizon', desc: 'Cosmic eclipse silhouette', mode: 'static', asset: '../assets/wallpapers/eclipse-peaks.svg' }
];

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function buildAnimatedSvg(presetId, tintColor) {
  const isStatic = presetId.startsWith('static-');
  const svg = svgEl('svg', {
    class: `wallpaper-el wallpaper-svg wallpaper-svg--${presetId}${isStatic ? ' wallpaper-svg--static' : ''}`,
    viewBox: '0 0 1440 900',
    preserveAspectRatio: 'xMidYMid slice',
    'shape-rendering': 'geometricPrecision',
    'aria-hidden': 'true'
  });
  svg.style.color = tintColor || 'var(--accent)';

  // --- Animated Presets ---
  if (presetId === 'ink-waves') {
    const paths = [
      {
        cls: 'svg-anim-wave-1',
        opacity: '0.12',
        d: 'M-120 620 C 200 500, 480 720, 820 590 C 1100 480, 1320 650, 1580 560 L 1580 960 L -120 960 Z'
      },
      {
        cls: 'svg-anim-wave-2',
        opacity: '0.09',
        d: 'M-120 690 C 240 600, 560 790, 900 660 C 1180 560, 1360 720, 1580 640 L 1580 960 L -120 960 Z'
      },
      {
        cls: 'svg-anim-wave-3',
        opacity: '0.16',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2',
        d: 'M-120 560 C 220 440, 520 670, 860 540 C 1140 430, 1340 590, 1580 500'
      }
    ];
    for (const p of paths) {
      svg.appendChild(
        svgEl('path', {
          fill: p.fill || 'currentColor',
          ...(p.stroke ? { stroke: p.stroke, 'stroke-width': p['stroke-width'] } : {}),
          opacity: p.opacity,
          class: p.cls,
          d: p.d
        })
      );
    }
    return svg;
  }

  if (presetId === 'floating-orbs') {
    const items = [
      { tag: 'circle', cx: '260', cy: '250', r: '180', fill: 'currentColor', opacity: '0.07', class: 'svg-anim-float-slow' },
      { tag: 'circle', cx: '260', cy: '250', r: '235', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', opacity: '0.14', class: 'svg-anim-spin-slow' },
      { tag: 'circle', cx: '1150', cy: '630', r: '220', fill: 'currentColor', opacity: '0.08', class: 'svg-anim-float-reverse' },
      { tag: 'circle', cx: '1150', cy: '630', r: '285', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-dasharray': '12 16', opacity: '0.16', class: 'svg-anim-spin-reverse' },
      { tag: 'circle', cx: '780', cy: '220', r: '95', fill: 'currentColor', opacity: '0.06', class: 'svg-anim-float-slow' }
    ];
    for (const item of items) {
      const { tag, ...attrs } = item;
      svg.appendChild(svgEl(tag, attrs));
    }
    return svg;
  }

  if (presetId === 'constellation') {
    const group1 = svgEl('g', { class: 'svg-anim-drift-1', opacity: '0.2' });
    const lines = [
      [180, 190, 420, 140], [420, 140, 690, 260], [690, 260, 980, 160],
      [980, 160, 1260, 290], [420, 140, 320, 430], [690, 260, 810, 530],
      [810, 530, 1140, 640], [320, 430, 540, 690], [540, 690, 810, 530]
    ];
    for (const [x1, y1, x2, y2] of lines) {
      group1.appendChild(svgEl('line', { x1, y1, x2, y2, stroke: 'currentColor', 'stroke-width': '1.3' }));
    }
    const pts = [
      [180, 190, 4], [420, 140, 5.5], [690, 260, 4.5], [980, 160, 5],
      [1260, 290, 4], [320, 430, 4.5], [810, 530, 5.5], [1140, 640, 4], [540, 690, 4.5]
    ];
    for (const [cx, cy, r] of pts) {
      group1.appendChild(svgEl('circle', { cx, cy, r, fill: 'currentColor' }));
    }
    const group2 = svgEl('g', { class: 'svg-anim-drift-2', opacity: '0.12' });
    for (const [cx, cy] of [[120, 760], [280, 700], [1060, 420], [1310, 520], [610, 110]]) {
      group2.appendChild(svgEl('circle', { cx, cy, r: '3.5', fill: 'currentColor' }));
    }
    svg.append(group1, group2);
    return svg;
  }

  if (presetId === 'aurora-ribbons') {
    const ribbons = [
      {
        cls: 'svg-anim-ribbon-1',
        opacity: '0.11',
        d: 'M-150 280 Q 340 80 760 320 T 1590 220 L 1590 420 Q 1120 520 720 390 T -150 470 Z'
      },
      {
        cls: 'svg-anim-ribbon-2',
        opacity: '0.08',
        d: 'M-150 520 Q 420 340 840 560 T 1590 440 L 1590 650 Q 1080 740 720 620 T -150 700 Z'
      },
      {
        cls: 'svg-anim-ribbon-1',
        opacity: '0.18',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.8',
        d: 'M-150 380 Q 340 190 760 410 T 1590 310'
      }
    ];
    for (const r of ribbons) {
      svg.appendChild(
        svgEl('path', {
          fill: r.fill || 'currentColor',
          ...(r.stroke ? { stroke: r.stroke, 'stroke-width': r['stroke-width'] } : {}),
          opacity: r.opacity,
          class: r.cls,
          d: r.d
        })
      );
    }
    return svg;
  }

  if (presetId === 'soft-hex') {
    const hexPath = (cx, cy, r) => {
      const pts = [];
      for (let i = 0; i < 6; i += 1) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
      }
      return `M${pts.join('L')}Z`;
    };
    const g1 = svgEl('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', opacity: '0.14', class: 'svg-anim-float-slow' });
    [[240, 220, 74], [375, 298, 54], [240, 380, 42]].forEach(([x, y, r]) => g1.appendChild(svgEl('path', { d: hexPath(x, y, r) })));
    const g2 = svgEl('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', opacity: '0.12', class: 'svg-anim-float-reverse' });
    [[1180, 620, 86], [1035, 540, 56], [1160, 450, 40]].forEach(([x, y, r]) => g2.appendChild(svgEl('path', { d: hexPath(x, y, r) })));
    svg.append(g1, g2);
    return svg;
  }

  if (presetId === 'starlight') {
    // Only 2 animated opacity groups = virtually zero GPU/CPU cost
    const g1 = svgEl('g', { fill: 'currentColor', class: 'svg-anim-twinkle-1' });
    const g2 = svgEl('g', { fill: 'currentColor', class: 'svg-anim-twinkle-2' });
    const stars1 = [[140, 120, 2.2], [320, 260, 1.8], [520, 90, 2.5], [760, 180, 2], [980, 110, 2.2], [1220, 220, 1.8], [1340, 430, 2.4], [190, 590, 2], [440, 740, 2.2], [890, 760, 1.9], [1160, 680, 2.5]];
    const stars2 = [[240, 410, 1.8], [410, 180, 2.2], [650, 310, 1.6], [850, 420, 2.1], [1090, 280, 1.8], [1290, 120, 2.3], [110, 760, 1.9], [620, 690, 2.2], [1030, 590, 1.7], [1360, 740, 2.1], [310, 660, 1.6]];
    stars1.forEach(([cx, cy, r]) => g1.appendChild(svgEl('circle', { cx, cy, r })));
    stars2.forEach(([cx, cy, r]) => g2.appendChild(svgEl('circle', { cx, cy, r })));
    svg.append(g1, g2);
    return svg;
  }

  if (presetId === 'horizon-grid') {
    const g = svgEl('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4', class: 'svg-anim-horizon' });
    for (let i = 0; i < 6; i += 1) {
      const y = 480 + i * 72;
      const curve = y - 90 - i * 18;
      g.appendChild(svgEl('path', { opacity: (0.18 - i * 0.02).toFixed(2), d: `M-120 ${y} Q 720 ${curve} 1560 ${y}` }));
    }
    svg.appendChild(g);
    return svg;
  }

  // --- Static Presets (0% idle CPU/GPU cost) ---
  if (presetId === 'static-dot-grid') {
    const defs = svgEl('defs');
    const pat = svgEl('pattern', { id: 'zk-dot-pat', width: '48', height: '48', patternUnits: 'userSpaceOnUse' });
    pat.appendChild(svgEl('circle', { cx: '24', cy: '24', r: '1.8', fill: 'currentColor', opacity: '0.18' }));
    defs.appendChild(pat);
    svg.append(defs, svgEl('rect', { width: '1440', height: '900', fill: 'url(#zk-dot-pat)' }));
    return svg;
  }

  if (presetId === 'static-paper-grid') {
    const defs = svgEl('defs');
    const pat = svgEl('pattern', { id: 'zk-grid-pat', width: '64', height: '64', patternUnits: 'userSpaceOnUse' });
    pat.appendChild(svgEl('path', { d: 'M 64 0 L 0 0 0 64', fill: 'none', stroke: 'currentColor', 'stroke-width': '1', opacity: '0.11' }));
    defs.appendChild(pat);
    svg.append(defs, svgEl('rect', { width: '1440', height: '900', fill: 'url(#zk-grid-pat)' }));
    return svg;
  }

  if (presetId === 'static-mountains') {
    const layers = [
      { opacity: '0.07', d: 'M0 640 L 240 480 L 490 610 L 780 410 L 1060 590 L 1280 460 L 1440 560 L 1440 900 L 0 900 Z' },
      { opacity: '0.10', d: 'M0 710 L 310 560 L 620 690 L 940 520 L 1220 650 L 1440 590 L 1440 900 L 0 900 Z' },
      { opacity: '0.14', d: 'M0 780 L 280 690 L 660 790 L 1020 670 L 1440 760 L 1440 900 L 0 900 Z' }
    ];
    layers.forEach((l) => svg.appendChild(svgEl('path', { fill: 'currentColor', opacity: l.opacity, d: l.d })));
    return svg;
  }

  if (presetId === 'static-arch') {
    const g = svgEl('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6' });
    [
      { x: 180, y: 260, w: 340, h: 680, o: '0.12' },
      { x: 550, y: 180, w: 340, h: 760, o: '0.15' },
      { x: 920, y: 310, w: 340, h: 630, o: '0.11' }
    ].forEach(({ x, y, w, h, o }) => {
      g.appendChild(svgEl('rect', { x, y, width: w, height: h, rx: w / 2, opacity: o }));
    });
    svg.appendChild(g);
    return svg;
  }

  if (presetId === 'static-sunburst') {
    const g = svgEl('g', { fill: 'currentColor', opacity: '0.07' });
    const cx = 720, cy = -120, len = 1400;
    for (let i = 0; i < 12; i += 1) {
      const a1 = ((i * 15 - 90) * Math.PI) / 180;
      const a2 = (((i * 15 + 6) - 90) * Math.PI) / 180;
      const x1 = (cx + len * Math.cos(a1)).toFixed(1);
      const y1 = (cy + len * Math.sin(a1)).toFixed(1);
      const x2 = (cx + len * Math.cos(a2)).toFixed(1);
      const y2 = (cy + len * Math.sin(a2)).toFixed(1);
      g.appendChild(svgEl('path', { d: `M${cx} ${cy} L${x1} ${y1} L${x2} ${y2} Z` }));
    }
    svg.appendChild(g);
    return svg;
  }

  if (presetId === 'static-circles') {
    const g = svgEl('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4' });
    [140, 240, 350, 470, 600, 740].forEach((r, idx) => {
      g.appendChild(svgEl('circle', { cx: '720', cy: '450', r, opacity: (0.18 - idx * 0.022).toFixed(3) }));
    });
    svg.appendChild(g);
    return svg;
  }

  // Default fallback: topo-lines
  const topoGroup = svgEl('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4' });
  const rings = [
    { opacity: '0.18', cls: 'svg-anim-topo-1', d: 'M320,450 C320,250 580,150 820,200 C1080,250 1220,420 1120,620 C1020,790 660,810 460,690 C340,620 320,540 320,450 Z' },
    { opacity: '0.14', cls: 'svg-anim-topo-2', d: 'M410,450 C410,300 610,220 800,260 C1000,300 1110,430 1030,580 C950,710 680,730 520,630 C430,570 410,510 410,450 Z' },
    { opacity: '0.11', cls: 'svg-anim-topo-1', d: 'M510,455 C510,350 650,290 790,320 C930,350 1005,445 945,545 C885,640 695,650 590,580 C525,535 510,495 510,455 Z' },
    { opacity: '0.09', cls: 'svg-anim-topo-2', d: 'M610,460 C610,395 695,360 775,378 C855,395 900,455 865,515 C830,570 720,575 660,535 C620,508 610,485 610,460 Z' }
  ];
  for (const r of rings) {
    topoGroup.appendChild(svgEl('path', { d: r.d, opacity: r.opacity, class: r.cls }));
  }
  svg.appendChild(topoGroup);
  return svg;
}

export function buildGradientCss(gradientState) {
  const g = gradientState || {};
  const kind = g.kind === 'radial' ? 'radial' : 'linear';
  const angle = Number.isFinite(Number(g.angle)) ? Number(g.angle) : 135;
  const stops = Array.isArray(g.stops) && g.stops.length >= 2
    ? g.stops
    : ['#F2EBDD', '#C5CEFA'];
  if (kind === 'radial') {
    return `radial-gradient(circle at 30% 25%, ${stops.join(', ')})`;
  }
  return `linear-gradient(${angle}deg, ${stops.join(', ')})`;
}

function getLocalDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getEffectiveWallpaper(wallpaperState) {
  const wp = wallpaperState || { type: 'none' };
  const pl = wp.playlist;
  if (!pl?.enabled || !Array.isArray(pl.items) || pl.items.length === 0) {
    return wp;
  }
  const idx = Math.max(0, Math.min(Number(pl.currentIndex) || 0, pl.items.length - 1));
  const item = pl.items[idx];
  return {
    ...wp,
    type: item.type,
    color: item.color ?? wp.color,
    gradient: item.gradient ?? wp.gradient,
    svgPreset: item.svgPreset ?? wp.svgPreset,
    svgColor: item.svgColor ?? wp.svgColor,
    mediaId: item.mediaId ?? null,
    mimeType: item.mimeType ?? null
  };
}

export function computePlaylistRotation(wallpaperState) {
  const pl = wallpaperState?.playlist;
  if (!pl?.enabled || !Array.isArray(pl.items) || pl.items.length === 0) {
    return null;
  }

  const len = pl.items.length;
  const safeIdx = Math.max(0, Math.min(Number(pl.currentIndex) || 0, len - 1));
  const todayKey = getLocalDateKey();

  if (pl.frequency === 'daily') {
    if (pl.lastRotatedDate === todayKey) {
      return null;
    }
    const nextIndex = pl.lastRotatedDate ? (safeIdx + 1) % len : safeIdx;
    return { currentIndex: nextIndex, lastRotatedDate: todayKey };
  }

  // 'newtab'
  const nextIndex = len > 1 ? (safeIdx + 1) % len : 0;
  return { currentIndex: nextIndex, lastRotatedDate: todayKey };
}

export function initWallpaper({ layerEl, mediaEl, dimEl, onLuminanceChange }) {
  let activeVideo = null;
  let standbyVideo = null;
  let videoLoopRaf = null;
  let isCrossfading = false;
  let crossfadeStart = 0;
  let crossfadeDurationMs = 500;
  let currentMediaKey = null;
  let currentType = 'none';
  let lastWallpaperState = null;
  let lastRawLuminance = null;
  let videoSampleTimer = null;
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 16;
  sampleCanvas.height = 16;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  function isReducedMotion() {
    return reducedMotionQuery.matches;
  }

  function emitLuminance(rawLum, wpState) {
    lastRawLuminance = rawLum;
    if (rawLum === null || !wpState || wpState.type === 'none') {
      onLuminanceChange?.(null);
      return;
    }
    const dim = Math.max(0, Math.min(90, Number(wpState.dim) || 0));
    const effectiveLuminance = rawLum * (1 - dim / 100);
    onLuminanceChange?.({ rawLuminance: rawLum, effectiveLuminance });
  }

  function sampleSourceLuminance(sourceEl) {
    if (!sampleCtx || !sourceEl) return null;
    try {
      sampleCtx.clearRect(0, 0, 16, 16);
      sampleCtx.drawImage(sourceEl, 0, 0, 16, 16);
      const pixels = sampleCtx.getImageData(0, 0, 16, 16).data;
      let weightedSum = 0;
      let totalWeight = 0;
      for (let y = 0; y < 16; y += 1) {
        const weight = y < 10 ? 1.5 : 1;
        for (let x = 0; x < 16; x += 1) {
          const i = (y * 16 + x) * 4;
          const r = pixels[i] / 255;
          const g = pixels[i + 1] / 255;
          const b = pixels[i + 2] / 255;
          const lr = r <= 0.03928 ? r / 12.92 : ((r + 0.055) / 1.055) ** 2.4;
          const lg = g <= 0.03928 ? g / 12.92 : ((g + 0.055) / 1.055) ** 2.4;
          const lb = b <= 0.03928 ? b / 12.92 : ((b + 0.055) / 1.055) ** 2.4;
          weightedSum += (0.2126 * lr + 0.7152 * lg + 0.0722 * lb) * weight;
          totalWeight += weight;
        }
      }
      return totalWeight > 0 ? weightedSum / totalWeight : null;
    } catch {
      return null;
    }
  }

  function stopVideoSampling() {
    if (videoSampleTimer !== null) {
      window.clearInterval(videoSampleTimer);
      videoSampleTimer = null;
    }
  }

  function stopVideoLoopMonitor() {
    if (videoLoopRaf !== null) {
      window.cancelAnimationFrame(videoLoopRaf);
      videoLoopRaf = null;
    }
    isCrossfading = false;
  }

  function startVideoSampling() {
    stopVideoSampling();
    if (!activeVideo) return;
    const sampleNow = () => {
      if (!activeVideo || activeVideo.readyState < 2) return;
      const lum = sampleSourceLuminance(activeVideo);
      if (lum !== null) {
        emitLuminance(lum, lastWallpaperState);
      }
    };
    sampleNow();
    videoSampleTimer = window.setInterval(() => {
      if (!document.hidden && activeVideo && !activeVideo.paused) {
        sampleNow();
      }
    }, 900);
  }

  function startVideoLoopMonitor() {
    stopVideoLoopMonitor();
    if (!activeVideo || !standbyVideo) return;

    const tick = (now) => {
      if (!activeVideo || !standbyVideo || document.hidden || isReducedMotion()) {
        videoLoopRaf = null;
        return;
      }

      const dur = activeVideo.duration;
      if (Number.isFinite(dur) && dur >= 1.2) {
        const fadeSec = Math.min(0.65, Math.max(0.22, dur * 0.12));
        const remaining = dur - activeVideo.currentTime;

        if (!isCrossfading && remaining <= fadeSec && remaining > 0) {
          isCrossfading = true;
          crossfadeStart = now;
          crossfadeDurationMs = Math.max(200, Math.min(fadeSec * 1000, remaining * 1000));
          try {
            standbyVideo.currentTime = 0;
          } catch {
            // ignore seek errors before metadata ready
          }
          standbyVideo.style.opacity = '0';
          standbyVideo.style.zIndex = '2';
          activeVideo.style.zIndex = '1';
          standbyVideo.play().catch(() => {});
        }

        if (isCrossfading) {
          const progress = Math.min(1, (now - crossfadeStart) / Math.max(1, crossfadeDurationMs));
          // Smoothstep easing for natural seam blending
          const eased = progress * progress * (3 - 2 * progress);
          standbyVideo.style.opacity = String(eased);
          activeVideo.style.opacity = String(1 - eased);

          if (progress >= 1 || activeVideo.ended) {
            const outgoing = activeVideo;
            const incoming = standbyVideo;
            outgoing.pause();
            try {
              outgoing.currentTime = 0;
            } catch {
              // ignore
            }
            outgoing.style.opacity = '0';
            outgoing.style.zIndex = '1';
            incoming.style.opacity = '1';
            incoming.style.zIndex = '2';

            activeVideo = incoming;
            standbyVideo = outgoing;
            isCrossfading = false;
          }
        }
      } else if (activeVideo.ended) {
        activeVideo.currentTime = 0;
        activeVideo.play().catch(() => {});
      }

      videoLoopRaf = window.requestAnimationFrame(tick);
    };

    videoLoopRaf = window.requestAnimationFrame(tick);
  }

  function syncMotionPlayback() {
    const paused = document.hidden || isReducedMotion();
    layerEl.classList.toggle('motion-paused', paused);

    if (!activeVideo) return;
    if (paused) {
      activeVideo.pause();
      if (standbyVideo) standbyVideo.pause();
      stopVideoSampling();
      stopVideoLoopMonitor();
    } else {
      activeVideo.play().catch(() => {});
      if (isCrossfading && standbyVideo) {
        standbyVideo.play().catch(() => {});
      }
      startVideoSampling();
      if (standbyVideo) {
        startVideoLoopMonitor();
      }
    }
  }

  function applyEffects(wallpaperState) {
    lastWallpaperState = wallpaperState || lastWallpaperState;
    const dim = Math.max(0, Math.min(90, Number(wallpaperState?.dim) || 0));
    const blur = Math.max(0, Math.min(30, Number(wallpaperState?.blur) || 0));

    dimEl.style.opacity = String(dim / 100);
    mediaEl.style.filter = blur > 0 ? `blur(${blur}px)` : 'none';
    mediaEl.style.transform = blur > 0 ? 'scale(1.06)' : 'scale(1)';

    if (lastRawLuminance !== null && wallpaperState?.type && wallpaperState.type !== 'none') {
      emitLuminance(lastRawLuminance, wallpaperState);
    }
  }

  function disposeVideo(videoEl) {
    if (!videoEl) return;
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
  }

  function clearMediaElement() {
    stopVideoSampling();
    stopVideoLoopMonitor();
    disposeVideo(activeVideo);
    disposeVideo(standbyVideo);
    activeVideo = null;
    standbyVideo = null;
    mediaEl.textContent = '';
    mediaEl.style.backgroundColor = '';
    mediaEl.style.backgroundImage = '';
  }

  async function render(wallpaperState) {
    const wp = wallpaperState || { type: 'none' };
    lastWallpaperState = wp;
    applyEffects(wp);
    syncMotionPlayback();

    if (wp.type === 'none') {
      currentType = 'none';
      currentMediaKey = null;
      layerEl.hidden = true;
      clearMediaElement();
      emitLuminance(null, wp);
      return;
    }

    layerEl.hidden = false;

    if (wp.type === 'solid') {
      currentType = 'solid';
      currentMediaKey = null;
      clearMediaElement();
      const solidColor = wp.color || '#F2EBDD';
      mediaEl.style.backgroundColor = solidColor;
      emitLuminance(relativeLuminance(solidColor), wp);
      return;
    }

    if (wp.type === 'gradient') {
      currentType = 'gradient';
      currentMediaKey = null;
      clearMediaElement();
      mediaEl.style.backgroundImage = buildGradientCss(wp.gradient);
      const stops = Array.isArray(wp.gradient?.stops) && wp.gradient.stops.length > 0
        ? wp.gradient.stops
        : ['#F2EBDD', '#C5CEFA'];
      const avgLum =
        stops.reduce((sum, hex) => sum + relativeLuminance(hex), 0) / stops.length;
      emitLuminance(avgLum, wp);
      return;
    }

    if (wp.type === 'svg') {
      const presetId = wp.svgPreset || 'ink-waves';
      const presetMeta = SVG_WALLPAPER_PRESETS.find((p) => p.id === presetId);
      if (presetMeta?.asset) {
        const assetKey = `asset:${presetId}`;
        if (currentType === 'svg' && currentMediaKey === assetKey && mediaEl.firstChild) {
          return;
        }
        currentType = 'svg';
        currentMediaKey = assetKey;
        clearMediaElement();
        const img = document.createElement('img');
        img.className = 'wallpaper-el wallpaper-static-scene';
        img.alt = '';
        img.decoding = 'async';
        img.src = presetMeta.asset;
        img.addEventListener(
          'load',
          () => {
            const lum = sampleSourceLuminance(img);
            if (lum !== null) emitLuminance(lum, lastWallpaperState);
          },
          { once: true }
        );
        mediaEl.appendChild(img);
        return;
      }
      const svgKey = `${presetId}:${wp.svgColor || ''}`;
      const bgHex = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#F2EBDD';
      emitLuminance(relativeLuminance(bgHex), wp);
      if (currentType === 'svg' && currentMediaKey === svgKey && mediaEl.firstChild) {
        syncMotionPlayback();
        return;
      }
      currentType = 'svg';
      currentMediaKey = svgKey;
      clearMediaElement();
      mediaEl.style.backgroundColor = 'var(--bg)';
      mediaEl.appendChild(buildAnimatedSvg(presetId, wp.svgColor));
      syncMotionPlayback();
      return;
    }

    if ((wp.type === 'image' || wp.type === 'video') && wp.mediaId) {
      if (currentType === wp.type && currentMediaKey === wp.mediaId && mediaEl.firstChild) {
        syncMotionPlayback();
        return;
      }

      currentType = wp.type;
      currentMediaKey = wp.mediaId;
      clearMediaElement();

      const mediaUrl = await getMediaUrl(wp.mediaId);
      if (!mediaUrl) {
        layerEl.hidden = true;
        emitLuminance(null, { type: 'none' });
        return;
      }

      if (wp.type === 'video') {
        const makeVideo = (isPrimary) => {
          const v = document.createElement('video');
          v.className = 'wallpaper-el wallpaper-video-el';
          v.src = mediaUrl;
          v.muted = true;
          v.playsInline = true;
          v.preload = 'auto';
          v.loop = false;
          v.style.opacity = isPrimary ? '1' : '0';
          v.style.zIndex = isPrimary ? '2' : '1';
          v.autoplay = isPrimary && !isReducedMotion() && !document.hidden;
          return v;
        };

        const videoA = makeVideo(true);
        const videoB = makeVideo(false);

        // Fallback safety if a video ends before rAF triggers
        const onEndedSafety = (endedVideo) => {
          if (endedVideo !== activeVideo) return;
          if (!isCrossfading && standbyVideo) {
            const incoming = standbyVideo;
            try { incoming.currentTime = 0; } catch {}
            incoming.style.opacity = '1';
            incoming.style.zIndex = '2';
            endedVideo.style.opacity = '0';
            endedVideo.style.zIndex = '1';
            endedVideo.pause();
            try { endedVideo.currentTime = 0; } catch {}
            activeVideo = incoming;
            standbyVideo = endedVideo;
            if (!document.hidden && !isReducedMotion()) {
              incoming.play().catch(() => {});
            }
          }
        };

        videoA.addEventListener('ended', () => onEndedSafety(videoA));
        videoB.addEventListener('ended', () => onEndedSafety(videoB));

        videoA.addEventListener(
          'loadedmetadata',
          () => {
            if (Number.isFinite(videoA.duration) && videoA.duration < 1.2) {
              // Very short clip: native loop is smoother than crossfade
              videoA.loop = true;
            }
          },
          { once: true }
        );

        videoA.addEventListener(
          'loadeddata',
          () => {
            const lum = sampleSourceLuminance(videoA);
            if (lum !== null) emitLuminance(lum, lastWallpaperState);
            syncMotionPlayback();
          },
          { once: true }
        );

        videoA.addEventListener('seeked', () => {
          if (videoA === activeVideo) {
            const lum = sampleSourceLuminance(videoA);
            if (lum !== null) emitLuminance(lum, lastWallpaperState);
          }
        });

        activeVideo = videoA;
        standbyVideo = videoB;
        mediaEl.append(videoB, videoA);
        syncMotionPlayback();
        return;
      }

      const img = document.createElement('img');
      img.className = 'wallpaper-el';
      img.alt = '';
      img.src = mediaUrl;

      img.addEventListener(
        'load',
        () => {
          const lum = sampleSourceLuminance(img);
          if (lum !== null) emitLuminance(lum, lastWallpaperState);
          if (wp.mimeType === 'image/gif' && isReducedMotion()) {
            if (!isReducedMotion() || currentMediaKey !== wp.mediaId) return;
            const canvas = document.createElement('canvas');
            canvas.className = 'wallpaper-el';
            canvas.width = img.naturalWidth || window.innerWidth;
            canvas.height = img.naturalHeight || window.innerHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              mediaEl.replaceChildren(canvas);
            }
          }
        },
        { once: true }
      );

      mediaEl.appendChild(img);
      return;
    }

    layerEl.hidden = true;
    clearMediaElement();
    emitLuminance(null, { type: 'none' });
  }

  document.addEventListener('visibilitychange', syncMotionPlayback);
  reducedMotionQuery.addEventListener('change', () => {
    if (lastWallpaperState?.mimeType === 'image/gif') {
      currentMediaKey = null;
      render(lastWallpaperState);
      return;
    }
    syncMotionPlayback();
  });

  return {
    render,
    applyEffects,
    isReducedMotion
  };
}
