// Brings Shelf_STRIDE_2016.tm7 (Microsoft Threat Modeling Tool 2016 format) up to Shelf 3.1:
// relabels the shapes for phone mode, import, reviews, notices and account disable/reset,
// adds threat entries for T13–T17 on existing data flows, and updates the model description.
// Usage (project root): node work/update-stride-tm7.cjs [input.tm7] [output.tm7]
// With no arguments it updates Shelf_STRIDE_2016.tm7 in place. Threat IDs continue after the
// highest existing ID, and shape names inside generated threat text are renamed to match.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const file=path.resolve(process.argv[2]||path.join(__dirname,'..','Shelf_STRIDE_2016.tm7'));
const outFile=path.resolve(process.argv[3]||file);
const raw=fs.readFileSync(file);const bom=raw[0]===0xef&&raw[1]===0xbb&&raw[2]===0xbf;
let c=raw.toString('utf8').replace(/^﻿/,'');
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function swap(from,to){const n=c.split(from).length-1;if(n!==1)throw new Error(`expected one "${from}", found ${n}`);c=c.replace(from,to);}

// 1. Shape and boundary labels.
// The tool writes the Value attributes in either order, so match the Name property by pattern.
const reEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const nameRe=v=>new RegExp(`(<b:DisplayName>Name</b:DisplayName><b:Name/><b:Value [^>]*>)${reEsc(v)}(</b:Value>)`,'g');
const hasName=v=>nameRe(v).test(c);
function rename(a,b){const n=(c.match(nameRe(a))||[]).length;if(n!==1)throw new Error(`expected one shape named "${a}", found ${n}`);c=c.replace(nameRe(a),`$1${b}$2`);}
const labels=[
  ['TB1 Browser to Shelf server','TB1 Browser or phone to Shelf server (LAN opt-in)'],
  ['E1 Student browser','E1 Student browser or phone'],
  ['E2 Librarian browser','E2 Librarian browser or phone'],
  ['P1 Identity and HTTP','P1 Identity, HTTP and Host/Origin'],
  ['P2 Catalogue','P2 Catalogue, import and reviews'],
  ['P3 Circulation','P3 Circulation and notices'],
  ['P4 Administration','P4 Administration, disable and reset'],
  ['D1 Accounts and sessions','D1 Accounts, sessions and status'],
  ['D2 Books and loans','D2 Books, loans, reviews and notices'],
];
if(hasName('P2 Catalogue, import and reviews')){console.log('Already updated for Shelf 3.1; nothing to do.');process.exit(0);}
for(const [a,b] of labels)rename(a,b);
// The tool writes shape names into the text of the threats it generates; rename those too.
{const start=c.indexOf('<ThreatInstances'),end=c.indexOf('</ThreatInstances>');let part=c.slice(start,end),renamed=0;
  for(const [a,b] of labels)part=part.replace(new RegExp(reEsc(a)+'(?![\\w,])','g'),()=>{renamed++;return b;});
  c=c.slice(0,start)+part+c.slice(end);console.log(`Renamed ${renamed} shape names inside existing threat text.`);}

