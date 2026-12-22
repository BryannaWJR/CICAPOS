// Executes the final production companion module, including its installed actions.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js','utf8');
const flow=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
const presentation=flow.slice(flow.indexOf('function aiFieldHint('),flow.indexOf('function fundingApplicationChecks('));
const hash=require('node:crypto').createHash('sha256').update(source).digest('hex');
assert.ok(Buffer.byteLength(source)<=65536,'Companion asset stays small enough for its upload contract');
assert.ok(fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8').includes('/citf-field-checks.js?v='+hash),'Flow pins the exact reviewed companion bytes');
const clone=x=>JSON.parse(JSON.stringify(x));
function fixture(){
 const listeners={}, nodes=new Map(), root={querySelectorAll:()=>fields}, fields=[];
 let clock=0,timerId=0;const timers=new Map();
 const d={sh:[],otpE:true,otpM:true}, a={id:'a',companyId:'co',project:'Site',schemes:['ACT'],items:[],docs:[]};
 let page='register', step='4', connected=false, response={source:'local-stub',pass:true,issues:[],fields:{}}, picked={fileName:'BR.pdf',fileBase64:'JVBERi0xLjQ='};
 const events=[],writes=[],api=[],c={location:{hostname:"localhost"},window:null,console,WeakMap,Set,JSON,Date,Promise,UI:{},S:{},registrationFieldApplicable:()=>true,rule:()=>10,now:()=>new Date('2026-12-21'),route:()=>({area:'p',parts:page==='register'?['register']:['apply','a',step]}),inCompanyRegistration:()=>false,registrationDraft:()=>d,registrationOwner:()=>null,regKeep:()=>d,storeRegistrationDraft:x=>writes.push(clone(x)),save(){},myCo:()=>({id:'co'}),app:()=>a,esc:String,toast:(...x)=>events.push(x),workflowConnected:()=>connected,workflowUnavailable:()=>events.push(['closed']),fld:()=>'',render(){},paintModal(){},modal(html){c.UI.modal={html};},go:h=>events.push(['go',h]),setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,at:clock+(Number(ms)||0)});return id;},clearTimeout(id){timers.delete(id);},HK_BANKS:['004 The Hongkong and Shanghai Banking Corporation'],A:{regSubmit:()=>events.push(['submit']),wSubmit:()=>events.push(['submit']),uxItemSave:()=>{events.push(['itemSave']);c.UI.modal=null;c.UI.itemEdit=null;}},CitfAi:{pickFile:async()=>picked,assist:async req=>{api.push(req);return typeof response==='function'?response(req):response;}},document:{querySelectorAll:s=>s==="input,textarea,select"?fields:[],querySelector:()=>null,getElementById:id=>nodes.get(id),createElement:()=>({dataset:{},setAttribute(){}}),addEventListener:(k,f)=>(listeners[k] ||= []).push(f)}};
 c.window=c;
 function field(name,value,type='text'){
  const f={name,value,type,tagName:'INPUT',dataset:{},labels:[{textContent:name}],getAttribute:()=>'',setAttribute(){},closest:s=>s==='#modalRoot'?(c.UI.modal?root:null):s==='label.chk'?null:s.includes('form')?root:root,insertAdjacentElement:(_p,n)=>nodes.set(n.id,n),focus(){events.push(['focus',name])},scrollIntoView(){}};
  fields.push(f);return f;
 }
 vm.createContext(c);vm.runInContext(presentation,c);vm.runInContext(source,c);
 return {c,d,a,api,events,writes,field,fields,nodes,advance(ms){const target=clock+ms;for(;;){const hit=[...timers].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!hit)break;clock=hit[1].at;timers.delete(hit[0]);hit[1].fn();}clock=target;},setPage:x=>page=x,setStep:x=>step=x,setConnected:x=>connected=x,setResponse:x=>response=x,setFile:x=>picked=x,emit:(k,target)=>listeners[k].forEach(fn=>fn({target}))};
}
(async()=>{
 const scoped=fixture();scoped.setResponse({source:'local-stub',pass:true,fields:{documentKind:'br',br:'12345678',branch:'000',brExpiry:'2027-12-01',nameEn:'Company',address:'Office'},issues:[{field:'bankAcct',severity:'error',message:'Bank account is required for the complete registration'}]});
 await scoped.c.A.regBR({});assert.equal(scoped.d._registrationUploads.br.state,'pass','a correct BR document does not inherit the separate bank document missing-field issue');
 const f=fixture(),{c,d}=f;
 const production=fixture();production.c.location.hostname='site-9m48j.powerappsportals.com';production.setPage('funding');
 const simulatedField=production.field('objective','A synthetic passing result');
 await production.c.CitfFieldChecks.checkField(simulatedField);
 assert.equal(production.a._fieldChecks.objective.state,'unavailable','production rejects simulated text checks');
 const oldDocument=production.c.fundingDocumentStatus({ai:'ok',source:'local-stub',note:'Synthetic result'});
 assert.match(oldDocument,/Check unavailable/);assert.doesNotMatch(oldDocument,/Local preview|Synthetic result/,'old preview documents do not render as completed results on production');
 const idle=fixture();idle.setPage('funding');idle.setStep('1');const typed=idle.field('objective','');typed.tagName='TEXTAREA';
 idle.c.CitfFieldChecks.paint();assert.equal([...idle.nodes.values()][0].hidden,true,'untouched application input has no pending label');
 typed.value='First objective';idle.emit('input',typed);idle.advance(800);assert.equal(idle.api.length,0);
 typed.value='Updated objective';idle.emit('input',typed);idle.advance(1199);assert.equal(idle.api.length,0);
 idle.advance(1);await new Promise(setImmediate);assert.equal(idle.api.length,1,'idle input checks without focusout');assert.equal(idle.api[0].currentValues.value,'Updated objective');
 typed.value='Blur check';idle.emit('input',typed);idle.emit('focusout',typed);await new Promise(setImmediate);idle.advance(1200);assert.equal(idle.api.length,2,'blur cancels the debounce instead of sending twice');
 idle.emit('compositionstart',typed);typed.value='中文目標';idle.emit('input',typed);idle.advance(2000);assert.equal(idle.api.length,2,'IME composition is not submitted');
 idle.emit('compositionend',typed);idle.advance(1200);await new Promise(setImmediate);assert.equal(idle.api.length,3,'composition end starts the idle delay');
 typed.value='';idle.emit('input',typed);idle.advance(1200);assert.equal(idle.api.length,3,'clearing does not send empty content to AI');
 typed.value='Leaving page';idle.emit('input',typed);idle.setStep('2');idle.advance(1200);assert.equal(idle.api.length,3,'navigation cancels the pending request');
 const stateHtml=idle.c.fundingDocumentStatus;
 assert.equal(stateHtml(null),'–');assert.match(stateHtml({ai:'busy'}),/Reading document/);
 assert.match(stateHtml({ai:'ok',source:'rules'}),/Check unavailable/);assert.match(stateHtml({ai:'ok',source:'nova-compatible',note:'Type matches.'}),/Check completed/);
 let created=0;const uploadButton={dataset:{act:'docUp',t:'NAR1'},parentElement:{querySelector:()=>null}};
 idle.c.document.querySelectorAll=s=>s==='[data-act="docUp"]'?[uploadButton]:[];idle.c.document.createElement=()=>{created++;return {};};
 idle.c.CitfFieldChecks.paint();assert.equal(created,0,'application upload actions never get generic status boxes');
 // Render and event coverage: choices and numeric/date/upload controls never get field hints.
 const excluded=fixture();excluded.setPage('funding');excluded.setStep('schemes');
 for(const type of ['checkbox','radio','number','date','file','password','hidden','select-one']){
  const input=excluded.field('option-'+type,'1',type);if(type==='select-one')input.tagName='SELECT';
  excluded.c.CitfFieldChecks.paint();excluded.emit('focusout',input);excluded.emit('change',input);
 }
 assert.equal(excluded.nodes.size,0);assert.equal(excluded.api.length,0);assert.equal(Object.keys(excluded.a._fieldChecks || {}).length,0);
 const text=excluded.field('objective','A written objective');text.tagName='TEXTAREA';excluded.c.CitfFieldChecks.paint();
 assert.equal(excluded.nodes.size,1);assert.equal([...excluded.nodes.values()][0].className,'field-check');
 excluded.setResponse({source:'local-stub',pass:false,issues:[{severity:'error',message:'Describe the benefit.'}]});await excluded.c.CitfFieldChecks.checkField(text);
 assert.equal([...excluded.nodes.values()][0].dataset.state,'error');
 // Empty fields keep the existing English example; entered values show the current result.
 const live={dataset:{},innerHTML:''},resultNode=[...excluded.nodes.values()][0];
 excluded.c.document.querySelector=s=>s==='.ai-live'?live:null;
 text.value='';excluded.c.paintCurrentField(text,resultNode,true);
 assert.match(live.innerHTML,/Example: Install 12 AI cameras/);assert.doesNotMatch(live.innerHTML,/View example|Describe the benefit/);
 text.value='A written objective';excluded.c.paintCurrentField(text,resultNode,true);
 assert.match(live.innerHTML,/Project objective/);assert.match(live.innerHTML,/Describe the benefit/);assert.match(live.innerHTML,/<summary>View example<\/summary>/);
 const expected=live.innerHTML,other=excluded.field('project','Another project');excluded.c.paintCurrentField(other,resultNode);
 assert.equal(live.innerHTML,expected,'late results for another field do not replace the current field');
 text.value='';excluded.c.paintCurrentField(text,resultNode,true);assert.match(live.innerHTML,/Example: Install 12 AI cameras/);
 const project=excluded.field('','', 'button');project.dataset.helpField='project';project.labels=[];project.getAttribute=()=> 'Choose project or site';
 excluded.c.paintCurrentField(project,null,true);assert.match(live.innerHTML,/Project \/ site/);assert.match(live.innerHTML,/Pick the contract/);assert.doesNotMatch(live.innerHTML,/12 AI cameras|View example/);
 excluded.c.paintCurrentField(text,resultNode);assert.match(live.innerHTML,/Pick the contract/,'background text results cannot replace project selection help');
 const funding=excluded.field('otherFund','None','select-one');funding.tagName='SELECT';funding.labels=[{textContent:'Other funding for the same items (ITF, PASS or other public funding)'}];
 excluded.c.paintCurrentField(funding,null,true);assert.match(live.innerHTML,/Other public funding/);assert.match(live.innerHTML,/Double funding/);assert.doesNotMatch(live.innerHTML,/12 AI cameras/);
 delete excluded.c.UI.fieldHelp;live.innerHTML='Select a field to see an example of what to enter.';excluded.c.paintCurrentField(text,resultNode);
 assert.equal(live.innerHTML,'Select a field to see an example of what to enter.','initial rendering does not select the first text field automatically');
 excluded.c.document.querySelector=()=>null;
 // Summary results update without changing the sidebar's original breathing light.
 const pulse={dataset:{},setAttribute(){}},heading={setAttribute(){}},summary={},railList={};
 const rail={dataset:{},querySelector:s=>s==='.ai-pulse'?pulse:s==='h2'?heading:s==='.ai-sum'?summary:railList};
 excluded.c.document.querySelector=s=>s==='.ai-rail'?rail:null;
 for(const state of ['pending','checking','warning','unavailable','error','pass']){
  excluded.c.paintFieldCheckSummary(null,state==='pass'?[]:[{state,label:'Objective'}],null,[]);
  assert.equal(pulse.dataset.state,undefined);assert.equal(rail.dataset.checkState,state);assert.ok(summary.textContent);
 }
 excluded.c.document.querySelector=s=>s==='.ai-live'?live:s==='.ai-rail'?rail:s.startsWith('[data-help-field=')?project:null;
 excluded.c.paintCurrentField(project,null,true);
 live.dataset={};live.innerHTML='A freshly rendered sidebar';excluded.c.paintFieldCheckSummary(null,[],null,[]);
 assert.match(live.innerHTML,/Pick the contract/,'project help survives a full sidebar repaint after selection');
 excluded.c.document.querySelector=()=>null;
 assert.equal(c.CitfFieldChecks.typedValue('bankName','HSBC'),'004 The Hongkong and Shanghai Banking Corporation');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','004 HSBC'),'004 The Hongkong and Shanghai Banking Corporation');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','The Hongkong and Shanghai Banking Corporation Limited'),'004 The Hongkong and Shanghai Banking Corporation');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','004 Bank of China (Hong Kong)'),null,'conflicting code/name must remain manual');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','Bank of China'),null,'ambiguous parent bank must remain manual');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','Unknown Bank'),null);
 assert.equal(c.CitfFieldChecks.typedValue('branch','000'),'000');assert.equal(c.CitfFieldChecks.typedValue('br','01234567'),'01234567');assert.equal(c.CitfFieldChecks.typedValue('bankAcct','001234567890'),'001234567890');assert.equal(c.CitfFieldChecks.typedValue('stmtDate','2026-12-01'),'2026-12-01');
 const email=f.field('cEmail','changed@example.com','email');d.cEmail=email.value;f.emit('input',email);
 assert.equal(d.otpE,false);assert.equal(f.writes.at(-1).otpE,false,'public manual edit and OTP invalidation persist together');
 await c.CitfFieldChecks.checkField(email);assert.equal(d._fieldChecks?.cEmail,undefined,'registration has no per-field checking');assert.equal(f.api.length,0,'contact values never go to text AI');
 f.emit('focusout',email);c.CitfFieldChecks.paint();
 assert.equal(c.CitfFieldChecks.activeScope(email),null,'registration is excluded from live field checks');
 assert.equal(f.nodes.size,0,'registration paint and blur add no field-check labels');
 const invalidRegistration=fixture();invalidRegistration.field('br','123');
 await invalidRegistration.c.A.regSubmit({dataset:{}});
 assert.equal(invalidRegistration.c.UI.err.br,'Enter an 8-digit BR number.','format validation runs on submit');
 assert.equal(invalidRegistration.api.length,0);assert.ok(!invalidRegistration.events.some(e=>e[0]==='submit'));
 const password=f.field('password','private','password');await c.CitfFieldChecks.checkField(password);assert.equal(f.api.length,0);
 f.setResponse({source:'local-stub',pass:true,issues:[],fields:{documentKind:'br',br:'12345678',bankAcct:'WRONG',nameEn:'Read company'}});
 await c.A.regBR({});assert.equal(d.br,'12345678');assert.equal(d.bankAcct,undefined,'BR cannot fill bank fields');
 d.nameEn='Manual answer';await c.A.regBR({});assert.equal(d.nameEn,'Manual answer');assert.equal(d._registrationUploads.br.state,'warning');
 c.A.regApplyExtracted({dataset:{slot:'br',token:String(d._registrationUploads.br.token)}});assert.equal(d.nameEn,'Read company');
 c.A.regAll();assert.match(c.UI.modal.html,/data-act="regBR"/);assert.match(c.UI.modal.html,/data-act="regNar"/);assert.match(c.UI.modal.html,/data-act="regStmt"/);c.UI.modal=null;
 let finish;f.setResponse(()=>new Promise(r=>finish=r));const upload=c.A.regBR({});await new Promise(setImmediate);c.A.regFileClear({dataset:{slot:'br'}});finish({source:'local-stub',pass:true,issues:[],fields:{documentKind:'br',br:'87654321'}});await upload;assert.equal(d.brFile,undefined);assert.equal(d.br,'12345678','cleared late upload cannot overwrite answers');
 f.setResponse({source:'local-stub',pass:true,issues:[],fields:{documentKind:'bank',br:'87654321'}});await c.A.regBR({});assert.equal(d.brFile,undefined);assert.equal(d._registrationUploads.br.state,'error');
 const before=f.api.length;f.setConnected(true);await c.A.regBR({});await c.A.regSubmit({dataset:{}});assert.equal(f.api.length,before,'connected registration runs no local extraction/check');f.setConnected(false);
 f.setPage('funding');f.fields.length=0;const objective=f.field('objective','old text');let first;f.setResponse(()=>new Promise(r=>first=r));const old=c.CitfFieldChecks.checkField(objective);objective.value='latest text';f.emit('input',objective);f.setResponse({source:'local-stub',pass:true,issues:[],fields:{}});await c.CitfFieldChecks.checkField(objective);first({source:'local-stub',pass:false,issues:[{severity:'error',message:'stale error'}],fields:{}});await old;assert.equal(f.a._fieldChecks.objective.state,'pass');
 objective.value='another value';f.emit('input',objective);f.setResponse({source:'demo',pass:true,issues:[],fields:{}});await c.CitfFieldChecks.checkField(objective);assert.equal(f.a._fieldChecks.objective.state,'unavailable','demo/fallback cannot become a live pass');
 c.UI.modal={};c.UI.itemEdit={itemId:'item-2',draft:{}};f.fields.length=0;const plan=f.field('uxPlan','late plan');let complete;f.setResponse(()=>new Promise(r=>complete=r));const saving=c.A.uxItemSave({dataset:{id:'a',it:'item-2'}});await new Promise(setImmediate);assert.ok(!f.events.some(x=>x[0]==='itemSave'));complete({source:'local-stub',pass:true,issues:[],fields:{}});await saving;assert.equal(f.events.filter(x=>x[0]==='itemSave').length,1,'save awaits final field response');
 c.UI.modal={};c.UI.itemEdit={itemId:'item-2',draft:{}};plan.value='dddd';
 f.setResponse({source:'local-stub',pass:false,issues:[{severity:'error',message:'Explain the implementation.'}]});await c.A.uxItemSave({dataset:{id:'a',it:'item-2'}});
 assert.equal(f.events.filter(x=>x[0]==='itemSave').length,2,'AI content errors allow saving for later Review');
 c.UI.modal={};c.UI.itemEdit={itemId:'item-2',draft:{}};plan.value='';await c.A.uxItemSave({dataset:{id:'a',it:'item-2'}});
 assert.equal(f.events.filter(x=>x[0]==='itemSave').length,2,'empty required text still blocks save');
 c.UI.modal=null;c.UI.itemEdit=null;
 f.fields.length=0;Object.assign(f.a,{project:'Site',objective:'A complete business objective',schemes:['ACT'],items:[{id:'item-1',qty:1,unit:100,plan:'First implementation plan'},{id:'item-2',qty:1,unit:100,plan:''}]});
 f.setResponse({source:'local-stub',pass:true,issues:[],fields:{}});const submitted=f.events.filter(e=>e[0]==='submit').length;
 await c.A.wSubmit({dataset:{id:'a'}});assert.equal(f.a.items[1]._fieldChecks.uxPlan.state,'error','Review checks earlier saved item values even with no visible controls');assert.equal(f.events.filter(e=>e[0]==='submit').length,submitted);
 c.A.uxItemEdit=el=>f.events.push(['edit',el.dataset.it]);c.A.fieldCheckFix({dataset:{field:'uxPlan',item:'item-2'}});assert.deepEqual(f.events.at(-1),['edit','item-2'],'Fix uses the exact item identity for repeated field names');
 f.a.items[1].plan='Corrected implementation plan';await c.A.wSubmit({dataset:{id:'a'}});assert.equal(f.a.items[1]._fieldChecks.uxPlan.state,'pass');assert.equal(f.events.filter(e=>e[0]==='submit').length,submitted+1,'corrected saved values are rechecked');
 f.setResponse({source:'local-stub',pass:false,issues:[{severity:'error',message:'Explain the implementation.'}]});await c.A.wSubmit({dataset:{id:'a'}});
 assert.equal(f.events.filter(e=>e[0]==='submit').length,submitted+1,'AI content errors block final submission');
 f.setResponse({source:'demo',pass:true,issues:[]});await c.A.wSubmit({dataset:{id:'a'}});
 assert.equal(f.events.filter(e=>e[0]==='submit').length,submitted+1,'unavailable AI checks block final submission');
 f.setResponse({source:'local-stub',pass:true,issues:[]});
 for(const key of ['d1','d2','d3']){const checkbox=f.field(key,'on','checkbox');checkbox.checked=true;}
 await c.A.wSubmit({dataset:{id:'a'}});assert.equal(f.events.filter(e=>e[0]==='submit').length,submitted+2,'checked current-form declarations are not replaced with absent saved-record values');
 console.log('PASS final field-check module: public input/OTP persistence, sensitive-field exclusion, per-document allowlists, manual review/apply, three separate selections, clear/late/wrong-kind handling, connected closure, response races, fallback rejection, awaited modal save and Review exact-item Fix/recheck');
})().catch(e=>{console.error(e);process.exitCode=1});
