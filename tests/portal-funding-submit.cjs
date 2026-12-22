const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
const method=html.slice(html.indexOf('  wSubmit(el) {'),html.indexOf('  answer(el)',html.indexOf('  wSubmit(el) {')));
const loading=html.slice(html.indexOf('function fundingSubmitLoading('),html.indexOf('let registrationReadBusy='));
const status=html.slice(html.indexOf('function submitStatus('),html.indexOf('function paintToast('));
const after=html.slice(html.indexOf('function recordAfter('),html.indexOf('function recordRegistration('));
const wrapper=html.match(/\{ const f = A\.wSubmit;[\s\S]*?\}; \}/)[0];
const ai=html.slice(html.indexOf('  function submitAfterAi('),html.indexOf('  const _wEndorseAi'));
const tick=()=>new Promise(setImmediate);
function setup(){
 const application={id:'app',ref:'CITF-TEST',companyId:'company',status:'Draft',signed:{file:'signed.pdf'},ai:{summary:'A complete application summary.'}};
 const box={},timers=new Map(),events=[];let requests=0,resolve,reject;
 const response=new Promise((yes,no)=>{resolve=yes;reject=no;});
 const c={UI:{},S:{apps:[application]},Promise,console,document:{getElementById:()=>box},
  app:()=>application,isAdmin:()=>true,formData:()=>({d1:true,d2:true,d3:true}),blockers:()=>[],dataBlockers:()=>[],isPlaceholderAiSummary:()=>false,
  dvPushFunding:()=>{requests++;return response;},setTimeout(fn,delay){const id={};timers.set(id,{fn,delay});return id;},clearTimeout:id=>timers.delete(id),
  log(){},now:()=>new Date(),internalOfficerName:()=> 'Officer',me:()=>({name:'Admin'}),company:()=>({contact:{email:'test@example.invalid'}}),
  email(){},fmtD:String,pledgeDate:()=>'',save:()=>events.push('save'),go:p=>events.push(p),toast:m=>events.push(m),render(){},calcSnap(){}};
 vm.createContext(c);vm.runInContext(loading+status+after+'var A={'+method+'};'+wrapper+ai,c);
 return {c,application,box,events,timers,resolve,reject,requests:()=>requests};
}
(async()=>{
 const t=setup(),el={dataset:{id:'app'}};const pending=t.c.A.wSubmit(el);
 assert.ok(pending?.then,'submission wrappers return the pending network operation');
 assert.ok(t.c.fundingSubmitLoading.state,'page loading starts while submitting');assert.equal(t.c.UI.submitMsg,'');
 await tick();assert.equal(t.requests(),1);await t.c.A.wSubmit(el);assert.equal(t.requests(),1,'repeat submission does not send another request');
 t.resolve();await pending;assert.equal(t.c.fundingSubmitLoading.state,undefined);assert.equal(t.c.UI.dvSubmitting,false);
 assert.equal(t.application.status,'Vetting in progress');assert.ok(t.events.includes('#/p/app/app'));
 const failure=setup();const failed=failure.c.A.wSubmit(el);await tick();failure.reject(new Error('Service unavailable'));await failed;
 assert.equal(failure.c.fundingSubmitLoading.state,undefined);assert.equal(failure.application.status,'Draft');assert.equal(failure.c.UI.submitErr,true);
 assert.match(failure.c.UI.submitMsg,/could not be submitted/);
 const timeout=setup();const late=timeout.c.A.wSubmit(el);await tick();[...timeout.timers.values()].find(t=>t.delay===25000).fn();await late;
 assert.equal(timeout.c.fundingSubmitLoading.state,undefined);assert.match(timeout.c.UI.submitMsg,/confirmed in time/);
 const invalid=setup();invalid.c.formData=()=>({d1:true,d2:false,d3:true});await invalid.c.A.wSubmit(el);
 assert.equal(invalid.requests(),0);assert.equal(invalid.c.fundingSubmitLoading.state,undefined,'validation failures do not leave a page lock');
 const sync=setup();sync.c.dvPushFunding=()=>{throw new Error('Connection failed');};await sync.c.A.wSubmit(el);
 assert.equal(sync.c.fundingSubmitLoading.state,undefined,'synchronous API errors also release loading');
 console.log('PASS actual funding submit and wrappers: pending page loading, no inline progress, one request, success navigation, failure/timeout cleanup and retained drafts');
})().catch(e=>{console.error(e);process.exitCode=1;});
