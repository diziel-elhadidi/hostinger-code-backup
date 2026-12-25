'use strict';
// ============================================================================
// test/gates-keyed-on-free-text.test.js — GATES-KEYED-ON-FREE-TEXT
//   العيب: بوابات أمنية/مالية بتقارن نص عربي حر بالحرف:
//   status === 'ملغاة' · 'غير نشط' · 'موافق' · unit === 'طن'.
//   أي فرق حرف (ملغي/ملغى · مسافة زيادة · همزة · ة/ه) بيفتح البوابة وهي المفروض مقفولة.
//   الإصلاح: statuskeys.js — تطبيع للمقارنة (مش للقيمة المخزّنة) + مجموعات مفردات مقبولة.
//   node test/gates-keyed-on-free-text.test.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const H = require('./_evharness').boot('gatefreetext');
const D = H.D;
const S = require('../statuskeys');

for (const v of ['ملغاة', 'ملغي', 'ملغى', 'ملغاة ', '  ملغاة', 'CANCELED']) {
  H.ok('١) «' + v.trim() + '» = ملغاة', S.isCanceled(v), v);
}
for (const v of ['قيد التنفيذ', 'تم التسليم', 'ملاحظة', '']) H.ok('١) «' + v + '» مش ملغاة', !S.isCanceled(v), v);
H.ok('١) غير نشط/موقوف = غير نشط', ['غير نشط', 'غير  نشط', 'موقوف'].every(S.isInactive), 'ok');
H.ok('١) موافق/تمت الموافقة = معتمد', ['موافق', 'تمت الموافقة', 'معتمد'].every(S.isApproved), 'ok');
H.ok('١) طن و بالوزن (طن) = طن، وكيلو لأ', S.isTonUnit('طن') && S.isTonUnit('بالوزن (طن)') && !S.isTonUnit('كيلو'), 'ok');
H.ok('١) منتهي ومنتهية = منتهي', ['منتهي', 'منتهية'].every(S.isExpired), 'ok');
H.ok('١) التشكيل بيتشال', S.isCanceled('مَلْغاة'), 'ok');

const DG = require('../delivergate');
const comp = (status) => ({ maps: { ops: new Map([['OP-1', { code: 'OP-1', status, c_cur: 'جنيه', cinv: 100, client_price: 100 }]]), off: new Map() } });
const deps = { paidFor: () => 0 };
for (const st of ['ملغاة', 'ملغي', 'ملغى']) {
  const r = DG.check('OP-1', comp(st), deps);
  H.ok('٢) delivergate بترفض نقلة حالتها «' + st + '»', r && r.ok === false && r.why === 'CANCELED', JSON.stringify(r).slice(0, 140));
}
const live = DG.check('OP-1', comp('تم التسليم'), deps);
H.ok('٢) نقلة شغالة ما بتترفضش بسبب الحالة', !(live && live.why === 'CANCELED'), JSON.stringify(live).slice(0, 120));

const ROOT = path.join(__dirname, '..');
const gateFiles = fs.readdirSync(ROOT).filter((f) => /gate/.test(f) && f.endsWith('.js'));
const RE = /(===|!==|==|!=)\s*['"][^'"]*[\u0600-\u06FF][^'"]*['"]/;
const offenders = [];
for (const f of gateFiles) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n');
  src.forEach((l, i) => { if (RE.test(l) && !/^\s*(\/\/|\*)/.test(l)) offenders.push(f + ':' + (i + 1)); });
}
H.ok('٣) مفيش مقارنة نص عربي حر في ملفات البوابات', offenders.length === 0, offenders.slice(0, 6).join(' · ') || ('ملفات مفحوصة: ' + gateFiles.length));
const wired = ['credit-gate.js', 'licgate.js', 'payoutgate.js', 'delivergate.js', 'assigngate.js', 'drvgate.js', 'movegate.js', 'ownergate.js'];
const notWired = wired.filter((f) => !/statuskeys/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
H.ok('٣) كل بوابة اتصلحت بتستعمل statuskeys', notWired.length === 0, notWired.join(' · ') || ('العدد: ' + wired.length));

// ٣ب) بوابة جديدة: أي ملف بوابة فيه مفردة حالة لازم يعدّي على statuskeys.
// (البوابة اللي مابتلمسش الحالات خالص مش مطلوب منها استيراد بلا داعي.)
const STATUS_WORDS = ['ملغاة', 'ملغي', 'ملغى', 'غير نشط', 'موقوف', 'موافق', 'منتهي', 'مستني توكيل'];
const CMP = /(===|!==|==|!=|includes\(|indexOf\()\s*['"][^'"]*[\u0600-\u06FF][^'"]*['"]/;
const needStatus = gateFiles.filter((f) => {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (/statuskeys/.test(src)) return false;
  const code = src.split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
  return STATUS_WORDS.some((w) => CMP.test(code) && new RegExp("(['\"])[^'\"]*" + w).test(code));
});
H.ok('٣ب) مفيش بوابة بتلمس مفردة حالة من غير statuskeys', needStatus.length === 0, needStatus.join(' · ') || 'ok');
H.ok('٣ج) الحارس بيمسك مقارنة نص حالة جديدة', CMP.test("if (x.status === 'ملغاة') {}") && CMP.test("if (v.includes('غير نشط')) {}"), 'ok');
H.ok('٣ج) ومابيمسكش رسالة فيها الكلمة', !CMP.test("msg = 'النقلة ملغاة — مفيش تحرك'"), 'ok');

// ٢ب) القيمة المخزّنة ما اتغيّرتش: البوابة بتقرا بس
try {
  H.ins('operations', { code: 'OP-FT-1', status: 'ملغي', client: 'CL-FT', from_place: 'أ', to_place: 'ب' });
  const read = () => JSON.stringify(D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-FT-1'));
  const before = read();
  DG.check('OP-FT-1', { maps: { ops: new Map([['OP-FT-1', { code: 'OP-FT-1', status: 'ملغي', c_cur: 'جنيه', cinv: 100, client_price: 100 }]]), off: new Map() } }, deps);
  const after = read();
  H.ok('٢ب) صف القاعدة زي ما هو بعد المرور على البوابة (مفيش كتابة)', before === after, before === after ? 'متطابق' : 'اتغيّر');
} catch (e) {
  H.ok('٢ب) صف القاعدة زي ما هو بعد المرور على البوابة', false, 'تعذر تجهيز الصف: ' + (e && e.message));
}

H.done();
