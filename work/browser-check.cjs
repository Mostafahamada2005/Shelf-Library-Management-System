const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {chromium}=require('D:/Codex/tools/golden-fab-browser-checks/node_modules/playwright');
const {createApp}=require('../app/server.cjs');
(async()=>{
  const origin='http://localhost:3102';
  const app=await createApp({port:3102,dataDir:path.resolve('work/ui-data',randomBytes(8).toString('hex'))});
  await new Promise(resolve=>app.server.listen(3102,'127.0.0.1',resolve));
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  fs.mkdirSync('submission/screenshots',{recursive:true});
  async function signIn(role){
    const a=app.accounts.find(a=>a.role===role);
    await page.locator('#login-form [name=username]').fill(a.username);
    await page.locator('#login-form [name=password]').fill(a.password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await page.locator('#catalogue-view').waitFor({state:'visible'});
    await page.locator('.book-row').first().waitFor();
  }
  try{
    await page.goto(origin);await page.screenshot({path:'submission/screenshots/01-sign-in.png',fullPage:true});
    await signIn('student');await page.screenshot({path:'submission/screenshots/02-student-catalogue.png',fullPage:true});
    await page.locator('.book-row').filter({has:page.getByRole('heading',{name:'Clean Code',exact:true})}).getByRole('button',{name:'Borrow',exact:true}).click();
    await page.getByText('Book borrowed. Find its due date in My loans.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'My loans',exact:true}).click();
    await page.locator('.loan-row').waitFor();await page.screenshot({path:'submission/screenshots/03-student-loans.png',fullPage:true});
    await page.getByRole('button',{name:'Return book',exact:true}).click();await page.locator('.loan-row .returned').waitFor();
    await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.locator('#login-view').waitFor({state:'visible'});
    await signIn('librarian');
    await page.getByRole('button',{name:'Add a book',exact:true}).click();
    await page.locator('#book-form [name=title]').fill('<img src=x onerror="window.pwned=1">');
    await page.locator('#book-form [name=author]').fill('Security verification');
    await page.getByRole('button',{name:'Save book',exact:true}).click();await page.locator('#book-dialog').waitFor({state:'hidden'});
    await page.getByRole('heading',{name:'<img src=x onerror="window.pwned=1">',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.pwned),undefined);assert.equal(await page.locator('#books img').count(),0);
    await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.locator('#login-view').waitFor({state:'visible'});
    await signIn('admin');await page.getByRole('button',{name:'Accounts',exact:true}).click();await page.locator('.user-row').first().waitFor();
    await page.screenshot({path:'submission/screenshots/04-admin-accounts.png',fullPage:true});
    await page.getByRole('button',{name:'Activity log',exact:true}).click();await page.locator('#audit td').first().waitFor();
    await page.screenshot({path:'submission/screenshots/05-audit-log.png',fullPage:true});
    await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.locator('#login-view').waitFor({state:'visible'});
    await page.setViewportSize({width:390,height:844});await signIn('student');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    await page.screenshot({path:'submission/screenshots/06-mobile-catalogue.png',fullPage:true});
    assert.deepEqual(errors,[]);
    fs.writeFileSync('work/browser-test-results.json',JSON.stringify({passed:true,checks:['student sign-in','borrow and return through UI','librarian add book','stored XSS rendered as text','admin accounts','audit log','mobile without horizontal overflow','no browser JavaScript errors'],browser:await browser.version(),viewport:[1440,1000],mobile:[390,844]},null,2));
    console.log('8 browser workflow checks passed; screenshots saved.');
  }finally{await browser.close();await app.close();}
})().catch(error=>{console.error(error);process.exit(1)});
