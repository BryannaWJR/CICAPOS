// Run every original/prepared script in order against the same offline browser model.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { prepare } = require('../scripts/prepare-flow.cjs');
const source = fs.readFileSync(path.join(__dirname, '../portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html'), 'utf8');
const scripts = html => [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => /src="\/citf-field-checks(?:-[0-9a-f]{16})?\.js\?/.test(m[0]) ? fs.readFileSync(path.join(__dirname,'../portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js'),'utf8') : m[1]);
const outsideScripts = html => html.replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2').replace(/citf-field-checks-[0-9a-f]{16}\.js/g,'citf-field-checks.js');

function browser(html, hostCode = '') {
  const nodes = new Map(), local = new Map(), session = new Map(), errors = [];
  function element() {
    return { innerHTML: '', textContent: '', style: { setProperty() {} }, dataset: {},
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      querySelectorAll: () => [], querySelector: () => null, addEventListener() {},
      setAttribute() {}, appendChild() {}, removeChild() {}, closest: () => null };
  }
  const storage = data => ({ getItem: k => data.get(k) ?? null,
    setItem: (k,v) => data.set(k, String(v)), removeItem: k => data.delete(k) });
  const document = { body: element(), head: element(), documentElement: element(), readyState: 'complete',
    getElementById(id) { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); },
    querySelectorAll: () => [], querySelector: () => null,
    addEventListener() {}, createElement: element };
  const location = { hash: '#/p/home', search: '?ai=demo', hostname: 'localhost',
    href: 'http://localhost/flow/#/p/home', pathname: '/flow/' };
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : ['2026-12-18T00:00:00Z'])); }
    static now() { return Date.parse('2026-12-18T00:00:00Z'); }
  }
  const math = Object.create(Math); math.random = () => 0.123456789;
  const c = { document, location, localStorage: storage(local), sessionStorage: storage(session),
    Date: FixedDate, Math: math, URL, URLSearchParams, Blob, TextEncoder, TextDecoder,
    console: { log() {}, warn() {}, error(...e) { errors.push(e.map(String).join(' ')); } },
    navigator: {}, history: { replaceState(_s, _t, url) { location.hash = url; } },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    addEventListener() {}, removeEventListener() {}, scrollTo() {},
    fetch() { errors.push('Network forbidden in packaging regression'); throw new Error(errors.at(-1)); } };
  c.window = c; c.parent = c; c.top = c;
  vm.createContext(c);
  if (hostCode) vm.runInContext(hostCode, c);
  for (const script of scripts(html)) vm.runInContext(script, c, { timeout: 10000 });
  function snapshot() {
    assert.deepEqual(errors, [], 'No script startup/render errors');
    return JSON.parse(JSON.stringify({ route: location.hash, ui: c.UI,
      local: [...local], nodes: [...nodes].map(([id,n]) => [id,n.innerHTML,n.textContent]),
      actions: Object.keys(c.A).sort(), after: c.__citfAfter }));
  }
  function form(values) {
    const fields = Object.entries(values).map(([name,value]) => ({ name, value, type: 'text', dataset: {} }));
    const f = { dataset: {}, querySelectorAll: () => fields, querySelector: () => null };
    return { dataset: {}, closest: () => f };
  }
  return { c, snapshot, form };
}

