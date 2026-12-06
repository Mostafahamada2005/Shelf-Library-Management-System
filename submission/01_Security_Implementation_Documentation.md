# Security Implementation Documentation
**Course:** Security in Software Engineering  
**Supervision:** Dr. Manar Hafaz | Eng. Nada Amr Shaheen  
**System:** Shelf — Online Library Management System  
**Submission:** Next Submission — Additional Security Implementation & Testing  
**Version:** Updated 6 December 2026 for Shelf 3.1 (book database, QR phone mode, scanner, notifications, reviews, CSV import/export, account administration)  

---

## 1. Executive Summary

This document details the additional security controls and architectural hardening implemented in **Shelf**, an Online Library Management System developed for the *Security in Software Engineering* course under the supervision of **Dr. Manar Hafaz** and **Eng. Nada Amr Shaheen**.

In strict compliance with the **Next Submission** requirements (Part 1: Additional Security Implementation), the application implements **eight core security controls**, well above the minimum requirement of four. Control 8 is an architectural strategy that removes file uploads as an attack surface.

Shelf 3.1 added new features, each with new entry points. **Controls 9–13** cover them:
- the phone (LAN) mode network boundary;
- treating scanned QR content as untrusted input;
- account disable and password reset;
- integrity of bulk catalogue import and CSV export;
- ownership of notifications and reviews.

All 64 automated tests pass (`Shelf_3_1_Test_Results.txt`).

---

## 2. Implemented Security Controls (Part 1 Breakdown)

```
+-------------------------------------------------------------------------------------------------------+
|                                    SHELF SECURITY DEFENSE ARCHITECTURE                                |
+-------------------------------------------------------------------------------------------------------+
|  [Untrusted Browser Client]                                                                           |
|       |                                                                                               |
|       | HTTP POST / GET with Strict Origin + Cookie + X-CSRF-Token Header                             |
|       v                                                                                               |
|  +-------------------------------------------------------------------------------------------------+  |
|  | LAYER 1: NETWORK & PERIMETER GUARDS                                                             |  |
|  | - Host Header Allowlist: localhost, plus one private LAN address in opt-in phone mode (else 421) |  |
|  | - URL Length & Path Bounds Check (Route <= 200 chars, Search <= 400 chars)                      |  |
|  | - Global Sliding-Window Rate Limiter (300 requests/min per IP)                                  |  |
|  +-------------------------------------------------------------------------------------------------+  |
|       |                                                                                               |
|       v                                                                                               |
|  +-------------------------------------------------------------------------------------------------+  |
|  | LAYER 2: HTTP SECURITY HEADERS & COOKIE HARDENING                                               |  |
|  | - Strict CSP: default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'         |  |
|  | - X-Content-Type-Options: nosniff | X-Frame-Options: DENY | Referrer-Policy: no-referrer        |  |
|  | - Permissions-Policy: camera=(self) for the QR scanner; microphone and geolocation disabled     |  |
|  | - Cookie: HttpOnly; SameSite=Strict; Path=/; Max-Age=28800 (8h); Secure                         |  |
|  +-------------------------------------------------------------------------------------------------+  |
|       |                                                                                               |
|       v                                                                                               |
|  +-------------------------------------------------------------------------------------------------+  |
|  | LAYER 3: PAYLOAD & CSRF PROTECTION                                                              |  |
|  | - Content-Type Enforcement: Rejects non-JSON / multipart file uploads with 415                  |  |
|  | - Request Body Limit: 8 KiB ceiling (256 KiB only for librarian CSV import) with 413            |  |
|  | - CSRF Shield: Origin must equal the address used + Cryptographic X-CSRF-Token comparison       |  |
|  +-------------------------------------------------------------------------------------------------+  |
|       |                                                                                               |
|       v                                                                                               |
|  +-------------------------------------------------------------------------------------------------+  |
|  | LAYER 4: AUTHENTICATION & ACCESS CONTROL (RBAC)                                                 |  |
|  | - Login Rate Limiting & Lockout: 10 attempts/min per IP, 5 attempts/min per account (429)      |  |
|  | - Salted scrypt (N=32768, r=8, p=3) with uniform timing dummy verification                      |  |
|  | - Server-Side RBAC: student, librarian, admin with re-validation on every write mutation       |  |
|  | - IDOR Prevention: Ownership verified server-side on loans, notifications and reviews          |  |
|  | - Account Lifecycle: disabled accounts have no valid session; admin reset revokes sessions     |  |
|  +-------------------------------------------------------------------------------------------------+  |
|       |                                                                                               |
|       v                                                                                               |
|  +-------------------------------------------------------------------------------------------------+  |
|  | LAYER 5: STORAGE INTEGRITY & AUDIT LOGGING                                                      |  |
|  | - Parameterized Prepared Statements: Fixed query structure; 100% immune to SQLi                |  |
|  | - Append-Only Immutable Audit Log: SQLite triggers ABORT any UPDATE or DELETE on audit table   |  |
|  | - Cryptographic Session Digest: Only SHA-256 digests stored; raw tokens never persist in DB     |  |
|  +-------------------------------------------------------------------------------------------------+  |
+-------------------------------------------------------------------------------------------------------+
```

