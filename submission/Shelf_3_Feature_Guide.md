# Shelf 3 — Your Reading & Study Space

Start with `START_HERE.md`. Sign in with a student account for the reading desk, or the generated librarian/admin account for the staff dashboard. The application retains all Shelf 2 functionality.

## What's new and where to find it

| Feature | Location | How it works |
|---|---|---|
| Course companion | My Library → Course shelves | Staff create courses and assign required/recommended books, chapters and edition guidance. Students add courses to their account and see availability and alternatives. |
| Assignment planner | My Library → Assignment planner | Select a book, page count and deadline. Record completed pages; the daily target recalculates using remaining pages and time. Overview highlights unfinished assignments. |
| Another way to read | Discover → Book details / QR | The dedicated book page shows editions from the same work family, related subject books, availability, approved digital links and an interlibrary request action. |
| Study rooms | Study Spaces | Staff add real rooms, capacities and equipment. Students reserve future time slots, check in or cancel. Capacity and overlap checks run on the server. Unchecked bookings are released 15 minutes after their start when the service next processes room data. |
| Digital library card | My Library → Library card | A personal QR card links to a staff-only lookup. Staff enter a scanned QR URL or token, review loans, and check out or return up to three records atomically. It is an identification aid, not a login credential. |
| Private research workspace | My Library → Research workspace | Create assignment folders and collect private notes, quotations and page references against catalogue books. Export your notes as a text file. |
| Citation assistant | Book detail or research note → Export citation | Export APA, Harvard or IEEE-style book references. Missing publication fields and author-order verification are flagged for review. |
| Edition comparison | Dedicated book page | Staff record publication year, publisher, edition, format and a shared work-family identifier. Related editions and course suitability notes appear together. |
| Accessibility preferences | Reading preferences | Persistent larger text, stronger contrast, reduced motion and reading interests. The interface also supports keyboard focus, a skip link and system reduced-motion preferences. Catalogue filters include large print, e-books, audiobooks and Braille when staff record those formats. |
| Ask a librarian | Help & consultations | Submit research questions or interlibrary requests and follow staff responses. Staff publish consultation slots; students book a slot exclusively. |
| Inventory scanning | Library management → Inventory scan | Start an audit for a floor/aisle/shelf. Enter a book ID or scanned QR URL and count observed copies. Compare against available recorded copies; flag unscanned, missing, excess, misplaced or unassigned stock. |
| Demand dashboard | Staff overview | Waiting readers, course enrolments and historical borrowing counts guide purchasing and collection review. Zero-use titles are flagged for review. |
| Donations | Help → Offer a donation; staff → Donations | Students offer titles and condition details. Staff see duplicates, accept/decline, and confirm receipt before cataloguing. Matching title/author adds one copy; new titles create a record. |
| Explainable recommendations | Reading desk | Suggestions state whether a title matches selected courses or declared interests. The existing study-goal path also orders matching titles by reading level. |

## Circulation rules (added)

Implemented in `app/circulation.cjs`, tested in `app/test/circulation.test.cjs` (results: `Shelf_3_Circulation_Test_Results.txt`).

| Rule | How it works |
|---|---|
| Waiting-list pickup window | When a copy becomes free for the first reader in the queue, their reservation is marked ready and the Overview shows a "collect by" time. If they do not borrow it within **3 days**, the reservation expires (`hold_expired` audit event) and the next reader becomes ready. A reservation can no longer hold a copy forever. |
| Overdue block | A student with an overdue, unreturned book cannot borrow, whether self-service, by QR handover or by staff card checkout. Overdue loans cannot be renewed. |
| Fines | Returning late adds an Overdue fine of **5.00 per day**, capped at **100.00 per loan**. Unpaid fines of **50.00 or more** pause borrowing. Students see their fines in My loans and on the Overview. Librarians mark fines **Paid** or **Waived**; every settlement is audited. Set the currency label with the `LIBRARY_CURRENCY` environment variable (default `EGP`). |
| Lost books | A student can report a book lost only while it is on loan to them. A librarian confirms the loss with **Confirm lost**, optionally adding a replacement charge. The loan is marked lost, stops counting toward the three-book limit, and the copy stays unavailable. Students cannot "return" a lost book themselves. If it turns up, the librarian uses **Found · check in**, which waives any unpaid replacement charge. **Replacement received** closes the record once the library has a new copy. |
| Damaged books | Damage reports are linked to the reporter's active loan when there is one. A librarian can add a **damage charge** only to that loan. A report about a book found damaged on the shelf has no loan, so no charge can be applied. |

