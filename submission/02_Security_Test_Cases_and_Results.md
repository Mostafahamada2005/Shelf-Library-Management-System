# Security Test Cases and Verification Results
**Course:** Security in Software Engineering  
**Supervision:** Dr. Manar Hafaz | Eng. Nada Amr Shaheen  
**System:** Shelf — Online Library Management System  
**Test Suite:** `app/test/next-submission-security.test.cjs` + `app/test/security.test.cjs` + Shelf 3.1 `app/test/catalogue.test.cjs` (full suite: 64 tests, all `app/test/*.test.cjs`)  
**Last run:** 6 December 2026, Node.js 24.22.3 — 64 passed, 0 failed  

---

## 1. Overview

This document presents the test cases, methodology, attack payloads, and test execution results for the security evaluation of **Shelf**. Testing was executed locally against `http://localhost:3000` (and isolated test ports 3101, 3150, 3180) following the **OWASP Web Security Testing Guide (WSTG v4.2)**.

All test categories specified in **Part 2 of the Next Submission brief** were tested and verified.

---

## 2. Security Test Matrix (Part 2 Mapping)

| Test ID | Category | Target / Route | Attack Payload / Action | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|---|
| **TC-SEC-01** | **SQL Injection** | `GET /api/books?q=...` | `' OR '1'='1`, `'; DROP TABLE users; --` | 200 OK, payload treated as literal search string; DB intact. | Empty list / exact match; users table untouched. | **PASS** |
| **TC-SEC-02** | **SQL Injection** | `POST /api/books` | Title: `Book' UNION SELECT 1,2,3--` | 200 OK, title stored as literal text without SQL execution. | Stored safely via prepared statement. | **PASS** |
| **TC-SEC-03** | **XSS (Stored)** | `POST /api/books` | `<script>alert("XSS")</script>`, `<img src=x onerror=alert(1)>` | 200 OK, saved as text; rendered in UI via `textContent`; script blocked. | Rendered as text; CSP `script-src 'self'` blocks execution. | **PASS** |
| **TC-SEC-04** | **XSS (CSP)** | All Endpoints | Inline script injection / evaluation | CSP header enforces `script-src 'self'`; disallows inline/eval scripts. | CSP header verified; no `unsafe-inline` or `unsafe-eval`. | **PASS** |
| **TC-SEC-05** | **Authentication** | `POST /api/login` | Non-existent user vs Wrong password on existing user | 401 Unauthorized with identical generic error message. | Identical error: *"Username or password is incorrect."* | **PASS** |
| **TC-SEC-06** | **Authentication** | `POST /api/password` | New password < 12 characters (`"short"`) | 400 Bad Request: *"Use a password with 12 to 128 characters."* | 400 Bad Request; password rejected. | **PASS** |
| **TC-SEC-07** | **Authentication** | `POST /api/login` | Repeated invalid login attempts (>10/min per IP, >5/min per account) | 429 Too Many Requests with `Retry-After: 60` header. | Throttled on 11th request; returns 429. | **PASS** |
| **TC-SEC-08** | **Authorization / RBAC** | `POST /api/books` | Student session calling librarian endpoint | 403 Forbidden; audit event `access_denied` logged. | 403 Forbidden; action blocked and audited. | **PASS** |
| **TC-SEC-09** | **Authorization / RBAC** | `GET /api/audit` | Student / Librarian session calling admin endpoint | 403 Forbidden; sensitive audit logs hidden. | 403 Forbidden; audit records shielded. | **PASS** |
| **TC-SEC-10** | **Authorization (IDOR)** | `POST /api/return` | Student B attempting to return Student A's active loan | 403 Forbidden: *"You do not have permission for this action."* | 403 Forbidden; IDOR attempt denied and logged. | **PASS** |
| **TC-SEC-11** | **Session Management** | `POST /api/logout` | Session token reuse after logout | 200 OK on logout; subsequent request with token returns 401. | Session row deleted from DB; subsequent calls fail. | **PASS** |
| **TC-SEC-12** | **Session Management** | All Endpoints | Database session inspection for plaintext tokens | Raw 32-byte tokens must not exist in `sessions` table. | Stored exclusively as SHA-256 digests. | **PASS** |
| **TC-SEC-13** | **Input Validation** | `POST /api/books` | Negative copies (`copies: -5`), Zero copies, `copies: 101` | 400 Bad Request; validation rejects out-of-range quantities. | 400 Bad Request; database constraints protected. | **PASS** |
| **TC-SEC-14** | **Input Validation** | `POST /api/books` | Oversized title > 150 characters (`"A" * 151`) | 400 Bad Request; rejects overlong input. | 400 Bad Request; bounded properly. | **PASS** |
| **TC-SEC-15** | **Input Validation** | `POST /api/books` | Payload > 8,192 bytes (8 KiB DoS payload) | 413 Payload Too Large; stream aborted. | 413 Payload Too Large; server remains responsive. | **PASS** |
| **TC-SEC-16** | **CSRF Testing** | `POST /api/borrow` | State change request without `X-CSRF-Token` header | 403 Forbidden; request rejected. | 403 Forbidden; no state change occurs. | **PASS** |
| **TC-SEC-17** | **CSRF Testing** | `POST /api/borrow` | Forged / invalid `X-CSRF-Token` header | 403 Forbidden; audit event `csrf_denied` logged. | 403 Forbidden; denied and logged. | **PASS** |
| **TC-SEC-18** | **CSRF Testing** | `POST /api/borrow` | Request with cross-site `Origin: https://attacker.example` | 403 Forbidden: *"This request must come from the library application."* | 403 Forbidden; foreign origin blocked. | **PASS** |
| **TC-SEC-19** | **File Upload / Boundary** | `POST /api/books` | Multipart upload `multipart/form-data` with PHP webshell payload | 415 Unsupported Media Type: *"Send JSON data."* | 415 Unsupported Media Type; rejected. | **PASS** |
| **TC-SEC-20** | **File Upload / Path Traversal** | `GET /data/library.sqlite`, `/../server.cjs` | Path traversal to read server code or database file | 404 Not Found; access denied by static routing allowlist. | 404 Not Found; private assets shielded. | **PASS** |

