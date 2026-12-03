const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html'), 'utf8');
// Parse every inline script, including code outside the login handlers.
for (const [, script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) new vm.Script(script);
const registry = html.slice(html.indexOf('var PORTAL_OFFICER_ACCOUNTS ='), html.indexOf('(function () {\n  var KEY', html.indexOf('var PORTAL_OFFICER_ACCOUNTS =')));
const internalHandler = html.match(/  internalSignIn: function \(el\) \{([\s\S]*?)\n  \},/)[1];
const loginHandler = html.match(/  login\(el\) \{([\s\S]*?)\n  iamsmart/)[1].replace(/\},\s*$/, '');
const nameFunction = html.slice(html.indexOf('function internalOfficerName()'), html.indexOf('function internalPortalSubmission('));
const listFunction = html.slice(html.indexOf('function internalList()'), html.indexOf('function internalSummary('));
function context() {
  const ctx = { UI: {}, S: {users: []}, formData: value => value, ensureDemoPortalAccounts() {}, toast() {}, render() {}, internalSeesAll() { return false; } };
  ctx.go = route => { ctx.destination = route; };
  vm.createContext(ctx);
  vm.runInContext(registry + nameFunction + listFunction + '\nfunction internalLogin(el) {' + internalHandler + '}\nfunction login(el) {' + loginHandler + '}', ctx);
  return ctx;
}
for (const [email, name, route] of [
  ['kelly.lau@cic.example.com', 'Kelly Lau', '#/p/internal'],
  ['mandy.chan@cic.example.com', 'Mandy Chan', '#/p/internal'],
  ['tony.lee@cic.example.com', 'Tony Lee', '#/p/internal'],
  ['jason.ng@cic.example.com', 'Jason Ng', '#/p/internal'],
  ['peter.yip@cic.example.com', 'Peter Yip', '#/p/internal'],
  ['admin@cic.example.com', 'Admin', '#/p/internal'],
  ['winnie.ho@cic.example.com', 'Winnie Ho', '#/d/drs'],
  ['eric.lam@cic.example.com', 'Eric Lam', '#/d/payments'],
]) {
  for (const method of ['internalLogin', 'login']) {
    const ctx = context();
    ctx[method]({email: ' ' + email.toUpperCase() + ' ', password: 'Passw0rd!', pw: 'Passw0rd!'});
    assert.equal(ctx.destination, route, method + ': ' + email);
    assert.equal(ctx.internalOfficerName(), name);
    ctx.UI.internalSignedOut = true;
    assert.equal(ctx.internalOfficerName(), '');
  }
}
for (const [email, password] of [['kelly.lau@cic.example.com', 'bad'], ['kelly.lau@cic.example.com', ''], ['unknown@example.com', 'Passw0rd!']]) {
  const ctx = context();
  ctx.internalLogin({email, password});
  assert.equal(ctx.destination, undefined);
  assert.match(ctx.UI.internalLoginErr, /not recognised/);
}
const ctx = context();
assert.equal(ctx.portalOfficerRoute('Kelly Lau (PAL Application Review Officer)'), '#/p/internal');
assert.ok(html.includes('PRE-APPROVED LIST'));
assert.ok(html.includes("internalSeesAll() ? internalPalTable()"));
assert.ok(html.includes('enter(form, portalOfficerRoute(OFFICERS[email]))'));
assert.ok(html.includes('CUR = portalOfficerRoute(bootName)'));
console.log('PASS: inline syntax, both login paths, officer routes, invalid credentials, signed-out state, and Kelly internal-route recovery');
