// Regenerates submission evidence with headless Chrome/Edge:
//  - app screenshots (submission/screenshots/01–06) from a running Shelf server
//  - the automated-test figure (09) from a saved TAP test run
//  - PDFs of the HTML reports and slides
// Usage (project root): node work/capture-evidence.cjs <tap-output-file> [origin]
'use strict';
const fs=require('node:fs'),path=require('node:path');const {pathToFileURL}=require('node:url');
const {launch}=require('./cdp.cjs');
const root=path.resolve(__dirname,'..'),sub=p=>path.join(root,'submission',p);
const tapFile=process.argv[2],origin=process.argv[3]||'http://localhost:3000';
function accounts(){const t=fs.readFileSync(path.join(root,'app/data/demo-accounts.txt'),'utf8');const out={};
  for(const role of ['student','librarian','admin']){const m=t.match(new RegExp(`^${role}:\\s*(\\S+)\\s*\\r?\\n(?:Password:\\s*(\\S+))?`,'m'));if(m)out[role]=m[2]?{username:m[1],password:m[2]}:{username:role,password:m[1]};}
  return out;}
const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
(async()=>{
  const b=await launch();
  try{
    // 1. Automated test figure from the real run.
    if(tapFile){
      const lines=fs.readFileSync(tapFile,'utf8').split(/\r?\n/);
      const tests=lines.filter(l=>/^(ok|not ok) \d+ - /.test(l)).map(l=>({ok:l.startsWith('ok'),name:l.replace(/^(ok|not ok) \d+ - /,'')}));
      const sum=Object.fromEntries(lines.filter(l=>/^# (tests|pass|fail|duration_ms) /.test(l)).map(l=>l.slice(2).split(' ')));
      const html=`<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#0b1220}#t{font:13px/1.5 Consolas,monospace;color:#cbd5e1;background:#0b1220;padding:18px 22px;width:980px}.ok{color:#4ade80}.bad{color:#f87171}.h{color:#93c5fd}</style><div id="t"><div class="h">PS app&gt; npm test   (node --test test/*.test.cjs · ${esc(new Date().toISOString().slice(0,10))})</div><br>${tests.map(t=>`<div><span class="${t.ok?'ok':'bad'}">${t.ok?'✔':'✖'}</span> ${esc(t.name)}</div>`).join('')}<br><div>ℹ tests ${esc(sum.tests)}</div><div class="ok">ℹ pass ${esc(sum.pass)}</div><div class="${sum.fail==='0'?'':'bad'}">ℹ fail ${esc(sum.fail)}</div><div>ℹ duration_ms ${esc(Math.round(Number(sum.duration_ms)))}</div></div>`;
      const tmp=path.join(root,'work','_tests.html');fs.writeFileSync(tmp,html);
      const p=await b.newPage({width:1024,height:900,scale:1.25});await p.goto(pathToFileURL(tmp).href);await p.screenshot(sub('screenshots/09-automated-tests-passed.png'),'#t');await p.close();fs.rmSync(tmp);
      console.log(`test figure: ${tests.length} tests, pass ${sum.pass}, fail ${sum.fail}`);
    }
    // 2. App screenshots.
    const acc=accounts();
    const p=await b.newPage({width:1280,height:860,scale:1});
    const signIn=async role=>{await p.evaluate(`fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':window.__csrf||''},body:'{}'}).catch(()=>{})`);
      const r=await p.evaluate(`fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify(acc[role])})}).then(r=>r.status)`);if(r!==200)throw new Error(role+' sign-in failed: '+r);
      await p.goto(origin+'/',{settle:900});};
    const view=async name=>{await p.evaluate(`document.querySelector('[data-view="${name}"]').click()`);await p.waitFor(`!document.getElementById('${name}-view').hidden`);await new Promise(r=>setTimeout(r,900));await p.evaluate('scrollTo(0,0)');};
    await p.goto(origin+'/',{settle:800});await p.evaluate(`fetch('/api/me').then(r=>r.json()).then(m=>m.user&&fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':m.csrf},body:'{}'}))`);
    await p.goto(origin+'/',{settle:800});await p.screenshot(sub('screenshots/01-sign-in.png'));
    await signIn('student');await view('catalogue');await p.screenshot(sub('screenshots/02-student-catalogue.png'));
    // Make sure the student has a loan to show.
    await p.evaluate(`(async()=>{const me=await (await fetch('/api/me')).json();const loans=await (await fetch('/api/loans')).json();if((loans.loans||loans).some(l=>!l.returned_at))return;const books=(await (await fetch('/api/books?q=')).json()).books;const b=books.find(b=>b.available>0);await fetch('/api/borrow',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':me.csrf},body:JSON.stringify({bookId:b.id})});})()`);
    await view('loans');await p.screenshot(sub('screenshots/03-student-loans.png'));
    await p.viewport(390,844,2,true);await p.goto(origin+'/',{settle:900});await view('catalogue');await p.screenshot(sub('screenshots/06-mobile-catalogue.png'));
    await p.viewport(1280,860,1,false);
    await signIn('admin');await view('users');await p.screenshot(sub('screenshots/04-admin-accounts.png'));
    await view('audit');await p.screenshot(sub('screenshots/05-audit-log.png'));
    await p.evaluate(`fetch('/api/me').then(r=>r.json()).then(m=>fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':m.csrf},body:'{}'}))`);
    await p.close();console.log('app screenshots: 01–06');
    // 3. PDFs of the HTML documents.
    const docs=[['Next_Submission_Security_Report.html','Next_Submission_Security_Report.pdf'],['Vulnerability_Assessment_Report.html','Vulnerability_Assessment_Report.pdf'],['05_Presentation_Slides.html','Presentation_Slides.pdf']];
    for(const [src,out] of docs){const d=await b.newPage({width:1100,height:1400,scale:1});await d.goto(pathToFileURL(sub(src)).href,{settle:800});
      const broken=await d.evaluate(`[...document.images].filter(i=>!i.complete||!i.naturalWidth).map(i=>i.getAttribute('src'))`);if(broken.length)throw new Error(src+' has missing images: '+broken.join(', '));
      await d.pdf(sub(out));await d.close();console.log('pdf:',out);}
  }finally{await b.close();}
})().catch(e=>{console.error(e.message);process.exit(1);});
