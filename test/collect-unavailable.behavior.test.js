'use strict';
// ============================================================================
// test/collect-unavailable.behavior.test.js — COLLECT-UNAVAILABLE
//   فشل قراءة حالة تحصيل العميل = خطأ (٤٠٩) مش قرار «مفيش وقف» — ممنوع أي تحصيل
//   يعدّي على حالة مش متأكدين منها، في أي وضع (حتى warn). اللي بيتقاس (قيمة):
//   code · status · read_failed. والـstatusFn متحقن، فمفيش قاعدة بيانات مطلوبة للقراءة.
//   الهارنس: test/_api-fixture.js (noServer)
//   node test/collect-unavailable.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('cunavail', { noServer: true });
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const C = require('../collect');
const throwing = () => { const e = new Error('DB is locked'); e.code = 'SQLITE_BUSY'; throw e; };

// ١) فشل القراءة ⇒ ٤٠٩ مقفول، مش ٥٠٠ ومش «عدّي»
let r1;
try { r1 = C.guard('CL-CU', { username: 't' }, {}, throwing); } catch (e) { r1 = { thrown: true, status: e.status, message: String(e.message || '') }; }
ok(!r1.thrown, 'فشل القراءة مابيرميش خطأ خام للمستخدم', r1);
ok(r1 && r1.ok === false, 'فشل القراءة = مرفوض (fail-closed)', r1 && { ok: r1.ok, code: r1.code });
ok(r1 && r1.code === 'COLLECT_UNAVAILABLE', 'الكود COLLECT_UNAVAILABLE', r1 && r1.code);
ok(r1 && r1.status === 409, 'الحالة ٤٠٩ مش ٥٠٠', r1 && r1.status);
ok(r1 && r1.read_failed === true, 'معلَّم إنه فشل قراءة', r1 && r1.read_failed);
ok(r1 && /مش شغال|المسؤول المالي/.test(String(r1.why || '')), 'رسالة عربية مفهومة', r1 && String(r1.why).slice(0, 80));

// ٢) guardOrThrow بيحوّلها لخطأ ٤٠٩ بالكود
const t2 = (() => { try { C.guardOrThrow('CL-CU', { username: 't' }, {}, throwing); return { thrown: false }; } catch (e) { return { thrown: true, status: e.status, code: e.code }; } })();
ok(t2.thrown === true && t2.status === 409 && t2.code === 'COLLECT_UNAVAILABLE', 'guardOrThrow بيرمي ٤٠٩ COLLECT_UNAVAILABLE', t2);

// ٣) عميل متوقف فعليًا ⇒ مرفوض بسبب الخدمة (مش ٤٠٩)
const susp = () => ({ clients: [{ party: 'CL-CU', suspended: true, due: 5000, overdue: 2000, days: 40, oldest: 40 }] });
const r3 = (() => { try { return C.guard('CL-CU', { username: 't' }, {}, susp) || {}; } catch (e) { return { thrown: true, status: e.status, code: e.code }; } })();
ok((r3.ok === false || r3.thrown) && r3.code === 'SERVICE_STOP', 'عميل متوقف: مرفوض بسبب الخدمة (SERVICE_STOP) مش بسبب القراءة', r3);

// ٤) عميل مش متوقف ⇒ بيعدي
const clear = () => ({ clients: [] });
const r4 = (() => { try { return C.guard('CL-CU', { username: 't' }, {}, clear) || {}; } catch (e) { return { thrown: true, status: e.status, code: e.code }; } })();
ok(!r4.thrown && r4.ok === true, 'عميل مش متوقف: بيعدي', r4);

console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
F.done();
process.exit(fail ? 1 : 0);
