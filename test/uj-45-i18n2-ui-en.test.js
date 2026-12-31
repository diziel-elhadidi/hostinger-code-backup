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
// 2026-12-24: العدّ بقى بالسطور (`  "مفتاح":`) مش بـ`":` في أي مكان — بعض الترجمات نفسها فيها `":`
// فكان بيعدّها مرتين. الكتالوج المولّد بيخرج لكل entry سطر بالعربي + سطر بالمفتاح الصريح (dash.* / ctx:*)
// وقيم القوايم (enum) كمان.
const rows = (web.match(/^  "/gm) || []).length;
ok(rows > 10000, 'كتالوج الواجهة (public/i18n-en.js) فيه ' + rows + ' نص', rows);
const expectedWeb = entries.filter((e) => e.ar && e.en).length + entries.filter((e) => e.key).length;
ok(rows <= expectedWeb + 5, 'كتالوج الواجهة مش أكبر من القاموس (مفيش نسخ ميتة)', { web: rows, expected: expectedWeb, catalog: entries.length });

// ===== ٥) محرك الترجمة موجود: تبديل اللغة والاتجاه + عداد الناقص =====
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/const L10N = \{/.test(app) && /setDir\(\)/.test(app), 'محرك اللغة موجود (L10N + تبديل الاتجاه)');
ok(/el\.dir = L10N\.lang === 'en' \? 'ltr' : 'rtl'/.test(app), 'الاتجاه بيتقلب لـltr في الإنجليزي');
ok(/__l10nMiss/.test(app), 'فيه عداد للمفاتيح الناقصة للفحص الآلي');
ok(/\/i18n-en\.js/.test(app), 'الكتالوج بيتحمّل مع الصفحة');

// ===== ٦) التغطية الحقيقية — والحد الأدنى يمنع التراجع =====
function literals(file) {
  const s = fs.readFileSync(file, 'utf8'); const out = new Set();
  const re = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g; let m;   // FIX: ممنوع يعبر السطر — كان بيدمج ٢٦٠ ألف حرف في نص واحد let m;
  while ((m = re.exec(s))) { const v = m[2]; if (!AR.test(v) || v.length < 2) continue; out.add(v); }
  return out;
}
const have = new Set(entries.filter((e) => e && e.ar).map((e) => String(e.ar)));
const all = literals(path.join(ROOT, 'public', 'app.js'));
const missing = [...all].filter((v) => !have.has(v));
const covered = all.size - missing.length;
const pct = Math.round((100 * covered / all.size) * 10) / 10;
const BASELINE = 2506;   // ٢١ ديسمبر ٢٠٢٦ — الزيادة مسموحة، النقص فشل
console.log('   التغطية: ' + covered + ' من ' + all.size + ' نص عربي (' + pct + '٪) — ناقص ' + missing.length);
ok(covered >= BASELINE, 'التغطية مش أقل من خط الأساس (' + BASELINE + ')', { covered: covered, total: all.size, pct: pct });

// ===== ٧) البند لسه مفتوح: الناقص متسجل كرقم مش مخفي =====
ok(missing.length > 0, 'النصوص الناقصة معروفة ومعدودة (البند لسه محتاج ترجمة على دفعات)', missing.length);

console.log('\n' + (fail ? '✗' : '✓') + ' 45 (UJ-I18N-2): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
