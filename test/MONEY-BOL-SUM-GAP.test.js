'use strict';
// ============================================================================
// test/MONEY-BOL-SUM-GAP.test.js — البند: MONEY-BOL-SUM-GAP (صف ٢٢٣)
//   «فرق بين مجموع البوليصة والإجمالي المحسوب» — الأرقام في الدليل:
//   ١٩٬٦٨٠ + ٥٩٠٫٤٠ + ٢٬٨٣٧٫٨٦ = ٢٣٬١٠٨٫٢٦. السبب إن سطر الإداري كان على النسخة الداخلية بس،
//   فنسخة العميل كانت تطبع ٢٢٬٥١٧٫٨٦ والمطلوب ٢٣٬١٠٨٫٢٦ — فرق ٥٩٠٫٤٠.
//   قرار محمد (٢٩ ديسمبر ٢٠٢٦): العميل بيدفع الـ٣٪ ⇒ سطر «رسوم إدارة» بالمبلغ على نسخته،
//   بدون «٣٪» وبدون أي رقم داخلي تاني، ومجموع سطور النسخة = «المطلوب من العميل» بالظبط.
//   node test/MONEY-BOL-SUM-GAP.test.js
// ============================================================================
const N = require('./_named')('MONEY-BOL-SUM-GAP');
const D = N.boot();
const B = N.req('bol');

const mk = (money, op) => {
  const bol = B.issue({ opCode: op, snapshot: {
    route: { from_place: 'القاهرة', to_place: 'أسيوط' },
    cargo: { desc: 'حديد', tons: 20 },
    truck: { plate: 'A-1', driver: { name: 'سيد', license_no: 'LIC-1', phone: '0100' } },
    parties: { receiver: { name: 'مخزن', phone: '0100' } },
    money,
  }, isTest: true }, 'm');
  return B.get(bol.id);
};
// يقرا جدول الأجرة من الـHTML: [{label, value}]
const fareRows = (html) => {
  const blocks = html.match(/<table class="t money">[\s\S]*?<\/table>/g) || [];
  const blk = blocks.find((b) => b.includes('المطلوب من العميل')) || '';
  const rows = [];
  const re = /<th>([\s\S]*?)<\/th><td class="num"[^>]*>([\s\S]*?)<\/td>/g;
  let m;
  while ((m = re.exec(blk))) {
    const label = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const txt = m[2].replace(/<[^>]+>/g, ' ');
    const mm = txt.match(/[\d][\d,]*(?:\.\d+)?/);
    const value = mm ? Number(mm[0].replace(/,/g, '')) : 0;
    rows.push({ label, value });
  }
  return rows;
};
const sumOf = (rows) => Math.round(rows.filter((r) => !/المطلوب من العميل/.test(r.label)).reduce((a, r) => a + r.value, 0) * 100) / 100;
const totalOf = (rows) => { const t = rows.find((r) => /المطلوب من العميل/.test(r.label)); return t ? t.value : null; };

