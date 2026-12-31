'use strict';
// ============================================================================
// P40 · VENDOR-DATA-ISOLATION-UI-ACCESSLOG — سجل الوصول (مين قرا بيانات مين)
// جدول جديد بس · مفاتيح بس (مفيش قيم) · فشل التسجيل مايمنعش القراءة · للموظفين بس.
//   node test/VENDOR-DATA-ISOLATION-UI-ACCESSLOG.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vacc');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const RL = require(path.join(ROOT, 'vendorreadlog.js'));
const VD = require(path.join(ROOT, 'vendordocs.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('01001119895', 'portal', 'SP-A1');
mkUser('ops1494', 'operations');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-A1','مزود سجل','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-A2','مزود تاني','مورد','نشط','معتمد')").run();
VD.setExpiry({ party: 'SP-A1', doc: 'السجل التجاري', expires_at: '2027-03-03' }, { role: 'admin', username: 'seed' });

const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

server.listen(0, '127.0.0.1', async () => {
  try {
    const ck = cookieOf(await call('POST', '/api/login', { body: { username: '01001119895', password: PW } }));
    ok(!!ck, '١) دخول المزود بجلسة حقيقية');

    // ٢) القراءة بتتسجل
    const before = RL.list('SP-A1').length;
    const r1 = await call('GET', '/api/portal/vendor/docs', { cookie: ck });
    ok(r1.status === 200, '٢) المزود قرا مستنداته', r1.status);
    const after = RL.list('SP-A1');
    ok(after.length === before + 1, '٣) اتسجل صف قراءة واحد', before + ' ⇒ ' + after.length);
    const row = after[0] || {};
    ok(row.entity === 'vendor_docs' && row.party === 'SP-A1' && row.username === '01001119895' && row.path === 'portal/vendor/docs', '٤) الصف فيه: الحساب · الطرف · الكيان · المسار', JSON.stringify({ u: row.username, p: row.party, e: row.entity, path: row.path }));
    ok(!!row.at, '٥) وفيه وقت', String(row.at));
    ok(!JSON.stringify(row).includes('2027-03-03'), '٦) ومفيش أي قيمة بيانات متسجلة (تاريخ المستند مش موجود)', JSON.stringify(row).slice(0, 120));

    // ٧) الموظف بيشوف السجل من الـAPI
    const staffCk = cookieOf(await call('POST', '/api/login', { body: { username: 'ops1494', password: PW } }));
    const staffView = await call('GET', '/api/vendor-admin/read-log?party=SP-A1', { cookie: staffCk });
    let js = {}; try { js = JSON.parse(String(staffView.body || '{}')); } catch (e) { }
    ok(staffView.status === 200 && (js.rows || []).length >= 1, '٧) الموظف بيقرا السجل', staffView.status + ' rows=' + (js.rows || []).length);

    // ٨) المزود مابيشوفش السجل
    const vView = await call('GET', '/api/vendor-admin/read-log', { cookie: ck });
    ok(vView.status === 403, '٨) المزود مايشوفش سجل الوصول (٤٠٣)', vView.status);

    // ٩) فشل التسجيل مايمنعش القراءة
    const realPrepare = D.db.prepare;
    let threw = false;
    D.db.prepare = function (sql) { if (/INSERT INTO vendor_read_log/i.test(String(sql))) throw new Error('boom'); return realPrepare.apply(D.db, arguments); };
    let noteOk = null, readOk = null;
    try { noteOk = RL.note({ party: 'SP-A1', entity: 'party', username: 'x' }); } catch (e) { threw = true; }
    try { const r2 = await call('GET', '/api/portal/vendor/docs', { cookie: ck }); readOk = r2.status; } catch (e) { readOk = 'ERR'; }
    D.db.prepare = realPrepare;
    ok(threw === false && noteOk === false, '٩) فشل التسجيل بيتبلع ومابيرميش', 'note=' + noteOk);
    ok(readOk === 200, '١٠) والقراءة نفسها كملت عادي (٢٠٠)', String(readOk));

    // ١١) الشاشة: الموظف بيعرض السجل
    const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'accesslog.html'), 'utf8');
    const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'accesslog.js'), 'utf8');
    const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/accesslog.html', runScripts: 'outside-only', pretendToBeVisual: true });
    dom.window.fetch = (url) => call('GET', String(url), { cookie: staffCk }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
    dom.window.eval(JS);
    dom.window.document.getElementById('party').value = 'SP-A1';
    dom.window.document.getElementById('load').click();
    await wait(140);
    const rows = Array.from(dom.window.document.querySelectorAll('[data-log]'));
    ok(rows.length >= 1, '١١) الشاشة عرضت صفوف السجل', rows.length);
    ok(/مستنداته/.test(dom.window.document.body.textContent), '١٢) والصف بيقول نوع البيانات بالعربي', dom.window.document.querySelector('#list').textContent.slice(0, 60));

    // ١٣) المزود على الشاشة: رسالة صلاحية ومفيش صفوف
    const ck2 = cookieOf(await call('POST', '/api/login', { body: { username: '01001119895', password: PW } }));
    const dom2 = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/accesslog.html', runScripts: 'outside-only', pretendToBeVisual: true });
    dom2.window.fetch = (url) => call('GET', String(url), { cookie: ck2 }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
    dom2.window.eval(JS);
    dom2.window.document.getElementById('load').click();
    await wait(120);
    ok(/للموظفين/.test(dom2.window.document.getElementById('msg').textContent) && !dom2.window.document.querySelector('[data-log]'), '١٣) المزود بيشوف «للموظفين بس» ومفيش صفوف', dom2.window.document.getElementById('msg').textContent.slice(0, 50));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-DATA-ISOLATION-UI-ACCESSLOG pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
