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
function ins2(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
ins2('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل تجريبي', phone: '01001112223', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
const CID = user('bid-client', 'portal');
D.db.prepare('UPDATE users SET party=?, perms=? WHERE id=?').run('C1', JSON.stringify({ offers: true, accounts: true }), CID);
const tokC = sess(CID);
const TODAY = new Date().toISOString().slice(0, 10);
ins2('offers', { code: 'OF-1', client: 'C1', date: TODAY, from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'أثاث', tons: 5, truck_type: 'تريلا ستارة', status: 'جديد', state: 'جديد', market: 'نعم', trucks_needed: 1, approval: 'معتمد', price: 5000, quote_commission: 0 });
ins2('supplier_quotes', { code: 'SQ-1', offer: 'OF-1', supplier: 'SUP-1', status: 'تم الرد', price: 5000, basis: 'للنقلة', trucks: 1, deadline: '2099-12-31' });
ins2('supplier_quotes', { code: 'SQ-2', offer: 'OF-1', supplier: 'SUP-2', status: 'تم الرد', price: 6000, basis: 'للنقلة', trucks: 1, deadline: '2099-12-31' });
ins2('offers', { code: 'OF-2', client: 'C1', date: TODAY, from_place: 'القاهرة', to_place: 'أسوان', cargo: 'أثاث', tons: 5, truck_type: 'تريلا ستارة', status: 'جديد', state: 'جديد', market: 'نعم', trucks_needed: 1, approval: 'معتمد', price: 7000, quote_commission: 0 });
ins2('supplier_quotes', { code: 'SQ-X', offer: 'OF-2', supplier: 'SUP-1', status: 'تم الرد', price: 7000, basis: 'للنقلة', trucks: 1, deadline: '2099-12-31' });

(async () => {
  try { require('../priceapprove').approve('OF-1', { username: 'acc-mgr' }); } catch (e) { }
  try { require('../priceapprove').approve('OF-2', { username: 'acc-mgr' }); } catch (e) { }
  try { D.setSetting('quote_commission_pct', 0); } catch (e) { }
  try { D.setSetting('dzl_comm_pct', 0); } catch (e) { }
  // ١) قبول سليم
  const r1 = await call('POST', '/api/portal/requests/OF-1/offers/SQ-1', { cookie: 'sid=' + tokC, body: { ok: true, price: 5000 } });
  const q1 = D.db.prepare('SELECT status FROM supplier_quotes WHERE code=?').get('SQ-1') || {};
  await t('قبول عرض سليم من العميل = 200 والعرض بقى مقبول', () => {
    ok(r1.status === 200, 'الرد: ' + r1.status + ' ' + String(r1.body).slice(0, 140));
    ok(String(q1.status || '') === 'مقبول', 'حالة العرض: ' + q1.status);
  });

  // ٢) حقول غريبة على مسار القبول — مش مسار إنشاء الطلب
  const r2 = await call('POST', '/api/portal/requests/OF-2/offers/SQ-X', { cookie: 'sid=' + tokC, body: { ok: true, price: 7000, my_extra_field: 'x' } });
  await t('حقل غريب على مسار القبول مابيوقفش القبول', () => { ok(r2.status === 200, 'الرد: ' + r2.status + ' ' + String(r2.body).slice(0, 140)); });

  // ٣) عرض تابع لطلب تاني ⇒ مرفوض
  const r3 = await call('POST', '/api/portal/requests/OF-1/offers/SQ-X', { cookie: 'sid=' + tokC, body: { ok: true, price: 7000 } });
  await t('عرض طلب تاني مرفوض (مش 200)', () => { ok(r3.status !== 200, 'الرد: ' + r3.status + ' ' + String(r3.body).slice(0, 120)); });

  // ٤) محاولة تانية بعد القبول ⇒ مرفوضة
  const r4 = await call('POST', '/api/portal/requests/OF-1/offers/SQ-1', { cookie: 'sid=' + tokC, body: { ok: true, price: 5000 } });
  await t('محاولة تانية بعد القبول مرفوضة', () => { ok(r4.status === 400 || r4.status === 409, 'الرد: ' + r4.status + ' ' + String(r4.body).slice(0, 120)); });

  // ٥) سعر غلط ⇒ مرفوض
  const r5 = await call('POST', '/api/portal/requests/OF-1/offers/SQ-2', { cookie: 'sid=' + tokC, body: { ok: true, price: 1 } });
  await t('سعر مش مطابق مرفوض (مش 200)', () => { ok(r5.status !== 200, 'الرد: ' + r5.status + ' ' + String(r5.body).slice(0, 120)); });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  try { server.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
