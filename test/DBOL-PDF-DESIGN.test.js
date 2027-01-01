'use strict';
// test/DBOL-PDF-DESIGN.test.js — DBOL-PDF-DESIGN
// تصميم البوليصة المطبوعة: هيدر بكود المستند BOL-C-v1 + QR للتحقق + أقسام مرقّمة + صفحة شروط بإصدارها.
// التشغيل: node test/DBOL-PDF-DESIGN.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dbol-design-'));
const fakeHandle = { prepare: () => ({ get: () => undefined, all: () => [], run: () => ({ changes: 0 }), iterate: () => [] }), exec: () => { }, pragma: () => [], transaction: (f) => f };
const fakeDb = { isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => ({}), audit: () => { }, now: () => '2026-12-29T00:00:00.000Z', bump: () => { }, tx: (f) => f(), setSetting: () => { }, getRow: () => null, update: () => ({}), insert: () => 0, del: () => 0 };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };
const BOL = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS DBOL-PDF-DESIGN · ' + l); } else { fail++; console.log('FAIL DBOL-PDF-DESIGN · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(String(x).slice(0, 200)) : '')); } };

const snap = BOL.buildSnapshot(
  { code: 'OP-900', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, start_date: '2026-12-29' },
  { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي', type: 'عميل مباشر' } });
const bol = { snapshot: JSON.stringify(snap), verify_code: 'ABCD-EFGH', bol_no: 'DZL-2026-000999', signatures: [] };
const html = BOL.printHtml(bol, 'client', {});

const iDoc = html.indexOf('BOL-C-v1');
ok(iDoc > -1, 'كود المستند BOL-C-v1 مطبوع');
const iFirstSec = html.indexOf('<div class="sec"');
ok(iDoc > -1 && iFirstSec > -1 && iDoc < iFirstSec, 'كود المستند في الهيدر (قبل أول قسم)');
ok(/BOL-C-v1/.test(String(BOL.BOL_COPIES.client.doc)), 'نسخة العميل معرّفة بكود المستند BOL-C-v1');

const svg = html.slice(html.indexOf('<svg'), html.indexOf('</svg>') + 6);
ok(svg.length > 200 && /<(rect|path)/.test(svg), 'الـQR مرسوم كـSVG جوه المستند', svg.length);
ok(iDoc > -1 && html.indexOf('<svg') > iDoc && html.indexOf('<svg') - iDoc < 2500, 'الـQR جنب الهيدر', html.indexOf('<svg') - iDoc);
ok(/ABCD-EFGH/.test(html), 'كود التحقق نفسه مطبوع على البوليصة');

const secs = [...html.matchAll(/<span class="sec-n">(\d+)<\/span>([^<]{2,60})/g)].map((m) => ({ n: +m[1], t: m[2].trim() }));
ok(secs.length >= 6, 'البوليصة فيها ٦ أقسام مرقّمة على الأقل', secs.length);
ok(secs.every((s, i) => i === 0 || s.n > secs[i - 1].n), 'ترقيم الأقسام تصاعدي', secs.map((s) => s.n).join(','));
ok(secs.some((s) => /الشحنة/.test(s.t)), 'قسم «الشحنة» موجود', secs.map((s) => s.t).join(' | '));
ok(secs.every((s) => s.t.length > 1), 'مفيش قسم بعنوان فاضي');

const terms = BOL.BOL_TERMS['AGR-C-v3.1'] || [];
const iAgr = html.indexOf('AGR-C-v3.1');
ok(iAgr > -1, 'صفحة الشروط مطبوعة بإصدارها AGR-C-v3.1');
ok(terms.length >= 8, 'الكتالوج فيه ٨ بنود على الأقل', terms.length);
ok(iAgr > iFirstSec, 'الشروط في آخر المستند بعد الأقسام');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
