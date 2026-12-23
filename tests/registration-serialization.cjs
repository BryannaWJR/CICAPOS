// Called by the C# regression with the actual AiAssistService FieldsJson output.
// Run through the production API parser, upload actions and real draft save/load.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const prefix=fs.readFileSync('tests/portal-registration-checks.cjs','utf8').split('const valid=')[0];
const sandbox={require,console,URLSearchParams};
vm.runInNewContext(prefix+';globalThis.makeRegistration=setup;',sandbox);
const records=JSON.parse(fs.readFileSync(0,'utf8'));
const client=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-files/citf-ai-assist.js','utf8');
const html=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
const start=html.indexOf('(function (global) {',html.indexOf('CICAPOS AI Assist client'));
const end='})(typeof window !== "undefined" ? window : globalThis);';
const embedded=html.slice(start,html.indexOf(end,start)+end.length);
(async()=>{
 for(const [clientName,clientSource] of [['shared',client],['embedded',embedded]])
 for(const lang of ['EN','SC','TC','zh-HK'])
 for(const action of ['prefill','validate_form'])
 for(const publicDraft of [true,false]){
  const {c,formFor}=sandbox.makeRegistration(publicDraft);
  c.run('UI.reg=null;S.regDraft=null;UI.companyRegistrationDrafts={};S.companyRegistrationDrafts={}');
  c.CITF_AI_PREFER_API=true;
  c.atob=s=>Buffer.from(s,'base64').toString('binary');
  let row;
  c.fetch=async(url,options)=>{
   assert.equal(url,'/_api/cicapos_aiassistjobs');
   const req=JSON.parse(options.body);assert.ok(['company_registration','company_registration_page'].includes(req.cicapos_schemakey));
   return {ok:true,text:async()=>JSON.stringify({cicapos_fieldsjson:row.fieldsJson,cicapos_issuesjson:row.issuesJson,cicapos_source:row.source,cicapos_pass:row.pass})};
  };
  // Expose the existing private translator only in this VM. The portal's
  // current English request setting stays unchanged; test TC/zh-HK responses
  // through both the real API parser and the actual translation function.
  c.run(clientSource.replace('global.toTraditional = toTraditional;','global.toTraditional = toTraditional;global.testTraditionalizeAi = traditionalizeAi;'));
  const originalAssist=c.CitfAi.assist;
  c.CitfAi.assist=async req=>{
   const response=await originalAssist(req);
   for(const key of ['br','branch','bankAcct','bankName'])
    assert.equal(typeof response.fields[key],'string','production API parser preserves '+key);
   assert.equal(response.fields.bankAcct,'12345678901234567');
   assert.equal(response.fields.br,'01234567');assert.equal(response.fields.branch,'000');assert.equal(response.fields.bankName,'004');
   if(lang==='TC'||lang==='zh-HK'){
    c.testTraditionalizeAi(response);
    assert.equal(response.fields.note,'項目質量檢查');
    assert.equal(response.fields.bankAcct,'12345678901234567');
   }
   return response;
  };
  const selected=records.filter(r=>r.lang===lang&&r.action===action);assert.equal(selected.length,2);
  for(const record of selected){
   row=record;
   const direct=await c.CitfAi.assist({action,schemaKey:'company_registration',currentValues:{lang}});
   assert.equal(direct.fields.bankAcct,'12345678901234567');
   c.CitfAi.pickFile=async()=>({fileName:'synthetic-'+record.kind+'.pdf',fileBase64:'JVBERi0xLjQ='});
   await c.A[{br:'regBR',bank:'regStmt'}[record.kind]](formFor({}));
   assert.equal(c.run('registrationDraft()._registrationUploads.'+record.kind+'.state'),'pass');
  }
  const expected={br:'01234567',branch:'000',bankAcct:'12345678901234567',bankName:'004 The Hongkong and Shanghai Banking Corporation',brExpiry:'2027-12-31',stmtDate:'2026-12-01'};
  for(const [key,value] of Object.entries(expected))assert.equal(c.run('registrationDraft()')[key],value);
  row={...selected[0],kind:'bank'};
  await c.A.regStmt(formFor({}));
  assert.equal(c.run('registrationDraft()._registrationUploads.bank.state'),'error','wrong document is rejected after actual API parse');
  for(const [key,value] of Object.entries(expected))assert.equal(c.run('registrationDraft()')[key],value);
  c.run('save();UI.reg=null;UI.companyRegistrationDrafts={};load()');
  for(const [key,value] of Object.entries(expected)){
   assert.equal(c.run('registrationDraft()')[key],value,'save/reload '+key);
   assert.equal(typeof c.run('registrationDraft()')[key],'string');
  }
  assert.ok(c.storage.get('cic-apos-proto-v3').includes('"bankAcct":"12345678901234567"'));
  console.log('PASS',clientName,lang,action,publicDraft?'public':'account','exact C# response -> API parse/translation -> upload -> draft save/load; wrong file rejected');
 }
 console.log('PASS 32 client/language/action/draft combinations: exact 17-digit account, leading-zero BR/branch, bank code types and choice, dates, translation and wrong-file rejection');
})().catch(error=>{console.error(error);process.exitCode=1});
