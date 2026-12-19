import { saveState, getDefaultState, createId } from './storage.js';
import { getAllMedia, clearAllMedia, putMedia } from './db.js';

const ENCODE_CHUNK_BYTES = 3 * 512 * 1024; // 1.5 MiB
const DECODE_CHUNK_CHARS = 4 * 512 * 1024; // 2 Mi chars

function uint8ToBase64(bytes) {
  let binary = '';
  const step = 32768;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

async function appendBlobAsDataUrlJsonParts(blob, mimeType, outParts) {
  const safeMime = (mimeType || blob.type || 'application/octet-stream').replace(/[\r\n]/g, '');
  const prefix = JSON.stringify(`data:${safeMime};base64,`).slice(0, -1);
  outParts.push(prefix);

  for (let offset = 0; offset < blob.size; offset += ENCODE_CHUNK_BYTES) {
    const slice = blob.slice(offset, Math.min(offset + ENCODE_CHUNK_BYTES, blob.size));
    const buffer = await slice.arrayBuffer();
    outParts.push(uint8ToBase64(new Uint8Array(buffer)));
  }

  outParts.push('"');
}

function dataUrlToBlob(dataUrl, fallbackMime = 'application/octet-stream') {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('Backup contains an invalid media data URL.');
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Backup contains a malformed media data URL.');
  }
  const header = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const parts = header.split(';');
  const mimeType = parts[0] || fallbackMime;
  const isBase64 = parts.includes('base64');

  if (!isBase64) {
    try {
      return new Blob([decodeURIComponent(payload)], { type: mimeType });
    } catch {
      throw new Error('Backup contains corrupted encoded media.');
    }
  }

  const cleanPayload = payload.replace(/\s+/g, '');
  const chunks = [];
  try {
    for (let i = 0; i < cleanPayload.length; i += DECODE_CHUNK_CHARS) {
      const slice = cleanPayload.slice(i, i + DECODE_CHUNK_CHARS);
      const binary = atob(slice);
      const bytes = new Uint8Array(binary.length);
      for (let j = 0; j < binary.length; j += 1) {
        bytes[j] = binary.charCodeAt(j);
      }
      chunks.push(bytes);
    }
    return new Blob(chunks, { type: mimeType });
  } catch {
    throw new Error('Backup contains corrupted base64 media data.');
  }
}

