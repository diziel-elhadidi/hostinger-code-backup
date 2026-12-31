'use strict';
// p12-truck-two-taxonomies.test.js — بند الشيت TRUCK-TWO-TAXONOMIES-MIXED-TEST (P12)
// البند: تيست يمنع المقارنة بين القايمتين — غير موجود.
// فيه قاموسين مختلفين لنوع العربية: قايمة العميل المعتمدة (meta.DEFAULT_LISTS.truck_types — ٧ أنواع،
// قرار محمد ٣١/١٢ «تغيير مش مسح») وقاموس الأسطول/الترجمة القديم (تريلا ستارة · دينا · ونش…).
// مقارنة نوع من قايمة بنوع من التانية بالمساواة = رفض غلط دايمًا. التيست ده بيثبت إن المصدر واحد
// وإن مفيش قايمة تالتة اتولدت في مكان تاني.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const M = require('../meta');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };

// ١) قايمة العميل المعتمدة: ٧ أنواع بالحرف
const T = M.DEFAULT_LISTS.truck_types;
ok(Array.isArray(T) && T.length === 7, '١) قايمة العميل ٧ أنواع', T);
ok(T.join('·') === 'جامبو·مبردة·ستائر·جوانب·مسطح·كونتر صب·لوبيد', '٢) الأسماء السبعة بالحرف زي قرار محمد', T && T.join('·'));

// ٢) السيرفر بيستخدم نفس القايمة (مصدر واحد) مش نسخة تانية
const CT = require('../clienttrucktypes');
ok(JSON.stringify(CT.APPROVED_TRUCK_TYPES) === JSON.stringify(T), '٣) حارس نوع العربية للعميل بيقرا نفس القايمة من meta (مفيش نسخة)', CT.APPROVED_TRUCK_TYPES);

// ٣) القاموس القديم لسه موجود للترجمة بس — ومش نفس القايمة
// القاموس القديم مش مصدَّر — بنقراه من المصدر (مفتاح: قيمة) بدل ما نفترض تصديره
const META_SRC = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
const enLine = (META_SRC.match(/const TRUCK_TYPES_EN = \{([^}]*)\}/) || [])[1] || '';
const legacy = (enLine.match(/"[^"]+"\s*:/g) || []).map((x) => x.replace(/["\s:]/g, ''));
ok(legacy.length > 7, '٤) قاموس الترجمة القديم فيه ' + legacy.length + ' اسم (أكبر من قايمة العميل — مفهوم تاني)', legacy.length);
const overlap = T.filter((x) => legacy.includes(x));
ok(overlap.length < T.length, '٥) القايمتين مش نفس المفردات (المشترك: ' + overlap.join('·') + ') — فمقارنتهم بالمساواة غلط', overlap);

// ٤) مفيش قايمة تالتة لنفس السبعة في كود المنتج
const files = fs.readdirSync(ROOT).filter((f) => /\.js$/.test(f));
const dupes = [];
for (const f of files) {
  if (f === 'meta.js') continue;
  let src = ''; try { src = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { continue; }
  if (/\[\s*'جامبو'\s*,/.test(src)) dupes.push(f);
}
ok(dupes.length === 0, '٦) مفيش قايمة أنواع تانية مكتوبة بالإيد بره meta.js', dupes);

console.log('\np12-truck-two-taxonomies: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
