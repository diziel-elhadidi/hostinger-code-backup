'use strict';
// ============================================================================
// test/uj-trucktype-validate.test.js — نوع الشاحنة: «تريلا» بتعدّي، والنص المجهول بيترفض
//
// قرار main ٢٢ ديسمبر ٢٠٢٦: `trailer` قيمة صحيحة (العربية تريلا ونوع الجسم مش مسجّل —
// الحمل محسوب صح ٣٠ طن، ورفضها بيمنع تعديل ١٦٠ عرض بلا مقابل). وأي نص تاني = رفض برسالة تسمّي القيم.
// الخريطة اللي بُنيت لازم **تتقاس مش تتوصف** — الاختبار بيقيس التحويل الفعلي للقيم القديمة.
//   node test/uj-trucktype-validate.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let TT = null, TC = null;
try { TT = require('../trucktype'); } catch (e) { }
try { TC = require('../typecode'); } catch (e) { }
ok(!!TT, 'موديول trucktype موجود');
ok(!!TC, 'موديول typecode موجود');
if (!TT || !TC) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

const legacy = [['تريلا', 'trailer'], ['ترلة', 'trailer'], ['دينا', 'pickup']];
for (const pair of legacy) {
  const r = TT.check(pair[0]);
  ok(r.ok === true && r.code === pair[1], 'القيمة القديمة «' + pair[0] + '» بتعدّي وتتحوّل لـ' + pair[1]);
}
ok(TT.check('تريلا').canonical === 'تريلا', '«تريلا» التسمية القانونية بتاعتها ظاهرة للموظف');

for (const label of TT.allowedLabels()) ok(TT.check(label).ok === true, 'نوع من القايمة بيعدي: ' + label);
for (const code of TT.allowedCodes()) ok(TT.check(code).ok === true, 'كود بيعدي: ' + code);
ok(TT.check('تريلا ستارة').code === 'curtain', '«تريلا ستارة» بتتحوّل لـcurtain مش trailer');

const bad = TT.check('قلاب مياه');
ok(bad.ok === false && bad.why === 'NOT_A_TYPE', 'نوع مجهول بيترفض');
ok(String(bad.message).indexOf('تريلا') >= 0 && String(bad.message).indexOf('جامبو') >= 0, 'الرسالة بتسمّي الأنواع المسموحة');
ok(String(bad.message).indexOf('٣٠ طن') >= 0, 'الرسالة بتقول للموظف إن «تريلا» بتعدّي بحمل ٣٠ طن');

let threw = null; try { TT.assert('قلاب مياه'); } catch (e) { threw = e; }
ok(!!threw && threw.code === 'TRUCK_TYPE_INVALID' && threw.status === 400, 'assert بيرمي TRUCK_TYPE_INVALID ب400');

ok(TT.check('').ok === true && TT.check('').why === 'EMPTY', 'فاضي مسموح على مستوى الحقل (الرفض بييجي من التسعير)');
ok(TT.check(null).ok === true, 'null مسموح');

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(SRV.indexOf("if (e === 'offers' && 'truck_type' in out) require('./trucktype').assert(out.truck_type);") >= 0, 'server.js: التحقق على نوع الشاحنة جوه prepare قبل الحفظ');
ok(/TRUCK-TYPE/.test(SRV), 'server.js: التعليق بيسّمى القرار');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
