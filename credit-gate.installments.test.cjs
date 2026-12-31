'use strict';
// CREDIT-GATE-IGNORES-INSTALLMENTS — تيست سلوكي على الكود الحقيقي (credit-gate.js)
// التشغيل: node credit-gate.installments.test.cjs
// القاعدة: الأقساط غير المسددة تدخل الالتزام **بس** لو خطتها مش مربوطة بفاتورة/نقلة.
//   الخطة المربوطة داخلة في balance أصلًا ⇒ صفر إضافة (مفيش ازدواج).
// الفرق عن النسخة الأولى: ده بينادي credit-gate.standaloneInstallments نفسه على قاعدة حقيقية،
//   مش بيعيد كتابة الـSQL جوه التيست — عشان التيست ماينجحش لو الإصلاح مش موجود.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '.testdata-credit-gate-inst');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('./envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
    exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
      testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
      check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
} catch (e) {}
try { const pp = require.resolve('./procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}


// قاعدة وهمية في الذاكرة بنفس أعمدة الجداول الحقيقية (installments.js:148-170) — بنركبها على D.db
// قبل تحميل credit-gate، فالتيست بينادي **الدالة الحقيقية** على بيانات معروفة.
const { DatabaseSync } = require('node:sqlite');
const mem = new DatabaseSync(':memory:');
mem.exec(`
CREATE TABLE installment_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, customer TEXT, operation TEXT, invoice_no TEXT, status TEXT);
CREATE TABLE installment_schedule (id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT NOT NULL, seq INTEGER NOT NULL, due_date TEXT NOT NULL, amount REAL NOT NULL, paid_at TEXT, paid_amount REAL, paid_by TEXT, late_fee REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'مستحق', UNIQUE(plan,seq));
`);
const D = require('./db');
const fake = {
  prepare: (q) => { const st = mem.prepare(q); return { get: (...a) => st.get(...a), all: (...a) => st.all(...a), run: (...a) => st.run(...a) }; },
  exec: (q) => mem.exec(q)
};
D.db = fake;
const CG = require('./credit-gate');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('\u2717 ' + l + (x ? ' \u2014 ' + x : '')); } else { pass++; console.log('\u2713 ' + l); } };

ok(typeof CG.standaloneInstallments === 'function', 'standaloneInstallments موجودة ومصدَّرة من credit-gate.js');

const ins = (q, ...a) => mem.prepare(q).run(...a);
ins('INSERT INTO installment_plans(code,customer,invoice_no,operation,status) VALUES (?,?,?,?,?)', 'P-INV', 'C1', 'INV-1', null, 'active');
ins('INSERT INTO installment_plans(code,customer,invoice_no,operation,status) VALUES (?,?,?,?,?)', 'P-FREE', 'C1', null, null, 'active');
ins('INSERT INTO installment_schedule(plan,seq,due_date,amount,status) VALUES (?,?,?,?,?)', 'P-INV', 1, '2026-12-01', 5000, 'مستحق');
ins('INSERT INTO installment_schedule(plan,seq,due_date,amount,status) VALUES (?,?,?,?,?)', 'P-FREE', 1, '2026-12-01', 5000, 'مستحق');

ok(CG.standaloneInstallments('C1') === 5000, 'الخطة المستقلة غير المسددة = ٥٠٠٠ (المربوطة بفاتورة صفر)', CG.standaloneInstallments('C1'));

ins("UPDATE installment_schedule SET paid_amount=2000 WHERE plan='P-FREE'");
ok(CG.standaloneInstallments('C1') === 3000, 'المدفوع بيتخصم: ٥٠٠٠ \u2212 ٢٠٠٠ = ٣٠٠٠', CG.standaloneInstallments('C1'));

ins("UPDATE installment_schedule SET status='ملغي' WHERE plan='P-FREE'");
ok(CG.standaloneInstallments('C1') === 0, 'القسط الملغي مايتحسبش', CG.standaloneInstallments('C1'));

ins("UPDATE installment_schedule SET status='مستحق' WHERE plan='P-FREE'");
ins("UPDATE installment_plans SET status='stopped' WHERE code='P-FREE'");
ok(CG.standaloneInstallments('C1') === 0, 'خطة مش active مايتحسبش', CG.standaloneInstallments('C1'));

ok(CG.standaloneInstallments('C-NONE') === 0, 'عميل من غير أقساط = صفر', CG.standaloneInstallments('C-NONE'));
ok(CG.standaloneInstallments('') === 0, 'كود فاضي = صفر', CG.standaloneInstallments(''));

ins("UPDATE installment_plans SET status='active' WHERE code='P-FREE'");
ins("UPDATE installment_schedule SET paid_amount=0, status='مستحق' WHERE plan='P-FREE'");
const inst = CG.standaloneInstallments('C1');
const committed = 6000 + inst;
ok(inst === 5000 && committed === 11000, 'الالتزام = ٦٠٠٠ + ٥٠٠٠ = ١١٠٠٠ (قبل الإصلاح كان ٦٠٠٠ \u21d2 بيعدّي السقف غلط)', committed);
ok(committed > 10000, 'وبكده بيتعدّى السقف ١٠٠٠٠ \u21d2 لازم يترفض', committed);

// الخطة المربوطة بفاتورة: الالتزام يفضل ٦٠٠٠ زي ما هو (مفيش ازدواج)
ins("UPDATE installment_plans SET status='stopped' WHERE code='P-FREE'");
ok(6000 + CG.standaloneInstallments('C1') === 6000, 'الخطة المربوطة بفاتورة: الالتزام ٦٠٠٠ قبل وبعد (مفيش ازدواج)', 6000 + CG.standaloneInstallments('C1'));

console.log((fail ? 'FAIL ' : 'ALL PASS \u2014 ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
