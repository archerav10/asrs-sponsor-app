# ASRS Provider App — Login Layer

Email + unique password per provider, then SMS OTP as a second factor.
Reuses your existing AES-256-CBC/Twilio pattern — no server-side session
storage; the encrypted token IS the state.

## Files

```
netlify/functions/
  lib/crypto.js                    AES-256-CBC token encrypt/decrypt
  lib/notion.js                    Notion REST API helper
  lib/twilio.js                    Twilio SMS via REST API (no SDK dep)
  lib/session.js                    Shared session-token check (Bearer header)
  provider-login.js                Step 1: email+password -> send SMS OTP
  provider-verify-otp.js           Step 2: verify OTP -> session token
  admin-set-provider-password.js   Admin-only: provision a provider's password
  get-first-aid-supplies.js        Fetch active items for the caller's own Location
  update-first-aid-item.js         Update one item's exp date/notes (location-checked)
  confirm-first-aid-review.js      Bulk-stamp all of a location's items as reviewed today

public/
  provider-app/index.html          Login -> OTP -> Home shell (mobile-first)
  provider-app/manifest.json       PWA manifest (add real icons before shipping)
  admin/set-provider-password.html Admin password-provisioning form
```

Lives in the `asrs-sponsor-app` repo — same GitHub-push-to-Netlify-auto-deploy
workflow as your other portals.

## Environment variables to add in Netlify

| Variable | Value |
|---|---|
| `NOTION_TOKEN` | Your existing Notion integration token (already set elsewhere) |
| `SPONSORS_DB_ID` | `39fff13f-62f9-80f0-9134-000bddf16417` |
| `FIRST_AID_DB_ID` | `13467800-fa4f-420b-9fac-77204750b36c` |
| `FIRE_DRILL_DB_ID` | `2cd3e109-c6b9-4cc2-80cb-fde91d28a2f4` |
| `EMERGENCY_SUPPLIES_DB_ID` | `2512e571-d0fb-4937-8594-646da323a734` |
| `PHYSICAL_ENV_DB_ID` | `f65e9956-bfe5-4e81-8612-cf533d345796` |
| `EVENT_LOG_DB_ID` | `45e5d57d-b6bc-48e4-9283-5fbc4b2426de` |
| `MAR_DB_ID` | `7dbf6757-dd9b-4c7c-ad78-168c745ed555` |
| `MAR_PERIODS_DB_ID` | `9b81d8e5-141b-4ffc-8616-bc2743d0f1e8` |
| `MAR_DUE_DATE_OFFSET_DAYS` | Optional — days before end-of-month the MAR Review due date lands. Unset or `0` = end of month (current default). |
| `ISP_OUTCOMES_DB_ID` | `428ff13f-62f9-8143-9816-000b0edf61c7` (ISP Outcomes, the rows of the quarterly review) |
| `QUARTERLY_PC_REVIEWS_DB_ID` | `428ff13f-62f9-8136-8518-000b566baa2e` (Quarterly PC Reviews) |
| `QUARTERLY_PC_REVIEW_ANSWERS_DB_ID` | `428ff13f-62f9-8195-ae19-000bcfd824c1` (Quarterly PC Review Answers) |
| `SERIOUS_INCIDENT_DB_ID` | `3a0ff13f-62f9-8032-b076-000b0cec3fbb` |
| `LOCATION_CODES_DB_ID` | `4bf686f3-056b-49c3-925c-a321a2c78591` |
| `ADMIN_ACCOUNTS_DB_ID` | `725e633a-e593-4352-8a66-29954e9d7b71` |
| `ZAPIER_EVENT_WEBHOOK_URL` | The Catch Hook URL from your dedicated "Provider Event Log Attachments" Zap — see setup steps below |
| `TWILIO_ACCOUNT_SID` | Existing Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | Existing Twilio Auth Token |
| `TWILIO_MESSAGING_SERVICE_SID` | `MGa94d0868186fab6262872567ce7e1aa9` (required — the number is A2P-registered under this service; sending by raw phone number gets rejected) |
| `ADMIN_ALLOWED_EMAILS` | Existing comma-separated admin email list |
| `APP_ENCRYPTION_KEY` | New — a 64-character hex string (32 bytes). Generate with `openssl rand -hex 32`. **Do not reuse a key from another portal.** |
| `DAILY_PROGRESS_NOTE_QUESTIONS_DB_ID` | `cb9f1f2f-d982-425a-92f8-496758529283` |
| `DAILY_PROGRESS_NOTES_DB_ID` | `d3c439da-f2ff-45cc-a265-0392568c1306` |
| `DAILY_PROGRESS_NOTE_ANSWERS_DB_ID` | `4b98a8d0-af57-421a-a68b-9ace4b28a081` |
| `ZAPIER_DAILY_PROGRESS_NOTE_WEBHOOK_URL` | The Catch Hook URL from your "Daily Progress Note PDFs" Zap — see setup steps below |
| `MEDICATION_ADMIN_LOG_DB_ID` | `88f9b7b1-df5c-40b4-8c87-5c44eed316ad` |
| `ZAPIER_MEDICATION_REPORT_WEBHOOK_URL` | The Catch Hook URL from your "Medication Administration Records" Zap — see setup steps below |
| `ZAPIER_MEDICAL_APPOINTMENT_WEBHOOK_URL` | The Catch Hook URL of the "ASRS Medical Appointment Uploads" Zapier workflow — see Medical Appointments below |
| `ZAPIER_MODULE_CERTIFICATE_WEBHOOK_URL` | The Catch Hook URL of the "asrs-module-certificates" Zapier workflow — see Training Modules below |

