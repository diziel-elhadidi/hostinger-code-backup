'use strict';
// ============================================================================
// test/uj-typecode.test.js — نوع الشاحنة وميعاد الدفع: كود مخزّن وتسمية معروضة
//
// قاعدة محمد ١٨ ديسمبر: «الترجمة ممنوع تغيّر قيمة مخزّنة» — المخزّن كود، والعرض مترجم.
// على برود المخزّن أسماء: truck_type = «تريلا» ×١٦٠ · «تريلا ستارة» ×٣
//                     و pay_terms = credit30 ×١٣٠ · on_delivery ×٣٨ · فاضي ×١٠
// والقايمة في الإعدادات عربي. الموديولان بيربطوا الصيغتين من غير تخمين.
//
// الأهم هنا: **مطابقة السلوك القديم بالحرف** — الحمل لكل نوع لازم يفضل زي ما هو،
// وإلا الفاتورة تتغيّر. الاختبار بيقارن الدالة الجديدة بتطبيق مرجعي للقديمة.
//   node test/uj-typecode.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let TC = null, PT = null, CAP = null;
try { TC = require('../typecode'); } catch (e) { }
try { PT = require('../payterms'); } catch (e) { }
try { CAP = require('../truckcap'); } catch (e) { }
ok(!!TC, 'موديول typecode موجود');
ok(!!PT, 'موديول payterms موجود');
ok(!!CAP, 'truckcap بيتحمّل');
if (!TC || !PT || !CAP) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// ---------- ١) نوع الشاحنة: كود من أي صيغة ----------
ok(TC.codeOf('تريلا') === 'trailer', '«تريلا» = كود trailer (نوع الجسم مش مسجّل — مش تخمين)');
ok(TC.codeOf('ترلة') === 'trailer', '«ترلة» (غلطة كتابة) = نفس الكود');
ok(TC.codeOf('تريلا ستارة') === 'curtain', '«تريلا ستارة» = curtain (مطابقة تامة قبل البادئة)');
ok(TC.codeOf('تريلا فرش (سطحة)') === 'flatbed', 'تسمية القايمة الكاملة بتتحوّل');
ok(TC.codeOf('flatbed') === 'flatbed', 'الكود نفسه بيعدي');
ok(TC.codeOf('جامبو') === 'jumbo', 'جامبو ليه كود');
ok(TC.codeOf('دينا') === null, '«دينا» اتشالت من النظام — مفيش كود ليها');
ok(TC.codeOf('تريلا 18 متر') === 'trailer', '«تريلا 18 متر» = trailer (نفس تسامح القديم، بس صريح)');
ok(TC.codeOf('حاجة غريبة') === null, 'نوع مش معروف = null — مفيش تخمين');
ok(TC.labelOf('curtain') === 'تريلا ستارة', 'الكود بيرجع التسمية للعرض');

// ---------- ٢) مطابقة السلوك القديم بالحرف (فلوس) ----------
// التطبيق المرجعي = capacityTon قبل التغيير (نسخة حرفية)
const norm = (s) => String(s == null ? '' : s).trim().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ');
// محدّث ١ يناير ٢٠٢٧: PRICE-40T (التريلا ٤٠ طن) + إزالة «دينا» من النظام.
const OLD_TON = { 'جامبو': 8, 'تريلا': 40, 'ترلة': 40 };
const OLD_IND = { 2: 25, 3: 33 };
const OLD_UNPRICED = ['رأس', 'نقل ربع', 'ونش', 'أخرى'];
function oldCapacity(truckType, opts) {
  const raw = String(truckType == null ? '' : truckType).trim();
  if (!raw) return null;
  const k = norm(raw);
  for (const u of OLD_UNPRICED) if (k.indexOf(norm(u)) >= 0) return null;
  if (k.indexOf(norm('فرداني')) >= 0) { const ax = Number(opts && opts.axles) || 0; return OLD_IND[ax] || OLD_IND[2]; }
  for (const key of Object.keys(OLD_TON)) { const nk = norm(key); if (nk && k.indexOf(nk) >= 0) return OLD_TON[key]; }
  return null;
}
const CASES = ['تريلا', 'ترلة', 'تريلا ستارة', 'تريلا جوانب (صندوق)', 'تريلا فرش (سطحة)', 'تريلا قلاب', 'تريلا مبردة',
  'تريلا حاويات', 'تريلا لوبد (معدات ثقيلة)', 'تريلا صهريج', 'تريلا سيارات (ناقلة)', 'جامبو', 'نقل ربع', 'رأس', 'ديل',
  'ونش / رافعة', 'أخرى', 'تريلا 18 متر', '', null];
let same = 0, diff = [];
for (const v of CASES) { const a = oldCapacity(v), b = CAP.capacityTon(v); if (a === b) same++; else diff.push({ v: v, old: a, now: b }); }
ok(diff.length === 0, 'الحمل لكل نوع زي القديم بالحرف (' + same + '/' + CASES.length + ')', diff);
for (const ax of [2, 3, 0]) {
  ok(oldCapacity('فرداني', { axles: ax }) === CAP.capacityTon('فرداني', { axles: ax }), 'فرداني بمحاور ' + ax + ' = زي القديم');
}
ok(CAP.capacityTon('تريلا') === 40, 'تريلا = ٤٠ طن (PRICE-40T — قرار محمد ١ يناير ٢٠٢٧)');
ok(CAP.capacityTon('دينا') === null, '«دينا» مالهاش حمولة — النوع اتشال');
ok(CAP.capacityTon('جامبو') === 8, 'جامبو = ٨ طن');
ok(CAP.capacityTon('رأس') === null, 'رأس = null (مش مسعّر)');

// ---------- ٣) ميعاد الدفع ----------
ok(PT.codeOf('credit30') === 'credit', 'credit30 (اللي على برود) = credit');
ok(PT.codeOf('on_delivery') === 'on_delivery', 'on_delivery = on_delivery');
ok(PT.codeOf('آجل بعدد أيام') === 'credit' && PT.codeOf('آجل') === 'credit', 'الصيغة العربية = نفس الكود');
ok(PT.codeOf('فوري') === 'immediate' && PT.codeOf('بعد التفريغ') === 'on_delivery', 'قايمة الإعدادات عربي بتتحوّل');
ok(PT.isCredit('credit30') === true && PT.isCredit('credit') === true, 'isCredit بترجّع true للآجل');
ok(PT.isCredit('on_delivery') === false && PT.isCredit('') === false, 'مش آجل: بعد التفريغ وفاضي');
ok(PT.codeOf('حاجة غريبة') === null, 'قيمة مش معروفة = null — مفيش تخمين');

// ---------- ٤) الربط ----------
const DG = fs.readFileSync(path.join(ROOT, 'delivergate.js'), 'utf8');
ok(DG.indexOf("require('./payterms').isCredit(terms)") >= 0, 'delivergate: آجل من الخريطة مش من بادئة نص');
ok(DG.indexOf("terms.indexOf('credit') === 0") < 0, 'delivergate: قراءة البادئة القديمة اتشالت');
const TKC = fs.readFileSync(path.join(ROOT, 'truckcap.js'), 'utf8');
ok(TKC.indexOf("require('./typecode')") >= 0, 'truckcap: الحمل بيتحدد بالكود');
ok(TKC.indexOf('TON_BY_CODE') >= 0, 'truckcap: جدول الحمل بالأكواد موجود');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);

