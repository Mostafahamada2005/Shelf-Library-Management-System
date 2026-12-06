# Comparison and final review

First reviewed on 13 October 2026. Updated on 6 December 2026 for **Shelf 3.1**.

The review compares Shelf against three sources:

- the six-page course brief;
- the ten-item instructor screenshot;
- the friend's 32-page **PhpEcomerceEngine — Security Analysis & Secure Design** report.

The revised Shelf report now has **32 pages**. Page count is not a course requirement.

All technical categories required by the brief and the screenshot are included. The only remaining submission input is the student's cover information: names, IDs, official group name, section and university.

## Item-by-item comparison

| Criterion | Friend's PDF | Shelf 3.1 report | Review result |
|---|---|---|---|
| Application and implementation | PHP storefront with payments, OAuth, uploads, email and analytics; pp. 1–2 | Three-role library with circulation, a 72-title book database, QR codes, phone mode, import/export, reviews and notifications; pp. 2–7; runnable Node/SQLite source | Appropriate to the requested library application |
| Assets and protection rationale | Ten assets; pp. 2–4 | Assets, their locations and confidentiality/integrity/availability needs; p. 8 | Complete for the library's actual data and functions |
| Threats and vulnerabilities | Thirteen registered threats with component/file links; pp. 4–7 | **Seventeen** threats (T01–T17), each with its enabling weakness, asset/process/flow IDs, impact and mitigation; pp. 9–11; source map p. 7 | Every registered threat has a mitigation and a security requirement |
| Risk assessment | Defined scales, ranked register and populated matrix; pp. 7–9 | Defined scales, bands, seventeen ratings and a populated matrix; pp. 12–14 | Calculations checked by the build script (all 17 scores) |
| Functional and security requirements | Seventeen functional and fifteen security requirements; pp. 9–13 | Fifteen detailed requirements in FR01–FR07, plus FR08–FR13 for Shelf 3.1; **seventeen** security requirements (SR01–SR17); pp. 2–5 and 16–18 | Covers every library feature; counts differ because the applications differ |
| Data flow diagram | Six entities, five processes, three stores and thirteen flows; pp. 14–16 | Actors (including phone browsers), processes, stores and numbered flows; pp. 19–20; implementation map p. 7 | Includes every actual actor and store, including reviews, notices and manual backups |
| Trust boundaries | Four boundaries and zone explanations; pp. 17–18 | Three boundaries; TB1 now covers browser **and phone** traffic; pp. 19–20 | Boundaries match the actual architecture; phone mode is an opt-in LAN boundary |
| STRIDE | Six categories with component/flow scenarios; pp. 19–22 | Six categories with targets, impacts, mitigations and component coverage, including T13–T17; p. 21 | All categories reviewed; links to the register kept |
| Top five threats | Five highest register scores with reasons and controls; pp. 22–24 | T04, T01, T02, T08, T03, taken from the matrix coordinates; pp. 15 and 22 | Scores 20, 20, 16, 16, 15. The 3.1 threats score 12 or lower, so the top five is unchanged |
| Mitigation of every threat | Consolidated treatment table; pp. 24–25 | Every T01–T17 row has a mitigation and SR links; pp. 9–11 and 16–18 | No untreated registered threat |
| Secure architecture | Existing and proposed controls distinguished; pp. 25–28 | Implemented monolith (Host/Origin allowlist, RBAC, account disable, atomic import) and deployment additions distinguished; pp. 23–24 | Authentication, RBAC, input, storage, audit and availability controls explained |
| OWASP Top 10 flow | 2021 flow and complete category table; pp. 28–30 | Separate 2025 and 2021 diagrams, both updated for phone mode, QR scans and CSV files, with complete category mappings; pp. 25–29 | Correct names and numbering for each edition. SSRF stays not applicable: scanned QR links are parsed, never opened |
| Checklist and group name | Checklist tables; pp. 30–32 | Both coverage maps; pp. 30–31; explicit cover fields p. 1 | Technical items complete; the user's identity details still need to be supplied |
| Verification evidence | Repository claims described; no runnable test result supplied in the PDF | 64 automated tests (64 pass), retaken application screenshots and a screenshot of the real test run | Recorded checks support the stated local behavior |

