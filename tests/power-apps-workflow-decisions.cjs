// Offline, synthetic identities only. Exercises the production WR reader and answer handlers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const acorn = require('../.local/deploy-tools/node_modules/acorn');
const html = fs.readFileSync('solution/CICAPOS/src/WebResources/cicapos_d365ops.html','utf8');
const declarations = new Map(), actions = [];
for (const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  new vm.Script(script);
  for (const n of acorn.parse(script,{ecmaVersion:'latest'}).body) {
    if (n.type === 'FunctionDeclaration') declarations.set(n.id.name,script.slice(n.start,n.end));
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.name && d.init) declarations.set(d.id.name,n.kind+' '+script.slice(d.start,d.end)+';');
    if (n.type === 'ExpressionStatement' && /^A\.queryAnswer(?:Open|Save)\s*=/.test(script.slice(n.start,n.end))) actions.push(script.slice(n.start,n.end));
    if (n.type === 'ExpressionStatement' && script.slice(n.start,n.end).startsWith("['palStatus','palOfficer','palDecide'].forEach")) actions.push(script.slice(n.start,n.end));
  }
}
const ids = Object.fromEntries(['query','funding','registration','registration2','account','officer','product','pal','dr','payment','inspection'].map((name,i)=>[name,`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`]));
let roles, callerId, callerName, raw, fixtures, calls, notices, responseStatus, failGet, mutateReadback, beforePatch, getGate, getHook, modal, dialog;
const copy = value => structuredClone(value);
const x = {
  Utility:{getGlobalContext:()=>({getClientUrl:()=> 'https://crm.synthetic.invalid',userSettings:{userId:callerId,userName:callerName,roles:{forEach:fn=>roles.forEach(name=>fn({name}))}}})},
  WebApi:{retrieveRecord:async(entity,id,query)=>{
    calls.push({kind:'get',entity,id,query});
    if (getGate) { const gate=getGate; getGate=null; await gate; }
    if (failGet === entity) throw Error('403 synthetic read denied');
    if (getHook) await getHook(entity,id,query);
    if (entity==='cicapos_casequery') {
      const row=copy(raw);
      if (row.cicapos_status===542400001 && mutateReadback) mutateReadback(row);
      return row;
    }
    return copy((fixtures[entity] || []).find(row => row[entity+'id'] === id) || {[entity+'id']:id});
  }}
};
const ctx = vm.createContext({
  S:{masters:{schemes:[]},apps:[]},UI:{sel:{},dvLive:{counts:{}}},A:{},console,URL,location:{origin:'https://crm.synthetic.invalid'},
  dvClient:()=>x,dvWaitForXrm:async()=>x,dvApplySignedInUser:()=>{},dvElevateAdmin:async()=>{},dvLoadUsers:async()=>{},dvAvailable:()=>true,dvBindXrm:()=>x,
  dvRetrieveKey:async(k,q)=>{calls.push({kind:'list',k,q});return {entities:copy(fixtures[vm.runInContext('DV_KEY_ENTITY',ctx)[k]] || [])};},
  dvRetrieveAll:async()=>{throw Error('Synthetic read failure');},now:()=>new Date('2026-12-21T00:00:00Z'),uid:()=> 'unused',
  fetch:async(url,request)=>{
    calls.push({kind:'patch',url,request});
    if (beforePatch) await beforePatch();
    if (!roles.includes('CIC APOS Case Handler')) return {ok:false,status:403};
    if (responseStatus) return {ok:false,status:responseStatus};
    if (request.headers['If-Match']!==raw['@odata.etag']) return {ok:false,status:412};
    assert.equal(url,`https://crm.synthetic.invalid/api/data/v9.2/cicapos_casequeries(${ids.query})`);
    assert.equal(request.credentials,'same-origin'); assert.equal(request.method,'PATCH');
    assert.deepEqual(Object.keys(JSON.parse(request.body)).sort(),['cicapos_answer','cicapos_status']);
    Object.assign(raw,JSON.parse(request.body),{'@odata.etag':'W/"2"',_modifiedby_value:callerId});
    return {ok:true,status:204};
  },
  toast:(text,error)=>notices.push({text,error:!!error}),render:()=>{},closeModal:()=>{},modal:value=>{modal=value;},dlg:(...args)=>{dialog=args;},
  inCrmShell:()=>true,persona:()=> 'Administrator',isAdminD:()=>true,isApprover:()=>true,isOfficer:()=>true,
  document:{getElementById:()=>null},
  C:(label,act,data,opts)=>`<button data-act="${act}" ${opts?.dis?'disabled':''}>${label}</button>`,SEP:'',
  nb:(key,text)=>`<div>${text}</div>`,ico:()=>'',rule:()=>6,
  dShell:(on,cmd,body)=>cmd+body,dr:id=>ctx.S.drs.find(d=>d.id===id)
});
const names=['esc','pad','fmtD','fmtDT','money','sum','dvSeq','DV_KEY_ENTITY','DV_APP_ST','DV_CO_ST','DV_DR_ST','DV_PAL_ST','DV_CQ_ST','dvFmt','dvOpt','mkFundingItem','dvHydrate','company','app','tks','tkCase','tkStaffCaseLink','TK_SLA_DAYS','tkLast','tkTime','tkDate','tkUpdated','tkOldest','tkAge','opsDate','opsPaymentDate','opsRelated','opsParent','opsFunding','opsAmount','opsClaim','opsClaimValue','opsFormalQueries','opsTicketParent','opsTicketCompany','opsReadNotice','dTicketsLive','dTicketLive','dDrLive','dInspectionsLive','inspLiveOpen','grid','viewHead','formHead','bpfBar','sec','kv','subgrid','daysSince','registrationRows','dCompanyLive','palLiveRequestBody','palUserId','opsQueryIdentity','opsQueryCoiAllowed','opsQueryCoiState','opsQueryCoiNotice','opsQueryScope','opsQueryVisible','tkPendingCic','opsPendingQueryCount','opsPalConnected','opsQueryCaller','opsQueryParents','opsQueryParent','opsQueryMayAnswer','opsAnswerQuery','fld','bad','err','opsDemoPalDecide','opsPalChange','opsPatchPal','persistPalStatus','palMaySetStatus','palStatusSelect','palOfficerSelect','PAL_STATUS','palOfficerDirectory','opsRestorePalControls'];
vm.runInContext(names.map(n=>{assert.ok(declarations.has(n),n);return declarations.get(n);}).join('\n')+'\n'+actions.join('\n'),ctx);
ctx.dot=ctx.pill=value=>String(value || 'Unknown');ctx.UI.err={};ctx.document.querySelectorAll=()=>[];
const run=code=>vm.runInContext(code,ctx);
function reset() {
  roles=['CIC APOS Case Handler'];callerId=ids.officer;callerName='Synthetic Officer';ctx.S.sec={coi:[]};calls=[];notices=[];responseStatus=0;failGet='';mutateReadback=null;beforePatch=null;getGate=null;getHook=null;dialog=null;
  raw={cicapos_casequeryid:ids.query,cicapos_name:'SYNTHETIC-QUERY',cicapos_question:'Ordinary question',cicapos_answer:null,cicapos_status:542400000,'@odata.etag':'W/"1"',_cicapos_palapplicationid_value:ids.pal,_cicapos_disbursementrequestid_value:null,_cicapos_fundingapplicationid_value:null};
  fixtures={
    cicapos_companyregistration:[{cicapos_companyregistrationid:ids.registration,cicapos_name:'REG-REFERENCE-ONLY',cicapos_legalname:'Same company name',cicapos_status:542400004,_cicapos_accountid_value:ids.account,_modifiedby_value:ids.officer,modifiedon:'2026-12-20T01:00:00Z'}, {cicapos_companyregistrationid:ids.registration2,cicapos_legalname:'Same company name',cicapos_status:542400001,_cicapos_accountid_value:ids.account}],
    cicapos_casequery:[raw],cicapos_fundingapplication:[{cicapos_fundingapplicationid:ids.funding,cicapos_name:'FUND-SYNTHETIC-1',cicapos_status:542400009,_cicapos_applicantid_value:ids.account}],
    cicapos_disbursementrequest:[{cicapos_disbursementrequestid:ids.dr,cicapos_status:542400006,_cicapos_fundingapplicationid_value:ids.funding}],
    cicapos_payment:[{cicapos_paymentid:ids.payment,cicapos_status:542400000,_cicapos_disbursementrequestid_value:ids.dr,cicapos_amount:20}],
    cicapos_preapprovedproduct:[{cicapos_preapprovedproductid:ids.product,cicapos_name:'Synthetic product',cicapos_code:'CAT-1',cicapos_status:542400000}],
    cicapos_palapplication:[{cicapos_palapplicationid:ids.pal,cicapos_status:542400003,_cicapos_preapprovedproductid_value:ids.product}],
    cicapos_inspection:[{cicapos_inspectionid:ids.inspection,cicapos_status:542400000,cicapos_result:542400000,cicapos_method:542400000,_cicapos_fundingapplicationid_value:ids.funding}]
  };
  ctx.UI.dvReads={tickets:{state:'ready'}};ctx.UI.dvLive={counts:{}};ctx.UI.queryAnswerDraft=null;
}
async function hydrate() { assert.equal(await run('dvHydrate({silent:true})'),true);ctx.ticket=ctx.S.tickets[0];return ctx.ticket; }
function draft(t=ctx.ticket) {return {id:t.id,caller:callerId,etag:t.etag,parents:JSON.stringify(t.parentLookups)};}
async function answer(text='Synthetic answer',t=ctx.ticket,d=draft(t)) {ctx.target=t;ctx.text=text;ctx.draft=d;return run('opsAnswerQuery(target,text,draft)');}
const patches=()=>calls.filter(c=>c.kind==='patch');
let checks=0;
async function check(name,fn) {reset();await hydrate();await fn();checks++;console.log('PASS '+name);}
(async()=>{
  await check('five readers retain exact native GUIDs and honest states',async()=>{
    assert.equal(ctx.S.companies[ids.registration].cicStatus,'Approved');
    assert.equal(ctx.S.companies[ids.registration].companyId,'');
    assert.equal(ctx.S.companies[ids.registration2].cicStatus,'Submitted');
    assert.equal(run('registrationRows().length'),2);
    ctx.registration=ctx.S.companies[ids.registration];const page=run('dCompanyLive(registration)');
    assert.ok(page.includes(ids.registration));assert.ok(page.includes(ids.officer));assert.match(page,/not a verified review decision actor/);
    assert.equal(ctx.S.drs[0].status,'Approved');assert.equal(ctx.S.drs[0].payments[0].status,'Compiled');
    ctx.drRecord=ctx.S.drs[0];assert.match(run('dDrLive(drRecord)'),/DisbursementRoutePlugin disabled/);
    ctx.pal=ctx.S.palApps[0];const pal=run('palLiveRequestBody(pal)');assert.ok(pal.includes(ids.product));assert.match(pal,/AEM publication[\s\S]*Unknown/);
    ctx.inspection=ctx.S.inspections[0];run('inspLiveOpen(inspection)');assert.ok(modal.includes(ids.inspection));assert.ok(modal.includes(ids.funding));assert.match(modal,/Outcome lock[\s\S]*Unknown/);
  });
  await check('actual open/save UI handlers and same Query GUID readback',async()=>{
    ctx.A.queryAnswerOpen({dataset:{id:ids.query}});assert.equal(dialog[2],'queryAnswerSave');
    const el={dataset:{id:ids.query},closest:()=>({querySelector:()=>({value:'Synthetic UI answer'})})};
    assert.equal(await ctx.A.queryAnswerSave(el),true);assert.equal(raw.cicapos_status,542400001);assert.equal(ctx.ticket.status,'Answered');
    assert.equal(patches().length,1);assert.equal(calls.filter(c=>c.kind==='get'&&c.entity==='cicapos_casequery').length,2);
    assert.equal(ctx.ticket.modifiedById,ids.officer);assert.ok(notices.at(-1).text.includes('same Query GUID'));assert.equal(ctx.ticket.msgs[1].on,null);
  });
  await check('same transport rejects all other roles despite Administrator persona',async()=>{
    for (const names of [[],['System Administrator'],['CIC APOS Reviewer'],['Applicant'],['CIC APOS Case Handler extra']]) {
      roles=names;assert.equal(run('opsQueryMayAnswer(ticket)'),false);assert.equal(await answer(),false);
    }
    assert.equal(patches().length,0);roles=['CIC APOS Case Handler'];assert.equal(await answer(),true);
  });
  await check('Funding and DR refuse missing, empty and populated local COI without authoritative source',async()=>{
    vm.runInContext(declarations.get('dTicket'),ctx);
    for(const type of ['Funding','Disbursement']) {
      raw._cicapos_palapplicationid_value=null;raw._cicapos_fundingapplicationid_value=type==='Funding'?ids.funding:null;raw._cicapos_disbursementrequestid_value=type==='Disbursement'?ids.dr:null;await hydrate();
      for(const coi of [undefined,[],[{appRef:'FUND-SYNTHETIC-1',officer:'Other demo officer'}],[{appRef:'FUND-SYNTHETIC-1',officer:'Synthetic Officer'}]]) {
        ctx.S.sec.coi=coi;
        assert.equal(run('opsQueryCoiState().state'),'not-loaded');assert.equal(run('opsQueryCoiState().confirmedEmpty'),false);
        assert.equal(run('opsQueryVisible(ticket)'),false);assert.equal(run('opsQueryMayAnswer(ticket)'),false);
        const page=run('dTicket(ticket.id)');assert.match(page,/not been loaded/);assert.doesNotMatch(page,/Ordinary question|queryAnswerOpen/);
        ctx.A.queryAnswerOpen({dataset:{id:ids.query}});assert.equal(dialog,null);
        assert.equal(await answer(),false);assert.equal(patches().length,0);
        const list=run('dTicketsLive()');assert.match(list,/not a confirmed empty policy/);assert.doesNotMatch(list,/Ordinary question/);assert.equal(run('opsPendingQueryCount()'),0);
        if(type==='Disbursement') {ctx.request=ctx.S.drs[0];assert.doesNotMatch(run('dDrLive(request)'),/Ordinary question/,'DR subgrid cannot reveal a blocked Query');}
      }
    }
  });
  await check('actual dApp Q&A hides all direct and indirect live ticket metadata and retains offline rows',async()=>{
    const needed=['dApp','tabLink','APP_STATUS','STEPS_OFFICER','tkBlock','tkRows','tkNewest','vMessages'];
    vm.runInContext(needed.map(name=>declarations.get(name)).join('\n'),ctx);
    Object.assign(ctx,{opsInit:()=>{},officerStep:()=>0,routeOf:()=> 'Approver',appAmt:()=>0,officerSelect:()=>'',statusSelect:()=>'',
      needLogin:()=>false,myCo:()=>ctx.S.companies[ids.account],pPage:(key,body)=>body});
    ctx.S.masters.checklists=[];ctx.S.sec.coi=[];
    const direct={...copy(ctx.ticket),caseType:'Funding',caseId:ids.funding,companyId:ids.account,id:ids.query,ref:'HIDDEN-DIRECT-NUMBER',subject:'HIDDEN-DIRECT-TOPIC',status:'HIDDEN-DIRECT-STATE',msgs:[{on:'2037-04-05T06:07:08Z',text:'hidden'}]};
    const indirect={...copy(direct),caseType:'Disbursement',caseId:ids.dr,id:ids.account,ref:'HIDDEN-DR-NUMBER',subject:'HIDDEN-DR-TOPIC',status:'HIDDEN-DR-STATE'};
    ctx.S.tickets=[direct,indirect];ctx.funding=ctx.S.apps[0];
    const hidden=['HIDDEN-DIRECT-NUMBER','HIDDEN-DIRECT-TOPIC','HIDDEN-DIRECT-STATE','HIDDEN-DR-NUMBER','HIDDEN-DR-TOPIC','HIDDEN-DR-STATE','2037','#/d/ticket/'+ids.query,'#/d/ticket/'+ids.account];
    const page=run('dApp(funding.id,"qa")');assert.match(page,/Enquiry tickets on this case/);
    for(const value of hidden)assert.ok(!page.includes(value),'actual dApp must hide '+value);
    for(const expression of ['tkBlock(funding)','tkBlock(funding,"'+ids.dr+'")','vMessages()','vMessages("'+ids.query+'")']) {
      const rendered=run(expression);for(const value of hidden)assert.ok(!rendered.includes(value),expression+' must hide '+value);
    }
    direct._live=false;indirect._live=false;
    const demoPage=run('dApp(funding.id,"qa")');
    for(const value of hidden)assert.ok(demoPage.includes(value),'offline dApp keeps '+value);
    assert.match(run('tkBlock(funding)'),/HIDDEN-DR-TOPIC|HIDDEN-DIRECT-TOPIC/);assert.match(run('vMessages()'),/HIDDEN-DIRECT-TOPIC/);
  });
  await check('forged loaded/empty flags and real-looking names cannot create COI authority',async()=>{
    raw._cicapos_palapplicationid_value=null;raw._cicapos_fundingapplicationid_value=ids.funding;await hydrate();
    ctx.UI.coi={state:'ready',confirmedEmpty:true,callerId:ids.officer,rows:[]};ctx.S.sec.coi=[];ctx.S.sec.coiLoaded=true;
    assert.equal(run('opsQueryCoiState().confirmedEmpty'),false);assert.equal(await answer(),false);assert.equal(patches().length,0);
    assert.equal((await x.WebApi.retrieveRecord('cicapos_fundingapplication',ids.funding,'')).cicapos_fundingapplicationid,ids.funding);
    assert.equal(run('opsQueryVisible(ticket)'),false,'parent readable does not establish COI authority');
  });
  await check('PAL single-parent path remains bounded by actual caller identity',async()=>{
    callerName='';assert.equal(run('opsQueryVisible(ticket)'),false);assert.equal(await answer(),false);callerName='Synthetic Officer';
    callerId='';assert.equal(run('opsQueryVisible(ticket)'),false);callerId=ids.officer;
    delete ctx.S.sec.coi;assert.equal(run('opsQueryMayAnswer(ticket)'),true);assert.equal(await answer(),true);
  });
  await check('live PAL routing refuses unknown or multiple typed parents',async()=>{
    vm.runInContext(declarations.get('dTicket'),ctx);ctx.ticket.parentLookups.Funding=ids.funding;
    assert.match(run('dTicket(ticket.id)'),/Access restricted/);assert.doesNotMatch(run('dTicket(ticket.id)'),/Ordinary question/);assert.equal(await answer(),false);
  });
  await check('live Open empty answer drives count, sort and waiting without changing demo states',async()=>{
    ctx.ticket.msgs[0].on='2026-12-18T00:00:00Z';
    const answered={...copy(ctx.ticket),id:ids.account,ref:'ANSWERED-FIRST',status:'Answered',statusCode:542400001,answer:'Already answered',msgs:[{on:'2026-12-01T00:00:00Z',text:'Answer exists'}]};
    ctx.ticket.ref='OPEN-SECOND';ctx.S.tickets=[answered,ctx.ticket];
    assert.equal(run('opsPendingQueryCount()'),1);const page=run('dTicketsLive()');assert.ok(page.indexOf('OPEN-SECOND')<page.indexOf('ANSWERED-FIRST'));assert.match(page,/1 awaiting CIC|3 d/);assert.match(page,/3 d/);
    ctx.ticket.answerKnown=false;assert.equal(run('opsPendingQueryCount()'),0);ctx.ticket.answerKnown=true;ctx.ticket.answer=' ';assert.equal(run('tkPendingCic(ticket)'),false);
    for(const status of ['Awaiting CIC','Open','Answered','Closed']) {ctx.demo={status,_live:false};assert.equal(run('tkPendingCic(demo)'),status==='Awaiting CIC');}
  });
  await check('Basic write record denial never reports success',async()=>{responseStatus=403;assert.equal(await answer(),false);assert.equal(ctx.ticket.status,'Open');assert.equal(raw.cicapos_answer,null);assert.ok(notices.at(-1).error);});
  await check('wrong parent, absent parent, unknown parent and multiple parents refuse',async()=>{
    const initial=copy(ctx.ticket);
    for(const change of [t=>{t.caseId=ids.account;},t=>{t.parentLookups.Funding=undefined;},t=>{t.parentLookups.PAL=null;},t=>{t.parentLookups.Funding=ids.funding;}]) {
      const t=copy(initial);change(t);assert.equal(await answer('x',t),false);
    }
    raw._cicapos_fundingapplicationid_value=ids.account;assert.equal(await answer(),false);assert.equal(patches().length,0);
  });
  await check('parent permission failure and invalid parent primary key refuse',async()=>{
    failGet='cicapos_palapplication';assert.equal(await answer(),false);assert.equal(patches().length,0);
  });
  await check('missing answer, missing ETag and unknown status stay unknown',async()=>{
    for(const key of ['cicapos_answer','@odata.etag','cicapos_status']) {const previous=raw[key];delete raw[key];await hydrate();assert.equal(await answer(),false);raw[key]=previous;}
    assert.equal(patches().length,0);
  });
  await check('stale editor and If-Match race refuse',async()=>{
    raw['@odata.etag']='W/"3"';assert.equal(await answer(),false);assert.equal(patches().length,0);
    raw['@odata.etag']='W/"1"';beforePatch=()=>{raw['@odata.etag']='W/"4"';raw.cicapos_answer='Other answer';raw.cicapos_status=542400001;};
    assert.equal(await answer(),false);assert.equal(raw.cicapos_answer,'Other answer');assert.equal(ctx.ticket.status,'Open');
  });
  await check('same row duplicate and independent-window duplicate produce one save',async()=>{
    const other=copy(ctx.ticket),otherDraft=draft(other);assert.equal(await answer(),true);assert.equal(await answer(),false);assert.equal(await answer('Other',other,otherDraft),false);assert.equal(patches().length,1);
  });
  await check('overlapping handler calls produce one patch',async()=>{
    let release;getGate=new Promise(resolve=>{release=resolve;});const d=draft();const one=answer('First',ctx.ticket,d);assert.equal(await answer('Second',ctx.ticket,d),false);release();assert.equal(await one,true);assert.equal(patches().length,1);
  });
  await check('two independent window handlers race on the same ETag',async()=>{
    const second=copy(ctx.ticket),secondDraft=draft(second);let release,count=0;
    const barrier=new Promise(resolve=>{release=resolve;});beforePatch=async()=>{if(++count===2)release();await barrier;};
    const results=await Promise.all([answer('Window one'),answer('Window two',second,secondDraft)]);
    assert.equal(results.filter(Boolean).length,1);assert.equal(patches().length,2);assert.equal(raw.cicapos_status,542400001);
    assert.equal(notices.filter(n=>!n.error).length,1);
  });
  await check('readback mismatch, unknown actor and server failure never echo success',async()=>{
    mutateReadback=row=>{row._modifiedby_value=ids.account;};assert.equal(await answer(),false);assert.equal(ctx.ticket.status,'Open');assert.equal(ctx.ticket._answerUncertain,true);assert.ok(notices.at(-1).error);assert.equal(await answer(),false);
  });
  await check('ambiguous server failure blocks replay until refresh',async()=>{responseStatus=500;assert.equal(await answer(),false);assert.equal(ctx.ticket._answerUncertain,true);assert.equal(await answer(),false);assert.equal(patches().length,1);});
  await check('transport exception cannot turn an unverified write into success',async()=>{beforePatch=()=>{throw Error('connection lost');};assert.equal(await answer(),false);assert.equal(ctx.ticket._answerUncertain,true);assert.ok(notices.at(-1).error);});
  await check('readback wrong GUID, parent, answer or status never commits local success',async()=>{
    const original=copy(raw),t=copy(ctx.ticket);
    for(const change of [row=>{row.cicapos_casequeryid=ids.account;},row=>{row._cicapos_fundingapplicationid_value=ids.account;},row=>{row.cicapos_answer='Different';},row=>{row.cicapos_status=542400002;}]) {
      raw=copy(original);ctx.ticket=copy(t);mutateReadback=change;assert.equal(await answer(),false);assert.equal(ctx.ticket.status,'Open');assert.ok(notices.at(-1).error);
    }
  });
  await check('caller change during a read prevents patch',async()=>{
    let release;getGate=new Promise(resolve=>{release=resolve;});const pending=answer();callerId=ids.account;release();assert.equal(await pending,false);assert.equal(patches().length,0);
  });
  await check('source option beats conflicting formatted annotation and missing stays unknown',async()=>{
    raw.cicapos_status=542400001;raw['cicapos_status@OData.Community.Display.V1.FormattedValue']='Awaiting CIC';await hydrate();assert.equal(ctx.ticket.status,'Answered');
    fixtures.cicapos_disbursementrequest[0].cicapos_status=542400099;fixtures.cicapos_disbursementrequest[0]['cicapos_status@OData.Community.Display.V1.FormattedValue']='Paid';await hydrate();assert.equal(ctx.S.drs[0].status,'');
    delete fixtures.cicapos_fundingapplication[0].cicapos_status;fixtures.cicapos_fundingapplication[0]['cicapos_status@OData.Community.Display.V1.FormattedValue']='Approved';
    delete fixtures.cicapos_palapplication[0].cicapos_status;fixtures.cicapos_palapplication[0]['cicapos_status@OData.Community.Display.V1.FormattedValue']='Listed';
    delete fixtures.cicapos_preapprovedproduct[0].cicapos_status;fixtures.cicapos_preapprovedproduct[0]['cicapos_status@OData.Community.Display.V1.FormattedValue']='Listed';
    await hydrate();assert.equal(ctx.S.apps[0].status,'');assert.equal(ctx.S.palApps[0].status,'');assert.equal(ctx.S.pal[0].status,'');
    ctx.UI.dvReads.cos={state:'error',denied:true};assert.equal(run('registrationRows().length'),0);
  });
  await check('answer length and empty field refuse without write',async()=>{assert.equal(await answer(' '),false);assert.equal(await answer('x'.repeat(4001)),false);assert.equal(patches().length,0);});
  await check('connected PAL controls and all existing adapters refuse persona authority',async()=>{
    ctx.record=ctx.S.palApps[0];const before=JSON.stringify(ctx.record);
    for(const key of ['palStatus','palOfficer','palDecide']) {ctx.control={dataset:{id:ctx.record.id,r:'Approved'},value:'Listed'};assert.equal(await run(`opsPalChange('${key}',control)`),false);}
    for(const key of ['palStatus','palOfficer','palDecide']) ctx.A[key](ctx.control);
    assert.equal(await run('opsPatchPal(record,{status:"Listed"},{cicapos_status:542400008})'),false);
    assert.equal(await run('persistPalStatus(record,{assign:true})'),false);
    assert.equal(run('palMaySetStatus("Under review")'),false);
    assert.match(run('palStatusSelect(record)'),/aria-label="Status" disabled/);
    assert.match(run('palOfficerSelect(record)'),/aria-label="Officer" disabled/);
    assert.equal(JSON.stringify(ctx.record),before);assert.equal(patches().length,0);
  });
  console.log(`PASS ${checks} production-handler scenarios; synthetic transport only, no network or cloud mutation.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
