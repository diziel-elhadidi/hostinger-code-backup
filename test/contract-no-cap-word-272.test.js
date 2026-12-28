'use strict';
/* CONTRACT-NO-CAP-WORD — أمر-٢٧٢ + أمر ٢٥٢٠٥٩٢٣٣ (٢٥ ديسمبر ٢٠٢٦)
   ممنوع أي صيغة حد لمسؤولية ديزل بمبلغ أو نسبة في النصوص المعتمدة أو المطبوعة أو المترجمة:
   templates/legal/terms.html · docs/contracts/AGR-C-v4.md · docs/contracts/AGR-S-v3.md ·
   meta.js (waybill_terms) · public/i18n-en.js · i18n/catalog.json
   الاستخدام:
     node test/contract-no-cap-word-272.test.js [root]           ← فحص كامل (وجود + غياب)
     node test/contract-no-cap-word-272.test.js [root] --gate     ← وضع البوابة: غياب بس، رسالة فيها ملف:سطر:عبارة
   NEEDS: templates/legal/terms.html, docs/contracts/AGR-C-v4.md, docs/contracts/AGR-S-v3.md, meta.js, public/i18n-en.js, i18n/catalog.json, bol.js, docsen.js */
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
const GATE = args.includes('--gate');
const ROOT = args.find((a) => !a.startsWith('--')) || path.join(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const AR_CAP = ['لا تتجاوز مسؤولية', 'سقف المسؤولية', 'ثلث قيمة', 'عمولة الوساطة'];
const EN_CAP = ['liability cap', 'brokerage commission', 'declared value'];
// «declared value» لوحدها مش سقف — «القيمة المعلنة» اسم حقل تأمين (٤ سطور في الـi18n).
// المسح الواسع بيستخدم النسخة الصارمة اللي بدونها، وسطور البوليصة بتفضل تمسكها.
const EN_CAP_STRICT = EN_CAP.filter((p) => p !== 'declared value');
const DECL_AR = 'القيمة المعلنة في البوليصة';
// أمر-٣٩٨ (محمد، ٢٥ ديسمبر): جملة «إقرار تحمّل المسؤولية قبل الإسناد» التزام جديد مالوش مصدر معتمد ومحمد رفضها.
// الفحص بيمسكها لو رجعت في نص البوليصة (مش في بند مسؤولية الناقل في كتالوج الشروط).
const EXTRA_WAYBILL = ['إقرار تحمّل المسؤولية قبل الإسناد', 'بيوقّع الناقل إقرار'];
const DECL_EN = 'declared value in the bill of lading';

let pass = 0, fail = 0;
const hits = [];
const ok = (m, c, extra) => { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m + (extra ? ' :: ' + extra : '')); } };
function scanLine(file, ln, text, phrases, why) {
  const t = String(text);
  for (const ph of phrases) if (t.includes(ph)) hits.push({ file, line: ln, phrase: ph, why });
}
function scanText(file, ln, text, why) {
  scanLine(file, ln, text, AR_CAP, why);
  scanLine(file, ln, text, EN_CAP, why);
  if (why !== 'شروط الموقع' && why !== 'بند مسؤولية ديزل') scanLine(file, ln, text, EXTRA_WAYBILL, why + ' (التزام بلا مصدر — أمر-٣٩٨)');
  if (String(text).includes(DECL_AR)) hits.push({ file, line: ln, phrase: DECL_AR, why: why + ' (سقف)' });
  if (String(text).includes(DECL_EN)) hits.push({ file, line: ln, phrase: DECL_EN, why: why + ' (سقف)' });
}

// ١) templates/legal/terms.html — الملف كله
const terms = R('templates/legal/terms.html').split('\n');
terms.forEach((l, i) => scanText('templates/legal/terms.html', i + 1, l, 'شروط الموقع'));

