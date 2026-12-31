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


// ---- ADMIN-UPLOAD-LIMIT-MISMATCH (٢٥ ديسمبر): حدود شاشة الأدمن من نفس الملف ----
// كان في الشاشات رقم مكتوب ٨ ميجا والسيرفر بيقبل ٢٥ (والفيديو ٢٥٠) — فالأدمن كان بيترفض
// على ملفات السيرفر نفسه بيقبلها. الحد بقى من هنا وبس، والواجهة بتقراه من /api/upload-limits.
const MB = 1024 * 1024;
const NORMAL = 25 * MB;   // صور / PDF / Word / Excel / نص / أرشيف
const VIDEO = 250 * MB;   // فيديو
const VIDEO_EXT = ['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v', '3gp'];
const isVideo = (ext) => VIDEO_EXT.indexOf(String(ext || '').toLowerCase().replace(/^\./, '')) >= 0;
const limitFor = (ext) => (isVideo(ext) ? VIDEO : NORMAL);

async function route(ctx) {
  const { p, method, send } = ctx;
  if (!p || p[0] !== 'upload-limits' || method !== 'GET') return false;
  send(ctx.res, 200, { normal: NORMAL, video: VIDEO, mb: { normal: mb(NORMAL), video: mb(VIDEO) }, video_ext: VIDEO_EXT });
  return true;
}

module.exports = { FILE_MAX, BODY_MAX, bodyLimitFor, message, mb, MB, NORMAL, VIDEO, VIDEO_EXT, isVideo, limitFor, route };