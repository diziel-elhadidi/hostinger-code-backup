'use strict';
// ============================================================================
// P40 · VENDOR-DATA-ISOLATION — عزل بيانات المزودين (API + PERM + TEST)
// سيرفر حقيقي في-العملية: مزود أ بيدخل بجلسته ويقرا مساراته — ممنوع يشوف أي أثر لمزود ب.
//   node test/VENDOR-DATA-ISOLATION.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('isolation');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mk = (code, name, phone) => {
  const { salt, hash } = D.hashPw(PW);
  D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)").run(code, name, 'مورد', 'نشط', 'معتمد');
  D.db.prepare("INSERT INTO users(username,role,party,active,name,salt,hash) VALUES(?,?,?,?,?,?,?)").run(phone, 'portal', code, 1, name, salt, hash);
  return phone;
};
const A = mk('SP-I1', 'مزود أ', '01001119551');
const B = mk('SP-I2', 'مزود ب', '01001119552');

const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const PROBES = ['/api/portal/home', '/api/portal/operations', '/api/portal/offers', '/api/portal/accounts', '/api/portal/settlements', '/api/portal/map', '/api/portal/fleet', '/api/portal/docs', '/api/portal/requests', '/api/portal/quotes'];
const B_MARKS = /SP-I2|مزود ب|01001119552/;

server.listen(0, '127.0.0.1', async () => {
  try {
    const lg = await call('POST', '/api/login', { body: { username: A, password: PW } });
    const ck = cookieOf(lg);
    ok(lg.status === 200 && !!ck, '١) دخول مزود أ بجلسة حقيقية', lg.status);

    let checked = 0; const leaked = []; const alive = [];
    for (const p of PROBES) {
      const r = await call('GET', p, { cookie: ck });
      if (r.status !== 200) continue;
      checked++; alive.push(p);
      const body = String(r.body || '');
      if (B_MARKS.test(body)) leaked.push(p);
    }
    ok(checked >= 1, '٢) مسارات مزود شغالة اتفحصت فعلاً', 'checked=' + checked + ' ' + JSON.stringify(alive));
    ok(leaked.length === 0, '٣) ولا مسار منهم سرّب أي أثر لمزود ب (كود/اسم/موبايل)', 'leaked=' + JSON.stringify(leaked));

    // ٤) الهوم بيقول هو مين — الطرف الصح
    const home = await call('GET', '/api/portal/home', { cookie: ck });
    let j = {}; try { j = JSON.parse(String(home.body || '{}')); } catch (e) { }
    ok(j && j.party && j.party.code === 'SP-I1', '٤) /api/portal/home بيعلن طرف مزود أ نفسه', JSON.stringify(j.party));
    ok(j && j.kind === 'supplier', '٥) نوع الحساب supplier', String(j.kind));

    // ٦) الاتجاه التاني: مزود ب بيشوف نفسه هو كمان
    const lgB = await call('POST', '/api/login', { body: { username: B, password: PW } });
    const homeB = await call('GET', '/api/portal/home', { cookie: cookieOf(lgB) });
    let jb = {}; try { jb = JSON.parse(String(homeB.body || '{}')); } catch (e) { }
    ok(jb && jb.party && jb.party.code === 'SP-I2', '٦) مزود ب بيشوف طرفه هو (SP-I2) مش طرف أ', JSON.stringify(jb.party));

    // ٧) من غير جلسة: مفيش أي بيانات
    const anon = await call('GET', '/api/portal/home', {});
    ok(anon.status === 401, '٧) من غير جلسة ⇒ ٤٠١', anon.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-DATA-ISOLATION pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
