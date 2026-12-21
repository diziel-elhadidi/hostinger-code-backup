'use strict';
// بوابة الدفع قبل «تم التحميل» (بند ٢ — مسار الفلوس، قرار محمد ٢٠٢٦-١٢-١٧):
// مفيش تحميل بضاعة قبل ما يتحقق مستحق مرحلة الوصول (العربون + عند الوصول) من التحصيل المعتمد.
// النسب من paysched.js (المصدر الوحيد — مفيش رقم مكتوب هنا).
// المتحصل = قيود «تحصيل من عميل» المعتمدة على النقلة نفسها + نصيب النقلة من دفعات أمر الشغل،
// وبتتوزع بنسبة قيمة النقلة من إجمالي قيمة نقلات الأمر (عشان العربون اللي بيتدفع على الأمر كله يتحسب).
// الوضع من الإعداد load_pay_gate_mode: warn (يسجل بس) / block (يمنع) / off. الافتراضي warn.
// الاستثناء: مسؤول مالي (scope.moneyBoss) + سبب مكتوب ٥ حروف على الأقل، وبيتسجل في audit باسمه.
const D = require('./db');
const K = require('./compute');
const PS = require('./paysched');

const MODES = ['warn', 'block', 'off'];
const DEF_MODE = 'warn';
const KEY = 'load_pay_gate_mode';
const MOVE_KEY = 'move_pay_gate_mode';   // UJ-DEP-26: بوابة الديبوزيت قبل التحرك (مرحلة ٥)
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : 0);

function mode() {
  let v = '';
  try { v = String((D.getSettings() || {})[KEY] || '').trim().toLowerCase(); } catch (e) { v = ''; }
  if (!MODES.includes(v)) v = String(process.env.LOAD_PAY_GATE_MODE || '').trim().toLowerCase();
  return MODES.includes(v) ? v : DEF_MODE;
}

// UJ-DEP-26 (2026-12-20): بوابة الديبوزيت قبل **التحرك للتحميل** (مرحلة ٥) — مفيش تحرك قبل العربون.
// بتمنع التحرك وبس: صفر خصم وصفر حركة فلوس تلقائية — نفس فلسفة بوابة التحميل، ونفس جدول السداد.
function moveMode() {
  let v = '';
  try { v = String((D.getSettings() || {})[MOVE_KEY] || '').trim().toLowerCase(); } catch (e) { v = ''; }
  if (!MODES.includes(v)) v = String(process.env.MOVE_PAY_GATE_MODE || '').trim().toLowerCase();
  return MODES.includes(v) ? v : DEF_MODE;
}

// المتحصل المعتمد على النقلة (بعملة حساب العميل على النقلة)
function paidFor(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return { own: 0, offer_level: 0, share: 0, collected: 0 };
  const cur = K.curOf(o.c_cur);
  let rows = [];
  try {
    rows = D.db.prepare(
      "SELECT operation, offer, net, currency FROM ledger" +
      " WHERE type='تحصيل من عميل' AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'')='معتمد'" +
      " AND (operation=? OR (offer=? AND COALESCE(operation,'')=''))"
    ).all(opCode, o.offer || '');
  } catch (e) { rows = []; }
  let own = 0, offerLevel = 0;
  for (const r of rows) {
    if (K.curOf(r.currency) !== cur) continue;
    if (String(r.operation || '') === opCode) own += num(r.net);
    else if (!r.operation && o.offer && String(r.offer || '') === o.offer) offerLevel += num(r.net);
  }
  let share = 0;
  if (offerLevel > 0) {
    const trips = (comp.R.operations || []).filter((x) => x.offer === o.offer && x.status !== 'ملغاة' && K.curOf(x.c_cur) === cur);
    const totalVal = trips.reduce((a, x) => a + num(x.client_price), 0);
    const mine = num(o.client_price);
    if (totalVal > 0 && mine > 0) share = offerLevel * mine / totalVal;
  }
  return { own: r2(own), offer_level: r2(offerLevel), share: r2(share), collected: r2(own + share) };
}

