'use strict';
// ============================================================================
// P40 · VENDOR-REFUND-REVERSAL-UI — شاشة عكس القيد والاسترداد (فلوس)
// سلوكي: العكس بلا سبب مرفوض · قيد مش مرحّل مرفوض · العكس مرتين مرفوض · الاسترداد بمبلغ غلط مرفوض.
//   node test/VENDOR-REFUND-REVERSAL-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vrefui');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
require(path.join(ROOT, 'vendorrefund.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('acc1501', 'accountant');
mkUser('ops1501', 'operations');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-F1','مزود استرداد','مورد','نشط','معتمد')").run();
// قيد مرحّل (created_by مختلف عن المحاسب) + قيد مش مرحّل
D.db.prepare("INSERT INTO gl_entries(no,status,created_by,created_at,entry_date,total) VALUES('GL-1','posted','seed','2026-12-28T09:00:00Z','2026-12-28',1500)").run();
D.db.prepare("INSERT INTO gl_entries(no,status,created_by,created_at,entry_date) VALUES('GL-2','draft','seed','2026-12-28T09:00:00Z','2026-12-28')").run();
const E1 = D.db.prepare("SELECT id FROM gl_entries WHERE no='GL-1'").get().id;
const E2 = D.db.prepare("SELECT id FROM gl_entries WHERE no='GL-2'").get().id;
D.db.prepare("INSERT INTO gl_lines(entry_id,seq,account_code,party_code,debit,credit) VALUES(?,?,?,?,?,?)").run(E1, 1, '2100', 'SP-F1', 0, 1500);

const HTML = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'refunds.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'refunds.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/refunds.html', runScripts: 'outside-only', pretendToBeVisual: true });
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
    const A = await open('acc1501');
    ok(A.login === 200 && A.ck, '١) دخول المحاسب بجلسة حقيقية', A.login);

    // ٢) عكس بلا سبب
    A.doc.getElementById('entry').value = String(E1);
    A.doc.getElementById('reverse').click();
    await wait(120);
    const n0 = D.db.prepare('SELECT COUNT(*) c FROM vendor_refunds').get().c;
    ok(n0 === 0 && /٥ حروف/.test(A.doc.getElementById('msg').textContent), '٢) عكس بلا سبب مرفوض (مفيش صف)', n0);

    // ٣) قيد مش مرحّل
    A.doc.getElementById('entry').value = String(E2);
    A.doc.getElementById('reason').value = 'قيد غلط';
    A.doc.getElementById('reverse').click();
    await wait(140);
    ok(/مش مرحّل/.test(A.doc.getElementById('msg').textContent), '٣) قيد مش مرحّل ⇒ رسالة واضحة ومفيش عكس', A.doc.getElementById('msg').textContent.slice(0, 60));

    // ٤) عكس قيد مرحّل
    A.doc.getElementById('entry').value = String(E1);
    A.doc.getElementById('reverse').click();
    await wait(500);
    const rev = D.db.prepare("SELECT * FROM vendor_refunds WHERE entry_id=? AND reversal_no IS NOT NULL").get(E1);
    ok(!!rev && Number(rev.amount) === 1500, '٤) العكس اتعمل بمبلغ القيد (١٥٠٠)', JSON.stringify(rev && { a: rev.amount, p: rev.party }));

    // ٥) العكس مرتين مرفوض
    A.doc.getElementById('entry').value = String(E1);
    A.doc.getElementById('reason').value = 'محاولة تانية';
    A.doc.getElementById('reverse').click();
    await wait(500);
    const revCount = D.db.prepare("SELECT COUNT(*) c FROM vendor_refunds WHERE entry_id=? AND reversal_no IS NOT NULL").get(E1).c;
    ok(revCount === 1, '٥) العكس مرتين مرفوض — مفيش صف عكس تاني', 'count=' + revCount + ' msg=' + A.doc.getElementById('msg').textContent.slice(0, 50));

    // ٦) استرداد بمبلغ غلط
    A.doc.getElementById('party').value = 'SP-F1';
    A.doc.getElementById('amount').value = '0';
    A.doc.getElementById('reason').value = 'استرداد نقدي';
    A.doc.getElementById('refund').click();
    await wait(140);
    ok(/أكبر من صفر/.test(A.doc.getElementById('msg').textContent), '٦) استرداد بمبلغ صفر مرفوض', A.doc.getElementById('msg').textContent.slice(0, 50));

    // ٧) استرداد سليم
    A.doc.getElementById('amount').value = '400';
    A.doc.getElementById('refund').click();
    await wait(200);
    const cash = D.db.prepare("SELECT * FROM vendor_refunds WHERE reversal_no IS NULL AND entry_id IS NULL ORDER BY id DESC LIMIT 1").get();
    ok(!!(cash && Number(cash.amount) === 400 && cash.party === 'SP-F1'), '٧) الاسترداد النقدي اتسجل بـ٤٠٠ على المزود', JSON.stringify(cash && { a: cash.amount, p: cash.party }));

    // ٨) التقرير بيعرض الاتنين
    A.doc.getElementById('report').click();
    await wait(150);
    const kinds = Array.from(A.doc.querySelectorAll('[data-refund]')).map((r) => r.getAttribute('data-refund'));
    ok(kinds.length >= 2 && /عكس/.test(kinds.join(',')) && /استرداد/.test(kinds.join(',')), '٨) التقرير فيه العكس والاسترداد', kinds.join(','));

    // ٩) التشغيل ممنوع
    const opsCk = cookieOf(await call('POST', '/api/login', { body: { username: 'ops1501', password: PW } }));
    const opsTry = await call('POST', '/api/vendor-admin/refunds/refund', { cookie: opsCk, body: { party: 'SP-F1', amount: 100, reason: 'محاولة من التشغيل' } });
    ok(opsTry.status === 403, '٩) موظف التشغيل مايعملش استرداد (٤٠٣)', opsTry.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-REFUND-REVERSAL-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
