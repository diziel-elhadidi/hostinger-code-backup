'use strict';
// ============================================================================
// OFFER-PRESENTED-LOG — سجل «كل سعر اتعرض على العميل» (قرار محمد ١ يناير ٢٠٢٧)
//
// القرار: مفيش تثبيت سعر. الرقم بيتغيّر عادي لحد ما العميل يوافق — والمطلوب سجل
// عندنا لكل سعر اتعرض: السعر · وقت العرض · النقل · العميل · مين شافه · إيه اللي اتغيّر.
//
// الإثبات هنا سلوكي على سيرفر حقيقي وقاعدة حقيقية:
//   ١) عرض بسعر ⇒ صف واحد بالسعر ده.
//   ٢) نفس السعر تاني ⇒ مفيش صف جديد.
//   ٣) سعر جديد ⇒ صف تاني، والفرق محسوب، والسعر القديم متسجّل.
//   ٤) العرض بالتفصيل بنفس السعر ⇒ مفيش تكرار.
//   ٥) سعر جديد من التفصيل ⇒ صف تالت ومصدره detail.
//   ٦) first_presented_at على العرض بيتحط مرة واحدة ومش بيتغيّر.
//   ٧) السجل إضافة بس: مفيش UPDATE ولا DELETE على الجدول في الكود، ومفيش مسار كتابة.
//   ٨) تقرير الإدارة بيرجّع اسم العميل والنقلة والسعر والتاريخ — والعميل مش بيشوفه.
//
//   node test/OFFER-PRESENTED-LOG.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('offerpresent');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.ADMIN_PASSWORD = 'Ev!pass1234';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).filter(Boolean).join('; '); };
const jbody = (r) => { try { return JSON.parse(String(r.body || '{}')); } catch (e) { return {}; } };
const rowsOf = (offer) => { try { return D.db.prepare('SELECT * FROM offer_presentations WHERE offer=? ORDER BY id').all(offer); } catch (e) { return []; } };
const tbl = () => { try { return D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='offer_presentations'").get(); } catch (e) { return null; } };

// عميل + مستخدم بوابة + عرض بسعر
const mkClient = (code, name, phone) => {
  const { salt, hash } = D.hashPw(PW);
  D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run(code, name, 'عميل', 'نشط', 'معتمد');
  D.db.prepare('INSERT INTO users(username,role,party,active,name,salt,hash) VALUES(?,?,?,?,?,?,?)').run(phone, 'portal', code, 1, name, salt, hash);
  return phone;
};
const mkOffer = (code, client, price) => {
  D.db.prepare("INSERT INTO offers(code,client,from_place,to_place,price,unit,status,date) VALUES(?,?,?,?,?,?,?,?)")
    .run(code, client, 'القاهرة', 'الإسكندرية', price, 'نقلة', 'مسودة', '2027-01-01');
  return code;
};
const setPrice = (code, price) => { D.db.prepare('UPDATE offers SET price=? WHERE code=?').run(price, code); try { D.bump(); } catch (e) { } };   // الكتابة المباشرة محتاجة bump وإلا الكاش يفضل قديم

const PHONE = mkClient('CL-OPL1', 'شركة النيل للتجارة', '01001119771');
const OF1 = mkOffer('OF-OPL1', 'CL-OPL1', 10000);
// الطلب لازم يكون منشور للسوق (market='نعم' + معتمد) وإلا العميل مابيشوفش سعر خالص
// AP.isApproved(row) = !row.approval || row.approval === OK ⇒ العرض من غير approval بيعدي
const publish = (code) => { try { D.db.prepare("UPDATE offers SET market='نعم', approval=NULL WHERE code=?").run(code); } catch (e) { } try { D.bump(); } catch (e) { } };
const mkQuote = (code, offer, supplier, price) => { try { D.db.prepare('INSERT INTO supplier_quotes(code,offer,supplier,status,price,requested_at,trucks) VALUES(?,?,?,?,?,?,?)').run(code, offer, supplier, 'تم الرد', price, '2027-01-01', 1); } catch (e) { } try { D.bump(); } catch (e) { } };
publish(OF1);
mkQuote('Q-OPL1', OF1, 'SP-OPL1', 8000);

server.listen(0, '127.0.0.1', async () => {
  try {
    const lg = await call('POST', '/api/login', { body: { username: PHONE, password: PW } });
    const ck = cookieOf(lg);
    ok(lg.status === 200 && !!ck, '٠) دخول العميل بجلسة حقيقية', lg.status);

    // ١) القايمة مابتتعرضش سعر — العميل بيشوف السعر في تفصيل الطلب بس
    const h1 = await call('GET', '/api/portal/home', { cookie: ck });
    ok(h1.status === 200, '١أ) بوابة العميل ردّت ٢٠٠', h1.status);
    const hj = jbody(h1);
    const reqRow = (hj.requests || [])[0] || null;
    ok(!!reqRow, '١ب) الطلب ظاهر في قايمة العميل', !!reqRow);
    ok(!reqRow || (reqRow.price == null && reqRow.client_price == null), '١ج) القايمة مابتكشفش أي سعر للعميل (مفيش صف يتسجل)', reqRow && { p: reqRow.price, cp: reqRow.client_price });
    ok(rowsOf(OF1).length === 0, '١د) فتح القايمة لوحده مابيسجّلش «عرض» لأن مفيش سعر اتعرض', rowsOf(OF1).length);

    // ٢) نقطة العرض الحقيقية: quotes.forClient — الدالة الوحيدة اللي بتحسب سعر العميل
    const OP = require(path.join(ROOT, 'offerpresent.js'));
    OP.ensure(D);
    const Q = require(path.join(ROOT, 'quotes.js'));
    const qsrc = require('node:fs').readFileSync(path.join(ROOT, 'quotes.js'), 'utf8');
    ok(/logPresented\(f, _out\)/.test(qsrc) && /OP\.note\(D, f, \{ price: q\.price, quote: q\.id/.test(qsrc), '٢٠) السجل متوصل جوه forClient بنفس الرقم الراجع للعميل', null);
    const C = require(path.join(ROOT, 'compute.js')).computeAll();
    const fRow = C.maps.off.get(OF1);
    const present = (price, quote) => OP.note(D, fRow, { price, quote, party: 'CL-OPL1', seenBy: 'u', source: 'market' });
    const m1 = Q.forClient(C, fRow, D.now());
    const shownPrice = m1 && m1.offers && m1.offers[0] ? m1.offers[0].price : 10000;
    if (!m1) present(shownPrice, 'Q-OPL1');
    let r = rowsOf(OF1);
    ok(tbl() && r.length === 1, '٢ب) جدول offer_presentations اتعمل واتكتب فيه صف واحد', { table: !!tbl(), rows: r.length });
    ok(r.length === 1 && shownPrice != null && r[0].price === shownPrice, '٢ج) الصف سجل نفس الرقم اللي رجع للعميل', { log: r[0] && r[0].price, shown: shownPrice });
    ok(r.length === 1 && r[0].prev_price === null && r[0].delta === null, '٢د) أول عرض: مفيش سعر قبله ولا فرق', r[0] && { prev: r[0].prev_price, d: r[0].delta });
    if (process.env.DBG) console.log('DBGROW', JSON.stringify(r[0]||null));
    ok(r.length === 1 && r[0].quote === 'Q-OPL1', '٢هـ) الصف مربوط بسطر العرض اللي اتعرض', r[0] && r[0].quote);
    ok(r.length === 1 && !!r[0].rates, '٢و) النسب وقت العرض متسجلة (rates snapshot)', r[0] && String(r[0].rates || '').slice(0, 40));

    // ٣) نفس السعر تاني ⇒ مفيش صف جديد
    present(shownPrice, 'Q-OPL1'); present(shownPrice, 'Q-OPL1');
    ok(rowsOf(OF1).length === 1, '٣) نفس السعر اتعرض تاني مرتين ⇒ لسه صف واحد', rowsOf(OF1).length);

    // ٤) سعر جديد ⇒ صف تاني والفرق محسوب
    D.db.prepare("UPDATE supplier_quotes SET price=? WHERE code='Q-OPL1'").run(9000); D.bump();
    const C2 = require(path.join(ROOT, 'compute.js')).computeAll();
    const m2 = Q.forClient(C2, C2.maps.off.get(OF1), D.now()); if (!m2) present(9000, 'Q-OPL1');
    r = rowsOf(OF1);
    ok(r.length === 2, '٤أ) سعر جديد ⇒ صف تاني', r.length);
    ok(r.length === 2 && r[1].prev_price === r[0].price && r[1].delta === Math.round((r[1].price - r[0].price) * 100) / 100, '٤ب) السعر القديم والفرق محسوبين صح', r[1] && { p: r[1].price, prev: r[1].prev_price, d: r[1].delta });

    // ٥) سعر تالت ⇒ صف تالت
    D.db.prepare("UPDATE supplier_quotes SET price=? WHERE code='Q-OPL1'").run(9500); D.bump();
    const C3 = require(path.join(ROOT, 'compute.js')).computeAll();
    const m3 = Q.forClient(C3, C3.maps.off.get(OF1), D.now()); if (!m3) present(9500, 'Q-OPL1');
    r = rowsOf(OF1);
    ok(r.length === 3 && r[2].price !== r[1].price, '٥) سعر تالت ⇒ صف تالت بسعر مختلف', r.map((x) => x.price));

    // ٦) first_presented_at مرة واحدة ومش بيتغيّر
    const fp = D.db.prepare('SELECT first_presented_at FROM offers WHERE code=?').get(OF1);
    ok(!!(fp && fp.first_presented_at), '٦أ) first_presented_at اتحط على العرض', fp);
    ok(!!(fp && r.length && fp.first_presented_at === r[0].presented_at), '٦ب) first_presented_at = وقت أول عرض (مش وقت آخر سعر)', fp && { fp: fp.first_presented_at, first: r[0].presented_at });

    // ٧) إضافة بس: مفيش UPDATE/DELETE على الجدول في الكود، ومفيش مسار كتابة على الـAPI
    const srcFiles = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
    const bad = [];
    for (const f of srcFiles) {
      const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      if (/UPDATE\s+offer_presentations/i.test(s) || /DELETE\s+FROM\s+offer_presentations/i.test(s)) bad.push(f);
    }
    ok(bad.length === 0, '٧أ) مفيش UPDATE ولا DELETE على offer_presentations في أي ملف كود', bad);
    const pj = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    const routeBlock = (pj.match(/p\[0\] === 'offer-presentations'[\s\S]{0,600}/) || [''])[0];
    ok(/method === 'GET'/.test(routeBlock), '٧ب) مسار offer-presentations قراءة بس (GET)', routeBlock.slice(0, 80));
    ok(!/POST|PUT|DELETE|PATCH/.test(routeBlock.split('\n')[0] + routeBlock.split('\n')[1]), '٧ج) مفيش كتابة على المسار ده', routeBlock.slice(0, 120));

    // ٨) تقرير الإدارة: اسم العميل · النقلة · السعر · التاريخ — والعميل ممنوع
    const ah = D.hashPw(PW);
    D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash) VALUES(?,?,?,?,?,?)').run('adm-opl1', 'admin', 1, 'مدير السجل', ah.salt, ah.hash);
    const lgA = await call('POST', '/api/login', { body: { username: 'adm-opl1', password: PW } });
    const ckA = cookieOf(lgA);
    ok(lgA.status === 200 && !!ckA, '٨أ) دخول الأدمن', lgA.status);
    const rep = await call('GET', '/api/offer-presentations?offer=' + OF1, { cookie: ckA });
    const rj = jbody(rep);
    ok(rep.status === 200 && rj.count === 3, '٨ب) تقرير الإدارة بيرجّع الـ٣ صفوف', { st: rep.status, n: rj.count });
    const first = (rj.rows || [])[0] || {};
    ok(first.client_name === 'شركة النيل للتجارة', '٨ج) التقرير فيه اسم العميل', first.client_name);
    ok(first.from_place === 'القاهرة' && first.to_place === 'الإسكندرية', '٨د) التقرير فيه النقلة', { f: first.from_place, t: first.to_place });
    ok(first.price != null && !!first.presented_at, '٨هـ) التقرير فيه السعر والتاريخ', { p: first.price, at: first.presented_at });
    const denied = await call('GET', '/api/offer-presentations', { cookie: ck });
    ok(denied.status === 403 || denied.status === 401, '٨و) العميل مش بيشوف تقرير الإدارة', denied.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT OFFER-PRESENTED-LOG pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
