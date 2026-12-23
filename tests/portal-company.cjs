const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),acorn=require('../.local/deploy-tools/node_modules/acorn');
const html=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8'),decl=new Map(),blocks=[];
for(const [,s] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) { new vm.Script(s);for(const n of acorn.parse(s,{ecmaVersion:'latest'}).body){if(n.type==='FunctionDeclaration')decl.set(n.id.name,s.slice(n.start,n.end));if(n.type==='VariableDeclaration')for(const d of n.declarations)if(d.id.type==='Identifier'&&d.init)decl.set(d.id.name,n.kind+' '+s.slice(d.start,d.end)+';');if(n.type==='BlockStatement')blocks.push(s.slice(n.start,n.end));}}
const names=['DV_CO_ST','GOV','GOV_REASONS','ROLE','meD','RFI_DOCS','KEY','uid','now','addDays','esc','pad','fmtD','fmtDT','UI','registrationReadBusy','registrationReadRoots','registrationReadScroll','company','me','myCo','isAdmin','ensureDemoPortalAccounts','ensureStore','load','save','ensureDemoPal','demoPalCatalog','pal','seed','CUR','route','go','formData','fld','bad','err','pill','TYPES','APP_CATS','HK_BANKS','catKey','RULES','rule','TPL','email','closeModal','regRefOf','related','inCompanyRegistration','registrationOwner','registrationDraft','storeRegistrationDraft','clearRegistrationDraft','regKeep','otpRow','needLogin','companyInitials','PORTAL_OFFICER_ACCOUNTS','portalOfficerRoute','SCHEMES','LETTER_TPL','PAL_TECH','PAL_SAFETY','PAL_CATS','A'];
const extraFunctions=[...decl].filter(([n,s])=>s.startsWith('function ')&&!names.includes(n)&&!['render','pHeader','vHome','paintToast','paintModal','modal','pPage','toast'].includes(n)).map(([,s])=>s).join('\n');
const source=extraFunctions+'\n'+names.map(n=>{assert.ok(decl.has(n),n);return decl.get(n)}).join('\n');
const actions=html.slice(html.indexOf('Object.assign(A, {\n  regCat('),html.indexOf('function citfParticulars('));
const moduleSource=html.slice(html.indexOf('/* Company Portal composes'),html.indexOf('if (!CUR) CUR = curHash()',html.indexOf('/* Company Portal composes')));
const govActions=html.slice(html.indexOf('Object.assign(A, {\n  govDlg('),html.indexOf('const DR_TYPES ='));
const copy=x=>JSON.parse(JSON.stringify(x));
const company=id=>({id,nameEn:'Company '+id,nameTc:'公司',type:'Main Contractor',br:id==='c1'?'61234567':'53456789',branch:'000',brExpiry:'2027-01-02',address:'Office',website:'https://example.com',status:'Verified',companyId:'CID-'+id,contact:{name:'Contact',email:'contact@'+id+'.example.com',mobile:'91234567'},history:[],docs:[],ents:{citf:true,pal:true},shareholders:[],ai:{flags:[]}});
const local={id:'local-admin',email:'company.admin.preview@example.com',pw:'Passw0rd!',companyId:'c1',role:'Company Admin',name:'Preview',kind:'applicant',localCompanyPreview:true};
const fixture={users:[local,{id:'admin-a',email:'a@example.com',companyId:'c1',role:'Company Admin',name:'A',kind:'applicant'},{id:'admin-b',email:'b@example.com',companyId:'c3',role:'Company Admin',name:'B',kind:'vendor'},{id:'member',email:'member@example.com',companyId:'c1',role:'Company User'}],companies:{c1:company('c1'),c3:company('c3')},sessions:{portal:local.id},masters:{templates:[]},emails:[],seq:{co:500},pal:[],regDraft:{cName:'PUBLIC CONTACT',bankAcct:'PUBLIC BANK',sh:[{name:'PUBLIC OWNER',pct:100}]}};
function context(host='localhost',clean=false){
 const storage=new Map(clean?[]:[['cic-apos-proto-v3',JSON.stringify(fixture)]]),elements={invErr:{textContent:''}};
 const c={window:{scrollTo(){},addEventListener(){}},location:{hostname:host,search:''},S:undefined,URLSearchParams,Date,console,document:{getElementById:id=>elements[id]||(elements[id]={innerHTML:''}),addEventListener(){},querySelectorAll:()=>[],querySelector:()=>null},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},history:{replaceState(){}},setTimeout:()=>1,clearTimeout(){},paintToast(){},paintModal(){},render(){},renderPortal:()=> 'legacy',pHeader:()=>'',vHome:()=>'',pPage:(on,body)=>'<main>'+body+'</main>',toastMessages:[],toast(msg){c.toastMessages.push(msg)}};
 c.modal=(html,wide)=>{c.run('UI.modal={}');c.run('UI.modal').html=html;};
 vm.createContext(c);vm.runInContext(source,c);vm.runInContext(blocks.find(b=>b.startsWith('{ const f = A.regSubmit;')&&b.includes('regRefOf(c)'))+'\n'+blocks.find(b=>b.startsWith('{ const f = A.login;'))+'\n'+blocks.filter(b=>b.startsWith('{ const f = A.coRfi;')||b.startsWith('{ const f = A.coApprove;')).join('\n')+'\n'+actions+'\n'+govActions+'\n'+moduleSource,c);
 c.run=s=>vm.runInContext(s,c);c.storage=storage;c.elements=elements;c.run('load()');return c;
}
function form(c,values,owner){const fields=Object.entries(values).map(([name,v])=>({name,value:typeof v==='boolean'?'on':String(v),type:typeof v==='boolean'?'checkbox':'text',checked:v===true,dataset:{}}));const f={dataset:{registrationOwner:owner||''},querySelectorAll:()=>fields,querySelector:s=>fields.find(x=>s==='[name='+x.name+']')||null,closest:()=>f};return {dataset:{},closest:()=>f,node:f};}
const owner=c=>c.run('registrationOwner()');
function at(c,user,page='register'){c.S.sessions.portal=user;c.run('CUR="#/p/hub/'+page+'";UI.err={};');}
// Account scope follows existing Demo Accounts by confirmed user instruction; no hostname gate.
const remote=context('portal.example.com');assert.equal(remote.S.sessions.portal,local.id);assert.equal(remote.run('me().id'),local.id);assert.equal(remote.run('myCo().id'),'c1');assert.equal(remote.run('isAdmin()'),true);assert.equal(remote.S.users.find(u=>u.id===local.id).companyPortalEntry,true);assert.ok(!remote.S.users.find(u=>u.id===local.id).localCompanyPreview);
for(const host of ['localhost','portal.example.com']){
 const clean=context(host,true);const demo=clean.S.users.find(u=>u.email===local.email);assert.ok(demo);assert.equal(demo.companyId,'c1');assert.equal(demo.role,'Company Admin');clean.run('save();load();ensureDemoPortalAccounts()');assert.equal(clean.S.users.filter(u=>u.email===local.email).length,1);
 clean.S.sessions.portal=null;clean.A.login(form(clean,{email:local.email,pw:'wrong'}));assert.equal(clean.S.sessions.portal,null);clean.A.login(form(clean,{email:local.email,pw:'Passw0rd!'}));assert.equal(clean.run('route().parts[0]'),'hub');
 clean.S.sessions.portal=null;clean.A.login(form(clean,{email:'carmen.lau@harbourbuild.example.com',pw:'Passw0rd!'}));assert.equal(clean.run('route().parts[0]'),'citf');clean.S.sessions.portal=null;clean.A.login(form(clean,{email:'grace.ho@smartsite.example.com',pw:'Passw0rd!'}));assert.equal(clean.run('route().parts[0]'),'pal');
}
const c=context();assert.equal(c.run('me().id'),local.id);
console.log('PASS account scope: real seed/load on clean and pre-existing stores across hostnames, idempotence, original password validation, hub landing and unchanged Carmen/Grace routes');
// P2 uses actual form rendering, formData/regKeep, draft save/load and original submit/clear chains.
at(c,'admin-a');const publicDraft=JSON.stringify(c.S.regDraft);assert.doesNotMatch(c.run('companyPortalView("register")'),/PUBLIC CONTACT|PUBLIC BANK|PUBLIC OWNER/);
c.A.regDraft(form(c,{cName:'A CONTACT',bankAcct:'A BANK',sh0_name:'A OWNER',sh0_pct:'100'},owner(c)));assert.equal(JSON.stringify(c.S.regDraft),publicDraft);
at(c,local.id);assert.doesNotMatch(c.run('companyPortalView("register")'),/A CONTACT|A BANK|A OWNER|PUBLIC/,'another account in the same company has a separate draft');
at(c,'admin-b');assert.doesNotMatch(c.run('companyPortalView("register")'),/A CONTACT|A BANK|A OWNER|PUBLIC/);c.A.regDraft(form(c,{cName:'B CONTACT',bankAcct:'B BANK',sh0_name:'B OWNER',sh0_pct:'100'},owner(c)));assert.equal(Object.keys(c.S.companyRegistrationDrafts).length,2);
at(c,'admin-a');assert.equal(c.run('registrationDraft().bankAcct'),'A BANK');assert.equal(c.run('registrationDraft().sh[0].name'),'A OWNER');const stale=form(c,{cName:'STALE'},owner(c));at(c,'admin-b');assert.throws(()=>c.A.regDraft(stale),/previous session/);assert.equal(c.run('registrationDraft().cName'),'B CONTACT');
c.run('UI.companyRegistrationDrafts={};load()');at(c,'admin-a');assert.equal(c.run('registrationDraft().cName'),'A CONTACT');assert.equal(c.run('registrationDraft().bankAcct'),'A BANK');assert.equal(c.run('registrationDraft().sh[0].name'),'A OWNER');c.run('CUR="#/p/register";UI.reg=null');assert.equal(c.run('registrationDraft().cName'),'PUBLIC CONTACT');assert.equal(c.run('registrationDraft().bankAcct'),'PUBLIC BANK');
const savedB=JSON.stringify(c.S.companyRegistrationDrafts['["c3","admin-b"]']);at(c,'admin-a');c.run('companyPortalView("register")');c.A.regSubmit(form(c,{cName:'A CONTACT'},owner(c)));assert.ok(c.run('Object.keys(UI.err).length')>0);
const valid={appCat:'Levy-paying contractor',levyNo:'LC-0123456',staff:'12',sizeDecl:true,mgName:'Manager',mgTitle:'Director',bankName:'Bank',bankAcct:'A BANK',bankHolder:'New company',declTrue:true,nar1:'NAR1.pdf',stmt:'Statement.pdf',stmtDate:'2026-12-01',sh0_name:'A OWNER',sh0_kind:'Individual',sh0_pct:'100',nameEn:'New company',nameTc:'新公司',type:'Main Contractor',address:'Office',cName:'A CONTACT',cEmail:'new-registration@example.com',cMobile:'91234567',br:'99887766',branch:'000',brExpiry:'2027-12-01',consent1:true};
c.run('registrationDraft().otpE=true;registrationDraft().otpM=true');c.A.regSubmit(form(c,valid,owner(c)));assert.ok(c.S.lastReg);assert.equal(c.S.companies[c.S.lastReg].bank,null,'Company Portal registration does not submit the removed application bank fields');assert.ok(!c.S.companyRegistrationDrafts['["c1","admin-a"]']);assert.equal(JSON.stringify(c.S.companyRegistrationDrafts['["c3","admin-b"]']),savedB);assert.equal(JSON.stringify(c.S.regDraft),publicDraft);
console.log('PASS P2: actual registration template and handlers isolate contacts/bank/shareholders, refresh, public draft, stale events, original validation and submitting-owner cleanup');
// P3 invokes real original inviteSave through the new wrapper, not a counting stub.
at(c,'admin-a','users');c.run('UI.modal={html:"dialog"}');const users=c.S.users.length,mail=c.S.emails.length,history=c.S.companies.c1.history.length;
for(const d of [{n:'',e:'new@example.com'},{n:'Name',e:'invalid-email'}]){c.toastMessages.length=0;c.A.inviteSave(form(c,d));assert.match(c.elements.invErr.textContent,/name and a valid email/);assert.equal(c.S.users.length,users);assert.equal(c.S.emails.length,mail);assert.equal(c.S.companies.c1.history.length,history);assert.deepEqual(c.toastMessages,[]);assert.ok(c.run('UI.modal'));}
c.A.inviteSave(form(c,{n:'Colleague',e:'invite@example.com',citf:true,pal:false}));assert.equal(c.S.users.length,users+1);assert.equal(c.S.users.at(-1).companyId,'c1');assert.equal(c.S.users.at(-1).pending,true);assert.equal(c.toastMessages.at(-1),'Company user change saved in this browser demo.');c.toastMessages.length=0;c.A.inviteSave(form(c,{n:'Duplicate',e:'INVITE@example.com'}));assert.equal(c.S.users.length,users+1);assert.deepEqual(c.toastMessages,[]);assert.match(c.elements.invErr.textContent,/already has an account/);
console.log('PASS P3: original invitation name/email validation emits no success; exactly one real invitation reports success; duplicate rejected');
at(c,'member','profile');const memberState=JSON.stringify(c.S);assert.doesNotMatch(c.run('companyPortalView("profile")'),/data-act="coSave"|data-act="vaultUp"/);assert.doesNotMatch(c.run('companyPortalView("users")'),/data-act="inviteDlg"/);assert.doesNotMatch(c.run('companyPortalView("docs")'),/data-act="companyDocAdd"/);c.A.coSave({});c.A.inviteSave({});c.A.companyDocSave({});assert.equal(JSON.stringify(c.S),memberState);
at(c,'admin-a','docs');const docCount=c.S.companies.c1.docs.length;c.A.companyDocSave(form(c,{t:'Business licence',f:'Licence_demo.pdf'}));assert.equal(c.S.companies.c1.docs.length,docCount+1);assert.equal(c.S.companies.c1.docs.at(-1).companyPortalSample,true);assert.equal(c.S.companies.c1.docs.at(-1).hash,undefined);assert.equal(c.S.companies.c1.docs.at(-1).scan,undefined);
console.log('PASS boundaries: reference templates keep member views read-only; document metadata is a labeled sample without fabricated checksum/scan');
// Contact-only saves use the production template, formData and coSave chain.
at(c,'admin-a','profile');
for(const type of ['Training Provider','Legacy registered type']) {
 c.S.companies.c1.type=type;
 assert.match(c.run('companyPortalProfile()'),new RegExp('<option[^>]*selected[^>]*>'+type));
 const co=c.S.companies.c1;
 c.A.coSave(form(c,{type,nameEn:co.nameEn,nameTc:co.nameTc,br:co.br,website:co.website,address:co.address,corr:co.corr||'',cName:'Updated contact',cPhone:'21238800',cMobile:'91234567',cTitle:'Admin',cEmail:co.contact.email,domain:'example.com',pref:'Email'}));
 assert.equal(co.type,type);assert.equal(co.contact.name,'Updated contact');
 c.A.coSave(form(c,{nameEn:co.nameEn,nameTc:co.nameTc,br:co.br,cName:'Second contact'}));assert.equal(co.type,type);
}
for(const value of [null,undefined,'','invalid']) {
 c.S.companies.c1.brExpiry=value;
 assert.equal(c.run('companyExpiryDays(myCo().brExpiry)'),null);
 assert.doesNotMatch(c.run('companyPortalHome()'),/BR certificate expires/);
}
for(const days of [-1,0,7,30,60,61])assert.ok(c.run('companyExpiryDays(addDays(now(),'+days+'))')===days);
at(c,'admin-a');
for(const action of ['regBR','regNar','regStmt']){
 c.A[action](form(c,{},owner(c)));
 const before=JSON.stringify(c.run('registrationDraft()'));c.run('UI.companyRegistrationDrafts={};load()');
 assert.equal(JSON.stringify(c.run('registrationDraft()')),before);
}
const draftBefore=c.run('registrationDraft()');c.A.otpSend(Object.assign(form(c,{cEmail:'verify@example.com'},owner(c)),{dataset:{k:'E'}}));
c.run('UI.companyRegistrationDrafts={};load()');assert.equal(c.run('registrationDraft().sentE'),true);
c.A.otpCheck(Object.assign(form(c,{codeE:'246810'},owner(c)),{dataset:{k:'E'}}));
c.run('UI.companyRegistrationDrafts={};load()');assert.equal(c.run('registrationDraft().otpE'),true);
console.log('PASS four-review state regressions: production type/contact save, legacy/absent type, expiry validity/boundaries, real BR/NAR1/bank/OTP actions persist without draft-save');
// Switching the POC view never changes the login identity or the Internal role.
at(c,local.id,'home');const identity=c.S.sessions.portal,internal=c.run('UI.d365User');
c.A.hubRole({dataset:{role:'officer'}});assert.equal(c.run('companyPortalOfficer()'),true);assert.equal(c.S.sessions.portal,identity);assert.equal(c.run('UI.d365User'),internal);
assert.match(c.run('companyPortalView("queue")'),/Company vetting queue/);
assert.match(c.run('companyPortalVet("c1")'),/Not recorded/);
assert.doesNotMatch(c.run('companyPortalVet("c1")'),/Not recorded · mismatch/);
const registered=c.S.companies[c.S.lastReg];
assert.equal(registered.status,'Pending Vetting');
for(let i=0;i<6;i++)c.A.hubCk({dataset:{id:registered.id,i:String(i)},checked:true});
c.A.hubApprove({dataset:{id:registered.id}});assert.equal(registered.status,'Pending Vetting');
for(const k of [1,2])c.A.coCk({dataset:{id:registered.id,k:String(k)},checked:true});
c.A.hubApprove({dataset:{id:registered.id}});
assert.equal(registered.status,'Verified');assert.ok(registered.companyId);
assert.equal(c.S.users.find(u=>u.companyId===registered.id).status,'Invited');
assert.match(c.S.emails[0].link,/#\/p\/activate\//);
assert.match(registered.history.at(-1).by,/CIC Officer demo/);
assert.doesNotMatch(registered.history.at(-1).what,/SCIM|webhook/);
c.A.hubRole({dataset:{role:'admin'}});assert.equal(c.run('companyPortalOfficer()'),false);assert.equal(c.S.sessions.portal,identity);
for(const user of ['admin-a','admin-b','member',null]) {
 at(c,user,'queue');const state=JSON.stringify(c.S);c.A.hubRole({dataset:{role:'officer'}});c.A.hubApprove({dataset:{id:'c1'}});c.A.coApprove({dataset:{id:'c1'}});assert.equal(JSON.stringify(c.S),state);assert.equal(c.run('companyPortalOfficer()'),false);assert.equal(c.run('companyPortalQueue()'), '');assert.equal(c.run('companyPortalVet("c1")'),'');
}
console.log('PASS officer boundary: same demo login switches view; ordinary/member/logged-out role and direct-action attempts cannot change state');
// Active Officer mode is intentionally excluded from legal-entity approval/rejection.
at(c,local.id,'home');c.A.hubRole({dataset:{role:'officer'}});
c.S.companies.c1.pendingChange={nameEn:'Pending legal name',br:'88112233'};
const legalBefore=JSON.stringify(c.S.companies.c1);
for(const name of ['coChangeOk','coChangeNo']) {c.A[name]({dataset:{id:'c1'}});assert.equal(JSON.stringify(c.S.companies.c1),legalBefore);}
c.run('CUR="#/d/company/c1"');c.A.coChangeOk({dataset:{id:'c1'}});assert.equal(c.S.companies.c1.nameEn,'Pending legal name');assert.equal(c.S.companies.c1.pendingChange,null);
c.S.companies.c1.pendingChange={br:'66778899'};c.A.coChangeNo({dataset:{id:'c1'}});assert.equal(c.S.companies.c1.pendingChange,null);
at(c,local.id,'queue');
// Production GOV, original govDo validations and chained audit are reused.
const target=c.S.companies.c3;target.status='Verified';
const govForm=(action,values)=>Object.assign(form(c,values),{dataset:{id:'c3',a:action}});
const beforeGov=JSON.stringify(c.S);
for(const action of ['Unlock','Reactivate','unknown'])c.A.govDo(govForm(action,{cat:'Other',reason:'A sufficiently detailed rationale',conf:true}));
assert.equal(JSON.stringify(c.S),beforeGov);
for(const values of [{reason:'A sufficiently detailed rationale'},{cat:'Other',reason:'short'}])c.A.govDo(govForm('Lock',values));
assert.equal(target.status,'Verified');
const auditStart=(c.S.audit||[]).length;
for(const [action,expected] of [['Lock','Locked'],['Unlock','Verified'],['Deactivate','Deactivated'],['Reactivate','Verified']]) {
 if(['Deactivate','Reactivate'].includes(action)){const before=JSON.stringify(c.S);c.A.govDo(govForm(action,{cat:'Other',reason:'A sufficiently detailed rationale'}));assert.equal(JSON.stringify(c.S),before);}
 c.A.govDo(govForm(action,{cat:'Other',reason:'A sufficiently detailed rationale',conf:true}));
 assert.equal(target.status,expected);assert.equal(c.run('auditVerify().ok'),true);assert.equal(c.S.audit.at(-1).action,action);assert.equal(c.S.audit.at(-1).role,'CIC Officer demo');assert.match(target.history.at(-1).what,new RegExp(action.toLowerCase()));
 const actions=c.run('companyPortalVet("c3")');assert.equal(actions.includes('data-a="Unlock"'),expected==='Locked');assert.equal(actions.includes('data-a="Reactivate"'),expected==='Deactivated');
}
assert.equal(c.S.audit.length,auditStart+4);
// RFI-to-RFI counts a genuine history write, preserves unedited document requests and consumes one dialog.
target.status='RFI';target.rfiDocs=[{type:'Authorisation letter',file:'received.pdf',on:'2026-12-17',aiNote:'Retained evidence'}];
const docsBefore=JSON.stringify(target.rfiDocs),rfiHistory=target.history.length,rfiMail=c.S.emails.length;
c.A.hubRfi({dataset:{id:'c3'}});c.elements.f_rem={value:'Please clarify the authorised signatory.'};
const request=Object.assign(form(c,{rem:c.elements.f_rem.value}),{dataset:{id:'c3'}});
c.A.hubRfiSave(request);assert.equal(JSON.stringify(target.rfiDocs),docsBefore);assert.equal(target.history.length,rfiHistory+1);assert.equal(c.S.emails.length,rfiMail+1);assert.equal(c.run('UI.modal'),null);
c.A.hubRfiSave(request);assert.equal(target.history.length,rfiHistory+1);assert.equal(c.S.emails.length,rfiMail+1);
// Hong Kong calendar dates remain inclusive at late-evening business time.
c.run('NativeDate=Date;Date=class extends NativeDate{constructor(...a){super(...(a.length?a:["2026-12-18T14:30:00Z"]))}}');
for(const [date,days] of [['2026-12-18',0],['2027-02-16',60],['2027-02-17',61]])assert.equal(c.run('companyExpiryDays('+JSON.stringify(date)+')'),days);
for(const date of [null,'','invalid','2026-02-30'])assert.equal(c.run('companyExpiryDays('+JSON.stringify(date)+')'),null);
c.run('Date=NativeDate');
assert.match(c.run('companyPortalShell("queue","")'),/data-act="signOut">Log out<\/button>/);
c.A.signOut();assert.equal(c.S.sessions.portal,null);assert.ok(!c.S.sessions.companyPortalOfficer);c.run('load()');assert.equal(c.run('companyPortalOfficer()'),false);assert.equal(c.run('me()'),undefined);
console.log('PASS coordinated review: Officer legal-action denial/Internal preservation, original governance state/validation/audit, repeated RFI document retention/one submission, Hong Kong calendar thresholds and real sign-out cleanup');

(async()=>{
 const row=id=>({cicapos_companyregistrationid:id,cicapos_legalname:'Officer-only registration',cicapos_contactname:'OFFICER-ONLY-CONTACT',cicapos_contactemail:'officer-private@example.invalid',cicapos_contactmobile:'PRIVATE-MOBILE'});
 const assertPrivate=()=>{
   c.run('save()');
   assert.doesNotMatch(JSON.stringify(c.S),/OFFICER-ONLY-CONTACT|officer-private@example.invalid|PRIVATE-MOBILE/);
   assert.doesNotMatch(c.storage.get('cic-apos-proto-v3'),/OFFICER-ONLY-CONTACT|officer-private@example.invalid|PRIVATE-MOBILE/);
 };
 at(c,local.id,'queue');c.A.hubRole({dataset:{role:'officer'}});
 c.portalRows=async()=>[row('private-registration')];await c.run('companyPortalLoadRegistrations()');
 assert.match(c.run('companyPortalVet("private-registration")'),/officer-private@example.invalid/);assertPrivate();
 assert.ok(!c.S.companies['private-registration']);
 c.A.hubRole({dataset:{role:'admin'}});assert.equal(c.run('companyRegistrationSession.r'),null);assertPrivate();
 let deniedReads=0;c.portalRows=async()=>{deniedReads++;return [row('denied')];};await c.run('companyPortalLoadRegistrations()');assert.equal(deniedReads,0,'request start rechecks Officer identity');
 assert.doesNotMatch(c.run('companyPortalView("vet","private-registration")'),/officer-private@example.invalid/);
 // Late response after switching back to Admin is discarded before state publication.
 c.A.hubRole({dataset:{role:'officer'}});let release;c.portalRows=()=>new Promise(resolve=>{release=resolve;});
 let pending=c.run('companyPortalLoadRegistrations()');c.A.hubRole({dataset:{role:'admin'}});release([row('late-admin')]);await pending;
 assert.equal(c.run('companyRegistrationSession.r'),null);assertPrivate();
 // Same-owner refresh generations do not allow the older request to replace the newest snapshot.
 c.A.hubRole({dataset:{role:'officer'}});const releases=[];c.portalRows=()=>new Promise(resolve=>releases.push(resolve));
 const older=c.run('companyPortalLoadRegistrations()'),newer=c.run('companyPortalLoadRegistrations()');
 releases[1]([row('newest')]);await newer;releases[0]([row('older')]);await older;
 assert.equal(c.run('companyPortalOfficerRows()[0].id'),'newest');assertPrivate();
 // A distinct authorized synthetic login has a distinct private snapshot owner.
 c.S.users.push({...local,id:'officer-two',companyPortalEntry:true});
 let releaseOne;c.portalRows=()=>new Promise(resolve=>{releaseOne=resolve;});pending=c.run('companyPortalLoadRegistrations()');
 at(c,'officer-two','queue');c.A.hubRole({dataset:{role:'officer'}});
 c.portalRows=async()=>[row('officer-two-record')];await c.run('companyPortalLoadRegistrations()');
 releaseOne([row('officer-one-late')]);await pending;
 assert.equal(c.run('companyPortalOfficerRows()[0].id'),'officer-two-record');assertPrivate();
 at(c,'admin-a','vet');assert.equal(c.run('companyPortalVet("officer-two-record")'),'');assert.equal(c.run('companyRegistrationSession.r'),null);
 // 403 and successful empty both clear previously readable contact snapshots.
 at(c,local.id,'queue');c.A.hubRole({dataset:{role:'officer'}});c.portalRows=async()=>[row('before-denied')];await c.run('companyPortalLoadRegistrations()');
 const subset=[row('subset')];subset.incomplete=true;c.portalRows=async()=>subset;await c.run('companyPortalLoadRegistrations()');assert.match(c.run('companyPortalRegistrationNotice()'),/Only the returned registration subset/);
 c.portalRows=async()=>null;await c.run('companyPortalLoadRegistrations()');assert.equal(c.run('companyPortalOfficerRows().length'),0);assert.equal(c.run('companyPortalRegistrationRead().state'),'error');
 c.portalRows=async()=>[];await c.run('companyPortalLoadRegistrations()');assert.equal(c.run('companyPortalOfficerRows().length'),0);assert.equal(c.run('companyPortalRegistrationRead().state'),'ready');assertPrivate();
 // Sign-out invalidates the pending request even when it later succeeds.
 c.portalRows=()=>new Promise(resolve=>{release=resolve;});pending=c.run('companyPortalLoadRegistrations()');c.A.signOut();release([row('late-signout')]);await pending;
 assert.equal(c.run('companyRegistrationSession.r'),null);assert.equal(c.run('companyPortalOfficerRows().length'),0);assertPrivate();
 fs.mkdirSync('.local/reviewer-four-fixes',{recursive:true});
 fs.writeFileSync('.local/reviewer-four-fixes/portal-evidence.json',JSON.stringify({privateSnapshotAfterSignout:c.run('companyRegistrationSession.r'),unauthorizedReadCalls:deniedReads,sharedRegistrationWritten:!!c.S.companies['private-registration'],sharedContainsOfficerContacts:/OFFICER-ONLY-CONTACT|officer-private@example.invalid|PRIVATE-MOBILE/.test(JSON.stringify(c.S)),persistedContainsOfficerContacts:/OFFICER-ONLY-CONTACT|officer-private@example.invalid|PRIVATE-MOBILE/.test(c.storage.get('cic-apos-proto-v3')),cases:['actual hydrate reduced/same-record/null/reference-only/unknown-account','actual correspondence missing-company renderer','Admin transition','late Admin response','same-owner generation','distinct Officers and late response','direct non-Officer detail','403','successful empty','late signout response']},null,2));
 console.log('PASS: private registration snapshot never enters S/localStorage; actual role switch, direct detail denial, distinct Officers, latest-request wins, late Admin/signout responses, 403 and successful empty clear private reads.');
})().catch(e=>{console.error(e);process.exitCode=1;});
