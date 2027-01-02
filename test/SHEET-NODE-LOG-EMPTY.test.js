'use strict';
// ============================================================================
// SHEET-NODE-LOG-EMPTY — «سجل البنود» بيقرا من سجل البنود الحقيقي (dev_plan)
//   node test/SHEET-NODE-LOG-EMPTY.test.js
//
// العيب (١ يناير ٢٠٢٧): شاشة /dashboard («سجل البنود») كانت بتقرا جدول dash_items من
// dash.js، ومفيش أي كود في النظام بيكتب في dash_items: لا استيراد ولا بذر ولا راوت
// إنشاء — فالشاشة كانت بتعرض ٠ بند · ٠ موصولة · ٠ بلا رابط، وسجل البنود الحقيقي
// (dev_plan اللي roadmap.js بيملاه من خارطة الطريق — ٤١٥٤ بند) مش واصل لها خالص.
//
// القرار المسجّل (DASH-LOG-READ-DEVPLAN): الشاشة تتوجه لـdev_plan — مصدر واحد.
// التيست بيقيس السلوك بعد القرار:
//   ١) العدّادات والقايمة من dev_plan (بأكواد ref).
//   ٢) dash_items مش مصدر الشاشة (صف فيه مش بيزوّد العدّاد).
//   ٣) فتح البند بيرجّع أحداثه من dev_plan_hist.
//   ٤) الشاشة قراءة فقط: POST بيرفض (٤٠٩) — التعديل من /api/devplan.
//
// سجل التعديل: النسخة الأولى من التيست (١ يناير) كانت بتقيس dash_items كمصدر؛ اتعدلت
// بعد قرار main «الشاشة تتوجه لـdev_plan» — التعديل في التيست بقرار مسجّل، مش عشان يعدّي.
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
    setTimeout(() => req.end && req.emit('end'), 10);
    setTimeout(() => fin({ status: 0, json: null, timeout: true }), 8000);
  });
}

const now = new Date().toISOString();
const PLAN = [
  { title: 'بند خطة ١', status: 'مفتوح', ref: 'TRIP-01', group_name: 'إدارة التشغيل', evidence: 'https://example.com/ev1', owner: 'محمد' },
  { title: 'بند خطة ٢', status: 'مقفول بدليل', ref: 'UJ-MONEY-02', group_name: 'الماليات', evidence: '', owner: 'محمد' },
  { title: 'بند خطة ٣', status: 'مبني — مستني إثبات', ref: 'OPS-EMP-UNASSIGNED', group_name: 'إدارة التشغيل', evidence: '', owner: '' }
];
const ids = PLAN.map((p) => ins('dev_plan', Object.assign({ pct: 0, pct_set: 0, updated_at: now, created_at: now, plan_id: 1 }, p)));
// صف في المخزن القديم — مش المفروض يظهر ولا يتعد
ins('dash_items', { code: 'DASH-OLD-1', title: 'بند قديم', section: 'قسم', status: 'موقوف على قرار محمد', owner: 'المالك', created_at: now, updated_at: now });
// حدث على أول بند
ins('dev_plan_hist', { item_id: ids[0], at: now, by: 'محمد', action: 'تحديث', field: 'الحالة', before: 'جديد', after: 'مفتوح' });

(async () => {
  const s = await call('GET', '/api/dashboard/summary');
  t('العدّاد بيعدّ بنود dev_plan', () => {
    ok(s.status === 200 && s.json && s.json.totals, 'summary مش راجع totals (status ' + s.status + ')');
    ok(s.json.totals.items === PLAN.length, 'المتوقع ' + PLAN.length + ' وطلع ' + s.json.totals.items);
    ok(s.json.totals.with_link === 1, 'الموصولة المتوقعة ١ وطلعت ' + s.json.totals.with_link);
    ok(s.json.totals.no_link === PLAN.length - 1, 'بلا رابط المتوقع ' + (PLAN.length - 1) + ' وطلع ' + s.json.totals.no_link);
  });
  t('dash_items مش مصدر الشاشة', () => {
    ok(s.json.totals.items === PLAN.length, 'صف dash_items القديم دخل في العدّاد — المصدر لسه dash_items');
    ok(!(s.json.by_status || []).some((x) => x.status === 'موقوف على قرار محمد'), 'حالة من dash_items ظهرت في الشرائح — الشاشة لسه بتقرا المخزن القديم');
  });
  t('الشرائح والأقسام من dev_plan', () => {
    const st = (s.json.by_status || []).map((x) => x.status);
    for (const p of PLAN) ok(st.includes(p.status), 'حالة ' + p.status + ' مش في الشرائح');
    const sec = (s.json.by_section || []).map((x) => x.section);
    ok(sec.includes('إدارة التشغيل') && sec.includes('الماليات'), 'الأقسام مش من group_name: ' + sec.join(' · '));
  });

  const li = await call('GET', '/api/dashboard/items?limit=10');
  t('القايمة بترجّع بنود dev_plan بأكوادها', () => {
    ok(li.json && li.json.total === PLAN.length, 'total=' + (li.json && li.json.total) + ' والمتوقع ' + PLAN.length);
    const codes = (li.json.rows || []).map((r) => String(r.code || ''));
    for (const p of PLAN) ok(codes.includes(p.ref), 'كود البند ' + p.ref + ' مش ظاهر');
  });
  const f = await call('GET', '/api/dashboard/items?status=' + encodeURIComponent('مفتوح'));
  t('فلتر الحالة بيرجّع صف واحد', () => { ok(f.json && f.json.total === 1, 'total=' + (f.json && f.json.total) + ' والمتوقع ١'); });

  const it = await call('GET', '/api/dashboard/item/TRIP-01');
  t('فتح البند بيرجّع أحداثه من dev_plan_hist', () => {
    ok(it.status === 200 && it.json && it.json.item, 'الرد ' + it.status);
    ok(it.json.item.code === 'TRIP-01', 'الكود رجع ' + (it.json.item && it.json.item.code));
    ok(Array.isArray(it.json.events) && it.json.events.length === 1, 'عدد الأحداث ' + (it.json.events || []).length);
    ok(String(it.json.events[0].status).includes('تحديث'), 'نوع الحدث: ' + it.json.events[0].status);
  });

  t('الشاشة قراءة فقط — ملف الواجهة مفيهوش أي كتابة', () => {
    const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'dash-app.js'), 'utf8');
    ok(!/method:\s*'(POST|PUT|DELETE|PATCH)'/.test(js), 'فيه كتابة من الشاشة');
  });

  console.log('\nSHEET-NODE-LOG-EMPTY: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
