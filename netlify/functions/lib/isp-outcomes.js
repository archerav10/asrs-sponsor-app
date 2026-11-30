const { queryDatabaseAll, updatePage, createPage, getPlainText } = require('./notion');

// ISP Outcomes: one row per row of the Quarterly Person-Centered Review
// (ASRS-620-04) for a resident + service + ISP year. The ISP year is the
// Annual Planning record's stored Effective Date (the same anchor
// Quarterly Reporting's quarters use), saved on each row as "ISP Start",
// so each year keeps its own list and last year's stays on file.
//
// Rows marked "Ask Sponsor" are the goals the sponsor/liaison app asks
// about each quarter, in the plain "Sponsor Wording". Removing a row
// unticks Active (kept on file, like every other process here).
const ISP_OUTCOMES_DB_ID = process.env.ISP_OUTCOMES_DB_ID;

const SECTIONS = ['Desired Outcome', 'Risk', 'Routine Supports'];
const RISK_TYPES = ['Identified', 'Potential'];

// The "Select current routine supports" checkboxes on page 2 of the form.
const ROUTINE_SUPPORTS = [
  'Adaptive equipment/DME', 'Bathing', 'Communication support', 'Dressing',
  'Restroom support', 'Positioning/transferring', 'Personal appearance',
  'Medication use', 'Housekeeping', 'Laundry', 'Shopping',
  'Meal planning/preparation/intake', 'Banking/money management',
  'Medical appointments', 'Transportation', 'Crisis plan',
  'Other routine support', 'Other medical', 'Other behavioral'
];
// The three "Other" boxes each have a "List other" text.
const OTHER_TEXT_PROPS = {
  'Other routine support': 'Other Routine Support Detail',
  'Other medical': 'Other Medical Detail',
  'Other behavioral': 'Other Behavioral Detail'
};

const TEXT_LIMIT = 4000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function requireDb() {
  if (!ISP_OUTCOMES_DB_ID) throw Object.assign(new Error('ISP_OUTCOMES_DB_ID is not set in Netlify.'), { statusCode: 500 });
  return ISP_OUTCOMES_DB_ID;
}

function richText(s) {
  s = String(s || '');
  const out = [];
  for (let i = 0; i < s.length; i += 2000) out.push({ text: { content: s.slice(i, i + 2000) } });
  return out;
}

function outcomeFromPage(page) {
  const p = page.properties;
  const supports = p['Routine Supports'] && p['Routine Supports'].multi_select
    ? p['Routine Supports'].multi_select.map(function (o) { return o.name; }) : [];
  const otherText = {};
  Object.keys(OTHER_TEXT_PROPS).forEach(function (k) { otherText[k] = getPlainText(p[OTHER_TEXT_PROPS[k]]) || ''; });
  return {
    id: page.id,
    section: getPlainText(p['Section']) || 'Desired Outcome',
    statement: getPlainText(p['Outcome Statement']) || '',
    startDate: getPlainText(p['Start Date']) || '',
    endDate: getPlainText(p['End Date']) || '',
    riskType: getPlainText(p['Risk Type']) || '',
    routineSupports: supports,
    otherText: otherText,
    askSponsor: !!(p['Ask Sponsor'] && p['Ask Sponsor'].checkbox),
    sponsorWording: getPlainText(p['Sponsor Wording']) || '',
    linkedQuestionKey: getPlainText(p['Linked Question Key']) || '',
    order: (p['Order'] && typeof p['Order'].number === 'number') ? p['Order'].number : 0
  };
}

function sortOutcomes(list) {
  return list.sort(function (a, b) {
    const s = SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section);
    return s || (a.order - b.order);
  });
}

async function listOutcomes(location, resident, service, ispStart) {
  const pages = await queryDatabaseAll(requireDb(), {
    and: [
      { property: 'Location', select: { equals: location } },
      { property: 'Resident Initials', rich_text: { equals: resident } },
      { property: 'Service', select: { equals: service } },
      { property: 'ISP Start', date: { equals: ispStart } },
      { property: 'Active', checkbox: { equals: true } }
    ]
  });
  return sortOutcomes(pages.map(outcomeFromPage));
}

