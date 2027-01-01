const { queryDatabaseAll, getPlainText } = require('./notion');
const { isTrainingOnly } = require('./training');
const { id: configId } = require('./ids');
const qi = require('./qi-rm');

// KPIs tab: counts for one calendar year, read from where each activity
// is already recorded. Nothing here writes. Each section is its own
// request (get-kpis?section=...) so a slow or unreachable source only
// blanks its own card. Residents appear as initials only.
//
//   exceptional   Daily progress notes: Exceptional Day answers (Yes)
//   outings       Daily progress notes: "Did they go out into the community today?"
//   interviews    Liaison resident interviews + quarterly Client Satisfaction Interviews
//   checkins      Liaison on-site visits (Sponsor Site Visit = sponsor, Group Home Site Visit = DSP)
//   staffVoice    Staff Voice (Concerns Tracker): recommendations, implemented, response time
//   qi            Risk Tool > Improvement Items completed, by location
//   caps          Risk Tool > CAP Tracker citations, by location
//   training      Training Modules developed, and completed by DSPs and sponsors
//   pipeline      ASRS Growth > Referrals, by branch

const SECTIONS = ['exceptional', 'outings', 'interviews', 'checkins', 'staffVoice', 'qi', 'caps', 'training', 'pipeline'];

// The Staff Voice database belongs to asrscompliance.com; the app only reads it.
const CONCERNS_DS_ID = configId('CONCERNS_TRACKER_DS_ID');
const REFERRALS_DS_ID = configId('REFERRALS_DS_ID');

function httpError(status, message) { const e = new Error(message); e.statusCode = status; return e; }
function emptyMonths() { return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; }
function d10(s) { return String(s || '').slice(0, 10); }
function monthIndex(iso) { return Number(String(iso).slice(5, 7)) - 1; }
function sum(a) { return a.reduce(function (t, n) { return t + n; }, 0); }
function sameLoc(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }

// The year's bounds, and "to date" when it's the current year.
function yearBounds(year, today) {
  const start = year + '-01-01';
  const end = year + '-12-31';
  const t = today || qi.todayIso();
  return { year: year, start: start, end: end, asOf: t < end ? t : end, current: t >= start && t <= end };
}
function inYear(iso, b) { const d = d10(iso); return !!d && d >= b.start && d <= b.asOf; }

function dateRange(property, b) {
  return [{ property: property, date: { on_or_after: b.start } }, { property: property, date: { on_or_before: b.asOf } }];
}

function orLocations(locations) {
  if (locations.length === 1) return { property: 'Location', select: { equals: locations[0] } };
  return { or: locations.map(function (l) { return { property: 'Location', select: { equals: l } }; }) };
}

// Whole days between two yyyy-mm-dd dates.
function daysBetween(a, b) { return Math.round((Date.parse(d10(b) + 'T12:00:00Z') - Date.parse(d10(a) + 'T12:00:00Z')) / 86400000); }

// ---------- Daily progress notes ----------

async function residentRows(locations) {
  const med = require('./medical-appointments');
  const out = [];
  for (const loc of locations) {
    const rs = await med.residentsForLocation(loc).catch(function () { return []; });
    rs.forEach(function (r) { out.push({ location: loc, resident: r }); });
  }
  return out;
}

function rowFor(rows, location, resident) {
  let row = rows.find(function (x) { return sameLoc(x.location, location) && x.resident.toLowerCase() === String(resident).toLowerCase(); });
  if (!row) { row = { location: location, resident: resident, months: emptyMonths(), current: false }; rows.push(row); }
  return row;
}

