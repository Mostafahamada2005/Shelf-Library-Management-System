# Shelf 3 — review and verification

The supplied Shelf 2 application had secure authentication, catalogue search, loans/returns, reservations, progress, groups, voting, issue reports and a responsive green interface. This update connects library use to coursework, research and physical study spaces, and adds operational tools for staff.

## Implementation

- `app/study.cjs` adds parameterised, authenticated API workflows and additive SQLite tables for courses, enrolments, plans, rooms/bookings, private research, publication metadata, preferences, support tickets, consultation slots, donations, inventory audits and library cards.
- `app/server.cjs` routes the new API and serves `study.js`. Existing original and Shelf 2 endpoints remain available.
- `app/public/study.js` implements the new screens, dedicated book details, editorial covers, citation/text exports, staff tools and explanatory recommendations.
- Existing `client.js` and `index.html` integrate the new navigation, bookshelf filters, personalisation and role-specific home screens. CSS introduces the literary-journal design with responsive rules and accessibility settings.
- Schema creation is additive (`CREATE TABLE IF NOT EXISTS`). Existing accounts, books, loans and historical data are preserved. New tables start empty until actual information is entered by staff/users.

## Security and correctness

New writes reuse same-origin, CSRF, body-size and request-rate controls. Transactions recheck live sessions after asynchronous request-body reads. Private research, plans, preferences, tickets, donations and consultations are filtered by owner; staff-only inventory, member lookup and demand data enforce server-side roles. Staff can access operational booking and request records as required by their workflow.

Room bookings enforce capacity, time bounds and transactional overlap checks. Booking cancellation/check-in checks ownership; no-show release uses a 15-minute window. Consultation slots reject overlap and duplicate reservations. Checkout/return batches validate every selected record and roll back the entire batch on an invalid item, while preserving queue order and the three-book limit.

Digital access URLs require HTTPS and an access-rights description. UI data uses DOM nodes/textContent. Library-card tokens are random, per-account identifiers; they never grant a login session, and their lookup requires staff authentication. Donations require acceptance before receipt/cataloguing and prevent repeated catalogue insertion. Inventory counts can be corrected without duplicating a book scan in the same audit.

Citation templates preserve missing-data warnings. Recommendation explanations state the actual rule used. Counts used in demand dashboards are clearly described as indicators, not forecasts from a predictive model.

## Validation

The final run in `Shelf_3_Test_Results.txt` includes the original security suites, Shelf 2 tests, new study/management API cases and a DOM integration smoke test. New cases cover course permissions/enrolment, private notes/plans, room conflicts and no-shows, unsafe digital links, citation warnings, preferences, staff-only card lookup, atomic batch checkout/return, exclusive consultations, donation states and inventory access.

The DOM smoke test exercises the actual client connected to the server, including personal registration, sign-in, browsing, saves, dedicated book details, progress, renewal, groups, reports, the new course/space/workspace/preferences/card screens, and the separate staff home and management screens.

A graphical browser could not be launched/reach localhost in the available environment during the prior visual verification attempt. This update includes responsive CSS and DOM/API validation; it does not claim completed rendered desktop/mobile checks, camera-scanning tests, a new penetration test or new ZAP/Burp results. Historical screenshots and the native STRIDE file remain unchanged and are not evidence for the new features.

## Packaging

Node.js 24 is required. `npm ci` installs pinned runtime and test dependencies. The Windows launcher installs runtime dependencies on first run. The ZIP excludes database contents, generated passwords, backups and node_modules. `START_HERE.md` and `Shelf_3_Feature_Guide.md` explain configuration and limitations.

## Shelf 3.1 update (December 2026)

### Implementation

- `app/circulation.cjs` adds:
  - waiting-list pickup windows;
  - the overdue borrowing block;
  - fines with librarian settlement;
  - lost and damaged outcomes linked to loans.
- `app/catalogue.cjs` and `app/catalogue-data.cjs` add:
  - the book database (`book_info`: ISBN, description, date added, withdrawn) and a 72-title starter catalogue;
  - full add and edit;
  - all-or-nothing CSV import, plus withdraw and restore;
  - ratings and reviews, in-app notifications with due-soon and overdue reminders, and the staff overdue report.
- `app/server.cjs` adds:
  - opt-in phone (LAN) mode, with QR codes that use the computer's Wi‑Fi address;
  - the `/vendor/jsqr.js` scanner library;
  - admin password reset and account disable.
- `app/public/extras.js` adds:
  - the notification bell and deep links (`/?book=`, `/?card=`);
  - the camera, photo and typed QR scanner;
  - CSV import and export with formula-injection protection;
  - due-date calendar (`.ics`) export.
- **Flow fixes:**
  - Every pop-up form that contained a text box crashed. This was an existing bug, now fixed.
  - Buttons now follow the book and loan state.
  - Navigation is filtered by role, so staff and admins no longer see student-only pages.
  - QR codes are clickable and show their link.

### Security

- **New attack surface:** five issues were found during the feature review and fixed:
  - per-host Origin checks in phone mode;
  - CSV formula injection;
  - disabled-account enumeration and session persistence;
  - scanned-URL redirects;
  - partial imports.
- **Accepted risk:** plain HTTP on Wi‑Fi in phone mode is a documented risk.
- See Controls 9–13 in `01_Security_Implementation_Documentation.md` and Section 6 of `03_Vulnerability_Assessment_Report.md`.

### Validation

- **Automated tests:** 64 of 64 pass (`Shelf_3_1_Test_Results.txt`). A test decodes a server-generated QR code with the scanner library. The photo decoder was also checked in the browser against the server's QR image.
- **Browser checks:** the app was exercised in a Chromium browser as student, librarian and admin, clicking every button, with no JavaScript errors.
- **Screenshots:** the screenshots in `submission/screenshots/` were retaken from Shelf 3.1.
- **Not done:** live camera scanning was not tested, because the test browser blocks the camera. ZAP and Burp scans were not repeated.
