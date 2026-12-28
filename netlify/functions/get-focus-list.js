const fl = require('./lib/focus-list');
const { adminSession, json, fail, easternDate } = require('./lib/focus-list-http');

// Focus List tab: the roster (limited to the admin's homes), every open
// task, and tasks closed in the last 60 days. GET, no parameters.
exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });
  try {
    const session = adminSession(event);
    return json(200, await fl.load(session.grantedLocations || [], easternDate()));
  } catch (err) { return fail(err); }
};
