'use strict';
// ownerconfirm.js — بند ٤٦٤ (١٧ ديسمبر ٢٠٢٦): بوابة تأكيد المالك على السداد.
// 2026-12-17: الاسم اتغيّر من paygate.js لـownerconfirm.js — فيه ملف تاني بنفس الاسم على مسار الفلوس بيعمل حارس دفع قبل التحميل، والاسمين كانوا هيغطوا على بعض.
// موديول مستقل بحقن تبعيات: بياخد db + audit + roles من برّه، فبيتختبر من غير سيرفر.
// القاعدة نفسها (السقف/الحساب الجديد/مين يحق له) في moneyconfirm.js — الملف ده بيحوّلها لصفوف وسجلات.
//
// الاستخدام المتوقع (عند مالك الملف أو وكيل النشر):
//   const gate = require('./ownerconfirm')({ db, audit, roles: require('./moneyroles').APPROVE, settings: () => D.getSettings() || {}, now: () => new Date().toISOString() });
//   gate.ensure();
//   const v = gate.evaluate({ entity:'client_transfers', entityId: 12, amount: 60000, cur:'EGP', requester:'sara', account:{ changedAt, accountNo, lastUsedAccountNo } });
//   if (v.needed) return gate.request({ ...v, entity, entityId, amount, cur, requester:'sara' });
//   ... ثم بعد ما الطرف التاني يضغط: gate.confirm({ entity, entityId, user:'rhab', role:'fin_mgr', note })

const MC = require('./moneyconfirm');

// كل نوع حركة: مين اللي يأكّد تاني. APPROVE = الدور المالي المعتمد، OWNER = المالك وحده.
const ENTITIES = {
  client_transfers: 'APPROVE',
  settlements: 'APPROVE',
  expenses: 'OWNER',
  custody: 'OWNER',
  shortages: 'OWNER',
  rent_bills: 'OWNER',
  tax_payments: 'APPROVE',
};

