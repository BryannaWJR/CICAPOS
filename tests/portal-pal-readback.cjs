const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const acorn=require('../.local/deploy-tools/node_modules/acorn');
const source=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8'),decl=new Map();
for(const [,s]of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))for(const n of acorn.parse(s,{ecmaVersion:'latest'}).body){if(n.type==='FunctionDeclaration')decl.set(n.id.name,s.slice(n.start,n.end));if(n.type==='VariableDeclaration')for(const d of n.declarations)if(d.id.name&&d.init)decl.set(d.id.name,n.kind+' '+s.slice(d.start,d.end)+';');}
const gid=n=>`${String(n).padStart(8,'0')}-2222-4222-8222-222222222222`,account=gid(2),other=gid(3),contact=gid(4),otherContact=gid(5),sameAccountContact=gid(6);
let requests=[],writes=[],rows=new Map(),sequence=100,omittedField='',release=null,pause=false,pauseIdentity=false,releaseIdentity=null,pauseScheme=false,releaseScheme=null;
const ctx=vm.createContext({window:{CITF_PORTAL_USER:{contactId:contact},CITF_NATIVE_CASE_READY:'false'},console:{warn(){}},Response,
  workflowConnected:()=>true,dvToken:async()=>'',dvClient:()=>null,dvCanWrite:()=>true,dvAvailable:()=>false,
  dvSchemeMap:async()=>{if(pauseScheme){pauseScheme=false;await new Promise(r=>releaseScheme=r);}return {ACT:gid(10)};},palNoteBody:p=>p.note||'',save(){},render(){},toast(){},
  UI:{},S:{palApps:[],seq:{}},pPage:(_,s)=>s,A:Object.fromEntries(['palNew','palDraft','palCatSave','palItemSave','palDeclSave','palSubmit','palRequestsRefresh','palNewSave','palChangeSave'].map(n=>[n,()=>{throw Error('closed action invoked '+n);} ])),workflowUnavailable:()=>false,
  fetch:async(url,options={})=>{
    requests.push({url,method:options.method||'GET'});
    if(url.startsWith('/_api/contacts(')){
      const current=ctx.window.CITF_PORTAL_USER.contactId;
      if(pauseIdentity){pauseIdentity=false;await new Promise(r=>releaseIdentity=r);}
      return new Response(JSON.stringify({contactid:current,_parentcustomerid_value:current===otherContact?other:account,'_parentcustomerid_value@Microsoft.Dynamics.CRM.lookuplogicalname':'account'}));
    }
    const method=options.method||'GET';
    if(method==='POST'){
      const body=JSON.parse(options.body),id=gid(sequence++);
      writes.push({method,body,id});
      if(pause){pause=false;await new Promise(r=>release=r);}
      const owner=body['cicapos_applicantid@odata.bind'].match(/\(([^)]+)\)/)[1];
      rows.set(id,{cicapos_palapplicationid:id,_cicapos_applicantid_value:owner,cicapos_name:'SAVED-'+id,cicapos_status:body.cicapos_status,cicapos_submittedon:null});
      return new Response(JSON.stringify({cicapos_palapplicationid:id}));
    }
    if(method==='PATCH'){
      const id=url.match(/\(([^)]+)\)/)[1],body=JSON.parse(options.body);assert.ok(rows.has(id));writes.push({method,body,id});Object.assign(rows.get(id),body);return new Response('');
    }
    const parsed=new URL(url,'http://fixture'),filter=parsed.searchParams.get('$filter')||'';
    if(parsed.pathname==='/_api/cicapos_palapplications'){
      const wanted=filter.match(/cicapos_palapplicationid eq ([\w-]+)/)?.[1],owner=filter.match(/_cicapos_applicantid_value eq ([\w-]+)/)?.[1];
      assert.ok(owner,'every PAL read must have a current account server filter');
      const result=[...rows.values()].filter(r=>(!wanted||r.cicapos_palapplicationid===wanted)&&r._cicapos_applicantid_value===owner).map(r=>{const copy={...r};if(omittedField)delete copy[omittedField];return copy;});
      return new Response(JSON.stringify({value:result}));
    }
    return new Response(JSON.stringify({value:[]}));
  }
});
const names=['workflowGuid','workflowSessionSignal','dvPortalUser','dvPortalAccount','dvFmt','dvOpt','DV_PAL_ST','dvGuid','dvWrite','portalRows','dvSchemeId','PAL_ACCESS_STATE','PAL_DRAFT_QUEUES','palAccess','palStill','dvReadPal','dvPalName','dvPushPal','palPersist','repairPalRefs','portalHydratePal','vPalApply'];
vm.runInContext(names.map(n=>{assert.ok(decl.has(n),n);return decl.get(n);}).join('\n'),ctx);
const gateStart=source.indexOf('Object.keys(A).filter(name => /^pal/.test(name)');
const changeStart=source.indexOf('const PAL_CHANGE_PRESENTATION =');
vm.runInContext(source.slice(changeStart,gateStart),ctx);
vm.runInContext(source.slice(gateStart,source.indexOf("['drNew',",gateStart)),ctx);
let draftSequence=1;
const draft=()=>({id:'business-draft-'+draftSequence++,companyId:account,scheme:'ACT',status:'Draft',name:'Synthetic item',price:12,items:[]});
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
  const p=draft();
  for(const action of [()=>ctx.palPersist(p,true),()=>ctx.dvPushPal(p),()=>ctx.dvReadPal(gid(100)),()=>ctx.dvPalName(gid(100)),()=>ctx.dvWrite('PATCH','cicapos_palapplications',gid(100),{cicapos_name:'repair'})])await assert.rejects(action(),/permission check/);
  assert.equal(await ctx.portalHydratePal({force:true}),false);assert.equal(ctx.repairPalRefs(),false);assert.match(ctx.vPalApply(p.id,1),/verified/);
  assert.equal(ctx.palStartChange({_dvVendorId:account}),false);
  for(const action of Object.values(ctx.A))assert.equal(await action({dataset:{id:p.id}}),false);
  assert.equal(requests.length,0);assert.equal(writes.length,0,'closed gate gives zero reads/writes across actual low-level and startup/read/repair paths');
  ctx.window.CITF_NATIVE_CASE_READY='true';
  const schema=fs.readFileSync('solution/CICAPOS/src/Entities/cicapos_Palapplication/Entity.xml','utf8').match(/<optionset Name="cicapos_palapplication_cicapos_status">([\s\S]*?)<\/optionset>/)[1];
  const expected=Object.fromEntries([...schema.matchAll(/<option value="(\d+)"[\s\S]*?<label description="([^"]+)"/g)].map(m=>[m[1],m[2]]));
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(DV_PAL_ST)',ctx)),expected,'all eleven choices are mapped from the entity contract');
  const knownId=gid(90);rows.set(knownId,{cicapos_palapplicationid:knownId,_cicapos_applicantid_value:account,cicapos_status:542400000});
  for(const [code,label] of Object.entries(expected)){rows.get(knownId).cicapos_status=Number(code);assert.equal((await ctx.dvReadPal(knownId)).cicapos_status,Number(code));assert.equal(vm.runInContext('DV_PAL_ST['+code+']',ctx),label);}
  rows.get(knownId).cicapos_status=542400999;await assert.rejects(ctx.dvReadPal(knownId),/could not be confirmed/);
  // The first identity response is slow. Registration order still determines POST/PATCH order.
  const slow=draft();const beforeIdentity=requests.filter(r=>r.url.startsWith('/_api/contacts(')).length;
  pauseIdentity=true;const slowDraft=ctx.palPersist(slow,true);await tick();
  const fastSubmit=ctx.palPersist({...slow,status:'Submitted',_localId:slow.id},true);await tick();
  assert.equal(requests.filter(r=>r.url.startsWith('/_api/contacts(')).length,beforeIdentity+1,'second identity lookup cannot overtake first enrolment');
  releaseIdentity();await Promise.all([slowDraft,fastSubmit]);assert.deepEqual(writes.map(w=>w.body.cicapos_status),[542400000,542400001]);
  writes=[];
  pause=true;const first=ctx.palPersist(p,true);await tick();
  const submit={...p,status:'Submitted',_localId:p.id};const second=ctx.palPersist(submit,true);await tick();
  assert.equal(writes.length,1);assert.equal(writes[0].body.cicapos_status,542400000);
  release();release=null;const [draftId,submittedId]=await Promise.all([first,second]);
  assert.equal(draftId,submittedId);assert.deepEqual(writes.map(w=>w.method),['POST','PATCH']);assert.equal(writes[1].body.cicapos_status,542400001);
  assert.equal(submit.status,vm.runInContext('DV_PAL_ST[542400001]',ctx));assert.equal(submit._dvId,draftId);assert.equal(submit._live,true);
  for(const field of ['cicapos_status','cicapos_palapplicationid','_cicapos_applicantid_value']){omittedField=field;await assert.rejects(ctx.palPersist({...p,status:'Draft'},true),/could not be confirmed/);}omittedField='';
  // Same company is not the same caller: switch while the scheme read is paused,
  // before any request can write. Neither a new principal nor an in-place mutation may substitute identity.
  for(const mutate of [false,true]) {
    rows=new Map();writes=[];ctx.window.CITF_PORTAL_USER={contactId:contact};
    pauseScheme=true;const pending=ctx.palPersist(draft(),true);await tick();
    assert.equal(typeof releaseScheme,'function');assert.equal(writes.length,0);
    if(mutate)ctx.window.CITF_PORTAL_USER.contactId=sameAccountContact;
    else ctx.window.CITF_PORTAL_USER={contactId:sameAccountContact};
    releaseScheme();releaseScheme=null;
    await assert.rejects(pending,/identity changed/);assert.equal(writes.length,0,'same-account contact change during scheme read gives zero POST/PATCH');
  }
  ctx.window.CITF_PORTAL_USER={contactId:contact};
  // A queued operation must revalidate the actor after its predecessor finishes.
  rows=new Map();writes=[];pause=true;const old=draft(),oldFirst=ctx.palPersist(old,true);await tick();
  const queued=ctx.palPersist({...old,status:'Submitted',_localId:old.id},true);await tick();
  const outcomes=Promise.allSettled([oldFirst,queued]);ctx.window.CITF_PORTAL_USER={contactId:otherContact};release();release=null;
  assert.ok((await outcomes).every(r=>r.status==='rejected'));assert.equal(writes.length,1,'queued old-identity submit performs no write');
  console.log('PASS actual PAL chain: schema 000-010/unknown, zero-IO closed gate, synchronous queue enrolment before slow identity, draft POST then submit PATCH on one GUID, strict readback, same-account scheme-pause zero writes and queued identity rejection');
})().catch(e=>{console.error(e);process.exitCode=1;});
