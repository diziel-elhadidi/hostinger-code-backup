// C-CLASS-UNKNOWN — تصنيف عميل غلط يترفض، فاضي يعدّي (قرار main ١ يناير ٢٠٢٧)
// الأرقام المقيسة على برود: parties فاضي ٢٧ · شركة ١٠ · فرد ٦ · عمليات c_class فاضي ١
// التيست بيقيس السلوك (قرار قبول/رفض) مش شكل الكود.
const C = require('../cclass');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

// ٠) القايمة المعتمدة ٤ بالحرف — مش متوسّعة ولا متضيّقة
{ const l = C.classes();
  ok(l.length === 4 && ['شركة', 'فرد', 'مقاول', 'مكتب'].every((c) => l.includes(c)), '٠) القايمة ٤ فئات معتمدة', l); }

// ١) فاضي ⇒ يعدّي (٦٣٪ من الأطراف على برود)
ok(C.check(null).ok === true && C.check(null).blank === true, '١) null ⇒ يعدّي');
ok(C.check('').ok === true && C.check('').blank === true, '١ب) \'\' ⇒ يعدّي');
ok(C.check('   ').ok === true, '١ج) مسافات بس ⇒ يعدّي');
ok(C.check(undefined).ok === true, '١د) undefined ⇒ يعدّي');

// ٢) الأربعة المعتمدة ⇒ يعدّوا
for (const v of ['شركة', 'فرد', 'مقاول', 'مكتب']) {
  const r = C.check(v);
  ok(r.ok === true && r.blank === false, '٢) «' + v + '» ⇒ يعدّي', r);
}

// ٣) القيمة الغلط ⇒ رفض ٤٠٠ بكود C_CLASS_UNKNOWN
for (const v of ['مؤسسة', 'مصنع', 'مورد', 'company', 'شركه غلط', 'فردي']) {
  const r = C.check(v);
  ok(r.ok === false && r.status === 400 && r.code === 'C_CLASS_UNKNOWN', '٣) «' + v + '» ⇒ رفض ٤٠٠', r);
}

// ٤) التشكيل والهمزات ما بيكسروش القيمة الصح: «شَرِكة» و«شركه» و«إفراد» مش هنتساهل فيها
ok(C.check('شَرِكة').ok === true, '٤) «شَرِكة» بالتشكيل ⇒ يعدّي (نفس القيمة)');
ok(C.check('شركه').ok === true, '٤ب) «شركه» بالتاء المربوطة المفتوحة ⇒ يعدّي');

// ٥) البوابة بترمي ٤٠٠ بالرسالة، والرسالة بتسرد المتاح
{ let err = null;
  try { C.assertKnown('مؤسسة', (m) => { const e = new Error(m); e.status = 400; return e; }); } catch (e) { err = e; }
  ok(!!err && err.status === 400 && /شركة/.test(err.message), '٥) البوابة ترمي ٤٠٠ برسالة فيها القايمة', err && err.message); }

// ٦) البوابة بتعدّي الفاضي من غير ما ترمي (ده اللي بيحمي الـ٢٧ طرف)
{ let threw = false;
  try { C.assertKnown(null); } catch (e) { threw = true; }
  ok(!threw, '٦) البوابة بتعدّي الفاضي'); }

// ٧) الفاضي بيرجع null مش نص فاضي (عشان الحقل في القاعدة يفضل فاضي زي دلوقتي)
{ const r = C.check('  ');
  ok(r.ok === true && r.value === null, '٧) الفاضي بيترجع null', r); }

console.log(fail ? ('C-CLASS-UNKNOWN: ' + fail + ' فحص فاشل') : 'C-CLASS-UNKNOWN PASS');
process.exit(fail ? 1 : 0);
