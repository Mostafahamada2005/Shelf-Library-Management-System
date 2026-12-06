'use strict';
// Shelf extras: notification centre, camera QR scanner, QR deep links,
// catalogue CSV import/export, calendar export and the staff overdue report.
const VIEWS=['catalogue','dashboard','loans','courses','plans','workspace','card','spaces','community','help','preferences','staff','inventory','donations','users','audit','password','issues'];

/* ---------- Notifications ---------- */
let notifyTimer=null;
async function refreshNotifications(){
  if(!me){$('notify-button').hidden=true;return;}
  try{const n=await api('notifications');$('notify-button').hidden=false;$('notify-count').textContent=n.unread?String(n.unread):'';$('notify-count').hidden=!n.unread;$('notify-button').setAttribute('aria-label',n.unread?`Notifications, ${n.unread} unread`:'Notifications');return n;}catch{return null;}
}
function startNotificationPolling(){clearInterval(notifyTimer);notifyTimer=setInterval(()=>{if(me&&!document.hidden)refreshNotifications();},60000);}
$('notify-button').addEventListener('click',()=>action(async()=>{
  const n=await refreshNotifications();if(!n)return;
  const dialog=node('dialog',undefined,'notify-dialog'),wrap=node('div');dialog.setAttribute('aria-label','Notifications');
  wrap.append(node('h2','Notifications'));
  if(!n.items.length)wrap.append(node('p','Nothing new. Due-date reminders, reservations, fines and staff replies appear here.','empty'));
  for(const item of n.items){
    const row=node('article',undefined,'notice'+(item.read?'':' unread'));row.append(node('p',item.text),node('span',new Date(item.created).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}),'notice-time'));
    if(VIEWS.includes(item.link))row.append(button('Open',async()=>{close();await api('notifications/read',{id:item.id});await showView(item.link);await refreshNotifications();}));
    wrap.append(row);
  }
  const close=()=>{dialog.close();dialog.remove();};
  wrap.append(button('Mark all as read',async()=>{await api('notifications/read',{});close();await refreshNotifications();},'primary'),button('Close',close));
  dialog.append(wrap);document.body.append(dialog);dialog.showModal();
}));

