const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

// Printable Focus List: one section per selected person or home (resident,
// sponsor, DSP or facility) with their open tasks and, if asked, what was
// finished in the last 60 days. Portrait letter, ASRS forest green.
//
// data = {
//   asOf: 'YYYY-MM-DD', printedBy: 'Name',
//   options: { includeDone: true, includeHistory: false, pagePerPerson: false, notes: true },
//   people: [{ name, type, location,
//     open: [{ id, goal, status, area, target, note, noteDate, noteBy, history: [{ date, by, what, note }] }],
//     done: [{ id, goal, status, completed, target, outcome, story }] }]
// }
// Residents are initials and home only (the Focus Roster's own names).

const W = 612, H = 792, M = 40, CW = W - 2 * M;
const FOREST = rgb(0.086, 0.2, 0.169), INK = rgb(0.11, 0.11, 0.1), MUTED = rgb(0.4, 0.4, 0.38), LINE = rgb(0.85, 0.82, 0.76);
const TINT = rgb(0.965, 0.953, 0.925), HEAD = rgb(0.93, 0.91, 0.87), RED = rgb(0.7, 0.15, 0.12), AMBER = rgb(0.55, 0.42, 0.05), GREEN = rgb(0.1, 0.45, 0.22), WHITE = rgb(1, 1, 1);
const TYPE_COLOR = { Resident: rgb(0.11, 0.31, 0.57), Sponsor: rgb(0.11, 0.42, 0.22), DSP: rgb(0.36, 0.18, 0.54), Facility: rgb(0.54, 0.29, 0.07) };

const SWAPS = { '→': '->', '←': '<-', '✓': 'v', '★': '*', '\t': ' ', '\r': '', '‑': '-', '−': '-' };
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function clean(s) {
  return Array.from(String(s == null ? '' : s)).map(function (ch) {
    if (SWAPS[ch] !== undefined) return SWAPS[ch];
    const c = ch.codePointAt(0);
    if (ch === '\n' || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRA.indexOf(ch) !== -1) return ch;
    return '?';
  }).join('');
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmt(iso, withYear) {
  if (!iso) return '';
  const p = String(iso).slice(0, 10).split('-');
  return MON[Number(p[1]) - 1] + ' ' + Number(p[2]) + (withYear === false ? '' : ', ' + p[0]);
}
function days(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000); }

