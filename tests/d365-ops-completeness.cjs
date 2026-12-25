// Real hydrate + pagination + report renderers; transport is isolated synthetic data only.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const acorn=require('../.local/deploy-tools/node_modules/acorn');
const html=fs.readFileSync('solution/CICAPOS/src/WebResources/cicapos_d365ops.html','utf8'),decl=new Map();
for(const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  new vm.Script(script);
  for(const n of acorn.parse(script,{ecmaVersion:'latest'}).body) {
    if(n.type==='FunctionDeclaration')decl.set(n.id.name,script.slice(n.start,n.end));
    if(n.type==='VariableDeclaration')for(const d of n.declarations)if(d.id.name&&d.init)decl.set(d.id.name,n.kind+' '+script.slice(d.start,d.end)+';');
  }
}
const ctx=vm.createContext({S:{masters:{schemes:[]},apps:[],reportSched:[]},UI:{sel:{},repRole:'Disbursement Officer',dvLive:{counts:{}}},
  console:{warn(){},error:console.error},now:()=>new Date('2026-12-21T00:00:00Z'),uid:()=>'synthetic-id',
  dvWaitForXrm:async()=>({}),dvApplySignedInUser:()=>{},dvElevateAdmin:async()=>{},dvLoadUsers:async()=>{},dvAvailable:()=>true,dvBindXrm:()=>true,
  toast(){},render(){},closeModal(){},dShell:(k,c,b)=>c+b,C:()=>'',SEP:'',nb:(k,t)=>'<div>'+t+'</div>',ico:()=>'',dot:v=>v||'Unknown',pill:v=>v||'Unknown',
  inCrmShell:()=>true,persona:()=>'Finance Department',opsInit(){},preSubmit:()=>false,grantOf:a=>a._dvGrant||0,openLoad:()=>0,meD:()=>'Synthetic Finance',daysTo:()=>30,pledgeDate:()=>'',addDays:(d,n)=>new Date(+new Date(d)+n*864e5).toISOString(),REPORTS:[],SCHEMES:[{code:'ACT'},{code:'BIM'}]});
const names=['esc','pad','fmtD','fmtDT','money','sum','dvSeq','DV_KEY_ENTITY','DV_APP_ST','DV_CO_ST','DV_DR_ST','DV_PAL_ST','DV_CQ_ST','dvFmt','dvOpt','mkFundingItem','dvRetrieveAll','dvRetrieveKey','dvHydrate','company','app','opsRelated','opsAmount','opsClaimValue','opsPaymentState','opsPaymentMonth','tkTime','opsPaidTotal','opsFundingCodes','opsAggregateNotice','opsReadNotice','dReports','repData','viewHead','grid','sec','subgrid'];
vm.runInContext(names.map(n=>{assert.ok(decl.has(n),n);return decl.get(n);}).join('\n'),ctx);
const run=s=>vm.runInContext(s,ctx);
// The actual Funding detail/header renderer is used; unrelated command helpers stay local stubs.
Object.assign(ctx,{officerStep:()=>0,routeOf:()=>'Approver',isAdminD:()=>true,isOfficer:()=>true,isApprover:()=>true,officerSelect:()=>'',statusSelect:()=>'',APP_STATUS:[],STEPS_OFFICER:[],appAmt:a=>a._dvApplied||0});
vm.runInContext(['dApp','formHead','bpfBar','daysSince','kv','itemAmt','storedCaseSummary','fundingClosed','fundingDue','fundingLane','fundingSla',
  'FUNDING_CONFIRMATIONS','fundingChecklist','fundingVetting','canCheckFunding','canRecommendFunding','fundingChecklistView','fundingStep',
  'caseSummaryHtml','fundingAiView','fundingCanChat','fundingChatView','fundingRequestForm','FUNDING_REQUEST_TYPES','tks'].map(n=>decl.get(n)).join('\n'),ctx);
