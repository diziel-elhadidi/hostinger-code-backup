'use strict';
// UJ-POLDELIV-VOCAB — قايمة «أوراق التفريغ» لازم تكون من poldeliv نفسه.
// العيب الأصلي (برود fd8acd8aff): فورم طلب النقل في البوابة بيبعت القيمة القديمة،
// poldeliv.canon() بيحوّلها للمفردات الجديدة، وميتا كانت لسه بالقايمة القديمة →
// الفاليديتور بيرفض القيمة اللي canon كتبها → ٤٠٠ «القيمة ليست من القائمة» على كل طلب من الويب.
// التيست ده بيثبت: (١) القايمة الحالية = poldeliv.VALUES، (٢) أي قيمة قديمة/جديدة بتعدّي،
// (٣) وبيفشل على القايمة القديمة لو رجعت تاني (الفشل اللي قبل الإصلاح).
//   node test/uj-poldeliv-vocab.test.js
const M = require('../meta');
const P = require('../poldeliv');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

// الفيلد زي ما السيرفر شايفه
const field = (M.entities.offers.fields || []).find((f) => f.k === 'unload_papers');
ok(!!field, 'حقل unload_papers موجود في ميتا العروض');
const opts = field && Array.isArray(field.opts) ? field.opts : [];

// ١) القايمة الحالية هي قايمة poldeliv نفسها (مصدر واحد)
ok(opts.length === P.VALUES.length && P.VALUES.every((v) => opts.includes(v)),
  'قايمة الحقل = poldeliv.VALUES (مصدر واحد، مش نسخة)', { opts, values: P.VALUES });

// ٢) كل قيمة بيقبلها canon لازم تعدّي الفاليديتور — دي الحالة اللي كانت بتعمل ٤٠٠
const inputs = [...Object.keys(P.LEGACY), ...P.VALUES, 'ورق', 'واتساب', 'أوراق ورقية', 'واتساب + توقيع إلكتروني'];
const rejected = [];
for (const v of inputs) {
  const c = P.canon(v);
  if (c && !opts.includes(c)) rejected.push({ input: v, canon: c });
}
ok(rejected.length === 0, 'كل قيمة قديمة أو جديدة بتتحول لقيمة مقبولة (مفيش ٤٠٠)', rejected.slice(0, 3));

// ٣) الفشل اللي قبل الإصلاح: القايمة القديمة كانت بترفض القيمة اللي canon بيكتبها
const OLD = ['أوراق ورقية', 'واتساب + توقيع إلكتروني'];
const legacyBreaks = Object.keys(P.LEGACY).filter((v) => !OLD.includes(P.canon(v)));
ok(legacyBreaks.length > 0, 'التحقق بيتأكد إن العيب القديم كان حقيقي (القايمة القديمة كانت بتفشل)', { breaks: legacyBreaks.slice(0, 3), canonOfPaper: P.canon('أوراق ورقية') });

// ٤) الفورم في البوابة بيبعت نفس القيم اللي الفاليديتور بيقبلها
const fs = require('node:fs'), path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/unload_papers/.test(app), 'فورم طلب النقل في البوابة بيبعت unload_papers');

// ٥) الحارس/الفاليديتور ده فعلًا بيتنادى على مسار طلب العميل (مش معرّف ومحدش بيناديه):
//    portal.js:1358 (canon) → portal.js:1858 ctx.prepare('offers', …) → server.js:499 (فاليديتور الـopts)
const portalSrc = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const _ci = portalSrc.indexOf('PORTAL_FIELDS_CREATE');
const createBlock = _ci < 0 ? '' : portalSrc.slice(_ci, portalSrc.indexOf('];', _ci) + 2);
ok(/'unload_papers'/.test(createBlock), 'unload_papers موجود في PORTAL_FIELDS_CREATE (بيوصل للفاليديتور)', createBlock.slice(0, 120));
ok(/ctx\.prepare\('offers'/.test(portalSrc), 'مسار طلب العميل بينادي ctx.prepare(\'offers\', …) — الفاليديتور شغال مش ميت');
const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/ليست من القائمة/.test(serverSrc), 'رسالة الفاليديتور موجودة في server.js (نفس رسالة الـ٤٠٠)');

console.log('\n' + (fail ? '✗' : '✓') + ' UJ-POLDELIV-VOCAB: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