// المستحق عند التحميل = (عربون + عند الوصول) × سعر النقلة للعميل قبل الضريبة
function required(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return 0;
  const p = PS.pcts();
  return r2(num(o.client_price) * (p[0] + p[1]) / 100);
}

// المستحق قبل التحرك = العربون فقط (أول نسبة في جدول السداد) × سعر النقلة للعميل قبل الضريبة
function requiredDeposit(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return 0;
  return r2(num(o.client_price) * PS.pcts()[0] / 100);
}

// فحص بوابة التحرك — قراءة بس، مفيش كتابة
function checkMove(opCode, comp) {
  const o = comp.maps.ops.get(opCode);
  const m = moveMode();
  if (!o) return { ok: true, why: 'NO_OP', mode: m };
  if (String(o.status || '') === 'ملغاة') return { ok: true, why: 'CANCELED', mode: m };
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  const base = num(o.client_price);
  if (!(base > 0)) return { ok: true, why: 'NO_PRICE', mode: m, required: 0, collected: 0, missing: 0, cur: K.curOf(o.c_cur) };
  const paid = paidFor(comp, opCode);
  const req = requiredDeposit(comp, opCode);
  const missing = r2(Math.max(0, req - paid.collected));
  return { ok: missing <= 0.009, mode: m, cur: K.curOf(o.c_cur), required: req, collected: paid.collected, missing, own: paid.own, offer_share: paid.share, base, deposit_pct: PS.pcts()[0] };
}

// الحارس اللي بيتنادى من مسارات تسجيل المرحلة (٥). بيرمي 400 في وضع block — ومبيخصمش ومبيدفعش حاجة.
function guardMove(opCode, u, input, comp) {
  const m = moveMode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  if (!comp) { try { comp = K.computeAll(); } catch (e) { return { ok: true, why: 'COMPUTE_FAILED', mode: m, error: e && e.message }; } }
  const r = checkMove(opCode, comp);
  if (r.ok) return r;
  const who = (u && (u.name || u.username)) || 'system';
  const why = String((input && (input.pay_gate_override || input.move_override)) || '').trim().slice(0, 300);
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { boss = false; }
  if (boss && why.length >= 5) {
    try { D.audit(who, 'move_pay_gate_override', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, reason: why, deposit_pct: r.deposit_pct }); } catch (e) {}
    return Object.assign({ override: true }, r);
  }
  if (m === 'warn') {
    try { D.audit(who, 'move_pay_gate_warn', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, role: (u && u.role) || null, deposit_pct: r.deposit_pct }); } catch (e) {}
    return Object.assign({ warn: true }, r);
  }
  const e = new Error('مفيش تحرك قبل الديبوزيت: العربون (' + r.deposit_pct + '%) = ' +
    r.required.toLocaleString('en-US') + ' ' + r.cur + '، والمتحصل المعتمد على النقلة ' + r.collected.toLocaleString('en-US') +
    ' ' + r.cur + ' — ناقص ' + r.missing.toLocaleString('en-US') + ' ' + r.cur + '. ' +
    'سجّل التحصيل من شاشة الحسابات، أو استثناء بسبب مكتوب من مسؤول مالي.');
  e.status = 400; e.code = 'MOVE_PAY_GATE';
  throw e;
}

// فحص من غير أي كتابة. why موجود = الحالة مش قابلة للحساب (مش خطأ في النقلة)
function check(opCode, comp) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return { ok: true, why: 'NO_OP', mode: mode() };
  if (String(o.status || '') === 'ملغاة') return { ok: true, why: 'CANCELED', mode: mode() };
  const base = num(o.client_price);
  const m = mode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  if (!(base > 0)) return { ok: true, why: 'NO_PRICE', mode: m, required: 0, collected: 0, missing: 0, cur: K.curOf(o.c_cur) };
  const paid = paidFor(comp, opCode);
  const req = required(comp, opCode);
  const missing = r2(Math.max(0, req - paid.collected));
  return {
    ok: missing <= 0.009, mode: m, cur: K.curOf(o.c_cur),
    required: req, collected: paid.collected, missing,
    own: paid.own, offer_share: paid.share, base,
    pcts: PS.pcts(),
  };
}

