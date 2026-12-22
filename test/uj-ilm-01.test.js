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
const D = require('../db'), { server } = require('../server'), IM = require('../installmode');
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
const adminId = user('ilm-admin', 'admin'), tokAdmin = sess(adminId);
D.db.exec('CREATE TABLE IF NOT EXISTS owner_accounts (username TEXT PRIMARY KEY, decision_txt TEXT, set_by TEXT, at TEXT)');
D.db.prepare("INSERT OR REPLACE INTO owner_accounts(username,decision_txt,set_by,at) VALUES('ilm-admin','test','test',?)").run(new Date().toISOString());   // قسم الإعدادات محتاج منحة/مالك
const opsId = user('ilm-ops', 'operations'), tokOps = sess(opsId);

(async () => {
  await t('الافتراضي invoice_on_contract', () => {
    eq(IM.get(), 'invoice_on_contract', 'الافتراضي');
    const p = IM.plan();
    ok(p.invoice_on_contract && p.on_pay && !p.on_due && !p.off, 'العقد المشتق غلط: ' + JSON.stringify(p));
  });
  await t('الأربعة اختيارات موجودة بالشرح', () => {
    eq(IM.KEYS.length, 4, 'عدد الاختيارات');
    ok(IM.MODES.every(m => m.ar && m.hint), 'شرح ناقص');
  });
  await t('الأدمن بيغيّر والـaudit بيتسجل', async () => {
    const r = await call('PUT', '/api/settings', { cookie: 'sid=' + tokAdmin, body: { install_ledger_mode: 'on_pay' } });
    ok(r.status === 200 || r.status === 204, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 120));
    eq(IM.get(), 'on_pay', 'القيمة بعد الحفظ');
    const a = D.db.prepare("SELECT detail FROM audit WHERE action='install_ledger_mode_set' ORDER BY id DESC LIMIT 1").get();
    ok(a, 'مفيش صف audit');
    ok(String(a.detail || '').includes('on_pay'), 'التفاصيل مش فيها الوضع الجديد');
  });
  await t('وضع غير معروف = ٤٠٠ ومش بيتحفظ', async () => {
    const r = await call('PUT', '/api/settings', { cookie: 'sid=' + tokAdmin, body: { install_ledger_mode: 'whatever' } });
    eq(r.status, 400, 'الرد');
    eq(IM.get(), 'on_pay', 'القيمة اتغيرت بوضع غلط');
  });
  await t('غير الأدمن = ٤٠٣', async () => {
    const r = await call('PUT', '/api/settings', { cookie: 'sid=' + tokOps, body: { install_ledger_mode: 'off' } });
    ok(r.status === 403 || r.status === 401, 'الرد: ' + r.status);
    eq(IM.get(), 'on_pay', 'القيمة اتغيرت من غير أدمن');
  });
  await t('تغيير الوضع مابيلمسش قيود قديمة اتولدت خلاص', async () => {
    const before = (() => { try { return D.db.prepare('SELECT COUNT(*) c FROM gl_entries').get().c; } catch (e) { return 0; } })();
    await call('PUT', '/api/settings', { cookie: 'sid=' + tokAdmin, body: { install_ledger_mode: 'off' } });
    const after = (() => { try { return D.db.prepare('SELECT COUNT(*) c FROM gl_entries').get().c; } catch (e) { return 0; } })();
    eq(after, before, 'عدد القيود اتغير بمجرد تغيير الوضع');
    eq(IM.get(), 'off', 'الوضع النهائي');
  });
  await t('الشاشة فيها الاختيارات والشرح', () => {
    const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    ok(/install_ledger_mode/.test(app), 'الشاشة مش بتبعت المفتاح');
    for (const k of ['invoice_on_contract', 'on_pay', 'on_due_and_pay', 'off']) ok(app.indexOf(k) !== -1, 'الاختيار ' + k + ' مش موجود');
    ok(/طريقة قيود التقسيط/.test(app), 'العنوان مش موجود');
  });
  console.log('\nuj-ilm-01: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
