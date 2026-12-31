'use strict';
// ============================================================================
// TEST-APP-ROUTES-20261223 — المسارات اللي التطبيقات المنشورة بتناديها
//   تشغيل: node test/app-routes-20261223.test.js
//
//   UI-012/UI-172: `GET portal/referral` = نفس رد `portal/client-room/referral`
//   UI-016:        `POST driver/incident` بيسجّل في incidents + إشعار، والسقف ٢٠
//   UI-017:        `POST driver/arrive-load` = نفس منطق driver/status (مش ٤٠٤)
//
//   مفيش بورت TCP: بنضرب السيرفر في نفس العملية بـserver.emit('request').
// ============================================================================
const path = require('path'), fs = require('fs'), os = require('os'), { EventEmitter } = require('events');
// مجلد بيانات مؤقت بنفس قاعدة test/_drill.js و test/agent-roster.test.js: اسم يبدأ
// dz-test- + ملف .drill جواه، عشان envguard يقبله كدريل. لو run-all حاطط DATA_DIR
// صالح بنستخدمه زي ما هو.
if (!process.env.DATA_DIR) {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-approutes-'));
  fs.writeFileSync(path.join(DIR, '.drill'), '');
  process.env.DATA_DIR = DIR;
  process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } });
}
process.env.ADMIN_PASSWORD = 'Ar2!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; } else { T.fail.push(name + (extra !== undefined ? ' :: ' + extra : '')); } };

const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, party, opts) {
  const h = D.hashPw('pw-' + name);
  return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.com', phone: '0100' + name.length, party: party || null }, opts || {}));
}
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

const { server } = require('../server');

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; },
      getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); },
    };
    server.emit('request', req, res);
    setTimeout(() => {
      if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body)));
      req.emit('end');
    }, 25);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 8000);
  });
}

// ---------- بيانات ----------
const CP = 'CD-AR2-01', DRV = 'DR-AR2-01', OP = 'OP-AR2-0001';
ins('parties', { code: CP, name: 'عميل المسارات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000009011', is_test: 0 });
ins('drivers', { code: DRV, name: 'سواق المسارات', phone: '01770009011', status: 'نشط', approval: 'معتمد', is_test: 0 });
const uClient = user('u-ar2-client', 'portal', CP);
const uDrv = user('u-ar2-drv', 'driver', DRV, { phone_verified: 1 });
D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(uDrv, DRV);
const tokClient = sess(uClient), tokDrv = sess(uDrv);

ins('operations', {
  code: OP, date: K_today(), driver: DRV, truck: 'TR-AR2-01',
  status: 'جاري التنفيذ', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', approval: 'معتمد',
  price_mode: 'سعر ثابت', from_place: 'الإسكندرية', to_place: 'القاهرة', cargo: 'بضاعة',
  // التسعير لازم يكون متحدد: «تم التحميل» ممنوع قبل سعر العميل (driver.js:221).
  calc: 'للنقلة', c_rate: 15000, qty_plan: 1, tons: 20,
});
// موظف تشغيل عشان إشعار البلاغ يطلع فعلًا (staffExact بيرجع فاضي لو مفيش موظفين).
const uOps = user('u-ar2-ops', 'operations');
function K_today() { try { return require('../compute').todayISO(); } catch (e) { return new Date().toISOString().slice(0, 10); } }

const incidentsOf = (code) => D.db.prepare('SELECT * FROM incidents WHERE code=?').get(code);

(async () => {
  // ---------- UI-012 / UI-172 ----------
  const a = await call('GET', '/api/portal/referral', { cookie: 'csid=' + tokClient });
  const b = await call('GET', '/api/portal/client-room/referral', { cookie: 'csid=' + tokClient });
  ok('UI-012: portal/referral بيرد ٢٠٠', a.status === 200, a.status + ' ' + a.body.slice(0, 120));
  ok('UI-012: فيه كود إحالة', !!(a.json && a.json.code), a.body.slice(0, 120));
  ok('UI-012: نفس رد client-room بالحرف',
    !!(a.json && b.json && a.json.code === b.json.code && a.json.share_link === b.json.share_link),
    JSON.stringify({ a: a.json && a.json.code, b: b.json && b.json.code }));
  ok('UI-012: client-room/referral نفسه لسه شغال', b.status === 200, b.status);

  // ---------- UI-016 ----------
  const inc = await call('POST', '/api/driver/incident', { cookie: 'csid=' + tokDrv, body: { type: 'عطل أو حادث', details: 'العجلة الخلفية فرقعت على الطريق الزراعي', code: OP } });
  ok('UI-016: البلاغ بيرد ٢٠٠', inc.status === 200, inc.status + ' ' + inc.body.slice(0, 140));
  const code = inc.json && inc.json.code;
  ok('UI-016: رجّع كود بلاغ', !!code, inc.body.slice(0, 120));
  const row = code ? incidentsOf(code) : null;
  ok('UI-016: الصف اتسجل في incidents', !!row, code);
  ok('UI-016: الحالة «مفتوح»', !!(row && row.status === 'مفتوح'), row && row.status);
  ok('UI-016: مربوط بالنقلة', !!(row && String(row.operation || '') === OP), row && row.operation);
  let notes = [];
  try { notes = D.db.prepare("SELECT * FROM notifications WHERE title LIKE '%بلاغ%'").all(); } catch (e) { notes = []; }
  ok('UI-016: إشعار للتشغيل اتعمل', notes.length >= 1, notes.length);

  const short = await call('POST', '/api/driver/incident', { cookie: 'csid=' + tokDrv, body: { details: 'عطل' } });
  ok('UI-016: تفاصيل أقل من ٥ حروف = ٤٠٠', short.status === 400, short.status);

  // السقف: ٢٠ بلاغ مفتوح
  const who = 'من التطبيق: ' + 'u-ar2-drv';
  for (let i = 0; i < 25; i++) ins('incidents', { date: K_today(), type: 'عطل أو حادث', status: 'مفتوح', title: 'حشو ' + i, details: 'حشو للاختبار', reported_by: who });
  const over = await call('POST', '/api/driver/incident', { cookie: 'csid=' + tokDrv, body: { details: 'بلاغ بعد السقف' } });
  ok('UI-016: السقف ٢٠ شغال (٤٠٠)', over.status === 400, over.status + ' ' + over.body.slice(0, 120));

  // ---------- UI-017 ----------
  // صورة التحميل إجبارية قبل «تم التحميل» (قرار ١٣ ديسمبر) — من غيرها الرد ٤٠٠ صح.
  ins('attachments', { entity: 'operations', ref_code: OP, kind: 'صور التحميل', name: 'load.jpg', mime: 'image/jpeg', size: 1234, stored: 'load.jpg', created_at: new Date().toISOString(), created_by: 'u-ar2-drv' });
  const arr = await call('POST', '/api/driver/arrive-load', { cookie: 'csid=' + tokDrv, body: { code: OP } });
  ok('UI-017: arrive-load مش ٤٠٤', arr.status !== 404, arr.status + ' ' + arr.body.slice(0, 140));
  ok('UI-017: بيرد ٢٠٠ أو ٤٠٩ (مسار الأحداث الجديد)', arr.status === 200 || arr.status === 409, arr.status + ' ' + arr.body.slice(0, 180));
  if (arr.status === 200) ok('UI-017: المرحلة اتقدمت', !!(arr.json && arr.json.ok), arr.body.slice(0, 120));

  console.log('PASS', T.pass);
  if (T.fail.length) { console.log('FAIL', T.fail.length); T.fail.forEach(f => console.log(' -', f)); process.exit(1); }
  process.exit(0);
})();
