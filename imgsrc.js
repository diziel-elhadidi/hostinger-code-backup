'use strict';
// imgsrc.js — 2026-12-15 (قرار محمد): كل صورة مرفوعة لازم تقول جاية منين.
// • source: camera | gallery · shot_at · lat/lng لو متاحين.
// • الرخص والتأمين: camera بس — صورة الاستديو/الشاشة مرفوضة.
// • إيصالات الطريق (تعريفة/بيانة/ميزان) وصور البضاعة والمحادثة: الاتنين مقبولين.
const D = require('./db');
let ready = false;
function ensure() {
  if (ready) return;
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(attachments)').all().map((r) => r.name));
    for (const [c, t] of [['source', 'TEXT'], ['shot_at', 'TEXT'], ['lat', 'REAL'], ['lng', 'REAL']]) if (!have.has(c)) D.db.exec('ALTER TABLE attachments ADD COLUMN ' + c + ' ' + t);
  } catch (e) {}
  try {
    const have2 = new Set(D.db.prepare('PRAGMA table_info(trip_chat_files)').all().map((r) => r.name));
    for (const [c, t] of [['source', 'TEXT'], ['shot_at', 'TEXT'], ['lat', 'REAL'], ['lng', 'REAL']]) if (!have2.has(c)) D.db.exec('ALTER TABLE trip_chat_files ADD COLUMN ' + c + ' ' + t);
  } catch (e) {}
  ready = true;
}
const CAMERA_ONLY = /رخصة|رخص|تأمين|license|licence|insurance/i;
const norm = (v) => {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return null;
  if (/camera|كاميرا|كاميره|تصوير/.test(s)) return 'camera';
  if (/gallery|معرض|استديو|الاستوديو|شاشة|screenshot/.test(s)) return 'gallery';
  // OPS-MGR-DRIVER-FILE (٢ يناير ٢٠٢٧، قرار محمد): الورق بيوصل المكتب ورقي — المسح الضوئي مقبول
  // من المكتب بعلامة مصدر واضحة. البوابة (مالك/وكيل) تفضل كاميرا بس.
  if (/office|مكتب|scan|مسح|ماسح|scanner/.test(s)) return 'office';
  return null;
};
function meta(b) {
  const g = (v) => (v == null || String(v).trim() === '' ? null : v);
  return { source: norm(b && b.source), shot_at: g(b && (b.shot_at || b.shotAt)) ? String(b.shot_at || b.shotAt).slice(0, 40) : null, lat: Number.isFinite(+((b || {}).lat)) ? +b.lat : null, lng: Number.isFinite(+((b || {}).lng)) ? +b.lng : null };
}
// يرمي 400 برسالة توجيهية إن كان النوع يلزمه كاميرا والـsource ليس كاميرا
function check(kind, source, opts) {
  if (!CAMERA_ONLY.test(String(kind || ''))) return true;
  if (source === 'camera') return true;
  // رفع المكتب (مسح ضوئي) مسموح للأنواع اللي بتتطلب كاميرا من البوابة — بعلامة المصدر، والاعتماد زي ما هو.
  if (opts && opts.staff && source === 'office') return true;
  const e = new Error(source === 'gallery'
    ? 'صورة الرخصة يجب أن تُؤخذ بالكاميرا. هذه الصورة قادمة من المعرض/الاستديو وغير مقبولة. صوّر الرخصة نفسها الآن من التطبيق وارفعها مرة أخرى.'
    : 'قول الصورة جاية منين: كاميرا ولا معرض. الرخص والتأمين يجب أن تكون من الكاميرا — افتح الكاميرا من التطبيق وصوّر الرخصة نفسها.');
  e.status = 400; e.code = source === 'gallery' ? 'PHOTO_NOT_CAMERA' : 'PHOTO_SOURCE_REQUIRED';
  e.en = source === 'gallery'
    ? 'A licence photo must be taken with the camera. This one came from the gallery and is not accepted. Photograph the licence itself in the app and upload it again.'
    : 'Say where the photo came from: camera or gallery. Licences and insurance must be camera — open the camera in the app and photograph the document.';
  throw e;
}
function cameraOnly(kind) { return CAMERA_ONLY.test(String(kind || '')); }
// ===== طبقة ٢: EXIF (لازم بيانات كاميرا) — 2026-12-15 =====
const { spawnSync } = require('node:child_process');
const pathm = require('node:path');
function exifInfo(abs) {
  // 2026-12-17 (بند: PHOTO_NO_EXIF دايماً): GraphicsMagick 1.3.38 مش بيطبع سطور exif:Make في -verbose،
  // فبنقرا بالقيم المباشرة الأول، ونسيب تحليل -verbose احتياطي لو المخرج فاضي.
  try {
    const r2 = spawnSync('/usr/bin/gm', ['identify', '-format', '%[EXIF:Make]|%[EXIF:Model]|%[EXIF:DateTimeOriginal]', abs], { timeout: 20000 });
    const parts = String((r2 && r2.stdout) || '').trim().split('|').map((x) => { const t = String(x || '').trim(); return t ? t : null; });
    const mk = parts[0] || null, md = parts[1] || null, dt2 = parts[2] || null;
    if (mk || md || dt2) return { has: true, make: mk, model: md, dt: dt2 };
  } catch (e) { /* الاحتياط تحت */ }
  try {
    const r = spawnSync('/usr/bin/gm', ['identify', '-verbose', abs], { timeout: 20000 });
    const out = String((r && r.stdout) || '');
    const get = (k) => { const m = out.match(new RegExp('exif:' + k + '=([^\\n]+)')); return m ? m[1].trim() : null; };
    const make = get('Make'), model = get('Model'), dt = get('DateTimeOriginal') || get('DateTime') || get('DateTimeDigitized');
    return { has: !!(make || model || dt), make, model, dt };
  } catch (e) { return { has: false, make: null, model: null, dt: null }; }
}
// ===== طبقة ٥: بصمة إدراكية (pHash 8x8) =====
function pHash(abs) {
  try {
    const r = spawnSync('/usr/bin/gm', ['convert', abs, '-resize', '8x8!', '-colorspace', 'Gray', '-depth', '8', 'txt:-'], { timeout: 20000 });
    const out = String((r && r.stdout) || '');
    const vals = [];
    for (const line of out.split('\n')) { const m = line.match(/gray\((\d+)/); if (m) vals.push(+m[1]); }
    if (vals.length < 64) return null;
    const px = vals.slice(0, 64); const avg = px.reduce((a, b) => a + b, 0) / 64;
    let bits = ''; for (const v of px) bits += v >= avg ? '1' : '0';
    let hex = ''; for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  } catch (e) { return null; }
}
function ensureHashes() {
  try { D.db.exec("CREATE TABLE IF NOT EXISTS img_hashes (phash TEXT NOT NULL, kind TEXT, owner TEXT, attachment_id INTEGER, at TEXT NOT NULL, PRIMARY KEY(phash, owner))"); } catch (e) {}
}
// فحص كامل قبل الحفظ: مصدر + EXIF + تكرار. بيرمي 400/409 برسالة توجيهية.
function verify(abs, kind, source, owner) {
  ensure(); ensureHashes();
  check(kind, source);
  const ex = cameraOnly(kind) ? exifInfo(abs) : { has: true };
  if (cameraOnly(kind) && !ex.has) {
    const e = new Error('الصورة لا تحتوي على بيانات كاميرا (EXIF)، فليس واضحًا أنها مصوّرة من الموبايل. صوّر الرخصة نفسها الآن من كاميرا التطبيق وارفعها مرة أخرى.');
    e.status = 400; e.code = 'PHOTO_NO_EXIF'; e.en = 'This photo has no camera data (EXIF), so it does not look like it was taken with the phone. Photograph the document now with the app camera and upload it again.';
    throw e;
  }
  const h = pHash(abs);
  if (h) {
    const prev = D.db.prepare('SELECT owner, kind, at FROM img_hashes WHERE phash=?').get(h);
    if (prev && String(prev.owner || '') !== String(owner || '')) {
      const e = new Error('هذه الصورة مستخدمة من قبل على (' + prev.owner + '). مينفعش نفس الصورة تتحط على حسابين أو عربيتين — صوّر المستند الأصلي بنفسك.');
      e.status = 409; e.code = 'PHOTO_DUPLICATE'; e.en = 'This photo was already used for (' + prev.owner + '). The same photo cannot be attached to another account or truck — photograph the original document yourself.';
      throw e;
    }
  }
  return { exif: ex, phash: h };
}
function remember(hash, kind, owner, attachmentId) {
  if (!hash) return;
  try { ensureHashes(); D.db.prepare('INSERT OR IGNORE INTO img_hashes(phash,kind,owner,attachment_id,at) VALUES(?,?,?,?,?)').run(hash, String(kind || ''), String(owner || ''), attachmentId || null, D.now()); } catch (e) {}
}
// خريطة إنجليزي لرسايل الرفض — بيستخدمها سيرفر الأخطاء المركزي
const EN = {
  'صورة الرخصة يجب أن تُؤخذ بالكاميرا. هذه الصورة قادمة من المعرض/الاستديو وغير مقبولة. صوّر الرخصة نفسها الآن من التطبيق وارفعها مرة أخرى.': 'A licence photo must be taken with the camera. This one came from the gallery and is not accepted. Photograph the licence itself in the app and upload it again.',
  'قول الصورة جاية منين: كاميرا ولا معرض. الرخص والتأمين يجب أن تكون من الكاميرا — افتح الكاميرا من التطبيق وصوّر الرخصة نفسها.': 'Say where the photo came from: camera or gallery. Licences and insurance must be camera — open the camera in the app and photograph the document.',
  'الصورة لا تحتوي على بيانات كاميرا (EXIF)، فليس واضحًا أنها مصوّرة من الموبايل. صوّر الرخصة نفسها الآن من كاميرا التطبيق وارفعها مرة أخرى.': 'This photo has no camera data (EXIF), so it does not look like it was taken with the phone. Photograph the document now with the app camera and upload it again.',
};
// ===== حدود الحجم والأبعاد (2026-12-15، قرار محمد): الضغط في التطبيق، والسيرفر بيرفض الكبير =====
function limits() {
  let S = {}; try { S = D.getSettings() || {}; } catch (e) { S = {}; }
  const n = (v, d) => (Number.isFinite(+v) && +v > 0 ? +v : d);
  return { evMb: n(S.evidence_max_mb, 2), evPx: n(S.evidence_max_px, 2000), chatMb: n(S.chat_photo_max_mb, 2), chatPx: n(S.chat_photo_max_px, 2000) };
}
function dims(abs) {
  try { const r = spawnSync('/usr/bin/gm', ['identify', '-format', '%w %h', abs], { timeout: 15000 }); const m = String((r && r.stdout) || '').trim().split(/\s+/); const w = +m[0], h = +m[1]; return (w > 0 && h > 0) ? { w, h } : null; } catch (e) { return null; }
}
// بيرمي 400 لو الحجم أو الأبعاد أكبر من الحد
function checkSize(abs, bytes, kind, chat) {
  const L = limits(); const isChat = !!chat;
  const maxMb = isChat ? L.chatMb : L.evMb, maxPx = isChat ? L.chatPx : L.evPx;
  const mb = (Number(bytes) || 0) / 1048576;
  if (mb > maxMb) {
    const e = new Error('حجم الصورة ' + Math.round(mb * 10) / 10 + ' ميجا والحد ' + maxMb + ' ميجا. صغّر الصورة من التطبيق (1600 بكسل، حوالي 300 كيلو) وارفعها تاني.');
    e.status = 400; e.code = 'PHOTO_TOO_LARGE'; e.en = 'The photo is ' + Math.round(mb * 10) / 10 + ' MB and the limit is ' + maxMb + ' MB. Downscale it in the app and upload again.';
    throw e;
  }
  const d = dims(abs);
  if (d && (d.w > maxPx || d.h > maxPx)) {
    const e = new Error('أبعاد الصورة ' + d.w + '×' + d.h + ' والحد ' + maxPx + ' بكسل. صغّرها من التطبيق وارفعها تاني.');
    e.status = 400; e.code = 'PHOTO_TOO_WIDE'; e.en = 'The photo is ' + d.w + 'x' + d.h + ' px and the limit is ' + maxPx + ' px. Downscale it in the app and upload again.';
    throw e;
  }
  return { w: d ? d.w : null, h: d ? d.h : null, mb: Math.round(mb * 100) / 100 };
}
module.exports = { ensure, norm, meta, check, cameraOnly, exifInfo, pHash, verify, remember, EN, limits, checkSize, dims };

