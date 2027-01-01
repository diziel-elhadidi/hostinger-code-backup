'use strict';
// ============================================================================
// UJ-LOAD-35 — غرامة التأخير
//   node test/uj-load-35.test.js
//
// قبل كده: النص في العقد (٠.٥٪/يوم بسقف ١٠٪) موجود ومفيش أي حساب وراه.
// التيست بيثبت الحساب: في الميعاد · فترة السماح · يوم/يومين · السقف · الإعفاء · القوى القاهرة · النولون.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };

const DIR = path.join(os.homedir(), '.dz-test-load35');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Load35!pass12'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const LP = require('../latepenalty');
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
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-load35' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.8' }; req.destroy = () => { };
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
  await t('في الميعاد أو جوه فترة السماح = صفر غرامة', () => {
    const a = LP.calc({ promised: '2026-12-10', actual: '2026-12-10', freight: 10000 });
    ok(!a.late && a.amount === 0, 'غرامة على نقلة في الميعاد: ' + JSON.stringify(a));
    const b = LP.calc({ promised: '2026-12-10', actual: '2026-12-10', freight: 10000 });   // نفس اليوم
    eq(b.amount, 0, 'نفس اليوم');
    const c = LP.calc({ promised: '2026-12-10T08:00:00Z', actual: '2026-12-10T11:00:00Z', freight: 10000 });
    ok(!c.late && c.why === 'IN_GRACE', 'فترة السماح ٤ ساعات مش شغالة: ' + JSON.stringify(c));
  });

  await t('التأخير بيتحسب ٠.٥٪ من النولون عن كل يوم', () => {
    // ميعاد 10 ينتهي 23:59، تسليم 12 ينتهي 23:59 → 48 ساعة − 4 سماح = 44 ساعة → يومين
    const r = LP.calc({ promised: '2026-12-10', actual: '2026-12-12', freight: 10000 });
    ok(r.late, 'مش متأخرة');
    eq(r.late_days, 2, 'أيام التأخير');
    eq(r.pct, 1, 'النسبة');
    eq(r.amount, 100, 'الغرامة');
    eq(r.freight, 10000, 'النولون');
  });

  await t('السقف ١٠٪: ٣٠ يوم تأخير = ١٠٪ بس', () => {
    const r = LP.calc({ promised: '2026-12-01', actual: '2026-12-31', freight: 50000 });
    eq(r.late_days, 30, 'أيام');
    eq(r.pct, 10, 'النسبة اتسقفت');
    eq(r.amount, 5000, 'الغرامة');
    eq(r.capped, true, 'capped');
  });

  await t('الإعفاء والقوى القاهرة بيوقفوا الغرامة', () => {
    eq(LP.calc({ promised: '2026-12-01', actual: '2026-12-20', freight: 10000, waived: true }).amount, 0, 'الإعفاء');
    eq(LP.calc({ promised: '2026-12-01', actual: '2026-12-20', freight: 10000, force_majeure: true }).amount, 0, 'القوى القاهرة');
    eq(LP.calc({ promised: '2026-12-01', actual: '2026-12-20', freight: 10000, waived: true }).why, 'WAIVED', 'سبب الإعفاء');
  });

  await t('من غير ميعاد متفق عليه أو من غير تسليم = مفيش غرامة (ومش بيختفي السبب)', () => {
    eq(LP.calc({ promised: null, actual: '2026-12-20', freight: 10000 }).why, 'NO_PROMISE', 'بدون ميعاد');
    eq(LP.calc({ promised: '2026-12-01', actual: null, freight: 10000 }).why, 'NOT_DELIVERED', 'بدون تسليم');
    eq(LP.calc({ promised: '2026-12-01', actual: '2026-12-20', freight: 10000 }).why, 'LATE', 'متأخرة');
  });

  await t('النسبة والسقف والسماح من الإعدادات (مش مكتوبين في الكود)', () => {
    D.setSetting('late_delivery', { pct_per_day: 1, cap_pct: 5, grace_hours: 0 });
    const r = LP.calc({ promised: '2026-12-10', actual: '2026-12-12', freight: 10000 });
    eq(r.pct_per_day, 1, 'النسبة من الإعدادات');
    eq(r.cap_pct, 5, 'السقف من الإعدادات');
    eq(r.amount, 200, 'الغرامة بالنسبة الجديدة');
    const big = LP.calc({ promised: '2026-12-01', actual: '2026-12-31', freight: 10000 });
    eq(big.pct, 5, 'السقف الجديد');
    D.setSetting('late_delivery', {});
  });

  await t('الراوت بيرجّع الغرامة لكل نقلة متسلمة في الشهر', async () => {
    // ١ يناير ٢٠٢٧: الفحص اللي قبله بيسيب الإعداد فاضي ({}) عن قصد عشان يثبت «الرفض الصريح»،
    //   فالراوت كان بيطلع ٥٠٠ لأن الإعداد ناقص مش لأن التقرير بايظ. الإعداد الصح بيتحط هنا.
    D.setSetting('late_delivery', { pct_per_day: 0.5, cap_pct: 10, grace_hours: 0 });   // الافتراضي من العقد: ٠٫٥٪/يوم بسقف ١٠٪
    const adminId = user('t35-admin', 'admin'); const tok = sess(adminId);
    D.db.exec("CREATE TABLE IF NOT EXISTS parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, type TEXT, status TEXT)");
    D.db.exec("CREATE TABLE IF NOT EXISTS offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, client TEXT, deliver_by TEXT, trip_days REAL, status TEXT)");
    ins('parties', { code: 'CL-35', name: 'عميل التيست', type: 'عميل', status: 'نشط' });
    ins('offers', { code: 'OF-35', client: 'CL-35', deliver_by: '2026-12-05', status: 'منفذ' });
    ins('operations', { code: 'OP-35', offer: 'OF-35', client: 'CL-35', start_date: '2026-12-01', delivery_date: '2026-12-07', status: 'تم التسليم', c_rate: 2000, tons: 10, is_test: 0 });
        const r = await call('GET', '/api/reports/late-penalty?month=2026-12', { cookie: 'sid=' + tok });
    eq(r.status, 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const row = (r.json.rows || []).find(x => x.code === 'OP-35');
    ok(row, 'النقلة مش في التقرير: ' + JSON.stringify((r.json.rows || []).map(x => x.code)));
    ok(row.late, 'النقلة مش متأخرة');
    eq(row.freight, 20000, 'النولون من سعر العميل');
    eq(row.late_days, 2, 'أيام التأخير');
    eq(row.amount, 200, 'الغرامة');
    eq(r.json.totals.late, 1, 'عدد المتأخرات');
    eq(r.json.totals.penalty, 200, 'إجمالي الغرامة');
  });

  await t('إعداد ناقص = ٤٠٩ برسالة مفهومة، مش ٥٠٠ خطأ داخلي', async () => {
    // UJ-LOAD-35 (١ يناير ٢٠٢٧): كان الراوت بيرجّع ٥٠٠ «خطأ داخلي» لما settings.late_delivery ناقص.
    //   الإعداد الناقص مش عطل: لازم ٤٠٩ + code واضح للشاشة. الفحص ده بيفشل قبل الإصلاح (كان ٥٠٠).
    D.setSetting('late_delivery', {});
    const adminId = user('t35-admin2', 'admin'); const tok = sess(adminId);
    const r = await call('GET', '/api/reports/late-penalty?month=2026-12', { cookie: 'sid=' + tok });
    eq(r.status, 409, 'الرد');
    ok(r.json && r.json.code === 'LATE_DELIVERY_NOT_SET', 'الكود: ' + JSON.stringify(r.json && r.json.code));
    ok(r.json && /سجّل settings\.late_delivery/.test(String(r.json.error || '')), 'الرسالة: ' + String(r.json && r.json.error).slice(0, 120));
    D.setSetting('late_delivery', { pct_per_day: 0.5, cap_pct: 10, grace_hours: 0 });
  });

  await t('الصلاحية: السيلز ممنوع (٤٠٣)', async () => {
    const uid = user('t35-sales', 'sales'); const tok = sess(uid);
    eq((await call('GET', '/api/reports/late-penalty', { cookie: 'sid=' + tok })).status, 403, 'رد السيلز');
  });

  await t('البطاقة والشاشة في #/reports', () => {
    const app = require('node:fs').readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/\['latepenalty', 'غرامة التأخير'/.test(app), 'البطاقة مش في reportTiles');
    ok(/async function pageLatePenalty\(/.test(app), 'الشاشة مش موجودة');
    ok(/api\('reports\/late-penalty'/.test(app), 'الشاشة مش بتنادي الراوت');
    ok(/k === 'latepenalty'/.test(app), 'مفيش توجيه للشاشة');
  });

  console.log('\nuj-load-35: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