**Keep this list short.** AWS Lambda caps each function's environment
at 4 KB in total, and this site has reached it: a deploy fails with
"Your environment variables exceed the 4KB limit". New IDs that aren't
secret (Notion data source IDs, Drive folder IDs) go in
`netlify/functions/lib/ids.js` instead. That's where
`MEDICAL_APPOINTMENTS_DB_ID`, `WEEKLY_FOCUS_DB_ID`,
`WEEKLY_FOCUS_RESPONSES_DB_ID`, `FACILITY_REPORTING_ROOT_FOLDER_ID`,
`ASRS_PEOPLE_DB_ID`, `STAFF_TRAINING_DB_ID`, the three Daily Progress Note
database IDs and the Training Modules databases live; an env var of the same name still overrides them. Turning off
"Lambda compatibility mode" for functions in Netlify removes the limit
altogether (https://ntl.fyi/functions-migrate).

After adding/changing env vars, trigger a fresh deploy — Netlify Functions
don't pick up env var changes until the next deploy.

## Provisioning your first provider

1. Make sure the provider already has a row in the **Sponsors** database
   with a matching Email and a valid Phone Number.
2. Open `/admin/set-provider-password.html`, enter your admin email, the
   provider's email, and a password you're giving them.
3. That sets `Password Hash` (SHA-256) and flips `Provider App Enabled`
   to true on their Sponsors row.
4. Give the provider their email + password directly (not over email/SMS,
   to avoid it sitting in a message thread).

## What's built so far

- Login (email+password -> SMS OTP -> session), admin password provisioning
- First Aid Supplies screen: date-tracked items get an editable date field
  (leave-and-save to confirm, change-and-save to update); everything else
  is a plain auto-saving checkbox ("Present"); one general notes box at
  the end (backed by a per-location "General Notes" row in the same
  database); "Confirm Everything Is Correct" bulk-stamps every row's
  Last Updated fields without changing values
- Fire Drill Report screen: a plain form (date/time, mock fire location,
  individuals present, evacuation time in minutes+seconds, notes) that
  creates a new Fire Drill Reports row per submission — no editing, since
  each drill is its own event
- Emergency Supplies screen: same pattern as First Aid Supplies (grouped
  date/checklist sections, one Confirm action) — plus a Gallons field on
  the Emergency Supply Water item specifically
- Physical Environment screen: 4 temperature readings and 1 fire
  extinguisher expiration date shown first (flags red inline when a
  reading is outside the standard range — 100-120°F hot water, 32-40°F
  fridge, <32°F freezer — informational only, doesn't block saving),
  followed by a 10-item checklist (First Aid Kit Complete, Emergency
  Supply Kit Complete, Home Clean, No Knives Accessible, Smoke Alarms
  Tested, and 5 postings/signage items)
- Home screen shows, separately under each report's button: its own
  last-reviewed/last-logged date, and its own next-due date — due date
  is the end of the month AFTER the month it was last completed (e.g.
  reviewed Sep 17 -> due Oct 31); falls back to end of the current month
  if it's never been done
- Log an Event screen: event type, resident (auto-filled if the provider
  has one, a picker only appears with two), date/time, notes, and an
  optional photo/document attachment. No due-date tracking here — it's
  an ongoing activity log, not a monthly compliance report. Above the
  form, a scrollable list shows every event in the past 30 and next 30
  days for that location, each with type, resident, notes preview, and
  an attachment indicator; future events are labeled "(Upcoming)."
- MAR Review screen: per-resident medication list (not per-location —
  each row is tied to a specific resident's initials). This report is
  forward-looking on a rolling monthly cycle: during any given month,
  staff review and finalize NEXT month's medications (delivered near
  month-end), so the "due date" defaults to the last day of the current
  month — configurable via the `MAR_DUE_DATE_OFFSET_DAYS` env var (unset
  or `0` = end of month; `2` = two days before end of month, etc.), the
  same rule for every location/resident. Changing it shifts the 7-day
  submission window and the SMS reminder cascade along with it, since
  both are computed relative to the due date. See
  `netlify/functions/lib/mar-period.js` for the rolling
  target-period calculation (it snaps back to catch up if even the
  current month was never finalized, rather than silently skipping
  ahead).
  - Each medication needs an **Expiration Date** OR a **Missing**
    checkbox (mutually exclusive — checking Missing disables/clears the
    date field; when Missing is set, the stored date becomes a sentinel
    "1900-01-01" rather than blank, so it always reads as maximally
    overdue instead of "not yet looked at"). PRN medications
    additionally get a free-text Quantity field.
  - **Medications Delivered Date** is a single field for the whole
    report (not per-medication) — stored on its own special
    "Medication Delivery Date" row, same pattern as Allergy Info/General
    Notes. Required to finalize.
  - **Save Progress** persists whatever's currently entered, complete
    or not — no validation, safe to leave and come back to.
  - **Finalize Report** validates first: every non-missing medication
    must have an expiration date that isn't already in the past, and
    the report-level delivery date must be set. A medication marked
    Missing is exempt from the expiration-date check. Failing either
    blocks finalizing with a message naming which medications (or the
    delivery date) need attention. Passing updates the MAR Review
    Periods tracker (separate from the medication data itself) with the
    finalized period, date, and who finalized it.
  - **Submission window:** each target period only opens for editing 7
    days before its due date (`windowOpenDate`, a named constant in
    `lib/mar-review-state.js`). Before that, the screen shows the last
    finalized period's data **read-only** (every field disabled, Save/
    Finalize hidden) with a banner like "November review opens October
    24, 2026." `confirm-mar-review` and `finalize-mar-review` both
    reject writes for a period before its window opens (403), not just
    the UI hiding the form. Once the new period gets finalized, the
    read-only view is replaced by the normal in-progress/due status for
    whatever period comes next.
  - **Data wipe timing:** the medication rows (Missing, Current Exp
    Date, Quantity) and delivery date get blanked out the first time
    the *next* period's window opens — not at finalize — since a
    location can miss finalizing entirely and the next period still
    needs to start blank. This happens lazily on the first
    `get-mar-review` or `confirm-mar-review` call on/after the window
    opens, tracked via a `Last Wiped Period` field on the period tracker
    so it only happens once (`wipeIfWindowJustOpened` in
    `lib/mar-review-state.js` — the single place all three MAR
    functions go through for this, rather than each reimplementing the
    staleness check).
  - A red-bordered Allergies banner sits at the top (editable), sourced
    from a special "Allergy Info" row, same pattern as the "General
    Notes" row used elsewhere.
  - The Home button includes a colored status dot: solid green only
    once finalized for the current target period, flashing yellow if
    that period's due date is within 7 days, flashing red if overdue
    (including a period that was never finalized in time — this
    self-corrects each month rather than getting stuck). Below it, two
    status lines: a permanent **history** line for the period right
    before the current one (`October: finalized Sep 18`, or a flagged
    `October: not finalized` if its window closed without it), and a
    **current** line for the in-flight period (`November opens Oct 24`
    while locked, `November: In progress` once a draft's been saved,
    or `November: Not started` once the window's open but untouched).
    **One button per resident** — if an account has more than one
    resident, each gets its own MAR Review button, own status dot, own
    screen instance (pass `?resident=XX` to `get-mar-review`, or
    `resident` in the POST body for confirm/finalize, to scope to one
    specific resident).
- **Give Medications** (`get-medication-administration.js`,
  `save-medication-dose.js`, `save-prn-dose.js`,
  `lib/medication-administration.js`) — a genuinely separate process
  from MAR Review: MAR Review is a monthly compliance check that the
  medication **orders on file** are current (expiration dates, delivery
  date); Give Medications is a same-day record of whether each
  **scheduled dose was actually given**. Writes to its own database
  (`MEDICATION_ADMIN_LOG_DB_ID`, "Medication Administration Log") rather
  than the MAR Review Master List, since it's a fundamentally different
  kind of record (one row per dose event, not one row per medication) —
  append-only, nothing here is ever edited after the fact; a mis-logged
  entry is corrected directly in Notion, the same tradeoff this app
  already makes for other soft-delete-only data.
  - **Times of Day** — a new multi-select field (AM/Noon/Afternoon/PM)
    on each medication in the MAR database itself, set by an admin in
    `manage-medications.html` to match the physician's order (a
    four-times-daily medication just gets all four checked). This
    replaces trying to parse the free-text Frequency field, which isn't
    structured enough to drive a checklist reliably. PRN medications
    don't get one — there's no fixed schedule to assign.
  - **Effective Date / Termination Date** — also new, also set in
    `manage-medications.html`, on every medication (Regular and PRN
    alike). A half-open window, same convention as Daily Progress
    Notes' own template versioning: blank Effective Date means "has
    always applied" (so nothing already on file needed backfilling when
    this field was added), blank Termination Date means "still
    applies." This is what lets a medication change mid-month — or at a
    month boundary — resolve correctly: **to change a medication,
    set the OLD row's Termination Date to the switch day and give the
    REPLACEMENT row (new or edited) an Effective Date of that same
    day** — rather than editing the existing row's Dosage/Frequency in
    place, which would silently rewrite history (every earlier day in
    the lookback window would then show the NEW dosage as if it had
    applied all along). `medicationsInEffectOn` in
    `lib/medication-administration.js` resolves, for any single date,
    exactly which medications applied THEN — `resolveMedicationDayOptions`
    calls it once per day in the walk (`medicationsForDate`), so each
    day's expected slots and completeness are judged against what was
    actually prescribed that day, never against today's medication list
    applied uniformly backwards. Distinct from **Active**, which stays
    a soft-delete for a mistakenly-entered row (matching every other
    "Active" checkbox in this app) — a real, intentional medication
    change is recorded with dates, never by flipping Active off.
  - **One button per resident**, same pattern as MAR Review/Daily
    Progress Notes. The screen groups that resident's active Regular
    medications by time of day and lets staff mark each dose **Given**,
    **Refused**, or **Held** (the latter two require a short reason) —
    any of the three resolves that slot; a slot is either logged or it
    isn't, there's no "unresolved but acknowledged" state. **PRN**
    (as-needed) medications get their own section — logged any time,
    always Status Given (there's no scheduled expectation to mark
    Refused/Held against), always with a required reason, since there's
    no physician-ordered time it was expected at to explain why it was
    given.
  - **Can't skip a day — but only for some residents.** Tied to that
    same resident's current Daily Progress Notes template: a fixed-
    window template (`Times Covered Editable` off — one caregiver
    covering the whole day) means Give Medications enforces the same
    "finish yesterday before touching today" gate Daily Progress Notes
    already does, walking forward from the earliest incomplete day (a
    day is "complete" once every expected medication/slot pair has
    **some** log entry — Given, Refused, or Held are all valid
    resolutions, the same way a Missing medication is exempt from MAR
    Review's own expiration check). An editable-window template
    (multiple caregivers splitting shifts in one day) is exempted from
    that gate — forcing one caregiver to finish another's unfinished
    slots isn't realistic — and always shows just today. A resident with
    **no** Daily Progress Notes template on file at all also defaults to
    the no-gate behavior: there's no signal either way, and blocking a
    brand-new resident on a template that doesn't exist yet would only
    get in the way.
  - **"Today" means the facility's calendar day, not the server's.**
    Netlify Functions run with their system clock in UTC, and
    `new Date().getDate()` reads whatever day it is *for the process*,
    not for the facility — Eastern is 4-5 hours behind UTC, so from
    roughly 7-8pm onward the server's own "today" had already rolled
    over to tomorrow while it was still today locally (this is what let
    doses get logged dated a day ahead of the actual calendar day).
    `facilityNow`/`facilityToday` in `lib/daily-progress-notes.js`
    resolve "now" against `America/New_York` explicitly instead of
    reading the server process's own local time fields, and every place
    that needs to know "what day is it right now" — both here and in
    Daily Progress Notes' own day-walk, which had the identical bug —
    goes through them now. (`isoDate`/`addDaysISO` themselves stay
    exactly as they were: pure calendar-string arithmetic on dates
    already known, not real-time resolution, so they don't need — and
    must not get — this timezone correction.)
  - **Time-of-day gate, today only.** A slot can't be logged before its
    facility-local start hour on the day it's actually due —
    `SLOT_START_HOUR` in `lib/medication-administration.js`
    (AM: midnight, Noon: 10am, Afternoon: 1pm, PM: 5pm; adjust freely,
    these are a reasonable default spacing, not a clinical requirement).
    Enforced server-side in `save-medication-dose.js` via
    `isSlotOpenNow`, and surfaced to the client as `isOpen`/
    `opensAtLabel` per slot group so the screen shows "Opens at 5:00 PM"
    and omits the action buttons entirely rather than letting someone
    tap Given and then fail server-side. Only applies to TODAY — a past
    day being backfilled under the day-walk above is already over, so
    every slot on it is fair game regardless of the current clock.
  - **Stage several doses, then submit once.** Tapping Given/Refused/
    Held no longer saves immediately — it stages that row locally (with
    an Undo), and a "Submit N Doses" bar appears once at least one is
    staged. `save-medication-dose.js` takes a `doses` array and
    validates every entry against a freshly-resolved day-walk *before*
    writing any of them, so a batch either all lands or none of it does
    — one bad entry (e.g. someone else already logged it) never leaves
    a partial mix of saved/unsaved doses. Switching the date picker or
    reloading the screen clears whatever's staged but not yet
    submitted, same as leaving a form without saving elsewhere in this
    app. PRN dosing is unaffected — it's logged immediately on confirm,
    since it's normally one ad hoc entry at a time, each with its own
    reason, not a batch of several checked off together.
  - **Bounded 14-day lookback**, not an unbounded walk back to whenever
    this resident's medications were first set up — even with Effective
    Date now in place, a resident with a long history doesn't get asked
    to backfill doses from before this feature even existed (and every
    extra day in the walk is one more day's worth of medication-list
    resolution and completeness checking). `LOOKBACK_DAYS` in
    `lib/medication-administration.js`.
  - **Home button's status dot**: green once today's expected slots are
    all logged (or nothing's scheduled at all); yellow if today still
    has unlogged slots; red only for a strict-order resident with an
    *earlier* day still incomplete, not just today — logging purely
    informational, no SMS alerting on a missed dose yet (a deliberate v1
    scope decision — add a scheduled check later, mirroring
    `check-mar-medication-alerts.js`, if silent gaps turn out to be a
    real problem in practice).
- **Medication Administration Reports** (`generate-medication-reports.js`,
  scheduled on the 3rd of every month; `admin-generate-medication-report.js`,
  on-demand; both built on `lib/medication-report.js` +
  `lib/medication-report-pdf.js`) — a printable monthly MAR chart per
  resident, modeled on Therap's own MAR Monthly View: one block per
  scheduled medication/time-of-day pair, a day-of-month grid (landscape
  letter, since a 31-column grid doesn't fit portrait), the sponsor's
  initials filled in for a Given dose, a red circle around the initials
  for Refused, an amber circle for Held, and a solid grey cell (no
  initials) for a day that was due but never logged at all — the one
  state meant to visually stand out as a real gap, distinct from a
  documented Refused/Held. PRN doses have no fixed schedule to grid
  against, so they're listed separately underneath as a dated list
  (date, medication, initials, reason).
  - **Resolved per day, not from "today's" medication list** — reuses
    `medicationsInEffectOn`/`fetchMedicationsRaw` from
    `lib/medication-administration.js`, the same Effective/Termination
    Date machinery Give Medications itself is built on, so a medication
    changed mid-month shows correctly on each side of the switch here
    too, and a day before a medication's Effective Date renders blank
    (not a false "missing") rather than grey.
  - **Scheduled for the 3rd, not the 1st** — covers the full PREVIOUS
    calendar month, every location/resident, uploaded to Drive the same
    Catch Hook -> Find/Create Folder -> Upload File pattern the Daily
    Progress Note PDFs use (see the setup section below) — but waits
    until the 3rd specifically so Give Medications' own 14-day catch-up
    window has a couple of days' room to close out the month's last few
    days before the report is generated and treated as final. Named
    `YYYY-MM_MedicationReport_Location_ResidentInitials.pdf` — the
    year-month PREFIX is what sorts a resident's reports chronologically
    in their Drive folder (`generateScheduledMedicationReport` in
    `lib/medication-report.js`).
  - **On-demand admin button** (`manage-medications.html`, bottom of the
    page) generates and uploads any resident's report for any date
    range immediately — printing on request, spot-checking before the
    automatic run reaches it, or a genuinely partial month (e.g. a
    resident discharged mid-month). Start and end date must fall in the
    same calendar month (`resolveDateRange` rejects a range that
    crosses a month boundary — the grid's day-of-month columns are
    built around one month's numbering); the grid itself only draws the
    requested days, not a full 1-31 grid with the rest misleadingly
    blank, and the PDF's own header prints the exact range ("Sep 10 –
    Sep 20, 2026") instead of a month name whenever it isn't the full
    month. Defaults to the full previous month in the UI. Named
    `Adhoc_MedicationReport_Location_ResidentInitials_StartDate_to_EndDate.pdf`
    — deliberately a different convention from the scheduled report's
    (`generateAdhocMedicationReport`), since an on-demand pull is never
    safe to assume covers a full month the way the automatic one always
    does.
  - **Resident Full Name** for the Drive upload is sourced from that
    resident's Daily Progress Notes template (the MAR database has no
    full-name field of its own) — falls back to initials if the
    resident has no DPN template on file at all, a known gap for a
    resident set up in Give Medications but not yet in Daily Progress
    Notes.
  - **New env var:** `ZAPIER_MEDICATION_REPORT_WEBHOOK_URL` — see the
    setup section below.
- All five report buttons (First Aid, Fire Drill, Emergency Supplies,
  Physical Environment, MAR Review) now show the same red/yellow/green
  status dot, driven by each report's own due-date logic.
- Serious Incident Report: a solid-orange button at the very bottom of
  Home, alongside Log an Event (distinct from everything else,
  deliberately not color-coded by due date since it's not a recurring
  compliance report). Writes into
  the **existing** Serious Incident Report database shared with your
  other staff-facing systems, not a new one — this app only fills in
  Name, Location, Resident Involved, Date of Incident, Location of
  Incident (added — the specific spot within the home, distinct from
  the facility-level Location field), Description of Incident, Status
  (added — set to "Submitted" here; staff update it from Notion
  directly as it moves through review), and Submitted By. The other
  existing fields (Type of Incident, Staff Involved, Immediate Actions
  Taken, Notifications Made, Follow-up Required/Description) are left
  for staff to fill in during formal review — this app only captures
  the initial in-the-moment report. Submitting shows a confirmation and
  returns to Home; the screen also lists every incident reported for
  that location (date, name, status — no date-range limit, since these
  should be rare enough that full history is more useful than a
  recent-only window). **Immediately texts every admin granted that
  location** (not sponsors) the moment it's submitted — this is a
  real-time send, not part of any scheduled check.
  - **QR-code, no-login public reporting** (`public/report-incident/`,
    `public-create-serious-incident.js`) — a standalone page, entirely
    separate from the provider app, that anyone can reach by scanning a
    printed QR code and submit a report from with no account or login at
    all: the same trust model as the paper form it replaces (physical
    presence wherever the code is posted is the boundary, not a
    password). It's the one write endpoint in this app without
    `requireSession`, on purpose, and submit-only by design — unlike the
    in-app screen, it never reads back incident history, since anyone
    with the URL could load it. Deliberately independent of the app's
    six residential facilities — this reporting path isn't tied to any
    of them, so the page asks nothing about location at all; the
    function stamps every record's `Location` with a fixed placeholder
    (`Headquarters`, the `LOCATION` constant in
    `public-create-serious-incident.js`) purely so the Notion row is
    shaped like every other Serious Incident record. It also asks for
    **Your Name** explicitly, since there's no session identity to
    stamp `Submitted By` with; every other field matches the in-app
    screen. Writes to the exact same Notion database, with
    `Submitted By` suffixed " (via public QR form, no login)" so a
    reviewer can always tell which path a given report came through —
    and fires the same immediate SMS alert, but to **every enabled
    admin regardless of granted location** (`allEnabledAdmins` in
    `lib/notification-recipients.js`), not the location-filtered
    `recipientsForLocation` the in-app screen uses — location-based
    filtering would reach nobody here unless an admin happened to be
    granted the `Headquarters` placeholder specifically. After a
    successful submit, the page pops a confirmation `alert()` and then
    calls `window.close()` — that actually closes the tab only when the
    browser opened it via script, which a tab reached by scanning a QR
    code generally isn't, so the on-page success message stays visible
    underneath as the fallback ("You may now close this window") when
    the tab doesn't close itself. **Nothing here actually verifies
    physical presence** — the QR code just encodes a plain URL, so
    anyone who obtains it (photographs it, has it forwarded, or finds
    the function's path some other way) can submit from anywhere, and
    there's no per-caller rate limiting. A hidden honeypot field
    (`si-hp` in the page, checked as `company` in the function) quietly
    no-ops a simple bot that fills in every field it finds, and every
    free-text field is length-capped server-side — but neither of those
    stops a deliberate, targeted abuser. That trade-off (the same one
    the paper form already had — a stranger could always fill one out
    and drop it in the box) was chosen on purpose for zero-friction
    reporting; add real rate limiting (e.g. Netlify's own, or a
    signed/expiring token baked into the QR code) if that stops being
    an acceptable risk.
- **MAR Review sits right under the home card.** Its own button(s) —
  one per resident, full-size like every other report button — render
  in a dedicated block between the home card and the main action list,
  reflecting that MAR is the most time-sensitive item on this screen.
  Unchanged behavior otherwise (tapping opens the same MAR Review
  screen as before).
- **Last/Next Site Visit** shown right on the home card, under the
  location line — sourced from the admin dashboard's Monthly Checklist
  (see the Monthly Checklist section below), read-only.
- **Home screen order:** the reports with their own progress/status
  (First Aid, Fire Drill, Emergency Supplies, Physical Environment,
  MAR) come first; the view-only info box comes next; Log an Event and
  Serious Incident Report — neither of which is a "check on where things
  stand" screen — sit at the very end, after it, so they read as
  distinct from the view-only content above them.
- **"For your information (view only)" section**, its own bordered/
  shaded box (`.info-section`) so it reads as one visually distinct
  group rather than blending into the buttons above or below it: one
  red/yellow/green dot per resident for Annual Planning and Quarterly
  Reporting, plus one row per active staff member (by name) for Staff
  Training — all three processes sponsors can see but not act on (the
  actual workflows only exist on the admin dashboard). Plain rows, not
  buttons; nothing here is tappable. Backed by three new read-only
  endpoints that reuse the same window/cycle logic the admin dashboard's
  own oversight boards run:
  - `get-provider-annual-planning-status.js` — per resident, worst
    across every service on file (`computeAnnualPlanningWindow`);
    overdue is red, due within 7 days is yellow, otherwise green
    (including "not started" and "opens later," neither of which is
    urgent yet).
  - `get-provider-quarterly-reporting-status.js` — per resident, worst
    across every service's current AND prior cycle (see Quarterly
    Reporting's own priorCycle section above). No lead time on any
    quarter, so an open-and-incomplete quarter already means due right
    now: exactly one such quarter is yellow, more than one (fallen
    behind across a quarter boundary) is red.
  - `get-provider-staff-training-status.js` — one row per active staff
    member at the location, each with their own dot (unlike the other
    two, this one isn't collapsed to a single worst-of row, since the
    sponsor asked to see it broken out by person). A yellow/red row also
    shows why — `missingCount`/`doneCount`/`totalCount` (`STEPS.length`,
    not a hardcoded copy of it) and `dueDate`/`isOverdue` come back raw
    from the endpoint, and the client's `staffTrainingReasonText`
    formats them into "Incomplete (14/19)" or "Overdue Oct 1, 2026" —
    the same wording as the admin dashboard's own `staffPuzzleState`,
    just computed independently since the two surfaces don't share a
    render path. A green row shows no reason; there's nothing to explain.
  - The red/yellow/green day-count bucketing and the worst-of-a-list
    helper are both shared from `lib/report-due-date.js`
    (`statusForDaysUntilDue`, `worstOf`) rather than being redefined in
    each new endpoint.

## Notifications (SMS)

Three scheduled functions (`@daily` in netlify.toml — they run every day
and self-gate on whether today is actually a trigger day, since "7
days before month-end" lands on a different date each month):

- **`check-report-status.js`** — fires on 3 checkpoints per month
  (7 days before calendar month-end, 2 days before, and the 1st of the
  month). For each location, checks First Aid Supplies, Fire Drill,
  Emergency Supplies, Physical Environment, and each resident's MAR
  Review against their existing due-date logic, and — only if at least
  one is due-soon or overdue — sends **one combined text** naming just
  those (a location where everything's current gets no text at all).
- **`check-mar-medication-alerts.js`** — runs every day (not just the
  3 checkpoints, since an expired or missing medication is urgent the
  day it happens). Standalone message per location, separate from the
  combined one, listing any medication currently expired or marked
  Missing, by resident.
- **`check-mar-review-reminders.js`** — a dedicated MAR-only escalation,
  admins only (same "who gets texted" pattern as Serious Incident, not
  the combined sponsors+admins list above). Per resident/location, three
  checkpoints against that resident's own MAR Review window: 7 days
  before due (the moment the submission window opens), 2 days before
  due, and the 1st of the new month if the period that just closed is
  still not finalized. Each checkpoint is anchored to an exact calendar
  date (not a live day-count) and guarded by its own dedupe flag on the
  MAR Review Periods tracker (`Reminder 7 Day Sent Period` / `Reminder 2
  Day Sent Period` / `Reminder Overdue Sent Period`, each holding the
  period string it fired for) so a same-day retry never double-sends —
  and since the flags are period-scoped, they reset naturally once the
  target period advances. Already-finalized periods are skipped
  entirely. See `lib/mar-reminder-check.js`.

Both use `lib/notification-recipients.js` to resolve who gets texted
for a location: every enabled sponsor there, plus every enabled admin
whose Granted Locations includes it (deduplicated by phone number) —
except `check-mar-review-reminders.js`, which filters that same list
down to admins only.

**App access vs. getting the routine notifications are two separate
switches.** `Provider App Enabled`/`Admin App Enabled` gate login only.
A second checkbox, `Routine Notifications Opted Out` (on both the
Sponsors and Admin Accounts databases, added manually — this app never
creates database schema, only rows), gates whether that person's phone
(or, for admins, their inbox too) is included in the *routine*
compliance channels — the combined report-status/medication texts
above, `lib/mar-reminder-check.js`'s admin-only escalation,
`lib/window-opened-alert-check.js`'s admin-only "process opened"
texts, and the weekly admin email digest below. It's deliberately an
opt-**out** flag rather than opt-in: a brand-new row, or any row this
property is simply never touched on, reads as `false` (via `getPlainText`,
which returns `''`/falsy for a property that's missing entirely too —
no unguarded `.checkbox` access that could throw on a schema mismatch)
and keeps getting routine notifications same as always. Only a row
someone explicitly checks stops receiving them. `recipientsForLocation`
in `lib/notification-recipients.js` attaches this as
`routineNotificationsOptedOut` per recipient, and a second exported
function, `routineRecipientsForLocation`, wraps it with the `!opted-out`
filter baked in — every routine-notification call site uses that
wrapper (not the raw function) specifically so a future check file
can't forget to filter and accidentally reintroduce the old
everyone-gets-everything behavior. **Serious Incident Report's
real-time admin alert (`create-serious-incident.js`) deliberately calls
`recipientsForLocation` directly and always fires regardless of this
flag** — it's a different kind of notification (an actual incident
just happened) from routine "something's due/expiring," so app access
alone (not this opt-out) is what decides whether someone gets that one.

Email isn't wired up for the three checks above yet — those are
SMS-only for now. (The weekly admin digest below is the one exception,
sent via EmailJS.)

**New Notion properties needed on MAR Review Periods** (rich text,
added manually — this app never creates database schema, only rows):
`Last Wiped Period`, `Reminder 7 Day Sent Period`, `Reminder 2 Day Sent
Period`, `Reminder Overdue Sent Period`.

## Admin Dashboard

A new, separate surface from both the provider app and the Super Admin
provisioning tools (`/admin/*.html`) — `public/admin-dashboard/`, tabbed
between processes. First capability: **MAR Review oversight**, a
read-only status board across every location an admin is granted, not
just the one they logged into a report with.

- **Auth:** its own login/OTP pair (`admin-dashboard-login.js` /
  `admin-dashboard-verify-otp.js`), separate from `provider-login.js` so
  the existing provider-app session shape and flow are untouched. Same
  bar as everywhere else — email + any one of your granted locations'
  passwords + SMS OTP — but the resulting session carries the admin's
  **full** `grantedLocations` list instead of locking to the one
  location whose password was used. Its own session key/token
  (`asrs_admin_dashboard_session`), 12-hour TTL, same AES-256-CBC
  pattern as every other session in this app.
- **Data:** `get-mar-review-oversight.js` loops every granted location
  and every active resident there, computing each one's MAR Review
  window state with the exact same `lib/mar-review-state.js` used by
  the provider app's `get-mar-review`/`confirm-mar-review`/
  `finalize-mar-review` — so the status shown here can never drift from
  what those functions would actually enforce. All lookups run in
  parallel (`Promise.all`), since this is a synchronous page load, not
  a scheduled background job with a longer time budget.
- **View-only, deliberately.** No save/finalize action lives on this
  page — an admin who needs to actually update a review still logs into
  the provider app with that specific location's password, same as
  today. Keeping writes confined to the one place that already enforces
  the submission window and validation rules avoids a second,
  easy-to-drift code path for the same mutation.
- Each resident card shows the same two-line History/Current convention
  as the provider app's Home screen (see `marHistoryLine`/
  `marCurrentLine` there) — duplicated in this page's own script rather
  than shared, since there's no build step/bundler in this project and
  every other small formatting helper here is already duplicated
  per-page the same way.

**Adding a process to this dashboard** means: a new read-only
`get-*-oversight.js` function following the same
loop-over-`session.grantedLocations` shape, and a new tab on this same
page (reusing its existing login/session) — the auth and session
plumbing above doesn't need to change.

### Annual Planning (second process — unlike MAR, this one writes)

One resident-annual, not calendar-anchored: each resident has their own
Effective Date, and their cycle runs exactly one year from it
(`lib/annual-planning.js` — `computeAnnualPlanningWindow`, the same
rolling-window shape as `lib/mar-review-state.js`, just resident-anchored
instead of month-anchored). 14 required documents (`STEPS`, including
the ISP Training Documentation, `ISPTraining`), each satisfied by
either an upload or (for now, only Authorization for Release —
see `STEPS` in that file) a preconfigured JotForm.

**Due date vs. period end — two different dates, both derived from
Effective Date:** annual planning for an upcoming period has to be
finished *before* that period starts, so `computeDueDate` returns the day
*before* the effective date (e.g. effective 2026-02-01 is due 2026-01-31)
— that's the deadline shown to admins and what the lock window counts
down to. The Drive folder name instead needs the full year the packet
covers (e.g. `20260201-20270131`), so `computeFolderName` uses a
separate `computePeriodEndDate` (effective date + 1 year − 1 day) —
never `computeDueDate` — to build it.

- **Notion:** new "Resident Annual Planning" database (`ANNUAL_PLANNING_DB_ID`),
  one active row per Location + Resident + Service, reused across cycles
  the same way MAR Review Periods is — never one row per year. Holds the
  Service, the Drive folder link (permanent, set once), Effective Date, a
  Done checkbox + filename per document, and the finalize flag/date/by.
- **Multiple services per resident:** a resident can be enrolled in more
  than one service at once (e.g. Congregate Residential AND Non-Center-Based
  Day Support), each with its own Drive folder and its own independent
  cycle — same resident, unrelated rows in the database, distinguished by
  the `Service` select field (`SERVICES` in `lib/annual-planning.js`:
  Congregate Residential, Non-Center-Based Day Support, Positive Behavior
  Support). Congregate Residential (`DEFAULT_SERVICE`) is the one every
  resident always gets a button for, since residents are otherwise scoped
  by physical Location everywhere in this app; the other services only
  appear once a record for them exists. `findRecordsForResident` (used only
  by the oversight board) returns every service a resident has on file, so
  the dashboard can show "add a service" for whichever of `SERVICES` isn't
  in use yet without guessing. An unset/legacy `Service` value (a row from
  before this field existed) is treated as the default service —
  `findRecord`'s filter matches it via an explicit `is_empty` branch, since
  Notion's `select.equals` won't match an empty value on its own.
- **The lock:** a resident's card is locked (green, still puzzle) until
  6 weeks before due (`WINDOW_WEEKS_BEFORE_DUE`), then unlocks (bright
  gold, slowly rotating puzzle, CSS `@keyframes puzzleSpin`). The puzzle
  itself is a shared inline SVG (`createPuzzleIcon` in
  `admin-dashboard/index.html`), not the 🧩 emoji it used to be — an
  emoji glyph's color is fixed by the OS/browser and can't be
  recolored with CSS, so switching it green/gold needed a real
  `fill="currentColor"` icon instead. A brand new resident
  with no cycle on file yet is always unlocked, so Step 1 is reachable
  to bootstrap it. Server-enforced the same way MAR's window is — every
  write endpoint checks `isWindowOpen` before touching anything.
- **Finalize stays "finalized" for the full year**, not just until the
  target rolls forward — unlike MAR's `isFinalizedForTarget` (which
  becomes true only very briefly, since MAR's target always advances the
  instant something's finalized), a finalized Annual Planning cycle
  needs to read as locked/link-only for ~11 months. The record only
  rolls into the next cycle (wiping all 10 steps, same lazy timing as
  MAR's `wipeIfWindowJustOpened`) once the *next* cycle's own window
  opens — see `rollToNextCycleIfWindowJustOpened`, called from every
  endpoint via the single `loadCurrentRecord` entry point, not just the
  read one, so a stale finalized record can never be acted on directly.
- **The one manual step:** the app has no way to discover a resident's
  Drive folder on its own (it only knows initials, not full names, and
  Drive folders are named by full name). The first time a resident goes
  through this in the app, an admin pastes the link to their existing
  `.../Residents/<Full Name>/Annual Planning` folder; the Drive folder
  ID is parsed out of that URL and remembered on the record permanently
  (`Annual Planning Folder URL`) — never asked for again.
- **Uploads** reuse the direct-browser-to-Zapier pattern from Log an
  Event attachments (`get-annual-planning-upload-config.js` hands back
  the webhook URL + the resident's parent folder ID + this cycle's
  folder name, e.g. `20260201-20270131`), but the Zap itself is new
  (`ZAPIER_ANNUAL_PLANNING_WEBHOOK_URL`): Catch Hook → Google Drive
  "Find a Folder (or Create it)" → Upload File. Because "Find or Create"
  is idempotent, every document for the same cycle lands in the same
  folder without this app ever learning a folder ID back from Zapier —
  which sidesteps needing a synchronous response from an
  otherwise-fire-and-forget webhook.
- **New env vars:** `ANNUAL_PLANNING_DB_ID`, `ZAPIER_ANNUAL_PLANNING_WEBHOOK_URL`,
  `ANNUAL_PLANNING_AUTH_RELEASE_FORM_URL` (the JotForm for
  Authorization for Release — the only step with a form today; add a
  `formUrl` to any other entry in `STEPS` in `lib/annual-planning.js`
  to light up a form option for it too, upload always still works
  regardless), and `ANNUAL_PLANNING_FORM_WEBHOOK_SECRET` (below).
- **Completing a form marks the step done the same way an upload does —
  and this is deliberately form-template-agnostic**, so adding a new
  JotForm template later needs zero new Zaps. Clicking "Complete Form"
  opens the form with a prefilled hidden field, `app_filename`, built
  with the exact same filename convention as a direct upload
  (`"{location}_Resident_{resident}_{service}_{stepKey}_{effectiveDate}"`,
  built once in `renderStepSection` and reused by both paths — see
  `sanitizeForFilename`). Every template just needs its own native
  JotForm → Google Drive integration (Settings → Integrations, not
  Zapier) turned on, saving the completed PDF into one shared staging
  folder using `app_filename` as the saved file's name.

  One reusable Zap then does the rest, for every template, forever:
  Google Drive "New File in Folder" (watching that one staging folder)
  → POST the filename to `annual-planning-resolve-upload.js`, which
  parses it back into location/resident/service/stepKey
  (`parseFilename` in `lib/annual-planning.js` — lossless for location
  and resident initials since neither has spaces/hyphens today;
  service needs a small reverse lookup since `sanitizeForFilename`
  strips those) and returns the resident's actual Drive parent folder
  ID + this cycle's folder name → Google Drive Find/Create Folder
  → Google Drive Move File (out of the staging folder, into the
  resolved one) → POST to `annual-planning-form-submitted.js` with the
  shared secret plus what the resolve call returned, which calls the
  same `markStepDone` helper `save-annual-planning-step.js` uses — same
  end state regardless of which path produced the document. Both
  webhook endpoints are Zapier-facing, not browser-facing — no session,
  just `ANNUAL_PLANNING_FORM_WEBHOOK_SECRET`, same pattern as the
  `test-check-*.js` cron-adjacent endpoints.

### Staff Training & Development (third process — per-item dates, no cycle)

One button per active staff member/sponsor in each location an admin is
granted (`get-staff-training-oversight.js`, `staffListForLocation` in
`lib/staff-training.js`), with a **Print Training Status Report** link per
location (ASRS-450-01, below).

**The checklist lives in Notion, not in code** — the "Training
Requirements" database (`TRAINING_REQUIREMENTS_DB_ID`, in `lib/ids.js`),
loaded and validated by `loadRequirements`, the same idea as Sponsor
Intake's Intake Steps. One row per required item, seeded from the
"Sponsor and DSP Intake and Annual Doc Checklist 2.0":

| Column | Meaning |
| --- | --- |
| Label | What the item is called everywhere |
| Key | Letters and numbers only; **never change once used** (progress rows and filenames are keyed by it) — rename the Label instead. The original 19 items kept their old keys. |
| Part | `Annual training & certification` (Part A) or `Intake` (Part B) |
| Section | Heading within the part (Certifications, Annual training, Competencies & evaluation, Documents, Intake training, or a new one) |
| Applies To | Sponsor, DSP, Secondary DSP (House Managers are DSP) |
| Renews | `One-time`, `1 year` or `2 years` (First Aid/CPR) |
| Order | Sort order within the part |
| Active | Uncheck to retire an item |
| Form Link | Optional JotForm; lights up "Complete Form" for that item |
| Sponsor Intake Steps / DSP Intake Steps | Optional. The intake step Key(s) in that checklist that satisfy this item, comma-separated (e.g. `7.5, 7.6`); see "From intake" below |

A row with a missing Label/Key/Part/Renews/Applies To, a bad Key, or a
duplicate Key is skipped and listed in a red box on the Staff Training
tab, never breaking the app. Edits show up on the next reload (30s cache
elsewhere).

**Roles.** "ASRS People" (`ASRS_PEOPLE_DB_ID`, `Type` = Staff) has a
`Role` select (Sponsor / DSP / Secondary DSP) that decides which items
apply to a person. It can be set on the person's Staff Training screen
(`save-staff-training-role.js`). Someone with no Role is treated as a DSP
and shown as "Role not set".

**Dates.** The admin enters the date an item was **completed**. For a
renewing item the next due date (`Exp Date`) is worked out from it
(`addYears`); one-time items have none and stay on file once done. Rows
recorded before this change have only an `Exp Date`, which is still used
as their due date. An item is *overdue* on its due date and *due soon*
30 days before (`WINDOW_DAYS_BEFORE_DUE`), when the puzzle turns yellow
and spins. There's no shared cycle, finalize step or lock: any item can
be updated at any time.

- **Notion:** "Staff Training Items" (`STAFF_TRAINING_DB_ID`), one active
  row per Location + Staff Name + Step Key, with `Completed Date`, `Exp
  Date` (next due; blank for one-time items), `Filename`, `Done`. A new
  requirement's Key is added to the `Step Key` select the first time it's
  written. `ASRS People` also has the permanent `Training Folder URL`,
  set once per staff member.
- **The one manual step:** the first time a staff member goes through
  this, an admin pastes the link to their ongoing Training folder in
  Drive (`save-staff-training-folder.js`).
- **Filename convention uses the staff member's Notion page ID, not
  their name:** `"{location}_Staff_{staffId}_{key}_{completedDate}"`
  (`buildFilename`/`parseFilename`). A full name can't be losslessly
  recovered once `sanitizeForFilename` strips its spaces; the page ID
  can, via `staffInfoById`.
- **Uploads and forms** reuse the two-webhook shape of Annual Planning
  (`get-staff-training-upload-config.js`,
  `staff-training-resolve-upload.js`, `staff-training-form-submitted.js`,
  `ANNUAL_PLANNING_FORM_WEBHOOK_SECRET`). The date in a filename is now
  the completion date; the resolve endpoint still returns it as
  `expDate` and the form-submitted endpoint still accepts that name, so
  the existing Zaps keep working. Env vars: `STAFF_TRAINING_DB_ID`,
  `ASRS_PEOPLE_DB_ID` (now in `lib/ids.js`), `ZAPIER_STAFF_TRAINING_WEBHOOK_URL`.
- **Everywhere else that shows training** — the Compliance tab and the
  Sponsor App's My Home's Compliance (`lib/compliance.js`), the Sponsor
  App's Staff Training rows (`get-provider-staff-training-status.js`) and
  the weekly admin digest (`lib/admin-digest-check.js`) — reads the same
  requirements and roles, so they always agree.

**From intake.** Each person's screen has an **Intake** box: a Sponsor
picks from Sponsor intakes, a DSP or Secondary DSP from DSP intakes
(finished ones included). **Link and Bring In Completed Items**
(`staff-training-intake.js`, `copyFromIntake`) saves the link on their
ASRS People row (`Intake ID`). Every requirement that applies to them
and names steps in that process's column (**Sponsor Intake Steps** or
**DSP Intake Steps**) is marked done once **all** of
those steps are Complete or Not Applicable in the intake, using the
latest of their completion dates, so a renewing item's due date follows
from it (marking a step Not Applicable stamps that date). An item whose
steps were all Not Applicable says so on screen. Items
already on file are never overwritten, so the button can be pressed
again as the intake moves along. Steps still open, or done without a
completion date, are listed back rather than copied.
Copied rows have no Filename (the document stays in the intake's Drive
folder) and `Last Updated By` = "Intake – {process} (admin)". Same access
gate as the Intake tab (`SPONSOR_INTAKE_ADMIN_EMAILS`).

**ASRS-450-01 Training Status Report** (`admin-dashboard/training-report.html`,
data from `get-training-status-report.js`): one location, staff as
columns, items as rows. Part A (annual training & certification) shows
each item's next due date; Part B (intake, on its own page) shows the
completion date. Red = overdue or missing, orange = due within 30 days,
grey = N/A for that person's role; rows only appear if they apply to
someone at the location. Tiles above Part A, and a one-row-per-person
Follow-up table plus a signature line (House Manager for Longstreet,
Residential Liaison for sponsored homes) after Part B. License number and
footer per the form. Print → Save as PDF produces the file.

### Documents put straight into Drive (every document process)

Documents don't have to go through the dashboard: one dragged, scanned
or saved straight into the right Drive folder is picked up and recorded,
as long as its name starts with the document's code (Intake: its step
number). The rules for staff are on the dashboard's **File Naming
Guide** (`admin-dashboard/naming-guide.html`, linked from the Annual
Planning and Staff Training tabs and from every Drive box), which lists
the codes live from each checklist (`get-naming-guide.js`).

- **Convention:** `{Code}_{Date}.ext`, e.g. `FirstAidCPR_2026-10-15.pdf`.
  The folder says who it's for. The code goes first (any letter case;
  punctuation such as `W-4` is ignored); dates can be `2026-10-15`,
  `20261015`, `10-15-2026` or `10152026`. The app's own names and the
  old Document_Compliance_Tracker names (`{location}_Resident_{initials}
  _{code}_{date}`) are read too, as are the old ASRS Doc Codes where they
  differ from the app's keys (`LEGACY_CODES`). All of this is
  `lib/drive-documents.js`; each module's `syncFromDrive` knows its own
  folders and rules:

| Module | Folder | Code | Date | What a file does |
| --- | --- | --- | --- | --- |
| Staff Training (`lib/staff-training.js`) | Person's Training folder and the folders directly inside it | Training Requirements Key (must apply to their role) | Required for renewing items; one-time items fall back to the day it was put in Drive | Records the item if it isn't on file, or a renewal when the date is newer. `Module_…` certificates are left alone |
| Annual Planning (`lib/annual-planning.js`) | Cycle's dated folder only (`20261101-20271031`) | `STEPS` key | Not needed | Marks the step done unless it already is; a finalized cycle isn't touched; the 6-week lock isn't checked |
| Quarterly Reporting (`lib/quarterly-reporting.js`) | `{cycle folder}/Quarterly Report`, current cycle and (only once something is on file for it) the prior one | `STEPS` key | `Q1`–`Q4`, or the date it was done (→ the quarter that had most recently ended) | Marks that quarter's report done unless it already is; a quarter that hasn't ended is refused |
| Medical (`lib/medical-appointments.js`) | `Facility Reporting/{Location}/Residents/{Full Name}/Medical Appointments` and folders inside it | `APPOINTMENT_TYPES` key | Required (the appointment date; not in the future) | Attaches to an appointment of that type and date with no document (marks it Completed), else logs a new Completed appointment |
| Intake, Sponsor and DSP (`lib/sponsor-intake.js`) | `{intake root}/{Name}` (or `{Name} (DSP)`) and its stage folders | The step number, at the start (`1.3 Photo ID.pdf`) | Optional | Sponsor Upload / Sponsor Form steps → Received (an admin Accepts or Returns); other steps → Complete, dated from the name or the day it was put in Drive. Steps already Complete, Not Applicable or Received are left alone. No email is sent |

- **When:** every time the matching screen opens (`get-staff-training`,
  `get-annual-planning`, `get-quarterly-reporting`, `get-medical-appointments`,
  `sponsor-intake-get`; a Drive error never stops the screen loading),
  and nightly at 3:15 AM Eastern for everyone (`check-drive-documents.js`
  → `drive-documents-background.js`, which gets 15 minutes; see
  `lib/drive-documents-job.js`): every active Annual Planning record (and
  its quarterly reports), staff member with a Training folder, resident
  with a medication and full name on file, and active intake. Rows filled
  this way have `Last Updated By` (Medical: `Logged By`) = "Google Drive
  (filed by hand)" and the Drive file name as their Filename.
- **On screen:** a box above the checklist lists what was just picked up
  and every file the app couldn't place, with the reason. Files last
  changed before `LIST_UNPLACED_SINCE` (2026-11-10) aren't listed, since
  the folders already held years of free-form names; older files that
  follow the convention still count.
- Uses the same read-only Google grant as "Documents from Google Drive"
  below (`GOOGLE_OAUTH_*`); nothing else to set up.
- **Adding a document type:** Staff Training: a new Training Requirements
  row in Notion. Intake: a new Intake Steps / DSP Intake Steps row. Both
  appear on the guide straight away. Annual Planning, Quarterly Reporting
  and Medical: the `STEPS` / `APPOINTMENT_TYPES` lists in code (Annual
  Planning also needs its `{key} Done` and `{key} Filename` columns).

### ISP training (every staff member on every resident's current plan)

Every active staff member at a location must be trained on each
resident's current Individualized Service Plan (the Congregate
Residential plan) and sign an **ISP Training Acknowledgment** as the
evidence. `lib/isp-training.js`.

- **Which plan:** the resident's Resident Annual Planning record. Its
  plan date is the cycle's Effective Date, or `Plan Revised Date` when the
  plan was revised mid-year (**Plan revised** on the Annual Planning
  screen, `save-isp-plan-revised.js`). A new cycle's plan date is ahead of
  today, so staff show as **due** (yellow) until it, then **missing**
  (red); after a revision, or for someone new, they're missing straight
  away (new staff sign by the end of orientation, before working with the
  resident).
- **Notion:** "ISP Training" (`ISP_TRAINING_DB_ID` in `lib/ids.js`), one
  row per signed acknowledgment: Location, Resident Initials, Plan Date,
  Staff Name / Staff ID, Trained Date, Trained By, Filename, File URL. The
  "ASRS Sponsor Portal" integration needs a connection to it. If it can't
  be read, Staff Training still loads without the plan lines.
- **Where it shows:** each staff member's Staff Training screen gets a
  "Resident plans (ISP)" section at the end of Part A, one line per
  resident, built by `planSteps` in the same shape as the checklist items,
  so oversight, the ASRS-450-01 report, Compliance, the Sponsor App and the
  weekly digest count them like any other item. Each resident's Annual
  Planning screen has an **ISP training** panel (`get-isp-training.js`)
  listing every staff member at the location, with **Print ISP Training
  Record** (`admin-dashboard/isp-training-record.html`: who signed, when,
  trained by, the signed PDF, earlier plans, and a reviewer signature line).
- **Signing:** **Sign now** (opens the form on this computer), **Copy
  link**, and **Text link** (`send-isp-training-text.js`: only when clicked,
  only to someone with a phone number and `SMS Consent Status` = Opted In).
  The link is `/isp/{tracking}` (netlify.toml → `isp-sign.js`), where the
  tracking value `ISP_{staffId}_{resident}_{planDate}_{sig}` is signed
  (HMAC with `APP_ENCRYPTION_KEY`), so it can only record that person's
  training on that plan; a link for a plan that's since been revised says
  so instead of opening. `isp-sign.js` redirects to the JotForm
  (`ISP_TRAINING_FORM_URL`) with staffName, location, resident, planDate and
  the hidden `app_filename` prefilled.
- **Filing:** JotForm's Google Drive integration saves the signed PDF,
  named by `app_filename`, into the Completed Jotforms staging folder. The
  Zapier workflow **ASRS ISP Training Acknowledgment**
  (`zapier/isp-training-forms.workflow.ts`, JotForm New Submission) asks
  `isp-training-resolve` where it goes (the staff member's Training folder,
  as `Plan_{resident}_{date}_ISP-Acknowledgment_{name}.pdf`), moves and
  renames it, then posts to `isp-training-submitted`, which writes the ISP
  Training row. A person with no Training folder yet keeps the renamed PDF
  in the staging folder. The Drive check also reads `Plan_{resident}_…`
  files in a Training folder, so a scanned paper acknowledgment counts.

### Quarterly Reporting (fourth process — tied entirely to Annual Planning)

No independent existence of its own: four fixed reports (Quarterly
Progress Report, Client Satisfaction Interview, Comprehensive
Re-Assessment, Person Centered Assessment) due every 3 months, anchored
to the SAME Effective Date and Drive folder a resident/service already
has on file for Annual Planning — no separate one-time setup step, no
finalize step, no independent existence for a resident/service that
doesn't already have an Annual Planning cycle.

- **Notion:** new "Quarterly Reporting Items" database
  (`QUARTERLY_REPORTING_DB_ID`), one active row per Location + Resident
  Initials + Service + Quarter Start Date + Step Key — row-per-item
  like Staff Training, not row-per-cycle like Annual Planning, since
  each of the 16 slots across a year (4 quarters × 4 reports) has its
  own independent completion state.
- **Quarter boundaries** (`computeQuarters` in
  `lib/quarterly-reporting.js`): four 3-month spans starting at the
  Effective Date, each one's due date landing exactly on the day the
  *next* quarter begins — e.g. effective `2026-11-01` gives Q1
  `2026-11-01`–`2027-01-31` due `2027-02-01`. **Deliberately anchored on
  the resident's record's actual stored `Effective Date`, never
  `computeAnnualPlanningWindow`'s projected `targetEffectiveDate`** —
  that function intentionally shows Annual Planning's next cycle up to
  6 weeks early so its own UI can unlock ahead of time, but the record
  itself (and therefore the real calendar quarters) doesn't move until
  someone actually opens that resident's Annual Planning detail screen
  and `rollToNextCycleIfWindowJustOpened` fires. Anchoring Quarterly
  Reporting on that same early-projected date would make whichever
  quarter is genuinely open right now silently disappear for that same
  ~6-week stretch every year, with no way to complete it until the
  roll happens — this bit a first draft of this feature before it
  shipped.
- **No lead time, unlike Annual Planning/Staff Training:** the puzzle
  turns yellow and spinning the *instant* a quarter ends — there's no
  earlier "due soon" warning window the way Annual Planning unlocks 6
  weeks early or Staff Training warns 30 days out. Per quarter/service,
  `activeQuarter` picks the earliest open-and-incomplete quarter to
  drive the button's state; every write is still gated server-side
  (`save-quarterly-reporting-step.js` re-derives the quarters and
  rejects an upload for one that isn't open yet) — unlike Staff
  Training's anytime model, this one really does lock.
- **Drive folder nests two levels inside the existing Annual Planning
  folder**, not a separate link: `AnnualPlanningFolder/{dated cycle
  folder, e.g. 20261101-20271031}/Quarterly Report/`. The dated
  subfolder name reuses `computeFolderName` from `lib/annual-planning.js`
  directly, so it always matches the same folder Annual Planning's own
  Zap already created — `get-quarterly-reporting-upload-config.js`
  hands back both folder names (`cycleFolderName`, `subfolderName`) plus
  the resolved root `parentFolderId`, and the Zap does two Find/Create
  Folder steps before Upload File.
- **Uploads only — no form path.** Since there's no reusable "any form
  template" Zap for this process, filenames here never need to be
  parsed back out of anything (unlike Annual Planning/Staff
  Training's `parseFilename`) — they're built once client-side
  (`buildQuarterlyFilename` in `admin-dashboard/index.html`) purely to
  be human-legible in Drive.
- **New env vars:** `QUARTERLY_REPORTING_DB_ID`,
  `ZAPIER_QUARTERLY_REPORTING_WEBHOOK_URL` (a new Zap — Catch Hook →
  Find/Create Folder (cycle) → Find/Create Folder (Quarterly Report,
  nested) → Upload File).
- **Prior cycle ("catching up" on the outgoing period).** A resident's
  next Annual Planning packet often has to start well before the
  outgoing period's own quarterly reports can be finished — you can't
  report on a quarter/period until it's actually over, so the real-world
  cutover point lands right around when the next cycle's Annual Planning
  early-unlock window is also opening. Since Annual Planning keeps only
  ONE row per Location + Resident + Service (reused across years, not
  one row per year), its `Effective Date` can only represent one cycle's
  position at a time — so once it's rolled forward onto the next cycle,
  Quarterly Reporting also computes a second, **prior** cycle exactly one
  year behind it (`effectiveDateForCycle`/`computeQuarterlyReportingForRecord`
  in `lib/quarterly-reporting.js`) and surfaces it as its own puzzle
  button/detail screen whenever it still has something incomplete. It's
  fully self-resolving: it only appears once at least one report was
  ever actually uploaded against it (so a resident's very first cycle
  never fabricates a false "overdue" prior year), and it disappears on
  its own the moment it's caught up — no manual toggle, no cleanup step.
  Every endpoint that's cycle-aware (`get-quarterly-reporting.js`,
  `get-quarterly-reporting-upload-config.js`) takes a `cycle=current|prior`
  query param and re-validates a requested prior cycle genuinely exists
  server-side rather than trusting the client; `save-quarterly-reporting-step.js`
  doesn't need the flag at all, since a quarter's start date alone (a
  year apart between cycles) is already unambiguous. Also flagged in the
  weekly admin digest (`checkQuarterlyReporting` in
  `lib/admin-digest-check.js`) alongside the current cycle's own line.

#### ISP Outcomes (step 1 of the in-app Quarterly Person-Centered Review)

Groundwork for building the **Quarterly Progress Report** (ASRS-620-04,
Quarterly Person-Centered Review with Satisfaction Survey) in the app
instead of uploading it. Planned flow: when a quarter ends, the sponsor or
liaison app asks the sponsor about the resident's goals (status + a short
progress description, due 10 days after the quarter ends, no signature);
admin then completes the rest of the report on the dashboard, signs it, and
the app files the PDF to the resident's Quarterly Report folder and marks
the slot done. One review per
resident per service.

**What's built so far: the ISP outcomes list.** On a resident's Annual
Planning screen (any service), the **ISP outcomes (quarterly review)** panel
holds one row per row of the form for the current ISP year:

- **Section:** Desired Outcome, Risk (Identified/Potential) or Routine
  Supports (the page 2 checkboxes, with "List other" text for the three
  Other boxes); outcome statement; start and end dates (default to the ISP
  year).
- **Ask the sponsor about this each quarter** (on by default for desired
  outcomes) and **What the sponsor sees**, which can be filled from one of
  the resident's current daily note goals (Text questions; the key is kept
  in Linked Question Key) and then edited. Blank shows the outcome
  statement.
