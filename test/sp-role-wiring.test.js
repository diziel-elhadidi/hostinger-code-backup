'use strict';
// ============================================================================
// test/sp-role-wiring.test.js — ٢٨ ديسمبر ٢٠٢٦
// فحص الربط: إن مسارات quotes.js وportal.js بقت فعلاً على مزود الخدمة الجديد
// (parties.supplier_class='خدمة')، مش على صف «المورد» القديم.
//
// المنطق نفسه متقاس بالكود في test/sp-role-separation.test.cjs. الملف ده بيقيس
// الحاجة التانية: إن الملفات اللي بتتنفذ على السيرفر فعلاً بتستدعي المنطق ده —
// عشان مايحصلش إن الدالة تتصلح والمسار يفضل على الشرط القديم (زي عيب 21fcb1c5).
//
//   node test/sp-role-wiring.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PARTYROLES = read('partyroles.js');
const QUOTES = read('quotes.js');
const PORTAL = read('portal.js');
const SCHEMA = read('schema.sql');
const SPS = read('providerscope.js');

// ---- ١) المصفوفة: صف مستقل لمزود الخدمة، وكله ممنوع ما عدا الخريطة ----
const rowM = PARTYROLES.match(/service_provider:\s*\{([^}]*)\}/);
ok(!!rowM, 'partyroles.js: صف service_provider موجود في MATRIX');
const row = rowM ? rowM[1] : '';
for (const k of ['approve_shipment', 'finance_read', 'accountant', 'quote', 'fleet', 'fuel_wallet', 'offers', 'request']) {
  ok(new RegExp(k + ':\\s*false').test(row), 'partyroles.js: service_provider.' + k + ' = false');
}
ok(/service_provider:\s*\{[^}]*map:\s*true/.test(PARTYROLES), 'partyroles.js: service_provider.map = true');
ok(/service_provider:\s*\{\s*ar:\s*'مزود خدمة'/.test(PARTYROLES), 'partyroles.js: اسم الدور في ROLE_LABELS');
ok(/accounts:\s*\{[^}]*service_provider:\s*true/.test(PARTYROLES), 'partyroles.js: accounts مسموحة لمزود الخدمة (كشفه هو) زي المورد — والمنح صريح في permsFor');
ok(/kindOfParty\s*=\s*\(type, supplierClass\)/.test(PARTYROLES), 'partyroles.js: kindOfParty بتقرا supplier_class');
ok(/partyRoleOf\(p\)[^\n]*kindOfParty\(p\.type, p\.supplier_class\)/.test(PARTYROLES), 'partyroles.js: partyRoleOf بتمرّر supplier_class');

// ---- ٢) سوق النقل: okSupplier وjoinMarket ----
ok(/const okSupplier = \(sp\) => !!sp && require\('\.\/providerscope'\)\.isCarrierSupplier\(sp\)/.test(QUOTES), 'quotes.js: okSupplier بيستثني مزود الخدمة (isCarrierSupplier)');
ok(!/sp\.type === 'مورد' && AP\.isApproved\(sp\)/.test(QUOTES), 'quotes.js: الشرط القديم (نوع مورد بس) اتشال من okSupplier');
const jm = QUOTES.slice(QUOTES.indexOf('function joinMarket'), QUOTES.indexOf('function joinMarket') + 700);
ok(/isServiceProvider\(sp\)\)\s*return;/.test(jm), 'quotes.js: joinMarket بيخرج على مزود الخدمة قبل أي إدراج في supplier_quotes');
ok(jm.indexOf('isServiceProvider') < jm.indexOf('supplier_quotes'), 'quotes.js: استثناء المزود قبل أي كتابة طلب عرض سعر');
ok(/if \(!LG\.carrier\(sp\)\.ok\) return;/.test(jm), 'quotes.js: بوابة رخصة النقل (بند 526) لسه شغالة للمورد الناقل');

