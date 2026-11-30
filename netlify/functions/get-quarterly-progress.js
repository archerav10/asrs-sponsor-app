const { requireSession } = require('./lib/session');
const qp = require('./lib/quarterly-progress');

// Sponsor/liaison app: the Quarterly Progress questions for one resident
// (?resident=), or with ?summary=1 just each resident's traffic light for
// the home screen. Read-only.
exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method not allowed' };
  try {
    const session = requireSession(event);
    const residents = (session.residentInitials || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    const params = event.queryStringParameters || {};

    if (params.summary) {
      const results = await Promise.all(residents.map(async function (resident) {
        const entries = await qp.sponsorQuarters(session.location, resident);
        const open = entries.filter(function (e) { return e.status !== 'Submitted'; });
        return {
          resident: resident,
          light: qp.lightFor(entries),
          openCount: open.length,
          nextDue: open.length ? open.map(function (e) { return e.sponsorDue; }).sort()[0] : null,
          submittedCount: entries.length - open.length
        };
      }));
      return { statusCode: 200, body: JSON.stringify({ residents: results }) };
    }

    const resident = params.resident;
    if (!resident || residents.indexOf(resident) === -1) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Choose one of this home\'s residents.' }) };
    }
    const entries = await qp.sponsorQuarters(session.location, resident);
    return {
      statusCode: 200,
      body: JSON.stringify({
        location: session.location,
        resident: resident,
        statuses: qp.STATUSES.map(function (s) { return { value: s, help: qp.STATUS_HELP[s] }; }),
        entries: entries.map(qp.publicEntry)
      })
    };
  } catch (err) {
    if (!err.statusCode || err.statusCode >= 500) console.error(err);
    return { statusCode: err.statusCode || 500, body: JSON.stringify({ error: err.message || 'Something went wrong.' }) };
  }
};
