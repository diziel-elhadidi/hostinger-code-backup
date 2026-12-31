'use strict';
// UJ-PROJ-03 — إضافة موظف العميل لازم تبعت الإيميل: بإيميل → 200، من غير إيميل → 400.
// الدليل: POST /api/portal/team بجلسة صاحب الحساب (owner).
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { EventEmitter } = require('node:events');
const DIR = path.join(os.homedir(), '.dz-proj03');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Pj!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
function stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; console.log('✓ ' + name); } else { T.fail.push(name); console.log('✗ ' + name + (extra !== undefined ? ' :: ' + String(extra).slice(0, 160) : '')); } };
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, party, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.com', phone: '0100' + name.length, party: party || null }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

const { server } = require('../server');
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.9' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 25);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

(async () => {
  const CL = 'CD-PJ03';
  ins('parties', { code: CL, name: 'شركة تجربة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000303', is_test: 0 });
  const uOwn = user('own_pj03', 'portal', CL, { perms: JSON.stringify({ owner: true }) });
  const tok = sess(uOwn);
  const ck = 'csid=' + tok;
  const msgOf = (r) => String((r.json && (r.json.error || r.json.message)) || r.body || '');

  console.log('== من غير إيميل ==');
  let r = await call('POST', '/api/portal/team', { cookie: ck, body: { name: 'موظف تجربة', perms: { trips: true } } });
  console.log('  [رد]', r.status, msgOf(r).slice(0, 120));
  ok('من غير إيميل: 400', r.status === 400, r.status + ' · ' + msgOf(r));
  ok('الرسالة بتقول الإيميل إجباري', /بريد|إيميل/.test(msgOf(r)), msgOf(r));

  console.log('== بإيميل ==');
  r = await call('POST', '/api/portal/team', { cookie: ck, body: { name: 'موظف تجربة', email: 'emp.pj03@example.com', perms: { trips: true } } });
  console.log('  [رد]', r.status, msgOf(r).slice(0, 120));
  ok('بإيميل: 200', r.status === 200, r.status + ' · ' + msgOf(r));
  const created = r.json && r.json.username;
  ok('رجع يوزرنيم وكلمة سر مؤقتة', !!(created && r.json.password), JSON.stringify(r.json || {}).slice(0, 120));
  const row = created ? D.db.prepare('SELECT * FROM users WHERE username=?').get(created) : null;
  ok('الحساب اتسجل بإيميله', !!(row && String(row.email).toLowerCase() === 'emp.pj03@example.com'), row && row.email);
  ok('الحساب بانتظار التفعيل', !!(row && /"pending":true/.test(String(row.perms))), row && row.perms);

  console.log('== إيميل مستخدم قبل كده ==');
  r = await call('POST', '/api/portal/team', { cookie: ck, body: { name: 'موظف تاني', email: 'emp.pj03@example.com', perms: { trips: true } } });
  ok('إيميل مكرر: 400', r.status === 400, r.status + ' · ' + msgOf(r));


  console.log('== الواجهة بتبعت الإيميل ==');
  // السيرفر بيرفض من غير إيميل (فوق). الباقي إن شاشة العميل نفسها تبعت الإيميل.
  { const fs2 = require('node:fs'), path2 = require('node:path');
    const app = fs2.readFileSync(path2.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    const i = app.indexOf("api('portal/team', { method: 'POST'");
    const seg = i >= 0 ? app.slice(i, i + 260) : '';
    ok('لقيت نداء إنشاء الحساب في شاشة العميل', i >= 0, seg.slice(0, 80));
    ok('النداء بيبعت email', /\bemail\b/.test(seg), seg.slice(0, 160));
  }

  console.log(T.fail.length ? '\nFAILED (' + T.fail.length + ')' : '\nكل الفحوص نجحت');
  process.exit(T.fail.length ? 1 : 0);
})();
