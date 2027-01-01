'use strict';
// ============================================================================
// test/ALL-SUBMIT-PATHS-FEEDBACK.test.js — ١ يناير ٢٠٢٧
//   «Multiple requests»: كل الحقول مليانة والزرار مابيعملش حاجة — مفيش توست، مفيش تنقّل،
//   مفيش خطأ أحمر، والديالوج فاضل مفتوح. نفس عيلة SUBMIT-NO-FEEDBACK-58 في مسار تاني.
//   الحارس: كل مسار إرسال للعميل (single · multiple · open contract) لازم يطلّع نتيجة
//   مرئية في كل حالة: نجاح ⇒ تنقّل/رسالة · فشل ⇒ رسالة بالسبب · استثناء ⇒ رسالة.
//   التشغيل: node test/ALL-SUBMIT-PATHS-FEEDBACK.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 220) : ''))); };

// مسار «طلبات متعددة» / «عقد مفتوح»
const cStart = src.indexOf('async function contractForm(kind)');
const cBody = cStart >= 0 ? src.slice(cStart, src.indexOf('function ctrPrintCss()', cStart)) : '';
t('١) دالة contractForm موجودة', !!cBody);
t('٢) الزرار واحد ومربوط بمتغيّر (_subBtn)', /const _subBtn = h\('button'[\s\S]{0,120}_subBtn\.onclick = async/.test(cBody));
t('٣) الزرار بيتقفل وقت الإرسال ويرجع بعده', /_subBtn\.disabled = true/.test(cBody) && /finally \{ _subBtn\.disabled = false/.test(cBody));
t('٤) استثناء التجهيز بيطلع رسالة (مش سكوت)', /catch \(e\) \{ err\.textContent = tr\('تعذر تجهيز الطلب: '\)/.test(cBody));
t('٥) فشل الإرسال بيطلع رسالة + توست', /catch \(e\) \{ err\.textContent = dzSilent\(e\) \? tr\('الإرسال اتوقف — جرّب تاني\.'\) : tr\(e\.message \|\| 'تعذر الإرسال'\); toast\(err\.textContent, true\)/.test(cBody));
t('٦) مفيش سكوت متبقّي في المسار', !/err\.textContent = dzSilent\(e\) \? '' :/.test(cBody));
t('٧) النجاح بيطلّع توست وبينقّل', /toast\(isOpen \?/.test(cBody) && /contractsSheet\(\)/.test(cBody));
t('٨) التحقق بيطلع رسالة جنب الحقل', /err\.textContent = 'حدد ميعاد الدفع'/.test(cBody) && /err\.textContent = 'اكتب تاريخ بداية ونهاية العقد'/.test(cBody));
t('٩) عنصر الخطأ مركّب في جسم الديالوج', /notesRow, err\)/.test(cBody));

// مسار النقلة الواحدة
const sStart = src.indexOf('clearMissMarks();   // UI-133');
const sBody = sStart >= 0 ? src.slice(sStart, sStart + 12000) : src;   // احتياطي: المصدر كله لو المرساة اتغيّرت
t('١٠) النقلة الواحدة: فشل الإرسال بيطلع رسالة', /dzOrderErr\(err, e, \{ tr, toast \}\)/.test(src));
t('١١) النقلة الواحدة: النجاح بيطلّع توست فيه رقم الطلب', /toast\(_code \?/.test(src) && /تم إرسال الطلب — رقم طلبك/.test(src));

// شبكة أمان عامة: أي وعد بيفشل من غير معالج
t('١٢) unhandledrejection بيطلّع توست مش لوج بس', /addEventListener\('unhandledrejection'[\s\S]{0,400}dzErrToast\(/.test(src));

console.log('\nALL-SUBMIT-PATHS-FEEDBACK: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
