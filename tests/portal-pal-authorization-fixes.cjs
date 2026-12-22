// Offline reviewer regressions: verified ownership, stale/queued requests, and exact Fix targets.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const flow=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
const moduleSource=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js','utf8').split('/* BEGIN ITEM98 PAL NEW LISTING */')[1];
const harness={require,console,Buffer,setImmediate};
vm.runInNewContext(fs.readFileSync('tests/portal-pal-new-checks.cjs','utf8').split('(async()=>{')[0]+';globalThis.fixture=setup;',harness);
const tick=()=>new Promise(setImmediate),clone=x=>JSON.stringify(x);
const ACCOUNT='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',OTHER='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',CONTACT='cccccccc-cccc-cccc-cccc-cccccccccccc';
function connected(t,owner=ACCOUNT,company=ACCOUNT){
 const c=t.c;c.workflowConnected=()=>true;c.CITF_NATIVE_CASE_READY='true';c.CITF_PORTAL_USER={contactId:CONTACT,accountId:ACCOUNT};c.dvPortalUser=()=>c.CITF_PORTAL_USER;
 vm.runInContext(flow.slice(flow.indexOf('function workflowSessionSignal()'),flow.indexOf('function workflowReadCurrent(')),c);
 vm.runInContext(flow.slice(flow.indexOf('function palStill(access)'),flow.indexOf('async function dvReadPal(')),c);
 c.CitfPalHost.signal=c.workflowSessionSignal;c.CitfPalHost.still=c.palStill;c.CitfPalHost.access={principal:c.CITF_PORTAL_USER,contactId:CONTACT,signal:c.workflowSessionSignal(),accountId:ACCOUNT};
 t.p.companyId=owner;c.myCo=()=>({id:company,nameEn:'Synthetic authorized company'});return t;
}
function revoke(t){t.p.companyId=OTHER;t.c.myCo=()=>({id:OTHER});}
function realClient(t,preferApi=true){
 const c=t.c;Object.assign(c,{Blob,FormData,Uint8Array,URLSearchParams,CITF_AI_PREFER_API:preferApi,CITF_AI_FALLBACK_API:false,localStorage:{getItem:()=>null,setItem(){}},shell:{getTokenDeferred:()=>({done(fn){fn('synthetic-token');return this;},fail(){return this;}})}});
 Object.assign(c.location,{hostname:'localhost',search:'',origin:'http://127.0.0.1'});
 const start=flow.indexOf('(function (global) {',flow.indexOf('CICAPOS AI Assist client')),end='})(typeof window !== "undefined" ? window : globalThis);';
 vm.runInContext(flow.slice(start,flow.indexOf(end,start)+end.length),c);vm.runInContext(moduleSource,c);return c;
}
(async()=>{
 // Same raw company ID is insufficient: the original verified access account must also match.
 const rejected=[
  t=>revoke(t),
  t=>{t.p.companyId=OTHER;},
  t=>{t.c.myCo=()=>({id:OTHER});},
  t=>{t.p.companyId='invalid';t.c.myCo=()=>({id:'invalid'});t.c.CitfPalHost.access.accountId='invalid';},
  t=>{t.c.CitfPalHost.access=null;},
  t=>{t.c.CITF_NATIVE_CASE_READY='false';},
  t=>{t.c.CITF_PORTAL_USER={...t.c.CITF_PORTAL_USER};},
  t=>{t.c.CITF_PORTAL_USER.accountId=OTHER;}
 ];
 for(const change of rejected){
  const t=connected(harness.fixture(false));change(t);let reads=0;
  t.c.CitfAi.pickFile=async()=>{reads++;return {fileName:'unauthorized.pdf',fileBase64:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic').toString('base64')};};
  t.c.CitfAi.assist=async req=>{t.requests.push(req);return t.result();};vm.runInContext(moduleSource,t.c);
  const before=clone(t.p);t.setValues({name:'UNAUTHORIZED',obj:[]});
  await t.c.A.palUp(t.el);await t.c.CitfPalAi.check(t.p,t.item);await t.c.A.palItemSave(t.el);await t.c.A.palItemSave({...t.el,dataset:{...t.el.dataset,draft:'1'}});
  t.c.A.palCollect(t.el);t.c.A.palExtractCancel(t.el);t.c.A.palExtractOk(t.el);t.c.A.palDocuments(t.el);
  t.c.A.palCheckFix({dataset:{id:'app',it:'item',field:'spec'}});t.c.A.palReviewFix({dataset:{id:'app',msg:'Declaration: title'}});
  t.c.CitfPalHost.apply(t.p,t.item,0,'tech',{source:'local-stub',fields:{name:'UNAUTHORIZED'}});
  t.listeners.input({target:{name:'merits'}});t.listeners.input({target:{name:'obj'}});t.c.render();t.c.CitfPalAi.paint();
  assert.equal(t.c.CitfPalAi.currentEntries(t.p,t.item).length,0);
  await assert.rejects(t.c.CitfAi.assist({action:'validate_form',schemaKey:'field_check',currentValues:{palTask:'content'}}),/authorized|access/);
  assert.equal(clone(t.p),before,'Unauthorized operations do not change any draft property');assert.equal(t.requests.length,0);assert.equal(reads,0,'Unauthorized operations never read a file');
  assert.ok(!t.events.some(e=>['persist','save','originalSave','go','preview'].includes(e[0])));
 }
 const allowed=connected(harness.fixture(),'{'+ACCOUNT.toUpperCase()+'}',ACCOUNT.toUpperCase());
 const upload=allowed.c.A.palUp(allowed.el);await tick();assert.equal(allowed.requests.length,1,'Original GUID normalization permits a verified owner');allowed.requests[0].resolve(allowed.result());await upload;allowed.c.A.palExtractOk(allowed.el);assert.equal(allowed.item.name,'Document name');
 // File selection, model response and preview confirmation each revalidate the original authority.
 const picker=connected(harness.fixture());let pick;picker.c.CitfAi.pickFile=()=>new Promise(r=>pick=r);const picking=picker.c.A.palUp(picker.el);revoke(picker);const pickedBefore=clone(picker.p);pick({fileName:'late.pdf',fileBase64:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4').toString('base64')});await picking;assert.equal(picker.requests.length,0);assert.equal(clone(picker.p),pickedBefore);
 for(const type of ['Catalogue','Test report']){
  const t=connected(harness.fixture());t.el.dataset.t=type;const job=t.c.A.palUp(t.el);await tick();assert.equal(t.requests.length,1);revoke(t);const before=clone(t.p);t.requests[0].resolve(t.result());await job;assert.equal(clone(t.p),before);assert.ok(!t.events.some(e=>e[0]==='preview'));
 }
 const preview=connected(harness.fixture());const previewJob=preview.c.A.palUp(preview.el);await tick();preview.requests[0].resolve(preview.result());await previewJob;revoke(preview);const previewBefore=clone(preview.p);preview.c.A.palExtractOk(preview.el);preview.c.A.palExtractCancel(preview.el);assert.equal(clone(preview.p),previewBefore);
 for(const action of ['check','save']){
  const t=connected(harness.fixture());for(const slot of t.c.CitfPalHost.matrix)t.item.files[slot]='selected.pdf';
  const pending=action==='check'?t.c.CitfPalAi.check(t.p,t.item):t.c.A.palItemSave(t.el);await tick();revoke(t);const before=clone(t.p),saves=t.events.filter(e=>e[0]==='save').length;
  t.requests[0].resolve({source:'local-stub',pass:true,issues:[]});await pending;assert.equal(clone(t.p),before);assert.equal(t.events.filter(e=>e[0]==='save').length,saves);assert.ok(!t.events.some(e=>e[0]==='persist' || e[0]==='go'));
 }
 const validSave=connected(harness.fixture());for(const slot of validSave.c.CitfPalHost.matrix)validSave.item.files[slot]='selected.pdf';const saved=validSave.c.A.palItemSave(validSave.el);await tick();validSave.requests[0].resolve({source:'local-stub',pass:true,issues:[]});await saved;assert.equal(validSave.events.filter(e=>e[0]==='persist').length,1);
 // Exercise the actual private upload queue, not a fake immediate assist implementation.
 const queued=connected(harness.fixture(false)),q=realClient(queued),calls=[];let release;
 q.fetch=async(url,options)=>{calls.push(url);assert.equal(url,'/_api/cicapos_aiassistjobs');return new Promise(resolve=>release=()=>resolve({ok:true,text:async()=>JSON.stringify({cicapos_pass:true,cicapos_source:'local-stub',cicapos_fieldsjson:'{}',cicapos_issuesjson:'[]'})}));};
 const request=()=>({action:'validate_form',schemaKey:'field_check',docType:'Catalogue',fileName:'synthetic.pdf',fileBase64:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4').toString('base64'),currentValues:{palTask:'document'}});
 const first=q.CitfAi.assist(request()),firstSettled=Promise.allSettled([first]);await tick();const second=q.CitfAi.assist(request()),secondSettled=Promise.allSettled([second]);await tick();assert.equal(calls.length,1);revoke(queued);const queuedBefore=clone(queued.p);release();assert.equal((await firstSettled)[0].status,'rejected');assert.equal((await secondSettled)[0].status,'rejected');assert.equal(calls.length,1,'Queued service request never starts under an unauthorized account');assert.equal(clone(queued.p),queuedBefore);
 // Losing authority during OCR prevents the later Chat call as well.
 const ocr=connected(harness.fixture(false)),o=realClient(ocr,false),ocrCalls=[];let finishOcr;
 o.CITF_NOVA={apiKey:'synthetic-chat',ocrApiKey:'synthetic-ocr',baseUrl:'https://synthetic.invalid/v1',ocrBaseUrl:'https://synthetic.invalid/ocr'};
 o.fetch=async url=>{ocrCalls.push(url);return new Promise(resolve=>finishOcr=()=>resolve({ok:true,text:async()=>JSON.stringify({text:'Synthetic scanned catalogue with enough actual text to parse.'})}));};
 const ocrPending=o.CitfAi.assist(request()),ocrSettled=Promise.allSettled([ocrPending]);await tick();revoke(ocr);finishOcr();assert.equal((await ocrSettled)[0].status,'rejected');assert.equal(ocrCalls.length,1);assert.ok(ocrCalls[0].endsWith('/callOcrFileParse'));
 // Independent objective, merits, and local proof targets use existing controls/sections.
 const fix=harness.fixture(),focused=[];fix.item.obj=[];fix.item.merits='';fix.item.local='Yes';fix.c.setTimeout=(fn,delay)=>{if(delay===0)fn();};
 fix.c.document.querySelector=selector=>({focus:()=>focused.push(selector),scrollIntoView(){}});
 fix.c.document.querySelectorAll=selector=>selector==='#pal-section-3 [data-act="palUp"]'?[{dataset:{it:'item',t:'Local development proof'},focus:()=>focused.push('local-proof'),scrollIntoView(){}}]:[];
 const entries=fix.c.CitfPalAi.currentEntries(fix.p,fix.item);assert.ok(entries.some(e=>e.key==='obj'));assert.ok(entries.some(e=>e.key==='merits'));
 assert.ok(fix.c.CitfPalHost.gaps(fix.p,fix.item).includes('3 · local development proof'));
 const mapped=fix.c.CitfPalHost.fields(fix.c.CitfPalHost.gaps(fix.p,fix.item));assert.equal(mapped.obj,'Select at least one CITF objective.');assert.ok(mapped.merits);assert.ok(mapped['Local development proof']);
 fix.c.A.palCheckFix({dataset:{id:'app',it:'item',field:'obj'}});assert.equal(fix.c.UI.palSection,6);assert.equal(focused.at(-1),'[name="obj"]');
 fix.c.A.palCheckFix({dataset:{id:'app',it:'item',field:'merits'}});assert.equal(focused.at(-1),'[name="merits"]');
 fix.c.A.palCheckFix({dataset:{id:'app',it:'item',field:'Local development proof',slot:'Local development proof'}});assert.equal(fix.c.UI.palSection,3);assert.equal(focused.at(-1),'local-proof');
 fix.item.obj=['Safety'];assert.ok(!fix.c.CitfPalAi.currentEntries(fix.p,fix.item).some(e=>e.key==='obj'));
 fix.item.files['Local development proof']='actual.pdf';assert.ok(!fix.c.CitfPalAi.rules(fix.p,fix.item).some(e=>e.slot==='Local development proof'));
 const stable=connected(harness.fixture()),deferred=[];stable.c.setTimeout=(fn,delay)=>{if(delay===0)deferred.push(fn);};stable.c.document.querySelector=()=>{throw new Error('Stale Fix must not touch controls');};stable.c.A.palCheckFix({dataset:{id:'app',it:'item',field:'merits'}});revoke(stable);deferred.forEach(fn=>fn());
 console.log('PASS reviewer P1/P2: verified GUID/account/session gates, no unauthorized draft writes or AI, picker/model/confirm/check/save/queue/OCR races, authorized persistence, distinct objective/merits and section-3 local proof Fix, stale focus and refreshed gaps.');
})().catch(error=>{console.error(error);process.exitCode=1});