---

### Control 1: CSRF (Cross-Site Request Forgery) Protection
- **Standard:** OWASP Cross-Site Request Forgery Prevention Cheat Sheet.
- **Implementation Mechanism:**
  1. **SameSite=Strict Cookies:** Session cookies (`shelf_session`) are issued with `SameSite=Strict`, instructing the browser never to include the authentication cookie in cross-site requests.
  2. **Double-Defense Header Token (`X-CSRF-Token`):** Every authenticated session generates a cryptographically secure 256-bit random CSRF token (`randomBytes(32).toString('base64url')`). On all mutation requests (`POST`), the server demands and validates the token in the `X-CSRF-Token` header using constant-time comparison (`crypto.timingSafeEqual`).
  3. **Strict Origin & Fetch-Site Verification:** The server first selects the configured origin whose host matches the `Host` header (`localhost`, or the LAN address in phone mode). State-changing requests must carry exactly that origin, so a page served from one address cannot write through the other. Requests marked `sec-fetch-site: cross-site` are refused.
- **Code Reference:** `app/server.cjs` lines 102–124:
  ```javascript
  const requestOrigin = origins.find(o => new URL(o).host === req.headers.host);
  if (!requestOrigin) fail(421, 'Unexpected host. Use the configured application address.');
  ...
  if (req.method === 'POST') {
    if (req.headers.origin !== requestOrigin || req.headers['sec-fetch-site'] === 'cross-site') {
      fail(403, 'This request must come from the library application.');
    }
    if (!['/api/login', '/api/register'].includes(route)) {
      requireRole(user);
      if (!equalText(req.headers['x-csrf-token'], user.csrf)) {
        audit(user.id, 'csrf_denied', route, 'denied');
        fail(403, 'Refresh the page and try again.');
      }
    }
  }
  ```

---

### Control 2: Login Rate Limiting & Account Lockout
- **Standard:** OWASP Authentication Cheat Sheet & Credential Stuffing Prevention.
- **Implementation Mechanism:**
  1. **Dual-Key Sliding-Window Throttling:**
     - **IP-Level Limiting:** Limits any IP address to **10 sign-in attempts per minute** (`login-ip:${ip}`).
     - **Account-Level Lockout / Throttling:** Limits failed sign-in attempts for any specific username to **5 attempts per minute** (`login-account:${username}`).
  2. **Standardized Back-off (`Retry-After: 60`):** Exceeded thresholds trigger an immediate **HTTP 429 Too Many Requests** with `Retry-After: 60`.
  3. **CPU Exhaustion Defense (Scrypt Throttle):** A global concurrency limiter ensures no more than two `scrypt` hashing operations run concurrently (`activeHashes >= 2`), preventing asymmetric DoS attacks that attempt to consume server CPU threads.
  4. **Administrative Endpoints Are Throttled Too:** Password resets are limited to 10 per administrator per minute, account creation to 5, and self-registration to 3 per IP. Every IP is also capped at 300 requests per minute overall.
