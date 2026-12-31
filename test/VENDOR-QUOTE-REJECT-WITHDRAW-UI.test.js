'use strict';
// ============================================================================
// P40 · VENDOR-QUOTE-REJECT-WITHDRAW-UI — شاشة عروضي وسحب العرض (فلوس)
// سلوكي على الحالات والمبالغ: العرض المقبول بيتسحب جوه ميعاد الإلغاء بس، وبسبب إلزامي.
//   node test/VENDOR-QUOTE-REJECT-WITHDRAW-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vqwd');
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
mkUser('01001119901', 'portal', 'SP-W1');
mkUser('01001119902', 'portal', 'SP-W2');
['SP-W1', 'SP-W2'].forEach((c, i) => D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)").run(c, 'مزود ' + (i + 1), 'مورد', 'نشط', 'معتمد'));
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CD-W1','عميل سحب','عميل مباشر','نشط','معتمد')").run();
D.db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,status,date,tons) VALUES('OF-W1','CD-W1','القاهرة','أسيوط','حديد','تم الاتفاق','2026-12-28',20)").run();
const future = new Date(Date.now() + 3600 * 1000).toISOString();
const past = new Date(Date.now() - 3600 * 1000).toISOString();
// عرض مقبول قابل للسحب (ميعاد الإلغاء لسه) + عرض مقبول انتهى ميعاده + عرض لمزود تاني
D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,price,status,accepted_at,cancel_until,accepted_via,take) VALUES('QW-1','OF-W1','SP-W1',1200,'مقبول',?,?,'المورد',1)").run(future, future);
D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,price,status,accepted_at,cancel_until,accepted_via,take) VALUES('QW-2','OF-W1','SP-W1',1300,'مقبول',?,?,'المورد',1)").run(past, past);
D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,price,status,accepted_at,cancel_until,accepted_via,take) VALUES('QW-3','OF-W1','SP-W2',1100,'مقبول',?,?,'المورد',1)").run(future, future);

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'myquotes.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'myquotes.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/myquotes.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(140);
  return { doc: dom.window.document, ck, login: lg.status };
}
const qrows = (doc) => Array.from(doc.querySelectorAll('[data-quote]'));

server.listen(0, '127.0.0.1', async () => {
  try {
    const V = await open('01001119901');
    ok(V.login === 200 && V.ck, '١) دخول المزود بجلسة حقيقية', V.login);
    const codes = qrows(V.doc).map((r) => r.getAttribute('data-quote'));
    ok(codes.includes('QW-1') && codes.includes('QW-2'), '٢) الشاشة عرضت عروض المزود هو', codes.join(','));
    ok(!codes.includes('QW-3'), '٣) ومفيش عرض مزود تاني في القائمة', codes.join(','));

    // ٤) زر السحب متاح للعرض اللي ميعاده لسه
    const r1 = qrows(V.doc).find((r) => r.getAttribute('data-quote') === 'QW-1');
    ok(!!r1.querySelector('[data-act="withdraw"]'), '٤) زرار السحب ظاهر للعرض المقبول اللي ميعاده لسه');

    // ٥) سحب بلا سبب: مرفوض ومفيش تغيير
    r1.querySelector('[data-act="withdraw"]').click();
    await wait(120);
    const still = D.db.prepare("SELECT status FROM supplier_quotes WHERE code='QW-1'").get();
    ok(still.status === 'مقبول' && /٥ حروف/.test(V.doc.getElementById('msg').textContent), '٥) سحب بلا سبب مرفوض والحالة ما اتغيرتش', still.status);

    // ٦) سحب بسبب: الحالة بتبقى «انسحب المورد»
    const r1b = qrows(V.doc).find((r) => r.getAttribute('data-quote') === 'QW-1');
    r1b.querySelector('[data-note="QW-1"]').value = 'العربية عطلت';
    r1b.querySelector('[data-act="withdraw"]').click();
    await wait(200);
    const wd = D.db.prepare("SELECT status,withdraw_note FROM supplier_quotes WHERE code='QW-1'").get();
    ok(wd.status === 'انسحب المورد' && /العربية عطلت/.test(String(wd.withdraw_note || '')), '٦) السحب بسبب ⇒ «انسحب المورد» والسبب مسجّل', JSON.stringify(wd));

    // ٧) العرض اللي انتهى ميعاد الإلغاء: مفيش زرار، والسيرفر بيرفض
    const r2 = qrows(V.doc).find((r) => r.getAttribute('data-quote') === 'QW-2');
    ok(r2 && !r2.querySelector('[data-act="withdraw"]'), '٧) عرض انتهى ميعاد الإلغاء ⇒ مفيش زرار سحب');
    const direct = await call('POST', '/api/portal/quotes/QW-2', { cookie: V.ck, body: { cancel: true, note: 'محاولة بعد الميعاد' } });
    const still2 = D.db.prepare("SELECT status FROM supplier_quotes WHERE code='QW-2'").get();
    ok(!direct.ok || still2.status === 'مقبول', '٨) والسيرفر بيرفض السحب بعد الميعاد (الحالة فضلت مقبول)', direct.status + ' ' + still2.status);

    // ٩) مزود تاني مايقدرش يسحب عرض مش بتاعه
    const V2 = await open('01001119902');
    const other = await call('POST', '/api/portal/quotes/QW-2', { cookie: V2.ck, body: { cancel: true, note: 'مش بتاعي' } });
    const still3 = D.db.prepare("SELECT status FROM supplier_quotes WHERE code='QW-2'").get();
    ok(!other.ok && still3.status === 'مقبول', '٩) مزود تاني مايسحبش عرض غيره', other.status + ' ' + still3.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-QUOTE-REJECT-WITHDRAW-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
