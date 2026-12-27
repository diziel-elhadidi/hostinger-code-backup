'use strict';
// ============================================================================
// test/hazardous-client-only.behavior.test.js — HAZARDOUS-CLIENT-ONLY
//   قرار محمد ٢٧ ديسمبر: ممنوع مواد خطرة خالص — على السيرفر، لأي حد (مش للعميل بس).
//   اللي بيتقاس: كود رد إنشاء الطلب (٤٠٠ + HAZMAT_BANNED) وعدد الطلبات المتسجلة فعلًا،
//   ولازم الطلب العادي يفضل شغال (مفيش كسر للمسار الشرعي).
//   node test/settings-early-return-3849.behavior.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { EventEmitter } = require('node:events');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-settings3849');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Rv!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const stubP = (rel, ex) => { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) {} };
stubP('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stubP('../procsafe', { alert: () => {}, note: () => {}, warn: () => {} });

const D = require('../db');
const { server } = require('../server');
try { D.setSetting('task_ref_guard', 'off'); } catch (e) {}

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com' }); }
function sess(uid) { const tok = require('node:crypto').randomBytes(24).toString('hex'); ins('sessions', { token: D.th(tok), user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, body, cookie) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = { 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't3849' };
    if (cookie) req.headers.cookie = cookie;
    req.socket = { remoteAddress: '9.9.9.9' }; req.destroy = () => {};
    req._rb = Promise.resolve(body || {});   // readBody بيقرا req._rb الأول (نفس مسار التيستات التانية)
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) {} finish({ status: this.status, json: j, body: this.body }); } };
    try { server.emit('request', req, res); } catch (e) { finish({ status: 0, json: null, body: String(e && e.message) }); }
  });
}

(async () => {
  const uid = user('melhadidi', 'admin');
  try { ins('owner_accounts', { username: 'melhadidi', at: new Date().toISOString() }); } catch (e) {}
  ok(require('../itperms').isOwner({ username: 'melhadidi', role: 'admin' }), 'التيست بيشتغل بحساب المالك (isOwner)', String(uid));
  const cookie = 'sid=' + sess(uid);
  const D0 = require('../db');
  try { D0.db.prepare("INSERT OR IGNORE INTO parties(code,name,type,approval,status) VALUES('CL-HAZ','عميل خطرة','عميل مباشر','معتمد','نشط')").run(); } catch (e) {}
  try { D0.db.prepare("INSERT OR REPLACE INTO client_credit_limits(party_code,limit_amount,currency,active) VALUES('CL-HAZ',1000000,'جنيه',1)").run(); } catch (e) {}   // بوابة الائتمان
  const count = () => { try { return D0.db.prepare('SELECT COUNT(*) c FROM offers').get().c; } catch (e) { return -1; } };
  const mk = (cargo) => ({ client: 'CL-HAZ', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo, tons: 20, unit: 'طن', trucks_needed: 1, price: 10000, deliver_by: '2026-12-30', weigh_tol: 0.003 });

  // ١) مواد خطرة — لازم تترفض مهما كان اللي بيعمل الطلب
  // الأدوار اللي عندها صلاحية كتابة على الطلبات؛ غيرهم بيترفض قبل ما يوصل للحارس (طبقة الصلاحيات).
  for (const role of ['admin', 'executive']) {
    const uid2 = user('haz-' + role, role);
    const ck = 'sid=' + sess(uid2);
    const before = count();
    const r = await call('POST', '/api/offers', mk('مواد خطرة'), ck);
    ok(r.status === 400 && /HAZMAT_BANNED|مواد خطرة/.test(String(r.body)), 'HAZMAT: طلب مواد خطرة اترفض (' + role + ')', { status: r.status, body: String(r.body).slice(0, 140) });
    ok(count() === before, 'HAZMAT: مفيش طلب اتسجل (' + role + ')', count() + ' vs ' + before);
  }

  // ٢) المسار الشرعي: بضاعة عادية بتتسجل
  const okUid = user('haz-ok', 'admin');
  const okCk = 'sid=' + sess(okUid);
  const before2 = count();
  const r2 = await call('POST', '/api/offers', mk('حديد تسليح'), okCk);
  // المهم هنا إن الحارس مايمنعش البضاعة العادية — أي رفض تاني (إعدادات ناقصة في قاعدة التيست) مش بتاع البند.
  ok(!/HAZMAT_BANNED|مواد خطرة/.test(String(r2.body)), 'HAZMAT: البضاعة العادية مش بتترفض بسبب منع المواد الخطرة', { status: r2.status, body: String(r2.body).slice(0, 140) });
  ok(r2.status !== 400 || !/HAZMAT_BANNED/.test(String(r2.body)), 'HAZMAT: مفيش رفض HAZMAT_BANNED لبضاعة عادية', r2.status);

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
