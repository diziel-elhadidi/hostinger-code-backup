'use strict';
// ============================================================================
// ERROR-REPORT-ACCEPTS-ANON + ERROR-REPORT-RATE-LIMITED (١ يناير ٢٠٢٧، أمر main)
//
// العيب: `POST /api/client-errors` كان بيرجع ٤٠١ «سجّل الدخول» — والمُبلّغ ده بيتنادى
// **لما الدخول يفشل**. يعني كل أخطاء شاشة الدخول والتسجيل (أهم شاشتين) كانت بتضيع.
//
// الإصلاح: المسار بيقبل من غير جلسة، بحدود صارمة (rate-limit بالـIP · حد للحجم · تنقية الحقول).
// الفحوص على السلوك: طلب من غير توكن ⇒ ٢٠٠ · وإغراق من نفس الـIP ⇒ الأغلبية مرفوضة.
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '0';
const H = require('./_evharness').boot('anonerr');
const D = H.D;
const rows = () => { try { return D.db.prepare("SELECT COUNT(*) c FROM client_errors WHERE kind='anon'").get().c; } catch (e) { return -1; } };

(async () => {
  // ---------- ١) من غير توكن ----------
  const r1 = await H.call('POST', '/api/client-errors', { body: { kind: 'anon', screen: '#/login', action: 'login', status: 401, message: 'فشل الدخول' } });
  H.ok('ERROR-REPORT-ACCEPTS-ANON: POST من غير توكن ⇒ ٢٠٠ مش ٤٠١', r1.status === 200, r1.status + ' ' + String(r1.body).slice(0, 90));
  H.ok('ERROR-REPORT-ACCEPTS-ANON: والصف اتسجل فعلًا', rows() === 1, rows());

  // ---------- ٢) التنقية: رسالة طويلة بتتقص، ومفيش حقول زيادة بتتكتب ----------
  const big = 'x'.repeat(2000);
  const r2 = await H.call('POST', '/api/client-errors', { body: { kind: 'anon', screen: big, action: big, message: big, status: 'abc', username: 'hacker', extra: 'y' } });
  H.ok('التنقية: الطلب الطويل بيتقبل', r2.status === 200, r2.status);
  const last = D.db.prepare("SELECT * FROM client_errors ORDER BY id DESC LIMIT 1").get() || {};
  H.ok('التنقية: screen ≤ ١٢٠ · action ≤ ١٦٠ · message ≤ ٣٠٠', String(last.screen || '').length <= 120 && String(last.action || '').length <= 160 && String(last.message || '').length <= 300, { s: String(last.screen || '').length, a: String(last.action || '').length, m: String(last.message || '').length });
  H.ok('التنقية: الحالة مش رقم ⇒ ٠ (مش NaN)', Number(last.status) === 0, last.status);
  H.ok('التنقية: username مابيتكتبش من جسم الطلب (مفيش انتحال)', last.username == null || String(last.username) === '', last.username);

  // ---------- ٣) الإغراق: ١٠٠ طلب من نفس الـIP ⇒ الأغلبية مرفوضة ----------
  let ok = 0, throttled = 0, other = 0;
  for (let i = 0; i < 100; i++) {
    const r = await H.call('POST', '/api/client-errors', { body: { kind: 'anon', screen: 'flood', message: 'flood ' + i } });
    let j = {}; try { j = JSON.parse(String(r.body)); } catch (e) { }
    if (r.status === 200 && j.throttled === true) throttled++; else if (r.status === 200) ok++; else other++;
  }
  H.ok('ERROR-REPORT-RATE-LIMITED: ١٠٠ طلب من نفس الـIP ⇒ الأغلبية مرفوضة', throttled > ok, { ok, throttled, other });

  // ---------- ٤) الضابط: المسار المسجّل لسه بيشتغل ----------
  const uid = H.user('er.user', 'admin'); const ck = H.sess(uid);
  const r4 = await H.call('POST', '/api/client-errors', { cookie: ck, body: { kind: 'api', screen: '#/home', action: 'x', status: 500, message: 'خطأ مسجل' } });
  H.ok('الضابط: المسار المسجّل لسه بيقبل (مش اتقفل)', r4.status === 200, r4.status + ' ' + String(r4.body).slice(0, 80));

  H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
})();
