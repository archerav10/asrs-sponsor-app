const { queryDatabaseAll, updatePage, createPage, getPlainText, getPage } = require('./notion');
const { findRecord, recordFromPage, computePeriodEndDate, computeFolderName, driveFolderIdFromUrl } = require('./annual-planning');
const { computeQuarters, itemsForQuarter, markQuarterlyStepDone, QUARTERLY_REPORT_SUBFOLDER_NAME } = require('./quarterly-reporting');
const { listOutcomes, sponsorPrompt } = require('./isp-outcomes');
const { findQuestionsForDate, facilityToday } = require('./daily-progress-notes');
const qp = require('./quarterly-progress');

// Admin's part of the Quarterly Person-Centered Review (ASRS-620-04),
// completed on the dashboard. Builds on the sponsor's answers (step 2):
// every ISP outcome row gets a final status, status description and plan
// change; plus the page 3 questions, the page 4 satisfaction survey,
// notes and the "Completed by" signature. Finalizing makes the PDF, files
// it to the resident's Quarterly Report folder through the same Zap as a
// manual upload, and marks the Quarterly Progress Report done.
//
// Stored on the Quarterly PC Reviews row (Report Status, Review Data JSON,
// Admin Saved By/At, Finalized By/At, Signature Strokes, PDF Filename) and
// one Quarterly PC Review Answers row per outcome (Final Status/Description,
// Plan Change, Plan Change Description, Edited By Admin). The sponsor's own
// answer stays in the Sponsor columns untouched.
const ANSWERS_DB_ID = process.env.QUARTERLY_PC_REVIEW_ANSWERS_DB_ID;
const PROVIDER = 'Arch Support Residential Services';
const STATUSES = ['Achieved', 'On track', 'Limited or no progress'];
const YES_NO = ['Yes', 'No'];
const TEXT_LIMIT = 6000;

// "when": the answer that makes the describe box required ('Always' = always).
const REVIEW_QUESTIONS = [
  { key: 'q1', text: 'For the reporting period have there been any safety risks (health or behavioral) identified?', detail: 'If yes, describe risks and how they were/will be addressed and documented in the plan', when: 'Yes' },
  { key: 'q2', text: 'Does the person or substitute decision-maker desire and/or need any changes to the plan or services and supports?', detail: 'If yes, describe plans to address', when: 'Yes' },
  { key: 'q3', text: 'Is the person and substitute decision-maker satisfied with all services and supports?', detail: 'Describe how you know the response indicated and any plans to address dissatisfaction', when: 'Always' },
  { key: 'q4', text: 'Were all Medicaid services in the plan implemented?', detail: 'If no, describe plans to address', when: 'No' },
  { key: 'q5', text: 'Were there any significant events (health or otherwise) not reported above?', detail: 'If yes, describe', when: 'Yes' }
];
const SURVEY_QUESTIONS = [
  { key: 's1', text: 'Does the person like where they live and feel safe and comfortable in their home?', detail: 'If no, describe concerns and plans to address', when: 'No' },
  { key: 's2', text: 'Does the person feel staff and/or sponsors treat them with respect and kindness?', detail: 'If no, describe concerns and plans to address', when: 'No' },
  { key: 's3', text: 'Does the person get to make their own choices about daily routines (schedule, meals, clothing, free time)?', detail: 'If no, describe barriers and plans to increase choice', when: 'No' },
  { key: 's4', text: 'Is the person satisfied with how often they take part in community activities they enjoy?', detail: 'Describe activities and any the person wants more of', when: 'Always' },
  { key: 's5', text: 'Does the person feel they direct their own service planning (ISP goals, meetings, who attends)?', detail: 'If no, describe plans to increase the person’s participation', when: 'No' },
  { key: 's6', text: 'Is the person satisfied with their health care supports (appointments, medications, help when sick)?', detail: 'If no, describe concerns and plans to address', when: 'No' },
  { key: 's7', text: 'Is the substitute decision-maker satisfied with communication from ASRS (updates, responsiveness)?', detail: 'If no, describe plans to address', when: 'No' },
  { key: 's8', text: 'Does the person or substitute decision-maker have any complaints, concerns, or suggestions?', detail: 'If yes, describe and how they will be addressed', when: 'Yes' }
];
const RESPONSES_FROM = ['Person', 'Substitute decision-maker', 'Declined'];
const METHODS = ['In person', 'Phone', 'Pictures'];

