/* ==========================================================================
   Потсетник и Белешки — 100% Local Offline Workspace Module
   Tabs: Мои белешки (Keep-style) • Бележник (Rich Notepad) • Потсетник (To Do)
   Storage: IndexedDB (PriracnikBeleskiDB) + localStorage mirror (Zero servers)
   ========================================================================== */

(function () {
  'use strict';

  const IDB_NAME = 'PriracnikBeleskiDB';
  const IDB_VERSION = 1;
  const LS_BACKUP_KEY = 'priracnik_beleski_state_v1';

  const DEFAULT_NOTE_CATEGORIES = ['Лично', 'Службено'];
  const DEFAULT_REM_CATEGORIES = ['Службени обврски', 'Обука', 'Останато'];

  const NOTE_COLORS = [
    { id: 'default', label: 'Стандардна', dot: '',   hex: '' },
    { id: 'yellow',  label: 'Жолта',      dot: '🟡 ', hex: '#ca8a04' },
    { id: 'blue',    label: 'Сина',       dot: '🔵 ', hex: '#2563eb' },
    { id: 'green',   label: 'Зелена',     dot: '🟢 ', hex: '#16a34a' },
    { id: 'rose',    label: 'Црвена / Розова', dot: '🔴 ', hex: '#e11d48' },
    { id: 'purple',  label: 'Виолетова',  dot: '🟣 ', hex: '#9333ea' },
    { id: 'orange',  label: 'Портокалова', dot: '🟠 ', hex: '#ea580c' },
    { id: 'teal',    label: 'Тиркизна',   dot: '🩵 ', hex: '#0d9488' }
  ];

  const NOTIFY_LABELS = {
    '-1': 'Не ме потсетувај',
    0: 'Во точно време',
    10: '10 мин. порано',
    20: '20 мин. порано',
    30: '30 мин. порано',
    60: '1 час порано',
    120: '2 часа порано',
    1440: '1 ден порано'
  };

  const PRIO_META = {
    low:    { label: 'Низок',  rank: 1 },
    medium: { label: 'Среден', rank: 2 },
    high:   { label: 'Висок',  rank: 3 }
  };

  const NP_FONT_SIZES = ['0.88rem', '0.96rem', '1.04rem', '1.14rem', '1.26rem', '1.38rem'];

  // ------------------------------------------------------------------------
  // 1. State
  // ------------------------------------------------------------------------
  const bState = {
    activeTab: 'notes', // 'notes' | 'notepad' | 'reminders'
    // Notes
    notes: [],
    noteCategories: [...DEFAULT_NOTE_CATEGORIES],
    notesQuery: '',
    notesCategory: '',  // '' = all, '__fav__' = starred, or category name
    notesView: 'cards', // 'cards' | 'list'
    // Notepad
    notepadDocs: [],
    activeDocId: '',
    notepadFontStep: 2,
    notepadSaveTimer: null,
    savedRange: null,
    // Reminders
    reminders: [],
    remCategories: [...DEFAULT_REM_CATEGORIES],
    remQuery: '',
    remCategory: '',
    remStatus: 'active', // 'active' | 'completed' | 'all'
    remView: 'list',     // 'list' | 'cards'
    // Modals transient state
    noteModalColor: 'default',
    noteModalPinned: false,
    noteModalFav: false,
    remModalPriority: 'medium',
    remModalColor: 'default',
    catDialogTarget: 'notes', // 'notes' | 'reminders' | 'noteModal' | 'remModal'
    initialized: false
  };

  // ------------------------------------------------------------------------
  // 2. DOM References
  // ------------------------------------------------------------------------
  const el = {
    pageBeleski: document.getElementById('pageBeleski'),
    homeNotesCount: document.getElementById('homeNotesCount'),
    homeRemindersCount: document.getElementById('homeRemindersCount'),
    mainTabs: document.getElementById('beleskiMainTabs'),
    tabNotesCount: document.getElementById('tabNotesCount'),
    tabRemCount: document.getElementById('tabRemCount'),
    panelNotes: document.getElementById('panelNotes'),
    panelNotepad: document.getElementById('panelNotepad'),
    panelReminders: document.getElementById('panelReminders'),
    // Alert banner
    remAlertBanner: document.getElementById('reminderAlertBanner'),
    remAlertTitle: document.getElementById('remAlertTitle'),
    remAlertBody: document.getElementById('remAlertBody'),
    btnDismissRemAlert: document.getElementById('btnDismissRemAlert'),
    // Notes tab
    notesSearchInput: document.getElementById('notesSearchInput'),
    notesBtnClear: document.getElementById('notesBtnClear'),
    btnAddNote: document.getElementById('btnAddNote'),
    btnEmptyAddNote: document.getElementById('btnEmptyAddNote'),
    notesCategoryChips: document.getElementById('notesCategoryChips'),
    notesResultsCount: document.getElementById('notesResultsCount'),
    notesViewSwitcher: document.getElementById('notesViewSwitcher'),
    notesPinnedSection: document.getElementById('notesPinnedSection'),
    notesPinnedContainer: document.getElementById('notesPinnedContainer'),
    notesOtherSection: document.getElementById('notesOtherSection'),
    notesOtherLabel: document.getElementById('notesOtherLabel'),
    notesContainer: document.getElementById('notesContainer'),
    notesEmptyState: document.getElementById('notesEmptyState'),
    notesEmptyTitle: document.getElementById('notesEmptyTitle'),
    notesEmptyDesc: document.getElementById('notesEmptyDesc'),
    // Notepad tab
    notepadDocSelect: document.getElementById('notepadDocSelect'),
    btnNotepadNewDoc: document.getElementById('btnNotepadNewDoc'),
    btnNotepadDelDoc: document.getElementById('btnNotepadDelDoc'),
    btnToggleNotepadTools: document.getElementById('btnToggleNotepadTools'),
    btnNotepadCopy: document.getElementById('btnNotepadCopy'),
    btnNotepadExport: document.getElementById('btnNotepadExport'),
    btnNotepadImport: document.getElementById('btnNotepadImport'),
    notepadImportFile: document.getElementById('notepadImportFile'),
    notepadToolbar: document.getElementById('notepadToolbar'),
    btnNotepadChecklist: document.getElementById('btnNotepadChecklist'),
    btnNotepadLink: document.getElementById('btnNotepadLink'),
    btnNotepadFontDown: document.getElementById('btnNotepadFontDown'),
    btnNotepadFontUp: document.getElementById('btnNotepadFontUp'),
    notepadPaper: document.getElementById('notepadPaper'),
    notepadTitleInput: document.getElementById('notepadTitleInput'),
    btnNotepadColorToggle: document.getElementById('btnNotepadColorToggle'),
    notepadActiveColorDot: document.getElementById('notepadActiveColorDot'),
    notepadColorPalette: document.getElementById('notepadColorPalette'),
    notepadEditor: document.getElementById('notepadEditor'),
    notepadLinkPopup: document.getElementById('notepadLinkPopup'),
    notepadLinkPreviewUrl: document.getElementById('notepadLinkPreviewUrl'),
    notepadLinkOpenHref: document.getElementById('notepadLinkOpenHref'),
    btnNotepadCopyLink: document.getElementById('btnNotepadCopyLink'),
    btnNotepadCloseLinkPop: document.getElementById('btnNotepadCloseLinkPop'),
    notepadSaveStatus: document.getElementById('notepadSaveStatus'),
    notepadStats: document.getElementById('notepadStats'),
    // Reminders tab
    remNotifStrip: document.getElementById('remNotifStrip'),
    remNotifStatus: document.getElementById('remNotifStatus'),
    remNotifSub: document.getElementById('remNotifSub'),
    btnEnableNotif: document.getElementById('btnEnableNotif'),
    remSearchInput: document.getElementById('remSearchInput'),
    remBtnClear: document.getElementById('remBtnClear'),
    btnAddReminder: document.getElementById('btnAddReminder'),
    btnEmptyAddRem: document.getElementById('btnEmptyAddRem'),
    remCategoryChips: document.getElementById('remCategoryChips'),
    remStatusTabs: document.getElementById('remStatusTabs'),
    remResultsCount: document.getElementById('remResultsCount'),
    remViewSwitcher: document.getElementById('remViewSwitcher'),
    remContainer: document.getElementById('remContainer'),
    remEmptyState: document.getElementById('remEmptyState'),
    remEmptyTitle: document.getElementById('remEmptyTitle'),
    remEmptyDesc: document.getElementById('remEmptyDesc'),
    // Note Modal
    noteDialog: document.getElementById('noteDialog'),
    noteDialogTitle: document.getElementById('noteDialogTitle'),
    btnNoteModalPin: document.getElementById('btnNoteModalPin'),
    btnNoteModalFav: document.getElementById('btnNoteModalFav'),
    noteEditId: document.getElementById('noteEditId'),
    noteTitleInput: document.getElementById('noteTitleInput'),
    noteContentInput: document.getElementById('noteContentInput'),
    noteCategorySelect: document.getElementById('noteCategorySelect'),
    btnNoteInlineNewCat: document.getElementById('btnNoteInlineNewCat'),
    noteColorSwatches: document.getElementById('noteColorSwatches'),
    noteModalMeta: document.getElementById('noteModalMeta'),
    btnNoteDelete: document.getElementById('btnNoteDelete'),
    btnNoteCopy: document.getElementById('btnNoteCopy'),
    btnNoteSave: document.getElementById('btnNoteSave'),
    // Reminder Modal
    reminderDialog: document.getElementById('reminderDialog'),
    remDialogTitle: document.getElementById('remDialogTitle'),
    remEditId: document.getElementById('remEditId'),
    remTitleInput: document.getElementById('remTitleInput'),
    remDateInput: document.getElementById('remDateInput'),
    remTimeInput: document.getElementById('remTimeInput'),
    remCategorySelect: document.getElementById('remCategorySelect'),
    btnRemInlineNewCat: document.getElementById('btnRemInlineNewCat'),
    remPriorityPicker: document.getElementById('remPriorityPicker'),
    remNotifySelect: document.getElementById('remNotifySelect'),
    remColorSwatches: document.getElementById('remColorSwatches'),
    remDescInput: document.getElementById('remDescInput'),
    btnRemDelete: document.getElementById('btnRemDelete'),
    btnRemExportIcs: document.getElementById('btnRemExportIcs'),
    btnRemSave: document.getElementById('btnRemSave'),
    // Link, Export & Category Modals
    linkDialog: document.getElementById('beleskiLinkDialog'),
    npLinkUrlInput: document.getElementById('npLinkUrlInput'),
    npLinkTextInput: document.getElementById('npLinkTextInput'),
    btnConfirmInsertLink: document.getElementById('btnConfirmInsertLink'),
    exportDialog: document.getElementById('beleskiExportDialog'),
    btnExpDocHtml: document.getElementById('btnExpDocHtml'),
    btnExpDocTxt: document.getElementById('btnExpDocTxt'),
    btnExpFullBackup: document.getElementById('btnExpFullBackup'),
    catDialog: document.getElementById('beleskiCatDialog'),
    bCatDialogTitle: document.getElementById('bCatDialogTitle'),
    bCatNameInput: document.getElementById('bCatNameInput'),
    btnConfirmNewCat: document.getElementById('btnConfirmNewCat'),
    toast: document.getElementById('toast')
  };

  if (!el.pageBeleski) return;

  // ------------------------------------------------------------------------
  // 3. Utilities (Toast, ID, Dates, Cyrillic/Latin Search, Safe Sanitizer)
  // ------------------------------------------------------------------------
  let toastTimer = null;
  function showToast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, 2600);
  }

  function makeId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateTime(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}.${mm}.${yyyy} ${hh}:${mi}`;
  }

  function formatTimeOnly(ts) {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }

  function toCanonicalCyrillic(str) {
    let s = String(str || '').toLowerCase();
    const digraphs = [
      ['dzh', 'џ'], ['dž', 'џ'], ['lj', 'љ'], ['nj', 'њ'],
      ['zh', 'ж'], ['ch', 'ч'], ['sh', 'ш'], ['gj', 'ѓ'], ['kj', 'ќ'], ['dz', 'ѕ']
    ];
    for (const [lat, cyr] of digraphs) s = s.split(lat).join(cyr);
    const map = {
      a: 'а', b: 'б', v: 'в', g: 'г', d: 'д', e: 'е', z: 'з', i: 'и', j: 'ј',
      k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', r: 'р', s: 'с', t: 'т',
      u: 'у', f: 'ф', h: 'х', c: 'ц', 'š': 'ш', 'č': 'ч', 'ž': 'ж', 'đ': 'ѓ', 'ć': 'ќ'
    };
    let out = '';
    for (let i = 0; i < s.length; i++) out += map[s[i]] || s[i];
    return out;
  }

  function tokenizeQuery(q) {
    return toCanonicalCyrillic(q).trim().split(/\s+/).filter(Boolean);
  }

  function copyToClipboard(text, msg) {
    const val = String(text || '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(val).then(() => showToast(msg || 'Копирано!')).catch(() => fallbackCopy(val, msg));
    } else {
      fallbackCopy(val, msg);
    }
  }

  function fallbackCopy(val, msg) {
    const ta = document.createElement('textarea');
    ta.value = val;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(msg || 'Копирано!');
    } catch {
      showToast('Не може да се копира автоматски.');
    }
    document.body.removeChild(ta);
  }

  function sanitizeUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (/^mailto:/i.test(trimmed)) return trimmed;
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const u = new URL(withProto);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch {}
    return '';
  }

  // Safe HTML Sanitizer: uses native Sanitizer API (Element.prototype.setHTML) when available,
  // with a strict zero-dependency DOM-tree allowlist fallback for Safari & older browsers.
  const ALLOWED_TAGS = new Set([
    'p', 'div', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike',
    'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'hr', 'a', 'span'
  ]);

  function sanitizeHtmlString(rawHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${String(rawHtml || '')}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return '';

    function cleanNode(node) {
      const children = Array.from(node.childNodes);
      for (const child of children) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const tag = child.tagName.toLowerCase();
          if (!ALLOWED_TAGS.has(tag)) {
            if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed') {
              child.remove();
            } else {
              // Unwrap benign unknown wrapper tags keeping their text/children
              cleanNode(child);
              while (child.firstChild) node.insertBefore(child.firstChild, child);
              child.remove();
            }
            continue;
          }
          // Strip all attributes except safe href/target/rel on <a> and text-align style
          const attrs = Array.from(child.attributes);
          let safeAlign = '';
          for (const a of attrs) {
            const name = a.name.toLowerCase();
            if (tag === 'a' && name === 'href') {
              const safe = sanitizeUrl(a.value);
              if (safe) {
                child.setAttribute('href', safe);
                child.setAttribute('target', '_blank');
                child.setAttribute('rel', 'noopener noreferrer');
              } else {
                child.removeAttribute('href');
              }
            } else if (name === 'style') {
              const m = a.value.match(/text-align\s*:\s*(left|center|right)/i);
              if (m) safeAlign = m[1].toLowerCase();
              child.removeAttribute('style');
            } else if (!(tag === 'a' && (name === 'target' || name === 'rel'))) {
              child.removeAttribute(a.name);
            }
          }
          if (safeAlign) child.setAttribute('data-align', safeAlign);
          cleanNode(child);
        } else if (child.nodeType === Node.COMMENT_NODE) {
          child.remove();
        }
      }
    }

    cleanNode(root);
    return root.innerHTML;
  }

  function safeSetEditorHtml(targetEl, rawHtml) {
    const cleaned = sanitizeHtmlString(rawHtml);
    if ('setHTML' in Element.prototype) {
      try {
        targetEl.setHTML(cleaned, {
          sanitizer: {
            elements: Array.from(ALLOWED_TAGS),
            attributes: ['href', 'target', 'rel', 'data-align']
          }
        });
        return;
      } catch {}
    }
    targetEl.innerHTML = cleaned;
  }

  // ------------------------------------------------------------------------
  // 4. Local Persistence: IndexedDB (PriracnikBeleskiDB) + localStorage Mirror
  // ------------------------------------------------------------------------
  let idbHandle = null;

  function openBeleskiDb() {
    if (idbHandle) return Promise.resolve(idbHandle);
    if (!('indexedDB' in window)) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('store')) {
            db.createObjectStore('store', { keyPath: 'key' });
          }
        };
        req.onsuccess = () => {
          idbHandle = req.result;
          resolve(idbHandle);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  function buildPersistPayload() {
    return {
      version: 1,
      updatedAt: Date.now(),
      notes: bState.notes,
      noteCategories: bState.noteCategories,
      notesView: bState.notesView,
      notepadDocs: bState.notepadDocs,
      activeDocId: bState.activeDocId,
      notepadFontStep: bState.notepadFontStep,
      reminders: bState.reminders,
      remCategories: bState.remCategories,
      remView: bState.remView,
      activeTab: bState.activeTab
    };
  }

  function saveAllLocal() {
    const payload = buildPersistPayload();
    try {
      localStorage.setItem(LS_BACKUP_KEY, JSON.stringify(payload));
    } catch {}
    openBeleskiDb().then((db) => {
      if (!db) return;
      try {
        const tx = db.transaction('store', 'readwrite');
        tx.objectStore('store').put({ key: 'workspace', data: payload });
      } catch {}
    }).catch(() => {});
    updateHomeAndTabBadges();
  }

  async function loadAllLocal() {
    let loaded = null;
    try {
      const db = await openBeleskiDb();
      if (db) {
        loaded = await new Promise((resolve) => {
          try {
            const tx = db.transaction('store', 'readonly');
            const req = tx.objectStore('store').get('workspace');
            req.onsuccess = () => resolve(req.result ? req.result.data : null);
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        });
      }
    } catch {}

    if (!loaded) {
      try {
        const raw = localStorage.getItem(LS_BACKUP_KEY);
        if (raw) loaded = JSON.parse(raw);
      } catch {}
    }

    if (loaded && typeof loaded === 'object') {
      if (Array.isArray(loaded.notes)) bState.notes = loaded.notes;
      if (Array.isArray(loaded.noteCategories) && loaded.noteCategories.length) {
        bState.noteCategories = mergeDefaultCategories(DEFAULT_NOTE_CATEGORIES, loaded.noteCategories);
      }
      if (loaded.notesView === 'list' || loaded.notesView === 'cards') bState.notesView = loaded.notesView;
      if (Array.isArray(loaded.notepadDocs) && loaded.notepadDocs.length) bState.notepadDocs = loaded.notepadDocs;
      if (loaded.activeDocId) bState.activeDocId = loaded.activeDocId;
      if (typeof loaded.notepadFontStep === 'number') {
        bState.notepadFontStep = Math.min(NP_FONT_SIZES.length - 1, Math.max(0, loaded.notepadFontStep));
      }
      if (Array.isArray(loaded.reminders)) bState.reminders = loaded.reminders;
      if (Array.isArray(loaded.remCategories) && loaded.remCategories.length) {
        bState.remCategories = mergeDefaultCategories(DEFAULT_REM_CATEGORIES, loaded.remCategories);
      }
      if (loaded.remView === 'list' || loaded.remView === 'cards') bState.remView = loaded.remView;
      if (loaded.activeTab === 'notes' || loaded.activeTab === 'notepad' || loaded.activeTab === 'reminders') {
        bState.activeTab = loaded.activeTab;
      }
    }

    // Ensure at least one Notepad document exists ready to type
    if (!bState.notepadDocs.length) {
      const firstDoc = {
        id: makeId('doc'),
        title: 'Мој бележник 1',
        html: '',
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      bState.notepadDocs.push(firstDoc);
      bState.activeDocId = firstDoc.id;
    }
    if (!bState.notepadDocs.some((d) => d.id === bState.activeDocId)) {
      bState.activeDocId = bState.notepadDocs[0].id;
    }

    updateHomeAndTabBadges();
  }

  function mergeDefaultCategories(defaults, saved) {
    const set = new Set(defaults);
    for (const c of saved) {
      const clean = String(c || '').trim();
      if (clean) set.add(clean);
    }
    return Array.from(set);
  }

  function updateHomeAndTabBadges() {
    const activeRemCount = bState.reminders.filter((r) => !r.completed).length;
    if (el.homeNotesCount) el.homeNotesCount.textContent = String(bState.notes.length);
    if (el.homeRemindersCount) el.homeRemindersCount.textContent = String(activeRemCount);
    if (el.tabNotesCount) el.tabNotesCount.textContent = String(bState.notes.length);
    if (el.tabRemCount) el.tabRemCount.textContent = String(activeRemCount);
  }

  // ------------------------------------------------------------------------
  // 5. Top 3-Tab Switcher
  // ------------------------------------------------------------------------
  function setActiveTab(tabName) {
    const valid = (tabName === 'notes' || tabName === 'notepad' || tabName === 'reminders') ? tabName : 'notes';
    bState.activeTab = valid;

    if (el.mainTabs) {
      for (const btn of el.mainTabs.querySelectorAll('[data-btab]')) {
        const active = btn.dataset.btab === valid;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }

    const panels = {
      notes: el.panelNotes,
      notepad: el.panelNotepad,
      reminders: el.panelReminders
    };
    for (const [key, node] of Object.entries(panels)) {
      if (!node) continue;
      const active = key === valid;
      node.hidden = !active;
      node.classList.toggle('is-active', active);
    }

    if (valid === 'notes') renderNotes();
    if (valid === 'notepad') renderNotepad();
    if (valid === 'reminders') {
      updateNotifUi();
      renderReminders();
    }
    saveAllLocal();
  }

  // ------------------------------------------------------------------------
  // 6. TAB 1: МОИ БЕЛЕШКИ (Google Keep–Inspired)
  // ------------------------------------------------------------------------
  function renderNoteCategoryChips() {
    if (!el.notesCategoryChips) return;
    const favCount = bState.notes.filter((n) => n.favorite).length;
    const chips = [
      `<button type="button" class="bchip${bState.notesCategory === '' ? ' is-active' : ''}" data-ncat="" aria-pressed="${bState.notesCategory === ''}">Сите (${bState.notes.length})</button>`,
      `<button type="button" class="bchip bchip-star${bState.notesCategory === '__fav__' ? ' is-active' : ''}" data-ncat="__fav__" aria-pressed="${bState.notesCategory === '__fav__'}">★ Омилени (${favCount})</button>`
    ];

    for (const cat of bState.noteCategories) {
      const cnt = bState.notes.filter((n) => n.category === cat).length;
      const isDefault = DEFAULT_NOTE_CATEGORIES.includes(cat);
      const active = bState.notesCategory === cat;
      chips.push(
        `<span class="bchip-wrap">` +
          `<button type="button" class="bchip${active ? ' is-active' : ''}" data-ncat="${escapeHtml(cat)}" aria-pressed="${active}">${escapeHtml(cat)} (${cnt})</button>` +
          (!isDefault ? `<button type="button" class="bchip-del" data-del-ncat="${escapeHtml(cat)}" aria-label="Избриши категорија ${escapeHtml(cat)}" title="Избриши категорија">×</button>` : '') +
        `</span>`
      );
    }
    chips.push(`<button type="button" class="bchip bchip-add" id="btnNotesAddCatChip">＋ Категорија</button>`);
    el.notesCategoryChips.innerHTML = chips.join('');
  }

  function renderNoteCardHtml(note) {
    const colorCls = `note-c-${note.color || 'default'}`;
    const pinActive = note.pinned ? ' is-on' : '';
    const favActive = note.favorite ? ' is-on' : '';
    const titleHtml = note.title ? `<h3 class="note-card-title">${escapeHtml(note.title)}</h3>` : '';
    const preview = escapeHtml(note.content || '');
    const isEdited = note.updatedAt && note.updatedAt - note.createdAt > 5000;
    const dateLine = isEdited
      ? `Изменето: ${formatDateTime(note.updatedAt)}`
      : `Креирано: ${formatDateTime(note.createdAt)}`;

    return `
      <article class="note-card ${colorCls}" data-open-note="${escapeHtml(note.id)}">
        <div class="note-card-top">
          <span class="note-cat-badge">${escapeHtml(note.category || 'Лично')}</span>
          <div class="note-quick-actions">
            <button type="button" class="note-mini-btn${pinActive}" data-toggle-pin="${escapeHtml(note.id)}" aria-label="Закачи на врвот" aria-pressed="${Boolean(note.pinned)}" title="Закачи (Pin)">📌</button>
            <button type="button" class="note-mini-btn note-star-btn${favActive}" data-toggle-fav="${escapeHtml(note.id)}" aria-label="Омилена" aria-pressed="${Boolean(note.favorite)}" title="Омилена со ѕвезда">${note.favorite ? '★' : '☆'}</button>
          </div>
        </div>
        ${titleHtml}
        <p class="note-card-body">${preview}</p>
        <div class="note-card-foot">
          <span class="note-date">${dateLine}</span>
        </div>
      </article>
    `;
  }

  function renderNotes() {
    renderNoteCategoryChips();
    if (el.notesBtnClear) el.notesBtnClear.hidden = !bState.notesQuery;

    if (el.notesViewSwitcher) {
      for (const btn of el.notesViewSwitcher.querySelectorAll('[data-nview]')) {
        const active = btn.dataset.nview === bState.notesView;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }

    const tokens = tokenizeQuery(bState.notesQuery);
    const filtered = bState.notes
      .filter((n) => {
        if (bState.notesCategory === '__fav__' && !n.favorite) return false;
        if (bState.notesCategory && bState.notesCategory !== '__fav__' && n.category !== bState.notesCategory) return false;
        if (tokens.length) {
          const hay = toCanonicalCyrillic(`${n.title} ${n.content} ${n.category}`);
          return tokens.every((t) => hay.includes(t));
        }
        return true;
      })
      .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));

    const pinned = filtered.filter((n) => n.pinned);
    const regular = filtered.filter((n) => !n.pinned);

    if (el.notesResultsCount) {
      el.notesResultsCount.textContent = tokens.length || bState.notesCategory
        ? `Прикажани ${filtered.length} од ${bState.notes.length} белешки`
        : `${bState.notes.length} ${bState.notes.length === 1 ? 'белешка' : 'белешки'}`;
    }

    const layoutCls = bState.notesView === 'list' ? 'notes-grid notes-list-mode' : 'notes-grid';
    el.notesPinnedContainer.className = layoutCls;
    el.notesContainer.className = layoutCls;

    if (filtered.length === 0) {
      el.notesPinnedSection.hidden = true;
      el.notesOtherSection.hidden = true;
      el.notesEmptyState.hidden = false;
      if (bState.notes.length > 0) {
        el.notesEmptyTitle.textContent = 'Нема пронајдена белешка';
        el.notesEmptyDesc.textContent = 'Обидете се со друг збор за пребарување или друга категорија.';
      } else {
        el.notesEmptyTitle.textContent = 'Нема зачувани белешки';
        el.notesEmptyDesc.textContent = 'Кликнете на „＋ Нова“ за да креирате ваша прва лична или службена белешка со боја и категорија.';
      }
      return;
    }

    el.notesEmptyState.hidden = true;
    el.notesPinnedSection.hidden = pinned.length === 0;
    el.notesPinnedContainer.innerHTML = pinned.map(renderNoteCardHtml).join('');

    el.notesOtherSection.hidden = regular.length === 0;
    el.notesOtherLabel.hidden = pinned.length === 0;
    el.notesContainer.innerHTML = regular.map(renderNoteCardHtml).join('');
  }

  function populateNoteCategorySelect(selectedValue) {
    if (!el.noteCategorySelect) return;
    el.noteCategorySelect.innerHTML = bState.noteCategories
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join('');
    el.noteCategorySelect.value = bState.noteCategories.includes(selectedValue)
      ? selectedValue
      : bState.noteCategories[0];
  }

  function renderColorSwatches() {
    if (!el.noteColorSwatches) return;
    el.noteColorSwatches.innerHTML = NOTE_COLORS.map((c) => {
      const active = bState.noteModalColor === c.id;
      return `<button type="button" class="color-swatch swatch-${c.id}${active ? ' is-active' : ''}" data-ncolor="${c.id}" aria-label="${c.label}" title="${c.label}" aria-pressed="${active}">${active ? '✓' : ''}</button>`;
    }).join('');
  }

  function syncNoteModalToggles() {
    el.btnNoteModalPin.classList.toggle('is-active-pin', bState.noteModalPinned);
    el.btnNoteModalPin.setAttribute('aria-pressed', String(bState.noteModalPinned));
    el.btnNoteModalFav.textContent = bState.noteModalFav ? '★' : '☆';
    el.btnNoteModalFav.classList.toggle('is-active-fav', bState.noteModalFav);
    el.btnNoteModalFav.setAttribute('aria-pressed', String(bState.noteModalFav));
  }

  function openNoteModal(noteId) {
    const existing = noteId ? bState.notes.find((n) => n.id === noteId) : null;
    if (existing) {
      el.noteDialogTitle.textContent = 'Уреди белешка';
      el.noteEditId.value = existing.id;
      el.noteTitleInput.value = existing.title || '';
      el.noteContentInput.value = existing.content || '';
      bState.noteModalColor = existing.color || 'default';
      bState.noteModalPinned = Boolean(existing.pinned);
      bState.noteModalFav = Boolean(existing.favorite);
      populateNoteCategorySelect(existing.category);
      el.noteModalMeta.hidden = false;
      el.noteModalMeta.textContent = `Креирано: ${formatDateTime(existing.createdAt)} • Последна измена: ${formatDateTime(existing.updatedAt)}`;
      el.btnNoteDelete.hidden = false;
      el.btnNoteCopy.hidden = false;
    } else {
      el.noteDialogTitle.textContent = 'Нова белешка';
      el.noteEditId.value = '';
      el.noteTitleInput.value = '';
      el.noteContentInput.value = '';
      bState.noteModalColor = 'default';
      bState.noteModalPinned = false;
      bState.noteModalFav = false;
      const defaultCat = (bState.notesCategory && bState.notesCategory !== '__fav__')
        ? bState.notesCategory
        : bState.noteCategories[0];
      populateNoteCategorySelect(defaultCat);
      el.noteModalMeta.hidden = true;
      el.btnNoteDelete.hidden = true;
      el.btnNoteCopy.hidden = true;
    }

    renderColorSwatches();
    syncNoteModalToggles();
    if (el.noteDialog.showModal) el.noteDialog.showModal();
    else el.noteDialog.setAttribute('open', '');
    if (!existing && el.noteTitleInput) {
      el.noteTitleInput.focus();
    }
  }

  function saveNoteFromModal() {
    const title = el.noteTitleInput.value.trim();
    const content = el.noteContentInput.value.trim();
    if (!title && !content) {
      showToast('Внесете наслов или содржина на белешката.');
      el.noteTitleInput.focus();
      return;
    }
    const id = el.noteEditId.value;
    const category = el.noteCategorySelect.value || bState.noteCategories[0];
    const now = Date.now();

    if (id) {
      const idx = bState.notes.findIndex((n) => n.id === id);
      if (idx !== -1) {
        bState.notes[idx] = {
          ...bState.notes[idx],
          title,
          content,
          category,
          color: bState.noteModalColor,
          pinned: bState.noteModalPinned,
          favorite: bState.noteModalFav,
          updatedAt: now
        };
      }
      showToast('Белешката е ажурирана.');
    } else {
      bState.notes.unshift({
        id: makeId('note'),
        title,
        content,
        category,
        color: bState.noteModalColor,
        pinned: bState.noteModalPinned,
        favorite: bState.noteModalFav,
        createdAt: now,
        updatedAt: now
      });
      showToast('Белешката е зачувана локално!');
    }

    saveAllLocal();
    renderNotes();
    el.noteDialog.close();
  }

  // ------------------------------------------------------------------------
  // 7. TAB 2: БЕЛЕЖНИК (Word / Notepad Rich Editor with Auto-Save, Export/Import)
  // ------------------------------------------------------------------------
  function getActiveDoc() {
    return bState.notepadDocs.find((d) => d.id === bState.activeDocId) || bState.notepadDocs[0];
  }

  function applyNotepadFontSize() {
    if (!el.notepadEditor) return;
    el.notepadEditor.style.fontSize = NP_FONT_SIZES[bState.notepadFontStep] || NP_FONT_SIZES[2];
  }

  function updateNotepadStats() {
    if (!el.notepadStats || !el.notepadEditor) return;
    const plain = (el.notepadEditor.innerText || '').trim();
    const chars = plain.length;
    const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
    el.notepadStats.textContent = `${words} ${words === 1 ? 'збор' : 'зборови'} • ${chars} знаци`;
  }

  function renderNotepadDocSelect() {
    if (!el.notepadDocSelect) return;
    el.notepadDocSelect.innerHTML = bState.notepadDocs
      .map((d) => {
        const meta = NOTE_COLORS.find((c) => c.id === (d.color || 'default')) || NOTE_COLORS[0];
        const styleAttr = meta.hex ? ` style="color:${meta.hex};font-weight:700;"` : '';
        return `<option value="${escapeHtml(d.id)}"${styleAttr}>${meta.dot}${escapeHtml(d.title || 'Без наслов')}</option>`;
      })
      .join('');
    el.notepadDocSelect.value = bState.activeDocId;
    applyNotepadDocColorVisuals(getActiveDoc());
  }

  function applyNotepadDocColorVisuals(doc) {
    const colorId = (doc && doc.color) || 'default';
    if (el.notepadDocSelect) {
      el.notepadDocSelect.className = colorId !== 'default'
        ? `notepad-doc-select np-doc-c-${colorId}`
        : 'notepad-doc-select';
    }
    if (el.notepadTitleInput) {
      el.notepadTitleInput.className = colorId !== 'default'
        ? `notepad-title-input np-title-c-${colorId}`
        : 'notepad-title-input';
    }
    if (el.notepadPaper) {
      el.notepadPaper.className = colorId !== 'default'
        ? `notepad-paper np-paper-c-${colorId}`
        : 'notepad-paper';
    }
    if (el.notepadActiveColorDot) {
      el.notepadActiveColorDot.className = `np-color-dot swatch-${colorId}`;
    }
    if (el.notepadColorPalette) {
      el.notepadColorPalette.innerHTML = NOTE_COLORS.map((c) => {
        const active = colorId === c.id;
        return `<button type="button" class="color-swatch swatch-${c.id}${active ? ' is-active' : ''}" data-npcolor="${c.id}" aria-label="${c.label}" title="${c.label}" aria-pressed="${active}">${active ? '✓' : ''}</button>`;
      }).join('');
    }
  }

  function renderNotepad() {
    const doc = getActiveDoc();
    if (!doc) return;
    bState.activeDocId = doc.id;
    renderNotepadDocSelect();
    el.notepadTitleInput.value = doc.title || '';
    safeSetEditorHtml(el.notepadEditor, doc.html || '');
    applyNotepadFontSize();
    updateNotepadStats();
    el.notepadLinkPopup.hidden = true;
    el.notepadSaveStatus.textContent = `✓ Зачувано локално • ${formatTimeOnly(doc.updatedAt || Date.now())}`;
  }

  function scheduleNotepadAutoSave() {
    const doc = getActiveDoc();
    if (!doc) return;
    el.notepadSaveStatus.textContent = 'Се снима...';
    updateNotepadStats();
    clearTimeout(bState.notepadSaveTimer);
    bState.notepadSaveTimer = setTimeout(() => {
      doc.title = el.notepadTitleInput.value.trim() || 'Без наслов';
      doc.html = sanitizeHtmlString(el.notepadEditor.innerHTML);
      doc.updatedAt = Date.now();
      renderNotepadDocSelect();
      saveAllLocal();
      el.notepadSaveStatus.textContent = `✓ Зачувано локално • ${formatTimeOnly(doc.updatedAt)}`;
    }, 320);
  }

  function flushNotepadAutoSave() {
    const doc = getActiveDoc();
    if (!doc) return;
    clearTimeout(bState.notepadSaveTimer);
    doc.title = el.notepadTitleInput.value.trim() || 'Без наслов';
    doc.html = sanitizeHtmlString(el.notepadEditor.innerHTML);
    doc.updatedAt = Date.now();
    saveAllLocal();
  }

  function saveCurrentSelection() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.notepadEditor.contains(sel.anchorNode)) {
      bState.savedRange = sel.getRangeAt(0).cloneRange();
    } else {
      bState.savedRange = null;
    }
  }

  function restoreSavedSelection() {
    el.notepadEditor.focus();
    if (bState.savedRange) {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(bState.savedRange);
    }
  }

  function execNotepadCmd(cmd, value = null) {
    el.notepadEditor.focus();
    try {
      document.execCommand(cmd, false, value);
    } catch {}
    scheduleNotepadAutoSave();
  }

  function insertNotepadLink(rawUrl, rawText) {
    const url = sanitizeUrl(rawUrl);
    if (!url) {
      showToast('Внесете валидна веб адреса (пр. https://...).');
      return false;
    }
    const label = (rawText || '').trim() || url;
    restoreSavedSelection();

    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = label;

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.notepadEditor.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(a);
      const space = document.createTextNode(' ');
      a.after(space);
      range.setStartAfter(space);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      el.notepadEditor.appendChild(a);
      el.notepadEditor.appendChild(document.createTextNode(' '));
    }
    scheduleNotepadAutoSave();
    showToast('Линкот е вметнат!');
    return true;
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function safeFilename(base, ext) {
    const clean = String(base || 'beleshnik')
      .replace(/[\\/:*?"<>|]+/g, '')
      .trim()
      .slice(0, 60) || 'beleshnik';
    return `${clean}.${ext}`;
  }

  function handleNotepadImport(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const nameLower = (file.name || '').toLowerCase();

      if (nameLower.endsWith('.json')) {
        try {
          const parsed = JSON.parse(text);
          if (parsed && (Array.isArray(parsed.notes) || Array.isArray(parsed.notepadDocs) || Array.isArray(parsed.reminders))) {
            // Merge cleanly without losing existing entries
            const existingNoteIds = new Set(bState.notes.map((n) => n.id));
            for (const n of (parsed.notes || [])) {
              if (n && n.id && !existingNoteIds.has(n.id)) bState.notes.push(n);
            }
            const existingDocIds = new Set(bState.notepadDocs.map((d) => d.id));
            for (const d of (parsed.notepadDocs || [])) {
              if (d && d.id && !existingDocIds.has(d.id)) {
                bState.notepadDocs.push({ ...d, html: sanitizeHtmlString(d.html || '') });
              }
            }
            const existingRemIds = new Set(bState.reminders.map((r) => r.id));
            for (const r of (parsed.reminders || [])) {
              if (r && r.id && !existingRemIds.has(r.id)) bState.reminders.push(r);
            }
            if (Array.isArray(parsed.noteCategories)) {
              bState.noteCategories = mergeDefaultCategories(DEFAULT_NOTE_CATEGORIES, [...bState.noteCategories, ...parsed.noteCategories]);
            }
            if (Array.isArray(parsed.remCategories)) {
              bState.remCategories = mergeDefaultCategories(DEFAULT_REM_CATEGORIES, [...bState.remCategories, ...parsed.remCategories]);
            }
            saveAllLocal();
            renderNotes();
            renderNotepad();
            renderReminders();
            showToast('Успешно увезена резервна копија (.json)!');
            return;
          }
        } catch {
          showToast('Невалиден JSON фајл.');
          return;
        }
      }

      const baseTitle = file.name.replace(/\.[^.]+$/, '') || 'Увезен документ';
      let importedHtml = '';
      if (nameLower.endsWith('.html') || nameLower.endsWith('.htm')) {
        const bodyMatch = text.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
        importedHtml = sanitizeHtmlString(bodyMatch ? bodyMatch[1] : text);
      } else {
        importedHtml = text
          .split(/\r?\n/)
          .map((line) => `<p>${escapeHtml(line) || '<br>'}</p>`)
          .join('');
      }

      const newDoc = {
        id: makeId('doc'),
        title: baseTitle,
        html: importedHtml,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      bState.notepadDocs.unshift(newDoc);
      bState.activeDocId = newDoc.id;
      saveAllLocal();
      renderNotepad();
      showToast(`Увезен документ: ${baseTitle}`);
    };
    reader.readAsText(file, 'utf-8');
  }

  // ------------------------------------------------------------------------
  // 8. TAB 3: ПОТСЕТНИК (Microsoft To Do–Inspired + Local Notifications)
  // ------------------------------------------------------------------------
  function getReminderDueTs(rem) {
    if (!rem || !rem.date) return 0;
    const time = rem.time || '09:00';
    const [y, m, d] = rem.date.split('-').map(Number);
    const [hh, mi] = time.split(':').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, hh || 0, mi || 0, 0, 0).getTime();
  }

  function formatRelativeDue(dueTs, completed) {
    if (completed) return { text: 'Завршено', cls: 'due-done' };
    const now = Date.now();
    const diffMs = dueTs - now;
    const diffMin = Math.round(diffMs / 60000);
    if (diffMin < -1) {
      const absMin = Math.abs(diffMin);
      if (absMin < 60) return { text: `Задоцнето ${absMin} мин.`, cls: 'due-overdue' };
      const hrs = Math.round(absMin / 60);
      if (hrs < 48) return { text: `Задоцнето ${hrs} ч.`, cls: 'due-overdue' };
      return { text: `Задоцнето ${Math.round(hrs / 24)} дена`, cls: 'due-overdue' };
    }
    if (diffMin <= 1) return { text: 'Сега!', cls: 'due-soon' };
    if (diffMin < 60) return { text: `За ${diffMin} мин.`, cls: 'due-soon' };
    const diffHrs = Math.round(diffMin / 60);
    if (diffHrs < 24) return { text: `За ${diffHrs} ч.`, cls: 'due-today' };
    const diffDays = Math.round(diffHrs / 24);
    if (diffDays === 1) return { text: 'Утре', cls: 'due-upcoming' };
    return { text: `За ${diffDays} дена`, cls: 'due-upcoming' };
  }

  function renderRemCategoryChips() {
    if (!el.remCategoryChips) return;
    const activeItems = bState.reminders.filter((r) => !r.completed);
    const chips = [
      `<button type="button" class="bchip${bState.remCategory === '' ? ' is-active' : ''}" data-rcat="" aria-pressed="${bState.remCategory === ''}">Сите (${activeItems.length})</button>`
    ];
    for (const cat of bState.remCategories) {
      const cnt = activeItems.filter((r) => r.category === cat).length;
      const isDefault = DEFAULT_REM_CATEGORIES.includes(cat);
      const active = bState.remCategory === cat;
      chips.push(
        `<span class="bchip-wrap">` +
          `<button type="button" class="bchip${active ? ' is-active' : ''}" data-rcat="${escapeHtml(cat)}" aria-pressed="${active}">${escapeHtml(cat)} (${cnt})</button>` +
          (!isDefault ? `<button type="button" class="bchip-del" data-del-rcat="${escapeHtml(cat)}" aria-label="Избриши категорија ${escapeHtml(cat)}" title="Избриши категорија">×</button>` : '') +
        `</span>`
      );
    }
    chips.push(`<button type="button" class="bchip bchip-add" id="btnRemAddCatChip">＋ Категорија</button>`);
    el.remCategoryChips.innerHTML = chips.join('');
  }

  function renderReminderItemHtml(rem) {
    const dueTs = getReminderDueTs(rem);
    const rel = formatRelativeDue(dueTs, rem.completed);
    const prio = PRIO_META[rem.priority] || PRIO_META.medium;
    const isMuted = Number(rem.notifyBefore) < 0;
    const notifyLabel = NOTIFY_LABELS[String(rem.notifyBefore)] || `${rem.notifyBefore} мин. порано`;
    const checkedCls = rem.completed ? ' is-completed' : '';
    const colorCls = `note-c-${rem.color || 'default'}`;
    const dueDateStr = formatDateTime(dueTs);

    return `
      <article class="rem-item ${colorCls} prio-border-${escapeHtml(rem.priority || 'medium')}${checkedCls}" data-open-rem="${escapeHtml(rem.id)}">
        <button type="button" class="rem-check-btn${rem.completed ? ' is-checked' : ''}" data-toggle-rem="${escapeHtml(rem.id)}" aria-label="${rem.completed ? 'Означи како незавршен' : 'Означи како завршен'}" aria-pressed="${Boolean(rem.completed)}">
          ${rem.completed ? '✓' : ''}
        </button>
        <div class="rem-item-body">
          <div class="rem-item-head">
            <h3 class="rem-item-title">${escapeHtml(rem.title)}</h3>
            <span class="rem-prio-badge prio-badge-${escapeHtml(rem.priority || 'medium')}">${prio.label}</span>
          </div>
          ${rem.description ? `<p class="rem-item-desc">${escapeHtml(rem.description)}</p>` : ''}
          <div class="rem-item-meta">
            <span class="rem-due-pill ${rel.cls}">📅 ${dueDateStr} (${rel.text})</span>
            <span class="rem-cat-pill">${escapeHtml(rem.category || 'Останато')}</span>
            <span class="rem-notify-pill">${isMuted ? '🔕' : '🔔'} ${escapeHtml(notifyLabel)}</span>
          </div>
        </div>
      </article>
    `;
  }

  function renderReminders() {
    renderRemCategoryChips();
    if (el.remBtnClear) el.remBtnClear.hidden = !bState.remQuery;

    if (el.remStatusTabs) {
      for (const btn of el.remStatusTabs.querySelectorAll('[data-rstatus]')) {
        const active = btn.dataset.rstatus === bState.remStatus;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }

    if (el.remViewSwitcher) {
      for (const btn of el.remViewSwitcher.querySelectorAll('[data-rview]')) {
        const active = btn.dataset.rview === bState.remView;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }

    const tokens = tokenizeQuery(bState.remQuery);
    const filtered = bState.reminders
      .filter((r) => {
        if (bState.remStatus === 'active' && r.completed) return false;
        if (bState.remStatus === 'completed' && !r.completed) return false;
        if (bState.remCategory && r.category !== bState.remCategory) return false;
        if (tokens.length) {
          const prioName = (PRIO_META[r.priority] || PRIO_META.medium).label;
          const hay = toCanonicalCyrillic(`${r.title} ${r.description} ${r.category} ${prioName} ${r.date} ${r.time}`);
          return tokens.every((t) => hay.includes(t));
        }
        return true;
      })
      .sort((a, b) => {
        if (Boolean(a.completed) !== Boolean(b.completed)) return a.completed ? 1 : -1;
        const diff = getReminderDueTs(a) - getReminderDueTs(b);
        if (diff !== 0) return diff;
        return (PRIO_META[b.priority]?.rank || 2) - (PRIO_META[a.priority]?.rank || 2);
      });

    if (el.remResultsCount) {
      el.remResultsCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'потсетник' : 'потсетници'}`;
    }

    el.remContainer.className = bState.remView === 'cards' ? 'rem-list rem-cards-mode' : 'rem-list';

    if (filtered.length === 0) {
      el.remContainer.innerHTML = '';
      el.remEmptyState.hidden = false;
      if (bState.reminders.length > 0) {
        el.remEmptyTitle.textContent = 'Нема пронајден потсетник';
        el.remEmptyDesc.textContent = 'Променете го филтерот или пребарувањето за да ги видите другите потсетници.';
      } else {
        el.remEmptyTitle.textContent = 'Нема закажани потсетници';
        el.remEmptyDesc.textContent = 'Додадете потсетник со датум, час, приоритет и време на известување.';
      }
      return;
    }

    el.remEmptyState.hidden = true;
    el.remContainer.innerHTML = filtered.map(renderReminderItemHtml).join('');
  }

  function populateRemCategorySelect(selectedValue) {
    if (!el.remCategorySelect) return;
    el.remCategorySelect.innerHTML = bState.remCategories
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join('');
    el.remCategorySelect.value = bState.remCategories.includes(selectedValue)
      ? selectedValue
      : bState.remCategories[0];
  }

  function syncRemPriorityPicker() {
    if (!el.remPriorityPicker) return;
    for (const btn of el.remPriorityPicker.querySelectorAll('[data-prio]')) {
      const active = btn.dataset.prio === bState.remModalPriority;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function renderRemColorSwatches() {
    if (!el.remColorSwatches) return;
    el.remColorSwatches.innerHTML = NOTE_COLORS.map((c) => {
      const active = bState.remModalColor === c.id;
      return `<button type="button" class="color-swatch swatch-${c.id}${active ? ' is-active' : ''}" data-rcolor="${c.id}" aria-label="${c.label}" title="${c.label}" aria-pressed="${active}">${active ? '✓' : ''}</button>`;
    }).join('');
  }

  function getDefaultDateAndTime() {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, '0');
    return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${mi}` };
  }

  function openReminderModal(remId) {
    const existing = remId ? bState.reminders.find((r) => r.id === remId) : null;
    if (existing) {
      el.remDialogTitle.textContent = 'Уреди потсетник';
      el.remEditId.value = existing.id;
      el.remTitleInput.value = existing.title || '';
      el.remDateInput.value = existing.date || getDefaultDateAndTime().date;
      el.remTimeInput.value = existing.time || '09:00';
      el.remDescInput.value = existing.description || '';
      el.remNotifySelect.value = String(existing.notifyBefore ?? 10);
      bState.remModalPriority = existing.priority || 'medium';
      bState.remModalColor = existing.color || 'default';
      populateRemCategorySelect(existing.category);
      el.btnRemDelete.hidden = false;
      el.btnRemExportIcs.hidden = false;
    } else {
      const def = getDefaultDateAndTime();
      el.remDialogTitle.textContent = 'Нов потсетник';
      el.remEditId.value = '';
      el.remTitleInput.value = '';
      el.remDateInput.value = def.date;
      el.remTimeInput.value = def.time;
      el.remDescInput.value = '';
      el.remNotifySelect.value = '10';
      bState.remModalPriority = 'medium';
      bState.remModalColor = 'default';
      populateRemCategorySelect(bState.remCategory || bState.remCategories[0]);
      el.btnRemDelete.hidden = true;
      el.btnRemExportIcs.hidden = true;
    }

    syncRemPriorityPicker();
    renderRemColorSwatches();
    if (el.reminderDialog.showModal) el.reminderDialog.showModal();
    else el.reminderDialog.setAttribute('open', '');
    if (!existing && el.remTitleInput) {
      el.remTitleInput.focus();
    }
  }

  function saveReminderFromModal() {
    const title = el.remTitleInput.value.trim();
    const date = el.remDateInput.value;
    const time = el.remTimeInput.value;
    if (!title) {
      showToast('Внесете наслов на потсетникот.');
      el.remTitleInput.focus();
      return;
    }
    if (!date || !time) {
      showToast('Изберете датум и час.');
      return;
    }

    const id = el.remEditId.value;
    const category = el.remCategorySelect.value || bState.remCategories[0];
    const parsedNotify = parseInt(el.remNotifySelect.value, 10);
    const notifyBefore = Number.isNaN(parsedNotify) ? 10 : parsedNotify;
    const description = el.remDescInput.value.trim();
    const now = Date.now();

    if (id) {
      const idx = bState.reminders.findIndex((r) => r.id === id);
      if (idx !== -1) {
        bState.reminders[idx] = {
          ...bState.reminders[idx],
          title,
          description,
          date,
          time,
          category,
          priority: bState.remModalPriority,
          color: bState.remModalColor,
          notifyBefore,
          notified: false, // Reset notification flag on reschedule
          updatedAt: now
        };
      }
      showToast('Потсетникот е ажуриран.');
    } else {
      bState.reminders.push({
        id: makeId('rem'),
        title,
        description,
        date,
        time,
        category,
        priority: bState.remModalPriority,
        color: bState.remModalColor,
        notifyBefore,
        completed: false,
        notified: false,
        createdAt: now,
        updatedAt: now
      });
      showToast('Потсетникот е зачуван!');
    }

    saveAllLocal();
    renderReminders();
    el.reminderDialog.close();
    checkDueReminders();
  }

  function exportReminderAsIcs(rem) {
    if (!rem) return;
    const dueTs = getReminderDueTs(rem);
    const dtStart = new Date(dueTs);
    const dtEnd = new Date(dueTs + 30 * 60000);
    const fmt = (d) =>
      `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
    const rawMins = parseInt(rem.notifyBefore, 10);
    const hasAlarm = !Number.isNaN(rawMins) && rawMins >= 0;
    const trigger = rawMins === 0 ? '-PT0M' : (rawMins === 1440 ? '-P1D' : `-PT${rawMins}M`);
    const desc = `${rem.category}${rem.description ? ' — ' + rem.description : ''}`.replace(/\r?\n/g, '\\n');

    const icsLines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Priracnik//Potsetnik//MK',
      'BEGIN:VEVENT',
      `UID:${rem.id}@priracnik.local`,
      `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(dtStart)}`,
      `DTEND:${fmt(dtEnd)}`,
      `SUMMARY:${rem.title}`,
      `DESCRIPTION:${desc}`
    ];
    if (hasAlarm) {
      icsLines.push(
        'BEGIN:VALARM',
        `TRIGGER:${trigger}`,
        'ACTION:DISPLAY',
        `DESCRIPTION:${rem.title}`,
        'END:VALARM'
      );
    }
    icsLines.push('END:VEVENT', 'END:VCALENDAR');
    const ics = icsLines.join('\r\n');

    downloadFile(safeFilename(rem.title, 'ics'), ics, 'text/calendar;charset=utf-8');
    showToast('Преземен .ics фајл за телефонски календар!');
  }

  // ------------------------------------------------------------------------
  // 9. Local Notification Engine (OS Notification + Audio Chime + In-App Alert)
  // ------------------------------------------------------------------------
  function updateNotifUi() {
    if (!el.remNotifStatus || !el.btnEnableNotif) return;
    if (!('Notification' in window)) {
      el.remNotifStatus.textContent = '🔔 Внатрешни известувања активни';
      el.remNotifSub.textContent = 'Овој прелистувач не поддржува системски нотификации (користи внатрешен аларм + .ics календар).';
      el.btnEnableNotif.hidden = true;
      return;
    }

    const perm = Notification.permission;
    if (perm === 'granted') {
      el.remNotifStatus.textContent = '✓ Системските известувања се активни';
      el.remNotifSub.textContent = 'Ќе добивате нотификации според избраното време (10м – 1 ден порано).';
      el.btnEnableNotif.hidden = false;
      el.btnEnableNotif.textContent = '🔔 Тест';
      el.btnEnableNotif.dataset.mode = 'test';
    } else if (perm === 'denied') {
      el.remNotifStatus.textContent = '🔕 Известувањата се блокирани во прелистувачот';
      el.remNotifSub.textContent = 'Дозволете Notifications во подесувањата на прелистувачот или користете „📅 Календар“ (.ics).';
      el.btnEnableNotif.hidden = true;
    } else {
      el.remNotifStatus.textContent = '🔔 Овозможи известувања за потсетници';
      el.remNotifSub.textContent = 'Притиснете за да добивате системски нотификации пред закажаниот термин.';
      el.btnEnableNotif.hidden = false;
      el.btnEnableNotif.textContent = 'Овозможи';
      el.btnEnableNotif.dataset.mode = 'request';
    }
  }

  function playAlertChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.46);
    } catch {}
  }

  function dispatchReminderNotification(title, body, tag) {
    // 1. In-app visual alert banner + sound + vibration
    if (el.remAlertBanner) {
      el.remAlertTitle.textContent = `🔔 ${title}`;
      el.remAlertBody.textContent = body;
      el.remAlertBanner.hidden = false;
    }
    playAlertChime();
    try { if (navigator.vibrate) navigator.vibrate([180, 90, 180]); } catch {}

    // 2. Native OS / Service Worker Notification
    if ('Notification' in window && Notification.permission === 'granted') {
      const opts = {
        body,
        icon: './icons/icon-192.png',
        badge: './icons/favicon-64.png',
        tag: tag || `rem-${Date.now()}`,
        renotify: true,
        vibrate: [200, 100, 200]
      };
      if ('serviceWorker' in navigator && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready
          .then((reg) => reg.showNotification(title, opts))
          .catch(() => { try { new Notification(title, opts); } catch {} });
      } else {
        try { new Notification(title, opts); } catch {}
      }
    }
  }

  function checkDueReminders() {
    const now = Date.now();
    let changed = false;

    for (const rem of bState.reminders) {
      if (rem.completed || rem.notified) continue;
      if (Number(rem.notifyBefore) < 0) continue; // "Не ме потсетувај"
      const dueTs = getReminderDueTs(rem);
      if (!dueTs) continue;
      const leadMs = (parseInt(rem.notifyBefore, 10) || 0) * 60000;
      const triggerAt = dueTs - leadMs;
      // Fire if current time has reached triggerAt and isn't more than 24 hours stale
      if (now >= triggerAt && now <= dueTs + 24 * 3600000) {
        rem.notified = true;
        changed = true;
        const prio = (PRIO_META[rem.priority] || PRIO_META.medium).label;
        const body = `${formatDateTime(dueTs)} • ${rem.category} • Приоритет: ${prio}${rem.description ? ' — ' + rem.description : ''}`;
        dispatchReminderNotification(rem.title, body, rem.id);
      }
    }

    if (changed) {
      saveAllLocal();
      if (bState.activeTab === 'reminders') renderReminders();
    }
  }

  // ------------------------------------------------------------------------
  // 10. Custom Category Modal Helper (Notes & Reminders)
  // ------------------------------------------------------------------------
  function openNewCategoryModal(target) {
    bState.catDialogTarget = target;
    const isRem = target === 'reminders' || target === 'remModal';
    el.bCatDialogTitle.textContent = isRem ? 'Нова категорија за Потсетник' : 'Нова категорија за Белешки';
    el.bCatNameInput.value = '';
    if (el.catDialog.showModal) el.catDialog.showModal();
    else el.catDialog.setAttribute('open', '');
    if (el.bCatNameInput) el.bCatNameInput.focus();
  }

  function confirmNewCategory() {
    const name = el.bCatNameInput.value.trim();
    if (!name) {
      showToast('Внесете име на категоријата.');
      return;
    }
    const target = bState.catDialogTarget;
    if (target === 'notes' || target === 'noteModal') {
      if (!bState.noteCategories.includes(name)) {
        bState.noteCategories.push(name);
      }
      if (target === 'noteModal') {
        populateNoteCategorySelect(name);
      } else {
        bState.notesCategory = name;
      }
      saveAllLocal();
      renderNotes();
      showToast(`Додадена категорија „${name}“`);
    } else {
      if (!bState.remCategories.includes(name)) {
        bState.remCategories.push(name);
      }
      if (target === 'remModal') {
        populateRemCategorySelect(name);
      } else {
        bState.remCategory = name;
      }
      saveAllLocal();
      renderReminders();
      showToast(`Додадена категорија „${name}“`);
    }
    el.catDialog.close();
  }

  // ------------------------------------------------------------------------
  // 11. Event Listeners
  // ------------------------------------------------------------------------
  function setupEventListeners() {
    // Safari fallback for <dialog closedby="any">
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dlg) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dlg of [el.noteDialog, el.reminderDialog, el.linkDialog, el.exportDialog, el.catDialog]) {
        if (!dlg) continue;
        let pressedOut = false;
        dlg.addEventListener('pointerdown', (e) => { pressedOut = outside(e, dlg); });
        dlg.addEventListener('pointerup', (e) => { if (pressedOut && outside(e, dlg)) dlg.close(); });
      }
    }

    // Track real visible viewport height above on-screen keyboard (Samsung Keyboard / Chrome / iOS Safari)
    const syncVisualViewportHeight = () => {
      const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      if (vh && vh > 120) {
        document.documentElement.style.setProperty('--vv-height', `${Math.round(vh)}px`);
      }
    };
    syncVisualViewportHeight();
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncVisualViewportHeight);
      window.visualViewport.addEventListener('scroll', syncVisualViewportHeight);
    }
    window.addEventListener('resize', syncVisualViewportHeight);

    // Smoothly keep focused form inputs visible above mobile keyboard + Enter/Next jump from Title -> Content
    for (const dlg of [el.noteDialog, el.reminderDialog, el.linkDialog, el.catDialog]) {
      if (!dlg) continue;
      dlg.addEventListener('focusin', (e) => {
        const target = e.target;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
          setTimeout(() => {
            syncVisualViewportHeight();
            try { target.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch {}
          }, 180);
        }
      });
    }

    if (el.noteTitleInput && el.noteContentInput) {
      el.noteTitleInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          el.noteContentInput.focus();
        }
      });
    }
    if (el.remTitleInput && el.remDescInput) {
      el.remTitleInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          el.remDescInput.focus();
        }
      });
    }

    // Top 3 tabs
    if (el.mainTabs) {
      el.mainTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-btab]');
        if (!btn) return;
        if (bState.activeTab === 'notepad') flushNotepadAutoSave();
        setActiveTab(btn.dataset.btab);
      });
    }

    if (el.btnDismissRemAlert) {
      el.btnDismissRemAlert.addEventListener('click', () => { el.remAlertBanner.hidden = true; });
    }

    // ---- TAB 1: NOTES ----
    let noteSearchTimer = null;
    if (el.notesSearchInput) {
      el.notesSearchInput.addEventListener('input', () => {
        bState.notesQuery = el.notesSearchInput.value;
        clearTimeout(noteSearchTimer);
        noteSearchTimer = setTimeout(renderNotes, 90);
      });
    }
    if (el.notesBtnClear) {
      el.notesBtnClear.addEventListener('click', () => {
        bState.notesQuery = '';
        el.notesSearchInput.value = '';
        renderNotes();
      });
    }
    if (el.btnAddNote) el.btnAddNote.addEventListener('click', () => openNoteModal(null));
    if (el.btnEmptyAddNote) el.btnEmptyAddNote.addEventListener('click', () => openNoteModal(null));

    if (el.notesCategoryChips) {
      el.notesCategoryChips.addEventListener('click', (e) => {
        if (e.target.closest('#btnNotesAddCatChip')) {
          openNewCategoryModal('notes');
          return;
        }
        const delBtn = e.target.closest('[data-del-ncat]');
        if (delBtn) {
          const cat = delBtn.dataset.delNcat;
          if (!confirm(`Да се избрише категоријата „${cat}“? Белешките ќе преминат во „Лично“.`)) return;
          bState.noteCategories = bState.noteCategories.filter((c) => c !== cat);
          for (const n of bState.notes) if (n.category === cat) n.category = 'Лично';
          if (bState.notesCategory === cat) bState.notesCategory = '';
          saveAllLocal();
          renderNotes();
          showToast(`Избришана категорија „${cat}“`);
          return;
        }
        const btn = e.target.closest('[data-ncat]');
        if (!btn) return;
        bState.notesCategory = btn.dataset.ncat;
        renderNotes();
      });
    }

    if (el.notesViewSwitcher) {
      el.notesViewSwitcher.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-nview]');
        if (!btn) return;
        bState.notesView = btn.dataset.nview;
        saveAllLocal();
        renderNotes();
      });
    }

    const handleNoteGridClick = (e) => {
      const pinBtn = e.target.closest('[data-toggle-pin]');
      if (pinBtn) {
        e.stopPropagation();
        const note = bState.notes.find((n) => n.id === pinBtn.dataset.togglePin);
        if (note) {
          note.pinned = !note.pinned;
          note.updatedAt = Date.now();
          saveAllLocal();
          renderNotes();
          showToast(note.pinned ? '📌 Белешката е закачена на врвот.' : 'Откачена од врвот.');
        }
        return;
      }
      const favBtn = e.target.closest('[data-toggle-fav]');
      if (favBtn) {
        e.stopPropagation();
        const note = bState.notes.find((n) => n.id === favBtn.dataset.toggleFav);
        if (note) {
          note.favorite = !note.favorite;
          note.updatedAt = Date.now();
          saveAllLocal();
          renderNotes();
          showToast(note.favorite ? '★ Додадена во омилени.' : 'Отстранета од омилени.');
        }
        return;
      }
      const card = e.target.closest('[data-open-note]');
      if (card) openNoteModal(card.dataset.openNote);
    };
    if (el.notesPinnedContainer) el.notesPinnedContainer.addEventListener('click', handleNoteGridClick);
    if (el.notesContainer) el.notesContainer.addEventListener('click', handleNoteGridClick);

    // Note Modal controls
    if (el.btnNoteModalPin) {
      el.btnNoteModalPin.addEventListener('click', () => {
        bState.noteModalPinned = !bState.noteModalPinned;
        syncNoteModalToggles();
      });
    }
    if (el.btnNoteModalFav) {
      el.btnNoteModalFav.addEventListener('click', () => {
        bState.noteModalFav = !bState.noteModalFav;
        syncNoteModalToggles();
      });
    }
    if (el.noteColorSwatches) {
      el.noteColorSwatches.addEventListener('click', (e) => {
        const sw = e.target.closest('[data-ncolor]');
        if (!sw) return;
        bState.noteModalColor = sw.dataset.ncolor;
        renderColorSwatches();
      });
    }
    if (el.btnNoteInlineNewCat) {
      el.btnNoteInlineNewCat.addEventListener('click', () => openNewCategoryModal('noteModal'));
    }
    if (el.btnNoteSave) el.btnNoteSave.addEventListener('click', saveNoteFromModal);
    if (el.btnNoteCopy) {
      el.btnNoteCopy.addEventListener('click', () => {
        const txt = `${el.noteTitleInput.value.trim()}\n\n${el.noteContentInput.value.trim()}`.trim();
        copyToClipboard(txt, 'Белешката е копирана!');
      });
    }
    if (el.btnNoteDelete) {
      el.btnNoteDelete.addEventListener('click', () => {
        const id = el.noteEditId.value;
        if (!id) return;
        if (!confirm('Дали сигурно сакате да ја избришете оваа белешка?')) return;
        bState.notes = bState.notes.filter((n) => n.id !== id);
        saveAllLocal();
        renderNotes();
        el.noteDialog.close();
        showToast('Белешката е избришана.');
      });
    }

    // ---- TAB 2: NOTEPAD ----
    if (el.notepadDocSelect) {
      el.notepadDocSelect.addEventListener('change', () => {
        flushNotepadAutoSave();
        bState.activeDocId = el.notepadDocSelect.value;
        saveAllLocal();
        renderNotepad();
      });
    }
    if (el.btnNotepadNewDoc) {
      el.btnNotepadNewDoc.addEventListener('click', () => {
        flushNotepadAutoSave();
        const num = bState.notepadDocs.length + 1;
        const newDoc = {
          id: makeId('doc'),
          title: `Мој бележник ${num}`,
          color: 'default',
          html: '',
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        bState.notepadDocs.unshift(newDoc);
        bState.activeDocId = newDoc.id;
        saveAllLocal();
        renderNotepad();
        el.notepadTitleInput.focus();
        showToast('Креиран е нов документ во Бележник.');
      });
    }
    if (el.btnNotepadDelDoc) {
      el.btnNotepadDelDoc.addEventListener('click', () => {
        const doc = getActiveDoc();
        if (!doc) return;
        if (!confirm(`Да се избрише документот „${doc.title}“?`)) return;
        bState.notepadDocs = bState.notepadDocs.filter((d) => d.id !== doc.id);
        if (!bState.notepadDocs.length) {
          bState.notepadDocs.push({
            id: makeId('doc'),
            title: 'Мој бележник 1',
            html: '',
            createdAt: Date.now(),
            updatedAt: Date.now()
          });
        }
        bState.activeDocId = bState.notepadDocs[0].id;
        saveAllLocal();
        renderNotepad();
        showToast('Документот е избришан.');
      });
    }
    if (el.btnToggleNotepadTools && el.notepadToolbar) {
      el.btnToggleNotepadTools.addEventListener('click', () => {
        const nextHidden = !el.notepadToolbar.hidden;
        el.notepadToolbar.hidden = nextHidden;
        el.btnToggleNotepadTools.setAttribute('aria-expanded', String(!nextHidden));
      });
    }
    if (el.btnNotepadColorToggle && el.notepadColorPalette) {
      el.btnNotepadColorToggle.addEventListener('click', () => {
        const nextHidden = !el.notepadColorPalette.hidden;
        el.notepadColorPalette.hidden = nextHidden;
        el.btnNotepadColorToggle.setAttribute('aria-expanded', String(!nextHidden));
      });
    }
    if (el.notepadColorPalette) {
      el.notepadColorPalette.addEventListener('click', (e) => {
        const sw = e.target.closest('[data-npcolor]');
        if (!sw) return;
        const doc = getActiveDoc();
        if (!doc) return;
        doc.color = sw.dataset.npcolor;
        doc.updatedAt = Date.now();
        saveAllLocal();
        renderNotepadDocSelect();
        el.notepadColorPalette.hidden = true;
        if (el.btnNotepadColorToggle) el.btnNotepadColorToggle.setAttribute('aria-expanded', 'false');
        const chosen = NOTE_COLORS.find((c) => c.id === doc.color);
        showToast(`Боја на документот: ${chosen ? chosen.label : 'Стандардна'}`);
      });
    }
    if (el.notepadTitleInput) el.notepadTitleInput.addEventListener('input', scheduleNotepadAutoSave);
    if (el.notepadEditor) {
      el.notepadEditor.addEventListener('input', scheduleNotepadAutoSave);
      // Clicking a link inside contenteditable opens the clean link preview bar
      el.notepadEditor.addEventListener('click', (e) => {
        const anchor = e.target.closest('a[href]');
        if (anchor && el.notepadEditor.contains(anchor)) {
          const href = sanitizeUrl(anchor.getAttribute('href'));
          if (href) {
            el.notepadLinkPreviewUrl.textContent = href;
            el.notepadLinkOpenHref.href = href;
            el.notepadLinkPopup.hidden = false;
            return;
          }
        }
        el.notepadLinkPopup.hidden = true;
      });
    }
    if (el.btnNotepadCopyLink) {
      el.btnNotepadCopyLink.addEventListener('click', () => {
        copyToClipboard(el.notepadLinkOpenHref.href, 'Линкот е копиран!');
      });
    }
    if (el.btnNotepadCloseLinkPop) {
      el.btnNotepadCloseLinkPop.addEventListener('click', () => { el.notepadLinkPopup.hidden = true; });
    }

    if (el.notepadToolbar) {
      el.notepadToolbar.addEventListener('mousedown', (e) => {
        // Keep editor selection intact when tapping formatting buttons
        if (e.target.closest('.np-tool-btn')) e.preventDefault();
      });
      el.notepadToolbar.addEventListener('click', (e) => {
        const btn = e.target.closest('.np-tool-btn');
        if (!btn) return;
        if (btn.dataset.cmd) {
          execNotepadCmd(btn.dataset.cmd);
        } else if (btn.dataset.block) {
          execNotepadCmd('formatBlock', btn.dataset.block);
        }
      });
    }
    if (el.btnNotepadChecklist) {
      el.btnNotepadChecklist.addEventListener('click', () => {
        execNotepadCmd('insertHTML', '<p>☐ </p>');
      });
    }
    if (el.btnNotepadLink) {
      el.btnNotepadLink.addEventListener('click', () => {
        saveCurrentSelection();
        const selText = window.getSelection ? window.getSelection().toString().trim() : '';
        el.npLinkUrlInput.value = '';
        el.npLinkTextInput.value = selText;
        if (el.linkDialog.showModal) el.linkDialog.showModal();
        else el.linkDialog.setAttribute('open', '');
      });
    }
    if (el.btnConfirmInsertLink) {
      el.btnConfirmInsertLink.addEventListener('click', () => {
        if (insertNotepadLink(el.npLinkUrlInput.value, el.npLinkTextInput.value)) {
          el.linkDialog.close();
        }
      });
    }
    if (el.btnNotepadFontDown) {
      el.btnNotepadFontDown.addEventListener('click', () => {
        bState.notepadFontStep = Math.max(0, bState.notepadFontStep - 1);
        applyNotepadFontSize();
        saveAllLocal();
      });
    }
    if (el.btnNotepadFontUp) {
      el.btnNotepadFontUp.addEventListener('click', () => {
        bState.notepadFontStep = Math.min(NP_FONT_SIZES.length - 1, bState.notepadFontStep + 1);
        applyNotepadFontSize();
        saveAllLocal();
      });
    }
    if (el.btnNotepadCopy) {
      el.btnNotepadCopy.addEventListener('click', () => {
        const title = el.notepadTitleInput.value.trim();
        const body = (el.notepadEditor.innerText || '').trim();
        const full = title ? `${title}\n\n${body}` : body;
        copyToClipboard(full, 'Текстот од Бележникот е копиран!');
      });
    }
    if (el.btnNotepadExport) {
      el.btnNotepadExport.addEventListener('click', () => {
        flushNotepadAutoSave();
        if (el.exportDialog.showModal) el.exportDialog.showModal();
        else el.exportDialog.setAttribute('open', '');
      });
    }
    if (el.btnExpDocHtml) {
      el.btnExpDocHtml.addEventListener('click', () => {
        const doc = getActiveDoc();
        const htmlDoc = `<!DOCTYPE html><html lang="mk"><head><meta charset="UTF-8"><title>${escapeHtml(doc.title)}</title><style>body{font-family:Arial,sans-serif;max-width:780px;margin:24px auto;padding:0 16px;line-height:1.6;}h1{border-bottom:1px solid #ddd;padding-bottom:8px;}</style></head><body><h1>${escapeHtml(doc.title)}</h1>${doc.html || ''}</body></html>`;
        downloadFile(safeFilename(doc.title, 'html'), htmlDoc, 'text/html;charset=utf-8');
        el.exportDialog.close();
        showToast('Извезен документ (.html)!');
      });
    }
    if (el.btnExpDocTxt) {
      el.btnExpDocTxt.addEventListener('click', () => {
        const doc = getActiveDoc();
        const plain = `${doc.title}\n${'='.repeat(Math.min(40, doc.title.length))}\n\n${el.notepadEditor.innerText || ''}`;
        downloadFile(safeFilename(doc.title, 'txt'), plain, 'text/plain;charset=utf-8');
        el.exportDialog.close();
        showToast('Извезен чист текст (.txt)!');
      });
    }
    if (el.btnExpFullBackup) {
      el.btnExpFullBackup.addEventListener('click', () => {
        const d = new Date();
        const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        downloadFile(`priracnik-beleski-backup-${stamp}.json`, JSON.stringify(buildPersistPayload(), null, 2), 'application/json;charset=utf-8');
        el.exportDialog.close();
        showToast('Извезена целосна резервна копија (.json)!');
      });
    }
    if (el.btnNotepadImport && el.notepadImportFile) {
      el.btnNotepadImport.addEventListener('click', () => {
        el.notepadImportFile.value = '';
        el.notepadImportFile.click();
      });
      el.notepadImportFile.addEventListener('change', () => {
        if (el.notepadImportFile.files && el.notepadImportFile.files[0]) {
          handleNotepadImport(el.notepadImportFile.files[0]);
        }
      });
    }

    // ---- TAB 3: REMINDERS ----
    if (el.btnEnableNotif) {
      el.btnEnableNotif.addEventListener('click', async () => {
        if (el.btnEnableNotif.dataset.mode === 'test') {
          dispatchReminderNotification('Тест известување — Прирачник', 'Системските известувања за Потсетникот работат уредно!', 'test-notif');
          showToast('Испратено тест известување!');
          return;
        }
        if ('Notification' in window) {
          try {
            const res = await Notification.requestPermission();
            updateNotifUi();
            if (res === 'granted') {
              showToast('✓ Известувањата се успешно вклучени!');
            }
          } catch {}
        }
      });
    }

    let remSearchTimer = null;
    if (el.remSearchInput) {
      el.remSearchInput.addEventListener('input', () => {
        bState.remQuery = el.remSearchInput.value;
        clearTimeout(remSearchTimer);
        remSearchTimer = setTimeout(renderReminders, 90);
      });
    }
    if (el.remBtnClear) {
      el.remBtnClear.addEventListener('click', () => {
        bState.remQuery = '';
        el.remSearchInput.value = '';
        renderReminders();
      });
    }
    if (el.btnAddReminder) el.btnAddReminder.addEventListener('click', () => openReminderModal(null));
    if (el.btnEmptyAddRem) el.btnEmptyAddRem.addEventListener('click', () => openReminderModal(null));

    if (el.remCategoryChips) {
      el.remCategoryChips.addEventListener('click', (e) => {
        if (e.target.closest('#btnRemAddCatChip')) {
          openNewCategoryModal('reminders');
          return;
        }
        const delBtn = e.target.closest('[data-del-rcat]');
        if (delBtn) {
          const cat = delBtn.dataset.delRcat;
          if (!confirm(`Да се избрише категоријата „${cat}“? Потсетниците ќе преминат во „Останато“.`)) return;
          bState.remCategories = bState.remCategories.filter((c) => c !== cat);
          for (const r of bState.reminders) if (r.category === cat) r.category = 'Останато';
          if (bState.remCategory === cat) bState.remCategory = '';
          saveAllLocal();
          renderReminders();
          showToast(`Избришана категорија „${cat}“`);
          return;
        }
        const btn = e.target.closest('[data-rcat]');
        if (!btn) return;
        bState.remCategory = btn.dataset.rcat;
        renderReminders();
      });
    }

    if (el.remStatusTabs) {
      el.remStatusTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-rstatus]');
        if (!btn) return;
        bState.remStatus = btn.dataset.rstatus;
        renderReminders();
      });
    }

    if (el.remViewSwitcher) {
      el.remViewSwitcher.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-rview]');
        if (!btn) return;
        bState.remView = btn.dataset.rview;
        saveAllLocal();
        renderReminders();
      });
    }

    if (el.remContainer) {
      el.remContainer.addEventListener('click', (e) => {
        const chk = e.target.closest('[data-toggle-rem]');
        if (chk) {
          e.stopPropagation();
          const rem = bState.reminders.find((r) => r.id === chk.dataset.toggleRem);
          if (rem) {
            rem.completed = !rem.completed;
            rem.updatedAt = Date.now();
            saveAllLocal();
            renderReminders();
            showToast(rem.completed ? '✓ Означено како завршено!' : 'Вратено во активни потсетници.');
          }
          return;
        }
        const item = e.target.closest('[data-open-rem]');
        if (item) openReminderModal(item.dataset.openRem);
      });
    }

    // Reminder Modal controls
    if (el.remPriorityPicker) {
      el.remPriorityPicker.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-prio]');
        if (!btn) return;
        bState.remModalPriority = btn.dataset.prio;
        syncRemPriorityPicker();
      });
    }
    if (el.remColorSwatches) {
      el.remColorSwatches.addEventListener('click', (e) => {
        const sw = e.target.closest('[data-rcolor]');
        if (!sw) return;
        bState.remModalColor = sw.dataset.rcolor;
        renderRemColorSwatches();
      });
    }
    if (el.btnRemInlineNewCat) {
      el.btnRemInlineNewCat.addEventListener('click', () => openNewCategoryModal('remModal'));
    }
    if (el.btnRemSave) el.btnRemSave.addEventListener('click', saveReminderFromModal);
    if (el.btnRemDelete) {
      el.btnRemDelete.addEventListener('click', () => {
        const id = el.remEditId.value;
        if (!id) return;
        if (!confirm('Дали сигурно сакате да го избришете овој потсетник?')) return;
        bState.reminders = bState.reminders.filter((r) => r.id !== id);
        saveAllLocal();
        renderReminders();
        el.reminderDialog.close();
        showToast('Потсетникот е избришан.');
      });
    }
    if (el.btnRemExportIcs) {
      el.btnRemExportIcs.addEventListener('click', () => {
        const rem = bState.reminders.find((r) => r.id === el.remEditId.value);
        if (rem) exportReminderAsIcs(rem);
      });
    }

    // Custom Category Modal
    if (el.btnConfirmNewCat) el.btnConfirmNewCat.addEventListener('click', confirmNewCategory);
    if (el.bCatNameInput) {
      el.bCatNameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          confirmNewCategory();
        }
      });
    }

    // Listen for SW notification click to open Reminders tab directly
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'OPEN_REMINDERS_TAB') {
          setActiveTab('reminders');
        }
      });
    }

    // Flush Notepad before tab hide & check due reminders on resume
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (bState.activeTab === 'notepad') flushNotepadAutoSave();
      } else {
        checkDueReminders();
      }
    });
  }

  // ------------------------------------------------------------------------
  // 12. Init & Public Hook for app.js
  // ------------------------------------------------------------------------
  async function initBeleski() {
    if (bState.initialized) return;
    bState.initialized = true;
    setupEventListeners();
    await loadAllLocal();
    setActiveTab(bState.activeTab);
    checkDueReminders();
    setInterval(checkDueReminders, 15000);
  }

  window.PRIRACNIK_BELESKI = {
    onEnter(forcedTab) {
      initBeleski().then(() => {
        setActiveTab(forcedTab || bState.activeTab);
        checkDueReminders();
      });
    },
    openTab(tabName) {
      initBeleski().then(() => setActiveTab(tabName));
    }
  };

  // Boot immediately so home counts and background reminder notifications work right away!
  initBeleski();
})();
