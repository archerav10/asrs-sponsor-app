const { requireSession } = require('./session');

// Shared by the Focus List endpoints: admin-dashboard sessions only, and
// friendlier wording for Notion's "not shared" / "token refused" answers.
function adminSession(event) {
  const session = requireSession(event);
  if (session.accountType !== 'admin-dashboard') { const e = new Error('Not authorized for the admin dashboard.'); e.statusCode = 403; throw e; }
  return session;
}
function friendly(err) {
  const m = String(err.message || 'Something went wrong.');
  if (/Notion API error 404/.test(m)) return 'The Focus Roster or Monthly Focus Goals database isn\u2019t shared with the app\u2019s Notion connection. In Notion, open each one, choose ••• > Connections, and add the app\u2019s connection.';
  if (/Notion API error 401/.test(m)) return 'The app\u2019s Notion token was refused (it may have expired). Update NOTION_TOKEN in Netlify.';
  return m.length > 300 ? m.slice(0, 300) + '…' : m;
}
function json(status, body) { return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }; }
function fail(err) { if (!err.statusCode) console.error(err); return json(err.statusCode || 500, { error: friendly(err) }); }
function easternDate() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }
module.exports = { adminSession, friendly, json, fail, easternDate };
