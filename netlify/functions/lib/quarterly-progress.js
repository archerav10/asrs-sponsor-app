const { queryDatabaseAll, updatePage, createPage, getPlainText } = require('./notion');
const { ANNUAL_PLANNING_DB_ID, findRecordsForResident } = require('./annual-planning');
const { computeQuarters, itemsForQuarter } = require('./quarterly-reporting');
const { listOutcomes, sponsorPrompt } = require('./isp-outcomes');
const { facilityToday } = require('./daily-progress-notes');

// The sponsor's part of the Quarterly Person-Centered Review
// (ASRS-620-04): when a resident's quarter ends, the sponsor/liaison app
// asks about each ISP outcome marked Ask Sponsor (status + a short
// progress description). No signature; admin completes the rest of the
// report on the dashboard.
//
// - One "Quarterly PC Reviews" row per Location + Resident + Service +
//   Quarter Start, created the first time the sponsor saves (or when the
//   "quarter is open" text goes out). Admin's part (step 3) adds to it.
// - One "Quarterly PC Review Answers" row per goal per review, related
//   to its review, holding a copy of the goal as asked (so a later edit
//   to the ISP outcome doesn't change what the sponsor answered).
//
// Which quarter is asked: per service, the most recently ended quarter
// (current or prior ISP year) that has Ask Sponsor outcomes and whose
// Quarterly Progress Report isn't done yet, plus any older one the
// sponsor already started and hasn't submitted. Older quarters that never
// got a report are left to admin, so the sponsor doesn't open the app to
// a pile of overdue requests. The sponsor's answers are due 10 days after
// the quarter ends.
const REVIEWS_DB_ID = process.env.QUARTERLY_PC_REVIEWS_DB_ID;
const ANSWERS_DB_ID = process.env.QUARTERLY_PC_REVIEW_ANSWERS_DB_ID;

const SPONSOR_DAYS = 10;
const REMINDER_DAY = 7; // day after the quarter ends that the reminder text goes out
const STATUSES = ['Achieved', 'On track', 'Limited or no progress'];
const STATUS_HELP = {
  'Achieved': 'Accomplished, can come off the plan',
  'On track': 'Progressing as expected, no gaps or barriers',
  'Limited or no progress': 'Gaps, barriers, or going backward'
};
const DESCRIPTION_LIMIT = 4000;
const REPORT_STEP_KEY = 'QuarterlyProgressReport';

function requireDbs() {
  if (!REVIEWS_DB_ID || !ANSWERS_DB_ID) {
    throw Object.assign(new Error('QUARTERLY_PC_REVIEWS_DB_ID / QUARTERLY_PC_REVIEW_ANSWERS_DB_ID are not set in Netlify.'), { statusCode: 500 });
  }
}

function pad2(n) { return String(n).padStart(2, '0'); }
function iso(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return iso(d);
}
function oneYearEarlier(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return iso(new Date(d.getFullYear() - 1, d.getMonth(), d.getDate()));
}
function richText(s) {
  s = String(s || '');
  const out = [];
  for (let i = 0; i < s.length; i += 2000) out.push({ text: { content: s.slice(i, i + 2000) } });
  return out;
}
function dateProp(v) { return { date: v ? { start: v } : null }; }

function reviewFromPage(page) {
  const p = page.properties;
  return {
    id: page.id,
    service: getPlainText(p['Service']),
    ispStart: getPlainText(p['ISP Start']),
    quarterStart: getPlainText(p['Quarter Start']),
    quarterEnd: getPlainText(p['Quarter End']),
    sponsorDue: getPlainText(p['Sponsor Due']),
    sponsorStatus: getPlainText(p['Sponsor Status']) || 'Not started',
    sponsorSavedBy: getPlainText(p['Sponsor Saved By']),
    sponsorSubmittedBy: getPlainText(p['Sponsor Submitted By']),
    sponsorSubmittedAt: getPlainText(p['Sponsor Submitted At']),
    openedTextSent: getPlainText(p['Opened Text Sent']),
    reminderTextSent: getPlainText(p['Reminder Text Sent'])
  };
}

function answerFromPage(page) {
  const p = page.properties;
  return {
    id: page.id,
    outcomeId: getPlainText(p['Outcome ID']),
    section: getPlainText(p['Section']),
    statement: getPlainText(p['Outcome Statement']),
    prompt: getPlainText(p['Sponsor Prompt']),
    order: (p['Order'] && typeof p['Order'].number === 'number') ? p['Order'].number : 0,
    sponsorStatus: getPlainText(p['Sponsor Status']),
    sponsorDescription: getPlainText(p['Sponsor Description'])
  };
}

async function reviewsForResident(location, resident) {
  requireDbs();
  const pages = await queryDatabaseAll(REVIEWS_DB_ID, {
    and: [
      { property: 'Location', select: { equals: location } },
      { property: 'Resident Initials', rich_text: { equals: resident } },
      { property: 'Active', checkbox: { equals: true } }
    ]
  });
  return pages.map(reviewFromPage);
}

