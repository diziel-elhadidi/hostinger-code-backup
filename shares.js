'use strict';
// ============================================================================
// shares.js — الحصص في الفاتورة (قرار محمد ١٩ ديسمبر ٢٠٢٦، عبر main)
// عمولة ديزل · نصيب الوكيل · نصيب مزود الخدمة — كل واحدة سطر مستقل، والمجموع ظاهر.
// ============================================================================
const D = require('./db');
const AL = require('./actionlog');

let ready = false;
function ensure() {
  if (ready) return;
  const cols = [['provider_pct', 'REAL'], ['provider_amt', 'REAL'], ['provider_party', 'TEXT']];
  try { const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name)); for (const [c, t] of cols) if (!have.has(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t); } catch (e) {}
  ready = true;
}
const N = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const err = (s, m) => { const e = new Error(m); e.status = s; return e; };
const opRow = (c) => { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(c || '')); } catch (e) { return null; } };
const agentRow = (c) => { try { return D.db.prepare('SELECT * FROM op_agent WHERE operation=?').get(String(c || '')) || null; } catch (e) { return null; } };

// دالة نقية: بتحسب الحصص من بيانات النقلة وسطر الوكيل — تتاختبر لوحدها
function build(op, agent, provider) {
  if (!op) return null;
  const cur = String(op.c_cur || op.s_cur || 'EGP');
  const price = op.supplier_price != null && String(op.s_cur || 'EGP') === cur ? N(op.supplier_price) : null;
  // ١) عمولة ديزل
  // ١ يناير ٢٠٢٧: عمولة null (ناقص سعر مورد) ⇒ السطر بيتخطى بسبب صريح، مش صفر صامت في الحصص.
  const commFallback = (op.k_cur && op.k_cur !== cur) ? 0 : N(op.kinv);
  const commMissing = op.commission_amt == null && !(commFallback > 0);
  const commAmt = op.commission_amt != null ? N(op.commission_amt) : commFallback;
  const lines = [{ kind: 'commission', label: 'عمولة ديزل', pct: op.commission_pct != null ? N(op.commission_pct) : null, amount: commMissing ? null : r2(commAmt), cur: cur, skipped: commMissing ? 'NO_SUPPLIER_PRICE' : null, note: commMissing ? 'ناقص سعر مورد — العمولة مش محسوبة' : null }];
  // ٢) نصيب الوكيل
  const apct = agent ? N(agent.pct) : 0;
  const aAmt = apct > 0 && price != null ? r2(price * apct / 100) : 0;
  lines.push({ kind: 'agent', label: 'نصيب الوكيل', pct: apct || null, amount: aAmt, cur: cur, agent: agent ? agent.agent : null, status: agent ? agent.status : null });
  // ٣) نصيب مزود الخدمة
  const ppct = provider ? N(provider.pct) : 0;
  const pAmt = provider && N(provider.amt) > 0 ? r2(N(provider.amt)) : (ppct > 0 && price != null ? r2(price * ppct / 100) : 0);
  lines.push({ kind: 'provider', label: 'نصيب مزود الخدمة', pct: ppct || null, amount: pAmt, cur: cur, party: provider ? provider.party : null });
  const total = r2(lines.reduce((s, l) => s + (l.amount == null ? 0 : N(l.amount)), 0));
  return { op: op.code, cur: cur, supplier_price: price, lines: lines, total: total };
}
function providerOf(op) { ensure(); if (!op) return null; const pct = N(op.provider_pct), amt = N(op.provider_amt); if (!(pct > 0) && !(amt > 0)) return null; return { pct: pct, amt: amt, party: op.provider_party || null }; }
function sharesOf(code) { ensure(); const o = opRow(code); if (!o) throw err(404, 'النقلة غير موجودة'); return build(o, agentRow(code), providerOf(o)); }
function setProvider({ code, pct, amount, party, user, ip }) {
  ensure();
  const o = opRow(code); if (!o) throw err(404, 'النقلة غير موجودة');
  const p = pct == null || String(pct).trim() === '' ? null : Number(pct);
  const a = amount == null || String(amount).trim() === '' ? null : Number(amount);
  if (p == null && a == null) throw err(400, 'حدد نسبة (pct) أو مبلغ (amount) لمزود الخدمة');
  if (p != null && (!(p > 0) || p > 100)) throw err(400, 'نسبة مزود الخدمة يجب أن تكون أكبر من صفر وأقل من ١٠٠');
  if (a != null && !(a > 0)) throw err(400, 'مبلغ مزود الخدمة يجب أن يكون أكبر من صفر');
  D.db.prepare('UPDATE operations SET provider_pct=?, provider_amt=?, provider_party=? WHERE code=?').run(p, a, String(party || '').trim() || null, o.code);
  try { AL.log({ surface: 'api', role: user && user.role, ip: ip || '-', action: 'provider_share', entity: 'operations', entity_id: o.code, before: null, after: { pct: p, amount: a, party: party || null }, detail: 'نصيب مزود الخدمة', username: user && user.username }); } catch (e) {}
  try { D.audit(user && user.username, 'provider_share', 'operations', o.code, { pct: p, amount: a, party: party || null }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return sharesOf(o.code);
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  ensure();
  const ip = (req.socket && req.socket.remoteAddress) || null;
  const wrap = (fn) => { try { return fn(); } catch (e) { if (e.status === 404) throw nf(e.message); if (e.status === 403) throw forbid(e.message); throw bad(e.message); } };
  if (p[0] === 'ops' && p[1] && p[2] === 'shares' && method === 'GET') return send(res, 200, wrap(() => sharesOf(p[1]))), true;
  if (p[0] === 'ops' && p[1] && p[2] === 'provider-share' && method === 'POST') { const b = (await readBody(req, 2000)) || {}; return send(res, 200, wrap(() => setProvider({ code: p[1], pct: b.pct, amount: b.amount, party: b.party, user: u, ip }))), true; }
  return false;
}

module.exports = { ensure, route, build, sharesOf, setProvider, providerOf };
