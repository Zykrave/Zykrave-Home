import { putMedia, getMedia } from './db.js';
import { extractHostname } from './site-icons.js';

const ALL_ORIGINS = ['https://*/*', 'http://*/*'];
const failedHostsThisSession = new Set();

export function dataImageUrlToBlob(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return null;
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;

  const header = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const parts = header.split(';');
  const mimeType = parts[0] || 'image/png';
  const isBase64 = parts.includes('base64');

  try {
    if (!isBase64) {
      return new Blob([decodeURIComponent(payload)], { type: mimeType });
    }
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  } catch {
    return null;
  }
}

export function getFaviconMediaKey(url) {
  const host = extractHostname(url);
  return host ? `fav_${host}` : null;
}

export async function hasOnlineHostPermission(url = null) {
  if (!browser.permissions?.contains) return false;
  try {
    if (url) {
      const origin = new URL(url).origin;
      const single = await browser.permissions.contains({ origins: [`${origin}/*`] });
      if (single) return true;
    }
    return await browser.permissions.contains({ origins: ['https://*/*'] });
  } catch {
    return false;
  }
}

export async function requestOnlineHostPermission() {
  if (!browser.permissions?.request) return false;
  try {
    return await browser.permissions.request({ origins: ALL_ORIGINS });
  } catch {
    return false;
  }
}

export async function findOpenTabFaviconDataUrl(targetUrl) {
  const targetHost = extractHostname(targetUrl);
  if (!targetHost || !browser.tabs?.query) return null;

  try {
    const tabs = await browser.tabs.query({});
    for (const tab of tabs) {
      if (!tab.url || !tab.favIconUrl || !tab.favIconUrl.startsWith('data:image/')) continue;
      const tabHost = extractHostname(tab.url);
      if (tabHost && tabHost === targetHost) {
        return tab.favIconUrl;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function storeFaviconForUrl(url, dataUrl) {
  const key = getFaviconMediaKey(url);
  if (!key) return null;
  const blob = dataImageUrlToBlob(dataUrl);
  if (!blob) return null;

  await putMedia(key, blob, {
    name: extractHostname(url) || key,
    mimeType: blob.type
  });
  return key;
}

async function fetchWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      credentials: 'omit'
    });
  } finally {
    window.clearTimeout(timer);
  }
}

function scoreIconLink(rel, type, sizesAttr, href) {
  let score = 10;
  const lowerRel = (rel || '').toLowerCase();
  const lowerType = (type || '').toLowerCase();
  const lowerHref = (href || '').toLowerCase();

  if (lowerType.includes('svg') || lowerHref.endsWith('.svg')) {
    score += 90;
  }
  if (lowerRel.includes('apple-touch-icon')) {
    score += 65;
  } else if (lowerRel.includes('icon')) {
    score += 40;
  }

  if (sizesAttr) {
    const match = /(\d+)x(\d+)/i.exec(sizesAttr);
    if (match) {
      const dim = Math.max(Number(match[1]), Number(match[2]));
      if (dim >= 128) score += 60;
      else if (dim >= 64) score += 45;
      else if (dim >= 32) score += 25;
    }
  }
  return score;
}

function extractIconCandidatesFromHtml(htmlText, baseUrl) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, 'text/html');
  const links = Array.from(doc.querySelectorAll('link[href]'));
  const candidates = [];

  for (const link of links) {
    const rel = link.getAttribute('rel') || '';
    const lowerRel = rel.toLowerCase();
    if (!lowerRel.includes('icon')) continue;

    const rawHref = link.getAttribute('href')?.trim();
    if (!rawHref) continue;

    try {
      const resolved = rawHref.startsWith('data:image/')
        ? rawHref
        : new URL(rawHref, baseUrl).href;

      if (
        resolved.startsWith('https://') ||
        resolved.startsWith('http://') ||
        resolved.startsWith('data:image/')
      ) {
        candidates.push({
          url: resolved,
          score: scoreIconLink(rel, link.getAttribute('type'), link.getAttribute('sizes'), rawHref)
        });
      }
    } catch {
      // ignore invalid href
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.map((c) => c.url);
}

async function fetchValidImageBlob(iconUrl) {
  if (iconUrl.startsWith('data:image/')) {
    return dataImageUrlToBlob(iconUrl);
  }
  const res = await fetchWithTimeout(iconUrl, 4500);
  if (!res.ok) return null;

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const blob = await res.blob();
  if (!blob || blob.size === 0 || blob.size > 2 * 1024 * 1024) {
    return null;
  }

  const looksLikeImage =
    contentType.startsWith('image/') ||
    iconUrl.toLowerCase().includes('favicon') ||
    iconUrl.toLowerCase().endsWith('.ico');

  if (!looksLikeImage || contentType.includes('text/html')) {
    return null;
  }

  return blob;
}

export async function fetchOnlineFaviconForUrl(url, { force = false } = {}) {
  const host = extractHostname(url);
  const key = getFaviconMediaKey(url);
  if (!host || !key) return null;

  if (!force && failedHostsThisSession.has(host)) {
    return null;
  }

  const allowed = await hasOnlineHostPermission(url);
  if (!allowed) return null;

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const candidates = [];

  try {
    const pageRes = await fetchWithTimeout(parsed.href, 4500);
    if (pageRes.ok) {
      const ct = (pageRes.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        const html = await pageRes.text();
        candidates.push(...extractIconCandidatesFromHtml(html, pageRes.url || parsed.href));
      }
    }
  } catch {
    // Fall back to /favicon.ico on origin
  }

  const defaultIco = `${parsed.origin}/favicon.ico`;
  if (!candidates.includes(defaultIco)) {
    candidates.push(defaultIco);
  }

  for (const candidateUrl of candidates.slice(0, 6)) {
    try {
      const blob = await fetchValidImageBlob(candidateUrl);
      if (blob) {
        failedHostsThisSession.delete(host);
        await putMedia(key, blob, {
          name: host,
          mimeType: blob.type || 'image/x-icon'
        });
        return key;
      }
    } catch {
      // try next candidate
    }
  }

  failedHostsThisSession.add(host);
  return null;
}

export async function resolveOrCaptureFaviconKey(url, { allowOnline = false, force = false } = {}) {
  const key = getFaviconMediaKey(url);
  if (!key) return null;

  if (!force) {
    const existing = await getMedia(key);
    if (existing?.blob instanceof Blob) {
      return key;
    }
  }

  const dataUrl = await findOpenTabFaviconDataUrl(url);
  if (dataUrl) {
    return storeFaviconForUrl(url, dataUrl);
  }

  if (allowOnline) {
    return fetchOnlineFaviconForUrl(url, { force });
  }

  return null;
}
