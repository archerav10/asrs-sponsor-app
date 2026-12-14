#!/usr/bin/env python3
"""ASRS-GRW-04 Daily Pipeline Sheet: a printable, two-page action plan.

Usage:  python3 make_sheet.py plan.json out.pdf

plan.json (built from the Notion Outreach List and Referrals; see README.md):
{
  "date": "2026-12-10",
  "snapshot": {"Clients": {"not_started": 40, "working": 0, "active": 0, "due": 0, "open": 0}, ...},
  "due":       [{"name": "", "branch": "Clients", "action": "", "phone": ""}],
  "new":       [{"name": "", "branch": "DSPs", "action": "", "ask": "", "phone": ""}],
  "sponsors":  [{"name": "", "action": "", "phone": ""}],
  "candidates":[{"id": "D-004", "branch": "DSPs", "status": "Screening"}],
  "alerts":    {"scs": 0, "week": 0, "today": 0, "others": 2},  # vacancy-alert sign-ups (optional)
  "packet":    {"mode": "mail", "office": "", "to": "", "address": "", "mailed": ""}  # CSB packet (optional)
               # mode "verify" (adds "email", "phone"): confirm the contact before any packet is mailed
}
No names or health details of people receiving services or applicants: candidates are IDs or initials only.
"""
import json
import sys
from datetime import date

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import (KeepInFrame, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table,
                                TableStyle)

GREEN = colors.HexColor("#17694a")
TINT = colors.HexColor("#e3f2ea")
RULE = colors.HexColor("#b9d3c5")
INK = colors.HexColor("#14211c")
MUTED = colors.HexColor("#5b6b65")
AMBER = colors.HexColor("#fff6e6")

FOCUS = {
    0: ("Mon · Plan", "Look over section 1. Set the week's names. Call 2 CSBs."),
    1: ("Tue · DSPs", "Schools, workforce partners, applicants, staff referrals."),
    2: ("Wed · Clients", "Support coordinators and DD supervisors at the CSBs."),
    3: ("Thu · Out", "Visits, drop-offs, coffee, a team presentation."),
    4: ("Fri · Close", "Thank-yous, vacancy update, sponsor referral asks."),
}

S = {
    "eyebrow": ParagraphStyle("e", fontName="Helvetica-Bold", fontSize=8, textColor=GREEN, leading=10),
    "title": ParagraphStyle("t", fontName="Helvetica-Bold", fontSize=21, textColor=INK, leading=24),
    "h": ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=12, textColor=GREEN, leading=15,
                        spaceBefore=6, spaceAfter=3),
    "cell": ParagraphStyle("c", fontName="Helvetica", fontSize=8.5, textColor=INK, leading=10.5),
    "cellb": ParagraphStyle("cb", fontName="Helvetica-Bold", fontSize=8.5, textColor=INK, leading=10.5),
    "head": ParagraphStyle("hd", fontName="Helvetica-Bold", fontSize=8.5, textColor=INK, leading=10.5),
    "small": ParagraphStyle("s", fontName="Helvetica", fontSize=7.5, textColor=MUTED, leading=9.5),
    "body": ParagraphStyle("b", fontName="Helvetica", fontSize=9, textColor=INK, leading=12),
    "mono": ParagraphStyle("m", fontName="Courier", fontSize=9.5, textColor=INK, leading=15),
}
SYM_FONT = None
for _p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/Library/Fonts/Arial Unicode.ttf",
           "C:/Windows/Fonts/seguisym.ttf"):
    try:
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont
        pdfmetrics.registerFont(TTFont("Sym", _p))
        SYM_FONT = "Sym"
        break
    except Exception:
        pass
BOX = '<font name="Sym" size="11">\u2610</font>' if SYM_FONT else "[&nbsp;&nbsp;]"
STAR = '<font name="Sym">\u2605</font>' if SYM_FONT else "*"


def esc(s):
    return (str(s or "")).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def P(text, style="cell"):
    return Paragraph(text, S[style])


def heading(num, text, note=""):
    n = f'<font backColor="#17694a" color="white">&nbsp;{num}&nbsp;</font>&nbsp; {text}'
    if note:
        n += f'&nbsp;&nbsp;<font name="Helvetica" size="8.5" color="#5b6b65">{note}</font>'
    return Paragraph(n, S["h"])


