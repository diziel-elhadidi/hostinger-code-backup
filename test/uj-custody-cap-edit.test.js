'use strict';
// ============================================================================
// test/uj-custody-cap-edit.test.js — سقف العهدة بيتلف من باب التعديل
//
// قرار محمد ٢٢ ديسمبر ٢٠٢٦ (217817210): عهدة التشغيل مسموحة بشرطين مع بعض،
// والأقل هو السقف: amount ≤ ٦٠٪ × client_price و amount ≤ المتحصّل المعتمد.
//
// قبل: السقف مفروض على الإنشاء بس (server.js: `e === 'custody' && !existing`).
//       عهدة ١٠٠ ج تعمل، وبعدها PUT بنفس الكود بمبلغ ٥٠٠٠٠ ج — تعدّي.
// بعد:  السقف بيتفرض على أي تعديل بيمس المبلغ أو النقلة أو الجهة، والقيمة
//       الفعّالة بتتجاب من التعديل وإلا من السجل القايم.
//   node test/uj-custody-cap-edit.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let CC = null; try { CC = require('../custodycap'); } catch (e) { CC = null; }
ok(!!CC, 'موديول custodycap موجود');
if (!CC) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// حساب وهمي بنفس أرقام العُهد التلاتة اللي على برود — من غير قاعدة
const comp = { maps: { ops: new Map([
  ['OP-1', { code: 'OP-1', client_price: 10750 }],
  ['OP-2', { code: 'OP-2', client_price: 7900 }],
  ['OP-3', { code: 'OP-3', client_price: 15000 }],
]) } };
const paid = { 'OP-1': 7525, 'OP-2': 5530, 'OP-3': 0 };
const deps = { comp, paidFor: (c, code) => ({ collected: paid[code] || 0 }) };
const chk = (amount, operation, side) => CC.check({ amount, operation, side: side || 'المورد فقط' }, deps, null);

// ---------- ١) السقف نفسه: الأقل بين ٦٠٪ والمتحصّل ----------
const cu1 = chk(5000, 'OP-1');
ok(cu1.ok === true, 'CU-001 (٥٠٠٠ · سعر ١٠٧٥٠ · متحصّل ٧٥٢٥): بتعدي');
ok(cu1.pctCap === 6450 && cu1.cap === 6450, 'سقفها ٦٤٥٠ ج — الأقل بين ٦٠٪ والمتحصّل');
const cu2 = chk(5000, 'OP-2');
ok(cu2.ok === false && cu2.why === 'OVER_PCT', 'CU-002 (٥٠٠٠ · سعر ٧٩٠٠ · متحصّل ٥٥٣٠): مرفوضة — السقف هنا ٦٠٪ مش المتحصّل');
ok(cu2.cap === 4740, 'سقفها ٤٧٤٠ ج — الفارق ٢٦٠ ج');
const cu3 = chk(100, 'OP-3');
ok(cu3.ok === false && cu3.why === 'OVER_COLLECTED', 'CU-003 (١٠٠ · متحصّل ٠): مرفوضة — مفيش تحصيل');
ok(cu3.cap === 0, 'سقفها صفر');

// ---------- ٢) «مش عارف» = مقفول ----------
ok(chk(100, 'OP-9').ok === false, 'نقلة مش مقروءة = مقفول');
ok(CC.check({ amount: 100, operation: '', side: 'المورد فقط' }, deps, null).ok === false, 'عهدة بلا نقلة = مقفول');
ok(CC.check({ amount: 100, operation: 'OP-1', side: 'المورد فقط' }, { comp: null }, null).ok === false, 'الحساب واقع = مقفول');
ok(CC.check({ amount: 100, operation: 'OP-1', side: 'المورد فقط' }, { comp, paidFor: () => null }, null).ok === false, 'المتحصّل مش معروف = مقفول');
ok(CC.check({ amount: 100, operation: 'OP-1', side: 'العميل فقط' }, deps, null).ok === true, 'العهدة اللي بتتخصم من العميل بس = مفيش سقف عليها');

// ---------- ٤) السيناريوهان ٧ و٨ من الـ٢٠ نقلة ----------
// سيناريو ٧: عهدة جوه الحد (≤ ٦٠٪ من أجرة النقلة و≤ المتحصّل) → تتحفظ
ok(chk(6000, 'OP-1').ok === true, 'سيناريو ٧: عهدة ٦٠٠٠ ج على نقلة سقفها ٦٤٥٠ ج → تتحفظ');
// سيناريو ٨: عهدة أكتر من المتحصّل → تترفض
const s8 = chk(2000, 'OP-3');
ok(s8.ok === false && s8.why === 'OVER_COLLECTED', 'سيناريو ٨: عهدة ٢٠٠٠ ج على نقلة متحصّلها ٠ → تترفض');
ok(s8.cap === 0, 'سيناريو ٨: سقفها صفر — مفيش عهدة قبل التحصيل');
// نفس المبلغ على نقلة متحصّلة يعدي — الفرق في المتحصّل مش في المبلغ
ok(chk(2000, 'OP-1').ok === true, 'نفس ٢٠٠٠ ج على نقلة متحصّلها ٧٥٢٥ ج → تعدي');

// ---------- ٣) البوابة على مسار التعديل ----------
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(SRV.indexOf("e === 'custody' && !existing") < 0, 'server.js: شرط «إنشاء بس» اتشال من حارس السقف');
ok(/if \(_touched\) require\('\.\/custodycap'\)\.assert\(/.test(SRV), 'server.js: السقف بيتفرض على التعديل اللي بيمس المبلغ/النقلة/الجهة');
ok(/\['amount', 'operation', 'side'\]\.some/.test(SRV), 'server.js: التلاتة اللي بيقيسهم السقف (المبلغ · النقلة · الجهة)');
ok(/k in out \? out\[k\] : \(existing \? existing\[k\] : null\)/.test(SRV), 'server.js: القيمة الفعّالة = التعديل، وإلا السجل القايم');
ok(/\{ comp: comp \}/.test(SRV), 'server.js: بيعيد استخدام الحساب المحسوب قبل الحفظ (مش حساب تاني)');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
