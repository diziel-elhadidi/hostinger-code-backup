'use strict';
// ============================================================================
// TRUCK-PCT-SETTINGS — نصيب العربية الافتراضي (truck_pct) بقى إعداد للمالك.
//   قبل كده كان مكتوب في الكود بس (ratedefaults.js:26 = 0.9) ومفيش مكان يعدّله من الشاشة.
//   اللي بيتقاس على السيرفر الحقيقي:
//     ١) PUT /api/settings {truck_pct: 0.8} بحساب المالك ⇒ ٢٠٠ والإعداد اتخزن
//     ٢) GET /api/meta بيرجّع truck_pct = 0.8
//     ٣) القسمة الحقيقية: التحذير BELOW_SUPPLIER بيقارن بـ truck_pct ⇒ بيظهر على ٠٫٨ ومابيظهرش على ٠٫٩
//     ٤) قيمة برّه النطاق (١٫٥) بترجع ٤٠٠ ومابتتخزنش
//     ٥) غير المالك مايقدرش يعدّله (٤٠٣)
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { EventEmitter } = require('node:events');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-truckpct');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Rv!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const stubP = (rel, ex) => { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) {} };
stubP('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stubP('../procsafe', { alert: () => {}, note: () => {}, warn: () => {} });

const D = require('../db');
const { server } = require('../server');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com' }); }
function sess(uid) { const tok = require('node:crypto').randomBytes(24).toString('hex'); ins('sessions', { token: D.th(tok), user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, body, cookie) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = { 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'tpct' };
    if (cookie) req.headers.cookie = cookie;
    req.socket = { remoteAddress: '9.9.9.9' }; req.destroy = () => {};
    req._rb = Promise.resolve(body || {});
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', on() {}, once() {}, removeListener() {}, emit() {}, writableEnded: false, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) {} finish({ status: this.status, json: j, body: this.body }); } };
    try { server.emit('request', req, res); } catch (e) { finish({ status: 0, json: null, body: String(e && e.message) }); }
  });
}

(async () => {
  const owner = user('melhadidi', 'admin');
  try { ins('owner_accounts', { username: 'melhadidi', at: new Date().toISOString() }); } catch (e) {}
  const other = user('tp.ops', 'operations');
  const ck = 'sid=' + sess(owner), ck2 = 'sid=' + sess(other);

  // ٠) الافتراضي موجود في الإعدادات
  const def = require('../meta').DEFAULT_SETTINGS;
  ok(def && def.truck_pct === 0.8, 'meta.DEFAULT_SETTINGS فيه truck_pct = ٠٫٨ (قرار محمد ٣١ ديسمبر)', def && def.truck_pct);

  // ١) غير المالك مرفوض
  const r0 = await call('PUT', '/api/settings', { truck_pct: 0.8 }, ck2);
  ok(r0.status === 403, 'موظف عمليات مايقدرش يعدّل truck_pct (٤٠٣)', r0.status);

  // ٢) قيمة برّه النطاق مرفوضة
  const r1 = await call('PUT', '/api/settings', { truck_pct: 1.5, account_password: 'pw-melhadidi' }, ck);
  ok(r1.status === 400, 'قيمة ١٫٥ مرفوضة (٤٠٠)', { s: r1.status, b: String(r1.body).slice(0, 120) });
  ok(String(D.getSettings().truck_pct || '') !== '1.5', 'القيمة الغلط ماتخزنتش', D.getSettings().truck_pct);

  // ٣) المالك بيعدّل
  const r2 = await call('PUT', '/api/settings', { truck_pct: 0.8, account_password: 'pw-melhadidi' }, ck);
  ok(r2.status === 200, 'المالك عدّل truck_pct لـ٠٫٨ (٢٠٠)', { s: r2.status, b: String(r2.body).slice(0, 140) });
  ok(Math.abs(+D.getSettings().truck_pct - 0.8) < 1e-9, 'الإعداد اتخزن ٠٫٨', D.getSettings().truck_pct);

  // ٤) /api/meta بيرجّعه
  const m = await call('GET', '/api/meta', null, ck);
  ok(m.status === 200 && m.json && m.json.settings && Math.abs(+m.json.settings.truck_pct - 0.8) < 1e-9, 'GET /api/meta بيرجّع truck_pct = ٠٫٨ للشاشة', m.json && m.json.settings && m.json.settings.truck_pct);

  // ٥) القسمة الحقيقية بتتحرك بالتحذير: مورد ٤٩٥٠٠ على سعر ٦١٥٠٠
  const PL = require('../pricelayer');
  const w8 = PL.splitPrice(61500, 'single', 49500, 0, null, { operation: 'OP-TP8' });
  ok(!!w8.warn_below_supplier && w8.warn_below_supplier.code === 'SPLIT-BELOW-SUPPLIER', 'على ٠٫٨ (٤٩٢٠٠ < ٤٩٥٠٠) التحذير بيظهر', w8.warn_below_supplier && w8.warn_below_supplier.code);
  const r3 = await call('PUT', '/api/settings', { truck_pct: 0.9, account_password: 'pw-melhadidi' }, ck);
  ok(r3.status === 200, 'رجّعنا truck_pct لـ٠٫٩ (٢٠٠)', r3.status);
  const w9 = PL.splitPrice(61500, 'single', 49500, 0, null, { operation: 'OP-TP9' });
  ok(!w9.warn_below_supplier, 'على ٠٫٩ (٥٥٣٥٠ > ٤٩٥٠٠) التحذير مابيظهرش', w9.warn_below_supplier && w9.warn_below_supplier.code);

  console.log('TRUCK-PCT-SETTINGS: ' + pass + ' ناجح · ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ TRUCK-PCT-SETTINGS: انهار — ' + (e && e.message)); process.exit(1); });