- Edit, reorder (within a section) and remove (unticks Active).
- **Copy last year's outcomes** appears when this ISP year has none and
  last year had some; each row's dates move forward a year.
- **ISP ID#** (the person's ID for "This ISP belongs to … ID#"), saved as
  **ISP ID** on the Resident Annual Planning row.

The ISP year is the Annual Planning record's stored Effective Date (saved
on each row as **ISP Start**), the same anchor Quarterly Reporting's
quarters use, so each year keeps its own list. The panel never rolls the
cycle. `lib/isp-outcomes.js`, `get-isp-outcomes.js`, `save-isp-outcomes.js`
(actions: save, remove, move, copyPrevious, setIspId; every change is
checked against the location, resident, service and ISP year).

**Notion:** **ISP Outcomes** (`ISP_OUTCOMES_DB_ID`, under Longstreet
Dashboard): Outcome Statement (title), Section, Location, Resident
Initials, Service, ISP Start, Start Date, End Date, Risk Type, Routine
Supports (multi-select), Other Routine Support/Medical/Behavioral Detail,
Ask Sponsor, Sponsor Wording, Linked Question Key, Order, Active. Resident
Annual Planning gets **ISP ID** (text).

#### Quarterly Progress (step 2: the sponsor's part)

In the sponsor and liaison apps, a **Quarterly Progress — {resident}**
button appears on Home when a resident's quarter has ended and has goals
marked **Ask the sponsor** on the ISP outcomes panel. The screen shows each
goal in its sponsor wording with three choices (**Achieved** /
**On track** / **Limited or no progress**, each with a one-line meaning) and
a **Describe progress this quarter** box with the dictation mic. **Save &
finish later** keeps answers as they go; **Submit** needs a status and a
description for every goal. No signature. Submitted answers are read-only
on the phone. The button's light: yellow while open, red once the
sponsor's 10 days have passed, green when submitted; it disappears when
the quarter's Quarterly Progress Report is done.

- **Which quarter:** per service, the most recently ended quarter (current
  or prior ISP year) with Ask Sponsor goals whose Quarterly Progress Report
  isn't done, plus an older one the sponsor started and hasn't submitted.
  Older quarters that never got a report are left to admin, so turning this
  on doesn't hand sponsors a pile of overdue requests.
- **Due:** 10 days after the quarter ends (`SPONSOR_DAYS`).
- **Texts** (`check-quarterly-progress`, daily 9:30 AM ET): the home's
  sponsors (routine-notification sponsors, not admins) get "Quarterly
  Progress is open for …" the first day a quarter is open, and a reminder on
  day 7 (`REMINDER_DAY`) if it isn't submitted. Only while the 10 days are
  running; one text per home per kind; recorded as **Opened Text Sent** /
  **Reminder Text Sent** on the review row so a retry never sends twice.
  Dry run: `test-check-quarterly-progress?secret=…&asOf=YYYY-MM-DD`
  (a real send needs `&send=true` by POST).
- **Saved as:** a **Quarterly PC Reviews** row per Location + Resident +
  Service + Quarter (Sponsor Status Not started / In progress / Submitted,
  Sponsor Due, Saved/Submitted By and At, the text dates) and a **Quarterly
  PC Review Answers** row per goal, related to its review, with a copy of the
  goal as asked (Outcome ID, Section, Outcome Statement, Sponsor Prompt,
  dates, Order) and the sponsor's status and description. Submitted By reads
  "Name (Sponsor)", "(Liaison)" or "(Admin)".
- Code: `lib/quarterly-progress.js`, `get-quarterly-progress.js`
  (`?resident=` or `?summary=1`), `save-quarterly-progress.js`,
  `lib/quarterly-progress-texts.js`. Every save re-derives the open quarter
  on the server and refuses a quarter that isn't open or is already
  submitted.

#### Quarterly Person-Centered Review (step 3: admin completes the report)

On the dashboard's Quarterly Reporting screen, each open quarter's
**Quarterly Progress Report** slot has **Complete in app** (or **View in
app** once done) next to the usual upload. It opens the report laid out in
ASRS-620-04's order:

- **Report details:** covers dates, service, provider, ISP start/end from
  Annual Planning; ISP belongs to (the resident's full name from their daily
  note template), ID# (from the ISP outcomes panel) and Revision, editable.
- **Desired outcomes / Essential supports:** one row per ISP outcome for
  that ISP year. Status and status description start as the sponsor's
  answer; admin can change them (the row says "edited" and **see
  original** shows the sponsor's). Rows not asked of the sponsor are
  completed here. **Plan change needed?** (and a description on Yes) is
  admin's.
- **Review questions (page 3)** and the **satisfaction survey (page 4)**:
  Yes/No plus the form's describe box (required when the form's wording
  calls for it); responses from / method; notes; ISP revision dates. If the
  person declined, the survey questions can be left blank.