### Shelf 3.1 additions (`app/test/catalogue.test.cjs`)

| Test ID | Category | Target / Route | Attack Payload / Action | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|---|
| **TC-SEC-21** | **SQL Injection** | `GET /api/books?q=` (extended search over ISBN, publisher, description) | `' OR 1=1 --` | Treated as literal text; no rows. | Empty result; named bound parameters `:q`/`:staff`. | **PASS** |
| **TC-SEC-22** | **Authorization / RBAC** | `POST /api/catalogue/book` | Student and admin attempt to create a book | 403 for both (separation of duties). | 403 / 403. | **PASS** |
| **TC-SEC-23** | **Input Validation / Mass Assignment** | `POST /api/catalogue/book` | Bad ISBN `12345`; floor without aisle/shelf; extra field `role:"admin"`; duplicate title+author | 400 / 400 / 400 / 409. | As expected; nothing stored. | **PASS** |
| **TC-SEC-24** | **Input Validation / Integrity** | `POST /api/catalogue/import` | Batch with one invalid row (`copies:0`); 501 rows; student caller | 400 *"Row 2: …"* and **no** rows written; 400; 403. | Book count unchanged after the failed import. | **PASS** |
| **TC-SEC-25** | **Business Logic** | `POST /api/catalogue/withdraw`, `/api/borrow`, `/api/hold` | Withdraw while on loan; borrow or reserve a withdrawn title | 409 while on loan; holds cancelled and readers notified; borrow/hold of withdrawn book 409. | As expected; hidden from students, visible to staff. | **PASS** |
| **TC-SEC-26** | **Authorization (IDOR) / XSS** | `POST /api/catalogue/review`, `review-remove` | Review without borrowing; rating 6; `<b>` markup; another reader removes a review | 403; 400; stored as literal text; 403. Staff removal 200. | As expected; one review per reader (upsert). | **PASS** |
| **TC-SEC-27** | **Authorization (IDOR)** | `POST /api/notifications/read`; `GET /api/catalogue/overdue` | Reader marks another reader's notification; student opens staff overdue report | Other reader's notice stays unread; 403. | As expected; reminders sent once each. | **PASS** |
| **TC-SEC-28** | **Authentication / Account Lifecycle** | `POST /api/users/reset-password` | Short password; librarian caller; admin resets own account; valid reset | 400; 403; 409; 200 and old session ends. | As expected. | **PASS** |
| **TC-SEC-29** | **Authentication / Enumeration** | `POST /api/users/status`, `POST /api/login` | Admin disables self; disable a user; login with correct vs wrong password | 409; session ends at once; correct password → 403 *"disabled"*, wrong → generic 401. | As expected; re-enable restores sign-in. | **PASS** |
| **TC-SEC-30** | **Security Headers** | `GET /`, `/extras.js`, `/vendor/jsqr.js` | Inspect Permissions-Policy and served scanner assets | `camera=(self)`; scripts served from own origin as JavaScript. | As expected. | **PASS** |
| **TC-SEC-31** | **QR Integrity** | `qrcode` → `jsQR` | Render a server QR to pixels and decode | Decoded text equals the book link. | Exact match. | **PASS** |
| **TC-SEC-32** | **Host / Origin (phone mode)** | LAN origin + `localhost` | Login via both addresses; LAN host with `localhost` Origin; `Host: evil.example` | 200 / 200; 403 crossed origin; 421 foreign host; QR links use LAN origin. | As expected. | **PASS** |

