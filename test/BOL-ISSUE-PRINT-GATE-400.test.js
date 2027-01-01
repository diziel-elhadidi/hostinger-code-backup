'use strict';
// test/BOL-ISSUE-PRINT-GATE-400.test.js — BOL-ISSUE-PRINT-GATE-400
// /api/bol/gate رجّع conditions فيها {key:'insure_policy', ok:false} مع printable:true — تناقض في نفس الرد.
// الثابت: الرد مايقولش «شرط إجباري واقع» و«الطباعة ماشية» في نفس الوقت.
//   · رقم وثيقة تأمين الناقل اختياري بقرار محمد ٢٥٨٠٩٠٢٣٢ (٢٦ ديسمبر) ⇒ شرطه لازم يبان level:'optional'، ومش بيمنع.
//   · أي شرط level:'required' وok:false لازم يكون معاه سبب في reasons وprintable=false.
// التشغيل: node test/BOL-ISSUE-PRINT-GATE-400.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bolgate400-'));
let POLICY_GATE = 'on';
// bol.js بيفتح قاعدته الخاصة في DATA_DIR (مش ./db) — فبنحط إعدادات الشركة في نفس الملف قبل التحميل
{
  const { DatabaseSync } = require('node:sqlite');
  const f = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'));
  f.exec('CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)');
  const up = f.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v');
  up.run('company_tax_id', '200-123-456');
  up.run('company_cr', 'CR-554433');
  f.close();
}
const fakeHandle = {
  prepare: (sql) => ({
    get: (k) => {
      const key = (typeof k === 'string' && k) ? k : (((String(sql).match(/'([a-z_]+)'/) || [])[1]) || '');
      if (key === 'insure_policy_gate') return { v: POLICY_GATE };
      if (key === 'company_tax_id') return { v: '200-123-456' };
      if (key === 'company_cr') return { v: 'CR-554433' };
      return undefined;
    },
    all: () => [], run: () => ({ changes: 0 }), iterate: () => [],
  }),
  exec: () => { }, pragma: () => [], transaction: (f) => f,
};
// ١ يناير ٢٠٢٧: pricelayer بيرفض من غير نسبة المالك (RATE_NOT_SET truck_pct) — الفيكستشر كان بيرجّع إعدادات فاضية
// فالمحرك بيرمي والتيست كان بينهار قبل أي فحص. الإعدادات الأساسية بقت موجودة.
const fakeDb = { isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => ({ truck_pct: 0.8, commission_pct: 0.2, admin_fee_pct: 0.03, insurance_reserve_pct: 0.13,
    agent_pct: 0.02, agent_commission_pct: 0.02, insurance_mode: 'percent', vat_rate: 0.14,
    wht_client_rate: 0, wht_supplier_rate: 0, dzl_comm_pct: 0.07, commission_base: 'client', price_component_bearers: {} }), audit: () => { }, now: () => '2026-12-29T00:00:00.000Z', bump: () => { }, tx: (f) => f(), setSetting: () => { }, getRow: () => null, update: () => ({}), insert: () => 0, del: () => 0 };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };
const BOL = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS BOL-ISSUE-PRINT-GATE-400 · ' + l); } else { fail++; console.log('FAIL BOL-ISSUE-PRINT-GATE-400 · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(String(x).slice(0, 240)) : '')); } };

