'use strict';
// test/trip-doc-crossclient.test.js — TRIP-DOC-CROSSCLIENT (قسم ١ العميل)
//   البند: مفيش تيست بيثبت إن عميل تاني مرفوض على مستند نقلة (اللي كان متغطي الرخص بس).
//   الفحص: عميل (ب) يطلب مستند بوليصة نقل تبع عميل (أ) → مرفوض ومش بياخد أي مستند،
//          وصاحب النقلة نفسه بيوصله المستند (أو رسالة «مش جاهز» من البوابة — مش ٤٠٤).
//   node test/trip-doc-crossclient.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.TDC_DIR || path.join(require('node:os').homedir(), '.dz-test-tdc');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const PT = require('../portal');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db, now = D.now();
const h = D.hashPw('Pw123456!');

const mkClient = (code, uname) => {
  db.prepare("INSERT INTO parties(code,type,name,status,approval) VALUES(?,?,?,?,?)").run(code, 'عميل مباشر', 'عميل ' + code, 'نشط', 'معتمد');
  return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(uname, uname, 'portal', code, h.salt, h.hash).lastInsertRowid);
};
const uA = mkClient('CL-A1', 'doc_a');
const uB = mkClient('CL-B1', 'doc_b');
db.prepare("INSERT INTO offers(code,client,date,status,from_place,to_place,price,tons) VALUES(?,?,?,?,?,?,?,?)").run('OF-A1', 'CL-A1', '2026-12-20', 'تم الاتفاق', 'القاهرة', 'أسوان', 5000, 20);
db.prepare("INSERT INTO operations(code,offer,status,start_date,tons) VALUES(?,?,?,?,?)").run('OP-A1', 'OF-A1', 'تم التسليم', '2026-12-21', 20);
try { db.exec("CREATE TABLE IF NOT EXISTS bols (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT, op_code TEXT, version INTEGER, status TEXT, issued_at TEXT, verify_code TEXT, snapshot TEXT, signatures TEXT)"); } catch (e) { console.log('bols ddl: ' + e.message); }
db.prepare("INSERT INTO bols(bol_no,op_code,version,status,issued_at,snapshot) VALUES(?,?,?,?,?,?)").run('BL-A1', 'OP-A1', 1, 'valid', now, JSON.stringify({ route: { from_place: 'القاهرة', to_place: 'أسوان' }, cargo: {}, truck: {} }));

const call = async (uid, code) => {
  let out = null, status = 200;
  const ctx = { req: { url: '/api/portal/bols/' + code + '/print', headers: {} }, res: { writeHead: (s) => { status = s; }, end: () => {}, setHeader: () => {} },
    p: ['portal', 'bols', code, 'print'], method: 'GET', u: db.prepare('SELECT * FROM users WHERE id=?').get(uid),
    send: (r, c, b) => { out = b; status = c; }, readBody: async () => ({}),
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
  try { await PT.route(ctx); } catch (e) { status = e.status || 500; out = { error: e.message }; }
  return { status, out };
};

(async () => {
  const other = await call(uB, 'BL-A1');
  ok(other.status === 404 || other.status === 403, 'TRIP-DOC-CROSSCLIENT: عميل تاني على بوليصة مش بتاعته → مرفوض', other.status + ' ' + JSON.stringify(other.out).slice(0, 120));
  ok(!(other.out && typeof other.out === 'string' && other.out.length > 200), 'TRIP-DOC-CROSSCLIENT: مفيش مستند اتسرّب للعميل التاني', String(other.out).slice(0, 80));

  const mine = await call(uA, 'BL-A1');
  ok(mine.status !== 404 && mine.status !== 403, 'TRIP-DOC-CROSSCLIENT: صاحب النقلة مش مرفوض (٤٠٩ «مش جاهزة» مسموح)', mine.status);

  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok(/bolReadable\(x, p\[2\]\)/.test(src), 'TRIP-DOC-CROSSCLIENT: العزل بيتم على قراءة البوليصة نفسها (bolReadable)', 'مش موجود');

  console.log('\ntrip-doc-crossclient: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
