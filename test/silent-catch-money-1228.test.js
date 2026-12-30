'use strict';
// ============================================================================
// SILENT-CATCH-MONEY-1228 — أربعة catch صامتة كانت بتبلع **فشل كتابة فلوس أو تدقيق**.
//   مصدر القرار: main ١٠:٣٢م («اختار الأربعة اللي بتبلع فشل كتابة فلوس أو تدقيق، وسيب اللي بتبلع لوج»).
//   المختارين:
//     ١) paygate.js   — تدقيق تجاوز بوابة الدفع (load_pay_gate_override)
//     ٢) paygate.js   — تدقيق تحذير التحرك قبل التحصيل (move_pay_gate_warn)
//     ٣) claims.js    — تدقيق قيد مطالبة نزاع في الدفتر (incident_claim_post)
//     ٤) invoices.js  — فشل إبطال كاش compute بعد تأكيد مصروف/تحصيل (D.bump)
//   المتروك عن قصد: catch بتاعة اللوج والبناء (create index، console.error) — مش فلوس.
//   node test/silent-catch-money-1228.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ١) الأربعة بقوا بيروحوا auditfail
const SITES = [
  { file: 'paygate.js', action: 'load_pay_gate_override' },
  { file: 'paygate.js', action: 'move_pay_gate_warn' },
  { file: 'claims.js', action: 'incident_claim_post' },
  { file: 'invoices.js', action: 'invoices_bump_failed' },
];
for (const s of SITES) {
  const t = src(s.file);
  ok(t.indexOf("auditfail').write") >= 0 && t.indexOf("'" + s.action + "'") >= 0, s.file + ' — ' + s.action + ' بقى بيتسجل في auditfail', null);
  // ومفيش `catch (e) {}` على سطر التدقيق ده بعد كده
  const re = new RegExp('audit\\([^\\n]*' + s.action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^\\n]*\\)\\s*;\\s*\\}\\s*catch \\(e\\) \\{\\}');
  ok(!re.test(t), s.file + ' — ' + s.action + ': مفيش catch فاضي على سطر التدقيق', null);
}

// ٢) الميكانيزم نفسه: auditfail بيكتب سطر للفشل (مش بيبلعه)
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'auditfail-'));
process.env.DATA_DIR = DIR;
const AF = require(path.join(ROOT, 'auditfail'));
const line = AF.write({ action: 'load_pay_gate_override', entity: 'operations', entity_id: 'OP-X', username: 'u1' }, new Error('audit down'));
const txt = fs.readFileSync(AF.file(), 'utf8');
ok(txt.indexOf('load_pay_gate_override') >= 0 && txt.indexOf('audit down') >= 0, 'auditfail كتب الحركة والخطأ في الملف', txt.slice(0, 120));
ok(line.indexOf('OP-X') >= 0, 'والسطر بيرجّع المرجع (النقلة)', line.slice(0, 120));
fs.rmSync(DIR, { recursive: true, force: true });

// ٣) المتروك عن قصد لسه زي ما هو (مش اتغيّر بالغلط)
ok(/catch \(e\) \{ console\.error\('confirmExpense:'/.test(src('invoices.js')), 'catch بتاعة اللوج (confirmExpense) اتسابت زي ما هي — مش فلوس', null);
ok(src('creditnotes.js').indexOf('CREATE INDEX IF NOT EXISTS credit_notes_party') >= 0, 'catch بتاعة إنشاء الفهرس اتسابت — مش فلوس', null);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
