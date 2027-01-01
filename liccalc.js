'use strict';
// حاسبة التراخيص (قرار DEC-155 / رسائل 72796453 + 72804560): تسعير الباقة يتحسب برمجيًا.
// الوحدة مقفولة افتراضيًا بمفتاح تشغيل، وتظهر للإدارة فقط. الأرقام المرجعية قابلة للتعديل ومحتاجة تأكيد الجهاز.
const D = require('./db');
const now = () => new Date().toISOString();

D.db.exec(`CREATE TABLE IF NOT EXISTS lic_services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT,
  fee REAL NOT NULL DEFAULT 0,
  note TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS lic_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  margin_type TEXT NOT NULL DEFAULT 'pct',
  margin_value REAL NOT NULL DEFAULT 0,
  finish_fees REAL NOT NULL DEFAULT 0,
  confirmed INTEGER NOT NULL DEFAULT 0,
  confirmed_note TEXT,
  updated_by TEXT,
  updated_at TEXT
)`);

// أرقام مرجعية مبدئية — كلها قابلة للتعديل من الشاشة، ومحتاجة تأكيد من الجهاز قبل التشغيل
const SEED = [
  ['dl_private', 'تجديد رخصة قيادة خاصة', 'رخص القيادة', 900, ''],
  ['dl_pro', 'تجديد رخصة قيادة مهنية', 'رخص القيادة', 310, ''],
  ['dl_new_2500', 'إصدار رخصة قيادة', 'رخص القيادة', 2500, 'الفئة الأعلى'],
  ['dl_new_2200', 'إصدار رخصة قيادة (فئة أقل)', 'رخص القيادة', 2200, ''],
  ['veh_light', 'رخصة تسيير نقل خفيف', 'رخص التسير', 2100, ''],
  ['veh_heavy', 'رخصة تسيير نقل ثقيل', 'رخص التسير', 2500, ''],
  ['veh_trailer', 'رخصة تسيير مقطورة', 'رخص التسير', 2300, ''],
  ['lost', 'بدل فاقد', 'أخرى', 260, ''],
  ['op_card', 'بطاقة تشغيل', 'أخرى', 250, 'أقل من ٨ طن ١٥٠ · فوق ٢٠ طن ٢٥٠'],
  ['insp', 'فحص فني', 'أخرى', 200, 'لحد ٢٠٠'],
  ['traffic_mobile', 'مقابل خدمة مرور متنقل', 'أخرى', 400, ''],
];

function seed() {
  const n = D.db.prepare('SELECT count(*) c FROM lic_services').get().c;
  if (n) return;
  const ins = D.db.prepare('INSERT INTO lic_services(code,name,category,fee,note,sort) VALUES(?,?,?,?,?,?)');
  SEED.forEach((s, i) => ins.run(s[0], s[1], s[2], s[3], s[4], i + 1));
  D.db.prepare('INSERT OR IGNORE INTO lic_settings(id,enabled,margin_type,margin_value,finish_fees,confirmed) VALUES(1,0,?,?,?,0)').run('pct', 0, 0);
}
seed();

function settings() {
  let s = D.db.prepare('SELECT * FROM lic_settings WHERE id=1').get();
  if (!s) { seed(); s = D.db.prepare('SELECT * FROM lic_settings WHERE id=1').get(); }
  return s;
}

function priceOf(fee, s) {
  const f = Number(fee) || 0, v = Number(s.margin_value) || 0;
  const m = s.margin_type === 'amount' ? v : (f * v) / 100;
  return Math.round((f + m) * 100) / 100;
}

function state() {
  const s = settings();
  const rows = D.db.prepare('SELECT * FROM lic_services WHERE active=1 ORDER BY sort, id').all()
    .map((r) => Object.assign({}, r, { price: priceOf(r.fee, s) }));
  const servicesTotal = rows.reduce((a, r) => a + r.price, 0);
  return {
    enabled: s.enabled ? 1 : 0,
    settings: { margin_type: s.margin_type, margin_value: s.margin_value, finish_fees: s.finish_fees, confirmed: s.confirmed ? 1 : 0, confirmed_note: s.confirmed_note || '', updated_by: s.updated_by || '', updated_at: s.updated_at || '' },
    services: rows,
    totals: { services: Math.round(servicesTotal * 100) / 100, bundle: Math.round((servicesTotal + (Number(s.finish_fees) || 0)) * 100) / 100 },
  };
}

function saveService(b, by, bad) {
  const id = Number(b.id) || 0;
  if (!id) throw bad('الخدمة غير محددة');
  const fee = Number(b.fee);
  if (!isFinite(fee) || fee < 0) throw bad('الرسم لازم يكون رقم موجب');
  const name = b.name != null ? String(b.name).trim().slice(0, 120) : null;
  const r = name
    ? D.db.prepare('UPDATE lic_services SET fee=?, name=?, updated_by=?, updated_at=? WHERE id=?').run(fee, name, by, now(), id)
    : D.db.prepare('UPDATE lic_services SET fee=?, updated_by=?, updated_at=? WHERE id=?').run(fee, by, now(), id);
  if (!r.changes) throw bad('الخدمة غير موجودة');
  return state();
}

function saveSettings(b, by, bad) {
  const t = String(b.margin_type || 'pct');
  if (!['pct', 'amount'].includes(t)) throw bad('نوع الهامش غير صحيح');
  const mv = Number(b.margin_value); if (!isFinite(mv) || mv < 0) throw bad('يجب أن تكون قيمة الهامش رقمًا موجبًا');
  const ff = Number(b.finish_fees || 0); if (!isFinite(ff) || ff < 0) throw bad('مصاريف الإنهاء يجب أن تكون رقم موجب');
  D.db.prepare('UPDATE lic_settings SET margin_type=?, margin_value=?, finish_fees=?, updated_by=?, updated_at=? WHERE id=1').run(t, mv, ff, by, now());
  return state();
}

function toggle(b, by, bad) {
  const on = b.enabled ? 1 : 0;
  D.db.prepare('UPDATE lic_settings SET enabled=?, updated_by=?, updated_at=? WHERE id=1').run(on, by, now());
  return state();
}

function confirmFees(b, by) {
  D.db.prepare('UPDATE lic_settings SET confirmed=?, confirmed_note=?, updated_by=?, updated_at=? WHERE id=1').run(b.confirmed ? 1 : 0, String(b.note || '').slice(0, 300), by, now());
  return state();
}

module.exports = { state, saveService, saveSettings, toggle, confirmFees, priceOf };
