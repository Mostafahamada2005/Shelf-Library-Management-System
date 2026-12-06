# Shelf 2 — project review and implementation notes

## Analysis of the supplied project

The original project already had server-side username/password sign-in, generated demo accounts, roles, a searchable catalogue, a three-book borrowing limit, fourteen-day loans, returns, librarian book editing, administrator account/role management, password changes, backups and an append-only audit log. Its main gaps were student self-registration, discovery beyond search, reading support, reservations, collaboration, physical book locations, and issue tracking. The UI placed most activity in plain list screens and had no personal overview.

The update keeps the existing Node.js and SQLite structure and introduces a feature module rather than replacing the application with a static mockup.

## Changes

- `app/server.cjs`: public student registration, authenticated QR generation, feature routing, queue enforcement during borrowing and cleanup after role changes.
- `app/features.cjs`: persistent saved books, holds, reading progress, renewals, purchase requests/votes, groups/membership/notes, issue reports, shelf locations, reading metadata and staff-confirmed handovers.
- `app/public/index.html`: registration, overview, community, reports and catalogue filtering controls.
- `app/public/client.js`: interactive feature workflows, recommendations and dialogs connected to the API.
- `app/public/style.css`: responsive green-and-paper visual refresh, dashboard cards, catalogue rows, filters, progress bars and dialogs.
- `app/package.json` and `package-lock.json`: pinned QR generation runtime dependency and a DOM test development dependency.
- `app/Start Library.cmd`: installs runtime dependencies on the first run and reports installation failure clearly.
- `app/test/features.test.cjs`: new API/security/feature tests.
- `app/test/ui.test.cjs`: DOM integration smoke test exercising the actual client with the running API.

## Data and compatibility

New tables are created with `CREATE TABLE IF NOT EXISTS`; existing user, book, loan, session and audit tables are preserved. Existing data is not reset. A unique row per loan limits renewal to once. Unique user/book rows prevent duplicate saves and holds; unique user/request rows prevent duplicate votes. Book topic metadata is seeded only for matching sample titles, without overwriting later librarian edits. No real shelf positions are invented.

The new archive excludes runtime databases, demo passwords, backups, installed packages and temporary test directories. Run `npm ci` after extraction or use the Windows launcher. The lockfile supports reproducible package installation.

## Security considerations addressed

- Registration validates input, normalizes usernames, hashes passwords with the existing scrypt routine, rate-limits attempts and fixes the role to student.
- New writes use the existing same-origin and CSRF checks, parameterized SQL and transaction wrapper, which rechecks live sessions after asynchronous body reads.
- Reading progress, saved books, personal holds, student reports and handover requests are scoped to their owner. Librarians receive the handover queue they must manage; report access is explicitly granted to staff.
- Group notes require membership; group discovery is intentionally visible to signed-in accounts.
- Staff-only actions enforce server-side roles. Changing a role revokes sessions, releases holds and cancels pending handover requests.
- Queue checks and loan creation execute in the same transaction. Multiple available copies can be claimed by the corresponding next readers.
- Pickup confirmation rechecks requester role, availability, queue priority, duplicate loans and the three-loan limit. Return confirmation requires an active loan. Repeated confirmation is rejected.
- Dynamic UI content is built with DOM elements and `textContent`; user text is not inserted as HTML.
- QR codes are generated locally, so no external QR service receives book URLs or session data.

## Verification

See `Shelf_2_Test_Results.txt` for the actual final automated run. It includes all supplied security suites, new feature cases and the DOM integration test.

The DOM smoke test exercises registration, login, overview rendering, catalogue filtering, saving, QR markup, progress editing, borrowing, renewing, recommendation display, group creation, purchase suggestions and report submission. API tests separately check QR SVG output, private data isolation, role enforcement, queue order, multiple available copies, renewal limits, membership, votes, issue responses, handover confirmation/cancellation and reading metadata validation.

A graphical browser preview could not be completed: the available local browser could not launch in this execution environment, and the separate browser could not connect to the workspace's localhost server. DOM and API tests passed, but rendered desktop/mobile appearance and real-camera QR decoding still require a visual/manual check. No new screenshots or successful graphical-browser results are claimed.

The historical PDFs, Word report, screenshots, verification files and `Shelf_STRIDE_2016.tm7` are retained unchanged. They are not current proof for the expanded feature set. This addendum documents the new access boundaries; it does not claim a new Burp/ZAP scan, revised native STRIDE model, or a penetration test.

## Current limits

The app is a local demonstration with an internet connection needed for initial package installation. Personal accounts use local credentials, not Google/Microsoft login. Reminders are in-app, recommendations use catalogue keywords and reading-level metadata, and the locator is schematic. Progress and badges are self-reported. Reservations have no automatic expiry. Ordinary original Borrow/Return actions coexist with the staff-confirmed QR workflow. Production hosting, recovery email, verified institutional registration and external notification delivery are outside this update.
