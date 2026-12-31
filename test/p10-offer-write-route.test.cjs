'use strict';
// P10 · OFFER-WRITE-PATCH-404 — «كتابة العرض بترجع 404 — مسار التعديل ناقص»
// القياس: بنضرب PUT على /api/offers/<كود> بنفس الجلسة، وبنقارن الرد برد مسار مش موجود خالص.
// لو الردين متطابقين ⇒ المسار نفسه مش مسجّل (عيب). لو الرد مختلف (زي «العرض مش موجود») ⇒ المسار موجود.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10offer');
  const put = async (p, body) => {
    const r = await fetch(s.base + p, { method: 'PUT', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(body || {}) });
    const t = await r.text();
    return { st: r.status, t: t.slice(0, 300) };
  };
  const real = await put('/api/offers/OFF-NOPE-1', { note: 'x' });
  const bogus = await put('/api/no-such-route-xyz', { note: 'x' });
  console.log('  (offers=' + real.st + ' ' + real.t.slice(0, 90) + ')');
  console.log('  (bogus=' + bogus.st + ' ' + bogus.t.slice(0, 90) + ')');
  const sameBody = real.t.replace(/\s+/g, '') === bogus.t.replace(/\s+/g, '');
  ok(!(real.st === bogus.st && sameBody), 'مسار تعديل العرض موجود (رد مختلف عن مسار وهمي)', 'offers=' + real.st + ' bogus=' + bogus.st + ' same=' + sameBody);
  ok(!/^Not found$/i.test(real.t.trim()), 'مش بيرجع «Not found» العام', real.t.slice(0, 60));
  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-offer-write — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
