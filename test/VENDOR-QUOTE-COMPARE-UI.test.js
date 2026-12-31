'use strict';
// ============================================================================
// P40 · VENDOR-QUOTE-COMPARE-UI — شاشة مقارنة عروض الأسعار (فلوس)
// الفحص على **المبالغ** اللي الشاشة بتعرضها، مش على وجود الزرار.
//   node test/VENDOR-QUOTE-COMPARE-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vqcmp');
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
mkUser('ops1495', 'operations');
mkUser('01001119897', 'portal', 'SP-Q1');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CD-Q1','عميل مقارنة','عميل مباشر','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-Q1','مزود أول','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-Q2','مزود تاني','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-Q3','مزود تالت','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,status,date,tons) VALUES('OF-Q1','CD-Q1','القاهرة','أسيوط','حديد','تم الاتفاق','2026-12-28',20)").run();
const Q = (code, sup, price) => D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,price,status) VALUES(?,?,?,?,?)").run(code, 'OF-Q1', sup, price, 'تم الرد');
Q('Q-1', 'SP-Q1', 1000); Q('Q-2', 'SP-Q2', 1200); Q('Q-3', 'SP-Q3', 1400);

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'quotes.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'quotes.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/quotes.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url) => call('GET', String(url), { cookie: ck }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  dom.window.eval(JS);
  await wait(30);
  return { doc: dom.window.document, ck, login: lg.status };
}
const sumText = (doc) => (doc.querySelector('[data-summary]') || {}).textContent || '';

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('ops1495');
    ok(A.login === 200 && A.ck, '١) دخول التشغيل بجلسة حقيقية', A.login);
    A.doc.getElementById('offer').value = 'OF-Q1';
    A.doc.getElementById('load').click();
    await wait(160);

    const rows = Array.from(A.doc.querySelectorAll('[data-quote]'));
    ok(rows.length === 3, '٢) الشاشة عرضت التلات عروض', rows.length);
    const st = sumText(A.doc);
    ok(/أقل سعر: 1000/.test(st), '٣) أقل سعر = ١٠٠٠ (المبلغ الصح)', st.slice(0, 120));
    ok(/أعلى سعر: 1400/.test(st), '٤) أعلى سعر = ١٤٠٠', st.slice(0, 120));
    ok(/المتوسط: 1200/.test(st), '٥) المتوسط = ١٢٠٠', st.slice(0, 140));
    ok(/الوسيط: 1200/.test(st), '٦) الوسيط = ١٢٠٠', st.slice(0, 140));
    ok(/عدد العروض المسعّرة: 3/.test(st), '٧) عدد العروض المسعّرة = ٣', st.slice(0, 160));
    ok(rows.map((r) => r.textContent).join('|').includes('1400'), '٨) المبالغ ظاهرة على الصفوف نفسها', rows.map((r) => r.textContent.slice(0, 30)).join(' | '));

    // ٩) المزود مابيشوفش مقارنة أسعار المنافسين
    const V = await open('01001119897');
    const vq = await call('GET', '/api/quotes?offer=OF-Q1', { cookie: V.ck });
    let jv = {}; try { jv = JSON.parse(String(vq.body || '{}')); } catch (e) { }
    const leaked = JSON.stringify(jv).includes('1000') || JSON.stringify(jv).includes('1400');
    ok(!leaked || vq.status === 403, '٩) سلوكيًا: المزود مابيشوفش أسعار المنافسين (٤٠٣ أو من غير أسعار)', vq.status + ' leak=' + leaked);

    // ١٠) طلب مش موجود: رسالة واضحة مش أرقام غلط
    A.doc.getElementById('offer').value = 'OF-NOPE';
    A.doc.getElementById('load').click();
    await wait(140);
    ok(!/أقل سعر/.test(sumText(A.doc)) || /مفيش/.test(A.doc.body.textContent), '١٠) طلب مش موجود ⇒ مفيش أرقام وهمية', sumText(A.doc).slice(0, 60));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-QUOTE-COMPARE-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
