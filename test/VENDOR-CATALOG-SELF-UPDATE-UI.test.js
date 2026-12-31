'use strict';
// ============================================================================
// P40 · VENDOR-CATALOG-SELF-UPDATE-UI — شاشة كتالوج المزود
// سلوكي: المزود بيضيف بنده هو · تغيير السعر بيدخل تدقيق · مزود تاني مايشوفش كتالوج غيره · الموظف بيشوف المستني.
//   node test/VENDOR-CATALOG-SELF-UPDATE-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vcatui');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
require(path.join(ROOT, 'vendorcatalog.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('01001119961', 'portal', 'SP-K1');
mkUser('01001119962', 'portal', 'SP-K2');
mkUser('ops1504', 'operations');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-K1','مزود كتالوج','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-K2','مزود تاني','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO vendor_catalog(party,item,price,stock,unit,status,updated_at,created_at) VALUES('SP-K1','رمل','500',100,'متر','معتمد','2026-12-20T09:00:00Z','2026-12-20T09:00:00Z')").run();
D.db.prepare("INSERT INTO vendor_catalog(party,item,price,stock,unit,status,updated_at,created_at) VALUES('SP-K2','زلط','700',50,'متر','معتمد','2026-12-20T09:00:00Z','2026-12-20T09:00:00Z')").run();

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'catalog.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'catalog.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/catalog.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(150);
  return { doc: dom.window.document, ck, login: lg.status };
}
const items = (doc) => Array.from(doc.querySelectorAll('[data-item]')).map((r) => r.getAttribute('data-item'));

server.listen(0, '127.0.0.1', async () => {
  try {
    const V = await open('01001119961');
    ok(V.login === 200 && V.ck, '١) دخول المزود بجلسة حقيقية', V.login);
    ok(items(V.doc).join(',') === 'رمل', '٢) الشاشة عرضت كتالوج المزود هو بس', items(V.doc).join(','));
    ok(!items(V.doc).includes('زلط'), '٣) ومفيش بند مزود تاني', items(V.doc).join(','));

    // ٤) تعديل سعر: بيدخل تدقيق
    V.doc.getElementById('item').value = 'رمل';
    V.doc.getElementById('price').value = '560';
    V.doc.getElementById('save').click();
    await wait(300);
    const row = D.db.prepare("SELECT price,new_price,status FROM vendor_catalog WHERE party='SP-K1' AND item='رمل'").get();
    ok(Number(row.price) === 500 && Number(row.new_price) === 560, '٤) السعر القديم فضل ٥٠٠ والجديد ٥٦٠ مستني تدقيق', JSON.stringify(row));
    ok(row.status !== 'معتمد', '٥) وحالة البند بقت مستنية تدقيق', row.status);

    // ٦) المزود مايشوفش كتالوج مزود تاني (الطرف من الجلسة)
    const other = await call('GET', '/api/portal/vendor/catalog?party=SP-K2', { cookie: V.ck });
    let jo = {}; try { jo = JSON.parse(String(other.body || '{}')); } catch (e) { }
    ok(other.status === 200 && jo.party === 'SP-K1' && !JSON.stringify(jo).includes('زلط'), '٦) تمرير party=SP-K2 بيتجاهل — الرد على طرفه', other.status + ' ' + jo.party);

    // ٧) الموظف بيشوف المستني تدقيق
    const opsCk = cookieOf(await call('POST', '/api/login', { body: { username: 'ops1504', password: PW } }));
    const pend = await call('GET', '/api/vendor-admin/catalog/pending', { cookie: opsCk });
    let jp = {}; try { jp = JSON.parse(String(pend.body || '{}')); } catch (e) { }
    ok(pend.status === 200 && (jp.rows || []).some((x) => x.item === 'رمل' && Number(x.new_price) === 560), '٧) تغيير السعر ظاهر في قايمة المستني تدقيق', pend.status + ' n=' + (jp.rows || []).length);

    // ٨) المزود مايشوفش قايمة المستني تدقيق
    const vPend = await call('GET', '/api/vendor-admin/catalog/pending', { cookie: V.ck });
    ok(vPend.status === 403, '٨) المزود ٤٠٣ على قايمة التدقيق', vPend.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-CATALOG-SELF-UPDATE-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
