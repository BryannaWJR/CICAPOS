// Local visual harness. No external data, authentication or business mutation.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const source = path.join(__dirname,'../portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html');
const fixture = require('./fixtures/shared-workflow.cjs');
const port = Number(process.argv[2] || 4406);
http.createServer((req,res)=>{
  const url = new URL(req.url,'http://127.0.0.1');
  if(req.method!=='GET'){res.writeHead(405);return res.end('Local preview rejects all writes');}
  if(url.pathname==='/flow/'){
    let html=fs.readFileSync(source,'utf8');
    html=html.slice(html.indexOf('{% raw %}')+9).replaceAll('{% endraw %}','');
    const boot=`<script>window.CITF_PORTAL_USER={contactId:'${fixture.contact}'};
    if(new URLSearchParams(location.search).get('fixture')==='owned'){
      window.shell={getTokenDeferred:()=>({done(fn){fn('synthetic');return this;},fail(){return this;}})};
      const originalFetch=window.fetch.bind(window);
      window.fetch=(url,options)=>originalFetch(String(url).startsWith('/_api/')?url+(String(url).includes('?')?'&':'?')+'fixture=owned':url,options);
    }</script>`;
    res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(boot+html);
  }
  if(url.pathname.startsWith('/_api/')){
    if(url.searchParams.get('fixture')!=='owned'){res.writeHead(403,{'Content-Type':'application/json'});return res.end('{"error":"Synthetic access denied"}');}
    res.setHeader('Content-Type','application/json');
    if(url.pathname===`/_api/contacts(${fixture.contact})`)return res.end(JSON.stringify(fixture.tables.contact[0]));
    const table={accounts:'account',cicapos_fundingapplications:'cicapos_fundingapplication',cicapos_fundingitems:'cicapos_fundingitem',cicapos_fundingschemes:'cicapos_fundingscheme',cicapos_palapplications:'cicapos_palapplication',cicapos_preapprovedproducts:'cicapos_preapprovedproduct'}[url.pathname.slice(6)];
    if(!table){res.writeHead(404);return res.end('{}');}
    const select=url.searchParams.get('$select')?.split(',');
    const rows=(fixture.tables[table]||[]).map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>!select||select.includes(key)||key.includes('@'))));
    return res.end(JSON.stringify({value:rows}));
  }
  if(['/messages/','/disbursement-request/','/funding-application/'].includes(url.pathname)){
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end('<h1>Isolated native route checkpoint</h1><p>This is a local navigation target, not a rendered Power Pages form. No submission is available.</p>');
  }
  res.writeHead(404);res.end('Not found');
}).listen(port,'127.0.0.1',()=>console.log(`Shared workflow preview http://127.0.0.1:${port}/flow/#/p/messages (synthetic identity; ?fixture=owned enables isolated read fixture; all writes rejected)`));
