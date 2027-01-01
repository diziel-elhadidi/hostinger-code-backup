'use strict';
// ============================================================================
// البند: «طلب عروض صيانة من ورش متعددة» (Maintenance quotes from multiple workshops)
//
// فحص الاسم قبل البناء: «ورش» موجودة في maintorders.js (أمر صيانة: فتح ← تنفيذ ← اعتماد تكلفة ← قفل)،
// وtruckdefects.js، وcaracct.js، ومصروف العربية من البوابة. اللي مش موجود: طلب واحد على أكتر من
// ورشة، ولا مقارنة عروض، ولا اختيار مبني على المقارنة.
//
// اللي بيثبته الاختبار:
//   ١) طلب واحد بيفتح عرض لكل ورشة (ومفيش طلب من غير ورشة).
//   ٢) الترتيب بالأرخص، والأسرع معَلَّم، والعرض اللي لسه ماوصلش مايتقارنش.
//   ٣) الاختيار بيمر على أمر صيانة حقيقي (نفس مسار maintorders.create) — يعني التكلفة لسه
//      محتاجة اعتماد مالي بشري، ومفيش اختيار قبل ما العروض توصل.
//   ٤) باقي العروض بتتقفل «مرفوض»، والطلب بيتقفل، والإلغاء محتاج سبب.
//
//   node test/workshop-quotes.test.js
// ============================================================================
const H = require('./_stubdb');
const env = H.install();
const D = env.D;
const { ok, done } = H.runner();

// أمر الصيانة نفسه متغطي بمساره (maintorders.js) — هنا بنتحقق إن الاختيار بيدخل من نفس الباب
let moCall = null;
H.stub('../maintorders', { create: (b, u) => { moCall = { b, u }; return { code: 'MO-TEST-1', status: 'مفتوح', truck: b.truck, total_cost: (b.parts_cost || 0) + (b.labor_cost || 0) + (b.other_cost || 0) }; } });

D.db.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT, kind TEXT, approval TEXT)');
D.db.exec('CREATE TABLE trucks (code TEXT PRIMARY KEY, head_plate TEXT, type TEXT)');
D.db.prepare('INSERT INTO parties(code,name,kind,approval) VALUES(?,?,?,?)').run('SUP-W1', 'ورشة النيل', 'supplier', 'معتمد');
D.db.prepare('INSERT INTO trucks(code,head_plate,type) VALUES(?,?,?)').run('TR-77', 'س ص ع 777', 'تريلا فرش (سطحة)');

const WQ = require('../workshopquotes');
const OPS = { username: 'ops1', role: 'operations' };

// ---------- ١: فتح الطلب ----------
let noWs = null;
try { WQ.openRequest({ truck: 'TR-77', kind: 'فرامل' }, OPS); } catch (e) { noWs = e; }
ok(!!noWs && noWs.status === 400, 'طلب من غير ورشة بيترفض', noWs && noWs.message);
let badTruck = null;
try { WQ.openRequest({ truck: 'TR-000', kind: 'فرامل', workshops: ['SUP-W1'] }, OPS); } catch (e) { badTruck = e; }
ok(!!badTruck && badTruck.status === 400, 'عربية مش في الأسطول بتترفض', badTruck && badTruck.message);
const req = WQ.openRequest({ truck: 'TR-77', kind: 'فرامل', description: 'تغيير تيل فرامل', workshops: ['SUP-W1', 'ورشة الحرية'] }, OPS);
ok(/^WR-\d{4}$/.test(req.code) && req.quotes.length === 2, 'طلب واحد واتنين عرض (طرف مسجل + ورشة بالاسم)', [req.code, req.quotes.length]);
ok(req.quotes.every((q) => q.status === 'مطلوب'), 'العروض بتبدأ «مطلوب»', req.quotes.map((q) => q.status));
ok(env.notes.some((n) => /طلب عرض صيانة/.test(String(n.n && n.n.title))), 'الورشة المسجلة بتتنبه على الطلب');
const q1 = req.quotes[0].code, q2 = req.quotes[1].code;

// ---------- ٣ (جزء): مفيش اختيار قبل العروض ----------
let early = null;
try { WQ.select(req.code, { quote: q1 }, OPS); } catch (e) { early = e; }
ok(!!early && early.status === 400, 'الاختيار قبل وصول العروض بيترفض', early && early.message);

