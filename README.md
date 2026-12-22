# CICAPOS / CITF portal

CIC **Construction Innovation and Technology Fund (CITF)** bidding prototype: company portal (Power Pages) + officer workspace + Dynamics 365 back office, with live **D.Nova** OCR/Chat for document and form checks.

This is a **demo**, not production. Okta / iAM Smart are simulated. Passwords below are demo-only.

---

## Environments

| What | URL |
|---|---|
| Portal (use this) | https://site-9m48j.powerappsportals.com/flow/ |
| Dataverse org | https://org1f690222.crm5.dynamics.com |
| D365 ops UI | CIC Operation Platform → Funding Applications (`cicapos_d365ops.html`) |

Entry page: `/flow/#/p/home` (company sign-in). Officers use the **same** page with an officer email, then land on `#/p/internal` (or disbursement / finance routes).

There are **two** “signed in” layers:

1. **Power Pages / Microsoft** — dark bar, e.g. “Signed in as System Administrator”. Needed because the site is private. This is **not** a CITF demo persona.
2. **Demo SPA** — CITF header (Carmen, Mandy, …). This is what the tables below describe.

---

## Demo password

**All in-app demo accounts:** `Passw0rd!`

Company Portal demo account: `company.admin.preview@example.com` / `Passw0rd!`, listed in the existing Demo Accounts card. It follows the same browser POC login scope as the other demo accounts, belongs to Harbour Build, and opens `#/p/hub` after normal password sign-in; existing accounts keep their original landing pages. Current local preview: `http://127.0.0.1:4382/flow/#/p/home`. See [Company Portal mapping and limitations](docs/company-portal.md).

---

## Company / applicant accounts

Sign in at `/flow/#/p/home`.

| Email | Name | Role | Company | Notes |
|---|---|---|---|---|
| `carmen.lau@harbourbuild.example.com` | Carmen Lau | Company Admin | Harbour Build Engineering Limited | Can submit CITF applications |
| `kenny.wong@harbourbuild.example.com` | Kenny Wong | Company User | Harbour Build | Prepares apps; Admin must endorse |
| `ivan.cheng@kmic.example.com` | Ivan Cheng | Company Admin | Kowloon MiC Solutions | Registration often pending in seed data |
| `grace.ho@smartsite.example.com` | Grace Ho | Company Admin (vendor) | SmartSite | PAL listing, not CITF funding |

**Registration OTP (demo, not a real SMS/email):**

- Email code: `246810`
- Mobile SMS code: `135790`

**iAM Smart:** optional button on the sign-in form; it runs the same demo login, no live IdP.

---

## Officer / internal accounts

Same password `Passw0rd!`. Sign in on the company login page **or** `/flow/#/p/internal`.

| Email | Name | Role | After sign-in |
|---|---|---|---|
| `mandy.chan@cic.example.com` | Mandy Chan | Funding Application Review Officer | `#/p/internal` assigned queue |
| `tony.lee@cic.example.com` | Tony Lee | Funding Application Review Officer | `#/p/internal` |
| `jason.ng@cic.example.com` | Jason Ng | Funding Application Review Officer | `#/p/internal` |
| `kelly.lau@cic.example.com` | Kelly Lau | PAL Application Vetting Officer | PAL cases (also `#/p/internal` shell) |
| `winnie.ho@cic.example.com` | Winnie Ho | Disbursement Review Officer | `#/d/drs` |
| `peter.yip@cic.example.com` | Peter Yip | Approver / Reviewer | `#/p/internal` (sees all) |
| `eric.lam@cic.example.com` | Eric Lam | Finance Department | `#/d/payments` |
| `admin@cic.example.com` | Admin | Administrator | `#/p/internal` (all applications) |

**Sign out** from internal view must return to **company** login (`#/p/home`), not the officer-only form.

D365 “Signed in as” dropdown (Mandy / Kelly / …) is the **CRM shell** persona switch, separate from portal officer login.

---

## What to test (short)

1. **Company:** Carmen → new funding application → fill objective / plan (AI on blur) → supporting docs → Review & Submit.
2. **Signed form:** Download PDF (also saves `*-ApplicationForm-signed.pdf`). Upload the **signed sample** to pass AI. A catalogue / NAR1 / random file must be **flagged**, not green.
3. **Submit:** Company Admin + declarations + signed form that passed AI.
4. **Officer:** Mandy / Jason / Tony → `#/p/internal` queue of submitted cases.
5. **Hard refresh** after every deploy: **Cmd+Shift+R** on `/flow/`.

Persona cheat sheet page (if published): `/demo/`.

---

## Repository map

