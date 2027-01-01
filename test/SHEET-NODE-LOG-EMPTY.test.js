'use strict';
// ============================================================================
// SHEET-NODE-LOG-EMPTY — «سجل البنود» لازم يشوف سجل البنود الحقيقي
//   node test/SHEET-NODE-LOG-EMPTY.test.js
//
// العيب (١ يناير ٢٠٢٧): شاشة /dashboard («سجل البنود») بتقرا جدول dash_items من
// dash.js، ومفيش أي كود في النظام بيكتب في dash_items: لا استيراد ولا بذر ولا راوت
// إنشاء (POST /dashboard/item/<code> بيعمل تحديث لبند موجود وبيرجّع ٤٠٤ لو مش موجود).
// فالشاشة بتعرض ٠ بند · ٠ موصولة · ٠ بلا رابط، وسجل البنود الحقيقي (dev_plan، اللي
// roadmap.js بيملاه من خارطة الطريق — ٤١٥٤ بند) مش واصل لها خالص.
//
// التيست بيقيس السلوك مش النية:
//   ١) الراوتات شغالة فعلًا لما dash_items فيه صفوف (يعني العطل في المخزن مش في الكود).
//   ٢) نفس الراوتات لازم تشوف بنود dev_plan — ده اللي بيفشل لحد ما الشاشة تتوجه للمصدر الصح.
// القرار المسجّل: الشاشة تتوجه لـdev_plan (مصدر واحد)، مش مستورد يملا dash_items.
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-sheetlog');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'SheetLog!pass1234'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');

const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map((r) => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid; }
const h = D.hashPw('pw-sheetlog');
const uid = ins('users', { username: 'sheetlog-admin', name: 'sheetlog', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'sheetlog@diziel-staff.com', email_verified: 1, phone_verified: 0 });
const TOK = 'tok-sheetlog-' + Math.random().toString(36).slice(2);
ins('sessions', { token: TOK, user_id: uid, expires: Date.now() + 86400000 });

function call(method, url) {
  return new Promise((resolve) => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    req.headers = { 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-sheetlog', cookie: 'sid=' + TOK };
    req.socket = { remoteAddress: '9.9.9.6' }; req.destroy = () => { };
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, hh) { this.status = s; if (hh) Object.assign(this.headers, hh); };
    res.write = () => true;
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } fin({ status: this.status, json: j }); };
    server.emit('request', req, res);
    setTimeout(() => req.emit('end'), 10);
    setTimeout(() => fin({ status: 0, json: null, timeout: true }), 8000);
  });
}

const now = new Date().toISOString();
// سجل البنود الحقيقي: dev_plan (اللي roadmap.js بيملاه من خارطة الطريق)
const PLAN = [
  { title: 'بند خطة ١', status: 'مفتوح', ref: 'TRIP-01', group_name: 'إدارة التشغيل', evidence: 'https://example.com/ev1' },
  { title: 'بند خطة ٢', status: 'مقفول بدليل', ref: 'UJ-MONEY-02', group_name: 'الماليات', evidence: '' },
  { title: 'بند خطة ٣', status: 'مبني — مستني إثبات', ref: 'OPS-EMP-UNASSIGNED', group_name: 'إدارة التشغيل', evidence: '' }
];
for (const p of PLAN) ins('dev_plan', Object.assign({ pct: 0, pct_set: 0, owner: 'محمد', updated_at: now, created_at: now, plan_id: 1 }, p));

(async () => {
  // ١) الراوتات شغالة لما dash_items فيه صفوف — العطل في المخزن مش في الكود
  ins('dash_items', { code: 'DASH-1', title: 'بند قديم', section: 'قسم', status: 'مفتوح', owner: 'المالك', created_at: now, updated_at: now });
  const s1 = await call('GET', '/api/dashboard/summary');
  t('الراوتات موجودة وبتقرا من مخزنها (dash_items)', () => {
    ok(s1.status === 200 && s1.json && s1.json.totals, 'summary مش راجع totals (status ' + s1.status + ')');
    ok(s1.json.totals.items === 1, 'المتوقع صف واحد في dash_items وطلع ' + s1.json.totals.items);
  });
  const i1 = await call('GET', '/api/dashboard/items?limit=10');
  t('items بيرجّع صفوف مخزنها', () => {
    ok(i1.status === 200 && Array.isArray(i1.json.rows), 'items مش راجع rows');
    ok(i1.json.total === 1, 'المتوقع total=1 وطلع ' + i1.json.total);
  });

  // ٢) نفس الشاشة لازم تشوف سجل البنود الحقيقي (dev_plan)
  const s2 = await call('GET', '/api/dashboard/summary');
  t('سجل البنود بيشوف بنود dev_plan (المصدر الحقيقي)', () => {
    ok(s2.json && s2.json.totals.items === PLAN.length,
      'الشاشة شايفة ' + (s2.json && s2.json.totals.items) + ' بند، وdev_plan فيه ' + PLAN.length +
      ' — الشاشة بتقرا dash_items ومحدش بيكتب فيه. القرار المسجّل: الشاشة تتوجه لـdev_plan.');
  });
  const i2 = await call('GET', '/api/dashboard/items?limit=10');
  t('قايمة البنود بترجّع بنود dev_plan بأكوادها', () => {
    ok(i2.json && i2.json.total === PLAN.length, 'total=' + (i2.json && i2.json.total) + ' والمتوقع ' + PLAN.length);
    const codes = (i2.json.rows || []).map((r) => String(r.code || ''));
    for (const p of PLAN) ok(codes.includes(p.ref), 'كود البند ' + p.ref + ' مش ظاهر في القايمة');
  });

  console.log('\nSHEET-NODE-LOG-EMPTY: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
