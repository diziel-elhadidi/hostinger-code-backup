'use strict';
// INVACCESS-WIRED — حارس رؤية أرقام المستثمرين لازم يتنادى (١ يناير ٢٠٢٧، أمر main)
//   العيب: invaccess.assertCanSeeNumbers كان مبني ومصدّر وليه صفر نداءات ⇒ سجل منح رؤية الأرقام
//   كان بيرجع لأي مستخدم مسجّل (GET /api/investor-access).
//   الفحص: موظف عادي ⇒ ٤٠٣ · منحة سارية ⇒ ٢٠٠ · منحة منتهية ⇒ ٤٠٣ · إدارة عليا ⇒ ٢٠٠.
// node test/INVACCESS-WIRED.test.js
const H = require('./_evharness').boot('invacc');
const D = H.D;
const IA = require('../invaccess');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };

(async () => {
try {
  IA.ensure();
  const fs = require('node:fs'), path = require('node:path');
  const SRV = fs.readFileSync(path.join(__dirname, '..', 'invaccess.js'), 'utf8');
  ok(/if \(method === 'GET'\) \{ assertCanSeeNumbers\(u\)/.test(SRV), '١) assertCanSeeNumbers بيتنادى في مسار الإنتاج', 'مفيش نداء');

  const plain = H.sess(H.user('inv_plain', 'accountant'));
  const boss = H.sess(H.user('inv_boss', 'admin'));
  const r1 = await H.call('GET', '/api/investor-access', { cookie: plain });
  ok(r1.status === 403, '٢) موظف من غير منحة ⇒ ٤٠٣ (مش بيشوف السجل)', r1.status + ' · ' + String(r1.body).slice(0, 120));
  const r2 = await H.call('GET', '/api/investor-access', { cookie: boss });
  ok(r2.status === 200, '٣) الإدارة العليا ⇒ ٢٠٠', r2.status + ' · ' + String(r2.body).slice(0, 120));

  // منحة سارية لمستخدم تاني
  D.db.prepare('INSERT INTO investor_access(user,from_date,to_date,note,granted_at,granted_by) VALUES(?,?,?,?,?,?)')
    .run('inv_plain', '2026-12-01', '2099-01-01', 'فحص', D.now(), 'inv_boss');
  const r3 = await H.call('GET', '/api/investor-access', { cookie: plain });
  ok(r3.status === 200, '٤) منحة سارية ⇒ ٢٠٠', r3.status + ' · ' + String(r3.body).slice(0, 120));

  // منحة منتهية
  D.db.prepare("UPDATE investor_access SET to_date='2026-12-31' WHERE user=?").run('inv_plain');
  const r4 = await H.call('GET', '/api/investor-access', { cookie: plain });
  ok(r4.status === 403, '٥) منحة منتهية ⇒ ٤٠٣', r4.status + ' · ' + String(r4.body).slice(0, 120));
} catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
})();
