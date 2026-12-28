const fl = require('./lib/focus-list');
const { focusAccess, json, fail, easternDate } = require('./lib/focus-list-http');

// Focus List: add a task (no pageId) or update one (pageId). POST JSON:
// { pageId?, who, goal, area, status, note, target, completed, outcome, story }
// Each change is added to the task's Status history with the date and the
// name of the admin or liaison who made it.
exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  try {
    const access = focusAccess(event);
    let body;
    try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Bad request.' }); }
    const task = await fl.save(body, access.session, easternDate(), access.scope);
    delete task.historyText;
    return json(200, { task: task });
  } catch (err) { return fail(err); }
};
