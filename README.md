# Shelf 3 — Your Reading & Study Space

Read `START_HERE.md` to run the application. This release adds course shelves, assignment plans, research folders and citations, room bookings, digital library cards, edition metadata and alternatives, accessibility preferences, research consultations, demand analytics, inventory scans and donation management. The interface now uses a literary-journal style with ivory, charcoal, olive and terracotta, typographic book covers, bookshelf/list browsing, dedicated book pages, and separate student/staff home screens.

Current documentation: `submission/Shelf_3_Feature_Guide.md`, `submission/Shelf_3_Review.md`, `submission/Shelf_3_Test_Results.txt`. Earlier reports and threat models below are historical.

**Circulation update:** waiting-list pickup windows (3 days), an overdue-borrowing block, fines with librarian settlement, and lost/damaged outcomes linked to the reader's loan. See "Circulation rules" in `submission/Shelf_3_Feature_Guide.md`; all 53 tests pass (`submission/Shelf_3_Circulation_Test_Results.txt`). Existing databases are upgraded automatically on the next start.

**Version 3.1 update:**
- **QR codes:** QR codes now open the right book or card on a phone. Use `app/Start Library (phone access).cmd`.
- **Scanner:** a built-in camera scanner, with a typed fallback.
- **Book database:** a starter book database of 72 titles, with ISBN, description, review and withdrawal records. Librarians can add and edit books and import or export the catalogue as CSV.
- **Reader features:** ratings and reviews, in-app notifications, due-date calendar export, and new arrivals, most borrowed and top rated lists.
- **Staff and admin tools:** an overdue report, password reset and account disable for admins.
- **Fixes:** several flow fixes, including a crash in every pop-up form that had a text box.

See "Version 3.1" in `submission/Shelf_3_Feature_Guide.md`. All 64 tests pass (`submission/Shelf_3_1_Test_Results.txt`).

---

# Shelf 2 — updated library management system

**Start with `START_HERE.md`.** This version adds personal account registration, a new dashboard and responsive design, waiting lists, QR handover requests, shelf locators, reading progress, recommendations, study groups, purchase voting, badges, insights, renewals and lost/damaged reports.

Current documentation: `submission/Shelf_2_Feature_Guide.md`, `submission/Shelf_2_Review.md` and `submission/Shelf_2_Test_Results.txt`. The earlier reports, screenshots and threat model below are retained as historical v1 materials.

---

# Shelf: Security in Software Engineering project

A small working Online Library Management System and a report covering all nine checkpoints in **Security in SE.pdf**. The report describes this actual application, including the limits of the local demonstration.

The additional instructor screenshot is also covered: explicit untrusted browser labels, fifteen detailed functional requirements, a borrowing/return flowchart, top-five risk IDs positioned on the matrix, a Group name cover field, and separate OWASP Top 10:2025 and Top 10:2021 flow diagrams with complete category mappings. See `submission/Checklist_Coverage.md` for exact report locations. The official group name and other cover details are still awaiting user input.

## Start the application

1. **Extract the entire ZIP first.** Right-click `Library_Project_Submission.zip`, choose **Extract All**, and select a folder on D: (for example, `D:\Codex\Projects\Shelf`). Wait for extraction to finish. Launching the CMD file from the ZIP preview copies only that file to a temporary folder, causing a missing `server.cjs` error. Keep the extracted folders together.
2. Install **Node.js 24 LTS** if necessary. The updated project was tested with Node.js **24.22.3**. Node's built-in SQLite may display an experimental-feature warning on that version; it does not prevent the app from running.
3. In the **extracted folder**, open **app/Start Library.cmd**. Alternatively, open a terminal in the extracted `app` folder, run `npm ci`, then `npm start`. The Windows launcher installs runtime packages automatically.
4. Visit **http://localhost:3000** (use `localhost`, rather than `127.0.0.1`, because the app verifies its Host and Origin).
5. On the first run, the terminal prints randomly generated passwords for `student`, `librarian`, and `admin`. They are also saved in **app/data/demo-accounts.txt**. Keep that file private. Sign in and use **Change password** to replace each demonstration password.
6. Keep the server window open while using the app. Press **Ctrl+C** to stop it. Books, accounts, loans, and audit events persist across restarts.

In Shelf 2, the first setup needs an internet connection to install dependencies using `npm ci` (or automatically through the Windows launcher). Later runs work locally without external services. No separate database installation is needed. The first run creates a SQLite database on the same drive as the project.

## Deliverables