async function answersForReview(reviewId) {
  requireDbs();
  const pages = await queryDatabaseAll(ANSWERS_DB_ID, {
    and: [
      { property: 'Review', relation: { contains: reviewId } },
      { property: 'Active', checkbox: { equals: true } }
    ]
  });
  return pages.map(answerFromPage);
}

async function reportDone(location, resident, service, quarterStart) {
  const items = await itemsForQuarter(location, resident, service, quarterStart);
  return items.some(function (i) { return i.stepKey === REPORT_STEP_KEY && i.done; });
}

// Every quarter the sponsor should see right now for one resident, one
// per entry (service + quarter), with its goals and any saved answers.
// Submitted ones are included (read-only on the phone) until admin's
// report is done.
async function sponsorQuarters(location, resident, now) {
  const today = facilityToday(now);
  const records = (await findRecordsForResident(location, resident)).filter(function (r) { return r && r.effectiveDate; });
  if (!records.length) return [];
  const reviews = await reviewsForResident(location, resident);
  const reviewFor = function (service, quarterStart) {
    return reviews.find(function (r) { return r.service === service && r.quarterStart === quarterStart; }) || null;
  };

  const entries = [];
  for (const record of records) {
    const service = record.service;
    // Ended quarters (current and prior ISP year) that have goals to ask.
    const candidates = [];
    for (const ispStart of [record.effectiveDate, oneYearEarlier(record.effectiveDate)]) {
      const asked = (await listOutcomes(location, resident, service, ispStart)).filter(function (o) { return o.askSponsor; });
      if (!asked.length) continue;
      computeQuarters(ispStart).forEach(function (q) {
        if (today >= q.dueDate) candidates.push({ ispStart: ispStart, quarter: q, outcomes: asked });
      });
    }
    if (!candidates.length) continue;
    candidates.sort(function (a, b) { return a.quarter.end < b.quarter.end ? -1 : 1; });
    const latest = candidates[candidates.length - 1];
    const picked = candidates.filter(function (c) {
      if (c === latest) return true;
      const rv = reviewFor(service, c.quarter.start);
      return rv && rv.sponsorStatus === 'In progress';
    });

    for (const c of picked) {
      if (await reportDone(location, resident, service, c.quarter.start)) continue;
      const review = reviewFor(service, c.quarter.start);
      const saved = review ? await answersForReview(review.id) : [];
      const submitted = !!(review && review.sponsorStatus === 'Submitted');
      // Submitted: exactly what was answered. Otherwise: the goals as they
      // stand now, with any saved answers filled in.
      const goals = submitted
        ? saved.slice().sort(function (a, b) { return a.order - b.order; }).map(function (a) {
            return { outcomeId: a.outcomeId, prompt: a.prompt || a.statement, status: a.sponsorStatus, description: a.sponsorDescription };
          })
        : c.outcomes.map(function (o) {
            const a = saved.find(function (x) { return x.outcomeId === o.id; });
            return { outcomeId: o.id, prompt: sponsorPrompt(o), status: a ? a.sponsorStatus : '', description: a ? a.sponsorDescription : '' };
          });
      entries.push({
        service: service,
        ispStart: c.ispStart,
        quarter: { index: c.quarter.index, start: c.quarter.start, end: c.quarter.end },
        sponsorDue: addDays(c.quarter.end, SPONSOR_DAYS),
        status: review ? review.sponsorStatus : 'Not started',
        submittedBy: review ? review.sponsorSubmittedBy : '',
        submittedAt: review ? review.sponsorSubmittedAt : '',
        reviewId: review ? review.id : null,
        goals: goals,
        _outcomes: c.outcomes
      });
    }
  }
  entries.sort(function (a, b) { return a.quarter.end < b.quarter.end ? -1 : 1; });
  return entries;
}

// What the phone gets (internal fields stripped).
function publicEntry(e) {
  const out = Object.assign({}, e);
  delete out._outcomes;
  return out;
}

// Traffic light for a resident's entries: red once any unsubmitted one is
// past its sponsor due date, yellow while one is open, else green.
function lightFor(entries, now) {
  const today = facilityToday(now);
  const open = entries.filter(function (e) { return e.status !== 'Submitted'; });
  if (!open.length) return 'green';
  return open.some(function (e) { return today > e.sponsorDue; }) ? 'red' : 'yellow';
}

