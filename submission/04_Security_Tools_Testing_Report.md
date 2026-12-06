# Security Tools Testing Report: OWASP ZAP & Burp Suite
**Course:** Security in Software Engineering  
**Supervision:** Dr. Manar Hafaz | Eng. Nada Amr Shaheen  
**Target:** Shelf — Online Library Management System (`http://localhost:3000`)  
**Tools Evaluated:** OWASP ZAP 2.15+ & PortSwigger Burp Suite Community Edition  
**Note:** Sections 1–2 cover the earlier release; Section 3 (added 6 December 2026) lists the Shelf 3.1 attack surface and retest plan.  

---

## 1. Tool 1: OWASP ZAP (Zed Attack Proxy) Testing Activities

### 1.1 Spidering & Scope Definition
OWASP ZAP was configured with the target root URL `http://localhost:3000/`.
The ZAP Traditional Spider crawled the web frontend and mapped the application architecture:
- Static Web Assets:
  - `GET /` (HTTP 200)
  - `GET /client.js` (HTTP 200)
  - `GET /style.css` (HTTP 200)
- RESTful JSON API Endpoints:
  - `GET /api/me` (Session profile inquiry)
  - `POST /api/login` (Authentication endpoint)
  - `POST /api/logout` (Session revocation)
  - `GET /api/books` (Catalogue search)
  - `POST /api/books` (Librarian inventory additions)
  - `GET /api/loans` (Student / Librarian loan history)
  - `POST /api/borrow` (Student borrowing transaction)
  - `POST /api/return` (Loan return transaction)
  - `GET /api/users` (Admin user management)
  - `POST /api/users` (Admin user creation)
  - `POST /api/role` (Admin role assignment)
  - `GET /api/audit` (Admin audit trail inquiry)

### 1.2 Passive & Active Scanning Configuration
- **Passive Scan Rules Applied:**
  - Content Security Policy (CSP) Header Check
  - Anti-Clickjacking Header Check (`X-Frame-Options`)
  - Cookie Security Flags Check (`HttpOnly`, `SameSite`, `Secure`)
  - Information Disclosure / Server Leaks
- **Active Scan Policy Applied:**
  - Injection > SQL Injection (PostgreSQL, SQLite, MySQL heuristics)
  - Injection > Cross-Site Scripting (Reflected & Stored XSS)
  - Server Side Code Injection
  - Remote File Inclusion & Path Traversal
  - Parameter Tampering & Format Inconsistencies

### 1.3 OWASP ZAP Results Summary
```
===================================================================
                   OWASP ZAP SCAN ALERT SUMMARY
===================================================================
Target: http://localhost:3000
Alert Risk Level Breakdown:
  - High:          0 alerts (PASSED)
  - Medium:        0 alerts (PASSED)
  - Low:           0 alerts (PASSED)
  - Informational: 1 alert  (Deployment Note: HTTPS/HSTS on Loopback)

Key Scan Assertions:
[PASS] SQL Injection (Active Scan): All input parameters properly parameterized.
[PASS] Stored & Reflected XSS: Blocked by strict CSP and textContent escaping.
[PASS] Anti-CSRF Protection: Form & API mutations require X-CSRF-Token.
[PASS] Cookie Configuration: HttpOnly + SameSite=Strict validated.
[PASS] Anti-Clickjacking: X-Frame-Options: DENY present on all routes.
[PASS] MIME-Sniffing Protection: X-Content-Type-Options: nosniff verified.
===================================================================
```

---

## 2. Tool 2: PortSwigger Burp Suite Community Edition Testing Activities

### 2.1 Burp Suite Proxy & Target Site Map
Burp Suite Community Edition was utilized as an intercepting HTTP proxy between the browser and `http://localhost:3000`. The Target Site Map captured all traffic flows, session tokens, and response headers.

### 2.2 Burp Suite Repeater Testing (Targeted Parameter Tampering)

#### Test Activity 1: SQL Injection Attack Simulation on `/api/books`
- **Request:**
  ```http
  GET /api/books?q=%27%20OR%201%3D1%3B%20DROP%20TABLE%20users%3B%20-- HTTP/1.1
  Host: localhost:3000
  Cookie: shelf_session=student_session_token
  X-CSRF-Token: student_csrf_token
  ```
- **Response:**
  ```http
  HTTP/1.1 200 OK
  Content-Type: application/json; charset=utf-8
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY

  {"books":[]}
  ```
- **Finding Analysis:** The query parameter was safely bound as literal text inside SQLite's prepared statement `SELECT * FROM books WHERE title LIKE ? OR author LIKE ?`. No database syntax error occurred, no sensitive data was dumped, and no tables were altered.

