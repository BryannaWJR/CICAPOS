// Run: node tests/d365-ticket-dates.cjs (Acorn: existing .local/deploy-tools).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const acorn = require('../.local/deploy-tools/node_modules/acorn');
const html = fs.readFileSync(path.join(__dirname, '../solution/CICAPOS/src/WebResources/cicapos_d365ops.html'), 'utf8');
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
const names = ['esc', 'pad', 'fmtD', 'fmtDT', 'TK_SLA_DAYS', 'tkLast', 'tkTime', 'tkDate', 'tkUpdated', 'tkNewest', 'tkOldest', 'tkAge', 'tks', 'tkCase', 'tkStaffCaseLink', 'tkRows', 'tkBlock', 'grid', 'dTickets', 'dTicket', 'vMessages','opsQueryVisible','opsQueryScope','opsQueryIdentity','opsQueryParent','opsQueryCoiAllowed','opsRelated','palUserId'];
const company = {id: 'co', nameEn: 'Fixture Company', contact: {name: 'Applicant', email: 'fixture@example.com'}};
const application = {id: 'app', ref: 'APP-FIXTURE', status: 'Submitted'};
const ctx = vm.createContext({
  S: {tickets: [], apps: [], drs: [{id: 'dr', appId: 'app', ref: 'DR-FIXTURE'}]}, UI: {sel: {}},
  now: () => new Date('2026-12-18T00:00:00Z'), app: () => application,
  dr: id => ctx.S.drs.find(d => d.id === id), company: () => company, myCo: () => company,
  needLogin: () => false, pPage: (key, body) => body, dShell: (key, cmd, body) => cmd + body,
  C: () => '', SEP: '', viewHead: x => x, nb: (key, text) => text, dot: x => x, pill: x => x,
  formHead: title => title, sec: (title, body) => title + body, kv: () => '', fld: () => '', err: () => '', ico: () => '',
  fetch() { throw new Error('No network allowed'); }
});
vm.runInContext(names.map(name => { assert.ok(declarations.has(name), name); return declarations.get(name); }).join('\n'), ctx);
const run = code => vm.runInContext(code, ctx);
const message = (on, extra = {}) => ({on, from: 'applicant', by: 'Applicant', text: 'Public question', ...extra});
const ticket = (id, msgs, status = 'Awaiting CIC', extra = {}) => ({id, ref: id, subject: 'Subject ' + id, companyId: 'co', caseId: 'app', caseType: 'Application', status, msgs, ...extra});
const ids = markup => [...markup.matchAll(/href="#\/d\/ticket\/([^"/]+)"/g)].map(m => m[1]);

