'use strict';
// ============================================================================
// P40 · VENDOR-SUSPEND-UI — شاشة إيقاف المزود وإعادة تشغيله (صلاحيات)
// سلوكي: الإيقاف بلا سبب مرفوض · الإيقاف بسبب بيمنع الاستقبال · الإدارة بس · إعادة التشغيل بترجّعه.
//   node test/VENDOR-SUSPEND-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vsusui');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VS = require(path.join(ROOT, 'vendorsuspend.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('adm1499', 'admin');
mkUser('ops1499', 'operations');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-S9','مزود إيقاف','مورد','نشط','معتمد')").run();

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'suspend.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'suspend.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/suspend.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(30);
  return { doc: dom.window.document, ck, login: lg.status };
}

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('adm1499');
    ok(A.login === 200 && A.ck, '١) دخول الإدارة بجلسة حقيقية', A.login);

    A.doc.getElementById('party').value = 'SP-S9';
    A.doc.getElementById('check').click();
    await wait(120);
    ok(A.doc.querySelector('[data-state="active"]') && /شغال/.test(A.doc.getElementById('list').textContent), '٢) الشاشة بتقول إن المزود شغال', A.doc.getElementById('list').textContent.slice(0, 40));

    // ٣) إيقاف بلا سبب
    A.doc.getElementById('suspend').click();
    await wait(120);
    ok(VS.isSuspended('SP-S9') === false && /٥ حروف/.test(A.doc.getElementById('msg').textContent), '٣) إيقاف بلا سبب مرفوض والمزود فضل شغال', String(VS.isSuspended('SP-S9')));

    // ٤) إيقاف بسبب
    A.doc.getElementById('reason').value = 'شكاوى متكررة من العملاء';
    A.doc.getElementById('suspend').click();
    await wait(200);
    ok(VS.isSuspended('SP-S9') === true, '٤) الإيقاف بسبب ⇒ المزود بقى موقوف', String(VS.isSuspended('SP-S9')));
    ok(/موقوف/.test(A.doc.getElementById('list').textContent), '٥) والشاشة بقت بتعرض «موقوف»', A.doc.getElementById('list').textContent.slice(0, 40));

    // ٦) موظف التشغيل مايوقفش
    const opsCk = cookieOf(await call('POST', '/api/login', { body: { username: 'ops1499', password: PW } }));
    const opsTry = await call('POST', '/api/vendor-admin/suspensions', { cookie: opsCk, body: { party: 'SP-S9', reason: 'محاولة من التشغيل' } });
    ok(opsTry.status === 403, '٦) موظف التشغيل مايوقفش مزود (٤٠٣)', opsTry.status);

    // ٧) إعادة التشغيل
    A.doc.getElementById('reason').value = 'اتفقنا على خطة تصحيح';
    A.doc.getElementById('lift').click();
    await wait(200);
    ok(VS.isSuspended('SP-S9') === false, '٧) إعادة التشغيل بترجّع المزود للشغل', String(VS.isSuspended('SP-S9')));
    ok(/شغال/.test(A.doc.getElementById('list').textContent), '٨) والشاشة بتعرض «شغال» تاني', A.doc.getElementById('list').textContent.slice(0, 40));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-SUSPEND-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