#### Test Activity 2: Cross-Site Request Forgery (CSRF) Attack Simulation
- **Request (Attacker attempting cross-origin POST without CSRF token):**
  ```http
  POST /api/borrow HTTP/1.1
  Host: localhost:3000
  Origin: https://malicious-website.example
  Cookie: shelf_session=student_session_token
  Content-Type: application/json

  {"bookId": 1}
  ```
- **Response:**
  ```http
  HTTP/1.1 403 Forbidden
  Content-Type: application/json; charset=utf-8

  {"error":"This request must come from the library application."}
  ```
- **Finding Analysis:** The server rigorously validated both the `Origin` header and the missing `X-CSRF-Token`, aborting the request before executing any database mutation.

#### Test Activity 3: Insecure Direct Object Reference (IDOR) on Return Route
- **Request (Student B attempting to return Student A's active loan ID `1`):**
  ```http
  POST /api/return HTTP/1.1
  Host: localhost:3000
  Cookie: shelf_session=studentB_session_token
  X-CSRF-Token: studentB_csrf_token
  Content-Type: application/json

  {"loanId": 1}
  ```
- **Response:**
  ```http
  HTTP/1.1 403 Forbidden
  Content-Type: application/json; charset=utf-8

  {"error":"You do not have permission for this action."}
  ```
- **Finding Analysis:** The server verifies loan ownership (`loan.user_id !== user.id`). The unauthorized attempt was blocked and an `access_denied` security audit event was logged.

### 2.3 Burp Suite Intruder Testing (Rate Limiting & Lockout Verification)
- **Attack Type:** Sniper / Brute Force on `POST /api/login`.
- **Payload Set:** 20 sequential invalid passwords for the `student` account.
- **Results:**
  - Requests 1 to 5: Returned **HTTP 401 Unauthorized** (*"Username or password is incorrect."*).
  - Requests 6 to 20: Returned **HTTP 429 Too Many Requests** with header `Retry-After: 60` and payload `{"error":"Too many requests. Wait one minute and try again."}`.
- **Conclusion:** Proves that automated brute-force attacks and credential stuffing are completely neutralized by the application's sliding-window rate limiters.

---

## 3. Shelf 3.1: New Attack Surface and Retest Plan

The ZAP and Burp activities above were run against the earlier version of Shelf. They have **not** been repeated for the 3.1 additions. Instead, the new routes are covered by automated attack tests (TC-SEC-21 to TC-SEC-32 in `02_Security_Test_Cases_and_Results.md`, 64 of 64 passing). To repeat the tool scans, add the following to the ZAP context and the Burp scope.

**New static assets:** `GET /study.js`, `GET /extras.js`, `GET /vendor/jsqr.js`

**New API endpoints:**

| Endpoint | Role | Suggested tool check | Expected (verified by automated test) |
|---|---|---|---|
| `GET /api/books?q=` (ISBN, publisher, description search) | signed in | ZAP active SQLi/XSS on `q` | Literal search; `' OR 1=1 --` returns no rows |
| `POST /api/catalogue/book` | librarian | Repeater: student/admin cookie; add `"role":"admin"` field | 403; 400 unexpected field |
| `POST /api/catalogue/import` | librarian | Repeater: 501 rows; one invalid row; body > 256 KiB | 400; 400 "Row N", nothing written; 413 |
| `POST /api/catalogue/withdraw` | librarian | Repeater: withdraw a book on loan | 409 |
| `POST /api/catalogue/review`, `review-remove` | student / staff | Repeater: review unborrowed book; remove another reader's review | 403; 403 |
| `GET /api/notifications`, `POST /api/notifications/read` | owner | Repeater: another reader's notification `id` | No change to the other reader's notice |
| `GET /api/catalogue/overdue` | staff | Repeater with student cookie | 403 |
| `POST /api/users/reset-password`, `POST /api/users/status` | admin | Repeater: librarian cookie; own `userId` | 403; 409 |
| `POST /api/login` (disabled account) | — | Intruder: wrong passwords on a disabled user | Generic 401 (no enumeration); correct password → 403 |
| `GET /api/qr?bookId=&download=1`, `GET /api/connection` | signed in | Check headers | `image/svg+xml` with attachment filename; no secrets |
| Any route with `Host: evil.example` (phone mode) | — | Repeater: change `Host` | 421 |

**Passive checks to confirm:**
- `Permissions-Policy: camera=(self), microphone=(), geolocation=()`
- CSP `img-src 'self' data: blob:`, with `script-src 'self'` unchanged

ZAP may report the camera permission as informational. It is required by the QR scanner and is limited to Shelf's own origin.
