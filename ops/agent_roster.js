'use strict';
// ============================================================================
// ops/agent_roster.js — روستر وكلاء الأقسام وخطوط العمل (أمر محمد 2026-12-21 عبر Main)
//
// البنية اللي محمد حددها: **وكيل لكل قسم ← تنفيذي البلوك ← محمد**. مفيش طبقة مسؤول
// في النص، باستثناء واحد: بلوك التشغيل فيه مسؤول واحد لأنه أكبر بلوك.
//   ٥ بلاكات: التشغيل · التطوير · المبيعات والتسويق · المالية · الشؤون
//   ١٨ قسم ليهم شغل حقيقي في الكود (كل قسم وكيل واحد) + ١٢ خط عمل موزّعين على البلاكات.
//
// القواعد اللي مش قابلة للتفاوض (نفس روح opsagents.js، مفيش آلية تانية):
//   ١) كل وكيل له **مفتاح إيقاف** من الإعدادات (agent_<key>_on) — ومقفول افتراضيًا.
//   ٢) كل وكيل له **سقف يومي وسقف شهري** — بيتحسب في putSuggestion نفسه.
//   ٣) صلاحيات الوكيل من **نظام الصلاحيات الموجود** (meta.entities[].read + دور من meta.ROLES)
//      — بيتحقق منها وقت التسجيل، ولو الدور مش مقروء له الكيان، التسجيل بيرمي.
//   ٤) كل وكيل له **مهمة واحدة على راوت موجود فعلًا** — الراوت متسجل في تعريف الوكيل،
//      والاستعلام بيقرا نفس الجدول اللي الراوت بيقراه. مفيش وكيل بلا مهمة.
//   ٥) مفيش وكيل بيوافق على شغله (review بيرفض لو المراجع = المؤلف)، ومفيش وكيل بيصرف:
//      اقتراح الفلوس بيتوقف عند المالك بعد مراجعة المسؤول/التنفيذي.
//   ٦) الوكيل بيقرا ويسجل اقتراح بس. مفيش إرسال لحد بره، مفيش تعديل صلاحية، مفيش حذف.
//   ٧) ٦ مدققين (عام + واحد لكل بلوك): مراجعة الإثبات بس، قراءة بس، وتقريرهم لمحمد مباشرة.
//
// وكيل ملهوش جدول/راوت حقيقي = «واقف» وبيتسجل في STOPPED ومش بيتعمل — التفاصيل تحت.
// ============================================================================
const D = require('../db');
const M = require('../meta');
const OA = require('../opsagents');

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();
const today = () => iso(Date.now()).slice(0, 10);
const plusDays = (k) => iso(Date.now() + k * DAY).slice(0, 10);
const minusDays = (k) => iso(Date.now() - k * DAY);
const money = (v) => Math.round((+v || 0) * 100) / 100;
const n = (v) => Math.round(+v || 0).toLocaleString('en-US');

// كل استعلام بيتغلف: قاعدة جديدة/جدول لسه مااتعملش = صفر صف، مش استثناء بيكسر الدورة.
const rowsOf = (sql, ...a) => { try { return D.db.prepare(sql).all(...a); } catch (e) { return []; } };
const oneOf = (sql, ...a) => { try { return D.db.prepare(sql).get(...a) || null; } catch (e) { return null; } };
// جداول بتتعمل مع أول تحميل لوحدتها (loadboard · maintorders · socialauto ...). لو مش موجودة
// في القاعدة الحالية، المهمة بترجع صفر بهدوء بدل ما تسجّل "جدول ناقص" كل ١٠ دقايق.
const _tabs = () => { try { return new Set(D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name)); } catch (e) { return new Set(); } };
const hasTable = (t) => _tabs().has(t);

// اقتراح واحد بيخرج من الوكيل. الـdedupe يومي زي الستة الموجودين بالحرف.
function propose(def, s) {
  return OA.putSuggestion(Object.assign({
    agent: def.key, dedupe: def.key + '|' + (s.ref_entity || '') + '|' + (s.ref_code || '') + '|' + (s.kind || '') + '|' + today()
  }, s));
}

