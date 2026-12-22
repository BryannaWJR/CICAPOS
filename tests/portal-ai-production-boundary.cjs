const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const flow=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','utf8');
const marker='})(typeof window !== "undefined" ? window : globalThis);';
const start=flow.indexOf('(function (global) {',flow.indexOf('CICAPOS AI Assist client'));
const clients=[flow.slice(start,flow.indexOf(marker,start)+marker.length)];
(async()=>{
 for(const source of clients){
  let calls=0,resultSource='local-stub';
  const c={console,URLSearchParams,Uint8Array,Blob,FormData,Promise,setTimeout,clearTimeout,
   location:{hostname:'site-9m48j.powerappsportals.com',search:'?ai=demo'},CITF_AI_DEMO:true,
   localStorage:{getItem:()=>null,setItem(){}},document:{querySelector:()=>null},
   fetch:async()=>{calls++;return {ok:true,text:async()=>JSON.stringify({cicapos_pass:true,cicapos_source:resultSource,cicapos_fieldsjson:'{}',cicapos_issuesjson:'[]'})};}};
  c.window=c;vm.createContext(c);vm.runInContext(source,c);
  const req={action:'validate_form',schemaKey:'field_check',currentValues:{value:'Meaningful content'}};
  await assert.rejects(c.CitfAi.assist(req),/Live AI check unavailable/);
  assert.equal(calls,1,'hosted demo switches cannot bypass the real API');
  resultSource='nova-compatible';assert.equal((await c.CitfAi.assist(req)).source,resultSource);
  c.fetch=async()=>{throw new Error('Network unavailable');};
  await assert.rejects(c.CitfAi.assist(req),/Live AI failed|Network unavailable/,'API failure cannot become a demo success');
 }
 console.log('PASS loaded AI client: production ignores demo switches, rejects simulated responses, accepts live responses, and does not fall back to demo after network failure');
})().catch(e=>{console.error(e);process.exitCode=1;});