/* ---------- QR codes: scanning and deep links ---------- */
// Accepts a full Shelf link (?book= / ?card=), a bare card token, or a book ID.
function parseScan(raw){
  const value=String(raw||'').trim();
  if(/^[a-f0-9]{48}$/.test(value))return {card:value};
  if(/^\d{1,9}$/.test(value))return {book:Number(value)};
  try{const u=new URL(value);const book=Number(u.searchParams.get('book')),card=u.searchParams.get('card');if(book)return {book};if(card)return {card};}catch{}
  return null;
}
async function openScanned(raw){
  const target=parseScan(raw);
  if(!target){message('That code is not a Shelf book or library card.',true);return;}
  if(target.book){const r=await api('books?q=');const b=r.books.find(x=>x.id===target.book);if(!b){message('That book is not in the catalogue.',true);return;}await bookDetails(b,b);return;}
  if(['librarian','admin'].includes(me.role)){await showView('staff');await lookupMember(target.card);$('member-result').scrollIntoView?.({behavior:'smooth'});}
  else message('That is a library card. Library staff scan it at the desk to find the member’s loans.');
}
async function handleDeepLink(){
  const params=new URLSearchParams(location.search),book=params.get('book'),card=params.get('card');
  if(!book&&!card)return;
  history.replaceState(null,'','/');
  await openScanned(book?String(book):card);
}
let jsqrLoading=null;
function loadJsQR(){if(window.jsQR)return Promise.resolve();return jsqrLoading||=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/vendor/jsqr.js';s.onload=resolve;s.onerror=()=>reject(new Error('The QR reader could not load.'));document.head.append(s);});}
// Decode a QR code from an image file (photo, screenshot or downloaded SVG label).
async function decodeQRImage(file){
  if(file.size>15*1024*1024)throw new Error('That picture is too large (15 MB maximum).');
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error('That file is not a picture this browser can read.'));i.src=url;});
    const w0=img.naturalWidth||600,h0=img.naturalHeight||600,scale=Math.min(1,1600/Math.max(w0,h0)),w=Math.max(1,Math.round(w0*scale)),h=Math.max(1,Math.round(h0*scale));
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0,w,h);
    if('BarcodeDetector' in window){try{const codes=await new BarcodeDetector({formats:['qr_code']}).detect(canvas);if(codes[0]?.rawValue)return codes[0].rawValue;}catch{}}
    await loadJsQR();const data=ctx.getImageData(0,0,w,h);return jsQR(data.data,w,h,{inversionAttempts:'attemptBoth'})?.data||null;
  }finally{URL.revokeObjectURL(url);}
}
// Camera scanner with photo and typed fallbacks. Camera access works on localhost or HTTPS.
function scanQR(title,onResult){
  const dialog=node('dialog',undefined,'scanner'),wrap=node('div'),video=node('video'),status=node('p','Starting the camera…','help'),canvas=document.createElement('canvas');
  dialog.setAttribute('aria-label',title);video.setAttribute('playsinline','');video.muted=true;
  let stream=null,stopped=false,detector=null;
  const stop=()=>{stopped=true;stream?.getTracks().forEach(t=>t.stop());dialog.close();dialog.remove();};
  const done=async value=>{stop();await action(()=>onResult(value));};
  const manual=node('form',undefined,'search'),input=node('input');input.placeholder='…or paste the link / type the code';input.setAttribute('aria-label','QR link or code');input.maxLength=500;
  const go=node('button','Use code','primary');manual.append(input,go);manual.onsubmit=e=>{e.preventDefault();if(input.value.trim())done(input.value.trim());};
  // A photo works everywhere: on phones the picker can open the native camera, even without HTTPS.
  const photo=node('input');photo.type='file';photo.accept='image/*';photo.setAttribute('capture','environment');photo.hidden=true;
  photo.onchange=async()=>{const file=photo.files?.[0];photo.value='';if(!file)return;status.textContent='Reading the photo…';
    try{const value=await decodeQRImage(file);if(value)return done(value);status.textContent='No QR code found in that picture. Try a closer, sharper photo.';}catch(e){status.textContent=e.message||'That picture could not be read.';}};
  const photoButton=button('Take or choose a photo',()=>photo.click());
  wrap.append(node('h2',title),video,status,photoButton,photo,manual,button('Cancel',stop));dialog.append(wrap);document.body.append(dialog);dialog.showModal();
  dialog.addEventListener('cancel',stop);
  (async()=>{
    if(!navigator.mediaDevices?.getUserMedia){video.hidden=true;status.textContent='Live camera needs localhost or HTTPS. Take or choose a photo of the QR code, or type the code.';return;}
    try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});}catch{video.hidden=true;status.textContent='Live camera not available. Take or choose a photo of the QR code, or type the code.';return;}
    if(stopped){stream.getTracks().forEach(t=>t.stop());return;}
    video.srcObject=stream;await video.play().catch(()=>{});
    if('BarcodeDetector' in window){try{detector=new BarcodeDetector({formats:['qr_code']});}catch{detector=null;}}
    if(!detector)await loadJsQR().catch(e=>{status.textContent=e.message;});
    status.textContent='Point the camera at a Shelf QR code.';
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const tick=async()=>{
      if(stopped)return;
      if(video.readyState>=2){
        try{
          if(detector){const codes=await detector.detect(video);if(codes[0]?.rawValue)return done(codes[0].rawValue);}
          else if(window.jsQR){canvas.width=video.videoWidth;canvas.height=video.videoHeight;ctx.drawImage(video,0,0);const img=ctx.getImageData(0,0,canvas.width,canvas.height);const code=jsQR(img.data,img.width,img.height,{inversionAttempts:'dontInvert'});if(code?.data)return done(code.data);}
        }catch{}
      }
      requestAnimationFrame(tick);
    };
    tick();
  })();
}
$('scan-book').addEventListener('click',()=>scanQR('Scan a book or library card',openScanned));
$('scan-card').addEventListener('click',()=>scanQR('Scan a library card',async raw=>{const t=parseScan(raw);if(!t?.card){message('That is not a library card QR code.',true);return;}await lookupMember(t.card);}));

