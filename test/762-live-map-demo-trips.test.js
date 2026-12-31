'use strict';
// ============================================================================
// test/762-live-map-demo-trips.test.js — UI-324 (٣١ ديسمبر ٢٠٢٦)
//   العيب: الخريطة الحية في الصفحة التعريفية كانت بترسم رحلات **مكتوبة بإيد**
//   (٥ مصرية + ٤ دولية) وتتعرض كأنها شحنات حقيقية — لما الخطوط الحقيقية تقل عن ٣،
//   بترجع الأمثلة، والدولية دايمًا بتتضاف.
//   الإصلاح: `lmTrips` بترجّع الخطوط الحقيقية بس. مفيش خط حقيقي ⇒ قايمة فاضية.
//   الفحص: بناخد الدالة من `public/app.js` وننفّذها على بيانات حقيقية وفاضية.
//   node test/762-live-map-demo-trips.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>',
  { url: 'https://diziel.app/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });

const trips = (st) => vm.runInContext('lmTrips(' + JSON.stringify(st) + ')', ctx);

// ١) مفيش رحلات حقيقية ⇒ قايمة فاضية (مش أمثلة)
const empty = trips({ routes: [] });
ok(Array.isArray(empty) && empty.length === 0, 'مفيش خطوط حقيقية ⇒ قايمة فاضية (مش رحلات وهمية)', empty);

// ٢) خط حقيقي واحد ⇒ هو بس
const one = trips({ routes: [{ a: 'القاهرة', b: 'أسيوط', c: 3 }] });
ok(one.length === 1 && one[0][0] === 'القاهرة' && one[0][1] === 'أسيوط', 'خط حقيقي واحد ⇒ واحد بس', one);

// ٣) تلات خطوط حقيقية ⇒ التلاتة، ومفيش زيادة
const three = trips({ routes: [{ a: 'القاهرة', b: 'أسيوط' }, { a: 'السويس', b: 'المنيا' }, { a: 'بورسعيد', b: 'الغردقة' }] });
ok(three.length === 3, 'تلات خطوط حقيقية ⇒ تلاتة بالظبط', three.length);

// ٤) مفيش ولا مدينة دولية مكتوبة بإيد في أي حالة (بنغازي · الخرطوم · جدة · تبوك)
const FABRICATED = ['بنغازي', 'الخرطوم', 'جدة', 'تبوك', 'مرسى مطروح'];
for (const [label, list] of [['فاضية', empty], ['واحد', one], ['تلاتة', three]]) {
  const bad = list.filter((t) => FABRICATED.includes(t[0]) || FABRICATED.includes(t[1]));
  ok(bad.length === 0, 'حالة ' + label + ': مفيش خط مكتوب بإيد', bad);
}

// ٥) الثابت نفسه مبقاش فيه قايمة TRIPS
ok(!/TRIPS:\s*\[/.test(SRC), 'قايمة LM.TRIPS اتشالت من الكود');
ok(!/concat\(intl\)/.test(SRC), 'إضافة الرحلات الدولية المكتوبة بإيد اتشالت');
ok(/function lmTrips\(st\)[\s\S]{0,700}return real;/.test(SRC), 'lmTrips بترجّع الحقيقي بس');

console.log('\nUI-324-LIVE-MAP: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
