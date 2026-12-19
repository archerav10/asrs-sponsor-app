const lz = require('./lib/liaison');
const qn = require('./lib/questionnaires');

// The Jotform link for a questionnaire, prefilled for this home, resident,
// person and liaison, with the signed app_tracking value.
//   GET ?audience=Resident&resident=AR          (resident interview)
//   GET ?audience=Sponsor|DSP&spokeWith=Name     (Sponsor/DSP Questionnaire; no resident)
exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method not allowed' };
  try {
    const session = lz.requireLiaison(event);
    const q = event.queryStringParameters || {};
    if (qn.AUDIENCES.indexOf(q.audience) === -1) throw lz.httpError(400, 'Choose a questionnaire.');
    const residents = (session.residentInitials || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    const isResident = q.audience === 'Resident';
    if (isResident && !q.resident) throw lz.httpError(400, 'Choose a resident.');
    if (isResident && residents.indexOf(q.resident) === -1) throw lz.httpError(403, 'That resident isn\'t at this home.');
    if (!isResident && !String(q.spokeWith || '').trim()) throw lz.httpError(400, 'Say who you\'re completing this with.');
    const links = await qn.activeLinks();
    const link = isResident ? qn.pickLink(links, session.location, 'Resident') : qn.pickStaffLink(links, session.location);
    if (!link) throw lz.httpError(404, 'No ' + (isResident ? 'resident interview' : 'Sponsor/DSP questionnaire') + ' is set up for ' + session.location + ' yet. Add one in the Questionnaire Links table in Notion.');
    const payload = {
      a: q.audience,
      l: session.location,
      r: isResident ? q.resident : '',
      s: String(q.spokeWith || '').slice(0, 80),
      n: session.name || session.email,
      e: session.email,
      p: lz.periodOf(lz.easternDate()),
      t: Date.now()
    };
    const tracking = qn.signTracking(payload);
    const url = qn.buildFormUrl(link, payload, tracking);
    // Kept so a submission whose hidden tracking field came back empty can
    // still be matched to this home and resident.
    await qn.recordOpened(payload, link, tracking).catch(function (e) { console.error('recordOpened failed', e); });
    return { statusCode: 200, body: JSON.stringify({ url: url, name: link.name }) };
  } catch (err) {
    if (!err.statusCode) console.error(err);
    return { statusCode: err.statusCode || 500, body: JSON.stringify({ error: err.message || 'Something went wrong.' }) };
  }
};
