'use strict';
// ============================================================================
// test/dept-plan-alert.test.js — DEPT-PLAN-ALERT
//   العيب: deptplan.pending() كان بيعدّ كل صف «مش مفسّر» لأن العمود explained_at مش موجود على برود،
//   فتنبيه خطط الأقسام كان شغال على نفس الصفوف للأبد.
//   الحل: نفرّق بين «الصف مش مفسّر» و«تتبّع التفسير مش متثبّت في القاعدة» — التاني مابيولّدش تنبيه كاذب،
//   وبيبان صريح في status(). **مفيش ALTER على برود من الشغل ده** (العمود يتحط بقرار).
//   node test/dept-plan-alert.test.js
// ============================================================================
const D0 = require('./_drill').mk('deptplan');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    const D = require('../db');
    const DP = require('../deptplan');
    const T = (db) => { try { return DP.trackingOn(db); } catch (e) { return null; } };   // آمن لو الدالة لسه مش موجودة
    // ١) القاعدة زي برود: جدول من غير عمود explained_at
    D.db.prepare('DROP TABLE IF EXISTS dept_plans').run();
    D.db.prepare('CREATE TABLE dept_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT, period TEXT, target REAL, actual REAL)').run();
    D.db.prepare("INSERT INTO dept_plans (dept,period,target,actual) VALUES ('تشغيل','2026-12',100,80)").run();
    const rows = D.db.prepare('SELECT * FROM dept_plans').all();

    ok('١) تتبّع التفسير مش متثبّت (زي برود)', T(D.db) === false);
    ok('١) مفيش تنبيه كاذب على صفوف مش متتبَّعة', DP.pending(rows, D.db).length === 0, JSON.stringify(DP.pending(rows, D.db)));
    const st = (function () { try { return DP.status(D.db); } catch (e) { return {}; } })();
    ok('١) status بيقول التتبّع مش متثبّت', st.table === true && st.tracking === false && st.rows === 1, JSON.stringify(st));

    // ٢) بعد تثبيت العمود: الصف بيفضل محتاج تفسير فعلًا
    D.db.prepare("ALTER TABLE dept_plans ADD COLUMN explained_at TEXT").run();
    D.db.prepare("ALTER TABLE dept_plans ADD COLUMN explained_by TEXT").run();
    D.db.prepare("ALTER TABLE dept_plans ADD COLUMN explain_note TEXT").run();
    const rows2 = D.db.prepare('SELECT * FROM dept_plans').all();
    ok('٢) التتبّع اتثبّت', T(D.db) === true);
    ok('٢) الصف اللي فيه فرق ومفيش تفسير بيتطالب', DP.pending(rows2, D.db).length === 1, JSON.stringify(DP.pending(rows2, D.db).map((r) => r.dept)));

    // ٣) تفسير مكتوب ⇒ مفيش تنبيه
    const ex = DP.explain(rows2[0], { username: 'ops1' }, 'نقص عربيات في أسبوع العيد');
    D.db.prepare('UPDATE dept_plans SET explained_at=?, explained_by=?, explain_note=? WHERE id=?').run(ex.explained_at, ex.explained_by, ex.explain_note, rows2[0].id);
    const rows3 = D.db.prepare('SELECT * FROM dept_plans').all();
    ok('٣) بعد التفسير مفيش تنبيه', DP.pending(rows3, D.db).length === 0, JSON.stringify(DP.pending(rows3, D.db)));

    // ٤) فرق صفري مش محتاج تفسير أصلًا
    D.db.prepare("INSERT INTO dept_plans (dept,period,target,actual) VALUES ('مالية','2026-12',50,50)").run();
    const rows4 = D.db.prepare('SELECT * FROM dept_plans').all();
    ok('٤) الصف المطابق مش محتاج تفسير', DP.pending(rows4, D.db).length === 0, JSON.stringify(DP.pending(rows4, D.db).map((r) => r.dept)));

    console.log('dept-plan-alert: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
