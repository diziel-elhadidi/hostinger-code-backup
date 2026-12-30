'use strict';
// ============================================================================
// UJ-ORG-8 — سجل تغييرات الصلاحيات لازم يقول «من إيه»
//   node test/uj-org-8.test.js
//
// العيب اللي بيتقفل: التغيير كان بيتسجل بالجديد بس.
//   • PUT /api/users (server.js) بيكتب {role: الجديد} — القديم مكتوب في admin_account_promoted لوحده بس
//   • caps.js cap_grant وitperms.js it_grant بيسجلوا المنحة الجديدة من غير اللي كانت قبلها
// التيست بيثبت إن السجل بقى فيه «مين · لمين · من إيه · لإيه» في التلات مسارات.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-org8');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Org8!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com' }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-org8' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.8' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 5000);
  });
}

const lastAudit = (action, code) => {
  const r = D.db.prepare('SELECT at, user, detail FROM audit WHERE action=? AND code=? ORDER BY id DESC LIMIT 1').get(action, code);
  if (!r) return null;
  let d = null; try { d = JSON.parse(r.detail || 'null'); } catch (e) { d = null; }
  return { at: r.at, user: r.user, detail: d };
};

const admin = user('t8-admin', 'admin', { email_verified: 1, phone_verified: 1 });
const tokAdmin = sess(admin);
const adminPw = 'pw-t8-admin';

(async () => {
  // ===== ١) تغيير دور موظف من شاشة المستخدمين: السجل فيه من/إلى =====
  const target = user('t8-emp', 'sales');
  const r1 = await call('PUT', '/api/users/' + target, { cookie: 'sid=' + tokAdmin, body: { role: 'operations', account_password: adminPw } });
  ok(r1.status === 200, 'تغيير الدور من شاشة المستخدمين → ٢٠٠', r1.status + ' ' + r1.body.slice(0, 160));
  const a1 = lastAudit('update', 't8-emp');
  ok(!!a1, 'فيه سطر سجل للتعديل');
  ok(!!(a1 && a1.detail && a1.detail.from && a1.detail.to), 'السطر فيه from وto', a1 && a1.detail);
  ok(!!(a1 && a1.detail && a1.detail.from && a1.detail.from.role === 'sales'), 'القديم مسجّل: sales', a1 && a1.detail && a1.detail.from);
  ok(!!(a1 && a1.detail && a1.detail.to && a1.detail.to.role === 'operations'), 'الجديد مسجّل: operations', a1 && a1.detail && a1.detail.to);
  ok(a1 && Array.isArray(a1.detail.changed) && a1.detail.changed.includes('role'), 'الحقل المتغير مذكور بالاسم', a1 && a1.detail.changed);
  ok(a1 && a1.user === 't8-admin', 'مين عمل التغيير مسجّل', a1 && a1.user);

  // ===== ٢) تعديل perms من نفس الشاشة: بيتحفظ فعلًا وبيتسجل =====
  const r1b = await call('PUT', '/api/users/' + target, { cookie: 'sid=' + tokAdmin, body: { perms: { collect: 1 }, account_password: adminPw } });
  ok(r1b.status === 200, 'حفظ perms من شاشة المستخدمين → ٢٠٠', r1b.status + ' ' + r1b.body.slice(0, 160));
  const savedPerms = D.db.prepare('SELECT perms FROM users WHERE id=?').get(target).perms;
  ok(String(savedPerms || '').includes('collect'), 'perms اتحفظ فعلًا في الحساب', savedPerms);
  const a1b = lastAudit('update', 't8-emp');
  ok(!!(a1b && a1b.detail && a1b.detail.changed && a1b.detail.changed.includes('perms')), 'تغيير perms مسجّل في السجل', a1b && a1b.detail && a1b.detail.changed);

  // ===== ٣) منحة cap: السجل فيه المنحة القديمة والجديدة =====
  const C = require('../caps');
  C.grant({ subject: 't8-cap', cap: 'screen:collect:view', by: 't8-admin', until: '2027-01-31T00:00:00.000Z' });
  C.grant({ subject: 't8-cap', cap: 'screen:collect:view', by: 't8-admin', until: '2027-03-31T00:00:00.000Z' });
  const a2 = lastAudit('cap_grant', 't8-cap');
  ok(!!(a2 && a2.detail && a2.detail.from && a2.detail.to), 'cap_grant فيه from وto', a2 && a2.detail);
  ok(!!(a2 && a2.detail && a2.detail.from && a2.detail.from.expires_at === '2027-01-31T00:00:00.000Z'), 'المنحة القديمة مسجّلة بانتهائها', a2 && a2.detail.from);
  ok(!!(a2 && a2.detail && a2.detail.to && a2.detail.to.expires_at === '2027-03-31T00:00:00.000Z'), 'المنحة الجديدة مسجّلة بانتهائها', a2 && a2.detail.to);

  // ===== ٤) منحة IT: السجل فيه الانتهاء القديم والجديد =====
  const IT = require('../itperms');
  const sec = Object.keys(IT.SECTIONS).find((k) => !IT.OWNER_ONLY.includes(k));
  user('t8-it', 'admin');
  const g1 = IT.grant('t8-admin', 't8-it', sec, 30);
  const g2 = IT.grant('t8-admin', 't8-it', sec, 60);
  ok(!!g1.ok && !!g2.ok, 'منحة IT اتمنحت مرتين (' + sec + ')', [g1, g2]);
  const a3 = lastAudit('it_grant', 't8-it');
  ok(!!(a3 && a3.detail && a3.detail.from), 'it_grant فيه from', a3 && a3.detail);
  ok(!!(a3 && a3.detail && a3.detail.from === g1.expires_at), 'الانتهاء القديم مسجّل زي ما اتمنح', { from: a3 && a3.detail.from, g1: g1.expires_at });
  ok(!!(a3 && a3.detail && a3.detail.to === g2.expires_at), 'الانتهاء الجديد مسجّل زي ما اتمنح', { to: a3 && a3.detail.to, g2: g2.expires_at });

  console.log('\nuj-org-8: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
