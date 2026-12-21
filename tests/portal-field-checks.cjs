// Executes the final production companion module, including its installed actions.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js','utf8');
const hash=require('node:crypto').createHash('sha256').update(source).digest('hex');
assert.ok(Buffer.byteLength(source)<=65536,'Companion asset stays small enough for its upload contract');
assert.ok(fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8').includes('/citf-field-checks.js?v='+hash),'Flow pins the exact reviewed companion bytes');
const clone=x=>JSON.parse(JSON.stringify(x));
function fixture(){
 const listeners={}, nodes=new Map(), root={querySelectorAll:()=>fields}, fields=[];
 const d={sh:[],otpE:true,otpM:true}, a={id:'a',companyId:'co',project:'Site',schemes:['ACT'],items:[],docs:[]};
 let page='register', connected=false, response={source:'local-stub',pass:true,issues:[],fields:{}}, picked={fileName:'BR.pdf',fileBase64:'JVBERi0xLjQ='};
 const events=[],writes=[],api=[],c={window:null,console,WeakMap,Set,JSON,Date,Promise,UI:{},S:{},registrationFieldApplicable:()=>true,rule:()=>10,now:()=>new Date('2026-12-21'),route:()=>({area:'p',parts:page==='register'?['register']:['apply','a','4']}),inCompanyRegistration:()=>false,registrationDraft:()=>d,registrationOwner:()=>null,regKeep:()=>d,storeRegistrationDraft:x=>writes.push(clone(x)),save(){},myCo:()=>({id:'co'}),app:()=>a,esc:String,toast:(...x)=>events.push(x),workflowConnected:()=>connected,workflowUnavailable:()=>events.push(['closed']),fld:()=>'',render(){},paintModal(){},modal(html){c.UI.modal={html};},go:h=>events.push(['go',h]),setTimeout:()=>1,clearTimeout(){},HK_BANKS:['004 The Hongkong and Shanghai Banking Corporation'],A:{regSubmit:()=>events.push(['submit']),wSubmit:()=>events.push(['submit']),uxItemSave:()=>{events.push(['itemSave']);c.UI.modal=null;c.UI.itemEdit=null;}},CitfAi:{pickFile:async()=>picked,assist:async req=>{api.push(req);return typeof response==='function'?response(req):response;}},document:{querySelectorAll:s=>s==="input,textarea,select"?fields:[],querySelector:()=>null,getElementById:id=>nodes.get(id),createElement:()=>({dataset:{},setAttribute(){}}),addEventListener:(k,f)=>(listeners[k] ||= []).push(f)}};
 c.window=c;
 function field(name,value,type='text'){
  const f={name,value,type,tagName:'INPUT',dataset:{},labels:[{textContent:name}],getAttribute:()=>'',setAttribute(){},closest:s=>s==='#modalRoot'?(c.UI.modal?root:null):s==='label.chk'?null:s.includes('form')?root:root,insertAdjacentElement:(_p,n)=>nodes.set(n.id,n),focus(){events.push(['focus',name])},scrollIntoView(){}};
  fields.push(f);return f;
 }
 vm.createContext(c);vm.runInContext(source,c);
 return {c,d,a,api,events,writes,field,fields,setPage:x=>page=x,setConnected:x=>connected=x,setResponse:x=>response=x,setFile:x=>picked=x,emit:(k,target)=>listeners[k].forEach(fn=>fn({target}))};
}
(async()=>{
 const scoped=fixture();scoped.setResponse({source:'local-stub',pass:true,fields:{documentKind:'br',br:'12345678',branch:'000',brExpiry:'2027-12-01',nameEn:'Company',address:'Office'},issues:[{field:'bankAcct',severity:'error',message:'Bank account is required for the complete registration'}]});
 await scoped.c.A.regBR({});assert.equal(scoped.d._registrationUploads.br.state,'pass','a correct BR document does not inherit the separate bank document missing-field issue');
 const f=fixture(),{c,d}=f;
 assert.equal(c.CitfFieldChecks.typedValue('bankName','HSBC'),'004 The Hongkong and Shanghai Banking Corporation');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','004 HSBC'),'004 The Hongkong and Shanghai Banking Corporation');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','The Hongkong and Shanghai Banking Corporation Limited'),'004 The Hongkong and Shanghai Banking Corporation');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','004 Bank of China (Hong Kong)'),null,'conflicting code/name must remain manual');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','Bank of China'),null,'ambiguous parent bank must remain manual');
 assert.equal(c.CitfFieldChecks.typedValue('bankName','Unknown Bank'),null);
 assert.equal(c.CitfFieldChecks.typedValue('branch','000'),'000');assert.equal(c.CitfFieldChecks.typedValue('br','01234567'),'01234567');assert.equal(c.CitfFieldChecks.typedValue('bankAcct','001234567890'),'001234567890');assert.equal(c.CitfFieldChecks.typedValue('stmtDate','2026-12-01'),'2026-12-01');
 const email=f.field('cEmail','changed@example.com','email');d.cEmail=email.value;f.emit('input',email);
 assert.equal(d.otpE,false);assert.equal(f.writes.at(-1).otpE,false,'public manual edit and OTP invalidation persist together');
 await c.CitfFieldChecks.checkField(email);assert.equal(d._fieldChecks.cEmail.state,'warning');assert.equal(f.api.length,0,'contact values never go to text AI');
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
 f.fields.length=0;Object.assign(f.a,{project:'Site',objective:'A complete business objective',schemes:['ACT'],items:[{id:'item-1',qty:1,unit:100,plan:'First implementation plan'},{id:'item-2',qty:1,unit:100,plan:''}]});
 f.setResponse({source:'local-stub',pass:true,issues:[],fields:{}});const submitted=f.events.filter(e=>e[0]==='submit').length;
 await c.A.wSubmit({dataset:{id:'a'}});assert.equal(f.a.items[1]._fieldChecks.uxPlan.state,'error','Review checks earlier saved item values even with no visible controls');assert.equal(f.events.filter(e=>e[0]==='submit').length,submitted);
 c.A.uxItemEdit=el=>f.events.push(['edit',el.dataset.it]);c.A.fieldCheckFix({dataset:{field:'uxPlan',item:'item-2'}});assert.deepEqual(f.events.at(-1),['edit','item-2'],'Fix uses the exact item identity for repeated field names');
 f.a.items[1].plan='Corrected implementation plan';await c.A.wSubmit({dataset:{id:'a'}});assert.equal(f.a.items[1]._fieldChecks.uxPlan.state,'pass');assert.equal(f.events.filter(e=>e[0]==='submit').length,submitted+1,'corrected saved values are rechecked');
 for(const key of ['d1','d2','d3']){const checkbox=f.field(key,'on','checkbox');checkbox.checked=true;}
 await c.A.wSubmit({dataset:{id:'a'}});assert.equal(f.events.filter(e=>e[0]==='submit').length,submitted+2,'checked current-form declarations are not replaced with absent saved-record values');
 console.log('PASS final field-check module: public input/OTP persistence, sensitive-field exclusion, per-document allowlists, manual review/apply, three separate selections, clear/late/wrong-kind handling, connected closure, response races, fallback rejection, awaited modal save and Review exact-item Fix/recheck');
})().catch(e=>{console.error(e);process.exitCode=1});
