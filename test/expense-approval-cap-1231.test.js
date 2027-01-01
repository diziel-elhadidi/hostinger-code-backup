'use strict';
// test/expense-approval-cap-1231.test.js
// سقف اعتماد المصاريف (قرار محمد ٣١ ديسمبر): meta.DEFAULT_SETTINGS.expense_approval_cap = 5000
//   ≤ السقف ⇒ يعدّي · > السقف ⇒ اعتماد أعلى (مش رفض) · تجاوز العربية من trucks.expense_cap.
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'db'));
const SG = require(path.join(ROOT, 'spendgate'));
const M = require(path.join(ROOT, 'meta'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

// المفتاح مقفول عشان نقيس السقف لوحده، مش مفتاح التأكيد
try { D.setSetting('money_owner_confirm', '0'); } catch (e) { }

ok(+M.DEFAULT_SETTINGS.expense_approval_cap === 5000, 'السقف الافتراضي ٥٬٠٠٠ من meta (مصدر واحد)', M.DEFAULT_SETTINGS.expense_approval_cap);

function run(amount, extra) {
  try {
    const r = SG.check(Object.assign({ entity: 'expenses', code: 'EXP-T1', amount: amount, cur: 'EGP', bad: bad }, extra || {}));
    return { threw: false, r: r };
  } catch (e) { return { threw: true, msg: String(e && e.message || e) }; }
}

const under = run(4999);
ok(under.threw === false, '٤٬٩٩٩ يعدّي من غير اعتماد أعلى', under);
const over = run(5001);
ok(over.threw === true && /سقف الاعتماد/.test(over.msg), '٥٬٠٠١ يطلب اعتماد أعلى', over.msg);

// السقف من الإعدادات بيتّبع فورًا
D.setSetting('expense_approval_cap', 8000);
const under2 = run(7999);
ok(under2.threw === false, 'لما الإعداد بقى ٨٬٠٠٠ ⇒ ٧٬٩٩٩ يعدّي', under2);
const over2 = run(8001);
ok(over2.threw === true, 'و٨٬٠٠١ يطلب اعتماد', over2.msg);
D.setSetting('expense_approval_cap', 5000);

// كيان تاني مالوش علاقة بالسقف
const other = run(90000, { entity: 'custody' });
ok(other.threw === false, 'كيان تاني (custody) مابيتقيسش بسقف المصاريف', other);

// تجاوز العربية
try {
  D.db.prepare("INSERT OR REPLACE INTO operations(code, truck) VALUES('OP-CAP','TRK-CAP')").run();
  D.db.prepare("INSERT OR REPLACE INTO trucks(code, expense_cap) VALUES('TRK-CAP','3000')").run();
} catch (e) { console.log('  (تحضير العربية فشل: ' + e.message + ')'); }
const truckOver = run(4000, { operation: 'OP-CAP' });
ok(truckOver.threw === true && /3,000|٣٬٠٠٠/.test(truckOver.msg || ''), 'عربية expense_cap=3000 ومصروف ٤٬٠٠٠ ⇒ اعتماد أعلى بسقف العربية', truckOver.msg);

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
