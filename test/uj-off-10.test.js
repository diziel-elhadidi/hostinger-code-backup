'use strict';
// ============================================================================
// UJ-OFF-10 — شاشة أرشيف أوراق الشركة
//   node test/uj-off-10.test.js
//
// العيب اللي بيتقفل: كان فيه جدول company_docs وعرض للقراءة بس — مفيش إضافة، ولا مرفق،
// ولا تاريخ إصدار، ولا مسؤول، ولا تنبيه قبل الانتهاء، ولا فصل بين «يشوف» و«يحفظ».
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };

const DIR = path.join(os.homedir(), '.dz-test-off10');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Off10!pass1234'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const CD = require('../companydocs');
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
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-off10' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.4' }; req.destroy = () => { };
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

const adminId = user('t10-admin', 'admin');
const tokAdmin = sess(adminId);
const opsId = user('t10-ops', 'operations');
const tokOps = sess(opsId);
const salesId = user('t10-sales', 'sales');
const tokSales = sess(salesId);
const PDF = 'JVBERi0xLjQKJcOkw7zDtsOfCjEgMCBvYmoKPDwvVHlwZSAvQ2F0YWxvZz4+CmVuZG9iagp0cmFpbGVyCjw8L1Jvb3QgMSAwIFI+PgolJUVPRgo=';   // PDF صغير صحيح البداية

(async () => {
  await t('حالة الورقة: منتهي / ينتهي قريباً / ساري / بدون تاريخ', () => {
    const t0 = '2026-12-22';
    eq(CD.stateOf({ expiry: '2026-12-01' }, t0, 30).state, 'منتهي', 'منتهية');
    eq(CD.stateOf({ expiry: '2026-12-31' }, t0, 30).state, 'ينتهي قريباً', 'قريبة');
    eq(CD.stateOf({ expiry: '2027-12-31' }, t0, 30).state, 'ساري', 'سارية');
    eq(CD.stateOf({ expiry: '' }, t0, 30).state, 'بدون تاريخ', 'بدون تاريخ');
    eq(CD.stateOf({ expiry: '2026-12-31' }, t0, 30).needs_alert, true, 'تنبيه القريبة');
    eq(CD.stateOf({ expiry: '2027-12-31' }, t0, 30).needs_alert, false, 'مفيش تنبيه للسارية');
  });

  await t('الصلاحية: «يشوف» غير «يحفظ»', () => {
    ok(CD.canView({ role: 'operations' }), 'الأوبريشن لازم يشوف');
    ok(!CD.canSave({ role: 'operations' }), 'الأوبريشن ممنوع يحفظ');
    ok(CD.canSave({ role: 'admin' }), 'الأدمن يحفظ');
    ok(!CD.canView({ role: 'sales' }), 'السيلز مالوش دعوة');
  });

  await t('إضافة ورقة بمرفق + تاريخ إصدار + مسؤول', async () => {
    const r = await call('POST', '/api/company-docs', { cookie: 'sid=' + tokAdmin, body: { title: 'السجل التجاري', number: 'CR-991', category: 'سجل', issue: '2026-01-10', expiry: '2028-01-10', owner_name: 'أ. منى', file: { name: 'cr.pdf', data: PDF } } });
    eq(r.status, 200, 'الرد: ' + String(r.body).slice(0, 160));
    const doc = r.json && r.json.doc;
    ok(doc && doc.id, 'مفيش ورقة في الرد');
    eq(doc.title, 'السجل التجاري', 'الاسم');
    eq(doc.number, 'CR-991', 'الرقم');
    eq(doc.issue, '2026-01-10', 'تاريخ الإصدار');
    eq(doc.owner_name, 'أ. منى', 'المسؤول');
    ok(doc.has_file && doc.attachment_id, 'المرفق مش محفوظ');
    const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(doc.attachment_id);
    ok(a && a.entity === 'company_docs' && a.stored, 'صف المرفق غلط');
    eq(doc.state, 'ساري', 'حالة الورقة');
  });

  await t('التنبيه بيظهر للورقة القريبة من الانتهاء بس', async () => {
    const soon = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
    const r = await call('POST', '/api/company-docs', { cookie: 'sid=' + tokAdmin, body: { title: 'تأمين المعدات', number: 'INS-1', issue: '2025-01-01', expiry: soon, owner_name: 'أ. كريم', file: { name: 'ins.pdf', data: PDF } } });   // UJ-OFF-2.2: الورقة بقت محتاجة إصدار + مرفق
    eq(r.status, 200, 'الرد: ' + String(r.body).slice(0, 160));
    const g = await call('GET', '/api/company-docs', { cookie: 'sid=' + tokOps });
    eq(g.status, 200, 'قراءة الأوبريشن');
    const al = (g.json.alerts || []).map(x => x.title);
    ok(al.includes('تأمين المعدات'), 'الورقة القريبة مش في التنبيهات: ' + JSON.stringify(al));
    ok(!al.includes('السجل التجاري'), 'الورقة السارية ظهرت في التنبيهات');
    eq(g.json.can_save, false, 'can_save للأوبريشن');
  });

  await t('الأوبريشن بيشوف ومش قادر يحفظ (403) والسيلز ممنوع (403)', async () => {
    const w = await call('POST', '/api/company-docs', { cookie: 'sid=' + tokOps, body: { title: 'محاولة', expiry: '2027-01-01' } });
    eq(w.status, 403, 'حفظ من الأوبريشن');
    const s = await call('GET', '/api/company-docs', { cookie: 'sid=' + tokSales });
    eq(s.status, 403, 'قراءة السيلز');
  });

  await t('تعديل ورقة موجودة بيحفظ القيم الجديدة', async () => {
    const g = await call('GET', '/api/company-docs', { cookie: 'sid=' + tokAdmin });
    const doc = g.json.rows.find(x => x.title === 'السجل التجاري');
    const r = await call('PUT', '/api/company-docs/' + doc.id, { cookie: 'sid=' + tokAdmin, body: { title: 'السجل التجاري', number: 'CR-992', issue: '2026-01-10', expiry: '2028-01-10', owner_name: 'أ. منى' } });
    eq(r.status, 200, 'الرد: ' + String(r.body).slice(0, 160));
    eq(r.json.doc.number, 'CR-992', 'الرقم بعد التعديل');
    eq(r.json.doc.expiry, '2028-01-10', 'الانتهاء بعد التعديل');
    ok(r.json.doc.has_file, 'المرفق ضاع في التعديل');
  });

  await t('تاريخ انتهاء قبل الإصدار = ٤٠٠', async () => {
    const r = await call('POST', '/api/company-docs', { cookie: 'sid=' + tokAdmin, body: { title: 'ورقة غلط', issue: '2026-06-01', expiry: '2026-01-01' } });
    eq(r.status, 400, 'الرد');
  });

  await t('الشاشة موجودة في app.js وبطاقتها ومسارها', () => {
    const app = require('node:fs').readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/\['companydocs', 'أرشيف أوراق الشركة'\]/.test(app), 'الشاشة مش في القايمة');
    ok(/async function pageCompanyDocs\(/.test(app), 'دالة الشاشة مش موجودة');
    ok(/api\('company-docs'/.test(app), 'الشاشة مش بتنادي المسار');
    ok(/k === 'companydocs'/.test(app), 'مفيش توجيه للشاشة');
    ok(/company-docs\/' \+ doc\.id, \{ method: 'PUT'/.test(app), 'التعديل مش موصول');
  });

  console.log('\nuj-off-10: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
