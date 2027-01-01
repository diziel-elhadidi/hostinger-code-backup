'use strict';
// ============================================================================
// test/AGENT-PRINT-OWN-COPY.test.js — البند: AGENT-PRINT-OWN-COPY (BOL-COPIES-3-NO-AGENT)
//   الوكيل من بوابته كان بيطبع نسخة المشغّل BOL-S-v1 — يعني فعليًا ٣ نسخ حسب الدور
//   (عميل · مالك · مشغّل) ونسخة الوكيل BOL-A-v1 مكانتش بتوصل لأصحابها.
//   المطلوب: الوكيل يطبع نسخته من بوابته، وباقي الأدوار زي ما هي، والطلب الصريح
//   ?copy=client يفضل مسموح للوكيل زي العميل والمالك والمشغّل.
//   node test/AGENT-PRINT-OWN-COPY.test.js
// ============================================================================
const N = require('./_named')('AGENT-PRINT-OWN-COPY');
const D = N.boot();
const B = N.req('bol');
const PORTAL = N.read('portal.js');

try {
  const m = PORTAL.match(/const _copyKey = \(function \(\) \{([\s\S]*?)\}\)\(\);/);
  N.ok(!!m, '١) دالة اختيار النسخة موجودة في طباعة البوابة');
  if (m) {
    const pick = new Function('x', '_reqCopy', m[1]);
    N.ok(pick({ kind: 'agent' }, '') === 'agent', '٢) الوكيل بياخد نسخة الوكيل', pick({ kind: 'agent' }, ''));
    N.ok(pick({ kind: 'client' }, '') === 'client', '٣) العميل زي ما هو');
    N.ok(pick({ kind: 'owner' }, '') === 'owner', '٤) مالك العربية زي ما هو');
    N.ok(pick({ kind: 'supplier' }, '') === 'carrier', '٥) المشغّل زي ما هو');
    N.ok(pick({ kind: 'agent' }, 'client') === 'client', '٦) الوكيل يقدر يطبع نسخة العميل لما يطلبها صريح');
    N.ok(pick({ kind: 'agent' }, 'carrier') === 'agent', '٧) طلب نسخة تانية مايغيّرش نسخة الوكيل');
    for (const k of ['client', 'owner', 'supplier', 'agent']) N.ok(!!B.BOL_COPIES[pick({ kind: k }, '')], '٨) نسخة ' + k + ' معروفة في العقد');
  }

  // النسخة نفسها بتطبع بكودها ومرجع العملية (اللي بيميّز نسخة الوكيل)
  const bol = B.issue({ opCode: 'OP-AGC-1', snapshot: {
    code: 'OP-AGC-1',
    route: { from_place: 'القاهرة', to_place: 'أسيوط' },
    cargo: { desc: 'حديد', tons: 20 },
    truck: { plate: 'ABC-9' },
    parties: { receiver: { name: 'مخزن', phone: '0100' }, agent: { name: 'وكيل أسيوط', code: 'AG-7', ref: 'AG-7', phone: '0100' } },
    money: { client_total: 1000 },
  }, isTest: true }, 'm');
  const ag = B.printHtml(B.get(bol.id), 'agent', { gate: false }) || '';
  N.ok(ag.includes('BOL-A-v1'), '٩) نسخة الوكيل بكودها BOL-A-v1');
  N.ok(ag.includes('وكيل أسيوط'), '١٠) اسم الوكيل على نسخته');
  // ١ يناير ٢٠٢٧: DEF-383 — كود الوكيل مايدخلش خانة «مرجع العملية». المرجع = مرجع العميل/أمر الشراء
  // أو كود النقلة. الفحص بقى يثبت الإصلاح: مفيش AG- في خانة المرجع، والمرجع هو كود النقلة.
  N.ok(!ag.includes('مرجع الوكيل: AG-7') && ag.includes('مرجع العملية: OP-AGC-1'), '١١) مرجع العملية = كود النقلة، مش كود الوكيل (DEF-383)');
  N.ok(!ag.includes('BOL-S-v1') && !ag.includes('BOL-C-v1'), '١٢) مش حاملة كود نسخة تانية');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