async function exceptional(locations, b) {
  const dpn = require('./daily-progress-notes');
  const seed = await residentRows(locations);
  const rows = seed.map(function (r) { return { location: r.location, resident: r.resident, months: emptyMonths(), answered: 0, tracked: false, current: true }; });
  await Promise.all(locations.map(async function (loc) {
    const answers = await dpn.exceptionalAnswers(loc, b.start, b.asOf);
    answers.forEach(function (a) {
      if (!a.resident || !inYear(a.date, b)) return;
      const row = rowFor(rows, loc, a.resident);
      row.tracked = true;
      if (row.answered == null) row.answered = 0;
      if (a.value) row.answered++;
      if (a.value === 'Yes') row.months[monthIndex(a.date)]++;
    });
  }));
  rows.forEach(function (r) { r.total = sum(r.months); });
  sortRows(rows);
  return {
    rows: rows,
    total: sum(rows.map(function (r) { return r.total; })),
    notTracked: rows.filter(function (r) { return !r.tracked && r.current; }).map(function (r) { return r.resident + ' · ' + r.location; }),
    note: 'Counts days a daily note answered Yes to the resident\u2019s Exceptional Day question. Residents without that question on their daily note aren\u2019t tracked.'
  };
}

async function outings(locations, b) {
  const seed = await residentRows(locations);
  const rows = seed.map(function (r) { return { location: r.location, resident: r.resident, months: emptyMonths(), chosen: 0, smallGroup: 0, current: true }; });
  const notesDs = configId('DAILY_PROGRESS_NOTES_DB_ID');
  const pages = await queryDatabaseAll(notesDs, { and: [orLocations(locations), { property: 'Active', checkbox: { equals: true } },
    { property: 'Community Outing', select: { equals: 'Yes' } }].concat(dateRange('Date', b)) });
  pages.forEach(function (p) {
    const date = d10(getPlainText(p.properties['Date']));
    const resident = getPlainText(p.properties['Resident Initials']);
    if (!resident || !inYear(date, b)) return;
    const row = rowFor(rows, getPlainText(p.properties['Location']), resident);
    if (row.chosen == null) { row.chosen = 0; row.smallGroup = 0; }
    row.months[monthIndex(date)]++;
    const by = getPlainText(p.properties['Outing Chosen By']);
    if (by === 'Resident chose' || by === 'Chose together') row.chosen++;
    if (getPlainText(p.properties['Outing Small Group']) === 'Yes') row.smallGroup++;
  });
  rows.forEach(function (r) { r.total = sum(r.months); });
  sortRows(rows);
  return {
    rows: rows,
    total: sum(rows.map(function (r) { return r.total; })),
    note: 'Days the daily note says the resident went out into the community. "Their choice" counts outings the resident chose or chose together with staff.'
  };
}

function sortRows(rows) {
  rows.sort(function (a, b) { return a.location === b.location ? (a.resident < b.resident ? -1 : 1) : (a.location < b.location ? -1 : 1); });
}

// ---------- Interviews and satisfaction ----------

async function interviews(locations, b) {
  const qn = require('./questionnaires');
  const seed = await residentRows(locations);
  const rows = seed.map(function (r) { return { location: r.location, resident: r.resident, interviews: 0, satisfaction: 0, last: '' }; });
  const find = function (loc, res) {
    let row = rows.find(function (x) { return sameLoc(x.location, loc) && x.resident.toLowerCase() === String(res).toLowerCase(); });
    if (!row) { row = { location: loc, resident: res, interviews: 0, satisfaction: 0, last: '' }; rows.push(row); }
    return row;
  };
  const responses = (await queryDatabaseAll(qn.RESPONSES_DB_ID, { and: [orLocations(locations), { property: 'Active', checkbox: { equals: true } },
    { property: 'Audience', select: { equals: 'Resident' } }].concat(dateRange('Submitted At', b)) })).map(qn.responseFromPage);
  responses.forEach(function (r) {
    if (!r.resident || !inYear(r.submittedAt, b)) return;
    const row = find(r.location, r.resident);
    row.interviews++;
    if (d10(r.submittedAt) > row.last) row.last = d10(r.submittedAt);
  });
  let satisfactionError = '';
  const qrDs = process.env.QUARTERLY_REPORTING_DB_ID;
  if (qrDs) {
    try {
      const pages = await queryDatabaseAll(qrDs, { and: [orLocations(locations), { property: 'Active', checkbox: { equals: true } },
        { property: 'Step Key', select: { equals: 'ClientSatisfactionInterview' } }, { property: 'Done', checkbox: { equals: true } }] });
      pages.forEach(function (p) {
        const when = d10(getPlainText(p.properties['Last Updated Date'])) || d10(getPlainText(p.properties['Quarter Start Date']));
        if (!inYear(when, b)) return;
        find(getPlainText(p.properties['Location']), getPlainText(p.properties['Resident Initials'])).satisfaction++;
      });
    } catch (e) { satisfactionError = 'Quarterly Client Satisfaction Interviews couldn\u2019t be read (' + (e.message || 'error').slice(0, 120) + ').'; }
  }
  sortRows(rows);
  return {
    rows: rows,
    interviews: sum(rows.map(function (r) { return r.interviews; })),
    satisfaction: sum(rows.map(function (r) { return r.satisfaction; })),
    problems: satisfactionError ? [satisfactionError] : [],
    note: 'Monthly resident interviews submitted from the Liaison app, and quarterly Client Satisfaction Interviews marked done in Quarterly Reporting.'
  };
}