Money and loss decisions are librarian-only. Administrators manage identities and cannot settle fines or apply charges, which keeps duties separated. Payments are recorded at the desk; Shelf does not take card payments.

## Version 3.1: QR codes, book database and new features

Implemented in `app/catalogue.cjs`, `app/catalogue-data.cjs`, `app/public/extras.js` and changes to `app/server.cjs`. Tested in `app/test/catalogue.test.cjs`; results are in `Shelf_3_1_Test_Results.txt`.

### QR codes that work end to end

| Feature | How it works |
|---|---|
| Phone access | `Start Library (phone access).cmd`, or `npm run start:phone`, listens on the local network. It prints the phone address and a terminal QR code for it. Only private-network (LAN) addresses are used. The Host and Origin checks accept exactly `localhost` and that one LAN address. |
| Book and card QR codes | In phone mode, QR codes contain the LAN address, so a phone's camera app opens the book page or card lookup directly. On the computer they contain `localhost`. Librarians can download a printable SVG label from any book page. |
| In-app scanner | **Scan a QR code** in the catalogue, **Scan a library card** on the staff desk and **Scan with camera** in shelf audits all use the camera. The scanner uses the browser's built-in decoder, or a locally served copy of jsQR. It accepts book links, card links, card tokens and plain book IDs. It always offers a typed fallback. |
| Deep links | Opening `/?book=12` while signed in goes straight to that book. After sign-in, a pending link is still honoured. The address bar is then cleaned. |
| Proof | A test renders a server QR code to pixels and decodes it with jsQR. |

### Book database

- **Starter catalogue.** 72 books across computing, security, mathematics, science, literature, business and more. Each has a description, edition data, subject, level and a shelf location. It loads once on a fresh database. Set `SHELF_STARTER_CATALOGUE=0` to skip it.
- **New `book_info` table.** Holds ISBN, description, date added and withdrawn status, and links to the existing books, metadata, topics and locations tables.
- **Add / edit book form.** One form covers title, author, year, ISBN, publisher, edition, format, subject, level, copies, description and shelf location. All fields are validated on the server: ISBN format, year range, level 1–3, and floor, aisle and shelf given together or not at all.
- **CSV import / export.** For librarians. Import accepts up to 500 rows per request and is all-or-nothing, with errors such as "Row 4: …". Export is protected against spreadsheet formula injection. A downloadable template is included.
- **Withdraw / restore.** Takes a title out of circulation. It is refused while copies are on loan, and it cancels waiting lists and pending pickups, notifying the affected readers.
- **Search and browsing.** Search covers title, author, subject, ISBN, publisher and description. Results load 24 at a time with **Show more**. New collection tabs: **New arrivals**, **Most borrowed** and **Top rated**.

### New features for readers and staff

| Feature | Who | Description |
|---|---|---|
| Ratings and reviews | Students | One 1–5 star rating with an optional review per book. The average is shown on cards and book pages. Staff can remove reviews (the author is notified). |
| Notifications | Everyone | A bell in the header, refreshed every minute. It covers: waiting-list copy ready or expired, due soon (2 days), overdue, fine added or settled, handover confirmed, ticket answered, issue resolved, donation reviewed, password reset and withdrawn titles. |
| Calendar export | Students | **Add due dates to my calendar** in My loans downloads an `.ics` file with a reminder one day before each due date. |
| Overdue report | Librarians | A staff-desk table of overdue loans with reader, days late and estimated fine, plus CSV export. |
| Password reset / disable account | Administrators | Reset sets a temporary password chosen by the admin (12+ characters, shared privately, since there is no email service), signs the user out everywhere and notifies them to change it. Disable blocks sign-in and also cancels the user's sessions, waiting lists and pending handovers. Admins cannot reset or disable themselves. A disabled user sees "account disabled" only after entering the correct password, so the message does not reveal which usernames exist. |

