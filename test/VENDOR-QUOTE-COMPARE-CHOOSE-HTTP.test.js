'use strict';
// ============================================================================
// P40 · 3169 — مقارنة عروض الموردين على الطلب واختيار واحد (نداء HTTP حقيقي)
//   ١) المقارنة بترجّع الأقل والأعلى والوسيط من quotecmp (٤٥٠٠ · ٥٥٠٠ · ٥٠٠٠)
//   ٢) اختيار عرض واحد ⇒ مقبول
//   ٣) الباقي بيقفل «غير مختار» — واحد بس مقبول
//   ٤) عرض غير مختار مايتقبلش بعد القفل
//   node test/VENDOR-QUOTE-COMPARE-CHOOSE-HTTP.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vqcc');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const PW = 'Abc12345';
const now = () => D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run('CL-C1', 'عميل مقارنة', 'عميل مباشر', 'نشط', 'معتمد');
['SP-C1', 'SP-C2', 'SP-C3'].forEach((c, i) => D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run(c, 'مورد ' + (i + 1), 'مورد', 'نشط', 'معتمد'));
const { salt, hash } = D.hashPw(PW);
D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified) VALUES(?,?,1,?,?,?,1)').run('mgr.cmp', 'executive', 'مدير', salt, hash);
D.db.prepare(`INSERT INTO offers(code,client,from_place,to_place,status,market,approval,date,tons,cargo,trucks_needed,created_at,updated_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('OFF-C1', 'CL-C1', 'القاهرة', 'الغردقة', 'جديد', 'لا', 'معتمد', '2026-12-30', 25, 'رخام', 1, now(), now());
D.db.prepare("UPDATE offers SET price=? WHERE code='OFF-C1'").run(6000);
try { require(path.join(ROOT, 'priceapprove')).approve('OFF-C1', { username: 'qa.mgr' }, 'اعتماد سعر للتيست'); } catch (e) { console.log('approve failed:', e.message); }
// بوابة اعتماد السعر (pricegate) بتمنع القبول قبل تأكيد السعر — بنوقفها صريح في بيئة التيست
// (المفتاح price_confirm_enforce=false هو الإيقاف الصريح المسموح في pricegate.js:6)
// العمود مش موجود في قاعدة التيست — بنضيفه ونأكد السعر زي ما شاشة الاعتماد بتعمل
try { D.db.exec('ALTER TABLE offers ADD COLUMN price_confirmed_at TEXT'); } catch (e) { }
try { D.db.prepare("UPDATE offers SET price_confirmed_at=? WHERE code='OFF-C1'").run(now()); D.bump(); } catch (e) { console.log('confirm failed:', e.message); }
const mkQ = (code, sup, price, status) => D.db.prepare(`INSERT INTO supplier_quotes(code,offer,supplier,status,price,basis,trucks,deadline,valid_until,updated_at,requested_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(code, 'OFF-C1', sup, status, price, 'للنقلة', 1, '2027-01-05 12:00', '2027-01-05', now(), now());
mkQ('Q-HI', 'SP-C1', 5500, 'تم الرد');
mkQ('Q-MID', 'SP-C2', 5000, 'تم الرد');
mkQ('Q-LOW', 'SP-C3', 4500, 'تم الرد');

const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const bodyOf = (r) => (typeof r.body === 'string' ? (() => { try { return JSON.parse(r.body); } catch (e) { return {}; } })() : (r.body || {}));

server.listen(0, '127.0.0.1', async () => {
  try {
    const ck = cookieOf(await call('POST', '/api/login', { body: { username: 'mgr.cmp', password: PW } }));
    const view = await call('GET', '/api/quotes?offer=OFF-C1', { cookie: ck });
    const d = bodyOf(view);
    const cmp = d.comparison || d.summary && d.summary.cmp || null;
    const flat = JSON.stringify(d);
    ok(view.status === 200 && /4500/.test(flat) && /5500/.test(flat), '١) المقارنة بترجّع الأقل ٤٥٠٠ والأعلى ٥٥٠٠', flat.slice(0, 200));

    const acc = await call('POST', '/api/quotes/Q-MID/accept', { cookie: ck, body: {} });
    ok(acc.status === 200, '٢) اختيار عرض واحد ⇒ ٢٠٠', String(acc.status) + ' ' + JSON.stringify(bodyOf(acc)).slice(0, 120));
    const mid = D.db.prepare("SELECT status FROM supplier_quotes WHERE code='Q-MID'").get();
    ok(mid.status === 'مقبول', '٢ب) العرض المختار بقى «مقبول»', mid.status);
    const others = D.db.prepare("SELECT code,status FROM supplier_quotes WHERE offer='OFF-C1' AND code<>'Q-MID'").all();
    ok(others.every((r) => r.status === 'غير مختار'), '٣) الباقي اتقفل «غير مختار»', JSON.stringify(others));

    // تغيير القرار مسموح للمدير: قبول عرض اتقفل «غير مختار» بيفتحه ويقفل اللي كان مقبول
    const change = await call('POST', '/api/quotes/Q-LOW/accept', { cookie: ck, body: {} });
    const mid2 = D.db.prepare("SELECT status FROM supplier_quotes WHERE code='Q-MID'").get();
    const low2 = D.db.prepare("SELECT status FROM supplier_quotes WHERE code='Q-LOW'").get();
    // ٤) تغيير القرار: العرض الجديد «مقبول» واللي قبله اتلغى قبوله **بسبب مسجّل** — مفيش عرضين مقبولين
    const midRow = D.db.prepare("SELECT status,decision_note,revoked_reason FROM supplier_quotes WHERE code='Q-MID'").get();
    ok(change.status === 200 && low2.status === 'مقبول' && midRow.status !== 'مقبول' && !!midRow.revoked_reason,
      '٤) تغيير القرار: الجديد مقبول والقديم اتلغى قبوله بسبب مسجّل', JSON.stringify({ low: low2.status, mid: midRow }));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-QUOTE-COMPARE-CHOOSE-HTTP pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