async function buildFocusListPdf(data) {
  const opts = Object.assign({ includeDone: true, includeHistory: false, pagePerPerson: false, notes: true }, data.options || {});
  const asOf = data.asOf;
  const doc = await PDFDocument.create();
  doc.setTitle('ASRS Focus List ' + asOf);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ital = await doc.embedFont(StandardFonts.HelveticaOblique);
  let page = null, y = 0;

  function newPage() { page = doc.addPage([W, H]); y = H - M; }
  function room(h) { if (!page || y - h < M + 22) { newPage(); return true; } return false; }
  function wrap(text, f, size, width) {
    const out = [];
    clean(text).split('\n').forEach(function (para) {
      let line = '';
      para.split(/ +/).forEach(function (word) {
        const t = line ? line + ' ' + word : word;
        if (f.widthOfTextAtSize(t, size) <= width) { line = t; return; }
        if (line) out.push(line);
        while (f.widthOfTextAtSize(word, size) > width && word.length > 1) {
          let n = word.length;
          while (n > 1 && f.widthOfTextAtSize(word.slice(0, n), size) > width) n--;
          out.push(word.slice(0, n)); word = word.slice(n);
        }
        line = word;
      });
      out.push(line);
    });
    return out;
  }
  function txt(s, x, yy, size, f, color) { page.drawText(clean(s), { x: x, y: yy, size: size, font: f || font, color: color || INK }); }

  // Table: cols [{ label, w }], rows of cells; a cell is a string or { lines: [{ text, f, color, size }] }.
  function table(cols, rows, o) {
    o = o || {};
    const size = o.size || 8, lh = size * 1.3, pad = 4;
    const total = cols.reduce(function (s, c) { return s + c.w; }, 0);
    const widths = cols.map(function (c) { return c.w / total * CW; });
    function layout(cell, i) {
      if (cell && cell.box) return [{ text: '', box: true, size: size }];
      const parts = typeof cell === 'object' && cell && cell.lines ? cell.lines : [{ text: cell == null ? '' : String(cell) }];
      const out = [];
      parts.forEach(function (p) {
        const f = p.f || font, sz = p.size || size;
        wrap(p.text, f, sz, widths[i] - 2 * pad).forEach(function (l) { out.push({ text: l, f: f, size: sz, color: p.color }); });
      });
      return out;
    }
    function drawRow(cells, header) {
      const laid = cells.map(layout);
      const hgt = Math.max.apply(null, laid.map(function (l) { return l.length; })) * lh + 2 * pad;
      if (room(hgt) && !header) drawRow(cols.map(function (c) { return { lines: [{ text: c.label, f: bold, size: 7, color: MUTED }] }; }), true);
      let x = M;
      page.drawRectangle({ x: M, y: y - hgt, width: CW, height: hgt, color: header ? HEAD : WHITE, borderColor: LINE, borderWidth: 0.6 });
      laid.forEach(function (lines, i) {
        if (i > 0) page.drawLine({ start: { x: x, y: y }, end: { x: x, y: y - hgt }, thickness: 0.6, color: LINE });
        lines.forEach(function (l, j) {
          if (l.box) { const b = 9; page.drawRectangle({ x: x + (widths[i] - b) / 2, y: y - pad - b - 1, width: b, height: b, borderColor: MUTED, borderWidth: 0.9 }); return; }
          txt(l.text, x + pad, y - pad - (j + 1) * lh + (lh - l.size) * 0.35, l.size, l.f, l.color);
        });
        x += widths[i];
      });
      y -= hgt;
    }
    drawRow(cols.map(function (c) { return { lines: [{ text: c.label, f: bold, size: 7, color: MUTED }] }; }), true);
    rows.forEach(function (r) { drawRow(r, false); });
  }

  // ---- Cover header ----
  newPage();
  txt('ARCH SUPPORT RESIDENTIAL SERVICES', M, y - 8, 7.5, bold, FOREST);
  txt('Focus List', M, y - 32, 22, bold, INK);
  const right1 = 'Printed ' + fmt(asOf) + (data.printedBy ? ' by ' + data.printedBy : '');
  const ppl = data.people || [];
  const openN = ppl.reduce(function (s, p) { return s + (p.open || []).length; }, 0);
  const doneN = ppl.reduce(function (s, p) { return s + (p.done || []).length; }, 0);
  const right2 = ppl.length + (ppl.length === 1 ? ' person or home' : ' people and homes') + ' · ' + openN + ' open' + (opts.includeDone ? ' · ' + doneN + ' done in the last 60 days' : '');
  txt(right1, W - M - font.widthOfTextAtSize(clean(right1), 8.5), y - 18, 8.5, bold, INK);
  txt(right2, W - M - font.widthOfTextAtSize(clean(right2), 8), y - 31, 8, font, MUTED);
  y -= 42;
  page.drawRectangle({ x: M, y: y, width: CW, height: 2, color: FOREST });
  y -= 14;

  ppl.forEach(function (p, idx) {
    if (opts.pagePerPerson && idx > 0) newPage();
    // Section band: kept with its heading and the first rows of the table.
    room(150);
    y -= 4;
    const bandH = 24;
    page.drawRectangle({ x: M, y: y - bandH, width: CW, height: bandH, color: TINT, borderColor: LINE, borderWidth: 0.6 });
    page.drawRectangle({ x: M, y: y - bandH, width: 4, height: bandH, color: TYPE_COLOR[p.type] || FOREST });
    txt(p.name, M + 12, y - 16, 12, bold, INK);
    let x = M + 12 + bold.widthOfTextAtSize(clean(p.name), 12) + 8;
    const tag = String(p.type || '').toUpperCase() + (p.location && p.type !== 'Facility' ? '  ·  ' + p.location : '');
    txt(tag, x, y - 15.5, 7.5, bold, TYPE_COLOR[p.type] || MUTED);
    const late = (p.open || []).filter(function (g) { return g.target && g.target < asOf; }).length;
    const counts = (p.open || []).length + ' open' + (late ? ' · ' + late + ' past target' : '') + (opts.includeDone ? ' · ' + (p.done || []).length + ' done (60 days)' : '');
    txt(counts, W - M - 10 - font.widthOfTextAtSize(clean(counts), 8), y - 15.5, 8, font, late ? RED : MUTED);
    y -= bandH + 8;

    // Open tasks
    txt('Open tasks', M, y - 9, 9.5, bold, FOREST); y -= 14;
    if (!(p.open || []).length) {
      txt('No open task. Every active person or home should have one.', M, y - 9, 8.5, ital, RED); y -= 16;
    } else {
      const rows = p.open.map(function (g) {
        const d = g.target ? days(asOf, g.target) : null;
        const tgtColor = d === null ? MUTED : d < 0 ? RED : d <= 7 ? AMBER : INK;
        const tgtNote = d === null ? 'No target' : d < 0 ? (-d) + ' days past' : d === 0 ? 'Today' : d <= 7 ? 'In ' + d + ' days' : '';
        const status = [{ text: g.note || 'No status description yet.', f: g.note ? font : ital, color: g.note ? INK : MUTED }];
        if (g.noteDate) status.push({ text: fmt(g.noteDate) + (g.noteBy ? ' · ' + g.noteBy : ''), size: 6.8, color: MUTED });
        if (opts.includeHistory) (g.history || []).slice(0, 4).forEach(function (h) {
          status.push({ text: fmt(h.date, false) + ': ' + h.what + (h.note ? ' - ' + h.note : ''), size: 6.8, color: MUTED });
        });
        return [
          { box: true },
          { lines: [{ text: g.goal, f: bold }, { text: '#' + g.id + (g.area ? ' · ' + g.area : ''), size: 6.8, color: MUTED }] },
          g.status,
          { lines: [{ text: g.target ? fmt(g.target) : '-', f: bold, color: tgtColor }].concat(tgtNote ? [{ text: tgtNote, size: 6.8, color: tgtColor }] : []) },
          { lines: status },
          ''
        ];
      });
      table([{ label: 'DONE', w: 0.62 }, { label: 'TASK', w: 2.6 }, { label: 'STATUS', w: 0.95 }, { label: 'TARGET', w: 1.05 }, { label: 'LATEST STATUS', w: 3.1 }, { label: 'UPDATE / NEW DATE', w: 1.6 }], rows);
      y -= 8;
    }

    // Completed in the last 60 days
    if (opts.includeDone) {
      room(40);
      txt('Completed in the last 60 days', M, y - 9, 9.5, bold, FOREST); y -= 14;
      if (!(p.done || []).length) { txt('None.', M, y - 9, 8.5, ital, MUTED); y -= 16; }
      else {
        table([{ label: 'COMPLETED', w: 1.1 }, { label: 'TASK', w: 3.2 }, { label: 'TARGET', w: 1.25 }, { label: 'OUTCOME', w: 4.2 }], p.done.map(function (g) {
          const lateBy = g.target && g.completed && g.completed > g.target ? days(g.target, g.completed) : 0;
          return [
            { lines: [{ text: fmt(g.completed), f: bold }].concat(g.status && g.status !== 'Done' ? [{ text: g.status, size: 6.8, color: MUTED }] : []) },
            { lines: [{ text: g.goal }].concat(g.story ? [{ text: '* story / QI', size: 6.8, color: GREEN }] : []) },
            { lines: [{ text: g.target ? fmt(g.target) : '-' }, { text: !g.target ? '' : lateBy ? lateBy + ' days late' : 'On time', size: 6.8, color: lateBy ? RED : GREEN }] },
            g.outcome || ''
          ];
        }), { size: 7.8 });
        y -= 8;
      }
    }

    if (opts.notes) {
      room(46);
      txt('Notes', M, y - 9, 8.5, bold, MUTED); y -= 14;
      for (let i = 0; i < 2; i++) { y -= 16; page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.6, color: LINE }); }
      y -= 12;
    }
    y -= 6;
  });

  const pages = doc.getPages();
  pages.forEach(function (pg, i) {
    pg.drawText('Arch Support Residential Services · Focus List · ' + fmt(asOf), { x: M, y: 22, size: 7, font: font, color: MUTED });
    const r = 'Page ' + (i + 1) + ' of ' + pages.length;
    pg.drawText(r, { x: W - M - font.widthOfTextAtSize(r, 7), y: 22, size: 7, font: font, color: MUTED });
  });
  return doc.save();
}

module.exports = { buildFocusListPdf };