- `submission/Library_Security_Report.pdf`: submission report.
- `submission/Library_Security_Report.docx`: editable copy of the report.
- `submission/Library_Security_Report.html`: self-contained browser/print copy.
- `submission/diagrams/`: DFD and secure architecture as SVG and PNG files.
- `submission/screenshots/`: real browser screenshots of the working app.
- `submission/Verification_Results.txt`: security tests and browser results.
- `submission/Checklist_Coverage.md`: every screenshot item mapped to its report page and evidence.
- `submission/Comparison_Review.md`: comparison with the friend's report and findings fixed during the final review.
- `submission/Demo_Guide.md`: a short walkthrough and likely presentation questions.
- `app/`: implementation and automated security tests.
- `work/`: report generation and verification scripts; temporary databases are excluded from the submission ZIP.

The report's cover has blank student names, IDs, group/section, and university fields because those details have not been supplied. The course brief supplies no required file format, page limit, source-code requirement, or presentation requirement; PDF, Word, and runnable source are included for convenience. Add any extra instructions your instructor communicated separately.

## Features and roles

| Action | Student | Librarian | Administrator |
|---|---|---|---|
| Sign in/out and change own password | Yes | Yes | Yes |
| Search catalogue | Yes | Yes | Yes |
| Borrow books | Yes | No | No |
| View loan history | Own | All | Own (normally empty) |
| Return books | Own | Any active loan | No |
| Add/edit books and copy counts | No | Yes | No |
| Create users and change other users' roles | No | No | Yes |
| View audit log | No | No | Yes |

Administrators manage identities; librarians manage circulation. This separation is deliberate. An administrator can grant librarian privileges to another account, so the administrator role still has substantial power. A user cannot change their own role. Changing another user's role signs that user out immediately.

Loans last fourteen days, with a maximum of three active loans per student. Duplicate active loans for the same student/book are blocked. Copy counts cannot fall below active loans. Catalogue, user, loan, and audit views show up to 100 records: this is a small course prototype, not a large-library system. Loan lists put active loans first so a long history cannot hide a student's unreturned books. Staff permission and session validity are rechecked immediately before writes, including requests that began before logout or a role change.

## Verification

From the `app` directory run:

```powershell
node --test test/security.test.cjs test/review-security.test.cjs
```

The tests use ports 3101 and 3150 and create isolated databases under the project's `work/test-data` and `work/review-test-data` directories. Stop other processes using those ports before running them. They never modify the normal demonstration database. The review suite checks requests already in progress during logout, role revocation and expiry, malformed JSON recovery, and active-loan visibility beyond the history limit.

The browser verification uses an existing Playwright installation on this machine; Playwright is not an application dependency. Its recorded results and screenshots are included, so it is not needed to run or submit the app. The helper's absolute browser/tool paths are machine-specific.

## Back up and restore

Run `node backup.cjs` from `app` (or `npm run backup`). It creates a consistent SQLite snapshot under `app/backups`, outside the web-served files. Snapshots contain personal data and password hashes and are **not encrypted by this script**. Protect them with operating-system permissions and encrypted storage.

To restore, stop the app, preserve the existing `app/data` directory separately, and use the chosen snapshot as `app/data/library.sqlite` in a **fresh data directory**. Do not reuse old WAL/SHM files with a restored snapshot. Before restarting, invalidate restored sessions with:

```powershell
node -e "const {DatabaseSync}=require('node:sqlite'); const db=new DatabaseSync('data/library.sqlite'); db.exec('DELETE FROM sessions'); db.close();"
```

The original generated-password file may be outdated after password changes. Use the current account passwords. A backup does not reset passwords. Verify accounts, book counts, loan state, and audit records after restoring.

## Deployment controls and limits

The default server binds only to **127.0.0.1**. HTTP is used only for the local demonstration. Before serving real users across a network, configure a trusted HTTPS reverse proxy and set:

```powershell
$env:APP_ORIGIN = 'https://your-library.example'
$env:APP_SECURE_COOKIES = '1'
node server.cjs
```

Replace the example domain with the real address. Preserve that exact Host header at the proxy and leave Node bound to loopback. Secure-cookie mode adds `Secure` and HSTS, but **does not itself provide TLS**. Do not set an HTTPS origin without a real TLS-terminating proxy.

Restrict the data and backup directories to the service/operator accounts using OS permissions; use encrypted storage and encrypted off-device backups. The three DFD data stores are logical table groups in **one SQLite file**. Their separation is not an independent security boundary. Audit triggers prevent ordinary SQL UPDATE/DELETE, but an OS administrator or a compromised database process can alter the file or schema. Off-host protected logging is a deployment improvement.

The app has local request throttling, 8 KiB JSON body limits, input bounds, and timeouts. These controls do not stop distributed denial of service. Production requires proxy-level limits and monitoring. The app records events but has no automated alerting, MFA, password-reset flow, public registration, uploads, payments, or external integrations.

The first-run password file is a local demo convenience and is not a production account-provisioning mechanism. Remove it after safely provisioning and changing the credentials. No passwords or runtime database files are included in the submission ZIP; fresh accounts are generated when it is first run.