// 2. Threat entries T13–T17, attached to existing flows.
const surface='6ec6458b-69e6-4120-bd19-480f52e106c9';
const G={E1:'ec198360-4c82-42d4-b3cf-a8426816e1e0',P1:'9a59677b-2078-4a58-a641-dac338e10a87',P2:'4ee4fb9c-c895-4aa2-b3f3-46e791f67fdc',P4:'1372ba7d-fe99-4267-993a-31417908d928',D1:'41bbcd5d-7fc7-479a-a189-35ca06002f8a',D2:'e985046d-3340-48ac-b669-0689096dd6f8'};
const F={resp:['65d690d7-47ee-4f3a-847e-7d0e107a28f8','F1 E1 HTTP response'],req:['86ee0d2b-18f9-4779-8594-ed79f1030c90','F1 E1 HTTP request'],catReq:['c289c6cc-5893-472f-905e-7df21f15194b','F3 Catalogue request'],catQuery:['d061f546-03c9-4aa1-91f7-10b543c4ec81','F6 Catalogue query'],role:['67e81190-f530-46bc-8015-8e4613ad9217','F9 Role update'],catRes:['dccc6e92-56bb-47f7-ba4d-d254184cf669','F3 Catalogue result']};
const threats=[
  {id:8,type:'I26',cat:'Information Disclosure',prio:'High',flow:F.resp,src:G.P1,tgt:G.E1,title:'T13 Phone-mode network exposure (L3 x I4 = 12)',
   desc:'In phone mode the server listens on the local network over plain HTTP. Another device on the same Wi-Fi could reach the sign-in page or observe traffic, and a forged Host or Origin could target state changes.',
   ctl:'Phone mode is opt-in (--lan). Only a private IPv4 address is used. The Host/Origin allowlist accepts only localhost and that address. Cookies are HttpOnly and SameSite=Strict; writes need CSRF tokens. HTTPS remains deployment work (RISK-11, Control 9).'},
  {id:9,type:'T7',cat:'Tampering',prio:'Medium',flow:F.catReq,src:G.P1,tgt:G.P2,title:'T14 Malicious or altered QR code (L3 x I2 = 6)',
   desc:'A printed or on-screen QR code is replaced with one that holds a phishing link, script text or an oversized value, hoping the scanner opens it or passes it to the server.',
   ctl:'The scanner accepts only a 48-hex card token, a numeric book ID, or a link carrying ?book or ?card. It never navigates to a scanned address. Photos are decoded in the browser with a 15 MB limit (VULN-09, Control 10).'},
  {id:10,type:'T7',cat:'Tampering',prio:'Medium',flow:F.catQuery,src:G.P2,tgt:G.D2,title:'T15 Book import and export abuse (L2 x I4 = 8)',
   desc:'A crafted CSV import corrupts the catalogue or half-applies, or an exported value starting with = + - @ runs as a formula when opened in a spreadsheet.',
   ctl:'Import and export are staff-only. Every row is validated and the whole import runs in one transaction that rolls back on the first bad row. Import bodies are capped at 256 KiB. Exported cells that could run as formulas are neutralized (VULN-07, VULN-10, Control 12).'},
  {id:11,type:'S7.1',cat:'Spoofing',prio:'High',flow:F.role,src:G.P4,tgt:G.D1,title:'T16 Disabled account or password reset misuse (L3 x I4 = 12)',
   desc:'A disabled user keeps using an existing session, sign-in reveals that an account is disabled, or a reset is used to take over an account.',
   ctl:'Only administrators can disable accounts or reset passwords, and not their own. Disabling revokes all sessions and cancels reservations. Sign-in shows the disabled message only after a correct password, so it does not reveal which usernames exist. The admin chooses a temporary password of 12+ characters. Every action is audited (VULN-08, Control 11).'},
  {id:12,type:'I26',cat:'Information Disclosure',prio:'Medium',flow:F.catRes,src:G.P2,tgt:G.P1,title:'T17 Notification and review privacy (L3 x I3 = 9)',
   desc:'A reader reads or marks another reader\'s notifications by changing an ID, or deletes or edits someone else\'s review.',
   ctl:'Notification and review routes check ownership on the server. Readers can review only books they borrowed and delete only their own reviews. Staff can remove any review and the author is notified (Control 13).'},
];
const entry=t=>`<a:KeyValueOfstringThreatpc_P0_PhOB><a:Key>${t.type}${t.src}${t.flow[0]}${t.tgt}</a:Key><a:Value xmlns:b="http://schemas.datacontract.org/2004/07/ThreatModeling.KnowledgeBase"><b:ChangedBy>Shelf</b:ChangedBy><b:DrawingSurfaceGuid>${surface}</b:DrawingSurfaceGuid><b:FlowGuid>${t.flow[0]}</b:FlowGuid><b:Id>${t.id}</b:Id><b:InteractionKey>${t.src}:${t.flow[0]}:${t.tgt}</b:InteractionKey><b:InteractionString i:nil="true"/><b:ModifiedAt>2026-12-06T00:00:00Z</b:ModifiedAt><b:Priority>${t.prio}</b:Priority><b:Properties>`+
  [['Title',t.title],['UserThreatCategory',t.cat],['UserThreatShortDescription',t.desc],['UserThreatDescription',t.desc],['StateInformation',t.ctl],['InteractionString',t.flow[1]],['Priority',t.prio]].map(([k,v])=>`<a:KeyValueOfstringstring><a:Key>${k}</a:Key><a:Value>${esc(v)}</a:Value></a:KeyValueOfstringstring>`).join('')+
  `</b:Properties><b:SourceGuid>${t.src}</b:SourceGuid><b:State>AutoGenerated</b:State><b:StateInformation i:nil="true"/><b:TargetGuid>${t.tgt}</b:TargetGuid><b:Title i:nil="true"/><b:TypeId>${t.type}</b:TypeId><b:Upgraded>false</b:Upgraded><b:UserThreatCategory i:nil="true"/><b:UserThreatDescription i:nil="true"/><b:UserThreatShortDescription i:nil="true"/><b:Wide>false</b:Wide></a:Value></a:KeyValueOfstringThreatpc_P0_PhOB>`;
