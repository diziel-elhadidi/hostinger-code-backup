'use strict';
// ============================================================================
// drvduty.js — UJ-ORG-12: دور السواق (فصل المهام)
//
// البند: «السواق حساب مستقل مربوط بالموبايل، بيتربط بأكتر من عربية بموافقة المالك،
//         ومايعتمدش مدفوعاته (فصل مهام)».
//
// اللي كان موجود: ارتباط بعربية واحدة بس (منع في driver.js وportal.js)، و«منع الاعتماد الذاتي»
// في scope.canApprove بيعتمد على created_by — وده مش كافي: السواق ممكن يبقى هو *السواق* على النقلة
// مش اللي أنشأها، فيعتمد فلوسه.
//
// القاعدة هنا (مصدر واحد، وscope.canApprove بينادي عليها):
//   • مين هو السواق؟ كود السواق على الحساب (users.party)، أو drivers.user_id، أو drivers.display_handle.
//   • صف بيتخص السواق؟ row.driver / row.driver_code / row.party / row.code (كيان drivers).
//   • السواق مايعتمدش صف بيتخصه، ولا يعتمد ارتباطه هو. غيره (محاسب/مدير) يعتمد عادي.
// ============================================================================
const D = require('./db');

function driverCodesOf(u) {
  const out = new Set();
  if (!u || u.id == null) return out;
  const p = String(u.party || '').trim();
  if (p) out.add(p);
  try {
    for (const r of D.db.prepare('SELECT code FROM drivers WHERE user_id=? OR (display_handle<>\"\" AND display_handle=?)').all(u.id, String(u.username || ''))) if (r && r.code) out.add(String(r.code));
  } catch (e) { /* الجدول مش موجود = مفيش كود سواق */ }
  return out;
}

const ROW_KEYS = ['driver', 'driver_code', 'party', 'code'];
function isSelfDriver(u, row) {
  if (!row || typeof row !== 'object') return false;
  const codes = driverCodesOf(u);
  if (!codes.size) return false;
  for (const k of ROW_KEYS) { const v = String(row[k] == null ? '' : row[k]).trim(); if (v && codes.has(v)) return true; }
  return false;
}

// السواق مايعتمدش فلوسه ولا ارتباطه — أي حد تاني زي ما هو (الحكم النهائي يفضل للدور في scope.canApprove)
function canApprove(u, entity, row) {
  if (!u || u.id == null) return true;
  const isDriver = String(u.role || '') === 'driver';
  if (!isDriver && !driverCodesOf(u).size) return true;   // مش سواق ⇒ الحكم للدور
  if (isSelfDriver(u, row)) return false;
  return !isDriver;
}

// ارتباطات السواق النشطة (السواق ممكن يكون على أكتر من عربية)
function activeLinks(driverCode) {
  try { return D.db.prepare("SELECT id, driver, truck, party, status, requested_at, decided_at FROM driver_links WHERE driver=? AND status='active' ORDER BY id").all(String(driverCode || '')); }
  catch (e) { return []; }
}
// هل العربية مربوطة بسواق نشط تاني؟ (عربية واحدة = سواق واحد)
function truckTaken(truckCode, exceptId) {
  try { return !!D.db.prepare("SELECT 1 FROM driver_links WHERE truck=? AND status='active' AND id<>?").get(String(truckCode || ''), Number(exceptId || 0)); }
  catch (e) { return false; }
}

module.exports = { driverCodesOf, isSelfDriver, canApprove, activeLinks, truckTaken };
