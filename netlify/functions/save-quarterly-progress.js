const { requireSession } = require('./lib/session');
const qp = require('./lib/quarterly-progress');

// Sponsor/liaison app: save (or submit) the Quarterly Progress answers
// for one resident + service + quarter.
// Body: { resident, service, quarterStart, answers: { <outcomeId>: { status, description } }, submit }
// Submitting needs a status and a description for every goal; there's no
// signature. Once submitted the answers are read-only here.
exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method not allowed' };
  try {
    const session = requireSession(event);
    const residents = (session.residentInitials || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    const body = JSON.parse(event.body || '{}');
    if (!body.resident || residents.indexOf(body.resident) === -1) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Choose one of this home\'s residents.' }) };
    }
    if (!body.service || !/^\d{4}-\d{2}-\d{2}$/.test(body.quarterStart || '')) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Missing the service or quarter.' }) };
    }
    const role = session.liaison ? 'Liaison' : session.accountType === 'admin' ? 'Admin' : 'Sponsor';
    const who = (session.name || session.email || 'Unknown') + ' (' + role + ')';
    const result = await qp.saveSponsorAnswers(session.location, body.resident, body.service, body.quarterStart, body.answers, who, !!body.submit);
    return { statusCode: 200, body: JSON.stringify(Object.assign({ success: true }, result)) };
  } catch (err) {
    if (!err.statusCode || err.statusCode >= 500) console.error(err);
    return { statusCode: err.statusCode || 500, body: JSON.stringify({ error: err.message || 'Something went wrong.' }) };
  }
};
