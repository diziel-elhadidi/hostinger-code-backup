'use strict';
/* بند 147 — إعادة محاولة جوّه إنشاء النسخة الليلية: ٣ محاولات بفاصل ٣٠ ثانية.
   الموديول منفصل عن db عشان الاختبار يشتغل من غير قاعدة ولا envguard. */
const RETRY_TRIES = 3;
function retryGapMs() { const v = Number(process.env.DZ_BACKUP_RETRY_MS); return Number.isFinite(v) && v >= 0 ? v : 30000; }
const _sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function _audit(payload) {
  try { require('./db').audit('النظام', 'backup_auto_retry', 'settings', 'nightly', payload); } catch (e) { }
}
async function withRetry(label, fn) {
  let last = null;
  for (let i = 1; i <= RETRY_TRIES; i++) {
    try { return await fn(i); } catch (e) {
      last = e;
      _audit({ step: label, attempt: i, of: RETRY_TRIES, err: String((e && e.message) || e).slice(0, 160) });
      if (i < RETRY_TRIES) await _sleep(retryGapMs());
    }
  }
  const err = new Error('فشل بعد ' + RETRY_TRIES + ' محاولات في ' + label + ' — ' + String((last && last.message) || last));
  if (last && last.code) err.code = last.code;
  err.cause = last; err.attempts = RETRY_TRIES;
  throw err;
}
module.exports = { withRetry, retryGapMs, RETRY_TRIES };
