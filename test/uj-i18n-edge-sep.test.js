'use strict';
// test/uj-i18n-edge-sep.test.js — UJ-I18N-EDGE: فاصل في أول النص أو آخره بيكسر الترجمة.
// العيب: tr() بيشيل المسافات الزايدة قبل التقسيم، فالنص « · العملة: » بيبقى «· العملة:» —
// مفيش « · » جواه، فالـcompound مبيقسّمش، والنص العربي بيفضل عربي في الواجهة الإنجليزية.
// الإصلاح: edgeSep() في محرك الترجمة بيفصل الفاصل، يترجم الباقي (وبنفس منطق normKey)، ويرجّع الفاصل.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) محرك الترجمة الحقيقي من app.js + قاموس الترجمة الحقيقي
const i = APP.indexOf('const AR_RE = /');
const k = APP.indexOf('function tr(s) {');
const end = APP.indexOf('\n}\n', k) + 3;
const engine = APP.slice(i, end).replace(/const ASSET_V = [\s\S]*?const fillT =/, 'const fillT =');
const dictSrc = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8')
  .replace(/^\/\*[\s\S]*?\*\/\s*/, '').replace('window.I18N_EN=', 'global.__I18N_EN=');
global.window = {};
eval(dictSrc);
global.L10N = { lang: 'en', dict: Object.create(null), idx: new Map(), memo: new Map(), miss: new Set() };
for (const kk in global.__I18N_EN) L10N.dict[kk] = global.__I18N_EN[kk];
const T = eval(engine + '\n;(typeof edgeSep === "function" ? { tr: tr, edgeSep: edgeSep, look: look, normKey: normKey } : { tr: tr, edgeSep: undefined, look: look, normKey: normKey })');
const tr = T.tr;

// ٢) حالات صريحة: فاصل في الأول · في الآخر · في النص · نص عادي · نص مش في القاموس
ok(tr(' · العملة: ').indexOf('Currency:') > -1, 'فاصل في الأول: « · العملة: » بتترجم', tr(' · العملة: '));
ok(tr('الطرف ·') === 'Party ·', 'فاصل في الآخر: «الطرف ·» بتترجم', tr('الطرف ·'));
ok(tr('· اتبعت:') === '· sent:', 'فاصل + نقطتين: «· اتبعت:» بتترجم وبتحافظ على النقطتين', tr('· اتبعت:'));
ok(tr('الطرف · القيمة').indexOf('Party') > -1, 'فاصل في النص: «الطرف · القيمة» بتترجم', tr('الطرف · القيمة'));
ok(tr('الطرف') === 'Party', 'نص عادي من غير فاصل لسه بيترجم');
ok(tr('نص عربي مش موجود في القاموس خالص') === 'نص عربي مش موجود في القاموس خالص', 'النص اللي مش في القاموس بيرجع زي ما هو (مش بنخترع ترجمة)');
ok(tr('— المصدر:').indexOf('Source') > -1, 'شرطة في الأول: «— المصدر:» بتترجم', tr('— المصدر:'));

// ٣) فحص الشجرة كلها: أي نص عربي بفاصل طرفي وبيترجم لوحده لازم يترجم كله
const lits = new Set();
const re = /(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g; let m;
while ((m = re.exec(APP))) { const v = m[2]; if (/[\u0600-\u06FF]/.test(v)) lits.add(v.replace(/\\(['"\\])/g, '$1')); }
const flagged = [], brokenBySep = [], missingInDict = [];
for (const s of lits) {
  const t = s.replace(/\s+/g, ' ').trim();
  if (!/[\u0600-\u06FF]/.test(t)) continue;
  if (!(/^[·—|،]/.test(t) || /[·—|،]$/.test(t))) continue;
  flagged.push(t);
  if (tr(s).replace(/\s+/g, ' ').trim() !== t) continue;   // اترجم
  const inner = t.replace(/^[·—|،]\s*/, '').replace(/\s*[·—|،]$/, '').trim();
  const innerOut = inner ? tr(inner) : inner;
  const innerOk = inner && innerOut.replace(/\s+/g, ' ').trim() !== inner;
  (innerOk ? brokenBySep : missingInDict).push(t);
}
ok(flagged.length >= 200, 'في الشجرة نصوص كتير بفاصل طرفي (' + flagged.length + ')');
ok(brokenBySep.length === 0, 'مفيش نص بفاصل طرفي بيفشل بسبب الفاصل (' + brokenBySep.length + ')', brokenBySep.slice(0, 5));
console.log('  ℹ نصوص بفاصل طرفي نصّها نفسه مش في القاموس (بند تاني، مش الفاصل): ' + missingInDict.length);
ok(typeof T.edgeSep === 'function', 'دالة edgeSep موجودة في محرك الترجمة');

// ٤) ملفات الواجهة اللي كتبناها: كل نص عربي فيها له ترجمة (UJ-I18N-EDGE، الشق التاني)
['movegate-ui.js', 'taxclients-ui.js', 'monitorstatus-ui.js', 'creditnotes-ui.js', 'depositreceipts-ui.js', 'qr-mini.js'].forEach((f) => {
  const src = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
  const seen = new Set(); const r2 = /(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g; let mm;
  while ((mm = r2.exec(src))) { const v = mm[2]; if (/[\u0600-\u06FF]/.test(v)) seen.add(v.replace(/\\(['"\\])/g, '$1')); }
  const missing = [];
  for (const s2 of seen) {
    const t2 = s2.replace(/\s+/g, ' ').trim();
    if (!/[\u0600-\u06FF]/.test(t2)) continue;
    if (tr(s2).replace(/\s+/g, ' ').trim() === t2) missing.push(t2);
  }
  ok(missing.length === 0, f + ': كل النصوص ليها ترجمة (' + seen.size + ' نص)', missing.slice(0, 4));
});

console.log('\nuj-i18n-edge-sep: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
