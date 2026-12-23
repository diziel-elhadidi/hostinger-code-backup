'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// test/capacity.test.js — الطاقة الاستيعابية والحجز (capacity.js) على المخطط الحقيقي.
//
// 2026-12-21 (أمر main بعد تقرير دليل السلوك): النسخة القديمة كانت بتبني جداول مصنوعة
// بأعمدة مش موجودة في النظام (operations.from_place / operations.client) وnoTest: () => ''
// بيخفي عيب الـalias — يعني كانت بتثبت كود على مخطط مش موجود.
// النسخة دي بتشتغل على قاعدة حقيقية بمخطط schema.sql الكامل، والإدخال صفوف في
// جداول operations/offers/trucks/parties نفسها، والأرقام محسوبة بالإيد.
//
//   node test/capacity.test.js
// ============================================================================
const H = require('./_evharness').boot('cap-unit');
const { ok, ins, db } = H;
const C = require('../capacity');

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
const MONTH = TODAY.slice(0, 7);
const addD = (n) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };   // بالتوقيت المحلي — مش UTC
const YD = addD(-1);

// ---------- إدخال حقيقي ----------
ins('parties', { code: 'EV-C1', name: 'شركة أ', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'EV-C2', name: 'شركة ب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'EV-S1', name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T1', head_plate: 'EV-T1', status: 'متاحة', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T2', head_plate: 'EV-T2', status: 'متاحة', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T3', head_plate: 'EV-T3', status: 'متاحة', tons: 30, base_place: 'طنطا', work_areas: 'الغربية', type: 'فرش', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T4', head_plate: 'EV-T4', status: 'في عملية', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'EV-OF1', date: TODAY, client: 'EV-C1', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'EV-OF2', date: TODAY, client: 'EV-C2', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'EV-OP1', offer: 'EV-OF1', truck: 'EV-T1', status: 'تم التسليم', start_date: YD, delivery_date: YD, on_time: 'نعم', c_rate: 1000, s_rate: 800, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: 0, settled: 'لا' });
ins('operations', { code: 'EV-OP2', offer: 'EV-OF2', truck: 'EV-T2', status: 'جاري التنفيذ', start_date: TODAY, delivery_date: '', on_time: '', c_rate: 1000, s_rate: 800, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: 0, settled: 'لا' });

const admin = { username: 'ev-admin', name: 'ev-admin', role: 'admin' };

// ---------- CAP-1/2/3/4: التغطية والتوقّع والفجوة والتنبيه ----------
C.saveForecast({ route: 'القاهرة → الإسكندرية', period: MONTH, expected: 5, note: 'متعاقد عليه' }, admin);
const r = C.routes(MONTH, TODAY);
ok('عدد العربيات = ٤', r.trucks_total === 4, r.trucks_total);
// المتاح النهاردة: EV-T1 (شغلها خلص امبارح) و EV-T3 (طنطا) — EV-T2 عليها نقلة جارية و EV-T4 في عملية
ok('عربيات متاحة النهاردة = ٢', r.available_total === 2, r.available_total);
const cairo = r.routes.find((x) => x.route === 'القاهرة → الإسكندرية');
ok('الخط المتوقع ظاهر', !!cairo, JSON.stringify(r.routes.map((x) => x.route)));
ok('CAP-1 العرض على الخط = ١ (EV-T1 متاحة في القاهرة)', cairo && cairo.supply === 1, cairo && JSON.stringify({ supply: cairo.supply, pool: cairo.pool }));
ok('نطاق العرض من منطقة الخط', cairo && cairo.scope === 'منطقة الخط', cairo && cairo.scope);
ok('CAP-2 الطلب المتوقع من التوقّع = ٥', cairo && cairo.expected === 5 && cairo.basis === 'مسجّل', cairo && JSON.stringify({ expected: cairo.expected, basis: cairo.basis }));
ok('CAP-3 الفجوة = ١ − ٥ = −٤', cairo && cairo.gap === -4, cairo && cairo.gap);
const al = (r.alerts || []).find((x) => x.route === 'القاهرة → الإسكندرية');
ok('CAP-4 تنبيه نقص تغطية بمستوى تحذير', al && al.level === 'warn' && al.gap === -4, al && JSON.stringify({ level: al.level, gap: al.gap }));
// خط من التاريخ الفعلي: النقلة بتاعة شركة ب على القاهرة → أسيوط
const asyut = r.routes.find((x) => x.route === 'القاهرة → أسيوط');
ok('خط النقلة الفعلية اتجمع على خطه من العرض (مش «? → ?»)', !!asyut && !r.routes.some((x) => String(x.route).startsWith('?')), JSON.stringify(r.routes.map((x) => x.route)));
ok('الطلب المتوقع على خط من غير توقّع > ٠', asyut && asyut.expected > 0, asyut && JSON.stringify({ expected: asyut.expected, basis: asyut.basis }));

// ---------- CAP-5: التوزيع بين العملاء ----------
const a5 = C.allocation(MONTH);
ok('إجمالي النقلات = ٢', a5.totals.ops === 2, a5.totals.ops);
ok('عدد العملاء = ٢', a5.totals.clients === 2, a5.totals.clients);
const c1 = a5.clients.find((x) => x.client === 'شركة أ');
ok('العميل الأول بنقلة واحدة وإيراده ٢٠٠٠٠', !!c1 && c1.ops === 1 && c1.revenue === 20000, c1 && JSON.stringify({ ops: c1.ops, revenue: c1.revenue }));
ok('مفيش صف «—» في التوزيع', !a5.clients.some((x) => String(x.client) === '—'), JSON.stringify(a5.clients.map((x) => x.client)));
ok('التركّز = ٥٠٪ (أكبر عميل من نقلتين)', a5.concentration === 50, a5.concentration);

// ---------- CAP-7: الحجز ----------
const availBefore = C.routes(MONTH, addD(1)).available_total;
ok('المتاح يوم بكرة قبل أي حجز = ٣', availBefore === 3, availBefore);
const rv = C.reserve({ truck: 'EV-T3', route: 'طنطا → المنصورة', from_date: addD(1), to_date: addD(2) }, admin);
ok('حجز عربية متاحة', rv.ok === true && rv.code === 'RS-001', JSON.stringify(rv));
const err1 = (() => { try { C.reserve({ truck: 'EV-T3', from_date: addD(2), to_date: addD(3) }, admin); return null; } catch (e) { return e.message; } })();
ok('حجز متعارض مرفوض', !!err1 && /محجوزة بالفعل/.test(err1), err1);
const err2 = (() => { try { C.reserve({ truck: 'EV-T2', from_date: TODAY, to_date: TODAY }, admin); return null; } catch (e) { return e.message; } })();
ok('حجز عربية عليها نقلة مرفوض', !!err2 && /عليها نقلة/.test(err2), err2);
const err3 = (() => { try { C.reserve({ truck: 'EV-T3', from_date: addD(40), to_date: addD(41) }, admin); return null; } catch (e) { return e.message; } })();
ok('حجز خارج مدى الحجز المسبق مرفوض', !!err3 && /الحجز المسبق/.test(err3), err3);
const err4 = (() => { try { C.reserve({ truck: 'EV-T9', from_date: addD(1), to_date: addD(1) }, admin); return null; } catch (e) { return e.message; } })();
ok('حجز عربية غير موجودة مرفوض', !!err4 && /غير موجودة/.test(err4), err4);
// المتاح يوم الحجز: EV-T1 و EV-T2 و EV-T3 (شغل EV-T2 النهاردة بس) = ٣ → بعد حجز EV-T3 = ٢
const r2 = C.routes(MONTH, addD(1));
ok('بعد الحجز: المتاح نزل لواحد أقل (٢)', r2.available_total === 2, r2.available_total);
const cx = C.cancelReservation('RS-001', admin);
ok('إلغاء الحجز', cx && cx.status === 'ملغي', JSON.stringify(cx));
const r3 = C.routes(MONTH, addD(1));
ok('بعد الإلغاء: العربية رجعت (٣)', r3.available_total === 3, r3.available_total);
ok('إلغاء حجز غير موجود = null', C.cancelReservation('RS-999') === null, 'ok');

// ---------- CAP-8: تقرير استخدام الأسطول ----------
const fl = C.fleet(MONTH);
ok('أيام الشهر = عدد أيام الشهر', fl.days === new Date(+MONTH.slice(0, 4), +MONTH.slice(5, 7), 0).getDate(), fl.days);
ok('عدد العربيات = ٤', fl.trucks === 4, fl.trucks);
ok('عربيات اشتغلت = ٢', fl.used === 2, fl.used);
ok('عربيات بلا نقلات الشهر = ٢ (EV-T3 و EV-T4)', fl.idle_count === 2, fl.idle_count);
const t1 = fl.rows.find((x) => x.code === 'EV-T1');
ok('EV-T1 شغالة يوم واحد وهامشها ٤٠٠٠', t1 && t1.busy_days === 1 && t1.margin === 4000, t1 && JSON.stringify({ busy_days: t1.busy_days, margin: t1.margin }));
ok('تقرير بالنوع: نوعين', fl.by_type.length === 2, JSON.stringify(fl.by_type.map((x) => x.type)));

H.done('capacity unit · ' + MONTH);