// ---------- In-person check-ins ----------

async function checkins(locations, b) {
  const lz = require('./liaison');
  const visits = (await queryDatabaseAll(lz.VISITS_DB_ID, { and: [orLocations(locations), { property: 'Active', checkbox: { equals: true } },
    { property: 'Type', select: { equals: lz.TYPES.visit } }, { property: 'Status', select: { equals: 'Completed' } }].concat(dateRange('Visit Date', b)) }))
    .map(lz.visitFromPage);
  const byLoc = {};
  locations.forEach(function (l) { byLoc[l] = { location: l, sponsor: emptyMonths(), dsp: emptyMonths(), flagged: 0 }; });
  visits.forEach(function (v) {
    if (!inYear(v.visitDate, b)) return;
    const row = byLoc[v.location] || (byLoc[v.location] = { location: v.location, sponsor: emptyMonths(), dsp: emptyMonths(), flagged: 0 });
    const who = v.template === lz.TEMPLATES.groupVisit ? 'dsp' : 'sponsor';
    row[who][monthIndex(v.visitDate)]++;
    if (v.locationCheck === 'Too far away' || v.locationCheck === 'Location not shared') row.flagged++;
  });
  const rows = Object.keys(byLoc).sort().map(function (k) {
    const r = byLoc[k];
    r.sponsorTotal = sum(r.sponsor); r.dspTotal = sum(r.dsp);
    return r;
  });
  return {
    rows: rows,
    sponsor: sum(rows.map(function (r) { return r.sponsorTotal; })),
    dsp: sum(rows.map(function (r) { return r.dspTotal; })),
    flagged: sum(rows.map(function (r) { return r.flagged; })),
    note: 'Completed on-site visits in the Liaison app. A Sponsor Site Visit counts as a sponsor check-in; a Group Home Site Visit counts as a DSP check-in. "Location not confirmed" counts visits the phone\u2019s location didn\u2019t place at the home.'
  };
}

// ---------- Staff Voice ----------

// The first "[date] response" entry in Admin Response.
function firstResponseDate(text) {
  const m = String(text || '').match(/\[([^\]]+)\]/);
  if (!m) return '';
  const s = m[1].trim();
  let x = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (x) return x[1] + '-' + x[2] + '-' + x[3];
  x = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (x) { const y = x[3].length === 2 ? '20' + x[3] : x[3]; return y + '-' + x[1].padStart(2, '0') + '-' + x[2].padStart(2, '0'); }
  const t = Date.parse(s);
  if (isNaN(t)) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(t));
}

function staffVoiceRow(p) {
  const r = p.properties;
  const pick = function (name) { return r[name] ? getPlainText(r[name]) : ''; };
  const submitted = d10(pick('Date Submitted')) || d10(p.created_time);
  return {
    code: pick('Tracking Code'), type: pick('Type'), location: pick('Location'), category: pick('Category'), status: pick('Status'),
    submitted: submitted, firstResponse: firstResponseDate(pick('Admin Response')),
    implemented: !!(r['Implemented'] && r['Implemented'].checkbox), implementedDate: d10(pick('Implemented Date'))
  };
}

