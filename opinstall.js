'use strict';
// ============================================================================
// opinstall.js — إعدادات التقسيط على **الطلب** (قرار محمد ٤:١٤م · ٣١ ديسمبر ٢٠٢٦):
//   «احنا اللي هنفتح التقسيط للعميل ونكتب القواعد في الاعدادات بتاعة الطلب»
//
//   • العميل مابيفتحش تقسيط بنفسه — الإدارة/المالية هي اللي بتفتحه على الطلب.
//   • القواعد (مسموح · عدد الأقساط · المقدم · النسبة · المواعيد) بتتكتب على الطلب،
//     وكتالوج العروض العام (installment_offers) بقى **قالب افتراضي** بس.
//   • كل تغيير بيتسجل: مين · امتى · القيم القديمة والجديدة (audit + actionlog).
//
// إضافة فقط: أعمدة جديدة على operations — مفيش جدول جديد ومفيش أي تغيير على جداول تانية.
// ============================================================================
const D = require('./db');

const WRITE_ROLES = ['admin', 'accountant', 'fin_mgr'];
const READ_ROLES = WRITE_ROLES.concat(['executive', 'ops_mgr', 'sales_mgr']);

const COLS = [
  ['inst_allowed', "TEXT NOT NULL DEFAULT 'لا'"],   // 'نعم' = التقسيط مفتوح على الطلب ده
  ['inst_count', 'INTEGER'],                        // عدد الأقساط
  ['inst_down_pct', 'REAL'],                        // المقدم كنسبة من السعر (٠٫٢٥ = ٢٥٪)
  ['inst_fee_pct', 'REAL'],                         // نسبة رسوم التقسيط
  ['inst_dates', 'TEXT'],                           // مواعيد الأقساط — JSON array من YYYY-MM-DD
  ['inst_set_by', 'TEXT'],
  ['inst_set_at', 'TEXT'],
];

let _ready = false;
function ensure() {
  if (_ready) return;
  _ready = true;
  try {
    const have = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
    for (const [n, ddl] of COLS) {
      if (have.indexOf(n) < 0) D.db.exec('ALTER TABLE operations ADD COLUMN ' + n + ' ' + ddl);
    }
  } catch (e) { /* الجدول لسه مااتعملش — أول تشغيل */ }
}

const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s%]/g, '')); return Number.isFinite(n) ? n : null; };
const pct = (v) => { const n = num(v); if (n == null) return null; return n > 1 ? n / 100 : n; };   // ٢٥ أو ٠٫٢٥ ⇒ ٠٫٢٥

function rowOf(opCode) {
  ensure();
  try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode || '')) || null; } catch (e) { return null; }
}

