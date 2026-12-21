'use strict';
// ============================================================================
// البند: «مهلة استجابة SLA وتصعيد» (SLA deadlines and escalation)
//
// فحص الاسم قبل البناء: «SLA» مش موجود في كود السيرفر (بس في حزم تطبيقات Flutter)، و«مهلة»
// موجودة في governance-docs/closedocs/server ككلام نصوص، وescalation.js تصعيد عام مش مربوط
// بمهلة نوع، وdueswatch.js تحصيلات، وclaims.deadline_alert_at تنبيه ميعاد مطالبة. مفيش
// **مهلة استجابة لكل نوع** ولا تصعيد تلقائي لما تعدي.
//
// اللي بيثبته الاختبار:
//   ١) المهل الافتراضية لكل نوع (عرض ٤٨ · نزاع ٢٤ · مطالبة ٧٢) وبتتزرع مرة واحدة.
//   ٢) الفحص بيلقط البنود من المصادر الحقيقية (عرض مرسل، مطالبة مفتوحة، نزاع جاري).
//   ٣) التصعيد بيحصل مرة واحدة بس، وبيتبعت لأدوار التصعيد.
//   ٤) البند بيتقفل لوحده لما حالته في مصدره تتغير — مفيش تنبيه على حاجة خلصت.
//   ٥) تعديل المهلة بإدارة/تنفيذي بس، وبعدد ساعات معقول.
//
//   node test/sla-escalation.test.js
// ============================================================================
const H = require('./_stubdb');
const env = H.install();
const D = env.D;
const { ok, done } = H.runner();

D.db.exec('CREATE TABLE offers (code TEXT PRIMARY KEY, status TEXT, updated_at TEXT, created_at TEXT, from_place TEXT, to_place TEXT)');
D.db.exec('CREATE TABLE claims (code TEXT PRIMARY KEY, status TEXT, created_at TEXT, incident TEXT, amount REAL)');
D.db.exec('CREATE TABLE dispute_runs (incident TEXT PRIMARY KEY, status TEXT, started_at TEXT, type TEXT)');

const now = Date.now();
const iso = (msAgo) => new Date(now - msAgo).toISOString();
D.db.prepare('INSERT INTO offers(code,status,updated_at,created_at,from_place,to_place) VALUES(?,?,?,?,?,?)').run('ORD-1', 'مرسل للعميل', iso(3600e3), iso(7200e3), 'الإسكندرية', 'القاهرة');
D.db.prepare('INSERT INTO claims(code,status,created_at,incident,amount) VALUES(?,?,?,?,?)').run('CLM-1', 'مفتوحة', iso(73 * 3600e3), 'حادث', 5000);
D.db.prepare('INSERT INTO dispute_runs(incident,status,started_at,type) VALUES(?,?,?,?)').run('INC-9', 'جارية', iso(30 * 3600e3), 'تلف');

const SLA = require('../sla');
const U = { username: 'admin1', role: 'admin' };

// ---------- ١: المهل ----------
const pol = SLA.policies();
const byKind = {}; for (const p of pol) byKind[p.kind] = p;
ok(pol.length === 3, 'ثلاث مهل: عرض · نزاع · مطالبة', pol.map((p) => p.kind));
ok(byKind['عرض'].hours === 48 && byKind['نزاع'].hours === 24 && byKind['مطالبة'].hours === 72, 'الساعات الافتراضية ٤٨/٢٤/٧٢', [byKind['عرض'].hours, byKind['نزاع'].hours, byKind['مطالبة'].hours]);
ok(byKind['عرض'].escalate_roles.includes('sales'), 'التصعيد بيروح لدور المبيعات في العروض', byKind['عرض'].escalate_roles);

// ---------- ٢: الفحص ----------
const s1 = SLA.scan(new Date(now).toISOString());
ok(s1.open === 3 && s1.added === 3, 'الفحص لقّط التلاتة من مصادرهم', s1);
const item = (k, c) => D.db.prepare('SELECT * FROM sla_items WHERE kind=? AND code=?').get(k, c);
const offerItem = item('عرض', 'ORD-1');
ok(!!offerItem && offerItem.state === 'مفتوح', 'العرض المرسل لسه في مهلته', offerItem && offerItem.state);
const offerDue = Date.parse(offerItem.due_at) - Date.parse(offerItem.anchor_at);
ok(Math.round(offerDue / 3600e3) === 48, 'موعد الاستحقاق = الإرسال + ٤٨ ساعة', Math.round(offerDue / 3600e3));
ok(item('مطالبة', 'CLM-1').state === 'متأخر', 'المطالبة المفتوحة من ٧٣ ساعة متأخرة (مهلة ٧٢)', item('مطالبة', 'CLM-1').state);
ok(item('نزاع', 'INC-9').state === 'متأخر', 'النزاع الجاري من ٣٠ ساعة متأخر (مهلة ٢٤)', item('نزاع', 'INC-9').state);