async function staffVoice(locations, b) {
  if (!CONCERNS_DS_ID) throw httpError(500, 'The Staff Voice database ID is not set.');
  const today = qi.todayIso();
  const all = (await queryDatabaseAll(CONCERNS_DS_ID, null)).map(staffVoiceRow).filter(function (x) {
    return inYear(x.submitted, b) && locations.some(function (l) { return sameLoc(l, x.location); });
  });
  const groups = {};
  locations.forEach(function (l) { groups[l] = { location: l, recommendations: 0, implemented: 0, concerns: 0, recDays: [], conDays: [] }; });
  const waiting = [];
  all.forEach(function (x) {
    const g = groups[locations.find(function (l) { return sameLoc(l, x.location); })];
    const isRec = x.type === 'Recommendation';
    if (isRec) { g.recommendations++; if (x.implemented) g.implemented++; } else g.concerns++;
    if (x.firstResponse) (isRec ? g.recDays : g.conDays).push(Math.max(0, daysBetween(x.submitted, x.firstResponse)));
    else if (x.status !== 'Resolved') waiting.push({ code: x.code, type: x.type || 'Concern', location: g.location, submitted: x.submitted, days: Math.max(0, daysBetween(x.submitted, today)) });
  });
  const avg = function (a) { return a.length ? Math.round(sum(a) / a.length * 10) / 10 : null; };
  const rows = Object.keys(groups).sort().map(function (k) {
    const g = groups[k];
    return { location: g.location, recommendations: g.recommendations, implemented: g.implemented, concerns: g.concerns,
      recAvgDays: avg(g.recDays), conAvgDays: avg(g.conDays), recResponded: g.recDays.length, conResponded: g.conDays.length };
  });
  const allRec = [].concat.apply([], Object.keys(groups).map(function (k) { return groups[k].recDays; }));
  const allCon = [].concat.apply([], Object.keys(groups).map(function (k) { return groups[k].conDays; }));
  waiting.sort(function (a, b2) { return b2.days - a.days; });
  return {
    rows: rows,
    recommendations: sum(rows.map(function (r) { return r.recommendations; })),
    implemented: sum(rows.map(function (r) { return r.implemented; })),
    concerns: sum(rows.map(function (r) { return r.concerns; })),
    recAvgDays: avg(allRec), conAvgDays: avg(allCon),
    waiting: waiting,
    note: 'From the Staff Voice posters (asrscompliance.com). Response time is the days from submission to the first dated reply in Admin Response. Mark a recommendation put into place with Implemented (and Implemented Date) in the Concerns Tracker.'
  };
}

// ---------- Risk Tracking Tool (QI & RM tabs) ----------

async function qiWorkbook(b) {
  const qr = require('./qi-report');
  const qt = require('./qi-tool');
  const rt = require('./risk-tool');
  const month = b.asOf.slice(0, 7);
  const info = await qr.reportInfo(month);
  if (info.qiToolLink) {
    const t = await qt.loadQiTool(info.qiToolLink);
    if (qt.hasQiTabs(t.wb)) return t;
  }
  const t = await rt.loadRiskTool(info.riskToolLink);
  if (!qt.hasQiTabs(t.wb)) throw httpError(400, 'No workbook with the QI & RM tabs is linked. Add the "QI & RM tabs workbook" link on the QI & RM tab\u2019s Monthly report.');
  return t;
}

function headerCol(h, re) { return (h || []).findIndex(function (x) { return re.test(String(x == null ? '' : x).replace(/\s+/g, ' ').trim()); }); }

