'use strict';
// ============================================================================
// test/g4-ASSETS-ROUTES.test.js — ASSETS-ROUTES
// (أمر main ٢٨ ديسمبر ٢٠٢٦: وحدة الأصول والإهلاك بتسجّل راوتاتها بنفسها — التسجيل
//  سطر واحد في مسار الراوتر، والصلاحية جوه الوحدة. عميل ⇒ ٤٠٣ · الستاف المالي ⇒ ٢٠٠ ·
//  وترحيل الشهر مرتين ⇒ مفيش قيد تاني.)
// التشغيل: node test/g4-ASSETS-ROUTES.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-assets');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
let AS; try { AS = require('../assets'); } catch (e) { console.log('x ASSETS-ROUTES: assets.js مش موجود (' + e.message + ')'); console.log('\nالنتيجة: 0 ✓ / 1 ✗'); process.exit(1); }

const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try {
    const handled = await AS.route({ req, res, p, method, u, send, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
}

const CLIENT = { username: 'client1', role: 'portal', name: 'عميل', id: 41 };
const ACC = { username: 'acc1', role: 'accountant', name: 'محاسب', id: 42 };
const DRIVER = { username: 'drv1', role: 'driver', name: 'سواق', id: 43 };

(async () => {
  console.log('== ASSETS-ROUTES: التسجيل سطر واحد في الراوتر ==');
  const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok('server.js بيمرّر مسار assets للوحدة (سطر واحد، مفيش راوت مكتوب بإيد)', /require\('\.\/assets'\)\.route\(ctx\)/.test(srv));
  ok('assets.js بيصدّر register + route (مفيش تعديل في الراوتر بره السطر)', typeof AS.register === 'function' && typeof AS.route === 'function');

  console.log('== ASSETS-ROUTES: الصلاحية جوه الوحدة ==');
  let r = await call(['assets'], 'GET', CLIENT);
  ok('عميل ⇒ ٤٠٣ (مش ٢٠٠ فاضي)', r.status === 403 && /الأصول والإهلاك/.test(String(r.error || '')), { status: r.status, error: r.error });
  r = await call(['assets'], 'GET', DRIVER);
  ok('سواق ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  r = await call(['assets'], 'GET', null);
  ok('من غير تسجيل دخول ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  r = await call(['assets'], 'GET', ACC);
  ok('الستاف المالي (محاسب) ⇒ ٢٠٠', r.status === 200, { status: r.status, error: r.error });
  r = await call(['assets'], 'POST', CLIENT, { name: 'عربية', cost: 1000, life_months: 10 });
  ok('عميل مايضيفش أصل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  r = await call(['assets', 'X1', 'post'], 'POST', CLIENT, { month: '2026-12' });
  ok('عميل مايرحّلش شهر ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });

  console.log('== ASSETS-ROUTES: الترحيل مرتين مايعملش قيد تاني ==');
  const add = await call(['assets'], 'POST', ACC, { code: 'AS-1', name: 'عربية تجريبية', cost: 12000, months: 12, start_month: '2026-01' });
  ok('إضافة أصل بالستاف المالي ⇒ ٢٠٠', add.status === 200 || add.status === 201, { status: add.status, error: add.error, payload: add.payload });
  const id = (add.payload && (add.payload.id || add.payload.code || (add.payload.asset && add.payload.asset.asset && add.payload.asset.asset.code) || (add.payload.asset && add.payload.asset.code))) || null;
  if (id) {
    const p1 = await call(['assets', String(id), 'post'], 'POST', ACC, { month: '2026-02' });
    ok('ترحيل الشهر الأول ⇒ ٢٠٠', p1.status === 200, { status: p1.status, error: p1.error, payload: p1.payload });
    const p2 = await call(['assets', String(id), 'post'], 'POST', ACC, { month: '2026-02' });
    ok('ترحيل نفس الشهر تاني ⇒ مفيش قيد جديد (مش خطأ كاسر)', p2.status === 200 || p2.status === 409, { status: p2.status, error: p2.error, payload: p2.payload });
    const cnt = (() => { try { return D.db.prepare("SELECT COUNT(*) c FROM gl_entries WHERE source='depreciation'").get().c; } catch (e) { return -1; } })();
    ok('قيد الإهلاك في الدفتر واحد بس للشهر', cnt <= 1, { gl_entries: cnt });
  } else {
    ok('ترحيل الشهر مرتين (محتاج id من الإضافة)', false, add.payload);
  }

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
