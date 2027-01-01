'use strict';
// ============================================================================
// PAY-LEDGER-LINK — الدفعة الواحدة ما تتعدّش مرتين في بوابة الدفع
//
//   قبل: paygate.paidFor كان بيجمع قيود الليدجر (own + share) **و** bol_payments.
//   ومن ٣١ ديسمبر payments.js بقى بيعمل قيد تحصيل في الليدجر لكل دفعة مؤكدة،
//   فكل دفعة بتتحسب مرتين: البوابة تشوف العميل دافع ضعف اللي دفع، وتعدّي
//   تحميل/تسليم قبل ما يتحصّل النص.
//
//   بعد (قرار محمد 329166478 — ١ يناير ٢٠٢٧): قيد الدفعة بيحمل ربط ثابت
//   ledger.source_ref = 'PAY:<id>'، والبوابة تستثني أي دفعة bol_payments ليها ربط.
//   الدفعات القديمة (قبل ٣١ ديسمبر) ملهاش ربط ⇒ تفضل تتحسب من bol_payments زي ما هي.
//
//   التشغيل: node test/PAY-LEDGER-LINK.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g9-pay-ledger-link');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PG = require('../paygate');
const SRC_PAY = fs.readFileSync(path.join(__dirname, '..', 'payments.js'), 'utf8');
const SRC_GATE = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');

const OP = 'OP-PLL-1';
const CLIENT = 'CL-PLL-1';
const OFF = 'OFF-PLL-1';

// النقلة في صورة compute — paidFor بيقرا منها سعر العميل وعملته
const opRow = { code: OP, offer: OFF, client: CLIENT, client_price: 10000, c_cur: 'جنيه' };
const comp = { maps: { ops: new Map([[OP, opRow]]) }, R: { operations: [] } };

const insPay = D.db.prepare("INSERT INTO bol_payments(bol_id,operation,amount,cur,paid_at,status,created_by,created_at) VALUES(NULL,?,?,?,?,?,?,?)");
const insLed = D.db.prepare("INSERT INTO ledger(date,type,party,operation,net,currency,review,void,is_test,created_at,source_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?)");

// ١) دفعة قديمة (٢٠ ديسمبر): bol_payments بس — مفيش قيد ليدجر
const pOld = Number(insPay.run(OP, 1000, 'جنيه', '2026-12-20', 'مدفوعة', 'u', '2026-12-20').lastInsertRowid);

// ٢) دفعة جديدة (٣١ ديسمبر): bol_payments + قيد ليدجر مربوط
const pNew = Number(insPay.run(OP, 500, 'جنيه', '2026-12-31', 'مدفوعة', 'u', '2026-12-31').lastInsertRowid);
insLed.run('2026-12-31', 'تحصيل من عميل', CLIENT, OP, 500, 'جنيه', 'معتمد', '', 0, '2026-12-31', 'PAY:' + pNew);

// ٣) قيد تحصيل يدوي قديم (مش جاي من دفعة) — لازم يتعدّ من الليدجر زي ما هو
insLed.run('2026-12-22', 'تحصيل من عميل', CLIENT, OP, 250, 'جنيه', 'معتمد', '', 0, '2026-12-22', null);

const r = PG.paidFor(comp, OP);

console.log('== PAY-LEDGER-LINK ==');
ok('payments.js بيكتب ربط ثابت PAY:<id> على قيد الدفعة', /source_ref:\s*'PAY:'\s*\+\s*id/.test(SRC_PAY));
ok('البوابة بتستثني الدفعات المربوطة', /source_ref/.test(SRC_GATE) && /_linked\.has/.test(SRC_GATE));
ok('الدفعة القديمة (ملهاش ربط) لسه بتتحسب من bol_payments', r.payments === 1000, r);
ok('الدفعة المربوطة ما اتعدّتش تاني من bol_payments', r.payments !== 1500, r);
ok('قيود الليدجر المعتمدة بتتعدّ (٥٠٠ مربوط + ٢٥٠ يدوي)', r.own === 750, r);
ok('collected = ١٧٥٠ مش ٢٢٥٠ (مفيش عدّ مزدوج)', r.collected === 1750, r);

// ٤) نفس الدفعة لو اتشالت من الليدجر (إلغاء القيد) ⇒ ترجع تتحسب من bol_payments
D.db.prepare("UPDATE ledger SET void='نعم' WHERE source_ref=?").run('PAY:' + pNew);
const r2 = PG.paidFor(comp, OP);
ok('قيد ملغي مايتعدّش من الليدجر', r2.own === 250, r2);
ok('والدفعة المربوطة بقيد ملغي ترجع من bol_payments (ما تختفيش)', r2.payments === 1500, r2);
ok('collected بعد الإلغاء = ١٧٥٠', r2.collected === 1750, r2);

console.log('\nPAY-LEDGER-LINK: ' + pass + ' ناجح / ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
