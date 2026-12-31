'use strict';
// DEF-023 — دليل تنفيذي إن عدّاد «المراحل» وعدّاد «كل البنود» من مصدر واحد ومفيش بند بيتعدّ مرتين.
// البند: «مقفول بدليل» في المراحل = ٢٧ ومجموع «مقفول» في كل البنود = ٢٣ · ١١ حزمة محسوبة في أكتر من مرحلة.
// إحصاء صفوف في الشيت مش دليل — التيست ده بيبني بنود في القاعدة ويقارن العدّادين بنفسه.
const path = require('path'); const os = require('os');
process.env.DATA_DIR = path.join(os.tmpdir(), 'dz-test-def023-' + process.pid);
process.env.DZ_ENVGUARD_TEST_ALLOW = '1';
const ROOT = path.join(__dirname, '..');
require('./_evharness').boot({ file: 'def023' });
const D = require(path.join(ROOT, 'db'));
const DP = require(path.join(ROOT, 'devplan'));

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };

console.log('DEF-023 — عدّاد المراحل مقابل عدّاد كل البنود');

// خطة جديدة معزولة عشان الأرقام تبقى بتاعتنا
const t = new Date().toISOString();
D.db.prepare("INSERT INTO dev_plans(name,kind,dept,note,created_by,created_at,owner) VALUES(?,?,?,?,?,?,?)").run('خطة تيست DEF-023', 'custom', null, '', 'system', t, 'system');
const planId = D.db.prepare("SELECT id FROM dev_plans WHERE name='خطة تيست DEF-023'").get().id;
D.db.prepare('INSERT OR IGNORE INTO dev_plan_phases(plan_id,no,name) VALUES(?,?,?)').run(planId, 1, 'المرحلة الأولى');
D.db.prepare('INSERT OR IGNORE INTO dev_plan_phases(plan_id,no,name) VALUES(?,?,?)').run(planId, 2, 'المرحلة التانية');

const ins = D.db.prepare('INSERT INTO dev_plan(title,status,pct,pct_set,owner,owner_kind,note,ref,updated_by,updated_at,created_at,phase,plan_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
const mk = (title, phase, ref) => Number(ins.run(title, 'منفذ', 100, 1, 'system', 'ذكاء اصطناعي', '', ref || null, 'system', t, t, phase, planId).lastInsertRowid);
const a = mk('بند ١ — بدليل', 1, 'PACK-A');
const b = mk('بند ٢ — من غير دليل', 1, 'PACK-B');
const c = mk('بند ٣ — بدليل', 2, 'PACK-A');   // نفس الحزمة PACK-A في مرحلة تانية

// دليل لبندين بس (أ و ج)
const insP = D.db.prepare("INSERT INTO dev_plan_proof(plan_id,kind,title,review_status,by,at) VALUES(?,?,?,?,?,?)");
insP.run(a, 'ملف', 'دليل أ', 'تمت المراجعة', 'system', t);
insP.run(c, 'ملف', 'دليل ج', 'تمت المراجعة', 'system', t);

const plan = DP.plans().find((p) => p.id === planId);
ok('الخطة ظهرت في العدّاد', !!plan, plan && plan.id);
if (plan) {
  // ١) مجموع المراحل = إجمالي البنود (مفيش بند بيتعدّ مرتين ولا بند بيغيب)
  const sumPhases = (plan.phases || []).reduce((s, x) => s + (+x.n || 0), 0);
  ok('مجموع المراحل = إجمالي بنود الخطة', sumPhases === plan.n, { sumPhases, n: plan.n });
  ok('إجمالي البنود = ٣', plan.n === 3, plan.n);

  // ٢) «مقفول بدليل» = ٢ (أ و ج) — والحزمة المكرّرة (PACK-A في مرحلتين) مش بتزوّد العدد
  ok('المقفول بدليل = ٢ مش ٣', plan.proof_done === 2, plan.proof_done);

  // ٣) كل بند في مرحلة واحدة بالظبط — من القاعدة مباشرة
  const rows = D.db.prepare('SELECT id, phase FROM dev_plan WHERE plan_id=?').all(planId);
  const seen = new Set(rows.map((r) => r.id));
  ok('كل بند له صف واحد', seen.size === rows.length && rows.length === 3, { rows: rows.length, distinct: seen.size });
  const byPhase = {};
  for (const r of rows) byPhase[r.phase] = (byPhase[r.phase] || 0) + 1;
  const phasesFromDb = Object.values(byPhase).reduce((s, x) => s + x, 0);
  ok('توزيع القاعدة = إجمالي البنود', phasesFromDb === plan.n, { phasesFromDb, n: plan.n });

  // ٤) الحزمة المكرّرة عبر مرحلتين موجودة فعلًا (ده سبب الفرق القديم) والعدّاد مش متأثر
  const dupRefs = D.db.prepare('SELECT ref, COUNT(DISTINCT phase) AS ph, COUNT(*) AS n FROM dev_plan WHERE plan_id=? AND ref IS NOT NULL GROUP BY ref HAVING COUNT(DISTINCT phase) > 1').all(planId);
  ok('الحزمة المكرّرة عبر مرحلتين موجودة والعدّاد ثابت', dupRefs.length === 1 && dupRefs[0].ph === 2 && plan.n === 3, dupRefs);
}

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
