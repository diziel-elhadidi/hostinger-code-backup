'use strict';
// ============================================================================
// test/party-email-card-1231.test.js — UJ-PARTY-EMAIL
//   الشكوى: كارت الطرف مش بيعرض «بريد: …» رغم إن العمود موجود.
//   الفحص: بيشغّل شاشة الطرف الحقيقية (pageParty) في DOM، بيرجّع طرف من الـAPI
//   فيه بريد، وبيقرا النص المعروض فعلًا. لو البريد مش ظاهر، التيست بيسقط.
//   التشغيل: node test/party-email-card-1231.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 45000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const EMAIL = 'qa.party@diziel.test';
const PARTY = {
  party: {
    code: 'CL-0001', name: 'شركة الاختبار', type: 'عميل', status: 'نشط',
    phone: '01000000000', email: EMAIL, contact: 'محمد', balance: 0, last_op: '', notes: ''
  },
  // نفس شكل partyOverview في extras.js:154 (المفاتيح اللي الشاشة بتقراها)
  is_client: true, health: null, last_op: '', rating: null,
  offers: [], operations: [], ops_total: 0, ops_active: 0, trucks: [], drivers: [],
  interactions: null, tasks: [], statement: null, attachments: 0
};
const META = {
  user: { name: 'مدير', username: 'qa.admin', role: 'admin', is_owner: true, id: 1, prefs: {} },
  entities: { parties: { read: ['admin'], can: { read: true, update: true }, fields: [] } },
  lists: { trip_types: [], truck_types: [], weight_ranges: [] }, features: {}, settings: { company_name: 'ديزل' },
  kinds: {}, attach: { kinds: [] }, is_test_env: false, roles: ['admin'], app: ''
};

const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>',
  { url: 'https://dashboard.diziel.app/#/clients/CL-0001', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async (u) => {
  const url = String(u);
  const out = /party360/.test(url) ? PARTY : /meta/.test(url) ? META : {};
  return { ok: true, status: 200, json: async () => out, text: async () => JSON.stringify(out) };
};
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await new Promise((r) => setTimeout(r, 60));
  run(`S.meta = ${JSON.stringify(META)};`);
  try { run(`pageParty(document.querySelector('#main'), 'CL-0001').catch(e=>{window.__err=String(e&&e.stack||e);});`); } catch (e) { ok(false, '٠) شاشة الطرف بترسم', e && e.message); }
  await new Promise((r) => setTimeout(r, 350));
  const main = w.document.querySelector('#main');
  const text = String(main.textContent || '');
  const err = run('window.__err || ""'); if (err) console.log('STACK: ' + String(err).split('\n').slice(0,3).join(' | '));
  ok(text.length > 0, '١) الشاشة اترسمت', text.length);
  ok(text.indexOf(EMAIL) >= 0, '٢) البريد نفسه ظاهر على الشاشة', text.slice(0, 160));
  ok(/بريد\s*:/.test(text), '٣) اللافتة «بريد:» ظاهرة جنبه', text.slice(0, 160));
  ok(/تليفون\s*:/.test(text), '٤) التليفون ظاهر زي الأول (مفيش كسر)', text.slice(0, 160));
  console.log(`\nPARTY-EMAIL-CARD: ${pass} ✓ / ${fail} ✗`);
  process.exit(fail ? 1 : 0);
})();
