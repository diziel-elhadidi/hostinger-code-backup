// CLIENT-MIXED-LANG-27 — مودال «طلب جديد» لازم يتكلم لغة واحدة.
// بيتشغّل بـnode لوحده: بياخد النصوص اللي المودال بيعرضها فعلًا من public/app.js
// (العنوان + REQ_KINDS: اسم النوع ووصفه) ويتحقق إن كل واحد له مدخل في كتالوج
// الإنجليزي اللي الصفحة بتقراه — يعني ما يفضلش عربي جوه صفحة إنجليزية.
const fs = require('fs');
const path = require('path');

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const win = {};
new Function('window', fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8'))(win);
const EN = win.I18N_EN;
const has = (s) => Object.prototype.hasOwnProperty.call(EN, s) && String(EN[s]).trim() !== '';

// ١) عنوان المودال زي ما الكود بينده بيه
const title = /modal\('([^']+)', box, \[\], 520\)/.exec(app);
if (!title) { console.log('FAIL مش لاقي نداء modal في app.js'); process.exit(1); }
// ٢) REQ_KINDS: [key, اسم, وصف]
const rk = /const REQ_KINDS = \[(.*?)\];/s.exec(app);
if (!rk) { console.log('FAIL مش لاقي REQ_KINDS'); process.exit(1); }
const items = [...rk[1].matchAll(/\['([^']+)', '([^']+)', '([^']+)'\]/g)];
if (items.length !== 3) { console.log('FAIL REQ_KINDS مش ٣ أنواع: ' + items.length); process.exit(1); }

let pass = 0, fail = 0;
const t = (n, ok, v) => { if (ok) pass++; else { fail++; console.log('FAIL ' + n + ' → ' + JSON.stringify(v)); } };

t('modal title has EN entry', has(title[1]), title[1]);
for (const [, k, name, desc] of items) {
  t('kind name has EN entry (' + k + ')', has(name), name);
  t('kind description has EN entry (' + k + ')', has(desc), desc.slice(0, 50));
}
// ٣) العنوان فصحى: ممنوع «إيه» العامية
t('title is فصحى (no «إيه»)', !/إيه/.test(title[1]), title[1]);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