// ---- ٣) البوابة: التصنيف من مصدر واحد ----
ok(/const kindOf = \(p\) => require\('\.\/partyroles'\)\.kindOfParty\(p\.type, p\.supplier_class\)/.test(PORTAL), 'portal.js: kindOf بقت على partyroles.kindOfParty');
ok(/const SPS = require\('\.\/providerscope'\)/.test(PORTAL), 'portal.js: providerscope متطلّب في أول الملف');

// ---- ٤) البوابة: كل نطاق عربية بيمر من truckInScope ----
const uses = (PORTAL.match(/SPS\.truckInScope/g) || []).length;
ok(uses >= 10, 'portal.js: كل مسارات العربية بقت على SPS.truckInScope (' + uses + ' استخدام)');
ok(!/kind === 'supplier' \? t\.supplier ===/.test(PORTAL), 'portal.js: مفيش مقارنة مباشرة بـt.supplier === لسه في نطاق العربية');
ok(!/kind === 'supplier' \? tk\.supplier ===/.test(PORTAL), 'portal.js: مفيش مقارنة مباشرة بـtk.supplier === لسه');
ok(/const LK_MINE = \(c, party, kind\) => \(t\) => !!t && SPS\.truckInScope\(kind, party, t\)/.test(PORTAL), 'portal.js: LK_MINE على truckInScope');

// ---- ٥) البوابة: مزود الخدمة داخل في شاشة العربيات، وخارج الرحلات والفلوس ----
ok(/kind === 'supplier' \|\| kind === 'owner' \|\| kind === 'service_provider'\) out\.trucks = c\.R\.trucks\.filter\(t => SPS\.truckInScope/.test(PORTAL), 'portal.js: شاشة العربيات بتفتح لمزود الخدمة بعربياته المربوطة');
ok(/const mineOps = \(c, code, kind\) => kind === 'service_provider' \? \[\] :/.test(PORTAL), 'portal.js: مزود الخدمة مالوش نقلات (mineOps = [])');
ok(/if \(kind === 'service_provider'\) return \{ rows: \[\], month_total: 0, total: 0, count: 0 \};/.test(PORTAL), 'portal.js: مصروفات العربية مقفولة على مزود الخدمة (فلوس صاحب العربية)');
ok(/\(kind === 'supplier' \|\| kind === 'service_provider'\) && !x\.perms\.fleet/.test(PORTAL), 'portal.js: تسجيل مصروف عربية مقفول على مزود الخدمة من غير صلاحية أسطول');
ok(PORTAL.indexOf("if (kind !== 'service_provider') try { docs = D.db.prepare") >= 0, 'portal.js: مستندات العربية مقفولة على مزود الخدمة');
ok(PORTAL.indexOf("if (kind === 'service_provider') return [];   // ٢٨ ديسمبر: سجل أحداث العربية") >= 0, 'portal.js: سجل أحداث العربية مقفول على مزود الخدمة');
ok(/xf\.kind !== 'supplier' && xf\.kind !== 'owner'/.test(PORTAL), 'portal.js: وحدة الوقود لسه للمورد والمالك بس');

// ---- ٦) جدول الربط ----
ok(/CREATE TABLE IF NOT EXISTS provider_truck_links/.test(SCHEMA), 'schema.sql: جدول provider_truck_links');
ok(/provider_party TEXT NOT NULL/.test(SCHEMA) && /truck TEXT NOT NULL/.test(SCHEMA), 'schema.sql: provider_truck_links فيه provider_party وtruck');
ok(/CREATE UNIQUE INDEX IF NOT EXISTS ux_provider_truck ON provider_truck_links\(provider_party, truck\)/.test(SCHEMA), 'schema.sql: فهرس فريد على (provider_party, truck)');
ok(/CREATE TABLE IF NOT EXISTS provider_truck_links/.test(SPS), 'providerscope.js: بينشئ الجدول لو مش موجود (ensure)');
ok(/module\.exports = \{ PROVIDER_CLASS, isServiceProvider, isCarrierSupplier, ensure, providerTruckSet, providerOwnsTruck, truckInScope, trucksInScope, link, unlink \}/.test(SPS), 'providerscope.js: تصدير الدوال');

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK sp-role-wiring — كل الفحوصات نجحت');
