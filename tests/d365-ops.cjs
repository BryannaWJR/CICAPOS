// Run: node tests/d365-ops.cjs. Isolated synthetic payloads; no network or cloud writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const acorn = require('../.local/deploy-tools/node_modules/acorn');
const fixtures = require('./fixtures/d365-ops.cjs');
const html = fs.readFileSync('solution/CICAPOS/src/WebResources/cicapos_d365ops.html','utf8');
const declarations = new Map();
for (const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  new vm.Script(script);
  for (const n of acorn.parse(script,{ecmaVersion:'latest'}).body) {
    if (n.type === 'FunctionDeclaration') declarations.set(n.id.name,script.slice(n.start,n.end));
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.name && d.init) declarations.set(d.id.name,n.kind+' '+script.slice(d.start,d.end)+';');
  }
}
let failedKey = '', empty = false, queries = {}, modal = '', notices = [], denied = false;
const ctx = vm.createContext({
  S:{masters:{schemes:[]},apps:[]},UI:{sel:{},dvLive:{counts:{}}},console,
  now:()=>new Date('2026-12-21T00:00:00Z'),uid:()=>'synthetic-id',
  dvWaitForXrm:async()=>({}),dvApplySignedInUser:()=>{},dvElevateAdmin:async()=>{},dvLoadUsers:async()=>{},dvAvailable:()=>true,dvBindXrm:()=>true,
  dvRetrieveKey:async(k,q)=>{queries[k]=q;return k===failedKey?{entities:[],__err:denied?'403 access denied':'synthetic read failed'}:{entities:empty?[]:structuredClone(fixtures[vm.runInContext('DV_KEY_ENTITY',ctx)[k]] || [])};},
  dvRetrieveAll:async()=>{throw Error('403 access denied');},
  toast:x=>notices.push(x),render:()=>{},closeModal:()=>{},modal:x=>{modal=x;},
  C:(label,act,data,opts)=>`<button data-act="${act}" ${opts?.dis?'disabled':''} ${Object.entries(data || {}).map(([k,v])=>`data-${k}="${v}"`).join(' ')}>${label}</button>`,SEP:'',
  nb:(key,text)=>`<div>${text}</div>`,ico:()=>'',rule:()=>6,inCrmShell:()=>true,persona:()=>'Administrator',isAdminD:()=>true,meD:()=>'Synthetic Officer',
  dShell:(on,cmd,body)=>cmd+body,dr:id=>ctx.S.drs.find(d=>d.id===id)
});
const names = ['esc','pad','fmtD','fmtDT','money','sum','dvSeq','DV_KEY_ENTITY','DV_APP_ST','DV_CO_ST','DV_DR_ST','DV_PAL_ST','DV_CQ_ST','dvFmt','dvOpt','mkFundingItem','dvHydrate','company','app','tks','tkCase','tkStaffCaseLink','TK_SLA_DAYS','tkLast','tkTime','tkDate','tkUpdated','tkOldest','tkAge','opsDate','opsPaymentDate','opsRelated','opsParent','opsFunding','opsAmount','opsClaim','opsClaimValue','opsFormalQueries','opsTicketParent','opsTicketCompany','opsReadNotice','dTicketsLive','dTicketLive','dDrsLive','dDrLive','dInspectionsLive','inspLiveOpen','grid','viewHead','formHead','bpfBar','sec','kv','subgrid','daysSince','dataParamToRoute','opsQueryIdentity','opsQueryCaller','opsQueryCoiAllowed','opsQueryCoiState','opsQueryCoiNotice','opsQueryScope','opsQueryVisible','opsQueryParent','opsQueryMayAnswer','palUserId','tkPendingCic','opsPendingQueryCount'];
vm.runInContext(names.map(n=>{assert.ok(declarations.has(n),n);return declarations.get(n);}).join('\n'),ctx);
ctx.dot=ctx.pill=x=>String(x||'–');
const run=code=>vm.runInContext(code,ctx);
const ticket=id=>ctx.S.tickets.find(t=>t.id===id);
const renderDr=id=>{ctx.record=ctx.S.drs.find(d=>d.id===id);return run('dDrLive(record)');};
(async()=>{
  assert.equal(await run('dvHydrate({silent:true})'),true);
  for (const [key,fields] of Object.entries({tickets:['_cicapos_palapplicationid_value','_cicapos_disbursementrequestid_value','_cicapos_fundingapplicationid_value','cicapos_askedon','cicapos_duedate'],drs:['_cicapos_casehandlerid_value','cicapos_claimedamount','cicapos_reviewrequired'],drLines:['_cicapos_fundingitemid_value','_cicapos_disbursementrequestid_value','cicapos_claimamount','cicapos_spentamount'],insp:['cicapos_method','cicapos_result','cicapos_notes','_cicapos_officerid_value','_cicapos_schemeid_value'],sampling:['cicapos_samplepercent','cicapos_isactive']})) for(const field of fields) assert.ok(queries[key].includes(field),key+':'+field);
  assert.equal(ticket('query-1').caseType,'PAL');assert.equal(ticket('query-dr').caseType,'Disbursement');assert.equal(ticket('query-funding').caseType,'Funding');assert.equal(ticket('query-none').caseType,'Unknown');
  assert.equal(ticket('query-multiple').caseType,'PAL','retain PAL → DR → Funding lookup priority');
  for(const id of ['query-1','query-dr','query-funding']) assert.equal(ticket(id).companyId,'account-1');
  for(const [id,path] of [['query-1','palcase/request-1'],['query-dr','dr/dr-1'],['query-funding','app/funding-1']]) {ctx.t=ticket(id);assert.ok(run('opsTicketParent(t)').includes('#/d/'+path));}
  ctx.t=ticket('query-none');assert.equal(run('opsTicketParent(t)'),'No linked case');
  ctx.t=ticket('query-missing');assert.doesNotMatch(run('opsTicketParent(t)'),/href=/);
  assert.equal(ticket('query-answer').msgs[1].on,null,'answer does not borrow question time');
  assert.equal(ticket('query-1').msgs[0].on,null);assert.equal(ticket('query-1').due,null);
  assert.match(run('dTicketsLive()'),/Case correspondence/);assert.doesNotMatch(run('dTicketsLive()'),/NaN|1970|undefined|null/);
  ctx.t=ticket('query-answer');assert.match(run('dTicketLive(t)'),/Access restricted/);assert.doesNotMatch(run('dTicketLive(t)'),/Synthetic undated reply/);assert.doesNotMatch(run('dTicketLive(t)'),/data-act="(?:tkReplyD|tkMine|tkCloseD)"/);
  ctx.UI.tkTab='fq';assert.match(run('dTicketsLive()'),/does not identify a separate formal request stream/);ctx.UI.tkTab='enq';
  const d=ctx.S.drs[0];assert.equal(d.claimedAmount,1250);assert.equal(d.lines.length,1);assert.equal(d.lines[0].claim,500);assert.equal(d.lines[0].spent,600);
  assert.equal(d.status,'Submitted','raw request option beats conflicting Assigned annotation; Paid payment cannot rewrite it');assert.equal(d.payments.length,2);
  assert.equal(d.payments[0].status,'Compiled');assert.equal(d.payments[0].on,null);
  const originalPaymentStatus=fixtures.cicapos_payment[0].cicapos_status;
  fixtures.cicapos_payment[0].cicapos_status=null;fixtures.cicapos_payment[0]['cicapos_status@OData.Community.Display.V1.FormattedValue']='Finance signed off';
  await run('dvHydrate({silent:true})');assert.equal(ctx.S.drs[0].payments[0].status,'','a missing raw payment status cannot be promoted from a display annotation');
  fixtures.cicapos_payment[0].cicapos_status=originalPaymentStatus;fixtures.cicapos_payment[0]['cicapos_status@OData.Community.Display.V1.FormattedValue']='Compiled';await run('dvHydrate({silent:true})');
  assert.match(renderDr('dr-1'),/HK\$1,250/);assert.match(renderDr('dr-1'),/HK\$500/);assert.match(renderDr('dr-1'),/Compiled/);assert.match(renderDr('dr-1'),/Synthetic equipment/,'DR line resolves the exact funding item ID');
  assert.doesNotMatch(renderDr('dr-1'),/within HK|immutable|PO-7731|PAY-SYNTHETIC-OTHER/);
  assert.match(renderDr('dr-2'),/Linked funding application was not returned/);assert.match(renderDr('dr-3'),/No funding application linked/);
  assert.doesNotMatch(renderDr('dr-2'),/HK\$0/,'unknown amounts are not zero');assert.match(renderDr('dr-3'),/HK\$0/,'actual zero remains zero');
  assert.equal(ctx.S.inspections[0].date,null);assert.equal(ctx.S.inspections[0].result,'Pending');assert.equal(ctx.S.inspections[0].locked,null);
  ctx.inspection=ctx.S.inspections[0];run('inspLiveOpen(inspection)');assert.match(modal,/Unknown rate/);assert.match(modal,/Synthetic inspection note/);assert.match(modal,/disabled[^>]*>Submit for M/);assert.doesNotMatch(modal,/3 photos|checked|5%|geotagged|locked 🔒/);
  ctx.inspection=ctx.S.inspections[1];run('inspLiveOpen(inspection)');assert.match(modal,/Linked funding application was not returned/);assert.match(modal,/Outcome lock[\s\S]*Unknown/);
  fixtures.cicapos_disbursementline=[];await run('dvHydrate({silent:true})');assert.match(renderDr('dr-1'),/No disbursement lines were returned/);assert.equal(ctx.S.drs[0].lines.length,0);
  for(const key of ['tickets','drs','insp','drLines','pays','sampling']) {
    failedKey=key;denied=true;await run('dvHydrate({silent:true})');assert.equal(ctx.UI.dvReads[key].state,'error');assert.equal(ctx.UI.dvReads[key].denied,true);
    if(['tickets','drs','insp'].includes(key)) {ctx.page={tickets:'tickets',drs:'drs',insp:'inspections'}[key];assert.match(run('opsReadNotice(page)'),/Access denied/);}
    if(key==='drLines') assert.match(renderDr('dr-1'),/Access denied/);
    if(key==='pays') assert.match(renderDr('dr-1'),/Access denied/);
    if(key==='sampling') {ctx.inspection=ctx.S.inspections[0];run('inspLiveOpen(inspection)');assert.match(modal,/Access denied/);}
    failedKey='';await run('dvHydrate({silent:true})');assert.equal(ctx.UI.dvReads[key].state,'ready','refresh recovers '+key);
  }
  failedKey='apps';await run('dvHydrate({silent:true})');ctx.t=ticket('query-funding');assert.match(run('opsTicketParent(t)'),/Access denied/);assert.doesNotMatch(run('opsTicketParent(t)'),/href/,'stale parent is never linked after failed read');
  assert.doesNotMatch(run('opsTicketCompany(t)'),/Synthetic Applicant Account/,'failed parent reads do not reuse a cached company');assert.doesNotMatch(renderDr('dr-1'),/Synthetic Applicant Account/);
  failedKey='drLines';denied=false;await run('dvHydrate({silent:true})');assert.match(renderDr('dr-1'),/could not be loaded/);assert.doesNotMatch(renderDr('dr-1'),/No disbursement lines were returned|Access denied/,'read failure differs from zero rows and a permission denial');
  failedKey='';denied=false;empty=true;await run('dvHydrate({silent:true})');assert.match(run('dTicketsLive()'),/No conversations/);assert.match(run('dDrsLive()'),/No disbursement requests/);assert.match(run('dInspectionsLive()'),/No inspections/);
  ctx.UI.dvReads.insp={state:'loading'};assert.match(run('opsReadNotice("inspections")'),/Loading records/);
  const actions=['drRec','drReturn','drApprove','drQDlg','drQSave','payLetter','sample','inspSave','inspAccept','tkMine','tkReplyD','tkCloseD','tkReopenD','tkDraft'];
  let prototypeCalls=0;ctx.A={inspOpen:()=>prototypeCalls++};for(const key of actions)ctx.A[key]=()=>prototypeCalls++;
  const guards=html.slice(html.indexOf('const OPS_INSPECTION_OPEN ='),html.indexOf('\ntry { load();',html.indexOf('const OPS_INSPECTION_OPEN =')));
  vm.runInContext(guards,ctx);const before=JSON.stringify(ctx.S);for(const key of actions)ctx.A[key]({dataset:{id:'dr-1'}});
  assert.equal(prototypeCalls,0);assert.equal(JSON.stringify(ctx.S),before);assert.ok(notices.at(-1).includes('No record was changed'));
  ctx.inCrmShell=()=>false;ctx.A.drRec({dataset:{id:'dr-1'}});assert.equal(prototypeCalls,1,'standalone prototype behavior remains available');
  for(const page of ['tickets','drs','inspections']) assert.equal(run(`dataParamToRoute("${page}")`),'#/d/'+page);
  console.log('PASS: typed parent priority/absence/denial, unknown Q&A dates, DR header vs explicit lines, independent payments, inspection fields/modal/sampling nulls, loading/empty/403/error recovery, production action guards and routes; no network or cloud writes.');
})().catch(e=>{console.error(e);process.exitCode=1;});