// الحارس اللي بيتنادى من مسارات الكتابة. بيرمي خطأ 400 في وضع block.
function guard(opCode, u, input, comp) {
  const m = mode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  if (!comp) { try { comp = K.computeAll(); } catch (e) { return { ok: true, why: 'COMPUTE_FAILED', mode: m, error: e && e.message }; } }
  const r = check(opCode, comp);
  if (r.ok) {
    if (r.why === 'NO_PRICE' && m === 'block') return r;   // من غير سعر مفيش مبلغ نحاسبه — بنسجل ومش بنمنع
    return r;
  }
  const who = (u && (u.name || u.username)) || 'system';
  const why = String((input && (input.pay_gate_override || input.load_override)) || '').trim().slice(0, 300);
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { boss = false; }
  if (boss && why.length >= 5) {
    try { D.audit(who, 'load_pay_gate_override', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, reason: why, pcts: r.pcts }); } catch (e) {}
    return Object.assign({ override: true }, r);
  }
  if (m === 'warn') {
    try { D.audit(who, 'load_pay_gate_warn', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, role: (u && u.role) || null, pcts: r.pcts }); } catch (e) {}
    return Object.assign({ warn: true }, r);
  }
  const msg = 'مفيش تحميل قبل الدفع: مستحق مرحلة الوصول (' + r.pcts[0] + '% + ' + r.pcts[1] + '%) = ' +
    r.required.toLocaleString('en-US') + ' ' + r.cur + '، والمتحصل المعتمد على النقلة ' + r.collected.toLocaleString('en-US') +
    ' ' + r.cur + ' — ناقص ' + r.missing.toLocaleString('en-US') + ' ' + r.cur + '. ' +
    'سجّل التحصيل من شاشة الحسابات، أو استثناء بسبب مكتوب من مسؤول مالي.';
  const e = new Error(msg);
  e.status = 400; e.code = 'PAY_GATE';
  throw e;
}

// ---- بوابة التحرك من غير ديبوزيت (UJ-DEP-26) ----
// المطلوب قبل التحرك هو نصيب العربون وحده من جدول السداد (paysched[0])، مش نصيب الوصول كمان.
// نفس الوضع والاستثناء بتاع بوابة التحميل: warn بيسجل، block بيمنع، off بيسيبها.
function requiredMove(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return 0;
  const p = PS.pcts();
  return r2(num(o.client_price) * p[0] / 100);
}

function checkMove(opCode, comp) {
  try { comp = comp || K.computeAll(); } catch (e) { return { ok: true, why: 'COMPUTE_FAILED', mode: mode() }; }
  const o = comp.maps.ops.get(opCode);
  if (!o) return { ok: true, why: 'NO_OP', mode: mode() };
  if (String(o.status || '') === 'ملغاة') return { ok: true, why: 'CANCELED', mode: mode() };
  const m = mode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  const base = num(o.client_price);
  if (!(base > 0)) return { ok: true, why: 'NO_PRICE', mode: m, required: 0, collected: 0, missing: 0, cur: K.curOf(o.c_cur), pct: PS.pcts()[0] };
  const paid = paidFor(comp, opCode);
  const req = requiredMove(comp, opCode);
  const missing = r2(Math.max(0, req - paid.collected));
  return {
    ok: missing <= 0.009, mode: m, cur: K.curOf(o.c_cur), pct: PS.pcts()[0],
    required: req, collected: paid.collected, missing, base,
  };
}

