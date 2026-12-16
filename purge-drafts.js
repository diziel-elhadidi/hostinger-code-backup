// TEST-FILTER-ALL: وظيفة تنضيف دورية بتقرا وتحذف المسودات القديمة — مش قراءة لمستخدم.
// تنضيف مسودات طلبات النقل الأقدم من N يوم (تليجرام 67459358). بيرجّع عدد اللي اتمسح ويسجّله في الـaudit.
module.exports = function purgeDrafts(days) {
  const D = require('./db');
  days = Number(days || 7); const cut = Date.now() - days * 86400000;
  const rows = D.db.prepare("SELECT code, created_at FROM offers WHERE status='مسودة'").all();
  const old = rows.filter((r) => { const t = Date.parse(String(r.created_at || '').replace(' ', 'T')); return Number.isFinite(t) && t < cut; });
  for (const r of old) { try { const h = require('./credit-holds').byOffer(r.code); if (h) require('./credit-holds').release(h.offer_id, 'deleted', 'system'); } catch (e) { } D.db.prepare('DELETE FROM offers WHERE code=?').run(r.code); }
  try { D.audit('system', 'purge_drafts', 'offers', null, { count: old.length, older_than_days: days, codes: old.map((r) => r.code) }); } catch (e) {}
  return old.length;
};
