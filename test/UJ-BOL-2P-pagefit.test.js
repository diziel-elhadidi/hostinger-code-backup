'use strict';
// test/UJ-BOL-2P-pagefit.test.js — UJ-BOL-2P (عدد ورقات A4 + ترتيب البنود)
// العيب (٣٠/١٢/٢٠٢٦): البوليصة المفروض ورقتين A4 بالظبط. كانت بتطلع ٣ ورقات:
//   صفحة ١ بتسيب ~١٠٠مم فاضية في الآخر، والشرط (١٢ بند) بيتدفع لورقة تالتة، والفوتر مكتوب فيه «من 2» وهو مطبوع ٣.
//   وكمان «إقرار التضامن» (١٠) كان بيترندر بعد «تأكيد الأطراف» (١١)، وتعليق للمطوّرين كان بيتطبع على نسخة العميل.
// الحل (نسخة «ب» بعد رفض البوابة): ضغط المسافات والخطوط في الطباعة لحد ما المحتوى يقعد في ورقتين،
//   مع الحفاظ على نقطة الفصل قبل بند ٥ وعلى الشروط عمود واحد زي قراراتهم المثبّتة.
//   والترتيب بالرقم، والتعليق اتشال من الـHTML.
// التشغيل: node test/UJ-BOL-2P-pagefit.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ujbol2pfit-'));
const fakeHandle = { prepare: () => ({ get: () => undefined, all: () => [], run: () => ({ changes: 0 }), iterate: () => [] }), exec: () => { }, pragma: () => [], transaction: (f) => f };
const fakeDb = { isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => ({}), audit: () => { }, now: () => '2026-12-30T00:00:00.000Z', bump: () => { }, tx: (f) => f(), setSetting: () => { }, getRow: () => null, update: () => ({}), insert: () => 0, del: () => 0 };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };
const BOL = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS UJ-BOL-2P · ' + l); } else { fail++; console.log('FAIL UJ-BOL-2P · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(String(x).slice(0, 160)) : '')); } };

const snap = BOL.buildSnapshot(
  { code: 'OP-900', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 30, start_date: '2026-12-29' },
  { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي', type: 'عميل مباشر' }, supplier: { code: 'SUP-1', name: 'شركة نقل المشغّلة', supplier_class: 'شركة' } });
snap.parties = snap.parties || {};
snap.parties.receiver = Object.assign({}, snap.parties.receiver || {}, { name: 'مستلم تجريبي' });
const at = '2026-12-29T10:00:00.000Z';
const live = { confirms: { receiver: { name: 'مستلم تجريبي', at, how: 'كود على الإيميل' }, driver: { name: 'سواق تجريبي', at, how: 'كود على الإيميل' }, ops: { name: 'منسّق التشغيل', at, how: 'تحديث مرحلة' } } };
const bolRow = { bol_no: 'DZL-2026-000999', verify_code: 'ABCD-EFGH', version: 1, issued_at: at, status: 'valid', op_code: 'OP-900', snapshot: JSON.stringify(snap), signatures: [] };
const html = BOL.printHtml(bolRow, 'client', { live });

// ١) ورقتين A4 بالظبط: حاويتين صفحات، لا أكتر ولا أقل
const pages = html.split('<div class="page"');
ok(pages.length - 1 === 2, '١) البوليصة حاويتين صفحات (A4 × ٢)', pages.length - 1);
ok(/صفحة 1 من 2/.test(html) && /صفحة 2 من 2/.test(html), '٢) الفوتر مرقّم ١ من ٢ و٢ من ٢');

// ٢) الفصل: صفحة ١ = الأطراف…التأمين · صفحة ٢ = التسليم…الشروط
const p1 = pages[1] || '', p2 = pages[2] || '';
// 2026-12-30 (قرار محمد «ب» عبر main): نقطة التقسيم زي قرارها المثبّت (قبل بند ٥) — الورقتين بيتحققوا بضغط الطباعة مش بنقل الفصل.
ok(!/العربية والسائق/.test(p1) && /العربية والسائق/.test(p2), '٣) «العربية والسائق» (٥) أول صفحة ٢ — نقطة التقسيم زي ما هي');
ok(/التأمين والمسؤولية/.test(p2), '٤) «التأمين والمسؤولية» (٦) في صفحة ٢');
ok(!/تسليم البضاعة/.test(p1) && /تسليم البضاعة/.test(p2), '٥) «تسليم البضاعة» (٧) في صفحة ٢');
ok(/الشروط وبنود الاتفاق/.test(p2), '٦) الشروط وبنود الاتفاق في صفحة ٢');

// ٣) ترتيب البنود بالرقم
const secs = [...html.matchAll(/sec-n">(\d+)<\/span>/g)].map((m) => Number(m[1]));
ok(secs.length >= 9, '٧) البنود مطبوعة ومرقّمة', secs.join(','));
const sorted = secs.slice().sort((a, b) => a - b);
ok(sorted[0] === 1 && sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1), '٨) أرقام البنود متتالية من ١ بلا فجوة', secs.join(','));
ok(secs.every((n, i) => i === 0 || n > secs[i - 1]), '٩) البنود بترتيب تصاعدي (إقرار التضامن قبل تأكيد الأطراف)', secs.join(','));
const iJoint = html.indexOf('إقرار التضامن'), iConf = html.indexOf('تأكيد الأطراف');
ok(iJoint > -1 && iConf > -1 && iJoint < iConf, '١٠) «إقرار التضامن» مطبوع قبل «تأكيد الأطراف»', String(iJoint) + ' < ' + String(iConf));

// ٤) الشروط عمودين في الطباعة (كانت عمود واحد = ١٣٨مم بتدفع الصفحة التالتة)
ok(/\.terms\{column-count:1;column-gap:0\}/.test(html), '١١) الشروط عمود واحد في الطباعة — قرار مثبّت، اتغيّرش');

// ٥) مفيش تعليق مطوّرين على نسخة العميل
ok(!/\/\/\s*قرار/.test(html), '١٢) مفيش تعليق «// قرار…» مطبوع على البوليصة');
ok(!/مابين أطراف مقدّمي الخدمة/.test(html), '١٣) نص ملاحظة هاتف السائق الداخلية مش مطبوع');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
