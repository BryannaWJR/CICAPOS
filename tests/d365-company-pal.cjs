// Run: node tests/d365-company-pal.cjs. Uses the same local Acorn parser as existing tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const acorn = require(process.env.ACORN_PATH || '../.local/deploy-tools/node_modules/acorn');
const fixtures = require('./fixtures/d365-company-pal.cjs');
const [u1,u2] = fixtures.systemuser.map(u => u.systemuserid);
const html = fs.readFileSync('solution/CICAPOS/src/WebResources/cicapos_d365ops.html','utf8');
const decl = new Map(), wrappers = [];
for (const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  new vm.Script(script);
  for (const n of acorn.parse(script,{ecmaVersion:'latest'}).body) {
    if(n.type==='ExpressionStatement' && script.slice(n.start,n.end).startsWith("['palStatus','palOfficer','palDecide'].forEach"))wrappers.push(script.slice(n.start,n.end));
    if (n.type === 'FunctionDeclaration') decl.set(n.id.name,script.slice(n.start,n.end));
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.name && d.init) decl.set(d.id.name,n.kind+' '+script.slice(d.start,d.end)+';');
  }
}
let failure = '', empty = false, writes = [], queries = {}, controls = [], connected = true, storageFail = false, savedStore = null, notices = [];
const ctx = vm.createContext({
  S:{masters:{schemes:[]},apps:[]}, UI:{sel:{},dvLive:{counts:{}}},A:{},console,
  now:() => new Date('2026-12-21T00:00:00Z'),uid:()=>'synthetic-id',
  dvWaitForXrm:async()=>({}),dvApplySignedInUser:()=>{},dvElevateAdmin:async()=>{},dvLoadUsers:async()=>{},dvAvailable:()=>true,dvBindXrm:()=>true,
  dvRetrieveKey:async(k,q)=>{queries[k]=q;return k===failure?{entities:[],__err:'synthetic read denied'}:{entities:empty?[]:JSON.parse(JSON.stringify(fixtures[vm.runInContext('DV_KEY_ENTITY',ctx)[k]]||[]))};},
  toast:(text,error)=>notices.push({text,error:!!error}),render:()=>{},closeModal:()=>{},dvClient:()=>connected ? {WebApi:{}} : null,KEY:'synthetic-pal-demo',
  localStorage:{setItem:(key,value)=>{assert.equal(key,'synthetic-pal-demo');if(storageFail)throw Error('synthetic local save failure');savedStore=JSON.parse(value);}},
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
const names=['esc','pad','fmtD','fmtDT','money','sum','dvSeq','DV_KEY_ENTITY','DV_CO_ST','DV_APP_ST','DV_DR_ST','DV_PAL_ST','DV_CQ_ST','PAL_STATUS','dvFmt','dvOpt','dvStatusCode','dvLoadUsers','mkFundingItem','dvHydrate','company','app','tkCase','tkStaffCaseLink','tkTime','tkDate','tkLast','tkUpdated','tkNewest','tkRows','opsDate','ageBand','registrationRows','opsReadNotice','dCompanyLive','palLiveRequestBody','dPalCorrespondence','grid','viewHead','formHead','bpfBar','sec','kv','subgrid','daysSince','vStatus','dVetQueue','dCompanies','dCompany','palInit','dPal','dPalReq','dPalCase','opsPatchPal','opsDemoPalDecide','opsPalChange','opsRestorePalControls','palMaySetStatus','palStatusSelect','palOfficerSelect','palUserId','palOfficerDirectory','dPalTicket','persistPalStatus','dvRowId','dataParamToRoute','initPaneMode','opsPalConnected','officerSelect','officerOptions','OFFICERS','pal','palFn','PAL_FN','PAL_TECH','PAL_SAFETY','corr','webPush','email','TPL','addDays','opsQueryIdentity','opsQueryCoiAllowed','opsQueryScope','opsQueryVisible','opsQueryParent','opsRelated'];
for (const name of names) assert.ok(decl.has(name),name);
vm.runInContext(names.map(n=>decl.get(n)).join('\n'),ctx);
vm.runInContext(wrappers.join('\n'),ctx);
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
  assert.doesNotMatch(run('dPalCorrespondence("request-1")'),/Synthetic clarification/,'unverified caller and non-GUID parent must not expose live query text');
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
  controls=[{dataset:{act:'palStatus',id:ctx.record.id},value:'Listed'},{dataset:{act:'palOfficer',id:ctx.record.id},value:u2}];
  ctx.statusControl=controls[0];ctx.officerControl=controls[1];ctx.UI.dvUsers=fixtures.systemuser.map(u=>({id:u.systemuserid,name:u.fullname}));ctx.UI.dvUsersState='ready';
  // Actual Xrm stays read-only even when the UI persona is Approver.
  const liveBefore=JSON.stringify(ctx.record);ctx.approver=true;
  for(const key of ['palStatus','palOfficer','palDecide']) {
    ctx.decisionControl={dataset:{id:ctx.record.id,r:'Approved'},value:'Listed'};
    assert.equal(await run(`opsPalChange('${key}',decisionControl)`),false);
    await ctx.A[key](ctx.decisionControl);
  }
  assert.equal(await run('opsPatchPal(record,{status:"Listed"},{cicapos_status:542400008})'),false);
  await run('persistPalStatus(record,{assign:true})');assert.equal(writes.length,0);assert.equal(JSON.stringify(ctx.record),liveBefore);
  assert.match(run('palStatusSelect(record)'),/aria-label="Status" disabled/);assert.match(run('palOfficerSelect(record)'),/aria-label="Officer" disabled/);
  // Losing Xrm cannot reclassify a previously hydrated live row as demo.
  connected=false;ctx.UI.dvLive.on=false;
  assert.equal(await run('opsPatchPal(record,{status:"Listed"},{})'),false);assert.equal(writes.length,0);
  // A separate synthetic offline record: only browser storage, with exact GUIDs.
  ctx.record._live=false;delete ctx.record._dvId;ctx.approver=false;ctx.S.emails=[];ctx.S.masters.templates=[];ctx.S.companies[ctx.record.companyId].contact={name:'Synthetic vendor',email:'vendor@synthetic.invalid'};ctx.S.pal[0]._live=false;
  assert.equal(run('opsPalConnected(record)'),false);
  assert.match(run('palOfficerSelect(record)'),/Directory entry 1/);assert.match(run('palOfficerSelect(record)'),/Directory entry 2/);
  assert.match(run('palOfficerSelect(record)'),new RegExp('value="'+u1+'" selected'));
  controls[1].value=u2;assert.equal(await run('opsPalChange("palOfficer",officerControl)'),true);
  assert.equal(ctx.record.officerId,u2);assert.equal(savedStore.palApps[0].officerId,u2);
  controls[1].value=u1;await run('opsPalChange("palOfficer",officerControl)');assert.equal(ctx.record.officerId,u1);
  for(const target of ['Listed','Approved','Rejected']) {
    controls[0].value=target;assert.equal(await run('opsPalChange("palStatus",statusControl)'),false);assert.equal(controls[0].value,'Under review');
  }
  assert.match(run('palStatusSelect(record)'),/<option\s+disabled>Listed/);
  assert.doesNotMatch(run('dPalCase(record.id)'),/Active for less than one day/);assert.match(run('dPalCase(record.id)'),/unknown duration/);
  controls[0].value='Assigned';await run('opsPalChange("palStatus",statusControl)');assert.equal(ctx.record.status,'Assigned');
  ctx.approver=true;controls[0].value='Listed';await run('opsPalChange("palStatus",statusControl)');assert.equal(ctx.record.status,'Listed');
  ctx.record.status='Under review';ctx.decisionControl={dataset:{id:ctx.record.id,r:'Approved'}};
  await run('opsPalChange("palDecide",decisionControl)');assert.equal(ctx.record.status,'Listed');
  ctx.record.status='Under review';storageFail=true;controls[0].value='Assigned';
  assert.equal(await run('opsPalChange("palStatus",statusControl)'),false);assert.equal(ctx.record.status,'Under review');assert.equal(controls[0].value,'Under review');
  controls[1].value=u2;assert.equal(await run('opsPalChange("palOfficer",officerControl)'),false);
  assert.equal(ctx.record.officerId,u1);assert.equal(controls[1].value,u1);storageFail=false;
  ctx.usersFailApi={WebApi:{retrieveMultipleRecords:async()=>{throw Error('synthetic user read denied');}}};
  await run('dvLoadUsers(usersFailApi)');controls[1].value=u2;
  assert.equal(await run('opsPalChange("palOfficer",officerControl)'),false);assert.equal(controls[1].value,u1);
  assert.match(run('palOfficerSelect(record)'),/selected disabled>Synthetic Officer \(directory unavailable\)/);
  assert.doesNotMatch(run('palOfficerSelect(record)'),new RegExp('value="'+u2+'"'));
  ctx.UI.dvUsersState='ready';controls[0].value='Assigned';const pending=run('opsPalChange("palStatus",statusControl)');
  controls[0].value='Submitted';const blocked=run('opsPalChange("palStatus",statusControl)');
  assert.equal(await blocked,false);assert.equal(await pending,true);assert.equal(controls[0].value,'Assigned');
  storageFail=true;controls[0].value='Submitted';await run('opsPalChange("palStatus",statusControl)');
  assert.equal(controls[0].value,'Assigned','rollback retains newest saved value');storageFail=false;
  controls[1].value=u2;const officerPending=run('opsPalChange("palOfficer",officerControl)');
  controls[1].value=u1;const officerBlocked=run('opsPalChange("palOfficer",officerControl)');
  assert.equal(await officerBlocked,false);assert.equal(await officerPending,true);assert.equal(ctx.record.officerId,u2);assert.equal(controls[1].value,u2);
  storageFail=true;controls[1].value=u1;await run('opsPalChange("palOfficer",officerControl)');
  assert.equal(controls[1].value,u2,'officer rollback retains latest saved GUID');storageFail=false;
  for(const value of ['Synthetic Officer','invalid-id','33333333-3333-4333-8333-333333333333']) {
    controls[1].value=value;assert.equal(await run('opsPalChange("palOfficer",officerControl)'),false);assert.equal(controls[1].value,u2);
  }
  controls[1].value='';await run('opsPalChange("palOfficer",officerControl)');
  assert.equal(ctx.record.officerId,'');assert.equal(savedStore.palApps[0].officerId,'');
  assert.equal(writes.length,0,'demo changes never call dvWrite');
  // Exercise the actual A menu entry points, not just their helper.
  controls[1].value=u2;assert.equal(await ctx.A.palOfficer(controls[1]),true);
  assert.equal(ctx.record.officerId,u2);assert.equal(savedStore.palApps[0].officerId,u2);
  const persisted=JSON.stringify(savedStore),beforeFailure=notices.length;
  storageFail=true;controls[1].value=u1;assert.equal(await ctx.A.palOfficer(controls[1]),false);
  assert.equal(ctx.record.officerId,u2);assert.equal(controls[1].value,u2);assert.equal(JSON.stringify(savedStore),persisted);
  assert.equal(notices.at(-1).error,true);assert.equal(notices.slice(beforeFailure).some(n=>!n.error),false);
  controls[0].value='Under review';assert.equal(await ctx.A.palStatus(controls[0]),false);assert.equal(controls[0].value,'Assigned');storageFail=false;
  assert.equal(await ctx.A.palStatus(controls[0]={...controls[0],value:'Under review'}),true);
  assert.equal(savedStore.palApps[0].status,'Under review');assert.equal(writes.length,0);
  // The actual decision menu must commit catalogue + correspondence as one local transaction.
  connected=false;ctx.UI.dvLive.on=false;ctx.approver=true;let demoSequence=0;ctx.uid=()=> 'demo-generated-'+(++demoSequence);
  function decisionFixture(kind) {
    ctx.S={companies:{supplier:{id:'supplier',nameEn:'Synthetic supplier',contact:{name:'Synthetic vendor',email:'vendor@synthetic.invalid'}}},
      pal:[{id:'catalogue',code:'PA-ACT-OLD',name:'Existing synthetic product',scheme:'ACT',vendor:'supplier',price:10,spec:'Old spec',channel:'Old channel',status:'Listed',apps:0,vendors:['Synthetic supplier'],web:{on:'old',state:'Published'}}],
      palApps:[{id:'demo-decision',ref:'DEMO-DECISION',companyId:'supplier',kind,status:'Under review',scheme:'ACT',name:'Requested product',price:20,
        palId:kind==='New listing'?null:'catalogue',proposed:{spec:'New spec',price:20,channel:'New channel'},
        items:kind==='New listing'?[{name:'New item one',price:20,spec:'Spec one'},{name:'New item two',price:30,spec:'Spec two'}]:[],queries:[],corr:[],officerId:u2,officer:'Synthetic Officer'}],
      emails:[{id:'prior-email',status:'Queued'}],webLog:[{why:'prior-sync'}],masters:{templates:[]},seq:{},purgeLog:[]};
    ctx.record=ctx.S.palApps[0];controls=[{dataset:{act:'palStatus',id:'demo-decision'},value:'Under review'}];
    savedStore=JSON.parse(JSON.stringify(ctx.S));notices=[];
    return {dataset:{id:'demo-decision',r:'Approved'}};
  }
  for(const kind of ['New listing','Change request','Delisting request']) {
    const action=decisionFixture(kind);assert.equal(await ctx.A.palDecide(action),true);
    assert.equal(ctx.S.palApps[0].status,kind==='Delisting request'?'Approved':'Listed');
    assert.equal(ctx.S.palApps[0].corr.length,1);assert.equal(ctx.S.palApps[0].corr[0].type,'Approval notification');
    assert.equal(ctx.S.emails.length,2);assert.match(ctx.S.emails[0].body,/approved/);assert.equal(ctx.S.webLog.length,2);
    if(kind==='New listing') {assert.equal(ctx.S.pal.length,3);assert.equal(ctx.S.pal[0].web.on,'old');assert.equal(new Set(ctx.S.pal.map(p=>p.id)).size,3);assert.ok(ctx.S.pal.slice(1).every(p=>p.status==='Listed'&&p.web.state==='Published'&&p.vendor==='supplier'));}
    if(kind==='Change request') {assert.equal(ctx.S.pal.length,1);assert.equal(ctx.S.pal[0].spec,'New spec');assert.equal(ctx.S.pal[0].price,20);assert.equal(ctx.S.pal[0].channel,'New channel');}
    if(kind==='Delisting request') {assert.equal(ctx.S.pal[0].status,'Delisted');assert.equal(ctx.S.pal[0].web.state,'Removed');}
    assert.equal(JSON.stringify(savedStore),JSON.stringify(ctx.S));assert.equal(notices.at(-1).error,false);
    const committed=JSON.stringify(ctx.S);assert.equal(await ctx.A.palDecide(action),false);assert.equal(JSON.stringify(ctx.S),committed,'duplicate decision cannot repeat catalogue or communication effects');
    const failAction=decisionFixture(kind),beforeState=JSON.stringify(ctx.S),beforeStorage=JSON.stringify(savedStore);storageFail=true;
    assert.equal(await ctx.A.palDecide(failAction),false);storageFail=false;
    assert.equal(JSON.stringify(ctx.S),beforeState,kind+' restores complete store');assert.equal(JSON.stringify(savedStore),beforeStorage);
    assert.equal(ctx.record.status,'Under review');assert.equal(controls[0].value,'Under review');assert.equal(notices.at(-1).error,true);
    assert.equal(notices.some(n=>!n.error),false);assert.equal(writes.length,0);
    assert.equal(await ctx.A.palDecide(failAction),true,kind+' retries after complete rollback');
    assert.equal(ctx.S.palApps[0].corr.length,1);assert.equal(ctx.S.emails.length,2);
    const rejectAction=decisionFixture(kind);rejectAction.dataset.r='Rejected';const catalogue=JSON.stringify(ctx.S.pal),web=JSON.stringify(ctx.S.webLog);
    assert.equal(await ctx.A.palDecide(rejectAction),true);assert.equal(ctx.S.palApps[0].status,'Rejected');assert.equal(ctx.S.palApps[0].corr[0].type,'Rejection notification');
    assert.equal(JSON.stringify(ctx.S.pal),catalogue);assert.equal(JSON.stringify(ctx.S.webLog),web);assert.match(ctx.S.emails[0].body,/rejected/);
  }
  const communicationAction=decisionFixture('Change request'),beforeCommunication=JSON.stringify(ctx.S),realEmail=ctx.email;
  ctx.email=()=>{throw Error('Synthetic mailbox failure');};assert.equal(await ctx.A.palDecide(communicationAction),false);ctx.email=realEmail;
  assert.equal(JSON.stringify(ctx.S),beforeCommunication,'failure after catalogue mutation restores catalogue, request, mailbox and sync log');
  assert.equal(JSON.stringify(savedStore),beforeCommunication);
  console.log('PASS: actual A.palDecide new/change/delist catalogue + correspondence transactions, rejection, duplicate prevention, storage/mailbox failure rollback and successful retry; live writes remain refused.');
  connected=true;
  const originalOfficer=fixtures.cicapos_palapplication[0]._cicapos_casehandlerid_value;
  fixtures.cicapos_palapplication[0]._cicapos_casehandlerid_value=u2;await run('dvHydrate({silent:true})');
  assert.equal(run('S.palApps[0].officerId'),u2);
  assert.match(run('palOfficerSelect(S.palApps[0])'),new RegExp('value="'+u2+'" selected'));
  await run('persistPalStatus(S.palApps[0],{assign:true})');
  assert.equal(writes.length,0,'legacy persistence refuses the live row without a persona-authorized PATCH');
  fixtures.cicapos_palapplication[0]._cicapos_casehandlerid_value=originalOfficer;
  assert.match(queries.cos,/_cicapos_accountid_value/);assert.match(queries.pal,/_cicapos_vendorid_value/);
  assert.match(queries.palApps,/_cicapos_preapprovedproductid_value/);assert.match(queries.tickets,/_cicapos_palapplicationid_value/);
  run('initPaneMode()');assert.equal(run('CUR'),'#/d/company/registration-1','refresh preserves explicit record route');
  ctx.location.hash='';run('initPaneMode()');assert.equal(run('CUR'),'#/d/companies');
  console.log('PASS: real-shaped hydrate, registration scope/status, nullable dates, product/vendor/usage/request/query links, unknown publication, normal/empty/error states, refresh routes and write failure rollback; all scripts compile.');
})().catch(e=>{console.error(e);process.exitCode=1;});
