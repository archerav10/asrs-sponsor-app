const { requireSession } = require('./lib/session');
const { SERVICES, DEFAULT_SERVICE, findRecord, recordFromPage, computePeriodEndDate, oneYearLater } = require('./lib/annual-planning');
const { SECTIONS, RISK_TYPES, ROUTINE_SUPPORTS, listOutcomes } = require('./lib/isp-outcomes');
const { findQuestionsForDate, facilityToday } = require('./lib/daily-progress-notes');

function pad2(n) { return String(n).padStart(2, '0'); }
function iso(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function oneYearEarlier(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return iso(new Date(d.getFullYear() - 1, d.getMonth(), d.getDate()));
}

// The ISP Outcomes panel on a resident's Annual Planning screen: this ISP
// year's outcome rows (the rows of the quarterly review, ASRS-620-04),
// the ISP ID#, the resident's current daily note goals to fill sponsor
// wording from, and whether last year has rows to copy. Read-only: it
// uses the record's stored Effective Date and never rolls the cycle.
exports.handler = async function (event) {
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method not allowed' };
  try {
    const session = requireSession(event);
    if (session.accountType !== 'admin-dashboard') {
      return { statusCode: 403, body: JSON.stringify({ error: 'Not authorized for the admin dashboard.' }) };
    }
    const params = event.queryStringParameters || {};
    const location = params.location;
    const resident = params.resident;
    const service = params.service || DEFAULT_SERVICE;
    if (!location || !resident) return { statusCode: 400, body: JSON.stringify({ error: 'Location and resident are required.' }) };
    if (SERVICES.indexOf(service) === -1) return { statusCode: 400, body: JSON.stringify({ error: 'Unknown service.' }) };
    if ((session.grantedLocations || []).indexOf(location) === -1) {
      return { statusCode: 403, body: JSON.stringify({ error: 'Not authorized for that location.' }) };
    }

    const record = recordFromPage(await findRecord(location, resident, service));
    const base = { location: location, resident: resident, service: service, sections: SECTIONS, riskTypes: RISK_TYPES, routineSupports: ROUTINE_SUPPORTS };
    if (!record || !record.effectiveDate) {
      return { statusCode: 200, body: JSON.stringify(Object.assign(base, { hasCycle: false })) };
    }

    const ispStart = record.effectiveDate;
    const ispEnd = iso(computePeriodEndDate(ispStart));
    const previousStart = oneYearEarlier(ispStart);
    const results = await Promise.all([
      listOutcomes(location, resident, service, ispStart),
      listOutcomes(location, resident, service, previousStart),
      // Goals to fill a sponsor's wording from: the daily note questions
      // in effect today (Text questions only; checklists and the
      // exceptional-day question aren't goals). A problem here never
      // stops the panel from loading.
      findQuestionsForDate(location, resident, facilityToday()).catch(function (e) {
        console.error('ISP outcomes: daily note goals failed', e);
        return [];
      })
    ]);

    return {
      statusCode: 200,
      body: JSON.stringify(Object.assign(base, {
        hasCycle: true,
        ispStart: ispStart,
        ispEnd: ispEnd,
        nextIspStart: oneYearLater(ispStart),
        ispId: record.ispId || '',
        outcomes: results[0],
        previousIspStart: previousStart,
        previousCount: results[1].length,
        dailyNoteGoals: results[2]
          .filter(function (q) { return q.type === 'Text' && q.text; })
          .map(function (q) { return { key: q.key, text: q.text }; })
      }))
    };
  } catch (err) {
    if (!err.statusCode || err.statusCode >= 500) console.error(err);
    return { statusCode: err.statusCode || 500, body: JSON.stringify({ error: err.message || 'Something went wrong.' }) };
  }
};
