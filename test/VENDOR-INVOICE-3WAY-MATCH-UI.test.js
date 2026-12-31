'use strict';
// ============================================================================
// P40 · VENDOR-INVOICE-3WAY-MATCH-UI — شاشة المطابقة الثلاثية (فلوس)
// سلوكي على المبالغ والحالات: ٣٥٠٠ مقابل استلام ٤٠٠٠ ⇒ فروقات ٥٠٠ والدفع مقفول.
//   node test/VENDOR-INVOICE-3WAY-MATCH-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vmatch');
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
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('ops1497', 'operations');
mkUser('adm1497', 'admin');
mkUser('01001119911', 'portal', 'SP-M1');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-M1','مزود مطابقة','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CD-M1','عميل مطابقة','عميل مباشر','نشط','معتمد')").run();
D.db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,status,date,tons) VALUES('OF-M1','CD-M1','القاهرة','أسيوط','حديد','تم الاتفاق','2026-12-28',20)").run();
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,s_rate,cargo,tons) VALUES('OP-M1','OF-M1','2026-12-28','في الطريق',3500,'حديد',20)").run();
D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,op_code,created_at) VALUES('INV-M1','SP-M1','مزود مطابقة','2026-12-28',3500,'مفتوحة','OP-M1','2026-12-28T09:00:00Z')").run();

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'match.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'match.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/match.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.prompt = () => null;   // مفيش تفاعل: بنسجّل الاستلام من الـAPI في التيست
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(40);
  return { doc: dom.window.document, ck, login: lg.status };
}
const sumText = (doc) => (doc.querySelector('[data-summary]') || {}).textContent || '';

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('ops1497');
    ok(A.login === 200 && A.ck, '١) دخول التشغيل بجلسة حقيقية', A.login);

    A.doc.getElementById('invoice').value = 'INV-M1';
    A.doc.getElementById('load').click();
    await wait(150);
    let st = sumText(A.doc);
    ok(/الفاتورة: 3500/.test(st) && /الطلب: 3500/.test(st), '٢) الشاشة بتعرض مبلغ الفاتورة ومبلغ الطلب', st.slice(0, 120));
    ok(/ناقصة البيانات/.test(st), '٣) من غير استلام ⇒ «ناقصة البيانات»', st.slice(0, 140));
    const apprBtn = A.doc.querySelector('[data-act="approve"]');
    ok(!!apprBtn && apprBtn.hasAttribute('disabled'), '٤) وزرار اعتماد الدفع مقفول', apprBtn && apprBtn.outerHTML.slice(0, 60));

    // ٥) تسجيل استلام ٤٠٠٠ ⇒ فروقات ٥٠٠
    const rec = await call('POST', '/api/vendor-admin/match/receipt', { cookie: A.ck, body: { invoice_no: 'INV-M1', received_amount: 4000 } });
    ok(rec.status === 200, '٥) تسجيل الاستلام', rec.status);
    A.doc.getElementById('load').click();
    await wait(150);
    st = sumText(A.doc);
    ok(/فروقات/.test(st) && /الاستلام: 4000/.test(st), '٦) الحالة بقت «فروقات» والاستلام ٤٠٠٠', st.slice(0, 140));
    const diffRow = A.doc.querySelector('[data-diff]');
    ok(!!diffRow && /500/.test(diffRow.textContent), '٧) الفرق معروض بالمبلغ (٥٠٠)', diffRow && diffRow.textContent);
    const apprBtn2 = A.doc.querySelector('[data-act="approve"]');
    ok(apprBtn2 && apprBtn2.hasAttribute('disabled'), '٨) والدفع لسه مقفول عند الفروقات');

    // ٩) السيرفر نفسه بيرفض الاعتماد قبل المطابقة
    const bad = await call('POST', '/api/vendor-admin/match/approve', { cookie: A.ck, body: { invoice_no: 'INV-M1' } });
    ok(!bad.ok, '٩) سلوكيًا: الاعتماد مرفوض من السيرفر والفاتورة فيها فروقات', bad.status);

    // ١٠) بعد ما الفاتورة تتطابق (٣٥٠٠ = ٣٥٠٠) الدفع بيمر
    D.db.prepare("UPDATE vendor_match_receipts SET received_amount=3500, note='تصحيح' WHERE invoice_no='INV-M1'").run();
    A.doc.getElementById('load').click();
    await wait(150);
    st = sumText(A.doc);
    ok(/مطابقة/.test(st) && !/فروقات/.test(st), '١٠) بعد التطابق الحالة «مطابقة»', st.slice(0, 140));
    const admCk = cookieOf(await call('POST', '/api/login', { body: { username: 'adm1497', password: PW } }));
    const good = await call('POST', '/api/vendor-admin/match/approve', { cookie: admCk, body: { invoice_no: 'INV-M1' } });
    ok(good.status === 200, '١١) والاعتماد بقى مسموح (اعتماد الدفع للإدارة)', good.status);
    const opsApprove = await call('POST', '/api/vendor-admin/match/approve', { cookie: A.ck, body: { invoice_no: 'INV-M1' } });
    ok(opsApprove.status === 403, '١١ب) موظف التشغيل مايعتمدش الدفع (٤٠٣) — الاعتماد للإدارة', opsApprove.status);

    // ١٢) المزود مابيشوفش المطابقة
    const V = await open('01001119911');
    const vv = await call('GET', '/api/vendor-admin/match?invoice=INV-M1', { cookie: V.ck });
    ok(vv.status === 403, '١٢) المزود مايشوفش المطابقة الثلاثية (٤٠٣)', vv.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-INVOICE-3WAY-MATCH-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
