const { updatePage } = require('./notion');
const { sendSms } = require('./twilio');
const { routineRecipientsForLocation } = require('./notification-recipients');
const { facilityToday } = require('./daily-progress-notes');
const qp = require('./quarterly-progress');

const LOCATIONS = ['Longstreet', 'Mylan', 'Reigel', 'Janeway', 'BlossomView', 'Philray'];

function shortDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// Daily: texts each home's sponsors (routine-notification sponsors only,
// not admins) when a resident's Quarterly Progress opens, and a reminder
// on day 7 if it isn't submitted. One text per home per kind, naming the
// residents. Only while the sponsor's 10 days are still running, so an
// old quarter never sets off a text. Each text is recorded on the
// quarter's review row (Opened Text Sent / Reminder Text Sent) so a
// same-day retry never sends twice; the row is created if needed.
async function runQuarterlyProgressTexts(options) {
  options = options || {};
  // Midday UTC is the same calendar day in US/Eastern, so ?asOf= means that day.
  const now = options.asOf ? new Date(options.asOf + 'T16:00:00Z') : new Date();
  const today = facilityToday(now);
  const results = [];

  for (const location of LOCATIONS) {
    const opened = [];
    const reminders = [];
    for (const resident of await qp.residentsAtLocation(location)) {
      const entries = await qp.sponsorQuarters(location, resident, now);
      const reviews = await qp.reviewsForResident(location, resident);
      for (const e of entries) {
        if (e.status === 'Submitted' || today > e.sponsorDue) continue;
        const review = reviews.find(function (r) { return r.service === e.service && r.quarterStart === e.quarter.start; }) || null;
        const reminderDay = qp.addDays(e.quarter.end, qp.REMINDER_DAY);
        const item = { resident: resident, entry: e, review: review };
        if (!(review && review.openedTextSent)) opened.push(item);
        else if (today >= reminderDay && !(review && review.reminderTextSent)) reminders.push(item);
      }
    }
    if (!opened.length && !reminders.length) continue;

    const recipients = (await routineRecipientsForLocation(location)).filter(function (r) { return r.role === 'sponsor'; });
    const describe = function (items) {
      return items.map(function (i) { return i.resident + ' (' + shortDate(i.entry.quarter.start) + '–' + shortDate(i.entry.quarter.end) + ', due ' + shortDate(i.entry.sponsorDue) + ')'; }).join('; ');
    };
    const messages = [];
    if (opened.length) {
      messages.push({ kind: 'opened', items: opened, text: 'ASRS ' + location + ': Quarterly Progress is open for ' + describe(opened) +
        '. Open the sponsor app, tap Quarterly Progress, and tell us how each goal went this quarter. About 5 minutes.' });
    }
    if (reminders.length) {
      messages.push({ kind: 'reminder', items: reminders, text: 'ASRS ' + location + ' reminder: Quarterly Progress still needs your answers for ' + describe(reminders) +
        '. Open the sponsor app and tap Quarterly Progress.' });
    }

    for (const m of messages) {
      if (options.dryRun) {
        results.push({ location: location, kind: m.kind, message: m.text, recipients: recipients.map(function (r) { return r.name + ' (' + r.phone + ')'; }) });
        continue;
      }
      if (!recipients.length) {
        results.push({ location: location, kind: m.kind, sent: 0, note: 'No sponsor with a phone number and routine notifications on.' });
        continue;
      }
      for (const r of recipients) await sendSms(r.phone, m.text);
      const prop = m.kind === 'opened' ? 'Opened Text Sent' : 'Reminder Text Sent';
      for (const i of m.items) {
        const flag = {};
        flag[prop] = { date: { start: today } };
        if (i.review) await updatePage(i.review.id, flag);
        else await qp.createReview(location, i.resident, i.entry, flag);
      }
      results.push({ location: location, kind: m.kind, sent: recipients.length, residents: m.items.map(function (i) { return i.resident; }) });
    }
  }
  return { dryRun: !!options.dryRun, today: today, results: results };
}

module.exports = { runQuarterlyProgressTexts };
