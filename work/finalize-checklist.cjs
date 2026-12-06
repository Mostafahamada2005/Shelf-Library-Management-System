const fs=require('node:fs');
function replace(file,before,after){let content=fs.readFileSync(file,'utf8');if(!content.includes(before)){if(content.includes(after))return;throw new Error('Expected source missing: '+before);}fs.writeFileSync(file,content.replaceAll(before,after));}
replace('work/build-report.cjs','.paper[data-page="7"] td,.paper[data-page="7"] th','.risk-register td,.risk-register th');
replace('work/build-report.cjs',"class=\"paper ${i===0?'cover':''}\"","class=\"paper ${i===0?'cover':''} ${pg.title==='3. Risk register & priorities'?'risk-register':''}\"");
const {pages,screenshotChecklist,functionalDetails,owasp2025,owasp2021,topFive,threats}=require('./report-content.cjs');
if(functionalDetails.length!==15 || owasp2025.length!==10 || owasp2021.length!==10 || screenshotChecklist.length!==10)throw new Error('Incomplete checklist data');
const topScores=topFive.map(id=>{const t=threats.find(t=>t.id===id);return t.L*t.I;});
const highestScores=threats.map(t=>t.L*t.I).sort((a,b)=>b-a).slice(0,5);
if(JSON.stringify(topScores)!==JSON.stringify(highestScores))throw new Error('Top five do not follow risk scores.');
const checklist=`# Instructor screenshot checklist\n\nChecked against the actual application and the updated ${pages.length}-page report.\n\n| Item | Location in report | Evidence / status |\n|---|---|---|\n${screenshotChecklist.map(r=>'| '+r.join(' | ')+' |').join('\n')}\n\nAll technical items are included. The cover has an explicit Group name field, awaiting your official group name alongside the other cover details.\n\nOWASP Top 10:2025 and Top 10:2021 have separate diagrams and full category tables. The 2021 SSRF category is explicitly reviewed as not currently applicable because this app has no outbound URL-fetch feature.\n`;
fs.writeFileSync('submission/Checklist_Coverage.md',checklist);
fs.writeFileSync('work/checklist-content-validation.json',JSON.stringify({passed:true,reportPages:pages.length,screenshotItems:10,functionalRequirements:15,owasp2025:10,owasp2021:10,topFiveScores:topScores,groupNameStatus:'explicit field; official name awaiting user'},null,2));
fs.writeFileSync('work/word-verification.json',JSON.stringify({openedSuccessfully:false,reason:'Updated report requires a new Word verification'},null,2));
console.log('Checklist source validation passed. '+pages.length+' pages; 15 detailed functional requirements; 10 items; both OWASP editions complete.');
