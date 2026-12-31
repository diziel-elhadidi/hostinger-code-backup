'use strict';
// تصدير البيانات لجوجل شيت (اتجاه واحد: النظام ← الشيت).
// GET /api/sheet-export  بهيدر X-Sync-Key  → كل الجداول غير المالية بنفس ما يراه دور "مسؤول بيانات".
// المفتاح يتولد تلقائياً ويُحفظ في ملف داخل مجلد البيانات، ويراه مدير النظام فقط من /api/sheet-key.
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const M = require('./meta'); const D = require('./db'); const K = require('./compute');

const KEY_FILE = path.join(D.DATA_DIR, 'sheet-sync.key');
// الشيتات المُصدَّرة ثابتة (نفس ما كان يُصدَّر قبل فصل الأقسام)، ومن غير أي حقل مالي
const EXPORT_ENTS = ['employees', 'parties', 'leads', 'interactions', 'trailers', 'trucks', 'drivers', 'offers', 'operations', 'supplier_change_requests', 'projects', 'driver_moves'];
const EXTRA = { supplier_change_requests: [{ k: 'created_at', l: 'تاريخ الطلب', t: 'date' }] };

function getKey(create) {
  try { const k = fs.readFileSync(KEY_FILE, 'utf8').trim(); if (k.length >= 32) return k; } catch {}
  if (!create) return null;
  const k = crypto.randomBytes(32).toString('base64url');
  fs.writeFileSync(KEY_FILE, k + '\n', { mode: 0o600 });
  return k;
}
function rotateKey() { try { fs.unlinkSync(KEY_FILE); } catch {} return getKey(true); }
// UJ-RP-10 (بند 367): المفتاح يتعمل أول تشغيل تلقائيًا. قبل كده كان الملف بيتعمل بس لما المالك يفتح
// /api/sheet-key، فأي طلب تصدير كان بيرجع 401 حتى بالمفتاح الصح. المفتاح نفسه مايتطبعش في أي رد.
try { getKey(true); } catch (e) {}

function keyOk(given) {
  const real = getKey(false) || getKey(true); if (!real || typeof given !== 'string' || !given) return false;
  const a = crypto.createHash('sha256').update(given).digest(), b = crypto.createHash('sha256').update(real).digest();
  return crypto.timingSafeEqual(a, b);
}

// حد للمحاولات الخاطئة (مستقل عن حد تسجيل الدخول)
let bad = { n: 0, t: 0 };
function throttled() { return bad.n >= 20 && Date.now() - bad.t < 15 * 60000; }
function noteFail() { if (Date.now() - bad.t > 15 * 60000) bad.n = 0; bad.n++; bad.t = Date.now(); }

function build() {
  const comp = K.computeAll(); const tabs = {};
  for (const [e, def] of Object.entries(M.entities)) {
    if (!EXPORT_ENTS.includes(e)) continue;                              // الحسابات (ledger) وسجل العُهد لا تُصدَّر
    if (def.rowScoped) continue;                                         // المهام والمصروفات خاصة بأصحابها ولا تُصدَّر
    const fields = def.fields.filter(f => !f.fin && !f.hidden && !f.nosheet).map(f => ({ k: f.k, l: f.l, t: f.t })).concat(EXTRA[e] || []);
    const rows = comp.R[e].map(r => fields.map(f => { let v = r[f.k]; if (v === undefined || v === null) return ''; if (f.t === 'date' && typeof v === 'string') v = v.slice(0, 10); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) v = "'" + v; return v; }));   // نص يبدأ بعلامة معادلة يُكتب كنص حتى لا ينفَّذ في الشيت
    tabs[e] = { title: def.title, fields, rows };
  }
  return { generated_at: new Date().toISOString(), today: K.todayISO(), tabs };
}

// 2026-12-22 (أمر main): عمر المفتاح — آخر تدوير من سجل التدقيق، وتحذير لما يعدّي ٩٠ يوم
const KEY_MAX_DAYS = 90;
function keyAge() {
  let at = null;
  try { const r = D.db.prepare("SELECT at FROM audit WHERE action='sheet_key_rotate' ORDER BY id DESC LIMIT 1").get(); at = r ? r.at : null; } catch (e) {}
  const days = at ? Math.floor((Date.now() - (Date.parse(String(at).replace(' ', 'T'))) ) / 864e5) : null;
  return { changed_at: at, age_days: days, stale: days == null ? false : days >= KEY_MAX_DAYS, max_days: KEY_MAX_DAYS };
}

module.exports = { getKey, rotateKey, keyOk, build, throttled, noteFail, keyAge, KEY_MAX_DAYS };