const appRow=(id='app-a',status='Approved')=>({cicapos_fundingapplicationid:id,cicapos_name:'FUND-'+id,cicapos_status:status==='Approved'?542400009:542400001,'cicapos_status@OData.Community.Display.V1.FormattedValue':status,cicapos_approvedgrant:1000});
const drRow=(id='dr-a',appId='app-a')=>({cicapos_disbursementrequestid:id,cicapos_name:'DR-'+id,_cicapos_fundingapplicationid_value:appId,cicapos_status:542400006,'cicapos_status@OData.Community.Display.V1.FormattedValue':'Approved',cicapos_claimedamount:1250});
const item=(id,scheme,appId='app-a')=>({cicapos_fundingitemid:id,cicapos_name:'Synthetic item '+id,_cicapos_fundingapplicationid_value:appId,_cicapos_schemeid_value:scheme});
const pay=(id='pay-a',status=542400003,amount=200,drId='dr-a')=>({cicapos_paymentid:id,cicapos_name:'PAY-'+id,cicapos_status:status,cicapos_amount:amount,cicapos_paidon:'2026-12-01T00:30:00+08:00',_cicapos_disbursementrequestid_value:drId});
function base(){return {cicapos_fundingapplication:[appRow()],cicapos_disbursementrequest:[drRow()],cicapos_fundingitem:[item('item-act','scheme-act')],cicapos_fundingscheme:[{cicapos_fundingschemeid:'scheme-act',cicapos_code:'ACT'},{cicapos_fundingschemeid:'scheme-bim',cicapos_code:'BIM'}],cicapos_payment:[pay()]};}
let data=base(),fail='',paging='',calls=0;
ctx.dvRetrieve=async(entity,q)=>{
  if(entity===fail)throw Error('403 synthetic denied');
  if(entity==='cicapos_payment'&&paging==='complete-pages')return q==='next-payment'?{entities:[pay()],nextLink:null}:{entities:[pay('compiled',542400000)],nextLink:'next-payment'};
  if(entity==='cicapos_payment'&&paging==='still-next'){calls++;return {entities:[pay('page-'+calls,542400000)],nextLink:'next-'+calls};}
  if(entity==='cicapos_payment'&&paging==='empty-next')return {entities:[],nextLink:'unseen'};
  const rows=data[entity]||[],top=/[?&]\$top=(\d+)/.exec(q||'');
  return {entities:structuredClone(top?rows.slice(0,+top[1]):rows),nextLink:null};
};
const evidence=[];
function values(label){const rows=run('repData("Fund utilisation by category").rows');const finance=run('dReports()').match(/Paid this month<\/small><b>(.*?)<\/b>/)[1];const v={label,finance,ACT:rows[0][3],BIM:rows[1][3],reads:structuredClone(ctx.UI.dvReads),coverage:structuredClone(ctx.S.apps[0]?._schemeCoverage)};evidence.push(v);return v;}
async function hydrate(){await run('dvHydrate({silent:true})');}
function expected(label,finance,ACT,BIM){const v=values(label);assert.equal(v.finance,finance,label);assert.equal(v.ACT,ACT,label+' ACT');assert.equal(v.BIM,BIM,label+' BIM');return v;}
(async()=>{
  data=base();data.cicapos_fundingscheme[0].cicapos_code=null;data.cicapos_fundingscheme[0].cicapos_name='Synthetic Funding Scheme Name';await hydrate();
  ctx.S.sec={coi:[]};ctx.S.masters.checklists=[];
  assert.equal(ctx.S.apps[0].schemes[0],'Synthetic Funding Scheme Name');assert.match(run('dApp("app-a","timeline")'),/Synthetic Funding Scheme Name/);
  let named=expected('real target name without code remains display only','HK$200','Unknown','Unknown');assert.equal(named.coverage.links[0].code,null);assert.equal(named.coverage.links[0].state,'missing-code');
  data.cicapos_fundingscheme[0].cicapos_name='ACT';await hydrate();assert.match(run('dApp("app-a","timeline")'),/<b>ACT<\/b>/);
  expected('a real name equal to ACT is not an ACT code','HK$200','Unknown','Unknown');assert.equal(run('repData("Fund utilisation by category").rows[0][1]'),0,'code-based case counts do not promote a display name');
  run(`S.masters.checklists = [{id:'check-act', name:'Verify ACT eligibility', scheme:'ACT', active:'Active'}]; app('app-a').status = 'Assigned';`);
  const vetting = run('dApp("app-a","summary")');
  assert.match(vetting, /\/vet" class="on" aria-current="page">Vetting checklist/);
  assert.match(vetting, /Confirm the case[\s\S]*Review the AI checks[\s\S]*Verify quoted prices[\s\S]*Scheme checklist[\s\S]*Recommend/);
  assert.match(vetting, /Price check unavailable/);
  assert.doesNotMatch(vetting, /Matches quotation/);
  assert.equal(run('canRecommendFunding(app("app-a"))'), false);
  run(`app('app-a').vetGuide = { basics:true, ai:true, prices:true }; app('app-a').checklist['check-act'] = true;`);
  assert.equal(run('canRecommendFunding(app("app-a"))'), true);
  run(`app('app-a').vetGuide.prices = false;`);
  assert.equal(run('canRecommendFunding(app("app-a"))'), false);
  assert.match(run('dApp("app-a","ai")'), /AI eligibility pre-screening[\s\S]*Eligibility checks are unavailable/);
  run(`app('app-a').ai.summary = JSON.stringify({summary:'Submission screening summary', score:75, risks:[{text:'Verify the quotation amount'}]});`);
  assert.match(run('dApp("app-a","ai")'), /75<small>\/100<\/small>[\s\S]*Verify the quotation amount/);
  assert.match(run('dApp("app-a","vet")'), /Eligibility 75\/100[\s\S]*Verify the quotation amount/);
  assert.match(run('dApp("app-a","qa")'), /fundingNewChat[^>]*>New chat/);
  ctx.fld=()=>'';
  assert.match(run('fundingRequestForm(app("app-a"))'), /fundingSaveRequest[^>]* disabled>Send to applicant/);
  assert.match(run('caseSummaryHtml("Kai Tak Sports Park Phase 2. Quotations match.")'), /Phase 2\. Quotations match\./);
  data=base();data.cicapos_fundingitem.push(item('item-null',null));await hydrate();
  let v=expected('one ACT + one missing scheme','HK$200',200,'Unknown');assert.equal(v.coverage.complete,false);assert.equal(v.coverage.links[1].state,'missing');
  data.cicapos_fundingitem[1]._cicapos_schemeid_value='unreturned-scheme';await hydrate();v=expected('unresolved scheme lookup','HK$200',200,'Unknown');assert.equal(v.coverage.links[1].state,'unresolved');
  data=base();await hydrate();expected('fully resolved ACT only','HK$200',200,0);
  data.cicapos_fundingapplication.push(appRow('app-b'));data.cicapos_disbursementrequest.push(drRow('dr-b','app-b'));data.cicapos_fundingitem.push(item('b-null',null,'app-b'));data.cicapos_payment.push(pay('b-compiled',542400000,300,'dr-b'));await hydrate();expected('unpaid unknown case cannot contaminate','HK$200',200,0);
  data.cicapos_payment[1]=pay('b-zero',542400003,0,'dr-b');await hydrate();expected('known zero unknown case cannot contaminate','HK$200',200,0);
  data=base();data.cicapos_payment=Array.from({length:200},(_,i)=>pay('compiled-'+i,542400000)).concat(pay('hidden-paid'));await hydrate();v=expected('top 200 Compiled hides 201st Paid','–','Unknown','Unknown');assert.equal(v.reads.pays.count,200);assert.equal(v.reads.pays.incomplete,true);assert.match(run('dReports()'),/Finance totals are unknown/);
  data=base();data.cicapos_disbursementrequest=Array.from({length:501},(_,i)=>drRow(i?'dr-'+i:'dr-a'));await hydrate();v=expected('DR endpoint top 500','–','Unknown','Unknown');assert.equal(v.reads.drs.incomplete,true);assert.match(run('opsReadNotice("drs")'),/bounded subset/);
  fail='cicapos_payment';await hydrate();expected('DR top plus Payment 403','–','Unknown','Unknown');fail='';
  data=base();data.cicapos_fundingitem=Array.from({length:5000},(_,i)=>item('act-'+i,'scheme-act')).concat(item('unseen-bim','scheme-bim'));await hydrate();v=expected('items endpoint top 5000','HK$200',200,'Unknown');assert.equal(v.coverage.itemsIncomplete,true);assert.match(run('dReports()'),/explicit returned scheme matches remain usable/);
  fail='cicapos_fundingscheme';await hydrate();expected('items top plus scheme 403','HK$200','Unknown','Unknown');fail='';
  fail='cicapos_payment';await hydrate();expected('items top plus Payment 403','–','Unknown','Unknown');fail='';
  data=base();data.cicapos_fundingscheme=[data.cicapos_fundingscheme[0],...Array.from({length:49},(_,i)=>({cicapos_fundingschemeid:'other-'+i,cicapos_code:'OTHER-'+i})),data.cicapos_fundingscheme[1]];await hydrate();expected('scheme top unrelated to fully resolved case','HK$200',200,0);
  data.cicapos_fundingitem.push(item('bim-lookup','scheme-bim'));await hydrate();v=expected('scheme endpoint top 50 hides relevant target','HK$200',200,'Unknown');assert.equal(v.reads.schemes.incomplete,true);
  data=base();data.cicapos_fundingapplication=Array.from({length:5001},(_,i)=>appRow(i?'app-'+i:'app-a'));data.cicapos_disbursementrequest[0]._cicapos_fundingapplicationid_value='app-5000';await hydrate();v=expected('Funding internal cap hides paid parent','HK$200','Unknown','Unknown');assert.equal(v.reads.apps.incomplete,true);assert.equal(v.reads.apps.count,5000);
  data.cicapos_disbursementrequest[0]._cicapos_fundingapplicationid_value='app-a';await hydrate();expected('Funding cap unrelated to returned paid parent','HK$200',200,0);
  for(const entity of ['cicapos_disbursementrequest','cicapos_payment','cicapos_fundingitem','cicapos_fundingscheme','cicapos_fundingapplication']){
    data=base();fail=entity;await hydrate();expected('failure '+entity,['cicapos_disbursementrequest','cicapos_payment'].includes(entity)?'–':'HK$200','Unknown','Unknown');fail='';
  }
  data=base();data.cicapos_payment=Array.from({length:201},(_,i)=>pay('compiled-'+i,542400000));fail='cicapos_fundingitem';await hydrate();expected('Payment top plus item 403','–','Unknown','Unknown');fail='';
  data=base();paging='complete-pages';await hydrate();v=expected('complete pagination under top','HK$200',200,0);assert.equal(v.reads.pays.incomplete,false);
  paging='still-next';calls=0;await hydrate();v=expected('15 page ceiling with nextLink','–','Unknown','Unknown');assert.equal(calls,15);assert.equal(v.reads.pays.incomplete,true);
  paging='empty-next';await hydrate();v=expected('empty page with unresolved nextLink','–','Unknown','Unknown');assert.equal(v.reads.pays.incomplete,true);
  paging='';data={};await hydrate();expected('real successful empty reads','HK$0',0,0);
  data=base();ctx.entity='cicapos_payment';const capped=await run('dvRetrieveAll(entity,"",1)');assert.equal(capped.entities.length,1);assert.equal(capped.__incomplete,true,'internal cap is conservative even without nextLink');
  fs.mkdirSync('.local/item78-completeness-fixes',{recursive:true});fs.writeFileSync('.local/item78-completeness-fixes/evidence.json',JSON.stringify(evidence,null,2)+'\n');
  console.log('PASS: actual dvRetrieveAll/dvRetrieveKey/dvHydrate → Finance and scheme renderers; per-item missing/unresolved scheme lookup; relevant top/cap/nextLink limits, failure combinations, positive matches and confirmed empty zero.');
})().catch(e=>{console.error(e);process.exitCode=1;});
