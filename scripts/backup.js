import { saveState, getDefaultState } from './storage.js';
import { getAllMedia, clearAllMedia, putMedia } from './db.js';

const ENCODE_CHUNK_BYTES = 3 * 512 * 1024; // 1.5 MiB (multiple of 3 for padding-free base64 chunks)
const DECODE_CHUNK_CHARS = 4 * 512 * 1024; // 2 Mi chars (multiple of 4 for base64 decoding)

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
    if (!firstMedia) {
      blobParts.push(',');
    }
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

export async function importBackupFile(file) {
  let text;
  try {
    text = await file.text();
  } catch {
    throw new Error('Could not read the selected backup file.');
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || parsed.format !== 'zykrave-home-backup') {
    throw new Error('This file is not a Zykrave Home backup.');
  }

  if (parsed.media !== undefined && !Array.isArray(parsed.media)) {
    throw new Error('Backup contains invalid media entries.');
  }

  const restoredState = sanitizeRestoredState(parsed.state);
  const mediaList = Array.isArray(parsed.media) ? parsed.media : [];

  // Validate and decode all media BEFORE clearing or overwriting any existing data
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

  await clearAllMedia();
  for (const entry of decodedMedia) {
    await putMedia(entry.id, entry.blob, {
      name: entry.name,
      mimeType: entry.mimeType
    });
  }

  await saveState(restoredState);
  return restoredState;
}
