'use strict';
// UI-209 — هوية ديزل في كل حاجة بيشوفها العميل.
// قرار محمد ٣١ ديسمبر ٢٠٢٦ (عبر main): «الشبكة العنكبوتية للنقل البري» هي **الكيان القانوني المسجل**،
// فتفضل في المستندات القانونية بس (terms · privacy · مستند تعاقدي). أما قالب عرض السعر والصفحات العامة
// والتطبيقات ⇒ هوية ديزل، ومفيش «SNT» ولا «Spider Network» في أي حاجة بيشوفها العميل.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const BAD = /\bSNT\b|Spider Network/;
const LEGAL = /(terms|privacy|account-deletion)/;   // المستندات القانونية (بما فيها سياسة حذف البيانات) — الاسم القانوني مسموح

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/^site-preview/.test(e.name) && e.name !== 'node_modules') walk(p, out); }
    else if (/\.(html|css)$/.test(e.name)) out.push(p);
  }
  return out;
}

// ١) قالب عرض السعر
const qPath = path.join(ROOT, 'public', 'snt-quote.html');
const q = fs.readFileSync(qPath, 'utf8');
ok(!BAD.test(q), '١) قالب عرض السعر مفيهوش «SNT» ولا «Spider Network»', (q.match(BAD) || [''])[0]);
ok(/<title>[^<]*ديزل[^<]*<\/title>/.test(q), '٢) عنوان عرض السعر بهوية ديزل', (q.match(/<title>([^<]*)<\/title>/) || [])[1]);
ok(/class="big">\s*ديزل/.test(q) || /class="mark">\s*ديزل/.test(q), '٣) شعار/علامة العرض ديزل');

// ٢) كل صفحات public (غير القانونية وغير المعاينات)
const files = walk(path.join(ROOT, 'public'), []).filter((f) => !LEGAL.test(f.replace(ROOT, '')));
const hits = files.filter((f) => BAD.test(fs.readFileSync(f, 'utf8'))).map((f) => f.replace(ROOT + '/', ''));
ok(hits.length === 0, '٤) مفيش أثر لـSNT/Spider Network في أي صفحة عامة أو CSS', hits.slice(0, 8).join(' · '));

// ٣) المستندات القانونية: مسموح فيها الاسم القانوني (مش SNT المختصر)
const legalFiles = ['public/terms/index.html', 'public/privacy/index.html', 'public/en/terms/index.html'].map((p) => path.join(ROOT, p)).filter((p) => fs.existsSync(p));
ok(legalFiles.length >= 2, '٥) المستندات القانونية موجودة ومسموح فيها الاسم القانوني', legalFiles.length);

// ٤) مولد الصفحات نفسه مش بيرجّع الاسم المختصر
const seo = fs.readFileSync(path.join(ROOT, 'seo.js'), 'utf8');
ok(!/Spider Network/.test(seo), '٦) seo.js مش بيحط «Spider Network» كاسم بديل');

console.log('\nUI-209: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
