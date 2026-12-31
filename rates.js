'use strict';
// rates.js — ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): مصدر واحد لتجاوزات النسب.
//   الترتيب: النقلة ← العقد ← العميل ← الإعدادات. مفتاح مش موجود ⇒ RATE_KEY_MISSING (مش صفر).
//   diesel_margin_pct **مقفول**: ديزل = الباقي، وأي محاولة تحكم بيه ⇒ RATE_KEY_READONLY.
const D = require('./db');

const SCOPES = ['trip', 'contract', 'client'];
const READONLY = new Set(['diesel_margin_pct']);
const KEYS = {
  admin_fee_pct: { scopes: SCOPES, def: () => num('admin_fee_pct', 0.03) },
  agent_commission_pct: { scopes: SCOPES, def: () => num('agent_commission_pct', 0.02) },
  insurance_pct: { scopes: SCOPES, def: () => num('insurance_pct', 0) },
  min_diziel_pct: { scopes: ['trip', 'contract'], def: () => num('min_diziel_pct', 0.08) },
  truck_pct: { scopes: ['trip', 'contract'], def: () => 0.80 },
  vat_rate: { scopes: ['trip', 'client'], def: () => num('vat_rate', 0.14) },
  vat_base_mode: { scopes: ['trip'], def: () => 'total', text: true },
  paper_bol_fee: { scopes: SCOPES, def: () => num('paper_bol_fee', 250) },
  commission_pct: { scopes: ['contract', 'client'], def: () => 0.18 },
  // ٣١ ديسمبر ٢٠٢٦ (no-hardcoded-rates): الأرقام اللي كانت مكتوبة في مسارات الفلوس بقت مفاتيح هنا —
  // المصدر الوحيد للافتراضي، وأي إعداد بيتقدّم عليه.
  credit_warn_pct: { scopes: ['client'], def: () => num('credit_warn_pct', 0.70) },
  profit_pct: { scopes: ['trip', 'contract'], def: () => num('profit_pct', 0.07) },
  list_markup_pct: { scopes: ['trip', 'contract'], def: () => num('list_markup_pct', 0.10) },
  det_review_pct: { scopes: ['trip'], def: () => num('det_review_pct', 0.10) },
  diesel_margin_pct: { scopes: [], def: () => null, readonly: true }
};

