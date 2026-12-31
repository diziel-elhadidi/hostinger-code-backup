'use strict';
// ============================================================================
// test/paysched-settings-screen.behavior.test.js — PAY_SCHED-SETTINGS-SCREEN
//   العيب: مفيش شاشة بتبعت pay_sched ولا مسار بيرجّع النسب — الحفظ موجود ومفيش مستخدم له.
//   اللي بيتقاس: مسار القراءة بيرجّع النسب الحالية، والصفحة بتتخدم، والجسم اللي الشاشة بتبنيه
//   (public/paysched-settings.js) بيتحفظ فعلًا وبيغيّر الإعدادات المخزَّنة. وكمان المدخلات الغلط
//   بتترفض قبل ما تتبعت.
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
  const SCR = require('../public/paysched-settings.js');
  ok(!!SCR && typeof SCR.buildBody === 'function', 'PAY_SCHED-SCREEN: وحدة الشاشة موجودة وبتبني جسم الطلب');

  // ١) التحقق في الشاشة: مجموع مش ١٠٠ = رفض قبل الإرسال
  let bad1 = null; try { SCR.buildBody({ deposit: 20, after_load: 50, before_unload: 40 }, 'x'); } catch (e) { bad1 = e; }
  ok(bad1 && /١٠٠|100/.test(String(bad1.message)), 'PAY_SCHED-SCREEN: مجموع ١١٠٪ بيترفض في الشاشة قبل الإرسال', bad1 && String(bad1.message).slice(0, 80));
  let bad2 = null; try { SCR.buildBody({ deposit: 'عشرة', after_load: 55, before_unload: 35 }, 'x'); } catch (e) { bad2 = e; }
  ok(bad2 && bad2.code === 'PAY_SCHED_INVALID', 'PAY_SCHED-SCREEN: خانة مش رقم بتترفض في الشاشة', bad2 && bad2.code);

  // ٢) مسار القراءة بيرجّع النسب الحالية
  const g0 = await call('GET', '/api/settings/pay-sched', null, cookie);
  ok(g0.status === 200 && g0.json && Math.abs(+g0.json.deposit - 10) < 1e-9, 'PAY_SCHED-SCREEN: GET /api/settings/pay-sched بيرجّع العربون الحالي (١٠٪)', { status: g0.status, body: String(g0.body).slice(0, 120) });

  // ٣) الصفحة بتتخدم وفيها الخانات التلاتة
  const pageSrc = (() => { try { return require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'private', 'paysched-settings.html'), 'utf8'); } catch (e) { return ''; } })();
  ok(/id="deposit"/.test(pageSrc) && /id="after_load"/.test(pageSrc) && /id="before_unload"/.test(pageSrc) && /PaySchedSettings\.buildBody/.test(pageSrc), 'PAY_SCHED-SCREEN: الصفحة موجودة وفيها الخانات التلاتة وبتستخدم وحدة الشاشة', String(pageSrc.length));

  // ٤) الجسم اللي الشاشة بتبنيه بيتحفظ فعلًا
  const body4 = SCR.buildBody({ deposit: 20, after_load: 45, before_unload: 35 }, 'pw-melhadidi');
  const r = await call('PUT', '/api/settings', body4, cookie);
  ok(r.status === 200, 'PAY_SCHED-SCREEN: PUT بالجسم اللي الشاشة بتبنيه رجع 200', { status: r.status, body: String(r.body).slice(0, 140) });
  const after = D.getSettings() || {};
  ok(Math.abs(+after.pay_sched_deposit - 20) < 1e-9 && Math.abs(+after.pay_sched_after_load - 45) < 1e-9, 'PAY_SCHED-SCREEN: الإعدادات المخزَّنة بقت ٢٠/٤٥/٣٥', [after.pay_sched_deposit, after.pay_sched_after_load, after.pay_sched_before_unload].join('/'));
  const g1 = await call('GET', '/api/settings/pay-sched', null, cookie);
  ok(g1.status === 200 && g1.json && Math.abs(+g1.json.after_load - 45) < 1e-9, 'PAY_SCHED-SCREEN: القراءة بعد الحفظ بترجّع القيمة الجديدة (٤٥٪)', g1 && String(g1.body).slice(0, 120));

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
