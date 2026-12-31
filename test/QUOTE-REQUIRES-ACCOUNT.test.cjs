// قرار محمد ٣١ ديسمبر ٢٠٢٦: «مفيش طلب من غير حساب». صفحة /quote: الزائر يملأ الطلب، ولحظة الإرسال
//   بيتحوّل للتسجيل **وبياناته محفوظة** (مش رسالة خطأ). الفحص ده بيتأكد إن الصفحة مابعتش طلب من غير حساب.
const fs = require('node:fs'), path = require('node:path'), assert = require('assert');
const JS = fs.readFileSync(path.join(__dirname, '..', 'public', 'quote.js'), 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'quote.html'), 'utf8');

// ١) مفيش إرسال مباشر للسيرفر من غير حساب
assert.ok(!/fetch\('\/api\/quote-request'/.test(JS), 'الصفحة مابعتش POST /api/quote-request للزائر من غير حساب');

// ٢) البيانات بتتحفظ قبل التحويل
assert.ok(/sessionStorage\.setItem\('dz_qf_draft'/.test(JS), 'بيانات الطلب بتتحفظ في sessionStorage قبل التحويل');

// ٣) التحويل للتسجيل
assert.ok(/location\.href = '\/index\.html#signup\?from=quote'/.test(JS), 'بيحوّل على صفحة التسجيل مع علامة إنه جاي من الطلب');

// ٣-ب) الحفظ ليه قارئ: المسودة بترجع في الفورم وبتتمسح بعد القراءة
assert.ok(/sessionStorage\.getItem\('dz_qf_draft'\)/.test(JS), 'فيه قارئ للمسودة (مفيش حفظ بلا قارئ)');
assert.ok(/sessionStorage\.removeItem\('dz_qf_draft'\)/.test(JS), 'المسودة بتتمسح بعد ما الفورم يتملى (ما تتكررش)');
assert.ok(/form\.elements\[k\]\.value = String\(d\[k\]\)/.test(JS), 'الفورم بيتملى من المسودة');
assert.ok(/qf-note-restored/.test(HTML), 'فيه سطر بيقول للزائر إن بياناته رجعت');

// ٤) الزرار بيقول «سجّل وابعت»
assert.ok(/سجّل وابعت/.test(HTML), 'زرار الإرسال مكتوب عليه «سجّل وابعت»');

// ٥) التحقق من المدخلات لسه شغال قبل التحويل (مش بيحوّل بأي بيانات)
for (const m of ['اكتب اسم الشركة أو اسمك', 'اكتب رقم موبايل صحيح', 'اختار حالة التأمين على البضاعة']) {
  assert.ok(JS.includes(m), 'التحقق لسه شغال: ' + m);
}

// ٦) الصفحة نفسها لسه متاحة للزوار (مفيش بوابة دخول على الصفحة)
assert.ok(/<form[^>]*id="qf"/.test(HTML), 'الفورم موجود للزائر');

console.log('QUOTE-REQUIRES-ACCOUNT PASS ' + JSON.stringify({ posts_without_account: false, draft_saved: true, redirect: '/index.html#signup?from=quote', button: 'سجّل وابعت' }));
