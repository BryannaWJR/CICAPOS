const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const acorn=require('../.local/deploy-tools/node_modules/acorn');
const fixture=require('./fixtures/shared-workflow.cjs');
const {A,B,contact,F,G,U,N,R,R2,PAL,id}=fixture;
const html=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
const decl=new Map();
for(const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){
  new vm.Script(script);
  for(const n of acorn.parse(script,{ecmaVersion:'latest'}).body){
    if(n.type==='FunctionDeclaration')decl.set(n.id.name,script.slice(n.start,n.end));
    if(n.type==='VariableDeclaration')for(const d of n.declarations)if(d.id.name&&d.init)decl.set(d.id.name,n.kind+' '+script.slice(d.start,d.end)+';');
  }
}
const copy=x=>JSON.parse(JSON.stringify(x));
let calls=[],nav=[],failure='',simple=false,omit=new Set(),nulls=new Set(),paused=null;
const db=copy(fixture.tables);
function rows(table,query){
  const selected=(query.match(/\$select=([^&]+)/)||[])[1]?.split(',');
  return (db[table]||[]).map(r=>Object.fromEntries(Object.entries(r).filter(([k])=>!selected||selected.includes(k)||k.includes('@'))));
}
const ctx={S:{companies:{stale:{nameEn:'STALE SECRET'}},apps:[],users:[],masters:{}},UI:{dvLive:{},sel:{}},window:{CITF_PORTAL_USER:{contactId:contact}},
  location:{hostname:'sandbox.powerappsportals.com',assign:p=>nav.push(p)},console:{warn(){}},URLSearchParams,
  dvAvailable:()=>false,dvCanWrite:()=>true,dvToken:async()=>'',
  fetch:async(path,options)=>{
    calls.push(path);assert.ok(!options.method||options.method==='GET','readers cannot mutate');
    if(path.startsWith('/_api/contacts('))return {ok:failure!=='identity',json:async()=>copy(db.contact[0])};
    const set=path.match(/^\/_api\/([^?]+)/)?.[1];
    const table={accounts:'account',cicapos_fundingapplications:'cicapos_fundingapplication',cicapos_fundingitems:'cicapos_fundingitem',cicapos_fundingschemes:'cicapos_fundingscheme'}[set];
    assert.ok(table,'only expected read route '+path);
    if(table==='cicapos_fundingapplication'){
      if(paused){const hold=paused;paused=null;await hold.promise;}
      if(failure==='funding'||(simple&&path.includes('_cicapos_applicantid_value')))return {ok:false};
    }
    let data=rows(table,path);
    if(table==='cicapos_fundingapplication')data.forEach(r=>{const key=r.cicapos_fundingapplicationid;if(omit.has(key))delete r._cicapos_applicantid_value;if(nulls.has(key))r._cicapos_applicantid_value=null;});
    return {ok:true,json:async()=>({value:copy(data)})};
  },
  now:()=>new Date('2026-12-21T00:00:00Z'),sum:(xs,f)=>xs.reduce((a,b)=>a+f(b),0),item:x=>x,
  aiFromStored:()=>({}),parseStoredAiSummary:()=>({}),isPlaceholderAiSummary:()=>false,
  palApplyStoredAi(){},palCatFromNote:()=>'',ensureDemoPal(){},ensureDemoPortalAccounts(){},palInit(){},
  toast(){},render(){},save(){},
  internalOfficerName:()=> 'Officer',internalOwned:key=>ctx.S.apps.find(a=>a.id===key),internalSignIn:()=>'',internalShell:s=>s,
  internalSummary:()=>'',appAmt:()=>0,grantOf:()=>0,pledgeDate:()=>null,pill:()=>'',fmtD:()=>'',fmtDT:()=>'',docCheckCell:()=>'',money:String,itemAmt:()=>0,itemGrant:()=>0,
  A:Object.fromEntries(['drNew','drSubmit','drDraft','tkNew','tkSend','tkReply','tkClose','tkReopen','regSubmit','inspSave','inspAccept','tkReplyD','palDecide','palQSave','palQAnswer','palWdDo'].map(n=>[n,()=>{throw Error('must not invoke demo '+n);} ])),
  fld:()=>'<input>',vMessages:()=>'',drTab:()=>'',pPage:(_,body)=>body,vRegister:()=>'<main><button data-act="regAll">Samples</button><form><input name="draft"></form></main>',
};
vm.createContext(ctx);
const load=(c,names)=>vm.runInContext(names.map(n=>{assert.ok(decl.has(n),n);return decl.get(n);}).join('\n'),c);
load(ctx,['company','esc','dvPortalUser','dvPortalAccount','dvCompanyKey','dvFmt','dvOpt','DV_APP_ST','DV_CO_ST','DV_DR_ST','DV_PAL_ST','DV_CQ_ST','portalRows','portalCo','portalPrefer','portalPutCompany','portalBindApplicant','portalApplicantDirectory','portalHydrateInternal','portalSyncSubmitted','internalDetail','internalChat','isCommitteeRequest','requestStatus','chatHistory','officerChatDraft','activeChat']);
const start=html.indexOf('/* Connected workflow boundary:');
vm.runInContext(html.slice(start,html.indexOf('/* End connected workflow boundary. */',start)),ctx);
function resetPause(){let release;const promise=new Promise(r=>release=r);paused={promise};return release;}
(async()=>{
  assert.match(ctx.vRegister(),/Open registration form/);
  assert.match(ctx.vRegister(),/<form inert/);
  assert.match(ctx.vRegister(),/<button disabled/,'sample actions cannot overwrite a retained preview draft');
  ctx.S.apps=[{id:F,_dvId:F,_live:true,companyId:A}];
  assert.doesNotMatch(ctx.drTab(ctx.S.apps[0]),/data-act="drNew"/,'persisted flags do not authorize display');
  assert.equal(await ctx.portalHydrateInternal(),true);
  const portalA=copy(ctx.S.apps.find(a=>a.id===F));
  assert.equal(portalA.companyId,A);assert.equal(ctx.S.companies[A].companyId,'ACCOUNT-A');
  assert.match(ctx.drTab(portalA),/data-act="drNew"/);
  for(const key of [G,U,N])assert.doesNotMatch(ctx.drTab({id:key,_dvId:F,_live:true,companyId:A}),/data-act="drNew"/);
  assert.equal(await ctx.A.drNew({dataset:{id:G}}),false);assert.equal(nav.length,0,'other account refused');
  assert.equal(await ctx.A.drNew({dataset:{id:F}}),true);assert.equal(nav.at(-1),'/disbursement-request/?id='+F);
  const beforeDouble=nav.length;
  const double=await Promise.all([ctx.A.drNew({dataset:{id:F}}),ctx.A.drNew({dataset:{id:F}})]);
  assert.equal(double.filter(Boolean).length,1);assert.equal(nav.length,beforeDouble+1,'superseded concurrent read cannot navigate');
  assert.equal(await ctx.A.drSubmit({dataset:{id:'local-route',_dvId:F}}),false,'browser local route cannot select a cloud record');
  simple=true;assert.equal(await ctx.portalHydrateInternal(),true);
  assert.equal(ctx.S.apps.find(a=>a.id===F).companyId,A,'verified same-record relation survives omitted simple lookup');
  assert.equal(ctx.S.apps.find(a=>a.id===U).companyId,'','no inheritance from another record');
  assert.doesNotMatch(ctx.drTab(ctx.S.apps.find(a=>a.id===F)),/data-act="drNew"/,'omitted current lookup never authorizes entry');
  // Same contact/account, but Funding moved to another company on the server.
  // The simple response omits that changed lookup: history may display, action must refuse.
  const principal=ctx.window.CITF_PORTAL_USER;
  db.cicapos_fundingapplication.find(a=>a.cicapos_fundingapplicationid===F)._cicapos_applicantid_value=B;
  const beforeOmittedClick=nav.length;
  assert.equal(await ctx.A.drNew({dataset:{id:F}}),false);
  assert.equal(ctx.window.CITF_PORTAL_USER,principal);
  assert.equal(ctx.S.apps.find(a=>a.id===F).companyId,A,'same-record display history retained');
  assert.match(ctx.internalDetail(F),/FUND-A/,'omitted lookup still permits readable historical detail');
  assert.equal(nav.length,beforeOmittedClick,'actual action cannot authorize from historical link');
  db.cicapos_fundingapplication.find(a=>a.cicapos_fundingapplicationid===F)._cicapos_applicantid_value=A;
  simple=false;nulls.add(F);await ctx.portalHydrateInternal();
  assert.equal(ctx.S.apps.find(a=>a.id===F).companyId,'');assert.doesNotMatch(ctx.drTab({id:F}),/data-act="drNew"/);
  nulls.clear();await ctx.portalHydrateInternal();
  const unknown=ctx.S.apps.find(a=>a.id===N);unknown.queries=[{id:'topic',field:'Question',q:'Public question',ans:'Applicant answer'}];
  assert.match(ctx.internalDetail(N),/Company unavailable/);
  assert.match(ctx.internalDetail(N,'correspondence'),/Company unavailable/);
  assert.match(ctx.internalChat(unknown),/Company unavailable/);
  assert.doesNotMatch(ctx.internalChat(unknown),/STALE SECRET/);
  const release=resetPause(),pending=ctx.portalHydrateInternal();await new Promise(r=>setImmediate(r));
  assert.doesNotMatch(ctx.drTab({id:F}),/data-act="drNew"/);release();await pending;
  failure='funding';assert.equal(await ctx.A.drNew({dataset:{id:F}}),false);assert.doesNotMatch(ctx.drTab({id:F}),/data-act="drNew"/);failure='';
  await ctx.portalHydrateInternal();ctx.dvCanWrite=()=>false;
  assert.equal(await ctx.A.drNew({dataset:{id:F}}),false);assert.doesNotMatch(ctx.drTab({id:F}),/data-act="drNew"/,'missing token facility invalidates prior cache');
  ctx.dvCanWrite=()=>true;
  failure='identity';assert.equal(await ctx.portalHydrateInternal(),false);assert.doesNotMatch(ctx.drTab({id:F}),/data-act="drNew"/);failure='';
  await ctx.portalHydrateInternal();
  const releaseOld=resetPause(),old=ctx.portalHydrateInternal();await new Promise(r=>setImmediate(r));
  ctx.window.CITF_PORTAL_USER={contactId:contact,accountId:B};db.contact[0]._parentcustomerid_value=B;
  assert.doesNotMatch(ctx.drTab({id:F}),/data-act="drNew"/);
  await ctx.portalHydrateInternal();assert.match(ctx.drTab({id:G}),/data-act="drNew"/);
  releaseOld();assert.equal(await old,false);assert.match(ctx.drTab({id:G}),/data-act="drNew"/);assert.doesNotMatch(ctx.drTab({id:F}),/data-act="drNew"/);
  assert.equal(await ctx.A.drNew({dataset:{id:F}}),false,'fresh account lookup rejects previously owned record');
  db.contact[0]._parentcustomerid_value=A;
  assert.equal(await ctx.A.drNew({dataset:{id:G}}),false,'direct cached action rechecks changed server-side account even with unchanged browser principal');
  delete ctx.window.CITF_PORTAL_USER;assert.doesNotMatch(ctx.drTab({id:G}),/data-act="drNew"/);
  assert.equal(await ctx.A.drNew({dataset:{id:G}}),false);
  // Independent Xrm transport/reader parses the SAME raw Dataverse fixture.
  const x=vm.createContext({...ctx,S:{companies:{},apps:[],users:[],masters:{}},UI:{dvLive:{}},dvAvailable:()=>true});
  x.console={warn(){}};
  let registrationFailure=false;
  x.dvXrm=()=>({WebApi:{retrieveMultipleRecords:async(table,query)=>{if(registrationFailure&&table==='cicapos_companyregistration')throw Error('synthetic registration read failure');return {entities:copy(rows(table,query))};}}});
  load(x,['workflowGuid','workflowAccountProfile','dvCompanyKey','dvFmt','dvOpt','DV_CO_ST','DV_APP_ST','DV_DR_ST','DV_PAL_ST','DV_CQ_ST','dvRetrieve','dvHydrate','dvMapPalProduct']);
  assert.equal(await x.dvHydrate({silent:true}),true);
  const xrmA=x.S.apps.find(a=>a.id===F),xrmB=x.S.apps.find(a=>a.id===G);
  assert.equal(xrmA.id,portalA.id);assert.equal(xrmA.companyId,portalA.companyId,'independent readers resolve the same raw record/account');
  assert.equal(xrmB.companyId,B);assert.equal(x.S.apps.find(a=>a.id===U).companyId,'');assert.equal(x.S.apps.find(a=>a.id===N).companyId,'');
  assert.equal(x.S.palApps.find(p=>p.id===PAL).companyId,A);assert.equal(x.S.palApps.find(p=>p.id===id(11)).companyId,'');
  assert.equal(x.S.registrations[R].accountId,A);assert.equal(x.S.registrations[R2].accountId,A);
  assert.equal(x.S.companies[R],undefined);assert.equal(x.S.companies[R2],undefined,'registration GUIDs are not accounts');
  assert.equal(x.S.companies[A].companyId,'ACCOUNT-A');assert.equal(x.S.companies[B].companyId,'ACCOUNT-B');
  assert.equal(x.S.companies[A].br,'','neither registration is arbitrarily selected');
  // Actual navigation badge and list share the typed registration slice.
  Object.assign(x,{workflowConnected:()=>true,MASTER_DEF:{},meD:()=> 'Officer',alertBell:()=>'',ico:()=>'',C:()=>'',viewHead:()=>'',grid:(_key,_cols,rs)=>rs.map(r=>r.nameEn).join('|'),nb:()=>''});
  x.S.drs=[];x.S.tickets=[];x.UI.sel={coAll:true};
  load(x,['registrationSlice','registrationPendingRows','dShell','dCompanies','dVetQueue']);
  assert.equal(vm.runInContext('registrationPendingRows().length',x),2);
  assert.match(x.dCompanies(),/Company Registrations<span class="u-cnt">2<\/span>/);
  assert.match(x.dCompanies(),/Registration one\|Registration two/);
  const registrations=db.cicapos_companyregistration;db.cicapos_companyregistration=[];
  await x.dvHydrate({silent:true});x.S.companies[A].status='Pending Vetting';
  assert.equal(vm.runInContext('registrationSlice().length',x),0,'explicit empty registrations do not fall back to accounts');
  assert.doesNotMatch(x.dCompanies(),/Company Registrations<span class="u-cnt">/);
  db.cicapos_companyregistration=registrations;registrationFailure=true;await x.dvHydrate({silent:true});
  assert.match(x.dCompanies(),/Company registrations could not be read/);
  assert.doesNotMatch(x.dCompanies(),/Company Registrations<span class="u-cnt">/);
  // Restored legacy local keys remain the keys for real detail, DR, letter and chat readers.
  ctx.window.CITF_PORTAL_USER={contactId:contact};db.contact[0]._parentcustomerid_value=A;
  const legacy=ctx.S.apps.find(a=>a.id===F);legacy.id='legacy-app';legacy.items=[];legacy.queries=[{id:'legacy-topic',field:'Legacy topic',q:'Question',ans:'Answer'}];
  ctx.S.drs=[{id:'legacy-dr',ref:'DR-LEGACY',appId:'legacy-app',type:'First instalment',status:'Submitted',lines:[]}];
  ctx.S.masters.letters=[{kind:'query',body:'Case {Ref}\n{Queries}'}];
  Object.assign(ctx,{rule:()=>1,addDays:()=>new Date()});
  load(ctx,['app','dr','tkCase','letterTpl','letterFields','letterHtml']);
  await ctx.portalHydrateInternal();
  assert.equal(legacy.id,'legacy-app');assert.equal(legacy._dvId,F);
  assert.match(ctx.internalDetail('legacy-app'),/FUND-A/);
  assert.match(ctx.internalDetail('legacy-app','correspondence'),/Legacy topic/);
  assert.equal(ctx.tkCase({caseType:'Disbursement',caseId:'legacy-dr'}).app.id,'legacy-app');
  assert.equal(ctx.tkCase({caseType:'Application',caseId:'legacy-app'}).app.id,'legacy-app');
  assert.match(ctx.letterHtml({kind:'query',appId:'legacy-app',drId:'legacy-dr'}),/Case FUND-A/);
  assert.match(ctx.drTab(legacy),/data-act="drNew"/);
  assert.equal(await ctx.A.drNew({dataset:{id:'legacy-app'}}),true);
  assert.equal(nav.at(-1),'/disbursement-request/?id='+F,'validated native key uses _dvId without rewriting local id');
  console.log('PASS shared workflow: independent portal/Xrm readers, same raw Funding/account, registration separation, current-session owned entry, simple omission/null, failure/loading/late response and actual detail/chat renderers');
})().catch(e=>{console.error(e);process.exitCode=1;});
