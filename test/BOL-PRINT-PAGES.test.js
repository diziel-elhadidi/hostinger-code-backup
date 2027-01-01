'use strict';
// test/BOL-PRINT-PAGES.test.js — BOL-PRINT-PAGES: البوليصة ورقتين بالظبط (مش ورقة ولا تلاتة).
// بينادي bol.js الحقيقي (printHtml → printHtmlRaw) ويعدّ صفحات الـHTML المطبوع وفوتر كل صفحة.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bol-pages-'));
const fakeHandle = { prepare: () => ({ get: () => undefined, all: () => [], run: () => ({ changes: 0 }), iterate: () => [] }), exec: () => { }, pragma: () => [], transaction: (f) => f };
const fakeDb = { isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => ({}), audit: () => { }, now: () => '2026-12-31T00:00:00.000Z', bump: () => { }, tx: (f) => f(), setSetting: () => { }, getRow: () => null, update: () => ({}), insert: () => 0, del: () => 0 };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };
const BOL = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS BOL-PRINT-PAGES · ' + l); } else { fail++; console.log('FAIL BOL-PRINT-PAGES · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(String(x).slice(0, 200)) : '')); } };

const snap = BOL.buildSnapshot(
  { code: 'OP-901', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, start_date: '2026-12-31' },
  { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي', type: 'عميل مباشر' } });
const bol = { snapshot: JSON.stringify(snap), verify_code: 'ABCD-EFGH', bol_no: 'DZL-2026-001001', signatures: [] };
const html = BOL.printHtml(bol, 'client', {});

const pages = (html.match(/<div class="page[ "]/g) || []).length;
ok(pages === 2, 'البوليصة المطبوعة فيها صفحتين بالظبط', pages);
ok(/صفحة 1 من 2/.test(html), 'فوتر الصفحة الأولى: «صفحة 1 من 2»');
ok(/صفحة 2 من 2/.test(html), 'فوتر الصفحة التانية: «صفحة 2 من 2»');
ok((html.match(/class="foot"/g) || []).length === 2, 'فوتر واحد لكل صفحة (٢ فوتر)', (html.match(/class="foot"/g) || []).length);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
