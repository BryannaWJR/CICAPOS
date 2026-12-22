// Run: node tests/d365-company-pal.cjs. Uses the same local Acorn parser as existing tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const acorn = require(process.env.ACORN_PATH || '../.local/deploy-tools/node_modules/acorn');
const fixtures = require('./fixtures/d365-company-pal.cjs');
const [u1,u2] = fixtures.systemuser.map(u => u.systemuserid);
const html = fs.readFileSync('solution/CICAPOS/src/WebResources/cicapos_d365ops.html','utf8');
const decl = new Map();
for (const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  new vm.Script(script);
  for (const n of acorn.parse(script,{ecmaVersion:'latest'}).body) {
    if (n.type === 'FunctionDeclaration') decl.set(n.id.name,script.slice(n.start,n.end));
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.name && d.init) decl.set(d.id.name,n.kind+' '+script.slice(d.start,d.end)+';');
  }
}
let failure = '', empty = false, writes = [], queries = {}, controls = [];
const ctx = vm.createContext({
  S:{masters:{schemes:[]},apps:[]}, UI:{sel:{},dvLive:{counts:{}}},console,
  now:() => new Date('2026-12-21T00:00:00Z'),uid:()=>'synthetic-id',
  dvWaitForXrm:async()=>({}),dvApplySignedInUser:()=>{},dvElevateAdmin:async()=>{},dvLoadUsers:async()=>{},dvAvailable:()=>true,dvBindXrm:()=>true,
  dvRetrieveKey:async(k,q)=>{queries[k]=q;return k===failure?{entities:[],__err:'synthetic read denied'}:{entities:empty?[]:JSON.parse(JSON.stringify(fixtures[vm.runInContext('DV_KEY_ENTITY',ctx)[k]]||[]))};},
  toast:()=>{},render:()=>{},closeModal:()=>{},
  dvWrite:async(...args)=>{writes.push(args);if(failure==='write')throw Error('denied');},
  C:(label,act,data,opts)=>`<button data-act="${act}" ${opts?.dis?'disabled':''} ${Object.entries(data || {}).map(([k,v]) => `data-${k}="${v}"`).join(' ')}>${label}</button>`,SEP:'',
  nb:(key,text)=>`<div>${text}</div>`,ico:()=>'',rule:()=>6,
  inCrmShell:()=>true,isOfficer:()=>true,isApprover:()=>ctx.approver || false,
  palReqView:()=>'',dr:id=>ctx.S.drs.find(d=>d.id===id),
  govButtons:()=>'',govSection:()=>'',citfParticulars:()=>'',
  dShell:(on,cmd,body)=>cmd+body,
  location:{hash:'#/d/company/registration-1',href:'http://localhost/d365ops.html',search:''},
  document:{querySelectorAll:()=>controls,documentElement:{classList:{add(){}}},body:{classList:{add(){}}}},applyHash:()=>{},getWrDataParam:()=> 'companies'
});
const names=['esc','pad','fmtD','fmtDT','money','sum','dvSeq','DV_KEY_ENTITY','DV_CO_ST','DV_APP_ST','DV_DR_ST','DV_PAL_ST','DV_CQ_ST','PAL_STATUS','dvFmt','dvOpt','dvStatusCode','dvLoadUsers','mkFundingItem','dvHydrate','company','app','tkCase','tkStaffCaseLink','tkTime','tkDate','tkLast','tkUpdated','tkNewest','tkRows','opsDate','ageBand','registrationRows','opsReadNotice','dCompanyLive','palLiveRequestBody','dPalCorrespondence','grid','viewHead','formHead','bpfBar','sec','kv','subgrid','daysSince','vStatus','dVetQueue','dCompanies','dCompany','palInit','dPal','dPalReq','dPalCase','opsPatchPal','opsPalChange','opsRestorePalControls','palMaySetStatus','palStatusSelect','palOfficerSelect','palUserId','palOfficerDirectory','opsQuestionComposer','dPalTicket','persistPalStatus','dvRowId','dataParamToRoute','initPaneMode'];
for (const name of names) assert.ok(decl.has(name),name);
vm.runInContext(names.map(n=>decl.get(n)).join('\n'),ctx);
ctx.dot = ctx.pill = x=>String(x||'–');
const run = code=>vm.runInContext(code,ctx);
(async()=>{
  assert.equal(await run('dvHydrate({silent:true})'),true);
  assert.equal(run('registrationRows().length'),2,'accounts are excluded from registration scope');
  assert.equal(run('Object.keys(S.companies).length'),4,'account placeholders remain available to shared callers');
  assert.equal(run('S.companies["registration-1"].status'),'Pending Vetting','Dataverse Under review maps into the review queue');
  assert.equal(run('S.pal[0].apps'),1);
  assert.equal(run('S.pal[0].vendors[0]'),'Synthetic Supplier Account');
  assert.equal(run('S.palApps[0].palId'),'product-1');
  assert.equal(run('S.palApps[0].submittedOn'),null,'createdon cannot impersonate submittedon');
  assert.equal(run('S.tickets[0].caseType'),'PAL');
  assert.equal(run('tkCase(S.tickets[0]).ref'),'PAL-SYNTHETIC-1');
  assert.equal(run('S.tickets.find(t=>t.id==="query-dr").caseType'),'Disbursement');
  for(const [id,route] of [['query-1','palcase/request-1'],['query-funding','app/funding-1'],['query-dr','dr/dr-1']]) {
    assert.match(run(`tkStaffCaseLink(S.tickets.find(t=>t.id==="${id}"))`),new RegExp('href="#/d/'+route+'"'));
  }
  assert.doesNotMatch(run('tkStaffCaseLink(S.tickets.find(t=>t.id==="query-missing"))'),/href|undefined|null/);
  assert.match(run('dPalTicket(S.tickets[0])'),/href="#\/d\/palcase\/request-1"/);
  assert.match(run('dPalTicket(S.tickets[0])'),/data-h="#\/d\/palcase\/request-1"/);
  assert.doesNotMatch(run('dPalTicket(S.tickets.find(t=>t.id==="query-missing"))'),/href=|palcase\/missing-request/);
  assert.match(run('dPalTicket(S.tickets.find(t=>t.id==="query-missing"))'),/data-h="#\/d\/tickets"/);
  assert.equal(run('S.palApps[0].officerId'),u1,'hydration retains the exact case-handler lookup identity');
  const before=JSON.stringify(ctx.S);
  run('palInit()');
  assert.equal(JSON.stringify(ctx.S.pal),JSON.stringify(JSON.parse(before).pal),'no seed enrichment of live items');
  assert.equal(run('S.pal[0].web.state'),null,'Listed does not imply publication');
  assert.equal(run('ageBand(S.companies["registration-1"])'),'');
  for(const date of [null,'2026-02-30','bad']) {ctx.testDate=date;assert.equal(run('opsDate(testDate,true)'),'–');}
  assert.doesNotMatch(run('dCompanies()'),/Synthetic Applicant Account|NaN|1970|Invalid Date/);
  for (const group of ['age','risk','type']) {
    ctx.UI.cq.group=group;
    assert.match(run('dCompanies()'),/Synthetic Registration Limited/,'unknown values remain visible when grouped by '+group);
  }
  ctx.UI.cq.group='';
  ctx.UI.sel.coAll=true;
  assert.doesNotMatch(run('dCompanies()'),/Synthetic Applicant Account/);
  assert.match(run('dCompany("registration-1")'),/Unavailable|unavailable/);
  assert.doesNotMatch(run('dCompany("registration-1")'),/✓ Email OTP|confirmation emailed|Registration submitted via/);
  assert.match(run('dCompany("account-1")'),/Not found/);
  assert.match(run('dPal()'),/Synthetic Archived Equipment/,'no default filter hides archived products');
  assert.doesNotMatch(run('dPal()'),/Published|AI video analytics|As listed in the approved/);
  assert.match(run('dPalReq()'),/Correspondence|Open messages/);
  assert.match(run('palLiveRequestBody(S.palApps[0])'),/HK\$100[\s\S]*HK\$125/);
  assert.match(run('dPalCorrespondence("request-1")'),/Synthetic clarification/);
  assert.match(run('dPalCorrespondence("missing")'),/unavailable/);
  for(const key of ['cos','pal','palApps']) {
    failure=key;await run('dvHydrate({silent:true})');
    const page={cos:'companies',pal:'pal',palApps:'palreq'}[key];
    assert.match(run(`opsReadNotice("${page}")`),/could not be loaded/);
    assert.equal(ctx.UI.dvReads[key].state,'error');
  }
  failure='items';await run('dvHydrate({silent:true})');
  assert.equal(run('S.pal[0].apps'),null,'relation read failure is not zero usage');
  failure='';empty=true;await run('dvHydrate({silent:true})');
  assert.equal(ctx.UI.dvReads.cos.state,'ready');assert.equal(run('opsReadNotice("companies")'),'');
  assert.match(run('dPalReq()'),/No PAL applications/);
  empty=false;await run('dvHydrate({silent:true})');
  ctx.record=ctx.S.palApps[0];
  failure='write';assert.equal(await run('opsPatchPal(record,{status:"Listed"},{cicapos_status:542400008})'),false);
  assert.equal(ctx.record.status,'Under review','failed write cannot report local success');
  failure='';assert.equal(await run('opsPatchPal(record,{status:"Listed"},{cicapos_status:542400008})'),true);
  assert.equal(ctx.record.status,'Listed');assert.equal(writes.length,2);
  ctx.record.status='Under review';ctx.record.officer='Synthetic Officer';ctx.record.officerId=u1;
  controls=[{dataset:{act:'palStatus',id:ctx.record.id},value:'Listed'},{dataset:{act:'palOfficer',id:ctx.record.id},value:u2}];
  ctx.statusControl=controls[0];ctx.officerControl=controls[1];ctx.UI.dvUsers=fixtures.systemuser.map(u=>({id:u.systemuserid,name:u.fullname}));ctx.UI.dvUsersState='ready';
  assert.match(run('palOfficerSelect(record)'),/Directory entry 1/);
  assert.match(run('palOfficerSelect(record)'),/Directory entry 2/);
  assert.match(run('palOfficerSelect(record)'),new RegExp('value="'+u1+'" selected'));
  controls[1].value=u2;await run('opsPalChange("palOfficer",officerControl)');
  assert.equal(ctx.record.officerId,u2,'same-name second user retains its own GUID');
  assert.equal(writes.at(-1)[3]['cicapos_casehandlerid@odata.bind'],'/systemusers('+u2+')');
  controls[1].value=u1;await run('opsPalChange("palOfficer",officerControl)');
  assert.equal(ctx.record.officerId,u1);
  const attempted=writes.length;
  for(const target of ['Listed','Approved','Rejected']) {
    controls[0].value=target;await run('opsPalChange("palStatus",statusControl)');
    assert.equal(writes.length,attempted,'officer cannot PATCH decision '+target);
    assert.equal(controls[0].value,'Under review');
  }
  assert.match(run('palStatusSelect(record)'),/<option\s+disabled>Listed/);
  assert.doesNotMatch(run('dPalCase(record.id)'),/Active for less than one day/);
  assert.match(run('dPalCase(record.id)'),/unknown duration/);
  for(const status of ['Rejected','Unknown status','Verified']) {
    ctx.companyCase={...ctx.S.companies['registration-1'],status};
    assert.doesNotMatch(run('dCompanyLive(companyCase)'),/CompanyID issued/);
  }
  controls[0].value='Assigned';await run('opsPalChange("palStatus",statusControl)');
  assert.equal(ctx.record.status,'Assigned','officer retains nonterminal status updates');
  ctx.approver=true;controls[0].value='Listed';await run('opsPalChange("palStatus",statusControl)');
  assert.equal(ctx.record.status,'Listed','reviewer retains decision updates');
  ctx.record.status='Under review';ctx.decisionControl={dataset:{id:ctx.record.id,r:'Approved'}};
  await run('opsPalChange("palDecide",decisionControl)');
  assert.equal(ctx.record.status,'Listed','reviewer button and status handler share the approved mapping');
  ctx.record.status='Under review';failure='write';controls[0].value='Assigned';
  await run('opsPalChange("palStatus",statusControl)');assert.equal(controls[0].value,'Under review');
  controls[1].value=u2;await run('opsPalChange("palOfficer",officerControl)');assert.equal(controls[1].value,u1);
  ctx.usersFailApi={WebApi:{retrieveMultipleRecords:async()=>{throw Error('synthetic user read denied');}}};
  await run('dvLoadUsers(usersFailApi)');controls[1].value=u2;
  const beforeUserFailure=writes.length;await run('opsPalChange("palOfficer",officerControl)');
  assert.equal(writes.length,beforeUserFailure);assert.equal(controls[1].value,u1);
  assert.match(run('palOfficerSelect(record)'),/selected disabled>Synthetic Officer \(directory unavailable\)/);
  assert.doesNotMatch(run('palOfficerSelect(record)'),new RegExp('value="'+u2+'"'));
  ctx.UI.dvUsersState='ready';failure='';
  let settle;ctx.dvWrite=()=>new Promise(resolve=>{settle=resolve;});
  controls[0].value='Assigned';const pending=run('opsPalChange("palStatus",statusControl)');
  controls[0].value='Submitted';await run('opsPalChange("palStatus",statusControl)');assert.equal(controls[0].value,'Under review');
  settle();await pending;assert.equal(controls[0].value,'Assigned','pending request applies newest saved value after blocked rapid retry');
  ctx.dvWrite=async()=>{throw Error('synthetic subsequent failure');};controls[0].value='Submitted';
  await run('opsPalChange("palStatus",statusControl)');assert.equal(controls[0].value,'Assigned','later failure cannot restore stale pre-success value');
  let finishOfficer, officerAttempts=0;
  ctx.dvWrite=()=>{officerAttempts++;return new Promise(resolve=>{finishOfficer=resolve;});};
  controls[1].value=u2;const officerPending=run('opsPalChange("palOfficer",officerControl)');
  controls[1].value=u1;await run('opsPalChange("palOfficer",officerControl)');
  assert.equal(officerAttempts,1);assert.equal(controls[1].value,u1);
  finishOfficer();await officerPending;assert.equal(ctx.record.officerId,u2);assert.equal(controls[1].value,u2);
  ctx.dvWrite=async()=>{officerAttempts++;throw Error('synthetic officer retry failure');};controls[1].value=u1;
  await run('opsPalChange("palOfficer",officerControl)');assert.equal(controls[1].value,u2,'officer rollback uses latest saved GUID');
  const beforeInvalid=officerAttempts;
  for(const value of ['Synthetic Officer','invalid-id','33333333-3333-4333-8333-333333333333']) {
    controls[1].value=value;await run('opsPalChange("palOfficer",officerControl)');assert.equal(controls[1].value,u2);
  }
  assert.equal(officerAttempts,beforeInvalid,'names and unknown/invalid GUIDs cannot be written');
  ctx.dvWrite=async(...args)=>{writes.push(args);};controls[1].value='';await run('opsPalChange("palOfficer",officerControl)');
  assert.equal(ctx.record.officerId,'');assert.equal(controls[1].value,'');assert.equal(writes.at(-1)[3].cicapos_casehandlerid,null,'existing clear lookup operation remains supported');
  const originalOfficer=fixtures.cicapos_palapplication[0]._cicapos_casehandlerid_value;
  fixtures.cicapos_palapplication[0]._cicapos_casehandlerid_value=u2;await run('dvHydrate({silent:true})');
  assert.equal(run('S.palApps[0].officerId'),u2);
  assert.match(run('palOfficerSelect(S.palApps[0])'),new RegExp('value="'+u2+'" selected'));
  await run('persistPalStatus(S.palApps[0],{assign:true})');
  assert.equal(writes.at(-1)[3]['cicapos_casehandlerid@odata.bind'],'/systemusers('+u2+')','legacy PAL persistence also uses the GUID instead of first same-name match');
  fixtures.cicapos_palapplication[0]._cicapos_casehandlerid_value=originalOfficer;
  assert.match(queries.cos,/_cicapos_accountid_value/);assert.match(queries.pal,/_cicapos_vendorid_value/);
  assert.match(queries.palApps,/_cicapos_preapprovedproductid_value/);assert.match(queries.tickets,/_cicapos_palapplicationid_value/);
  run('initPaneMode()');assert.equal(run('CUR'),'#/d/company/registration-1','refresh preserves explicit record route');
  ctx.location.hash='';run('initPaneMode()');assert.equal(run('CUR'),'#/d/companies');
  console.log('PASS: real-shaped hydrate, registration scope/status, nullable dates, product/vendor/usage/request/query links, unknown publication, normal/empty/error states, refresh routes and write failure rollback; all scripts compile.');
})().catch(e=>{console.error(e);process.exitCode=1;});
