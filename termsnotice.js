'use strict';
// termsnotice.js — OLD-CLIENT-TERMS-FIRST-LOGIN
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة 282561682 عبر main): «إشعار + موافقة. العميل القديم يشوف إشعار
// بالشروط الجديدة عند أول دخول، ومايقدمش طلب جديد غير بعد الموافقة. مش بوابة بتحبسه على الشاشة،
// ومش إشعار يعدي ويتنسي.»
//
// اللي كان موجود قبل كده: بوابة على إنشاء الطلب (server.js) + POST terms/accept + شاشة في التطبيق.
// اللي كان ناقص: **مفيش حاجة بتعلّم العميل القديم إن فيه إصدار جديد**. terms_need كان بيتحط وقت
// التسجيل بس، فالعميل اللي اتسجل قبل الشروط أو قبل الإصدار الجديد عمره ما شاف حاجة.
// هنا: عند الدخول بنقارن آخر إصدار وافق عليه العميل بالإصدار الحالي، ولو مختلف بيتعلّم terms_need=1
// (واللي بيوقف إنشاء الطلب من البوابة القائمة) + مسار terms/status بيرجّع الإشعار للتطبيق.
const D = require('./db');
const OB = require('./onboard');

const CLIENT_ROLES = ['portal', 'client'];

function currentVersion() { return String(OB.TERMS_VERSION || ''); }

function acceptedVersion(userId) {
  try {
    const r = D.db.prepare('SELECT version FROM terms_accept WHERE user_id=? ORDER BY id DESC LIMIT 1').get(Number(userId) || 0);
    return r ? String(r.version || '') : '';
  } catch (e) { return ''; }
}

function isClient(u) { return !!u && CLIENT_ROLES.includes(String(u.role || '')); }

// عميل آخر إصدار وافق عليه ≠ الإصدار الحالي (أو ماوافقش خالص) ⇒ محتاج إشعار وموافقة
function stale(u) { return isClient(u) && acceptedVersion(u.id) !== currentVersion(); }

// بيتنادى بعد نجاح الدخول: بيعلّم terms_need=1 (البوابة القائمة بتوقف إنشاء الطلب) وبيسجّل الإشعار
function flagStale(u) {
  if (!stale(u)) return false;
  try { D.db.prepare('UPDATE users SET terms_need=1 WHERE id=?').run(u.id); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'termsnotice.flagStale' }); } catch (e2) {} }
  try { D.audit(u.username, 'terms_notice_first_login', 'users', u.username, { version: currentVersion(), accepted: acceptedVersion(u.id) || null }); } catch (e) {}
  return true;
}

function noticeText(version) {
  return 'الشروط والأحكام اتحدّثت (إصدار ' + version + '). راجعها ووافق عليها قبل ما تقدّم طلب جديد.';
}

function status(u) {
  const v = currentVersion();
  const acc = acceptedVersion(u && u.id) || null;
  const need = !!u && (stale(u) || Number(u.terms_need) === 1);
  return {
    need: need,
    version: v,
    accepted_version: acc,
    url: OB.TERMS_URL,
    notice: need ? noticeText(v) : null,
    at: D.now(),
  };
}

module.exports = { currentVersion, acceptedVersion, isClient, stale, flagStale, status, noticeText, CLIENT_ROLES };
