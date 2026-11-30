const { runQuarterlyProgressTexts } = require('./lib/quarterly-progress-texts');

// Not scheduled: open in a browser to test. Gated by NOTIFICATION_TEST_SECRET.
// Dry run (composes texts, sends nothing) unless &send=true is POSTed;
// &asOf=YYYY-MM-DD simulates that day. Same conventions as the other
// test-check-*.js endpoints.
exports.handler = async function (event) {
  const params = event.queryStringParameters || {};
  const secret = process.env.NOTIFICATION_TEST_SECRET;
  if (!secret || params.secret !== secret) {
    return { statusCode: 403, body: JSON.stringify({ error: 'Missing or incorrect secret.' }) };
  }
  const send = params.send === 'true' && event.httpMethod === 'POST';
  const result = await runQuarterlyProgressTexts({ dryRun: !send, asOf: params.asOf || null });
  return { statusCode: 200, body: JSON.stringify(result, null, 2) };
};
