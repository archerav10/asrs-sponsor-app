# ASRS-GRW-04 Daily Pipeline Sheet

Builds the printable two-page daily action plan from the Notion **Outreach List** and **Referrals**.

```bash
pip install reportlab
python3 make_sheet.py plan.json ASRS-Daily-Pipeline-Sheet-YYYY-MM-DD.pdf
```

The plan JSON format is in the header of `make_sheet.py`. The selection rules (what counts as due,
first-contact picks per branch, sponsor asks, open candidates) live in the Notion skill page
"ASRS daily pipeline sheet and outreach updates" under ASRS Growth, so any Claude chat with the
Notion connector can make the sheet.

No PHI: candidates appear as Referral IDs or initials only.

## Glossary

- **Branch**: one of the categories Clients, DSPs, Sponsors (and Storytelling & Team for minutes).
  Letters C/D/S/T in LOG texts and the C-/D-/S- Referral IDs stand for the branches.
