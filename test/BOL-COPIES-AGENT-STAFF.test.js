'use strict';
// ============================================================================
// test/BOL-COPIES-AGENT-STAFF.test.js — البند: BOL-COPIES-AGENT-STAFF
//   «نسختين جديدتين في COPIES — نسخة الوكيل ونسخة الستاف» ⇒ البوليصة تطلع ٦ نسخ.
//   node test/BOL-COPIES-AGENT-STAFF.test.js
// ============================================================================
const N = require('./_named')('BOL-COPIES-AGENT-STAFF');
const D = N.boot();
const B = N.req('bol');
const C = B.BOL_COPIES;
N.ok(!!C.agent, '١) نسخة الوكيل موجودة في COPIES');
N.ok(!!C.staff, '٢) نسخة الستاف موجودة في COPIES');
N.ok(C.staff.doc === 'BOL-T-v1', '٣) للستاف كود مستند خاص', String(C.staff.doc));
N.ok(C.agent.doc !== C.client.doc && C.staff.doc !== C.client.doc, '٤) أكواد المستندات مختلفة عن نسخة العميل');
const set = B.BOL_COPY_SET || [];
N.ok(set.length === 6, '٥) النسخ الرسمية ٦', set.join(' · '));
N.ok(set.includes('agent') && set.includes('staff'), '٦) الوكيل والستاف داخل النسخ الستة');
const bol = B.issue({ opCode: 'OP-AS-1', snapshot: { route: { from_place: 'أ', to_place: 'ب' }, cargo: { desc: 'خشب' }, money: { client_total: 1000 } }, isTest: true }, 'm');
const full = B.get(bol.id);
let html = ''; try { html = B.printHtml(full, 'staff', { gate: false }) || ''; } catch (e) {}
// ١ يناير ٢٠٢٧: المصطلح المعتمد بقى «نسخة الموظف» (bol.js:754: label 'أخضر · نسخة الموظف' ·
//   chip 'نسخة الموظف') — ضمن توحيد المصطلحات (جرد النصوص ١ يناير). الفحص بقى يقبل الصيغتين
//   عشان مايفضلش معلّق على كلمة بدل ما يقيس إن النسخة بتتطبع باسمها.
N.ok(/نسخة (الستاف|الموظف)/.test(html), '٧) نسخة الستاف/الموظف بتتطبع باسمها');
N.ok(html.includes('BOL-T-v1'), '٨) وكودها المميز ظاهر عليها');
N.done();