function num(k, d) { try { const v = +((D.getSettings() || {})[k]); return Number.isFinite(v) ? v : d; } catch (e) { return d; } }
function ensure() {
  D.db.exec("CREATE TABLE IF NOT EXISTS rate_overrides (id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL CHECK (scope IN ('trip','contract','client')), ref_code TEXT NOT NULL, key TEXT NOT NULL, value REAL, reason TEXT, set_by TEXT, set_at TEXT, UNIQUE (scope, ref_code, key));");
  D.db.exec('CREATE INDEX IF NOT EXISTS rate_overrides_ref ON rate_overrides(scope, ref_code);');
}
function rowsFor(refs) {
  ensure();
  const out = [];
  for (const [scope, ref] of Object.entries(refs || {})) {
    if (!ref) continue;
    out.push(...D.db.prepare('SELECT * FROM rate_overrides WHERE scope=? AND ref_code=?').all(scope, String(ref)));
  }
  return out;
}
// كتابة/تعديل/حذف — كلها بتتسجل rates_change
function set(scope, refCode, key, value, opts) {
  const o = opts || {};
  if (!SCOPES.includes(String(scope))) throw err('RATE_SCOPE_INVALID', 'نطاق غير معروف: ' + scope + ' — المسموح: ' + SCOPES.join(' · '));
  const spec = KEYS[key];
  if (!spec) throw err('RATE_KEY_UNKNOWN', 'مفتاح نسبة غير معروف: ' + key + ' — المفاتيح: ' + Object.keys(KEYS).join(' · '));
  if (spec.readonly || READONLY.has(key)) throw err('RATE_KEY_READONLY', 'المفتاح ' + key + ' مقفول: ديزل = الباقي بعد العربية والوكيل والتأمين — مفيش نسبة بتحكم فيه. للعرض فقط.');
  if (!spec.scopes.includes(scope)) throw err('RATE_SCOPE_INVALID', 'المفتاح ' + key + ' ماينفعش على نطاق ' + scope + ' — المسموح: ' + spec.scopes.join(' · '));
  if (String(scope) === 'trip') { try { if (require('./tripsplit').hasFirstPayment(refCode)) throw err('RATE_FROZEN', 'النقلة ' + refCode + ' اتدفع عليها — النسب مقفولة (freezeRates). التعديل مرفوض.'); } catch (e) { if (e && e.code === 'RATE_FROZEN') throw e; } }
  ensure();
  const at = D.now ? D.now() : new Date().toISOString();
  const by = o.by || 'system';
  // «من إيه» = القيمة الفعّالة قبل التعديل على نفس السلسلة (مش صف نفس النطاق بس)
  let before = D.db.prepare('SELECT value FROM rate_overrides WHERE scope=? AND ref_code=? AND key=?').get(scope, String(refCode), key);
  if (!before) { try { const eff = (String(scope) === 'trip' ? resolveFor(refCode) : resolve({ [scope]: String(refCode) }))[key]; if (eff && eff.value != null) before = { value: eff.value }; } catch (e) { } }
  D.db.prepare('INSERT INTO rate_overrides(scope,ref_code,key,value,reason,set_by,set_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(scope,ref_code,key) DO UPDATE SET value=excluded.value, reason=excluded.reason, set_by=excluded.set_by, set_at=excluded.set_at')
    .run(scope, String(refCode), key, value == null ? null : Number(value), o.reason || null, by, at);
  try { D.audit(by, 'rates_change', scope, String(refCode), { key, from: before ? before.value : null, to: value == null ? null : Number(value), reason: o.reason || null, scope }); } catch (e) { }
  return { ok: true, scope, ref_code: String(refCode), key, value };
}
function remove(scope, refCode, key, opts) {
  const o = opts || {};
  ensure();
  // «من إيه» = القيمة الفعّالة قبل التعديل على نفس السلسلة (مش صف نفس النطاق بس)
  let before = D.db.prepare('SELECT value FROM rate_overrides WHERE scope=? AND ref_code=? AND key=?').get(scope, String(refCode), key);
  if (!before) { try { const eff = (String(scope) === 'trip' ? resolveFor(refCode) : resolve({ [scope]: String(refCode) }))[key]; if (eff && eff.value != null) before = { value: eff.value }; } catch (e) { } }
  if (!before) return { ok: true, removed: 0 };
  if (String(scope) === 'trip') { try { if (require('./tripsplit').hasFirstPayment(refCode)) throw err('RATE_FROZEN', 'النقلة ' + refCode + ' اتدفع عليها — النسب مقفولة.'); } catch (e) { if (e && e.code === 'RATE_FROZEN') throw e; } }
  D.db.prepare('DELETE FROM rate_overrides WHERE scope=? AND ref_code=? AND key=?').run(scope, String(refCode), key);
  try { D.audit(o.by || 'system', 'rates_change', scope, String(refCode), { key, from: before.value, to: null, removed: true }); } catch (e) { }
  return { ok: true, removed: 1 };
}
// القراءة: نقلة ← عقد ← عميل ← إعدادات، ومع كل مفتاح مصدره
function resolve(refs) {
  const found = rowsFor(refs || {});
  const byKey = {};
  for (const r of found) byKey[r.key] = byKey[r.key] || {};
  for (const r of found) if (!byKey[r.key][r.scope]) byKey[r.key][r.scope] = r;
  const order = ['trip', 'contract', 'client'];
  const out = {};
  for (const [key, spec] of Object.entries(KEYS)) {
    if (spec.readonly) { out[key] = { value: null, source: 'readonly', readonly: true }; continue; }
    let hit = null;
    for (const s of order) { if (spec.scopes.includes(s) && byKey[key] && byKey[key][s]) { hit = { value: byKey[key][s].value, source: s, reason: byKey[key][s].reason || null, by: byKey[key][s].set_by || null, at: byKey[key][s].set_at || null }; break; } }
    if (!hit) hit = { value: spec.def(), source: 'settings' };
    out[key] = hit;
  }
  return out;
}
// ٢٨ ديسمبر ٢٠٢٦ (قرار main ٤:١٠م): نطاق العقد بيتحل من **خطة النقل**:
//   operations.offer → contract_plan_orders.offer → plan_id. نقلة مش من خطة ⇒ مفيش نطاق عقد خالص
//   (مفيش تخمين من open_contracts أو client_contracts). المصدر بيتسجل في contract_source.
function planOfOffer(offerCode) {
  if (!offerCode) return null;
  try {
    const r = D.db.prepare('SELECT plan_id, version FROM contract_plan_orders WHERE offer=? ORDER BY version DESC LIMIT 1').get(String(offerCode));
    if (r && r.plan_id != null) return { plan_id: String(r.plan_id), version: r.version, via: 'contract_plan_orders' };
  } catch (e) { }
  return null;
}
function resolveFor(opCode, opts) {
  const o = opts || {};
  let contract = o.contract || null, client = o.client || null, contractSource = o.contract ? 'explicit' : null;
  if (opCode && (!contract || !client)) {
    try {
      const r = D.getRow('operations', opCode) || {};
      client = client || r.client || null;
      if (!client && r.offer) { try { const of = D.getRow('offers', r.offer) || {}; client = of.client || null; } catch (e) { } }   // operations مالوش عمود عميل — العميل من العرض
      if (!contract) { const p = planOfOffer(r.offer); if (p) { contract = p.plan_id; contractSource = p.via + ':' + p.plan_id + '@v' + (p.version == null ? '-' : p.version); } }
    } catch (e) { }
  }
  const out = resolve({ trip: opCode || null, contract, client });
  out.__contract_source = { value: contractSource, source: contractSource ? 'contract_plan' : 'none' };
  for (const k of Object.keys(out)) if (out[k].source === 'settings' && out[k].value == null && !out[k].readonly) {
    throw err('RATE_KEY_MISSING', 'النسبة ' + k + ' مش موجودة — اتجربت: النقلة ' + (opCode || '—') + ' · العقد ' + (contract || '—') + ' · العميل ' + (client || '—') + ' · الإعدادات');
  }
  return out;
}
function err(code, message) { const e = new Error(message); e.code = code; e.status = 400; return e; }
// قيمة مفتاح من المصدر الوحيد (الإعدادات ← الافتراضي) — للنداءات اللي مش محتاجة ترتيب النطاقات
function value(k) { const s = KEYS[k]; if (!s) throw err('RATE_KEY_UNKNOWN', 'مفتاح نسبة غير معروف: ' + k); return s.def(); }
module.exports = { SCOPES, KEYS, READONLY, ensure, set, remove, resolve, resolveFor, value };
