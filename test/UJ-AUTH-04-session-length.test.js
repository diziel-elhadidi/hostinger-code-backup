'use strict';
// UJ-AUTH-04 — «مدة الجلسة ٣٦٥ يوم / ٣٠ يوم» (١ يناير ٢٠٢٧ · فرع instinct/uj-stage1-auth)
// الحالة: متحقق — الكود سليم. التيست ده دليل سلوكي على الدخول الحقيقي:
// جهاز جديد ⇒ كوكي جلسة ٣٠ يوم، ونفس الجهاز (did معروف) ⇒ ٣٦٥ يوم. مفيش خروج تلقائي وهو شغال.
const H = require('./_evharness').boot('ujauth04');

(async () => {
  const uname = 'qa.sess04';
  const uid = H.user(uname, 'operations', { email: 'qa.sess04@diziel.app', email_verified: 1 });
  const pw = 'pw-' + uname;   // الهارنس بيعمل الهاش من 'pw-' + name

  const maxAgeOf = (ck, name) => {
    const m = String(ck || '').match(new RegExp('(?:^|[,\\s])' + name + '=[^;]*;?[^,]*?Max-Age=(\\d+)'));
    return m ? Number(m[1]) : null;
  };
  const cookiesOf = (r) => [].concat(r.headers['set-cookie'] || r.headers['Set-Cookie'] || []).join(', ');

  // ١) جهاز جديد (مفيش did) ⇒ ٣٠ يوم
  const r1 = await H.call('POST', '/api/login', { body: { username: uname, password: pw } });
  const ck1 = cookiesOf(r1);
  H.ok('UJ-AUTH-04 · الدخول نجح من جهاز جديد', r1.status === 200 && /sid=/.test(ck1), 'status ' + r1.status + ' · ' + String(r1.body).slice(0, 140));
  const newDays = Math.round((maxAgeOf(ck1, 'sid') || 0) / 86400);
  H.ok('UJ-AUTH-04 · جهاز جديد ⇒ جلسة ٣٠ يوم', newDays === 30, 'Max-Age = ' + maxAgeOf(ck1, 'sid') + ' ثانية (' + newDays + ' يوم)');
  H.ok('UJ-AUTH-04 · الجهاز نفسه بيتسجل (كوكي did) للاستخدام الجاي', /did=[a-f0-9]{32}/.test(ck1), ck1.slice(0, 120));

  // ٢) نفس الجهاز (did معروف) ⇒ ٣٦٥ يوم
  const did = (ck1.match(/did=([a-f0-9]{32})/) || [])[1];
  H.ok('UJ-AUTH-04 · did اتقرا من رد الدخول', !!did, String(did));
  const r2 = await H.call('POST', '/api/login', { body: { username: uname, password: pw }, headers: { cookie: 'did=' + did } });
  const ck2 = cookiesOf(r2);
  H.ok('UJ-AUTH-04 · الدخول نجح من جهاز معروف', r2.status === 200 && /sid=/.test(ck2), 'status ' + r2.status + ' · ' + String(r2.body).slice(0, 140));
  const knownDays = Math.round((maxAgeOf(ck2, 'sid') || 0) / 86400);
  H.ok('UJ-AUTH-04 · جهاز معروف ⇒ جلسة ٣٦٥ يوم', knownDays === 365, 'Max-Age = ' + maxAgeOf(ck2, 'sid') + ' ثانية (' + knownDays + ' يوم)');

  // ٣) مفيش جلسة أقصر بالغلط: الجلسة المتخزنة فعلًا بصلاحية ٣٦٥ يوم من لحظة الدخول
  const row = H.db.prepare('SELECT expires FROM sessions WHERE user_id=? ORDER BY expires DESC LIMIT 1').get(uid) || {};
  const storedDays = row.expires ? Math.round((Number(row.expires) - Date.now()) / 86400000) : null;
  H.ok('UJ-AUTH-04 · الجلسة المتخزنة بصلاحية سنة', storedDays !== null && storedDays >= 360, 'الأيام الباقية: ' + storedDays);

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
