'use strict';
// ============================================================================
// no-hardcoded-rates.test.js — حارس «مصدر واحد + حارس»
//
//   الفكرة: كل رقم بيزنس (نسبة · سعر ثابت · مدة) ليه **مكان واحد** بيتولد منه.
//   الحارس ده بيفشل لما الرقم يتكتب بإيد بره بيته.
//
//   البيوت المسموحة (allowedHomes): الملفات اللي مسموح فيها الرقم يتكتب مرة واحدة.
//   أي ملف تاني فيه الرقم ⇒ مخالفة.
//
//   التشغيل:
//     node test/no-hardcoded-rates.test.js                 // فحص
//     node test/no-hardcoded-rates.test.js --update-baseline // توليد خط الأساس
//
//   خط الأساس (test/hardcoded-rates-baseline.txt): المخالفات الموجودة **النهارده**.
//   الحارس بيفشل على المخالفات **الجديدة** بس، فمش بيكسر البناء في يوم تركيبه.
//   لو مفيش خط أساس، الحارس بيطبع التقرير ويعدّي (وضع الإعداد).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

// ---- البيوت: الملف اللي الرقم بيتولد منه ----
const allowedHomes = new Set([
  'ratedefaults.js',          // كل النسب والافتراضيات
  'meta.js',                  // DEFAULT_SETTINGS — البذرة
  'moneyrule.js',             // المحرك: بيقرا من ratedefaults، وممنوع فيه أرقام
  'pct.js',                   // تحويل الكسر/النسبة
]);

// ---- الملفات المفحوصة: مسار الفلوس ----
const scan = [
  'moneyrule.js', 'pricelayer.js', 'invoices.js', 'bol.js', 'payments.js',
  'latepenalty.js', 'salescomm.js', 'partnerreturn.js', 'tripsplit.js',
  'creditterms.js', 'dwell.js', 'pricing.js', 'compute.js', 'clientprice.js',
  'installments.js', 'debtplans.js', 'paysched.js', 'easykash.js',
];

// ---- الأرقام المحروسة: اللي لو اتكتبت مرتين، العميل بيدفع مرتين ----
//   name · pattern (على نص السطر) · البيت
const rules = [
  { name: 'VAT/insurance 14%', re: /(?<![0-9.])0\.14(?![0-9])/ },
  { name: 'diesel 8%',      re: /(?<![0-9.])0\.08(?![0-9])/ },
  { name: 'admin 3%',       re: /(?<![0-9.])0\.03(?![0-9])/ },
  { name: 'agent 2%',       re: /(?<![0-9.])0\.02(?![0-9])/ },
  { name: 'markup 20%',     re: /(?<![0-9.])0\.20(?![0-9])/ },
  { name: 'sales 0.25%',    re: /(?<![0-9.])0\.25(?![0-9])/ },
  { name: 'late 0.5%',      re: /(?<![0-9.])0\.5(?![0-9])/ },
  { name: 'reefer 750',     re: /(?<![0-9])750(?![0-9])/ },
  { name: 'paper bol 250',  re: /(?<![0-9])250(?![0-9])/ },
];

// سطر فيه العلامة دي بيتخطى — للاستثناءات الموثقة (نص عقد · ترحيل بيانات)
const ESCAPE = 'RATE-HOME:';

function violations() {
  const out = [];
  for (const rel of scan) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    if (allowedHomes.has(rel)) continue;
    const lines = fs.readFileSync(abs, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (line.includes(ESCAPE)) return;
      const t = line.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;   // تعليق
      for (const r of rules) {
        if (r.re.test(line)) out.push(rel + ':' + (i + 1) + '  [' + r.name + ']  ' + t.slice(0, 90));
      }
    });
  }
  return out;
}

const basePath = path.join(__dirname, 'hardcoded-rates-baseline.txt');
const found = violations();

if (process.argv.includes('--update-baseline')) {
  fs.writeFileSync(basePath, found.join('\n') + (found.length ? '\n' : ''));
  console.log('كتبت خط الأساس: ' + found.length + ' مخالفة قايمة.');
  process.exit(0);
}

if (!fs.existsSync(basePath)) {
  console.log('مفيش خط أساس بعد — تقرير فقط، مش فشل.');
  console.log(found.length ? found.join('\n') : 'مفيش أرقام مكتوبة بره بيوتها.');
  console.log('\nلتشغيل الحارس: node test/no-hardcoded-rates.test.js --update-baseline');
  process.exit(0);
}

const known = new Set(fs.readFileSync(basePath, 'utf8').split('\n').filter(Boolean));
const fresh = found.filter((v) => !known.has(v));

if (fresh.length) {
  console.error('أرقام مكتوبة بره بيوتها — ' + fresh.length + ' مخالفة جديدة:');
  for (const v of fresh) console.error('  ' + v);
  console.error('\nالبيوت المسموحة: ' + [...allowedHomes].join(' · '));
  console.error('لو ده استثناء مقصود، حط تعليق ' + ESCAPE + ' على السطر.');
  process.exit(1);
}
console.log('تمام — مفيش أرقام جديدة بره بيوتها (' + known.size + ' معروفة).');
