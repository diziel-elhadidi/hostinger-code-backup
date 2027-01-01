'use strict';
// ============================================================================
// خطة النقل (قرار محمد ١٩ ديسمبر ٢٠٢٦) — على الموديول الشغال `transportplans.js`.
//
// ملاحظة مهمة: `transpplan.js` (179 سطر) اتشال 2026-12-22. كان نسخة تانية بتعمل
// CREATE TABLE IF NOT EXISTS على نفس اسم الجدول بأعمدة متضادة (party/cargo_kind/qty_unit
// مقابل party_code/cargo_type/trucks_count)، ومحدش وصّلها في أي ملف — لا راوت ولا require.
// القرار منفّذ هنا، في الموديول اللي `server.js:1716` بيستخدمه فعلًا.
//   node test/plan-1219.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const TP = require('../transportplans');
const D = require('../db');
const inst = TP.create({
  db: D.db,
  now: () => new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
  audit: () => {},
  settings: () => { try { return D.getSettings(); } catch (e) { return {}; } },
});
inst.ensure();

// ١) الجدول والأعمدة الحقيقية
const cols = D.db.prepare('PRAGMA table_info(transport_plans)').all().map((c) => c.name);
for (const c of ['party_code', 'from_place', 'to_place', 'cargo_type', 'truck_type', 'tons', 'pallets', 'trucks_count', 'frequency', 'next_date', 'end_date', 'status', 'est_price', 'share_token', 'locked']) {
  ok(cols.includes(c), 'عمود transport_plans.' + c);
}
ok(!cols.includes('cargo_kind') && !cols.includes('qty_unit'), 'مفيش أعمدة النسخة الملغية (cargo_kind/qty_unit)');

// ٢) القوايم من مصدر واحد
ok(TP.FREQ.join('|') === 'مرة واحدة|كل أسبوع|كل أسبوعين|كل شهر', 'FREQ: التكرار من مصدر واحد', TP.FREQ.join('|'));
ok(TP.STATUS.DRAFT === 'مسودة' && TP.STATUS.PRICED === 'متسعّرة', 'STATUS: مسودة/متسعّرة', JSON.stringify(TP.STATUS));
ok(TP.MAX_PLANS > 0, 'MAX_PLANS محدد (' + TP.MAX_PLANS + ')');

// ٣) الإنشاء: الكمية والعدد والميعاد والتكرار
let row = null;
try {
  const p = inst.create('CL-T1', { from_place: 'القاهرة', to_place: 'الإسكندرية', cargo_type: 'جاف', tons: 30, trucks_count: 2, frequency: 'كل شهر', next_date: '2026-12-25' }, 'tester');
  ok(!!p, 'الخطة اتعملت');
  row = D.db.prepare('SELECT * FROM transport_plans WHERE party_code=?').get('CL-T1');
  ok(!!row, 'صف في الجدول');
  ok(row && row.trucks_count === 2, 'عدد العربيات اتحفظ', row && row.trucks_count);
  ok(row && row.next_date === '2026-12-25', 'ميعاد التحميل اتحفظ', row && row.next_date);
  ok(row && row.frequency === 'كل شهر', 'التكرار اتحفظ', row && row.frequency);
  ok(row && [TP.STATUS.DRAFT, TP.STATUS.PRICED].includes(row.status), 'الحالة من STATUS', row && row.status);
} catch (e) { ok(false, 'إنشاء خطة', e.message); }

// ٤) التحقق: نفس مكان التحميل والتفريغ مرفوض
let threw = false;
try { inst.create('CL-T1', { from_place: 'القاهرة', to_place: 'القاهرة' }, 'tester'); } catch (e) { threw = true; }
ok(threw, 'مكان التحميل = مكان التفريغ بيترفض');

// ٥) المشاركة والتوكن
try {
  const s = inst.share('CL-T1', row && row.id, 'tester');
  const tok = s && (s.token || s.share_token);
  ok(!!tok, 'المشاركة بتطلع توكن', JSON.stringify(s || {}).slice(0, 80));
  const v = tok ? inst.byToken(tok) : null;
  ok(!!v, 'byToken بيرجّع الخطة');
} catch (e) { ok(false, 'المشاركة/التوكن', e.message); }

console.log(fails ? '\nFAILED (' + fails + ')' : '\nALL OK');
process.exit(fails ? 1 : 0);
