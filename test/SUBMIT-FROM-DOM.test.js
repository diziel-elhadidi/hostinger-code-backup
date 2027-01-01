// SUBMIT-FROM-DOM: حارس على مصدر القيم في مسار الإرسال.
//   العيب: الـbody كان بيتبني من متغيّرات مقفول عليها (w.from_place.value …)؛ بعد إعادة بناء الحقول
//   بتفضل فاضي ⇒ body فاضي ⇒ مسودة فاضية والطلب مايتسجلش. الحارس ده بيمنع رجوعه.
//   (حارس مصدر — الإثبات السلوكي بيتم من الشاشة المنشورة.)
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const start = src.indexOf('clearMissMarks();   // UI-133');   // مرساة فريدة في send بتاع المعالج
if (start < 0) { console.log('✗ مفيش دالة send بتاعة المعالج'); process.exit(1); }
// ١ يناير ٢٠٢٧: النافذة اتوسّعت ١٢٠٠٠ ← ١٦٠٠٠ لأن إرسال نوع النقل/الشاحنة ضاف سطور جوه send،
//   والمسودة وقعت على حد النافذة بالحرف (12000) — مش تغيير في السلوك، توسيع نافذة قياس بس.
const body = src.slice(start, start + 16000);   // نافذة تغطي جسم send كله
let pass = 0, fail = 0;
const t = (n, ok) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n)); };
t('١) from_place من الحالة الحية (موديل ثم DOM)', /(mv|domV)\('from_place'/.test(body));
t('٢) to_place من الحالة الحية (موديل ثم DOM)', /(mv|domV)\('to_place'/.test(body));
t('٣) tons من الحالة الحية (موديل ثم DOM)', /(mv|domV)\('tons'|wizWeightTons\(\)/.test(body));
t('٤) الحقول النصية (cargo وغيرها) من الحالة الحية', /for \(const k of \['cargo'/.test(body) && /(mv|domV)\(k, w\[k\]\)/.test(body));
t('٥) truck_type من الـDOM', /domV\("truck_type"/.test(src));
t('٦) المسودة بتتبعت بالـbody مش فاضي', /requests\/draft', \{ method: 'POST', body: b \}/.test(body));
t('٧) المسودة ليها مهلة (الزرار مايعلقش)', /_withTimeout\(api\('portal\/requests\/draft'/.test(body) && /draft-timeout/.test(body));
const reads = (txt) => (txt.match(/w\.[a-z_0-9]+\.value(?!\s*=(?!=))/g) || []);
const closed = reads(body);   // قراءات بس — الإسناد (w.x.value = …) مش قراءة
t('٨) مفيش قراءة مقفولة w.X.value في مسار الإرسال (' + closed.length + ')', closed.length === 0);
// القراءة بالاسم مفيدة بس لو الحقول عندها name — من غيره domV بيرجع للمتغيّر القديم (يعني الإصلاح وهمي)
t('٩) كل حقل في fld بياخد name = مفتاحه (عنصر أو غلاف بيكر مخصص)', /if \(c\) \{ if \(!c\.name\) c\.name = k; \} else if \(el && !el\.name\) \{ el\.name = k; \}/.test(src));
for (const k of ['from_place', 'to_place', 'cargo']) t('١٠) ' + k + ' عنده name على العنصر', new RegExp("name: '" + k + "'").test(src));
// المعالج كله: مفيش قراءة مقفولة (الـ٨٦)
(() => { const a = src.indexOf('const requestForm = async'); const b = a < 0 ? -1 : src.indexOf('\n};', a);
  const wiz = a < 0 ? '' : src.slice(a, b); const left = (wiz.match(/w\.[a-z_0-9]+\.value(?!\s*=(?!=))/g) || []).length;
  t('١١) المعالج كله: مفيش قراءة مقفولة w.X.value (' + left + ')', left === 0); })();

// domV معرّفة جوه requestForm بس — أي استخدام بره = ReferenceError وقت التشغيل (وقع البوابة مرة)
(() => { const a = src.indexOf('const requestForm = async'); const b = a < 0 ? -1 : src.indexOf('\n};', a);
  let outside = 0; const re = /domV\(/g; let m;
  while ((m = re.exec(src))) { if (!(m.index > a && m.index < b)) outside++; }
  t('١٢) مفيش domV بره requestForm (' + outside + ')', outside === 0); })();

console.log('\nSUBMIT-FROM-DOM: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
