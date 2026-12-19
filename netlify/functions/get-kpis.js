const { requireSession } = require('./lib/session');
const kpis = require('./lib/kpis');

// KPIs tab (read-only). GET ?section=<name>&year=yyyy[&location=Name]
// One section per request (see lib/kpis.js), limited to the locations
// this admin is granted.
exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });
  try {
    const session = requireSession(event);
    if (session.accountType !== 'admin-dashboard') return json(403, { error: 'Not authorized for the admin dashboard.' });
    const q = event.queryStringParameters || {};
    const data = await kpis.section(q.section, { year: q.year, location: q.location || '', locations: session.grantedLocations || [] });
    return json(200, data);
  } catch (err) {
    if (!err.statusCode) console.error(err);
    return json(err.statusCode || 500, { error: friendly(err) });
  }
};

// Notion answers 404 when a database isn't shared with the app's integration.
function friendly(err) {
  const m = String(err.message || 'Something went wrong.');
  if (/Notion API error 404/.test(m)) return 'This data isn\u2019t shared with the app\u2019s Notion connection. In Notion, open the database, choose ••• > Connections, and add the app\u2019s connection.';
  if (/Notion API error 401/.test(m)) return 'The app\u2019s Notion token was refused (it may have expired). Update NOTION_TOKEN in Netlify.';
  return m.length > 300 ? m.slice(0, 300) + '…' : m;
}

function json(status, body) { return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }; }
