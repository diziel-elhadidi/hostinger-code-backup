// test/32-UJ-ORG-4.test.js — UJ-ORG-4 (٣٠ ديسمبر ٢٠٢٦): الدرجات الوظيفية
// المسار الحقيقي /api/hr/grades + ربط الدرجة بالموظف من /api/hr/employees/:code.
const H = require('./_evharness').boot('org-grades');
const D = require('../db');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const g = (c) => D.db.prepare('SELECT code,title,rank,active FROM job_grades WHERE code=?').get(c) || null;
const eg = (c) => String((D.db.prepare('SELECT grade_code FROM employees WHERE code=?').get(c) || {}).grade_code || '');

(async () => {
  try {
    const admin = H.user('gr_admin', 'admin');
    const ops = H.user('gr_ops', 'operations');
    const ckA = H.sess(admin), ckO = H.sess(ops);
    D.db.prepare("INSERT OR REPLACE INTO employees (code,name,status,dept,scope) VALUES (?,?,?,?,?)").run('EM-G1', 'موظف', 'active', 'OPS', 'كل النقلات');

    const c1 = await H.call('POST', '/api/hr/grades', { cookie: ckA, body: { code: 'G3', title: 'أخصائي', rank: 3 } });
    ok('١) درجة اتعملت', c1.status === 200 && !!g('G3'), c1.status + ' ' + String(c1.body).slice(0, 110));
    ok('٢) الرقم الوظيفي اتسجل', g('G3') && g('G3').rank === 3, g('G3'));

    const c2 = await H.call('POST', '/api/hr/grades', { cookie: ckA, body: { code: 'G4', title: 'قائد فريق', rank: 3 } });
    ok('٣) رقم وظيفي مكرر ⇒ رفض', c2.status === 400 && /نفس الرقم/.test(String(c2.body)), c2.status + ' ' + String(c2.body).slice(0, 110));
    ok('٤) الدرجة التانية ماتعملتش', !g('G4'), g('G4'));

    const c3 = await H.call('POST', '/api/hr/grades', { cookie: ckA, body: { code: 'G0', title: 'غلط', rank: 0 } });
    ok('٥) رقم وظيفي برّه المدى ⇒ رفض', c3.status === 400, c3.status);
    const c4 = await H.call('POST', '/api/hr/grades', { cookie: ckA, body: { code: 'G9', rank: 9 } });
    ok('٦) من غير اسم ⇒ رفض', c4.status === 400, c4.status);

    // ربط الدرجة بالموظف
    const a1 = await H.call('POST', '/api/hr/employees/EM-G1', { cookie: ckA, body: { grade: 'G3' } });
    ok('٧) الدرجة اتربطت بالموظف', a1.status === 200 && eg('EM-G1') === 'G3', a1.status + ' ' + eg('EM-G1'));
    const a2 = await H.call('POST', '/api/hr/employees/EM-G1', { cookie: ckA, body: { grade: 'G-NOPE' } });
    ok('٨) درجة مش موجودة ⇒ رفض', a2.status === 400 && /مش موجودة/.test(String(a2.body)), a2.status + ' ' + String(a2.body).slice(0, 100));
    ok('٩) الربط القديم مازال زي ما هو', eg('EM-G1') === 'G3', eg('EM-G1'));

    // درجة متوقفة ممنوعة
    await H.call('POST', '/api/hr/grades', { cookie: ckA, body: { code: 'G5', title: 'قديمة', rank: 5, active: false } });
    const a3 = await H.call('POST', '/api/hr/employees/EM-G1', { cookie: ckA, body: { grade: 'G5' } });
    ok('١٠) درجة متوقفة ⇒ رفض', a3.status === 400 && /متوقفة/.test(String(a3.body)), a3.status + ' ' + String(a3.body).slice(0, 100));

    // القايمة
    const ls = await H.call('GET', '/api/hr/grades', { cookie: ckA });
    ok('١١) القايمة مرتّبة بالرقم الوظيفي', ls.status === 200 && ls.json.grades.length === 2 && ls.json.grades[0].rank <= ls.json.grades[1].rank, ls.json && ls.json.grades.map((x) => x.rank));
    ok('١٢) القايمة بتعدّ موظفين الدرجة', ls.json.grades.some((x) => x.code === 'G3' && x.employees === 1), ls.json && ls.json.grades);

    // غير الأدمن
    const no = await H.call('POST', '/api/hr/grades', { cookie: ckO, body: { code: 'G7', title: 'ممنوع', rank: 7 } });
    ok('١٣) غير الأدمن ⇒ 403 ومفيش كتابة', no.status === 403 && !g('G7'), no.status);

    const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='hr_grade_set'").get().c;
    ok('١٤) التدقيق مسجّل', aud > 0, aud);

    console.log('\n32-UJ-ORG-4: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
    H.done();
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } }
})();
