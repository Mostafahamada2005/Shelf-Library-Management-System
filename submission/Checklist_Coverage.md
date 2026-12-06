# Instructor screenshot checklist

Checked against the actual application (Shelf 3.1) and the updated 32-page report (`Library_Security_Report.pdf`, updated 6 December 2026).

| Item | Location in report | Evidence / status |
|---|---|---|
| Dataflow diagram | Page 19 | Actual DFD with actors, processes, stores, numbered flows and separate SVG/PNG. |
| STRIDE | Page 21 | All six categories; targets, impacts, controls and component coverage. |
| Trust and untrust boundaries | Page 19; Page 20 | Untrusted browser labels, TB1–TB3, why trust changes and enforcement. |
| Risk matrix | Page 12; Page 14; Page 15 | Defined scales/bands and all 25 cells; threat IDs positioned in their cells. |
| Top five risks (from risk matrix) | Page 15; Page 22 | Exact coordinates, scores, ranking, tie breaks, impact and mitigation. |
| Mitigation of each threat | Page 9–11 | All seventeen threats have controls and SR links; each SR has acceptance evidence. |
| Secure architecture design | Page 23 | Rendered monolith/storage design with auth, RBAC, input, data and audit controls. |
| All functional requirements | Page 2–6 | Fifteen detailed requirements within FR01–FR07 plus FR08–FR13 for Shelf 3.1; actors, routes, outcomes and errors. |
| Group name | Cover, page 1 | Explicit “Group name” field present. Actual group name awaits the user; no identity has been invented. |
| Flow diagram OWASP 10 | Page 25–29 | Separate 2025 and 2021 flow diagrams and complete ten-category mappings. |

All technical items are included. The cover has an explicit Group name field, awaiting your official group name alongside the other cover details.

Shelf 3.1 additions are integrated into the same sections:

- functional requirements FR08–FR13;
- threats T13–T17, with their own risk-register page;
- requirements SR13–SR17;
- updated DFD and architecture labels for phone mode, imports, reviews, notices and account disable/reset.

OWASP Top 10:2025 and Top 10:2021 have separate diagrams and full category tables. The 2021 SSRF category is explicitly reviewed as not currently applicable: the app has no outbound URL-fetch feature, and QR codes are generated and decoded locally.
