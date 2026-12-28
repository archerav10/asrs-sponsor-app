const { queryDatabaseAll, createPage, updatePage, getPage, getPlainText } = require('./notion');
const { id: configId } = require('./ids');

// Focus List: one standing list of focus tasks for every resident, sponsor,
// DSP and home on the Focus Roster. Not tied to a month: a task stays open
// (Planned / In progress) until it's Done or Dropped. Read and written from
// the admin dashboard's Focus List tab.
//
// Notion (under Longstreet Dashboard > Monthly Focus):
//   Focus Roster        FOCUS_ROSTER_DS_ID   Name, Type, Location (relation), Active
//   Monthly Focus Goals FOCUS_GOALS_DS_ID    Goal, Who, Status, Focus area, Target date,
//                       Completed date, Outcome, Use for story / QI, Goal ID,
//                       Status description, Status updated, Status history
// Month, Carried from / Carried to are older fields the app leaves alone.
// Residents are on the roster as initials · home only.

const ROSTER_DS = configId('FOCUS_ROSTER_DS_ID');
const GOALS_DS = configId('FOCUS_GOALS_DS_ID');
const OPEN = ['Planned', 'In progress'];
const STATUSES = ['Planned', 'In progress', 'Done', 'Dropped'];
const CLOSED = ['Done', 'Dropped', 'Carried over'];
const AREAS = ['Community life', 'Home & environment', 'Relationship', 'Training & growth', 'Recognition', 'Retention'];
const TYPES = ['Resident', 'Sponsor', 'DSP', 'Facility'];
const DONE_WINDOW_DAYS = 60;
const HISTORY_MAX = 18000;

