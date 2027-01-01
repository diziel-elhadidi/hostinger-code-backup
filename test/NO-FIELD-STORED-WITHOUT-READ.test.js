'use strict';
// ============================================================================
// NO-FIELD-STORED-WITHOUT-READ — القاعدة مش القايمة
//
// أي حقل في PORTAL_FIELDS_CREATE (اللي العميل بيكتبه من POST) لازم يكون ظاهر في رد
// الطلب (requestView). الحارس ده بيستخرج القايمتين من المصدر نفسه، فمش محتاج حد يفتكر
// يضيف اسم حقل جديد — العمود الجديد بيقع هنا تلقائي.
//
// بيقبل المتداخل: pay_method راجعة في pay.method · permit_no في permit.no.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) الحقول اللي العميل بيكتبها
const i = SRC.indexOf('const PORTAL_FIELDS_CREATE = new Set([');
const j = SRC.indexOf(']);', i);
const WRITE = new Set((SRC.slice(i, j).match(/'([a-z0-9_]+)'/g) || []).map((x) => x.replace(/'/g, '')));
ok(WRITE.size > 50, '١) قايمة حقول الإنشاء اتقرت', WRITE.size);

// ٢) مفاتيح الرد
const a = SRC.indexOf('function requestView(');
const b = SRC.indexOf('\nfunction ', a + 10);
const VIEW = SRC.slice(a, b);
const READ = new Set((VIEW.match(/([A-Za-z_][A-Za-z0-9_]*)\s*:/g) || []).map((x) => x.replace(/\s*:$/, '')));
ok(READ.size > 20, '٢) مفاتيح الرد اتقرت', READ.size);

// ٣) الفرق — مع قبول المتداخل (pay_method ⇒ method · permit_no ⇒ no)
// مستثنى **بقرار مكتوب**، مش بسكوت: التلاتة دول أعلام سيرفر (قبول السعر · إقرار الشروط ·
// نوع الائتمان) — العميل بيبعتها كإقرار، والسيرفر هو اللي بيحسمها، وإرجاعها كأنها قيمة
// متفق عليها بيدّي إحساس غلط. أي استثناء تاني لازم يتكتب هنا بمبرره.
const INTERNAL = new Set(['price_accepted', 'terms_ack', 'credit_kind']);
const missing = [...WRITE].filter((k) => !INTERNAL.has(k) && !READ.has(k) && !READ.has(k.replace(/^(pay|permit|det)_/, ''))).sort();
ok(missing.length === 0, '٣) كل حقل بيتكتب من POST راجع في GET', missing);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
