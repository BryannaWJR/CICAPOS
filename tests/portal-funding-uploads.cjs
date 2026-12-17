const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html'), 'utf8');
const start = html.indexOf('  A.docUp = function (el, pickedFile, itemValues)');
const uploadSource = html.slice(start, html.indexOf('  A.docBlur = function', start));
const saveStart = html.lastIndexOf('A.uxItemSave = function (el)');
const saveSource = html.slice(saveStart, html.indexOf("document.addEventListener('input'", saveStart));
function setup() {
  const item = {id:'item', type:'PA', qty:1, unit:100, plan:'Original'};
  const application = {id:'app', companyId:'company', items:[item], docs:[], ref:'APP-TEST'};
  const requests = [], pending = [], errors = {textContent:''};
  let pickerCalls = 0, saves = 0;
  const context = {
    A:{}, UI:{}, Promise, Number,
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
    save() { saves += 1; }, render() {}, toast() {}, closeModal() {},
    scheduleFundingAiCheck() {},
    document:{getElementById:() => errors},
  };
  vm.createContext(context);
  const typeStart = html.indexOf('function quotationType(index)');
  const typeSource = html.slice(typeStart, html.indexOf('function itemQuotationCount', typeStart));
  vm.runInContext(typeSource + uploadSource + saveSource, context);
  return {context, application, item, requests, pending, errors,
    pickerCalls:() => pickerCalls, saves:() => saves};
}
const button = {dataset:{id:'app', it:'item', t:'Quotation'}};
const result = {issues:[], source:'nova-test', notes:'Verified'};
(async () => {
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
  const liveDoc = editor.application.docs[0];
  assert.equal(editor.context.UI.itemEdit.documents[1], liveDoc);
  editor.context.A.uxItemSave(button);
  assert.match(editor.errors.textContent, /Wait for the quotation check/);
  assert.equal(editor.item.qty, 1, 'Blocked saves must not mutate item data');
  editor.pending[0](result);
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
  replaced.context.UI.itemEdit = {appId:'app', itemId:'item', documents:[]};
  const first = replaced.context.A.docUp(button, {fileName:'old.pdf', fileBase64:'OLD'});
  const second = replaced.context.A.docUp(button, {fileName:'new.pdf', fileBase64:'NEW'});
  replaced.pending[1](result);
  await second;
  replaced.pending[0]({issues:[{severity:'error', message:'Stale failure'}]});
  await first;
  assert.equal(replaced.application.docs[0].file, 'new.pdf');
  assert.equal(replaced.application.docs[0].ai, 'ok');
  assert.equal(replaced.context.UI.itemEdit.documents[0], replaced.application.docs[0], 'Late results must not replace the newest upload');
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
