'use strict';
// test/uj-45-i18n2-ui-en.test.js — بند ٤٥ (UJ-I18N-2): واجهة إنجليزي.
//   البند لسه ناقص (تغطية النصوص)، فالاختبار ده بيثبت إن المحرك سليم وميقيس التغطية الحقيقية
//   وبيمنع أي تراجع: لو التغطية قلت، الاختبار يفشل.
//   node test/uj-45-i18n2-ui-en.test.js
const fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const AR = /[\u0600-\u06FF]/;
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const entries = Object.values(cat.entries || {});

// ===== ١) القاموس متزامن مع مصادره =====
const chk = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'i18n-build.js'), '--check'], { cwd: ROOT, encoding: 'utf8' });
ok(chk.status === 0, 'القاموس (i18n/catalog.json) متزامن مع مصادره', (chk.stdout || chk.stderr || '').slice(0, 200));

// ===== ٢) كل مدخل له إنجليزي، ومفيش عربي جوّه الإنجليزي =====
const noEn = entries.filter((e) => e && e.ar && !String(e.en || '').trim());
// الاستثناء الوحيد: نص إنجليزي فيه مثال عربي مقصود (زي «ن ق ل 4521» في مثال لوحة العربية).
const arShare = (v) => { const t = String(v || ''); const a = (t.match(/[\u0600-\u06FF]/g) || []).length; return t.length ? a / t.length : 0; };
const arInEn = entries.filter((e) => e && e.en && ((AR.test(String(e.ar)) && String(e.en).trim() === String(e.ar).trim()) || arShare(e.en) > 0.4));
ok(noEn.length === 0, 'كل نص في القاموس له ترجمة إنجليزية', noEn.slice(0, 3).map((e) => e.ar));
ok(arInEn.length === 0, 'مفيش ترجمة إنجليزية فاضية أو متروكة عربي (المثال العربي المقصود مسموح)', arInEn.slice(0, 3).map((e) => e.ar));

// ===== ٣) الأقواس المتغيرة {} محفوظة زي ما هي =====
const badPh = entries.filter((e) => {
  const n = (String(e.ar).match(/\{\}/g) || []).length, m = (String(e.en || '').match(/\{\}/g) || []).length;
  return n !== m;
});
ok(badPh.length === 0, 'كل نص فيه {} عنده نفس عدد {} في الترجمة', badPh.slice(0, 3).map((e) => e.ar));

// ===== ٤) كتالوج الواجهة اللي بيتحمّل في المتصفح مبني من نفس القاموس =====
const web = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
const pairs = (web.match(/":/g) || []).length;
ok(pairs > 10000, 'كتالوج الواجهة (public/i18n-en.js) فيه ' + pairs + ' نص', pairs);
ok(pairs <= entries.length + 5, 'كتالوج الواجهة مش أكبر من القاموس (مفيش نسخ ميتة)', { web: pairs, catalog: entries.length });

// ===== ٥) محرك الترجمة موجود: تبديل اللغة والاتجاه + عداد الناقص =====
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/const L10N = \{/.test(app) && /setDir\(\)/.test(app), 'محرك اللغة موجود (L10N + تبديل الاتجاه)');
ok(/el\.dir = L10N\.lang === 'en' \? 'ltr' : 'rtl'/.test(app), 'الاتجاه بيتقلب لـltr في الإنجليزي');
ok(/__l10nMiss/.test(app), 'فيه عداد للمفاتيح الناقصة للفحص الآلي');
ok(/\/i18n-en\.js/.test(app), 'الكتالوج بيتحمّل مع الصفحة');

// ===== ٦) التغطية الحقيقية — من المصدر الواحد (scripts/i18n-visible-strings.js) =====
// ٢٢ ديسمبر ٢٠٢٦ (قرار main): مفيش رقمين. الجرد بيتحسب في سكربت واحد، والتيست ده بيقراه —
// عشان رقم الشيت والتيست ما يتناقضوش أبدًا.
const cov = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'i18n-visible-strings.js'), '--summary'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
let sum = null;
try { sum = JSON.parse(cov.stdout || '{}').summary || null; } catch (e) { sum = null; }
ok(!!sum, 'الجرد الموحّد اشتغل (scripts/i18n-visible-strings.js)', (cov.stderr || '').slice(0, 160));
const covered = sum ? sum.covered : 0;
const total = sum ? sum.visible_distinct : 0;
const missingCount = sum ? sum.missing : 0;
const pct = total ? Math.round((100 * covered / total) * 10) / 10 : 0;
const BASELINE = 9000;   // ٢٢ ديسمبر ٢٠٢٦ — التغطية الموحّدة ٩١١٤. الزيادة مسموحة، النقص فشل
console.log('   التغطية الموحّدة: ' + covered + ' من ' + total + ' نص ظاهر (' + pct + '٪) — ناقص ' + missingCount + ' (خط الأساس المتجمّد: ' + (sum ? sum.baseline_entries : '?') + ')');
ok(covered >= BASELINE, 'التغطية مش أقل من خط الأساس (' + BASELINE + ')', { covered: covered, total: total, pct: pct });
ok(!!sum && sum.missing_new === 0, 'مفيش نص ظاهر جديد من غير ترجمة', sum && sum.missing_new);

// ===== ٧) البند لسه مفتوح: الناقص متسجل كرقم مش مخفي =====
ok(missingCount > 0, 'النصوص الناقصة معروفة ومعدودة (البند لسه محتاج ترجمة على دفعات)', missingCount);

console.log('\n' + (fail ? '✗' : '✓') + ' 45 (UJ-I18N-2): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
