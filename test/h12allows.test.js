'use strict';
// H12: سلوك allows() بمستخدم على شكل الجلسة (role محوَّل + role_full) — db وperms بدائل، من غير سيرفر ولا قاعدة.
const path = require('path'), fs = require('fs'); const fail = [];
const stub = (f, x) => { const p = require.resolve(path.join(__dirname, '..', f)); require.cache[p] = { id: p, filename: p, loaded: true, exports: x }; };
let on = true, grants = new Set();
stub('db.js', { getSettings: () => ({ perm_by_role_full: on }) });
stub('perms.js', { can: (u, k, a) => grants.has(u.username + ':' + k + ':' + a) });
const R = require('../roles'), M = require('../meta'), E = M.entities;
const sess = (full) => { const n = R.normalizeRole(full); return { username: full, role: n.role, lead: n.lead, role_full: full }; };
const t = (label, got, want) => { if (got !== want) fail.push(label + ' = ' + got); };
const ops = sess('ops_mgr'), acc = sess('acc_mgr');
t('ops_mgr rent_bills read', R.allows(ops, E.rent_bills, 'read'), false);
t('acc_mgr operations read', R.allows(acc, E.operations, 'read'), false);
for (const u of [ops, acc, sess('fleet_mgr'), sess('sales_mgr')]) for (const k of Object.keys(E)) for (const a of ['create', 'update', 'del', 'read']) if (!(E[k][a] || []).includes(u.role_full) && R.allows(u, E[k], a)) fail.push('من غير منحة: ' + u.username + ' ' + k + ' ' + a);
grants = new Set(['ops_mgr:operations:view', 'ops_mgr:operations:edit', 'sales_mgr:parties:view']);
t('ops_mgr operations read+grant', R.allows(ops, E.operations, 'read'), true);
t('ops_mgr operations update+grant', R.allows(ops, E.operations, 'update'), true);
t('ops_mgr operations create (no grant exists)', R.allows(ops, E.operations, 'create'), false);
t('sales_mgr parties read', R.allows(sess('sales_mgr'), E.parties, 'read'), true);
t('sales_mgr parties update', R.allows(sess('sales_mgr'), E.parties, 'update'), false);
on = false;
for (const full of ['ops_mgr', 'acc_mgr', 'fleet_mgr', 'sales_mgr', 'operations', 'accountant', 'admin']) { const u = sess(full); for (const k of Object.keys(E)) for (const a of ['read', 'create', 'update', 'del']) if (R.allows(u, E[k], a) !== (E[k][a] || []).includes(u.role)) fail.push('مقفول اتغير: ' + full + ' ' + k + ' ' + a); }
// مفيش فحص دور خام على الكيانات (غير فحص الحقول جوه المعالج)
for (const f of fs.readdirSync(path.join(__dirname, '..')).filter(x => x.endsWith('.js'))) fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('\n').forEach((l, i) => { if (!l.includes('def.fields') && /\.(read|create)( \|\| \[\])?\)?\.includes\([a-z]+\.role\)/i.test(l)) fail.push('فحص خام ' + f + ':' + (i + 1)); });
if (fail.length) { console.error('FAIL\n' + fail.slice(0, 20).join('\n')); process.exit(1); } console.log('OK h12allows');
