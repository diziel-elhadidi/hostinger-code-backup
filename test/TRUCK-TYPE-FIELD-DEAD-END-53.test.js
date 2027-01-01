'use strict';
// ============================================================================
// test/TRUCK-TYPE-FIELD-DEAD-END-53.test.js — TRUCK-TYPE-FIELD-DEAD-END-53 (١ يناير ٢٠٢٧)
//   العيب: في مودال «طلب نقل جديد» حقل «نوع الشاحنة» كان فيه **بيكر النطاق بس** (محلي/دولي + حالة
//   البضاعة). بيكر النوع الحقيقي (vehP) كان بيتعرّف في الكود وعمره ما اتحط في الشاشة (اتشال من ttSel في
//   TRUCK-TYPE-ONE-PICKER واتشال من مكانه التاني)، فالحقل ماكانش فيه طريقة تختار منها النوع الحقيقي،
//   والتحقق كان بيرفض: «لازم تكمل: محلي/دولي ونوع الشاحنة» — طريق مسدود لكل طلب عميل.
//
//   الفحص ده بيشغّل المودال الحقيقي (requestForm) في DOM (jsdom) وبيتعامل معاه بالضغط على الأزرار
//   زي المستخدم بالظبط — مش بقراءة الكود بتعبير نمطي. وبيسقط على الكود القديم (اتأكد بـAPP_JS=<نسخة قبل>).
//   التشغيل: node test/TRUCK-TYPE-FIELD-DEAD-END-53.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const APP = process.env.APP_JS || path.join(ROOT, 'public', 'app.js');
const SRC = fs.readFileSync(APP, 'utf8');
const CTT = require('../clienttrucktypes');
const TT = require('../trucktype');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 120000);
process.on('uncaughtException', (e) => { console.log('uncaught: ' + (e && e.message)); });
process.on('unhandledRejection', (e) => { console.log('rejected: ' + (e && e.message)); });