function createPayGate(deps) {
  const d = deps || {};
  if (!d.db) throw new Error('ownerconfirm: لازم db');
  const db = d.db;
  const audit = typeof d.audit === 'function' ? d.audit : () => {};
  const roles = Array.isArray(d.roles) && d.roles.length ? d.roles : ['admin', 'acc_mgr', 'fin_mgr'];
  const settings = typeof d.settings === 'function' ? d.settings : () => ({});
  const now = typeof d.now === 'function' ? d.now : () => new Date().toISOString();

  function ensure() {
    db.exec(`CREATE TABLE IF NOT EXISTS money_confirms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      amount REAL NOT NULL,
      cur TEXT NOT NULL DEFAULT 'EGP',
      reason TEXT,
      requested_by TEXT,
      requested_at TEXT,
      confirmed_by TEXT,
      confirmed_at TEXT,
      note TEXT,
      is_test INTEGER DEFAULT 0
    )`);
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_money_confirms ON money_confirms(entity, entity_id)');
    return true;
  }

  function checkEntity(entity) {
    if (!Object.prototype.hasOwnProperty.call(ENTITIES, String(entity))) throw new Error('ownerconfirm: نوع حركة غير معروف (' + entity + ')');
  }
  // أدوار التأكيد حسب نوع الحركة: APPROVE = roles المحقونة، OWNER = المالك بس.
  function rolesFor(entity) {
    return ENTITIES[String(entity)] === 'OWNER' ? ['admin'] : roles;
  }

  // القرار قبل الحركة. بيرجّع {needed, reason} ومش بيكتب حاجة.
  function evaluate({ amount, requester, account }) {
    const s = settings() || {};
    const thr = MC.thresholdOf(s);
    let isNew = false, why = null;
    if (account) {
      const a = MC.isNewOrChangedAccount({
        changedAt: account.changedAt, accountNo: account.accountNo,
        lastUsedAccountNo: account.lastUsedAccountNo, now: now(), days: MC.newAccountDays(s),
      });
      isNew = a.isNew; why = a.reason;
    }
    const r = MC.needsSecondConfirm({ amount, threshold: thr, isNewAccount: isNew });
    return { needed: r.needed, reason: r.reason, account_reason: why, threshold: thr, requester: requester || null };
  }

  // تسجيل انتظار التأكيد التاني (بدل ما الحركة تكمّل).
  function request({ entity, entityId, amount, cur, reason, requester, isTest }) {
    checkEntity(entity);
    ensure();
    const at = now();
    db.prepare(`INSERT INTO money_confirms(entity,entity_id,amount,cur,reason,requested_by,requested_at,is_test)
      VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(entity,entity_id) DO UPDATE SET amount=excluded.amount,cur=excluded.cur,reason=excluded.reason,
        requested_by=excluded.requested_by,requested_at=excluded.requested_at,confirmed_by=NULL,confirmed_at=NULL,note=NULL`)
      .run(String(entity), String(entityId), Number(amount) || 0, String(cur || 'EGP'), String(reason || ''), String(requester || ''), at, isTest ? 1 : 0);
    audit(requester, 'money_confirm_requested', entity, String(entityId), { amount: Number(amount) || 0, cur: cur || 'EGP', reason: reason || null });
    return { ok: true, status: 'بانتظار تأكيد ثاني', reason: reason || null };
  }

  // التأكيد التاني نفسه.
  function confirm({ entity, entityId, user, role, note, firstSigners, approveRoles }) {
    checkEntity(entity);
    ensure();
    const row = db.prepare('SELECT * FROM money_confirms WHERE entity=? AND entity_id=?').get(String(entity), String(entityId));
    if (!row) return { ok: false, reason: 'no_request', msg: 'مفيش طلب تأكيد تاني على الحركة دي.' };
    if (row.confirmed_by) return { ok: false, reason: 'already_confirmed', msg: 'الحركة دي اتأكدت بالفعل (' + row.confirmed_by + ').' };
    const allow = Array.isArray(approveRoles) && approveRoles.length ? approveRoles : rolesFor(entity);
    const v = MC.mayConfirm({ confirmer: user, role, requester: row.requested_by, firstSigners: firstSigners || [row.requested_by], approveRoles: allow });
    if (!v.ok) {
      audit(user, 'money_confirm_rejected', entity, String(entityId), { reason: v.reason });
      return { ok: false, reason: v.reason, msg: v.msg };
    }
    const at = now();
    db.prepare('UPDATE money_confirms SET confirmed_by=?, confirmed_at=?, note=? WHERE id=?')
      .run(String(user), at, note == null ? null : String(note).slice(0, 300), row.id);
    audit(user, 'money_confirm_ok', entity, String(entityId), { amount: row.amount, cur: row.cur, reason: row.reason, requested_by: row.requested_by });
    return { ok: true, status: 'مؤكد', confirmed_by: String(user), confirmed_at: at, amount: row.amount, cur: row.cur };
  }

  function stateOf(entity, entityId) {
    ensure();
    const row = db.prepare('SELECT * FROM money_confirms WHERE entity=? AND entity_id=?').get(String(entity), String(entityId));
    if (!row) return { requested: false, confirmed: false };
    return { requested: true, confirmed: !!row.confirmed_by, confirmed_by: row.confirmed_by || null, confirmed_at: row.confirmed_at || null, reason: row.reason || null, amount: row.amount, cur: row.cur };
  }

  function isConfirmed(entity, entityId) { return stateOf(entity, entityId).confirmed; }

  // 2026-12-17: إلغاء طلب التأكيد لما الحركة تترفض أو تتلغي — من غير كده الصف بيفضل معلّق
  // والحركة تتحاول تتأكد تاني وهي مرفوضة. الطلب المؤكد مبيتلغيش (تاريخ التأكيد مش بيتشال).
  function cancel({ entity, entityId, user, why }) {
    checkEntity(entity);
    ensure();
    const row = db.prepare('SELECT * FROM money_confirms WHERE entity=? AND entity_id=?').get(String(entity), String(entityId));
    if (!row) return { ok: true, cancelled: false, reason: 'no_request' };
    if (row.confirmed_by) return { ok: false, reason: 'already_confirmed', msg: 'الحركة اتأكدت بالفعل — الإلغاء مش مسموح.' };
    db.prepare('DELETE FROM money_confirms WHERE id=?').run(row.id);
    audit(user || 'النظام', 'money_confirm_cancelled', entity, String(entityId), { why: why == null ? null : String(why).slice(0, 300), requested_by: row.requested_by });
    return { ok: true, cancelled: true };
  }

  return { ENTITIES, ensure, evaluate, request, confirm, stateOf, isConfirmed, cancel, rolesFor };
}

module.exports = createPayGate;
module.exports.ENTITIES = ENTITIES;
