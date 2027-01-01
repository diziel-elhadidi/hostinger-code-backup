'use strict';
// ============================================================================
// test/TRIP-VS-TRUCK-SPLIT.test.js — ١ يناير ٢٠٢٧ (أمر main)
//   العيب: في خطوة ٣ حقل واحد مكتوب عليه «نوع الشاحنة» كان جواه **نوع النقل** (محلي/دولي) الأول،
//   فكل عرض سعر ياخد النطاق في خانة نوع العربية. الحقل بقى حقلين بأسماء واضحة: «نوع النقل
//   (محلي/دولي)» و«نوع الشاحنة»، ولكل واحد اسمه في الـDOM (`trip_type` / `truck_type`).
//   و«ديل» (daycab) بيظهر ومكتوب «غير مسعّر»، ولو اختاره العميل مفيش عرض سعر بيتعمل.
//   بيشغّل المودال الحقيقي (requestForm) في jsdom وبيكلّم الشاشة بضغطات حقيقية.
//   التشغيل: node test/TRIP-VS-TRUCK-SPLIT.test.js
// ============================================================================
// HARNESS-DEP-GUARD (١ يناير ٢٠٢٧ — أمر main): لو اعتماد التيست مش موجود، التيست **يفشل برسالة
//   واضحة** بدل ما يكراش بـstack ويدّي «✓0 ✗0» اللي بيخفي التغطية. الكراش مش نتيجة.
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '` أو اتأكد إن node_modules موجودة. الفحص **ماتعملش**، وده فشل مش نجاح.');
    process.exit(1);
  }
}
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CTT = require('../clienttrucktypes');
const TT = require('../trucktype');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 400) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 110000);
process.on('uncaughtException', (e) => { console.log('uncaught: ' + (e && e.message)); });
process.on('unhandledRejection', (e) => { console.log('rejected: ' + (e && e.message)); });

const SERVER_LIST = CTT.clientTruckTypes(TT.allowedLabels());
const UNPRICED_MSG = 'النوع ده مش متسعّر، اختار نوع تاني أو كلّمنا';
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/client', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
const calls = [];
W.fetch = async (u, o) => { calls.push([String(u), o && o.body]); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ projects: [] }), text: async () => '{}' }; };
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

const openPicker = (re) => run(`(() => {
  const f = [...document.querySelectorAll('.dz-ty2 .field')].find((x) => ${re}.test(String((x.querySelector('label') || {}).textContent || ''))); if (!f) return null;
  const spk = f.querySelector('.spk'); if (!spk) return null;
  [...document.querySelectorAll('.spk-ov')].forEach((o) => o.remove());
  spk.querySelector('.spk-btn').click();
  const ovs = [...document.querySelectorAll('.spk-ov')]; const ov = ovs[ovs.length - 1];
  const items = ov ? [...ov.querySelectorAll('.spk-item')].map((b) => String(b.textContent || '').trim()) : [];
  [...document.querySelectorAll('.spk-ov')].forEach((o) => o.remove());
  return items;
})()`);
const pick = (re, val) => run(`(() => {
  const f = [...document.querySelectorAll('.dz-ty2 .field')].find((x) => ${re}.test(String((x.querySelector('label') || {}).textContent || ''))); if (!f) return false;
  const spk = f.querySelector('.spk'); if (!spk) return false;
  [...document.querySelectorAll('.spk-ov')].forEach((o) => o.remove());
  spk.querySelector('.spk-btn').click();
  const ovs = [...document.querySelectorAll('.spk-ov')]; const ov = ovs[ovs.length - 1];
  const it = (ov ? [...ov.querySelectorAll('.spk-item')] : []).find((b) => String(b.textContent || '').trim() === ${JSON.stringify(val)});
  if (!it) { [...document.querySelectorAll('.spk-ov')].forEach((o) => o.remove()); return false; }
  it.click(); return true;
})()`);

