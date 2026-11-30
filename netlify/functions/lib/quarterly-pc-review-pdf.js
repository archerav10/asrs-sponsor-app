const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

// ASRS-620-04 Quarterly Person-Centered Review with Satisfaction Survey,
// drawn from the report data (lib/quarterly-pc-review.js pdfData). Laid out
// like the paper form: the same header and footer on every page, the
// three-column outcome table, the page 3 questions, the satisfaction
// survey, and "Completed by" with the replayed signature. Table rows that
// run past the bottom of a page continue on the next one.
const FORM_ID = 'ASRS-620-04 Quarterly Person-Centered Review with Satisfaction Survey · Version 20261025';
const POLICY = 'Governing policy: 12VAC35-105-620, last reviewed 20261025 · Also: 880 (20191201)';
const W = 612, H = 792, M = 40;
const CW = W - M * 2;
const TOP = H - M - 34;          // below the page header
const BOTTOM = M + 52;           // above the page footer
const PAD = 5;
const BLACK = rgb(0, 0, 0), GREY = rgb(0.4, 0.4, 0.4), LINE = rgb(0.55, 0.55, 0.55), BAND = rgb(0.93, 0.93, 0.93), INK = rgb(0, 0, 0.4);
const ROUTINE_SUPPORTS = [
  'Adaptive equipment/DME', 'Bathing', 'Communication support', 'Dressing', 'Restroom support',
  'Positioning/transferring', 'Personal appearance', 'Medication use', 'Housekeeping', 'Laundry',
  'Shopping', 'Meal planning/preparation/intake', 'Banking/money management', 'Medical appointments',
  'Transportation', 'Crisis plan', 'Other routine support', 'Other medical', 'Other behavioral'
];

function usDate(iso) {
  if (!iso) return '';
  const p = iso.split('-');
  return p[1] + '/' + p[2] + '/' + p[0];
}

