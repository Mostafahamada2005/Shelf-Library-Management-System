'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createApp}=require('../server.cjs');
test('UI flows: registration, login, catalogue, saved books, progress, renewal, groups and reports',async()=>{
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-ui-')),app=await createApp({port:3233,dataDir}),origin='http://localhost:3233';
 await new Promise(r=>app.server.listen(3233,r));let dom;
 try{
 dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8'),{url:origin,runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;let cookie='';
 w.fetch=async(url,options={})=>{const r=await fetch(new URL(url,origin),{...options,headers:{...options.headers,Origin:origin,...(cookie?{Cookie:cookie}:{})}});const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];return r;};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.eval(fs.readFileSync(path.join(__dirname,'../public/client.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'../public/study.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'../public/extras.js'),'utf8'));
 const $=id=>w.document.getElementById(id),wait=async(fn)=>{for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw new Error('UI condition timed out. Message: '+$('message').textContent);};
 const submit=id=>$(id).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));const fill=(id,d)=>{for(const [k,v]of Object.entries(d))$(id).elements[k].value=v;};
 const nav=async name=>{w.document.querySelector(`[data-view="${name}"]`).click();await wait(()=>!$(name+'-view').hidden);};
 await wait(()=>!$('login-view').hidden);$('show-register').click();assert.equal($('register-form').hidden,false);
 fill('register-form',{name:'UI Reader',username:'uireader',password:'ReadingPassword123!'});submit('register-form');await wait(()=>$('register-form').hidden);
 fill('login-form',{username:'uireader',password:'ReadingPassword123!'});submit('login-form');await wait(()=>!$('dashboard-view').hidden&&$('stats').children.length===4);assert.match($('identity').textContent,/UI Reader/);
 await nav('catalogue');await wait(()=>$('books').children.length===6);
 const btn=(root,label)=>Array.from(root.querySelectorAll('button')).find(b=>b.textContent===label);
 btn($('books'),'♡ Save').click();await wait(()=>btn($('books'),'♥ Saved'));$('saved-filter').checked=true;$('saved-filter').dispatchEvent(new w.Event('change'));await wait(()=>$('books').children.length===1);
 btn($('books'),'Book details / QR').click();await wait(()=>!$('book-view').hidden&&$('book-detail').querySelector('img'));assert.match($('book-detail').querySelector('img').src,/api\/qr\?bookId=/);
 btn($('book-detail'),'Track my reading').click();const dialog=w.document.querySelector('dialog[open]'),form=dialog.querySelector('form');form.elements.page.value='100';form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>!w.document.querySelector('dialog[open]'));
 await nav('catalogue');await wait(()=>btn($('books'),'Borrow'));btn($('books'),'Borrow').click();await wait(()=>$('message').textContent.includes('Book borrowed'));
 await nav('loans');await wait(()=>btn($('loans'),'Renew +7 days'));btn($('loans'),'Renew +7 days').click();await wait(()=>$('message').textContent.includes('Renewed'));
 await nav('dashboard');await wait(()=>$('journey').textContent.includes('100 / 300'));
 $('goal').value='programming';submit('recommend-form');await wait(()=>$('recommendations').textContent.includes('Matches your study keywords'));
 await nav('community');fill('group-form',{name:'UI group'});submit('group-form');await wait(()=>$('groups').textContent.includes('UI group'));
 fill('request-form',{title:'Testing Book',author:'Test Author'});submit('request-form');await wait(()=>$('requests').textContent.includes('Testing Book'));
 await nav('help');$('open-issues').click();await wait(()=>!$('issues-view').hidden);await wait(()=>$('issue-book').options.length===6);fill('issue-form',{detail:'Cover damaged'});submit('issue-form');await wait(()=>$('issues').textContent.includes('Cover damaged'));
 assert.ok(w.document.querySelector('[data-view="users"]').hidden);
 await nav('courses');await wait(()=>$('course-list').textContent.includes('Course shelves are ready'));
 await nav('spaces');await wait(()=>$('room-list').textContent.includes('No rooms'));
 await nav('workspace');$('new-folder').click();let f2=w.document.querySelector('dialog[open] form');f2.elements.name.value='Assignment folder';f2.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>$('research-folders').textContent.includes('Assignment folder'));
 await nav('preferences');$('preferences-form').elements.large.checked=true;submit('preferences-form');await wait(()=>w.document.body.classList.contains('large-text'));
 await nav('card');await wait(()=>$('digital-card').querySelector('img'));assert.match($('digital-card').querySelector('img').src,/card-qr/);
 $('logout').click();await wait(()=>!$('login-view').hidden);const librarian=app.accounts.find(a=>a.role==='librarian');fill('login-form',{username:librarian.username,password:librarian.password});submit('login-form');await wait(()=>!$('staff-view').hidden&&$('staff-stats').children.length===4);assert.equal($('staff-navigation').hidden,false);assert.ok($('demand-list').textContent.includes('Decision support'));
 await nav('inventory');await wait(()=>$('new-inventory'));
 await nav('donations');await wait(()=>$('donation-list').textContent.includes('Donation offers'));

 }finally{dom?.window.close();await app.close();fs.rmSync(dataDir,{recursive:true,force:true});}
});
