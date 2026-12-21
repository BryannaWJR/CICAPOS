// Local-only acceptance server. Serves the WR, one synthetic fixture, and optional reference.
// node tests/d365-company-pal-preview.cjs [port] [absolute-reference-html]
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const port = Number(process.argv[2] || 4398);
const reference = process.argv[3];
http.createServer((req,res) => {
  const url = new URL(req.url,'http://localhost');
  let body;
  if (url.pathname === '/d365ops.html') {
    body = fs.readFileSync(path.join(root,'solution/CICAPOS/src/WebResources/cicapos_d365ops.html'),'utf8');
    if (url.searchParams.has('fixture')) body = body.replace('<head>','<head><script src="/fixture.js"></script>' + (url.searchParams.get('scope') === 'ops' ? '<script src="/ops-fixture.js"></script>' : ''));
  } else if (url.pathname === '/fixture.js') body = fs.readFileSync(path.join(__dirname,'fixtures/d365-company-pal.cjs'),'utf8');
  else if (url.pathname === '/ops-fixture.js') body = fs.readFileSync(path.join(__dirname,'fixtures/d365-ops.cjs'),'utf8');
  else if (url.pathname === '/reference.html' && reference) body = fs.readFileSync(reference,'utf8');
  else { res.writeHead(404);res.end('Not found');return; }
  res.writeHead(200,{'Content-Type':url.pathname.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(body);
}).listen(port,'127.0.0.1',() => console.log(`Local acceptance: http://127.0.0.1:${port}/d365ops.html?fixture=normal&data=companies (synthetic; writes blocked)`));
