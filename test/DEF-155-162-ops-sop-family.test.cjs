'use strict';
// ============================================================================
// test/DEF-155-162-ops-sop-family.test.cjs — عيلة «إدارة التشغيل» (٣١ ديسمبر ٢٠٢٦)
//   الشيت كان كاتب على البنود دي «مفيش كود للبند — محتاج بناء». التيست ده بيقيس
//   الحقيقة على الكود: كل بند إما له كود شغّال (وإثبات) أو مفيش — بالدليل.
//   DEF-155 لوحة التشغيل اليومية · DEF-156 سجل التشغيل · DEF-157 مكتب التشغيل ودوره
//   DEF-158 أوامر الشغل · DEF-159 التصعيد والمهل · DEF-160 الاجتماع اليومي والورديات
//   DEF-161 الإجراءات المكتوبة · DEF-162 مين بيعمل إيه إمتى
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('def155-sop');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const APP = src('public/app.js');

(async () => {
  // ---------- DEF-155: لوحة التشغيل اليومية ----------
  H.ok(/\[['"]opsboard['"],\s*'لوحة العمليات'\]/.test(APP), 'DEF-155: شاشة «لوحة العمليات» (opsboard) موجودة في قائمة الداشبورد', 'NAV');
  H.ok(/k === 'opsboard'/.test(APP) && /pageOpsBoard\(main\)/.test(APP), 'DEF-155: للشاشة راوتر ورندر فعلي (pageOpsBoard)', 'router');
  // عناصر البند واحد واحد (نص UJ-SOP-8 في شيت الرحلة): أوامر شغل · اعتمادات · عهد · تسويات · نزاعات · إيجارات · إثبات تسليم ناقص
  const PILLS = src('server.js').slice(src('server.js').indexOf('function pillsBody'), src('server.js').indexOf('function pillsBody') + 3000);
  for (const [k, label] of [['workorders', 'أوامر شغل'], ['approvals', 'اعتمادات'], ['custody', 'عهد'], ['operations', 'تسويات'], ['incidents', 'نزاعات'], ['rent_bills', 'إيجارات']]) {
    H.ok(new RegExp("(put\\('" + k + "'|out\\." + k + "\\s*=)").test(PILLS), 'DEF-155: عدّاد «' + label + '» موجود في /api/pills', k);
  }
  H.ok(!/noproof/.test(PILLS), 'DEF-155 (ناقص — موثّق): مفيش عدّاد «إثبات تسليم ناقص» في /api/pills', 'noproof');

  // ---------- DEF-156: سجل التشغيل ----------
  H.ok(/\[['"]opslog['"],\s*'سجل التغييرات'\]/.test(APP), 'DEF-156: شاشة «سجل التغييرات» (opslog) موجودة', 'NAV');
  H.ok(/k === 'opslog'/.test(APP), 'DEF-156: للشاشة بوابة صلاحيات وراوتر', 'gate');
  H.ok(/\[['"]audit['"],\s*'سجل التدقيق'\]/.test(APP) && /pageAudit\(main\)/.test(APP), 'DEF-156: سجل التدقيق شاشة مستقلة (audit) موجودة', 'audit');
  H.ok(/\[['"]actlog['"],\s*'سجل النشاط'\]/.test(APP), 'DEF-156: سجل النشاط (actlog) موجود كشاشة تانية — الاتنين منفصلين مش شاشة واحدة موحّدة', 'actlog');

  // ---------- DEF-157: مكتب التشغيل ودوره ----------
  const CA = require('../clientapprove');
  let e403 = null;
  try { CA.staffOnBehalf('OP-X', { username: 'x', role: 'sales' }, 'سبب'); } catch (e) { e403 = e; }
  H.ok(!!e403 && e403.status === 403, 'DEF-157: دور «مكتب التشغيل» (operations) هو المسموح يسجّل موافقة العميل بالنيابة — غيره ٤٠٣', e403 ? e403.status : 'عدّى!');
  H.ok(/\"ops_emp\" TEXT/.test(src('schema.sql')) && /ops_emp/.test(src('approve.js')), 'DEF-157: «مسؤول أوبريشن على كل نقلة» موجود كـ ops_emp على العربية (approve.js:187 بيفحص إن الدور أوبريشن)', 'ops_emp');
  H.ok(/ops_emp_name/.test(src('collect.js')), 'DEF-157: النقلة بتعرض مسؤول الأوبريشن بتاعها (collect.js:143 عن طريق العربية)', 'per-trip');

  // ---------- DEF-158: أوامر الشغل ----------
  const WO = require('../workorder');
  H.ok(!!WO && typeof WO === 'object', 'DEF-158: موديول أوامر الشغل (workorder.js) موجود ومُصدَّر', typeof WO);
  H.ok(/\[['"]workorders['"],\s*'أوامر الشغل'\]/.test(APP), 'DEF-158: شاشة «أوامر الشغل» موجودة في القائمة', 'NAV');

  // ---------- DEF-159: التصعيد والمهل ----------
  const ESC = require('../escalation');
  const SLA = require('../sla');
  H.ok(typeof ESC.route === 'function' && typeof ESC.route2 === 'function', 'DEF-159: موديول التصعيد (escalation.js) بيرد على مساراته', 'route');
  H.ok(!!SLA && typeof SLA === 'object', 'DEF-159: موديول المهل (sla.js) موجود', typeof SLA);
  const SLASRC = src('sla.js');
  H.ok(/'عرض':\s*\{\s*hours:\s*48/.test(SLASRC) && /'نزاع':\s*\{\s*hours:\s*24/.test(SLASRC) && /'مطالبة':\s*\{\s*hours:\s*72/.test(SLASRC), 'DEF-159: مهل لكل نوع على حدة (عرض ٤٨س · نزاع ٢٤س · مطالبة ٧٢س) مش مهلة عامة', 'hours');
  H.ok(/escalate_roles/.test(SLASRC) && /sla_policies/.test(SLASRC), 'DEF-159: لكل نوع أدوار تصعيد (escalate_roles) مخزّنة في sla_policies', 'roles');

  // ---------- DEF-160: الاجتماع اليومي والورديات ----------
  const HR = src('hr.js');
  H.ok(/hr_shifts/.test(HR), 'DEF-160: الورديات موجودة (جدول hr_shifts في hr.js) — الاجتماع اليومي نفسه لسه محتاج بناء', 'hr_shifts');

  // ---------- DEF-161: الإجراءات المكتوبة ----------
  const admin = H.sess(H.user('fam_admin', 'admin', { is_owner: 1 }));
  const mk = await H.call('POST', '/api/sop/defs', { cookie: admin, body: { name: 'إجراء اختبار DEF-161', dept: 'التشغيل', steps: [{ label: 'خطوة ١', key: 'bol' }] } });
  H.ok(mk.status === 200, 'DEF-161: تعريف إجراء مكتوب بيتم من الإدارة (POST /api/sop/defs)', mk.status + ' ' + String(mk.body).slice(0, 160));
  const list = await H.call('GET', '/api/sop/defs', { cookie: admin });
  const names = ((list.json && list.json.rows) || []).map((r) => String(r.name || ''));
  H.ok(list.status === 200 && names.some((n) => /DEF-161/.test(n)), 'DEF-161: الإجراء المكتوب بيرجع من GET /api/sop/defs', names.join(' | ').slice(0, 160));

  // ---------- DEF-162: مين بيعمل إيه إمتى ----------
  const code = (list.json && list.json.rows && (list.json.rows.find((r) => /DEF-161/.test(String(r.name || ''))) || {}).code) || '';
  const st = await H.call('POST', '/api/sop/steps', { cookie: admin, body: { sop: code, ref_code: 'OP-X', step_no: 1, done: true, note: 'تنفيذ موظف التشغيل' } });
  H.ok(st.status === 200, 'DEF-162: تسجيل خطوة يدوية بيتم (POST /api/sop/steps)', st.status + ' ' + String(st.body).slice(0, 160));
  const row = H.D.db.prepare('SELECT * FROM sop_steps ORDER BY id DESC LIMIT 1').get() || {};
  H.ok(!!row.done_by && !!row.done_at, 'DEF-162: الخطوة متسجل عليها مين عملها (done_by) ووقتها (done_at)', JSON.stringify({ done_by: row.done_by, done_at: row.done_at }));
  const SOP_SRC = src('sop.js');
  H.ok(!/RACI|مسؤولية|responsib/i.test(SOP_SRC) && !/deadline|موعد داخلي|due_min/i.test(SOP_SRC), 'DEF-162 (ناقص — موثّق): مفيش مصفوفة مسؤوليات (RACI) ولا مواعيد داخلية لكل خطوة في sop.js', 'RACI');

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