- **Code Reference:** `app/server.cjs` lines 57–62, 126–131:
  ```javascript
  function limit(key, max, windowMs = 60000) {
    const now = Date.now();
    let entry = limits.get(key);
    if (!entry || now >= entry.until) { entry = { count: 0, until: now + windowMs }; limits.set(key, entry); }
    if (++entry.count > max) fail(429, 'Too many requests. Wait one minute and try again.');
  }
  ```

---

### Control 3: Security Logging and Monitoring (Immutable Audit Log)
- **Standard:** OWASP Logging Cheat Sheet.
- **Implementation Mechanism:**
  1. **Server-Derived Context:** Audit records capture `at` (ISO UTC timestamp), `actor_id` (server session user ID, never trusted from client), `event`, `target`, and `outcome` (`success` or `denied`).
  2. **Critical Security Event Coverage:** The original controls log:
     - successful logins, failed logins and logouts;
     - role changes, CSRF denials and access denials;
     - book additions, copy edits, borrowing and returns.

     Shelf 3.1 adds:
     - `login_disabled`, `password_reset`, `account_disabled` and `account_enabled`;
     - `book_saved`, `catalogue_import`, `book_withdrawn` and `book_restored`;
     - `review_saved` and `review_removed`;
     - circulation events: `hold_expired`, `fine_overdue`, `loan_lost`, `fine_damage` and fine settlement.
  3. **Database-Level Immutability Triggers:** The SQLite schema contains database triggers that raise an abort exception on any SQL `UPDATE` or `DELETE` executed against the `audit` table, guaranteeing audit record tamper-evidence.
- **Code Reference:** `app/store.cjs` lines 40–44:
  ```sql
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor_id INTEGER,
    event TEXT NOT NULL, target TEXT NOT NULL, outcome TEXT NOT NULL
  );
  CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit
  BEGIN SELECT RAISE(ABORT, 'Audit is append-only'); END;
  CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit
  BEGIN SELECT RAISE(ABORT, 'Audit is append-only'); END;
  ```

---

