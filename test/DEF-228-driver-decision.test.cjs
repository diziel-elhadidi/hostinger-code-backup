'use strict';
// ============================================================================
// test/DEF-228-driver-decision.test.cjs — DEF-228 (UJ-DISP-13-8)
//   البند: سوء سلوك/مخالفة من السواق → بلاغ + تقييم + «قرار استمرار أو استبدال السواق».
//   الأربعة التانيين متحققين (بلاغ بنوع · تقييم رحلة · تقييم سالب بيعمل نزاع تلقائي · متوسط التقييم).
//   الفحص هنا للخامس: القرار مربوط بالسجل، بسبب مكتوب، وللإدارة بس، وبيتسجل في التدقيق.
//   node test/DEF-228-driver-decision.test.cjs
// ============================================================================
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('def-228-drvdec');
const H = harness();
const s = seed(D);
const IS = require('../incidentscen');

(async () => {
  IS.ensure();
  D.db.prepare("INSERT INTO incidents (code,date,type,title,operation,status,created_at) VALUES (?,?,?,?,?,?,?)")
    .run('INC-D228', '2026-12-31', 'شكوى عميل', 'سوء سلوك من السواق', String(s.op), 'مفتوح', D.now());

  const mgr = { username: 'ops_mgr', role: 'ops_mgr', name: 'مسؤول تشغيل' };
  const ops = { username: 'ops1', role: 'sales', name: 'مبيعات' };

  let r = null, e1 = null;
  try { r = IS.driverDecision('INC-D228', { decision: 'يكمل', reason: 'السواق اعتذر والعميل قبل' }, mgr); } catch (e) { e1 = e.message; }
  H.ok('DEF-228: القرار بيتسجل بسبب مكتوب', !!r && r.ok === true && r.decision === 'يكمل', e1 || JSON.stringify(r));

  const row = D.db.prepare('SELECT drv_decision, drv_decision_reason, drv_decision_by FROM incidents WHERE code=?').get('INC-D228');
  H.ok('DEF-228: القرار مربوط بالسجل نفسه', !!row && row.drv_decision === 'يكمل' && !!row.drv_decision_reason, JSON.stringify(row || null));
  H.ok('DEF-228: القرار متسجل في التدقيق', !!D.db.prepare("SELECT 1 FROM audit WHERE action='incident_driver_decision' AND code='INC-D228'").get());

  let e2 = null; try { IS.driverDecision('INC-D228', { decision: 'يتستبدل', reason: 'السواق كرر المخالفة' }, ops); } catch (e) { e2 = e.message; }
  H.ok('DEF-228: غير الإدارة مايقررش', !!e2 && /إدارة|للإدارة/.test(String(e2)), String(e2));

  let e3 = null; try { IS.driverDecision('INC-D228', { decision: 'يكمل', reason: 'لا' }, mgr); } catch (e) { e3 = e.message; }
  H.ok('DEF-228: سبب قصير بيترفض', !!e3 && /سبب/.test(String(e3)), String(e3));

  let e4 = null; try { IS.driverDecision('INC-D228', { decision: 'يمشي', reason: 'سبب واضح هنا' }, mgr); } catch (e) { e4 = e.message; }
  H.ok('DEF-228: قرار غير معروف بيترفض', !!e4 && /يكمل|يتستبدل/.test(String(e4)), String(e4));

  const r2 = IS.driverDecision('INC-D228', { decision: 'يتستبدل', reason: 'السواق كرر المخالفة أمام العميل' }, mgr);
  H.ok('DEF-228: القرار بيتحدّث على نفس السجل (مش سجل جديد)', r2.decision === 'يتستبدل' && D.db.prepare("SELECT COUNT(*) n FROM incidents WHERE code='INC-D228'").get().n === 1);
  H.done();
})();
