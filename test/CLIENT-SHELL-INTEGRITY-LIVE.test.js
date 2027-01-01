'use strict';
// ============================================================================
// CLIENT-SHELL-INTEGRITY-LIVE — نفس فحوصات CLIENT-SHELL-INTEGRITY بس على الـHTML
//   اللي السيرفر بيرجّعه فعلًا (/client/). الملف المحلي والمنشور اختلفوا، واللي
//   المستخدم بياخده هو الحكم.
//   شبكة مش متاحة أو رد مش HTML (بوابة IP) ⇒ SKIP (خروج ٠) مش فشل.
//   التشغيل: node test/CLIENT-SHELL-INTEGRITY-LIVE.test.js
// ============================================================================
const URL_ = process.env.DZ_SHELL_URL || 'https://test.diziel.app/client/';
const TIMEOUT = 15000;
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 200)))); };

(async () => {
  let html = '', why = '';
  try {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), TIMEOUT);
    const r = await fetch(URL_, { signal: ac.signal, headers: { 'X-Requested-With': 'app' } });
    clearTimeout(tm);
    const body = await r.text();
    if (!r.ok) why = 'HTTP ' + r.status + ' ' + body.slice(0, 60);
    else if (!/<html/i.test(body)) why = 'الرد مش HTML: ' + body.slice(0, 60);
    else html = body;
  } catch (e) { why = 'شبكة: ' + String(e && e.message || e).slice(0, 80); }

  if (!html) { console.log('SKIP CLIENT-SHELL-INTEGRITY-LIVE — ' + why); process.exit(0); }

  const count = (re) => (html.match(re) || []).length;
  t('١) </body> مرة واحدة', count(/<\/body>/g) === 1, count(/<\/body>/g) + ' مرة');
  t('٢) </html> مرة واحدة', count(/<\/html>/g) === 1, count(/<\/html>/g) + ' مرة');
  t('٣) <body> مرة واحدة', count(/<body[ >]/g) === 1, count(/<body[ >]/g) + ' مرة');
  const srcs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
  const dupes = Object.entries(srcs.reduce((a, s) => (a[s] = (a[s] || 0) + 1, a), {})).filter(([, n]) => n > 1);
  t('٤) كل <script src> فريد (' + srcs.length + ' سكريبت)', dupes.length === 0, dupes.slice(0, 4).map(([s, n]) => s + '×' + n).join(' · '));
  const bundle = srcs.filter((s) => /^\/app\.js(\?|$)/.test(s) || /^\/app\.[0-9a-f]{6,}\.js(\?|$)/.test(s));
  t('٥) الباندل الأساسي مرة واحدة', bundle.length === 1, bundle.join(' · ') || 'مفيش باندل');

  console.log('\nCLIENT-SHELL-INTEGRITY-LIVE: ' + pass + ' ✓ / ' + fail + ' ✗  (' + URL_ + ')');
  process.exit(fail ? 1 : 0);
})();
