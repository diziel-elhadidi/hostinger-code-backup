'use strict';
// بند 487 (2026-12-17، قرار محمد عبر main): السواق غير المعتمد يدخل ويستنى — المفتوح له: الدخول · SOS · تأكيد الموبايل · رفع مستنداته · شاشة حالة الطلب. أي حاجة تانية مقفولة.
const D = require('./db');
const OPEN_P0 = ['phone-verify', 'logout', 'meta', 'version', 'prefs', 'notifications'];
const OPEN_DRIVER = ['sos', 'me', 'profile-docs'];
function rowOf(u) {
  if (!u) return null;
  // DRIVER-SELF-APPROVAL (٣١ ديسمبر ٢٠٢٦): صف المتصل نفسه بيتقرا بتخطي فلتر التيست (forSelfRead) —
  // مش قايمة ومش عدّ: سواق is_test=1 معتمد كان بيتحسب «مستني اعتماد» وبيتقفل من /api/me كمان.
  const _self = (fn) => (D.forSelfRead ? D.forSelfRead(fn) : fn());
  try { if (String(u.party || '').trim()) { const r = D.db.prepare('SELECT approval FROM drivers WHERE code=?').get(String(u.party).trim()); if (r) return r; } } catch (e) {}
  try { return _self(() => D.db.prepare('SELECT approval FROM drivers WHERE user_id=?').get(u.id)) || null; } catch (e) { return null; }
}
function pending(u) { const r = rowOf(u); return !r || String(r.approval || '') !== 'معتمد'; }
function allowPath(p) {
  p = p || [];
  if (OPEN_P0.includes(p[0])) return true;
  if (p[0] === 'driver' && OPEN_DRIVER.includes(p[1])) return true;
  return false;
}
const MESSAGE = 'حسابك مستني اعتماد، ارفع مستنداتك وهنراجعها.';
module.exports = { pending, allowPath, rowOf, MESSAGE, OPEN_P0, OPEN_DRIVER };
