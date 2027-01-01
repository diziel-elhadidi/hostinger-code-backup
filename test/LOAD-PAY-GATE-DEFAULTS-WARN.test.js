'use strict';
// ============================================================================
// test/LOAD-PAY-GATE-DEFAULTS-WARN.test.js — البند: LOAD-PAY-GATE-DEFAULTS-WARN
//   العيب القديم: بوابة الدفع قبل التحميل كانت على warn وملهاش مفتاح ولا شاشة ⇒ التحميل مفتوح
//   والوضع مخفي. الشرط: الافتراضي **منع** · المفتاح load_pay_gate_mode موجود ومربوط بالراوت
//   ومحمي بتصريح · تغييره بيغيّر السلوك فعلًا · وحالته ظاهرة.
//   node test/LOAD-PAY-GATE-DEFAULTS-WARN.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('paygate');
const T = H.harness('LOAD-PAY-GATE-DEFAULTS-WARN');
const PG = require('../paygate');
const fs = require('node:fs');
const path = require('node:path');

// (١) الافتراضي منع مش تحذير مخفي
T.ok(PG.DEF_MODE === 'block', 'LOAD-PAY-GATE-DEFAULTS-WARN: الافتراضي في الكود منع مش تحذير', PG.DEF_MODE);
T.ok(PG.mode() === 'block', 'LOAD-PAY-GATE-DEFAULTS-WARN: من غير أي إعداد الوضع = منع', PG.mode());

// (٢) الحالة ظاهرة مش مخفية
const st = (() => { try { return PG.status ? PG.status() : null; } catch (e) { return null; } })();
T.ok(st != null && JSON.stringify(st).length > 2, 'LOAD-PAY-GATE-DEFAULTS-WARN: الوضع ظاهر في status()', JSON.stringify(st).slice(0, 160));

// (٣) المفتاح مربوط بالراوت ومحمي (مش إعداد ميت ولا مفتوح لأي حد)
const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
T.ok(/load_pay_gate_mode/.test(SRC), 'LOAD-PAY-GATE-DEFAULTS-WARN: الراوت بيعالج المفتاح', 'server.js');
T.ok(/paygateauth/.test(SRC) && /canChange/.test(SRC), 'LOAD-PAY-GATE-DEFAULTS-WARN: التغيير محمي بتصريح بوابة الفلوس', 'server.js');

// (٤) التغيير بيغيّر السلوك فعلًا (نفس مسار الحفظ)
B.D.setSetting('load_pay_gate_mode', 'warn'); B.D.bump();
T.ok(PG.mode() === 'warn', 'LOAD-PAY-GATE-DEFAULTS-WARN: حفظ المفتاح بيغيّر سلوك البوابة', PG.mode());
B.D.setSetting('load_pay_gate_mode', 'block'); B.D.bump();
T.ok(PG.mode() === 'block', 'LOAD-PAY-GATE-DEFAULTS-WARN: الرجوع لمنع من نفس المفتاح', PG.mode());

// (٥) قيمة غلط مايصحّش تفتح البوابة (fail-closed)
B.D.setSetting('load_pay_gate_mode', 'whatever'); B.D.bump();
T.ok(PG.mode() === 'block', 'LOAD-PAY-GATE-DEFAULTS-WARN: قيمة غير معروفة ⇒ منع (fail-closed) مش تحذير', PG.mode());
T.done();
