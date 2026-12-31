'use strict';
// test/uj-new-29-pallets-api.test.js — بند UJ-NEW-29 «تتبع البالتات/التغليف المرتجع»
//   بيثبت على مسار الـAPI الحقيقي (سيرفر داخلي، من غير بورت):
//   إضافة بالتات → خروج للعميل بميعاد رجوع → متأخرة → مسح الكود بيرجّع الحركة → رجوع تالف،
//   ورصيد كل عميل، وصلاحية الأدوار (السيلز يشوف ومش بيكتب).
// التشغيل: node test/uj-new-29-pallets-api.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const DIR = path.join(os.homedir(), '.dz-test-uj-new-29');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const stub = { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }), forceFilterAllowed: () => false };
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: stub }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { DatabaseSync } = require('node:sqlite');
const { server } = require('../server');
// القراءة من ملف الـDB باتصال جديد — تثبت إن اللي الـAPI رجّعه اتخزن فعلًا مش رد فاضي
function rowFromFile(sql, ...a) { const ro = new DatabaseSync(path.join(DIR, 'app.db')); try { return ro.prepare(sql).get(...a); } finally { try { ro.close(); } catch (e) { } } }
function user(name, role) { const h = D.hashPw('pw-' + name); return D.db.prepare('INSERT INTO users (username,name,role,salt,hash,active,must_change,email) VALUES (?,?,?,?,?,1,0,?)').run(name, name, role, h.salt, h.hash, name + '@diziel-staff.com').lastInsertRowid; }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); D.db.prepare('INSERT INTO sessions (token,user_id,expires) VALUES (?,?,?)').run(tok, uid, Date.now() + 86400000); return 'sid=' + tok; }

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'ujnew29' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, writableEnded: false,
      setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
      on() { return this; }, once() { return this; }, emit() { return true; }, removeListener() { return this; }, destroy() { },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); this.writableEnded = true; let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); }
    };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 8000);
  });
}

(async () => {
  const opsCookie = sess(user('u29-ops', 'operations'));
  const salesCookie = sess(user('u29-sales', 'sales'));

  // ١) إضافة بالتات (عمليات)
  const add = await call('POST', '/api/pallets/add', { cookie: opsCookie, body: { count: 3, type: 'خشب', size: '120×100' } });
  ok(add.status === 200 && add.json && add.json.count === 3, 'التشغيل بيضيف ٣ بالتات بكود لكل واحدة', add.status + ' ' + String(add.body).slice(0, 160));
  const codes = (add.json && add.json.codes) || [];
  ok(codes.length === 3 && /^PLT-\d{6}$/.test(codes[0]), 'الكود هو نفسه محتوى الـQR (PLT-000001)', codes[0]);

  // ١-ب) الكود اللي رجع من الـAPI موجود فعلًا في جدول البالتات (مش رد فاضي)
  const stored = rowFromFile('SELECT code,state FROM pallets WHERE code=?', codes[0]);
  ok(!!stored && stored.code === codes[0] && stored.state === 'في المخزن', 'البالتة اللي رجعت من الـAPI متخزنة فعلًا في ملف الـDB', stored);

  // ٢) خروج للعميل بميعاد رجوع فات
  const send1 = await call('POST', '/api/pallets/send', { cookie: opsCookie, body: { code: codes[0], client: 'CD-001', operation: 'OP-2026-101', due_at: '2020-01-10' } });
  ok(send1.status === 200 && send1.json && send1.json.state === 'عند العميل', 'الخروج للعميل بيسجل الحالة والعميل', send1.status + ' ' + String(send1.body).slice(0, 160));

  // ٣) نفس البالتة ما تخرجش مرتين
  const send2 = await call('POST', '/api/pallets/send', { cookie: opsCookie, body: { code: codes[0], client: 'CD-002' } });
  ok(send2.status === 400 && /مش في المخزن/.test(String((send2.json && send2.json.error) || '')), 'خروج بالتة خارجة بالفعل بيترفض ٤٠٠ بسبب', send2.status);

  // ٤) خروج من غير عميل يترفض
  const sendNoClient = await call('POST', '/api/pallets/send', { cookie: opsCookie, body: { code: codes[1] } });
  ok(sendNoClient.status === 400 && /العميل مطلوب/.test(String((sendNoClient.json && sendNoClient.json.error) || '')), 'خروج من غير عميل بيترفض', sendNoClient.status);

  // ٥) المتأخرات
  const late = await call('GET', '/api/pallets/overdue', { cookie: opsCookie });
  ok(late.status === 200 && late.json && late.json.count === 1 && late.json.rows[0].code === codes[0], 'المتأخرات بترجّع البالتة اللي فات ميعادها', late.json && late.json.count);

  // ٦) الرصيد لكل عميل
  const bal = await call('GET', '/api/pallets/balance', { cookie: opsCookie });
  const balRow = bal.json && bal.json.rows ? bal.json.rows.find(r => r.client === 'CD-001') : null;
  ok(bal.status === 200 && !!balRow && Number(balRow.n) === 1, 'رصيد العميل CD-001 = بالتة واحدة', balRow);
  ok(!!balRow && Number(balRow.overdue) === 1, 'والرصيد بيوضح إن عليه واحدة متأخرة', balRow && balRow.overdue);

  // ٧) مسح الكود بيرجّع تاريخ الحركة
  const scan = await call('GET', '/api/pallets/scan?code=' + encodeURIComponent(codes[0]), { cookie: opsCookie });
  ok(scan.status === 200 && scan.json && scan.json.pallet && scan.json.pallet.state === 'عند العميل', 'مسح الكود بيرجّع البالتة وحالتها', scan.status);
  ok(scan.json && Array.isArray(scan.json.moves) && scan.json.moves.length >= 2 && scan.json.moves[0].kind === 'خروج', 'وتاريخ الحركة (إضافة + خروج)', scan.json && scan.json.moves && scan.json.moves.map(m => m.kind));

  // ٧-ب) الحالة بعد الخروج متخزنة على القرص كمان
  const stored2 = rowFromFile('SELECT state,client,due_at FROM pallets WHERE code=?', codes[0]);
  ok(!!stored2 && stored2.state === 'عند العميل' && stored2.client === 'CD-001', 'الخروج للعميل متخزن على البالتة في الملف', stored2);

  // ٨) الرجوع التالف بيفصل عن السليم
  const rec = await call('POST', '/api/pallets/receive', { cookie: opsCookie, body: { code: codes[0], condition: 'تلف — ضلع مكسور' } });
  ok(rec.status === 200 && rec.json && rec.json.state === 'تالف', 'الرجوع بحالة تلف بيحولها «تالف» مش «في المخزن»', rec.status + ' ' + String(rec.body).slice(0, 160));
  const lateAfter = await call('GET', '/api/pallets/overdue', { cookie: opsCookie });
  ok(lateAfter.json && lateAfter.json.count === 0, 'بعد الرجوع مفيش متأخرات', lateAfter.json && lateAfter.json.count);

  // ٩) الأدوار: السيلز يشوف ومش بيكتب
  const salesRead = await call('GET', '/api/pallets', { cookie: salesCookie });
  ok(salesRead.status === 200, 'السيلز يقدر يقرا البالتات', salesRead.status);
  const salesWrite = await call('POST', '/api/pallets/add', { cookie: salesCookie, body: { count: 1 } });
  ok(salesWrite.status === 403, 'والسيلز ما يقدرش يضيف بالتة (٤٠٣)', salesWrite.status);
  const anon = await call('GET', '/api/pallets', {});
  ok(anon.status === 401 || anon.status === 403, 'من غير تسجيل دخول مفيش وصول', anon.status);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