// إعدادات التقسيط الفعّالة على الطلب (للقراءة من مسار الخطة)
function cfgOf(opCode) {
  const o = rowOf(opCode);
  if (!o) return { found: false, allowed: false };
  const dates = (() => { try { const a = JSON.parse(o.inst_dates || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
  return {
    found: true,
    allowed: String(o.inst_allowed || '') === 'نعم',
    count: o.inst_count != null ? +o.inst_count : null,
    downPct: o.inst_down_pct != null ? +o.inst_down_pct : null,
    feePct: o.inst_fee_pct != null ? +o.inst_fee_pct : null,
    dates,
    setBy: o.inst_set_by || null,
    setAt: o.inst_set_at || null,
  };
}

// كتابة الإعدادات — بتحقق صريح، وبتسجل مين غيّر وامتى وبأي قيم
function set(opCode, body, user) {
  ensure();
  const code = String(opCode || '').trim();
  const o = rowOf(code);
  if (!o) { const e = new Error('النقلة ' + code + ' مش موجودة'); e.status = 404; throw e; }
  const b = body || {};
  const allowed = String(b.allowed == null ? (o.inst_allowed || 'لا') : b.allowed).trim();
  if (!['نعم', 'لا'].includes(allowed)) { const e = new Error('«مسموح» لازم تكون نعم أو لا'); e.status = 400; throw e; }

  const count = b.count == null ? (o.inst_count != null ? +o.inst_count : null) : num(b.count);
  if (allowed === 'نعم') {
    if (!(count >= 1 && count <= 60)) { const e = new Error('عدد الأقساط لازم من ١ لـ٦٠'); e.status = 400; throw e; }
  }
  const downPct = b.down_pct == null ? (o.inst_down_pct != null ? +o.inst_down_pct : null) : pct(b.down_pct);
  if (downPct != null && (downPct < 0 || downPct >= 1)) { const e = new Error('المقدم لازم يكون نسبة من ٠ لأقل من ١٠٠٪'); e.status = 400; throw e; }
  const feePct = b.fee_pct == null ? (o.inst_fee_pct != null ? +o.inst_fee_pct : null) : pct(b.fee_pct);
  if (feePct != null && (feePct < 0 || feePct >= 2)) { const e = new Error('نسبة التقسيط غير منطقية'); e.status = 400; throw e; }

  let dates = [];
  if (b.dates != null) {
    if (!Array.isArray(b.dates)) { const e = new Error('المواعيد لازم تكون قايمة تواريخ'); e.status = 400; throw e; }
    dates = b.dates.map((d) => String(d || '').slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    if (dates.length && count && dates.length !== count) { const e = new Error('عدد المواعيد (' + dates.length + ') لازم يساوي عدد الأقساط (' + count + ')'); e.status = 400; throw e; }
  } else {
    try { const a = JSON.parse(o.inst_dates || '[]'); dates = Array.isArray(a) ? a : []; } catch (e) { dates = []; }
  }

  const before = { allowed: o.inst_allowed || 'لا', count: o.inst_count, down_pct: o.inst_down_pct, fee_pct: o.inst_fee_pct, dates: o.inst_dates || null };
  const by = (user && (user.username || user.name)) || 'system';
  const at = D.now();
  D.db.prepare('UPDATE operations SET inst_allowed=?, inst_count=?, inst_down_pct=?, inst_fee_pct=?, inst_dates=?, inst_set_by=?, inst_set_at=? WHERE code=?')
    .run(allowed, count, downPct, feePct, JSON.stringify(dates), by, at, code);
  const after = { allowed, count, down_pct: downPct, fee_pct: feePct, dates: JSON.stringify(dates) };
  try { D.audit(by, 'set_installments', 'operations', code, { before, after }); } catch (e) { }
  try { require('./actionlog').log({ action: 'op_installments_set', entity: 'operations', entity_id: code, by, detail: { before, after } }); } catch (e) { }
  D.bump();
  return { code, after };
}

// المسار: /api/op-installments/:code — للموظفين بس (العميل مالوش دور ولا مسار)
async function route({ req, res, p, method, u, send, readBody, forbid, bad, nf }) {
  if (p[0] !== 'op-installments') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  const code = String(p[1] || '').trim();
  if (!code) throw bad('كود النقلة مطلوب');
  if (method === 'GET') {
    if (!READ_ROLES.includes(u.role)) throw forbid('قراءة إعدادات التقسيط للموظفين');
    const c = cfgOf(code); if (!c.found) throw nf();
    return send(res, 200, c), true;
  }
  if (method === 'PUT' || method === 'POST') {
    // ٣١ ديسمبر ٢٠٢٦: إعدادات التقسيط بتتكتب من الإدارة/المالية بس — العميل مابيفتحش تقسيط بنفسه
    if (!WRITE_ROLES.includes(u.role)) throw forbid('فتح التقسيط أو تعديل قواعده للمالية/الإدارة بس');
    const b = await readBody(req);
    const r = set(code, b, u);
    return send(res, 200, r), true;
  }
  throw bad('طريقة غير مدعومة');
}

module.exports = { ensure, cfgOf, set, route, WRITE_ROLES, READ_ROLES };
