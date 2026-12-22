'use strict';
// ============================================================================
// البند: «لوحة أحمال للملاك» (Load board for owners)
//
// فحص الاسم قبل البناء (مش بالمعرّف): «حمل متاح» / «لوحة أحمال» / «أحمال متاحة» مش موجودين في
// الكود خالص. اللي موجود بالاسم التاني: الطلبات (offers) بتنشر للموردين بحقل market، والعقود
// المفتوحة (opencontracts.js)، وبوابة المالك (portal.js). مفيش كيان «حمل متاح» ولا فلترة على
// عربيات المالك ولا مسار «خد الحمل» بموافقة.
//
// اللي بيثبته الاختبار:
//   ١) المالك مايشوفش حمل مش مطابق لعربيته (نوع/جسم/حمولة)، وحمل عربية تانية مش بيظهر.
//   ٢) حمولة عربية غير مسجلة = مش مطابقة (مفيش تخمين).
//   ٣) «خد الحمل» مابيعملش طلب: بيعمل طلب موافقة معلّق + إشعار للأوبريشن.
//   ٤) الموافقة هي اللي بتفتح الطلب من المسار المركزي (offers) بحالة «جديد» — مش بتتخطى الدورة.
//   ٥) طرف مش مالك (عميل) مايوصّلش للوحة، والمالك مايقدرش ياخد حمل بعربية مش بتاعته.
//
//   node test/loadboard-owner-loads.test.js
// ============================================================================
const H = require('./_stubdb');
const env = H.install();
const D = env.D;
const { ok, done } = H.runner();

