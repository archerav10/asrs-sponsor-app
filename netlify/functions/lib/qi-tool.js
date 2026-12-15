const drive = require('./google-drive');
const { readXlsx, excelDate } = require('./xlsx');
const qi = require('./qi-rm');
const pol = require('./policies');
const rt = require('./risk-tool');

// The QI & RM tabs of the ASRS Risk Tracking Tool (added December 2026),
// and the policy registers it links to, as data for the Monthly QI & RM
// Status and Compliance Report (ASRS-620-06). The workbook is the one place
// these are kept; the report reads stored cell values only (never a
// formula's result), so it doesn't matter whether the file was last saved
// by Excel or Google Sheets.
//   QI Plan            version in effect, goals, version history
//   QI Objectives      measurable objectives (Active, Draft, Retire at next version)
//   QI Results         one row per objective per month
//   Improvement Items  the issues and opportunities log (ASRS-620-09)
//   CAP Tracker        CAP citations, monthly C / N grid, close-out
//   QI Report Setup    Google Drive links of the policy registers (ASRS-620-08)
// Each register keeps its Policy Index and Document Register, plus a Review
// Log tab where every policy review is logged.

const MONTH_ABBR = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const QI_SHEETS = ['QI Plan', 'QI Objectives', 'QI Results', 'Improvement Items', 'CAP Tracker'];

function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
function key(s) { return norm(s).toLowerCase(); }
function col(row, re) { return (row || []).findIndex(function (h) { return re.test(norm(h)); }); }
function cell(r, i) { return i >= 0 ? r[i] : ''; }
function txt(r, i) { return norm(cell(r, i)); }
function date(r, i) { return i >= 0 ? excelDate(r[i]) : ''; }
function num(v) { return v === '' || v == null || isNaN(Number(v)) ? '' : Number(v); }
function inMonth(iso, m) { return !!iso && String(iso).slice(0, 7) === m; }
function us(iso) { return iso ? qi.usDate(iso) : ''; }

// "Dec 2026", "December 2026", "2026-12", "12/2026", or a date (Excel and
// Sheets turn a typed "Dec 2026" into the date 12/1/2026) -> "2026-12".
function monthKey(v) {
  if (typeof v === 'number') { const d = excelDate(v); return d ? d.slice(0, 7) : ''; }
  const s = norm(v).toLowerCase();
  let m = s.match(/^([a-z]{3})[a-z]*\.?[\s-]+(\d{4})$/);
  if (m && MONTH_ABBR.indexOf(m[1]) !== -1) return m[2] + '-' + String(MONTH_ABBR.indexOf(m[1]) + 1).padStart(2, '0');
  m = s.match(/^(\d{4})-(\d{2})/);
  if (m) return m[1] + '-' + m[2];
  m = s.match(/^(\d{1,2})\/(?:\d{1,2}\/)?(\d{4})$/);
  if (m) return m[2] + '-' + m[1].padStart(2, '0');
  return '';
}

// "12/10/2026 – text" lines in an Updates cell, newest first.
function datedLines(text) {
  return String(text || '').split(/\n+/).map(function (line) {
    const m = line.trim().match(/^(\d{1,2}\/\d{1,2}\/\d{4})\s*[-–—:]?\s*(.*)$/);
    return m ? { date: excelDate(m[1]), text: m[2].trim() } : null;
  }).filter(Boolean).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
}

// ---------- loading ----------

async function loadQiTool(link) {
  const id = rt.fileIdFromLink(link);
  if (!id) throw Object.assign(new Error('No workbook with the QI & RM tabs: paste its Google Drive link in "QI & RM tabs workbook".'), { statusCode: 400 });
  let file;
  try { file = await drive.fileContent(id); } catch (e) {
    throw Object.assign(new Error('Couldn\'t open the QI & RM workbook in Google Drive (' + (e.message || 'error') + ').'), { statusCode: 400 });
  }
  const wb = readXlsx(file.buffer);
  return { id: id, name: file.name, wb: wb };
}

function hasQiTabs(wb) { return !!(wb && wb.sheet('QI Plan') && wb.sheet('QI Objectives')); }
function missingTabs(wb) { return QI_SHEETS.filter(function (s) { return !wb.sheet(s); }); }

// ---------- QI Plan, QI Objectives, QI Results ----------

