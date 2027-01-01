'use strict';
// ops/qa-seed.js — بيانات تجريبية موسومة لحسابات الفحص على برود.
//   node ops/qa-seed.js            # معاينة: بيطبع الصفوف اللي هتتمسح واللي هتتضاف
//   node ops/qa-seed.js --apply    # تنفيذ
// كل صف موسوم is_test=1 و notes فيه MARK، فالتقارير بتستثنيه والإشعارات مابتروحش لحد.
// الأكواد مكتوبة صريحة (مش auto) عشان المعرّفات تفضل ثابتة للفحص.
const crypto = require('crypto');
const D = require('../db');
const MARK = 'تجريبي — بيانات عرض ديزل';
const APPLY = process.argv.includes('--apply');
const today = D.now().slice(0, 10);
const back = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const out = { deleted: [], planned: [], skipped: [], users: [], errors: [] };

const raw = (sql, ...a) => D.db.prepare(sql).run(...a);
const one = (sql, ...a) => D.db.prepare(sql).get(...a);
const all = (sql, ...a) => D.db.prepare(sql).all(...a);

// ---------- ٠) تنظيف أي صف جزئي من محاولة سابقة (بعلامات محددة، مش بالـMARK وحده) ----------
const junkOffers = all("SELECT code FROM offers WHERE notes=? AND cargo='بضاعة فحص'", MARK).map((r) => r.code);
const junkOps = junkOffers.length ? all('SELECT code FROM operations WHERE offer IN (' + junkOffers.map(() => '?').join(',') + ')', ...junkOffers).map((r) => r.code) : [];
const junkLinks = all("SELECT driver,truck FROM driver_links WHERE driver LIKE 'QA-DRV-%'").map((r) => r.driver + '→' + r.truck);
const junkDrivers = all("SELECT code FROM drivers WHERE license_no LIKE 'QA-DL-%'").map((r) => r.code);
const junkTrucks = all("SELECT code FROM trucks WHERE head_plate LIKE 'فحص 900%'").map((r) => r.code);
const junkParties = all("SELECT code FROM parties WHERE phone IN ('01000009010','01000009020')").map((r) => r.code);
out.deleted = { operations: junkOps, offers: junkOffers, driver_links: junkLinks, drivers: junkDrivers, trucks: junkTrucks, parties: junkParties };
if (APPLY) {
  if (junkOps.length) raw('DELETE FROM operations WHERE code IN (' + junkOps.map(() => '?').join(',') + ')', ...junkOps);
  if (junkOffers.length) raw('DELETE FROM offers WHERE code IN (' + junkOffers.map(() => '?').join(',') + ')', ...junkOffers);
  raw("DELETE FROM driver_links WHERE driver LIKE 'QA-DRV-%'");
  raw("DELETE FROM drivers WHERE license_no LIKE 'QA-DL-%'");
  raw("DELETE FROM trucks WHERE head_plate LIKE 'فحص 900%'");
  raw("DELETE FROM parties WHERE phone IN ('01000009010','01000009020')");
  raw("DELETE FROM users WHERE username IN ('qa.drv1','qa.drv2','qa.drv3','qa.own1','qa.cl1','qa.cl.emp1') AND created_at > '2026-12-21T19:00'");   // الحسابات اللي عملتها في المحاولة الجزئية
}

// ---------- ١) الأطراف ----------
function party(code, row) { if (one('SELECT 1 FROM parties WHERE code=?', code)) { out.skipped.push('parties:' + code); return; } out.planned.push('parties:' + code); if (APPLY) D.insert('parties', Object.assign({ code, notes: MARK, approval: 'معتمد', approval_by: 'مدير النظام', approval_at: today, source: 'موظف', is_test: 1 }, row), 'النظام'); }
party('QA-010', { name: 'عميل فحص QA', type: 'عميل مباشر', phone: '01000009010', address: 'القاهرة — فحص', status: 'نشط', credit_limit: 1000000, credit_days: 30 });
party('QA-020', { name: 'مالك فحص QA', type: 'مالك فرد', phone: '01000009020', address: 'الجيزة — فحص', status: 'نشط' });
const supplier = 'SP-002';

