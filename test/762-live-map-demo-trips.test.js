'use strict';
// ============================================================================
// test/762-live-map-demo-trips.test.js — بند 762 / UI-324
//   خريطة أول الموقع كانت بتعرض رحلات **مكتوبة بالإيد** («مرسى مطروح ← بنغازي ٩٠٠٠» …) كأنها حقيقية،
//   والرحلات الدولية بتتلزق دايمًا حتى لو الـAPI رجّع خطوط حقيقية.
//   اللي المفروض: مفيش أي رحلة مكتوبة بالإيد تتعرض · ولو مفيش خطوط حقيقية كفاية ⇒ القايمة فاضية (أو الودجت يتشال).
//   التيست ده **بيشتغل على كود public/app.js اللي بيتنشر فعلًا** (بنسحب الدالة منه وننفّذها).
//   حالته دلوقتي: أحمر — بيوثّق العيب. يبقى أخضر لما العيب يتصلح.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (extra !== undefined ? ' — ' + extra : '')); } };

const src = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
function slice(startMark, endMark) { const i = src.indexOf(startMark); if (i < 0) throw new Error('مش لاقي: ' + startMark); const j = src.indexOf(endMark, i); if (j < 0) throw new Error('مش لاقي نهاية: ' + endMark); return src.slice(i, j + endMark.length); }

let LM, lmKm, lmTrips;
try {
  const code = slice('const LM = {', '8500]] };') + '\n' + slice('function lmKm(', '\n}') + '\n' + slice('function lmTrips(', '\n}');
  const sandbox = { exports: {} };
  const fn = new Function('exports', code + '\nreturn { LM: LM, lmTrips: lmTrips, lmKm: lmKm };');
  const out = fn(sandbox.exports);
  LM = out.LM; lmTrips = out.lmTrips; lmKm = out.lmKm;
} catch (e) { ok(false, 'الدالة lmTrips موجودة في public/app.js', String(e && e.message)); }

if (lmTrips) {
  const empty = lmTrips({ routes: [] });
  ok(Array.isArray(empty) && empty.length === 0, 'مفيش خطوط حقيقية ⇒ مفيش رحلات معروضة (لا أمثلة)', JSON.stringify(empty).slice(0, 160));

  const real = lmTrips({ routes: [{ a: 'القاهرة', b: 'أسيوط' }, { a: 'السويس', b: 'المنيا' }, { a: 'بورسعيد', b: 'الغردقة' }] });
  const intlDemo = real.filter((r) => ['بنغازي', 'الخرطوم', 'جدة', 'تبوك'].includes(String(r[1])));
  ok(intlDemo.length === 0, 'مفيش رحلات دولية مكتوبة بالإيد متلزقة على الخطوط الحقيقية', JSON.stringify(intlDemo).slice(0, 160));

  const demoPairs = [['مرسى مطروح', 'بنغازي'], ['أسوان', 'الخرطوم'], ['السويس', 'جدة'], ['العاشر من رمضان', 'تبوك']];
  const shown = lmTrips({ routes: [] }).map((r) => r[0] + '←' + r[1]);
  const leaked = demoPairs.filter(([a, b]) => shown.includes(a + '←' + b)).map((p) => p.join('←'));
  ok(leaked.length === 0, 'ولا رحلة من الأمثلة الدولية بتظهر للزائر', leaked.join(' · '));
}

console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
process.exit(fail ? 1 : 0);
