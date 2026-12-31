'use strict';
// قفل حق صاحب العربية لحظة التحميل (قاعدة ٣ — قرار محمد، todo-01M9W4X575TQDC7S7SEQTESWK1).
// لحظة تحويل النقلة لـ«تم التحميل» بيتكتب صف ثابت: المبلغ الصافي المستحق لصاحب العربية والأرقام اللي اتحسب بيها.
// بعد القفل أي تغيير في الحقول اللي بتغيّر المبلغ مرفوض، إلا بإعادة فتح بسبب مكتوب من مسؤول مالي.
// القفل مش بيمنع التحميل نفسه — البوابة بتمنع قبل كده. ده بيثبّت المبلغ بعد ما التحميل يحصل.
// __lazyDb: db.js بيستدعي ensure() بتاعنا وقت تحميله — require مباشر هنا بيعمل دورة (ownerlock→db→ownerlock)
// ويوصل لتصدير فاضي. القراءة تتأجل لحد أول استخدام.
let __D = null; const D = new Proxy({}, { get: (t, k) => { if (!__D) __D = require('./db'); return __D[k]; } });
// ملاحظة: مش بنستدعي compute هنا في أعلى الملف عشان ما يحصلش دورة استدعاء
// (compute.js بيقرا القفل من الموديول ده). بنجيبه وقت الحاجة بس.

// الحقول اللي بتغيّر مستحق صاحب العربية — نفس قايمة قفل ما بعد التسوية
const FIELDS = ['tons', 'qty_plan', 's_rate', 's_overnight', 's_det_rate', 'det_free_load', 'det_free_unload',
  'det_free_load_s', 'det_free_unload_s', 's_road', 's_tip', 's_office', 's_short', 'calc', 's_calc'];

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const N = (v) => (+v || 0);
const now = () => new Date().toISOString();

