'use strict';
// موافقة مدير الحساب على سعر العميل قبل بث الطلب للملاك (قرار محمد 2026-12-16).
// الموافقة بتتخزن على قيمة السعر نفسها — لو السعر اتغير، الموافقة مابقتش سارية ولوحدها بتطلب موافقة تانية.
const D = require('./db');
const K = require('./compute');

const ROLES = ['acc_mgr', 'admin'];   // CLIENT-PRICE-APPROVAL-NO-UI (٢٩ ديسمبر ٢٠٢٦، قرار محمد): مدير النظام مع مدير الحسابات
// قرار محمد 154299132 (2026-12-16): مدير الحسابات لو موجود، وإلا المالك هو الافتراضي.
// «المالك» مش تعريف جديد: هو نفس تعريف النظام في server.js:272 وbackupx.isOwner — أدمن معلَّم في owner_accounts (أو DIZIEL_SUPERADMIN)، وفشل مقفول.
const activeAccMgrs = () => { try { return D.db.prepare("SELECT count(*) n FROM users WHERE lower(trim(role))='acc_mgr' AND active=1").get().n || 0; } catch (e) { return 0; } };
const isOwnerApprover = (u) => { try { return require('./backupx').isOwner(u) === true; } catch (e) { return false; } };
// acc_mgr بيتطبع لـaccountant في view — فبنفحص الدور المسجّل (role_full) كمان
// 2026-12-17 (قرار محمد): الشريك بيدخل لوحده بمفتاح approve_price الصريح — منحة من المالك، مش مستوى «إدارة».
const isPartnerApprover = (u) => { try { const r = require('./roles').view(u); const base = String(r.role || ''); return base === 'partner_owner' && require('./partnergrants').approves(u, 'approve_price'); } catch (e) { return false; } };
const canApprove = (u) => { if (!u) return false; if (isPartnerApprover(u)) return true; const r = require('./roles').view(u); const full = String(r.role_full || r.role || ''), base = String(r.role || ''); if (ROLES.includes(full) || ROLES.includes(base)) return true; if (activeAccMgrs() > 0) return false; return isOwnerApprover(u); };

function ensure() {
  D.db.exec('CREATE TABLE IF NOT EXISTS offer_price_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, price REAL, unit_price REAL, by TEXT, at TEXT, note TEXT, revoked_at TEXT, revoked_by TEXT)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_opa_offer ON offer_price_approvals(offer, id)');
  // 2026-12-25 (قرار محمد ٦:٤٥ م — الاختيار أ): اعتماد السعر يتسجل على **عرض المورد**
  // (supplier_quotes.client_price) لحظة ما مدير الحساب يعتمد، والعرض يورّثه لما العميل يختار.
  D.db.exec('CREATE TABLE IF NOT EXISTS quote_price_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, quote TEXT NOT NULL, price REAL, by TEXT, at TEXT, note TEXT, revoked_at TEXT, revoked_by TEXT)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_qpa_quote ON quote_price_approvals(quote, id)');
}
function num(v) { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; }
function valueOf(f) { return { price: num(f && f.price), unit_price: num(f && f.unit_price) }; }
function stateOf(f) {
  const empty = { approved: false, price: null, unit_price: null, by: null, at: null, note: null, reason: 'no_approval' };
  if (!f || !f.code) return empty;
  let row = null;
  try { ensure(); row = D.db.prepare("SELECT * FROM offer_price_approvals WHERE offer=? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1").get(String(f.code)); } catch (e) { return empty; }
  if (!row) return empty;
  const cur = valueOf(f), ap = { price: num(row.price), unit_price: num(row.unit_price) };
  const same = cur.price === ap.price && cur.unit_price === ap.unit_price;
  return { approved: same, price: ap.price, unit_price: ap.unit_price, by: row.by || null, at: row.at || null, note: row.note || null, current: cur, reason: same ? null : 'price_changed' };
}
function approve(offerCode, u, note) {
  ensure();
  const f = D.db.prepare('SELECT code, price, unit_price, client FROM offers WHERE code=?').get(String(offerCode || ''));
  if (!f) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
  { const _full = D.db.prepare('SELECT tons, weight_kg, price, unit_price FROM offers WHERE code=?').get(String(f.code)) || {};
    const _bad = require('./orderflow').checkPriceConsistency({ price: _full.price, unit_price: _full.unit_price, tons: _full.tons, weight_kg: _full.weight_kg });
    if (_bad) { const e = new Error('مش هينفع أعتمد: ' + _bad.message); e.status = 400; e.code = _bad.code; throw e; } }
  const v = valueOf(f);
  if (v.price == null && v.unit_price == null) { const e = new Error('الطلب مفيهوش سعر يتوافق عليه — اكتب سعر الوحدة الأول'); e.status = 400; throw e; }
  const at = D.now();
  D.db.prepare('INSERT INTO offer_price_approvals(offer, price, unit_price, by, at, note) VALUES(?,?,?,?,?,?)').run(String(f.code), v.price, v.unit_price, (u && (u.username || u.name)) || 'system', at, String(note || '').trim().slice(0, 300) || null);
  try { require('./conflicts').noteIfConflict(u, f.client, 'priceapprove.approve'); } catch (e) {}
  try { D.audit((u && u.username) || 'system', 'offer_price_approve', 'offers', String(f.code), { price: v.price, unit_price: v.unit_price, note: note || null }); } catch (e) {}
  D.bump();
  return stateOf(f);
}

