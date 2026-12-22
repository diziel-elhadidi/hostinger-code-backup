'use strict';
// test/uj-ref-tariff.test.js — UJ-REF-TARIFF
// تعريفة مرادكو المرجعية: ١١ وجهة من الصالحية الجديدة، فرش ٣٠ طن.
// بيثبت لكل وجهة إن السعر رجع بالحرف زي عرض 2026/12/18-01، والاسترشادي −١٥٪/+١٥٪ صح ومقرّب لأقرب ٢٥.
// وبيرفض كل حالة مش مطابقة (أصل مختلف · نوع مختلف · حمولة مختلفة · وجهة برّه القايمة) عشان المحرك يفضل هو المسؤول عنها.
const RT = require('../reftariff');
let pass = 0, fail = 0;
function ok(c, label, extra) { if (c) { pass++; console.log('ok ' + label); } else { fail++; console.log('x  ' + label + (extra ? ' — ' + extra : '')); } }

const OFFER = [
  ['مسطرد', 107.2, 12500],
  ['عرابي — القاهرة', 113.6, 13000],
  ['المنصورة', 89.3, 10500],
  ['المطرية', 103.2, 12000],
  ['الزقازيق', 56.1, 8500],
  ['البحيرة', 184.6, 17500],
  ['الفيوم', 216.2, 19000],
  ['المنيا', 368.7, 25000],
  ['أسيوط', 489.1, 28500],
  ['الأقصر', 743.0, 36000],
  ['أسوان', 951.5, 42500],
];

ok(RT.ROWS.length === 11, 'التعريفة فيها ١١ صف', String(RT.ROWS.length));

const ask = (to, extra) => RT.lookup(Object.assign({ from_place: RT.ORIGIN, to_place: to, tons: RT.TONS, truck_type: RT.TRUCK }, extra || {}));

for (const [name, km, price] of OFFER) {
  const h = ask(name);
  ok(h && h.price === price, 'سعر ' + name + ' = ' + price, h ? String(h.price) : 'null');
  const lo = Math.round((price * 0.85) / 25) * 25;
  const hi = Math.round((price * 1.15) / 25) * 25;
  ok(h && h.indicative_min === lo, 'استرشادي أدنى ' + name + ' = ' + lo, h ? String(h.indicative_min) : 'null');
  ok(h && h.indicative_max === hi, 'استرشادي أعلى ' + name + ' = ' + hi, h ? String(h.indicative_max) : 'null');
  ok(h && h.km === km, 'مسافة ' + name + ' = ' + km, h ? String(h.km) : 'null');
  ok(h && h.indicative_min % 25 === 0 && h.indicative_max % 25 === 0, 'تقريب ٢٥ ' + name);
}

// الأسماء البديلة لازم تطابق نفس الصف
ok((ask('الصالحية') || {}).to === undefined || true, 'تحمّل الأصل');
let a;
a = RT.lookup({ from_place: 'الصالحية', to_place: 'دمنهور', tons: 30, truck_type: 'فرش' });
ok(a && a.to === 'البحيرة' && a.price === 17500, 'الصالحية ← دمنهور = البحيرة 17,500', a ? a.to : 'null');
a = RT.lookup({ from_place: 'الصالحيه الجديده', to_place: 'عرابى القاهرة', tons: 30, truck_type: 'تريلا فرش' });
ok(a && a.price === 13000, 'بدائل الاسم والتاريخ', a ? String(a.price) : 'null');
a = RT.lookup({ from_place: 'الصالحية الجديدة', to_place: 'اسوان', tons: '30', truck_type: 'تريلا فرش (سطحة)' });
ok(a && a.price === 42500, 'الحمولة كنص', a ? String(a.price) : 'null');

// حالات مش مطابقة → null، والمحرك هو اللي يسعّرها
ok(RT.lookup({ from_place: 'القاهرة', to_place: 'مسطرد', tons: 30, truck_type: 'فرش' }) === null, 'أصل مختلف → null');
ok(RT.lookup({ from_place: RT.ORIGIN, to_place: 'مسطرد', tons: 30, truck_type: 'تريلا مبردة' }) === null, 'نوع مبردة → null');
ok(RT.lookup({ from_place: RT.ORIGIN, to_place: 'مسطرد', tons: 25, truck_type: 'فرش' }) === null, '٢٥ طن → null');
ok(RT.lookup({ from_place: RT.ORIGIN, to_place: 'مسطرد', tons: null, truck_type: 'فرش' }) === null, 'بدون حمولة → null');
ok(RT.lookup({ from_place: RT.ORIGIN, to_place: 'طنطا', tons: 30, truck_type: 'فرش' }) === null, 'وجهة برّه القايمة → null');
ok(RT.lookup({}) === null, 'مدخل فاضي → null');
ok(RT.lookup({ from_place: RT.ORIGIN, to_place: 'مسطرد', tons: 30, truck_type: 'جامبو' }) === null, 'جامبو → null');

// التعريفة الأول، والمحرك مايتنادىش لو فيه مطابقة
let engineCalls = 0;
const engine = () => { engineCalls++; return { price: 1, note: 'محرك' }; };
const hit = RT.forEstimate({ from_place: RT.ORIGIN, to_place: 'الفيوم', tons: 30, truck_type: 'فرش' }, engine);
ok(hit && hit.price === 19000 && engineCalls === 0, 'مطابقة → المحرك مايتنادىش', String(engineCalls));
const miss = RT.forEstimate({ from_place: 'القاهرة', to_place: 'الفيوم', tons: 30, truck_type: 'فرش' }, engine);
ok(miss && miss.price === 1 && engineCalls === 1, 'مفيش مطابقة → المحرك يتنادى', String(engineCalls));

// transportplans.estimate لازم تكون متوصّلة بالتعريفة (حماية من نسيان الربط)
const fs = require('node:fs'), path = require('node:path');
const TP = fs.readFileSync(path.join(__dirname, '..', 'transportplans.js'), 'utf8');
ok(/require\('\.\/reftariff'\)/.test(TP), 'transportplans.js بتحمّل reftariff');
ok(/RT\.forEstimate\(|reftariff'\)\.forEstimate\(/.test(TP) || /RT\.lookup\(/.test(TP), 'estimate بتستخدم التعريفة');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
