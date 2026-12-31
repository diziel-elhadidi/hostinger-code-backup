'use strict';
// ============================================================================
// DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS (٣٠/١٢/٢٠٢٦)
//   (١) الرقم اللي البوابات بتحسب عليه: كان client_price (٢١٬٥٠٠) والفاتورة cinv (٢٢٬١٤٥) — الإداري ٣٪ (٦٤٥) ماكانش في أي تفصيل.
//       بقى مصدر واحد: paygate.clientTotalDue.
//   (٢) سقف التحصيل قبل التسليم كان ٦٠٪ (عربون + بعد التحميل) من client_price ⇒ بقى ١٠٠٪ من مستحق العميل.
//   (٣) المتحصل مصدر واحد: ليدجر معتمد + bol_payments (paygate.paidFor) — البوابتين بيستخدموه.
// التشغيل: node test/57-DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-g57-deliver-ledger');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const PG = require('../paygate');
const DG = require('../delivergate');
const D = require('../db');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const PGSRC = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
const DGSRC = fs.readFileSync(path.join(__dirname, '..', 'delivergate.js'), 'utf8');

const OP = 'OP-2026-130068';
const op = { code: OP, offer: '', status: 'في الطريق', client_price: 21500, cinv: 22145, c_cur: 'جنيه', c_class: 'شركة', pay_terms: 'نقدي', c_vat: 'لا' };
const comp = { maps: { ops: new Map([[OP, op]]), off: new Map() }, R: { operations: [op] } };

console.log('== ١) الرقم اللي البوابات بتحسب عليه = مستحق العميل (فيه الإداري) ==');
ok('DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS clientTotalDue مصدَّرة', typeof PG.clientTotalDue === 'function');
ok('المستحق = ٢٢٬١٤٥ (٢١٬٥٠٠ + إداري ٣٪ ٦٤٥)', PG.clientTotalDue(op) === 22145, PG.clientTotalDue(op));
const bd = typeof PG.moneyBreakdown === 'function' ? PG.moneyBreakdown(op) : {};
ok('التفصيل بيوري الإداري ٦٤٥ ونسبته ٣٪', bd.admin_fee === 645 && Math.abs((bd.admin_fee_pct || 0) - 0.03) < 1e-9, bd);
const chk0 = PG.check(OP, comp);
ok('بوابة التحميل: الأساس ٢٢٬١٤٥ مش ٢١٬٥٠٠', chk0.base === 22145, chk0.base);
ok('العربون ١٠٪ = ٢٬٢١٤٫٥', chk0.required === 2214.5, chk0.required);
ok('رد البوابة بيوري سعر النقلة والإداري (مش رقم غامض)', chk0.price === 21500 && chk0.admin_fee === 645, { p: chk0.price, a: chk0.admin_fee });

console.log('== ٢) الدورة الكاملة: عربون → ٦٠٪ → ٤٠٪ ⇒ المتحصل ٢٢٬١٤٥ ==');
D.db.prepare("INSERT INTO bol_payments(bol_id,operation,amount,cur,paid_at,ref,status,created_by,created_at) VALUES(NULL,?,?,?,?,?,?,?,?)").run(OP, 2214.5, 'جنيه', '2026-12-30', 'TX-57-DEP', 'مدفوعة', 'test', '2026-12-30 20:00:00');
const p1 = PG.paidFor(comp, OP);
ok('العربون من bol_payments بيتقرا (٢٬٢١٤٫٥)', p1.collected === 2214.5, p1);
const c1 = PG.check(OP, comp);
ok('بوابة التحميل مفتوحة بعد العربون (missing=0)', c1.ok === true && c1.missing === 0, { ok: c1.ok, missing: c1.missing });
const ins = D.db.prepare("INSERT INTO ledger(code,date,type,party,operation,net,currency,review,void,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)");
ins.run('TX-57-60', '2026-12-30', 'تحصيل من عميل', 'QA2-CL1', OP, 11072.5, 'جنيه', 'معتمد', '', '2026-12-30 20:05:00');
const d1 = DG.check(OP, comp);
ok('قيد الليدجر المعتمد بيتحسب في بوابة التسليم (٦٠٪ ⇒ ١٣٬٢٨٧)', d1.collected === 13287, d1.collected);
// ٣٠/١٢/٢٠٢٦ (DELIVERY-GATE-ON-PRICE): المستحق عند التسليم بقى سعر العميل ٢١٬٥٠٠ ⇒ الباقي ٨٬٢١٣ مش ٨٬٨٥٨ (التوقع القديم اتغيّر بقرار)
ok('الباقي ٨٬٢١٣ لسه مقفول على التسليم', d1.ok === false && d1.missing === 8213, { ok: d1.ok, missing: d1.missing });
ins.run('TX-57-40', '2026-12-30', 'تحصيل من عميل', 'QA2-CL1', OP, 8858, 'جنيه', 'معتمد', '', '2026-12-30 20:10:00');
const d2 = DG.check(OP, comp);
ok('الدورة قفلت: المتحصل ٢٢٬١٤٥ والباقي صفر', d2.collected === 22145 && d2.missing === 0 && d2.ok === true, { c: d2.collected, m: d2.missing, ok: d2.ok });
ok('مصدر واحد: نفس الرقم من paygate (٢٢٬١٤٥)', PG.paidFor(comp, OP).collected === 22145, PG.paidFor(comp, OP).collected);

console.log('== ٣) قيد غير معتمد مايتحسبش (فشل مغلق) ==');
ins.run('TX-57-PEND', '2026-12-30', 'تحصيل من عميل', 'QA2-CL1', OP, 1000, 'جنيه', 'بانتظار الاعتماد', '', '2026-12-30 20:15:00');
ok('قيد بانتظار الاعتماد مش داخل في المتحصل', PG.paidFor(comp, OP).collected === 22145, PG.paidFor(comp, OP).collected);

console.log('== ٤) الكود: سقف ١٠٠٪ ومصدر واحد ==');
// ٣١/١٢/٢٠٢٦: السقف اتنقل لدالة واحدة (paygate.collectCapCheck) بتستخدمها المسارات التلاتة
// (تسجيل القيد · اعتماده · فحص الدليل). الفحص بقى على المصدر الواحد بدل التعبير المتكرر.
ok('سقف التحصيل قبل التسليم = ١٠٠٪ من مستحق العميل', (() => {
  const PG = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
  const inHelper = /function collectCapCheck[\s\S]*?clientTotalDue\(o\)[\s\S]*?return \{ ok:/.test(PG);
  const wired = /collectCapCheck\(o\.code, full\.net, null\)/.test(SRC);
  return inHelper && wired;
})());
ok('السقف مش محسوب على client_price الخام', !/\(\+o\.client_price \|\| 0\) \* \(\(\+_ps\[0\]/.test(SRC));
// ٣٠/١٢/٢٠٢٦ (DELIVERY-GATE-ON-PRICE): القرار اتغيّر — بوابة التسليم على سعر العميل (price) مش cinv
ok('بوابة التسليم بتقارن على سعر العميل (price)', /const due = r2\(num\(o\.client_price\) \|\| require\('\.\/paygate'\)\.clientTotalDue\(o\)\);/.test(DGSRC));
ok('بوابة التسليم بتقرا المتحصل من paygate.paidFor (ليدجر + bol_payments)', /require\('\.\/paygate'\)\.paidFor\(comp, opCode\)/.test(DGSRC));
ok('البوابة بتحسب على clientTotalDue مش client_price', /const base = clientTotalDue\(o\);/.test(PGSRC));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
