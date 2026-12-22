'use strict';
// ============================================================================
// UJ-ADMIN-09 — تصفير بيانات التشغيل بضوابطه من الداشبورد
//   node test/uj-admin-09.test.js
//
// العيب اللي بيتقفل: wipeops.js كان سكريبت سطر أوامر بس (DIZIEL_ALLOW_WIPE=1 + --confirm)،
// ومش متطلب من أي ملف — مفيش راوت ولا زر في الداشبورد.
// التيست بيثبت الضوابط: المالك وحده · توكن التأكيد · متغير البيئة · ومفيش مسح من غيرهم.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-admin09');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Adm09!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
delete process.env.DIZIEL_ALLOW_WIPE;
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const W = require('../wipeops');
const ROOT = path.join(__dirname, '..');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-adm09' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.2' }; req.destroy = () => { };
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

const adminId = user('t09-admin', 'admin');
const tok = sess(adminId);
const opId = user('t09-op', 'operations');
const tokOp = sess(opId);
const opsCount = () => { try { return +D.db.prepare('SELECT COUNT(*) c FROM operations').get().c; } catch (e) { return 0; } };

(async () => {
  await t('الراوت موجود وبيرجّع خطة التصفير (dry run) للمالك/الأدمن', async () => {
    const r = await call('GET', '/api/wipe-ops', { cookie: 'sid=' + tok });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 140));
    ok(r.json && r.json.dry === true, 'مش dry run');
    ok(typeof r.json.opsTables === 'number' && typeof r.json.opsRows === 'number', 'مفيش أعداد');
  });

  await t('غير المالك/الأدمن بيترفض ٤٠٣', async () => {
    const r = await call('GET', '/api/wipe-ops', { cookie: 'sid=' + tokOp });
    ok(r.status === 403, 'الرد: ' + r.status);
  });

  await t('توكن تأكيد غلط = ٤٠٠ ومفيش أي مسح', async () => {
    const before = opsCount();
    const r = await call('POST', '/api/wipe-ops', { cookie: 'sid=' + tok, body: { confirm: 'غلط' } });
    ok(r.status === 400, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 140));
    ok(opsCount() === before, 'في صفوف اتمسحت رغم الرفض');
  });

  await t('من غير DIZIEL_ALLOW_WIPE=1 = رفض حتى بالتوكن الصح', async () => {
    const before = opsCount();
    const r = await call('POST', '/api/wipe-ops', { cookie: 'sid=' + tok, body: { confirm: W.CONFIRM } });
    ok(r.status === 400, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    ok(opsCount() === before, 'في صفوف اتمسحت والمفتاح مقفول');
  });

  await t('الزر موجود في شاشة الإعدادات وبينادي المسار', () => {
    const app = require('node:fs').readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/function wipeOpsPanel\(/.test(app), 'الدالة مش موجودة');
    ok(/main\.appendChild\(wipeOpsPanel\(\)\)/.test(app), 'الزر مش متوصّل');
    ok(/api\('wipe-ops'/.test(app), 'الشاشة مش بتنادي المسار');
  });


  await t('لو فيه مالك معلّم، أدمن تاني بيترفض والمالك بيدخل', async () => {
    const ownerId = user('t09-owner', 'admin');
    const tokOwner = sess(ownerId);
    D.db.prepare("INSERT OR REPLACE INTO owner_accounts (username, decision_txt, set_by, at) VALUES ('t09-owner','test','test',?)").run(new Date().toISOString());
    const r1 = await call('GET', '/api/wipe-ops', { cookie: 'sid=' + tok });
    ok(r1.status === 403, 'أدمن مش مالك: الرد ' + r1.status);
    const r2 = await call('GET', '/api/wipe-ops', { cookie: 'sid=' + tokOwner });
    ok(r2.status === 200, 'المالك: الرد ' + r2.status);
    D.db.prepare("DELETE FROM owner_accounts WHERE username='t09-owner'").run();
  });

  console.log('\nuj-admin-09: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
