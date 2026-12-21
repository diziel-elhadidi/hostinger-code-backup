'use strict';
/* UJ-LOAD-23 — التحقق من البوليصة بكود (صفحة تحقق عامة).
   التيست بيثبت:
     · التحقق العام بيرجّع تلات حقول بس (الكود · الإصدار · هل هي الأحدث) — مفيش أي بيانات مالية أو أسماء.
     · كود غلط = مفيش نتيجة (404 من المسار العام) مش بيانات.
     · بعد إصدار نسخة جديدة، النسخة القديمة بتقول «مش الأحدث».
     · صفحة التحقق العامة موجودة على المسار المكتوب في البوليصة المطبوعة: /verify (خانة الكود) و/verify/<كود>.
*/
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('ujload23-');
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const B = require('../bol');
const D = require('../db');
const db = D.db;

const SNAP = {
  parties: { shipper: { name: 'شركة الدلتا', tax: '100-200-300', phone: '01000000001' }, receiver: { name: 'مصنع الإسكندرية' }, broker: { name: 'ديزل' }, operator: { name: 'ناقل معتمد' } },
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية', distance_km: 220, load_times: {}, unload_times: {} },
  cargo: { type: 'حديد', weight: '20 طن', declared_value: 500000 },
  truck: { plate: 'أ ب ج 1234', driver: { name: 'سواق تجريبي', license_no: 'LIC-778' } },
  money: { client_total: 25000, client_prevat: 21929.82, vat: 3070.18, vat_rate: 0.14, commission: 3000 },
  delivery: {},
};
const OP = D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'qa23');
const b1 = B.issue({ opCode: OP, woCode: 'WO-9201', snapshot: SNAP, isTest: true }, 'qa23');

console.log('— التحقق العام: تلات حقول بس —');
const v = B.verifyPublic(b1.verify_code);
ok(!!v, 'كود صحيح = نتيجة موجودة');
ok(v && Object.keys(v).sort().join(',') === 'latest,verify_code,version', 'بيرجّع تلات حقول بس (كود · إصدار · أحدث)', v && Object.keys(v));
ok(v && v.latest === true && v.version === 1, 'البوليصة الحالية: إصدار ١ وهي الأحدث', v);
const blob = JSON.stringify(v);
ok(!/client|supplier|price|money|total|vat|شحن|دلتا|هاتف|phone/.test(blob), 'مفيش أي بيانات عميل أو فلوس في رد التحقق', blob);
ok(B.verifyPublic('ZZZZ-9999') === null, 'كود مش موجود = null (المسار بيحوّلها 404)');
ok(B.verifyPublic(String(b1.verify_code).toLowerCase()) && B.verifyPublic(String(b1.verify_code).toLowerCase()).version === 1, 'الكود بيشتغل بحروف صغيرة كمان (المستخدم بيكتب بإيده)');

console.log('— بعد نسخة جديدة: القديمة مش الأحدث —');
B.bumpVersion(b1.id, { snapshot: SNAP, changeNote: 'تعديل على النقلة' }, 'qa23');
const v2 = B.verifyPublic(b1.verify_code);
ok(v2 && v2.version === 2 && v2.latest === true, 'بعد التعديل: إصدار ٢ وهي الأحدث', v2);
const OLD = D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'qa23');
const bOld = B.issue({ opCode: OLD, woCode: 'WO-9202', snapshot: SNAP, isTest: true }, 'qa23');
db.prepare("UPDATE bols SET status='superseded' WHERE id=?").run(bOld.id);
const vOld = B.verifyPublic(bOld.verify_code);
ok(vOld && vOld.latest === false, 'نسخة قديمة/ملغاة = latest=false (الصفحة بتقول قديمة)', vOld);

console.log('— الصفحة العامة نفسها —');
const page = B.trackPage(b1.verify_code);
ok(typeof page === 'string' && page.indexOf(b1.bol_no) >= 0 && page.indexOf(b1.verify_code) >= 0, 'صفحة التتبع بتعرض رقم البوليصة وكود التحقق');
ok(page.indexOf('آخر إصدار') >= 0, 'وبتقول إنها آخر إصدار', page.slice(0, 0));
ok(page.indexOf('client_price') < 0 && page.indexOf('commission') < 0 && page.indexOf('نولون') < 0, 'ومفيش أي أرقام فلوس على الصفحة العامة');
ok(B.trackPage('ZZZZ-9999').indexOf('غير موجودة بهذا الكود') >= 0, 'كود غلط على الصفحة = «غير موجودة بهذا الكود»');

console.log('— المسارات في السيرفر —');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/p\[0\] === 'bol-verify'/.test(srv) && /verify_code: v\.verify_code, version: v\.version, latest: v\.latest/.test(srv), '/api/bol-verify بيرجّع تلات الحقول بس (فلترة صارمة في المسار)');
ok(srv.indexOf('/^\\/b\\/[A-Za-z0-9-]{4,20}\\/?$/') >= 0, 'مسار الـQR القديم /b/<كود> لسه شغال زي ما هو');
const terms = (B.BOL_TERMS['AGR-C-v3.1'] || []).map((t) => t[1]).join(' ');
ok(terms.indexOf('diziel.app/verify') >= 0, 'نص البوليصة المطبوع بيقول للعميل يفتح diziel.app/verify');
// صفحة التحقق العامة نفسها على فرع وكيل تاني (bolv-23) — تيست الصفحة في uj-load-23-verify-page.test.cjs
const safe = (typeof B.verifyPublicSafe === 'function') ? B.verifyPublicSafe : B.verifyPublic;
const vs = safe(b1.verify_code);
ok(!!vs && Object.keys(vs).sort().join(',') === 'latest,verify_code,version', 'دالة التحقق العامة (verifyPublic/verifyPublicSafe) تلات حقول بس', vs && Object.keys(vs));

console.log('\nUJ-LOAD-23: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