async function qiItems(locations, b, allLocations) {
  const { excelDate } = require('./xlsx');
  const tool = await qiWorkbook(b);
  const rows = tool.wb.sheet('Improvement Items') || [];
  const h = rows[0] || [];
  const c = { id: headerCol(h, /^id$/i), title: headerCol(h, /^improvement/i), status: headerCol(h, /^status/i), completed: headerCol(h, /^completed/i),
    source: headerCol(h, /^source$/i), loc: headerCol(h, /^location/i) };
  const counts = {};
  locations.forEach(function (l) { counts[l] = 0; });
  let agencyWide = 0;
  const items = [];
  rows.slice(1).forEach(function (r) {
    const status = String(r[c.status] || '').trim();
    const done = c.completed >= 0 ? excelDate(r[c.completed]) : '';
    if (!/^completed$/i.test(status) || !inYear(done, b) || !String(r[c.title] || '').trim()) return;
    const where = String(c.loc >= 0 ? r[c.loc] || '' : '');
    const flat = where.toLowerCase().replace(/[^a-z]/g, '');
    const named = allLocations.filter(function (l) { return flat.indexOf(l.toLowerCase().replace(/[^a-z]/g, '')) !== -1; });
    const mine = named.filter(function (l) { return locations.indexOf(l) !== -1; });
    if (named.length && !mine.length) return;
    if (mine.length) mine.forEach(function (l) { counts[l]++; }); else agencyWide++;
    items.push({ id: String(r[c.id] || '').trim(), title: String(r[c.title]).trim(), completed: done, source: String(r[c.source] || '').trim(), where: mine.join(', ') || 'Agency-wide' });
  });
  items.sort(function (a, b2) { return a.completed < b2.completed ? 1 : -1; });
  return {
    workbook: tool.name,
    rows: Object.keys(counts).sort().map(function (l) { return { location: l, completed: counts[l] }; }),
    agencyWide: agencyWide,
    total: items.length,
    items: items,
    note: 'Improvement Items with Status Completed and a Completed date this year. An item whose Location / service names no home counts as agency-wide.'
  };
}

async function caps(locations, b) {
  const qt = require('./qi-tool');
  const tool = await qiWorkbook(b);
  const yearEnd = { start: b.start, asOf: b.end };
  const byLoc = {};
  locations.forEach(function (l) { byLoc[l] = { location: l, citations: 0, repeat: 0, open: 0, closed: 0, inspections: {} }; });
  qt.capRows(tool.wb).forEach(function (i) {
    if (!inYear(i.inspectionDate, yearEnd)) return;
    const loc = locations.find(function (l) { return sameLoc(l, i.location); });
    if (!loc) return;
    const g = byLoc[loc];
    g.citations++;
    if (i.repeat) g.repeat++;
    if (i.status === 'Closed') g.closed++; else g.open++;
    g.inspections[i.inspectionDate] = true;
  });
  const rows = Object.keys(byLoc).sort().map(function (k) {
    const g = byLoc[k];
    return { location: g.location, citations: g.citations, repeat: g.repeat, open: g.open, closed: g.closed, inspections: Object.keys(g.inspections).length };
  });
  return {
    workbook: tool.name,
    rows: rows,
    total: sum(rows.map(function (r) { return r.citations; })),
    note: 'DBHDS citations in the Risk Tool\u2019s CAP Tracker, by the inspection date\u2019s year. Fewer is better.'
  };
}

// ---------- Training modules ----------

async function training(locations, b) {
  const tm = require('./training-modules');
  const modulePages = await queryDatabaseAll(configId('MODULES_DB_ID'));
  const developed = modulePages.filter(function (p) { return inYear(d10(p.created_time), b); }).map(function (p) {
    const m = tm.moduleFromPage(p);
    return { title: m.title, status: m.status, created: d10(p.created_time) };
  }).sort(function (a, c) { return a.created < c.created ? -1 : 1; });
  const assignments = (await tm.listAssignments({ property: 'Status', select: { equals: 'Completed' } })).filter(function (a) {
    return !a.isPath && inYear(a.completedAt, b) && (!a.location || locations.some(function (l) { return sameLoc(l, a.location); }));
  });
  const byLoc = {};
  const ensure = function (l) { return byLoc[l] || (byLoc[l] = { location: l, dsp: 0, sponsor: 0, other: 0, months: emptyMonths() }); };
  locations.forEach(ensure);
  assignments.forEach(function (a) {
    const g = ensure(locations.find(function (l) { return sameLoc(l, a.location); }) || 'No location');
    const role = String(a.role || '').toLowerCase();
    if (role === 'dsp') g.dsp++; else if (role === 'sponsor') g.sponsor++; else g.other++;
    g.months[monthIndex(a.completedAt)]++;
  });
  const rows = Object.keys(byLoc).sort().map(function (k) { return byLoc[k]; });
  return {
    developed: developed,
    developedTotal: developed.length,
    rows: rows,
    dsp: sum(rows.map(function (r) { return r.dsp; })),
    sponsor: sum(rows.map(function (r) { return r.sponsor; })),
    completed: assignments.length,
    note: 'Modules developed = modules added to Training Modules this year. Completed = module assignments finished this year, by the person\u2019s role.'
  };
}