// ---------- ٢: تقديم العروض والترتيب ----------
let zero = null;
try { WQ.submit(req.code, { code: q1, parts_cost: 0, labor_cost: 0, other_cost: 0 }, OPS); } catch (e) { zero = e; }
ok(!!zero && zero.status === 400, 'عرض بإجمالي صفر بيترفض', zero && zero.message);
WQ.submit(req.code, { code: q1, parts_cost: 4000, labor_cost: 1500, other_cost: 0, lead_days: 2 }, OPS);
const afterTwo = WQ.submit(req.code, { code: q2, parts_cost: 3000, labor_cost: 2000, other_cost: 500, lead_days: 5 }, OPS);
const sorted = afterTwo.quotes;
ok(sorted.length === 2 && sorted[0].total === 5500 && sorted[1].total === 5500, 'الإجمالي = قطع + مصنعية + أخرى', sorted.map((q) => q.total));
const ranked = WQ.rankQuotes([
  { code: 'A', status: 'مستلم', parts_cost: 4000, labor_cost: 1500, lead_days: 2 },
  { code: 'B', status: 'مستلم', parts_cost: 3000, labor_cost: 2000, other_cost: 500, lead_days: 5 },
  { code: 'C', status: 'مستلم', parts_cost: 4000, labor_cost: 1000, lead_days: 1 },
  { code: 'D', status: 'مطلوب' },
]);
ok(ranked[0].code === 'C' && ranked[0].is_cheapest === true, 'الأرخص أول واحد ومعَلَّم', [ranked[0].code, ranked[0].is_cheapest]);
ok(ranked[0].is_fastest === true, 'الأسرع معَلَّم (نفس العرض)', ranked[0].is_fastest);
ok(ranked[3].code === 'D' && ranked[3].rank === null, 'العرض اللي ماوصلش بينزل آخر القايمة من غير ترتيب', [ranked[3].code, ranked[3].rank]);
ok(ranked.filter((q) => q.is_cheapest).length === 1, 'معَلَّم أرخص واحد بس');

// ---------- ٣+٤: الاختيار بيدخل أمر صيانة ----------
const chosen = WQ.select(req.code, { quote: q2, reason: 'أرخص إجمالي وأقرب' }, OPS);
ok(!!moCall && moCall.b.truck === 'TR-77' && moCall.b.vendor === null && moCall.b.vendor_name === 'ورشة الحرية', 'أمر الصيانة اتفتح من نفس مسار maintorders بالأرقام المختارة', moCall && moCall.b);
ok(moCall.b.parts_cost === 3000 && moCall.b.labor_cost === 2000 && moCall.b.other_cost === 500, 'التكاليف المختارة انتقلت لأمر الصيانة بالحرف', moCall && [moCall.b.parts_cost, moCall.b.labor_cost, moCall.b.other_cost]);
ok(chosen.maint_order.code === 'MO-TEST-1' && chosen.request.status === 'مقفول', 'الطلب بيتقفل على أمر صيانة', [chosen.maint_order.code, chosen.request.status]);
const afterSelect = WQ.card(req.code);
ok(afterSelect.quotes.find((q) => q.code === q2).status === 'مختار', 'العرض المختار «مختار»', afterSelect.quotes.map((q) => [q.code, q.status]));
ok(afterSelect.quotes.find((q) => q.code === q1).status === 'مرفوض', 'باقي العروض «مرفوض»', afterSelect.quotes.map((q) => [q.code, q.status]));
let twice = null;
try { WQ.select(req.code, { quote: q1 }, OPS); } catch (e) { twice = e; }
ok(!!twice && twice.status === 400, 'مفيش اختيار تاني بعد ما الطلب يتقفل', twice && twice.message);

// ---------- الإلغاء ----------
const r2 = WQ.openRequest({ truck: 'TR-77', kind: 'كهرباء', workshops: ['SUP-W1'] }, OPS);
let noWhy = null;
try { WQ.cancel(r2.code, {}, OPS); } catch (e) { noWhy = e; }
ok(!!noWhy && noWhy.status === 400, 'الإلغاء من غير سبب بيترفض', noWhy && noWhy.message);
const cancelled = WQ.cancel(r2.code, { reason: 'العربية خرجت من الخدمة' }, OPS);
ok(cancelled.status === 'ملغي', 'الإلغاء بيسجل السبب ويقفل الطلب', cancelled.status);
let wrongRole = null;
try { WQ.openRequest({ truck: 'TR-77', workshops: ['SUP-W1'] }, { username: 'x', role: 'sales' }); } catch (e) { wrongRole = e; }
ok(!!wrongRole && wrongRole.status === 403, 'المبيعات مايفتحش طلب عروض ورش (403)', wrongRole && wrongRole.message);
done('workshop-quotes');
