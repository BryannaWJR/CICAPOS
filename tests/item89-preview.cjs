// Isolated item 89 preview. AI requests go to a deterministic local stub;
// all other mutations are rejected and no credentials are loaded.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const port=Number(process.argv[2] || 4489), requests=[];
const htmlPath=path.join(__dirname,'../portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html');
http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  res.setHeader('Cache-Control','no-store');
  if(req.method==='GET' && url.pathname==='/evidence'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(requests));}
  if(req.method==='POST' && url.pathname==='/_api/cicapos_aiassistjobs') {
    let body='';for await(const chunk of req)body+=chunk;const input=JSON.parse(body), values=JSON.parse(input.cicapos_currentvaluesjson || '{}');
    requests.push({action:input.cicapos_action,schema:input.cicapos_schemakey,docType:input.cicapos_doctype,file:input.cicapos_filename,bytes:input.cicapos_filebase64.length,values});
    let fields={},issues=[],pass=true, file=input.cicapos_filename || '';
    if(input.cicapos_schemakey==='company_registration_page')fields=/br/i.test(file)?{br:'12345678',branch:'000',brExpiry:'2027-12-01',nameEn:'Synthetic Company Limited',address:'Synthetic Office'}:{nameEn:'Synthetic Company Limited'};
    else if(input.cicapos_schemakey==='company_registration') {
      if(/nar1/i.test(file))fields={documentKind:'nar1',shareholdersJson:JSON.stringify([{name:'Synthetic Owner',kind:'Individual',pct:'100'}]),mgName:'Synthetic Director',mgTitle:'Director',bankAcct:'MUST NOT APPLY'};
      else if(/bank/i.test(file))fields={documentKind:'bank',bankName:'004',bankAcct:'123-456789-001',bankHolder:'Synthetic Company Limited',stmtDate:'2026-12-01',nameEn:'MUST NOT APPLY'};
      else if(/br/i.test(file))fields={documentKind:'br',br:'12345678',branch:'000',brExpiry:'2027-12-01',nameEn:'Synthetic Company Limited',address:'Synthetic Office',bankAcct:'MUST NOT APPLY'};
      else fields={documentKind:'other'};
      if(/empty/i.test(file))fields={documentKind:'br'};
      if(/partial/i.test(file))fields={documentKind:'br',br:'12345678',brExpiry:'invalid'};
    } else if(input.cicapos_schemakey==='quotation_check')fields={amount:'100',qty:'1',unitPrice:'100'};
    else if(input.cicapos_schemakey==='field_check' && /bad|nonsense/i.test(values.value || '')){pass=false;issues=[{field:'value',severity:'warn',code:'weak_content',message:'Explain the intended use and measurable benefit.'}];}
    if(/fail/i.test(file)){res.writeHead(503);return res.end('Synthetic OCR unavailable');}
    if(/late/i.test(file) || values.value?.includes('late'))await new Promise(resolve=>setTimeout(resolve,1500));
    res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({cicapos_pass:pass,cicapos_source:'local-stub',cicapos_fieldsjson:JSON.stringify(fields),cicapos_issuesjson:JSON.stringify(issues),cicapos_notes:'Synthetic local response'}));
  }
  if(req.method!=='GET'){res.writeHead(405);return res.end('Business writes are disabled in this local preview');}
  if(['/bootstrap.min.css','/theme.css','/portalbasictheme.css'].includes(url.pathname)){res.setHeader('Content-Type','text/css');return res.end(fs.readFileSync(path.join(__dirname,'../portal/cic-portal-app---site-9m48j/web-files',url.pathname.slice(1))));}
  if(url.pathname==='/citf-logo.png'){res.setHeader('Content-Type','image/png');return res.end(fs.readFileSync(path.join(__dirname,'../portal/cic-portal-app---site-9m48j/web-files/citf-logo.png')));}
  if(url.pathname==='/citf-field-checks.js'){res.setHeader('Content-Type','application/javascript');return res.end(fs.readFileSync(path.join(__dirname,'../portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js'),'utf8'));}
  if(url.pathname==='/quotation-sample.docx'){res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.wordprocessingml.document');return res.end(fs.readFileSync(path.join(__dirname,'../portal/cic-portal-app---site-9m48j/web-files/quotation-sample.docx')));}
  if(url.pathname!=='/flow/'){res.writeHead(404);return res.end('Not found');}
  let html=fs.readFileSync(htmlPath,'utf8');html=html.slice(html.indexOf('{% raw %}')+9).replaceAll('{% endraw %}','');
  const hostCss=url.searchParams.get('host')==='1'?'<link rel="stylesheet" href="/bootstrap.min.css"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/portalbasictheme.css">':'';
  const boot=hostCss+`<meta name="viewport" content="width=device-width,initial-scale=1"><script>window.CITF_AI_PREFER_API=true;window.CITF_WORKFLOW_HOST='local';window.shell={getTokenDeferred:()=>({done(fn){fn('synthetic-only');return this},fail(){return this}})};window.fetch=((original)=>(url,options)=>{if(!String(url).startsWith('/') && !String(url).startsWith(location.origin))return Promise.reject(new Error('Local preview blocks external network'));return original(url,options)})(window.fetch.bind(window));</script>`;
  // Explicit offline-demo fixture: a synthetic token is used only for the local
  // AI stub. This override does not verify or open the connected/native policy.
  const offline=`<script>workflowConnected=()=>false;ensureInternalApps=()=>{};
  if(new URLSearchParams(location.search).get('fixture')==='application-checks'){
    S.sessions.portal=S.users.find(u=>u.email==='carmen.lau@harbourbuild.example.com').id;
    if(!app('ui-application-preview')){const base=S.apps.find(a=>a.companyId==='c1'&&a.status==='Draft');S.apps.push(Object.assign(JSON.parse(JSON.stringify(base)),{id:'ui-application-preview',ref:'LOCAL UI PREVIEW',beforeRead:true,schemes:['MiC'],project:'Kai Tak Sports Park Phase 2',objective:'',items:[],docs:[],_fieldChecks:{}}));}
    CUR='#/p/apply/ui-application-preview/'+(new URLSearchParams(location.search).get('step')||'1');location.hash=CUR;
  }
  if(new URLSearchParams(location.search).get('fixture')==='internal-reference'){
    UI.internalSignedOut=false;UI.internalOfficer='Mandy Chan';UI.d365User='Mandy Chan (Funding Application Review Officer)';
    S.enquiries=[{id:'reference-enquiry-1',ref:'ENQ-2027-01421',kind:'Unsolicited',channel:'Phone',companyName:'Apex Formwork Limited',appId:'',subject:'Can a formwork robot be funded if it is not yet pre-approved?',text:'Can a formwork robot be funded if it is not yet pre-approved?',status:'Awaiting CIC',owner:'Mandy Chan',on:'2026-12-20T10:00:00Z',due:'',replies:[],reminders:[],reminderStage:0},{id:'reference-enquiry-2',ref:'ENQ-2027-01388',kind:'Unsolicited',channel:'WhatsApp',companyName:'Harbour Build Engineering Limited',appId:'',subject:'Please confirm the quotation date for the safety cameras',text:'Please confirm the quotation date for the safety cameras',status:'Awaiting applicant',owner:'Mandy Chan',on:'2026-12-12T10:00:00Z',due:'2026-12-13',replies:[],reminders:[],reminderStage:0}];
    CUR='#/p/internal'+(new URLSearchParams(location.search).get('view')==='enquiries'?'/enquiries':'');location.hash=CUR;
  }
  if(new URLSearchParams(location.search).get('fixture')==='company-registration'){S.sessions.portal=S.users.find(u=>u.email==='carmen.lau@harbourbuild.example.com').id;CUR='#/p/hub/register';location.hash=CUR;}
  if(new URLSearchParams(location.search).get('fixture')==='public-registration'){S.sessions.portal=null;CUR='#/p/register';location.hash=CUR;}
  if(new URLSearchParams(location.search).get('fixture')==='notifications'){
    S.sessions.portal=S.users.find(u=>u.email==='carmen.lau@harbourbuild.example.com').id;
    CUR='#/p/hub/register';location.hash=CUR;
    Object.assign(registrationDraft(),{cEmail:'carmen.lau@harbourbuild.example.com',cMobile:'9123 4567',sentE:false,sentM:false,otpE:false,otpM:false});
  }render();</script>`;
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end(boot+html+offline);
}).listen(port,'127.0.0.1',()=>console.log('Item 89 local stub preview http://127.0.0.1:'+port+'/flow/#/p/register'));