// Checks and normalizes an outcome sent by the dashboard. Throws a 400
// with a plain message for anything that would make a bad form row.
function cleanOutcome(input, ispStart, ispEnd) {
  const bad = function (msg) { return Object.assign(new Error(msg), { statusCode: 400 }); };
  input = input || {};
  const section = SECTIONS.indexOf(input.section) !== -1 ? input.section : null;
  if (!section) throw bad('Choose a section.');

  const statement = String(input.statement || '').trim().slice(0, TEXT_LIMIT);
  if (section !== 'Routine Supports' && !statement) {
    throw bad(section === 'Risk' ? 'Enter the risk.' : 'Enter the outcome statement.');
  }

  const startDate = input.startDate || '';
  const endDate = input.endDate || '';
  if (startDate && !DATE_RE.test(startDate)) throw bad('Start date isn\'t a valid date.');
  if (endDate && !DATE_RE.test(endDate)) throw bad('End date isn\'t a valid date.');
  if (startDate && endDate && endDate < startDate) throw bad('End date is before the start date.');

  const riskType = section === 'Risk' ? (RISK_TYPES.indexOf(input.riskType) !== -1 ? input.riskType : '') : '';
  if (section === 'Risk' && !riskType) throw bad('Choose Identified or Potential risk.');

  const routineSupports = section === 'Routine Supports'
    ? (Array.isArray(input.routineSupports) ? input.routineSupports : []).filter(function (s) { return ROUTINE_SUPPORTS.indexOf(s) !== -1; })
    : [];
  if (section === 'Routine Supports' && !routineSupports.length) throw bad('Select at least one routine support.');

  const otherText = {};
  Object.keys(OTHER_TEXT_PROPS).forEach(function (k) {
    otherText[k] = routineSupports.indexOf(k) !== -1 ? String((input.otherText || {})[k] || '').trim().slice(0, TEXT_LIMIT) : '';
  });

  const askSponsor = !!input.askSponsor;
  const sponsorWording = String(input.sponsorWording || '').trim().slice(0, TEXT_LIMIT);
  if (askSponsor && !sponsorWording && !statement) throw bad('Enter what the sponsor sees for this goal.');

  return {
    section: section,
    statement: statement,
    startDate: startDate || ispStart || '',
    endDate: endDate || ispEnd || '',
    riskType: riskType,
    routineSupports: routineSupports,
    otherText: otherText,
    askSponsor: askSponsor,
    sponsorWording: sponsorWording,
    linkedQuestionKey: String(input.linkedQuestionKey || '').trim().slice(0, 100)
  };
}

function outcomeProps(o) {
  const props = {
    'Outcome Statement': { title: richText(o.statement || (o.section === 'Routine Supports' ? 'Routine supports' : '')) },
    'Section': { select: { name: o.section } },
    'Start Date': { date: o.startDate ? { start: o.startDate } : null },
    'End Date': { date: o.endDate ? { start: o.endDate } : null },
    'Risk Type': { select: o.riskType ? { name: o.riskType } : null },
    'Routine Supports': { multi_select: o.routineSupports.map(function (n) { return { name: n }; }) },
    'Ask Sponsor': { checkbox: o.askSponsor },
    'Sponsor Wording': { rich_text: richText(o.sponsorWording) },
    'Linked Question Key': { rich_text: richText(o.linkedQuestionKey) }
  };
  Object.keys(OTHER_TEXT_PROPS).forEach(function (k) { props[OTHER_TEXT_PROPS[k]] = { rich_text: richText(o.otherText[k]) }; });
  return props;
}

async function createOutcome(location, resident, service, ispStart, outcome, order) {
  const page = await createPage(requireDb(), Object.assign({
    'Location': { select: { name: location } },
    'Resident Initials': { rich_text: richText(resident) },
    'Service': { select: { name: service } },
    'ISP Start': { date: { start: ispStart } },
    'Order': { number: order },
    'Active': { checkbox: true }
  }, outcomeProps(outcome)));
  return outcomeFromPage(page);
}

function updateOutcome(id, outcome) {
  return updatePage(id, outcomeProps(outcome));
}

function setOrder(id, order) {
  return updatePage(id, { 'Order': { number: order } });
}

function removeOutcome(id) {
  return updatePage(id, { 'Active': { checkbox: false } });
}

// What the sponsor/liaison app shows for a goal: the plain wording if
// one was written, else the ISP's own outcome statement.
function sponsorPrompt(outcome) {
  return outcome.sponsorWording || outcome.statement;
}

module.exports = {
  SECTIONS,
  RISK_TYPES,
  ROUTINE_SUPPORTS,
  listOutcomes,
  sortOutcomes,
  cleanOutcome,
  createOutcome,
  updateOutcome,
  setOrder,
  removeOutcome,
  sponsorPrompt,
  outcomeFromPage
};
