/* =========================================================
   Fundus – Online-Galerie für den Kostümfundus
   Alle können ansehen. Mit dem Bearbeitungs-Code kann man Kategorien und Teile
   anlegen, ändern und löschen.
   Speicher: Firebase Realtime Database (REST), ohne Bibliotheken.
   Schreibschutz: Jeder Schreibvorgang schickt einen aus dem Code berechneten
   Schlüssel mit (Pfad "fundus/wk"), den die Datenbank-Regeln prüfen.
   ========================================================= */
'use strict';
(() => {
  const CFG = window.FUNDUS_CONFIG;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');

  // ---------- kleine Helfer ----------
  const LS = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* voll – egal */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* egal */ } },
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const normCode = (s) => String(s || '').toUpperCase().replace(/\s+/g, '');
  const fold = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
  const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
  async function sha256(s) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  let toastTimer;
  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2800);
  }
  const nl2br = (s) => esc(s).replace(/\n/g, '<br>');

  // ---------- Felder eines Teils ----------
  const FIELDS = [
    { k: 'nummer', l: 'Inventar-Nr.', ph: 'wird automatisch vergeben' },
    { k: 'groesse', l: 'Größe', ph: 'z. B. 52, M, Kopfumfang 57 cm' },
    { k: 'farbe', l: 'Farbe', ph: 'z. B. dunkelblau' },
    { k: 'material', l: 'Material', ph: 'z. B. Wolle, Baumwolle' },
    { k: 'merkmale', l: 'Merkmale', ph: 'z. B. V-Ausschnitt, Zopfmuster, Knopf fehlt', long: true },
    { k: 'pflege', l: 'Waschen & Pflege', ph: 'z. B. 30 °C Handwäsche', list: ['30 °C Maschinenwäsche', '40 °C Maschinenwäsche', '60 °C Maschinenwäsche', 'Handwäsche kalt', 'Wollwaschgang', 'Nur chemische Reinigung', 'Nicht waschen – nur lüften', 'Nicht in den Trockner'] },
    { k: 'getragen', l: 'Getragen in', ph: 'Stücke / Produktionen, Rolle, Jahr', long: true },
    { k: 'standort', l: 'Standort im Fundus', ph: 'z. B. Regal 3, Kiste „Strick“' },
    { k: 'zustand', l: 'Zustand', ph: 'sehr gut', def: 'sehr gut', list: ['neuwertig', 'sehr gut', 'gut', 'gebraucht', 'reparaturbedürftig', 'nur für die Bühne'] },
    { k: 'notiz', l: 'Notizen', ph: 'alles Weitere', long: true },
  ];
  const MAX_PHOTOS = 4;
  // Feldwert mit Vorgabe (Zustand ist ohne Eintrag „sehr gut“)
  const fieldVal = (it, f) => String(it.f?.[f.k] || '').trim() || f.def || '';
  // Fortlaufende Inventarnummer: 01, 02, 03 … (höchste vorhandene Zahl + 1)
  function nextNummer(exceptId) {
    let max = 0;
    for (const [id, it] of Object.entries(S.items)) {
      if (id === exceptId) continue;
      const m = String(it.f?.nummer || '').trim().match(/^0*(\d+)$/);
      if (m) max = Math.max(max, +m[1]);
    }
    return String(max + 1).padStart(2, '0');
  }
  const nummerTaken = (nr, exceptId) => Object.entries(S.items).some(([id, it]) => id !== exceptId && String(it.f?.nummer || '').trim() === nr);

  // ---------- Startkategorien (werden beim ersten Anmelden angelegt) ----------
  const SEED = [
    ['Damen', ['Kleider', 'Röcke', 'Blusen & Oberteile', 'Hosen', 'Pullover & Strick', 'Jacken & Mäntel']],
    ['Herren', ['Hemden', 'Hosen', 'Pullunder & Westen', 'Pullover & Strick', 'Sakkos & Jacketts', 'Anzüge', 'Mäntel & Jacken']],
    ['Kinder', []],
    ['Non-binär', []],
    ['Allgemein & Unisex', ['Historisch', 'Fantasie & Märchen', 'Uniformen & Berufe']],
    ['Kostümteile', ['Kragen & Rüschen', 'Korsetts & Mieder', 'Umhänge & Capes', 'Schürzen', 'Unterröcke & Petticoats']],
    ['Perücken', ['Mit Ansatz', 'Ohne Ansatz', 'Bunte Perücken', 'Bärte & Haarteile']],
    ['Hüte', ['Klassische Hüte', 'Wilde Hüte', 'Mützen & Kappen', 'Kronen & Kopfschmuck']],
    ['Schuhe', ['Damenschuhe', 'Herrenschuhe', 'Kinderschuhe', 'Stiefel', 'Allgemein']],
    ['Accessoires', ['Brillen', 'Schmuck', 'Taschen', 'Gürtel & Hosenträger', 'Handschuhe', 'Schals & Tücher', 'Krawatten & Fliegen', 'Fächer & Schirme']],
  ];

  // ---------- Gezeichnete Symbole (statt Emojis) ----------
  const IC = {
    cart: '<path d="M2.5 4.2 5.3 4l2.3 11.2q.3 1.1 1.4 1l9.6-.2M6.1 7l14.5.3-1.6 5.7-11.8.2"/><circle cx="9.5" cy="19.6" r="1.4"/><circle cx="17" cy="19.4" r="1.4"/>',
    edit: '<path d="M4 20l1-4.4L15.8 4.7q1.2-1.1 2.5.1l1 1q1 1.2-.1 2.3L8.4 19Z"/><path d="M14 6.6l3.5 3.4"/>',
    lock: '<path d="M5.2 10.8Q5 10 6 10l12.1.2q.9.1.8 1l-.2 8.1q-.1.9-1 .8L6.1 20q-.9-.1-.8-1Z"/><path d="M8 10V7.4q.2-3.8 4-3.8 3.9.1 4 3.9v2.6M12 14v2.6"/>',
    camera: '<path d="M3.2 8.2Q3.3 7 4.4 7h3.2l1.6-2.4h5.7l1.5 2.5h3.3q1.2.1 1.1 1.3l-.2 10.2q-.1 1.1-1.2 1L4.5 19.4q-1.2-.1-1.2-1.2Z"/><circle cx="12" cy="13.2" r="3.6"/>',
    give: '<path d="M4 10.5l.3 9.1 15.5-.2-.2-9.1M12 15.5V3.8M7.8 7.6 12 3.5l4.3 4.3"/>',
    back: '<path d="M9 14.5 4.2 9.8l5-4.6M4.6 9.8h10q5.4.2 5.2 5.2-.2 4.8-5.4 4.8h-3.9"/>',
    check: '<path d="M4.2 12.8l5.2 5.2L20 5.6"/>',
    doc: '<path d="M6 3.2l8.6.1 4.4 4.5-.2 12.8-12.9-.1ZM14.4 3.5V8h4.4M8.6 12.4h7M8.7 16H14"/>',
    image: '<path d="M3.5 5l17 .2-.2 14-16.7-.2ZM4 17l5.2-5.6 4.2 4.2L16 13l4 4"/><circle cx="15.6" cy="9" r="1.5"/>',
    folder: '<path d="M3.2 6.4Q3.3 5 4.6 5h4.7l1.9 2.2h8.3q1.3.1 1.2 1.4l-.2 9.8q-.1 1.2-1.3 1.2L4.6 19.4q-1.2-.1-1.2-1.3Z"/>',
    left: '<path d="M19.5 12.2H5M10.6 6.2l-6 5.9 5.8 6"/>',
    right: '<path d="M4.5 12.2H19M13.4 6.2l6 5.9-5.8 6"/>',
    trash: '<path d="M4 6.6h16.2M9.3 6.4V4.2h5.5v2.3M6.2 6.8l1.1 13.4h9.6L18 6.9M10.2 10.5l.3 6.1M13.9 10.4l-.3 6.3"/>',
    send: '<path d="M3.4 11.2l17.2-7.6-6 17-3.2-7.6ZM11.4 13l9-9.2"/>',
    pin: '<path d="M12 21q-6.4-7.2-6.2-11.6Q6 3.4 12 3.4q6.1.1 6.2 6-.1 4.4-6.2 11.6Z"/><circle cx="12" cy="9.4" r="2.4"/>',
    star: '<path d="M12 3.4l2.4 5.6 6 .4-4.6 3.9 1.5 6.1-5.3-3.3-5.3 3.4 1.5-6.2-4.6-4 6-.3Z"/>',
    door: '<path d="M6 20.6V3.6l9.6.2v16.6M3.6 20.6h11.8M12.4 12v.6M17 12h5M20 9.8l2.2 2.2-2.2 2.2"/>',
    hanger: '<path d="M12 7.6Q12 5 13.8 5t1.8 1.8q-.1 1.4-1.7 1.8-1.8.4-1.9 2ZM12 10.6 3 16.8q-.8.8.3 1.2h17.4q1.1-.4.3-1.2Z"/>',
    list: '<path d="M9 6.2h11M9 12.1h11M9 18h10.4M3.6 6l1 1 1.6-2M3.6 12l1 1 1.6-2M3.6 18l1 1 1.6-2"/>',
    x: '<path d="M5.5 5.8l12.9 12.4M18.2 5.6 5.8 18.4"/>',
    rainbow: '<path d="M3 17q0-9.5 9-9.6 9 .1 9 9.6" stroke="#d63a4f"/><path d="M6.2 17q.2-6.2 5.8-6.3 5.6.1 5.8 6.3" stroke="#f0b43c"/><path d="M9.4 17q.2-3 2.6-3t2.6 3" stroke="#3f8fd6"/>',
  };
  const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
  // Zeichnung zur Kategorie (für Teile ohne Foto)
  const DRAW = {"damen": "Damen", "herren": "Herren", "kinder": "Kinder", "non-binär": "Non-binaer", "allgemein & unisex": "Allgemein_Unisex", "kostümteile": "Kostuemteile", "perücken": "Peruecken", "hüte": "Huete", "schuhe": "Schuhe", "accessoires": "Accessoires", "kleider": "Kleider", "röcke": "Roecke", "blusen & oberteile": "Blusen_Oberteile", "pullover & strick": "Pullover_Strick", "jacken & mäntel": "Jacken_Maentel", "hemden": "Hemden", "hosen": "Hosen", "pullunder & westen": "Pullunder_Westen", "sakkos & jacketts": "Sakkos_Jacketts", "fräcke": "Fraecke", "t-shirts": "T-Shirts", "jacken": "Jacken", "historisch": "Historisch", "kostümunterbau": "Kostuemunterbau", "kragen & rüschen": "Kragen_Rueschen", "korsetts & mieder": "Korsetts_Mieder", "mit ansatz": "Mit_Ansatz", "ohne ansatz": "Ohne_Ansatz", "bärte & haarteile": "Baerte_Haarteile", "klassische hüte": "Klassische_Huete", "wilde hüte": "Wilde_Huete", "mützen & kappen": "Muetzen_Kappen", "kronen & kopfschmuck": "Kronen_Kopfschmuck", "masken": "Masken", "damenschuhe": "Damenschuhe", "herrenschuhe": "Herrenschuhe", "kinderschuhe": "Kinderschuhe", "stiefel": "Stiefel", "allgemein": "Allgemein", "brillen": "Brillen", "schmuck": "Schmuck", "taschen": "Taschen", "gürtel & hosenträger": "Guertel_Hosentraeger", "schals & tücher": "Schals_Tuecher", "krawatten & fliegen": "Krawatten_Fliegen", "fächer & schirme": "Faecher_Schirme", "handschuhe": "Handschuhe"};
  function catDraw(cid) {
    for (let id = cid; id && S.cats[id]; id = S.cats[id].p) {
      const f = DRAW[String(S.cats[id].n || '').toLowerCase()];
      if (f) return `bilder/titel/${f}.svg`;
    }
    return 'bilder/titel/rahmen.svg';
  }
  const phDraw = (cid) => `<img class="ph-draw" src="${catDraw(cid)}" alt="" aria-hidden="true">`;
  function hueOf(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) % 360; return h; }

  // ---------- Farben (Regenbogen-Reihenfolge: schwarz … weiß) ----------
  const COLORS = [
    { n: 'schwarz', hex: '#141414', w: ['schwarz', 'anthrazit', 'black'] },
    { n: 'grau', hex: '#8a8a8a', w: ['grau', 'silber', 'grey', 'gray', 'meliert'] },
    { n: 'braun', hex: '#7a4b2a', w: ['braun', 'bruenett', 'schoko', 'cognac', 'camel', 'karamell', 'kaffee', 'mokka', 'rost'] },
    { n: 'rot', hex: '#d0202e', w: ['rot', 'bordeaux', 'weinrot', 'kirsch', 'burgund', 'scharlach', 'koralle'] },
    { n: 'orange', hex: '#f08a1c', w: ['orange', 'kupfer', 'terrakotta', 'apricot', 'lachs'] },
    { n: 'gelb', hex: '#f2cf1d', w: ['gelb', 'blond', 'gold', 'senf', 'ocker', 'zitrone', 'honig'] },
    { n: 'grün', hex: '#2f9a45', w: ['gruen', 'oliv', 'khaki', 'mint', 'tanne', 'flaschengruen', 'smaragd', 'lindgruen'] },
    { n: 'türkis', hex: '#1fb3b0', w: ['tuerkis', 'petrol', 'aqua', 'cyan'] },
    { n: 'blau', hex: '#2456c9', w: ['blau', 'navy', 'marine', 'jeans', 'denim', 'royal', 'azur', 'kobalt'] },
    { n: 'lila', hex: '#7b3fb5', w: ['lila', 'violett', 'flieder', 'aubergine', 'lavendel', 'purpur', 'pflaume'] },
    { n: 'pink', hex: '#e8559a', w: ['pink', 'rosa', 'magenta', 'altrosa', 'fuchsia', 'rose', 'beere'] },
    { n: 'beige', hex: '#d9c4a0', w: ['beige', 'creme', 'sand', 'ecru', 'natur', 'champagner', 'hautfarben', 'nude', 'taupe'] },
    { n: 'weiß', hex: '#ffffff', w: ['weiss', 'elfenbein', 'white', 'offwhite'] },
    { n: 'bunt', hex: 'conic-gradient(#d0202e,#f2cf1d,#2f9a45,#2456c9,#7b3fb5,#d0202e)', w: ['bunt', 'mehrfarbig', 'kariert', 'gestreift', 'gemustert', 'gebluemt', 'regenbogen', 'paisley', 'leo'] },
  ];
  const NO_COLOR = COLORS.length;
  // Farbwort am Wortanfang oder nach hell/dunkel/…: „dunkelblau“, „Rotes Kleid“ – aber nicht „Karottenhose“
  const COLOR_RE = COLORS.map((c) => new RegExp('(?:^|[^a-z]|hell|dunkel|pastell|knall|neon|tief|mittel|alt|zart|matt)(' + c.w.join('|') + ')'));
  function colorIndexIn(text) {
    const t = fold(text);
    let best = NO_COLOR, pos = Infinity;
    COLOR_RE.forEach((re, i) => { const m = re.exec(t); if (m) { const p = m.index + m[0].length - m[1].length; if (p < pos) { pos = p; best = i; } } });
    return best;
  }
  const colorOf = (it) => { const a = colorIndexIn(it.n || ''); return a !== NO_COLOR ? a : colorIndexIn(it.f?.farbe || ''); };
  const swatch = (i) => (i < NO_COLOR ? `<i class="sw" style="background:${COLORS[i].hex}" title="${COLORS[i].n}"></i>` : '');

  // =========================================================
  //  Speicher
  // =========================================================
  const remote = !!CFG.DB_URL;
  const BASE = remote ? CFG.DB_URL.replace(/\/+$/, '') + '/fundus' : '';
  class HttpError extends Error { constructor(status) { super('HTTP ' + status); this.status = status; } }
  async function req(path, opts = {}) {
    const r = await fetch(BASE + path + '.json', opts);
    if (!r.ok) throw new HttpError(r.status);
    return r.json();
  }
  const LOCAL_KEY = 'fundus-local';
  const localDb = () => LS.get(LOCAL_KEY) || { cats: {}, items: {}, thumbs: {}, photos: {} };
  function applyLocal(db, path, val) {
    const parts = path.split('/');
    const last = parts.pop();
    let cur = db;
    for (const p of parts) { if (!cur[p] || typeof cur[p] !== 'object') cur[p] = {}; cur = cur[p]; }
    if (val === null) delete cur[last]; else cur[last] = val;
  }
  const store = {
    async load() {
      if (!remote) { const db = localDb(); return { cats: db.cats || {}, items: db.items || {} }; }
      const [cats, items] = await Promise.all([
        req('/pub/cats', { cache: 'no-store' }),
        req('/pub/items', { cache: 'no-store' }),
      ]);
      return { cats: cats || {}, items: items || {} };
    },
    async thumb(id) {
      if (!remote) return (localDb().thumbs || {})[id] || null;
      return req('/pub/thumbs/' + id);
    },
    async photos(id) {
      if (!remote) return (localDb().photos || {})[id] || [];
      return (await req('/pub/photos/' + id)) || [];
    },
    // updates: { 'items/abc': {...}, 'thumbs/abc': null, ... } relativ zu fundus/pub
    async write(updates) {
      if (!edit.key) throw new HttpError(401);
      if (!remote) {
        const db = localDb();
        for (const [p, v] of Object.entries(updates)) applyLocal(db, p.replace(/^!/, ''), v);
        try { localStorage.setItem(LOCAL_KEY, JSON.stringify(db)); } catch { throw new Error('Speicher dieses Geräts ist voll (Testmodus).'); }
        return;
      }
      const body = { wk: { k: edit.key, t: { '.sv': 'timestamp' } } };
      for (const [p, v] of Object.entries(updates)) body[p[0] === '!' ? p.slice(1) : 'pub/' + p] = v;
      await req('', { method: 'PATCH', body: JSON.stringify(body) });
    },
    async cover(cid) {
      if (!remote) return (localDb().covers || {})[cid] || null;
      return req('/pub/covers/' + cid);
    },
    async sendRequest(rec) {
      if (!remote) { const db = localDb(); (db.anfragen ||= {})['a' + newId()] = { ...rec, t: Date.now() }; localStorage.setItem(LOCAL_KEY, JSON.stringify(db)); return; }
      await req('/anfragen', { method: 'POST', body: JSON.stringify({ ...rec, t: { '.sv': 'timestamp' } }) });
    },
    async loadRequests() {
      if (!remote) return localDb().anfragen || {};
      return req('/anfragen', { cache: 'no-store' });
    },
    async checkKey(key) {
      if (!remote) return true;
      try { await req('/wk', { method: 'PUT', body: JSON.stringify({ k: key, t: { '.sv': 'timestamp' } }) }); return true; } catch (e) {
        if (e.status === 401 || e.status === 403) return false;
        throw e;
      }
    },
  };

  // ---------- Bild-Zwischenspeicher (IndexedDB) ----------
  const imgCache = (() => {
    // Manche Browser (v. a. auf iPhone/iPad) hängen bei IndexedDB manchmal: dann nach kurzer Zeit ohne Zwischenspeicher weiter.
    let dbp;
    const withTimeout = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(() => res(undefined), ms))]);
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('kein IndexedDB'));
      const r = indexedDB.open('fundus-bilder', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('img');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('blockiert'));
    }));
    return {
      get(k) {
        return withTimeout((async () => {
          try {
            const db = await open();
            return await new Promise((res) => { const q = db.transaction('img').objectStore('img').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); });
          } catch { return undefined; }
        })(), 1500);
      },
      set(k, v) {
        return withTimeout((async () => {
          try {
            const db = await open();
            await new Promise((res) => { const t = db.transaction('img', 'readwrite'); t.objectStore('img').put(v, k); t.oncomplete = res; t.onerror = res; t.onabort = res; });
          } catch { /* egal */ }
        })(), 1500);
      },
    };
  })();
  const pending = new Map();
  function getThumb(id) {
    const it = S.items[id];
    if (!it || !it.pc) return Promise.resolve(null);
    const key = `t:${id}:${it.v || 0}`;
    if (pending.has(key)) return pending.get(key);
    const p = (async () => {
      const c = await imgCache.get(key);
      if (c) return c;
      const d = await store.thumb(id);
      if (d) imgCache.set(key, d);
      return d;
    })().catch(() => null);
    pending.set(key, p);
    p.then((d) => { if (!d) pending.delete(key); });
    return p;
  }
  async function getPhotos(id) {
    const it = S.items[id];
    if (!it || !it.pc) return [];
    const key = `p:${id}:${it.v || 0}`;
    const c = await imgCache.get(key);
    if (c) return c;
    const d = (await store.photos(id)) || [];
    const arr = Array.isArray(d) ? d.filter(Boolean) : Object.values(d).filter(Boolean);
    if (arr.length) imgCache.set(key, arr);
    return arr;
  }

  // ---------- Lazy-Laden der Vorschaubilder ----------
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); fillThumb(e.target); }
  }, { rootMargin: '300px' }) : null;
  async function fillThumb(el) {
    const d = el.dataset.cover ? await getCover(el.dataset.cover) : await getThumb(el.dataset.thumb);
    if (el.dataset.full) return; // großes Foto ist schon da – nicht mit dem kleinen überschreiben
    if (d && el.isConnected) { el.src = d; el.classList.add('loaded'); }
    else if (el.isConnected) el.closest('.ph')?.classList.add('noimg');
  }
  function observeThumbs(root) {
    root.querySelectorAll('img[data-thumb],img[data-cover]').forEach((el) => (io ? io.observe(el) : fillThumb(el)));
  }

  // =========================================================
  //  Zustand
  // =========================================================
  const cached = LS.get('fundus-cache') || {};
  let pendingFiles = null;
  const S = { cats: cached.cats || {}, items: cached.items || {}, loaded: false, error: null };
  const edit = { key: (LS.get('fundus-edit') || {}).key || null, priv: (LS.get('fundus-edit') || {}).priv || null };

  // Besucher sehen nur Kategorien, in denen (auch in Unterkategorien) Teile sind
  const shownChildren = (pid) => (edit.key ? children(pid) : children(pid).filter((id) => countIn(id) > 0));
  function children(pid) {
    return Object.entries(S.cats).filter(([, c]) => (c.p || '') === (pid || ''))
      .sort(([, a], [, b]) => (a.o ?? 0) - (b.o ?? 0) || collator.compare(a.n, b.n)).map(([id]) => id);
  }
  function itemsIn(cid) {
    return Object.entries(S.items).filter(([, it]) => it.c === cid)
      .map(([id, it]) => [id, it, colorOf(it)])
      .sort((a, b) => a[2] - b[2] || collator.compare(a[1].n || '', b[1].n || '')).map(([id]) => id);
  }
  function descendants(cid) {
    const out = [];
    const walk = (id) => { for (const c of children(id)) { out.push(c); walk(c); } };
    walk(cid);
    return out;
  }
  function countIn(cid) {
    const ids = new Set([cid, ...descendants(cid)]);
    return Object.values(S.items).filter((it) => ids.has(it.c)).length;
  }
  function coverItem(cid) {
    if (S.cats[cid]?.cover && S.items[S.cats[cid].cover]?.pc) return S.cats[cid].cover;
    for (const id of itemsIn(cid)) if (S.items[id].pc) return id;
    for (const c of children(cid)) { const x = coverItem(c); if (x) return x; }
    return null;
  }
  function pathOf(cid) {
    const out = [];
    let cur = cid, guard = 0;
    while (cur && S.cats[cur] && guard++ < 20) { out.unshift(cur); cur = S.cats[cur].p; }
    return out;
  }
  const pathText = (cid) => pathOf(cid).map((id) => S.cats[id].n).join(' › ');

  async function refresh(silent) {
    try {
      const d = await store.load();
      S.cats = d.cats; S.items = d.items; S.loaded = true; S.error = null;
      LS.set('fundus-cache', { cats: S.cats, items: S.items });
    } catch (e) {
      S.error = e.status === 401 || e.status === 403 ? 'locked' : 'offline';
      if (!silent) console.warn(e);
    }
  }

  // =========================================================
  //  Routing
  // =========================================================
  const scrollMemo = {};
  let currentHash = location.hash;
  function go(h) { if (location.hash === h) route(); else location.hash = h; }
  function route() {
    scrollMemo[currentHash] = window.scrollY;
    currentHash = location.hash;
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    const [kind, ...rest] = h.split('/');
    const arg = rest.join('/');
    closeLightbox();
    if (kind === 'k' && S.cats[arg]) showCategory(arg);
    else if (kind === 't' && S.items[arg]) showItem(arg);
    else if (kind === 'suche') showSearch(arg);
    else if ((kind === 'neu' || kind === 'aendern' || kind === 'kopie') && edit.key) showForm(kind, arg);
    else if (kind === 'kategorien' && edit.key) showCatManager();
    else if (kind === 'warenkorb') showCart();
    else if (kind === 'anfragen' && edit.key) showRequests();
    else if (kind === 'vergeben' && edit.key) showLent();
    else showHome();
    const y = scrollMemo[currentHash];
    window.scrollTo(0, y || 0);
  }
  window.addEventListener('hashchange', route);

  // =========================================================
  //  Seitengerüst
  // =========================================================
  function frame(inner, { search = '', fab = '' } = {}) {
    const banner = !remote
      ? '<p class="banner">Testmodus: Änderungen bleiben nur auf diesem Gerät.</p>'
      : S.error === 'locked'
        ? '<p class="banner">Der Fundus-Speicher ist noch nicht freigeschaltet. Siehe Einrichtung (EINRICHTUNG.md).</p>'
        : S.error === 'offline' && !Object.keys(S.cats).length
          ? '<p class="banner">Keine Verbindung zum Fundus. Bitte Internet prüfen und neu laden.</p>' : '';
    $app.innerHTML = `
      <header class="top">
        <a class="brand" href="#/" aria-label="Zur Startseite">
          <img src="bilder/logo.svg" alt="${esc(CFG.THEATER)}" class="logo">
          <span class="brand-word">Fundus</span>
        </a>
        <form class="search" role="search">
          <input type="search" name="q" placeholder="Was suchst du?" value="${esc(search)}" aria-label="Im Fundus suchen" enterkeyhint="search">
        </form>
        <a class="cartpill" href="#/warenkorb" aria-label="Warenkorb" ${cart.get().length ? '' : 'hidden'}>${ic('cart')} <b>${cart.get().length}</b></a>
        ${edit.key ? `<button type="button" class="editpill" data-act="editmenu" aria-label="Bearbeitungsmodus">${ic('edit')} <span>Bearbeiten an</span><b class="reqn" ${reqCount ? '' : 'hidden'}>${reqCount}</b><b class="saving" hidden></b></button>` : ''}
      </header>
      ${banner}
      <main id="main">${inner}</main>
      <footer class="foot">
        <span>${esc(CFG.THEATER)} · Fundus</span>
        ${edit.key ? '' : '<button type="button" class="lockbtn" data-act="login">' + ic('lock') + ' Bearbeiten</button>'}
      </footer>
      ${fab}`;
    updateSaving();
    const form = $app.querySelector('.search');
    let t;
    const input = form.q;
    const toSearch = (q) => {
      const h = '#/suche/' + encodeURIComponent(q);
      if (location.hash.startsWith('#/suche')) history.replaceState(null, '', h); else history.pushState(null, '', h);
      currentHash = location.hash; document.title = 'Suche · Fundus'; renderSearchResults(q);
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault(); clearTimeout(t);
      const q = input.value.trim();
      if (/^\d+$/.test(q)) {
        const hit = Object.keys(S.items).find((id) => normNr(S.items[id].f?.nummer) === normNr(q));
        if (hit) { input.blur(); return go('#/t/' + hit); }
      }
      input.blur(); toSearch(q);
    });
    input.addEventListener('focus', () => { if (!location.hash.startsWith('#/suche')) toSearch(input.value.trim()); });
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => toSearch(input.value.trim()), 200); });
    $app.querySelector('[data-act="login"]')?.addEventListener('click', showLogin);
    $app.querySelector('[data-act="editmenu"]')?.addEventListener('click', () => sheet('Bearbeitungsmodus', [
      [`${ic('list')} Bestellungen${reqCount ? ` (${reqCount} neu)` : ''}`, () => go('#/anfragen')],
      [`${ic('give')} Vergebene Teile (${lentIds().length})`, () => go('#/vergeben')],
      [`${ic('hanger')} Kategorien ordnen`, () => go('#/kategorien')],
      [`${ic('door')} Bearbeiten beenden`, () => {
        if (queue.n) return toast('Bitte warten, es wird noch gespeichert …');
        edit.key = null; edit.priv = null; LS.del('fundus-edit'); toast('Bearbeitungsmodus beendet.'); route();
      }],
    ]));
    $app.querySelectorAll('input[data-newitem]').forEach((inp) => inp.addEventListener('change', () => {
      const files = [...inp.files];
      inp.value = '';
      if (!files.length) return;
      pendingFiles = files;
      go('#/neu/' + inp.dataset.newitem);
    }));
    observeThumbs($app);
  }

  const crumbs = (cid, extra = '') => `
    <nav class="crumbs" aria-label="Pfad"><a href="#/">Fundus</a>${pathOf(cid).map((id) => `<span>›</span><a href="#/k/${id}">${esc(S.cats[id].n)}</a>`).join('')}${extra}</nav>`;

  function catTile(cid) {
    const c = S.cats[cid];
    const own = !!c.cv;
    const cover = own ? null : coverItem(cid);
    const n = countIn(cid);
    const subs = children(cid).length;
    const meta = n ? `${n} ${n === 1 ? 'Teil' : 'Teile'}` : subs ? `${subs} Bereiche` : 'noch leer';
    const hue = hueOf(c.n);
    return `
      <a class="ctile has-img ${edit.key && !n ? 'empty-cat' : ''} ${(own && c.cs === 'd') || (!own && !cover) ? 'drawn' : ''}" href="#/k/${cid}" style="--h:${hue}">
        ${own ? `<img data-cover="${cid}" alt="">` : cover ? `<img data-thumb="${cover}" alt="">` : '<img src="bilder/titel/rahmen.svg" class="loaded" alt="">'}
        <span class="ctext"><strong>${esc(c.n)}</strong><small>${meta}</small></span>
        ${edit.key && !n ? '<span class="leer" title="Nur im Bearbeitungsmodus sichtbar">leer</span>' : ''}
        ${edit.key ? `<button type="button" class="dots" data-catmenu="${cid}" aria-label="Kategorie bearbeiten">⋯</button>` : ''}
      </a>`;
  }
  const addCatTile = (pid) => `
      <button type="button" class="ctile add" data-addcat="${pid}">
        <span class="cemoji" aria-hidden="true">＋</span>
        <span class="ctext"><strong>${pid ? 'Unterkategorie' : 'Kategorie'}</strong><small>hinzufügen</small></span>
      </button>`;
  function itemTile(id) {
    const it = S.items[id];
    const sub = [it.f?.groesse && 'Gr. ' + it.f.groesse, it.f?.farbe].filter(Boolean).join(' · ');
    return `
      <a class="tile ${isOut(it) ? 'is-out' : ''}" href="#/t/${id}" data-ci="${colorOf(it)}">
        <div class="ph ${it.pc ? '' : 'noimg'}">
          ${it.pc ? `<img data-thumb="${id}" alt="">` : ''}
          ${phDraw(it.c)}
          ${stBadge(it)}
          <button type="button" class="cartbtn ${cart.has(id) ? 'on' : ''}" data-cart="${id}" aria-label="In den Warenkorb">${ic('cart')}</button>
          ${edit.key ? `<button type="button" class="dots" data-itemmenu="${id}" aria-label="Teil bearbeiten">⋯</button>` : ''}
        </div>
        <div class="tile-label"><strong>${swatch(colorOf(it))}${esc(it.n || 'Ohne Namen')}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</div>
      </a>`;
  }
  const fabFor = (cid) => (edit.key && cid ? `
      <label class="fab">${ic('camera')} <span>Neues Teil</span><input type="file" accept="image/*" multiple class="vh" data-newitem="${cid}"></label>` : '');

  // Unerwartete Fehler sichtbar machen (hilft bei der Fehlersuche per Screenshot)
  window.addEventListener('error', (e) => toast('Fehler: ' + (e.message || 'unbekannt')));
  window.addEventListener('unhandledrejection', (e) => toast('Fehler: ' + ((e.reason && e.reason.message) || e.reason || 'unbekannt')));

  // =========================================================
  //  Startseite
  // =========================================================
  function showHome() {
    document.title = `Fundus · ${CFG.THEATER}`;
    const top = shownChildren('');
    const total = Object.keys(S.items).length;
    frame(`
      <section class="hero">
        <h1>Fundus</h1>
        <p>Kostüme, Perücken, Hüte, Schuhe und Accessoires – einfach durchklicken.</p>
        ${total ? `<span class="count">${total} ${total === 1 ? 'Teil' : 'Teile'} im Fundus</span>` : ''}
      </section>
      ${edit.key ? `<div class="ostrip">
        <a href="#/anfragen" class="${reqCount ? 'hot' : ''}"><span>${ic('list')}</span><b>${reqCount}</b><small>neue Bestellung${reqCount === 1 ? '' : 'en'}</small></a>
        <a href="#/vergeben"><span>${ic('give')}</span><b>${lentIds().length}</b><small>Teile vergeben</small></a>
      </div>` : ''}
      ${top.length || edit.key ? `<div class="cgrid">${top.map(catTile).join('')}${edit.key ? addCatTile('') : ''}</div>`
        : `<p class="empty">${S.loaded || S.error ? 'Hier ist noch nichts eingetragen.' : 'Lädt …'}</p>`}
    `);
  }

  // =========================================================
  //  Kategorie
  // =========================================================
  function showCategory(cid) {
    const c = S.cats[cid];
    document.title = `${c.n} · Fundus`;
    const subs = shownChildren(cid);
    const its = itemsIn(cid);
    frame(`
      ${crumbs(cid)}
      <div class="titlerow">
        <h1 class="page-title">${esc(c.n)}</h1>
        ${edit.key ? `<button type="button" class="btn small" data-catmenu="${cid}">⋯ Kategorie</button>` : ''}
      </div>
      ${subs.length ? `<div class="cgrid">${subs.map(catTile).join('')}${edit.key ? addCatTile(cid) : ''}</div>`
        : edit.key ? `<button type="button" class="btn small ghost" data-addcat="${cid}">＋ Unterkategorie</button>` : ''}
      ${subs.length && its.length ? `<h2 class="section-title">Teile <span>${its.length}</span></h2>` : ''}
      ${its.length > 1 ? colorBar(its) : ''}
      ${its.length ? `<div class="grid">${its.map(itemTile).join('')}</div>` : ''}
      ${!subs.length && !its.length ? `<div class="empty">${edit.key ? '<p>Noch keine Teile. Unten rechts auf <b>Neues Teil</b> tippen.</p>' : '<p>Hier ist noch nichts eingetragen.</p>'}</div>` : ''}
    `, { fab: fabFor(cid) });
    if (its.length > 1) wireColorBar();
  }

  // ---------- Regenbogen-Leiste: über die Farben wischen ----------
  function colorBar(its) {
    const present = new Set(its.map((id) => colorOf(S.items[id])));
    const n = NO_COLOR - 1; // ohne „bunt“
    const stops = COLORS.slice(0, n).map((c, i) => `${c.hex} ${(i / (n - 1) * 100).toFixed(1)}%`).join(', ');
    return `
      <div class="colorbar" role="slider" aria-label="Nach Farbe springen" tabindex="0">
        <div class="cb-track" style="background:linear-gradient(90deg, ${stops})">
          ${COLORS.slice(0, n).map((c, i) => (present.has(i) ? `<i class="cb-dot" style="left:${(i / (n - 1) * 100).toFixed(1)}%"></i>` : '')).join('')}
        </div>
        <div class="cb-bubble" hidden></div>
        ${present.has(n) || present.has(NO_COLOR) ? `<button type="button" class="cb-rest" data-ci="${present.has(n) ? n : NO_COLOR}">${present.has(n) ? `${ic('rainbow')} bunt` : 'ohne Farbe'}</button>` : ''}
      </div>`;
  }
  function wireColorBar() {
    const bar = $app.querySelector('.colorbar');
    if (!bar) return;
    const top = $app.querySelector('.top');
    bar.style.top = (top ? top.offsetHeight : 0) + 'px';
    const track = bar.querySelector('.cb-track');
    const bubble = bar.querySelector('.cb-bubble');
    const n = NO_COLOR - 1;
    const tiles = [...$app.querySelectorAll('.grid .tile[data-ci]')];
    let last = -1, hideT;
    function jump(ci, x) {
      // erstes Teil mit dieser Farbe – sonst die nächste vorhandene
      const t = tiles.find((el) => +el.dataset.ci >= ci) || tiles[tiles.length - 1];
      const shown = +t.dataset.ci;
      if (x !== undefined) {
        bubble.hidden = false;
        bubble.style.left = x + 'px';
        bubble.innerHTML = `${swatch(ci)}${COLORS[ci] ? COLORS[ci].n : ''}${shown !== ci ? ` <small>→ ${COLORS[shown] ? COLORS[shown].n : 'ohne Farbe'}</small>` : ''}`;
      }
      if (shown === last) return;
      last = shown;
      const y = t.getBoundingClientRect().top + window.scrollY - (top ? top.offsetHeight : 0) - bar.offsetHeight - 12;
      window.scrollTo({ top: y, behavior: 'smooth' });
      if (navigator.vibrate) navigator.vibrate(5);
    }
    function at(e) {
      const r = track.getBoundingClientRect();
      const x = Math.min(Math.max(e.clientX - r.left, 0), r.width);
      jump(Math.round((x / r.width) * (n - 1)), x);
    }
    let down = false;
    track.addEventListener('pointerdown', (e) => { down = true; last = -1; track.setPointerCapture(e.pointerId); at(e); e.preventDefault(); });
    track.addEventListener('pointermove', (e) => { if (down) at(e); });
    const up = () => { down = false; clearTimeout(hideT); hideT = setTimeout(() => (bubble.hidden = true), 900); };
    track.addEventListener('pointerup', up);
    track.addEventListener('pointercancel', up);
    bar.querySelector('.cb-rest')?.addEventListener('click', (e) => { last = -1; jump(+e.currentTarget.dataset.ci); });
  }

  // =========================================================
  //  Suche
  // =========================================================
  // ---------- Suche: verzeiht Tippfehler, kennt ähnliche Wörter, Schnellfilter ----------
  const SYN = [
    ['weste', 'pullunder', 'gilet'], ['jackett', 'sakko', 'blazer', 'jacke'], ['hut', 'huete', 'zylinder', 'melone', 'fedora', 'strohhut'],
    ['muetze', 'kappe', 'cap', 'beanie', 'baskenmuetze'], ['hose', 'jeans', 'pants', 'bundfaltenhose'], ['kleid', 'robe', 'abendkleid'],
    ['schuh', 'stiefel', 'pumps', 'sandale', 'halbschuh'], ['peruecke', 'wig', 'haarteil'], ['bart', 'schnurrbart', 'vollbart'],
    ['krawatte', 'schlips', 'binder'], ['fliege', 'schleife'], ['mantel', 'jacke', 'umhang', 'cape'], ['pulli', 'pullover', 'sweater', 'strick'],
    ['hemd', 'bluse', 'oberteil'], ['shirt', 'tshirt', 't-shirt'], ['tasche', 'handtasche', 'beutel'], ['schal', 'tuch', 'halstuch', 'stola'],
    ['korsett', 'mieder', 'corsage'], ['krone', 'diadem', 'tiara'], ['maske', 'larve'], ['rock', 'tuetue', 'tutu'],
  ];
  const stem = (t) => (t.length >= 5 ? t.replace(/(en|er|es|e|n|s)$/, '') : t);
  function variants(t) {
    const out = new Set([t, stem(t)]);
    for (const g of SYN) if (g.some((w) => w === t || stem(w) === stem(t))) g.forEach((w) => out.add(stem(w)));
    return [...out].filter((v) => v.length >= 2 || v === t);
  }
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  // Wie gut passt ein Suchwort? 3 = genau, 2 = Wortstamm/ähnliches Wort, 1 = mit Tippfehler, 0 = gar nicht
  function tokenScore(t, hay, words) {
    if (hay.includes(t)) return 3;
    if (variants(t).some((v) => hay.includes(v))) return 2;
    if (t.length >= 4) { const k = t.length >= 7 ? 2 : 1; if (words.some((w) => w.length >= 3 && (lev(w, t, k) <= k || (w.length > t.length && lev(w.slice(0, t.length), t, k) <= k)))) return 1; }
    return 0;
  }
  const qTokens = (q) => fold(q).split(/[\s,]+/).filter(Boolean);
  const normNr = (s) => String(s || '').trim().replace(/^0+(?=\d)/, '');
  const sf = { avail: false, size: '', col: -1 }; // Schnellfilter
  const sizeKey = (s) => String(s || '').toUpperCase().replace(/\s+/g, '');
  const sizeParts = (s) => sizeKey(s).split(/[\/,;\-–]+|BIS/).filter(Boolean);
  function sizeOptions() {
    const cnt = new Map();
    for (const it of Object.values(S.items)) for (const p of sizeParts(it.f?.groesse)) if (p.length <= 5) cnt.set(p, (cnt.get(p) || 0) + 1);
    const ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '3XL'];
    return [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k]) => k)
      .sort((a, b) => { const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b); if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); return collator.compare(a, b); });
  }
  const passFilters = (it) => (!sf.avail || !isOut(it)) && (!sf.size || sizeParts(it.f?.groesse).includes(sf.size)) && (sf.col < 0 || colorOf(it) === sf.col);
  const anyFilter = () => sf.avail || sf.size || sf.col >= 0;
  function searchItems(q) {
    const tokens = qTokens(q);
    const nr = /^\d+$/.test(q.trim()) ? normNr(q) : null;
    const scored = [];
    for (const [id, it] of Object.entries(S.items)) {
      if (!passFilters(it)) continue;
      if (!tokens.length) { scored.push([id, 0]); continue; }
      if (nr && normNr(it.f?.nummer) === nr) { scored.push([id, 100]); continue; }
      const name = fold(it.n);
      const hay = [it.n, pathText(it.c), isOut(it) ? 'vergeben ' + (it.vg || '') : 'im Fundus verfuegbar', ...Object.values(it.f || {}), ...(it.x || []).flat()].map(fold).join(' \n ');
      const words = hay.split(/[^a-z0-9]+/).filter(Boolean);
      let total = 0, ok = true;
      for (const t of tokens) { const sc = tokenScore(t, hay, words); if (!sc) { ok = false; break; } total += sc + (name.includes(t) ? 2 : 0); }
      if (ok) scored.push([id, total]);
    }
    if (!tokens.length) return scored.map(([id]) => id).sort((a, b) => (colorOf(S.items[a]) - colorOf(S.items[b])) || collator.compare(S.items[a].n || '', S.items[b].n || ''));
    return scored.sort((a, b) => b[1] - a[1] || collator.compare(S.items[a[0]].n || '', S.items[b[0]].n || '')).map(([id]) => id);
  }
  function searchCats(q) {
    const tokens = qTokens(q);
    if (!tokens.length) return [];
    return Object.keys(S.cats).filter((id) => edit.key || countIn(id) > 0).filter((id) => {
      const n = fold(S.cats[id].n); const words = n.split(/[^a-z0-9]+/).filter(Boolean);
      return tokens.some((t) => tokenScore(t, n, words) >= 1) && tokens.every((t) => tokenScore(t, fold(pathText(id)), fold(pathText(id)).split(/[^a-z0-9]+/)) >= 1);
    });
  }
  function filterBar() {
    const sizes = sizeOptions();
    const cols = [...new Set(Object.values(S.items).map(colorOf))].filter((i) => i < NO_COLOR).sort((a, b) => a - b);
    return `<div class="sfbar">
      <button type="button" class="sfchip ${sf.avail ? 'on' : ''}" data-sf="avail">${ic('check')} nur verfügbar</button>
      ${sizes.length ? `<div class="sfrow"><span class="sflabel">Größe</span>${sizes.map((z) => `<button type="button" class="sfchip ${sf.size === z ? 'on' : ''}" data-sf="size" data-v="${esc(z)}">${esc(z)}</button>`).join('')}</div>` : ''}
      ${cols.length ? `<div class="sfrow"><span class="sflabel">Farbe</span>${cols.map((i) => `<button type="button" class="sfdot ${sf.col === i ? 'on' : ''}" data-sf="col" data-v="${i}" style="--c:${COLORS[i].hex}" aria-label="${COLORS[i].n}" title="${COLORS[i].n}"></button>`).join('')}</div>` : ''}
      ${anyFilter() ? '<button type="button" class="sfreset" data-sf="reset">Filter zurücksetzen</button>' : ''}
    </div>`;
  }
  function resultsHtml(q) {
    const cats = searchCats(q).slice(0, 12);
    const show = q.trim() || anyFilter();
    const its = show ? searchItems(q) : [];
    return `
      <h1 class="page-title small">${q.trim() ? `Suche: „${esc(q)}“` : 'Suchen & filtern'}</h1>
      ${filterBar()}
      ${cats.length ? `<div class="chips">${cats.map((id) => `<a class="chip" href="#/k/${id}">${esc(pathText(id))}</a>`).join('')}</div>` : ''}
      ${!show ? '<p class="empty">Tippe oben ein, was du suchst, zum Beispiel „Weste blau“ oder eine Inventar-Nr. – oder wähle Größe und Farbe.</p>'
        : its.length ? `<p class="muted">${its.length} ${its.length === 1 ? 'Teil' : 'Teile'} gefunden</p><div class="grid items">${its.map(itemTile).join('')}</div>`
          : '<p class="empty">Nichts gefunden. Vielleicht mit weniger Wörtern suchen oder einen Filter entfernen?</p>'}`;
  }
  const curQuery = () => (location.hash.startsWith('#/suche') ? decodeURIComponent(location.hash.replace(/^#\/suche\/?/, '')) : '');
  function showSearch(q) {
    document.title = `Suche · Fundus`;
    frame(resultsHtml(q), { search: q });
  }
  function renderSearchResults(q) {
    const main = document.getElementById('main');
    if (!main) return showSearch(q);
    main.innerHTML = resultsHtml(q);
    observeThumbs(main);
  }

  // =========================================================
  //  Einzelnes Teil
  // =========================================================
  function rowsOf(it) {
    const rows = FIELDS.filter((f) => fieldVal(it, f)).map((f) => [f.l, fieldVal(it, f)]);
    for (const [k, v] of it.x || []) if (String(k || '').trim() || String(v || '').trim()) rows.push([k, v]);
    return rows;
  }
  function showItem(id) {
    const it = S.items[id];
    document.title = `${it.n} · Fundus`;
    const rows = rowsOf(it);
    const sibs = itemsIn(it.c);
    const i = sibs.indexOf(id);
    const prev = i > 0 ? sibs[i - 1] : null;
    const next = i >= 0 && i < sibs.length - 1 ? sibs[i + 1] : null;
    frame(`
      ${crumbs(it.c)}
      <article class="detail">
        <div class="detail-media">
          <div class="mainphoto ph ${it.pc ? '' : 'noimg'}">
            ${it.pc ? `<img data-thumb="${id}" alt="${esc(it.n)}" class="big">` : ''}
            ${phDraw(it.c)}
          </div>
          <div class="strip"></div>
        </div>
        <div class="detail-info">
          <h1 class="page-title">${esc(it.n)}</h1>
          <p class="stline">${stBadge(it)}${edit.key && isOut(it) && it.vg ? ` <span class="muted">für „${esc(it.vg)}“</span>` : ''}</p>
          ${rows.length ? `<table class="facts"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${nl2br(v)}</td></tr>`).join('')}</tbody></table>`
            : '<p class="muted">Noch keine weiteren Angaben.</p>'}
          <div class="actions">
            <button type="button" class="btn primary ${cart.has(id) ? 'on' : ''}" data-cart="${id}">${cart.has(id) ? ic('check') + ' Im Warenkorb' : ic('cart') + ' In den Warenkorb'}</button>
            <button type="button" class="btn" data-act="pdf">${ic('doc')} Blatt herunterladen (A4)</button>
          </div>
          ${edit.key ? `
          <div class="editrow">
            <a class="btn" href="#/aendern/${id}">${ic('edit')} Bearbeiten</a>
            <button type="button" class="btn" data-status="${id}">${isOut(it) ? ic('back') + ' Zurück im Fundus' : ic('give') + ' Vergeben'}</button>
            <a class="btn" href="#/kopie/${id}">⧉ Kopie</a>
            <button type="button" class="btn" data-itemmenu="${id}">⋯ Mehr</button>
          </div>` : ''}
          <nav class="pager">
            ${prev ? `<a href="#/t/${prev}">‹ ${esc(S.items[prev].n)}</a>` : '<span></span>'}
            ${next ? `<a href="#/t/${next}">${esc(S.items[next].n)} ›</a>` : '<span></span>'}
          </nav>
        </div>
      </article>
    `);
    // große Bilder nachladen
    if (it.pc) {
      getPhotos(id).then((photos) => {
        if (!photos.length || location.hash !== '#/t/' + id) return;
        const big = $app.querySelector('img.big');
        big.dataset.full = '1'; big.src = photos[0]; big.classList.add('loaded');
        big.addEventListener('click', () => openLightbox(photos, Number(big.dataset.idx || 0)));
        if (photos.length > 1) {
          const strip = $app.querySelector('.strip');
          strip.innerHTML = photos.map((p, n) => `<button type="button" class="${n ? '' : 'on'}" data-n="${n}" aria-label="Bild ${n + 1}"><img src="${p}" alt=""></button>`).join('');
          strip.addEventListener('click', (e) => {
            const b = e.target.closest('button'); if (!b) return;
            strip.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
            big.src = photos[+b.dataset.n]; big.dataset.idx = b.dataset.n;
          });
        }
      }).catch(() => toast('Bilder konnten nicht geladen werden.'));
    }
    const q = (a) => $app.querySelector(`[data-act="${a}"]`);
    q('pdf').addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true; const old = b.textContent; b.textContent = 'Wird erstellt …';
      try { await makePdf(id); } catch (err) { console.error(err); toast('Das Blatt konnte nicht erstellt werden.'); }
      b.disabled = false; b.textContent = old;
    });
  }

  // ---------- Vollbild ----------
  let lb = null;
  function openLightbox(photos, idx) {
    closeLightbox();
    lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.innerHTML = `<img alt=""><button type="button" class="lb-close" aria-label="Schließen">×</button>
      ${photos.length > 1 ? '<button type="button" class="lb-prev" aria-label="Vorheriges">‹</button><button type="button" class="lb-next" aria-label="Nächstes">›</button>' : ''}`;
    const img = lb.querySelector('img');
    const show = (n) => { idx = (n + photos.length) % photos.length; img.src = photos[idx]; };
    show(idx);
    lb.addEventListener('click', (e) => {
      if (e.target.closest('.lb-prev')) return show(idx - 1);
      if (e.target.closest('.lb-next')) return show(idx + 1);
      closeLightbox();
    });
    document.body.appendChild(lb);
  }
  function closeLightbox() { if (lb) { lb.remove(); lb = null; } }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });

  // =========================================================
  //  Anmelden zum Bearbeiten
  // =========================================================
  function dialog(html, onMount) {
    const d = document.createElement('div');
    d.className = 'modal';
    d.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true">${html}</div>`;
    const close = () => d.remove();
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) close(); });
    document.body.appendChild(d);
    onMount(d, close);
    return close;
  }
  function showLogin() {
    dialog(`
      <h2>Fundus bearbeiten</h2>
      <p class="muted">Nur für das Fundus-Team. Bitte den Code eingeben.</p>
      <form>
        <input name="code" type="password" autocomplete="current-password" placeholder="Code" required>
        <p class="err" hidden></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-close>Abbrechen</button>
          <button class="btn primary">Anmelden</button>
        </div>
      </form>`, (d, close) => {
      const f = d.querySelector('form');
      const err = d.querySelector('.err');
      f.code.focus();
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = normCode(f.code.value);
        if (!code) return;
        const btn = f.querySelector('.primary'); btn.disabled = true; err.hidden = true;
        try {
          const key = await sha256('fundus-edit:' + code);
          if (!(await store.checkKey(key))) { err.textContent = 'Der Code stimmt nicht.'; err.hidden = false; btn.disabled = false; return; }
          edit.key = key;
          edit.priv = CFG.ANFRAGE_PRIV ? await unlockTeamKey(code).catch(() => null) : null;
          LS.set('fundus-edit', { key, priv: edit.priv });
          refreshRequestCount();
          close();
          await checkSeed();
          toast('Bearbeitungsmodus an.');
          route();
        } catch (ex) {
          console.warn(ex);
          err.textContent = 'Keine Verbindung. Bitte später nochmal versuchen.'; err.hidden = false; btn.disabled = false;
        }
      });
    });
  }

  // ---------- Speichern: sofort anzeigen, im Hintergrund schreiben ----------
  const queue = { p: Promise.resolve(), n: 0 };
  function updateSaving() {
    const b = document.querySelector('.editpill .saving');
    if (b) { b.hidden = !queue.n; b.textContent = queue.n ? 'speichert …' : ''; }
  }
  window.addEventListener('beforeunload', (e) => { if (queue.n) { e.preventDefault(); e.returnValue = ''; } });
  function save(updates, okMsg, { render = true } = {}) {
    for (const p of Object.keys(updates)) {
      const kind = p.split('/')[0];
      if (kind === 'cats' || kind === 'items' || p === 'cats' || p === 'items') applyLocal(S, p, updates[p]);
    }
    LS.set('fundus-cache', { cats: S.cats, items: S.items });
    if (okMsg) toast(okMsg);
    if (render) route();
    queue.n++; updateSaving();
    const job = queue.p.then(() => store.write(updates)).catch(async (e) => {
      console.warn(e);
      if (e.status === 401 || e.status === 403) {
        edit.key = null; edit.priv = null; LS.del('fundus-edit');
        toast('Der Code ist nicht mehr gültig. Bitte neu anmelden.');
      } else toast(e.message && !e.status ? e.message : 'Speichern hat nicht geklappt. Internet prüfen und nochmal versuchen.');
      await refresh(true);
      route();
    }).finally(() => { queue.n--; updateSaving(); });
    queue.p = job;
    return job;
  }

  // ---------- Auswahlmenü (unten) ----------
  function sheet(title, entries) {
    dialog(`
      <h2>${esc(title)}</h2>
      <div class="sheet-list">${entries.map(([label, , cls], i) => `<button type="button" class="sheet-btn ${cls || ''}" data-i="${i}">${label}</button>`).join('')}</div>
      <button type="button" class="sheet-btn cancel" data-close>Abbrechen</button>`, (d, close) => {
      d.classList.add('as-sheet');
      d.querySelector('.sheet-list').addEventListener('click', (e) => {
        const b = e.target.closest('[data-i]'); if (!b) return;
        close(); entries[+b.dataset.i][1]();
      });
    });
  }

  // ---------- Kategorien bearbeiten ----------
  async function seedCategories(replace) {
    const cats = {};
    const add = (name, pid, o, kids) => {
      const id = 'c' + newId();
      cats[id] = { n: name, p: pid, o };
      (kids || []).forEach((k, i) => (Array.isArray(k) ? add(k[0], id, i, k[1]) : add(k, id, i, [])));
    };
    SEED.forEach(([n, kids], i) => add(n, '', i, kids));
    const up = replace ? { cats } : Object.fromEntries(Object.entries(cats).map(([id, c]) => ['cats/' + id, c]));
    await save(up, 'Startkategorien angelegt.');
  }
  // Die erste Fassung der Startkategorien hatte „Kostüme › Herren/Damen …“ oben.
  // Solange noch kein Teil eingetragen ist, wird sie durch die neue Ordnung ersetzt.
  function hasOldSeed() {
    if (Object.keys(S.items).length) return false;
    const old = children('').find((id) => S.cats[id].n === 'Kostüme');
    return !!old && children(old).some((id) => S.cats[id].n === 'Herren');
  }
  async function checkSeed() {
    if (!edit.key) return;
    if (!Object.keys(S.cats).length) await seedCategories(false);
    else if (hasOldSeed()) await seedCategories(true);
  }
  function nextOrder(pid) {
    const sib = children(pid);
    return sib.length ? Math.max(...sib.map((id) => S.cats[id].o ?? 0)) + 1 : 0;
  }
  // Neue Kategorie (cid = null) oder Name/Emoji ändern
  function editCategory(cid, pid = '') {
    const c = cid ? S.cats[cid] : { n: '', p: pid };
    const title = cid ? 'Kategorie bearbeiten' : pid ? `Neue Unterkategorie in „${S.cats[pid]?.n}“` : 'Neue Kategorie';
    dialog(`
      <h2>${esc(title)}</h2>
      <form>
        <label>Name<input name="n" value="${esc(c.n)}" required maxlength="60" placeholder="z. B. Kleider"></label>
        <div class="modal-actions"><button type="button" class="btn" data-close>Abbrechen</button><button class="btn primary">${cid ? 'Speichern' : 'Anlegen'}</button></div>
      </form>`, (d, close) => {
      const f = d.querySelector('form');
      if (!cid) f.n.focus();
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const n = f.n.value.trim().replace(/\s+/g, ' ');
        if (!n) return;
        close();
        if (cid) save({ ['cats/' + cid + '/n']: n, ['cats/' + cid + '/e']: null }, 'Gespeichert.');
        else save({ ['cats/c' + newId()]: { n, p: pid, o: nextOrder(pid)} }, 'Kategorie angelegt.');
      });
    });
  }
  function catMenu(cid) {
    const c = S.cats[cid];
    const sib = children(c.p || '');
    const i = sib.indexOf(cid);
    const entries = [
      [`${ic('edit')} Umbenennen`, () => editCategory(cid)],
      ['＋ Unterkategorie anlegen', () => editCategory(null, cid)],
      [`${ic('camera')} Neues Teil hier`, () => go('#/neu/' + cid)],
    ];
    if (i > 0) entries.push([`${ic('left')} Weiter nach vorne`, () => reorder(cid, -1)]);
    if (i < sib.length - 1) entries.push([`${ic('right')} Weiter nach hinten`, () => reorder(cid, 1)]);
    entries.push([`${ic('image')} Eigenes Titelbild hochladen`, () => uploadCover(cid)]);
    if (c.cv) entries.push([`${ic('x')} Eigenes Titelbild entfernen`, () => save({ ['covers/' + cid]: null, ['cats/' + cid + '/cv']: null, ['cats/' + cid + '/cs']: null }, 'Titelbild entfernt.')]);
    entries.push([`${ic('folder')} Verschieben in …`, () => moveCategory(cid)]);
    entries.push([`${ic('trash')} Löschen`, () => deleteCategory(cid), 'danger']);
    sheet(c.n, entries);
  }
  function reorder(cid, dir) {
    const sib = children(S.cats[cid].p || '');
    const i = sib.indexOf(cid), j = i + dir;
    if (j < 0 || j >= sib.length) return;
    [sib[i], sib[j]] = [sib[j], sib[i]];
    const up = {};
    sib.forEach((id, n) => { if ((S.cats[id].o ?? -1) !== n) up['cats/' + id + '/o'] = n; });
    save(up);
  }
  function catOptions(selected, exclude = new Set(), { allowRoot = false } = {}) {
    const out = allowRoot ? [`<option value="">– ganz oben (Hauptkategorie) –</option>`] : [];
    const walk = (pid, depth) => {
      for (const id of children(pid)) {
        if (exclude.has(id)) continue;
        out.push(`<option value="${id}" ${id === selected ? 'selected' : ''}>${'   '.repeat(depth)}${esc(S.cats[id].n)}</option>`);
        walk(id, depth + 1);
      }
    };
    walk('', 0);
    return out.join('');
  }
  function moveCategory(cid) {
    const excl = new Set([cid, ...descendants(cid)]);
    dialog(`
      <h2>„${esc(S.cats[cid].n)}“ verschieben</h2>
      <form>
        <label>Neuer Platz unter<select name="p">${catOptions(S.cats[cid].p || '', excl, { allowRoot: true })}</select></label>
        <div class="modal-actions"><button type="button" class="btn" data-close>Abbrechen</button><button class="btn primary">Verschieben</button></div>
      </form>`, (d, close) => {
      const f = d.querySelector('form');
      f.p.value = S.cats[cid].p || '';
      f.addEventListener('submit', (e) => {
        e.preventDefault(); close();
        const p = f.p.value;
        save({ ['cats/' + cid + '/p']: p, ['cats/' + cid + '/o']: nextOrder(p) }, 'Verschoben.');
      });
    });
  }
  function deleteCategory(cid) {
    const c = S.cats[cid];
    const pid = c.p || '';
    const all = [cid, ...descendants(cid)];
    const set = new Set(all);
    const its = Object.keys(S.items).filter((id) => set.has(S.items[id].c));
    if (its.length && !pid) return toast(`In „${c.n}“ sind noch ${its.length} Teile. Erst verschieben oder löschen.`);
    const subs = all.length - 1;
    const msg = `„${c.n}“ löschen?`
      + (subs ? `\n${subs} Unterkategorie${subs === 1 ? '' : 'n'} ${subs === 1 ? 'wird' : 'werden'} mitgelöscht.` : '')
      + (its.length ? `\n${its.length} ${its.length === 1 ? 'Teil wird' : 'Teile werden'} nach „${S.cats[pid].n}“ verschoben.` : '');
    if (!confirm(msg)) return;
    const up = {};
    for (const id of all) { up['cats/' + id] = null; if (S.cats[id].cv) up['covers/' + id] = null; }
    for (const id of its) up['items/' + id + '/c'] = pid;
    if (location.hash === '#/k/' + cid || all.some((id) => location.hash === '#/k/' + id)) history.replaceState(null, '', pid ? '#/k/' + pid : '#/');
    save(up, 'Kategorie gelöscht.');
  }
  function itemMenu(id) {
    const it = S.items[id];
    sheet(it.n, [
      [`${ic('edit')} Bearbeiten`, () => go('#/aendern/' + id)],
      isOut(it) ? [`${ic('back')} Zurück im Fundus`, () => setStatus(id, false)] : [`${ic('give')} Als vergeben markieren`, () => setStatus(id, true)],
      ['⧉ Kopie anlegen (z. B. andere Farbe)', () => go('#/kopie/' + id)],
      [`${ic('folder')} In andere Kategorie`, () => moveItem(id)],
      [`${ic('image')} Als Titelbild der Kategorie`, () => (it.pc ? save({ ['cats/' + it.c + '/cover']: id }, 'Titelbild gesetzt.') : toast('Dieses Teil hat noch kein Foto.'))],
      [`${ic('trash')} Löschen`, () => deleteItem(id), 'danger'],
    ]);
  }
  function moveItem(id) {
    dialog(`
      <h2>„${esc(S.items[id].n)}“ verschieben</h2>
      <form>
        <label>Neue Kategorie<select name="c">${catOptions(S.items[id].c)}</select></label>
        <div class="modal-actions"><button type="button" class="btn" data-close>Abbrechen</button><button class="btn primary">Verschieben</button></div>
      </form>`, (d, close) => {
      const f = d.querySelector('form');
      f.addEventListener('submit', (e) => { e.preventDefault(); close(); save({ ['items/' + id + '/c']: f.c.value }, 'Verschoben.'); });
    });
  }
  function deleteItem(id) {
    const it = S.items[id];
    if (!confirm(`„${it.n}“ wirklich löschen?`)) return;
    if (location.hash === '#/t/' + id) history.replaceState(null, '', '#/k/' + it.c);
    save({ ['items/' + id]: null, ['photos/' + id]: null, ['thumbs/' + id]: null }, 'Gelöscht.');
  }

  // =========================================================
  //  Status (im Fundus / vergeben)
  // =========================================================
  const isOut = (it) => it && it.st === 'v';
  const stBadge = (it) => `<span class="stbadge ${isOut(it) ? 'out' : 'in'}">${isOut(it) ? 'vergeben' : 'im Fundus'}</span>`;
  function setStatus(id, out) {
    if (!out) return save({ ['items/' + id + '/st']: null, ['items/' + id + '/vg']: null }, 'Wieder im Fundus.');
    dialog(`
      <h2>„${esc(S.items[id].n)}“ ist vergeben</h2>
      <form>
        <label>Für welche Produktion? <small class="muted">(optional)</small><input name="vg" maxlength="80" placeholder="z. B. Weihnachtsmärchen 2026"></label>
        <div class="modal-actions"><button type="button" class="btn" data-close>Abbrechen</button><button class="btn primary">Als vergeben markieren</button></div>
      </form>`, (d, close) => {
      const f = d.querySelector('form');
      f.vg.focus();
      f.addEventListener('submit', (e) => {
        e.preventDefault(); close();
        const vg = f.vg.value.trim();
        save({ ['items/' + id + '/st']: 'v', ['items/' + id + '/vg']: vg || null }, 'Als vergeben markiert.');
      });
    });
  }

  // =========================================================
  //  Eigene Titelbilder für Kategorien
  // =========================================================
  function pickImage(cb) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.className = 'vh';
    inp.addEventListener('change', () => { const f = inp.files[0]; inp.remove(); if (f) cb(f); });
    document.body.appendChild(inp);
    inp.click();
  }
  function uploadCover(cid) {
    pickImage(async (file) => {
      try {
        toast('Titelbild wird vorbereitet …');
        const url = URL.createObjectURL(file);
        let data;
        try { data = scaleTo(await loadImage(url), 700, 0.78); } finally { URL.revokeObjectURL(url); }
        const v = Date.now();
        await imgCache.set(`c:${cid}:${v}`, data);
        save({ ['covers/' + cid]: data, ['cats/' + cid + '/cv']: v, ['cats/' + cid + '/cs']: null }, 'Titelbild gesetzt.');
      } catch (e) { console.warn(e); toast('Dieses Bild konnte nicht gelesen werden.'); }
    });
  }
  async function getCover(cid) {
    const c = S.cats[cid];
    if (!c || !c.cv) return null;
    const key = `c:${cid}:${c.cv}`;
    const hit = await imgCache.get(key);
    if (hit) return hit;
    const d = await store.cover(cid).catch(() => null);
    if (d) imgCache.set(key, d);
    return d;
  }

  // =========================================================
  //  Warenkorb (für alle) und Anfragen (für das Fundus-Team)
  // =========================================================
  const cart = {
    get: () => (LS.get('fundus-cart') || []).filter((id) => S.items[id] || !S.loaded),
    has: (id) => (LS.get('fundus-cart') || []).includes(id),
    toggle(id) {
      const c = LS.get('fundus-cart') || [];
      const i = c.indexOf(id);
      if (i >= 0) c.splice(i, 1); else c.push(id);
      LS.set('fundus-cart', c);
      return i < 0;
    },
    clear: () => LS.del('fundus-cart'),
  };
  function updateCartUi() {
    const n = cart.get().length;
    const pill = document.querySelector('.cartpill');
    if (pill) { pill.hidden = !n; pill.querySelector('b').textContent = n; }
    document.querySelectorAll('[data-cart]').forEach((b) => {
      const on = cart.has(b.dataset.cart);
      b.classList.toggle('on', on);
      if (b.classList.contains('btn')) b.innerHTML = on ? ic('check') + ' Im Warenkorb' : ic('cart') + ' In den Warenkorb';
    });
  }
  // Verschlüsselung: Anfragen kann nur lesen, wer den Bearbeitungs-Code kennt.
  const b64e = (buf) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
  const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const EC = { name: 'ECDH', namedCurve: 'P-256' };
  async function encryptForTeam(obj) {
    const eph = await crypto.subtle.generateKey(EC, true, ['deriveKey']);
    const pub = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', ext: true, ...CFG.ANFRAGE_PUB }, EC, false, []);
    const aes = await crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, eph.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(JSON.stringify(obj)));
    const e = await crypto.subtle.exportKey('jwk', eph.publicKey);
    return { e: { x: e.x, y: e.y }, iv: b64e(iv), ct: b64e(ct) };
  }
  async function unlockTeamKey(code) {
    const P = CFG.ANFRAGE_PRIV;
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode('fundus-anfragen:' + code), 'PBKDF2', false, ['deriveKey']);
    const aes = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64d(P.s), iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(P.iv) }, aes, b64d(P.ct));
    const key = await crypto.subtle.importKey('pkcs8', pkcs8, EC, true, ['deriveKey']);
    return crypto.subtle.exportKey('jwk', key);
  }
  async function decryptRequest(rec, privJwk) {
    const priv = await crypto.subtle.importKey('jwk', privJwk, EC, false, ['deriveKey']);
    const pub = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', ext: true, x: rec.e.x, y: rec.e.y }, EC, false, []);
    const aes = await crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(rec.iv) }, aes, b64d(rec.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  function showCart() {
    document.title = 'Warenkorb · Fundus';
    const ids = cart.get();
    frame(`
      <nav class="crumbs"><a href="#/">Fundus</a><span>›</span>Warenkorb</nav>
      <h1 class="page-title">Warenkorb</h1>
      ${ids.length ? `
        <ul class="cartlist">${ids.map((id) => { const it = S.items[id]; return it ? `
          <li>
            <a class="cl-img ph ${it.pc ? '' : 'noimg'}" href="#/t/${id}">${it.pc ? `<img data-thumb="${id}" alt="">` : ''}${phDraw(it.c)}</a>
            <div class="cl-text"><strong>${esc(it.n)}</strong><small>${esc([it.f?.nummer && 'Nr. ' + it.f.nummer, it.f?.groesse && 'Gr. ' + it.f.groesse, it.f?.farbe].filter(Boolean).join(' · '))}</small>${isOut(it) ? '<small class="warn">Gerade vergeben – bitte trotzdem anfragen, wir melden uns.</small>' : ''}</div>
            <button type="button" class="cl-rm" data-rm="${id}" aria-label="Entfernen">${ic('x')}</button>
          </li>` : ''; }).join('')}</ul>
        <form class="itemform cartform">
          <h2 class="section-title" style="margin:0">Anfrage abschicken</h2>
          <p class="muted" style="margin:0">Das Fundus-Team sieht deine Anfrage und sucht die Sachen für dich zusammen.</p>
          <label>Dein Name *<input name="name" required maxlength="80" autocomplete="name"></label>
          <label>Produktion / Stück *<input name="prod" required maxlength="120" placeholder="z. B. Weihnachtsmärchen 2026"></label>
          <label>Telefon oder E-Mail<input name="kontakt" maxlength="120" autocomplete="email"></label>
          <label>Wann brauchst du die Sachen?<input name="wann" maxlength="80" placeholder="z. B. ab 12. Januar"></label>
          <label>Nachricht<textarea name="notiz" rows="3" maxlength="1000" placeholder="z. B. Rolle, Größen, Fragen"></textarea></label>
          <div class="form-actions"><button class="btn primary">${ic('send')} Anfrage senden</button></div>
        </form>`
        : `<div class="empty"><p>Dein Warenkorb ist leer.</p><p>Tippe bei einem Teil auf ${ic('cart')}, um es hinzuzufügen.</p><p><a class="btn" href="#/">Zum Fundus</a></p></div>`}
    `);
    $app.querySelector('.cartlist')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rm]'); if (!b) return;
      cart.toggle(b.dataset.rm); showCart();
    });
    const form = $app.querySelector('.cartform');
    if (!form) return;
    const last = LS.get('fundus-kunde') || {};
    for (const k of ['name', 'prod', 'kontakt']) if (last[k]) form[k].value = last[k];
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('.primary'); btn.disabled = true; btn.textContent = 'Wird gesendet …';
      const val = (k) => form[k].value.trim();
      const data = {
        name: val('name'), prod: val('prod'), kontakt: val('kontakt'), wann: val('wann'), notiz: val('notiz'),
        items: ids.filter((id) => S.items[id]).map((id) => ({ id, n: S.items[id].n, nr: S.items[id].f?.nummer || '' })),
      };
      try {
        const rec = await encryptForTeam(data);
        await store.sendRequest(rec);
        LS.set('fundus-kunde', { name: data.name, prod: data.prod, kontakt: data.kontakt });
        cart.clear();
        frame(`<div class="empty sent"><img class="big-draw" src="bilder/titel/Masken.svg" alt=""><h1 class="page-title">Danke, ${esc(data.name)}!</h1>
          <p>Deine Anfrage mit ${data.items.length} ${data.items.length === 1 ? 'Teil' : 'Teilen'} für „${esc(data.prod)}“ ist angekommen.<br>Das Fundus-Team sucht alles zusammen.</p>
          <p><a class="btn" href="#/">Zurück zum Fundus</a></p></div>`);
      } catch (ex) {
        console.warn(ex);
        btn.disabled = false; btn.innerHTML = ic('send') + ' Anfrage senden';
        toast(ex.status === 401 || ex.status === 403 ? 'Anfragen sind noch nicht freigeschaltet (Datenbank-Regeln).' : 'Senden hat nicht geklappt. Internet prüfen und nochmal versuchen.');
      }
    });
  }

  // ---------- Bestellungen: Übersicht für das Fundus-Team ----------
  // Anfrage-Status: neu (ohne s/d) → ausgegeben (s:'a') → erledigt (d:true)
  let reqCount = 0;
  let reqList = null; // entschlüsselte Anfragen [{ rid, rec, data }]
  const reqState = (r) => (r.d ? 'done' : r.s === 'a' ? 'out' : 'new');
  const lentIds = () => Object.keys(S.items).filter((id) => isOut(S.items[id]));
  function updateReqBadge() {
    const b = document.querySelector('.editpill .reqn');
    if (b) { b.hidden = !reqCount; b.textContent = reqCount; }
  }
  async function loadReqList() {
    const all = (await store.loadRequests()) || {};
    reqCount = Object.values(all).filter((r) => r && r.ct && reqState(r) === 'new').length;
    updateReqBadge();
    if (!edit.priv) return null;
    const list = [];
    for (const [rid, rec] of Object.entries(all)) {
      if (!rec || !rec.ct) continue;
      let data = null;
      try { data = await decryptRequest(rec, edit.priv); } catch { /* nicht lesbar */ }
      list.push({ rid, rec, data });
    }
    list.sort((a, b) => (b.rec.t || 0) - (a.rec.t || 0));
    return list;
  }
  async function refreshRequestCount() {
    if (!edit.key) return;
    try { reqList = await loadReqList(); } catch { /* egal */ }
    if ((!location.hash || location.hash === '#/') && !document.querySelector('.modal')) showHome();
  }
  const metaLine = (it) => esc([it.f?.nummer && 'Nr. ' + it.f.nummer, it.f?.groesse && 'Gr. ' + it.f.groesse, it.f?.farbe].filter(Boolean).join(' · '));
  const miniImg = (id, it) => `<a class="cl-img ph ${it.pc ? '' : 'noimg'}" href="#/t/${id}">${it.pc ? `<img data-thumb="${id}" alt="">` : ''}${phDraw(it.c)}</a>`;
  const ordTabs = (active) => {
    const nOut = lentIds().length;
    return `<nav class="otabs noprint">
      <a href="#/anfragen" class="${active === 'anfragen' ? 'on' : ''}">${ic('list')} Bestellungen${reqCount ? ` <b>${reqCount}</b>` : ''}</a>
      <a href="#/vergeben" class="${active === 'vergeben' ? 'on' : ''}">${ic('give')} Vergeben${nOut ? ` <b class="grey">${nOut}</b>` : ''}</a>
    </nav>`;
  };

  // Ein Teil zurück in den Fundus (oder wieder raus)
  const backUp = (ids) => { const up = {}; for (const id of ids) if (S.items[id]) { up['items/' + id + '/st'] = null; up['items/' + id + '/vg'] = null; } return up; };

  let reqFilter = 'new';
  async function showRequests(reload = true) {
    document.title = 'Bestellungen · Fundus';
    const paint = () => {
      if (location.hash !== '#/anfragen') return;
      const list = reqList || [];
      const by = { new: [], out: [], done: [] };
      for (const x of list) by[reqState(x.rec)].push(x);
      if (!by[reqFilter].length && reqFilter === 'new' && by.out.length) reqFilter = 'out';
      const box = document.getElementById('reqs');
      const seg = `<div class="seg noprint">
        ${[['new', ic('star') + ' Neu'], ['out', ic('give') + ' Ausgegeben'], ['done', ic('check') + ' Erledigt']].map(([k, l]) => `<button type="button" data-f="${k}" class="${reqFilter === k ? 'on' : ''}">${l} <b>${by[k].length}</b></button>`).join('')}
      </div>`;
      const shown = by[reqFilter];
      const itemRow = (x, st) => {
        const it = S.items[x.id];
        if (!it) return `<li class="gone"><div class="cl-text"><strong>${esc(x.n)}</strong><small>${x.nr ? 'Nr. ' + esc(x.nr) + ' · ' : ''}nicht mehr im Verzeichnis</small></div></li>`;
        const btn = st === 'done' ? stBadge(it)
          : isOut(it) ? `<button type="button" class="btn small" data-back="${x.id}">${ic('back')} Zurück</button>`
            : st === 'out' ? `<span class="stbadge in">zurück ${ic('check')}</span>` : stBadge(it);
        return `<li class="${st === 'out' && !isOut(it) ? 'returned' : ''}">${miniImg(x.id, it)}
          <div class="cl-text"><strong>${esc(it.n)}</strong><small>${metaLine(it)}</small><small>${ic('pin')} ${esc(it.f?.standort || pathText(it.c))}</small></div>
          ${btn}</li>`;
      };
      box.innerHTML = seg + (!edit.priv
        ? '<p class="banner">Zum Lesen der Bestellungen bitte einmal <b>Bearbeiten beenden</b> und mit dem Code neu anmelden.</p>'
        : !shown.length ? `<p class="empty">${{ new: 'Keine neuen Bestellungen.', out: 'Gerade ist nichts ausgegeben.', done: 'Noch nichts erledigt.' }[reqFilter]}</p>`
          : shown.map(({ rid, rec, data }) => {
            const st = reqState(rec);
            if (!data) return `<article class="reqcard"><p class="muted">Diese Bestellung kann nicht entschlüsselt werden.</p><div class="editrow noprint"><button type="button" class="btn danger" data-del="${rid}">${ic('trash')} Löschen</button></div></article>`;
            const its = data.items || [];
            const stillOut = its.filter((x) => S.items[x.id] && isOut(S.items[x.id])).length;
            const date = (ts) => (ts ? new Date(ts).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }) : '');
            return `
            <article class="reqcard st-${st}" data-rid="${rid}">
              <header>
                <div><h2>${esc(data.prod || 'Ohne Produktion')}</h2>
                <p><b>${esc(data.name)}</b>${data.kontakt ? ' · ' + esc(data.kontakt) : ''}${data.wann ? ' · gebraucht: ' + esc(data.wann) : ''}</p>
                <p class="muted">bestellt ${date(rec.t)}${rec.at ? ' · ausgegeben ' + date(rec.at) : ''}${st === 'out' ? ` · <b class="${stillOut ? 'warn' : ''}">${stillOut ? `${stillOut} von ${its.length} noch draußen` : 'alles zurück'}</b>` : ''}</p></div>
              </header>
              ${data.notiz ? `<p class="reqnote">${nl2br(data.notiz)}</p>` : ''}
              <ul class="cartlist">${its.map((x) => itemRow(x, st)).join('')}</ul>
              <div class="editrow noprint">
                ${st === 'new' ? `
                  <button type="button" class="btn" data-pdf1="${rid}">${ic('doc')} Packliste</button>
                  <button type="button" class="btn primary" data-give="${rid}">${ic('give')} Ausgeben</button>` : ''}
                ${st === 'out' ? `
                  <button type="button" class="btn primary" data-allback="${rid}">${ic('back')} ${stillOut ? 'Alles zurück in den Fundus' : 'Abschließen'}</button>
                  <button type="button" class="btn" data-pdf1="${rid}">${ic('doc')} Packliste</button>` : ''}
                ${st === 'done' ? `<button type="button" class="btn" data-reopen="${rid}">${ic('back')} Wieder öffnen</button>` : ''}
                <button type="button" class="btn danger" data-del="${rid}" aria-label="Löschen">${ic('trash')}</button>
              </div>
            </article>`;
          }).join(''));
      observeThumbs(box);
      updateReqBadge();
      const t = document.querySelector('.otabs');
      if (t) t.outerHTML = ordTabs('anfragen');
    };
    if (location.hash !== '#/anfragen') return;
    frame(`
      <nav class="crumbs"><a href="#/">Fundus</a><span>›</span>Bestellungen</nav>
      ${ordTabs('anfragen')}
      <div id="reqs">${reqList ? '' : '<p class="muted">Lädt …</p>'}</div>`);
    const box = document.getElementById('reqs');
    if (reqList) paint();
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const find = (rid) => (reqList || []).find((x) => x.rid === rid);
      const ds = b.dataset;
      if (ds.f) { reqFilter = ds.f; return paint(); }
      if (ds.back) { save(backUp([ds.back]), 'Zurück im Fundus.', { render: false }); return paint(); }
      if (ds.pdf1) {
        b.disabled = true; const old = b.textContent; b.textContent = 'Wird erstellt …';
        try { await makeRequestPdf([find(ds.pdf1)]); } catch (err) { console.error(err); toast('Die Packliste konnte nicht erstellt werden.'); }
        b.disabled = false; b.textContent = old; return;
      }
      const x = find(ds.give || ds.allback || ds.reopen || ds.del);
      if (!x) return;
      const rid = x.rid, its = (x.data?.items || []).map((i) => i.id).filter((id) => S.items[id]);
      if (ds.give) {
        const up = { ['!anfragen/' + rid + '/s']: 'a', ['!anfragen/' + rid + '/at']: { '.sv': 'timestamp' } };
        for (const id of its) { up['items/' + id + '/st'] = 'v'; up['items/' + id + '/vg'] = x.data.prod || null; }
        x.rec.s = 'a'; x.rec.at = Date.now();
        save(up, `${its.length} ${its.length === 1 ? 'Teil' : 'Teile'} ausgegeben.`, { render: false });
        reqCount = Math.max(0, reqCount - 1); reqFilter = 'out';
      } else if (ds.allback) {
        save({ ...backUp(its.filter((id) => isOut(S.items[id]))), ['!anfragen/' + rid + '/d']: true }, 'Alles zurück im Fundus. Bestellung erledigt.', { render: false });
        x.rec.d = true;
      } else if (ds.reopen) {
        save({ ['!anfragen/' + rid + '/d']: null }, null, { render: false });
        x.rec.d = null; reqFilter = reqState(x.rec); if (reqFilter === 'new') reqCount++;
      } else if (ds.del) {
        if (!confirm('Diese Bestellung löschen? Die Teile behalten ihren Status.')) return;
        save({ ['!anfragen/' + rid]: null }, 'Gelöscht.', { render: false });
        reqList = reqList.filter((y) => y !== x);
        if (reqState(x.rec) === 'new') reqCount = Math.max(0, reqCount - 1);
      }
      paint();
    });
    if (reload || !reqList) {
      try { reqList = await loadReqList(); } catch (err) {
        if (location.hash === '#/anfragen') box.innerHTML = `<p class="banner">${err.status === 401 || err.status === 403 ? 'Bestellungen sind noch nicht freigeschaltet (Datenbank-Regeln, siehe Einrichtung).' : 'Bestellungen konnten nicht geladen werden.'}</p>`;
        return;
      }
      paint();
    }
  }

  // ---------- Alle vergebenen Teile, nach Produktion ----------
  function showLent() {
    document.title = 'Vergeben · Fundus';
    const ids = lentIds();
    const groups = new Map();
    for (const id of ids) { const k = S.items[id].vg || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(id); }
    const keys = [...groups.keys()].sort((a, b) => (!a - !b) || collator.compare(a, b));
    frame(`
      <nav class="crumbs"><a href="#/">Fundus</a><span>›</span>Vergeben</nav>
      ${ordTabs('vergeben')}
      <form class="quickback noprint" autocomplete="off">
        <label for="qb">Schnell zurückbuchen</label>
        <div><input id="qb" name="q" inputmode="numeric" placeholder="Inventar-Nr., z. B. 07" enterkeyhint="done"><button class="btn primary">${ic('back')} Zurück</button></div>
        <small class="muted">Nummer eintippen und Enter – das Teil ist sofort wieder im Fundus.</small>
      </form>
      ${!ids.length ? '<p class="empty">Alles ist im Fundus. Nichts ist vergeben.</p>' : keys.map((k) => `
        <section class="lentgroup">
          <div class="lg-head"><h2>${k ? esc(k) : 'Ohne Produktion'} <small>${groups.get(k).length}</small></h2>
            <button type="button" class="btn small" data-grpback="${esc(k)}">${ic('back')} Alle zurück</button></div>
          <ul class="cartlist">${groups.get(k).sort((a, b) => collator.compare(S.items[a].f?.nummer || '', S.items[b].f?.nummer || '')).map((id) => { const it = S.items[id]; return `
            <li>${miniImg(id, it)}
              <div class="cl-text"><strong>${esc(it.n)}</strong><small>${metaLine(it)}</small><small>${ic('pin')} ${esc(it.f?.standort || pathText(it.c))}</small></div>
              <button type="button" class="btn small" data-back="${id}">${ic('back')} Zurück</button></li>`; }).join('')}</ul>
        </section>`).join('')}
    `);
    const qb = $app.querySelector('.quickback');
    qb.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = qb.q.value.trim().replace(/^0+(?=\d)/, '');
      if (!q) return;
      const hit = Object.keys(S.items).filter((id) => String(S.items[id].f?.nummer || '').trim().replace(/^0+(?=\d)/, '') === q);
      if (!hit.length) return toast(`Keine Inventar-Nr. ${qb.q.value.trim()} gefunden.`);
      const out = hit.filter((id) => isOut(S.items[id]));
      if (!out.length) { qb.q.select(); return toast(`„${S.items[hit[0]].n}“ ist schon im Fundus.`); }
      save(backUp(out), `„${S.items[out[0]].n}“ ist zurück im Fundus.`, { render: false });
      showLent();
      $app.querySelector('#qb').focus();
    });
    $app.querySelector('main').addEventListener('click', (e) => {
      const b = e.target.closest('[data-back],[data-grpback]'); if (!b) return;
      if (b.dataset.back) { save(backUp([b.dataset.back]), 'Zurück im Fundus.', { render: false }); return showLent(); }
      const k = b.dataset.grpback;
      const grp = ids.filter((id) => (S.items[id].vg || '') === k);
      if (!confirm(`Alle ${grp.length} Teile${k ? ` von „${k}“` : ''} zurück in den Fundus?`)) return;
      save(backUp(grp), `${grp.length} Teile zurück im Fundus.`, { render: false });
      showLent();
    });
  }

  // Menüs (⋯) und „Kategorie hinzufügen“ – einmal für die ganze Seite
    // Kategorie- und Teil-Menüs (⋯) und Dateiauswahl für neue Teile
  $app.addEventListener('click', (e) => {
    const m = e.target.closest('[data-catmenu]');
    if (m) { e.preventDefault(); e.stopPropagation(); return catMenu(m.dataset.catmenu); }
    const im = e.target.closest('[data-itemmenu]');
    if (im) { e.preventDefault(); e.stopPropagation(); return itemMenu(im.dataset.itemmenu); }
    const cb = e.target.closest('[data-cart]');
    if (cb) {
      e.preventDefault(); e.stopPropagation();
      const on = cart.toggle(cb.dataset.cart);
      updateCartUi();
      return toast(on ? 'Im Warenkorb – oben rechts abschicken.' : 'Aus dem Warenkorb genommen.');
    }
    const sb = e.target.closest('[data-status]');
    if (sb) { e.preventDefault(); return setStatus(sb.dataset.status, !isOut(S.items[sb.dataset.status])); }
    const sfb = e.target.closest('[data-sf]');
    if (sfb) {
      const k = sfb.dataset.sf, v = sfb.dataset.v;
      if (k === 'avail') sf.avail = !sf.avail;
      else if (k === 'size') sf.size = sf.size === v ? '' : v;
      else if (k === 'col') sf.col = sf.col === +v ? -1 : +v;
      else { sf.avail = false; sf.size = ''; sf.col = -1; }
      const y = window.scrollY; renderSearchResults(curQuery()); window.scrollTo(0, y);
      return;
    }
    const add = e.target.closest('[data-addcat]');
    if (add) { e.preventDefault(); return editCategory(null, add.dataset.addcat); }
  });

  // ---------- Kategorien ordnen (Übersicht) ----------
  function showCatManager() {
    document.title = 'Kategorien ordnen · Fundus';
    const rows = [];
    const walk = (pid, depth) => {
      const sib = children(pid);
      sib.forEach((id, i) => {
        const n = countIn(id);
        rows.push(`<li style="--d:${depth}"><a href="#/k/${id}"><img class="temoji" src="${catDraw(id)}" alt="">${esc(S.cats[id].n)}</a><small>${n || ''}</small>
          <span class="ord"><button type="button" data-catmenu="${id}" aria-label="Bearbeiten">⋯</button><button type="button" data-up="${id}" ${i ? '' : 'disabled'} aria-label="nach oben">▲</button><button type="button" data-down="${id}" ${i < sib.length - 1 ? '' : 'disabled'} aria-label="nach unten">▼</button></span></li>`);
        walk(id, depth + 1);
      });
    };
    walk('', 0);
    frame(`
      <nav class="crumbs"><a href="#/">Fundus</a> <span>›</span> Kategorien ordnen</nav>
      <h1 class="page-title">Kategorien ordnen</h1>
      <p class="muted">Mit ▲▼ die Reihenfolge ändern, mit ⋯ umbenennen, Emoji wählen, verschieben oder löschen.</p>
      <ul class="tree">${rows.join('')}</ul>
      <div class="editrow"><button type="button" class="btn" data-addcat="">＋ Hauptkategorie</button></div>`);
    $app.querySelector('.tree').addEventListener('click', (e) => {
      const b = e.target.closest('[data-up],[data-down]'); if (!b) return;
      const id = b.dataset.up || b.dataset.down;
      const sib = children(S.cats[id].p || '');
      const i = sib.indexOf(id);
      const j = b.dataset.up ? i - 1 : i + 1;
      if (j < 0 || j >= sib.length) return;
      [sib[i], sib[j]] = [sib[j], sib[i]];
      const up = {};
      sib.forEach((cid, n) => { if ((S.cats[cid].o ?? -1) !== n) up['cats/' + cid + '/o'] = n; });
      save(up).catch(() => {});
    });
  }

  // =========================================================
  //  Formular: Teil anlegen / ändern
  // =========================================================
  function loadImage(src) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  }
  function scaleTo(img, max, quality, rotate = 0) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    const s = Math.min(1, max / Math.max(w0, h0));
    const w = Math.round(w0 * s), h = Math.round(h0 * s);
    const c = document.createElement('canvas');
    const turn = rotate % 180 !== 0;
    c.width = turn ? h : w; c.height = turn ? w : h;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.translate(c.width / 2, c.height / 2);
    g.rotate((rotate * Math.PI) / 180);
    g.drawImage(img, -w / 2, -h / 2, w, h);
    return c.toDataURL('image/jpeg', quality);
  }
  async function fileToPhoto(file) {
    const url = URL.createObjectURL(file);
    try { return scaleTo(await loadImage(url), 1400, 0.8); } finally { URL.revokeObjectURL(url); }
  }

  function showForm(kind, arg) {
    const isNew = kind === 'neu';
    const src = isNew ? null : S.items[arg];
    if (!isNew && !src) return go('#/');
    const it = isNew ? { n: '', c: S.cats[arg] ? arg : '', f: {}, x: [] } : JSON.parse(JSON.stringify(src));
    if (kind === 'kopie') it.n = it.n + ' (Kopie)';
    if (kind !== 'aendern') it.f = { ...(it.f || {}), nummer: nextNummer() };
    if (!it.f) it.f = {};
    if (!it.f.zustand) it.f.zustand = 'sehr gut';
    const id = kind === 'aendern' ? arg : 't' + newId();
    let photos = [];
    let photosChanged = kind === 'kopie';
    const startFiles = isNew ? pendingFiles : null;
    pendingFiles = null;
    document.title = (kind === 'aendern' ? 'Bearbeiten' : 'Neues Teil') + ' · Fundus';
    const backHref = kind === 'aendern' ? '#/t/' + arg : kind === 'kopie' ? '#/t/' + arg : it.c ? '#/k/' + it.c : '#/';
    frame(`
      <nav class="crumbs"><a href="${backHref}">‹ Zurück</a></nav>
      <h1 class="page-title">${kind === 'aendern' ? 'Teil bearbeiten' : kind === 'kopie' ? 'Kopie anlegen' : 'Neues Teil'}</h1>
      <form class="itemform" autocomplete="off">
        <fieldset class="photos">
          <legend>Fotos <small>(bis zu ${MAX_PHOTOS}, das erste ist das Hauptbild)</small></legend>
          <div class="photo-list"></div>
          <label class="btn photo-add">${ic('camera')} Foto hinzufügen<input type="file" accept="image/*" multiple class="vh"></label>
        </fieldset>
        <label>Bezeichnung *<input name="n" required maxlength="80" value="${esc(it.n)}" placeholder="z. B. Pullunder blau"></label>
        <div class="stpick">
          <label class="st-opt"><input type="radio" name="st" value="" ${isOut(it) && kind === 'aendern' ? '' : 'checked'}><span>${ic('check')} im Fundus</span></label>
          <label class="st-opt out"><input type="radio" name="st" value="v" ${isOut(it) && kind === 'aendern' ? 'checked' : ''}><span>${ic('give')} vergeben</span></label>
        </div>
        <label class="vgline" ${isOut(it) && kind === 'aendern' ? '' : 'hidden'}>Vergeben für (Produktion)<input name="vg" maxlength="80" value="${esc(kind === 'aendern' ? it.vg || '' : '')}" placeholder="z. B. Weihnachtsmärchen 2026"></label>
        <label>Kategorie *<select name="c" required><option value="">– bitte wählen –</option>${catOptions(it.c)}</select></label>
        ${FIELDS.map((f) => `
          <label>${esc(f.l)}${f.long
            ? `<textarea name="f_${f.k}" rows="2" placeholder="${esc(f.ph)}">${esc(it.f?.[f.k] || '')}</textarea>`
            : `<input name="f_${f.k}" value="${esc(it.f?.[f.k] || '')}" placeholder="${esc(f.ph)}" ${f.list ? `list="dl_${f.k}"` : ''}>`}
          </label>
          ${f.list ? `<datalist id="dl_${f.k}">${f.list.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>` : ''}`).join('')}
        <fieldset class="extras">
          <legend>Weitere Angaben <small>(eigene Felder, z. B. „Schnitt“ – „Empire“)</small></legend>
          <div class="extra-list"></div>
          <button type="button" class="btn small" data-act="addx">+ Feld</button>
        </fieldset>
        <div class="form-actions">
          <a class="btn" href="${backHref}">Abbrechen</a>
          ${kind !== 'aendern' ? '<button type="button" class="btn" data-act="savenext">Speichern & nächstes</button>' : ''}
          <button class="btn primary">Speichern</button>
        </div>
      </form>`);
    const form = $app.querySelector('.itemform');
    const $plist = form.querySelector('.photo-list');
    const $xlist = form.querySelector('.extra-list');
    form.querySelectorAll('input[name="st"]').forEach((r) => r.addEventListener('change', () => { form.querySelector('.vgline').hidden = form.st.value !== 'v'; }));

    function renderPhotos() {
      $plist.innerHTML = photos.map((p, i) => `
        <div class="pthumb">
          <img src="${p}" alt="Foto ${i + 1}">
          <div class="pbtns">
            <button type="button" data-rot="${i}" title="Drehen">⟳</button>
            ${i ? `<button type="button" data-first="${i}" title="Als Hauptbild">${ic('star')}</button>` : ''}
            <button type="button" data-rm="${i}" title="Entfernen">${ic('x')}</button>
          </div>
        </div>`).join('') || '<p class="muted">Noch kein Foto.</p>';
      form.querySelector('.photo-add').style.display = photos.length >= MAX_PHOTOS ? 'none' : '';
    }
    function addExtra(k = '', v = '') {
      const row = document.createElement('div');
      row.className = 'xrow';
      row.innerHTML = `<input class="xk" placeholder="Feldname" value="${esc(k)}" maxlength="40"><input class="xv" placeholder="Inhalt" value="${esc(v)}"><button type="button" class="xrm" aria-label="Feld entfernen">${ic('x')}</button>`;
      row.querySelector('.xrm').addEventListener('click', () => row.remove());
      $xlist.appendChild(row);
    }
    (it.x || []).forEach(([k, v]) => addExtra(k, v));
    renderPhotos();
    if (!isNew && src.pc) {
      $plist.innerHTML = '<p class="muted">Fotos werden geladen …</p>';
      getPhotos(arg).then((p) => { photos = p.slice(); renderPhotos(); }).catch(() => { $plist.innerHTML = '<p class="err">Fotos konnten nicht geladen werden.</p>'; });
    }
    let busy = 0;
    async function addFiles(list) {
      const files = [...list].slice(0, MAX_PHOTOS - photos.length);
      busy++;
      if (files.length) $plist.insertAdjacentHTML('beforeend', '<p class="muted loadingp">Foto wird vorbereitet …</p>');
      for (const f of files) {
        try { photos.push(await fileToPhoto(f)); photosChanged = true; } catch (e) { console.warn(e); toast('Dieses Bild konnte nicht gelesen werden. Bitte als JPG/PNG versuchen.'); }
        renderPhotos();
      }
      busy--;
    }
    form.querySelector('input[type=file]').addEventListener('change', (e) => { const l = [...e.target.files]; e.target.value = ''; addFiles(l); });
    if (startFiles) addFiles(startFiles);
    $plist.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.rm) photos.splice(+b.dataset.rm, 1);
      else if (b.dataset.first) photos.unshift(...photos.splice(+b.dataset.first, 1));
      else if (b.dataset.rot) { const i = +b.dataset.rot; photos[i] = scaleTo(await loadImage(photos[i]), 1400, 0.85, 90); }
      photosChanged = true;
      renderPhotos();
    });
    form.querySelector('[data-act="addx"]').addEventListener('click', () => addExtra());

    async function doSave(andNext) {
      if (!form.reportValidity()) return;
      if (busy) return toast('Fotos werden noch vorbereitet …');
      const btns = form.querySelectorAll('button'); btns.forEach((b) => (b.disabled = true));
      try { await doSaveInner(andNext); } catch (e) {
        console.error(e);
        btns.forEach((b) => (b.disabled = false));
        toast('Speichern ging nicht: ' + (e.message || e));
      }
    }
    async function doSaveInner(andNext) {
      const f = {};
      for (const fd of FIELDS) { const v = form['f_' + fd.k].value.trim(); if (v) f[fd.k] = v; }
      if (kind !== 'aendern' && (!f.nummer || nummerTaken(f.nummer, id))) f.nummer = nextNummer(id);
      const x = [...$xlist.querySelectorAll('.xrow')].map((r) => [r.querySelector('.xk').value.trim(), r.querySelector('.xv').value.trim()]).filter(([k, v]) => k || v);
      const now = Date.now();
      const obj = { n: form.n.value.trim().replace(/\s+/g, ' '), c: form.c.value, u: now, pc: photos.length, v: photosChanged ? now : (src?.v || 0) };
      if (Object.keys(f).length) obj.f = f;
      if (x.length) obj.x = x;
      if (form.st.value === 'v') { obj.st = 'v'; const vg = form.vg.value.trim(); if (vg) obj.vg = vg; }
      if (src?.rc && kind === 'aendern') obj.rc = src.rc;
      const up = { ['items/' + id]: obj };
      if (photosChanged) {
        up['photos/' + id] = photos.length ? photos : null;
        up['thumbs/' + id] = photos.length ? scaleTo(await loadImage(photos[0]), 420, 0.72) : null;
      }
      if (photosChanged && photos.length) {
        await imgCache.set(`t:${id}:${obj.v}`, up['thumbs/' + id]);
        await imgCache.set(`p:${id}:${obj.v}`, photos.slice());
      }
      save(up, null, { render: false });
      if (kind === 'aendern') history.replaceState(null, '', '#/t/' + id);
      go(andNext ? '#/neu/' + obj.c : '#/t/' + id);
      toast(andNext ? `„${obj.n}“ gespeichert – jetzt das nächste Teil.` : 'Gespeichert.');
    }
    form.addEventListener('submit', (e) => { e.preventDefault(); doSave(false); });
    form.querySelector('[data-act="savenext"]')?.addEventListener('click', () => doSave(true));
    if (isNew) form.n.focus();
  }

  // =========================================================
  //  Datenblatt (PDF, A4)
  // =========================================================
  let logoPng = null;
  async function getLogoPng() {
    if (logoPng) return logoPng;
    const img = await loadImage('bilder/logo.png');
    const c = document.createElement('canvas');
    const k = Math.min(1, 520 / img.naturalWidth);
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    logoPng = { data: c.toDataURL('image/png'), w: c.width, h: c.height };
    return logoPng;
  }
  function drawQr(doc, text, x, y, size) {
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const m = size / n;
    doc.setFillColor(0, 0, 0);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue;
        let run = 1;
        while (c + run < n && qr.isDark(r, c + run)) run++;
        doc.rect(x + c * m, y + r * m, m * run + 0.01, m + 0.01, 'F');
        c += run - 1;
      }
    }
  }
  // ---------- Packliste für Anfragen (A4) ----------
  async function makeRequestPdf(entries) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    const W = 210, H = 297, M = 15, CW = W - 2 * M;
    const ink = [24, 22, 20], soft = [110, 104, 98], line = [215, 208, 198], accent = [150, 28, 38];
    const logo = await getLogoPng();
    const t = (txt, x, y, size, style = 'normal', color = ink, opts) => { doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color); doc.text(txt, x, y, opts); };
    let y;
    const head = () => {
      const lh = 12, lw = (logo.w / logo.h) * lh;
      doc.addImage(logo.data, 'PNG', M - 1, M - 3, lw, lh);
      t('FUNDUS · PACKLISTE', W - M, M + 3, 9, 'bold', accent, { align: 'right' });
      y = M + lh + 1;
      doc.setDrawColor(...ink); doc.setLineWidth(0.5); doc.line(M, y, W - M, y);
      y += 9;
    };
    const need = (h) => { if (y + h > H - M) { doc.addPage(); head(); } };
    for (let n = 0; n < entries.length; n++) {
      const { rec, data } = entries[n];
      if (n) doc.addPage();
      head();
      doc.setFont('helvetica', 'bold'); doc.setFontSize(20);
      const title = doc.splitTextToSize(data.prod || 'Ohne Produktion', CW);
      t(title, M, y, 20, 'bold'); y += title.length * 8;
      const meta = [data.name, data.kontakt, data.wann && 'gebraucht: ' + data.wann, rec.t && 'angefragt: ' + new Date(rec.t).toLocaleDateString('de-DE')].filter(Boolean).join('   ·   ');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
      const ml = doc.splitTextToSize(meta, CW); t(ml, M, y, 10, 'normal', soft); y += ml.length * 4.6 + 2;
      if (data.notiz) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
        const nl = doc.splitTextToSize(data.notiz, CW - 8);
        doc.setFillColor(255, 248, 224); doc.roundedRect(M, y - 1, CW, nl.length * 4.6 + 6, 2, 2, 'F');
        t(nl, M + 4, y + 4, 10); y += nl.length * 4.6 + 9;
      }
      const items = data.items || [];
      t(`${items.length} ${items.length === 1 ? 'Teil' : 'Teile'}`, M, y + 2, 10, 'bold'); y += 6;
      const RH = 30, IMG = 24;
      for (const x of items) {
        need(RH);
        const it = S.items[x.id];
        doc.setDrawColor(...line); doc.setLineWidth(0.3); doc.line(M, y, W - M, y);
        // Kästchen zum Abhaken
        doc.setDrawColor(...ink); doc.setLineWidth(0.4); doc.rect(M, y + RH / 2 - 3.5, 7, 7);
        const ix = M + 12;
        const thumb = it ? await getThumb(x.id) : null;
        if (thumb) {
          try {
            const im = await loadImage(thumb);
            const sc = Math.min(IMG / im.naturalWidth, IMG / im.naturalHeight);
            const w = im.naturalWidth * sc, h = im.naturalHeight * sc;
            doc.addImage(thumb, 'JPEG', ix + (IMG - w) / 2, y + (RH - h) / 2, w, h);
          } catch { /* ohne Bild */ }
        } else { doc.setFillColor(239, 235, 229); doc.roundedRect(ix, y + 3, IMG, IMG, 2, 2, 'F'); }
        const tx = ix + IMG + 6, tw = W - M - tx - 30;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
        const name = doc.splitTextToSize((it ? it.n : x.n) || '', tw).slice(0, 2);
        t(name, tx, y + 8, 12, 'bold');
        let ty = y + 8 + name.length * 5;
        const det = it ? [it.f?.groesse && 'Gr. ' + it.f.groesse, it.f?.farbe].filter(Boolean).join('  ·  ') : 'nicht mehr im Verzeichnis';
        if (det) { t(det, tx, ty, 9.5, 'normal', soft); ty += 4.5; }
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
        if (it) t(doc.splitTextToSize('Standort: ' + (it.f?.standort || pathText(it.c)), tw)[0], tx, ty, 9.5, 'normal', ink);
        const nr = (it && it.f?.nummer) || x.nr;
        if (nr) t('Nr. ' + nr, W - M, y + 9, 13, 'bold', ink, { align: 'right' });
        if (it && isOut(it)) t('vergeben', W - M, y + 15, 8.5, 'bold', accent, { align: 'right' });
        y += RH;
      }
      doc.setDrawColor(...line); doc.line(M, y, W - M, y);
    }
    const nm = entries.length === 1 ? (entries[0].data.prod || 'Anfrage') : 'Anfragen';
    doc.save(`Packliste - ${nm.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.pdf`);
  }
  let handFont = null;
  async function addHandFont(doc) {
    if (!handFont) {
      const buf = new Uint8Array(await (await fetch('vendor/PatrickHand-Regular.ttf')).arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      handFont = btoa(bin);
    }
    doc.addFileToVFS('PatrickHand.ttf', handFont);
    doc.addFont('PatrickHand.ttf', 'hand', 'normal');
  }
  // Skizzen-Striche wie auf den Kacheln
  function sketchKit(doc) {
    let seed = 7;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 - 0.5; };
    const line = (x1, y1, x2, y2, w = 0.35, col = [40, 38, 36], over = 1.6) => {
      doc.setDrawColor(...col); doc.setLineCap('round');
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      for (let k = 0; k < 2; k++) {
        doc.setLineWidth(k ? w * 0.55 : w);
        const o = k ? 0.45 : 0, j = () => rnd() * 0.5;
        const ax = x1 - ux * over * (k ? 0.4 : 1), ay = y1 - uy * over * (k ? 0.4 : 1) + o + j();
        const bx = x2 + ux * over * (k ? 1 : 0.5), by = y2 + uy * over * (k ? 1 : 0.5) + o + j();
        const mx = (ax + bx) / 2 - uy * rnd() * 0.8, my = (ay + by) / 2 + ux * rnd() * 0.8;
        doc.lines([[mx - ax, my - ay], [bx - mx, by - my]], ax, ay);
      }
    };
    const frame = (x, y, w, h, lw = 0.35) => {
      line(x, y, x + w, y, lw); line(x, y + h, x + w, y + h, lw);
      line(x, y, x, y + h, lw); line(x + w, y, x + w, y + h, lw);
    };
    return { line, frame };
  }
  async function makePdf(id) {
    const it = S.items[id];
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    await addHandFont(doc);
    const W = 210, H = 297, M = 18, CW = W - 2 * M;
    const ink = [24, 22, 20], soft = [120, 114, 106], faint = [200, 194, 186], accent = [192, 40, 58];
    const { line, frame } = sketchKit(doc);

    // Kopf: Logo + handgeschriebenes „Fundus“
    const logo = await getLogoPng();
    const lh = 17, lw = (logo.w / logo.h) * lh;
    doc.addImage(logo.data, 'PNG', M - 1, M - 3, lw, lh);
    doc.setFont('hand', 'normal'); doc.setFontSize(34); doc.setTextColor(...accent);
    const fx = M + lw + 6;
    doc.text('Fundus', fx, M + 10);
    const fw = doc.getTextWidth('Fundus');
    doc.setDrawColor(...accent); doc.setLineWidth(0.7); doc.setLineCap('round');
    doc.lines([[fw * 0.5, -0.9], [fw * 0.55, 0.6]], fx - 1, M + 13.5);
    if (it.f?.nummer) {
      doc.setFont('hand', 'normal'); doc.setFontSize(12); doc.setTextColor(...soft);
      doc.text('Inventar-Nr.', W - M, M + 1, { align: 'right' });
      doc.setFontSize(30); doc.setTextColor(...ink);
      doc.text(String(it.f.nummer), W - M, M + 12, { align: 'right' });
    }
    let y = M + lh + 3;
    line(M, y, W - M, y, 0.45);
    y += 13;

    // Titel + Kategorie + Status
    doc.setFont('hand', 'normal'); doc.setTextColor(...ink);
    let tsize = 32, title;
    do { doc.setFontSize(tsize); title = doc.splitTextToSize(it.n || '', CW); tsize -= 2; } while (title.length > 2 && tsize > 18);
    if (title.length > 2) { title = title.slice(0, 2); title[1] += ' …'; }
    doc.text(title, M, y);
    y += (title.length - 1) * (tsize + 2) * 0.42 + 8;
    doc.setFontSize(14); doc.setTextColor(...soft);
    const path = doc.splitTextToSize(pathText(it.c), CW - 40);
    doc.text(path, M, y);
    const out = isOut(it);
    doc.setTextColor(...(out ? accent : [46, 125, 70]));
    doc.text(out ? 'vergeben' + (it.vg ? ' – ' + it.vg : '') : 'im Fundus', W - M, y, { align: 'right' });
    y += (path.length - 1) * 5.5 + 7;

    // Tabelle vorbereiten
    const rows = FIELDS.filter((f) => f.k !== 'nummer' || !it.f?.nummer).map((f) => [f.l, fieldVal(it, f)]);
    for (const [k, v] of it.x || []) if (String(k || '').trim() || String(v || '').trim()) rows.push([k, String(v || '')]);
    const FOOT = 30;
    const bottom = H - M - FOOT;
    let photo = null, img = null;
    if (it.pc) { try { photo = (await getPhotos(id))[0]; img = await loadImage(photo); } catch { photo = null; } }

    // Alles muss auf EINE Seite: erst das Foto verkleinern, dann die Tabelle enger und kleiner setzen,
    // ganz zum Schluss sehr lange Texte kürzen.
    const layout = (k, maxLines) => {
      const LW = 44 * Math.max(k, 0.8), VW = CW - LW - 4, FS = 11 * k, LH = 5 * k, PAD = 2.4 * k, KS = 15 * k, KLH = 5.6 * k;
      const prepared = rows.map(([key, v]) => {
        doc.setFont('hand', 'normal'); doc.setFontSize(KS); const kl = doc.splitTextToSize(String(key), LW);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(FS); let vl = v ? doc.splitTextToSize(String(v), VW) : [];
        if (maxLines && vl.length > maxLines) { vl = vl.slice(0, maxLines); vl[maxLines - 1] = vl[maxLines - 1].replace(/\s*\S*$/, '') + ' …'; }
        return { kl, vl, empty: !v, h: Math.max(kl.length * KLH, vl.length * LH, 5 * k) + 2 * PAD + (v ? 0 : 2 * k) };
      });
      return { LW, FS, LH, PAD, KS, prepared, tableH: prepared.reduce((sum, r) => sum + r.h, 0) };
    };
    const room = bottom - y;
    const minPhoto = 38, gap = 14;
    let L = null, ph = 0;
    const tries = [[1], [0.92], [0.85], [0.78], [0.72], [0.66], [0.6], [0.6, 8], [0.6, 5], [0.6, 3], [0.55, 2]];
    for (const [k, maxLines] of tries) {
      L = layout(k, maxLines);
      const left = room - L.tableH - (photo ? gap : 0);
      if (!photo && left >= 0) break;
      if (photo && left >= minPhoto) { ph = Math.min(115, left); break; }
      if (photo && k === 0.6 && !maxLines && left >= 26) { ph = left; break; }
    }
    if (photo && !ph) ph = Math.max(22, room - L.tableH - gap);

    // Foto im Skizzenrahmen
    if (photo) {
      let pw = CW - 20, h = (img.naturalHeight / img.naturalWidth) * pw;
      if (h > ph) { h = ph; pw = (img.naturalWidth / img.naturalHeight) * h; }
      const px = M + (CW - pw) / 2;
      doc.addImage(photo, 'JPEG', px, y + 2, pw, h);
      frame(px - 3, y - 1, pw + 6, h + 6, 0.4);
      y += h + gap;
    }

    const footer = () => {
      const fy = H - M - FOOT + 6;
      line(M, fy, W - M, fy, 0.4);
      const url = CFG.SITE_URL + '#/t/' + id;
      drawQr(doc, url, W - M - 20, fy + 4, 20);
      doc.setFont('hand', 'normal'); doc.setFontSize(17); doc.setTextColor(...ink);
      doc.text(`${CFG.THEATER} · `, M, fy + 10);
      const tw = doc.getTextWidth(`${CFG.THEATER} · `);
      doc.setTextColor(...accent); doc.text('Fundus', M + tw, fy + 10);
      doc.setFontSize(13); doc.setTextColor(...soft);
      doc.text('Online ansehen: QR-Code scannen', M, fy + 16.5);
      doc.text('Stand: ' + new Date(it.u || Date.now()).toLocaleDateString('de-DE'), M, fy + 22);
    };

    // Tabelle: Handschrift-Beschriftung, Skizzenlinien
    const { LW, FS, PAD, KS, prepared } = L;
    prepared.forEach((r) => {
      doc.setFont('hand', 'normal'); doc.setFontSize(KS); doc.setTextColor(...soft);
      doc.text(r.kl, M + 1, y + PAD + KS * 0.28);
      if (r.empty) line(M + LW + 4, y + r.h - PAD - 0.5, W - M - 2, y + r.h - PAD - 0.5, 0.3, [150, 144, 136], 0.4);
      else { doc.setFont('helvetica', 'normal'); doc.setFontSize(FS); doc.setTextColor(...ink); doc.text(r.vl, M + LW + 4, y + PAD + FS * 0.36); }
      y += r.h;
      line(M, y, W - M, y, 0.2, faint, 0.8);
    });
    footer();
    const safe = (it.n || 'Teil').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60);
    doc.save(`Fundus - ${safe}.pdf`);
  }

  // Unerwartete Fehler sichtbar machen (hilft bei der Fehlersuche per Screenshot)
  window.addEventListener('error', (e) => toast('Fehler: ' + (e.message || 'unbekannt')));
  window.addEventListener('unhandledrejection', (e) => toast('Fehler: ' + ((e.reason && e.reason.message) || e.reason || 'unbekannt')));

  // =========================================================
  //  Start
  // =========================================================
  route();
  refresh().then(async () => { if (S.loaded) await checkSeed(); route(); refreshRequestCount(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !queue.n && !location.hash.match(/^#\/(neu|aendern|kopie)/)) refresh(true).then(() => { if (!document.querySelector('.modal')) route(); });
  });
})();