---

## 3. Automated Test Execution Evidence

### Part 2 Test Suite (`app/test/next-submission-security.test.cjs`)
```text
✔ 1. SQL Injection Testing — Query parameters & mutation bodies use prepared statements (3213.7119ms)
✔ 2. Cross-Site Scripting (XSS) Testing — Stored payloads treated as literal text; strict CSP (31.5276ms)
✔ 3. Authentication Testing — Generic errors, scrypt hashing, brute force throttling (911.1471ms)
✔ 4. Authorization and RBAC Testing — Strict server-enforced role gates and IDOR prevention (913.4215ms)
✔ 5. Session Management Testing — Token hashing, idle/absolute timeout, session revocation (908.4647ms)
✔ 6. Input Validation Testing — Bounds checking, schema integrity, JSON size limits (25.1341ms)
✔ 7. CSRF Testing — Same-origin validation & cryptographic X-CSRF-Token enforcement (17.4508ms)
✔ 8. File Upload & Media Boundary Testing — Non-JSON/Multipart rejected (415); private files shielded (13.6862ms)

ℹ tests 8
ℹ suites 0
ℹ pass 8
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 6327.0436
```

### Full Security Regression Suite (`security.test.cjs` + `review-security.test.cjs`)
```text
✔ revoked administrator cannot complete a role change already in progress (2155.9785ms)
✔ logout stops a librarian book write already in progress (158.7123ms)
✔ session expiry stops a staff write already in progress (113.8434ms)
✔ active student loans remain visible beyond the history display limit (28.3158ms)
✔ malformed JSON returns a controlled error and preserves service and records (14.8605ms)
✔ protected endpoints reject anonymous users; secrets stay out of responses (4152.1797ms)
✔ CSRF token and same-origin checks reject forged state changes (17.4084ms)
✔ RBAC is enforced by the server on staff and administration routes (33.6151ms)
✔ ownership prevents reading or returning another student’s loan (23.3242ms)
✔ parameterized SQL treats injection as data and does not alter tables (5.3112ms)
✔ server validation rejects overlong text, unknown fields and invalid quantities (26.1908ms)
✔ stored markup remains literal data; CSP disallows inline script (9.6937ms)
✔ concurrent borrowing of the last copy permits exactly one loan (19.2019ms)
✔ loan rules stop duplicates, fourth loans and invalid inventory reductions (58.2287ms)
✔ admin manages roles; changes revoke sessions and self-demotion is blocked (492.7041ms)
✔ password changes revoke all sessions; old credentials fail (3088.2785ms)
✔ logout revokes session; expired sessions stop working (18.7935ms)
✔ audit records cannot be updated or deleted through normal SQL (1.3544ms)
✔ static allowlist and host validation protect local data (16.4226ms)
✔ backup snapshot preserves database consistency and logical records (23.9166ms)
✔ login errors are generic and repeated attempts are throttled (1320.4088ms)

ℹ tests 21
ℹ suites 0
ℹ pass 21
ℹ fail 0
ℹ duration_ms 9607.2981
```

### Shelf 3.1 Security Tests (`catalogue.test.cjs`)
```text
✔ starter catalogue loads once with publication details and shelf locations
✔ search covers subject, publisher, description and ISBN
✔ librarians add complete book records; validation, duplicates and roles are enforced
✔ bulk import adds and updates rows atomically and reports the failing row
✔ withdrawn books are hidden from readers and cannot be borrowed or reserved
✔ only readers who borrowed a book can review it; staff can moderate
✔ notifications: reservation ready, due soon and overdue reminders; private and markable
✔ administrators reset passwords and disable accounts; sessions are revoked
✔ scanner assets are served and the camera is allowed only for this site
✔ the in-app scanner library decodes the book QR codes the server generates
✔ phone mode accepts this computer’s network address and puts it in QR codes
```

**Total Automated Checks:**
- 29 of the original security tests pass.
- The complete project suite, covering security, circulation, features, study, catalogue and UI flows, passes **64 of 64** (6 December 2026).
- The full output is in `Shelf_3_1_Test_Results.txt`.
