# Demonstration guide

## Five-minute walkthrough

Before starting, right-click the project ZIP and choose **Extract All**. Wait until all files are extracted, then open the extracted `app` folder. Running the launcher from inside the ZIP preview causes a missing `server.cjs` error. For the full timed script, see `06_Live_Demonstration_Script.md`.

1. Start `app/Start Library (phone access).cmd`, or `app/Start Library.cmd` if no phone is needed. Open `http://localhost:3000` and use the generated account details shown in the terminal or in `app/data/demo-accounts.txt`.
2. **As student:**
   - Search for *Clean Code* among the 72 books, borrow it, and open **My loans**.
   - Check the due date and return the book.
   - Mention the three-book limit, the fourteen-day loan period, and that an overdue book blocks new borrowing.
   - Rate the book you borrowed.
3. **QR code:** open a book page and scan its QR code with a phone on the same Wi‑Fi. The book opens on the phone. On the laptop, use **Scan a QR code** with the camera, a photo, or by pasting the link.
4. **Sign out, then as librarian:**
   - Use **Add a book**: title, author, ISBN, copies and shelf location.
   - Show **Import CSV / Export CSV**, **Withdraw from collection** and the **Overdue loans** report.
   - The librarian can return a student's active loan.
5. **Sign out, then as admin:**
   - Open **Accounts**, create a second student, and show the role selector.
   - Show **Reset password** and **Disable account**. Each one ends that account's sessions immediately.
   - Your own account cannot be demoted, reset or disabled here.
6. Open **Activity log**. Show sign-ins, borrowing, returns, account changes and denied requests. Sign out.
7. Show the report's DFD, risk matrix, top five threats and architecture. If asked for evidence, run `npm test` from the `app` directory: 64 tests, all passing.

## Answers to likely questions

**Why this application?** It is small enough to explain and demonstrate, yet it has sensitive identities, ownership rules, multiple roles, shared inventory, and audit records. These provide meaningful examples for every STRIDE category.

**What is the difference between authentication and authorization?** Authentication establishes who signed in. Authorization checks what that user may do, including whether a particular loan belongs to them. Hiding a button is insufficient; the server enforces both.

**What does the DFD show?** Actors, logical processes, logical data stores, and numbered data flows. P1–P5 execute in one Node.js process. D1–D3 are table groups in one SQLite file. P6 is the manual backup CLI.

**Why isn't the browser trusted?** A user can modify requests, IDs, and roles. The server validates input and derives the caller's role and identity from its stored session, never from submitted role or owner fields.

**Why are the highest risks privilege escalation and account takeover?** Either can give an attacker the rights of a powerful user. The remaining top five risks cover private-loan access, service exhaustion, and database injection.

**Are the threats confirmed vulnerabilities?** No. They are design-level abuse scenarios and the weaknesses that would enable them if controls were missing. Automated checks exercise implemented protections; deployment controls are identified separately.

**Why hash passwords instead of encrypting them?** The app only needs to verify passwords, not recover them. Salted scrypt makes offline guessing more expensive. Ordinary SHA-256 is used only for high-entropy session tokens, not passwords.

**How does borrowing avoid a race condition?** A BEGIN IMMEDIATE transaction groups availability checks, loan creation, and its audit record. A unique index also blocks duplicate active loans. A concurrent-last-copy test confirms only one borrower succeeds.

**Is the audit log immutable?** It is append-only for ordinary database operations because triggers block updates and deletes. A machine administrator can still change the SQLite file or schema; stronger production protection needs separate restricted logging.

**Is everything encrypted?** No. Passwords are hashed; local session tokens are stored as SHA-256 digests. Local HTTP and SQLite files are not encrypted. The production architecture adds HTTPS and encrypted, access-controlled storage. These are documented deployment requirements, not falsely claimed prototype features.

**Where are the extra instructor checklist items?** `Checklist_Coverage.md` maps every screenshot line to the updated report. The detailed functional requirements, borrowing/return flowchart, threat IDs on the risk matrix, and OWASP Top 10 diagrams are included. The cover has an explicit Group name field.

**Which OWASP Top 10 edition is used?** The report supplies separate 2025 and 2021 diagrams and complete category tables. Their numbering is different. A10:2021 is SSRF; A10:2025 concerns exceptional conditions. The app has no outbound URL-fetch feature, so SSRF is explicitly reviewed as outside its current feature set.

**How do the QR codes work, and are they safe?**
- **What a QR code holds:** a book's QR code contains a link such as `http://<laptop Wi‑Fi address>:3000/?book=12`.
- **Phone mode:** the server accepts exactly two addresses, localhost and that private Wi‑Fi address. Any other Host header gets 421, and writes must come from the address that served the page.
- **Scanning:** the in-app scanner never follows a scanned URL. It extracts only a book ID or card token, and the server revalidates it.
- **Encryption:** traffic over Wi‑Fi is plain HTTP, so this is a documented demo-only risk. A real deployment needs HTTPS.

**Why can the camera be used, if the Permissions-Policy used to block it?** The policy is now `camera=(self)`. Only Shelf's own pages can ask for the camera, the browser still prompts the user, and microphone and location stay blocked.

**What stops a bad CSV import?**
- Import is librarian-only.
- Each request runs in one transaction and validates every row. One bad row rejects the whole request with "Row N: …".
- Exports escape cells that start with `= + - @`, so spreadsheet formulas cannot run.

**What remains before real deployment?** HTTPS, secure cookies, OS access permissions, storage/backup encryption, off-host protected logs, monitoring, distributed-DoS protection, and a proper privileged-account provisioning process. MFA is a sensible further improvement for staff.

## Before submitting

- Add the student names, IDs, group/section, and university to the cover.
- Follow any additional instructions your instructor gave outside the supplied PDF.
- Submit the PDF and, if requested, the source ZIP. The Word copy and diagrams are available for edits.
