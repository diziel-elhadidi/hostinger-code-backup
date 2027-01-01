'use strict';
// ============================================================================
// test/BOL-PORTAL-PRINT-CLIENT-COPY.test.js — البند: BOL-PORTAL-PRINT-CLIENT-COPY
//   «المالك/الوكيل يطبعوا نسخة العميل من البوابة بأسعار العميل»
//   node test/BOL-PORTAL-PRINT-CLIENT-COPY.test.js
// ============================================================================
const N = require('./_named')('BOL-PORTAL-PRINT-CLIENT-COPY');
const D = N.boot();
const B = N.req('bol');
const SRC = N.read('portal.js');

N.ok(/searchParams\.get\('copy'\)/.test(SRC), '١) مسار طباعة البوابة بيقرا ?copy=');
// ١ يناير ٢٠٢٧: القايمة بقت تشمل 'agent' كمان (portal.js:4104) — الوكيل بقى ليه نسخته الخاصة
// (AGENT-PRINT-OWN-COPY) ومسموح له يطلب نسخة العميل صريح. الفحص بقى يقبل الأربعة.
N.ok(/_reqCopy === 'client' && \['client', 'owner', 'supplier', 'agent'\]\.includes\(x\.kind\)/.test(SRC), '٢) المالك والوكيل مسموح لهم يطلبوا نسخة العميل');
N.ok(/copy: _copyKey/.test(SRC), '٣) السجل بيسجل النسخة اللي اتطبعِت فعلًا (مش «client» ثابتة)');
N.ok(!/copy: 'client', preview: false, source: 'portal-print'/.test(SRC), '٤) مفيش تسجيل ثابت على «client»');

const bol = B.issue({ opCode: 'OP-PP-1', snapshot: { route: { from_place: 'أ', to_place: 'ب' }, cargo: { desc: 'خشب' }, money: { client_total: 12000, supplier_total: 10000, admin3: 360, offer_code: 'OF-PP' } }, isTest: true }, 'm');
const full = B.get(bol.id);
const h = (k) => { try { return B.printHtml(full, k, { gate: false }) || ''; } catch (e) { return ''; } };
const client = h('client'), carrier = h('carrier');
N.ok(client.includes('12000') || client.includes('12,000'), '٥) نسخة العميل فيها سعر العميل');
N.ok(!carrier.includes('12000') && !carrier.includes('12,000'), '٦) نسخة الناقل مش فيها سعر العميل (الفرق حقيقي)');
N.ok(carrier.includes('10000') || carrier.includes('10,000'), '٧) نسخة الناقل فيها مستحق الجهة المشغّلة');
N.done();
