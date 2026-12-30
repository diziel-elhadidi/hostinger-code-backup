// test/30-UJ-ORG-13.test.js — UJ-ORG-13 (٣٠ ديسمبر ٢٠٢٦): مصفوفة «مين يشوف إيه»
// المسار الحقيقي /api/hr/access-matrix على السيرفر الحقيقي. المصدر perms.js — التيست بيتأكد
// إن المصفوفة **مطابقة** للمصدر (مش نسخة تانية)، وإنها مفتوحة للإدارة بس.
const H = require('./_evharness').boot('org-matrix');
const D = require('../db');
const P = require('../perms');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

(async () => {
  try {
    const admin = H.user('mx_admin', 'admin');
    const ops = H.user('mx_ops', 'operations');
    const ckA = H.sess(admin), ckO = H.sess(ops);
    D.db.prepare("INSERT OR REPLACE INTO employees (code,name,status,dept,scope) VALUES (?,?,?,?,?)").run('EM-M1', 'مدير', 'active', 'OPS', 'كل النقلات');

    const r = await H.call('GET', '/api/hr/access-matrix', { cookie: ckA });
    ok('١) المسار بيرجّع 200', r.status === 200 && !!r.json && r.json.ok, r.status + ' ' + String(r.body).slice(0, 100));
    const roles = (r.json && r.json.roles) || [];
    ok('٢) عدد الأدوار مطابق لـperms.js', roles.length === Object.keys(P.ROLE_SCREENS).length, { got: roles.length, want: Object.keys(P.ROLE_SCREENS).length });
    ok('٣) كل دور شايل شاشته', roles.every((x) => Array.isArray(x.screens)), roles.map((x) => x.screens.length));
    const follow = roles.find((x) => x.role === 'followup');
    ok('٤) شاشات «مسؤول المتابعة» مطابقة للمصدر', !!follow && JSON.stringify(follow.screens) === JSON.stringify(P.roleScreens('followup')), follow && follow.screens);
    ok('٥) الحدود (money/accounts/pii) موجودة', roles.every((x) => x.limits && typeof x.limits.money === 'boolean'), roles[0] && roles[0].limits);
    ok('٦) قايمة الشاشات المجمّعة فيها شاشات الأدوار', Array.isArray(r.json.screens) && r.json.screens.indexOf('followups') >= 0, r.json && r.json.screens);
    ok('٧) الأقسام موجودة في المصفوفة', Array.isArray(r.json.depts), r.json && r.json.depts && r.json.depts.length);

    const no = await H.call('GET', '/api/hr/access-matrix', { cookie: ckO });
    ok('٨) غير الإدارة ⇒ 403', no.status === 403, no.status);
    const anon = await H.call('GET', '/api/hr/access-matrix');
    ok('٩) من غير جلسة ⇒ مرفوض', anon.status === 401 || anon.status === 403, anon.status);

    // تغيير في المصدر لازم يبان في المصفوفة فورًا (مفيش نسخة متخزنة)
    P.ROLE_SCREENS.__test = { title: 'دور تجريبي', screens: ['x1', 'x2'], money: true, amounts: true, accounts: false, pii: false };
    const r2 = await H.call('GET', '/api/hr/access-matrix', { cookie: ckA });
    const t = ((r2.json && r2.json.roles) || []).find((x) => x.role === '__test');
    ok('١٠) الدور الجديد بيظهر من غير كود إضافي', !!t && t.screens.length === 2, t);
    delete P.ROLE_SCREENS.__test;

    console.log('\n30-UJ-ORG-13: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
    H.done();
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } }
})();
