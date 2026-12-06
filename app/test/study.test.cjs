'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomBytes}=require('node:crypto');
const {createApp}=require('../server.cjs'),{digest}=require('../store.cjs');
const origin='http://localhost:3244',dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-study-'));let app,a,b,staff;
async function req(route,data,user=a){const r=await fetch(origin+'/api/study/'+route,{method:data===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',...(user?{Cookie:user.cookie,'X-CSRF-Token':user.csrf}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json()};}
function session(role,name){const hash=app.store.db.prepare('SELECT password_hash FROM users LIMIT 1').get().password_hash,id=Number(app.store.db.prepare('INSERT INTO users(username,name,password_hash,role) VALUES (?,?,?,?)').run(name,name,hash,role).lastInsertRowid),token=randomBytes(32).toString('base64url'),csrf=randomBytes(32).toString('base64url'),now=Date.now();app.store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(digest(token),id,csrf,now,now);return {id,cookie:'shelf_session='+token,csrf};}
const time=(hours)=>new Date(Date.now()+hours*3600000).toISOString();
before(async()=>{app=await createApp({port:3244,dataDir});await new Promise(r=>app.server.listen(3244,r));a=session('student','study.reader.a');b=session('student','study.reader.b');staff=session('librarian','study.staff');});
after(async()=>{await app.close();fs.rmSync(dataDir,{recursive:true,force:true});});
test('courses: staff create and assign reading; enrolment and chapter guidance persist',async()=>{
 assert.equal((await req('course',{code:'SEC101',name:'Security fundamentals'},a)).status,403);
 assert.equal((await req('course',{code:'SEC101',name:'Security fundamentals'},staff)).status,200);
 const course=(await req('hub')).data.courses[0];assert.equal((await req('course-book',{courseId:course.id,bookId:1,chapters:'Chapters 1–3',required:1,compatibility:'Use assigned edition'},staff)).status,200);
 assert.equal((await req('enroll',{courseId:course.id,remove:false})).status,200);assert.deepEqual((await req('hub')).data.enrolled,[course.id]);assert.deepEqual((await req('hub',undefined,b)).data.enrolled,[]);
});
test('plans and private research: ownership, progress limits and folder boundaries',async()=>{
 await req('plan',{bookId:1,title:'Essay preparation',deadline:time(48),total:100});const p=(await req('hub')).data.plans[0];assert.equal((await req('plan-progress',{planId:p.id,completed:20},b)).status,403);assert.equal((await req('plan-progress',{planId:p.id,completed:101})).status,400);assert.equal((await req('plan-progress',{planId:p.id,completed:20})).status,200);assert.equal((await req('hub',undefined,b)).data.plans.length,0);
 await req('folder',{name:'Security essay'});const f=(await req('hub')).data.folders[0];assert.equal((await req('research',{folderId:f.id,bookId:1,note:'Private note',quotation:'A short quotation',page:'12'},b)).status,403);assert.equal((await req('research',{folderId:f.id,bookId:1,note:'Private note',quotation:'A short quotation',page:'12'})).status,200);assert.equal((await req('hub',undefined,b)).data.research.length,0);
});
test('rooms: capacity, overlap, ownership, check-in window and no-show release',async()=>{
 assert.equal((await req('room',{name:'Room A',capacity:4,equipment:'Screen'},a)).status,403);await req('room',{name:'Room A',capacity:4,equipment:'Screen'},staff);const room=(await req('hub')).data.rooms[0];
 const d={roomId:room.id,start:time(2),end:time(3),size:2};assert.equal((await req('book-room',{...d,size:5})).status,400);assert.equal((await req('book-room',d)).status,200);assert.equal((await req('book-room',d,b)).status,409);
 let booking=(await req('hub')).data.bookings[0];assert.equal((await req('booking-action',{bookingId:booking.id,action:'cancel'},b)).status,403);assert.equal((await req('booking-action',{bookingId:booking.id,action:'checkin'})).status,409);
 app.store.db.prepare('UPDATE bookings SET start=?,end=? WHERE id=?').run(time(-0.1),time(1),booking.id);assert.equal((await req('booking-action',{bookingId:booking.id,action:'checkin'})).status,200);
 app.store.db.prepare('UPDATE bookings SET start=?,checked=0 WHERE id=?').run(time(-1),booking.id);assert.equal((await req('hub')).data.bookings[0].status,'Released: no check-in');
});
test('publication metadata: rejects unsafe URLs, requires access rights, emits citation warnings',async()=>{
 const d={bookId:1,year:'2020',publisher:'Example Publisher',edition:'3',family:'security-work',format:'E-book',digital_url:'javascript:alert(1)',license:'Licensed institutional access'};
 assert.equal((await req('metadata',d,staff)).status,400);assert.equal((await req('metadata',{...d,digital_url:'https://example.org/book',license:''},staff)).status,400);assert.equal((await req('metadata',{...d,digital_url:'https://example.org/book'},a)).status,403);assert.equal((await req('metadata',{...d,digital_url:'https://example.org/book'},staff)).status,200);
 for(const style of ['APA','Harvard','IEEE']){const r=await req('citation?bookId=1&style='+style);assert.equal(r.status,200);assert.match(r.data.value,/2020/);assert.match(r.data.value,/Example Publisher/);}
 assert.ok((await req('citation?bookId=2&style=APA')).data.warnings.includes('Missing year'));
});
test('preferences are private and card lookup is staff-only; checkout batches are atomic',async()=>{
 await req('preferences',{large:1,contrast:1,motion:1,interests:'Security'});assert.equal((await req('hub')).data.preferences.large,1);assert.equal((await req('hub',undefined,b)).data.preferences.large,0);
 const card=(await req('card')).data;assert.equal(card.token.length,48);assert.equal((await req('member?card='+card.token,undefined,a)).status,403);assert.equal((await req('member?card='+card.token,undefined,staff)).data.member.id,a.id);
 assert.equal((await req('checkout',{token:card.token,bookIds:[1,999999]},staff)).status,404);assert.equal(app.store.db.prepare('SELECT count(*) n FROM loans WHERE user_id=?').get(a.id).n,0);
 assert.equal((await req('checkout',{token:card.token,bookIds:[1,2]},staff)).status,200);const member=(await req('member?card='+card.token,undefined,staff)).data;assert.equal(member.loans.length,2);
 assert.equal((await req('return-batch',{token:card.token,loanIds:member.loans.map(l=>l.id)},staff)).status,200);assert.equal((await req('member?card='+card.token,undefined,staff)).data.loans.length,0);
});
test('research help and consultation slots: staff replies and exclusive reservations',async()=>{
 await req('ticket',{kind:'Interlibrary request',question:'Need another edition'});let t=(await req('hub')).data.tickets[0];assert.equal((await req('hub',undefined,b)).data.tickets.length,0);assert.equal((await req('ticket-response',{ticketId:t.id,status:'Resolved',response:'Ordered'},a)).status,403);assert.equal((await req('ticket-response',{ticketId:t.id,status:'Resolved',response:'Ordered'},staff)).status,200);
 await req('slot',{start:time(4),end:time(4.5)},staff);const slot=(await req('hub')).data.slots[0];assert.equal((await req('appointment',{slotId:slot.id,question:'Finding sources'})).status,200);assert.equal((await req('appointment',{slotId:slot.id,question:'Another booking'},b)).status,409);assert.equal((await req('hub',undefined,b)).data.appointments.length,0);
});
test('donations: acceptance required before cataloguing; duplicates add one copy only',async()=>{
 await req('donation',{title:'Clean Code',author:'Robert C. Martin',condition:'Good'});const d=(await req('hub')).data.donations[0],before=app.store.db.prepare('SELECT copies FROM books WHERE id=2').get().copies;
 assert.equal((await req('donation-review',{donationId:d.id,action:'catalogue',response:'Received'},staff)).status,409);assert.equal((await req('donation-review',{donationId:d.id,action:'Accepted',response:'Bring it in'},staff)).status,200);assert.equal((await req('donation-review',{donationId:d.id,action:'catalogue',response:'Received'},staff)).status,200);assert.equal(app.store.db.prepare('SELECT copies FROM books WHERE id=2').get().copies,before+1);assert.equal((await req('donation-review',{donationId:d.id,action:'catalogue',response:'Again'},staff)).status,409);assert.equal((await req('hub',undefined,b)).data.donations.length,0);
});
test('inventory and demand data are staff-only; scans update counts without duplication',async()=>{
 const d={floor:'1',aisle:'A',shelf:'2'};assert.equal((await req('inventory-run',d,a)).status,403);const r=await req('inventory-run',d,staff);assert.equal(r.status,200);assert.equal((await req('inventory-scan',{runId:r.data.runId,bookId:1,observed:2},staff)).status,200);await req('inventory-scan',{runId:r.data.runId,bookId:1,observed:1},staff);assert.equal((await req('inventory?runId='+r.data.runId,undefined,staff)).data.scans.length,1);assert.equal((await req('inventory?runId='+r.data.runId,undefined,a)).status,403);assert.equal((await req('hub',undefined,a)).data.analytics.length,0);assert.ok((await req('hub',undefined,staff)).data.analytics.length>0);
});
