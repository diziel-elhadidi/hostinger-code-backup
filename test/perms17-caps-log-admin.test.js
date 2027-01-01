'use strict';
// test/perms17-caps-log-admin.test.js — UJ-ORG-8 (قرار محمد ٣٠ ديسمبر ٢٠٢٦)
// المطلوب: الأدمن يقرا سجل تغييرات الصلاحيات (مين غيّر صلاحية مين وامتى)، وأي حد تاني 403.
// الوضع قبل: راوت /api/caps كله مقفول على المالك (caps.js) — الأدمن بياخد 403 حتى على السجل.
// السجل نفسه موجود في جدول audit (cap_grant / cap_revoke) من ٢٢ ديسمبر — اللي كان ناقص هو القراءة.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const mem = new DatabaseSync(':memory:');
const Module = require('node:module');
const REG = new Set();
const _orig = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, opts) {
  try { return _orig.call(this, request, parent, isMain, opts); }
  catch (e) {
    if (parent && parent.filename && (request.startsWith('./') || request.startsWith('../'))) {
      const fake = path.resolve(path.dirname(parent.filename), request);
      if (REG.has(fake) || REG.has(fake + '.js')) return REG.has(fake) ? fake : fake + '.js';
    }
    throw e;
  }
};
const stub = (mod, exports) => { let p; try { p = require.resolve(path.join(__dirname, '..', mod)); } catch (e) { p = path.resolve(__dirname, '..', mod + '.js'); } REG.add(p); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
mem.exec('CREATE TABLE caps (id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT, cap TEXT, granted_by TEXT, granted_at TEXT, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, note TEXT)');
mem.exec('CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)');
let BUMPS = 0;
stub('db', { db: mem, bump: () => { BUMPS++; }, audit: () => {}, now: () => new Date().toISOString(), getSettings: () => ({}), noTest: () => '' });
stub('backupx', { isOwner: (u) => !!(u && u.is_owner === true) });
stub('meta', { FIXED: { attach_kinds: [] }, entities: {} });   // caps.js بيقرا meta وقت التحميل
const CAPS = require('../caps');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
let SENT = null;
const ctx = (p, method, u, body) => ({ p, method, u, res: {}, url: { searchParams: new URLSearchParams({}) }, send: (res, code, b) => { SENT = { code, b }; return true; }, readBody: async () => (body || {}) });
const call = async (c) => { SENT = null; let err = null; try { await CAPS.route(c); } catch (e) { err = e; } return { err, sent: SENT }; };

const OWNER = { id: 1, username: 'mohamed', role: 'admin', is_owner: true };
const ADMIN = { id: 2, username: 'adm1', role: 'admin' };
const OPS = { id: 3, username: 'op1', role: 'operations' };
const PORTAL = { id: 4, username: 'cl1', role: 'portal', party: 'CL-1' };
const DRIVER = { id: 5, username: 'dr9', role: 'driver', party: 'DR-9' };

(async () => {
  // سجل حقيقي: منحة وسحب
  mem.prepare("INSERT INTO audit(at,user,action,entity,code,detail) VALUES('2026-12-30T10:00:00Z','mohamed','cap_grant','caps','adm1',?)").run(JSON.stringify({ cap: 'settings:dwell_fee_invoice', until: null, from: null, to: { granted_at: '2026-12-30T10:00:00Z' } }));
  mem.prepare("INSERT INTO audit(at,user,action,entity,code,detail) VALUES('2026-12-30T11:00:00Z','mohamed','cap_revoke','caps','adm1',?)").run(JSON.stringify({ cap: 'settings:dwell_fee_invoice', reason: 'انتهت الحاجة' }));
  mem.prepare("INSERT INTO audit(at,user,action,entity,code,detail) VALUES('2026-12-30T11:30:00Z','adm1','settings_update','settings','x',NULL)").run();
  mem.prepare("INSERT INTO caps(subject,cap,granted_by,granted_at,expires_at,note) VALUES('adm1','portal:fuel','mohamed','2026-12-30T12:00:00Z',NULL,'تفويض')").run();

  let r = await call(ctx(['caps', 'log'], 'GET', ADMIN));
  ok(r.sent && r.sent.code === 200, 'UJ-ORG-8: الأدمن يقرا سجل تغييرات الصلاحيات → 200 (كان 403)', r.err && r.err.message);
  const rows = (r.sent && r.sent.b && r.sent.b.rows) || [];
  ok(rows.length === 2, 'السجل رجّع تغييرين بس (منحة + سحب) — مش كل سطور التدقيق', rows.length);
  ok(rows[0] && rows[0].action === 'سحب' && rows[0].subject === 'adm1', 'أحدث تغيير الأول: سحب على adm1', rows[0]);
  ok(rows[1] && rows[1].cap === 'settings:dwell_fee_invoice', 'المنحة بتقول الصلاحية اللي اتغيرت', rows[1]);
  ok(rows[0] && rows[0].reason === 'انتهت الحاجة', 'سبب السحب ظاهر');
  ok(r.sent && Array.isArray(r.sent.b.active) && r.sent.b.active.length === 1, 'التفويضات الشغالة بترجع مع السجل', r.sent && r.sent.b && r.sent.b.active);
  ok(r.sent && r.sent.b.view === 'admin', 'الرد بيقول إنه عرض أدمن');

  r = await call(ctx(['caps', 'log'], 'GET', OWNER));
  ok(r.sent && r.sent.code === 200, 'المالك لسه بيقرا السجل (زي ما كان)', r.err && r.err.message);

  r = await call(ctx(['caps', 'log'], 'GET', OPS));
  ok(r.sent && r.sent.code === 403, 'موظف التشغيل → 403 (الحاجز اللي طلبته)', r.sent && r.sent.code);
  r = await call(ctx(['caps', 'log'], 'GET', PORTAL));
  ok(r.sent && r.sent.code === 403, 'حساب بوابة (عميل) → 403');
  r = await call(ctx(['caps', 'log'], 'GET', DRIVER));
  ok(r.sent && r.sent.code === 403, 'حساب سواق → 403');
  r = await call(ctx(['caps', 'log'], 'GET', null));
  ok(r.sent && r.sent.code === 403, 'بدون تسجيل دخول → 403');

  // الكتابة لسه للمالك بس — الأدمن ما يمنحش صلاحيات
  r = await call(ctx(['caps'], 'POST', ADMIN, { action: 'revoke', subject: 'adm1', cap: 'x' }));
  ok(r.sent && r.sent.code === 403, 'الأدمن ما يقدرش يمنح/يسحب صلاحية → 403', r.sent && r.sent.code);
  r = await call(ctx(['caps'], 'GET', ADMIN));
  ok(r.sent && r.sent.code === 403, 'قايمة كل التفويضات (registry/grants) لسه للمالك بس → 403 للأدمن');
  r = await call(ctx(['caps'], 'GET', OWNER));
  ok(r.sent && r.sent.code === 200, 'المالك زي ما هو على الراوت الأصلي');

  console.log('PERMS17-CAPS-LOG pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
