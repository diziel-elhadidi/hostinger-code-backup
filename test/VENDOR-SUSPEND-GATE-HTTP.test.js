'use strict';
// ============================================================================
// P40 · VENDOR-SUSPEND-GATE — إثبات HTTP end-to-end (سيرفر حقيقي في-العملية، من غير بورت)
// مزود موقوف ⇒ ٤٠٣ بالرد الفعلي على /api/me · مسار مستثنى (logout) بيعدي · رفع الإيقاف ⇒ يرجع.
//   node test/VENDOR-SUSPEND-GATE-HTTP.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vsgatehttp');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VS = require(path.join(ROOT, 'vendorsuspend.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const { salt, hash } = D.hashPw(PW);
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)").run('SP-H1', 'مزود HTTP', 'مورد', 'نشط', 'معتمد');
D.db.prepare("INSERT INTO users(username,role,party,active,name,salt,hash) VALUES(?,?,?,?,?,?,?)").run('01001119444', 'portal', 'SP-H1', 1, 'مزود HTTP', salt, hash);

const cookieOf = (r) => {
  const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']);
  const arr = Array.isArray(sc) ? sc : (sc ? [sc] : []);
  return arr.map((x) => String(x).split(';')[0]).join('; ');
};

server.listen(0, '127.0.0.1', async () => {
  try {
    // ١) دخول حقيقي لمزود
    const lg = await call('POST', '/api/login', { body: { username: '01001119444', password: PW } });
    const ck = cookieOf(lg);
    ok(lg.status === 200 && !!ck, '١) دخول المزود بيرد ٢٠٠ وبيدّي جلسة', lg.status + ' ' + String(lg.body).slice(0, 120));

    // ٢) قبل الإيقاف: المسارات شغالة — بنسجّل اللي بيرد ٢٠٠ فعلاً عشان نطالبه يبقى ٤٠٣ بعد الإيقاف
    const PROBES = ['/api/portal/home', '/api/portal/offers', '/api/portal/trucks', '/api/load-board', '/api/me'];
    const alive = [];
    for (const p of PROBES) { const r = await call('GET', p, { cookie: ck }); if (r.status === 200) alive.push(p); }
    ok(alive.length >= 1, '٢) مسارات المزود شغالة قبل الإيقاف', 'alive=' + JSON.stringify(alive));

    // ٣) إيقاف حقيقي عبر الكود
    VS.suspend({ party: 'SP-H1', reason: 'مستندات منتهية — HTTP' }, { role: 'admin', username: 'qa.admin' });

    // ٤) الرد الفعلي: كل مسار كان شغال بقى ٤٠٣
    let blocked = 0, first = null;
    for (const p of alive) { const r = await call('GET', p, { cookie: ck }); if (r.status === 403) blocked++; if (!first) first = r; }
    ok(blocked === alive.length, '٣) كل المسارات اللي كانت ٢٠٠ بقت ٤٠٣ (' + alive.length + ' مسار)', 'blocked=' + blocked + '/' + alive.length);
    ok(first && first.json && first.json.code === 'VENDOR_SUSPENDED', '٤) الرد فيه code=VENDOR_SUSPENDED', JSON.stringify(first && first.json).slice(0, 160));
    ok(/مستندات منتهية/.test(String((first && first.json && first.json.error) || '')), '٥) الرد فيه سبب الإيقاف');

    // ٦) مسار مستثنى بيعدي (الخروج)
    const out = await call('POST', '/api/logout', { cookie: ck, body: {} });
    ok(out.status === 200, '٧) الخروج مسموح للموقوف (٢٠٠)', out.status);

    // ٧) رفع الإيقاف ⇒ يرجع
    VS.lift({ party: 'SP-H1', reason: 'اتجددت' }, { role: 'admin', username: 'qa.admin' });
    const lg2 = await call('POST', '/api/login', { body: { username: '01001119444', password: PW } });
    const ck2 = cookieOf(lg2);
    let backOk = 0;
    for (const p of alive) { const r = await call('GET', p, { cookie: ck2 }); if (r.status === 200) backOk++; }
    ok(backOk === alive.length, '٨) بعد رفع الإيقاف كل المسارات رجعت ٢٠٠ (' + alive.length + ')', 'ok=' + backOk + '/' + alive.length);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-SUSPEND-GATE-HTTP pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
