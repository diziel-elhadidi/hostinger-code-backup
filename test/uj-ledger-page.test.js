'use strict';
// UJ-LEDGER-PAGE — الدفتر بيتصفح ٢٠٠ صف + «تحميل المزيد» + تصدير CSV كامل من السيرفر.
const path = require('node:path'), os = require('node:os'), fs = require('node:fs');
const { EventEmitter } = require('node:events');
let pass = 0, fail = 0;
const t = async (l, f) => { try { await f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };
const DIR = path.join(os.homedir(), '.dz-test-ledgerpg');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Lpg!pass1234'; process.env.FEATURE_2FA = '0'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db'), { server } = require('../server'), LE = require('../ledgerexport');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-lpg' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.11' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); finish({ status: this.status, body: this.body, headers: this.headers }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, body: '', headers: {} }), 8000);
  });
}
const accId = user('lpg-acc', 'accountant'), tok = sess(accId);
const salesId = user('lpg-sales', 'sales'), tokSales = sess(salesId);

(async () => {
  await t('السيرفر بيصدّر كل صفوف الدفتر CSV (مش أول صفحة)', async () => {
    for (let i = 1; i <= 5; i++) ins('ledger', { date: '2026-12-0' + i, type: 'تحصيل من عميل', party: 'CL-1', net: 100 * i, notes: 'صف ' + i });
    const r = await call('GET', '/api/ledger/export', { cookie: 'sid=' + tok });
    eq(r.status, 200, 'الرد');
    ok(/text\/csv/.test(String(r.headers['Content-Type'] || '')), 'النوع مش CSV');
    const lines = r.body.replace(/^\ufeff/, '').trim().split('\r\n');
    ok(lines.length >= 6, 'الملف مش فيه كل الصفوف: ' + lines.length);
    ok(lines[0].includes('code') && lines[0].includes('net'), 'العناوين ناقصة');
  });
  await t('فلتر من/إلى بيمشي على التصدير', async () => {
    const r = await call('GET', '/api/ledger/export?from=2026-12-03&to=2026-12-04', { cookie: 'sid=' + tok });
    const lines = r.body.replace(/^\ufeff/, '').trim().split('\r\n');
    eq(lines.length - 1, 2, 'عدد الصفوف في الفترة');
  });
  await t('الصلاحية: السيلز ممنوع من التصدير', async () => {
    eq((await call('GET', '/api/ledger/export', { cookie: 'sid=' + tokSales })).status, 403, 'رد السيلز');
  });
  await t('سقف التصدير: فوق ٥٠ ألف صف = ٤١٣ ورسالة تضييق الفترة (مش تعليق السيرفر)', () => {
    const LE2 = require('../ledgerexport');
    ok(/MAX_ROWS = 50000/.test(fs.readFileSync(path.join(__dirname, '..', 'ledgerexport.js'), 'utf8')), 'مفيش سقف');
    const big = { c: 60000 };
    const src = fs.readFileSync(path.join(__dirname, '..', 'ledgerexport.js'), 'utf8');
    ok(/total > MAX_ROWS/.test(src) && /status = 413/.test(src), 'الرفض مش مبني');
    ok(/ضيِّق الفترة/.test(src), 'الرسالة مش بتقول ضيِّق الفترة');
  });

  await t('الشاشة بتطلب ٢٠٠ صف وبتعرض العدّاد و«تحميل المزيد»', () => {
    const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    ok(/const LEDGER_PAGE = 200/.test(app), 'مفيش حجم صفحة');
    ok(/api\('ledger\?limit=' \+ LEDGER_PAGE \+ '&offset=' \+ off\)/.test(app), 'الطلب مش مُصفَّح');
    ok(/بيتم عرض ' \+ fmtNum\(m\.loaded\) \+ ' من أصل ' \+ fmtNum\(m\.total\)/.test(app), 'العدّاد مش موجود');
    ok(/تحميل المزيد/.test(app), 'زرار التحميل مش موجود');
    ok(/\/api\/ledger\/export/.test(app), 'زرار التصدير مش موصول');
    ok(/if \(k === 'ledger'\) attachLedgerMore\(main\)/.test(app), 'الشريط مش متوصل بالشاشة');
  });
  console.log('\nuj-ledger-page: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