const maxId=Math.max(0,...[...c.slice(c.indexOf('<ThreatInstances')).matchAll(/<b:Id>(\d+)<\/b:Id>/g)].map(m=>Number(m[1])));
threats.forEach((t,i)=>{t.id=maxId+1+i;});
// A threat key is type + source + flow + target. If the tool already generated that type on the
// flow, use the next free type ID of the same STRIDE category.
const sameCategory={'Information Disclosure':['I26','I23','I6'],Tampering:['T7','T18','T1'],Spoofing:['S7.1','S2','S1','S3']};
for(const t of threats){const free=[t.type,...sameCategory[t.cat]].find(type=>!c.includes(`<a:Key>${type}${t.src}${t.flow[0]}${t.tgt}</a:Key>`));
  if(!free)throw new Error('no free threat type for '+t.title);t.type=free;}
swap('</ThreatInstances>',threats.map(entry).join('')+'</ThreatInstances>');

// 3. Model description.
swap(/<Assumptions>[^<]*<\/Assumptions>/.exec(c)[0],`<Assumptions>${esc('Browser and phone requests are untrusted. By default HTTP is loopback only; phone mode (--lan) is an opt-in, plain-HTTP boundary on a private network, limited by the Host/Origin allowlist. Scanned QR codes and imported CSV files are untrusted input. TB2 marks the file access boundary and TB3 the privileged backup path. Network HTTPS and storage encryption are deployment controls.')}</Assumptions>`);
swap(/<ExternalDependencies>[^<]*<\/ExternalDependencies>/.exec(c)[0],`<ExternalDependencies>${esc('Node.js 24 (node:sqlite), qrcode 1.5.4, jsqr 1.4.0, browser camera API, operating system file permissions.')}</ExternalDependencies>`);
swap(/<HighLevelSystemDescription>[^<]*<\/HighLevelSystemDescription>/.exec(c)[0],`<HighLevelSystemDescription>${esc('Shelf 3.1: local Node.js library application with SQLite storage. P1-P5 run in one process. D1-D3 share one database file. P6 is a local backup command. Shelf 3.1 adds a 72-title book database with staff CSV import/export, book QR codes and an in-app scanner, optional phone access on the local network, reviews, notifications, and administrator account disable and password reset. Threats T13-T17 cover these features.')}</HighLevelSystemDescription>`);
swap('<ThreatModelName>Shelf Library - STRIDE</ThreatModelName>','<ThreatModelName>Shelf Library 3.1 - STRIDE</ThreatModelName>');

fs.writeFileSync(outFile,(bom?'﻿':'')+c,'utf8');
console.log(`Wrote ${outFile}`);
console.log(`Updated ${labels.length} labels, added ${threats.length} threats as IDs ${threats[0].id}-${threats.at(-1).id} (now ${(c.match(/<a:KeyValueOfstringThreatpc_P0_PhOB>/g)||[]).length}), updated description.`);
