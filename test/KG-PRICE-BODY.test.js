'use strict';
// ============================================================================
// test/KG-PRICE-BODY.test.js — ١ يناير ٢٠٢٧
//   الفحص مسك الشبكة: POST /api/pricing/quote بالكيلو ⇒ body {"tons":0} ⇒ 400.
//   الرقم (1500 · Kilogram) كان مكتوب على الشاشة و`wizWeightTons()` بترجّع ١.٥،
//   بس جسم السعر مكانش واخد منها. الحارس بيقيس **جسم الطلب** نفسه.
//   التشغيل: node test/KG-PRICE-BODY.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 220) : ''))); };

const m = src.match(/const wizWeightTons = \(\) => \{[\s\S]*?\n  \};/);
t('١) دالة الوزن الموحّدة موجودة', !!m);

if (m) {
  // نجرّبها على DOM مزيّف: [name] بيرجّع العناصر اللي فيه قيمة
  const mkCtx = (unit, tonVal, kgVal) => {
    const tonsEl = { tagName: 'INPUT', value: tonVal || '' };
    const kgEl = { tagName: 'INPUT', value: kgVal || '' };
    const byName = { tons: [tonsEl], weightIn: [kgEl] };
    const ctx = {
      unitSel: { value: unit }, tons: tonsEl, weightIn: kgEl,
      _pickVal: (e) => (e ? String(e.value == null ? '' : e.value) : ''),
      document: { querySelectorAll: (sel) => { const n = (sel.match(/\[name="([^"]+)"\]/) || [])[1]; return byName[n] || []; } },
    };
    vm.createContext(ctx);
    vm.runInContext(m[0].replace('const wizWeightTons =', 'var wizWeightTons ='), ctx);
    return ctx.wizWeightTons;
  };
  t('٢) Kilogram · 1500 ⇒ ١.٥', mkCtx('Kilogram', '', '1500')() === 1.5, String(mkCtx('Kilogram', '', '1500')()));
  t('٣) كيلو · 1500 ⇒ ١.٥', mkCtx('كيلو', '', '1500')() === 1.5, String(mkCtx('كيلو', '', '1500')()));
  t('٤) Ton · 20 ⇒ ٢٠', mkCtx('Ton', '20', '')() === 20, String(mkCtx('Ton', '20', '')()));
  t('٥) كيلو والقيمة في حقل الطن (حقل متبدّل) ⇒ ١.٥ برضه', mkCtx('Kilogram', '1500', '')() === 1.5, String(mkCtx('Kilogram', '1500', '')()));
  t('٦) فاضي ⇒ ٠', mkCtx('Kilogram', '', '')() === 0);
  t('٧) أرقام عربية ١٥٠٠ ⇒ ١.٥', mkCtx('Kilogram', '', '١٥٠٠')() === 1.5, String(mkCtx('Kilogram', '', '١٥٠٠')()));
}

// جسم السعر نفسه
const qbLine = (src.match(/const qb = \{[^}]*\};/) || [''])[0];
t('٨) جسم pricing/quote بياخد tons من الدالة الموحّدة', /tons: tv/.test(qbLine) && /const f0 = .*tv = wizWeightTons\(\);/.test(src), qbLine);
t('٩) مفيش tons.value خام في جسم السعر', !/tons:\s*\+?\(?domV\('tons'/.test(qbLine), qbLine);
t('١٠) الوحدة غير المتسعّرة بتتعرض برسالة واضحة', /مش متسعّرة دلوقتي/.test(src));
t('١١) مفيش بوّابة على الوزن قبل الطلب', (() => { const g = (src.match(/if \(!f0 \|\| !t0[^)]*\)/) || [''])[0]; return !!g && !/tv > 0/.test(g); })());

console.log('\nKG-PRICE-BODY: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
