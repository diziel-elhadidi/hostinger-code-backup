'use strict';
// test/agenttargets.test.js — بند ٢٠٣: أهداف الوكلاء والمكافأة فوق الهدف والإحالات. من غير سيرفر.
//   node test/agenttargets.test.js
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const mem = new DatabaseSync(':memory:');
let AUDITS = [], SETTINGS = {};

const stub = (mod, exports) => {
  const p = require.resolve(path.join(__dirname, '..', mod));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
stub('db', {
  db: mem,
  audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }),
  getSettings: () => SETTINGS,
  now: () => '2026-12-18T10:00:00Z',
});
stub('scope', { moneyBoss: (u) => !!(u && (u.role === 'admin' || (u.role === 'accountant' && u.lead))) });

const AT = require('../agenttargets');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok ' + m); } else { fail++; console.log('x ' + m); } };
const eq = (g, w, m) => ok(String(g) === String(w), m + ' (' + g + ')');
const throws = (fn, code, m) => {
  let e = null; try { fn(); } catch (x) { e = x; }
  if (!e) { fail++; console.log('x ' + m + ' — مفيش خطأ'); return; }
  if (code && e.code !== code) { fail++; console.log('x ' + m + ' — الكود ' + e.code + ' بدل ' + code); return; }
  pass++; console.log('ok ' + m);
};

const BOSS = { role: 'admin', username: 'boss' };
const ACC = { role: 'accountant', lead: true, username: 'acc' };
const OPS = { role: 'operations', username: 'op' };

console.log('— الهدف —');
throws(() => AT.setTarget('AG-1', '2026-12', 100000, 5, OPS), 'FORBIDDEN', 'دور مش مالي مش بيحدد هدف');
throws(() => AT.setTarget('AG-1', '2026/12', 100000, 5, BOSS), null, 'شهر بصيغة غلط مرفوض');
throws(() => AT.setTarget('AG-1', '2026-12', -5, 5, BOSS), null, 'هدف سالب مرفوض');
throws(() => AT.setTarget('AG-1', '2026-12', 100000, 150, BOSS), null, 'نسبة مكافأة فوق ١٠٠ مرفوضة');
{
  const r = AT.setTarget('AG-1', '2026-12', 100000, 5, BOSS, 'هدف ديسمبر');
  ok(r.ok === true && r.target_value === 100000, 'مسؤول مالي حدد الهدف');
  ok(AUDITS.some((a) => a.a === 'agent_target_set'), 'الهدف اتسجل في التدقيق');
  eq(AT.targetOf('AG-1', '2026-12').bonus_pct, 5, 'نسبة المكافأة محفوظة');
}
{
  AT.setTarget('AG-1', '2026-12', 120000, 4, BOSS);
  eq(AT.targetOf('AG-1', '2026-12').target_value, 120000, 'تحديث الهدف بيستبدل مش يكرر');
  eq(mem.prepare("SELECT COUNT(*) n FROM agent_targets WHERE agent='AG-1'").get().n, 1, 'صف واحد بس للشهر');
}

console.log('— التقدم والمكافأة —');
{
  const s = AT.state('AG-1', '2026-12', { month_value: 90000, month_commission: 4500 });
  eq(s.achieved, 90000, 'المحقق ٩٠٠٠٠');
  eq(s.pct_of_target, 75, 'النسبة ٧٥٪');
  eq(s.bonus_due, 0, 'تحت الهدف: مفيش مكافأة');
  eq(s.over, 0, 'مفيش زيادة');
}
{
  const s = AT.state('AG-1', '2026-12', { month_value: 150000, month_commission: 7500 });
  eq(s.over, 30000, 'الزيادة ٣٠٠٠٠');
  eq(s.bonus_due, 1200, 'المكافأة ٤٪ من الزيادة = ١٢٠٠');
  eq(s.pct_of_target, 125, 'النسبة ١٢٥٪');
}
{
  const s = AT.state('AG-1', '2026-12', { month_value: 120000, month_commission: 6000 });
  eq(s.bonus_due, 0, 'الهدف بالظبط: مفيش مكافأة');
}
{
  const s = AT.state('AG-2', '2026-12', { month_value: 50000, month_commission: 2500 });
  eq(s.target, null, 'وكيل من غير هدف: مفيش هدف');
  eq(s.bonus_due, 0, 'من غير هدف: مفيش مكافأة');
  eq(s.achieved, 50000, 'المحقق بيتحسب برضه');
}
{
  const s = AT.state('AG-1', '2026-11', { month_value: 999999 });
  eq(s.target, null, 'شهر تاني: مفيش هدف');
}
{
  const s = AT.state('AG-1', '2026-12', null);
  eq(s.achieved, 0, 'من غير أرقام: صفر مش خطأ');
}

console.log('— الإحالات —');
{
  SETTINGS = { agent_referral_bonus: 300 };
  const r = AT.refer('AG-1', 'وكيل', 'AG-9', OPS, null, 'جاب وكيل جديد');
  ok(r.ok === true && r.bonus === 300, 'الإحالة اتسجلت بمبلغ الإعدادات');
  ok(AUDITS.some((a) => a.a === 'agent_referral'), 'الإحالة في التدقيق');
  const dup = AT.refer('AG-1', 'وكيل', 'AG-9', OPS, null);
  ok(dup.duplicate === true, 'نفس الإحالة مرتين: مفيش تكرار');
  throws(() => AT.refer('AG-1', 'حاجة', 'X', OPS, null), null, 'نوع إحالة غلط مرفوض');
  throws(() => AT.refer('', 'وكيل', 'X', OPS, null), null, 'من غير وكيل مرفوض');
  eq(AT.referralsTotal('AG-1'), 300, 'إجمالي الإحالات ٣٠٠');
}
{
  const row = AT.referralsOf('AG-1')[0];
  throws(() => AT.cancelReferral(row.id, OPS, 'سبب واضح'), 'FORBIDDEN', 'إلغاء الإحالة لمسؤول مالي');
  throws(() => AT.cancelReferral(row.id, BOSS, 'تم'), null, 'سبب قصير مرفوض');
  const r = AT.cancelReferral(row.id, ACC, 'الوكيل ملوش علاقة');
  ok(r.canceled === true, 'الإلغاء نجح');
  eq(AT.referralsTotal('AG-1'), 0, 'الإحالة الملغاة مش في الإجمالي');
}

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
