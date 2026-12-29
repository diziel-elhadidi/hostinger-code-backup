// CLIENT-SIGNUP-PENDING-CAN-ORDER — حساب جديد «بانتظار المراجعة»: بيدخل ويقدر يعمل أول طلب، مفيش «موقوف»
// node test/CLIENT-SIGNUP-PENDING-CAN-ORDER.test.js
const H = require('./_evharness').boot('signup-pending-order');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
const cookieOf = (r) => { const sc = r.headers['set-cookie'] || r.headers['Set-Cookie'] || []; const arr = Array.isArray(sc) ? sc : [sc]; return arr.map(c => String(c).split(';')[0]).join('; '); };
(async () => {
  try {
    const phone = '01001116661', pw = 'Abc12345';
    const su = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل مراجعة', phone, password: pw, client_class: 'فرد', accept_terms: true } });
    ok(su.status === 200 || su.status === 201, '١) التسجيل نجح', su.status + ' ' + String(su.body).slice(0, 90));
    const lg = await H.call('POST', '/api/login', { headers: { 'x-app-area': 'client' }, body: { username: phone, password: pw, remember: 1 } });
    ok(lg.status === 200, '٢) الحساب الجديد بيدخل على طول', lg.status + ' ' + String(lg.body).slice(0, 90));
    const ck = cookieOf(lg);
    ok(/csid=/.test(ck), '٣) الجلسة اتعملت (csid)', ck.slice(0, 60));
    const me = await H.call('GET', '/api/portal/me', { cookie: ck });
    ok(me.status === 200, '٤) /api/portal/me بيفتح للعميل الجديد', me.status + ' ' + String(me.body).slice(0, 120));
    const body = String(me.body || '');
    ok(!/موقوف/.test(body), '٥) مفيش «موقوف» في رد الحساب الجديد', body.slice(0, 120));
    ok(/بانتظار/.test(body), '٦) الحالة «بانتظار…» ظاهرة في الرد', (body.match(/بانتظار[^",]{0,30}/) || [''])[0]);
    const ord = await H.call('POST', '/api/portal/requests', { cookie: ck, headers: { 'content-length': '400' }, body: { truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 10 } });
    ok(ord.status !== 403, '٧) العميل الجديد مش ممنوع يعمل أول طلب', ord.status + ' ' + String(ord.body).slice(0, 110));
    ok(!/موقوف/.test(String(ord.body || '')), '٨) مفيش رد «موقوف» عند الطلب', '');
  } catch (e) { fail++; console.log('FAIL استثناء: ' + (e && e.message)); }
  console.log('\nCLIENT-SIGNUP-PENDING-CAN-ORDER: ' + pass + ' ok / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
