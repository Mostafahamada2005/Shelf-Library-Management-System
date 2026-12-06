const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {zip}=require('./zip.cjs');
const {pages}=require('./report-content.cjs');
function readText(file){const b=fs.readFileSync(file);return b[0]===255&&b[1]===254?b.subarray(2).toString('utf16le'):b.toString('utf8').replace(/^\uFEFF/,'');}
const security=readText('work/security-test-results.txt');
if(!/# pass 21\b/.test(security)||!/# fail 0\b/.test(security))throw new Error('Both security suites must pass: 21 checks, no failures.');
const browser=JSON.parse(readText('work/browser-test-results.json'));
if(!browser.passed)throw new Error('Browser checks did not pass.');
const layout=JSON.parse(readText('work/report-layout-check.json'));
if(layout.length!==pages.length||layout.some(p=>!p.fits||p.overflow))throw new Error('Report layout check failed.');
const pdf=fs.readFileSync('submission/Library_Security_Report.pdf');
if((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length!==pages.length)throw new Error('Unexpected PDF page count.');
let word='DOCX package contains editable text, tables, and embedded PNG diagrams.';
if(fs.existsSync('work/word-verification.json')){const result=JSON.parse(readText('work/word-verification.json'));if(!result.openedSuccessfully || result.sha256!==createHash('sha256').update(fs.readFileSync('submission/Library_Security_Report.docx')).digest('hex'))throw new Error('Current Word verification missing.');word=`DOCX opened successfully in Microsoft Word. Word page count: ${result.pages}.`;}
const code=['app/server.cjs','app/store.cjs','app/backup.cjs','app/public/index.html','app/public/client.js','app/public/style.css','app/test/security.test.cjs','app/test/review-security.test.cjs','app/package.json','app/Start Library.cmd'];
let launcher='Launcher verification: pending for the updated ZIP.';
if(fs.existsSync('work/launcher-check-results.json')){
  const check=JSON.parse(readText('work/launcher-check-results.json'));
  const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if(check.passed && check.launcherSha256===hash('app/Start Library.cmd') && check.serverSha256===hash('app/server.cjs'))launcher='Windows launcher verification: 3 passed (archive contents, incomplete extraction guard, extracted application startup).';
}
const verification=`Shelf library project — recorded verification\nDate: 13 October 2026 (Africa/Cairo)\nNode.js: v24.12.0\nBrowser: Chrome ${browser.browser}\n\nAutomated security checks: 16 passed, 0 failed.\nThe suite also checks concurrent password changes, idle and absolute session expiry, and backup restore consistency.\n\nBrowser checks: ${browser.checks.length} passed.\n${browser.checks.map(c=>'- '+c).join('\n')}\n\nPDF: 17 actual PDF pages; all 17 source pages pass bounds/overflow checks.\n${word}\nRisk model: 12 threats with verified Likelihood × Impact scores.\nRequirements: 12 security requirements linked to existing threat IDs.\nRubric: all nine checkpoint groups mapped in the report.\n\nLimits: focused verification of a local prototype, not an exhaustive penetration test.\nHTTPS proxy, storage encryption/ACLs, off-host log collection, and distributed-DoS defenses require deployment configuration.\nStudent cover details are pending user input.\n\nSource SHA-256 checksums\n${code.map(file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')+'  '+file).join('\n')}\n\nSecurity test output\n${security}`;
const currentVerification=verification
  .replace('Automated security checks: 16 passed, 0 failed.','Automated security checks: 21 passed, 0 failed (16 original and 5 review regressions).\nThe review checks pending writes after session revocation, logout and expiry; active-loan visibility; and malformed JSON recovery.\n'+launcher)
  .replace('PDF: 17 actual PDF pages; all 17 source pages pass bounds/overflow checks.',`PDF: ${pages.length} actual PDF pages; all ${pages.length} source pages pass bounds/overflow checks.`)
  .replace('Rubric: all nine checkpoint groups mapped in the report.','Rubric: all nine PDF groups and all ten screenshot items mapped. Fifteen detailed functional requirements and both OWASP editions have complete coverage. Group name has an explicit cover field; actual identity awaits user input.');
fs.writeFileSync('submission/Verification_Results.txt',currentVerification);
const entries=[];
function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  if(['data','backups','node_modules'].includes(item.name))continue;
  const file=path.join(dir,item.name);
  if(item.isDirectory())walk(file);
  else if(!file.endsWith('.zip')&&!item.name.startsWith('~$'))entries.push([file.replaceAll('\\','/'),fs.readFileSync(file)]);
}}
walk('app');
// An extracted copy may sit in submission. Include only current deliverables,
// never recurse into that older application/report or its generated credentials.
for(const file of ['Library_Security_Report.pdf','Library_Security_Report.docx','Library_Security_Report.html','Verification_Results.txt','Checklist_Coverage.md','Demo_Guide.md','Comparison_Review.md'])entries.push(['submission/'+file,fs.readFileSync('submission/'+file)]);
walk('submission/diagrams');walk('submission/screenshots');
for(const file of ['README.md','.gitignore','Security in SE.pdf','work/report-content.cjs','work/diagrams.cjs','work/checklist-additions.cjs','work/checklist-diagrams.cjs','work/build-report.cjs','work/zip.cjs','work/package-submission.cjs','work/browser-check.cjs','work/validate-checklist.cjs','work/finalize-checklist.cjs','work/verify-word.ps1','work/verify-launcher.cjs','work/security-test-results.txt','work/browser-test-results.json','work/report-layout-check.json','work/word-verification.json','work/launcher-check-results.json'])entries.push([file,fs.readFileSync(file)]);
if(new Set(entries.map(([name])=>name)).size!==entries.length)throw new Error('Duplicate archive paths.');
if(entries.some(([name])=>/\/(?:data|backups|node_modules|Library_Project_Submission)\//.test(name)||/\.(?:sqlite|sqlite-wal|sqlite-shm)$/.test(name)||name.endsWith('demo-accounts.txt')))throw new Error('Private runtime data or a nested extracted copy would enter the ZIP.');
zip(entries,'submission/Library_Project_Submission.zip');
fs.writeFileSync('work/package-manifest.json',JSON.stringify(entries.map(([name,data])=>({name,bytes:data.length})),null,2));
console.log(`Packaged ${entries.length} files. No runtime databases, backups, or generated account passwords included.`);
