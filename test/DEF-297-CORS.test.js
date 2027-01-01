'use strict';
// ============================================================================
// test/DEF-297-CORS.test.js — CORS لتطبيق السواق/البوابة
// الأصل المسجّل ⇒ ٢٠٤ + هيدرز كاملة · أصل غريب ⇒ ٤٠١ (مش يفتح) · بلا أصل ⇒ عادي.
//   node test/DEF-297-CORS.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('cors297');
const ok = H.ok;
const D = H.D;
const GOOD = 'https://dashboard.diziel.app';
const BAD = 'https://attacker.example';

const hdr = (r, k) => { const h = r.headers || {}; return h[k] || h[k.toLowerCase()] || h[k.toUpperCase()]; };

D.db.prepare("INSERT INTO settings (k,v) VALUES ('app_cors_origins',?)").run(GOOD);
try { D.bump(); } catch (e) { }

(async () => {
  // (١) أصل مسجّل + preflight ⇒ ٢٠٤ وهيدرز كاملة
  const pre = await H.call('OPTIONS', '/api/driver/home', { headers: { origin: GOOD, 'access-control-request-method': 'GET' } });
  ok(pre.status === 204, 'أصل مسجّل: OPTIONS ⇒ ٢٠٤', JSON.stringify({ status: pre.status }));
  ok(hdr(pre, 'Access-Control-Allow-Origin') === GOOD, 'الرد فيه Access-Control-Allow-Origin = الأصل نفسه (مش *)', hdr(pre, 'Access-Control-Allow-Origin'));
  ok(String(hdr(pre, 'Access-Control-Allow-Credentials')) === 'true', 'Credentials مسموحة للأصل المسجّل', hdr(pre, 'Access-Control-Allow-Credentials'));
  const ah = String(hdr(pre, 'Access-Control-Allow-Headers') || '').toLowerCase();
  ok(ah.includes('authorization') && ah.includes('content-type') && ah.includes('idempotency-key'), 'Allow-Headers فيها authorization وcontent-type وidempotency-key', ah.slice(0, 120));

  // (٢) أصل غريب ⇒ ٤٠١ ومفيش هيدر سماح
  const bad = await H.call('OPTIONS', '/api/driver/home', { headers: { origin: BAD } });
  ok(bad.status === 401, 'أصل غريب: OPTIONS ⇒ ٤٠١ (مش ٢٠٤ ومش فتح)', JSON.stringify({ status: bad.status }));
  ok(!hdr(bad, 'Access-Control-Allow-Origin'), 'أصل غريب مابياخدش Access-Control-Allow-Origin خالص', hdr(bad, 'Access-Control-Allow-Origin') || null);

  // (٣) بلا أصل ⇒ الطلب العادي زي ما هو (مفيش CORS أصلاً)
  const plain = await H.call('GET', '/api/version', {});
  ok(plain.status === 200, 'من غير أصل: الطلب العادي شغال (٢٠٠)', plain.status);

  // (٤) مسار مش تابع للتطبيقات: أصل غريب مايفتحش CORS عليه
  const other = await H.call('OPTIONS', '/api/offers', { headers: { origin: GOOD } });
  ok(other.status !== 204 || !hdr(other, 'Access-Control-Allow-Origin'), 'CORS مقصور على مسارات التطبيقات (مش كل الـAPI)', JSON.stringify({ status: other.status }));

  // (٥) مفيش * في أي رد
  ok(hdr(pre, 'Access-Control-Allow-Origin') !== '*', 'مفيش * في أي هيدر CORS', hdr(pre, 'Access-Control-Allow-Origin'));

  H.done();
})();
