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
  // 2026-12-18: «كل مصروف محتاج اعتماد المالك» (قرار محمد) بيسري على كيانات الإنفاق بس.
  // التحويلات والمخالصات بتفضل على السقف (قرار ١٧ ديسمبر: فوق ٥٠ ألف أو حساب بنكي جديد).
  // من غير entity (نداء قديم) = السلوك الأوسع (اعتماد مالك) — الأأمن.
  const SPEND_ENTITIES = { expenses: 1, custody: 1, shortages: 1, rent_bills: 1 };
  function evaluate({ amount, requester, account, entity }) {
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
    const r = MC.needsSecondConfirm({ amount, threshold: thr, isNewAccount: isNew, unknownRequester: !String(requester == null ? '' : requester).trim() });
    // 2026-12-18 (قرار محمد، بعد التيست الأحمر): الشريحة هي التي تحدد مَن يعتمد — لا «كله للمالك».
    // التأكيد المزدوج على الحركات التي تتجاوز سقف الشريحة العليا فقط (الافتراضي ١٠٠٬٠٠٠ = شريحة المالك)،
    // والتوقيع الثاني من دور مالي آخر. المفتاح money_owner_confirm_above: صفر = إيقاف التأكيد المزدوج.
    const isSpend = entity == null ? true : !!SPEND_ENTITIES[String(entity)];
    if (isSpend) {
      const raw = s.money_owner_confirm_above;
      const ceil = (raw == null || String(raw).trim() === '') ? 100000 : (Number.isFinite(+raw) ? +raw : 100000);
      const needed = ceil > 0 && (Number(amount) || 0) > ceil;
      return { needed: needed, reason: needed ? 'above_tier_ceiling' : null, account_reason: why, threshold: ceil, requester: requester || null, legacy: { needed: r.needed, reason: r.reason } };
    }
    return { needed: r.needed, reason: r.reason, account_reason: why, threshold: thr, requester: requester || null };
  }

  // تسجيل انتظار التأكيد التاني (بدل ما الحركة تكمّل).
  function request({ entity, entityId, amount, cur, reason, requester, isTest, party, operation }) {
    checkEntity(entity);
    ensure();
    const at = now();
    db.prepare(`INSERT INTO money_confirms(entity,entity_id,amount,cur,reason,requested_by,requested_at,is_test)
      VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(entity,entity_id) DO UPDATE SET amount=excluded.amount,cur=excluded.cur,reason=excluded.reason,
        requested_by=excluded.requested_by,requested_at=excluded.requested_at,confirmed_by=NULL,confirmed_at=NULL,note=NULL`)
      .run(String(entity), String(entityId), Number(amount) || 0, String(cur || 'EGP'), String(reason || ''), String(requester || ''), at, isTest ? 1 : 0);
    audit(requester, 'money_confirm_requested', entity, String(entityId), { amount: Number(amount) || 0, cur: cur || 'EGP', reason: reason || null });
    // 2026-12-17 (قرار محمد): التأكيد لازم يوصل إشعار فعلي للمالك وللأدوار المالية المعتمدة — المبلغ والجهة والنقلة والسبب ولينك مباشر
    let _notified = false, _nErr = null, _ids = [];
    try {
      const NT = require('./notify');
      const money = (Number(amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (cur || 'EGP');
      _ids = db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('admin','acc_mgr','fin_mgr')").all().map((r) => r.id);
      // 2026-12-17: فلتر النصوص في notify بيشيل أكواد الأطراف (CD-001)، فبنبعت اسم الجهة مش كودها
      let _pname = party || '';
      try { if (_pname) { const pr = db.prepare('SELECT name FROM parties WHERE code=?').get(String(_pname)); if (pr && pr.name) _pname = pr.name; } } catch (e) {}
      if (_ids.length) {
        NT.notify(_ids, { title: 'تأكيد مطلوب: ' + money, body: 'المبلغ ' + money + (_pname ? ' · الجهة ' + _pname : '') + (operation ? ' · النقلة ' + operation : '') + ' · السبب: ' + (reason || 'تأكيد مطلوب') + ' — افتح شاشة التحويلات وأكّد أو ارفض.', url: '/staff/#/paytransfers', tag: 'mc-' + entity + '-' + entityId + '-' + Date.now() , type: 'billing'});
        _notified = true;
      } else { _nErr = 'مفيش مستلمين نشطين (admin/acc_mgr/fin_mgr)'; }
    } catch (e) { _nErr = String((e && e.message) || e); }
    // UJ-NOTIF-01 (2026-12-22): الفشل مايتبلعش — يتسجل في notify_failures ويرجع في الرد
    if (!_notified) { try { require('./notifyfail').record({ module: 'ownerconfirm', ref: 'mc-' + entity + '-' + entityId, recipients: _ids.length }, _nErr || 'not sent'); } catch (e) {} }
    // ========================================================================
    // UJ-NOTIF-01 «إشعار التأكيد بيسكت» (٢٩ ديسمبر ٢٠٢٦): العميل كان بيفتكر طلبه وصل للمالك
    // وهو ماوصلش. دلوقتي العميل بياخد إشعار بنفسه — **وبنص صادق**: لو الإشعار للمالك/الحسابات
    // فشل، بنقول له إنه لسه ما وصلش لحد، مش «مستني التأكيد». الرسالة بتتقري من صاحب الطلب بس.
    // ========================================================================
    let _clientNotified = false, _clientIds = [];
    if (party) {
      try {
        const NT2 = require('./notify');
        _clientIds = db.prepare('SELECT id FROM users WHERE party=? AND active=1').all(String(party)).map((r) => r.id);
        if (_clientIds.length) {
          const money2 = (Number(amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (cur || 'EGP');
          const okBody = 'طلبك بمبلغ ' + money2 + (operation ? ' على النقلة ' + operation : '') + ' اتسجل ومستني تأكيد المالك/الحسابات. مش محتاج تعمل حاجة — هنبلغك أول ما يتأكد.';
          const failBody = 'طلبك بمبلغ ' + money2 + (operation ? ' على النقلة ' + operation : '') + ' اتسجل، بس لسه **ما وصلش** لحد من فريق التأكيد. النظام بيعيد المحاولة وهنبلغك — لو مستعجل كلّم التشغيل.';
          NT2.notify(_clientIds, { title: _notified ? 'طلبك مستني تأكيد' : 'طلبك اتسجل — التأكيد لسه ما وصلش', title_en: _notified ? 'Your request is awaiting approval' : 'Your request is recorded — approval not reached yet', body: _notified ? okBody : failBody, url: '/portal/#/pay', tag: 'mcc-' + entity + '-' + entityId, type: 'billing' });
          _clientNotified = true;
        }
      } catch (e) { try { require('./notifyfail').record({ module: 'ownerconfirm-client', ref: 'mcc-' + entity + '-' + entityId }, e); } catch (e2) { } }
    }
    try { audit(requester, 'money_confirm_client_notified', entity, String(entityId), { client_notified: _clientNotified, staff_notified: _notified, accounts: _clientIds.length }); } catch (e) { }
    return { ok: true, status: 'بانتظار تأكيد ثاني', reason: reason || null, notified: _notified, notify_error: _notified ? null : _nErr, client_notified: _clientNotified, client_accounts: _clientIds.length };
  }

  // التأكيد التاني نفسه.
  function confirm({ entity, entityId, user, role, note, firstSigners, approveRoles }) {
    checkEntity(entity);
    ensure();
    const row = db.prepare('SELECT * FROM money_confirms WHERE entity=? AND entity_id=? AND CAST(COALESCE(is_test,0) AS REAL)=0').get(String(entity), String(entityId));
    if (!row) return { ok: false, reason: 'no_request', msg: 'لا يوجد طلب تأكيد آخر على هذه الحركة.' };
    if (row.confirmed_by) return { ok: false, reason: 'already_confirmed', msg: 'هذه الحركة تأكدت بالفعل (' + row.confirmed_by + ').' };
    let allow = Array.isArray(approveRoles) && approveRoles.length ? approveRoles : rolesFor(entity);
    // 2026-12-18 (قفل الثغرة دون تعطيل الشغل): إذا كان طالب الحركة هو المالك نفسه، فالتأكيد الثاني
    // يكون من دور مالي معتمد آخر (مدير حسابات/مدير مالي) — لا المالك، ولا نفس الطالب.
    try {
      const owners = require('./backupx').ownerNames().map((x) => String(x).toLowerCase());
      if (ENTITIES[String(entity)] === 'OWNER' && owners.includes(String(row.requested_by || '').toLowerCase())) allow = roles;
    } catch (e) { /* لو تعذّر تحديد المالكين، تبقى القائمة الافتراضية */ }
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
    const row = db.prepare('SELECT * FROM money_confirms WHERE entity=? AND entity_id=? AND CAST(COALESCE(is_test,0) AS REAL)=0').get(String(entity), String(entityId));
    if (!row) return { requested: false, confirmed: false };
    return { requested: true, confirmed: !!row.confirmed_by, confirmed_by: row.confirmed_by || null, confirmed_at: row.confirmed_at || null, reason: row.reason || null, amount: row.amount, cur: row.cur };
  }

  function isConfirmed(entity, entityId) { return stateOf(entity, entityId).confirmed; }

  // 2026-12-17: إلغاء طلب التأكيد لما الحركة تترفض أو تتلغي — من غير كده الصف بيفضل معلّق
  // والحركة تتحاول تتأكد تاني وهي مرفوضة. الطلب المؤكد مبيتلغيش (تاريخ التأكيد مش بيتشال).
  function cancel({ entity, entityId, user, why }) {
    checkEntity(entity);
    ensure();
    const row = db.prepare('SELECT * FROM money_confirms WHERE entity=? AND entity_id=? AND CAST(COALESCE(is_test,0) AS REAL)=0').get(String(entity), String(entityId));
    if (!row) return { ok: true, cancelled: false, reason: 'no_request' };
    if (row.confirmed_by) return { ok: false, reason: 'already_confirmed', msg: 'الحركة تأكدت بالفعل — الإلغاء غير مسموح.' };
    db.prepare('DELETE FROM money_confirms WHERE id=?').run(row.id);
    audit(user || 'النظام', 'money_confirm_cancelled', entity, String(entityId), { why: why == null ? null : String(why).slice(0, 300), requested_by: row.requested_by });
    return { ok: true, cancelled: true };
  }

  // رسالة المالك: سطرين — المبلغ والجهة، والسبب. (قرار محمد ١٧ ديسمبر: المبلغ والجهة والسبب في سطرين)
  const REASON_AR = {
    above_threshold: 'المبلغ فوق سقف التأكيد',
    new_account: 'الحساب البنكي جديد أو اتغيّر',
    both: 'فوق السقف وعلى حساب بنكي جديد',
    unknown_requester: 'منشئ الحركة مش معروف',
    account_new: 'الحساب البنكي جديد',
    account_changed: 'الحساب البنكي اتغيّر',
  };
  function notice({ amount, cur, party, operation, reason, threshold }) {
    const n = Number(amount) || 0;
    const money = n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (cur || 'EGP');
    const why = REASON_AR[String(reason || '')] || String(reason || 'تأكيد مطلوب');
    const head = 'تأكيد مطلوب: ' + money + (party ? ' — ' + party : '');
    const l1 = 'المبلغ ' + money + (party ? ' · الجهة ' + party : '') + (operation ? ' · النقلة ' + operation : '');
    const l2 = 'السبب: ' + why + (threshold ? ' (السقف ' + Number(threshold).toLocaleString('en-US') + ')' : '');
    return { title: head, lines: [l1, l2] };
  }

  return { ENTITIES, ensure, evaluate, request, confirm, stateOf, isConfirmed, cancel, rolesFor, notice };
}

module.exports = createPayGate;
module.exports.ENTITIES = ENTITIES;