// حارس مرحلة «تحرك للحميل» (٥): بيرمي 400 في وضع block، وبيسجل في warn.
function guardMove(opCode, u, input, comp) {
  const r = checkMove(opCode, comp);
  const m = r.mode || mode();
  if (r.ok || m === 'off') return r;
  if (r.why === 'NO_PRICE') return r;   // من غير سعر مفيش مبلغ نحاسبه — بنسجل ومش بنمنع
  const who = (u && (u.name || u.username)) || 'system';
  const why = String((input && (input.pay_gate_override || input.move_override)) || '').trim().slice(0, 300);
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { boss = false; }
  if (boss && why.length >= 5) {
    try { D.audit(who, 'move_pay_gate_override', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, reason: why }); } catch (e) { }
    return Object.assign({ override: true }, r);
  }
  if (m === 'warn') {
    try { D.audit(who, 'move_pay_gate_warn', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, role: (u && u.role) || null }); } catch (e) { }
    return Object.assign({ warn: true }, r);
  }
  const e = new Error('مفيش تحرك للتحميل قبل ديبوزيت الحجز: ' + (r.pct || 0) + '% = ' + (r.required || 0).toLocaleString('en-US') + ' ' + r.cur +
    '، والمتحصل المعتمد على النقلة ' + (r.collected || 0).toLocaleString('en-US') + ' ' + r.cur +
    ' — ناقص ' + (r.missing || 0).toLocaleString('en-US') + ' ' + r.cur + '. سجّل التحصيل، أو استثناء بسبب مكتوب من مسؤول مالي.');
  e.status = 400; e.code = 'MOVE_PAY_GATE';
  throw e;
}

// حالة البوابة للأسبوع التجريبي: الوضع + عدّاد التحذيرات والاستثناءات + آخر الصفوف
function status() {
  const since = new Date(Date.now() - 7 * 24 * 3600e3).toISOString();
  const n = (sql, args) => { try { const r = D.db.prepare(sql).get.apply(D.db.prepare(sql), args || []); return Number(r && r.n) || 0; } catch (e) { return 0; } };
  const rows = (sql, args) => { try { const st = D.db.prepare(sql); return st.all.apply(st, args || []); } catch (e) { return []; } };
  return {
    mode: mode(),
    move_mode: moveMode(),
    pcts: PS.pcts(),
    threshold_pct: PS.pcts()[0] + PS.pcts()[1],
    warns_7d: n("SELECT COUNT(*) n FROM audit WHERE action='load_pay_gate_warn' AND at>=?", [since]),
    move_warns_7d: n("SELECT COUNT(*) n FROM audit WHERE action='move_pay_gate_warn' AND at>=?", [since]),
    move_overrides_7d: n("SELECT COUNT(*) n FROM audit WHERE action='move_pay_gate_override' AND at>=?", [since]),
    overrides_7d: n("SELECT COUNT(*) n FROM audit WHERE action='load_pay_gate_override' AND at>=?", [since]),
    last: rows("SELECT at, \"user\", action, code, detail FROM audit WHERE action IN ('load_pay_gate_warn','load_pay_gate_override') ORDER BY id DESC LIMIT 15", []),
  };
}

async function route({ res, p, method, u, send, forbid, nf }) {
  if (!p || p[0] !== 'pay-gate') return false;
  const FIN = ['admin', 'executive', 'accountant', 'fin_mgr'];
  if (method === 'GET' && p[1] === 'status') {
    if (!u || !FIN.includes(u.role)) throw forbid('حالة بوابة الدفع للمالية والإدارة بس');
    return send(res, 200, status()), true;
  }
  if (method === 'GET' && p[1] === 'move-check' && p[2]) {
    if (!u || !FIN.includes(u.role)) throw forbid('فحص بوابة التحرك للمالية والإدارة بس');
    return send(res, 200, checkMove(decodeURIComponent(p[2]), K.computeAll())), true;
  }
  if (method === 'GET' && p[1] === 'check' && p[2]) {
    if (!u || !FIN.includes(u.role)) throw forbid('فحص بوابة الدفع للمالية والإدارة بس');
    return send(res, 200, check(decodeURIComponent(p[2]), K.computeAll())), true;
  }
  throw nf();
}

module.exports = { mode, moveMode, check, checkMove, guard, guardMove, paidFor, required, requiredMove, requiredDeposit, status, route, MODES, KEY, MOVE_KEY, DEF_MODE };