(async () => {
  await run(`(async () => {
    PORTAL.home = { lists: { truck_type_allowed: ${JSON.stringify(SERVER_LIST)}, truck_types: ['جامبو', 'تريلا', 'جرار'], truck_type_specs: {}, payment_methods: ['نقدي'], calc_units: ['طن'], transport_types: [] }, places: [] };
    PORTAL.projects = [];
    PORTAL.reqDraft = { step: 3, cargo: [], w: {}, tf: {} }; PORTAL.reqResume = true;
    await requestForm();
  })()`);

  const fields = run(`(() => {
    const one = (re) => { const lbl = [...document.querySelectorAll('label')].find((l) => re.test(String(l.textContent || ''))); if (!lbl) return null;
      const f = lbl.closest('.field'); if (!f) return null; const spk = f.querySelector('.spk');
      return { label: String(lbl.textContent), hasPicker: !!spk, value: spk ? String(spk.value || '') : null }; };
    return { trip: one(/نوع النقل/), truck: one(/نوع الشاحنة/) };
  })()`);
  ok(!!fields.trip, '١) حقل «نوع النقل (محلي/دولي)» موجود', fields);
  ok(!!fields.truck, '٢) حقل «نوع الشاحنة» موجود', fields);
  ok(fields.trip && fields.trip.hasPicker, '٣) حقل النقل فيه بيكر (مش نص حر)', fields.trip);
  ok(fields.truck && fields.truck.hasPicker, '٤) حقل الشاحنة فيه بيكر (مش نص حر)', fields.truck);
  if (!fields.trip || !fields.truck) { console.log('\nTRIP-VS-TRUCK-SPLIT: ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }

  const tripOpts = openPicker(/نوع النقل/) || [];
  const truckOpts = openPicker(/نوع الشاحنة/) || [];
  ok(tripOpts.some((o) => /محلي/.test(o)) && tripOpts.some((o) => /دولي/.test(o)), '٥) قايمة نوع النقل فيها محلي ودولي', tripOpts);
  ok(tripOpts.length > 0 && tripOpts.every((o) => !SERVER_LIST.includes(o)), '٦) قايمة النقل مفيهاش أنواع عربيات', tripOpts.slice(0, 30));
  ok(truckOpts.length > 0 && truckOpts.every((o) => !/^(محلي|دولي)$/.test(o)), '٧) قايمة نوع الشاحنة مفيهاش محلي/دولي', truckOpts.slice(0, 30));
  ok(SERVER_LIST.every((v) => truckOpts.includes(v)), '٨) كل أنواع السيرفر المقبولة معروضة', truckOpts.length);
  ok(truckOpts.includes('ديل (غير مسعّر)'), '٩) «ديل» ظاهر ومكتوب جنبه «غير مسعّر»', truckOpts.filter((o) => /ديل/.test(o)));

  ok(pick(/نوع النقل/, tripOpts.find((o) => /دولي/.test(o)) || 'دولي'), '١٠) اختيار «دولي» من حقل النقل');
  ok(pick(/نوع الشاحنة/, 'تريلا'), '١١) اختيار «تريلا» من حقل الشاحنة');
  const vals = run(`(() => { const get = (re) => { const f = [...document.querySelectorAll('.dz-ty2 .field')].find((x) => re.test(String((x.querySelector('label') || {}).textContent || ''))); const spk = f && f.querySelector('.spk'); return spk ? String(spk.value || '') : ''; }; return { trip: get(/نوع النقل/), truck: get(/نوع الشاحنة/) }; })()`);
  ok(vals.truck === 'تريلا', '١٢) قيمة truck_type = «تريلا»', vals);
  ok(!/محلي|دولي/.test(vals.truck), '١٣) truck_type مافيهوش نطاق', vals.truck);
  ok(TT.check(vals.truck).ok === true, '١٤) السيرفر بيقبل اللي اتبعت في truck_type', TT.check(vals.truck));
  ok(/دولي/.test(vals.trip), '١٥) trip_type = دولي', vals.trip);
  ok(TT.check('نقل محلي').ok === false, '١٦) الضابط السالب: «نقل محلي» في truck_type مرفوض', TT.check('نقل محلي').why);
  // النطاق هو اللي بيحكم ظهور الحقول الدولية — مش نوع الشاحنة
  const intlHidden = () => run(`(() => { const f = [...document.querySelectorAll('.field')].find((x) => /الدولة/.test(String((x.querySelector('label') || {}).textContent || ''))); if (!f) return 'no-field';
    for (let n = f; n; n = n.parentElement) { if (n.style && n.style.display === 'none') return true; } return false; })()`);
  ok(intlHidden() === false, '١٦ب) اختيار «دولي» في نوع النقل بيفتح حقول الدولة والمنفذ', intlHidden());
  ok(pick(/نوع النقل/, 'محلي'), '١٦ج) الرجوع لـ«محلي»');
  ok(intlHidden() === true, '١٦د) «محلي» بيقفل الحقول الدولية تاني', intlHidden());

  calls.length = 0;
  ok(pick(/نوع الشاحنة/, 'ديل (غير مسعّر)'), '١٧) اختيار «ديل (غير مسعّر)»');
  // ---- بلوك السعر (خطوة ٤): «ديل» ⇒ رسالة «غير متسعّر» ومفيش طلب سعر · و«تريلا» ⇒ بيحاول يسأل ----
  const bootPrice = async (type) => {
    const d = new JSDOM(html, { url: 'https://x.test/#/client', runScripts: 'outside-only', pretendToBeVisual: true });
    const w2 = d.window; const cl = [];
    w2.fetch = async (u, o) => { cl.push([String(u), o && o.body]); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ projects: [] }), text: async () => '{}' }; };
    w2.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
    w2.scrollTo = () => { }; w2.alert = () => { }; w2.print = () => { };
    const c2 = d.getInternalVMContext(); vm.runInContext(SRC, c2, { filename: 'app.js' });
    const r2 = (c) => vm.runInContext(c, c2);
    await r2(`(async () => {
      PORTAL.home = { lists: { truck_type_allowed: ${JSON.stringify(SERVER_LIST)}, truck_types: ['جامبو', 'تريلا'], truck_type_specs: {}, payment_methods: ['نقدي'], calc_units: ['طن'], transport_types: [] }, places: [] };
      PORTAL.projects = []; PORTAL.reqDraft = { step: 4, cargo: [], w: { truck_type: ${JSON.stringify(type)} }, tf: {} }; PORTAL.reqResume = true;
      await requestForm();
    })()`);
    const pressed = r2(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /تحديث/.test(String(x.textContent || ''))); if (!b) return false; b.click(); return true; })()`);
    await new Promise((r) => setTimeout(r, 600));
    const msg = r2(`(() => { const m = [...document.querySelectorAll('div')].map((d) => String(d.textContent || '')).find((t) => t.indexOf('مش متسعّر') >= 0); return m || ''; })()`);
    return { pressed, msg, calls: cl };
  };
  const un = await bootPrice('ديل (غير مسعّر)');
  ok(un.pressed, '٢١) زر تحديث السعر موجود في خطوة ٤ ومضغوط');
  ok(un.msg.indexOf(UNPRICED_MSG) >= 0, '٢٢) اختيار «ديل» ⇒ رسالة «النوع ده مش متسعّر، اختار نوع تاني أو كلّمنا»', un.msg.slice(0, 200));
  ok(!un.calls.some((c) => /pricing\/quote/.test(c[0])), '٢٣) مفيش طلب سعر اتبعت لنوع مش متسعّر', un.calls.map((c) => c[0]));
  const pr = await bootPrice('تريلا');
  ok(pr.calls.some((c) => /pricing\/quote/.test(c[0])) || pr.msg.indexOf('مش متسعّر') < 0, '٢٤) الضابط الموجب: «تريلا» مش بيدّعي إنه غير متسعّر', pr.msg.slice(0, 120));
  console.log('\nTRIP-VS-TRUCK-SPLIT: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
