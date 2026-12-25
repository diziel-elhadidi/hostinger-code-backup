'use strict';
// test/uj-org-5-2-employee-scope-required.test.js — UJ-ORG-5.2 (قرار محمد ١٩ ديسمبر · DEC-12)
//   البند: «حقل النطاق الإجباري على كل موظف» — النطاق على كارت الموظف، وإجباري وقت التعيين.
//   الفحص: (١) إنشاء موظف من غير نطاق → ٤٠٠ برسالة بتقول النطاق مطلوب.
//          (٢) نفس الموظف بنطاق → ٢٠٠ والنطاق بيتخزن ويتقرا تاني.
//          (٣) الحقل معرّف في ميتا الموظفين كإجباري (req) — يعني الفورم بيعرضه إجباري.
//   node test/uj-org-5-2-employee-scope-required.test.js
const H = require('./_evharness').boot('org52');
const M = require('../meta');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  const boss = H.user('u-boss-org52', 'admin', {});
  const ck = H.sess(boss);

  const ENT = M.ENT || M.entities || M.R || Object.values(M).find((v) => v && v.employees);
  const f = ((ENT && ENT.employees && ENT.employees.fields) || []).find((x) => x.k === 'scope');
  ok(!!f, 'UJ-ORG-5.2: حقل النطاق معرّف على كارت الموظف', 'مش موجود');
  ok(!!f && f.req === true, 'UJ-ORG-5.2: النطاق إجباري في تعريف الحقل (req)', JSON.stringify(f && f.req));
  ok(!!f && Array.isArray(f.opts) && f.opts.length >= 2, 'UJ-ORG-5.2: النطاق قايمة اختيارات مش نص حر', JSON.stringify(f && f.opts));

  const base = { name: 'موظف نطاق', role: (M.FIXED.employee_roles || [])[0] || 'أوبريشن', status: 'نشط' };
  const noScope = await H.call('POST', '/api/employees', { cookie: ck, body: Object.assign({}, base) });
  ok(noScope.status === 400, 'UJ-ORG-5.2: موظف من غير نطاق → مرفوض ٤٠٠', noScope.status + ' ' + String(noScope.body).slice(0, 160));
  ok(/النطاق/.test(String(noScope.body)), 'UJ-ORG-5.2: رسالة الرفض بتقول إن النطاق مطلوب', String(noScope.body).slice(0, 160));

  const withScope = await H.call('POST', '/api/employees', { cookie: ck, body: Object.assign({}, base, { scope: 'كل الأقسام' }) });
  ok(withScope.status === 200, 'UJ-ORG-5.2: بنطاق → الموظف بيتعمل', withScope.status + ' ' + String(withScope.body).slice(0, 160));
  let code = null; try { code = JSON.parse(withScope.body).code || JSON.parse(withScope.body).row?.code; } catch (e) { code = null; }
  ok(!!code, 'UJ-ORG-5.2: الكود رجع من الإنشاء', String(withScope.body).slice(0, 120));

  if (code) {
    const got = await H.call('GET', '/api/employees/' + encodeURIComponent(code), { cookie: ck });
    const row = (() => { try { const j = JSON.parse(got.body); return j.row || j; } catch (e) { return {}; } })();
    ok(String(row.scope || '') === 'كل الأقسام', 'UJ-ORG-5.2: النطاق اتخزن ورجع في كارت الموظف', JSON.stringify(row.scope));
  }

  const bad = await H.call('POST', '/api/employees', { cookie: ck, body: Object.assign({}, base, { scope: 'نطاق مخترع' }) });
  ok(bad.status === 400, 'UJ-ORG-5.2: نطاق مش من القايمة → مرفوض', bad.status + ' ' + String(bad.body).slice(0, 140));

  H.done('UJ-ORG-5.2: النطاق إجباري على كل موظف');
})().catch((e) => { console.error(e); process.exit(1); });
