# Live Demonstration Script: Security in Software Engineering
**Target:** Shelf 3.1 — Online Library Management System  
**Audience / Evaluators:** Dr. Manar Hafaz &bull; Eng. Nada Amr Shaheen  
**Time Requirement:** 7 – 9 Minutes  
**Demonstration URL:** `http://localhost:3000`. For the QR step, phones use the address the server prints, such as `http://192.168.1.20:3000`.  

---

## 0. Pre-Demonstration Setup Checklist (5 Minutes Before Presentation)
1. Open `app/Start Library (phone access).cmd`. If Windows Firewall asks, allow Node.js on **private** networks. The terminal prints the phone address and a QR code for it.
   - If no phone demo is needed, use `app/Start Library.cmd` instead.
2. Connect a phone to the **same Wi‑Fi** as the laptop.
3. Open `http://localhost:3000` in Chrome or Edge on the laptop.
4. Keep `app/data/demo-accounts.txt` open privately, for copying the generated passwords.
5. Open a second terminal in the extracted `app` folder, ready to run `npm test`.

---

## Step 1: Introduction & Architecture Walkthrough (1 Minute)
- **Speaker Dialogue:**
  > *"Good morning Dr. Manar and Eng. Nada. Today our group presents **Shelf**, a secure library system for the Security in Software Engineering course. It has three roles: student, librarian and administrator. It covers a 72-book catalogue, loans, waiting lists, QR codes, reviews and notifications. Every request passes server-side checks: host and origin, CSRF token, session, role and ownership, input validation, then parameterized SQL."*
- **Visual Action:** Show the sign-in page. Point out the "Forgot your password?" note: resets are done by an administrator, because there is no email service.

---

## Step 2: Role-Based Access Control & Least Privilege (2 Minutes)
1. **Student:**
   - Sign in as `student`. Open **Discover** and search for `security`. The search also covers ISBN, publisher and description.
   - Open a book, click **Borrow this book**, then open **My loans**. Show the due date, **Renew**, and **Add due dates to my calendar**.
   - Point out: *the student has no Add book, Import or Accounts buttons. The server would refuse those requests (403) even if the buttons were forced into the page.*
2. **Librarian:**
   - Sign in as `librarian`. Click **Add a book** and enter `Refactoring`, `Martin Fowler`, copies `3`, ISBN `978-0-13-475759-9`. The new book opens on its own page.
   - Show **Withdraw from collection** and **Download QR label (SVG)**.
   - On the staff desk, show the **Overdue loans** report.
3. **Administrator:**
   - Sign in as `admin` and open **Accounts**.
   - Click **Disable account** on a test student. Explain that the student is signed out at once and that their reservations are cancelled.
   - Show **Reset password**: a temporary password, sessions revoked, and the user notified.
   - Open **Activity log** and show the new `account_disabled` event. The audit table is append-only.

---

## Step 3: QR Codes and the Scanner (1.5 Minutes)
1. On a book page, show the **Book QR code** card. The link under it is the phone address.
2. Point the phone's normal camera app at the screen and open the link. Sign in on the phone, and the same book opens.
3. On the laptop, click **Discover → Scan a QR code**. Use the camera, or **Take or choose a photo**, or paste `5`, which opens book 5.
4. **Speaker Dialogue:** *"Scanned content is untrusted. The scanner never follows a scanned URL. It extracts only a book ID or card token, and the server validates it. In phone mode the server accepts exactly two addresses: localhost and this laptop's private Wi‑Fi address. Any other Host header gets 421. Writes must come from the same address that served the page."*

---

## Step 4: Live Security Attack Tests (2 Minutes)

### Attack Test A: SQL Injection (SQLi)
- As `student`, enter `' OR '1'='1; DROP TABLE users; --` in the catalogue search.
- **Result:** *No books matched “…”.* The tables are unchanged, because the query uses bound parameters.

### Attack Test B: Stored Cross-Site Scripting (XSS)
- As `librarian`, use **Add a book** with title `<img src="x" onerror="alert('XSS Exploit')">` and author `Attack Simulation`.
- **Result:** no alert appears. The title is shown literally.
- In DevTools → Network → Headers, show `Content-Security-Policy: … script-src 'self' …`.
- Optional: post the same text as a book review. It is also rendered as text.

### Attack Test C: CSRF, IDOR and Disabled Accounts
- In DevTools, show the `X-CSRF-Token` header on a POST request and the `SameSite=Strict; HttpOnly` cookie.
- Sign in as the student disabled in Step 2:
  - with a **wrong** password, the generic *"Username or password is incorrect."* appears;
  - with the **correct** password, *"This account is disabled."* appears.
- **Speaker Dialogue:** *"This means the disabled message cannot be used to discover which usernames exist."*

### Attack Test D: Brute-Force Rate Limiting
- Enter a wrong password for `student` six times quickly.
- **Result:** `Too many requests. Wait one minute and try again.` (HTTP 429, `Retry-After: 60`).

---

## Step 5: Automated Test Suite Execution (1 Minute)
- In the second terminal (inside `app/`), run:
  ```powershell
  npm test
  ```
- **Observed Result:** **tests 64 | pass 64 | fail 0**. The suite includes:
  - the 8 required security categories (`next-submission-security.test.cjs`);
  - the security regression tests;
  - circulation rules;
  - the Shelf 3.1 catalogue, QR, notification and account-administration tests;
  - a browser-flow test.
- To run only the 8 categories from the brief: `node --test test/next-submission-security.test.cjs`.

---

## Step 6: Conclusion & Q&A (30 Seconds)
- **Speaker Dialogue:**
  > *"In summary: eight core security controls plus five controls for the new 3.1 features, 64 passing automated tests, and documented review findings with one accepted deployment risk. That risk is plain HTTP on Wi‑Fi in the optional phone mode; a real deployment needs an HTTPS proxy. Thank you, we are happy to take questions."*
