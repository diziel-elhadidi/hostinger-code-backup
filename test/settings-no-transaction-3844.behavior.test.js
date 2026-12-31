'use strict';
// ============================================================================
// test/settings-no-transaction-3844.behavior.test.js — SETTINGS-NO-TRANSACTION-3844
//   العيب: صف التاريخ + ٣ setSetting + التدقيق كل واحد لوحده — فشل في النص بيسيب حالة جزئية
//   (عربون اتحفظ، تحميل لأ) والمستخدم يشوف خطأ والقاعدة نص متغيرة.
//   القيمة اللي بتتقاس: الإعدادات المخزَّنة بعد فشل متعمَّد في نص الحفظ + صفوف التاريخ.
//   node test/settings-early-return-3849.behavior.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { EventEmitter } = require('node:events');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), 'dz-test-' + 'settings-no-transaction-3844');   // SETTINGS-FAMILY-ISOLATED: كل ملف بمجلد باسمه — كانت الخمسة على مجلد واحد فالتشغيل المتوازي بيتخانق على القاعدة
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
  // قبل: ضريبة ١٤٪ (الافتراضي) وعربون ١٠٪
  const before = D.getSettings() || {};
  const vat0 = before.vat_rate == null ? 0.14 : +before.vat_rate;
  ok(true, 'قبل الطلب: عربون ' + (before.pay_sched_deposit == null ? 10 : before.pay_sched_deposit) + '٪');

  // طلب واحد فيه جدول السداد + نسبة الضريبة + عمولة ديزل — كله في نفس الـPUT
  // فشل متعمَّد في نص الحفظ: الكاتب بيرمي على آخر مفتاح
  const orig = D.setSetting;
  D.setSetting = function (k, v, who) { if (k === 'pay_sched_before_unload') throw new Error('قاعدة مشغولة (اختبار)'); return orig.call(D, k, v, who); };
  let r;
  try { r = await call('PUT', '/api/settings', { pay_sched: { deposit: 20, after_load: 50, before_unload: 30 }, account_password: 'pw-melhadidi' }, cookie); }
  finally { D.setSetting = orig; }
  ok(r.status >= 400, 'SETTINGS-3844: الفشل في نص الحفظ بيرجع خطأ (مش ٢٠٠)', { status: r.status, body: String(r.body).slice(0, 120) });
  const after = D.getSettings() || {};
  ok(Math.abs(+after.pay_sched_deposit - 10) < 1e-9, 'SETTINGS-3844: مفيش حفظ جزئي — العربون لسه ١٠٪', String(after.pay_sched_deposit));
  ok(Math.abs(+after.pay_sched_after_load - 50) < 1e-9, 'SETTINGS-3844: التحميل لسه ٥٠٪', String(after.pay_sched_after_load));
  let n = -1; try { n = D.db.prepare('SELECT COUNT(*) c FROM pay_sched_history').get().c; } catch (e) {}
  ok(n === 0, 'SETTINGS-3844: مفيش صف تاريخ لمعاملة فشلت', String(n));

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
