const SVG_NS = 'http://www.w3.org/2000/svg';

export const CLOCK_STYLES = [
  { id: 'minimal', name: 'Minimal' },
  { id: 'editorial', name: 'Editorial' },
  { id: 'pill', name: 'Pill' },
  { id: 'stacked', name: 'Stacked' },
  { id: 'analog', name: 'Analog' }
];

export const CLOCK_ANIMATIONS = [
  { id: 'calm', name: 'Calm' },
  { id: 'tick', name: 'Tick' },
  { id: 'breathe', name: 'Breathe' },
  { id: 'none', name: 'Static' }
];

const ICON_SIZE_MAP = {
  sm: '40px',
  md: '52px',
  lg: '64px'
};

const SPACING_MAP = {
  compact: {
    pinGap: '10px',
    sectionGap: '20px',
    cardPadY: '12px',
    sectionPad: '16px'
  },
  comfortable: {
    pinGap: '16px',
    sectionGap: '32px',
    cardPadY: '16px',
    sectionPad: '22px'
  },
  airy: {
    pinGap: '22px',
    sectionGap: '44px',
    cardPadY: '20px',
    sectionPad: '28px'
  }
};

export function applyLayout(layoutState) {
  const layout = layoutState || {};
  const root = document.documentElement;
  const iconSize = ICON_SIZE_MAP[layout.iconSize] || ICON_SIZE_MAP.md;
  const cols = Math.max(3, Math.min(8, Number(layout.columns) || 5));
  const spacing = SPACING_MAP[layout.spacing] || SPACING_MAP.comfortable;
  const rawGap = Number(layout.pinGap);
  const pinGap = Number.isFinite(rawGap) ? `${Math.max(4, Math.min(56, rawGap))}px` : spacing.pinGap;

  root.style.setProperty('--pin-icon-size', iconSize);
  root.style.setProperty('--pin-cols', String(cols));
  root.style.setProperty('--pin-gap', pinGap);
  root.style.setProperty('--section-gap', spacing.sectionGap);
  root.style.setProperty('--card-pad-y', spacing.cardPadY);
  root.style.setProperty('--section-pad', spacing.sectionPad);
  document.body.classList.toggle('center-vertical', Boolean(layout.centerVertically));
  document.body.classList.toggle('pin-style-compact', (layout.pinStyle || 'compact') !== 'card');
}

function getGreetingPhrase(hour) {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 22) return 'Good evening';
  return 'Good night';
}

function createAnalogClockDom(showSeconds) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.setAttribute('class', 'clock-analog-svg');
  svg.setAttribute('aria-hidden', 'true');

  const face = document.createElementNS(SVG_NS, 'circle');
  face.setAttribute('cx', '60');
  face.setAttribute('cy', '60');
  face.setAttribute('r', '54');
  face.setAttribute('class', 'clock-analog-face');
  svg.appendChild(face);

  for (let i = 0; i < 12; i += 1) {
    const angle = (i * 30 * Math.PI) / 180;
    const isMajor = i % 3 === 0;
    const r1 = isMajor ? 43 : 46;
    const r2 = 50;
    const tick = document.createElementNS(SVG_NS, 'line');
    tick.setAttribute('x1', String(60 + Math.sin(angle) * r1));
    tick.setAttribute('y1', String(60 - Math.cos(angle) * r1));
    tick.setAttribute('x2', String(60 + Math.sin(angle) * r2));
    tick.setAttribute('y2', String(60 - Math.cos(angle) * r2));
    tick.setAttribute('class', isMajor ? 'clock-analog-tick major' : 'clock-analog-tick');
    svg.appendChild(tick);
  }

  const hourHand = document.createElementNS(SVG_NS, 'line');
  hourHand.setAttribute('x1', '60');
  hourHand.setAttribute('y1', '60');
  hourHand.setAttribute('x2', '60');
  hourHand.setAttribute('y2', '32');
  hourHand.setAttribute('class', 'clock-hand clock-hand-hour');

  const minHand = document.createElementNS(SVG_NS, 'line');
  minHand.setAttribute('x1', '60');
  minHand.setAttribute('y1', '60');
  minHand.setAttribute('x2', '60');
  minHand.setAttribute('y2', '20');
  minHand.setAttribute('class', 'clock-hand clock-hand-min');

  const secHand = document.createElementNS(SVG_NS, 'line');
  secHand.setAttribute('x1', '60');
  secHand.setAttribute('y1', '66');
  secHand.setAttribute('x2', '60');
  secHand.setAttribute('y2', '16');
  secHand.setAttribute('class', 'clock-hand clock-hand-sec');
  secHand.style.display = showSeconds ? '' : 'none';

  const pivot = document.createElementNS(SVG_NS, 'circle');
  pivot.setAttribute('cx', '60');
  pivot.setAttribute('cy', '60');
  pivot.setAttribute('r', '3.5');
  pivot.setAttribute('class', 'clock-analog-pivot');

  svg.append(hourHand, minHand, secHand, pivot);
  return { svg, hourHand, minHand, secHand };
}

