'use strict';
// H12 (القرار أ): gateRole بيدّي role_full لمدير القسم لما الإعداد شغّال، والدور المحوَّل لما مقفول. جدول: كام كيان مدير القسم كان بيشوفه (بالدور المحوَّل) وبقى يشوف (بالدور الأصلي من غير منح).
const R = require('../roles'); const M = require('../meta'); const fs = require('fs'), path = require('path'); const fail = [];
const mk = (role) => ({ username: 't', role });
const cases = [['ops_mgr', 'operations'], ['acc_mgr', 'accountant'], ['fleet_mgr', 'data'], ['sales_mgr', 'sales']];
const count = (r) => Object.values(M.entities).filter((d) => d.read.includes(r)).length;
const rows = [];
for (const [full, base] of cases) {
  const u = mk(full);
  if (R.gateRole(u, false) !== base) fail.push(full + ' مقفول: ' + R.gateRole(u, false));
  if (R.gateRole(u, true) !== full) fail.push(full + ' مفتوح: ' + R.gateRole(u, true));
  rows.push([full, base, count(base), count(full)]);
}
for (const r of ['operations', 'accountant', 'data', 'sales', 'admin', 'executive']) { if (R.gateRole(mk(r), true) !== r) fail.push('غير مدير اتأثر: ' + r); }
if (M.ALL.includes('ops_mgr') || M.ALL.includes('acc_mgr')) fail.push('M.ALL فيه دور مدير قسم');
const sv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8'); if ((sv.match(/RL\.gateRole\(u\)/g) || []).length < 5) fail.push('server.js مش مستعمل gateRole في المتوقع');
for (const f of ['hr.js', 'driver.js', 'rent.js', 'external.js']) if (!/gateRole\(u\)/.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))) fail.push(f + ' بدون gateRole');
if (!/method === 'PUT' \? 'edit' : 'view'/.test(sv) || !/require\('\.\/perms'\)\.can\(u, k, 'edit'\)/.test(sv)) fail.push('منحة edit مش بتفتح التعديل');
console.log('مدير القسم | الدور المحوَّل | كيانات كان بيشوفها | بعد (من غير منح)'); for (const r of rows) console.log(r.join(' | '));
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK h12 gateRole + guards');
