'use strict';
// ============================================================================
// UJ-VR-04 — شاشة توثيق الموبايل (السواق) + شاشة الموظف
//   node test/uj-vr-04.test.js
//
// السيرفر والعقد جاهزين من وكيل الأمان. الناقص كان الواجهة: السواق المقفول كان بياخد 403
// ورسالة خطأ عامة، ومفيش شاشة للموظف يولّد منها الكود.
// التيست بيثبت المسار كامل من الـHTTP: مقفول → طلب → توليد → كود غلط 400 → كود صح → القفل اتفك.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };

const DIR = path.join(os.homedir(), '.dz-test-vr04');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Vr04!pass1234'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const ROOT = path.join(__dirname, '..');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, extra) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 0 }, extra || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-vr04' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.5' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, json: j, body: this.body }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

const adminId = user('t04-admin', 'admin');
const tokAdmin = sess(adminId);
const opsId = user('t04-ops', 'operations');
const tokOps = sess(opsId);
const salesId = user('t04-sales', 'sales');
const tokSales = sess(salesId);
const drvId = user('t04-drv', 'driver', { phone: '01012345678', phone_verified: 0 });
const tokDrv = sess(drvId);
D.db.prepare('UPDATE users SET pv_grace=NULL WHERE id=?').run(drvId);   // حساب جديد: مقفول لحد التأكيد

(async () => {
  await t('السواق غير المتأكد: مقفول وبياخد 403 على أي شاشة، لكن phone-verify/me شغال', async () => {
    const me = await call('GET', '/api/phone-verify/me', { cookie: 'sid=' + tokDrv });
    eq(me.status, 200, 'me');
    eq(me.json.verified, false, 'verified قبل التأكيد');
    eq(me.json.has_phone, true, 'فيه رقم مسجّل');
    const home = await call('GET', '/api/driver/home', { cookie: 'sid=' + tokDrv });
    eq(home.status, 403, 'driver/home للسواق المقفول');
  });

  await t('السواق بيطلب كود، والموظف بيولّده، والكود بيوصل للحالة ready', async () => {
    const rq = await call('POST', '/api/phone-verify/request', { cookie: 'sid=' + tokDrv, body: {} });
    eq(rq.status, 200, 'request: ' + String(rq.body).slice(0, 140));
    const me1 = await call('GET', '/api/phone-verify/me', { cookie: 'sid=' + tokDrv });
    ok(['requested', 'ready'].includes(me1.json.status), 'حالة الطلب: ' + me1.json.status);
    const q = await call('GET', '/api/phone-verify/queue', { cookie: 'sid=' + tokOps });
    eq(q.status, 200, 'queue للتشغيل');
    const mine = (q.json.rows || []).find(x => x.user_id === drvId);
    ok(mine, 'السواق مش في قايمة الانتظار');
    eq(mine.verified, false, 'حالته في القايمة');
    const g = await call('POST', '/api/phone-verify/generate', { cookie: 'sid=' + tokOps, body: { user_id: drvId } });
    eq(g.status, 200, 'generate: ' + String(g.body).slice(0, 140));
    ok(/^\d{6}$/.test(String(g.json.code || '')), 'الكود مش ٦ أرقام: ' + g.json.code);
    ok(String(g.json.text || '').includes(g.json.code), 'نص واتساب مش فيه الكود');
    const me2 = await call('GET', '/api/phone-verify/me', { cookie: 'sid=' + tokDrv });
    eq(me2.json.status, 'ready', 'حالة السواق بعد التوليد');
    global.__pvcode = g.json.code;
  });

  await t('السيلز ممنوع من شاشة الموظف (403)', async () => {
    eq((await call('GET', '/api/phone-verify/queue', { cookie: 'sid=' + tokSales })).status, 403, 'queue للسيلز');
    eq((await call('POST', '/api/phone-verify/generate', { cookie: 'sid=' + tokSales, body: { user_id: drvId } })).status, 403, 'generate للسيلز');
  });

  await t('كود غلط = ٤٠٠ والقفل لسه، وكود صح = الرقم اتأكد والقفل اتفك', async () => {
    const bad = await call('POST', '/api/phone-verify/confirm', { cookie: 'sid=' + tokDrv, body: { code: '000000' } });
    eq(bad.status, 400, 'كود غلط');
    eq((await call('GET', '/api/driver/home', { cookie: 'sid=' + tokDrv })).status, 403, 'القفل لسه شغال بعد الكود الغلط');
    const good = await call('POST', '/api/phone-verify/confirm', { cookie: 'sid=' + tokDrv, body: { code: global.__pvcode } });
    eq(good.status, 200, 'تأكيد: ' + String(good.body).slice(0, 140));
    const me = await call('GET', '/api/phone-verify/me', { cookie: 'sid=' + tokDrv });
    eq(me.json.verified, true, 'verified بعد الكود الصح');
    const home = await call('GET', '/api/driver/home', { cookie: 'sid=' + tokDrv });
    ok(!/تأكد رقم موبايلك|pv_locked/.test(String(home.body || '')), 'قفل رقم الموبايل لسه شغال بعد التأكيد: ' + home.status + ' ' + String(home.body).slice(0, 120));
  });

  await t('الشاشتين موجودين في app.js ومتوصّلين', () => {
    const app = require('node:fs').readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/async function pvDriverScreen\(/.test(app), 'شاشة السواق مش موجودة');
    ok(/api\('phone-verify\/me'\)/.test(app), 'شاشة السواق مش بتقرا الحالة');
    ok(/api\('phone-verify\/request'/.test(app), 'زر طلب الكود مش موصول');
    ok(/api\('phone-verify\/confirm'/.test(app), 'زر تأكيد الكود مش موصول');
    ok(/if \(_pv && !_pv\.verified\) return pvDriverScreen\(\)/.test(app), 'تطبيق السواق مش بيفتح شاشة التوثيق');
    ok(/async function pagePhoneVerify\(/.test(app), 'شاشة الموظف مش موجودة');
    ok(/api\('phone-verify\/queue'\)/.test(app), 'شاشة الموظف مش بتقرا القايمة');
    ok(/api\('phone-verify\/generate'/.test(app), 'زر توليد الكود مش موصول');
    ok(/api\('phone-verify\/sent'/.test(app), 'زر «اتبعت» مش موصول');
    ok(/\['phoneverify', 'تأكيد أرقام السواقين'\]/.test(app), 'الشاشة مش في القايمة');
    ok(/k === 'phoneverify'/.test(app), 'مفيش توجيه للشاشة');
  });

  console.log('\nuj-vr-04: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
