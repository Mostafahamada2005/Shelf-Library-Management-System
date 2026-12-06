'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes, timingSafeEqual } = require('node:crypto');
// First private IPv4 address of this computer, used for phone (LAN) mode.
function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || [])
    if (a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) return a.address;
  return null;
}
const STATIC = {
  '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/client.js': ['client.js', 'text/javascript'],
  '/study.js': ['study.js', 'text/javascript'], '/extras.js': ['extras.js', 'text/javascript']
};
const { openStore, seed, hashPassword, verifyPassword, digest } = require('./store.cjs');
const ROLES = new Set(['student','librarian','admin']);
class Problem extends Error { constructor(status,message) { super(message); this.status=status; } }
const fail = (status,message) => { throw new Problem(status,message); };
const text = (v,max,label) => {
  if(typeof v !== 'string' || !v.trim() || v.trim().length > max || /[\x00-\x1f\x7f]/.test(v)) fail(400,`Enter a valid ${label} (up to ${max} characters).`);
  return v.trim();
};
const id = v => { if (!Number.isSafeInteger(v) || v < 1) fail(400,'Enter a valid record ID.'); return v; };
function fields(body, allowed) {
  if (!body || Array.isArray(body) || typeof body !== 'object' || Object.keys(body).some(k=>!allowed.includes(k))) fail(400,'Unexpected request fields.');
}
function passwordValue(v) { if(typeof v !== 'string' || v.length<12 || v.length>128) fail(400,'Use a password with 12 to 128 characters.'); return v; }
function equalText(a,b) { const x=Buffer.from(a||''), y=Buffer.from(b||''); return x.length===y.length && timingSafeEqual(x,y); }
async function createApp(options = {}) {
  const dataDir=options.dataDir || path.join(__dirname,'data');
  const port=options.port ?? Number(process.env.PORT || 3000);
  const origin=options.origin || process.env.APP_ORIGIN || `http://localhost:${port}`;
  const secure=options.secure ?? process.env.APP_SECURE_COOKIES==='1';
  if(new URL(origin).protocol==='https:' && !secure) throw new Error('HTTPS origin requires APP_SECURE_COOKIES=1.');
  // Phone mode: also accept this computer's network address, and put that address in QR codes
  // so a phone on the same Wi-Fi can open them. Off by default; the app then stays on loopback.
  const lan=options.lan ?? process.env.SHELF_LAN==='1';
  const lanIp=lan?(options.lanAddress||lanAddress()):null;
  const publicOrigin=lanIp&&!options.origin&&!process.env.APP_ORIGIN?`http://${lanIp}:${port}`:origin;
  const origins=[...new Set([origin,publicOrigin])];
  const store=openStore(dataDir), {db,audit,transaction}=store;
  const accounts=await seed(store,dataDir);
  const shared={...store};
  const features=require('./features.cjs')(shared);
  const circulation=require('./circulation.cjs')(store);
  shared.circulation=circulation;
  const studyDeps={...store,checkQueue:features.checkQueue,circulation};
  const study=require('./study.cjs')(studyDeps);
  const catalogue=require('./catalogue.cjs')(store,{starter:options.starterCatalogue??false});
  shared.catalogue=catalogue;studyDeps.catalogue=catalogue;
  let jsqrPath=null;try{jsqrPath=require.resolve('jsqr/dist/jsQR.js');}catch{}
  const dummyHash=await hashPassword(randomBytes(20).toString('hex'));
  const limits=new Map();
  let activeHashes=0;
  function limit(key,max,windowMs=60000) {
    const now=Date.now();
    let entry=limits.get(key);
    if(!entry || now>=entry.until) { entry={count:0,until:now+windowMs}; limits.set(key,entry); }
    if(++entry.count>max) fail(429,'Too many requests. Wait one minute and try again.');
  }
  const cleanup=setInterval(()=>{
    const now=Date.now();
    for(const [key,e] of limits)if(now>=e.until)limits.delete(key);
    db.prepare('DELETE FROM sessions WHERE created < ? OR last_seen < ?').run(now-8*60*60*1000,now-30*60*1000);
  },60000); cleanup.unref();
  function session(req) {
    const raw=(req.headers.cookie || '').match(/(?:^|;\s*)shelf_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
    if(!raw)return null;
    const row=db.prepare(`SELECT s.*,u.id,u.username,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=? AND u.disabled=0`).get(digest(raw));
    const now=Date.now();
    if(!row || now-row.created>8*60*60*1000 || now-row.last_seen>30*60*1000) {
      db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(raw)); return null;
    }
    db.prepare('UPDATE sessions SET last_seen=? WHERE token_hash=?').run(now,row.token_hash);
    return row;
  }
  function requireRole(user,roles) {
    if(!user)fail(401,'Sign in to continue.');
    if(roles && !roles.includes(user.role)) { audit(user.id,'access_denied','role','denied'); fail(403,'You do not have permission for this action.'); }
  }
  const cookie = (token, maxAge=8*60*60) => `shelf_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure?'; Secure':''}`;
  async function body(req,max=8192) {
    if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415,'Send JSON data.');
    let bytes=0; const chunks=[];
    for await(const chunk of req) { bytes+=chunk.length; if(bytes>max)fail(413,'Request is too large.'); chunks.push(chunk); }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail(400,'Invalid JSON data.'); }
  }
  const server=http.createServer(async(req,res)=>{
    let user=null;
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','no-referrer'); res.setHeader('Cache-Control','no-store');
    res.setHeader('Permissions-Policy','camera=(self), microphone=(), geolocation=()');
    if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
    const send=(status,result)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(result));};
    // Body reads and password hashing yield. Recheck the live session at the write,
    // so logout, expiry or a role change can stop a request already in progress.
    const mutate=(roles,fn)=>transaction(()=>{user=session(req);requireRole(user,roles);return fn();});
    try {
      const requestOrigin=origins.find(o=>new URL(o).host===req.headers.host);
      if(!requestOrigin)fail(421,'Unexpected host. Use the configured application address.');
      const url=new URL(req.url,requestOrigin), route=url.pathname;
      if(route.length>200 || url.search.length>400)fail(414,'Address is too long.');
      const ip=req.socket.remoteAddress;
      limit(`all:${ip}`,300);
      if(req.method==='GET' && STATIC[route]) {
        const [file,mime]=STATIC[route];
        res.writeHead(200,{'Content-Type':`${mime}; charset=utf-8`});res.end(fs.readFileSync(path.join(__dirname,'public',file)));return;
      }
      if(req.method==='GET' && route==='/vendor/jsqr.js' && jsqrPath) {
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(fs.readFileSync(jsqrPath));return;
      }
      if(!route.startsWith('/api/'))fail(404,'Page not found.');
      user=session(req);
      if(req.method==='GET' && route==='/api/me') { send(200,{user:user?{id:user.id,username:user.username,name:user.name,role:user.role}:null,csrf:user?.csrf});return; }
      if(req.method==='POST') {
        if(req.headers.origin!==requestOrigin || req.headers['sec-fetch-site']==='cross-site')fail(403,'This request must come from the library application.');
        if(!['/api/login','/api/register'].includes(route)) {
          requireRole(user);
          if(!equalText(req.headers['x-csrf-token'],user.csrf)) {audit(user.id,'csrf_denied',route,'denied');fail(403,'Refresh the page and try again.');}
        }
      }
      if(req.method==='POST' && route==='/api/login') {
        limit(`login-ip:${ip}`,10);
        const data=await body(req);fields(data,['username','password']);
        const username=text(data.username,40,'username').toLowerCase();
        if(typeof data.password!=='string' || data.password.length>128)fail(400,'Enter your password.');
        limit(`login-account:${username}`,5);
        if(activeHashes>=2)fail(429,'Sign-in is busy. Try again shortly.');
        const account=db.prepare('SELECT * FROM users WHERE username=?').get(username);
        activeHashes++;
        let valid;
        try { valid=await verifyPassword(data.password,account?.password_hash || dummyHash); } finally {activeHashes--;}
        if(!valid || !account || db.prepare('SELECT password_hash FROM users WHERE id=?').get(account.id)?.password_hash!==account.password_hash){audit(null,'login_failed','account','denied');fail(401,'Username or password is incorrect.');}
        // Only someone who knows the password learns the account is disabled.
        if(account.disabled){audit(account.id,'login_disabled','account','denied');fail(403,'This account is disabled. Please contact the library.');}
        const token=randomBytes(32).toString('base64url'), csrf=randomBytes(32).toString('base64url'), now=Date.now();
        transaction(()=>{
          if(user)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(user.token_hash);
          db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id=? ORDER BY created DESC LIMIT 4)').run(account.id,account.id);
          db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(digest(token),account.id,csrf,now,now);audit(account.id,'login','session');
        });
        res.setHeader('Set-Cookie',cookie(token));send(200,{ok:true});return;
      }
      if(req.method==='POST' && route==='/api/register') {
        limit(`register:${ip}`,3);
        const data=await body(req);fields(data,['username','name','password']);
        const username=text(data.username,40,'username').toLowerCase(),name=text(data.name,80,'name');passwordValue(data.password);
        if(!/^[a-z0-9._-]{3,40}$/.test(username))fail(400,'Use 3–40 letters, numbers, dots, underscores or hyphens.');
        if(activeHashes>=2)fail(429,'Account creation is busy. Try again shortly.');
        activeHashes++;let hash;try{hash=await hashPassword(data.password);}finally{activeHashes--;}
        transaction(()=>{if(db.prepare('SELECT id FROM users WHERE username=?').get(username))fail(409,'That username is already in use.');
        const result=db.prepare("INSERT INTO users(username,name,password_hash,role) VALUES (?,?,?,'student')").run(username,name,hash);audit(Number(result.lastInsertRowid),'registered','account');});
        send(201,{ok:true});return;
      }
      requireRole(user);
      transaction(()=>{circulation.processHolds();catalogue.processReminders();});
      if(await circulation.handler({req,route,user,body,fields,id,fail,mutate,send}))return;
      if(await catalogue.handler({req,route,url,user,body,fields,text,id,fail,mutate,send}))return;
      if(req.method==='GET' && route==='/api/qr') {
        const bookId=id(Number(url.searchParams.get('bookId')));
        const book=db.prepare('SELECT id,title FROM books WHERE id=?').get(bookId);if(!book)fail(404,'Book not found.');
        const svg=await require('qrcode').toString(publicOrigin+'/?book='+bookId,{type:'svg',margin:4,width:240});
        const headers={'Content-Type':'image/svg+xml'};
        if(url.searchParams.get('download')==='1')headers['Content-Disposition']=`attachment; filename="shelf-book-${bookId}-qr.svg"`;
        res.writeHead(200,headers);res.end(svg);return;
      }
      if(req.method==='GET' && route==='/api/connection') {
        send(200,{publicOrigin,phoneMode:publicOrigin!==origin});return;
      }
      if(await study({req,route,url,user,body,fields,text,id,fail,mutate,send,res,origin:publicOrigin}))return;
      if(await features({req,route,url,user,body,fields,text,id,fail,mutate,send}))return;
      if(req.method==='POST' && route==='/api/logout') {
        mutate(null,()=>{db.prepare('DELETE FROM sessions WHERE token_hash=?').run(user.token_hash);audit(user.id,'logout','session');});
        res.setHeader('Set-Cookie',cookie('',0));send(200,{ok:true});return;
      }
      if(req.method==='POST' && route==='/api/password') {
        const data=await body(req);fields(data,['currentPassword','newPassword']);passwordValue(data.newPassword);
        if(typeof data.currentPassword!=='string'||data.currentPassword.length>128)fail(400,'Enter your current password.');
        limit(`password:${user.id}`,3);
        if(activeHashes>=2)fail(429,'Password changes are busy. Try again shortly.');
        activeHashes++;
        try {
          const original=db.prepare('SELECT password_hash FROM users WHERE id=?').get(user.id).password_hash;
          if(!await verifyPassword(data.currentPassword,original))fail(401,'Current password is incorrect.');
          const hash=await hashPassword(data.newPassword);
          transaction(()=>{if(db.prepare('SELECT password_hash FROM users WHERE id=?').get(user.id)?.password_hash!==original)fail(409,'Your password changed during this request. Sign in again.');user=session(req);requireRole(user);db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash,user.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);audit(user.id,'password_changed',user.id);});
        } finally {activeHashes--;}
        res.setHeader('Set-Cookie',cookie('',0));send(200,{ok:true});return;
      }
      if(req.method==='GET' && route==='/api/books') {
        const q=url.searchParams.get('q') || ''; if(q.length>100)fail(400,'Search is too long.');
        send(200,{books:catalogue.list(q,['librarian','admin'].includes(user.role))});return;
      }
      if(req.method==='GET' && route==='/api/loans') {
        const rows=db.prepare(`SELECT l.id,l.user_id,l.book_id,u.name,b.title,l.borrowed_at,l.due_at,l.returned_at,l.lost_at FROM loans l JOIN books b ON b.id=l.book_id JOIN users u ON u.id=l.user_id WHERE (?=1 OR l.user_id=?) ORDER BY (l.returned_at IS NULL) DESC,l.id DESC LIMIT 100`).all(user.role==='librarian'?1:0,user.id);
        send(200,{loans:rows});return;
      }
      if(req.method==='POST' && route==='/api/borrow') {
        requireRole(user,['student']);const data=await body(req);fields(data,['bookId']);const bookId=id(data.bookId);
        const loanId=mutate(['student'],()=>{
          const book=db.prepare('SELECT * FROM books WHERE id=?').get(bookId);if(!book)fail(404,'Book not found.');
          catalogue.assertBorrowable(bookId,fail);
          const used=db.prepare('SELECT count(*) n FROM loans WHERE book_id=? AND returned_at IS NULL').get(bookId).n;
          features.checkQueue(user.id,bookId,fail);
          if(used>=book.copies)fail(409,'All copies are currently borrowed.');
          if(db.prepare('SELECT id FROM loans WHERE user_id=? AND book_id=? AND returned_at IS NULL').get(user.id,bookId))fail(409,'You already have this book.');
          circulation.assertCanBorrow(user.id,fail);
          if(circulation.activeCount(user.id)>=3)fail(409,'Return a book before borrowing another. Your limit is three books.');
          const now=new Date(), due=new Date(now.getTime()+14*86400000);
          const result=db.prepare('INSERT INTO loans(user_id,book_id,borrowed_at,due_at) VALUES (?,?,?,?)').run(user.id,bookId,now.toISOString(),due.toISOString());
          db.prepare('DELETE FROM holds WHERE user_id=? AND book_id=?').run(user.id,bookId);audit(user.id,'book_borrowed',Number(result.lastInsertRowid));return Number(result.lastInsertRowid);
        });send(201,{ok:true,loanId});return;
      }
      if(req.method==='POST' && route==='/api/return') {
        requireRole(user,['student','librarian']);const data=await body(req);fields(data,['loanId']);const loanId=id(data.loanId);
        mutate(['student','librarian'],()=>{
          const loan=db.prepare('SELECT * FROM loans WHERE id=?').get(loanId);if(!loan)fail(404,'Loan not found.');
          if(user.role==='student' && loan.user_id!==user.id) {audit(user.id,'ownership_denied',loanId,'denied');fail(403,'You can only return your own loans.');}
          if(loan.returned_at)fail(409,'This book has already been returned.');
          if(loan.lost_at && user.role!=='librarian')fail(409,'This book is recorded as lost. Bring it to library staff to check it in.');
          circulation.closeLoan(loan,user.id);audit(user.id,'book_returned',loanId);
        });send(200,{ok:true});return;
      }
      if(req.method==='POST' && route==='/api/books') {
        requireRole(user,['librarian']);const data=await body(req);fields(data,['id','title','author','copies']);
        const title=text(data.title,150,'title'),author=text(data.author,100,'author');
        if(!Number.isSafeInteger(data.copies)||data.copies<1||data.copies>100)fail(400,'Copies must be a whole number between 1 and 100.');
        let bookId=data.id===undefined?null:id(data.id);
        mutate(['librarian'],()=>{
          if(bookId) {
            if(!db.prepare('SELECT id FROM books WHERE id=?').get(bookId))fail(404,'Book not found.');
            const borrowed=db.prepare('SELECT count(*) n FROM loans WHERE book_id=? AND returned_at IS NULL').get(bookId).n;
            if(data.copies<borrowed)fail(409,'Copies cannot be fewer than active loans.');
            db.prepare('UPDATE books SET title=?,author=?,copies=? WHERE id=?').run(title,author,data.copies,bookId);
          } else bookId=Number(db.prepare('INSERT INTO books(title,author,copies) VALUES (?,?,?)').run(title,author,data.copies).lastInsertRowid);
          db.prepare('INSERT OR IGNORE INTO book_info(book_id,added_at) VALUES (?,?)').run(bookId,new Date().toISOString());
          audit(user.id,'book_saved',bookId);
        });send(200,{ok:true,bookId});return;
      }
      if(req.method==='GET' && route==='/api/users') { requireRole(user,['admin']);send(200,{users:db.prepare('SELECT id,username,name,role,disabled FROM users ORDER BY id LIMIT 500').all()});return; }
      if(req.method==='POST' && route==='/api/users/reset-password') {
        // No email service: an administrator sets a temporary password and shares it privately.
        requireRole(user,['admin']);const data=await body(req);fields(data,['userId','password']);const userId=id(data.userId);passwordValue(data.password);
        if(userId===user.id)fail(409,'Use Change password for your own account.');
        limit(`reset:${user.id}`,10);
        if(activeHashes>=2)fail(429,'Password changes are busy. Try again shortly.');
        activeHashes++;let hash;try{hash=await hashPassword(data.password);}finally{activeHashes--;}
        mutate(['admin'],()=>{
          if(!db.prepare('SELECT id FROM users WHERE id=?').get(userId))fail(404,'User not found.');
          db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash,userId);db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
          audit(user.id,'password_reset',userId);store.notify(userId,'An administrator reset your password. Change it after signing in.','password');
        });send(200,{ok:true});return;
      }
      if(req.method==='POST' && route==='/api/users/status') {
        requireRole(user,['admin']);const data=await body(req);fields(data,['userId','disabled']);const userId=id(data.userId);
        if(typeof data.disabled!=='boolean')fail(400,'Choose disable or enable.');
        if(userId===user.id)fail(409,'You cannot disable your own account.');
        mutate(['admin'],()=>{
          if(!db.prepare('SELECT id FROM users WHERE id=?').get(userId))fail(404,'User not found.');
          db.prepare('UPDATE users SET disabled=? WHERE id=?').run(data.disabled?1:0,userId);
          if(data.disabled){db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);db.prepare('DELETE FROM holds WHERE user_id=?').run(userId);db.prepare("UPDATE handovers SET status='Cancelled' WHERE user_id=? AND status='Pending'").run(userId);}
          audit(user.id,data.disabled?'account_disabled':'account_enabled',userId);
        });send(200,{ok:true});return;
      }
      if(req.method==='POST' && route==='/api/users') {
        requireRole(user,['admin']);const data=await body(req);fields(data,['username','name','password','role']);
        const username=text(data.username,40,'username').toLowerCase(),name=text(data.name,80,'name');passwordValue(data.password);
        if(!/^[a-z0-9._-]{3,40}$/.test(username)||!ROLES.has(data.role))fail(400,'Use a valid username and role.');
        if(db.prepare('SELECT id FROM users WHERE username=?').get(username))fail(409,'That username is already in use.');
        limit(`create-user:${user.id}`,5);
        if(activeHashes>=2)fail(429,'Account creation is busy. Try again shortly.');
        activeHashes++;
        let hash;
        try{hash=await hashPassword(data.password);}finally{activeHashes--;}
        mutate(['admin'],()=>{
          const result=db.prepare('INSERT INTO users(username,name,password_hash,role) VALUES (?,?,?,?)').run(username,name,hash,data.role);audit(user.id,'user_created',Number(result.lastInsertRowid));
        });send(201,{ok:true});return;
      }
      if(req.method==='POST' && route==='/api/role') {
        requireRole(user,['admin']);const data=await body(req);fields(data,['userId','role']);const userId=id(data.userId);
        if(!ROLES.has(data.role))fail(400,'Choose a valid role.');
        if(userId===user.id)fail(409,'An administrator cannot change their own role.');
        mutate(['admin'],()=>{
          if(!db.prepare('SELECT id FROM users WHERE id=?').get(userId))fail(404,'User not found.');
          db.prepare('UPDATE users SET role=? WHERE id=?').run(data.role,userId);db.prepare('DELETE FROM holds WHERE user_id=?').run(userId);db.prepare("UPDATE handovers SET status='Cancelled' WHERE user_id=? AND status='Pending'").run(userId);db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);audit(user.id,'role_changed',`${userId}:${data.role}`);
        });send(200,{ok:true});return;
      }
      if(req.method==='GET' && route==='/api/audit') {requireRole(user,['admin']);send(200,{events:db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all()});return;}
      fail(404,'Action not found.');
    } catch(error) {
      if(error instanceof Problem) {
        // Failed transactions roll back their audit writes; record the denial after rollback.
        if(error.status===403)audit(user?.id,'request_denied',req.url.split('?')[0],'denied');
        if(error.status===429)res.setHeader('Retry-After','60');
        send(error.status,{error:error.message});
      } else { console.error('Request failed:',error.code || error.name);send(500,{error:'The request could not be completed. Try again.'}); }
    }
  });
  server.requestTimeout=10000;server.headersTimeout=10000;server.keepAliveTimeout=5000;
  server.maxHeadersCount=50;
  return { server, store, accounts, origin, publicOrigin, lan:publicOrigin!==origin, close:async()=>{clearInterval(cleanup);await new Promise(resolve=>server.close(resolve));db.close();} };
}
if(require.main===module) {
  const wantLan=process.argv.includes('--lan')||process.env.SHELF_LAN==='1';
  createApp({starterCatalogue:process.env.SHELF_STARTER_CATALOGUE!=='0',lan:wantLan}).then(app=>{
    // Phone mode listens on all network interfaces so phones on the same Wi-Fi can connect.
    app.server.listen(Number(process.env.PORT || 3000),app.lan?'0.0.0.0':'127.0.0.1',async()=>{
      console.log(`\nShelf is ready at ${app.origin}\n`);
      if(app.lan){
        console.log(`Phone mode is ON. On a phone connected to the same Wi-Fi, open ${app.publicOrigin}`);
        console.log('or scan this code with the phone camera:\n'+await require('qrcode').toString(app.publicOrigin,{type:'terminal',small:true}));
        console.log('If Windows asks whether Node.js may use private networks, choose Allow.\n');
      } else if(wantLan) console.log('Phone mode was requested, but no Wi-Fi/LAN address was found. Using this computer only.\n');
      if(app.accounts)console.log('New local demo accounts:\n'+app.accounts.map(a=>`${a.username}: ${a.password}`).join('\n'));
      console.log('\nAccount details: '+path.join(__dirname,'data','demo-accounts.txt')+'\nPress Ctrl+C to stop.');
    });
  }).catch(error=>{console.error('Could not start the library:',error.message);process.exit(1);});
}
module.exports={createApp};
