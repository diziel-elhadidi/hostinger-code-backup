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
const D = require('../db'), { server } = require('../server'); const J = require('../journal');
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
const adminId = user('ilm2-admin', 'admin'), tokAdmin = sess(adminId);
D.db.exec('CREATE TABLE IF NOT EXISTS owner_accounts (username TEXT PRIMARY KEY, decision_txt TEXT, set_by TEXT, at TEXT)');
D.db.prepare("INSERT OR REPLACE INTO owner_accounts(username,decision_txt,set_by,at) VALUES('ilm2-admin','test','test',?)").run(new Date().toISOString());
const opsId = user('ilm2-ops', 'operations'), tokOps = sess(opsId);
const PLAN = [{ code: 'PL-1', currency: 'جنيه', party: 'C1', contract_at: '2027-01-01', installments: [{ seq: 1, due_date: '2027-01-10', amount: 1000, paid_amount: 1000, paid_at: '2027-01-15' }] }];

(async () => {
  await t('الوضع الافتراضي بيولّد قيد سداد واحد للقسط المدفوع', () => { eq(J.installmentEntries(PLAN, J.installModeOf()).length, 1, 'عدد القيود'); });
  await t('الأدمن بيحوّل لـ«مفيش أي قيود» والقيمة بتتحفظ', async () => {
    const r = await call('PUT', '/api/settings', { cookie: 'sid=' + tokAdmin, body: { install_ledger_mode: 'off' } });
    ok(r.status === 200 || r.status === 204, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 120));
    eq(String((D.getSettings() || {}).install_ledger_mode || ''), 'off', 'المحفوظ');
  });
  await t('بعد التحويل مفيش قيود تتولد للخطة الجديدة', () => { eq(J.installmentEntries(PLAN, J.installModeOf()).length, 0, 'عدد القيود بعد off'); });
  await t('التغيير مسجّل في التدقيق بالقيمة الجديدة', () => {
    const a = D.db.prepare("SELECT detail FROM audit WHERE action='install_ledger_mode_set' ORDER BY id DESC LIMIT 1").get();
    ok(a, 'مفيش صف تدقيق'); ok(String(a.detail || '').includes('off'), 'التفاصيل: ' + String(a.detail || '').slice(0, 120));
  });
  await t('وضع غير معروف = 400 ومش بيتحفظ', async () => {
    const r = await call('PUT', '/api/settings', { cookie: 'sid=' + tokAdmin, body: { install_ledger_mode: 'whatever' } });
    eq(r.status, 400, 'الرد'); eq(String((D.getSettings() || {}).install_ledger_mode || ''), 'off', 'المحفوظ');
  });
  await t('غير الأدمن = 403', async () => {
    const r = await call('PUT', '/api/settings', { cookie: 'sid=' + tokOps, body: { install_ledger_mode: 'on_pay' } });
    eq(r.status, 403, 'الرد');
  });
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  try { server.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
