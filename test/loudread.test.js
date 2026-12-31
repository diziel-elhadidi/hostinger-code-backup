'use strict';
// ============================================================================
// SILENT-READ-LOUD — فشل قراءة مايتحولش لقايمة فاضية (بند ١٩ ديسمبر)
//   node test/loudread.test.js
//
// تيست سلبي: بنكسّر القراءة عمدًا ونتأكد إن الفشل بان — في اللوج وفي مصفوفة الأخطاء —
// مش رجع [] بسكوت. وتيست إيجابي: القراءة الناجحة مبتسجلش ولا بتضيف خطأ.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { setupDataDir } = require('./_db');

// procsafe الحقيقي (مش الـstub) — التيست بيقيس إن الفشل بيتكتب في api-errors.log
const DATA = setupDataDir(__dirname, '.testdata-loudread', { procsafe: 'real' });
const RD = require('../loudread');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('ok   - ' + label); pass++; } catch (e) { console.log('FAIL - ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const logPath = () => path.join(DATA, 'api-errors.log');
const logText = () => { try { return fs.readFileSync(logPath(), 'utf8'); } catch (e) { return ''; } };

t('قراءة واقعة ⇒ بترجع الاحتياطي (السلوك القديم محفوظ)', () => {
  const errs = [];
  const v = RD.tryRead('qa.test.read', () => { throw new Error('QA boom'); }, [], errs);
  ok(Array.isArray(v) && v.length === 0, 'المتوقع [] · طلع ' + JSON.stringify(v));
});

t('قراءة واقعة ⇒ خطأ ظاهر في مصفوفة الأخطاء باسم المكان', () => {
  const errs = [];
  RD.tryRead('qa.test.read.named', () => { throw new Error('QA boom named'); }, [], errs);
  ok(errs.length === 1, 'المتوقع خطأ واحد · طلع ' + errs.length);
  ok(errs[0].where === 'qa.test.read.named', 'المكان غلط: ' + JSON.stringify(errs[0]));
  ok(/QA boom named/.test(errs[0].message), 'الرسالة مش فيها سبب الفشل: ' + errs[0].message);
});

t('قراءة واقعة ⇒ سطر swallowed_read في api-errors.log (صوت عالي في اللوج)', () => {
  const before = logText();
  const errs = [];
  RD.tryRead('qa.test.read.logged', () => { throw new Error('QA boom logged'); }, null, errs);
  const after = logText();
  ok(after.length > before.length, 'اللوج مفيش فيه سطر جديد — الفشل اتبلع');
  const added = after.slice(before.length);
  ok(/swallowed_read/.test(added), 'نوع الخطأ مش مسجل: ' + added.slice(0, 200));
  ok(/qa\.test\.read\.logged/.test(added), 'مكان القراءة مش مسجل: ' + added.slice(0, 200));
});

t('قراءة ناجحة ⇒ مفيش خطأ ومفيش سطر لوج', () => {
  const before = logText();
  const errs = [];
  const v = RD.tryRead('qa.test.ok', () => [1, 2, 3], [], errs);
  ok(v.length === 3, 'القيمة مش راجعة صح');
  ok(errs.length === 0, 'اتضاف خطأ لقراءة ناجحة');
  ok(logText().length === before.length, 'القراءة الناجحة كتبت في اللوج');
});

t('mustRead ⇒ بترمي 500 مفهومة بدل ما ترجع فاضي', () => {
  let caught = null;
  try { RD.mustRead('qa.test.must', () => { throw new Error('QA boom must'); }); } catch (e) { caught = e; }
  ok(caught, 'mustRead مامتش — ده بالظبط العيب اللي بيغطيه التيست');
  ok(caught.status === 500, 'الحالة ' + caught.status + ' مش 500');
  ok(caught.code === 'READ_FAILED', 'الكود ' + caught.code + ' مش READ_FAILED');
  ok(/qa\.test\.must/.test(caught.message), 'الرسالة مش بتقول المكان: ' + caught.message);
});

(async () => {
  const errs = [];
  const v = await RD.tryReadAsync('qa.test.async', async () => { throw new Error('QA boom async'); }, [], errs);
  if (v.length === 0 && errs.length === 1 && /QA boom async/.test(errs[0].message)) {
    console.log('ok   - tryReadAsync ⇒ احتياطي + خطأ مسجل'); pass++;
  } else { console.log('FAIL - tryReadAsync ⇒ ' + JSON.stringify({ v, errs })); fail++; }
  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
