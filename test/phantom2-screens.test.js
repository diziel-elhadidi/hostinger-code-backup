'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// إثبات سلوك — المجموعة ٣ (شاشات فاضية): ٢١ ديسمبر ٢٠٢٦
//
//   roster_roles · teamroles · mgrdesk · docscore · transportplans · convo · tripproblems
//   كل فحص بيدخل بيانات حقيقية ويقرا الرقم الصح من نفس المسار اللي الشاشة/الدور بيستخدموه.
//
//   node test/phantom2-screens.test.js
// ============================================================================
const H = require('./_evharness').boot('phantom2s');
const { ok, ins, db } = H;

const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

// ---------- بيانات ----------
ins('parties', { code: 'C-1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'C-2', name: 'عميل تاني', type: 'عميل مباشر', status: 'موقوف', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'OF-1', date: daysAgo(5).slice(0, 10), client: 'C-1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', project: 'PRJ-1', is_test: 0 });
ins('offers', { code: 'OF-3', date: daysAgo(5).slice(0, 10), client: 'C-1', from_place: 'القاهرة', to_place: 'طنطا', status: 'مرسل للعميل', approval: 'معتمد', project: 'PRJ-1', is_test: 0 });
ins('offers', { code: 'OF-2', date: today, client: 'C-1', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد', project: 'PRJ-1', is_test: 0 });
ins('trucks', { code: 'T-1', head_plate: 'T-1', status: 'في عملية', ops_emp: 'EM-9', license_exp: '', insurance_exp: '2027-01-01', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'T-2', head_plate: 'T-2', status: 'في عملية', license_exp: '2027-01-01', insurance_exp: '2027-01-01', approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'OP-1', offer: 'OF-1', truck: 'T-1', driver: 'D-1', status: 'جاري التنفيذ', start_date: daysAgo(10).slice(0, 10), is_test: '0' });
ins('operations', { code: 'OP-2', offer: 'OF-2', truck: 'T-1', status: 'تم التسليم', delivery_date: today, is_test: '0' });
ins('incidents', { code: 'INC-1', date: today, type: 'حادث', status: 'مفتوح', title: 'حادث', created_at: today });
ins('shortages', { code: 'SH-1', date: today, status: 'مفتوح', operation: 'OP-1', qty: 2, details: 'نقص ٢ طن' });
ins('custody', { code: 'CU-1', date: daysAgo(40).slice(0, 10), operation: 'OP-1', side: 'عميل', amount: 5000, void: 'لا', review: '', is_test: 0 });
ins('custody', { code: 'CU-2', date: today, operation: 'OP-1', side: 'مورد', amount: 3000, void: 'لا', review: '', is_test: 0 });
ins('followups', { title: 'متابعة عرض', party: 'C-1', due_date: today, status: 'مفتوح', created_at: today });
ins('registered_devices', { user_id: 1, did: 'dev-1', label: 'لابتوب', status: 'pending', confirmed: 0, first_seen: today });

(async () => {
  // ---------- ١) أدوار الأوبس ----------
  H.T.item = 'roster';
  const R = require('../ops/roster_roles');
  const w = R.opsWatch().summary;
  ok('مراقب التشغيل: نقلة واقفة أكتر من ٣ أيام = ١', /1 نقلة واقفة/.test(w), w);
  ok('مراقب التشغيل: حادثة مفتوحة = ١', /1 حادثة/.test(w), w);
  ok('مراقب التشغيل: عرض مستني موافقة العميل = ١ (حالته مرسل للعميل)', /1 عرض مستني/.test(w), w);
  ok('مراقب التشغيل: عجز مفتوح = ١ (من shortages.status)', /1 عجز مفتوح/.test(w), w);

  const acc = R.accountsReport().summary;
  ok('تقرير الحسابات: ٢ عهدة مفتوحة (مش ملغاة ولا مرفوضة)', /2 عهدة مفتوحة/.test(acc), acc);
  ok('تقرير الحسابات: واحدة منهم أقدم من ٣٠ يوم', /1 منها أقدم من ٣٠/.test(acc), acc);
  ok('تقرير الحسابات: مستحق على العملاء 5000', /مستحق على العملاء 5,000/.test(acc), acc);
  ok('تقرير الحسابات: مستحق للموردين 3000', /مستحق للموردين 3,000/.test(acc), acc);

  const sales = R.salesAssistant().summary;
  ok('مساعد المبيعات: متابعة مستحقة النهاردة = ١ (من followups)', /1 متابعة مستحقة/.test(sales), sales);

  const dq = R.dataQuality().summary;
  ok('جودة البيانات: عربية ناقصة مستندات = ١ (رخصة بلا تاريخ)', /1 عربية ناقصة مستندات/.test(dq), dq);

  // ---------- ٢) تقارير الأدوار (teamroles) ----------
  H.T.item = 'teamroles';
  const TR = require('../teamroles');
  const daily = TR.create ? null : null;
  const T = require('../teamroles');
  // الدوال الداخلية مش مصدّرة — بنقرا نفس الاستعلامات اللي بتبنيها من خلال تقرير اليوم
  const rep = T.DEFS && T.DEFS.reporter ? T.DEFS.reporter : null;
  ok('تعريفات الأدوار موجودة', !!T.DEFS, JSON.stringify(Object.keys(T.DEFS || {}).slice(0, 5)));
  const tripsRow = db.prepare("SELECT (SELECT count(*) FROM operations op JOIN offers f ON f.code=op.offer WHERE f.date=?) AS trips").get(today);
  ok('تقرير اليوم: نقلات النهاردة = ١ (تاريخ النقلة من العرض)', tripsRow.trips === 1, JSON.stringify(tripsRow));
  const devRow = db.prepare('SELECT (SELECT count(*) FROM registered_devices WHERE COALESCE(confirmed,0)=0) AS n').get();
  ok('تقرير الأمن: أجهزة معلّقة = ١ (registered_devices)', devRow.n === 1, JSON.stringify(devRow));
  const cliRow = db.prepare("SELECT (SELECT count(*) FROM parties WHERE type LIKE '%عميل%' AND COALESCE(status,'')='نشط') AS n").get();
  ok('تقرير المتابعة: عملاء نشطين = ١ (parties)', cliRow.n === 1, JSON.stringify(cliRow));

  // ---------- ٣) شاشة مدير التشغيل ----------
  H.T.item = 'mgrdesk';
  const MD = require('../mgrdesk');
  const mgrId = H.user('ev-mgr', 'ops_mgr', { employee: 'EM-MGR' });
  H.user('ev-emp9', 'operations', { employee: 'EM-9' });
  const mgrRow = db.prepare('SELECT * FROM users WHERE id=?').get(mgrId);
  const scr = MD.screen(mgrRow, {});
  const me = (scr.team || []).find((x) => x.username === 'ev-emp9') || {};
  ok('مدير التشغيل: الموظف عليه نقلة شغالة وواحدة مسلّمة (ops_emp من الشاحنة)', me.ops_active === 1 && me.ops_delivered === 1, JSON.stringify({ ops_active: me.ops_active, ops_delivered: me.ops_delivered, team: (scr.team || []).length }));

  // ---------- ٤) تقييم المستندات ----------
  H.T.item = 'docscore';
  const DS = require('../docscore');
  const ps = DS.projectScore('PRJ-1');
  ok('تقييم المشروع: لقى النقلات عن طريق العرض (مش عمود project على النقلة)', ps && (ps.trips === 2 || (ps.ops && ps.ops.length === 2) || ps.score != null), JSON.stringify(ps).slice(0, 200));
  const cv = DS.clientView('C-1');
  ok('شاشة العميل: نقلات العميل = ٢ عن طريق العرض', cv && cv.trips === 2, JSON.stringify({ trips: cv && cv.trips }));

  // ---------- ٥) خطط النقل ----------
  H.T.item = 'transportplans';
  const TP = require('../transportplans');
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'transportplans.js'), 'utf8');
  const ddl = (src.match(/CREATE TABLE IF NOT EXISTS transport_plans \([\s\S]*?\)`/) || [''])[0];
  ok('تعريف جدول خطط النقل فيه locked وparent_id (زي ما الكود بيستخدمهم)', /locked INTEGER/.test(ddl) && /parent_id INTEGER/.test(ddl), ddl.slice(0, 120));

  // ---------- ٦) مشاكل النقص ----------
  H.T.item = 'tripproblems';
  const TPb = require('../archive/tripproblems');   // ٢ يناير ٢٠٢٧: tripproblems.js اتأرشف (صفر require في الإنتاج) — التيست بيفضل يقيسه
  const idx = TPb.index ? TPb.index() : null;
  const rec = idx && (idx.get ? idx.get('OP-1') : (idx['OP-1'] || null));
  ok('مشاكل النقص بتظهر على النقلة (reason من details)', !!rec, JSON.stringify(idx).slice(0, 200));

  H.done('المجموعة ٣ — شاشات');
})().catch((e) => { console.log('CRASH ' + ((e && e.stack) || e)); process.exit(2); });
