# Sign-in Header acceptance

Candidate base: `9d130dbd42e3baed785caaae3c9c5738b2565ab3` (HEAD and fresh `origin/main`). Dedicated workspace: `power-pages-sign-in-header`; branch: `S-sandyCC/power-pages-sign-in-header`. Git identity: Sandy / sandywhuang@deloittecn.com.cn. The workspace started clean. No applicable AGENTS.md was found in the project or ancestor directories; README local checks and company/officer login expectations were read.

## Rendering source and parallel boundary

The visible sign-in banner is the SPA header returned by the final `pHeader` in `web-pages/flow/content-pages/Flow.en-US.webpage.copy.html`, with the shared `/citf-portal.css` loaded before Flow's inline styles. `web-templates/header/Header.webtemplate.source.html` supplies the stylesheet and boot overlay, but its body-level banner is hidden by `body.citf-flow > header.p-head`. The Home Liquid guest branch redirects to `/flow/#/p/home`; changing its HTML would not repair this banner.

The reference is the final `pHeader` and effective `.citf-bar` cascade in `/Users/deloitte/ctf/FmkzJyYiyPDCgKtM-grok-workspace/public/citf.html`. Its logo PNG is byte-identical to the repository asset (SHA-256 `1a9394d6fb657f03c6d2a09d4eac42eb43815b42be80ea8115feaa3e595b9feb`). The supplied original screenshot was inspected as the visual brief; it is a cropped, differently sized capture, so new full-page captures use matching viewports and guest state.

The production diff is confined to `web-files/citf-portal.css`. The selector requires a direct `#app > header.citf-bar` containing the existing guest `#/p/register` navigation link. It does not match company, vendor, Company Portal or officer navigation. Existing Flow, Header and Home HTML, auth, routes, translations, inline fallback and startup behavior are unchanged. This avoids the item84 Flow editing conflict entirely.

The final renderer retains its existing `aria-label="CITF home"`. The brand wordmark and full name now stay rendered at all times, including the static boot banner whose native link receives its accessible name from that text. Only the redundant `aria-hidden` decorative mark is hidden. White keyboard focus and hover underlines are explicit. Existing `.on` selection and native anchors remain under the SPA's control; no DOM, routing or accessibility attributes are rewritten.

## Reviewer fallback correction

This candidate supersedes fingerprint `13aeb749b0f18310a1d9bd2299dad46520d628a18a2de4eee958de4dc301fde2`. Browser canvas inspection found that the 254×81 source PNG has 18,245 non-opaque pixels out of 20,574 (minimum alpha 0). A transparent PNG directly over the retained words would show overlapping text, and an independent white CSS backing would still hide the fallback when the image failed. The guest-only `::after` therefore uses a single inline SVG image containing an opaque white rectangle and the exact original PNG bytes. If images fail or are blocked, the entire layer is transparent, exposing real dark text on the white brand box. A browser canvas comparison against the original PNG composited on white returned zero differing channels out of 82,296. The original PNG and all Flow/Header/Home markup remain unchanged.

The inline image adds about 13KB to the shared stylesheet and avoids a new published asset or startup handler. The regression test checks that its embedded PNG bytes exactly equal `citf-logo.png`, so a future logo replacement cannot silently leave this copy stale. Fallback type fits inside the same 54px/46px brand box. The mobile subtitle is explicitly displayed despite the SPA's older mobile hide rule. Forced-colors mode removes the image layer and uses system Canvas/CanvasText colors with automatic brand width.

## Container experiment and effective styles

At 1440px, the reference's actual `.in` width is 1200px with 24px padding: x=120 and logo x=144. A temporary `max-width:none` experiment moved the logo to x=24 and the navigation right edge to 1416 instead of 1296. The candidate keeps the measured centered strategy. Reference-only demo controls were hidden and its sticky top reset to zero in the browser for equal published-page state; no reference source was edited.

| Effective measurement | Reference and candidate, 1440×900 | Reference and candidate, 390×844 |
|---|---|---|
| Header size | 1440×74 | 390×123 |
| Container | x=120, width=1200, padding 10px 24px | x=0, width=390, padding 12px 16px |
| Logo box | x=144, y=10, 160.242×54 | x=16, y=12, 135.156×46 |
| Navigation | x=1084.016, y=15.5, 211.984×43 | x=16, y=68, 358×43 |
| Sign in / Register x | 1084.016 / 1159.188 | 16 / 87.172 |
| Link font / underline | 16px, 600; 3px white on selected link | same |
| Banner background | rgb(11,122,98) | same |

