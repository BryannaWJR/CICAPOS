# Company registrations and PAL acceptance candidate

Local candidate on baseline `4fff022a2af331c15ea0d9b54ae96c3a6bccc785`. No deployment, commit, push, cloud data mutation, Power Pages edit or deployment-script edit. The independent Orca worktree is `/Users/deloitte/orca/workspaces/CICAPOS/company-registrations-pal-ui`; its configured origin remains the existing GitHub SSH URL. No root/scoped AGENTS, Trellis workflow, specification or validation matrix was present. README and existing tests were reused.

## GUID identity and orphan-ticket correction

The subsequent fingerprint `fe4c5e830304b5c17c1e4d6f0f0c4aaa9c2c99eb52ed98a5ef9d0c291a698f6d` is superseded by this two-finding correction. Its four validated restrictions remain in place. This round changes neither theme nor roles, and uses only controlled local mocks; original reference and read-only Sandbox evidence are reused.

| Finding | Current behavior | Directed evidence in `.local/ui-evidence/guid-and-orphan-fixes/` |
| --- | --- | --- |
| PAL ticket parent unavailable | The dedicated ticket detail displays a plain `PAL request unavailable` reference and Back opens existing Q&A Tickets. When the actual parent exists, both the reference and Back retain PAL correspondence navigation. Both details and both Back actions were actually clicked. | `missing-parent-two-locations.json`, `missing-parent-detail.png`, `missing-parent-back-click.json`, `normal-parent-two-locations.json`, `normal-parent-detail.png`, `normal-parent-back-click.json` |
| Officer identity | Hydration retains `_cicapos_casehandlerid_value` as `officerId`. Native option values, selection, PATCH binding, saved state and rollback use validated `systemuserid` GUIDs. The PAL persistence adapter also uses that ID. Names are display labels only; no first-name match or name-based deduplication is used. Two same-name directory users remain separate, with stable directory-entry markers derived only from accessible directory rows. | `hydrated-guid-duplicate-names.json`, `duplicate-name-native-options.png`, `same-name-u2-exact-binding.json`, `same-name-u1-exact-binding.json`, `rehydrate-saved-u2.json` |
| Directory unavailable | The saved GUID is preserved as a selected, disabled current-value option using the already-authorized record label. Other directory entries are not inferred from cached names. Unknown/invalid IDs are rejected. The existing explicit Unassigned operation can still clear the lookup with `null`; no unknown ID is written. | `directory-failed-current-guid-readonly.json`, `directory-unavailable-current-guid.png`, `directory-failed-forged-id-rejected.json`, `invalid-and-unknown-id-rejected.json`, `clear-guid-with-directory-unavailable.json` |
| Failed or rapid assignment | A failed PATCH restores the actual native select to the latest saved GUID. A duplicate in-flight retry is blocked; after successful assignment to the second same-name user, a later failed retry stays on that second user's GUID. | `failed-patch-restores-guid.json`, `rapid-retry-pending-guid.json`, `rapid-retry-success-guid.json`, `rapid-retry-failure-latest-guid.json`, `rollback-latest-guid.png` |

Directed regressions cover normal/missing PAL parents, exact GUID binding for both same-name users, hydration of the saved ID, unknown/invalid ID rejection, unavailable-directory display, clear, and latest-GUID rollback. The previous terminal-role, typed-route, nullable-date, company-stage and Q&A regressions also pass. Earlier correction captures remain historical evidence; this round's synthetic fixture intentionally has two identical officer labels with distinct GUIDs. It contains no real user IDs, names or credentials and does not prove any new Sandbox write permission.

Recheck locally:

- Missing-parent detail: `http://127.0.0.1:4398/d365ops.html?fixture=normal&data=tickets#/d/ticket/query-missing`
- Normal-parent detail: `http://127.0.0.1:4398/d365ops.html?fixture=normal&data=tickets#/d/ticket/query-1`
- GUID officer selection: `http://127.0.0.1:4398/d365ops.html?fixture=normal&data=palreq#/d/palreq/request-1`

The new complete fingerprint remains outside this report to avoid self-reference, at `.local/candidate.json`; reproduce it with `python3 .local/candidate_hash.py`. It covers staged/unstaged final state and all untracked delivery files.

## Previous reviewer correction round

The earlier fingerprint `0b23662bb3ab3eb07b73829886aaa67fd7142135824f02e6d2ff884e2141d6bd` is withdrawn. This round changes only the four reviewed behaviors below; original reference captures, read-only Sandbox evidence, preview service, unavailable backend operations and deployment restrictions still apply. The new complete fingerprint and its length-framed algorithm are recorded in `.local/candidate.json` and reported to Engineer after verification.