| Path | Role |
|---|---|
| `portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html` | **Canonical SPA** (UI + routing + most AI wiring) |
| `portal/.../web-templates/header/Header.webtemplate.source.html` | Power Pages header / boot overlay |
| `portal/.../web-files/citf-ai-assist.js` | Shared AI client (also inlined in Flow HTML) |
| `solution/CICAPOS/src/WebResources/cicapos_d365ops.html` | D365 operation platform page (**not** auto-copied from Flow) |
| `plugins/CICAPOS.Plugins/` | Dataverse plugins + `cicapos_AiAssist` |
| `plugins/CICAPOS.Register/` | Deploy / register CLI |
| `plugins/CICAPOS.Plugins.Tests/` | Unit tests |
| `docs/ai-assist.md` | D.Nova keys and Custom API |
| `docs/CICAPOS-Portal-Deploy-Guide.pdf` | Deploy guide (简体) |
| `docs/CICAPOS-Portal-Deploy-Guide-zh-HK.pdf` | Deploy guide (香港繁體) |

`citf-app.js` is often **too large** to upload; do not rely on it. Put behaviour in the Flow webpage copy.

---

## Deploy to the existing environment

**Git push does not update the portal.** Configure `.env.local` in the repository root:

```dotenv
NOVA_API_KEY='your Chat key'
NOVA_OCR_API_KEY='your OCR key'
CICAPOS_USERNAME='your Microsoft work account'
```

If the file does not exist, run `./deploy.sh` once to create it from `.env.deploy.example`, then fill in the values. The file is ignored by Git and restricted to the current user.

Deploy with one command:

```bash
./deploy.sh
```

The script builds and tests locally, compares a frozen source snapshot with the last verified release for this target, then authenticates and deploys only the changed supported components. Staged, unstaged and untracked source changes are included. A push does not advance the deployment baseline. Ordinary deployments need no component flags and do not call the legacy `--ai-deploy` or `PublishAll` path.

On the first migration, explicitly identify the commit that was **actually verified as deployed**, rather than a commit that was only pushed:

```bash
./deploy.sh --deployed-baseline <last-verified-deployed-commit>
```

This option declares the source baseline; it does not claim that a Git ref proves cloud state. Live three-way comparisons still reject conflicts. For the first backend change, also provide `--deployed-backend-sha256 <SHA256-of-verified-cloud-assembly-bytes>`; subsequent successful releases retain that hash. If the previously deployed source or assembly hash is unknown, stop and establish those inputs from deployment records/readback. The tool never guesses HEAD or origin/main. Once a verified target receipt exists, ordinary --deployed-baseline overrides are rejected; a pushed revision cannot replace deployment history. A successful scoped release records the declared baseline plus verified changes in private, ignored `.local/releases/verified.json`. Keep that target-bound receipt with the checkout. Failed or partial releases never advance it.

Inspect source selection without authentication, network calls or deployment:

```bash
./deploy.sh --plan --deployed-baseline <last-verified-deployed-commit>
```

This is a source plan, not a cloud preflight or a deployment. Normal deployment additionally performs all live preflights before its first write.

Requirements: macOS/Linux, Python 3, Git, Node.js/npm and .NET 8 (installed locally if needed). Native portal changes and Flow identity checks also require Microsoft's Power Platform CLI (`pac`). On first use, authenticate PAC to the same environment with `pac auth create --environment https://org1f690222.crm5.dynamics.com --deviceCode`. The SDK uses Microsoft device sign-in/MFA on its first run and caches credentials privately under `.local/auth/`. Routine runs use cached sessions. Use an authorized Microsoft work account, not a demo persona.

Supported scopes and boundaries:

| Source change | Actual deployment |
|---|---|
| PAC model 2 portal forms/metadata, permissions, settings, pages, templates, snippets, lists, links and identified web files | Fresh same-environment PAC export, typed GUID and route validation, three-way merge, delta upload, fresh full-tree readback |
| Flow copy HTML | PAC identity proof plus SDK serialization preserving live metadata, conditional content update and SDK readback |
| Existing Apps HTML Web Resource | All writable business fields checked for unrelated drafts, conditional update and targeted Web Resource PublishXml in one transaction, published/editable readback |
| Existing plugin implementation, including AI API implementation | Existing signed assembly only; stable version/token and registered plugin type/API binding checks; conditional assembly update and readback |
| Existing target AppModuleSiteMap XML | Blocked before authentication: a supported binding between published member business-field versions and parent App CAS has not been established; use the separately reviewed single-App Designer path |

The target app/sitemap tables support optimistic concurrency in the independently observed environment, but the member table has no componentstate column and the official published member response does not expose its other business-field versions. Matching typed/physical member IDs and empty app definition columns do not prove those versions are bound to the App CAS token. Automated sitemap publication is therefore explicitly blocked by filename before authentication. The prototype transaction is fenced even for an old serialized plan. Changing AppModule wrapper properties, API schemas/registrations, table schemas, deleting components, adding backend objects, or changing unrecognized deployment files is unsupported and reported by file. Portal stubs without typed identities or payload owners are also blocked. Flow copy and Flow metadata/payload migrations cannot be combined in one release. These boundaries never trigger a whole solution import or full rewrite.

