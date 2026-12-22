// Full production Flow + companion, synthetic AI transport only; no external or business writes.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),port=Number(process.argv[2] || 4498),requests=[];
const base='portal/cic-portal-app---site-9m48j/';
http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');res.setHeader('Cache-Control','no-store');
 if(req.method==='GET' && url.pathname==='/evidence'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(requests));}
 if(req.method==='POST' && url.pathname==='/_api/cicapos_aiassistjobs'){
  let raw='';for await(const chunk of req)raw+=chunk;const input=JSON.parse(raw),values=JSON.parse(input.cicapos_currentvaluesjson || '{}'),file=input.cicapos_filename || '';
  const byteString=input.cicapos_filebase64 || '';requests.push({task:values.palTask,action:input.cicapos_action,schema:input.cicapos_schemakey,slot:input.cicapos_doctype,file,bytes:byteString.length,category:values.category});
  const text=Buffer.from(byteString.split(',').at(-1) || '','base64').toString();let fields={},issues=[];
  if(text.includes('SERVICE_FAIL')){res.writeHead(503);return res.end('Synthetic provider failure');}
  if(text.includes('LATE'))await new Promise(resolve=>setTimeout(resolve,1800));
  if(values.palTask==='document'){
   const slot=input.cicapos_doctype;
   fields={documentKind:slot,readable:'true',evidence:'Synthetic catalogue states Camera model 0000123',...(slot==='Catalogue'?{name:'Synthetic Camera',model:'0000123',functions:'Detects workers near plant',mf:'Synthetic Manufacturer'}:slot==='Specification'?{model:'0000123',version:'2026.1',spec:'IP66, 4K, edge detection'}:{currency:'HKD',price:'12345.67',unit:'per set'})};
   if(text.includes('WRONG'))fields.documentKind='other';if(text.includes('EMPTY'))fields={documentKind:slot,readable:'true',evidence:'No fields'};
  }else if(values.palTask==='content')issues=[{field:'merits',severity:'warn',code:'detail',message:'Explain the measured safety benefit and the supporting trial.'}];
  else if(input.cicapos_schemakey==='supporting_doc')fields={readable:'true'};
  else if(input.cicapos_action==='summarize')fields={summary:'Synthetic local summary. No decision assessed.'};
  res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({cicapos_pass:true,cicapos_source:'local-stub',cicapos_fieldsjson:JSON.stringify(fields),cicapos_issuesjson:JSON.stringify(issues),cicapos_notes:'Synthetic local evidence'}));
 }
 if(req.method!=='GET'){res.writeHead(405);return res.end('No business writes in this preview');}
 if(url.pathname==='/citf-field-checks.js'){res.setHeader('Content-Type','application/javascript');return res.end(fs.readFileSync(path.join(root,base,'web-files/citf-field-checks.js')));}
 if(url.pathname!=='/flow/'){res.writeHead(404);return res.end('Not found');}
 let html=fs.readFileSync(path.join(root,base,'web-pages/flow/content-pages/Flow.en-US.webpage.copy.html'),'utf8');html=html.slice(html.indexOf('{% raw %}')+9).replaceAll('{% endraw %}','');
 const boot=`<meta name="viewport" content="width=device-width,initial-scale=1"><script>window.CITF_AI_PREFER_API=true;window.CITF_WORKFLOW_HOST='local';window.shell={getTokenDeferred:()=>({done(fn){fn('synthetic-only');return this},fail(){return this}})};window.fetch=((original)=>(url,options)=>{if(!String(url).startsWith('/') && !String(url).startsWith(location.origin))return Promise.reject(new Error('External network blocked'));return original(url,options)})(window.fetch.bind(window));</script>`;
 const offline=`<script>workflowConnected=()=>false;S.sessions.portal=S.users.find(u=>u.email==='grace.ho@smartsite.example.com').id;S.palApps=S.palApps.filter(p=>p.id!=='pal98');S.palApps.push({id:'pal98',ref:'PAL-SYNTHETIC',kind:'New listing',companyId:'c3',scheme:'ACT',status:'Draft',edited:'2026-12-21T09:00:00Z',submittedOn:'2026-12-21T09:00:00Z',decl:{},items:[{id:'item98',manualEntry:true,name:'Manual camera',model:'MANUAL-1',spec:'Original specification',mf:'Manual manufacturer',supplier:'Synthetic supplier',launch:'2026-01-01',origin:'Hong Kong',local:'No',functions:'Tracks site conditions',innovation:'Edge processing',merits:'Improves safety',price:'100.01',unit:'per set',obj:['Safety'],jobs:[{project:'Synthetic test project'}],files:{}}]});CUR=location.hash || '#/p/palapp/pal98/i-item98';UI.palSection=10;render();</script>`;
 res.setHeader('Content-Type','text/html; charset=utf-8');res.end(boot+html+offline);
}).listen(port,'127.0.0.1',()=>console.log('PAL new local-only preview http://127.0.0.1:'+port+'/flow/#/p/palapp/pal98/i-item98'));
