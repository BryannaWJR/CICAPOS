// Reuses the existing production registration harness, then installs the final checker.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const prefix=fs.readFileSync('tests/portal-company.cjs','utf8').split('// Account scope follows')[0];
const sandbox={require,console,URLSearchParams};vm.runInNewContext(prefix+';globalThis.registrationHarness={context,form,at,owner};',sandbox);
const {context,form,at,owner}=sandbox.registrationHarness;
const checker=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js','utf8');
function setup(publicDraft=false){
 const c=context(),listeners={},nodes=new Map();let fields=[];
 at(c,'admin-a');if(publicDraft)c.run('CUR="#/p/register";UI.reg=null;S.regDraft=null');
 c.UI=c.run('UI');c.window=c;c.workflowConnected=()=>false;c.workflowUnavailable=()=>{};
 c.CitfAi={assist:()=>{throw new Error('Registration contact/OTP checks must not call AI')}};
 const originalGet=c.document.getElementById;
 c.document.getElementById=id=>id==='registration-reading'?null:id.startsWith('check-')?nodes.get(id):originalGet(id);
 c.document.querySelectorAll=selector=>selector==='input,textarea,select'?fields:[];
 c.document.createElement=()=>({dataset:{},setAttribute(){}});
 c.document.addEventListener=(name,fn)=>(listeners[name] ||= []).push(fn);
 c.run(checker);
 function formFor(values){
  const el=form(c,values,owner(c));fields=el.node.querySelectorAll();
  for(const f of fields)Object.assign(f,{tagName:'INPUT',labels:[{textContent:f.name}],getAttribute:()=>'',setAttribute(){},closest:s=>s==='#modalRoot'||s==='label.chk'||s==='.f'?null:el.node,insertAdjacentElement:(_p,n)=>nodes.set(n.id,n)});
  return el;
 }
 return {c,formFor,fields:()=>fields,emit:(name,target)=>(listeners[name] || []).forEach(fn=>fn({target}))};
}
const valid={staff:'12',sizeDecl:true,mgName:'Manager',mgTitle:'Director',bankName:'004 The Hongkong and Shanghai Banking Corporation',bankAcct:'123456',bankHolder:'New company',declTrue:true,sh0_name:'Owner',sh0_kind:'Individual',sh0_pct:'100',nameEn:'New company',type:'Main Contractor',address:'Office',cName:'Contact',cEmail:'new-checker@example.com',cMobile:'91234567',br:'99887766',branch:'000',brExpiry:'2027-12-01',consent1:true};
(async()=>{
 for(const publicDraft of [true,false]){
  const {c,formFor}=setup(publicDraft),d=c.run('registrationDraft()');
  const minimal=Object.fromEntries(['nameEn','type','address','cName','cEmail','cMobile','br','branch','brExpiry','consent1'].map(k=>[k,valid[k]]));
  Object.assign(d,minimal,{otpE:true,otpM:true,brFile:'BR.pdf',sh:[{name:'Parsed shareholder',pct:'70'}]});
  const markup=c.run(publicDraft?'vRegister()':'companyPortalRegistration()');
  if(publicDraft){for(const name of ['appCat','mgName','bankAcct','sh0_name'])assert.match(markup,new RegExp('name="'+name+'"'),'public registration restores '+name);}
  else assert.doesNotMatch(markup,/Application particulars|name="(?:appCat|mgName|bankAcct|sh0_name)"|Demo:/,'Company Portal retains the reference simplified form');
  if(publicDraft){c.S.sessions.portal=null;assert.match(c.run('vRegister()'),/data-registration-owner="public"/,'public registration renders without a signed-in company');}
  const count=Object.keys(c.S.companies).length;
  if(publicDraft){await c.A.regSubmit(formFor(minimal));assert.equal(Object.keys(c.S.companies).length,count,'full public form cannot submit incomplete particulars');Object.assign(d,{...valid,appCat:'Levy-paying contractor',levyNo:'LC-0123456',nar1:'NAR1.pdf',stmt:'Statement.pdf'});}
  await c.A.regSubmit(formFor(publicDraft?{...valid,...minimal,appCat:'Levy-paying contractor',levyNo:'LC-0123456'}:minimal));
  assert.equal(Object.keys(c.S.companies).length,count+1,'each independent form submits with its own requirements');
  assert.equal(c.S.companies[c.S.lastReg].bank?.acct,publicDraft?valid.bankAcct:undefined);
  assert.equal(c.S.companies[c.S.lastReg].mgmt?.name,publicDraft?valid.mgName:undefined);
 }
 const categories=[['Levy-paying contractor',{levyNo:'LC-0123456'}],['Registered specialist trade contractor / subcontractor',{stcsNo:'STCS-123'}],['Consultant',{consList:'AACSB'}],['Material supplier / other construction player',{}],['Statutory organisation',{statOrg:'Synthetic organisation',statOrd:'Synthetic Ordinance'}]];
 for(const publicDraft of [true,false]){
  const {c,formFor}=setup(publicDraft),d=c.run('registrationDraft()');Object.assign(d,{appCat:'Statutory organisation',_fieldChecks:{statOrg:{key:'statOrg',state:'error'}}});c.UI.err={statOrg:'Required',statOrd:'Required'};
  const el=formFor({appCat:'Statutory organisation'});el.value='Levy-paying contractor';c.A.regCat(el);
  assert.equal(d.appCat,'Levy-paying contractor');assert.equal(d._fieldChecks?.statOrg,undefined);assert.equal(d._fieldChecks?.statOrd,undefined);assert.equal(c.UI.err.statOrg,undefined);assert.equal(c.UI.err.statOrd,undefined);
 }
 for(const publicDraft of [true,false])for(const [category,conditional] of categories){
  const {c,formFor}=setup(publicDraft),d=c.run('registrationDraft()');
  Object.assign(d,valid,conditional,{appCat:category,otpE:true,otpM:true,brFile:'BR.pdf',nar1:'Synthetic NAR1.pdf',stmt:'Synthetic statement.pdf',stmtDate:'2026-12-01'});
  const required=c.run('registrationCategoryFields(registrationDraft())');
  d._fieldChecks={};c.UI.err={};
  for(const key of ['levyNo','stcsNo','consList','statOrg','statOrd'])if(!required.includes(key)){d._fieldChecks[key]={key,state:'error',message:'Old category error'};c.UI.err[key]='Old category error';}
  const el=formFor({...valid,...conditional,appCat:category}),count=Object.keys(c.S.companies).length;
  c.CitfFieldChecks.paint();
  for(const key of ['levyNo','stcsNo','consList','statOrg','statOrd'])if(!required.includes(key)){assert.equal(d._fieldChecks?.[key],undefined);assert.equal(c.UI.err[key],undefined);}
  await c.A.regSubmit(el);
  assert.equal(Object.keys(c.S.companies).length,count+1,JSON.stringify({publicDraft,category,errors:c.UI.err}));
  assert.equal(c.S.companies[c.S.lastReg].type,'Main Contractor','normal contractor type remains a valid existing registration input');
 }
 for(const publicDraft of [true,false]){
  const f=setup(publicDraft),{c}=f;
  c.S.regDraft={codeE:'LEGACY-PUBLIC-CODE',_fieldChecks:{codeE:{key:'codeE',snapshot:'LEGACY-PUBLIC-CODE'}}};
  c.S.companyRegistrationDrafts={'["c1","admin-a"]':{codeM:'LEGACY-LOGIN-CODE',_fieldChecks:{codeM:{key:'codeM',snapshot:'LEGACY-LOGIN-CODE'}}}};
  c.storage.set('cic-apos-proto-v3',JSON.stringify(c.S));c.run('UI.reg=null;UI.companyRegistrationDrafts={};load()');
  assert.doesNotMatch(c.storage.get('cic-apos-proto-v3'),/LEGACY-(PUBLIC|LOGIN)-CODE/,'loading removes legacy codes and snapshots from disk');
  const d=c.run('registrationDraft()');Object.assign(d,{...valid,appCat:'Levy-paying contractor',levyNo:'LC-0123456',otpE:false,otpM:false});
  const secretE='SYNTHETIC-EMAIL-SECRET-7391',secretM='SYNTHETIC-MOBILE-SECRET-8264';
  f.formFor({...valid,codeE:secretE,codeM:secretM});
  for(const input of f.fields().filter(x=>/^code[EM]$/.test(x.name))){f.emit('input',input);await c.CitfFieldChecks.checkField(input);}
  assert.ok(!d._fieldChecks?.codeE && !d._fieldChecks?.codeM);
  c.A.regDraft(f.formFor({...valid,codeE:secretE,codeM:secretM}));
  assert.ok(!c.storage.get('cic-apos-proto-v3').includes(secretE));assert.ok(!c.storage.get('cic-apos-proto-v3').includes(secretM));
  c.run('CUR='+(publicDraft?'"#/p/register"':'"#/p/hub/register"'));
  for(const [k,code] of [['E','246810'],['M','135790']]){
   const el=f.formFor({...valid,['code'+k]:code});el.dataset.k=k;c.A.otpCheck(el);
   const stored=JSON.stringify(publicDraft?c.S.regDraft:c.S.companyRegistrationDrafts[owner(c)]);
   assert.ok(!stored.includes(code));assert.ok(!stored.includes('code'+k));
  }
  c.run('UI.reg=null;UI.companyRegistrationDrafts={};load()');assert.equal(c.run('registrationDraft().otpE'),true);assert.equal(c.run('registrationDraft().otpM'),true);
 }
 console.log('PASS final registration chain: valid contractor and category submissions in public/account drafts, stale category errors cleared, legacy/raw OTP values absent from persisted drafts and check snapshots, original verification retained');
})().catch(e=>{console.error(e);process.exitCode=1});
