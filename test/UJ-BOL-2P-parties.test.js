'use strict';
// test/UJ-BOL-2P-parties.test.js — UJ-BOL-2P (قسم «الأطراف»)
// البوليصة المطبوعة لازم تعرض الأربعة مع بعض: الشاحن (العميل) · المستلم · الوسيط (ديزل) · الجهة المشغّلة (المسؤولة عن النقل).
// التشغيل: node test/UJ-BOL-2P-parties.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ujbol2p-'));
const fakeHandle = { prepare: () => ({ get: () => undefined, all: () => [], run: () => ({ changes: 0 }), iterate: () => [] }), exec: () => { }, pragma: () => [], transaction: (f) => f };
const fakeDb = { isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => ({}), audit: () => { }, now: () => '2026-12-29T00:00:00.000Z', bump: () => { }, tx: (f) => f(), setSetting: () => { }, getRow: () => null, update: () => ({}), insert: () => 0, del: () => 0 };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };
const BOL = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS UJ-BOL-2P · ' + l); } else { fail++; console.log('FAIL UJ-BOL-2P · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(String(x).slice(0, 160)) : '')); } };

const snap = BOL.buildSnapshot(
  { code: 'OP-900', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, start_date: '2026-12-29' },
  { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي', type: 'عميل مباشر' }, supplier: { code: 'SUP-1', name: 'شركة نقل المشغّلة', supplier_class: 'شركة', tax_no: '300-111-222', transport_license: 'TL-778' } });
snap.parties = snap.parties || {};
snap.parties.receiver = Object.assign({}, snap.parties.receiver || {}, { name: 'مستلم تجريبي' });
snap.parties.operator = Object.assign({}, snap.parties.operator || {}, { name: 'شركة نقل المشغّلة' });
const html = BOL.printHtml({ snapshot: JSON.stringify(snap), verify_code: 'ABCD-EFGH', bol_no: 'DZL-2026-000999', signatures: [] }, 'client', {});

ok(/الأطراف/.test(html), 'قسم «الأطراف» مطبوع');
ok(/الشاحن \(العميل\)/.test(html), 'خانة الشاحن (العميل) موجودة');
ok(/المستلم/.test(html), 'خانة المستلم موجودة');
ok(/الوسيط/.test(html), 'خانة الوسيط موجودة');
ok(/الجهة المشغّلة \(المسؤولة عن النقل\)/.test(html), 'خانة الجهة المشغّلة (المسؤولة عن النقل) موجودة');
ok(/عميل تجريبي/.test(html), 'اسم الشاحن مطبوع');
ok(/مستلم تجريبي/.test(html), 'اسم المستلم مطبوع');
ok(/شركة الشبكة العنكبوتية للنقل البري/.test(html), 'اسم الوسيط (ديزل) مطبوع');
ok(/شركة نقل المشغّلة/.test(html), 'اسم الجهة المشغّلة مطبوع');
const iParties = html.indexOf('الأطراف'), iCap = html.indexOf('قبل التوقيع');
ok(iParties > -1 && iCap > iParties, 'الأربعة في قسم واحد قبل صندوق المسؤولية', { iParties, iCap });

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
