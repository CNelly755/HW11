/* planner.js — the "brains" of the study planner.
   Pure logic only (no page code), so it can be tested on its own:
   - date helpers
   - parseSyllabus(): pulls deadlines out of messy syllabus text
   - buildPlan(): makes a day-by-day schedule that works backward from deadlines
   - findMissed(): spots study sessions you skipped so the plan can adjust
   - toICS(): exports the plan for Google Calendar
*/
(function (root) {
  'use strict';

  // ---------- Date helpers (all dates are "YYYY-MM-DD" strings in local time) ----------
  const pad = n => String(n).padStart(2, '0');
  const toKey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return toKey(d); };
  const diffDays = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 86400000); // b minus a
  const weekStart = k => { const d = fromKey(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return toKey(d); }; // Monday
  const todayKey = () => toKey(new Date());
  const nice = k => fromKey(k).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const isValid = (y, m, d) => { if (m < 0 || m > 11 || d < 1 || d > 31) return false; const t = new Date(y, m, d, 12); return t.getMonth() === m; };

  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

  // ---------- Item types ----------
  const TYPES = {
    exam:         { label: 'Exam',         hours: 8,  lead: 10, perDay: 3, major: true },
    project:      { label: 'Project',      hours: 10, lead: 14, perDay: 3, major: true },
    paper:        { label: 'Paper',        hours: 8,  lead: 10, perDay: 3, major: true },
    presentation: { label: 'Presentation', hours: 4,  lead: 7,  perDay: 2, major: false },
    assignment:   { label: 'Assignment',   hours: 3,  lead: 5,  perDay: 2, major: false },
    quiz:         { label: 'Quiz',         hours: 2,  lead: 4,  perDay: 2, major: false },
    lab:          { label: 'Lab',          hours: 2,  lead: 3,  perDay: 2, major: false },
    reading:      { label: 'Reading',      hours: 1,  lead: 2,  perDay: 2, major: false },
    event:        { label: 'Event prep',   hours: 2,  lead: 5,  perDay: 2, major: false },
    other:        { label: 'Other',        hours: 1,  lead: 3,  perDay: 2, major: false }
  };

  // Order matters: the first rule that matches wins.
  const RULES = [
    { re: /\bfinal\s+(exam|test)\b|^(?!.*\b(papers?|projects?|essays?|reports?|drafts?|presentations?)\b).*\bfinals?\b/i, type: 'exam', hours: 12 },
    { re: /\bmid-?terms?\b|\bexams?\b|\btests?\b/i, type: 'exam' },
    { re: /\bquiz(zes)?\b/i, type: 'quiz' },
    { re: /\blab\s+reports?\b/i, type: 'lab', hours: 3 },
    { re: /\b(reading\s+)?responses?\b|\breflections?\b|\bjournal\b/i, type: 'assignment' },
    { re: /\bpresentations?\b/i, type: 'presentation' },
    { re: /\bprojects?\b|\bproposal\b/i, type: 'project' },
    { re: /\bpapers?\b|\bessays?\b|\bthesis\b|\breports?\b/i, type: 'paper' },
    { re: /\blabs?\b/i, type: 'lab' },
    { re: /\bhw\s*\d*\b|\bhomework\b|\bassignments?\b|\bproblem\s+sets?\b|\bpsets?\b|\bdue\b|\bsubmit\b/i, type: 'assignment' }
  ];
  const SKIP_RE = /\bno class(es)?\b|\bholiday\b|\bbreak\b|\brecess\b|\bcancell?ed\b|\bno school\b|\boffice hours\b/i;
  const STRONG_RE = /\bdue\b|\bexam\b|\bquiz\b|\bmid-?term\b|\bfinal\b/i;

  function classify(text) {
    // "Reading response" is a paper-like assignment, not a reading
    for (const r of RULES) if (r.re.test(text)) return { type: r.type, hours: r.hours || TYPES[r.type].hours };
    if (/\bread(ing)?s?\b|\bch(apter|\.)\s*\d/i.test(text)) return { type: 'reading', hours: 1 };
    return null;
  }

  // Guess the year when a syllabus only says "Oct 3".
  function inferYear(m, d, ref) {
    const r = fromKey(ref);
    let y = r.getFullYear();
    const cand = new Date(y, m, d, 12);
    const days = (cand - r) / 86400000;
    if (days < -150) y += 1;      // e.g. pasting a spring syllabus in December
    else if (days > 215) y -= 1;  // e.g. pasting a fall syllabus in January
    return y;
  }
  const fixYear = y => (y < 100 ? 2000 + y : y);

  // Find every date in one line of text.
  function findDates(line, ref, termStart) {
    const out = [];
    const push = (index, len, y, m, d, estimated) => {
      if (y == null) y = inferYear(m, d, ref);
      if (isValid(y, m, d)) out.push({ index, len, key: toKey(new Date(y, m, d, 12)), estimated: !!estimated });
    };
    let mt;
    const iso = /\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/g;
    while ((mt = iso.exec(line))) push(mt.index, mt[0].length, +mt[1], +mt[2] - 1, +mt[3]);

    const named = new RegExp('\\b' + MONTH_RE + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*(\\d{4}))?', 'gi');
    while ((mt = named.exec(line))) push(mt.index, mt[0].length, mt[3] ? +mt[3] : null, MONTHS[mt[1].slice(0, 3).toLowerCase()], +mt[2]);

    const dayFirst = new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MONTH_RE + '\\b\\.?(?:,?\\s*(\\d{4}))?', 'gi');
    while ((mt = dayFirst.exec(line))) push(mt.index, mt[0].length, mt[3] ? +mt[3] : null, MONTHS[mt[2].slice(0, 3).toLowerCase()], +mt[1]);

    // 9/14, 9/14/26, 09-14-2026 (skip things like "1/2 page" by requiring a valid month+day)
    const num = /(?<![\d/.-])(\d{1,2})[/](\d{1,2})(?:[/](\d{2,4}))?(?![\d/])/g;
    while ((mt = num.exec(line))) {
      // "1/2 of Ch. 2", "3/4 page", "read 1/2" are fractions, not dates
      if (/^\s*(of|pages?|pp?\.?|points?|pts|hours?|hrs?|credit|cup)\b/i.test(line.slice(mt.index + mt[0].length))) continue;
      if (/\b(read|about|over|half|only)\s*$/i.test(line.slice(0, mt.index))) continue;
      push(mt.index, mt[0].length, mt[3] ? fixYear(+mt[3]) : null, +mt[1] - 1, +mt[2]);
    }

    // "Week 9" only becomes a date if we know when the term starts
    if (!out.length && termStart) {
      const wk = /\bweek\s+(\d{1,2})\b/i.exec(line);
      if (wk) {
        const n = +wk[1];
        if (n >= 1 && n <= 20) {
          const key = addDays(weekStart(termStart), (n - 1) * 7 + 2); // Wednesday of that week
          const d = fromKey(key);
          push(wk.index, wk[0].length, d.getFullYear(), d.getMonth(), d.getDate(), true);
        }
      }
    }
    // remove overlaps (e.g. "Oct 3, 2026" also matched as something else)
    out.sort((a, b) => a.index - b.index);
    return out.filter((x, i) => i === 0 || x.index >= out[i - 1].index + out[i - 1].len);
  }

  // When a line has two dates ("assigned 9/16, due 9/23") pick the deadline.
  function pickDate(line, dates) {
    if (dates.length === 1) return dates[0];
    const due = line.search(/\bdue\b|\bdeadline\b|\bsubmit/i);
    if (due >= 0) {
      const after = dates.find(d => d.index > due);
      if (after) return after;
      return dates.reduce((best, d) => (Math.abs(d.index - due) < Math.abs(best.index - due) ? d : best));
    }
    if (/\bassigned\b|\bout\b|\breleased\b/i.test(line)) return dates[dates.length - 1];
    return dates[0];
  }

  function cleanTitle(line, dates, fallback) {
    let t = line;
    // cut out dates from the end so indexes stay valid
    [...dates].sort((a, b) => b.index - a.index).forEach(d => { t = t.slice(0, d.index) + ' ' + t.slice(d.index + d.len); });
    t = t
      .replace(/\bweek\s+\d{1,2}\b/gi, ' ')
      .replace(/\b(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|sday|nesday|rsday|urday)?\b\.?,?/gi, ' ')
      .replace(/\b(by|at)\s+\d{1,2}(:\d\d)?\s*(am|pm)?\b/gi, ' ')
      .replace(/\b\d{1,2}:\d\d\s*(am|pm)?\b|\b\d{1,2}\s*(am|pm)\b/gi, ' ')
      .replace(/\.{2,}|…/g, ' ')
      .replace(/[|\t]+/g, ' – ')
      .replace(/\s*[-–—:,]\s*(?=[-–—:,]|$)/g, ' ')
      .replace(/\b(on|by|due on)\s*$/i, ' ')
      .replace(/\(\s*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[-–—:,;•*·#>\s]+|[-–—:,;•*·\s]+$/g, '')
      .replace(/\s+,/g, ',')
      .replace(/[\s,;:–—-]*\b(is\s+)?(due|on|by)\b[\s,;:–—-]*$/i, '')
      .replace(/\bassigned\s*,?\s*$/i, '')
      .replace(/[-–—:,;•*·\s]+$/g, '')
      .trim();
    if (!t) t = fallback;
    if (t.length > 70) t = t.slice(0, 67).trim() + '…';
    return t;
  }

  /* parseSyllabus(text, {ref, termStart})
     Returns [{title, type, hours, due, estimated, selected, source}] */
  function parseSyllabus(text, opts) {
    opts = opts || {};
    const ref = opts.termStart || opts.ref || todayKey();
    const results = [];
    const seen = new Set();
    const lines = String(text).split(/\r?\n|;\s+(?=\S)/);
    for (const raw of lines) {
      const line = raw.replace(/\s+/g, ' ').trim();
      if (line.length < 3) continue;
      const dates = findDates(line, ref, opts.termStart);
      if (!dates.length) continue;
      if (SKIP_RE.test(line) && !STRONG_RE.test(line)) continue;
      const chosen = pickDate(line, dates);
      const cls = classify(line);
      const type = cls ? cls.type : 'other';
      const title = cleanTitle(line, dates, TYPES[type].label);
      const k = title.toLowerCase() + '|' + chosen.key;
      if (seen.has(k)) continue;
      seen.add(k);
      results.push({
        title, type,
        hours: cls ? cls.hours : 1,
        due: chosen.key,
        estimated: chosen.estimated,
        // lines that are just a date + a lecture topic are shown, but not selected
        selected: !!cls && type !== 'reading',
        source: line
      });
    }
    return results.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  }


  // ---------- Grade weights ("Midterm 20% · Final 30%") ----------
  const WEIGHT_KEYS = [
    ['final', /\bfinals?\b/i], ['midterm', /\bmid-?terms?\b/i], ['exam', /\bexams?\b|\btests?\b/i],
    ['quiz', /\bquiz(zes)?\b/i], ['lab', /\blabs?\b/i], ['project', /\bprojects?\b/i],
    ['presentation', /\bpresentations?\b/i], ['assignment', /\bhomework\b|\bhw\b|\bassignments?\b|\bproblem sets?\b|\bpsets?\b|\bresponses?\b/i],
    ['paper', /\bpapers?\b|\bessays?\b|\bwriting\b/i]
  ];
  function parseWeights(text) {
    const out = {};
    const re = /([A-Za-z][A-Za-z \t/&-]{1,40}?)\s*(?:\((\d{1,2})\))?\s*[:\-–—]?\s*(\d{1,3})\s*%/g;
    let m;
    while ((m = re.exec(String(text)))) {
      const pct = +m[3];
      if (pct <= 0 || pct > 100) continue;
      const kw = WEIGHT_KEYS.find(([, r]) => r.test(m[1]));
      if (kw && !out[kw[0]]) out[kw[0]] = { pct, count: m[2] ? +m[2] : null };
    }
    return out;
  }
  function weightKey(item) {
    if (/\bfinal\b/i.test(item.title) && item.type === 'exam') return 'final';
    if (/\bmid-?term\b/i.test(item.title)) return 'midterm';
    return item.type;
  }
  // Adds .weight (% of the grade) to parsed items and marks heavy ones as high priority.
  function applyWeights(items, weights) {
    if (!weights || !Object.keys(weights).length) return items;
    const keyOf = it => { let k = weightKey(it); if (!weights[k] && (k === 'final' || k === 'midterm')) k = 'exam'; return k; };
    const counts = {};
    items.forEach(it => { const k = keyOf(it); counts[k] = (counts[k] || 0) + 1; });
    items.forEach(it => {
      const k = keyOf(it), w = weights[k];
      if (!w || it.type === 'other' || it.type === 'reading') return;
      it.weight = round(w.pct / (w.count || counts[k] || 1));
      if (it.weight >= 15) it.priority = 'high';
    });
    return items;
  }

  // ---------- Time helpers ----------
  const toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const fromMin = m => pad(Math.floor(m / 60) % 24) + ':' + pad(Math.round(m % 60));
  const fmtTime = m => { m = Math.round(m); let h = Math.floor(m / 60) % 24; const mm = pad(m % 60); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + (mm === '00' ? '' : ':' + mm) + ap; };
  const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // ---------- Events (work shifts, practice, games, appointments…) ----------
  /* event = { id, classId, title, date, start:'HH:MM', end:'HH:MM', allDay, repeat:{days:[0-6], until}, prep, done } */
  function expandEvents(events, from, to) {
    const out = [];
    (events || []).forEach(ev => {
      const days = ev.repeat && ev.repeat.days && ev.repeat.days.length ? ev.repeat.days : null;
      if (!days) {
        if (ev.date >= from && ev.date <= to) out.push(occ(ev, ev.date));
        return;
      }
      const a = ev.date > from ? ev.date : from;
      const b = ev.repeat.until && ev.repeat.until < to ? ev.repeat.until : to;
      for (let k = a; k <= b; k = addDays(k, 1)) {
        if (days.includes(fromKey(k).getDay()) && !(ev.skip || []).includes(k)) out.push(occ(ev, k));
      }
    });
    return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : (x.allDay ? -1 : toMin(x.start) - toMin(y.start))));
  }
  function occ(ev, date) {
    return { id: ev.id + '@' + date, eventId: ev.id, date, title: ev.title, classId: ev.classId, allDay: !!ev.allDay,
      start: ev.allDay ? '00:00' : ev.start, end: ev.allDay ? '23:59' : ev.end, repeating: !!(ev.repeat && ev.repeat.days && ev.repeat.days.length) };
  }
  function describeRepeat(ev) {
    if (!ev.repeat || !ev.repeat.days || !ev.repeat.days.length) return '';
    const d = [...ev.repeat.days].sort();
    const txt = d.length === 7 ? 'Every day' : d.join() === '1,2,3,4,5' ? 'Weekdays' : 'Every ' + d.map(x => DOW_SHORT[x]).join(', ');
    return txt + (ev.repeat.until ? ' until ' + nice(ev.repeat.until) : '');
  }
  function busyIntervals(occs) {
    const iv = occs.filter(o => !o.allDay).map(o => [toMin(o.start), Math.max(toMin(o.start) + 15, toMin(o.end))]).sort((a, b) => a[0] - b[0]);
    const merged = [];
    iv.forEach(i => { const l = merged[merged.length - 1]; if (l && i[0] <= l[1]) l[1] = Math.max(l[1], i[1]); else merged.push([...i]); });
    return merged;
  }

  /* How much study time a day really has.
     Events eat into your study window: if half of your usual study window (e.g. 3pm–10pm) is taken by a
     work shift, you get half your study hours that day. An all-day event (trip, tournament) means 0. */
  function dayCapacity(state, k, occsForDay) {
    const st = state.settings;
    const base = (st.skip && st.skip[k]) ? 0 : Number(st.hours[fromKey(k).getDay()]) || 0;
    const occs = occsForDay || expandEvents(state.events, k, k);
    if (occs.some(o => o.allDay)) return { base, cap: 0, busy: 0, reason: 'all-day event' };
    const win = st.window || { start: '15:00', end: '22:00' };
    const ws = toMin(win.start), we = Math.max(toMin(win.end), ws + 60);
    let busy = 0;
    busyIntervals(occs).forEach(([a, b]) => { busy += Math.max(0, Math.min(b, we) - Math.max(a, ws)); });
    const freeMin = we - ws - busy;
    let cap = base * (freeMin / (we - ws));
    cap = Math.min(cap, freeMin / 60);
    cap = Math.floor(cap * 2) / 2;
    return { base, cap: Math.max(0, cap), busy: round(busy / 60), reason: busy ? 'events' : '' };
  }

  // Everything that needs study/prep time: deadlines + events that have prep hours.
  function tasksOf(state) {
    const log = state.log || [];
    const doneFor = id => round(log.filter(l => l.itemId === id).reduce((s, l) => s + l.hours, 0));
    const cat = id => (state.classes || []).find(c => c.id === id) || {};
    const tasks = (state.items || []).map(i => Object.assign({}, i, { doneHours: doneFor(i.id) }));
    (state.events || []).forEach(e => {
      if (e.prep > 0 && !(e.repeat && e.repeat.days && e.repeat.days.length)) {
        tasks.push({ id: 'ev:' + e.id, eventId: e.id, classId: e.classId, title: e.title, type: 'event', due: e.date,
          hours: +e.prep, doneHours: doneFor('ev:' + e.id), done: !!e.done, priority: e.priority, fromEvent: true });
      }
    });
    tasks.forEach(t => { t.high = t.priority === 'high' || cat(t.classId).priority === 'high'; });
    return tasks;
  }

  // ---------- Scheduler ----------
  /* state = { classes:[{id,name,color,kind,priority}], items:[{id,classId,title,type,due,hours,done,priority}],
               events:[…], settings:{hours:[sun..sat], skip:{}, window:{start,end}}, log:[{itemId,date,hours}] } */
  function buildPlan(state, today, opts) {
    today = today || todayKey();
    opts = opts || {};
    const horizon = opts.horizon || 120;
    const settings = state.settings;
    const log = state.log || [];
    const loggedOn = k => log.filter(l => l.date === k).reduce((s, l) => s + l.hours, 0);
    const last = addDays(today, horizon);
    const occs = expandEvents(state.events, today, last);
    const occByDay = {};
    occs.forEach(o => (occByDay[o.date] = occByDay[o.date] || []).push(o));

    const info = {};
    const infoOf = k => (info[k] = info[k] || dayCapacity(state, k, occByDay[k] || []));
    const cap = {};
    const capOf = k => {
      if (!(k in cap)) cap[k] = Math.max(0, infoOf(k).cap - (k === today ? loggedOn(k) : 0));
      return cap[k];
    };
    const sessions = {};
    const warnings = [];
    const shortfall = {};
    const tasks = tasksOf(state);
    const classOf = id => (state.classes || []).find(c => c.id === id) || { name: '?' };
    const active = tasks.filter(i => !i.done);

    active.filter(i => !i.fromEvent && i.due < today && (i.hours - i.doneHours) > 0).forEach(i =>
      warnings.push({ level: 'bad', kind: 'overdue', itemId: i.id, text: `"${i.title}" (${classOf(i.classId).name}) was due ${nice(i.due)} and isn't marked done.` }));

    // Earliest deadline first (high priority counts as 2 days sooner), so the most urgent work gets first pick.
    const sortDue = t => (t.item.high ? addDays(t.item.due, -2) : t.item.due);
    const todo = active
      .filter(i => i.due >= today && i.due <= last)
      .map(i => ({ item: i, need: Math.max(0, round(i.hours - i.doneHours)) }))
      .filter(x => x.need > 0)
      .sort((a, b) => (sortDue(a) < sortDue(b) ? -1 : sortDue(a) > sortDue(b) ? 1 : a.need - b.need));

    for (const t of todo) {
      const it = t.item;
      const ty = TYPES[it.type] || TYPES.other;
      const end = it.due > today ? addDays(it.due, -1) : today;
      let lead = Math.max(ty.lead, Math.ceil(t.need / ty.perDay) + 1);
      if (it.high) lead = Math.ceil(lead * 1.5);
      let start = addDays(end, -(lead - 1));
      if (start < today) start = today;
      const alloc = {};
      // Spread work: inside the item's window the emptiest day wins; days before the window are allowed with a
      // small penalty per day, so work only moves earlier when the window is getting full (= a crunch is coming).
      const place = perDay => {
        const days = [];
        for (let k = today; k <= end; k = addDays(k, 1)) days.push(k);
        while (t.need > 0.001) {
          const chunk = t.need >= 1 ? 1 : t.need >= 0.5 ? 0.5 : t.need;
          let best = null, bestScore = -Infinity;
          for (const k of days) {
            const early = k < start ? diffDays(k, start) : 0;
            const room = Math.min(capOf(k), perDay - (alloc[k] || 0));
            if (room < chunk - 1e-9) continue;
            const base = infoOf(k).base || 1;
            const score = capOf(k) / base - 0.06 * early - (alloc[k] ? 0.15 : 0);
            if (score > bestScore + 1e-9) { best = k; bestScore = score; }
          }
          if (!best) break;
          alloc[best] = round((alloc[best] || 0) + chunk);
          cap[best] = round(capOf(best) - chunk);
          t.need = round(t.need - chunk);
        }
      };
      place(ty.perDay);
      if (t.need > 0) place(24); // last resort: longer sessions
      for (const k in alloc) (sessions[k] = sessions[k] || {})[it.id] = alloc[k];
      if (t.need > 0) {
        shortfall[it.id] = t.need;
        warnings.push({ level: 'bad', kind: 'impossible', itemId: it.id,
          text: `Not enough time for "${it.title}" (${classOf(it.classId).name}): ${fmtH(t.need)} short before ${nice(it.due)}. Add study hours, move an event, or lower the estimate.` });
      }
    }

    // ---- Week-by-week load + crunch detection ----
    const weeks = [];
    const full = [];
    const lastDue = active.reduce((m, i) => (i.due > m ? i.due : m), today);
    const lastWeek = weekStart(lastDue < addDays(today, 28) ? addDays(today, 28) : (lastDue > last ? last : lastDue));
    for (let w = weekStart(today); w <= lastWeek && weeks.length < 30; w = addDays(w, 7)) {
      let planned = 0, capacity = 0, eventHours = 0;
      for (let i = 0; i < 7; i++) {
        const k = addDays(w, i);
        if (k < today) continue;
        capacity += Math.max(0, infoOf(k).cap - (k === today ? loggedOn(k) : 0));
        eventHours += infoOf(k).busy;
        if (sessions[k]) for (const id in sessions[k]) planned += sessions[k][id];
      }
      const due = active.filter(i => weekStart(i.due) === w && !i.fromEvent);
      const majors = due.filter(i => (TYPES[i.type] || TYPES.other).major);
      const wk = { start: w, planned: round(planned), capacity: round(capacity), eventHours: round(eventHours), due, majors, level: 'ok' };
      const pct = capacity ? planned / capacity : (planned ? 1 : 0);
      const crunch = majors.length >= 3 || (majors.length >= 2 && due.length >= 4) || due.length >= 6;
      if (crunch || pct >= 0.9) wk.level = 'bad'; else if (majors.length >= 2 || pct >= 0.7) wk.level = 'warn';
      weeks.push(wk);
      if (crunch) {
        const ahead = diffDays(weekStart(today), w) / 7;
        warnings.push({ level: 'warn', kind: 'crunch', week: w,
          text: `Crunch week ${ahead === 0 ? '(this week)' : ahead === 1 ? '(next week)' : `in ${ahead} weeks`} — week of ${nice(w)}: ${due.length} things due, including ${majors.map(m => `"${m.title}"`).join(', ')}. Work for these has been moved earlier.` });
      } else if (pct >= 0.9 && planned > 0 && capacity >= 6) {
        full.push({ w, pct, planned, capacity, eventHours });
      }
    }
    if (full.length === 1) {
      const f = full[0];
      warnings.push({ level: 'warn', kind: 'overloaded', week: f.w,
        text: `Week of ${nice(f.w)} is ${Math.round(f.pct * 100)}% full (${fmtH(f.planned)} of ${fmtH(f.capacity)} available${f.eventHours ? `, after ${fmtH(f.eventHours)} of events` : ''}).` });
    } else if (full.length > 1) {
      warnings.push({ level: 'warn', kind: 'overloaded', week: full.map(f => f.w).join(),
        text: `${full.length} weeks are almost completely full: ${full.map(f => `week of ${nice(f.w)} (${Math.round(f.pct * 100)}%)`).join(', ')}. Any surprise could push work late.` });
    }
    const order = { bad: 0, warn: 1 };
    warnings.sort((a, b) => order[a.level] - order[b.level]);
    const capacity = {};
    for (const k in info) capacity[k] = info[k];
    return { today, sessions, warnings, weeks, shortfall, tasks, occByDay, capacity: info };
  }

  /* Give study sessions real clock times, fitted into the gaps between events.
     Returns [{start, end, itemId}] in minutes after midnight. */
  function timeSlots(state, k, daySessions, occsForDay, fromMinute) {
    const win = (state.settings && state.settings.window) || { start: '15:00', end: '22:00' };
    const busy = busyIntervals(occsForDay || expandEvents(state.events, k, k));
    let t = Math.max(toMin(win.start), fromMinute || 0);
    const out = [];
    const ids = Object.keys(daySessions || {});
    ids.forEach((id, n) => {
      let left = daySessions[id] * 60;
      while (left > 0.5) {
        const hit = busy.find(([a, b]) => t >= a && t < b);
        if (hit) { t = hit[1]; continue; }
        const next = busy.find(([a]) => a > t);
        const room = next ? next[0] - t : Infinity;
        const len = Math.min(left, room);
        if (len < 15 && next) { t = next[1]; continue; }
        out.push({ start: t, end: t + len, itemId: id });
        left -= len; t += len;
      }
      if (n < ids.length - 1) t += 10; // short break between subjects
    });
    return out;
  }

  // Sessions that were planned for past days but never checked off.
  function findMissed(lastPlan, log, today) {
    if (!lastPlan || !lastPlan.sessions || !lastPlan.date || lastPlan.date >= today) return [];
    const missed = [];
    for (const k in lastPlan.sessions) {
      if (k < lastPlan.date || k >= today) continue;
      for (const id in lastPlan.sessions[k]) {
        const did = (log || []).filter(l => l.date === k && l.itemId === id).reduce((s, l) => s + l.hours, 0);
        const miss = round(lastPlan.sessions[k][id] - did);
        if (miss > 0) missed.push({ date: k, itemId: id, hours: miss });
      }
    }
    return missed;
  }

  // ---------- Google Calendar export (.ics) ----------
  function toICS(state, plan) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const esc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const fold = l => { const out = []; while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); } out.push(l); return out.join('\r\n'); };
    const dt = (k, mins) => { const d = fromKey(k); d.setHours(0, Math.round(mins), 0, 0); return toKey(d).replace(/-/g, '') + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00'; };
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Big Planner//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Study Plan'];
    const task = id => plan.tasks.find(i => i.id === id);
    const cls = id => (state.classes || []).find(c => c.id === id) || { name: '' };
    let n = 0;
    Object.keys(plan.sessions).sort().forEach(k => {
      timeSlots(state, k, plan.sessions[k], plan.occByDay[k] || []).forEach(s => {
        const it = task(s.itemId); if (!it) return;
        L.push('BEGIN:VEVENT', 'UID:study-' + k + '-' + it.id + '-' + (n++) + '@bigplanner', 'DTSTAMP:' + stamp,
          'DTSTART:' + dt(k, s.start), 'DTEND:' + dt(k, s.end),
          fold('SUMMARY:' + esc(`Study: ${cls(it.classId).name} – ${it.title}`)),
          fold('DESCRIPTION:' + esc(`${fmtH(round((s.end - s.start) / 60))} toward "${it.title}" (due ${nice(it.due)})`)), 'END:VEVENT');
      });
    });
    plan.tasks.filter(i => !i.done && !i.fromEvent && i.due >= plan.today).forEach(it => {
      L.push('BEGIN:VEVENT', 'UID:due-' + it.id + '@bigplanner', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + it.due.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + addDays(it.due, 1).replace(/-/g, ''),
        fold('SUMMARY:' + esc(`DUE: ${cls(it.classId).name} – ${it.title}`)), 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.join('\r\n') + '\r\n';
  }

  // ---------- Google Calendar import (.ics) ----------
  const ICS_DAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  function parseICS(text, opts) {
    opts = opts || {};
    const from = opts.from || todayKey(), to = opts.to || addDays(from, 120);
    const lines = String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    const out = [];
    let cur = null;
    const unesc = s => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
    const parseDT = (params, v) => {
      if (/VALUE=DATE(?!-)/i.test(params) || /^\d{8}$/.test(v)) return { date: v.slice(0, 4) + '-' + v.slice(4, 6) + '-' + v.slice(6, 8), allDay: true };
      const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?(Z)?$/.exec(v);
      if (!m) return null;
      let d = m[7] ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
      return { date: toKey(d), time: pad(d.getHours()) + ':' + pad(d.getMinutes()), allDay: false };
    };
    for (const line of lines) {
      if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
      if (line === 'END:VEVENT') {
        if (cur && cur.start) {
          const ev = { title: cur.summary || 'Event', date: cur.start.date, allDay: cur.start.allDay,
            start: cur.start.allDay ? '' : cur.start.time, end: cur.start.allDay ? '' : (cur.end && cur.end.time) || cur.start.time };
          if (!ev.allDay && cur.end && cur.end.date !== cur.start.date) ev.end = '23:59';
          if (cur.rrule) {
            const r = {}; cur.rrule.split(';').forEach(p => { const [a, b] = p.split('='); r[a] = b; });
            if (r.FREQ === 'WEEKLY' || r.FREQ === 'DAILY') {
              const days = r.FREQ === 'DAILY' ? [0, 1, 2, 3, 4, 5, 6]
                : (r.BYDAY ? r.BYDAY.split(',').map(x => ICS_DAYS[x.slice(-2)]).filter(x => x != null) : [fromKey(ev.date).getDay()]);
              ev.repeat = { days, until: r.UNTIL ? r.UNTIL.slice(0, 4) + '-' + r.UNTIL.slice(4, 6) + '-' + r.UNTIL.slice(6, 8) : '' };
            }
          }
          const keep = ev.repeat ? (!ev.repeat.until || ev.repeat.until >= from) && ev.date <= to : ev.date >= from && ev.date <= to;
          if (keep && !cur.cancelled) out.push(ev);
        }
        cur = null; continue;
      }
      if (!cur) continue;
      const i = line.indexOf(':'); if (i < 0) continue;
      const head = line.slice(0, i), val = line.slice(i + 1);
      const name = head.split(';')[0].toUpperCase();
      if (name === 'SUMMARY') cur.summary = unesc(val);
      else if (name === 'DTSTART') cur.start = parseDT(head, val.trim());
      else if (name === 'DTEND') cur.end = parseDT(head, val.trim());
      else if (name === 'RRULE') cur.rrule = val.trim();
      else if (name === 'STATUS' && /CANCELLED/i.test(val)) cur.cancelled = true;
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  function round(x) { return Math.round(x * 100) / 100; }
  function fmtH(h) { h = round(h); return (h === 1 ? '1 hr' : h + ' hrs'); }

  const api = { toKey, fromKey, addDays, diffDays, weekStart, todayKey, nice, TYPES, classify, findDates, parseSyllabus,
    parseWeights, applyWeights, toMin, fromMin, fmtTime, expandEvents, describeRepeat, dayCapacity, tasksOf,
    buildPlan, timeSlots, findMissed, toICS, parseICS, fmtH, round, DOW_SHORT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Planner = api;
})(this);
