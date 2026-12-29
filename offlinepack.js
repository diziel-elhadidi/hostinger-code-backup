'use strict';
// offlinepack.js — UJ-NEW-23 خرائط أوفلاين للسواق · جزء السيرفر (بريف ١٨ · ٣٠ ديسمبر ٢٠٢٦)
// المزوّد: Protomaps/PMTiles — ملف واحد للمنطقة، مفيش خدمة مدفوعة لكل مستخدم.
// القواعد: الرابط موقّع ومؤقت، مفيش ملف مكشوف للعامة، sha256 مع كل تنزيل والتطبيق يرفض ملف ناقص،
// وأي منطقة أكبر من الحد الأقصى (settings.offline_pack_max_mb افتراضي ٤٠٠) بتتقسم.

const crypto = require('crypto');
const DEFAULTS = { max_mb: 400, link_ttl_min: 60, part_mb: 200 };

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const mb = (bytes) => Math.round((Number(bytes || 0) / (1024 * 1024)) * 10) / 10;

function cfgOf(settings) {
  const s = settings || {};
  return {
    max_mb: num(s.offline_pack_max_mb, DEFAULTS.max_mb),
    link_ttl_min: num(s.offline_link_ttl_min, DEFAULTS.link_ttl_min),
    part_mb: num(s.offline_part_mb, DEFAULTS.part_mb)
  };
}

const ensureSql = [
  "CREATE TABLE IF NOT EXISTS offline_packs (code TEXT PRIMARY KEY, region TEXT, bbox TEXT, path TEXT, bytes INTEGER, sha256 TEXT, built_at TEXT, active INTEGER DEFAULT 1)",
  "CREATE TABLE IF NOT EXISTS offline_downloads (id INTEGER PRIMARY KEY AUTOINCREMENT, driver TEXT, pack TEXT, at TEXT, bytes INTEGER, ip TEXT)"
];
function dbOf(d) {
  const db = d && d.db ? d.db : (() => { try { return require('./db').db; } catch (e) { return null; } })();
  if (!db) throw Object.assign(new Error('قاعدة البيانات مش متاحة'), { status: 500 });
  return db;
}
function ensure(db) { for (const q of ensureSql) db.exec(q); }
function secretOf(d) {
  if (d && d.secret) return String(d.secret);
  try { const S = require('./secrets'); if (S && typeof S.get === 'function') return String(S.get('offline_link') || ''); } catch (e) {}
  return '';
}
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ---- البناء: job بره مسار الطلب ----
function buildRegion(region, bbox, d) {
  const db = dbOf(d); ensure(db);
  const builder = d && d.build;
  if (typeof builder !== 'function') throw Object.assign(new Error('باني الملفات مش متاح — البناء job بره مسار الطلب'), { status: 503 });
  const at = (d && d.now) || new Date().toISOString();
  const buf = builder(region, bbox);           // Buffer للملف الناتج
  if (!buf || !buf.length) throw Object.assign(new Error('البناء رجع ملف فاضي'), { status: 500 });
  const bytes = buf.length;
  const hash = sha256(buf);
  const code = 'PK-' + String(region).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) + '-' + hash.slice(0, 8);
  db.prepare('INSERT INTO offline_packs(code,region,bbox,path,bytes,sha256,built_at,active) VALUES(?,?,?,?,?,?,?,1) ON CONFLICT(code) DO UPDATE SET bytes=excluded.bytes, sha256=excluded.sha256, built_at=excluded.built_at, active=1')
    .run(code, String(region), JSON.stringify(bbox || null), String((d && d.path) || ('docstore/offline/' + code + '.pmtiles')), bytes, hash, at);
  return { code, region: String(region), bytes, mb: mb(bytes), sha256: hash, built_at: at };
}

// التقسيم: منطقة أكبر من الحد الأقصى بتتقسم لأجزاء
function splitPlan(bytes, settings) {
  const c = cfgOf(settings);
  const total = Number(bytes || 0);
  if (!(total > 0)) return { parts: 0, part_mb: c.part_mb, max_mb: c.max_mb, oversized: false };
  const maxBytes = c.max_mb * 1024 * 1024;
  if (total <= maxBytes) return { parts: 1, part_mb: mb(total), max_mb: c.max_mb, oversized: false };
  const partBytes = Math.max(1, c.part_mb) * 1024 * 1024;
  return { parts: Math.ceil(total / partBytes), part_mb: c.part_mb, max_mb: c.max_mb, oversized: true };
}

// ---- الرابط الموقّع المؤقت ----
function signPayload(code, driver, exp) { return String(code) + '|' + String(driver) + '|' + String(exp); }
function linkFor(driver, region, d) {
  const db = dbOf(d); ensure(db);
  const row = db.prepare('SELECT * FROM offline_packs WHERE region=? AND active=1 ORDER BY built_at DESC LIMIT 1').get(String(region));
  if (!row) throw Object.assign(new Error('مفيش باك مبني للمنطقة دي'), { status: 404 });
  if (!row.sha256) throw Object.assign(new Error('الباك من غير بصمة — مفيش رابط'), { status: 409 });   // مفيش تنزيل من غير sha256
  const c = cfgOf((d && d.settings) || {});
  const nowMs = Number((d && d.now_ms) || Date.now());
  const exp = nowMs + c.link_ttl_min * 60000;
  const secret = secretOf(d);
  if (!secret) throw Object.assign(new Error('مفتاح التوقيع مش متاح'), { status: 500 });
  const sig = crypto.createHmac('sha256', secret).update(signPayload(row.code, driver, exp)).digest('hex');
  return {
    url: '/api/offline/packs/' + encodeURIComponent(row.code) + '?exp=' + exp + '&d=' + encodeURIComponent(String(driver)) + '&sig=' + sig,
    code: row.code, exp, exp_iso: new Date(exp).toISOString(), sha256: row.sha256, bytes: row.bytes, mb: mb(row.bytes)
  };
}

function verifyLink(code, exp, sig, driver, d) {
  const secret = secretOf(d);
  if (!secret) return { ok: false, reason: 'no_secret' };
  const nowMs = Number((d && d.now_ms) || Date.now());
  const e = Number(exp);
  if (!Number.isFinite(e)) return { ok: false, reason: 'bad_exp' };
  const expect = crypto.createHmac('sha256', secret).update(signPayload(code, driver, e)).digest('hex');
  const got = String(sig || '').toLowerCase();
  if (got.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(got))) return { ok: false, reason: 'bad_sig' };
  if (nowMs > e) return { ok: false, reason: 'expired' };
  return { ok: true };
}

// ---- التنزيل ----
function record(driver, pack, bytes, ip, d) {
  const db = dbOf(d); ensure(db);
  const at = (d && d.now) || new Date().toISOString();
  db.prepare('INSERT INTO offline_downloads(driver,pack,at,bytes,ip) VALUES(?,?,?,?,?)').run(String(driver), String(pack), at, Number(bytes || 0), String(ip || ''));
  return { driver: String(driver), pack: String(pack), at, bytes: Number(bytes || 0) };
}

module.exports = { DEFAULTS, cfgOf, buildRegion, splitPlan, linkFor, verifyLink, record, sha256, ensure, mb };
