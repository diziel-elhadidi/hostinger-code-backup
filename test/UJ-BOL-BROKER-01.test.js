'use strict';
// test/UJ-BOL-BROKER-01.test.js — UJ-BOL-BROKER-01
// بلوك «بيانات الوسيط» آخر البوليصة: الاسم + العلامة التجارية + رقم التسجيل (السجل التجاري من الإعدادات).
// التشغيل: node test/UJ-BOL-BROKER-01.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ujbolbrk-'));
const fakeHandle = { prepare: () => ({ get: () => undefined, all: () => [], run: () => ({ changes: 0 }), iterate: () => [] }), exec: () => { }, pragma: () => [], transaction: (f) => f };
const fakeDb = { isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => ({}), audit: () => { }, now: () => '2026-12-29T00:00:00.000Z', bump: () => { }, tx: (f) => f(), setSetting: () => { }, getRow: () => null, update: () => ({}), insert: () => 0, del: () => 0 };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };
const BOL = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS UJ-BOL-BROKER-01 · ' + l); } else { fail++; console.log('FAIL UJ-BOL-BROKER-01 · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(String(x).slice(0, 160)) : '')); } };

const snap = BOL.buildSnapshot(
  { code: 'OP-900', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, start_date: '2026-12-29' },
  { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي', type: 'عميل مباشر' } });
// بيانات الوسيط الضريبية/التسجيلية موجودة في اللقطة (بتتحقن من إعدادات الشركة) — المفروض تتطبع.
snap.parties = snap.parties || {};
snap.parties.broker = Object.assign({}, snap.parties.broker || {}, { name: 'شركة الشبكة العنكبوتية للنقل البري (ديزل)', tax_no: '200-123-456', commercial_reg: 'CR-554433' });
const html = BOL.printHtml({ snapshot: JSON.stringify(snap), verify_code: 'ABCD-EFGH', bol_no: 'DZL-2026-000999', signatures: [] }, 'client', {});

const i = html.indexOf('بيانات الوسيط');
ok(i > -1, 'بلوك «بيانات الوسيط» مطبوع');
ok(/شركة الشبكة العنكبوتية للنقل البري/.test(html), 'اسم الوسيط مطبوع في البلوك');
ok(/ديزل Diziel/.test(html), 'العلامة التجارية «ديزل Diziel» مطبوعة');
ok(/CR-554433/.test(html), 'رقم التسجيل (السجل التجاري) مطبوع على البوليصة');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
