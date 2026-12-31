'use strict';
// ============================================================================
// CREDIT-APPROVAL-RULES — الآجل = موافقة تأخير مستحقات، مش حد ائتماني من ديزل.
//   مصدر القرار: محمد `289742350` «تم» على التصميم · `289714825` (كل طرف على الطلب يوافق) ·
//   `289720075` + `289721324` (الإدارة بس) · `289703626` (تعدّي الحد/المدة ⇒ منع).
//   الوحدة = الطلب · السقف = أقصر مدة · مفيش سجل ⇒ كاش · التمديد إصدار جديد · غطاء خارجي بلا مدة.
//   node test/credit-approval-rules.test.js
// ============================================================================
const H = require('./_evharness').boot('creditapproval');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'CREDIT-APPROVAL-RULES: ' + l, x);
const CA = require('../creditapproval');
const D = H.D;
const base = { offer: 'OF-CA1', client: 'CL-CA', currency: 'EGP', by: 'mgr1', role: 'admin', at: '2026-12-28T10:00:00.000Z' };

// ١) المحاسب ما يفتحش
let e1 = null; try { CA.open(D.db, Object.assign({}, base, { role: 'accountant', client_days: 30, parts: [{ role: 'مورد', code: 'SP-1', on_request: true, days: 30 }] }), {}); } catch (e) { e1 = e; }
H.ok(!!e1 && e1.status === 403 && e1.code === 'NOT_MANAGEMENT', 'المحاسب ما يفتحش الآجل (٤٠٣)', e1 && e1.code);

// ٢) مفيش موافقة طرف ⇒ كاش
let e2 = null; try { CA.open(D.db, Object.assign({}, base, { client_days: 30, parts: [{ role: 'مورد', code: 'SP-1', on_request: true, days: 0 }] }), {}); } catch (e) { e2 = e; }
H.ok(!!e2 && e2.code === 'PARTY_NOT_APPROVED', 'طرف على الطلب لسه ماوافقش ⇒ مفيش آجل', e2 && e2.code);
let e2b = null; try { CA.open(D.db, Object.assign({}, base, { client_days: 30, parts: [] }), {}); } catch (e) { e2b = e; }
H.ok(!!e2b && e2b.code === 'NO_PARTY', 'مفيش أي طرف على الطلب ⇒ كاش', e2b && e2b.code);

// ٣) مدة العميل > أقصر مدة ⇒ مرفوض بالرقم
let e3 = null; try { CA.open(D.db, Object.assign({}, base, { client_days: 45, parts: [{ role: 'مورد', code: 'SP-1', on_request: true, days: 30 }, { role: 'وكيل', code: 'AG-1', on_request: true, days: 20 }] }), {}); } catch (e) { e3 = e; }
H.ok(!!e3 && e3.code === 'CLIENT_DAYS_TOO_LONG' && e3.covered === 20, 'مدة العميل ٤٥ > أقصر موافقة (٢٠) ⇒ مرفوض', e3 && { code: e3.code, covered: e3.covered });

// ٤) مورد بس على الطلب: موافقة الوكيل مش مطلوبة
const r4 = CA.open(D.db, Object.assign({}, base, { offer: 'OF-CA2', client_days: 25, credit_amount: 5000, parts: [{ role: 'مورد', code: 'SP-1', on_request: true, days: 30 }] }), {});
H.ok(!!r4 && r4.status === CA.OPEN && Number(r4.client_days) === 25 && r4.agent === null, 'طلب بمورد بس ⇒ موافقة المورد كفاية', { st: r4.status, agent: r4.agent });

// ٥) الاتنين على الطلب ⇒ الاتنين لازم يوافقوا
let e5 = null; try { CA.open(D.db, Object.assign({}, base, { offer: 'OF-CA3', client_days: 10, parts: [{ role: 'مورد', code: 'SP-1', on_request: true, days: 30 }, { role: 'وكيل', code: 'AG-1', on_request: true, days: 0 }] }), {}); } catch (e) { e5 = e; }
H.ok(!!e5 && e5.code === 'PARTY_NOT_APPROVED' && /وكيل/.test(String(e5.missing)), 'طلب بمورد ووكيل: الوكيل اللي ماوافقش بيمنع', e5 && e5.missing);
const r5 = CA.open(D.db, Object.assign({}, base, { offer: 'OF-CA3', client_days: 20, parts: [{ role: 'مورد', code: 'SP-1', on_request: true, days: 30 }, { role: 'وكيل', code: 'AG-1', on_request: true, days: 20 }] }), {});
H.ok(!!r5 && Number(r5.supplier_days) === 30 && Number(r5.agent_days) === 20, 'الاتنين وافقوا: المدد متسجلة على الطلب', { s: r5.supplier_days, a: r5.agent_days });

