// Production portal writes -> shared synthetic Dataverse rows -> production Power Apps readers.
// No network or tenant writes. Run: node tests/record-connectivity.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const portalHarness=fs.readFileSync('tests/portal-company.cjs','utf8').split('// Account scope follows')[0];
const holder={require,console,URLSearchParams};
vm.runInNewContext(portalHarness+';globalThis.h={context,form,at,owner,decl};',holder);
const {context,form,at,owner}=holder.h;
const clone=x=>JSON.parse(JSON.stringify(x));
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const funding=id(1),item=id(2),other=id(3),pal=id(4);
function transport(){
 const rows=new Map(),calls=[];let sequence=20,fail='',afterCreate=null;
 rows.set('cicapos_fundingapplications('+funding+')',{cicapos_fundingapplicationid:funding,cicapos_name:'FUND-SYNTHETIC',cicapos_status:542400009});
 rows.set('cicapos_fundingitems('+item+')',{cicapos_fundingitemid:item,_cicapos_fundingapplicationid_value:funding,cicapos_name:'Synthetic equipment',cicapos_quantity:1,cicapos_unitprice:100});
 rows.set('cicapos_palapplications('+pal+')',{cicapos_palapplicationid:pal,cicapos_name:'PAL-SYNTHETIC'});
 const keys={cicapos_companyregistrations:'cicapos_companyregistrationid',cicapos_casequeries:'cicapos_casequeryid',cicapos_disbursementrequests:'cicapos_disbursementrequestid'};
 async function fetch(url,options={}){
  const path=String(url).split('/_api/')[1] || String(url).split('/api/data/v9.2/')[1];
  assert.ok(path,'only expected Dataverse paths');const key=path.split('?')[0],method=options.method||'GET';calls.push({key,method});
  if(fail===method) return response(403,{});
  if(method==='GET' && key==='cicapos_fundingitems') return response(200,{value:[...rows].filter(([k])=>k.startsWith(key+'(')).map(([,v])=>clone(v))});
  if(method==='GET') return rows.has(key)?response(200,clone(rows.get(key))):response(404,{});
  if(method==='PATCH'){
   const old=rows.get(key);assert.equal(options.headers['If-Match'],old['@odata.etag']);
   if(fail==='conflict')return response(412,{});
   Object.assign(old,JSON.parse(options.body));old['@odata.etag']='W/"2"';return response(204,null);
  }
  assert.equal(method,'POST');const body=JSON.parse(options.body),pk=keys[key],row={...body,cicapos_name:body.cicapos_name||'SYN-'+(++sequence),'@odata.etag':'W/"1"'};
  assert.ok(pk);const rowKey=key+'('+body[pk]+')';assert.ok(!rows.has(rowKey),'never duplicate a confirmed client GUID');
  for(const [name,value] of Object.entries(body))if(name.endsWith('@odata.bind')){row['_'+name.replace('@odata.bind','')+'_value']=value.match(/\(([^)]+)\)/)[1];delete row[name];}
  if(row.cicapos_line_request)row.cicapos_line_request=row.cicapos_line_request.map(l=>({cicapos_disbursementlineid:id(++sequence),_cicapos_disbursementrequestid_value:row[pk],_cicapos_fundingitemid_value:l['cicapos_fundingitemid@odata.bind'].match(/\(([^)]+)\)/)[1],cicapos_claimamount:l.cicapos_claimamount,cicapos_spentamount:l.cicapos_spentamount}));
  rows.set(rowKey,row);if(afterCreate)afterCreate();return response(204,null);
 }
 const response=(status,body)=>({status,ok:status>=200&&status<300,text:async()=>body?JSON.stringify(body):'',json:async()=>body});
 return {rows,calls,fetch,set fail(v){fail=v},set afterCreate(v){afterCreate=v},uuid:()=>id(++sequence)};
}
function portal(db){
 const c=context();for(const name of ['app','dr'])c.run(holder.h.decl.get(name));c.UI=c.run('UI');c.location.hostname='site-9m48j.powerappsportals.com';c.crypto=c.window.crypto={randomUUID:db.uuid};c.CitfRecords=c.window.CitfRecords;c.fetch=db.fetch;c.dvToken=async()=> 'synthetic-token';
 c.run(`CUR='#/p/register';S.apps=[{id:'local-app',_dvId:'${funding}',ref:'FUND-SYNTHETIC',status:'Approved',companyId:'c1',items:[{id:'local-item',_dvId:'${item}',product:'Synthetic equipment',qty:1,unit:100,approved:100,scheme:'ACT'}],queries:[],history:[]}];S.drs=[];S.palApps=[{id:'local-pal',_dvId:'${pal}'}];S.tickets=[];`);
 return c;
}
const valid={appCat:'Levy-paying contractor',levyNo:'LC-0123456',staff:'12',sizeDecl:true,mgName:'Manager',mgTitle:'Director',bankName:'Bank',bankAcct:'12345678901234567',bankHolder:'Synthetic applicant',declTrue:true,nar1:'NAR1.pdf',stmt:'Statement.pdf',stmtDate:'2026-12-01',sh0_name:'Synthetic owner',sh0_kind:'Individual',sh0_pct:'100',nameEn:'Synthetic applicant',nameTc:'測試',type:'Main Contractor',address:'Office',cName:'Synthetic contact',cEmail:'synthetic-intake@example.com',cMobile:'91234567',br:'01234567',branch:'000',brExpiry:'2027-12-01',consent1:true};
(async()=>{
 const db=transport(),c=portal(db);at(c,'admin-a');c.run('registrationDraft().otpE=true;registrationDraft().otpM=true');
 const count=Object.keys(c.S.companies).length,el=form(c,valid,owner(c));
 await Promise.all([c.A.regSubmit(el),c.A.regSubmit(el)]);
 assert.equal(Object.keys(c.S.companies).length,count+1,'one local confirmation for repeated clicks '+JSON.stringify({err:c.UI.err,calls:db.calls,toast:c.toastMessages}));
 const local=c.S.companies[c.S.lastReg],registration=db.rows.get('cicapos_companyregistrations('+local._dvRegistrationId+')');
 assert.ok(registration);assert.equal(local.regRef,registration.cicapos_name);assert.equal(local.companyId,'');assert.equal(registration.cicapos_brnumber,'01234567');assert.equal(registration.cicapos_branchcode,'000');assert.equal(registration.cicapos_companytype,542400000);
 assert.equal(registration.cicapos_contactid,undefined);assert.equal(registration.cicapos_accountid,undefined);assert.doesNotMatch(JSON.stringify(registration),/12345678901234567|otpE|NAR1\.pdf/);
 assert.equal(db.calls.filter(x=>x.method==='POST').length,1);
 console.log('PASS registration: real validation/wrappers, concurrent clicks, server reference, separate identity, exact codes; no account creation or bank/OTP/file payload');
 c.run('CUR="#/p/messages/new";UI.tkForm={};');
 const qa=form(c,{cs:'app:local-app',cat:'Other',subject:'Synthetic subject',text:'Synthetic question'});
 await Promise.all([c.A.tkSend(qa),c.A.tkSend(qa)]);
 const ticket=c.S.tickets[0];assert.equal(c.S.tickets.length,1,JSON.stringify({err:c.UI.err,calls:db.calls,toast:c.toastMessages}));assert.ok(ticket._dvId);assert.equal(ticket.ref,ticket._dvId);
 const question=db.rows.get('cicapos_casequeries('+ticket._dvId+')');assert.equal(question._cicapos_fundingapplicationid_value,funding);assert.equal(question.cicapos_name,'Synthetic subject');assert.equal(question.cicapos_question,'Synthetic question');
 assert.equal(question._cicapos_disbursementrequestid_value,undefined);
 assert.match(c.run('messageComposer(S.tickets[0])'),/Refresh answer/);assert.doesNotMatch(c.run('messageComposer(S.tickets[0])'),/data-act="tkReply"|Attach a file/);
 const old=clone(ticket);c.A.tkReply({dataset:{id:ticket.id}});assert.deepEqual(clone(ticket),old,'legacy browser reply cannot fake persistence');
 const claim={type:'First instalment',submittedOn:new Date().toISOString(),lines:[{itemId:'local-item',spent:100,claim:50}]};
 c.UI.drForm={exp:[]};c.UI.drApp='local-app';
 const request=await c.CitfRecords.disbursement(c.UI.drForm,claim,c.S.apps[0]);
 assert.equal(request._cicapos_fundingapplicationid_value,funding);assert.equal(request.cicapos_claimedamount,50);assert.equal(request.cicapos_line_request.length,1);assert.equal(request.cicapos_line_request[0]._cicapos_fundingitemid_value,item);
 c.S.drs.push({id:'local-dr',_dvId:request.cicapos_disbursementrequestid,appId:'local-app'});
 await c.CitfRecords.question({cs:'dr:local-dr',subject:'DR question',text:'Request status?'});
 await c.CitfRecords.question({cs:'pal:local-pal',subject:'PAL question',text:'Listing status?'});
 // Exercise the complete scripts and async DR wrapper chain, including AI companion behavior.
 const pkg=fs.readFileSync('tests/prepare-flow-test.cjs','utf8').split('(async () =>')[0];
 const ph={require,console,__dirname:__dirname,process,URL,URLSearchParams,Blob,TextEncoder,TextDecoder};
 vm.runInNewContext(pkg+';globalThis.make=browser;',ph);
 const complete=ph.make(fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8')),fc=complete.c,fullDb=transport();
 const fullRun=s=>vm.runInContext(s,fc);fc.UI=fullRun('UI');fc.S=fullRun('S');fc.A=fullRun('A');fc.fetch=fullDb.fetch;fc.crypto={randomUUID:fullDb.uuid};fc.dvToken=async()=> 'synthetic-token';fc.location.hostname='site-9m48j.powerappsportals.com';
 fc.S.sessions.portal=fc.S.users.find(u=>u.email==='carmen.lau@harbourbuild.example.com').id;
 const coid=fullRun('myCo().id');
 fullRun(`S.apps=[{id:'full-app',_dvId:'${funding}',ref:'FUND-SYNTHETIC',status:'Approved',companyId:'${coid}',items:[{id:'full-item',_dvId:'${item}',product:'Synthetic equipment',qty:1,unit:100,approved:70,scheme:'ACT'}],queries:[],history:[]}];S.drs=[];UI.drApp='full-app';UI.drForm={type:'First instalment',exp:[{item:'full-item',inv:'INV-SYNTHETIC',amt:100}]};CUR='#/p/app/full-app/claims';`);
 const submit=complete.form({type:'Deposit (first instalment)',paid:'yes'});submit.dataset.id='full-app';
 await Promise.all([fc.A.drSubmit(submit),fc.A.drSubmit(submit)]);
 assert.equal(fc.S.drs.length,1,JSON.stringify(fc.UI.err));assert.equal(fc.UI.drForm,null);assert.ok(fc.S.drs[0]._dvId);assert.equal(fc.S.drs[0].docs.length,0,'no fake evidence injected by wrappers');assert.equal(fc.S.drs[0].aiReview.pass,null);assert.equal(fullDb.calls.filter(x=>x.method==='POST').length,1);
 assert.equal(fc.S.drEvidenceDrafts[fc.S.drs[0]._dvId].exp[0].inv,'INV-SYNTHETIC');
 console.log('PASS full portal DR action: real reconciliation, async core/AI wrappers, one create on double click, no fake evidence, retained invoice draft');
 // Feed the exact rows created above through the existing Power Apps hydration and detail pages.
 const backendPrefix=fs.readFileSync('tests/d365-company-pal.cjs','utf8').split('(async()=>')[0];
 const bh={require,console,process};vm.runInNewContext(backendPrefix+';globalThis.h={ctx,run,decl};',bh);const {ctx,run,decl}=bh.h;
 const table={cicapos_companyregistration:'cicapos_companyregistrations',cicapos_casequery:'cicapos_casequeries',cicapos_disbursementrequest:'cicapos_disbursementrequests',cicapos_fundingapplication:'cicapos_fundingapplications',cicapos_fundingitem:'cicapos_fundingitems'};
 ctx.dvRetrieveKey=async k=>{const entity=run('DV_KEY_ENTITY')[k];return {entities:entity==='cicapos_disbursementline'?clone(request.cicapos_line_request):[...db.rows].filter(([key])=>key.startsWith((table[entity]||'NO-TABLE')+'(')).map(([,value])=>clone(value))}};
 for(const name of ['dTicketLive','opsTicketParent','opsTicketCompany','opsFunding','opsParent','opsRelated','opsAnswerQuestion','opsQuestionComposer'])vm.runInContext(decl.get(name),ctx);
 assert.equal(await run('dvHydrate({silent:true})'),true);
 assert.equal(ctx.S.companies[local._dvRegistrationId].registrationRef,registration.cicapos_name);assert.equal(ctx.S.companies[local._dvRegistrationId].companyId,'');
 assert.equal(ctx.S.drs[0].id,request.cicapos_disbursementrequestid);assert.equal(ctx.S.drs[0].lines[0].spent,100);
 const bt=ctx.S.tickets.find(t=>t.id===ticket._dvId);assert.equal(bt.subject,'Synthetic subject');assert.equal(bt.msgs[0].text,'Synthetic question');
 ctx.t=bt;assert.match(run('dTicketLive(t)'),/recordAnswer/);
 const x={Utility:{getGlobalContext:()=>({getClientUrl:()=> 'https://synthetic.crm.example'})},WebApi:{retrieveRecord:async(_entity,key)=>clone(db.rows.get('cicapos_casequeries('+key+')'))}};
 ctx.dvClient=()=>x;ctx.dvRowId=t=>t.id;ctx.tks=()=>ctx.S.tickets;ctx.formData=()=>({answer:'Synthetic CIC answer'});ctx.fetch=db.fetch;ctx.answerEl={dataset:{id:bt.id}};
 assert.equal(await run('opsAnswerQuestion(answerEl)'),true);assert.equal(db.rows.get('cicapos_casequeries('+bt.id+')').cicapos_answer,'Synthetic CIC answer');assert.equal(bt.status,'Answered');
 await c.CitfRecords.refreshQuestion(ticket);assert.equal(ticket.msgs[1].text,'Synthetic CIC answer');assert.equal(ticket.status,'Answered');assert.equal(await run('opsAnswerQuestion(answerEl)'),false,'do not overwrite an existing answer');
 // Contract check against exported metadata and the actual portal field allowlists.
 const settings=fs.readFileSync('portal/cic-portal-app---site-9m48j/sitesetting.yml','utf8');
 for(const [tableName,entityName,samples] of [
  ['cicapos_companyregistration','cicapos_Companyregistration',[registration]],
  ['cicapos_casequery','cicapos_Casequery',[question]],
  ['cicapos_disbursementrequest','cicapos_Disbursementrequest',[request]],
  ['cicapos_disbursementline','cicapos_Disbursementline',request.cicapos_line_request]]){
   const xml=fs.readFileSync('solution/CICAPOS/src/Entities/'+entityName+'/Entity.xml','utf8');
   const allowed=settings.split('Webapi/'+tableName+'/fields')[1].split('adx_value: ')[1].split('\n')[0].split(',');
   for(const row of samples)for(let key of Object.keys(row)){
    if(key==='@odata.etag'||key==='cicapos_line_request')continue;
    key=key.replace(/^_(cicapos_.+)_value$/,'$1');
    assert.ok(xml.toLowerCase().includes('<logicalname>'+key+'</logicalname>'),tableName+' metadata: '+key);
    assert.ok(allowed.includes(key),tableName+' portal field: '+key);
   }
 }
 assert.match(fs.readFileSync('solution/CICAPOS/src/Other/Relationships/cicapos_Disbursementrequest.xml','utf8'),/<NavigationPropertyName>cicapos_line_request<\/NavigationPropertyName>/);
 assert.equal(run('DV_DR_ST[542400006]'),'Approved');assert.equal(run('DV_DR_ST[542400007]'),'Rejected');
 console.log('PASS shared rows: all three intake types -> real backend hydration/fields/details; conditional first answer -> same portal question GUID; separate Funding/DR/PAL lookups');
 // Ambiguous writes retain the client GUID, and a retry confirms rather than duplicates.
 const retryDb=transport(),r=portal(retryDb),draft={...valid};retryDb.afterCreate=()=>{retryDb.fail='GET'};
 await assert.rejects(r.CitfRecords.registration(draft),/confirm/);assert.ok(draft._recordSubmission.id);retryDb.fail='';retryDb.afterCreate=null;
 await r.CitfRecords.registration(draft);assert.equal(retryDb.calls.filter(x=>x.method==='POST').length,1);await assert.rejects(r.CitfRecords.registration({...draft,nameEn:'Changed'}),/previous submission/);
 const failedDb=transport(),f=portal(failedDb);at(f,'admin-a');f.run('registrationDraft().otpE=true;registrationDraft().otpM=true');failedDb.fail='POST';const before=Object.keys(f.S.companies).length;
 await f.A.regSubmit(form(f,valid,owner(f)));assert.equal(Object.keys(f.S.companies).length,before);assert.equal(f.run('registrationDraft().nameEn'),'Synthetic applicant');assert.ok(f.UI.err.registration);
 failedDb.fail='';failedDb.rows.get('cicapos_fundingapplications('+funding+')').cicapos_status=542400001;
 await assert.rejects(f.CitfRecords.disbursement({},claim,f.S.apps[0]),/approved/);
 failedDb.rows.get('cicapos_fundingapplications('+funding+')').cicapos_status=542400009;failedDb.rows.get('cicapos_fundingitems('+item+')')._cicapos_fundingapplicationid_value=other;
 await assert.rejects(f.CitfRecords.disbursement({},claim,f.S.apps[0]),/does not belong/);
 await assert.rejects(f.CitfRecords.question({cs:'app:missing',subject:'x',text:'y'}),/saved/);
 const migrationDb=transport(),m=portal(migrationDb);delete m.S.apps[0].items[0]._dvId;
 await m.CitfRecords.disbursement({},claim,m.S.apps[0]);assert.equal(m.S.apps[0].items[0]._dvId,item,'exact parent-scoped old item recovery');
 const ambiguousDb=transport(),amb=portal(ambiguousDb);delete amb.S.apps[0].items[0]._dvId;ambiguousDb.rows.set('cicapos_fundingitems('+other+')',{...ambiguousDb.rows.get('cicapos_fundingitems('+item+')'),cicapos_fundingitemid:other});
 await assert.rejects(amb.CitfRecords.disbursement({},claim,amb.S.apps[0]),/uniquely matched/);
 const scopeDb=transport(),sc=portal(scopeDb);scopeDb.afterCreate=()=>{sc.S.sessions.portal=null};await assert.rejects(sc.CitfRecords.registration({...valid}),/session changed/);
 // Failed/conflicting backend writes retain the answer without presenting success.
 const open=ctx.S.tickets.find(t=>t.id!==bt.id);ctx.answerEl.dataset.id=open.id;ctx.formData=()=>({answer:'Retained answer'});db.fail='conflict';assert.equal(await run('opsAnswerQuestion(answerEl)'),false);assert.equal(ctx.UI.caseAnswerDrafts[open.id],'Retained answer');assert.equal(open.msgs.length,1);
 console.log('PASS failure boundaries: ambiguous POST/readback, same-GUID retry, changed payload, retained drafts, failed API, unapproved parent, foreign item, missing case, session switch, answer conflict');
})().catch(error=>{console.error(error);process.exitCode=1});
