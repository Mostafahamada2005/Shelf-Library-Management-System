const functionalDetails=[
  ['FR01a','All users; no session required','Sign in using username and password. Valid credentials create a new session and open the catalogue.','POST /api/login; GET /api/me','Invalid credentials: 401 generic error. Excess attempts: 429. Foreign Origin: 403.'],
  ['FR01b','All signed-in users','Sign out. The server deletes the current session and clears its cookie; the sign-in screen returns.','POST /api/logout','Reusing the revoked cookie cannot access a protected route (401).'],
  ['FR01c','All signed-in users','Change own password using the current password and a new 12–128 character password. Revoke all sessions; require sign-in again.','POST /api/password','Wrong current password: 401. Invalid length: 400. Concurrent competing change: 409.'],
  ['FR02a','All signed-in users','Display the catalogue with title, author, total copies and currently available copies; at most 100 records.','GET /api/books','No direct anonymous catalogue access (401). Availability derives from active loans.'],
  ['FR02b','All signed-in users','Search by title or author using a query of at most 100 characters. Show matching records or an empty-results message.','GET /api/books?q=…','Search over the allowed length: 400. Search text is a bound literal, not executable SQL.'],
  ['FR03a','Student; available book','Borrow a book. Create an owner-linked loan with a due date fourteen days later and update available copies.','POST /api/borrow','No copy, duplicate active loan or three-loan limit: 409. Invalid ID: 400; missing book: 404.'],
  ['FR03b','Student (or another user’s own empty history)','View own loans with title, due date and return state; active loans first, then newest history, up to 100 records.','GET /api/loans','The student cannot request another owner’s records; the server derives user ID from the session.'],
  ['FR03c','Student; own active loan','Return an owned book. Set returned_at once, preserve the historical record and make its copy available.','POST /api/return','Other owner’s loan: 403. Already returned: 409. Missing loan: 404.'],
  ['FR04a','Librarian','Add a book with title (1–150 chars), author (1–100 chars), and 1–100 integer copies.','POST /api/books','Invalid fields/types: 400. Other roles: 403. A success creates a persistent book and audit event.'],
  ['FR04b','Librarian; existing book','Edit title, author and total copies without removing active loan history.','POST /api/books with id','Copies below active loans: 409. Unknown book: 404. Changes are transactional and logged.'],
  ['FR04c','Librarian','View up to 100 library loans, active first, and return any active loan, including a student’s loan.','GET /api/loans; POST /api/return','Only the librarian receives the all-owner view. Duplicate returns are rejected.'],
  ['FR05a','Administrator','List up to 100 accounts and create an account with a name, username, valid role and 12–128 character password.','GET/POST /api/users','Duplicate username: 409. Invalid role/fields: 400. Non-admin: 403. Responses omit password hashes.'],
  ['FR05b','Administrator; another account','Assign student/librarian/admin to another user. Log the change and revoke that user’s sessions immediately.','POST /api/role','Self-role change: 409. Invalid role: 400. Missing user: 404. Non-admin: 403.'],
  ['FR06','Administrator','Review the most recent 100 audit events, including UTC time, actor, action, target and outcome.','GET /api/audit','Non-admin: 403. No audit-edit/delete HTTP endpoint; ordinary SQL changes are blocked.'],
  ['FR07','Local operator; existing database','Run the backup CLI to write a timestamped consistent SQLite snapshot outside public files.','node backup.cjs','If no database exists, stop with a clear setup message. Snapshot preserves users/books/loans/audit and must be protected.']
];
const owasp2025=[
  ['A01:2025','Broken Access Control','P1/P3/P4; F1/F4/F5/F7/F9; T02/T04/T06','Server RBAC, owner-scoped loans, CSRF checks and restricted role changes. Implemented; tested access denials.'],
  ['A02:2025','Security Misconfiguration','HTTP/configuration; TB1–TB3; T09/T10','Fixed public-file allowlist, Host/Origin checks, loopback binding (phone mode opt-in, two-origin allowlist), CSP and camera=(self). HTTPS/OS access configuration remains a deployment gate.'],
  ['A03:2025','Software Supply Chain Failures','Node runtime, browser and project delivery files; source-to-runtime path','Two pinned runtime packages (qrcode, jsqr) locked in package-lock.json and installed with npm ci; jsqr is served from the app origin, not a CDN. Use official Node updates and trusted delivery; provenance/signing is an operator responsibility.'],
  ['A04:2025','Cryptographic Failures','P1/D1; F1/F2/F13/F14; T01/T09/T10/T12','Salted scrypt and random session tokens are implemented. The local demo has HTTP and unencrypted SQLite; real deployment requires HTTPS and encrypted storage/backups.'],
  ['A05:2025','Injection','P1–P4, browser output and D1/D2; T03/T05','Bound SQL parameters, fixed queries and textContent rendering are implemented. CSP restricts scripts; stored markup stays literal in the browser check.'],
  ['A06:2025','Insecure Design','P3 borrowing rules and P4 privilege rules; T02/T04/T11','Explicit role/ownership policy, three-loan limit, fourteen-day due dates, atomic copy checks and duplicate-loan index. Implemented and tested; threat model guides design.'],
  ['A07:2025','Authentication Failures','P1; F1/F2; D1; T01/T12','Generic login failures, password hashing, throttling, high-entropy cookie sessions, expiry and revocation. Implemented; staff MFA remains a recommended addition.'],
  ['A08:2025','Software or Data Integrity Failures','Project artifacts, P3 transactions, D3 audit and D4 restore','Transaction/unique-index safeguards and SQL audit triggers are implemented. Trusted software delivery and protected backups matter; SQL triggers do not withstand privileged file/schema edits.'],
  ['A09:2025','Security Logging and Alerting Failures','P5/D3; F8/F10/F11; T07','Security events and admin-only manual review are implemented. Automated alerting, independent log retention and operational review schedules require deployment work.'],
  ['A10:2025','Mishandling of Exceptional Conditions','HTTP error boundary, P3 transactions, P6 backup; T08/T11','Validation errors use explicit status codes; transactions roll back; unexpected HTTP errors return generic 500. Limits/timeouts bound work. Disk failure, process crashes and recovery still need operator handling.']
];
const owasp2021=[
  ['A01:2021','Broken Access Control','P1/P3/P4: RBAC, owner checks, CSRF; T02/T04/T06.'],
  ['A02:2021','Cryptographic Failures','P1 and storage: scrypt/token digests; TLS and storage encryption required for deployment.'],
  ['A03:2021','Injection','P1–P4/DFD data paths and browser output: bound SQL, safe text and CSP; T03/T05.'],
  ['A04:2021','Insecure Design','P3/P4: loan invariants, ownership and privilege rules; T02/T04/T11.'],
  ['A05:2021','Security Misconfiguration','HTTP/static files and OS setup: Host/Origin/CSP/loopback; protect data and backup directories.'],
  ['A06:2021','Vulnerable and Outdated Components','Runtime/delivery: maintain Node.js and browser versions; two pinned runtime packages (qrcode, jsqr) — review with npm audit when updating.'],
  ['A07:2021','Identification and Authentication Failures','P1/D1: password/session controls, throttling and revocation; T01/T12.'],
  ['A08:2021','Software and Data Integrity Failures','Runtime/source trust and protected backup restoration; transactions and audit-table safeguards support record integrity.'],
  ['A09:2021','Security Logging and Monitoring Failures','P5/D3: event recording/manual review; off-host retention and alerts are deployment additions.'],
  ['A10:2021','Server-Side Request Forgery (SSRF)','No current outbound-fetch feature: no URL import, proxy, webhook or external API. Keep this absent or restrict/validate egress if later introduced.']
];
const topFive=['T04','T01','T02','T08','T03'];
module.exports={functionalDetails,owasp2025,owasp2021,topFive};