// ٢) meta.js — سطر waybill_terms (نص البوليصة المخزَّن)
const meta = R('meta.js').split('\n');
const wtIdx = meta.findIndex((l) => /^\s*waybill_terms: '/.test(l));
const wtLine = wtIdx >= 0 ? meta[wtIdx] : '';
if (wtIdx >= 0) scanText('meta.js', wtIdx + 1, wtLine, 'waybill_terms');

// ٣) i18n-en.js وcatalog.json — كل سطر فيه نص البوليصة (فيه نسخة مسطّحة قديمة ui.92657)
// ٢٥ ديسمبر ٢٠٢٦ (CONTRACT-NO-CAP-WORD-WIDE): الفحص كان بيبص على سطور «ديزل وسيط شحن» بس،
// فسطر سقف مدسوس في أي مدخل تاني في الترجمة كان بيعدّي — وده اللي حصل فعلًا في i18n-en.js:18077
// («وبسقف المسؤولية المتفق عليه» / "the agreed liability cap"). دلوقتي **كل سطر** في الملفين
// بيتفحص بصيغ السقف، مش سطور البوليصة بس.
for (const f of ['public/i18n-en.js', 'i18n/catalog.json']) {
  R(f).split('\n').forEach((l, i) => {
    if (l.includes('ديزل وسيط في الشحن مرخص له')) scanText(f, i + 1, l, 'نص البوليصة في الترجمة');
    else { scanLine(f, i + 1, l, AR_CAP, 'صيغة سقف في الترجمة (أي مدخل)'); scanLine(f, i + 1, l, EN_CAP_STRICT, 'صيغة سقف في الترجمة (أي مدخل)'); }
  });
}

// ٤+٥) عقدا العميل والجهة المشغّلة — بند «مسؤولية ديزل وحدودها» بس (بند الناقل في §٢ له سقفه القانوني)
const docs = {};
for (const f of ['docs/contracts/AGR-C-v4.md', 'docs/contracts/AGR-S-v3.md']) {
  const L = R(f).split('\n');
  const i = L.findIndex((l) => l.trim().startsWith('## ٣. مسؤولية ديزل'));
  let j = L.findIndex((l, k) => k > i && l.trim().startsWith('## ٤.'));
  if (j < 0) j = L.length;
  docs[f] = { L, i, j };
  if (i >= 0) for (let k = i; k < j; k++) scanText(f, k + 1, L[k], 'بند مسؤولية ديزل');
}

// ---- الحكم على الغياب ----
if (hits.length) {
  console.log('\nCONTRACT-NO-CAP-WORD — اتلقت ' + hits.length + ' صيغة حد للمسؤولية:');
  for (const h of hits) console.log('  ' + h.file + ':' + h.line + ': «' + h.phrase + '» — ' + h.why);
  console.log('BLOCKED: النص ده مايتنشرش ولا يتدمج قبل ما صيغة الحد تتشال.');
}
ok('مفيش أي صيغة حد للمسؤولية في الستة مصادر', hits.length === 0, hits.length + ' موضع');

if (!GATE) {
  // ---- فحص الوجود (النسخة النصية المعتمدة) ----
  ok('meta.js waybill_terms موجود', wtIdx >= 0);
  ok('meta.js waybill_terms: ٦ نقاط مرقّمة', (wtLine.match(/[٠-٩]+\./g) || []).length === 6);
  ok('meta.js waybill_terms: النقطة ٣ بترجع للقانون', wtLine.includes('وتتحدد مسؤوليتها وفقًا للقانون'));
  const cat = JSON.parse(R('i18n/catalog.json')).entries;
  const wtKeys = Object.keys(cat).filter((k) => String(cat[k].ar || '').includes('ديزل وسيط في الشحن مرخص له'));
  ok('catalog: نسخ نص البوليصة ' + wtKeys.join(','), wtKeys.length >= 1);
  ok('catalog ui.1597: ٦ نقاط', ((cat['ui.1597'] || {}).ar || '').match(/[٠-٩]+\./g || []).length === 6);
  ok('terms.html: النقطة ٣ بترجع للقانون', terms.join('\n').includes('وفقًا للقانون'));
  for (const f of Object.keys(docs)) {
    const { L, i, j } = docs[f];
    const block = i >= 0 ? L.slice(i, j).join('\n') : '';
    ok(f + ': بند المسؤولية موجود', !!block);
    ok(f + ': النقطة ٣ بترجع للقانون', block.includes('وفقًا للقانون'));
    ok(f + ': فيه نقطة ٦ (التسوية الودية ثم المحاكم المختصة)', /٦\.\s*أي نزاع/.test(block) && block.includes('المحاكم المختصة'));
    ok(f + ': بند «لو القيمة المعلنة غير مسجّلة» لسه زي ما هو', L.join('\n').includes('طبقًا للمادة ٢٤٧ من قانون التجارة رقم ١٧ لسنة ١٩٩٩'));
  }
  const strip = (t) => t.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  ok('bol.js: مسار الطباعة بلا stripBrokerCap', !strip(R('bol.js')).includes('stripBrokerCap'));
  ok('docsen.js: مسار الطباعة بلا stripBrokerCap', !strip(R('docsen.js')).includes('stripBrokerCap'));
}

console.log('\nCONTRACT-NO-CAP-WORD' + (GATE ? ' (gate)' : '') + ': ' + pass + ' passed, ' + fail + ' failed · hits=' + hits.length);
process.exit(fail || hits.length ? 1 : 0);