// ---------- ٢) العربيات ----------
function truck(code, plate, owner) {
  if (one('SELECT 1 FROM trucks WHERE code=?', code)) { out.skipped.push('trucks:' + code); return; }
  out.planned.push('trucks:' + code);
  if (APPLY) raw('INSERT INTO trucks (code,head_plate,type,status,tons,owner1,supplier,head_exp,insurance_exp,join_date,notes,approval,approval_by,approval_at,source,is_test,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)',
    code, plate, 'تريلا ستارة', 'متاحة', 30, owner, supplier, '2029-12-31', '2029-12-31', today, MARK, 'معتمد', 'مدير النظام', today, 'موظف', D.now(), 'النظام');
}
truck('QA-TRK-01', 'فحص 9001', 'QA-020');
truck('QA-TRK-02', 'فحص 9002', 'QA-020');
truck('QA-TRK-03', 'فحص 9003', 'QA-020');
truck('QA-TRK-04', 'فحص 9004', 'QA-020');

// ---------- ٣) السواقين ----------
function driver(code, name, phone, nid, label) {
  if (one('SELECT 1 FROM drivers WHERE code=?', code)) { out.skipped.push('drivers:' + code); return; }
  out.planned.push('drivers:' + code);
  if (APPLY) raw('INSERT INTO drivers (code,name,phone,license_no,license_class,license_exp,national_id,status,supplier,join_date,notes,approval,approval_by,approval_at,source,is_test,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)',
    code, name, phone, 'QA-DL-' + code.slice(-2), 'مهنية أولى', '2029-12-31', nid, 'نشط', supplier, today, MARK, 'معتمد', 'مدير النظام', today, 'موظف', D.now(), 'النظام');
}
driver('QA-DRV-01', 'سواق فحص ١', '01000009031', '29001011234561');
driver('QA-DRV-02', 'سواق فحص ٢ (عربيتين)', '01000009032', '29001011234562');
driver('QA-DRV-03', 'سواق فحص ٣ (جديد — دعوة معلّقة)', '01000009033', '29001011234563');

// ---------- ٤) الربط ----------
function link(d, t, status) {
  if (one('SELECT 1 FROM driver_links WHERE truck=?', t)) { out.skipped.push('link:' + d + '→' + t); return; }
  out.planned.push('link:' + d + '→' + t + '(' + status + ')');
  if (APPLY) raw('INSERT INTO driver_links (driver,truck,party,status,requested_at,decided_at,decided_by) VALUES (?,?,?,?,?,?,?)', d, t, supplier, status, D.now(), status === 'active' ? D.now() : null, status === 'active' ? 'النظام' : null);
}
link('QA-DRV-01', 'QA-TRK-01', 'active');
link('QA-DRV-02', 'QA-TRK-02', 'active');
link('QA-DRV-02', 'QA-TRK-03', 'active');    // سواق على عربيتين
link('QA-DRV-03', 'QA-TRK-04', 'pending');   // دعوة ربط معلّقة

// ---------- ٥) عرض + ٣ نقلات ----------
if (!one('SELECT 1 FROM offers WHERE code=?', 'QA-OF-1')) {
  out.planned.push('offers:QA-OF-1');
  if (APPLY) raw('INSERT INTO offers (code,date,client,from_place,to_place,cargo,tons,trucks_needed,calc,price,need_waybill,has_custody,status,notes,approval,approval_by,approval_at,source,is_test,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)',
    'QA-OF-1', today, 'QA-010', 'القاهرة', 'أسيوط', 'بضاعة فحص', 10, 1, 'بالنقلة (مبلغ مقطوع)', 15000, 'لا', 'لا', 'تم الاتفاق', MARK, 'معتمد', 'مدير النظام', today, 'موظف', D.now(), 'النظام');
} else out.skipped.push('offers:QA-OF-1');

