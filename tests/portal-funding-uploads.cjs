const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html'), 'utf8');
const signing={esc:String,signedFileLooksWrong:()=>false};vm.createContext(signing);
vm.runInContext(html.slice(html.indexOf('function uxSigning('),html.indexOf('function aiFieldHint(')),signing);
const signedError=signing.uxSigning({id:'app',signedFail:{file:'wrong-form.pdf',note:'No signature detected.'}},{});
assert.equal(signedError.split('No signature detected.').length-1,1,'signature failure is explained once in the file card');
assert.match(signedError,/ux-uploaded" data-state="error"/);
assert.match(signing.uxSigning({id:'app',signed:{file:'signed.pdf',ai:'ok'}},{}),/ux-uploaded" data-state="pass"/);
const reading=signing.uxSigning({id:'app',signedAi:'busy',signedCheckFile:'new.pdf',signedFail:{note:'Old error'}},{});
assert.match(reading,/ux-uploaded" data-state="checking"/);assert.doesNotMatch(reading,/Old error/,'reading a replacement does not repeat the previous failure');
const start = html.indexOf('  A.docUp = function (el, pickedFile, itemValues)');
const uploadSource = html.slice(start, html.indexOf('  A.docBlur = function', start));
const saveStart = html.lastIndexOf('A.uxItemSave = function (el)');
const saveSource = html.slice(saveStart, html.indexOf("document.addEventListener('input'", saveStart));
const editStart=html.lastIndexOf('A.uxItemEdit = function (el)');
const editSource=html.slice(editStart,html.indexOf('A.quoteAdd = function',editStart));
function setup() {
  const item = {id:'item', type:'PA', qty:1, unit:100, plan:'Original'};
  const application = {id:'app', companyId:'company', items:[item], docs:[], ref:'APP-TEST'};
  const requests = [], pending = [], errors = {textContent:''};
  let pickerCalls = 0, saves = 0;
  const context = {
    A:{}, UI:{}, Promise, Number, location:{hostname:"localhost"},
    app:() => application, myCo:() => ({id:'company'}),
    itemAmt:entry => entry.qty * entry.unit, money:String,
    withPickedFile(_label, handle) {
      pickerCalls += 1;
      return handle({fileName:'selected.pdf', fileBase64:'PDF'});
    },
    CitfAi:{assist(request) {
      requests.push(request);
      return new Promise(resolve => pending.push(resolve));
    }, validateDocSlot:() => []},
    docSlotMismatchText:() => false,
    // Do not leave the production timeout pending in this isolated test.
    setTimeout() {},
    itemEditCollect() {},
    save() { saves += 1; }, render() {}, toast() {}, closeModal() {},modal(html){context.UI.modal={html};},
    itemQuotationCount:()=>1,quotationBoxes:()=>'',fundingCapNotice:()=>'',fld:()=>'',esc:String,rule:()=>100,quotationReference:()=>'',
    scheduleFundingAiCheck() {},
    document:{getElementById:() => errors},
  };
  vm.createContext(context);
  const typeStart = html.indexOf('function quotationType(index)');
  const typeSource = html.slice(typeStart, html.indexOf('function itemQuotationCount', typeStart));
  const recheckStart=html.indexOf('function updateQuotationAmount(doc,item)');
  const recheckSource=html.slice(recheckStart,html.indexOf('function itemEditPreview()',recheckStart));
  vm.runInContext(typeSource + recheckSource + uploadSource + saveSource + editSource, context);
  return {context, application, item, requests, pending, errors,
    pickerCalls:() => pickerCalls, saves:() => saves};
}
const button = {dataset:{id:'app', it:'item', t:'Quotation'}};
const result = {pass:true,fields:{amount:'100'},issues:[], source:'nova-compatible', notes:'Verified'};
(async () => {
  const word=setup();await word.context.A.docUp(button,{fileName:'quotation-template.docx',fileBase64:'PDF'});
  assert.equal(word.requests.length,0,'Word templates must be exported to PDF before upload');assert.equal(word.application.docs.length,0);
  const unknown=setup(),unknownRun=unknown.context.A.docUp(button);unknown.pending.shift()({...result,source:'rules'});await unknownRun;
  assert.equal(unknown.application.docs[0].ai,'unavailable','local rules are not accepted as a completed live document check');
  const production=setup();production.context.location.hostname='site-9m48j.powerappsportals.com';
  const simulated=production.context.A.docUp(button);production.pending.shift()({...result,source:'local-stub'});await simulated;
  assert.equal(production.application.docs[0].ai,'unavailable','production rejects simulated document results');
  const duplicate=setup();duplicate.context.CitfAi.validateDocSlot=()=>[{code:'wrong_type',severity:'error',message:'Wrong document.'}];
  const repeated=duplicate.context.A.docUp(button);duplicate.pending.shift()({...result,pass:false,issues:[{code:'wrong_type',severity:'error',message:'Wrong document.'}]});await repeated;
  assert.equal(duplicate.application.docs[0].note.match(/Wrong document\./g).length,1,'document warnings are displayed once');
  const normal = setup();
  const clicked = normal.context.A.docUp(button, {type:'click', target:{}});
  assert.equal(normal.pickerCalls(), 1, 'DOM click events must open the file picker');
  assert.equal(normal.requests[0].fileBase64, 'PDF');
  normal.pending[0](result);
  await clicked;
  assert.equal(normal.application.docs[0].ai, 'ok');

  const editor = setup();
  editor.context.UI.itemEdit = {appId:'app', itemId:'item', draft:{qty:3, unit:250, plan:'Three floors', mismatchReason:''}, documents:[], reading:0};
  const upload = editor.context.A.docUp({dataset:{...button.dataset, t:'Quotation 2'}}, {fileName:'second.pdf', fileBase64:'SECOND'}, {qty:3, unit:250});
  assert.equal(editor.pickerCalls(), 0);
  assert.equal(editor.requests[0].schemaKey, 'quotation_check');
  assert.equal(editor.requests[0].currentValues.formAmount, '750', 'Use staged editor values for quotation matching');
  const liveDoc = editor.context.UI.itemEdit.documents[1];
  assert.equal(editor.application.docs.length,0,'Unsaved modal attachments must stay out of the application');
  assert.equal(editor.context.UI.itemEdit.documents[1], liveDoc);
  editor.context.A.uxItemSave(button);
  assert.match(editor.errors.textContent, /Wait for the quotation check/);
  assert.equal(editor.item.qty, 1, 'Blocked saves must not mutate item data');
  editor.pending[0]({...result,fields:{amount:'750'}});
  await upload;
  editor.context.A.uxItemSave(button);
  assert.equal(editor.item.qty, 3);
  assert.equal(editor.application.docs[0], liveDoc, 'Saving must preserve the validated document reference');
  assert.equal(liveDoc.ai, 'ok');

  const incomplete = setup();
  incomplete.context.UI.itemEdit = {appId:'app', itemId:'item', draft:{qty:2, unit:100, plan:'', mismatchReason:''}, documents:[], reading:0};
  incomplete.context.A.uxItemSave(button);
  assert.equal(incomplete.item.qty, 2, 'Incomplete draft items must remain saveable');
  assert.equal(incomplete.item.plan, '');
  assert.equal(incomplete.context.UI.itemEdit, null);

  const replaced = setup();
  replaced.context.UI.itemEdit = {appId:'app', itemId:'item', draft:{...replaced.item}, documents:[]};
  const first = replaced.context.A.docUp(button, {fileName:'old.pdf', fileBase64:'OLD'});
  const second = replaced.context.A.docUp(button, {fileName:'new.pdf', fileBase64:'NEW'});
  replaced.pending[1](result);
  await second;
  replaced.pending[0]({issues:[{severity:'error', message:'Stale failure'}]});
  await first;
  assert.equal(replaced.context.UI.itemEdit.documents[0].file, 'new.pdf');
  assert.equal(replaced.context.UI.itemEdit.documents[0].ai, 'ok');
  assert.equal(replaced.application.docs.length,0);
  const cancelled=setup();cancelled.context.UI.itemEdit={appId:'app',itemId:'item',draft:{...cancelled.item},documents:[]};
  const late=cancelled.context.A.docUp(button,{fileName:'cancel.pdf',fileBase64:'CANCEL'});cancelled.context.UI.itemEdit=null;cancelled.pending[0](result);await late;
  assert.equal(cancelled.application.docs.length,0,'Cancel discards uploads and late OCR results');
  const changed=setup();changed.context.UI.itemEdit={appId:'app',itemId:'item',draft:{...changed.item,mismatchReason:''},documents:[],reading:0};
  const old=changed.context.A.docUp(button,{fileName:'old-quantity.pdf',fileBase64:'OLD'});
  changed.context.UI.itemEdit.draft.qty=9;changed.pending[0](result);await old;
  assert.notEqual(changed.context.UI.itemEdit.documents[0].ai,'ok','An old quantity response must not pass the new quantity');
  changed.context.A.uxItemSave(button);assert.notEqual(changed.application.docs[0].ai,'ok');
  const retained=setup();retained.context.UI.itemEdit={appId:'app',itemId:'item',draft:{...retained.item,qty:9,mismatchReason:''},documents:[{type:'Quotation',itemId:'item',ai:'ok',source:'nova-compatible',quotedAmount:100,checkKey:'old'}],reading:0};
  retained.context.A.uxItemSave(button);assert.equal(retained.application.docs[0].ai,'flag','Changing a previously checked quantity re-compares retained OCR total');
  const classified=setup();classified.context.UI.itemEdit={appId:'app',itemId:'item',draft:{...classified.item,mismatchReason:''},documents:[],reading:0};
  const wrong=classified.context.A.docUp(button,{fileName:'BR.pdf',fileBase64:'BR'});
  classified.pending[0]({...result,pass:false,issues:[{field:'file',code:'wrong_type',severity:'error',message:'Business Registration is not a quotation'}]});await wrong;
  const wrongDoc=classified.context.UI.itemEdit.documents[0], fileResult=JSON.stringify(wrongDoc.fileCheck);
  assert.equal(wrongDoc.fileCheck.state,'flag');assert.equal(wrongDoc.amountCheck.state,'ok');
  classified.context.UI.itemEdit.draft.unit=200;classified.context.recheckQuotationAmounts(classified.context.UI.itemEdit);
  assert.equal(wrongDoc.amountCheck.state,'flag');assert.equal(JSON.stringify(wrongDoc.fileCheck),fileResult);assert.match(wrongDoc.note,/Business Registration/);
  classified.context.UI.itemEdit.draft.unit=100;classified.context.A.uxItemSave(button);
  assert.equal(classified.application.docs[0].amountCheck.state,'ok');assert.equal(classified.application.docs[0].ai,'flag');assert.match(classified.application.docs[0].note,/Business Registration/);
  classified.context.A.uxItemEdit(button);classified.context.UI.itemEdit.draft.mismatchReason='';
  classified.context.recheckQuotationAmounts(classified.context.UI.itemEdit);assert.equal(classified.context.UI.itemEdit.documents[0].ai,'flag','reopening cannot clear file classification');
  const valid=classified.context.A.docUp(button,{fileName:'Quotation.pdf',fileBase64:'QUOTE'});classified.pending[1]({...result,pass:false,fields:{amount:'150'},issues:[{field:'amount',code:'mismatch',severity:'error',message:'Amount mismatch'}]});await valid;
  const validDoc=classified.context.UI.itemEdit.documents[0];assert.equal(validDoc.fileCheck.state,'ok');assert.equal(validDoc.amountCheck.state,'flag');
  classified.context.UI.itemEdit.draft.unit=150;classified.context.A.uxItemSave(button);assert.equal(classified.application.docs[0].ai,'ok');
  classified.context.A.uxItemEdit(button);classified.context.recheckQuotationAmounts(classified.context.UI.itemEdit);assert.equal(classified.context.UI.itemEdit.documents[0].ai,'ok','valid file/changed amount/save/reopen retains independent clean results');
  const collectStart = html.indexOf('function itemEditCollect()');
  const collectSource = html.slice(collectStart, html.indexOf('function itemEditPreview()', collectStart));
  const listenerStart = html.indexOf("document.addEventListener('input', event =>", collectStart);
  const listenerSource = html.slice(listenerStart, html.indexOf("document.addEventListener('change', async event =>", listenerStart));
  const listeners = {}, stagedValues = {uxQty:'2', uxUnit:'100', uxPlan:'Unsaved plan', uxMismatch:'Applicant explanation'};
  const draftContext = {
    UI:{itemEdit:{draft:{}}}, Number, String,
    document:{querySelector:() => ({}), addEventListener:(name, handler) => {listeners[name] = handler;}},
    formData:() => stagedValues,
    refreshQuotationEditor() { throw new Error('Text edits should not rebuild upload inputs'); },
  };
  vm.createContext(draftContext);
  vm.runInContext(collectSource + listenerSource, draftContext);
  listeners.input({target:{name:'uxPlan', closest:() => ({})}});
  assert.equal(draftContext.UI.itemEdit.draft.plan, 'Unsaved plan', 'Capture text edits before asynchronous repaint');
  assert.equal(draftContext.UI.itemEdit.draft.mismatchReason, 'Applicant explanation');
  console.log('PASS: upload click arguments, numbered quotation checks, staged amounts, pending-save protection, document identity, late responses, and staged text preservation');
})().catch(error => {console.error(error); process.exitCode = 1;});
