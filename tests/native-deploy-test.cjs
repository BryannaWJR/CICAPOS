// Synthetic model 2 exports only. No PAC, authentication or SDK client.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const YAML=require('../.local/deploy-tools/node_modules/yaml'),I=require('../scripts/native-identity.cjs'),P=require('../scripts/native-plan.cjs');
const prefix='portal/cic-portal-app---site-9m48j/';
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function stamp(m){
  const manifest={};for(const rec of I.index(m).byTypeId.values()){
    const table=rec.type==='annotation'?'annotation':I.schema(rec.path).key.slice(0,-2);
    (manifest[table]??=[]).push({RecordId:rec.id,DisplayName:'synthetic',CheckSum:'a'.repeat(64),IsDeleted:false});
  }
  m.set('.portalconfig/org1f690222.crm5.dynamics.com-manifest.yml',Buffer.from(YAML.stringify(manifest)));return m;
}
function fixture(){
  const m=new Map();const put=(p,o)=>m.set(p,Buffer.from(YAML.stringify(o)));
  put('website.yml',{adx_websiteid:I.SITE,adx_defaultlanguage:I.LANG});
  put('websitelanguage.yml',[{adx_websitelanguageid:I.LANG}]);
  put('publishingstate.yml',[{adx_publishingstateid:id(1)}]);
  put('page-templates/main.pagetemplate.yml',{adx_pagetemplateid:id(2)});
  put('web-pages/home/Home.webpage.yml',{adx_webpageid:id(3),adx_isroot:true,adx_partialurl:'/',adx_pagetemplateid:id(2),adx_publishingstateid:id(1)});
  put('sitesetting.yml',[{adx_sitesettingid:id(4),adx_name:'Test/Closed',adx_value:'false'}]);
  for(let n=10;n<16;n++)put(`table-permissions/p${n}.tablepermission.yml`,{adx_entitypermissionid:id(n),adx_entitylogicalname:'synthetic',adx_scope:756150001,adx_read:false,adx_entitypermission_webrole:[id(9)]});
  m.set('.portalconfig/manifest.yml',Buffer.from('{}\n'));m.set('.portalconfig/org1f690222.crm5.dynamics.com-manifest.yml',Buffer.from('adx_webpage: []\n'));
  return stamp(m);
}
const encoded=m=>Object.fromEntries([...m].map(([p,b])=>[prefix+p,b.toString('base64')]));
function request(base,candidate,paths){return {baseline:encoded(base),candidate:encoded(candidate),plan:{domains:['native'],rows:paths.map(p=>({path:prefix+p,domain:'native'}))}};}
const base=fixture(),candidate=new Map(base),paths=[];
{
 const before=fixture(),next=new Map(before),live=new Map(before);
 const names=['Webapi/cicapos_companyregistration/enabled','Webapi/cicapos_companyregistration/fields'];
 const old=['a5100001-e2e1-4111-8111-6045bd5911d1','a5100001-e2e1-4111-8111-6045bd5911d2'];
 const actual=['fae99870-b1ef-f111-84e9-6045bd5918b8','fee99870-b1ef-f111-84e9-6045bd5918b8'];
 const settings=I.parse(before.get('sitesetting.yml')).concat(names.map((name,i)=>({adx_sitesettingid:old[i],adx_name:name,adx_value:i?'old-fields':'true'})));
 before.set('sitesetting.yml',Buffer.from(YAML.stringify(settings)));
 const corrected=settings.map(r=>({...r,adx_sitesettingid:actual[old.indexOf(r.adx_sitesettingid)]||r.adx_sitesettingid}));
 live.set('sitesetting.yml',Buffer.from(YAML.stringify(corrected)));
 next.set('sitesetting.yml',Buffer.from(YAML.stringify(corrected.map(r=>({...r,adx_value:r.adx_name===names[1]?'new-fields':r.adx_value})))));
 const req=request(before,next,['sitesetting.yml']);
 const planned=P.plan(req,stamp(live));assert.equal(I.parse(planned.files.get('sitesetting.yml')).find(r=>r.adx_name===names[1]).adx_value,'new-fields');
 const reordered=new Map(planned.files);reordered.set('sitesetting.yml',Buffer.from(YAML.stringify(I.parse(planned.files.get('sitesetting.yml')).reverse())));
 assert.equal(P.verify(planned.files,reordered).verified,true,'site-setting list order is not component identity');
 const changedValue=new Map(reordered);const altered=I.parse(changedValue.get('sitesetting.yml'));altered[0].adx_value='unexpected';changedValue.set('sitesetting.yml',Buffer.from(YAML.stringify(altered)));
 assert.throws(()=>P.verify(planned.files,changedValue),/PAC_TREE_READBACK_MISMATCH/,'readback must still compare every field');
 const wrong=new Map(live);wrong.set('sitesetting.yml',Buffer.from(YAML.stringify(corrected.map(r=>({...r,adx_name:r.adx_sitesettingid===actual[1]?'Another/setting':r.adx_name})))));
 assert.throws(()=>P.plan(req,stamp(wrong)),/REGISTRATION_SETTING_LIVE_ID_MISMATCH/);
 const conflict=new Map(live);conflict.set('sitesetting.yml',Buffer.from(YAML.stringify(corrected.map(r=>({...r,adx_value:r.adx_name===names[1]?'unreviewed-fields':r.adx_value})))));
 assert.throws(()=>P.plan(req,stamp(conflict)),/NATIVE_FIELD_CONFLICT/);
 const duplicate=new Map(live);duplicate.set('sitesetting.yml',Buffer.from(YAML.stringify([...corrected,{adx_sitesettingid:id(90),adx_name:names[1],adx_value:'old-fields'}])));
 assert.throws(()=>P.plan(req,stamp(duplicate)),/REGISTRATION_SETTING_LIVE_ID_MISMATCH/);
}
for(let n=10;n<16;n++){
  const p=`table-permissions/p${n}.tablepermission.yml`,row=I.parse(candidate.get(p));row.adx_read=true;candidate.set(p,Buffer.from(YAML.stringify(row)));paths.push(p);
}
const live=new Map(base);for(let n=10;n<16;n++){
  const p=`table-permissions/p${n}.tablepermission.yml`;live.set(`table-permissions/renamed-${n}.tablepermission.yml`,live.get(p));live.delete(p);
}
const result=P.plan(request(base,candidate,paths),live);
assert.equal(result.rows.length,6);assert(result.rows.every(r=>r.changed&&r.live_path.includes('renamed-')));
assert.equal(P.plan(request(base,candidate,paths),result.files).rows.filter(r=>r.changed).length,0);
for(let n=10;n<16;n++){
  const poisoned=new Map(live);poisoned.set(`table-permissions/p${n}.tablepermission.yml`,Buffer.from(YAML.stringify({adx_entitypermissionid:id(100+n)})));
  stamp(poisoned);
  assert.throws(()=>P.plan(request(base,candidate,paths),poisoned),/PATH_OCCUPIED/);
}
const duplicate=new Map(live);duplicate.set('table-permissions/duplicate.tablepermission.yml',base.get(paths[0]));
assert.throws(()=>P.plan(request(base,candidate,paths),duplicate),/DUPLICATE_TYPED/);
const drift=new Map(live),p='table-permissions/renamed-10.tablepermission.yml',row=I.parse(drift.get(p));row.adx_entitylogicalname='other';drift.set(p,Buffer.from(YAML.stringify(row)));
assert.throws(()=>P.plan(request(base,candidate,paths),drift),/ENTITY_DRIFT/);
const unknown=new Map(candidate);unknown.set('mystery.yml',Buffer.from('{}'));
assert.throws(()=>P.plan(request(base,unknown,['mystery.yml']),live),/UNKNOWN_COMPONENT_SCHEMA/);
assert.deepEqual(P.verify(result.files,new Map(result.files)),{verified:true,files:result.files.size-2});
const withPage=new Map(base),rootPath='web-pages/synthetic/Synthetic.webpage.yml',copyPath='web-pages/synthetic/content-pages/Synthetic.en-US.webpage.copy.html',localized=copyPath.replace(/\.copy\.html$/,'.yml');
withPage.set(rootPath,Buffer.from(YAML.stringify({adx_webpageid:id(20),adx_isroot:true,adx_partialurl:'synthetic',adx_parentpageid:id(3),adx_pagetemplateid:id(2),adx_publishingstateid:id(1),adx_name:'Synthetic'})));
withPage.set(localized,Buffer.from(YAML.stringify({adx_webpageid:id(21),adx_isroot:false,adx_partialurl:'synthetic',adx_rootwebpageid:id(20),adx_webpagelanguageid:I.LANG,adx_pagetemplateid:id(2),adx_publishingstateid:id(1),adx_name:'Synthetic'})));
withPage.set(copyPath,Buffer.from('<p>synthetic</p>'));
const page=P.plan(request(base,withPage,[rootPath,localized,copyPath]),base);
assert.equal(page.rows.filter(r=>r.changed).length,3);
assert.equal(P.plan(request(base,withPage,[rootPath,localized,copyPath]),stamp(new Map(page.files))).rows.filter(r=>r.changed).length,0);
const brokenManifest=new Map(base);brokenManifest.set('.portalconfig/org1f690222.crm5.dynamics.com-manifest.yml',Buffer.from('{}'));
assert.throws(()=>P.plan(request(base,candidate,paths),brokenManifest),/TRACKING_MANIFEST_EMPTY/);
const changedGuid=new Map(base),snippet='content-snippets/synthetic/Synthetic.en-US.contentsnippet.yml';
changedGuid.set(snippet,Buffer.from(YAML.stringify({adx_contentsnippetid:id(61),adx_name:'Synthetic'})));
const guidLive=stamp(new Map(changedGuid)),replacement=new Map(changedGuid);
replacement.set(snippet,Buffer.from(YAML.stringify({adx_contentsnippetid:id(62),adx_name:'Synthetic'})));
assert.throws(()=>P.plan(request(changedGuid,replacement,[snippet]),guidLive),/EXISTING_COMPONENT_GUID_REPLACEMENT/);
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'native-snapshot-'));
try{
  const target=path.join(folder,'site');const frozen=new Map(result.files);P.stageSnapshot(frozen,target,I);
  for(const [p,b]of frozen)assert(fs.readFileSync(path.join(target,p)).equals(b));
  fs.writeFileSync(path.join(target,'late.txt'),'tamper');assert.throws(()=>P.verify(frozen,I.tree(target)),/TREE_READBACK/);
}finally{fs.rmSync(folder,{recursive:true,force:true});}
console.log('PASS synthetic native: six GUID renames, six occupied-path refusals, duplicates, entity drift, unknown schema, manifests, immutable full staging, idempotence and full-tree readback');
