/* app.js — everything you see on the page. The planning logic lives in planner.js. */
(function () {
  'use strict';
  const P = window.Planner;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const KEY = 'crunch-study-planner-v1';
  const COLORS = ['#00e5ff', '#ff2a6d', '#f5ee30', '#b967ff', '#05ffa1', '#ff8c1a', '#4d7cff', '#ff5ce1'];
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const uid = () => Math.random().toString(36).slice(2, 10);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const blank = () => ({
    classes: [], items: [], log: [],
    settings: { hours: [2, 3, 3, 3, 3, 1, 2], skip: {}, startTime: '18:00' },
    lastPlan: null, notice: null
  });

  // ---------- Save / load (localStorage can fail in private mode, so wrap it) ----------
  let S = load();
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { const s = JSON.parse(raw); const b = blank(); return Object.assign(b, s, { settings: Object.assign(b.settings, s.settings || {}) }); }
    } catch (e) { /* ignore */ }
    return blank();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }

  const today = P.todayKey();
  const cls = id => S.classes.find(c => c.id === id) || { name: '?', color: '#999' };
  const item = id => S.items.find(i => i.id === id);
  const fmtDate = (k, opts) => P.fromKey(k).toLocaleDateString(undefined, opts || { weekday: 'short', month: 'short', day: 'numeric' });
  const relDay = k => { const d = P.diffDays(today, k); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : d > 0 ? `in ${d} days` : `${-d} days ago`; };

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600);
  }

  function addClass(name) {
    name = name.trim();
    const existing = S.classes.find(c => c.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
    const c = { id: uid(), name, color: COLORS[S.classes.length % COLORS.length] };
    S.classes.push(c);
    return c;
  }

  // ---------- Missed sessions: compare the last saved plan with what you checked off ----------
  (function checkMissed() {
    const missed = P.findMissed(S.lastPlan, S.log, today);
    if (missed.length) {
      const hours = P.round(missed.reduce((s, m) => s + m.hours, 0));
      const names = [...new Set(missed.map(m => (item(m.itemId) || {}).title).filter(Boolean))];
      S.notice = { hours, names, since: S.lastPlan.date };
    }
  })();

  // ---------- Tabs ----------
  function showTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
    render();
  }
  $$('.tab').forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));
  document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) showTab(g.dataset.goto); });

  // ---------- Render ----------
  let plan;
  function render() {
    plan = P.buildPlan(S, today);
    // remember today's plan (with today's finished work added back) so tomorrow we can tell what was missed
    const snap = JSON.parse(JSON.stringify(plan.sessions));
    S.log.filter(l => l.date === today).forEach(l => { (snap[today] = snap[today] || {})[l.itemId] = P.round(((snap[today] || {})[l.itemId] || 0) + l.hours); });
    S.lastPlan = { date: today, sessions: snap };
    save();

    const bad = plan.warnings.length;
    $('#warnBadge').hidden = !bad; $('#warnBadge').textContent = bad;
    renderPlan(); renderClassSelects(); renderClasses(); renderCalendar(); renderSettings();
  }

  function renderPlan() {
    const has = S.items.length > 0;
    $('#emptyPlan').hidden = has; $('#planBody').hidden = !has;
    if (!has) return;

    // missed banner
    const mb = $('#missedBanner');
    if (S.notice) {
      mb.hidden = false;
      mb.innerHTML = `<span class="ico">↻</span><div class="grow">You missed <b>${P.fmtH(S.notice.hours)}</b> of planned study since ${fmtDate(S.notice.since)}${S.notice.names.length ? ` (${esc(S.notice.names.slice(0, 3).join(', '))})` : ''}. No stress — the plan below has already spread that work over your next days.</div><button class="linkbtn" id="dismissMissed">Got it</button>`;
      $('#dismissMissed').onclick = () => { S.notice = null; render(); };
    } else mb.hidden = true;

    // warnings
    $('#warnings').innerHTML = plan.warnings.map(w =>
      `<div class="banner ${w.level}"><span class="ico">!</span><div class="grow">${esc(w.text)}</div>${w.kind === 'overdue' ? `<button class="linkbtn" data-markdone="${w.itemId}">Mark done</button>` : ''}</div>`).join('');

    // today
    const todays = plan.sessions[today] || {};
    const logged = S.log.filter(l => l.date === today);
    const plannedLeft = Object.values(todays).reduce((a, b) => a + b, 0);
    const doneToday = logged.reduce((a, l) => a + l.hours, 0);
    const skipped = S.settings.skip[today];
    const dueSoon = S.items.filter(i => !i.done && i.due >= today && P.diffDays(today, i.due) <= 2).sort((a, b) => (a.due < b.due ? -1 : 1));
    let h = `<div class="today-head"><h3>Today · ${fmtDate(today)}</h3><button class="linkbtn" id="skipToday">${skipped ? 'Undo skip' : "Can't study today"}</button></div>`;
    h += `<div class="big">${P.fmtH(P.round(plannedLeft))}<span class="muted small" style="font-weight:400"> left${doneToday ? ` · ${P.fmtH(P.round(doneToday))} done` : ''}</span></div>`;
    if (skipped) h += `<p class="muted small">Today is off. Today's work was moved to other days.</p>`;
    h += Object.keys(todays).map(id => sessionRow(id, todays[id], false)).join('');
    h += logged.map(l => sessionRow(l.itemId, l.hours, true, l)).join('');
    if (!Object.keys(todays).length && !logged.length && !skipped) h += `<p class="muted small">Nothing planned today. Enjoy it 🎉</p>`;
    if (dueSoon.length) h += `<p class="small" style="margin-top:12px"><b>Due soon:</b> ${dueSoon.map(i => `${esc(cls(i.classId).name)} ${esc(i.title)} (${relDay(i.due).toLowerCase()})`).join(' · ')}</p>`;
    $('#todayCard').innerHTML = h;
    $('#skipToday').onclick = () => { if (S.settings.skip[today]) delete S.settings.skip[today]; else S.settings.skip[today] = true; render(); toast(S.settings.skip[today] ? 'Plan rebuilt without today' : 'Today is back in the plan'); };

    // week bars
    const maxH = Math.max(1, ...plan.weeks.map(w => Math.max(w.capacity, w.planned)));
    $('#weekBars').innerHTML = plan.weeks.slice(0, 10).map(w => {
      const pct = Math.min(100, (w.planned / maxH) * 100);
      const capPct = Math.min(100, (w.capacity / maxH) * 100);
      return `<div class="wk ${w.level}" title="${w.due.length} due this week">
        <span>${fmtDate(w.start, { month: 'short', day: 'numeric' })}${w.level === 'bad' ? ' <span class="flag">!</span>' : ''}</span>
        <div class="bar" style="background:linear-gradient(90deg,var(--track) ${capPct}%,var(--track-off) ${capPct}%)"><span style="width:${pct}%"></span></div>
        <span class="n">${w.planned}/${w.capacity}h</span></div>`;
    }).join('') || '<p class="muted small">No weeks to show.</p>';

    // upcoming days
    const n = +$('#daysToShow').value;
    let dl = '';
    for (let i = 1; i <= n; i++) {
      const k = P.addDays(today, i);
      const ss = plan.sessions[k] || {};
      const dues = S.items.filter(it => it.due === k && !it.done);
      const chips = dues.map(it => `<span class="chip due ${(P.TYPES[it.type] || {}).major ? 'major' : ''}">DUE · ${esc(cls(it.classId).name)} ${esc(it.title)}</span>`)
        .concat(Object.keys(ss).map(id => { const it = item(id); return `<span class="chip"><span class="dot" style="background:${cls(it.classId).color}"></span>${esc(cls(it.classId).name)} · ${esc(it.title)} <b>${ss[id]}h</b></span>`; }));
      dl += `<div class="day"><div class="date"><b>${fmtDate(k, { weekday: 'short' })} ${fmtDate(k, { month: 'short', day: 'numeric' })}</b><span class="muted">${relDay(k)}</span></div>
        <div class="chips">${chips.join('') || `<span class="free">${S.settings.skip[k] ? 'Day off' : 'Free'}</span>`}</div></div>`;
    }
    $('#dayList').innerHTML = dl;
  }

  function sessionRow(id, hours, done, logEntry) {
    const it = item(id); if (!it) return '';
    const c = cls(it.classId);
    const left = P.round(it.hours - (it.doneHours || 0));
    return `<div class="session ${done ? 'done' : ''}">
      <input type="checkbox" ${done ? 'checked' : ''} data-${done ? 'unlog' : 'log'}="${id}" data-h="${hours}" ${logEntry ? `data-lid="${logEntry.id}"` : ''} aria-label="Mark done">
      <span class="dot" style="background:${c.color}"></span>
      <div class="what"><b>${esc(c.name)}</b> · ${esc(it.title)}<div class="meta">${(P.TYPES[it.type] || {}).label || ''} due ${fmtDate(it.due)} (${relDay(it.due).toLowerCase()}) · ${P.fmtH(Math.max(0, left))} of work left</div></div>
      <span class="hrs">${hours}h</span></div>`;
  }

  // check off / un-check sessions
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.log) {
      const it = item(t.dataset.log); const h = +t.dataset.h;
      it.doneHours = P.round((it.doneHours || 0) + h);
      S.log.push({ id: uid(), itemId: it.id, date: today, hours: h });
      render(); toast('Nice! Logged ' + P.fmtH(h));
    } else if (t.dataset.unlog) {
      const l = S.log.find(x => x.id === t.dataset.lid);
      if (l) { const it = item(l.itemId); if (it) it.doneHours = Math.max(0, P.round((it.doneHours || 0) - l.hours)); S.log = S.log.filter(x => x !== l); }
      render();
    }
  });
  document.addEventListener('click', e => {
    const m = e.target.closest('[data-markdone]');
    if (m) { const it = item(m.dataset.markdone); if (it) it.done = true; render(); }
  });
  $('#daysToShow').addEventListener('change', render);

  // ---------- Class pickers ----------
  function renderClassSelects() {
    ['#impClass', '#fClass'].forEach(sel => {
      const el = $(sel); const cur = el.value;
      el.innerHTML = S.classes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('') + '<option value="__new">+ New class…</option>';
      el.value = [...el.options].some(o => o.value === cur) ? cur : (S.classes.length ? S.classes[S.classes.length - 1].id : '__new');
    });
    $('#impNewWrap').style.display = $('#impClass').value === '__new' ? '' : 'none';
    $('#fNewWrap').style.display = $('#fClass').value === '__new' ? '' : 'none';
  }
  $('#impClass').addEventListener('change', () => { $('#impNewWrap').style.display = $('#impClass').value === '__new' ? '' : 'none'; });
  $('#fClass').addEventListener('change', () => { $('#fNewWrap').style.display = $('#fClass').value === '__new' ? '' : 'none'; });
  $('#fType').innerHTML = Object.keys(P.TYPES).map(t => `<option value="${t}">${P.TYPES[t].label}</option>`).join('');
  $('#fType').value = 'assignment';
  $('#fType').addEventListener('change', () => { $('#fHours').value = P.TYPES[$('#fType').value].hours; });

  // ---------- Syllabus import ----------
  let parsed = [];
  $('#parseBtn').addEventListener('click', () => {
    const text = $('#impText').value;
    if (!text.trim()) { toast('Paste some syllabus text first'); return; }
    parsed = P.parseSyllabus(text, { ref: today, termStart: $('#impTermStart').value || null });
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
      <td><select data-pi="${i}" data-f="type">${Object.keys(P.TYPES).map(t => `<option value="${t}" ${t === p.type ? 'selected' : ''}>${P.TYPES[t].label}</option>`).join('')}</select></td>
      <td><input type="number" min="0.5" step="0.5" value="${p.hours}" data-pi="${i}" data-f="hours"></td>
      <td class="src hide-sm" title="${esc(p.source)}">${esc(p.source)}</td></tr>`).join('') ||
      '<tr><td colspan="6" class="muted">Try pasting the part of the syllabus with the course schedule.</td></tr>';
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
  $('#selAll').onclick = () => { parsed.forEach(p => (p.selected = true)); renderPreview(); };
  $('#selNone').onclick = () => { parsed.forEach(p => (p.selected = false)); renderPreview(); };
  $('#addParsedBtn').addEventListener('click', () => {
    const chosen = parsed.filter(p => p.selected && p.due && p.title.trim());
    if (!chosen.length) { toast('Select at least one deadline'); return; }
    let c;
    if ($('#impClass').value === '__new') {
      const name = $('#impNewName').value.trim() || guessClassName($('#impText').value);
      if (!name) { toast('Give the class a name'); $('#impNewName').focus(); return; }
      c = addClass(name);
    } else c = cls($('#impClass').value);
    let added = 0;
    chosen.forEach(p => {
      if (S.items.some(i => i.classId === c.id && i.title === p.title && i.due === p.due)) return;
      S.items.push({ id: uid(), classId: c.id, title: p.title.trim(), type: p.type, due: p.due, hours: +p.hours, doneHours: 0, done: false });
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
    const P_ = P;
    const c = P_.addDays(P_.weekStart(today), 14);            // the crunch week, two weeks out
    const term = P_.addDays(c, -42);                          // first day of class
    const d = n => P_.fromKey(P_.addDays(c, n));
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
    const iso = n => P_.addDays(c, n);
    const ord = x => x + (x % 10 === 1 && x !== 11 ? 'st' : x % 10 === 2 && x !== 12 ? 'nd' : x % 10 === 3 && x !== 13 ? 'rd' : 'th');
    const dayFirst = n => { const x = d(n); return ord(x.getDate()) + ' ' + ML[x.getMonth()]; };
    const t = n => n - 0; // offsets are from the crunch Monday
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
Lab report 1 due ${abbr(t(-4))} by 11:59pm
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
    if (existing) $('#impClass').value = existing.id; else { $('#impClass').value = '__new'; $('#impNewName').value = s.name; }
    $('#impNewWrap').style.display = $('#impClass').value === '__new' ? '' : 'none';
  }));

  function loadDemo() {
    if (S.items.length && !confirm('Replace your current classes with the demo?')) return;
    S = blank();
    ['bio', 'hist'].forEach(w => {
      const s = sample(w); const c = addClass(s.name);
      P.parseSyllabus(s.text, { ref: today, termStart: s.term }).filter(p => p.selected && p.due >= today)
        .forEach(p => S.items.push({ id: uid(), classId: c.id, title: p.title, type: p.type, due: p.due, hours: p.hours, doneHours: 0, done: false }));
    });
    toast('Demo classes loaded'); showTab('plan');
  }
  $('#loadDemoBtn').onclick = loadDemo;
  $('#demoBtn2').onclick = loadDemo;

  // ---------- Classes tab ----------
  $('#fDue').value = P.addDays(today, 7);
  $('#itemForm').addEventListener('submit', e => {
    e.preventDefault();
    let c;
    if ($('#fClass').value === '__new') { const n = $('#fNewName').value.trim(); if (!n) { toast('Name the class'); return; } c = addClass(n); }
    else c = cls($('#fClass').value);
    S.items.push({ id: uid(), classId: c.id, title: $('#fTitle').value.trim(), type: $('#fType').value, due: $('#fDue').value, hours: +$('#fHours').value || 1, doneHours: 0, done: false });
    $('#fTitle').value = ''; $('#fNewName').value = '';
    toast('Added'); render();
  });
  function renderClasses() {
    $('#classList').innerHTML = S.classes.map(c => {
      const its = S.items.filter(i => i.classId === c.id).sort((a, b) => (a.due < b.due ? -1 : 1));
      return `<div class="card class-card"><div class="row between"><h3><span class="dot" style="background:${c.color}"></span>${esc(c.name)} <span class="pill">${its.length} items</span></h3>
        <button class="linkbtn" data-delclass="${c.id}">Delete class</button></div>
        <table class="items">${its.map(i => {
          const pct = Math.min(100, ((i.doneHours || 0) / i.hours) * 100);
          return `<tr class="${i.done ? 'done' : ''}"><td><input type="checkbox" data-itemdone="${i.id}" ${i.done ? 'checked' : ''} title="Finished"></td>
          <td>${esc(i.title)} <span class="pill">${(P.TYPES[i.type] || P.TYPES.other).label}</span></td>
          <td class="small">${fmtDate(i.due)}<div class="muted">${relDay(i.due)}</div></td>
          <td class="small"><span class="progress"><span style="width:${pct}%"></span></span> ${P.round(i.doneHours || 0)}/<input type="number" min="0.5" step="0.5" value="${i.hours}" data-itemhours="${i.id}" title="Estimated hours">h</td>
          <td><button class="linkbtn" data-delitem="${i.id}" aria-label="Delete">✕</button></td></tr>`;
        }).join('') || '<tr><td class="muted small">No deadlines yet.</td></tr>'}</table></div>`;
    }).join('') || '<div class="card muted">No classes yet — import a syllabus or add something above.</div>';
  }
  $('#classList').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.itemdone) { item(t.dataset.itemdone).done = t.checked; render(); }
    if (t.dataset.itemhours) { item(t.dataset.itemhours).hours = Math.max(0.5, +t.value || 1); render(); }
  });
  $('#classList').addEventListener('click', e => {
    const t = e.target;
    if (t.dataset.delitem) { S.items = S.items.filter(i => i.id !== t.dataset.delitem); render(); }
    if (t.dataset.delclass && confirm('Delete this class and all its deadlines?')) {
      S.items = S.items.filter(i => i.classId !== t.dataset.delclass);
      S.classes = S.classes.filter(c => c.id !== t.dataset.delclass); render();
    }
  });

  // ---------- Calendar ----------
  let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1, 12); })();
  $('#calPrev').onclick = () => { calMonth.setMonth(calMonth.getMonth() - 1); renderCalendar(); };
  $('#calNext').onclick = () => { calMonth.setMonth(calMonth.getMonth() + 1); renderCalendar(); };
  function renderCalendar() {
    if (!plan) return;
    $('#calTitle').textContent = calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const first = P.toKey(calMonth);
    const start = P.weekStart(first);
    const crunch = new Set(plan.weeks.filter(w => w.level === 'bad').map(w => w.start));
    let h = '';
    for (let i = 0; i < 42; i++) {
      const k = P.addDays(start, i);
      if (i === 35 && P.fromKey(k).getMonth() !== calMonth.getMonth()) break;
      const inMonth = P.fromKey(k).getMonth() === calMonth.getMonth();
      const dues = S.items.filter(it => it.due === k && !it.done);
      const ss = plan.sessions[k] || {};
      h += `<div class="cal-cell ${inMonth ? '' : 'other'} ${k === today ? 'today' : ''} ${crunch.has(P.weekStart(k)) && inMonth ? 'crunch' : ''}">
        <div class="num">${P.fromKey(k).getDate()}</div>
        ${dues.map(it => `<div class="cal-ev due" title="${esc(cls(it.classId).name + ' ' + it.title)}">DUE ${esc(it.title)}</div>`).join('')}
        ${Object.keys(ss).map(id => { const it = item(id); const c = cls(it.classId); return `<div class="cal-ev" style="background:${c.color}" title="${esc(c.name + ' – ' + it.title)}">${ss[id]}h ${esc(it.title)}</div>`; }).join('')}
      </div>`;
    }
    $('#calGrid').innerHTML = h;
    $('#calLegend').innerHTML = S.classes.map(c => `<span><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</span>`).join('') +
      '<span><span class="dot" style="background:var(--ink)"></span>Deadline</span><span><span class="dot" style="background:var(--bad-soft);border:1px solid var(--bad)"></span>Crunch week</span>';
  }

  // ---------- Settings ----------
  function renderSettings() {
    if ($('#hoursGrid').children.length) return;
    $('#hoursGrid').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(d =>
      `<label>${DOW[d]}<input type="number" min="0" max="16" step="0.5" value="${S.settings.hours[d]}" data-dow="${d}"></label>`).join('');
    $('#startTime').value = S.settings.startTime || '18:00';
  }
  $('#hoursGrid').addEventListener('change', e => {
    const d = e.target.dataset.dow; if (d == null) return;
    S.settings.hours[+d] = Math.max(0, +e.target.value || 0); render(); toast('Plan updated');
  });
  $('#startTime').addEventListener('change', e => { S.settings.startTime = e.target.value; save(); });
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('#icsBtn').onclick = () => {
    if (!S.items.length) { toast('Nothing to export yet'); return; }
    download('study-plan.ics', P.toICS(S, plan, $('#startTime').value), 'text/calendar');
    toast('Downloaded — now import it in Google Calendar');
  };
  $('#backupBtn').onclick = () => download('study-planner-backup.json', JSON.stringify(S, null, 2), 'application/json');
  $('#restoreInput').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => {
      try { const s = JSON.parse(t); if (!Array.isArray(s.items)) throw 0; S = Object.assign(blank(), s); $('#hoursGrid').innerHTML = ''; render(); toast('Backup restored'); }
      catch (err) { toast("That file doesn't look like a backup"); }
    });
  });
  $('#resetBtn').onclick = () => { if (confirm('Erase all classes, deadlines and progress?')) { S = blank(); $('#hoursGrid').innerHTML = ''; render(); toast('Erased'); } };

  render();
})();