function bad(msg, code) { return Object.assign(new Error(msg), { statusCode: code || 400 }); }
function pad2(n) { return String(n).padStart(2, '0'); }
function iso(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function oneYearEarlier(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return iso(new Date(d.getFullYear() - 1, d.getMonth(), d.getDate()));
}
function richText(s) {
  s = String(s || '');
  const out = [];
  for (let i = 0; i < s.length; i += 2000) out.push({ text: { content: s.slice(i, i + 2000) } });
  return out.slice(0, 100);
}
function clip(s, n) { return String(s || '').trim().slice(0, n || TEXT_LIMIT); }
function pick(v, list) { return list.indexOf(v) !== -1 ? v : ''; }
function parseJson(s, fallback) { try { return s ? JSON.parse(s) : fallback; } catch (e) { return fallback; } }
function sanitizeForFilename(s) { return (s || '').replace(/[^a-zA-Z0-9]+/g, ''); }

// The quarter being reported on, from the resident's current or prior ISP
// year. Must have ended (the report can only be written after).
async function resolveQuarter(location, resident, service, quarterStart, now) {
  const record = recordFromPage(await findRecord(location, resident, service));
  if (!record || !record.effectiveDate) throw bad('No Annual Planning cycle is on file for this resident and service.');
  for (const ispStart of [record.effectiveDate, oneYearEarlier(record.effectiveDate)]) {
    const q = computeQuarters(ispStart).find(function (x) { return x.start === quarterStart; });
    if (q) {
      if (facilityToday(now) < q.dueDate) throw bad('This quarter hasn’t ended yet. Its review opens ' + q.dueDate + '.', 403);
      return { record: record, ispStart: ispStart, ispEnd: iso(computePeriodEndDate(ispStart)), quarter: q };
    }
  }
  throw bad('That quarter is not part of the current or prior ISP year.');
}

function adminAnswerFromPage(page) {
  const p = page.properties;
  return {
    id: page.id,
    outcomeId: getPlainText(p['Outcome ID']),
    sponsorStatus: getPlainText(p['Sponsor Status']),
    sponsorDescription: getPlainText(p['Sponsor Description']),
    finalStatus: getPlainText(p['Final Status']),
    finalDescription: getPlainText(p['Final Description']),
    planChange: getPlainText(p['Plan Change']),
    planChangeDescription: getPlainText(p['Plan Change Description']),
    edited: !!(p['Edited By Admin'] && p['Edited By Admin'].checkbox),
    snapshot: parseJson(getPlainText(p['Outcome Snapshot']), null)
  };
}

async function loadReviewPage(location, resident, service, quarterStart) {
  const reviews = await qp.reviewsForResident(location, resident);
  const r = reviews.find(function (x) { return x.service === service && x.quarterStart === quarterStart; });
  if (!r) return null;
  const page = await getPage(r.id);
  return { review: r, page: page };
}

function adminFieldsFromPage(page) {
  const p = page ? page.properties : {};
  return {
    reportStatus: getPlainText(p['Report Status']) || 'Draft',
    data: parseJson(getPlainText(p['Review Data']), {}),
    adminSavedBy: getPlainText(p['Admin Saved By']),
    finalizedBy: getPlainText(p['Finalized By']),
    finalizedAt: getPlainText(p['Finalized At']),
    pdfFilename: getPlainText(p['PDF Filename']),
    signatureStrokes: parseJson(getPlainText(p['Signature Strokes']), [])
  };
}

function snapshotOf(o) {
  return {
    section: o.section, statement: o.statement, startDate: o.startDate, endDate: o.endDate,
    riskType: o.riskType, routineSupports: o.routineSupports, otherText: o.otherText,
    askSponsor: o.askSponsor, prompt: o.askSponsor ? sponsorPrompt(o) : ''
  };
}

// Everything the report screen (and the PDF) needs for one quarter.
async function loadReport(location, resident, service, quarterStart, now) {
  const q = await resolveQuarter(location, resident, service, quarterStart, now);
  const found = await loadReviewPage(location, resident, service, quarterStart);
  const admin = adminFieldsFromPage(found && found.page);
  const finalized = admin.reportStatus === 'Finalized';
  const saved = found ? (await queryDatabaseAll(ANSWERS_DB_ID, {
    and: [{ property: 'Review', relation: { contains: found.review.id } }, { property: 'Active', checkbox: { equals: true } }]
  })).map(adminAnswerFromPage) : [];

  // Rows: once finalized, exactly what was filed (snapshots). Otherwise
  // the ISP outcomes as they stand now, with anything saved filled in.
  let rows;
  if (finalized) {
    rows = saved.filter(function (a) { return a.snapshot; }).map(function (a) { return Object.assign({ outcomeId: a.outcomeId }, a.snapshot, rowValues(a)); });
    rows.sort(function (a, b) { return (a._order || 0) - (b._order || 0); });
  } else {
    const outcomes = await listOutcomes(location, resident, service, q.ispStart);
    rows = outcomes.map(function (o, i) {
      const a = saved.find(function (x) { return x.outcomeId === o.id; });
      const values = a ? rowValues(a) : { sponsorStatus: '', sponsorDescription: '', status: '', description: '', planChange: '', planChangeDescription: '', edited: false };
      return Object.assign({ outcomeId: o.id, _order: i }, snapshotOf(o), values);
    });
  }

  let residentName = resident;
  try {
    const qs = await findQuestionsForDate(location, resident, q.quarter.end);
    if (qs[0] && qs[0].residentFullName) residentName = qs[0].residentFullName;
  } catch (e) { /* initials are fine */ }

  const d = admin.data || {};
  return {
    location: location,
    resident: resident,
    service: service,
    provider: PROVIDER,
    quarter: { index: q.quarter.index, start: q.quarter.start, end: q.quarter.end, dueDate: q.quarter.dueDate },
    ispStart: q.ispStart,
    ispEnd: q.ispEnd,
    sponsor: found ? {
      status: found.review.sponsorStatus, submittedBy: found.review.sponsorSubmittedBy,
      submittedAt: found.review.sponsorSubmittedAt, due: found.review.sponsorDue
    } : { status: 'Not started', submittedBy: '', submittedAt: '', due: qp.addDays(q.quarter.end, qp.SPONSOR_DAYS) },
    reportStatus: admin.reportStatus,
    finalizedBy: admin.finalizedBy,
    finalizedAt: admin.finalizedAt,
    pdfFilename: admin.pdfFilename,
    adminSavedBy: admin.adminSavedBy,
    rows: rows.map(function (r) { const c = Object.assign({}, r); delete c._order; return c; }),
    data: {
      ispBelongsTo: d.ispBelongsTo || residentName,
      ispId: d.ispId !== undefined ? d.ispId : (q.record.ispId || ''),
      revision: d.revision !== undefined ? d.revision : '',
      review: d.review || {},
      survey: d.survey || {},
      notes: d.notes || '',
      ispRevisionDates: d.ispRevisionDates || ['', '', ''],
      completedBy: d.completedBy || ''
    },
    signatureStrokes: finalized ? admin.signatureStrokes : [],
    hasReviewRow: !!found,
    // Done some other way (a file uploaded on the Quarterly Reporting
    // screen) without being finalized here: the screen goes read-only.
    uploadedElsewhere: admin.reportStatus !== 'Finalized' && await reportDone(location, resident, service, quarterStart),
    statuses: STATUSES,
    reviewQuestions: REVIEW_QUESTIONS,
    surveyQuestions: SURVEY_QUESTIONS,
    responsesFrom: RESPONSES_FROM,
    methods: METHODS
  };
}

function rowValues(a) {
  return {
    sponsorStatus: a.sponsorStatus,
    sponsorDescription: a.sponsorDescription,
    // Until admin saves, the sponsor's answer is the starting point.
    status: a.finalStatus || a.sponsorStatus || '',
    description: a.finalDescription || a.sponsorDescription || '',
    planChange: a.planChange,
    planChangeDescription: a.planChangeDescription,
    edited: a.edited
  };
}

// Normalizes what the screen sent.
function cleanInput(input) {
  input = input || {};
  const rowsIn = input.rows || {};
  const rows = {};
  Object.keys(rowsIn).forEach(function (id) {
    const r = rowsIn[id] || {};
    rows[id] = {
      status: pick(r.status, STATUSES),
      description: clip(r.description),
      planChange: pick(r.planChange, YES_NO),
      planChangeDescription: clip(r.planChangeDescription)
    };
  });
  const d = input.data || {};
  const qa = function (src, list) {
    const out = {};
    list.forEach(function (q) { const v = (src || {})[q.key] || {}; out[q.key] = { answer: pick(v.answer, YES_NO), detail: clip(v.detail) }; });
    return out;
  };
  const survey = qa(d.survey, SURVEY_QUESTIONS);
  survey.responsesFrom = (Array.isArray((d.survey || {}).responsesFrom) ? d.survey.responsesFrom : []).filter(function (x) { return RESPONSES_FROM.indexOf(x) !== -1; });
  survey.method = (Array.isArray((d.survey || {}).method) ? d.survey.method : []).filter(function (x) { return METHODS.indexOf(x) !== -1; });
  return {
    rows: rows,
    data: {
      ispBelongsTo: clip(d.ispBelongsTo, 200),
      ispId: clip(d.ispId, 100),
      revision: clip(d.revision, 100),
      review: qa(d.review, REVIEW_QUESTIONS),
      survey: survey,
      notes: clip(d.notes),
      ispRevisionDates: (Array.isArray(d.ispRevisionDates) ? d.ispRevisionDates : []).slice(0, 3).map(function (x) { return clip(x, 40); }).concat(['', '', '']).slice(0, 3),
      completedBy: clip(d.completedBy, 200)
    },
    signatureStrokes: Array.isArray(input.signatureStrokes) ? input.signatureStrokes.slice(0, 200).map(function (s) {
      return (Array.isArray(s) ? s : []).slice(0, 2000).map(function (p) { return { x: Math.round(Number(p.x) || 0), y: Math.round(Number(p.y) || 0) }; });
    }).filter(function (s) { return s.length; }) : []
  };
}

// What's still missing before the report can be signed, as plain phrases.
function missingForFinalize(report, clean) {
  const missing = [];
  report.rows.forEach(function (r, i) {
    const v = clean.rows[r.outcomeId] || {};
    const name = r.section === 'Routine Supports' ? 'Routine supports' : (r.statement || 'Row ' + (i + 1));
    if (!v.status) missing.push(name + ': status');
    if (!v.description) missing.push(name + ': status description');
    if (!v.planChange) missing.push(name + ': plan change needed?');
    else if (v.planChange === 'Yes' && !v.planChangeDescription) missing.push(name + ': describe the plan change');
  });
  const need = function (q, v, label) {
    if (!v.answer) missing.push(label + ': Yes or No');
    else if ((q.when === 'Always' || q.when === v.answer) && !v.detail) missing.push(label + ': ' + q.detail.toLowerCase());
  };
  REVIEW_QUESTIONS.forEach(function (q, i) { need(q, clean.data.review[q.key], 'Review question ' + (i + 1)); });
  const s = clean.data.survey;
  if (!s.responsesFrom.length) missing.push('Satisfaction survey: responses from');
  const declined = s.responsesFrom.indexOf('Declined') !== -1;
  if (!declined) {
    if (!s.method.length) missing.push('Satisfaction survey: method');
    SURVEY_QUESTIONS.forEach(function (q, i) { need(q, s[q.key], 'Survey question ' + (i + 1)); });
  }
  if (!clean.data.completedBy) missing.push('Completed by (name)');
  if (!clean.signatureStrokes.length) missing.push('Signature');
  if (!report.rows.length) missing.push('ISP outcomes (set them up on the Annual Planning screen)');
  return missing;
}

// Saves the draft (and on finalize, the signature and status). Creates
// the review row if the sponsor never started one.
async function saveReport(location, resident, service, quarterStart, input, who, opts, now) {
  opts = opts || {};
  const report = await loadReport(location, resident, service, quarterStart, now);
  if (report.reportStatus === 'Finalized') throw bad('This review is already finalized.', 409);
  const clean = cleanInput(input);
  if (opts.finalize) {
    if (await reportDone(location, resident, service, quarterStart)) {
      throw bad('A Quarterly Progress Report is already on file for this quarter (uploaded on the Quarterly Reporting screen), so this one wasn\u2019t filed.', 409);
    }
    const missing = missingForFinalize(report, clean);
    if (missing.length) throw bad('Still needed before signing: ' + missing.join('; ') + '.');
  }

  let found = await loadReviewPage(location, resident, service, quarterStart);
  let reviewId = found ? found.review.id : null;
  if (!reviewId) {
    const created = await qp.createReview(location, resident, {
      service: service, ispStart: report.ispStart, quarter: report.quarter, sponsorDue: report.sponsor.due
    });
    reviewId = created.id;
  }

  const existing = found ? (await queryDatabaseAll(ANSWERS_DB_ID, {
    and: [{ property: 'Review', relation: { contains: reviewId } }, { property: 'Active', checkbox: { equals: true } }]
  })).map(adminAnswerFromPage) : [];

  await Promise.all(report.rows.map(function (r, i) {
    const v = clean.rows[r.outcomeId] || { status: '', description: '', planChange: '', planChangeDescription: '' };
    const a = existing.find(function (x) { return x.outcomeId === r.outcomeId; });
    const sponsorStatus = a ? a.sponsorStatus : '';
    const sponsorDescription = a ? a.sponsorDescription : '';
    const edited = !!(sponsorStatus || sponsorDescription) && (v.status !== sponsorStatus || v.description !== sponsorDescription);
    const snap = snapshotOf(r);
    snap._order = i;
    const props = {
      'Section': { select: { name: r.section } },
      'Outcome Statement': { rich_text: richText(r.statement) },
      'Start Date': { date: r.startDate ? { start: r.startDate } : null },
      'End Date': { date: r.endDate ? { start: r.endDate } : null },
      'Order': { number: i + 1 },
      'Final Status': { select: v.status ? { name: v.status } : null },
      'Final Description': { rich_text: richText(v.description) },
      'Plan Change': { select: v.planChange ? { name: v.planChange } : null },
      'Plan Change Description': { rich_text: richText(v.planChangeDescription) },
      'Edited By Admin': { checkbox: edited },
      'Outcome Snapshot': { rich_text: richText(JSON.stringify(snap)) }
    };
    if (a) return updatePage(a.id, props);
    return createPage(ANSWERS_DB_ID, Object.assign({
      'Answer Title': { title: richText(resident + ' - Q' + report.quarter.index + ' ' + report.quarter.start + ' - ' + (r.statement || r.section).slice(0, 80)) },
      'Review': { relation: [{ id: reviewId }] },
      'Outcome ID': { rich_text: richText(r.outcomeId) },
      'Sponsor Prompt': { rich_text: richText(snap.prompt) },
      'Active': { checkbox: true }
    }, props));
  }));

  const today = facilityToday(now);
  const reviewProps = {
    'Review Data': { rich_text: richText(JSON.stringify(clean.data)) },
    'Admin Saved By': { rich_text: richText(who) },
    'Admin Saved At': { date: { start: today } },
    'Report Status': { select: { name: 'Draft' } }
  };
  await updatePage(reviewId, reviewProps);
  return { reviewId: reviewId, clean: clean, report: report, today: today };
}

// Report data in the shape the PDF builder takes, from a loaded report
// overlaid with what's being saved/previewed.
function pdfData(report, clean, signedDate) {
  return {
    quarter: report.quarter,
    service: report.service,
    provider: report.provider,
    ispStart: report.ispStart,
    ispEnd: report.ispEnd,
    data: clean.data,
    rows: report.rows.map(function (r) { return Object.assign({}, r, clean.rows[r.outcomeId] || {}); }),
    reviewQuestions: REVIEW_QUESTIONS,
    surveyQuestions: SURVEY_QUESTIONS,
    responsesFrom: RESPONSES_FROM,
    methods: METHODS,
    signatureStrokes: clean.signatureStrokes,
    signedDate: signedDate || ''
  };
}

function reportFilename(location, resident, service, quarter) {
  return location + '_Resident_' + resident + '_' + sanitizeForFilename(service) + '_QuarterlyProgressReport_' + quarter.start + '.pdf';
}

// Sends the finished PDF to the resident's Quarterly Report folder, the
// same Zap and fields a manual upload uses.
async function fileToDrive(record, ispStart, filename, pdfBytes) {
  const webhookUrl = process.env.ZAPIER_QUARTERLY_REPORTING_WEBHOOK_URL;
  if (!webhookUrl) throw bad('ZAPIER_QUARTERLY_REPORTING_WEBHOOK_URL is not configured.', 500);
  const parentFolderId = driveFolderIdFromUrl(record.folderUrl);
  if (!parentFolderId) throw bad('This resident has no Annual Planning Drive folder link, so the report can’t be filed.');
  const form = new FormData();
  form.append('file', new Blob([pdfBytes], { type: 'application/pdf' }), filename);
  form.append('parent_folder_id', parentFolderId);
  form.append('cycle_folder_name', computeFolderName(ispStart));
  form.append('subfolder_name', QUARTERLY_REPORT_SUBFOLDER_NAME);
  form.append('filename', filename);
  const res = await fetch(webhookUrl, { method: 'POST', body: form });
  if (!res.ok) throw bad('Filing the PDF to Drive failed (' + res.status + '). Nothing was finalized; try again.', 502);
}

async function finalizeReport(location, resident, service, quarterStart, input, who, buildPdf, now) {
  const saved = await saveReport(location, resident, service, quarterStart, input, who, { finalize: true }, now);
  const filename = reportFilename(location, resident, service, saved.report.quarter);
  const pdfBytes = await buildPdf(pdfData(saved.report, saved.clean, saved.today));
  const record = recordFromPage(await findRecord(location, resident, service));
  await fileToDrive(record, saved.report.ispStart, filename, pdfBytes);
  await markQuarterlyStepDone(location, resident, service, quarterStart, 'QuarterlyProgressReport', filename, who);
  await updatePage(saved.reviewId, {
    'Report Status': { select: { name: 'Finalized' } },
    'Finalized By': { rich_text: richText(who) },
    'Finalized At': { date: { start: saved.today } },
    'Signature Strokes': { rich_text: richText(JSON.stringify(saved.clean.signatureStrokes)) },
    'PDF Filename': { rich_text: richText(filename) }
  });
  return { filename: filename, finalizedAt: saved.today };
}

// Whether a quarter's Quarterly Progress Report is already done (uploaded
// or finalized), for the dashboard button.
async function reportDone(location, resident, service, quarterStart) {
  const items = await itemsForQuarter(location, resident, service, quarterStart);
  return items.some(function (i) { return i.stepKey === 'QuarterlyProgressReport' && i.done; });
}

module.exports = {
  PROVIDER,
  STATUSES,
  REVIEW_QUESTIONS,
  SURVEY_QUESTIONS,
  RESPONSES_FROM,
  METHODS,
  loadReport,
  cleanInput,
  missingForFinalize,
  saveReport,
  finalizeReport,
  pdfData,
  reportFilename,
  reportDone
};
