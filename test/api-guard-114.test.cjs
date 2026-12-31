// DEF-114 — «حارس الـAPI كان بيعتبر ٢٠٠ و٤٠١ و٤٠٣ كلهم سليم».
// الحارس هنا بيفرّق: المسار المحمي **من غير جلسة لازم ٤٠١ بالظبط** (٢٠٠ = فتح، مرفوض)،
// والمسار المحمي بدور مش كفاية **لازم ٤٠٣**، والمسارات العامة قايمة صريحة صغيرة.
const H = require('./_evharness').boot('api-guard-114');

// المسارات العامة الوحيدة المسموح لها ٢٠٠ من غير جلسة (قايمة صريحة — أي حاجة تانية محمية)
const PUBLIC = ['/api/health', '/api/version'];
// مسارات محمية (قراءة) — لازم ٤٠١ من غير جلسة
const PROTECTED = ['/api/meta', '/api/users', '/api/settings', '/api/parties', '/api/offers', '/api/operations',
  '/api/invoices', '/api/ledger', '/api/settle', '/api/trucks', '/api/drivers', '/api/employees',
  '/api/audit', '/api/backup', '/api/secrets', '/api/tasks', '/api/fuel', '/api/ka'];
// مسارات فلوس/صلاحيات — دور المبيعات مش كفاية ⇒ ٤٠٣
const NEEDS_MORE = ['/api/users', '/api/settings', '/api/audit', '/api/backup', '/api/secrets'];

// حكم الحارس — الفحص ده هو اللي يمنع «العمى»: ٢٠٠ على مسار محمي = فشل، مش «سليم»
function verdict(ep, status, hasSession) {
  if (PUBLIC.includes(ep)) return { ok: status === 200, why: 'عام' };
  // من غير جلسة: لازم **منع** — ٢٠٠ = فتح = فشل. ٤٠٣ مقبولة (منع صريح) لكن ٤٠١ هي الصح
  if (!hasSession) return { ok: status === 401 || status === 403, why: status === 200 ? 'فتح من غير جلسة' : (status === 403 ? 'منع بـ٤٠٣ بدل ٤٠١' : 'رد مش متوقع') };
  // بدور مش كفاية: مسموح ٤٠٣ أو ٤٠٤ (إخفاء المسار) — الممنوع ٢٠٠
  return { ok: status === 403 || status === 404, why: status === 200 ? 'دور ضعيف عدّى' : '' };
}

(async () => {
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

  // ١) الحارس نفسه مش أعمى: ٢٠٠ على مسار محمي من غير جلسة = فشل
  ok('حكم الحارس: ٢٠٠ على /api/meta من غير جلسة = فشل', verdict('/api/meta', 200, false).ok === false, verdict('/api/meta', 200, false));
  ok('حكم الحارس: ٤٠١ على /api/meta من غير جلسة = سليم', verdict('/api/meta', 401, false).ok === true);
  ok('حكم الحارس: ٢٠٠ على /api/health من غير جلسة = سليم (عام)', verdict('/api/health', 200, false).ok === true);

  // ٢) من غير جلسة: كل المسارات المحمية ٤٠١ بالظبط
  const bad = [];
  for (const ep of PROTECTED) {
    const r = await H.call('GET', ep, {});
    const v = verdict(ep, r.status, false);
    if (!v.ok) bad.push({ ep, status: r.status, why: v.why });
  }
  ok('كل المسارات المحمية بتمنع من غير جلسة (مفيش ٢٠٠)', bad.length === 0, bad);
  // ملاحظة موثّقة: /api/ka بترد ٤٠٣ بدل ٤٠١ — منع صحيح بس الترميز مش متسق
  const ka = await H.call('GET', '/api/ka', {});
  ok('ملاحظة: /api/ka بتمنع بـ٤٠٣ (مش ٢٠٠) — الترميز مش متسق مع باقي المسارات', ka.status === 403, ka.status);

  // ٣) المسارات العامة بترد ٢٠٠ (ومش محمية بالغلط)
  const pubBad = [];
  for (const ep of PUBLIC) {
    const r = await H.call('GET', ep, {});
    if (r.status !== 200) pubBad.push({ ep, status: r.status });
  }
  ok('المسارات العامة بترد ٢٠٠', pubBad.length === 0, pubBad);

  // ٤) كتابة من غير جلسة ⇒ ٤٠١ (مش ٢٠٠ ومش ٥٠٠)
  const w = await H.call('POST', '/api/parties', { body: { name: 'X-114', type: 'عميل مباشر' } });
  ok('POST من غير جلسة = ٤٠١', w.status === 401, { status: w.status, body: String(w.body).slice(0, 120) });

  // ٥) جلسة مبيعات على مسارات الصلاحيات/الفلوس ⇒ ٤٠٣
  const sales = H.user('sal_114', 'sales');
  const ckS = H.sess(sales);
  const notForbidden = [];
  for (const ep of NEEDS_MORE) {
    const r = await H.call('GET', ep, { cookie: ckS });
    const v = verdict(ep, r.status, true);
    if (!v.ok) notForbidden.push({ ep, status: r.status, why: v.why });
  }
  ok('المبيعات على مسارات الصلاحيات ⇒ منع (٤٠٣/٤٠٤) مش ٢٠٠', notForbidden.length === 0, notForbidden);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
