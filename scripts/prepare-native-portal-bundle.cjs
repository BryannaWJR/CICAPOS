// Local-only assembly/validation. This command has no network or SDK operations.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const YAML=require('../.local/deploy-tools/node_modules/yaml');
const base='portal/cic-portal-app---site-9m48j';
const groups={
  registrationAccess:['table-permissions/cicapos_companyregistration.tablepermission.yml','table-permissions/cicapos_companyregistration_signedin.tablepermission.yml','table-permissions/annotation_companyregistration.tablepermission.yml','table-permissions/annotation_companyregistration_signedin.tablepermission.yml'],
  ordinaryQueryReadCreate:['table-permissions/cicapos_casequery_73baf3d2.tablepermission.yml','table-permissions/cicapos_casequery_8c484033.tablepermission.yml','table-permissions/cicapos_casequery_d352c3d8.tablepermission.yml'],
  nativeForms:['basic-forms/new-company-registration','basic-forms/new-case-query','basic-forms/answer-case-query','basic-forms/application-question','basic-forms/new-disbursement-request','basic-forms/new-pre-approved-list-application'],
  pages:['web-pages/register-company','web-pages/track-registration','web-pages/messages','web-pages/disbursement-request','web-pages/disbursement-status','web-pages/pre-approved-list-application','web-pages/funding-application','web-pages/my-applications'],
  closedFlags:['sitesetting.yml']
};
const walk=p=>fs.statSync(p).isDirectory()?fs.readdirSync(p).flatMap(f=>walk(path.join(p,f))):[p];
const files=[...new Set(Object.values(groups).flatMap(paths=>paths.flatMap(p=>walk(path.join(base,p)))))].sort();
for(const file of files.filter(p=>p.endsWith('.yml')))YAML.parse(fs.readFileSync(file,'utf8'),{uniqueKeys:true});
const settings=YAML.parse(fs.readFileSync(base+'/sitesetting.yml','utf8'));
for(const file of walk(base+'/table-permissions')){
  const permission=YAML.parse(fs.readFileSync(file,'utf8'));
  if(permission.adx_entitylogicalname==='cicapos_companyregistration'&&permission.adx_scope===756150000)assert.ok(!permission.adx_read&&!permission.adx_create&&!permission.adx_write,'registration Global-equivalent grant remains: '+file);
  if(permission.adx_entitylogicalname==='cicapos_casequery'&&permission.adx_entitypermission_webrole?.some(r=>['b4cdd773-d6e1-f111-84ea-6045bd5918b8','ccc02cfa-5698-4d2e-a0dd-c213f9847d93'].includes(r)))assert.notEqual(permission.adx_write,true,'another applicant Query Write grant exists: '+file);
  if(permission.adx_entitylogicalname==='cicapos_casequery'&&permission.adx_entitypermission_webrole?.some(r=>['b4cdd773-d6e1-f111-84ea-6045bd5918b8','ccc02cfa-5698-4d2e-a0dd-c213f9847d93'].includes(r)))assert.notEqual(permission.adx_create,true,'Query Create must remain revoked until unique-parent server contract: '+file);
}
for(const setting of settings.filter(s=>/^CICAPOS\/(NativeIntakeReady|NativeCaseAccessReady|DisbursementCreateReady|PublicPaymentReadReady|OrdinaryQueryCreateReady)$/.test(s.adx_name)))assert.equal(String(setting.adx_value),'false',setting.adx_name+' must remain closed');
const permission=YAML.parse(fs.readFileSync(base+'/table-permissions/cicapos_companyregistration_signedin.tablepermission.yml','utf8'));
assert.equal(permission.adx_scope,756150001);assert.equal(permission.adx_contactrelationship,'cicapos_registration_contact');assert.equal(permission.adx_write,false);
const registration=YAML.parse(fs.readFileSync(base+'/basic-forms/new-company-registration/New-Company-Registration.basicform.yml','utf8'));
assert.equal(registration.adx_redirectwebpage,'a5100001-e2e1-4111-8111-6045bd591062');assert.equal(registration.adx_redirecturlappendentityidquerystring,true);
const manifest={localOnly:true,groups,files:files.map(file=>({path:file,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')})),blockedUntil:['Engineer verifies and removes every applicable Global-equivalent grant before enabling case access','Live native identity stamping/role tests, including invited contact without account','DR route steps enabled and rules/side effects reviewed before DR create','DR-parent payment authorization, field privacy and actual roles before payment reads','Inspection public field/role contract is absent; no inspection reader or grant is included']};
if(!process.argv.includes('--check')){
  const out='.local/native-portal-bundle';fs.mkdirSync(out,{recursive:true});
  for(const file of files){const target=path.join(out,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(file,target);}
  fs.writeFileSync(out+'/manifest.json',JSON.stringify(manifest,null,2)+'\n');
}
console.log(`PASS native portal bundle: ${files.length} files, unique YAML keys, correct registration redirect, Contact scope, all readiness flags closed; no cloud action`);
