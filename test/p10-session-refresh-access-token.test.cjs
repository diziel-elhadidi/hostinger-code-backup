'use strict';
// P10 · SESSION-REFRESH-NO-ACCESS-TOKEN
// الادعاء: تجديد الجلسة (/api/auth/refresh) بيرجّع refresh_token جديد بس، ومش بيرجّع access token،
// فالتطبيق (اللي بيبعت Authorization: Bearer) بيقع بعد نص ساعة.
// القياس: سيرفر حقيقي + دخول حقيقي + نداء التجديد الحقيقي، وبنقرا الرد الفعلي.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10refresh');
  const post = async (p, body, hdr) => {
    const r = await fetch(s.base + p, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app' }, hdr || {}), body: JSON.stringify(body) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { }
    return { st: r.status, j, t: t.slice(0, 300) };
  };
  const login = await post('/api/login', { username: 'melhadidi', password: s.password });
  ok(login.st === 200, 'الدخول نجح', 'status=' + login.st + ' ' + login.t);
  const rt = login.j && login.j.refresh_token;
  ok(!!rt, 'الدخول بيرجّع refresh_token', String(rt).slice(0, 12));

  const ref = await post('/api/auth/refresh', { refresh_token: rt });
  ok(ref.st === 200, 'نداء التجديد نجح', 'status=' + ref.st + ' ' + ref.t);
  const body = (ref.j || {});
  ok(!!body.refresh_token, 'التجديد بيرجّع refresh_token جديد', Object.keys(body).join(','));

  // العيب: مفيش access token في الرد
  const hasAccess = !!(body.access_token || body.token);
  ok(hasAccess, 'التجديد بيرجّع access token (Bearer) — ده اللي التطبيق محتاجه', 'مفاتيح الرد: ' + Object.keys(body).join(',') + ' | ' + JSON.stringify(body).slice(0, 160));

  // إثبات إن السيرفر فعلًا بيقبل Bearer: التوكن اللي رجع من الدخول (لو موجود) لازم يشتغل
  const bearer = (login.j && (login.j.access_token || login.j.token)) || '';
  if (bearer) {
    const me = await fetch(s.base + '/api/meta', { headers: { authorization: 'Bearer ' + bearer, 'x-requested-with': 'app' } });
    ok(me.status === 200, 'السيرفر بيقبل Authorization: Bearer', 'status=' + me.status);
  } else {
    console.log('  (الدخول نفسه مبيرجّعش access token — فالمسار اللي المفروض يتجدد مش موجود أصلًا)');
  }

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-refresh — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
