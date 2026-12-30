'use strict';
/* بند 147 — إعادة محاولة جوّه إنشاء النسخة (٣ محاولات بفاصل) + رسالة فشل عربية.
   node test/backup-retry-147.test.cjs */
process.env.DZ_BACKUP_RETRY_MS = '0';
const R = require('../backupretry');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m); } }

(async () => {
  ok(R.RETRY_TRIES === 3, 'عدد المحاولات ٣');
  ok(R.retryGapMs() === 0, 'الفاصل بيتقرأ من البيئة (صفر في الاختبار)');

  let n1 = 0;
  const r1 = await R.withRetry('اختبار', async () => { n1++; return 'تم'; });
  ok(r1 === 'تم' && n1 === 1, 'نجاح من أول مرة = محاولة واحدة');

  let n2 = 0;
  const r2 = await R.withRetry('اختبار', async () => { n2++; if (n2 < 3) throw new Error('EACCES: مفيش صلاحية'); return 'تم'; });
  ok(r2 === 'تم' && n2 === 3, 'بتعيد لحد ما تنجح في التالتة');

  let n3 = 0, err = null;
  try { await R.withRetry('التشفير والكتابة', async () => { n3++; const e = new Error('ENOSPC: مساحة خلصت'); e.code = 'ENOSPC'; throw e; }); }
  catch (e) { err = e; }
  ok(n3 === 3, 'بتوقف بعد ٣ محاولات');
  ok(err && /فشل بعد 3 محاولات/.test(err.message), 'رسالة الفشل بتقول عدد المحاولات');
  ok(err && /التشفير والكتابة/.test(err.message), 'رسالة الفشل بتقول الخطوة');
  ok(err && err.code === 'ENOSPC', 'كود الخطأ محفوظ عشان التشخيص العربي يشتغل');
  ok(err && err.attempts === 3, 'عدد المحاولات متسجل على الخطأ');

  console.log('');
  console.log((fail ? 'FAILED' : 'PASSED') + ' — ' + pass + ' نجح · ' + fail + ' فشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL - استثناء غير متوقع: ' + ((e && e.message) || e)); process.exit(1); });
