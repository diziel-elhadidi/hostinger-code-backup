'use strict';
// ============================================================================
// P40 · 3170 + 3214 — سحب عرض المورد + إشعار العميل (نداء HTTP حقيقي على السيرفر)
//   ١) المورد بيسحب عرضه المقبول ⇒ ٢٠٠ والحالة «انسحب المورد»
//   ٢) إشعار العميل اتسجل فعلًا في notifications
//   ٣) client_notified_at اتكتب (مش عدّاد مفتوح للأبد)
//   ٤) السحب من غير سبب ⇒ ٤٠٠
//   ٥) مزود تاني ما يقدرش يسحب عرض مش عليه ⇒ ٤٠٤
//   node test/VENDOR-QUOTE-WITHDRAW-NOTIF-HTTP.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vqwn');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const PW = 'Abc12345';
const now = () => D.now();
const insParty = (code, name, type) => D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run(code, name, type, 'نشط', 'معتمد');
insParty('CL-Q1', 'عميل عروض', 'عميل مباشر');
insParty('SP-Q9', 'مورد أول', 'مورد');
insParty('SP-Q8', 'مورد تاني', 'مورد');
const mkUser = (u, party, perms) => { const { salt, hash } = D.hashPw(PW); return D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party,perms) VALUES(?,?,1,?,?,?,1,?,?)').run(u, 'portal', u, salt, hash, party, perms || null).lastInsertRowid; };
const uClient = mkUser('clq1', 'CL-Q1', JSON.stringify({ offers: true }));
const uSup1 = mkUser('spq9', 'SP-Q9', JSON.stringify({ quote: true }));
mkUser('spq8', 'SP-Q8', JSON.stringify({ quote: true }));
D.db.prepare(`INSERT INTO offers(code,client,from_place,to_place,status,market,approval,date,tons,cargo,trucks_needed,created_at,updated_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('OFF-W1', 'CL-Q1', 'القاهرة', 'الإسكندرية', 'جديد', 'نعم', 'معتمد', '2026-12-30', 30, 'حديد', 1, now(), now());
const mkQ = (code, sup, status) => D.db.prepare(`INSERT INTO supplier_quotes(code,offer,supplier,status,price,basis,trucks,deadline,valid_until,cancel_until,updated_at,requested_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, 'OFF-W1', sup, status, 5000, 'للنقلة', 1, '2026-12-31T23:59', '2026-12-31', '2027-01-05', now(), now());
mkQ('Q-W1', 'SP-Q9', 'مقبول');
mkQ('Q-W2', 'SP-Q8', 'مقبول');

const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const bodyOf = (r) => (typeof r.body === 'string' ? (() => { try { return JSON.parse(r.body); } catch (e) { return {}; } })() : (r.body || {}));

server.listen(0, '127.0.0.1', async () => {
  try {
    const ckSup = cookieOf(await call('POST', '/api/login', { body: { username: 'spq9', password: PW } }));
    const ckSup2 = cookieOf(await call('POST', '/api/login', { body: { username: 'spq8', password: PW } }));

    const noNote = await call('POST', '/api/portal/quotes/Q-W1', { cookie: ckSup, body: { cancel: true } });
    ok(noNote.status === 400, '٤) السحب من غير سبب ⇒ ٤٠٠', String(noNote.status));

    const other = await call('POST', '/api/portal/quotes/Q-W2', { cookie: ckSup, body: { cancel: true, note: 'مش قادر أنفذ' } });
    ok(other.status === 404, '٥) مزود تاني ما يقدرش يسحب عرض مش عليه ⇒ ٤٠٤', String(other.status));

    const r = await call('POST', '/api/portal/quotes/Q-W1', { cookie: ckSup, body: { cancel: true, note: 'العربية دخلت الورشة' } });
    const q = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-W1'").get();
    ok(r.status === 200 && q.status === 'انسحب المورد', '١) المورد بيسحب عرضه المقبول ⇒ ٢٠٠ والحالة «انسحب المورد»', r.status + ' ' + q.status);

    const notif = D.db.prepare("SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 5").all(uClient);
    ok(notif.length > 0 && /اعتذر/.test(String(notif[0].title || '')), '٢) إشعار العميل اتسجل في notifications', JSON.stringify(notif.map((n) => n.title)));
    ok(!!q.client_notified_at, '٣) client_notified_at اتكتب (مش عدّاد مفتوح)', String(q.client_notified_at));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-QUOTE-WITHDRAW-NOTIF-HTTP pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
