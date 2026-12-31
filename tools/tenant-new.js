'use strict';
// tools/tenant-new.js — إنشاء ملف شركة جديدة (سقالة، مفيش أي مساس بأي شغل قايم)
//
//   node tools/tenant-new.js --id acme --name-ar "أكمي للنقل" --name-en "Acme Freight" \
//        --domain acme.diziel.app --expires 2027-12-31
//   node tools/tenant-new.js ... --apply        # يكتب الملف فعلاً
//
// الحرّاس:
//   • الـid حروف إنجليزي صغيرة وأرقام وشرطة بس (بيبقى اسم ملف واسم مجلد بيانات).
//   • الدومين لازم ينتهي بـ.diziel.app (قرار محمد: ساب-دومين من عندنا).
//   • تاريخ الانتهاء إجباري للشركات المستأجرة (ترخيص اشتراك) — مفيش شركة مفتوحة بلا تاريخ.
//   • مابيكتبش على شركة موجودة، ومابيلمسش ديزل.
//   • مابيعملش أي مجلد بيانات ومابيكتبش في قاعدة — الطبقة دي ملفات تعريف بس.
//
// اللي بيطبعه: مسار ملف الشركة · مجلد البيانات المقترح · مجلد النسخ · اللي لازم
// يتعمل بعد كده (دومين في الاستضافة · مجلد بيانات · أول تشغيل).

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DIR = process.env.DZ_TENANTS_DIR || path.join(ROOT, 'tenants');
const T = require('../tenant');

const args = process.argv.slice(2);
const val = (k) => { const i = args.indexOf('--' + k); return i > -1 ? args[i + 1] : ''; };
const apply = args.includes('--apply');

const id = String(val('id')).trim().toLowerCase();
const nameAr = String(val('name-ar')).trim();
const nameEn = String(val('name-en')).trim();
const domain = String(val('domain')).trim().toLowerCase();
const expires = String(val('expires')).trim();
const support = String(val('support')).trim();

const bad = [];
if (!/^[a-z][a-z0-9-]{1,23}$/.test(id)) bad.push('--id: حروف إنجليزي صغيرة/أرقام/شرطة، ٢–٢٤ حرف، يبدأ بحرف');
if (!nameAr) bad.push('--name-ar مطلوب');
if (!nameEn) bad.push('--name-en مطلوب');
if (!/^[a-z0-9-]+\.diziel\.app$/.test(domain)) bad.push('--domain لازم يكون ساب-دومين من diziel.app');
if (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || !Number.isFinite(Date.parse(expires))) bad.push('--expires لازم تاريخ YYYY-MM-DD');
if (id === T.DEFAULT_ID) bad.push('ديزل مش شركة مستأجرة — ملفها موجود ومابيتلمسش');
if (bad.length) { console.error('✗ ' + bad.join('\n✗ ')); process.exit(2); }

const file = path.join(DIR, id + '.json');
if (fs.existsSync(file)) { console.error('✗ الملف موجود بالفعل: ' + file + ' — مش هيتكتب فوقه'); process.exit(2); }
for (const other of T.listTenants()) {
  const t = T.load(other);
  if (t && (t.brand.domains || []).includes(domain)) { console.error('✗ الدومين ' + domain + ' مستخدم بالفعل في شركة ' + other); process.exit(2); }
}

const cfg = {
  _note: 'شركة مستأجرة — مولّدة بـtools/tenant-new.js. مفيش فيها أي قيمة فلوس؛ الإعدادات المالية بتتزرع من جدول settings بتاع ديزل عند أول تشغيل.',
  id,
  status: 'active',
  brand: {
    name_ar: nameAr,
    name_en: nameEn,
    domains: [domain],
    logo: { type: 'text-mark', css_class: 'dz-logo', mark_text: nameEn.toUpperCase(), assets_dir: 'public/img' },
    colors: {},
    support_email: support || ('care@' + domain),
    notify_email: support || ('care@' + domain),
  },
  paths: {
    data_dir: '/home/u203575446/domains/' + domain + '/ops-data',
    backup_dir: '/home/u203575446/domains/' + domain + '/backups',
  },
  licence: { type: 'subscription', expires_at: expires },
  settings_defaults: {},
};

console.log((apply ? 'كتابة: ' : 'معاينة (مفيش كتابة): ') + file);
console.log(JSON.stringify(cfg, null, 2));
console.log('\nبعد كده (مش بيعمله السكربت ده):');
console.log('  1) دومين ' + domain + ' في الاستضافة على نفس نسخة الكود');
console.log('  2) مجلد البيانات: ' + cfg.paths.data_dir + ' (فاضي — السكيما بتتبني من التطبيق)');
console.log('  3) TENANT=' + id + ' في بيئة النسخة، أو الحل من الدومين لوحده');
console.log('  4) مراجعة الإعدادات المالية لكل شركة في جدول settings (عمولة · ضريبة · تأمين)');

if (apply) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
  console.log('\n✓ اتكتب: ' + path.relative(ROOT, file));
}
