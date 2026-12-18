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

The script detects or installs .NET 8, runs the tests, prepares compact inline JavaScript without changing source files, builds the plugins and deployment tool, signs in using a Microsoft device code, and publishes the changes. Follow the terminal instructions to complete sign-in and MFA on the first run or when the cached session expires. Use a Microsoft work account with deployment permissions in the target environment, not an in-app demo account. Authentication is cached under `.local/auth/`.

Requirements: macOS/Linux, Python 3, Node.js with npm, Git, and network access. curl is required for HTTPS preflight and automatic SDK installation. The JavaScript formatter is installed automatically under `.local/deploy-tools/`.

Target: `https://org1f690222.crm5.dynamics.com`. The deployer updates the existing site; it does not provision a new environment or import every solution/table/YAML file.

Before cloud writes, the deployer checks Dataverse HTTPS connectivity and validates the final serialized Flow content (including existing metadata and the AI bootstrap) against the 1,048,576-character field limit. This is a text limit, not a UTF-8 byte limit. If the normal route fails, it resolves the public Dataverse address over HTTPS and verifies a temporary, process-local route through your HTTP/HTTPS proxy (or a direct connection). TLS certificate validation remains enabled; system DNS and proxy settings are unchanged. If neither route works, it stops before deployment. Cloud writes are never automatically replayed.

Published content includes the plugin assembly, AI Custom API and related permissions, Flow / Header / Home / Register HTML, portal CSS, the logo when present, and `cicapos_d365ops.html`, followed by Dataverse customization publishing. Local uncommitted changes are included. A failed deployment may leave partial updates; check the logs before retrying.

The D365 resource and sitemap are required existing Sandbox targets. Before writes, the deployer verifies the organization, app ID/unique name, and the recorded sitemap/resource IDs and names; missing or ambiguous targets stop deployment. Only `v` parameters on the exact `$webresource:cicapos_d365ops.html` routes change, using the SHA-256 of the uploaded HTML bytes. Identical HTML keeps the same revision. A resource or sitemap update failure stops deployment and reports possible partial updates.

Before any writes, the deployer also reads each verified sitemap/resource ID with both published and editable-definition requests. Their stored XML/content must match exactly, including when the HTML revision already matches. Saved unpublished changes, missing or ambiguous responses, or an unsuccessful editable read stop deployment; resolve those changes explicitly before retrying. No-draft responses containing the published definition are accepted.

Unit tests run without live AI credentials. CSS and logo files use the enhanced Power Pages file column and are downloaded again to verify their contents. Concurrent runs are rejected, and interrupted authentication cache writes cannot truncate the previous cache.

The current AI integration stores the keys in Dataverse and also injects them into the portal HTML, where browser users can read them. Do not commit credentials or authentication caches.

After deployment, open `/flow/` and **Cmd+Shift+R** to refresh. Verify the updated pages, logo, application submission, officer queue, and AI features.

## Local checks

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
