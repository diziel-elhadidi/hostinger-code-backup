'use strict';
// ============================================================================
// test/def-062-duplicate-definitions.test.js — DEF-062 (٣١ ديسمبر ٢٠٢٦)
//   العيب: اسمين متعرّفين مرتين — pageCargoTypes في public/app.js وruleOf في refundrule.js.
//   التعريف التاني بيغطي على الأول، فشاشة الستاف كانت بتفتح شاشة العميل، وقاعدة الإلغاء
//   القديمة (قبل «العربية اتحركت؟») كانت هي الشغالة.
//   الفحص: (١) كل اسم معرّف مرة واحدة  (٢) الشاشتين بيرندروا حاجتين مختلفين فعلًا
//   (٣) ruleOf الباقية بتحسب بقاعدة «متحركتش ⇒ مفيش رسوم».
//   التشغيل: node test/def-062-duplicate-definitions.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const REF = fs.readFileSync(path.join(ROOT, 'refundrule.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 150) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const count = (src, re) => (src.match(re) || []).length;
ok(count(APP, /(?:async\s+)?function\s+pageCargoTypes\s*\(/g) === 1, '١) pageCargoTypes معرّفة مرة واحدة في app.js', count(APP, /(?:async\s+)?function\s+pageCargoTypes\s*\(/g));
ok(count(APP, /(?:async\s+)?function\s+portalCargoTypes\s*\(/g) === 1, '٢) portalCargoTypes (شاشة العميل) معرّفة مرة واحدة', count(APP, /(?:async\s+)?function\s+portalCargoTypes\s*\(/g));
ok(count(REF, /function\s+ruleOf\s*\(/g) === 1, '٣) ruleOf معرّفة مرة واحدة في refundrule.js', count(REF, /function\s+ruleOf\s*\(/g));

// ٤) الشاشتين بيرندروا حاجتين مختلفين (مفيش تغطية)
const CARGO = { cargo: [{ code: 'C1', name_ar: 'حديد', name_en: 'Steel', trucks: [], trailers: [] }], trailers: [] };
const CT = { custom: ['أسمنت'] };
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/#/cargotypes', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async (u) => { const s = String(u); const b = /portal\/cargo-types/.test(s) ? CT : (/cargo/.test(s) ? CARGO : {}); return { ok: true, status: 200, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b) }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(APP, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60));
    S.meta = { user: { name: 'مدير', role: 'admin', finance: true }, settings: {}, entities: {} };
    const h1 = document.createElement('div'); h1.id = 'host-staff'; document.body.append(h1);
    await pageCargoTypes(h1);
    const h2 = document.createElement('div'); h2.id = 'host-client'; document.body.append(h2);
    await portalCargoTypes(); })()`).catch((e) => { console.log('ERR ' + e.message); });
  const staffTxt = (w.document.querySelector('#host-staff') || {}).textContent || '';
  const clientTxt = (w.document.body.textContent || '');
  ok(/أنواع البضاعة/.test(staffTxt), '٤) شاشة الستاف بترسم جدول أنواع البضاعة (مش شاشة العميل)', staffTxt.slice(0, 90));
  ok(/أنواع بضاعتي/.test(clientTxt), '٥) شاشة العميل بترسم «أنواع بضاعتي»', clientTxt.slice(0, 90));
  ok(/أسمنت/.test(clientTxt), '٦) شاشة العميل بتعرض أنواع العميل المحفوظة', '');

  // ٧) ruleOf الباقية = قاعدة «العربية اتحركت؟»
  const R = require('../refundrule');
  const notMoved = R.ruleOf({ code: 'OP-T', cancel_fee: 100, cancel_fee_state: '', _paid: 1000, _moved: false });
  const moved = R.ruleOf({ code: 'OP-T', cancel_fee: 100, cancel_fee_state: '', _paid: 1000, _moved: true });
  ok(notMoved.mode === 'full' && notMoved.refund === 1000 && notMoved.fee_kept === 0, '٧) عربية متحركتش ⇒ رد كامل ومفيش رسوم (القاعدة الجديدة)', JSON.stringify(notMoved));
  ok(moved.mode === 'balance' && moved.refund === 900 && moved.fee_kept === 100, '٨) عربية اتحركت + رسوم ⇒ رصيد ورسوم محتجزة', JSON.stringify(moved));
  ok(notMoved.moved === false && moved.moved === true, '٩) الرد فيه moved (ده اللي يثبت إن التعريف القديم اتشال)', JSON.stringify([notMoved.moved, moved.moved]));

  console.log('\nDEF-062: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
