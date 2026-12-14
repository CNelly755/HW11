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
    other:        { label: 'Other',        hours: 1,  lead: 3,  perDay: 2, major: false }
  };

  // Order matters: the first rule that matches wins.
  const RULES = [
    { re: /\bfinal\s+(exam|test)\b|\bfinal\b(?!\s*(paper|project|essay|report|draft|presentation))/i, type: 'exam', hours: 12 },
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

  // ---------- Scheduler ----------
  /* state = { classes:[{id,name,color}], items:[{id,classId,title,type,due,hours,doneHours,done}],
               settings:{ hours:[sun..sat], skip:{dateKey:true} }, log:[{itemId,date,hours}] } */
  function buildPlan(state, today, opts) {
    today = today || todayKey();
    opts = opts || {};
    const horizon = opts.horizon || 120;
    const settings = state.settings;
    const log = state.log || [];
    const loggedOn = (k, itemId) => log.filter(l => l.date === k && (itemId == null || l.itemId === itemId)).reduce((s, l) => s + l.hours, 0);

    const cap = {};
    const baseOf = k => ((settings.skip && settings.skip[k]) ? 0 : Number(settings.hours[fromKey(k).getDay()]) || 0);
    const capOf = k => {
      if (!(k in cap)) {
        let h = (settings.skip && settings.skip[k]) ? 0 : Number(settings.hours[fromKey(k).getDay()]) || 0;
        if (k === today) h -= loggedOn(k);
        cap[k] = Math.max(0, h);
      }
      return cap[k];
    };
    const sessions = {};      // dateKey -> {itemId: hours}
    const warnings = [];
    const shortfall = {};

    const classOf = id => state.classes.find(c => c.id === id) || { name: '?' };
    const active = state.items.filter(i => !i.done);

    // Overdue things can't be planned — flag them.
    active.filter(i => i.due < today && (i.hours - (i.doneHours || 0)) > 0).forEach(i =>
      warnings.push({ level: 'bad', kind: 'overdue', itemId: i.id, text: `"${i.title}" (${classOf(i.classId).name}) was due ${nice(i.due)} and isn't marked done.` }));

    // Earliest deadline first: the item due soonest gets first pick of study time.
    const todo = active
      .filter(i => i.due >= today && i.due <= addDays(today, horizon))
      .map(i => ({ item: i, need: Math.max(0, round(i.hours - (i.doneHours || 0))) }))
      .filter(x => x.need > 0)
      .sort((a, b) => (a.item.due < b.item.due ? -1 : a.item.due > b.item.due ? 1 : a.need - b.need)); // same day: finish the smaller task first

    for (const t of todo) {
      const it = t.item;
      const ty = TYPES[it.type] || TYPES.other;
      const end = it.due > today ? addDays(it.due, -1) : today; // finish the day before it's due
      const lead = Math.max(ty.lead, Math.ceil(t.need / ty.perDay) + 1);
      let start = addDays(end, -(lead - 1));
      if (start < today) start = today;
      const alloc = {};
      // Pick study days. Inside the item's normal window, the emptiest day wins (this spreads work out
      // instead of cramming). Days before the window are allowed too, but with a penalty per day early,
      // so work only moves earlier when the window is getting full (= a crunch is coming).
      const place = (perDay, allowEarly) => {
        const days = [];
        for (let k = today; k <= end; k = addDays(k, 1)) days.push(k);
        while (t.need > 0.001) {
          const chunk = t.need >= 1 ? 1 : 0.5;
          let best = null, bestScore = -Infinity;
          for (const k of days) {
            const early = k < start ? diffDays(k, start) : 0;
            if (early && !allowEarly) continue;
            const room = Math.min(capOf(k), perDay - (alloc[k] || 0));
            if (room < chunk - 1e-9) continue;
            const base = baseOf(k) || 1;
            const score = capOf(k) / base - 0.06 * early - (alloc[k] ? 0.15 : 0);
            if (score > bestScore + 1e-9) { best = k; bestScore = score; }
          }
          if (!best) break;
          alloc[best] = (alloc[best] || 0) + chunk;
          cap[best] = capOf(best) - chunk;
          t.need = round(t.need - chunk);
        }
      };
      place(ty.perDay, true);            // 1) normal: spread, moving earlier only if needed
      if (t.need > 0) place(24, true);   // 2) last resort: longer sessions
      for (const k in alloc) { (sessions[k] = sessions[k] || {})[it.id] = alloc[k]; }
      if (t.need > 0) {
        shortfall[it.id] = t.need;
        warnings.push({ level: 'bad', kind: 'impossible', itemId: it.id,
          text: `Not enough time for "${it.title}" (${classOf(it.classId).name}): ${fmtH(t.need)} short before ${nice(it.due)}. Add study hours, start earlier, or lower the estimate.` });
      }
    }

    // ---- Week-by-week load + crunch detection ----
    const weeks = [];
    const firstWeek = weekStart(today);
    const lastDue = active.reduce((m, i) => (i.due > m ? i.due : m), today);
    const lastWeek = weekStart(lastDue < addDays(today, 28) ? addDays(today, 28) : lastDue);
    for (let w = firstWeek; w <= lastWeek && weeks.length < 30; w = addDays(w, 7)) {
      let planned = 0, capacity = 0;
      for (let i = 0; i < 7; i++) {
        const k = addDays(w, i);
        if (k < today) continue;
        const base = (settings.skip && settings.skip[k]) ? 0 : Number(settings.hours[fromKey(k).getDay()]) || 0;
        capacity += k === today ? Math.max(0, base - loggedOn(k)) : base;
        if (sessions[k]) for (const id in sessions[k]) planned += sessions[k][id];
      }
      const due = active.filter(i => weekStart(i.due) === w);
      const majors = due.filter(i => (TYPES[i.type] || TYPES.other).major);
      const wk = { start: w, planned: round(planned), capacity: round(capacity), due, majors, level: 'ok' };
      const pct = capacity ? planned / capacity : (planned ? 1 : 0);
      const crunch = majors.length >= 3 || (majors.length >= 2 && due.length >= 4) || due.length >= 6;
      if (crunch || pct >= 0.9) wk.level = 'bad'; else if (majors.length >= 2 || pct >= 0.7) wk.level = 'warn';
      weeks.push(wk);
      if (crunch) {
        const ahead = diffDays(weekStart(today), w) / 7;
        warnings.push({ level: 'warn', kind: 'crunch', week: w,
          text: `Crunch week ${ahead === 0 ? '(this week)' : ahead === 1 ? '(next week)' : `in ${ahead} weeks`} — week of ${nice(w)}: ${due.length} things due, including ${majors.map(m => `"${m.title}"`).join(', ')}. Work for these has been moved earlier.` });
      } else if (pct >= 0.9 && planned > 0 && capacity >= 6) {
        warnings.push({ level: 'warn', kind: 'overloaded', week: w,
          text: `Week of ${nice(w)} is ${Math.round(pct * 100)}% full (${fmtH(planned)} of ${fmtH(capacity)} available).` });
      }
    }
    const order = { bad: 0, warn: 1 };
    warnings.sort((a, b) => order[a.level] - order[b.level]);
    return { today, sessions, warnings, weeks, shortfall };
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
  function toICS(state, plan, startTime) {
    const [sh, sm] = (startTime || '18:00').split(':').map(Number);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const esc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const fold = l => { const out = []; while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); } out.push(l); return out.join('\r\n'); };
    const dt = (k, mins) => { const d = fromKey(k); d.setHours(0, mins, 0, 0); return toKey(d).replace(/-/g, '') + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00'; };
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Study Planner//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Study Plan'];
    const item = id => state.items.find(i => i.id === id);
    const cls = id => state.classes.find(c => c.id === id) || { name: '' };
    let n = 0;
    Object.keys(plan.sessions).sort().forEach(k => {
      let mins = sh * 60 + sm;
      for (const id in plan.sessions[k]) {
        const it = item(id); if (!it) continue;
        const h = plan.sessions[k][id];
        L.push('BEGIN:VEVENT', 'UID:study-' + k + '-' + id + '-' + (n++) + '@studyplanner', 'DTSTAMP:' + stamp,
          'DTSTART:' + dt(k, mins), 'DTEND:' + dt(k, mins + h * 60),
          fold('SUMMARY:' + esc(`Study: ${cls(it.classId).name} – ${it.title}`)),
          fold('DESCRIPTION:' + esc(`${fmtH(h)} toward "${it.title}" (due ${nice(it.due)})`)), 'END:VEVENT');
        mins += h * 60;
      }
    });
    state.items.filter(i => !i.done && i.due >= plan.today).forEach(it => {
      L.push('BEGIN:VEVENT', 'UID:due-' + it.id + '@studyplanner', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + it.due.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + addDays(it.due, 1).replace(/-/g, ''),
        fold('SUMMARY:' + esc(`DUE: ${cls(it.classId).name} – ${it.title}`)), 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.join('\r\n') + '\r\n';
  }

  function round(x) { return Math.round(x * 100) / 100; }
  function fmtH(h) { h = round(h); return (h === 1 ? '1 hr' : h + ' hrs'); }

  const api = { toKey, fromKey, addDays, diffDays, weekStart, todayKey, TYPES, classify, findDates, parseSyllabus, buildPlan, findMissed, toICS, fmtH, round };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Planner = api;
})(this);