/* ---------- CSV helpers ---------- */
function csvRows(text){
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){const ch=text[i];
    if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quoted=false;else cell+=ch;}
    else if(ch==='"')quoted=true;else if(ch===','){row.push(cell);cell='';}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}
    else cell+=ch;}
  if(cell||row.length){row.push(cell);rows.push(row);}
  return rows.filter(r=>r.some(c=>c.trim()));
}
const csvCell=v=>{const s=String(v??'');return /[",\n\r]/.test(s)||/^[=+\-@]/.test(s)?'"'+(/^[=+\-@]/.test(s)?"'":'')+s.replace(/"/g,'""')+'"':s;};
const toCsv=(headers,rows)=>[headers.join(','),...rows.map(r=>headers.map(h=>csvCell(r[h])).join(','))].join('\r\n');
function downloadFile(name,text,type){const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const BOOK_COLUMNS=['title','author','copies','isbn','year','publisher','edition','subject','level','description','format','floor','aisle','shelf'];

$('export-catalogue').addEventListener('click',()=>action(async()=>{const r=await api('books?q=');downloadFile('Shelf_catalogue.csv',toCsv(['id',...BOOK_COLUMNS,'available','withdrawn'],r.books),'text/csv;charset=utf-8');message(`Exported ${r.books.length} books.`);}));
$('import-catalogue').addEventListener('click',()=>{
  const dialog=node('dialog'),wrap=node('form'),file=node('input'),status=node('p','','help');dialog.setAttribute('aria-label','Import books');file.type='file';file.accept='.csv,text/csv';file.required=true;
  const close=()=>{dialog.close();dialog.remove();};
  wrap.append(node('h2','Import books from a spreadsheet'),node('p','Save your spreadsheet as CSV. The first row must name the columns: title, author and copies are required; isbn, year, publisher, edition, subject, level (1–3), description, format, floor, aisle and shelf are optional. A title already in the catalogue is updated instead of duplicated.'),
    button('Download a template',()=>downloadFile('Shelf_import_template.csv',BOOK_COLUMNS.join(',')+'\r\nThe Hobbit,J. R. R. Tolkien,2,,1937,George Allen & Unwin,1st,Literature,1,A hobbit is swept into a quest for dragon treasure.,Print,1,A,9\r\n','text/csv;charset=utf-8')),
    file,status);
  const go=node('button','Import','primary');wrap.append(go,button('Close',close));
  wrap.onsubmit=e=>{e.preventDefault();action(async()=>{
    go.disabled=true;try{
      const rows=csvRows(await file.files[0].text());if(rows.length<2)throw new Error('The file has no book rows.');
      const head=rows[0].map(h=>h.trim().toLowerCase());for(const need of ['title','author','copies'])if(!head.includes(need))throw new Error(`Missing the “${need}” column.`);
      const unknown=head.filter(h=>h&&!BOOK_COLUMNS.includes(h));if(unknown.length)throw new Error('Unknown columns: '+unknown.join(', '));
      const books=rows.slice(1).map(r=>{const o={};head.forEach((h,i)=>{const v=(r[i]??'').trim();if(h&&v!=='')o[h]=v;});o.copies=Number(o.copies);if(o.level!==undefined)o.level=Number(o.level);return o;});
      let added=0,updated=0;
      for(let i=0;i<books.length;i+=100){status.textContent=`Importing ${Math.min(i+100,books.length)} of ${books.length}…`;try{const r=await api('catalogue/import',{rows:books.slice(i,i+100)});added+=r.added;updated+=r.updated;}catch(err){throw new Error(err.message.replace(/^Row (\d+)/,(m,n)=>'Spreadsheet row '+(Number(n)+i+1)));}}
      status.textContent=`Done: ${added} added, ${updated} updated.`;message(`Import complete: ${added} books added, ${updated} updated.`);if(view==='catalogue')await loadBooks();
    }finally{go.disabled=false;}
  });};
  dialog.append(wrap);document.body.append(dialog);dialog.showModal();
});

/* ---------- Calendar export of due dates ---------- */
function icsDate(d){return new Date(d).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');}
async function exportDueDates(){
  const r=await api('loans'),active=r.loans.filter(l=>!l.returned_at&&!l.lost_at);
  if(!active.length){message('You have no active loans to add to a calendar.');return;}
  const esc=s=>String(s).replace(/[\\;,]/g,'\\$&').replace(/\n/g,'\\n');
  const events=active.map(l=>['BEGIN:VEVENT',`UID:shelf-loan-${l.id}@shelf.local`,`DTSTAMP:${icsDate(Date.now())}`,`DTSTART:${icsDate(l.due_at)}`,`DTEND:${icsDate(Date.parse(l.due_at)+30*60000)}`,`SUMMARY:${esc('Return “'+l.title+'” to the library')}`,'BEGIN:VALARM','TRIGGER:-P1D','ACTION:DISPLAY',`DESCRIPTION:${esc('Due tomorrow: '+l.title)}`,'END:VALARM','END:VEVENT'].join('\r\n'));
  downloadFile('Shelf_due_dates.ics',['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Shelf Library//EN',...events,'END:VCALENDAR'].join('\r\n'),'text/calendar;charset=utf-8');
  message('Calendar file downloaded. Open it to add your due dates with a reminder the day before.');
}

/* ---------- Staff: overdue report ---------- */
async function renderOverdue(){
  const box=$('overdue-report');if(!box)return;
  const [r,c]=await Promise.all([api('catalogue/overdue'),api('circulation')]);
  const days=l=>Math.ceil((Date.now()-Date.parse(l.due_at))/86400000);
  const rows=r.loans.map(l=>({reader:l.name,username:l.username,title:l.title,due:new Date(l.due_at).toLocaleDateString(),days_late:days(l),fine_so_far:((Math.min(days(l)*c.finePerDay,10000))/100).toFixed(2)+' '+c.currency}));
  box.replaceChildren();
  if(!rows.length){box.append(node('p','No overdue loans. Every book is back on time.','empty'));return;}
  const table=node('table'),head=node('tr');for(const h of ['Reader','Book','Due','Days late','Fine so far'])head.append(node('th',h));table.append(head);
  for(const x of rows){const tr=node('tr');for(const v of [`${x.reader} (@${x.username})`,x.title,x.due,x.days_late,x.fine_so_far])tr.append(node('td',String(v)));table.append(tr);}
  box.append(table,button('Export overdue list (CSV)',()=>downloadFile('Shelf_overdue.csv',toCsv(['reader','username','title','due','days_late','fine_so_far'],rows),'text/csv;charset=utf-8')));
}

/* ---------- Phone access hint ---------- */
async function phoneHint(){try{return await api('connection');}catch{return {phoneMode:false};}}
