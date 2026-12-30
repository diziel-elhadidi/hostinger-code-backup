// test/34-UJ-ORG-5-1.test.js — UJ-ORG-5.1 (٣٠ ديسمبر ٢٠٢٦): نطاق النقلات — قاعدة واحدة
// العيب: الشرط كان مكتوب بالإيد في scope.js RULES.operations، ومفيش قاعدة بتقرا حقل النطاق
// (employees.scope) اللي UJ-ORG-5.2 خلاه إجباري. يعني موظف نطاقه «كل الأقسام» كان بيشوف نقلاته بس،
// ومدير قسم مكانش بيشوف نقلات قسمه غير لو `lead` على الدور.
// الاختبار بيمشي على /api/operations الحقيقي: كل دور بيشوف نقلاته هو بالظبط.
const H = require('./_evharness').boot('org-51');
const D = require('../db');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const codes = (r) => ((Array.isArray(r.json) ? r.json : (r.json && r.json.rows) || []).map((x) => String(x.code)).sort());

(async () => {
  try {
    const mk = (name, role, emp, dept, scope) => {
      const id = H.user(name, role, { employee: emp });
      D.db.prepare("INSERT OR REPLACE INTO employees (code,name,status,dept,scope) VALUES (?,?,?,?,?)").run(emp, name, 'active', dept, scope);
      return id;
    };
    const opsAll = mk('s51_all', 'operations', 'E-51-A', 'OPS', 'كل الأقسام');
    const opsDept = mk('s51_dept', 'operations', 'E-51-B', 'OPS', 'قسم واحد');
    const opsOwn = mk('s51_own', 'operations', 'E-51-C', 'OPS', '');
    const opsOther = mk('s51_oth', 'operations', 'E-51-D', 'ACC', 'قسم واحد');
    const lead = mk('s51_lead', 'ops_mgr', 'E-51-L', 'OPS', 'قسم واحد');
    const adm = H.user('s51_adm', 'admin');

    H.ins('parties', { code: 'P-51', name: 'عميل ٥١', type: 'عميل مباشر' });
    const trip = (code, emp) => H.ins('operations', { code, date: '2026-12-30', client: 'P-51', status: 'قيد التنفيذ', ops_emp: emp || null });
    trip('OP-51-A', 'E-51-A');   // نقلات الموظف A
    trip('OP-51-B', 'E-51-B');   // نقلات الموظف B
    trip('OP-51-C', 'E-51-C');   // نقلات الموظف C
    trip('OP-51-D', 'E-51-D');   // موظف قسم تاني
    trip('OP-51-N', null);       // غير مسندة

    // ١) موظف نطاقه «كل الأقسام» بيشوف كل النقلات
    const a = await H.call('GET', '/api/operations', { cookie: H.sess(opsAll) });
    ok('١) «كل الأقسام» ⇒ كل النقلات', JSON.stringify(codes(a)) === JSON.stringify(['OP-51-A', 'OP-51-B', 'OP-51-C', 'OP-51-D', 'OP-51-N']), codes(a));

    // ٢) نطاقه «قسم واحد» ⇒ نقلات قسمه (OPS) بس + غير المسندة
    const b = await H.call('GET', '/api/operations', { cookie: H.sess(opsDept) });
    ok('٢) «قسم واحد» ⇒ كل نقلات قسمه', JSON.stringify(codes(b)) === JSON.stringify(['OP-51-A', 'OP-51-B', 'OP-51-C', 'OP-51-N']), codes(b));
    ok('٣) نقلات قسم تاني مش ظاهرة', codes(b).indexOf('OP-51-D') < 0, codes(b));

    // ٣) من غير نطاق ⇒ نقلاته هو بس + غير المسندة
    const c = await H.call('GET', '/api/operations', { cookie: H.sess(opsOwn) });
    ok('٤) من غير نطاق ⇒ نقلاته بس', JSON.stringify(codes(c)) === JSON.stringify(['OP-51-C', 'OP-51-N']), codes(c));

    // ٤) موظف قسم تاني «قسم واحد» ⇒ قسمه (ACC) — مفيش نقلات، وغير المسندة
    const d = await H.call('GET', '/api/operations', { cookie: H.sess(opsOther) });
    ok('٥) قسم تاني ⇒ نقلات قسمه (ACC) + غير المسندة', JSON.stringify(codes(d)) === JSON.stringify(['OP-51-D', 'OP-51-N']), codes(d));

    // ٥) مدير التشغيل (lead) ⇒ قسمه كله
    const l = await H.call('GET', '/api/operations', { cookie: H.sess(lead) });
    ok('٦) مدير التشغيل ⇒ كل نقلات قسمه', ['OP-51-A', 'OP-51-B', 'OP-51-C', 'OP-51-N'].every((x) => codes(l).indexOf(x) >= 0), codes(l));
    ok('٧) مدير التشغيل مايشوفش قسم تاني', codes(l).indexOf('OP-51-D') < 0, codes(l));

    // ٦) الأدمن ⇒ الكل
    const ad = await H.call('GET', '/api/operations', { cookie: H.sess(adm) });
    ok('٨) الأدمن ⇒ كل النقلات', codes(ad).length === 5, codes(ad));

    // ٧) المسار اللي بيعرض القاعدة
    const sc = await H.call('GET', '/api/hr/trip-scope', { cookie: H.sess(opsDept) });
    ok('٩) /api/hr/trip-scope بيقول النطاق', sc.status === 200 && sc.json.scope.mode === 'dept' && sc.json.scope.dept === 'OPS', sc.json && sc.json.scope);
    const sc2 = await H.call('GET', '/api/hr/trip-scope', { cookie: H.sess(opsAll) });
    ok('١٠) النطاق الكامل بيبان all', sc2.json && sc2.json.scope.mode === 'all', sc2.json && sc2.json.scope);
    const sc3 = await H.call('GET', '/api/hr/trip-scope');
    ok('١١) من غير جلسة ⇒ مرفوض', sc3.status === 401 || sc3.status === 403, sc3.status);

    // ٨) المصدر واحد: نفس الدالة اللي الراوتر بيسألها
    const SC = require('../scope');
    ok('١٢) tripVisible هي اللي بتحكم على RULES.operations', SC.tripVisible({ code: 'OP-51-D', ops_emp: 'E-51-D' }, { id: opsDept, role: 'operations', employee: 'E-51-B' }) === false, 'قاعدة مختلفة');
    ok('١٣) ونفس الدالة بتسمح لقسمه', SC.tripVisible({ code: 'OP-51-B', ops_emp: 'E-51-B' }, { id: opsDept, role: 'operations', employee: 'E-51-B' }) === true, 'قاعدة مختلفة');

    console.log('\n34-UJ-ORG-5-1: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
    H.done(null, { pass, fail: fails.length });
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(null, { pass, fail: fails.length }); } catch (x) { } }
})();
