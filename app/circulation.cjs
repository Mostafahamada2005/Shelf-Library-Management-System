'use strict';
// Circulation rules: waiting-list pickup windows, overdue borrowing blocks,
// fines, and lost/damaged outcomes. Amounts are stored in minor units (1/100).
const DAY = 86400000;
const config = {
  currency: process.env.LIBRARY_CURRENCY || 'EGP',
  finePerDay: 500,      // 5.00 per day late
  overdueCap: 10000,    // at most 100.00 per overdue loan
  blockAt: 5000,        // unpaid fines of 50.00 or more block borrowing
  maxCharge: 1000000,   // staff charges up to 10,000.00
  pickupDays: 3         // days to collect a book once it is ready for you
};
module.exports = ({ db, audit, notify = () => {} }) => {
  const titleOf = bookId => db.prepare('SELECT title FROM books WHERE id=?').get(bookId)?.title || 'A book';
  const addColumn = (table, column, definition) => {
    if (!db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name=?').get(table, column))
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };
  addColumn('holds', 'ready_at', 'TEXT');
  addColumn('loans', 'lost_at', 'TEXT');
  addColumn('issues', 'loan_id', 'INTEGER REFERENCES loans(id)');
  addColumn('issues', 'outcome', "TEXT NOT NULL DEFAULT ''");
  db.exec(`CREATE TABLE IF NOT EXISTS fines(
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), loan_id INTEGER REFERENCES loans(id),
    kind TEXT NOT NULL CHECK(kind IN ('Overdue','Lost','Damaged')), amount INTEGER NOT NULL CHECK(amount>0),
    created TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Unpaid' CHECK(status IN ('Unpaid','Paid','Waived')),
    settled_at TEXT, settled_by INTEGER REFERENCES users(id), UNIQUE(loan_id,kind));`);

  const money = n => `${(n / 100).toFixed(2)} ${config.currency}`;
  const available = bookId => Math.max(0, db.prepare('SELECT copies-(SELECT count(*) FROM loans WHERE book_id=? AND returned_at IS NULL) n FROM books WHERE id=?').get(bookId, bookId)?.n || 0);

  // A reader whose turn has come gets a pickup window. If it passes, their place
  // is released to the next reader instead of reserving the copy forever.
  function processHolds() {
    const now = Date.now(), cutoff = new Date(now - config.pickupDays * DAY).toISOString();
    for (const h of db.prepare('SELECT id,user_id,book_id FROM holds WHERE ready_at IS NOT NULL AND ready_at<=?').all(cutoff)) {
      db.prepare('DELETE FROM holds WHERE id=?').run(h.id);
      audit(null, 'hold_expired', `${h.user_id}:${h.book_id}`);
      notify(h.user_id, `Your reservation for “${titleOf(h.book_id)}” expired because it was not collected within ${config.pickupDays} days.`, 'catalogue');
    }
    for (const { book_id } of db.prepare('SELECT DISTINCT book_id FROM holds').all()) {
      const free = available(book_id);
      db.prepare('SELECT id,user_id,ready_at FROM holds WHERE book_id=? ORDER BY id').all(book_id).forEach((h, i) => {
        if (i < free) { if (!h.ready_at) {
          db.prepare('UPDATE holds SET ready_at=? WHERE id=?').run(new Date(now).toISOString(), h.id);
          notify(h.user_id, `“${titleOf(book_id)}” is ready for you. Borrow it within ${config.pickupDays} days or your place passes to the next reader.`, 'dashboard');
        } }
        else if (h.ready_at) db.prepare('UPDATE holds SET ready_at=NULL WHERE id=?').run(h.id);
      });
    }
  }

  const outstanding = userId => db.prepare("SELECT coalesce(sum(amount),0) n FROM fines WHERE user_id=? AND status='Unpaid'").get(userId).n;
  const activeCount = userId => db.prepare('SELECT count(*) n FROM loans WHERE user_id=? AND returned_at IS NULL AND lost_at IS NULL').get(userId).n;
  function assertCanBorrow(userId, fail) {
    if (db.prepare('SELECT 1 FROM loans WHERE user_id=? AND returned_at IS NULL AND lost_at IS NULL AND due_at<?').get(userId, new Date().toISOString()))
      fail(409, 'Overdue books must be returned before borrowing another.');
    if (outstanding(userId) >= config.blockAt)
      fail(409, `Unpaid fines of ${money(config.blockAt)} or more must be settled with library staff before borrowing.`);
  }

  // Ends a loan. A late return creates an overdue fine; a book previously
  // confirmed lost is treated as found and its unpaid replacement charge waived.
  function closeLoan(loan, actorId) {
    const now = new Date();
    db.prepare('UPDATE loans SET returned_at=? WHERE id=?').run(now.toISOString(), loan.id);
    if (loan.lost_at) {
      db.prepare("UPDATE fines SET status='Waived',settled_at=?,settled_by=? WHERE loan_id=? AND kind='Lost' AND status='Unpaid'").run(now.toISOString(), actorId, loan.id);
      audit(actorId, 'lost_book_found', loan.id);
      return;
    }
    const late = Math.ceil((now.getTime() - Date.parse(loan.due_at)) / DAY);
    if (late > 0) {
      const amount = Math.min(late * config.finePerDay, config.overdueCap);
      db.prepare("INSERT OR IGNORE INTO fines(user_id,loan_id,kind,amount,created) VALUES (?,?,'Overdue',?,?)").run(loan.user_id, loan.id, amount, now.toISOString());
      audit(actorId, 'fine_overdue', `${loan.id}:${amount}`);
      notify(loan.user_id, `“${titleOf(loan.book_id)}” was returned ${late} day${late === 1 ? '' : 's'} late. A fine of ${money(amount)} was added.`, 'loans');
    }
  }

  const charge = (value, fail, allowZero) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) fail(400, 'Enter a valid charge amount.');
    const amount = Math.round(value * 100);
    if (amount < (allowZero ? 0 : 1) || amount > config.maxCharge) fail(400, `Enter a charge between ${allowZero ? '0' : '0.01'} and ${(config.maxCharge / 100).toFixed(2)}.`);
    return amount;
  };

  const handler = async c => {
    const { req, route, user, body, fields, id, fail, mutate, send } = c;
    if (!['/api/circulation', '/api/fine-settle', '/api/issue-outcome', '/api/lost-replaced'].includes(route)) return false;
    const staff = ['librarian', 'admin'].includes(user.role);
    if (route === '/api/circulation') {
      if (req.method !== 'GET') fail(405, 'Method not allowed.');
      const fines = db.prepare(`SELECT f.*,u.name,b.title FROM fines f JOIN users u ON u.id=f.user_id LEFT JOIN loans l ON l.id=f.loan_id LEFT JOIN books b ON b.id=l.book_id WHERE ?=1 OR f.user_id=? ORDER BY (f.status='Unpaid') DESC,f.id DESC LIMIT 200`).all(staff ? 1 : 0, user.id);
      send(200, { currency: config.currency, finePerDay: config.finePerDay, blockAt: config.blockAt, pickupDays: config.pickupDays, outstanding: outstanding(user.id), fines });
      return true;
    }
    if (req.method !== 'POST') fail(405, 'Method not allowed.');
    const d = await body(req);
    // Money and loss decisions belong to circulation staff (librarians), not identity administrators.
    mutate(['librarian'], () => {
      const now = new Date().toISOString();
      if (route === '/api/fine-settle') {
        fields(d, ['fineId', 'action']); id(d.fineId);
        if (!['Paid', 'Waived'].includes(d.action)) fail(400, 'Choose Paid or Waived.');
        const fine = db.prepare('SELECT * FROM fines WHERE id=?').get(d.fineId);
        if (!fine) fail(404, 'Fine not found.');
        if (fine.status !== 'Unpaid') fail(409, 'This fine is already settled.');
        db.prepare('UPDATE fines SET status=?,settled_at=?,settled_by=? WHERE id=?').run(d.action, now, user.id, fine.id);
        audit(user.id, 'fine_' + d.action.toLowerCase(), `${fine.id}:${fine.amount}`);
        notify(fine.user_id, `Your ${fine.kind.toLowerCase()} fine of ${money(fine.amount)} was ${d.action === 'Paid' ? 'marked paid' : 'waived'}.`, 'loans');
      } else if (route === '/api/lost-replaced') {
        fields(d, ['loanId']); id(d.loanId);
        const loan = db.prepare('SELECT * FROM loans WHERE id=?').get(d.loanId);
        if (!loan) fail(404, 'Loan not found.');
        if (!loan.lost_at || loan.returned_at) fail(409, 'Only open lost-book records can be closed.');
        db.prepare('UPDATE loans SET returned_at=? WHERE id=?').run(now, loan.id);
        audit(user.id, 'lost_book_replaced', loan.id);
      } else {
        fields(d, ['issueId', 'outcome', 'charge']); id(d.issueId);
        const issue = db.prepare('SELECT * FROM issues WHERE id=?').get(d.issueId);
        if (!issue) fail(404, 'Report not found.');
        if (issue.outcome) fail(409, 'An outcome was already recorded for this report.');
        if (!issue.loan_id) fail(409, 'This report is not linked to the reader’s loan, so no outcome can be charged.');
        const loan = db.prepare('SELECT * FROM loans WHERE id=?').get(issue.loan_id);
        if (d.outcome === 'lost') {
          if (issue.kind !== 'Lost') fail(409, 'Only lost-book reports can be confirmed as lost.');
          if (loan.returned_at) fail(409, 'This book has already been returned.');
          if (loan.lost_at) fail(409, 'This loan is already marked lost.');
          const amount = charge(d.charge, fail, true);
          db.prepare('UPDATE loans SET lost_at=? WHERE id=?').run(now, loan.id);
          db.prepare("UPDATE handovers SET status='Cancelled' WHERE user_id=? AND book_id=? AND kind='Return' AND status='Pending'").run(loan.user_id, loan.book_id);
          if (amount) db.prepare("INSERT INTO fines(user_id,loan_id,kind,amount,created) VALUES (?,?,'Lost',?,?)").run(loan.user_id, loan.id, amount, now);
          audit(user.id, 'loan_lost', `${loan.id}:${amount}`);
        } else if (d.outcome === 'damage') {
          if (issue.kind !== 'Damaged') fail(409, 'Only damage reports can carry a damage charge.');
          const amount = charge(d.charge, fail, false);
          if (db.prepare("SELECT 1 FROM fines WHERE loan_id=? AND kind='Damaged'").get(loan.id)) fail(409, 'This loan already has a damage charge.');
          db.prepare("INSERT INTO fines(user_id,loan_id,kind,amount,created) VALUES (?,?,'Damaged',?,?)").run(loan.user_id, loan.id, amount, now);
          audit(user.id, 'fine_damage', `${loan.id}:${amount}`);
        } else fail(400, 'Choose lost or damage.');
        db.prepare("UPDATE issues SET outcome=?,status='Resolved' WHERE id=?").run(d.outcome, issue.id);
        const charged = db.prepare("SELECT amount FROM fines WHERE loan_id=? AND kind=?").get(loan.id, d.outcome === 'lost' ? 'Lost' : 'Damaged')?.amount;
        notify(loan.user_id, `Your ${d.outcome === 'lost' ? 'lost-book' : 'damage'} report for “${titleOf(loan.book_id)}” was resolved${charged ? ` with a charge of ${money(charged)}` : ' with no charge'}.`, 'loans');
      }
    });
    send(200, { ok: true });
    return true;
  };
  return { handler, processHolds, assertCanBorrow, closeLoan, activeCount, outstanding, config };
};