function planSheet(wb) {
  const rows = wb.sheet('QI Plan') || [];
  const val = function (label) { const r = rows.find(function (x) { return key(x[0]) === label; }); return r ? r[1] : ''; };
  const plan = { version: norm(val('version in effect')), effective: excelDate(val('effective date')), approvedBy: norm(val('approved by')), riskManager: norm(val('risk manager')) };
  const gh = rows.findIndex(function (r) { return /^goal #$/i.test(norm(r[0])); });
  const goals = [];
  if (gh >= 0) {
    const c = { n: 0, name: col(rows[gh], /^goal$/i), tag: col(rows[gh], /^tag/i), ver: col(rows[gh], /^plan version/i), notes: col(rows[gh], /^notes/i) };
    for (let i = gh + 1; i < rows.length; i++) {
      const r = rows[i];
      if (/^version/i.test(norm(r[0]))) break;
      if (!norm(r[0]) && !txt(r, c.name)) continue;
      goals.push({ number: Number(r[0]) || norm(r[0]), name: txt(r, c.name), tag: txt(r, c.tag), planVersion: norm(String(cell(r, c.ver))), notes: txt(r, c.notes) });
    }
  }
  const vh = rows.findIndex(function (r) { return /^version$/i.test(norm(r[0])) && /^effective/i.test(norm(r[1])); });
  const versions = [];
  if (vh >= 0) {
    const c = { eff: col(rows[vh], /^effective/i), sup: col(rows[vh], /^superseded/i), by: col(rows[vh], /^approved/i), ch: col(rows[vh], /changed/i) };
    rows.slice(vh + 1).forEach(function (r) {
      if (!norm(r[0])) return;
      versions.push({ version: norm(String(r[0])), effective: date(r, c.eff), supersededOn: date(r, c.sup), approvedBy: txt(r, c.by), changes: txt(r, c.ch) });
    });
  }
  versions.sort(function (a, b) { return a.effective < b.effective ? 1 : -1; });
  if (!plan.version) {
    const cur = versions.find(function (v) { return !v.supersededOn; });
    if (cur) { plan.version = cur.version; plan.effective = plan.effective || cur.effective; }
  }
  return { plan: plan, goals: goals, versions: versions };
}

function objectivesSheet(wb) {
  const rows = wb.sheet('QI Objectives') || [];
  const h = rows[0] || [];
  const c = {
    code: col(h, /^code/i), goal: col(h, /^goal/i), service: col(h, /^service/i), objective: col(h, /^objective/i), measure: col(h, /^measure/i),
    baseline: col(h, /^baseline$/i), baselineValue: col(h, /^baseline %/i), target: col(h, /^target$/i), targetValue: col(h, /^target %/i),
    targetDate: col(h, /^target date/i), trend: col(h, /^how it is measured/i), source: col(h, /^data source/i), owner: col(h, /^owner/i),
    review: col(h, /^review/i), status: col(h, /^status/i), version: col(h, /^plan version/i), changed: col(h, /^changed on/i), note: col(h, /^change note/i)
  };
  return rows.slice(1).filter(function (r) { return txt(r, c.code) && txt(r, c.objective); }).map(function (r, i) {
    return {
      id: txt(r, c.code) + '|' + txt(r, c.service), code: txt(r, c.code), goalNumber: num(cell(r, c.goal)), service: txt(r, c.service), order: i,
      objective: txt(r, c.objective), measureType: txt(r, c.measure) || 'Count of total', baseline: txt(r, c.baseline), baselineValue: num(cell(r, c.baselineValue)),
      target: txt(r, c.target), targetValue: num(cell(r, c.targetValue)), targetDate: date(r, c.targetDate), trend: txt(r, c.trend) || 'Reach by date',
      dataSource: txt(r, c.source), owner: txt(r, c.owner), review: txt(r, c.review), status: txt(r, c.status) || 'Active',
      planVersion: norm(String(cell(r, c.version))), updatedDate: date(r, c.changed), draftNote: txt(r, c.note)
    };
  });
}

function resultsSheet(wb) {
  const rows = wb.sheet('QI Results') || [];
  const h = rows[0] || [];
  const c = {
    month: col(h, /^month/i), code: col(h, /^code/i), service: col(h, /^service/i), count: col(h, /^count/i), total: col(h, /^total/i),
    text: col(h, /^result \(text/i), status: col(h, /^status/i), comment: col(h, /^comment/i), cause: col(h, /^cause/i), action: col(h, /^revised action/i),
    owner: col(h, /^follow-up owner/i), due: col(h, /^follow-up due/i), by: col(h, /^entered by/i), entered: col(h, /^date entered/i)
  };
  return rows.slice(1).map(function (r) {
    return {
      month: monthKey(cell(r, c.month)), code: txt(r, c.code), service: txt(r, c.service), count: num(cell(r, c.count)), total: num(cell(r, c.total)),
      valueText: txt(r, c.text), status: txt(r, c.status), comment: txt(r, c.comment), cause: txt(r, c.cause), revisedAction: txt(r, c.action),
      followOwner: txt(r, c.owner), followDue: date(r, c.due), enteredBy: txt(r, c.by), enteredDate: date(r, c.entered)
    };
  }).filter(function (x) { return x.month && x.code && (x.status || x.valueText || x.total !== '' || x.count !== ''); });
}

// The same shape as qi.objectivesView(month): plan, versions, goals,
// objectives (each with result, lastResult, quartersNotMet) and drafts.
function objectivesView(wb, month) {
  const p = planSheet(wb);
  const all = objectivesSheet(wb);
  const results = resultsSheet(wb);
  const notes = [];
  const last = qi.shiftMonth(month, -1);
  const active = all.filter(function (o) { return o.status === 'Active' || o.status === 'Retire at next version'; });
  active.forEach(function (o) { if (o.planVersion && p.plan.version && o.planVersion !== p.plan.version) notes.push(o.code + (o.service ? ' ' + o.service : '') + ' lists Plan version ' + o.planVersion); });
  const objectives = active.sort(function (a, b) { return (a.goalNumber || 0) - (b.goalNumber || 0) || a.order - b.order; }).map(function (o) {
    const mine = results.filter(function (r) { return key(r.code) === key(o.code) && key(r.service) === key(o.service); });
    const now = mine.filter(function (r) { return r.month === month; }).pop() || null;
    const before = mine.filter(function (r) { return r.month < month; }).sort(function (a, b) { return a.month < b.month ? 1 : -1; })[0] || null;
    return Object.assign(o, { result: now, lastResult: before && before.month === last ? before : null, previousResult: before, quartersNotMet: qi.quartersNotMet(mine, month) });
  });
  const inPlan = p.goals.filter(function (g) { return !g.planVersion || g.planVersion === p.plan.version; });
  return {
    plan: p.plan, versions: p.versions, goals: (inPlan.length ? inPlan : p.goals).sort(function (a, b) { return a.number - b.number; }),
    objectives: objectives, drafts: all.filter(function (o) { return o.status === 'Draft'; }), notes: notes
  };
}

// ---------- Improvement Items ----------

function itemsView(wb) {
  const rows = wb.sheet('Improvement Items') || [];
  const h = rows[0] || [];
  const c = {
    id: col(h, /^id$/i), added: col(h, /^date added/i), type: col(h, /^type/i), title: col(h, /^improvement/i), source: col(h, /^source$/i),
    owner: col(h, /^owner/i), due: col(h, /^due/i), status: col(h, /^status/i), updated: col(h, /^last updated/i), updates: col(h, /^updates/i),
    completed: col(h, /^completed/i), evidence: col(h, /^evidence/i)
  };
  const items = rows.slice(1).filter(function (r) { return txt(r, c.title); }).map(function (r) {
    const status = txt(r, c.status) || 'Open';
    const lastUpdated = date(r, c.updated);
    const updates = datedLines(cell(r, c.updates)).map(function (u) { return { date: u.date, text: u.text, kind: 'Update' }; });
    if (lastUpdated) updates.unshift({ date: lastUpdated, text: '', kind: status === 'Dropped' ? 'Dropped' : status === 'Promoted to Plan' ? 'Promoted' : 'Update' });
    const n = (txt(r, c.id).match(/(\d+)/) || [])[1];
    return {
      number: n ? Number(n) : null, title: txt(r, c.title), type: txt(r, c.type), status: status, source: txt(r, c.source), owner: txt(r, c.owner),
      due: date(r, c.due), completed: date(r, c.completed), evidence: txt(r, c.evidence), dateAdded: date(r, c.added), updates: updates
    };
  });
  return { items: items };
}

// ---------- CAP Tracker ----------

function capRows(wb) {
  const rows = wb.sheet('CAP Tracker') || [];
  const h = rows[0] || [];
  const c = {
    cap: col(h, /^cap/i), location: col(h, /^location/i), inspection: col(h, /^inspection/i), num: col(h, /^#$/), standard: col(h, /^standard/i),
    comp: col(h, /^comp\b/i), repeat: col(h, /^repeat/i), planned: col(h, /^planned/i), olr: col(h, /^olr status/i), olrDate: col(h, /^olr date/i),
    status: col(h, /^status$/i), closed: col(h, /^closed date/i), closedBy: col(h, /^closed by/i), reason: col(h, /^closure reason/i),
    evidence: col(h, /^closure evidence/i), link: col(h, /^evidence link/i), updated: col(h, /^last updated/i), updates: col(h, /^updates/i)
  };
  const grid = [];
  h.forEach(function (x, i) { const m = monthKey(x); if (m && i > c.olrDate) grid.push({ i: i, month: m }); });
  return rows.slice(1).filter(function (r) { return txt(r, c.num) && txt(r, c.standard); }).map(function (r) {
    const marks = {};
    grid.forEach(function (g) { const v = txt(r, g.i).toUpperCase(); if (v === 'C' || v === 'N') marks[g.month] = v; });
    const lastUpdated = date(r, c.updated);
    let updates = datedLines(cell(r, c.updates));
    if (!updates.length && lastUpdated) updates = [{ date: lastUpdated, text: txt(r, c.updates) }];
    return {
      licenseNumber: txt(r, c.cap), location: txt(r, c.location), inspectionDate: date(r, c.inspection), citation: txt(r, c.num), standard: txt(r, c.standard),
      compliance: txt(r, c.comp).toUpperCase(), repeat: /^y/i.test(txt(r, c.repeat)), plannedDate: date(r, c.planned),
      olrStatus: txt(r, c.olr) || 'Pending', olrDate: date(r, c.olrDate), status: /^closed/i.test(txt(r, c.status)) ? 'Closed' : 'Open',
      closedDate: date(r, c.closed), closedBy: txt(r, c.closedBy), closureReason: txt(r, c.reason), closureEvidence: txt(r, c.evidence),
      evidenceLink: txt(r, c.link), lastUpdated: lastUpdated, updates: updates, marks: marks
    };
  });
}

// Months compliant in a row, counting back from the latest month marked
// up to the report month (an unmarked month breaks the run), and whether
// an N came after a C (recurrence).
function monitoring(item, month) {
  const months = Object.keys(item.marks).filter(function (m) { return m <= month; }).sort();
  let inRow = 0;
  if (months.length) {
    let m = months[months.length - 1];
    while (item.marks[m] === 'C') { inRow++; m = qi.shiftMonth(m, -1); }
  }
  const firstC = months.find(function (m) { return item.marks[m] === 'C'; });
  const recurrence = !!firstC && months.some(function (m) { return m > firstC && item.marks[m] === 'N'; });
  const needed = item.compliance === 'NS' || item.repeat ? 6 : 3;
  return { inRow: inRow, needed: needed, recurrence: recurrence, markedThisMonth: !!item.marks[month], mark: item.marks[month] || '', ready: inRow >= needed };
}

// The same shape as the CAP Review section the report used before.
function capSection(wb, month, quarterStartIso) {
  const since = qi.shiftMonth(quarterStartIso.slice(0, 7), -3) + '-01';
  const end = qi.monthEnd(month);
  const today = qi.todayIso();
  const byCap = {};
  capRows(wb).forEach(function (i) {
    i.monitoring = monitoring(i, month);
    i.overdue = i.status === 'Open' && !!i.plannedDate && i.plannedDate < today && !Object.keys(i.marks).some(function (m) { return i.marks[m] === 'C'; });
    const k = i.licenseNumber + '|' + i.inspectionDate;
    (byCap[k] = byCap[k] || []).push(i);
  });
  return {
    since: since,
    caps: Object.keys(byCap).map(function (k) {
      const items = byCap[k];
      const f = items[0];
      const open = items.filter(function (i) { return i.status !== 'Closed'; });
      const cap = { title: f.location + ' - Inspection ' + us(f.inspectionDate) + ' (' + f.licenseNumber + ')', licenseNumber: f.licenseNumber, location: f.location, inspectionDate: f.inspectionDate, status: open.length ? 'Open' : 'Closed' };
      return {
        cap: cap, total: items.length, open: open.length,
        closedThisMonth: items.filter(function (i) { return i.status === 'Closed' && inMonth(i.closedDate, month); }).length,
        openItems: open,
        closedSince: items.filter(function (i) { return i.status === 'Closed' && i.closedDate >= since && i.closedDate <= end; }),
        updatedAll: open.every(function (i) { return i.monitoring.markedThisMonth || i.updates.some(function (u) { return inMonth(u.date, month); }); }),
        markedAll: open.every(function (i) { return i.monitoring.markedThisMonth; }),
        recurrence: open.some(function (i) { return i.monitoring.recurrence; }),
        readyToClose: open.filter(function (i) { return i.monitoring.ready; }).map(function (i) { return i.citation; }),
        importedThisMonth: false,
        closedOutThisMonth: !open.length && items.some(function (i) { return inMonth(i.closedDate, month); })
      };
    }).sort(function (a, b) { return a.cap.location.localeCompare(b.cap.location); })
  };
}

// ---------- policy registers ----------

function registerLinks(wb) {
  const rows = wb.sheet('QI Report Setup') || [];
  const h = rows.findIndex(function (r) { return /^service$/i.test(norm(r[0])) && /^register/i.test(norm(r[1])); });
  if (h < 0) return [];
  const lc = col(rows[h], /link/i);
  const out = [];
  for (let i = h + 1; i < rows.length; i++) {
    const svc = norm(rows[i][0]);
    if (!svc) break;
    const link = txt(rows[i], lc);
    if (rt.fileIdFromLink(link)) out.push({ service: svc, name: norm(rows[i][1]), link: link });
  }
  return out;
}

function reviewLog(rwb, service) {
  const rows = rwb.sheet('Review Log') || [];
  const h = rows[0] || [];
  const c = {
    date: col(h, /^date reviewed/i), section: col(h, /^section/i), trigger: col(h, /^what prompted/i), detail: col(h, /^trigger detail/i), revised: col(h, /^revised\?/i),
    newRevised: col(h, /^new revised/i), changed: col(h, /^what changed/i), staff: col(h, /^staff notified/i), how: col(h, /^how staff/i), docs: col(h, /^related documents/i), by: col(h, /^reviewed by/i)
  };
  return rows.slice(1).filter(function (r) { return date(r, c.date) && txt(r, c.section); }).map(function (r) {
    return {
      service: service, date: date(r, c.date), section: txt(r, c.section), trigger: txt(r, c.trigger) || 'Scheduled annual review', triggerDetail: txt(r, c.detail),
      revised: /^y/i.test(txt(r, c.revised)), newRevised: pol.regDate(cell(r, c.newRevised)), whatChanged: txt(r, c.changed),
      staffNotified: txt(r, c.staff), notifiedHow: txt(r, c.how), docsUpdated: txt(r, c.docs), by: txt(r, c.by)
    };
  });
}

async function loadRegisters(links) {
  const out = [];
  for (const l of links) {
    const file = await drive.fileContent(rt.fileIdFromLink(l.link)).catch(function (e) { throw new Error(l.service + ' register: couldn\'t open it in Google Drive (' + e.message + ')'); });
    const parsed = pol.parseRegister(file.buffer);
    out.push({ service: l.service, name: file.name, policies: parsed.policies, documents: parsed.documents, reviews: reviewLog(readXlsx(file.buffer), l.service) });
  }
  return out;
}

function addYear(iso) { return iso ? (Number(iso.slice(0, 4)) + 1) + iso.slice(4) : ''; }

// Section 9's policy review block (same shape as policies.ppSummary).
function ppSummary(registers, citations, month) {
  const end = qi.monthEnd(month);
  const start = month + '-01';
  const merged = {};
  const docs = [];
  const reviews = [];
  registers.forEach(function (reg) {
    reg.policies.forEach(function (p) {
      const k = key(p.section) + '|' + key(p.title);
      const m = merged[k] = merged[k] || Object.assign({}, p, { services: [], active: false, lastRevised: '', nextDue: '' });
      m.services.push(reg.service);
      m.active = m.active || p.active;
      if (p.lastRevised > m.lastRevised) m.lastRevised = p.lastRevised;
      if (p.nextDue > m.nextDue) m.nextDue = p.nextDue;
    });
    reg.documents.forEach(function (d) {
      // In sync? from the dates, not the sheet's formula: the document's
      // version against its governing policy's last revised date.
      const n = (String(d.governing || '').match(/\d{3,4}/) || [])[0];
      const gp = n ? reg.policies.find(function (p) { return pol.sectionMatches(p.section, Number(n)); }) : null;
      const inSync = gp && gp.lastRevised && d.version ? (d.version >= gp.lastRevised ? 'Current' : 'Review') : d.inSync;
      docs.push(Object.assign({}, d, { inSync: inSync, service: reg.service }));
    });
    reg.reviews.forEach(function (r) { if (r.date <= end) reviews.push(r); });
  });
  const policies = Object.keys(merged).map(function (k) {
    const p = merged[k];
    const mine = reviews.filter(function (r) { return key(r.section) === key(p.section) && p.services.indexOf(r.service) !== -1; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    const lastReviewed = mine.length ? mine[0].date : '';
    const lastDone = [lastReviewed, p.lastRevised].filter(Boolean).sort().pop() || '';
    const due = [p.nextDue, addYear(lastDone)].filter(Boolean).sort().pop() || '';
    const section = Number((String(p.section).match(/^\d+/) || [])[0]);
    const cites = p.active && section ? citations.filter(function (c) {
      return c.section && pol.sectionMatches(p.section, c.section) && c.status !== 'Closed' && !(lastReviewed && lastReviewed >= (c.inspectionDate || ''));
    }).map(function (c) { return c.citation; }) : [];
    return Object.assign(p, { reviews: mine, lastReviewed: lastReviewed, due: due, capTriggers: cites });
  });
  const label = function (r) { const p = policies.find(function (x) { return key(x.section) === key(r.section) && x.services.indexOf(r.service) !== -1; }); return (p ? p.section + ' ' + p.title : r.section) + (registers.length > 1 ? ' (' + r.service + ')' : ''); };
  const active = policies.filter(function (p) { return p.active; });
  const monthReviews = reviews.filter(function (r) { return inMonth(r.date, month); });
  const scheduled = active.filter(function (p) { return inMonth(p.due, month) || p.reviews.some(function (r) { return inMonth(r.date, month) && r.trigger === 'Scheduled annual review'; }); });
  const scheduledDone = scheduled.filter(function (p) { return p.reviews.some(function (r) { return inMonth(r.date, month); }); });
  const triggered = monthReviews.filter(function (r) { return r.trigger !== 'Scheduled annual review'; });
  const revised = monthReviews.filter(function (r) { return r.revised; });
  const overdue = active.filter(function (p) { return !p.due || p.due < start; });
  const nextDue = active.filter(function (p) { return p.due && p.due > end; }).sort(function (a, b) { return a.due < b.due ? -1 : 1; }).slice(0, 5);
  const reviewDocs = docs.filter(function (d) { return d.inSync === 'Review'; });
  return {
    loaded: policies.length > 0,
    registers: registers.map(function (r) { return r.service; }),
    activeCount: active.length,
    scheduled: { total: scheduled.length, done: scheduledDone.length, list: scheduled.map(function (p) { return p.section + ' ' + p.title + (scheduledDone.indexOf(p) === -1 ? ' (not yet)' : ''); }) },
    triggered: triggered.map(function (r) { return label(r) + ': ' + r.trigger + (r.triggerDetail ? ' (' + r.triggerDetail + ')' : ''); }),
    revised: revised.map(function (r) { return label(r) + ': ' + us(r.newRevised || r.date); }),
    staffNotified: revised.length ? (revised.every(function (r) { return /^(yes|n\/a)$/i.test(r.staffNotified); }) ? 'Yes' : 'No') : 'N/A',
    staffHow: revised.map(function (r) { return r.notifiedHow; }).filter(Boolean).join('; '),
    reconciled: reviewDocs.length ? 'No' : 'Yes',
    reviewDocs: reviewDocs.map(function (d) { return d.document + (d.formId ? ' (' + d.formId + ')' : '') + (registers.length > 1 ? ' - ' + d.service : ''); }),
    docsUpdated: revised.map(function (r) { return r.docsUpdated; }).filter(Boolean).join('; '),
    overdue: { count: overdue.length, of: active.length, list: overdue.map(function (p) { return p.section + ' ' + p.title; }) },
    nextDue: nextDue.map(function (p) { return p.section + ' ' + us(p.due); }),
    capTriggered: active.filter(function (p) { return p.capTriggers.length; }).map(function (p) { return p.section + ' (' + p.capTriggers.join(', ') + ')'; })
  };
}

// Open and closed citations with their policy section, for ppSummary.
function citationsForPolicies(wb) {
  return capRows(wb).map(function (i) {
    const m = i.standard.match(/12VAC35-105-(\d+)/i);
    return { citation: i.citation, status: i.status, section: m ? Number(m[1]) : null, inspectionDate: i.inspectionDate };
  });
}

module.exports = {
  loadQiTool, hasQiTabs, missingTabs, objectivesView, itemsView, capSection, registerLinks, loadRegisters, ppSummary, citationsForPolicies,
  monthKey, datedLines, monitoring, planSheet, capRows
};
