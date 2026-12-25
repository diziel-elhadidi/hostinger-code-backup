'use strict';
// ============================================================================
// test/uj-money-bump-raw-write.test.js — فئة «كتابة SQL خام على جدول داخل في computeAll من غير D.bump()»
// ----------------------------------------------------------------------------
// المشكلة: computeAll بيحفظ ناتجه في كاش مفتاحه نسخة البيانات (D.getVersion). أي كتابة
//   بـD.insert/D.update/D.remove بتنادي bump() جوه db.js. لكن موديول بيكتب بـSQL خام
//   (D.db.prepare('INSERT/UPDATE…')) على جدول داخل في computeAll من غير bump، الكاش
//   بيفضل يرجّع الرقم القديم — والموظف يقرا رقم غلط في نفس الطلب.
//
// الدليل المطلوب: بعد الكتابة الخام، computeAll في نفس الطلب لازم يعكس الكتابة.
//   على e9547ede (قبل الإصلاح) الحالتين بيفشلوا، وبعد إضافة bump() بينجحوا.
//
// الحالتين:
//   أ) custodyflow.recordDelegation → UPDATE custody خام (custody جدول داخل في computeAll)
//   ب) expbearer.decide(approve)   → UPDATE expenses SET bearer خام (expenses جدول داخل في computeAll)
//
// التشغيل: node test/uj-money-bump-raw-write.test.js
//   لتشغيل نفس الاختبار على النسخة القديمة من الموديولين:
//   CUSTODYFLOW_JS=/path/old/custodyflow.js EXPEARER_JS=/path/old/expbearer.js node test/…
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

// نفس نمط test/compute-null-type.test.js: قاعدة في مجلد مؤقت بعلامة .drill
const DIR = process.env.DZ_MONEYBUMP_DATA || path.join(os.tmpdir(), 'dz-test-moneybump');
if (!process.env.DZ_MONEYBUMP_DATA) {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, '.drill'), '');
}
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

// ستد الحارس: التيست بيقيس الـbump مش الحارس — نفس نمط test/uj-notes-sharp.test.js
try { const ep = require.resolve(path.join(__dirname, '..', 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(__dirname, '..', 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const K = require('../compute');
const CF = require(process.env.CUSTODYFLOW_JS || '../custodyflow');
const EB = require(process.env.EXPEARER_JS || '../expbearer');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => {
  const have = cols(t);
  const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x]));
};
const row = (t, code) => D.db.prepare(`SELECT * FROM "${t}" WHERE code=?`).get(code);

// ---------------------------------------------------------------------------
// أ) العهدة: التفويض بالنيابة (custodyflow.recordDelegation)
// ---------------------------------------------------------------------------
ins('custody', { code: 'CU-BUMP-1', operation: 'OP-BUMP-1', side: 'العميل', amount: 500, review: '', void: '', custody_place: '', custody_at: '' });
ok(!!row('custody', 'CU-BUMP-1'), 'أ٠) سجل عهدة اتسجل');
D.bump();   // التهيئة نفسها مش موضوع الاختبار — بنلغى الكاش عشان خط الأساس يكون طازة

const c1 = K.computeAll();
const cu1 = (c1.R.custody || []).find((x) => x.code === 'CU-BUMP-1');
ok(!!cu1, 'أ١) computeAll شايف سجل العهدة');
ok(!!cu1 && !cu1.delegate_name, 'أ٢) مفيش مفوَّض قبل التفويض', cu1 && cu1.delegate_name);

let dErr = null;
try { CF.recordDelegation('OP-BUMP-1', { name: 'سامي عبد الله', role: 'مشرف تحميل', at: '2026-12-22T10:00:00.000Z', by_user: 'acc1' }); }
catch (e) { dErr = e; }
ok(!dErr, 'أ٣) التفويض اتسجل من غير خطأ', dErr && dErr.message);

// الحقيقة في القاعدة — لو دي فشلت المشكلة مش في الكاش
const raw1 = row('custody', 'CU-BUMP-1');
ok(raw1 && raw1.delegate_name === 'سامي عبد الله', 'أ٤) اسم المفوَّض مكتوب في القاعدة', raw1 && raw1.delegate_name);

// الاختبار الحقيقي: نفس الطلب، نفس الكاش — لازم يعكس الكتابة
const c2 = K.computeAll();
const cu2 = (c2.R.custody || []).find((x) => x.code === 'CU-BUMP-1');
ok(!!cu2 && cu2.delegate_name === 'سامي عبد الله', 'أ٥) computeAll في نفس الطلب بيعكس التفويض الجديد', cu2 && cu2.delegate_name);
ok(!!cu2 && cu2.delegate_role === 'مشرف تحميل', 'أ٦) صفة المفوَّض ظاهرة كمان', cu2 && cu2.delegate_role);

// ---------------------------------------------------------------------------
// ب) المصروف: تحويل «مين يتحمل» (expbearer.request → decide approve)
// ---------------------------------------------------------------------------
ins('expenses', { code: 'EX-BUMP-1', date: '2026-12-20', category: 'كارتة الطريق', amount: 700, status: 'معتمد', bearer: 'على العميل', created_by: 'acc1', requested_by: 'acc1' });
ok(!!row('expenses', 'EX-BUMP-1'), 'ب٠) مصروف معتمد اتسجل');
D.bump();   // نفس السبب: خط الأساس لازم يكون طازة قبل الكتابة اللي بنقيسها

const e1 = K.computeAll();
const ex1 = (e1.R.expenses || []).find((x) => x.code === 'EX-BUMP-1');
ok(!!ex1 && ex1.bearer === 'على العميل', 'ب١) computeAll شايف «على العميل» قبل التحويل', ex1 && ex1.bearer);

const requester = { username: 'ops1', name: 'مشرف تشغيل', role: 'operations' };
const approver = { username: 'acc1', name: 'محاسب', role: 'accountant' };
let tId = null, tErr = null;
try {
  const req = EB.request(requester, 'EX-BUMP-1', 'على الشركة', 'الكارتة دي على الشركة مش على العميل');
  tId = (req && (req.id || (req.transfers && req.transfers.length ? req.transfers[req.transfers.length - 1].id : null))) || null;
} catch (e) { tErr = e; }
if (!tId) { try { tId = Number(D.db.prepare("SELECT id FROM expense_bearer_transfers WHERE expense='EX-BUMP-1' ORDER BY id DESC LIMIT 1").get().id); } catch (e) { } }
ok(!!tId, 'ب٢) طلب التحويل اتسجل', tErr && tErr.message);

let aErr = null;
try { EB.decide(approver, tId, 'approve', 'معتمد — الكارتة على الشركة', false); }
catch (e) { aErr = e; }
ok(!aErr, 'ب٣) الموافقة اتعملت من غير خطأ', aErr && aErr.message);

const raw2 = row('expenses', 'EX-BUMP-1');
ok(raw2 && raw2.bearer === 'على الشركة', 'ب٤) المسؤول الجديد مكتوب في القاعدة', raw2 && raw2.bearer);

const e2 = K.computeAll();
const ex2 = (e2.R.expenses || []).find((x) => x.code === 'EX-BUMP-1');
ok(!!ex2 && ex2.bearer === 'على الشركة', 'ب٥) computeAll في نفس الطلب بيعكس تحويل المسؤولية', ex2 && ex2.bearer);

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
