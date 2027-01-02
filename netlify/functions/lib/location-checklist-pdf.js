const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

// Monthly Location Checklist PDF, one or more locations in one file (each
// location starts on a new page, with its own page numbers). Same look as
// the Monthly Location Compliance Report (lib/location-report-pdf.js).

const W = 612, H = 792, M = 40, CW = W - 2 * M;
const COL = {
  ink: [0.114, 0.141, 0.129], muted: [0.369, 0.396, 0.373], line: [0.851, 0.867, 0.839], forest: [0.086, 0.2, 0.169],
  y: [0.878, 0.659, 0], r: [0.784, 0.216, 0.176], yellowBg: [0.992, 0.961, 0.863], greenBg: [0.914, 0.957, 0.933], redBg: [0.984, 0.925, 0.922],
  band: [0.965, 0.969, 0.957], rule: [0.78, 0.8, 0.77]
};
const C = function (k) { return rgb(COL[k][0], COL[k][1], COL[k][2]); };
const X = { item: M + 4, itemW: 178, who: M + 188, whoW: 150, due: M + 344, dueW: 96, box: M + 446, date: M + 466, init: M + 504 };

// Standard fonts only carry WinAnsi; drop anything else.
function clean(s) { return String(s == null ? '' : s).replace(/[^\x20-\x7E\n\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u00B7\u2026]/g, ''); }
function wrap(t, f, size, width) {
  const out = [];
  clean(t).split('\n').forEach(function (para) {
    let line = '';
    para.split(/\s+/).filter(Boolean).forEach(function (w) {
      const n = line ? line + ' ' + w : w;
      if (f.widthOfTextAtSize(n, size) > width && line) { out.push(line); line = w; } else line = n;
    });
    out.push(line);
  });
  return out;
}

async function buildLocationChecklistPdf(reports) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ital = await doc.embedFont(StandardFonts.HelveticaOblique);
  doc.setTitle('Monthly Location Checklist');
  doc.setProducer('ASRS');

  reports.forEach(function (data) { drawOne(doc, data, font, bold, ital); });
  return doc.save();
}

