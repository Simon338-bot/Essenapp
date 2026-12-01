/* =========================================================
   Probenplanung – Terminabfrage für die Theatergruppe
   Mitspieler: Code + Name eingeben, Tage antippen.
   Leitung (#leitung): Gruppencode + Leitungs-PIN → Auswertung.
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
  const MONTHS = CFG.MONTHS.map(([y, m]) => {
    const days = [];
    const n = new Date(y, m, 0).getDate();
    for (let d = 1; d <= n; d++) {
      const wd = (new Date(y, m - 1, d).getDay() + 6) % 7;
      days.push({ iso: `${y}-${pad(m)}-${pad(d)}`, y, m, d, wd, hol: HOLIDAYS[`${pad(m)}-${pad(d)}`] || '' });
    }
    return { y, m, label: `${MONTH_NAMES[m - 1]} ${y}`, days };
  });
  const DAYS = MONTHS.flatMap((mo) => mo.days);
  const DAY_BY_ISO = Object.fromEntries(DAYS.map((d) => [d.iso, d]));
  const now = new Date();
  const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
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
      };
    }
    const K = 'pp-local-db-' + key;
    const read = () => LS.get(K) || {};
    return {
      remote: false,
      all: async () => read(),
      one: async (id) => read()[id] || null,
      patch: async (id, obj) => {
        const db = read(); const m = db[id] || {};
        for (const [p, v] of Object.entries(obj)) applyPath(m, p.split('/'), v);
        db[id] = m; LS.set(K, db);
      },
      remove: async (id) => { const db = read(); delete db[id]; LS.set(K, db); },
    };
  }
  const testBanner = () => (CFG.DB_URL ? '' : `<p class="banner">Testmodus: Einträge bleiben nur auf diesem Gerät. Die gemeinsame Speicherung ist noch nicht verbunden.</p>`);

  // ---------- Routing ----------
  function route() {
    clearInterval(adminTimer);
    if (location.hash === '#leitung') {
      const s = LS.get('pp-admin');
      if (s && s.key) showAdmin(s.key); else showAdminLogin();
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
    document.title = `Probenplanung · ${CFG.TITLE}`;
    $app.innerHTML = `
      <main class="login">
        <div class="login-card">
          <p class="eyebrow">Probenplanung</p>
          <h1>${esc(CFG.TITLE)}</h1>
          <p class="lead">Trag für ${esc(MONTHS.map((m) => MONTH_NAMES[m.m - 1]).join(', ').replace(/, ([^,]*)$/, ' und $1'))} ein, wann du zur Probe kommen kannst. Das dauert ungefähr zwei Minuten.</p>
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
      if ((await sha256('pp-check:' + code)) !== CFG.GROUP_CHECK) return showErr('Dieser Code stimmt nicht. Schau nochmal in die Nachricht oder frag die Spielleitung.');
      const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'Einen Moment …';
      try {
        const key = (await sha256('pp-data:' + code)).slice(0, 24);
        const store = makeStore(key);
        const all = await store.all();
        const existing = Object.entries(all).find(([, m]) => m && normName(m.name) === normName(name));
        let id;
        if (existing) id = existing[0];
        else {
          id = newId();
          await store.patch(id, { name, u: Date.now() });
        }
        const session = { key, id, name: existing ? existing[1].name : name };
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
    cal = { session, store, days: {}, brush: 'y', undo: [], pending: {}, flushTimer: 0, saving: false, failed: false };
    $app.innerHTML = `<main class="loading"><p>Kalender wird geladen …</p></main>`;
    try {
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
              <p class="eyebrow">Probenplanung · ${esc(CFG.TITLE)}</p>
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
      const word = b === 'y' ? 'Kann' : 'Kann nicht';
      hint.innerHTML = `Tippe auf jeden Tag, an dem du <strong>${b === 'y' ? 'kannst' : 'nicht kannst'}</strong>. Nochmal tippen löscht. Lange drücken öffnet die Notiz.`;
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
    if (n) toast(`Alle ${WD_PLURAL[wd]}: ${cal.brush === 'y' ? 'Kann' : 'Kann nicht'} (${n} Tage)`);
  }

  function fillRest() {
    if (cal.brush === 't') return;
    const map = {};
    DAYS.forEach((d) => {
      const cur = cal.days[d.iso];
      if (!cur || !cur.s) map[d.iso] = { s: cal.brush, ...(cur && cur.t ? { t: cur.t } : {}) };
    });
    const n = change(map);
    if (n) toast(`${n} offene Tage auf „${cal.brush === 'y' ? 'Kann' : 'Kann nicht'}“ gesetzt`);
  }

  function paintDay(iso) {
    const el = document.querySelector(`.day[data-iso="${iso}"]`);
    if (!el) return;
    const v = cal.days[iso];
    el.classList.toggle('is-y', !!v && v.s === 'y');
    el.classList.toggle('is-n', !!v && v.s === 'n');
    el.classList.toggle('has-note', !!v && !!v.t);
    el.querySelector('.state').textContent = v && v.s === 'y' ? '✓' : v && v.s === 'n' ? '✕' : '';
    el.querySelector('.note').textContent = v && v.t ? v.t : '';
    const d = DAY_BY_ISO[iso];
    el.setAttribute('aria-label', `${dayLong(d)}: ${v && v.s === 'y' ? 'kann' : v && v.s === 'n' ? 'kann nicht' : 'noch offen'}${v && v.t ? ', ' + v.t : ''}`);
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
  function showAdminLogin() {
    document.title = `Leitung · ${CFG.TITLE}`;
    $app.innerHTML = `
      <main class="login">
        <div class="login-card">
          <p class="eyebrow">Spielleitung</p>
          <h1>Auswertung</h1>
          <p class="lead">Nur für die Leitung: Hier siehst du, wer an welchen Tagen kann.</p>
          ${testBanner()}
          <form id="adminForm" novalidate>
            <label for="acode">Gruppencode</label>
            <input id="acode" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
            <label for="apin">Leitungs-PIN</label>
            <input id="apin" type="password" autocomplete="current-password" autocapitalize="characters" required>
            <p class="form-error" id="aErr" hidden></p>
            <button class="btn btn-primary" type="submit">Auswertung öffnen</button>
          </form>
        </div>
        <a class="quiet-link" href="#">Zurück zum Eintragen</a>
      </main>`;
    const form = document.getElementById('adminForm');
    const err = document.getElementById('aErr');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = normCode(form.acode.value);
      const pin = normCode(form.apin.value);
      const ok = (await sha256('pp-check:' + code)) === CFG.GROUP_CHECK && (await sha256('pp-admin:' + pin)) === CFG.ADMIN_CHECK;
      if (!ok) { err.textContent = 'Gruppencode oder PIN stimmt nicht.'; err.hidden = false; return; }
      const key = (await sha256('pp-data:' + code)).slice(0, 24);
      LS.set('pp-admin', { key });
      showAdmin(key);
    });
  }

  const adm = { tab: 'best', need: null, onlyAll: false, members: [], loadedAt: 0, confirmDel: null };

  async function showAdmin(key) {
    document.title = `Leitung · ${CFG.TITLE}`;
    adm.store = makeStore(key);
    $app.innerHTML = `
      <header class="bar bar-admin">
        <div class="bar-inner">
          <div class="bar-top">
            <div class="who">
              <p class="eyebrow">Spielleitung · ${esc(CFG.TITLE)}</p>
              <p class="hello">Auswertung</p>
            </div>
            <div class="bar-actions">
              <span class="save-state" id="loadedAt"></span>
              <button class="btn btn-ghost btn-sm" id="reload" type="button">Aktualisieren</button>
              <button class="btn btn-ghost btn-sm" id="alogout" type="button">Abmelden</button>
            </div>
          </div>
          <nav class="tabs" role="tablist">
            <button type="button" role="tab" data-tab="best">Beste Tage</button>
            <button type="button" role="tab" data-tab="days">Alle Tage</button>
            <button type="button" role="tab" data-tab="table">Tabelle</button>
            <button type="button" role="tab" data-tab="people">Personen</button>
          </nav>
        </div>
      </header>
      <main class="admin">
        ${testBanner()}
        <section class="need" id="need"></section>
        <div id="adminBody"><p class="loading">Wird geladen …</p></div>
      </main>`;
    document.getElementById('reload').onclick = () => loadAdmin(true);
    document.getElementById('alogout').onclick = () => { LS.del('pp-admin'); clearInterval(adminTimer); location.hash = ''; };
    document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { adm.tab = b.dataset.tab; renderAdmin(); }));
    await loadAdmin();
    clearInterval(adminTimer);
    adminTimer = setInterval(() => { if (document.visibilityState === 'visible') loadAdmin(); }, 60000);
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
      renderAdmin();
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
    const yes = [], no = [], none = [];
    people.forEach((m) => {
      const v = m.d[d.iso];
      const entry = { name: m.name, t: v && v.t ? v.t : '' };
      if (v && v.s === 'y') yes.push(entry); else if (v && v.s === 'n') no.push(entry); else none.push(entry);
    });
    return { d, yes, no, none };
  }

  function renderAdmin() {
    document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === adm.tab)));
    const la = document.getElementById('loadedAt');
    if (la) la.textContent = adm.loadedAt ? `Stand ${new Date(adm.loadedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : '';
    const body = document.getElementById('adminBody');
    const needEl = document.getElementById('need');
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
    const almost = people.length > 1 ? stats.filter((s) => s.yes.length === people.length - 1) : [];
    const missingTotal = adm.members.filter((m) => adm.need.has(m.id) && filledCount(m) < DAYS.length);
    const card = (s, kind) => `
      <article class="best-card ${kind}">
        <div class="best-date"><span class="bd-wd">${WD[s.d.wd]}</span><span class="bd-d">${s.d.d}.</span><span class="bd-m">${MONTH_NAMES[s.d.m - 1].slice(0, 3)}</span></div>
        <div class="best-info">
          ${s.d.hol ? `<p class="hol-tag">${esc(s.d.hol)}</p>` : ''}
          ${kind === 'all' ? `<p class="best-line">Alle ${people.length} können</p>` : `<p class="best-line">Es fehlt: ${nameList([...s.no, ...s.none], s.no.length ? 'n' : 'o')}</p>`}
          ${s.yes.some((e) => e.t) ? `<p class="best-notes">${s.yes.filter((e) => e.t).map((e) => `${esc(e.name.split(' ')[0])}: ${esc(e.t)}`).join(' · ')}</p>` : ''}
        </div>
      </article>`;
    return `
      ${missingTotal.length ? `<p class="notice">Noch nicht fertig ausgefüllt: ${missingTotal.map((m) => `<strong>${esc(m.name)}</strong> (${filledCount(m)}/${DAYS.length})`).join(', ')}. Offene Tage zählen hier nicht als „kann“.</p>` : ''}
      <h2 class="sec">${people.length === 1 ? 'Diese Person kann' : 'Alle Ausgewählten können'} <span class="count">${all.length} Tage</span></h2>
      ${all.length ? `<div class="best-grid">${all.map((s) => card(s, 'all')).join('')}</div>` : `<p class="empty">Bisher gibt es keinen Tag, an dem alle Ausgewählten können.</p>`}
      ${people.length > 1 ? `
        <h2 class="sec">Nur eine Person fehlt <span class="count">${almost.length} Tage</span></h2>
        ${almost.length ? `<div class="best-grid">${almost.map((s) => card(s, 'almost')).join('')}</div>` : `<p class="empty">Keine solchen Tage.</p>`}` : ''}`;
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
                <div class="drow-bar" aria-hidden="true"><span class="b-y" style="width:${pct(s.yes.length)}"></span><span class="b-n" style="width:${pct(s.no.length)}"></span></div>
                <p class="drow-count">${allOk ? '<span class="pill pill-ok">Alle können</span>' : `<span class="pill">${s.yes.length} von ${people.length} können</span>`}</p>
                <div class="names">${nameList(s.yes, 'y')}${nameList(s.no, 'n')}${nameList(s.none, 'o')}</div>
              </div>
            </li>`;
          }).join('')}</ol>` : `<p class="empty">Keine passenden Tage in diesem Monat.</p>`}`;
      }).join('')}
      <p class="legend"><span class="nm y">kann</span><span class="nm n">kann nicht</span><span class="nm o">noch keine Angabe</span></p>`;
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
              const title = `${m.name}, ${dayShort(d)}: ${s === 'y' ? 'kann' : s === 'n' ? 'kann nicht' : 'keine Angabe'}${v && v.t ? ' – ' + v.t : ''}`;
              return `<td class="c-${s || 'o'}${v && v.t ? ' c-note' : ''}" title="${esc(title)}">${s === 'y' ? '✓' : s === 'n' ? '✕' : ''}</td>`;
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
          const notes = DAYS.filter((d) => m.d[d.iso] && m.d[d.iso].t);
          return `<li class="prow">
            <div class="prow-head">
              <div><p class="pname">${esc(m.name)}</p><p class="pmeta">${f === DAYS.length ? '<span class="pill pill-ok">fertig</span>' : `<span class="pill">${f} von ${DAYS.length} Tagen</span>`} · kann an ${y} Tagen · zuletzt ${timeAgo(m.u)}</p></div>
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
