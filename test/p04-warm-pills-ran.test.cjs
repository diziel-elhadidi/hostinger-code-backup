'use strict';
// WARM-PILLS-NEVER-RAN — تسخين عدّادات اللوحة عند الإقلاع عمره ما اشتغل.
//   العيب: `pillsBody` كانت معرّفة **جوه apiInner**، و`warmPillsBoot()` بتناديها من نطاق الموديول
//   ⇒ ReferenceError جوه try ⇒ الكاش بيفضل فاضي، وكل فتح للوحة بيحسب العدّادات من الأول.
//   الفحص: نشغّل السيرفر الحقيقي ونراقب console.error وقت الإقلاع + نقرا /api/pills.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const errs = [];
  const orig = console.error;
  console.error = function (...a) { try { errs.push(a.map(String).join(' ')); } catch (e) { } return orig.apply(console, a); };
  const s = await H.start('warm-pills');
  try {
    await H.sleep(1800);   // warmPillsBoot بيشتغل على setImmediate
    const bad = errs.filter((m) => /pillsBody is not defined|pillsBody/.test(m));
    ok('١) مفيش ReferenceError لـpillsBody وقت الإقلاع', bad.length === 0, bad.slice(0, 2).join(' | ').slice(0, 120));
    const r = await fetch(s.base + '/api/pills', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
    const txt = await r.text();
    ok('٢) /api/pills بيرد ٢٠٠', r.status === 200, 'status=' + r.status);
    let body = null; try { body = JSON.parse(txt); } catch (e) { body = null; }
    ok('٣) الرد فيه جسم (عدّادات)', !!body && typeof body === 'object', body ? Object.keys(body).slice(0, 6).join(',') : String(txt).slice(0, 60));
  } finally { console.error = orig; await s.close(); }
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