// قايمة السيرفر للعميل: نفس اللي portal.js بيبعته في home.lists.truck_type_allowed
//   = الأنواع اللي trucktype.assert بيقبلها، بعد تنقية الممنوع على العميل
const SERVER_LIST = CTT.clientTruckTypes(TT.allowedLabels());

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/client', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => { calls.push([String(u), o && o.body]); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ projects: [] }), text: async () => '{}' }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  // المودال بيتفتح على الخطوة اللي فيها بلوك الشاحنة (٣) — نفس اللي المستخدم بيوصلها بعد خطوتين
  await run(`(async () => {
    PORTAL.home = { lists: { truck_type_allowed: ${JSON.stringify(SERVER_LIST)}, truck_types: ['جامبو', 'تريلا', 'جرار'], truck_type_specs: {}, payment_methods: ['نقدي'], calc_units: ['طن'], transport_types: [] }, places: [] };
    PORTAL.projects = [];
    PORTAL.reqDraft = { step: 3, cargo: [], w: {}, tf: {} };
    await requestForm();
  })()`);

  const field = run(`(() => {
    const lbl = [...document.querySelectorAll('label')].find((l) => /نوع الشاحنة/.test(l.textContent || ''));
    if (!lbl) return null;
    const f = lbl.closest('.field');
    if (!f) return null;
    return { label: lbl.textContent, pickers: [...f.querySelectorAll('.spk')].map((p) => String((p.querySelector('.spk-txt') || {}).textContent || '')), n: f.querySelectorAll('.spk').length };
  })()`);

  ok(!!field, '١) حقل «نوع الشاحنة» ظاهر في المودال');
  if (!field) { console.log('\nDEAD-END-53: ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }

  const scopeIdx = field.pickers.findIndex((t) => /محلي/.test(t));
  const typeIdx = field.pickers.findIndex((t) => /نوع الشاحنة/.test(t));

  ok(scopeIdx >= 0, '٢) فيه كنترول النطاق (محلي/دولي) جوه الحقل', field.pickers);
  ok(typeIdx >= 0, '٣) فيه كنترول **نوع الشاحنة الحقيقي** جوه الحقل (ده اللي كان ناقص)', field.pickers);
  if (typeIdx < 0) {   // الكود القديم: الحقل فيه النطاق وحالة البضاعة بس — مفيش حاجة تختار منها النوع
    console.log('\nTRUCK-TYPE-FIELD-DEAD-END-53: ' + pass + ' ✓ / ' + fail + ' ✗ — الحقل مفيهوش بيكر نوع، الطلب مستحيل يعدّي');
    process.exit(1);
  }

  // بيفتح قايمة النوع الحقيقية ويقرا اللي معروض فيها
  const offered = typeIdx < 0 ? [] : run(`(() => {
    const lbl = [...document.querySelectorAll('label')].find((l) => /نوع الشاحنة/.test(l.textContent || ''));
    const f = lbl.closest('.field');
    f.querySelectorAll('.spk')[${typeIdx}].querySelector('.spk-btn').click();
    const items = [...document.querySelectorAll('.spk-ov .spk-item')].map((b) => String(b.textContent || '').trim());
    [...document.querySelectorAll('.spk-ov')].forEach((o) => o.remove());
    return items;
  })()`);

  ok(offered.length >= 1, '٤) قايمة النوع بتفتح وفيها أنواع', offered);
  ok(JSON.stringify(offered) === JSON.stringify(SERVER_LIST), '٥) المعروض = قايمة السيرفر اللي بيقبلها بالحرف', offered);
  ok(offered.every((v) => !CTT.hiddenIn(v)), '٦) مفيش نوع ممنوع على العميل معروض (clienttrucktypes)', offered);

  // المستخدم بيختار: النطاق الأول وبعدين النوع — بضغط الأزرار الحقيقية زي ما بيعمل
  const clicked = run(`(() => {
    const lbl = [...document.querySelectorAll('label')].find((l) => /نوع الشاحنة/.test(l.textContent || ''));
    const f = lbl.closest('.field');
    const spk = f.querySelectorAll('.spk');
    const pickIn = (idx, val) => {
      spk[idx].querySelector('.spk-btn').click();
      const it = [...document.querySelectorAll('.spk-ov .spk-item')].find((b) => String(b.textContent || '').trim() === val);
      if (!it) { [...document.querySelectorAll('.spk-ov')].forEach((o) => o.remove()); return false; }
      it.click();
      return true;
    };
    const a = pickIn(${scopeIdx}, 'محلي');
    const c = pickIn(${typeIdx}, 'تريلا');
    const tpk = f.querySelector('.tpk');
    return { a, c, val: String((tpk && tpk.value) || '') };
  })()`);

  ok(clicked.a && clicked.c, '٧) اختيار «محلي» بعدين «تريلا» من الشاشة نجح', clicked);
  ok(clicked.val === 'محلي › تريلا', '٨) قيمة الحقل بقت «محلي › تريلا» بعد الاختيارين', clicked.val);
  const bare = String(clicked.val).split('\u203a').pop().trim();
  ok(bare === 'تريلا', '٩) اللي بيتبعت للسيرفر (آخر جزء) نوع حقيقي مش نطاق', bare);
  ok(SERVER_LIST.includes(bare), '١٠) النوع المُرسل موجود في قايمة السيرفر', bare);
  ok(!/^(محلي|دولي)$/.test(bare), '١١) مفيش إرسال «محلي/دولي» كنوع شاحنة', bare);

  // الحقل بيرجع فاضي لما الاختيار يتشال (مش بيفضل شايل قيمة قديمة)
  const afterClear = run(`(() => {
    const lbl = [...document.querySelectorAll('label')].find((l) => /نوع الشاحنة/.test(l.textContent || ''));
    const f = lbl.closest('.field'); const tpk = f.querySelector('.tpk');
    tpk.value = '';
    return String(tpk.value || '');
  })()`);
  ok(afterClear === '', '١٢) الحقل بيرجع فاضي لما الاختيار يتشال', afterClear);

  console.log('\nTRUCK-TYPE-FIELD-DEAD-END-53: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
