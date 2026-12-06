const sources=[
  ['Assignment brief','Security in SE.pdf, pages 2–6. Provided course checklist.'],
  ['Microsoft: STRIDE threat categories','https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats'],
  ['OWASP: Risk Rating Methodology','https://community.owasp.org/OWASP_Risk_Rating_Methodology'],
  ['OWASP: Authorization Cheat Sheet','https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html'],
  ['OWASP: Password Storage Cheat Sheet','https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html'],
  ['OWASP: SQL Injection Prevention','https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html'],
  ['OWASP: Session Management','https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html'],
  ['OWASP: Cross Site Scripting Prevention','https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html'],
  ['OWASP: Cross-Site Request Forgery Prevention','https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html'],
  ['OWASP: Logging Cheat Sheet','https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html'],
  ['OWASP: Transport Layer Security','https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html'],
  ['Node.js: Crypto API','https://nodejs.org/docs/latest-v24.x/api/crypto.html']
];
const threats=[
  {id:'T01',name:'Account takeover',stride:'S',target:'P1; F1/F2; D1',asset:'A1/A2',weak:'Reused credentials, unrestricted password attempts, or weak password storage.',impact:'An attacker impersonates a student or staff member and acts with that account’s rights.',mit:'Salted scrypt, generic failures, IP/account throttling; staff MFA is a deployment improvement.',sr:'SR01/SR08',L:4,I:5,why:'Login is reachable; credential reuse is plausible; staff takeover can affect the entire library.'},
  {id:'T02',name:'Cross-user loan access (IDOR)',stride:'I/E',target:'P3; F4/F7; D2',asset:'A2/A4',weak:'A loan ID is accepted without checking its owner, or list queries ignore the current user.',impact:'A student sees another student’s reading history or returns their loan without permission.',mit:'Server-side owner checks on return and owner-scoped loan queries; librarian exception is explicit.',sr:'SR02',L:4,I:4,why:'IDs are easy to alter; loan records expose personal reading history and inventory state.'},
  {id:'T03',name:'SQL injection',stride:'T/I/E',target:'P1–P4; F2/F6/F7/F9; D1/D2',asset:'A1–A4',weak:'Request strings are concatenated into SQL or arbitrary SQL endpoints are exposed.',impact:'Account and loan data can be read, changed, or destroyed; application checks can be bypassed.',mit:'Prepared statements with bound values; fixed query shapes; no arbitrary SQL interface.',sr:'SR03',L:3,I:5,why:'Crafted inputs are feasible; successful injection can compromise multiple assets at once.'},
  {id:'T04',name:'Privilege escalation / role forgery',stride:'E/T',target:'P1/P4; F1/F5/F9; D1',asset:'A1/A2/A7',weak:'Submitted roles are trusted, RBAC is missing, or revoked authority is reused by a pending request.',impact:'A student gains administration rights, creates privileged users, or modifies staff access.',mit:'Server RBAC and role allowlist; revoke sessions; recheck the live session and role before each write.',sr:'SR02/SR04',L:4,I:5,why:'Requests can be edited directly; administrator powers permit persistent access changes.'},
  {id:'T05',name:'Stored cross-site scripting',stride:'T/S/I',target:'P2; F1/F3/F6; browser',asset:'A2/A3',weak:'Book titles or names are inserted into HTML without safe output handling.',impact:'Malicious markup runs in a reader’s browser and can act through their authenticated session.',mit:'Render dynamic strings with textContent; prohibit inline scripts with CSP; no rich HTML feature.',sr:'SR05',L:3,I:4,why:'Metadata reaches multiple browsers; ordinary students cannot edit it, reducing exposure.'},
  {id:'T06',name:'Cross-site request forgery',stride:'T',target:'P1/P3/P4; F1/F4/F5',asset:'A3/A4/A7',weak:'Cookie-authenticated write routes accept foreign origins or omit anti-CSRF checks.',impact:'An attacker induces a logged-in browser to borrow, return, or change a user’s role.',mit:'Exact Origin check, JSON-only writes, session CSRF token, SameSite=Strict cookies.',sr:'SR06',L:3,I:4,why:'Browsers attach cookies automatically; staff write actions can have substantial effects.'},
  {id:'T07',name:'Repudiation / audit alteration',stride:'R/T',target:'P5; F8/F10/F11; D3',asset:'A5',weak:'Important actions are unrecorded, actor IDs are client-supplied, or logs can be modified.',impact:'Borrowing or role changes are disputed and investigations cannot establish what happened.',mit:'Server-derived actor, UTC timestamps, action/target/outcome records, append-only SQL triggers.',sr:'SR07',L:3,I:3,why:'Disputes and misuse are plausible; missing evidence mainly affects accountability.'},
  {id:'T08',name:'Resource exhaustion / DoS',stride:'D',target:'P1–P5; F1; entire service',asset:'A6',weak:'Unbounded requests, expensive simultaneous password hashes, large bodies, or unlimited results.',impact:'Legitimate users cannot sign in, browse, borrow, or return books.',mit:'Rate/body/query bounds, hash-concurrency cap and timeouts; edge DoS controls for deployment.',sr:'SR08',L:4,I:4,why:'Flooding requires little privilege; the single-process service is a shared point of failure.'},
  {id:'T09',name:'Database or backup disclosure',stride:'I',target:'D1–D4; P6; F13/F14',asset:'A1/A2/A4/A8',weak:'SQLite files or generated credential files are public, readable by unrelated users, or unencrypted.',impact:'A bulk copy reveals identities, reading history, password hashes, and demo credentials.',mit:'Static-file allowlist; private file locations; change demo passwords; OS ACLs and encrypted storage.',sr:'SR09',L:3,I:5,why:'Misconfigured file access or lost media is plausible; bulk disclosure affects all accounts.'},
  {id:'T10',name:'Traffic interception / modification',stride:'I/T/S',target:'F1 at TB1',asset:'A1/A2/A4',weak:'The local HTTP configuration is exposed on a network without a trusted HTTPS proxy.',impact:'Credentials or sessions are intercepted and responses or actions may be altered.',mit:'Loopback-only prototype; require HTTPS proxy, Secure cookies and HSTS before network use.',sr:'SR10',L:3,I:4,why:'Relevant to network deployment; a network observer could compromise an active user session.'},
  {id:'T11',name:'Inventory race / duplicate loan',stride:'T',target:'P3; F4/F7; D2',asset:'A3/A4',weak:'Availability checks and loan creation are separate non-atomic operations.',impact:'Two users borrow the final copy, or a student records duplicate active loans.',mit:'BEGIN IMMEDIATE transaction, unique active-loan index, copy and active-loan checks.',sr:'SR11',L:3,I:3,why:'Concurrent borrowing is normal usage; incorrect stock damages circulation integrity.'},
  {id:'T12',name:'Session theft / fixation / replay',stride:'S/E',target:'P1; F1/F2; D1',asset:'A1/A2/A7',weak:'Predictable tokens, persistent client-accessible tokens, stale sessions, or no revocation.',impact:'A captured or old token impersonates its user after logout, password change, or role change.',mit:'Random 256-bit tokens, hashed token storage, HttpOnly cookie, expiry and server-side revocation.',sr:'SR12',L:3,I:5,why:'Session compromise needs an additional exposure; a staff token can still confer powerful rights.'},
  {id:'T13',name:'Phone-mode network exposure',stride:'S/T/I',target:'F1 at TB1 (Wi‑Fi); P1',asset:'A1/A6',weak:'The optional LAN listener accepts any Host/Origin, or serves plain HTTP on an untrusted network.',impact:'Cross-origin writes through the second address, or credentials/cookies observed on the Wi‑Fi.',mit:'Opt-in phone mode; private IPv4 only; exactly two origins; per-request Origin = serving origin; 421 for other hosts; HTTPS for real deployment.',sr:'SR13',L:3,I:4,why:'Needs the optional mode and a local-network attacker; a captured staff session would be serious.'},
  {id:'T14',name:'Malicious QR / scanned input',stride:'S/T',target:'Browser scanner; P2/P3; F3/F4',asset:'A3/A4',weak:'The scanner follows scanned URLs, or trusts scanned IDs/tokens without server checks.',impact:'A swapped QR sticker phishes users, or opens unintended records or actions.',mit:'Only book IDs/card tokens are extracted; no navigation to scanned URLs; server revalidates IDs, roles and withdrawn status.',sr:'SR14',L:3,I:2,why:'Stickers are easy to replace, but the app never follows foreign links and gains no extra authority.'},
  {id:'T15',name:'Catalogue import / export abuse',stride:'T',target:'P2; F3/F6; D2; staff spreadsheet',asset:'A3',weak:'Partial or unvalidated bulk writes; exported text interpreted as spreadsheet formulas.',impact:'A corrupted catalogue, or code-like formulas executing on a librarian’s computer.',mit:'Librarian-only; 500 rows / 256 KiB; one transaction with row-level validation; formula-prefix escaping on export.',sr:'SR15',L:2,I:4,why:'Requires a librarian action or malicious book text; corrupt bulk data affects every reader.'},
  {id:'T16',name:'Disabled or reset account misuse',stride:'S/E/I',target:'P1/P4; F5/F9; D1',asset:'A1/A2/A7',weak:'Disabling leaves sessions active, the disabled message reveals usernames, or admins can lock themselves out.',impact:'A removed user keeps access, or attackers learn which accounts exist.',mit:'Session query requires disabled=0; sessions/holds/handovers revoked; message only after correct password; no self-disable/reset; audited.',sr:'SR16',L:3,I:4,why:'Account removal is a routine staff action; mistakes would leave access in place.'},
  {id:'T17',name:'Notification / review privacy and abuse',stride:'I/T',target:'P2/P3; F3/F4; D2',asset:'A4',weak:'Notices or reviews are fetched or changed by ID without owner checks; reviews from non-readers.',impact:'Disclosure of another reader’s loans and fines, or fake or abusive reviews.',mit:'Owner-scoped notification queries and updates; reviews only after borrowing; one per reader; staff moderation; textContent rendering.',sr:'SR17',L:3,I:3,why:'IDs are easy to change; notices reveal reading history, but each record is small in scope.'}
];
const requirements=[
  ['SR01','T01; FR01','Passwords shall be stored with unique salts and scrypt (N=32768, r=8, p=3). Login failures shall not reveal whether a username exists.','Implemented. Inspect stored hash format; wrong known and unknown usernames receive the same error. [R5]'],
  ['SR02','T02/T04; FR03–FR06','Each protected endpoint shall authenticate the session and enforce its allowed roles. Students shall list and return only their own loans.','Implemented. Anonymous access returns 401; forbidden role and cross-owner writes return 403. [R4]'],
  ['SR03','T03; FR01–FR06','All SQL values derived from HTTP input shall use bound parameters. Query structure shall be fixed by the server.','Implemented. Injection text remains a search value; user tables are unchanged. [R6]'],
  ['SR04','T04; FR05','Only an admin may assign student/librarian/admin to another account. Revoke affected sessions and recheck live authority before committing writes.','Implemented. Forged roles fail; self-role change is 409. Revoked sessions cannot finish pending privileged writes.'],
  ['SR05','T05; FR02/FR04','Dynamic browser content shall be rendered as text, without interpreting user data as HTML. CSP shall restrict scripts to the application origin.','Implemented. Browser displays a stored image/onerror payload literally; no script executes. [R8]'],
  ['SR06','T06; all writes','All state-changing HTTP requests shall require the configured Origin and JSON. Authenticated writes shall require the session’s CSRF token.','Implemented. Missing token and foreign Origin return 403 with no requested state change. [R9]'],
  ['SR07','T07; FR06','Security-relevant actions shall record server-derived actor ID, UTC time, event, target, and outcome. Ordinary SQL updates/deletes of audit rows shall fail.','Implemented. Borrowing/return/role actions are logged; audit triggers reject update/delete. Stronger off-host retention is proposed. [R10]'],
  ['SR08','T01/T08; FR01–FR06','Limit each IP to 300 requests/minute and 10 login attempts/minute; each account to 5 login attempts/minute. JSON bodies shall not exceed 8 KiB (256 KiB for librarian catalogue import); simultaneous password operations shall not exceed two.','Implemented. Rate-limit response is 429 with Retry-After; oversized JSON is 413. Node request/header timeouts are 10 seconds; lists are capped (most at 100; catalogue 1000).'],
  ['SR09','T09; FR07','Data, backup, and generated-account files shall never be web-served. Deployment shall restrict OS access and encrypt database volumes and off-device backups.','Static allowlist and private relative paths implemented. OS ACLs/encryption and disposal of the demo password file require operator configuration. A data-file URL returns 404.'],
  ['SR10','T10/T13; FR01–FR06','Network deployment shall use a trusted HTTPS proxy, Secure cookies, and HSTS, while the Node service remains on loopback.','Loopback binding is the default; phone mode is an explicit opt-in (SR13). Secure-cookie/HSTS mode configurable. Actual TLS deployment is not part of the local demo. [R11]'],
  ['SR11','T11; FR03/FR04','Availability checks and loan creation shall execute atomically. Duplicate active loans and reducing copies below active loans shall be rejected.','Implemented. Two requests for the final copy yield one success and one 409; duplicate, fourth-loan, and invalid-copy-count requests fail.'],
  ['SR12','T12; FR01/FR05','Sessions shall use new random 32-byte tokens, store only token digests, expire after 30 minutes idle or 8 hours absolute, and revoke after logout/password or role change.','Implemented. Cookie is HttpOnly/SameSite=Strict; database token differs from browser token; logout, idle expiry and privilege/password changes invalidate sessions. [R7]'],
  ['SR13','T13; FR10','Phone mode shall be off by default, use only a private IPv4 address, accept exactly localhost and that address, and require each write’s Origin to equal the address that served it.','Implemented. Test: login on both origins; crossed Origin 403; foreign Host 421; QR links carry the LAN origin. Wi‑Fi traffic is plain HTTP (accepted demo risk).'],
  ['SR14','T14; FR10','Scanned or typed codes shall be parsed to a book ID or card token only. The app shall never navigate to a scanned URL; the server shall revalidate every identifier.','Implemented. parseScan() allowlist; image ≤ 15 MB, typed ≤ 500 chars; card lookup staff-only; withdrawn books refused. QR decode test passes.'],
  ['SR15','T15; FR08','Catalogue create/edit/import/withdraw shall be librarian-only. An import shall validate every row and commit all or nothing. CSV exports shall neutralize formula prefixes.','Implemented. Row-level “Row N” errors leave the catalogue unchanged; 501 rows rejected; students/admins 403; = + - @ cells escaped.'],
  ['SR16','T16; FR12','Only an admin may disable, enable or reset another account. Disabling shall end sessions at once; a disabled notice shall appear only after a correct password.','Implemented. Self-action 409; librarian 403; old session ends; wrong password still generic 401; all actions audited.'],
  ['SR17','T17; FR09/FR11','Notifications shall be readable and markable only by their owner. Only students who borrowed a book may review it, once per book; staff may moderate.','Implemented. Another reader’s notice stays unread; review without loan 403; rating outside 1–5 is 400; markup stays literal.']
];
const pages=[];
const p=(text)=>({type:'p',text});
const h=(text)=>({type:'h',text});
const table=(heads,rows,widths)=>({type:'table',heads,rows,widths});
const note=(text)=>({type:'note',text});
function page(title,...blocks){pages.push({title,blocks});}
page('Security Analysis & Secure Design',
  {type:'cover'},
  note('Project: Shelf — Online Library Management System. A working local application accompanies this report. Updated 6 December 2026 for Shelf 3.1 (book database, QR phone mode and scanner, notifications, reviews, CSV import/export, account administration). Student identification fields will be completed when supplied.'),
  p('Prepared for the Security in SE course. This report follows Section 2 of the supplied checklist and covers all nine required topics: assets, threats and vulnerabilities, risk assessment, requirements, data flows, trust boundaries, STRIDE, top five threats, and secure architecture.'),
  p('The application is intentionally small: a browser interface, one Node.js service, one SQLite database, and a manual backup script. Its implemented controls and deployment requirements are distinguished throughout.')
);
page('Application overview & functional requirements',
  p('Shelf lets students search a 72-title catalogue, borrow, reserve, review books and receive notices. Librarians maintain the book database (including CSV import/export and withdrawal) and handle circulation and fines. Administrators provision, disable and reset accounts, manage roles, and review audit events. Students may self-register as students only. There is no file upload to the server, card payment, email provider, or outbound URL fetching.'),
  table(['ID','Functional requirement','Process'],[
    ['FR01','Sign in/out and change own password.','P1'],['FR02','Search titles/authors and view available copies.','P2'],
    ['FR03','Borrow and return own books; view own loan history.','P3'],['FR04','Librarian adds/edits books and returns any active loan.','P2/P3'],
    ['FR05','Admin creates users and changes other users’ roles.','P4'],['FR06','Admin reads the latest audit events.','P4/P5'],['FR07','Local operator creates consistent database backups.','P6']
  ],[12,72,16]),
  h('Roles and scope'),
  table(['Action','Student','Librarian','Admin'],[
    ['Sign in/out; change own password; search','Yes','Yes','Yes'],['Borrow','Yes','No','No'],['View loans','Own','All','Own'],['Return active loan','Own','Any','No'],['Add/edit books and copies','No','Yes','No'],['Create, disable or reset users; change other roles; read audit','No','No','Yes'],['Review borrowed books; receive notices','Yes','Moderate','Moderate']
  ],[52,16,16,16]),
  p('Each student may hold at most three active loans; each loan lasts fourteen days. Duplicate active loans are prohibited. The prototype shows up to 100 records per list. It is for a small course demonstration; large-library pagination and integration are outside scope.'),
  note('Technology: Node.js 24 (tested on 24.22.3), built-in HTTP/crypto/SQLite modules, plain HTML/CSS/JavaScript. Two pinned runtime packages: qrcode 1.5.4 (QR generation) and jsqr 1.4.0 (served locally for scanning). P1–P5 are logical modules in one process; D1–D3 are logical tables in one SQLite file.')
);
page('1. Assets requiring protection',
  p('An asset is data, functionality, or evidence whose loss would harm users or library operations. C = confidentiality; I = integrity; A = availability. The protections below follow the actual application’s data and roles.'),
  table(['ID / asset','Location','Priority','Why protection is needed'],[
    ['A1 Credentials and session material','D1; P1; F1/F2','C/I','Password hashes and sessions enable impersonation if exposed or altered. Generated demo passwords also require private handling.'],
    ['A2 User identity and role records','D1; P1/P4','C/I','Names and usernames are personal data; role changes determine powerful staff permissions.'],
    ['A3 Catalogue and copy counts','D2; P2','I/A','False titles or stock counts mislead students and cause invalid circulation decisions.'],
    ['A4 Borrowing history and active loans','D2; P3','C/I/A','Reading history should be private; accurate owner, due date and return state support library service.'],
    ['A5 Audit evidence','D3; P5','I/A/C','Reliable action records support investigations and disputes. Actor IDs and events can themselves reveal personal activity.'],
    ['A6 Application availability','P1–P5; HTTP server','A','Users depend on the service to search and manage loans; the single service is a shared failure point.'],
    ['A7 Privileged management operations','P4; F5/F9','I','User creation and role changes can establish persistent unauthorized control.'],
    ['A8 Backups and local configuration','D4; P6; filesystem','C/I/A','Snapshots contain bulk sensitive records and enable recovery. Wrong access or corrupted copies can expose or lose the library state.']
  ],[27,18,12,43]),
  h('Data minimization'),
  p('The app stores usernames, display names, roles, password hashes, book metadata, loans, sessions, and audit events. It does not collect addresses, phone numbers, payment details, or student documents. API user responses exclude password hashes and token digests. Audit events exclude passwords and session tokens.'),
  p('Threat actors include unauthenticated outsiders, malicious students, compromised staff accounts, and local users with unintended file access. The operator and operating system are trusted for setup and storage administration; misuse of those privileges remains a residual risk.')
);
for(const [start,end,title] of [[0,6,'2. Threats & enabling vulnerabilities'],[6,12,'2. Threats & enabling vulnerabilities — continued'],[12,17,'2. Threats — Shelf 3.1 features']]) {
  page(title,
    p('These are design-level abuse scenarios, not claims of confirmed exploitable defects. The enabling vulnerability column describes what would make the threat possible if a control were omitted or misconfigured. Component and flow identifiers refer to the DFD.'),
    table(['Threat / category / target','Enabling vulnerability','Impact and mitigation'],threats.slice(start,end).map(t=>[
      `${t.id} ${t.name}\nSTRIDE: ${t.stride}\n${t.target}\nAssets: ${t.asset}`,
      t.weak,
      `Impact: ${t.impact}\nMitigation: ${t.mit}\nRequirement: ${t.sr}`
    ]),[29,26,45]),
    note(start===0?'S = Spoofing; T = Tampering; R = Repudiation; I = Information disclosure; D = Denial of service; E = Elevation of privilege. [R2]':start===6?'Local prototype protections do not replace network deployment controls. In particular, local HTTP, file encryption, OS permissions, off-host logs, and distributed-DoS defenses are treated explicitly in the architecture.':'T13–T17 cover the entry points added in Shelf 3.1: the optional phone (LAN) listener, QR scanning, bulk catalogue import/export, account disable/reset, and per-reader notifications and reviews.')
  );
}
page('3. Risk assessment method & matrix',
  p('Risk score = Likelihood × Impact. This report uses a simple project-specific 1–5 matrix, informed by the likelihood/impact approach in OWASP, rather than reproducing OWASP’s full 0–9 factor calculation. Scores prioritize the inherent threat before the listed controls; they are qualitative estimates, not measured attack probabilities or penetration-test severity ratings. [R3]'),
  table(['Score','Likelihood definition','Impact definition'],[
    ['1','Rare: exceptional circumstances or privileged access needed.','Negligible: no material sensitive-data loss; trivial disruption.'],
    ['2','Unlikely: uncommon opportunity or several prerequisites.','Minor: small reversible change or short inconvenience.'],
    ['3','Possible: feasible with a weakness and some opportunity.','Moderate: circulation errors, disputes, or limited service loss.'],
    ['4','Likely: exposed surface and low effort or common misuse.','Major: private loan disclosure or substantial service disruption.'],
    ['5','Almost certain: trivial and repeatedly accessible when unprotected.','Severe: bulk account/database compromise or persistent privileged control.']
  ],[10,44,46]),
  h('5 × 5 risk matrix'),
  {type:'matrix'},
  p('Impact increases from left to right; likelihood increases from bottom to top. Bands: Low = 1–4; Moderate = 5–9; High = 10–16; Critical = 17–25. Every score maps to exactly one band.'),
  p('Critical risks receive first attention; high risks follow before any real network deployment. Moderate risks require control verification and follow-up. Equal scores are ordered by access required, breadth of harm, and potential to enable further attacks.'),
  note('All ratings assume a small library with private loan records. Reassess after deployment decisions, changed features, or new evidence. Impact uses the most serious credible consequence, rather than averaging away severe outcomes.')
);
page('3. Risk register & priorities',
  table(['Threat','L','I','Score / level','Rating rationale'],threats.slice(0,12).map(t=>[`${t.id} ${t.name}`,String(t.L),String(t.I),`${t.L*t.I} / ${t.L*t.I>=17?'Critical':t.L*t.I>=10?'High':t.L*t.I>=5?'Moderate':'Low'}`,t.why]),[28,5,5,17,45]),
  h('Prioritized treatment order'),
  p('Top five: T04 privilege escalation (20), T01 account takeover (20), T02 cross-user access (16), T08 denial of service (16), and T03 SQL injection (15). The detailed selection reasons and mitigations appear in Section 8.'),
  p('T03 is chosen ahead of the other score-15 risks because it can affect several database asset groups and combine disclosure with destructive modification. T09 often requires file or deployment access; T12 requires token exposure or another session weakness. Neither is ignored: both have mandatory controls and verification.'),
  p('Treatment owners: the developer owns server/input/session/transaction controls; the library administrator owns access assignments and credential provisioning; the operator owns HTTPS, file access, encryption, backups and monitoring.'),
  note('Post-control risk has not been assigned a fabricated “safe” score. Passing tests supports specific protections, while deployment controls and attacks outside the test scope remain unverified.')
);
page('3. Risk register — Shelf 3.1 threats',
  p('The five threats introduced by the Shelf 3.1 features are rated with the same scales. None reaches the top-five scores (20, 20, 16, 16, 15), so the treatment order above is unchanged; each still has a mandatory requirement (SR13–SR17) and test evidence.'),
  table(['Threat','L','I','Score / level','Rating rationale'],threats.slice(12).map(t=>[`${t.id} ${t.name}`,String(t.L),String(t.I),`${t.L*t.I} / ${t.L*t.I>=17?'Critical':t.L*t.I>=10?'High':t.L*t.I>=5?'Moderate':'Low'}`,t.why]),[28,5,5,17,45]),
  h('Treatment notes'),
  p('T13 and T16 (score 12 / High) are treated first among the new threats: phone mode is opt-in with a strict two-origin allowlist, and disabling an account ends its sessions at once. T13’s remaining exposure — plain HTTP over Wi‑Fi — is an accepted classroom-demo risk; real deployment requires the HTTPS proxy already required by SR10.'),
  p('T17 (9 / Moderate), T15 (8 / Moderate) and T14 (6 / Moderate) are handled by owner-scoped queries, all-or-nothing validated imports with formula escaping, and a scanner that never follows scanned links.'),
  note('Scores are inherent design-risk estimates, made with the same method as T01–T12. They are not results of a new penetration test.')
);
for(const start of [0,6,12])page(start===0?'4. Security requirements & traceability':start===6?'4. Security requirements — continued':'4. Security requirements — Shelf 3.1 features',
  p('Functional requirements describe what users can do. Security requirements define the conditions under which the system allows those actions. Each requirement is linked to the threat register, functional features, and a concrete acceptance check.'),
  table(['Requirement / trace','Required behavior','Implementation and acceptance'],requirements.slice(start,start+6).map(r=>[`${r[0]}\n${r[1]}`,r[2],r[3]]),[18,42,40]),
  note(start===0?'Client-side buttons and validation improve usability; they are not enforcement boundaries. Identity, role, object ownership and input checks run on the server.':start===6?'“Implemented” refers to the supplied local code and stated checks. “Deployment” refers to configuration or infrastructure that must be provided before real network use.':'SR13–SR17 are verified by app/test/catalogue.test.cjs (11 tests). The full suite of 64 tests passed on 6 December 2026.')
);
page('5. Data Flow Diagram (DFD)',
  p('Figure 1 is a Level 1 logical DFD of the supplied application. It includes its three web user roles and the local backup operator. Numbered arrows are defined on the next page. Processes P1–P5 are in server.cjs/store.cjs; P6 is backup.cjs.'),
  {type:'figure',name:'data-flow',caption:'Figure 1. Actual application data flows, logical data stores, and marked trust boundaries.'},
  note('Notation: rectangular boxes = external entities; rounded boxes = processes; open-ended boxes = logical data stores; arrows = data flow; dashed outlines = trust boundaries. Double-headed arrows summarize request/response pairs. Lines crossing without a junction dot do not imply a connection.'),
  p('D1 (users/sessions), D2 (books/loans), and D3 (audit) are logical groups in the same physical library.sqlite file. P5’s audit operations share that file; they are not a separate logging service. D4 is a snapshot written outside the web-served directory.')
);
page('5–6. Flow inventory & trust boundaries',
  table(['Flow','Endpoints','Data / purpose'],[
    ['F1','E1/E2/E3 ↔ P1','Credentials, session cookie, search/loan/admin requests; JSON/HTML responses.'],
    ['F2','P1 ↔ D1','Account hash checks; token digests, CSRF value, and session timestamps.'],
    ['F3','P1 ↔ P2','Authenticated search or librarian book-edit request and result.'],
    ['F4','P1 ↔ P3','Authenticated borrowing, return or scoped loan-list request and result.'],
    ['F5','P1 ↔ P4','Authenticated account/role/audit administration request and result.'],
    ['F6','P2 ↔ D2','Catalogue reads and validated book/copy updates.'],
    ['F7','P3 ↔ D2','Loan/stock reads and atomic borrowing/return writes.'],
    ['F8','P1–P4 → P5','Server-derived audit events: actor, action, target, outcome.'],
    ['F9','P4 ↔ D1','Account creation/role updates and session revocation.'],
    ['F10','P4 ↔ P5','Authorized audit-read request and latest event list.'],
    ['F11','P5 ↔ D3','Append events; read most recent 100 audit rows.'],
    ['F12','E4 → P6','Local operator starts the backup CLI.'],
    ['F13','D1–D3 → P6','Consistent snapshot of the physical database (VACUUM INTO).'],
    ['F14','P6 → D4','Timestamped SQLite backup snapshot.']
  ],[9,25,66]),
  table(['Boundary','Why trust changes','Required checks'],[
    ['TB1 Browser → server','User devices and their requests are untrusted, including staff browsers.','Authentication, RBAC/ownership, CSRF, validation, bounds; HTTPS for network deployment.'],
    ['TB2 App → OS storage','The server can read/write files that web users must never access directly.','Fixed static allowlist and parameterized DB access; operator configures OS ACLs/encryption.'],
    ['TB3 Backup operator/storage','Backup creation is a local privileged action; copied data leaves the live database’s access context.','Operator-only CLI, private directory, encrypted/off-device retention and tested restore.']
  ],[23,38,39]),
  note('TB2/TB3 depend on operating-system permissions and deployment configuration. The diagram does not imply isolation between SQLite table groups. No third-party boundary is included because the app has no third-party service.')
);
page('7. STRIDE threat modeling',
  p('STRIDE asks how each component and data flow could lose its intended security properties. The six categories below apply to this application; individual threats may belong to more than one category. [R2]'),
  table(['Category','Specific threat and target','Impact / mitigation'],[
    ['S — Spoofing','T01/T12/T13/T14/T16: P1; F1/F2; D1. Forged credentials, replayed session, swapped QR.','Impersonation. Password hashing, throttling, random tokens, revocation, origin allowlist.'],
    ['T — Tampering','T03/T06/T11/T15/T17: P2–P4; F4/F6/F7/F9. Manipulated writes, racing loans, bad imports.','Corrupt roles, stock or loans. Bound SQL, CSRF checks, RBAC, atomic transactions.'],
    ['R — Repudiation','T07: P5; F8/F10/F11; D3. Denial of a borrowing or role-change action.','Loss of accountability. Server-attributed UTC events and append-only triggers; off-host protection proposed.'],
    ['I — Information disclosure','T02/T09/T10/T13/T17: P3, D1–D4, F1/F7/F13/F14. Read another loan or notice; copy files.','Privacy or bulk disclosure. Ownership checks, API field allowlists, private files, TLS/storage controls.'],
    ['D — Denial of service','T08: P1–P5/F1. Requests exhaust HTTP, hashing, or database capacity.','Library unavailable. Rate/body/result bounds, hash cap and timeouts; edge defense proposed.'],
    ['E — Elevation of privilege','T04/T02/T03/T12/T16: P1/P3/P4; F1/F5/F9. Alter roles or bypass permissions.','Administrative or unauthorized object control. Server-derived role, RBAC, ownership and session revocation.']
  ],[23,37,40]),
  h('Component coverage check'),
  table(['Element group','Categories reviewed','Linked threats'],[
    ['E1–E3 browsers / F1','S/T/I/D/E; action disputes via server logs','T01/T04/T05/T06/T08/T10/T12'],
    ['P1 authentication and request boundary','S/T/I/D/E/R','T01/T03/T04/T06/T07/T08/T12'],
    ['P2 catalogue / P3 circulation','T/I/D/E/R','T02/T03/T05/T06/T07/T08/T11'],
    ['P4 administration / P5 audit','S/T/R/I/D/E','T03/T04/T06/T07/T08/T12'],
    ['D1–D3 persistent tables','T/I/D; audit also R','T03/T07/T08/T09/T11'],
    ['E4/P6/D4 backup path','I/T/D; operator identity is OS-controlled','T09; backup corruption/loss addressed by restore verification']
  ],[35,35,30]),
  p('Shelf 3.1 additions (phone mode, scanner, import, accounts, notices) are covered by T13–T17. This manual model is supported by source review and tests; it is not a full penetration test.')
);
page('8. The five highest-priority threats',
  ...[
    ['1. T04 Privilege escalation — 20 / Critical','An altered role request or missing endpoint check can give a student administration powers. It ranks first at the tied score because account creation and role management enable persistent control.','Impact: compromised identities and unauthorized staff access. Mitigation: server-derived roles, admin-only account/role routes, role allowlist, no self-role change, and immediate session revocation. Evidence: RBAC and role-change tests; SR02/SR04.'],
    ['2. T01 Account takeover — 20 / Critical','The login endpoint is exposed to every user. Weak controls could allow credential guessing or reuse to impersonate a librarian or administrator.','Impact: actions and data access under a legitimate identity. Mitigation: salted scrypt, generic errors, per-IP/account throttling and bounded password hashing. Staff MFA remains a recommended deployment improvement. Evidence: hash inspection and failed-login/throttling tests; SR01/SR08.'],
    ['3. T02 Cross-user loan access — 16 / High','An authenticated student can easily change a submitted loan ID. This ranks ahead of the other score-16 risk because it directly violates the system’s central privacy and ownership rule.','Impact: private reading-history disclosure and unauthorized returns. Mitigation: owner-scoped queries and owner checks, with an explicit librarian circulation exception. Evidence: cross-user list/return tests; SR02.'],
    ['4. T08 Denial of service — 16 / High','The monolithic service is a single point shared by all users. Unbounded traffic or password work can deny access across the whole application.','Impact: unavailable catalogue, sign-in and circulation. Mitigation: local request/login/body/result bounds, two concurrent password operations and 10-second timeouts. Distributed attacks require proxy-level protection. Evidence: rate/body tests; SR08.'],
    ['5. T03 SQL injection — 15 / High','Input reaches several database operations. Successful injection can cross account, catalogue and loan assets, giving it priority over narrower session or file exposures at the same score.','Impact: bulk disclosure, destructive modification and privilege bypass. Mitigation: prepared statements with bound values and no arbitrary SQL endpoint. Evidence: malicious-search and schema-preservation test, plus query review; SR03.']
  ].flatMap(([title,why,treatment])=>[h(title),p(why),p(treatment)]),
  note('The remaining twelve threats (including T13–T17 from Shelf 3.1) still have requirements and mitigations. Selecting a top five defines treatment priority; it does not remove the others from the design.')
);
page('9. Secure architecture & design',
  p('Figure 2 maps the implemented monolith and SQLite storage to its controls. Solid boxes show local components/controls. Dashed boxes show deployment infrastructure or operator controls that are required for real network use but are not claimed as running prototype features.'),
  {type:'figure',name:'secure-architecture',caption:'Figure 2. Secure local design with explicitly marked network deployment additions.'},
  p('Authentication runs at P1; authorization is enforced again at protected routes and object operations. Catalogue and circulation input passes validation before fixed-shape prepared queries. P3 uses transactions for stock consistency. P5 records security-relevant events, and the admin UI provides a restricted review surface.'),
  note('Passwords are hashed, not reversibly encrypted. Random session tokens are stored only as digests. SQLite records, backups and local HTTP are not encrypted by the prototype. TLS and storage encryption are deployment controls. [R5/R7/R11]')
);
page('9. Controls, evidence & deployment limits',
  table(['Control','Threats addressed','Implementation / limit'],[
    ['Authentication and sessions','T01/T12','store.cjs scrypt; server.cjs random cookie sessions, hashed storage and revocation. Secure attribute requires HTTPS configuration.'],
    ['RBAC and ownership','T02/T04','Protected handlers check user role; P3 restricts student objects. Staff roles are read from stored identity, not submitted request fields.'],
    ['Validation and secure coding','T03/T05/T06','Bound SQL; server field/length/type allowlists; textContent output; CSP; CSRF token and Origin enforcement.'],
    ['Data protection','T09/T10','Fixed static allowlist and loopback-only listener. HTTPS proxy, restrictive OS ACLs, and encrypted storage/backup retention are deployment requirements.'],
    ['Audit and review','T07','Actor/time/action/target/outcome events, append-only triggers, admin-only recent-event view. No automated alert engine or external log collector.'],
    ['Availability and consistency','T08/T11','Local rate/body/query/hash bounds, timeouts, database transaction and unique index. Does not guarantee protection from distributed DoS.'],
    ['Backup and recovery','T09; accidental loss','Manual VACUUM INTO snapshot outside public files. Operator must protect retention and verify restores; snapshot itself is not encrypted.'],
    ['Shelf 3.1 feature controls','T13–T17','Opt-in phone mode with two-origin allowlist; scan parsing allowlist; librarian-only atomic import and CSV formula escaping; disable/reset with session revocation; owner-scoped notices and reviews.']
  ],[24,18,58]),
  h('Security test evidence'),
  p('npm test passed 64/64 on 6 December 2026 (Node.js 24.22.3): authentication, CSRF, RBAC, ownership, SQL/XSS, validation and limits, atomic loans, revocation, expiry, audit, Host/file protection, backups, throttling, circulation rules and SR13–SR17. Browser checks as all three roles found no JavaScript errors; QR links and photo decoding worked. Live camera scanning was not tested.'),
  h('Deployment acceptance gates'),
  p('Before network use: provision a real TLS proxy; enable Secure cookies/HSTS; restrict file permissions; use encrypted volumes and backups; replace demonstration credentials and remove their password file; verify backup recovery; add off-host protected logs, monitoring and edge traffic controls. Application tests do not prove these infrastructure controls.'),
  note('The audit table is protected against ordinary update/delete statements, not against a machine administrator or a compromised database process. The file-backed prototype is intentionally simple; its trust model and limitations are explicit.')
);
page('Checklist coverage & verification map',
  p('The following map checks the report against every checkpoint group in the provided PDF. The numbered sections follow the brief’s ordering. [R1]'),
  table(['Brief checkpoint','Evidence in this report / package'],[
    ['1. Assets: identify assets and explain protection','Section 1: eight named assets with location, C/I/A priority and protection rationale.'],
    ['2. Threats/vulnerabilities: identify and link to components','Section 2: seventeen scenarios (T13–T17 for Shelf 3.1), enabling vulnerabilities, component/flow/asset IDs, impacts and mitigations.'],
    ['3. Risk: matrix, likelihood, impact, levels, priorities','Section 3: defined five-point scales, all 25 matrix cells, scoring bands, seventeen rated risks and prioritized treatment.'],
    ['4. Requirements: functional/security, derived from risks','Overview: FR01–FR13. Section 4: SR01–SR17 with threat/feature links and acceptance evidence.'],
    ['5. DFD: actual entities/processes/stores/flows','Section 5: rendered DFD of this app; E1–E4, P1–P6, D1–D4, F1–F14. Logical and physical distinctions explained.'],
    ['6. Trust boundaries: marked and explained','DFD outlines TB1–TB3. Section 6: why trust changes and which checks/operators enforce each boundary.'],
    ['7. STRIDE: categories, targets, impacts, mitigations','Section 7: all six categories, specific threats/targets, impact and controls; component coverage review.'],
    ['8. Top five: selection reasons, impact, mitigation','Section 8: explicit ranking, tie-break reasons, impact, controls and corresponding evidence/requirements.'],
    ['9. Architecture: components and all requested controls','Section 9: rendered architecture; authentication, RBAC, data protection, validation/secure coding, audit review; links to threats and deployment status.']
  ],[37,63]),
  h('Reproducibility'),
  p('Extract the entire ZIP first, then run app/Start Library.cmd (or Start Library (phone access).cmd for QR scanning from phones) and visit http://localhost:3000. The launcher installs the two pinned runtime packages on first run. Verification from app: npm ci, then npm test (64 tests). Backup: node backup.cjs. README, START_HERE.md and Demo_Guide.md provide a walkthrough.'),
  p('Evidence files: Verification_Results.txt, Shelf_3_1_Test_Results.txt, app/test/*.test.cjs, diagrams/*.svg and *.png, and six browser screenshots of Shelf 3.1. Report content, diagrams, risk scores, and requirement references were checked for consistency during generation.'),
  note('The supplied brief specifies neither a page limit nor a required submission file type. This package supplies PDF, editable Word, diagrams, evidence and runnable source. Student cover details remain to be supplied.')
);
page('References',
  p('Primary guidance was consulted on 13 October 2026. The risk bands, application scenarios, design choices, and test results are project-specific. References support the methods and relevant control guidance, rather than claiming that a standard certified this prototype.'),
  ...sources.map((s,i)=>({type:'reference',id:`R${i+1}`,title:s[0],url:s[1]})),
  h('Scope of the conclusion'),
  p('Shelf supplies a small functioning application with a traceable security analysis and verified local protections. It demonstrates all required analysis topics without unnecessary services. Passing the listed checks supports the stated controls; it is not a guarantee of zero vulnerabilities or a substitute for deployment review.')
);
// Supplement the course PDF with the additional instructor checklist supplied as an image.
const {functionalDetails,owasp2025,owasp2021,topFive}=require('./checklist-additions.cjs');
sources.push(['OWASP Top 10:2025 — official category list','https://owasp.org/Top10/2025/']);
sources.push(['OWASP Top 10:2021 — official category list','https://owasp.org/Top10/2021/']);
const insertAfter=(title,extra)=>{const index=pages.findIndex(pg=>pg.title===title);if(index<0)throw new Error('Unknown report section '+title);pages.splice(index+1,0,...extra);};
const functionalPage=(title,rows)=>({title,blocks:[
  p('These detailed requirements expand FR01–FR07 without changing their existing security traceability. Each row specifies the actor, observable behavior, implementation path and exceptional outcome. All features below exist in the supplied application.'),
  table(['ID / actor','Required behavior','Route / acceptance and exceptions'],rows.map(r=>[`${r[0]}\n${r[1]}`,r[2],`${r[3]}\n${r[4]}`]),[24,40,36]),
  note('For protected state changes, session authentication, server-side permission checks, Origin validation and CSRF enforcement apply before business writes. The UI exposes actions allowed for the current role; the server remains authoritative.')
]});
insertAfter('Application overview & functional requirements',[
  functionalPage('All functional requirements — identity & student',functionalDetails.slice(0,8)),
  functionalPage('All functional requirements — staff & recovery',functionalDetails.slice(8)),
  {title:'Functional flowchart — borrowing & returns',blocks:[
    p('This flowchart follows the actual sign-in, catalogue, borrowing and return behavior. Other staff functions are fully specified in the preceding requirements and implemented behind the same session/role/request checks.'),
    {type:'figure',name:'functional-workflow',caption:'Figure 3. Actual application workflow, enforcement gates, business rules and atomic loan writes.'},
    note('Return is permitted for an owning student or a librarian. Borrowing is student-only. Validation failures do not perform the requested loan change. Unexpected transaction failures roll back; denied requests may create a separate security audit event.')
  ]}
]);
insertAfter('All functional requirements — staff & recovery',[{title:'Functional requirements — Shelf 3.1 additions',blocks:[
  p('Shelf 3.1 adds the following features. Each runs behind the same session, Origin, CSRF, role and validation checks; FR08–FR13 are traced to SR13–SR17 and to the circulation rules in Shelf_3_Feature_Guide.md.'),
  table(['ID / actor','Required behavior','Route / acceptance and exceptions'],[
    ['FR08\nLibrarian','Maintain the book database: add/edit with ISBN, description, edition, subject, level and shelf; import/export CSV; withdraw or restore titles.','POST /api/catalogue/book, import, withdraw\nInvalid field 400 (“Row N” on import, nothing saved); duplicate 409; on-loan withdraw 409; other roles 403.'],
    ['FR09\nStudent who borrowed the book','Rate a book 1–5 with an optional review; one review per book, editable; staff may remove reviews.','POST /api/catalogue/review, review-remove\nNo loan 403; bad rating 400; another reader’s review 403.'],
    ['FR10\nAll users; phones on the same Wi‑Fi','Open a book or card from its QR code; scan with camera, photo or typed code; phone mode prints a LAN link.','GET /api/qr, /?book=, /?card=; --lan\nUnknown host 421; crossed Origin 403; scanned URLs never followed.'],
    ['FR11\nAll signed-in users','Receive notices (copy ready/expired, due soon, overdue, fines, answers, withdrawn titles) and mark them read.','GET /api/notifications; POST notifications/read\nOnly own notices are listed or changed.'],
    ['FR12\nAdministrator','Disable/enable another account and reset its password to a temporary one.','POST /api/users/status, reset-password\nSelf 409; non-admin 403; sessions revoked; disabled notice only after correct password.'],
    ['FR13\nStudent / librarian','Circulation rules: 3-day pickup window for waiting lists, overdue block, fines with staff settlement, lost/damaged outcomes.','/api/circulation, fine-settle, issue-outcome, lost-replaced\nMoney decisions librarian-only; overdue or unpaid fines ≥ 50.00 block borrowing (409).']
  ],[22,40,38]),
  note('Exports: catalogue and overdue CSVs escape formula prefixes; due dates export as a local .ics file generated in the browser. No file is uploaded to the server.')
]}]);
insertAfter('Functional flowchart — borrowing & returns',[
  {title:'System components & implementation map',blocks:[
    p('This inventory connects every DFD element to the supplied source. There are four external actors, six logical processes, four logical stores and fourteen named flows. P1–P5 run in one Node.js process; D1–D3 share one SQLite file.'),
    table(['DFD ID','Responsibility','Implementation / physical location'],[
      ['E1–E3','Student, librarian and admin browsers (desktop or phone)','app/public/index.html, client.js, study.js, extras.js and style.css; browser input remains untrusted.'],
      ['E4','Local backup operator','Local terminal; README backup and restore instructions.'],
      ['P1','Identity and request boundary','app/server.cjs: sessions, login/register/logout/password, Host/Origin (incl. phone mode)/CSRF, role and input checks. app/store.cjs: scrypt.'],
      ['P2','Catalogue','app/server.cjs GET /api/books; app/catalogue.cjs: book database, import, withdraw, reviews; QR via /api/qr.'],
      ['P3','Circulation','app/server.cjs loans/borrow/return; app/circulation.cjs, features.cjs, study.cjs: holds, fines, handovers, notifications.'],
      ['P4','Account administration','app/server.cjs: /api/users, /api/role, reset-password, status and /api/audit; admin permissions and session revocation.'],
      ['P5','Audit recording and reading','app/store.cjs: audit() and append-only triggers; server-derived events and restricted review.'],
      ['P6','Manual snapshot creation','app/backup.cjs: SQLite VACUUM INTO; operator starts the CLI.'],
      ['D1','Identity tables','users and sessions in app/data/library.sqlite; schema in app/store.cjs.'],
      ['D2','Library tables','books, loans, book_info, reviews, holds, fines, notifications and feature tables in the same SQLite file; active-loan unique index.'],
      ['D3','Audit table','audit in the same SQLite file; UTC records and UPDATE/DELETE rejection triggers.'],
      ['D4','Backup snapshots','app/backups/library-<timestamp>.sqlite; outside the public-file allowlist.']
    ],[12,25,63]),
    h('Operating assumptions'),
    p('This is a small local prototype. Most lists return at most 100 records (catalogue 1000); loans are ordered active first, then newest history. The service binds to loopback unless phone mode is started deliberately. Machine administrators remain trusted for storage and backups. There is no external service or URL-fetch path.'),
    note('Browser controls improve usability. The server rechecks live session validity and permitted roles immediately before writes, so a request already in progress cannot retain permissions after logout, expiry or role revocation.')
  ]}
]);
insertAfter('3. Risk register — Shelf 3.1 threats',[
  {title:'3. Top five derived directly from the risk matrix',blocks:[
    p('Threat IDs are placed in the exact likelihood/impact cells that produce their registered scores. Multiple threats share a cell. The highlighted “Top” IDs are the five selected risks; the selection is ordered by score, then the stated tie-break rationale.'),
    {type:'matrix-threats'},
    table(['Rank / threat','Matrix coordinates','Calculated score','Mitigation requirement'],topFive.map((id,index)=>{const t=threats.find(t=>t.id===id);return [`${index+1}. ${t.id} ${t.name}`,`L${t.L} × I${t.I}`,`${t.L*t.I} / ${t.L*t.I>=17?'Critical':'High'}`,t.sr];}),[42,19,19,20]),
    p('The top scores are 20, 20, 16, 16 and 15. T03 is selected from the score-15 tie because injection can combine bulk disclosure, destructive writes and privilege bypass. T09 and T12 retain their own controls and are not excluded from mitigation.'),
    note('Section 8 provides the impact, prioritization reason and concrete mitigation for each selected threat. These are inherent design-risk estimates, not post-control claims of exploitability or an OWASP ranking.')
  ]}
]);
const boundaryPage=pages.find(pg=>pg.title==='5–6. Flow inventory & trust boundaries');
boundaryPage.blocks[2]=note('Untrusted side: all browser devices, cookies, submitted IDs, roles and text; the operator’s command is privileged input. Controlled side: server operations only after request validation. Storage remains trusted only through OS permissions and appropriate deployment controls. D1–D3 share a file; table separation is not isolation.');
const dfdPage=pages.find(pg=>pg.title==='5. Data Flow Diagram (DFD)');
dfdPage.blocks[0]=p('Figure 1 is the actual Level 1 logical DFD. E1–E3 are explicitly marked as untrusted browsers; TB1–TB3 show where authority changes. Processes P1–P5 share server.cjs/store.cjs; P6 is backup.cjs. Authentication does not make submitted data trustworthy: every request still needs validation.');
insertAfter('9. Controls, evidence & deployment limits',[
  {title:'OWASP Top 10 flow diagram — 2025',blocks:[
    p('The screenshot’s “owspe 10” is interpreted as OWASP Top 10. This diagram locates all ten official 2025 categories on Shelf’s actual request/data paths and its runtime/configuration context. A category label is a review point, not a finding that the app is vulnerable. [R13]'),
    {type:'figure',name:'owasp-top10-2025-flow',caption:'Figure 4. OWASP Top 10:2025 applied to the actual app flow and supporting trust context.'},
    note('All categories A01:2025–A10:2025 are shown. The following tables explain the applicable scenario, control and remaining deployment work. A03/A08 also concern software delivery and provenance; they are not merely HTTP-input categories.')
  ]},
  ...[0,5].map(start=>({title:start===0?'OWASP Top 10:2025 — application mapping':'OWASP Top 10:2025 — application mapping continued',blocks:[
    p('Official category names follow the 2025 list. The application-specific placement and status below are our analysis. Several categories can cover one threat, while one broad category can include several distinct weaknesses. [R13]'),
    table(['Category','Specific application location / risk','Mitigation and status'],owasp2025.slice(start,start+5).map(r=>[`${r[0]}\n${r[1]}`,r[2],r[3]]),[27,29,44]),
    note('“Implemented” describes code in this project. Network TLS, encrypted storage, independent log retention, automated alerts and artifact-provenance procedures require deployment work. A risk-category review is not an OWASP certification.')
  ]})),
  {title:'OWASP Top 10 flow diagram — 2021 compatibility',blocks:[
    p('Because the instructor’s screenshot does not state an edition, a separate 2021 diagram is supplied as well. It keeps the 2021 names/numbering distinct from 2025 and is useful if the course material uses that edition. [R14]'),
    {type:'figure',name:'owasp-top10-2021-flow',caption:'Figure 5. OWASP Top 10:2021 mapping, with its SSRF scope explicitly stated.'},
    note('A10:2021 is SSRF; A10:2025 concerns exceptional conditions. Shelf has no server-side URL fetching, webhook proxy or URL import, so there is no current outbound-request path to invent for SSRF. That category is reviewed and marked not applicable to current features.')
  ]},
  {title:'OWASP Top 10:2021 — complete coverage',blocks:[
    p('This table lists all ten 2021 categories, including the explicit scope decision for SSRF. The diagram uses the same P1–P6 and D1–D4 vocabulary as the DFD; category codes must always be read with their year. [R14]'),
    table(['2021 category','Application placement and mitigation'],owasp2021.map(r=>[`${r[0]} ${r[1]}`,r[2]]),[39,61]),
    note('The app does not fetch user-provided URLs. If URL fetching is later added, revise the DFD and require destination/egress controls before enabling it. Do not reuse 2025 category numbering with 2021 names.')
  ]}
]);
const referencePage=pages.find(pg=>pg.title==='References');
referencePage.blocks.splice(referencePage.blocks.findIndex(b=>b.type==='h'),0,
  {type:'reference',id:'R13',title:sources[12][0],url:sources[12][1]},
  {type:'reference',id:'R14',title:sources[13][0],url:sources[13][1]});