try {
  // ١) أرقام الدليل بالحرف: نقل ١٩٬٦٨٠ + إداري ٥٩٠٫٤٠ + ضريبة ٢٬٨٣٧٫٨٦ = ٢٣٬١٠٨٫٢٦
  const bol = mk({ client_base: 19680, transport_value: 19680, nawlon: 19680, admin3: 590.4, vat_registered: true, vat_rate: 0.14, vat_recorded: 2837.86, client_total: 23108.26, supplier_total: 18000 }, 'OP-MS-1');
  const client = B.printHtml(bol, 'client', { gate: false });
  const rows = fareRows(client);
  N.ok(rows.length >= 3, '١) جدول الأجرة على نسخة العميل فيه السطور', rows);
  N.ok(rows.some((r) => r.label === 'رسوم إدارة' && Math.abs(r.value - 590.4) < 0.01), '٢) سطر «رسوم إدارة» ظاهر بالمبلغ ٥٩٠٫٤٠', rows);
  N.ok(totalOf(rows) === 23108.26, '٣) «المطلوب من العميل» ٢٣٬١٠٨٫٢٦', totalOf(rows));
  N.ok(Math.abs(sumOf(rows) - totalOf(rows)) < 0.01, '٤) مجموع السطور = المطلوب (الفرق صفر)', { sum: sumOf(rows), total: totalOf(rows) });
  N.ok(!/٣٪|3%/.test(client), '٥) مفيش «٣٪» على نسخة العميل');
  N.ok(!rows.some((r) => /نولون|هامش|إداري/.test(r.label)), '٦) مفيش أي سطر داخلي تاني (نولون/هامش/إداري) في جدول الأجرة', rows);

  // ١ب) الـ٣٪ على الأساس الصح بالحساب الصريح — مش «فرق»
  const _base = 19680, _want3 = Math.round(_base * 0.03 * 100) / 100;
  const _adminRow = rows.find((r) => r.label === 'رسوم إدارة');
  N.ok(_want3 === 590.4, '٤ب) ٣٪ × ١٩٬٦٨٠ = ٥٩٠٫٤٠ (حساب الفحص نفسه)', _want3);
  N.ok(!!_adminRow && Math.abs(_adminRow.value - _want3) < 0.005, '٤ج) سطر «رسوم إدارة» = ٣٪ × الأساس بالظبط', { line: _adminRow && _adminRow.value, want: _want3 });

  // ١ج) السطر مابيخبّيش غلط في سطر تاني: لو الإجمالي اتزوّد ١٠٠ بالغلط، الفرق لازم يبان
  const bolBad = mk({ client_base: 19680, transport_value: 19680, nawlon: 19680, admin3: 590.4, vat_registered: true, vat_rate: 0.14, vat_recorded: 2837.86, client_total: 23208.26, supplier_total: 18000 }, 'OP-MS-5');
  const rowsBad = fareRows(B.printHtml(bolBad, 'client', { gate: false }));
  const _diff = Math.round((totalOf(rowsBad) - sumOf(rowsBad)) * 100) / 100;
  N.ok(Math.abs(_diff - 100) < 0.01, '٤د) إجمالي غلط +١٠٠ ⇒ الفرق ١٠٠ ظاهر (السطر مابيمتصّوش)', { sum: sumOf(rowsBad), total: totalOf(rowsBad), diff: _diff });

  // ٢) النسخة الداخلية زي ما هي
  const internal = B.printHtml(bol, 'internal', { gate: false });
  N.ok(/إداري ٣٪/.test(internal), '٧) النسخة الداخلية لسه فيها سطر «إداري ٣٪»');

  // ٣) من غير رسوم إدارة: مفيش سطر زيادة والفرق صفر
  const bol2 = mk({ client_base: 10000, transport_value: 10000, client_total: 10000, supplier_total: 9000 }, 'OP-MS-2');
  const rows2 = fareRows(B.printHtml(bol2, 'client', { gate: false }));
  N.ok(!rows2.some((r) => r.label === 'رسوم إدارة'), '٨) من غير رسوم إدارة: مفيش سطر «رسوم إدارة»', rows2);
  N.ok(Math.abs(sumOf(rows2) - totalOf(rows2)) < 0.01, '٩) والفرق برضه صفر', { sum: sumOf(rows2), total: totalOf(rows2) });

  // ٤) مع عطلة وتصاريح: كلها داخلة في المجموع
  const bol3 = mk({ client_base: 10000, transport_value: 10000, detention: 500, overnight: 300, permits: 200, nawlon: 10000, admin3: 300, client_total: 11300, supplier_total: 9000 }, 'OP-MS-3');
  const rows3 = fareRows(B.printHtml(bol3, 'client', { gate: false }));
  N.ok(rows3.some((r) => /عطلة/.test(r.label) && r.value === 500) && rows3.some((r) => /مبيت/.test(r.label) && r.value === 300) && rows3.some((r) => /تصاريح/.test(r.label) && r.value === 200), '١٠) العطلة والمبيت والتصاريح مطبوعين', rows3);
  N.ok(Math.abs(sumOf(rows3) - totalOf(rows3)) < 0.01, '١١) المجموع = المطلوب مع العطلة والمبيت والتصاريح', { sum: sumOf(rows3), total: totalOf(rows3) });

  // ٥) الضريبة مش مسجلة: السطر مش بيتطبع والمجموع برضه مضبوط
  const bol4 = mk({ client_base: 19680, transport_value: 19680, nawlon: 19680, admin3: 590.4, vat_registered: false, client_total: 20270.4, supplier_total: 18000 }, 'OP-MS-4');
  const rows4 = fareRows(B.printHtml(bol4, 'client', { gate: false }));
  N.ok(!rows4.some((r) => /ضريبة/.test(r.label)), '١٢) ضريبة مش مسجلة ⇒ مفيش سطر ضريبة');
  N.ok(Math.abs(sumOf(rows4) - totalOf(rows4)) < 0.01, '١٣) والمجموع = المطلوب', { sum: sumOf(rows4), total: totalOf(rows4) });
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
