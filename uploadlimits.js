'use strict';
// uploadlimits.js — حد الرفع في مكان واحد (UI-152).
//
// العيب: الواجهة بتسمح بملف لحد ٢٠ ميجا (public/app.js:13769 و13777: f.size > 20*1024*1024)،
// والملف بيتحول base64 جوه JSON (fileToUpload → readFileAsDataURL) يعني الجسم بيبقى ~١٫٣٣ حجم الملف.
// والسيرفر كان بيقرا الرفع بـreadBody(req, 12e6) — ١٢ ميجا. النتيجة:
//   • أي ملف أكبر من ~٩ ميجا بيترفض على السيرفر رغم إن الواجهة قبلته.
//   • والأسوأ: readBody كان بيدمّر الاتصال عند limit + 8e6، فالمتصفح ما بيقراش رد الـ413
//     وبيشوف «فشل الشبكة» بدل رسالة مفهومة.
//
// القاعدة: حد واحد معروف = ٢٠ ميجا للملف الخام، والسيرفر بيحجز مساحة الجسم الكاملة (base64 + سماحية).
const FILE_MAX = 20 * 1024 * 1024;          // ٢٠ ميجا — نفس رقم الواجهة
const BASE64_RATIO = 4 / 3;                  // تحويل الملف لـbase64 بيكبّر ~٣٣٪
const SLACK = 1024 * 1024;                   // سماحية ميجا للحقول التانية في نفس الجسم

// أقصى حجم جسم مقبول لملف لحد fileBytes
function bodyLimitFor(fileBytes) {
  const n = Number(fileBytes);
  const size = n > 0 ? n : FILE_MAX;
  return Math.ceil(size * BASE64_RATIO) + SLACK;
}

// الجسم اللي السيرفر بيستناه لملف بالحد الأقصى (~٢٨ ميجا)
const BODY_MAX = bodyLimitFor(FILE_MAX);

function mb(bytes) { return Math.round((Number(bytes) || 0) / (1024 * 1024)); }

// رسالة الرفض — بتقول الرقم الحقيقي، مش «حجم الملف كبير»
function message(limitBytes) {
  return 'الملف أكبر من الحد المسموح (' + mb(limitBytes || BODY_MAX) + ' ميجا للطلب، يعني ملف لحد ' + mb(FILE_MAX) + ' ميجا)';
}

module.exports = { FILE_MAX, BODY_MAX, bodyLimitFor, message, mb };
