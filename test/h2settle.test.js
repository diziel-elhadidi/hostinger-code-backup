'use strict';
// ============================================================================
// TEST-H1-LINKS-NET — H2: POST /api/links/settlement للمالك/الوكيل/المالية بس + سقف المبلغ بالصافي
//   تشغيل: node test/h2settle.test.js
//   مفيش أي بورت TCP: بنضرب السيرفر في نفس العملية بـserver.emit('request')،
//   فالمسار بيتنفذ كامل (جلسة → تحقق → محرك الحذف → الرد) من غير ما يفتح شبكة.
// ============================================================================
const path = require('path'), fs = require('fs'), os = require('os'), { EventEmitter } = require('events');
const DIR = require('./_harness').prepare('h2');   // drill dir جوه شجرة التيست (ENV GUARD) — مش os.tmpdir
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
const OWN = 'CD-H2-OWN', AGP = 'AG-H2-01', OTH = 'CD-H2-OTH', TRK = 'TR-H2-01';
ins('parties', { code: OWN, name: 'مالك', type: 'مالك', status: 'نشط', approval: 'معتمد', phone: '01000000071', is_test: 0 });
ins('parties', { code: OTH, name: 'عميل غريب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000072', is_test: 0 });
ins('agents', { code: AGP, name: 'وكيل', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: TRK, owner1: OWN, supplier: AGP, status: 'نشط', is_test: 0 });
ins('ledger', { code: 'LG-H2-1', party: AGP, net: 1000, currency: 'EGP', date: '2026-12-01', void: '' });
const uOwn = user('h2-own', 'portal', OWN), uOth = user('h2-oth', 'portal', OTH), uAg = user('h2-ag', 'agent', AGP), uAcc = user('h2-acc', 'accountant', null), uDrv = user('h2-drv', 'driver', null);
const post = (u, role, body) => call('POST', '/api/links/settlement', { cookie: login(sess(u), role), body });

(async () => {
  await require('./_harness').openGate(call);
  let r = await post(uOth, 'portal', { truck: TRK, amount: 1 });
  ok('عميل غريب = 403', r.status === 403, r.status + ' ' + r.body);
  r = await post(uDrv, 'driver', { truck: TRK, amount: 1 });
  ok('سواق = 403', r.status === 403, r.status);
  r = await post(uOwn, 'portal', { truck: TRK, amount: 5000 });
  ok('مبلغ أكبر من الصافي = 400 برسالة', r.status === 400 && /أكبر من صافي/.test(r.body), r.status + ' ' + r.body);
  r = await post(uOwn, 'portal', { truck: TRK, amount: 500 });
  ok('المالك + مبلغ جوه الصافي = 200 بكود ST-', r.status === 200 && r.json && /^ST-/.test(r.json.code || ''), r.status + ' ' + r.body);
  r = await post(uAg, 'agent', { truck: TRK });
  ok('الوكيل الفعّال = 200', r.status === 200, r.status + ' ' + r.body);
  r = await post(uAcc, 'accountant', { truck: TRK, amount: 1000 });
  ok('موظف مالية = 200', r.status === 200, r.status + ' ' + r.body);
  console.log('PASS', T.pass, 'FAIL', T.fail.length); T.fail.forEach((f) => console.log('✗', f));
  process.exit(T.fail.length ? 1 : 0);
})();