async function buildQuarterlyPcReviewPdf(r) {
  const doc = await PDFDocument.create();
  const F = {
    reg: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    ital: await doc.embedFont(StandardFonts.HelveticaOblique)
  };

  // Standard PDF fonts only cover Windows-1252; anything else (emoji etc.) is left out.
  const okChar = {};
  function safe(text) {
    return Array.from(String(text == null ? '' : text).replace(/[‘’]/g, '\'').replace(/[“”]/g, '"')).map(function (ch) {
      if (ch === '\n') return ch;
      if (ch === '\t') return ' ';
      if (okChar[ch] === undefined) { try { F.reg.encodeText(ch); okChar[ch] = true; } catch (e) { okChar[ch] = false; } }
      return okChar[ch] ? ch : '';
    }).join('');
  }
  function wrap(text, font, size, width) {
    const out = [];
    safe(text).split('\n').forEach(function (para) {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); return; }
      let cur = '';
      words.forEach(function (w) {
        // Break a single over-long word so it can't run off the page.
        while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
          let k = w.length;
          while (k > 1 && font.widthOfTextAtSize(w.slice(0, k), size) > width) k--;
          if (cur) { out.push(cur); cur = ''; }
          out.push(w.slice(0, k));
          w = w.slice(k);
        }
        const cand = cur ? cur + ' ' + w : w;
        if (font.widthOfTextAtSize(cand, size) > width && cur) { out.push(cur); cur = w; } else cur = cand;
      });
      out.push(cur);
    });
    return out;
  }

  let page, y;
  const pages = [];
  function newPage() {
    page = doc.addPage([W, H]);
    pages.push(page);
    y = TOP;
  }
  newPage();

  // --- Cell content: lists of drawable lines, so rows can split across pages.
  function textLines(text, opts) {
    opts = opts || {};
    const size = opts.size || 9;
    const font = opts.bold ? F.bold : opts.italic ? F.ital : F.reg;
    return wrap(text, font, size, opts.width).map(function (t) {
      return { h: size + 2.5, draw: function (x, top) { page.drawText(t, { x: x, y: top - size, size: size, font: font, color: opts.color || BLACK }); } };
    });
  }
  function checkLine(label, checked, width, size) {
    size = size || 9;
    const lines = wrap(label, F.reg, size, width - 12);
    return lines.map(function (t, i) {
      return { h: size + 3, draw: function (x, top) {
        if (i === 0) {
          const bx = x, by = top - size + 0.5;
          page.drawRectangle({ x: bx, y: by, width: 7, height: 7, borderColor: BLACK, borderWidth: 0.7 });
          if (checked) {
            page.drawLine({ start: { x: bx + 1, y: by + 1 }, end: { x: bx + 6, y: by + 6 }, thickness: 1, color: BLACK });
            page.drawLine({ start: { x: bx + 1, y: by + 6 }, end: { x: bx + 6, y: by + 1 }, thickness: 1, color: BLACK });
          }
        }
        page.drawText(t, { x: x + 11, y: top - size, size: size, font: F.reg, color: BLACK });
      } };
    });
  }
  function gap(h) { return [{ h: h, draw: function () {} }]; }

  // Draws one table row (columns of line lists), splitting at line
  // boundaries when it doesn't fit, with a box around each cell.
  function row(widths, cols, opts) {
    opts = opts || {};
    let remaining = cols.map(function (c) { return c.slice(); });
    while (true) {
      const avail = y - BOTTOM - PAD * 2;
      const takes = remaining.map(function (lines) {
        let h = 0, n = 0;
        while (n < lines.length && h + lines[n].h <= avail) { h += lines[n].h; n++; }
        return n;
      });
      const anyLeftAfter = remaining.some(function (lines, i) { return takes[i] < lines.length; });
      if (takes.every(function (n) { return n === 0; }) && remaining.some(function (l) { return l.length; })) { newPage(); continue; }
      const heights = remaining.map(function (lines, i) { return lines.slice(0, takes[i]).reduce(function (s, l) { return s + l.h; }, 0); });
      const rowH = Math.max.apply(null, heights.concat([opts.minH || 0])) + PAD * 2;
      let x = M;
      widths.forEach(function (w, i) {
        if (opts.fill) page.drawRectangle({ x: x, y: y - rowH, width: w, height: rowH, color: opts.fill });
        page.drawRectangle({ x: x, y: y - rowH, width: w, height: rowH, borderColor: LINE, borderWidth: 0.6 });
        let top = y - PAD;
        remaining[i].slice(0, takes[i]).forEach(function (l) { l.draw(x + PAD, top); top -= l.h; });
        x += w;
      });
      y -= rowH;
      remaining = remaining.map(function (lines, i) { return lines.slice(takes[i]); });
      if (!anyLeftAfter) break;
      newPage();
    }
  }
  function heading(text, size) {
    size = size || 13;
    if (y - size - 8 < BOTTOM) newPage();
    const t = safe(text);
    page.drawText(t, { x: (W - F.bold.widthOfTextAtSize(t, size)) / 2, y: y - size, size: size, font: F.bold, color: BLACK });
    y -= size + 8;
  }
  function para(text, opts) {
    opts = opts || {};
    textLines(text, Object.assign({ width: CW }, opts)).forEach(function (l) {
      if (y - l.h < BOTTOM) newPage();
      l.draw(M, y); y -= l.h;
    });
  }
  function inlineChecks(label, options, selected) {
    // "Label: [ ] a  [x] b  [ ] c" on one line (wraps to a second if needed)
    const size = 9;
    if (y - 14 < BOTTOM) newPage();
    let x = M;
    const lab = safe(label);
    page.drawText(lab, { x: x, y: y - size, size: size, font: F.bold });
    x += F.bold.widthOfTextAtSize(lab, size) + 6;
    options.forEach(function (o) {
      const t = safe(o);
      const w = 11 + F.reg.widthOfTextAtSize(t, size) + 10;
      if (x + w > M + CW) { y -= 13; x = M + 10; }
      checkLine(o, selected.indexOf(o) !== -1, w + 20, size)[0].draw(x, y);
      x += w;
    });
    y -= 14;
  }

  const d = r.data || {};

  // --- Outcome and Essential Supports
  heading('Outcome and Essential Supports Person Centered Review');
  const w3 = [150, 262, CW - 412];
  row(w3, [
    gap(8).concat(textLines('DESIRED OUTCOMES', { bold: true, width: w3[0] - PAD * 2 })),
    textLines('Status of outcome', { bold: true, width: w3[1] - PAD * 2 })
      .concat(textLines('Achieved = accomplished, removing from plan', { italic: true, size: 8, width: w3[1] - PAD * 2 }))
      .concat(textLines('On track = progressing as expected, no gaps/barriers', { italic: true, size: 8, width: w3[1] - PAD * 2 }))
      .concat(textLines('Limited or no progress = experiencing gaps/barriers or regress', { italic: true, size: 8, width: w3[1] - PAD * 2 })),
    gap(8).concat(textLines('Plan updates', { bold: true, width: w3[2] - PAD * 2 }))
  ], { fill: BAND });

  function statusCol(rowData) {
    const cw = w3[1] - PAD * 2;
    return ['Achieved', 'On track', 'Limited or no progress'].reduce(function (acc, s) { return acc.concat(checkLine(s, rowData.status === s, cw)); }, [])
      .concat(textLines('Status description:', { bold: true, size: 8, width: cw }))
      .concat(textLines(rowData.description || '', { width: cw }));
  }
  function planCol(rowData) {
    const cw = w3[2] - PAD * 2;
    return textLines('Plan change needed?', { width: cw })
      .concat(gap(3)).concat(checkLine('Yes', rowData.planChange === 'Yes', cw)).concat(checkLine('No', rowData.planChange === 'No', cw))
      .concat(textLines('If yes, describe:', { width: cw }))
      .concat(textLines(rowData.planChange === 'Yes' ? (rowData.planChangeDescription || '') : '', { width: cw }));
  }
  function datesLines(rowData, cw) {
    return textLines('Start date: ' + usDate(rowData.startDate), { width: cw }).concat(textLines('End date: ' + usDate(rowData.endDate), { width: cw }));
  }

  const rows = r.rows || [];
  rows.filter(function (x) { return x.section === 'Desired Outcome'; }).forEach(function (o) {
    const cw = w3[0] - PAD * 2;
    row(w3, [datesLines(o, cw).concat(gap(3)).concat(textLines(o.statement, { width: cw })), statusCol(o), planCol(o)], { minH: 70 });
  });
  if (!rows.some(function (x) { return x.section === 'Desired Outcome'; })) row([CW], [textLines('No desired outcomes on file for this ISP year.', { italic: true, width: CW - PAD * 2 })]);

  row([CW], [textLines('Essential Supports', { bold: true, width: CW - PAD * 2 }).concat(textLines('Risks (identified/potential) and Routine Supports', { width: CW - PAD * 2 }))], { fill: BAND });
  rows.filter(function (x) { return x.section === 'Risk'; }).forEach(function (o) {
    const cw = w3[0] - PAD * 2;
    const c1 = datesLines(o, cw).concat(gap(3)).concat(textLines(o.statement, { width: cw })).concat(gap(3))
      .concat(checkLine('Identified Risk', o.riskType === 'Identified', cw)).concat(checkLine('Potential Risk', o.riskType === 'Potential', cw));
    row(w3, [c1, statusCol(o), planCol(o)], { minH: 70 });
  });
  rows.filter(function (x) { return x.section === 'Routine Supports'; }).forEach(function (o) {
    const cw = w3[0] - PAD * 2;
    let c1 = datesLines(o, cw).concat(gap(3)).concat(textLines('Select current routine supports:', { bold: true, width: cw }));
    ROUTINE_SUPPORTS.forEach(function (s) {
      const other = (o.otherText || {})[s];
      c1 = c1.concat(checkLine(s + (other ? ': ' + other : ''), (o.routineSupports || []).indexOf(s) !== -1, cw));
    });
    if (o.statement && o.statement !== 'Routine supports') c1 = c1.concat(gap(3)).concat(textLines(o.statement, { italic: true, width: cw }));
    row(w3, [c1, statusCol(o), planCol(o)]);
  });

  // --- Page 3 questions
  y -= 14;
  const w4 = [24, 236, 66, CW - 326];
  function qaRows(list, answers) {
    list.forEach(function (q, i) {
      const v = (answers || {})[q.key] || {};
      row(w4, [
        textLines((i + 1) + '.', { width: w4[0] - PAD * 2 }),
        textLines(q.text, { width: w4[1] - PAD * 2 }),
        checkLine('Yes', v.answer === 'Yes', w4[2] - PAD * 2).concat(checkLine('No', v.answer === 'No', w4[2] - PAD * 2)),
        textLines(q.detail + ':', { size: 8, color: GREY, width: w4[3] - PAD * 2 }).concat(textLines(v.detail || '', { width: w4[3] - PAD * 2 }))
      ]);
    });
  }
  qaRows(r.reviewQuestions, d.review);

  // --- Satisfaction survey
  y -= 16;
  if (y - 80 < BOTTOM) newPage();
  para('Individual and Substitute Decision-Maker Satisfaction', { bold: true, size: 11 });
  para('Ask the person (plain language or picture supports) and the substitute decision-maker; record their own words. (12VAC35-105-620.E)', { size: 8.5 });
  y -= 3;
  const s = d.survey || {};
  inlineChecks('Responses from:', r.responsesFrom, s.responsesFrom || []);
  inlineChecks('Method:', r.methods, s.method || []);
  qaRows(r.surveyQuestions, s);
  y -= 8;
  row([CW], [textLines('Notes/Comments:', { bold: true, width: CW - PAD * 2 }).concat(textLines(d.notes || '', { width: CW - PAD * 2 }))], { minH: 60 });
  y -= 8;
  const revs = (d.ispRevisionDates || []).filter(Boolean);
  para('ISP Revision Date(s): ' + (revs.length ? revs.join('; ') : '________________; ________________; ________________'), { bold: true });

  // --- Completed by
  y -= 12;
  if (y - 90 < BOTTOM) newPage();
  para('Completed by: ' + (d.completedBy || '') + ' (print)  ·  Date: ' + usDate(r.signedDate), { bold: true });
  y -= 4;
  const boxH = 60, boxW = 260;
  page.drawRectangle({ x: M, y: y - boxH, width: boxW, height: boxH, borderColor: LINE, borderWidth: 0.8 });
  page.drawText('(signature)', { x: M + boxW + 6, y: y - boxH + 4, size: 8, font: F.reg, color: GREY });
  const strokes = r.signatureStrokes || [];
  if (strokes.length) {
    const xs = [], ys = [];
    strokes.forEach(function (st) { st.forEach(function (p) { xs.push(p.x); ys.push(p.y); }); });
    const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    const sc = Math.min((boxW - 16) / Math.max(maxX - minX, 1), (boxH - 16) / Math.max(maxY - minY, 1));
    const top = y;
    strokes.forEach(function (st) {
      for (let i = 1; i < st.length; i++) {
        page.drawLine({
          start: { x: M + 8 + (st[i - 1].x - minX) * sc, y: top - 8 - (st[i - 1].y - minY) * sc },
          end: { x: M + 8 + (st[i].x - minX) * sc, y: top - 8 - (st[i].y - minY) * sc },
          thickness: 1.3, color: INK
        });
      }
    });
  }
  y -= boxH + 6;

  // --- Header and footer on every page
  const coverLine = safe('This quarterly review covers information from ' + usDate(r.quarter.start) + ' through ' + usDate(r.quarter.end));
  const svcLine = safe('Service: ' + r.service + '     Provider: ' + r.provider);
  const ispLine = safe('This ISP belongs to: ' + (d.ispBelongsTo || '') + '   ID# ' + (d.ispId || '____') + '   ISP Start: ' + usDate(r.ispStart) + '   End: ' + usDate(r.ispEnd) + '   Revision: ' + (d.revision || '____'));
  pages.forEach(function (p, i) {
    p.drawText(coverLine, { x: (W - F.bold.widthOfTextAtSize(coverLine, 11)) / 2, y: H - M - 11, size: 11, font: F.bold });
    p.drawText(svcLine, { x: (W - F.bold.widthOfTextAtSize(svcLine, 10)) / 2, y: H - M - 25, size: 10, font: F.bold });
    p.drawText(ispLine, { x: M, y: M + 36, size: 8.5, font: F.bold });
    const pg = safe('Review for DD Waivers rev. 7.23.24 (Note: add rows as needed)   Page ' + (i + 1) + ' of ' + pages.length);
    p.drawText(pg, { x: W - M - F.reg.widthOfTextAtSize(pg, 8.5), y: M + 22, size: 8.5, font: F.reg });
    p.drawText(safe(FORM_ID), { x: M, y: M + 9, size: 6.5, font: F.bold, color: GREY });
    p.drawText(safe(POLICY), { x: M, y: M, size: 6, font: F.reg, color: GREY });
  });

  return doc.save();
}

module.exports = { buildQuarterlyPcReviewPdf };
