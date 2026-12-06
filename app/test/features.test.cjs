'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createApp}=require('../server.cjs');
let app,a,b,staff;const origin='http://localhost:3191',dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-features-'));
async function req(route,data,user){const r=await fetch(origin+'/api/'+route,{method:data===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',...(user?{Cookie:user.cookie,'X-CSRF-Token':user.csrf}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
async function login(username,password){const r=await req('login',{username,password});assert.equal(r.status,200);const me=await req('me',undefined,{cookie:r.cookie});return {cookie:r.cookie,csrf:me.data.csrf,id:me.data.user.id};}
before(async()=>{app=await createApp({port:3191,dataDir});await new Promise(r=>app.server.listen(3191,r));a=await login(app.accounts[0].username,app.accounts[0].password);staff=await login(app.accounts[1].username,app.accounts[1].password);});
after(async()=>{await app.close();fs.rmSync(dataDir,{recursive:true,force:true});});
test('registration creates student only, supports sign-in and rejects duplicates',async()=>{
 assert.equal((await req('register',{username:'newreader',name:'New Reader',password:'LongPassword123!',role:'admin'})).status,400);
 assert.equal((await req('register',{username:'newreader',name:'New Reader',password:'LongPassword123!'})).status,201);
 assert.equal((await req('register',{username:'newreader',name:'New Reader',password:'LongPassword123!'})).status,409);
 b=await login('newreader','LongPassword123!');assert.equal((await req('me',undefined,b)).data.user.role,'student');
});
test('saved books and reading progress are private; invalid progress rejected',async()=>{
 assert.equal((await req('save',{bookId:1,remove:false},a)).status,200);
 assert.equal((await req('progress',{bookId:1,page:301,total:300,finish:''},a)).status,400);
 assert.equal((await req('progress',{bookId:1,page:300,total:300,finish:''},a)).status,200);
 const ah=(await req('hub',undefined,a)).data,bh=(await req('hub',undefined,b)).data;assert.deepEqual(ah.saved,[1]);assert.deepEqual(bh.saved,[]);assert.equal(ah.reading.length,1);assert.equal(bh.reading.length,0);
});
test('queue priority, cancellation, one renewal, ownership and waiting readers enforced',async()=>{
 assert.equal((await req('hold',{bookId:6,remove:false},b)).status,200);
 assert.equal((await req('borrow',{bookId:6},a)).status,409);
 const borrowed=await req('borrow',{bookId:6},b);assert.equal(borrowed.status,201);
 assert.equal((await req('renew',{loanId:borrowed.data.loanId},a)).status,403);
 assert.equal((await req('hold',{bookId:6,remove:false},a)).status,200);
 assert.equal((await req('renew',{loanId:borrowed.data.loanId},b)).status,409);
 await req('hold',{bookId:6,remove:true},a);
 assert.equal((await req('renew',{loanId:borrowed.data.loanId},b)).status,200);
 assert.equal((await req('renew',{loanId:borrowed.data.loanId},b)).status,409);
});
test('purchase votes toggle, group membership protects notes',async()=>{
 await req('request',{title:'New Book',author:'An Author'},a);const r=(await req('hub',undefined,a)).data.requests[0];
 await req('vote',{requestId:r.id},b);assert.equal((await req('hub',undefined,a)).data.requests[0].votes,1);
 await req('vote',{requestId:r.id},b);assert.equal((await req('hub',undefined,a)).data.requests[0].votes,0);
 await req('group',{name:'Security club'},a);const g=(await req('hub',undefined,a)).data.groups[0];
 assert.equal((await req('group-book',{groupId:g.id,bookId:1,note:'Read chapter 1'},b)).status,403);
 await req('group-book',{groupId:g.id,bookId:1,note:'Read chapter 1'},a);assert.equal((await req('hub',undefined,b)).data.entries.length,0);
 await req('join',{groupId:g.id},b);assert.equal((await req('hub',undefined,b)).data.entries.length,1);
});
test('book reports private, staff response and location assignment restricted',async()=>{
 await req('issue',{bookId:1,kind:'Damaged',detail:'Torn cover'},a);const report=(await req('hub',undefined,a)).data.issues[0];
 assert.equal((await req('hub',undefined,b)).data.issues.length,0);
 assert.equal((await req('resolve',{issueId:report.id,status:'Resolved',response:'Repaired'},a)).status,403);
 assert.equal((await req('resolve',{issueId:report.id,status:'Resolved',response:'Repaired'},staff)).status,200);
 assert.equal((await req('location',{bookId:1,floor:'1',aisle:'A',shelf:'4'},a)).status,403);
 assert.equal((await req('location',{bookId:1,floor:'1',aisle:'A',shelf:'4'},staff)).status,200);
 assert.equal((await req('hub',undefined,a)).data.books.find(b=>b.id===1).shelf,'4');
});
test('feature endpoints require session and CSRF; QR endpoint generates local SVG',async()=>{
 assert.equal((await req('hub')).status,401);assert.equal((await req('save',{bookId:1,remove:false},{cookie:a.cookie})).status,403);
 const qr=await fetch(origin+'/api/qr?bookId=1',{headers:{Cookie:a.cookie}});assert.equal(qr.status,200);assert.match(await qr.text(),/<svg/);
});
test('QR handovers wait for staff confirmation, create a loan once, and process returns',async()=>{
 assert.equal((await req('handover',{bookId:2,kind:'Pickup'},a)).status,200);
 assert.equal((await req('handover',{bookId:2,kind:'Pickup'},a)).status,409);
 const h=(await req('hub',undefined,a)).data.handovers.find(h=>h.book_id===2);
 assert.equal((await req('hub',undefined,b)).data.handovers.length,0);
 assert.equal((await req('hub',undefined,a)).data.loans.filter(l=>l.book_id===2&&!l.returned_at).length,0);
 assert.equal((await req('confirm-handover',{handoverId:h.id},a)).status,403);
 assert.equal((await req('confirm-handover',{handoverId:h.id},staff)).status,200);
 assert.equal((await req('confirm-handover',{handoverId:h.id},staff)).status,409);
 assert.equal((await req('hub',undefined,a)).data.loans.filter(l=>l.book_id===2&&!l.returned_at).length,1);
 assert.equal((await req('handover',{bookId:2,kind:'Return'},a)).status,200);
 const ret=(await req('hub',undefined,a)).data.handovers.find(h=>h.kind==='Return');
 assert.equal((await req('confirm-handover',{handoverId:ret.id},staff)).status,200);
 assert.equal((await req('hub',undefined,a)).data.loans.filter(l=>l.book_id===2&&!l.returned_at).length,0);
});
test('queue releases every available copy to readers in order',async()=>{
 await req('hold',{bookId:3,remove:false},a);await req('hold',{bookId:3,remove:false},b);
 assert.equal((await req('borrow',{bookId:3},b)).status,201);assert.equal((await req('borrow',{bookId:3},a)).status,201);
});
test('pending handovers can be cancelled by their owner, but not another reader',async()=>{
 await req('handover',{bookId:4,kind:'Pickup'},a);const h=(await req('hub',undefined,a)).data.handovers.find(h=>h.book_id===4);
 assert.equal((await req('cancel-handover',{handoverId:h.id},b)).status,403);
 assert.equal((await req('cancel-handover',{handoverId:h.id},a)).status,200);
 assert.equal((await req('confirm-handover',{handoverId:h.id},staff)).status,409);
});
test('librarians manage subject and level while students cannot',async()=>{
 assert.equal((await req('book-topic',{bookId:1,subject:'Security',level:1},a)).status,403);
 assert.equal((await req('book-topic',{bookId:1,subject:'Security',level:5},staff)).status,400);
 assert.equal((await req('book-topic',{bookId:1,subject:'Security',level:2},staff)).status,200);
 assert.equal((await req('hub',undefined,a)).data.books.find(b=>b.id===1).level,2);
});
