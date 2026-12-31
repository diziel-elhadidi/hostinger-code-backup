'use strict';
// ============================================================================
// P40 · VENDOR-VS-MERCHANT-ROLE-SPLIT-UI — شاشة أدوار الحساب (مزود/تاجر)
// jsdom على سيرفر حقيقي. سلوكي: الإدارة بتضيف/تشيل · آخر دور ممنوع يتشال · المزود مابيدخلش.
//   node test/VENDOR-VS-MERCHANT-ROLE-SPLIT-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vroleui');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
require(path.join(ROOT, 'vendorroles.js'));   // بينشئ account_role_links عند التحميل
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return D.db.prepare('SELECT id FROM users WHERE username=?').get(u).id; };
const ADMIN = mkUser('adm1493', 'admin');
const VID = mkUser('01001119891', 'portal', 'SP-R1');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-R1','مزود أدوار','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO account_role_links(user_id,party,role,set_by,at) VALUES(?,?,?,?,?)").run(VID, 'SP-R1', 'supplier', 'seed', '2026-12-01');

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'roles.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'roles.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/roles.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(30);
  return { doc: dom.window.document, ck, login: lg.status };
}
const roleRows = (doc) => Array.from(doc.querySelectorAll('[data-role-row]')).map((r) => r.getAttribute('data-role-row'));

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('adm1493');
    ok(A.login === 200 && A.ck, '١) دخول الإدارة بجلسة حقيقية', A.login);

    A.doc.getElementById('user').value = String(VID);
    A.doc.getElementById('party').value = 'SP-R1';
    A.doc.getElementById('show').click();
    await wait(120);
    ok(roleRows(A.doc).join(',') === 'supplier', '٢) الشاشة عرضت دور «مزود» للحساب', roleRows(A.doc).join(','));
    ok(/quote|fleet/.test(A.doc.body.textContent), '٣) وبتعرض صلاحيات الدور', A.doc.querySelector('#list').textContent.slice(0, 60));

    // ٤) إضافة دور تاجر
    A.doc.getElementById('role').value = 'merchant';
    A.doc.getElementById('assign').click();
    await wait(140);
    ok(roleRows(A.doc).sort().join(',') === 'merchant,supplier', '٤) إضافة دور «تاجر» من الشاشة', roleRows(A.doc).join(','));
    ok(!!D.db.prepare("SELECT 1 AS x FROM account_role_links WHERE user_id=? AND role='merchant'").get(VID), '٥) والدور اتسجل على السيرفر', 'ok');

    // ٦) إزالة دور: الأول مسموح، والتاني (آخر دور) مرفوض
    const merchantRow = Array.from(A.doc.querySelectorAll('[data-role-row]')).find((r) => r.getAttribute('data-role-row') === 'merchant');
    merchantRow.querySelector('[data-act="remove"]').click();
    await wait(140);
    ok(roleRows(A.doc).join(',') === 'supplier', '٦) إزالة دور «تاجر» شغالة', roleRows(A.doc).join(','));

    const supplierRow = Array.from(A.doc.querySelectorAll('[data-role-row]')).find((r) => r.getAttribute('data-role-row') === 'supplier');
    supplierRow.querySelector('[data-act="remove"]').click();
    await wait(140);
    ok(roleRows(A.doc).join(',') === 'supplier', '٧) إزالة آخر دور مرفوضة — الحساب فضل عليه دوره', roleRows(A.doc).join(','));
    ok(/آخر دور/.test(A.doc.getElementById('msg').textContent), '٨) والرسالة بتوضح السبب', A.doc.getElementById('msg').textContent.slice(0, 60));

    // ٩) المزود مابيدخلش شاشة الأدوار
    const V = await open('01001119891');
    const vRoles = await call('GET', '/api/vendor-admin/roles?user=' + VID, { cookie: V.ck });
    ok(vRoles.status === 403, '٩) سلوكيًا: المزود مايشوفش/يغيّرش أدوار (٤٠٣)', vRoles.status);
    const vAssign = await call('POST', '/api/vendor-admin/roles/assign', { cookie: V.ck, body: { user_id: VID, party: 'SP-R1', role: 'merchant' } });
    ok(vAssign.status === 403, '١٠) ومايضيفش دور لنفسه (٤٠٣)', vAssign.status);

    // ١١) الشاشة متقدمة من السيرفر
    const pg = await call('GET', '/vendor/roles.html', { cookie: A.ck });
    ok(pg.status === 200 && /أدوار الحساب/.test(String(pg.body)), '١١) السيرفر بيقدّم الشاشة', pg.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-VS-MERCHANT-ROLE-SPLIT-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