function httpError(status, message) { const e = new Error(message); e.statusCode = status; return e; }
function addDays(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
function richText(s) {
  const content = String(s == null ? '' : s);
  const chunks = [];
  for (let i = 0; i < content.length && chunks.length < 90; i += 2000) chunks.push({ text: { content: content.slice(i, i + 2000) } });
  return { rich_text: chunks };
}
function statusName(p) { return p && p.status ? p.status.name : getPlainText(p); }
function relIds(p) { return ((p && p.relation) || []).map(function (r) { return r.id.replace(/-/g, ''); }); }
const bare = function (id) { return String(id || '').replace(/-/g, ''); };

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmt(iso) { if (!iso) return 'none'; const p = iso.split('-'); return MON[Number(p[1]) - 1] + ' ' + Number(p[2]) + ', ' + p[0]; }

// ---- History: "2026-12-28 · A. Archer · Status: Planned -> Done — note", newest first ----
function historyLine(date, by, what, note) {
  const clean = function (s) { return String(s || '').replace(/[\r\n]+/g, ' ').trim(); };
  return date + ' · ' + clean(by || 'Dashboard') + ' · ' + clean(what) + (note ? ' — ' + clean(note) : '');
}
function parseHistory(text) {
  return String(text || '').split('\n').map(function (line) {
    const m = /^(\d{4}-\d{2}-\d{2}) · ([^·]*?) · (.*)$/.exec(line.trim());
    if (!m) return line.trim() ? { date: '', by: '', what: line.trim(), note: '' } : null;
    const k = m[3].indexOf(' — ');
    return { date: m[1], by: m[2], what: k === -1 ? m[3] : m[3].slice(0, k), note: k === -1 ? '' : m[3].slice(k + 3) };
  }).filter(Boolean);
}

// ---- Roster ----
// Location names: a Facility row's name is its home's name, so the relation
// ids map to names without reading the Locations database; anything left
// is looked up by page.
async function roster() {
  const pages = await queryDatabaseAll(ROSTER_DS);
  const rows = pages.map(function (page) {
    const p = page.properties;
    return { id: bare(page.id), name: getPlainText(p['Name']), type: getPlainText(p['Type']), active: !!getPlainText(p['Active']), locIds: relIds(p['Location']) };
  });
  const names = {};
  rows.forEach(function (r) { if (r.type === 'Facility') r.locIds.forEach(function (l) { names[l] = r.name; }); });
  const missing = [];
  rows.forEach(function (r) { r.locIds.forEach(function (l) { if (!names[l] && missing.indexOf(l) === -1) missing.push(l); }); });
  await Promise.all(missing.map(function (l) {
    return getPage(l).then(function (pg) {
      const t = Object.values(pg.properties || {}).find(function (x) { return x.type === 'title'; });
      if (t) names[l] = getPlainText(t);
    }).catch(function () {});
  }));
  return rows.map(function (r) {
    return { id: r.id, name: r.name, type: r.type, active: r.active, location: r.locIds.map(function (l) { return names[l]; }).filter(Boolean)[0] || '' };
  });
}

// Who can see a roster row. A scope is { granted: [homes], agency: bool }:
// a dashboard admin gets their Granted Locations plus agency-wide rows (no
// home set); a liaison gets only the home picked in the Liaison app. A plain
// array of homes means a dashboard scope.
function scopeOf(x) { return Array.isArray(x) ? { granted: x, agency: true } : { granted: (x && x.granted) || [], agency: !!(x && x.agency) }; }
function allowed(row, scope) {
  const s = scopeOf(scope);
  return row.location ? s.granted.indexOf(row.location) !== -1 : s.agency;
}

// ---- Tasks ----
function taskFromPage(page) {
  const p = page.properties;
  const idp = p['Goal ID'];
  return {
    pageId: bare(page.id),
    id: idp && idp.unique_id ? idp.unique_id.number : null,
    goal: getPlainText(p['Goal']),
    who: relIds(p['Who'])[0] || '',
    status: statusName(p['Status']) || 'Planned',
    area: getPlainText(p['Focus area']),
    target: getPlainText(p['Target date']) || '',
    completed: getPlainText(p['Completed date']) || '',
    outcome: getPlainText(p['Outcome']),
    story: !!getPlainText(p['Use for story / QI']),
    note: getPlainText(p['Status description']),
    noteDate: getPlainText(p['Status updated']) || '',
    history: parseHistory(getPlainText(p['Status history'])),
    historyText: getPlainText(p['Status history']),
    created: String(page.created_time || '').slice(0, 10)
  };
}

// Open tasks, plus tasks closed in the last 60 days.
async function tasks(today) {
  const since = addDays(today, -DONE_WINDOW_DAYS);
  const pages = await queryDatabaseAll(GOALS_DS, {
    or: [
      { property: 'Status', status: { equals: 'Planned' } },
      { property: 'Status', status: { equals: 'In progress' } },
      { property: 'Completed date', date: { on_or_after: since } }
    ]
  });
  return pages.map(taskFromPage).filter(function (t) {
    return OPEN.indexOf(t.status) !== -1 || (CLOSED.indexOf(t.status) !== -1 && t.completed && t.completed >= since && t.completed <= today);
  });
}

// Everything the tab shows, limited to the admin's homes.
async function load(scope, today) {
  const [people, all] = await Promise.all([roster(), tasks(today)]);
  const visible = people.filter(function (r) { return allowed(r, scope); });
  const ids = visible.map(function (r) { return r.id; });
  return {
    asOf: today,
    windowDays: DONE_WINDOW_DAYS,
    roster: visible,
    tasks: all.filter(function (t) { return ids.indexOf(t.who) !== -1; }).map(function (t) { const c = Object.assign({}, t); delete c.historyText; return c; }),
    statuses: STATUSES,
    areas: AREAS
  };
}

// ---- Save: add a task, or update one ----
// input: { pageId?, who, goal, area, status, note, target, completed, outcome, story }
async function save(input, session, today, scope) {
  input = input || {};
  scope = scope || session.grantedLocations;
  const by = session.name || session.email || 'Dashboard';
  const people = await roster();
  const status = input.status || 'Planned';
  if (STATUSES.indexOf(status) === -1) throw httpError(400, 'Choose a status.');
  if (input.area && AREAS.indexOf(input.area) === -1) throw httpError(400, 'Choose a focus area from the list.');
  ['target', 'completed'].forEach(function (k) { if (input[k] && !isDate(input[k])) throw httpError(400, 'Dates must be YYYY-MM-DD.'); });
  const note = String(input.note || '').trim().slice(0, 1500);
  const closing = status === 'Done' || status === 'Dropped';
  const completed = closing ? (input.completed || today) : '';
  if (completed && completed > today) throw httpError(400, 'The completion date can\u2019t be in the future.');

  if (!input.pageId) {
    const who = people.find(function (r) { return r.id === bare(input.who); });
    if (!who || !allowed(who, scope)) throw httpError(403, 'Choose someone from your Focus Roster.');
    const goal = String(input.goal || '').trim().slice(0, 300);
    if (!goal) throw httpError(400, 'Write the task in plain words.');
    const hist = [historyLine(today, by, 'Added' + (status !== 'Planned' ? ' as ' + status : ''), note)];
    const props = {
      'Goal': { title: [{ text: { content: goal } }] },
      'Who': { relation: [{ id: who.id }] },
      'Status': { status: { name: status } },
      'Status history': richText(hist.join('\n'))
    };
    if (input.area) props['Focus area'] = { select: { name: input.area } };
    if (input.target) props['Target date'] = { date: { start: input.target } };
    if (note) { props['Status description'] = richText(note); props['Status updated'] = { date: { start: today } }; }
    if (closing) {
      props['Completed date'] = { date: { start: completed } };
      if (input.outcome) props['Outcome'] = richText(String(input.outcome).slice(0, 500));
      props['Use for story / QI'] = { checkbox: !!input.story };
    }
    const page = await createPage(GOALS_DS, props);
    return taskFromPage(page);
  }

  const page = await getPage(input.pageId);
  const cur = taskFromPage(page);
  const owner = people.find(function (r) { return r.id === cur.who; });
  if (!owner || !allowed(owner, scope)) throw httpError(403, 'That task isn\u2019t for someone at your homes.');

  const changes = [];
  const props = {};
  if (status !== cur.status) { changes.push('Status: ' + cur.status + ' -> ' + status); props['Status'] = { status: { name: status } }; }
  const target = input.target || '';
  if (target !== cur.target) { changes.push('Target: ' + fmt(cur.target) + ' -> ' + fmt(target)); props['Target date'] = { date: target ? { start: target } : null }; }
  if (closing) {
    if (completed !== cur.completed) { if (cur.completed) changes.push('Completion date: ' + fmt(cur.completed) + ' -> ' + fmt(completed)); props['Completed date'] = { date: { start: completed } }; }
    const outcome = String(input.outcome || '').slice(0, 500);
    if (outcome !== cur.outcome) props['Outcome'] = richText(outcome);
    if (!!input.story !== cur.story) props['Use for story / QI'] = { checkbox: !!input.story };
  } else if (cur.completed) {
    props['Completed date'] = { date: null }; // reopened
  }
  if (input.goal && String(input.goal).trim() !== cur.goal) {
    changes.push('Task renamed'); props['Goal'] = { title: [{ text: { content: String(input.goal).trim().slice(0, 300) } }] };
  }
  if (input.area !== undefined && input.area !== cur.area) props['Focus area'] = { select: input.area ? { name: input.area } : null };
  if (note) { props['Status description'] = richText(note); props['Status updated'] = { date: { start: today } }; }
  else if (changes.length) props['Status updated'] = { date: { start: today } };
  if (!Object.keys(props).length) return cur;
  if (changes.length || note) {
    const line = historyLine(today, by, changes.join(' · ') || 'Note', note);
    props['Status history'] = richText((line + (cur.historyText ? '\n' + cur.historyText : '')).slice(0, HISTORY_MAX));
  }
  const updated = await updatePage(cur.pageId, props);
  return taskFromPage(updated);
}

// ---- PDF data for the selected people ----
async function pdfData(whoIds, options, session, today) {
  const data = await load(session.grantedLocations, today);
  const want = (whoIds || []).map(bare);
  const order = { Resident: 0, Sponsor: 1, DSP: 2, Facility: 3 };
  const people = data.roster.filter(function (r) { return want.indexOf(r.id) !== -1; })
    .sort(function (a, b) { return (order[a.type] - order[b.type]) || a.name.localeCompare(b.name); });
  if (!people.length) throw httpError(400, 'Choose at least one person or home to print.');
  return {
    asOf: today,
    printedBy: session.name || '',
    options: options || {},
    people: people.map(function (r) {
      const mine = data.tasks.filter(function (t) { return t.who === r.id; });
      return {
        name: r.name, type: r.type, location: r.location,
        open: mine.filter(function (t) { return OPEN.indexOf(t.status) !== -1; })
          .sort(function (a, b) { return (a.target || '9999') < (b.target || '9999') ? -1 : 1; })
          .map(function (t) {
            const last = t.history.find(function (h) { return h.note; });
            return { id: t.id, goal: t.goal, status: t.status, area: t.area, target: t.target, note: t.note, noteDate: t.noteDate, noteBy: last ? last.by : '', history: t.history };
          }),
        done: mine.filter(function (t) { return CLOSED.indexOf(t.status) !== -1; })
          .sort(function (a, b) { return a.completed < b.completed ? 1 : -1; })
          .map(function (t) { return { id: t.id, goal: t.goal, status: t.status, completed: t.completed, target: t.target, outcome: t.outcome, story: t.story }; })
      };
    })
  };
}

module.exports = {
  scopeOf, load, save, pdfData, roster, tasks, parseHistory, historyLine, allowed, taskFromPage, STATUSES, AREAS, TYPES, OPEN, CLOSED, DONE_WINDOW_DAYS };