// ٦) الاستحقاق + بوابة التاريخ والمبلغ
H.ok(CA.dueDateOf(r5) === '2027-01-17', 'تاريخ الاستحقاق = الفتح + مدة العميل', CA.dueDateOf(r5));
H.ok(CA.allowsTrip(r5, '2027-01-10', 1000).ok === true, 'نقلة داخل المدة ⇒ مسموحة');
H.ok(CA.allowsTrip(r5, '2027-02-01', 1000).why === 'PAST_DUE', 'نقلة بعد الاستحقاق ⇒ منع (PAST_DUE)');
const r6 = CA.open(D.db, Object.assign({}, base, { offer: 'OF-CA4', client_days: 30, credit_amount: 4000, parts: [{ role: 'مورد', code: 'SP-1', on_request: true, days: 30 }] }), {});
H.ok(CA.allowsTrip(r6, '2026-12-29', 4500).why === 'OVER_AMOUNT', 'نقلة أكبر من مبلغ الآجل ⇒ منع (OVER_AMOUNT)');
H.ok(CA.allowsTrip(r6, '2026-12-29', 4000).ok === true, 'نقلة في حدود المبلغ ⇒ مسموحة');

// ٧) مفيش سجل ⇒ كاش
H.ok(CA.activeFor(D.db, 'OF-NONE') === null, 'طلب مالوش سجل ⇒ كاش (activeFor = null)');
H.ok(CA.allowsTrip(null, '2026-12-29', 100).why === 'NO_APPROVAL', 'بدون سجل أي نقلة مرفوضة كآجل');

// ٨) التمديد = إصدار جديد والأصل بيتقفل
const ext = CA.extend(D.db, r4.id, { role: 'admin', client_days: 30, parts: [{ role: 'مورد', code: 'SP-1', on_request: true, days: 40 }] }, {});
H.ok(Number(ext.version) === 2 && Number(ext.extension_of) === Number(r4.id), 'التمديد إصدار جديد مربوط بالأصل', { v: ext.version, of: ext.extension_of });
H.ok(CA.row(D.db, r4.id).status === 'منتهي', 'الأصل بيتقفل عند التمديد');
H.ok(CA.activeFor(D.db, 'OF-CA2').id === ext.id, 'السجل النشط بقى الإصدار الجديد');

// ٩) الإلغاء ⇒ رجوع كاش
CA.cancel(D.db, ext.id, 'mgr1', 'العميل دفع كاش');
H.ok(CA.activeFor(D.db, 'OF-CA2') === null, 'بعد الإلغاء الطلب رجع كاش');
let e9 = null; try { CA.cancel(D.db, ext.id, 'mgr1'); } catch (e) { e9 = e; }
H.ok(!!e9 && e9.status === 400, 'إلغاء سجل ملغي تاني ⇒ ٤٠٠', e9 && e9.status);

// ١٠) الغطاء الخارجي: بيتسجل بلا مدة ومش بيدّي آجل
const ec = CA.addExternalCover(D.db, { offer: 'OF-CA5', kind: 'شركة تقسيط', company: 'تقسيط مصر', amount: 12000, currency: 'EGP', contract_no: 'C-77', by: 'mgr1' });
H.ok(!!ec && Number(ec.amount) === 12000 && ec.contract_no === 'C-77', 'الغطاء الخارجي بيتسجل بنوعه ومبلغه ورقم عقده', ec && { k: ec.kind, a: ec.amount });
H.ok(CA.activeFor(D.db, 'OF-CA5') === null, 'وجود غطاء خارجي لوحده ما بيعملش آجل عندنا (كاش)');

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
