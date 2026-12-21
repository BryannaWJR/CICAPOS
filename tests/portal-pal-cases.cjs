const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html'), 'utf8');
const section = (from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));
const loader = section('function ensurePalRequests(', 'function dPalReq(');
const hydrate = section('async function portalHydratePal(', 'async function portalHydrateInternal(');
const apply = section('function dvApplyPalLive(', 'async function dvRetrieve(');
function setup() {
  const vendor='00000002-2222-4222-8222-222222222222';
  let rows = [{cicapos_palapplicationid:'live-pal', cicapos_name:'PAL-TEST-001', cicapos_productname:'Safety camera', cicapos_status:1, _cicapos_applicantid_value:vendor}];
  const ctx = {
    UI: {palLive:true}, S:{pal:[], palApps:[], apps:[], masters:{}}, console,
    dvAvailable:() => false, dvCanWrite:() => true, dvCompanyKey:id => id,
    // This existing renderer test receives a verified scope; the real gate and
    // account transport are exercised in portal-pal-readback.cjs.
    palAccess:async()=>({accountId:vendor}),palStill:()=>true,workflowGuid:value=>value===vendor?vendor:'',
    palCatFromNote:() => 'ACT', dvOpt:(r,k) => r[k], DV_PAL_ST:{1:'Submitted'},
    save() {}, render() {}, palInit() {}, dvMapPalProduct:r => r,
    portalRows:async url => url.includes('cicapos_palapplications?') ? rows : [],
  };
  vm.createContext(ctx);
  vm.runInContext(apply + hydrate + loader, ctx);
  return {ctx, setRows(value) {rows = value;}};
}
(async () => {
  const {ctx, setRows} = setup();
  // Entry must fetch cases even if the catalogue was already hydrated.
  await ctx.ensurePalRequests();
  assert.equal(ctx.S.palApps[0].ref, 'PAL-TEST-001');
  assert.equal(ctx.UI.palRequestsLoaded, true);
  assert.equal(ctx.UI.palRequestsError, '');
  Object.assign(ctx, {
    dShell: (area, toolbar, body) => toolbar + body, C: (label, action) => action,
    viewHead: title => title, company: () => ({nameEn:'Vendor'}), esc: String,
    fmtD: value => value || '', dot: String, rule: () => 6, subgrid: () => '',
    nb: (type, text) => text,
    grid: (name, cols, records) => records.map(record => cols.map(col => col.v(record)).join(' ')).join('\n'),
  });
  vm.runInContext(section('function dPalReq()', '/* ---------- inspections ---------- */'), ctx);
  const rendered = ctx.dPalReq();
  assert.match(rendered, /PAL-TEST-001/);
  assert.match(rendered, /Safety camera/);
  assert.match(rendered, /data-act="palReqOpen" data-id="live-pal"/);

  setRows([{cicapos_palapplicationid:'new-pal', cicapos_name:'PAL-TEST-002', cicapos_status:1,_cicapos_applicantid_value:'00000002-2222-4222-8222-222222222222'}]);
  await ctx.ensurePalRequests(true);
  assert.equal(ctx.S.palApps[0].ref, 'PAL-TEST-002');
  const draft = {id:'draft', _localId:'draft-alias', status:'Draft',companyId:'00000002-2222-4222-8222-222222222222'};
  ctx.S.palApps.push(draft);
  setRows([]);
  await ctx.ensurePalRequests(true);
  assert.equal(ctx.S.palApps.length, 1, 'Empty server response clears old cases and preserves each local draft once');
  assert.equal(ctx.S.palApps[0].id, 'draft');
  setRows(null);
  await ctx.ensurePalRequests(true);
  assert.match(ctx.UI.palRequestsError, /could not be loaded/);
  assert.equal(ctx.UI.palRequestsLoaded, false);
  assert.equal(ctx.S.palApps[0].id, 'draft', 'Permission failure must not erase local drafts');
  let release;
  ctx.portalHydratePal = () => new Promise(resolve => {release = resolve;});
  const pending = ctx.ensurePalRequests(true);
  assert.equal(ctx.UI.palRequestsLoading, true);
  assert.equal(ctx.ensurePalRequests(true), undefined, 'Concurrent refresh is suppressed');
  release(true);
  await pending;
  assert.equal(ctx.UI.palRequestsLoading, false);
  assert.ok(html.includes("C('Refresh', 'palRequestsRefresh'"));
  assert.ok(html.includes('palRequestsRefresh() { return ensurePalRequests(true); }'));
  assert.ok(html.includes('function dPalReq() { if (!UI.palRequestsError) ensurePalRequests();'));
  console.log('PASS: PAL entry loading, forced refresh, empty results, draft preservation, permission errors, and concurrent refresh');
})().catch(error => {console.error(error); process.exitCode = 1;});