- **Completed by:** name (defaults to the admin's) and an on-screen
  signature (mouse or finger); dated the day it's finalized.
- **Save progress** (no checks), **Preview PDF**, **Sign & finalize**.
  Finalize lists anything still missing; otherwise it builds the PDF
  (`lib/quarterly-pc-review-pdf.js`, the form's layout with the header and
  "This ISP belongs to" footer on every page), sends it to the resident's
  `{cycle folder}/Quarterly Report` folder through the same Zap as a manual
  upload (`ZAPIER_QUARTERLY_REPORTING_WEBHOOK_URL`), marks the Quarterly
  Progress Report done, and locks the review (Download PDF rebuilds the filed
  copy). It refuses if a report was already uploaded for that quarter, so
  nothing is filed twice; a failed upload leaves the review as a draft.
- **Saved as:** Quarterly PC Reviews gets Report Status (Draft/Finalized),
  Review Data (the admin form, JSON), Admin Saved By/At, Finalized By/At,
  Signature Strokes, PDF Filename. Each Quarterly PC Review Answers row gets
  Final Status, Final Description, Plan Change, Plan Change Description,
  Edited By Admin and an Outcome Snapshot (the row as filed, so later edits
  to the ISP outcomes don't change a filed report). The sponsor's columns are
  never overwritten.
- Code: `lib/quarterly-pc-review.js`, `get-quarterly-pc-review.js`,
  `save-quarterly-pc-review.js` (actions save / preview / finalize /
  download).

### Monthly Checklist (fifth process — per location, not per resident)

One shared 12-item checklist template, one Notion row per Location +
Month (never wiped or reused — every month is its own permanent record,
so full history lives in Notion with no extra archiving step). Unlike
every other process in this app, it's retrospective: it reports on the
month that's happening or just happened, rather than looking ahead to
one that hasn't started yet.

- **Notion:** new "Monthly Checklist" database (`MONTHLY_CHECKLIST_DB_ID`),
  one active row per Location + Period (`YYYY-MM`). See
  `netlify/functions/lib/monthly-checklist.js`'s `ITEMS` array for the
  exact property names/types to create — 2 date properties (`Last Site
  Visit`, `Next Planned Site Visit`), 10 select properties with Yes/No
  options (a select rather than a checkbox specifically so "answered
  No" and "never answered yet" aren't the same blank state — Finalize
  needs to tell those apart), 1 rich_text property (`Improvement
  Notes`), plus the usual `Location` (select), `Period` (rich_text),
  `Active`/`Finalized` (checkbox), `Finalized Date` (date), `Finalized
  By` (rich_text), and a title property (`Record Title`).
- **Template is code-level, not admin-editable.** Same convention as
  Quarterly Reporting/Staff Training's fixed `STEPS` arrays — adding or
  removing one of the 12 items means editing `ITEMS` in
  `lib/monthly-checklist.js` (plus the matching Notion property), not a
  self-service UI. There's only one template shared by every location,
  so a code change already applies everywhere at once.
- **Rolling target period** (`resolveTarget` in
  `lib/monthly-checklist.js`): the mirror image of MAR Review's
  forward-looking `computeMarTarget` (`lib/mar-period.js`) — this looks
  backward instead of forward. Target is the EARLIEST month, from the
  earliest one a location has any record for through the current month,
  that isn't finalized yet — walked month by month (not jumped straight
  from the last *finalized* period) so a month that was started, or even
  never touched at all, but never finalized stays the target instead of
  silently getting stepped over once the calendar rolls past it. Nothing
  on file yet at all means nothing to catch up on, so a brand-new
  location's target is just the current month.
- **No early-unlock window**, unlike Annual Planning/Staff Training — a
  retrospective report on the current month is workable the moment that
  month begins. But finishing early still produces a brief locked state:
  the target stays capped on that same month (now finalized) until the
  calendar actually reaches the next one, since there's nothing to
  advance to yet. The admin dashboard renders that the same way Annual
  Planning renders `isFinalizedForTarget` — locked, read-only, with a
  "next opens \<date\>" banner.
- **Save Progress / Finalize**, same split as MAR Review: Save Progress
  writes whatever's currently entered with no validation; Finalize
  requires all 12 items have a real value (`missingItems` in
  `lib/monthly-checklist.js`) and blocks with a message naming what's
  still missing. Both endpoints re-resolve the target server-side rather
  than trusting a client-supplied period, so a stale screen can't
  accidentally write into the wrong month.
- **"Due" shows the last day of the target month, not the first of the
  next one.** The actual overdue threshold is still the instant the next
  month begins (`dueDate` in `resolveTarget`) — that never changed — but
  what admins are shown for "Due ..." is a separate `dueDisplayDate`
  (`dueDisplayDateForPeriod` in `lib/monthly-checklist.js`), the target
  month's real last calendar day, so October's row reads "Due Oct 31,"
  not "Due Nov 1." The "Finalized — next opens ..." wording (shown after
  finishing early) still uses `dueDate` itself, since that phrasing is
  correctly about the next month's start.
- **Provider app surfacing:** the sponsor's home card shows "Last site
  visit" and "Next planned visit," sourced from `latestSiteVisitDates`
  in `lib/monthly-checklist.js` — the most recent non-blank value for
  each of those two fields across every month on file (not necessarily
  the same row, since a new month's own visit may not have happened yet
  even though its next-planned date was already set). Read-only;
  sponsors never see or edit the rest of the checklist.
- **Checklist history:** since every month is its own Notion row, full
  history is already there to browse directly in Notion — no separate
  archive view was built for it, matching the low priority this was
  given when the feature was scoped.
- **New env var:** `MONTHLY_CHECKLIST_DB_ID`.

#### Monthly Location Checklist (PDF)

The Monthly Checklist tab also downloads a printable **Monthly Location
Checklist** for one or more locations and a month (last, this or next),
all in one PDF, each location starting on its own page
(`admin-location-checklist.js`, `lib/location-checklist.js`,
`lib/location-checklist-pdf.js`). Nothing is saved; it's built from what's
on file each time. Lines are checked off by hand for now (the items may
later move into the Liaison app). It lists, per location:

- Sponsor and DSP/Secondary DSP (ASRS People), the Residential Liaison,
  resident initials, and each resident's plan year, next annual packet due
  date and Q1–Q4 due dates (15 days after each quarter ends, same as the
  Compliance tab). Red edge: overdue in the app; yellow: due or ending this month.
- Sections A–H: liaison oversight (visit, licensing drill at the visit,
  licensing compliance report, one line per weekly call, Q&A, resident
  interviews), resident plans and reports, safety and home, medications
  and health, daily documentation, sponsor and staff, quality and program
  reports (the agency-wide RM/QA report shows on every location for
  awareness), other items.
- Large areas for this month's focus items and "What are we getting
  better at this month?", then sign-off lines.

### Daily Progress Notes (sixth process — per resident, per day, versioned template)

A daily narrative + compliance checklist per resident, entered from the
provider app under a "Daily Progress Notes" button, signed with an
on-screen signature, and rendered to a PDF every morning for Google
Drive. Unlike every other process in this app, its question set isn't a
fixed code-level list — it's versioned, resident-specific Notion data
that admins edit themselves.

- **Notion:** three new databases, all in
  `netlify/functions/lib/daily-progress-notes.js`.
  - **"Daily Progress Note Questions"** (`DAILY_PROGRESS_NOTE_QUESTIONS_DB_ID`)
    — one row per question per version: `Location` (select), `Resident
    Initials` (rich_text), `Resident Full Name` (rich_text), `Times
    Covered` (rich_text — e.g. "12:00 AM - 11:59 PM" for a note covering
    the full day; printed on the PDF, see below), `Times Covered
    Editable` (checkbox — when set, `Times Covered` on this version is
    unused and every note's covered window is entered by whoever's
    filling it in instead; see below), `Effective
    Date`/`Termination Date` (date), `Question Key` (rich_text, e.g.
    `q1`), `Question Text` (rich_text), `Question Type` (select:
    `Text`/`Checklist`/`Exceptional Day`; see Exceptional days below), `Checklist Items` (rich_text, newline-delimited
    — only for `Checklist` questions), `Order` (number), `Active`
    (checkbox — never flipped false; a terminated version's rows stay on
    file, just with a `Termination Date` set).
  - **"Daily Progress Notes"** (`DAILY_PROGRESS_NOTES_DB_ID`) — the
    per-day "cover" row: `Location`, `Resident Initials`, `Resident Full
    Name`, `Times Covered` (copied from the template version in effect
    when the cover is first created, same as `Resident Full Name` — or,
    for a `Times Covered Editable` resident, overwritten on every save
    with whatever the provider entered), `Date`,
    `Template Effective Date` (which version answered this
    day), `Signed By`/`Signed At`, `Signature Strokes` (rich_text,
    JSON-encoded pen-stroke points — see below), `PDF Generated`
    (checkbox), `PDF Drive URL` (url), `Active`.
  - **"Daily Progress Note Answers"** (`DAILY_PROGRESS_NOTE_ANSWERS_DB_ID`)
    — one row per question per day: `Question Key`, plus its own
    snapshotted `Question Text`/`Question Type` (so a historical answer
    stays self-describing even after the template changes again),
    `Answer Text` (rich_text), `Checklist Answers` (rich_text, JSON map
    of item label -> `Yes`/`No`).
- **Exceptional days.** A resident's template can include one
  `Exceptional Day` question. Its text is what an exceptional day is for
  that resident (something they love and look forward to, that excites
  them, not a typical day, something you plan for). On the note the
  provider sees that definition, answers "Was today an exceptional day?"
  and, on Yes, describes the day (dictation works). Stored on the answer
  row as `Checklist Answers` `{"Exceptional day": "Yes"}` and the
  description in `Answer Text`; both are required to sign. Printed on the
  note PDF and listed on the Monthly Location Compliance Report (area M).
  To add it to an existing resident: Manage Question Templates, pick the
  resident, **Start a new version from these questions** on the current
  version, add the question, set the effective date and publish.
- **Versioned template, resolved per-date, not "today's version."**
  `findQuestionsForDate` (`lib/daily-progress-notes.js`) picks the LATEST
  version whose Effective Date is on or before the day in question and
  whose Termination Date (if any) is after it — a half-open
  `[Effective Date, Termination Date)` window. This matters two ways:
  - A resident catching up on a day from before the question set last
    changed must answer the wording that was actually in effect *then*
    (not whatever's active "now") — otherwise a historical note would
    get silently reinterpreted against different questions. So catching
    up on, say, Oct 31 2026 from the real-world date Nov 5 2026 still
    resolves correctly against whichever version actually covered Oct 31,
    even though today's calendar date is well past it.
  - A day that falls **outside every version's window** — before the
    first Effective Date, or on/after the last version's Termination
    Date with no successor published yet — has no valid questions at
    all. Both `save-daily-progress-note.js` and `sign-daily-progress-note.js`
    check for this (`findQuestionsForDate` returning empty) and refuse
    with a clear error rather than silently creating a blank cover row
    for a date with no real questionnaire; the provider app shows this
    proactively as a "no questionnaire published for this date" banner
    instead of a dead blank form.
  - **Off-by-one note on Termination Date's meaning**: the stored value
    is the FIRST day a version no longer applies, not the last day it
    does — so a version meant to run through Oct 31 2026 inclusive needs
    a Termination Date of Nov 1 2026. This is also how auto-succession
    already worked (the old version's Termination Date is set to the
    new version's Effective Date exactly, so there's no gap or overlap).
    Nobody has to think in those terms directly: the admin UI's "Last
    Day This Version Applies" field takes the inclusive last day and
    `save-daily-progress-note-template.js` converts it (`+1 day`) before
    storing; version history displays convert it back
    (`get-daily-progress-note-templates.js`'s `lastValidDate`) for
    display. Only `createVersion`'s own `terminationDate` parameter and
    the raw Notion property use the exclusive form.
- **Self-service admin UI for question versions** (unlike Monthly
  Checklist's code-level `ITEMS`) — admin dashboard's Daily Progress
  Notes tab -> "Manage Question Templates." Publishing a new version
  (`createVersion`/`save-daily-progress-note-template.js`) automatically
  sets the currently-open version's `Termination Date` to the new
  version's `Effective Date`; past days' answers are unaffected since
  they already snapshotted their own question text. A version can also
  be published with its own fixed end date up front (leave "Last Day
  This Version Applies" blank for open-ended, or set it for a template
  whose expiration is already known — e.g. an annual renewal). Chosen
  over a code-level list specifically because this questionnaire changes
  routinely and needs an audit trail an admin can manage without a
  deploy.
- **No-skip-days enforcement, with a picker among what's actually open**:
  `findOutstandingDays` (`lib/daily-progress-notes.js`) returns every
  unsigned day, oldest first, from the earliest one on file through
  today — not just a single locked target. Most days that's one day
  (typically "yesterday," since a sponsor usually enters notes the
  following morning once the day is actually over), but if someone's
  fallen behind, the provider app shows a date picker across every
  outstanding day and lets them work in whatever order they want (e.g.
  sign today's note first, then circle back to one from last week).
  `resolveTarget` still exists and returns just the oldest one — it's
  what a client defaults to when it doesn't ask for a specific date.
  What actually enforces "can't skip a day" is server-side, not the
  picker: `save-daily-progress-note.js` and `sign-daily-progress-note.js`
  both re-derive the outstanding set themselves and refuse any
  client-supplied date that isn't in it — an already-signed day, or
  anything past today, is never accepted regardless of what a request
  claims.
- **Rollout / a resident's very first entry**: the no-skip-days walk
  above only ever starts from the earliest cover already on file — for
  a resident with *no* covers yet at all (a brand-new rollout, even one
  whose questionnaire's Effective Date is many months in the past), that
  would otherwise force literally today as the only option, which
  doesn't fit "notes are usually entered the following morning."
  `resolveDayOptions` (`lib/daily-progress-notes.js`) detects this case
  (`isFirstEntry`) and instead allows ANY date within
  `[earliest Effective Date across every version ever published,
  today]` for that one first entry — `initialDateMin`/`initialDateMax`
  in `get-daily-progress-note.js`'s response, rendered as a native
  `<input type="date" min=... max=...>` in the provider app rather than
  the ordinary outstanding-days `<select>`. The moment that first save
  actually happens, a cover exists and every subsequent call falls into
  the ordinary regime above, building forward day-by-day from whichever
  date was chosen — nothing before it is ever retroactively required.
  `save-daily-progress-note.js` and `sign-daily-progress-note.js` validate
  a client-supplied date against whichever regime actually applies
  (`resolveDayOptions`'s `isFirstEntry` flag), never trusting it outright
  either way.
- **Save Progress / Sign & Submit**: Save Progress writes whatever's
  entered with no validation (`saveAnswers`); signing
  (`sign-daily-progress-note.js`) requires every question answered
  (`missingQuestions` — every Text question non-blank, every Checklist
  question's every item Yes/No) plus a non-empty signature, and blocks
  with a message naming what's missing.
- **Signature is captured as vector pen strokes, not an image**
  (`Signature Strokes`, a JSON array of point arrays from the provider
  app's canvas signature pad) — chosen because this app's Google Drive
  integration is write-only via Zapier, with no way to read an uploaded
  image back out. The nightly PDF job replays the strokes as vector line
  drawing directly into the PDF. A real signature's point data
  comfortably exceeds Notion's 2000-character-per-rich_text-block limit,
  so it's split across multiple blocks via `chunkRichText`
  (`lib/daily-progress-notes.js`) — Notion concatenates them back into
  one string on read with no special handling needed. The same helper
  covers `Answer Text`/`Checklist Answers` too, in case a long dictated
  paragraph ever hits the same ceiling. Captured points are also rounded
  to whole pixels and thinned (skipping ones closer than 2px together)
  to keep the stored size reasonable in the first place.
- **Dictation**: each Text question has an optional mic button using the
  browser's built-in Web Speech API (`SpeechRecognition`) — no new
  backend service. Support is solid on Chrome/Android; iOS Safari's
  support is spottier, so the mic button is simply omitted when
  `SpeechRecognition` isn't available rather than showing a broken one.
- **Times Covered**: an admin-managed, per-resident free-text field
  (e.g. "12:00 AM - 11:59 PM" for a note covering the whole day, or a
  narrower window for a resident whose note doesn't) set on the "Manage
  Question Templates" form alongside the questions themselves, defaults
  to "12:00 AM - 11:59 PM" for a new version. Follows the same
  copy-once-at-cover-creation pattern as `Resident Full Name`
  (`saveAnswers`) rather than being re-derived on every save, and prints
  on the generated PDF directly under the Date line — some licensing
  agencies require the covered time window to appear on the document
  itself.
  - **Times Covered Editable** — for a resident supported by more than
    one caregiver in a day, the covered window isn't fixed at all: it
    changes note to note and person to person, so a single admin-set
    value can't represent it. Checking "Provider enters times covered on
    each note instead" on that resident's template version (the `Times
    Covered` text field then hides, and is stored blank) switches the
    provider app from showing nothing to showing a required "Times
    Covered by This Note" field above the questions — pre-filled from
    whatever's already saved for that day, if anything. Unlike the fixed
    case, this value is NOT copied once and left alone: `saveAnswers`
    overwrites the cover's `Times Covered` on every save (same treatment
    as `Entered By`), since a different caregiver entering a later note
    for the same day needs their own window to stick, not the first
    caregiver's. `sign-daily-progress-note.js` blocks signing with
    `Still needs: Times Covered` in the missing-questions message if
    it's still blank at sign time, reusing the cover
    `resolveDayOptions`'s day walk already fetched rather than querying
    Notion again. The PDF and every other Times Covered consumer read
    straight from the cover's stored value regardless of which mode
    produced it, so nothing downstream needed to change.
- **Entered By vs Signed By**: every save (`saveAnswers`) stamps the
  cover's `Entered By` with whoever most recently saved (overwritten on
  each save, same "Last Updated By" convention MAR Review uses) —
  distinct from `Signed By`, which is stamped once, at sign time. In
  practice they're usually the same person for this workflow, but
  they're tracked separately so the two can be told apart if that ever
  changes, and the PDF prints both lines.
- **Nightly PDF generation**
  (`netlify/functions/generate-daily-progress-note-pdfs.js`, scheduled
  daily at 9:30am US/Eastern): finds every signed cover with `PDF
  Generated` still false, renders a PDF via `pdf-lib`
  (`lib/daily-progress-note-pdf.js`) containing the resident's name,
  location, "DailyProgressNote," the note's date, the Times Covered
  window, every question and answer, who entered it, who signed it
  (without a signed-at timestamp — the PDF prints the signer's name only,
  not `Signed At`, which is still stored on the cover row and used by the
  oversight dashboard and the failure alert below), and the replayed
  signature, then uploads it to Google Drive through the same Zapier
  Catch Hook ->
  Find/Create Folder -> Upload File pattern every other document upload
  in this app already uses (see "Setting up event attachments" below
  for the general pattern). `PDF Generated` is only flipped true after a
  successful upload, so a failed upload retries the next night rather
  than getting silently skipped. The PDF also carries the ASRS logo,
  top-right of the first page — embedded as a base64 JPEG in
  `lib/arch-support-logo.js` rather than shipped as a separate asset
  file, since Netlify's function bundler doesn't include arbitrary
  static files by default. Header lines wrap narrower than the full page
  width specifically so a long resident name or location can't run text
  underneath the logo.
- **PDF upload failure alert** (`lib/daily-progress-note-pdf-alert.js`,
  run at the tail of the same nightly function — both on a successful
  generation run and on the early-return path when
  `ZAPIER_DAILY_PROGRESS_NOTE_WEBHOOK_URL` isn't configured at all,
  since that's the single most likely cause of every note getting
  stuck): texts admins (never sponsors — filtered to `role === 'admin'`,
  same as `window-opened-alert-check.js`) when a signed note's PDF has
  failed to upload for 2+ nights running (`STALE_DAYS` in that file) —
  long enough that it's a real, persistent problem (a broken Zap
  connection, an unset webhook env var) rather than a note that simply
  hasn't had its first nightly attempt yet. Grouped one message per
  location, and — like `mar-alert-check.js`'s medication alerts — fires
  every night the failure persists rather than just once, since there's
  no separate "already alerted" state to track and clear once it's
  fixed. Wrapped in its own try/catch at the call site so a transient
  failure in the alert check itself can never mask or discard an
  otherwise-successful night's actual PDF-generation results. Dry-run
  test endpoint: `test-check-daily-progress-note-pdf-failures.js`
  (same `NOTIFICATION_TEST_SECRET`-gated, POST-required-for-a-real-send,
  `&asOf=` convention as every other `test-check-*.js` in this app).
- **New env vars:** `DAILY_PROGRESS_NOTE_QUESTIONS_DB_ID`,
  `DAILY_PROGRESS_NOTES_DB_ID`, `DAILY_PROGRESS_NOTE_ANSWERS_DB_ID`,
  `ZAPIER_DAILY_PROGRESS_NOTE_WEBHOOK_URL`.
- **New dependency:** `pdf-lib` (pure JS, no native deps — this was the
  first feature in this project to need any npm dependency at all; see
  `package.json`).

#### Setting up the Daily Progress Notes PDF upload (Zapier)

Same underlying pattern as event attachments (Catch Hook -> upload to
Drive), but triggered by the nightly scheduled function instead of the
browser, and landing several folders deep instead of at a single flat
location — one folder per resident, one subfolder per month — so the
Zap needs a folder-resolution chain in front of the actual upload
rather than a single Upload File step:

1. New Zap: trigger = Webhooks by Zapier -> Catch Hook. Copy the
   webhook URL into `ZAPIER_DAILY_PROGRESS_NOTE_WEBHOOK_URL` in
   Netlify. The webhook's incoming fields: `file` (the PDF),
   `filename` (already built as
   `DailyProgressNote_Location_ResidentInitials_YYYY-MM-DD.pdf`),
   `location`, `residentInitials`, `residentFullName` (Drive's
   resident folders are named by full name, not initials), `date`
   (`YYYY-MM-DD`), and `yearMonth` (`YYYY-MM`, pre-sliced from `date`
   so the Zap doesn't need its own Formatter step just to name that
   month's subfolder).
2. Google Drive -> Find a Folder, title = the webhook's `location`,
   inside your facilities root folder. Find-only, no auto-create —
   these are real, manually-maintained facility folders, and
   auto-creating one on a typo'd/missing Location would silently
   scatter notes into a new folder instead of surfacing the mismatch.
3. Google Drive -> Find a Folder, title `Residents`, inside the folder
   from step 2. Find-only, same reasoning.
4. Google Drive -> Find a Folder, title = the webhook's
   `residentFullName`, inside the folder from step 3. Find-only.
5. Google Drive -> Find a Folder, title `Daily Progress Notes`, inside
   the folder from step 4. This one *does* get "create if it doesn't
   exist" — every resident eventually needs one, and there's no
   pre-existing thing to typo-match against the way there is for a
   facility or resident.
6. Google Drive -> Find a Folder, title = the webhook's `yearMonth`,
   inside the folder from step 5. Also create-if-missing — a fresh
   folder is expected every new month, by design.
7. Google Drive -> Upload File, folder = the folder from step 6, file
   = the webhook's `file`, filename = the webhook's `filename`.
8. Publish the Zap. The function marks `PDF Generated` true right
   after a successful upload — it does not wait on or record whatever
   the Zap does after that (a "respond immediately" Catch Hook returns
   before the Drive steps even run), so `PDF Drive URL` is left blank
   unless you build a synchronous Zap that hands one back.

#### Setting up the Medication Administration Report upload (Zapier)

Same pattern again, one folder shallower than Daily Progress Notes —
every report (scheduled or on-demand) is one file, landing flat in a
single per-resident folder with no month/date subfolder, since the
report's own date range is already baked into its filename:

1. New Zap: trigger = Webhooks by Zapier -> Catch Hook. Copy the
   webhook URL into `ZAPIER_MEDICATION_REPORT_WEBHOOK_URL` in Netlify.
   Incoming fields: `file` (the PDF), `filename` (already built —
   `YYYY-MM_MedicationReport_Location_ResidentInitials.pdf` for the
   automatic monthly report, or
   `Adhoc_MedicationReport_Location_ResidentInitials_StartDate_to_EndDate.pdf`
   for an on-demand one), `location`, `residentInitials`,
   `residentFullName`, and `yearMonth` (`YYYY-MM` — the month the
   report's range falls in, even for a partial/ad hoc one).
2. Google Drive -> Find a Folder, title = the webhook's `location`,
   inside your facilities root folder. Find-only, same reasoning as the
   Daily Progress Notes Zap — don't silently scatter a report into a
   new folder over a typo'd Location.
3. Google Drive -> Find a Folder, title `Residents`, inside the folder
   from step 2. Find-only.
4. Google Drive -> Find a Folder, title = the webhook's
   `residentFullName`, inside the folder from step 3. Find-only.
5. Google Drive -> Find a Folder, title `Medication Administration
   Records`, inside the folder from step 4 — a sibling of that
   resident's `Daily Progress Notes` folder. Create-if-missing. No
   further subfolder — every month's (and every ad hoc) report for this
   resident lands directly in this one folder; the year-month PREFIX on
   the scheduled report's own filename is what keeps them sorted
   chronologically within it.
6. Google Drive -> Upload File, folder = the folder from step 5, file =
   the webhook's `file`, filename = the webhook's `filename`.
7. Publish the Zap.

### Sponsor Intake (seventh process — prospective sponsors, no login)

**Now also DSP intake.** The same system runs a second checklist for
DSPs and Secondary DSPs. Each intake has a **Process** (`Sponsor` or
`DSP`, blank = Sponsor) on its Sponsor Intakes row, chosen under "Intake
for" when it's started on the dashboard's **Intake** tab. The DSP
checklist lives in its own Notion databases, **DSP Intake Stages** and
**DSP Intake Steps** (`DSP_INTAKE_STAGES_DB_ID` / `DSP_INTAKE_STEPS_DB_ID`
in `lib/ids.js`), with exactly the same columns as Intake Stages / Intake
Steps below; it started from "DSP Intake Checklist 1.2". `PROCESSES` in
`lib/sponsor-intake.js` maps each process to its databases and wording:
every handler loads the intake first and then `loadChecklist({ process })`.
Emails, the status and upload pages and printed sheets say "DSP Intake"
and "candidate" for a DSP intake; Drive folders are `{Name} (DSP)` under
the same root. Everything below about sponsors applies to DSP candidates
too ("Sponsor Upload/Form" steps are the candidate's).

A one-time, stage-by-stage checklist for a **prospective** sponsor. It
started as 9 stages and 77 items from "Sponsor Intake Process – Master
3.2", and **the checklist itself lives in Notion** (see "Editing the
checklist" below), so it can change without a deploy. Unlike every other process here it has no
location, no resident and no cycle, and **the sponsor never logs in**.
They only ever see:

1. **Request emails.** An admin ticks sponsor items on the intake page
   and clicks **Send request**. That button is the only thing that ever
   emails a sponsor. Each item in the email has its own button, which
   opens either a single-item upload page (`/intake/upload.html`) or that
   item's JotForm.
2. **A read-only status page** (`/intake/?t=<token>`) behind a private
   48-character token. It's linked at the bottom of every email and shows
   stage progress, "Waiting on you" items with their buttons, "ASRS is
   working on", upcoming scheduled meetings, and each stage's
   sponsor-visible items. `sponsorStatus` builds it from an allowlist:
   only sponsor items and steps marked `visible: true` are named. Admin
   notes, filenames and everything on the admin side of the Background
   stage never appear there.

**Item lifecycle.** Sponsor items go Requested → Received → Complete
(Accept), or Received → Returned with a reason. The reason shows on the
status page and in the next request email, and the item stays Returned
until the sponsor resubmits. An admin can mark **any** step **Not
Applicable** with a required reason. It's greyed out, counts as done for
stage progress, and the reason shows on the sponsor's status page. It's
the one admin-entered note a sponsor ever sees. Reopen undoes it. Events go Scheduled (date and optional time)
→ Complete. Admin documents and trainings go straight to Complete, by
upload or by date. Any item can be reopened. Rows are created lazily, one
per intake and step, the same way Staff Training works. A stage is
complete when every item in it is Complete, and the current stage is the
first one that isn't.

**Checklist cleanups agreed during design:** 1.7/1.8 dropped (insurance
is collected at 4.14/4.15). The unnumbered Assessment steps are now
2.3a/2.4a. 7.8 moved to Forms & Review as 4.16. The ten signature forms
are one **Sponsor Agreements packet** (4.1). 2.8–2.10 (care-at-home
letters) are sponsor uploads.

#### Editing the checklist (Notion, no deploy)

Two databases under **Longstreet Dashboard** define the checklist.
`loadChecklist` in `lib/sponsor-intake.js` reads them, caching for 30
seconds on sponsor-facing pages. Admin pages always read fresh, so an edit
shows on the next reload.

- **Intake Stages**: Name, Number (the order), Sponsor Note (what the
  sponsor sees under "ASRS is working on"), and Active. Stage counts
  everywhere ("Stage 2 of 9", the progress bars) follow this list.
  Unchecking Active on a stage also retires its steps.
- **Intake Steps**: one row per step, with these fields:
  - **Label**: the step's name.
  - **Key**: e.g. `2.3`, `2.3a`, or `2.A1` for an admin-only step.
  - **Stage**: the stage's Number.
  - **Order**: sort order within the stage. Values are 10, 20, 30… so
    there's room to insert.
  - **Type**: Sponsor Upload, Sponsor Form, Meeting / Event, ASRS
    Document, or Training.
  - **Admin Only**: the step never appears on the sponsor's status page.
    In the master list these are the unnumbered "999" rows, keyed `3.A1`,
    `4.A2`, and so on. A Sponsor Upload/Form step can't be admin only.
  - **Instructions**: guidance for ASRS staff. It shows on the admin page
    and on printed sheets, never to the sponsor.
  - **Licensing** and **Certificate** (training only).
  - **Form Link**: a Sponsor Form's JotForm URL. If it's blank, the
    sponsor gets an upload link instead. On an **ASRS Document** step,
    it's a form someone else fills in for ASRS (the Reference Check:
    2.2a, 2.2b and 2.2c, one per required reference). On the admin page,
    enter the reference's name and email and click **Email form**
    (`sponsor-intake-send-reference`). The reference gets an email with
    the form link, carrying the tracking field and the applicant's name
    and never the sponsor's status link. The step then shows **Emailed**,
    with who it went to (stored in the Items row's Sent To), and the
    sponsor's status page shows it as "In progress". **Copy form link** and
    **Open form** are there too, for filling it in on a call. When the
    form is submitted, the PDF files itself and the step is marked
    **Complete** rather than Received. Reference letters the sponsor has
    on hand are a separate sponsor upload (1.9).
  - **Blank Form Link**: Sponsor Upload only. A blank PDF the sponsor
    downloads, fills in, signs and uploads. It's shown as "Download the
    blank form" in the email, on the upload page and on the status page.
    It's used for forms that contain an SSN (the W-9 and the background
    check disclosures), so SSNs never sit in JotForm. The disclosure
    template is served from `public/intake/forms/`.
  - **Includes** and **Agenda**: one line each.
  - **Active**.

Rules:
- **Never change a step's Key once any sponsor has progress on it.**
  Progress rows are keyed by it. Rename the Label instead. A retired
  step's progress rows stay in Notion but are ignored.
- A row the app can't use is skipped and listed in a yellow "Checklist
  rows in Notion that need fixing" box on the Sponsor Intake tab. For
  example: a missing Key or Type, a duplicate Key, a Key that isn't like
  `2.3`, or a Stage number with no active stage. A bad row never breaks
  the sponsor's pages.
- Moving a step to another stage changes where *future* uploads are
  filed. Earlier files stay where they are.

**Who can use it:** any admin-dashboard session, narrowed to
`SPONSOR_INTAKE_ADMIN_EMAILS` if that's set, because intake folders hold
background check results.

#### Text message consent (double opt-in)

Both intake checklists have an admin-only **Text message consent** step
(`1.A1`, Type **Text Message Consent**). The person first agrees to texts
on their application (a "Text message consent" checkbox on the DSP and
Sponsor Application JotForms); an admin then clicks **Send opt-in text**
(`sponsor-intake-send-optin.js`, only when clicked), which texts the
intake's phone number asking them to reply START, and marks the step
Requested. `sms-inbound` records the reply on every intake with that
number (`recordSmsReply`): START → Complete (dated), STOP → Returned
("Replied STOP"). **Mark complete** covers consent given another way.
When the person is linked to the intake on Staff Training
(`staff-training-intake.js`), their ASRS People row becomes Opted In
(SMS Consent Date = the START date) or Opted Out, unless it already says
Opted In or Opted Out, and a missing Phone Number is filled in from the
intake.

#### Resident intake (third process)

`PROCESSES.Resident` in `lib/sponsor-intake.js`: residents applying for
placement, from the ASRS Resident Intake File 2.0. Its checklist is
**Resident Intake Stages** / **Resident Intake Steps** in Notion
(`RESIDENT_INTAKE_STAGES_DB_ID` / `RESIDENT_INTAKE_STEPS_DB_ID`, same
columns as the others; the "ASRS Sponsor Portal" integration needs a
connection to both), four stages: Application & Referral, Interview &
Acceptance, Admission & Planning, Medical. Everything is an upload except
**1.1 ASRS Program Application**, a JotForm (263141045142040) emailed from
Send request; a paper copy returned by hand goes in with Upload on their
behalf. The application's ASRS-only page (received, interview,
pre-placement visit, preliminary assessment, decision) is the admin-only
step 2.A1. Requests go to the intake's email, which for a resident is
whoever completes it (the applicant, their guardian/AR, or the referring
worker). Drive: `{intake root}/{Name} (Resident)/{n Stage}`. The
dashboard calls the person "applicant".

#### Printing (binder sheets)

`/admin-dashboard/print.html` renders a letter-size sheet and opens the
browser's print dialog, where "Save as PDF" produces the file. There are
three ways in:
- **Print progress sheet** on an intake: the current status, dates and
  initials. Admin-only steps are marked ADMIN, N/A rows are greyed with
  their reason, and each stage ends with its meetings and agendas.
- **Print blank checklist** on an intake: the same layout with every
  row empty, for handwriting.
- **Print all active intakes** on the Sponsor Intake tab: every
  unfinished intake, each starting on a new page.

Every sheet ends with a signature block (completed by, reviewed by,
sponsor acknowledgment). The logo is `public/intake/logo.jpg`. If that
file is missing, the header simply leaves it out.

#### Notion: two new databases

Both already exist under **Longstreet Dashboard** in Notion, alongside
Sponsors. Their Data Source IDs are in the env vars below. For reference,
these are the schemas the app expects:

**Sponsor Intakes** (`SPONSOR_INTAKES_DB_ID`), one row per sponsor:

| Property | Type |
|---|---|
| Sponsor Name | Title |
| Email | Email |
| Phone | Phone |
| Status Token | Text |
| Started Date | Date |
| Last Request Sent | Date |
| Created By | Text |
| Active | Checkbox (uncheck to hide an intake and disable its status link) |

**Sponsor Intake Items** (`SPONSOR_INTAKE_ITEMS_DB_ID`), one row per
intake and step, created as needed:

| Property | Type |
|---|---|
| Record Title | Title |
| Intake ID | Text |
| Step Key | Text (e.g. `1.3`, `2.3a`) |
| Status | Select: Requested, Received, Returned, Scheduled, Complete, Not Applicable |
| Event Date | Date (with time for meetings) |
| Requested Date | Date |
| Received Date | Date |
| Completed Date | Date |
| Filename | Text |
| Return Reason | Text |
| Not Applicable Reason | Text (required for Not Applicable; shown to the sponsor) |
| Notes | Text |
| Sent To | Text (reference checks: `Name <email>` the form was emailed to) |
| Last Updated By | Text |

#### Environment variables

The four database IDs and the Drive root folder are in `lib/ids.js` (see
the 4KB note), not Netlify: `SPONSOR_INTAKES_DB_ID`,
`SPONSOR_INTAKE_STAGES_DB_ID` (Intake Stages), `SPONSOR_INTAKE_STEPS_DB_ID`
(Intake Steps, Master 3.3), `SPONSOR_INTAKE_ITEMS_DB_ID` and
`SPONSOR_INTAKE_ROOT_FOLDER_ID` (the Drive folder that holds every
sponsor's intake folder). A Netlify variable of the same name still
overrides them.

| Variable | Value |
|---|---|
| `ZAPIER_SPONSOR_INTAKE_WEBHOOK_URL` | Catch Hook URL of the "Sponsor Intake Uploads" Zap (below) |
| `EMAILJS_INTAKE_TEMPLATE_ID` | The intake EmailJS template (below) |
| `SPONSOR_INTAKE_REPLY_TO` | Address sponsor and reference replies should go to |
| `SPONSOR_INTAKE_NOTIFY_EMAILS` | Optional. Comma-separated addresses emailed whenever a sponsor submits something or a reference form comes back |
| `SPONSOR_INTAKE_ADMIN_EMAILS` | Optional. Comma-separated. Limits the Sponsor Intake tab to these admins |
| `SPONSOR_INTAKE_BASE_URL` | Optional. Forces the site URL used in email links and the email logo. Unset, links follow the site that handled the request, so a deploy preview's test emails open the preview |
| `SPONSOR_INTAKE_TIME_ZONE` | Optional. Defaults to `America/New_York` |

Netlify only reads these at build time. After adding or changing one,
redeploy (Deploys → Trigger deploy, or **Retry deploy** on a deploy
preview), or the functions keep running with the old values.

JotForm links are set per step in the **Form Link** column of Intake
Steps, not here. A Sponsor Form step with no link still works: the
sponsor gets an upload link instead, and the admin page flags it. The Zapier-facing endpoints reuse
`ANNUAL_PLANNING_FORM_WEBHOOK_SECRET`, like Staff Training does.

#### Drive layout

`{root}/{Sponsor Name}/{n Stage}/{step} {label} - {Sponsor Name} - {date}.{ext}`,
e.g. `Maria Lopez/1 Application/1.3 Photo ID - Maria Lopez - 2026-09-24 (1 of 2).jpg`.
Every folder is Find-or-Create by name in the Zaps, so nothing has to be
set up per sponsor.

#### Zap 1: Sponsor Intake Uploads (direct uploads, sponsor and admin)

Built as a Zapier durable workflow, **ASRS Sponsor Intake Uploads**
(private, in the Zapier account that owns the Google Drive connection).
Its source is kept in `zapier/sponsor-intake-uploads.workflow.ts`; the
live copy is edited in Zapier. Its Catch Hook URL is
`ZAPIER_SPONSOR_INTAKE_WEBHOOK_URL`.

The browser never gets a Drive folder ID, unlike the admin-only upload
flows. Instead, `sponsor-intake-upload-ticket` gives it a 2-hour
encrypted **ticket** naming the intake and step, and the workflow trades
that ticket for the real destination. A leaked webhook URL alone can't
write anywhere, and no secret is stored in Zapier: a valid ticket is
what `sponsor-intake-resolve-upload` checks.

1. **Catch Hook** receives `file`, `ticket`, `part`, `total`, `ext`, and
   `site` (the page's origin, so a deploy preview resolves against
   itself; only `asrs-sponsor-app.netlify.app` and its previews are
   accepted).
2. **Webhooks POST** `{site}/.netlify/functions/sponsor-intake-resolve-upload`
   with `{ ticket, part, total, ext }`. It returns `rootFolderId`,
   `sponsorFolderName`, `stageFolderName` and `filename`. (The workflow
   sandbox can't reach outside hosts directly, hence Webhooks by Zapier.)
3. **Google Drive: Find a Folder**, else **Create Folder**, named
   `sponsorFolderName` inside `rootFolderId`; then the same for
   `stageFolderName` inside it. For a multi-file upload, parts 2+ wait a
   little so part 1 creates any missing folders first.
4. **Google Drive: Upload File** into the stage folder, named `filename`.

The browser then calls `sponsor-intake-upload-complete` with the same
ticket. That marks a sponsor upload Received (and emails
`SPONSOR_INTAKE_NOTIFY_EMAILS`) or an admin upload Complete.

#### Zap 2: Sponsor Intake Forms (one workflow per JotForm)

Zapier durable workflows named **ASRS Sponsor Intake Forms - {form}**,
one per intake form because a workflow has a single trigger. They share
the source in `zapier/sponsor-intake-forms.workflow.ts`.

Every intake form link is opened with a prefilled hidden field
`app_filename` = `Intake_{intakeId}_{step}_{sig}` (e.g.
`Intake_39fff13f…_1-4_ef1f1936a56ef4fc`). `sig` is an HMAC of the intake
and step (`formSignature` in `lib/sponsor-intake.js`), so the value
proves the app made the link: the endpoints accept a signed value
without the shared secret, and nobody can edit a link to report a
different sponsor or step. For **each** intake JotForm:

- Add a **hidden field** whose unique name is `app_filename`.
- Turn on the form's native **Google Drive** integration, saving the
  submission PDF into the staging folder **Completed Jotforms**
  (`13Lwic9c_nljgkk3TtU_g6oQ_Ig6gotns`), with the integration's **File
  Name** set to the `app_filename` field so the PDF carries the tracking
  value.
- Create a copy of the workflow with that form as its trigger.

Live copies (all private, in the account that owns the Drive connection):

| Workflow | Form | Step |
|---|---|---|
| Reference Check | 262776339597073 | 2.2a–c |
| Room & Board Rate Sheet | 262776584421061 | 4.A5 |
| Sponsor Application | 262776986838079 | 1.2 |
| Monthly Budget | 261867275422059 | 1.4 |
| Direct Deposit | 262776474165064 | 4.1 |
| Statement of Understanding | 262777101527054 | 4.A6 |
| DSP Application | 262996596719078 | DSP 1.3 |
| DSP Confidentiality Agreement | 262996687594080 | DSP 2.4 |
| ASRS Program Application (residents) | 263141045142040 | Resident 1.1 |

The hidden `app_filename` field must be a plain Short Text field: a
Unique ID field can't be prefilled and always submits its own number.

Each workflow:

1. **JotForm: New Submission** for its form. Submissions without a
   tracking value (not sent from the app) are skipped.
2. **Webhooks POST** `/sponsor-intake-resolve-upload` with `{ filename }`
   (the tracking value), trying production first and then the deploy
   preview.
3. Waits 20 seconds, then finds the PDF in the staging folder by the
   tracking value in its name, or by submission ID for a form still on
   JotForm's default naming. The lookup retries while it's missing.
4. **Find/Create** the sponsor folder, then the stage folder (as Zap 1),
   **Move** the PDF there and **rename** it to step 2's `filename`.
5. **Webhooks POST** `/sponsor-intake-form-submitted` with `{ filename }`.
   This marks the item Received (Complete for an ASRS step such as a
   reference check). It runs even if the PDF never appeared, so a
   submission is never lost.

#### EmailJS template

Create a new template (separate from the digest's). Set **To** to
`{{to_email}}`, **Subject** to `{{subject}}`, **Reply To** to
`{{reply_to}}`, and set the **Content**, in the HTML/code editor, to
exactly `{{{message}}}`. The triple braces pass the branded HTML
through unescaped. `lib/sponsor-intake-email.js` builds the whole
layout: header, one button per item, any return reasons, and the
status-page link in the footer. Put its ID in `EMAILJS_INTAKE_TEMPLATE_ID`.

### Medical Appointments (eighth process — per resident, append-only log)

A **Medical** tab on the admin dashboard. One button per resident (same
resident list as Annual Planning — anyone with a medication on file),
each with a red/yellow/green dot for their four **annual** appointment
types. Tapping a resident opens their screen:

- **Log an Appointment:** pick the appointment date and type first —
  the file picker stays disabled until both are chosen, and a future
  date is refused (in the browser and again server-side) — then upload
  the document. The document goes straight from the browser to Drive
  via Zapier, and only after that succeeds is the appointment saved to
  Notion, so every appointment on file has a document behind it.
  Logging the same type on the same date twice asks for confirmation
  first.
- **Last Appointment by Type:** the most recent appointment of every
  type that has any history (types never used for this resident aren't
  shown), with older ones of that type tucked under "N earlier
  appointments." The four annual types always come first and carry
  their own dot and next-due date.
- **18 appointment types** (`APPOINTMENT_TYPES` in
  `lib/medical-appointments.js`): Physical, Dental, Labwork, TB Test,
  Psychiatric, Endocrinologist, Nephrologist, Physical Medicine,
  Urologist, Gastrointestinal, Emergency, Flu Shot, Covid Shot,
  Cardiologist, Oncologist, Orthopedic, Pain Management, Check-up. Add
  one there (and as a select option in Notion) to extend the list.

**Compliance rule** (`computeMedicalCompliance`): Physical, Dental,
Labwork and TB Test (`COMPLIANCE_TYPE_KEYS`) are each due 12 months
after the most recent one on file. Yellow 30 days before that
(`DUE_SOON_DAYS`), red once it passes — and also red when that type has
**no appointment on file at all**, since there's nothing showing it was
ever done. A resident's overall dot is the worst of the four. Every
other type is history only and never affects the dot.

**Append-only, not row-per-type** — unlike Staff Training (one row per
item, overwritten on renewal), every appointment is its own row, so a
resident's medical history is kept. The admin dashboard itself never
edits or deletes a row; to correct a mistake there, uncheck `Active` on
that row in Notion and it disappears from the app. The provider app's
sponsor-facing Medical screen (below) is the one exception: a sponsor
can edit their own logged appointment's date, status and "I have notes"
flag in place — rescheduling isn't new history, it's correcting a plan
that hasn't happened yet.

**No per-resident folder link to set up.** Unlike Annual Planning and
Staff Training, the Zap finds the resident's Drive folder by name, the
same chain the Medication Administration Report uses. That needs the
resident's **full name**, which (as for the Medication Report and Daily
Progress Note PDFs) comes from their Daily Progress Notes template. A
resident with no template on file gets a warning on their screen and
uploads are refused until a full name is added there — better than
sending a document the Zap can't place.

**Notion setup** — the **Resident Medical Appointments** database
(Data Source ID `389478b3-1169-4b1d-8dcb-abb37e621173`, in
`lib/ids.js`). Like every database here, it needs your
integration connected to it ("..." -> Connections). Properties
(this app never creates schema, only rows):

| Property | Type |
|---|---|
| `Record Title` | Title |
| `Location` | Select (same options as your other databases) |
| `Resident Initials` | Text |
| `Appointment Type` | Select — the 18 labels above, spelled exactly as listed |
| `Appointment Date` | Date |
| `Filename` | Text |
| `Logged By` | Text |
| `Logged Date` | Date |
| `Active` | Checkbox |
| `Status` | Select — `Planned`, `Completed`, `Cancelled` |
| `Has Notes` | Checkbox |

`Status` and `Has Notes` were added after the database already held a
long history of admin-logged-with-document rows — `appointmentFromPage`
in `lib/medical-appointments.js` treats a blank `Status` as `Completed`,
since every pre-existing row represents something that already
happened. `computeMedicalCompliance` only counts `Completed` rows toward
a due date, so logging a Physical `Planned` for next month doesn't reset
this month's overdue one.

**Upload workflow** (`ZAPIER_MEDICAL_APPOINTMENT_WEBHOOK_URL`) — a
Zapier code workflow, "ASRS Medical Appointment Uploads"
(`zapier/medical-appointment-uploads.workflow.ts`; editor:
https://zapier.com/workflow/01a137f5-10f2-7158-bdd8-cdf87cb41462), built
the same way as the Sponsor Intake uploads one rather than a click-built
Zap. Its Catch Hook URL is what goes in
`ZAPIER_MEDICAL_APPOINTMENT_WEBHOOK_URL`:

- The browser sends only `file`, `ticket` and `site` to its Catch Hook.
  `get-medical-appointment-upload-config.js` issues the ticket: an
  encrypted, 2-hour pass naming the location, the resident's full name
  and the final filename. The workflow trades it at
  `medical-appointment-resolve-upload.js` for where the file goes, so a
  leaked webhook URL alone can't write into a resident's folder, and the
  resident's name never travels through the webhook payload. Posts from
  any site other than `asrs-sponsor-app.netlify.app` (or one of its
  deploy previews) are skipped.
- Folder path: `Facility Reporting` (`FACILITY_REPORTING_ROOT_FOLDER_ID` in `lib/ids.js`)
  -> `{Location}` -> `Residents` -> `{Full Name}` -> `Medical
  Appointments`. The first three must already exist (find-only, so a
  missing or misspelled folder fails loudly in Zapier instead of
  scattering files into a new one); `Medical Appointments` is created on
  first use.
- Filename: `YYYY-MM-DD_Medical_{TypeKey}_{Location}_{ResidentInitials}.ext`,
  date first so the folder sorts chronologically.

**New files:** `lib/medical-appointments.js`,
`get-medical-appointments-oversight.js`, `get-medical-appointments.js`,
`get-medical-appointment-upload-config.js` (also builds the filename
and checks type/date *before* the upload), `save-medical-appointment.js`,
`medical-appointment-resolve-upload.js`, and the workflow source in
`zapier/medical-appointment-uploads.workflow.ts`.

**Sponsors can log into the same database from the provider app** (a
"Medical" button per resident on the home screen, same red/yellow/green
dot; "Log an Appointment" comes before "Last Appointment by Type" on
that screen, since logging is the more common action). Logging there
records type, date, **status** (`Planned`/`Completed`/`Cancelled`) and
whether they have visit notes — no file picker on this initial form,
since a sponsor logging an appointment from their phone usually doesn't
have the document in hand *yet*, and a `Planned` one hasn't happened at
all. Unlike the admin dashboard's log-and-upload flow, a future date is
allowed here (scheduling a `Planned` appointment is the point).

The latest appointment of each type is editable in place from that same
screen — reschedule (change the date), change status, or flip "I have
notes" — each auto-saving on change, same inline-edit pattern as the
Give Medications screen's dose status. Earlier appointments stay
read-only history. Once a row has no document yet, a file input appears
under it: a sponsor who's comfortable scanning multi-page notes into one
PDF themselves (a separate one-page training doc covers iPhone's Files
app and Android's Google Drive app) can attach the document right there,
straight from their phone — or just
leave "I have notes" checked and let an admin attach it at the next
monthly meeting instead. Either path uploads through the *same* Zapier
workflow and Catch Hook above (no second workflow needed), attaches to
that existing row rather than creating a new one, and marks it
`Completed` (a document in hand is strong enough evidence the visit
happened). The admin dashboard's Medical tab shows the same **Status**
and **Has visit notes** flag on every row, plus its own identical
attach-a-document control, regardless of which side ends up doing the
attaching.

- `get-provider-medical-appointments.js` / `save-provider-medical-appointment.js` /
  `update-provider-medical-appointment.js` — the provider app's versions
  of `get-medical-appointments.js` / `save-medical-appointment.js`,
  scoped to the signed-in sponsor's (or location-password admin's) own
  `residentInitials` instead of an admin dashboard session's
  `grantedLocations`, same pattern as `get-medication-administration.js`.
  `save-provider-medical-appointment.js` uses `validateScheduleInput`
  (same checks as `validateAppointmentInput` minus the future-date rule)
  since a `Planned` appointment hasn't happened yet;
  `update-provider-medical-appointment.js` is the reschedule/status/notes
  endpoint, built on `updateAppointment` in `lib/medical-appointments.js`
  (a partial `updatePage` that only ever touches `Appointment Date`,
  `Status` and `Has Notes` — never `Filename`).
- `get-provider-medical-appointment-upload-config.js` / `save-provider-medical-appointment-upload.js` —
  the provider app's version of the `appointmentId` mode below: a
  sponsor attaching their own document to an appointment they already
  logged. Same ticket shape (`kind: 'medical-upload'`), same
  `ZAPIER_MEDICAL_APPOINTMENT_WEBHOOK_URL` Catch Hook, same
  `attachFilename` call — nothing Zapier-side to set up twice.
- `get-medical-appointment-upload-config.js` and `save-medical-appointment.js`
  both now take an optional `appointmentId` instead of
  `location`/`resident`/`typeKey`/`appointmentDate`: when present, the
  type/date/resident/location are read off that existing row (so they
  can't disagree with it) and the upload **attaches** to it
  (`attachFilename` in `lib/medical-appointments.js`, an `updatePage`
  setting `Filename` and `Status: Completed`) rather than creating a new
  row via `createAppointment`.

### Sponsored Residential Weekly Focus (ninth process — weekly sponsor check-in)

**Taking a sponsor off the Weekly Focus:** tick **Weekly Focus Opted Out** on their Sponsors row. They then get no Weekly Focus texts, emails or reminders, and drop out of the compose list and the oversight board. Their app login and the other reports are unchanged.

A weekly communication to each sponsor with app access (`Provider App
Enabled`), plus a required check-in. Sponsors are independent
contractors with their own priorities, so **every message is
individual**: there's no shared "everyone" version, and a sponsor only
ever sees what was written for them.

**The week, end to end**

1. **You write it** in the **Weekly Focus** Notion database
   (`WEEKLY_FOCUS_DB_ID`): one row per sponsor per week. Pick the
   **Sponsor** (a relation to Sponsors; pick several to send the same
   message to each of them, privately), set `Week Of` to that week's
   Tuesday, and fill in Quote, Quote Author, Focus Title, Focus Message
   and up to three Checklist items. Check **Ready to Send** when it's
   final. A sponsor with no Ready row that week gets nothing.
2. **Tuesday 8:00 AM Eastern** (`weekly-focus-send`): sponsors whose
   `SMS Consent Status` is **Opted In** (with a phone number) get it as
   a **text message** they answer by replying 1, 2 or 3 (see "By text"
   below). Everyone else gets a branded email (`lib/weekly-focus-email.js`
   — the same layout and EmailJS template as Sponsor Intake,
   `EMAILJS_INTAKE_TEMPLATE_ID`). The email has no resident details: the documentation check is a count
   ("1 resident's notes need attention") and the Green/Yellow/Red
   buttons open the sponsor app's check-in, after login, with that
   answer preselected. Afterwards every admin gets one text: who it went
   to, and who had no Ready row (and was skipped). Mark a late row Ready
   and use **Send the Ready ones now** on the dashboard to send just
   those.
3. **The check-in** (Sponsor App, "Weekly Focus check-in" button on
   Home, or the email's links): quote, focus, checklist to tick, each of
   the sponsor's residents' Daily Progress Notes status (days behind,
   from the same day-walk the notes screen enforces), a "Check in with
   me" note, and the required Green / Yellow / Red answer. It can be
   changed until the next week goes out. Answers after Thursday are
   accepted and marked **Late**. Older weeks are read-only and listed
   under "Your weeks".
4. **Red** texts every admin granted that sponsor's location right away
   (ignoring the routine-notification opt-out, like a Serious Incident;
   every enabled admin if nobody is granted it). The text never includes
   the sponsor's comment.
5. **Thursday 9:00 AM Eastern** (`weekly-focus-reminders`): one
   reminder to anyone still Pending, the same way their week went out
   (a text for a text week, an email for an email week).
6. **Friday's admin digest** now opens with a Weekly Focus section:
   counts, open Yellow/Red follow-ups from any week, who hasn't answered
   (with "N weeks in a row"), and carried-over checklist items.
7. **Admin Dashboard -> Weekly Focus tab:** each sponsor's status for
   this week (Sent / Ready / Draft / No message written), counts,
   **Send the Ready ones now**, open follow-ups with **Mark followed up** and a
   note (they stay open across weeks until marked), and an 8-week
   history grid; tap a square for that week's answer, comment, checklist
   and follow-up.

**Compose** (Weekly Focus tab -> "+ Compose a message", or tap a sponsor
in this week's list): the easy way to write the rows above without
opening Notion. Pick the week (this week or the next three) and the
sponsor; it opens their existing message for that week to edit, or a
blank one. "Start from their message for the week of …" copies in their
previous focus and checklist (never the quote). "Also send this same
message to…" adds other sponsors to the same row (each gets a private
copy; sponsors who already have a message that week aren't offered).
**Preview** shows exactly what that sponsor will receive, with
their own carry-over and documentation count. Save draft, or Save & mark
Ready. A message that has already been sent is read-only. A sponsor can
only have one message per week (`save-weekly-focus-content` refuses a
second).

**Suggest a quote** picks from a hand-picked library
(`lib/weekly-focus-quotes.js`, ~50 quotes in 7 themes: Kindness,
Service, Teamwork, Perseverance, Hope, Self-care, Safety), optionally by
theme, never one that sponsor has had in the last 26 weeks. It's a
curated list rather than AI on purpose: these go out under the Executive
Director's name, AI is known to invent quotes or misattribute them, and
widely shared quotes with doubtful attributions are left out. Add more
quotes to that file.

**By text** (`lib/weekly-focus-sms.js`, `sms-inbound.js`): the text is
plain on purpose (no emoji, curly quotes turned straight) so it stays in
the basic SMS alphabet: a typical week is 3-4 segments, and Compose's
Preview shows the count. It has the quote, the focus, the checklist and:

    How is your week? Reply with a number:
    1 = All good
    2 = I need to discuss something
    3 = Please call me ASAP

Replies come in through Twilio to `sms-inbound` (the sender's number is
matched to their Sponsors row; any other number is ignored):

- **1 / 2 / 3** records Green / Yellow / Red on their open week, exactly
  like the app, and texts back a confirmation. 3 alerts the admins right
  away (step 4). They can change their answer until the next week goes
  out.
- **Anything else**, after they've answered, is added to that week's
  comment (the 2 confirmation invites a short note, no resident names).
  Before they've answered, they're asked to reply 1, 2 or 3.
- **STOP / START** are handled by Twilio itself; the app also sets their
  `SMS Consent Status` to Opted Out / Opted In, so the next week goes by
  email (or text again).

Text weeks have no boxes to tick, so nothing carries over into or out of
a text week. Text sponsors can still open the check-in in the app.
Every request is checked against Twilio's signature (`TWILIO_AUTH_TOKEN`);
if Twilio is set to call a URL other than the one the function sees, set
`SMS_INBOUND_URL` to exactly what's configured in Twilio.

**Twilio setup (once):** Twilio Console -> Messaging -> Services -> the
service whose SID is in this site's `TWILIO_MESSAGING_SERVICE_SID`
(`MGa94d…`; not "ASRS Vacancy Alerts", `MG451c…`, which belongs to the
vacancy texts) -> Settings -> "Select how your Messaging Service handles
messages" -> "Send a webhook", Request URL
`https://asrs-sponsor-app.netlify.app/.netlify/functions/sms-inbound`,
method POST. Leave Advanced Opt-Out on. Replies go to whichever service
owns the number the sponsor texted back, so it must be this one.

**Carry-over:** checklist items a sponsor didn't tick roll into their
next week as "Still open from the week of …", keeping the week they
first appeared, until ticked. An item that's also on the new week's list
isn't repeated.

**Data:** the **Weekly Focus Responses** database
(`WEEKLY_FOCUS_RESPONSES_DB_ID`) has one row per sponsor per week,
created at send time as Pending, so "no response" and history need no
extra bookkeeping. `Content ID` records exactly which Weekly Focus row
that sponsor was sent, so their check-in and history always show their
own message. The checklist is stored as JSON in `Checklist`. `Channel`
(Email / Text) records how that week went out.

**Timing and limits:** the schedules fire at two UTC hours and only act
at 8:00 / 9:00 Eastern, so the time is right in both daylight and
standard time. Scheduled functions only get 30 seconds and EmailJS
allows one email per second, so they (and Send now) hand off to
`weekly-focus-run-background` (15 minutes) with a short-lived encrypted
job ticket. Re-running is safe: a sponsor who already has that week's
row is skipped, and each reminder is sent once.

**Previewing:** `test-weekly-focus?secret=…` (the same
`NOTIFICATION_TEST_SECRET` as the other test endpoints) is a dry run of
the send (`&job=remind` for the reminder, `&weekOf=YYYY-MM-DD` for
another week); `&preview=<sponsor email>` returns that sponsor's actual
email as a page. It never sends or writes anything.

**Setup:** both databases are created; connect your Notion integration
to each ("..." -> Connections). Their IDs are in `lib/ids.js`. Optional
env var: `WEEKLY_FOCUS_REPLY_TO`
(falls back to `SPONSOR_INTAKE_REPLY_TO`). The sender address is
whatever your EmailJS service sends from.

### Vehicles (admin dashboard only — group home vehicles)

**Admin Dashboard -> Vehicles tab:** each granted location's active
vehicles with a status light, latest mileage and anything due. "+ Add a
vehicle" (name, year, make, model, plate, VIN, notes). A vehicle's
screen shows each tracked item's status, a "Log a Service" form (type,
date, mileage, expiration date for tags/insurance, optional cost and
note) and the full history, newest first, with "Remove (entered by
mistake)". "Edit vehicle details" also has "Retire this vehicle"
(sold/out of service: hidden, no reminders, history kept). No uploads.
Sponsors never see any of this.

**Tracked services** (`lib/vehicles.js`; everything else is history only:
Tires, Battery, Wiper Blades, Air Filter, Fluid Flush, Recall / Repair,
Other Maintenance):

| Service | Due | Yellow + first text | Red + second text |
|---|---|---|---|
| State Inspection | 12 months after the last one | 30 days before | on/after the due date |
| Plate Tags / Registration | the expiration date logged with it | 30 days before | on/after |
| Insurance Renewal | the expiration date logged with it | 30 days before | on/after |
| Oil & Filter | 3 months or 5,000 miles, whichever first | 30 days / 500 miles before | either reached |
| Tire Rotation | every 6,000 miles | within 500 miles | reached |
| Tune-up | every 30,000 miles | within 500 miles | reached |
| Brakes | 12 months or 12,000 miles, whichever first | 30 days / 500 miles before | either reached |
| Alignment | 12 months or 12,000 miles, whichever first | 30 days / 500 miles before | either reached |

Mileage is the highest reading logged for the vehicle (any service, or a
"Mileage Update" entry), so mileage reminders are only as current as the
latest reading. A reading lower than one on file asks for confirmation.
A tracked service that has never been logged shows gray ("log the last
one to start tracking") and sends nothing.

**Texts** (`check-vehicle-reminders`, daily 9:30 AM Eastern): one text
per vehicle listing what just turned yellow or red, to the location's
admins who get routine notifications (every enabled admin if nobody is
granted the location). Each stage of each due point is sent once,
remembered in the vehicle's "Reminders Sent", so re-runs are quiet and
logging the service starts the next cycle. Dry run:
`test-vehicle-reminders?secret=<NOTIFICATION_TEST_SECRET>`.

**Data:** Notion **Vehicles** (`VEHICLES_DB_ID`) and **Vehicle Services**
(`VEHICLE_SERVICES_DB_ID`, one row per entry, keyed by `Vehicle ID`;
removed entries have Active unchecked). IDs are in `lib/ids.js`. Connect
your Notion integration to both ("..." -> Connections).

### QI & RM (admin dashboard; Monthly QI & RM Status and Compliance Report)

**Admin Dashboard -> QI & RM tab**, for admins holding the **Executive
Director** or **Risk Manager** role (Admin Accounts > Roles; checked on
every request, `requireQiAccess` in `lib/qi-rm.js`). The tab holds only the
**Monthly report**. Since December 2026 the QI & RM Plan's records are kept
in the **Risk Tracking Tool** (ASRS-520-01), not in the dashboard:

| Tool tab | What it holds |
|---|---|
| QI Plan | **Plan last reviewed** date, reviewed by, Risk Manager, next review due (12 months on, 620.C.1), and the goals |
| QI Objectives | one row per objective (and service): measure, baseline, target, **Target date**, owner, data source, **Status** (Active / Closed), **Outcome** (Met / Not met / Closed / Dropped), **Completed date**, outcome note |
| QI Results | one row per objective per month: count, total, status, comment, cause and revised action |
| Improvement Items | the QI Improvement Items Tracker (ASRS-620-09) with dated updates |
| CAP Tracker | every citation of every CAP: planned completion, monthly C/N marks, closed date |
| QI Report Setup | links to the three policy registers (ASRS-620-08) and how each report section is built |

There is no Plan version control: the report is a record of where things
stood for the month. To change an objective, close its row (Status Closed,
an Outcome and the Completed date) and add a new Active row.

- **Monthly report** (`qi-report`, `qi-rm-action`, `lib/qi-report.js`,
  `lib/qi-tool.js`, `lib/qi-report-pdf.js`): the Monthly QI & RM Status and
  Compliance Report (ASRS-620-06) as a fillable PDF laid out like the Word
  template (landscape, Sections 1-11). Report details (prepared by, dates,
  attendees, the Risk Tracking Tool link, and a second workbook link for
  the QI tabs if the month's tool doesn't have them) are saved per month in
  **QI Monthly Reports** (Notion); a new month starts from the last month's
  links (`RISK_TOOL_DEFAULT_LINK` the first time). "Check what the report
  will contain" shows what was found and what's missing before generating.
  - Section 1: report details, **QI & RM Plan last reviewed** (date and by
    whom, in red when more than 12 months ago), sources pre-checked.
  - Sections 2-3: each Active objective's result and status for the month,
    last month, quarters Not met in a row, follow-up for At risk / Not met.
  - Section 4: CAP Tracker, every open citation and those closed since the
    start of the previous quarter, with the monitoring count.
  - Sections 5 and 7: incident, compliance and quarter-end tabs
    (`lib/risk-tool.js` reads the .xlsx from Drive with `lib/xlsx.js`).
  - Section 6: Liaison app questionnaires for the month and the
    improvement item counts.
  - **Section 8, Objective outcomes and closed CAPs, last 2 years
    (620.C.4, 620.C.5):** every objective closed with a Completed date in
    the 24 months up to the end of the report month, newest first (code,
    service, objective, target date, completed date and days after target,
    outcome, note), totals by outcome, and every CAP whose citations are
    all closed (citations, repeats, planned completion, closed date, OLR).
    A Closed objective with no Completed date is listed as a problem and
    left out. Improvement items are not listed here (no regulation asks for
    their history; Section 6 covers current activity).
  - Section 9: the monthly checklist and the P&P block from the policy
    registers' Policy Index, Document Register and Review Log.
  - Sections 10-11 and anything not found are fillable fields.
- **Data (Notion):** QI Monthly Reports (`QI_REPORTS_DB_ID`). The older
  Notion QI Plan Versions, Goals, Objectives, Results, Item Updates and
  Policy databases are no longer read by the app; their data stays in
  Notion as history.

### CAP Review (admin dashboard; DBHDS Corrective Action Plans)

**Admin Dashboard -> CAP Review tab:** every CAP at the admin's granted
locations, newest inspection first, with counts (open, overdue, closed).
`lib/cap-review.js`, `get-caps`, `cap-import`, `cap-action`, `cap-report`.

- **Upload a CAP (.docx):** the CAP Response and Tracker Word file.
  `lib/docx.js` reads it without a library (a .docx is a zip; the body is
  `word/document.xml`). The parser expects the **header table** (License #,
  Date of Inspection, Organization Name, Program Type / Facility Name,
  Location, Licensing Specialist), the **citations table** (#, Standard(s)
  Cited, Comp, Description of Noncompliance, Actions to be Taken, Planned
  Comp. Date) with a citation number like `L-01`/`J-01` in the first
  column, and each citation's **status row** below it ("L-01 status, notes
  and updates ...": `Status: Open|Closed` and dated entries
  `11/18/2026 (AA): ...`, newest first; lines without a date continue the
  entry above). An entry naming `OLR Accepted|Partially Accepted|Not
  Accepted {date}` sets the citation's OLR status (newest wins). Paragraphs
  after the table up to the "C = Substantial Compliance" key (the ECTA
  statement and DBHDS General Comments) are kept as the CAP's notes. The
  admin sees what was read before importing; a CAP already imported (same
  License # and inspection date) is refused: delete it first to re-import.
- **Each citation:** standard and its text, Comp, DBHDS's description,
  ASRS's actions, planned completion date (overdue when past and open),
  OLR status/date, and its updates. **Add update** (dated; optionally OLR's
  response, which sets the OLR status, and/or a new planned completion
  date, noted in the update). **Close out** needs a reason and a
  description of the supporting evidence (10+ characters each); an
  evidence link (https) and close-out date are optional. **Reopen** needs a
  reason; the earlier close-out stays in the updates. A CAP is Closed when
  all its citations are, and reopens with any of them.
- **Reports (PDF, download):** **CAP report** (one CAP, every citation open
  and closed, with description, actions, close-out and all updates, plus
  the CAP notes) and **Open items report** (every open citation at the
  admin's locations, grouped by CAP, with the latest 3 updates).
  `lib/cap-report-pdf.js` (pdf-lib).
- **Delete this CAP** (typed confirmation) moves the CAP, its citations and
  updates to Notion's trash.
- **Data (Notion, under Longstreet Dashboard):** **CAPs** (`CAPS_DB_ID`),
  **CAP Items** (`CAP_ITEMS_DB_ID`: Citation, CAP ID, Location, Order,
  Standard, Standard Text, Compliance, Description, Actions, Planned
  Completion Date, Status, OLR Status, OLR Date, Closed Date/By, Closure
  Reason, Closure Evidence, Evidence Link, Last Updated) and **CAP
  Updates** (`CAP_UPDATES_DB_ID`: Item ID, CAP ID, Date, By, Text, Kind =
  Update/OLR Response/Closed/Reopened/Imported, OLR Status). IDs in
  `lib/ids.js`. The Notion integration needs a connection to all three.

### Sponsor Checklists (admin dashboard; checklists done on the sponsor's phone)

**Admin Dashboard -> Checklists tab:** every granted location's open
checklists, oldest first, grouped by location; "View closed checklists"
toggles to the closed ones. "+ New checklist" (location, title, message,
due date, and a link to a Google Sheet) sends right away. `lib/sponsor-checklists.js`.

- **Items come from the Sheet.** The app reads the first column of the
  Sheet's first tab, one action item per row below the header row (one
  starting "Action Item"/"Item"/"Task", or with a column headed "Done",
  within the first 10 rows; a title or due-date line above it is skipped;
  other columns aren't read), once, when the checklist
  is sent, and saves one row per item in **Sponsor Checklist Items**
  (`SPONSOR_CHECKLIST_ITEMS_DB_ID`). Checklists are still built and edited
  in Google Sheets; the Sheet must be in (or shared with) the ASRS Drive
  account the app reads with, and doesn't need to be shared with the
  sponsor. Editing the Sheet later doesn't change a checklist already sent
  until someone clicks **Update from Sheet** on it.
- **Update from Sheet** (open checklists with items;
  `update-sponsor-checklist-items`, `updateItemsFromSheet`): reads the
  Sheet again and shows what would change before saving. Items are matched
  by text (case and spacing ignored): unchanged ones keep their check
  marks, dates and notes; new ones are added unchecked; ones no longer in
  the Sheet go to Notion's trash (it warns when one was already answered);
  a reworded item counts as removed + added. Order follows the Sheet.
  Adding items clears Submitted Date so the recipient submits again. Items
  Updated Date is saved; nothing is sent, but the next reminder says the
  list was updated. The recipient's link doesn't change.
- **Recipient:** a location's one checklist recipient from the **Sponsors**
  table: the only person there, or the one with **Primary Sponsor**
  checked (Longstreet: the house manager). They get a private link
  (`/checklist/?t={id}_{hmac}`) **by text** when they have a Phone Number
  and SMS Consent Status = Opted In, otherwise **by email** (Sent Via,
  Sponsor Phone/Email are saved on the checklist; reminders go the same
  way).
- **The phone page** (`public/checklist/`, `checklist-view`,
  `checklist-save-item`, `checklist-submit`): no login; one tap checks an
  item off (dated today, editable), with an optional note; everything saves
  as they go. **Submit** records Submitted Date and texts the admin who sent
  it and the location's Residential Liaison(s) (Admin Accounts → Roles)
  with the tally. They can keep editing and submit again until it's closed;
  a closed checklist is read-only.
- **Dashboard rows** show who it went to and how, progress ("6 of 10 done ·
  submitted 11/18"), **View items** (each item, date and note), **Open
  Sheet**, **Send reminder** (manual only; confirms who it went to) and
  **Mark complete**. Anyone granted the location can mark it complete
  (Closed By is recorded); the recipient then gets a "complete" text or
  email.
- **Done, as seen in Drive.** Marking a checklist complete also files a
  one-page **completion record** PDF (each item done or not, its date and
  note; who it went to, submitted, closed by) to
  `Facility Reporting/{Location}/Checklists/` as
  `{closed date} - {title} - COMPLETE.pdf`, and renames the checklist's
  Sheet `✓ COMPLETE {M/D/YYYY} – {old name}` (each checklist gets its own
  copy of the Sheet, so the rename touches only that one). Both go through
  the "ASRS Document Filing" Zapier workflow (`zapier/document-filing.workflow.ts`,
  ticket from `fileCompletionRecord`, resolved by
  `document-filing-resolve`); a failed rename doesn't stop the filing.
  PDF Status (Pending/Saved/Failed) and PDF Link are saved on the
  checklist; closed rows show **Completion record**.
- Checklists sent before items existed (Sheet link by email) still open the
  Sheet, and their reminders email the Sheet link.
- **Data:** Notion **Sponsor Checklists** (`SPONSOR_CHECKLISTS_DB_ID`):
  Location, Drive Link, Due Date, Message, Status, Sponsor Name/Email/Phone,
  Sent Via, Submitted Date, Created By Email/Name, Created Date, Closed
  Date, Closed By, PDF Status, PDF Link, Items Updated Date. Texts use the Twilio Messaging Service (`lib/twilio.js`),
  emails the EmailJS setup (`lib/email.js`). The Notion integration needs a
  connection to both databases.

### Documents from Google Drive (Sponsor Guidance, past progress notes)

Sponsors browse two Drive folders inside the Sponsor App without a
Google account, and **the folders stay private** (nothing is
link-shared). Same approach as the inspector portal (asrscompliance.com):
the functions call Drive with a stored OAuth grant
(`GOOGLE_OAUTH_CLIENT_SECRET` and `GOOGLE_OAUTH_REFRESH_TOKEN` in
Netlify, copied from that site's project; the public
`GOOGLE_OAUTH_CLIENT_ID` is in `lib/ids.js` to save room under the 4KB
limit),
and the browser only ever talks to this app with its normal session.

- **Sponsor Guidance** (button at the bottom of Home): the Sponsor
  Guidance Binder, `SPONSOR_GUIDANCE_FOLDER_ID` in `lib/ids.js`.
- **Past notes** (top of each resident's Daily Progress Notes screen):
  `Facility Reporting/{Location}/Residents/{Full Name}/Daily Progress
  Notes`, where the nightly PDFs land, found by name from the sponsor's
  own location and resident (full name from the resident's DPN
  template). Month folders show as "October 2026".
- **Recent notes** (just below Past notes): the resident's signed notes
  from the last 14 days, read-only, straight from Notion
  (`get-recent-progress-notes`, `recentSignedNotes` in
  `lib/daily-progress-notes.js`), so a note can be read the moment it's
  signed instead of after the 9:30 AM PDF run. Each day shows every
  question and answer (the template version in effect that day), the
  exceptional day, community, who entered and signed it, and a link to
  the PDF once it's filed. Same resident check as the note itself: only
  residents at the session's home.

`get-drive-folder` lists a folder and `get-drive-file` streams a file
(Google Docs/Sheets/Slides as PDF; up to 4 MB, Netlify's response
limit). Both take a `root` (`guidance`, or `progress-notes` +
`resident`), never a raw folder ID: the root is resolved on the server
from the session, a sponsor can only name residents on their own
account, and every subfolder or file requested must sit inside that
root (`isWithin` walks its parents). The code is `lib/google-drive.js`
and `lib/drive-roots.js`. If Google access stops working (the grant was
revoked or its password changed), re-authorize it for both sites.

### My Home's Compliance (tenth process — one view of every area)

**Sponsor App:** a **My Home's Compliance** button on Home, with the
home's overall light and "N areas need attention". It opens a screen
with one light per area, grouped Residents / Training / Home, each with
a one-line reason and, tapped, the detail (per resident, per staff
member). **Admin Dashboard -> Compliance tab:** one card per granted
location, with its residents, its sponsor and every light in a row (plus the admin-only Resident Q&A);
tap a location for exactly the detail its sponsor sees. The tab lists
the locations first (`get-location-compliance` with no location) and
then loads each one separately (`?location=…`, three at a time) so one
slow home never holds up or times out the page.

All the rules live in `lib/compliance.js` (`homeCompliance`), built on
each area's own helpers so its lights agree with the area's own screens:

| Area | Rule |
|---|---|
| Residents' Medical | Physical, Dental, Labwork, TB Test each due 12 months after the last one; yellow 30 days before; red when overdue or none on file |
| Annual Planning | yellow once the 6-week window opens (the screen unlocks); red once past due, or when a resident has no Annual Planning on file |
| Quarterly Reporting | each quarter due 15 days after it ends; yellow in the last 7 of those days; red after |
| Training & Certification | per staff member at the home: yellow 30 days before an item expires; red when expired or any item never completed |
| First Aid, Emergency Supplies, Physical Environment, Fire Drill | unchanged from the Home screen's own lights (`lib/report-due-date.js`) |
| Daily Progress Notes | per resident, a day counts once its note is signed. Shows the last completed day and the days missed in the 30 days before it. Red: any missed day in that window, or nothing completed for 3+ days; yellow: last completed day 2 days ago; green: today or yesterday done. `lib/compliance-records.js` |
| Medication Administration | same rule; a day counts once every scheduled dose (each Regular medication's times of day in effect that day) has an entry (Given, Refused or Held). Reads its own full log queries (75 days) |
| Resident Q&A (admin dashboard only) | the Liaison app's resident interview questionnaire per resident: red if any of the previous 3 calendar months has none; yellow if those are done but this month's isn't yet |

**Go-live:** Daily Progress Notes and Medication Administration count only
from the location's go-live date (Location Access Codes > `DPN MAR
Go-Live`, set on each Compliance card; `save-compliance-golive`). Before
it, or with none set, they read grey "Not started" (status `off`) and
don't count toward the overall light, so testing before go-live doesn't
affect anything.

Compliance is **by location** (`locationCompliance`): resident areas
cover every active resident at the location (up to two per home), the
same list the Medical tab and MAR Review use (a resident appears once
they have a medication on file), not the `Resident Initials` on any one
Sponsors row. The Sponsor App and the admin tab both call it, so they
always match. An area whose lookup fails shows grey "Couldn't
check right now" and doesn't count toward the overall light. The Home
screen's existing Annual Planning and Quarterly Reporting dots now use
the same rules as this card (they used to turn yellow only 7 days before
due, and had no 15-day quarterly deadline).

### Training Modules (eleventh process — microlearning, assigned by text)

Short training modules (a reading, a video clip or two, then written
questions) that an admin assigns to a sponsor or DSP. The person gets a
text with a private link, works through it on their phone, and on submit
their answers are saved to Notion and a certificate PDF is filed in their
Training folder in Drive. The design is in the "Training Modules Spec"
doc; this is phase 1 of it (one module end to end, assign to one person).
Modules are standalone: when one counts toward a Staff Training
requirement, an admin marks that requirement on the Staff Training screen.

**Notion** (Longstreet Dashboard / Training Modules; IDs in `lib/ids.js`):

| Database | One row per | Written by |
| --- | --- | --- |
| Modules | module: Title, Key (letters and numbers, never changed once assigned), Status (Draft / Published / Retired), Version, Minutes, Applies To, Min Words (default 10), Certificate Line | an admin |
| Module Steps | step, in `Order`: Type `Reading` (Body), `Video` (Video URL, Start, End as mm:ss) or `Questions` (one question per line). The last step must be Questions | an admin |
| Module Assignments | person per module: Status (Assigned / In Progress / Completed / Cancelled), Due Date, Progress (JSON), Link Version, Channel, Certificate ID / File / Status, Reviewed | the app |
| Module Responses | answer, written on submit, with the question text copied in | the app |

ASRS People gained Phone Number, Email, SMS Consent Status (Opted In /
Opted Out / Not Asked) and SMS Consent Date. Only Opted In people with a
phone number get texts; everyone else gets the same notice by email
(EmailJS default template). A step that can't be shown (no Order, bad
Video URL, End before Start ...) blocks the module from being assigned
or opened, and the dashboard says why. The Slides step type is phase 4.

**Video steps.** YouTube (the original channel's upload, for clips ASRS
doesn't own), Vimeo (ASRS's own videos; use a paid plan with "Hide from
Vimeo" and playback limited to this site), or a video file: a full
`https://…mp4` URL or a path on this site. Heads Up currently plays from
`public/training-videos/heads-up.mp4` until it's on Vimeo; change its two
Video URL cells then. Continue stays locked until the clip reaches its End
time; dragging ahead jumps back to the furthest point watched. The page
reports that point every few seconds (`module-save-progress`) and the
server only lets it advance at about real-time speed, so a video can't be
marked watched in one call. A determined person could still fake playback;
the attestation box and written answers are the safeguard. One video can
be split across steps (Heads Up: 0:00–0:43, questions, 0:43–0:58).

**The link** is `/m/{token}` (`public/module/index.html`, routed in
`netlify.toml`). The token is 43 characters: the assignment ID, its Link
Version and an expiry (30 days past the due date), signed with an HMAC
keyed from `APP_ENCRYPTION_KEY` (`makeLinkToken` / `readLinkToken` in
`lib/training-modules.js`). No login: the link is the access, like the
Weekly Focus email buttons. An expired link sends a fresh one the same way
the first went; raising Link Version kills older links. Answers autosave
about 2 seconds after typing stops, so the same link resumes where they
left off. The `/module/*` and `/m/*` pages send `Referrer-Policy:
strict-origin-when-cross-origin` because YouTube won't play without a
Referer; only the origin is sent, never the token.

**Functions.** `module-open`, `module-save-progress`, `module-submit`
(the real check: every video watched per saved progress, every answer at
least Min Words, attestation ticked), `admin-training-modules` (the tab's
data) and `admin-assign-module` (creates the assignment and sends the
notice; refuses a second open copy of the same module; returns the link
so it can be copied if nothing could be sent).

**Certificates.** On submit the app makes a one-page landscape PDF
(pdf-lib, ASRS logo, name, module, Certificate Line, date, location, role,
module version, Certificate ID `ASRS-M-{year}-{4 digits}`), named
`Module_{Key}_{First-Last}_{YYYY-MM-DD}.pdf` (deliberately not the Staff
Training filename pattern), and posts it with the assignment and
certificate IDs to the **asrs-module-certificates** Zap
(`zapier/module-certificates.workflow.ts`). The Zap trusts nothing but the
file: it asks `module-certificate-resolve` where it goes (only answered
for a Completed assignment whose Certificate ID matches), uploads it to
the person's Training folder, or `Facility Reporting/{Location}/Module
Certificates/` when none is set (created on first use), then tells the
same endpoint it's saved. Certificate Status: Pending (sent to the Zap),
Saved (in Drive) or Failed (the post to the Zap failed).
**Resend certificate** (Training Modules tab, `admin-resend-certificate`)
appears on a completed assignment whose certificate Failed, or is still
Pending 10 minutes after it was last sent (`Certificate Sent` on the
assignment). It rebuilds the PDF with the same Certificate ID and filename
and posts it to the Zap again.

**Admin Dashboard → Training Modules** (`admin-training-modules`):

- **Assign training** (`admin-assign-modules`): tick one or more modules
  (several = a bundle, any order, one due date), then narrow by
  Locations (all your granted locations, or some) and Roles (starts from
  the ticked modules' Applies To; widen it if you mean to), untick anyone
  to leave out, or search to pick one person. **Review** shows who gets
  what, how many by text and by email, and who's skipped (module already
  open). **Assign and send** sends each person one message listing all
  their modules. Up to 4 person × module pairs run in the request; bigger
  sends go to `module-jobs-background` (15 minutes, EmailJS's one email a
  second) and fill the list as they go. Anyone with no phone + consent and
  no email gets their links shown to copy.
- **The list**, filtered by Needs attention (overdue, needs follow-up,
  certificate to resend, completed but not reviewed) / Open / Completed /
  All. Open rows: **Send reminder**, **New link** (raises Link Version,
  so older links stop working, and sends the new one), **Change due
  date**, **Cancel** (asks to confirm). Completed rows: **Read answers**
  (from Module Responses, grouped by Questions step) with **Mark
  reviewed** and an optional note, and **Resend certificate** when needed.
  All in `admin-module-assignment`.

**Reminders** (`module-reminders`, scheduled `0 14,15 * * 1-5` and only
acting at 10:00 AM Eastern on weekdays; hands off to
`module-jobs-background`): every open assignment last contacted 2 or more
days ago (assigned, or last reminded) is reminded, one message per person
covering all their open modules, by text if Opted In with a phone,
otherwise email. Before the due date: "still open and due …"; after:
"now overdue". After the 10th reminder an assignment gets **Needs
Follow-up** and reminders stop. Lib: `lib/training-modules-send.js`.
Test without waiting for 10 AM:
`/.netlify/functions/module-reminders?force=1&secret=<NOTIFICATION_TEST_SECRET>`.

**Texts back from staff** (`sms-inbound`): STOP / START from a number on
an ASRS People row sets its SMS Consent Status (and Date), alongside the
existing Sponsors handling; any other text from a staff number that isn't
a sponsor's gets "this number doesn't take replies" pointing back to the
link.

**Training paths** (`lib/training-paths.js`): modules done in a set
order. In Notion (Training Modules page; IDs in `lib/ids.js`): **Paths**
(Title, Key, Status, Applies To, Certificate Line), **Path Steps** (Path,
Module, Order, Days to complete; blank = 7) and **Path Assignments** (one
row per person per path, written by the app). Module Assignments gained
**Path Assignment**, **Path Step** and a **Locked** status.

- Assign a path from the same form (Training paths, under Modules; it
  fills Roles from the path's Applies To). That creates the Path
  Assignments row and one Module Assignments row per step: step 1 is
  Assigned with its due date (Days to complete from today), the rest are
  Locked with none. The text says it's a path ("you've started the
  training path …, first up: …"). A person can't be given the same path
  twice while it's in progress.
- A Locked step's link shows "This module opens after you finish …", and
  reminders skip Locked steps (they only cover Assigned / In Progress).
- Submitting a step (`module-submit` → `afterStepCompleted`) unlocks the
  next: Assigned today, due in its Days to complete, and texts "Nice work
  finishing …. Next up …". The done screen shows a Next up box with a
  button straight to it.
- Submitting the last step completes the Path Assignment and issues a
  path certificate ("has completed the training path"),
  `Path_{Key}_{First-Last}_{date}.pdf`, through the same Zap and
  `module-certificate-resolve` (Path Assignments shares the certificate
  field names). Resend works on it too.
- The list shows each path as one row ("1 of 2 done · on step 2, …, due
  …") with **Cancel path** (cancels every step not done) and **Resend path
  certificate**. Its steps also appear as module rows labelled "(step n of
  N in …)"; they have no Cancel of their own.
- A sample path, **Staff Orientation** (Heads Up, then When Frustration
  Builds, 7 days each), is in Notion to try it with.

**Not built yet:** the Friday digest section, "Modules completed" on
Staff Training, Slides steps, graded modules.

**Setup:** connect the Notion integration to the four databases if they
don't show up (… → Connections); fill in Phone Number, Email and SMS
Consent Status on ASRS People; add `ZAPIER_MODULE_CERTIFICATE_WEBHOOK_URL`
in Netlify (see below for making room under the 4 KB limit).

### KPIs (admin dashboard; read only)

`get-kpis?section=<name>&year=yyyy[&location=Name]` (lib/kpis.js). One request per card, limited to the admin's granted
locations, so a source that can't be read only blanks its own card. Nothing is written. Residents show as initials.

| Card | Counted from |
|---|---|
| Exceptional days by resident, by month | Daily Progress Note Answers: Exceptional Day question answered Yes. Residents without that question are listed as not tracked. |
| Community outings by resident, by month | Daily Progress Notes: Community Outing = Yes (plus who chose it and group of 3 or fewer) |
| Resident interviews and satisfaction | Questionnaire Responses (Audience Resident); Quarterly Reporting step Client Satisfaction Interview marked Done |
| In-person check-ins | Liaison Visits: completed On-site Visits. Sponsor Site Visit = sponsor, Group Home Site Visit = DSP. "Location not confirmed" = Too far away or Location not shared. |
| Staff Voice | Concerns Tracker (written by asrscompliance.com; ID `CONCERNS_TRACKER_DS_ID`). Response time = submission to the first `[date]` entry in Admin Response. Implemented / Implemented Date are set by hand in Notion; the website doesn't touch them. |
| Quality improvements implemented | Risk Tool > Improvement Items: Status Completed with a Completed date in the year, by Location / service (no home named = agency-wide). The workbook is the one the QI & RM monthly report uses. |
| DBHDS CAP citations | Risk Tool > CAP Tracker, by inspection date |
| Training modules | Modules created in the year; Module Assignments completed in the year, by role |
| Pipeline by branch | ASRS Growth > Referrals (`REFERRALS_DS_ID`), agency-wide |

The Concerns Tracker and Referrals databases must be shared with the app's Notion integration (••• > Connections);
until they are, those two cards say so.

### Focus List (admin dashboard)

One standing list of focus tasks for every resident, sponsor, DSP and home on
the **Focus Roster**. It isn't tied to a month: a task stays open (Planned or
In progress) until it's marked Done or Dropped, and every active person or
home should always have an open task (the tab lists anyone without one).

- **Tab:** tiles (open, past target, due in 7 days, done in the last 60 days,
  no open task), filters by type and home, open tasks grouped by person or
  home (soonest target first), and **Completed · last 60 days**.
- **Add / Update** (side panel): task, focus area, status, a new **status
  description**, target date and, for Done or Dropped, the **completion
  date** (defaults to today, can't be in the future; editable later from the
  completed list). Each change is added to the task's history with the date
  and the admin's name, including old -> new target and completion dates.
- **Print / PDF:** tick people and homes, choose whether to include what was
  completed in the last 60 days, recent history, and a page per person.
  `focus-list-pdf` returns a portrait letter PDF with a checkbox and an
  "update / new date" column per task and note lines per section.
- **Who sees what:** an admin sees roster rows for their Granted Locations
  (rows with no home set are agency-wide and shown to every admin).
- **Liaison app:** a **Focus List** button on Liaison Home (red dot if a task
  is past target, yellow if one is due within 7 days or someone has no open
  task) opens the list for the home picked above: the home and its
  residents, sponsors and DSPs, with the same add / update / mark-done sheet
  and the last 60 days of completed tasks. The on-site visit and check-in
  call screens list the home's open tasks so they can be updated during the
  visit. A liaison sees only that home (no agency-wide rows) and can't make
  the PDF. Changes are the same Notion rows, so they show on the dashboard
  too, with the liaison's name in the history.
- **Functions:** `get-focus-list` (GET) and `save-focus-task` (POST) take a
  dashboard or Liaison app session; `focus-list-pdf` (POST) is dashboard only; logic in `lib/focus-list.js`, PDF in
  `lib/focus-list-pdf.js`.
- **Notion:** Focus Roster (`FOCUS_ROSTER_DS_ID`) and Monthly Focus Goals
  (`FOCUS_GOALS_DS_ID`), both under Longstreet Dashboard > Monthly Focus. The
  app writes Goal, Who, Status, Focus area, Target date, Completed date,
  Outcome, Use for story / QI, and three fields added for this tab:
  **Status description**, **Status updated** and **Status history** (one line
  per change, newest first). The older Month and Carried from / to fields are
  left alone. Both databases must be shared with the app's Notion connection
  (••• > Connections). Residents are initials · home only.

### Monthly Location Compliance Report: capture additions (round 1)

The ASRS-520-03 Monthly Location Compliance Report will be generated as a
**current-status snapshot** (what is true today), not a report about the
previous month. That means it reads the latest answer on each screen, so
screens that keep only their latest answer are fine as they are. This round
adds the items the report needed that weren't captured anywhere yet.

- **Physical Environment walkthrough (sponsor app):** 12 new rows per
  location in the Physical Environment Master List (data only, no code):
  carbon monoxide detectors, fire extinguisher charged/accessible/tagged,
  fire extinguisher next annual inspection (a date item, labelled "Due
  Date"), exits and hallways clear, emergency contact list, cleaning
  chemicals, heating/cooling/lighting, leaks or pests, beds and bedding,
  repairs from the last safety inspection, medical equipment, and first aid
  supply use written in the communication log. Items that don't apply in
  every home say "(or none ...)" so a checked box still means compliant.
  A new location needs these rows added along with the rest of its list.
  Until a sponsor does the walkthrough, unchecked new items show as missing
  in the weekly admin digest, same as any unchecked item.
- **Medication storage check (sponsor app, MAR Review):** five questions at
  the end of each resident's monthly MAR Review: medications locked / keys /
  temperature; controlled substance counts (N/A: none prescribed); expired
  or discontinued medications disposed of (N/A: none this month); refusals,
  PRNs and errors documented; over-the-counter medications authorized (N/A:
  none in use). All five must be answered to finalize, and any No needs a
  storage check note. Stored on the resident's **MAR Review Periods** row:
  `Checks Draft` (JSON working copy tagged with its period, so each new
  period starts blank without wiping anything) and, written only at
  finalize, `Check Meds Locked`, `Check Controlled Counts`,
  `Check Expired Disposed`, `Check Refusals Documented`,
  `Check OTC Authorized` (Yes / No / N/A) and `Check Notes`. Those columns
  always hold the last finalized answers, which is what the report reads.
  Code: `lib/mar-storage-checks.js`, wired into get/confirm/finalize-mar-review.
- **Annual Planning (admin dashboard):** three new documents, Risk Protocols,
  Care Plans and Behavior Support Plan (13 in all). New Notion columns
  `RiskProtocols / CarePlans / BSP` `Done` + `Filename`. The Behavior Support
  Plan can be marked **Not needed for this resident** (stored as Done with
  Filename "Not needed"; Undo puts it back), so it never blocks Finalize for a
  resident who doesn't have one. Steps opt in with `canBeNotNeeded` in
  `STEPS`. Cycles already finalized are unaffected; open cycles now need the
  new documents before they can be finalized.
- **Daily Progress Notes (sponsor app):** a fixed **Community** block on every
  note, outside the per-resident question templates: "Did they go out into
  the community today?" (Yes/No), and if Yes, "Who chose the outing?"
  (Resident chose / Chose together / Staff chose) and "Was the group 3 people
  or fewer?" (QI Plan 1a). Required to sign. Stored on the note's row in
  Daily Progress Notes (`Community Outing`, `Outing Chosen By`,
  `Outing Small Group`) and printed on the note PDF. The template's own
  free-text community question stays for the details. Notes signed before
  this change have no Community answers.

Round 1, follow-up changes:

- **Admin dashboard, MAR Review tab:** each resident card shows the last
  finalized medication storage check ("all OK", or which items were No and
  the note). Read-only; sponsors answer it in the sponsor app.
- **Sponsor app home:** the "For your information (view only)" section
  (Annual Planning / Quarterly Reporting / Staff Training lights) is gone;
  My Home's Compliance covers it.
- **Vehicles in the sponsor app:** a Vehicles button on the home screen
  (dot = worst status of the location's vehicles). Sponsors add the
  vehicles they drive residents in, log services and mileage, edit or
  retire them, and see the same tracked items as the admin Vehicles tab.
  Same functions as the admin dashboard (`get-vehicles`, `get-vehicle`,
  `save-vehicle`, `save-vehicle-service`), now open to sponsor app
  sessions for their own location only (`sessionLocations` in
  `lib/vehicles.js`); a sponsor's new vehicle always gets their location.
  Reminder texts still go to the location's admins.
- **Insurance coverage (both apps):** Insurance Renewal entries take the
  insurance company, policy number and the **declarations page** (photo or
  PDF). The file goes straight from the browser to the
  **asrs-vehicle-documents** Zapier workflow
  (`zapier/vehicle-documents.workflow.ts`, Catch Hook in `lib/ids.js` as
  `VEHICLE_DOCUMENT_WEBHOOK_URL`) with an encrypted 2-hour ticket from
  `get-vehicle-document-upload-config`. The workflow asks
  `vehicle-document-resolve` where it goes
  (`Facility Reporting/{Location}/Vehicles/`, folder created on first use,
  filename like `2026-11-09_Janeway_SilverCamry_InsuranceDecPage.pdf`),
  saves it, and confirms back, which sets the entry's `Document Status`
  from Pending to Saved with a `Document Link`. A late confirmation for a
  file that has since been replaced is ignored. Each insurance entry in
  the history shows the dec page status with a picker to upload or replace
  it, and the Insurance item's status line says "Dec page on file / saving
  to Drive / not uploaded" (wording only; it doesn't change the light).
  New Vehicle Services columns: `Insurer`, `Policy Number`,
  `Document Filename`, `Document Status`, `Document Link`, `Document Sent`.
- **ASRS People:** new `Driver License Exp Date` column (not shown in the
  apps yet).

The rest of the report's resident items come from Annual Planning, Medical
Appointments and the Monthly QI/RM report; they stay as a manual checklist at
the end of the generated report until confirmed.

## Weekly admin email digest

Separate from the SMS reports above — one email per admin (not
sponsors), covering every location they're granted, listing anything
currently expired, missing, out of range, or open-and-incomplete across
**First Aid Supplies, Emergency Supplies, Physical Environment, Staff
Training, Annual Planning, and Quarterly Reporting** (MAR isn't
included here since it already gets its own daily SMS alert). A
location with nothing wrong still gets its own "No issues found" line
rather than being omitted, so the weekly email always confirms
coverage for every location an admin has. `lib/admin-digest-check.js`
memoizes each location's issue list per run (admins commonly share
granted locations) and builds every admin's digest concurrently, so
the six checks fanning out per resident/staff member don't risk the
function's execution time limit as the roster grows. Requires
`Admin App Enabled` checked AND `Routine Notifications Opted Out`
unchecked on the admin's Admin Accounts row (see the notifications
opt-out note above) — someone with dashboard access who's opted out of
routine notifications doesn't get this email either.

Sent via **EmailJS** (server-side), not Resend — reusing the account
already used elsewhere rather than standing up a new service. Setup
needed on your end:

1. In EmailJS, go to **Account → Security** and enable "Allow API
   calls from non-browser applications." Note your **Private Key**
   from that same page.
2. Create a new **Template** (separate from any existing OTP template)
   with these merge fields: `{{to_email}}` (To field), `{{to_name}}`,
   `{{subject}}` (Subject field), and `{{message}}` (Content — the
   whole formatted digest gets passed as this one field, so the
   template itself can stay simple; it doesn't need to know about
   locations or issues).
3. Add these env vars in Netlify:

| Variable | Value |
|---|---|
| `EMAILJS_SERVICE_ID` | From your EmailJS service |
| `EMAILJS_TEMPLATE_ID` | The new template's ID |
| `EMAILJS_PUBLIC_KEY` | Account → General |
| `EMAILJS_PRIVATE_KEY` | Account → Security |

EmailJS rate-limits to 1 request/second — `lib/admin-digest-check.js`
paces real sends accordingly, so this only matters if you have enough
admins that it becomes noticeable (it won't, at any realistic scale
here).

**Schedule:** Fridays at 8:00am US/Eastern (`0 12 * * 5`, pinned to
EDT — drifts to 7:00am local during EST Nov-Mar).

**Testing:** `test-check-admin-digest.js` follows the same pattern as
the other test endpoints — not scheduled, gated by
`NOTIFICATION_TEST_SECRET`, defaults to dry-run, supports `&asOf=` to
preview a different date. **Unlike the other test endpoints, a real
send also requires a POST** (`&send=true` on a GET is silently treated
as a dry run, with a `note` in the response explaining why) — this
digest emails every admin at once, so it's the one test endpoint where
a plain browser reload accidentally re-triggering it for real would
actually matter. Use e.g. `curl -X POST "<url>&send=true"` to send for
real.

**Important Netlify behavior:** functions with a `schedule` set can
only be triggered by Netlify's own scheduler — visiting their URL
directly returns a 403 *before it ever reaches the function*, with
nothing in the function log. This isn't a firewall rule or anything
configurable; it's a platform-level restriction on scheduled functions
specifically. That's why the actual logic for each lives in
`lib/report-status-check.js`, `lib/mar-alert-check.js`, and
`lib/mar-reminder-check.js`, with the scheduled files as thin wrappers.

**Testing:** use the separate, non-scheduled test endpoints instead —
these are ordinary functions Netlify has no reason to block:
- `https://<your-site>/.netlify/functions/test-check-report-status?secret=...`
- `https://<your-site>/.netlify/functions/test-check-mar-medication-alerts?secret=...`
- `https://<your-site>/.netlify/functions/test-check-mar-review-reminders?secret=...`

All three require a `secret` matching a `NOTIFICATION_TEST_SECRET` env
var you set, and **default to dry-run** — they compose the exact
messages and recipient lists but never call Twilio, returning it all as
JSON so you can review before anything goes out. Add `&send=true` to
actually send for real. `test-check-report-status` also bypasses the
checkpoint-day gate (so you can test any day), while
`test-check-mar-medication-alerts` never had a gate to begin with.

`test-check-report-status` and `test-check-mar-review-reminders` also
take `&asOf=YYYY-MM-DD` to simulate running the check on a different
calendar day — useful since due dates always land on a month-end, so
"due soon" only exists in the ~8 days around an actual month boundary
and can't be faked with any Notion data on a day outside that window.
e.g. `&asOf=2026-09-23&secret=...` previews exactly what the 7-days-out
checkpoint will say, without waiting for it or touching real data.

**Schedule:** all three run at 9:30am US/Eastern (`30 13 * * *` —
Netlify cron has no DST awareness, so this is pinned to EDT; during EST
Nov-Mar it'll actually fire at 8:30am local, which is still early
enough to be a non-issue).

In addition to a sponsor's personal email+password (tied to one
location), an admin can be granted access to multiple locations, each
unlocked with that **location's own shared password** — not a personal
one. Both paths go through the same login screen and the same
email+password+SMS-OTP flow; `provider-login.js` tries the sponsor
match first, then falls back to checking whether the email belongs to
an enabled admin and the submitted password matches a location they've
been granted.

- **Sponsors** database: unchanged, one row per provider, personal password.
- **Location Access Codes** database: one row per location, a single
  shared password hash, gates entirely on being "Active."
- **Admin Accounts** database: one row per admin — their own name,
  email, and phone (for OTP), plus a comma-separated "Granted
  Locations" list. No password lives here; the location's password
  *is* the credential, and being listed as granted is what makes it
  usable for that admin.
- An admin session has no personal resident list (unlike a sponsor);
  `provider-verify-otp.js` resolves residents for that login by
  querying which resident initials actually appear in the MAR Review
  data for the chosen location — the only place per-location resident
  identity currently lives. If a location has more than one resident,
  the existing resident-picker UI (already built for Log an Event /
  MAR Review) just works without changes.

**Provisioning tools (now behind a real login):**
- `/admin/login.html` — email + password + SMS OTP, same pattern as the
  rest of the app, but a completely separate credential (env vars
  below) that only gates these tools — not tied to Sponsors or Admin
  Accounts.
- `/admin/set-provider-password.html` — set a provider's password.
- `/admin/set-location-password.html` — set or reset a location's
  shared password (also flips it to Active).
- `/admin/manage-admin.html` — look up an existing admin by email
  (pre-fills their current granted locations so removing just one is a
  single unchecked box, not retyping the whole list), or create a new
  one. Unchecking every location auto-disables that admin.
- `/admin/list-admins.html` — read-only: every admin and their granted
  locations, plus which locations currently have a password set.
- `/admin/manage-medications.html` — look up a resident's medications
  by Location + Resident Initials (both exact-match, so this avoids the
  silent-typo risk of editing Notion directly), edit any field inline,
  toggle Active to deactivate (soft delete, matching the same pattern
  as First Aid/Emergency Supplies/Physical Environment — history stays
  in Notion), or add a brand new medication at the bottom. Each
  medication also has **Times of Day** checkboxes (AM/Noon/Afternoon/PM)
  — what the Give Medications screen groups that dose under; shown for
  every medication type, though only Regular ones are actually read by
  it (PRN has no fixed schedule) — and **Effective Date**/**Termination
  Date** fields. To change a medication mid-month (or at a month
  boundary): set the current row's Termination Date to the switch day,
  then set the replacement's Effective Date to that same day, rather
  than editing the existing row's Dosage/Frequency in place (which would
  silently apply the new value to every earlier day too).

  **This is also how you add a brand-new resident to a location** —
  there's no separate "add resident" screen anywhere in this app.
  Every "active residents for this location" query (MAR Review, Annual
  Planning, Quarterly Reporting, the weekly digest, all of it) is
  derived entirely from `residentsForLocation`, which reads the
  *distinct Resident Initials with at least one medication on file* in
  the MAR database — there's no independent resident registry. To add
  someone: pick their Location, type their (new) initials, and add
  just one medication for them here. That's what makes them "exist"
  everywhere else.

  **Known gap:** a resident who genuinely takes no medications has no
  way to show up anywhere in this app as things stand — not MAR
  Review, not Annual Planning, not Quarterly Reporting. Workaround
  until/unless this gets a real fix (e.g. a resident flag independent
  of medications): add one placeholder PRN medication (e.g.
  Ibuprofen) just to get them into the system.

New env vars for the admin-tools login itself:
| Variable | Value |
|---|---|
| `SUPER_ADMIN_EMAIL` | `archera@archsupportres.com` |
| `SUPER_ADMIN_PASSWORD_HASH` | `82f6ed9a8e9a21b3d8ba37fbef89adaf90f469fd8924925dd29d8edcc5494d64` |
| `SUPER_ADMIN_PHONE` | Phone number the OTP should text — confirm/set this |

## Admin window-opened SMS alerts

Separate from both the weekly email digest and the sponsor SMS reports
— texts admins (never sponsors) the instant an Annual Planning or
Quarterly Reporting window actually opens, rather than waiting for
Friday. `lib/window-opened-alert-check.js` runs daily and, for every
resident/service, checks whether *today* exactly equals that record's
Annual Planning `windowOpenDate` (the 6-weeks-early unlock) or any of
its Quarterly Reporting quarters' due dates — both are fully
deterministic single calendar days given an Effective Date, so a daily
"does this date equal today" check needs no separate "already sent"
bookkeeping; each date can only ever equal today once.

Recipients are `recipientsForLocation` (the same helper
`mar-alert-check.js` uses) filtered to `role === 'admin'` — sponsors
are never texted by this check, matching the existing separation
between the two SMS channels. Reuses the existing `TWILIO_*` env vars;
nothing new to configure there.

**Schedule:** daily at 9:30am US/Eastern (`30 13 * * *`, same slot as
the other daily checks).

**Testing:** `test-check-window-opened-alerts.js` — not scheduled,
gated by `NOTIFICATION_TEST_SECRET`, defaults to dry-run, `&asOf=` to
simulate a different date (the main way to actually test this, since a
real window-open date only exists on the one specific day it happens
to fall on for real data). Same POST-required-for-real-sends guard as
`test-check-admin-digest.js` (`&send=true` on a GET is silently
treated as a dry run) — after the digest's duplicate-send incident,
every test endpoint capable of messaging every admin at once gets this
guard by default now, not just the one that already broke.

## Setting up event attachments (Zapier)

The file upload goes straight from the browser to a dedicated Zapier
webhook — not routed through a Netlify function — to avoid serverless
payload-size limits.

1. New Zap: trigger = Webhooks by Zapier -> Catch Hook. Copy the webhook
   URL it gives you into `ZAPIER_EVENT_WEBHOOK_URL` in Netlify.
2. Action = Google Drive -> Upload File. Map the file field to the
   webhook's incoming `file`, and the Drive filename to the incoming
   `filename` field (already built as
   `Location_ResidentInitials_EventType_YYYYMMDDHHMMSS.ext`).
3. Publish the Zap. Nothing needs to write back to Notion — the event's
   metadata (including the filename, for cross-reference) is saved to
   the Provider Event Log database separately, by `create-event-log.js`.

The file input intentionally has no `capture` attribute, so iOS/Android
show their full native picker (Take Photo, Photo Library, and — on iOS —
Scan Documents) rather than forcing straight to the camera.

**Before trying Physical Environment:** connect the Physical Environment
Master List database to your Notion integration, same as the others.
- `lib/session.js` — every function requires and validates the session
  token server-side; nothing trusts client-supplied location data

**Before trying Fire Drill Report:** connect the new Fire Drill Reports
database to your Notion integration the same way you did for Sponsors
and First Aid Supplies Master List ("..." menu -> Connections -> add
the integration matching your NOTION_TOKEN).

## Liaison App

The Liaison app is the provider app page opened at **`/liaison-app/`** (a
`netlify.toml` rewrite serves `public/provider-app/index.html`; the page
switches to liaison mode from its path and keeps its own session). A liaison
is an Admin Accounts row with **Liaison App Enabled** checked (super admin →
Manage admin account). They log in with their email and the password of any
home they are granted, get a text code, and can switch between their granted
homes from the **Home** picker. Every sponsor app screen works for the
selected home; the Liaison section above it adds:

- **On-site Visit** (once a month, covers the whole home). The phone's
  location is captured at the start and on submit and compared with the
  home's coordinates (Haversine, default 150 m radius, up to 75 m GPS
  accuracy credit, the farther reading decides). The result is recorded as
  Verified on site / Too far away / Location not shared / Home location not
  set up. Visits are never blocked, only flagged. A submitted visit sets the
  Monthly Checklist's Last Site Visit (unless that month is finalized).
- **Weekly Check-in Call** (one per home, with the sponsor or house manager):
  the short Q&A, no location check.
- **Resident Interview** links: one per resident, monthly.
- **Sponsor/DSP Questionnaire** links: one per active staff member at the
  home (ASRS People: Type Staff, Active, this Location), monthly. It is about
  the staff member, not a resident, so no resident is sent. One form serves
  both: the Questionnaire Links row with Audience Sponsor is used (a home's
  own row first, then All Homes), and the DSP row only if there's no Sponsor
  row. The response is saved as Sponsor or DSP from the person's role
  (Secondary DSP counts as DSP), with their name as Spoke With; the light
  matches on that name. With no staff on file the home gets one button that
  asks who the liaison is with. The PDF is named
  `date_Location_Name_SponsorQuestionnaire.pdf` (or `DSPQuestionnaire`).

Status lights: visit green this month / yellow if last month was done / red;
call green within 7 days / yellow on day 8 / red after; questionnaires green
this month / yellow if done last month / red.

Visits and calls can be saved and finished later. Submitted ones generate a
PDF filed to Drive under `{Location}/Liaison Visits/`.

### Notion

| Database | Purpose |
| --- | --- |
| Liaison Visits | One row per visit/call: type, spoke with, mode, answers, start/end coordinates, distance, Location Check, notes, follow-ups, PDF status/link |
| Visit Checklist Items | The questions, by Template (Sponsor Site Visit, Group Home Site Visit, Weekly Check-in Call). Type: Yes/No, Text, Per resident, Daily notes. *From App* shows app data under the question (Medical dates, Monthly reports, Training, Annual planning, Compliance overview, Medications). Edit or untick Active to change the checklist. |
| Questionnaire Links | Which Jotform opens per Audience (Resident, Sponsor, DSP). A row for a home wins over the All Homes row, so a home can have its own sponsor questionnaire. |
| Questionnaire Responses | One row per submitted questionnaire (written by the app, de-duplicated on Submission ID). |

Location Access Codes has **Home Type**, **Address**, **Latitude**,
**Longitude** and **On-site Radius (m)**. Set them on the super admin
**Home Locations** page (`/admin/home-locations.html`). "Use my current
location" while standing at the home is the easiest way, or paste
`lat, lng` from Google Maps.

### Questionnaires (Jotform → Zapier → app)

The app opens the form with a signed hidden `app_tracking` value (home,
resident, who the liaison is with, liaison, month) plus prefilled location,
resident and liaison. Each form needs a webhook (Jotform → Settings →
Integrations → Webhooks) pointing to the **asrs-questionnaires** Zap's Catch
Hook. The Zap reads the submission from the Jotform API and posts it to
`questionnaire-submitted`, which checks the signature, records the response
and files a PDF (resident interviews under
`{Location}/Residents/{Name}/Resident Interviews`, others under
`{Location}/Liaison Visits/Questionnaires`). Forms built by Jotform's AI keep generated
field names (e.g. `q26_textbox24`), so a Questionnaire Links row can list
them in **Prefill Names** (`app_tracking=q26_textbox24; location=q3_textbox1;
resident=q4_textbox2; liaison=q5_textbox3`). Each time a liaison opens a
form the app also keeps an "Opened" row in Questionnaire Responses (not
Active, holding the signed value); a submission whose tracking field came
back empty is matched to the most recent opened row for that form in the
last 14 days (and the home / resident typed on the form). A form opened
outside the app matches nothing and is skipped. A copied per-home form must
keep the webhook.

### Filing (asrs-document-filing Zap)

The app POSTs each PDF with an encrypted ticket to
`DOCUMENT_FILING_WEBHOOK_URL` (in `lib/ids.js`). The Zap trades the ticket at
`document-filing-resolve` for the folder path and filename, finds/creates the
folders under Facility Reporting, uploads, then reports back so PDF Status
becomes Saved. Workflow sources are in `zapier/`.

## Monthly Location Compliance Report and month-end close

Admin dashboard → **Reports** tab, one month at a time (defaults to last
month; Previous / Next to move).

**Location reports (ASRS-520-03).** For each granted home:
- *Current month:* **Preview (month to date)**, rebuilt every time. Anything
  not done yet but still due before the month ends is yellow, not red. Not
  for signature.
- *Ended month:* **Generate Final** builds the whole month (anything that had
  to happen and didn't is red) and saves a frozen snapshot in the Notion
  **Location Compliance Reports** table, so **Download Final** gives the
  same PDF every time. **Regenerate** rebuilds it from today's data.
  Download, upload to Drive yourself, then tick **Filed in Drive**.

The PDF (`lib/location-report.js` builds the data, `lib/location-report-pdf.js`
draws it): page 1 is the dashboard, one light per area (worst item wins;
"to answer" items don't change it); then detail tables (requirement, what
the app found, source); then findings (every red item plus every liaison
flag, with a suggested owner and fix-by date) and, on the Final, sign-off
for the Residential Liaison and the Executive Director. Areas: A emergency &
fire (fire drills, walkthrough fire/CO/exit items, emergency supplies),
B first aid & equipment, C medications (MAR review finalized in the month,
storage check), D physical environment (readings in range
and checked that month), E vehicles, F resident plans (Annual Planning incl.
Risk Protocols / Care Plans / BSP, quarterly),
G health (physical, dental, labwork, TB, flu season, reassessment after
incidents), H quality of life (resident interview, community outings,
liaison flags), I staff (training), J liaison oversight (on-site visit with
its location check, weekly calls, sponsor/DSP questionnaire), K daily
progress notes (a signed note every day, per resident), L medication
administration (every scheduled Regular dose logged, Given/Refused/Held,
every day, per resident; with refused/held counts). K and L use the same
day rules as the Compliance tab and start on the home's DPN/MAR go-live
date (Compliance tab); before it, or with none set, they read N/A. Final:
any day in the month not done is red. Month to date (through yesterday):
yesterday alone not done is yellow, an earlier missed day red. Each row
gives days completed, the missed dates and the last completed day.
M exceptional days is a record, not a check: per resident, the
definition and every day their note answered Yes, with the description,
any community outing that day and who signed the note. A resident with
none this month, or no Exceptional day question, reads N/A. Findings are
the letter after the last area (N).

Readings like temperatures are kept as the latest value, so a Final for a
month generated long after it ended can only show what is on file now (an
item checked again after the month shows as not checked that month).
Generate each Final soon after the month ends.

**Liaison flags.** In the Liaison app (Concerns → *Flag a concern*) the
liaison records a concern from an interview, questionnaire, visit or call,
and whether it was escalated to the QA/Issues log (now or later). Stored in
the Notion **Liaison Flags** table; each flag is a finding on that month's
report.

**Month-end close** (due the 15th of the next month; lights gray until the
10th, yellow the 10th–15th, red after; green when done). Kept on the existing
**QI & RM Monthly Checklists** row for the month (new columns: QI Report
Drafted / Reviewed / Signed On, QI Report By, QI Report Link):
- Location reports filed (Finals ticked Filed in Drive)
- Liaison flags decided (each escalated or marked not needed)
- QI & RM report (ASRS-620-06): drafted → reviewed at leadership → signed, and its Drive link (the QA/Issues Log review and the Risk Tracking Tool update are part of that report and its checklist)
- The Notion QI & RM monthly checklist's own Status (due the end of the month)

**Roles** (Admin Accounts → **Roles**, set on the super admin Manage Admin
page): Executive Director, Risk Manager, Program Director, Residential
Liaison. The **Risk Manager** gets a text on the 10th and 16th
(`check-month-end-close`, scheduled) when last month's close has open
items, and a month-end section at the top of the Friday digest. Report
findings name the home's Program Director / Residential Liaison holders as
suggested owners (sponsors for home items), and the sign-off lines show the
Residential Liaison and Executive Director holders. Handing a job to someone
else is ticking the role on their account.

## Access by Location (super admin)

`/admin/access.html` (linked first on Admin Tools): pick a home and see and
change everyone who can get into it. Changes save on tick.

- **Sponsor App: sponsors.** A sponsor belongs to one home: the Sponsors row's
  **Location**. They log in with their own password (Set Provider Password);
  the home comes from the row, not the password. **App access** = Provider
  App Enabled (can't be turned on before a password is set). Residents = the
  initials they record for. *Move to…* / *+ Add a sponsor* change the home.
- **Admin Dashboard.** Admin Accounts → Granted Locations. The same homes let
  the admin into the Sponsor App with that home's password (the password
  picks the home).
- **Liaison App.** Admin Accounts → **Liaison Locations**, set per home and
  independent of the admin homes; the liaison logs in with one of those
  homes' passwords. Older rows with no Liaison Locations but Liaison App
  Enabled fall back to Granted Locations.

Manage Admin Access has the same per-home checkboxes (admin homes, Liaison
homes, roles) for one person at a time, and is where new admins are added.

## What's intentionally not built yet

- **PWA icons.** `manifest.json` has an empty `icons` array — add 192px
  and 512px ASRS icon files before providers try to "Add to Home Screen."
- **Fire Drill Report and Log an Event screens** — Home screen buttons for
  these still show a placeholder alert. Next build pass.
- **Password reset self-service.** For now, resets go through the admin
  tool, matching "I provision/store one for each."

### Training home (OpalineRoad)

OpalineRoad is a practice home with two made-up residents: AS (Alex Sample) and JD (Jordan Demo). Use it to try the Provider app, the admin dashboard and the Liaison app, and to review reports, without touching real data.

- **Login:** the ASRS Training admin account (Admin Accounts) is granted only OpalineRoad, for both the dashboard and the Liaison app. Each report that is scoped by Granted Locations therefore shows the training home alone. Real accounts are not granted OpalineRoad, so their reports leave it out.
- **Agency-wide parts:** `lib/training.js` lists the training homes.
  - The QI & RM report's liaison questionnaires skip training homes.
  - A training-only account's KPIs hide the agency-wide referral pipeline, and the QI items that name no home.
  - The QI & RM report itself needs the Executive Director or Risk Manager role, which the training account does not have.
- **No texts:** the alert, reminder and text jobs list the six real homes by name, so the training home never sends texts. No sponsor record exists for it, so no weekly focus texts go out either.
- **Data:** medications (made-up, common over-the-counter items), Daily Progress Note templates, first aid, emergency supplies and physical environment lists, an annual plan and ISP outcomes are all in Notion under Location OpalineRoad. The Drive folders are under Facility Reporting/OpalineRoad.
- **Adding another training home:** add its name to `TRAINING_LOCATIONS` in `lib/training.js`, and never grant it to a real account.
