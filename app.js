/* ==========================================================================
   Сообраќаен Потсетник — Offline Mobile Web App (Android & iPhone)
   100% Local Database (Word Potsetnik + Original CSV Laws) + IndexedDB + PWA
   ========================================================================== */

(function () {
  'use strict';

  const DB = window.POTSETNIK_DB;
  const ADV = window.ADVANCED_DB;
  const GUIDES = window.GUIDES_DB;
  const PRAVILNICI = window.PRAVILNICI_DB;
  const ZNACI = window.ZNACI_DB;
  const LAWS = window.LAWS_DB;

  if (!DB || !LAWS) {
    document.getElementById('resultsCount').textContent =
      'Грешка: Локалната база не може да се вчита.';
    return;
  }

  // ------------------------------------------------------------------------
  // 1. State & Local Persistence
  // ------------------------------------------------------------------------
  const STORAGE_FAVS = 'potsetnik_favs_v1';
  const STORAGE_ADV_FAVS = 'potsetnik_adv_favs_v1';
  const STORAGE_FONT = 'potsetnik_font_v1';
  const STORAGE_DOC_FONT = 'potsetnik_doc_font_v1';
  const STORAGE_SCHEME = 'color-scheme';
  const STORAGE_VIEW = 'potsetnik_view_v1';
  const STORAGE_ADV_VIEW = 'potsetnik_adv_view_v1';
  const STORAGE_HOME_VIEW = 'priracnik_home_view_v1';
  const HOME_VIEW_MODES = [
    { id: 'expanded', label: 'Проширени картички' },
    { id: 'compact',  label: 'Картички (без опис)' },
    { id: 'list',     label: 'Листа' },
    { id: 'icons',    label: 'Големи икони' }
  ];
  const EUR_TO_MKD = 61.6;

  function loadFavSet(storageKey) {
    try {
      const raw = localStorage.getItem(storageKey);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  }

  function saveFavSet(storageKey, favSet) {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...favSet]));
    } catch {}
  }

  function loadFavs() {
    return loadFavSet(STORAGE_FAVS);
  }

  function saveFavs(favSet) {
    saveFavSet(STORAGE_FAVS, favSet);
  }

  function loadViewMode(storageKey) {
    try {
      const v = localStorage.getItem(storageKey);
      return (v === 'cards' || v === 'table' || v === 'compact') ? v : 'cards';
    } catch {
      return 'cards';
    }
  }

  const state = {
    activePage: 'home',      // 'home' | 'potsetnik' | 'napreden' | 'zanas'
    query: '',
    lawFilter: 'all',        // 'all' | 'zbsp' | 'zv' | 'zlk_jrm'
    categoryKey: '',         // '' or `${law}::${categoryName}`
    measureFilter: '',       // '' | 'zabrana' | 'odzemanje'
    onlyFavs: false,
    viewMode: loadViewMode(STORAGE_VIEW),
    favorites: loadFavs(),
    collapsedCats: new Set(),
    fontStep: (() => {
      try {
        const v = parseInt(localStorage.getItem(STORAGE_FONT), 10);
        return Number.isNaN(v) ? 1 : Math.min(4, Math.max(0, v));
      } catch {
        return 1;
      }
    })(),
    dialogHistory: [],       // Stack for cross-reference navigation inside modal
    currentDialogCopyText: '',
    currentDialogItemId: null,
    currentDialogSource: null, // 'potsetnik' | 'napreden' | null
    dialogReturnTo: null,      // { page, scrollY } when opened from Action Control Plans
    catDialogMode: 'potsetnik' // 'potsetnik' | 'napreden'
  };

  // Completely independent state for Напреден потсетник (does not touch Потсетник)
  const advState = {
    query: '',
    lawFilter: 'all',        // 'all' | 'zbsp' | 'zv' | 'zlk_jrm'
    categoryKey: '',         // '' or `${law}::${categoryName}`
    onlyFines: false,
    onlyBan: false,
    onlyFavs: false,
    viewMode: loadViewMode(STORAGE_ADV_VIEW),
    favorites: loadFavSet(STORAGE_ADV_FAVS),
    collapsedCats: new Set(),
    hasRendered: false
  };

  const FONT_SIZES = ['0.95rem', '1.08rem', '1.22rem', '1.36rem', '1.52rem'];
  const DOC_FONT_STEPS = [
    { size: '0.88rem', pct: '85%' },
    { size: '1.02rem', pct: '100%' },
    { size: '1.16rem', pct: '115%' },
    { size: '1.30rem', pct: '130%' },
    { size: '1.44rem', pct: '145%' },
    { size: '1.58rem', pct: '160%' }
  ];

  // Independent state for in-app document readers (Поважни изрази & Постапка на УПС)
  const guideState = {
    docFontStep: (() => {
      try {
        const v = parseInt(localStorage.getItem(STORAGE_DOC_FONT), 10);
        return Number.isNaN(v) ? 1 : Math.min(DOC_FONT_STEPS.length - 1, Math.max(0, v));
      } catch {
        return 1;
      }
    })(),
    izraziQuery: '',
    izraziRendered: false,
    postapkaQuery: '',
    postapkaSectionId: '', // '' = all sections
    activePlanId: '',      // '' = all 8 action plans
    postapkaRendered: false
  };

  // ------------------------------------------------------------------------
  // 2. Macedonian Cyrillic <-> Latin Smart Search Normalization
  // ------------------------------------------------------------------------
  const DIGRAPH_MAP = [
    ['dzh', 'џ'], ['dž', 'џ'], ['dj', 'џ'],
    ['gj', 'ѓ'], ['kj', 'ќ'], ['lj', 'љ'], ['nj', 'њ'],
    ['dz', 'ѕ'], ['zh', 'ж'], ['ch', 'ч'], ['sh', 'ш']
  ];

  const CHAR_MAP = {
    a: 'а', b: 'б', v: 'в', g: 'г', d: 'д', e: 'е', z: 'з', i: 'и',
    j: 'ј', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', r: 'р',
    s: 'с', t: 'т', u: 'у', f: 'ф', h: 'х', c: 'ц',
    'ž': 'ж', 'č': 'ч', 'š': 'ш', 'ć': 'ќ', 'đ': 'ѓ', 'w': 'в', 'y': 'ј'
  };

  function toCanonicalCyrillic(str) {
    if (!str) return '';
    let s = String(str).toLowerCase();
    for (const [lat, cyr] of DIGRAPH_MAP) {
      if (s.includes(lat)) s = s.split(lat).join(cyr);
    }
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      out += CHAR_MAP[ch] || ch;
    }
    return out
      .replace(/[„“”"«»'’`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Expand common police abbreviations in the Word doc for search indexing
  const ABBREV_SYNONYMS = [
    [/(?:^|\s)вд(?=\s|$)/g, ' вд возачка дозвола '],
    [/(?:^|\s)л\.?\s*е\.?\s*в\.?(?=\s|$)/g, ' лев лесно електрично возило тротинет '],
    [/тротинет/g, 'тротинет лесно електрично возило лев'],
    [/(?:^|\s)мв(?=\s|$)/g, ' мв моторно возило '],
    [/(?:^|\s)тмв(?=\s|$)/g, ' тмв товарно моторно возило камион '],
    [/(?:^|\s)упс(?=\s|$)/g, ' упс полициски службеник полиција '],
    [/(?:^|\s)сн(?=\s|$)/g, ' сн сообраќајна незгода несреќа '],
    [/(?:^|\s)лк(?=\s|$)/g, ' лк лична карта легитимирање '],
    [/(?:^|\s)јрм(?=\s|$)/g, ' јрм јавен ред и мир '],
    [/(?:^|\s)сооб\.?(?=\s|$)/g, ' сооб сообраќаен сообраќајна сообраќај '],
    [/(?:^|\s)рег\.?(?=\s|$)/g, ' рег регистарски регистрација таблички таблици '],
    [/(?:^|\s)техн?\.?(?=\s|$)/g, ' техн технички преглед '],
    [/жмигвец|жмиг/g, 'жмигвец жмигавец покажувач на правец трепкач']
  ];

  function expandSynonyms(canonicalText) {
    let extra = canonicalText;
    for (const [re, rep] of ABBREV_SYNONYMS) {
      if (re.test(canonicalText)) extra += ' ' + rep;
    }
    return extra;
  }

  // Pre-index all 186 curated Word reminder items for 0ms instant filtering
  const indexedItems = DB.items.map((item, idx) => {
    const officialArt = LAWS[item.law]?.[item.articleKey] || null;
    const artNoHyphen = item.articleKey.replace(/-/g, '');
    const rawParts = [
      item.citation,
      item.wordArticle,
      item.articleKey,
      artNoHyphen,
      `член ${item.articleKey}`,
      `член ${artNoHyphen}`,
      item.stav ? `${item.articleKey} ст ${item.stav}` : '',
      item.stav ? `${artNoHyphen} ст ${item.stav}` : '',
      item.stav ? `${item.articleKey} ${item.stav}` : '',
      item.summary,
      item.category,
      item.lawLabel,
      officialArt ? officialArt.lawName : '',
      item.fine,
      item.ban,
      item.banShort,
      item.template || '',
      item.legalRef || '',
      item.opNote || '',
      officialArt ? officialArt.title : ''
    ].join(' ');

    const canonical = expandSynonyms(toCanonicalCyrillic(rawParts));
    return {
      ...item,
      _idx: idx,
      _artCanon: toCanonicalCyrillic(item.articleKey),
      _artNoHyphen: toCanonicalCyrillic(artNoHyphen),
      _summaryCanon: toCanonicalCyrillic(item.summary),
      _catCanon: toCanonicalCyrillic(item.category),
      _searchBlob: canonical,
      _hasOfficialText: Boolean(officialArt)
    };
  });

  // Pre-index metadata for all 658 articles in Напреден потсетник (full text indexed lazily on first search)
  const indexedAdvItems = (ADV && ADV.items ? ADV.items : []).map((item, idx) => {
    const officialArt = LAWS[item.law]?.[item.articleKey] || null;
    const artNoHyphen = item.articleKey.replace(/-/g, '');
    const metaParts = [
      item.citation,
      item.articleKey,
      artNoHyphen,
      `член ${item.articleKey}`,
      `член ${artNoHyphen}`,
      item.title,
      item.category,
      (item.tags || []).join(' '),
      item.glava,
      item.poglavje,
      item.lawLabel,
      officialArt ? officialArt.lawName : '',
      item.fine,
      item.fineShort,
      item.hasBan ? 'забрана за управување забрана' : ''
    ].join(' ');

    return {
      ...item,
      _idx: idx,
      _artCanon: toCanonicalCyrillic(item.articleKey),
      _artNoHyphen: toCanonicalCyrillic(artNoHyphen),
      _titleCanon: toCanonicalCyrillic(item.title),
      _catCanon: toCanonicalCyrillic(`${item.category} ${(item.tags || []).join(' ')} ${item.poglavje}`),
      _metaBlob: expandSynonyms(toCanonicalCyrillic(metaParts)),
      _fullTextCanon: null
    };
  });

  let advFullTextReady = false;
  function ensureAdvFullTextIndexed() {
    if (advFullTextReady) return;
    advFullTextReady = true;
    for (const item of indexedAdvItems) {
      const art = LAWS[item.law]?.[item.articleKey];
      item._fullTextCanon = art && art.text ? toCanonicalCyrillic(art.text) : '';
    }
  }

  // ------------------------------------------------------------------------
  // 3. DOM References
  // ------------------------------------------------------------------------
  const dom = {
    pageHome: document.getElementById('pageHome'),
    pagePotsetnik: document.getElementById('pagePotsetnik'),
    pageAdvanced: document.getElementById('pageAdvanced'),
    pagePostapka: document.getElementById('pagePostapka'),
    pagePravilnici: document.getElementById('pagePravilnici'),
    pageZnaci: document.getElementById('pageZnaci'),
    pageBeleski: document.getElementById('pageBeleski'),
    pageAbout: document.getElementById('pageAbout'),
    btnHomeLayoutToggle: document.getElementById('btnHomeLayoutToggle'),
    bottomNav: document.getElementById('bottomNav'),
    homeStatTotal: document.getElementById('homeStatTotal'),
    homeStatLaws: document.getElementById('homeStatLaws'),
    homeTagZbsp: document.getElementById('homeTagZbsp'),
    homeTagZv: document.getElementById('homeTagZv'),
    homeTagZlk: document.getElementById('homeTagZlk'),
    homeTagKz: document.getElementById('homeTagKz'),
    homeAdvTagZbsp: document.getElementById('homeAdvTagZbsp'),
    homeAdvTagZv: document.getElementById('homeAdvTagZv'),
    homeAdvTagZlk: document.getElementById('homeAdvTagZlk'),
    homeAdvTagKz: document.getElementById('homeAdvTagKz'),
    homeIzraziCount: document.getElementById('homeIzraziCount'),
    homePostapkaCount: document.getElementById('homePostapkaCount'),
    homePlanoviCount: document.getElementById('homePlanoviCount'),
    homePravilniciCount: document.getElementById('homePravilniciCount'),
    homeZnaciCount: document.getElementById('homeZnaciCount'),
    homeFavLabel: document.getElementById('homeFavLabel'),
    aboutVersion: document.getElementById('aboutVersion'),
    dbStatusEls: document.querySelectorAll('.js-db-status'),
    themeButtons: document.querySelectorAll('.js-theme-toggle'),
    docFontDownBtns: document.querySelectorAll('.js-doc-font-down'),
    docFontUpBtns: document.querySelectorAll('.js-doc-font-up'),
    docFontResetBtns: document.querySelectorAll('.js-doc-font-reset'),

    // Combined Reader Page (Постапка за превземање на УПС и поважни изрази)
    postapkaSubtitle: document.getElementById('postapkaSubtitle'),
    postapkaSearchInput: document.getElementById('postapkaSearchInput'),
    postapkaBtnClear: document.getElementById('postapkaBtnClear'),
    postapkaChips: document.getElementById('postapkaChips'),
    postapkaContainer: document.getElementById('postapkaContainer'),
    postapkaEmptyState: document.getElementById('postapkaEmptyState'),
    postapkaBtnReset: document.getElementById('postapkaBtnReset'),

    // Pravilnici (In-App Offline PDF Reader)
    pravilniciListView: document.getElementById('pravilniciListView'),
    pravilniciReaderView: document.getElementById('pravilniciReaderView'),
    pravilniciSubtitle: document.getElementById('pravilniciSubtitle'),
    pravilniciSearchInput: document.getElementById('pravilniciSearchInput'),
    pravilniciBtnClear: document.getElementById('pravilniciBtnClear'),
    pravilniciContainer: document.getElementById('pravilniciContainer'),
    pravilniciEmptyState: document.getElementById('pravilniciEmptyState'),
    pravilniciBtnReset: document.getElementById('pravilniciBtnReset'),
    pdfOfflineStatus: document.getElementById('pdfOfflineStatus'),
    pdfOfflineSub: document.getElementById('pdfOfflineSub'),
    btnPdfBackToList: document.getElementById('btnPdfBackToList'),
    pdfReaderTitle: document.getElementById('pdfReaderTitle'),
    pdfReaderMeta: document.getElementById('pdfReaderMeta'),
    btnPdfZoomOut: document.getElementById('btnPdfZoomOut'),
    btnPdfZoomReset: document.getElementById('btnPdfZoomReset'),
    btnPdfZoomIn: document.getElementById('btnPdfZoomIn'),
    btnPdfDownload: document.getElementById('btnPdfDownload'),
    pdfDocSearchInput: document.getElementById('pdfDocSearchInput'),
    pdfDocBtnClear: document.getElementById('pdfDocBtnClear'),
    btnPdfFind: document.getElementById('btnPdfFind'),
    pdfMatchBar: document.getElementById('pdfMatchBar'),
    pdfMatchCount: document.getElementById('pdfMatchCount'),
    btnPdfMatchPrev: document.getElementById('btnPdfMatchPrev'),
    btnPdfMatchNext: document.getElementById('btnPdfMatchNext'),
    btnPdfPrevPage: document.getElementById('btnPdfPrevPage'),
    btnPdfNextPage: document.getElementById('btnPdfNextPage'),
    pdfPageInput: document.getElementById('pdfPageInput'),
    pdfTotalPages: document.getElementById('pdfTotalPages'),
    pdfPageSlider: document.getElementById('pdfPageSlider'),
    btnPdfNight: document.getElementById('btnPdfNight'),
    btnPdfRotate: document.getElementById('btnPdfRotate'),
    btnPdfBookmark: document.getElementById('btnPdfBookmark'),
    btnPdfCopyPage: document.getElementById('btnPdfCopyPage'),
    btnPdfFullscreen: document.getElementById('btnPdfFullscreen'),
    btnPdfExitFullscreen: document.getElementById('btnPdfExitFullscreen'),
    pdfBookmarksBar: document.getElementById('pdfBookmarksBar'),
    pdfSnippetBox: document.getElementById('pdfSnippetBox'),
    pdfLoading: document.getElementById('pdfLoading'),
    pdfLoadingText: document.getElementById('pdfLoadingText'),
    pdfCanvasScroll: document.getElementById('pdfCanvasScroll'),
    pdfCanvas: document.getElementById('pdfCanvas'),

    // Сообраќајни Знаци page & detail modal
    znaciSubtitle: document.getElementById('znaciSubtitle'),
    znaciSearchInput: document.getElementById('znaciSearchInput'),
    znaciBtnClear: document.getElementById('znaciBtnClear'),
    znaciChips: document.getElementById('znaciChips'),
    znaciResultsCount: document.getElementById('znaciResultsCount'),
    znaciViewSwitcher: document.getElementById('znaciViewSwitcher'),
    znaciOfflineBar: document.getElementById('znaciOfflineBar'),
    znaciOfflineStatus: document.getElementById('znaciOfflineStatus'),
    znaciOfflineSub: document.getElementById('znaciOfflineSub'),
    znaciContainer: document.getElementById('znaciContainer'),
    znaciEmptyState: document.getElementById('znaciEmptyState'),
    znaciBtnReset: document.getElementById('znaciBtnReset'),
    signDialog: document.getElementById('signDialog'),
    signDialogCatPill: document.getElementById('signDialogCatPill'),
    signDialogTitle: document.getElementById('signDialogTitle'),
    signDialogBody: document.getElementById('signDialogBody'),
    btnSignOpenPdfTop: document.getElementById('btnSignOpenPdfTop'),
    signPdfPageTop: document.getElementById('signPdfPageTop'),
    btnSignOpenPdf: document.getElementById('btnSignOpenPdf'),
    signPdfPageBtn: document.getElementById('signPdfPageBtn'),
    btnCopySign: document.getElementById('btnCopySign'),

    searchInput: document.getElementById('searchInput'),
    btnClearSearch: document.getElementById('btnClearSearch'),
    lawTabs: document.getElementById('lawTabs'),
    countAll: document.getElementById('countAll'),
    countZbsp: document.getElementById('countZbsp'),
    countZv: document.getElementById('countZv'),
    countZlk: document.getElementById('countZlk'),
    countKz: document.getElementById('countKz'),
    chipCategory: document.getElementById('chipCategory'),
    chipCategoryLabel: document.getElementById('chipCategoryLabel'),
    chipBan: document.getElementById('chipBan'),
    chipSeizure: document.getElementById('chipSeizure'),
    chipFav: document.getElementById('chipFav'),
    favCountBadge: document.getElementById('favCountBadge'),
    chipReset: document.getElementById('chipReset'),
    resultsCount: document.getElementById('resultsCount'),
    viewSwitcher: document.getElementById('viewSwitcher'),
    entriesContainer: document.getElementById('entriesContainer'),
    emptyState: document.getElementById('emptyState'),
    btnEmptyReset: document.getElementById('btnEmptyReset'),
    btnScrollTop: document.getElementById('btnScrollTop'),
    btnCategories: document.getElementById('btnCategories'),

    // Advanced Potsetnik Page elements (completely isolated from Потсетник)
    advSubtitle: document.getElementById('advSubtitle'),
    advBtnCategories: document.getElementById('advBtnCategories'),
    advSearchInput: document.getElementById('advSearchInput'),
    advBtnClearSearch: document.getElementById('advBtnClearSearch'),
    advLawTabs: document.getElementById('advLawTabs'),
    advCountAll: document.getElementById('advCountAll'),
    advCountZbsp: document.getElementById('advCountZbsp'),
    advCountZv: document.getElementById('advCountZv'),
    advCountZlk: document.getElementById('advCountZlk'),
    advCountKz: document.getElementById('advCountKz'),
    advChipCategory: document.getElementById('advChipCategory'),
    advChipCategoryLabel: document.getElementById('advChipCategoryLabel'),
    advChipFines: document.getElementById('advChipFines'),
    advChipBan: document.getElementById('advChipBan'),
    advChipFav: document.getElementById('advChipFav'),
    advFavCountBadge: document.getElementById('advFavCountBadge'),
    advChipReset: document.getElementById('advChipReset'),
    advResultsCount: document.getElementById('advResultsCount'),
    advViewSwitcher: document.getElementById('advViewSwitcher'),
    advEntriesContainer: document.getElementById('advEntriesContainer'),
    advEmptyState: document.getElementById('advEmptyState'),
    advBtnEmptyReset: document.getElementById('advBtnEmptyReset'),

    // Dialogs
    lawDialog: document.getElementById('lawDialog'),
    lawDialogLawPill: document.getElementById('lawDialogLawPill'),
    lawDialogTitle: document.getElementById('lawDialogTitle'),
    lawDialogBody: document.getElementById('lawDialogBody'),
    btnLawBack: document.getElementById('btnLawBack'),
    btnFontDown: document.getElementById('btnFontDown'),
    btnFontUp: document.getElementById('btnFontUp'),
    btnDialogFav: document.getElementById('btnDialogFav'),
    btnCopyArticle: document.getElementById('btnCopyArticle'),

    catDialog: document.getElementById('catDialog'),
    catDialogBody: document.getElementById('catDialogBody'),

    // About & Home Install elements
    infoStatsGrid: document.getElementById('infoStatsGrid'),
    idbStatusNote: document.getElementById('idbStatusNote'),
    btnInstallPwa: document.getElementById('btnInstallPwa'),
    btnHomeInstallPwa: document.getElementById('btnHomeInstallPwa'),
    installHelpDialog: document.getElementById('installHelpDialog'),
    installHelpSubtitle: document.getElementById('installHelpSubtitle'),
    installHelpSteps: document.getElementById('installHelpSteps'),

    toast: document.getElementById('toast')
  };

  // ------------------------------------------------------------------------
  // 4. Utilities (HTML escaping, toast, clipboard, font size)
  // ------------------------------------------------------------------------
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let toastTimer = null;
  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.hidden = true;
    }, 2200);
  }

  async function copyText(text, successMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast(successMsg || 'Копирано!');
    } catch {
      showToast('Неуспешно копирање');
    }
  }

  function applyFontSize() {
    document.documentElement.style.setProperty('--reader-font-size', FONT_SIZES[state.fontStep]);
    try {
      localStorage.setItem(STORAGE_FONT, String(state.fontStep));
    } catch {}
  }

  function applyDocFontSize() {
    const step = DOC_FONT_STEPS[guideState.docFontStep] || DOC_FONT_STEPS[1];
    document.documentElement.style.setProperty('--doc-font-size', step.size);
    dom.docFontResetBtns.forEach(btn => {
      btn.textContent = step.pct;
    });
    dom.docFontDownBtns.forEach(btn => {
      btn.disabled = guideState.docFontStep <= 0;
    });
    dom.docFontUpBtns.forEach(btn => {
      btn.disabled = guideState.docFontStep >= DOC_FONT_STEPS.length - 1;
    });
    try {
      localStorage.setItem(STORAGE_DOC_FONT, String(guideState.docFontStep));
    } catch {}
  }

  function formatMkdInt(value) {
    const rounded = Math.round(value);
    return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function parseEurAmount(str) {
    // Handle Macedonian thousands dot (e.g. 1.000, 10.000) vs decimal comma/dot
    if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(str)) {
      return parseFloat(str.replace(/\./g, '').replace(',', '.'));
    }
    return parseFloat(str.replace(',', '.'));
  }

  // Convert any EUR fine string (e.g. "250 €", "15/35 €", "15–30 €",
  // "100–1.000 €, 1.000–10.000 €", "300-500 € (ако е во група 700-1500 €)")
  // to approximate MKD at 1 EUR = 61.6 MKD
  function convertEurFineToMkd(fineStr) {
    if (!fineStr) return '';
    const numRe = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?/;
    const fullRe = new RegExp(
      `(${numRe.source})\\s*([-–/])\\s*(${numRe.source})\\s*€|(${numRe.source})\\s*€`,
      'g'
    );
    const converted = fineStr.replace(fullRe, (_, a, sep, b, single) => {
      if (single !== undefined) {
        const val = parseEurAmount(single);
        return `${formatMkdInt(val * EUR_TO_MKD)} ден.`;
      }
      const v1 = parseEurAmount(a);
      const v2 = parseEurAmount(b);
      const niceSep = sep === '/' ? ' / ' : '–';
      return `${formatMkdInt(v1 * EUR_TO_MKD)}${niceSep}${formatMkdInt(v2 * EUR_TO_MKD)} ден.`;
    });
    if (converted === fineStr) return '';
    return `≈ ${converted.replace(/\s*\(/g, ' (')}`;
  }

  // ------------------------------------------------------------------------
  // 5. Color Scheme Toggle (Modern Web Guidance: dark-mode-toggle)
  // ------------------------------------------------------------------------
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const darkMql = window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : { matches: false };

  function syncThemeDom(stored) {
    if (stored === 'light' || stored === 'dark') {
      colorSchemeMeta.content = stored;
      document.documentElement.setAttribute('data-theme', stored);
    } else {
      colorSchemeMeta.content = 'light dark';
      document.documentElement.removeAttribute('data-theme');
    }
  }

  function getStoredScheme() {
    try {
      const v = localStorage.getItem(STORAGE_SCHEME);
      return v === 'light' || v === 'dark' ? v : null;
    } catch {
      return null;
    }
  }

  function getRenderedScheme() {
    const stored = getStoredScheme();
    if (stored) return stored;
    return darkMql.matches ? 'dark' : 'light';
  }

  function toggleColorScheme() {
    const current = getRenderedScheme();
    const target = current === 'dark' ? 'light' : 'dark';
    const system = darkMql.matches ? 'dark' : 'light';
    try {
      if (target === system) {
        localStorage.removeItem(STORAGE_SCHEME);
        syncThemeDom(null);
      } else {
        localStorage.setItem(STORAGE_SCHEME, target);
        syncThemeDom(target);
      }
    } catch {
      syncThemeDom(target);
    }
    showToast(target === 'dark' ? 'Ноќна (темна) тема' : 'Дневна (светла) тема');
  }

  syncThemeDom(getStoredScheme());
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_SCHEME) syncThemeDom(getStoredScheme());
  });
  darkMql.addEventListener('change', () => {
    if (!getStoredScheme()) syncThemeDom(null);
  });

  // ------------------------------------------------------------------------
  // 6. Native <dialog> Fallbacks (legacy showModal + iOS Safari closedby="any")
  // ------------------------------------------------------------------------
  for (const dlg of document.querySelectorAll('dialog')) {
    if (typeof dlg.showModal !== 'function') {
      dlg.classList.add('is-fallback-modal');
      dlg.showModal = function () {
        this.setAttribute('open', '');
        this.open = true;
      };
      dlg.close = function (val) {
        if (val !== undefined) this.returnValue = val;
        this.removeAttribute('open');
        this.open = false;
        this.dispatchEvent(new Event('close'));
      };
      for (const form of dlg.querySelectorAll('form[method="dialog"]')) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          dlg.close();
        });
      }
    }
    dlg.addEventListener('close', () => {
      dlg.returnValue = '';
      if (dlg === dom.lawDialog && state.dialogReturnTo) {
        const ret = state.dialogReturnTo;
        state.dialogReturnTo = null;
        navigateToPage(ret.page, true);
        requestAnimationFrame(() => {
          window.scrollTo({ top: ret.scrollY || 0, behavior: 'auto' });
        });
      }
    });
  }

  if (typeof HTMLDialogElement === 'undefined' || !('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dlg) => {
      const surface = dlg.querySelector('.sheet-surface') || dlg;
      const r = surface.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dlg.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e, dlg);
      });
      dlg.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e, dlg)) {
          dlg.close();
        }
        pressedOutside = false;
      });
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      for (const dlg of document.querySelectorAll('dialog.is-fallback-modal[open]')) {
        dlg.close();
      }
    }
  });

  // ------------------------------------------------------------------------
  // 7. Search & Filtering Engine
  // ------------------------------------------------------------------------
  function matchesLaw(item, lawFilter) {
    if (lawFilter === 'all') return true;
    if (lawFilter === 'zlk_jrm') return item.law === 'zlk' || item.law === 'zppjrm';
    return item.law === lawFilter;
  }

  function scoreItem(item, tokens, rawCanonQuery) {
    if (tokens.length === 0) return 1;

    // Every token must match somewhere in the item's search blob
    for (const tok of tokens) {
      if (!item._searchBlob.includes(tok)) return 0;
    }

    let score = 10;
    // Exact article number match boost (e.g. "35", "103а", "228")
    const qArt = rawCanonQuery.replace(/^чл(?:ен)?\.?\s*/i, '').trim();
    const qArtNoHyphen = qArt.replace(/-/g, '');
    if (item._artCanon === qArt || item._artNoHyphen === qArtNoHyphen) {
      score += 100;
    } else if (
      tokens.length >= 2 &&
      (item._artCanon === tokens[0] || item._artNoHyphen === tokens[0].replace(/-/g, '')) &&
      item.stav && String(item.stav) === tokens[tokens.length - 1]
    ) {
      score += 120;
    } else if (item._artNoHyphen.startsWith(qArtNoHyphen) && /^\d/.test(qArtNoHyphen)) {
      score += 45;
    }

    // Summary direct match boost
    if (item._summaryCanon.includes(rawCanonQuery)) score += 35;
    // Category direct match boost
    if (item._catCanon.includes(rawCanonQuery)) score += 20;

    return score;
  }

  function getFilteredItems() {
    const rawCanon = toCanonicalCyrillic(state.query);
    const cleanedQuery = rawCanon.replace(/[^a-zа-шѓѕјљњќџ0-9\-\/.,\s]/gi, ' ').trim();
    const tokens = cleanedQuery
      ? cleanedQuery.split(/\s+/).filter(t => t && t !== 'чл' && t !== 'член' && t !== 'ст' && t !== 'став')
      : [];

    const matched = [];
    for (const item of indexedItems) {
      if (!matchesLaw(item, state.lawFilter)) continue;
      if (state.categoryKey && `${item.law}::${item.category}` !== state.categoryKey) continue;
      if (state.measureFilter && item.banType !== state.measureFilter) continue;
      if (state.onlyFavs && !state.favorites.has(item.id)) continue;

      const score = scoreItem(item, tokens, cleanedQuery);
      if (score > 0) {
        matched.push({ item, score });
      }
    }

    if (tokens.length > 0) {
      // Keep strong article hits first, otherwise natural document order
      matched.sort((a, b) => b.score - a.score || a.item._idx - b.item._idx);
    }
    return { results: matched.map(m => m.item), tokens };
  }

  // Highlight query matches in visible text safely
  function highlightMatches(text, tokens) {
    const safe = escapeHtml(text);
    if (!tokens || tokens.length === 0) return safe;
    const valid = tokens.filter(t => t.length >= 2).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (valid.length === 0) return safe;
    try {
      const re = new RegExp(`(${valid.join('|')})`, 'gi');
      return safe.replace(re, '<mark class="hl">$1</mark>');
    } catch {
      return safe;
    }
  }

  function hasActiveFilters() {
    return Boolean(
      state.query.trim() ||
      state.lawFilter !== 'all' ||
      state.categoryKey ||
      state.measureFilter ||
      state.onlyFavs
    );
  }

  // ------------------------------------------------------------------------
  // 8. Render Reminder List (Grouped by Word Categories)
  // ------------------------------------------------------------------------
  function renderList() {
    const { results, tokens } = getFilteredItems();

    // Update filter chrome states
    dom.btnClearSearch.hidden = !state.query;
    dom.chipBan.classList.toggle('is-active', state.measureFilter === 'zabrana');
    dom.chipBan.setAttribute('aria-pressed', String(state.measureFilter === 'zabrana'));
    dom.chipSeizure.classList.toggle('is-active', state.measureFilter === 'odzemanje');
    dom.chipSeizure.setAttribute('aria-pressed', String(state.measureFilter === 'odzemanje'));
    dom.chipFav.classList.toggle('is-active', state.onlyFavs);
    dom.chipFav.setAttribute('aria-pressed', String(state.onlyFavs));
    dom.favCountBadge.textContent = state.favorites.size > 0 ? `(${state.favorites.size})` : '';
    dom.chipReset.hidden = !hasActiveFilters();

    if (state.categoryKey) {
      const catName = state.categoryKey.split('::')[1] || '';
      const shortName = catName.length > 22 ? catName.slice(0, 21) + '…' : catName;
      dom.chipCategoryLabel.textContent = shortName;
      dom.chipCategory.classList.add('is-active');
    } else {
      dom.chipCategoryLabel.textContent = 'Категорија: Сите';
      dom.chipCategory.classList.remove('is-active');
    }

    // Results bar
    const totalShown = results.length;
    dom.resultsCount.textContent =
      totalShown === DB.items.length
        ? `Прикажани сите ${totalShown} одредби`
        : `Пронајдени ${totalShown} од ${DB.items.length} одредби`;

    if (totalShown === 0) {
      dom.entriesContainer.innerHTML = '';
      dom.emptyState.hidden = false;
      return;
    }

    dom.emptyState.hidden = true;

    // Sync view switcher active state
    if (dom.viewSwitcher) {
      for (const vb of dom.viewSwitcher.querySelectorAll('.view-btn')) {
        const active = vb.dataset.view === state.viewMode;
        vb.classList.toggle('is-active', active);
        vb.setAttribute('aria-pressed', String(active));
      }
    }

    // Compact List View: flat, high-density list without collapsible category headers
    if (state.viewMode === 'compact') {
      const compactParts = ['<div class="compact-list">'];
      results.forEach((item, idx) => {
        const isFav = state.favorites.has(item.id);
        const isDeferred = idx >= 18;
        const rowClasses = [
          'compact-row',
          isDeferred ? 'is-deferred' : '',
          item.banType === 'zabrana' ? 'has-ban' : '',
          item.banType === 'odzemanje' ? 'has-seizure' : ''
        ].filter(Boolean).join(' ');

        const fineHigh = item.fineNum !== null && item.fineNum >= 250;
        const fineHtml = item.fine
          ? `<span class="table-fine-val${fineHigh ? ' fine-high' : ''}">${escapeHtml(item.fine)}</span>`
          : `<span class="table-fine-val">Мерка</span>`;

        let banInline = '';
        if (item.banType === 'zabrana') {
          banInline = `<span class="compact-ban-inline">🚫 ${escapeHtml(item.banShort || item.ban)}</span>`;
        } else if (item.banType === 'odzemanje') {
          banInline = `<span class="compact-ban-inline is-seizure">⛔ ${escapeHtml(item.banShort || item.ban)}</span>`;
        }

        compactParts.push(`
          <div class="${rowClasses}" data-open-id="${escapeHtml(item.id)}" data-law="${escapeHtml(item.law)}" tabindex="0" role="button" aria-label="${escapeHtml(item.citation)} (${escapeHtml(item.category)}): ${escapeHtml(item.summary)}">
            <div class="compact-main">
              <div class="compact-meta">
                <span class="compact-art">${highlightMatches(item.citation, tokens)}</span>
                <span class="compact-law-dot">${escapeHtml(item.lawLabel)}</span>
                <span class="compact-cat">${highlightMatches(item.category, tokens)}</span>
              </div>
              <div class="compact-text">${highlightMatches(item.summary, tokens)}${banInline}</div>
            </div>
            <div class="compact-right">
              ${fineHtml}
              <button
                type="button"
                class="star-btn${isFav ? ' is-fav' : ''}"
                data-fav-id="${escapeHtml(item.id)}"
                aria-label="${isFav ? 'Отстрани од омилени' : 'Додај во омилени'}"
                aria-pressed="${isFav}"
              >${isFav ? '★' : '☆'}</button>
            </div>
          </div>
        `);
      });
      compactParts.push('</div>');
      dom.entriesContainer.innerHTML = compactParts.join('');
      return;
    }

    // Group results by category while preserving order (for Cards and Table views)
    const groups = [];
    const groupMap = new Map();
    for (const item of results) {
      const key = `${item.law}::${item.category}`;
      let g = groupMap.get(key);
      if (!g) {
        g = { key, law: item.law, lawLabel: item.lawLabel, category: item.category, items: [] };
        groupMap.set(key, g);
        groups.push(g);
      }
      g.items.push(item);
    }

    let cardRenderIndex = 0;
    const htmlParts = [];

    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const g = groups[gIdx];
      const isCollapsed = state.collapsedCats.has(g.key);
      const tagClass =
        g.law === 'zbsp'
          ? 'tag-zbsp'
          : g.law === 'zv'
            ? 'tag-zv'
            : g.law === 'kz'
              ? 'tag-kz'
              : (g.law === 'zlk' || g.law === 'zppjrm')
                ? 'tag-zlk'
                : '';

      htmlParts.push(`
        <section class="category-group${isCollapsed ? ' is-collapsed' : ''}" data-cat-key="${escapeHtml(g.key)}" data-law="${escapeHtml(g.law)}">
          <button type="button" class="category-header" data-toggle-cat="${escapeHtml(g.key)}" aria-expanded="${!isCollapsed}">
            <span class="category-header-left">
              <span class="category-law-tag ${tagClass}">${escapeHtml(g.lawLabel)}</span>
              <span class="category-name">${escapeHtml(g.category)}</span>
            </span>
            <span class="category-header-right">
              <span>${g.items.length}</span>
              <svg class="cat-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </span>
          </button>
      `);

      if (state.viewMode === 'table') {
        const capId = `tbl-cap-${gIdx}`;
        htmlParts.push(`
          <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="${capId}">
            <table class="law-table">
              <caption id="${capId}" class="sr-only">${escapeHtml(g.lawLabel)} — ${escapeHtml(g.category)}</caption>
              <thead>
                <tr>
                  <th scope="col">Член</th>
                  <th scope="col">Прекршок</th>
                  <th scope="col" class="col-fine">Глоба</th>
                  <th scope="col" class="col-star" aria-label="Омилени">★</th>
                </tr>
              </thead>
              <tbody>
        `);

        for (const item of g.items) {
          const isFav = state.favorites.has(item.id);
          const isDeferred = cardRenderIndex >= 14;
          cardRenderIndex++;

          const rowClasses = [
            isDeferred ? 'is-deferred' : '',
            item.banType === 'zabrana' ? 'has-ban' : '',
            item.banType === 'odzemanje' ? 'has-seizure' : ''
          ].filter(Boolean).join(' ');

          const fineHigh = item.fineNum !== null && item.fineNum >= 250;
          const fineHtml = item.fine
            ? `<span class="table-fine-val${fineHigh ? ' fine-high' : ''}">${escapeHtml(item.fine)}</span>`
            : `<span class="table-fine-val">Мерка</span>`;

          const subBadges = [];
          if (item.banType === 'zabrana') {
            subBadges.push(`<span class="measure-pill is-ban">🚫 ${escapeHtml(item.banShort || item.ban)}</span>`);
          } else if (item.banType === 'odzemanje') {
            subBadges.push(`<span class="measure-pill is-seizure">⛔ ${escapeHtml(item.banShort || item.ban)}</span>`);
          }
          if (item.opNote) {
            subBadges.push(`<span class="measure-pill is-note">📝 ${escapeHtml(item.opNote)}</span>`);
          }

          htmlParts.push(`
            <tr class="${rowClasses}" data-open-id="${escapeHtml(item.id)}" tabindex="0" aria-label="${escapeHtml(item.citation)}: ${escapeHtml(item.summary)}">
              <th scope="row">${highlightMatches(item.citation, tokens)}</th>
              <td class="col-desc">
                <div>${highlightMatches(item.summary, tokens)}</div>
                ${subBadges.length ? `<div class="table-sub-badges">${subBadges.join('')}</div>` : ''}
              </td>
              <td class="col-fine">${fineHtml}</td>
              <td class="col-star">
                <button
                  type="button"
                  class="star-btn${isFav ? ' is-fav' : ''}"
                  data-fav-id="${escapeHtml(item.id)}"
                  aria-label="${isFav ? 'Отстрани од омилени' : 'Додај во омилени'}"
                  aria-pressed="${isFav}"
                >${isFav ? '★' : '☆'}</button>
              </td>
            </tr>
          `);
        }

        htmlParts.push('</tbody></table></div>');
      } else {
        // Default: Cards view
        htmlParts.push('<div class="category-cards">');

        for (const item of g.items) {
          const isFav = state.favorites.has(item.id);
          const isDeferred = cardRenderIndex >= 12; // Never apply content-visibility:auto above the fold
          cardRenderIndex++;

          const cardClasses = [
            'entry-card',
            isDeferred ? 'is-deferred' : '',
            item.banType === 'zabrana' ? 'has-ban' : '',
            item.banType === 'odzemanje' ? 'has-seizure' : ''
          ].filter(Boolean).join(' ');

          const fineHigh = item.fineNum !== null && item.fineNum >= 250;
          const fineHtml = item.fine
            ? `<span class="fine-badge${fineHigh ? ' fine-high' : ''}">${escapeHtml(item.fine)}</span>`
            : `<span class="fine-badge">Мерка</span>`;

          let measureHtml = '';
          if (item.banType === 'zabrana') {
            measureHtml = `<span class="measure-pill is-ban">🚫 ${escapeHtml(item.ban)}</span>`;
          } else if (item.banType === 'odzemanje') {
            measureHtml = `<span class="measure-pill is-seizure">⛔ ${escapeHtml(item.ban)}</span>`;
          } else if (item.opNote) {
            measureHtml = `<span class="measure-pill is-note">📝 ${escapeHtml(item.opNote)}</span>`;
          }

          const hintLabel = item._hasOfficialText ? 'Оригинален закон →' : 'Шаблон и детали →';

          htmlParts.push(`
            <article class="${cardClasses}" data-open-id="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="${escapeHtml(item.citation)}: ${escapeHtml(item.summary)}">
              <div class="card-top">
                <div class="card-badges-left">
                  <span class="citation-badge">${highlightMatches(item.citation, tokens)}</span>
                </div>
                <div class="card-badges-right">
                  ${fineHtml}
                  <button
                    type="button"
                    class="star-btn${isFav ? ' is-fav' : ''}"
                    data-fav-id="${escapeHtml(item.id)}"
                    aria-label="${isFav ? 'Отстрани од омилени' : 'Додај во омилени'}"
                    aria-pressed="${isFav}"
                  >${isFav ? '★' : '☆'}</button>
                </div>
              </div>
              <p class="card-summary">${highlightMatches(item.summary, tokens)}</p>
              <div class="card-footer">
                ${measureHtml}
                <span class="open-hint">${hintLabel}</span>
              </div>
            </article>
          `);
        }

        htmlParts.push('</div>');
      }

      htmlParts.push('</section>');
    }

    dom.entriesContainer.innerHTML = htmlParts.join('');
  }

  // ------------------------------------------------------------------------
  // 8b. Напреден потсетник — Independent Filtering & Rendering (658 CSV articles)
  // ------------------------------------------------------------------------
  function scoreAdvItem(item, tokens, rawCanonQuery) {
    if (tokens.length === 0) return 1;

    let allInMeta = true;
    for (const tok of tokens) {
      const inMeta = item._metaBlob.includes(tok);
      if (!inMeta) {
        allInMeta = false;
        if (!item._fullTextCanon || !item._fullTextCanon.includes(tok)) {
          return 0;
        }
      }
    }

    let score = allInMeta ? 20 : 6;
    const qArt = rawCanonQuery.replace(/^чл(?:ен)?\.?\s*/i, '').trim();
    const qArtNoHyphen = qArt.replace(/-/g, '');
    if (item._artCanon === qArt || item._artNoHyphen === qArtNoHyphen) {
      score += 120;
    } else if (item._artNoHyphen.startsWith(qArtNoHyphen) && /^\d/.test(qArtNoHyphen)) {
      score += 50;
    }

    if (item._titleCanon.includes(rawCanonQuery)) score += 40;
    if (item._catCanon.includes(rawCanonQuery)) score += 25;
    return score;
  }

  function getFilteredAdvItems() {
    const rawCanon = toCanonicalCyrillic(advState.query);
    const cleanedQuery = rawCanon.replace(/[^a-zа-шѓѕјљњќџ0-9\-\/.,\s]/gi, ' ').trim();
    const tokens = cleanedQuery
      ? cleanedQuery.split(/\s+/).filter(t => t && t !== 'чл' && t !== 'член' && t !== 'ст' && t !== 'став')
      : [];

    if (tokens.length > 0) {
      ensureAdvFullTextIndexed();
    }

    let pickedLaw = '';
    let pickedCatName = '';
    if (advState.categoryKey) {
      const splitIdx = advState.categoryKey.indexOf('::');
      pickedLaw = advState.categoryKey.slice(0, splitIdx);
      pickedCatName = advState.categoryKey.slice(splitIdx + 2);
    }

    const matched = [];
    for (const item of indexedAdvItems) {
      if (!matchesLaw(item, advState.lawFilter)) continue;
      if (pickedCatName) {
        const matchesCat =
          item.law === pickedLaw &&
          (item.category === pickedCatName || (item.tags && item.tags.includes(pickedCatName)));
        if (!matchesCat) continue;
      }
      if (advState.onlyFines && !item.hasFine) continue;
      if (advState.onlyBan && !item.hasBan) continue;
      if (advState.onlyFavs && !advState.favorites.has(item.id)) continue;

      const score = scoreAdvItem(item, tokens, cleanedQuery);
      if (score > 0) {
        matched.push({ item, score });
      }
    }

    if (tokens.length > 0) {
      matched.sort((a, b) => b.score - a.score || a.item._idx - b.item._idx);
    }
    return { results: matched.map(m => m.item), tokens, pickedCatName };
  }

  function hasActiveAdvFilters() {
    return Boolean(
      advState.query.trim() ||
      advState.lawFilter !== 'all' ||
      advState.categoryKey ||
      advState.onlyFines ||
      advState.onlyBan ||
      advState.onlyFavs
    );
  }

  function renderAdvList() {
    if (!dom.advEntriesContainer || !ADV) return;
    advState.hasRendered = true;
    const { results, tokens, pickedCatName } = getFilteredAdvItems();

    // Update filter chrome states
    dom.advBtnClearSearch.hidden = !advState.query;
    dom.advChipFines.classList.toggle('is-active', advState.onlyFines);
    dom.advChipFines.setAttribute('aria-pressed', String(advState.onlyFines));
    dom.advChipBan.classList.toggle('is-active', advState.onlyBan);
    dom.advChipBan.setAttribute('aria-pressed', String(advState.onlyBan));
    dom.advChipFav.classList.toggle('is-active', advState.onlyFavs);
    dom.advChipFav.setAttribute('aria-pressed', String(advState.onlyFavs));
    dom.advFavCountBadge.textContent = advState.favorites.size > 0 ? `(${advState.favorites.size})` : '';
    dom.advChipReset.hidden = !hasActiveAdvFilters();

    if (advState.categoryKey) {
      const shortName = pickedCatName.length > 22 ? pickedCatName.slice(0, 21) + '…' : pickedCatName;
      dom.advChipCategoryLabel.textContent = shortName;
      dom.advChipCategory.classList.add('is-active');
    } else {
      dom.advChipCategoryLabel.textContent = 'Категорија: Сите';
      dom.advChipCategory.classList.remove('is-active');
    }

    // Results bar
    const totalAll = indexedAdvItems.length;
    const totalShown = results.length;
    dom.advResultsCount.textContent =
      totalShown === totalAll
        ? `Прикажани сите ${totalShown} членови`
        : `Пронајдени ${totalShown} од ${totalAll} членови`;

    if (totalShown === 0) {
      dom.advEntriesContainer.innerHTML = '';
      dom.advEmptyState.hidden = false;
      return;
    }

    dom.advEmptyState.hidden = true;

    // Sync view switcher active state
    if (dom.advViewSwitcher) {
      for (const vb of dom.advViewSwitcher.querySelectorAll('.view-btn')) {
        const active = vb.dataset.view === advState.viewMode;
        vb.classList.toggle('is-active', active);
        vb.setAttribute('aria-pressed', String(active));
      }
    }

    // Compact List View (flat high-density list without collapsible category headers)
    if (advState.viewMode === 'compact') {
      const compactParts = ['<div class="compact-list">'];
      results.forEach((item, idx) => {
        const isFav = advState.favorites.has(item.id);
        const isDeferred = idx >= 18;
        const rowClasses = [
          'compact-row',
          isDeferred ? 'is-deferred' : '',
          item.hasBan ? 'has-ban' : ''
        ].filter(Boolean).join(' ');

        const fineHigh = item.fineMax !== null && item.fineMax >= 250;
        const fineHtml = item.fineShort
          ? `<span class="table-fine-val${fineHigh ? ' fine-high' : ''}">${escapeHtml(item.fineShort)}</span>`
          : `<span class="table-fine-val is-muted">Одредба</span>`;

        const banInline = item.hasBan
          ? `<span class="compact-ban-inline">🚫 Забрана</span>`
          : '';

        const catLabel = pickedCatName || item.category;
        const descText = item.title || item.poglavje || item.glava;

        compactParts.push(`
          <div class="${rowClasses}" data-adv-open-id="${escapeHtml(item.id)}" data-law="${escapeHtml(item.law)}" tabindex="0" role="button" aria-label="${escapeHtml(item.citation)} (${escapeHtml(catLabel)}): ${escapeHtml(descText)}">
            <div class="compact-main">
              <div class="compact-meta">
                <span class="compact-art">${highlightMatches(item.citation, tokens)}</span>
                <span class="compact-law-dot">${escapeHtml(item.lawLabel)}</span>
                <span class="compact-cat">${highlightMatches(catLabel, tokens)}</span>
              </div>
              <div class="compact-text">${highlightMatches(descText, tokens)}${banInline}</div>
            </div>
            <div class="compact-right">
              ${fineHtml}
              <button
                type="button"
                class="star-btn${isFav ? ' is-fav' : ''}"
                data-adv-fav-id="${escapeHtml(item.id)}"
                aria-label="${isFav ? 'Отстрани од омилени' : 'Додај во омилени'}"
                aria-pressed="${isFav}"
              >${isFav ? '★' : '☆'}</button>
            </div>
          </div>
        `);
      });
      compactParts.push('</div>');
      dom.advEntriesContainer.innerHTML = compactParts.join('');
      return;
    }

    // Group results by CSV category while preserving order (for Cards and Table views)
    const groups = [];
    const groupMap = new Map();
    for (const item of results) {
      const displayCat = pickedCatName || item.category;
      const key = `${item.law}::${displayCat}`;
      let g = groupMap.get(key);
      if (!g) {
        g = { key, law: item.law, lawLabel: item.lawLabel, category: displayCat, items: [] };
        groupMap.set(key, g);
        groups.push(g);
      }
      g.items.push(item);
    }

    let cardRenderIndex = 0;
    const htmlParts = [];

    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const g = groups[gIdx];
      const isCollapsed = advState.collapsedCats.has(g.key);
      const tagClass =
        g.law === 'zbsp'
          ? 'tag-zbsp'
          : g.law === 'zv'
            ? 'tag-zv'
            : g.law === 'kz'
              ? 'tag-kz'
              : (g.law === 'zlk' || g.law === 'zppjrm')
                ? 'tag-zlk'
                : '';

      htmlParts.push(`
        <section class="category-group${isCollapsed ? ' is-collapsed' : ''}" data-cat-key="${escapeHtml(g.key)}" data-law="${escapeHtml(g.law)}">
          <button type="button" class="category-header" data-adv-toggle-cat="${escapeHtml(g.key)}" aria-expanded="${!isCollapsed}">
            <span class="category-header-left">
              <span class="category-law-tag ${tagClass}">${escapeHtml(g.lawLabel)}</span>
              <span class="category-name">${escapeHtml(g.category)}</span>
            </span>
            <span class="category-header-right">
              <span>${g.items.length}</span>
              <svg class="cat-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </span>
          </button>
      `);

      if (advState.viewMode === 'table') {
        const capId = `adv-tbl-cap-${gIdx}`;
        htmlParts.push(`
          <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="${capId}">
            <table class="law-table">
              <caption id="${capId}" class="sr-only">${escapeHtml(g.lawLabel)} — ${escapeHtml(g.category)}</caption>
              <thead>
                <tr>
                  <th scope="col">Член</th>
                  <th scope="col">Наслов / Одредба</th>
                  <th scope="col" class="col-fine">Глоба</th>
                  <th scope="col" class="col-star" aria-label="Омилени">★</th>
                </tr>
              </thead>
              <tbody>
        `);

        for (const item of g.items) {
          const isFav = advState.favorites.has(item.id);
          const isDeferred = cardRenderIndex >= 14;
          cardRenderIndex++;

          const rowClasses = [
            isDeferred ? 'is-deferred' : '',
            item.hasBan ? 'has-ban' : ''
          ].filter(Boolean).join(' ');

          const fineHigh = item.fineMax !== null && item.fineMax >= 250;
          const fineHtml = item.fineShort
            ? `<span class="table-fine-val${fineHigh ? ' fine-high' : ''}">${escapeHtml(item.fineShort)}</span>`
            : `<span class="table-fine-val is-muted">Одредба</span>`;

          const descText = item.title || item.poglavje || item.glava;
          const subBadges = [];
          if (item.hasBan) {
            subBadges.push(`<span class="measure-pill is-ban">🚫 Забрана</span>`);
          }

          htmlParts.push(`
            <tr class="${rowClasses}" data-adv-open-id="${escapeHtml(item.id)}" tabindex="0" aria-label="${escapeHtml(item.citation)}: ${escapeHtml(descText)}">
              <th scope="row">${highlightMatches(item.citation, tokens)}</th>
              <td class="col-desc">
                <div>${highlightMatches(descText, tokens)}</div>
                ${subBadges.length ? `<div class="table-sub-badges">${subBadges.join('')}</div>` : ''}
              </td>
              <td class="col-fine">${fineHtml}</td>
              <td class="col-star">
                <button
                  type="button"
                  class="star-btn${isFav ? ' is-fav' : ''}"
                  data-adv-fav-id="${escapeHtml(item.id)}"
                  aria-label="${isFav ? 'Отстрани од омилени' : 'Додај во омилени'}"
                  aria-pressed="${isFav}"
                >${isFav ? '★' : '☆'}</button>
              </td>
            </tr>
          `);
        }

        htmlParts.push('</tbody></table></div>');
      } else {
        // Default: Cards view
        htmlParts.push('<div class="category-cards">');

        for (const item of g.items) {
          const isFav = advState.favorites.has(item.id);
          const isDeferred = cardRenderIndex >= 12;
          cardRenderIndex++;

          const cardClasses = [
            'entry-card',
            isDeferred ? 'is-deferred' : '',
            item.hasBan ? 'has-ban' : ''
          ].filter(Boolean).join(' ');

          const fineHigh = item.fineMax !== null && item.fineMax >= 250;
          const fineHtml = item.fineShort
            ? `<span class="fine-badge${fineHigh ? ' fine-high' : ''}">${escapeHtml(item.fineShort)}</span>`
            : `<span class="fine-badge is-muted">Одредба</span>`;

          const measureHtml = item.hasBan
            ? `<span class="measure-pill is-ban">🚫 Забрана за управување</span>`
            : '';

          const descText = item.title || item.poglavje || item.glava;
          const subMeta =
            item.law === 'kz' && (!item.poglavje || /^(ПОСЕБЕН|ОПШТ)\s+ДЕЛ$/i.test(item.poglavje))
              ? item.glava
              : (item.poglavje || item.glava);

          htmlParts.push(`
            <article class="${cardClasses}" data-adv-open-id="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="${escapeHtml(item.citation)}: ${escapeHtml(descText)}">
              <div class="card-top">
                <div class="card-badges-left">
                  <span class="citation-badge">${highlightMatches(item.citation, tokens)}</span>
                </div>
                <div class="card-badges-right">
                  ${fineHtml}
                  <button
                    type="button"
                    class="star-btn${isFav ? ' is-fav' : ''}"
                    data-adv-fav-id="${escapeHtml(item.id)}"
                    aria-label="${isFav ? 'Отстрани од омилени' : 'Додај во омилени'}"
                    aria-pressed="${isFav}"
                  >${isFav ? '★' : '☆'}</button>
                </div>
              </div>
              <p class="card-summary">${highlightMatches(descText, tokens)}</p>
              ${subMeta && subMeta !== descText ? `<div class="adv-submeta">${highlightMatches(subMeta, tokens)}</div>` : ''}
              <div class="card-footer">
                ${measureHtml}
                <span class="open-hint">Целосен закон →</span>
              </div>
            </article>
          `);
        }

        htmlParts.push('</div>');
      }

      htmlParts.push('</section>');
    }

    dom.advEntriesContainer.innerHTML = htmlParts.join('');
  }

  // ------------------------------------------------------------------------
  // 8c. Combined Mobile Document Reader (Постапка на УПС + Поважни изрази)
  // ------------------------------------------------------------------------
  function tokenizeGuideQuery(raw) {
    const canon = toCanonicalCyrillic(raw).replace(/[^a-zа-шѓѕјљњќџ0-9\-\/.,\s]/gi, ' ').trim();
    return canon ? canon.split(/\s+/).filter(Boolean) : [];
  }

  const POSTAPKA_COMPACT_LABELS = {
    'postapka-1': 'Безобѕирно',
    'postapka-2': 'Возило (344)',
    'postapka-3': 'Возач (341–344)',
    'postapka-4': 'Опрема (12)',
    'postapka-5': 'Дозволи',
    'postapka-6': 'Брзини (38)'
  };

  function renderPostapkaChips() {
    if (!dom.postapkaChips || !GUIDES || !GUIDES.postapka) return;
    const sections = GUIDES.postapka.sections || [];
    const izraziCount = GUIDES.izrazi?.items?.length || 0;
    const planoviCount = GUIDES.planovi?.plans?.length || 0;
    const totalSections = sections.length + (izraziCount > 0 ? 1 : 0) + (planoviCount > 0 ? 1 : 0);

    const chips = [
      `<button type="button" class="chip${!guideState.postapkaSectionId ? ' is-active' : ''}" data-postapka-sec="" aria-pressed="${!guideState.postapkaSectionId}">Сите (${totalSections})</button>`
    ];
    for (const sec of sections) {
      const active = guideState.postapkaSectionId === sec.id;
      const label = POSTAPKA_COMPACT_LABELS[sec.id] || sec.shortLabel;
      chips.push(
        `<button type="button" class="chip${active ? ' is-active' : ''}" data-postapka-sec="${escapeHtml(sec.id)}" aria-pressed="${active}">${escapeHtml(label)}</button>`
      );
    }
    if (izraziCount > 0) {
      const active = guideState.postapkaSectionId === 'izrazi-section';
      chips.push(
        `<button type="button" class="chip${active ? ' is-active' : ''}" data-postapka-sec="izrazi-section" aria-pressed="${active}">Изрази (${izraziCount})</button>`
      );
    }
    if (planoviCount > 0) {
      const active = guideState.postapkaSectionId === 'planovi-section';
      chips.push(
        `<button type="button" class="chip${active ? ' is-active' : ''}" data-postapka-sec="planovi-section" aria-pressed="${active}">Планови (${planoviCount})</button>`
      );
    }
    dom.postapkaChips.innerHTML = chips.join('');
  }

  function sectionSearchBlob(sec) {
    const parts = [sec.title, sec.badge || ''];
    for (const b of sec.blocks) {
      if (b.text) parts.push(b.text);
      if (b.items) {
        for (const it of b.items) {
          parts.push(typeof it === 'string' ? it : `${it.num} ${it.text}`);
        }
      }
    }
    return expandSynonyms(toCanonicalCyrillic(parts.join(' ')));
  }

  function renderPostapkaBlock(block, tokens) {
    if (block.type === 'lead') {
      return `<div class="guide-lead">${highlightMatches(block.text, tokens)}</div>`;
    }
    if (block.type === 'subheading') {
      return `<h3 class="guide-subheading">${highlightMatches(block.text, tokens)}</h3>`;
    }
    if (block.type === 'paragraph') {
      return `<p class="guide-para">${highlightMatches(block.text, tokens)}</p>`;
    }
    if (block.type === 'numbered') {
      const itemsHtml = block.items.map(it => `
        <li class="guide-num-item">
          <span class="guide-num-pill">${escapeHtml(it.num)}</span>
          <span>${highlightMatches(it.text, tokens)}</span>
        </li>
      `).join('');
      return `<ol class="guide-num-list">${itemsHtml}</ol>`;
    }
    if (block.type === 'bullets') {
      const itemsHtml = block.items.map(it => `<li>${highlightMatches(it, tokens)}</li>`).join('');
      return `<ul class="guide-bullets">${itemsHtml}</ul>`;
    }
    if (block.type === 'note') {
      return `<div class="guide-note">${highlightMatches(block.text, tokens)}</div>`;
    }
    if (block.type === 'warning') {
      return `<div class="guide-warning">${highlightMatches(block.text, tokens)}</div>`;
    }
    return '';
  }

  function renderPostapka() {
    if (!dom.postapkaContainer || !GUIDES || !GUIDES.postapka) return;
    guideState.postapkaRendered = true;
    const sections = GUIDES.postapka.sections || [];
    const allTerms = GUIDES.izrazi?.items || [];
    const allPlans = GUIDES.planovi?.plans || [];
    const tokens = tokenizeGuideQuery(guideState.postapkaQuery);

    dom.postapkaBtnClear.hidden = !guideState.postapkaQuery;
    renderPostapkaChips();

    const htmlParts = [];

    // 1. Operational procedures sections (from Постапка.docx)
    if (guideState.postapkaSectionId !== 'izrazi-section' && guideState.postapkaSectionId !== 'planovi-section') {
      const filteredSections = sections.filter(sec => {
        if (guideState.postapkaSectionId && sec.id !== guideState.postapkaSectionId) return false;
        if (tokens.length === 0) return true;
        return tokens.every(t => sectionSearchBlob(sec).includes(t));
      });

      for (const sec of filteredSections) {
        htmlParts.push(`
          <section class="guide-section-card" id="${escapeHtml(sec.id)}">
            <div class="guide-sec-header">
              <h2 class="guide-sec-title">${highlightMatches(sec.title, tokens)}</h2>
              ${sec.badge ? `<span class="guide-sec-badge">${highlightMatches(sec.badge, tokens)}</span>` : ''}
            </div>
            ${sec.blocks.map(b => renderPostapkaBlock(b, tokens)).join('')}
          </section>
        `);
      }
    }

    // 2. Key legal definitions section (from PovazniIzrazi.docx) inside the same page
    if (allTerms.length > 0 && (!guideState.postapkaSectionId || guideState.postapkaSectionId === 'izrazi-section')) {
      const izraziTitle = GUIDES.izrazi.title || 'Значење на поважните изрази опфатени во ЗБСП и ЗВ';
      const titleBlob = expandSynonyms(toCanonicalCyrillic(izraziTitle));
      const titleMatches = tokens.length > 0 && tokens.every(t => titleBlob.includes(t));
      const matchedTerms = tokens.length === 0 || titleMatches
        ? allTerms
        : allTerms.filter(item => {
            const blob = expandSynonyms(toCanonicalCyrillic(`${item.term} ${item.definition}`));
            return tokens.every(t => blob.includes(t));
          });

      if (matchedTerms.length > 0) {
        const termsHtml = matchedTerms.map(item => `
          <article class="term-card">
            <div class="term-card-head">
              <span class="term-num">${String(item.num).padStart(2, '0')}</span>
              <h3 class="term-title">„${highlightMatches(item.term, tokens)}“</h3>
            </div>
            <p class="term-body">${highlightMatches(item.definition, tokens)}</p>
          </article>
        `).join('');

        htmlParts.push(`
          <section class="guide-section-card is-izrazi-section" id="izrazi-section">
            <div class="guide-sec-header">
              <h2 class="guide-sec-title">${highlightMatches(izraziTitle, tokens)}</h2>
              <span class="guide-sec-badge is-izrazi">${matchedTerms.length} изрази</span>
            </div>
            <div class="guide-terms-list">${termsHtml}</div>
          </section>
        `);
      }
    }

    // 3. Action Control Plans (Планови по акциски контроли: План 1 – План 7)
    if (allPlans.length > 0 && (!guideState.postapkaSectionId || guideState.postapkaSectionId === 'planovi-section')) {
      const plansTitle = GUIDES.planovi.title || 'Планови по акциски контроли';
      const secTitleBlob = expandSynonyms(toCanonicalCyrillic(plansTitle));
      const secTitleMatches = tokens.length > 0 && tokens.every(t => secTitleBlob.includes(t));

      const filteredPlans = [];
      for (const plan of allPlans) {
        if (guideState.activePlanId && plan.id !== guideState.activePlanId) continue;
        const planHeadBlob = expandSynonyms(toCanonicalCyrillic(`${plan.code} ${plan.title}`));
        const headMatches = tokens.length > 0 && tokens.every(t => planHeadBlob.includes(t));
        const matchedItems = (tokens.length === 0 || secTitleMatches || headMatches)
          ? plan.items
          : plan.items.filter(it => {
              const rowBlob = expandSynonyms(toCanonicalCyrillic(`${plan.code} ${plan.title} ${it.citation} ${it.articleKey} ${it.stav} ${it.text} ${it.fine} ${it.measure}`));
              return tokens.every(t => rowBlob.includes(t));
            });
        if (matchedItems.length > 0) {
          filteredPlans.push({ ...plan, items: matchedItems });
        }
      }

      if (filteredPlans.length > 0) {
        const subChipsHtml = [
          `<button type="button" class="plan-subchip${!guideState.activePlanId ? ' is-active' : ''}" data-pick-plan="" aria-pressed="${!guideState.activePlanId}">Сите (${allPlans.length})</button>`,
          ...allPlans.map(p => {
            const active = guideState.activePlanId === p.id;
            return `<button type="button" class="plan-subchip${active ? ' is-active' : ''}" data-pick-plan="${escapeHtml(p.id)}" aria-pressed="${active}">${escapeHtml(p.code)}</button>`;
          })
        ].join('');

        const plansHtml = filteredPlans.map(plan => {
          const rowsHtml = plan.items.map(it => {
            const tagClass =
              it.law === 'zbsp'
                ? 'tag-zbsp'
                : it.law === 'zv'
                  ? 'tag-zv'
                  : it.law === 'kz'
                    ? 'tag-kz'
                    : 'tag-zlk';
            const measureHtml = it.measure
              ? `<div class="plan-row-measure ${it.measureType === 'odzemanje' ? 'is-seizure' : 'is-ban'}">${it.measureType === 'odzemanje' ? '⛔' : '🚫'} ${highlightMatches(it.measure, tokens)}</div>`
              : '';
            const fineHtml = it.fine
              ? `<span class="plan-row-fine">${escapeHtml(it.fine)}</span>`
              : '';

            return `
              <button
                type="button"
                class="plan-row${it.measureType === 'zabrana' ? ' has-ban' : ''}${it.measureType === 'odzemanje' ? ' has-seizure' : ''}"
                data-plan-law="${escapeHtml(it.law)}"
                data-plan-art="${escapeHtml(it.articleKey)}"
                data-plan-stav="${escapeHtml(it.stav || '')}"
              >
                <div class="plan-row-top">
                  <span class="plan-row-citation ${tagClass}">${highlightMatches(it.citation, tokens)}</span>
                  <span class="plan-row-right">
                    ${fineHtml}
                    <span class="plan-row-arrow" aria-hidden="true">→</span>
                  </span>
                </div>
                <div class="plan-row-text">${highlightMatches(it.text, tokens)}</div>
                ${measureHtml}
              </button>
            `;
          }).join('');

          return `
            <article class="plan-card" id="${escapeHtml(plan.id)}">
              <div class="plan-card-head">
                <span class="plan-code-badge">${escapeHtml(plan.code)}</span>
                <h3 class="plan-card-title">${highlightMatches(plan.title, tokens)}</h3>
                <span class="plan-item-count">${plan.items.length}</span>
              </div>
              <div class="plan-rows-list">${rowsHtml}</div>
            </article>
          `;
        }).join('');

        htmlParts.push(`
          <section class="guide-section-card is-planovi-section" id="planovi-section">
            <div class="guide-sec-header">
              <h2 class="guide-sec-title">${highlightMatches(plansTitle, tokens)}</h2>
              <span class="guide-sec-badge is-planovi">${allPlans.length} планови</span>
            </div>
            <p class="plan-hint">Допрете на било кој член за директен преглед и подетално објаснување во Прирачникот.</p>
            <div class="plan-subchips" role="toolbar" aria-label="Избери план">${subChipsHtml}</div>
            <div class="plans-list">${plansHtml}</div>
          </section>
        `);
      }
    }

    if (htmlParts.length === 0) {
      dom.postapkaContainer.innerHTML = '';
      dom.postapkaEmptyState.hidden = false;
      return;
    }

    dom.postapkaEmptyState.hidden = true;
    dom.postapkaContainer.innerHTML = htmlParts.join('');
  }

  // ------------------------------------------------------------------------
  // 9. Format Original CSV Legal Text with Stav Highlight & Cross-References
  // ------------------------------------------------------------------------
  function linkifyCrossRefs(safeText, lawCode) {
    if (!LAWS[lawCode]) return safeText;
    // Matches e.g. "членот 340", "член 103-а", "чл. 341", "членот 96-ј"
    return safeText.replace(
      /\b(член(?:от|овите)?|чл\.)\s+(\d+(?:-[а-шѓѕјљњќџ])?)\b/gi,
      (match, prefix, num) => {
        const key = num.toLowerCase();
        if (LAWS[lawCode][key]) {
          return `<button type="button" class="cross-ref-link" data-ref-law="${lawCode}" data-ref-key="${key}">${match}</button>`;
        }
        return match;
      }
    );
  }

  function splitIntoParagraphBlocks(rawText, lawCode) {
    if (!rawText) return [];
    // Fix stray CSV line-break pipe inside phrases like "ставот | (5)" or "ставовите (4) и | (5)"
    const cleaned = rawText
      .replace(/(ставот|ставовите|од|и|до|во|,)\s*\|\s*(\(\d+\))/gi, '$1 $2')
      .replace(/\|\s*([а-шѓѕљњќџ])/g, ' $1');

    // Special clean split for ZLK (which has unnumbered paragraphs starting with "Глоба во...")
    if (lawCode === 'zlk' && !/^\s*\(1\)/.test(cleaned)) {
      const blocks = [];
      const segments = cleaned
        .split(/\s*\|\s*|\s+(?=Глоба во (?:износ|висина)|Забелешка:)/)
        .map(s => s.trim())
        .filter(Boolean);
      segments.forEach((seg, idx) => {
        blocks.push({ stavNum: idx + 1, text: seg, bullets: [] });
      });
      return blocks;
    }

    const rawChunks = cleaned.split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean);
    const blocks = [];

    for (const chunk of rawChunks) {
      const stavMatch = chunk.match(/^\((\d+)\)\s*([\s\S]*)$/);
      if (stavMatch) {
        blocks.push({
          stavNum: parseInt(stavMatch[1], 10),
          text: stavMatch[2].trim(),
          bullets: []
        });
      } else if (blocks.length > 0 && (/^[-–—•]/.test(chunk) || /^\d+[.)]\s/.test(chunk))) {
        blocks[blocks.length - 1].bullets.push(chunk.replace(/^[-–—•]\s*/, ''));
      } else {
        blocks.push({
          stavNum: null,
          text: chunk,
          bullets: []
        });
      }
    }
    return blocks;
  }

  function renderOfficialArticleBlock(lawCode, artKey, highlightStavs = [], secondaryStavs = []) {
    const art = LAWS[lawCode]?.[artKey];
    if (!art) return '';

    const blocks = splitIntoParagraphBlocks(art.text, lawCode);
    let hasHighlight = false;
    let firstHighlightId = '';

    const paraHtml = blocks.map((b, idx) => {
      let isPrimary = false;
      let isSecondary = false;

      if (lawCode === 'zlk' && artKey === '15' && highlightStavs.includes(2)) {
        // Match the specific "15 до 30 евра ... член 9 став 1" paragraph in ZLK Clen 15
        isPrimary = /член 9 став 1/i.test(b.text);
      } else if (b.stavNum !== null) {
        isPrimary = highlightStavs.includes(b.stavNum);
        isSecondary = !isPrimary && secondaryStavs.includes(b.stavNum);
      }

      const paraId = `stav-${lawCode}-${artKey}-${idx}`;
      if (isPrimary && !firstHighlightId) {
        hasHighlight = true;
        firstHighlightId = paraId;
      }

      const prefix = b.stavNum !== null && lawCode !== 'zlk'
        ? `<span class="stav-num">(${b.stavNum})</span> `
        : '';

      const labelHtml = isPrimary
        ? `<div class="stav-highlight-label">★ Избран став${b.stavNum ? ` (${b.stavNum})` : ''}</div>`
        : isSecondary
          ? `<div class="stav-highlight-label">↳ Во врска со став (${b.stavNum})</div>`
          : '';

      const bodyText = linkifyCrossRefs(escapeHtml(b.text), lawCode);
      const bulletsHtml = b.bullets.length > 0
        ? `<ul class="law-bullets">${b.bullets.map(bl => `<li>${linkifyCrossRefs(escapeHtml(bl), lawCode)}</li>`).join('')}</ul>`
        : '';

      return `
        <div id="${paraId}" class="law-para${(isPrimary || isSecondary) ? ' is-highlighted' : ''}">
          ${labelHtml}
          <div>${prefix}${bodyText}</div>
          ${bulletsHtml}
        </div>
      `;
    }).join('');

    const breadcrumb = [art.glava, art.poglavje].filter(Boolean).join(' › ');
    const metaPills = [];
    if (art.fines) metaPills.push(`<span class="meta-pill">Глоби во член: ${escapeHtml(art.fines)}</span>`);
    if (art.ban && art.ban !== 'Не') metaPills.push(`<span class="meta-pill">Забрана: ${escapeHtml(art.ban)}</span>`);
    if (art.page) metaPills.push(`<span class="meta-pill">Стр. ${escapeHtml(art.page)}</span>`);

    const jumpBtn = hasHighlight && blocks.length > 3
      ? `<button type="button" class="jump-stav-btn" data-jump-target="${firstHighlightId}">↓ Скокни директно на избран став</button>`
      : '';

    return `
      <section class="law-section">
        <div class="law-section-header">
          <span class="law-origin-tag">Оригинален текст од ${escapeHtml(art.lawName)}</span>
          <h2 class="law-official-title">${escapeHtml(art.clen)}${art.title ? ` — ${escapeHtml(art.title)}` : ''}</h2>
          ${breadcrumb ? `<p class="law-breadcrumb">${escapeHtml(breadcrumb)}</p>` : ''}
          ${metaPills.length ? `<div class="law-meta-pills">${metaPills.join('')}</div>` : ''}
          ${jumpBtn}
        </div>
        <div class="law-paragraphs">${paraHtml}</div>
      </section>
    `;
  }

  // ------------------------------------------------------------------------
  // 10. Open Law Reader Modal (Item View & Cross-Reference View)
  // ------------------------------------------------------------------------
  function updateDialogFavButton() {
    const id = state.currentDialogItemId;
    if (!id || !state.currentDialogSource) {
      dom.btnDialogFav.hidden = true;
      return;
    }
    dom.btnDialogFav.hidden = false;
    const favSet = state.currentDialogSource === 'napreden' ? advState.favorites : state.favorites;
    const isFav = favSet.has(id);
    dom.btnDialogFav.classList.toggle('is-fav', isFav);
    dom.btnDialogFav.setAttribute('aria-pressed', String(isFav));
    dom.btnDialogFav.querySelector('.star-glyph').textContent = isFav ? '★' : '☆';
  }

  function renderReminderInModal(item, pushHistory = false) {
    if (!pushHistory) state.dialogHistory = [];
    state.currentDialogItemId = item.id;
    state.currentDialogSource = 'potsetnik';
    dom.btnLawBack.hidden = state.dialogHistory.length === 0;

    const officialArt = LAWS[item.law]?.[item.articleKey] || null;
    dom.lawDialogLawPill.dataset.law = item.law;
    dom.lawDialogLawPill.textContent = officialArt
      ? officialArt.lawName
      : item.lawLabel;
    dom.lawDialogTitle.textContent = item.citation;
    updateDialogFavButton();

    const metaBadges = [];
    const mkdText = item.fine ? convertEurFineToMkd(item.fine) : '';
    if (item.fine) {
      const fineHigh = item.fineNum !== null && item.fineNum >= 250;
      const fineLabel = /^(Затвор|Парична|Одземање)/i.test(item.fine) ? item.fine : `Глоба: ${item.fine}`;
      metaBadges.push(`<span class="fine-badge${fineHigh ? ' fine-high' : ''}">${escapeHtml(fineLabel)}</span>`);
      if (mkdText) {
        metaBadges.push(
          `<span class="mkd-badge" title="Пресметано по курс 1 € = 61,6 ден.">${escapeHtml(mkdText)} <span class="mkd-rate-note">(1 € = 61,6)</span></span>`
        );
      }
    }
    if (item.banType === 'zabrana') {
      metaBadges.push(`<span class="measure-pill is-ban">🚫 ${escapeHtml(item.ban)}</span>`);
    } else if (item.banType === 'odzemanje') {
      metaBadges.push(`<span class="measure-pill is-seizure">⛔ ${escapeHtml(item.ban)}</span>`);
    }
    if (item.opNote) {
      metaBadges.push(`<span class="measure-pill is-note">📝 ${escapeHtml(item.opNote)}</span>`);
    }

    let html = `
      <div class="reminder-callout">
        <div class="reminder-callout-label">
          <span>Кратко потсетување (Word)</span>
          <span>${escapeHtml(item.category)}</span>
        </div>
        <p class="reminder-callout-text">${escapeHtml(item.summary)}</p>
        ${metaBadges.length ? `<div class="reminder-meta-row">${metaBadges.join('')}</div>` : ''}
        ${item.note ? `<div class="note-box">ℹ ${escapeHtml(item.note)}</div>` : ''}
      </div>
    `;

    // Template box (ZLK and ZPPJRM entries have ready-to-use police report wording)
    if (item.template) {
      html += `
        <div class="template-box">
          <div class="template-head">
            <span class="template-title">Шаблон за записник</span>
            <button type="button" class="btn-mini" id="btnCopyTemplate">Копирај шаблон</button>
          </div>
          <p class="template-text">${escapeHtml(item.template)}</p>
          ${item.legalRef ? `<p class="template-ref">${escapeHtml(item.legalRef)}</p>` : ''}
        </div>
      `;
    }

    // Official CSV Law Text
    const copySegments = [`${item.citation} (${item.lawLabel})`, item.summary];
    if (item.fine) {
      copySegments.push(`Глоба: ${item.fine}${mkdText ? ` (${mkdText}, 1 € = 61,6 ден.)` : ''}`);
    }
    if (item.ban) copySegments.push(item.ban);
    if (item.template) copySegments.push(`\nШаблон:\n${item.template}\n${item.legalRef || ''}`);

    if (officialArt) {
      const primaryStavs = item.stav ? [item.stav] : [];
      const secondaryStavs = item.vvStav ? [item.vvStav] : [];
      html += renderOfficialArticleBlock(item.law, item.articleKey, primaryStavs, secondaryStavs);
      copySegments.push(`\n--- ${officialArt.lawName} | ${officialArt.clen} ---\n${officialArt.text.replace(/\s*\|\s*/g, '\n')}`);

      // Extra linked articles (e.g. ZLK Член 9 alongside Член 15)
      if (item.extraArticleKeys && item.extraArticleKeys.length) {
        for (const extraKey of item.extraArticleKeys) {
          const extraArt = LAWS[item.law]?.[extraKey];
          if (extraArt) {
            html += renderOfficialArticleBlock(item.law, extraKey, [1], []);
            copySegments.push(`\n--- ${extraArt.lawName} | ${extraArt.clen} ---\n${extraArt.text.replace(/\s*\|\s*/g, '\n')}`);
          }
        }
      }
    }

    state.currentDialogCopyText = copySegments.join('\n');
    dom.lawDialogBody.innerHTML = html;
    dom.lawDialogBody.scrollTop = 0;

    // Bind copy template button if present
    const btnCopyTpl = document.getElementById('btnCopyTemplate');
    if (btnCopyTpl) {
      btnCopyTpl.addEventListener('click', () => {
        copyText(`${item.template}\n${item.legalRef || ''}`.trim(), 'Шаблонот е копиран!');
      });
    }

    if (!dom.lawDialog.open) {
      dom.lawDialog.showModal();
    }
  }

  function renderAdvancedInModal(item, pushHistory = false) {
    if (!pushHistory) state.dialogHistory = [];
    state.currentDialogItemId = item.id;
    state.currentDialogSource = 'napreden';
    dom.btnLawBack.hidden = state.dialogHistory.length === 0;

    const officialArt = LAWS[item.law]?.[item.articleKey] || null;
    dom.lawDialogLawPill.dataset.law = item.law;
    dom.lawDialogLawPill.textContent = officialArt
      ? officialArt.lawName
      : item.lawLabel;
    dom.lawDialogTitle.textContent = item.citation;
    updateDialogFavButton();

    const metaBadges = [];
    const mkdText = item.fine ? convertEurFineToMkd(item.fine) : '';
    if (item.fine) {
      const fineHigh = item.fineMax !== null && item.fineMax >= 250;
      const fineLabel = item.fine === 'Парична казна' ? item.fine : `Глоби: ${item.fine}`;
      metaBadges.push(`<span class="fine-badge${fineHigh ? ' fine-high' : ''}">${escapeHtml(fineLabel)}</span>`);
      if (mkdText) {
        metaBadges.push(
          `<span class="mkd-badge" title="Пресметано по курс 1 € = 61,6 ден.">${escapeHtml(mkdText)} <span class="mkd-rate-note">(1 € = 61,6)</span></span>`
        );
      }
    }
    if (item.hasBan) {
      metaBadges.push(`<span class="measure-pill is-ban">🚫 Забрана за управување</span>`);
    }

    const summaryText = item.title || item.poglavje || item.glava;
    let html = `
      <div class="reminder-callout">
        <div class="reminder-callout-label">
          <span>Напреден прирачник (${escapeHtml(item.lawLabel)})</span>
          <span>${escapeHtml(item.category)}</span>
        </div>
        <p class="reminder-callout-text">${escapeHtml(summaryText)}</p>
        ${metaBadges.length ? `<div class="reminder-meta-row">${metaBadges.join('')}</div>` : ''}
      </div>
    `;

    const copySegments = [`${item.citation} (${item.lawLabel})`, summaryText];
    if (item.fine) {
      copySegments.push(`Глоби: ${item.fine}${mkdText ? ` (${mkdText}, 1 € = 61,6 ден.)` : ''}`);
    }
    if (item.hasBan) copySegments.push('Забрана за управување: Да');

    if (officialArt) {
      html += renderOfficialArticleBlock(item.law, item.articleKey, [], []);
      copySegments.push(`\n--- ${officialArt.lawName} | ${officialArt.clen} ---\n${officialArt.text.replace(/\s*\|\s*/g, '\n')}`);
    }

    state.currentDialogCopyText = copySegments.join('\n');
    dom.lawDialogBody.innerHTML = html;
    dom.lawDialogBody.scrollTop = 0;

    if (!dom.lawDialog.open) {
      dom.lawDialog.showModal();
    }
  }

  function renderCrossRefArticle(lawCode, artKey) {
    const art = LAWS[lawCode]?.[artKey];
    if (!art) return;

    state.currentDialogItemId = null;
    state.currentDialogSource = null;
    dom.btnLawBack.hidden = false;
    dom.lawDialogLawPill.dataset.law = lawCode;
    dom.lawDialogLawPill.textContent = `${art.lawName} • Поврзан член`;
    dom.lawDialogTitle.textContent = art.clen;
    updateDialogFavButton();

    const mkdText = art.fines ? convertEurFineToMkd(art.fines) : '';
    const fineBox = art.fines
      ? `<div class="reminder-callout"><div class="reminder-meta-row" style="margin-top:0"><span class="fine-badge">Глоби: ${escapeHtml(art.fines)}</span>${mkdText ? `<span class="mkd-badge">${escapeHtml(mkdText)} <span class="mkd-rate-note">(1 € = 61,6)</span></span>` : ''}</div></div>`
      : '';

    dom.lawDialogBody.innerHTML = fineBox + renderOfficialArticleBlock(lawCode, artKey, [], []);
    dom.lawDialogBody.scrollTop = 0;
    state.currentDialogCopyText = `${art.lawName} | ${art.clen} — ${art.title}\n\n${art.text.replace(/\s*\|\s*/g, '\n')}`;
  }

  // ------------------------------------------------------------------------
  // 11. Category Picker Sheet (shared cleanly between Потсетник and Напреден)
  // ------------------------------------------------------------------------
  function openCategoryDialog(mode = 'potsetnik') {
    state.catDialogMode = mode;
    const isAdv = mode === 'napreden';
    const lawNames = {
      zbsp: 'Закон за безбедност на сообраќајот (ЗБСП)',
      zv: 'Закон за возила (ЗВ)',
      zlk: 'Закон за лична карта (ЗЛК)',
      zppjrm: 'Закон за прекршоци против ЈРМ (ЗППЈРМ)',
      kz: 'Кривичен законик (КЗ)'
    };

    const sourceCats = isAdv ? (ADV?.categories || []) : DB.categories;
    const sourceItems = isAdv ? indexedAdvItems : DB.items;
    const activeLawFilter = isAdv ? advState.lawFilter : state.lawFilter;
    const activeCategoryKey = isAdv ? advState.categoryKey : state.categoryKey;

    const grouped = new Map();
    for (const c of sourceCats) {
      if (!matchesLaw({ law: c.law }, activeLawFilter)) continue;
      const count = isAdv
        ? c.tagCount
        : sourceItems.filter(i => i.law === c.law && i.category === c.name).length;
      if (!grouped.has(c.law)) grouped.set(c.law, []);
      grouped.get(c.law).push({ ...c, count });
    }

    const parts = [
      `<div class="cat-pick-list">
        <button type="button" class="cat-pick-btn${!activeCategoryKey ? ' is-selected' : ''}" data-pick-cat="">
          <span>Сите категории</span>
          <span class="cat-pick-count">${sourceItems.filter(i => matchesLaw(i, activeLawFilter)).length}</span>
        </button>
      </div>`
    ];

    for (const [law, cats] of grouped.entries()) {
      parts.push(`<div class="cat-group-heading" data-law="${escapeHtml(law)}">${escapeHtml(lawNames[law] || law)}</div>`);
      parts.push('<div class="cat-pick-list">');
      for (const c of cats) {
        const selected = activeCategoryKey === c.key;
        parts.push(`
          <button type="button" class="cat-pick-btn${selected ? ' is-selected' : ''}" data-pick-cat="${escapeHtml(c.key)}">
            <span>${escapeHtml(c.name)}</span>
            <span class="cat-pick-count">${c.count}</span>
          </button>
        `);
      }
      parts.push('</div>');
    }

    dom.catDialogBody.innerHTML = parts.join('');
    dom.catDialog.showModal();
  }

  // ------------------------------------------------------------------------
  // 12. Page Navigation (Почетна / Потсетник / Напреден / За нас) & Hash Routing
  // ------------------------------------------------------------------------
  const PAGES = {
    home: dom.pageHome,
    potsetnik: dom.pagePotsetnik,
    napreden: dom.pageAdvanced,
    postapka: dom.pagePostapka,
    pravilnici: dom.pagePravilnici,
    znaci: dom.pageZnaci,
    beleski: dom.pageBeleski,
    zanas: dom.pageAbout
  };

  function updateHomeFavLabel() {
    if (!dom.homeFavLabel) return;
    dom.homeFavLabel.textContent =
      state.favorites.size > 0 ? `${state.favorites.size} зачувани членови` : 'Зачувани членови';
  }

  function syncLawTabsDom() {
    for (const tab of dom.lawTabs.querySelectorAll('.law-tab')) {
      const active = tab.dataset.law === state.lawFilter;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    }
  }

  function navigateToPage(pageName, updateHash = true, forcedBeleskiTab = '') {
    const target = PAGES[pageName] ? pageName : 'home';
    state.activePage = target;

    for (const [key, el] of Object.entries(PAGES)) {
      if (!el) continue;
      const active = key === target;
      el.hidden = !active;
      el.classList.toggle('is-active', active);
    }

    if (dom.bottomNav) {
      for (const btn of dom.bottomNav.querySelectorAll('.bnav-btn')) {
        const active = btn.dataset.goPage === target;
        btn.classList.toggle('is-active', active);
        if (active) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
      }
    }

    if (updateHash) {
      const desiredHash = `#${target}`;
      if (location.hash !== desiredHash) {
        try {
          history.pushState(null, '', desiredHash);
        } catch {
          location.hash = desiredHash;
        }
      }
    }

    if (target === 'napreden' && !advState.hasRendered) {
      renderAdvList();
    }
    if (target === 'postapka' && !guideState.postapkaRendered) {
      renderPostapka();
    }
    if (target === 'pravilnici') {
      ensurePravilniciInit();
      autoCacheAllPdfsOnStartup(true);
      autoCacheAllSignImages(true);
    }
    if (target === 'znaci') {
      if (!znaciState.rendered) renderZnaci();
      autoCacheAllSignImages(true);
      autoCacheAllPdfsOnStartup(true);
    }
    if (target === 'beleski' && window.PRIRACNIK_BELESKI) {
      window.PRIRACNIK_BELESKI.onEnter(forcedBeleskiTab);
    }

    updateHomeFavLabel();
    window.scrollTo({ top: 0, behavior: 'auto' });
    dom.btnScrollTop.hidden = true;
  }

  function resolveInitialPage() {
    const h = (location.hash || '').replace(/^#/, '').toLowerCase();
    if (h === 'izrazi') return 'postapka';
    if (h === 'potsetnik' || h === 'napreden' || h === 'postapka' || h === 'pravilnici' || h === 'znaci' || h === 'beleski' || h === 'zanas' || h === 'home') {
      return h;
    }
    return 'home';
  }

  window.addEventListener('hashchange', () => {
    navigateToPage(resolveInitialPage(), false);
  });
  window.addEventListener('popstate', () => {
    navigateToPage(resolveInitialPage(), false);
  });

  // ------------------------------------------------------------------------
  // 13. Stats, IndexedDB Local Sync & Service Worker Registration
  // ------------------------------------------------------------------------
  function populateStats() {
    dom.countAll.textContent = DB.stats.total;
    dom.countZbsp.textContent = DB.stats.zbsp;
    dom.countZv.textContent = DB.stats.zv;
    dom.countZlk.textContent = DB.stats.zlk + DB.stats.zppjrm;
    if (dom.countKz) dom.countKz.textContent = DB.stats.kz || 0;

    const totalCsvArticles =
      Object.keys(LAWS.zbsp || {}).length +
      Object.keys(LAWS.zv || {}).length +
      Object.keys(LAWS.zlk || {}).length +
      Object.keys(LAWS.zppjrm || {}).length +
      Object.keys(LAWS.kz || {}).length;

    if (dom.homeStatTotal) dom.homeStatTotal.textContent = DB.stats.total;
    if (dom.homeStatLaws) dom.homeStatLaws.textContent = totalCsvArticles;
    if (dom.homeTagZbsp) dom.homeTagZbsp.textContent = DB.stats.zbsp;
    if (dom.homeTagZv) dom.homeTagZv.textContent = DB.stats.zv;
    if (dom.homeTagZlk) dom.homeTagZlk.textContent = DB.stats.zlk + DB.stats.zppjrm;
    if (dom.homeTagKz) dom.homeTagKz.textContent = DB.stats.kz || 0;

    if (ADV && ADV.stats) {
      if (dom.homeAdvTagZbsp) dom.homeAdvTagZbsp.textContent = ADV.stats.zbsp;
      if (dom.homeAdvTagZv) dom.homeAdvTagZv.textContent = ADV.stats.zv;
      if (dom.homeAdvTagZlk) dom.homeAdvTagZlk.textContent = ADV.stats.zlk + ADV.stats.zppjrm;
      if (dom.homeAdvTagKz) dom.homeAdvTagKz.textContent = ADV.stats.kz || 0;
      if (dom.advCountAll) dom.advCountAll.textContent = ADV.stats.total;
      if (dom.advCountZbsp) dom.advCountZbsp.textContent = ADV.stats.zbsp;
      if (dom.advCountZv) dom.advCountZv.textContent = ADV.stats.zv;
      if (dom.advCountZlk) dom.advCountZlk.textContent = ADV.stats.zlk + ADV.stats.zppjrm;
      if (dom.advCountKz) dom.advCountKz.textContent = ADV.stats.kz || 0;
      if (dom.advSubtitle) dom.advSubtitle.textContent = `Целосни бази • ${ADV.stats.total} членови`;
    }

    if (GUIDES) {
      const izraziCount = GUIDES.izrazi?.items?.length || 0;
      const postapkaCount = GUIDES.postapka?.sections?.length || 0;
      const planoviCount = GUIDES.planovi?.plans?.length || 0;
      const totalParts = postapkaCount + (izraziCount > 0 ? 1 : 0) + (planoviCount > 0 ? 1 : 0);
      if (dom.homeIzraziCount) dom.homeIzraziCount.textContent = izraziCount;
      if (dom.homePostapkaCount) dom.homePostapkaCount.textContent = postapkaCount;
      if (dom.homePlanoviCount) dom.homePlanoviCount.textContent = planoviCount;
      if (dom.postapkaSubtitle) dom.postapkaSubtitle.textContent = `Прирачник • ${totalParts} целини`;
    }

    if (PRAVILNICI && PRAVILNICI.items) {
      if (dom.homePravilniciCount) dom.homePravilniciCount.textContent = PRAVILNICI.items.length;
      if (dom.pravilniciSubtitle) dom.pravilniciSubtitle.textContent = `${PRAVILNICI.items.length} PDF документи • Локално читање`;
    }

    if (ZNACI && ZNACI.items) {
      if (dom.homeZnaciCount) dom.homeZnaciCount.textContent = ZNACI.items.length;
      if (dom.znaciSubtitle) dom.znaciSubtitle.textContent = `${ZNACI.items.length} знаци • ${ZNACI.categories.length} категории • PDF Правилник`;
    }

    if (dom.aboutVersion) {
      renderAboutVersion();
    }
    updateHomeFavLabel();

    dom.infoStatsGrid.innerHTML = `
      <div class="stat-tile">
        <div class="stat-val">${DB.stats.total}</div>
        <div class="stat-lbl">Одредби во прирачник</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val">${totalCsvArticles}</div>
        <div class="stat-lbl">Оригинални членови (CSV)</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val">${DB.stats.withBan}</div>
        <div class="stat-lbl">Со забрана (3–12м)</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val">${DB.stats.withSeizure}</div>
        <div class="stat-lbl">Одземање 30 дена</div>
      </div>
    `;
  }

  function syncToIndexedDB() {
    if (!('indexedDB' in window)) return;
    try {
      const req = indexedDB.open('PotsetnikMVR_LocalDB', 1);
      req.onupgradeneeded = (ev) => {
        const idb = ev.target.result;
        if (!idb.objectStoreNames.contains('meta')) idb.createObjectStore('meta', { keyPath: 'key' });
        if (!idb.objectStoreNames.contains('potsetnik')) idb.createObjectStore('potsetnik', { keyPath: 'id' });
        if (!idb.objectStoreNames.contains('laws')) idb.createObjectStore('laws', { keyPath: 'id' });
      };
      req.onsuccess = (ev) => {
        const idb = ev.target.result;
        const txCheck = idb.transaction('meta', 'readonly');
        const getVer = txCheck.objectStore('meta').get('version');
        getVer.onsuccess = () => {
          if (getVer.result && getVer.result.value === DB.version) {
            dom.idbStatusNote.textContent =
              `Локална база v${DB.version} е активна и зачувана во меморијата на телефонот (IndexedDB). Работи 100% без интернет. Закони и измени согласно 01.01.2027 година.`;
            return;
          }
          const tx = idb.transaction(['meta', 'potsetnik', 'laws'], 'readwrite');
          const pStore = tx.objectStore('potsetnik');
          const lStore = tx.objectStore('laws');
          for (const item of DB.items) pStore.put(item);
          for (const [lawCode, map] of Object.entries(LAWS)) {
            for (const [artKey, artVal] of Object.entries(map)) {
              lStore.put({ id: `${lawCode}:${artKey}`, lawCode, artKey, ...artVal });
            }
          }
          tx.objectStore('meta').put({ key: 'version', value: DB.version, syncedAt: new Date().toISOString() });
          tx.oncomplete = () => {
            dom.idbStatusNote.textContent =
              `Локална база v${DB.version} е активна и зачувана во меморијата на телефонот (IndexedDB). Работи 100% без интернет. Закони и измени согласно 01.01.2027 година.`;
          };
        };
      };
    } catch {}
  }

  let swVersionInfo = { version: 'v2026-68', buildDate: '28-Dec-2026' };

  function renderAboutVersion() {
    if (!dom.aboutVersion) return;
    dom.aboutVersion.textContent =
      `Верзија ${DB.version} • ${swVersionInfo.version} (${swVersionInfo.buildDate}) • Локална офлајн PWA апликација`;
  }

  function syncSwVersionFromCache() {
    if ('caches' in window) {
      caches.keys().then((keys) => {
        const matched = keys
          .map((k) => k.match(/^potsetnik-mvr-(v\d+-\d+)$/i))
          .filter(Boolean)
          .map((m) => m[1]);
        if (matched.length > 0) {
          matched.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
          swVersionInfo.version = matched[matched.length - 1];
          renderAboutVersion();
        }
      }).catch(() => {});
    }
  }

  function requestSwVersion(reg) {
    try {
      const worker = (reg && (reg.active || reg.waiting || reg.installing)) || navigator.serviceWorker.controller;
      if (worker) worker.postMessage({ type: 'GET_SW_VERSION' });
    } catch {}
  }

  function registerServiceWorker() {
    syncSwVersionFromCache();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'SW_VERSION_INFO') {
          if (event.data.version) swVersionInfo.version = event.data.version;
          if (event.data.buildDate) swVersionInfo.buildDate = event.data.buildDate;
          renderAboutVersion();
        }
      });
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        syncSwVersionFromCache();
        requestSwVersion();
      });
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        dom.dbStatusEls.forEach((el) => {
          el.textContent = 'Офлајн • Локална база';
        });
        requestSwVersion(reg);
        navigator.serviceWorker.ready.then((readyReg) => {
          syncSwVersionFromCache();
          requestSwVersion(readyReg);
        }).catch(() => {});
      }).catch(() => {});
    }
  }

  // PWA Install detection & Compact Header/About Install Button
  let deferredInstallPrompt = null;
  let relatedAppInstalled = false;

  function isPwaInstalled() {
    try {
      if (relatedAppInstalled) return true;
      if (window.matchMedia && (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches
      )) return true;
      if (window.navigator && window.navigator.standalone === true) return true;
      if (document.referrer && document.referrer.startsWith('android-app://')) return true;
    } catch {}
    return false;
  }

  function isIosDevice() {
    try {
      const ua = navigator.userAgent || '';
      return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    } catch {
      return false;
    }
  }

  function syncInstallUi() {
    const installed = isPwaInstalled();
    if (dom.btnHomeInstallPwa) {
      dom.btnHomeInstallPwa.hidden = installed;
    }
    if (dom.btnInstallPwa) {
      dom.btnInstallPwa.hidden = installed || !deferredInstallPrompt;
    }
  }

  function openInstallHelpDialog() {
    if (!dom.installHelpDialog || !dom.installHelpSteps) {
      window.location.href = 'install-guide.html';
      return;
    }
    const ios = isIosDevice();
    if (dom.installHelpSubtitle) {
      dom.installHelpSubtitle.textContent = ios
        ? 'На iPhone / iPad (Safari) следете ги овие 3 чекори:'
        : 'На Android (Chrome / Samsung Internet) следете ги овие 3 чекори:';
    }
    const steps = ios
      ? [
          'Отворете ја страната во <strong>Safari</strong>.',
          'Притиснете на копчето <strong>Сподели (Share)</strong> на дното на екранот.',
          'Изберете <strong>„Додај на почетниот екран“ (Add to Home Screen)</strong> и потврдете со <strong>Додај</strong>.'
        ]
      : [
          'Отворете ја страната во <strong>Google Chrome</strong> (преку <strong>https://</strong>).',
          'Притиснете на менито <strong>⋮</strong> (горе десно).',
          'Изберете <strong>„Инсталирај апликација“</strong> или <strong>„Додај на почетен екран“ → „Инсталирај“</strong>.'
        ];
    dom.installHelpSteps.innerHTML = steps.map((s) => `<li>${s}</li>`).join('');
    if (typeof dom.installHelpDialog.showModal === 'function') {
      dom.installHelpDialog.showModal();
    } else {
      dom.installHelpDialog.setAttribute('open', '');
    }
  }

  async function triggerPwaInstall() {
    if (isPwaInstalled()) {
      syncInstallUi();
      showToast('Апликацијата е веќе инсталирана');
      return;
    }
    if (deferredInstallPrompt) {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      try {
        promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice && choice.outcome === 'accepted') {
          showToast('Апликацијата се инсталира...');
          if (dom.btnHomeInstallPwa) dom.btnHomeInstallPwa.hidden = true;
          if (dom.btnInstallPwa) dom.btnInstallPwa.hidden = true;
        } else {
          syncInstallUi();
        }
      } catch {
        openInstallHelpDialog();
      }
      return;
    }
    openInstallHelpDialog();
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    syncInstallUi();
  });

  if (dom.btnInstallPwa) {
    dom.btnInstallPwa.addEventListener('click', triggerPwaInstall);
  }
  if (dom.btnHomeInstallPwa) {
    dom.btnHomeInstallPwa.addEventListener('click', triggerPwaInstall);
  }

  // Listen for standalone display-mode change (when installed)
  try {
    const standaloneMq = window.matchMedia && window.matchMedia('(display-mode: standalone)');
    if (standaloneMq && typeof standaloneMq.addEventListener === 'function') {
      standaloneMq.addEventListener('change', syncInstallUi);
    }
  } catch {}

  // Check if related TWA / installed app already exists on device
  try {
    if ('getInstalledRelatedApps' in navigator && typeof navigator.getInstalledRelatedApps === 'function') {
      navigator.getInstalledRelatedApps().then((apps) => {
        if (Array.isArray(apps) && apps.length > 0) {
          relatedAppInstalled = true;
          syncInstallUi();
        }
      }).catch(() => {});
    }
  } catch {}

  // Initial visibility sync on startup
  syncInstallUi();

  // Automatically trigger full offline download (all 309 sign images + all 5 PDFs) upon PWA install
  window.addEventListener('appinstalled', () => {
    relatedAppInstalled = true;
    deferredInstallPrompt = null;
    syncInstallUi();
    showToast('Прирачник е успешно инсталиран!');
    triggerSwFullPrecache();
    autoCacheAllSignImages(true);
    autoCacheAllPdfsOnStartup(true);
  });

  function triggerSwFullPrecache() {
    if (!('serviceWorker' in navigator)) return;
    try {
      const target = navigator.serviceWorker.controller;
      if (target) {
        target.postMessage({ type: 'PRECACHE_ALL_OFFLINE' });
      } else {
        navigator.serviceWorker.ready.then((reg) => {
          const sw = reg.active || reg.waiting || reg.installing;
          if (sw) sw.postMessage({ type: 'PRECACHE_ALL_OFFLINE' });
        }).catch(() => {});
      }
    } catch {}
  }

  // ------------------------------------------------------------------------
  // 13. Event Listeners
  // ------------------------------------------------------------------------
  function toggleAllCategories(container, collapsedSet) {
    const sections = container.querySelectorAll('section.category-group[data-cat-key]');
    if (!sections.length) return;

    const allCollapsed = Array.from(sections).every((sec) => sec.classList.contains('is-collapsed'));
    const nextCollapsed = !allCollapsed;

    for (const sec of sections) {
      const key = sec.dataset.catKey;
      if (nextCollapsed) collapsedSet.add(key);
      else collapsedSet.delete(key);
      sec.classList.toggle('is-collapsed', nextCollapsed);
      const headerBtn = sec.querySelector('.category-header');
      if (headerBtn) headerBtn.setAttribute('aria-expanded', String(!nextCollapsed));
    }

    showToast(nextCollapsed ? 'Собрани сите категории' : 'Отворени сите категории');
  }

  let searchDebounce = null;
  dom.searchInput.addEventListener('input', () => {
    state.query = dom.searchInput.value;
    if (state.query.trim()) state.collapsedCats.clear();
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(renderList, 60);
  });

  dom.btnClearSearch.addEventListener('click', () => {
    state.query = '';
    dom.searchInput.value = '';
    renderList();
    dom.searchInput.focus();
  });

  dom.lawTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.law-tab');
    if (!btn) return;
    state.lawFilter = btn.dataset.law;
    state.categoryKey = '';
    for (const tab of dom.lawTabs.querySelectorAll('.law-tab')) {
      const active = tab === btn;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    }
    renderList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  dom.chipCategory.addEventListener('click', () => openCategoryDialog('potsetnik'));
  dom.btnCategories.addEventListener('click', () => openCategoryDialog('potsetnik'));

  dom.chipBan.addEventListener('click', () => {
    state.measureFilter = state.measureFilter === 'zabrana' ? '' : 'zabrana';
    renderList();
  });

  dom.chipSeizure.addEventListener('click', () => {
    state.measureFilter = state.measureFilter === 'odzemanje' ? '' : 'odzemanje';
    renderList();
  });

  dom.chipFav.addEventListener('click', () => {
    state.onlyFavs = !state.onlyFavs;
    renderList();
  });

  function resetAllFilters() {
    state.query = '';
    state.lawFilter = 'all';
    state.categoryKey = '';
    state.measureFilter = '';
    state.onlyFavs = false;
    dom.searchInput.value = '';
    for (const tab of dom.lawTabs.querySelectorAll('.law-tab')) {
      const active = tab.dataset.law === 'all';
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    }
    renderList();
  }

  dom.chipReset.addEventListener('click', resetAllFilters);
  dom.btnEmptyReset.addEventListener('click', resetAllFilters);

  dom.viewSwitcher.addEventListener('click', (e) => {
    const btn = e.target.closest('.view-btn');
    if (!btn) return;
    const nextView = btn.dataset.view;
    if (nextView === state.viewMode) {
      if (nextView === 'cards' || nextView === 'table') {
        toggleAllCategories(dom.entriesContainer, state.collapsedCats);
      }
      return;
    }
    state.viewMode = nextView;
    try {
      localStorage.setItem(STORAGE_VIEW, nextView);
    } catch {}
    renderList();
  });

  // Delegated click & keyboard handling on entries container
  function handleEntryActivation(target) {
    const favBtn = target.closest('[data-fav-id]');
    if (favBtn) {
      const id = favBtn.dataset.favId;
      if (state.favorites.has(id)) {
        state.favorites.delete(id);
        showToast('Отстрането од омилени');
      } else {
        state.favorites.add(id);
        showToast('Додадено во омилени ★');
      }
      saveFavs(state.favorites);
      updateHomeFavLabel();
      renderList();
      return;
    }

    const catBtn = target.closest('[data-toggle-cat]');
    if (catBtn) {
      const key = catBtn.dataset.toggleCat;
      const willCollapse = !state.collapsedCats.has(key);
      if (willCollapse) state.collapsedCats.add(key);
      else state.collapsedCats.delete(key);
      const sec = catBtn.closest('section.category-group');
      if (sec) {
        sec.classList.toggle('is-collapsed', willCollapse);
        catBtn.setAttribute('aria-expanded', String(!willCollapse));
      } else {
        renderList();
      }
      return;
    }

    const card = target.closest('[data-open-id]');
    if (card) {
      state.dialogReturnTo = null;
      const item = indexedItems.find(i => i.id === card.dataset.openId);
      if (item) renderReminderInModal(item, false);
    }
  }

  dom.entriesContainer.addEventListener('click', (e) => handleEntryActivation(e.target));
  dom.entriesContainer.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest('[data-open-id]');
      if (card && !e.target.closest('button')) {
        e.preventDefault();
        handleEntryActivation(card);
      }
    }
  });

  // ------------------------------------------------------------------------
  // 13b. Event Listeners for Напреден потсетник (independent from Потсетник)
  // ------------------------------------------------------------------------
  if (dom.advSearchInput) {
    let advSearchDebounce = null;
    dom.advSearchInput.addEventListener('input', () => {
      advState.query = dom.advSearchInput.value;
      if (advState.query.trim()) advState.collapsedCats.clear();
      clearTimeout(advSearchDebounce);
      advSearchDebounce = setTimeout(renderAdvList, 80);
    });

    dom.advBtnClearSearch.addEventListener('click', () => {
      advState.query = '';
      dom.advSearchInput.value = '';
      renderAdvList();
      dom.advSearchInput.focus();
    });

    dom.advLawTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.law-tab');
      if (!btn) return;
      advState.lawFilter = btn.dataset.law;
      advState.categoryKey = '';
      for (const tab of dom.advLawTabs.querySelectorAll('.law-tab')) {
        const active = tab === btn;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-pressed', String(active));
      }
      renderAdvList();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    dom.advChipCategory.addEventListener('click', () => openCategoryDialog('napreden'));
    dom.advBtnCategories.addEventListener('click', () => openCategoryDialog('napreden'));

    dom.advChipFines.addEventListener('click', () => {
      advState.onlyFines = !advState.onlyFines;
      renderAdvList();
    });

    dom.advChipBan.addEventListener('click', () => {
      advState.onlyBan = !advState.onlyBan;
      renderAdvList();
    });

    dom.advChipFav.addEventListener('click', () => {
      advState.onlyFavs = !advState.onlyFavs;
      renderAdvList();
    });

    function resetAllAdvFilters() {
      advState.query = '';
      advState.lawFilter = 'all';
      advState.categoryKey = '';
      advState.onlyFines = false;
      advState.onlyBan = false;
      advState.onlyFavs = false;
      dom.advSearchInput.value = '';
      for (const tab of dom.advLawTabs.querySelectorAll('.law-tab')) {
        const active = tab.dataset.law === 'all';
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-pressed', String(active));
      }
      renderAdvList();
    }

    dom.advChipReset.addEventListener('click', resetAllAdvFilters);
    dom.advBtnEmptyReset.addEventListener('click', resetAllAdvFilters);

    dom.advViewSwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.view-btn');
      if (!btn) return;
      const nextView = btn.dataset.view;
      if (nextView === advState.viewMode) {
        if (nextView === 'cards' || nextView === 'table') {
          toggleAllCategories(dom.advEntriesContainer, advState.collapsedCats);
        }
        return;
      }
      advState.viewMode = nextView;
      try {
        localStorage.setItem(STORAGE_ADV_VIEW, nextView);
      } catch {}
      renderAdvList();
    });

    function handleAdvEntryActivation(target) {
      const favBtn = target.closest('[data-adv-fav-id]');
      if (favBtn) {
        const id = favBtn.dataset.advFavId;
        if (advState.favorites.has(id)) {
          advState.favorites.delete(id);
          showToast('Отстрането од омилени');
        } else {
          advState.favorites.add(id);
          showToast('Додадено во омилени ★');
        }
        saveFavSet(STORAGE_ADV_FAVS, advState.favorites);
        renderAdvList();
        return;
      }

      const catBtn = target.closest('[data-adv-toggle-cat]');
      if (catBtn) {
        const key = catBtn.dataset.advToggleCat;
        const willCollapse = !advState.collapsedCats.has(key);
        if (willCollapse) advState.collapsedCats.add(key);
        else advState.collapsedCats.delete(key);
        const sec = catBtn.closest('section.category-group');
        if (sec) {
          sec.classList.toggle('is-collapsed', willCollapse);
          catBtn.setAttribute('aria-expanded', String(!willCollapse));
        } else {
          renderAdvList();
        }
        return;
      }

      const card = target.closest('[data-adv-open-id]');
      if (card) {
        state.dialogReturnTo = null;
        const item = indexedAdvItems.find(i => i.id === card.dataset.advOpenId);
        if (item) renderAdvancedInModal(item, false);
      }
    }

    dom.advEntriesContainer.addEventListener('click', (e) => handleAdvEntryActivation(e.target));
    dom.advEntriesContainer.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('[data-adv-open-id]');
        if (card && !e.target.closest('button')) {
          e.preventDefault();
          handleAdvEntryActivation(card);
        }
      }
    });
  }

  // Inside Law Reader Modal: Jump to Stav & Cross-Reference links
  dom.lawDialogBody.addEventListener('click', (e) => {
    const jumpBtn = e.target.closest('[data-jump-target]');
    if (jumpBtn) {
      const el = document.getElementById(jumpBtn.dataset.jumpTarget);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const refBtn = e.target.closest('[data-ref-law]');
    if (refBtn) {
      const refLaw = refBtn.dataset.refLaw;
      const refKey = refBtn.dataset.refKey;
      // Save current state to history stack
      if (state.currentDialogItemId && state.currentDialogSource === 'napreden') {
        state.dialogHistory.push({ type: 'advItem', id: state.currentDialogItemId });
      } else if (state.currentDialogItemId) {
        state.dialogHistory.push({ type: 'item', id: state.currentDialogItemId });
      } else {
        state.dialogHistory.push({
          type: 'titleOnly',
          title: dom.lawDialogTitle.textContent,
          pill: dom.lawDialogLawPill.textContent,
          pillLaw: dom.lawDialogLawPill.dataset.law || '',
          html: dom.lawDialogBody.innerHTML,
          copyText: state.currentDialogCopyText
        });
      }
      renderCrossRefArticle(refLaw, refKey);
    }
  });

  dom.btnLawBack.addEventListener('click', () => {
    const prev = state.dialogHistory.pop();
    if (!prev) return;
    if (prev.type === 'advItem') {
      const item = indexedAdvItems.find(i => i.id === prev.id);
      if (item) renderAdvancedInModal(item, true);
    } else if (prev.type === 'item') {
      const item = indexedItems.find(i => i.id === prev.id);
      if (item) renderReminderInModal(item, true);
    } else {
      state.currentDialogItemId = null;
      state.currentDialogSource = null;
      dom.btnLawBack.hidden = state.dialogHistory.length === 0;
      dom.lawDialogTitle.textContent = prev.title;
      dom.lawDialogLawPill.textContent = prev.pill;
      dom.lawDialogLawPill.dataset.law = prev.pillLaw || '';
      dom.lawDialogBody.innerHTML = prev.html;
      state.currentDialogCopyText = prev.copyText;
      updateDialogFavButton();
    }
  });

  dom.btnFontDown.addEventListener('click', () => {
    if (state.fontStep > 0) {
      state.fontStep--;
      applyFontSize();
    }
  });

  dom.btnFontUp.addEventListener('click', () => {
    if (state.fontStep < FONT_SIZES.length - 1) {
      state.fontStep++;
      applyFontSize();
    }
  });

  dom.btnDialogFav.addEventListener('click', () => {
    const id = state.currentDialogItemId;
    if (!id || !state.currentDialogSource) return;
    if (state.currentDialogSource === 'napreden') {
      if (advState.favorites.has(id)) {
        advState.favorites.delete(id);
        showToast('Отстрането од омилени');
      } else {
        advState.favorites.add(id);
        showToast('Додадено во омилени ★');
      }
      saveFavSet(STORAGE_ADV_FAVS, advState.favorites);
      updateDialogFavButton();
      renderAdvList();
      return;
    }

    if (state.favorites.has(id)) {
      state.favorites.delete(id);
      showToast('Отстрането од омилени');
    } else {
      state.favorites.add(id);
      showToast('Додадено во омилени ★');
    }
    saveFavs(state.favorites);
    updateHomeFavLabel();
    updateDialogFavButton();
    renderList();
  });

  dom.btnCopyArticle.addEventListener('click', () => {
    if (state.currentDialogCopyText) {
      copyText(state.currentDialogCopyText, 'Текстот од законот е копиран!');
    }
  });

  // Category dialog selection
  dom.catDialogBody.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-cat]');
    if (!btn) return;
    if (state.catDialogMode === 'napreden') {
      advState.categoryKey = btn.dataset.pickCat;
      dom.catDialog.close();
      renderAdvList();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    state.categoryKey = btn.dataset.pickCat;
    dom.catDialog.close();
    renderList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Theme toggles across all pages
  dom.themeButtons.forEach((btn) => {
    btn.addEventListener('click', toggleColorScheme);
  });

  // In-app document reader font controls (A− / 100% / A+)
  dom.docFontDownBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (guideState.docFontStep > 0) {
        guideState.docFontStep--;
        applyDocFontSize();
        showToast(`Големина на текст: ${DOC_FONT_STEPS[guideState.docFontStep].pct}`);
      }
    });
  });

  dom.docFontUpBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (guideState.docFontStep < DOC_FONT_STEPS.length - 1) {
        guideState.docFontStep++;
        applyDocFontSize();
        showToast(`Големина на текст: ${DOC_FONT_STEPS[guideState.docFontStep].pct}`);
      }
    });
  });

  dom.docFontResetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      guideState.docFontStep = 1;
      applyDocFontSize();
      showToast('Стандардна големина (100%)');
    });
  });

  // Постапка на УПС и поважни изрази search, section chips & reset
  if (dom.postapkaSearchInput) {
    let postapkaDebounce = null;
    dom.postapkaSearchInput.addEventListener('input', () => {
      guideState.postapkaQuery = dom.postapkaSearchInput.value;
      clearTimeout(postapkaDebounce);
      postapkaDebounce = setTimeout(renderPostapka, 60);
    });
    dom.postapkaBtnClear.addEventListener('click', () => {
      guideState.postapkaQuery = '';
      dom.postapkaSearchInput.value = '';
      renderPostapka();
      dom.postapkaSearchInput.focus();
    });
    dom.postapkaChips.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-postapka-sec]');
      if (!btn) return;
      guideState.postapkaSectionId = btn.dataset.postapkaSec;
      renderPostapka();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    dom.postapkaBtnReset.addEventListener('click', () => {
      guideState.postapkaQuery = '';
      guideState.postapkaSectionId = '';
      guideState.activePlanId = '';
      dom.postapkaSearchInput.value = '';
      renderPostapka();
    });

    function openPlanArticleInPriracnik(law, articleKey, stav) {
      const returnScrollY = window.scrollY || 0;
      const stavTokens = (s) => String(s || '').split(/[\/,\s]+/).map(x => x.trim()).filter(Boolean);
      const wantStav = String(stav || '').trim();

      // 1. Try exact law + article + stav in curated Прирачник
      let matched = null;
      if (wantStav) {
        matched = indexedItems.find(
          i => i.law === law && i.articleKey === articleKey && stavTokens(i.stav).includes(wantStav)
        );
      }
      // 2. Fallback to any item with same law + articleKey in Прирачник
      if (!matched) {
        matched = indexedItems.find(i => i.law === law && i.articleKey === articleKey);
      }

      if (matched) {
        state.query = '';
        dom.searchInput.value = '';
        state.lawFilter = (law === 'zlk' || law === 'zppjrm') ? 'zlk_jrm' : law;
        state.categoryKey = '';
        state.measureFilter = '';
        state.onlyFavs = false;
        syncLawTabsDom();
        renderList();
        state.dialogReturnTo = { page: 'postapka', scrollY: returnScrollY };
        navigateToPage('potsetnik', true);
        renderReminderInModal(matched, false);
        return;
      }

      // 3. Fallback to Напреден прирачник (1,210 full statutory articles)
      const advMatch = indexedAdvItems.find(i => i.law === law && i.articleKey === articleKey);
      if (advMatch) {
        advState.query = '';
        if (dom.advSearchInput) dom.advSearchInput.value = '';
        advState.lawFilter = (law === 'zlk' || law === 'zppjrm') ? 'zlk_jrm' : law;
        advState.categoryKey = '';
        advState.onlyFines = false;
        advState.onlyBan = false;
        advState.onlyFavs = false;
        if (dom.advLawTabs) {
          for (const tab of dom.advLawTabs.querySelectorAll('.law-tab')) {
            const active = tab.dataset.law === advState.lawFilter;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-pressed', String(active));
          }
        }
        renderAdvList();
        state.dialogReturnTo = { page: 'postapka', scrollY: returnScrollY };
        navigateToPage('napreden', true);
        renderAdvancedInModal(advMatch, false);
        return;
      }

      showToast('Членот не е пронајден во базата');
    }

    dom.postapkaContainer.addEventListener('click', (e) => {
      const subBtn = e.target.closest('[data-pick-plan]');
      if (subBtn) {
        guideState.activePlanId = subBtn.dataset.pickPlan;
        renderPostapka();
        return;
      }

      const planRow = e.target.closest('[data-plan-law]');
      if (planRow) {
        openPlanArticleInPriracnik(
          planRow.dataset.planLaw,
          planRow.dataset.planArt,
          planRow.dataset.planStav
        );
      }
    });
  }

  // ------------------------------------------------------------------------
  // 13c. Правилници — In-Window Offline Mobile PDF Reader & Full-Text Search
  // ------------------------------------------------------------------------
  const PDF_CACHE_NAME = 'potsetnik-mvr-pdfs-v2';
  const PDF_IDB_NAME = 'PriracnikPdfStore';
  const PDF_IDB_STORE = 'pdfs';
  const STORAGE_PDF_NIGHT = 'potsetnik_pdf_night_v1';
  const STORAGE_PDF_LAST_PAGES = 'potsetnik_pdf_last_pages_v1';
  const STORAGE_PDF_BOOKMARKS = 'potsetnik_pdf_bookmarks_v1';
  const PDF_ZOOM_STEPS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0];

  function loadJsonObj(key) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveJsonObj(key, obj) {
    try {
      localStorage.setItem(key, JSON.stringify(obj));
    } catch {}
  }

  const pdfState = {
    initialized: false,
    autoCacheStarted: false,
    listQuery: '',
    cachedUrls: new Set(),
    activeDocMeta: null,
    pdfDoc: null,
    pageNum: 1,
    totalPages: 0,
    zoomIdx: 2,             // index 2 => 1.0 (100% Fit Width)
    zoomScale: 1.0,         // exact scale (supports pinch-to-zoom smoothly)
    rotation: 0,            // 0 | 90 | 180 | 270
    nightMode: (() => {
      try { return localStorage.getItem(STORAGE_PDF_NIGHT) === '1'; } catch { return false; }
    })(),
    fullscreen: false,
    lastPages: loadJsonObj(STORAGE_PDF_LAST_PAGES),
    bookmarks: loadJsonObj(STORAGE_PDF_BOOKMARKS), // { docId: [pageNum, ...] }
    renderTask: null,
    pageTexts: new Map(),   // pageNum -> { raw, canon }
    matches: [],            // [{ pageNum, snippetHtml }]
    matchIdx: -1,
    searchToken: 0,
    isCachingAll: false,
    returnTo: null          // { page: 'znaci', scrollY } when jumped from a Traffic Sign
  };

  if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
  }

  function isValidPdfBytes(u8) {
    if (!u8 || u8.length < 8) return false;
    const limit = Math.min(u8.length - 4, 1024);
    for (let i = 0; i < limit; i++) {
      if (u8[i] === 0x25 && u8[i + 1] === 0x50 && u8[i + 2] === 0x44 && u8[i + 3] === 0x46 && u8[i + 4] === 0x2d) {
        return true; // %PDF-
      }
    }
    return false;
  }

  let pdfIdbPromise = null;
  function openPdfIdb() {
    if (pdfIdbPromise) return pdfIdbPromise;
    pdfIdbPromise = new Promise((resolve) => {
      if (!('indexedDB' in window)) { resolve(null); return; }
      try {
        const req = indexedDB.open(PDF_IDB_NAME, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(PDF_IDB_STORE)) {
            db.createObjectStore(PDF_IDB_STORE);
          }
        };
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return pdfIdbPromise;
  }

  async function idbGetPdf(key) {
    const db = await openPdfIdb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(PDF_IDB_STORE, 'readonly');
        const req = tx.objectStore(PDF_IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbPutPdf(key, arrayBuffer) {
    const db = await openPdfIdb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(PDF_IDB_STORE, 'readwrite');
        tx.objectStore(PDF_IDB_STORE).put(arrayBuffer, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async function idbHasPdf(key) {
    const db = await openPdfIdb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(PDF_IDB_STORE, 'readonly');
        const req = tx.objectStore(PDF_IDB_STORE).getKey(key);
        req.onsuccess = () => resolve(Boolean(req.result));
        req.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  function resolvePdfFullUrl(relUrl) {
    try {
      return new URL(relUrl, location.href).href;
    } catch {
      return relUrl;
    }
  }

  async function refreshPdfCacheStatus() {
    const items = (PRAVILNICI && PRAVILNICI.items) || [];
    pdfState.cachedUrls.clear();
    let cache = null;
    if ('caches' in window) {
      try { cache = await caches.open(PDF_CACHE_NAME); } catch {}
    }
    for (const it of items) {
      let found = false;
      if (cache) {
        try {
          const hit = await cache.match(resolvePdfFullUrl(it.url), { ignoreSearch: true });
          if (hit && !(hit.headers.get('content-type') || '').toLowerCase().includes('text/html')) {
            found = true;
          }
        } catch {}
      }
      if (!found) {
        found = await idbHasPdf(it.id);
      }
      if (found) pdfState.cachedUrls.add(it.url);
    }
    updatePdfOfflineBar();
    renderPravilniciList();
  }

  function updatePdfOfflineBar() {
    if (!dom.pdfOfflineStatus) return;
    const items = (PRAVILNICI && PRAVILNICI.items) || [];
    const total = items.length;
    const cached = items.filter(it => pdfState.cachedUrls.has(it.url)).length;

    if (total === 0) {
      dom.pdfOfflineStatus.textContent = 'Нема додадени PDF правилници';
      dom.pdfOfflineSub.textContent = 'Додадете .pdf документи во папката pravilnici.';
      return;
    }

    if (cached === total) {
      dom.pdfOfflineStatus.textContent = `✓ Сите ${total} PDF правилници се зачувани офлајн`;
      dom.pdfOfflineSub.textContent = 'Достапни се локално на телефонот за читање и пребарување без интернет.';
    } else {
      dom.pdfOfflineStatus.textContent = `Автоматско зачувување: ${cached} од ${total} PDF документи...`;
      dom.pdfOfflineSub.textContent = 'Правилниците се снимаат автоматски локално на уредот за офлајн работа.';
    }
  }

  async function cacheSinglePdf(docMeta) {
    try {
      const fullUrl = resolvePdfFullUrl(docMeta.url);
      // Already stored in IndexedDB?
      if (await idbHasPdf(docMeta.id)) {
        pdfState.cachedUrls.add(docMeta.url);
        return true;
      }
      // Check CacheStorage first
      if ('caches' in window) {
        try {
          const cache = await caches.open(PDF_CACHE_NAME);
          const existing = await cache.match(fullUrl, { ignoreSearch: true });
          if (existing) {
            const buf = await existing.clone().arrayBuffer();
            if (isValidPdfBytes(new Uint8Array(buf))) {
              await idbPutPdf(docMeta.id, buf);
              pdfState.cachedUrls.add(docMeta.url);
              return true;
            } else {
              await cache.delete(fullUrl, { ignoreSearch: true });
            }
          }
        } catch {}
      }
      // Fetch fresh from server/origin
      const resp = await fetch(docMeta.url, { cache: 'no-store' });
      if (!resp.ok) return false;
      const buf = await resp.clone().arrayBuffer();
      if (!isValidPdfBytes(new Uint8Array(buf))) return false;
      await idbPutPdf(docMeta.id, buf);
      if ('caches' in window) {
        try {
          const cache = await caches.open(PDF_CACHE_NAME);
          await cache.put(fullUrl, resp);
        } catch {}
      }
      pdfState.cachedUrls.add(docMeta.url);
      return true;
    } catch {
      return false;
    }
  }

  function renderPravilniciList() {
    if (!dom.pravilniciContainer) return;
    const items = (PRAVILNICI && PRAVILNICI.items) || [];
    const tokens = tokenizeGuideQuery(pdfState.listQuery);
    if (dom.pravilniciBtnClear) dom.pravilniciBtnClear.hidden = !pdfState.listQuery;

    const filtered = items.filter(it => {
      if (tokens.length === 0) return true;
      const blob = expandSynonyms(toCanonicalCyrillic(`${it.num} ${it.title} ${it.filename}`));
      return tokens.every(t => blob.includes(t));
    });

    if (filtered.length === 0) {
      dom.pravilniciContainer.innerHTML = '';
      if (dom.pravilniciEmptyState) dom.pravilniciEmptyState.hidden = false;
      return;
    }

    if (dom.pravilniciEmptyState) dom.pravilniciEmptyState.hidden = true;
    dom.pravilniciContainer.innerHTML = filtered.map(it => {
      const isCached = pdfState.cachedUrls.has(it.url);
      return `
        <button type="button" class="pdf-doc-card" data-open-pdf="${escapeHtml(it.id)}">
          <div class="pdf-doc-num">${String(it.num).padStart(2, '0')}</div>
          <div class="pdf-doc-main">
            <div class="pdf-doc-title">${highlightMatches(it.title, tokens)}</div>
            <div class="pdf-doc-meta">
              <span class="pdf-size-pill">PDF • ${escapeHtml(it.sizeLabel)}</span>
              ${isCached ? '<span class="pdf-cached-pill">✓ Офлајн</span>' : '<span class="pdf-online-pill">Локален фајл</span>'}
            </div>
          </div>
          <span class="pdf-doc-arrow" aria-hidden="true">→</span>
        </button>
      `;
    }).join('');
  }

  function autoCacheAllPdfsOnStartup(forceRetry = false) {
    if (pdfState.autoCacheRunning) return;
    const items = (PRAVILNICI && PRAVILNICI.items) || [];
    if (!items.length) return;
    if (pdfState.autoCacheStarted && !forceRetry) return;
    pdfState.autoCacheStarted = true;
    pdfState.autoCacheRunning = true;

    // Automatically save ALL PDFs locally on iPhone & Android on app open, install, or entering Правилници/Знаци
    (async () => {
      try {
        await refreshPdfCacheStatus();
        const missing = items.filter(it => !pdfState.cachedUrls.has(it.url));
        for (const docMeta of missing) {
          await cacheSinglePdf(docMeta);
          updatePdfOfflineBar();
          if (pdfState.initialized) renderPravilniciList();
        }
      } finally {
        pdfState.autoCacheRunning = false;
        updatePdfOfflineBar();
        updateZnaciOfflineBar();
      }
    })();
  }

  function ensurePravilniciInit() {
    if (!pdfState.initialized) {
      pdfState.initialized = true;
      renderPravilniciList();
      refreshPdfCacheStatus();
      autoCacheAllPdfsOnStartup();
    } else {
      updatePdfOfflineBar();
    }
  }

  function closePdfReader() {
    pdfState.searchToken++;
    if (pdfState.renderTask) {
      try { pdfState.renderTask.cancel(); } catch {}
      pdfState.renderTask = null;
    }
    if (pdfState.pdfDoc) {
      try { pdfState.pdfDoc.destroy(); } catch {}
      pdfState.pdfDoc = null;
    }
    pdfState.activeDocMeta = null;
    pdfState.pageTexts.clear();
    pdfState.matches = [];
    pdfState.matchIdx = -1;
    pdfState.rotation = 0;
    setPdfFullscreen(false);
    if (dom.pravilniciReaderView) dom.pravilniciReaderView.hidden = true;
    if (dom.pravilniciListView) dom.pravilniciListView.hidden = false;
    if (pdfState.returnTo) {
      const ret = pdfState.returnTo;
      pdfState.returnTo = null;
      navigateToPage(ret.page, true);
      requestAnimationFrame(() => {
        window.scrollTo({ top: ret.scrollY || 0, behavior: 'auto' });
      });
      return;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function applyPdfNightUi() {
    if (dom.pdfCanvas) dom.pdfCanvas.classList.toggle('is-night', pdfState.nightMode);
    if (dom.btnPdfNight) {
      dom.btnPdfNight.classList.toggle('is-active', pdfState.nightMode);
      dom.btnPdfNight.setAttribute('aria-pressed', String(pdfState.nightMode));
    }
  }

  function setPdfFullscreen(enabled) {
    pdfState.fullscreen = Boolean(enabled);
    if (dom.pravilniciReaderView) dom.pravilniciReaderView.classList.toggle('is-fullscreen', pdfState.fullscreen);
    if (dom.btnPdfFullscreen) {
      dom.btnPdfFullscreen.classList.toggle('is-active', pdfState.fullscreen);
      dom.btnPdfFullscreen.setAttribute('aria-pressed', String(pdfState.fullscreen));
    }
    if (dom.btnPdfExitFullscreen) dom.btnPdfExitFullscreen.hidden = !pdfState.fullscreen;
  }

  function renderPdfBookmarks() {
    if (!dom.pdfBookmarksBar || !pdfState.activeDocMeta) return;
    const list = pdfState.bookmarks[pdfState.activeDocMeta.id] || [];
    const isBookmarked = list.includes(pdfState.pageNum);
    if (dom.btnPdfBookmark) {
      dom.btnPdfBookmark.classList.toggle('is-active', isBookmarked);
      dom.btnPdfBookmark.setAttribute('aria-pressed', String(isBookmarked));
      dom.btnPdfBookmark.textContent = isBookmarked ? '★ Обележана' : '☆ Обележи';
    }
    if (list.length === 0) {
      dom.pdfBookmarksBar.hidden = true;
      dom.pdfBookmarksBar.innerHTML = '';
      return;
    }
    dom.pdfBookmarksBar.hidden = false;
    const pills = list
      .slice()
      .sort((a, b) => a - b)
      .map(p => `<button type="button" class="pdf-bm-pill${p === pdfState.pageNum ? ' is-active' : ''}" data-pdf-jump="${p}">★ Стр. ${p}</button>`)
      .join('');
    dom.pdfBookmarksBar.innerHTML = `<span class="pdf-bm-label">Обележани:</span>${pills}`;
  }

  function updatePdfZoomUi() {
    const pct = Math.round(pdfState.zoomScale * 100);
    if (dom.btnPdfZoomReset) dom.btnPdfZoomReset.textContent = `${pct}%`;
    if (dom.btnPdfZoomOut) dom.btnPdfZoomOut.disabled = pdfState.zoomScale <= PDF_ZOOM_STEPS[0] + 0.01;
    if (dom.btnPdfZoomIn) dom.btnPdfZoomIn.disabled = pdfState.zoomScale >= PDF_ZOOM_STEPS[PDF_ZOOM_STEPS.length - 1] - 0.01;
  }

  function updatePdfPageControls() {
    if (dom.pdfPageInput) {
      dom.pdfPageInput.value = String(pdfState.pageNum);
      dom.pdfPageInput.max = String(pdfState.totalPages || 1);
    }
    if (dom.pdfPageSlider) {
      dom.pdfPageSlider.max = String(pdfState.totalPages || 1);
      dom.pdfPageSlider.value = String(pdfState.pageNum);
    }
    if (dom.pdfTotalPages) dom.pdfTotalPages.textContent = String(pdfState.totalPages || 1);
    if (dom.btnPdfPrevPage) dom.btnPdfPrevPage.disabled = pdfState.pageNum <= 1;
    if (dom.btnPdfNextPage) dom.btnPdfNextPage.disabled = pdfState.pageNum >= pdfState.totalPages;
    if (dom.pdfReaderMeta && pdfState.activeDocMeta) {
      dom.pdfReaderMeta.textContent = `Стр. ${pdfState.pageNum} од ${pdfState.totalPages} • ${pdfState.activeDocMeta.sizeLabel}`;
    }
    if (pdfState.activeDocMeta) {
      pdfState.lastPages[pdfState.activeDocMeta.id] = pdfState.pageNum;
      saveJsonObj(STORAGE_PDF_LAST_PAGES, pdfState.lastPages);
      renderPdfBookmarks();
    }
  }

  async function renderPdfPage(num) {
    if (!pdfState.pdfDoc || !dom.pdfCanvas) return;
    const clamped = Math.max(1, Math.min(pdfState.totalPages, num));
    pdfState.pageNum = clamped;
    updatePdfPageControls();

    if (pdfState.renderTask) {
      try { pdfState.renderTask.cancel(); } catch {}
      pdfState.renderTask = null;
    }

    try {
      const page = await pdfState.pdfDoc.getPage(clamped);
      const baseViewport = page.getViewport({ scale: 1, rotation: (page.rotate + pdfState.rotation) % 360 });
      const availWidth = Math.max(280, (dom.pdfCanvasScroll ? dom.pdfCanvasScroll.clientWidth : window.innerWidth) - 16);
      const fitScale = availWidth / baseViewport.width;
      const cssScale = fitScale * pdfState.zoomScale;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const viewport = page.getViewport({ scale: cssScale, rotation: (page.rotate + pdfState.rotation) % 360 });
      const canvas = dom.pdfCanvas;
      const ctx = canvas.getContext('2d');
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      canvas.style.transform = '';

      // Center when fitting width; left-align when zoomed in so horizontal scroll starts at left edge
      if (dom.pdfCanvasScroll) {
        dom.pdfCanvasScroll.style.justifyContent = pdfState.zoomScale > 1.02 ? 'flex-start' : 'center';
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const renderTask = page.render({ canvasContext: ctx, viewport });
      pdfState.renderTask = renderTask;
      await renderTask.promise;
      pdfState.renderTask = null;
      applyPdfNightUi();
      if (dom.pdfLoading) dom.pdfLoading.hidden = true;
    } catch (err) {
      if (err && err.name === 'RenderingCancelledException') return;
      if (dom.pdfLoading) {
        dom.pdfLoading.hidden = false;
        dom.pdfLoadingText.textContent = 'Грешка при прикажување на страницата.';
      }
    }
  }

  async function openPdfDocument(docId, targetPage = null, returnContext = null) {
    const items = (PRAVILNICI && PRAVILNICI.items) || [];
    const docMeta = items.find(i => i.id === docId);
    if (!docMeta) return;

    if (!window.pdfjsLib) {
      showToast('PDF читачот не е вчитан');
      return;
    }

    pdfState.returnTo = null;
    closePdfReader();
    pdfState.returnTo = returnContext;
    pdfState.activeDocMeta = docMeta;
    pdfState.zoomIdx = 2;
    pdfState.zoomScale = 1.0;
    pdfState.rotation = 0;
    updatePdfZoomUi();
    applyPdfNightUi();

    if (dom.pravilniciListView) dom.pravilniciListView.hidden = true;
    if (dom.pravilniciReaderView) dom.pravilniciReaderView.hidden = false;
    if (dom.pdfReaderTitle) dom.pdfReaderTitle.textContent = docMeta.title;
    if (dom.pdfReaderMeta) dom.pdfReaderMeta.textContent = `Вчитување (${docMeta.sizeLabel})...`;
    if (dom.btnPdfDownload) {
      dom.btnPdfDownload.href = docMeta.url;
      dom.btnPdfDownload.setAttribute('download', docMeta.filename);
    }
    if (dom.pdfDocSearchInput) dom.pdfDocSearchInput.value = '';
    if (dom.pdfDocBtnClear) dom.pdfDocBtnClear.hidden = true;
    if (dom.pdfMatchBar) dom.pdfMatchBar.hidden = true;
    if (dom.pdfSnippetBox) dom.pdfSnippetBox.hidden = true;
    if (dom.pdfLoading) {
      dom.pdfLoading.hidden = false;
      dom.pdfLoadingText.textContent = `Се вчитува PDF (${docMeta.sizeLabel})...`;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });

    try {
      let arrayBuffer = null;
      const fullUrl = resolvePdfFullUrl(docMeta.url);

      // 1. Try IndexedDB local PDF store first (works offline on HTTPS, localhost, AND HTTP Wi-Fi)
      const idbBuf = await idbGetPdf(docMeta.id);
      if (idbBuf && isValidPdfBytes(new Uint8Array(idbBuf))) {
        arrayBuffer = idbBuf;
        pdfState.cachedUrls.add(docMeta.url);
      }

      // 2. Try CacheStorage offline cache
      if (!arrayBuffer && 'caches' in window) {
        try {
          const cache = await caches.open(PDF_CACHE_NAME);
          const cachedResp = await cache.match(fullUrl, { ignoreSearch: true });
          if (cachedResp) {
            const buf = await cachedResp.arrayBuffer();
            if (isValidPdfBytes(new Uint8Array(buf))) {
              arrayBuffer = buf;
              pdfState.cachedUrls.add(docMeta.url);
              idbPutPdf(docMeta.id, buf);
            } else {
              await cache.delete(fullUrl, { ignoreSearch: true });
            }
          }
        } catch {}
      }

      // 3. Otherwise fetch fresh from origin, validate %PDF-, and save locally
      if (!arrayBuffer) {
        const resp = await fetch(docMeta.url, { cache: 'no-store' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const buf = await resp.clone().arrayBuffer();
        if (!isValidPdfBytes(new Uint8Array(buf))) {
          throw new Error('Фајлот не е валиден PDF');
        }
        arrayBuffer = buf;
        idbPutPdf(docMeta.id, buf);
        if ('caches' in window) {
          try {
            const cache = await caches.open(PDF_CACHE_NAME);
            await cache.put(fullUrl, resp);
          } catch {}
        }
        pdfState.cachedUrls.add(docMeta.url);
        updatePdfOfflineBar();
        renderPravilniciList();
      }

      // Load with Worker first; automatically fall back to in-thread (disableWorker: true) on any Chrome/WebView worker block
      const pdfBytes = new Uint8Array(arrayBuffer);
      let pdfDoc = null;
      try {
        pdfDoc = await window.pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
      } catch {
        pdfDoc = await window.pdfjsLib.getDocument({ data: pdfBytes.slice(), disableWorker: true }).promise;
      }
      if (pdfState.activeDocMeta?.id !== docMeta.id) {
        pdfDoc.destroy();
        return;
      }

      pdfState.pdfDoc = pdfDoc;
      pdfState.totalPages = pdfDoc.numPages;
      const savedPage = pdfState.lastPages[docMeta.id];
      const requestedPage = (targetPage && targetPage >= 1 && targetPage <= pdfDoc.numPages) ? targetPage : null;
      const startPage = requestedPage || ((savedPage && savedPage >= 1 && savedPage <= pdfDoc.numPages) ? savedPage : 1);
      pdfState.pageNum = startPage;
      await renderPdfPage(startPage);
      if (requestedPage) {
        showToast(`Отворено на стр. ${requestedPage} од Правилникот`);
      } else if (startPage > 1) {
        showToast(`Продолжувате од стр. ${startPage}`);
      }
    } catch (err) {
      if (dom.pdfLoading) {
        dom.pdfLoading.hidden = false;
        dom.pdfLoadingText.textContent = 'Не може да се вчита PDF документот. Проверете дали постои во папката pravilnici или освежете ја страната.';
      }
      showToast('Неуспешно вчитување на PDF');
    }
  }

  function showActivePdfMatch() {
    if (!pdfState.matches.length || pdfState.matchIdx < 0) {
      if (dom.pdfSnippetBox) dom.pdfSnippetBox.hidden = true;
      return;
    }
    const m = pdfState.matches[pdfState.matchIdx];
    if (dom.pdfMatchCount) {
      dom.pdfMatchCount.textContent = `Резултат ${pdfState.matchIdx + 1} / ${pdfState.matches.length} (стр. ${m.pageNum})`;
    }
    if (dom.pdfSnippetBox) {
      dom.pdfSnippetBox.innerHTML = `<span class="pdf-snippet-page">Стр. ${m.pageNum}:</span> ${m.snippetHtml}`;
      dom.pdfSnippetBox.hidden = false;
    }
    if (pdfState.pageNum !== m.pageNum) {
      renderPdfPage(m.pageNum);
    }
  }

  async function searchInsidePdf() {
    if (!pdfState.pdfDoc || !dom.pdfDocSearchInput) return;
    const raw = dom.pdfDocSearchInput.value.trim();
    const tokens = tokenizeGuideQuery(raw);
    const myToken = ++pdfState.searchToken;

    if (tokens.length === 0) {
      pdfState.matches = [];
      pdfState.matchIdx = -1;
      if (dom.pdfMatchBar) dom.pdfMatchBar.hidden = true;
      if (dom.pdfSnippetBox) dom.pdfSnippetBox.hidden = true;
      return;
    }

    if (dom.pdfMatchBar) dom.pdfMatchBar.hidden = false;
    if (dom.pdfMatchCount) dom.pdfMatchCount.textContent = 'Пребарување...';

    const found = [];
    for (let p = 1; p <= pdfState.totalPages; p++) {
      if (pdfState.searchToken !== myToken) return;
      let entry = pdfState.pageTexts.get(p);
      if (!entry) {
        if (dom.pdfMatchCount && (p === 1 || p % 5 === 0)) {
          dom.pdfMatchCount.textContent = `Пребарување стр. ${p}/${pdfState.totalPages}...`;
        }
        try {
          const page = await pdfState.pdfDoc.getPage(p);
          const tc = await page.getTextContent();
          const rawText = tc.items.map(it => it.str || '').join(' ').replace(/\s+/g, ' ').trim();
          entry = { raw: rawText, canon: toCanonicalCyrillic(rawText) };
          pdfState.pageTexts.set(p, entry);
        } catch {
          entry = { raw: '', canon: '' };
          pdfState.pageTexts.set(p, entry);
        }
      }

      if (entry.canon && tokens.every(t => entry.canon.includes(t))) {
        const firstTok = tokens[0];
        const idx = entry.canon.indexOf(firstTok);
        const start = Math.max(0, idx - 55);
        const end = Math.min(entry.raw.length, idx + firstTok.length + 85);
        const rawSlice = (start > 0 ? '…' : '') + entry.raw.slice(start, end).trim() + (end < entry.raw.length ? '…' : '');
        found.push({
          pageNum: p,
          snippetHtml: highlightMatches(rawSlice, tokens)
        });
      }
    }

    if (pdfState.searchToken !== myToken) return;
    pdfState.matches = found;
    if (found.length === 0) {
      pdfState.matchIdx = -1;
      if (dom.pdfMatchCount) dom.pdfMatchCount.textContent = 'Нема пронајден текст во документот';
      if (dom.pdfSnippetBox) dom.pdfSnippetBox.hidden = true;
      return;
    }

    pdfState.matchIdx = 0;
    showActivePdfMatch();
  }

  if (dom.pravilniciContainer) {
    dom.pravilniciContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-pdf]');
      if (btn) openPdfDocument(btn.dataset.openPdf);
    });

    if (dom.pravilniciSearchInput) {
      let pDebounce = null;
      dom.pravilniciSearchInput.addEventListener('input', () => {
        pdfState.listQuery = dom.pravilniciSearchInput.value;
        clearTimeout(pDebounce);
        pDebounce = setTimeout(renderPravilniciList, 60);
      });
    }
    if (dom.pravilniciBtnClear) {
      dom.pravilniciBtnClear.addEventListener('click', () => {
        pdfState.listQuery = '';
        dom.pravilniciSearchInput.value = '';
        renderPravilniciList();
        dom.pravilniciSearchInput.focus();
      });
    }
    if (dom.pravilniciBtnReset) {
      dom.pravilniciBtnReset.addEventListener('click', () => {
        pdfState.listQuery = '';
        if (dom.pravilniciSearchInput) dom.pravilniciSearchInput.value = '';
        renderPravilniciList();
      });
    }
    if (dom.btnPdfBackToList) {
      dom.btnPdfBackToList.addEventListener('click', closePdfReader);
    }
    if (dom.btnPdfPrevPage) {
      dom.btnPdfPrevPage.addEventListener('click', () => {
        if (pdfState.pageNum > 1) renderPdfPage(pdfState.pageNum - 1);
      });
    }
    if (dom.btnPdfNextPage) {
      dom.btnPdfNextPage.addEventListener('click', () => {
        if (pdfState.pageNum < pdfState.totalPages) renderPdfPage(pdfState.pageNum + 1);
      });
    }
    if (dom.pdfPageInput) {
      dom.pdfPageInput.addEventListener('change', () => {
        const v = parseInt(dom.pdfPageInput.value, 10);
        if (!Number.isNaN(v)) renderPdfPage(v);
      });
    }
    if (dom.btnPdfZoomOut) {
      dom.btnPdfZoomOut.addEventListener('click', () => {
        const nextIdx = PDF_ZOOM_STEPS.findIndex(z => z >= pdfState.zoomScale - 0.01) - 1;
        pdfState.zoomIdx = Math.max(0, nextIdx < 0 ? 0 : nextIdx);
        pdfState.zoomScale = PDF_ZOOM_STEPS[pdfState.zoomIdx];
        updatePdfZoomUi();
        renderPdfPage(pdfState.pageNum);
      });
    }
    if (dom.btnPdfZoomIn) {
      dom.btnPdfZoomIn.addEventListener('click', () => {
        const nextIdx = PDF_ZOOM_STEPS.findIndex(z => z > pdfState.zoomScale + 0.01);
        pdfState.zoomIdx = nextIdx === -1 ? PDF_ZOOM_STEPS.length - 1 : nextIdx;
        pdfState.zoomScale = PDF_ZOOM_STEPS[pdfState.zoomIdx];
        updatePdfZoomUi();
        renderPdfPage(pdfState.pageNum);
      });
    }
    if (dom.btnPdfZoomReset) {
      dom.btnPdfZoomReset.addEventListener('click', () => {
        pdfState.zoomIdx = 2;
        pdfState.zoomScale = 1.0;
        updatePdfZoomUi();
        renderPdfPage(pdfState.pageNum);
      });
    }
    if (dom.pdfPageSlider) {
      dom.pdfPageSlider.addEventListener('input', () => {
        const v = parseInt(dom.pdfPageSlider.value, 10);
        if (!Number.isNaN(v) && dom.pdfPageInput) dom.pdfPageInput.value = String(v);
      });
      dom.pdfPageSlider.addEventListener('change', () => {
        const v = parseInt(dom.pdfPageSlider.value, 10);
        if (!Number.isNaN(v)) renderPdfPage(v);
      });
    }
    if (dom.btnPdfNight) {
      dom.btnPdfNight.addEventListener('click', () => {
        pdfState.nightMode = !pdfState.nightMode;
        try { localStorage.setItem(STORAGE_PDF_NIGHT, pdfState.nightMode ? '1' : '0'); } catch {}
        applyPdfNightUi();
        showToast(pdfState.nightMode ? 'Ноќен режим за PDF' : 'Стандарден приказ на PDF');
      });
    }
    if (dom.btnPdfRotate) {
      dom.btnPdfRotate.addEventListener('click', () => {
        pdfState.rotation = (pdfState.rotation + 90) % 360;
        renderPdfPage(pdfState.pageNum);
        showToast(`Ротација: ${pdfState.rotation}°`);
      });
    }
    if (dom.btnPdfBookmark) {
      dom.btnPdfBookmark.addEventListener('click', () => {
        if (!pdfState.activeDocMeta) return;
        const id = pdfState.activeDocMeta.id;
        const list = Array.isArray(pdfState.bookmarks[id]) ? pdfState.bookmarks[id] : [];
        const idx = list.indexOf(pdfState.pageNum);
        if (idx >= 0) {
          list.splice(idx, 1);
          showToast(`Отстранета обелешка за стр. ${pdfState.pageNum}`);
        } else {
          list.push(pdfState.pageNum);
          showToast(`Обележана стр. ${pdfState.pageNum} ★`);
        }
        pdfState.bookmarks[id] = list;
        saveJsonObj(STORAGE_PDF_BOOKMARKS, pdfState.bookmarks);
        renderPdfBookmarks();
      });
    }
    if (dom.pdfBookmarksBar) {
      dom.pdfBookmarksBar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-pdf-jump]');
        if (!btn) return;
        const p = parseInt(btn.dataset.pdfJump, 10);
        if (!Number.isNaN(p)) renderPdfPage(p);
      });
    }
    if (dom.btnPdfCopyPage) {
      dom.btnPdfCopyPage.addEventListener('click', async () => {
        if (!pdfState.pdfDoc) return;
        let entry = pdfState.pageTexts.get(pdfState.pageNum);
        if (!entry) {
          try {
            const page = await pdfState.pdfDoc.getPage(pdfState.pageNum);
            const tc = await page.getTextContent();
            const rawText = tc.items.map(it => it.str || '').join(' ').replace(/\s+/g, ' ').trim();
            entry = { raw: rawText, canon: toCanonicalCyrillic(rawText) };
            pdfState.pageTexts.set(pdfState.pageNum, entry);
          } catch {
            entry = { raw: '', canon: '' };
          }
        }
        if (entry.raw) {
          copyText(entry.raw, `Копиран текст од стр. ${pdfState.pageNum}!`);
        } else {
          showToast('Оваа страница не содржи текст за копирање');
        }
      });
    }
    if (dom.btnPdfFullscreen) {
      dom.btnPdfFullscreen.addEventListener('click', () => setPdfFullscreen(!pdfState.fullscreen));
    }
    if (dom.btnPdfExitFullscreen) {
      dom.btnPdfExitFullscreen.addEventListener('click', () => setPdfFullscreen(false));
    }

    // Native touch gestures on PDF canvas: Pinch-to-Zoom, Double-Tap Zoom & Swipe Page Turn
    if (dom.pdfCanvasScroll) {
      let pinchStartDist = 0;
      let pinchStartScale = 1.0;
      let pinchRatio = 1.0;
      let swipeStartX = 0;
      let swipeStartY = 0;
      let lastTapTime = 0;

      const touchDist = (t1, t2) => Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

      dom.pdfCanvasScroll.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
          pinchStartDist = touchDist(e.touches[0], e.touches[1]);
          pinchStartScale = pdfState.zoomScale;
          pinchRatio = 1.0;
        } else if (e.touches.length === 1) {
          swipeStartX = e.touches[0].clientX;
          swipeStartY = e.touches[0].clientY;
        }
      }, { passive: true });

      dom.pdfCanvasScroll.addEventListener('touchmove', (e) => {
        if (e.touches.length === 2 && pinchStartDist > 10 && dom.pdfCanvas) {
          e.preventDefault();
          const d = touchDist(e.touches[0], e.touches[1]);
          pinchRatio = Math.max(0.5, Math.min(3.0, (pinchStartScale * (d / pinchStartDist))) / pinchStartScale);
          dom.pdfCanvas.style.transform = `scale(${pinchRatio.toFixed(3)})`;
        }
      }, { passive: false });

      dom.pdfCanvasScroll.addEventListener('touchend', (e) => {
        if (pinchStartDist > 0 && e.touches.length < 2) {
          const nextScale = Math.max(0.5, Math.min(3.0, Math.round(pinchStartScale * pinchRatio * 20) / 20));
          pinchStartDist = 0;
          if (Math.abs(nextScale - pdfState.zoomScale) >= 0.05) {
            pdfState.zoomScale = nextScale;
            updatePdfZoomUi();
            renderPdfPage(pdfState.pageNum);
          } else if (dom.pdfCanvas) {
            dom.pdfCanvas.style.transform = '';
          }
          return;
        }

        if (e.changedTouches.length === 1) {
          const dx = e.changedTouches[0].clientX - swipeStartX;
          const dy = e.changedTouches[0].clientY - swipeStartY;
          const now = Date.now();

          // Double-tap toggles 100% <-> 175% zoom
          if (Math.abs(dx) < 14 && Math.abs(dy) < 14) {
            if (now - lastTapTime < 300) {
              lastTapTime = 0;
              pdfState.zoomScale = pdfState.zoomScale > 1.15 ? 1.0 : 1.75;
              updatePdfZoomUi();
              renderPdfPage(pdfState.pageNum);
              return;
            }
            lastTapTime = now;
          }

          // Horizontal swipe flips page when at Fit-Width (<= 105% zoom)
          if (pdfState.zoomScale <= 1.05 && Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
            if (dx < 0 && pdfState.pageNum < pdfState.totalPages) {
              renderPdfPage(pdfState.pageNum + 1);
            } else if (dx > 0 && pdfState.pageNum > 1) {
              renderPdfPage(pdfState.pageNum - 1);
            }
          }
        }
      }, { passive: true });
    }
    if (dom.pdfDocSearchInput) {
      dom.pdfDocSearchInput.addEventListener('input', () => {
        if (dom.pdfDocBtnClear) dom.pdfDocBtnClear.hidden = !dom.pdfDocSearchInput.value;
        if (!dom.pdfDocSearchInput.value.trim()) searchInsidePdf();
      });
      dom.pdfDocSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          searchInsidePdf();
        }
      });
    }
    if (dom.btnPdfFind) {
      dom.btnPdfFind.addEventListener('click', searchInsidePdf);
    }
    if (dom.pdfDocBtnClear) {
      dom.pdfDocBtnClear.addEventListener('click', () => {
        dom.pdfDocSearchInput.value = '';
        dom.pdfDocBtnClear.hidden = true;
        searchInsidePdf();
        dom.pdfDocSearchInput.focus();
      });
    }
    if (dom.btnPdfMatchPrev) {
      dom.btnPdfMatchPrev.addEventListener('click', () => {
        if (!pdfState.matches.length) return;
        pdfState.matchIdx = (pdfState.matchIdx - 1 + pdfState.matches.length) % pdfState.matches.length;
        showActivePdfMatch();
      });
    }
    if (dom.btnPdfMatchNext) {
      dom.btnPdfMatchNext.addEventListener('click', () => {
        if (!pdfState.matches.length) return;
        pdfState.matchIdx = (pdfState.matchIdx + 1) % pdfState.matches.length;
        showActivePdfMatch();
      });
    }
  }

  // ------------------------------------------------------------------------
  // 13d. Сообраќајни Знаци (Catalog, Search, Categories, Modal & PDF Jump)
  // ------------------------------------------------------------------------
  const STORAGE_ZNACI_VIEW = 'potsetnik_znaci_view_v1';
  const znaciState = {
    rendered: false,
    query: '',
    categoryId: '',
    viewMode: (() => {
      try {
        const v = localStorage.getItem(STORAGE_ZNACI_VIEW);
        return v === 'list' ? 'list' : 'grid';
      } catch {
        return 'grid';
      }
    })(),
    activeSign: null,
    imgCacheRunning: false,
    imgCacheStarted: false,
    cachedImgCount: 0
  };

  const SIGN_IMG_CACHE = 'potsetnik-mvr-znaci-img-v4';

  function updateZnaciOfflineBar() {
    if (!dom.znaciOfflineStatus) return;
    const items = (ZNACI && ZNACI.items) || [];
    const total = items.filter(it => Boolean(it.img)).length;
    const cached = Math.min(total, znaciState.cachedImgCount);
    const pdfItems = (PRAVILNICI && PRAVILNICI.items) || [];
    const pdfTotal = pdfItems.length;
    const pdfCached = pdfItems.filter(it => pdfState.cachedUrls.has(it.url)).length;

    if (total === 0) return;
    if (cached >= total) {
      dom.znaciOfflineStatus.textContent = pdfCached >= pdfTotal && pdfTotal > 0
        ? `✓ Сите ${total} слики и ${pdfTotal} PDF правилници се зачувани офлајн`
        : `✓ Сите ${total} слики од знаците се зачувани офлајн`;
      dom.znaciOfflineSub.textContent = 'Достапни се локално на телефонот за преглед и пребарување без интернет.';
    } else {
      dom.znaciOfflineStatus.textContent = `Автоматско зачувување: ${cached} од ${total} слики од знаци...`;
      dom.znaciOfflineSub.textContent = 'Сликите и PDF правилникот се снимаат локално на уредот за целосна офлајн работа.';
    }
  }

  function autoCacheAllSignImages(forceRetry = false) {
    if (znaciState.imgCacheRunning) return;
    const items = ((ZNACI && ZNACI.items) || []).filter(it => Boolean(it.img));
    if (!items.length) return;
    if (znaciState.imgCacheStarted && !forceRetry && znaciState.cachedImgCount >= items.length) return;
    if (!('caches' in window)) {
      znaciState.cachedImgCount = items.length;
      updateZnaciOfflineBar();
      return;
    }

    znaciState.imgCacheStarted = true;
    znaciState.imgCacheRunning = true;

    (async () => {
      try {
        const cache = await caches.open(SIGN_IMG_CACHE);
        const missing = [];
        let cachedCount = 0;

        for (const it of items) {
          const fullUrl = resolvePdfFullUrl(it.img);
          let existing = null;
          try {
            existing = await cache.match(fullUrl, { ignoreSearch: true });
          } catch {}
          if (existing) cachedCount++;
          else missing.push({ rel: it.img, fullUrl });
        }

        znaciState.cachedImgCount = cachedCount;
        updateZnaciOfflineBar();

        const BATCH = 10;
        for (let i = 0; i < missing.length; i += BATCH) {
          const slice = missing.slice(i, i + BATCH);
          await Promise.all(slice.map(async (entry) => {
            try {
              const resp = await fetch(entry.rel);
              const ct = (resp.headers.get('content-type') || '').toLowerCase();
              if (resp && resp.ok && !ct.includes('text/html')) {
                await cache.put(entry.fullUrl, resp);
                znaciState.cachedImgCount++;
              }
            } catch {}
          }));
          updateZnaciOfflineBar();
        }
      } catch {
      } finally {
        znaciState.imgCacheRunning = false;
        updateZnaciOfflineBar();
      }
    })();
  }

  const indexedZnaci = (ZNACI && ZNACI.items ? ZNACI.items : []).map((it, idx) => ({
    ...it,
    _idx: idx,
    _codeCanon: toCanonicalCyrillic(`${it.code} ${(it.codes || []).join(' ')}`),
    _titleCanon: toCanonicalCyrillic(it.title),
    _blob: expandSynonyms(toCanonicalCyrillic(`${it.code} ${(it.codes || []).join(' ')} ${it.title} ${it.categoryName} ${it.article} ${it.fullText}`))
  }));

  function renderZnaciChips() {
    if (!dom.znaciChips || !ZNACI) return;
    const cats = ZNACI.categories || [];
    const chips = [
      `<button type="button" class="chip${!znaciState.categoryId ? ' is-active' : ''}" data-znaci-cat="" aria-pressed="${!znaciState.categoryId}">Сите (${ZNACI.total})</button>`
    ];
    for (const c of cats) {
      const active = znaciState.categoryId === c.id;
      chips.push(
        `<button type="button" class="chip${active ? ' is-active' : ''}" data-znaci-cat="${escapeHtml(c.id)}" aria-pressed="${active}">${escapeHtml(c.shortName)} (${c.count})</button>`
      );
    }
    dom.znaciChips.innerHTML = chips.join('');
  }

  function getFilteredZnaci() {
    const tokens = tokenizeGuideQuery(znaciState.query);
    const matched = [];
    for (const item of indexedZnaci) {
      if (znaciState.categoryId && item.category !== znaciState.categoryId) continue;
      if (tokens.length === 0) {
        matched.push({ item, score: 1 });
        continue;
      }
      if (!tokens.every(t => item._blob.includes(t))) continue;
      let score = 10;
      const joined = tokens.join(' ');
      if (item._codeCanon.includes(joined)) score += 120;
      if (item._titleCanon.includes(joined)) score += 60;
      matched.push({ item, score });
    }
    if (tokens.length > 0) {
      matched.sort((a, b) => b.score - a.score || a.item._idx - b.item._idx);
    }
    return { results: matched.map(m => m.item), tokens };
  }

  function renderZnaci() {
    if (!dom.znaciContainer || !ZNACI) return;
    znaciState.rendered = true;
    const { results, tokens } = getFilteredZnaci();

    if (dom.znaciBtnClear) dom.znaciBtnClear.hidden = !znaciState.query;
    renderZnaciChips();

    if (dom.znaciViewSwitcher) {
      for (const vb of dom.znaciViewSwitcher.querySelectorAll('.view-btn')) {
        const active = vb.dataset.zview === znaciState.viewMode;
        vb.classList.toggle('is-active', active);
        vb.setAttribute('aria-pressed', String(active));
      }
    }

    if (dom.znaciResultsCount) {
      dom.znaciResultsCount.textContent =
        results.length === indexedZnaci.length
          ? `Прикажани сите ${results.length} знаци`
          : `Пронајдени ${results.length} од ${indexedZnaci.length} знаци`;
    }

    if (results.length === 0) {
      dom.znaciContainer.innerHTML = '';
      if (dom.znaciEmptyState) dom.znaciEmptyState.hidden = false;
      return;
    }
    if (dom.znaciEmptyState) dom.znaciEmptyState.hidden = true;

    const catById = new Map((ZNACI.categories || []).map(c => [c.id, c]));

    if (znaciState.viewMode === 'list') {
      const listHtml = results.map(s => {
        const cat = catById.get(s.category);
        const imgHtml = s.img
          ? `<img src="${escapeHtml(s.img)}" alt="${escapeHtml(s.title)}" class="znaci-list-thumb" loading="lazy" decoding="async">`
          : `<div class="znaci-thumb-fallback">${escapeHtml(s.code)}</div>`;
        return `
          <button type="button" class="znaci-list-row" data-open-sign="${escapeHtml(s.id)}">
            <div class="znaci-list-imgwrap">${imgHtml}</div>
            <div class="znaci-list-info">
              <div class="znaci-list-meta">
                <span class="znaci-code-pill" data-zcat="${escapeHtml(s.category)}">${escapeHtml(s.code)}</span>
                <span class="znaci-cat-mini">${escapeHtml(cat ? cat.shortName : s.categoryName)} • ${escapeHtml(s.article)}</span>
              </div>
              <div class="znaci-list-title">${highlightMatches(s.title, tokens)}</div>
              <div class="znaci-list-desc">${highlightMatches(s.shortDesc, tokens)}</div>
            </div>
            <span class="znaci-list-arrow" aria-hidden="true">→</span>
          </button>
        `;
      }).join('');
      dom.znaciContainer.innerHTML = `<div class="znaci-list">${listHtml}</div>`;
      return;
    }

    // Responsive Grid View (2-col on mobile, 3-col on tablet, 4-col on desktop)
    const gridHtml = results.map(s => {
      const cat = catById.get(s.category);
      const imgHtml = s.img
        ? `<img src="${escapeHtml(s.img)}" alt="${escapeHtml(s.title)}" class="znaci-card-img" loading="lazy" decoding="async">`
        : `<div class="znaci-img-placeholder"><span>${escapeHtml(s.code)}</span></div>`;
      return `
        <button type="button" class="znaci-card" data-open-sign="${escapeHtml(s.id)}">
          <div class="znaci-card-stage">
            ${imgHtml}
            <span class="znaci-code-badge" data-zcat="${escapeHtml(s.category)}">${escapeHtml(s.code)}</span>
          </div>
          <div class="znaci-card-body">
            <div class="znaci-card-cat">${escapeHtml(cat ? cat.shortName : s.categoryName)} • стр. ${s.pdfPage}</div>
            <div class="znaci-card-title">${highlightMatches(s.title, tokens)}</div>
            <div class="znaci-card-desc">${highlightMatches(s.shortDesc, tokens)}</div>
          </div>
        </button>
      `;
    }).join('');
    dom.znaciContainer.innerHTML = `<div class="znaci-grid">${gridHtml}</div>`;
  }

  function openSignModal(signId) {
    const sign = indexedZnaci.find(s => s.id === signId);
    if (!sign || !dom.signDialog) return;
    znaciState.activeSign = sign;

    if (dom.signDialogCatPill) {
      dom.signDialogCatPill.textContent = `${sign.categoryName} • ${sign.article}`;
    }
    if (dom.signDialogTitle) {
      dom.signDialogTitle.textContent = `${sign.title}`;
    }
    if (dom.signPdfPageTop) dom.signPdfPageTop.textContent = String(sign.pdfPage);
    if (dom.signPdfPageBtn) dom.signPdfPageBtn.textContent = String(sign.pdfPage);

    const imgBlock = sign.img
      ? `<div class="sign-modal-stage"><img src="${escapeHtml(sign.img)}" alt="${escapeHtml(sign.title)}" class="sign-modal-img"></div>`
      : '';

    const codesList = (sign.codes || [sign.code]).map(c => `<span class="znaci-code-pill" data-zcat="${escapeHtml(sign.category)}">Код ${escapeHtml(c)}</span>`).join('');

    dom.signDialogBody.innerHTML = `
      ${imgBlock}
      <div class="sign-modal-meta">
        ${codesList}
        <span class="sign-meta-pill">${escapeHtml(sign.article)}</span>
        <span class="sign-meta-pill">PDF стр. ${sign.pdfPage}</span>
      </div>
      <div class="sign-modal-text-box">
        <div class="sign-modal-text-label">Целосно објаснување од Правилникот</div>
        <p class="sign-modal-fulltext">${escapeHtml(sign.fullText)}</p>
      </div>
    `;
    dom.signDialogBody.scrollTop = 0;

    if (!dom.signDialog.open) {
      dom.signDialog.showModal();
    }
  }

  function jumpFromSignToPdf() {
    const sign = znaciState.activeSign;
    if (!sign) return;
    const returnScrollY = window.scrollY || 0;
    if (dom.signDialog && dom.signDialog.open) {
      dom.signDialog.close();
    }
    ensurePravilniciInit();
    navigateToPage('pravilnici', true);
    openPdfDocument(ZNACI.sourcePdfId || 'pravilnik-3', sign.pdfPage, {
      page: 'znaci',
      scrollY: returnScrollY
    });
  }

  if (dom.znaciContainer) {
    let znaciDebounce = null;
    if (dom.znaciSearchInput) {
      dom.znaciSearchInput.addEventListener('input', () => {
        znaciState.query = dom.znaciSearchInput.value;
        clearTimeout(znaciDebounce);
        znaciDebounce = setTimeout(renderZnaci, 60);
      });
    }
    if (dom.znaciBtnClear) {
      dom.znaciBtnClear.addEventListener('click', () => {
        znaciState.query = '';
        dom.znaciSearchInput.value = '';
        renderZnaci();
        dom.znaciSearchInput.focus();
      });
    }
    if (dom.znaciBtnReset) {
      dom.znaciBtnReset.addEventListener('click', () => {
        znaciState.query = '';
        znaciState.categoryId = '';
        if (dom.znaciSearchInput) dom.znaciSearchInput.value = '';
        renderZnaci();
      });
    }
    if (dom.znaciChips) {
      dom.znaciChips.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-znaci-cat]');
        if (!btn) return;
        znaciState.categoryId = btn.dataset.znaciCat;
        renderZnaci();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
    if (dom.znaciViewSwitcher) {
      dom.znaciViewSwitcher.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-zview]');
        if (!btn) return;
        const nextView = btn.dataset.zview;
        if (nextView === znaciState.viewMode) return;
        znaciState.viewMode = nextView;
        try { localStorage.setItem(STORAGE_ZNACI_VIEW, nextView); } catch {}
        renderZnaci();
      });
    }
    dom.znaciContainer.addEventListener('click', (e) => {
      const card = e.target.closest('[data-open-sign]');
      if (card) openSignModal(card.dataset.openSign);
    });
    if (dom.btnSignOpenPdfTop) {
      dom.btnSignOpenPdfTop.addEventListener('click', jumpFromSignToPdf);
    }
    if (dom.btnSignOpenPdf) {
      dom.btnSignOpenPdf.addEventListener('click', jumpFromSignToPdf);
    }
    if (dom.btnCopySign) {
      dom.btnCopySign.addEventListener('click', () => {
        const s = znaciState.activeSign;
        if (!s) return;
        const txt = `${s.title} (Код ${s.code} • ${s.categoryName}, ${s.article}, стр. ${s.pdfPage})\n\n${s.fullText}`;
        copyText(txt, 'Објаснувањето на знакот е копирано!');
      });
    }
  }

  // Page navigation triggers ([data-go-page]) & Home Quick Shortcuts
  document.addEventListener('click', (e) => {
    const copyEmailBtn = e.target.closest('[data-copy-email]');
    if (copyEmailBtn) {
      const email = copyEmailBtn.dataset.copyEmail;
      copyText(email, `Копирано: ${email}`);
      return;
    }

    const navTrigger = e.target.closest('[data-go-page]');
    if (navTrigger) {
      navigateToPage(navTrigger.dataset.goPage, true, navTrigger.dataset.goBtab || '');
      return;
    }

    const quickLaw = e.target.closest('[data-quick-law]');
    if (quickLaw) {
      state.query = '';
      dom.searchInput.value = '';
      state.lawFilter = quickLaw.dataset.quickLaw;
      state.categoryKey = '';
      state.measureFilter = '';
      state.onlyFavs = false;
      syncLawTabsDom();
      renderList();
      navigateToPage('potsetnik', true);
      return;
    }

    const quickMeasure = e.target.closest('[data-quick-measure]');
    if (quickMeasure) {
      state.query = '';
      dom.searchInput.value = '';
      state.lawFilter = 'all';
      state.categoryKey = '';
      state.measureFilter = quickMeasure.dataset.quickMeasure;
      state.onlyFavs = false;
      syncLawTabsDom();
      renderList();
      navigateToPage('potsetnik', true);
      return;
    }

    const quickFav = e.target.closest('[data-quick-fav]');
    if (quickFav) {
      state.query = '';
      dom.searchInput.value = '';
      state.lawFilter = 'all';
      state.categoryKey = '';
      state.measureFilter = '';
      state.onlyFavs = true;
      syncLawTabsDom();
      renderList();
      navigateToPage('potsetnik', true);
      return;
    }

    const quickPostapka = e.target.closest('[data-quick-postapka]');
    if (quickPostapka) {
      guideState.postapkaQuery = '';
      guideState.postapkaSectionId = quickPostapka.dataset.quickPostapka;
      guideState.activePlanId = '';
      if (dom.postapkaSearchInput) dom.postapkaSearchInput.value = '';
      renderPostapka();
      navigateToPage('postapka', true);
    }
  });

  // Scroll-to-top FAB visibility
  let scrollTick = false;
  window.addEventListener('scroll', () => {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(() => {
      dom.btnScrollTop.hidden = window.scrollY < 380;
      scrollTick = false;
    });
  }, { passive: true });

  dom.btnScrollTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ------------------------------------------------------------------------
  // 13B. Home 4-Mode Layout Switcher (expanded -> compact -> list -> icons)
  // ------------------------------------------------------------------------
  let currentHomeView = (() => {
    try {
      const saved = localStorage.getItem(STORAGE_HOME_VIEW);
      if (HOME_VIEW_MODES.some((m) => m.id === saved)) return saved;
    } catch {}
    return 'expanded';
  })();

  function applyHomeView(mode, notify = false) {
    const meta = HOME_VIEW_MODES.find((m) => m.id === mode) || HOME_VIEW_MODES[0];
    currentHomeView = meta.id;
    document.documentElement.setAttribute('data-home-view', meta.id);
    try { localStorage.setItem(STORAGE_HOME_VIEW, meta.id); } catch {}

    if (dom.btnHomeLayoutToggle) {
      dom.btnHomeLayoutToggle.title = `Приказ: ${meta.label} (кликни за промена)`;
      dom.btnHomeLayoutToggle.setAttribute('aria-label', `Приказ: ${meta.label}. Кликни за друг приказ.`);
      for (const sp of dom.btnHomeLayoutToggle.querySelectorAll('.hv-icon')) {
        sp.hidden = !sp.classList.contains(`hv-icon-${meta.id}`);
      }
    }
    if (notify) showToast(`Приказ: ${meta.label}`);
  }

  if (dom.btnHomeLayoutToggle) {
    dom.btnHomeLayoutToggle.addEventListener('click', () => {
      const idx = HOME_VIEW_MODES.findIndex((m) => m.id === currentHomeView);
      const next = HOME_VIEW_MODES[(idx + 1) % HOME_VIEW_MODES.length];
      applyHomeView(next.id, true);
    });
  }

  // ------------------------------------------------------------------------
  // 14. Init
  // ------------------------------------------------------------------------
  applyHomeView(currentHomeView, false);
  applyFontSize();
  applyDocFontSize();
  populateStats();
  renderList();
  navigateToPage(resolveInitialPage(), false);
  syncToIndexedDB();
  registerServiceWorker();
  // Defer heavy background offline precaching (309 sign images + 5 PDFs) briefly so initial load,
  // Service Worker activation, and Android Chrome PWA installation are never blocked by bandwidth contention.
  const scheduleHeavyOfflinePrecache = () => {
    setTimeout(() => {
      autoCacheAllSignImages();
      autoCacheAllPdfsOnStartup();
    }, 3000);
  };
  if (document.readyState === 'complete') {
    scheduleHeavyOfflinePrecache();
  } else {
    window.addEventListener('load', scheduleHeavyOfflinePrecache, { once: true });
  }
})();
