'use strict';
// ============================================================================
// latefee.js — LATE-FEE-1PCT (قرار محمد ٣١ ديسمبر ٢٠٢٦، ١:٠٧م)
//   فايدة تأخير ١٪ شهريًا **بسيطة** على الرصيد المتأخر بعد تاريخ الاستحقاق.
//   • المفتاح في الإعدادات: late_fee_pct (افتراضي ٠٫٠١) + late_fee_enabled.
//   • الفايدة تطلع في كشف العميل **سطر منفصل**، ومش إيراد ولا عمولة ديزل (interest: true) —
//     بتتحصّل لصالح المالك/مصاريف محامين حسب قرار محمد.
//   • بتتوقف لو العميل دفع (بتحسب على المتبقي، مش على إجمالي الفاتورة).
//   • مابتحسبش على عميل قبل تاريخ إقراره (late_fee_acks) — ولا على فواتير استحقت قبل الإقرار.
//   • بوابتين مقفولتين افتراضيًا قبل أي تحصيل: late_fee_enabled + late_fee_legal_ok
//     (صياغة العقد v1.4 وتأكيد المحامي — البند ٥ في قرار محمد).
// ============================================================================
const D = require('./db');
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const DAY = 864e5;
const DEFAULT_PCT = 0.01;
const LEGAL_REASON = 'فايدة التأخير محتاجة صياغة في العقد v1.4 وتأكيد المحامي قبل أي تحصيل';
let _ready = false;

function ensure() {
  if (_ready) return;
  D.db.exec('CREATE TABLE IF NOT EXISTS late_fee_acks (party_code TEXT PRIMARY KEY, acked_at TEXT NOT NULL, by TEXT, contract_version TEXT)');
  _ready = true;
}
const truthy = (v) => v === true || String(v) === '1' || String(v) === 'true';
function cfg() {
  let S = {};
  try { S = D.getSettings() || {}; } catch (e) { S = {}; }
  const raw = S.late_fee_pct;
  const p = (raw == null || raw === '' || !Number.isFinite(+raw) || +raw < 0 || +raw >= 0.5) ? DEFAULT_PCT : +raw;
  return { pct: p, enabled: truthy(S.late_fee_enabled), legal: truthy(S.late_fee_legal_ok), contract_version: String(S.contract_version || '') };
}
function ackOf(party) { ensure(); return D.db.prepare('SELECT * FROM late_fee_acks WHERE party_code=?').get(String(party || '')) || null; }
function ack(party, by, version) {
  ensure();
  const code = String(party || '').trim();
  if (!code) throw Object.assign(new Error('كود الطرف مطلوب'), { status: 400 });
  D.db.prepare('INSERT INTO late_fee_acks(party_code,acked_at,by,contract_version) VALUES(?,?,?,?) ON CONFLICT(party_code) DO UPDATE SET acked_at=excluded.acked_at, by=excluded.by, contract_version=excluded.contract_version')
    .run(code, D.now(), String(by || '').slice(0, 60) || null, String(version || '').slice(0, 40) || null);
  try { D.audit(String(by || 'system'), 'late_fee_ack', 'parties', code, { version: version || null }); } catch (e) { }
  return ackOf(code);
}
// الفايدة المستحقة على طرف لحد تاريخ (asOf = ISO date أو Date)
function calcFor(party, cur, asOf) {
  ensure();
  const c = cfg();
  const code = String(party || '').trim();
  const when = asOf ? new Date(asOf) : new Date();
  const asOfISO = isNaN(when.getTime()) ? new Date().toISOString().slice(0, 10) : when.toISOString().slice(0, 10);
  const out = { party: code, as_of: asOfISO, pct: c.pct, applicable: false, reason: null, overdue: 0, fee: 0, lines: [] };
  if (!code) { out.reason = 'مفيش طرف'; return out; }
  if (!c.enabled) { out.reason = 'مفتاح فايدة التأخير (late_fee_enabled) مقفول'; return out; }
  if (!c.legal) { out.reason = LEGAL_REASON; return out; }
  const a = ackOf(code);
  if (!a) { out.reason = 'العميل ماعندوش إقرار بفايدة التأخير — مفيش تحصيل'; return out; }
  let INV;
  try { INV = require('./invoices'); } catch (e) { INV = null; }
  // عميل موقوف: مفيش فايدة عليه (قرار محمد — بند ٤). الحالة من parties.status.
  let partyRow = null;
  try { partyRow = D.db.prepare('SELECT code,status FROM parties WHERE code=?').get(code) || null; } catch (e) { partyRow = null; }
  if (partyRow && /موقوف/.test(String(partyRow.status || ''))) { out.reason = 'العميل موقوف — مفيش فايدة تأخير'; return out; }
  let rows = [];
  try { rows = D.db.prepare("SELECT * FROM invoices WHERE party_code=? AND due_date IS NOT NULL AND due_date<>'' AND due_date < ? AND COALESCE(status,'') NOT IN ('مدفوعة','ملغاة')").all(code, asOfISO); } catch (e) { rows = []; }
  for (const inv of rows) {
    if (cur && String(inv.currency || 'جنيه') !== String(cur)) continue;
    const due = String(inv.due_date).slice(0, 10);
    const open = INV && INV.outstandingOf ? r2(INV.outstandingOf(inv)) : r2(Number(inv.total) - 0);
    if (!(open > 0)) continue;                         // اتدفعت: بتتوقف
    const days = Math.max(0, Math.round((Date.parse(asOfISO) - Date.parse(due)) / DAY));
    if (!(days > 0)) continue;
    const fee = r2(open * c.pct * (days / 30));
    if (!(fee > 0)) continue;
    out.lines.push({ invoice_no: inv.invoice_no, due_date: due, open, days, fee });
    out.overdue = r2(out.overdue + open);
    out.fee = r2(out.fee + fee);
  }
  out.applicable = out.fee > 0;
  if (!out.applicable) out.reason = 'مفيش متأخر يستحق فايدة';
  return out;
}
// سطر الكشف: interest=true ⇒ مش إيراد ومش عمولة (بيتحصّل لصالح المالك/مصاريف محامين)
function statementLine(party, cur, asOf) {
  const r = calcFor(party, cur, asOf);
  if (!r.applicable) return null;
  return { date: r.as_of, code: 'LATE-FEE', description: 'فايدة تأخير ' + Math.round(r.pct * 10000) / 100 + '٪ شهريًا', description_en: 'Late payment interest', invoice: r.fee, payment: 0, kind: 'late_fee', interest: true, revenue: false, commission: false, detail: r.lines };
}
module.exports = { DEFAULT_PCT, LEGAL_REASON, ensure, cfg, ack, ackOf, calcFor, statementLine };
