'use strict';
// ============================================================================
// test/ui-097-settings-panel-saves.test.js — UI-097
//   العيب (صف ٣٠٤٨ في «كل البنود — مرتب»): زرار حفظ واحد في نص الصفحة بيحفظ لوحات مش بتاعته —
//   «معادلة التسعير» و«الإجازة العارضة» كانوا بيتحفظوا بالزرار اللي فوق، فكانوا بيتأثروا بأي حفظ تاني.
//   الفحص: بيشغّل شاشة الإعدادات الحقيقية (pageSettings) في DOM ويدوس كل زرار لوحدة:
//     ١) لوحة «معادلة التسعير» ليها زرار حفظ بيبعت مفاتيحها هي بس.
//     ٢) لوحة «الإجازة العارضة» ليها زرار حفظ بيبعت مفتاحها هي بس.
//     ٣) الزرار الكبير مابقاش يبعت مفاتيح اللوحتين دول.
//   التشغيل: node test/ui-097-settings-panel-saves.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const SETTINGS = {
  vat_rate: 14, wht_client_rate: 0.01, wht_supplier_rate: 0.01, alert_days: 30, credit_warn: 0.7,
  company_name: 'ديزل', brand_name: 'ديزل', company_address: 'القاهرة', company_phone: '0100', company_tax_id: '', company_cr: '',
  commission_pct: 0.07, commission_base: 'client', admin_fee_pct: 0.03, paper_bol_fee: 250, quote_cancel_minutes: 30, quote_valid_days: 7,
  pricing_factor: 1, truck_type_factor: {}, casual_leave_cap: 6, otp_channel: 'email', ai_staff_block: [], gl_approve_limit: 10000,
  price_component_bearers: {}, waybill_terms: '', agreement_terms: '', sales_enabled: false, truck_photos_required: false, driver_gate: false
};
const LISTS = { trip_types: ['نقل محلي', 'نقل دولي'], truck_types: ['تريلا', 'نقلة'], weight_ranges: [{ label: '٣٠ طن', tons: 30 }] };
const META = { user: { name: 'مدير', username: 'qa.admin', role: 'admin', is_owner: true }, entities: {}, lists: LISTS, features: {}, settings: SETTINGS, kinds: {}, attach: { kinds: ['قلاب', 'تريلا'] }, is_test_env: false, roles: ['admin'] };

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/#/settings', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => {
  const url = String(u); const body = o && o.body ? (() => { try { return JSON.parse(o.body); } catch (e) { return {}; } })() : null;
  calls.push({ url, method: (o && o.method) || 'GET', body });
  let out = {};
  if (/\/meta/.test(url)) out = META;
  else if (/settings/.test(url) && (o && o.method) === 'PUT') out = { ok: true };
  else out = {};
  return { ok: true, status: 200, json: async () => out, text: async () => JSON.stringify(out) };
};
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };

const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const tick = (ms) => run(`(async () => { await new Promise((r) => setTimeout(r, ${ms})); })()`);
const putCalls = () => calls.filter((c) => /settings/.test(c.url) && c.method === 'PUT');

(async () => {
  await tick(40);
  run(`S.meta = ${JSON.stringify(META)};`);
  try { run('pageSettings(document.querySelector("#main"))'); } catch (e) { console.log('STACK: ' + String(e && e.stack).split('\n').slice(0, 5).join(' | ')); ok(false, '١) شاشة الإعدادات بترسم', e && e.message); }
  await tick(150);
  const main = w.document.querySelector('#main');
  ok(String(main.textContent).indexOf('معادلة التسعير') >= 0, '١) شاشة الإعدادات فيها لوحة «معادلة التسعير»');

  // ١) زرار حفظ لوحة معادلة التسعير
  const priceBtn = Array.from(main.querySelectorAll('button')).find((b) => /حفظ معادلة التسعير/.test(b.textContent || ''));
  ok(!!priceBtn, '٢) لوحة «معادلة التسعير» ليها زرار حفظ لوحدها', Array.from(main.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).filter(Boolean).slice(0, 14).join(' | '));
  const before = putCalls().length;
  if (priceBtn) priceBtn.click();
  await tick(150);
  const pricePut = putCalls().slice(before).pop();
  ok(!!pricePut, '٣) الضغط على «حفظ معادلة التسعير» بعت نداء حفظ');
  const pKeys = pricePut ? Object.keys(pricePut.body).sort() : [];
  ok(pKeys.join(',') === 'pricing_factor,truck_type_factor', '٤) بيبعت مفاتيح اللوحة دي بس (المعامل العام + معاملات الأنواع)', pKeys.join(','));
  ok(pKeys.indexOf('casual_leave_cap') < 0 && pKeys.indexOf('company_name') < 0, '٥) ومابيبعتش مفاتيح لوحات تانية', pKeys.join(','));

  // ٢) زرار حفظ لوحة الإجازة العارضة
  const leaveBtn = Array.from(main.querySelectorAll('button')).find((b) => /حفظ الإجازة العارضة/.test(b.textContent || ''));
  ok(!!leaveBtn, '٦) لوحة «الإجازة العارضة» ليها زرار حفظ لوحدها');
  const before2 = putCalls().length;
  if (leaveBtn) leaveBtn.click();
  await tick(150);
  const leavePut = putCalls().slice(before2).pop();
  const lKeys = leavePut ? Object.keys(leavePut.body) : [];
  ok(lKeys.join(',') === 'casual_leave_cap', '٧) بيبعت مفتاح الإجازة العارضة بس', lKeys.join(','));

  // ٣) الزرار الكبير مابقاش يبعت مفاتيح اللوحتين
  const bigBtn = Array.from(main.querySelectorAll('button')).find((b) => /^\s*حفظ\s*$/.test(b.textContent || ''));
  ok(!!bigBtn, '٨) الزرار الكبير «حفظ» موجود');
  const before3 = putCalls().length;
  if (bigBtn) bigBtn.click();
  await tick(250);
  const bigPut = putCalls().slice(before3).pop();
  ok(!!bigPut, '٩) الزرار الكبير بعت نداء حفظ');
  const bKeys = bigPut ? Object.keys(bigPut.body) : [];
  ok(bKeys.indexOf('pricing_factor') < 0 && bKeys.indexOf('truck_type_factor') < 0 && bKeys.indexOf('casual_leave_cap') < 0,
    '١٠) الزرار الكبير مابقاش يبعت مفاتيح «معادلة التسعير» ولا «الإجازة العارضة»', bKeys.filter((k) => /pricing_factor|truck_type_factor|casual_leave_cap/.test(k)).join(','));
  ok(bKeys.indexOf('company_name') >= 0, '١١) ولسه بيحفظ لوحته هو (بيانات الشركة مثلاً)', bKeys.slice(0, 6).join(','));

  console.log('\nUI-097: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
