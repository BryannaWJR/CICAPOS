const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const acorn = require('../.local/deploy-tools/node_modules/acorn');
const html = fs.readFileSync(path.join(__dirname, '../portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html'), 'utf8');
const declarations = new Map();
for (const [, script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  new vm.Script(script);
  for (const node of acorn.parse(script, {ecmaVersion: 'latest'}).body) {
    if (node.type === 'FunctionDeclaration') declarations.set(node.id.name, script.slice(node.start, node.end));
    if (node.type === 'VariableDeclaration') for (const entry of node.declarations) {
      if (entry.id.type === 'Identifier' && entry.init) declarations.set(entry.id.name, node.kind + ' ' + script.slice(entry.start, entry.end) + ';');
    }
  }
}
// Load save's production privacy dependencies; keep exercising its real storage write.
const names = ['KEY', 'uid', 'now', 'addDays', 'esc', 'company', 'preSubmit', 'formData', 'sanitizeRegistrationDraft', 'sanitizeRegistrationState', 'save', 'internalSeesAll', 'PORTAL_OFFICER_ACCOUNTS', 'portalOfficerRoute', 'internalIsPalOfficer', 'internalOfficerName', 'internalOfficerMatch', 'internalAssigned', 'internalOwned', 'isCommitteeRequest', 'chatHistory', 'activeChat', 'internalShell', 'internalSignIn', 'CUR', 'DEFAULT_ROUTE', 'route', 'pill', 'pad', 'fmtD', 'fmtDT', 'fld', 'bad', 'err'];
const base = names.map(name => { assert.ok(declarations.has(name), name); return declarations.get(name); }).join('\n');
const start = html.indexOf('/* Enquiries use the existing internal correspondence/browser storage contract. */');
const source = html.slice(start, html.indexOf('var INTERNAL_PORTAL_RENDER', start));
const initialTime = Date.now();
let clockTime = initialTime;
class ClockDate extends Date {
  constructor(...args) { super(...(args.length ? args : [clockTime])); }
  static now() { return clockTime; }
}
const today = new ClockDate().toISOString().slice(0, 10);
const day = offset => { const d = new ClockDate(); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
const storage = new Map(), errors = {};
const ctx = {
  S: {seq: {}, companies: {co: {nameEn: 'Caller'}}, apps: [
    {id: 'a', ref: 'APP-1', status: 'Submitted', companyId: 'co', officer: 'Mandy Chan', queries: [
      {id: 'q', field: 'Document date', q: 'Please confirm', on: day(-5), due: day(-1), ans: ''},
      {id: 'q2', field: 'Second conversation', q: 'Second question', on: day(-4), due: today, ans: ''},
      {id: 'committee', audience: 'committee', q: 'Approval', due: day(-1)},
      {id: 'answered', q: 'Already answered', ans: 'Confirmed', ansOn: day(-1)}
    ]},
    {id: 'other', ref: 'APP-2', status: 'Submitted', companyId: 'co', officer: 'Tony Lee', queries: [{id: 'private', q: 'Other officer'}]},
    {id: 'draft', ref: 'APP-3', status: 'Draft', companyId: 'co', officer: 'Mandy Chan', queries: [{id: 'draftq'}]},
    {id: 'unassigned', ref: 'APP-4', status: 'Submitted', companyId: 'co', officer: '', queries: [{id: 'unassignedq', field: 'Unassigned funding question', q: 'Funding only', due: today}]},
    {id: 'old', ref: 'APP-5', status: 'Submitted', companyId: 'co', officer: 'Mandy Chan', queries: [{id: 'oldq', q: 'Old question', due: day(-22)}]}
  ], enquiries: [], drs: [{id: 'unchanged-dr'}], tickets: [{id: 'unchanged-ticket'}], emails: []},
  UI: {internalOfficer: 'Mandy Chan', d365User: 'Mandy Chan (Funding Application Review Officer)', err: {}}, A: {}, URLSearchParams, Date: ClockDate,
  localStorage: {setItem: (k, v) => storage.set(k, v), getItem: k => storage.get(k)},
  document: {addEventListener() {}, getElementById: id => errors[id] || (errors[id] = {})},
  render() {}, closeModal() {}, go(route) { ctx.routeResult = route; }, toast(message) { ctx.toastResult = message; },
  fetch() { throw new Error('Enquiries must not call a network endpoint'); }
};
vm.createContext(ctx); vm.runInContext(base + '\n' + source, ctx);
const run = code => vm.runInContext(code, ctx);
const values = () => JSON.parse(JSON.stringify(ctx.S));
const form = (data, id) => ({dataset: {id}, closest: () => ({querySelectorAll: () => Object.entries(data).map(([name, value]) => ({name, value, type: 'text'}))})});
const before = values();
assert.equal(run('internalEnquiryRows().length'), 4);
assert.equal(run('internalEnquiryRows()[0].id'), 'sq-q');
assert.equal(run('internalEnquiryFind("sq-private")'), null);
assert.equal(run('internalEnquiryFind("sq-committee")'), null);
assert.equal(run('internalEnquiryFind("sq-answered").status'), 'Answered');
assert.deepEqual(values(), before, 'read aggregation must not change any source');
ctx.A.enqSave(form({channel: 'Phone', companyName: ' ', subject: 'x', text: 'y'}));
assert.equal(ctx.S.enquiries.length, 0);
ctx.A.enqSave(form({channel: 'bad', companyName: 'Caller', subject: 'x', text: 'y'}));
assert.equal(ctx.S.enquiries.length, 0);
ctx.A.enqSave(form({channel: 'Phone', companyName: '  Caller  ', subject: ' <img onerror=x> ', text: ' Original question '}));
const e = ctx.S.enquiries[0];
assert.equal(e.companyName, 'Caller'); assert.equal(e.subject, '<img onerror=x>'); assert.equal(e.appId, ''); assert.equal(e.status, 'Awaiting CIC');
assert.equal(JSON.parse(storage.get('cic-apos-proto-v3')).enquiries[0].id, e.id, 'uses the real save() contract');
ctx.A.enqReply(form({text: '', due: today}, e.id)); assert.equal(e.replies.length, 0);
ctx.A.enqReply(form({text: 'Reply', due: day(-1)}, e.id)); assert.equal(e.replies.length, 0);
ctx.A.enqReply(form({text: 'Reply', due: today, appId: 'other'}, e.id)); assert.equal(e.replies.length, 0);
ctx.A.enqReply(form({text: 'Reply', due: today, appId: 'draft'}, e.id)); assert.equal(e.replies.length, 0);
ctx.A.enqReply(form({text: ' Reply ', due: today, appId: 'a'}, e.id));
assert.equal(e.replies[0].text, 'Reply'); assert.equal(e.appId, 'a'); assert.equal(e.status, 'Awaiting applicant');
assert.equal(run('internalEnquiryOverdue(S.enquiries[0])'), false, 'due today is not overdue');
ctx.A.enqReply(form({text: 'Another reply', due: '', appId: ''}, e.id));
assert.equal(e.appId, ''); assert.equal(e.due, ''); assert.equal(e.status, 'Awaiting CIC');
ctx.A.enqClose({dataset: {id: e.id}}); assert.equal(e.status, 'Closed');
ctx.A.enqReply(form({text: 'Cannot reply after close', due: today}, e.id)); assert.equal(e.replies.length, 2);
const beforeReminders = values();
ctx.A.enqRemindRun();
const q = ctx.S.apps[0].queries[0];
const metadata = ctx.S.enquiryReminders['query:a:q'];
assert.equal(metadata.reminderStage, 1); assert.equal(metadata.reminders[0].kind, 'First'); assert.equal(metadata.nextDue, day(7));
assert.equal(q.due, day(-1), 'case SLA is never changed by a local reminder');
assert.match(metadata.reminders[0].channels, /local record only/);
ctx.A.enqRemindRun(); assert.equal(ctx.S.enquiryReminders['query:a:q'].reminders.length, 1, 'not duplicated before the independent next date');
clockTime += 7 * 864e5; ctx.A.enqRemindRun();
assert.equal(ctx.S.enquiryReminders['query:a:q'].reminders.length, 1, 'the next due day itself is not overdue');
clockTime += 864e5; ctx.A.enqRemindRun();
const finalMetadata = ctx.S.enquiryReminders['query:a:q'];
assert.equal(finalMetadata.reminderStage, 2); assert.equal(finalMetadata.reminders[1].kind, 'Final');
clockTime += 8 * 864e5; ctx.A.enqRemindRun(); assert.equal(finalMetadata.reminders.length, 2, 'final is recorded once');
assert.equal(ctx.S.enquiryReminders['query:old:oldq'], undefined, 'preserves reference rule for old solicited queries');
const afterReminders = values(); delete afterReminders.enquiryReminders;
assert.deepEqual(afterReminders, beforeReminders, 'the entire original queries and all unrelated stores are byte-equivalent after reminders');
clockTime = initialTime;
ctx.UI.selectedChats = {a: 'q'};
ctx.A.enqCorrespondence({dataset: {id: 'sq-q2'}});
assert.equal(ctx.routeResult, '#/p/internal/a/correspondence');
assert.equal(run('activeChat(S.apps[0]).id'), 'q2', 'second enquiry opens the second original conversation');
ctx.UI.internalOfficer = 'Tony Lee'; ctx.UI.d365User = 'Tony Lee (Funding Application Review Officer)';
assert.equal(run('internalEnquiryFind(' + JSON.stringify(e.id) + ')'), null);
ctx.A.enqClose({dataset: {id: e.id}}); assert.equal(e.status, 'Closed');
ctx.UI.internalSignedOut = true;
assert.equal(run('internalEnquiryRows().length'), 0);
ctx.A.enqSave(form({channel: 'Email', companyName: 'x', subject: 'x', text: 'x'})); assert.equal(ctx.S.enquiries.length, 1);
assert.deepEqual(ctx.S.drs, before.drs); assert.deepEqual(ctx.S.tickets, before.tickets); assert.deepEqual(ctx.S.emails, []);
assert.deepEqual(ctx.S.apps[1], before.apps[1]); assert.deepEqual(ctx.S.apps[2], before.apps[2]);
assert.deepEqual(ctx.S.apps[0].queries.slice(1), before.apps[0].queries.slice(1));
for (const [name, role, funding, signedIn] of [
  ['Kelly Lau', 'PAL Application Vetting Officer', false, true],
  ['Winnie Ho', 'Disbursement Review Officer', false, true],
  ['Eric Lam', 'Finance Department', false, true],
  ['Mandy Chan', 'Funding Application Review Officer', true, true],
  ['Tony Lee', 'Funding Application Review Officer', true, true],
  ['Peter Yip', 'Approver / Reviewer', true, true],
  ['Admin', 'Administrator', true, true],
  ['Mandy Chan', 'Funding Application Review Officer', false, false]
]) {
  ctx.S = JSON.parse(JSON.stringify(before));
  ctx.UI = {internalOfficer: name, d365User: name + ' (' + role + ')', internalSignedOut: !signedIn, err: {}, selectedChats: {unassigned: 'unchanged'}};
  ctx.S.enquiries = [
    {...JSON.parse(JSON.stringify(e)), id: 'own', owner: name, status: 'Awaiting applicant', due: day(-1), appId: ''},
    {...JSON.parse(JSON.stringify(e)), id: 'foreign', owner: 'Other Person', status: 'Awaiting CIC', appId: ''},
    {...JSON.parse(JSON.stringify(e)), id: 'linked', owner: name, status: 'Awaiting applicant', appId: 'unassigned', due: day(-1)}
  ];
  run('CUR = "#/p/internal/enquiries"');
  assert.equal(run('internalEnquiryAccess().funding'), funding, role);
  assert.equal(run('internalEnquiryApplications().some(a=>a.id==="unassigned")'), funding, role);
  assert.equal(!!run('internalEnquiryFind("sq-unassignedq")'), funding, role);
  assert.equal(!!run('internalEnquiryFind("linked")'), funding, role);
  assert.equal(!!run('internalEnquiryFind("own")'), signedIn, role);
  const list = run('internalEnquiryList()');
  assert.equal(list.includes('Unassigned funding question'), funding, role + ' list');
  assert.equal(run('internalEnquiryDetail("sq-unassignedq")').includes('Funding only'), funding, role + ' detail');
  const ownDetail = run('internalEnquiryDetail("own")');
  assert.equal(ownDetail.includes('<option value="unassigned"'), funding, role + ' link choices');
  if (!funding && signedIn) assert.ok(list.includes('>Enquiries (1)</a>'), role + ' count includes only the own unlinked enquiry');
  if (!signedIn) assert.ok(!list.includes('id="tab-enquiries"'), 'signed-out navigation is hidden');
  const roleBefore = values();
  ctx.A.enqReply(form({text: 'Attempt funding link', appId: 'unassigned', due: today}, 'own'));
  if (!funding) assert.deepEqual(values(), roleBefore, role + ' direct reply cannot link funding');
  ctx.A.enqCorrespondence({dataset: {id: 'sq-unassignedq'}});
  assert.equal(ctx.UI.selectedChats.unassigned, funding ? 'unassignedq' : 'unchanged', role + ' direct navigation');
  const appsBefore = values().apps;
  ctx.A.enqRemindRun();
  assert.deepEqual(values().apps, appsBefore, role + ' reminder never mutates any query');
  if (!funding) assert.ok(!Object.keys(ctx.S.enquiryReminders || {}).some(k => k.startsWith('query:')), role + ' direct reminder cannot touch funding metadata');
  const count = ctx.S.enquiries.length;
  ctx.A.enqSave(form({channel: 'Phone', companyName: 'Caller', subject: 'Local question', text: 'Question', appId: 'unassigned'}));
  assert.equal(ctx.S.enquiries.length, count + (signedIn ? 1 : 0), role + ' local creation');
  if (signedIn) assert.equal(ctx.S.enquiries[0].appId, '', role + ' creation stays unlinked');
  ctx.A.enqClose({dataset: {id: 'linked'}});
  if (!funding) assert.equal(ctx.S.enquiries.find(x => x.id === 'linked').status, 'Awaiting applicant', role + ' direct close cannot touch funding');
  if (!signedIn) {
    ctx.A.enqNew(); ctx.A.enqClose({dataset: {id: 'own'}});
    ctx.UI.enqStatus = 'unchanged'; ctx.UI.enqOwner = 'unchanged'; ctx.UI.enqQuery = 'unchanged';
    ctx.A.enqFilter({dataset: {key: 'enqStatus'}, value: 'Closed'}); ctx.A.enqClear();
    assert.equal(ctx.UI.enqStatus, 'unchanged'); assert.equal(ctx.UI.enqOwner, 'unchanged'); assert.equal(ctx.UI.enqQuery, 'unchanged');
    assert.deepEqual(values(), roleBefore, 'every signed-out action is read-only');
  }
}
const epoch = Date.parse('2030-01-01T00:00:00Z');
const dateAt = offset => new Date(epoch + offset * 864e5).toISOString().slice(0, 10);
const advance = offset => { clockTime = epoch + offset * 864e5; };
function reminderScenario(queries = []) {
  advance(0);
  ctx.UI = {internalOfficer: 'Mandy Chan', d365User: 'Mandy Chan (Funding Application Review Officer)', err: {}};
  ctx.S = {seq: {}, companies: {co: {nameEn: 'Caller'}}, apps: queries.length ? [{id: 'timeline', ref: 'APP-TIME', status: 'Submitted', officer: 'Mandy Chan', companyId: 'co', queries}] : [], enquiries: [], drs: [{id: 'original-dr'}], tickets: [{id: 'original-ticket'}], emails: []};
}
function scan() {
  const beforeScan = values(); delete beforeScan.enquiryReminders;
  ctx.A.enqRemindRun();
  const afterScan = values(); delete afterScan.enquiryReminders;
  assert.deepEqual(afterScan, beforeScan, 'every scan preserves the whole original query/enquiry and unrelated storage');
}
function localQuestion(due) {
  ctx.A.enqSave(form({channel: 'Phone', companyName: 'Caller', subject: 'Reminder timeline', text: 'Original question'}));
  const record = ctx.S.enquiries[0];
  ctx.A.enqReply(form({text: 'Please respond by the deadline', due: dateAt(due), appId: ''}, record.id));
  return record;
}
const metaFor = record => ctx.S.enquiryReminders?.['enquiry:' + record.id];
reminderScenario();
const extended = localQuestion(1);
advance(2); scan();
assert.equal(metaFor(extended).reminderStage, 1); assert.equal(metaFor(extended).nextDue, dateAt(9));
const firstHistory = JSON.parse(JSON.stringify(metaFor(extended).reminders[0]));
advance(10); // The historical reminder date is yesterday when the officer extends the deadline.
ctx.A.enqReply(form({text: 'Reply deadline extended by ten days', due: dateAt(20), appId: ''}, extended.id));
assert.equal(run('internalEnquiryDisplay(S.enquiries[0]).nextReminderDue'), dateAt(20));
scan(); scan(); assert.equal(metaFor(extended).reminderStage, 1, 'extension must not spend Final against the expired historical schedule');
advance(19); scan(); assert.equal(metaFor(extended).reminders.length, 1);
advance(20); scan(); clockTime += 86399000; scan(); assert.equal(metaFor(extended).reminders.length, 1, 'new reply due date is inclusive through the end of that UTC day');
advance(21); scan(); scan(); assert.equal(metaFor(extended).reminderStage, 2); assert.equal(metaFor(extended).reminders[1].kind, 'Final');
assert.deepEqual(JSON.parse(JSON.stringify(metaFor(extended).reminders[0])), firstHistory, 'extension preserves the first reminder history');
ctx.A.enqReply(form({text: 'Another deadline after Final', due: dateAt(30), appId: ''}, extended.id));
advance(31); scan(); assert.equal(metaFor(extended).reminders.length, 2, 'replying never resets or duplicates a completed Final stage');
console.log('PASS timeline: real enqSave/enqReply → First → expired historical nextDue → enqReply extension → repeat/boundary scans → Final after the new deadline; no metadata edited by the test');

reminderScenario();
const shortened = localQuestion(1);
advance(2); scan();
advance(3); ctx.A.enqReply(form({text: 'Extend first', due: dateAt(20), appId: ''}, shortened.id));
advance(4); ctx.A.enqReply(form({text: 'Shorten to day five', due: dateAt(5), appId: ''}, shortened.id));
assert.equal(run('internalEnquiryDisplay(S.enquiries[0]).nextReminderDue'), dateAt(9), 'shortening the reply date does not bypass the seven-day reminder interval');
advance(6); scan(); advance(9); scan(); assert.equal(metaFor(shortened).reminders.length, 1);
advance(10); scan(); scan(); assert.equal(metaFor(shortened).reminders.length, 2);

reminderScenario();
const stopped = localQuestion(1);
advance(2); scan();
advance(10); ctx.A.enqReply(form({text: 'CIC will review; no applicant reply needed', due: '', appId: ''}, stopped.id));
scan(); assert.equal(metaFor(stopped).reminders.length, 1); assert.equal(run('internalEnquiryDisplay(S.enquiries[0]).nextReminderDue'), '');
ctx.A.enqReply(form({text: 'New reply date', due: dateAt(12), appId: ''}, stopped.id));
ctx.A.enqClose({dataset: {id: stopped.id}}); advance(13); scan(); scan(); assert.equal(metaFor(stopped).reminders.length, 1, 'closing blocks Final while retaining history');
console.log('PASS timeline: shortened deadline respects the reminder interval; reply without due date, closure, and repeated scans cannot generate an invalid Final');

const originalQuery = {id: 'age', field: 'Original SLA', q: 'Original question', due: dateAt(0), on: dateAt(-1), ans: '', messages: [{role: 'officer', text: 'Original message', on: dateAt(-1)}], reviewed: false};
reminderScenario([JSON.parse(JSON.stringify(originalQuery))]);
const originalSources = values();
advance(18); scan();
const queryMeta = () => ctx.S.enquiryReminders?.['query:timeline:age'];
assert.equal(queryMeta().reminderStage, 1); assert.equal(queryMeta().nextDue, dateAt(25));
scan(); assert.equal(queryMeta().reminders.length, 1);
advance(25); scan(); clockTime += 86399000; scan(); assert.equal(queryMeta().reminders.length, 1, 'day 25 is the inclusive follow-up due date');
advance(26); scan(); scan(); assert.equal(queryMeta().reminderStage, 2); assert.equal(queryMeta().reminders[1].kind, 'Final');
const afterTimeline = values(); delete afterTimeline.enquiryReminders;
assert.deepEqual(afterTimeline, originalSources, 'query due/messages/reviewed and the entire original store stay unchanged through day 26');

reminderScenario([JSON.parse(JSON.stringify(originalQuery))]);
advance(22); scan(); advance(26); scan(); assert.equal(ctx.S.enquiryReminders, undefined, 'an initially over-21-day old query never starts a reminder sequence');
reminderScenario([JSON.parse(JSON.stringify(originalQuery))]);
advance(18); scan();
ctx.S.apps[0].queries[0].ans = 'Applicant responded'; // Raw original input state after a response, not a reminder metadata edit.
advance(26); scan(); assert.equal(queryMeta().reminders.length, 1, 'answered solicited query cannot receive Final');
console.log('PASS timeline: original due+18 First → due+25 inclusive boundary → due+26 Final; initial >21-day scan skipped; answered query stops; whole original query/store deepEqual except independent metadata');
console.log('PASS: production functions and original formData/save; PAL/disbursement/finance/funding/reviewer/admin/signed-out role matrix across list/detail/count/options/direct actions; independent reminder metadata with whole query/store deepEqual; precise second-conversation navigation; create/reply/link/date/close and no seeds/network');
