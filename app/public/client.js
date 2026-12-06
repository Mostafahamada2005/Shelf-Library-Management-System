'use strict';
const $=id=>document.getElementById(id);
let me=null,csrf='',view='catalogue';
function node(tag,value,className){const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(className)el.className=className;return el;}
let messageTimer=null;
function message(value,error=false){clearTimeout(messageTimer);$('message').textContent=value;$('message').hidden=false;$('message').className=error?'error':'';if(error&&$('book-dialog').open){$('book-error').textContent=value;$('book-error').hidden=false;}
  if(!error)messageTimer=setTimeout(()=>{$('message').hidden=true;},8000);}
async function api(route,data){
  const response=await fetch('/api/'+route,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:data===undefined?undefined:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok){if(response.status===401&&route!=='login'){me=null;await refreshIdentity();}throw new Error(result.error || 'Request failed.');}
  return result;
}
async function action(fn){try{await fn();}catch(error){message(error.message,true);}}
function button(label,handler,className='quiet'){const el=node('button',label,className);el.type='button';el.addEventListener('click',()=>action(async()=>{el.disabled=true;try{await handler();}finally{el.disabled=false;}}));return el;}
function dataFrom(form){return Object.fromEntries(new FormData(form).entries());}
async function refreshIdentity(){
  const state=await api('me');me=state.user;csrf=state.csrf||'';
  $('login-view').hidden=!!me;$('logout').hidden=!me;
  $('identity').textContent=me?`${me.name} · ${me.role==='admin'?'Administrator':me.role==='librarian'?'Librarian':'Student'}`:'Welcome to Shelf';
  for(const nav of document.querySelectorAll('[data-view]')){
    const target=nav.dataset.view;
    // Student-only pages are hidden from staff, and staff pages from students.
    nav.hidden=!me || (['users','audit'].includes(target)&&me.role!=='admin') || (['staff','inventory','donations'].includes(target)&&me.role==='student')
      || (['dashboard','plans','workspace','card'].includes(target)&&me.role!=='student') || (target==='loans'&&me.role==='admin');
    if(target==='loans')nav.textContent=me?.role==='librarian'?'Library loans':'My loans';
  }
  $('add-book').hidden=me?.role!=='librarian';
  for(const el of document.querySelectorAll('.staff-only'))el.hidden=me?.role!=='librarian';
  $('loans-heading').textContent=me?.role==='librarian'?'Library loans':'My loans';
  if(!me){$('notify-button').hidden=true;for(const section of document.querySelectorAll('main>section:not(#login-view)'))section.hidden=true;return;}
  await applyPreferences();$('staff-navigation').hidden=me.role==='student';await showView(me.role==='student'?'dashboard':'staff');
  await refreshNotifications();startNotificationPolling();await handleDeepLink();
}
async function showView(next){
  view=next;
  for(const section of document.querySelectorAll('main>section'))section.hidden=section.id!==next+'-view';
  for(const nav of document.querySelectorAll('[data-view]'))nav.classList.toggle('active',nav.dataset.view===next);
  if(['courses','plans','workspace','spaces','card','help','preferences','staff','inventory','donations'].includes(next))await loadStudyView(next);
  if(next==='dashboard'){await loadDashboard();await enrichDashboard();}
  if(next==='community')await loadCommunity();
  if(next==='issues')await loadIssues();
  if(next==='catalogue')await loadBooks();
  if(next==='loans')await loadLoans();
  if(next==='users')await loadUsers();
  if(next==='audit')await loadAudit();
  $('main-content').scrollTop=0;if(document.scrollingElement)document.scrollingElement.scrollTop=0;
}
const PAGE_SIZE=24;let booksShown=PAGE_SIZE,lastQuery=null;
const stars=r=>r?'★'.repeat(Math.round(r))+'☆'.repeat(5-Math.round(r)):'';
async function loadBooks(more=false){
  const q=$('search').value;if(!more&&q!==lastQuery)booksShown=PAGE_SIZE;lastQuery=q;
  const [result,hub]=await Promise.all([api('books?q='+encodeURIComponent(q)),api('hub')]);
  const study=collection==='course'?await api('study/hub'):null;
  const onLoan=new Set(hub.loans.filter(l=>!l.returned_at&&!l.lost_at).map(l=>l.book_id));
  let books=result.books.filter(b=>!$('format-filter').value||(b.format||'Print')===$('format-filter').value)
    .filter(b=>collection==='all'||collection==='beginner'&&b.level===1||collection==='available'&&b.available>0||collection==='new'||collection==='popular'&&b.loan_count>0||collection==='rated'&&b.review_count>0
      ||collection==='course'&&study.courseBooks.some(c=>c.book_id===b.id&&study.enrolled.includes(c.course_id)));
  books=books.filter(b=>(!$('available-filter').checked||b.available>0)&&(!$('saved-filter').checked||hub.saved.includes(b.id)));
  const sort=$('sort-filter').value;
  if(collection==='new')books.sort((a,b)=>String(b.added_at).localeCompare(String(a.added_at))||b.id-a.id);
  else if(collection==='popular')books.sort((a,b)=>b.loan_count-a.loan_count);
  else if(collection==='rated')books.sort((a,b)=>b.rating-a.rating||b.review_count-a.review_count);
  else books.sort((a,b)=>sort==='available'?b.available-a.available:String(a[sort]).localeCompare(String(b[sort])));
  $('books').classList.toggle('gallery',$('layout-filter').value==='gallery');$('books').replaceChildren();
  $('books-count').textContent=books.length?`Showing ${Math.min(booksShown,books.length)} of ${books.length} books`:'';
  $('books-more').hidden=books.length<=booksShown;
  if(!books.length){$('books').append(node('p',q?`No books matched “${q}”. Try a title, author, subject or ISBN.`:'No books in this collection yet.','empty'));return;}
  for(const book of books.slice(0,booksShown)){
    const row=node('article',undefined,'book-row'+(book.withdrawn?' withdrawn':'')),info=node('div',undefined,'book-info'),tools=node('div',undefined,'book-actions');
    info.append(node('h2',book.title),node('p',book.author));
    const meta=[book.subject,book.year,book.format&&book.format!=='Print'?book.format:''].filter(Boolean).join(' · ');if(meta)info.append(node('p',meta,'book-meta'));
    if(book.rating)info.append(node('p',`${stars(book.rating)} ${book.rating} (${book.review_count})`,'stars'));
    info.append(node('p',book.floor?`Floor ${book.floor} · Aisle ${book.aisle} · Shelf ${book.shelf}`:'Shelf location pending librarian assignment','location-detail'));
    if(book.withdrawn)info.append(node('span','Withdrawn · hidden from readers','overdue'));
    tools.append(node('span',`${book.available} of ${book.copies} available`,'availability'));
    if(me.role==='student'){
      const hold=hub.holds.find(h=>h.book_id===book.id);
      if(onLoan.has(book.id))tools.append(node('span','On your desk','returned'));
      else if(book.available>0)tools.append(button('Borrow',async()=>{await api('borrow',{bookId:book.id});message('Book borrowed. Find its due date in My loans.');await loadBooks();},'primary'));
      if(hold||(!onLoan.has(book.id)&&book.available===0))tools.append(button(hold?'Leave queue':'Join waiting list',async()=>{await api('hold',{bookId:book.id,remove:!!hold});message(hold?'Reservation cancelled.':'You joined the waiting list. You’ll get a notification when it’s ready.');await loadBooks();}));
    }
    tools.append(button(hub.saved.includes(book.id)?'♥ Saved':'♡ Save',async()=>{await api('save',{bookId:book.id,remove:hub.saved.includes(book.id)});await loadBooks();}));
    tools.append(button('Book details / QR',()=>bookDetails(book,book)));
    if(me.role==='librarian')tools.append(button('Edit',()=>editBook(book)));
    row.append(makeCover(book),info,tools);$('books').append(row);
  }
}
$('books-more').addEventListener('click',()=>action(async()=>{booksShown+=PAGE_SIZE;await loadBooks(true);}));
// One form for every book field; saved through the catalogue API.
function editBook(book){
  const b=book||{};
  dialogForm(book?'Edit book':'Add a book',[
    {name:'title',label:'Title',max:150,value:b.title},{name:'author',label:'Author(s)',max:100,value:b.author},
    {name:'copies',label:'Copies owned',type:'number',min:1,maxValue:100,value:b.copies||1},
    {name:'isbn',label:'ISBN (optional)',max:17,value:b.isbn||'',required:false},
    {name:'year',label:'Publication year',max:4,value:b.year||'',required:false},{name:'publisher',label:'Publisher',max:120,value:b.publisher||'',required:false},
    {name:'edition',label:'Edition',max:40,value:b.edition||'',required:false},{name:'subject',label:'Subject',max:60,value:b.subject||'',required:false},
    {name:'level',label:'Reading level',options:[[1,'Beginner'],[2,'Intermediate'],[3,'Advanced']],value:b.level||1},
    {name:'format',label:'Format',options:['Print','Large print','E-book','Audiobook','Braille'].map(x=>[x,x]),value:b.format||'Print'},
    {name:'description',label:'Short description',type:'textarea',max:1000,value:b.description||'',required:false},
    {name:'floor',label:'Floor',max:40,value:b.floor||'',required:false},{name:'aisle',label:'Aisle',max:40,value:b.aisle||'',required:false},{name:'shelf',label:'Shelf',max:40,value:b.shelf||'',required:false}
  ],async d=>{
    const data={...d,copies:Number(d.copies),level:Number(d.level)};if(book)data.id=book.id;
    const r=await api('catalogue/book',data);if(view==='book'||!book)await bookDetails({id:r.bookId});else await loadBooks();
  });
}
const money=(n,currency)=>`${(n/100).toFixed(2)} ${currency}`;
function finesPanel(circ){
  const unpaid=circ.fines.filter(f=>f.status==='Unpaid'),wrap=node('div',undefined,'fines');
  if(!circ.fines.length)return wrap;
  wrap.append(node('h2',me.role==='librarian'?'Fines and charges':'Your fines and charges'));
  if(me.role==='student')wrap.append(node('p',circ.outstanding?`Outstanding: ${money(circ.outstanding,circ.currency)}. Borrowing pauses at ${money(circ.blockAt,circ.currency)}; settle fines at the library desk.`:'Nothing outstanding.'));
  for(const f of [...unpaid,...circ.fines.filter(f=>f.status!=='Unpaid').slice(0,10)]){
    const c=card(`${f.kind} · ${money(f.amount,circ.currency)}`,`${me.role==='librarian'?f.name+' · ':''}${f.title||'Loan '+f.loan_id} · ${f.status}${f.settled_at?' '+new Date(f.settled_at).toLocaleDateString():''}`);
    if(me.role==='librarian'&&f.status==='Unpaid')c.append(button('Mark paid',async()=>{await api('fine-settle',{fineId:f.id,action:'Paid'});message('Fine marked paid.');await loadLoans();}),button('Waive',async()=>{if(!confirm('Waive this fine?'))return;await api('fine-settle',{fineId:f.id,action:'Waived'});message('Fine waived.');await loadLoans();}));
    wrap.append(c);
  }
  return wrap;
}
async function loadLoans(){
  const result=await api('loans');$('loans').replaceChildren();
  const circ=await api('circulation');$('loans').append(finesPanel(circ));
  $('loan-tools').replaceChildren(...(me.role==='student'?[button('Add due dates to my calendar',exportDueDates)]:[]));
  const hub=await api('hub');for(const h of hub.handovers){const c=card(`${h.kind} request · ${h.title}`,`${me.role==='librarian'?h.name+' · ':''}${h.status}`);if(me.role==='librarian'&&h.status==='Pending')c.append(button('Confirm physical handover',async()=>{await api('confirm-handover',{handoverId:h.id});message('Handover confirmed.');await loadLoans();}));if(h.status==='Pending')c.append(button('Cancel request',async()=>{await api('cancel-handover',{handoverId:h.id});await loadLoans();}));$('loans').append(c);}
  if(!result.loans.length){$('loans').append(node('p','No loans yet. Browse the catalogue to find your first book.','empty'));return;}
  for(const loan of result.loans){
    const row=node('article',undefined,'loan-row'),info=node('div');
    info.append(node('h2',loan.title),node('p',`${me.role==='librarian'?loan.name+' · ':''}Due ${new Date(loan.due_at).toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'})}`));
    row.append(info);
    if(loan.returned_at)row.append(node('span',loan.lost_at?'Lost · closed':'Returned','returned'));
    else if(loan.lost_at){
      info.append(node('span','Recorded as lost','overdue'));
      if(me.role==='librarian')row.append(button('Found · check in',async()=>{await api('return',{loanId:loan.id});message('Book checked in. Any unpaid replacement charge was waived.');await loadLoans();}),button('Replacement received',async()=>{await api('lost-replaced',{loanId:loan.id});message('Lost-book record closed.');await loadLoans();}));
    }
    else if(['student','librarian'].includes(me.role))row.append(button('Return book',async()=>{const late=Date.parse(loan.due_at)<Date.now();await api('return',{loanId:loan.id});message(late?'Book returned. A late-return fine was added; see Fines below.':'Book returned. Thank you.');await loadLoans();}));
    if(!loan.returned_at&&!loan.lost_at&&me.role==='student'&&Date.parse(loan.due_at)>=Date.now())row.append(button('Renew +7 days',async()=>{await api('renew',{loanId:loan.id});message('Renewed for seven days.');await loadLoans();}));
    if(!loan.returned_at&&!loan.lost_at&&Date.parse(loan.due_at)<Date.now())info.append(node('span',`Overdue · return it to borrow again (fine ${money(circ.finePerDay,circ.currency)} per day)`,'overdue'));
    $('loans').append(row);
  }
}
async function loadUsers(){
  const result=await api('users');$('users').replaceChildren();
  for(const user of result.users){
    const row=node('article',undefined,'user-row'+(user.disabled?' withdrawn':'')),info=node('div');info.append(node('h2',user.name),node('p',user.username+(user.disabled?' · Disabled':'')));row.append(info);
    if(user.id===me.id)row.append(node('span','Your account · Administrator','returned'));
    else{
      const tools=node('div',undefined,'role-tools'),select=node('select');select.setAttribute('aria-label',`Role for ${user.name}`);
      for(const [value,label] of [['student','Student'],['librarian','Librarian'],['admin','Administrator']]){const option=node('option',label);option.value=value;select.append(option);}select.value=user.role;
      tools.append(select,button('Save role',async()=>{if(!confirm(`Change ${user.name} to ${select.selectedOptions[0].textContent}? They will need to sign in again.`))return;await api('role',{userId:user.id,role:select.value});message('Role updated. Existing sessions were signed out.');await loadUsers();}),
        button('Reset password',()=>dialogForm('Reset password for '+user.name,[{name:'password',label:'Temporary password (12+ characters). Share it privately.',type:'password',max:128}],async d=>{if(d.password.length<12)throw new Error('Use at least 12 characters.');await api('users/reset-password',{userId:user.id,password:d.password});message(`Password reset. ${user.name} was signed out and should change it after signing in.`);})),
        button(user.disabled?'Enable account':'Disable account',async()=>{if(!user.disabled&&!confirm(`Disable ${user.name}? They are signed out, their reservations are cancelled, and they cannot sign in until enabled.`))return;await api('users/status',{userId:user.id,disabled:!user.disabled});message(user.disabled?'Account enabled.':'Account disabled.');await loadUsers();}));row.append(tools);
    }$('users').append(row);
  }
}
async function loadAudit(){
  const result=await api('audit'),table=node('table'),head=node('thead'),hr=node('tr');
  for(const label of ['Time','Actor ID','Action','Target','Outcome'])hr.append(node('th',label));head.append(hr);table.append(head);
  const body=node('tbody');for(const event of result.events){const row=node('tr');for(const value of [new Date(event.at).toLocaleString(),event.actor_id??'System',event.event.replaceAll('_',' '),event.target||'—',event.outcome])row.append(node('td',String(value)));body.append(row);}table.append(body);$('audit').replaceChildren(table);
}
function submit(formId,fn){$(formId).addEventListener('submit',event=>{event.preventDefault();const form=event.currentTarget,submitter=form.querySelector('button:not([type=button])');action(async()=>{submitter.disabled=true;try{await fn(form);}finally{submitter.disabled=false;}});});}
submit('login-form',async form=>{await api('login',dataFrom(form));form.reset();$('message').hidden=true;await refreshIdentity();});
submit('search-form',async()=>loadBooks());
submit('book-form',async form=>{const data=dataFrom(form);data.copies=Number(data.copies);if(data.id)data.id=Number(data.id);else delete data.id;await api('books',data);$('book-dialog').close();message('Book saved.');await loadBooks();});
submit('user-form',async form=>{await api('users',dataFrom(form));form.reset();message('Account created. Share its password privately.');await loadUsers();});
submit('password-form',async form=>{await api('password',dataFrom(form));form.reset();await refreshIdentity();message('Password changed. Sign in with your new password.');});
$('logout').addEventListener('click',()=>action(async()=>{await api('logout',{});await refreshIdentity();message('You have signed out.');}));
$('add-book').addEventListener('click',()=>editBook());$('close-dialog').addEventListener('click',()=>$('book-dialog').close());
for(const nav of document.querySelectorAll('[data-view]'))nav.addEventListener('click',()=>action(async()=>{await showView(nav.dataset.view);refreshNotifications();}));
document.addEventListener('DOMContentLoaded',()=>action(refreshIdentity),{once:true});

