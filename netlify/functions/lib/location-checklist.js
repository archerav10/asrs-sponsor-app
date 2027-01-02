const { queryDatabase, getPlainText } = require('./notion');
const lr = require('./location-report');

// Monthly Location Checklist: a printable to-do list of everything that
// should be done at one location in one month, with the location's own
// people on the lines they apply to (sponsor, DSPs, resident initials,
// each resident's plan year and quarterly report due dates). Nothing is
// saved; it's built from what's on file when it's generated, for any
// month (a coming month too, to print ahead).
//
// The lines are checked off by hand for now. Most of them are also read
// from the app by the Monthly Location Compliance Report (ASRS-520-03);
// the checklist may later move into the Liaison app.
//
// Resident initials only; nothing clinical.

const { QUARTERLY_DAYS_AFTER_END } = require('./compliance'); // same rule as the Compliance tab

function pad(n) { return String(n).padStart(2, '0'); }
function addDays(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function fmt(iso) { iso = String(iso || '').slice(0, 10); if (!iso) return ''; const p = iso.split('-'); return (+p[1]) + '/' + (+p[2]) + '/' + p[0]; }
function fmtShort(iso) { iso = String(iso || '').slice(0, 10); if (!iso) return ''; const p = iso.split('-'); return (+p[1]) + '/' + (+p[2]); }
function isoOf(d) { return d instanceof Date ? d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) : String(d || '').slice(0, 10); }
function uniq(list) { return list.filter(function (x, i) { return x && list.indexOf(x) === i; }); }
function list(names, none) { return names.length ? names.join(', ') : none; }
async function safe(p, fallback) { try { return await p; } catch (e) { console.error('location checklist', e); return fallback; } }

// Monday-to-Sunday weeks that start in the month: the same weeks the
// compliance report counts for weekly check-in calls.
function weeksOf(b) {
  const weeks = [];
  let mon = b.start;
  while (new Date(mon + 'T12:00:00Z').getUTCDay() !== 1) mon = addDays(mon, 1);
  for (; mon <= b.end; mon = addDays(mon, 7)) weeks.push({ start: mon, end: addDays(mon, 6) });
  return weeks;
}

async function annualRecordsForLocation(location) {
  const ap = require('./annual-planning');
  if (!ap.ANNUAL_PLANNING_DB_ID) return [];
  const result = await queryDatabase(ap.ANNUAL_PLANNING_DB_ID, {
    and: [
      { property: 'Location', select: { equals: location } },
      { property: 'Active', checkbox: { equals: true } }
    ]
  });
  return (result.results || []).map(function (page) {
    return Object.assign(ap.recordFromPage(page), { resident: getPlainText(page.properties['Resident Initials']) });
  }).filter(function (r) { return r.resident; });
}

// One resident's plan year and report dates as they stand for the month.
async function planFor(location, record, b, asOf) {
  const ap = require('./annual-planning');
  const qr = require('./quarterly-reporting');
  const comp = require('./compliance');
  const out = { resident: record.resident, service: record.service || ap.DEFAULT_SERVICE, effectiveDate: record.effectiveDate };
  if (!record.effectiveDate) {
    out.missing = true;
    return out;
  }
  // The plan year that covers the month (rolled forward from the one on file).
  let eff = record.effectiveDate;
  while (ap.oneYearLater(eff) <= b.start) eff = ap.oneYearLater(eff);
  const next = ap.oneYearLater(eff);
  out.planStart = eff;
  out.planEnd = addDays(next, -1);
  out.annualDue = isoOf(ap.computeDueDate(next));
  out.quarters = qr.computeQuarters(eff).map(function (q) {
    return { index: q.index, start: q.start, end: q.end, due: addDays(q.end, QUARTERLY_DAYS_AFTER_END) };
  });
  // Where things stand in the app today.
  const asOfDate = new Date(asOf + 'T12:00:00');
  const st = comp.annualStatus(ap.computeAnnualPlanningWindow(record, asOfDate), asOfDate);
  out.annualStatus = st;
  out.currentDue = record.finalized ? null : isoOf(ap.computeDueDate(record.effectiveDate));
  out.quarterlyOwed = [];
  const state = await safe(qr.computeQuarterlyReportingForRecord(location, record.resident, record.service, record, asOfDate), null);
  if (state && state.hasCycle) out.quarterlyOwed = comp.quarterlyStatusForState(state, asOfDate).filter(function (o) { return o.status === 'red'; }).map(function (o) { return o.text; });
  return out;
}

