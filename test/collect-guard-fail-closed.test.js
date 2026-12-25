'use strict';
// test/collect-guard-fail-closed.test.js — COLLECT-GUARD-FAIL-CLOSED
//
// البند: «collect.guard بيفشل مقفول — التحصيل بيتوقف».
// العيب: لو قراءة الفواتير فشلت، status() بترمي 409 COLLECT_UNAVAILABLE، والحارس
// بيبلّغها للموظف برسالة «تعذّر قراءة فواتيرك» — فالعطل اللي عندنا بيبان كأنه مشكلة
// العميل، ومفيش أي أثر في التدقيق يوضّح إن التحقق نفسه وقع ولا على أنهي عميل.
//
// الإصلاح (ب) بقرار main: المنع بيفضل زي ما هو (مفيش تغيير في قاعدة التحصيل)،
// والرسالة بقت للموظف، وكل مرة بيتسجل تدقيق service_stop_check_failed.
const H = require('./_evharness').boot('collectguard');
const C = require('../collect');

const sleep = (ms) => { const t = Date.now(); while (Date.now() - t < ms) { /* busy wait */ } };
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// وضع المنع + عميل متأخر
C.saveSettings({ service_stop_mode: 'block', service_stop_days: 30, service_stop_min_amount: 0, rate_window_months: 6 }, { username: 'tester' });
H.ins('parties', { code: 'CL-G1', name: 'عميل متأخر', type: 'عميل' });
sleep(1200);   // إعدادات collect متخزنة في كاش ثانية — نستنى الكاش يقع قبل أول نداء
const boom = () => { const e = new Error('SQLITE_BUSY: database is locked'); e.code = 'COLLECT_UNAVAILABLE'; throw e; };

// ١) التحقق وقع → الحارس لسه بيمنع (مفيش تعدية)
let threw = null;
try { C.guardOrThrow('CL-G1', { username: 'tester' }, {}, boom); } catch (e) { threw = e; }
ok(!!threw, '١) العطل مابيعدّيش حد — الحارس لسه بيمنع');
ok(threw && threw.code === 'COLLECT_UNAVAILABLE', '٢) الكود واضح COLLECT_UNAVAILABLE', threw && threw.code);
ok(threw && /التحقق من مديونية العميل مش شغال دلوقتي/.test(threw.message), '٣) الرسالة للموظف: التحقق مش شغال — كلّم المسؤول المالي', threw && threw.message);
ok(threw && !/فواتيرك/.test(threw.message), '٤) مابقتش تلوم العميل بـ«تعذّر قراءة فواتيرك»', threw && threw.message);

// ٢) سطر تدقيق بالعميل والوقت والمسار
const aud = H.db.prepare("SELECT user AS who, action, entity, code AS ref_code, detail AS meta FROM audit WHERE action='service_stop_check_failed' ORDER BY id DESC LIMIT 1").get() || {};
ok(aud.action === 'service_stop_check_failed', '٥) التدقيق اتسجل', aud.action);
ok(String(aud.ref_code) === 'CL-G1', '٦) التدقيق فيه العميل', aud.ref_code);
let meta = {};
try { meta = JSON.parse(aud.meta || '{}'); } catch (e) {}
ok(meta.where === 'collect.guard' && !!meta.at, '٧) التدقيق فيه المسار والوقت', JSON.stringify(meta).slice(0, 120));
ok(/locked/.test(String(meta.error || '')), '٨) سبب العطل مسجل', meta.error);

// ٣) المنع الأصلي لسه شغال: عميل موقوف فعلاً بيترفض
const suspendedStatus = () => ({ clients: [{ party: 'CL-G1', client: 'عميل متأخر', suspended: true, overdue: 5000, oldest_days: 60 }], mode: 'block' });
let s2 = null;
try { C.guardOrThrow('CL-G1', { username: 'tester' }, {}, suspendedStatus); } catch (e) { s2 = e; }
ok(s2 && s2.code === 'SERVICE_STOP', '٩) العميل الموقوف لسه بيترفض SERVICE_STOP', s2 && s2.code);

// ٤) عميل سليم بيعدّي
const cleanStatus = () => ({ clients: [], mode: 'block' });
const r = C.guard('CL-G1', { username: 'tester' }, {}, cleanStatus);
ok(r && r.ok === true && r.why === 'OK', '١٠) العميل السليم بيعدّي', JSON.stringify(r));

// ٥) وضع off مابيتغيّرش
C.saveSettings({ service_stop_mode: 'off' }, { username: 'tester' });
sleep(1200);
const r2 = C.guardOrThrow('CL-G1', { username: 'tester' }, {}, boom);
ok(r2 && r2.why === 'OFF', '١١) وضع off بيرجّع OFF من غير تحقق', JSON.stringify(r2));
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 11/11');
process.exit(0);   // الهارنس بيسيب مؤقتات مفتوحة — نقفل بنفسنا عشان التيست يخلص فورًا
