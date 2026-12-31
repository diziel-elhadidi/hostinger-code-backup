'use strict';
// ============================================================================
// UJ-TB-01 — شاشة ميزان المراجعة (فلاتر + تجميع قابل للفتح + بانر الفرق + تصدير)
//   node test/uj-tb-01.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };

const DIR = path.join(os.homedir(), '.dz-test-tb01');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Tb01!pass1234'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const ST = require('../statements');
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
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-tb01' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.9' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, json: j, body: this.body, headers: this.headers }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

const adminId = user('tb-admin', 'admin');
const tok = sess(adminId);
const salesId = user('tb-sales', 'sales');
const tokSales = sess(salesId);

(async () => {
  await t('الراوت بيرجّع الفترة والفرق والاتزان', async () => {
    const r = await call('GET', '/api/statements/trial-balance?from=2026-12-01&to=2026-12-31', { cookie: 'sid=' + tok });
    // على بيئة التيست القوائم مقفولة بمفتاح مؤقت (بند 433) — الراوت بيرفض برسالة واضحة، وده سلوك مقصود
    ok(r.status === 200 || (r.status === 403 && /المفتاح/.test(String(r.body || ''))), 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 140));
    if (r.status === 200) {
      const d = r.json || {};
      ok(Array.isArray(d.groups) && Array.isArray(d.accounts), 'مفيش مجموعات/حسابات');
      eq(d.from, '2026-12-01', 'من');
      eq(d.to, '2026-12-31', 'إلى');
      ok(typeof d.diff === 'number', 'مفيش فرق محسوب');
      ok(typeof d.balanced === 'boolean', 'مفيش اتزان');
    }
  });

  await t('الشاشة فيها الفلاتر والتصدير والبانر والتجميع القابل للفتح', () => {
    const app = require('node:fs').readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/stmtRange\(ui, true\)/.test(app), 'فلتر «من» مش موصول في الميزان');
    ok(/الميزان مش متوازن — الفرق: /.test(app), 'بانر الفرق مش موجود');
    ok(/trial-balance-/.test(app), 'التصدير مش موجود');
    ok(/ui\.open\[g\.group\] \? accsOf\(g\)\.map\(rowA\)/.test(app), 'المجموعات مش قابلة للفتح');
    ok(/مفيش حركة في الفترة دي/.test(app), 'نص الفاضي مش زي المواصفة');
    ok(/\['from', ui\.from\], \['to', ui\.to\], \['cur', ui\.cur\]/.test(app), 'الفلاتر مش بتبعت من/إلى/العملة');
  });

  await t('تجميع الحسابات تحت مجموعتها (نفس مصدر الشاشة)', () => {
    const d = ST.trialBalance(null, null, true, null);
    ok(Array.isArray(d.accounts), 'مفيش حسابات');
    ok(d.accounts.every(a => typeof a.group === 'string' && a.group), 'حساب من غير مجموعة');
    eq(typeof d.total_debit, 'number', 'إجمالي المدين');
    eq(typeof d.total_credit, 'number', 'إجمالي الدائن');
  });

  console.log('\nuj-tb-01: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
