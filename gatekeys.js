'use strict';
// ============================================================================
// gatekeys.js — مفاتيح بوابات لازم تكون مكتوبة صريح في القاعدة
// PAYGATE-DEFAULT-MODE-MISMATCH (١ يناير ٢٠٢٧، قرار محمد: block بيفضل)
// ----------------------------------------------------------------------------
// المشكلة: paygate.js / payplan.js / delivergate.js بيرجعوا لـDEF_MODE في الكود لما
//   المفتاح غايب من settings. النتيجة إن قاعدتين على نفس الكود بيشتغلوا بسلوكين
//   مختلفين في صمت — برود كان block والتيست warn على نفس الـsha.
// القاعدة: المفاتيح الإلزامية بتتكتب صريح (seed)، وقاعدة مسترجعة ناقصة مفتاح
//   بترفض تشتغل (ops/restore-verify.js) بدل ما تفترض قيمة.
// نفس القايمة مستخدمة في ~/prod-deploy/gate-settings-check.js (فحص السموك).
// ============================================================================

// المفاتيح اللي البزنس بيعتمد عليها: التحميل، التحرك، العربون، مستندات الرخصة.
const MANDATORY = ['load_pay_gate_mode', 'move_pay_gate_mode', 'payplan_gate_mode', 'docs_gate_enforce'];

// افتراضي الكود لكل بوابة — لو اتغيّر في الكود لازم يتغيّر هنا وفي الفحص.
const CODE_DEFAULT = {
  load_pay_gate_mode: 'block', move_pay_gate_mode: 'block', payplan_gate_mode: 'block',
  deliver_gate_mode: 'block', payout_gate_mode: 'block', credit_gate_mode: 'block',
  credithold_gate_mode: 'block', axleload_gate_mode: 'warn', axleweigh_gate_mode: 'warn',
  closedocs_gate_mode: 'block', docs_gate_enforce: false,
};

const MODES = ['block', 'warn', 'off'];
const FLAG_KEYS = ['docs_gate_enforce'];

function parse(v) { if (typeof v !== 'string') return v; const s = v.trim(); try { return JSON.parse(s); } catch (e) { return s; } }

function values(db) {
  const out = {};
  try {
    for (const r of db.prepare('SELECT k, v FROM settings').all()) {
      if (MANDATORY.includes(r.k) || CODE_DEFAULT[r.k] !== undefined) out[r.k] = parse(r.v);
    }
  } catch (e) { /* قاعدة مش مقروءة = مفيش قيم */ }
  return out;
}

// القيمة الفعّالة: المكتوبة، أو افتراضي الكود لو غايبة (وبنقول إنها افتراضي)
function effective(db) {
  const v = values(db), out = {};
  for (const k of Object.keys(CODE_DEFAULT)) {
    out[k] = (k in v) ? { value: v[k], source: 'stored' } : { value: CODE_DEFAULT[k], source: 'code-default' };
  }
  return out;
}

function check(db) {
  const v = values(db);
  const missing = MANDATORY.filter((k) => !(k in v));
  const invalid = MANDATORY.filter((k) => (k in v) && !FLAG_KEYS.includes(k) && !MODES.includes(String(v[k])))
    .map((k) => ({ key: k, value: v[k] }));
  return { ok: missing.length === 0 && invalid.length === 0, missing: missing, invalid: invalid, values: v };
}

// كتابة صريحة للمفاتيح الغايبة — تستخدم في الـseed بس، مش في الاسترجاع.
// بترجع { written: [..] } وبتحط الافتراضي المسجّل في CODE_DEFAULT.
function ensure(db, now) {
  const v = values(db), written = [];
  for (const k of MANDATORY) {
    if (k in v) continue;
    const def = CODE_DEFAULT[k];
    try {
      db.prepare('INSERT INTO settings(k, v) VALUES(?, ?)').run(k, JSON.stringify(def));
      written.push({ key: k, value: def });
    } catch (e) { /* مفيش كتابة = الفحص هيرفضها بعدين */ }
  }
  return { written: written, at: now || new Date().toISOString() };
}

module.exports = { MANDATORY, CODE_DEFAULT, MODES, FLAG_KEYS, values, effective, check, ensure };
