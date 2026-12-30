// test/31-UJ-ORG-6.test.js — UJ-ORG-6 (٣٠ ديسمبر ٢٠٢٦): «من يعيّن ويعزل»
// القاعدة: الأدمن/التنفيذي دايمًا · ومدير القسم **جوّه قسمه بس** · وغيرهم مرفوض ومفيش كتابة.
const H = require('./_evharness').boot('org-appoint');
const D = require('../db');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const st = (c) => String((D.db.prepare('SELECT status FROM employees WHERE code=?').get(c) || {}).status || '');

(async () => {
  try {
    const admin = H.user('ap_admin', 'admin');
    const mgr = H.user('ap_mgr', 'operations');      // مدير قسم OPS
    const other = H.user('ap_other', 'operations'); // موظف عادي
    const ckA = H.sess(admin), ckM = H.sess(mgr), ckO = H.sess(other);
    const ins = (c, d) => D.db.prepare("INSERT OR REPLACE INTO employees (code,name,status,dept,scope) VALUES (?,?,?,?,?)").run(c, c, 'inactive', d, 'كل النقلات');
    ins('EM-A1', 'OPS'); ins('EM-A2', 'ACC'); ins('EM-MGR', 'OPS');
    // مدير قسم OPS = الموظف EM-MGR اللي اسمه ap_mgr
    D.db.prepare("UPDATE employees SET name=? WHERE code=?").run('ap_mgr', 'EM-MGR');
    D.db.prepare("INSERT OR REPLACE INTO dept (key,label,parent,active) VALUES ('OPS','العمليات',NULL,1)").run();
    D.db.prepare("INSERT OR REPLACE INTO dept (key,label,parent,active) VALUES ('ACC','الحسابات',NULL,1)").run();
    D.db.prepare("INSERT OR REPLACE INTO dept_manager (dept,manager_code,set_by,set_at) VALUES ('OPS','EM-MGR','test',?)").run(new Date().toISOString());

    // ١) مدير القسم بيعيّن موظف قسمه
    const a1 = await H.call('POST', '/api/hr/employees/EM-A1', { cookie: ckM, body: { active: true } });
    ok('١) مدير القسم بيعيّن موظف قسمه', a1.status === 200 && st('EM-A1') === 'active', a1.status + ' ' + st('EM-A1'));

    // ٢) مدير القسم مابيعيّنش موظف قسم تاني
    const a2 = await H.call('POST', '/api/hr/employees/EM-A2', { cookie: ckM, body: { active: true } });
    ok('٢) مدير القسم ممنوع في قسم تاني ⇒ 403', a2.status === 403, a2.status + ' ' + String(a2.body).slice(0, 100));
    ok('٣) الموظف التاني ماتغيّرش', st('EM-A2') === 'inactive', st('EM-A2'));

    // ٣) موظف عادي ممنوع حتى في قسمه
    const a3 = await H.call('POST', '/api/hr/employees/EM-A1', { cookie: ckO, body: { active: false } });
    ok('٤) موظف عادي ممنوع يعزل ⇒ 403', a3.status === 403, a3.status);

    // ٤) الأدمن بيعزل أي حد
    const a4 = await H.call('POST', '/api/hr/employees/EM-A1', { cookie: ckA, body: { active: false } });
    ok('٥) الأدمن بيعزل', a4.status === 200 && st('EM-A1') === 'inactive', a4.status + ' ' + st('EM-A1'));

    // ٥) مدير القسم بيعزل موظف قسمه
    const a5 = await H.call('POST', '/api/hr/employees/EM-A1', { cookie: ckM, body: { active: true } });
    ok('٦) مدير القسم يعيّن تاني', a5.status === 200 && st('EM-A1') === 'active', a5.status);
    const a6 = await H.call('POST', '/api/hr/employees/EM-A1', { cookie: ckM, body: { active: false } });
    ok('٧) مدير القسم بيعزل موظف قسمه', a6.status === 200 && st('EM-A1') === 'inactive', a6.status + ' ' + st('EM-A1'));

    // ٦) التدقيق بيوضّح أساس الصلاحية
    const rows = D.db.prepare("SELECT detail FROM audit WHERE action='hr_employee_patch' ORDER BY id DESC LIMIT 6").all();
    const hasBasis = rows.some((r) => /dept_manager/.test(String(r.detail || '')));
    ok('٨) التدقيق بيسجّل أساس الصلاحية (dept_manager)', hasBasis, rows.map((r) => String(r.detail).slice(0, 60)));

    // ٧) مدير قسم مش موجود = مفيش صلاحية إضافية
    const a7 = await H.call('POST', '/api/hr/employees/EM-A2', { cookie: ckO, body: { active: true } });
    ok('٩) غير المدير ممنوع', a7.status === 403 && st('EM-A2') === 'inactive', a7.status);

    console.log('\n31-UJ-ORG-6: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
    H.done();
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } }
})();