const additionalChecklist={title:'Additional instructor checklist — coverage',blocks:[]};
pages.splice(pages.indexOf(referencePage),0,additionalChecklist);
const at=title=>`Page ${pages.findIndex(p=>p.title===title)+1}`;
const screenshotChecklist=[
  ['Dataflow diagram',at('5. Data Flow Diagram (DFD)'),'Actual DFD with actors, processes, stores, numbered flows and separate SVG/PNG.'],
  ['STRIDE',at('7. STRIDE threat modeling'),'All six categories; targets, impacts, controls and component coverage.'],
  ['Trust and untrust boundaries',at('5. Data Flow Diagram (DFD)')+'; '+at('5–6. Flow inventory & trust boundaries'),'Untrusted browser labels, TB1–TB3, why trust changes and enforcement.'],
  ['Risk matrix',at('3. Risk assessment method & matrix')+'; '+at('3. Risk register — Shelf 3.1 threats')+'; '+at('3. Top five derived directly from the risk matrix'),'Defined scales/bands and all 25 cells; threat IDs positioned in their cells.'],
  ['Top five risks (from risk matrix)',at('3. Top five derived directly from the risk matrix')+'; '+at('8. The five highest-priority threats'),'Exact coordinates, scores, ranking, tie breaks, impact and mitigation.'],
  ['Mitigation of each threat',at('2. Threats & enabling vulnerabilities')+'–'+(pages.findIndex(p=>p.title==='2. Threats — Shelf 3.1 features')+1),'All seventeen threats have controls and SR links; each SR has acceptance evidence.'],
  ['Secure architecture design',at('9. Secure architecture & design'),'Rendered monolith/storage design with auth, RBAC, input, data and audit controls.'],
  ['All functional requirements',at('Application overview & functional requirements')+'–'+(pages.findIndex(p=>p.title==='Functional flowchart — borrowing & returns')+1),'Fifteen detailed requirements within FR01–FR07 plus FR08–FR13 for Shelf 3.1; actors, routes, outcomes and errors.'],
  ['Group name','Cover, page 1','Explicit “Group name” field present. Actual group name awaits the user; no identity has been invented.'],
  ['Flow diagram OWASP 10',at('OWASP Top 10 flow diagram — 2025')+'–'+(pages.findIndex(p=>p.title==='OWASP Top 10:2021 — complete coverage')+1),'Separate 2025 and 2021 flow diagrams and complete ten-category mappings.']
];
additionalChecklist.blocks=[p('This cross-check follows the supplied screenshot item by item. The original PDF’s nine-checkpoint map is retained on the preceding page. The only missing input is the user’s official group/student identification.'),table(['Screenshot item','Where to find it','Concrete evidence / status'],screenshotChecklist,[25,22,53]),note('The group name, student names, IDs and institution/section cannot be inferred from the brief. Fill the explicit cover fields when supplied. All technical checklist content is included.')];
module.exports={pages,sources,threats,requirements,functionalDetails,owasp2025,owasp2021,topFive,screenshotChecklist};