// بوابة النشر: بترمي 400 برسالة مفهومة لو الموافقة مش سارية
// العرض اللي لسه مالوش سعر: السعر المتفق عليه = سعر العميل في عرض المورد المقبول (اللي اختاره العميل).
// الاعتماد في الحالة دي مربوط بسعر **مخزّن** على عرض المورد (الاختيار أ)، مش بقيمة جايه من بره.
function priceOfRow(f) {
  const row = f || {};
  if (row.price != null && row.price !== '') return row;
  try {
    const q = D.db.prepare("SELECT client_price FROM supplier_quotes WHERE offer=? AND accepted_via='العميل' AND client_price IS NOT NULL ORDER BY id DESC LIMIT 1").get(String(row.code || ''));
    if (q && q.client_price != null) return Object.assign({}, row, { price: q.client_price });
  } catch (e) { /* مفيش عرض مورد = نسيبها زي ما هي */ }
  return row;
}
function requireApproved(f, bad) {
  const st = stateOf(priceOfRow(f));
  if (st.approved) return st;
  // 2026-12-21: warngate — off = نفس السلوك القديم بالحرف.
  const _g = require('./warngate').gate('priceapprove', true, (f && f.code) || '', { reason: st.reason || '' });
  if (_g.ok !== false) return Object.assign({}, st, { mode: _g.mode, would_block: !!_g.would_block });
  const mk = bad || ((m) => { const e = new Error(m); e.status = 400; return e; });
  throw mk(st.reason === 'price_changed' ? 'سعر العميل اتغير بعد موافقة مدير الحساب — محتاج موافقة تانية قبل البث للملاك.' : 'سعر العميل لسه ماوافقش عليه مدير الحساب — البث للملاك مقفول لحد الموافقة.');
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  // NEG-COUNTER-FLOW (٢٩ ديسمبر ٢٠٢٦): سعر العميل المقترح كان بيتخزن على الطلب ومحدش بيقراه —
  // لا قايمة للمبيعات ولا زرار. هنا مسارين: سجل التفاوض (قراءة من price_log الموجود) ورد المبيعات
  // على الاقتراح (قبول أو عرض سعر تاني). كل رد بيتسجل سطر في price_log — مفيش جدول جديد.
  if (p[0] === 'offers' && (p[2] === 'price-history' || p[2] === 'counter-answer')) {
    const f0 = D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(p[1] || ''));
    if (!f0) throw nf('الطلب غير موجود');
    if (!require('./scope').seeCode('offers', f0.code, u)) throw nf('الطلب غير موجود');
    if (p[2] === 'price-history') {
      if (method !== 'GET') throw nf();
      let rows = []; try { rows = D.db.prepare('SELECT id, at, side, kind, price, basis, via, by, final, currency FROM price_log WHERE offer=? ORDER BY id DESC LIMIT 100').all(String(f0.code)); } catch (e) { rows = []; }
      return send(res, 200, { ok: true, offer: f0.code, price: f0.price != null ? +f0.price : null, counter_price: f0.counter_price != null ? +f0.counter_price : null, pricing_state: f0.pricing_state || null, price_rounds: f0.price_rounds != null ? +f0.price_rounds : null, state: stateOf(f0), history: rows }), true;
    }
    if (method !== 'POST') throw nf();
    if (!['sales', 'admin', 'executive'].includes(String(u.role || ''))) throw forbid('الرد على سعر العميل المقترح للمبيعات أو الإدارة.');
    const b = (await readBody(req)) || {};
    const act = String(b.action || '').trim();
    const cur = +f0.counter_price > 0 ? +f0.counter_price : null;
    if (act === 'accept') {
      if (!cur) throw bad('مفيش سعر مقترح على الطلب ده.');
      D.db.prepare('UPDATE offers SET price=?, price_reason=?, pricing_state=NULL, counter_price=NULL, price_rounds=COALESCE(price_rounds,0)+1, updated_at=?, updated_by=? WHERE code=?')
        .run(cur, 'قبول سعر العميل المقترح', D.now(), u.username || u.name || 'system', String(f0.code));
      try { require('./pricelog').add('عميل', 'عرض سعر مقبول', D.getRow('offers', f0.code), { price: cur, via: 'قبول اقتراح العميل', by: u.username || u.name || 'system' }); } catch (e) {}
      try { D.audit(u.username || 'system', 'offer_counter_accept', 'offers', String(f0.code), { price: cur }); } catch (e) {}
      D.bump();
      return send(res, 200, { ok: true, offer: f0.code, action: 'accept', price: cur, state: stateOf(D.getRow('offers', f0.code)) }), true;
    }
    if (act === 'reoffer') {
      const np = Number(b.price);
      if (!(np > 0)) throw bad('اكتب سعر العرض الجديد (رقم أكبر من صفر).');
      D.db.prepare('UPDATE offers SET price=?, price_reason=?, pricing_state=NULL, counter_price=NULL, price_rounds=COALESCE(price_rounds,0)+1, updated_at=?, updated_by=? WHERE code=?')
        .run(np, String(b.note || 'عرض سعر تاني ردًا على اقتراح العميل').slice(0, 300), D.now(), u.username || u.name || 'system', String(f0.code));
      try { require('./pricelog').add('عميل', 'عرض سعر للعميل', D.getRow('offers', f0.code), { price: np, via: 'عرض سعر تاني', by: u.username || u.name || 'system' }); } catch (e) {}
      try { D.audit(u.username || 'system', 'offer_counter_reoffer', 'offers', String(f0.code), { price: np }); } catch (e) {}
      D.bump();
      return send(res, 200, { ok: true, offer: f0.code, action: 'reoffer', price: np, state: stateOf(D.getRow('offers', f0.code)) }), true;
    }
    throw bad('حدد الرد: accept أو reoffer.');
  }
  if (p[0] !== 'offers' || p[2] !== 'price-approve') return false;
  if (method === 'GET') {
    const f = D.db.prepare('SELECT code, price, unit_price FROM offers WHERE code=?').get(String(p[1] || ''));
    if (!f) throw nf('الطلب غير موجود');
    if (!require('./scope').seeCode('offers', f.code, u)) throw nf('الطلب غير موجود');
    return send(res, 200, { ok: true, offer: f.code, state: stateOf(f) }), true;
  }
  if (method !== 'POST') throw nf();
  if (!canApprove(u)) {
    const _r = require('./roles').view(u); const _base = String(_r.role || '');
    if (_base === 'partner_owner') throw forbid('الاعتماد مش من صلاحيتك — المالك لسه ما منحكش «اعتماد سعر العميل».');
    throw forbid('موافقة سعر العميل لمدير الحسابات، وإن لم يوجد مدير حسابات نشط فالمالك.');
  }
  const f0 = D.db.prepare('SELECT code FROM offers WHERE code=?').get(String(p[1] || ''));
  if (!f0) throw nf('الطلب غير موجود');
  const b = (await readBody(req)) || {};
  return send(res, 200, { ok: true, offer: f0.code, state: approve(f0.code, u, b.note) }), true;
}