### Flow fixes

- **Pop-up forms crashed when they contained a text box.** This bug was already in the code before this release: the dialog helper set `type` on a `<textarea>`. It affected Ask a librarian, Report an issue, Offer a donation and other forms. Fixed.
- **Status-aware buttons.**
  - Students see **Borrow** only when a copy is available.
  - When no copy is available, or they are already queued, they see the waiting-list action.
  - Students see **On your desk** for books they already hold.
  - **Renew** is hidden for overdue loans.
  - Handover **Return** appears only while on loan; **Pickup** appears only while available.
- **Navigation by role.** Staff and admins no longer see student-only pages, so they no longer hit "students only" errors.
- **Other fixes.**
  - Success messages fade after 8 seconds.
  - Pages open scrolled to the top.
  - A newly added book opens its own page.
  - Users are told how to recover a forgotten password.

## The design

The updated design uses warm ivory (`#F6F1E7`), charcoal (`#242622`), muted olive (`#737B59`) and terracotta (`#B9664E`). Serif titles, generous spacing, original typographic book covers, quiet borders and restrained interactions give Shelf a literary-journal character.

Discover offers Bookshelf and Compact list views plus curated filters: The whole shelf, Start something new, For your next assignment, and A weekend read. These filters use actual reading levels, enrolments and availability; they do not claim editorial reviews of the books. Book pages combine cover, availability, location, citations, editions and alternatives.

Students start at a reading desk with progress, assignment targets and upcoming study-space reservations. Staff start at an operational overview with requests and collection demand. Five main areas organise the experience: Discover, My Library, Study Spaces, Community and Help, with reading preferences and staff management alongside them.

## Staff setup

1. Sign in with the generated librarian account; credentials are shown on first startup and stored locally in `app/data/demo-accounts.txt`.
2. Create actual courses and assign their reading in Course shelves.
3. Add real rooms and equipment in Study Spaces.
4. Add publication/format metadata from a book's detail page. Use the same work-family identifier for different editions. Record only authorised digital access links and explain their licence/access restrictions.
5. Set real floor, aisle and shelf locations through Catalogue → Set location.
6. Publish consultation slots under Help & consultations.
7. Students can now enrol in courses, reserve spaces and consultations, and receive personalised suggestions.

No courses, rooms, building layouts, external-library connections or access licences were invented for this update. Empty screens explain how staff can configure them.

## Boundaries

- Interlibrary requests and consultations are managed inside Shelf. They do not send email, contact another institution or connect to an external calendar.
- Digital links are librarian-provided HTTPS links with recorded access rights. Shelf does not verify or bypass a publisher's licence or login.
- QR workflows accept a scanned URL/token from a keyboard-wedge scanner or a device's ordinary QR reader. Built-in camera capture is not added. Cross-device QR use needs a hosted URL reachable by that device; localhost works only on the machine running the app.
- Citation export is a reviewable template, not a guarantee of perfect scholarly formatting. Author name order, missing metadata and edition details require checking.
- Inventory counts are aggregated per book title; individual physical copies do not have separate barcodes. Unscanned books are provisional missing candidates until staff finish the shelf audit.
- Demand indicators use present queues, enrolled courses and past loans. No predictive model or external AI service is connected.
- Room expiry is enforced when room data is processed; no background notification or scheduler is needed. It does not unlock a physical room.
- Notes, quotations, plans and preferences are account-private. Course lists, published room availability and group discovery are shared inside the library.
- Earlier reports, PDFs, screenshots and the native STRIDE model describe previous versions. Current validation is in `Shelf_3_Test_Results.txt` and `Shelf_3_Review.md`.