function op(code, status, start, delivery, note) {
  if (one('SELECT 1 FROM operations WHERE code=?', code)) { out.skipped.push('operations:' + code); return; }
  out.planned.push('operations:' + code);
  if (APPLY) raw('INSERT INTO operations (code,offer,start_date,driver,truck,calc,c_rate,c_class,c_vat_rate,s_rate,status,delivery_date,has_custody,need_waybill,waybill_status,supplier_snap,notes,approval,approval_by,approval_at,source,is_test,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)',
    code, 'QA-OF-1', start, 'QA-DRV-01', 'QA-TRK-01', 'بالنقلة (مبلغ مقطوع)', 15000, 'شركة', 0.14, 12000, status, delivery, 'لا', 'لا', 'غير مطلوبة', supplier, MARK + ' — ' + note, 'معتمد', 'مدير النظام', today, 'موظف', D.now(), 'النظام');
}
op('QA-OP-1', 'جاري التنفيذ', today, null, 'مُسندة مش مسلَّمة');
op('QA-OP-2', 'في الطريق', back(12), null, 'عدّى وقتها المجاني');
op('QA-OP-3', 'تم التسليم', back(3), back(1), 'جاهزة للإقفال عند العميل');

// ---------- ٦) المستخدمين ----------
const PASS_FILE = '/tmp/qa-passwords.json';
const creds = {};
function mkUser(username, role, pcode, label) {
  if (one('SELECT 1 FROM users WHERE username=?', username)) { out.skipped.push('users:' + username); out.users.push({ username, role, party: pcode, note: 'موجود' }); return; }
  const pw = 'Qa-' + crypto.randomBytes(9).toString('base64url') + '!7';
  creds[username] = { password: pw, role, party: pcode, label };
  out.planned.push('users:' + username);
  out.users.push({ username, role, party: pcode, label, created: true });
  if (!APPLY) return;
  const h = D.hashPw(pw);
  raw('INSERT INTO users (username,name,role,salt,hash,active,must_change,email_verified,party,created_at,is_test) VALUES (?,?,?,?,?,1,0,1,?,?,1)', username, label, role, h.salt, h.hash, pcode || null, D.now());
}
mkUser('qa.drv1', 'driver', 'QA-DRV-01', 'سواق فحص ١');
mkUser('qa.drv2', 'driver', 'QA-DRV-02', 'سواق فحص ٢');
mkUser('qa.drv3', 'driver', 'QA-DRV-03', 'سواق فحص ٣');
mkUser('qa.own1', 'portal', 'QA-020', 'مالك فحص');
mkUser('qa.cl1', 'client', 'QA-010', 'عميل فحص');
mkUser('qa.cl.emp1', 'portal', 'QA-010', 'موظف عميل فحص');

if (APPLY) {
  for (const [u, dcode] of [['qa.drv1', 'QA-DRV-01'], ['qa.drv2', 'QA-DRV-02'], ['qa.drv3', 'QA-DRV-03']]) {
    const row = one('SELECT id FROM users WHERE username=?', u);
    if (row) raw('UPDATE drivers SET user_id=? WHERE code=?', row.id, dcode);
  }
  if (Object.keys(creds).length) require('fs').writeFileSync(PASS_FILE, JSON.stringify(creds, null, 1), { mode: 0o600 });
  out.pass_file = Object.keys(creds).length ? PASS_FILE : null;
  try { D.bump(); } catch (e) {}
}
// ---------- PAYGATE-DEFAULT-MODE-MISMATCH: مفاتيح البوابات الإلزامية تتكتب صريح في أي seed ----------
// السبب: البوابة بترجع لافتراضي الكود لما المفتاح غايب، فالبيئة اللي المفتاح فيها غايب بتشتغل
// بسلوك مختلف في صمت. القايمة في gatekeys.js والفحص على السيرفر ~/prod-deploy/gate-settings-check.js.
{
  const GK = require("../gatekeys");
  const gk = GK.check(D.db);
  out.gate_keys_before = { missing: gk.missing, invalid: gk.invalid };
  if (gk.missing.length && !APPLY) out.planned.push("settings:gate_keys=" + gk.missing.join(","));
  if (APPLY) {
    out.gate_keys_written = GK.ensure(D.db).written;
    const after = GK.check(D.db);
    out.gate_keys_after = { ok: after.ok, missing: after.missing };
  }
}
console.log(JSON.stringify(out, null, 1));
