# Shelf 2 — feature guide

This guide describes the updated application. The earlier PDFs, Word reports, screenshots and STRIDE model are retained as historical submission materials; they describe the previous version.

## A new personal account

Open the application, choose **New here? Create an account**, enter a name, username and password of 12–128 characters, then sign in. Self-registration always creates a student account. Librarians and administrators remain administrator-assigned roles. Accounts use this application's username/password system. External identity providers such as Google are not connected.

## Feature walkthrough

| Feature | Where to use it | Behaviour |
|---|---|---|
| Personal dashboard | Overview | Active and overdue loan counts, saved books, completed books, reminders, queue status, reading progress and challenges. |
| Waiting list | Catalogue → Join waiting list | Queue order is stored in SQLite. Available copies are reserved for the corresponding next readers. Overview displays position and readiness. Leaving the queue releases the reservation. Borrowing removes your hold. |
| Find my book | Catalogue → Book details / QR | Shows a visual floor → aisle → shelf locator using librarian-assigned locations. Librarians assign locations with **Set location**. It is a location guide, not an architectural floor plan; no actual building layout was provided. |
| Study-goal recommendations | Overview → Find your next read | Matches title, author and subject keywords, then orders matching books from beginner to advanced using catalogue metadata. Librarians manage subject and level from the catalogue. The initial six sample books have editable editorial classifications. No external AI service is required. |
| QR pickup and return | Catalogue → Book details / QR | Generates a real QR code locally for the selected book URL. After opening the link and signing in, students request pickup or return. The request appears in My loans. A librarian confirms physical handover in Library loans; only confirmation creates or closes the loan. Pending requests can be cancelled by their owner or a librarian. |
| Reading progress | Book details → Track my reading; Overview → Update progress | Saves current page, total pages and an optional target finish date. Progress bars and completed-book counts update on Overview. |
| Study-group shelves | Community | Create or join a group, then add catalogue books and reading notes. Group names and creator display names are visible to signed-in members; notes are visible only to members who join the group. |
| Purchase voting | Community → Suggest a purchase | Suggest a title and author. Members can cast or remove one vote per suggestion. Suggestions are sorted by votes. |
| Reading challenges | Overview → Your challenges | Earn completion indicators for finishing one book, finishing three books, and finishing books by three different authors. Completion uses the page progress you report. |
| Reading insights | Overview → Reading insights | Favourite subject from completed books, number of books borrowed this calendar month, and distinct titles borrowed over time. |
| Loan renewal | My loans → Renew +7 days | One seven-day extension per active, non-overdue loan. Renewal is blocked if anyone is waiting. Ownership is checked on the server. |
| Lost/damaged reports | Help & reports | Submit a report against a book and follow its status. Librarians and administrators can respond and mark reports Open, In progress or Resolved. Other students cannot read your reports. |
| Saved books and catalogue filters | Catalogue | Save or unsave titles, filter available books or your saved list, and sort by title, author or available copies. |

## A short demonstration

1. Register a student account and sign in. Open Catalogue, save a book and borrow it.
2. Open My loans, renew it, and inspect its new due date.
3. Open its Book details, record reading progress, and check Overview.
4. Join a waiting list for another book. Inspect the queue position in Overview.
5. Request pickup for a book through Book details. Sign in as the demo librarian and confirm physical handover from Library loans.
6. Set a floor, aisle and shelf. Open the book details again to see the locator.
7. Create a study group, add a book and note, suggest a purchase and vote for it.
8. Submit a damaged-book report as a student. Respond as a librarian and check the response from the student's account.

## Design

The refreshed interface uses forest green, warm paper backgrounds, serif headings, rounded book cards, compact filters and a dedicated overview. A responsive layout adapts navigation, forms and card grids to narrow screens. Dialog forms keep book, progress, location and staff response actions close to the relevant record. Form labels, status messages and visible keyboard focus styles remain available.

## Operational details

- Reminders and reservation notifications are in-app, refreshed when you open the relevant screen. Email, SMS and background push are not configured.
- Queue reservations remain until borrowed, cancelled, or cleared by a role change. There is no automatic pickup expiry in this version.
- The existing immediate Borrow and Return actions remain available for the original demonstration workflow. QR handover requests provide the additional staff-confirmed workflow.
- QR codes use `APP_ORIGIN`, which defaults to localhost. A phone cannot reach another computer's localhost. Cross-device QR use requires hosting the application at an address reachable by the scanning device, with the matching configured origin and HTTPS cookie settings. The supplied server binds to loopback and can run behind a reverse proxy; this update does not publish the project.
- Progress and badges are self-reported reading aids. They are not attendance, examination or verified achievement records.
- The locator starts unassigned because real shelf coordinates were not supplied. A librarian fills those values rather than using invented building locations.
