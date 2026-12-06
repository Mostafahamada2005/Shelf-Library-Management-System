'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const http=require('node:http');
const {createApp}=require('../server.cjs');
const {hashPassword,digest}=require('../store.cjs');
const {backupSnapshot}=require('../backup.cjs');
const {DatabaseSync}=require('node:sqlite');
const origin='http://localhost:3101';
const dataDir=path.resolve(__dirname,'../../work/test-data',randomBytes(8).toString('hex'));
let app,student,other,librarian,admin,otherPassword,otherId;
async function request(route,{method='GET',data,user,headers={}}={}){
  const response=await fetch(origin+'/api/'+route,{method,headers:{...(data!==undefined?{'Content-Type':'application/json',Origin:origin}:{}),...(user?{Cookie:user.cookie,'X-CSRF-Token':user.csrf}:{}),...headers},body:data!==undefined?JSON.stringify(data):undefined});
  const result=await response.json();return {status:response.status,result,headers:response.headers};
}
async function login(username,password){
  const response=await request('login',{method:'POST',data:{username,password}});assert.equal(response.status,200);
  const cookie=response.headers.get('set-cookie').split(';')[0];
  const current=await request('me',{user:{cookie}});
  return {cookie,csrf:current.result.csrf,id:current.result.user.id,headers:response.headers};
}
before(async()=>{
  app=await createApp({port:3101,dataDir});await new Promise(resolve=>app.server.listen(3101,'127.0.0.1',resolve));
  for(const a of app.accounts){const session=await login(a.username,a.password);if(a.role==='student')student=session;if(a.role==='librarian')librarian=session;if(a.role==='admin')admin=session;}
  otherPassword=randomBytes(18).toString('base64url');
  otherId=Number(app.store.db.prepare('INSERT INTO users(username,name,password_hash,role) VALUES (?,?,?,?)').run('student2','Second Student',await hashPassword(otherPassword),'student').lastInsertRowid);
  other=await login('student2',otherPassword);
});
after(async()=>{await app.close();});
test('protected endpoints reject anonymous users; secrets stay out of responses',async()=>{
  assert.equal((await request('books')).status,401);
  const me=await request('me',{user:student});assert.deepEqual(Object.keys(me.result.user).sort(),['id','name','role','username']);
  const header=student.headers.get('set-cookie');assert.match(header,/HttpOnly/);assert.match(header,/SameSite=Strict/);
  const raw=student.cookie.split('=')[1];assert.ok(app.store.db.prepare('SELECT token_hash FROM sessions WHERE token_hash=?').get(digest(raw)));assert.equal(app.store.db.prepare('SELECT token_hash FROM sessions WHERE token_hash=?').get(raw),undefined);
  const stored=app.store.db.prepare('SELECT password_hash FROM users WHERE id=?').get(student.id).password_hash;assert.match(stored,/^scrypt\$32768\$8\$3\$/);assert.ok(!stored.includes(app.accounts[0].password));
});
test('CSRF token and same-origin checks reject forged state changes',async()=>{
  assert.equal((await request('borrow',{method:'POST',data:{bookId:1},user:student,headers:{'X-CSRF-Token':''}})).status,403);
  assert.equal((await request('borrow',{method:'POST',data:{bookId:1},user:student,headers:{Origin:'https://attacker.example'}})).status,403);
  assert.equal((await request('login',{method:'POST',data:{username:'student',password:'incorrect'},headers:{Origin:'https://attacker.example'}})).status,403);
});
test('RBAC is enforced by the server on staff and administration routes',async()=>{
  assert.equal((await request('books',{method:'POST',data:{title:'Forbidden',author:'No',copies:1},user:student})).status,403);
  assert.equal((await request('users',{user:student})).status,403);
  assert.equal((await request('role',{method:'POST',data:{userId:otherId,role:'admin'},user:student})).status,403);
  assert.equal((await request('audit',{user:librarian})).status,403);
  assert.equal((await request('books',{method:'POST',data:{title:'Forbidden',author:'No',copies:1},user:admin})).status,403);
});
test('ownership prevents reading or returning another student’s loan',async()=>{
  const borrowed=await request('borrow',{method:'POST',data:{bookId:1},user:student});assert.equal(borrowed.status,201);
  assert.equal((await request('return',{method:'POST',data:{loanId:borrowed.result.loanId},user:other})).status,403);
  const visible=(await request('loans',{user:other})).result.loans;assert.ok(!visible.some(l=>l.id===borrowed.result.loanId));
  assert.ok(app.store.db.prepare("SELECT id FROM audit WHERE actor_id=? AND event='request_denied'").get(otherId));
  assert.equal((await request('return',{method:'POST',data:{loanId:borrowed.result.loanId},user:student})).status,200);
});
test('parameterized SQL treats injection as data and does not alter tables',async()=>{
  const result=await request("books?q="+encodeURIComponent("' OR 1=1; DROP TABLE users; --"),{user:student});assert.equal(result.status,200);assert.equal(result.result.books.length,0);
  assert.equal(app.store.db.prepare('SELECT count(*) n FROM users').get().n,4);
});
test('server validation rejects overlong text, unknown fields and invalid quantities',async()=>{
  for(const data of [{title:'A',author:'B',copies:0},{title:'A',author:'B',copies:1.5},{title:'x'.repeat(151),author:'B',copies:1},{title:'A',author:'B',copies:1,role:'admin'}])assert.equal((await request('books',{method:'POST',data,user:librarian})).status,400);
  assert.equal((await request('borrow',{method:'POST',data:{bookId:'1'},user:student})).status,400);
  const large=await request('books',{method:'POST',data:{title:'x'.repeat(9000),author:'B',copies:1},user:librarian});assert.equal(large.status,413);
});
test('stored markup remains literal data; CSP disallows inline script',async()=>{
  const title='<img src=x onerror="window.pwned=1">';
  const save=await request('books',{method:'POST',data:{title,author:'Security test',copies:1},user:librarian});assert.equal(save.status,200);
  const result=await request('books?q='+encodeURIComponent('onerror'),{user:student});assert.equal(result.result.books[0].title,title);
  assert.match(result.headers.get('content-security-policy'),/script-src 'self'/);assert.ok(!result.headers.get('content-security-policy').includes('unsafe-inline'));
});
test('concurrent borrowing of the last copy permits exactly one loan',async()=>{
  const outcomes=await Promise.all([student,other].map(user=>request('borrow',{method:'POST',data:{bookId:6},user})));
  assert.deepEqual(outcomes.map(o=>o.status).sort(),[201,409]);
  assert.equal(app.store.db.prepare('SELECT count(*) n FROM loans WHERE book_id=6 AND returned_at IS NULL').get().n,1);
  const winner=outcomes.find(o=>o.status===201);assert.equal((await request('return',{method:'POST',data:{loanId:winner.result.loanId},user:librarian})).status,200);
});
test('loan rules stop duplicates, fourth loans and invalid inventory reductions',async()=>{
  const a=await request('borrow',{method:'POST',data:{bookId:1},user:student});assert.equal(a.status,201);
  assert.equal((await request('borrow',{method:'POST',data:{bookId:1},user:student})).status,409);
  const second=await request('borrow',{method:'POST',data:{bookId:1},user:other});assert.equal(second.status,201);
  assert.equal((await request('books',{method:'POST',data:{id:1,title:'Security Engineering',author:'Ross Anderson',copies:1},user:librarian})).status,409);
  for(const bookId of [2,3])assert.equal((await request('borrow',{method:'POST',data:{bookId},user:student})).status,201);
  assert.equal((await request('borrow',{method:'POST',data:{bookId:4},user:student})).status,409);
  for(const loan of (await request('loans',{user:student})).result.loans.filter(l=>!l.returned_at))assert.equal((await request('return',{method:'POST',data:{loanId:loan.id},user:student})).status,200);
});
test('admin manages roles; changes revoke sessions and self-demotion is blocked',async()=>{
  assert.equal((await request('role',{method:'POST',data:{userId:admin.id,role:'student'},user:admin})).status,409);
  assert.equal((await request('role',{method:'POST',data:{userId:otherId,role:'owner'},user:admin})).status,400);
  assert.equal((await request('role',{method:'POST',data:{userId:otherId,role:'librarian'},user:admin})).status,200);
  assert.equal((await request('me',{user:other})).result.user,null);
  assert.equal((await request('users',{method:'POST',data:{username:'new.student',name:'New Student',password:randomBytes(18).toString('base64url'),role:'student'},user:admin})).status,201);
});
test('password changes revoke all sessions; old credentials fail',async()=>{
  const newPassword=randomBytes(18).toString('base64url');
  assert.equal((await request('password',{method:'POST',data:{currentPassword:app.accounts[0].password,newPassword},user:student})).status,200);
  assert.equal((await request('me',{user:student})).result.user,null);
  assert.equal((await request('login',{method:'POST',data:{username:'student',password:app.accounts[0].password}})).status,401);
  student=await login('student',newPassword);
  const contenders=[randomBytes(18).toString('base64url'),randomBytes(18).toString('base64url')];
  const changes=await Promise.all(contenders.map(next=>request('password',{method:'POST',data:{currentPassword:newPassword,newPassword:next},user:student})));
  assert.deepEqual(changes.map(c=>c.status).sort(),[200,409]);
  student=await login('student',contenders[changes.findIndex(c=>c.status===200)]);
});
test('logout revokes session; expired sessions stop working',async()=>{
  assert.equal((await request('logout',{method:'POST',data:{},user:student})).status,200);
  assert.equal((await request('books',{user:student})).status,401);
  app.store.db.prepare('UPDATE sessions SET last_seen=? WHERE token_hash=?').run(Date.now()-31*60*1000,digest(librarian.cookie.split('=')[1]));
  assert.equal((await request('me',{user:librarian})).result.user,null);
  const expiredToken=randomBytes(32).toString('base64url');
  app.store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(digest(expiredToken),admin.id,'expired-test',Date.now()-8*60*60*1000-1000,Date.now());
  assert.equal((await request('me',{user:{cookie:'shelf_session='+expiredToken}})).result.user,null);
});
test('audit records cannot be updated or deleted through normal SQL',()=>{
  assert.throws(()=>app.store.db.exec("UPDATE audit SET outcome='changed' WHERE id=1"),/append-only/);
  assert.throws(()=>app.store.db.exec('DELETE FROM audit WHERE id=1'),/append-only/);
});
test('static allowlist and host validation protect local data',async()=>{
  const response=await fetch(origin+'/data/library.sqlite');assert.equal(response.status,404);assert.match(response.headers.get('x-content-type-options'),/nosniff/);
  const hostStatus=await new Promise((resolve,reject)=>{const req=http.get(origin+'/api/me',{headers:{Host:'attacker.example'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);});
  assert.equal(hostStatus,421);
  assert.equal((await request('users',{user:admin})).result.users.some(u=>'password_hash' in u),false);
});
test('backup snapshot preserves database consistency and logical records',()=>{
  const snapshot=backupSnapshot(path.join(dataDir,'library.sqlite'),path.join(dataDir,'backups'));
  const copy=new DatabaseSync(snapshot);
  try {
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    for(const table of ['users','books','loans','audit'])assert.equal(copy.prepare(`SELECT count(*) n FROM ${table}`).get().n,app.store.db.prepare(`SELECT count(*) n FROM ${table}`).get().n);
    assert.throws(()=>copy.exec('DELETE FROM audit WHERE id=1'),/append-only/);
    copy.exec('DELETE FROM sessions');assert.equal(copy.prepare('SELECT count(*) n FROM sessions').get().n,0);
  }finally{copy.close();}
});
test('login errors are generic and repeated attempts are throttled',async()=>{
  const known=await request('login',{method:'POST',data:{username:'admin',password:'wrong'}});
  const unknown=await request('login',{method:'POST',data:{username:'unknown',password:'wrong'}});
  assert.equal(known.status,401);assert.equal(unknown.status,401);assert.equal(known.result.error,unknown.result.error);
  let throttled=false;for(let i=0;i<12;i++){const r=await request('login',{method:'POST',data:{username:'unknown',password:'wrong'}});if(r.status===429){assert.equal(r.headers.get('retry-after'),'60');throttled=true;break;}}assert.ok(throttled);
});
