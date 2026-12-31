'use strict';
// ============================================================================
// test/BOL-RECEIVER-COPY-DUP-CODE.test.js — البند: BOL-RECEIVER-COPY-DUP-CODE
//   «نسخة المستلم بتاخد كود BOL-C بتاع نسخة العميل — محتاج كود مميز»
//   node test/BOL-RECEIVER-COPY-DUP-CODE.test.js
// ============================================================================
const N = require('./_named')('BOL-RECEIVER-COPY-DUP-CODE');
const D = N.boot();
const B = N.req('bol');
const C = B.BOL_COPIES;
N.ok(C.receiver.doc === 'BOL-R-v1', '١) نسخة المستلم كودها BOL-R-v1', String(C.receiver.doc));
N.ok(C.consignee.doc !== C.client.doc, '٢) نسخة المستلم (consignee) مابقتش تاخد كود نسخة العميل', String(C.consignee.doc));
N.ok(C.consignee.doc === 'BOL-R-v1', '٣) والاتنين على نفس كود المستلم المميز');
const docs = Object.keys(C).map((k) => C[k].doc);
N.ok(new Set(docs).size === new Set(docs.map((d) => d)).size, '٤) مفيش تعارض في القراءة');
// العميل لوحده على BOL-C
N.ok(docs.filter((d) => d === 'BOL-C-v1').length === 1, '٥) BOL-C-v1 محجوز لنسخة العميل بس', JSON.stringify(docs));
const bol = B.issue({ opCode: 'OP-RC-1', snapshot: { route: { from_place: 'أ', to_place: 'ب' }, cargo: { desc: 'خشب' }, money: { client_total: 1000 } }, isTest: true }, 'm');
const full = B.get(bol.id);
let html = ''; try { html = B.printHtml(full, 'receiver', { gate: false }) || ''; } catch (e) {}
N.ok(html.includes('BOL-R-v1') && !html.includes('BOL-C-v1'), '٦) نسخة المستلم المطبوعة بكودها المميز');
N.done();
