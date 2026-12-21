// Executes production Liquid + FetchXML and native form metadata through an
// isolated Dataverse adapter. This is not a Power Pages cloud runtime.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const acorn=require('../.local/deploy-tools/node_modules/acorn');
const {answerPalContract}=require('./fixtures/pal-query-answer-contract.cjs');
const {Liquid}=require('../.local/deploy-tools/node_modules/liquidjs');
const {XMLParser}=require('../.local/deploy-tools/node_modules/fast-xml-parser');
const YAML=require('../.local/deploy-tools/node_modules/yaml');
const root='portal/cic-portal-app---site-9m48j/';
const id=n=>`${String(n).padStart(8,'0')}-2222-4222-8222-222222222222`;
const A={id:id(1),roles:['Applicant'],parentcustomerid:{id:id(2),logical_name:'account'}},B={id:id(3),roles:['Authenticated Users'],parentcustomerid:{id:id(4),logical_name:'account'}},N={id:id(5)};
const forms={};
for(const folder of fs.readdirSync(root+'basic-forms'))for(const file of fs.readdirSync(root+'basic-forms/'+folder))if(file.endsWith('.basicform.yml')){const form=YAML.parse(fs.readFileSync(root+'basic-forms/'+folder+'/'+file,'utf8'));forms[form.adx_entityformid]={...form,folder,metadata:[]};}
for(const form of Object.values(forms)){const p=root+'basic-forms/'+form.folder;for(const file of fs.readdirSync(p))if(file.endsWith('.basicformmetadata.yml'))form.metadata.push(...YAML.parse(fs.readFileSync(p+'/'+file,'utf8')));}
const tables={},calls=[];let sequence=100,fail=false;
const unwrap=x=>x&&typeof x==='object'&&x.id?x.id:x;
function nativeInputs(form){
  const entities='solution/CICAPOS/src/Entities';
  const folder=fs.readdirSync(entities).find(n=>n.toLowerCase()===form.adx_entityname);
  const dir=path.join(entities,folder,'FormXml/main');
  const candidates=fs.readdirSync(dir).map(file=>fs.readFileSync(path.join(dir,file),'utf8')).filter(xml=>xml.includes('description="'+form.adx_formname+'"'));
  assert.equal(candidates.length,1,'native systemform must be unique');
  return new Set([...candidates[0].matchAll(/datafieldname="([^"]+)"/g)].map(m=>m[1]));
}
const permissions=fs.readdirSync(root+'table-permissions').filter(f=>f.endsWith('.yml')).map(f=>YAML.parse(fs.readFileSync(root+'table-permissions/'+f,'utf8')));
const webroles=YAML.parse(fs.readFileSync(root+'webrole.yml','utf8'));
function palQueryRead(user){
  const roleIds=webroles.filter(r=>(user.roles||[]).includes(r.adx_name)).map(r=>r.adx_webroleid);
  return permissions.some(p=>p.adx_parentrelationship==='cicapos_query_pal'&&p.adx_scope===756150003&&p.adx_read&&p.adx_entitypermission_webrole.some(r=>roleIds.includes(r))&&permissions.some(parent=>parent.adx_entitypermissionid===p.adx_parententitypermission&&parent.adx_scope===756150002&&parent.adx_accountrelationship==='cicapos_pal_applicant'&&parent.adx_read&&parent.adx_entitypermission_webrole.some(r=>roleIds.includes(r))));
}
function liquidRow(raw){
  const row={...raw};
  for(const name of ['fundingapplication','disbursementrequest','palapplication'])if(Object.hasOwn(raw,'_cicapos_'+name+'id_value'))row['cicapos_'+name+'id']=raw['_cicapos_'+name+'id_value']==null?null:{id:raw['_cicapos_'+name+'id_value']};
  if(typeof row.cicapos_status==='number')row.cicapos_status={value:row.cicapos_status,label:({542400000:'Open',542400001:'Answered'})[row.cicapos_status]||'Unknown'};
  return row;
}
function owns(table,row,user){
  if(!user)return false;
  if(table==='cicapos_companyregistration')return unwrap(row.cicapos_contactid)===user.id;
  if(table==='cicapos_fundingapplication'||table==='cicapos_palapplication')return !!user.parentcustomerid&&unwrap(row.cicapos_applicantid)===user.parentcustomerid.id;
  if(table==='cicapos_disbursementrequest'||table==='cicapos_casequery'||table==='cicapos_payment'){
    const f=(tables.cicapos_fundingapplication||[]).find(a=>a.id===unwrap(row.cicapos_fundingapplicationid));
    if(f)return owns('cicapos_fundingapplication',f,user);
    const d=(tables.cicapos_disbursementrequest||[]).find(a=>a.id===unwrap(row.cicapos_disbursementrequestid));
    if(d)return owns('cicapos_disbursementrequest',d,user);
    const pal=(tables.cicapos_palapplication||[]).find(a=>a.id===unwrap(row.cicapos_palapplicationid));
    return !!pal&&palQueryRead(user)&&owns('cicapos_palapplication',pal,user);
  }
  return false;
}
const array=x=>x==null?[]:Array.isArray(x)?x:[x];
function matches(row,filter){if(!filter)return true;const checks=[...array(filter.condition).map(c=>c.operator==='null'?row[c.attribute]==null:c.operator==='not-null'?row[c.attribute]!=null:String(unwrap(row[c.attribute])??'')===String(c.value)),...array(filter.filter).map(f=>matches(row,f))];return filter.type==='or'?checks.some(Boolean):checks.every(Boolean);}
function joins(row,links){return array(links).every(link=>(tables[link.name]||[]).some(target=>unwrap(target[link.from])===unwrap(row[link.to])&&matches(target,link.filter)&&joins(target,link['link-entity'])));}
const adapter={
  fetch(xml,user){
    if(fail)throw Error('synthetic read failure');
    const e=new XMLParser({ignoreAttributes:false,attributeNamePrefix:''}).parse(xml).fetch.entity;
    const fields=array(e.attribute).map(a=>a.name);
    calls.push({table:e.name,fields,filter:e.filter});
    return {results:{entities:(tables[e.name]||[]).map(liquidRow).filter(r=>owns(e.name,r,user)&&matches(r,e.filter)&&joins(r,e['link-entity'])).map(r=>Object.fromEntries(Object.entries(r).filter(([k])=>k==='id'||fields.includes(k))))}};
  },
  submit(formId,payload,user,query={}){
    if(fail)throw Error('synthetic write failure');
    assert.ok(user,'signed-in contact required');
    const form=forms[formId];assert.equal(form.adx_entitypermissionsenabled,true);
    const inputs=nativeInputs(form);
    const row=Object.fromEntries(Object.entries(payload).filter(([key])=>inputs.has(key)));
    for(const m of form.metadata){if(!m.adx_setvalueonsave)continue;row[m.adx_attributelogicalname]=m.adx_onsavetype===100000000?{value:Number(m.adx_onsavevalue),label:({542400000:'Open',542400001:form.adx_entityname==='cicapos_casequery'?'Answered':'Submitted'})[m.adx_onsavevalue]}:m.adx_onsavetype===100000001?'2026-12-21T00:00:00Z':m.adx_onsavefromattribute?user[m.adx_onsavefromattribute]||null:{id:user.id};}
    if(form.adx_setentityreference){const funding=(tables.cicapos_fundingapplication||[]).find(r=>r.id===query.id);assert.ok(funding&&owns('cicapos_fundingapplication',funding,user),'parent denied');row.cicapos_fundingapplicationid={id:funding.id};}
    if(form.adx_entityname==='cicapos_casequery'&&form.adx_mode!==100000001){
      const grants=fs.readdirSync(root+'table-permissions').filter(f=>f.endsWith('.yml')).map(f=>YAML.parse(fs.readFileSync(root+'table-permissions/'+f,'utf8'))).filter(p=>p.adx_entitylogicalname==='cicapos_casequery'&&p.adx_entitypermission_webrole?.some(r=>['b4cdd773-d6e1-f111-84ea-6045bd5918b8','ccc02cfa-5698-4d2e-a0dd-c213f9847d93'].includes(r)));
      assert.ok(grants.some(p=>p.adx_create),'applicant create permission denied');
    }
    if(form.adx_mode===100000001){
      const grants=fs.readdirSync(root+'table-permissions').filter(f=>f.endsWith('.yml')).map(f=>YAML.parse(fs.readFileSync(root+'table-permissions/'+f,'utf8'))).filter(p=>p.adx_entitylogicalname===form.adx_entityname&&p.adx_entitypermission_webrole?.some(r=>['b4cdd773-d6e1-f111-84ea-6045bd5918b8','ccc02cfa-5698-4d2e-a0dd-c213f9847d93'].includes(r)));
      assert.ok(grants.some(p=>p.adx_write),'applicant write permission denied');
      const target=(tables[form.adx_entityname]||[]).find(r=>r.id===query[form.adx_recordidquerystringparametername]);assert.ok(target&&owns(form.adx_entityname,target,user),'edit denied');Object.assign(target,row);return target.id;
    }
    row.id=id(sequence++);row[form.adx_entityname+'id']=row.id;
    assert.ok(owns(form.adx_entityname,row,user),'create denied');
    (tables[form.adx_entityname]||=[]).push(row);return row.id;
  },
  xrmRead(table,key){const r=(tables[table]||[]).find(r=>r.id===key);assert.ok(r,'record missing');return structuredClone(r);},
  cicAnswer(key,answer){const row=(tables.cicapos_casequery||[]).find(r=>r.id===key);assert.ok(row);row.cicapos_answer=answer;row.cicapos_status={value:542400001,label:'Answered'};}
};
async function render(file,user,params={},settings={}){
  const engine=new Liquid({strictVariables:false});
  engine.registerFilter('dataverse',xml=>adapter.fetch(xml,user));
  engine.registerFilter('native_form',key=>{assert.ok(forms[key]);return `<form data-native-form="${key}"></form>`;});
  let source=fs.readFileSync(root+file,'utf8').replace(/{%\s*fetchxml\s+(\w+)\s*%}([\s\S]*?){%\s*endfetchxml\s*%}/g,(_,name,body)=>`{% capture _xml_${name} %}${body}{% endcapture %}{% assign ${name} = _xml_${name} | dataverse %}`).replace(/{%\s*entityform\s+id:([\w-]+)\s*%}/g,"{{ '$1' | native_form }}");
  return engine.parseAndRender(source,{user,request:{params},settings});
}
const registration='web-pages/register-company/content-pages/Register-Company.en-US.webpage.copy.html',track='web-pages/track-registration/content-pages/Track-Registration.en-US.webpage.copy.html';
(async()=>{
  const gate={'CICAPOS/NativeIntakeReady':'true'};
  assert.doesNotMatch(await render(registration,null,{},gate),/data-native-form/);
  assert.doesNotMatch(await render(registration,A),/data-native-form/,'default access gate is closed');
  assert.match(await render(registration,A,{},gate),/data-native-form/);
  assert.match(await render(registration,N,{},gate),/data-native-form/,'invited contact without account uses proven Contact path');
  assert.doesNotMatch(await render(registration,{id:id(6),parentcustomerid:{id:id(7),logical_name:'contact'}},{},gate),/data-native-form/,'polymorphic Contact parent is not a company Account');
  const created=adapter.submit('a5100001-e2e1-4111-8111-6045bd591070',{cicapos_name:'REG-A',cicapos_legalname:'Synthetic A',cicapos_contactid:{id:B.id}},A);
  assert.equal(adapter.xrmRead('cicapos_companyregistration',created).cicapos_contactid.id,A.id);
  assert.equal(adapter.xrmRead('cicapos_companyregistration',created).cicapos_accountid.id,A.parentcustomerid.id);
  assert.match(await render(track,A,{id:created},gate),/Synthetic A/);
  assert.doesNotMatch(await render(track,B,{id:created},gate),/Synthetic A/);
  assert.doesNotMatch(await render(track,null,{id:created},gate),/Synthetic A/);
  assert.doesNotMatch(await render(track,A,{ref:'REG-A',email:'known@example.test'},gate),/Synthetic A/);
  const unbound=adapter.submit('a5100001-e2e1-4111-8111-6045bd591070',{cicapos_legalname:'Invited unbound'},N);
  assert.equal(adapter.xrmRead('cicapos_companyregistration',unbound).cicapos_accountid,null);
  assert.match(await render(track,N,{id:unbound},gate),/Invited unbound/);
  const duplicate=adapter.submit('a5100001-e2e1-4111-8111-6045bd591070',{cicapos_legalname:'Synthetic A'},A);
  assert.notEqual(duplicate,created,'native insert has no proven server idempotency key; duplicates remain distinct');
  fail=true;assert.throws(()=>adapter.submit('a5100001-e2e1-4111-8111-6045bd591070',{},A),/failure/);fail=false;
  assert.equal(forms['a5100001-e2e1-4111-8111-6045bd591070'].adx_redirectwebpage,'a5100001-e2e1-4111-8111-6045bd591062');
  const permission=YAML.parse(fs.readFileSync(root+'table-permissions/cicapos_companyregistration_signedin.tablepermission.yml','utf8'));
  assert.equal(permission.adx_scope,756150001);assert.equal(permission.adx_contactrelationship,'cicapos_registration_contact');assert.equal(permission.adx_write,false);
  assert.ok(calls.every(c=>c.table!=='cicapos_companyregistration'||c.filter.condition.some(k=>k.attribute==='cicapos_contactid')));
  console.log('PASS native registration: real Liquid/FetchXML + metadata adapter, correct created GUID, Contact/Account stamping, unbound invited contact, A/B/anonymous isolation, failure and explicit duplicate semantics');
  const FA=id(20),FB=id(21);
  tables.cicapos_fundingapplication=[{id:FA,cicapos_fundingapplicationid:FA,cicapos_name:'FUND-A',cicapos_applicantid:{id:A.parentcustomerid.id},cicapos_status:{label:'Approved'}},{id:FB,cicapos_fundingapplicationid:FB,cicapos_name:'FUND-B',cicapos_applicantid:{id:B.parentcustomerid.id},cicapos_status:{label:'Approved'}}];
  const caseGate={'CICAPOS/NativeCaseAccessReady':'true','CICAPOS/DisbursementCreateReady':'true'};
  const messages='web-pages/messages/content-pages/Messages.en-US.webpage.copy.html';
  assert.throws(()=>adapter.submit('a5100001-e2e1-4111-8111-6045bd591072',{cicapos_name:'Blocked',cicapos_fundingapplicationid:{id:FA}},A),/create permission denied/);
  assert.throws(()=>adapter.submit('a5100001-e2e1-4111-8111-6045bd5910a2',{cicapos_name:'Blocked bound'},A,{id:FA}),/create permission denied/,'bound native form deep link also refuses');
  const q=id(sequence++);(tables.cicapos_casequery||=[]).push({id:q,cicapos_casequeryid:q,cicapos_name:'QUESTION-A',cicapos_question:'Public synthetic question',cicapos_fundingapplicationid:{id:FA},cicapos_status:{label:'Open'}});
  assert.equal(adapter.xrmRead('cicapos_casequery',q).cicapos_answer,undefined,'native question input projection excludes answer');
  assert.doesNotMatch(await render(messages,A,{},caseGate),/data-native-form/,'default creation gate blocks standalone native entry');
  const legacyFunding='web-pages/funding-application/content-pages/Funding-Application.en-US.webpage.copy.html';
  assert.doesNotMatch(await render(legacyFunding,A,{id:FA,tab:'qa'},caseGate),/data-native-form/,'default creation gate blocks bound native entry');
  assert.equal(adapter.xrmRead('cicapos_casequery',q).cicapos_fundingapplicationid.id,FA);
  assert.match(await render(messages,A,{id:q},caseGate),/Public synthetic question/);
  assert.doesNotMatch(await render(messages,B,{id:q},caseGate),/Public synthetic question/);
  assert.doesNotMatch(await render(messages,A,{id:q,qid:id(999)},caseGate),/data-native-form/,'mismatched qid never opens edit form');
  assert.doesNotMatch(await render(messages,A,{id:q,qid:q},caseGate),/data-native-form/,'ordinary question does not expose applicant answer form');
  assert.throws(()=>adapter.submit('a5100001-e2e1-4111-8111-6045bd5911f2',{cicapos_answer:'Applicant overwrites CIC'},A,{qid:q}),/permission denied/,'native Answer deep link also requires Write');
  adapter.cicAnswer(q,'Saved single answer');
  assert.equal(adapter.xrmRead('cicapos_casequery',q).cicapos_answer,'Saved single answer');
  assert.match(await render(messages,A,{id:q},caseGate),/Saved single answer/);
  const fundingAnswer=await render(legacyFunding,A,{id:FA,tab:'qa'},caseGate);
  assert.match(fundingAnswer,/CIC answer:/);assert.doesNotMatch(fundingAnswer,/Your answer:|>Answer<|Queries from CIC/);
  assert.throws(()=>adapter.submit('a5100001-e2e1-4111-8111-6045bd5911f2',{cicapos_answer:'Wrong company'},B,{qid:q}),/denied/);
  const count=tables.cicapos_casequery.length;adapter.cicAnswer(q,'Repeated scalar answer');assert.equal(tables.cicapos_casequery.length,count);
  const createDR='web-pages/disbursement-request/content-pages/Disbursement-Request.en-US.webpage.copy.html',readDR='web-pages/disbursement-status/content-pages/Disbursement-Status.en-US.webpage.copy.html';
  assert.match(await render(createDR,A,{id:FA},caseGate),/data-native-form/);
  assert.doesNotMatch(await render(createDR,A,{id:FB},caseGate),/data-native-form/);
  assert.doesNotMatch(await render(createDR,A,{id:FA},{'CICAPOS/NativeCaseAccessReady':'true'}),/data-native-form/,'disabled route prerequisites block native create');
  const d=adapter.submit('a5100001-e2e1-4111-8111-6045bd591014',{cicapos_name:'DR-A',cicapos_claimedamount:123},A,{id:FA});
  const db=adapter.submit('a5100001-e2e1-4111-8111-6045bd591014',{cicapos_claimedamount:1},B,{id:FB});
  for(const [key,parent] of [[id(401),{cicapos_disbursementrequestid:{id:d}}],[id(402),{cicapos_disbursementrequestid:{id:db}}],[id(403),{}],[id(404),{cicapos_palapplicationid:{id:id(900)}}]]){
    const record={id:key,cicapos_casequeryid:key,cicapos_name:'AMBIGUOUS-'+key,cicapos_question:'Must not display',cicapos_fundingapplicationid:{id:FA},...parent};
    if(key===id(403))delete record.cicapos_fundingapplicationid;
    tables.cicapos_casequery.push(record);
    assert.doesNotMatch(await render(messages,A,{id:key},caseGate),/Must not display/,'dual/missing/cross-account parent is unavailable');
    assert.doesNotMatch(await render(legacyFunding,A,{id:FA,tab:'qa'},caseGate),/Must not display/);
  }
  assert.equal(adapter.xrmRead('cicapos_disbursementrequest',d).cicapos_fundingapplicationid.id,FA);
  assert.ok((await render(readDR,A,{id:d},caseGate)).includes('data-disbursement-id="'+d+'"'));
  assert.ok(!(await render(readDR,B,{id:d},caseGate)).includes('data-disbursement-id="'+d+'"'));
  assert.throws(()=>adapter.submit('a5100001-e2e1-4111-8111-6045bd591014',{},A,{id:FB}),/denied/);
  const payment=id(30);tables.cicapos_payment=[{id:payment,cicapos_name:'PAY-COMPILED',cicapos_status:{label:'Compiled'},cicapos_amount:0,cicapos_disbursementrequestid:{id:d},cicapos_accountnumber:'NEVER-PUBLIC-BANK',cicapos_paidon:null}];
  const finance=await render(readDR,A,{id:d},{...caseGate,'CICAPOS/PublicPaymentReadReady':'true'});
  assert.match(finance,/Recorded status: Compiled/);assert.match(finance,/Amount: 0/);assert.doesNotMatch(finance,/NEVER-PUBLIC-BANK/);
  assert.ok(calls.filter(c=>c.table==='cicapos_payment').every(c=>!c.fields.some(f=>/bank|accountnumber|accountname/.test(f))));
  assert.ok(!calls.some(c=>c.table==='cicapos_inspection'),'unconfirmed public inspection data is not fetched');
  const beforeMy=calls.length;const my='web-pages/my-applications/content-pages/My-Applications.en-US.webpage.copy.html';
  tables.cicapos_fundingapplication.find(r=>r.id===FA).cicapos_status={label:'Pending information'};
  const myPage=await render(my,A,{},caseGate);
  assert.ok(!calls.slice(beforeMy).some(c=>c.table==='cicapos_payment'),'closed payment flag performs zero My Applications payment FetchXML');
  assert.ok(!calls.slice(beforeMy).some(c=>c.table==='cicapos_casequery'),'ordinary questions are not loaded for applicant-action aggregates');
  assert.doesNotMatch(myPage,/Answer CIC|Reply on the application/);
  const pendingFunding=await render(legacyFunding,A,{id:FA,tab:'qa'},caseGate);
  assert.doesNotMatch(pendingFunding,/Answer the queries|reply by|Email replies are not accepted/);
  const pal=adapter.submit('a5100001-e2e1-4111-8111-6045bd591015',{cicapos_name:'PAL-A',cicapos_productname:'Supplier item'},A);
  assert.equal(adapter.xrmRead('cicapos_palapplication',pal).cicapos_applicantid.id,A.parentcustomerid.id);
  const palPage='web-pages/pre-approved-list-application/content-pages/Pre-approved-List-Application.en-US.webpage.copy.html';
  assert.match(await render(palPage,A,{id:pal},caseGate),/Supplier item/);assert.doesNotMatch(await render(palPage,B,{id:pal},caseGate),/Supplier item/);
  // The same raw Dataverse-shaped object is patched by the bounded Apps
  // transport contract and independently projected by production portal Liquid.
  const palParent=tables.cicapos_palapplication.find(r=>r.id===pal),palB=id(801),palUnknown=id(802);
  tables.cicapos_palapplication.push({id:palB,cicapos_palapplicationid:palB,cicapos_applicantid:{id:B.parentcustomerid.id}},{id:palUnknown,cicapos_palapplicationid:palUnknown});
  const pq=id(800),raw={id:pq,cicapos_casequeryid:pq,cicapos_name:'PAL-SINGLE-QUERY',cicapos_question:'PAL public question',cicapos_answer:null,cicapos_status:542400000,'@odata.etag':'W/"1"',_cicapos_palapplicationid_value:pal,_cicapos_fundingapplicationid_value:null,_cicapos_disbursementrequestid_value:null,cicapos_internalnote:'NEVER-PUBLIC-PAL-NOTE',cicapos_attachment:'NEVER-PUBLIC-PAL-ATTACHMENT'};
  tables.cicapos_casequery.push(raw);
  const palGrant=permissions.find(p=>p.adx_parentrelationship==='cicapos_query_pal');assert.equal(palGrant.adx_read,true);assert.equal(palGrant.adx_create,false);assert.equal(palGrant.adx_write,false);assert.equal(palGrant.adx_scope,756150003);
  assert.match(await render(messages,A,{id:pq},caseGate),/PAL public question/);
  const caller={id:id(700),name:'Synthetic Case Handler',roles:['CIC APOS Case Handler']};
  const original=structuredClone(raw);
  for(const roles of [[],['Applicant'],['CIC APOS Case Handler extra']])assert.throws(()=>answerPalContract(raw,palParent,{...caller,roles},'denied',raw['@odata.etag']),/Case Handler/);
  assert.throws(()=>answerPalContract(raw,palParent,caller,'stale','W/"0"'),/current Open/);assert.deepEqual(raw,original);
  const requests=answerPalContract(raw,palParent,caller,'PAL exact saved CIC answer',raw['@odata.etag']);
  assert.deepEqual(requests.map(r=>r.method),['GET','GET','PATCH','GET']);assert.equal(requests[2].headers['If-Match'],'W/"1"');assert.deepEqual(Object.keys(requests[2].body).sort(),['cicapos_answer','cicapos_status']);
  assert.equal(raw.cicapos_status,542400001);assert.equal(raw._cicapos_palapplicationid_value,pal);assert.equal(raw._modifiedby_value,caller.id);
  const beforePalRead=calls.length,page=await render(messages,A,{id:pq},caseGate);
  assert.match(page,new RegExp('data-query-id="'+pq+'"'));assert.match(page,/PAL exact saved CIC answer/);assert.match(page,/Status: Answered/);assert.doesNotMatch(page,/NEVER-PUBLIC-PAL|data-native-form/);
  assert.ok(calls.slice(beforePalRead).some(c=>c.filter.condition.some(x=>x.attribute==='cicapos_palapplicationid'&&x.operator==='not-null')),'real Liquid executes PAL-only FetchXML');
  assert.match(await render(messages,A,{id:pq},caseGate),/PAL exact saved CIC answer/,'refresh reads same persisted raw row');
  assert.match(await render(messages,{...A,roles:['Authenticated Users']},{id:pq},caseGate),/PAL exact saved CIC answer/,'existing authenticated role also follows PAL Parent/Account grants');
  assert.doesNotMatch(await render(messages,A,{id:id(9999)},caseGate),/PAL exact saved CIC answer/,'wrong Query GUID cannot return the stored answer');
  assert.match(await render(messages,A,{},caseGate),/PAL-SINGLE-QUERY/,'list includes the same saved question');
  assert.equal(raw.cicapos_status,542400001,'Liquid label projection never rewrites raw status');
  assert.throws(()=>answerPalContract(raw,palParent,caller,'duplicate',raw['@odata.etag']),/current Open/);
  for(const user of [B,null,N,{...A,id:null},{...A,parentcustomerid:{logical_name:'account'}},{...A,roles:[]},{...A,roles:['Administrators']},{...A,parentcustomerid:{id:A.parentcustomerid.id,logical_name:'contact'}}])assert.doesNotMatch(await render(messages,user,{id:pq},caseGate),/PAL exact saved CIC answer/,'PAL identity/account/role isolation');
  const closedCalls=calls.length;assert.doesNotMatch(await render(messages,A,{id:pq},{}),/PAL exact saved CIC answer/);assert.equal(calls.length,closedCalls,'closed case gate executes no FetchXML');
  for(const parent of [null,palB,palUnknown]){raw._cicapos_palapplicationid_value=parent;assert.doesNotMatch(await render(messages,A,{id:pq},caseGate),/PAL exact saved CIC answer/);}raw._cicapos_palapplicationid_value=pal;
  for(const key of ['_cicapos_fundingapplicationid_value','_cicapos_disbursementrequestid_value']){raw[key]=key.includes('funding')?FA:d;assert.doesNotMatch(await render(messages,A,{id:pq},caseGate),/PAL exact saved CIC answer/,'PAL dual parent denied');raw[key]=null;}
  const snapshot=structuredClone(raw);fail=true;await assert.rejects(render(messages,A,{id:pq},caseGate),/failure/);fail=false;assert.deepEqual(raw,snapshot,'read failure has no write side effects');
  console.log('PASS PAL Messages: production Liquid/FetchXML reads the same raw Query patched by explicit Apps PAL single-answer transport contract; same GUID/Answered/answer, refresh/list, parent-role/account isolation, closed gate, multi-parent, read failure and private-field exclusion (not actual Apps handler or live cloud)');
  fail=true;await assert.rejects(render(messages,A,{id:q},caseGate),/failure/);assert.throws(()=>adapter.submit('a5100001-e2e1-4111-8111-6045bd591014',{},A,{id:FA}),/failure/);fail=false;
  // The actual Power Apps Xrm paging reader independently retrieves the rows
  // created above through its WebApi adapter, rather than comparing fixture IDs.
  const wr=fs.readFileSync('solution/CICAPOS/src/WebResources/cicapos_d365ops.html','utf8'),declarations=new Map();
  for(const [,script] of wr.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))for(const n of acorn.parse(script,{ecmaVersion:'latest'}).body){if(n.type==='FunctionDeclaration')declarations.set(n.id.name,script.slice(n.start,n.end));if(n.type==='VariableDeclaration')for(const d of n.declarations)if(d.id.name&&d.init)declarations.set(d.id.name,n.kind+' '+script.slice(d.start,d.end)+';');}
  const cic=vm.createContext({console,dvBindXrm:()=>({WebApi:{retrieveMultipleRecords:async(table,query)=>{const wanted=query.match(/\$filter=\w+ eq ([\w-]+)/)?.[1];return {entities:structuredClone((tables[table]||[]).filter(r=>r.id===wanted))};}}})});
  vm.runInContext(['DV_KEY_ENTITY','dvPage','dvRetrieve','dvRetrieveAll','dvRetrieveKey'].map(n=>declarations.get(n)).join('\n'),cic);
  for(const [key,table,guid] of [['cos','cicapos_companyregistration',created],['tickets','cicapos_casequery',q],['drs','cicapos_disbursementrequest',d],['palApps','cicapos_palapplication',pal]]){
    const result=await cic.dvRetrieveKey(key,'?$filter='+table+'id eq '+guid);
    assert.equal(result.entities.length,1);assert.equal(result.entities[0].id,guid);
    if(key==='tickets')assert.equal(result.entities[0].cicapos_answer,'Repeated scalar answer');
    if(key==='drs')assert.equal(result.entities[0].cicapos_fundingapplicationid.id,FA);
  }
  console.log('PASS native Q&A/DR/PAL: actual Liquid projections and native metadata adapters, independent same-GUID Xrm reads, A/B isolation, qid match, scalar repeats, header-only semantics, Compiled not Paid and no bank/inspection private projection');
})().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={adapter,render,tables,A,B,N,id,forms};
