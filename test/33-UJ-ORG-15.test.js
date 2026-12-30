// test/33-UJ-ORG-15.test.js — UJ-ORG-15 (٣٠ ديسمبر ٢٠٢٦): مصفوفة واحدة للداخلي والخارجي
// المصفوفة بقت فيها قسم خارجي: صلاحيات موظف العميل (من clientemployees.PERMS — المصدر الوحيد)
// ومراحل السواق. التيست بيتأكد إنها **مطابقة للمصدر** ومش تعريف تاني.
const H = require('./_evharness').boot('org-matrix-ext');
const CE = require('../clientemployees');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

(async () => {
  try {
    const admin = H.user('mx2_admin', 'admin');
    const ops = H.user('mx2_ops', 'operations');
    const ckA = H.sess(admin), ckO = H.sess(ops);
    const r = await H.call('GET', '/api/hr/access-matrix', { cookie: ckA });
    ok('١) 200', r.status === 200 && !!r.json, r.status);
    const ext = Object.assign({ client_employee: [], driver_stages: [] }, (r.json && r.json.external) || {});
    ok('٢) القسم الخارجي موجود', !!ext && Array.isArray(ext.client_employee), Object.keys(ext));
    ok('٣) صلاحيات موظف العميل مطابقة للمصدر', (ext.client_employee || []).length === CE.PERMS.length && ext.client_employee.every((p, i) => p.key === CE.PERMS[i].k), { got: ext.client_employee.map((p) => p.key), want: CE.PERMS.map((p) => p.k) });
    ok('٤) كل صلاحية ليها عنوان', ext.client_employee.every((p) => !!p.title), ext.client_employee[0]);
    ok('٥) مراحل السواق موجودة (أو فاضية لو المصدر مسمّاش)', Array.isArray(ext.driver_stages), typeof ext.driver_stages);
    ok('٦) الداخلي لسه موجود', Array.isArray(r.json.roles) && r.json.roles.length > 0, r.json && r.json.roles.length);
    const no = await H.call('GET', '/api/hr/access-matrix', { cookie: ckO });
    ok('٧) غير الإدارة ⇒ 403', no.status === 403, no.status);
    console.log('\n33-UJ-ORG-15: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 10)) console.log('x ' + f); process.exitCode = 1; }
    H.done();
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } }
})();
