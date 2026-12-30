// test/29-UJ-ORG-1-2.test.js — UJ-ORG-1 (الأقسام والإدارات) + UJ-ORG-2 (مدير كل قسم) — ٣٠ ديسمبر ٢٠٢٦
// المسار الحقيقي /api/hr/departments على السيرفر الحقيقي في نفس العملية + قاعدة حقيقية.
const H = require('./_evharness').boot('org-depts');
const D = require('../db');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const dept = (key) => (D.db.prepare('SELECT key,label,parent,active FROM dept WHERE key=?').get(key) || null);
const mgr = (key) => String((D.db.prepare('SELECT manager_code FROM dept_manager WHERE dept=?').get(key) || {}).manager_code || '');

(async () => {
  try {
    const admin = H.user('dept_admin', 'admin');
    const ops = H.user('dept_ops', 'operations');
    const ckA = H.sess(admin), ckO = H.sess(ops);
    D.db.prepare("INSERT OR REPLACE INTO employees (code,name,status,dept,scope) VALUES (?,?,?,?,?)").run('EM-D1', 'مدير قسم', 'active', 'OPS', 'كل النقلات');
    D.db.prepare("INSERT OR REPLACE INTO employees (code,name,status,dept,scope) VALUES (?,?,?,?,?)").run('EM-D2', 'موظف تاني', 'active', 'ACC', 'كل النقلات');
    D.db.prepare("INSERT OR REPLACE INTO employees (code,name,status,dept,scope) VALUES (?,?,?,?,?)").run('EM-D3', 'متوقف', 'inactive', 'OPS', 'كل النقلات');

    // ١) إنشاء قسم
    const c1 = await H.call('POST', '/api/hr/departments', { cookie: ckA, body: { key: 'OPS', label: 'العمليات', note: 'قسم' } });
    ok('١) قسم اتعمل', c1.status === 200 && !!dept('OPS'), c1.status + ' ' + String(c1.body).slice(0, 120));
    ok('٢) الاسم اتسجل', dept('OPS') && dept('OPS').label === 'العمليات', dept('OPS'));

    // ٢) مدير القسم
    const c2 = await H.call('POST', '/api/hr/departments', { cookie: ckA, body: { key: 'OPS', label: 'العمليات', manager: 'EM-D1' } });
    ok('٣) مدير القسم اتعين', c2.status === 200 && mgr('OPS') === 'EM-D1', c2.status + ' ' + String(c2.body).slice(0, 120));

    // ٣) مدير مش موجود
    const c3 = await H.call('POST', '/api/hr/departments', { cookie: ckA, body: { key: 'OPS', label: 'العمليات', manager: 'EM-NOPE' } });
    ok('٤) مدير مش موجود ⇒ رفض', c3.status === 400 && /موظف موجود/.test(String(c3.body)), c3.status + ' ' + String(c3.body).slice(0, 100));
    ok('٥) المدير القديم مازال زي ما هو', mgr('OPS') === 'EM-D1', mgr('OPS'));

    // ٤) مدير متوقف
    const c4 = await H.call('POST', '/api/hr/departments', { cookie: ckA, body: { key: 'OPS', label: 'العمليات', manager: 'EM-D3' } });
    ok('٦) مدير متوقف ⇒ رفض', c4.status === 400 && /نشط/.test(String(c4.body)), c4.status + ' ' + String(c4.body).slice(0, 100));

    // ٥) موظف من قسم تاني
    const c5 = await H.call('POST', '/api/hr/departments', { cookie: ckA, body: { key: 'OPS', label: 'العمليات', manager: 'EM-D2' } });
    ok('٧) موظف من قسم تاني ⇒ رفض', c5.status === 400 && /قسم تاني/.test(String(c5.body)), c5.status + ' ' + String(c5.body).slice(0, 120));

    // ٦) قسم أب + منع الحلقة
    await H.call('POST', '/api/hr/departments', { cookie: ckA, body: { key: 'ACC', label: 'الحسابات' } });
    const c6 = await H.call('POST', '/api/hr/departments', { cookie: ckA, body: { key: 'SUB', label: 'فرعي', parent: 'ACC' } });
    ok('٨) قسم فرعي تحت أب', c6.status === 200 && dept('SUB') && dept('SUB').parent === 'ACC', c6.status);
    const c7 = await H.call('POST', '/api/hr/departments', { cookie: ckA, body: { key: 'ACC', label: 'الحسابات', parent: 'SUB' } });
    ok('٩) حلقة أقسام ⇒ رفض', c7.status === 400 && /مقفول/.test(String(c7.body)), c7.status + ' ' + String(c7.body).slice(0, 120));

    // ٧) قايمة الأقسام فيها المدير وعدد الموظفين
    const ls = await H.call('GET', '/api/hr/departments', { cookie: ckA });
    const row = (ls.json && ls.json.departments || []).find((d) => d.key === 'OPS');
    ok('١٠) القايمة بترجّع المدير', !!row && row.manager === 'EM-D1', row);
    ok('١١) القايمة بترجّع عدد الموظفين', !!row && row.employees === 2, row && row.employees);

    // ٨) غير الأدمن ممنوع
    const c8 = await H.call('POST', '/api/hr/departments', { cookie: ckO, body: { key: 'X1', label: 'ممنوع' } });
    ok('١٢) غير الأدمن ⇒ 403', c8.status === 403, c8.status);
    ok('١٣) القسم ماتعملش', !dept('X1'), dept('X1'));

    // ٩) تفريغ المدير
    const c9 = await H.call('POST', '/api/hr/departments', { cookie: ckA, body: { key: 'OPS', label: 'العمليات', manager: '' } });
    ok('١٤) تفريغ المدير بيمشي', c9.status === 200 && mgr('OPS') === '', c9.status + ' ' + mgr('OPS'));

    // ١٠) التدقيق
    const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='hr_dept_set'").get().c;
    ok('١٥) التعديل مسجّل في التدقيق', aud > 0, aud);

    console.log('\n29-UJ-ORG-1-2: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 15)) console.log('x ' + f); process.exitCode = 1; }
    H.done();
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } }
})();