// ---------------------------------------------------------------- التشغيل
// العمليات: نقلة لسه من غير عربية وميعادها جه أو بكره — دي أول حاجة بتوقف الشغل.
function taskDispatch(def) {
  // TEST-FILTER: الفلتر مكتوب صريح is_test=0 جوه الاستعلام — مفيش قايمة ولا عدّاد بدون فلتر
  const rows = rowsOf("SELECT o.code, o.status, o.start_date, o.tons, f.from_place, f.to_place FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE CAST(COALESCE(o.is_test,0) AS REAL)=0 AND (o.truck IS NULL OR TRIM(o.truck)='') AND o.start_date IS NOT NULL AND o.start_date<=? AND COALESCE(o.status,'') NOT IN ('تم التسليم','مقفلة مالياً','ملغاة','ملغية') LIMIT 50", plusDays(1));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'dispatch', ref_entity: 'operations', ref_code: r.code, score: 2,
      title: 'نقلة بلا عربية — ' + (r.from_place || '') + ' ← ' + (r.to_place || '') + ' (' + r.code + ')',
      reason: 'ميعاد التحميل ' + r.start_date + ' ومفيش عربية مسندة · الحمولة ' + n(r.tons) + ' طن',
      payload: { code: r.code, start_date: r.start_date, tons: r.tons, from_place: r.from_place || '', to_place: r.to_place || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// النقل: حمل منشور على لوحة الأحمال ومحدش طلبه — السوق مش شايفه.
function taskLoads(def) {
  if (!hasTable('load_posts')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT code, from_place, to_place, tons, price, published_at, created_at FROM load_posts WHERE CAST(COALESCE(is_test,0) AS REAL)=0 AND COALESCE(claims_count,0)=0 AND COALESCE(status,'') NOT IN ('مغلق','مقفول','ملغي','مسحوب') AND COALESCE(published_at,created_at)<=? LIMIT 50", minusDays(1));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'load_idle', ref_entity: 'load_posts', ref_code: r.code, score: 2,
      title: 'حمل منشور بلا طلبات — ' + (r.from_place || '') + ' ← ' + (r.to_place || ''),
      reason: 'منشور من أكتر من ٢٤ ساعة ومفيش ولا طلب من مالك · السعر ' + n(r.price) + ' ج · ' + n(r.tons) + ' طن',
      payload: { code: r.code, price: money(r.price), tons: r.tons } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// الأسطول: مستندات عربية بتنتهي في ٣٠ يوم — بعدها العربية بتقف في الكمين.
function taskTruckDocs(def) {
  // TEST-FILTER: الفلتر مكتوب صريح is_test=0 جوه الاستعلام — مفيش قايمة ولا عدّاد بدون فلتر
  const rows = rowsOf("SELECT code, head_plate, license_exp, insurance_exp FROM trucks WHERE CAST(COALESCE(is_test,0) AS REAL)=0 AND COALESCE(is_archived,0)=0 AND ((COALESCE(license_exp,'')<>'' AND license_exp<=?) OR (COALESCE(insurance_exp,'')<>'' AND insurance_exp<=?)) LIMIT 80", plusDays(30), plusDays(30));
  let made = 0;
  for (const r of rows) {
    const bits = [];
    if (r.license_exp && r.license_exp <= plusDays(30)) bits.push('رخصة ' + r.license_exp);
    if (r.insurance_exp && r.insurance_exp <= plusDays(30)) bits.push('تأمين ' + r.insurance_exp);
    if (propose(def, { kind: 'truck_docs', ref_entity: 'trucks', ref_code: r.code, score: 2,
      title: 'مستندات عربية بتنتهي — ' + (r.head_plate || r.code),
      reason: bits.join(' · '),
      payload: { code: r.code, license_exp: r.license_exp || '', insurance_exp: r.insurance_exp || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// السواقين: رخصة سواق بتنتهي في ٣٠ يوم.
function taskDriverLicences(def) {
  // TEST-FILTER: الفلتر مكتوب صريح is_test=0 جوه الاستعلام — مفيش قايمة ولا عدّاد بدون فلتر
  const rows = rowsOf("SELECT code, name, phone, license_exp FROM drivers WHERE CAST(COALESCE(is_test,0) AS REAL)=0 AND COALESCE(is_archived,0)=0 AND COALESCE(license_exp,'')<>'' AND license_exp<=? LIMIT 80", plusDays(30));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'driver_licence', ref_entity: 'drivers', ref_code: r.code, score: 2,
      title: 'رخصة سواق بتنتهي — ' + (r.name || r.code),
      reason: 'رخصة القيادة تنتهي ' + r.license_exp + (r.phone ? ' · ' + r.phone : ''),
      payload: { code: r.code, license_exp: r.license_exp, phone: r.phone || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// الصيانة: أمر صيانة مفتوح أكتر من ٣ أيام — العربية محجوزة على الفاضي.
function taskMaintOrders(def) {
  if (!hasTable('maint_orders')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT code, truck, kind, total_cost, status, opened_at FROM maint_orders WHERE COALESCE(status,'') NOT IN ('مقفول','مغلق','ملغي','ملغاة') AND COALESCE(opened_at,'')<>'' AND opened_at<=? LIMIT 50", minusDays(3));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'maint_stuck', ref_entity: 'maint_orders', ref_code: r.code, score: 2,
      title: 'أمر صيانة واقف — ' + (r.truck || '') + ' (' + r.code + ')',
      reason: 'مفتوح من ' + String(r.opened_at).slice(0, 10) + ' · ' + (r.kind || '') + ' · التكلفة ' + n(r.total_cost) + ' ج',
      payload: { code: r.code, truck: r.truck || '', total_cost: money(r.total_cost), opened_at: r.opened_at } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// ---------------------------------------------------------------- التطوير
// الكود: عطل مسجل مفتوح أكتر من ٧ أيام.
function taskDefects(def) {
  if (!hasTable('dev_defects')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT id, title, severity, status, screen, reported_at FROM dev_defects WHERE COALESCE(status,'') NOT IN ('مغلق','تم الحل','تم الحل ورُفع','مغلق بدون حل') AND COALESCE(reported_at,'')<>'' AND reported_at<=? LIMIT 50", minusDays(7));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'defect_open', ref_entity: 'dev_defects', ref_code: String(r.id), score: 2,
      title: 'عطل مفتوح ' + (r.severity || '') + ' — ' + (r.title || ''),
      reason: 'مفتوح من ' + String(r.reported_at).slice(0, 10) + (r.screen ? ' · شاشة ' + r.screen : '') + ' · حالته ' + (r.status || ''),
      payload: { id: r.id, title: r.title || '', screen: r.screen || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// IT: أصل warranty بيخلص في ٣٠ يوم.
function taskItAssets(def) {
  if (!hasTable('it_assets')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT id, name, kind, assigned_to, warranty_end FROM it_assets WHERE COALESCE(warranty_end,'')<>'' AND warranty_end<=? LIMIT 50", plusDays(30));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'asset_warranty', ref_entity: 'it_assets', ref_code: String(r.id), score: 1,
      title: 'ضمان أصل بيخلص — ' + (r.name || ''),
      reason: (r.kind || '') + ' · الضمان ينتهي ' + r.warranty_end + (r.assigned_to ? ' · مع ' + r.assigned_to : ''),
      payload: { id: r.id, warranty_end: r.warranty_end } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// الأمن: حساب شغال من غير تحقق بخطوتين — نفس رقم بطاقة /api/sec-status.
function taskTwoFa(def) {
  const rows = rowsOf("SELECT username, role FROM users WHERE COALESCE(active,1)=1 AND COALESCE(is_archived,0)=0 AND COALESCE(totp_enabled,0)=0 LIMIT 100");
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'no_2fa', ref_entity: 'users', ref_code: r.username, score: 1,
      title: 'حساب بلا تحقق بخطوتين — ' + r.username,
      reason: 'الدور ' + (M.ROLES[r.role] || r.role) + ' والحساب شغال من غير تطبيق تحقق',
      payload: { username: r.username, role: r.role } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// الاختبار: شاشة متسجلة ومفيش عليها ولا إثبات — يعني مااتاختبرتش.
function taskScreenProofs(def) {
  if (!hasTable('screens') || !hasTable('task_proofs')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT s.screen_no, s.screen_name FROM screens s WHERE NOT EXISTS (SELECT 1 FROM task_proofs p WHERE CAST(p.screen_no AS INTEGER)=s.screen_no) ORDER BY s.screen_no LIMIT 50");
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'no_proof', ref_entity: 'screens', ref_code: String(r.screen_no), score: 1,
      title: 'شاشة بلا إثبات — ' + (r.screen_name || '') + ' (' + r.screen_no + ')',
      reason: 'مفيش أي إثبات مسجل على الشاشة دي في task_proofs',
      payload: { screen_no: r.screen_no, screen_name: r.screen_name || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// ---------------------------------------------------------------- المبيعات والتسويق
// المبيعات: عميل محتمل لسه «جديدة» أكتر من يومين — حد لازم يكلمه.
function taskLeads(def) {
  const rows = rowsOf("SELECT code, name, phone, stage, created_at FROM leads WHERE COALESCE(is_archived,0)=0 AND COALESCE(stage,'')='جديدة' AND COALESCE(created_at,'')<>'' AND created_at<=? LIMIT 60", minusDays(2));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'lead_stale', ref_entity: 'leads', ref_code: r.code, score: 2,
      title: 'عميل محتمل بلا تواصل — ' + (r.name || r.code),
      reason: 'مسجل من ' + String(r.created_at).slice(0, 10) + ' ولسه على «جديدة»' + (r.phone ? ' · ' + r.phone : ''),
      payload: { code: r.code, phone: r.phone || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// التسويق: محتوى معاده عدى ومااتنشرش.
function taskContent(def) {
  if (!hasTable('content_items')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT id, title, channel, status, scheduled_at FROM content_items WHERE COALESCE(scheduled_at,'')<>'' AND scheduled_at<=? AND COALESCE(published_at,'')=''" + D.noTest('content_items') + " LIMIT 50", today());
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'content_late', ref_entity: 'content_items', ref_code: String(r.id), score: 1,
      title: 'محتوى معاده عدى — ' + (r.title || ''),
      reason: 'مجدول ' + r.scheduled_at + ' على ' + (r.channel || '') + ' ولسه ' + (r.status || 'مسودة'),
      payload: { id: r.id, channel: r.channel || '', scheduled_at: r.scheduled_at } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// السوشيال: بوست مستني الموافقة أكتر من يوم.
function taskSocialQueue(def) {
  if (!hasTable('social_posts')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT id, platform, scheduled_at, created_by FROM social_posts WHERE status='بانتظار الموافقة' AND COALESCE(created_at,'')<>'' AND created_at<=? LIMIT 50", minusDays(1));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'post_waiting', ref_entity: 'social_posts', ref_code: String(r.id), score: 1,
      title: 'بوست مستني موافقة — ' + (r.platform || ''),
      reason: 'مقدم من ' + String(r.created_at).slice(0, 10) + ' · موعد النشر ' + (r.scheduled_at || ''),
      payload: { id: r.id, platform: r.platform || '', scheduled_at: r.scheduled_at || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// ---------------------------------------------------------------- المالية
// الحسابات: اعتماد محاسب مستني مراجعة المدير أكتر من يومين (نفس stale(days) في moneyreview).
function taskMoneyReviews(def) {
  if (!hasTable('money_reviews')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT id, entity, entity_id, amount, cur, approved_by, created_at FROM money_reviews WHERE status='بانتظار المراجعة' AND CAST(COALESCE(is_test,0) AS REAL)=0 AND created_at<=? LIMIT 60", minusDays(2));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'review_stale', ref_entity: 'money_reviews', ref_code: String(r.id), score: 2,
      title: 'مراجعة اعتماد متأخرة — ' + n(r.amount) + ' ' + (r.cur || 'ج'),
      reason: 'اعتماد ' + (r.entity || '') + ' ' + (r.entity_id || '') + ' من ' + (r.approved_by || '') + ' مستني مراجعة من ' + String(r.created_at).slice(0, 10),
      payload: { id: r.id, entity: r.entity || '', entity_id: r.entity_id || '', amount: money(r.amount), cur: r.cur || 'EGP' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// التحصيل: عهدة مفتوحة أقدم من ٣٠ يوم (نفس شرط accountsReport في ops/roster_roles.js).
function taskCustody(def) {
  // TEST-FILTER: الفلتر مكتوب صريح is_test=0 جوه الاستعلام — مفيش قايمة ولا عدّاد بدون فلتر
  const rows = rowsOf("SELECT code, side, amount, date, method FROM custody WHERE CAST(COALESCE(is_test,0) AS REAL)=0 AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'') NOT IN ('بانتظار الاعتماد','مرفوضة') AND COALESCE(date,'')<>'' AND date<=? LIMIT 60", minusDays(30).slice(0, 10));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'custody_open', ref_entity: 'custody', ref_code: r.code, score: 2,
      title: 'عهدة مفتوحة ' + n(r.amount) + ' ج — ' + (r.side || ''),
      reason: 'عهدة من ' + r.date + ' لسه مفتوحة · طريقة ' + (r.method || '') ,
      payload: { code: r.code, amount: money(r.amount), date: r.date, side: r.side || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// الخزينة: قسط مستحق في الأسبوع الجاي ولسه مااتدفعش.
function taskInstallments(def) {
  if (!hasTable('installment_schedule')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT plan, seq, due_date, amount, status FROM installment_schedule WHERE COALESCE(paid_at,'')='' AND COALESCE(status,'')<>'مدفوع' AND due_date<=? LIMIT 60", plusDays(7));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'installment_due', ref_entity: 'installment_schedule', ref_code: String(r.plan) + '#' + r.seq, score: 2,
      title: 'قسط مستحق ' + n(r.amount) + ' ج — خطة ' + r.plan,
      reason: 'القسط رقم ' + r.seq + ' مستحق ' + r.due_date + ' ولسه ' + (r.status || 'مستحق'),
      payload: { plan: r.plan, seq: r.seq, due_date: r.due_date, amount: money(r.amount) } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// ---------------------------------------------------------------- الشؤون
// الموارد: طلب إجازة مستني قرار أكتر من يومين.
function taskLeaves(def) {
  if (!hasTable('hr_leaves')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT id, emp, kind, from_date, status, created_at FROM hr_leaves WHERE COALESCE(status,'') IN ('','بانتظار الموافقة','معلق','جديد') AND COALESCE(created_at,'')<>'' AND created_at<=? LIMIT 50", minusDays(2));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'leave_pending', ref_entity: 'hr_leaves', ref_code: String(r.id), score: 1,
      title: 'طلب إجازة مستني قرار — ' + (r.emp || ''),
      reason: (r.kind || 'إجازة') + ' من ' + (r.from_date || '') + ' · مقدم ' + String(r.created_at).slice(0, 10),
      payload: { id: r.id, emp: r.emp || '', from_date: r.from_date || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// القانوني: عقد مفتوح بينتهي في ٣٠ يوم — التجديد بياخد وقت.
function taskContracts(def) {
  if (!hasTable('open_contracts')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT code, client, end_date, notice_days, status FROM open_contracts WHERE CAST(COALESCE(is_test,0) AS REAL)=0 AND COALESCE(status,'') NOT IN ('مقفول','ملغي','منتهي') AND COALESCE(end_date,'')<>'' AND end_date<=? LIMIT 60", plusDays(30));
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'contract_expiring', ref_entity: 'open_contracts', ref_code: r.code, score: 2,
      title: 'عقد بينتهي — ' + (r.client || r.code),
      reason: 'بينتهي ' + r.end_date + (r.notice_days ? ' · مهلة الإخطار ' + r.notice_days + ' يوم' : ''),
      payload: { code: r.code, end_date: r.end_date, notice_days: r.notice_days || 0 } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// الالتزام: بند مهلة (SLA) متأخر — نفس قايمة /api/sla/late.
function taskSla(def) {
  if (!hasTable('sla_items')) return { scanned: 0, made: 0, error: null, skipped: ['الجدول مش موجود'] };
  const rows = rowsOf("SELECT kind, ref, code, due_at, state FROM sla_items WHERE state='متأخر' LIMIT 50");
  let made = 0;
  for (const r of rows) {
    if (propose(def, { kind: 'sla_late', ref_entity: 'sla_items', ref_code: String(r.kind) + ':' + String(r.code), score: 3,
      title: 'مهلة متأخرة — ' + (r.kind || '') + ' ' + (r.code || ''),
      reason: 'الاستحقاق كان ' + (r.due_at || '') + ' والحالة «متأخر»',
      payload: { kind: r.kind || '', ref: r.ref || '', code: r.code || '', due_at: r.due_at || '' } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// ---------------------------------------------------------------- خطوط العمل
// كل خط بيقرا نفس جدولين الشغل الحقيقيين (offers/operations) بفلتر الخط.
// الفلتر مبني على أعمدة موجودة فعلًا: country · customs_port · truck_type · cargo · temp_req · container_no.
function lineWhere(line) {
  switch (line.filter) {
    case 'gulf': return { sql: "COALESCE(country,'') IN ('السعودية','الإمارات','الكويت','قطر','البحرين','عمان','سلطنة عمان','الخليج')", a: [] };
    case 'saudi': return { sql: "COALESCE(country,'')='السعودية'", a: [] };
    case 'sudan': return { sql: "COALESCE(country,'')='السودان'", a: [] };
    case 'libya': return { sql: "COALESCE(country,'')='ليبيا'", a: [] };
    case 'rafah': return { sql: "(COALESCE(customs_port,'')<>'' OR COALESCE(to_place,'') LIKE '%رفح%' OR COALESCE(to_place,'') LIKE '%ميناء%' OR COALESCE(from_place,'') LIKE '%ميناء%')", a: [] };
    case 'jumbo': return { sql: "(COALESCE(truck_type,'') LIKE '%جامبو%' OR COALESCE(truck_desc,'') LIKE '%جامبو%')", a: [] };
    case 'flat': return { sql: "(COALESCE(truck_type,'') LIKE '%سطح%' OR COALESCE(truck_desc,'') LIKE '%سطح%')", a: [] };
    case 'container': return { sql: "(COALESCE(truck_type,'') LIKE '%كونتينر%' OR COALESCE(truck_type,'') LIKE '%حاوية%' OR COALESCE(container_no,'')<>'')", a: [] };
    case 'bulk': return { sql: "(COALESCE(truck_type,'') LIKE '%صب%' OR COALESCE(cargo,'') LIKE '%صب%')", a: [] };
    case 'equip': return { sql: "(COALESCE(truck_type,'') LIKE '%معدات%' OR COALESCE(cargo,'') LIKE '%معدات%')", a: [] };
    case 'chilled': return { sql: "(COALESCE(temp_req,'')<>'' AND COALESCE(temp_req,'') NOT LIKE '-%') OR COALESCE(truck_type,'') LIKE '%تبريد%' OR COALESCE(truck_type,'') LIKE '%براد%'", a: [] };
    case 'frozen': return { sql: "(COALESCE(temp_req,'') LIKE '-%' OR COALESCE(cargo,'') LIKE '%مجمد%' OR COALESCE(truck_type,'') LIKE '%تجميد%')", a: [] };
    default: return { sql: '0=1', a: [] };
  }
}

function taskLine(def) {
  const w = lineWhere(def.filter || def.line);
  // TEST-FILTER: الفلتر مكتوب صريح is_test=0 جوه الاستعلام — مفيش قايمة ولا عدّاد بدون فلتر
  const rows = rowsOf("SELECT code, client_name, from_place, to_place, country, truck_type, cargo, status, date, price FROM offers WHERE CAST(COALESCE(is_test,0) AS REAL)=0 AND COALESCE(is_archived,0)=0 AND COALESCE(status,'') IN ('جديد','مرسل للعميل','تفاوض','تم الاتفاق') AND (" + w.sql + ") LIMIT 40", ...w.a);
  let made = 0;
  for (const r of rows) {
    const noPrice = !(+r.price > 0);
    if (propose(def, { kind: noPrice ? 'line_no_price' : 'line_follow', ref_entity: 'offers', ref_code: r.code, score: noPrice ? 3 : 1,
      title: 'خط ' + def.lineName + ' — ' + (r.client_name || r.code) + ' ' + (r.from_place || '') + ' ← ' + (r.to_place || ''),
      reason: (noPrice ? 'طلب في الخط من غير سعر' : 'طلب في الخط لسه ' + (r.status || '')) + ' · الحالة ' + (r.status || '') + (r.country ? ' · ' + r.country : ''),
      payload: { code: r.code, country: r.country || '', truck_type: r.truck_type || '', price: money(r.price) } })) made++;
  }
  return { scanned: rows.length, made: made, error: null };
}

// ---------------------------------------------------------------- البلاكات
// محمد (٢١ ديسمبر): ٥ بلاكات، كل بلوك له تنفيذي، ومفيش مسؤول قسم في النص.
// الاستثناء الوحيد اللي حدده: بلوك التشغيل فيه مسؤول واحد لأنه أكبر بلوك.
const BLOCKS = {
  ops: { name: 'التشغيل', manager: 'mgr.ops', exec: 'exec.ops' },
  dev: { name: 'التطوير', manager: null, exec: 'exec.dev' },
  sales: { name: 'المبيعات والتسويق', manager: null, exec: 'exec.sales' },
  fin: { name: 'المالية', manager: null, exec: 'exec.fin' },
  affairs: { name: 'الشؤون', manager: null, exec: 'exec.affairs' }
};

const DEPTS = [
  { key: 'ops.dispatch', name: 'وكيل العمليات', block: 'ops', role: 'operations', entities: ['operations', 'offers'],
    what: 'يطلع النقلات اللي ميعادها جه ومفيهاش عربية، ويسجلها اقتراح للمشغّل. مابيسندش ومابيسعّرش.',
    route: '/api/operations', money: false, task: taskDispatch },
  { key: 'ops.transport', name: 'وكيل النقل ولوحة الأحمال', block: 'ops', role: 'operations', entities: ['operations', 'offers'],
    what: 'يطلع الأحمال المنشورة اللي محدش طلبها على لوحة الأحمال، ويسجلها اقتراح.',
    route: '/api/load-board', money: false, task: taskLoads },
  { key: 'ops.fleet', name: 'وكيل الأسطول', block: 'ops', role: 'data', entities: ['trucks', 'trailers'],
    what: 'يطلع العربيات اللي رخصتها أو تأمينها بيخلص في ٣٠ يوم.',
    route: '/api/trucks', money: false, task: taskTruckDocs },
  { key: 'ops.drivers', name: 'وكيل السواقين', block: 'ops', role: 'data', entities: ['drivers'],
    what: 'يطلع السواقين اللي رخصتهم بتنتهي في ٣٠ يوم.',
    route: '/api/drivers', money: false, task: taskDriverLicences },
  { key: 'ops.maint', name: 'وكيل الصيانة', block: 'ops', role: 'operations', entities: ['trucks'],
    what: 'يطلع أوامر الصيانة المفتوحة أكتر من ٣ أيام — العربية محجوزة على الفاضي.',
    route: '/api/maint-orders', money: false, task: taskMaintOrders },

  { key: 'dev.code', name: 'وكيل الكود', block: 'dev', role: 'executive', entities: ['tasks', 'projects'],
    what: 'يطلع الأعطال المسجلة المفتوحة أكتر من ٧ أيام من خطة التطوير.',
    route: '/api/devplan', money: false, task: taskDefects },
  { key: 'dev.it', name: 'وكيل الـIT', block: 'dev', role: 'admin', entities: ['employees', 'tasks'],
    what: 'يطلع أصول الـIT اللي ضمانها بيخلص في ٣٠ يوم.',
    route: '/api/it/assets', money: false, task: taskItAssets },
  { key: 'dev.security', name: 'وكيل الأمن', block: 'dev', role: 'admin', entities: ['employees'],
    what: 'يطلع الحسابات الشغالة اللي من غير تحقق بخطوتين — نفس رقم /api/sec-status.',
    route: '/api/sec-status', money: false, task: taskTwoFa },
  { key: 'dev.qa', name: 'وكيل الاختبار', block: 'dev', role: 'reviewer', entities: ['tasks'],
    what: 'يطلع الشاشات المتسجلة اللي عليها ولا إثبات اختبار في task_proofs.',
    route: '/api/screens', money: false, task: taskScreenProofs },

  { key: 'sales.leads', name: 'وكيل المبيعات', block: 'sales', role: 'sales', entities: ['leads', 'offers'],
    what: 'يطلع العملاء المحتملين اللي لسه «جديدة» أكتر من يومين.',
    route: '/api/leads', money: false, task: taskLeads },
  { key: 'sales.marketing', name: 'وكيل التسويق', block: 'sales', role: 'sales', entities: ['offers', 'leads'],
    what: 'يطلع المحتوى اللي معاده عدى ومااتنشرش من مركز النمو.',
    route: '/api/growth', money: false, task: taskContent },
  { key: 'sales.social', name: 'وكيل السوشيال', block: 'sales', role: 'sales', entities: ['offers', 'parties'],
    what: 'يطلع البوستات المستنية موافقة أكتر من يوم في طابور النشر.',
    route: '/api/social-posts', money: false, task: taskSocialQueue },

  { key: 'fin.accounts', name: 'وكيل الحسابات', block: 'fin', role: 'accountant', entities: ['ledger', 'custody'],
    what: 'يطلع اعتمادات المحاسبين المستنية مراجعة المدير أكتر من يومين.',
    route: '/api/money-reviews', money: true, task: taskMoneyReviews },
  { key: 'fin.collect', name: 'وكيل التحصيل', block: 'fin', role: 'accountant', entities: ['custody', 'parties'],
    what: 'يطلع العهد المفتوحة الأقدم من ٣٠ يوم.',
    route: '/api/custody', money: true, task: taskCustody },
  { key: 'fin.treasury', name: 'وكيل الخزينة', block: 'fin', role: 'fin_mgr', entities: ['ledger', 'rent_bills'],
    what: 'يطلع الأقساط المستحقة في الأسبوع الجاي ولسه مااتدفعتش.',
    route: '/api/installments', money: true, task: taskInstallments },

  { key: 'aff.hr', name: 'وكيل الموارد البشرية', block: 'affairs', role: 'reports', entities: ['employees', 'tasks'],
    what: 'يطلع طلبات الإجازة المستنية قرار أكتر من يومين.',
    route: '/api/leaves', money: false, task: taskLeaves },
  { key: 'aff.legal', name: 'وكيل القانوني', block: 'affairs', role: 'executive', entities: ['projects', 'offers'],
    what: 'يطلع العقود المفتوحة اللي بتنتهي في ٣٠ يوم قبل ما تفوت مهلة الإخطار.',
    route: '/api/open-contracts', money: true, task: taskContracts },
  { key: 'aff.compliance', name: 'وكيل الالتزام', block: 'affairs', role: 'reviewer', entities: ['tasks'],
    what: 'يطلع بنود المهلة (SLA) المتأخرة — نفس قايمة /api/sla/late.',
    route: '/api/sla/late', money: false, task: taskSla }
];

// ١٢ خط عمل. الجغرافيا (عقود وتسعير لكل ممر) → المبيعات والتسويق،
// والمعدات وأنواع التحميل (تنفيذ وقدرة) → التشغيل. ده تقسيم البلاكات على طبيعة الشغل.
const LINES = [
  { key: 'line.gulf', lineName: 'الخليج', filter: 'gulf', block: 'sales', role: 'sales', entities: ['offers', 'leads'], route: '/api/offers' },
  { key: 'line.saudi', lineName: 'السعودية', filter: 'saudi', block: 'sales', role: 'sales', entities: ['offers', 'leads'], route: '/api/offers' },
  { key: 'line.sudan', lineName: 'السودان', filter: 'sudan', block: 'sales', role: 'sales', entities: ['offers', 'leads'], route: '/api/offers' },
  { key: 'line.libya', lineName: 'ليبيا', filter: 'libya', block: 'sales', role: 'sales', entities: ['offers', 'leads'], route: '/api/offers' },
  { key: 'line.rafah', lineName: 'رفح والموانئ', filter: 'rafah', block: 'sales', role: 'sales', entities: ['offers', 'leads'], route: '/api/offers' },
  { key: 'line.jumbo', lineName: 'جامبو', filter: 'jumbo', block: 'ops', role: 'operations', entities: ['offers', 'operations'], route: '/api/offers' },
  { key: 'line.flat', lineName: 'سطح', filter: 'flat', block: 'ops', role: 'operations', entities: ['offers', 'operations'], route: '/api/offers' },
  { key: 'line.container', lineName: 'كونتينر', filter: 'container', block: 'ops', role: 'operations', entities: ['offers', 'operations'], route: '/api/offers' },
  { key: 'line.bulk', lineName: 'صب', filter: 'bulk', block: 'ops', role: 'operations', entities: ['offers', 'operations'], route: '/api/offers' },
  { key: 'line.equip', lineName: 'معدات', filter: 'equip', block: 'ops', role: 'operations', entities: ['offers', 'operations'], route: '/api/offers' },
  { key: 'line.chilled', lineName: 'تبريد', filter: 'chilled', block: 'ops', role: 'operations', entities: ['offers', 'operations'], route: '/api/offers' },
  { key: 'line.frozen', lineName: 'تجميد', filter: 'frozen', block: 'ops', role: 'operations', entities: ['offers', 'operations'], route: '/api/offers' }
].map((l) => Object.assign({}, l, {
  name: 'وكيل خط ' + l.lineName, what: 'يقرا طلبات الخط (' + l.lineName + ') اللي لسه مفتوحة، ويطلع اللي من غير سعر أو واقف بلا متابعة.',
  money: true, task: taskLine
}));

// أقسام من قايمة النظام (١٧ قسم في meta.js) بره البلاكات الخمسة اللي محمد حددها.
// ليها جداول وراوتات جاهزة، بس مفيش وكيل بيتعمل لها لحد ما محمد يحدد بلوكها — «واقف».
const STOPPED = [
  { dept: 'البيانات والتقارير', why: 'بره البلاكات الخمسة — ليها /api/public-reports وcompute، جاهزة للضم في أي بلوك' },
  { dept: 'السلامة', why: 'بره البلاكات الخمسة — ليها جدول incidents و/api/incidents' },
  { dept: 'حماية البيانات', why: 'بره البلاكات الخمسة — ليها /api/privacy' },
  { dept: 'حوكمة', why: 'بره البلاكات الخمسة — ليها partner_distributions و/api/governance' },
  { dept: 'الجودة والامتثال', why: 'بره البلاكات الخمسة — SLA اتغطى في «الالتزام»، والباقي ملهوش شاشة مستقلة' },
  { dept: 'استقطاب الناقلين', why: 'بره البلاكات الخمسة — ليها agentacq/signup_requests' },
  { dept: 'مزودين الخدمات الخارجيين', why: 'بره البلاكات الخمسة — ليها /api/doc-verify وparties(supplier_class=خدمة)' },
  { dept: 'غير مصنّف', why: 'مفيش شغل ولا جدول — مابيتعملش وكيل خالص' }
];

// ---------------------------------------------------------------- المراجعة
// مين بيراجع مين: الموظف → مسؤول بلوكه (التشغيل: المسؤول الوحيد) · المسؤول → تنفيذي بلوكه ·
// التنفيذي → محمد (مفيش وكيل فوقه). مفيش وكيل بيراجع شغله.
function reviewerFor(def) {
  const a = def || {};
  if (!a.kind) return null;
  if (a.kind === 'employee') return (a.block === 'ops' && BLOCKS.ops.manager) ? BLOCKS.ops.manager : (BLOCKS[a.block] && BLOCKS[a.block].exec) || null;
  if (a.kind === 'manager') return (BLOCKS[a.block] && BLOCKS[a.block].exec) || null;
  return null; // تنفيذي: الاعتماد للمالك
}
function reviewerOf(key) { return reviewerFor(OA.AGENTS[key] || {}); }

// دورة المسؤول/التنفيذي: بتراجع اقتراحات مرؤوسيها المباشرين بس.
// مابتطبّقش حاجة بنفسها — بتعلّم review_state وتصعّد الفلوس للمالك.
function reviewPass(def) {
  const t0 = Date.now();
  let pend = [];
  try { pend = D.db.prepare("SELECT id, agent, kind, ref_entity, ref_code, payload FROM agent_suggestions WHERE status='pending' AND COALESCE(review_state,'')='' ORDER BY id ASC LIMIT 200").all(); } catch (e) { pend = []; }
  let seen = 0, okd = 0, rej = 0;
  for (const s of pend) {
    if (reviewerOf(s.agent) !== def.key) continue;
    seen++;
    let why = null;
    try {
      const p = JSON.parse(s.payload || '{}');
      if (!s.ref_entity || !s.ref_code) why = 'الاقتراح بلا مرجع — مش قابل للتحقق';
      else if (p && p.stale) why = 'المرجع اتغير';
    } catch (e) { why = 'الحمولة مش JSON سليم'; }
    try {
      const r = OA.review(s.id, def.key, why ? 'reject' : 'ok', why);
      if (r.review_state === 'ok') okd++; else rej++;
    } catch (e) {
      // مراجعة فشلت (سبق حسمها أو مش من مرؤوسيه) — بتتسجل، مابتوقفش الدورة.
      OA.logRun(def.key, t0, seen, okd, 'review_fail: ' + String(e.message || e).slice(0, 120));
    }
  }
  OA.logRun(def.key, t0, seen, okd, rej ? 'rejected: ' + rej : '');
  return { scanned: seen, made: okd, rejected: rej, error: null };
}

// ---------------------------------------------------------------- المدققون
// أمر محمد (٢١ ديسمبر): ٦ مدققين — مدقق عام + مدقق لكل بلوك من الخمسة.
// مهمة واحدة: مراجعة الإثبات. أي حكم «مقفول» أو «مبني» لازم دليله من برود — مش من الكود ولا من التيستات.
// قراءة بس: مفيش اقتراح، مفيش اعتماد، مفيش صرف، ومفيش كتابة على أي جدول شغل. التقرير بيتسجل في سجل التشغيل.
// تقريرهم لمحمد مباشرة: reviewer = null — مابيراجعوش حد، ومحدش بيراجعهم، ومابيعدّوش على التنفيذي.
const AUDITORS = [
  { key: 'audit.all', name: 'المدقق العام', block: null, blocks: ['ops', 'dev', 'sales', 'fin', 'affairs'], order: 950, wake: true,
    what: 'يراجع إثبات كل وكلاء البلاكات الخمسة، ويصحّي الوكيل الواقف أكتر من نص ساعة، ويتابع لو اتحرك، ويبلّغ محمد لو مانفعش أو لو بيلف في دايرة.' },
  { key: 'audit.ops', name: 'مدقق التشغيل', block: 'ops', blocks: ['ops'], order: 951,
    what: 'يراجع إثبات وكلاء بلوك التشغيل بس — أي حكم بلا دليل من برود بيتسجل ملاحظة، والتقرير لمحمد.' },
  { key: 'audit.dev', name: 'مدقق التطوير', block: 'dev', blocks: ['dev'], order: 952,
    what: 'يراجع إثبات وكلاء بلوك التطوير بس — أي حكم بلا دليل من برود بيتسجل ملاحظة، والتقرير لمحمد.' },
  { key: 'audit.sales', name: 'مدقق المبيعات والتسويق', block: 'sales', blocks: ['sales'], order: 953,
    what: 'يراجع إثبات وكلاء بلوك المبيعات والتسويق بس — أي حكم بلا دليل من برود بيتسجل ملاحظة، والتقرير لمحمد.' },
  { key: 'audit.fin', name: 'مدقق المالية', block: 'fin', blocks: ['fin'], order: 954,
    what: 'يراجع إثبات وكلاء بلوك المالية بس — أي حكم بلا دليل من برود بيتسجل ملاحظة، والتقرير لمحمد.' },
  { key: 'audit.affairs', name: 'مدقق الشؤون', block: 'affairs', blocks: ['affairs'], order: 955,
    what: 'يراجع إثبات وكلاء بلوك الشؤون بس — أي حكم بلا دليل من برود بيتسجل ملاحظة، والتقرير لمحمد.' }
];

// ---------------------------------------------------------------- تنبيه الواقف
// أمر محمد (٢١ ديسمبر): المدقق العام بس عنده القدرة دي — مش أي مدقق بلوك.
// واقف = وكيل مفعّل ومفيش له تشغيل في آخر ٣٠ دقيقة. التنبيه: بند في agent_nudges + محاولة تشغيل واحدة.
// المتابعة: لو حصل تشغيل بعد التنبيه يبقى اتحرك؛ ولو عدى ٦٠ دقيقة من غير حركة يبقى يتصعّد لمحمد.
// الدايرة: نفس المرجع بيتكرر على ٣ أيام بحالة مفتوحة، أو ٥ تشغيلات بنفس الملاحظة وصفر إنتاج.
const STUCK_MIN = 30, NUDGE_GAP_MIN = 30, ESCALATE_MIN = 60;

function ensureNudges() {
  try {
    D.db.exec(`CREATE TABLE IF NOT EXISTS agent_nudges(
      id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, at TEXT NOT NULL,
      reason TEXT, last_run_before TEXT, resolved_at TEXT, ran_after_at TEXT, escalated_at TEXT)`);
  } catch (e) { try { console.error('agent_roster.nudges: ' + String((e && e.message) || e)); } catch (e2) { } }
}

const minsSince = (isoStr) => {
  const t = Date.parse(String(isoStr || ''));
  return Number.isFinite(t) ? (Date.now() - t) / 60000 : Infinity;
};

function nudgeCycle(def) {
  ensureNudges();
  const t0 = Date.now();
  const scope = (def && Array.isArray(def.blocks) && def.blocks.length) ? def.blocks : Object.keys(BLOCKS);
  const agents = Object.keys(OA.AGENTS).map((k) => OA.AGENTS[k])
    .filter((a) => a && a.block && a.kind && a.kind !== 'legacy' && a.kind !== 'auditor' && scope.indexOf(a.block) >= 0);
  const out = { nudged: [], moved: [], escalated: [], circling: [] };

  for (const a of agents) {
    // الوكيل المقفول بمفتاح الإيقاف مش «واقف» — ده قرار. الواقف هو المفعّل اللي مابيتشغّلش.
    let on = false;
    try { on = !!OA.isOn(a.key); } catch (e) { on = false; }
    if (!on) continue;
    const last = oneOf('SELECT started_at FROM agent_runs WHERE agent=? ORDER BY id DESC LIMIT 1', a.key);
    const age = last ? minsSince(last.started_at) : Infinity;
    if (!(age > STUCK_MIN)) continue;
    const prev = oneOf('SELECT at FROM agent_nudges WHERE agent=? ORDER BY id DESC LIMIT 1', a.key);
    if (prev && minsSince(prev.at) < NUDGE_GAP_MIN) continue;
    let why = '';
    try { OA.runAgent(a.key); } catch (e) { why = ' التشغيل رمى: ' + String((e && e.message) || e).slice(0, 80); }
    try {
      D.db.prepare('INSERT INTO agent_nudges(agent,at,reason,last_run_before) VALUES(?,?,?,?)').run(
        a.key, iso(new Date()), (Number.isFinite(age) ? 'واقف ' + Math.round(age) + ' دقيقة' : 'من غير أي تشغيل مسجل') + why, last ? last.started_at : null);
      out.nudged.push(a.key);
    } catch (e) { }
  }

  for (const nd of rowsOf('SELECT * FROM agent_nudges WHERE resolved_at IS NULL ORDER BY id ASC LIMIT 100')) {
    const after = oneOf('SELECT COUNT(*) c FROM agent_runs WHERE agent=? AND started_at>?', nd.agent, nd.at);
    if (after && +after.c > 0) {
      try { D.db.prepare('UPDATE agent_nudges SET resolved_at=?, ran_after_at=? WHERE id=?').run(iso(new Date()), iso(new Date()), nd.id); } catch (e) { }
      out.moved.push(nd.agent);
    } else if (minsSince(nd.at) >= ESCALATE_MIN && !nd.escalated_at) {
      try { D.db.prepare('UPDATE agent_nudges SET escalated_at=? WHERE id=?').run(iso(new Date()), nd.id); } catch (e) { }
      out.escalated.push(nd.agent);
      // قرار محمد (٢١ ديسمبر): التنبيه العادي مايتبعتش، والتصعيد بس هو اللي يوصل تليجرام غرفة التحكم.
      // نفس قناة التنبيهات الموجودة (monitor/alert.js) — مفيش قناة جديدة ومفيش توكن جديد.
      try {
        const AL = require('../monitor/alert');
        const p = AL.send({
          key: 'agent_stuck:' + nd.agent, level: 'warning', D: D,
          title: 'وكيل واقف: ' + nd.agent,
          body: 'مفيش تشغيل بعد التنبيه ' + Math.round(minsSince(nd.at)) + ' دقيقة · ' + String(nd.reason || '').slice(0, 120),
          dedupe_minutes: 120
        });
        if (p && typeof p.catch === 'function') p.catch(() => { });
      } catch (e) { try { console.error('agent_roster.escalate: ' + String((e && e.message) || e)); } catch (e2) { } }
    }
  }

  for (const a of agents) {
    const rep = oneOf("SELECT COUNT(*) c FROM (SELECT ref_code, COUNT(DISTINCT substr(created_at,1,10)) d FROM agent_suggestions WHERE agent=? AND ref_code IS NOT NULL AND ref_code<>'' AND status='pending' GROUP BY ref_code HAVING d>=3)", a.key);
    if (rep && +rep.c > 0) { out.circling.push(a.key + ' (' + rep.c + ' مرجع)'); continue; }
    const runs = rowsOf('SELECT made, note FROM agent_runs WHERE agent=? ORDER BY id DESC LIMIT 5', a.key);
    if (runs.length === 5 && runs.every((r) => +r.made === 0) && runs.every((r) => String(r.note || '') === String(runs[0].note || ''))) {
      out.circling.push(a.key + ' (٥ تشغيلات بنفس الملاحظة)');
    }
  }

  const bits = [];
  if (out.nudged.length) bits.push('تنبيه ' + out.nudged.length);
  if (out.moved.length) bits.push('اتحرك ' + out.moved.length);
  if (out.escalated.length) bits.push('تصعيد ' + out.escalated.length);
  if (out.circling.length) bits.push('دايرة ' + out.circling.length);
  OA.logRun(def.key, t0, agents.length, 0, 'nudge: ' + (bits.length ? bits.join(' · ') : 'مفيش واقف') + (out.circling.length ? ' — ' + out.circling.slice(0, 3).join(' · ') : ''));
  return out;
}

// فحص الإثبات: قراءة سجلات التشغيل والاقتراحات بس. بيرجع ملاحظات، ومابيكتبش ولا اقتراح واحد.
// المدقق العام بياخد البلاكات الخمسة، ومدقق البلوك بياخد بلوكه هو — النطاق من تعريف الوكيل نفسه.
function auditPass(def) {
  const t0 = Date.now();
  const scope = (def && Array.isArray(def.blocks) && def.blocks.length) ? def.blocks : Object.keys(BLOCKS);
  const agents = Object.keys(OA.AGENTS).map((k) => OA.AGENTS[k])
    .filter((a) => a && a.block && a.kind && a.kind !== 'legacy' && a.kind !== 'auditor' && scope.indexOf(a.block) >= 0);
  const findings = [];
  let scanned = 0;
  for (const a of agents) {
    scanned++;
    const runs = rowsOf('SELECT started_at, made, note FROM agent_runs WHERE agent=? ORDER BY id DESC LIMIT 5', a.key);
    if (!runs.length) { findings.push(a.key + ': مسجل ومفيش ولا تشغيل مسجل — مبني بلا دليل تشغيل'); continue; }
    const last = runs[0];
    if (String((last && last.note) || '').indexOf('error') === 0) findings.push(a.key + ': آخر تشغيل فشل — ' + String(last.note).slice(0, 60));
    const noRef = oneOf("SELECT COUNT(*) c FROM agent_suggestions WHERE agent=? AND review_state='ok' AND (ref_code IS NULL OR TRIM(ref_code)='')", a.key);
    if (noRef && +noRef.c > 0) findings.push(a.key + ': ' + noRef.c + ' اقتراح اتعلّم عليه مراجَع بلا مرجع');
    if (a.money) {
      const selfOk = oneOf("SELECT COUNT(*) c FROM agent_suggestions WHERE agent=? AND status='approved'", a.key);
      if (selfOk && +selfOk.c > 0) findings.push(a.key + ': ' + selfOk.c + ' اقتراح مالي اتعتمد من غير المالك');
    }
  }
  const note = findings.length
    ? ('audit: ' + findings.length + ' ملاحظة من ' + scanned + ' وكيل · ' + findings.slice(0, 3).join(' · '))
    : ('audit: ' + scanned + ' وكيل في النطاق — مفيش ملاحظات');
  OA.logRun(def.key, t0, scanned, 0, note);
  // المدقق العام بس: تنبيه الواقف ومتابعته وكشف الدايرة (أمر محمد). الباقي قراءة بس.
  const nudge = (def && def.wake) ? nudgeCycle(def) : null;
  return { scanned: scanned, made: 0, findings: findings, nudge: nudge, error: null };
}

// ---------------------------------------------------------------- موظف الذاكرة
// أمر محمد (٢١ ديسمبر): يحفظ كل قرار وسببه وصاحبه وتاريخه ومصدره، وكل خطأ واتصلح وإزاي يتجنب تاني،
// وأي وكيل بيسأله قبل ما يبدأ بدل ما يخمّن.
// حدوده: قراءة وكتابة على مخزن المعرفة (knowledge_entries) بس — مفيش كتابة على أي جدول شغل،
// ومفيش اعتماد، ومفيش صرف. سقف منخفض لأنه بيكتب سطور معرفة، مش اقتراحات تشغيل.
const KEEPER = {
  key: 'memory.keeper', name: 'موظف الذاكرة', block: null, blocks: [], order: 960,
  what: 'يسجل القرار (القرار · السبب · صاحبه · التاريخ · المصدر) والخطأ (الخطأ · إزاي اتصلح · إزاي يتجنب تاني)، ويجاوب أي وكيل قبل ما يبدأ. قراءة وكتابة على مخزن المعرفة بس.',
  route: '/api/opsagents/knowledge', money: false
};

const KINDS = ['decision', 'error'];

function ensureKnowledge() {
  try {
    D.db.exec(`CREATE TABLE IF NOT EXISTS knowledge_entries(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, scope TEXT NOT NULL DEFAULT 'all',
      title TEXT NOT NULL, reason TEXT, owner TEXT, happened_at TEXT, source TEXT,
      fix TEXT, avoid TEXT, agent TEXT, created_at TEXT NOT NULL)`);
    D.db.exec('CREATE INDEX IF NOT EXISTS knowledge_entries_scope ON knowledge_entries(scope, id DESC)');
  } catch (e) { try { console.error('agent_roster.knowledge: ' + String((e && e.message) || e)); } catch (e2) { } }
}

// تسجيل قرار أو خطأ. مفيش سطر من غير مصدر: القرار لازم يقول مصدره، والخطأ لازم يقول إزاي اتصلح.
function record(entry) {
  const e = entry || {};
  const kind = String(e.kind || '').trim();
  if (KINDS.indexOf(kind) < 0) throw new Error('نوع غير معروف: ' + kind + ' (المسموح: decision · error)');
  const title = String(e.title || '').trim();
  if (!title) throw new Error('العنوان مطلوب');
  const source = String(e.source || '').trim();
  if (!source) throw new Error('المصدر مطلوب — مفيش قرار بلا مصدر');
  if (kind === 'error' && !String(e.fix || '').trim()) throw new Error('الخطأ لازم يقول إزاي اتصلح');
  ensureKnowledge();
  const info = D.db.prepare(`INSERT INTO knowledge_entries(kind,scope,title,reason,owner,happened_at,source,fix,avoid,agent,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(
    kind, String(e.scope || 'all').trim() || 'all', title.slice(0, 300), String(e.reason || '').slice(0, 1000),
    String(e.owner || '').slice(0, 120), String(e.at || iso(new Date())).slice(0, 40), source.slice(0, 500),
    String(e.fix || '').slice(0, 1000), String(e.avoid || '').slice(0, 1000), String(e.agent || 'memory.keeper'), iso(new Date()));
  return { id: info && info.lastInsertRowid, kind: kind, title: title };
}

// الوكيل بيسأل قبل ما يبدأ. بيرجع آخر القرارات والأخطاء اللي تخص بلوكه أو تخص الكل.
function briefFor(agentKey, n) {
  ensureKnowledge();
  const a = (OA.AGENTS && OA.AGENTS[agentKey]) || {};
  const scope = String(a.block || 'all');
  return rowsOf("SELECT kind,title,reason,owner,happened_at,source,fix,avoid FROM knowledge_entries WHERE scope IN ('all',?) ORDER BY id DESC LIMIT ?", scope, Math.min(+n || 5, 20));
}

function recall(q, n) {
  ensureKnowledge();
  const t = '%' + String(q || '').trim() + '%';
  if (String(q || '').trim() === '') return [];
  return rowsOf(`SELECT id,kind,scope,title,reason,owner,happened_at,source,fix,avoid FROM knowledge_entries
    WHERE title LIKE ? OR reason LIKE ? OR fix LIKE ? OR avoid LIKE ? ORDER BY id DESC LIMIT ?`, t, t, t, t, Math.min(+n || 20, 100));
}

function knowledgeList(n) {
  ensureKnowledge();
  return rowsOf('SELECT * FROM knowledge_entries ORDER BY id DESC LIMIT ?', Math.min(+n || 50, 200));
}

// دورة موظف الذاكرة: تدقيق المخزن نفسه — سطور ناقصة المصدر، أو خطأ بلا حل، أو قرار بلا صاحب.
function keeperTask(def) {
  const t0 = Date.now();
  ensureKnowledge();
  const all = oneOf('SELECT COUNT(*) c FROM knowledge_entries') || { c: 0 };
  const noSource = oneOf("SELECT COUNT(*) c FROM knowledge_entries WHERE COALESCE(TRIM(source),'')=''") || { c: 0 };
  const noFix = oneOf("SELECT COUNT(*) c FROM knowledge_entries WHERE kind='error' AND COALESCE(TRIM(fix),'')=''") || { c: 0 };
  const noOwner = oneOf("SELECT COUNT(*) c FROM knowledge_entries WHERE kind='decision' AND COALESCE(TRIM(owner),'')=''") || { c: 0 };
  const notes = [];
  if (+noSource.c) notes.push(noSource.c + ' سطر بلا مصدر');
  if (+noFix.c) notes.push(noFix.c + ' خطأ بلا حل');
  if (+noOwner.c) notes.push(noOwner.c + ' قرار بلا صاحب');
  OA.logRun(def.key, t0, +all.c, 0, 'knowledge: ' + (+all.c) + ' سطر' + (notes.length ? ' — ' + notes.join(' · ') : ' — سليم'));
  return { scanned: +all.c, made: 0, notes: notes, error: null };
}

// ---------------------------------------------------------------- التسجيل
function permsOf(def) {
  if (!def.role || !M.ROLES[def.role]) throw new Error('دور غير معروف للوكيل ' + def.key + ': ' + def.role);
  for (const e of def.entities) {
    const ent = M.entities[e];
    if (!ent) throw new Error('كيان غير موجود للوكيل ' + def.key + ': ' + e);
    if (!ent.read.includes(def.role)) throw new Error('الدور ' + def.role + ' ملهوش قراءة على ' + e + ' (الوكيل ' + def.key + ')');
  }
  return { role: def.role, entities: def.entities.slice(), actions: ['read'] };
}

const CAPS = {
  employee: { day: 20, month: 200 },
  manager: { day: 40, month: 400 },
  exec: { day: 10, month: 100 },
  auditor: { day: 10, month: 100 },   // المدققون: نفس سقف التنفيذي (أمر محمد) — تقاريرهم لمحمد
  keeper: { day: 5, month: 50 }        // موظف الذاكرة: سقف منخفض — بيكتب سطور معرفة، مش اقتراحات تشغيل
};

let _registered = null;

function registerAll() {
  if (_registered) return _registered;
  const made = [], stopped = STOPPED.slice();
  const add = (def) => {
    const perms = permsOf(def);   // بيرمي لو الدور مش مقروء له الكيان — مفيش صلاحية مخترعة
    const full = Object.assign({}, def, {
      flag: 'agent_' + String(def.key).replace(/[^a-z0-9]+/gi, '_') + '_on',
      caps: CAPS[def.kind] || CAPS.employee,
      perms: perms,
      needs_review: def.kind === 'employee',
      reviewer: reviewerFor(def),
      route: def.route,
      what: def.what
    });
    OA.registerAgent(full, def.task || reviewPass);
    made.push(full);
  };

  // التنفيذيين الخمسة — بيراجعوا ويصعّدوا، مابينفذوش.
  for (const [b, v] of Object.entries(BLOCKS)) {
    add({ key: v.exec, name: 'تنفيذي ' + v.name, kind: 'exec', block: b, order: 900 + Object.keys(BLOCKS).indexOf(b),
      role: 'executive', entities: ['tasks', 'projects', 'operations', 'offers'], money: false,
      route: '/api/opsagents/suggestions',
      what: 'يراجع اقتراحات أقسام بلوكه ويصعّد، ويقفل اللي مرجعه اتغير. ماينفّذش ولا يصرف.',
      task: reviewPass });
  }
  // مسؤول التشغيل الوحيد (استثناء محمد: أكبر بلوك).
  add({ key: 'mgr.ops', name: 'مسؤول التشغيل', kind: 'manager', block: 'ops', order: 800,
    role: 'operations', entities: ['operations', 'offers', 'trucks'], money: false,
    route: '/api/opsagents/suggestions',
    what: 'يراجع اقتراحات وكلاء التشغيل الخمسة قبل ما تطلع لتنفيذي البلوك. ماينفّذش ولا يصرف.',
    task: reviewPass });

  for (const d of DEPTS) add(Object.assign({ kind: 'employee' }, d));
  for (const l of LINES) add(Object.assign({ kind: 'employee' }, l));

  // الستة مدققين: مدقق عام + مدقق لكل بلوك. قراءة بس (مفيش money)، وتقريرهم للمالك.
  // reviewer = null من reviewerFor (kind مش موظف ولا مسؤول) — يعني مفيش تنفيذي بيراجعهم ولا هما بيراجعوا حد.
  for (const a of AUDITORS) {
    add(Object.assign({
      kind: 'auditor', role: 'executive', entities: ['tasks', 'projects', 'operations', 'offers'],
      money: false, route: '/api/opsagents/suggestions', task: auditPass
    }, a));
  }

  // موظف الذاكرة: قراءة وكتابة على مخزن المعرفة بس. مفيش صلاحية كتابة على أي جدول شغل.
  add(Object.assign({
    kind: 'keeper', role: 'executive', entities: ['tasks', 'projects'], money: false,
    writes: ['knowledge_entries'], task: keeperTask
  }, KEEPER));

  _registered = { created: made.length, agents: made.map((x) => ({ key: x.key, name: x.name, kind: x.kind, block: x.block, route: x.route, money: !!x.money, flag: x.flag, caps: x.caps })), stopped };
  return _registered;
}

function report() {
  const r = registerAll();
  const on = r.agents.filter((a) => { try { return OA.isOn(a.key); } catch (e) { return false; } });
  return { created: r.created, running: on.length, stopped: r.stopped.length, agents: r.agents, stopped_list: r.stopped };
}

module.exports = { BLOCKS, DEPTS, LINES, STOPPED, AUDITORS, KEEPER, CAPS, record, recall, briefFor, knowledgeList, keeperTask, registerAll, report, reviewerOf, reviewerFor, reviewPass, auditPass, nudgeCycle, lineWhere, permsOf };
