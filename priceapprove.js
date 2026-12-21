'use strict';
// موافقة مدير الحساب على سعر العميل قبل بث الطلب للملاك (قرار محمد 2026-12-16).
// الموافقة بتتخزن على قيمة السعر نفسها — لو السعر اتغير، الموافقة مابقتش سارية ولوحدها بتطلب موافقة تانية.
const D = require('./db');
const K = require('./compute');

const ROLES = ['acc_mgr'];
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
  const v = valueOf(f);
  if (v.price == null && v.unit_price == null) { const e = new Error('الطلب مفيهوش سعر يتوافق عليه — اكتب سعر الوحدة الأول'); e.status = 400; throw e; }
  const at = D.now();
  D.db.prepare('INSERT INTO offer_price_approvals(offer, price, unit_price, by, at, note) VALUES(?,?,?,?,?,?)').run(String(f.code), v.price, v.unit_price, (u && (u.username || u.name)) || 'system', at, String(note || '').trim().slice(0, 300) || null);
  try { D.audit((u && u.username) || 'system', 'offer_price_approve', 'offers', String(f.code), { price: v.price, unit_price: v.unit_price, note: note || null }); } catch (e) {}
  D.bump();
  return stateOf(f);
}

// بوابة النشر: بترمي 400 برسالة مفهومة لو الموافقة مش سارية
function requireApproved(f, bad) {
  const st = stateOf(f);
  if (st.approved) return st;
  // 2026-12-21: warngate — off = نفس السلوك القديم بالحرف.
  const _g = require('./warngate').gate('priceapprove', true, (f && f.code) || '', { reason: st.reason || '' });
  if (_g.ok !== false) return Object.assign({}, st, { mode: _g.mode, would_block: !!_g.would_block });
  const mk = bad || ((m) => { const e = new Error(m); e.status = 400; return e; });
  throw mk(st.reason === 'price_changed' ? 'سعر العميل اتغير بعد موافقة مدير الحساب — محتاج موافقة تانية قبل البث للملاك.' : 'سعر العميل لسه ماوافقش عليه مدير الحساب — البث للملاك مقفول لحد الموافقة.');
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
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

module.exports = { ensure, stateOf, approve, requireApproved, canApprove, isPartnerApprover, route, ROLES };