const OPTS = { lawyer_draft: false, broker_reg_ready: true, vat_base: true };
// نقلة كاملة البيانات (كل الشروط الإجبارية متحققة) — أي نقص مقصود بيتمرر في over
function snapOf(over) {
  const o = over || {};
  const trip = Object.assign({ code: 'OP-400', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', supplier: 'SUP-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, start_date: '2026-12-29', c_rate: 25000, s_rate: 20000, distance_km: 220 }, o.trip || {});
  const extra = {
    trucks: Object.assign({ code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123', head_exp: '2027-12-31' }, o.truck || {}),
    drivers: Object.assign({ code: 'DR-1', name: 'سواق تجريبي', phone: '01000000000' }, o.driver || {}),
    parties: { code: 'CL-1', name: 'عميل تجريبي', type: 'عميل مباشر' },
    supplier: Object.assign({ code: 'SUP-1', name: 'شركة نقل المشغّلة', supplier_class: 'شركة', tax_no: '300-111-222', transport_license: 'TL-778' }, o.supplier || {}),
  };
  const s = BOL.buildSnapshot(trip, extra);
  s.cargo = Object.assign({}, s.cargo || {}, { declared_value: 25000 });   // بوابة القيمة المعلنة بره القياس
  return s;
}
const gate = (snap) => { const reasons = BOL.gateReasons(snap, OPTS); const conditions = BOL.gateConditions(snap, OPTS); return { reasons, conditions, printable: reasons.length === 0 }; };
const inconsistent = (g) => g.printable && g.conditions.some((c) => (c.level || 'required') === 'required' && c.ok === false);

// ٠) الأساس: نقلة كاملة ⇒ الطباعة مفتوحة ومفيش شرط إجباري واقع
POLICY_GATE = 'off';
{
  const g = gate(snapOf());
  ok(g.printable === true, 'نقلة كاملة ⇒ printable:true', g.reasons);
  ok(!inconsistent(g), 'ومفيش شرط required واقع', JSON.stringify(g.conditions.filter((x) => x.ok === false).map((x) => x.key)));
}

// ١) المفتاح مفتوح + الشاحنة بلا رقم وثيقة تأمين (الحالة اللي وكيل التصوير شافها)
POLICY_GATE = 'on';
{
  const g = gate(snapOf({ truck: { ins_policy_no: null } }));
  const c = g.conditions.find((x) => x.key === 'insure_policy');
  ok(!!c, 'شرط insure_policy ظاهر في conditions (المفتاح مفتوح)');
  ok(c && c.ok === false, 'وok:false — الشاحنة فعلًا بلا رقم وثيقة');
  ok(c && c.level === 'optional', 'والشرط معلّم level:optional (الرقم اختياري — قرار ٢٥٨٠٩٠٢٣٢)', c && c.level);
  ok(g.printable === true, 'والطباعة ماشية — الرقم اختياري', g.reasons);
  ok(!inconsistent(g), 'مفيش تناقض: مفيش شرط required واقع مع printable:true');
}

// ٢) المفتاح مقفول ⇒ الشرط مش بيظهر أصلًا
POLICY_GATE = 'off';
{
  const g = gate(snapOf({ truck: { ins_policy_no: null } }));
  ok(!g.conditions.find((x) => x.key === 'insure_policy'), 'المفتاح مقفول: insure_policy مش في conditions');
  ok(!inconsistent(g), 'ومفيش تناقض');
}

// ٣) شرط إجباري حقيقي واقع (سواق بلا رقم تليفون) ⇒ سبب + printable=false + الشرط required
{
  const g = gate(snapOf({ driver: { phone: null } }));
  ok(g.reasons.some((x) => /driver\.phone|تليفون/.test(String(x))), 'الشرط الإجباري الواقع (تليفون السواق) بقى سبب في reasons', g.reasons);
  ok(g.printable === false, 'وprintable=false', g.printable);
  const cReq = g.conditions.find((x) => /driver\.phone/.test(String(x.key)));
  ok(!!cReq && cReq.level === 'required' && cReq.ok === false, 'والشرط في القايمة required وok:false', cReq && cReq.level);
  ok(!inconsistent(g), 'ومفيش تناقض — كل required واقع معاه سبب');
}

// ٤) شاحنة برقم وثيقة والمفتاح مفتوح ⇒ مفيش شرط واقع
POLICY_GATE = 'on';
{
  const g = gate(snapOf({ truck: { ins_policy_no: 'POL-2026-777' } }));
  ok(g.printable === true, 'شاحنة برقم وثيقة ⇒ الطباعة مفتوحة', g.reasons);
  ok(!inconsistent(g), 'ومفيش شرط إجباري واقع');
}

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
