'use strict';
// TERMS-ACCEPT-RECORD-V1 — قرار محمد ٢٨ ديسمبر: قبول شروط الدفع لحظة الطلب مطلوب
// ومتسجل بالإصدار والتاريخ على كل طلب. وجود الشروط مش قبول — القبول لازم يتسجل.
const D = require('./db');
const VERSION = 'PAY-TERMS-v1';
const COLS = [['terms_version', 'TEXT'], ['terms_accepted_at', 'TEXT'], ['terms_accepted_by', 'TEXT']];
function ensure() {
  for (const [c, t] of COLS) {
    try { const has = D.db.prepare("PRAGMA table_info(offers)").all().some((x) => x.name === c); if (!has) D.db.exec('ALTER TABLE offers ADD COLUMN ' + c + ' ' + t); } catch (e) { if (!/duplicate column/i.test(String(e.message))) throw e; }
  }
}
function current() { return VERSION; }
// بيسجل القبول: الإصدار اللي العميل شافه + وقت القبول + مين قبل
function record({ version, by, at } = {}) {
  return { terms_version: String(version || VERSION).trim(), terms_accepted_at: at || new Date().toISOString(), terms_accepted_by: String(by || '') };
}
// البوابة بتتحقق من القبول المسجل — مش من وجود pay_terms
function check(rec) {
  const r = rec || {};
  const v = String(r.terms_version || '').trim(), at = String(r.terms_accepted_at || '').trim();
  if (!v || !at) return { ok: false, why: 'NO_ACCEPTANCE' };
  if (v !== VERSION) return { ok: false, why: 'STALE_VERSION', have: v, want: VERSION };
  return { ok: true, version: v, accepted_at: at, accepted_by: String(r.terms_accepted_by || '') };
}
function of(row) { const o = row || {}; return { terms_version: o.terms_version || null, terms_accepted_at: o.terms_accepted_at || null, terms_accepted_by: o.terms_accepted_by || null }; }
module.exports = { VERSION, COLS, ensure, current, record, check, of };
