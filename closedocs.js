'use strict';
// ============================================================================
// closedocs.js — مراجعة المستندات قبل الإقفال + أثر النزاع على الإقفال
// البنود: UJ-CLOSE-04-2 (اللي مش من ضمن بنود المنع) · UJ-DISP-10-1 (النزاع المفتوح مايمنعش الإقفال)
// ----------------------------------------------------------------------------
// القاعدتان:
//  • بنود المنع هي **بس** المستندات الإجبارية لنوع العربية (docsgate.requiredFor) —
//    أي مستند تاني بيتعرض في المراجعة كملاحظة، ومابيمنعش الإقفال.
//  • النزاع المفتوح **مابيمنعش الإقفال**. بيتعرض مع المهلة ويفضل مفتوح بعد الإقفال،
//    عشان الفاتورة والإقفال يمشوا والنزاع يتحل في مساره.
// قراءة بس: الموديول مابيقفلش ومابيعدّلش — بيقول «ينفع نقفل» ولا لأ وليه.
// ============================================================================

function D() { return require('./db'); }
function DG() { return require('./docsgate'); }

function opRow(code) {
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  try { return D().db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; }
}
function truckRow(code) {
  if (!code) return null;
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  try { return D().db.prepare('SELECT * FROM trucks WHERE code=?').get(String(code)) || null; } catch (e) { return null; }
}
function attachmentsOf(kind, code) {
  try { return D().db.prepare('SELECT id, kind, name, created_at FROM attachments WHERE entity=? AND ref_code=?').all(kind, String(code || '')); } catch (e) { return []; }
}

// المراجعة: بنود المنع الناقصة · المستندات اللي مش من بنود المنع · حالة النزاع · ينفع نقفل ولا لأ
function review(opCode) {
  const o = opRow(opCode);
  if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  const t = truckRow(o.truck);
  const required = t ? DG().requiredFor(t.type) : [];
  const atts = t ? attachmentsOf('trucks', t.code) : [];
  const kinds = [...new Set(atts.map((a) => String(a.kind || '').trim()).filter(Boolean))];
  const blocking = required.filter((k) => kinds.indexOf(k) < 0);
  const other = kinds.filter((k) => required.indexOf(k) < 0);
  const dispute = { open: !!o.dispute_open, deadline: o.dispute_deadline || null };
  return {
    op: o.code, truck: o.truck || null, truck_type: (t && t.type) || null, plate: (t && t.head_plate) || null,
    required, blocking, other,
    blocking_ar: blocking.length ? ('مستندات إجبارية ناقصة: ' + blocking.join('، ')) : '',
    other_ar: other.length ? ('مستندات إضافية (مش من بنود المنع — مابتوقفش الإقفال): ' + other.join('، ')) : '',
    dispute, dispute_ar: dispute.open ? ('فيه نزاع مفتوح' + (dispute.deadline ? ' — مهلته ' + String(dispute.deadline).slice(0, 10) : '') + ' — مابيمنعش الإقفال') : 'مفيش نزاع مفتوح',
    can_close: blocking.length === 0,
    why: blocking.length ? 'ناقص مستند إجباري: ' + blocking.join('، ') : '',
    at: new Date().toISOString()
  };
}

// بوابة الإقفال: بترفض بسبب المستندات الإجبارية بس — النزاع المفتوح مش سبب رفض
function assertClose(opCode) {
  const r = review(opCode);
  if (!r.can_close) {
    // 2026-12-21: warngate — off = نفس السلوك القديم بالحرف.
    const _g = require('./warngate').gate('closedocs', true, String(opCode || ''), { why: r.why });
    if (_g.ok === false) { const e = new Error(r.why); e.status = 400; e.code = 'DOCS_BLOCKING'; e.review = r; throw e; }
    return Object.assign({}, r, { mode: _g.mode, would_block: true });
  }
  return r;
}

async function route(ctx) {
  const { res, p, method, u, send, forbid, nf } = ctx;
  if (p[0] !== 'closedocs') return false;
  if (!u) throw forbid('يجب تسجيل الدخول');
  if (!['admin', 'executive', 'data', 'operations', 'accountant', 'fin_mgr'].includes(u.role)) throw forbid('مراجعة مستندات الإقفال للتشغيل والإدارة');
  if (p[1] === 'review' && p[2] && method === 'GET') return send(res, 200, review(decodeURIComponent(p[2]))), true;
  throw nf();
}

module.exports = { review, assertClose, route };
