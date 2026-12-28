const { adminsWithRole } = require('./roles');

// Shared helpers for the Monthly QI & RM Status and Compliance Report
// (ASRS-620-06): access (Executive Director and Risk Manager only, from
// Admin Accounts > Roles), dates in America/New_York, and the count of
// quarters in a row an objective was Not met. Since December 2026 the
// objectives, results, improvement items and CAPs are kept in the Risk
// Tracking Tool (lib/qi-tool.js); the report reads them from there.

const TIME_ZONE = 'America/New_York';
const STATUSES = ['On track', 'At risk', 'Not met', 'Met'];

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function todayIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
}
function usDate(iso) {
  const p = (iso || '').slice(0, 10).split('-');
  return p.length === 3 ? Number(p[1]) + '/' + Number(p[2]) + '/' + p[0] : (iso || '');
}
function monthEnd(m) {
  const y = +m.slice(0, 4), mo = +m.slice(5, 7);
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
}
function shiftMonth(m, n) {
  const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
function quarterOf(m) { return m.slice(0, 4) + '-Q' + (Math.floor((+m.slice(5, 7) - 1) / 3) + 1); }
function prevQuarter(q) {
  const y = +q.slice(0, 4), n = +q.slice(6);
  return n === 1 ? (y - 1) + '-Q4' : y + '-Q' + (n - 1);
}

async function requireQiAccess(session) {
  const email = String(session.email || '').trim().toLowerCase();
  const [eds, rms] = await Promise.all([adminsWithRole('Executive Director'), adminsWithRole('Risk Manager')]);
  const ok = eds.concat(rms).some(function (a) { return a.email === email; });
  if (!ok) throw httpError(403, 'The QI & RM tab is for the Executive Director and the Risk Manager (Admin Accounts > Roles).');
}

// The latest result in each quarter; how many quarters in a row, ending
// with the report month's quarter, were Not met.
function quartersNotMet(results, month) {
  const byQuarter = {};
  results.filter(function (r) { return r.month <= month; }).forEach(function (r) {
    const q = quarterOf(r.month);
    if (!byQuarter[q] || byQuarter[q].month < r.month) byQuarter[q] = r;
  });
  let q = quarterOf(month), n = 0;
  while (byQuarter[q] && byQuarter[q].status === 'Not met') { n++; q = prevQuarter(q); }
  return n;
}

module.exports = { STATUSES, httpError, todayIso, usDate, monthEnd, shiftMonth, quarterOf, requireQiAccess, quartersNotMet };