// TEST-EDIT-CITES-DECISION: 2f7b6af1 — loadboard.js بقى يقرا parties.type بدل kind (المخطط الحقيقي مفيهوش kind).
// 2026-12-22: الجدول الحقيقي فيه type مش kind — الجدول الوهمي هنا كان بيخترع عمود مش موجود في الإنتاج
D.db.exec(`CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT, type TEXT, approval TEXT, status TEXT)`);
D.db.exec(`CREATE TABLE trucks (code TEXT PRIMARY KEY, head_plate TEXT, type TEXT, body_type TEXT, tons REAL, payload_tons REAL, status TEXT, approval TEXT, supplier TEXT, owner1 TEXT, owner2 TEXT)`);
const P = (c, n, k, a) => D.db.prepare('INSERT INTO parties(code,name,type,approval,status) VALUES(?,?,?,?,?)').run(c, n, k, a || 'قيد المراجعة', 'نشط');
P('OWN-1', 'مالك أول', 'مالك فرد', 'معتمد');
P('OWN-2', 'مالك تاني', 'مالك فرد', 'معتمد');
P('CLI-1', 'عميل', 'عميل مباشر', 'معتمد');
const T = (c, plate, type, body, tons, payload, status, appr, owner) => D.db.prepare('INSERT INTO trucks(code,head_plate,type,body_type,tons,payload_tons,status,approval,supplier,owner1,owner2) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(c, plate, type, body, tons, payload, status, appr, null, owner, null);
T('TR-1', 'أ ب ج 123', 'تريلا فرش (سطحة)', 'فرش', 30, 30, 'متاحة', 'معتمد', 'OWN-1');
T('TR-2', 'د ه و 456', 'تريلا مبردة', 'براد', 25, 25, 'متاحة', 'معتمد', 'OWN-2');
T('TR-3', 'ز ح ط 789', 'تريلا فرش (سطحة)', 'فرش', null, null, 'متاحة', 'معتمد', 'OWN-1');   // حمولة غير مسجلة
T('TR-4', 'ي ك ل 000', 'تريلا فرش (سطحة)', 'فرش', 30, 30, 'مشغولة', 'معتمد', 'OWN-1');     // مش متاحة

const LB = require('../loadboard');

// ---------- ١+٢: الفلترة على عربيات المالك ----------
const load = LB.create({ from_place: 'الإسكندرية', to_place: 'القاهرة', cargo: 'حديد', tons: 25, price: 15000, truck_type: 'تريلا فرش (سطحة)', ready_at: '2026-12-22' }, { username: 'ops1', role: 'operations' });
ok(!!load && /^LD-\d{4}$/.test(load.code), 'نشر الحمل بيرجّع كود LD-####', load && load.code);
const mineA = LB.boardFor('OWN-1');
ok(mineA.length === 1 && mineA[0].code === load.code, 'مالك ١ بيشوف الحمل (عربيته مطابقة)', mineA.map((x) => x.code));
ok(Array.isArray(mineA[0].matching_trucks) && mineA[0].matching_trucks.length === 1 && mineA[0].matching_trucks[0] === 'TR-1', 'المطابقة بتسمّي العربية المطابقة بس (TR-3 مش مطابقة)', mineA[0].matching_trucks);
const mineB = LB.boardFor('OWN-2');
ok(mineB.length === 0, 'مالك ٢ مايشوفش الحمل — نوع عربيته مختلف', mineB.map((x) => x.code));

const unknownCap = LB.matchTruck({ tons: 25, truck_type: 'تريلا فرش (سطحة)' }, { code: 'TR-3', type: 'تريلا فرش (سطحة)', status: 'متاحة', approval: 'معتمد', payload_tons: null, tons: null });
ok(unknownCap.ok === false && unknownCap.why.join('|').includes('غير مسجلة'), 'حمولة غير مسجلة = مش مطابقة', unknownCap.why);
const busy = LB.matchTruck({ tons: 25 }, { code: 'TR-4', type: 'تريلا فرش (سطحة)', status: 'مشغولة', approval: 'معتمد', payload_tons: 30 });
ok(busy.ok === false && busy.why.join('|').includes('مش متاحة'), 'عربية مش متاحة = مش مطابقة', busy.why);
const notApproved = LB.matchTruck({ tons: 25 }, { code: 'TR-5', type: 'تريلا فرش (سطحة)', status: 'متاحة', approval: 'قيد المراجعة', payload_tons: 30 });
ok(notApproved.ok === false, 'عربية مش معتمدة = مش مطابقة', notApproved.why);

// ---------- ٥: طرف مش مالك مايوصّلش للوحة ----------
let thrown = null;
try { LB.boardFor('CLI-1'); } catch (e) { thrown = e; }
ok(!!thrown && thrown.status === 403, 'العميل مايفتحش لوحة أحمال الملاك (403)', thrown && thrown.message);

// ---------- ٣: «خد الحمل» = طلب موافقة، مش طلب نقل ----------
let denied = null;
try { LB.claim(load.code, 'OWN-1', { truck: 'TR-2' }, { username: 'owner1', role: 'portal' }); } catch (e) { denied = e; }
ok(!!denied && denied.status === 403, 'المالك ماياخدش الحمل بعربية مش بتاعته (403)', denied && denied.message);
const offersBefore = env.inserts.filter((x) => x.entity === 'offers').length;
const claim = LB.claim(load.code, 'OWN-1', { truck: 'TR-1' }, { username: 'owner1', role: 'portal' });
ok(!!claim && /^LC-\d{4}$/.test(claim.code) && claim.status === 'بانتظار الموافقة', 'الأخذ بيعمل طلب معلّق (LC-####)', claim && [claim.code, claim.status]);
ok(env.inserts.filter((x) => x.entity === 'offers').length === offersBefore, 'الأخذ نفسه مابيفتحش طلب نقل — لسه بانتظار الموافقة');
ok(env.notes.some((n) => /طلب أخذ حمل/.test(String(n.n && n.n.title))), 'الأوبريشن بيتنبه على طلب الأخذ', env.notes.map((n) => n.n && n.n.title).slice(-3));
let dup = null;
try { LB.claim(load.code, 'OWN-1', { truck: 'TR-1' }, { username: 'owner1', role: 'portal' }); } catch (e) { dup = e; }
ok(!!dup && dup.status === 400, 'مفيش طلبين مفتوحين لنفس المالك على نفس الحمل', dup && dup.message);

// ---------- ٤: الموافقة بتفتح الطلب من المسار المركزي ----------
let wrongRole = null;
try { LB.decide(claim.code, 'approve', {}, { username: 'x', role: 'accountant' }); } catch (e) { wrongRole = e; }
ok(!!wrongRole && wrongRole.status === 403, 'غير الأوبريشن مايقبلش الطلب (403)', wrongRole && wrongRole.message);
const decided = LB.decide(claim.code, 'approve', {}, { username: 'ops1', role: 'operations' });
ok(decided.status === 'مقبول' && /^ORD-STUB-/.test(String(decided.offer)), 'الموافقة بتعمل طلب نقل وتربطه بالطلب المعلّق', [decided.status, decided.offer]);
const offerRow = env.inserts.find((x) => x.entity === 'offers' && x.code === decided.offer);
ok(!!offerRow && offerRow.row.status === 'جديد', 'الطلب الجديد بحالة «جديد» — بيدخل دورة الموافقة العادية', offerRow && offerRow.row.status);
ok(!!offerRow && String(offerRow.row.notes || '').includes(load.code), 'الطلب بيشاور على كود الحمل', offerRow && offerRow.row.notes);
ok(!!offerRow && offerRow.row.calc === 'بالوزن (طن)' && offerRow.row.unit === 'طن', 'الطلب جاهز بحساب الوزن والوحدة (مش فاضي)', offerRow && [offerRow.row.calc, offerRow.row.unit]);
ok(LB.get(load.code).status === 'مقفول', 'الحمل بيتقفل لما عدد العريات المطلوبة تتغطى', LB.get(load.code).status);

// ---------- المسارات: بوابة المالك ----------
const sent = [];
const ctx = (p, method, u, body) => ({ p, method, u, url: new URL('http://x/'), res: {}, readBody: async () => (body || {}), send: (res, code, b) => sent.push({ code, b }) });
(async () => {
  const r1 = await LB.route(ctx(['load-board', 'mine'], 'GET', { id: 9, role: 'portal', party: 'OWN-2' }));
  ok(r1 === true && sent.length === 1 && Array.isArray(sent[0].b.rows) && sent[0].b.rows.length === 0, 'شاشة المالك بترجع صفر أحمال لمالك ٢', sent[0] && sent[0].b && sent[0].b.rows && sent[0].b.rows.length);
  let staffDenied = null;
  try { await LB.route(ctx(['load-board', 'mine'], 'GET', { id: 1, role: 'sales' })); } catch (e) { staffDenied = e; }
  ok(!!staffDenied && staffDenied.status === 403, 'مسار «الأحمال بتاعتي» لبوابة المالك بس', staffDenied && staffDenied.message);
  let badPublish = null;
  try { LB.create({ to_place: 'القاهرة', tons: 10 }, { username: 'ops1', role: 'operations' }); } catch (e) { badPublish = e; }
  ok(!!badPublish && badPublish.status === 400, 'نشر حمل من غير مكان تحميل بيترفض', badPublish && badPublish.message);
  done('loadboard-owner-loads');
})();
