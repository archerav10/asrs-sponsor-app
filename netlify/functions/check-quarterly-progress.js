const { runQuarterlyProgressTexts } = require('./lib/quarterly-progress-texts');

// Scheduled (see netlify.toml), daily: "Quarterly Progress is open" and
// day-7 reminder texts to sponsors. See lib/quarterly-progress-texts.js.
exports.handler = async function () {
  const result = await runQuarterlyProgressTexts();
  return { statusCode: 200, body: JSON.stringify(result) };
};
