// Repository PAC YAML schema only. Unknown component schemas fail closed.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const YAML=require('../.local/deploy-tools/node_modules/yaml');
const SITE='ea8078b2-2728-4878-9694-7992c3061c1b',LANG='54124646-8ab8-40d3-bb55-bcdf19b50545';
const check=(v,code)=>{if(!v)throw new Error(code);};
const guid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const parse=b=>YAML.parse(b.toString('utf8'),{uniqueKeys:true});
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function tree(folder){
  const files=new Map();function walk(dir){for(const name of fs.readdirSync(dir).sort()){const full=path.join(dir,name);check(!fs.lstatSync(full).isSymbolicLink(),'EXPORT_SYMLINK');if(fs.statSync(full).isDirectory())walk(full);else files.set(path.relative(folder,full).split(path.sep).join('/'),fs.readFileSync(full));}}walk(folder);return files;
}
const treeSha=files=>sha(Buffer.from(JSON.stringify([...files].sort(([a],[b])=>a.localeCompare(b,'en')).map(([p,b])=>[p,sha(b)]))));
function schema(rel){
  const patterns=[[/^website\.yml$/,'website','adx_websiteid'],[/^websitelanguage\.yml$/,'websitelanguage','adx_websitelanguageid'],[/^sitesetting\.yml$/,'sitesetting','adx_sitesettingid'],[/^publishingstate\.yml$/,'publishingstate','adx_publishingstateid'],[/^sitemarker\.yml$/,'sitemarker','adx_sitemarkerid'],[/^webpagerule\.yml$/,'webpagerule','adx_webpageaccesscontrolruleid'],[/^webrole\.yml$/,'webrole','adx_webroleid'],[/^websiteaccess\.yml$/,'websiteaccess','adx_websiteaccessid'],[/^web-pages\/.*\.webpage\.yml$/,'webpage','adx_webpageid'],[/^basic-forms\/.*\.basicform\.basicformmetadata\.yml$/,'basicformmetadata','adx_entityformmetadataid'],[/^basic-forms\/.*\.basicform\.yml$/,'basicform','adx_entityformid'],[/^table-permissions\/.*\.tablepermission\.yml$/,'tablepermission','adx_entitypermissionid'],[/^content-snippets\/.*\.contentsnippet\.yml$/,'contentsnippet','adx_contentsnippetid'],[/^lists\/.*\.list\.yml$/,'list','adx_entitylistid'],[/^page-templates\/.*\.pagetemplate\.yml$/,'pagetemplate','adx_pagetemplateid'],[/^web-files\/.*\.webfile\.yml$/,'webfile','adx_webfileid'],[/^web-templates\/.*\.webtemplate\.yml$/,'webtemplate','adx_webtemplateid'],[/^weblink-sets\/.*\.weblinkset\.weblink\.yml$/,'weblink','adx_weblinkid'],[/^weblink-sets\/.*\.weblinkset\.yml$/,'weblinkset','adx_weblinksetid']];
  const found=patterns.find(([re])=>re.test(rel));check(found,'UNKNOWN_COMPONENT_SCHEMA');return {type:found[1],key:found[2]};
}
function segment(s){
  check(typeof s==='string'&&s.length>0,'UNKNOWN_ROUTE');let decoded;try{decoded=decodeURIComponent(s);}catch{throw new Error('INVALID_ROUTE_ENCODING');}
  decoded=decoded.normalize('NFC').toLowerCase().replace(/^\/+|\/+$/g,'');
  check(!/[\\?#\u0000-\u0020%]/.test(decoded)&&!decoded.split('/').some(s=>s==='.'||s==='..')&&!decoded.includes('//'),'AMBIGUOUS_ROUTE');return decoded;
}
function index(files){
  const byId=new Map(),byTypeId=new Map(),byPath=new Map(),pages=new Map(),routes=new Map(),localizedRoutes=new Map();
  for(const [rel,bytes] of files){
    if(!rel.endsWith('.yml')||rel.startsWith('.portalconfig/'))continue;
    const {type,key}=schema(rel),value=parse(bytes),rows=Array.isArray(value)?value:[value];
    for(const row of rows){check(row&&typeof row==='object'&&!Array.isArray(row)&&guid(row[key]),'COMPONENT_KEY_MISSING');const id=row[key].toLowerCase();
      check(!byTypeId.has(type+':'+id),'DUPLICATE_TYPED_COMPONENT_GUID');if(row.adx_websiteid!==undefined)check(row.adx_websiteid.toLowerCase()===SITE,'FOREIGN_SITE_COMPONENT');
      const rec={type,key,id,row,path:rel};if(!byId.has(id))byId.set(id,[]);byId.get(id).push(rec);byTypeId.set(type+':'+id,rec);if(!byPath.has(rel))byPath.set(rel,[]);byPath.get(rel).push(rec);if(type==='webpage')pages.set(id,rec);
      if(type==='webfile'&&row.annotationid!==undefined){check(guid(row.annotationid)&&!byTypeId.has('annotation:'+row.annotationid.toLowerCase()),'DUPLICATE_ANNOTATION_GUID');check(row.objectid===row.adx_webfileid&&row.objecttypecode==='adx_webfile','INVALID_WEBFILE_RELATION');const a={type:'annotation',id:row.annotationid.toLowerCase(),row,path:rel};if(!byId.has(a.id))byId.set(a.id,[]);byId.get(a.id).push(a);byTypeId.set('annotation:'+a.id,a);}
    }
  }
  const website=byTypeId.get('website:'+SITE);check(website&&website.path==='website.yml','SITE_IDENTITY_MISSING');check(website.row.adx_defaultlanguage===LANG,'DEFAULT_LANGUAGE_DRIFT');
  check(byTypeId.has('websitelanguage:'+LANG),'LANGUAGE_IDENTITY_MISSING');
  function reference(row,key,type,required=true){if(row[key]===undefined){check(!required,'REQUIRED_RELATION_MISSING');return;}check(guid(row[key])&&byTypeId.has(type+':'+row[key].toLowerCase()),'RELATION_TARGET_MISSING');}
  const resolved=new Map();function rootRoute(id,trail=[]){
    check(!trail.includes(id),'PAGE_PARENT_CYCLE');if(resolved.has(id))return resolved.get(id);const rec=pages.get(id);check(rec&&rec.row.adx_isroot===true,'PARENT_NOT_ROOT_PAGE');const r=rec.row,part=segment(r.adx_partialurl);let route;
    if(r.adx_parentpageid==null){check(part==='','ROOT_ROUTE_PARENT_UNKNOWN');route='/';}else{check(part!=='','EMPTY_CHILD_ROUTE');const parent=rootRoute(r.adx_parentpageid.toLowerCase(),[...trail,id]);route=parent+part+'/';}
    resolved.set(id,route);return route;
  }
  const claim=(map,key,rec,code)=>{check(!map.has(key)||map.get(key).id===rec.id,code);map.set(key,rec);};
  for(const rec of pages.values()){
    const r=rec.row;check(typeof r.adx_isroot==='boolean','PAGE_ROOT_KIND_UNKNOWN');reference(r,'adx_pagetemplateid','pagetemplate');reference(r,'adx_publishingstateid','publishingstate');
    if(r.adx_isroot){check(r.adx_rootwebpageid==null&&r.adx_webpagelanguageid==null,'ROOT_PAGE_HAS_LOCALIZED_IDENTITY');rec.route=rootRoute(rec.id);claim(routes,rec.route,rec,'ROOT_ROUTE_COLLISION');}
    else{reference(r,'adx_rootwebpageid','webpage');reference(r,'adx_webpagelanguageid','websitelanguage');const rr=pages.get(r.adx_rootwebpageid.toLowerCase());check(rr.row.adx_isroot===true,'LOCALIZED_ROOT_INVALID');
      check(segment(r.adx_partialurl)===segment(rr.row.adx_partialurl),'LOCALIZED_ROUTE_DRIFT');check(r.adx_parentpageid==null||(r.adx_parentpageid??null)===(rr.row.adx_parentpageid??null),'LOCALIZED_PARENT_DRIFT');check(r.adx_pagetemplateid===rr.row.adx_pagetemplateid,'LOCALIZED_TEMPLATE_DRIFT');
      rec.route=rootRoute(rr.id);claim(localizedRoutes,rec.route+':'+r.adx_webpagelanguageid.toLowerCase(),rec,'LOCALIZED_ROUTE_COLLISION');
    }
  }
  for(const rec of byTypeId.values())if(rec.type==='webfile'){reference(rec.row,'adx_parentpageid','webpage');const route=rootRoute(rec.row.adx_parentpageid.toLowerCase())+segment(rec.row.adx_partialurl)+'/';claim(routes,route,rec,'FILE_PAGE_ROUTE_COLLISION');}
  return {byId,byTypeId,byPath,pages,routes,localizedRoutes,files};
}
const PAGE_FIELDS=['adx_webpageid','adx_isroot','adx_rootwebpageid','adx_webpagelanguageid','adx_pagetemplateid','adx_publishingstateid','adx_parentpageid','adx_partialurl','adx_name'];
function samePage(actual,expected){check(actual&&expected,'PAGE_IDENTITY_MISSING');for(const key of PAGE_FIELDS)check((actual.row[key]??null)===(expected.row[key]??null),'PAGE_IDENTITY_DRIFT');check(actual.route===expected.route,'PAGE_ROUTE_DRIFT');}
function copyIdentity(rel,expected,live){
  check(rel.endsWith('.webpage.copy.html'),'UNSUPPORTED_CONTENT_SCHEMA');const sibling=rel.replace(/\.copy\.html$/,'.yml');const es=expected.byPath.get(sibling),ls=live.byPath.get(sibling);check(es?.length===1&&ls?.length===1,'COPY_SIBLING_YAML_MISSING');samePage(ls[0],es[0]);check(!ls[0].row.adx_isroot,'COPY_NOT_LOCALIZED');
  const er=expected.pages.get(es[0].row.adx_rootwebpageid),lr=live.pages.get(ls[0].row.adx_rootwebpageid);samePage(lr,er);return {pageId:ls[0].id,rootPageId:lr.id,languageId:ls[0].row.adx_webpagelanguageid,route:ls[0].route};
}
function newPageCollision(rel,expected,live){
  const e=expected.byPath.get(rel);if(!e)return;for(const rec of e){const existing=live.byId.get(rec.id)||[];check(existing.every(x=>x.path===rel&&x.type===rec.type),'NEW_GUID_OCCUPIED');if(rec.type==='webpage'){
      const occupied=rec.row.adx_isroot?live.routes.get(rec.route):live.localizedRoutes.get(rec.route+':'+rec.row.adx_webpagelanguageid.toLowerCase());check(!occupied||occupied.id===rec.id&&occupied.path===rel,'NEW_ROUTE_OCCUPIED');
    }}
}
function receipt(bytes,reviewedSha,files){
  check(/^[0-9a-f]{64}$/.test(reviewedSha)&&sha(bytes)===reviewedSha,'EXPORT_RECEIPT_HASH_MISMATCH');const r=JSON.parse(bytes);check(r.schema==='cicapos-reviewed-live-export-v2'&&r.source==='trusted-live-sdk-and-pac-read','EXPORT_RECEIPT_UNTRUSTED');
  check(r.modelVersion===2&&r.environmentUrl==='https://org1f690222.crm5.dynamics.com'&&r.portalUrl==='https://site-9m48j.powerappsportals.com'&&r.websiteId===SITE,'EXPORT_DOMAIN_OR_SITE_MISMATCH');
  check(r.exportTreeSha256===treeSha(files),'EXPORT_RECEIPT_TREE_MISMATCH');const age=Date.now()-Date.parse(r.capturedAtUtc);check(Number.isFinite(age)&&age>=-60000&&age<=15*60*1000,'EXPORT_RECEIPT_STALE');return {environmentUrl:r.environmentUrl,portalUrl:r.portalUrl,websiteId:r.websiteId,modelVersion:r.modelVersion,receiptSha256:sha(bytes)};
}
module.exports={tree,treeSha,index,copyIdentity,newPageCollision,receipt,parse,sha,check,SITE,LANG,schema};
