/* app.js — everything you see on the page. The planning logic lives in planner.js. */
(function () {
  'use strict';
  const P = window.Planner;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const KEY = 'crunch-study-planner-v1'; // kept the same so saved data carries over
  const COLORS = ['#4f46e5', '#e11d48', '#d97706', '#7c3aed', '#059669', '#0284c7', '#ea580c', '#db2777'];
  const OLD_COLORS = ['#00e5ff', '#ff2a6d', '#f5ee30', '#b967ff', '#05ffa1', '#ff8c1a', '#4d7cff', '#ff5ce1', '#3b4cca', '#d9480f', '#2b8a3e', '#ae3ec9', '#0c8599', '#e67700', '#c2255c', '#5c940d'];
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const KINDS = {
    class: { label: 'Class', icon: '📚' }, work: { label: 'Work', icon: '💼' }, sports: { label: 'Sports', icon: '🏀' },
    club: { label: 'Club', icon: '🎭' }, personal: { label: 'Personal', icon: '🏠' }, other: { label: 'Other', icon: '✨' }
  };
  const uid = () => Math.random().toString(36).slice(2, 10);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const blank = () => ({
    classes: [], items: [], events: [], log: [], history: {}, focusCount: 0,
    settings: { hours: [2, 3, 3, 3, 3, 1, 2], skip: {}, window: { start: '15:00', end: '22:00' }, theme: 'dark', themeV: 2 },
    lastPlan: null, notice: null
  });

  // ---------- Save / load ----------
  let S = load();
  function migrate(s) {
    const b = blank();
    s = Object.assign(b, s, { settings: Object.assign(b.settings, s.settings || {}) });
    s.events = s.events || []; s.history = s.history || {};
    s.settings.window = s.settings.window || { start: '15:00', end: '22:00' };
    s.classes.forEach((c, i) => { c.kind = c.kind || 'class'; if (OLD_COLORS.includes(c.color)) c.color = COLORS[i % COLORS.length]; });
    if (!s.settings.themeV) { s.settings.theme = 'dark'; s.settings.themeV = 2; } // dark mode is the new default
    return s;
  }
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return migrate(JSON.parse(raw)); } catch (e) { /* ignore */ }
    return blank();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }

  const today = P.todayKey();
  let plan = null;
  const cls = id => S.classes.find(c => c.id === id) || { name: '?', color: '#888', kind: 'other' };
  const task = id => (plan && plan.tasks.find(t => t.id === id)) || S.items.find(i => i.id === id);
  const kindIcon = c => (KINDS[c.kind] || KINDS.other).icon;
  const fmtDate = (k, opts) => P.fromKey(k).toLocaleDateString(undefined, opts || { weekday: 'short', month: 'short', day: 'numeric' });
  const relDay = k => { const d = P.diffDays(today, k); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : d > 0 ? `in ${d} days` : `${-d} days ago`; };
  const timeRange = o => (o.allDay ? 'All day' : P.fmtTime(P.toMin(o.start)) + '–' + P.fmtTime(P.toMin(o.end)));
  const loggedOn = k => S.log.filter(l => l.date === k).reduce((s, l) => s + l.hours, 0);

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2800);
  }
  function addClass(name, kind) {
    name = name.trim();
    const existing = S.classes.find(c => c.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
    const c = { id: uid(), name, kind: kind || 'class', color: COLORS[S.classes.length % COLORS.length] };
    S.classes.push(c);
    return c;
  }
  function logHours(id, h) {
    S.log.push({ id: uid(), itemId: id, date: today, hours: P.round(h) });
  }

  // ---------- Missed sessions: compare the last saved plan with what you checked off ----------
  (function checkMissed() {
    const missed = P.findMissed(S.lastPlan, S.log, today);
    if (missed.length) {
      const tasks = P.tasksOf(S);
      const hours = P.round(missed.reduce((s, m) => s + m.hours, 0));
      const names = [...new Set(missed.map(m => (tasks.find(t => t.id === m.itemId) || {}).title).filter(Boolean))];
      S.notice = { hours, names, since: S.lastPlan.date };
    }
  })();

  // ---------- Theme ----------
  function applyTheme() {
    const light = S.settings.theme !== 'dark';
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    $('#themeBtn').textContent = light ? '🌙 Dark mode' : '☀ Light mode';
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = light ? '#ffffff' : '#111318';
  }
  const toggleTheme = () => { S.settings.theme = S.settings.theme === 'dark' ? 'light' : 'dark'; applyTheme(); save(); };
  $('#themeBtn').onclick = toggleTheme;
  $('#themeBtn2').onclick = toggleTheme;
  applyTheme();

  // ---------- Tabs ----------
  function showTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
    render();
    window.scrollTo({ top: 0 });
  }
  $$('.tab').forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));
  document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) showTab(g.dataset.goto); });

  // ---------- Render ----------
  function render() {
    plan = P.buildPlan(S, today);
    // remember today's plan (with today's finished work added back) so tomorrow we can tell what was missed
    const snap = JSON.parse(JSON.stringify(plan.sessions));
    S.log.filter(l => l.date === today).forEach(l => { (snap[today] = snap[today] || {})[l.itemId] = P.round(((snap[today] || {})[l.itemId] || 0) + l.hours); });
    S.lastPlan = { date: today, sessions: snap };
    // keep a history of how much was planned each day, for the Stats page
    const plannedToday = Object.values(plan.sessions[today] || {}).reduce((a, b) => a + b, 0) + loggedOn(today);
    S.history[today] = Math.max(S.history[today] || 0, P.round(plannedToday));
    Object.keys(S.history).forEach(k => { if (P.diffDays(k, today) > 90) delete S.history[k]; });
    save();

    $('#warnBadge').hidden = !plan.warnings.length; $('#warnBadge').textContent = plan.warnings.length;
    renderPlan(); renderSelects(); renderClasses(); renderCalendar(); renderStats(); renderSettings();
  }

  // ======================= PLAN TAB =======================
  function renderPlan() {
    const has = S.items.length > 0 || S.events.length > 0;
    $('#emptyPlan').hidden = has; $('#planBody').hidden = !has;
    if (!has) return;

    const mb = $('#missedBanner');
    if (S.notice) {
      mb.hidden = false;
      mb.innerHTML = `<span class="ico">↻</span><div class="grow">You missed <b>${P.fmtH(S.notice.hours)}</b> of planned study since ${fmtDate(S.notice.since)}${S.notice.names.length ? ` (${esc(S.notice.names.slice(0, 3).join(', '))})` : ''}. No stress — the plan below has already spread that work over your next days.</div><button class="linkbtn" id="dismissMissed">Got it</button>`;
      $('#dismissMissed').onclick = () => { S.notice = null; render(); };
    } else mb.hidden = true;

    $('#warnings').innerHTML = plan.warnings.map(w =>
      `<div class="banner ${w.level}"><span class="ico">!</span><div class="grow">${esc(w.text)}</div>${w.kind === 'overdue' ? `<button class="linkbtn" data-markdone="${w.itemId}">Mark done</button>` : ''}</div>`).join('');

    renderToday(); renderTimeline(); renderWeeks(); renderDays();
    if (!$('#wiDate').value) { const dow = P.fromKey(today).getDay(); $('#wiDate').value = P.addDays(today, ((4 - dow + 7) % 7) || 7); }
  }

  function renderToday() {
    const todays = plan.sessions[today] || {};
    const logged = S.log.filter(l => l.date === today);
    const left = Object.values(todays).reduce((a, b) => a + b, 0);
    const done = logged.reduce((a, l) => a + l.hours, 0);
    const skipped = S.settings.skip[today];
    const info = plan.capacity[today] || {};
    const dueSoon = plan.tasks.filter(i => !i.done && !i.fromEvent && i.due >= today && P.diffDays(today, i.due) <= 2).sort((a, b) => (a.due < b.due ? -1 : 1));
    let h = `<div class="today-head"><h3>Today · ${fmtDate(today)}</h3><button class="linkbtn" id="skipToday">${skipped ? 'Undo skip' : "Can't study today"}</button></div>`;
    h += `<div class="big">${P.fmtH(P.round(left))}<span class="muted small"> left${done ? ` · ${P.fmtH(P.round(done))} done` : ''}</span></div>`;
    if (skipped) h += `<p class="muted small">Today is off. Today's work was moved to other days.</p>`;
    else if (info.reason === 'events') h += `<p class="muted small">Events take ${P.fmtH(info.busy)} of your study window today, so you have ${P.fmtH(info.cap)} instead of ${P.fmtH(info.base)}.</p>`;
    else if (info.reason === 'all-day event') h += `<p class="muted small">You have an all-day event today — no studying planned.</p>`;
    h += Object.keys(todays).map(id => sessionRow(id, todays[id], false)).join('');
    h += logged.map(l => sessionRow(l.itemId, l.hours, true, l)).join('');
    if (!Object.keys(todays).length && !logged.length && !skipped && info.reason !== 'all-day event') h += `<p class="muted small">Nothing planned today. Enjoy it 🎉</p>`;
    if (dueSoon.length) h += `<p class="small" style="margin-top:12px"><b>Due soon:</b> ${dueSoon.map(i => `${esc(cls(i.classId).name)} ${esc(i.title)} (${relDay(i.due).toLowerCase()})`).join(' · ')}</p>`;
    $('#todayCard').innerHTML = h;
    $('#skipToday').onclick = () => { if (S.settings.skip[today]) delete S.settings.skip[today]; else S.settings.skip[today] = true; render(); toast(S.settings.skip[today] ? 'Plan rebuilt without today' : 'Today is back in the plan'); };
  }

  function sessionRow(id, hours, done, logEntry) {
    const it = task(id); if (!it) return '';
    const c = cls(it.classId);
    const left = P.round(it.hours - (it.doneHours || 0));
    const label = it.fromEvent ? 'Prep for event' : (P.TYPES[it.type] || P.TYPES.other).label + ' due';
    return `<div class="session ${done ? 'done' : ''}">
      <input type="checkbox" ${done ? 'checked' : ''} data-${done ? 'unlog' : 'log'}="${id}" data-h="${hours}" ${logEntry ? `data-lid="${logEntry.id}"` : ''} aria-label="Mark done">
      <span class="dot" style="background:${c.color}"></span>
      <div class="what"><b>${esc(c.name)}</b> · ${esc(it.title)}${it.high ? ' <span class="star" title="High priority">★</span>' : ''}<div class="meta">${label} ${fmtDate(it.due)} (${relDay(it.due).toLowerCase()}) · ${P.fmtH(Math.max(0, left))} of work left</div></div>
      <span class="hrs">${hours}h</span>
      ${done ? '' : `<button class="focus-btn" data-focus="${id}" data-h="${hours}" title="Start a focus timer">▶</button>`}</div>`;
  }

  function renderTimeline() {
    const occs = (plan.occByDay[today] || []);
    const allDay = occs.filter(o => o.allDay);
    const timed = occs.filter(o => !o.allDay);
    const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
    // today's sessions start from "now" (rounded up to the next 15 min) if we're already inside the study window
    const startAt = Math.ceil(nowMin / 15) * 15;
    const slots = S.settings.skip[today] ? [] : P.timeSlots(S, today, plan.sessions[today] || {}, occs, startAt < P.toMin(S.settings.window.end) ? startAt : 0);
    const win = S.settings.window;
    $('#windowNote').textContent = `study window ${P.fmtTime(P.toMin(win.start))}–${P.fmtTime(P.toMin(win.end))}`;
    let lo = P.toMin(win.start), hi = P.toMin(win.end);
    timed.forEach(o => { lo = Math.min(lo, P.toMin(o.start)); hi = Math.max(hi, P.toMin(o.end)); });
    slots.forEach(s => { hi = Math.max(hi, s.end); });
    lo = Math.floor(lo / 60) * 60; hi = Math.min(24 * 60, Math.ceil(hi / 60) * 60);
    const PX = 46; const y = m => ((m - lo) / 60) * PX;
    let h = allDay.map(o => `<div class="tl-allday" style="--c:${cls(o.classId).color}">All day · ${esc(o.title)}</div>`).join('');
    h += `<div class="tl" style="height:${y(hi)}px">`;
    for (let m = lo; m <= hi; m += 60) h += `<div class="tl-hour" style="top:${y(m)}px"><span>${P.fmtTime(m)}</span></div>`;
    h += `<div class="tl-window" style="top:${y(P.toMin(win.start))}px;height:${y(P.toMin(win.end)) - y(P.toMin(win.start))}px"></div>`;
    timed.forEach(o => {
      const c = cls(o.classId);
      h += `<div class="tl-block ev" style="top:${y(P.toMin(o.start))}px;height:${Math.max(18, y(P.toMin(o.end)) - y(P.toMin(o.start)) - 2)}px;--c:${c.color}"><b>${esc(o.title)}</b><span>${timeRange(o)} · ${kindIcon(c)} ${esc(c.name)}</span></div>`;
    });
    slots.forEach(s => {
      const it = task(s.itemId); if (!it) return; const c = cls(it.classId);
      h += `<div class="tl-block st" style="top:${y(s.start)}px;height:${Math.max(18, y(s.end) - y(s.start) - 2)}px;--c:${c.color}"><b>Study · ${esc(it.title)}</b><span>${P.fmtTime(s.start)}–${P.fmtTime(s.end)} · ${esc(c.name)}</span></div>`;
    });
    if (nowMin >= lo && nowMin <= hi) h += `<div class="tl-now" style="top:${y(nowMin)}px"><span>now</span></div>`;
    h += '</div>';
    if (!timed.length && !slots.length && !allDay.length) h = '<p class="muted small">Nothing on the clock today.</p>';
    $('#timeline').innerHTML = h;
  }

  function renderWeeks() {
    const maxH = Math.max(1, ...plan.weeks.map(w => Math.max(w.capacity, w.planned)));
    $('#weekBars').innerHTML = plan.weeks.slice(0, 10).map(w => {
      const pct = Math.min(100, (w.planned / maxH) * 100);
      const capPct = Math.min(100, (w.capacity / maxH) * 100);
      return `<div class="wk ${w.level}" title="${w.due.length} due · ${w.eventHours}h of events in your study window">
        <span>${fmtDate(w.start, { month: 'short', day: 'numeric' })}${w.level === 'bad' ? ' <span class="flag">!</span>' : ''}</span>
        <div class="bar" style="background:linear-gradient(90deg,var(--track) ${capPct}%,var(--track-off) ${capPct}%)"><span style="width:${pct}%"></span></div>
        <span class="n">${w.planned}/${w.capacity}h</span></div>`;
    }).join('') || '<p class="muted small">No weeks to show.</p>';
  }

  function eventChip(o) {
    const c = cls(o.classId);
    return `<span class="chip ev" style="--c:${c.color}">${kindIcon(c)} ${o.allDay ? 'All day' : P.fmtTime(P.toMin(o.start)) + '–' + P.fmtTime(P.toMin(o.end))} · ${esc(o.title)}</span>`;
  }
  function renderDays() {
    const n = +$('#daysToShow').value;
    const evs = P.expandEvents(S.events, P.addDays(today, 1), P.addDays(today, n));
    let dl = '';
    for (let i = 1; i <= n; i++) {
      const k = P.addDays(today, i);
      const ss = plan.sessions[k] || {};
      const dues = plan.tasks.filter(it => it.due === k && !it.done && !it.fromEvent);
      const chips = dues.map(it => `<span class="chip due ${(P.TYPES[it.type] || {}).major || it.high ? 'major' : ''}">DUE · ${esc(cls(it.classId).name)} ${esc(it.title)}</span>`)
        .concat(evs.filter(o => o.date === k).map(eventChip))
        .concat(Object.keys(ss).map(id => { const it = task(id); if (!it) return ''; return `<span class="chip"><span class="dot" style="background:${cls(it.classId).color}"></span>${esc(cls(it.classId).name)} · ${esc(it.title)} <b>${ss[id]}h</b></span>`; }));
      const cap = plan.capacity[k];
      dl += `<div class="day"><div class="date"><b>${fmtDate(k, { weekday: 'short' })} ${fmtDate(k, { month: 'short', day: 'numeric' })}</b><span class="muted">${relDay(k)}</span></div>
        <div class="chips">${chips.join('') || `<span class="free">${S.settings.skip[k] ? 'Day off' : cap && cap.reason === 'all-day event' ? 'Busy all day' : 'Free'}</span>`}</div></div>`;
    }
    $('#dayList').innerHTML = dl;
  }
  $('#daysToShow').addEventListener('change', render);

  // check off / un-check sessions
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.log) { logHours(t.dataset.log, +t.dataset.h); render(); toast('Nice! Logged ' + P.fmtH(+t.dataset.h)); }
    else if (t.dataset.unlog) { S.log = S.log.filter(x => x.id !== t.dataset.lid); render(); }
  });
  function markDone(id, val) {
    if (String(id).startsWith('ev:')) { const ev = S.events.find(e => 'ev:' + e.id === id); if (ev) ev.done = val; }
    else { const it = S.items.find(i => i.id === id); if (it) it.done = val; }
  }
  document.addEventListener('click', e => {
    const m = e.target.closest('[data-markdone]');
    if (m) { markDone(m.dataset.markdone, true); render(); }
    const f = e.target.closest('[data-focus]');
    if (f) openFocus(f.dataset.focus, +f.dataset.h);
  });

  // ---------- What if…? ----------
  const LEVEL = { ok: 'OK', warn: 'busy', bad: 'overloaded' };
  let pendingWhatIf = null;
  $('#wiAllDay').addEventListener('change', () => { $('#wiStart').disabled = $('#wiEnd').disabled = $('#wiAllDay').checked; });
  $('#wiBtn').addEventListener('click', () => {
    const ev = { id: 'whatif', classId: null, title: $('#wiTitle').value.trim() || 'New event', date: $('#wiDate').value,
      start: $('#wiStart').value || '17:00', end: $('#wiEnd').value || '21:00', allDay: $('#wiAllDay').checked };
    if (!ev.date) { toast('Pick a day'); return; }
    if (ev.date < today) { toast('Pick a day from today on'); return; }
    if (!ev.allDay && P.toMin(ev.end) <= P.toMin(ev.start)) { toast('The end time has to be after the start'); return; }
    const S2 = JSON.parse(JSON.stringify(S)); S2.events.push(ev);
    const p2 = P.buildPlan(S2, today);
    const c1 = P.dayCapacity(S, ev.date), c2 = P.dayCapacity(S2, ev.date);
    const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
    const moved = P.round(sum(plan.sessions[ev.date]) - sum(p2.sessions[ev.date]));
    const w1 = plan.weeks.find(w => w.start === P.weekStart(ev.date)), w2 = p2.weeks.find(w => w.start === P.weekStart(ev.date));
    const oldTexts = new Set(plan.warnings.map(w => w.kind + (w.itemId || w.week)));
    const fresh = p2.warnings.filter(w => !oldTexts.has(w.kind + (w.itemId || w.week)) && w.kind !== 'overdue');
    const lines = [`Study time on ${fmtDate(ev.date)}: <b>${P.fmtH(c1.cap)} → ${P.fmtH(c2.cap)}</b>`];
    if (moved > 0) lines.push(`${P.fmtH(moved)} of studying moves to other days`);
    if (w1 && w2 && w1.level !== w2.level) lines.push(`Week of ${fmtDate(w1.start, { month: 'short', day: 'numeric' })} goes from <b>${LEVEL[w1.level]}</b> to <b>${LEVEL[w2.level]}</b>`);
    fresh.forEach(w => lines.push(esc(w.text)));
    const bad = fresh.some(w => w.level === 'bad');
    const worse = w1 && w2 && w2.level === 'bad' && w1.level !== 'bad';
    const verdict = bad ? ['bad', '⚠ This would cause problems'] : worse || fresh.length ? ['warn', '⚠ Doable, but it gets tight'] : ['ok', '✅ Go for it — your plan still fits'];
    pendingWhatIf = ev;
    $('#wiResult').innerHTML = `<div class="wi ${verdict[0]}"><b>${verdict[1]}</b><ul>${lines.map(l => `<li>${l}</li>`).join('')}</ul>
      <div class="row"><button class="btn small primary" id="wiKeep">Add it to my plan</button><button class="btn small" id="wiDrop">Never mind</button></div></div>`;
    $('#wiKeep').onclick = () => {
      let cat = S.classes.find(c => c.kind !== 'class') || addClass('Personal', 'personal');
      S.events.push(Object.assign({}, pendingWhatIf, { id: uid(), classId: cat.id }));
      $('#wiResult').innerHTML = ''; render(); toast(`Added "${pendingWhatIf.title}" to ${cat.name}`);
    };
    $('#wiDrop').onclick = () => { $('#wiResult').innerHTML = ''; };
  });

  // ======================= FOCUS TIMER =======================
  let F = null;
  const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  function openFocus(id, h) {
    const it = task(id); if (!it) return;
    F = { id, h, len: 25 * 60, left: 25 * 60, spent: 0, running: false, timer: null };
    $('#focusCat').textContent = cls(it.classId).name + ' · ' + (it.fromEvent ? 'event prep' : (P.TYPES[it.type] || P.TYPES.other).label);
    $('#focusTitle').textContent = it.title;
    $('#focus').hidden = false; drawFocus();
  }
  function drawFocus() {
    $('#focusTime').textContent = mmss(F.left);
    $('#focusBar').style.width = (100 * (1 - F.left / F.len)) + '%';
    $('#focusGo').textContent = F.running ? 'Pause' : F.spent ? 'Resume' : 'Start';
    $$('#focusLengths .btn').forEach(b => { b.disabled = F.spent > 0; b.classList.toggle('on', (b.dataset.len === 'full' ? F.h * 60 : +b.dataset.len) * 60 === F.len); });
    document.title = F.running ? `${mmss(F.left)} · ${$('#focusTitle').textContent}` : 'The Big Planner — Study Planner';
  }
  $('#focusLengths').addEventListener('click', e => {
    const b = e.target.closest('[data-len]'); if (!b || !F || F.spent) return;
    F.len = F.left = (b.dataset.len === 'full' ? Math.round(F.h * 60) : +b.dataset.len) * 60; drawFocus();
  });
  $('#focusGo').onclick = () => {
    F.running = !F.running;
    clearInterval(F.timer);
    if (F.running) {
      let lastTick = Date.now();
      F.timer = setInterval(() => {
        const now = Date.now(); const dt = Math.round((now - lastTick) / 1000); if (dt < 1) return; lastTick += dt * 1000;
        F.left = Math.max(0, F.left - dt); F.spent += dt; drawFocus();
        if (F.left <= 0) { beep(); finishFocus(); }
      }, 250);
    }
    drawFocus();
  };
  function finishFocus() {
    if (!F) return;
    clearInterval(F.timer);
    const mins = F.spent / 60;
    if (mins < 5) toast('Less than 5 minutes — nothing logged');
    else {
      const h = Math.max(0.25, Math.round((mins / 60) * 4) / 4);
      logHours(F.id, h); S.focusCount = (S.focusCount || 0) + 1;
      toast(`Focus session done — logged ${P.fmtH(h)} 💪`);
    }
    F = null; $('#focus').hidden = true; document.title = 'The Big Planner — Study Planner'; render();
  }
  $('#focusFinish').onclick = finishFocus;
  $('#focusCancel').onclick = () => {
    if (F && F.spent > 60 && !confirm('Stop without logging this time?')) return;
    if (F) clearInterval(F.timer);
    F = null; $('#focus').hidden = true; document.title = 'The Big Planner — Study Planner';
  };
  function beep() {
    try {
      const a = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25, 0.5].forEach(t => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination);
        g.gain.setValueAtTime(0.15, a.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + t + 0.2); o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.2); });
    } catch (e) { /* no sound available */ }
  }

  // ======================= CATEGORY PICKERS =======================
  function renderSelects() {
    const opts = (filter) => S.classes.filter(filter || (() => true)).map(c => `<option value="${c.id}">${kindIcon(c)} ${esc(c.name)}</option>`).join('');
    const set = (sel, html, fallback) => {
      const el = $(sel); const cur = el.value; el.innerHTML = html;
      // keep what the person picked; otherwise default to a real category instead of "+ New…"
      el.value = el.dataset.touched && [...el.options].some(o => o.value === cur) ? cur : fallback;
    };
    const classes = S.classes.filter(c => c.kind === 'class');
    set('#impClass', opts(c => c.kind === 'class') + '<option value="__new">+ New class…</option>', classes.length ? classes[classes.length - 1].id : '__new');
    set('#fClass', opts() + '<option value="__new">+ New category…</option>', S.classes.length ? S.classes[S.classes.length - 1].id : '__new');
    const nonClass = S.classes.filter(c => c.kind !== 'class');
    set('#icsCat', opts() + '<option value="__new">+ New category…</option>', nonClass.length ? nonClass[nonClass.length - 1].id : '__new');
    $('#impNewWrap').style.display = $('#impClass').value === '__new' ? '' : 'none';
    $('#icsNewWrap').style.display = $('#icsCat').value === '__new' ? '' : 'none';
    $$('.newcat').forEach(el => (el.style.display = $('#fClass').value === '__new' ? '' : 'none'));
  }
  ['#impClass', '#fClass', '#icsCat'].forEach(s => $(s).addEventListener('change', () => { $(s).dataset.touched = 1; }));
  $('#impClass').addEventListener('change', () => { $('#impNewWrap').style.display = $('#impClass').value === '__new' ? '' : 'none'; });
  $('#icsCat').addEventListener('change', () => { $('#icsCat').dataset.touched = 1; $('#icsNewWrap').style.display = $('#icsCat').value === '__new' ? '' : 'none'; });
  $('#fClass').addEventListener('change', () => { $$('.newcat').forEach(el => (el.style.display = $('#fClass').value === '__new' ? '' : 'none')); });
  $('#fType').innerHTML = Object.keys(P.TYPES).filter(t => t !== 'event').map(t => `<option value="${t}">${P.TYPES[t].label}</option>`).join('');
  $('#fType').value = 'assignment';
  $('#fType').addEventListener('change', () => { $('#fHours').value = P.TYPES[$('#fType').value].hours; });
  $('#fNewKind').innerHTML = Object.keys(KINDS).map(k => `<option value="${k}">${KINDS[k].icon} ${KINDS[k].label}</option>`).join('');

  // ======================= SYLLABUS IMPORT =======================
  let parsed = [];
  $('#parseBtn').addEventListener('click', () => {
    const text = $('#impText').value;
    if (!text.trim()) { toast('Paste some syllabus text first'); return; }
    parsed = P.parseSyllabus(text, { ref: today, termStart: $('#impTermStart').value || null });
    P.applyWeights(parsed, P.parseWeights(text));
    parsed.forEach(p => { if (p.due < today) { p.selected = false; p.past = true; } });
    renderPreview();
  });
  function renderPreview() {
    $('#previewCard').hidden = false;
    const picked = parsed.filter(p => p.selected).length;
    $('#previewTitle').textContent = parsed.length ? `Found ${parsed.length} dates · ${picked} look like deadlines` : 'No dates found';
    $('#previewBody').innerHTML = parsed.map((p, i) => `<tr class="${p.selected ? '' : 'off'}">
      <td><input type="checkbox" data-pi="${i}" data-f="selected" ${p.selected ? 'checked' : ''}></td>
      <td><input type="date" value="${p.due}" data-pi="${i}" data-f="due">${p.estimated ? '<span class="est" title="Estimated from Week N">≈</span>' : ''}${p.past ? '<div class="muted small">already past</div>' : ''}</td>
      <td><input type="text" value="${esc(p.title)}" data-pi="${i}" data-f="title"></td>
      <td><select data-pi="${i}" data-f="type">${Object.keys(P.TYPES).filter(t => t !== 'event').map(t => `<option value="${t}" ${t === p.type ? 'selected' : ''}>${P.TYPES[t].label}</option>`).join('')}</select></td>
      <td><input type="number" min="0.5" step="0.5" value="${p.hours}" data-pi="${i}" data-f="hours"></td>
      <td class="worth"><button class="starbtn ${p.priority === 'high' ? 'on' : ''}" data-pstar="${i}" title="High priority">★</button>${p.weight ? `<span>${p.weight}%</span>` : ''}</td>
      <td class="src hide-sm" title="${esc(p.source)}">${esc(p.source)}</td></tr>`).join('') ||
      '<tr><td colspan="7" class="muted">Try pasting the part of the syllabus with the course schedule.</td></tr>';
    $('#previewCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#previewBody').addEventListener('input', e => {
    const t = e.target; if (t.dataset.pi == null) return;
    const p = parsed[+t.dataset.pi]; const f = t.dataset.f;
    if (f === 'selected') { p.selected = t.checked; t.closest('tr').classList.toggle('off', !t.checked); }
    else if (f === 'hours') p.hours = Math.max(0.5, +t.value || 1);
    else if (f === 'type') { p.type = t.value; p.hours = P.TYPES[t.value].hours; t.closest('tr').querySelector('[data-f=hours]').value = p.hours; }
    else p[f] = t.value;
    $('#previewTitle').textContent = `Found ${parsed.length} dates · ${parsed.filter(x => x.selected).length} selected`;
  });
  $('#previewBody').addEventListener('click', e => {
    const b = e.target.closest('[data-pstar]'); if (!b) return;
    const p = parsed[+b.dataset.pstar]; p.priority = p.priority === 'high' ? '' : 'high'; b.classList.toggle('on', p.priority === 'high');
  });
  $('#selAll').onclick = () => { parsed.forEach(p => (p.selected = true)); renderPreview(); };
  $('#selNone').onclick = () => { parsed.forEach(p => (p.selected = false)); renderPreview(); };
  $('#addParsedBtn').addEventListener('click', () => {
    const chosen = parsed.filter(p => p.selected && p.due && p.title.trim());
    if (!chosen.length) { toast('Select at least one deadline'); return; }
    let c;
    if ($('#impClass').value === '__new') {
      const name = $('#impNewName').value.trim() || guessClassName($('#impText').value);
      if (!name) { toast('Give the class a name'); $('#impNewName').focus(); return; }
      c = addClass(name, 'class');
    } else c = cls($('#impClass').value);
    let added = 0;
    chosen.forEach(p => {
      if (S.items.some(i => i.classId === c.id && i.title === p.title && i.due === p.due)) return;
      S.items.push({ id: uid(), classId: c.id, title: p.title.trim(), type: p.type, due: p.due, hours: +p.hours, done: false, priority: p.priority || '', weight: p.weight || null });
      added++;
    });
    parsed = []; $('#previewCard').hidden = true; $('#impText').value = ''; $('#impNewName').value = '';
    toast(`Added ${added} deadlines to ${c.name}`);
    showTab('plan');
  });
  function guessClassName(text) {
    const m = /\b([A-Z]{2,5})\s?-?(\d{2,4}[A-Z]?)\b/.exec(text);
    return m ? m[1] + ' ' + m[2] : '';
  }
  $('#impText').addEventListener('blur', () => {
    if ($('#impClass').value === '__new' && !$('#impNewName').value) $('#impNewName').value = guessClassName($('#impText').value);
  });

  // ---------- Sample syllabi (dates are generated around today so the demo always looks real) ----------
  function sample(which) {
    const c = P.addDays(P.weekStart(today), 14);   // the crunch week, two weeks out
    const term = P.addDays(c, -42);                // first day of class
    const d = n => P.fromKey(P.addDays(c, n));
    const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
    const ML = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const num = n => { const x = d(n); return (x.getMonth() + 1) + '/' + x.getDate(); };
    const numY = n => num(n) + '/' + String(d(n).getFullYear()).slice(2);
    const abbr = n => { const x = d(n); return M[x.getMonth()] + '. ' + x.getDate(); };
    const long = n => { const x = d(n); return ML[x.getMonth()] + ' ' + x.getDate(); };
    const longY = n => long(n) + ', ' + d(n).getFullYear();
    const wkNum = n => WD[d(n).getDay()].slice(0, 3) + ' ' + num(n);
    const wkLong = n => WD[d(n).getDay()] + ', ' + long(n);
    const iso = n => P.addDays(c, n);
    const ord = x => x + (x % 10 === 1 && x !== 11 ? 'st' : x % 10 === 2 && x !== 12 ? 'nd' : x % 10 === 3 && x !== 13 ? 'rd' : 'th');
    const dayFirst = n => { const x = d(n); return ord(x.getDate()) + ' ' + ML[x.getMonth()]; };
    if (which === 'bio') return { name: 'BIO 201', term, text:
`BIO 201 – Cell & Molecular Biology
Instructor: Dr. R. Alvarez   |   Office hours: Tue/Thu 2–3pm, Sci 214

GRADING
Homework (4) 20%  ·  Quizzes 10%  ·  Lab reports 20%  ·  Midterm 20%  ·  Final 30%
Late work loses 10% per day. Read 1/2 of Ch. 2 before the first lab.

COURSE SCHEDULE
Week 1 | ${num(-42)} | Intro & cell theory
Week 2 | ${num(-35)} | Membranes (Reading: Ch. 3)
${wkNum(-33)}  HW 1 due
HW 2 assigned ${num(-26)}, due ${num(-19)}
Lab report 1 due ${abbr(-4)} by 11:59pm
Quiz 2 on ${long(1)}
${long(2)} — MIDTERM EXAM (Ch. 1–6)
Fall break – no class ${num(11)}
HW 3 due ${wkNum(9)}
Lab report 2 due ${abbr(18)}
Group project: proposal due ${dayFirst(22)}
Group project presentations ${num(38)} in class
Final Exam: ${longY(45)} at 8:00am, Sci 101` };
    return { name: 'HIST 110', term, text:
`HIST 110: The Modern World, 1750–Present
Prof. A. Okafor — Section 2 — MWF 10:00
Grading: Reading responses 15% · Quizzes 10% · Papers 40% · Midterm exam 20% · Participation 15%

Assignments & due dates (submit on Canvas)
- Reading response #1 ............ due ${numY(-2)}
- Map quiz: ${wkLong(0)}
- Primary source paper (4–5 pp.) — due ${iso(3)}
- Reading response #2 ............ due ${numY(4)}
- Week 10: Midterm exam (in class)
- Research paper outline due ${abbr(16)}
- Thanksgiving recess ${num(24)}–${num(26)}, no classes
- Final research paper (8–10 pp.) due ${long(40)}` };
  }
  $$('[data-sample]').forEach(b => b.addEventListener('click', () => {
    const s = sample(b.dataset.sample);
    $('#impText').value = s.text;
    $('#impTermStart').value = s.term;
    const existing = S.classes.find(c => c.name === s.name);
    $('#impClass').dataset.touched = 1;
    if (existing) $('#impClass').value = existing.id; else { $('#impClass').value = '__new'; $('#impNewName').value = s.name; }
    $('#impNewWrap').style.display = $('#impClass').value === '__new' ? '' : 'none';
  }));

  function loadDemo() {
    if ((S.items.length || S.events.length) && !confirm('Replace your current plan with the demo?')) return;
    const theme = S.settings.theme;
    S = blank(); S.settings.theme = theme;
    ['bio', 'hist'].forEach(w => {
      const s = sample(w); const c = addClass(s.name, 'class');
      const items = P.applyWeights(P.parseSyllabus(s.text, { ref: today, termStart: s.term }), P.parseWeights(s.text));
      items.filter(p => p.selected && p.due >= today)
        .forEach(p => S.items.push({ id: uid(), classId: c.id, title: p.title, type: p.type, due: p.due, hours: p.hours, done: false, priority: p.priority || '', weight: p.weight || null }));
    });
    const job = addClass('Part-time job', 'work'), ball = addClass('Basketball', 'sports'), me = addClass('Personal', 'personal');
    const ev = (o) => S.events.push(Object.assign({ id: uid(), allDay: false, prep: 0 }, o));
    ev({ classId: job.id, title: 'Work shift', date: today, start: '17:00', end: '21:00', repeat: { days: [5], until: '' } });
    ev({ classId: job.id, title: 'Work shift', date: today, start: '11:00', end: '16:00', repeat: { days: [6], until: '' } });
    ev({ classId: ball.id, title: 'Practice', date: today, start: '16:00', end: '18:00', repeat: { days: [1, 3], until: '' } });
    const crunchThu = P.addDays(P.addDays(P.weekStart(today), 14), 3);
    ev({ classId: ball.id, title: 'Home game vs. Central', date: crunchThu, start: '18:30', end: '20:30' });
    ev({ classId: me.id, title: 'Job interview', date: P.addDays(today, 6), start: '10:00', end: '11:00', prep: 2, priority: 'high' });
    ev({ classId: me.id, title: "Sister's birthday dinner", date: P.addDays(today, 3), start: '18:00', end: '21:00' });
    S.settings.hours = [3, 3, 3, 3, 3, 2, 3];
    // a little made-up study history from the last 12 days, so the Stats page has something to show
    const pattern = [1.5, 2, 0, 2.5, 3, 1, 0, 2, 2.5, 1.5, 3, 2];
    const firstItems = S.items.slice().sort((x, y) => (x.due < y.due ? -1 : 1));
    pattern.forEach((h, i) => {
      const d = P.addDays(today, -(12 - i));
      S.history[d] = [2, 2.5, 2, 3, 3, 1.5, 2, 2.5, 3, 2, 3, 2.5][i];
      if (h) S.log.push({ id: uid(), itemId: firstItems[i % 4].id, date: d, hours: h });
    });
    S.focusCount = 7;
    toast('Demo loaded: 2 classes, a job, a sport and personal events'); showTab('plan');
  }
  $('#loadDemoBtn').onclick = loadDemo;
  $('#demoBtn2').onclick = loadDemo;

  // ======================= GOOGLE CALENDAR IMPORT =======================
  let icsEvents = [];
  $('#icsFile').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => {
      icsEvents = P.parseICS(t, { from: today, to: P.addDays(today, 120) }).map(x => Object.assign(x, { selected: true }));
      renderIcsPreview();
    });
  });
  function whenText(ev) {
    const t = ev.allDay ? 'All day' : P.fmtTime(P.toMin(ev.start)) + '–' + P.fmtTime(P.toMin(ev.end));
    return (ev.repeat ? P.describeRepeat(ev) + ' (from ' + fmtDate(ev.date) + ')' : fmtDate(ev.date)) + ' · ' + t;
  }
  function renderIcsPreview() {
    if (!icsEvents.length) { $('#icsPreview').innerHTML = '<p class="muted small">No upcoming events found in that file (it only brings in the next 4 months).</p>'; return; }
    $('#icsPreview').innerHTML = `<p class="small"><b>${icsEvents.length} upcoming events found.</b> Uncheck any you don't want.</p>
      <div class="ics-list">${icsEvents.map((ev, i) => `<label class="ics-row"><input type="checkbox" data-ics="${i}" ${ev.selected ? 'checked' : ''}> <b>${esc(ev.title)}</b> <span class="muted">${esc(whenText(ev))}</span></label>`).join('')}</div>
      <button class="btn primary" id="icsAdd">Add selected events</button>`;
    $('#icsAdd').onclick = () => {
      const pick = icsEvents.filter(e => e.selected);
      if (!pick.length) { toast('Nothing selected'); return; }
      const c = $('#icsCat').value === '__new' ? addClass($('#icsNewName').value.trim() || 'Google Calendar', 'other') : cls($('#icsCat').value);
      pick.forEach(e => S.events.push({ id: uid(), classId: c.id, title: e.title, date: e.date, start: e.start || '00:00', end: e.end || '23:59', allDay: e.allDay, repeat: e.repeat || null, prep: 0 }));
      icsEvents = []; $('#icsPreview').innerHTML = ''; $('#icsFile').value = '';
      toast(`Added ${pick.length} events — your plan now works around them`); showTab('plan');
    };
  }
  $('#icsPreview').addEventListener('change', e => { const i = e.target.dataset.ics; if (i != null) icsEvents[+i].selected = e.target.checked; });

  // ======================= CATEGORIES TAB =======================
  let mode = 'deadline';
  function setMode(m) {
    mode = m;
    $('#itemForm').dataset.mode = m;
    $$('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
    $('#addBtn').textContent = m === 'event' ? 'Add event' : 'Add deadline';
    $('#fTitle').placeholder = m === 'event' ? 'e.g. Work shift, Practice, Dentist' : 'e.g. Problem set 4';
    $('#modeHelp').innerHTML = m === 'event'
      ? 'An <b>event</b> happens at a set time — a work shift, practice, a game, an appointment. It takes time away from studying that day, so the planner works around it. Add prep hours if you need to get ready for it (like an interview).'
      : 'A <b>deadline</b> is something you need to prepare for — a test, a paper, an application. The planner schedules prep time before it.';
  }
  $$('.seg-btn').forEach(b => b.addEventListener('click', e => { e.preventDefault(); setMode(b.dataset.mode); }));
  $('#eDays').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(d => `<button type="button" class="day-btn" data-dow="${d}">${DOW[d].slice(0, 2)}</button>`).join('');
  $('#eDays').addEventListener('click', e => { const b = e.target.closest('.day-btn'); if (b) b.classList.toggle('on'); });
  $('#eAllDay').addEventListener('change', () => { $('#eStart').disabled = $('#eEnd').disabled = $('#eAllDay').checked; });
  $('#fDue').value = P.addDays(today, 7);
  $('#eDate').value = today;
  setMode('deadline');

  $('#itemForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = $('#fTitle').value.trim();
    if (!title) { toast('Give it a name'); return; }
    let c;
    if ($('#fClass').value === '__new') {
      const n = $('#fNewName').value.trim(); if (!n) { toast('Name the new category'); $('#fNewName').focus(); return; }
      c = addClass(n, $('#fNewKind').value);
    } else c = cls($('#fClass').value);
    const high = $('#fHigh').checked ? 'high' : '';
    if (mode === 'deadline') {
      if (!$('#fDue').value) { toast('Pick a due date'); return; }
      S.items.push({ id: uid(), classId: c.id, title, type: $('#fType').value, due: $('#fDue').value, hours: +$('#fHours').value || 1, done: false, priority: high });
      toast('Deadline added');
    } else {
      const allDay = $('#eAllDay').checked;
      if (!$('#eDate').value) { toast('Pick a date'); return; }
      if (!allDay && P.toMin($('#eEnd').value) <= P.toMin($('#eStart').value)) { toast('The end time has to be after the start'); return; }
      const days = $$('#eDays .day-btn.on').map(b => +b.dataset.dow);
      S.events.push({ id: uid(), classId: c.id, title, date: $('#eDate').value, start: $('#eStart').value, end: $('#eEnd').value, allDay,
        repeat: days.length ? { days, until: $('#eUntil').value || '' } : null, prep: days.length ? 0 : (+$('#ePrep').value || 0), priority: high });
      if (days.length && +$('#ePrep').value) toast('Event added (prep hours only work for one-time events)');
      else toast(days.length ? 'Repeating event added' : 'Event added');
      $$('#eDays .day-btn.on').forEach(b => b.classList.remove('on'));
      $('#ePrep').value = 0; $('#eUntil').value = '';
    }
    $('#fTitle').value = ''; $('#fNewName').value = ''; $('#fHigh').checked = false;
    render();
  });

  function renderClasses() {
    const evText = ev => (ev.repeat && ev.repeat.days && ev.repeat.days.length ? P.describeRepeat(ev) : fmtDate(ev.date) + ` <span class="muted">(${relDay(ev.date).toLowerCase()})</span>`) + ' · ' + (ev.allDay ? 'All day' : P.fmtTime(P.toMin(ev.start)) + '–' + P.fmtTime(P.toMin(ev.end)));
    $('#classList').innerHTML = S.classes.map(c => {
      const its = S.items.filter(i => i.classId === c.id).sort((a, b) => (a.due < b.due ? -1 : 1));
      const evs = S.events.filter(e => e.classId === c.id).sort((a, b) => (a.date < b.date ? -1 : 1));
      const k = KINDS[c.kind] || KINDS.other;
      return `<div class="card class-card"><div class="row between"><h3><span class="dot" style="background:${c.color}"></span>${esc(c.name)} <span class="pill">${k.icon} ${k.label}</span></h3>
        <div class="row"><button class="starbtn ${c.priority === 'high' ? 'on' : ''}" data-catstar="${c.id}" title="Make everything in this category high priority">★ ${c.priority === 'high' ? 'High priority' : 'Priority'}</button>
        <button class="linkbtn" data-delclass="${c.id}">Delete</button></div></div>
        ${its.length ? `<div class="sub">Deadlines</div><table class="items">${its.map(i => {
          const t = task(i.id) || i; const pct = Math.min(100, ((t.doneHours || 0) / i.hours) * 100);
          return `<tr class="${i.done ? 'done' : ''}"><td><input type="checkbox" data-itemdone="${i.id}" ${i.done ? 'checked' : ''} title="Finished"></td>
          <td><button class="starbtn ${i.priority === 'high' ? 'on' : ''}" data-itemstar="${i.id}" title="High priority">★</button> ${esc(i.title)} <span class="pill">${(P.TYPES[i.type] || P.TYPES.other).label}</span>${i.weight ? ` <span class="pill">${i.weight}% of grade</span>` : ''}</td>
          <td class="small">${fmtDate(i.due)}<div class="muted">${relDay(i.due)}</div></td>
          <td class="small"><span class="progress"><span style="width:${pct}%"></span></span> ${P.round(t.doneHours || 0)}/<input type="number" min="0.5" step="0.5" value="${i.hours}" data-itemhours="${i.id}" title="Estimated hours">h</td>
          <td><button class="linkbtn" data-delitem="${i.id}" aria-label="Delete">✕</button></td></tr>`;
        }).join('')}</table>` : ''}
        ${evs.length ? `<div class="sub">Events</div><table class="items">${evs.map(ev => `<tr class="${ev.done ? 'done' : ''}">
          <td>${ev.repeat && ev.repeat.days && ev.repeat.days.length ? '↻' : '•'}</td>
          <td><b>${esc(ev.title)}</b>${ev.prep ? ` <span class="pill">${ev.prep}h prep</span>` : ''}</td>
          <td class="small">${evText(ev)}</td>
          <td><button class="linkbtn" data-delevent="${ev.id}" aria-label="Delete">✕</button></td></tr>`).join('')}</table>` : ''}
        ${!its.length && !evs.length ? '<p class="muted small">Nothing here yet.</p>' : ''}</div>`;
    }).join('') || '<div class="card muted">No categories yet — import a syllabus or add something above.</div>';
  }
  $('#classList').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.itemdone) { markDone(t.dataset.itemdone, t.checked); render(); }
    if (t.dataset.itemhours) { const it = S.items.find(i => i.id === t.dataset.itemhours); it.hours = Math.max(0.5, +t.value || 1); render(); }
  });
  $('#classList').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.delitem) { S.items = S.items.filter(i => i.id !== t.dataset.delitem); render(); }
    if (t.dataset.delevent) { S.events = S.events.filter(i => i.id !== t.dataset.delevent); render(); toast('Event removed — plan updated'); }
    if (t.dataset.itemstar) { const it = S.items.find(i => i.id === t.dataset.itemstar); it.priority = it.priority === 'high' ? '' : 'high'; render(); }
    if (t.dataset.catstar) { const c = cls(t.dataset.catstar); c.priority = c.priority === 'high' ? '' : 'high'; render(); toast(c.priority ? `${c.name} is now high priority` : `${c.name} back to normal priority`); }
    if (t.dataset.delclass && confirm('Delete this category and everything in it?')) {
      S.items = S.items.filter(i => i.classId !== t.dataset.delclass);
      S.events = S.events.filter(i => i.classId !== t.dataset.delclass);
      S.classes = S.classes.filter(c => c.id !== t.dataset.delclass); render();
    }
  });

  // ======================= CALENDAR =======================
  let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1, 12); })();
  $('#calPrev').onclick = () => { calMonth.setMonth(calMonth.getMonth() - 1); renderCalendar(); };
  $('#calNext').onclick = () => { calMonth.setMonth(calMonth.getMonth() + 1); renderCalendar(); };
  function renderCalendar() {
    if (!plan) return;
    $('#calTitle').textContent = calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const start = P.weekStart(P.toKey(calMonth));
    const crunch = new Set(plan.weeks.filter(w => w.level === 'bad').map(w => w.start));
    const evs = P.expandEvents(S.events, start, P.addDays(start, 41));
    let h = '';
    for (let i = 0; i < 42; i++) {
      const k = P.addDays(start, i);
      if (i === 35 && P.fromKey(k).getMonth() !== calMonth.getMonth()) break;
      const inMonth = P.fromKey(k).getMonth() === calMonth.getMonth();
      const dues = plan.tasks.filter(it => it.due === k && !it.done && !it.fromEvent);
      const ss = plan.sessions[k] || {};
      h += `<div class="cal-cell ${inMonth ? '' : 'other'} ${k === today ? 'today' : ''} ${crunch.has(P.weekStart(k)) && inMonth ? 'crunch' : ''}">
        <div class="num">${P.fromKey(k).getDate()}</div>
        ${dues.map(it => `<div class="cal-ev due" title="${esc(cls(it.classId).name + ' ' + it.title)}">DUE ${esc(it.title)}</div>`).join('')}
        ${evs.filter(o => o.date === k).map(o => `<div class="cal-ev evt" style="--c:${cls(o.classId).color}" title="${esc(o.title + ' · ' + timeRange(o))}">${o.allDay ? '' : P.fmtTime(P.toMin(o.start)) + ' '}${esc(o.title)}</div>`).join('')}
        ${Object.keys(ss).map(id => { const it = task(id); if (!it) return ''; const c = cls(it.classId); return `<div class="cal-ev" style="background:${c.color}" title="${esc(c.name + ' – ' + it.title)}">${ss[id]}h ${esc(it.title)}</div>`; }).join('')}
      </div>`;
    }
    $('#calGrid').innerHTML = h;
    $('#calLegend').innerHTML = S.classes.map(c => `<span><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</span>`).join('') +
      '<span><span class="sw evt"></span>Event</span><span><span class="sw due"></span>Deadline</span><span><span class="sw crunch"></span>Crunch week</span>';
  }

  // ======================= STATS =======================
  function renderStats() {
    if (!plan || !$('#tab-stats').classList.contains('active')) return;
    const loggedDays = new Set(S.log.filter(l => l.hours > 0).map(l => l.date));
    let streak = 0; let k = loggedDays.has(today) ? today : P.addDays(today, -1);
    while (loggedDays.has(k)) { streak++; k = P.addDays(k, -1); }
    const wk = P.weekStart(today);
    const weekH = P.round(S.log.filter(l => l.date >= wk && l.date <= today).reduce((s, l) => s + l.hours, 0));
    const total = P.round(S.log.reduce((s, l) => s + l.hours, 0));
    const deadlines = plan.tasks.filter(t => !t.fromEvent);
    const doneCount = deadlines.filter(t => t.done || t.doneHours >= t.hours).length;
    const eventsThisWeek = P.expandEvents(S.events, wk, P.addDays(wk, 6)).length;
    const left = P.round(plan.tasks.filter(t => !t.done && t.due >= today).reduce((s, t) => s + Math.max(0, t.hours - t.doneHours), 0));
    const tile = (n, l, cls_) => `<div class="tile ${cls_ || ''}"><div class="n">${n}</div><div class="l">${l}</div></div>`;
    $('#statTiles').innerHTML = tile(`${streak}🔥`, 'day study streak', 'hot') + tile(weekH + 'h', 'studied this week') + tile(total + 'h', 'studied in total')
      + tile(`${doneCount}/${deadlines.length}`, 'deadlines finished') + tile(S.focusCount || 0, 'focus sessions') + tile(left + 'h', 'of work still to do')
      + tile(eventsThisWeek, 'events this week');

    // planned vs done, last 14 days
    const days = []; for (let i = 13; i >= 0; i--) days.push(P.addDays(today, -i));
    const rows = days.map(d => ({ d, p: S.history[d] || 0, x: P.round(loggedOn(d)) }));
    const max = Math.max(1, ...rows.map(r => Math.max(r.p, r.x)));
    $('#pvdChart').innerHTML = rows.map(r => `<div class="pvd-col" title="${fmtDate(r.d)}: planned ${r.p}h, done ${r.x}h">
      <div class="pvd-bars"><span class="planned" style="height:${(r.p / max) * 100}%"></span><span class="done" style="height:${(r.x / max) * 100}%"></span></div>
      <div class="pvd-l">${P.fromKey(r.d).toLocaleDateString(undefined, { weekday: 'narrow' })}<br>${P.fromKey(r.d).getDate()}</div></div>`).join('');

    // by category
    const byCat = S.classes.map(c => {
      const ids = new Set(plan.tasks.filter(t => t.classId === c.id).map(t => t.id));
      const done = P.round(S.log.filter(l => ids.has(l.itemId)).reduce((s, l) => s + l.hours, 0));
      const rem = P.round(plan.tasks.filter(t => t.classId === c.id && !t.done && t.due >= today).reduce((s, t) => s + Math.max(0, t.hours - t.doneHours), 0));
      return { c, done, rem };
    }).filter(r => r.done || r.rem);
    const cmax = Math.max(1, ...byCat.map(r => r.done + r.rem));
    $('#catChart').innerHTML = byCat.map(r => `<div class="hbar"><span class="hl">${kindIcon(r.c)} ${esc(r.c.name)}</span>
      <div class="hb"><span class="hd" style="width:${(r.done / cmax) * 100}%;background:${r.c.color}"></span><span class="hr" style="width:${(r.rem / cmax) * 100}%;border-color:${r.c.color}"></span></div>
      <span class="hn">${r.done}h done · ${r.rem}h left</span></div>`).join('') || '<p class="muted small">Check off some study sessions to see this fill in.</p>';

    // next 4 weeks
    const w4 = plan.weeks.slice(0, 4);
    const lmax = Math.max(1, ...w4.map(w => w.planned + w.eventHours + Math.max(0, w.capacity - w.planned)));
    $('#loadChart').innerHTML = w4.map(w => `<div class="hbar"><span class="hl">Week of ${fmtDate(w.start, { month: 'short', day: 'numeric' })}</span>
      <div class="hb"><span class="hd st" style="width:${(w.planned / lmax) * 100}%"></span><span class="hd evb" style="width:${(w.eventHours / lmax) * 100}%"></span><span class="hr" style="width:${(Math.max(0, w.capacity - w.planned) / lmax) * 100}%"></span></div>
      <span class="hn">${w.planned}h study · ${w.eventHours}h events · ${P.round(Math.max(0, w.capacity - w.planned))}h free</span></div>`).join('')
      + '<div class="row legend"><span><span class="sw st"></span>Study planned</span><span><span class="sw evb"></span>Events (in study window)</span><span><span class="sw free"></span>Free study time</span></div>';
  }

  // ======================= SETTINGS =======================
  function renderSettings() {
    if ($('#hoursGrid').children.length) return;
    $('#hoursGrid').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(d =>
      `<label>${DOW[d]}<input type="number" min="0" max="16" step="0.5" value="${S.settings.hours[d]}" data-dow="${d}"></label>`).join('');
    $('#winStart').value = S.settings.window.start; $('#winEnd').value = S.settings.window.end;
  }
  $('#hoursGrid').addEventListener('change', e => {
    const d = e.target.dataset.dow; if (d == null) return;
    S.settings.hours[+d] = Math.max(0, +e.target.value || 0); render(); toast('Plan updated');
  });
  ['#winStart', '#winEnd'].forEach(id => $(id).addEventListener('change', () => {
    const s = $('#winStart').value, en = $('#winEnd').value;
    if (!s || !en || P.toMin(en) <= P.toMin(s)) { toast('The window has to end after it starts'); return; }
    S.settings.window = { start: s, end: en }; render(); toast('Study window updated');
  }));
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('#icsBtn').onclick = () => {
    if (!plan.tasks.length) { toast('Nothing to export yet'); return; }
    download('study-plan.ics', P.toICS(S, plan), 'text/calendar');
    toast('Downloaded — now import it in Google Calendar');
  };
  $('#backupBtn').onclick = () => download('big-planner-backup.json', JSON.stringify(S, null, 2), 'application/json');
  $('#restoreInput').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => {
      try { const s = JSON.parse(t); if (!Array.isArray(s.items)) throw 0; S = migrate(s); $('#hoursGrid').innerHTML = ''; applyTheme(); render(); toast('Backup restored'); }
      catch (err) { toast("That file doesn't look like a backup"); }
    });
  });
  $('#resetBtn').onclick = () => { if (confirm('Erase all classes, events, deadlines and progress?')) { const th = S.settings.theme; S = blank(); S.settings.theme = th; $('#hoursGrid').innerHTML = ''; render(); toast('Erased'); } };

  // ---------- Install as an app ----------
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#installBtn').hidden = false; });
  $('#installBtn').onclick = () => { if (installEvt) { installEvt.prompt(); installEvt = null; $('#installBtn').hidden = true; } };
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  render();
})();