// ---------- اعتماد سعر عرض المورد (٢٥ ديسمبر ٢٠٢٦ — قرار محمد: الاختيار أ) ----------
// الاعتماد مربوط بسعر **مخزّن** على عرض المورد. ولما العرض يورّثه، بيتكتب صف على العرض
// بمبلغ الاعتماد نفسه + ملاحظة «موروث» + سطر تدقيق — عشان يبان الفرق بين اعتماد مباشر وموروث.
function stateOfQuote(quoteCode) {
  const empty = { approved: false, price: null, by: null, at: null, note: null, reason: 'no_approval' };
  const code = String(quoteCode || '').trim();
  if (!code) return empty;
  let row = null;
  try { ensure(); row = D.db.prepare('SELECT * FROM quote_price_approvals WHERE quote=? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1').get(code); } catch (e) { return empty; }
  if (!row) return empty;
  return { approved: true, price: num(row.price), by: row.by || null, at: row.at || null, note: row.note || null, reason: null };
}
function approveQuote(quoteCode, u, note) {
  ensure();
  const q = D.db.prepare('SELECT code, offer, supplier, client_price, price, basis, trucks, take, status FROM supplier_quotes WHERE code=?').get(String(quoteCode || ''));
  if (!q) { const e = new Error('عرض المورد غير موجود'); e.status = 404; throw e; }
  // الاعتماد على **السعر اللي العميل هيدفع بيه** (سعر المورد + العمولة) — نفس الحساب اللي مسار اختيار العميل بيستخدمه،
  // مش على client_price المخزّن قبل الاختيار (بيتغير لحظة القبول).
  let p = null;
  try {
    const f = D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(q.offer || ''));
    const Q = require('./quotes');
    p = num(Q.clientPrice(Object.assign({}, q, { client_price: null }), f || {}));
  } catch (e) { p = null; }
  if (!(p > 0)) p = num(q.client_price);
  if (!(p > 0)) { const e = new Error('عرض المورد مفيهوش سعر عميل يتوافق عليه — سعّره الأول'); e.status = 400; throw e; }
  const at = D.now();
  D.db.prepare('INSERT INTO quote_price_approvals(quote, price, by, at, note) VALUES(?,?,?,?,?)').run(String(q.code), p, (u && (u.username || u.name)) || 'system', at, String(note || '').trim().slice(0, 300) || null);
  try { D.audit((u && u.username) || 'system', 'quote_price_approve', 'supplier_quotes', String(q.code), { offer: q.offer, price: p, note: note || null }); } catch (e) {}
  D.bump();
  return stateOfQuote(q.code);
}
// توريث اعتماد عرض المورد للعرض — بتتنادى قبل أي انتقال لـ«تم الاتفاق» جاي من اختيار العميل.
// بترجع true لو كتبت اعتماد موروث (أو كان فيه اعتماد مطابق أصلًا).
function ensureInherited(offerCode) {
  const code = String(offerCode || '').trim(); if (!code) return false;
  ensure();
  const f = D.db.prepare('SELECT code, price, unit_price FROM offers WHERE code=?').get(code);
  if (!f) return false;
  if (stateOf(f).approved) return true;
  let q = null;
  try { q = D.db.prepare("SELECT * FROM supplier_quotes WHERE offer=? AND accepted_via='العميل' AND client_price IS NOT NULL ORDER BY id DESC LIMIT 1").get(code); } catch (e) { q = null; }
  if (!q) return false;
  const st = stateOfQuote(q.code);
  if (!st.approved) return false;
  // نفس حساب سعر العميل اللي مسار الاختيار بيستخدمه (سعر المورد + العمولة) — الاعتماد مربوط بيه.
  let target = null;
  try { target = num(require('./quotes').clientPrice(q, f)); } catch (e) { target = null; }
  if (!(target > 0)) target = num(q.client_price);
  if (!(target > 0) || st.price !== target) return false;   // الاعتماد مش على السعر اللي العميل دفع بيه
  const at = D.now();
  D.db.prepare('INSERT INTO offer_price_approvals(offer, price, unit_price, by, at, note) VALUES(?,?,?,?,?,?)')
    .run(code, target, num(f.unit_price), st.by || 'system', at, 'موروث من عرض المورد ' + q.code + (st.by ? ' — اعتمده ' + st.by : ''));
  try { D.audit(st.by || 'system', 'offer_price_inherited', 'offers', code, { quote: q.code, price: target, quote_price: st.price, approved_by: st.by || null, at: st.at || null }); } catch (e) {}
  D.bump();
  return true;
}

module.exports = { ensure, stateOf, approve, requireApproved, canApprove, isPartnerApprover, route, ROLES, stateOfQuote, approveQuote, ensureInherited, priceOfRow };
