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
// BOL-PORTAL-PRINT-CLIENT-COPY (٢ يناير ٢٠٢٧): الفحص كان Regex على القايمة الحرفية ['client','owner','supplier']،
//   والكود زوّد 'agent' بعدين (AGENT-PRINT-OWN-COPY، ٢٩ ديسمبر) — فالفحص بقى أحمر على كود سليم.
//   بقى بيقرا القايمة نفسها ويتحقق من العضوية، مش من شكل السطر.
{
  const m = SRC.match(/_reqCopy === 'client'\s*&&\s*\[([^\]]*)\]\.includes\(x\.kind\)/);
  const kinds = m ? m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean) : [];
  N.ok(m && ['client', 'owner', 'supplier'].every((k) => kinds.includes(k)), '٢) المالك والوكيل مسموح لهم يطلبوا نسخة العميل', kinds.join(' · '));
  N.ok(kinds.length >= 3, '٢ب) والقايمة فيها الأدوار التلاتة على الأقل', kinds.join(' · '));
}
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
