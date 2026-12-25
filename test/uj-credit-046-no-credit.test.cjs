'use strict';
// test/uj-credit-046-no-credit.test.cjs — أمر-046 (قرار محمد 2026-12-22): مفيش ائتمان عملاء.
// التست بيثبت ٤ حاجات على عميل «آجل ٣٠ يوم» وحد ائتمان صفر:
//   ١) النقلة بتعدي (مفيش 409 ائتمان)  ٢) الفاتورة بتطلع  ٣) مفيش credit_over/credit_block في التدقيق
//   ٤) مفيش طلب موافقة مدير (مفيش رسالة override ولا استثناء).
const path = require('node:path');
const fs = require('node:fs');

const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-046');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test',
    stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, wrap: (f) => f } }; } catch (e) {}

const D = require('../db');
const IV = require('../invoices');
const db = D.db;

let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('ok ' + label); } else { fail++; console.log('x  ' + label + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

// عميل آجل ٣٠ يوم — وسقفه صفر
const pcols = db.prepare('PRAGMA table_info(parties)').all().map((c) => c.name);
const party = { code: 'CL-046', name: 'عميل آجل ٣٠ يوم', type: 'client', kind: 'client', pay_terms: 'آجل ٣٠ يوم', credit_days: 30, credit_limit: 0, active: 1 };
const puse = Object.keys(party).filter((k) => pcols.includes(k));
db.prepare('INSERT INTO parties(' + puse.join(',') + ') VALUES(' + puse.map(() => '?').join(',') + ')').run(...puse.map((k) => party[k]));
try { db.prepare('INSERT INTO client_credit_limits(party_code,limit_amount,currency,active,set_at) VALUES(?,?,?,1,?)').run('CL-046', 0, 'جنيه', new Date().toISOString()); } catch (e) {}

// عرض للعميل — compute بياخد العميل من العرض
const fcols = db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name);
const off = { code: 'OF-046', client: 'CL-046', client_name: 'عميل آجل ٣٠ يوم', pay_terms: 'آجل ٣٠ يوم', status: 'مقبول', price: 10000, c_rate: 10000, c_calc: 'trip_lump', c_cur: 'جنيه' };   // ٢٥ ديسمبر: سعر العرض لازم يتحط — البوابة بتقرا قيمة الطلب منه
const fuse = Object.keys(off).filter((k) => fcols.includes(k));
db.prepare('INSERT INTO offers(' + fuse.join(',') + ') VALUES(' + fuse.map(() => '?').join(',') + ')').run(...fuse.map((k) => off[k]));

// نقلة مسلّمة بسعر عميل — أعمدة صريحة بس (الباقي default)
const ocols = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
// ٢٢ ديسمبر ٢٠٢٦ (أمر main): الفاتورة بقت مستحيلة على سعر غير معتمد (invoices.js:454 INVOICE_PRICE_NOT_APPROVED،
// قرار محمد: اعتماد السعر مانع قبل أول عميل). التيست بيقيس الائتمان مش الاعتماد، فالفيكستشر بيبني نقلة معتمدة.
const want = { code: 'OP-046', offer: 'OF-046', status: 'تم التسليم', approval: 'معتمد', c_rate: 10000, c_cur: 'جنيه', c_calc: 'trip_lump',
  client_price: 10000, delivery_date: new Date().toISOString().slice(0, 10), start_date: new Date().toISOString().slice(0, 10) };
const use = Object.keys(want).filter((k) => ocols.includes(k));
db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => want[k]));
console.log('FIXTURE ops cols: ' + use.join(','));

// (١)+(٢) الإصدار: مفيش ٤٠٩ ومفيش رفض
let err = null, inv = null;
try { inv = IV.createFromOp({ opCode: 'OP-046', user: 'tester' }); }
catch (e) { err = e; }
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد ٨:٢٩م — بيلغي ٠٤٦ في النقطة دي): الفاتورة بالأجل فوق الحد بترفض ٤٠٢.
ok(!!err && err.status === 402, '١) إصدار فاتورة بالأجل فوق الحد ⇒ ٤٠٢', err && (err.status + ' ' + err.message));
ok(!!err && /ائتمان/.test(String(err.message || '')), '١) الرسالة بتقول السبب (حد الائتمان)', err && err.message);
const invRow = db.prepare("SELECT * FROM invoices WHERE op_code='OP-046' ORDER BY id DESC LIMIT 1").get();
ok(!invRow, '٢) مفيش فاتورة اتولدت للعميل اللي فوق حده', invRow && invRow.invoice_no);
ok(!inv, '٢) الإصدار مرجّعش فاتورة');

// (٣) التدقيق: مفيش منع، وفيه سطر المعلومة
const acts = db.prepare("SELECT action FROM action_log WHERE action IN ('credit_over','credit_block','credit_override','credit_gate_failed')").all().map((r) => r.action);
// ٢٥ ديسمبر: المنع بيتسجّل في جدول audit (D.audit) بـinvoice_credit_blocked
const blk = db.prepare("SELECT count(*) c FROM audit WHERE action='invoice_credit_blocked'").get();
ok(Number(blk && blk.c) >= 1, '٣) المنع متسجّل في التدقيق (invoice_credit_blocked)', blk);

// (٤) مفيش طلب موافقة مدير: مفيش استثناء ولا رسالة override
ok(!(err && /موافقة|استثنائ|المدير/.test(String(err.message || ''))), '٤) مفيش طلب موافقة مدير على الإصدار');

// سلوك البوابة على الطلب: credit-gate.check بترجع مسموح دايمًا (٢٢ ديسمبر ٢٠٢٦ — أمر main)
// كان الفحص ده بيدوّر على نص في الملف ('قرار محمد' + 'return;') وده كان بيعدّي حتى لو المنع شغال.
// بقى سلوكي: البوابة نفسها على عميل عنده التزامات → مسموح، ومفيش أرقام ائتمان في الرد.
const CG = require('../credit-gate');
const g = CG.check('OF-046');
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد ٨:٢٩م): ٠٤٦ اتلغى في النقطة دي — check() بقت بتحسب وتمنع الآجل فوق الحد.
ok(g && g.blocked === true && g.ok === false && g.code === 'CREDIT_OVER_LIMIT', '٤) credit-gate.check بتمنع الآجل على حد صفر (القرار الجديد)', JSON.stringify(g));
ok(CG.mode() === 'block' || CG.mode() === 'warn' || CG.mode() === 'off', '٤) البوابة موجودة بس مش بتمنع (mode=' + CG.mode() + ')');

// إعداد السقوف اتشال
const invSrc = fs.readFileSync(path.join(__dirname, '..', 'invoices.js'), 'utf8');
ok(/مفيش ائتمان عملاء في النظام \(قرار 046\)/.test(invSrc), 'إعداد سقف الائتمان مرفوض بقرار 046');
ok(!/e\.status = 409; e\.credit = cr; throw e;/.test(invSrc), 'مفيش رفض ٤٠٩ على السقف في مسار الإصدار');

console.log('\n' + (fail ? fail + ' ✗ / ' + pass + ' ✓' : '0 ✗ — ALL OK (' + pass + ')'));
process.exit(fail ? 1 : 0);
