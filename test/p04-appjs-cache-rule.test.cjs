'use strict';
// P04 · APPJS-CACHE-RULE-MISS — أي ملف اسمه ثابت ممنوع immutable وممنوع max-age > ٦٠٠.
// القياس: طلب HTTP حقيقي على /app.js (بـ?v= ومن غيره) و/style.css و/i18n-en.js،
//   + ETag قوي + إرجاع ٣٠٤ لما نبعت نفس الـETag.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };
const maxAge = (cc) => { const m = /max-age=(\d+)/.exec(cc || ''); return m ? +m[1] : null; };

(async () => {
  const s = await H.start('p04cache');
  const get = async (p, hdr) => { const r = await fetch(s.base + p, { headers: Object.assign({ cookie: s.cookie }, hdr || {}) }); const body = r.status === 304 ? '' : await r.text(); return { st: r.status, cc: r.headers.get('cache-control') || '', etag: r.headers.get('etag') || '', len: body.length }; };

  for (const p of ['/app.js', '/app.js?v=deadbeef99', '/style.css', '/style.css?v=deadbeef99', '/i18n-en.js']) {
    const r = await get(p);
    console.log('  (' + p + ': ' + r.st + ' cc=' + r.cc + ' etag=' + (r.etag || '—') + ')');
    ok(r.st === 200, p + ' بيتحمّل', 'status=' + r.st);
    ok(!/immutable/i.test(r.cc), p + ' مش immutable', 'cc=' + r.cc);
    const ma = maxAge(r.cc);
    ok(ma === null || ma <= 600, p + ' max-age ≤ ٦٠٠ أو بدونها', 'max-age=' + ma);
  }

  // ETag + ٣٠٤
  const a = await get('/app.js?v=deadbeef99');
  ok(!!a.etag, '/app.js?v= عنده ETag', a.etag);
  if (a.etag) {
    const b = await get('/app.js?v=deadbeef99', { 'if-none-match': a.etag });
    ok(b.st === 304, 'نفس الـETag ⇒ ٣٠٤ (المتصفح مش بينزّل تاني)', 'status=' + b.st);
    ok(b.etag === a.etag, 'الـETag ثابت مع نفس المحتوى', b.etag);
  }

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-cache — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
