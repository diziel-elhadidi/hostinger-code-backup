'use strict';
// ============================================================================
// المستندات الأصلية (قرار محمد ١٩ ديسمبر ٢٠٢٦): نوع الشحن (كوريير بعقد · بريد · صورة وواتساب وتوقيع إلكتروني)،
// رقم إرسالية، المسؤول عن الأصل من التسليم لحد الاستلام، ورسوم المستندات بند في فاتورة العميل تلقائي.
//   node test/odocs-1219.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const fs = require('node:fs'); const path = require('node:path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const O = require('../origdocs');
const SRC = R('origdocs.js'), CMP = R('compute.js'), SRV = R('server.js');

// ---- الأنواع ----
ok(O.METHODS.length === 3 && O.METHODS.includes('كوريير بعقد') && O.METHODS.includes('بريد') && O.METHODS.includes('صورة وواتساب وتوقيع إلكتروني'), 'الأنواع التلاتة موجودة');
ok(O.isPhysical('كوريير بعقد') === true && O.isPhysical('بريد') === true, 'الكوريير والبريد أصلي ورقي');
ok(O.isPhysical('صورة وواتساب وتوقيع إلكتروني') === false, 'الواتساب والتوقيع الإلكتروني مش ورقي');

// ---- التحقق ----
const t = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
ok(t(() => O.validate({ method: 'طيار', ref: 'A1', holder: 'منى' })) !== null, 'نوع شحن غير معروف مرفوض');
ok(/رقم الإرسالية إجباري/.test(t(() => O.validate({ method: 'كوريير بعقد', ref: '', holder: 'منى' })) || ''), 'الكوريير من غير رقم إرسالية مرفوض');
ok(t(() => O.validate({ method: 'بريد', ref: 'PO-99', holder: 'منى', state: 'ضاعت' })) !== null, 'حالة غير معروفة مرفوضة');
ok(t(() => O.validate({ method: 'صورة وواتساب وتوقيع إلكتروني', ref: '', holder: 'منى', state: 'مقفولة' })) === null, 'الرقمي من غير إرسالية مقبول');
ok(/اسم المسؤول/.test(t(() => O.validate({ method: 'بريد', ref: 'PO-1', holder: 'م' })) || ''), 'اسم المسؤول إجباري (٣ حروف)');

// ---- الرسوم ----
ok(O.feeFor('صورة وواتساب وتوقيع إلكتروني', { docs_courier_fee: 250 }) === 0, 'الرقمي مفيش عليه رسوم');
ok(O.feeFor('كوريير بعقد', { docs_courier_fee: 250 }) === 250, 'الكوريير عليه رسوم من الإعدادات');
ok(O.feeFor('بريد', { unload_papers_courier_cost: '180' }) === 180, 'البريد بياخد رسوم الإعداد القديم لو الجديد فاضي');
ok(O.STATES.includes('مع السائق') && O.STATES.includes('اتشحنت') && O.STATES.includes('اتستلمت'), 'سلسلة الحيازة كاملة');

// ---- الربط ----
ok(/odocs_method/.test(SRC) && /odocs_ref/.test(SRC) && /odocs_holder/.test(SRC) && /odocs_history/.test(SRC), 'حقول المستند والمسؤول والسجل موجودة');
ok(/c_docs_fee/.test(CMP) && /رسوم مستندات/.test(CMP), 'رسوم المستندات بند مستقل في كشف/فاتورة العميل');
ok(/require\('\.\/origdocs'\)\.route/.test(SRV), 'مسارات المستندات متوصلة في السيرفر');
ok(/fromOffer/.test(SRC), 'نوع الشحن والرسوم بيتنسخوا من الطلب على النقلة');
ok(/origdocs'\)\.fromOffer\(code/.test(SRV), 'النسخ بيحصل تلقائي عند فتح النقلة من الطلب');

console.log(fails ? `\nFAILED (${fails})` : '\nALL OK');
process.exit(fails ? 1 : 0);