def grid(rows, widths, head=True, tint_rows=()):
    t = Table(rows, colWidths=widths, repeatRows=1 if head else 0)
    st = [
        ("GRID", (0, 0), (-1, -1), 0.6, RULE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]
    if head:
        st.append(("BACKGROUND", (0, 0), (-1, 0), TINT))
    for r in tint_rows:
        st.append(("BACKGROUND", (0, r), (-1, r), AMBER))
    t.setStyle(TableStyle(st))
    return t


def front(plan, story, W):
    d = date.fromisoformat(plan["date"])
    focus = FOCUS.get(d.weekday(), ("Weekend", "Optional: catch up on anything due."))
    head = Table([[
        [P("ASRS GROWTH ENGINE · TODAY'S ACTION PLAN", "eyebrow"), P("Daily Pipeline Sheet", "title")],
        [P(f'<b>{f"{d:%A, %B} {d.day}, {d.year}"}</b>', "body"),
         P(f"Focus: <b>{focus[0]}</b> · {focus[1]}", "small"),
         P("Time block: ________ to ________", "small")],
    ]], colWidths=[W * 0.52, W * 0.48])
    head.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "BOTTOM"), ("LINEBELOW", (0, 0), (-1, 0), 2, GREEN),
                              ("BOTTOMPADDING", (0, 0), (-1, -1), 6), ("LEFTPADDING", (0, 0), (-1, -1), 0)]))
    story.append(head)

    # 1 Snapshot
    story.append(heading(1, "My pipeline right now", "from the Outreach List and Referrals in Notion"))
    snap = plan.get("snapshot", {})
    rows = [[P("Branch", "head"), P("Not started", "head"), P("Working on", "head"), P("Active partner", "head"),
             P("Due today", "head"), P("Open candidates", "head")]]
    for branch in ("Clients", "DSPs", "Sponsors"):
        s = snap.get(branch, {})
        rows.append([P(f"<b>{branch}</b>")] + [P(str(s.get(k, 0))) for k in
                                             ("not_started", "working", "active", "due", "open")])
    story.append(grid(rows, [W * 0.2] + [W * 0.16] * 5))
    al = plan.get("alerts")
    if al is not None:
        bell = Table([[P(f'<b>Support coordinators signed up for vacancy alerts:</b>&nbsp; '
                         f'<font size="12"><b>{al.get("scs", 0)}</b></font>'
                         f'&nbsp;&nbsp;\u00b7&nbsp;&nbsp;<b>+{al.get("week", 0)}</b> this week'
                         f'&nbsp;&nbsp;\u00b7&nbsp;&nbsp;<b>+{al.get("today", 0)}</b> today'
                         f'&nbsp;&nbsp;<font size="8" color="#5b6b65">({al.get("others", 0)} other subscribers)'
                         '</font><br/><font size="8" color="#5b6b65">Ask every SC to sign up: archsupportres.com/alerts</font>', "body")]], colWidths=[W])
        bell.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), TINT), ("BOX", (0, 0), (-1, -1), 0.6, RULE),
                                  ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                                  ("LEFTPADDING", (0, 0), (-1, -1), 6)]))
        story.append(Spacer(1, 4))
        story.append(bell)

    # 2 Due
    story.append(heading(2, "Follow up: due today or overdue", "warm first · do these before anything new"))
    rows = [[P(BOX, "head"), P("Who", "head"), P("Branch", "head"), P("Next action", "head"), P("Phone", "head"),
             P("What happened · next date", "head")]]
    for r in plan.get("due", []):
        rows.append([P(BOX), P(esc(r.get("name")), "cellb"), P(esc(r.get("branch"))), P(esc(r.get("action"))),
                     P(esc(r.get("phone"))), ""])
    if not plan.get("due"):
        rows.append(["", P("<i>Nothing is due today. Go straight to section 3.</i>"), "", "", "", ""])
    widths = [W * 0.04, W * 0.24, W * 0.08, W * 0.27, W * 0.13, W * 0.24]
    story.append(grid(rows, widths))

    # 3 New
    story.append(heading(3, "Start today: first contact", f"each one becomes a {STAR} on the back"))
    rows = [[P(BOX, "head"), P("Who", "head"), P("Branch", "head"), P("What to do · the ask", "head"),
             P("Phone", "head"), P("What happened · next date", "head")]]
    for r in plan.get("new", []):
        what = esc(r.get("action") or "Make first contact")
        if r.get("ask"):
            what += f'<br/><font color="#5b6b65">Ask: {esc(r["ask"])}</font>'
        rows.append([P(BOX), P(esc(r.get("name")), "cellb"), P(esc(r.get("branch"))), P(what), P(esc(r.get("phone"))), ""])
    story.append(grid(rows, widths))

    pk = plan.get("packet")
    if pk:
        if pk.get("mode") == "verify":
            txt = (f'{BOX} <b>Packet step: verify first</b> ({esc(pk.get("office"))}). '
                   f'Email <b>{esc(pk.get("to"))}</b> ({esc(pk.get("email"))}) or call {esc(pk.get("phone"))} '
                   'to confirm name, title and mailing address. No packet until they confirm. Asked on: ______')
        elif pk.get("mailed"):
            txt = (f'<b>Packet of the week:</b> mailed {esc(pk["mailed"])} to {esc(pk.get("to"))} '
                   f'({esc(pk.get("office"))}). Follow-up call is on the list when it\'s due.')
        else:
            txt = (f'{BOX} <b>Packet of the week:</b> {esc(pk.get("office"))}<br/>'
                   f'To: <b>{esc(pk.get("to"))}</b> &nbsp;\u00b7&nbsp; {esc(pk.get("address"))}<br/>'
                   '<font size="8" color="#5b6b65">Cover letter by name + 2 business cards \u00b7 What to Expect \u00b7 '
                   'Vacancy Alerts flyer \u00b7 invite postcards \u00b7 handwritten note. Mailed on: ________</font>')
        box = Table([[P(txt, "body")]], colWidths=[W])
        box.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), AMBER), ("BOX", (0, 0), (-1, -1), 0.6, RULE),
                                 ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                                 ("LEFTPADDING", (0, 0), (-1, -1), 6)]))
        story.append(Spacer(1, 5))
        story.append(box)

    # 4 Sponsor ask
    story.append(heading(4, "Sponsor referral ask", '"Who do you know who would be a great sponsor?"'))
    rows = [[P(BOX, "head"), P("Sponsor", "head"), P("Next action", "head"), P("Phone", "head"),
             P("Who they suggested · next date", "head")]]
    for r in plan.get("sponsors", []):
        rows.append([P(BOX), P(esc(r.get("name")), "cellb"), P(esc(r.get("action") or "Ask for a referral")),
                     P(esc(r.get("phone"))), ""])
    if not plan.get("sponsors"):
        rows.append(["", P("<i>No sponsors on the Outreach List yet. Add them with Branch = Sponsors.</i>"), "", "", ""])
    story.append(grid(rows, [W * 0.04, W * 0.24, W * 0.3, W * 0.13, W * 0.29]))

    # 5 Candidates
    story.append(heading(5, "Candidates in motion", "move each one a step today · IDs or initials only"))
    cands = plan.get("candidates", [])
    rows = [[P("ID", "head"), P("Branch", "head"), P("Status now", "head"), P("Step today", "head"), P("Next by", "head")]]
    for c in cands:
        rows.append([P(esc(c.get("id")), "cellb"), P(esc(c.get("branch"))), P(esc(c.get("status"))), "", ""])
    if not cands:
        rows.append([P("<i>None open</i>"), "", "", "", ""])
    story.append(grid(rows, [W * 0.14, W * 0.12, W * 0.18, W * 0.42, W * 0.14]))
    story.append(Spacer(1, 6))
    story.append(P("Daily minimum: everyone due · 2 first contacts per branch · 1 sponsor ask · every candidate moves "
                   "one step · 20+ minutes logged.", "small"))


