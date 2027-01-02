'use strict';
// ============================================================================
// creditallowed.js — بند الأجل: مقفول افتراضيًا، ويفتح بصلاحية من الأدمن
// قرار محمد ٢ يناير ٢٠٢٧: «اقفل بند الأجل، يفتح بصلاحية من الأدمن.»
//
// القاعدة:
//  • كل عميل `credit_allowed = 0` افتراضيًا ⇒ ممنوع أي آجل (تقسيط · تأخير مستحقات · موافقة استثنائية).
//  • الأدمن/التنفيذي بس هو اللي يفعّلها، والتفعيل بيتسجل: مين · امتى · قبل/بعد · في سجل التدقيق.
//  • حد الائتمان بيفضل زي ما هو (افتراضي صفر) وبيتحدد للعميل المصرّح له.
//  • الصلاحية **بوابة إضافية**: العميل المصرّح له لسه بيتقفل بحدّه الائتماني لو الحد صفر.
// ============================================================================

const D = require('./db');
const WHO_CAN = ['admin', 'executive'];

function ensure() {
  try { D.db.exec('ALTER TABLE parties ADD COLUMN credit_allowed INTEGER DEFAULT 0'); } catch (e) { /* موجود */ }
}
ensure();

function roleOf(u) {
  try { const v = require('./roles').view(u); return String((v && v.role) || (u && u.role) || ''); } catch (e) { return String((u && u.role) || ''); }
}

function isAllowed(code) {
  const c = String(code || '').trim();
  if (!c) return false;
  try { const r = D.db.prepare('SELECT credit_allowed FROM parties WHERE code=?').get(c); return !!(r && Number(r.credit_allowed) === 1); } catch (e) { return false; }
}

// التفعيل/الإلغاء — الأدمن بس، وبسجل تدقيق
function set(code, allowed, u, reason) {
  const c = String(code || '').trim();
  if (!c) { const e = new Error('كود العميل مطلوب.'); e.status = 400; throw e; }
  const role = roleOf(u);
  if (!WHO_CAN.includes(role)) {
    const e = new Error('تفعيل الآجل للأدمن والتنفيذي بس — دورك «' + (role || 'غير معروف') + '».');
    e.status = 403; e.code = 'CREDIT_ALLOWED_ADMIN_ONLY'; throw e;
  }
  const p = D.db.prepare('SELECT code, credit_allowed FROM parties WHERE code=?').get(c);
  if (!p) { const e = new Error('العميل ' + c + ' مش موجود.'); e.status = 404; e.code = 'PARTY_NOT_FOUND'; throw e; }
  const before = Number(p.credit_allowed) === 1;
  const after = !!allowed;
  D.db.prepare('UPDATE parties SET credit_allowed=? WHERE code=?').run(after ? 1 : 0, c);
  const by = String((u && (u.username || u.name)) || 'system');
  try {
    D.audit(by, 'credit_allowed_set', 'parties', c, { before, after, reason: reason ? String(reason).slice(0, 300) : null });
  } catch (e) { /* التدقيق مايوقفش — لكن بيتسجل في auditfail */ try { require('./auditfail').write({ action: 'credit_allowed_set', entity: 'parties', entity_id: c, username: by, detail: { before, after, reason: reason || null } }); } catch (e2) { /* مفيش */ } }
  return { ok: true, code: c, before, after };
}

module.exports = { WHO_CAN, ensure, roleOf, isAllowed, set };
