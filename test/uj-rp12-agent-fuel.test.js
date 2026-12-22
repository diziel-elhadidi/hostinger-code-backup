'use strict';
// ============================================================================
// test/uj-rp12-agent-fuel.test.js — بند UJ-RP-12: «تقرير الوكيل والوقود».
//
// قبل الإصلاح: مفيش تقرير ولا راوت بيجمع الوكيل مع الوقود (كل واحد في شاشة).
// بعد الإصلاح: GET /api/kpi/agent-fuel + تبويب «الوكيل والوقود» في شاشة المؤشرات
// + بطاقة في شاشة التقارير بتفتح التبويب ده.
//
// البيانات والحساب بالإيد:
//   وكيل A1 بنسبة ٥٪ · عربية T-AGENT بيديرها (ربط نشط) وموردها SUP-1 · عربية T-FREE بلا وكيل
//   نقلتين منفّذتين للمورد SUP-1 بقيمة ١٠٠٠٠ لكل واحدة في الشهر ده → ٢٠٠٠٠ × ٥٪ = عمولة ١٠٠٠
//   وقود: T-AGENT تعبئتين (١٠٠ لتر / ١٥٠٠ ج + ٥٠ لتر / ٧٥٠ ج) وT-FREE تعبئة (٢٠٠ لتر / ٣٠٠٠ ج)
//   → وقود الوكيل ١٥٠ لتر · ٢٢٥٠ ج · تعبئتين · وقود لكل نقلة ١١٢٥ ج
//   → وقود بلا وكيل ٣٠٠٠ ج · إجمالي الشهر ٥٢٥٠ ج
//
//   node test/uj-rp12-agent-fuel.test.js
// ============================================================================
const H = require('./_evharness').boot('ujrp12');
const { ins, db, D } = H;
let pass = 0, fail = 0;
const ok = (cond, label, x) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const admin = H.user('adm12', 'admin');
const opsU = H.user('ops12', 'operations');
const prt = H.user('prt12', 'portal');
const ckA = H.sess(admin), ckO = H.sess(opsU), ckP = H.sess(prt);

const MONTH = new Date().toISOString().slice(0, 7);
const D1 = MONTH + '-05', D2 = MONTH + '-11';

ins('agents', { code: 'AG-12', name: 'وكيل التجربة', phone: '01000012001', status: 'نشط', trip_pct: 5, reg_fee: 0, join_date: '2026-01-01' });
const sup = ins('parties', { code: 'SUP-12', name: 'مورد التجربة', type: 'مورد', phone: '01000012002', status: 'نشط', approval: 'معتمد' });
ins('trucks', { code: 'T-AGENT', head_plate: 'AG-1234', type: 'تريلا', status: 'متاحة', supplier: 'SUP-12', approval: 'معتمد' });
ins('trucks', { code: 'T-FREE', head_plate: 'FR-9999', type: 'تريلا', status: 'متاحة', approval: 'معتمد' });
ins('truck_agent_links', { truck: 'T-AGENT', agent_party: 'AG-12', status: 'نشط', created_at: '2026-12-01' });
ins('operations', { code: 'OP-12-A', status: 'تم التسليم', supplier: 'SUP-12', truck: 'T-AGENT', delivery_date: D1, start_date: D1, s_cur: 'EGP', s_rate: 1000, qty: 10, s_qty: 10, qty_plan: 10 });
ins('operations', { code: 'OP-12-B', status: 'تم التسليم', supplier: 'SUP-12', truck: 'T-AGENT', delivery_date: D2, start_date: D2, s_cur: 'EGP', s_rate: 1000, qty: 10, s_qty: 10, qty_plan: 10 });

// إثبات التسليم (POD) مرفوع على النقلتين — قاعدة العمولة في غرفة الوكلاء (p54h37)
ins('attachments', { entity: 'operations', ref_code: 'OP-12-A', kind: 'إثبات تسليم (POD)', name: 'pod-a.pdf', mime: 'application/pdf', size: 1000, stored: 'pod-a.pdf', created_at: D1, created_by: 'ops12' });
ins('attachments', { entity: 'operations', ref_code: 'OP-12-B', kind: 'إثبات تسليم (POD)', name: 'pod-b.pdf', mime: 'application/pdf', size: 1000, stored: 'pod-b.pdf', created_at: D2, created_by: 'ops12' });