export async function exportBackup(state) {
  let mediaRecords;
  try {
    mediaRecords = await getAllMedia();
  } catch {
    throw new Error('Could not read stored wallpapers and icons from IndexedDB.');
  }

  const blobParts = [
    '{"format":"zykrave-home-backup","version":1,"exportedAt":',
    JSON.stringify(new Date().toISOString()),
    ',"state":',
    JSON.stringify(state),
    ',"media":['
  ];

  let firstMedia = true;
  for (const record of mediaRecords) {
    if (!(record.blob instanceof Blob)) continue;
    if (!firstMedia) blobParts.push(',');
    firstMedia = false;

    const mimeType = record.mimeType || record.blob.type || 'application/octet-stream';
    blobParts.push(
      '{"id":',
      JSON.stringify(record.id),
      ',"name":',
      JSON.stringify(record.name || record.id),
      ',"mimeType":',
      JSON.stringify(mimeType),
      ',"dataUrl":'
    );

    try {
      await appendBlobAsDataUrlJsonParts(record.blob, mimeType, blobParts);
    } catch {
      throw new Error(
        `Could not export "${record.name || record.id}" — the file may be too large for browser memory.`
      );
    }
    blobParts.push('}');
  }

  blobParts.push(']}');

  let jsonBlob;
  let url;
  try {
    jsonBlob = new Blob(blobParts, { type: 'application/json' });
    url = URL.createObjectURL(jsonBlob);
  } catch {
    throw new Error('Backup is too large to package into a single file.');
  }

  const dateTag = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `zykrave-home-backup-${dateTag}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sanitizeRestoredState(rawState) {
  const defaults = getDefaultState();
  if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) {
    throw new Error('Backup is missing valid state configuration.');
  }

  if (rawState.categories !== undefined && !Array.isArray(rawState.categories)) {
    throw new Error('Backup contains invalid pinned categories.');
  }

  const categories = Array.isArray(rawState.categories)
    ? rawState.categories.map((cat) => {
        if (!cat || typeof cat !== 'object' || !Array.isArray(cat.pins)) {
          throw new Error('Backup contains a malformed category entry.');
        }
        return {
          ...cat,
          pins: cat.pins.filter((pin) => pin && typeof pin === 'object' && typeof pin.url === 'string')
        };
      })
    : defaults.categories;

  return {
    schemaVersion: 1,
    brandName:
      typeof rawState.brandName === 'string' && rawState.brandName.trim()
        ? rawState.brandName.trim()
        : defaults.brandName,
    search: {
      ...defaults.search,
      ...(rawState.search || {})
    },
    shortcuts: {
      ...defaults.shortcuts,
      ...(rawState.shortcuts || {})
    },
    categories,
    theme: {
      ...defaults.theme,
      ...(rawState.theme || {}),
      fontFamily: rawState.theme?.fontFamily || defaults.theme.fontFamily,
      colors: {
        light: { ...defaults.theme.colors.light, ...(rawState.theme?.colors?.light || {}) },
        dark: { ...defaults.theme.colors.dark, ...(rawState.theme?.colors?.dark || {}) }
      }
    },
    wallpaper: {
      ...defaults.wallpaper,
      ...(rawState.wallpaper || {}),
      gradient: {
        ...defaults.wallpaper.gradient,
        ...(rawState.wallpaper?.gradient || {}),
        stops:
          Array.isArray(rawState.wallpaper?.gradient?.stops) &&
          rawState.wallpaper.gradient.stops.length >= 2
            ? rawState.wallpaper.gradient.stops
            : [...defaults.wallpaper.gradient.stops]
      },
      playlist: {
        ...defaults.wallpaper.playlist,
        ...(rawState.wallpaper?.playlist || {}),
        items: Array.isArray(rawState.wallpaper?.playlist?.items)
          ? rawState.wallpaper.playlist.items.filter(
              (item) => item && typeof item === 'object' && typeof item.type === 'string'
            )
          : []
      }
    },
    widgets: {
      ...defaults.widgets,
      ...(rawState.widgets || {})
    },
    layout: {
      ...defaults.layout,
      ...(rawState.layout || {})
    },
    icons: {
      ...defaults.icons,
      ...(rawState.icons || {})
    }
  };
}

// ============================================================
// Universal Multi-Extension Importer
// ============================================================

function normalizeUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function cleanName(raw, fallbackUrl) {
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim().slice(0, 64);
  }
  try {
    return new URL(fallbackUrl).hostname.replace(/^www\./, '');
  } catch {
    return 'Site';
  }
}

function makePin(name, rawUrl) {
  const url = normalizeUrl(rawUrl);
  if (!url) return null;
  return {
    id: createId('pin'),
    name: cleanName(name, url),
    url,
    iconType: 'auto',
    iconKey: null
  };
}

function finalizeCategories(rawGroups) {
  const map = new Map();
  for (const group of rawGroups) {
    const catName = (group.name || 'Imported').trim() || 'Imported';
    const key = catName.toLowerCase();
    if (!map.has(key)) {
      map.set(key, { name: catName, pins: [], seenUrls: new Set() });
    }
    const bucket = map.get(key);
    for (const pin of group.pins || []) {
      if (!pin || !pin.url || bucket.seenUrls.has(pin.url)) continue;
      bucket.seenUrls.add(pin.url);
      bucket.pins.push(pin);
    }
  }

  return Array.from(map.values())
    .filter((b) => b.pins.length > 0)
    .map((b) => ({
      id: createId('cat'),
      name: b.name,
      pins: b.pins
    }));
}

function parseNetscapeHtmlBookmarks(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, 'text/html');
  const groups = [];

  function walkDl(dlEl, folderName) {
    const localPins = [];
    for (const child of Array.from(dlEl.children)) {
      if (child.tagName === 'DT') {
        const heading = child.querySelector(':scope > H3');
        const subDl = child.querySelector(':scope > DL');
        const link = child.querySelector(':scope > A');
        if (heading && subDl) {
          walkDl(subDl, heading.textContent.trim() || 'Bookmarks');
        } else if (link) {
          const pin = makePin(link.textContent, link.getAttribute('href'));
          if (pin) localPins.push(pin);
        }
      } else if (child.tagName === 'DL') {
        walkDl(child, folderName);
      }
    }
    if (localPins.length > 0) {
      groups.push({ name: folderName || 'Imported Bookmarks', pins: localPins });
    }
  }

  const rootDl = doc.querySelector('DL');
  if (rootDl) {
    walkDl(rootDl, 'Bookmarks');
  } else {
    // Fallback: collect all <a> tags
    const fallbackPins = Array.from(doc.querySelectorAll('a[href]'))
      .map((a) => makePin(a.textContent, a.getAttribute('href')))
      .filter(Boolean);
    if (fallbackPins.length > 0) {
      groups.push({ name: 'Imported Bookmarks', pins: fallbackPins });
    }
  }

  return { formatName: 'Browser HTML Bookmarks', categories: finalizeCategories(groups) };
}

function parsePlainTextLinks(text) {
  const lines = text.split(/\r?\n/);
  const groups = [];
  let currentName = 'Imported Links';
  let currentPins = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    // OneTab format: "https://example.com | Title"
    if (line.includes(' | ')) {
      const [maybeUrl, ...rest] = line.split(' | ');
      const pin = makePin(rest.join(' | ').trim(), maybeUrl.trim());
      if (pin) {
        currentPins.push(pin);
        continue;
      }
    }
    const directPin = makePin('', line);
    if (directPin && /^https?:\/\//i.test(line)) {
      currentPins.push(directPin);
    } else if (line.length < 60 && !line.includes('://')) {
      if (currentPins.length > 0) {
        groups.push({ name: currentName, pins: currentPins });
        currentPins = [];
      }
      currentName = line.replace(/^[#\-*]+\s*/, '');
    }
  }
  if (currentPins.length > 0) {
    groups.push({ name: currentName, pins: currentPins });
  }
  return { formatName: 'Plain Text / OneTab Links', categories: finalizeCategories(groups) };
}

function parseNightTab(data) {
  const groups = [];
  const list = Array.isArray(data.bookmark) ? data.bookmark : Array.isArray(data.bookmarks) ? data.bookmarks : [];
  for (const grp of list) {
    if (!grp || typeof grp !== 'object') continue;
    const name = grp.name?.text || grp.name || grp.title || 'nightTab';
    const items = Array.isArray(grp.items) ? grp.items : [];
    const pins = items
      .map((it) => makePin(it.display?.name?.text || it.name || it.title, it.url || it.link))
      .filter(Boolean);
    if (pins.length > 0) groups.push({ name: String(name), pins });
  }
  return finalizeCategories(groups);
}

function parseBonjourr(data) {
  const groups = [];
  const linkObj = data.links;
  if (Array.isArray(linkObj)) {
    const pins = linkObj.map((l) => makePin(l.title || l.name, l.url)).filter(Boolean);
    if (pins.length > 0) groups.push({ name: 'Bonjourr Links', pins });
  } else if (linkObj && typeof linkObj === 'object') {
    const byGroup = new Map();
    for (const val of Object.values(linkObj)) {
      if (!val || typeof val !== 'object') continue;
      if (val.url) {
        const gName = val.parent || 'Bonjourr Links';
        if (!byGroup.has(gName)) byGroup.set(gName, []);
        const pin = makePin(val.title || val.name, val.url);
        if (pin) byGroup.get(gName).push(pin);
      }
    }
    for (const [name, pins] of byGroup.entries()) {
      groups.push({ name, pins });
    }
  }
  // Newer Bonjourr linkgroups
  for (const [key, val] of Object.entries(data)) {
    if (key.startsWith('links') && val && typeof val === 'object' && val.url) {
      const pin = makePin(val.title || val.name, val.url);
      if (pin) groups.push({ name: val.parent || 'Bonjourr', pins: [pin] });
    }
  }
  return finalizeCategories(groups);
}

function parseTabliss(data) {
  const groups = [];
  for (const [key, val] of Object.entries(data)) {
    if (!val || typeof val !== 'object') continue;
    if (key.startsWith('widget/') && Array.isArray(val.links)) {
      const pins = val.links.map((l) => makePin(l.name || l.title, l.url)).filter(Boolean);
      if (pins.length > 0) groups.push({ name: val.title || 'Tabliss Quick Links', pins });
    }
  }
  return finalizeCategories(groups);
}

function parseBookmarkTree(node, folderName, groups) {
  if (!node || typeof node !== 'object') return;
  const currentName = node.title || node.name || folderName || 'Bookmarks';
  const localPins = [];
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      if (!child || typeof child !== 'object') continue;
      const url = child.uri || child.url;
      if (url && !Array.isArray(child.children)) {
        const pin = makePin(child.title || child.name, url);
        if (pin) localPins.push(pin);
      } else {
        parseBookmarkTree(child, child.title || child.name || currentName, groups);
      }
    }
  }
  if (localPins.length > 0) {
    groups.push({ name: currentName, pins: localPins });
  }
}

function parseSpeedDialOrGroups(data) {
  const groups = [];
  const rawGroups = data.groups || data.categories || data.lists || data.collections || data.folders || [];
  const rawItems = data.dials || data.links || data.sites || data.items || data.bookmarks || data.cards || [];

  const groupNameById = new Map();
  if (Array.isArray(rawGroups)) {
    for (const g of rawGroups) {
      if (!g || typeof g !== 'object') continue;
      const gId = g.id ?? g.groupId ?? g.group_id;
      const gName = g.title || g.name || g.label || 'Imported';
      if (gId !== undefined) groupNameById.set(String(gId), String(gName));
      const nested = g.dials || g.links || g.sites || g.items || g.bookmarks || g.cards || g.tabs || [];
      if (Array.isArray(nested) && nested.length > 0) {
        const pins = nested
          .map((item) => makePin(item?.title || item?.name || item?.label, item?.url || item?.href || item?.link))
          .filter(Boolean);
        if (pins.length > 0) groups.push({ name: String(gName), pins });
      }
    }
  }

  if (Array.isArray(rawItems) && rawItems.length > 0) {
    const byGroup = new Map();
    for (const item of rawItems) {
      if (!item || typeof item !== 'object') continue;
      const url = item.url || item.href || item.link || item.uri;
      const pin = makePin(item.title || item.name || item.label, url);
      if (!pin) continue;
      const gid = item.groupId ?? item.group_id ?? item.categoryId ?? item.folderId ?? item.idgroup;
      const gName =
        (gid !== undefined && groupNameById.get(String(gid))) ||
        item.group ||
        item.category ||
        item.folder ||
        'Imported Sites';
      if (!byGroup.has(gName)) byGroup.set(gName, []);
      byGroup.get(gName).push(pin);
    }
    for (const [name, pins] of byGroup.entries()) {
      groups.push({ name, pins });
    }
  }

  // Infinity New Tab `nav` shape (nested arrays)
  if (Array.isArray(data.nav)) {
    const pins = [];
    for (const page of data.nav) {
      if (!Array.isArray(page)) continue;
      for (const site of page) {
        if (site && typeof site === 'object') {
          const pin = makePin(site.name || site.title, site.url || site.href);
          if (pin) pins.push(pin);
        }
      }
    }
    if (pins.length > 0) groups.push({ name: 'Infinity New Tab', pins });
  }

  return finalizeCategories(groups);
}

function parseGenericJsonRecursive(data) {
  const groups = new Map();
  const seenUrls = new Set();

  function add(catName, title, rawUrl) {
    const pin = makePin(title, rawUrl);
    if (!pin || seenUrls.has(pin.url)) return;
    seenUrls.add(pin.url);
    const name = (catName || 'Imported Links').trim().slice(0, 48) || 'Imported Links';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(pin);
  }

  function walk(node, hintName, depth = 0) {
    if (depth > 8 || node === null || node === undefined) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, hintName, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;

    const urlCandidate = node.url || node.href || node.uri || node.link;
    if (typeof urlCandidate === 'string') {
      const lower = urlCandidate.toLowerCase();
      // Ignore asset/icon/image/wallpaper URLs when scanning generically
      if (!/\.(png|jpe?g|webp|gif|svg|woff2?|css|js|mp4|webm)(\?|$)/i.test(lower)) {
        const titleCandidate = node.title || node.name || node.label || node.text;
        const catCandidate = node.category || node.group || node.folder || hintName;
        add(typeof catCandidate === 'string' ? catCandidate : hintName, titleCandidate, urlCandidate);
      }
    }

    const nextHint =
      typeof node.title === 'string' && !urlCandidate
        ? node.title
        : typeof node.name === 'string' && !urlCandidate
          ? node.name
          : hintName;

    for (const [k, v] of Object.entries(node)) {
      if (v && typeof v === 'object') {
        const label = nextHint || (k.length < 32 && !/^(data|items|children|state|config|links)$/i.test(k) ? k : hintName);
        walk(v, label, depth + 1);
      }
    }
  }

  walk(data, 'Imported Links', 0);
  return finalizeCategories(
    Array.from(groups.entries()).map(([name, pins]) => ({ name, pins }))
  );
}

/**
 * Inspects an uploaded file (.json, .html, .htm, .txt) and returns either:
 *  - { kind: 'zykrave-backup', formatName, state, media }
 *  - { kind: 'external', formatName, categories, pinCount }
 */
export async function parseImportFile(file) {
  let text;
  try {
    text = await file.text();
  } catch {
    throw new Error('Could not read the selected file.');
  }

  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('The selected file is empty.');
  }

  // HTML bookmarks (Firefox, Chrome, Edge, Brave, Opera, Safari, Arc, Zen)
  if (
    /\.html?$/i.test(file.name) ||
    trimmed.startsWith('<!DOCTYPE NETSCAPE-Bookmark-file') ||
    /<DL>/i.test(trimmed.slice(0, 1200))
  ) {
    const res = parseNetscapeHtmlBookmarks(trimmed);
    const pinCount = res.categories.reduce((sum, c) => sum + c.pins.length, 0);
    if (pinCount === 0) throw new Error('No valid links were found in this HTML bookmarks file.');
    return { kind: 'external', ...res, pinCount };
  }

  // Try JSON
  let parsed = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    // Plain text / OneTab fallback
    if (/\.txt$/i.test(file.name) || /https?:\/\//i.test(trimmed)) {
      const res = parsePlainTextLinks(trimmed);
      const pinCount = res.categories.reduce((sum, c) => sum + c.pins.length, 0);
      if (pinCount > 0) {
        return { kind: 'external', ...res, pinCount };
      }
    }
    throw new Error('The selected file is not a valid JSON, HTML bookmarks, or link list file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Unsupported import file structure.');
  }

  // 1. Native Zykrave Home Backup
  if (parsed.format === 'zykrave-home-backup') {
    if (parsed.media !== undefined && !Array.isArray(parsed.media)) {
      throw new Error('Backup contains invalid media entries.');
    }
    const restoredState = sanitizeRestoredState(parsed.state);
    const mediaList = Array.isArray(parsed.media) ? parsed.media : [];
    const decodedMedia = [];
    for (const item of mediaList) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) {
        throw new Error('Backup contains a media entry with a missing ID.');
      }
      if (typeof item.dataUrl !== 'string') {
        throw new Error(`Backup media "${item.name || item.id}" is missing data.`);
      }
      const blob = dataUrlToBlob(item.dataUrl, item.mimeType);
      decodedMedia.push({
        id: item.id,
        blob,
        name: typeof item.name === 'string' && item.name ? item.name : item.id,
        mimeType: typeof item.mimeType === 'string' && item.mimeType ? item.mimeType : blob.type
      });
    }
    return {
      kind: 'zykrave-backup',
      formatName: 'Zykrave Home Backup',
      state: restoredState,
      media: decodedMedia
    };
  }

  // 2. Chrome / Edge / Brave Bookmarks JSON
  if (parsed.roots && typeof parsed.roots === 'object') {
    const groups = [];
    for (const root of Object.values(parsed.roots)) {
      parseBookmarkTree(root, root?.name || 'Bookmarks', groups);
    }
    const categories = finalizeCategories(groups);
    const pinCount = categories.reduce((s, c) => s + c.pins.length, 0);
    if (pinCount > 0) {
      return { kind: 'external', formatName: 'Chromium Bookmarks JSON', categories, pinCount };
    }
  }

  // 3. Firefox Bookmarks JSON
  if (Array.isArray(parsed.children) && (parsed.type === 'text/x-moz-place-container' || parsed.guid === 'root________')) {
    const groups = [];
    parseBookmarkTree(parsed, 'Firefox Bookmarks', groups);
    const categories = finalizeCategories(groups);
    const pinCount = categories.reduce((s, c) => s + c.pins.length, 0);
    if (pinCount > 0) {
      return { kind: 'external', formatName: 'Firefox Bookmarks JSON', categories, pinCount };
    }
  }

  // 4. nightTab JSON
  if (parsed.type === 'nightTab' || (Array.isArray(parsed.bookmark) && parsed.bookmark[0]?.items)) {
    const categories = parseNightTab(parsed);
    const pinCount = categories.reduce((s, c) => s + c.pins.length, 0);
    if (pinCount > 0) {
      return { kind: 'external', formatName: 'nightTab Backup', categories, pinCount };
    }
  }

  // 5. Bonjourr JSON
  if (parsed.links && (parsed.greetings || parsed.clock || parsed.worldclocks || parsed.quotes)) {
    const categories = parseBonjourr(parsed);
    const pinCount = categories.reduce((s, c) => s + c.pins.length, 0);
    if (pinCount > 0) {
      return { kind: 'external', formatName: 'Bonjourr Backup', categories, pinCount };
    }
  }

  // 6. Tabliss JSON
  if (Object.keys(parsed).some((k) => k.startsWith('widget/'))) {
    const categories = parseTabliss(parsed);
    const pinCount = categories.reduce((s, c) => s + c.pins.length, 0);
    if (pinCount > 0) {
      return { kind: 'external', formatName: 'Tabliss Backup', categories, pinCount };
    }
  }

  // 7. Speed Dial / Start.me / Raindrop / Toby / Infinity New Tab / WeTab / Momentum-style
  const structuredCats = parseSpeedDialOrGroups(parsed);
  const structuredCount = structuredCats.reduce((s, c) => s + c.pins.length, 0);
  if (structuredCount > 0) {
    return { kind: 'external', formatName: 'Extension Export (JSON)', categories: structuredCats, pinCount: structuredCount };
  }

  // 8. Generic recursive JSON extractor (catches any unknown new-tab/bookmark extension)
  const genericCats = parseGenericJsonRecursive(parsed);
  const genericCount = genericCats.reduce((s, c) => s + c.pins.length, 0);
  if (genericCount > 0) {
    return { kind: 'external', formatName: 'Generic JSON Links', categories: genericCats, pinCount: genericCount };
  }

  throw new Error('No supported links or settings were found in this file.');
}

export async function applyZykraveBackup(parsedBackup) {
  await clearAllMedia();
  for (const entry of parsedBackup.media) {
    await putMedia(entry.id, entry.blob, {
      name: entry.name,
      mimeType: entry.mimeType
    });
  }
  await saveState(parsedBackup.state);
  return parsedBackup.state;
}

export async function importBackupFile(file) {
  const parsed = await parseImportFile(file);
  if (parsed.kind === 'zykrave-backup') {
    return applyZykraveBackup(parsed);
  }
  throw new Error('Use the import preview to import external extension files.');
}