| Finding | Corrected behavior and retained limitation | New local evidence |
| --- | --- | --- |
| PAL terminal authorization | Approve/Reject buttons, decision options and the live handler share one Reviewer/Approver gate for Approved/Listed/Rejected. An officer retains existing nonterminal changes. Decision options are disabled and forged handler calls are rejected before PATCH. Existing Xrm security and role interpretation are unchanged. | `officer-options.json`, `officer-forced-terminal-handler.json`, `officer-nonterminal-success.json`, `reviewer-terminal-success.json` |
| Typed linked case | Explicit PAL, Disbursement and Funding lookups route to `#/d/palcase/<id>`, `#/d/dr/<id>` and `#/d/app/<id>` respectively. DR-only queries no longer become Funding/null. Missing targets render unavailable text without a bad anchor; Funding routes remain intact. List and ticket detail share the link builder. | `typed-actual-hrefs.json`, `typed-linked-cases.png` |
| Actual select rollback | Failed PAL status/personnel PATCH, failed personnel read, invalid user/status and blocked in-flight retry restore actual Status/Officer controls from the latest saved record. Duplicate in-flight PATCH requests are blocked. A subsequent failure restores the latest successful value, not an earlier snapshot. PAL personnel choices use connected users plus the saved value, without sample officer names. | `status-patch-dom-rollback.json`, `officer-patch-dom-rollback.json`, `user-query-dom-rollback.json`, `rapid-retry-pending.json`, `rapid-retry-success.json`, `rapid-retry-failure-latest-value.json`, `rollback-latest-saved-value.png` |
| Evidence-based stages | Missing/impossible PAL submission dates display a dash and unknown duration. Live company stages end at Decision: rejected/withdrawn/approved records indicate a known decision, unknown states have no active stage, and no status proves CompanyID issuance. CompanyID remains unavailable because no issuance evidence is loaded. | `officer-missing-date.png`, `company-stages.json`, `company-rejected-no-issued-id.png` |

New evidence is under `.local/ui-evidence/reviewer-fixes/`. Actual DOM checks use local synthetic WebApi only; temporary success, rejection and deferred PATCH handlers never contact Sandbox. The deterministic Company/PAL regression covers these role, route, stage and latest-value cases. The existing Q&A regression loads the typed-link helper and retains date/privacy/Funding/DR assertions. The original visual matrix is reused; this round does not restyle pages, add fields or enable unavailable backend actions.

Production change is limited to `solution/CICAPOS/src/WebResources/cicapos_d365ops.html`. The other deliverables are this report, deterministic regressions, synthetic payloads and a local preview server. The server serves only the WR, explicit fixture and optional reference file; it does not expose a filesystem directory or credentials.

## Actual reference navigation and state matrix

Reference: `/Users/deloitte/ctf/FmkzJyYiyPDCgKtM-grok-workspace/public/citf.html`, inspected in Orca browser from its rendered output and final function definitions. Existing old evidence was not substituted for this run.

| Entry | Actual reference action | Result / state | Candidate |
| --- | --- | --- | --- |
| `#/d/companies` | Company name | Full page `#/d/company/c2`; registration, BR cross-check, checklist, documents, governance/deletion and audit | Same content structure; unsupported evidence is explicitly unavailable |
| Company detail | Approve / RFI / Reject, governance | Inline business actions; last `C9_DCOMPANY` wrapper adds role-gated Delete profile and deletion section | Retains supported surface; unconnected registration decisions are disabled, deletion is not fabricated |
| `#/d/pal` | PA code / item cell | Plain cells; a real PA-code click did not navigate; no row menu or item-detail link | Keeps plain cells; no invented item-detail page |
| PAL Items | Preview public list | Modal, grouped catalogue with published items | Modal uses backed catalogue fields and explains publication is unknown |
| `#/d/palreq` | Reference link (`palReqOpen`) | `palReqView` modal; URL remains the list | Restored modal, approved/proposed fields, Close, Correspondence |
| PAL request modal | Correspondence | Separate `#/d/palcase/<id>` page | Separate page, View application returns to modal, linked conversations |
| PAL Requests | Open messages | Same correspondence route | Same route |
| Existing target direct request route | `#/d/palreq/<id>` | Target had a full record page beyond the reference modal | Preserved, accessible from Open record; status/officer controls remain |

