'use strict';
// ============================================================================
// ROUTES-CLIENT-CALLS-EXIST — كل راوت بيناديه الكلاينت لازم يكون موجود في السيرفر
//   node test/ROUTES-CLIENT-CALLS-EXIST.test.js
//
// ليه: `test/uj-dashapp.test.js` كان بيدوّر على اسم الراوت **جوه ملف الكلاينت** ويقول
// «بيقرا من راوتات موجودة فعلاً» — تيست أخضر على شاشة ميتة. التيست ده بيسأل **السيرفر**
// نفسه: بيبوت السيرفر في-العملية، بياخد جلسة أدمن، وبينادي كل راوت ثابت (GET) بيطلع من
// ملفات public/*.js. اللي السيرفر يرد عليه ٤٠٤ = راوت مش موجود = نداء ميت في الشاشة.
//
// الحالات المعروفة (مش بنكسر البيلد بيها، بس مكتوبة بالسبب في baseline):
//   test/routes-client-calls-exist.baseline.json — لو راوت فيها بقى شغّال، التيست بيفشل
//   ويطلب شيله من الـbaseline (عشان القايمة ماتبقاش أرشيف كدب).
//
// الفرق بين «راوت مش موجود» و«السجل مش موجود» من رد السيرفر نفسه:
//   الراوت الناقص بيرد ٤٠٤ برسالة «مسار غير موجود» / «Route not found» (nf في server.js).
//   الراوت الموجود بس السجل مش موجود بيرد ٤٠٤ برسالة خاصة بيه («الطلب غير موجود» …).
// فالفحص بيفرّق بينهم بالرسالة، مش بالكود — والراوتات اللي بتاخد كود/معرّف بتدخل الفحص عادي.
// POST/PUT/DELETE مش داخلين (محتاجين جسم طلب).
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-routes-client');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Routes!pass1234'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');

// ---------- ١) الراوتات اللي الكلاينت بيناديها ----------
function clientRoutes() {
  const out = new Map();
  const dir = path.join(ROOT, 'public');
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.js') || f === 'main.dart.js') continue;
    let s; try { s = fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { continue; }
    const re = /api\(\s*['"]([^'"]+)['"]/g; let m;
    while ((m = re.exec(s))) {
      const tail = s.slice(m.index, m.index + 120);
      const mm = /method:\s*['"](POST|PUT|DELETE|PATCH)['"]/.exec(tail);
      let p = String(m[1]).split('?')[0].trim();
      if (p.startsWith('/api/')) p = p.slice(5); else if (p.startsWith('/')) p = p.slice(1);
      if (!p) continue;
      const method = mm ? mm[1] : 'GET';
      const key = method + ' ' + p;
      if (!out.has(key)) out.set(key, { method, p, file: f });
    }
  }
  return [...out.values()];
}
const ROUTES = clientRoutes();
// الثابت = مش بينتهي بـ/ (مش ديناميكي) ومفيهوش بناء نص
const STATIC_GET = ROUTES.filter((r) => r.method === 'GET' && !r.p.endsWith('/') && !/[+$`]/.test(r.p));

// ---------- ٢) السيرفر في-العملية ----------
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map((r) => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid; }
const h = D.hashPw('pw-routes-admin');
const uid = ins('users', { username: 'routes-admin', name: 'routes', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'routes@diziel-staff.com', email_verified: 1, phone_verified: 0 });
const TOK = 'tok-routes-' + Math.random().toString(36).slice(2);
ins('sessions', { token: TOK, user_id: uid, expires: Date.now() + 86400000 });

function call(method, url) {
  return new Promise((resolve) => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    req.headers = { 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-routes', cookie: 'sid=' + TOK };
    req.socket = { remoteAddress: '9.9.9.7' }; req.destroy = () => { };
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, hh) { this.status = s; if (hh) Object.assign(this.headers, hh); };
    res.write = () => true;
    res.end = function (b) { this.body = String(b || ''); fin({ status: this.status, body: this.body }); };
    server.emit('request', req, res);
    setTimeout(() => req.emit('end'), 10);
    setTimeout(() => fin({ status: 0, timeout: true }), 8000);
  });
}

// ---------- ٣) الـbaseline ----------
const BASE_PATH = path.join(__dirname, 'routes-client-calls-exist.baseline.json');
const baseline = (() => { try { return JSON.parse(fs.readFileSync(BASE_PATH, 'utf8')); } catch (e) { return { known: [] }; } })();
const known = new Map((baseline.known || []).map((x) => [x.route, x.why || '']));

(async () => {
  t('الراوتات اللي الكلاينت بيناديها اتقرت', () => { ok(ROUTES.length > 50, 'عدد الراوتات قليل جدًا (' + ROUTES.length + ') — القراءة بايظة'); });
  t('الفحص شغال على راوتات ثابتة (GET) كفاية', () => { ok(STATIC_GET.length > 100, 'عدد الراوتات الثابتة قليل (' + STATIC_GET.length + ')'); });

  const ROUTE_MISSING = /مسار غير موجود|Route not found/;
  const dead = [], stale = [], alive = [];
  for (const r of STATIC_GET) {
    const res = await call('GET', '/api/' + r.p);
    if (res.status === 404 && ROUTE_MISSING.test(res.body)) dead.push(r);
    else { alive.push(r); if (known.has(r.p)) stale.push(r.p); }
  }

  const newDead = dead.filter((r) => !known.has(r.p));
  const fixed = stale;

  t('مفيش راوت جديد الكلاينت بيناديه والسيرفر مش عارفه', () => {
    ok(newDead.length === 0, 'راوتات ميتة (' + newDead.length + '): ' + newDead.slice(0, 12).map((r) => r.p + ' ← public/' + r.file).join(' · '));
  });
  t('الـbaseline نظيف — كل راوت فيه لسه ميت فعلًا', () => {
    ok(fixed.length === 0, 'راوتات في الـbaseline بقت شغالة، شيلها منه: ' + fixed.join(' · '));
  });

  console.log('\nفحص ' + STATIC_GET.length + ' راوت ثابت من ' + ROUTES.length + ' راوت بيناديهم الكلاينت.');
  console.log('شغال: ' + alive.length + ' · ميت: ' + dead.length + ' (منهم ' + (dead.length - newDead.length) + ' معروفين في الـbaseline)');
  if (dead.length) console.log('الميت: ' + dead.map((r) => r.p + ' (public/' + r.file + ')').join(' · '));
  console.log('\nROUTES-CLIENT-CALLS-EXIST: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
