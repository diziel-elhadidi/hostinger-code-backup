'use strict';
// test/PRICE-POLICY-ROWS-PRINTS-JS.test.js — PRICE-POLICY-ROWS-PRINTS-JS
// سطور الأجرة (قيمة النقل + ضريبة القيمة المضافة + المطلوب من العميل) بتتطبع في مستند البوليصة/الـPDF، مش على الشاشة بس.
// التشغيل: node test/PRICE-POLICY-ROWS-PRINTS-JS.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pprows-'));
const fakeHandle = { prepare: () => ({ get: () => undefined, all: () => [], run: () => ({ changes: 0 }), iterate: () => [] }), exec: () => { }, pragma: () => [], transaction: (f) => f };
const fakeDb = { isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => ({}), audit: () => { }, now: () => '2026-12-29T00:00:00.000Z', bump: () => { }, tx: (f) => f(), setSetting: () => { }, getRow: () => null, update: () => ({}), insert: () => 0, del: () => 0 };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };
const BOL = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS PRICE-POLICY-ROWS-PRINTS-JS · ' + l); } else { fail++; console.log('FAIL PRICE-POLICY-ROWS-PRINTS-JS · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(String(x).slice(0, 160)) : '')); } };

const snap = BOL.buildSnapshot(
  { code: 'OP-900', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, start_date: '2026-12-29' },
  { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي', type: 'عميل مباشر' } });
snap.money = Object.assign({}, snap.money || {}, { transport_value: 25000, vat_registered: true, vat_recorded: 3500, vat_rate: 0.14, client_total: 28500, client_base: 25000 });
const html = BOL.printHtml({ snapshot: JSON.stringify(snap), verify_code: 'ABCD-EFGH', bol_no: 'DZL-2026-000999', signatures: [] }, 'client', {});
const flat = html.replace(/[,\s\u00a0]/g, '');

ok(/قيمة النقل/.test(html), 'سطر «قيمة النقل» مطبوع');
ok(flat.indexOf('25000') > -1, 'قيمة النقل مطبوعة بالرقم');
ok(/ضريبة القيمة المضافة/.test(html), 'سطر ضريبة القيمة المضافة مطبوع');
ok(/14%/.test(html), 'نسبة الضريبة مطبوعة');
ok(flat.indexOf('3500') > -1, 'مبلغ الضريبة مطبوع');
ok(/المطلوب من العميل/.test(html), 'سطر «المطلوب من العميل» مطبوع');
ok(flat.indexOf('28500') > -1, 'إجمالي المطلوب مطبوع');
ok(!/screen-only/.test(html.slice(html.indexOf('قيمة النقل') - 400, html.indexOf('قيمة النقل') + 400)), 'الأجرة مش متخبية في بلوك screen-only');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
