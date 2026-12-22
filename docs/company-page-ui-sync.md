# My Company UI synchronization

Scope: `/flow/#/p/company` and its profile/users/docs tabs. Reference: `https://cinder-zinc-jade-blaze.grok.me/` and the adjacent prototype's `public/citf.html`.

The earlier UI work exists: `c7fa281` (2026-12-17) aligned applicant screens, and `2177750` (2026-12-18) added the separate `/p/hub` Company Portal. The `vCompany`/profile/users/documents renderer group is unchanged between `2177750`, `155d57c`, `1a01976` and `4e42da4`; the later rollback did not replace this group. The presentation gate from `2177750` enabled the new company-page header only for vendors, leaving applicants on the old text-logo/header branch. Shared `citf-portal.css` also forces different header, button and form styling in Power Pages.

This correction adds a `company-ui` presentation boundary around the existing renderer and applies the reference's matching company-page rules within that boundary. Applicant and vendor company pages use the same reference header treatment. Original inline sizing and state colours retain precedence. Data values, account counts, route targets, form controls, action identifiers, save/invite/entitlement/upload handlers and permission checks remain in place. The Company Portal module at `/p/hub` is separate.

Validation is restricted to this page: packed-script syntax/capacity; identical ASTs for 11 company action/permission definitions; desktop/mobile appearance and profile/users/docs navigation. No overall test suite or `deploy.sh --check` is part of this change. Publication uses the existing Flow-only conditional update and readback path, with a guard rejecting any other deployment scope.
