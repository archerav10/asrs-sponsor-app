const { requireSession } = require('./lib/session');
const qi = require('./lib/qi-rm');
const rep = require('./lib/qi-report');

// QI & RM tab: the monthly report's details (prepared by, dates,
// attendees, workbook links), saved per month in QI Monthly Reports.
// Executive Director and Risk Manager only.
//   reportInfo { month }
//   saveReportInfo { month, preparedBy, datePrepared, meetingDate, attendees, riskToolLink, qiToolLink }
// Everything else in the QI & RM Plan is kept in the Risk Tracking Tool.

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  try {
    const session = requireSession(event);
    if (session.accountType !== 'admin-dashboard') return json(403, { error: 'Not authorized for the admin dashboard.' });
    await qi.requireQiAccess(session);
    const by = session.name || session.email;
    const b = JSON.parse(event.body || '{}');
    switch (b.action) {
      case 'reportInfo': return json(200, { info: await rep.reportInfo(b.month) });
      case 'saveReportInfo': return json(200, { info: await rep.saveReportInfo(b, by) });
      default: return json(400, { error: 'Unknown action.' });
    }
  } catch (err) {
    if (!err.statusCode) console.error(err);
    return json(err.statusCode || 500, { error: err.message || 'Something went wrong.' });
  }
};

function json(status, body) { return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }; }
