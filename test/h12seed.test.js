'use strict';
// H12: قبل/بعد لكل دور × كيان × فعل. قبل = الإعداد مقفول. بعد = الإعداد شغّال والمنح متولّدة في caps (قاعدة في الذاكرة). المطلوب صفر فرق.
const path = require('path'), fs = require('fs'); const { DatabaseSync } = require('node:sqlite'); const fail = [];
const stub = (f, x) => { const p = require.resolve(path.join(__dirname, '..', f)); require.cache[p] = { id: p, filename: p, loaded: true, exports: x }; };
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE caps(id INTEGER PRIMARY KEY, subject TEXT, cap TEXT, granted_by TEXT, granted_at TEXT, expires_at TEXT, note TEXT, revoked_at TEXT, revoked_by TEXT)');
const settings = {};
stub('db.js', { db, getSettings: () => settings, audit: () => {}, bump: () => {} });
const R = require('../roles'), M = require('../meta'), S = require('../h12seed'); const E = M.entities;
const sess = (full) => { const n = R.normalizeRole(full); return { username: 'u_' + full, role: n.role, lead: n.lead, role_full: full }; };
const ACT = Object.keys(S.CAP_OF), ROLES = S.ROLE_NAMES(), KEYS = Object.keys(E);
const snap = () => { const o = {}; for (const r of ROLES) { const u = sess(r); for (const k of KEYS) for (const a of ACT) o[r + '|' + k + '|' + a] = R.allows(u, E[k], a); } return o; };
const diff = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]);
const before = snap();
for (const k of Object.keys(before)) { const [r, e, a] = k.split('|'); if (before[k] !== (E[e][a] || []).includes(R.normalizeRole(r).role)) fail.push('قبل غلط ' + k); }
settings.perm_by_role_full = true;
if (diff(before, snap()).length) fail.push('شغّال من غير توليد لازم يبقى زي النهاردة');
const dry = S.seed(db); if (dry.applied !== 0 || db.prepare('SELECT COUNT(*) n FROM caps').get().n !== 0) fail.push('dry-run كتب');
S.seed(db, { apply: true }); settings.perm_caps_seeded = true;
const after = snap(); const d = diff(before, after); if (d.length) fail.push('فروق ' + d.length + ': ' + d.slice(0, 5).join(' , '));
if (S.seed(db, { apply: true }).applied !== 0) fail.push('التشغيل التاني ضاف صفوف');
// تضييق بالقصد: سحب صف دور بيقفل الدور ده بس، والتوليد ما بيرجعهوش
db.prepare("UPDATE caps SET revoked_at='x' WHERE subject='role:ops_mgr' AND cap='screen:operations:edit'").run(); S.seed(db, { apply: true });
const narrowed = diff(after, snap()); if (narrowed.join() !== 'ops_mgr|operations|update') fail.push('السحب: ' + narrowed.join());
// فحوص الدور خارج الكيانات: gateRole في claims.js و driver.js بس، ونتيجته ثابتة لكل دور
const users = fs.readdirSync(path.join(__dirname, '..')).filter((f) => f.endsWith('.js') && f !== 'roles.js' && /gateRole/.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')));
const OK_GATE = ['claims.js', 'driver.js'];   // 2026-12-18 (قرار main): gateRole(u) مستخدمة في الاتنين وليها مستدعيين
if (users.sort().join() !== OK_GATE.join()) fail.push('gateRole في: ' + users.join());
const MGRS = ['admin', 'executive', 'data', 'fleet_mgr', 'ops_mgr', 'operations'];
for (const r of ROLES) if (MGRS.includes(R.gateRole(sess(r), true)) !== MGRS.includes(R.gateRole(sess(r), false))) fail.push('driver.js فرق: ' + r);
// أداء: جوه طلب واحد (reqCtx) الإعدادات والمنح بتتقرا مرة واحدة
let reads = 0; const store = {}; const D = require(path.join(__dirname, '..', 'db.js'));
D.getSettings = () => { reads++; return settings; }; D.reqCtx = { getStore: () => store };
let q = 0; const prep = db.prepare.bind(db); D.db = { prepare: (x) => { q++; return prep(x); } };
for (let i = 0; i < 500; i++) R.allows(sess('acc_mgr'), E.incidents, 'read');
if (reads !== 1 || q !== 1) fail.push('قراءات لكل طلب: settings ' + reads + ' · caps ' + q);
if (process.argv.includes('--table')) {
  console.log('| الدور | read قبل/بعد | create قبل/بعد | update قبل/بعد | del قبل/بعد | فرق |\n|---|---|---|---|---|---|');
  for (const r of ROLES) { const c = ACT.map((a) => KEYS.filter((k) => before[r + '|' + k + '|' + a]).length + '/' + KEYS.filter((k) => after[r + '|' + k + '|' + a]).length); console.log('| ' + [r, ...c, d.filter((x) => x.startsWith(r + '|')).length].join(' | ') + ' |'); }
  console.log('\n## المنح لكل دور\n'); for (const r of ROLES) { console.log('### ' + r); let any = false; for (const k of KEYS) { const a = ACT.filter((a) => before[r + '|' + k + '|' + a]).map((a) => S.CAP_OF[a]); if (a.length) { any = true; console.log('- ' + k + ': ' + a.join(', ')); } } if (!any) console.log('- (مفيش)'); }
}
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK h12seed ' + ROLES.length + ' roles × ' + KEYS.length + ' entities × ' + ACT.length + ' · صفوف ' + S.rows().length);