async function build(location, month, now) {
  const b = lr.monthBounds(month);
  const today = lr.easternToday(now);
  const asOf = today > b.end ? b.end : today < b.start ? b.start : today;
  const st = require('./staff-training');
  const med = require('./medical-appointments');
  const lz = require('./liaison');
  const roles = require('./roles');
  const v = require('./vehicles');
  const training = require('./training');

  const [staff, marResidents, records, home, liaisons, pds, vehicles, focusSponsors] = await Promise.all([
    safe(st.staffListForLocation(location), []),
    safe(med.residentsForLocation(location), []),
    safe(annualRecordsForLocation(location), []),
    safe(lz.homeInfo(location), { homeType: 'Sponsored Residential' }),
    safe(roles.adminsWithRole('Residential Liaison', location).then(function (a) { return a.map(function (x) { return x.name; }); }), []),
    safe(roles.adminsWithRole('Program Director', location).then(function (a) { return a.map(function (x) { return x.name; }); }), []),
    safe(v.vehiclesForLocations([location]), []),
    safe(require('./weekly-focus').activeSponsors().then(function (s) { return s.filter(function (x) { return x.location === location; }).map(function (x) { return x.name; }); }), [])
  ]);

  let sponsors = staff.filter(function (s) { return s.role === 'Sponsor'; }).map(function (s) { return s.name; });
  if (!sponsors.length) sponsors = focusSponsors;
  const dsps = staff.filter(function (s) { return s.role !== 'Sponsor' && sponsors.indexOf(s.name) === -1; }).map(function (s) { return s.name + (s.role === 'Secondary DSP' ? ' (Secondary DSP)' : ''); });
  const everyone = uniq(sponsors.concat(staff.map(function (s) { return s.name; })));
  const residents = uniq(marResidents.concat(records.map(function (r) { return r.resident; }))).sort();

  const plans = [];
  for (const r of residents) {
    const mine = records.filter(function (x) { return x.resident === r; });
    if (!mine.length) plans.push({ resident: r, service: 'Congregate Residential', missing: true, noRecord: true });
    for (const rec of mine) plans.push(await planFor(location, rec, b, asOf));
  }

  const caregivers = list(sponsors.concat(dsps.map(function (d) { return d.replace(/ \(Secondary DSP\)$/, ''); })), 'sponsor');
  const sponsorText = list(sponsors, 'Sponsor not on file');
  const by = function (r) { return r + ' · by ' + caregivers; };
  const perResident = function (fn) { return residents.length ? residents.map(fn) : [{ item: '(no residents on file)', who: ['Add residents in the app'], due: '' }]; };
  const monthEnd = 'By ' + fmtShort(b.end);

  // ---- Sections (owners as agreed: usually who does each group) ----
  const sections = [];
  const weeks = weeksOf(b);
  sections.push({ key: 'A', title: 'Liaison oversight', owner: 'Usually: Residential Liaison', rows: [
    { item: 'Liaison home visit and inspection', sub: 'Visit notes completed. Liaison app: On-site Visit', who: ['Sponsor: ' + sponsorText].concat(dsps.length ? ['DSP: ' + dsps.join(', ')] : []).concat(residents.length ? ['Residents seen: ' + residents.join(', ')] : []).concat(['Next planned visit: ________']), due: monthEnd },
    { item: 'Licensing drill completed', sub: 'During the liaison visit: walk-through with the Sponsor/DSP of exactly what to do when Licensing arrives', who: ['With: ' + list(everyone, sponsorText)], due: 'At the visit' },
    { item: 'Licensing compliance report completed', sub: 'Liaison checklist showing the home is compliant from a licensing standpoint', who: [location], due: monthEnd }
  ].concat(weeks.map(function (w, i) {
    return { item: 'Weekly check-in call · week ' + (i + 1), sub: i === 0 ? 'Liaison app: Check-in Call' : '', who: [sponsorText], due: 'Week of ' + fmtShort(w.start) + ' (by ' + fmtShort(w.end) + ')' };
  })).concat([
    { item: 'Sponsor/DSP Q&A completed', sub: 'Liaison app: Sponsor/DSP Questionnaire', who: [list(everyone, sponsorText)], due: monthEnd }
  ]).concat(perResident(function (r) {
    return { item: 'Resident interview completed · ' + r, sub: 'Liaison app: Resident Interview', who: [r], due: monthEnd };
  })) });

  const planRows = [];
  plans.forEach(function (p) {
    const svc = p.service && p.service !== 'Congregate Residential' ? ' · ' + p.service : '';
    if (p.missing) {
      planRows.push({ item: 'Quarterly report completed/current · ' + p.resident + svc, sub: 'Quarterly Reporting', who: [p.resident, 'No Annual Planning dates on file'], due: '', flag: 'r' });
      planRows.push({ item: 'Annual Planning & Reporting completed/current · ' + p.resident + svc, sub: 'Annual Planning', who: [p.resident, p.noRecord ? 'No Annual Planning on file' : 'No effective date on file'], due: '', flag: 'r' });
      return;
    }
    const upcoming = p.quarters.filter(function (q) { return q.due >= b.start; })[0];
    const endsNow = p.quarters.filter(function (q) { return q.end >= b.start && q.end <= b.end; })[0];
    const dueNow = p.quarters.filter(function (q) { return q.due >= b.start && q.due <= b.end; })[0];
    const qWho = [p.resident + ' · ' + p.service];
    if (dueNow) qWho.push('Q' + dueNow.index + ' (' + fmt(dueNow.start) + ' – ' + fmt(dueNow.end) + ') is due this month');
    if (endsNow) qWho.push('Q' + endsNow.index + ' ends ' + fmt(endsNow.end) + '; prepare the report');
    if (!dueNow && !endsNow && upcoming) qWho.push('Current: Q' + upcoming.index + ' (' + fmt(upcoming.start) + ' – ' + fmt(upcoming.end) + ')');
    p.quarterlyOwed.forEach(function (t) { qWho.push('In the app: ' + t); });
    planRows.push({
      item: 'Quarterly report completed/current · ' + p.resident + svc,
      sub: 'Quarterly Reporting. Due ' + QUARTERLY_DAYS_AFTER_END + ' days after each quarter ends',
      who: qWho,
      due: upcoming ? 'Q' + upcoming.index + ' due ' + fmt(upcoming.due) : '',
      flag: p.quarterlyOwed.length ? 'r' : (dueNow || endsNow) ? 'y' : null
    });
    const overdue = p.annualStatus && p.annualStatus.status === 'red';
    const aWho = [p.resident + ' · plan year ' + fmt(p.planStart) + ' – ' + fmt(p.planEnd)];
    if (p.annualStatus) aWho.push('In the app: ' + p.annualStatus.text);
    const dueSoon = p.annualDue >= b.start && p.annualDue <= addDays(b.end, 42);
    planRows.push({
      item: 'Annual Planning & Reporting completed/current · ' + p.resident + svc,
      sub: 'ISP and annual packet. Annual Planning',
      who: aWho,
      due: overdue && p.currentDue ? 'Was due ' + fmt(p.currentDue) : 'Next packet due ' + fmt(p.annualDue),
      flag: overdue ? 'r' : dueSoon ? 'y' : null
    });
  });
  sections.push({ key: 'B', title: 'Resident plans & reports', owner: 'Usually: Program Director', rows: planRows.length ? planRows : perResident(function () { return {}; }) });

  const vehicleRows = vehicles.length
    ? vehicles.map(function (veh) { return { item: 'Vehicle checked for compliance & maintenance · ' + veh.name, sub: 'Insurance, registration, inspection, service. Vehicles', who: [veh.name], due: monthEnd }; })
    : [{ item: 'Vehicle(s) checked for compliance & maintenance', sub: 'Insurance, registration, inspection, service. Vehicles', who: ['No vehicle on file for ' + location, 'Add one if a sponsor/DSP car transports residents'], due: monthEnd }];
  sections.push({ key: 'C', title: 'Safety & home environment', owner: 'Sponsor completes · Liaison verifies', rows: [
    { item: 'Emergency supplies checked & compliant', sub: 'Emergency Supplies', who: [sponsorText], due: monthEnd },
    { item: 'First aid supplies checked & compliant', sub: 'First Aid', who: [sponsorText], due: monthEnd },
    { item: 'Fire drill report completed', sub: 'Fire Drill log', who: [sponsorText + (residents.length ? ' · ' + residents.join(', ') + ' take part' : '')], due: monthEnd },
    { item: 'Physical environment inspection report completed', sub: 'Water/fridge temps, smoke/CO detectors, exits. Physical Environment', who: [sponsorText], due: monthEnd }
  ].concat(vehicleRows) });

  const medRows = [];
  residents.forEach(function (r) {
    medRows.push({ item: 'Medications & Physician Order Report reviewed · ' + r, sub: 'Medication Report and MAR Review', who: [r], due: monthEnd });
    medRows.push({ item: 'Medication Administration Records verified for daily completion · ' + r, sub: 'Every scheduled dose logged each day. Give Meds', who: [by(r)], due: 'Daily, ' + fmtShort(b.start) + ' – ' + fmtShort(b.end) });
    medRows.push({ item: 'Appointment notes reviewed and processed · ' + r, sub: 'Medical Appointments', who: [r], due: monthEnd });
    medRows.push({ item: 'Medical appointments due or overdue · ' + r, sub: 'Physical, dental, vision, flu shot. Medical Appointments', who: [r], due: monthEnd });
  });
  sections.push({ key: 'D', title: 'Medications & health', owner: 'Usually: Program Director', rows: medRows.length ? medRows : perResident(function () { return {}; }) });

  const dpnRows = [];
  residents.forEach(function (r) {
    dpnRows.push({ item: 'Daily progress notes verified for daily completion · ' + r, sub: 'A signed note every day. Daily Progress Notes', who: [by(r)], due: 'Daily, ' + fmtShort(b.start) + ' – ' + fmtShort(b.end) });
    dpnRows.push({ item: 'Daily progress notes evaluation & feedback · ' + r, sub: 'Quality of the notes; feedback given', who: [r + ' · feedback to ' + caregivers], due: monthEnd });
  });
  sections.push({ key: 'E', title: 'Daily documentation', owner: 'Usually: Program Director', rows: dpnRows.length ? dpnRows : perResident(function () { return {}; }) });

  sections.push({ key: 'F', title: 'Sponsor & staff', owner: 'Usually: Program Director', rows: [
    { item: 'Monthly training module(s) completed by Sponsor', sub: 'Training Modules', who: [sponsorText + ' · ' + lr.monthLabel(month).split(' ')[0] + ' module(s)'], due: monthEnd },
    { item: 'Sponsor/DSP certifications reviewed', sub: 'CPR/first aid, medication training, driver\u2019s license. Training & Certification', who: [list(everyone, sponsorText)], due: monthEnd }
  ] });

  sections.push({ key: 'G', title: 'Quality & program reports', owner: 'Usually: QI/RM · Program Director', rows: [
    { item: 'QI/RM Tool updated', sub: 'Risk Tracking Tool (ASRS-520-01)', who: [location + ' entries'], due: monthEnd },
    { item: 'Program report: Monthly Risk Management / Quality Assurance Report', sub: 'QI & RM report. Covers every home; listed here for awareness', who: ['Agency-wide; ' + location + ' included'], due: 'Month-end close' },
    { item: 'Program report: Annual Home / Real Estate Inspection Report is current', sub: 'Once a year per home. Check the report on file is current', who: [location], due: monthEnd }
  ] });

  sections.push({ key: 'H', title: 'Other items', owner: 'As needed', rows: [
    { item: 'Risk assessment review', sub: 'From the Monthly Checklist', who: [location + (residents.length ? ' · ' + residents.join(', ') : '')], due: monthEnd },
    { item: 'Serious incident follow-up (reassessment within 30 days)', sub: 'Only if an incident happened. Serious Incidents', who: [residents.length ? residents.join(', ') : location], due: '30 days after incident' }
  ].concat(residents.map(function (r) {
    return { item: 'Personal funds ledger reconciled · ' + r, sub: 'Not captured in the app today', who: [r + ' · kept by ' + sponsorText], due: monthEnd };
  })).concat([
    { item: 'Monthly Location Compliance Report (ASRS-520-03) final filed for last month', sub: 'Generated once the month ends', who: [location + ' · ' + lr.monthLabel(prevMonth(month))], due: 'By ' + fmtShort(b.start.slice(0, 8) + '10') }
  ]) });

  return {
    location: location,
    month: month,
    monthLabel: lr.monthLabel(month),
    dueBy: fmt(b.end),
    generatedAt: new Date().toISOString(),
    generated: fmt(today),
    training: training.isTrainingLocation(location),
    homeType: home.homeType || 'Sponsored Residential',
    sponsors: sponsors,
    dsps: dsps,
    liaisons: liaisons,
    programDirectors: pds,
    residents: residents,
    plans: plans.map(function (p) {
      if (p.missing) return { initials: p.resident, service: p.service, missing: true, note: p.noRecord ? 'No Annual Planning on file.' : 'No effective date on file.' };
      const overdue = p.annualStatus && p.annualStatus.status === 'red';
      return {
        initials: p.resident,
        service: p.service,
        planYear: fmt(p.planStart) + ' – ' + fmt(p.planEnd),
        annualDue: fmt(p.annualDue),
        quarters: p.quarters.map(function (q) { return 'Q' + q.index + ' due ' + fmt(q.due); }),
        note: overdue ? 'In the app: Annual Planning ' + p.annualStatus.text + '.' : (p.quarterlyOwed.length ? 'In the app: ' + p.quarterlyOwed.join('; ') + '.' : '')
      };
    }),
    sections: sections
  };
}

function prevMonth(month) {
  const b = lr.monthBounds(month);
  const d = new Date(Date.UTC(b.year, b.month - 2, 1));
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1);
}

module.exports = { build, weeksOf, QUARTERLY_DAYS_AFTER_END };
