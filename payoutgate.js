'use strict';
// ============================================================================
// payoutgate.js — بوابة صرف مستحقات المورد (UJ-PAY-03-3)
// القاعدة: مفيش صرف للمورد قبل ما يتحصّل من العميل ما يغطي المصروف نفسه.
// (الموجود قبل كده في server.js كان بيمنع بس لما التحصيل = صفر — يعني تحصيل ١٠٠ جنيه كان يفتح صرف ٥٠ ألف.)
// نفس شكل paygate.js: الوضع من الإعداد payout_gate_mode = block (افتراضي) | warn | off،
// والاستثناء لمسؤول مالي بسبب مكتوب، وبيتسجل في audit باسمه وسببه.
// المصدر: قيود «تحصيل من عميل» المعتمدة على النقلة + نصيب النقلة من دفعات أمر الشغل (نفس حساب paygate).
// ============================================================================
let _x = null, _injected = false;
function setDb(x) { _x = x; _injected = true; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, getSettings: d.getSettings, setSetting: d.setSetting, noTest: d.noTest };
  return _x;
}
const MODES = ['block', 'warn', 'off'];
const DEF_MODE = 'block';
const KEY = 'payout_gate_mode';
const N = (v) => (Number.isFinite(+v) ? +v : 0);
const R2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;

function mode() {
  const N = require('./warngate').norm;   // 2026-12-22: boolean مش نص
  let v = '';
  try { v = N((DB().getSettings() || {})[KEY]); } catch (e) { v = ''; }
  if (MODES.includes(v)) { require('./setaudit').noteSet(KEY); return v; }
  require('./setaudit').noteFallback(KEY, DEF_MODE);
  return DEF_MODE;
}

// المتحصل المعتمد على النقلة (بنفس عملة النقلة)
// 2026-12-21 (بند phantom-columns): كان بيقرا c_amt وclient_price من operations — مش أعمدة → الاستعلام بيرمي
// → collectedFor بترجع أصفار وpayoutOf بترجع null → بوابة الصرف كانت بتفتح على أي مبلغ.
// المصدر الواحد: صف compute (فيه client_price وsupplier_price وsinv المحسوبة).
function opOf(opCode) {
  if (!_injected) {
    try {
      const c = require('./compute').computeAll();
      const o = c && c.maps && c.maps.ops ? c.maps.ops.get(String(opCode || '')) : null;
      if (o) return o;
    } catch (e) { /* نكمل بالاستعلام المباشر */ }
  }
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  try { return DB().db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode || '')) || null; } catch (e) { require('./gatefail').throwGate('payoutgate.opOf', e, { op: String(opCode || '') }); }   // كان return null: النقلة مش مقروءة = البوابة تعدي
}
function collectedFor(opCode) {
  const x = DB();
  const op = opOf(opCode);
  if (!op) return { own: 0, share: 0, collected: 0, cur: '' };
  const cur = String(op.c_cur || 'جنيه');
  let rows = [];
  try {
    rows = x.db.prepare("SELECT operation, offer, net, currency FROM ledger WHERE type='تحصيل من عميل' AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'')='معتمد' AND (operation=? OR (offer=? AND COALESCE(operation,'')=''))" + x.noTest('ledger')).all(opCode, op.offer || '');
  } catch (e) { require('./gatefail').throwGate('payoutgate.collectedFor', e, { op: String(opCode || '') }); }   // كان rows = []: مفيش صرف = مفيش منع
  let own = 0, offerLevel = 0;
  for (const r of rows) {
    if (String(r.currency || 'جنيه') !== cur) continue;
    if (String(r.operation || '') === opCode) own += N(r.net);
    else if (!r.operation && op.offer && String(r.offer || '') === op.offer) offerLevel += N(r.net);
  }
  let share = 0;
  if (offerLevel > 0 && op.offer) {
    let trips = [];
    try {
      const c = _injected ? null : require('./compute').computeAll();
      if (c && c.R && Array.isArray(c.R.operations)) trips = c.R.operations.filter((o) => o.offer === op.offer && !require('./statuskeys').isCanceled(o.status));
      else trips = x.db.prepare("SELECT * FROM operations WHERE offer=? AND COALESCE(status,'')<>'ملغاة'" + x.noTest('operations', 'operations')).all(op.offer);
    } catch (e) { require('./gatefail').throwGate('payoutgate.trips', e, { offer: String(op.offer || '') }); }   // كان trips = []: نصيب النقلة يتحسب على إجمالي صفر
    const total = trips.reduce((a, t) => a + (N(t.client_price) || N(t.agreed_price) || N(t.qty_plan) * N(t.c_rate)), 0);
    const mine = N(op.client_price) || N(op.agreed_price) || N(op.qty_plan) * N(op.c_rate);
    if (total > 0 && mine > 0) share = offerLevel * mine / total;
  }
  return { own: R2(own), share: R2(share), collected: R2(own + share), cur };
}

// المبلغ المطلوب صرفه = مستحق المورد على النقلة (نفس اللي بيتسوّى)
function payoutOf(opCode) {
  const o = opOf(opCode);   // 2026-12-21: sinv/s_payable/supplier_price محسوبة في compute — مش أعمدة على operations
  if (!o) return null;
  const amount = N(o.sinv) || N(o.s_payable) || N(o.supplier_price);
  return { amount: R2(amount), cur: String(o.s_cur || 'جنيه'), status: String(o.status || '') };
}

