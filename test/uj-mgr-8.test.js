'use strict';
// ============================================================================
// UJ-MGR-8 — التفويض وقت الغياب بيشتغل فعلًا (مش مجرد صف محفوظ)
//   node test/uj-mgr-8.test.js
//
// العيب اللي بيتقفل: التفويض كان بيتحفظ ويتلغي، بس mgrdesk.can / canApproveAmount مكانوش
// متناديين من أي مكان (لا approve.js ولا غيره) — المفوَّض ماكانش بياخد أي صلاحية فعلية.
// التيست بيمشي على المسار الحقيقي: POST /api/approvals/operations/<code>/approve.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-mgr8');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Mgr8!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const MD = require('../mgrdesk');

const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-mgr8' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.7' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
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

const today = require('../dzday').today();
const day = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const mgrId = user('m8-mgr', 'ops_mgr');
const delId = user('m8-del', 'operations');
const tokDel = sess(delId);
ins('employees', { code: 'M8-D', name: 'المفوَّض', role: 'أوبريشن', status: 'نشط' });
D.db.prepare("UPDATE users SET employee='M8-D' WHERE id=?").run(delId);

const op = (code, amt, created_by) => ins('operations', { code, status: 'تم التسليم', approval: 'بانتظار الموافقة', c_rate: amt, client: 'C-1', client_name: 'عميل', from_place: 'القاهرة', to_place: 'أسيوط', created_by, created_at: today + ' 08:00' });
op('M8-OP1', 3000, 'm8-creator');
op('M8-OP2', 9000, 'm8-creator');
op('M8-OP3', 3000, 'm8-creator');
op('M8-OP4', 3000, 'm8-del');       // السجل اللي عمله المفوَّض نفسه — مايعتمدوش

const mgr = D.db.prepare('SELECT * FROM users WHERE id=?').get(mgrId);
let delId1 = null;
try { const r = MD.delegate({ u: mgr, delegate: 'm8-del', from: day(-1), to: day(1), scopes: ['approvals'], reason: 'سفر', max_amount: 4000 }); delId1 = r.id; } catch (e) { console.log('✗ تعذّر تسجيل التفويض: ' + e.message); fail++; }

(async () => {
  await t('التفويض اتسجل بسقف ٤٠٠٠ وفترة شغالة', () => {
    ok(!!delId1, 'مفيش تفويض');
    const d = MD.delegationsOf('m8-mgr').find((x) => x.id === delId1);
    ok(d && d.active, 'التفويض مش شغال');
    ok(d && d.max_amount === 4000, 'السقف: ' + (d && d.max_amount));
  });

  await t('المفوَّض بيعتمد سجل جوه السقف', async () => {
    const r = await call('POST', '/api/approvals/operations/M8-OP1/approve', { cookie: 'sid=' + tokDel, body: {} });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const after = D.db.prepare('SELECT approval FROM operations WHERE code=?').get('M8-OP1');
    ok(after && after.approval !== 'بانتظار الموافقة', 'السجل لسه معلّق: ' + (after && after.approval));
  });

  await t('سجل فوق سقف التفويض بيترفض', async () => {
    const r = await call('POST', '/api/approvals/operations/M8-OP2/approve', { cookie: 'sid=' + tokDel, body: {} });
    ok(r.status === 403, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
  });

  await t('المفوَّض مايعتمدش سجل عمله هو', async () => {
    const r = await call('POST', '/api/approvals/operations/M8-OP4/approve', { cookie: 'sid=' + tokDel, body: {} });
    ok(r.status === 403, 'الرد: ' + r.status);
  });

  await t('بعد سحب التفويض مايقدرش يعتمد', async () => {
    MD.revoke({ u: mgr, id: delId1 });
    const r = await call('POST', '/api/approvals/operations/M8-OP3/approve', { cookie: 'sid=' + tokDel, body: {} });
    ok(r.status === 403, 'الرد: ' + r.status);
  });

  await t('السجل بيقول إن الاعتماد كان بالتفويض', () => {
    const row = D.db.prepare("SELECT detail FROM audit WHERE action='approve_as_delegate' AND code='M8-OP1' ORDER BY id DESC LIMIT 1").get();
    ok(!!row, 'مفيش سطر approve_as_delegate');
    const d = JSON.parse(row.detail || '{}');
    ok(d.manager === 'm8-mgr', 'المدير في السجل: ' + d.manager);
    ok(d.amount === 3000, 'المبلغ في السجل: ' + d.amount);
  });

  console.log('\nuj-mgr-8: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