// ---------- ٣: التصعيد مرة واحدة ----------
const e1 = SLA.escalate(new Date(now).toISOString(), U);
ok(e1.escalated === 2, 'اتصعّد بندان (نزاع + مطالبة) مش التلاتة', e1.escalated);
ok(env.notes.filter((n) => /تصعيد/.test(String(n.n && n.n.title))).length === 2, 'تنبيهان اتبعتوا لأدوار التصعيد', env.notes.length);
const e2 = SLA.escalate(new Date(now).toISOString(), U);
ok(e2.escalated === 0, 'التصعيد مايتكررش لنفس البند', e2.escalated);
ok(item('نزاع', 'INC-9').state === 'مصعّد', 'حالة النزاع بقت «مصعّد»', item('نزاع', 'INC-9').state);
const lateRows = SLA.late(new Date(now).toISOString());
ok(lateRows.length === 2 && lateRows.every((r) => r.late === true), 'شاشة المتأخر فيها البندين', lateRows.map((r) => r.code));

// ---------- ٤: القفل التلقائي لما المصدر يتغير ----------
D.db.prepare("UPDATE offers SET status='تم الاتفاق' WHERE code='ORD-1'").run();
D.db.prepare("UPDATE claims SET status='مقفولة' WHERE code='CLM-1'").run();
const s2 = SLA.scan(new Date(now).toISOString());
ok(s2.closed === 2, 'البندين اللي اتقفلوا في مصدرهم اتقفلوا في المهل', s2.closed);
ok(item('عرض', 'ORD-1').state === 'مقفول' && item('مطالبة', 'CLM-1').state === 'مقفول', 'حالة البندين «مقفول»', [item('عرض', 'ORD-1').state, item('مطالبة', 'CLM-1').state]);
const e3 = SLA.escalate(new Date(now).toISOString(), U);
ok(e3.escalated === 0, 'مفيش تصعيد على بند مقفول', e3.escalated);

// ---------- ٥: تعديل المهلة ----------
let bad = null;
try { SLA.setPolicy('عرض', { hours: 0 }, U); } catch (e) { bad = e; }
ok(!!bad && bad.status === 400, 'مهلة صفر ساعة بتترفض', bad && bad.message);
let wrongRole = null;
try { SLA.setPolicy('عرض', { hours: 12 }, { username: 'ops', role: 'operations' }); } catch (e) { wrongRole = e; }
ok(!!wrongRole && wrongRole.status === 403, 'التشغيل مايعدلش المهل (403)', wrongRole && wrongRole.message);
const upd = SLA.setPolicy('عرض', { hours: 12 }, U);
ok(upd.hours === 12, 'الإدارة بتعدل المهلة', upd.hours);
D.db.prepare("UPDATE offers SET status='مرسل للعميل', updated_at=? WHERE code='ORD-1'").run(iso(3600e3));
SLA.scan(new Date(now).toISOString());
ok(Math.round((Date.parse(item('عرض', 'ORD-1').due_at) - Date.parse(item('عرض', 'ORD-1').anchor_at)) / 3600e3) === 12, 'المهلة الجديدة بتنعكس على البند المفتوح', item('عرض', 'ORD-1').due_at);

// ---------- منطق نقي ----------
ok(SLA.classify(new Date(now - 1000).toISOString(), new Date(now).toISOString()) === 'متأخر', 'classify: عدّى الموعد = متأخر');
ok(SLA.classify(new Date(now + 60000).toISOString(), new Date(now).toISOString()) === 'مفتوح', 'classify: لسه في الوقت = مفتوح');
ok(Math.round(SLA.hoursLeft(new Date(now + 7200e3).toISOString(), new Date(now).toISOString())) === 2, 'hoursLeft بيحسب الساعات المتبقية');
ok(SLA.addHours('2026-12-21T00:00:00Z', 48) === '2026-12-23T00:00:00.000Z', 'addHours بيضيف بالساعات صح', SLA.addHours('2026-12-21T00:00:00Z', 48));
done('sla-escalation');
