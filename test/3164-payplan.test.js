'use strict';
// 3164 PAYPLAN-VS-BOL-PAYMENTS-SPLIT — بوابة خطة السداد كانت بتقرا الخطة بس، والدفعات بتتسجل في bol_payments.
// إعادة كتابة على الهارنس (مش تصليح تيست): النسخة الأصلية كانت بتبني الجداول بنفسها على قاعدة فاضية،
// وعلى الشجرة الحقيقية بتقع قبل أول فحص. السيناريوهات الأربعة زي ما هي:
//   أ) مفيش دفعة ⇒ منع · ب) جزئي ١٠٠٠ ⇒ منع · ج) العربون كامل ٢٠٦٠ ⇒ عدّي و source=bol_payments · د) دفعة على نقلة تانية مايفكّش البوابة.
const H = require('./_evharness').boot('3164-payplan');
const D = H.D;
const PP = require('../payplan');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const TOTAL = 20600;          // ٢٠٬٠٠٠ + إداري ٣٪
const DEPOSIT = 2060;         // عربون ١٠٪

H.ins('operations', { code: 'OP-3164', offer: 'OF-3164', status: 'جاري التنفيذ', c_rate: 20000, qty_plan: 1, c_cur: 'EGP', start_date: '2026-12-31', client_price: TOTAL, is_test: 0 });
H.ins('operations', { code: 'OP-OTHER', offer: 'OF-3164B', status: 'جاري التنفيذ', c_rate: 20000, qty_plan: 1, c_cur: 'EGP', start_date: '2026-12-31', client_price: TOTAL, is_test: 0 });
D.setSetting('payplan_backfill_done', 'bf-test-3164');
D.setSetting('payplan_gate_mode', 'block');
D.bump();

const plan = PP.planFor('OP-3164');
const dep = plan.find((r) => r.key === 'deposit');
ok(!!dep && Number(dep.amount) === DEPOSIT, 'الخطة فيها عربون ٢٠٦٠', dep && dep.amount);

// bol_payments أعمدة إلزامية (PRAGMA table_info): amount · cur · paid_at · status · created_by · created_at
const pay = (op, amt) => D.db.prepare("INSERT INTO bol_payments(operation,amount,cur,paid_at,status,created_by,created_at) VALUES(?,?,?,?,?,?,?)").run(op, amt, 'EGP', '2026-12-31T10:00:00Z', 'مدفوعة', 'tester', '2026-12-31T10:00:00Z');

// أ) مفيش دفعة
ok(PP.canStart('OP-3164', {}).ok === false, 'أ) مفيش دفعة ⇒ ممنوع');

// ب) دفعة جزئية
pay('OP-3164', 1000);
ok(PP.canStart('OP-3164', {}).ok === false, 'ب) دفعة جزئية ١٠٠٠ ⇒ ممنوع');

// د) دفعة على نقلة تانية مايفكّش البوابة
pay('OP-OTHER', DEPOSIT);
ok(PP.canStart('OP-3164', {}).ok === false, 'د) دفعة على نقلة تانية مايفكّش البوابة');

// ج) العربون كامل
pay('OP-3164', DEPOSIT - 1000);
const r = PP.canStart('OP-3164', {});
ok(r.ok === true, 'ج) العربون كامل في bol_payments ⇒ عدّي', r);
ok(String(r.source || '') === 'bol_payments', 'ج) المصدر = bol_payments', r && r.source);

console.log((fail ? 'FAIL ' : 'ALL PASS — ') + pass + '/' + (pass + fail));
H.done(null, { pass, fail });