// ---------- Pipeline ----------

const OPEN_STATUSES = ['Received', 'Screening', 'Tour or interview'];
const WON_STATUSES = ['Accepted', 'Moved in or started'];

async function pipeline(locations, b) {
  if (!REFERRALS_DS_ID) throw httpError(500, 'The Referrals database ID is not set.');
  const pages = await queryDatabaseAll(REFERRALS_DS_ID, null);
  const branches = { Clients: null, DSPs: null, Sponsors: null };
  Object.keys(branches).forEach(function (k) { branches[k] = { branch: k, received: 0, open: 0, results: 0, closed: 0, months: emptyMonths() }; });
  pages.forEach(function (p) {
    const r = p.properties;
    const branch = getPlainText(r['Branch']);
    const g = branches[branch];
    if (!g) return;
    const status = (r['Status'] && r['Status'].status && r['Status'].status.name) || getPlainText(r['Status']) || 'Received';
    const received = d10(getPlainText(r['Date received'])) || d10(p.created_time);
    const result = d10(getPlainText(r['Result date']));
    if (inYear(received, b)) { g.received++; g.months[monthIndex(received)]++; }
    if (OPEN_STATUSES.indexOf(status) !== -1) g.open++;
    if (WON_STATUSES.indexOf(status) !== -1 && inYear(result || received, b)) g.results++;
    if ((status === 'Not a fit' || status === 'Withdrew') && inYear(received, b)) g.closed++;
  });
  return {
    rows: Object.keys(branches).map(function (k) { return branches[k]; }),
    note: 'ASRS Growth > Referrals, agency-wide. Received = new this year; Open = still Received, Screening or Tour/interview today; Results = accepted, moved in or started this year.'
  };
}

// ---------- entry ----------

const TRAINING_PIPELINE = {
  rows: ['Clients', 'DSPs', 'Sponsors'].map(function (k) { return { branch: k, received: 0, open: 0, results: 0, closed: 0, months: emptyMonths() }; }),
  note: 'Training account: the referral pipeline is agency-wide, so it is not shown here.'
};

const HANDLERS = { exceptional: exceptional, outings: outings, interviews: interviews, checkins: checkins, staffVoice: staffVoice, qi: qiItems, caps: caps, training: training, pipeline: pipeline };

async function section(name, opts) {
  if (SECTIONS.indexOf(name) === -1) throw httpError(400, 'Unknown KPI section.');
  const year = Number(opts.year);
  const thisYear = Number(qi.todayIso().slice(0, 4));
  if (!(year >= 2024 && year <= thisYear)) throw httpError(400, 'Choose a year from 2024 to ' + thisYear + '.');
  const granted = opts.locations || [];
  if (!granted.length) throw httpError(403, 'No locations are granted to this account.');
  let locations = granted.slice().sort();
  if (opts.location) {
    const pick = granted.find(function (l) { return sameLoc(l, opts.location); });
    if (!pick) throw httpError(403, 'That location isn\u2019t granted to this account.');
    locations = [pick];
  }
  const b = yearBounds(year, opts.today);
  // A training-only account sees its training home alone: the agency-wide
  // parts (the referral pipeline, QI items that name no home) stay hidden.
  if (isTrainingOnly(granted) && name === 'pipeline') return Object.assign({ section: name, year: year, start: b.start, asOf: b.asOf, current: b.current, locations: locations }, TRAINING_PIPELINE);
  const data = await HANDLERS[name](locations, b, granted.slice().sort());
  if (isTrainingOnly(granted) && name === 'qi') {
    data.items = data.items.filter(function (i) { return i.where !== 'Agency-wide'; });
    data.total = data.items.length;
    data.agencyWide = 0;
  }
  return Object.assign({ section: name, year: year, start: b.start, asOf: b.asOf, current: b.current, locations: locations }, data);
}

module.exports = { SECTIONS, section, yearBounds, firstResponseDate, staffVoiceRow, daysBetween };
