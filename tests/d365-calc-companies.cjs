// Independent minimal calculation-selector regression; no transport or cloud writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const acorn = require('../.local/deploy-tools/node_modules/acorn');
const html = fs.readFileSync('solution/CICAPOS/src/WebResources/cicapos_d365ops.html','utf8');
const declarations = new Map();
for (const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  for (const node of acorn.parse(script,{ecmaVersion:'latest'}).body) {
    if (node.type === 'FunctionDeclaration' && ['calcCompanyId','calcCompanies'].includes(node.id.name))
      declarations.set(node.id.name,script.slice(node.start,node.end));
  }
}
const context = vm.createContext({S:{companies:{},apps:[],palApps:[]}});
vm.runInContext([...declarations.values()].join('\n'),context);
const select = (companies,apps=[],palApps=[]) => {
  context.S={companies,apps,palApps};
  return JSON.parse(vm.runInContext('JSON.stringify(calcCompanies())',context));
};
const registration = {id:'registration-a',_registration:true,accountId:'account-a',status:'Verified',nameEn:'Registered company'};
const placeholder = {id:'account-a',status:'',nameEn:'',_live:true};
// PAL hydration creates this same-account placeholder, but no Funding makes it eligible.
let rows = select({'registration-a':registration,'account-a':placeholder},[],[{id:'pal-only',companyId:'account-a'}]);
assert.equal(rows.length,1,'PAL-only placeholder must not hide the eligible Verified registration');
assert.equal(rows[0].id,'account-a');assert.equal(rows[0].nameEn,'Registered company');
rows = select({'account-a':placeholder,'registration-a':registration},[],[{id:'pal-only',companyId:'account-a'}]);
assert.equal(rows.length,1,'insertion order does not change eligibility');
assert.equal(rows[0].id,'account-a');assert.equal(rows[0].nameEn,'Registered company');
const account = {...placeholder,status:'Verified',nameEn:'Actual account'};
rows = select({'registration-a':registration,'account-a':account});
assert.equal(rows.length,1);assert.equal(rows[0].nameEn,'Actual account','eligible account retains its profile');
rows = select({'registration-a':registration,'account-a':placeholder},[{companyId:'account-a'}]);
assert.equal(rows.length,1,'normal Funding-backed account remains selectable');
assert.equal(rows[0].id,'account-a');assert.equal(rows[0]._registration,undefined);
assert.equal(select({'account-a':placeholder},[],[{companyId:'account-a'}]).length,0,'PAL alone cannot authorize an unverified account');
assert.equal(select({'registration-a':{...registration,status:''},'account-a':placeholder}).length,0,'unknown status cannot acquire Verified eligibility');
rows = select({'registration-a':registration,'account-b':{id:'account-b',status:'Verified',nameEn:registration.nameEn}});
assert.deepEqual(rows.map(c=>c.id),['account-a','account-b'],'same names never merge distinct account IDs');
assert.equal(select({},[{companyId:'account-not-loaded'}]).length,0,'Funding cannot invent an unloaded profile');
console.log('PASS calculation selector: PAL-only Verified registration, placeholder ordering, exact account merge, normal account/Funding and unchanged eligibility boundaries.');