(async () => {
  const output = await prepare(source);
  const companionHash=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname,'../portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js'))).digest('hex');
  assert.ok(output.includes('/citf-field-checks-'+companionHash.slice(0,16)+'.js?v='+companionHash),'Publish an immutable dependency URL with the full hash pin');
  assert.equal(fs.readFileSync(path.join(__dirname, '../.local/deploy/Flow.html'), 'utf8'), output,
    'Exercise exactly the artifact passed to CICAPOS_FLOW_HTML, not just an in-memory copy');
  assert.equal(outsideScripts(output), outsideScripts(source), 'All HTML, CSS and Liquid retained byte for byte');
  assert.equal(scripts(output).length, scripts(source).length);
  assert.ok(JSON.stringify({ copy: output }).length + 16384 <= 1048576);
  const original = browser(source), compact = browser(output);
  const same = () => assert.deepEqual(compact.snapshot(), original.snapshot());
  same();
  const hosted = browser(output, 'var t="Power Pages host";');
  hosted.snapshot();
  assert.equal(hosted.c.t, 'Power Pages host', 'Packed SPA does not redeclare or overwrite host globals');
  hosted.c.A.login(hosted.form({ email: 'carmen.lau@harbourbuild.example.com', pw: 'Passw0rd!' }));
  assert.equal(hosted.c.location.hash, '#/p/citf');
  hosted.c.A.signOut(); hosted.c.go('#/p/register');
  assert.equal(hosted.c.location.hash, '#/p/register');
  assert.match(hosted.c.document.getElementById('app').innerHTML, /<form/);
  const configScript = scripts(source)[0];
  for (const [value, ready] of [['true', 'true'], ['false', 'false'], ['Liquid error: Value cannot be null.\nParameter name: key', 'false']]) {
    const ctx = { document: { querySelector: () => ({ getAttribute: name => name === 'data-host' ? 'connected' : value }) } };
    ctx.window = ctx; vm.createContext(ctx); vm.runInContext(configScript, ctx);
    assert.equal(ctx.CITF_WORKFLOW_HOST, 'connected'); assert.equal(ctx.CITF_NATIVE_CASE_READY, ready);
  }
  for (const email of ['company.admin.preview@example.com', 'carmen.lau@harbourbuild.example.com',
    'grace.ho@smartsite.example.com', 'mandy.chan@cic.example.com', 'kelly.lau@cic.example.com',
    'winnie.ho@cic.example.com', 'eric.lam@cic.example.com']) {
    for (const b of [original, compact]) b.c.A.login(b.form({ email, pw: 'Passw0rd!' }));
    same();
    for (const b of [original, compact]) b.c.A.signOut();
    same();
  }
  for (const b of [original, compact]) b.c.A.login(b.form({ email: 'company.admin.preview@example.com', pw: 'wrong' }));
  same();
  // A Power Pages hostname must retain the restored POC pages after the rollback.
  for (const b of [original, compact]) {
    b.c.location.hostname = 'site-9m48j.powerappsportals.com';
    b.c.A.login(b.form({email:'carmen.lau@harbourbuild.example.com',pw:'Passw0rd!'}));
    b.c.go('#/p/messages');
    assert.match(b.c.document.getElementById('app').innerHTML, /Chat Topics/);
    assert.doesNotMatch(b.c.document.getElementById('app').innerHTML, /Open your saved questions and CIC answers/);
    b.c.A.signOut();
    b.c.A.login(b.form({email:'grace.ho@smartsite.example.com',pw:'Passw0rd!'}));
    assert.match(b.c.document.getElementById('app').innerHTML, /Pre-approved List/);
    assert.doesNotMatch(b.c.document.getElementById('app').innerHTML, /current supplier view could not be verified/);
    b.c.A.signOut();
  }
  same();
  // The fallback script uses global go; the AI bootstrap uses window.CitfAi.
  assert.equal(typeof compact.c.go, 'function');
  assert.equal(typeof compact.c.CitfAi.saveNovaConfig, 'function');
  // A cross-block global call and an explicit window API must survive independently minified blocks.
  const fixture = await prepare('<script>function crossBlock(v){return v+1} window.exposed=function(x){return x*2}</script><script>window.answer=crossBlock(window.exposed(20))</script>');
  const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
  scripts(fixture).forEach(s => vm.runInContext(s, ctx));
  assert.equal(ctx.answer, 41);
  const privateGlobals = await prepare('<script>const firstPrivate=3;window.readFirst=()=>firstPrivate</script><script>const secondPrivate=7;window.readSecond=()=>secondPrivate</script>');
  const globals = {}; globals.window = globals; vm.createContext(globals);
  scripts(privateGlobals).forEach(s => vm.runInContext(s, globals));
  assert.equal(globals.readFirst(), 3);
  assert.equal(globals.readSecond(), 7);
  const duplicateSource = '<script>window.before=version();function version(){return 1}window.middle=version();function version(){return 2}window.after=version()</script><script>window.previous=version();function version(){return 3}window.latest=version()</script>';
  const run = html => { const c = {}; c.window = c; vm.createContext(c); scripts(html).forEach(s => vm.runInContext(s,c)); return [c.before,c.middle,c.after,c.previous,c.latest]; };
  const duplicateOutput = await prepare(duplicateSource);
  assert.deepEqual(run(duplicateOutput), run(duplicateSource), 'Keep last-declaration hoisting and separate-script execution semantics');
  assert.deepEqual(run(duplicateOutput), [2,2,2,3,3]);
  const hoistedSource='<script>if(window.enabled){var nestedGlobal=8}const {value:sharedBinding}={value:5}</script><script>window.result=nestedGlobal+sharedBinding</script>';
  const hoistedOutput=await prepare(hoistedSource), hoisted={enabled:true};hoisted.window=hoisted;vm.createContext(hoisted);
  scripts(hoistedOutput).forEach(s=>vm.runInContext(s,hoisted));assert.equal(hoisted.result,13,'Preserve block-hoisted var and destructured cross-script bindings');
  console.log(`PASS prepared Flow: ${JSON.stringify({copy:output}).length} JSON UTF-16 units; unchanged HTML/CSS/Liquid, all script startup, seven login/sign-out routes, invalid login, state/render/action parity and cross-script APIs`);
})().catch(error => { console.error(error); process.exitCode = 1; });
