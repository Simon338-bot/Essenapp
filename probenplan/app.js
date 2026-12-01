/* =========================================================
   Probenplanung – Terminabfrage für die Theatergruppe
   Mitspieler: Code + Name eingeben, Tage antippen.
   Leitung (#leitung): Leitungs-PIN → eigene Probenpläne anlegen und auswerten.
   Speicher: Firebase Realtime Database (REST), ohne Bibliotheken.
   ========================================================= */
'use strict';
(() => {
  const CFG = window.PROBENPLAN_CONFIG;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');

  // ---------- kleine Helfer ----------
  const LS = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* egal */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* egal */ } },
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const normCode = (s) => String(s || '').toUpperCase().replace(/\s+/g, '');
  const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const cleanName = (s) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  async function sha256(s) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  let toastTimer;
  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
  }

  // ---------- Kalendertage ----------
  const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const WD_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const WD_PLURAL = ['Montage', 'Dienstage', 'Mittwoche', 'Donnerstage', 'Freitage', 'Samstage', 'Sonntage'];
  const HOLIDAYS = { '12-24': 'Heiligabend', '12-25': 'Weihnachten', '12-26': 'Stephanitag', '12-31': 'Silvester', '01-01': 'Neujahr', '01-06': 'Hl. 3 Könige' };
  const pad = (n) => String(n).padStart(2, '0');
  let MONTHS = [], DAYS = [], DAY_BY_ISO = {}, TITLE = CFG.TITLE;
  function setPlan(title, months) {
    TITLE = title || 'Probenplanung';
    MONTHS = (months || []).map(([y, m]) => {
      const days = [];
      const n = new Date(y, m, 0).getDate();
      for (let d = 1; d <= n; d++) {
        const wd = (new Date(y, m - 1, d).getDay() + 6) % 7;
        days.push({ iso: `${y}-${pad(m)}-${pad(d)}`, y, m, d, wd, hol: HOLIDAYS[`${pad(m)}-${pad(d)}`] || '' });
      }
      return { y, m, label: `${MONTH_NAMES[m - 1]} ${y}`, days };
    });
    DAYS = MONTHS.flatMap((mo) => mo.days);
    DAY_BY_ISO = Object.fromEntries(DAYS.map((d) => [d.iso, d]));
  }
  setPlan(CFG.TITLE, CFG.MONTHS);
  const monthName = ([y, m]) => `${MONTH_NAMES[m - 1]} ${y}`;
  const monthRange = (months) => (!months || !months.length ? '' : months.length === 1 ? monthName(months[0]) : `${monthName(months[0])} bis ${monthName(months[months.length - 1])}`);
  const now = new Date();
  const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const STATUS_WORD = { y: 'kann', m: 'notfalls (kann im Notfall absagen)', n: 'kann nicht' };
  const dayLong = (d) => `${WD_LONG[d.wd]}, ${d.d}. ${MONTH_NAMES[d.m - 1]}`;
  const dayShort = (d) => `${WD[d.wd]} ${d.d}.${d.m}.`;

  // ---------- Speicher ----------
  function applyPath(obj, parts, val) {
    const last = parts.pop();
    let cur = obj;
    for (const p of parts) { if (!cur[p] || typeof cur[p] !== 'object') cur[p] = {}; cur = cur[p]; }
    if (val === null) delete cur[last]; else cur[last] = val;
  }
  function makeStore(key) {
    if (CFG.DB_URL) {
      const base = CFG.DB_URL.replace(/\/+$/, '') + '/p/' + key;
      const req = async (path, opts = {}) => {
        const r = await fetch(base + path, opts);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      };
      return {
        remote: true,
        all: async () => (await req('/m.json', { cache: 'no-store' })) || {},
        one: (id) => req('/m/' + id + '.json', { cache: 'no-store' }),
        patch: (id, obj, keepalive) => req('/m/' + id + '.json', { method: 'PATCH', body: JSON.stringify(obj), keepalive: !!keepalive }),
        remove: (id) => req('/m/' + id + '.json', { method: 'DELETE' }),
        get: (path) => req('/' + path + '.json', { cache: 'no-store' }),
        put: (path, val) => req('/' + path + '.json', { method: 'PUT', body: JSON.stringify(val) }),
        delPath: (path) => req('/' + path + '.json', { method: 'DELETE' }),
        wipe: () => req('.json', { method: 'DELETE' }),
      };
    }
    // Testmodus: alles im Browser dieses Geräts
    const K = 'pp-local-' + key;
    const read = () => LS.get(K) || {};
    const write = (r) => LS.set(K, r);
    const getPath = (o, parts) => parts.reduce((c, p) => (c && c[p] !== undefined ? c[p] : null), o);
    return {
      remote: false,
      all: async () => read().m || {},
      one: async (id) => getPath(read(), ['m', id]),
      patch: async (id, obj) => { const r = read(); for (const [p, v] of Object.entries(obj)) applyPath(r, ['m', id, ...p.split('/')], v); write(r); },
      remove: async (id) => { const r = read(); applyPath(r, ['m', id], null); write(r); },
      get: async (path) => getPath(read(), path.split('/')),
      put: async (path, val) => { const r = read(); applyPath(r, path.split('/'), val); write(r); },
      delPath: async (path) => { const r = read(); applyPath(r, path.split('/'), null); write(r); },
      wipe: async () => LS.del(K),
    };
  }
  // Code → Plan (Titel, Monate). Der allererste Plan hat noch keine gespeicherten Angaben und steht in config.js.
  async function resolvePlan(code) {
    const key = (await sha256('pp-data:' + code)).slice(0, 24);
    const meta = await makeStore(key).get('meta');
    if (meta && meta.months) return { key, title: meta.title, months: meta.months };
    if ((await sha256('pp-check:' + code)) === CFG.GROUP_CHECK) return { key, title: CFG.TITLE, months: CFG.MONTHS };
    return null;
  }
  const testBanner = () => (CFG.DB_URL ? '' : `<p class="banner">Testmodus: Einträge bleiben nur auf diesem Gerät. Die gemeinsame Speicherung ist noch nicht verbunden.</p>`);

  // ---------- Routing ----------
  function route() {
    clearInterval(adminTimer);
    if (location.hash === '#leitung') {
      const s = LS.get('pp-lead');
      if (s && s.listKey) showAdminHome(); else showAdminLogin();
    } else {
      const s = LS.get('pp-session');
      if (s && s.key && s.id) showCalendar(s); else showLogin();
    }
  }
  window.addEventListener('hashchange', route);

  // =========================================================
  //  Anmeldung Mitspieler
  // =========================================================
  function showLogin(prefillName = '') {
    document.title = 'Probenplanung';
    $app.innerHTML = `
      <main class="login">
        <div class="login-card">
          <p class="eyebrow">Theater</p>
          <h1>Probenplanung</h1>
          <p class="lead">Gib den Code aus der Nachricht und deinen Namen ein. Danach trägst du ein, wann du zur Probe kommen kannst. Das dauert ungefähr zwei Minuten.</p>
          ${testBanner()}
          <form id="loginForm" novalidate>
            <label for="code">Gruppencode</label>
            <input id="code" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="steht in der Nachricht" required>
            <label for="name">Dein Name</label>
            <input id="name" name="name" autocomplete="name" placeholder="Vor- und Nachname" value="${esc(prefillName)}" required>
            <p class="form-error" id="loginError" hidden></p>
            <button class="btn btn-primary" type="submit">Weiter zum Kalender</button>
          </form>
        </div>
        <a class="quiet-link" href="#leitung">Für die Spielleitung</a>
      </main>`;
    const form = document.getElementById('loginForm');
    const err = document.getElementById('loginError');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = normCode(form.code.value);
      const name = cleanName(form.name.value);
      err.hidden = true;
      if (!code) return showErr('Bitte gib den Gruppencode ein.');
      if (name.length < 2) return showErr('Bitte gib deinen Namen ein, damit die Leitung weiß, wer du bist.');
      const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'Einen Moment …';
      try {
        const plan = await resolvePlan(code);
        if (!plan) {
          btn.disabled = false; btn.textContent = 'Weiter zum Kalender';
          return showErr('Dieser Code stimmt nicht. Schau nochmal in die Nachricht oder frag die Spielleitung.');
        }
        const key = plan.key;
        const store = makeStore(key);
        const all = await store.all();
        const existing = Object.entries(all).find(([, m]) => m && normName(m.name) === normName(name));
        let id;
        if (existing) id = existing[0];
        else {
          id = newId();
          await store.patch(id, { name, u: Date.now() });
        }
        const session = { key, id, name: existing ? existing[1].name : name, title: plan.title, months: plan.months };
        LS.set('pp-session', session);
        showCalendar(session);
      } catch (ex) {
        btn.disabled = false; btn.textContent = 'Weiter zum Kalender';
        showErr('Keine Verbindung zum Speicher. Prüf dein Internet und versuch es nochmal.');
      }
    });
    function showErr(msg) { err.textContent = msg; err.hidden = false; }
  }

  // =========================================================
  //  Kalender Mitspieler
  // =========================================================
  let cal = null; // Zustand der Kalenderansicht

  async function showCalendar(session) {
    const store = makeStore(session.key);
    setPlan(session.title || CFG.TITLE, session.months || CFG.MONTHS);
    cal = { session, store, days: {}, brush: 'y', undo: [], pending: {}, flushTimer: 0, saving: false, failed: false };
    $app.innerHTML = `<main class="loading"><p>Kalender wird geladen …</p></main>`;
    try {
      const meta = await store.get('meta');
      if (meta && meta.months) {
        session.title = meta.title; session.months = meta.months; LS.set('pp-session', session);
        setPlan(meta.title, meta.months);
      }
      const me = await store.one(session.id);
      if (!me) { // Eintrag wurde gelöscht (z. B. von der Leitung) → neu anlegen
        await store.patch(session.id, { name: session.name, u: Date.now() });
      } else {
        cal.days = me.d || {};
        if (me.name && me.name !== session.name) { session.name = me.name; LS.set('pp-session', session); }
      }
    } catch {
      $app.innerHTML = `<main class="loading"><p>Keine Verbindung zum Speicher.</p><button class="btn btn-primary" id="retry">Nochmal versuchen</button></main>`;
      document.getElementById('retry').onclick = () => showCalendar(session);
      return;
    }
    renderCalendar();
  }

  function renderCalendar() {
    const { session } = cal;
    $app.innerHTML = `
      <header class="bar">
        <div class="bar-inner">
          <div class="bar-top">
            <div class="who">
              <p class="eyebrow">Probenplanung · ${esc(TITLE)}</p>
              <p class="hello">Hallo ${esc(session.name.split(' ')[0])}</p>
            </div>
            <div class="bar-actions">
              <span class="save-state" id="saveState" aria-live="polite"></span>
              <button class="btn btn-ghost btn-sm" id="logout" type="button">Abmelden</button>
            </div>
          </div>
          <div class="progress" aria-hidden="true"><span id="progressFill"></span></div>
          <div class="toolrow">
            <div class="brushes" role="radiogroup" aria-label="Was trägst du ein?">
              <button type="button" role="radio" class="brush brush-y" data-brush="y"><span class="mark">✓</span>Kann</button>
              <button type="button" role="radio" class="brush brush-m" data-brush="m"><span class="mark">!</span>Notfalls</button>
              <button type="button" role="radio" class="brush brush-n" data-brush="n"><span class="mark">✕</span>Kann nicht</button>
              <button type="button" role="radio" class="brush brush-t" data-brush="t"><span class="mark">✎</span>Uhrzeit</button>
            </div>
            <button type="button" class="undo" id="undo" disabled aria-label="Rückgängig" title="Rückgängig">↶</button>
          </div>
        </div>
      </header>
      <main class="cal">
        ${testBanner()}
        <p class="hint" id="hint"></p>
        <section class="quick" aria-labelledby="quickTitle">
          <h2 id="quickTitle">Schnell ausfüllen</h2>
          <p class="quick-label" id="quickLabel"></p>
          <div class="wd-row">${WD.map((w, i) => `<button type="button" class="chip" data-wd="${i}" title="Alle ${WD_PLURAL[i]}">${w}</button>`).join('')}</div>
          <button type="button" class="btn btn-soft" id="fillRest"></button>
        </section>
        ${MONTHS.map((mo) => `
          <section class="month" aria-label="${mo.label}">
            <h2>${mo.label}<span class="month-count" data-month="${mo.y}-${mo.m}"></span></h2>
            <div class="grid">
              ${WD.map((w, i) => `<span class="wd ${i > 4 ? 'we' : ''}">${w}</span>`).join('')}
              ${'<span class="pad"></span>'.repeat(mo.days[0].wd)}
              ${mo.days.map((d) => `<button type="button" class="day${d.wd > 4 ? ' is-we' : ''}${d.hol ? ' is-hol' : ''}${d.iso === TODAY ? ' is-today' : ''}" data-iso="${d.iso}">
                <span class="num">${d.d}</span>${d.hol ? `<span class="hol">${esc(d.hol)}</span>` : ''}<span class="state" aria-hidden="true"></span><span class="note"></span></button>`).join('')}
            </div>
          </section>`).join('')}
        <section class="done" id="done"></section>
      </main>
      <dialog id="dayDialog" class="sheet">
        <form method="dialog" id="dayForm">
          <h3 id="dlgTitle"></h3>
          <div class="seg" role="radiogroup" aria-label="Kannst du an diesem Tag?">
            <button type="button" class="seg-btn seg-y" data-s="y">✓ Kann</button>
            <button type="button" class="seg-btn seg-m" data-s="m">! Notfalls</button>
            <button type="button" class="seg-btn seg-n" data-s="n">✕ Kann nicht</button>
            <button type="button" class="seg-btn seg-o" data-s="">offen</button>
          </div>
          <label for="dlgNote">Notiz, z. B. Uhrzeit (freiwillig)</label>
          <input id="dlgNote" maxlength="80" placeholder="z. B. erst ab 18 Uhr" autocomplete="off">
          <div class="note-chips">
            ${['nur vormittags', 'nur nachmittags', 'ab 17 Uhr', 'ab 18 Uhr', 'bis 19 Uhr', 'bis 20 Uhr', 'noch unsicher'].map((t) => `<button type="button" class="chip" data-note="${t}">${t}</button>`).join('')}
          </div>
          <div class="dlg-actions">
            <button type="button" class="btn btn-ghost" id="dlgCancel">Abbrechen</button>
            <button type="submit" class="btn btn-primary" id="dlgSave">Speichern</button>
          </div>
        </form>
      </dialog>`;

    document.getElementById('logout').onclick = () => { flush(true); LS.del('pp-session'); showLogin(); };
    document.querySelectorAll('.brush').forEach((b) => b.addEventListener('click', () => setBrush(b.dataset.brush)));
    document.getElementById('undo').onclick = undo;
    document.querySelectorAll('[data-wd]').forEach((b) => b.addEventListener('click', () => fillWeekday(+b.dataset.wd)));
    document.getElementById('fillRest').onclick = fillRest;
    wireDays();
    wireDialog();
    setBrush(cal.brush);
    DAYS.forEach((d) => paintDay(d.iso));
    updateSummary();
    setSaveState();
  }

  const BRUSH_WORD = { y: 'Kann', m: 'Notfalls', n: 'Kann nicht' };
  const BRUSH_HINT = {
    y: 'Tippe auf jeden Tag, an dem du <strong>kannst</strong>.',
    m: 'Tippe auf Tage, an denen du eigentlich etwas vorhast, es aber <strong>im Notfall absagen</strong> könntest.',
    n: 'Tippe auf jeden Tag, an dem du <strong>nicht kannst</strong>.',
  };
  function setBrush(b) {
    cal.brush = b;
    document.querySelectorAll('.brush').forEach((el) => el.setAttribute('aria-checked', String(el.dataset.brush === b)));
    const hint = document.getElementById('hint');
    const lbl = document.getElementById('quickLabel');
    const rest = document.getElementById('fillRest');
    if (b === 't') {
      hint.innerHTML = 'Tippe auf einen Tag, um eine <strong>Uhrzeit oder Notiz</strong> einzutragen, z. B. „erst ab 18 Uhr“.';
      lbl.textContent = 'Zum schnellen Ausfüllen oben „Kann“ oder „Kann nicht“ wählen.';
      document.querySelector('.quick').classList.add('is-off');
    } else {
      const word = BRUSH_WORD[b];
      hint.innerHTML = `${BRUSH_HINT[b]} Nochmal tippen löscht. Lange drücken öffnet die Notiz.`;
      lbl.innerHTML = `Jeden dieser Wochentage auf <strong class="w-${b}">${word}</strong> setzen:`;
      rest.textContent = `Alle noch offenen Tage auf „${word}“ setzen`;
      document.querySelector('.quick').classList.remove('is-off');
    }
  }

  function wireDays() {
    let pressTimer = 0, longFired = false, startX = 0, startY = 0;
    document.querySelectorAll('.day').forEach((el) => {
      const iso = el.dataset.iso;
      el.addEventListener('pointerdown', (e) => {
        longFired = false; startX = e.clientX; startY = e.clientY;
        clearTimeout(pressTimer);
        pressTimer = setTimeout(() => { longFired = true; openDialog(iso); }, 480);
      });
      el.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) > 10) clearTimeout(pressTimer); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => el.addEventListener(t, () => clearTimeout(pressTimer)));
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      el.addEventListener('click', () => {
        if (longFired) { longFired = false; return; }
        if (cal.brush === 't') return openDialog(iso);
        const cur = cal.days[iso];
        let next;
        if (cur && cur.s === cal.brush) next = cur.t ? { t: cur.t } : null; // gleicher Pinsel → Status entfernen
        else next = { s: cal.brush, ...(cur && cur.t ? { t: cur.t } : {}) };
        change({ [iso]: next });
      });
    });
  }

  function change(map, quiet) {
    const prev = {};
    let n = 0;
    for (const [iso, val] of Object.entries(map)) {
      const before = cal.days[iso] || null;
      if (JSON.stringify(before) === JSON.stringify(val)) continue;
      prev[iso] = before;
      if (val) cal.days[iso] = val; else delete cal.days[iso];
      cal.pending[iso] = val;
      paintDay(iso);
      n++;
    }
    if (!n) { if (!quiet) toast('Da war schon alles so eingetragen.'); return 0; }
    cal.undo.push(prev);
    if (cal.undo.length > 30) cal.undo.shift();
    document.getElementById('undo').disabled = false;
    updateSummary();
    scheduleFlush();
    return n;
  }

  function undo() {
    const prev = cal.undo.pop();
    if (!prev) return;
    for (const [iso, val] of Object.entries(prev)) {
      if (val) cal.days[iso] = val; else delete cal.days[iso];
      cal.pending[iso] = val;
      paintDay(iso);
    }
    document.getElementById('undo').disabled = !cal.undo.length;
    updateSummary();
    scheduleFlush();
    toast('Rückgängig gemacht');
  }

  function fillWeekday(wd) {
    if (cal.brush === 't') return;
    const map = {};
    DAYS.filter((d) => d.wd === wd).forEach((d) => {
      const cur = cal.days[d.iso];
      map[d.iso] = { s: cal.brush, ...(cur && cur.t ? { t: cur.t } : {}) };
    });
    const n = change(map);
    if (n) toast(`Alle ${WD_PLURAL[wd]}: ${BRUSH_WORD[cal.brush]} (${n} Tage)`);
  }

  function fillRest() {
    if (cal.brush === 't') return;
    const map = {};
    DAYS.forEach((d) => {
      const cur = cal.days[d.iso];
      if (!cur || !cur.s) map[d.iso] = { s: cal.brush, ...(cur && cur.t ? { t: cur.t } : {}) };
    });
    const n = change(map);
    if (n) toast(`${n} offene Tage auf „${BRUSH_WORD[cal.brush]}“ gesetzt`);
  }

  function paintDay(iso) {
    const el = document.querySelector(`.day[data-iso="${iso}"]`);
    if (!el) return;
    const v = cal.days[iso];
    el.classList.toggle('is-y', !!v && v.s === 'y');
    el.classList.toggle('is-n', !!v && v.s === 'n');
    el.classList.toggle('is-m', !!v && v.s === 'm');
    el.classList.toggle('has-note', !!v && !!v.t);
    el.querySelector('.state').textContent = v ? ({ y: '✓', m: '!', n: '✕' }[v.s] || '') : '';
    el.querySelector('.note').textContent = v && v.t ? v.t : '';
    const d = DAY_BY_ISO[iso];
    el.setAttribute('aria-label', `${dayLong(d)}: ${v && v.s ? STATUS_WORD[v.s] : 'noch offen'}${v && v.t ? ', ' + v.t : ''}`);
  }

  function updateSummary() {
    const filled = DAYS.filter((d) => cal.days[d.iso] && cal.days[d.iso].s).length;
    const total = DAYS.length;
    document.getElementById('progressFill').style.width = (filled / total * 100) + '%';
    MONTHS.forEach((mo) => {
      const f = mo.days.filter((d) => cal.days[d.iso] && cal.days[d.iso].s).length;
      const el = document.querySelector(`[data-month="${mo.y}-${mo.m}"]`);
      el.textContent = f === mo.days.length ? 'fertig' : `${f} von ${mo.days.length}`;
      el.classList.toggle('is-done', f === mo.days.length);
    });
    const done = document.getElementById('done');
    const open = total - filled;
    if (open === 0) {
      done.innerHTML = `<h2>Fertig, danke!</h2><p>Alle ${total} Tage sind eingetragen und gespeichert. Du kannst jederzeit über denselben Link zurückkommen und etwas ändern.</p>`;
    } else {
      done.innerHTML = `<h2>Noch ${open} ${open === 1 ? 'Tag' : 'Tage'} offen</h2><p>Jede Änderung wird sofort gespeichert. Du kannst jederzeit über denselben Link zurückkommen.</p><button type="button" class="btn btn-soft" id="jumpOpen">Zum ersten offenen Tag</button>`;
      document.getElementById('jumpOpen').onclick = () => {
        const first = DAYS.find((d) => !(cal.days[d.iso] && cal.days[d.iso].s));
        const el = document.querySelector(`.day[data-iso="${first.iso}"]`);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400);
      };
    }
  }

  // ---------- Speichern ----------
  function scheduleFlush() {
    setSaveState();
    clearTimeout(cal.flushTimer);
    cal.flushTimer = setTimeout(() => flush(), 700);
  }
  async function flush(keepalive) {
    if (!cal) return;
    clearTimeout(cal.flushTimer);
    const keys = Object.keys(cal.pending);
    // Beim Schließen der Seite sofort senden, auch wenn gerade noch gespeichert wird
    if (!keys.length || (cal.saving && !keepalive)) return;
    const batch = cal.pending; cal.pending = {};
    const body = { name: cal.session.name, u: Date.now() };
    for (const k of keys) body['d/' + k] = batch[k];
    cal.saving = true; setSaveState();
    try {
      await cal.store.patch(cal.session.id, body, keepalive);
      cal.failed = false;
    } catch {
      cal.pending = { ...batch, ...cal.pending };
      cal.failed = true;
      cal.flushTimer = setTimeout(() => flush(), 5000);
    }
    cal.saving = false;
    setSaveState();
    if (Object.keys(cal.pending).length && !cal.failed) scheduleFlush();
  }
  function setSaveState() {
    const el = document.getElementById('saveState');
    if (!el) return;
    const pending = Object.keys(cal.pending).length;
    el.className = 'save-state';
    if (cal.failed) { el.textContent = 'Nicht gespeichert – neuer Versuch …'; el.classList.add('is-err'); }
    else if (cal.saving || pending) { el.textContent = 'Speichert …'; }
    else { el.textContent = 'Gespeichert'; el.classList.add('is-ok'); }
  }
  window.addEventListener('pagehide', () => flush(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });

  // ---------- Tages-Dialog ----------
  let dlgIso = null, dlgS = '';
  function wireDialog() {
    const dlg = document.getElementById('dayDialog');
    const note = document.getElementById('dlgNote');
    dlg.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { dlgS = b.dataset.s; markSeg(); }));
    dlg.querySelectorAll('[data-note]').forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.note;
      note.value = note.value.trim() ? `${note.value.trim()}, ${t}` : t;
      if (!dlgS && t !== 'noch unsicher') { dlgS = 'y'; markSeg(); }
    }));
    document.getElementById('dlgCancel').onclick = () => dlg.close();
    document.getElementById('dayForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const t = note.value.trim().slice(0, 80);
      const val = dlgS || t ? { ...(dlgS ? { s: dlgS } : {}), ...(t ? { t } : {}) } : null;
      change({ [dlgIso]: val }, true);
      dlg.close();
    });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }
  function markSeg() {
    document.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.s === dlgS)));
  }
  function openDialog(iso) {
    const dlg = document.getElementById('dayDialog');
    const v = cal.days[iso] || {};
    dlgIso = iso; dlgS = v.s || '';
    document.getElementById('dlgTitle').textContent = dayLong(DAY_BY_ISO[iso]) + (DAY_BY_ISO[iso].hol ? ` · ${DAY_BY_ISO[iso].hol}` : '');
    document.getElementById('dlgNote').value = v.t || '';
    markSeg();
    if (dlg.open) dlg.close();
    dlg.showModal();
  }

  // =========================================================
  //  Leitung
  // =========================================================
  let adminTimer = 0;
  const leadStore = () => makeStore((LS.get('pp-lead') || {}).listKey);
  const lead = { plans: {} };

  function showAdminLogin() {
    document.title = 'Spielleitung · Probenplanung';
    $app.innerHTML = `
      <main class="login">
        <div class="login-card">
          <p class="eyebrow">Spielleitung</p>
          <h1>Probenpläne</h1>
          <p class="lead">Nur für die Leitung: Probenpläne erstellen und sehen, wer wann kann.</p>
          ${testBanner()}
          <form id="adminForm" novalidate>
            <label for="apin">Leitungs-PIN</label>
            <input id="apin" type="password" autocomplete="current-password" autocapitalize="characters" required>
            <p class="form-error" id="aErr" hidden></p>
            <button class="btn btn-primary" type="submit">Anmelden</button>
          </form>
        </div>
        <a class="quiet-link" href="#">Zurück zum Eintragen</a>
      </main>`;
    const form = document.getElementById('adminForm');
    const err = document.getElementById('aErr');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = normCode(form.apin.value);
      if ((await sha256('pp-admin:' + pin)) !== CFG.ADMIN_CHECK) { err.textContent = 'Die PIN stimmt nicht.'; err.hidden = false; return; }
      LS.set('pp-lead', { listKey: (await sha256('pp-adminlist:' + pin)).slice(0, 24) });
      showAdminHome();
    });
  }

  // ---------- Monatsauswahl ----------
  function monthChoices(extra = []) {
    const list = [];
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 2);
    for (let i = 0; i < 27; i++) { list.push([d.getFullYear(), d.getMonth() + 1]); d.setMonth(d.getMonth() + 1); }
    extra.forEach((x) => { if (!list.some((l) => l[0] === x[0] && l[1] === x[1])) list.push(x); });
    return list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  const ym = ([y, m]) => `${y}-${pad(m)}`;
  const monthSelect = (id, selected, choices) => `<select id="${id}">${choices.map((c) => `<option value="${ym(c)}"${selected && ym(c) === ym(selected) ? ' selected' : ''}>${monthName(c)}</option>`).join('')}</select>`;
  function monthsBetween(fromVal, toVal) {
    let [y, m] = fromVal.split('-').map(Number);
    const [ty, tm] = toVal.split('-').map(Number);
    const out = [];
    while ((y < ty || (y === ty && m <= tm)) && out.length < 13) { out.push([y, m]); m++; if (m > 12) { m = 1; y++; } }
    return out;
  }

  // ---------- Nachricht für die Gruppe ----------
  function groupMessage(p) {
    const link = location.origin + location.pathname;
    return `Hallo zusammen! 🎭
Bitte tragt ein, an welchen Tagen ihr zur Probe kommen könnt (${monthRange(p.months)}):

${link}

Code: ${p.code}
Dann euren Vor- und Nachnamen eingeben.

So geht's schnell:
- Oben „Kann“ oder „Kann nicht“ wählen und die Tage antippen
- Unter „Schnell ausfüllen“ z. B. alle Dienstage auf einmal setzen
- Uhrzeit (z. B. „erst ab 18 Uhr“): Tag lange gedrückt halten
Alles wird automatisch gespeichert. Danke!`;
  }
  function copyText(text) {
    const done = () => toast('Kopiert – jetzt z. B. in WhatsApp einfügen');
    const fallback = () => {
      const dlg = document.getElementById('copyDialog');
      if (!dlg) return;
      const ta = dlg.querySelector('textarea');
      ta.value = text;
      dlg.showModal();
      ta.focus(); ta.select();
    };
    try { navigator.clipboard.writeText(text).then(done, fallback); } catch { fallback(); }
  }
  const copyDialogHtml = `
    <dialog id="copyDialog" class="sheet">
      <form method="dialog">
        <h3>Nachricht kopieren</h3>
        <p class="hint">Text markieren und kopieren:</p>
        <textarea readonly rows="10"></textarea>
        <div class="dlg-actions"><button class="btn btn-primary" type="submit">Schließen</button></div>
      </form>
    </dialog>`;

  // ---------- Übersicht aller Pläne ----------
  async function showAdminHome() {
    clearInterval(adminTimer);
    document.title = 'Spielleitung · Probenplanung';
    $app.innerHTML = `
      <header class="bar bar-admin">
        <div class="bar-inner">
          <div class="bar-top">
            <div class="who">
              <p class="eyebrow">Spielleitung</p>
              <p class="hello">Deine Probenpläne</p>
            </div>
            <div class="bar-actions">
              <button class="btn btn-ghost btn-sm" id="alogout" type="button">Abmelden</button>
            </div>
          </div>
        </div>
      </header>
      <main class="admin">
        ${testBanner()}
        <section id="plans"><p class="loading">Wird geladen …</p></section>
        <section id="newPlan"></section>
      </main>
      ${copyDialogHtml}`;
    document.getElementById('alogout').onclick = () => { LS.del('pp-lead'); location.hash = ''; };
    let plans;
    try { plans = (await leadStore().get('plans')) || {}; } catch {
      document.getElementById('plans').innerHTML = `<p class="empty">Keine Verbindung zum Speicher.</p><button class="btn btn-primary" id="retryHome" type="button">Nochmal versuchen</button>`;
      document.getElementById('retryHome').onclick = showAdminHome;
      return;
    }
    lead.plans = plans;
    const list = Object.entries(plans).map(([key, p]) => ({ key, ...p })).sort((a, b) => (b.created || 0) - (a.created || 0));
    const plansEl = document.getElementById('plans');
    plansEl.innerHTML = list.length ? `
      <ul class="plist">
        ${list.map((p) => `
          <li class="prow plan-card">
            <div class="prow-head">
              <div>
                <p class="pname">${esc(p.title)}</p>
                <p class="pmeta">${esc(monthRange(p.months))}</p>
                <p class="pmeta">Code <strong class="code">${esc(p.code)}</strong> · <span data-count="${esc(p.key)}">…</span></p>
              </div>
              <button class="btn btn-primary btn-sm" type="button" data-open="${esc(p.key)}">Auswertung öffnen</button>
            </div>
            <div class="plan-actions"><button class="btn btn-soft btn-sm" type="button" data-copy="${esc(p.key)}">Nachricht für die Gruppe kopieren</button></div>
          </li>`).join('')}
      </ul>` : `<div class="empty"><h2>Noch kein Probenplan</h2><p>Erstelle unten deinen ersten Plan.</p></div>`;
    plansEl.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => showAdmin({ key: b.dataset.open, ...plans[b.dataset.open] })));
    plansEl.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(groupMessage(plans[b.dataset.copy]))));
    renderNewPlan(!list.length);
    // Anzahl Personen je Plan nachladen
    list.forEach((p) => {
      makeStore(p.key).all().then((m) => {
        const el = document.querySelector(`[data-count="${p.key}"]`);
        if (!el) return;
        setPlan(p.title, p.months);
        const people = Object.values(m).filter((x) => x && x.name);
        const fertig = people.filter((x) => DAYS.every((d) => x.d && x.d[d.iso] && x.d[d.iso].s)).length;
        el.textContent = `${people.length} ${people.length === 1 ? 'Person' : 'Personen'}, ${fertig} fertig`;
      }).catch(() => {});
    });
  }

  const CODE_WORDS = ['BUEHNE', 'PROBE', 'VORHANG', 'APPLAUS', 'KULISSE', 'SZENE', 'PREMIERE', 'REQUISITE', 'KOSTUEM', 'SPOT'];
  const suggestCode = () => CODE_WORDS[Math.floor(Math.random() * CODE_WORDS.length)] + (10 + Math.floor(Math.random() * 90));

  function renderNewPlan(first) {
    const el = document.getElementById('newPlan');
    const choices = monthChoices(first ? CFG.MONTHS : []);
    const now = new Date();
    const defFrom = first ? CFG.MONTHS[0] : [now.getFullYear(), now.getMonth() + 1];
    const defTo = first ? CFG.MONTHS[CFG.MONTHS.length - 1] : (() => { const d = new Date(now.getFullYear(), now.getMonth() + 2, 1); return [d.getFullYear(), d.getMonth() + 1]; })();
    el.innerHTML = `
      <details class="card newplan"${first ? ' open' : ''}>
        <summary>+ Neuen Probenplan erstellen</summary>
        <form id="planForm" class="form-grid" novalidate>
          <label for="pTitle">Name des Plans</label>
          <input id="pTitle" maxlength="60" placeholder="z. B. Stückname" value="${first ? esc(CFG.TITLE) : ''}" autocomplete="off">
          <label for="pCode">Gruppencode für die Mitspieler</label>
          <div class="code-row">
            <input id="pCode" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="z. B. VORHANG24">
            <button type="button" class="btn btn-soft btn-sm" id="suggest">Vorschlag</button>
          </div>
          <p class="hint">Nur Buchstaben und Zahlen, mindestens 4 Zeichen.</p>
          <div class="month-row">
            <div><label for="pFrom">Von</label>${monthSelect('pFrom', defFrom, choices)}</div>
            <div><label for="pTo">Bis</label>${monthSelect('pTo', defTo, choices)}</div>
          </div>
          <p class="form-error" id="pErr" hidden></p>
          <button class="btn btn-primary" type="submit">Plan erstellen</button>
          <p class="hint">Du hast schon einen Plan von vorher? Gib einfach seinen bisherigen Gruppencode ein. Die Einträge bleiben erhalten.</p>
        </form>
      </details>`;
    document.getElementById('suggest').onclick = () => { document.getElementById('pCode').value = suggestCode(); };
    const form = document.getElementById('planForm');
    const err = document.getElementById('pErr');
    const showErr = (m) => { err.textContent = m; err.hidden = false; };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      const title = form.pTitle.value.trim().replace(/\s+/g, ' ').slice(0, 60);
      const code = normCode(form.pCode.value);
      const from = form.pFrom.value, to = form.pTo.value;
      if (!title) return showErr('Bitte gib dem Plan einen Namen.');
      if (!/^[A-Z0-9ÄÖÜ]{4,20}$/.test(code)) return showErr('Der Code braucht mindestens 4 Zeichen, nur Buchstaben und Zahlen.');
      if (from > to) return showErr('„Bis“ muss nach „Von“ liegen.');
      const months = monthsBetween(from, to);
      if (months.length > 12) return showErr('Bitte höchstens 12 Monate auswählen.');
      if ((await sha256('pp-admin:' + code)) === CFG.ADMIN_CHECK) return showErr('Nimm einen anderen Code als deine Leitungs-PIN.');
      const key = (await sha256('pp-data:' + code)).slice(0, 24);
      if (lead.plans[key]) return showErr(`Diesen Code hat schon dein Plan „${lead.plans[key].title}“.`);
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const store = makeStore(key);
        const existing = await store.get('meta');
        const meta = existing && existing.months ? existing : { title, months, created: Date.now() };
        if (!(existing && existing.months)) await store.put('meta', meta);
        await leadStore().put('plans/' + key, { code, title: meta.title, months: meta.months, created: meta.created || Date.now() });
        toast(existing && existing.months ? 'Bestehenden Plan übernommen' : 'Probenplan erstellt');
        showAdminHome();
      } catch {
        btn.disabled = false;
        showErr('Keine Verbindung zum Speicher. Versuch es nochmal.');
      }
    });
  }

  // ---------- Auswertung eines Plans ----------
  const adm = { tab: 'best', need: null, onlyAll: false, members: [], loadedAt: 0, confirmDel: null };

  async function showAdmin(plan) {
    clearInterval(adminTimer);
    Object.assign(adm, { plan, tab: 'best', need: null, known: null, members: [], loadedAt: 0, confirmDel: null, chartIso: null, confirmPlanDel: false });
    setPlan(plan.title, plan.months);
    document.title = `Auswertung · ${TITLE}`;
    adm.store = makeStore(plan.key);
    $app.innerHTML = `
      <header class="bar bar-admin">
        <div class="bar-inner">
          <div class="bar-top">
            <div class="who">
              <button type="button" class="backlink" id="back">← Alle Probenpläne</button>
              <p class="hello" id="planTitle">${esc(TITLE)}</p>
            </div>
            <div class="bar-actions">
              <span class="save-state" id="loadedAt"></span>
              <button class="btn btn-ghost btn-sm" id="reload" type="button">Aktualisieren</button>
            </div>
          </div>
          <nav class="tabs" role="tablist">
            <button type="button" role="tab" data-tab="best">Beste Tage</button>
            <button type="button" role="tab" data-tab="days">Alle Tage</button>
            <button type="button" role="tab" data-tab="table">Tabelle</button>
            <button type="button" role="tab" data-tab="people">Personen</button>
            <button type="button" role="tab" data-tab="settings">Einstellungen</button>
          </nav>
        </div>
      </header>
      <main class="admin">
        ${testBanner()}
        <section class="need" id="need"></section>
        <div id="adminBody"><p class="loading">Wird geladen …</p></div>
      </main>
      ${copyDialogHtml}`;
    document.getElementById('back').onclick = () => showAdminHome();
    document.getElementById('reload').onclick = () => loadAdmin(true);
    document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { adm.tab = b.dataset.tab; adm.confirmPlanDel = false; renderAdmin(); window.scrollTo(0, 0); }));
    await loadAdmin();
    adminTimer = setInterval(() => { if (document.visibilityState === 'visible' && adm.tab !== 'settings') loadAdmin(); }, 60000);
  }

  function renderSettings() {
    const p = adm.plan;
    const choices = monthChoices(p.months);
    return `
      <h2 class="sec">Einstellungen</h2>
      <form id="setForm" class="card form-grid" novalidate>
        <label for="sTitle">Name des Plans</label>
        <input id="sTitle" maxlength="60" value="${esc(p.title)}" autocomplete="off">
        <div class="month-row">
          <div><label for="sFrom">Von</label>${monthSelect('sFrom', p.months[0], choices)}</div>
          <div><label for="sTo">Bis</label>${monthSelect('sTo', p.months[p.months.length - 1], choices)}</div>
        </div>
        <p class="hint">Gruppencode: <strong class="code">${esc(p.code)}</strong>. Für einen anderen Code erstellst du einen neuen Plan.</p>
        <p class="form-error" id="sErr" hidden></p>
        <button class="btn btn-primary" type="submit">Speichern</button>
      </form>
      <section class="card form-grid">
        <h3>Nachricht für die Gruppe</h3>
        <textarea id="msgText" readonly rows="11">${esc(groupMessage(p))}</textarea>
        <button class="btn btn-soft" type="button" id="copyMsg">Nachricht kopieren</button>
      </section>
      <section class="card form-grid danger-zone">
        <h3>Plan löschen</h3>
        <p class="hint">Löscht den Plan mit allen Einträgen aller Mitspieler. Das lässt sich nicht rückgängig machen.</p>
        ${adm.confirmPlanDel
          ? `<div class="del-confirm"><button class="btn btn-danger" type="button" id="delPlanYes">Ja, endgültig löschen</button><button class="btn btn-ghost" type="button" id="delPlanNo">Abbrechen</button></div>`
          : `<button class="btn btn-ghost" type="button" id="delPlan">Plan löschen</button>`}
      </section>`;
  }

  function wireSettings() {
    const p = adm.plan;
    const form = document.getElementById('setForm');
    const err = document.getElementById('sErr');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      const title = form.sTitle.value.trim().replace(/\s+/g, ' ').slice(0, 60);
      const from = form.sFrom.value, to = form.sTo.value;
      if (!title) { err.textContent = 'Bitte gib dem Plan einen Namen.'; err.hidden = false; return; }
      if (from > to) { err.textContent = '„Bis“ muss nach „Von“ liegen.'; err.hidden = false; return; }
      const months = monthsBetween(from, to);
      if (months.length > 12) { err.textContent = 'Bitte höchstens 12 Monate auswählen.'; err.hidden = false; return; }
      const created = p.created || Date.now();
      try {
        await adm.store.put('meta', { title, months, created });
        await leadStore().put('plans/' + p.key, { code: p.code, title, months, created });
        Object.assign(p, { title, months, created });
        setPlan(title, months);
        document.getElementById('planTitle').textContent = title;
        document.title = `Auswertung · ${title}`;
        toast('Gespeichert');
        renderAdmin();
      } catch { err.textContent = 'Keine Verbindung zum Speicher. Versuch es nochmal.'; err.hidden = false; }
    });
    document.getElementById('copyMsg').onclick = () => copyText(groupMessage(p));
    const del = document.getElementById('delPlan');
    if (del) del.onclick = () => { adm.confirmPlanDel = true; renderAdmin(); };
    const no = document.getElementById('delPlanNo');
    if (no) no.onclick = () => { adm.confirmPlanDel = false; renderAdmin(); };
    const yes = document.getElementById('delPlanYes');
    if (yes) yes.onclick = async () => {
      yes.disabled = true;
      try {
        await adm.store.wipe();
        await leadStore().delPath('plans/' + p.key);
        toast('Plan gelöscht');
        showAdminHome();
      } catch { yes.disabled = false; toast('Konnte nicht löschen – keine Verbindung'); }
    };
  }

  async function loadAdmin(manual) {
    try {
      const all = await adm.store.all();
      adm.members = Object.entries(all)
        .filter(([, m]) => m && m.name)
        .map(([id, m]) => ({ id, name: m.name, u: m.u || 0, d: m.d || {} }))
        .sort((a, b) => a.name.localeCompare(b.name, 'de'));
      if (!adm.need) adm.need = new Set(adm.members.map((m) => m.id));
      else adm.members.forEach((m) => { if (!adm.known || !adm.known.has(m.id)) adm.need.add(m.id); });
      adm.known = new Set(adm.members.map((m) => m.id));
      adm.loadedAt = Date.now();
      if (adm.tab !== 'settings' || manual) renderAdmin();
      if (manual) toast('Aktualisiert');
    } catch {
      toast('Keine Verbindung zum Speicher');
      if (!adm.members.length) document.getElementById('adminBody').innerHTML = `<p class="empty">Die Daten konnten nicht geladen werden. Prüf die Internetverbindung und tippe auf „Aktualisieren“.</p>`;
    }
  }

  const st = (m, iso) => (m.d[iso] && m.d[iso].s) || '';
  const filledCount = (m) => DAYS.filter((d) => st(m, d.iso)).length;
  const timeAgo = (ts) => {
    if (!ts) return '–';
    const min = Math.round((Date.now() - ts) / 60000);
    if (min < 1) return 'gerade eben';
    if (min < 60) return `vor ${min} Min.`;
    const h = Math.round(min / 60);
    if (h < 24) return `vor ${h} Std.`;
    const d = new Date(ts);
    return `am ${d.getDate()}.${d.getMonth() + 1}.`;
  };

  function dayStats(d, people) {
    const yes = [], maybe = [], no = [], none = [];
    people.forEach((m) => {
      const v = m.d[d.iso];
      const entry = { name: m.name, t: v && v.t ? v.t : '' };
      if (v && v.s === 'y') yes.push(entry); else if (v && v.s === 'm') maybe.push(entry); else if (v && v.s === 'n') no.push(entry); else none.push(entry);
    });
    return { d, yes, maybe, no, none };
  }

  function renderAdmin() {
    document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === adm.tab)));
    const la = document.getElementById('loadedAt');
    if (la) la.textContent = adm.loadedAt ? `Stand ${new Date(adm.loadedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : '';
    const body = document.getElementById('adminBody');
    const needEl = document.getElementById('need');
    if (adm.tab === 'settings') { needEl.hidden = true; body.innerHTML = renderSettings(); wireSettings(); return; }
    if (!adm.members.length) {
      needEl.innerHTML = '';
      body.innerHTML = `<div class="empty"><h2>Noch keine Einträge</h2><p>Sobald jemand den Code eingibt und Tage antippt, erscheint er hier. Schick deiner Gruppe den Link und den Gruppencode.</p></div>`;
      return;
    }
    const people = adm.members.filter((m) => adm.need.has(m.id));
    // Auswahl „Wer muss dabei sein?“
    needEl.hidden = adm.tab === 'people';
    needEl.innerHTML = `
      <div class="need-head">
        <h2>Wer muss dabei sein?</h2>
        <div class="need-actions"><button type="button" class="btn btn-ghost btn-sm" id="needAll">Alle</button><button type="button" class="btn btn-ghost btn-sm" id="needNone">Keiner</button></div>
      </div>
      <p class="need-sub">Für eine Szenenprobe nur die Beteiligten antippen. ${people.length} von ${adm.members.length} ausgewählt.</p>
      <div class="people-chips">${adm.members.map((m) => `<button type="button" class="pchip" aria-pressed="${adm.need.has(m.id)}" data-pid="${esc(m.id)}">${esc(m.name)}</button>`).join('')}</div>`;
    needEl.querySelectorAll('[data-pid]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.pid;
      if (adm.need.has(id)) adm.need.delete(id); else adm.need.add(id);
      renderAdmin();
    }));
    document.getElementById('needAll').onclick = () => { adm.need = new Set(adm.members.map((m) => m.id)); renderAdmin(); };
    document.getElementById('needNone').onclick = () => { adm.need = new Set(); renderAdmin(); };

    if (adm.tab === 'best') body.innerHTML = renderBest(people);
    else if (adm.tab === 'days') body.innerHTML = renderDays(people);
    else if (adm.tab === 'table') body.innerHTML = renderTable(people);
    else body.innerHTML = renderPeople();

    body.querySelectorAll('[data-bar]').forEach((b) => b.addEventListener('click', () => {
      adm.chartIso = b.dataset.bar;
      body.querySelectorAll('[data-bar]').forEach((x) => x.classList.toggle('sel', x === b));
      document.getElementById('chartDetail').innerHTML = chartDetail(adm.chartIso, people);
    }));
    const only = document.getElementById('onlyAll');
    if (only) only.onchange = () => { adm.onlyAll = only.checked; renderAdmin(); };
    body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.del;
      if (adm.confirmDel !== id) { adm.confirmDel = id; renderAdmin(); return; }
      adm.confirmDel = null;
      try { await adm.store.remove(id); adm.need.delete(id); toast('Entfernt'); await loadAdmin(); } catch { toast('Konnte nicht entfernen – keine Verbindung'); }
    }));
    body.querySelectorAll('[data-keep]').forEach((b) => b.addEventListener('click', () => { adm.confirmDel = null; renderAdmin(); }));
  }

  const nameList = (arr, cls) => arr.map((e) => `<span class="nm ${cls}">${esc(e.name)}${e.t ? `<em>${esc(e.t)}</em>` : ''}</span>`).join('');

  function renderBest(people) {
    if (!people.length) return `<p class="empty">Wähle oben mindestens eine Person aus.</p>`;
    const stats = DAYS.map((d) => dayStats(d, people));
    const all = stats.filter((s) => s.yes.length === people.length);
    const withMaybe = stats.filter((s) => s.maybe.length > 0 && s.yes.length + s.maybe.length === people.length);
    const almost = people.length > 1 ? stats.filter((s) => s.yes.length + s.maybe.length === people.length - 1) : [];
    const missingTotal = adm.members.filter((m) => adm.need.has(m.id) && filledCount(m) < DAYS.length);
    const card = (s, kind) => `
      <article class="best-card ${kind}">
        <div class="best-date"><span class="bd-wd">${WD[s.d.wd]}</span><span class="bd-d">${s.d.d}.</span><span class="bd-m">${MONTH_NAMES[s.d.m - 1].slice(0, 3)}</span></div>
        <div class="best-info">
          ${s.d.hol ? `<p class="hol-tag">${esc(s.d.hol)}</p>` : ''}
          ${kind === 'all' ? `<p class="best-line">Alle ${people.length} können</p>` : ''}
          ${kind === 'maybe' ? `<p class="best-line">Alle können, aber notfalls: ${nameList(s.maybe, 'm')}</p>` : ''}
          ${kind === 'almost' ? `<p class="best-line">Es fehlt: ${nameList(s.no, 'n')}${nameList(s.none, 'o')}</p>${s.maybe.length ? `<p class="best-line">Notfalls: ${nameList(s.maybe, 'm')}</p>` : ''}` : ''}
          ${s.yes.some((e) => e.t) ? `<p class="best-notes">${s.yes.filter((e) => e.t).map((e) => `${esc(e.name.split(' ')[0])}: ${esc(e.t)}`).join(' · ')}</p>` : ''}
        </div>
      </article>`;
    return `
      ${renderChart(people)}
      ${missingTotal.length ? `<p class="notice">Noch nicht fertig ausgefüllt: ${missingTotal.map((m) => `<strong>${esc(m.name)}</strong> (${filledCount(m)}/${DAYS.length})`).join(', ')}. Offene Tage zählen hier nicht als „kann“.</p>` : ''}
      <h2 class="sec">${people.length === 1 ? 'Diese Person kann' : 'Alle Ausgewählten können'} <span class="count">${all.length} Tage</span></h2>
      ${all.length ? `<div class="best-grid">${all.map((s) => card(s, 'all')).join('')}</div>` : `<p class="empty">Bisher gibt es keinen Tag, an dem alle Ausgewählten können.</p>`}
      <h2 class="sec">Alle können, wenn jemand etwas absagt <span class="count">${withMaybe.length} Tage</span></h2>
      ${withMaybe.length ? `<div class="best-grid">${withMaybe.map((s) => card(s, 'maybe')).join('')}</div>` : `<p class="empty">Keine solchen Tage.</p>`}
      ${people.length > 1 ? `
        <h2 class="sec">Nur eine Person fehlt <span class="count">${almost.length} Tage</span></h2>
        ${almost.length ? `<div class="best-grid">${almost.map((s) => card(s, 'almost')).join('')}</div>` : `<p class="empty">Keine solchen Tage.</p>`}` : ''}`;
  }

  function chartDetail(iso, people) {
    if (!iso || !DAY_BY_ISO[iso]) return 'Tippe auf einen Balken, um zu sehen, wer an dem Tag kann.';
    const s = dayStats(DAY_BY_ISO[iso], people);
    return `<span><strong>${esc(dayLong(s.d))}</strong>${s.d.hol ? ` · ${esc(s.d.hol)}` : ''}: ${s.yes.length} von ${people.length} können${s.maybe.length ? `, ${s.maybe.length} notfalls` : ''}.</span>
      <span class="names">${nameList(s.yes, 'y')}${nameList(s.maybe, 'm')}${nameList(s.no, 'n')}${nameList(s.none, 'o')}</span>`;
  }

  function renderChart(people) {
    const n = people.length;
    return `
      <section class="card chart-card">
        <div class="chart-head">
          <h2 class="sec">Überblick</h2>
          <p class="legend"><span class="lg lg-y"></span>können <span class="lg lg-m"></span>notfalls <span class="lg lg-n"></span>können nicht <span class="lg lg-all"></span>alle können</p>
        </div>
        ${MONTHS.map((mo) => `
          <div class="chart-month">
            <p class="chart-label">${MONTH_NAMES[mo.m - 1]}</p>
            <div class="bars" style="grid-template-columns:repeat(${mo.days.length},minmax(0,1fr))">
              ${mo.days.map((d) => {
                const s = dayStats(d, people);
                const y = s.yes.length, no = s.no.length, mb = s.maybe.length;
                const all = n > 0 && y === n;
                return `<button type="button" class="barcol${all ? ' all' : ''}${d.wd > 4 ? ' we' : ''}${adm.chartIso === d.iso ? ' sel' : ''}" data-bar="${d.iso}" aria-label="${dayShort(d)}: ${y} von ${n} können">
                  <span class="stack"><span class="sn" style="height:${n ? (no / n * 100).toFixed(1) : 0}%"></span><span class="sm" style="height:${n ? (mb / n * 100).toFixed(1) : 0}%"></span><span class="sy" style="height:${n ? (y / n * 100).toFixed(1) : 0}%"></span></span>
                  <span class="blabel${d.wd === 0 || d.d === 1 ? ' show' : ''}">${d.d}</span>
                </button>`;
              }).join('')}
            </div>
          </div>`).join('')}
        <p class="chart-detail" id="chartDetail">${chartDetail(adm.chartIso, people)}</p>
      </section>`;
  }

  function renderDays(people) {
    if (!people.length) return `<p class="empty">Wähle oben mindestens eine Person aus.</p>`;
    return `
      <label class="toggle"><input type="checkbox" id="onlyAll" ${adm.onlyAll ? 'checked' : ''}> Nur Tage zeigen, an denen alle Ausgewählten können</label>
      ${MONTHS.map((mo) => {
        const rows = mo.days.map((d) => dayStats(d, people)).filter((s) => !adm.onlyAll || s.yes.length === people.length);
        return `<h2 class="sec">${mo.label}</h2>
          ${rows.length ? `<ol class="daylist">${rows.map((s) => {
            const pct = (n) => (n / people.length * 100).toFixed(1) + '%';
            const allOk = s.yes.length === people.length;
            return `<li class="drow${allOk ? ' all-ok' : ''}${s.d.wd > 4 ? ' we' : ''}">
              <div class="drow-date"><strong>${dayShort(s.d)}</strong>${s.d.hol ? `<span class="hol-tag">${esc(s.d.hol)}</span>` : ''}</div>
              <div class="drow-main">
                <div class="drow-bar" aria-hidden="true"><span class="b-y" style="width:${pct(s.yes.length)}"></span><span class="b-m" style="width:${pct(s.maybe.length)}"></span><span class="b-n" style="width:${pct(s.no.length)}"></span></div>
                <p class="drow-count">${allOk ? '<span class="pill pill-ok">Alle können</span>' : `<span class="pill">${s.yes.length} von ${people.length} können${s.maybe.length ? `, ${s.maybe.length} notfalls` : ''}</span>`}</p>
                <div class="names">${nameList(s.yes, 'y')}${nameList(s.maybe, 'm')}${nameList(s.no, 'n')}${nameList(s.none, 'o')}</div>
              </div>
            </li>`;
          }).join('')}</ol>` : `<p class="empty">Keine passenden Tage in diesem Monat.</p>`}`;
      }).join('')}
      <p class="legend"><span class="nm y">kann</span><span class="nm m">notfalls</span><span class="nm n">kann nicht</span><span class="nm o">noch keine Angabe</span></p>`;
  }

  function renderTable(people) {
    if (!people.length) return `<p class="empty">Wähle oben mindestens eine Person aus.</p>`;
    return MONTHS.map((mo) => `
      <h2 class="sec">${mo.label}</h2>
      <div class="table-wrap">
        <table class="matrix">
          <thead><tr><th class="mname" scope="col">Name</th>${mo.days.map((d) => `<th scope="col" class="${d.wd > 4 ? 'we' : ''}"><span>${WD[d.wd]}</span>${d.d}</th>`).join('')}</tr></thead>
          <tbody>
            ${people.map((m) => `<tr><th class="mname" scope="row">${esc(m.name)}</th>${mo.days.map((d) => {
              const v = m.d[d.iso];
              const s = v && v.s;
              const title = `${m.name}, ${dayShort(d)}: ${s ? STATUS_WORD[s] : 'keine Angabe'}${v && v.t ? ' – ' + v.t : ''}`;
              return `<td class="c-${s || 'o'}${v && v.t ? ' c-note' : ''}" title="${esc(title)}">${{ y: '✓', m: '!', n: '✕' }[s] || ''}</td>`;
            }).join('')}</tr>`).join('')}
            <tr class="sum"><th class="mname" scope="row">Können</th>${mo.days.map((d) => {
              const y = people.filter((m) => st(m, d.iso) === 'y').length;
              return `<td class="${y === people.length ? 'c-all' : ''}">${y}</td>`;
            }).join('')}</tr>
          </tbody>
        </table>
      </div>`).join('') + `<p class="legend">Kleiner Punkt in der Ecke = Notiz vorhanden (mit der Maus darüberfahren). Grün markiert: alle Ausgewählten können.</p>`;
  }

  function renderPeople() {
    return `
      <h2 class="sec">Mitspieler <span class="count">${adm.members.length}</span></h2>
      <ul class="plist">
        ${adm.members.map((m) => {
          const f = filledCount(m);
          const y = DAYS.filter((d) => st(m, d.iso) === 'y').length;
          const mb = DAYS.filter((d) => st(m, d.iso) === 'm').length;
          const notes = DAYS.filter((d) => m.d[d.iso] && m.d[d.iso].t);
          return `<li class="prow">
            <div class="prow-head">
              <div><p class="pname">${esc(m.name)}</p><p class="pmeta">${f === DAYS.length ? '<span class="pill pill-ok">fertig</span>' : `<span class="pill">${f} von ${DAYS.length} Tagen</span>`} · kann an ${y} Tagen${mb ? `, notfalls an ${mb}` : ''} · zuletzt ${timeAgo(m.u)}</p></div>
              ${adm.confirmDel === m.id
                ? `<div class="del-confirm"><button type="button" class="btn btn-danger btn-sm" data-del="${esc(m.id)}">Wirklich entfernen</button><button type="button" class="btn btn-ghost btn-sm" data-keep>Behalten</button></div>`
                : `<button type="button" class="btn btn-ghost btn-sm" data-del="${esc(m.id)}">Entfernen</button>`}
            </div>
            <div class="progress small" aria-hidden="true"><span style="width:${f / DAYS.length * 100}%"></span></div>
            ${notes.length ? `<p class="pnotes">${notes.map((d) => `<span>${dayShort(DAY_BY_ISO[d.iso])}: ${esc(m.d[d.iso].t)}</span>`).join('')}</p>` : ''}
          </li>`;
        }).join('')}
      </ul>
      <p class="legend">„Entfernen“ löscht alle Einträge dieser Person, z. B. bei doppelten oder falsch geschriebenen Namen.</p>`;
  }

  route();
})();
