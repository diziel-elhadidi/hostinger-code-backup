'use strict';
// uploadlimits.js — مصدر واحد لحدود الرفع (بند ADMIN-UPLOAD-LIMIT-MISMATCH)
// كان في الشاشات رقم مكتوب ٨ ميجا والسيرفر بيقبل ٢٥ (والفيديو ٢٥٠) — فالأدمن كان بيترفض
// على ملفات السيرفر نفسه بيقبلها. الحد بقى من هنا وبس، والواجهة بتقراه من /api/upload-limits.
const MB = 1024 * 1024;
const NORMAL = 25 * MB;   // صور / PDF / Word / Excel / نص / أرشيف
const VIDEO = 250 * MB;   // فيديو
const VIDEO_EXT = ['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v', '3gp'];
const isVideo = (ext) => VIDEO_EXT.indexOf(String(ext || '').toLowerCase().replace(/^\./, '')) >= 0;
const limitFor = (ext) => (isVideo(ext) ? VIDEO : NORMAL);
const mb = (n) => Math.round((+n || 0) / MB);

async function route(ctx) {
  const { p, method, send } = ctx;
  if (!p || p[0] !== 'upload-limits' || method !== 'GET') return false;
  send(ctx.res, 200, { normal: NORMAL, video: VIDEO, mb: { normal: mb(NORMAL), video: mb(VIDEO) }, video_ext: VIDEO_EXT });
  return true;
}

module.exports = { NORMAL, VIDEO, MB, VIDEO_EXT, isVideo, limitFor, mb, route };
