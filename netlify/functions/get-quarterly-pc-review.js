const { requireSession } = require('./lib/session');
const { SERVICES } = require('./lib/annual-planning');
const review = require('./lib/quarterly-pc-review');

// Admin dashboard: one quarter's Quarterly Person-Centered Review
// (ASRS-620-04), everything pre-filled (Annual Planning, ISP outcomes,
// the sponsor's answers, any saved draft). ?location&resident&service&quarterStart
exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method not allowed' };
  try {
    const session = requireSession(event);
    if (session.accountType !== 'admin-dashboard') {
      return { statusCode: 403, body: JSON.stringify({ error: 'Not authorized for the admin dashboard.' }) };
    }
    const p = event.queryStringParameters || {};
    if (!p.location || !p.resident || !p.service || !/^\d{4}-\d{2}-\d{2}$/.test(p.quarterStart || '')) {
      return { statusCode: 400, body: JSON.stringify({ error: 'location, resident, service and quarterStart are required.' }) };
    }
    if (SERVICES.indexOf(p.service) === -1) return { statusCode: 400, body: JSON.stringify({ error: 'Unknown service.' }) };
    if ((session.grantedLocations || []).indexOf(p.location) === -1) {
      return { statusCode: 403, body: JSON.stringify({ error: 'Not authorized for that location.' }) };
    }
    const report = await review.loadReport(p.location, p.resident, p.service, p.quarterStart);
    report.defaultCompletedBy = session.name || '';
    return { statusCode: 200, body: JSON.stringify(report) };
  } catch (err) {
    if (!err.statusCode || err.statusCode >= 500) console.error(err);
    return { statusCode: err.statusCode || 500, body: JSON.stringify({ error: err.message || 'Something went wrong.' }) };
  }
};