// The original comparator throws exactly the reported exception with five live-shaped rows.
ctx.S.tickets = Array.from({length: 5}, (_, i) => ticket('LIVE-' + i, [{on: null, by: 'Applicant', text: 'Sanitized question ' + i}], 'Awaiting CIC', {caseType: 'Funding', companyId: null}));
assert.throws(() => ctx.S.tickets.slice().sort((x, y) => x.msgs[0].on.localeCompare(y.msgs[0].on)), /Cannot read properties of null \(reading 'localeCompare'\)/);
const before = JSON.stringify(ctx.S);
const live = run('dTickets()');
assert.deepEqual(ids(live), ctx.S.tickets.map(t => t.id));
assert.doesNotMatch(live, /NaN|Invalid Date|#C50F1F|\d+ d<\/span>/);
for (const t of ctx.S.tickets) assert.match(run(`dTicket(${JSON.stringify(t.id)})`), /Sanitized question/);
assert.equal(JSON.stringify(ctx.S), before, 'list/detail reads preserve live-shaped records');

ctx.S.tickets = [
  ticket('null', [message(null)]), ticket('old', [message('2026-12-10T00:00:00Z')]),
  ticket('new', [message('2026-12-17T00:00:00Z')]), ticket('invalid', [message('not-a-date')]),
  ticket('closed-new', [message('2026-12-18T00:00:00Z')], 'Closed'),
  ticket('other-null', [message(null)], 'Awaiting applicant'),
  ticket('reply', [message('2026-12-15T00:00:00Z'), message(null, {from: 'cic', text: 'Undated reply'})]),
  ticket('private', [message('2030-01-01', {internal: true, text: 'SECRET'})]),
  ticket('empty', []), ticket('missing', undefined), ticket('other-old', [message('2026-12-09')], 'Awaiting applicant')
];
const snapshot = JSON.stringify(ctx.S);
assert.deepEqual(ids(run('dTickets()')), ['old', 'reply', 'new', 'null', 'invalid', 'private', 'empty', 'missing', 'other-old', 'closed-new', 'other-null'], 'D365 retains Awaiting CIC first, then oldest known date first within each group, unknowns last');
assert.deepEqual(ids(run('tkRows(S.tickets, "#/d/ticket/")')), ['closed-new', 'new', 'reply', 'old', 'other-old', 'null', 'invalid', 'other-null', 'private', 'empty', 'missing'], 'linked lists retain newest known date first, unknowns last');
assert.equal(run('tkDate(null)'), '—');
assert.equal(run('tkDate("not-a-date")'), '—');
for (const date of ['2026-02-30T10:00:00Z', '2026-02-29', '2100-02-29T10:00:00+08:00', '2026-04-31T00:00:00-04:00', '2026-00-10', '2026-13-10', '2026-12-00',
  '2026/02/30', ' 2026-02-30 ', '\t2026-02-30T10:00:00Z\n', ' 2026/02/30 ', '2026/12/18',
  '2026-12-18 trailing', '2026-12-18 10:00:00', '2026-12-18T10:00:00', '2026-12-18T24:00:00Z', '2026-12-18T10:60:00Z', '2026-12-18T10:00:60Z', '2026-12-18T10:00:00+08:60']) {
  ctx.badDate = ticket('calendar-invalid', [message(date)]);
  assert.equal(run('tkTime(badDate.msgs[0].on)'), null, date);
  assert.equal(run('tkDate(badDate.msgs[0].on)'), '—', date);
  assert.equal(run('tkAge(badDate)'), null, date);
  assert.equal(run('tkUpdated(badDate)'), null, 'impossible dates cannot become sort timestamps');
  ctx.S.tickets.push(ctx.badDate);
  assert.equal(ids(run('dTickets()')).filter(id => !id.startsWith('closed-') && !id.startsWith('other-')).at(-1), 'calendar-invalid');
  assert.equal(ids(run('tkRows(S.tickets, "#/d/ticket/")')).at(-1), 'calendar-invalid');
  ctx.S.tickets.pop();
}
for (const date of ['2026-12-18', '2026-12-18T10:00:00Z', '2026-12-18T10:00:00.123Z', '2026-12-18T10:00:00.1234567Z', '2026-12-18T10:00:00+08:00', '2026-12-18T10:00:00-04:00', '2024-02-29T10:00:00Z', '2000-02-29', ' 2024-02-29 ', '\t2026-12-18T10:00:00.123+08:00\n', new Date('2026-12-18').toISOString()]) {
  ctx.validDate = date;
  assert.equal(run('tkTime(validDate)'), Date.parse(date.trim()), date);
  assert.notEqual(run('tkDate(validDate)'), '—', date);
  assert.doesNotMatch(run('tkDate(validDate)'), /NaN|Invalid Date/, 'display uses the same validated timestamp');
}
assert.equal(run('tkAge(S.tickets.find(t => t.id === "old"))'), 8);
assert.match(run('dTickets()'), /#C50F1F/);
for (const id of ['null', 'invalid', 'reply', 'private', 'empty', 'missing']) {
  assert.equal(run(`tkAge(S.tickets.find(t => t.id === "${id}"))`), null);
  assert.doesNotMatch(run(`dTicket("${id}")`), /NaN|Invalid Date/);
  assert.doesNotThrow(() => run(`vMessages("${id}")`));
}
assert.equal(run('tkUpdated(S.tickets.find(t => t.id === "reply"))'), Date.parse('2026-12-15T00:00:00Z'));
assert.equal(run('tkLast(S.tickets.find(t => t.id === "reply")).on'), null, 'fallback never dates the reply');
assert.equal(run('tkUpdated(S.tickets.find(t => t.id === "private"))'), null);
ctx.fallback = ticket('fallback', [message('2026-12-11T00:00:00Z'), message('2030-01-01', {internal: true}), message('invalid', {from: 'cic'})]);
assert.equal(run('tkUpdated(fallback)'), Date.parse('2026-12-11T00:00:00Z'), 'invalid latest reply skips later internal-note date');
assert.equal(run('tkAge(fallback)'), null);
assert.equal(run('tkDate(tkLast(fallback).on)'), '—');
ctx.unordered = ticket('unordered', [message('2026-12-17'), message('2026-12-14'), message('2030-02-30T10:00:00Z'), message(null, {from: 'cic'}), message('2030-01-01', {internal: true})]);
ctx.middle = ticket('middle', [message('2026-12-16')]);
assert.equal(run('tkUpdated(unordered)'), Date.parse('2026-12-17'), 'undated reply fallback uses maximum valid public timestamp, independent of array order');
assert.equal(run('tkLast(unordered).on'), null);
assert.equal(run('tkAge(unordered)'), null);
assert.equal(run('tkDate(tkLast(unordered).on)'), '—');
assert.equal(run('[unordered, middle].sort(tkNewest)[0].id'), 'unordered');
assert.equal(run('[unordered, middle].sort(tkOldest)[0].id'), 'middle');
ctx.datedLast = ticket('dated-last', [message('2026-12-17'), message('2026-12-14')]);
assert.equal(run('tkUpdated(datedLast)'), Date.parse('2026-12-14'), 'known latest public reply retains its own date even with unordered earlier messages');
ctx.offsets = [ticket('earlier', [message('2026-12-18T00:00:00+08:00')]), ticket('later', [message('2026-12-17T18:00:00Z')])];
assert.equal(run('offsets.slice().sort(tkNewest)[0].id'), 'later', 'compare instants rather than date string order');
assert.equal(run('offsets.slice().sort(tkOldest)[0].id'), 'earlier', 'D365 compares instants in the opposite direction');
ctx.unknown = ticket('unknown', [message(null)]);
for (const comparator of ['tkOldest', 'tkNewest']) {
  assert.equal(run(`${comparator}(unknown, offsets[0])`), 1, 'unknown sorts after known in either direction');
  assert.equal(run(`${comparator}(offsets[0], unknown)`), -1);
  assert.equal(run(`${comparator}(unknown, unknown)`), 0);
}
assert.doesNotMatch(run('tkRows(S.tickets, "#/d/ticket/")'), /SECRET|2030/);
assert.doesNotMatch(run('vMessages("private")'), /SECRET|2030/);
assert.match(run('dTicket("private")'), /SECRET/, 'officers retain internal notes');
assert.match(run('tkBlock({id:"app"})'), /Subject null/);
ctx.S.tickets.push(ticket('dr-null', [message(null)], 'Awaiting CIC', {caseType: 'Disbursement', caseId: 'dr'}));
assert.match(run('tkBlock({id:"app"}, "dr")'), /dr-null/);
assert.match(run('dTicket("dr-null")'), /Public question/);
ctx.S.tickets.pop();
// Portal read receipts are an existing local behavior; only those may have changed.
for (const t of ctx.S.tickets) for (const m of t.msgs || []) delete m.read;
assert.equal(JSON.stringify(ctx.S), snapshot);
ctx.S.tickets = [];
assert.match(run('dTickets()'), /No tickets/);
assert.match(run('tkRows([], "#/d/ticket/")'), /No messages yet/);
console.log('PASS: D365 ticket null dates, priority/date order, unknown ages, undated replies, privacy, details and empty lists; all scripts compile.');
