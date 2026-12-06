'use strict';
module.exports=deps=>{const {db,audit}=deps;
 db.exec(`CREATE TABLE IF NOT EXISTS holds(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),book_id INTEGER REFERENCES books(id),UNIQUE(user_id,book_id));
 CREATE TABLE IF NOT EXISTS saved(user_id INTEGER REFERENCES users(id),book_id INTEGER REFERENCES books(id),PRIMARY KEY(user_id,book_id));
 CREATE TABLE IF NOT EXISTS reading(user_id INTEGER REFERENCES users(id),book_id INTEGER REFERENCES books(id),page INTEGER NOT NULL,total INTEGER NOT NULL,finish TEXT NOT NULL,PRIMARY KEY(user_id,book_id));
 CREATE TABLE IF NOT EXISTS renewals(loan_id INTEGER PRIMARY KEY REFERENCES loans(id));
 CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),title TEXT NOT NULL,author TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS votes(user_id INTEGER REFERENCES users(id),request_id INTEGER REFERENCES requests(id),PRIMARY KEY(user_id,request_id));
 CREATE TABLE IF NOT EXISTS groups(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),name TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS group_members(group_id INTEGER REFERENCES groups(id),user_id INTEGER REFERENCES users(id),PRIMARY KEY(group_id,user_id));
 CREATE TABLE IF NOT EXISTS group_books(id INTEGER PRIMARY KEY,group_id INTEGER REFERENCES groups(id),book_id INTEGER REFERENCES books(id),user_id INTEGER REFERENCES users(id),note TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS issues(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),book_id INTEGER REFERENCES books(id),kind TEXT NOT NULL,detail TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Open',response TEXT NOT NULL DEFAULT '');
 CREATE TABLE IF NOT EXISTS book_topics(book_id INTEGER PRIMARY KEY REFERENCES books(id),subject TEXT NOT NULL,level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 3));
 CREATE TABLE IF NOT EXISTS handovers(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),book_id INTEGER REFERENCES books(id),kind TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Pending');
 CREATE TABLE IF NOT EXISTS locations(book_id INTEGER PRIMARY KEY REFERENCES books(id),floor TEXT NOT NULL,aisle TEXT NOT NULL,shelf TEXT NOT NULL);`);
 for(const [title,subject,level] of [['Security Engineering','Security',3],['Clean Code','Programming',2],['The Pragmatic Programmer','Programming',2],['Designing Data-Intensive Applications','Data',3],['Software Engineering','Software',1],['Threat Modeling','Security',2]]){const b=db.prepare('SELECT id FROM books WHERE title=?').get(title);if(b)db.prepare('INSERT OR IGNORE INTO book_topics VALUES (?,?,?)').run(b.id,subject,level);}
 const checkQueue=(uid,bid,fail)=>{const count=db.prepare('SELECT count(*) n FROM holds WHERE book_id=?').get(bid).n;if(!count)return;const available=db.prepare('SELECT copies-(SELECT count(*) FROM loans WHERE book_id=? AND returned_at IS NULL) n FROM books WHERE id=?').get(bid,bid)?.n||0;const next=db.prepare('SELECT user_id FROM holds WHERE book_id=? ORDER BY id LIMIT ?').all(bid,Math.max(available,1));if(!next.some(h=>h.user_id===uid))fail(409,'Available copies are reserved for readers ahead of you in the queue.');};
 const handler=async c=>{const {req,route,user,url,body,fields,text,id,fail,mutate,send}=c;
 if(!['/api/hub','/api/save','/api/hold','/api/renew','/api/progress','/api/request','/api/vote','/api/group','/api/join','/api/group-book','/api/issue','/api/resolve','/api/location','/api/handover','/api/confirm-handover','/api/book-topic','/api/cancel-handover'].includes(route))return false;
 if(req.method==='GET'&&route==='/api/hub'){
 const books=db.prepare(`SELECT b.*,b.copies-(SELECT count(*) FROM loans WHERE book_id=b.id AND returned_at IS NULL) available,loc.floor,loc.aisle,loc.shelf,t.subject,t.level FROM books b LEFT JOIN locations loc ON loc.book_id=b.id LEFT JOIN book_topics t ON t.book_id=b.id ORDER BY b.title`).all();
 const loans=db.prepare(`SELECT l.*,b.title,b.author FROM loans l JOIN books b ON b.id=l.book_id WHERE l.user_id=? ORDER BY l.id DESC`).all(user.id);
 const holds=db.prepare(`SELECT h.*,b.title,(SELECT count(*) FROM holds x WHERE x.book_id=h.book_id AND x.id<=h.id) position FROM holds h JOIN books b ON b.id=h.book_id WHERE h.user_id=?`).all(user.id);
 const groups=db.prepare('SELECT g.*,u.name owner FROM groups g JOIN users u ON u.id=g.user_id').all();
 const members=db.prepare('SELECT group_id FROM group_members WHERE user_id=?').all(user.id).map(x=>x.group_id);
 const entries=db.prepare('SELECT gb.*,b.title,u.name FROM group_books gb JOIN books b ON b.id=gb.book_id JOIN users u ON u.id=gb.user_id JOIN group_members gm ON gm.group_id=gb.group_id WHERE gm.user_id=? ORDER BY gb.id DESC').all(user.id);
 send(200,{handovers:db.prepare('SELECT h.*,b.title,u.name FROM handovers h JOIN books b ON b.id=h.book_id JOIN users u ON u.id=h.user_id WHERE ?=1 OR h.user_id=? ORDER BY h.id DESC').all(user.role==='librarian'?1:0,user.id),books,loans,holds,saved:db.prepare('SELECT book_id FROM saved WHERE user_id=?').all(user.id).map(x=>x.book_id),reading:db.prepare('SELECT * FROM reading WHERE user_id=?').all(user.id),requests:db.prepare('SELECT r.*,(SELECT count(*) FROM votes WHERE request_id=r.id) votes,EXISTS(SELECT 1 FROM votes WHERE request_id=r.id AND user_id=?) voted FROM requests r ORDER BY votes DESC,r.id DESC').all(user.id),groups,members,entries,issues:db.prepare('SELECT i.*,b.title FROM issues i JOIN books b ON b.id=i.book_id WHERE ?=1 OR i.user_id=? ORDER BY i.id DESC').all(['librarian','admin'].includes(user.role)?1:0,user.id)});return true;
 }
 if(req.method!=='POST')fail(405,'Method not allowed.');
 const d=await body(req);
 mutate(null,()=>{
 const student=()=>{if(user.role!=='student')fail(403,'This feature is for student accounts.');};
 const book=()=>{id(d.bookId);if(!db.prepare('SELECT id FROM books WHERE id=?').get(d.bookId))fail(404,'Book not found.');};
 if(route==='/api/cancel-handover'){
 fields(d,['handoverId']);id(d.handoverId);const h=db.prepare('SELECT * FROM handovers WHERE id=?').get(d.handoverId);if(!h)fail(404,'Request not found.');if(h.user_id!==user.id&&user.role!=='librarian')fail(403,'You can cancel only your own requests.');if(h.status!=='Pending')fail(409,'Only pending requests can be cancelled.');db.prepare("UPDATE handovers SET status='Cancelled' WHERE id=?").run(h.id);
 }else if(route==='/api/book-topic'){
 fields(d,['bookId','subject','level']);if(user.role!=='librarian')fail(403,'Librarians only.');book();if(!Number.isInteger(d.level)||d.level<1||d.level>3)fail(400,'Choose a valid reading level.');db.prepare('INSERT INTO book_topics VALUES (?,?,?) ON CONFLICT(book_id) DO UPDATE SET subject=excluded.subject,level=excluded.level').run(d.bookId,text(d.subject,60,'subject'),d.level);
 }else if(route==='/api/handover'){
 fields(d,['bookId','kind']);student();book();if(!['Pickup','Return'].includes(d.kind))fail(400,'Choose pickup or return.');if(d.kind==='Pickup')deps.catalogue.assertBorrowable(d.bookId,fail);
 if(db.prepare("SELECT id FROM handovers WHERE user_id=? AND book_id=? AND kind=? AND status='Pending'").get(user.id,d.bookId,d.kind))fail(409,'You already have a pending request.');
 const loan=db.prepare('SELECT id FROM loans WHERE user_id=? AND book_id=? AND returned_at IS NULL').get(user.id,d.bookId);
 if(d.kind==='Return'&&!loan)fail(409,'You do not have an active loan for this book.');if(d.kind==='Pickup'&&loan)fail(409,'You already borrowed this book.');
 db.prepare('INSERT INTO handovers(user_id,book_id,kind) VALUES (?,?,?)').run(user.id,d.bookId,d.kind);
 }else if(route==='/api/confirm-handover'){
 fields(d,['handoverId']);if(user.role!=='librarian')fail(403,'Librarians only.');id(d.handoverId);
 const h=db.prepare('SELECT * FROM handovers WHERE id=?').get(d.handoverId);if(!h)fail(404,'Request not found.');if(h.status!=='Pending')fail(409,'This request was already confirmed.');
 if(h.kind==='Pickup'){
 if(db.prepare('SELECT role FROM users WHERE id=?').get(h.user_id)?.role!=='student')fail(409,'The requester is no longer a student.');
 deps.catalogue.assertBorrowable(h.book_id,fail);
 checkQueue(h.user_id,h.book_id,fail);
 const b=db.prepare('SELECT copies FROM books WHERE id=?').get(h.book_id),used=db.prepare('SELECT count(*) n FROM loans WHERE book_id=? AND returned_at IS NULL').get(h.book_id).n;
 if(used>=b.copies)fail(409,'No copies are available.');
 if(db.prepare('SELECT id FROM loans WHERE user_id=? AND book_id=? AND returned_at IS NULL').get(h.user_id,h.book_id))fail(409,'This reader already borrowed the book.');
 deps.circulation.assertCanBorrow(h.user_id,fail);
 if(deps.circulation.activeCount(h.user_id)>=3)fail(409,'This reader has reached the three-book loan limit.');
 const now=Date.now();db.prepare('INSERT INTO loans(user_id,book_id,borrowed_at,due_at) VALUES (?,?,?,?)').run(h.user_id,h.book_id,new Date(now).toISOString(),new Date(now+14*86400000).toISOString());db.prepare('DELETE FROM holds WHERE user_id=? AND book_id=?').run(h.user_id,h.book_id);
 }else{
 const l=db.prepare('SELECT * FROM loans WHERE user_id=? AND book_id=? AND returned_at IS NULL').get(h.user_id,h.book_id);if(!l)fail(409,'This book has already been returned.');deps.circulation.closeLoan(l,user.id);
 }
 db.prepare("UPDATE handovers SET status='Confirmed' WHERE id=?").run(h.id);
 deps.notify(h.user_id,`Staff confirmed your ${h.kind.toLowerCase()} of “${db.prepare('SELECT title FROM books WHERE id=?').get(h.book_id).title}”.`,'loans');
 }else if(route==='/api/save'||route==='/api/hold'){
 fields(d,['bookId','remove']);book();if(typeof d.remove!=='boolean')fail(400,'Choose add or remove.');
 const table=route==='/api/save'?'saved':'holds';if(table==='holds')student();if(table==='holds'&&!d.remove)deps.catalogue.assertBorrowable(d.bookId,fail);
 if(d.remove)db.prepare(`DELETE FROM ${table} WHERE user_id=? AND book_id=?`).run(user.id,d.bookId);
 else{if(table==='holds'&&db.prepare('SELECT id FROM loans WHERE user_id=? AND book_id=? AND returned_at IS NULL').get(user.id,d.bookId))fail(409,'You already borrowed this book.');db.prepare(`INSERT OR IGNORE INTO ${table}(user_id,book_id) VALUES (?,?)`).run(user.id,d.bookId);}
 }else if(route==='/api/renew'){
 fields(d,['loanId']);student();id(d.loanId);const l=db.prepare('SELECT * FROM loans WHERE id=?').get(d.loanId);
 if(!l||l.user_id!==user.id)fail(403,'Choose your own loan.');if(l.returned_at||l.lost_at||Date.parse(l.due_at)<Date.now())fail(409,'Only active, non-overdue loans can be renewed.');
 if(db.prepare('SELECT loan_id FROM renewals WHERE loan_id=?').get(l.id))fail(409,'This loan has already been renewed once.');
 if(db.prepare('SELECT id FROM holds WHERE book_id=?').get(l.book_id))fail(409,'Another reader is waiting for this book.');
 db.prepare('UPDATE loans SET due_at=? WHERE id=?').run(new Date(Date.parse(l.due_at)+7*86400000).toISOString(),l.id);db.prepare('INSERT INTO renewals VALUES (?)').run(l.id);
 }else if(route==='/api/progress'){
 fields(d,['bookId','page','total','finish']);book();if(!Number.isInteger(d.page)||!Number.isInteger(d.total)||d.page<0||d.total<1||d.page>d.total||d.total>100000)fail(400,'Enter valid page numbers.');
 if(typeof d.finish!=='string'||(d.finish!==''&&(!/^\d{4}-\d{2}-\d{2}$/.test(d.finish)||!Number.isFinite(Date.parse(d.finish)))))fail(400,'Enter a finish date.');
 db.prepare('INSERT INTO reading VALUES (?,?,?,?,?) ON CONFLICT(user_id,book_id) DO UPDATE SET page=excluded.page,total=excluded.total,finish=excluded.finish').run(user.id,d.bookId,d.page,d.total,d.finish);
 }else if(route==='/api/request'){
 fields(d,['title','author']);const title=text(d.title,150,'title'),author=text(d.author,100,'author');if(db.prepare('SELECT count(*) n FROM requests WHERE user_id=?').get(user.id).n>=20)fail(409,'You can suggest up to 20 books.');db.prepare('INSERT INTO requests(user_id,title,author) VALUES (?,?,?)').run(user.id,title,author);
 }else if(route==='/api/vote'){
 fields(d,['requestId']);id(d.requestId);if(!db.prepare('SELECT id FROM requests WHERE id=?').get(d.requestId))fail(404,'Request not found.');if(db.prepare('SELECT 1 FROM votes WHERE user_id=? AND request_id=?').get(user.id,d.requestId))db.prepare('DELETE FROM votes WHERE user_id=? AND request_id=?').run(user.id,d.requestId);else db.prepare('INSERT INTO votes VALUES (?,?)').run(user.id,d.requestId);
 }else if(route==='/api/group'){
 fields(d,['name']);const name=text(d.name,80,'group name');if(db.prepare('SELECT count(*) n FROM groups WHERE user_id=?').get(user.id).n>=10)fail(409,'You can create up to 10 groups.');const gid=Number(db.prepare('INSERT INTO groups(user_id,name) VALUES (?,?)').run(user.id,name).lastInsertRowid);db.prepare('INSERT INTO group_members VALUES (?,?)').run(gid,user.id);
 }else if(route==='/api/join'){
 fields(d,['groupId']);id(d.groupId);if(!db.prepare('SELECT id FROM groups WHERE id=?').get(d.groupId))fail(404,'Group not found.');db.prepare('INSERT OR IGNORE INTO group_members VALUES (?,?)').run(d.groupId,user.id);
 }else if(route==='/api/group-book'){
 fields(d,['groupId','bookId','note']);book();id(d.groupId);if(!db.prepare('SELECT 1 FROM group_members WHERE group_id=? AND user_id=?').get(d.groupId,user.id))fail(403,'Join this group first.');const note=text(d.note,500,'note');db.prepare('INSERT INTO group_books(group_id,book_id,user_id,note) VALUES (?,?,?,?)').run(d.groupId,d.bookId,user.id,note);
 }else if(route==='/api/issue'){
 fields(d,['bookId','kind','detail']);book();if(!['Lost','Damaged'].includes(d.kind))fail(400,'Choose lost or damaged.');const detail=text(d.detail,500,'details');
 // Link the report to the reporter's own active loan, so staff can act on that loan.
 const loan=db.prepare('SELECT id FROM loans WHERE user_id=? AND book_id=? AND returned_at IS NULL AND lost_at IS NULL').get(user.id,d.bookId);
 if(d.kind==='Lost'&&user.role==='student'&&!loan)fail(409,'You can report a book lost only while it is on loan to you.');
 if(loan&&db.prepare("SELECT 1 FROM issues WHERE loan_id=? AND kind=? AND outcome='' AND status!='Resolved'").get(loan.id,d.kind))fail(409,'You already have an open report for this loan.');
 db.prepare('INSERT INTO issues(user_id,book_id,kind,detail,loan_id) VALUES (?,?,?,?,?)').run(user.id,d.bookId,d.kind,detail,loan?.id??null);
 }else if(route==='/api/resolve'){
 fields(d,['issueId','status','response']);if(!['librarian','admin'].includes(user.role))fail(403,'Staff only.');id(d.issueId);if(!['Open','In progress','Resolved'].includes(d.status))fail(400,'Choose a valid status.');const issue=db.prepare('SELECT i.*,b.title FROM issues i JOIN books b ON b.id=i.book_id WHERE i.id=?').get(d.issueId);if(!issue)fail(404,'Report not found.');db.prepare('UPDATE issues SET status=?,response=? WHERE id=?').run(d.status,text(d.response,500,'response'),d.issueId);deps.notify(issue.user_id,`Library staff updated your ${issue.kind.toLowerCase()} report for “${issue.title}”: ${d.status}.`,'issues');
 }else if(route==='/api/location'){
 fields(d,['bookId','floor','aisle','shelf']);if(user.role!=='librarian')fail(403,'Librarians only.');book();db.prepare('INSERT INTO locations VALUES (?,?,?,?) ON CONFLICT(book_id) DO UPDATE SET floor=excluded.floor,aisle=excluded.aisle,shelf=excluded.shelf').run(d.bookId,text(d.floor,40,'floor'),text(d.aisle,40,'aisle'),text(d.shelf,40,'shelf'));
 }
 audit(user.id,route.slice(5),d.bookId||d.loanId||d.groupId||'');
 });send(200,{ok:true});return true;
 };handler.checkQueue=checkQueue;return handler;
};
