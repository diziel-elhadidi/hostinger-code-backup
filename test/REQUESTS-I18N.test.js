'use strict';
// ============================================================================
// test/REQUESTS-I18N.test.js — ١ يناير ٢٠٢٧
//   public/requests.js كان **عربي بالكامل** — صفر نداء ترجمة، فشاشة الطلبات بتفضل عربي
//   في وضع الإنجليزي. الحارس: الملف عنده مترجم بيقرا نفس الكتالوج، وكل نص عربي فيه
//   له مدخل إنجليزي، والقيم المتخزنة مابتعدّيش على المترجم.
//   التشغيل: node test/REQUESTS-I18N.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'public', 'requests.js'), 'utf8');
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8')).entries;
const arSet = new Set(Object.values(cat).map((v) => String(v.ar || '').replace(/\s+/g, ' ').trim()));
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 240) : ''))); };
const AR = /[\u0600-\u06FF]/;

t('١) فيه مترجم في الملف', /function trq\(s\)/.test(src));
t('٢) المترجم بيقرا نفس الكتالوج', /window\.I18N_EN/.test(src));
t('٣) الترجمة في وضع الإنجليزي بس', /document\.documentElement\.lang\) \|\| ''\) !== 'en'/.test(src));
t('٤) نص العرض بيمر على المترجم', /document\.createTextNode\(trq\(String\(k\)\)\)/.test(src));

// كل نص عربي معروض له مدخل
const SKIP = /(===|!==|\.includes\(|indexOf\(|case\s|value\s*[:=]|placeholder\s*:|startsWith\(|endsWith\(|\.test\()\s*$/;
const miss = new Set();
for (const ln of src.split('\n')) {
  const st = ln.trim(); if (st.startsWith('//') || st.startsWith('*')) continue;
  for (const m of ln.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) {
    const v = m[1] !== undefined ? m[1] : m[2];
    if (!v || !AR.test(v)) continue;
    if (SKIP.test(ln.slice(0, m.index))) continue;
    if (String(v).replace(/\s+/g, '').replace(/[^\u0600-\u06FF]/g, '').length < 2) continue;
    const k = String(v).replace(/\s+/g, ' ').trim();
    if (!arSet.has(k)) miss.add(k);
  }
}
t('٥) كل نص عربي في الملف له مدخل إنجليزي', miss.size === 0, [...miss].slice(0, 8).join(' · '));

// المترجم بيشتغل فعلًا
const m = src.match(/function trq\(s\) \{[\s\S]*?\n  \}/);
if (m) {
  const ctx = { window: { I18N_EN: { 'الطلبات': 'Requests' } }, document: { documentElement: { lang: 'en' } }, String };
  vm.createContext(ctx); vm.runInContext(m[0].replace('function trq', 'var trq = function'), ctx);
  t('٦) في وضع الإنجليزي: بيترجم', ctx.trq('الطلبات') === 'Requests', ctx.trq('الطلبات'));
  ctx.document.documentElement.lang = 'ar';
  t('٧) في وضع العربي: بيرجّع زي ما هو', ctx.trq('الطلبات') === 'الطلبات');
  ctx.document.documentElement.lang = 'en';
  t('٨) قيمة مش في الكتالوج: بترجع زي ما هي', ctx.trq('اسم مكان حر') === 'اسم مكان حر');
}

console.log('\nREQUESTS-I18N: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
