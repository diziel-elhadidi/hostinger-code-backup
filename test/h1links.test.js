'use strict';
// ============================================================================
// TEST-H1-LINKS-NET — H1: GET /api/links/net مقفول على طرفي الحساب + موظفي المالية
//   تشغيل: node test/h1links.test.js
//   مفيش أي بورت TCP: بنضرب السيرفر في نفس العملية بـserver.emit('request')،
//   فالمسار بيتنفذ كامل (جلسة → تحقق → محرك الحذف → الرد) من غير ما يفتح شبكة.
// ============================================================================
const path = require('path'), fs = require('fs'), os = require('os'), { EventEmitter } = require('events');
const DIR = require('./_harness').prepare('h1');   // drill dir جوه شجرة التيست (ENV GUARD) — مش os.tmpdir
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Ar!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; } else { T.fail.push(name + (extra !== undefined ? ' :: ' + extra : '')); } };

const hasTable = (t) => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, party, opts) {
  const h = D.hashPw('pw-' + name);
  return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.com', phone: '0100' + name.length, party: party || null }, opts || {}));
}
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

const { server } = require('../server');

// ---------- ضرب المسار من غير بورت ----------
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': opt.noAppHeader ? '' : 'app' }, opt.headers || {});
    { const _c = opt.noCookieGate ? (opt.cookie || '') : require('./_harness').withGate(opt.cookie); if (_c) req.headers.cookie = _c; }   // بوابة التيست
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
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 4000);
  });
}
const EXT = ['portal', 'driver', 'agent', 'applicant'];          // أدوار التطبيقات بتدخل بكوكي csid، والستاف بـsid
const login = (tok, role) => (EXT.includes(role) ? 'csid=' : 'sid=') + tok;

// ---------- البيانات ----------
const A = 'CD-H1-A', B = 'CD-H1-B', C = 'CD-H1-C';
for (const c of [A, B, C]) ins('parties', { code: c, name: 'طرف ' + c, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '0100000' + c.length, is_test: 0 });
const uA = user('h1-a', 'portal', A), uC = user('h1-c', 'portal', C), uDrv = user('h1-drv', 'driver', null), uAcc = user('h1-acc', 'accountant', null), uOps = user('h1-ops', 'operations', null);
const net = (u, role, q) => call('GET', '/api/links/net?' + q, { cookie: login(sess(u), role) });

(async () => {
  await require('./_harness').openGate(call);
  let r = await net(uA, 'portal', 'owner=' + A + '&agent=' + B);
  ok('الطرف الأول يقرا صافيه', r.status === 200 && r.json && r.json.ok, r.status);
  r = await net(uA, 'portal', 'agent=' + B);
  ok('owner الافتراضي = طرف المستخدم', r.status === 200 && r.json && r.json.owner === A, JSON.stringify(r.json));
  r = await net(uA, 'portal', 'owner=' + B + '&agent=' + A);
  ok('الطرف التاني (agent) يقرا برضه', r.status === 200, r.status);
  r = await net(uC, 'portal', 'owner=' + A + '&agent=' + B);
  ok('طرف مش من الاتنين = 403', r.status === 403, r.status);
  r = await net(uDrv, 'driver', 'owner=' + A + '&agent=' + B);
  ok('سواق = 403', r.status === 403, r.status);
  r = await net(uOps, 'operations', 'owner=' + A + '&agent=' + B);
  ok('موظف تشغيل (مش مالية) = 403', r.status === 403, r.status);
  r = await net(uAcc, 'accountant', 'owner=' + A + '&agent=' + B);
  ok('موظف مالية = 200', r.status === 200, r.status);
  r = await net(uC, 'portal', 'owner=' + A);
  ok('من غير agent = 400 (مش 403)', r.status === 400, r.status);
  console.log('PASS', T.pass, 'FAIL', T.fail.length); T.fail.forEach((f) => console.log('✗', f));
  console.log('✓'.repeat(0) + (T.fail.length ? '' : '✓ H1 كله تمام'));
  process.exit(T.fail.length ? 1 : 0);
})();
