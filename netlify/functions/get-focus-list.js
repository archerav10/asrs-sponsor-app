const fl = require('./lib/focus-list');
const { focusAccess, json, fail, easternDate } = require('./lib/focus-list-http');

// Focus List (dashboard tab and Liaison app): the roster limited to the
// caller's homes (a liaison: the home picked in the app), every open task,
// and tasks closed in the last 60 days. GET, no parameters.
exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });
  try {
    const access = focusAccess(event);
    return json(200, await fl.load(access.scope, easternDate()));
  } catch (err) { return fail(err); }
};
