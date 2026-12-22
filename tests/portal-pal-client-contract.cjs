// Delta experiment for df7a57b: execute the actually loaded inline client, not the unused Web File.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const html=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
// Ordinary portal checks run before prepare-flow; do not require a stale/missing artifact.
// The frozen packaging experiment supplies its exact artifact as the optional argument.
const prepared=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):html;
const external=[...prepared.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m=>m[1]);
const companion=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js');
assert.deepEqual(external,['/citf-field-checks.js?v='+crypto.createHash('sha256').update(companion).digest('hex')]);
assert.equal((prepared.match(/\.CitfAi\s*=\s*\{/g)||[]).length,1,'Selected Flow installs exactly one client');
const start=html.indexOf('(function (global) {',html.indexOf('CICAPOS AI Assist client'));
const end='})(typeof window !== "undefined" ? window : globalThis);';
assert.ok(start>=0);const client=html.slice(start,html.indexOf(end,start)+end.length);
const harness={require,console,Buffer,setImmediate};
vm.runInNewContext(fs.readFileSync('tests/portal-pal-new-checks.cjs','utf8').split('(async()=>{')[0]+';globalThis.fixture=setup;',harness);
(async()=>{
 const t=harness.fixture(false),c=t.c,calls=[];
 Object.assign(c,{Blob,FormData,Uint8Array,URLSearchParams,localStorage:{getItem:()=>null,setItem(){}},CITF_AI_PREFER_API:false,CITF_AI_FALLBACK_API:false,CITF_NOVA:{apiKey:'synthetic-chat',ocrApiKey:'synthetic-ocr',baseUrl:'https://synthetic.invalid/v1',ocrBaseUrl:'https://synthetic.invalid/ocr',model:'synthetic-model'},shell:{getTokenDeferred:()=>({done(fn){fn('synthetic-token');return this;},fail(){return this;}})}});
 Object.assign(c.location,{hostname:'localhost',search:'',origin:'http://127.0.0.1'});
 const document='Synthetic PAL Catalogue names Camera model 0000123 from Synthetic Instruments.';
 const mapped={documentKind:'Catalogue',readable:'true',name:'Camera',model:'0000123',mf:'Synthetic Instruments',functions:'Detect workers',evidence:document};
 c.fetch=async(url,options)=>{
  calls.push({url,options});
  if(url.endsWith('/callOcrFileParse')){
   assert.equal(options.method,'POST');assert.ok(options.body instanceof FormData);
   assert.equal(options.body.get('file').name,'scan.pdf');
   assert.equal(await options.body.get('file').text(),'%PDF-1.4 synthetic raster fixture');
   assert.deepEqual(JSON.parse(options.body.get('fileInfo')),{apiKey:'synthetic-ocr',callbackFlag:'0'});
   assert.ok(!options.headers?.Authorization,'OCR credentials use fileInfo, not the Chat bearer contract');
   return {ok:true,text:async()=>JSON.stringify({text:document})};
  }
  if(url.endsWith('/chat/completions')){
   const body=JSON.parse(options.body),data=JSON.parse(body.messages[1].content);
   assert.equal(data.document,document,'The loaded client uses OCR bytes, ignoring caller text/URL');
   assert.equal(body.messages[0].content.startsWith(c.CitfPalAi.documentPrompt),true);
   return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:JSON.stringify(mapped)}}]})};
  }
  assert.equal(url,'/_api/cicapos_aiassistjobs');
  const payload=JSON.parse(options.body);assert.ok(payload.cicapos_filebase64,'PAL embedded PDF jobs retain bytes');assert.equal(JSON.parse(payload.cicapos_currentvaluesjson).palTask,'document');
  return {ok:true,text:async()=>JSON.stringify({cicapos_pass:true,cicapos_source:'nova-compatible',cicapos_fieldsjson:JSON.stringify(mapped),cicapos_issuesjson:'[]'})};
 };
 vm.runInContext(client,c);
 vm.runInContext(fs.readFileSync('portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js','utf8').split('/* BEGIN ITEM98 PAL NEW LISTING */')[1],c);
 const fileBase64='data:application/pdf;base64,'+Buffer.from('%PDF-1.4 synthetic raster fixture').toString('base64');
 const response=await c.CitfAi.assist({action:'validate_form',schemaKey:'field_check',docType:'Catalogue',fileName:'scan.pdf',fileBase64,documentText:'FORGED CALLER TEXT',currentValues:{palTask:'document',category:'ACT',pageUrl:'https://must-not-fetch.invalid'}});
 assert.equal(response.source,'nova-ocr+llm');assert.equal(response.fields.model,'0000123');assert.equal(calls.length,2);assert.ok(calls[0].url.endsWith('/callOcrFileParse'));assert.ok(calls[1].url.endsWith('/chat/completions'));
 c.CITF_AI_PREFER_API=true;
 await c.CitfAi.assist({action:'validate_form',schemaKey:'field_check',docType:'Catalogue',fileName:'text.pdf',fileBase64:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 ('+document+') Tj').toString('base64'),currentValues:{palTask:'document',category:'ACT'}});
 assert.equal(calls.length,3);assert.equal(calls[2].url,'/_api/cicapos_aiassistjobs');
 console.log('PASS df7 client delta: one actual inline client, exact companion pin, no unused client Web File, byte-derived OCR multipart file/fileInfo contract, PAL direct hook, correct Chat prompt/source, and same-origin embedded-PDF job bytes.');
})().catch(error=>{console.error(error);process.exitCode=1});