The narrow-screen final reference cascade produces a 20px navigation column gap; the candidate explicitly matches that result rather than the overridden 14px rule. Neither capture has document horizontal overflow. The logo uses its native 254:81 aspect ratio, 46px image height on desktop and 38px on narrow screens, inside the reference's white padded rounded box.

## Verification

| Check | Result |
|---|---|
| Reference/candidate screenshots and computed geometry at both sizes | Captured and visually inspected; header measurements match |
| Register company click | Actual `#/p/register` navigation; Register selected, Sign in unselected |
| Sign in click / logo click | Actual return to `#/p/home` |
| Keyboard | Tab from Sign in reaches Register company; 2px white outline, 3px offset; Enter opens registration |
| Company login | Normal Carmen credentials land on `#/p/citf`; guest CSS selector matches zero elements |
| Signed-in isolation | Every Header descendant's computed color, background, padding, gap and rectangle matches the baseline stylesheet exactly |
| Sign out | Actual company menu Log out returns to guest sign-in |
| `node tests/portal-company.cjs` | PASS (pinned Acorn 8.19.2 installed in this workspace's ignored local tools directory) |
| `node tests/portal-officer-login.cjs` | PASS |
| `python3 -m py_compile tools/preview-header.py` | PASS |
| `node tests/header-fallback-browser.cjs` | PASS: 12 browser states across 1440/390; actual image-blocking CSP, static boot without SPA takeover, visible text fit, native keyboard, real forced-colors emulation |
| `git diff --check` | PASS |

Evidence is in ignored `.local/header-evidence/`: `candidate-1440.png`, `reference-1440.png`, `candidate-390.png`, `reference-390.png`, corresponding `*.styles.json`, actual route/input action results, `keyboard.json`, `signed-in*.json`, and `candidate.json` with the final full file fingerprint. Browser page IDs are stored in `.local/header-capture.py`; the evidence stays in this dedicated workspace.

Reviewer-correction evidence is in `.local/header-fallback-evidence/`: `browser-matrix.json`, `browser-test.log`, `overlay-pixels.json`, `static-no-images-390.png`, `forced-colors-390.png`, and all 12 mode/size screenshots. Each matrix row records text, bounding boxes, image CSP violations, actual `matchMedia('(forced-colors: active)')`, overlay display, document width and keyboard focus results. Static states use browser-enforced `script-src 'none'`, prove `typeof me === 'undefined'`, and locate the native link by its full accessible name. Missing-image states use `img-src 'none'`, including the inline image. Orca supplies the normal/reference captures and an additional `orca-static-no-images-390.png`; its media command does not expose forced colors, so only the supplemental regression matrix uses isolated headless Chromium with Playwright's real forced-colors emulation. All its non-loopback requests and non-GET requests are rejected.

To rerun the supplemental proof after starting the preview:

This is an explicit manual browser check. Its `header-fallback-browser.cjs` name is excluded from deployment's `portal-*.cjs` glob, so clean deployment checks do not require the optional local Playwright install or preview server. The rename exclusion result is recorded in `.local/header-fallback-evidence/rename-glob-check.json`; the renamed manual run is recorded in `renamed-browser-test.log`.

```sh
npm install --prefix .local/header-browser-tools --no-audit --no-fund --ignore-scripts playwright@1.57.0
node .local/header-browser-tools/node_modules/playwright/cli.js install chromium
node tests/header-fallback-browser.cjs
```

## Reviewable preview

Open <http://127.0.0.1:4396/flow/?ai=demo#/p/home>. The kept-open preview terminal is `term_a74df59f-2619-4e3b-b09b-61092bc09256`, running `tools/preview-header.py`. Recreate the server from delivery files with:

```sh
python3 tools/preview-header.py --port 4396 --reference /Users/deloitte/ctf/FmkzJyYiyPDCgKtM-grok-workspace/public/citf.html
```

Use `/flow/?baseline&ai=demo#/p/home` for HEAD CSS and `/reference.html#/p/home` for the design reference. Add `&no-images` and/or `&nojs` to enforce image failure or static boot through response CSP headers. The server is bound to loopback, serves only GET requests, strips the server-only user Liquid block and renders the existing raw SPA. It does not reproduce hosted Power Pages authentication or wrapper injection. Local AI demo mode was used; no cloud configuration, deployment, commit or push was performed.

Independent Engineer review and any required same-candidate deployment precheck remain coordinator-owned. No full `deploy.sh --check` was run by this UI worker. A cloud hard refresh will remain necessary after any separately authorized deployment because the stylesheet URL is unchanged.
