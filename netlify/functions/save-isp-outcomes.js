const { updatePage } = require('./lib/notion');
const { requireSession } = require('./lib/session');
const { SERVICES, DEFAULT_SERVICE, findRecord, recordFromPage, computePeriodEndDate } = require('./lib/annual-planning');
const isp = require('./lib/isp-outcomes');

function pad2(n) { return String(n).padStart(2, '0'); }
function iso(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function oneYearEarlier(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return iso(new Date(d.getFullYear() - 1, d.getMonth(), d.getDate()));
}
// Shift a date by whole years (copying last year's rows keeps each
// outcome's own start/end dates relative to the new ISP year).
function plusYears(dateStr, years) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  return iso(new Date(d.getFullYear() + years, d.getMonth(), d.getDate()));
}

// Changes to a resident's ISP Outcomes for the current ISP year.
// body.action:
//   save         { outcome: {id?, section, statement, ...} } add or edit one row
//   remove       { id }        untick Active on one row
//   move         { id, dir: -1|1 }  reorder within its section
//   copyPrevious {}            copy last ISP year's rows into this one (only when this year has none)
//   setIspId     { ispId }     the person's ID# on the Annual Planning record
// Every change is checked against the location, resident, service and
// ISP year on the server, so a stale screen can't edit another year.
exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method not allowed' };
  try {
    const session = requireSession(event);
    if (session.accountType !== 'admin-dashboard') {
      return { statusCode: 403, body: JSON.stringify({ error: 'Not authorized for the admin dashboard.' }) };
    }
    const body = JSON.parse(event.body || '{}');
    const location = body.location;
    const resident = body.resident;
    const service = body.service || DEFAULT_SERVICE;
    if (!location || !resident) return { statusCode: 400, body: JSON.stringify({ error: 'Location and resident are required.' }) };
    if (SERVICES.indexOf(service) === -1) return { statusCode: 400, body: JSON.stringify({ error: 'Unknown service.' }) };
    if ((session.grantedLocations || []).indexOf(location) === -1) {
      return { statusCode: 403, body: JSON.stringify({ error: 'Not authorized for that location.' }) };
    }

    const record = recordFromPage(await findRecord(location, resident, service));
    if (!record || !record.effectiveDate) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Start this resident\'s Annual Planning cycle first (Step 1).' }) };
    }
    const ispStart = record.effectiveDate;
    const ispEnd = iso(computePeriodEndDate(ispStart));
    if (body.ispStart && body.ispStart !== ispStart) {
      return { statusCode: 409, body: JSON.stringify({ error: 'This resident\'s ISP year changed. Reload the page.' }) };
    }

    const action = body.action;
    if (action === 'setIspId') {
      const ispId = String(body.ispId || '').trim().slice(0, 100);
      await updatePage(record.id, { 'ISP ID': { rich_text: ispId ? [{ text: { content: ispId } }] : [] } });
      return { statusCode: 200, body: JSON.stringify({ success: true, ispId: ispId }) };
    }

    const current = await isp.listOutcomes(location, resident, service, ispStart);
    const created = [];
    const findCurrent = function (id) { return current.find(function (o) { return o.id === id; }); };

    if (action === 'save') {
      const outcome = isp.cleanOutcome(body.outcome, ispStart, ispEnd);
      const id = body.outcome && body.outcome.id;
      if (id) {
        const existing = findCurrent(id);
        if (!existing) return { statusCode: 404, body: JSON.stringify({ error: 'That outcome isn\'t on this ISP year any more. Reload the page.' }) };
        if (existing.section !== outcome.section) {
          // Moving sections puts it at the end of its new section.
          const sameSection = current.filter(function (o) { return o.section === outcome.section; });
          await isp.setOrder(id, sameSection.length ? Math.max.apply(null, sameSection.map(function (o) { return o.order; })) + 1 : 1);
        }
        await isp.updateOutcome(id, outcome);
      } else {
        const sameSection = current.filter(function (o) { return o.section === outcome.section; });
        const order = sameSection.length ? Math.max.apply(null, sameSection.map(function (o) { return o.order; })) + 1 : 1;
        created.push(await isp.createOutcome(location, resident, service, ispStart, outcome, order));
      }
    } else if (action === 'remove') {
      if (!findCurrent(body.id)) return { statusCode: 404, body: JSON.stringify({ error: 'That outcome isn\'t on this ISP year any more. Reload the page.' }) };
      await isp.removeOutcome(body.id);
    } else if (action === 'move') {
      const item = findCurrent(body.id);
      if (!item) return { statusCode: 404, body: JSON.stringify({ error: 'That outcome isn\'t on this ISP year any more. Reload the page.' }) };
      const section = current.filter(function (o) { return o.section === item.section; });
      const i = section.indexOf(item);
      const j = i + (body.dir === -1 ? -1 : 1);
      if (j >= 0 && j < section.length) {
        // Renumber the whole section 1..n with the two swapped, so equal
        // or missing Order values can't make a move do nothing.
        const reordered = section.slice();
        reordered[i] = section[j];
        reordered[j] = item;
        await Promise.all(reordered.map(function (o, k) { return o.order === k + 1 ? null : isp.setOrder(o.id, k + 1); }));
      }
    } else if (action === 'copyPrevious') {
      if (current.length) return { statusCode: 409, body: JSON.stringify({ error: 'This ISP year already has outcomes. Copying only works for an empty year.' }) };
      const previous = await isp.listOutcomes(location, resident, service, oneYearEarlier(ispStart));
      if (!previous.length) return { statusCode: 404, body: JSON.stringify({ error: 'Last year has no outcomes to copy.' }) };
      for (const o of previous) {
        const copy = Object.assign({}, o, { startDate: plusYears(o.startDate, 1), endDate: plusYears(o.endDate, 1) });
        created.push(await isp.createOutcome(location, resident, service, ispStart, copy, o.order));
      }
    } else {
      return { statusCode: 400, body: JSON.stringify({ error: 'Unknown action.' }) };
    }

    // Notion's query can lag a moment behind pages it just created, so
    // add any new row the re-read doesn't include yet.
    const outcomes = await isp.listOutcomes(location, resident, service, ispStart);
    created.forEach(function (c) { if (!outcomes.some(function (o) { return o.id === c.id; })) outcomes.push(c); });
    return { statusCode: 200, body: JSON.stringify({ success: true, outcomes: isp.sortOutcomes(outcomes) }) };
  } catch (err) {
    if (!err.statusCode || err.statusCode >= 500) console.error(err);
    return { statusCode: err.statusCode || 500, body: JSON.stringify({ error: err.message || 'Something went wrong.' }) };
  }
};
