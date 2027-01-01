'use strict';
// ============================================================================
// I18N-NORM-COLLISION (١ يناير ٢٠٢٧) — «Automatic» بدل «To» في شاشة المراجعة.
//   في المتصفح على التيست: tr('إلى') رجّعت "Automatic" بينما window.I18N_EN['إلى'] = "To".
//   السبب: تطبيع المفتاح (i18n-norm) بيشيل الهمزة ⇒ «إلى» و«آلي» بقوا نفس المفتاح «الي»،
//   واللي بيتكتب آخر بيكسب. الحكم: النص الحرفي بيحكم الأول، والمفتاح المطبّع مايتكتبش عليه.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const R = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(R, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ---------- ١) محرك مصغّر بنفس منطق app.js ----------
function engine(dictIn, norm) {
  const exact = Object.create(null), dict = Object.create(null);
  for (const [k0, v] of Object.entries(dictIn)) {
    const raw = String(k0).replace(/\s+/g, ' ').trim();
    if (exact[raw] === undefined) exact[raw] = v;
    const k = norm(k0);
    if (dict[k] === undefined) dict[k] = v;
  }
  const look = (key) => { const r = String(key == null ? '' : key).replace(/\s+/g, ' ').trim(); if (exact[r] !== undefined) return exact[r]; return dict[norm(key)]; };
  return { look, exact, dict };
}
// تطبيع بيشيل الهمزة — نفس اللي شغال على التيست
// نفس تطبيع التيست: همزة + ألف مقصورة (dzNorm('إلى') رجّعت 'الي' في المتصفح)
const normHamza = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي');
const DICT = { 'إلى': 'To', 'آلي': 'Automatic', 'من': 'From', 'تلقائي': 'Automatic' };

const e = engine(DICT, normHamza);
ok(e.look('إلى') === 'To', '١) «إلى» ⇒ To (مش Automatic)', e.look('إلى'));
ok(e.look('آلي') === 'Automatic', '٢) «آلي» ⇒ Automatic زي ما هي', e.look('آلي'));
ok(e.look('من') === 'From', '٣) «من» ⇒ From');
ok(e.look('تلقائي') === 'Automatic', '٤) «تلقائي» ⇒ Automatic');

// ---------- ٢) التحكم السلبي: المحرك القديم (مطبّع بس) ----------
const _oldDict = Object.create(null);
_oldDict[normHamza('إلى')] = 'To'; _oldDict[normHamza('آلي')] = 'Automatic';   // ترتيب القاموس: آلي بعد إلى
ok(_oldDict[normHamza('إلى')] === 'Automatic', '٥) القديم: «إلى» كانت بتطلع Automatic (العيب) — آخر مفتاح بيكسب', _oldDict[normHamza('إلى')]);
ok(Object.keys(_oldDict).length === 1, '٥ب) والمفتاحين بقوا مفتاح واحد بعد التطبيع', Object.keys(_oldDict));

// ---------- ٣) الكود الحقيقي ----------
ok(/L10N\.exact = Object\.create\(null\)/.test(SRC), '٦) app.js بتبني قاموس النص الحرفي');
ok(/if \(L10N\.exact\[_raw\] === undefined\) L10N\.exact\[_raw\] = v;/.test(SRC), '٧) والحرفي بيتحفظ أول مرة');
ok(/if \(L10N\.dict\[k\] === undefined\) L10N\.dict\[k\] = v;/.test(SRC), '٨) والمطبّع مايتكتبش عليه (أول واحد بيكسب)');
ok(/if \(L10N\.exact && L10N\.exact\[_r\] !== undefined\) return L10N\.exact\[_r\];/.test(SRC), '٩) وlook بتحكم بالحرفي قبل المطبّع');

console.log('\nI18N-NORM-COLLISION: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
