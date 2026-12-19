import { createId } from './storage.js';
import { putMedia, getMedia, getMediaUrl, deleteMedia } from './db.js';
import { createIcon, createBrushStroke } from './icons.js';
import { matchBundledSite, createBundledSiteIcon } from './site-icons.js';
import {
  resolveOrCaptureFaviconKey,
  findOpenTabFaviconDataUrl,
  hasOnlineHostPermission
} from './favicon-capture.js';

const LETTER_TONES = [
  { bg: 'var(--tile-tone-1, rgba(43, 71, 232, 0.11))', fg: 'var(--accent)' },
  { bg: 'rgba(180, 95, 58, 0.13)', fg: 'var(--text)' },
  { bg: 'rgba(46, 125, 91, 0.13)', fg: 'var(--text)' },
  { bg: 'rgba(136, 84, 168, 0.13)', fg: 'var(--text)' },
  { bg: 'rgba(166, 124, 46, 0.14)', fg: 'var(--text)' }
];

export function normalizePinUrl(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function getLetterInitials(name) {
  const cleaned = (name || '').trim();
  if (!cleaned) return '?';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getToneForName(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return LETTER_TONES[hash % LETTER_TONES.length];
}

export function initPins({
  boardEl,
  categoryTabsEl,
  addPinBtn,
  addCategoryBtn,
  importBookmarksBtn,
  modalHostEl,
  contextMenuEl,
  showToast,
  getState,
  updateState
}) {
  let dragState = null;
  let activeCategoryId = 'all';
  let lastTransitionDir = 'fade';
  let activeMenuPin = null;
  let lastFocusedBeforeModal = null;

  function closeContextMenu() {
    contextMenuEl.hidden = true;
    contextMenuEl.textContent = '';
    activeMenuPin = null;
  }

  function closeModal() {
    modalHostEl.hidden = true;
    delete modalHostEl.dataset.modalKind;
    modalHostEl.textContent = '';
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
      lastFocusedBeforeModal.focus();
      lastFocusedBeforeModal = null;
    }
  }

  function openModal(titleText, buildBodyFn, { onSubmit, modalKind = '' } = {}) {
    closeContextMenu();
    lastFocusedBeforeModal = document.activeElement;
    modalHostEl.textContent = '';
    if (modalKind) {
      modalHostEl.dataset.modalKind = modalKind;
    } else {
      delete modalHostEl.dataset.modalKind;
    }
    modalHostEl.hidden = false;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const dialog = document.createElement('div');
    dialog.className = 'modal-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    const titleId = createId('modal_title');
    dialog.setAttribute('aria-labelledby', titleId);

    const header = document.createElement('div');
    header.className = 'modal-header';

    const headingWrap = document.createElement('div');
    headingWrap.className = 'section-heading-wrap';

    const heading = document.createElement('h2');
    heading.id = titleId;
    heading.className = 'modal-title';
    heading.textContent = titleText;

    headingWrap.append(heading, createBrushStroke('brush-stroke modal-brush'));

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn';
    closeBtn.setAttribute('aria-label', 'Close dialog');
    closeBtn.appendChild(createIcon('x', 'icon'));
    closeBtn.addEventListener('click', closeModal);

    header.append(headingWrap, closeBtn);
    dialog.appendChild(header);

    const form = document.createElement('form');
    form.className = 'modal-form';
    buildBodyFn(form, closeModal);

    if (onSubmit) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const shouldClose = await onSubmit(form);
        if (shouldClose !== false) {
          closeModal();
        }
      });
    }

    dialog.appendChild(form);
    backdrop.appendChild(dialog);
    modalHostEl.appendChild(backdrop);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        closeModal();
      }
    });

    dialog.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const focusable = Array.from(
        dialog.querySelectorAll(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });

    const firstInput = dialog.querySelector('input, select, button.primary-btn');
    if (firstInput) {
      firstInput.focus();
    }
  }

  function clearDropIndicators() {
    for (const el of boardEl.querySelectorAll('.drop-before, .drop-after, .drop-target')) {
      el.classList.remove('drop-before', 'drop-after', 'drop-target');
    }
  }

  async function movePin({ sourceCatId, sourcePinId, targetCatId, targetPinId = null, insertAfter = false }) {
    if (sourcePinId === targetPinId) return;

    await updateState((draft) => {
      const srcCat = draft.categories.find((c) => c.id === sourceCatId);
      const dstCat = draft.categories.find((c) => c.id === targetCatId);
      if (!srcCat || !dstCat) return;

      const srcIndex = srcCat.pins.findIndex((p) => p.id === sourcePinId);
      if (srcIndex === -1) return;

      const [movedPin] = srcCat.pins.splice(srcIndex, 1);

      if (!targetPinId) {
        dstCat.pins.push(movedPin);
        return;
      }

      let targetIndex = dstCat.pins.findIndex((p) => p.id === targetPinId);
      if (targetIndex === -1) {
        dstCat.pins.push(movedPin);
        return;
      }

      if (insertAfter) {
        targetIndex += 1;
      }
      dstCat.pins.splice(targetIndex, 0, movedPin);
    });

    render();
  }

  async function stepPin(catId, pinId, delta) {
    await updateState((draft) => {
      const cat = draft.categories.find((c) => c.id === catId);
      if (!cat) return;
      const idx = cat.pins.findIndex((p) => p.id === pinId);
      const nextIdx = idx + delta;
      if (idx === -1 || nextIdx < 0 || nextIdx >= cat.pins.length) return;
      const [pin] = cat.pins.splice(idx, 1);
      cat.pins.splice(nextIdx, 0, pin);
    });
    render();
  }

  async function moveCategory(sourceCatId, targetCatId, insertAfter = false) {
    if (sourceCatId === targetCatId) return;
    await updateState((draft) => {
      const srcIdx = draft.categories.findIndex((c) => c.id === sourceCatId);
      if (srcIdx === -1) return;
      const [moved] = draft.categories.splice(srcIdx, 1);
      let dstIdx = draft.categories.findIndex((c) => c.id === targetCatId);
      if (dstIdx === -1) {
        draft.categories.push(moved);
        return;
      }
      if (insertAfter) dstIdx += 1;
      draft.categories.splice(dstIdx, 0, moved);
    });
    render();
  }

  async function stepCategory(catId, delta) {
    await updateState((draft) => {
      const idx = draft.categories.findIndex((c) => c.id === catId);
      const nextIdx = idx + delta;
      if (idx === -1 || nextIdx < 0 || nextIdx >= draft.categories.length) return;
      const [cat] = draft.categories.splice(idx, 1);
      draft.categories.splice(nextIdx, 0, cat);
    });
    render();
  }

  async function cleanupUnusedMediaKeys(keys) {
    for (const key of keys) {
      if (!key) continue;
      const stillUsed = getState().categories.some((c) =>
        c.pins.some((p) => p.iconKey === key)
      );
      if (!stillUsed) {
        await deleteMedia(key);
      }
    }
  }

  async function restoreMediaRecords(records) {
    for (const rec of records) {
      if (!rec || !(rec.blob instanceof Blob)) continue;
      const existing = await getMedia(rec.id);
      if (!existing?.blob) {
        await putMedia(rec.id, rec.blob, {
          name: rec.name || rec.id,
          mimeType: rec.mimeType || rec.blob.type
        });
      }
    }
  }

  async function deletePin(catId, pinId) {
    const state = getState();
    const cat = state.categories.find((c) => c.id === catId);
    if (!cat) return;
    const pinIndex = cat.pins.findIndex((p) => p.id === pinId);
    if (pinIndex === -1) return;

    const deletedPin = structuredClone(cat.pins[pinIndex]);
    const deletedCatSnapshot = { id: cat.id, name: cat.name };
    const mediaRecord = deletedPin.iconKey ? await getMedia(deletedPin.iconKey) : null;

    await updateState((draft) => {
      const targetCat = draft.categories.find((c) => c.id === catId);
      if (!targetCat) return;
      const idx = targetCat.pins.findIndex((p) => p.id === pinId);
      if (idx !== -1) {
        targetCat.pins.splice(idx, 1);
      }
    });

    let finalized = false;
    const finalizeTimer = window.setTimeout(async () => {
      finalized = true;
      if (deletedPin.iconKey) {
        await cleanupUnusedMediaKeys([deletedPin.iconKey]);
      }
    }, 6000);

    showToast(`Deleted "${deletedPin.name}"`, {
      durationMs: 6000,
      actionLabel: 'Undo',
      onAction: async () => {
        if (finalized) return;
        finalized = true;
        window.clearTimeout(finalizeTimer);

        if (mediaRecord) {
          await restoreMediaRecords([mediaRecord]);
        }

        await updateState((draft) => {
          let targetCat = draft.categories.find((c) => c.id === deletedCatSnapshot.id);
          if (!targetCat) {
            targetCat = { id: deletedCatSnapshot.id, name: deletedCatSnapshot.name, pins: [] };
            draft.categories.push(targetCat);
          }
          if (!targetCat.pins.some((p) => p.id === deletedPin.id)) {
            const insertAt = Math.max(0, Math.min(pinIndex, targetCat.pins.length));
            targetCat.pins.splice(insertAt, 0, deletedPin);
          }
        });

        await render();
      }
    });

    render();
  }

  async function deleteCategory(catId) {
    const state = getState();
    const catIndex = state.categories.findIndex((c) => c.id === catId);
    if (catIndex === -1) return;

    const deletedCategory = structuredClone(state.categories[catIndex]);
    const iconKeys = Array.from(
      new Set(deletedCategory.pins.map((p) => p.iconKey).filter(Boolean))
    );
    const mediaRecords = [];
    for (const key of iconKeys) {
      const rec = await getMedia(key);
      if (rec) mediaRecords.push(rec);
    }

    await updateState((draft) => {
      draft.categories = draft.categories.filter((c) => c.id !== catId);
    });

    let finalized = false;
    const finalizeTimer = window.setTimeout(async () => {
      finalized = true;
      await cleanupUnusedMediaKeys(iconKeys);
    }, 6000);

    showToast(`Deleted "${deletedCategory.name}"`, {
      durationMs: 6000,
      actionLabel: 'Undo',
      onAction: async () => {
        if (finalized) return;
        finalized = true;
        window.clearTimeout(finalizeTimer);

        await restoreMediaRecords(mediaRecords);

        await updateState((draft) => {
          if (!draft.categories.some((c) => c.id === deletedCategory.id)) {
            const insertAt = Math.max(0, Math.min(catIndex, draft.categories.length));
            draft.categories.splice(insertAt, 0, deletedCategory);
          }
        });

        await render();
      }
    });

    render();
  }

  function openCategoryModal(existingCategory = null) {
    const isEdit = Boolean(existingCategory);
    let errorEl = null;

    openModal(
      isEdit ? 'Rename Category' : 'New Category',
      (form) => {
        const field = document.createElement('div');
        field.className = 'field';

        const label = document.createElement('label');
        label.htmlFor = 'cat-name-input';
        label.textContent = 'Category name';

        const input = document.createElement('input');
        input.id = 'cat-name-input';
        input.name = 'name';
        input.type = 'text';
        input.required = true;
        input.maxLength = 40;
        input.placeholder = 'e.g. Work, Reading, Tools';
        input.value = existingCategory ? existingCategory.name : '';

        errorEl = document.createElement('p');
        errorEl.className = 'field-error';
        errorEl.hidden = true;

        field.append(label, input, errorEl);

        const actions = document.createElement('div');
        actions.className = 'modal-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', closeModal);

        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.className = 'btn btn-primary';
        saveBtn.textContent = isEdit ? 'Save' : 'Create Category';

        actions.append(cancelBtn, saveBtn);
        form.append(field, actions);
      },
      {
        onSubmit: async (form) => {
          const name = form.elements.name.value.trim();
          if (!name) {
            errorEl.textContent = 'Please enter a category name.';
            errorEl.hidden = false;
            return false;
          }

          await updateState((draft) => {
            if (isEdit) {
              const cat = draft.categories.find((c) => c.id === existingCategory.id);
              if (cat) cat.name = name;
            } else {
              draft.categories.push({
                id: createId('cat'),
                name,
                pins: []
              });
            }
          });

          showToast(isEdit ? 'Category renamed' : 'Category created');
          render();
          return true;
        }
      }
    );
  }

  function openDeleteCategoryModal(category) {
    if (category.pins.length === 0) {
      deleteCategory(category.id);
      return;
    }

    openModal(
      'Delete Category?',
      (form) => {
        const msg = document.createElement('p');
        msg.className = 'modal-copy';
        msg.textContent = `"${category.name}" contains ${category.pins.length} pinned ${
          category.pins.length === 1 ? 'site' : 'sites'
        }. Deleting it will remove those pins too.`;

        const actions = document.createElement('div');
        actions.className = 'modal-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', closeModal);

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'submit';
        confirmBtn.className = 'btn btn-danger';
        confirmBtn.textContent = 'Delete Category';

        actions.append(cancelBtn, confirmBtn);
        form.append(msg, actions);
      },
      {
        onSubmit: async () => {
          await deleteCategory(category.id);
          return true;
        }
      }
    );
  }

  function openPinModal({ categoryId = null, pin = null } = {}) {
    const state = getState();
    const categories = state.categories;
    const isEdit = Boolean(pin);

    let pendingFile = null;
    let removeExistingImage = false;
    let fetchedOnlineIconKey = null;
    let previewUrlToRevoke = null;
    let errorEl = null;

    openModal(
      isEdit ? 'Edit Pinned Site' : 'Add Pinned Site',
      (form) => {
        const nameField = document.createElement('div');
        nameField.className = 'field';
        const nameLabel = document.createElement('label');
        nameLabel.htmlFor = 'pin-name-input';
        nameLabel.textContent = 'Name';
        const nameInput = document.createElement('input');
        nameInput.id = 'pin-name-input';
        nameInput.name = 'name';
        nameInput.type = 'text';
        nameInput.required = true;
        nameInput.maxLength = 40;
        nameInput.placeholder = 'e.g. MDN Web Docs';
        nameInput.value = pin ? pin.name : '';
        nameField.append(nameLabel, nameInput);

        const urlField = document.createElement('div');
        urlField.className = 'field';
        const urlLabel = document.createElement('label');
        urlLabel.htmlFor = 'pin-url-input';
        urlLabel.textContent = 'URL';
        const urlInput = document.createElement('input');
        urlInput.id = 'pin-url-input';
        urlInput.name = 'url';
        urlInput.type = 'text';
        urlInput.required = true;
        urlInput.placeholder = 'https://developer.mozilla.org/';
        urlInput.value = pin ? pin.url : '';
        urlField.append(urlLabel, urlInput);

        const catField = document.createElement('div');
        catField.className = 'field';
        const catLabel = document.createElement('label');
        catLabel.htmlFor = 'pin-cat-select';
        catLabel.textContent = 'Category';
        const catSelect = document.createElement('select');
        catSelect.id = 'pin-cat-select';
        catSelect.name = 'categoryId';

        if (categories.length === 0) {
          const opt = document.createElement('option');
          opt.value = '__new__';
          opt.textContent = 'Pinned (new category)';
          catSelect.appendChild(opt);
        } else {
          for (const cat of categories) {
            const opt = document.createElement('option');
            opt.value = cat.id;
            opt.textContent = cat.name;
            catSelect.appendChild(opt);
          }
          if (categoryId) {
            catSelect.value = categoryId;
          }
        }
        catField.append(catLabel, catSelect);

        const iconField = document.createElement('div');
        iconField.className = 'field';
        const iconLabel = document.createElement('span');
        iconLabel.className = 'field-label';
        iconLabel.textContent = 'Icon';

        const iconRow = document.createElement('div');
        iconRow.className = 'icon-picker-row';

        const previewBox = document.createElement('div');
        previewBox.className = 'pin-icon-preview';

        const iconTypeToggle = document.createElement('div');
        iconTypeToggle.className = 'segmented-control';

        let currentMode = pin ? (pin.iconType || 'auto') : 'auto';

        const autoBtn = document.createElement('button');
        autoBtn.type = 'button';
        autoBtn.className = 'segment-btn';
        autoBtn.textContent = 'Auto';

        const letterBtn = document.createElement('button');
        letterBtn.type = 'button';
        letterBtn.className = 'segment-btn';
        letterBtn.textContent = 'Letter';

        const imageBtn = document.createElement('button');
        imageBtn.type = 'button';
        imageBtn.className = 'segment-btn';
        imageBtn.textContent = 'Upload';

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml';
        fileInput.className = 'visually-hidden';
        fileInput.id = 'pin-icon-file';

        const uploadBtn = document.createElement('button');
        uploadBtn.type = 'button';
        uploadBtn.className = 'btn btn-secondary btn-sm';
        uploadBtn.append(createIcon('upload', 'icon'), document.createTextNode('Choose image'));
        uploadBtn.addEventListener('click', () => fileInput.click());

        const fetchOnlineBtn = document.createElement('button');
        fetchOnlineBtn.type = 'button';
        fetchOnlineBtn.className = 'btn btn-secondary btn-sm';
        fetchOnlineBtn.append(createIcon('globe', 'icon'), document.createTextNode('Fetch Icon'));
        const onlineIconsEnabled = getState().icons?.autoFetchOnline === true;
        fetchOnlineBtn.disabled = !onlineIconsEnabled;
        fetchOnlineBtn.title = onlineIconsEnabled
          ? 'Fetch icon from website'
          : 'Turn on Auto-fetch online site icons in Customize → Site Icons first';

        let previewSeq = 0;

        async function refreshPreview() {
          const seq = ++previewSeq;
          autoBtn.classList.toggle('active', currentMode === 'auto');
          letterBtn.classList.toggle('active', currentMode === 'letter');
          imageBtn.classList.toggle('active', currentMode === 'image');
          uploadBtn.hidden = currentMode !== 'image';
          fetchOnlineBtn.hidden = currentMode !== 'auto';

          previewBox.textContent = '';
          previewBox.style.backgroundColor = '';
          previewBox.style.color = '';

          if (currentMode === 'image') {
            if (pendingFile) {
              if (previewUrlToRevoke) URL.revokeObjectURL(previewUrlToRevoke);
              previewUrlToRevoke = URL.createObjectURL(pendingFile);
              const img = document.createElement('img');
              img.src = previewUrlToRevoke;
              img.alt = '';
              previewBox.appendChild(img);
              return;
            }
            if (pin?.iconKey && !removeExistingImage) {
              const existingUrl = await getMediaUrl(pin.iconKey);
              if (seq !== previewSeq) return;
              if (existingUrl) {
                const img = document.createElement('img');
                img.src = existingUrl;
                img.alt = '';
                previewBox.appendChild(img);
                return;
              }
            }
          }

          if (currentMode === 'auto') {
            const candidateUrl = normalizePinUrl(urlInput.value);
            if (candidateUrl) {
              const cachedKey =
                fetchedOnlineIconKey ||
                (pin?.iconType === 'auto' && pin?.iconKey && candidateUrl === pin.url ? pin.iconKey : null);

              if (cachedKey) {
                const existingUrl = await getMediaUrl(cachedKey);
                if (seq !== previewSeq) return;
                if (existingUrl) {
                  const img = document.createElement('img');
                  img.className = 'pin-img-favicon';
                  img.src = existingUrl;
                  img.alt = '';
                  previewBox.appendChild(img);
                  return;
                }
              }

              const openTabIcon = await findOpenTabFaviconDataUrl(candidateUrl);
              if (seq !== previewSeq) return;
              if (openTabIcon) {
                const img = document.createElement('img');
                img.className = 'pin-img-favicon';
                img.src = openTabIcon;
                img.alt = '';
                previewBox.appendChild(img);
                return;
              }

              const bundled = matchBundledSite(candidateUrl);
              if (bundled) {
                const isDark = document.documentElement.dataset.theme === 'dark';
                previewBox.appendChild(createBundledSiteIcon(bundled, isDark));
                return;
              }
            }
          }

          const letterSpan = document.createElement('span');
          letterSpan.className = 'letter-tile-text';
          letterSpan.textContent = getLetterInitials(nameInput.value || 'Pin');
          const tone = getToneForName(nameInput.value || 'Pin');
          previewBox.style.backgroundColor = tone.bg;
          previewBox.style.color = tone.fg;
          previewBox.appendChild(letterSpan);
        }

        fetchOnlineBtn.addEventListener('click', async () => {
          if (getState().icons?.autoFetchOnline !== true) {
            showToast('Online icons are off. Enable them in Customize → Site Icons.');
            return;
          }
          const candidateUrl = normalizePinUrl(urlInput.value);
          if (!candidateUrl) {
            errorEl.textContent = 'Enter a valid URL first to fetch its icon.';
            errorEl.hidden = false;
            return;
          }
          errorEl.hidden = true;
          fetchOnlineBtn.disabled = true;

          try {
            const allowed = await hasOnlineHostPermission(candidateUrl);
            if (!allowed) {
              showToast('Website access not granted. Re-enable online icons in Customize.');
              return;
            }

            const key = await resolveOrCaptureFaviconKey(candidateUrl, {
              allowOnline: true,
              force: true
            });
            if (key) {
              fetchedOnlineIconKey = key;
              await refreshPreview();
              showToast('Site icon fetched');
            } else {
              showToast('No icon found on site — using fallback');
            }
          } finally {
            fetchOnlineBtn.disabled = getState().icons?.autoFetchOnline !== true;
          }
        });

        autoBtn.addEventListener('click', () => {
          currentMode = 'auto';
          pendingFile = null;
          removeExistingImage = true;
          refreshPreview();
        });

        letterBtn.addEventListener('click', () => {
          currentMode = 'letter';
          pendingFile = null;
          removeExistingImage = true;
          refreshPreview();
        });

        imageBtn.addEventListener('click', () => {
          currentMode = 'image';
          removeExistingImage = false;
          refreshPreview();
          if (!pendingFile && !pin?.iconKey) {
            fileInput.click();
          }
        });

        fileInput.addEventListener('change', () => {
          const file = fileInput.files?.[0];
          if (!file) return;
          pendingFile = file;
          currentMode = 'image';
          removeExistingImage = false;
          refreshPreview();
        });

        nameInput.addEventListener('input', () => {
          if (currentMode !== 'image') {
            refreshPreview();
          }
        });

        urlInput.addEventListener('input', () => {
          fetchedOnlineIconKey = null;
          if (currentMode === 'auto') {
            refreshPreview();
          }
        });

        iconTypeToggle.append(autoBtn, letterBtn, imageBtn);
        iconRow.append(previewBox, iconTypeToggle, fetchOnlineBtn, uploadBtn, fileInput);
        iconField.append(iconLabel, iconRow);

        errorEl = document.createElement('p');
        errorEl.className = 'field-error';
        errorEl.hidden = true;

        const actions = document.createElement('div');
        actions.className = 'modal-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => {
          if (previewUrlToRevoke) URL.revokeObjectURL(previewUrlToRevoke);
          closeModal();
        });

        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.className = 'btn btn-primary';
        saveBtn.textContent = isEdit ? 'Save Changes' : 'Add Pin';

        actions.append(cancelBtn, saveBtn);
        form.append(nameField, urlField, catField, iconField, errorEl, actions);

        form.dataset.iconMode = currentMode;
        const syncModeAttr = () => {
          form.dataset.iconMode = currentMode;
        };
        autoBtn.addEventListener('click', syncModeAttr);
        letterBtn.addEventListener('click', syncModeAttr);
        imageBtn.addEventListener('click', syncModeAttr);
        fileInput.addEventListener('change', syncModeAttr);

        refreshPreview();
      },
      {
        onSubmit: async (form) => {
          const name = form.elements.name.value.trim();
          const normalizedUrl = normalizePinUrl(form.elements.url.value);
          const targetCatId = form.elements.categoryId.value;
          const mode = form.dataset.iconMode || 'auto';

          if (!name) {
            errorEl.textContent = 'Please enter a site name.';
            errorEl.hidden = false;
            return false;
          }

          if (!normalizedUrl) {
            errorEl.textContent = 'Please enter a valid http or https URL.';
            errorEl.hidden = false;
            return false;
          }

          let iconType = mode;
          let iconKey = null;
          const oldIconKey = pin?.iconKey || null;

          if (mode === 'image') {
            if (pendingFile) {
              iconKey = createId('icon');
              await putMedia(iconKey, pendingFile, { name: pendingFile.name });
              iconType = 'image';
            } else if (oldIconKey && !removeExistingImage) {
              iconKey = oldIconKey;
              iconType = 'image';
            } else {
              iconType = 'auto';
            }
          }

          if (iconType === 'auto') {
            const allowOnline = getState().icons?.autoFetchOnline === true;
            iconKey =
              fetchedOnlineIconKey ||
              (await resolveOrCaptureFaviconKey(normalizedUrl, { allowOnline }));
          }

          await updateState((draft) => {
            let destCat = draft.categories.find((c) => c.id === targetCatId);
            if (!destCat) {
              destCat = { id: createId('cat'), name: 'Pinned', pins: [] };
              draft.categories.push(destCat);
            }

            if (isEdit) {
              const sourceCat = draft.categories.find((c) => c.id === categoryId);
              const existingIdx = sourceCat ? sourceCat.pins.findIndex((p) => p.id === pin.id) : -1;
              const updatedPin = {
                id: pin.id,
                name,
                url: normalizedUrl,
                iconType,
                iconKey
              };

              if (sourceCat && sourceCat.id === destCat.id && existingIdx !== -1) {
                sourceCat.pins[existingIdx] = updatedPin;
              } else {
                if (sourceCat && existingIdx !== -1) {
                  sourceCat.pins.splice(existingIdx, 1);
                }
                destCat.pins.push(updatedPin);
              }
            } else {
              destCat.pins.push({
                id: createId('pin'),
                name,
                url: normalizedUrl,
                iconType,
                iconKey
              });
            }
          });

          if (oldIconKey && oldIconKey !== iconKey) {
            const stillUsed = getState().categories.some((c) =>
              c.pins.some((p) => p.iconKey === oldIconKey)
            );
            if (!stillUsed) {
              await deleteMedia(oldIconKey);
            }
          }

          if (previewUrlToRevoke) {
            URL.revokeObjectURL(previewUrlToRevoke);
          }

          showToast(isEdit ? 'Pin updated' : 'Pin added');
          render();
          return true;
        }
      }
    );
  }

  function showPinContextMenu(x, y, category, pin, pinIndex) {
    closeContextMenu();
    activeMenuPin = { categoryId: category.id, pinId: pin.id };

    const items = [
      {
        label: 'Open in new tab',
        icon: 'external-link',
        action: () => window.open(pin.url, '_blank', 'noopener')
      },
      {
        label: 'Edit pin',
        icon: 'edit',
        action: () => openPinModal({ categoryId: category.id, pin })
      },
      {
        label: 'Move left',
        icon: 'arrow-left',
        disabled: pinIndex <= 0,
        action: () => stepPin(category.id, pin.id, -1)
      },
      {
        label: 'Move right',
        icon: 'arrow-right',
        disabled: pinIndex >= category.pins.length - 1,
        action: () => stepPin(category.id, pin.id, 1)
      }
    ];

    const otherCategories = getState().categories.filter((c) => c.id !== category.id);
    if (otherCategories.length > 0) {
      items.push({ separator: true });
      for (const targetCat of otherCategories) {
        items.push({
          label: `Move to ${targetCat.name}`,
          icon: 'folder',
          action: () =>
            movePin({
              sourceCatId: category.id,
              sourcePinId: pin.id,
              targetCatId: targetCat.id
            })
        });
      }
    }

    items.push({ separator: true });
    items.push({
      label: 'Delete pin',
      icon: 'trash',
      danger: true,
      action: () => deletePin(category.id, pin.id)
    });

    for (const item of items) {
      if (item.separator) {
        const sep = document.createElement('div');
        sep.className = 'context-menu-sep';
        sep.setAttribute('role', 'separator');
        contextMenuEl.appendChild(sep);
        continue;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `context-menu-item${item.danger ? ' danger' : ''}`;
      btn.setAttribute('role', 'menuitem');
      if (item.disabled) {
        btn.disabled = true;
      }
      btn.append(createIcon(item.icon, 'icon'), document.createTextNode(item.label));
      btn.addEventListener('click', () => {
        closeContextMenu();
        item.action();
      });
      contextMenuEl.appendChild(btn);
    }

    contextMenuEl.hidden = false;

    const rect = contextMenuEl.getBoundingClientRect();
    const maxLeft = window.innerWidth - rect.width - 12;
    const maxTop = window.innerHeight - rect.height - 12;
    contextMenuEl.style.left = `${Math.max(12, Math.min(x, maxLeft))}px`;
    contextMenuEl.style.top = `${Math.max(12, Math.min(y, maxTop))}px`;

    const firstEnabled = contextMenuEl.querySelector('button:not(:disabled)');
    if (firstEnabled) {
      firstEnabled.focus();
    }
  }

  function collectBookmarkFolders(nodes, pathPrefix = '') {
    const folders = [];

    for (const node of nodes) {
      if (!node.children) continue;
      const directBookmarks = [];
      for (const child of node.children) {
        if (child.url && /^https?:\/\//i.test(child.url)) {
          directBookmarks.push({
            title: child.title || child.url,
            url: child.url
          });
        }
      }

      const cleanTitle = (node.title || '').trim();
      const folderLabel = pathPrefix && cleanTitle ? `${pathPrefix} / ${cleanTitle}` : cleanTitle || pathPrefix;

      if (directBookmarks.length > 0) {
        folders.push({
          id: node.id,
          name: cleanTitle || 'Imported Bookmarks',
          label: folderLabel || 'Bookmarks',
          bookmarks: directBookmarks
        });
      }

      const childFolders = collectBookmarkFolders(node.children, folderLabel);
      folders.push(...childFolders);
    }

    return folders;
  }

  async function handleBookmarkImport() {
    try {
      let granted = await browser.permissions.contains({ permissions: ['bookmarks'] });
      if (!granted) {
        granted = await browser.permissions.request({ permissions: ['bookmarks'] });
      }
      if (!granted) {
        showToast('Bookmark permission was not granted');
        return;
      }

      const tree = await browser.bookmarks.getTree();
      const folders = collectBookmarkFolders(tree);

      if (folders.length === 0) {
        showToast('No http/https bookmarks found');
        return;
      }

      openModal(
        'Import Firefox Bookmarks',
        (form) => {
          const intro = document.createElement('p');
          intro.className = 'modal-copy';
          intro.textContent = 'Choose which bookmark folders to import as Zykrave Home categories.';

          const list = document.createElement('div');
          list.className = 'bookmark-folder-list';

          folders.forEach((folder, idx) => {
            const row = document.createElement('label');
            row.className = 'bookmark-folder-row';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.name = 'folderIds';
            checkbox.value = folder.id;
            checkbox.checked = idx < 3;

            const nameSpan = document.createElement('span');
            nameSpan.className = 'bookmark-folder-name';
            nameSpan.textContent = folder.label;

            const countSpan = document.createElement('span');
            countSpan.className = 'bookmark-folder-count';
            countSpan.textContent = `${folder.bookmarks.length}`;

            row.append(checkbox, nameSpan, countSpan);
            list.appendChild(row);
          });

          const actions = document.createElement('div');
          actions.className = 'modal-actions';

          const cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'btn btn-secondary';
          cancelBtn.textContent = 'Cancel';
          cancelBtn.addEventListener('click', closeModal);

          const importBtn = document.createElement('button');
          importBtn.type = 'submit';
          importBtn.className = 'btn btn-primary';
          importBtn.textContent = 'Import Selected';

          actions.append(cancelBtn, importBtn);
          form.append(intro, list, actions);
        },
        {
          onSubmit: async (form) => {
            const checkedIds = new Set(
              Array.from(form.querySelectorAll('input[name="folderIds"]:checked')).map((el) => el.value)
            );
            const selectedFolders = folders.filter((f) => checkedIds.has(f.id));
            if (selectedFolders.length === 0) {
              return true;
            }

            let importedCount = 0;

            await updateState((draft) => {
              for (const folder of selectedFolders) {
                let targetCat = draft.categories.find(
                  (c) => c.name.toLowerCase() === folder.name.toLowerCase()
                );
                if (!targetCat) {
                  targetCat = {
                    id: createId('cat'),
                    name: folder.name,
                    pins: []
                  };
                  draft.categories.push(targetCat);
                }

                const existingUrls = new Set(targetCat.pins.map((p) => p.url));
                for (const bm of folder.bookmarks) {
                  if (existingUrls.has(bm.url)) continue;
                  existingUrls.add(bm.url);
                  targetCat.pins.push({
                    id: createId('pin'),
                    name: bm.title.slice(0, 40),
                    url: bm.url,
                    iconType: 'auto',
                    iconKey: null
                  });
                  importedCount += 1;
                }
              }
            });

            showToast(`Imported ${importedCount} ${importedCount === 1 ? 'bookmark' : 'bookmarks'}`);
            render();
            syncAutoIcons();
            return true;
          }
        }
      );
    } catch {
      showToast('Could not read Firefox bookmarks');
    }
  }

  async function populatePinIconBox(iconBox, pin) {
    const isDark = document.documentElement.dataset.theme === 'dark';

    function appendLetterTile() {
      const letter = document.createElement('span');
      letter.className = 'pin-letter';
      letter.textContent = getLetterInitials(pin.name);
      const tone = getToneForName(pin.name);
      iconBox.style.backgroundColor = tone.bg;
      iconBox.style.color = tone.fg;
      iconBox.appendChild(letter);
    }

    if (pin.iconType === 'image' && pin.iconKey) {
      const mediaUrl = await getMediaUrl(pin.iconKey);
      if (mediaUrl) {
        const img = document.createElement('img');
        img.src = mediaUrl;
        img.alt = '';
        img.draggable = false;
        iconBox.appendChild(img);
      } else {
        appendLetterTile();
      }
      return;
    }

    if (pin.iconType === 'auto') {
      if (pin.iconKey) {
        const mediaUrl = await getMediaUrl(pin.iconKey);
        if (mediaUrl) {
          const img = document.createElement('img');
          img.className = 'pin-img-favicon';
          img.src = mediaUrl;
          img.alt = '';
          img.draggable = false;
          iconBox.appendChild(img);
          return;
        }
      }
      const bundled = matchBundledSite(pin.url);
      if (bundled) {
        iconBox.appendChild(createBundledSiteIcon(bundled, isDark));
        return;
      }
    }

    appendLetterTile();
  }

  function openQuickPinSearch() {
    const state = getState();
    const allEntries = [];
    for (const cat of state.categories) {
      for (const pin of cat.pins) {
        allEntries.push({ pin, categoryName: cat.name });
      }
    }

    let selectedIdx = 0;
    let filtered = allEntries;

    openModal(
      'Quick Search Pins',
      (form) => {
        const searchField = document.createElement('div');
        searchField.className = 'field';

        const input = document.createElement('input');
        input.id = 'quick-pin-search-input';
        input.type = 'text';
        input.autocomplete = 'off';
        input.placeholder = 'Type a pin name, URL, or category...';

        const hint = document.createElement('span');
        hint.className = 'quick-search-hint';
        hint.textContent = 'Enter to open · Ctrl+Enter for new tab · ↑↓ to select · Esc to close';

        searchField.append(input, hint);

        const listEl = document.createElement('div');
        listEl.className = 'quick-search-list';
        listEl.setAttribute('role', 'listbox');

        function openSelected(newTab = false) {
          const match = filtered[selectedIdx];
          if (!match) return;
          closeModal();
          if (newTab) {
            window.open(match.pin.url, '_blank', 'noopener');
          } else {
            window.location.assign(match.pin.url);
          }
        }

        function updateActiveSelection() {
          const rows = Array.from(listEl.querySelectorAll('.quick-search-item'));
          rows.forEach((row, idx) => {
            const active = idx === selectedIdx;
            row.classList.toggle('active', active);
            row.setAttribute('aria-selected', active ? 'true' : 'false');
            if (active) {
              row.scrollIntoView({ block: 'nearest' });
            }
          });
        }

        async function renderList() {
          const q = input.value.trim().toLowerCase();
          filtered = q
            ? allEntries.filter(
                ({ pin, categoryName }) =>
                  pin.name.toLowerCase().includes(q) ||
                  pin.url.toLowerCase().includes(q) ||
                  categoryName.toLowerCase().includes(q)
              )
            : allEntries;

          selectedIdx = Math.max(0, Math.min(selectedIdx, Math.max(0, filtered.length - 1)));
          listEl.textContent = '';

          if (filtered.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'quick-search-empty';
            empty.textContent =
              allEntries.length === 0 ? 'No pinned sites yet.' : 'No matching pins found.';
            listEl.appendChild(empty);
            return;
          }

          for (let i = 0; i < filtered.length; i += 1) {
            const { pin, categoryName } = filtered[i];
            const itemBtn = document.createElement('button');
            itemBtn.type = 'button';
            itemBtn.className = `quick-search-item${i === selectedIdx ? ' active' : ''}`;
            itemBtn.setAttribute('role', 'option');
            itemBtn.setAttribute('aria-selected', i === selectedIdx ? 'true' : 'false');

            const iconBox = document.createElement('div');
            iconBox.className = 'pin-icon quick-search-icon';
            populatePinIconBox(iconBox, pin);

            const meta = document.createElement('div');
            meta.className = 'quick-search-meta';

            const nameEl = document.createElement('span');
            nameEl.className = 'quick-search-name';
            nameEl.textContent = pin.name;

            const urlEl = document.createElement('span');
            urlEl.className = 'quick-search-url';
            urlEl.textContent = pin.url;

            meta.append(nameEl, urlEl);

            const catBadge = document.createElement('span');
            catBadge.className = 'bookmark-folder-count';
            catBadge.textContent = categoryName;

            itemBtn.append(iconBox, meta, catBadge);
            itemBtn.addEventListener('mouseenter', () => {
              selectedIdx = i;
              updateActiveSelection();
            });
            itemBtn.addEventListener('click', (e) => {
              selectedIdx = i;
              openSelected(e.ctrlKey || e.metaKey);
            });

            listEl.appendChild(itemBtn);
          }
        }

        input.addEventListener('input', () => {
          selectedIdx = 0;
          renderList();
        });

        input.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (filtered.length > 0) {
              selectedIdx = (selectedIdx + 1) % filtered.length;
              updateActiveSelection();
            }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (filtered.length > 0) {
              selectedIdx = (selectedIdx - 1 + filtered.length) % filtered.length;
              updateActiveSelection();
            }
          } else if (e.key === 'Enter') {
            e.preventDefault();
            openSelected(e.ctrlKey || e.metaKey);
          }
        });

        form.append(searchField, listEl);
        renderList();
      },
      { modalKind: 'quick-search' }
    );
  }

  async function renderPinCard(category, pin, pinIndex) {
    const card = document.createElement('a');
    card.className = 'pin-card';
    card.href = pin.url;
    card.draggable = true;
    card.dataset.pinId = pin.id;
    card.dataset.categoryId = category.id;
    card.setAttribute('aria-label', `${pin.name} (${pin.url})`);

    const iconBox = document.createElement('div');
    iconBox.className = 'pin-icon';
    await populatePinIconBox(iconBox, pin);

    const label = document.createElement('span');
    label.className = 'pin-name';
    label.textContent = pin.name;

    card.append(iconBox, label);

    card.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showPinContextMenu(e.clientX, e.clientY, category, pin, pinIndex);
    });

    card.addEventListener('keydown', (e) => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const rect = card.getBoundingClientRect();
        showPinContextMenu(rect.left + rect.width / 2, rect.top + rect.height / 2, category, pin, pinIndex);
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPin(category.id, pin.id, -1);
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        stepPin(category.id, pin.id, 1);
      }
    });

    card.addEventListener('dragstart', (e) => {
      dragState = { type: 'pin', sourceCatId: category.id, sourcePinId: pin.id };
      card.classList.add('is-dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', pin.id);
    });

    card.addEventListener('dragend', () => {
      card.classList.remove('is-dragging');
      dragState = null;
      clearDropIndicators();
    });

    card.addEventListener('dragover', (e) => {
      if (!dragState || dragState.type !== 'pin' || dragState.sourcePinId === pin.id) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = card.getBoundingClientRect();
      const insertAfter = e.clientX > rect.left + rect.width / 2;
      clearDropIndicators();
      card.classList.add(insertAfter ? 'drop-after' : 'drop-before');
    });

    card.addEventListener('drop', (e) => {
      if (!dragState || dragState.type !== 'pin' || dragState.sourcePinId === pin.id) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = card.getBoundingClientRect();
      const insertAfter = e.clientX > rect.left + rect.width / 2;
      const current = dragState;
      dragState = null;
      clearDropIndicators();
      movePin({
        sourceCatId: current.sourceCatId,
        sourcePinId: current.sourcePinId,
        targetCatId: category.id,
        targetPinId: pin.id,
        insertAfter
      });
    });

    return card;
  }

  function renderCategoryTabs(categories) {
    if (!categoryTabsEl) return;
    categoryTabsEl.textContent = '';

    if (activeCategoryId !== 'all' && !categories.some((c) => c.id === activeCategoryId)) {
      activeCategoryId = 'all';
    }

    const list = document.createElement('div');
    list.className = 'category-tabs-list';
    list.setAttribute('role', 'tablist');

    const allTab = document.createElement('button');
    allTab.type = 'button';
    allTab.className = `category-tab${activeCategoryId === 'all' ? ' is-active' : ''}`;
    allTab.setAttribute('role', 'tab');
    allTab.setAttribute('aria-selected', activeCategoryId === 'all' ? 'true' : 'false');
    allTab.textContent = 'All';
    allTab.addEventListener('click', () => selectCategory('all'));
    list.appendChild(allTab);

    categories.forEach((cat, idx) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      const isActive = activeCategoryId === cat.id;
      tab.className = `category-tab${isActive ? ' is-active' : ''}`;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
      tab.title = idx < 9 ? `${cat.name} (Shift+${idx + 1})` : cat.name;

      const labelSpan = document.createElement('span');
      labelSpan.textContent = cat.name;
      tab.appendChild(labelSpan);

      if (idx < 9) {
        const keyBadge = document.createElement('span');
        keyBadge.className = 'category-tab-key';
        keyBadge.textContent = String(idx + 1);
        tab.appendChild(keyBadge);
      }

      tab.addEventListener('click', () => selectCategory(cat.id));
      list.appendChild(tab);
    });

    const newCatBtn = document.createElement('button');
    newCatBtn.type = 'button';
    newCatBtn.className = 'category-tab category-tab-add';
    newCatBtn.title = 'Create new category';
    newCatBtn.setAttribute('aria-label', 'Create new category');
    newCatBtn.append(createIcon('plus', 'icon'), document.createTextNode('New Category'));
    newCatBtn.addEventListener('click', () => openCategoryModal());

    categoryTabsEl.append(list, newCatBtn);
  }

  function animateBoardTransition(dir) {
    boardEl.classList.remove('cat-transition-left', 'cat-transition-right', 'cat-transition-fade');
    void boardEl.offsetWidth;
    if (dir === 'right') {
      boardEl.classList.add('cat-transition-right');
    } else if (dir === 'left') {
      boardEl.classList.add('cat-transition-left');
    } else {
      boardEl.classList.add('cat-transition-fade');
    }
  }

  async function selectCategory(targetIdOrAll) {
    const state = getState();
    const categories = state.categories || [];
    const nextId =
      targetIdOrAll === 'all' || categories.some((c) => c.id === targetIdOrAll)
        ? targetIdOrAll
        : 'all';

    if (nextId === activeCategoryId) return false;

    const getOrder = (id) => (id === 'all' ? -1 : categories.findIndex((c) => c.id === id));
    const prevOrder = getOrder(activeCategoryId);
    const nextOrder = getOrder(nextId);
    lastTransitionDir = nextOrder > prevOrder ? 'right' : nextOrder < prevOrder ? 'left' : 'fade';

    activeCategoryId = nextId;
    await render({ animate: true });
    return true;
  }

  async function selectCategoryByIndex(indexZeroBased) {
    const categories = getState().categories || [];
    const target = categories[indexZeroBased];
    if (!target) return false;
    // Pressing the already-active category shortcut toggles back to All
    if (activeCategoryId === target.id) {
      return selectCategory('all');
    }
    return selectCategory(target.id);
  }

  function openExternalImportPreview(parsedImport) {
    const totalPins = parsedImport.pinCount || 0;
    const catCount = parsedImport.categories.length;

    openModal(
      `Import from ${parsedImport.formatName}`,
      (body, footer, { close }) => {
        const summary = document.createElement('p');
        summary.className = 'modal-copy';
        summary.textContent = `Found ${totalPins} ${totalPins === 1 ? 'link' : 'links'} across ${catCount} ${catCount === 1 ? 'category' : 'categories'}. Your theme, wallpaper, and settings will stay untouched.`;

        const list = document.createElement('div');
        list.className = 'bookmark-folder-list';
        parsedImport.categories.forEach((cat) => {
          const row = document.createElement('div');
          row.className = 'bookmark-folder-row';
          const nameSpan = document.createElement('span');
          nameSpan.className = 'bookmark-folder-name';
          nameSpan.textContent = cat.name;
          const countSpan = document.createElement('span');
          countSpan.className = 'bookmark-folder-count';
          countSpan.textContent = `${cat.pins.length}`;
          row.append(nameSpan, countSpan);
          list.appendChild(row);
        });

        body.append(summary, list);

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', close);

        const replaceBtn = document.createElement('button');
        replaceBtn.type = 'button';
        replaceBtn.className = 'btn btn-danger';
        replaceBtn.textContent = 'Replace All Pins';
        replaceBtn.addEventListener('click', async () => {
          await updateState((draft) => {
            draft.categories = parsedImport.categories;
          });
          activeCategoryId = 'all';
          await render({ animate: true });
          close();
          showToast(`Imported ${totalPins} sites (replaced existing)`);
          syncAutoIcons();
        });

        const mergeBtn = document.createElement('button');
        mergeBtn.type = 'button';
        mergeBtn.className = 'btn btn-primary';
        mergeBtn.textContent = 'Merge with Existing';
        mergeBtn.addEventListener('click', async () => {
          let added = 0;
          await updateState((draft) => {
            for (const incomingCat of parsedImport.categories) {
              let dest = draft.categories.find(
                (c) => c.name.toLowerCase() === incomingCat.name.toLowerCase()
              );
              if (!dest) {
                dest = { id: incomingCat.id, name: incomingCat.name, pins: [] };
                draft.categories.push(dest);
              }
              const seen = new Set(dest.pins.map((p) => p.url));
              for (const pin of incomingCat.pins) {
                if (!seen.has(pin.url)) {
                  seen.add(pin.url);
                  dest.pins.push(pin);
                  added += 1;
                }
              }
            }
          });
          await render({ animate: true });
          close();
          showToast(`Merged ${added} new ${added === 1 ? 'site' : 'sites'}`);
          syncAutoIcons();
        });

        footer.append(cancelBtn, replaceBtn, mergeBtn);
      }
    );
  }

  async function render({ animate = false } = {}) {
    const state = getState();
    const categories = state.categories;
    renderCategoryTabs(categories);
    boardEl.textContent = '';

    if (categories.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-board-card';

      const headingWrap = document.createElement('div');
      headingWrap.className = 'section-heading-wrap';
      const title = document.createElement('h2');
      title.className = 'section-title';
      title.textContent = 'Start your Zykrave Home';
      headingWrap.append(title, createBrushStroke('brush-stroke'));

      const copy = document.createElement('p');
      copy.className = 'empty-copy';
      copy.textContent = 'Add a pinned site, create a category, or import folders from your Firefox bookmarks.';

      const actions = document.createElement('div');
      actions.className = 'empty-actions';

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'btn btn-primary';
      pinBtn.append(createIcon('plus', 'icon'), document.createTextNode('Add Pin'));
      pinBtn.addEventListener('click', () => openPinModal());

      const catBtn = document.createElement('button');
      catBtn.type = 'button';
      catBtn.className = 'btn btn-secondary';
      catBtn.append(createIcon('folder-plus', 'icon'), document.createTextNode('New Category'));
      catBtn.addEventListener('click', () => openCategoryModal());

      const bmBtn = document.createElement('button');
      bmBtn.type = 'button';
      bmBtn.className = 'btn btn-secondary';
      bmBtn.append(createIcon('bookmark', 'icon'), document.createTextNode('Import Bookmarks'));
      bmBtn.addEventListener('click', handleBookmarkImport);

      actions.append(pinBtn, catBtn, bmBtn);
      empty.append(headingWrap, copy, actions);
      boardEl.appendChild(empty);
      return;
    }

    const visibleCategories =
      activeCategoryId === 'all'
        ? categories
        : categories.filter((c) => c.id === activeCategoryId);

    for (let vIdx = 0; vIdx < visibleCategories.length; vIdx += 1) {
      const category = visibleCategories[vIdx];
      const catIdx = categories.findIndex((c) => c.id === category.id);
      const section = document.createElement('section');
      section.className = 'category-section';
      section.dataset.categoryId = category.id;
      section.setAttribute('aria-label', category.name);

      const header = document.createElement('header');
      header.className = 'category-header';
      header.draggable = true;

      const titleGroup = document.createElement('div');
      titleGroup.className = 'category-title-group';

      const dragGrip = document.createElement('span');
      dragGrip.className = 'drag-handle';
      dragGrip.title = 'Drag to reorder category';
      dragGrip.appendChild(createIcon('grip', 'icon'));

      const headingWrap = document.createElement('div');
      headingWrap.className = 'section-heading-wrap';

      const h2 = document.createElement('h2');
      h2.className = 'section-title';
      h2.textContent = category.name;

      headingWrap.append(h2, createBrushStroke('brush-stroke'));
      titleGroup.append(dragGrip, headingWrap);

      const controls = document.createElement('div');
      controls.className = 'category-actions';

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'icon-btn icon-btn-sm';
      addBtn.title = `Add pin to ${category.name}`;
      addBtn.setAttribute('aria-label', `Add pin to ${category.name}`);
      addBtn.appendChild(createIcon('plus', 'icon'));
      addBtn.addEventListener('click', () => openPinModal({ categoryId: category.id }));

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'icon-btn icon-btn-sm';
      upBtn.title = 'Move category up';
      upBtn.setAttribute('aria-label', `Move ${category.name} up`);
      upBtn.disabled = catIdx === 0;
      upBtn.appendChild(createIcon('arrow-up', 'icon'));
      upBtn.addEventListener('click', () => stepCategory(category.id, -1));

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'icon-btn icon-btn-sm';
      downBtn.title = 'Move category down';
      downBtn.setAttribute('aria-label', `Move ${category.name} down`);
      downBtn.disabled = catIdx === categories.length - 1;
      downBtn.appendChild(createIcon('arrow-down', 'icon'));
      downBtn.addEventListener('click', () => stepCategory(category.id, 1));

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'icon-btn icon-btn-sm';
      renameBtn.title = `Rename ${category.name}`;
      renameBtn.setAttribute('aria-label', `Rename ${category.name}`);
      renameBtn.appendChild(createIcon('pen-line', 'icon'));
      renameBtn.addEventListener('click', () => openCategoryModal(category));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn icon-btn-sm icon-btn-danger';
      delBtn.title = `Delete ${category.name}`;
      delBtn.setAttribute('aria-label', `Delete ${category.name}`);
      delBtn.appendChild(createIcon('trash', 'icon'));
      delBtn.addEventListener('click', () => openDeleteCategoryModal(category));

      controls.append(addBtn, upBtn, downBtn, renameBtn, delBtn);
      header.append(titleGroup, controls);

      header.addEventListener('dragstart', (e) => {
        dragState = { type: 'category', sourceCatId: category.id };
        section.classList.add('is-dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', category.id);
      });

      header.addEventListener('dragend', () => {
        dragState = null;
        section.classList.remove('is-dragging');
        boardEl
          .querySelectorAll('.drop-before, .drop-after, .is-drop-target')
          .forEach((el) => el.classList.remove('drop-before', 'drop-after', 'is-drop-target'));
      });

      section.addEventListener('dragover', (e) => {
        if (dragState?.type !== 'category' || dragState.sourceCatId === category.id) return;
        e.preventDefault();
        const rect = section.getBoundingClientRect();
        const after = e.clientY > rect.top + rect.height / 2;
        section.classList.toggle('drop-before', !after);
        section.classList.toggle('drop-after', after);
      });

      section.addEventListener('dragleave', () => {
        section.classList.remove('drop-before', 'drop-after');
      });

      section.addEventListener('drop', (e) => {
        if (dragState?.type !== 'category' || dragState.sourceCatId === category.id) return;
        e.preventDefault();
        const rect = section.getBoundingClientRect();
        const insertAfter = e.clientY > rect.top + rect.height / 2;
        section.classList.remove('drop-before', 'drop-after');
        const current = dragState;
        dragState = null;
        moveCategory(current.sourceCatId, category.id, insertAfter);
      });

      const grid = document.createElement('div');
      grid.className = 'pins-grid';
      grid.dataset.categoryId = category.id;

      grid.addEventListener('dragover', (e) => {
        if (dragState?.type !== 'pin') return;
        e.preventDefault();
        grid.classList.add('is-drop-target');
      });

      grid.addEventListener('dragleave', (e) => {
        if (!grid.contains(e.relatedTarget)) {
          grid.classList.remove('is-drop-target');
        }
      });

      grid.addEventListener('drop', (e) => {
        if (dragState?.type !== 'pin') return;
        if (e.target.closest('.pin-card')) return;
        e.preventDefault();
        grid.classList.remove('is-drop-target');
        const current = dragState;
        dragState = null;
        movePin({
          sourceCatId: current.sourceCatId,
          pinId: current.sourcePinId,
          targetCatId: category.id
        });
      });

      if (category.pins.length === 0) {
        const emptySlot = document.createElement('button');
        emptySlot.type = 'button';
        emptySlot.className = 'empty-category-slot';
        emptySlot.append(createIcon('plus', 'icon'), document.createTextNode('Add first pin'));
        emptySlot.addEventListener('click', () => openPinModal({ categoryId: category.id }));
        grid.appendChild(emptySlot);
      } else {
        const cards = await Promise.all(
          category.pins.map((pin, idx) => renderPinCard(category, pin, idx))
        );
        grid.append(...cards);
      }

      section.append(header, grid);
      boardEl.appendChild(section);
    }

    if (animate) {
      animateBoardTransition(lastTransitionDir);
    }
  }

  if (addPinBtn) addPinBtn.addEventListener('click', () => openPinModal());
  if (addCategoryBtn) addCategoryBtn.addEventListener('click', () => openCategoryModal());
  if (importBookmarksBtn) importBookmarksBtn.addEventListener('click', handleBookmarkImport);

  document.addEventListener('click', (e) => {
    if (!contextMenuEl.hidden && !contextMenuEl.contains(e.target)) {
      closeContextMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!contextMenuEl.hidden) {
      const items = Array.from(contextMenuEl.querySelectorAll('button:not(:disabled)'));
      if (items.length > 0 && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        const currentIdx = items.indexOf(document.activeElement);
        let nextIdx = 0;
        if (e.key === 'ArrowDown') {
          nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
        } else if (e.key === 'ArrowUp') {
          nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
        } else if (e.key === 'End') {
          nextIdx = items.length - 1;
        }
        items[nextIdx].focus();
        return;
      }
      if (e.key === 'Tab') {
        closeContextMenu();
      }
    }

    if (e.key === 'Escape') {
      if (!contextMenuEl.hidden) {
        e.preventDefault();
        closeContextMenu();
      } else if (!modalHostEl.hidden) {
        e.preventDefault();
        closeModal();
      }
    }
  });

  async function syncAutoIcons({ forceOnline = false } = {}) {
    const state = getState();
    const autoFetch = state.icons?.autoFetchOnline === true;
    const onlineAllowed = autoFetch ? await hasOnlineHostPermission() : false;

    const candidates = [];
    for (const cat of state.categories) {
      for (const pin of cat.pins) {
        if (pin.iconType === 'auto' && (!pin.iconKey || forceOnline)) {
          candidates.push(pin);
        }
      }
    }

    if (candidates.length === 0) return 0;

    const updates = [];
    const batchSize = 3;
    for (let i = 0; i < candidates.length; i += batchSize) {
      const batch = candidates.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map(async (pin) => {
          const key = await resolveOrCaptureFaviconKey(pin.url, {
            allowOnline: onlineAllowed,
            force: forceOnline
          });
          return key ? { pinId: pin.id, key } : null;
        })
      );
      for (const res of results) {
        if (res) updates.push(res);
      }
    }

    if (updates.length === 0) return 0;

    const byPinId = new Map(updates.map((u) => [u.pinId, u.key]));
    await updateState((draft) => {
      for (const cat of draft.categories) {
        for (const pin of cat.pins) {
          if (byPinId.has(pin.id)) {
            pin.iconKey = byPinId.get(pin.id);
          }
        }
      }
    });
    await render();
    return updates.length;
  }

  window.addEventListener('resize', closeContextMenu);

  return {
    render,
    syncAutoIcons,
    openCategoryModal,
    handleBookmarkImport,
    openQuickPinSearch,
    closeModal,
    selectCategory,
    selectCategoryByIndex,
    openExternalImportPreview
  };
}