$('show-register').onclick=()=>{$('login-form').hidden=true;$('register-form').hidden=false;};
$('show-login').onclick=()=>{$('login-form').hidden=false;$('register-form').hidden=true;};
submit('register-form',async form=>{await api('register',dataFrom(form));const username=form.elements.username.value;form.reset();$('show-login').click();$('login-form').elements.username.value=username;message('Your account is ready. Sign in with your new password.');});
for(const key of ['available-filter','saved-filter','sort-filter'])$(key).onchange=()=>action(loadBooks);
function card(title,description){const el=node('article',undefined,'feature-card');el.append(node('h3',title),node('p',description));return el;}
function dialogForm(title,inputs,onSubmit){
 const dialog=node('dialog'),form=node('form');dialog.setAttribute('aria-label',title);form.append(node('h2',title));
 for(const input of inputs){const label=node('label',input.label),field=node(input.options?'select':input.type==='textarea'?'textarea':'input');field.name=input.name;
 if(input.options)for(const [v,t] of input.options){const o=node('option',t);o.value=v;field.append(o);}else{if(field.tagName==='INPUT')field.type=input.type||'text';if(input.max)field.maxLength=input.max;if(input.min!==undefined)field.min=input.min;if(input.maxValue)field.max=input.maxValue;if(input.step)field.step=input.step;}
 field.required=input.required!==false;if(input.value!==undefined)field.value=input.value;label.append(field);form.append(label);}
 const error=node('p',undefined,'error');error.setAttribute('role','alert');form.append(error);const save=node('button','Save','primary');save.type='submit';form.append(save,button('Cancel',()=>{dialog.close();dialog.remove();}));
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await onSubmit(dataFrom(form));dialog.close();dialog.remove();message('Saved successfully.');}catch(e){error.textContent=e.message;}finally{save.disabled=false;}};
 dialog.append(form);document.body.append(dialog);dialog.showModal();
}
function locationForm(book){dialogForm('Set shelf location',[{name:'floor',label:'Floor',max:40},{name:'aisle',label:'Aisle',max:40},{name:'shelf',label:'Shelf',max:40}],async d=>{await api('location',{bookId:book.id,...d});await loadBooks();});}
function bookDetails(book,location){
 const dialog=node('dialog'),wrap=node('div');dialog.setAttribute('aria-label',book.title);wrap.append(node('p','FROM THE SHELF COLLECTION','intro'),node('h2',book.title),node('p',book.author),node('p',location?.floor?`Floor ${location.floor} → Aisle ${location.aisle} → Shelf ${location.shelf}`:'Ask a librarian for the shelf location.'));
 const img=node('img');img.src='/api/qr?bookId='+book.id;img.alt='QR code linking to this book';img.width=220;img.height=220;wrap.append(img,node('p','Scan to open this book. Sign in to borrow; arrange physical collection with library staff.'));
 if(me.role==='student')wrap.append(button('Request pickup',async()=>{await api('handover',{bookId:book.id,kind:'Pickup'});message('Pickup requested. Visit the library for staff confirmation.');dialog.close();dialog.remove();}),button('Request return',async()=>{await api('handover',{bookId:book.id,kind:'Return'});message('Return requested. Bring the book to staff to complete the return.');dialog.close();dialog.remove();}));
 if(location?.floor){const map=node('div',undefined,'shelf-map');for(const [label,value] of [['Floor',location.floor],['Aisle',location.aisle],['Shelf',location.shelf]])map.append(card(label,value));wrap.append(map);}
 wrap.append(button('Track my reading',()=>{dialog.close();dialog.remove();progressForm(book);}),button('Close',()=>{dialog.close();dialog.remove();}));dialog.append(wrap);document.body.append(dialog);dialog.showModal();
}
function topicForm(book){dialogForm('Subject & reading level',[{name:'subject',label:'Subject',max:60},{name:'level',label:'Reading level',options:[[1,'Beginner'],[2,'Intermediate'],[3,'Advanced']]}],async d=>{await api('book-topic',{bookId:book.id,subject:d.subject,level:Number(d.level)});await loadBooks();});}
function progressForm(book,existing={}){dialogForm('Reading progress · '+book.title,[{name:'page',label:'Current page',type:'number',min:0,value:existing.page||0},{name:'total',label:'Total pages',type:'number',min:1,value:existing.total||300},{name:'finish',label:'Target finish date',type:'date',required:false,value:existing.finish||''}],async d=>{await api('progress',{bookId:book.id,page:Number(d.page),total:Number(d.total),finish:d.finish});if(view==='dashboard')await loadDashboard();});}
async function loadDashboard(){
 const h=await api('hub'),circ=await api('circulation'),active=h.loans.filter(l=>!l.returned_at&&!l.lost_at),overdue=active.filter(l=>Date.parse(l.due_at)<Date.now()),complete=h.reading.filter(r=>r.page===r.total);
 $('stats').replaceChildren(...[[active.length,'Books on your desk'],[overdue.length,'Overdue loans'],[h.saved.length,'Saved for later'],[complete.length,'Books completed']].map(([n,t])=>card(String(n),t)));
 const updates=[];for(const l of active){const days=Math.ceil((Date.parse(l.due_at)-Date.now())/86400000);if(days<=3)updates.push(card(days<0?'Return reminder':'Due soon',`${l.title} · ${days<0?'overdue':days+' days remaining'}`));}
 if(circ.outstanding)updates.push(card('Fines to settle',`${money(circ.outstanding,circ.currency)} outstanding · ${circ.outstanding>=circ.blockAt?'borrowing is paused until you settle at the library desk':'see My loans for details'}`));
 for(const hold of h.holds){const by=hold.ready_at?new Date(Date.parse(hold.ready_at)+circ.pickupDays*86400000):null;const c=card(by?'Ready for you':'Waiting list',by?`${hold.title} · collect by ${by.toLocaleString(undefined,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})} or your place passes to the next reader`:`${hold.title} · position ${hold.position}`);c.append(button('Cancel reservation',async()=>{await api('hold',{bookId:hold.book_id,remove:true});await loadDashboard();}));updates.push(c);}
 $('notifications').replaceChildren(...(updates.length?updates:[node('p','You’re all caught up. Your due-date reminders and reservation updates appear here.','empty')]));
 const journey=[];for(const b of h.books.filter(b=>h.reading.some(r=>r.book_id===b.id)||active.some(l=>l.book_id===b.id))){const r=h.reading.find(r=>r.book_id===b.id),c=card(b.title,r?`${r.page} / ${r.total} pages${r.finish?' · Target '+r.finish:''}`:'Ready for chapter one?');if(r){const bar=node('progress');bar.max=r.total;bar.value=r.page;bar.setAttribute('aria-label','Reading progress for '+b.title);c.append(bar);}c.append(button('Update progress',()=>progressForm(b,r)));journey.push(c);}
 $('journey').replaceChildren(...(journey.length?journey:[node('p','Borrow a book or open Book details to begin tracking your reading.','empty')]));
 const subjects={};for(const r of complete){const subject=h.books.find(b=>b.id===r.book_id)?.subject||'Unclassified';subjects[subject]=(subjects[subject]||0)+1;}const favourite=Object.entries(subjects).sort((a,b)=>b[1]-a[1])[0];const now=new Date(),monthly=h.loans.filter(l=>{const date=new Date(l.borrowed_at);return date.getMonth()===now.getMonth()&&date.getFullYear()===now.getFullYear();}).length;$('insights').replaceChildren(card('Favourite subject',favourite?`${favourite[0]} · ${favourite[1]} completed`:'Finish a book to discover your favourite subject.'),card('This month',`${monthly} books borrowed`),card('Your collection history',`${new Set(h.loans.map(l=>l.book_id)).size} different books borrowed`));
 const authors=new Set(complete.map(r=>h.books.find(b=>b.id===r.book_id)?.author));$('challenges').replaceChildren(card(complete.length>=1?'✓ First chapter champion':'First chapter champion',`${Math.min(complete.length,1)} / 1 book completed`),card(complete.length>=3?'✓ Three-book explorer':'Three-book explorer',`${Math.min(complete.length,3)} / 3 books completed`),card(authors.size>=3?'✓ New voices':'New voices',`${Math.min(authors.size,3)} / 3 authors completed`));
}
submit('recommend-form',async()=>{const h=await api('hub'),words=$('goal').value.toLowerCase().split(/\W+/).filter(w=>w.length>2&&!['want','learn','about','the','and'].includes(w));const ranked=h.books.map(b=>({b,score:words.reduce((n,w)=>n+(b.title+' '+b.author+' '+(b.subject||'')).toLowerCase().includes(w),0)})).filter(x=>x.score).sort((a,b)=>(a.b.level||3)-(b.b.level||3)||b.score-a.score);$('recommendations').replaceChildren(...(ranked.length?ranked.map(({b},i)=>{const c=card(`${i+1}. ${b.title}`,`${b.author} · ${['','Beginner','Intermediate','Advanced'][b.level]||'Level pending'} · Matches your study keywords`);c.append(button('View book',()=>bookDetails(b,b)));return c;}):[node('p','No matching books yet. Try a broader subject or suggest a purchase in Community.','empty')]));});
submit('request-form',async f=>{await api('request',dataFrom(f));f.reset();await loadCommunity();message('Your purchase suggestion is open for votes.');});
submit('group-form',async f=>{await api('group',dataFrom(f));f.reset();await loadCommunity();});
async function loadCommunity(){const h=await api('hub');$('requests').replaceChildren(...h.requests.map(r=>{const c=card(r.title,`${r.author} · ${r.votes} votes`);c.append(button(r.voted?'Remove my vote':'Vote for this book',async()=>{await api('vote',{requestId:r.id});await loadCommunity();}));return c;}));
 $('groups').replaceChildren(...h.groups.map(g=>{const joined=h.members.includes(g.id),c=card(g.name,'Created by '+g.owner);if(!joined)c.append(button('Join group',async()=>{await api('join',{groupId:g.id});await loadCommunity();}));else{c.append(node('span','You’re a member','returned'),button('Add a book & note',()=>dialogForm('Add to '+g.name,[{name:'bookId',label:'Book',options:h.books.map(b=>[b.id,b.title])},{name:'note',label:'Reading note',type:'textarea',max:500}],async d=>{await api('group-book',{groupId:g.id,bookId:Number(d.bookId),note:d.note});await loadCommunity();})));for(const entry of h.entries.filter(e=>e.group_id===g.id))c.append(card(entry.title,entry.name+': '+entry.note));}return c;}));}
