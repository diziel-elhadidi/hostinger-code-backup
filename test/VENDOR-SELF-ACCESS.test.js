'use strict';
// ============================================================================
// P40 · VENDOR-SELF-ACCESS-DEAD-BRANCH — مساحة المزود /api/portal/vendor/*
// الفرع اللي بيسمح للمزود يقرا مستنداته كان كود ميت (الحارس العام بيرفض البوابة على vendor-admin).
// الفحص سلوكي: المزود بيشوف طرفه هو بس · الطرف بييجي من الجلسة مش من الـquery ·
// مساحة الموظف تفضل مقفولة عليه · ومساحة المزود مقفولة على الموظف.
//   node test/VENDOR-SELF-ACCESS.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vself');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VD = require(path.join(ROOT, 'vendordocs.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
const V1 = mkUser('01001119881', 'portal', 'SP-S1');
mkUser('ops1492', 'operations');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-S1','مزود ذاتي','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-S2','مزود تاني','مورد','نشط','معتمد')").run();
VD.setExpiry({ party: 'SP-S1', doc: 'السجل التجاري', expires_at: '2027-05-01' }, { role: 'admin', username: 'seed' });
VD.setExpiry({ party: 'SP-S2', doc: 'السجل التجاري', expires_at: '2027-09-09' }, { role: 'admin', username: 'seed' });

const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const login = async (u) => cookieOf(await call('POST', '/api/login', { body: { username: u, password: PW } }));

server.listen(0, '127.0.0.1', async () => {
  try {
    const ck = await login(V1);
    ok(!!ck, '١) دخول المزود بجلسة حقيقية', String(ck).slice(0, 16));

    const me = await call('GET', '/api/portal/vendor/me', { cookie: ck });
    let jm = {}; try { jm = JSON.parse(String(me.body || '{}')); } catch (e) { }
    ok(me.status === 200 && jm.party === 'SP-S1', '٢) /portal/vendor/me بيرجّع طرف المزود من الجلسة', me.status + ' ' + jm.party);
    ok(jm.suspended === false, '٣) المزود مش موقوف', String(jm.suspended));

    const docs = await call('GET', '/api/portal/vendor/docs', { cookie: ck });
    let jd = {}; try { jd = JSON.parse(String(docs.body || '{}')); } catch (e) { }
    const list = (jd.docs || []).map((d) => d.doc + '|' + d.expires_at);
    ok(docs.status === 200 && list.some((x) => x.startsWith('السجل التجاري|2027-05-01')), '٤) المزود بيقرا مستنداته هو (٢٠٠ + التاريخ بتاعه)', docs.status + ' ' + JSON.stringify(list));
    ok(!JSON.stringify(jd).includes('2027-09-09'), '٥) ومفيش أي أثر لمستندات مزود تاني في رده', JSON.stringify(list));

    // ٦) الطرف من الجلسة: محاولة تمرير طرف تاني بتتجاهل
    const spoof = await call('GET', '/api/portal/vendor/docs?party=SP-S2', { cookie: ck });
    let js2 = {}; try { js2 = JSON.parse(String(spoof.body || '{}')); } catch (e) { }
    ok(spoof.status === 200 && js2.party === 'SP-S1' && !JSON.stringify(js2).includes('2027-09-09'), '٦) تمرير party=SP-S2 في الـquery بيتجاهل — الرد فضل على طرفه', spoof.status + ' ' + js2.party);

    const roles = await call('GET', '/api/portal/vendor/roles', { cookie: ck });
    let jr = {}; try { jr = JSON.parse(String(roles.body || '{}')); } catch (e) { }
    ok(roles.status === 200 && jr.party === 'SP-S1' && Array.isArray(jr.roles), '٧) المزود بيشوف أدواره هو', roles.status + ' ' + JSON.stringify(jr.roles || []).slice(0, 60));

    // ٨) مساحة الموظف تفضل مقفولة على المزود
    const admin = await call('GET', '/api/vendor-admin/docs?party=SP-S1', { cookie: ck });
    ok(admin.status === 403, '٨) مساحة الموظف vendor-admin لسه مقفولة على المزود (٤٠٣)', admin.status);

    // ٩) ومساحة المزود مقفولة على الموظف
    const staffCk = await login('ops1492');
    const asStaff = await call('GET', '/api/portal/vendor/docs', { cookie: staffCk });
    ok(asStaff.status === 403, '٩) الموظف مايدخلش مساحة المزود (٤٠٣)', asStaff.status);

    // ١٠) حساب بوابة بلا طرف: مرفوض برسالة واضحة
    mkUser('01001119882', 'portal', null);
    const ckNo = await login('01001119882');
    const noParty = await call('GET', '/api/portal/vendor/me', { cookie: ckNo });
    ok(noParty.status === 403, '١٠) حساب بوابة بلا طرف مرفوض (٤٠٣)', noParty.status);

    // ١١) الإيقاف بيبان في نفس المساحة
    require(path.join(ROOT, 'vendorsuspend')).suspend({ party: 'SP-S1', reason: 'مستند منتهي' }, { role: 'admin', username: 'seed' });
    const me2 = await call('GET', '/api/portal/vendor/me', { cookie: ck });
    let jm2 = {}; try { jm2 = JSON.parse(String(me2.body || '{}')); } catch (e) { }
    ok(me2.status === 200 && jm2.suspended === true, '١١) المزود بيشوف إن استقباله موقوف', me2.status + ' ' + String(jm2.suspended));

    // ١٢) الكتابة من مساحة المزود مرفوضة
    const wr = await call('POST', '/api/portal/vendor/docs', { cookie: ck, body: { party: 'SP-S1', doc: 'السجل التجاري', expires_at: '2030-01-01' } });
    ok(wr.status === 403, '١٢) مساحة المزود للقراءة بس (٤٠٣ على الكتابة)', wr.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-SELF-ACCESS pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
