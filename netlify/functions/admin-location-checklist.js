const { requireSession } = require('./lib/session');
const lr = require('./lib/location-report');
const lc = require('./lib/location-checklist');
const { buildLocationChecklistPdf, checklistFilename } = require('./lib/location-checklist-pdf');

// Admin dashboard > Monthly Checklist: the Monthly Location Checklist as
// a PDF, for one or more locations in one file.
//   GET ?locations=Janeway,Reigel&month=2027-01
const MAX_LOCATIONS = 12;

exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method not allowed' };
  try {
    const session = requireSession(event);
    if (session.accountType !== 'admin-dashboard') return json(403, { error: 'Not authorized for the admin dashboard.' });
    const q = event.queryStringParameters || {};
    lr.monthBounds(q.month);
    const locations = String(q.locations || '').split(',').map(function (s) { return s.trim(); }).filter(function (s, i, a) { return s && a.indexOf(s) === i; });
    if (!locations.length) return json(400, { error: 'Choose at least one location.' });
    if (locations.length > MAX_LOCATIONS) return json(400, { error: 'Choose up to ' + MAX_LOCATIONS + ' locations at a time.' });
    const granted = session.grantedLocations || [];
    const refused = locations.filter(function (l) { return granted.indexOf(l) === -1; });
    if (refused.length) return json(403, { error: 'Not authorized for ' + refused.join(', ') + '.' });

    const reports = [];
    for (const location of locations) reports.push(await lc.build(location, q.month));
    const pdf = await buildLocationChecklistPdf(reports);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="' + checklistFilename(reports) + '"', 'Cache-Control': 'no-store' },
      body: Buffer.from(pdf).toString('base64'),
      isBase64Encoded: true
    };
  } catch (err) {
    if (!err.statusCode) console.error(err);
    return json(err.statusCode || 500, { error: err.message || 'Something went wrong.' });
  }
};

function json(status, body) { return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }; }
