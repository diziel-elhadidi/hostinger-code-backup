'use strict';
// ============================================================================
// test/BOL-PRINT-COPY-ALIASES.test.js — البند: BOL-PRINT-COPY-500
//   على برود: /api/bol/<no>/print/1 و2 و3 و4 و/print/operator كلهم 500 (مرجع E93NV2WDJ)،
//   بينما /print و/print/client و/print/agent و/print/carrier و/print/staff و/print/receiver
//   و/print/internal بيرجعوا 200. يعني أي لينك بيستخدم رقم النسخة أو اسم الدور بيكسر الطباعة.
//   السبب: printHtmlRaw كان بيدوّر على المفتاح بالحرف في COPIES ويرمي throw ⇒ 500.
//   المطلوب: كل صيغة (اسم · رقم · اسم دور) تطبع نسختها الصح، والمجهول يرد 400 مش 500.
//   node test/BOL-PRINT-COPY-ALIASES.test.js
// ============================================================================
const N = require('./_named')('BOL-PRINT-COPY-ALIASES');
const D = N.boot();
const B = N.req('bol');

const WANT = [
  ['1', 'client', 'BOL-C-v1'], ['2', 'carrier', 'BOL-S-v1'], ['3', 'consignee', 'BOL-R-v1'],
  ['4', 'agent', 'BOL-A-v1'], ['5', 'owner', 'BOL-O-v1'], ['6', 'driver', 'BOL-D-v1'],
  ['7', 'receiver', 'BOL-R-v1'], ['8', 'internal', 'BOL-I-v1'], ['9', 'staff', 'BOL-T-v1'],
  ['operator', 'carrier', 'BOL-S-v1'], ['supplier', 'carrier', 'BOL-S-v1'], ['shipper', 'client', 'BOL-C-v1'],
  ['admin', 'internal', 'BOL-I-v1'], ['CLIENT', 'client', 'BOL-C-v1'], [' 4 ', 'agent', 'BOL-A-v1'],
  ['client', 'client', 'BOL-C-v1'], ['carrier', 'carrier', 'BOL-S-v1'], ['agent', 'agent', 'BOL-A-v1'],
  ['staff', 'staff', 'BOL-T-v1'], ['receiver', 'receiver', 'BOL-R-v1'], ['internal', 'internal', 'BOL-I-v1'],
  ['', 'client', 'BOL-C-v1'],
];

try {
  const bol = B.issue({ opCode: 'OP-CK-1', snapshot: {
    route: { from_place: 'القاهرة', to_place: 'أسيوط' },
    cargo: { desc: 'حديد', tons: 20 },
    truck: { plate: 'ABC-1', driver: { name: 'سيد', license_no: 'LIC-1', phone: '0100' } },
    parties: { receiver: { name: 'مخزن', phone: '0100' } },
    money: { client_total: 1000, supplier_total: 900, admin3: 30 },
  }, isTest: true }, 'm');
  const full = B.get(bol.id);

  // ١) المطبع نفسه: كل صيغة ⇒ مفتاح معروف
  for (const [raw, key] of WANT) {
    const got = B.bolCopyKey(raw === '' ? undefined : raw);
    N.ok(got === key || (raw === '' && got === null), '١) «' + (raw || '(فاضي)') + '» ⇒ ' + key, got);
  }

  // ٢) الطباعة الفعلية: كل صيغة بتطلع نسختها بكودها من غير ما ترمي
  for (const [raw, key, doc] of WANT.filter((x) => x[0] !== '')) {
    let html = '';
    try { html = B.printHtml(full, raw, { gate: false }) || ''; } catch (e) { html = ''; }
    N.ok(html.includes(doc), '٢) طباعة «' + raw + '» بترجع نسخة ' + key + ' بكود ' + doc);
  }

  // ٣) المجهول: مفتاح null والطباعة بترمي خطأ واضح (والمسار بيرد 400 مش 500)
  N.ok(B.bolCopyKey('xyz') === null, '٣) نسخة مجهولة ⇒ null');
  N.ok(B.bolCopyKey('999') === null, '٤) رقم مش موجود ⇒ null');
  let threw = false;
  try { B.printHtml(full, 'xyz', { gate: false }); } catch (e) { threw = true; }
  N.ok(threw, '٥) الطباعة بنسخة مجهولة بترمي خطأ واضح');
  const SRC = N.read('bol.js');
  N.ok(/code: 'BAD_COPY'/.test(SRC) && /send\(res, 400, \{ error: 'نسخة غير معروفة'/.test(SRC), '٦) المسار بيرد 400 BAD_COPY مش 500');

  // ٤) النسخة الداخلية لسه بتطبع سطر الإداري، والعميل لأ — بالرقم زي بالاسم
  const byNum = B.printHtml(full, '8', { gate: false });
  const byName = B.printHtml(full, 'internal', { gate: false });
  N.ok(/إداري ٣٪/.test(byNum) && /إداري ٣٪/.test(byName), '٧) /print/8 بيساوي /print/internal (سطر الإداري)');
  N.ok(!/إداري ٣٪/.test(B.printHtml(full, '1', { gate: false })), '٨) /print/1 زي نسخة العميل (مفيش إداري)');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
