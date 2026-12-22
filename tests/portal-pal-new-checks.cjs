// Execute the installed PAL companion actions, with deferred transport and actual source prompts.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const js=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js','utf8').split('/* BEGIN ITEM98 PAL NEW LISTING */')[1];
const service=fs.readFileSync('plugins/CICAPOS.Plugins/Ai/AiAssistService.cs','utf8');
const clone=x=>JSON.parse(JSON.stringify(x)), tick=()=>new Promise(setImmediate);
function setup(install=true){
 const requests=[],events=[],listeners={},item={id:'item',name:'Manual',model:'000012345678901234567890',spec:'IP66',mf:'Maker',supplier:'Vendor',launch:'2026-01-01',origin:'HK',local:'No',functions:'Camera detects workers',innovation:'Edge model',merits:'Reduces risk',price:'100.10',unit:'per set',obj:['Safety'],jobs:[{project:'Synthetic site'}],files:{}},p={id:'app',companyId:'vendor',kind:'New listing',status:'Draft',scheme:'ACT',items:[item],decl:{}};
 let file={fileName:'catalogue.pdf',fileBase64:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4\nSynthetic').toString('base64')},collected=null;
 const form={isConnected:true},el={dataset:{id:p.id,it:item.id,t:'Catalogue'},isConnected:true,closest:()=>form};
 const c={window:null,UI:{},location:{hostname:'localhost',hash:'#/p/palapp/app/i-item'},S:{palApps:[p]},console,atob:s=>Buffer.from(s,'base64').toString('binary'),setTimeout:()=>0,Date,Promise,WeakMap,Map,Set,
  route:()=>({area:'p',parts:c.location.hash.slice(4).split('/')}),myCo:()=>({id:'vendor',nameEn:'Vendor'}),workflowConnected:()=>false,workflowUnavailable:msg=>events.push(['denied',msg]),
  save:()=>events.push(['save']),render(){},paintModal(){},go:hash=>{c.location.hash=hash;events.push(['go',hash]);},toast:(...args)=>events.push(['toast',...args]),esc:String,rule:()=>10,now:()=>new Date('2026-12-21'),formData:()=>collected || {},
  closeModal:()=>{c.UI.modal=null;},CitfAi:{pickFile:async()=>file,assist:req=>new Promise((resolve,reject)=>requests.push({req,resolve,reject}))},
  A:{palCollect:()=>{if(collected)Object.assign(item,collected);return item;},palItemSave:()=>events.push(['originalSave']),palUp:()=>events.push(['originalUpload']),palExtractOk(){},palExtractCancel(){},palReviewFix(){},palDocuments(){}},
  document:{querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null,addEventListener:(name,fn)=>listeners[name]=fn},addEventListener:(name,fn)=>listeners[name]=fn,
  CitfPalHost:{close:()=>{c.UI.modal=null;},form:()=>collected || {},kind:()=>'',app:id=>id===p.id?p:null,gaps:()=>[],allGaps:()=>[],apply(){},preview:()=>{c.UI.modal={};events.push(['preview',clone(item.aiPending)]);},still:()=>true,signal:()=>'',queue:()=>events.push(['persist']),access:{},docs:{Catalogue:{},Specification:{},'Price list':{}},matrix:['Authorisation letter','Specification','Catalogue','Patent documents','Price list','Performance comparison']}
 };c.window=c;vm.createContext(c);
 const source=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
 vm.runInContext(source.slice(source.indexOf('function workflowGuid(value)'),source.indexOf('function workflowConnected()')),c);c.CitfPalHost.guid=c.workflowGuid;
 vm.runInContext(source.slice(source.indexOf('function palGapFields(gaps)'),source.indexOf('function palJobsPlain(')),c);c.CitfPalHost.fields=c.palGapFields;
 if(install)vm.runInContext(js,c);
 const result=(type='Catalogue',fields={name:'Document name',model:'00009999',mf:'Document maker',functions:'Document function'})=>({source:'local-stub',pass:true,issues:[],fields:{documentKind:type,readable:'true',evidence:'Exact synthetic quote',...fields}});
 return {c,p,item,el,requests,events,result,listeners,setFile:v=>file=v,setValues:v=>collected=v};
}
(async()=>{
 const t=setup(),{c,p,item,el}=t;
 for(const [category,expected] of [['ACT','tech'],['BIM','software'],['BIMT','course']]){p.scheme=category;assert.equal(c.CitfPalAi.kind(p),expected);assert.equal(c.CitfPalHost.kind(category),expected);}
 p.scheme='ACT';const before=clone(item);const upload=c.A.palUp(el);await tick();
 assert.equal(t.requests[0].req.currentValues.palTask,'document');assert.match(t.requests[0].req.fileBase64,/base64/);
 t.requests[0].resolve(t.result());await upload;
 assert.equal(item.name,before.name);assert.deepEqual(clone(item.files),before.files);assert.ok(item.aiPending);
 c.A.palExtractCancel(el);assert.equal(item.name,before.name);assert.deepEqual(clone(item.files),before.files);
 const successful=c.A.palUp(el);await tick();t.requests.at(-1).resolve(t.result());await successful;c.A.palExtractOk(el);
 assert.equal(item.name,'Document name');assert.equal(item.model,'00009999');assert.equal(item.files.Catalogue,'catalogue.pdf');assert.equal(item._palEvidence.Catalogue.quote,'Exact synthetic quote');
 const saved=clone(item);t.setFile(null);await c.A.palUp(el);assert.equal(item.name,saved.name);assert.equal(item.files.Catalogue,saved.files.Catalogue);
 for(const file of [{fileName:'x.pdf',fileBase64:'data:application/pdf;base64,'},{fileName:'x.exe',fileBase64:'data:application/pdf;base64,eA=='},{fileName:'x.pdf',fileBase64:'data:application/pdf;base64,'+Buffer.from('Not a PDF').toString('base64')}]){t.setFile(file);const n=t.requests.length;await c.A.palUp(el);assert.equal(t.requests.length,n);assert.deepEqual(clone(item.files),saved.files);}
 t.setFile({fileName:'new.pdf',fileBase64:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 new').toString('base64')});
 for(const bad of [t.result('Specification'),{source:'demo',pass:true,issues:[],fields:{}},t.result('Catalogue',{})]){const run=c.A.palUp(el);await tick();t.requests.at(-1).resolve(bad);await run;assert.equal(item.aiPending,null);assert.deepEqual(clone(item.files),saved.files);}
 const fail=c.A.palUp(el);await tick();t.requests.at(-1).reject(new Error('Synthetic service unavailable'));await fail;assert.equal(item._palUploads.Catalogue.state,'unavailable');assert.deepEqual(clone(item.files),saved.files);
 const old=c.A.palUp(el);await tick();const oldRequest=t.requests.at(-1),newer=c.A.palUp(el);await tick();oldRequest.resolve(t.result('Catalogue',{name:'STALE'}));await old;assert.equal(item.name,saved.name);t.requests.at(-1).resolve(t.result());await newer;c.UI.modal=null;c.A.palExtractOk(el);assert.equal(item.name,saved.name,'Closed preview cannot confirm');
 const away=c.A.palUp(el);await tick();t.listeners.hashchange();t.requests.at(-1).resolve(t.result('Catalogue',{name:'DEPARTED'}));await away;assert.equal(item.aiPending,null);
 // Exact amount strings survive; foreign currencies are evidence without conversion.
 el.dataset.t='Price list';const price=c.A.palUp(el);await tick();t.requests.at(-1).resolve(t.result('Price list',{currency:'HKD',price:'1234567890123.45',unit:'per licence'}));await price;c.A.palExtractOk(el);assert.equal(item.price,'1234567890123.45');
 const foreign=c.A.palUp(el);await tick();t.requests.at(-1).resolve(t.result('Price list',{currency:'USD',price:'12.34',unit:'per licence'}));await foreign;c.A.palExtractOk(el);assert.equal(item.price,'1234567890123.45');assert.equal(item._palEvidence['Price list'].fields.price,'12.34');
 for(const slot of c.CitfPalHost.matrix)item.files[slot]=item.files[slot] || 'synthetic.pdf';
 const check=c.CitfPalAi.check(p,item);await tick();assert.equal(t.requests.at(-1).req.currentValues.category,'ACT');assert.equal(t.requests.at(-1).req.currentValues.palTask,'content');t.requests.at(-1).resolve({source:'local-stub',pass:false,issues:[{field:'merits',severity:'error',message:'Quantify benefits.'}]});await check;assert.equal(item._palCheck.state,'warning');assert.ok(c.CitfPalAi.currentEntries(p,item).some(i=>/currency USD/.test(i.message)));
 const count=t.requests.length;await c.CitfPalAi.check(p,item);assert.equal(t.requests.length,count,'Unchanged content reuses the same result');
 item.spec='Changed';const changed=c.CitfPalAi.check(p,item);await tick();t.requests.at(-1).reject(new Error('Unavailable'));await changed;assert.equal(item._palCheck.state,'unavailable');
 item.spec='IP66';await c.CitfPalAi.check(p,item);assert.equal(t.requests.length,count+1,'Returning to reviewed values reuses the corresponding result');
 item.price='-1';assert.ok(c.CitfPalAi.rules(p,item).some(e=>e.key==='price'));item.price='1.01';item.launch='2026-02-30';assert.ok(c.CitfPalAi.rules(p,item).some(e=>e.key==='launch'));item.launch='2026-01-01';
 const draftBefore=t.events.length;await c.A.palItemSave({...el,dataset:{...el.dataset,draft:'1'}});assert.equal(t.events[draftBefore][0],'originalSave');
 // Non-new requests retain the existing handlers, and supplier closure prevents a request.
 p.kind='Change request';await c.A.palUp(el);assert.equal(t.events.at(-1)[0],'originalUpload');p.kind='New listing';p.companyId='other';const apiCount=t.requests.length;await c.A.palUp(el);assert.equal(t.requests.length,apiCount);assert.equal(t.events.at(-1)[0],'denied');p.companyId='vendor';
 for(const prompt of ['documentPrompt','contentPrompt'])assert.ok(service.includes(c.CitfPalAi[prompt].replaceAll('"','\\"')),'Server/direct prompt parity: '+prompt);
 assert.throws(()=>c.CitfPalAi.parseContent({pass:true,issues:[{field:'signer',severity:'warn',message:'Sign'}]}),/Incomplete/);
 const directReq={fileBase64:'data:application/pdf;base64,QQ==',docType:'Catalogue',currentValues:{palTask:'document',category:'ACT'}};
 const registered=c.CitfAi.assist(directReq);await tick();
 await assert.rejects(c.CitfPalAi.direct(directReq,{},async()=>JSON.stringify({documentKind:'Catalogue',readable:'true',evidence:'invented'}),async()=>({text:'Actual file contents'})),/does not match/);
 t.requests.at(-1).resolve({source:'local-stub',pass:true,issues:[]});await registered;
 const good=setup();for(const slot of good.c.CitfPalHost.matrix)good.item.files[slot]='selected.pdf';
 const saving=good.c.A.palItemSave(good.el);await tick();good.requests.at(-1).resolve({source:'local-stub',pass:false,issues:[{field:'merits',severity:'error',message:'More detail'}]});await saving;
 assert.ok(good.events.some(e=>e[0]==='go' && e[1].endsWith('/2')),'Model suggestions allow Continue');assert.equal(good.item._palCheck.state,'warning');
 const overlap=setup();for(const slot of overlap.c.CitfPalHost.matrix)overlap.item.files[slot]='selected.pdf';const save1=overlap.c.A.palItemSave(overlap.el);await tick();const save2=overlap.c.A.palItemSave(overlap.el);await tick();assert.equal(overlap.requests.length,1);assert.ok(!overlap.events.some(e=>e[0]==='go'));overlap.requests[0].resolve({source:'local-stub',pass:true,issues:[]});await Promise.all([save1,save2]);assert.equal(overlap.events.filter(e=>e[0]==='go').length,1,'Repeated Continue waits for the same check and navigates once');
 const unavailable=setup();for(const slot of unavailable.c.CitfPalHost.matrix)unavailable.item.files[slot]='selected.pdf';
 const retry=unavailable.c.A.palItemSave(unavailable.el);await tick();unavailable.requests.at(-1).reject(new Error('Unavailable'));await retry;assert.equal(unavailable.item._palCheck.state,'unavailable');assert.ok(unavailable.events.some(e=>e[0]==='go'),'Provider failure remains retryable and does not invent a pass');
 const invalid=setup();invalid.item.price='-1';const invalidSave=invalid.c.A.palItemSave(invalid.el);await tick();invalid.requests.at(-1).resolve({source:'local-stub',pass:true,issues:[]});await invalidSave;assert.ok(invalid.c.UI.err.price);assert.ok(!invalid.events.some(e=>e[0]==='go'),'Confirmed deterministic errors block Continue');
 const staleSave=setup();for(const slot of staleSave.c.CitfPalHost.matrix)staleSave.item.files[slot]='selected.pdf';const staleRun=staleSave.c.A.palItemSave(staleSave.el);await tick();staleSave.setValues({spec:'Typed while waiting'});staleSave.requests.at(-1).resolve({source:'local-stub',pass:true,issues:[]});await staleRun;assert.ok(!staleSave.events.some(e=>e[0]==='go'),'Unclicked DOM edit cannot accept old validation');
 const focus=setup();focus.c.setTimeout=(fn,delay)=>{if(delay===0)fn();};focus.c.document.querySelector=selector=>selector==='[name="merits"]'?{focus:()=>focus.events.push(['focus','merits']),scrollIntoView(){}}:null;
 focus.c.A.palCheckFix({dataset:{id:'app',it:'item',field:'merits'}});assert.equal(focus.c.UI.palSection,6);assert.deepEqual(focus.events.at(-1),['focus','merits']);
 focus.c.document.querySelectorAll=selector=>selector==='#pal-section-10 [data-act="palUp"]'?[{dataset:{it:'item',t:'Specification'},focus:()=>focus.events.push(['focus','Specification']),scrollIntoView(){}}]:[];
 focus.c.A.palCheckFix({dataset:{id:'app',it:'item',field:'Specification',slot:'Specification'}});assert.equal(focus.c.UI.palSection,10);assert.deepEqual(focus.events.at(-1),['focus','Specification']);
 focus.p.decl.signer='Synthetic Signer';focus.c.document.querySelector=selector=>selector==='[name="title"]'?{focus:()=>focus.events.push(['focus','title']),scrollIntoView(){}}:null;focus.c.A.palReviewFix({dataset:{id:'app',msg:'Declaration: title of the authorised signatory'}});assert.deepEqual(focus.events.at(-1),['focus','title'],'Declaration Fix stays with the existing applicant form and focuses its deterministic field');
 const flow=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
 const transport=flow.slice(flow.indexOf('  function liveExecute(req)'),flow.indexOf('  function applyDocSlot(req, res)'));
 const payloads=[],wire={global:{},palTransport:()=>wire.fetch,portalToken:async()=>'',applyDocSlot:(_req,res)=>res,fetch:async(_url,options)=>{payloads.push(JSON.parse(options.body));return {ok:true,text:async()=>JSON.stringify({cicapos_pass:true,cicapos_source:'local-stub',cicapos_fieldsjson:'{}',cicapos_issuesjson:'[]'})};}};
 vm.createContext(wire);vm.runInContext(transport,wire);
 await wire.liveExecute({action:'validate_form',schemaKey:'field_check',documentText:'Embedded PDF text',fileBase64:'JVBERg==',currentValues:{palTask:'document'}});
 assert.equal(payloads.at(-1).cicapos_filebase64,'JVBERg==','Embedded PDF extraction must still send PAL file bytes to the real job transport');
 await wire.liveExecute({action:'prefill',schemaKey:'company_registration',documentText:'Existing text',fileBase64:'JVBERg==',currentValues:{}});assert.equal(payloads.at(-1).cicapos_filebase64,'','Other workflows retain the established transport');
 const automatic=setup(),timers=[];automatic.c.setTimeout=(fn,delay)=>{if(delay===0)timers.push(fn);return 0;};automatic.c.location.hash='#/p/palapp/app/4';automatic.c.render();automatic.listeners.hashchange();automatic.item.version='';automatic.item.jobs[0].client='';timers.forEach(fn=>fn());await tick();automatic.requests[0].resolve({source:'local-stub',pass:true,issues:[]});await tick();assert.equal(automatic.item._palCheck.state,'pass','Review checks start after route dispatch and renderer normalization settle');
 console.log('PASS PAL new companion: real byte request, preview/confirmation/cancel/empty/wrong/unavailable/stale/closed/route cases, exact price and identifiers, ACT/BIM/BIMT, source separation, reuse/recheck, deterministic rules, draft and supplier boundaries, direct/server prompt parity.');
})().catch(error=>{console.error(error);process.exitCode=1});