function drawOne(doc, data, font, bold, ital) {
  let page, y;
  const pages = [];
  function text(s, x, yy, o) {
    o = o || {};
    page.drawText(clean(s), { x: x, y: yy, size: o.size || 8, font: o.f || (o.bold ? bold : font), color: C(o.color || 'ink') });
  }
  function hline(yy, color, th) { page.drawLine({ start: { x: M, y: yy }, end: { x: W - M, y: yy }, thickness: th || 0.6, color: C(color || 'line') }); }

  function header(first) {
    page = doc.addPage([W, H]); pages.push(page); y = H - M;
    text('ARCH SUPPORT RESIDENTIAL SERVICES', M, y - 8, { size: 7.5, color: 'muted' });
    const right = (data.training ? 'TRAINING LOCATION · ' : '') + 'Generated ' + data.generated;
    text(right, W - M - font.widthOfTextAtSize(clean(right), 7.5), y - 8, { size: 7.5, color: data.training ? 'r' : 'muted' });
    if (first) {
      text('Monthly Location Checklist', M, y - 26, { size: 17, bold: true, color: 'forest' });
      y -= 36;
      page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 2.2, color: C('forest') });
      y -= 10;
    } else {
      text(data.location + ' · ' + data.monthLabel + ' · Monthly Location Checklist', M, y - 20, { size: 8, bold: true, color: 'forest' });
      y -= 26; hline(y, 'forest', 1.2); y -= 8;
    }
  }
  function meta(cells) {
    const cw = CW / cells.length;
    const lines = cells.map(function (c) { return wrap(c[1] || '—', bold, 8.5, cw - 12); });
    const h = 16 + Math.max.apply(null, lines.map(function (l) { return l.length; })) * 10;
    page.drawRectangle({ x: M, y: y - h, width: CW, height: h, borderColor: C('line'), borderWidth: 0.7 });
    cells.forEach(function (c, i) {
      if (i) page.drawLine({ start: { x: M + i * cw, y: y }, end: { x: M + i * cw, y: y - h }, thickness: 0.7, color: C('line') });
      text(c[0].toUpperCase(), M + i * cw + 7, y - 10, { size: 6.5, bold: true, color: 'muted' });
      lines[i].forEach(function (l, k) { text(l, M + i * cw + 7, y - 21 - k * 10, { size: 8.5, bold: true }); });
    });
    y -= h + 6;
  }
  function colHead() {
    [['ITEM', X.item], ['FOR / DETAILS', X.who], ['DUE', X.due], ['DONE', X.box - 3], ['DATE', X.date], ['INIT.', X.init]].forEach(function (c) { text(c[0], c[1], y - 8, { size: 6.5, bold: true, color: 'muted' }); });
    y -= 12; hline(y, 'ink', 0.9); y -= 2;
  }
  function ensure(h, withCols) { if (y - h < M + 24) { header(false); if (withCols) colHead(); } }
  function section(s) {
    ensure(56, false);
    y -= 8;
    page.drawRectangle({ x: M, y: y - 14, width: 15, height: 15, color: C('forest') });
    page.drawText(s.key, { x: M + 7.5 - bold.widthOfTextAtSize(s.key, 9) / 2, y: y - 10.5, size: 9, font: bold, color: rgb(1, 1, 1) });
    text(s.title, M + 21, y - 11, { size: 11, bold: true, color: 'forest' });
    if (s.owner) text(s.owner, W - M - font.widthOfTextAtSize(clean(s.owner), 7), y - 10, { size: 7, color: 'muted' });
    y -= 20;
    colHead();
  }
  function row(r, shade) {
    const item = wrap(r.item || '', bold, 8, X.itemW);
    const sub = r.sub ? wrap(r.sub, ital, 6.8, X.itemW) : [];
    const who = [];
    (r.who || []).forEach(function (w) { wrap(w, font, 7.5, X.whoW).forEach(function (l) { who.push(l); }); });
    const due = wrap(r.due || '', font, 7.5, X.dueW);
    const h = Math.max(item.length * 10 + sub.length * 8.5, who.length * 9.5, due.length * 9.5, 12) + 8;
    ensure(h, true);
    if (shade) page.drawRectangle({ x: M, y: y - h, width: CW, height: h, color: C('band') });
    if (r.flag) page.drawRectangle({ x: M, y: y - h, width: 2.5, height: h, color: C(r.flag) });
    let yy = y - 10;
    item.forEach(function (l) { text(l, X.item, yy, { size: 8, bold: true }); yy -= 10; });
    sub.forEach(function (l) { text(l, X.item, yy, { size: 6.8, f: ital, color: 'muted' }); yy -= 8.5; });
    who.forEach(function (l, k) { text(l, X.who, y - 10 - k * 9.5, { size: 7.5 }); });
    due.forEach(function (l, k) { text(l, X.due, y - 10 - k * 9.5, { size: 7.5, bold: r.flag === 'r', color: r.flag === 'r' ? 'r' : 'ink' }); });
    page.drawRectangle({ x: X.box, y: y - 13, width: 8, height: 8, borderColor: C('ink'), borderWidth: 0.8 });
    page.drawLine({ start: { x: X.date, y: y - 13 }, end: { x: X.date + 32, y: y - 13 }, thickness: 0.5, color: C('muted') });
    page.drawLine({ start: { x: X.init, y: y - 13 }, end: { x: W - M - 2, y: y - 13 }, thickness: 0.5, color: C('muted') });
    y -= h; hline(y);
  }
  // A large lined box to write in.
  function writeBox(title, hint, lines) {
    const h = 30 + lines * 20;
    ensure(h + 10, false);
    y -= 12;
    text(title, M, y - 10, { size: 11, bold: true, color: 'forest' });
    if (hint) text(hint, M, y - 21, { size: 7, color: 'muted' });
    y -= 26;
    page.drawRectangle({ x: M, y: y - lines * 20 - 6, width: CW, height: lines * 20 + 6, borderColor: C('line'), borderWidth: 0.8 });
    for (let i = 1; i <= lines; i++) {
      page.drawLine({ start: { x: M + 8, y: y - i * 20 }, end: { x: W - M - 8, y: y - i * 20 }, thickness: 0.5, color: C('rule') });
    }
    y -= lines * 20 + 6;
  }

  // ---- Page 1 ----
  header(true);
  meta([['Location', data.location], ['Month', data.monthLabel], ['Licensed service', data.homeType], ['Due by', data.dueBy]]);
  meta([['Sponsor', data.sponsors.join(', ') || 'Not on file'], ['DSP / Secondary DSP', data.dsps.length ? data.dsps.join(', ') : 'None on file'], ['Residents', data.residents.join(', ') || 'None on file'], ['Residential Liaison', data.liaisons.join(', ') || 'Not assigned']]);

  if (data.plans.length) {
    text('RESIDENT PLAN YEAR & REPORT DATES', M, y - 8, { size: 6.5, bold: true, color: 'muted' });
    y -= 12;
    data.plans.forEach(function (p) {
      const lines = [p.initials + ' · ' + p.service];
      if (p.missing) lines.push(p.note);
      else {
        lines.push('Plan year: ' + p.planYear + '  ·  Next annual packet due: ' + p.annualDue);
        lines.push('Quarterly reports due: ' + p.quarters.join('  ·  '));
        if (p.note) lines.push(p.note);
      }
      const alert = p.missing || !!p.note;
      const h = lines.length * 10.5 + 8;
      ensure(h + 6, false);
      page.drawRectangle({ x: M, y: y - h, width: CW, height: h, color: C(alert ? 'yellowBg' : 'greenBg') });
      lines.forEach(function (l, k) { text(l, M + 8, y - 11 - k * 10.5, { size: k ? 7.5 : 8.5, bold: k === 0 || (alert && k === lines.length - 1) }); });
      y -= h + 6;
    });
  }
  wrap('How to use: check the box, write the date done and your initials. Items are grouped by who usually does them. A colored edge means the line needs attention now (red: overdue in the app; yellow: due or ending this month).', font, 7.2, CW)
    .forEach(function (l) { text(l, M, y - 8, { size: 7.2, color: 'muted' }); y -= 9.5; });
  y -= 2;

  data.sections.forEach(function (s) {
    section(s);
    s.rows.forEach(function (r, i) { row(r, i % 2 === 1); });
  });

  writeBox('Focus items for this month', 'What this home is focusing on this month: goals, follow-ups, anything to watch.', 6);
  writeBox('What are we getting better at this month?', 'Improvements made or in progress at this home.', 6);

  // ---- Sign-off ----
  ensure(100, false);
  y -= 16;
  text('Sign-off', M, y, { size: 11, bold: true, color: 'forest' });
  y -= 10;
  ['Completed by (Residential Liaison)', 'Reviewed by (Program Director)'].forEach(function (lbl) {
    y -= 26;
    page.drawLine({ start: { x: M, y: y }, end: { x: M + 300, y: y }, thickness: 0.6, color: C('ink') });
    page.drawLine({ start: { x: M + 330, y: y }, end: { x: W - M, y: y }, thickness: 0.6, color: C('ink') });
    text(lbl + ' · signature', M, y - 9, { size: 7, color: 'muted' });
    text('Date', M + 330, y - 9, { size: 7, color: 'muted' });
    y -= 12;
  });

  pages.forEach(function (p, i) {
    const f = clean(data.location + ' · ' + data.monthLabel + ' · Page ' + (i + 1) + ' of ' + pages.length);
    p.drawText(f, { x: W - M - font.widthOfTextAtSize(f, 7), y: M - 14, size: 7, font: font, color: C('muted') });
    p.drawText('Resident initials only. No clinical details on this form.', { x: M, y: M - 14, size: 7, font: font, color: C('muted') });
  });
}

function checklistFilename(reports) {
  const month = reports[0].month;
  const where = reports.length === 1 ? reports[0].location.replace(/[^A-Za-z0-9]+/g, '') : reports.length + ' locations';
  return 'Monthly Location Checklist ' + month + ' ' + where + '.pdf';
}

module.exports = { buildLocationChecklistPdf, checklistFilename };
