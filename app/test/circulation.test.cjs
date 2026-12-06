'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createApp}=require('../server.cjs');
const port=3271,origin=`http://localhost:${port}`,dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-circulation-'));
const DAY=86400000;
let app,db,a,b,c,d,librarian,admin;
async function req(route,data,user){const r=await fetch(origin+'/api/'+route,{method:data===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',...(user?{Cookie:user.cookie,'X-CSRF-Token':user.csrf}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
async function login(username,password){const r=await req('login',{username,password});assert.equal(r.status,200);const me=await req('me',undefined,{cookie:r.cookie});return {cookie:r.cookie,csrf:me.data.csrf,id:me.data.user.id};}
async function student(username){assert.equal((await req('register',{username,name:username,password:'LongPassword123!'})).status,201);return login(username,'LongPassword123!');}
const activeLoan=(user,bookId)=>db.prepare('SELECT * FROM loans WHERE user_id=? AND book_id=? AND returned_at IS NULL').get(user.id,bookId);
before(async()=>{
  app=await createApp({port,dataDir});db=app.store.db;await new Promise(r=>app.server.listen(port,'127.0.0.1',r));
  const acct=role=>app.accounts.find(x=>x.role===role);
  a=await login('student',acct('student').password);librarian=await login('librarian',acct('librarian').password);admin=await login('admin',acct('admin').password);
  b=await student('reader.b');c=await student('reader.c');d=await student('reader.d');
});
after(async()=>{await app.close();fs.rmSync(dataDir,{recursive:true,force:true});});

test('overdue loans block borrowing, late returns create fines, unpaid fines block until staff settle them',async()=>{
  assert.equal((await req('borrow',{bookId:1},a)).status,201);
  db.prepare('UPDATE loans SET due_at=? WHERE id=?').run(new Date(Date.now()-3*DAY+3600000).toISOString(),activeLoan(a,1).id);
  const blocked=await req('borrow',{bookId:2},a);assert.equal(blocked.status,409);assert.match(blocked.data.error,/Overdue/);
  assert.equal((await req('renew',{loanId:activeLoan(a,1).id},a)).status,409);
  assert.equal((await req('return',{loanId:activeLoan(a,1).id},a)).status,200);
  let circ=(await req('circulation',undefined,a)).data;
  assert.equal(circ.fines.length,1);assert.equal(circ.fines[0].kind,'Overdue');assert.equal(circ.fines[0].amount,3*circ.finePerDay);assert.equal(circ.outstanding,1500);
  assert.equal((await req('circulation',undefined,b)).data.fines.length,0,'fines are private to their reader');
  assert.equal((await req('borrow',{bookId:2},a)).status,201,'fines below the limit do not block borrowing');
  db.prepare("INSERT INTO fines(user_id,kind,amount,created) VALUES (?,'Damaged',4000,?)").run(a.id,new Date().toISOString());
  const unpaid=await req('borrow',{bookId:3},a);assert.equal(unpaid.status,409);assert.match(unpaid.data.error,/Unpaid fines/);
  const fine=(await req('circulation',undefined,librarian)).data.fines.find(f=>f.user_id===a.id&&f.amount===4000);
  assert.equal((await req('fine-settle',{fineId:fine.id,action:'Paid'},a)).status,403);
  assert.equal((await req('fine-settle',{fineId:fine.id,action:'Paid'},admin)).status,403);
  assert.equal((await req('fine-settle',{fineId:fine.id,action:'Refunded'},librarian)).status,400);
  assert.equal((await req('fine-settle',{fineId:fine.id,action:'Paid'},librarian)).status,200);
  assert.equal((await req('fine-settle',{fineId:fine.id,action:'Waived'},librarian)).status,409);
  assert.equal((await req('borrow',{bookId:3},a)).status,201);
  assert.ok(db.prepare("SELECT 1 FROM audit WHERE event='fine_paid'").get());
});

test('a reader whose waiting-list turn comes has a pickup window, then the place passes on',async()=>{
  assert.equal((await req('borrow',{bookId:6},b)).status,201);
  assert.equal((await req('hold',{bookId:6,remove:false},c)).status,200);
  assert.equal((await req('hold',{bookId:6,remove:false},d)).status,200);
  assert.equal((await req('return',{loanId:activeLoan(b,6).id},b)).status,200);
  const ready=(await req('hub',undefined,c)).data.holds.find(h=>h.book_id===6);assert.ok(ready.ready_at,'first reader is told the copy is ready');
  assert.equal((await req('hub',undefined,d)).data.holds.find(h=>h.book_id===6).ready_at,null);
  assert.equal((await req('borrow',{bookId:6},d)).status,409,'the copy is held for the first reader');
  db.prepare('UPDATE holds SET ready_at=? WHERE id=?').run(new Date(Date.now()-4*DAY).toISOString(),ready.id);
  assert.equal((await req('hub',undefined,c)).data.holds.length,0,'uncollected hold expired');
  assert.ok((await req('hub',undefined,d)).data.holds.find(h=>h.book_id===6).ready_at,'next reader is now ready');
  assert.equal((await req('borrow',{bookId:6},d)).status,201);
  assert.ok(db.prepare("SELECT 1 FROM audit WHERE event='hold_expired'").get());
});

test('lost books: report needs a loan, librarians confirm with a charge, found books waive it',async()=>{
  assert.equal((await req('borrow',{bookId:4},c)).status,201);
  assert.equal((await req('issue',{bookId:5,kind:'Lost',detail:'Never had it'},c)).status,409);
  assert.equal((await req('issue',{bookId:4,kind:'Lost',detail:'Left on the bus'},c)).status,200);
  assert.equal((await req('issue',{bookId:4,kind:'Lost',detail:'Again'},c)).status,409,'one open report per loan');
  const issue=(await req('hub',undefined,c)).data.issues.find(i=>i.book_id===4);
  assert.equal((await req('issue-outcome',{issueId:issue.id,outcome:'lost',charge:250.5},c)).status,403);
  assert.equal((await req('issue-outcome',{issueId:issue.id,outcome:'lost',charge:250.5},admin)).status,403);
  assert.equal((await req('issue-outcome',{issueId:issue.id,outcome:'damage',charge:10},librarian)).status,409);
  assert.equal((await req('issue-outcome',{issueId:issue.id,outcome:'lost',charge:-1},librarian)).status,400);
  assert.equal((await req('issue-outcome',{issueId:issue.id,outcome:'lost',charge:250.5},librarian)).status,200);
  assert.equal((await req('issue-outcome',{issueId:issue.id,outcome:'lost',charge:250.5},librarian)).status,409);
  const loan=activeLoan(c,4);assert.ok(loan.lost_at);
  assert.equal(db.prepare("SELECT status FROM issues WHERE id=?").get(issue.id).status,'Resolved');
  const lostFine=(await req('circulation',undefined,c)).data.fines.find(f=>f.kind==='Lost');assert.equal(lostFine.amount,25050);
  assert.equal((await req('return',{loanId:loan.id},c)).status,409,'students cannot self-return a lost book');
  assert.equal((await req('borrow',{bookId:1},c)).status,409,'replacement charge blocks borrowing');
  assert.equal((await req('return',{loanId:loan.id},librarian)).status,200);
  assert.equal((await req('circulation',undefined,c)).data.fines.find(f=>f.kind==='Lost').status,'Waived');
  assert.equal((await req('borrow',{bookId:1},c)).status,201);
});

test('lost loans do not count toward the limit and can be closed when a replacement arrives',async()=>{
  assert.equal((await req('borrow',{bookId:5},b)).status,201);
  await req('issue',{bookId:5,kind:'Lost',detail:'Missing'},b);
  const issue=(await req('hub',undefined,b)).data.issues.find(i=>i.book_id===5);
  assert.equal((await req('issue-outcome',{issueId:issue.id,outcome:'lost',charge:0},librarian)).status,200);
  assert.equal((await req('circulation',undefined,b)).data.fines.length,0,'a zero charge records the loss without a fine');
  for(const bookId of [1,2,3])assert.equal((await req('borrow',{bookId},b)).status,201);
  const loan=activeLoan(b,5);
  assert.equal((await req('lost-replaced',{loanId:loan.id},b)).status,403);
  assert.equal((await req('lost-replaced',{loanId:loan.id},librarian)).status,200);
  assert.equal((await req('lost-replaced',{loanId:loan.id},librarian)).status,409);
});

test('damage charges apply only to the reporter\'s own loan',async()=>{
  assert.equal((await req('issue',{bookId:6,kind:'Damaged',detail:'Water damage'},d)).status,200);
  const own=(await req('hub',undefined,d)).data.issues.find(i=>i.book_id===6);
  assert.equal((await req('issue-outcome',{issueId:own.id,outcome:'damage',charge:0},librarian)).status,400);
  assert.equal((await req('issue-outcome',{issueId:own.id,outcome:'damage',charge:40},librarian)).status,200);
  assert.equal((await req('circulation',undefined,d)).data.fines.find(f=>f.kind==='Damaged').amount,4000);
  assert.equal((await req('issue',{bookId:4,kind:'Damaged',detail:'Torn page on shelf'},a)).status,200);
  const shelf=(await req('hub',undefined,a)).data.issues.find(i=>i.book_id===4);
  assert.equal((await req('issue-outcome',{issueId:shelf.id,outcome:'damage',charge:40},librarian)).status,409);
});
