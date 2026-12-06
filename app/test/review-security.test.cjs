'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {createApp}=require('../server.cjs');
const {digest}=require('../store.cjs');
const origin='http://localhost:3150';
let app,admin;
async function request(route,{data,user,raw}={}){
  const response=await fetch(origin+'/api/'+route,{method:data!==undefined||raw!==undefined?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...(user?{Cookie:user.cookie,'X-CSRF-Token':user.csrf}:{})},body:raw??(data===undefined?undefined:JSON.stringify(data)),signal:AbortSignal.timeout(6000)});
  return {status:response.status,result:await response.json()};
}
function staffSession(role){
  const username='review.'+randomBytes(5).toString('hex');
  const stored=app.store.db.prepare("SELECT password_hash FROM users WHERE username='admin'").get().password_hash;
  const id=Number(app.store.db.prepare('INSERT INTO users(username,name,password_hash,role) VALUES (?,?,?,?)').run(username,'Isolated review fixture',stored,role).lastInsertRowid);
  const token=randomBytes(32).toString('base64url'),csrf=randomBytes(32).toString('base64url'),now=Date.now();
  app.store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(digest(token),id,csrf,now,now);
  return {id,cookie:'shelf_session='+token,csrf,token};
}
async function pendingWrite(route,data,user){
  const content=JSON.stringify(data);
  let req;
  const result=new Promise((resolve,reject)=>{
    req=http.request(origin+'/api/'+route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Content-Length':Buffer.byteLength(content),Cookie:user.cookie,'X-CSRF-Token':user.csrf}},res=>{
      let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,result:JSON.parse(body)}));
    });
    req.on('error',reject);req.setTimeout(6000,()=>req.destroy(new Error('Pending request timed out')));
  });
  await new Promise((resolve,reject)=>req.write(content.slice(0,-1),error=>error?reject(error):resolve()));
  // Hold the final JSON byte so the request spans a real session-revocation event.
  await new Promise(resolve=>setTimeout(resolve,100));
  return {finish:()=>req.end(content.slice(-1)),result};
}
before(async()=>{
  app=await createApp({port:3150,dataDir:path.resolve(__dirname,'../../work/review-test-data',randomBytes(8).toString('hex'))});
  await new Promise(resolve=>app.server.listen(3150,'127.0.0.1',resolve));
  admin=staffSession('admin');
});
after(async()=>{await app.close();});
test('revoked administrator cannot complete a role change already in progress',async()=>{
  const stale=staffSession('admin');
  const studentId=app.store.db.prepare("SELECT id FROM users WHERE username='student'").get().id;
  const pending=await pendingWrite('role',{userId:studentId,role:'admin'},stale);
  try {assert.equal((await request('role',{data:{userId:stale.id,role:'student'},user:admin})).status,200);}
  finally {pending.finish();}
  assert.equal((await pending.result).status,401);
  assert.equal(app.store.db.prepare('SELECT role FROM users WHERE id=?').get(studentId).role,'student');
});
test('logout stops a librarian book write already in progress',async()=>{
  const staff=staffSession('librarian');
  const pending=await pendingWrite('books',{title:'Revoked write',author:'Review',copies:1},staff);
  try {assert.equal((await request('logout',{data:{},user:staff})).status,200);}
  finally {pending.finish();}
  assert.equal((await pending.result).status,401);
  assert.equal(app.store.db.prepare("SELECT count(*) n FROM books WHERE title='Revoked write'").get().n,0);
});
test('session expiry stops a staff write already in progress',async()=>{
  const staff=staffSession('librarian');
  const pending=await pendingWrite('books',{title:'Expired write',author:'Review',copies:1},staff);
  app.store.db.prepare('UPDATE sessions SET created=? WHERE token_hash=?').run(Date.now()-9*60*60*1000,digest(staff.token));
  pending.finish();
  assert.equal((await pending.result).status,401);
  assert.equal(app.store.db.prepare("SELECT count(*) n FROM books WHERE title='Expired write'").get().n,0);
});
test('active student loans remain visible beyond the history display limit',async()=>{
  const student=staffSession('student');
  const at=new Date().toISOString(),due=new Date(Date.now()+14*86400000).toISOString();
  const insert=app.store.db.prepare('INSERT INTO loans(user_id,book_id,borrowed_at,due_at,returned_at) VALUES (?,?,?,?,?)');
  const activeId=Number(insert.run(student.id,1,at,due,null).lastInsertRowid);
  app.store.transaction(()=>{for(let i=0;i<101;i++)insert.run(student.id,2,at,due,at);});
  const response=await request('loans',{user:student});
  assert.equal(response.status,200);assert.equal(response.result.loans.length,100);
  assert.equal(response.result.loans[0].id,activeId);
  assert.equal((await request('return',{data:{loanId:activeId},user:student})).status,200);
});
test('malformed JSON returns a controlled error and preserves service and records',async()=>{
  const staff=staffSession('librarian');
  const before=app.store.db.prepare('SELECT count(*) n FROM books').get().n;
  const response=await request('books',{raw:'{"title":',user:staff});
  assert.equal(response.status,400);assert.equal(response.result.error,'Invalid JSON data.');
  assert.equal(app.store.db.prepare('SELECT count(*) n FROM books').get().n,before);
  assert.equal((await request('books',{user:staff})).status,200);
});
