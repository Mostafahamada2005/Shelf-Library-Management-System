'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createApp}=require('../server.cjs');
const starter=require('../catalogue-data.cjs');
const port=3281,origin=`http://localhost:${port}`,dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-catalogue-'));
let app,db,student,reader,librarian,admin;
async function req(route,data,user,extra={}){const r=await fetch((extra.base||origin)+'/api/'+route,{method:data===undefined?'GET':'POST',headers:{Origin:extra.origin||extra.base||origin,'Content-Type':'application/json',...(user?{Cookie:user.cookie,'X-CSRF-Token':user.csrf}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json().catch(()=>null),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
async function login(username,password){const r=await req('login',{username,password});assert.equal(r.status,200,`login ${username}`);const me=await req('me',undefined,{cookie:r.cookie});return {cookie:r.cookie,csrf:me.data.csrf,id:me.data.user.id};}
const pw=role=>app.accounts.find(a=>a.role===role).password;
const bookId=title=>db.prepare('SELECT id FROM books WHERE title=?').get(title).id;
before(async()=>{
  app=await createApp({port,dataDir,starterCatalogue:true});db=app.store.db;await new Promise(r=>app.server.listen(port,'127.0.0.1',r));
  student=await login('student',pw('student'));librarian=await login('librarian',pw('librarian'));admin=await login('admin',pw('admin'));
  assert.equal((await req('register',{username:'reader.two',name:'Reader Two',password:'LongPassword123!'})).status,201);
  reader=await login('reader.two','LongPassword123!');
});
after(async()=>{await app.close();fs.rmSync(dataDir,{recursive:true,force:true});});

test('starter catalogue loads once with publication details and shelf locations',async()=>{
  const books=(await req('books?q=',undefined,student)).data.books;
  assert.equal(books.length,starter.length);
  const dune=books.find(b=>b.title==='Dune');
  assert.equal(dune.author,'Frank Herbert');assert.equal(dune.year,'1965');assert.equal(dune.subject,'Literature');assert.ok(dune.floor&&dune.aisle&&dune.shelf);assert.ok(dune.description.length>10);
  // Loading the same database again must not duplicate titles.
  const again=require('../catalogue.cjs')(app.store,{starter:true});assert.ok(again);
  assert.equal(db.prepare('SELECT count(*) n FROM books').get().n,starter.length);
});

test('search covers subject, publisher, description and ISBN',async()=>{
  const find=async q=>(await req('books?q='+encodeURIComponent(q),undefined,student)).data.books.map(b=>b.title);
  assert.ok((await find('Mathematics')).includes('How to Solve It'));
  assert.ok((await find('No Starch')).includes('Python Crash Course'));
  assert.ok((await find('desert planet')).includes('Dune'));
  assert.deepEqual(await find("' OR 1=1 --"),[]);
});

test('librarians add complete book records; validation, duplicates and roles are enforced',async()=>{
  const book={title:'The Hobbit',author:'J. R. R. Tolkien',copies:2,isbn:'978-0-261-10221-7',year:'1937',publisher:'George Allen & Unwin',edition:'1st',subject:'Literature',level:1,description:'A hobbit joins a quest.',format:'Print',floor:'1',aisle:'A',shelf:'9'};
  assert.equal((await req('catalogue/book',book,student)).status,403);
  assert.equal((await req('catalogue/book',book,admin)).status,403);
  assert.equal((await req('catalogue/book',{...book,isbn:'12345'},librarian)).status,400);
  assert.equal((await req('catalogue/book',{...book,floor:'1',aisle:'',shelf:''},librarian)).status,400);
  assert.equal((await req('catalogue/book',{...book,role:'admin'},librarian)).status,400);
  const saved=await req('catalogue/book',book,librarian);assert.equal(saved.status,200);
  assert.equal((await req('catalogue/book',book,librarian)).status,409,'same title and author is not added twice');
  const row=(await req('books?q=Hobbit',undefined,student)).data.books[0];
  assert.equal(row.isbn,'978-0-261-10221-7');assert.equal(row.shelf,'9');assert.equal(row.publisher,'George Allen & Unwin');
  assert.equal((await req('catalogue/book',{...book,id:saved.data.bookId,copies:3,description:'Updated.'},librarian)).status,200);
  assert.equal((await req('books?q=Hobbit',undefined,student)).data.books[0].copies,3);
});

test('bulk import adds and updates rows atomically and reports the failing row',async()=>{
  const rows=[{title:'Imported One',author:'Author A',copies:1,subject:'Science'},{title:'Imported Two',author:'Author B',copies:2,year:'2001'},{title:'Dune',author:'Frank Herbert',copies:5}];
  const r=await req('catalogue/import',{rows},librarian);assert.equal(r.status,200);assert.equal(r.data.added,2);assert.equal(r.data.updated,1);
  assert.equal(db.prepare("SELECT copies FROM books WHERE title='Dune'").get().copies,5);
  const before=db.prepare('SELECT count(*) n FROM books').get().n;
  const bad=await req('catalogue/import',{rows:[{title:'Fine',author:'X',copies:1},{title:'Broken',author:'Y',copies:0}]},librarian);
  assert.equal(bad.status,400);assert.match(bad.data.error,/^Row 2:/);
  assert.equal(db.prepare('SELECT count(*) n FROM books').get().n,before,'a failed import changes nothing');
  assert.equal((await req('catalogue/import',{rows:Array.from({length:501},(_,i)=>({title:'T'+i,author:'A',copies:1}))},librarian)).status,400);
  assert.equal((await req('catalogue/import',{rows},student)).status,403);
});

test('withdrawn books are hidden from readers and cannot be borrowed or reserved',async()=>{
  const id=bookId('Cosmos');
  assert.equal((await req('borrow',{bookId:id},student)).status,201);
  assert.equal((await req('catalogue/withdraw',{bookId:id,withdrawn:true},librarian)).status,409,'not while on loan');
  const loan=db.prepare('SELECT id FROM loans WHERE book_id=? AND returned_at IS NULL').get(id).id;
  assert.equal((await req('return',{loanId:loan},student)).status,200);
  await req('hold',{bookId:id,remove:false},reader);
  assert.equal((await req('catalogue/withdraw',{bookId:id,withdrawn:true},librarian)).status,200);
  assert.equal(db.prepare('SELECT count(*) n FROM holds WHERE book_id=?').get(id).n,0,'reservations are cancelled');
  assert.ok((await req('notifications',undefined,reader)).data.items.some(n=>/withdrawn/.test(n.text)));
  assert.ok(!(await req('books?q=Cosmos',undefined,student)).data.books.length);
  assert.equal((await req('books?q=Cosmos',undefined,librarian)).data.books[0].withdrawn,1);
  assert.equal((await req('borrow',{bookId:id},student)).status,409);
  assert.equal((await req('hold',{bookId:id,remove:false},student)).status,409);
  assert.equal((await req('catalogue/withdraw',{bookId:id,withdrawn:false},librarian)).status,200);
  assert.equal((await req('books?q=Cosmos',undefined,student)).data.books.length,1);
});

test('only readers who borrowed a book can review it; staff can moderate',async()=>{
  const id=bookId('Atomic Habits');
  assert.equal((await req('catalogue/review',{bookId:id,rating:5,text:'Great'},student)).status,403);
  assert.equal((await req('borrow',{bookId:id},student)).status,201);
  assert.equal((await req('catalogue/review',{bookId:id,rating:6,text:''},student)).status,400);
  assert.equal((await req('catalogue/review',{bookId:id,rating:4,text:'<b>Useful</b> habits'},student)).status,200);
  assert.equal((await req('catalogue/review',{bookId:id,rating:5,text:'Even better on reread'},student)).status,200,'a second review updates the first');
  const list=(await req('catalogue/reviews?bookId='+id,undefined,reader)).data;
  assert.equal(list.reviews.length,1);assert.equal(list.reviews[0].rating,5);assert.equal(list.canReview,false);
  assert.equal((await req('books?q=Atomic',undefined,reader)).data.books[0].rating,5);
  assert.equal((await req('catalogue/review-remove',{bookId:id,userId:student.id},reader)).status,403);
  assert.equal((await req('catalogue/review-remove',{bookId:id,userId:student.id},librarian)).status,200);
  assert.equal((await req('catalogue/reviews?bookId='+id,undefined,reader)).data.reviews.length,0);
});

test('notifications: reservation ready, due soon and overdue reminders; private and markable',async()=>{
  const id=bookId('The Little Prince');// 2 copies
  await req('borrow',{bookId:id},student);
  assert.equal((await req('borrow',{bookId:id},librarian)).status,403);
  const other=await req('register',{username:'reader.three',name:'Reader Three',password:'LongPassword123!'});assert.equal(other.status,201);
  const third=await login('reader.three','LongPassword123!');
  await req('borrow',{bookId:id},third);
  assert.equal((await req('hold',{bookId:id,remove:false},reader)).status,200);
  const loan=db.prepare('SELECT * FROM loans WHERE book_id=? AND user_id=? AND returned_at IS NULL').get(id,student.id);
  assert.equal((await req('return',{loanId:loan.id},student)).status,200);
  const n=(await req('notifications',undefined,reader)).data;
  assert.ok(n.unread>=1);assert.ok(n.items.some(x=>/is ready for you/.test(x.text)));
  db.prepare('UPDATE loans SET due_at=? WHERE book_id=? AND user_id=? AND returned_at IS NULL').run(new Date(Date.now()+86400000).toISOString(),id,third.id);
  assert.ok((await req('notifications',undefined,third)).data.items.some(x=>/is due/.test(x.text)));
  db.prepare('UPDATE loans SET due_at=? WHERE book_id=? AND user_id=? AND returned_at IS NULL').run(new Date(Date.now()-86400000).toISOString(),id,third.id);
  const items=(await req('notifications',undefined,third)).data.items;assert.ok(items.some(x=>/is overdue/.test(x.text)));
  assert.equal(items.filter(x=>/is overdue/.test(x.text)).length,1,'each reminder is sent once');
  const theirs=items[0].id;
  await req('notifications/read',{id:theirs},reader);
  assert.equal(db.prepare('SELECT read FROM notifications WHERE id=?').get(theirs).read,0,'cannot mark another reader’s notice');
  assert.equal((await req('notifications/read',{},third)).status,200);
  assert.equal((await req('notifications',undefined,third)).data.unread,0);
  const overdue=await req('catalogue/overdue',undefined,librarian);assert.equal(overdue.status,200);assert.ok(overdue.data.loans.some(l=>l.title==='The Little Prince'));
  assert.equal((await req('catalogue/overdue',undefined,third)).status,403);
});

test('administrators reset passwords and disable accounts; sessions are revoked',async()=>{
  const victim=reader;
  assert.equal((await req('users/reset-password',{userId:victim.id,password:'short'},admin)).status,400);
  assert.equal((await req('users/reset-password',{userId:victim.id,password:'TemporaryPass123!'},librarian)).status,403);
  assert.equal((await req('users/reset-password',{userId:admin.id,password:'TemporaryPass123!'},admin)).status,409);
  assert.equal((await req('users/reset-password',{userId:victim.id,password:'TemporaryPass123!'},admin)).status,200);
  assert.equal((await req('me',undefined,victim)).data.user,null,'old session ended');
  const fresh=await login('reader.two','TemporaryPass123!');
  assert.equal((await req('users/status',{userId:admin.id,disabled:true},admin)).status,409);
  assert.equal((await req('users/status',{userId:fresh.id,disabled:true},admin)).status,200);
  assert.equal((await req('me',undefined,fresh)).data.user,null);
  const blocked=await req('login',{username:'reader.two',password:'TemporaryPass123!'});assert.equal(blocked.status,403);assert.match(blocked.data.error,/disabled/);
  const wrong=await req('login',{username:'reader.two',password:'WrongPassword123!'});assert.equal(wrong.status,401,'wrong password reveals nothing');
  assert.equal((await req('users',undefined,admin)).data.users.find(u=>u.id===fresh.id).disabled,1);
  assert.equal((await req('users/status',{userId:fresh.id,disabled:false},admin)).status,200);
  await login('reader.two','TemporaryPass123!');
});

test('scanner assets are served and the camera is allowed only for this site',async()=>{
  for(const p of ['/extras.js','/vendor/jsqr.js']){const r=await fetch(origin+p);assert.equal(r.status,200,p);assert.match(r.headers.get('content-type'),/javascript/);}
  const r=await fetch(origin+'/');assert.match(r.headers.get('permissions-policy'),/camera=\(self\)/);
  const qr=await fetch(origin+'/api/qr?bookId=1&download=1',{headers:{Cookie:student.cookie}});
  assert.equal(qr.status,200);assert.match(qr.headers.get('content-disposition'),/attachment; filename="shelf-book-1-qr.svg"/);
});

test('the in-app scanner library decodes the book QR codes the server generates',()=>{
  const QR=require('qrcode'),jsQR=require('jsqr');
  const link=`${origin}/?book=42`,qr=QR.create(link,{errorCorrectionLevel:'M'}),scale=6,margin=4,n=qr.modules.size,size=(n+2*margin)*scale;
  const data=new Uint8ClampedArray(size*size*4).fill(255);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.modules.get(x,y))for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const i=(((y+margin)*scale+dy)*size+(x+margin)*scale+dx)*4;data[i]=data[i+1]=data[i+2]=0;}
  assert.equal(jsQR(data,size,size)?.data,link);
});

test('phone mode accepts this computer’s network address and puts it in QR codes',async()=>{
  const lanPort=3282,lanDir=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-lan-'));
  const lanApp=await createApp({port:lanPort,dataDir:lanDir,lan:true,lanAddress:'127.0.0.1'});
  await new Promise(r=>lanApp.server.listen(lanPort,'127.0.0.1',r));
  try{
    const base=`http://127.0.0.1:${lanPort}`,local=`http://localhost:${lanPort}`;
    assert.equal(lanApp.publicOrigin,base);
    const acct=lanApp.accounts.find(a=>a.role==='student');
    const viaLan=await req('login',{username:acct.username,password:acct.password},undefined,{base});assert.equal(viaLan.status,200,'login from the network address');
    const viaLocal=await req('login',{username:acct.username,password:acct.password},undefined,{base:local});assert.equal(viaLocal.status,200,'localhost still works');
    const crossed=await req('login',{username:acct.username,password:acct.password},undefined,{base,origin:local});assert.equal(crossed.status,403,'origin must match the address used');
    const conn=await req('connection',undefined,{cookie:viaLan.cookie},{base});assert.equal(conn.data.phoneMode,true);assert.equal(conn.data.publicOrigin,base);
    const bad=await new Promise((resolve,reject)=>{require('node:http').get(base+'/',{headers:{Host:'evil.example'}},r=>{r.resume();resolve(r.statusCode);}).on('error',reject);});assert.equal(bad,421);
  }finally{await lanApp.close();fs.rmSync(lanDir,{recursive:true,force:true});}
});