Before writes, the tool checks Dataverse HTTPS connectivity and uses the existing process-local DNS/proxy fallback with certificate validation. It changes no OS proxy/DNS settings. PAC staging comes from one immutable export snapshot, retains both manifests with complete typed component tracking coverage, and is checked across every file; permission filenames may change between exports, so comparisons use typed GUIDs. A single hash-sealed native snapshot contains the original and proposed bytes plus the plan. After SDK preflight, immediately before upload and after upload, the actual staging tree and plan must still match it. Readback expectations come from this frozen snapshot, never from the upload directory. A second fresh export and SDK row versions detect prewrite drift. PAC has no atomic conditional upload primitive: the final export closes the detectable drift window, but an external edit racing the PAC upload remains a provider limitation.

Flow publication uses an immutable `citf-field-checks-<hash-prefix>.js` dependency. The source remains `citf-field-checks.js`; the packer binds the published filename and full hash to those exact bytes. A release creates and reads back the new file before conditionally switching Flow, preserving the previous file for pages using the old version. Existing versioned files are verified and reused, never overwritten. Changes to the original Web File metadata remain unsupported. Upload failure stops the page switch and retains the pending journal for reconciliation.

Every selected SDK object is preflighted before any selected domain is written. Web Resource updates use SDK row-version concurrency and a targeted publish in the same transaction. The app publication prototype remains blocked until the missing member version binding is proven; it does not use a sitemap GUID as a PublishXml scope. Apps HTML updates do not alter sitemap cache parameters.

A stage failure stops later work, performs read-only recovery where possible, records completed scopes and ambiguous outcomes under `.local/releases/run-*/`, and retains `.local/releases/pending.json`. Writes are never automatically retried; the SDK client also explicitly sets MaxRetryCount=0. Inspect the report and readback; when the cloud state has been reconciled, explicitly start a new run with `./deploy.sh --resume-report <pending-report-SHA256>` using the hash printed by the next attempted run. The entire preflight runs again. This is not a promise that a failed transaction succeeded, and no success marker is advanced on failure.

Unit tests use synthetic fixtures and fake transports without live AI keys. The current AI integration embeds keys into Flow HTML, where browser users can read them; private deployment payloads and credentials must remain untracked. After a verified release, refresh the relevant UI to check its business behavior.

## Local checks

The packer uses pinned LZ-String 1.5.0 to pool long SPA strings losslessly inside the isolated script. Runtime HTML, CSS, labels and shared APIs retain their values; the decoder uses no eval or external runtime. YAML 2.8.2 is also pinned for native identity checks. Startup/state parity and the final C# serializer capacity check run against the actual publication artifact.

Run all deployment checks without signing in or changing the cloud environment:

```bash
./deploy.sh --check
```

Checks install and load pinned Acorn 8.19.2 and Terser 5.51.4 before the portal tests, and explicitly run `tests/d365-ticket-dates.cjs` in both check and deployment modes. Incomplete local tool installations are rebuilt using npm's download cache. Check mode needs no local credentials.

The deployment copy uses Terser to compact JavaScript, shorten identifiers and prefer single quotes to reduce JSON escaping. Shared script globals and explicit `window` APIs retain their names; HTML, CSS and Liquid remain unchanged. The checks compare complete original/prepared script execution and verify the actual C# serializer, including metadata and bootstrap headroom. The local packer reserves 16,384 characters; deployment still checks the final content with the site's real metadata before writes. The [Dataverse `powerpagecomponent.content` reference](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/reference/entities/powerpagecomponent#content) specifies `MaxLength = 1048576`.

To check only network connectivity and the automatic fallback, without signing in or publishing:

```bash
./deploy.sh --network-check
```

---

## Caveats

- **Always hard-refresh** after deploy. If copy still looks old, you are on cache.
- **Authentication failures:** check the Microsoft tenant/app permissions and complete the device-code sign-in and MFA. A failed command does not confirm a successful deployment.
- **NOVA keys:** the deployment script requires both keys by default. Use `?ai=demo` for local AI demo behavior.
- **Demo data** lives in `localStorage` key `cic-apos-proto-v3`. Use in-app **Reset demo data** if accounts/apps look wrong. Submitted cases may also come from Dataverse.
- **Power Pages private site:** testers need an invite / Microsoft login to *see* the site, then use demo emails inside the SPA.
- **Do not treat `.example.com` accounts as real CIC/Okta users.**
- **Signed-form AI:** filename-only upload is invalid; the file bytes are checked (signature, chop, match to this application). Catalogue / user-manual files must fail.
- **Two HTML trees:** editing Flow does not update `cicapos_d365ops.html`. Change both if the CRM shell should match.
- **Officer Sign out** must go to `#/p/home` (company login), not `#/p/internal`.
- Keys (`ak-` / `sk-`) must not be committed. `citf-nova.local.js` is gitignored.

---

## AI (D.Nova)

See [docs/ai-assist.md](docs/ai-assist.md).
(Demo is using Bryanna'acc Ai)
| Use | Key |
|---|---|
| Chat / form quality | `NOVA_API_KEY` (`ak-`) |
| OCR / uploads | `NOVA_OCR_API_KEY` (`sk-`) |

Custom API: `cicapos_AiAssist` — `prefill` | `validate_upload` | `validate_form` | `suggest` | `summarize`.

---

## Licence / audience

Internal CIC APOS bidding demo (Deloitte). Not for production CITF operations.
