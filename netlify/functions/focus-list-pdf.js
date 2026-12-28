const fl = require('./lib/focus-list');
const { buildFocusListPdf } = require('./lib/focus-list-pdf');
const { adminSession, json, fail, easternDate } = require('./lib/focus-list-http');

// Focus List: printable PDF for the people and homes chosen on the tab.
// POST JSON { who: [rosterId, ...], includeDone, includeHistory, pagePerPerson }
exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  try {
    const session = adminSession(event);
    let body;
    try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Bad request.' }); }
    const today = easternDate();
    const options = { includeDone: body.includeDone !== false, includeHistory: !!body.includeHistory, pagePerPerson: !!body.pagePerPerson, notes: true };
    const data = await fl.pdfData(body.who, options, session, today);
    const pdf = await buildFocusListPdf(data);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="ASRS Focus List ' + today + '.pdf"', 'Cache-Control': 'no-store' },
      body: Buffer.from(pdf).toString('base64'),
      isBase64Encoded: true
    };
  } catch (err) { return fail(err); }
};
