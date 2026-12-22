'use strict';
// test/h12.test.js — H12 (٢٢ ديسمبر ٢٠٢٦): صلاحيات مدير القسم من role_full، خلف إعداد perm_by_role_full.
//  • الوحدة: gateRole بيرجّع الدور المحوَّل والإعداد مقفول، والدور الأصلي لما يتفتح — والغير مدير مابيتأثرش.
//  • المفتاح: مقفول افتراضيًا (getSettings) — تفعيله سويتش في الإعدادات مش تغيير كود.
//  • التوصيل: نفس الطلب لنفس المستخدم، والفرق الوحيد الإعداد → قايمة الكيانات في /api/meta بتتغير.
const R = require('../roles');
const H = require('./_evharness').boot('h12');

const LEADS = [['ops_mgr', 'operations'], ['acc_mgr', 'accountant'], ['fleet_mgr', 'data'], ['sales_mgr', 'sales']];
const mk = (role) => ({ username: 't', role });

try {
  for (const [full, base] of LEADS) {
    H.ok(full + ' مقفول → الدور المحوَّل (' + base + ')', R.gateRole(mk(full), false) === base, R.gateRole(mk(full), false));
    H.ok(full + ' مفتوح → الدور الأصلي', R.gateRole(mk(full), true) === full, R.gateRole(mk(full), true));
  }
  for (const r of ['operations', 'accountant', 'data', 'sales', 'admin', 'executive', 'portal', 'driver']) {
    H.ok('غير مدير مابيتأثرش: ' + r, R.gateRole(mk(r), true) === r, R.gateRole(mk(r), true));
  }
  H.ok('المفتاح مقفول افتراضيًا', R.gateOn() === false, String(R.gateOn()));
} catch (e) { H.ok('وحدة gateRole', false, e.message); }

(async () => {
  const u = H.user('qa-h12-ops', 'ops_mgr', { email_verified: 1 });
  const ck = H.sess(u);
  const ents = async () => { const r = await H.call('GET', '/api/meta', { cookie: ck }); return Object.keys((r.json && r.json.entities) || {}); };

  const off = await ents();
  H.ok('والإعداد مقفول: مدير التشغيل بيشوف كيانات دور التشغيل', off.length === 16, 'عدد ' + off.length);

  H.D.setSetting('perm_by_role_full', true, 'qa-h12');
  H.ok('المفتاح اتفتح من الإعدادات', R.gateOn() === true, String(R.gateOn()));
  const on = await ents();
  H.ok('والإعداد مفتوح: القايمة اتغيرت (التوصيل شغال)', on.length !== off.length, 'قبل ' + off.length + ' بعد ' + on.length);
  H.ok('والإعداد مفتوح: مش بيشوف اللي كان بيشوفه بالدور المحوَّل', off.some((k) => !on.includes(k)), on.join(',').slice(0, 120));

  H.D.setSetting('perm_by_role_full', false, 'qa-h12');
  const back = await ents();
  H.ok('رجع مقفول → نفس القايمة الأصلية', back.length === off.length && off.every((k) => back.includes(k)), 'عدد ' + back.length);

  console.log('\nالأثر لو المفتاح اتفتح (مدير القسم: دور محوَّل → دور أصلي):');
  for (const [full, base] of LEADS) {
    const nBase = Object.values(require('../meta').entities).filter((d) => d.read.includes(base)).length;
    const nFull = Object.values(require('../meta').entities).filter((d) => d.read.includes(full)).length;
    console.log('  ' + full.padEnd(10) + ' (' + base + ')  ' + nBase + ' → ' + nFull + ' كيان');
  }
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
