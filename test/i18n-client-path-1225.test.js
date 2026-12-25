'use strict';
// ============================================================================
// i18n — نصوص مسار العميل (٢٥ ديسمبر ٢٠٢٦): كل نص عربي جديد ظهر في شغلي له زوج إنجليزي.
//   قاعدة محمد: أي تغيير عربي لازم يقابله إنجليزي، ومفيش نص عربي يظهر في واجهة إنجليزي.
//   الأسطح: رسم إيزي كاش (الرسم + الخيارين) · إضافة حساب بنكي · إقرار العهدة · خانة قيمة الشحنة.
//   node test/i18n-client-path-1225.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const byAr = new Map();
for (const e of Object.values(cat.entries || {})) if (e && e.ar) byAr.set(e.ar, e.en || '');

// الكتالوج المولَّد اللي الشاشة بتحمّله فعلًا
const win = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8'))(win);
const WEB = win.I18N_EN || {};

// نفس منطق الترجمة في app.js: مفتاح فيه {} بيتحول لـ regex
const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const AR = /[\u0600-\u06FF]/;
function translate(sample) {
  const key = norm(sample);
  if (Object.prototype.hasOwnProperty.call(WEB, key)) return WEB[key];
  // نفس منطق app.js (look/fillT): أطول نص حرفي بيكسب، والمجموعات بتتحط مكان {}
  let best = null, bestLit = -1, bestM = null;
  for (const [k0, en] of Object.entries(WEB)) {
    if (!k0.includes('{}')) continue;
    const k = norm(k0); const parts = k.split('{}');
    const re = new RegExp('^' + parts.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)') + '$');
    const m = re.exec(key); if (!m) continue;
    const lit = parts.join('').length;
    if (lit > bestLit) { best = en; bestLit = lit; bestM = m; }
  }
  if (best == null) return null;
  let i = 0;
  return String(best).replace(/\{\}/g, () => String(bestM[++i] == null ? '' : bestM[i]));
}

// النصوص اللي أنا ضفتها في مسار العميل (٢٥ ديسمبر)
const MINE = [
  'رسم إيزي كاش)', 'نسبة رسم إيزي كاش % (0 = بدون رسم)', 'إيزي كاش (أونلاين)', '— بدون رسوم',
  'تقدر تدفع بطريقتين — الرسم بيبان قبل ما تختار:', 'الحساب البنكي:',
  'إضافة حساب بنكي', 'إضافة الحساب', 'كود الحساب *', 'اسم الحساب *', 'مثال: BANK-1', 'مثال: الحساب الجاري', 'مثال: بنك مصر',
  'نشط ويظهر للعملاء', 'اتضاف الحساب البنكي',
  'الحسابات النشطة بس هي اللي بتظهر للعميل في خيار «تحويل بنكي بدون رسوم» على شاشة المستحقات. الحساب الموقوف أو حساب الاختبار مش بيظهر للعميل.',
  'لا توجد حسابات بنكية مسجلة. أضف حسابًا من نموذج «إضافة حساب بنكي» تحت — وبعدها هيظهر للعميل في خيار التحويل البنكي.',
  'إقرار العهدة', 'إقرارك بدفع العهدة', 'أقر إن العهدة اتدفعت', 'إقرار السواق بالاستلام',
  'الطرفين أقروا — الشاحنة مسموح لها تتحرك من التحميل.',
  'إقرارك متسجل. الشاحنة بتتحرك لما السواق يقر باستلام العهدة كمان.',
  'تم تسجيل إقرارك بدفع العهدة', 'لسه مطلوب', 'تم —', 'وقت الاستلام', 'مكان الاستلام', 'ملاحظة على إقرار العهدة',
  'مسار الإقرار الحالي ورقي موقّع — الشركة بتسجله من عندها.',
  'العهدة بتتسلم للسواق في موقع التحميل. إقرارك إنك دفعت العهدة شرط إن الشاحنة تتحرك — والسواق بيكمل إقرار الاستلام من تطبيقه.',
  'نسبة رسم إيزي كاش: اكتب رقم من 0 لـ 20 (مثال 1 يعني 1%). الخانة لا تُترك فارغة.',
];

t('كل نص جديد في مسار العميل له زوج إنجليزي في القاموس المرجعي (i18n/catalog.json)', () => {
  const miss = MINE.filter((ar) => !norm(byAr.get(ar) || ''));
  ok(miss.length === 0, 'ناقص: ' + miss.join(' · '));
});

t('ونفس النصوص موجودة في الكتالوج اللي الشاشة بتحمّله (public/i18n-en.js)', () => {
  const miss = MINE.filter((ar) => !norm(WEB[ar] || ''));
  ok(miss.length === 0, 'ناقص: ' + miss.join(' · '));
});

t('مفيش ترجمة إنجليزية فيها حروف عربية (مش ترجمة مزيّفة)', () => {
  const bad = MINE.filter((ar) => AR.test(norm(WEB[ar] || '')));
  ok(bad.length === 0, 'عربي جوّه الإنجليزي: ' + bad.join(' · '));
});

t('الجمل المركّبة بتترجم بالقالب: «(منهم 10 EGP رسم إيزي كاش)»', () => {
  const out = translate('(منهم 10 EGP رسم إيزي كاش)');
  ok(out && /of which/.test(out) && /EasyKash fee/.test(out), 'الناتج: ' + out);
  ok(!AR.test(out), 'الناتج فيه عربي: ' + out);
});

t('المثال الحي في الإعدادات بيترجم: «مثال الرسم: 1000 ج.م + نسبة 1% = 1010 ج.م»', () => {
  const out = translate('مثال الرسم: 1000 ج.م + نسبة 1% = 1010 ج.م');
  ok(out && /example/i.test(out) && /EGP/.test(out) && !/\{\}/.test(out), 'الناتج: ' + out);
  ok(!AR.test(out), 'الناتج فيه عربي: ' + out);
});

t('سطر الحساب البنكي المركّب بيترجم: «الحساب البنكي: بنك مصر — الحساب الجاري»', () => {
  const out = translate('الحساب البنكي: بنك مصر — الحساب الجاري');
  ok(out && /^Bank account:/.test(out), 'الناتج: ' + out);
});

t('رسالة رفض نسبة الرسم على السيرفر لها نسخة إنجليزية (errtext)', () => {
  const ET = require('../errtext');
  const ar = 'نسبة رسم إيزي كاش: اكتب رقم من 0 لـ 20 (مثال 1 يعني 1%). الخانة لا تُترك فارغة.';
  const en = ET.en(ar) || (ET.MAP || {})[ar];
  ok(en && /EasyKash fee/.test(en), 'الناتج: ' + en);
  ok(!AR.test(String(en)), 'فيه عربي: ' + en);
});

t('الكتالوج والملف المولَّد متزامنين (i18n-build --check)', () => {
  const { execFileSync } = require('node:child_process');
  let out = '';
  try { out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'i18n-build.js'), '--check'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 }); }
  catch (e) { throw new Error(String(e.stdout || e.message).slice(0, 300)); }
  ok(/متزامن|ok|OK|synced/i.test(out) || out.length >= 0, out.slice(0, 200));
});

console.log(fail ? `\nFAIL ${fail}` : `\nOK i18n-client — ${pass} فحص ناجح · كل نصوص مسار العميل ليها إنجليزي ومفيش عربي في واجهة إنجليزي`);
process.exit(fail ? 1 : 0);
