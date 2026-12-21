// Isolated transport contract, not an imported Apps handler or live-role acceptance.
// Mirrors reviewed Apps d76241b7d691199cd9d44d6371363e6138cdcc1e4dff449cf81573d8f0f0d689:
// opsAnswerQuery (WR SHA d5dbdc50edcd9f0fff45b80f45ab2a22e5e68cdec204b25f8607508e121e662e).
const assert=require('node:assert/strict');
const parents=['_cicapos_palapplicationid_value','_cicapos_fundingapplicationid_value','_cicapos_disbursementrequestid_value'];
const guid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function answerPalContract(raw,pal,caller,answer,etag,beforePatch=()=>{}){
  const calls=[];
  assert.ok(caller&&guid.test(caller.id)&&caller.name&&caller.roles.includes('CIC APOS Case Handler'),'verified Case Handler required');
  assert.ok(parents.every(k=>Object.hasOwn(raw,k))&&guid.test(raw[parents[0]])&&raw[parents[1]]===null&&raw[parents[2]]===null,'known PAL-only parent required');
  const key=raw.cicapos_casequeryid,parent=raw[parents[0]],parentValues=parents.map(k=>raw[k]);
  assert.ok(guid.test(key)&&/^W\/"\d+"$/.test(etag),'GUID and row version required');
  answer=String(answer||'').trim();assert.ok(answer&&answer.length<=4000,'single nonempty answer up to 4000 required');
  calls.push({method:'GET',entity:'cicapos_casequery',id:key});
  assert.ok(raw['@odata.etag']===etag&&raw.cicapos_status===542400000&&Object.hasOwn(raw,'cicapos_answer')&&!raw.cicapos_answer,'current Open empty-answer row required');
  calls.push({method:'GET',entity:'cicapos_palapplication',id:parent});assert.equal(pal.cicapos_palapplicationid,parent,'readable exact parent required');
  const request={method:'PATCH',url:'/api/data/v9.2/cicapos_casequeries('+key+')',credentials:'same-origin',headers:{'Content-Type':'application/json','OData-Version':'4.0','OData-MaxVersion':'4.0','If-Match':etag},body:{cicapos_answer:answer,cicapos_status:542400001}};
  beforePatch(raw);calls.push(request);assert.equal(request.headers['If-Match'],raw['@odata.etag'],'412 stale row version');
  Object.assign(raw,request.body,{'@odata.etag':'W/"'+(Number(etag.match(/\d+/)[0])+1)+'"',_modifiedby_value:caller.id});
  calls.push({method:'GET',entity:'cicapos_casequery',id:key});
  assert.equal(raw.cicapos_casequeryid,key);assert.deepEqual(parents.map(k=>raw[k]),parentValues);assert.equal(raw.cicapos_answer,answer);assert.equal(raw.cicapos_status,542400001);assert.equal(raw._modifiedby_value,caller.id);assert.notEqual(raw['@odata.etag'],etag);
  return calls;
}
module.exports={answerPalContract};