No row-menu controls were found on the three reference lists. Company details have a process stage bar, not tabs. PAL request reference opens a modal, not the existing target process-bar page. The prototype demo toolbar, Dynamics top bar and left sitemap are platform/demo surfaces; the WR in actual sitemap pane mode supplies the right command bar and content. The candidate does not copy the prototype identity switch into those panes.

The `data=companies`, `data=pal`, `data=palreq` sitemap entries choose the initial list. Explicit `#/d/...` detail hashes take precedence on reload. This routing correction is shared with Funding routes, so explicit Funding detail hashes are also preserved rather than reset to the sitemap list.

## Data evidence and mapping

Engineer obtained an existing authorized **read-only** Sandbox SDK session against `org1f690222.crm5.dynamics.com`, app `d66dfdcd-a2e1-f111-84ea-7ced8dff73d3`. Evidence is metadata and aggregate statistics only, in `.local/ui-evidence/dataverse-schema-and-counts.jsonl` (also at Engineer's `.local/company-pal-audit/dataverse-schema-and-counts.jsonl`). No tokens, root credentials, record names or GUIDs were copied into delivery files. Real read evidence is separate from local synthetic browser evidence. This session does not establish permissions for other users or authorize writes.

| Page / entity set | Real successful read | Fields and actual relationship chain |
| --- | --- | --- |
| `cicapos_companyregistrations` / `cicapos_companyregistration` | 13 records, no further page; Under review 8, Approved 3, Request for information 2 | Registration ID remains separate from account ID. `cicapos_accountid` Lookup→account resolves 10/13; account placeholders used by Funding/PAL never become registration rows. `legalname`, `brnumber`, `companytype`, `status` are application-required; contact/address/branch/domain are backed columns. `submittedon` and `brexpiry` DateTime are empty 13/13. |
| `cicapos_preapprovedproducts` / `cicapos_preapprovedproduct` | 8 records, all Listed, no further page | Scheme lookup 8/8. `vendorid` Lookup→account resolves 3/8. Unit price Decimal, `is4s` Boolean. Origin and listed date empty 8/8. Funding items' explicit `preapprovedproductid` lookup is queried; 15 accessible items currently have zero populated product links. |
| `cicapos_palapplications` / `cicapos_palapplication` | 5 records, no further page; Draft 3, Assigned 1, Under review 1 | Applicant Lookup→account 5/5; scheme 5/5, case handler 1/5. `preapprovedproductid` Lookup→product exists but is empty 5/5. Proposed price Decimal. Submitted DateTime present 1/5; `createdon` is retained separately and never displayed as submission. |
| `cicapos_casequeries` / `cicapos_casequery` | 5 records, no further page | PAL-application lookup exists, currently zero populated; Funding 4 and Disbursement 1. PAL queries route only through the explicit PAL lookup. Existing Funding routing is retained; explicit Disbursement lookups now resolve separately. |

Choice values are normalized using existing verified option maps for queue eligibility, with original labels retained as `sourceStatus`. Unknown option labels remain visible. Missing dates produce a dash; unknown dates/risk stay in an Unavailable group instead of disappearing. CompanyID issuance, verification, AI extraction, documents, checklist persistence and audit history are not inferred from registration names or form values.

PAL counts use distinct funding-application lookups attached to explicit product lookups, within the accessible query scope. A successful lookup query with no matches is zero; a failed dependency is unknown. Supplier names come from the vendor lookup's formatted value. No name/PA-code matching is used. `palInit` and `palFn` do not enrich live products from sample maps, guessed technology/safety, synthetic specifications or website publication. The actual Boolean `is4s` remains distinct from unavailable safety classification.

Each main entity has a separate `loading` / `ready` / `error` result. A successful sibling cannot suppress a failed company's/product's/request's read. Empty views can be distinguished from read/access failure. Related conversation failures also have their own notice. Raw backend failure text is not displayed as company content.

## Compatibility differences needing backend/product decisions

1. The reference has no PAL Items detail or row menu. Creating one would require a confirmed destination/field set. Existing plain cells and public-preview modal are retained.
2. The last reference company wrapper offers profile deletion. The target has no connected deletion implementation or deletion/audit data. No synthetic deletion, email or approval workflow was added.
3. Company approve/RFI/reject/assignment, website sync and draft purge were in-memory prototype operations with success messages. Their command positions remain visible and disabled in CRM; direct handlers return an unavailable message. The connected registration decision, website and purge contracts need backend confirmation. No new permission or business-write capability was added.
4. Existing PAL status/assignment/decision writes still use the established Dataverse adapter and option mappings. The candidate waits for API success before changing local values, and does not claim a catalogue update, website publication or notification merely because a status patch succeeded. Failure leaves the previous status intact. All write testing was against a rejecting local mock; no Sandbox write was attempted.
5. Existing Raise query locations remain disabled for live records because a connected PAL correspondence writer is unavailable. Existing PAL queries can be read, including a conversation detail page; creating/sending queries is not fabricated. Unrelated Funding/Q&A write behavior is unchanged.
6. Core technology, functions, list classification, website publication and the full reference product/change fields do not have backed columns in the inspected schema. They remain blank/unavailable. Live export retains every actual product on one PAL-items sheet with backed columns, rather than dropping records into guessed list classifications. No live export is advertised as CIC's unconfirmed grouped template.
7. Reference sample dates, AI, verification, fake suppliers and demo identities are intentionally absent from live records. Missing details cannot be visually identical to populated prototype samples. Matched empty states and screenshots make this boundary reviewable.

## Local validation matrix

Preview: `node tests/d365-company-pal-preview.cjs 4398 /absolute/path/to/reference/citf.html`. It is bound to `127.0.0.1` and uses a kept-open Orca terminal. The reference argument is optional. The fixture is injected only by the preview server when the query contains `fixture`; production has no fixture loader.

| Check | Scope / result |
| --- | --- |
| Dataverse read proof | Real metadata, row counts, nullability/required levels, column types and lookup statistics above; zero real writes |
| Deterministic regression | `node tests/d365-company-pal.cjs`: hydrate with Dataverse-shaped payloads, queue scope/status, nullable/impossible dates, grouping unknown fields, supplier/product/usage/PAL query links, unknown website state, empty/error states, route refresh and write failure rollback |
| Shared Q&A regression | `node tests/d365-ticket-dates.cjs`: original null-date ordering/privacy/details/empty behavior passes; all embedded scripts compile |
| Normal lists | All three in Orca browser, 1440×1000 and 390×844, final screenshots and snapshots |
| Details / popups | Registration; PAL request modal and direct detail; separate correspondence, linked PAL query; public catalogue preview; desktop and narrow-screen captures |
| Filtering | Company keyword→no matches→clear; unknown-date grouping retains row; PAL exact Status filter retains archived/unknown labels; no default status filter hides archived products |
| Permission | Local officer cannot approve (disabled); local Reviewer mock attempts the established patch and receives failure without a local state change |
| Empty vs failed reads | `fixture=empty`, `error`, `permission`; per-main-entity notices and separate related-read failure |
| Loading | `fixture=loading` deliberately delays the synthetic WebApi; no seed fallback |
| Responsive | No document overflow at 390px; grids/process bars can scroll locally; modal comparison table remains visible and modal contents scroll to actions |
| Funding/Q&A isolation | Funding renderer and existing permissions/adapters are retained; Q&A linked-case href generation is corrected for explicit PAL/DR lookups. Shared changes are the explicit-hash refresh correction, additive product lookup in funding-item query, and additive PAL ticket resolution/dispatch. Q&A date regression passes. |

Evidence directory: `.local/ui-evidence/`. `ref-*.txt/json` are initial actual-reference click traces; `final-local-*.png/json` are final candidate captures; `final-reference-*.png/json` include original reference and explicitly injected empty states; `interaction-*.json` records search/group/permission/mock-write checks. Screenshots are local artifacts, not tracked delivery files. Historical captures without the `final-` prefix are discovery evidence and may show earlier code.

Direct local URLs (all `fixture=normal` links are **synthetic**, never real Sandbox read proof):

- `http://127.0.0.1:4398/d365ops.html?fixture=normal&data=companies`
- `http://127.0.0.1:4398/d365ops.html?fixture=normal&data=pal`
- `http://127.0.0.1:4398/d365ops.html?fixture=normal&data=palreq`
- `http://127.0.0.1:4398/d365ops.html?fixture=normal&data=companies#/d/company/registration-1`
- `http://127.0.0.1:4398/d365ops.html?fixture=normal&data=palreq#/d/palreq/request-1`
- `http://127.0.0.1:4398/d365ops.html?fixture=normal&data=palreq#/d/palcase/request-1`

Replace `normal` with `empty`, `error`, `permission`, `relations-error`, or `loading` for explicit acceptance states. Without `fixture`, the local WR uses its real access path and reports unavailable reads; it never substitutes sample data.
