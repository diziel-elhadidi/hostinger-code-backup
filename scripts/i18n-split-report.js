'use strict';
// scripts/i18n-split-report.js — I18N-SPLIT-STRINGS-1143
//   بيصنّف النصوص العربية الظاهرة في كود الواجهة إلى: كاملة · مقطّعة.
//   «مقطّعة» = حرف/علامة في أول النص أو آخره بتقول إنه جزء من جملة أكبر (دمج بـ+ أو قوس مفتوح
//   أو شرطة أو فاصلة)، والترجمة على الجزء بتطلع إنجليزي مكسّر.
//   المخرج: عدد كل نوع + قايمة المقطّعة بمكانها (ملف:سطر) في i18n/split-report.json
//   التشغيل: node scripts/i18n-split-report.js [--list]
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
// المولّد والحزم المبنية برّه الحساب: i18n-en.js بيتولّد من الكاتالوج، وapp/client حزمة Flutter مبنية
const SKIP = /^(i18n-en\.js|i18n-[a-z-]+\.js)$/;
const FILES = fs.readdirSync(path.join(ROOT, 'public'))
  .filter((f) => f.endsWith('.js') && !SKIP.test(f))
  .map((f) => path.join('public', f));
const AR = /[\u0600-\u06FF]/;

// علامات إن النص جزء مش جملة كاملة
// مقطّع = أول حرف غير مسافة علامة ترقيم/قوس (يعني الجملة مكمّلة بره النص)، أو آخر النص مسافة/علامة
const LEAD_PUNCT = /^[—–\-،,()«»:+\/%.؛;]/;
const TRAIL = /[\s—–\-،,+«»\/%]$/;   // مسافة آخر النص = دمج، أو فاصلة/شرطة/زائد
const TRAIL_WORD = /(،\s*(و|ال|أو|ثم|لكن|بس|من|على|في)\s*)$/;

function literals(file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const out = [];
  const re = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
  let m;
  while ((m = re.exec(src))) {
    const text = m[2];
    if (!text || !AR.test(text)) continue;
    const line = src.slice(0, m.index).split('\n').length;
    out.push({ file, line, text });
  }
  return out;
}

const all = [];
for (const f of FILES) all.push(...literals(f));

const seen = new Set();
const distinct = [];
for (const it of all) { const k = it.text; if (seen.has(k)) continue; seen.add(k); distinct.push(it); }

function splitKind(t) {
  const s = String(t || '');
  if (!s.trim()) return null;
  const head = s.replace(/^\s+/, '');
  if (LEAD_PUNCT.test(head)) return 'lead_punct';      // بيبدأ بعلامة/قوس: الجملة مكمّلة قبله
  if (/\s$/.test(s)) return 'trail_space';            // بينتهي بمسافة: بيتدمج بعده
  if (TRAIL.test(s)) return 'trail_punct';             // بينتهي بفاصلة/شرطة: بيتدمج بعده
  if (TRAIL_WORD.test(s)) return 'trail_word';         // بينتهي بـ«، و/ال/أو…»
  return null;
}
const isSplit = (t) => !!splitKind(t);

const split = distinct.filter((x) => isSplit(x.text));
const complete = distinct.filter((x) => !isSplit(x.text));

const out = {
  generated_at: new Date().toISOString(),
  files: FILES.length,
  distinct_arabic_strings: distinct.length,
  complete: complete.length,
  split: split.length,
  by_kind: split.reduce((a, x) => { const k = splitKind(x.text); a[k] = (a[k] || 0) + 1; return a; }, {}),
  entries: split.map((x) => ({ file: x.file, line: x.line, kind: splitKind(x.text), text: x.text })),
};
fs.writeFileSync(path.join(ROOT, 'i18n', 'split-report.json'), JSON.stringify(out, null, 1));

console.log('ملفات: ' + FILES.length);
console.log('نصوص عربية مميّزة: ' + distinct.length);
console.log('كاملة: ' + complete.length + ' · مقطّعة: ' + split.length);
console.log('بالنوع: ' + JSON.stringify(out.by_kind));
const appOnly = split.filter((x) => x.file === 'public/app.js').length;
console.log('منهم في public/app.js: ' + appOnly);
if (process.argv.includes('--list')) for (const e of out.entries) console.log(e.file + ':' + e.line + '  ' + JSON.stringify(e.text));