function check(opCode) {
  const m = mode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  const p = payoutOf(opCode);
  // UJ-PAYOUT-FAILCLOSED (قرار محمد 2026-12-22): الحارس يفضل مقفول عند العطل.
  // قبل كده كان بيرجع ok:true على NO_OP و NO_AMOUNT و CANCELED — يعني أي عطل في القراءة بيفتح الصرف.
  if (!p) return { ok: false, why: 'NO_OP', mode: m, payout: 0, collected: 0, missing: 0, cur: '' };
  if (require('./statuskeys').isCanceled(p.status)) return { ok: false, why: 'CANCELED', mode: m, payout: 0, collected: 0, missing: 0, cur: p.cur };
  if (!(p.amount > 0)) return { ok: false, why: 'NO_AMOUNT', mode: m, payout: 0, collected: 0, missing: 0, cur: p.cur };
  const c = collectedFor(opCode);
  const missing = R2(Math.max(0, p.amount - c.collected));
  return { ok: missing <= 0.009, mode: m, cur: p.cur, payout: p.amount, collected: c.collected, missing, own: c.own, offer_share: c.share };
}

// الحارس اللي بيتنادى من مسار التسوية. بيرجّع {ok:false, message} والمتصل يرمي bad(message)
function enforce(opCode, u, input) {
  const r = check(opCode);
  if (r.ok) return r;
  const who = (u && (u.username || u.name)) || 'system';
  const why = String((input && (input.payout_override || input.override_reason)) || '').trim().slice(0, 300);
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { boss = false; }
  if (boss && why.length >= 5) {
    try { require('./db').audit(who, 'payout_gate_override', 'operations', opCode, { payout: r.payout, collected: r.collected, missing: r.missing, cur: r.cur, reason: why }); } catch (e) { }
    return Object.assign({}, r, { ok: true, override: true });
  }
  if (r.mode === 'warn') {
    try { require('./db').audit(who, 'payout_gate_warn', 'operations', opCode, { payout: r.payout, collected: r.collected, missing: r.missing, cur: r.cur, role: (u && u.role) || null }); } catch (e) { }
    return Object.assign({}, r, { ok: true, warn: true });
  }
  const fmt = (v) => Number(v || 0).toLocaleString('en-US');
  if (r.why === 'NO_OP') return Object.assign({}, r, { ok: false, message: 'بوابة الصرف مقفولة: مش قادر أقرا النقلة ' + opCode + '. اتأكد من البيانات أو خُد استثناء بسبب من مسؤول مالي.' });
  if (r.why === 'CANCELED') return Object.assign({}, r, { ok: false, message: 'بوابة الصرف مقفولة: النقلة ' + opCode + ' ملغاة.' });
  if (r.why === 'NO_AMOUNT') return Object.assign({}, r, { ok: false, message: 'بوابة الصرف مقفولة: مفيش مستحق مورد محسوب على النقلة ' + opCode + ' — مفيش مبلغ يتصرف.' });
  return Object.assign({}, r, {
    ok: false,
    message: 'صرف المورد ممنوع قبل التحصيل: المصروف ' + fmt(r.payout) + ' ' + r.cur + '، والمحصّل المعتمد على النقلة ' + fmt(r.collected) + ' ' + r.cur +
      ' — ناقص ' + fmt(r.missing) + ' ' + r.cur + '. سجّل التحصيل من شاشة الحسابات، أو خُد استثناء بسبب مكتوب من مسؤول مالي (بيتسجل باسمه).'
  });
}

function saveMode(body, u) {
  // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:٠٨ص): وضع بوابة الصرف تحت paygateauth.canChange — حتى لو مفيش راوت بينادي الدالة دلوقتي.
  { const _s0 = DB().getSettings() || {};
    if (!require('./paygateauth').canChangeFor(u, _s0)) {
      try { require('./db').audit((u && u.username) || 'system', 'pay_gate_mode_denied', 'settings', KEY, { role: (u && u.role) || null, user_id: Number(u && u.id) || null }); } catch (e) { }
      const e3 = new Error('وضع بوابة الصرف لمحمد أو المصرّح له بس (pay_gate_mode_authorized)'); e3.status = 403; throw e3;
    } }
  const v = String((body && body.mode) || '').trim().toLowerCase();
  if (!MODES.includes(v)) throw new Error('الوضع لازم يكون block أو warn أو off');
  const s = DB().getSettings() || {};
  const next = Object.assign({}, s[KEY] && typeof s[KEY] === 'object' ? s[KEY] : {}, {});
  DB().setSetting(KEY, v);
  try { require('./db').audit((u && u.username) || 'system', 'payout_gate_mode', 'settings', KEY, { from: s[KEY] || null, to: v }); } catch (e) { }
  return { ok: true, mode: v };
}

function status() {
  const x = DB();
  const since = new Date(Date.now() - 7 * 24 * 3600e3).toISOString();
  const n = (sql, args) => { try { const r = x.db.prepare(sql).get(...(args || [])); return Number(r && r.n) || 0; } catch (e) { return 0; } };
  return {
    mode: mode(),
    overrides_7d: n("SELECT count(*) n FROM audit WHERE action='payout_gate_override' AND at >= ?", [since]),
    warns_7d: n("SELECT count(*) n FROM audit WHERE action='payout_gate_warn' AND at >= ?", [since])
  };
}

module.exports = { setDb, mode, collectedFor, payoutOf, check, enforce, saveMode, status, MODES, DEF_MODE };
