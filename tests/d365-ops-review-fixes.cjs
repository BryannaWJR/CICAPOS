// Item 78 review fixes: run real renderers/handlers with isolated synthetic data and downloads.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const acorn = require('../.local/deploy-tools/node_modules/acorn');
const html = fs.readFileSync('solution/CICAPOS/src/WebResources/cicapos_d365ops.html','utf8');
const declarations = new Map(), methods = new Map();
for (const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  new vm.Script(script);
  function actions(object) { for (const p of object.properties) if (p.key && p.key.name) methods.set(p.key.name,(p.method ? 'function' : '') + script.slice(p.value.start,p.value.end)); }
  for (const n of acorn.parse(script,{ecmaVersion:'latest'}).body) {
    if (n.type === 'FunctionDeclaration') declarations.set(n.id.name,script.slice(n.start,n.end));
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.name && d.init) {
      declarations.set(d.id.name,n.kind+' '+script.slice(d.start,d.end)+';');
      if (d.id.name === 'A' && d.init.type === 'ObjectExpression') actions(d.init);
    }
    const e=n.expression;
    if (e && e.type === 'CallExpression' && e.callee.type === 'MemberExpression' && e.callee.object.name === 'Object' && e.callee.property.name === 'assign' && e.arguments[0]?.name === 'A' && e.arguments[1]?.type === 'ObjectExpression') actions(e.arguments[1]);
  }
}
const downloads=[], modals=[], notices=[], writes=[], messages=[];
let role='Finance Department', masked=false, live=true, form={};
const ctx=vm.createContext({
  S:{companies:{},apps:[],drs:[],tickets:[],pal:[],team:[],reportSched:[],sec:{perm:{'Finance Department':['-----','V----','V----','V-E-A'],Officer:['-----','VCE--','V----','-----'],Denied:['-----','-----','-----','-----']},coi:[]}},
  UI:{sel:{},tkTab:'fq',dvReads:{drs:{state:'ready'},items:{state:'ready'},schemes:{state:'ready'},pays:{state:'ready'},apps:{state:'ready'},tickets:{state:'ready'}}},console,
  now:()=>new Date('2026-12-21T00:00:00Z'),uid:()=> 'synthetic-formal-query',
  inCrmShell:()=>live,persona:()=>role,isAdminD:()=>role==='Administrator',isFinance:()=>['Finance Department','Administrator'].includes(role),canSee:()=>!masked,meD:()=> 'Synthetic Officer',
  toast:x=>notices.push(x),modal:x=>modals.push(x),saveFile:(name,content)=>downloads.push({name,content}),save:()=>{},closeModal:()=>{},render:()=>{},email:(...x)=>messages.push(x),formData:()=>form,alertTo:()=>{},
  dvWrite:async(...x)=>writes.push(x),
  document:{getElementById:()=>({textContent:''})},
  dShell:(key,cmd,body)=>cmd+body,C:(label,act,data,opts)=>`<button data-act="${act}" ${opts?.dis?'disabled':''}>${label}</button>`,SEP:'',
  ico:()=>'',nb:(key,text)=>text,dot:x=>x||'Unknown',pill:x=>x||'Unknown',
  opsInit:()=>{},preSubmit:()=>false,grantOf:a=>a.grant||0,SCHEMES:[{code:'ACT'}],
  openLoad:()=>0,daysTo:()=>30,pledgeDate:()=> '2027-01-01',addDays:d=>d,REPORTS:[],
  dr:id=>ctx.S.drs.find(d=>d.id===id),maskAcct:()=> 'MASKED',
});
const names=['MODULES','PERM0','FLS','canSee','esc','pad','fmtD','fmtDT','money','sum','tkTime','tkLast','tkUpdated','tkOldest','tkAge','TK_SLA_DAYS','company','app','tks','tkCase','tkStaffCaseLink','opsDate','opsRelated','opsParent','opsFunding','opsTicketParent','opsTicketCompany','opsAmount','opsClaimValue','opsClaim','opsPaymentState','opsPendingPayments','opsMayViewPayments','opsPaymentCsv','opsPaidTotal','opsFundingCodes','opsAggregateNotice','opsPaymentMonth','opsPaymentDate','opsFormalQueries','dPayments','dPaymentsLive','dTickets','dTicketsLive','dDrsLive','dDrLive','repData','dReports','grid','viewHead','formHead','bpfBar','daysSince','sec','subgrid','kv','DV_APP_ST','dvStatusCode','dvRowId','persistFundingStatus','log','setStatus','opsQueryIdentity','opsQueryCaller','opsQueryCoiAllowed','opsQueryCoiState','opsQueryCoiNotice','opsQueryScope','opsQueryVisible','opsQueryParent','palUserId','tkPendingCic','opsPendingQueryCount'];
vm.runInContext(names.map(n=>{assert.ok(declarations.has(n),n);return declarations.get(n);}).join('\n'),ctx);
vm.runInContext('var A={' + ['qSave','bankFile','payCsv','finSign','payH2H','importPaid'].map(key=>key+':'+methods.get(key)).join(',') + '};',ctx);
vm.runInContext(html.slice(html.indexOf('const OPS_INSPECTION_OPEN ='),html.indexOf('\ntry { load();',html.indexOf('const OPS_INSPECTION_OPEN ='))),ctx);
const run=s=>vm.runInContext(s,ctx);
run("S.sec.perm=JSON.parse(JSON.stringify(PERM0)); S.sec.fls=JSON.parse(JSON.stringify(FLS));");
const request=(id,amount=1250)=>({id,ref:'DR-'+id,appId:'funding-1',_live:true,status:'Approved',type:'First instalment',claimedAmount:amount,lines:[{claim:500}],payments:[],queries:[],officer:'',history:[],docs:[]});
const payment=(id,status,amount=300,extra={})=>({id,ref:'REF-'+id,status,amount,on:'2026-12-20T00:00:00Z',code:'SYN-BANK',acct:'SYN-ACCOUNT',name:'Synthetic Payee',part:'Synthetic transfer',...extra});
ctx.S.apps=[{id:'funding-1',ref:'FUND-SYNTHETIC-1',companyId:null,schemes:['ACT'],status:'Approved',grant:2000,queries:[],history:[],officer:'',items:[]}];
const dr=request('one');ctx.S.drs=[dr];
const paid=payment('paid','Paid',200), eligible=payment('signed','Finance signed off',300);
let firstCsv,firstBank;
for(const reverse of [false,true]) {
  dr.payments=reverse?[eligible,paid,eligible]:[paid,eligible,eligible];
  dr.pay=payment('POISON-FIRST','Paid',99999);dr.status=reverse?'Paid':'Approved';
  ctx.A.payCsv();ctx.A.bankFile();
  const csv=downloads.at(-1).content, bank=modals.at(-1);
  assert.match(csv,/"signed","Finance signed off"/);assert.doesNotMatch(csv,/REF-paid|POISON|99999/);
  assert.equal((csv.match(/REF-signed/g)||[]).length,1,'duplicate payment IDs appear once');
  assert.equal((bank.match(/REF-signed/g)||[]).length,1);assert.doesNotMatch(bank,/REF-paid|POISON|99999/);
  if(firstCsv) {assert.equal(csv,firstCsv,'CSV does not depend on response order or DR workflow');assert.equal(bank,firstBank);}
  firstCsv=csv;firstBank=bank;
  assert.match(run('dPayments()'),/Finance signed off/);assert.doesNotMatch(run('dPayments()'),/99999|POISON-FIRST/);
}
for(const status of ['Paid','Compiled','Sent to bank','Failed','Unknown','',null]) {
  dr.payments=[payment('non-export',status)];const before=downloads.length, bankBefore=modals.length;
  ctx.A.payCsv();ctx.A.bankFile();assert.equal(downloads.length,before,status);assert.equal(modals.length,bankBefore,status);
  assert.match(run('dPayments()'),/data-act="payCsv" disabled/);
}
for(const amount of [null,undefined,NaN,0,-1]) {
  dr.payments=[payment('invalid-amount','Finance signed off',amount)];if(amount===undefined)dr.payments[0].amount=undefined;
  const before=downloads.length;ctx.A.payCsv();assert.equal(downloads.length,before,'cannot export unknown/nonpositive amount');
}
dr.payments=[eligible,{...eligible,amount:301}];assert.equal(run('opsPendingPayments(false).length'),0,'conflicting duplicates are not resolved by response order');
dr.payments=[eligible,{...eligible,id:'{SIGNED}'}];assert.equal(run('opsPendingPayments(false).length'),1,'case/braced identity variants are not counted twice');
dr.payments=[payment('','Finance signed off',300)];assert.equal(run('opsPendingPayments(false).length'),0,'an unidentifiable record cannot be exported');
dr.payments=[eligible];const fieldRoles=ctx.S.sec.fls[0][1];ctx.S.sec.fls[0][1]=[];const maskedCount=downloads.length;ctx.A.payCsv();ctx.A.bankFile();assert.equal(downloads.length,maskedCount);assert.match(run('dPayments()'),/Masked/);assert.doesNotMatch(run('dPayments()'),/SYN-ACCOUNT/);ctx.S.sec.fls[0][1]=fieldRoles;
role='Denied';assert.doesNotMatch(run('dPayments()'),/REF-signed|SYN-ACCOUNT/);ctx.A.payCsv();assert.equal(downloads.length,maskedCount);role='Finance Department';
ctx.UI.dvReads.pays={state:'error'};ctx.A.payCsv();assert.equal(downloads.length,maskedCount);ctx.UI.dvReads.pays={state:'ready'};
dr.payments=[payment('missing-bank','Finance signed off',300,{acct:undefined})];const bankBefore=modals.length;ctx.A.bankFile();assert.equal(modals.length,bankBefore,'unavailable bank fields cannot compile a bank file');
dr.payments=[eligible,paid];dr.status='Paid';
const financeBefore=JSON.stringify(ctx.S);for(const action of ['finSign','payH2H','importPaid'])ctx.A[action]();assert.equal(JSON.stringify(ctx.S),financeBefore,'unconnected finance commands cannot mutate DR status or simulate a transfer');
assert.equal(run('repData("Disbursement status").rows[0][4]'),1250);assert.match(run('dDrsLive()'),/HK\$1,250/);assert.match(run('dDrLive(S.drs[0])'),/HK\$1,250/);
dr.lines=[];assert.equal(run('repData("Disbursement status").rows[0][4]'),1250,'successful empty lines do not erase the header total');
dr.claimedAmount=0;assert.equal(run('repData("Disbursement status").rows[0][4]'),0);assert.equal(run('opsClaim(S.drs[0])'),'HK$0');
dr.claimedAmount=null;assert.equal(run('repData("Disbursement status").rows[0][4]'),'Unknown');assert.equal(run('opsClaim(S.drs[0])'),'–');dr.claimedAmount=1250;
assert.equal(run('opsPaidTotal(S.drs)'),200,'paid summaries use the paid payment amount, not claimed total or lines');
dr.payments=[paid,paid,eligible];assert.equal(run('opsPaidTotal(S.drs)'),200,'repeated paid IDs are counted once');
assert.equal(run('repData("Fund utilisation by category").rows[0][3]'),200);
ctx.UI.repRole='Disbursement Officer';assert.match(run('dReports()'),/Paid this month<\/small><b>HK\$200/);
dr.payments=[payment('old','Paid',50,{on:'2026-11-20T00:00:00Z'})];assert.equal(run('opsPaidTotal(S.drs,true)'),0);dr.payments[0].on=null;assert.equal(run('opsPaidTotal(S.drs,true)'),null);
dr.payments=[payment('unknown-amount','Paid',null)];assert.equal(run('opsPaidTotal(S.drs)'),null);dr.payments=[payment('unknown-state','',100)];assert.equal(run('opsPaidTotal(S.drs)'),null);
const workload=JSON.stringify(run('repData("Officer workload")')),palReport=JSON.stringify(run('repData("Pre-approved List statistics")'));
dr.lines=[{claim:777}];assert.equal(JSON.stringify(run('repData("Officer workload")')),workload);assert.equal(JSON.stringify(run('repData("Pre-approved List statistics")')),palReport);
// Existing qSave -> existing setStatus -> mocked real persistence; no reload or hydrate.
role='Funding Application Review Officer';ctx.S.apps[0].status='Submitted';ctx.S.apps[0]._live=true;ctx.S.apps[0].queries=[];
form={f:'Synthetic budget clarification',q:'Synthetic formal question from qSave',due:null};ctx.A.qSave({dataset:{id:'funding-1'}});
assert.equal(ctx.S.apps[0].queries.length,1);assert.equal(writes.length,1,'existing Funding status adapter is still invoked against the mock');
assert.match(run('dTickets()'),/Synthetic formal question from qSave/);assert.match(run('dTickets()'),/#\/d\/app\/funding-1\/qa/);assert.match(run('dTickets()'),/Cloud formal funding requests have not been loaded/);
ctx.S.tickets.push({id:'generic',ref:'GENERIC-CASE-QUERY',caseType:'Funding',caseId:'funding-1',subject:'Generic case query is not formal',status:'Open',msgs:[]});
assert.doesNotMatch(run('dTickets()'),/GENERIC-CASE-QUERY|Generic case query is not formal/);
ctx.S.sec.coi=[{appRef:'FUND-SYNTHETIC-1',officer:'Synthetic Officer'}];assert.doesNotMatch(run('dTickets()'),/Synthetic formal question from qSave/);ctx.S.sec.coi=[];
role='Denied';assert.doesNotMatch(run('dTickets()'),/Synthetic formal question from qSave/);role='Finance Department';assert.match(run('dTickets()'),/Synthetic formal question from qSave/);
ctx.UI.dvReads.apps={state:'error',denied:true};assert.doesNotMatch(run('dTickets()'),/Synthetic formal question from qSave/);ctx.UI.dvReads.apps={state:'ready'};assert.match(run('dTickets()'),/Synthetic formal question from qSave/);
// P2: aggregate dependencies survive an empty failed join, and use the Hong Kong month.
const aggregateEvidence=[];
const savedApps=ctx.S.apps,savedDrs=ctx.S.drs,savedReads=structuredClone(ctx.UI.dvReads),savedNow=ctx.now;
ctx.UI.repRole='Disbursement Officer';
const financeValue=()=>run('dReports()').match(/Paid this month<\/small><b>(.*?)<\/b>/)[1];
const schemeValue=()=>run('repData("Fund utilisation by category").rows[0][3]');
for(const [drState,payState] of [['loading','loading'],['error','error'],['ready','error'],['error','ready']]) {
  for(const denied of [false,true]) {
    ctx.S.drs=[];ctx.UI.dvReads.drs={state:drState,count:0,denied};ctx.UI.dvReads.pays={state:payState,count:0,denied};
    assert.equal(run('opsPaidTotal(S.drs,true)'),null);assert.equal(financeValue(),'–');assert.equal(schemeValue(),'Unknown');
    aggregateEvidence.push({drState,payState,denied,finance:financeValue(),scheme:schemeValue()});
  }
}
ctx.UI.dvReads.drs={state:'ready',count:0};ctx.UI.dvReads.pays={state:'ready',count:0};ctx.S.drs=[];
assert.equal(run('opsPaidTotal(S.drs,true)'),0);assert.equal(financeValue(),'HK$0');assert.equal(schemeValue(),0,'two successful empty reads confirm zero');
const aggregateDr=request('aggregate');aggregateDr.payments=[payment('aggregate-paid','Paid',200)];ctx.S.drs=[aggregateDr];
ctx.UI.dvReads.drs={state:'ready',count:1};ctx.UI.dvReads.pays={state:'ready',count:1};
ctx.S.apps=[{id:'funding-1',ref:'FUND-SYNTHETIC-1',schemes:['ACT'],status:'Approved',grant:2000,queries:[],items:[]}];
for(const key of ['apps','items','schemes']) {
  for(const state of ['loading','error']) {
    ctx.UI.dvReads[key]={state,denied:state==='error'};
    assert.equal(run('opsPaidTotal(S.drs,true)'),200,'all-payment total does not need '+key);
    assert.equal(financeValue(),'HK$200');assert.equal(schemeValue(),'Unknown','scheme grouping needs '+key);
  }
  ctx.UI.dvReads[key]={state:'ready'};
}
ctx.S.apps=[];assert.equal(financeValue(),'HK$200');assert.equal(schemeValue(),'Unknown','a missing funding parent is not filtered into a false zero');
ctx.S.apps=[{id:'funding-1',ref:'FUND-SYNTHETIC-1',schemes:[],status:'Approved',grant:2000,queries:[],items:[]}];assert.equal(schemeValue(),'Unknown');
ctx.S.apps[0].schemes=['BIM'];assert.equal(schemeValue(),0,'a confirmed other scheme is outside ACT');
ctx.S.apps[0].schemes=['ACT'];ctx.S.apps[0].status='Submitted';assert.equal(schemeValue(),0,'the existing scheme report includes approved parents only');
ctx.UI.dvReads.items={state:'error'};ctx.UI.dvReads.schemes={state:'loading'};assert.equal(schemeValue(),0,'a known non-approved parent needs no speculative scheme read');ctx.UI.dvReads.items={state:'ready'};ctx.UI.dvReads.schemes={state:'ready'};ctx.S.apps[0].status='Approved';
ctx.UI.dvReads.pays.count=2;assert.equal(financeValue(),'–');assert.equal(schemeValue(),'Unknown','an unmatched payment cannot be hidden by the DR join');ctx.UI.dvReads.pays.count=1;
ctx.UI.dvReads.drs.count=2;assert.equal(financeValue(),'–');ctx.UI.dvReads.drs.count=1;
aggregateDr.payments[0].amount=0;ctx.S.apps=[];assert.equal(financeValue(),'HK$0');assert.equal(schemeValue(),0,'known paid zero needs no speculative scheme assignment');aggregateDr.payments[0].amount=200;
ctx.S.apps=[{id:'funding-1',ref:'FUND-SYNTHETIC-1',schemes:['ACT'],status:'Approved',grant:2000,queries:[],items:[]}];
for(const [on,month,expected] of [
  ['2026-12-01T00:30:00+08:00','2026-12',200],['2026-11-30T16:30:00Z','2026-12',200],
  ['2026-11-30T23:30:00+08:00','2026-11',0],['2026-12-31T16:30:00Z','2027-01',0],
  ['2026-12-01','2026-12',200],['2026-11-30','2026-11',0],['2026-12-20T00:00:00.1234567Z','2026-12',200],
  [null,null,null],['',null,null],['invalid',null,null],['2026-02-30',null,null],['2026-12-01T00:30:00',null,null]
]) {
  aggregateDr.payments[0].on=on;ctx.dateInput=on;
  assert.equal(run('opsPaymentMonth(dateInput)'),month);assert.equal(run('opsPaidTotal(S.drs,true)'),expected);
  assert.equal(financeValue(),expected==null?'–':expected===0?'HK$0':'HK$200');
  assert.equal(schemeValue(),200,'all-time scheme amount does not depend on a payment date');
  aggregateEvidence.push({on,month,finance:financeValue(),display:run('opsPaymentDate(dateInput)'),scheme:schemeValue()});
}
aggregateDr.payments[0].on='2026-12-01T00:30:00+08:00';ctx.now=()=>new Date('2026-11-30T16:30:00Z');
assert.equal(financeValue(),'HK$200','the current month also uses the Hong Kong calendar');assert.equal(run('opsPaymentDate(S.drs[0].payments[0].on)'),'01/12/2026');
ctx.S.apps=savedApps;ctx.S.drs=savedDrs;ctx.UI.dvReads=savedReads;ctx.now=savedNow;
fs.mkdirSync('.local/item78-aggregate-fixes',{recursive:true});fs.writeFileSync('.local/item78-aggregate-fixes/aggregate-evidence.json',JSON.stringify(aggregateEvidence,null,2)+'\n');
// Prototype handler behavior remains on its original branch.
live=false;const prototype=request('prototype');prototype._live=false;prototype.status='DR approved – pending transfer';prototype.pay={code:'SYN',acct:'PROTOTYPE',name:'Prototype',amount:10,ref:'LEGACY-REFERENCE',part:'Prototype'};ctx.S.drs=[prototype];ctx.A.payCsv();assert.match(downloads.at(-1).content,/LEGACY-REFERENCE/);ctx.A.bankFile();assert.match(modals.at(-1),/LEGACY-REFERENCE/);
assert.equal(run('repData("Disbursement status").rows[0][4]'),500,'prototype report retains line-sum semantics');
const evidence={downloads:downloads.filter(x=>/REF-signed/.test(x.content)),bankPreview:firstBank,mockedFundingStatusWrites:writes,assertions:'PASS: payment identity/status/order/dedup/role/read boundaries; header vs lines/zero/unknown; paid metrics and aggregate read completeness/Hong Kong month boundaries in actual reports; existing qSave/current-session formal visibility and permissions; prototype branches preserved'};
fs.mkdirSync('.local/item78-review-fixes',{recursive:true});fs.writeFileSync('.local/item78-review-fixes/production-handler-evidence.json',JSON.stringify(evidence,null,2)+'\n');
console.log(evidence.assertions);
