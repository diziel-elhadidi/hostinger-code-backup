'use strict';
// DEAD-GUARDS-NEVER-WIRED — توصيل الحراس المبنيين.
// ملاحظة ٢٥ ديسمبر: warngate افتراضي warn بقصد (مش off). الهدف النهائي block —
// بند PAYMENT-GATES-13-OF-15-WARN لسه مفتوح. warn مش الوضع النهائي.
// الستة اللي كانوا في ops/dead-guards-baseline.json مش زي بعض:
//   ownergate.checkTruck · ownerlock.guardChange  → اتوصلوا (warngate افتراضي warn من ٢٥ ديسمبر — الهدف block)
//   closedocs.assertClose                        → على فرع لوحده، محتاج قياس على تيست قبل الدمج
//   docscore.assertGate                          → اتقفل «التشخيص قديم»: الحارس الفعلي docGate متوصّل في server.js:1339
//   dqtrig.assertClean                           → ممنوع يتوصل: متضارب مع UJ-DB-TRIG-01 (٤ triggers معطوبين على برود)
//   seedfleet.assertFleet                        → اتقفل «مش عيب»: مكتبة زرع مش مسار إنتاج
const fs = require('node:fs'), path = require('node:path');
require('./_harness').prepare('deadguards');   // DATA_DIR تدريب قبل أي require بيفتح قاعدة
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

// ١) الاتنين متوصلين فعلًا في مسار حفظ النقلة
ok(/require\('\.\/ownerlock'\)\.guardChange\(p\[1\], Object\.keys\(patch\), u\)/.test(SRV), 'DEAD-GUARDS-NEVER-WIRED: ownerlock.guardChange متوصّل في مسار تعديل النقلة');
ok(/require\('\.\/ownergate'\)\.checkTruck\(String\(patch\.truck\)\)/.test(SRV), 'DEAD-GUARDS-NEVER-WIRED: ownergate.checkTruck متوصّل عند تغيير عربية النقلة');
ok(/require\('\.\/ownergate'\)\.checkTruck\(String\(out\.truck\)\)/.test(SRV), 'DEAD-GUARDS-NEVER-WIRED: ownergate.checkTruck متوصّل عند إنشاء النقلة');

// ٢) محايدين: البوابة افتراضيها off، فمفيش منع جديد من غير مفتاح
const WG = require('../warngate');
ok(WG.mode('ownerlock') === 'warn', 'DEAD-GUARDS-NEVER-WIRED: ownerlock_gate_mode افتراضي warn (تحذير — الهدف block)', WG.mode('ownerlock'));
ok(WG.mode('ownergate') === 'warn', 'DEAD-GUARDS-NEVER-WIRED: ownergate_gate_mode افتراضي warn (تحذير — الهدف block)', WG.mode('ownergate'));
ok(WG.gate('ownerlock', true, 'OP-X', {}).ok === true, 'DEAD-GUARDS-NEVER-WIRED: في وضع off الحارس مش بيمنع');
ok(WG.gate('ownergate', true, 'TRK-X', {}).ok === true, 'DEAD-GUARDS-NEVER-WIRED: في وضع off فحص المالك مش بيمنع');

// ٣) نفس الحراس لسه موجودين ومصدّرين (مفيش ميزة اتشالت)
for (const [mod, fn] of [['ownerlock', 'guardChange'], ['ownergate', 'checkTruck']]) {
  ok(typeof require('../' + mod)[fn] === 'function', 'DEAD-GUARDS-NEVER-WIRED: ' + mod + '.' + fn + ' لسه مصدّرة');
}

// ٤) اللي ما اتوصلش: مسجّل ومبرَّر (مش مسكوت عنه)
ok(!/dqtrig'\)\.assertClean/.test(SRV), 'DEAD-GUARDS-NEVER-WIRED: dqtrig.assertClean **مش** متوصّل (ممنوع لحد ما UJ-DB-TRIG-01 يتصلح)');
ok(/function docGateOp/.test(SRV) && /docGate\('trucks'/.test(SRV), 'DEAD-GUARDS-NEVER-WIRED: بوابة التوثيق الفعلية docGate متوصّلة (assertGate زيادة عليها)');

console.log('\ndead-guards-wired: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