function err(msg, status, code) {
  const e = new Error(msg);
  e.status = status || 400;
  if (code) e.code = code;
  return e;
}

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS owner_payables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    bol_no TEXT,
    supplier TEXT,
    owners TEXT,
    currency TEXT NOT NULL DEFAULT 'جنيه',
    supplier_price REAL NOT NULL,
    deductions REAL NOT NULL DEFAULT 0,
    amount REAL NOT NULL,
    basis TEXT,
    status TEXT NOT NULL DEFAULT 'مقفول',
    locked_at TEXT NOT NULL,
    locked_by TEXT,
    reopened_at TEXT,
    reopened_by TEXT,
    reopen_reason TEXT,
    created_at TEXT,
    created_by TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS owner_payables_op_ver ON owner_payables(operation, version);
  CREATE INDEX IF NOT EXISTS owner_payables_op ON owner_payables(operation);`);
  _ready = true;
}

function current(opCode) {
  try {
    ensure();
    return D.db.prepare("SELECT * FROM owner_payables WHERE operation=? AND status='مقفول' ORDER BY version DESC LIMIT 1").get(String(opCode || '')) || null;
  } catch (e) { return null; }
}

function openRow(opCode) {
  try {
    ensure();
    return D.db.prepare("SELECT * FROM owner_payables WHERE operation=? AND status='مفتوح' ORDER BY version DESC LIMIT 1").get(String(opCode || '')) || null;
  } catch (e) { return null; }
}

function isLocked(opCode) { return !!current(opCode); }

// المبلغ المقفول أو null لو النقلة مش مقفولة
function amountOf(opCode) { const r = current(opCode); return r ? N(r.amount) : null; }

function snapshot(o) {
  const price = N(o.supplier_price);
  const ded = N(o._sded);
  return {
    supplier_price: r2(price),
    deductions: r2(ded),
    amount: r2(price - ded),
    currency: o.s_cur || 'جنيه',
    basis: {
      s_rate: o.s_rate == null ? null : o.s_rate, qty: o.qty == null ? null : o.qty,
      s_road: o.s_road == null ? null : o.s_road, s_tip: o.s_tip == null ? null : o.s_tip,
      s_det: o.s_det == null ? null : o.s_det, s_overnight: o.s_overnight == null ? null : o.s_overnight,
      s_office: o.s_office == null ? null : o.s_office, s_custody: o.s_custody == null ? null : o.s_custody,
      s_short: o.s_short == null ? null : o.s_short, calc: o.calc || null, s_calc: o.s_calc || null,
    },
  };
}

// بيكتب القفل. idempotent: لو فيه قفل ساري مابيكتبش تاني.
function lock(opCode, user, comp) {
  // ASSIGNMENT-GATES: settlement lock needs client + owner gates recorded
  { const _ag = require('./assignmentgates'); let _row = null; try { _row = require('./db').db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode || '')); } catch (e) { _row = null; } if (_row) _ag.need(_row, 'settle'); }
  ensure();
  const code = String(opCode || '');
  const c = comp || require('./compute').computeAll();
  const o = c && c.maps && c.maps.ops ? c.maps.ops.get(code) : null;
  if (!o) throw err('النقلة غير موجودة: ' + code, 404, 'OP_NOT_FOUND');
  if (String(o.status || '') === 'ملغاة') return { ok: false, why: 'CANCELED' };
  const cur = current(code);
  if (cur) return { ok: true, duplicate: true, version: cur.version, amount: N(cur.amount), currency: cur.currency };
  const opened = openRow(code);
  const version = opened ? N(opened.version) + 1 : 1;
  const s = snapshot(o);
  const who = (user && (user.username || user.name)) || 'system';
  // 2026-12-25 (OWNER-LOCK-ZERO-AMOUNT): قفل بمبلغ صفر بيقفل حق صاحب العربية على صفر، وبعدها guardPayout
  // بيمنع أي صرف إلا باستثناء — يعني حساب اتكسر (سعر المورد مش مسجّل أو مساوي للخصومات) بيتحوّل لقفل
  // دائم على صفر من غير ما حد ياخد باله. مفيش قفل بصفر: بنسجّله في التدقيق ونرجّع سبب واضح، وبنسيب
  // الحساب مفتوح لحد ما يتظبط. مش بنرمي خطأ عشان التحميل ما يتوقفش (القفل مش بوابة تحميل).
  if (!(s.amount > 0)) {
    try { D.audit(who, 'owner_lock_skipped_zero', 'operations', code, { amount: s.amount, supplier_price: s.supplier_price, deductions: s.deductions, currency: s.currency }); } catch (e) {}
    return { ok: false, why: 'ZERO_AMOUNT', amount: s.amount, currency: s.currency, supplier_price: s.supplier_price, deductions: s.deductions };
  }
  D.db.prepare(`INSERT INTO owner_payables(operation,version,bol_no,supplier,owners,currency,supplier_price,deductions,amount,basis,status,locked_at,locked_by,created_at,created_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,'مقفول',?,?,?,?)`).run(
    code, version, o.bol_no || null, o.supplier || null,
    [o._o1, o._o2].filter(Boolean).join(',') || null, s.currency,
    s.supplier_price, s.deductions, s.amount, JSON.stringify(s.basis), now(), who, now(), who);
  try { D.audit(who, 'owner_lock', 'operations', code, { version, amount: s.amount, currency: s.currency, supplier_price: s.supplier_price, deductions: s.deductions }); } catch (e) {}
  // OWNER-RESERVE (todo-01M9W3TWZ8): الحجز اللي اتكتب عند نقطة الحجز يتحوّل «مقفول» بنفس المبلغ.
  // لو مش موجود (نقلة قديمة) بيتكتب دلوقتي — الحجز مش بوابة، فمفيش داعي نوقف القفل.
  try { const _OR = require('./ownerreserve'); if (!_OR.rowOf(code)) _OR.reserve(code, { username: who }); _OR.onLock(code, s.amount, version, { username: who }); }
  catch (e) { try { console.error('ownerreserve.onLock:', e && e.message); } catch (e2) {} }
  return { ok: true, version, amount: s.amount, currency: s.currency, supplier_price: s.supplier_price, deductions: s.deductions };
}

// حارس التعديل: بيرمي 400 لو فيه قفل ساري والحقول المطلوبة بتغيّر المبلغ
function guardChange(opCode, changedFields, u, opts) {
  const l = current(opCode);
  if (!l) return { ok: true };
  const hit = (changedFields || []).filter((f) => FIELDS.includes(f));
  // DEF-OPS-03 (٣١ ديسمبر ٢٠٢٦، قرار محمد عبر main): الكمية الفعلية بعد التفريغ مصدرها تذكرة الميزان،
  // ولو مفيش تذكرة الأوبريشن بيسجّلها بإيد بسبب مكتوب — من غير ما يتفتح حق صاحب العربية.
  // القفل بيفضل زي ما هو (المبلغ المتسجل وقت التحميل هو المرجع)، والتعديل بيتسجل في التدقيق.
  const _why = String((opts && (opts.reason || opts.override_reason)) || '').trim();
  const _onlyQty = hit.length > 0 && hit.every((f) => f === 'tons' || f === 'qty_plan');
  if (_onlyQty && _why.length >= 5) {
    try { D.audit((u && (u.username || u.name)) || 'system', 'qty_actual_manual', 'operations', String(opCode || ''), { fields: hit, reason: _why.slice(0, 300), owner_locked_amount: N(l.amount), version: l.version }); } catch (e) {}
    return { ok: true, locked: true, amount: N(l.amount), qty_manual: true };
  }
  if (!hit.length) return { ok: true, locked: true, amount: N(l.amount) };
  // 2026-12-21: warngate — off بيحافظ على السلوك القديم (يرمي)، warn بيسجل وبيعدي، block بيرمي.
  const _g = require('./warngate').gate('ownerlock', true, opCode, { fields: hit, amount: N(l.amount), currency: l.currency, version: l.version });
  if (_g.ok !== false) return { ok: true, mode: _g.mode, would_block: !!_g.would_block, locked: true, amount: N(l.amount) };
  throw err('حق صاحب العربية مقفول من التحميل بمبلغ ' + N(l.amount).toLocaleString('en-US') + ' ' + l.currency +
    ' (نسخة ' + l.version + '). التعديل محتاج إعادة فتح بسبب من مدير النظام أو مسؤول الحسابات. الحقول: ' + hit.join('، '),
    400, 'OWNER_LOCKED');
}

function reopen(opCode, u, reason) {
  ensure();
  const code = String(opCode || '');
  const l = current(code);
  if (!l) throw err('لا يوجد قفل ساري على النقلة ' + code, 400, 'NO_LOCK');
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { boss = false; }
  if (!boss) throw err('إعادة فتح قفل صاحب العربية لمدير النظام أو مسؤول الحسابات', 403, 'FORBIDDEN');
  const why = String(reason || '').trim();
  if (why.length < 5) throw err('اكتب سبب إعادة الفتح (٥ حروف على الأقل)', 400, 'REASON');
  const who = (u && (u.username || u.name)) || 'system';
  D.db.prepare("UPDATE owner_payables SET status='مفتوح', reopened_at=?, reopened_by=?, reopen_reason=? WHERE id=?").run(now(), who, why.slice(0, 300), l.id);
  try { D.audit(who, 'owner_lock_reopen', 'operations', code, { version: l.version, amount: N(l.amount), reason: why.slice(0, 300) }); } catch (e) {}
  return { ok: true, version: l.version, reopened: true };
}

// حارس الصرف: مفيش فلوس تطلع لصاحب العربية (أو للمورد على النقلة) قبل ما حقه يتقفل،
// سعر المورد المسجّل على النقلة (المصدر اللي القفل بيتبني منه). مش معروف = false (مفيش صرف).
function priceKnown(code) {
  try {
    const c = require('./compute').computeAll();
    const o = c && c.maps && c.maps.ops ? c.maps.ops.get(String(code)) : null;
    return !!o && N(o.supplier_price) > 0;
  } catch (e) { return false; }
}

// ومفيش صرف أكبر من المقفول. alreadyPaid = اللي اتصرف قبله على نفس النقلة.
function guardPayout(opCode, amount, u, input, alreadyPaid) {
  ensure();
  const code = String(opCode || '').trim();
  const amt = N(amount);
  if (!code) return { ok: true, why: 'NO_OPERATION' };      // دفعة على أمر شغل من غير نقلة — مش نطاق القفل
  if (!(amt > 0)) return { ok: true, why: 'NO_AMOUNT' };
  const why = String((input && input.owner_payout_override) || '').trim();
  let boss = false; try { boss = require('./scope').moneyBoss(u); } catch (e) { boss = false; }
  const who = (u && (u.username || u.name)) || 'system';
  const l = current(code);
  // 2026-12-25 (OWNER-LOCK-ZERO-AMOUNT): مفيش صف قفل + سعر المورد مش مسجّل (أو صفر) = المبلغ المستحق
  // غير معروف. في الحالة دي مفيش صرف ومفيش استثناء — مش «دفعة مقدمة»، ده حساب اتكسر. البوابة بتقفل
  // على الفشل بدل ما تسمح بصرف رقم مش معروف. (القفل نفسه مش بوابة تحميل — التحميل ما بيتوقفش.)
  const zeroLock = !!l && !(N(l.amount) > 0);   // قفل مكتوب بصفر = مستحق غير معروف حتى لو السعر اتسجل بعدين
  if (zeroLock || (!l && !priceKnown(code))) {
    try { D.audit(who, 'owner_payout_blocked_no_price', 'operations', code, { amount: amt, locked: l ? N(l.amount) : null, zero_lock: zeroLock, reason_kind: 'NO_SUPPLIER_PRICE' }); } catch (e) {}
    const e2 = err('لا يوجد قفل مستحق على النقلة ' + code + ' — ' + (zeroLock ? 'القفل مكتوب بصفر' : 'سعر المورد مش مسجّل') +
      '، يعني مستحق صاحب العربية غير معروف ومفيش دفع قبل ما الحساب يتظبط. سجّل سعر المورد على النقلة (ولو القفل اتكتب بصفر قبل كده، يتعاد فتحه بسبب ويتقفل تاني) وبعدها الصرف يعدي.', 400, 'NO_SUPPLIER_PRICE');
    e2.info = { ok: false, why: 'NO_SUPPLIER_PRICE', message: e2.message, zero_lock: zeroLock };
    throw e2;
  }
  if (!l) {
    if (boss && why.length >= 5) {
      try { D.audit(who, 'owner_payout_override', 'operations', code, { reason_kind: 'NO_LOCK', amount: amt, reason: why.slice(0, 300) }); } catch (e) {}
      return { ok: true, override: true, why: 'NO_LOCK', amount: amt };
    }
    throw err('لا يوجد قفل مستحق لصاحب الشاحنة على النقلة ' + code + ' — مفيش صرف قبل ما حقه يتقفل عند التحميل. ' +
      (boss ? 'الاستثناء بسبب مكتوب (٥ حروف) في (owner_payout_override) وبيتسجل.' : 'راجع مسؤول الحسابات.'),
      400, 'OWNER_NOT_LOCKED');
  }
  const locked = N(l.amount);
  const prev = N(alreadyPaid);
  const total = r2(prev + amt);
  if (total <= locked + 0.5) return { ok: true, locked: true, amount: locked, paid: total, remaining: r2(locked - total) };
  if (boss && why.length >= 5) {
    try { D.audit(who, 'owner_payout_override', 'operations', code, { reason_kind: 'EXCEEDS', locked, requested: amt, already_paid: prev, total, reason: why.slice(0, 300) }); } catch (e) {}
    return { ok: true, override: true, why: 'EXCEEDS', locked, amount: amt, paid: total };
  }
  throw err('الصرف أكبر من حق صاحب العربية المقفول على ' + code + ': المقفول ' + locked.toLocaleString('en-US') + ' ' + l.currency +
    '، اتصرف قبله ' + prev.toLocaleString('en-US') + '، والمطلوب ' + amt.toLocaleString('en-US') + '. ' +
    (boss ? 'الاستثناء بسبب مكتوب (٥ حروف) في (owner_payout_override).' : 'راجع مسؤول الحسابات.'),
    400, 'OWNER_PAYOUT_EXCEEDS');
}

// اللي بيتعرض لصاحب العربية: المقفول لو موجود، وإلا المحسوب
function payableOf(opCode, computed) {
  const l = current(opCode);
  if (l) return { amount: N(l.amount), currency: l.currency, locked: true, version: l.version, locked_at: l.locked_at };
  return { amount: computed == null ? null : r2(computed), currency: null, locked: false, version: null, locked_at: null };
}

module.exports = { ensure, lock, current, openRow, isLocked, amountOf, guardChange, guardPayout, reopen, payableOf, snapshot, FIELDS };
