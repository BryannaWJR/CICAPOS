// Execute the real registration template, upload handlers and draft persistence.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const setupSource=fs.readFileSync('tests/portal-registration-checks.cjs','utf8').split('const valid=')[0];
const sandbox={require,console,URLSearchParams};
vm.runInNewContext(setupSource+';globalThis.setupRegistration=setup;',sandbox);
const copy=x=>JSON.parse(JSON.stringify(x));
const values={br:'01234567',branch:'000',brExpiry:'2027-12-31',nameEn:'Synthetic Works Limited',nameTc:'測試工程有限公司',type:'Main Contractor',domain:'example.com',website:'https://example.com',address:'Registered office',corr:'Mailing office',cName:'Designated Person',cTitle:'Coordinator',cPhone:'21234567',cEmail:'contact@example.com',cMobile:'91234567'};
function fixture(publicDraft){
 const f=sandbox.setupRegistration(publicDraft),c=f.c,requests=[];
 c.run('registrationDraft().type=""');
 let fields={},issues=[];
 c.CitfAi={pickFile:async()=>({fileName:'nonstandard-company-profile.pdf',fileBase64:'JVBERi0xLjQ='}),assist:async req=>{requests.push(copy(req));return {source:'local-stub',fields:req.schemaKey==='company_registration'&&req.docType==='nar1'?{documentKind:'nar1'}:fields,issues};}};
 return {...f,requests,d:c.run('registrationDraft()'),reply:(next,nextIssues=[])=>{fields=next;issues=nextIssues;}};
}
async function checkTransport(source){
 const calls=[],text='SYNTHETIC TEST ONLY 非標準公司資料: 商業登記號碼 01234567-000; 聯絡人 Designated Person; 聯絡電郵 contact@example.com';
 const c={console,Blob,FormData,Uint8Array,URLSearchParams,atob:s=>Buffer.from(s,'base64').toString('binary'),location:{hostname:'localhost',search:'',origin:'http://127.0.0.1'},document:{querySelector:()=>null},localStorage:{getItem:()=>null,setItem(){}},CITF_AI_PREFER_API:false,CITF_AI_FALLBACK_API:false,CITF_NOVA:{apiKey:'synthetic-chat',ocrApiKey:'synthetic-ocr',baseUrl:'https://synthetic.invalid/v1',ocrBaseUrl:'https://synthetic.invalid/ocr',model:'synthetic'}};
 c.window=c;
 c.fetch=async(url,options)=>{
  calls.push(url);
  if(url.endsWith('/callOcrFileParse')){
   assert.ok(options.body instanceof FormData);
   assert.equal(options.body.get('file').name,'nonstandard-company.png');
   return {ok:true,text:async()=>JSON.stringify({text})};
  }
  assert.ok(url.endsWith('/chat/completions'));
  const prompt=JSON.parse(options.body).messages[1].content;
  assert.ok(prompt.includes(text));
  const requested=prompt.match(/Return ONLY JSON with keys: ([^.]+)\./)[1].split(', ');
  assert.deepEqual(requested.sort(),Object.keys(values).sort());
  assert.match(prompt,/non-standard layouts/);assert.match(prompt,/Match by meaning/);assert.match(prompt,/Do not assume a director/);
  assert.match(prompt,/companyTypesJson: \["Main Contractor"\]/);
  return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:JSON.stringify({br:values.br,branch:values.branch,cEmail:values.cEmail,nameEn:'',bankAcct:'off page',mgName:'off page',consent1:true})}}]})};
 };
 vm.createContext(c);vm.runInContext(source,c);
 const result=await c.CitfAi.assist({action:'prefill',schemaKey:'company_registration_page',docType:'nar1',fileName:'nonstandard-company.png',fileBase64:'data:image/png;base64,AQIDBA==',currentValues:{companyTypesJson:'["Main Contractor"]'}});
 assert.deepEqual(copy(result.fields),{br:values.br,branch:values.branch,cEmail:values.cEmail});
 assert.equal(result.source,'nova-ocr+llm');assert.equal(calls.length,2);
}
(async()=>{
 for(const publicDraft of [true,false]){
  const f=fixture(publicDraft),{c,d}=f;
  const markup=c.run(publicDraft?'vRegister()':'companyPortalRegistration()');
  const actual=[...markup.matchAll(/\bname="([^"]+)"/g)].map(m=>m[1]).filter(k=>!/^consent/.test(k)).sort();
  if(publicDraft){assert.ok(actual.includes('appCat'));assert.ok(actual.includes('bankAcct'));assert.ok(actual.includes('mgName'));assert.ok(actual.includes('sh0_name'));}
  else assert.deepEqual(actual,Object.keys(values).sort(),'Company Portal extraction targets match its form fields');
  assert.deepEqual(copy(c.run('registrationPrefillFields()')).sort(),Object.keys(values).sort());
  Object.assign(d,{otpE:true,otpM:true,sentE:true,sentM:true});
  f.reply({...values,documentKind:'other',bankAcct:'MUST NOT FILL',shareholdersJson:'[]',mgName:'Director is not the designated contact',staff:'36',otpE:'true',consent1:'true'});
  await c.A.regBR(f.formFor({}));
  assert.equal(f.requests[0].schemaKey,'company_registration_page');
  assert.deepEqual(JSON.parse(f.requests[0].currentValues.companyTypesJson),copy(c.run('recordRegistrationTypes()')));
  for(const [key,value] of Object.entries(values))assert.equal(d[key],value,'BR can fill '+key);
  for(const key of ['bankAcct','mgName','staff','consent1'])assert.equal(d[key],undefined,'ignore off-page '+key);
  assert.equal(d.otpE,false);assert.equal(d.otpM,false);assert.equal(d.sentE,false);assert.equal(d.sentM,false);
  assert.equal(d._registrationUploads.br.state,'pass');
  assert.equal(d._registrationUploads.br.applied.length,15);
  assert.match(c.run('companyPortalRegistration('+publicDraft+')'),/value="Designated Person"/,'filled contact is rendered');
  c.run('UI.reg=null;UI.companyRegistrationDrafts={};load()');
  for(const [key,value] of Object.entries(values))assert.equal(c.run('registrationDraft()')[key],value,'save/reload '+key);

  const n=fixture(publicDraft);
  // A partial BR can be followed by a differently named, non-standard NAR1 file.
  n.reply({br:values.br,nameEn:values.nameEn});await n.c.A.regBR(n.formFor({}));
  assert.equal(n.d._registrationUploads.br.state,'pass');
  assert.doesNotMatch(n.d._registrationUploads.br.message,/missing|not read|complete.*manually/i);
  n.reply({documentKind:'other',address:values.address,cName:values.cName,cTitle:values.cTitle,cEmail:values.cEmail,website:values.website});
  await n.c.A.regNar(n.formFor({}));
  for(const key of ['address','cName','cTitle','cEmail','website'])assert.equal(n.d[key],values[key],'NAR1 fills visible '+key);
  assert.equal(n.d._registrationUploads.nar1.state,'pass');
  const old=copy(n.d);
  n.reply({documentKind:'other',bankAcct:'off page',mgName:'off page'});await n.c.A.regNar(n.formFor({}));
  assert.equal(n.d._registrationUploads.nar1.state,'pass','no matching values is a completed extraction');
  for(const key of Object.keys(values))assert.equal(n.d[key],old[key],'missing extraction does not clear '+key);
  assert.equal(n.d._registrationUploads.nar1.applied.length,0);

  const replace=fixture(publicDraft);
  replace.reply({nameEn:'First company',cEmail:'first@example.com',address:'First office'});await replace.c.A.regBR(replace.formFor({}));
  Object.assign(replace.d,{otpE:true,nameEn:'Manual company'});
  replace.reply({nameEn:'New document company',cEmail:'second@example.com'});await replace.c.A.regBR(replace.formFor({}));
  assert.equal(replace.d.nameEn,'Manual company');assert.equal(replace.d.cEmail,'second@example.com');assert.equal(replace.d.otpE,false);
  assert.equal(replace.d.address,'First office');
  replace.d.otpE=true;
  replace.reply({cEmail:'third@example.com'});await replace.c.A.regNar(replace.formFor({}));
  assert.equal(replace.d.cEmail,'second@example.com','another file preserves existing answers');
  const apply=replace.formFor({});apply.dataset={slot:'nar1',token:String(replace.d._registrationUploads.nar1.token)};replace.c.A.regApplyExtracted(apply);
  assert.equal(replace.d.cEmail,'third@example.com');assert.equal(replace.d.otpE,false,'explicit application also clears old contact verification');

  const invalid=fixture(publicDraft);
  const invalidBefore=copy(invalid.d);
  invalid.reply({type:'Limited company',branch:'00',br:'123',brExpiry:'2026-02-30',cEmail:'not-email',website:'javascript:alert(1)',cMobile:'abc',domain:'https://example.com',nameEn:'Valid company'});
  await invalid.c.A.regNar(invalid.formFor({}));
  assert.equal(invalid.d.nameEn,'Valid company');
  for(const key of ['type','branch','br','brExpiry','cEmail','website','cMobile','domain'])assert.equal(invalid.d[key],invalidBefore[key],'ignore invalid '+key);
 }
 const flow=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
 const start=flow.indexOf('(function (global) {',flow.indexOf('CICAPOS AI Assist client')),end='})(typeof window !== "undefined" ? window : globalThis);';
 await checkTransport(flow.slice(start,flow.indexOf(end,start)+end.length));
 console.log('PASS registration page prefill: real 15-field UI, BR/NAR1/non-standard documents, partial/empty results, off-page exclusion, contact verification reset, replacement/manual preservation and persisted drafts');
})().catch(error=>{console.error(error);process.exitCode=1});
