'use strict';
// ============================================================================
// test/REEFER-TEMP-EARLY.test.js — ١ يناير ٢٠٢٧
//   عيب REEFER-TEMP-ASKED-LATE: العميل يختار نوع «مبردة» في حقل نوع الشاحنة، ودرجة الحرارة
//   عمرها ما بتتسأل — لأن حقول النوع كانت بتتبني من «وصف الشاحنة» بس (TYPE_FIELDS(tDescSel.value))،
//   وحقل الوصف بييجي بعدها. الفحص في الآخر كان بيطلب «درجة الحرارة المطلوبة» وحقلها مش على الشاشة.
//   الإصلاح: الحقول = اتحاد نوع الشاحنة + الوصف، والبلوك بقى تحت النوع مباشرة.
//   الكود الحقيقي بيتنفّذ: TYPE_FIELDS و tfFieldsFor من app.js في vm.
//   التشغيل: node test/REEFER-TEMP-EARLY.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
function sliceFn(decl) {
  const i = SRC.indexOf(decl);
  if (i < 0) throw new Error('not found: ' + decl);
  let d = 0, j = i;
  for (; j < SRC.length; j++) { const ch = SRC[j]; if (ch === '{') d++; else if (ch === '}') { d--; if (!d) { j++; break; } } }
  return SRC.slice(i, j) + (SRC[j] === ';' ? ';' : '');
}
const typeFieldsSrc = sliceFn('const TYPE_FIELDS = (t) => {');
const tfFieldsForSrc = sliceFn('const tfFieldsFor = () => {');

function fields(veh, desc) {
  const sandbox = { vehP: { value: veh }, tDescSel: { value: desc } };
  const out = vm.runInNewContext(typeFieldsSrc + '\n' + tfFieldsForSrc + '\ntfFieldsFor()', sandbox);
  return out.map((f) => f.k);
}

// ١) الاختيار من نوع الشاحنة لوحده كفاية
const reeferType = fields('مبردة', '');
t('١) نوع «مبردة» ووصف فاضي ⇒ سؤال درجة الحرارة ظاهر', reeferType.indexOf('temp_req') >= 0, reeferType);
const trailerType = fields('تريلا', '');
t('٢) نوع «تريلا» ⇒ طول المقطورة ظاهر من النوع نفسه', trailerType.indexOf('trailer_len') >= 0, trailerType);

// ٣) الوصف لسه بيولّد حقوله
const byDesc = fields('', 'فرش');
t('٣) وصف «فرش» ⇒ طول المقطورة', byDesc.indexOf('trailer_len') >= 0, byDesc);
const tankDesc = fields('', 'صهريج');
t('٤) وصف «صهريج» ⇒ نوع السائل والسعة', tankDesc.indexOf('tank_media') >= 0, tankDesc);

// ٥) مفيش تكرار لما النوع والوصف الاتنين مبردين
const both = fields('مبردة', 'مبردة');
t('٥) نوع ووصف مبردين ⇒ درجة الحرارة مرة واحدة', both.filter((k) => k === 'temp_req').length === 1, both);

// ٦) مفيش حقل لاتنين (طلب عادي)
const plain = fields('جامبو', '');
t('٦) نوع عادي ⇒ مفيش حقول زيادة', plain.length === 0, plain);

// ٧) البلوك بقى تحت نوع الشاحنة مش بعد الوصف
const secAt = SRC.indexOf('const secTruck = h(');
const sec = SRC.slice(secAt, SRC.indexOf("h('div', { class: 'field full' }, h('label', {}, '7. تجهيزات أمان", secAt));
t('٧) typeBox قبل حقل «وصف الشاحنة»', sec.indexOf('typeBox') >= 0 && sec.indexOf('typeBox') < sec.indexOf("fld('truck_desc2'"), [sec.indexOf('typeBox'), sec.indexOf("fld('truck_desc2'")]);

// ٨) الرسم بياخد من نفس المصدر (اتحاد النوع + الوصف)
const paintAt = SRC.indexOf('const paintTypeBox = () => {');
const paint = SRC.slice(paintAt, paintAt + 400);
t('٨) paintTypeBox بتبني من tfFieldsFor', /const tf = tfFieldsFor\(\);/.test(paint));
t('٩) نص الشاحنة المرسل بياخد نفس الحقول', /const tExtra = tfFieldsFor\(\)\.map\(tfText\)/.test(SRC));

// ١٠) الفحص لسه بيطلب الحرارة للنوع المبرد (الحقل بقى موجود على الشاشة)
t('١٠) الفحص بيطلب درجة الحرارة للنوع المبرد', /\/مبردة\|براد\|تبريد\|reefer\/i\.test\(_tt\) && !String\(tfVal\(\{ k: 'temp_req' \}\)/.test(SRC));

console.log('\nREEFER-TEMP-EARLY: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
