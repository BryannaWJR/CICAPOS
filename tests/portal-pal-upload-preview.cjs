const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html'), 'utf8');
function section(from, to) { const a = html.indexOf(from); assert.ok(a >= 0); const b = html.indexOf(to, a); assert.ok(b > a); return html.slice(a, b); }
function setup() {
  const item = {id:'item', name:'', files:{}, obj:[]};
  const application = {id:'application', companyId:'vendor', status:'Draft', scheme:'ACT', items:[item]};
  const requests = [], applied = [], messages = [];
  let renders = 0;
  const ctx = { UI:{}, console, setTimeout,
    palAppById:id => id === application.id ? application : null,
    myCo:() => ({id:'vendor'}), palUiKind:() => 'tech',
    route:() => ({parts:['palapp',application.id,'i-'+item.id]}),
    render:() => {renders++;}, toast:(message) => messages.push(message), now:() => new Date('2026-12-18'),
    CitfAi:{readFile:async file => ({fileName:file.name,fileBase64:'data:application/pdf;base64,VEVTVA=='}), assist:request => new Promise((resolve,reject) => requests.push({request,resolve,reject}))},
    palApplyExtracted:(...args) => applied.push(args),
    esc:value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
    money:value => 'HK$'+value,
  };
  vm.createContext(ctx);
  vm.runInContext('globalThis.A = {'+section('  async palGateFile(el)', '  palCollect(el)')+'};'+section('function palUploadGate(', 'function palApplicationComplete('), ctx);
  const input = (name='brochure.pdf',size=100) => ({dataset:{id:'application',it:'item'},files:[{name,size}],value:name});
  return {ctx,item,application,requests,applied,messages,input,renders:() => renders};
}
const tick = async () => {await Promise.resolve(); await Promise.resolve();};
(async () => {
  const t = setup(), before = JSON.stringify(t.application);
  const first = t.ctx.A.palGateFile(t.input());
  await tick();
  assert.equal(t.requests.length,1);
  assert.equal(t.requests[0].request.action,'prefill');
  assert.equal(t.requests[0].request.schemaKey,'pal_product');
  assert.match(t.requests[0].request.fileBase64,/base64/);
  assert.equal(t.ctx.UI.palGateDoc.loading,true);
  t.ctx.A.palGateConfirm({dataset:{id:'application',it:'item'}});
  assert.equal(t.applied.length,0,'Pending results cannot be applied');
  t.requests[0].resolve({source:'live',fields:{name:'Actual <camera>',model:'CAM-2',mf:'Real manufacturer',price:42000,unit:'per set'}});
  await first;
  assert.equal(JSON.stringify(t.application),before,'Reading a file must not write item answers or files');
  const preview=t.ctx.palUploadGate(t.application,t.item);
  assert.match(preview,/Actual &lt;camera&gt;/);
  assert.match(preview,/Real manufacturer/);
  assert.match(preview,/Confirm and fill the form/);
  t.ctx.A.palGateConfirm({dataset:{id:'application',it:'other'}});
  assert.equal(t.applied.length,0);
  t.ctx.A.palGateConfirm({dataset:{id:'application',it:'item'}});
  assert.equal(t.applied.length,1);
  assert.equal(t.applied[0][0],t.application);
  assert.equal(t.applied[0][1],t.item);
  assert.equal(t.applied[0][4].fields.name,'Actual <camera>');
  assert.equal(t.item.prefillDocument.name,'brochure.pdf');
  assert.equal(t.ctx.UI.palGateDoc,null);

  const s=setup();
  const old=s.ctx.A.palGateFile(s.input('old.pdf')); await tick();
  s.ctx.A.palGateClear();
  const current=s.ctx.A.palGateFile(s.input('new.pdf')); await tick();
  s.requests[0].resolve({fields:{name:'Stale'}});await old;
  assert.equal(s.ctx.UI.palGateDoc.name,'new.pdf');
  assert.equal(s.ctx.UI.palGateDoc.loading,true);
  s.requests[1].reject(new Error('AI unavailable'));await current;
  assert.equal(s.ctx.UI.palGateDoc,null);
  assert.equal(s.item.name,'');
  assert.equal(s.applied.length,0);
  assert.match(s.messages.at(-1),/AI unavailable/);
  await s.ctx.A.palGateFile(s.input('too-large.pdf',2*1024*1024+1));
  await s.ctx.A.palGateFile(s.input('unsafe.exe'));
  assert.equal(s.requests.length,2,'Invalid files do not reach the AI service');
  const course=setup();
  course.application.scheme='BIMT';course.ctx.palUiKind=() => 'course';
  const courseRead=course.ctx.A.palGateFile(course.input('course.pdf'));await tick();
  assert.equal(course.requests[0].request.schemaKey,'pal_course');
  assert.equal(course.requests[0].request.docType,'course');
  course.ctx.A.palGateClear();course.requests[0].resolve({fields:{name:'Course'}});await courseRead;
  assert.equal(course.applied.length,0,'Discarded course extraction must not update the item');
  const empty=setup();
  const emptyRead=empty.ctx.A.palGateFile(empty.input());await tick();
  empty.requests[0].resolve({fields:{}});await emptyRead;
  assert.equal(empty.ctx.UI.palGateDoc,null,'An empty AI response cannot become an applicable preview');
  assert.equal(empty.applied.length,0);
  assert.match(empty.messages.at(-1),/No item details/);

  // The in-form Upload materials link must open the reference dialog, while
  // continuing to read real files and apply the existing service response.
  const m=setup(); let opened='',overwrites=false,open=false;
  const nodes=Object.fromEntries(['pal-prefill-file','pal-prefill-status','pal-suggested-name','pal-suggested-price','pal-suggested-source'].map(id=>[id,{textContent:''}]));
  const applyButton={disabled:true};
  Object.assign(m.ctx,{
    uxSaveCurrent() {}, save() {},
    palItemContext:() => ({p:m.application,it:m.item,i:0,k:'tech'}),
    modal:html => {opened=html;open=true;m.ctx.UI.modal={html};},
    closeModal:() => {open=false;m.ctx.UI.modal=null;},
    document:{getElementById:id => open?nodes[id]:null,querySelector:() => applyButton},
    formData:() => ({uxOverwrite:overwrites}),
    palItemGaps:(p,it) => it.mf ? [] : ['2 · manufacturer'],
    palApplyExtracted:(p,it,i,k,result) => {m.applied.push(result);Object.assign(it,result.fields);it.files={...it.files,new:'New evidence.pdf'};},
  });
  vm.runInContext(section('  A.palPrefill = function (el)', '\n  A.palItemSave = function'),m.ctx);
  Object.assign(m.item,{name:'Original item',price:1500,mf:'',files:{Catalogue:'Original evidence.pdf'}});
  m.ctx.A.palPrefill({dataset:{id:'application',it:'item'}});
  assert.match(opened,/Review Document Suggestions/);
  assert.match(opened,/class="ux-preview"/);
  assert.match(opened,/Your Current Item/);
  assert.match(opened,/name="uxOverwrite"/);
  assert.equal(m.requests.length,0,'Opening the dialog must not pick a file or call AI');
  const read=m.ctx.A.palPrefillFile(m.input());await tick();
  assert.equal(applyButton.disabled,true);
  m.requests[0].resolve({fields:{name:'Extracted item',price:42000,mf:'Extracted manufacturer'}});await read;
  assert.equal(nodes['pal-suggested-name'].textContent,'Extracted item');
  assert.equal(m.item.name,'Original item');
  assert.equal(applyButton.disabled,false);
  m.ctx.A.uxApplySuggestions({});
  assert.equal(m.item.name,'Original item','Default application keeps existing answers');
  assert.equal(m.item.price,1500);
  assert.equal(m.item.mf,'Extracted manufacturer','Empty answers receive the AI result');
  assert.equal(m.item.files.Catalogue,'Original evidence.pdf');
  assert.equal(m.item.files.new,'New evidence.pdf');
  assert.equal(m.item.prefillDocument.name,'brochure.pdf');
  assert.equal(m.item.aiFilled,true);
  assert.equal(m.item.aiChecked,true);
  assert.equal(m.item.aiGaps.length,0,'Validation must match the final merged answers');
  m.ctx.A.palPrefill({dataset:{id:'application',it:'item'}});
  const secondRead=m.ctx.A.palPrefillFile(m.input());await tick();
  m.requests[1].resolve({fields:{name:'Replacement item',price:9000}});await secondRead;
  overwrites=true;m.ctx.A.uxApplySuggestions({});
  assert.equal(m.item.name,'Replacement item');
  assert.equal(m.item.price,9000);
  m.ctx.A.palPrefill({dataset:{id:'application',it:'item'}});
  const cancelled=m.ctx.A.palPrefillFile(m.input());await tick();m.ctx.closeModal();
  m.requests[2].resolve({fields:{name:'Cancelled result'}});await cancelled;
  assert.equal(m.item.name,'Replacement item','Closing the dialog discards late results');
  m.ctx.A.palPrefill({dataset:{id:'application',it:'item'}});
  const valid=m.ctx.A.palPrefillFile(m.input());await tick();
  m.requests[3].resolve({fields:{name:'Valid preview'}});await valid;
  assert.equal(applyButton.disabled,false);
  await m.ctx.A.palPrefillFile(m.input('invalid.exe'));
  assert.equal(applyButton.disabled,true,'An invalid replacement must disable the old preview');
  m.ctx.A.uxApplySuggestions({});
  assert.equal(m.item.name,'Replacement item');
  const pending=m.ctx.A.palPrefillFile(m.input());await tick();
  await m.ctx.A.palPrefillFile(m.input('large.pdf',2*1024*1024+1));
  m.requests[4].resolve({fields:{name:'Invalidated pending result'}});await pending;
  assert.equal(m.ctx.UI.palPrefillState.result,null,'Invalid replacement must also invalidate pending requests');
  assert.equal(applyButton.disabled,true);
  console.log('PASS: PAL live extraction preview, explicit confirmation, original apply handler, stale response isolation, failures and file validation');
})().catch(error => {console.error(error);process.exitCode=1;});