### Control 4: Secure HTTP Headers
- **Standard:** OWASP Secure Headers Project.
- **Implementation Mechanism:**
  The server injects comprehensive defensive HTTP headers on every single response:
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`
    - `blob:` images exist only so the scanner can read a photo the user selects locally. They are created in the page from the user's own file; no remote image source is allowed.
    - The QR decoder (`/vendor/jsqr.js`) is served from the application itself, so `script-src 'self'` is unchanged.
  - `X-Content-Type-Options: nosniff` (Prevents MIME-sniffing attacks)
  - `X-Frame-Options: DENY` (Blocks framing and prevents UI redressing / Clickjacking)
  - `Referrer-Policy: no-referrer` (Prevents credential or token leakage via Referer)
  - `Cache-Control: no-store` (Prevents sensitive account and loan caching on shared terminals)
  - `Permissions-Policy: camera=(self), microphone=(), geolocation=()`. The camera is allowed only for Shelf's own pages, for the QR scanner. Embedded or foreign frames cannot use it, and the microphone and location stay disabled. The browser still asks the user before turning the camera on.
  - `Strict-Transport-Security: max-age=31536000` (Enforced in secure mode)

---

### Control 5: Secure Cookie Configuration
- **Standard:** RFC 6265bis & OWASP Session Management Cheat Sheet.
- **Implementation Mechanism:**
  - `HttpOnly`: Strictly prevents JavaScript from accessing the session cookie via `document.cookie`, completely neutralizing session theft through XSS.
  - `SameSite=Strict`: Protects against Cross-Site Request Forgery across all cross-site navigation.
  - `Path=/`: Restricts scope to application root.
  - `Max-Age=28800`: 8-hour maximum lifetime; absolute expiry is additionally enforced server-side.
  - `Secure`: Activated automatically when served over HTTPS / TLS proxy.

---

### Control 6: Password Policy Enforcement & Storage Hardening
- **Standard:** NIST SP 800-63B & OWASP Password Storage Cheat Sheet.
- **Implementation Mechanism:**
  1. **Length Policy:** Passwords must be between 12 and 128 characters (`passwordValue(v)`).
  2. **Cryptographic Key Derivation:** Uses `scrypt` with heavy parameters: $N=32768, r=8, p=3$ and a cryptographically random 16-byte hex salt.
  3. **Uniform Timing Protection:** For non-existent accounts, the server computes a dummy hash verification to prevent timing-based username enumeration.

---

### Control 7: Secure Error Handling & Information Disclosure Prevention
- **Standard:** OWASP Error Handling Cheat Sheet.
- **Implementation Mechanism:**
  1. **Generic Authentication Responses:** "Username or password is incorrect." is returned regardless of whether the username exists or the password was wrong.
  2. **Structured Problem Class:** All business logic violations throw a custom `Problem(status, message)` class that maps to clean HTTP status codes (400, 401, 403, 404, 409, 413, 414, 415, 429).
  3. **Zero Stack Trace Leaks:** Unhandled exceptions output generic error messages (`The request could not be completed. Try again.`) and return HTTP 500 without leaking database schema, table names, or call stacks.

---

### Control 8: Secure File Upload & Media Boundary Enforcement
- **Implementation Mechanism:**
  1. **Architectural Attack Surface Reduction:** The Shelf system avoids arbitrary user file uploads entirely. Books, users, and transactions are managed purely as structured, validated JSON data.
  2. **Strict MIME-Type Rejection:** The server inspects incoming `Content-Type` headers and immediately rejects any `multipart/form-data`, binary files, or unapproved types with **HTTP 415 Unsupported Media Type**.
  3. **Request Payload Ceiling:** Rejects any body larger than 8,192 bytes with **HTTP 413 Payload Too Large**, blocking upload flooding and memory exhaustion. The single exception is the librarian-only catalogue import (`/api/catalogue/import`). It accepts at most 256 KiB and 500 rows per request.
  4. **No Uploaded Files Reach the Server:**
     - **CSV catalogue import:** the CSV is parsed in the librarian's browser and sent as validated JSON rows.
     - **QR photo scanning:** the photo is decoded entirely in the browser. Only the decoded text is used, and it is checked like any typed input.
     - In both cases, no file is ever stored or executed on the server.
  5. **Static Route Allowlist:**
     - Static serving uses an exact allowlist: `index.html`, `style.css`, `client.js`, `study.js` and `extras.js`.
     - It also serves one fixed vendor file, `/vendor/jsqr.js`, resolved from the installed package.
     - Traversal attempts (`/data/library.sqlite`, `/../server.cjs`) yield **HTTP 404**.

---

## 3. Shelf 3.1 Controls for the New Features

### Control 9: Phone (LAN) Mode Network Boundary
- **Risk:** Opening QR links on phones requires the server to listen beyond loopback. That exposes it to the local network over plain HTTP.
- **Implementation Mechanism:**
  1. **Off by default:** The service only accepts network clients when it is started with `--lan`, `SHELF_LAN=1` or `Start Library (phone access).cmd`.
  2. **Private addresses only:** `lanAddress()` accepts only RFC 1918 IPv4 addresses (10/8, 172.16/12, 192.168/16). A public address is never advertised.
  3. **Exactly two allowed origins:** `origins = [localhost, http://<LAN IP>:port]`. Any other `Host` header receives **421**. The `Origin` of a write must equal the address that served the page.
  4. **Per-origin sessions:** Cookies are host-bound, so a session created on `localhost` is not sent to the LAN address, or the other way round.
  5. **Same controls on every route:** Rate limits, CSRF, RBAC and validation apply identically to phone traffic.
- **Residual risk:** Wi‑Fi traffic is not encrypted in phone mode. It is a classroom demonstration mode. A real deployment must use a trusted HTTPS proxy with Secure cookies and HSTS (see Control 4).
- **Evidence:** Test *phone mode accepts this computer's network address and puts it in QR codes* checks four things:
  - login works on both origins;
  - a crossed `Origin` returns 403;
  - a foreign `Host` returns 421;
  - QR links use the LAN origin.

### Control 10: Scanned QR Content Is Untrusted Input
- **Risk:** A printed or on-screen QR code can be replaced by an attacker's code, for example a phishing URL or an oversized or crafted string.
- **Implementation Mechanism:**
  1. `parseScan()` accepts only three forms:
     - a 48-character hexadecimal card token;
     - a numeric book ID of up to 9 digits;
     - a URL, from which only the `book` or `card` parameter is read.
  2. **The app never navigates to a scanned URL.** It extracts the identifier and opens the matching page inside Shelf. A foreign host in the QR code therefore cannot redirect the user.
  3. The server checks every identifier again:
     - IDs are positive safe integers;
     - card lookups are staff-only and need a 48-hex token;
     - books must exist and must not be withdrawn.
  4. Photo decoding rejects images larger than 15 MB and downscales to 1600 px before decoding. The typed field is limited to 500 characters.
- **Evidence:** Test *the in-app scanner library decodes the book QR codes the server generates*. In the browser check, typed book links, card links and IDs were routed correctly.

### Control 11: Account Lifecycle — Disable and Password Reset
- **Implementation Mechanism:**
  1. **Admin-only routes, checked twice:** `POST /api/users/status` and `POST /api/users/reset-password` are admin-only. The role is checked again inside `mutate()` at write time.
  2. **No action on yourself:** An administrator cannot disable or reset their own account (**409**). This prevents accidental lock-out and keeps the normal *Change password* flow, which requires the current password.
  3. **Disabling takes effect immediately:**
     - The session query joins `users.disabled = 0`, so an existing cookie stops working at once.
     - Sessions are also deleted.
     - Holds are cancelled and pending handovers are cancelled.
  4. **No username enumeration:** A disabled user sees *"This account is disabled"* only after entering the **correct** password. A wrong password still returns the generic **401**.
  5. **Password reset:**
     - The admin sets a temporary 12–128 character password and shares it privately; Shelf has no email service.
     - The password is stored with scrypt and all of that user's sessions are revoked.
     - The user is notified to change it.
     - Resets are limited to 10 per admin per minute.
  6. All of these actions are written to the append-only audit table.
- **Evidence:** Test *administrators reset passwords and disable accounts; sessions are revoked*.

### Control 12: Catalogue Import / Export Integrity
- **Implementation Mechanism:**
  1. **Librarian-only:** Book create, edit, import and withdraw are librarian-only. Students and administrators receive **403**, which keeps separation of duties.
  2. **All-or-nothing import:**
     - Each import request runs in one transaction.
     - Every row passes the same validation as the single-book form: allowed fields only, title and author length, copies 1–100, ISBN pattern, year range, level 1–3, and floor/aisle/shelf given together.
     - One bad row rejects the whole request with *"Row N: …"*, and nothing is written.
  3. **Formula-injection protection on export:** Cells starting with `=`, `+`, `-` or `@` are prefixed with `'` and quoted. A spreadsheet therefore cannot execute catalogue text as a formula (CSV injection).
  4. **Withdraw rules:**
     - Withdrawal is refused while copies are on loan.
     - It cancels holds and pending pickups and notifies the affected readers.
     - Withdrawn books cannot be borrowed or reserved through any path: self-service, QR handover or desk checkout.
- **Evidence:** Tests *librarians add complete book records…* and *bulk import adds and updates rows atomically…* and *withdrawn books are hidden…*.

### Control 13: Ownership of Notifications and Reviews (IDOR Prevention)
- **Implementation Mechanism:**
  1. **Notifications belong to their owner:**
     - Every notification query includes `user_id = session user`.
     - Marking another reader's notification as read changes nothing; the update is scoped to the owner.
     - Notification text is generated by the server and rendered with `textContent`.
  2. **Reviews:**
     - Only a student who has borrowed the book can review it (**403** otherwise).
     - There is one review per reader and book, enforced by the primary key `(user_id, book_id)`. The rating must be an integer from 1 to 5.
     - Reviews are rendered as text, so stored markup stays literal.
  3. **Moderation:**
     - Readers can delete only their own review.
     - Library staff (librarians and administrators) can remove anyone's review. The author is notified and the action is audited.
- **Evidence:** Tests *only readers who borrowed a book can review it; staff can moderate* and *notifications: … private and markable*.
