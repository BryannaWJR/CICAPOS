// Three-way PAC model 2 planning. No authentication or cloud writes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const YAML=require('../.local/deploy-tools/node_modules/yaml');
const M=Symbol('missing'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const eq=(a,b)=>a===M||b===M?a===b:JSON.stringify(a)===JSON.stringify(b);
const clone=x=>x===M?M:structuredClone(x),obj=x=>x!==M&&x!==null&&typeof x==='object'&&!Array.isArray(x);
const field=(o,k)=>Object.hasOwn(o,k)?o[k]:M;
function merge(b,c,l,p,changes,conflicts){
  if(eq(b,c))return clone(l);
  if(eq(l,c)){changes.push({field:p,state:'already-candidate'});return clone(l);}
  if(obj(b)&&obj(c)&&obj(l)){
    const out=clone(l);
    for(const k of new Set([...Object.keys(b),...Object.keys(c)])){
      const next=merge(field(b,k),field(c,k),field(l,k),p+'/'+k,changes,conflicts);
      if(next===M)delete out[k];else out[k]=next;
    }return out;
  }
  if(eq(l,b)){changes.push({field:p,state:'apply-reviewed-change'});return clone(c);}
  conflicts.push({field:p,reason:'live differs from both baseline and candidate'});return clone(l);
}
function mergeYaml(b,c,l,changes,conflicts,key='adx_sitesettingid'){
  if(Array.isArray(b)&&Array.isArray(c)&&Array.isArray(l)){
    // Only the candidate's site-setting list changes. Stable row identity, never list position.
    const index=a=>{const m=new Map();for(const r of a){assert(r&&typeof r[key]==='string','missing setting ID');assert(!m.has(r[key]),'duplicate setting ID');m.set(r[key],r);}return m;};
    const bm=index(b),cm=index(c),lm=index(l),out=clone(l);
    for(const [id,row] of cm){
      const before=bm.get(id)??M;if(eq(before,row))continue;
      const sameName=key==='adx_sitesettingid'?l.filter(r=>r.adx_name===row.adx_name):[];
      if(sameName.some(r=>r[key]!==id)||sameName.length>1){conflicts.push({field:id,reason:'live setting name maps to another/duplicate identity'});continue;}
      const live=lm.get(id)??M,next=merge(before,row,live,id,changes,conflicts);
      if(next!==M){const at=out.findIndex(r=>r[key]===id);if(at<0)out.push(next);else out[at]=next;}
    }
    for(const id of bm.keys())assert(cm.has(id),'candidate setting deletion unsupported');
    return out;
  }
  assert(obj(b)&&obj(c)&&obj(l),'unsupported YAML object shape');
  // Component file identity must stay exact even if live has other metadata.
  const identities=Object.keys(c).filter(k=>/^adx_(entityformid|entitypermissionid|webpageid)$/.test(k));
  for(const id of identities)assert(c[id]===b[id]&&c[id]===l[id],'component identity mismatch: '+id);
  return merge(b,c,l,'',changes,conflicts);
}
function selftest(){
  let ch=[],co=[];assert.deepEqual(merge({a:1,z:1},{a:2,z:1},{a:1,z:9,extra:7},'',ch,co),{a:2,z:9,extra:7});assert.equal(co.length,0);
  ch=[];co=[];merge({a:1},{a:2},{a:3},'',ch,co);assert.equal(co.length,1);
  ch=[];co=[];const b=[{adx_sitesettingid:'old',adx_name:'keep',adx_value:1}],c=[...b,{adx_sitesettingid:'new',adx_name:'gate',adx_value:'false'}],l=[{...b[0],adx_value:42},{adx_sitesettingid:'live-only',adx_name:'live-only',adx_value:'keep'}];
  const out=mergeYaml(b,c,l,ch,co);assert.equal(out[0].adx_value,42);assert.equal(out[1].adx_value,'keep');assert.equal(out[2].adx_value,'false');assert.equal(co.length,0);
  co=[];mergeYaml(b,c,[...l,{adx_sitesettingid:'different-id',adx_name:'gate',adx_value:'false'}],[],co);assert.equal(co.length,1);
  co=[];mergeYaml(b,c,[...l,c[1]],[],co);assert.equal(co.length,0);
  co=[];mergeYaml(b,c,[...l,{...c[1],adx_value:'true'}],[],co);assert.equal(co.length,1);
  console.log('PASS: unrelated fields/settings retained; same-field drift and setting identity/name collision refused; already-candidate idempotent; gates cannot be overwritten');
}
function permissionPath(rel,before,candidate,index,files,I){
  const b=I.parse(before),c=I.parse(candidate),id=c.adx_entitypermissionid;
  I.check(obj(b)&&obj(c)&&typeof id==='string'&&id===b.adx_entitypermissionid,'TABLE_PERMISSION_BASE_ID_MISMATCH');
  const target=index.byTypeId.get('tablepermission:'+id.toLowerCase());
  if(files.has(rel)){
    const atPath=index.byPath.get(rel);
    I.check(atPath?.length===1&&atPath[0].type==='tablepermission'&&atPath[0].id===id.toLowerCase(),'TABLE_PERMISSION_PATH_OCCUPIED');
  }
  I.check(target&&target.path.startsWith('table-permissions/')&&target.path.endsWith('.tablepermission.yml'),'TABLE_PERMISSION_GUID_MISSING');
  for(const key of ['adx_entitylogicalname','adx_entityname'])I.check(b[key]===c[key]&&target.row[key]===c[key],'TABLE_PERMISSION_ENTITY_DRIFT');
  for(const key of ['adx_scope','adx_parententitypermission','adx_parentrelationship','adx_contactrelationship','adx_accountrelationship','adx_entitypermission_webrole']){
    const canonical=v=>key==='adx_entitypermission_webrole'&&Array.isArray(v)?[...v].sort():v;
    const v=canonical(field(target.row,key));I.check(eq(v,canonical(field(b,key)))||eq(v,canonical(field(c,key))),'TABLE_PERMISSION_RELATION_OR_ROLE_DRIFT');
  }
  return target.path;
}
function stageSnapshot(proposed,staged,I){
  I.check(!fs.existsSync(staged),'STAGING_ALREADY_EXISTS');fs.mkdirSync(staged,{mode:0o700});
  for(const [rel,bytes] of proposed){const dest=path.join(staged,rel);fs.mkdirSync(path.dirname(dest),{recursive:true,mode:0o700});fs.writeFileSync(dest,bytes,{flag:'wx',mode:0o600});}
  const actual=I.tree(staged);I.check(actual.size===proposed.size,'STAGED_PATH_SET_MISMATCH');
  for(const [rel,bytes] of proposed)I.check(actual.has(rel)&&sha(actual.get(rel))===sha(bytes),'STAGED_BYTES_MISMATCH');
  return {completePathAndHashMatch:true,files:actual.size,proposedTreeSha256:I.treeSha(proposed),stagedTreeSha256:I.treeSha(actual)};
}
const I=require('./native-identity.cjs');
const prefix='portal/cic-portal-app---site-9m48j/';
const decode=o=>new Map(Object.entries(o).filter(([p])=>p.startsWith(prefix)).map(([p,b])=>[p.slice(prefix.length),Buffer.from(b,'base64')]));
function manifests(files){
  for(const p of ['.portalconfig/manifest.yml','.portalconfig/org1f690222.crm5.dynamics.com-manifest.yml']){
    I.check(files.has(p),'PAC_MANIFEST_MISSING');I.parse(files.get(p));
  }
  const tracking=I.parse(files.get('.portalconfig/org1f690222.crm5.dynamics.com-manifest.yml'));
  I.check(obj(tracking)&&Object.keys(tracking).length>0,'PAC_TRACKING_MANIFEST_EMPTY');
  const rows=new Map();
  for(const [table,records] of Object.entries(tracking)){
    I.check(Array.isArray(records),'PAC_TRACKING_SCHEMA_INVALID');const ids=new Set();
    for(const row of records){
      I.check(typeof row.RecordId==='string'&&/^[0-9a-f-]{36}$/i.test(row.RecordId)&&typeof row.CheckSum==='string'&&/^[0-9a-f]{64}$/i.test(row.CheckSum)&&row.IsDeleted===false,'PAC_TRACKING_ROW_INVALID');
      const id=row.RecordId.toLowerCase();
      // PAC association rows repeat linked role IDs across distinct owners.
      I.check(!ids.has(id)||['adx_entitypermission_webrole','adx_webpageaccesscontrolrule_webrole','adx_websiteaccess_webrole'].includes(table),'PAC_TRACKING_DUPLICATE_ID');ids.add(id);
    }rows.set(table,ids);
  }
  for(const rec of I.index(files).byTypeId.values()){
    const table=rec.type==='annotation'?'annotation':I.schema(rec.path).key.slice(0,-2);
    I.check(rows.get(table)?.has(rec.id),'PAC_TRACKING_COMPONENT_MISSING');
  }
}
// Two registration settings were recreated in this existing site before native
// release history began. Accept only this explicit source-ID correction; never
// infer a replacement from a matching name, and retain normal value merging.
function reconcileRegistrationSettingIds(baseline,candidate,liveFiles){
  const file='sitesetting.yml';if(!baseline.has(file)||!candidate.has(file)||!liveFiles.has(file))return;
  const before=I.parse(baseline.get(file)),next=I.parse(candidate.get(file)),live=I.parse(liveFiles.get(file));
  const aliases=[
    ['Webapi/cicapos_companyregistration/enabled','a5100001-e2e1-4111-8111-6045bd5911d1','fae99870-b1ef-f111-84e9-6045bd5918b8'],
    ['Webapi/cicapos_companyregistration/fields','a5100001-e2e1-4111-8111-6045bd5911d2','fee99870-b1ef-f111-84e9-6045bd5918b8']
  ];
  let changed=false;
  for(const [name,oldId,id] of aliases){
    const row=before.find(r=>r.adx_sitesettingid===oldId);
    if(!row||!next.some(r=>r.adx_sitesettingid===id))continue;
    I.check(row.adx_name===name&&next.filter(r=>r.adx_name===name).length===1&&next.find(r=>r.adx_sitesettingid===id)?.adx_name===name,'REGISTRATION_SETTING_SOURCE_ID_MISMATCH');
    I.check(!live.some(r=>r.adx_sitesettingid===oldId)&&live.filter(r=>r.adx_name===name).length===1&&live.find(r=>r.adx_sitesettingid===id)?.adx_name===name,'REGISTRATION_SETTING_LIVE_ID_MISMATCH');
    row.adx_sitesettingid=id;changed=true;
  }
  if(changed)baseline.set(file,Buffer.from(YAML.stringify(before)));
}
function plan(request,liveFiles){
  manifests(liveFiles);
  const baseline=decode(request.baseline),candidate=decode(request.candidate);
  reconcileRegistrationSettingIds(baseline,candidate,liveFiles);
  const changed=new Set(request.plan.rows.filter(r=>r.domain==='native').map(r=>r.path.slice(prefix.length)));
  const identities=files=>new Map([...files].filter(([p,b])=>{
    if(!p.endsWith('.yml')||p.startsWith('.portalconfig/'))return false;
    const spec=I.schema(p),parsed=I.parse(b),rows=Array.isArray(parsed)?parsed:[parsed];
    const valid=rows.every(row=>typeof row?.[spec.key]==='string');
    I.check(valid||!changed.has(p),'CHANGED_COMPONENT_WITHOUT_TYPED_ID');return valid;
  }));
  const expected=I.index(identities(candidate)),live=I.index(liveFiles),baseIndex=I.index(identities(baseline));
  if(request.plan.domains.includes('flow'))I.copyIdentity('web-pages/flow/content-pages/Flow.en-US.webpage.copy.html',expected,live);
  const proposed=new Map(liveFiles),rows=[];
  for(const item of request.plan.rows.filter(r=>r.domain==='native')){
    try{
    const rel=item.path.slice(prefix.length),before=baseline.get(rel),next=candidate.get(rel);
    I.check(next,'CANDIDATE_MISSING');
    let target=rel;
    if(before&&rel.startsWith('table-permissions/')&&rel.endsWith('.tablepermission.yml'))
      target=permissionPath(rel,before,next,live,liveFiles,I);
    if(rel.endsWith('.yml')){
      I.schema(rel);
      const e=expected.byPath.get(rel)||[];
      if(before){
        const b=I.parse(before),c=I.parse(next),key=I.schema(rel).key;
        if(!Array.isArray(b)||!Array.isArray(c))I.check(obj(b)&&obj(c)&&b[key]===c[key],'EXISTING_COMPONENT_GUID_REPLACEMENT');
        else I.check(b.every(row=>c.some(next=>next[key]===row[key])),'EXISTING_COMPONENT_GUID_DELETION');
      }
      if(!before)I.newPageCollision(rel,expected,live);
      else for(const rec of e){
        const b=baseIndex.byTypeId.get(rec.type+':'+rec.id);
        if(!b){I.newPageCollision(rel,expected,live);continue;}
        I.check(b.path===rel,'COMPONENT_BASE_IDENTITY_CHANGED');
        const l=live.byTypeId.get(rec.type+':'+rec.id);
        I.check(l&&l.path===target,'COMPONENT_LIVE_IDENTITY_CHANGED');
      }
    }else if(rel.endsWith('.webpage.copy.html')){
      if(before){try{I.copyIdentity(rel,baseIndex,live);}catch{I.copyIdentity(rel,expected,live);}}
      else I.check(changed.has(rel.replace(/\.copy\.html$/,'.yml')),'NEW_COPY_OWNER_NOT_IN_SCOPE');
    }
    else {
      // Non-YAML payloads must have a typed owning component, not an arbitrary path.
      const suffixes=['.webtemplate.source.html','.webfile.custom_css.css','.webfile.custom_javascript.js',
                      '.basicform.custom_javascript.js','.webpage.custom_javascript.js','.webpage.custom_css.css',
                      '.contentsnippet.value.html','.contentsnippet.value.txt','.webpage.summary.html'];
      const suffix=suffixes.find(s=>rel.endsWith(s));
      let owner=suffix?rel.slice(0,-suffix.length)+suffix.split('.').slice(0,2).join('.')+'.yml':rel+'.webfile.yml';
      const records=expected.byPath.get(owner);
      I.check(records?.length===1,'UNSUPPORTED_PAYLOAD_OWNER');
      const actual=live.byTypeId.get(records[0].type+':'+records[0].id);
      I.check(actual?.path===owner||!before&&!actual&&changed.has(owner),'PAYLOAD_OWNER_DRIFT');
    }
    const current=liveFiles.get(target);let output;
    if(!before){
      I.check(!current||current.equals(next),'NEW_COMPONENT_DIFFERS');output=next;
    }else if(rel.endsWith('.yml')){
      I.check(current,'BASE_COMPONENT_MISSING');
      const conflicts=[];const merged=mergeYaml(I.parse(before),I.parse(next),I.parse(current),[],conflicts,I.schema(rel).key);
      I.check(!conflicts.length,'NATIVE_FIELD_CONFLICT');
      output=eq(merged,I.parse(current))?current:Buffer.from(YAML.stringify(merged));
    }else{
      I.check(current&&(current.equals(before)||current.equals(next)),'NATIVE_CONTENT_CONFLICT');output=next;
    }
    if(!current||!output.equals(current))proposed.set(target,output);
    rows.push({path:rel,live_path:target,sha256:sha(output),changed:!current||!output.equals(current)});
    }catch(e){e.deployPath=item.path;throw e;}
  }
  const proposedIndex=I.index(proposed);
  for(const rel of changed)if(rel.endsWith('.webpage.copy.html'))I.copyIdentity(rel,expected,proposedIndex);
  for(const [p,b] of liveFiles)if(p.startsWith('.portalconfig/'))I.check(proposed.get(p)?.equals(b),'PAC_MANIFEST_MUTATION');
  return {files:proposed,rows,liveTree:I.treeSha(liveFiles),proposedTree:I.treeSha(proposed)};
}
function verify(expected,actual,rows){
  manifests(actual);I.index(actual);
  const ix=I.index(actual);
  // PAC may rename permission files and regenerate manifests on every download.
  const normalize=value=>Array.isArray(value)?value.map(normalize):value&&typeof value==='object'?
    Object.fromEntries(Object.keys(value).sort().map(k=>[k,k==='adx_entitypermission_webrole'&&Array.isArray(value[k])?[...value[k]].sort():normalize(value[k])])):value;
  const canonical=files=>{
    const index=I.index(files),result=new Map();
    for(const [p,b] of files){
      if(p.startsWith('.portalconfig/'))continue;
      if(p.startsWith('table-permissions/')&&p.endsWith('.yml')){
        const rec=index.byPath.get(p);I.check(rec?.length===1,'PERMISSION_RECORD_AMBIGUOUS');
        result.set('tablepermission:'+rec[0].id,JSON.stringify(normalize(rec[0].row)));
      }else if(p==='sitesetting.yml')result.set(p,JSON.stringify(normalize(I.parse(b).sort((a,b)=>a.adx_sitesettingid.localeCompare(b.adx_sitesettingid)))));
      else if(p.endsWith('.yml'))result.set(p,JSON.stringify(normalize(I.parse(b))));
      else result.set(p,sha(b));
    }return result;
  };
  const e=canonical(expected),a=canonical(actual);
  I.check(e.size===a.size&&[...e].every(([p,b])=>a.get(p)===b),'PAC_TREE_READBACK_MISMATCH');
  return {verified:true,files:a.size};
}
function main(){
  const [mode,input,site,out]=process.argv.slice(2);
  if(mode==='self-test')return selftest();
  if(mode==='plan'){
    const inputBytes=fs.readFileSync(input),request=JSON.parse(inputBytes);const snapshot=I.tree(site);const result=plan(request,snapshot);
    stageSnapshot(result.files,out,I);
    const info={rows:result.rows,liveTree:result.liveTree,proposedTree:result.proposedTree};
    const planBytes=Buffer.from(JSON.stringify(info));fs.writeFileSync(out+'.json',planBytes,{mode:0o600});
    const encode=files=>Object.fromEntries([...files].sort(([a],[b])=>a.localeCompare(b,'en')).map(([p,b])=>[p,b.toString('base64')]));
    // Both expectations come from the exact original/proposed Buffer maps, not a later disk read.
    fs.writeFileSync(out+'.snapshot.json',JSON.stringify({schema:'cicapos-native-snapshot-v1',inputSha256:sha(inputBytes),sourceSha256:request.plan.sourceSha256,
      planSha256:sha(planBytes),plan:info,liveFiles:encode(snapshot),proposedFiles:encode(result.files)}),{mode:0o600});
  }else if(['verify-live','verify-proposed','verify-upload'].includes(mode)){
    const bytes=fs.readFileSync(input);I.check(sha(bytes)===out,'NATIVE_SNAPSHOT_HASH_MISMATCH');
    const frozen=JSON.parse(bytes);I.check(frozen.schema==='cicapos-native-snapshot-v1','NATIVE_SNAPSHOT_SCHEMA_MISMATCH');
    const expected=new Map(Object.entries(mode==='verify-live'?frozen.liveFiles:frozen.proposedFiles).map(([p,b])=>[p,Buffer.from(b,'base64')]));
    const actual=I.tree(site);
    if(mode==='verify-upload'){
      I.check(actual.size===expected.size&&[...expected].every(([p,b])=>actual.has(p)&&sha(actual.get(p))===sha(b)),'NATIVE_UPLOAD_INPUT_CHANGED');
      I.check(sha(fs.readFileSync(site+'.json'))===frozen.planSha256,'NATIVE_PLAN_CHANGED');
    }else verify(expected,actual);
  }else if(mode==='verify'){
    verify(I.tree(input),I.tree(site));
    if(out)fs.writeFileSync(out,JSON.stringify({verified:true}));
  }else if(mode==='identity'){
    const files=I.tree(input);manifests(files);I.index(files);
  }else throw new Error('UNKNOWN_NATIVE_MODE');
}
if(require.main===module){try{main();}catch(e){console.error('Native preflight blocked: '+(/^[A-Z_]+$/.test(e.message)?e.message:'INVALID_NATIVE_INPUT')+(e.deployPath?' file='+e.deployPath:''));process.exitCode=2;}}
module.exports={plan,verify,merge,mergeYaml,permissionPath,stageSnapshot};
