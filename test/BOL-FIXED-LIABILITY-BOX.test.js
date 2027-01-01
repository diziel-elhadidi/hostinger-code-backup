'use strict';
// test/BOL-FIXED-LIABILITY-BOX.test.js — BOL-FIXED-LIABILITY-BOX (bol.js:867)
// صندوق «قبل التوقيع — حدود مسؤولية ديزل» على البوليصة المطبوعة: عربي وإنجليزي،
// نص الوسيط مش ناقل، حق الرجوع على الناقل محفوظ، ومفيش أي سقف بمبلغ أو نسبة.
// التشغيل: node test/BOL-FIXED-LIABILITY-BOX.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bol-liabbox-'));
const fakeHandle = { prepare: () => ({ get: () => undefined, all: () => [], run: () => ({ changes: 0 }), iterate: () => [] }), exec: () => { }, pragma: () => [], transaction: (f) => f };
const fakeDb = { isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => ({}), audit: () => { }, now: () => '2026-12-29T00:00:00.000Z', bump: () => { }, tx: (f) => f(), setSetting: () => { }, getRow: () => null, update: () => ({}), insert: () => 0, del: () => 0 };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };
const BOL = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS BOL-FIXED-LIABILITY-BOX · ' + l); } else { fail++; console.log('FAIL BOL-FIXED-LIABILITY-BOX · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(String(x).slice(0, 200)) : '')); } };

const snap = BOL.buildSnapshot(
  { code: 'OP-900', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, start_date: '2026-12-29' },
  { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي', type: 'عميل مباشر' } });
const bol = { snapshot: JSON.stringify(snap), verify_code: 'ABCD-EFGH', bol_no: 'DZL-2026-000999', signatures: [] };
const html = BOL.printHtml(bol, 'client', {});
const i = html.indexOf('class="cap"');
const box = i >= 0 ? html.slice(i, html.indexOf('</div>', i)) : '';

ok(i >= 0, 'صندوق حدود المسؤولية مطبوع على بوليصة العميل');
ok(/قبل التوقيع — حدود مسؤولية ديزل/.test(box), 'عنوان الصندوق «قبل التوقيع — حدود مسؤولية ديزل»');
ok(/ديزل وسيط نقل بري وليست ناقلًا/.test(box), 'النص العربي: ديزل وسيط مش ناقل');
ok(/الجهة المشغّلة المذكورة في البوليصة/.test(box), 'النص العربي بيسند النقل للجهة المشغّلة');
ok(/ولا يُخل ذلك بحق العميل في الرجوع على الناقل/.test(box), 'حق العميل في الرجوع على الناقل محفوظ نصًّا');
ok(/ولا يسري أي حد للمسؤولية على ما لا يجيز القانون الاتفاق على استبعاده/.test(box), 'الاستثناء القانوني مكتوب');
const en = box.match(/<span class="cap-en"[^>]*>[^<]*<\/span>/g) || [];
ok(en.length >= 2 && en.every((s) => /dir="ltr"/.test(s)), 'النسخة الإنجليزية موجودة في الصندوق وباتجاه ltr', en.length);
ok(/Diziel is a land freight broker and is not a carrier/.test(box), 'النص الإنجليزي: وسيط مش ناقل');
ok(/right of recourse against the carrier/.test(box), 'النص الإنجليزي بيحفظ حق الرجوع');
ok(!/(ج\.م|جنيه|EGP|%|٪|\bسقف\b)/.test(box), 'مفيش أي سقف بمبلغ أو نسبة جوه الصندوق');
ok(i < html.indexOf('AGR-C-v3.1'), 'الصندوق قبل صفحة الشروط (يعني قبل التوقيع مش بعدها)');
ok(html.indexOf('قبل التوقيع') < html.lastIndexOf('class="sec"') + 200000, 'الصندوق جوه متن البوليصة مش في الـCSS');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
