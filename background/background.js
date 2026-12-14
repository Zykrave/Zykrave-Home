import { loadState, saveState } from '../scripts/storage.js';
import { syncBrowserTheme } from '../scripts/theme.js';
import { extractHostname } from '../scripts/site-icons.js';
import { storeFaviconForUrl } from '../scripts/favicon-capture.js';

let storageWriteChain = Promise.resolve();

function enqueueStateUpdate(updater) {
  storageWriteChain = storageWriteChain
    .then(async () => {
      const latestState = await loadState();
      const changed = updater(latestState);
      if (changed) {
        await saveState(latestState);
      }
    })
    .catch((err) => {
      console.error('Zykrave Home: background state update failed', err);
    });
  return storageWriteChain;
}

async function reapplyThemeOnLaunch() {
  try {
    const state = await loadState();
    if (state.theme?.browserThemeEnabled) {
      await syncBrowserTheme(state.theme);
    }
  } catch (err) {
    console.error('Zykrave Home: failed to reapply browser theme', err);
  }
}

async function handleTabFaviconUpdate(tab) {
  if (!tab?.url || !tab?.favIconUrl || !tab.favIconUrl.startsWith('data:image/')) {
    return;
  }
  const tabHost = extractHostname(tab.url);
  if (!tabHost) return;

  try {
    const preState = await loadState();
    let samplePinUrl = null;

    for (const category of preState.categories) {
      for (const pin of category.pins) {
        if (pin.iconType !== 'auto') continue;
        if (extractHostname(pin.url) === tabHost) {
          samplePinUrl = pin.url;
          break;
        }
      }
      if (samplePinUrl) break;
    }

    if (!samplePinUrl) return;

    const savedKey = await storeFaviconForUrl(samplePinUrl, tab.favIconUrl);
    if (!savedKey) return;

    await enqueueStateUpdate((latestState) => {
      let changed = false;
      for (const category of latestState.categories) {
        for (const pin of category.pins) {
          if (pin.iconType !== 'auto') continue;
          if (extractHostname(pin.url) !== tabHost) continue;
          if (pin.iconKey !== savedKey) {
            pin.iconKey = savedKey;
            changed = true;
          }
        }
      }
      return changed;
    });
  } catch (err) {
    console.error('Zykrave Home: failed to capture tab favicon', err);
  }
}

browser.runtime.onStartup.addListener(() => {
  reapplyThemeOnLaunch();
});

browser.runtime.onInstalled.addListener(() => {
  reapplyThemeOnLaunch();
});

browser.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.favIconUrl || (changeInfo.status === 'complete' && tab?.favIconUrl)) {
    handleTabFaviconUpdate(tab);
  }
});

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    reapplyThemeOnLaunch();
  });
}
