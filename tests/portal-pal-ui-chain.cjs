const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const account='00000002-2222-4222-8222-222222222222',item={id:'item',name:'Old',price:1,files:{}},p={id:'draft',companyId:account,status:'Draft',scheme:'ACT',items:[item],decl:{}};
let inputs={},routes=[],writes=[],notices=[];
const nodes=new Map(),document={querySelector:()=>null,getElementById:id=>nodes.get(id)||null,
  createElement:()=>({setAttribute(){},remove(){nodes.delete(this.id);}}),body:{appendChild(node){nodes.set(node.id,node);}}};
const form={isConnected:true,closest(){return this;},querySelectorAll:()=>Object.entries(inputs).map(([name,value])=>({name,value,type:'text',dataset:{}}))};
const el=(extra={})=>({isConnected:true,disabled:false,dataset:{id:p.id,it:item.id,...extra},closest:()=>form});
const ctx=vm.createContext({A:{},S:{palApps:[p]},UI:{err:{}},window:{CITF_NATIVE_CASE_READY:'true'},PAL_ACCESS_STATE:{accountId:account},
  location:{hash:'#/p/palapp/draft/2'},workflowConnected:()=>true,palStill:()=>true,workflowGuid:x=>x,palAppById:id=>id===p.id?p:null,myCo:()=>({id:account}),
  now:()=>new Date(),save(){},render(){},toast:m=>notices.push(m),go:route=>routes.push(route),workflowUnavailable:()=>false,
  ensurePalRef(){},palCat:()=>({code:'ACT',kind:'tech'}),
  esc:s=>String(s),setTimeout(){},CitfAi:{assist:async()=>({issues:[]})},document,
  palPersist:async record=>{writes.push(JSON.parse(JSON.stringify(record)));return 'saved-guid';},
  PAL_UPLOADS:[['Price list','pdf']],PAL_AI_DOCS:{'Price list':true},palExtractValues:(_p,it)=>({name:it.name,price:it.price}),palExtractModal(){},palFileName:()=> 'synthetic-price.pdf',closeModal(){},me:()=>({name:'Synthetic'})
});
vm.runInContext(section('function palUiKind(', 'function palAppById(')+section('const PAL_AI_MATRIX =', 'const PAL_UPLOADS =')+section('function palItemStarted(', 'function palJobsPlain('),ctx);
vm.runInContext(section('function formData(', 'const bad =')+'\nObject.assign(A,{'+section('  palDraft(el)', '  palItemNew(el)')+section('  palCollect(el)','  palItemSave(el)')+section('  palDeclSave(el)','  palSubmit(el)')+'});',ctx);
vm.runInContext(section('  const palItemChecks = new WeakMap();','  function showAiBusy('),ctx);
vm.runInContext(section('  function showAiBusy(', '  function submitAfterAi('),ctx);
vm.runInContext(section('{ const prevPalUp = A.palUp;','{ const prevPalSubmit = A.palSubmit;'),ctx);
// Use the real shared confirmation helper and the final production action guards.
vm.runInContext(section('function queueDvPal(', 'let PAL_ACCESS_STATE'),ctx);
const start=html.indexOf('Object.keys(A).filter(name => /^pal/.test(name)');
vm.runInContext(html.slice(start,html.indexOf('function palViewGuard(',start)),ctx);
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
  item.files=Object.fromEntries(vm.runInContext('PAL_AI_MATRIX',ctx).map(t=>[t,'synthetic.pdf']));
  const valid={name:'Edited now',model:'Model',spec:'Spec',mf:'Maker',supplier:'Supplier',launch:'2026-12-01',origin:'HK',functions:'Functions',innovation:'Innovation',obj:'Safety',merits:'Merits',job0_project:'Project',price:'42'};
  inputs={...valid};const collected=ctx.A.palCollect(el());
  assert.equal(collected,item);assert.equal(typeof collected.then,'undefined');assert.equal(item.name,'Edited now');
  ctx.A.palItemSave(el());assert.equal(writes.length,0,'continue waits for asynchronous validation');
  await tick();assert.equal(writes.length,1,'valid continue persists once');assert.equal(writes[0].items[0].name,'Edited now','edit immediately followed by save persists current values');assert.equal(routes.at(-1),'#/p/palapp/draft/2','original item validation/next-step flow retained');
  routes=[];inputs={...valid,name:''};ctx.A.palItemSave(el());await tick();assert.match(ctx.UI.err.name,/name is required/);assert.equal(routes.length,0,'original required-field validation blocks navigation');assert.equal(writes.length,1,'invalid continue adds no persistence');
  // Drive the actual asynchronous handler with independently released responses.
  let pending=[];ctx.CitfAi.assist=()=>new Promise(resolve=>pending.push(resolve));
  const begin=values=>{inputs={...values};ctx.A.palItemSave(el());};
  const noEffects=(count,nav)=>{assert.equal(writes.length,count);assert.equal(routes.length,nav);};
  writes=[];routes=[];begin(valid);begin({...valid,name:''});
  await tick();pending[1]({issues:[]});await tick();assert.match(ctx.UI.err.name,/name is required/);noEffects(0,0);
  const feedback=JSON.stringify(ctx.UI.err),gaps=JSON.stringify(item.aiGaps);await tick();pending[0]({issues:[]});await tick();
  noEffects(0,0);assert.equal(JSON.stringify(ctx.UI.err),feedback,'late valid response preserves latest Required');assert.equal(JSON.stringify(item.aiGaps),gaps);
  pending=[];begin(valid);inputs={...valid,name:'Typed without another click'};
  await tick();pending[0]({issues:[]});await tick();noEffects(0,0);assert.equal(JSON.stringify(ctx.UI.err),feedback,'unclicked DOM edits invalidate the submitted snapshot');
  pending=[];begin(valid);item.model='Changed model without another click';
  await tick();pending[0]({issues:[]});await tick();noEffects(0,0);
  pending=[];begin(valid);p.note='Draft content changed during validation';
  await tick();pending[0]({issues:[]});await tick();noEffects(0,0);
  pending=[];begin(valid);ctx.location.hash='#/p/pal';await tick();pending[0]({issues:[]});await tick();noEffects(0,0);ctx.location.hash='#/p/palapp/draft/2';
  pending=[];begin(valid);form.isConnected=false;await tick();pending[0]({issues:[]});await tick();noEffects(0,0);form.isConnected=true;
  pending=[];begin({...valid,name:''});begin(valid);
  await tick();pending[1]({issues:[]});await tick();noEffects(1,1);assert.deepEqual(JSON.parse(JSON.stringify(ctx.UI.err)),{});
  await tick();pending[0]({issues:[{field:'name',message:'Old Required',severity:'error'}]});await tick();noEffects(1,1);assert.deepEqual(JSON.parse(JSON.stringify(ctx.UI.err)),{},'late invalid response cannot replace latest valid feedback');
  ctx.CitfAi.assist=async()=>({issues:[]});
  const overlay=(present,message)=>{assert.equal(!!document.getElementById('aiBusy'),present);assert.equal(!!ctx.UI.aiBusy,present);if(message)assert.equal(ctx.UI.aiBusy,message);assert.equal(el().disabled,false,'Continue itself remains enabled; removing the overlay restores pointer access');};
  pending=[];writes=[];routes=[];ctx.CitfAi.assist=()=>new Promise(resolve=>pending.push(resolve));
  begin(valid);overlay(true);inputs={...valid,name:'Typed only'};await tick();pending[0]({issues:[]});await tick();overlay(false);noEffects(0,0);
  pending=[];begin(valid);ctx.location.hash='#/p/pal';await tick();pending[0]({issues:[]});await tick();overlay(false);noEffects(0,0);ctx.location.hash='#/p/palapp/draft/2';
  pending=[];begin(valid);const apps=ctx.S.palApps;ctx.S.palApps=[];await tick();pending[0]({issues:[]});await tick();overlay(false);noEffects(0,0);ctx.S.palApps=apps;
  pending=[];begin(valid);const principal=ctx.window.CITF_PORTAL_USER;ctx.window.CITF_PORTAL_USER={contactId:'changed'};await tick();pending[0]({issues:[]});await tick();overlay(false);noEffects(0,0);ctx.window.CITF_PORTAL_USER=principal;
  const secondItem={...item,id:'second-item',files:{...item.files}};p.items.push(secondItem);
  for(const cross of [false,true])for(const oldFirst of [true,false]){
    pending=[];writes=[];routes=[];inputs={...valid};ctx.A.palItemSave(el());
    inputs={...valid,name:''};ctx.A.palItemSave(el({it:cross?secondItem.id:item.id}));overlay(true);await tick();
    const order=oldFirst?[0,1]:[1,0];pending[order[0]]({issues:[]});await tick();
    overlay(oldFirst);if(oldFirst)assert.equal(ctx.UI.aiBusy,'AI checking required fields…','old completion cannot clear newer message');
    pending[order[1]]({issues:[]});await tick();overlay(false);noEffects(0,0);assert.match(ctx.UI.err.name,/name is required/);
  }
  pending=[];begin(valid);await tick();const foreign=ctx.showAiBusy('Another AI operation');
  inputs={...valid,name:'Edited while other operation owns overlay'};pending[0]({issues:[]});await tick();overlay(true,'Another AI operation');noEffects(0,0);ctx.hideAiBusy(foreign);overlay(false);
  ctx.CitfAi.assist=()=>Promise.reject(Error('synthetic rejection'));begin({...valid,name:''});await tick();overlay(false);noEffects(0,0);
  ctx.CitfAi.assist=()=>{throw Error('synthetic synchronous failure');};begin({...valid,name:''});await tick();overlay(false);noEffects(0,0);
  pending=[];ctx.CitfAi.assist=()=>new Promise(resolve=>pending.push(resolve));begin(valid);await tick();
  const originalGapFields=ctx.palGapFields;ctx.palGapFields=()=>{throw Error('synthetic feedback failure');};
  // The returned real handler promise lets exceptions be observed without an unhandled rejection.
  // Use another call so its cleanup owns the current overlay.
  const failed=ctx.A.palItemSave(el());await tick();pending[1]({issues:[]});await assert.rejects(failed,/feedback failure/);overlay(false);noEffects(0,0);
  ctx.palGapFields=originalGapFields;pending[0]({issues:[]});await tick();overlay(false);
  p.items.pop();ctx.CitfAi.assist=async()=>({issues:[]});writes=[];routes=[];begin(valid);await tick();overlay(false);noEffects(1,1);
  inputs={name:'Explicit draft',price:'42'};ctx.A.palItemSave(el({draft:'1'}));await tick();assert.equal(writes.length,2,'explicit draft persists once');assert.equal(routes.at(-1),'#/p/pal');
  inputs={name:'Upload-current',price:'99'};ctx.A.palUp(el({t:'Price list'}));
  assert.equal(item.aiPending.fields.name,'Upload-current','attachment flow collects current fields synchronously');
  ctx.A.palExtractOk(el());assert.equal(item.files['Price list'],'synthetic-price.pdf');
  routes=[];inputs={scheme:'BIM'};ctx.A.palCatSave(el());assert.equal(p.scheme,'BIM');assert.equal(routes.at(-1),'#/p/palapp/draft/2');
  routes=[];p.scheme='';inputs={};ctx.A.palCatSave(el());assert.equal(ctx.UI.err.pcat,'Choose a category');assert.equal(routes.length,0);
  inputs={signer:'Person',title:'Director',stat:true,ip:true};ctx.A.palDeclSave(el());assert.equal(p.decl.signer,'Person');assert.equal(routes.at(-1),'#/p/palapp/draft/4');
  ctx.window.CITF_NATIVE_CASE_READY='false';const before=JSON.stringify(p);inputs={name:'Must not collect'};assert.equal(ctx.A.palCollect(el()),false);assert.equal(JSON.stringify(p),before);
  console.log('PASS actual A PAL entries: real owned overlay cleanup/DOM/UI/button recovery, overlap generations/content/context, latest-only validation persistence/navigation, synchronous collect, edit/save snapshot, upload/confirm, item validation/navigation, category continue/missing validation, declaration next step and closed gate');
})().catch(e=>{console.error(e);process.exitCode=1;});