## Findings corrected during the original review

1. **Permission revocation during a pending request.** A paused staff request could keep its authority after its session was revoked. The server now checks the live session and the required role immediately before committing a change. Regression checks cover:
   - administrator demotion;
   - librarian logout;
   - session expiry while a request is already in progress.
2. **Hidden active loans in a long history.** Sorting only by newest record could hide an older active loan behind 100 returned records. Loan lists now put active loans first. A regression check confirms the student can still see and return that loan.
3. **Nested older copies in the archive.** The packaging script used to include everything in `submission`, including an extracted older copy of the project. It now includes only the current named deliverables and the diagram/screenshot folders. It rejects runtime databases, credential files and nested extracted projects.
4. **Implementation traceability.** The report gained a complete map from DFD elements to source files, and explicit operating assumptions.

## Findings corrected during the Shelf 3.1 review

1. **QR codes did nothing when used.** Book QR codes now link to the book page, show the link with a Copy button and can be clicked. In phone mode they use the computer's network address, so a phone on the same Wi-Fi can open them. The scanner also accepts a photo when no live camera is available. The Content Security Policy now allows `blob:` images for that photo.
2. **Scanned codes as untrusted input.** The scanner accepts only a card token, a book number, or a link carrying `?book` or `?card`. It never navigates to a scanned address (VULN-09, Control 10).
3. **Admin account row overflow.** The "Disable account" button extended past the edge of its row on the Accounts page. The layout now wraps correctly. Screenshot 04 was retaken after the fix.
4. **Documentation accuracy.** The documents were checked against the code. Corrections:
   - administrators choose the temporary password on reset; nothing is generated;
   - staff (librarians and administrators) can remove reviews, and the author is notified;
   - the button and empty-search wording now match the app.
5. **Missing evidence images.** Screenshots 01–06 were retaken from Shelf 3.1, and screenshot 09 now shows the real test run. The ZAP and Burp screenshots were not recreated. The reports link to the original scan reports instead and state that those tools were not re-run for 3.1.

## Interpreting the different risk scores

The friend's report rates risk against its described existing controls and configuration. Shelf's matrix rates inherent design threats before its listed controls, so different scores and top-five choices are expected. Neither scoring approach requires importing payment, upload, OAuth or third-party risks into an application that lacks those features. Shelf's project-specific bands are stated in the report and applied consistently.

The friend's source repository was not supplied for this comparison. Its PDF was used to compare analysis coverage and presentation; its implementation claims were not independently checked.

## Validation and remaining limits

The final evidence is in `Verification_Results.txt` and `Shelf_3_1_Test_Results.txt`: **64 automated tests, 64 passing**. The report build checks that all 32 pages fit, and it confirms all 17 risk scores and 17 requirement links. The archive includes current source. It excludes generated databases, backups and demo passwords.

What these checks don't cover:

- OWASP ZAP and Burp Suite were not re-run against Shelf 3.1.
- Live camera scanning on a phone was not tested automatically. Photo decoding of the generated QR codes was tested.
- The Microsoft Threat Modeling Tool file (`Shelf_STRIDE_2016.tm7`) was updated with the 3.1 elements and threats, but its diagram layout should be checked in the tool.

The application is a local course prototype. Several items remain deployment work:

- HTTPS, including for phone mode, which uses plain HTTP on the local network;
- storage encryption and file permissions;
- off-host logs and automated alerts;
- protection against distributed denial of service.

Staff MFA would be a further improvement. Passing these focused checks does not prove zero vulnerabilities or certify production readiness.

Primary reference names were checked against [OWASP Top 10:2025](https://owasp.org/Top10/2025/) and [Microsoft's STRIDE categories](https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats). The scrypt parameters match a listed configuration in [OWASP's Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). The report contains the full reference list.
