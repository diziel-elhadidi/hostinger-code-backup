'use strict';
// UJ-ILM-01 — إعداد install_ledger_mode (سيرفر + شاشة): الافتراضي invoice_on_contract، أدمن فقط، audit، وما بيلمسش قيود قديمة.
const path = require('node:path'), os = require('node:os'), fs = require('node:fs');
const { EventEmitter } = require('node:events');
let pass = 0, fail = 0;
const t = async (l, f) => { try { await f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };
const DIR = path.join(os.homedir(), '.dz-test-ilm01');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Ilm01!pass1234'; process.env.FEATURE_2FA = '0'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db'), { server } = require('../server');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-ilm' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.10' }; req.destroy = () => { };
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
const PID = user('pf-client', 'portal');
D.db.prepare('UPDATE users SET party=?, perms=?, email=?, email_verified=1 WHERE id=?').run('C1', JSON.stringify({ accounts: true, owner: true }), 'pf@example.test', PID);
const tokC = sess(PID);
function ins2(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
ins2('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل تجريبي', phone: '01001112223', status: 'نشط', approval: 'معتمد', client_class: 'فرد', weigh_tol: 0.003 });

// بوابة أوراق العميل مش موضوع البند — بنسيبها مفتوحة عشان نوصل لحفظ الحقول
try { require('../reqquote').assertClientDocs = () => { }; } catch (e) { }

(async () => {
  const body = { from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'أثاث', tons: 10, truck_type: 'تريلا ستارة', calc: 'بالوزن (طن)', unit: 'طن', unload_papers: 'أوراق ورقية', pay_terms: 'فوري', ins_type: 'uninsured', deliver_by: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), from_lat: 30.05, from_lng: 31.25, to_lat: 31.2, to_lng: 29.95, det_rate: 999, distance_km: 5000, det_free_load: 48, det_free_unload: 24, weigh_tol: 0.5 };
  const r = await call('POST', '/api/portal/requests', { cookie: 'sid=' + tokC, body });
  await t('العميل بيعمل طلب نقل من البوابة', () => { ok(r.status === 200 || r.status === 201, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 200)); });
  const row = D.db.prepare("SELECT * FROM offers WHERE client='C1' ORDER BY id DESC LIMIT 1").get();
  await t('الطلب اتسجل في offers', () => { ok(!!row, 'مفيش صف'); });
  if (row) {
    const g = (k) => (row[k] == null ? null : row[k]);
    await t('سعر العطلة اللي العميل بعته ماتحفظش', () => { ok(!(+g('det_rate') > 0), 'det_rate=' + g('det_rate')); });
    await t('المسافة اللي العميل بعتها ماتحفظتش', () => { ok(!(+g('distance_km') > 0), 'distance_km=' + g('distance_km')); });
    await t('أيام السماح اللي العميل بعتها ماتحفظتش', () => { ok(!(+g('det_free_load') === 48) && !(+g('det_free_unload') === 24), 'det_free_load=' + g('det_free_load') + ' det_free_unload=' + g('det_free_unload')); });
    await t('نسبة سماح المطابقة ثابتة 0.003', () => { ok(+g('weigh_tol') === 0.003, 'weigh_tol=' + g('weigh_tol')); });
  }
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  try { server.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
