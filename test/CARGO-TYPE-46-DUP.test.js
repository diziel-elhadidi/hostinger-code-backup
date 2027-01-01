'use strict';
// ============================================================================
// CARGO-TYPE-46-DUP (١ يناير ٢٠٢٧) — «Potatoes» كانت بتظهر مرتين في قايمة نوع البضاعة.
//   السبب: صفوف مكررة في cargo_types (نفس الكود أو نفس الاسم الإنجليزي) بتوصل زي ما هي.
// الحكم: صف واحد لكل نوع في البايلود — بالكود أو بالاسم الإنجليزي، والأول (ترتيب sort) بيكسب.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

const at = SRC.indexOf('const cargoListRows = () =>');
const end = SRC.indexOf('};', SRC.indexOf('return out;', at)) + 2;
const body = SRC.slice(at, end);
ok(at > 0, '١) لقيت cargoListRows');

// هارنس: نفس منطق الدالة على صفوف مزيفة
const mk = (rows, CT) => new Function('D', 'require', body + '\nreturn cargoListRows;')({ db: { prepare: () => ({ all: () => rows }) } }, () => CT)();

const ROWS = [
  { code: 'POT', name: 'بطاطس', name_en: 'Potatoes', safety_rules: '' },
  { code: 'POT', name: 'بطاطس', name_en: 'Potatoes', safety_rules: '' },          // نفس الكود
  { code: 'POT2', name: 'بطاطس تانية', name_en: 'Potatoes', safety_rules: '' },    // نفس الاسم الإنجليزي
  { code: 'IRN', name: 'حديد', name_en: 'Iron', safety_rules: '' },
];
const out = mk(ROWS, { enOf: () => '' });
ok(Array.isArray(out), '٢) بترجّع قايمة');
ok(out.length === 2, '٣) ٤ صفوف ⇒ ٢ أنواع (Potatoes مرة واحدة + Iron)', out.map((r) => r.name_en));
ok(out.filter((r) => r.name_en === 'Potatoes').length === 1, '٤) Potatoes مرة واحدة بس');
ok(out.some((r) => r.name_en === 'Iron'), '٥) والأنواع التانية مااتشالتش');
ok(out[0].name_en === 'Potatoes', '٦) الأول (ترتيب sort) هو اللي بيكسب', out[0]);

// التحكم السلبي: النسخة القديمة بترجّع ٤
const oldOut = ROWS.map((r) => Object.assign({}, r, { name_en: r.name_en || '' }));
ok(oldOut.length === 4, '٧) القديم: ٤ صفوف (Potatoes مرتين) — العيب', oldOut.length);

console.log('\nCARGO-TYPE-46-DUP: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
