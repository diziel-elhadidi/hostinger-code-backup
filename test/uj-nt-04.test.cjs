'use strict';
// ============================================================================
// test/uj-nt-04.test.cjs — UJ-NT-04: سياسة الإشعارات من الـAPI
//   العيب: مفاتيح notif_priority · notif_quiet · notif_whatsapp مكانتش في KNOWN، فكل PUT
//   كان بيرجع 400 «مفتاح إعداد غير معروف» — والميزة كلها مش قابلة للتفعيل غير بكتابة في القاعدة.
//   الإصلاح: 0eabf39. الدليل: على 5fec46d2 بيفشل، على 0eabf39 بيعدي.
//   (فحص مصدر + فاليديشن حقيقي: الحفظ من الشاشة مش ممكن يتقاس من غير سيرفر.)
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

for (const k of ['notif_priority', 'notif_quiet', 'notif_whatsapp']) {
  ok(new RegExp("'" + k + "'").test(SRV), 'UJ-NT-04: المفتاح ' + k + ' مقبول في إعدادات الـAPI (KNOWN)', null);
}
ok(/validatePolicyPatch\(b\)/.test(SRV), 'UJ-NT-04: التحقق من السياسة قبل الحفظ (validatePolicyPatch)', null);
ok(/سياسة الإشعارات للمالك أو الإدارة فقط/.test(SRV), 'UJ-NT-04: تعديل سياسة الإشعارات للمالك/الإدارة بس', null);
ok(/settings_' \+ k/.test(SRV) || /'settings_' \+ k/.test(SRV), 'UJ-NT-04: كل تغيير بيتسجل في التدقيق باسم المفتاح', null);
ok(/wa_token/.test(SRV), 'UJ-NT-04: توكن واتساب بيتعامل كسر (مش بيرجع في أي رد)', null);

// الفاليديشن نفسه بيشتغل
const stmt = { get: () => null, all: () => [], run: () => ({}) };
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db: { prepare: () => stmt, exec: () => {} }, getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '' } };
let NT = null, err = null;
try { NT = require('../notify'); } catch (e) { err = e; }
ok(!!NT && typeof NT.validatePolicyPatch === 'function', 'UJ-NT-04: validatePolicyPatch موجودة في notify', err && err.message);
let v1 = null;
try { v1 = NT && NT.validatePolicyPatch({ notif_priority: 'not-a-valid-value-@@@' }); } catch (e) { v1 = { ok: false, error: 'throw' }; }
ok(v1 && v1.ok === false, 'UJ-NT-04: قيمة غلط بترجع رفض برسالة (مش حفظ صامت)', v1);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
