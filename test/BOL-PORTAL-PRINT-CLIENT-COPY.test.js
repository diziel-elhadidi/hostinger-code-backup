'use strict';
// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت e99a02543) ──
//   اتغير إيه: التيست اتكتب من جديد. كان بيثبّت «المالك/المورد/الوكيل يطبعوا نسخة العميل بسعر العميل» (فحص ٢ بـregex على portal.js).
//   ليه: قرار محمد M-223 (١ يناير ٢٠٢٧، من قرار ٢١ ديسمبر «كل واحد يشوف فلوسه بس»): الناقل والمورد والوكيل مايشوفوش سعر العميل ولا الفرق ولا الرسوم.
//   القياس المستقل: شغّل التيست على portal.js+bol.js من release 59a6663d3 ⇒ لازم يفشل (٠/٣)؛ وعلى portal القديم مع bol الجديد ⇒ ٢٠/٣.
// ============================================================================
// test/BOL-PORTAL-PRINT-CLIENT-COPY.test.js — البند: BOL-PORTAL-PRINT-CLIENT-COPY
//   قرار محمد M-223 (١ يناير ٢٠٢٧، من قرار ٢١ ديسمبر «كل واحد يشوف فلوسه بس»):
//   الناقل/المالك/المورد/الوكيل **مايشوفوش سعر العميل** — نسختهم من غير سعر العميل ومن غير أي رقم يوضح الفرق.
//   سعر العميل للعميل نفسه، وللأوبريشن والمحاسبة (مسار الموظفين). (اتلغى «المالك/الوكيل يطبعوا نسخة العميل»)
//   node test/BOL-PORTAL-PRINT-CLIENT-COPY.test.js
// ============================================================================
const N = require('./_named')('BOL-PORTAL-PRINT-CLIENT-COPY');
const D = N.boot();
const B = N.req('bol');
const SRC = N.read('portal.js');

// ---- اختيار النسخة في البوابة (نفس الدالة اللي portal.js بيناديها) ----
const ck = B.portalCopyKey;
N.ok(typeof ck === 'function', '١) bol.portalCopyKey موجودة');
N.ok(/BOL\.portalCopyKey\(x\.kind, _reqCopy\)/.test(SRC) && /if \(_ck\.forbidden\)[\s\S]{0,400}throw forbid\(/.test(SRC), '٢) مسار طباعة البوابة بيختار النسخة من portalCopyKey وبيرفض ٤٠٣');
for (const k of ['owner', 'supplier', 'agent', 'carrier', '']) N.ok(ck(k, 'client').forbidden === true, '٣) «' + (k || 'من غير نوع') + '» يطلب نسخة العميل ⇒ مرفوض');
N.ok(ck('client', 'client').key === 'client' && ck('client', '').key === 'client', '٤) العميل بياخد نسخة العميل');
N.ok(ck('owner', '').key === 'owner' && ck('agent', '').key === 'agent' && ck('supplier', '').key === 'carrier', '٥) كل دور بياخد نسخته من غير ?copy');
N.ok(!/_reqCopy === 'client' && \[/.test(SRC), '٦) الباب القديم (المالك/المورد/الوكيل ⇒ نسخة العميل) اتشال');
N.ok(/copy: _copyKey/.test(SRC), '٧) السجل بيسجل النسخة اللي اتطبعِت فعلًا');
N.ok(/'bol_client_copy_denied'/.test(SRC), '٨) الرفض متسجل في audit');

// ---- محتوى النسخ: أرقام مميزة عشان مفيش تطابق بالصدفة ----
const CT = 12345, ST = 10000, ADM = 371, DIFF = CT - ST;   // DIFF = 2345
const bol = B.issue({ opCode: 'OP-PP-1', snapshot: { route: { from_place: 'أ', to_place: 'ب' }, cargo: { desc: 'خشب' }, money: { client_total: CT, supplier_total: ST, admin3: ADM, offer_code: 'OF-PP' } }, isTest: true }, 'm');
const full = B.get(bol.id);
const h = (k) => { try { return B.printHtml(full, k, { gate: false }) || ''; } catch (e) { return ''; } };
const has = (html, n) => new RegExp('(^|[^0-9])' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '[,٬]?') + '([^0-9]|$)').test(html);
const client = h('client');
N.ok(has(client, CT), '٩) نسخة العميل فيها سعر العميل');
for (const k of ['owner', 'agent', 'carrier']) {
  const x = h(k);
  N.ok(x.length > 1000, '١٠) نسخة «' + k + '» اتولدت');
  N.ok(!has(x, CT), '١١) نسخة «' + k + '» مش فيها سعر العميل');
  N.ok(!has(x, DIFF) && !has(x, ADM), '١٢) نسخة «' + k + '» مش فيها الفرق ولا الرسوم الإدارية');
}
N.ok(has(h('carrier'), ST), '١٣) نسخة الناقل فيها مستحقه');
N.done();
