// Actual portal status reconciler and detail renderer, offline server responses only.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),acorn=require('../.local/deploy-tools/node_modules/acorn');
const html=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8'),decl=new Map();
for(const [,s] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))for(const n of acorn.parse(s,{ecmaVersion:'latest'}).body){if(n.type==='FunctionDeclaration')decl.set(n.id.name,s.slice(n.start,n.end));if(n.type==='VariableDeclaration')for(const d of n.declarations)if(d.id.type==='Identifier'&&d.init)decl.set(d.id.name,n.kind+' '+s.slice(d.start,d.end)+';');}
const id='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
const c={Date,console,URLSearchParams,encodeURIComponent,UI:{},S:{apps:[{id:'local',_dvId:id,companyId:'co',ref:'CITF-SYNTHETIC',status:'Vetting in progress',items:[{plan:'Keep this plan'}],docs:[{file:'Keep.pdf'}],queries:[]}],drs:[]},CUR:'#/p/app/local/claims',document:{hidden:false},user:{id:'u'},co:{id:'co'},dvAvailable:()=>false,dvCanWrite:()=>true,save(){c.saves++},render(){c.renders++},saves:0,renders:0,grantCard:()=>'',esc:x=>String(x),needLogin:()=>false,preSubmit:()=>false,pPage:(on,body)=>body,pill:s=>'<span>'+s+'</span>',portalCaseStep:()=>5};
c.me=()=>c.user;c.myCo=()=>c.co;c.app=x=>c.S.apps.find(a=>a.id===x);
vm.createContext(c);for(const n of ['route','dvOpt','DV_APP_ST','portalFundingStatusContext','refreshPortalFundingStatus','vAppView','drTab'])vm.runInContext(decl.get(n),c);
let calls=0,result=[{cicapos_fundingapplicationid:id,cicapos_status:542400009}];c.portalRows=async (path,options)=>{calls++;assert.equal(options.cache,"no-store");assert.match(path,/^\/_api\/cicapos_fundingapplications\?/);assert.match(decodeURIComponent(path),new RegExp('cicapos_fundingapplicationid eq '+id));return result;};
(async()=>{
 assert.match(c.vAppView('local','claims'),/Vetting in progress/);assert.match(c.vAppView('local','claims'),/open once the application is approved/);
 const contents=JSON.stringify([c.S.apps[0].docs,c.S.apps[0].items]);
 assert.equal(await c.refreshPortalFundingStatus(),true);assert.equal(c.S.apps[0].status,'Approved');assert.equal(c.renders,1);
 const page=c.vAppView('local','claims');assert.match(page,/>Approved</);assert.match(page,/New disbursement request/);assert.doesNotMatch(page,/open once the application is approved/);assert.equal(JSON.stringify([c.S.apps[0].docs,c.S.apps[0].items]),contents);
 await c.refreshPortalFundingStatus();assert.equal(calls,1,'render does not cause a read loop');
 c.CUR='#/p/citf/applications';await c.refreshPortalFundingStatus();assert.equal(calls,2,'list navigation refreshes immediately');
 result=null;await c.refreshPortalFundingStatus(true);assert.equal(c.S.apps[0].status,'Approved','failed read keeps confirmed value');
 result=[{cicapos_fundingapplicationid:id,cicapos_status:999},{cicapos_fundingapplicationid:other,cicapos_status:542400010}];await c.refreshPortalFundingStatus(true);assert.equal(c.S.apps[0].status,'Approved','unknown code or unrelated ID cannot change a case');
 let resolve;c.portalRows=()=>{calls++;return new Promise(r=>resolve=r)};const pending=c.refreshPortalFundingStatus(true);const count=calls;await c.refreshPortalFundingStatus(true);assert.equal(calls,count,'requests are deduplicated');c.user={id:'other-user'};resolve([{cicapos_fundingapplicationid:id,cicapos_status:542400010}]);await pending;assert.equal(c.S.apps[0].status,'Approved','response for previous sign-in is ignored');
 c.user={id:'u'};c.portalRows=async()=>{throw Error('offline')};await c.refreshPortalFundingStatus(true);assert.equal(c.UI.portalFundingStatus.pending,false);
 c.document.hidden=true;assert.equal(await c.refreshPortalFundingStatus(true),false);c.document.hidden=false;
 c.UI.drForm={exp:[]};assert.equal(await c.refreshPortalFundingStatus(true),false,'active disbursement form is not rerendered');delete c.UI.drForm;
 c.CUR='#/p/apply/local/4';assert.equal(await c.refreshPortalFundingStatus(true),false,'editing is untouched');
 c.CUR='#/p/app/local/claims';c.co={id:'other-co'};assert.equal(await c.refreshPortalFundingStatus(true),false,'other company never queried');
 c.co={id:'co'};c.S.apps[0]._dvId='';assert.equal(await c.refreshPortalFundingStatus(true),false,'draft/local ID never queried');
 c.S.apps[0]._dvId=id;c.CUR='#/p/citf/applications';
 for(let i=2;i<=32;i++)c.S.apps.push({id:'local-'+i,_dvId:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),companyId:'co',status:'Submitted'});
 let batches=0;c.portalRows=async path=>{batches++;assert.ok(path.length<2048,'bounded query URL');return []};await c.refreshPortalFundingStatus(true);assert.equal(batches,3);
 const listeners={};c.window={addEventListener:(name,fn)=>listeners[name]=fn};c.document.addEventListener=(name,fn)=>listeners[name]=fn;c.setInterval=(fn,ms)=>{assert.equal(ms,30000);listeners.poll=fn};
 const wire=html.slice(html.indexOf("window.addEventListener('focus', function () { refreshPortalFundingStatus(true);"),html.indexOf('if (dvAvailable()) { dvHydrate({ silent: true })'));
 vm.runInContext(wire,c);const triggers=[];c.refreshPortalFundingStatus=force=>triggers.push(force);listeners.focus();listeners.visibilitychange();listeners.poll();assert.deepEqual(triggers,[true,true,undefined]);c.document.hidden=true;listeners.visibilitychange();assert.equal(triggers.length,3);
 console.log('PASS: server approval updates actual badge and disbursement UI; route refresh, throttle, dedup, unknown/error preservation, account isolation and entered contents retained.');
})().catch(e=>{console.error(e);process.exitCode=1});