submit('issue-form',async f=>{const d=dataFrom(f);await api('issue',{...d,bookId:Number(d.bookId)});f.reset();await loadIssues();message('Report submitted. Follow the response below.');});
async function loadIssues(){const h=await api('hub');$('issue-book').replaceChildren(...h.books.map(b=>{const o=node('option',b.title);o.value=b.id;return o;}));$('issues').replaceChildren(...h.issues.map(i=>{const c=card(`${i.title} · ${i.kind}`,`${i.status} · ${i.detail}`);if(i.response)c.append(node('p','Staff response: '+i.response));if(['admin','librarian'].includes(me.role))c.append(button('Respond',()=>dialogForm('Update report',[{name:'status',label:'Status',options:['Open','In progress','Resolved'].map(x=>[x,x]),value:i.status},{name:'response',label:'Response',type:'textarea',max:500,value:i.response}],async d=>{await api('resolve',{issueId:i.id,...d});await loadIssues();})));
 if(i.outcome)c.append(node('p',i.outcome==='lost'?'Outcome: loan recorded as lost.':'Outcome: damage charge added.'));
 else if(me.role==='librarian'&&i.loan_id){
  if(i.kind==='Lost')c.append(button('Confirm lost',()=>dialogForm('Confirm lost book',[{name:'charge',label:'Replacement charge (0 for none)',type:'number',min:0,step:'0.01',value:0}],async d=>{await api('issue-outcome',{issueId:i.id,outcome:'lost',charge:Number(d.charge)});await loadIssues();})));
  else c.append(button('Charge for damage',()=>dialogForm('Damage charge',[{name:'charge',label:'Charge amount',type:'number',min:0.01,step:'0.01'}],async d=>{await api('issue-outcome',{issueId:i.id,outcome:'damage',charge:Number(d.charge)});await loadIssues();})));
 }
 return c;}));}
