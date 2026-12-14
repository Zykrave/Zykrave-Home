import { normalizeHex, hexToRgb } from './theme.js';

function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

function hsvToRgb(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rn = 0;
  let gn = 0;
  let bn = 0;

  if (h < 60) [rn, gn, bn] = [c, x, 0];
  else if (h < 120) [rn, gn, bn] = [x, c, 0];
  else if (h < 180) [rn, gn, bn] = [0, c, x];
  else if (h < 240) [rn, gn, bn] = [0, x, c];
  else if (h < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];

  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255)
  };
}

function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hexToHsv(hex) {
  const rgb = hexToRgb(hex) || { r: 242, g: 235, b: 221 };
  return rgbToHsv(rgb.r, rgb.g, rgb.b);
}

export function createColorWheel({ initialHex = '#2B47E8', onInput, onChange }) {
  const size = 156;
  const radius = size / 2;

  const wrapper = document.createElement('div');
  wrapper.className = 'color-wheel-wrap';

  const wheelBox = document.createElement('div');
  wheelBox.className = 'color-wheel-box';

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.className = 'color-wheel-canvas';
  canvas.setAttribute('aria-label', 'Color wheel');

  const thumb = document.createElement('span');
  thumb.className = 'color-wheel-thumb';
  wheelBox.append(canvas, thumb);

  const controls = document.createElement('div');
  controls.className = 'color-wheel-controls';

  const valLabel = document.createElement('div');
  valLabel.className = 'slider-header';
  const valTitle = document.createElement('span');
  valTitle.textContent = 'Brightness';
  const valReadout = document.createElement('span');
  valReadout.className = 'slider-value';
  valLabel.append(valTitle, valReadout);

  const valSlider = document.createElement('input');
  valSlider.type = 'range';
  valSlider.min = '5';
  valSlider.max = '100';
  valSlider.step = '1';
  valSlider.className = 'range-input';
  valSlider.setAttribute('aria-label', 'Color brightness');

  const hexRow = document.createElement('div');
  hexRow.className = 'color-wheel-hex-row';

  const swatch = document.createElement('span');
  swatch.className = 'color-wheel-swatch';

  const hexInput = document.createElement('input');
  hexInput.type = 'text';
  hexInput.maxLength = 7;
  hexInput.className = 'color-hex-input';
  hexInput.setAttribute('aria-label', 'Selected color hex');

  hexRow.append(swatch, hexInput);
  controls.append(valLabel, valSlider, hexRow);
  wrapper.append(wheelBox, controls);

  let hsv = hexToHsv(normalizeHex(initialHex) || '#2B47E8');
  if (hsv.v < 0.05) hsv.v = 0.05;

  function drawWheel() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = x - radius;
        const dy = y - radius;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const idx = (y * size + x) * 4;
        if (dist <= radius) {
          const sat = Math.min(1, dist / radius);
          let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (angle < 0) angle += 360;
          const { r, g, b } = hsvToRgb(angle, sat, hsv.v);
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = dist > radius - 1.2 ? Math.max(0, Math.round((radius - dist) * 212)) : 255;
        } else {
          data[idx + 3] = 0;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function updateThumbAndInputs() {
    const angleRad = (hsv.h * Math.PI) / 180;
    const dist = hsv.s * (radius - 4);
    const tx = radius + Math.cos(angleRad) * dist;
    const ty = radius + Math.sin(angleRad) * dist;
    thumb.style.left = `${tx}px`;
    thumb.style.top = `${ty}px`;

    const { r, g, b } = hsvToRgb(hsv.h, hsv.s, hsv.v);
    const hex = rgbToHex(r, g, b);
    swatch.style.backgroundColor = hex;
    hexInput.value = hex;
    valSlider.value = String(Math.round(hsv.v * 100));
    valReadout.textContent = `${Math.round(hsv.v * 100)}%`;
    return hex;
  }

  function pickAtPointer(clientX, clientY, commit) {
    const rect = canvas.getBoundingClientRect();
    const dx = clientX - rect.left - rect.width / 2;
    const dy = clientY - rect.top - rect.height / 2;
    const maxR = rect.width / 2;
    const dist = Math.min(maxR, Math.sqrt(dx * dx + dy * dy));
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle < 0) angle += 360;

    hsv.h = angle;
    hsv.s = Math.min(1, dist / maxR);
    const hex = updateThumbAndInputs();
    if (commit) {
      onChange?.(hex);
    } else {
      onInput?.(hex);
    }
  }

  let dragging = false;

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    pickAtPointer(e.clientX, e.clientY, false);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    pickAtPointer(e.clientX, e.clientY, false);
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    pickAtPointer(e.clientX, e.clientY, true);
  });

  valSlider.addEventListener('input', () => {
    hsv.v = Math.max(0.05, Number(valSlider.value) / 100);
    drawWheel();
    const hex = updateThumbAndInputs();
    onInput?.(hex);
  });

  valSlider.addEventListener('change', () => {
    hsv.v = Math.max(0.05, Number(valSlider.value) / 100);
    drawWheel();
    const hex = updateThumbAndInputs();
    onChange?.(hex);
  });

  hexInput.addEventListener('input', () => {
    const normalized = normalizeHex(hexInput.value);
    if (normalized) {
      hsv = hexToHsv(normalized);
      if (hsv.v < 0.05) hsv.v = 0.05;
      drawWheel();
      updateThumbAndInputs();
      onInput?.(normalized);
    }
  });

  hexInput.addEventListener('change', () => {
    const normalized = normalizeHex(hexInput.value);
    if (normalized) {
      hsv = hexToHsv(normalized);
      if (hsv.v < 0.05) hsv.v = 0.05;
      drawWheel();
      updateThumbAndInputs();
      onChange?.(normalized);
    } else {
      updateThumbAndInputs();
    }
  });

  function setHex(newHex) {
    const normalized = normalizeHex(newHex);
    if (!normalized) return;
    hsv = hexToHsv(normalized);
    if (hsv.v < 0.05) hsv.v = 0.05;
    drawWheel();
    updateThumbAndInputs();
  }

  drawWheel();
  updateThumbAndInputs();

  return {
    element: wrapper,
    setHex
  };
}