async function createReview(location, resident, entry, extra) {
  requireDbs();
  const page = await createPage(REVIEWS_DB_ID, Object.assign({
    'Record Title': { title: richText(location + ' - ' + resident + ' - ' + entry.service + ' - Q' + entry.quarter.index + ' ' + entry.quarter.start) },
    'Location': { select: { name: location } },
    'Resident Initials': { rich_text: richText(resident) },
    'Service': { select: { name: entry.service } },
    'ISP Start': dateProp(entry.ispStart),
    'Quarter Start': dateProp(entry.quarter.start),
    'Quarter End': dateProp(entry.quarter.end),
    'Sponsor Due': dateProp(entry.sponsorDue),
    'Sponsor Status': { select: { name: 'Not started' } },
    'Active': { checkbox: true }
  }, extra || {}));
  return reviewFromPage(page);
}

// Checks one goal's answer. Blank is allowed when saving; submitting
// requires both a status and a description.
function cleanAnswer(raw) {
  raw = raw || {};
  const status = STATUSES.indexOf(raw.status) !== -1 ? raw.status : '';
  const description = String(raw.description || '').trim().slice(0, DESCRIPTION_LIMIT);
  return { status: status, description: description };
}

// Saves (and optionally submits) the sponsor's answers for one entry.
// The entry must be one the sponsor can answer right now (re-derived
// here, never trusted from the client) and not already submitted.
async function saveSponsorAnswers(location, resident, service, quarterStart, rawAnswers, who, submit, now) {
  const bad = function (msg, code) { return Object.assign(new Error(msg), { statusCode: code || 400 }); };
  const entries = await sponsorQuarters(location, resident, now);
  const entry = entries.find(function (e) { return e.service === service && e.quarter.start === quarterStart; });
  if (!entry) throw bad('This quarter isn\'t open for answers any more. Go back and reopen Quarterly Progress.', 409);
  if (entry.status === 'Submitted') throw bad('These answers were already submitted.', 409);

  rawAnswers = rawAnswers || {};
  const answers = entry._outcomes.map(function (o) {
    return { outcome: o, answer: cleanAnswer(rawAnswers[o.id]) };
  });
  if (submit) {
    const missing = answers.filter(function (a) { return !a.answer.status || !a.answer.description; });
    if (missing.length) {
      throw bad('Answer every goal before submitting: choose a status and describe progress for ' +
        missing.map(function (a) { return '"' + sponsorPrompt(a.outcome) + '"'; }).join(', ') + '.');
    }
  }

  const today = facilityToday(now);
  let review = entry.reviewId ? { id: entry.reviewId } : await createReview(location, resident, entry);
  const reviewProps = {
    'Sponsor Status': { select: { name: submit ? 'Submitted' : 'In progress' } },
    'Sponsor Saved By': { rich_text: richText(who) }
  };
  if (submit) {
    reviewProps['Sponsor Submitted By'] = { rich_text: richText(who) };
    reviewProps['Sponsor Submitted At'] = dateProp(today);
  }

  const saved = entry.reviewId ? await answersForReview(entry.reviewId) : [];
  await Promise.all(answers.map(function (a, i) {
    const o = a.outcome;
    const props = {
      'Section': { select: { name: o.section } },
      'Outcome Statement': { rich_text: richText(o.statement) },
      'Sponsor Prompt': { rich_text: richText(sponsorPrompt(o)) },
      'Start Date': dateProp(o.startDate),
      'End Date': dateProp(o.endDate),
      'Order': { number: i + 1 },
      'Sponsor Status': { select: a.answer.status ? { name: a.answer.status } : null },
      'Sponsor Description': { rich_text: richText(a.answer.description) }
    };
    const existing = saved.find(function (s) { return s.outcomeId === o.id; });
    if (existing) return updatePage(existing.id, props);
    return createPage(ANSWERS_DB_ID, Object.assign({
      'Answer Title': { title: richText(resident + ' - Q' + entry.quarter.index + ' ' + entry.quarter.start + ' - ' + (o.statement || sponsorPrompt(o)).slice(0, 80)) },
      'Review': { relation: [{ id: review.id }] },
      'Outcome ID': { rich_text: richText(o.id) },
      'Active': { checkbox: true }
    }, props));
  }));
  await updatePage(review.id, reviewProps);

  return { status: submit ? 'Submitted' : 'In progress', submittedAt: submit ? today : '' };
}

// Every resident at a location with an Annual Planning record, for the
// daily texts.
async function residentsAtLocation(location) {
  const pages = await queryDatabaseAll(ANNUAL_PLANNING_DB_ID, {
    and: [
      { property: 'Location', select: { equals: location } },
      { property: 'Active', checkbox: { equals: true } }
    ]
  });
  const set = new Set();
  pages.forEach(function (page) {
    const initials = getPlainText(page.properties['Resident Initials']);
    if (initials) set.add(initials);
  });
  return Array.from(set).sort();
}

module.exports = {
  SPONSOR_DAYS,
  REMINDER_DAY,
  STATUSES,
  STATUS_HELP,
  sponsorQuarters,
  publicEntry,
  lightFor,
  saveSponsorAnswers,
  createReview,
  reviewsForResident,
  answersForReview,
  residentsAtLocation,
  addDays
};
