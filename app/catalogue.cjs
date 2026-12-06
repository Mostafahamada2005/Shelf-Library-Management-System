'use strict';
// Book database: full records, bulk import, withdrawal, reviews, the staff
// overdue report and the in-app notification centre.
const starter = require('./catalogue-data.cjs');
const FLOORS = {
  Literature: ['1', 'A'], History: ['1', 'B'], Psychology: ['1', 'C'], 'Self-development': ['1', 'C'], Business: ['1', 'D'], Economics: ['1', 'D'],
  Science: ['2', 'A'], Mathematics: ['2', 'B'],
  Programming: ['3', 'A'], Software: ['3', 'B'], Algorithms: ['3', 'C'], Data: ['3', 'D'], AI: ['3', 'D'], Security: ['3', 'E'], Networks: ['3', 'F'], Systems: ['3', 'F'], Design: ['3', 'G']
};
const FORMATS = ['Print', 'Large print', 'E-book', 'Audiobook', 'Braille'];
module.exports = ({ db, audit, notify }, options = {}) => {
  db.exec(`CREATE TABLE IF NOT EXISTS book_info(
      book_id INTEGER PRIMARY KEY REFERENCES books(id), isbn TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
      added_at TEXT NOT NULL, withdrawn INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS reviews(
      user_id INTEGER NOT NULL REFERENCES users(id), book_id INTEGER NOT NULL REFERENCES books(id),
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), text TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY(user_id,book_id));
    CREATE TABLE IF NOT EXISTS reminders(loan_id INTEGER NOT NULL REFERENCES loans(id), kind TEXT NOT NULL, PRIMARY KEY(loan_id,kind));
    CREATE TABLE IF NOT EXISTS app_flags(name TEXT PRIMARY KEY);`);
  const now = () => new Date().toISOString();
  // Every book gets an info row, so "added" dates and withdrawal always exist.
  db.prepare('INSERT OR IGNORE INTO book_info(book_id,added_at) SELECT id,? FROM books').run(now());

  function saveDetails(bookId, d) {
    db.prepare(`INSERT INTO book_info(book_id,isbn,description,added_at) VALUES (?,?,?,?)
      ON CONFLICT(book_id) DO UPDATE SET isbn=excluded.isbn,description=excluded.description`).run(bookId, d.isbn || '', d.description || '', now());
    if (d.subject) db.prepare('INSERT INTO book_topics VALUES (?,?,?) ON CONFLICT(book_id) DO UPDATE SET subject=excluded.subject,level=excluded.level').run(bookId, d.subject, d.level || 1);
    const m = db.prepare('SELECT * FROM metadata WHERE book_id=?').get(bookId) || { edition: '', family: '', format: 'Print', digital_url: '', license: '' };
    db.prepare(`INSERT INTO metadata VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(book_id) DO UPDATE SET year=excluded.year,publisher=excluded.publisher,edition=excluded.edition,format=excluded.format`)
      .run(bookId, d.year || '', d.publisher || '', d.edition ?? m.edition, m.family, d.format || m.format, m.digital_url, m.license);
    if (d.floor && d.aisle && d.shelf) db.prepare('INSERT INTO locations VALUES (?,?,?,?) ON CONFLICT(book_id) DO UPDATE SET floor=excluded.floor,aisle=excluded.aisle,shelf=excluded.shelf').run(bookId, d.floor, d.aisle, d.shelf);
  }

  // Load the starter catalogue once per database. Titles already present keep
  // their copies and loans; only missing details are filled in.
  if (options.starter && !db.prepare("SELECT 1 FROM app_flags WHERE name='starter-catalogue-1'").get()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const perAisle = {};
      for (const [title, author, year, publisher, edition, subject, level, copies, description] of starter) {
        const [floor, aisle] = FLOORS[subject] || ['1', 'Z'];
        perAisle[floor + aisle] = (perAisle[floor + aisle] || 0) + 1;
        const shelf = String(Math.ceil(perAisle[floor + aisle] / 4)); // four titles per shelf
        let book = db.prepare('SELECT id FROM books WHERE title=? COLLATE NOCASE').get(title);
        if (!book) book = { id: Number(db.prepare('INSERT INTO books(title,author,copies) VALUES (?,?,?)').run(title, author, copies).lastInsertRowid) };
        const known = db.prepare('SELECT 1 FROM metadata WHERE book_id=?').get(book.id);
        if (!known) saveDetails(book.id, { year, publisher, edition, subject, level, description, format: 'Print',
          ...(db.prepare('SELECT 1 FROM locations WHERE book_id=?').get(book.id) ? {} : { floor, aisle, shelf }) });
        else if (!db.prepare("SELECT description FROM book_info WHERE book_id=?").get(book.id)?.description) db.prepare('UPDATE book_info SET description=? WHERE book_id=?').run(description, book.id);
      }
      db.prepare("INSERT INTO app_flags VALUES ('starter-catalogue-1')").run();
      audit(null, 'starter_catalogue', `${starter.length} titles`);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }

  const isWithdrawn = bookId => !!db.prepare('SELECT withdrawn FROM book_info WHERE book_id=?').get(bookId)?.withdrawn;
  const assertBorrowable = (bookId, fail) => { if (isWithdrawn(bookId)) fail(409, 'This book has been withdrawn from the collection.'); };

  function list(q, staff) {
    if (q.length > 100) return null;
    const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
    return db.prepare(`SELECT b.*, b.copies-(SELECT count(*) FROM loans l WHERE l.book_id=b.id AND l.returned_at IS NULL) available,
        t.subject, t.level, m.year, m.publisher, m.edition, m.format, i.isbn, i.description, coalesce(i.added_at,'') added_at, coalesce(i.withdrawn,0) withdrawn,
        loc.floor, loc.aisle, loc.shelf,
        (SELECT round(avg(rating),1) FROM reviews r WHERE r.book_id=b.id) rating,
        (SELECT count(*) FROM reviews r WHERE r.book_id=b.id) review_count,
        (SELECT count(*) FROM loans l WHERE l.book_id=b.id) loan_count
      FROM books b LEFT JOIN book_topics t ON t.book_id=b.id LEFT JOIN metadata m ON m.book_id=b.id
      LEFT JOIN book_info i ON i.book_id=b.id LEFT JOIN locations loc ON loc.book_id=b.id
      WHERE (:staff=1 OR coalesce(i.withdrawn,0)=0) AND (b.title LIKE :q ESCAPE '\\' OR b.author LIKE :q ESCAPE '\\' OR t.subject LIKE :q ESCAPE '\\'
        OR i.isbn LIKE :q ESCAPE '\\' OR m.publisher LIKE :q ESCAPE '\\' OR i.description LIKE :q ESCAPE '\\')
      ORDER BY b.title LIMIT 1000`).all({ q: like, staff: staff ? 1 : 0 });
  }

  // Reminders run with hold processing: one "due soon" and one "overdue" notice per loan.
  function processReminders() {
    const soon = new Date(Date.now() + 2 * 86400000).toISOString(), t = now();
    for (const l of db.prepare(`SELECT l.id,l.user_id,l.due_at,b.title FROM loans l JOIN books b ON b.id=l.book_id
        WHERE l.returned_at IS NULL AND l.lost_at IS NULL AND l.due_at<=? AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.loan_id=l.id AND r.kind=(CASE WHEN l.due_at<? THEN 'overdue' ELSE 'soon' END))`).all(soon, t)) {
      const kind = l.due_at < t ? 'overdue' : 'soon';
      db.prepare('INSERT INTO reminders VALUES (?,?)').run(l.id, kind);
      notify(l.user_id, kind === 'overdue' ? `“${l.title}” is overdue. Return it to keep borrowing; late fines apply per day.` : `“${l.title}” is due ${new Date(l.due_at).toDateString()}. Renew or return it soon.`, 'loans');
    }
  }

  const clean = (text, value, max, label, required) => {
    if (value === undefined || value === '') { if (required) text(value, max, label); return ''; }
    return text(value, max, label);
  };
  function bookFields(d, { text, fail }) {
    const out = { title: text(d.title, 150, 'title'), author: text(d.author, 100, 'author') };
    if (!Number.isSafeInteger(d.copies) || d.copies < 1 || d.copies > 100) fail(400, 'Copies must be a whole number between 1 and 100.');
    out.copies = d.copies;
    out.isbn = clean(text, d.isbn, 17, 'ISBN');
    if (out.isbn && !/^(97[89][- ]?)?(\d[- ]?){9}[\dX]$/i.test(out.isbn)) fail(400, 'Enter a 10- or 13-digit ISBN.');
    out.year = clean(text, d.year, 4, 'year'); if (out.year && !/^\d{4}$/.test(out.year)) fail(400, 'Enter a four-digit publication year.');
    out.publisher = clean(text, d.publisher, 120, 'publisher');
    out.edition = clean(text, d.edition, 40, 'edition');
    out.subject = clean(text, d.subject, 60, 'subject');
    out.level = d.level === undefined || d.level === '' ? 1 : d.level;
    if (!Number.isInteger(out.level) || out.level < 1 || out.level > 3) fail(400, 'Choose a reading level from 1 to 3.');
    out.description = clean(text, d.description, 1000, 'description');
    out.format = d.format || 'Print'; if (!FORMATS.includes(out.format)) fail(400, 'Choose a valid format.');
    for (const k of ['floor', 'aisle', 'shelf']) out[k] = clean(text, d[k], 40, k);
    if ([out.floor, out.aisle, out.shelf].some(Boolean) && ![out.floor, out.aisle, out.shelf].every(Boolean)) fail(400, 'Enter floor, aisle and shelf together, or leave all three empty.');
    return out;
  }
  const BOOK_KEYS = ['id', 'title', 'author', 'copies', 'isbn', 'year', 'publisher', 'edition', 'subject', 'level', 'description', 'format', 'floor', 'aisle', 'shelf'];
  function saveBook(d, c, actorId) {
    const b = bookFields(d, c);
    let bookId = d.id === undefined ? null : c.id(d.id);
    if (bookId) {
      if (!db.prepare('SELECT id FROM books WHERE id=?').get(bookId)) c.fail(404, 'Book not found.');
      const borrowed = db.prepare('SELECT count(*) n FROM loans WHERE book_id=? AND returned_at IS NULL').get(bookId).n;
      if (b.copies < borrowed) c.fail(409, 'Copies cannot be fewer than active loans.');
      db.prepare('UPDATE books SET title=?,author=?,copies=? WHERE id=?').run(b.title, b.author, b.copies, bookId);
    } else {
      if (db.prepare('SELECT 1 FROM books WHERE title=? COLLATE NOCASE AND author=? COLLATE NOCASE').get(b.title, b.author)) c.fail(409, `“${b.title}” is already in the catalogue. Edit it to add copies.`);
      bookId = Number(db.prepare('INSERT INTO books(title,author,copies) VALUES (?,?,?)').run(b.title, b.author, b.copies).lastInsertRowid);
    }
    saveDetails(bookId, b);
    audit(actorId, 'book_saved', bookId);
    return bookId;
  }

  const handler = async c => {
    const { req, route, user, url, body, fields, id, fail, mutate, send, text } = c;
    if (!route.startsWith('/api/catalogue/') && !route.startsWith('/api/notifications')) return false;
    const staff = ['librarian', 'admin'].includes(user.role);
    if (req.method === 'GET') {
      if (route === '/api/notifications') {
        send(200, { unread: db.prepare('SELECT count(*) n FROM notifications WHERE user_id=? AND read=0').get(user.id).n,
          items: db.prepare('SELECT id,text,link,created,read FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50').all(user.id) });
        return true;
      }
      if (route === '/api/catalogue/reviews') {
        const bookId = id(Number(url.searchParams.get('bookId')));
        const reviews = db.prepare('SELECT r.user_id,r.rating,r.text,r.created,u.name FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.book_id=? ORDER BY r.created DESC LIMIT 100').all(bookId);
        const canReview = user.role === 'student' && !!db.prepare('SELECT 1 FROM loans WHERE user_id=? AND book_id=?').get(user.id, bookId);
        send(200, { reviews, canReview, mine: reviews.find(r => r.user_id === user.id) || null });
        return true;
      }
      if (route === '/api/catalogue/overdue') {
        if (!staff) fail(403, 'Library staff only.');
        send(200, { loans: db.prepare(`SELECT l.id,l.due_at,l.borrowed_at,b.title,u.name,u.username FROM loans l JOIN books b ON b.id=l.book_id JOIN users u ON u.id=l.user_id
          WHERE l.returned_at IS NULL AND l.lost_at IS NULL AND l.due_at<? ORDER BY l.due_at LIMIT 500`).all(now()) });
        return true;
      }
      fail(404, 'Action not found.');
    }
    if (req.method !== 'POST') fail(405, 'Method not allowed.');
    const large = route === '/api/catalogue/import';
    const d = await body(req, large ? 262144 : 8192);
    let result = {};
    if (route === '/api/notifications/read') {
      fields(d, ['id']);
      mutate(null, () => { if (d.id === undefined) db.prepare('UPDATE notifications SET read=1 WHERE user_id=?').run(user.id); else db.prepare('UPDATE notifications SET read=1 WHERE id=? AND user_id=?').run(id(d.id), user.id); });
      send(200, { ok: true }); return true;
    }
    if (route === '/api/catalogue/review' || route === '/api/catalogue/review-remove') {
      mutate(null, () => {
        if (route === '/api/catalogue/review') {
          fields(d, ['bookId', 'rating', 'text']); id(d.bookId);
          if (user.role !== 'student') fail(403, 'Reviews are written by readers.');
          if (!db.prepare('SELECT 1 FROM loans WHERE user_id=? AND book_id=?').get(user.id, d.bookId)) fail(403, 'Borrow this book before reviewing it.');
          if (!Number.isInteger(d.rating) || d.rating < 1 || d.rating > 5) fail(400, 'Choose a rating from 1 to 5 stars.');
          const words = d.text === '' ? '' : text(d.text, 600, 'review');
          db.prepare('INSERT INTO reviews VALUES (?,?,?,?,?) ON CONFLICT(user_id,book_id) DO UPDATE SET rating=excluded.rating,text=excluded.text,created=excluded.created').run(user.id, d.bookId, d.rating, words, now());
          audit(user.id, 'review_saved', d.bookId);
        } else {
          fields(d, ['bookId', 'userId']); id(d.bookId); id(d.userId);
          if (d.userId !== user.id && !staff) fail(403, 'You can remove only your own review.');
          if (!db.prepare('DELETE FROM reviews WHERE user_id=? AND book_id=?').run(d.userId, d.bookId).changes) fail(404, 'Review not found.');
          if (d.userId !== user.id) notify(d.userId, 'Library staff removed one of your reviews under the community guidelines.', '');
          audit(user.id, 'review_removed', `${d.bookId}:${d.userId}`);
        }
      });
      send(200, { ok: true }); return true;
    }
    mutate(['librarian'], () => {
      if (route === '/api/catalogue/book') {
        fields(d, BOOK_KEYS); result.bookId = saveBook(d, c, user.id);
      } else if (route === '/api/catalogue/import') {
        fields(d, ['rows']);
        if (!Array.isArray(d.rows) || !d.rows.length || d.rows.length > 500) fail(400, 'Import 1 to 500 books at a time.');
        let added = 0, updated = 0;
        d.rows.forEach((row, i) => {
          if (!row || typeof row !== 'object' || Array.isArray(row)) fail(400, `Row ${i + 1}: invalid book.`);
          try {
            fields(row, BOOK_KEYS.filter(k => k !== 'id'));
            const existing = db.prepare('SELECT id,copies FROM books WHERE title=? COLLATE NOCASE AND author=? COLLATE NOCASE').get(String(row.title || '').trim(), String(row.author || '').trim());
            if (existing) { saveBook({ ...row, id: existing.id, copies: Math.max(existing.copies, row.copies) }, c, user.id); updated++; }
            else { saveBook(row, c, user.id); added++; }
          } catch (error) { if (error.status) fail(error.status, `Row ${i + 1}: ${error.message}`); throw error; }
        });
        audit(user.id, 'catalogue_import', `${added} added, ${updated} updated`);
        result = { added, updated };
      } else if (route === '/api/catalogue/withdraw') {
        fields(d, ['bookId', 'withdrawn']); id(d.bookId);
        if (typeof d.withdrawn !== 'boolean') fail(400, 'Choose withdraw or restore.');
        if (!db.prepare('SELECT id FROM books WHERE id=?').get(d.bookId)) fail(404, 'Book not found.');
        if (d.withdrawn && db.prepare('SELECT 1 FROM loans WHERE book_id=? AND returned_at IS NULL').get(d.bookId)) fail(409, 'Wait until every copy is returned before withdrawing this book.');
        db.prepare('INSERT INTO book_info(book_id,added_at,withdrawn) VALUES (?,?,?) ON CONFLICT(book_id) DO UPDATE SET withdrawn=excluded.withdrawn').run(d.bookId, now(), d.withdrawn ? 1 : 0);
        if (d.withdrawn) {
          const title = db.prepare('SELECT title FROM books WHERE id=?').get(d.bookId).title;
          for (const h of db.prepare('SELECT user_id FROM holds WHERE book_id=?').all(d.bookId)) notify(h.user_id, `“${title}” was withdrawn from the collection, so your reservation was cancelled.`, 'catalogue');
          db.prepare('DELETE FROM holds WHERE book_id=?').run(d.bookId);
          db.prepare("UPDATE handovers SET status='Cancelled' WHERE book_id=? AND kind='Pickup' AND status='Pending'").run(d.bookId);
        }
        audit(user.id, d.withdrawn ? 'book_withdrawn' : 'book_restored', d.bookId);
      } else fail(404, 'Action not found.');
    });
    send(200, { ok: true, ...result });
    return true;
  };
  return { handler, list, assertBorrowable, processReminders, FORMATS };
};
