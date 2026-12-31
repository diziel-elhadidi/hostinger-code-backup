'use strict';
// ============================================================================
// UJV-NO-HARDCODED-PCT — كل نسبة مالية من إعداد، والرقم في الكود **افتراضي معلن** مش قاعدة مدفونة.
//   مصدر القرار: main ١٠:٤٠م — التيست يمسح كل الملفات المالية (مش أربعة)، وأي نسبة مدفونة
//   تتقال قبل ما تتصلح (ممكن تكون قرار محمد).
//   القاعدة: أي رقم عشري في [0.01, 0.5) مستخدم كنسبة لازم يكون في نفس السطر/السطر اللي قبله
//   مصدر إعداد: setting( · getSettings · numSettingPct · num( (rates.js) · resolveComponent.
//   node test/ujv-no-hardcoded-pct.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

// NO-HARDCODED-RATE-ALL (٣١ ديسمبر ٢٠٢٦): الحارس بيمسح **كل** وحدات السيرفر، مش ١٧ ملف مالي.
//   السبب: التلاتة اللي فشلوا كانوا بره القايمة (bol.js · db.js · tripsplit.js) — يعني الحارس
//   كان بيمسح الجيب اللي بيدور فيه صاحبه. القايمة القديمة محفوظة كمرجع.
const MONEY = ['pricelayer.js', 'tripsplit.js', 'clientprice.js', 'invoices.js', 'compute.js', 'claims.js', 'creditnotes.js', 'paygate.js', 'bolfee.js', 'health.js', 'collect.js', 'settle.js', 'refundrule.js', 'optruck.js', 'installments.js', 'paymentreceipts.js', 'rates.js', 'pct.js', 'db.js'];
const ALL_MODULES = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js')).sort();
// مواضع مسموحة بالاسم: الافتراضي المعلن (نفس رقم الإعداد لو الإعداد فاضي)
const ALLOWED = [
  { file: 'rates.js', why: 'جدول الافتراضيات الوحيد (rates.js) — كل نسبة من num(setting, default)' },
  { file: 'pricelayer.js', why: 'numSettingPct(insurance_pct, 0.13) — افتراضي إعداد' },
  { file: 'clientprice.js', why: 'getSettings().vat_rate ?? 0.14 — افتراضي إعداد' },
  { file: 'invoices.js', why: "setting('vat_rate') || 0.14 — افتراضي إعداد" },
  { file: 'meta.js', why: 'كتالوج الإعدادات نفسه — الافتراضيات المعلنة (DEFAULT_SETTINGS). الرقم هنا هو المصدر، مش نسخة' },
  { file: 'ratedefaults.js', why: 'بيت الأرقام المالية الافتراضية (المصدر الوحيد)' },
  { file: 'seed-20-trucks.js', why: 'سيد بيانات تجريبية — إحداثيات الخريطة' },
];
const SETTING_SRC = /setting\(|getSettings|numSettingPct|resolveComponent|\bnum\(|DEFAULT_/;

// المواضع المعفاة بالاسم والسبب — قاعدة معروفة مش عيب مدفون
const NAMED_EXEMPT = [
  { re: /DET_REVIEW_PCT/, why: 'قرار المالك 54765421 (٣ ديسمبر ٢٠٢٦): تعتيق فوق ١٠٪ من الوقت المجاني يروح مراجعة أوبريشن — قاعدة معلنة في الكومنت فوقها، مش رقم مدفون' },
  { re: /l\.(profit_pct|admin_pct|list_markup)/, why: 'افتراضي إعداد: القيمة بتتقرا من pricing().sales_layer والرقم بديل لو الإعداد فاضي' },
  { re: /MIG_OLD|MIG_NEW|MIGRATION-CONST/, why: 'أرقام ترحيل بيانات قديمة في db.js — مش قواعد شغّالة، بأسماء عشان تبان' },
  { re: /fracFromPct|pctFromFrac/, why: 'التحويل الوحيد بين الكسر والنسبة في pct.js' },
  { re: /throw bad\(|throw forbid\(/, why: 'رسائل تحقق على الإدخال في server.js — الحد الأعلى للتحقق مش نسبة شغّالة' },
];

const offenders = [];
const SCAN = Array.from(new Set(ALL_MODULES.concat(MONEY)));
for (const f of SCAN) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  if (ALLOWED.some((a) => a.file === f)) continue;
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (/^\s*(\/\/|\*|\/\*)/.test(ln)) continue;                 // تعليق
    // نسبة = رقم عشري في [0.01, 0.5) **مضروب** أو مسمّى pct — مش إزاحة id ولا مقارنة
    const asMul = /\*\s*0\.(?:0[1-9]|[1-4][0-9]?)(?![0-9])/.test(ln);
    const asPct = /(pct|Pct|PCT|rate|Rate)\.*0\.(?:0[1-9]|[1-4][0-9]?)(?![0-9])/.test(ln) || /0\.(?:0[1-9]|[1-4][0-9]?)(?![0-9]).*(pct|Pct|PCT)/.test(ln);
    if (!asMul && !asPct) continue;
    if (/toFixed|Math\.(round|abs|max|min)|EPSILON|\* 100|\/ 100|>= 0\.5|< 0\.5|precision|slice|length|padStart|\+ 0\.|\- 0\./.test(ln)) continue;
    const ctx = ln + '\n' + (lines[i - 1] || '');
    if (SETTING_SRC.test(ctx)) continue;                          // وراه إعداد في نفس السطر/اللي قبله
    if (NAMED_EXEMPT.some((x) => x.re.test(ln))) continue;         // معفى بالاسم
    offenders.push(f + ':' + (i + 1) + ' — ' + ln.trim().slice(0, 110));
  }
}
ok(offenders.length === 0, 'مفيش نسبة مالية مدفونة بره إعداد (' + SCAN.length + ' ملف)', offenders.slice(0, 8).join(' · '));
// كل إعفاء مسمّى لازم يكون ليه أثر حقيقي (مش إعفاء بايت)
for (const x of NAMED_EXEMPT) {
  const hit = MONEY.some((f) => { const p = path.join(ROOT, f); return fs.existsSync(p) && x.re.test(fs.readFileSync(p, 'utf8')); });
  ok(hit, 'الإعفاء المسمّى ليه أثر: ' + x.why.slice(0, 60), null);
}

// المواضع المسموحة لازم تكون موجودة فعلًا (مش إعفاء بايت)
for (const a of ALLOWED) {
  const p = path.join(ROOT, a.file);
  ok(fs.existsSync(p), 'الإعفاء المعلن موجود: ' + a.file + ' — ' + a.why);
}

// وحارس على الجوهر: النسب الحقيقية بتتقرا من الإعدادات
const PL = require('../pricelayer');
const r = PL.ratesFor('single');
ok(r && typeof r.admin_pct === 'number' && typeof r.comm_pct === 'number' && typeof r.agent_pct === 'number', 'النسب بتيجي من ratesFor (مصدر واحد)', r && { a: r.admin_pct, c: r.comm_pct, g: r.agent_pct });
const D = require('../db');
D.setSetting('admin_fee_pct', '0.04', 'test');
const r2 = PL.ratesFor('single');
ok(Math.abs(r2.admin_pct - 0.04) < 1e-9, 'تغيير الإعداد بيغيّر النسبة (مش رقم مدفون)', r2.admin_pct);
D.setSetting('admin_fee_pct', '0.03', 'test');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
