'use strict';
// ============================================================================
// TRUCK-TYPES-ONE-ROW-PER-TYPE (١ يناير ٢٠٢٧) — عيب بيانات من التحقق على البناء المدموج:
//   `truck_types_i18n` كان بيرجّع ١٤ عنصر مكان ٦: نفس النوع مرة بكود ومرة بكود null
//   (أسماء قصيرة دخلت الإعدادات)، و«تريلا»/«جرار» بأكواد خام. الشاشة بتعرض ٨ بدل ٦.
// الحكم: صف واحد لكل نوع، وكل صف له كود غير فاضي. الصفوف بلا كود تتشال من القايمة المعروضة
//   وتفضل مقروءة للنقلات القديمة (مفيش تغيير في أي قيمة متخزنة).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const R = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(R, 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ---------- بناء الدالة الحقيقية من الملف ----------
function build(src) {
  const at = src.indexOf('const truckTypesI18n');
  const end = src.indexOf('\n};', at) > 0 ? src.indexOf('\n};', at) + 3 : src.indexOf('});', at) + 3;
  const code = src.slice(at, end);
  const TT = (() => { const a = src.indexOf('const TT_I18N'); const b = src.indexOf('const truckTypesI18n'); const seg = src.slice(a, b); return eval('(' + seg.slice(seg.indexOf('{'), seg.lastIndexOf('}') + 1) + ')'); })();
  const TC = require('../typecode');
  return new Function('TT_I18N', 'require', code + '\nreturn truckTypesI18n;')(TT, () => TC);
}
const fn = build(SRC);

// ---------- ١) الإدخال اللي على التيست: ٦ بأكواد + ٦ بلا كود + ٢ خام ----------
const INPUT = ['تريلا ستارة', 'تريلا جوانب (صندوق)', 'تريلا فرش (سطحة)', 'تريلا مبردة', 'تريلا لوبد (معدات ثقيلة)', 'جامبو', 'ستائر', 'جوانب', 'مسطح', 'كونتر صب', 'لوبيد', 'reefer', 'تريلا', 'جرار'];
const out = fn(INPUT);
ok(Array.isArray(out) && out.length > 0, '١) الدالة بترجّع قايمة', out && out.length);
ok(out.every((r) => r && r.code), '٢) كل عنصر له كود غير فاضي', out.filter((r) => !r.code));
const codes = out.map((r) => String(r.code));
ok(new Set(codes).size === codes.length, '٣) مفيش كودين متكررين', codes);
const names = out.map((r) => String(r.ar).trim());
ok(new Set(names).size === names.length, '٤) مفيش نوع متكرر بالاسم العربي', names);
ok(!out.some((r) => /^(ستائر|جوانب|مسطح|كونتر صب|لوبيد|reefer)$/.test(String(r.ar).trim())), '٥) الصفوف بلا كود اتشالت من القايمة المعروضة', names);

// ---------- ٢) «تريلا» و«جرار» لسه موجودين (قرار محمد: جرار تفضل) ----------
ok(names.some((n) => n === 'جرار'), '٦) «جرار» لسه في القايمة');
ok(names.some((n) => n === 'تريلا'), '٧) «تريلا» لسه في القايمة');
ok(out.every((r) => r.en), '٨) كل عنصر له إنجليزي (مفيش عنصر بلا en)');

// ---------- ٣) القيم المتخزنة مااتغيّرتش ----------
const TC = require('../typecode');
ok(TC.codeOf('تريلا') === 'trailer' && TC.codeOf('جرار') === 'jarar', '٩) أكواد التخزين زي ما هي (مفيش قيمة اتغيّرت)');

// ---------- ٤) التحكم السلبي: الباني القديم على نفس الإدخال ----------
function oldBuild() {
  const TC2 = require('../typecode');
  const TT = (() => { const a = SRC.indexOf('const TT_I18N'); const b = SRC.indexOf('const truckTypesI18n'); const seg = SRC.slice(a, b); return eval('(' + seg.slice(seg.indexOf('{'), seg.lastIndexOf('}') + 1) + ')'); })();
  return (list) => (Array.isArray(list) ? list : []).map((x) => {
    const ar = typeof x === 'string' ? x : String((x && (x.name || x.label)) || '');
    let m = TT[ar] || null;
    if (!m || !m[1]) { const _c = TC2.codeOf(ar); const _e = _c ? TC2.LABELS_EN[_c] : null; if (_c && _e) m = [m ? m[0] : _c, _e]; }
    return { code: m ? m[0] : null, ar, en: m ? m[1] : null, name_ar: ar, name_en: m ? m[1] : null };
  });
}
const oldOut = oldBuild()(INPUT);
ok(oldOut.length === 14, '١٠) القديم: ١٤ عنصر على نفس الإدخال (العيب)', oldOut.length);
ok(oldOut.some((r) => !r.code), '١١) القديم: عناصر بلا كود كانت بتعدّي', oldOut.filter((r) => !r.code).map((r) => r.ar));

console.log('\nTRUCK-TYPES-ONE-ROW-PER-TYPE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