def back(plan, story, W):
    d = date.fromisoformat(plan["date"])
    head = Table([[[P("ASRS GROWTH ENGINE · BACK", "eyebrow"), P("Who I Reached &amp; Update the System", "title")],
                   P(f'<b>{f"{d:%a %b} {d.day}, {d.year}"}</b>', "body")]], colWidths=[W * 0.75, W * 0.25])
    head.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "BOTTOM"), ("LINEBELOW", (0, 0), (-1, 0), 2, GREEN),
                              ("BOTTOMPADDING", (0, 0), (-1, -1), 6), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                              ("ALIGN", (1, 0), (1, 0), "RIGHT")]))
    story.append(head)

    story.append(heading(6, "Who I reached today", f"one line per person · {STAR} = new to the pipeline"))
    rows = [[P("Name · organization", "head"), P("Branch", "head"), P(STAR, "head"), P("How", "head"),
             P("Status now", "head"), P("What happened · next step", "head"), P("Follow up", "head")]]
    for _ in range(9):
        rows.append(["", "", "", P("call · email · text · visit", "small"), "", "", ""])
    t = grid(rows, [W * 0.22, W * 0.07, W * 0.04, W * 0.13, W * 0.13, W * 0.29, W * 0.12])
    t.setStyle(TableStyle([("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white]),
                           ("TOPPADDING", (0, 1), (-1, -1), 7), ("BOTTOMPADDING", (0, 1), (-1, -1), 7)]))
    story.append(t)

    story.append(heading(7, "Today's totals", "these match the Notion log"))
    rows = [
        [P("Minutes – Clients (C)", "cellb"), "", P(f"New contacts ({STAR})", "cellb"), "", P("Meetings booked", "cellb"), ""],
        [P("Minutes – DSPs (D)", "cellb"), "", P("Follow-ups done", "cellb"), "", P("SCs opted in", "cellb"), ""],
        [P("Minutes – Sponsors (S) / Story (T)", "cellb"), "", P("Conversations", "cellb"), "", P("Referrals received", "cellb"), ""],
        [P("Win of the day", "cellb"), "", "", "", "", ""],
    ]
    t = grid(rows, [W * 0.24, W * 0.09, W * 0.2, W * 0.09, W * 0.2, W * 0.18], head=False)
    t.setStyle(TableStyle([("SPAN", (1, 3), (-1, 3)), ("TOPPADDING", (0, 0), (-1, -1), 6),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    story.append(t)

    story.append(heading(8, "Update the system", "10 minutes · end of day"))
    left = [
        P("<b>1. Log the day.</b> Text this to <b>(804) 277-4860</b> (skip zeros):", "body"),
        Spacer(1, 4),
        P("LOG C____ D____ S____ T____<br/>new____ fu____ conv____ mtg____<br/>opt____ ref____ story told<br/>"
          "____________________ (what I did)<br/>win: ________________", "mono"),
    ]
    right = [
        P("<b>2. Update the Outreach List.</b> Either in Notion, or tell Claude in a chat what happened, "
          "for example: <i>\"Henrico: left a message, try again Tuesday.\"</i>", "body"),
        Spacer(1, 4),
        P(f"{BOX} Status for everyone I reached", "body"),
        P(f"{BOX} <b>Next follow-up</b> date and <b>Next action</b> for each", "body"),
        P(f"{BOX} Add every {STAR} person to <b>Contacts</b>, linked to their Outreach row", "body"),
        P(f"{BOX} Add or move each candidate in <b>Referrals</b> (IDs only)", "body"),
        Spacer(1, 6),
        P("<b>3. Tomorrow's first call:</b> ______________________", "body"),
    ]
    t = Table([[left, right]], colWidths=[W * 0.46, W * 0.54])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BOX", (0, 0), (0, 0), 0.8, RULE),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 8),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
    story.append(KeepTogether(t))


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(doc.leftMargin, 0.45 * inch,
                      "Arch Support Residential Services · ASRS-GRW-04 Daily Pipeline Sheet · v2.0")
    canvas.drawRightString(letter[0] - doc.rightMargin, 0.45 * inch,
                           "Turn over → who I reached, totals, update the system" if doc.page == 1
                           else "Paper first · file the sheet in your weekly folder")
    canvas.restoreState()


def main(src, out):
    plan = json.load(open(src))
    doc = SimpleDocTemplate(out, pagesize=letter, leftMargin=0.55 * inch, rightMargin=0.55 * inch,
                            topMargin=0.5 * inch, bottomMargin=0.7 * inch,
                            title=f"ASRS Daily Pipeline Sheet {plan['date']}")
    W = letter[0] - doc.leftMargin - doc.rightMargin
    H = letter[1] - doc.topMargin - doc.bottomMargin - 12
    story, page1 = [], []
    front(plan, page1, W)
    story.append(KeepInFrame(W, H, page1, mode="shrink"))  # page 1 always fits on one page
    story.append(PageBreak())
    back(plan, story, W)
    doc.build(story, onFirstPage=footer, onLaterPages=footer)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
