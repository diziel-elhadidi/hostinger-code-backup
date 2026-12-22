'use strict';
// ============================================================================
// UJ-PTN-5 — تبادل بيانات الشريك (تصدير)
//   node test/uj-ptn-5.test.js
//
// معيار القبول في الشيت: افتح شاشة الشريك (تبويب الشريك) → زر تبادل/تصدير بيانات
// بيطلّع ملف فيه بيانات الشريك المتفق عليها.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };

const DIR = path.join(os.homedir(), '.dz-test-ptn5');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Ptn5!pass1234'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const PE = require('../partnerexport');
const PR = require('../partners');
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
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-ptn5' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.7' }; req.destroy = () => { };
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

(async () => {
  await t('build(): CSV فيه اسم الشريك وحصته ونصيبه وتوزيعاته وأرقامه', () => {
    const csv = PE.build({
      period: '2026-11', cur: 'EGP',
      partner: { code: 'P-1', name: 'شريك أول', share_pct: 0.25, month_amount: 12500, dues: { due: 3000, pending: 500 }, performance: { party: 'P-1', trips: 4, revenue: 90000, margin: 12000 } },
      company: { revenue: 500000, net_profit: 50000 },
      distribution: [{ period: '2026-10', share_pct: 0.25, amount: 10000, commission: 200, status: 'مصروف', paid_at: '2026-11-02T10:00:00Z' }],
    });
    ok(csv.includes('شريك أول'), 'اسم الشريك مش في الملف');
    ok(csv.includes('25'), 'الحصة مش في الملف');
    ok(csv.includes('12500'), 'نصيب الشهر مش في الملف');
    ok(csv.includes('500000'), 'إيراد الشركة مش في الملف');
    ok(csv.includes('2026-10'), 'التوزيعات مش في الملف');
    ok(csv.split('\r\n').length > 8, 'الملف قصير أوي');
  });

  await t('build(): مفيش أرقام شركة لما تكون محجوبة عن الشريك', () => {
    const csv = PE.build({ period: '2026-11', cur: 'EGP', partner: { code: 'P-2', name: 'شريك تاني', share_pct: 0.1, month_amount: 100, dues: { due: 0, pending: 0 } }, company: null, distribution: [] });
    ok(!csv.includes('صافي ربح الشركة'), 'أرقام الشركة ظهرت رغم إنها محجوبة');
    ok(csv.includes('شريك تاني'), 'اسم الشريك مش في الملف');
  });

  await t('CSV بيهرب الفاصلة والاقتباس (مفيش صفوف بتتكسر)', () => {
    eq(PE.csvCell('أ,ب'), '"أ,ب"', 'الفاصلة');
    eq(PE.csvCell('قال "تمام"'), '"قال ""تمام"""', 'الاقتباس');
    eq(PE.csvCell('عادي'), 'عادي', 'نص عادي');
  });

  await t('الراوت بيرجّع ملف CSV لصاحب حساب شريك مربوط', async () => {
    const uid = user('t5-partner', 'partner_owner');
    const tokP = sess(uid);
    D.db.exec("CREATE TABLE IF NOT EXISTS partners (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, kind TEXT, username TEXT, status TEXT, share_pct REAL, created_at TEXT)");
    D.db.prepare("INSERT OR REPLACE INTO partners(code,name,kind,username,status,share_pct,created_at) VALUES('P-T5','شريك التيست','فرد','t5-partner','نشط',0.2,?)").run(D.now());
    const r = await call('GET', '/api/partners/me/export?month=2026-11&cur=EGP', { cookie: 'sid=' + tokP });
    eq(r.status, 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 140));
    ok(/text\/csv/.test(String(r.headers['Content-Type'] || '')), 'نوع الملف مش CSV: ' + r.headers['Content-Type']);
    ok(/attachment/.test(String(r.headers['Content-Disposition'] || '')), 'مش ملف بيتنزّل');
    ok(r.body.includes('شريك التيست'), 'اسم الشريك مش في الملف الراجع');
  });

  await t('حساب مش مربوط بشريك بيترفض ٤٠٣', async () => {
    const uid = user('t5-staff', 'accountant');
    const tokS = sess(uid);
    const r = await call('GET', '/api/partners/me/export', { cookie: 'sid=' + tokS });
    eq(r.status, 403, 'الرد');
  });

  await t('الزر موجود في شاشة الشريك في app.js', () => {
    const app = require('node:fs').readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/partners\/me\/export/.test(app), 'الزر مش بينادي مسار التصدير');
    ok(/تصدير بياناتي/.test(app), 'نص الزر مش موجود');
    ok(/تبادل بياناتي/.test(app), 'عنوان بلوك التبادل مش موجود');
  });

  console.log('\nuj-ptn-5: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