export function initWidgets({ containerEl, clockEl, dateEl, greetingEl }) {
  let currentConfig = {
    showClock: true,
    showDate: true,
    showGreeting: true,
    use24Hour: false,
    showSeconds: false,
    clockStyle: 'minimal',
    clockAnimation: 'calm',
    userName: ''
  };
  let timerId = null;
  let lastClockKey = '';
  let analogRefs = null;

  function formatTimeParts(now) {
    const rawHours = now.getHours();
    const is24 = currentConfig.use24Hour;
    const period = !is24 ? (rawHours >= 12 ? 'PM' : 'AM') : '';
    const displayHours = is24 ? rawHours : (rawHours % 12 || 12);
    const hh = String(displayHours).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return { hh, mm, ss, period };
  }

  function renderDigitalClock(now, style, anim) {
    analogRefs = null;
    const { hh, mm, ss, period } = formatTimeParts(now);
    const key = `${style}:${anim}:${hh}:${mm}:${currentConfig.showSeconds ? ss : ''}:${period}`;
    if (key === lastClockKey) return;

    const changed = lastClockKey !== '';
    lastClockKey = key;
    clockEl.textContent = '';

    if (style === 'stacked') {
      const top = document.createElement('span');
      top.className = 'clock-stacked-hour';
      top.textContent = hh;

      const bot = document.createElement('span');
      bot.className = 'clock-stacked-min';
      bot.textContent = currentConfig.showSeconds ? `${mm}:${ss}` : mm;

      clockEl.append(top, bot);
      if (period) {
        const per = document.createElement('span');
        per.className = 'clock-period';
        per.textContent = period;
        clockEl.appendChild(per);
      }
    } else {
      const hourSpan = document.createElement('span');
      hourSpan.className = 'clock-segment';
      hourSpan.textContent = hh;

      const colon1 = document.createElement('span');
      colon1.className = 'clock-colon';
      colon1.textContent = ':';

      const minSpan = document.createElement('span');
      minSpan.className = 'clock-segment';
      minSpan.textContent = mm;

      clockEl.append(hourSpan, colon1, minSpan);

      if (currentConfig.showSeconds) {
        const colon2 = document.createElement('span');
        colon2.className = 'clock-colon';
        colon2.textContent = ':';

        const secSpan = document.createElement('span');
        secSpan.className = 'clock-segment clock-seconds';
        secSpan.textContent = ss;
        clockEl.append(colon2, secSpan);
      }

      if (period) {
        const per = document.createElement('span');
        per.className = 'clock-period';
        per.textContent = period;
        clockEl.appendChild(per);
      }
    }

    if (changed && anim === 'tick') {
      clockEl.classList.remove('is-ticking');
      void clockEl.offsetWidth;
      clockEl.classList.add('is-ticking');
    }
  }

  function renderAnalogClock(now) {
    const showSec = currentConfig.showSeconds;
    if (!analogRefs || clockEl.dataset.renderedStyle !== 'analog') {
      clockEl.textContent = '';
      analogRefs = createAnalogClockDom(showSec);
      clockEl.appendChild(analogRefs.svg);
      clockEl.dataset.renderedStyle = 'analog';
      lastClockKey = '';
    }
    analogRefs.secHand.style.display = showSec ? '' : 'none';

    const sec = now.getSeconds();
    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;

    analogRefs.hourHand.style.transform = `rotate(${hr * 30}deg)`;
    analogRefs.minHand.style.transform = `rotate(${min * 6}deg)`;
    analogRefs.secHand.style.transform = `rotate(${sec * 6}deg)`;
  }

  function renderNow() {
    const now = new Date();
    const anyVisible =
      currentConfig.showClock || currentConfig.showDate || currentConfig.showGreeting;

    containerEl.hidden = !anyVisible;
    if (!anyVisible) return;

    clockEl.hidden = !currentConfig.showClock;
    if (currentConfig.showClock) {
      const style = currentConfig.clockStyle || 'minimal';
      const anim = currentConfig.clockAnimation || 'calm';
      clockEl.dataset.clockStyle = style;
      clockEl.dataset.clockAnim = anim;
      clockEl.dateTime = now.toISOString();

      if (style === 'analog') {
        renderAnalogClock(now);
      } else {
        clockEl.dataset.renderedStyle = style;
        renderDigitalClock(now, style, anim);
      }
    }

    dateEl.hidden = !currentConfig.showDate;
    if (currentConfig.showDate) {
      const dateFmt = new Intl.DateTimeFormat(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric'
      });
      dateEl.textContent = dateFmt.format(now);
    }

    greetingEl.hidden = !currentConfig.showGreeting;
    if (currentConfig.showGreeting) {
      const phrase = getGreetingPhrase(now.getHours());
      const trimmedName = (currentConfig.userName || '').trim();
      greetingEl.textContent = trimmedName ? `${phrase}, ${trimmedName}` : phrase;
    }
  }

  function startTicker() {
    if (timerId !== null) {
      window.clearInterval(timerId);
    }
    renderNow();
    timerId = window.setInterval(renderNow, 1000);
  }

  function update(widgetsState) {
    currentConfig = {
      showClock: widgetsState?.showClock !== false,
      showDate: widgetsState?.showDate !== false,
      showGreeting: widgetsState?.showGreeting !== false,
      use24Hour: Boolean(widgetsState?.use24Hour),
      showSeconds: Boolean(widgetsState?.showSeconds),
      clockStyle: widgetsState?.clockStyle || 'minimal',
      clockAnimation: widgetsState?.clockAnimation || 'calm',
      userName: widgetsState?.userName || ''
    };
    lastClockKey = '';
    renderNow();
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      renderNow();
    }
  });

  startTicker();

  return {
    update
  };
}
