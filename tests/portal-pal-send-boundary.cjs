// Pure offline regression for the actual inline client's token, fallback and readback awaits.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const factory={require,console,Buffer,setImmediate,Blob,FormData,Uint8Array,URLSearchParams};
const setupSource=fs.readFileSync('tests/portal-pal-authorization-fixes.cjs','utf8');
vm.runInNewContext(setupSource.slice(0,setupSource.indexOf('\n(async()=>{'))+';globalThis.make=()=>connected(harness.fixture(false));globalThis.install=realClient;',factory);
const tick=()=>new Promise(setImmediate),snapshot=t=>JSON.stringify(t.p);
const ACCOUNT='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',OTHER='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const mapped={documentKind:'Catalogue',readable:'true',name:'Authorized camera',model:'0000123',mf:'Synthetic maker',functions:'Synthetic functions',evidence:'Synthetic catalogue evidence'};
const row=()=>({ok:true,status:200,text:async()=>JSON.stringify({cicapos_pass:true,cicapos_source:'local-stub',cicapos_fieldsjson:JSON.stringify(mapped),cicapos_issuesjson:'[]'})});
function setup(api=true){
 const t=factory.make(),pick=t.c.CitfAi.pickFile,c=factory.install(t,api),tokens=[],requests=[],calls=[];c.CitfAi.pickFile=pick;
 c.shell={getTokenDeferred:()=>({done(fn){tokens.push(fn);return this;},fail(){return this;}})};
 const assist=c.CitfAi.assist;c.CitfAi.assist=req=>{requests.push(req);return assist(req);};
 c.fetch=async(url,options)=>{calls.push({url,method:options.method});assert.equal(url,'/_api/cicapos_aiassistjobs');return row();};
 const originalPrincipal=c.CITF_PORTAL_USER;
 return {...t,c,tokens,requests,calls,assist,restore:()=>{t.p.companyId=ACCOUNT;c.myCo=()=>({id:ACCOUNT});c.CITF_PORTAL_USER=originalPrincipal;}};
}
function revoke(t,mode){if(mode==='account'){t.p.companyId=OTHER;t.c.myCo=()=>({id:OTHER});}else t.c.CITF_PORTAL_USER={...t.c.CITF_PORTAL_USER};}
function typed(t){t.setFile({fileName:'synthetic.pdf',fileBase64:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 (Synthetic catalogue evidence) Tj').toString('base64')});t.c.CITF_NOVA={apiKey:'synthetic-chat',ocrApiKey:'synthetic-ocr',baseUrl:'https://synthetic.invalid/v1',ocrBaseUrl:'https://synthetic.invalid/ocr'};t.c.CITF_AI_FALLBACK_API=true;}
async function rejectedAgain(t){
 const count=t.calls.length,tokens=t.tokens.length;t.restore();const before=snapshot(t);
 await assert.rejects(t.assist(t.requests[0]),/access changed/);await tick();assert.equal(t.calls.length,count);assert.equal(t.tokens.length,tokens);assert.equal(snapshot(t),before,'A rejected request cannot be rebound to restored authority');
}
(async()=>{
 const good=setup(),normal=good.c.A.palUp(good.el);await tick();assert.equal(good.tokens.length,1);assert.equal(good.calls.length,0);good.tokens[0]('synthetic-token');await normal;assert.equal(good.calls.length,1);assert.equal(good.item.name,'Manual');good.c.A.palExtractOk(good.el);assert.equal(good.item.name,'Authorized camera');
 for(const mode of ['account','session']){
  const t=setup(),job=t.c.A.palUp(t.el);await tick();assert.equal(t.tokens.length,1);revoke(t,mode);const before=snapshot(t);t.tokens[0]('synthetic-token');await job;
  assert.equal(t.calls.length,0,'Revocation during portalToken prevents the actual POST');assert.equal(t.item.aiPending,null);assert.equal(snapshot(t),before);await rejectedAgain(t);
  // Explicit retry creates a new request and can proceed after authority is restored.
  const retry=t.c.A.palUp(t.el);await tick();assert.equal(t.tokens.length,2);t.tokens[1]('new-synthetic-token');await retry;assert.equal(t.calls.length,1);assert.ok(t.item.aiPending);
 }
 for(const mode of ['account','session']){
  const t=setup(false);typed(t);
  t.c.fetch=async(url,options)=>{t.calls.push({url,method:options.method});if(url.endsWith('/chat/completions'))throw new TypeError('Failed to fetch');return row();};
  const job=t.c.A.palUp(t.el);await tick();await tick();assert.equal(t.calls.length,1);assert.equal(t.tokens.length,1,'Direct network fallback is waiting for its own token');
  revoke(t,mode);const before=snapshot(t);t.tokens[0]('synthetic-token');await job;assert.equal(t.calls.filter(x=>x.url==='/_api/cicapos_aiassistjobs').length,0);assert.equal(snapshot(t),before);await rejectedAgain(t);
 }
 // A guard rejection while reading direct Chat must not be retried through forced fallback.
 const denied=setup(false);typed(denied);let finishChat;
 denied.c.fetch=async(url,options)=>{denied.calls.push({url,method:options.method});return {ok:true,text:()=>new Promise(resolve=>finishChat=()=>resolve(JSON.stringify({choices:[{message:{content:JSON.stringify(mapped)}}]})))};};
 const deniedJob=denied.c.A.palUp(denied.el);await tick();await tick();revoke(denied,'account');const deniedBefore=snapshot(denied);finishChat();await deniedJob;assert.equal(denied.calls.length,1);assert.equal(denied.tokens.length,0,'Already rejected direct request never enters token/API fallback');assert.equal(snapshot(denied),deniedBefore);await rejectedAgain(denied);
 // Empty create representation reads the same job ID after another token await.
 const ID='dddddddd-dddd-dddd-dddd-dddddddddddd';
 for(const lose of [false,true]){
  const t=setup();t.c.fetch=async(url,options)=>{t.calls.push({url,method:options.method});return options.method==='POST'?{ok:true,status:204,headers:{get:()=>ID},text:async()=>''}:row();};
  const job=t.c.A.palUp(t.el);await tick();t.tokens[0]('create-token');await tick();assert.equal(t.tokens.length,2);if(lose)revoke(t,'session');const before=snapshot(t);t.tokens[1]('read-token');await job;
  assert.equal(t.calls.filter(x=>x.method==='POST').length,1);assert.equal(t.calls.filter(x=>x.method==='GET').length,lose?0:1);
  if(lose){assert.equal(snapshot(t),before);assert.equal(t.item.aiPending,null);}else assert.ok(t.item.aiPending);
 }
 // Revocation during the first read's body also stops all alternate read URLs.
 const reading=setup();let finishRead;
 reading.c.fetch=async(url,options)=>{reading.calls.push({url,method:options.method});return options.method==='POST'?{ok:true,status:204,headers:{get:()=>ID},text:async()=>''}:{ok:false,status:403,text:()=>new Promise(resolve=>finishRead=()=>resolve('synthetic read denied'))};};
 const readJob=reading.c.A.palUp(reading.el);await tick();reading.tokens[0]('create-token');await tick();reading.tokens[1]('read-token');await tick();revoke(reading,'account');const readBefore=snapshot(reading);finishRead();await readJob;assert.equal(reading.calls.filter(x=>x.method==='GET').length,1);assert.equal(snapshot(reading),readBefore);assert.equal(reading.item.aiPending,null);
 const passthrough=()=>{};assert.equal(good.c.CitfPalAi.transport({currentValues:{}},passthrough),passthrough,'Unregistered non-PAL transports are unchanged');
 console.log('PASS PAL send boundaries: authorized token/POST/confirm, deferred-token account/session zero POST and zero refill, direct→API fallback token revocation, latched rejection/no replay, authorized retry with a new request, second-token readback and alternate-read body guards; all transports are synthetic.');
})().catch(error=>{console.error(error);process.exitCode=1});
