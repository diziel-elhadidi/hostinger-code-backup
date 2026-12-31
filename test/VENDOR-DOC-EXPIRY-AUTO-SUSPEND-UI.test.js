'use strict';
// ============================================================================
// P40 · VENDOR-DOC-EXPIRY-AUTO-SUSPEND-UI — شاشة مستندات المزود والانتهاء
// jsdom على سيرفر حقيقي في-العملية. سلوكي: مين يشوف/يعدّل · المنتهي بيوقف الاستقبال.
//   node test/VENDOR-DOC-EXPIRY-AUTO-SUSPEND-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vdocsui');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VD = require(path.join(ROOT, 'vendordocs.js'));
const VS = require(path.join(ROOT, 'vendorsuspend.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
const STAFF = mkUser('ops1491', 'operations');
const VEND = mkUser('01001119772', 'portal', 'SP-D2');   // مزود سليم (SP-D1 بيتوقف في الفحص)
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-D1','مزود مستندات','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval,phone) VALUES('SP-D2','مزود تاني','مورد','نشط','معتمد','01001119772')").run();   // نفس رقم حساب المزود عشان الجلسة تتربط بالطرف
D.db.prepare("INSERT INTO vendor_docs(party,doc,expires_at) VALUES('SP-D1','السجل التجاري','2027-06-30')").run();
D.db.prepare("INSERT INTO vendor_docs(party,doc,expires_at) VALUES('SP-D1','رخصة النقل البري','2026-12-20')").run();

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'docs.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'docs.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(username) {
  const lg = await call('POST', '/api/login', { body: { username, password: PW } });
  const ck = cookieOf(lg);
  if (process.env.DBG) console.log('  dbg login', lg.status, String(lg.body).slice(0, 200));
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/docs.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(40);
  return { dom, doc: dom.window.document, ck, login: lg.status };
}
const rows = (doc) => Array.from(doc.querySelectorAll('.vrow'));

server.listen(0, '127.0.0.1', async () => {
  try {
    const S = await open(STAFF);
    ok(S.login === 200 && S.ck, '١) دخول موظف التشغيل بجلسة حقيقية', S.login);

    // ٢) تحميل المستندات من الشاشة
    S.doc.getElementById('party').value = 'SP-D1';
    S.doc.getElementById('load').click();
    await wait(140);
    const rs = rows(S.doc);
    ok(rs.length === 2, '٢) الشاشة عرضت مستندَي المزود', rs.map((r) => r.getAttribute('data-doc')).join(','));
    const expiredRow = rs.find((r) => r.getAttribute('data-doc') === 'رخصة النقل البري');
    ok(!!expiredRow && /منتهي/.test(expiredRow.textContent), '٣) المستند اللي تاريخه فات ظاهر «منتهي»', expiredRow && expiredRow.textContent.slice(0, 80));
    ok(/متأخر/.test(expiredRow.textContent), '٤) وبيعرض كام يوم متأخر', expiredRow.textContent.slice(0, 90));

    // ٥) الجوب: المنتهي بيوقف استقبال الطلبات للمزود
    ok(VS.isSuspended('SP-D1') === false, '٥) المزود مش موقوف قبل الفحص', String(VS.isSuspended('SP-D1')));
    S.doc.getElementById('sweep').click();
    await wait(160);
    ok(VS.isSuspended('SP-D1') === true, '٦) بعد الفحص: استقبال الطلبات موقوف (مستند منتهي)', String(VS.isSuspended('SP-D1')));
    ok(/اتوقف 1/.test(S.doc.getElementById('msg').textContent), '٧) الشاشة بتقول إن واحد اتوقف', S.doc.getElementById('msg').textContent);

    // ٨) بعد إعادة التحميل: لافتة الإيقاف ظاهرة
    S.doc.getElementById('load').click();
    await wait(140);
    ok(/استقبال الطلبات موقوف/.test(S.doc.body.textContent), '٨) الشاشة بتعرض لافتة «استقبال الطلبات موقوف»', S.doc.querySelector('#list').textContent.slice(0, 80));

    // ٩) تعديل التاريخ من الشاشة
    const rowOk = rows(S.doc).find((r) => r.getAttribute('data-doc') === 'السجل التجاري');
    rowOk.querySelector('[data-role="expiry"]').value = '2028-01-31';
    rowOk.querySelector('[data-act="save-expiry"]').click();
    await wait(160);
    const saved = D.db.prepare("SELECT expires_at FROM vendor_docs WHERE party='SP-D1' AND doc='السجل التجاري'").get();
    ok(saved.expires_at === '2028-01-31', '٩) حفظ التاريخ من الشاشة وصل للسيرفر', saved.expires_at);

    // ١٠) تاريخ غلط الشكل: مرفوض من السيرفر ومفيش تغيير
    const rowOk2 = rows(S.doc).find((r) => r.getAttribute('data-doc') === 'السجل التجاري');
    rowOk2.querySelector('[data-role="expiry"]').value = '31/01/2028';
    rowOk2.querySelector('[data-act="save-expiry"]').click();
    await wait(160);
    const saved2 = D.db.prepare("SELECT expires_at FROM vendor_docs WHERE party='SP-D1' AND doc='السجل التجاري'").get();
    ok(saved2.expires_at === '2028-01-31' && /YYYY-MM-DD/.test(S.doc.getElementById('msg').textContent), '١٠) تاريخ بصيغة غلط مرفوض ومابيغيّرش حاجة', S.doc.getElementById('msg').textContent.slice(0, 60));

    // ١١) المزود نفسه: مابيشوفش مستندات مزود تاني
    const V = await open(VEND);
    ok(V.login === 200, '١١) دخول المزود بجلسة حقيقية', V.login);
    if (process.env.DBG) { const own0 = await call('GET', '/api/vendor-admin/docs?party=SP-D2', { cookie: V.ck }); console.log('  dbg own', own0.status, String(own0.body).slice(0, 150), 'ck=' + String(V.ck).slice(0, 30)); const u = D.db.prepare('SELECT role,party,active FROM users WHERE username=?').get(VEND); console.log('  dbg user', JSON.stringify(u)); const s2 = D.db.prepare('SELECT * FROM sessions ORDER BY id DESC LIMIT 1').get(); console.log('  dbg sess', JSON.stringify(s2 && {u: s2.user_id, active_party: s2.active_party, active_role: s2.active_role})); }
    const cross = await call('GET', '/api/vendor-admin/docs?party=SP-D1', { cookie: V.ck });
    ok(cross.status === 403, '١٢) سلوكيًا: مزود مايقراش مستندات مزود تاني (٤٠٣)', cross.status);
    // ١٣) المزود بيشوف مستنداته هو من الشاشة (بعد ما اتفتحت مساحة /api/portal/vendor/*)
    const ownDocs = await call('GET', '/api/portal/vendor/docs', { cookie: V.ck });
    ok(ownDocs.status === 200, '١٣) المزود بيقرا مستنداته من مساحته (٢٠٠)', ownDocs.status);
    const VD2 = await open(VEND);
    await wait(120);
    ok(/data-mode/.test('data-mode') && VD2.doc.body.getAttribute('data-mode') === 'vendor', '١٤) الشاشة بتدخل وضع المزود لوحدها', String(VD2.doc.body.getAttribute('data-mode')));
    const edit = await call('POST', '/api/vendor-admin/docs/expiry', { cookie: V.ck, body: { party: 'SP-D2', doc: 'السجل التجاري', expires_at: '2030-01-01' } });
    ok(edit.status === 403, '١٤) ومابيعدّلش تاريخ مستنده بنفسه (٤٠٣)', edit.status);
    const sw = await call('POST', '/api/vendor-admin/docs/sweep', { cookie: V.ck, body: {} });
    ok(sw.status === 403, '١٥) ومابيشغّلش جوب الفحص (٤٠٣)', sw.status);

    // ١٦) الصفحة والسكربت بيتقدموا من السيرفر
    const pg = await call('GET', '/vendor/docs.html', { cookie: S.ck });
    ok(pg.status === 200 && /مستندات المزود/.test(String(pg.body)), '١٥) السيرفر بيقدّم الشاشة', pg.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-DOC-EXPIRY-AUTO-SUSPEND-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
