'use strict';
// ============================================================================
// UJ-IT-2 · مراجعة صلاحيات دورية — accessreview.build() (قاعدة نقية)
// قبل: مفيش أي تيست للتقرير الربع سنوي، فأي كسر في قواعد العلم (منحة منتهية/غير مستخدمة/بلا مصدر)
//       بيمر صامت — والتقرير هو اللي بيكشف صلاحيات زيادة.
//   node test/uj-it-accessreview.test.js
// ============================================================================
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const AR = require('../accessreview');

const NOW = '2027-01-01T00:00:00.000Z';
const users = [
  { id: 1, username: 'Admin', role: 'admin', active: 1 },
  { id: 2, username: 'old_acc', role: 'accountant', active: 0 },
  { id: 3, username: 'no_caps', role: 'sales', active: 1 },
];
const caps = [
  { subject: 'admin', cap: 'backup', granted_by: 'owner', granted_at: '2026-12-01', expires_at: '2027-06-01', revoked_at: null },
  { subject: 'admin', cap: 'mail', granted_by: 'owner', granted_at: '2026-12-01', expires_at: '2026-12-20', revoked_at: null },
  { subject: 'old_acc', cap: 'import', granted_by: 'owner', granted_at: '2026-01-01', expires_at: null, revoked_at: null },
  { subject: 'admin', cap: 'demo', granted_by: 'owner', granted_at: '2026-12-01', expires_at: null, revoked_at: '2026-12-15' },
  { subject: 'ghost', cap: 'settings', granted_by: null, granted_at: '2026-12-01', expires_at: null, revoked_at: null },
];
const lastSeen = { admin: '2026-12-31T00:00:00.000Z', old_acc: '2026-06-01T00:00:00.000Z' };

const r = AR.build({ users, caps, lastSeen, now: NOW });
const by = (n) => r.rows.find((x) => String(x.username).toLowerCase() === String(n).toLowerCase());

ok(r.at === NOW, 'الوقت بيتسجل زي ما دخل', r.at);
ok(r.rows.length === 2, 'صفوف الحسابات اللي عليها صلاحيات بس', String(r.rows.length));
ok(!by('no_caps'), 'حساب بلا صلاحيات مش داخل التقرير');
ok(!by('ghost'), 'منحة لحساب مش موجود مش بتعمل صف');
ok(by('admin') && by('admin').caps.length === 2, 'المنحة الملغاة مش محسوبة', by('admin') && String(by('admin').caps.length));
ok(by('admin') && !by('admin').caps.some((c) => c.cap === 'demo'), 'الملغاة (demo) اتشالت');

const a = by('admin');
ok(a && a.flags.some((f) => /صلاحية منتهية: mail/.test(f)), 'المنحة المنتهية بتتعلم', JSON.stringify(a && a.flags));
ok(a && !a.flags.some((f) => /صلاحية منتهية: backup/.test(f)), 'المنحة السارية مش بتتعلم');
const o = by('old_acc');
ok(o && o.flags.some((f) => /حساب متوقف وعليه 1 صلاحية/.test(f)), 'حساب متوقف وعليه صلاحية بيتعلم', JSON.stringify(o && o.flags));
ok(o && o.flags.some((f) => /منحة غير مستخدمة من \d+ يوم/.test(f)), 'منحة مش مستخدمة من ٩٠+ يوم بتتعلم', JSON.stringify(o && o.flags));

const g = AR.build({ users: [{ id: 9, username: 'x', role: 'admin', active: 1 }], caps: [{ subject: 'x', cap: 'backup', granted_by: null, revoked_at: null }], now: NOW });
ok(g.rows[0] && g.rows[0].flags.some((f) => /منحة بلا مصدر/.test(f)), 'منحة بلا مصدر بتتعلم', JSON.stringify(g.rows[0] && g.rows[0].flags));

ok(r.flagged >= 1 && r.users_with_caps === r.rows.length, 'الملخص متسق مع الصفوف', r.flagged + '/' + r.users_with_caps);
ok(AR.build({}).rows.length === 0, 'مدخلات فاضية = تقرير فاضي مش كسر');
ok(AR.quarterOf('2026-02-10T00:00:00Z') === '2026-Q1' && AR.quarterOf('2026-11-30T00:00:00Z') === '2026-Q4', 'quarterOf صح', AR.quarterOf('2026-11-30T00:00:00Z'));
ok(AR.STALE_DAYS === 90, 'حد التقادم ٩٠ يوم', String(AR.STALE_DAYS));

console.log('\nRESULT ' + (checks - fails) + '/' + checks + (fails ? ' FAILS=' + fails : ' ALL PASS'));
process.exit(fails ? 1 : 0);
