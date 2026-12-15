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
  return null;
};
function meta(b) {
  const g = (v) => (v == null || String(v).trim() === '' ? null : v);
  return { source: norm(b && b.source), shot_at: g(b && (b.shot_at || b.shotAt)) ? String(b.shot_at || b.shotAt).slice(0, 40) : null, lat: Number.isFinite(+((b || {}).lat)) ? +b.lat : null, lng: Number.isFinite(+((b || {}).lng)) ? +b.lng : null };
}
// بيرمي 400 برسالة توجيهية لو النوع لازم كاميرا والـsource مش كاميرا
function check(kind, source) {
  if (!CAMERA_ONLY.test(String(kind || ''))) return true;
  if (source === 'camera') return true;
  const e = new Error(source === 'gallery'
    ? 'صورة الرخصة لازم تتاخد بالكاميرا. الصورة دي جاية من المعرض/الاستديو ومش مقبولة. صوّر الرخصة نفسها دلوقتي من التطبيق وارفعها تاني.'
    : 'قول الصورة جاية منين: كاميرا ولا معرض. الرخص والتأمين لازم كاميرا — افتح الكاميرا من التطبيق وصوّر الرخصة نفسها.');
  e.status = 400;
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
    const e = new Error('الصورة مفيهاش بيانات كاميرا (EXIF)، فمش واضح إنها متصوّرة من الموبايل. صوّر الرخصة نفسها دلوقتي من كاميرا التطبيق وارفعها تاني.');
    e.status = 400; e.en = 'This photo has no camera data (EXIF), so it does not look like it was taken with the phone. Photograph the document now with the app camera and upload it again.';
    throw e;
  }
  const h = pHash(abs);
  if (h) {
    const prev = D.db.prepare('SELECT owner, kind, at FROM img_hashes WHERE phash=?').get(h);
    if (prev && String(prev.owner || '') !== String(owner || '')) {
      const e = new Error('الصورة دي مستخدمة قبل كده على (' + prev.owner + '). مينفعش نفس الصورة تتحط على حسابين أو عربيتين — صوّر المستند الأصلي بنفسك.');
      e.status = 409; e.en = 'This photo was already used for (' + prev.owner + '). The same photo cannot be attached to another account or truck — photograph the original document yourself.';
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
  'صورة الرخصة لازم تتاخد بالكاميرا. الصورة دي جاية من المعرض/الاستديو ومش مقبولة. صوّر الرخصة نفسها دلوقتي من التطبيق وارفعها تاني.': 'A licence photo must be taken with the camera. This one came from the gallery and is not accepted. Photograph the licence itself in the app and upload it again.',
  'قول الصورة جاية منين: كاميرا ولا معرض. الرخص والتأمين لازم كاميرا — افتح الكاميرا من التطبيق وصوّر الرخصة نفسها.': 'Say where the photo came from: camera or gallery. Licences and insurance must be camera — open the camera in the app and photograph the document.',
  'الصورة مفيهاش بيانات كاميرا (EXIF)، فمش واضح إنها متصوّرة من الموبايل. صوّر الرخصة نفسها دلوقتي من كاميرا التطبيق وارفعها تاني.': 'This photo has no camera data (EXIF), so it does not look like it was taken with the phone. Photograph the document now with the app camera and upload it again.',
};
module.exports = { ensure, norm, meta, check, cameraOnly, exifInfo, pHash, verify, remember, EN };

