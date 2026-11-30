const { requireSession } = require('./lib/session');
const { SERVICES } = require('./lib/annual-planning');
const { facilityToday } = require('./lib/daily-progress-notes');
const review = require('./lib/quarterly-pc-review');
const { buildQuarterlyPcReviewPdf } = require('./lib/quarterly-pc-review-pdf');

// Admin dashboard: the Quarterly Person-Centered Review.
// body: { location, resident, service, quarterStart, action, rows, data, signatureStrokes }
//   save      keep the draft (no checks)
//   preview   the PDF as it would print now (nothing saved); base64
//   finalize  check everything's answered and signed, build the PDF, file
//             it to the resident's Quarterly Report folder, mark the
//             Quarterly Progress Report done, lock the review
//   download  a finalized review's PDF again (rebuilt from what was filed)
exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method not allowed' };
  try {
    const session = requireSession(event);
    if (session.accountType !== 'admin-dashboard') {
      return { statusCode: 403, body: JSON.stringify({ error: 'Not authorized for the admin dashboard.' }) };
    }
    const b = JSON.parse(event.body || '{}');
    if (!b.location || !b.resident || !b.service || !/^\d{4}-\d{2}-\d{2}$/.test(b.quarterStart || '')) {
      return { statusCode: 400, body: JSON.stringify({ error: 'location, resident, service and quarterStart are required.' }) };
    }
    if (SERVICES.indexOf(b.service) === -1) return { statusCode: 400, body: JSON.stringify({ error: 'Unknown service.' }) };
    if ((session.grantedLocations || []).indexOf(b.location) === -1) {
      return { statusCode: 403, body: JSON.stringify({ error: 'Not authorized for that location.' }) };
    }
    const who = session.name || session.email || 'Admin';
    const filename = function (report) { return review.reportFilename(b.location, b.resident, b.service, report.quarter); };

    if (b.action === 'preview' || b.action === 'download') {
      const report = await review.loadReport(b.location, b.resident, b.service, b.quarterStart);
      let data;
      if (b.action === 'download') {
        if (report.reportStatus !== 'Finalized') return { statusCode: 409, body: JSON.stringify({ error: 'This review isn’t finalized yet.' }) };
        data = review.pdfData(report, { rows: {}, data: report.data, signatureStrokes: report.signatureStrokes }, report.finalizedAt);
      } else {
        data = review.pdfData(report, review.cleanInput(b), '');
      }
      const bytes = await buildQuarterlyPcReviewPdf(data);
      return { statusCode: 200, body: JSON.stringify({ filename: (b.action === 'preview' ? 'PREVIEW_' : '') + filename(report), pdfBase64: Buffer.from(bytes).toString('base64') }) };
    }
    if (b.action === 'save') {
      await review.saveReport(b.location, b.resident, b.service, b.quarterStart, b, who, {});
      return { statusCode: 200, body: JSON.stringify({ success: true, savedAt: facilityToday() }) };
    }
    if (b.action === 'finalize') {
      const result = await review.finalizeReport(b.location, b.resident, b.service, b.quarterStart, b, who, buildQuarterlyPcReviewPdf);
      return { statusCode: 200, body: JSON.stringify(Object.assign({ success: true }, result)) };
    }
    return { statusCode: 400, body: JSON.stringify({ error: 'Unknown action.' }) };
  } catch (err) {
    if (!err.statusCode || err.statusCode >= 500) console.error(err);
    return { statusCode: err.statusCode || 500, body: JSON.stringify({ error: err.message || 'Something went wrong.' }) };
  }
};