require('../fuel').ensureTables();
const F = db.prepare('INSERT INTO fuel_fills(code,date,truck,liters,price,total,created_at) VALUES(?,?,?,?,?,?,?)');
F.run('FF-12-1', D1, 'T-AGENT', 100, 15, 1500, D1);
F.run('FF-12-2', D2, 'T-AGENT', 50, 15, 750, D2);
F.run('FF-12-3', D2, 'T-FREE', 200, 15, 3000, D2);

(async () => {
  const r = await H.call('GET', '/api/kpi/agent-fuel?month=' + MONTH, { cookie: ckA });
  ok(r.status === 200, 'المسار بيرد 200', r.status + ' ' + (r.body || '').slice(0, 200));
  const j = r.json || {};
  const row = (j.rows || []).find((x) => x.agent === 'AG-12') || {};
  const t = j.totals || {};

  ok(!!row.agent, 'الوكيل ظاهر في التقرير', (j.rows || []).map((x) => x.agent));
  ok(row.trucks === 1, 'الوكيل بيدير عربية واحدة (من جدول الربط)', row.trucks);
  ok(row.fuel_liters === 150, 'وقود الوكيل ١٥٠ لتر', row.fuel_liters);
  ok(row.fuel_egp === 2250, 'وقود الوكيل ٢٢٥٠ جنيه', row.fuel_egp);
  ok(row.fuel_fills === 2, 'تعبئتين على عربيات الوكيل', row.fuel_fills);
  ok(row.month_trips === 2, 'نقلات الشهر للوكيل ٢', row.month_trips);
  ok(row.month_commission === 1000, 'عمولة الشهر ١٠٠٠ جنيه (٢٠٠٠٠ × ٥٪)', row.month_commission);
  ok(row.fuel_per_trip === 1125, 'وقود لكل نقلة ١١٢٥ جنيه', row.fuel_per_trip);
  ok(t.fuel_egp === 2250, 'إجمالي وقود الوكلاء ٢٢٥٠', t.fuel_egp);
  ok(t.no_agent_egp === 3000, 'وقود على عربية بلا وكيل ٣٠٠٠ منفصل', t.no_agent_egp);
  ok(t.all_egp === 5250, 'إجمالي وقود الشهر ٥٢٥٠', t.all_egp);
  ok(t.all_liters === 350, 'إجمالي لترات الشهر ٣٥٠', t.all_liters);

  // صف «بدون وكيل» ظاهر في الجدول عشان الإجمالي يطابق كشف الوقود
  const orphan = (j.rows || []).find((x) => x.no_agent) || {};
  ok(!!orphan.name, 'صف «بدون وكيل» موجود في الجدول', (j.rows || []).map((x) => x.name));
  ok(orphan.fuel_egp === 3000 && orphan.fuel_liters === 200, 'صف «بدون وكيل»: ٣٠٠٠ جنيه / ٢٠٠ لتر', orphan);
  const sumEgp = (j.rows || []).reduce((t, x) => t + (x.fuel_egp || 0), 0);
  ok(Math.round(sumEgp) === t.all_egp, 'مجموع الجنيه في الجدول = إجمالي كشف الوقود (' + t.all_egp + ')', sumEgp);

  const r2 = await H.call('GET', '/api/kpi/agent-fuel?month=' + MONTH, { cookie: ckO });
  ok(r2.status === 200, 'دور العمليات يقدر يقرا التقرير', r2.status);
  const salesU = H.user('sls12', 'sales'); const ckS = H.sess(salesU);
  const rs = await H.call('GET', '/api/kpi/agent-fuel?month=' + MONTH, { cookie: ckS });
  ok(rs.status === 403, 'دور المبيعات ممنوع من تقرير الوكيل والوقود (403)', rs.status);
  const r3 = await H.call('GET', '/api/kpi/agent-fuel?month=' + MONTH, { cookie: ckP });
  ok(r3.status === 403, 'حساب بوابة العميل ممنوع', r3.status);

  const fs = require('node:fs'), path = require('node:path');
  const view = fs.readFileSync(path.join(__dirname, '..', 'public', 'kpiview.js'), 'utf8');
  const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/kpi\/agent-fuel/.test(view), 'الشاشة بتنادي /api/kpi/agent-fuel');
  ok(view.includes('الوكيل والوقود'), 'تبويب «الوكيل والوقود» موجود');
  ok(/'agentfuel'/.test(ui) && ui.includes('الوكيل والوقود'), 'بطاقة التقرير موجودة في شاشة التقارير');
  ok(/__kpiTab/.test(ui) && /__kpiTab/.test(view), 'البطاقة بتفتح التبويب نفسه');

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-RP-12: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
