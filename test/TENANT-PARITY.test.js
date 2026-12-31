'use strict';
// test/TENANT-PARITY.test.js — بند «تجهيز المنصة للتأجير» (مرحلة التحضير)
//   node test/TENANT-PARITY.test.js
//
// اللي بيتأكد منه:
//   ١) طبقة الشركة بترجع نفس العلامة الحالية بالحرف (مش قيم جديدة).
//   ٢) ألوان العلامة موجودة فعلاً في public/style.css (تطابق مع الواجهة الحالية).
//   ٣) دومينات الشركة هي نفس الدومينات المكتوبة في envguard.js (تطابق مع الحارس الحالي).
//   ٤) الطبقة مفيهاش أي رقم فلوس ومش بتقرا قاعدة البيانات.
//   ٥) الحل بالدومين شغال، والدومين المجهول بيرجع الافتراضي (ديزل) مش شركة غلط.

const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const ROOT = path.join(__dirname, '..');
const T = require('../tenant');

// ١) العلامة الحالية بالحرف
const t = T.current({ env: '' });
ok(!!t, 'طبقة الشركة بترجع شركة افتراضية');
ok(t && t.id === 'diziel', 'الشركة الافتراضية = diziel', t && t.id);
ok(t && t.brand.name_ar === 'ديزل', 'الاسم العربي = ديزل', t && t.brand.name_ar);
ok(t && t.brand.name_en === 'Diziel', 'الاسم الإنجليزي = Diziel', t && t.brand.name_en);
ok(t && t.brand.support_email === 'info@diziel.com', 'إيميل الدعم زي الكود الحالي', t && t.brand.support_email);
ok(t && t.brand.notify_email === 'notify@diziel.app', 'إيميل الإشعارات زي الكود الحالي', t && t.brand.notify_email);

// ٢) الألوان موجودة فعلاً في ستايل الواجهة الحالية
const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8').toUpperCase();
for (const [name, hex] of Object.entries((t && t.brand.colors) || {})) {
  ok(css.includes(String(hex).toUpperCase()), 'اللون ' + name + ' (' + hex + ') موجود في style.css');
}

// ٣) الدومينات مطابقة للحارس الحالي
const eg = fs.readFileSync(path.join(ROOT, 'envguard.js'), 'utf8');
const envDomains = ['test.diziel.app', 'dashboard.diziel.app', 'ops.diziel.app'];
for (const d of envDomains) {
  ok((t.brand.domains || []).includes(d), 'الدومين ' + d + ' معلن في ملف الشركة');
  ok(eg.includes(d), 'الدومين ' + d + ' موجود في envguard.js الحالي');
}

// ٤) مفيش فلوس ولا قاعدة بيانات في الطبقة
const src = fs.readFileSync(path.join(ROOT, 'tenant.js'), 'utf8');
ok(!/require\(\s*['"]\.\/db['"]\s*\)/.test(src), 'tenant.js مش بيحمّل db.js');
ok(!/getSettings\s*\(/.test(src), 'tenant.js مش بيقرا الإعدادات من القاعدة');
ok(Object.keys(T.settingsDefaults({ env: '' })).length === 0, 'مفيش أي قيمة إعداد افتراضية في الطبقة (الفلوس مكانها جدول settings)');
const moneyWords = /(commission|vat|tax|insurance|premium|bol_fee|admin_fee|price|pricing|gl_|ledger)/i;
const json = fs.readFileSync(path.join(ROOT, 'tenants', 'diziel.json'), 'utf8');
const moneyKeys = (json.match(/"[a-z0-9_]+"\s*:/gi) || []).map((s) => s.replace(/[":\s]/g, '')).filter((k) => moneyWords.test(k));
ok(moneyKeys.length === 0, 'ملف الشركة مفيهوش أي مفتاح فلوس', moneyKeys.join(','));

// ٥) الحل بالدومين
ok(T.idFromHost('dashboard.diziel.app') === 'diziel', 'الدومين dashboard.diziel.app يرجّع diziel');
ok(T.idFromHost('test.diziel.app:443') === 'diziel', 'الدومين مع بورت يرجّع diziel');
ok(T.idFromHost('www.diziel.com') === 'diziel', 'الدومين مع www يرجّع diziel');
ok(T.idFromHost('unknown.example.com') === null, 'دومين مجهول مبيرجعش شركة');
const r = T.resolve({ env: '', host: 'unknown.example.com' });
ok(r.id === null && r.source === 'host-unknown', 'دومين مجهول → مفيش شركة (مايتلبّسش هوية ديزل)');
ok(T.resolve({ env: '', host: '' }).id === 'diziel', 'نداء داخلي بلا دومين → ديزل زي ما هو');
ok(T.brandingAllowed('diziel.app') === true, 'دومين ديزل مسموح يعرض العلامة');
ok(T.brandingAllowed('unknown.example.com') === false, 'دومين غريب ممنوع يعرض علامة ديزل');
ok(T.brandingAllowed('') === true, 'نداء داخلي مسموح');
ok(T.hostBlocked('evil.example.com') === true, 'دومين غريب = محجوب');
ok(T.hostBlocked('localhost:3000') === false, 'localhost مستثنى');
ok(T.hostBlocked('127.0.0.1') === false, '127.0.0.1 مستثنى');
ok(T.hostBlocked('[::1]') === false, '[::1] مستثنى');
ok(T.hostBlocked('diziel.com') === false, 'diziel.com مسموح');
const srv2 = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/host-unknown: /.test(srv2), 'الرد ٤٠٤ بيكتب سطر host-unknown في اللوج');
ok(/require\('\.\/tenant'\)\.hostBlocked/.test(srv2), 'serveStatic بيستخدم hostBlocked');
const r2 = T.resolve({ env: 'no-such-tenant' });
ok(r2.id === null && r2.source === 'env-unknown', 'شركة معلنة في البيئة ومش موجودة → مفيش شركة (مش يرجع ديزل بالغلط)');

// ٦) كل ملفات الشركات صالحة
for (const id of T.listTenants()) {
  const x = T.load(id);
  ok(!!x, 'ملف الشركة ' + id + ' صالح ومكتمل');
}


// ٧) الترخيص
const L0 = T.licenceState({ env: '' });
ok(L0.ok === true && L0.reason === 'owner', 'ديزل: ترخيص مالك مابينتهيش', JSON.stringify(L0));
const mk = (lic) => ({ id: 'sub1', brand: { name_ar: 'س', name_en: 'S', domains: [] }, licence: lic });
ok(T.licenceState({ tenant: mk({ type: 'subscription', expires_at: '2020-01-01' }) }).ok === false, 'ترخيص منتهي = موقوف');
ok(T.activeTenant({ tenant: mk({ type: 'subscription', expires_at: '2020-01-01' }) }) === null, 'الشركة المنتهية مابترجعش من activeTenant');
ok(T.licenceState({ tenant: mk({ type: 'subscription', expires_at: '2030-01-01' }) }).ok === true, 'ترخيص ساري = مفتوح');
ok(T.licenceState({ tenant: mk({}) }).reason === 'no-expiry', 'ترخيص ناقص التاريخ = موقوف (fail-closed)');
ok(T.activeTenant({ env: '' }).id === 'diziel', 'ديزل فعال دايمًا');

console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
