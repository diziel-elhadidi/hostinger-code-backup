// SITE-PREVIEW-V1-REMOVED (٣١ ديسمبر ٢٠٢٦): مجلد public/site-preview-v1 اتشال بقرار main.
// المسار اتغيّر من site-preview-v1 لـsite-preview — نفس الفحوص.
'use strict';
// بند ٤٤٥: اكتشاف لغة + زر تبديل ظاهر + الاختيار اليدوي يكسب ويتحفظ.
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const base = path.join(__dirname, '..', 'public', 'site-preview');
const js = fs.readFileSync(path.join(base, 'lang-445.js'), 'utf8');
ok('detects from navigator.language', /navigator\.language/.test(js));
ok('saves the manual choice', /localStorage\.setItem\(KEY, v\)/.test(js) && /dz_lang=/.test(js));
ok('saved choice wins over detection', /if \(chosen\) \{ save\(chosen\); go\(chosen\); \}/.test(js));
ok('falls back to browser language only when nothing saved', /else \{\s*\n\s*var lang = String\(navigator\.language/.test(js));
ok('wires the visible toggle', /dz-lang/.test(js) && /addEventListener\('click'/.test(js));
['index.html', 'prerender/ar.html', 'prerender/en.html'].forEach((f) => {
  const s = fs.readFileSync(path.join(base, f), 'utf8');
  ok('script included in ' + f, /<script src="\/lang-445\.js"><\/script>/.test(s));
});
const ar = fs.readFileSync(path.join(base, 'prerender/ar.html'), 'utf8');
const en = fs.readFileSync(path.join(base, 'prerender/en.html'), 'utf8');
ok('ar page has a visible EN toggle', /class="dz-lang"[^>]*hreflang="en"/.test(ar) || /hreflang="en"[^>]*class="dz-lang"/.test(ar));
ok('en page has a visible AR toggle', /class="dz-lang"[^>]*hreflang="ar"/.test(en) || /hreflang="ar"[^>]*class="dz-lang"/.test(en));
console.log('\n445: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
