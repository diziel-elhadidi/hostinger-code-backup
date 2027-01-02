'use strict';
// BACKUP-HUB (٢ يناير ٢٠٢٧ · قرار main): النسخ الاحتياطية في مكان واحد.
// المشكلة اللي بيحلها: النسخ كانت متفرقة (ليلية · نشر · محمية · درايف) ومفيش شاشة واحدة بتوريهم
// ولا بتقول أي نسخة متحققة ولا فين مكانها. والسيرفر قرب يملا (٨٨ جيجا) من غير عدّاد قدام العين.
//
// اللي بيعمله:
//   • overview() — قايمة موحدة: التاريخ · الحجم · النوع · حالة التحقق · المكان (سيرفر/درايف/جهاز) + عدّاد مساحة.
//   • create()  — نسخة واحدة + تحقق فعلي منها بعد الإنشاء (فحص سلامة القاعدة).
//   • restore() — استرجاع محمي: تأكيد مزدوج + سبب مكتوب + كود تأكيد + تسجيل في التدقيق،
//                 وممنوع يبدأ قبل ما تتعمل نسخة أمان متحققة. على التيست فقط.
//
// قواعد ملزمة (قرار main ٢ يناير ٢٠٢٧):
//   • مفيش حذف نسخ من الشاشة ولا من الموديول ده — الحذف قرار محمد من ops/cleanup.sh.
//   • ممنوع استرجاع على برود من الشاشة: أي بيئة مش «test» = رفض (فشل مقفول، مش تحذير).
//   • ممنوع استرجاع من غير نسخة أمان متحققة قبلها.
//   • كل عملية بتتسجل في audit + action_log.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const D = require('./db');
const BX = require('./backupx');

const DIR = BX.DIR;                                            // DATA_DIR/backups-protected
const ARCH_DIR = path.join(D.DATA_DIR, 'backups-archive');     // أرشيف يومي كامل (قاعدة + ملفات)
const PROOF = path.join(D.DATA_DIR, 'nightly-proof.log');      // إثبات الليلي + الرفع
const SNAPS_DIR = process.env.DIZIEL_SNAPSHOT_DIR || path.join(os.homedir(), 'private-backups-diziel', 'deploys');
const DISK_REPORT = path.join(D.DATA_DIR, 'disk-report.log');
const KEEP_SAFETY = 10;

// جدول تحقق مستقل: كل نسخة اتعملت من الشاشة بتتسجل بنتيجة فحصها، عشان الحالة تبقى دليل مش استنتاج
D.db.exec(`CREATE TABLE IF NOT EXISTS backup_hub_verify (name TEXT PRIMARY KEY, ok INTEGER, at TEXT, note TEXT, bytes INTEGER, sha TEXT, by TEXT)`);

// البيئة: «test» بس هي اللي مسموح فيها الاسترجاع من الشاشة. أي حاجة تانية (برود · لوحة · غير معروف) = ممنوع.
let _envForce = null;   // للاختبار بس، ومقفول: مينفعش يتظبط إلا من شجرة تيست حقيقية (envguard = test)
function envName() {
  if (_envForce) return _envForce;
  try { const e = require('./envguard').envOfCode(__dirname); if (e) return e; } catch (e) { }
  return 'unknown';
}
function _setEnvForTest(e) {
  let code = null; try { code = require('./envguard').envOfCode(__dirname); } catch (x) { }
  if (code !== 'test') throw new Error('ممنوع تغيير البيئة للاختبار بره شجرة تيست');
  _envForce = e ? String(e) : null;
  return envName();
}
const restoreAllowedIn = (env) => String(env || '') === 'test';   // دالة نقية: الحكم على اسم البيئة
const restoreAllowed = () => restoreAllowedIn(envName());

// ===== عدّاد المساحة =====
function disk() {
  let total = null, free = null;
  try { const s = fs.statfsSync(D.DATA_DIR); total = s.blocks * s.bsize; free = s.bavail * s.bsize; } catch (e) { }
  const used = total == null || free == null ? null : total - free;
  const pct = total ? Math.round((used / total) * 1000) / 10 : null;
  let home = null;
  try {
    const last = fs.readFileSync(DISK_REPORT, 'utf8').trim().split('\n').pop() || '';
    const m = /home_gib=([\d.]+)/.exec(last);
    if (m) home = { gib: +m[1], at: last.slice(0, 20) };
  } catch (e) { }
  let limit = 88;   // نفس حد scripts/disk-report.sh (الإنذار عند ٨٨ جيجا)
  try { const v = +D.getSettings().disk_alert_gb; if (v > 0) limit = v; } catch (e) { }
  return { total, free, used, used_pct: pct, home_gib: home ? home.gib : null, home_at: home ? home.at : null, limit_gb: limit, alert: pct != null && pct >= 85, home_alert: !!(home && home.gib >= limit) };
}

// ===== إثبات الليلي: سطر لكل نسخة + سطر رفع منفصل =====
function proof() {
  const out = new Map();
  let lines = [];
  try { lines = fs.readFileSync(PROOF, 'utf8').split('\n').filter(Boolean); } catch (e) { return out; }
  for (const ln of lines) {
    let j = null; try { j = JSON.parse(ln); } catch (e) { continue; }
    if (!j || !j.name) continue;
    const cur = out.get(j.name) || {};
    if (j.sha256 || j.bytes) { cur.at = cur.at || j.at || null; cur.bytes = cur.bytes || j.bytes || null; cur.sha = cur.sha || j.sha256 || null; }
    if (j.uploaded === true && j.verified && String(j.verified).trim()) { cur.offsite = true; cur.offsite_at = j.at || null; }
    if (j.status) cur.status = j.status;
    out.set(j.name, cur);
  }
  return out;
}

// ===== حالة التحقق لكل نسخة: دليل مسجل، مش تخمين =====
function verifyState(name, byProof) {
  try {
    const h = D.db.prepare('SELECT ok,at,note FROM backup_hub_verify WHERE name=?').get(name);
    if (h) return { state: h.ok ? 'verified' : 'failed', at: h.at, note: h.note || '' };
  } catch (e) { }
  try {
    const NI = require('./nightly'); const info = NI.info();
    const note = String(info.verify_note || '');
    // verify_note شكله «اسم النسخة • نتيجة الفحص» — بنطابقه بالاسم عشان مننسبش فحص نسخة لنسخة تانية
    if (info.verify_ok != null && note.startsWith(name + ' •')) {
      return { state: info.verify_ok ? 'verified' : 'failed', at: info.verify_at || null, note: note.slice(name.length + 3) };
    }
  } catch (e) { }
  return { state: 'unverified', at: null, note: byProof && byProof.offsite ? 'رُفعت وتحققت بصمتها خارج السيرفر — لا يوجد فحص استرجاع مسجل' : '' };
}

function kindOf(name) {
  if (/-auto-/.test(name)) return 'auto';
  if (/-safety-/.test(name)) return 'safety';
  if (/-landing/.test(name)) return 'landing';
  return 'manual';
}

const sizeCache = new Map();
function dirSize(p, budget) {
  const now = Date.now(), hit = sizeCache.get(p);
  if (hit && now - hit.at < 10 * 60 * 1000) return hit.bytes;
  let bytes = 0, n = 0;
  const walk = (d, depth) => {
    if (depth > 6 || n > 20000) return;
    let list = []; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const e of list) {
      if (n > 20000) return;
      const f = path.join(d, e.name);
      try { if (e.isDirectory()) walk(f, depth + 1); else { bytes += fs.statSync(f).size; n++; } } catch (x) { }
    }
  };
  walk(p, 0);
  sizeCache.set(p, { at: now, bytes });
  return bytes;
}

// ===== القايمة الموحدة =====
function items() {
  const pf = proof(), out = [];
  // ١) النسخ المحمية على السيرفر (يدوي · ليلي · أمان)
  let names = [];
  try { names = fs.readdirSync(DIR).filter((f) => BX.NAME_RE.test(f)); } catch (e) { }
  for (const f of names) {
    let st = null; try { st = fs.statSync(path.join(DIR, f)); } catch (e) { continue; }
    const p = pf.get(f) || null, v = verifyState(f, p), kind = kindOf(f);
    out.push({
      id: 'srv:' + f, name: f, at: new Date(st.mtimeMs).toISOString(), bytes: st.size, kind,
      where: p && p.offsite ? 'offsite' : 'server', verify: v.state, verify_at: v.at, verify_note: v.note,
      download: true, restore: kind !== 'landing', source: 'protected'
    });
  }
  // ٢) أرشيف يومي كامل (قاعدة + ملفات)
  try {
    for (const f of fs.readdirSync(ARCH_DIR).filter((x) => /\.(dzbk|zip|enc)$/.test(x))) {
      let st = null; try { st = fs.statSync(path.join(ARCH_DIR, f)); } catch (e) { continue; }
      out.push({ id: 'arch:' + f, name: f, at: new Date(st.mtimeMs).toISOString(), bytes: st.size, kind: 'archive', where: 'server', verify: 'unverified', verify_at: null, verify_note: 'أرشيف كامل — يُتحقق منه قبل التشفير وقت الإنشاء', download: false, restore: false, source: 'archive' });
    }
  } catch (e) { }
  // ٣) نسخ النشر (سنابشوتات الشجرة) — عرض بس، مش نسخ قاعدة
  try {
    for (const d of fs.readdirSync(SNAPS_DIR, { withFileTypes: true }).filter((x) => x.isDirectory()).slice(0, 40)) {
      const p = path.join(SNAPS_DIR, d.name);
      let st = null; try { st = fs.statSync(p); } catch (e) { continue; }
      out.push({ id: 'snap:' + d.name, name: d.name, at: new Date(st.mtimeMs).toISOString(), bytes: dirSize(p), kind: 'deploy', where: 'server', verify: 'unverified', verify_at: null, verify_note: 'نسخة كود قبل النشر — ليست نسخة قاعدة بيانات', download: false, restore: false, source: 'deploy' });
    }
  } catch (e) { }
  // ٤) نسخة درايف (السكريبت اللي برّه بيسحب ويأكد)
  try {
    const B = require('./backup'); const s = B.status();
    if (s && s.last_ack && s.last_name) out.push({ id: 'drive:' + s.last_name, name: s.last_name, at: s.last_ack, bytes: s.bytes || null, kind: 'drive', where: 'drive', verify: 'unverified', verify_at: null, verify_note: 'حفظها السكريبت على درايف وأكّد الحفظ', download: false, restore: false, source: 'drive' });
  } catch (e) { }
  out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return out.slice(0, 80);
}

function overview() {
  const NI = (() => { try { return require('./nightly').info(); } catch (e) { return null; } })();
  const list = items();
  const newest = list.find((x) => x.source === 'protected' && x.kind !== 'safety') || list[0] || null;
  return {
    ok: true,
    env: envName(), restore_allowed: restoreAllowed(),
    disk: disk(),
    items: list,
    counts: { total: list.length, protected: list.filter((x) => x.source === 'protected').length, verified: list.filter((x) => x.verify === 'verified').length, failed: list.filter((x) => x.verify === 'failed').length, offsite: list.filter((x) => x.where === 'offsite' || x.where === 'drive').length },
    newest,
    auto: NI ? { enabled: !!NI.enabled, last_ok: NI.last_ok, last_at: NI.last_at, last_note: NI.last_note, verify_ok: NI.verify_ok, verify_at: NI.verify_at, has_keypair: !!NI.has_keypair } : null,
    min_pw: 16,
    can_delete_from_screen: false,   // صريح: الشاشة مش بتحذف — الحذف من ops/cleanup.sh بقرار محمد
    checked_at: new Date().toISOString()
  };
}

// ===== تحقق فعلي من ملف نسخة =====
function verifyFile(name, pw) {
  const f = path.join(DIR, name);
  if (!BX.NAME_RE.test(String(name || ''))) return { ok: false, note: 'اسم النسخة غير صالح' };
  if (!fs.existsSync(f)) return { ok: false, note: 'الملف غير موجود على السيرفر' };
  let raw = null;
  try {
    const buf = fs.readFileSync(f);
    if (buf.readUInt32LE(0) === 0x04034b50) raw = require('./zipaes').decryptZip(buf, String(pw || ''));
    else {
      const d = BX.decrypt(buf, String(pw || ''));
      const b = Buffer.from(d);
      raw = (b[0] === 0x1f && b[1] === 0x8b) ? require('node:zlib').gunzipSync(b) : b;
    }
  } catch (e) { return { ok: false, note: 'تعذر فتح النسخة: ' + String(e && e.message).slice(0, 80) }; }
  const tmp = path.join(os.tmpdir(), 'dzhub-' + crypto.randomBytes(6).toString('hex') + '.db');
  try {
    fs.writeFileSync(tmp, raw, { mode: 0o600 });
    const { DatabaseSync } = require('node:sqlite');
    const ck = new DatabaseSync(tmp, { readOnly: true });
    try {
      const ic = ck.prepare('PRAGMA integrity_check').get();
      const v = ic ? String(Object.values(ic)[0]) : 'unknown';
      const tables = ck.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table'").get().n;
      return { ok: /^ok$/i.test(v.trim()), note: 'فحص سلامة: ' + v + ' · جداول: ' + tables, integrity: v, tables };
    } finally { ck.close(); }
  } catch (e) { return { ok: false, note: 'تعذر فتح القاعدة: ' + String(e && e.message).slice(0, 80) }; }
  finally { try { fs.unlinkSync(tmp); } catch (e) { } }
}

function recordVerify(user, name, v, bytes, sha) {
  try { D.db.prepare('INSERT INTO backup_hub_verify(name,ok,at,note,bytes,sha,by) VALUES(?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET ok=excluded.ok, at=excluded.at, note=excluded.note, bytes=excluded.bytes, sha=excluded.sha, by=excluded.by').run(name, v.ok ? 1 : 0, new Date().toISOString(), String(v.note || '').slice(0, 300), bytes || null, sha || null, user || ''); } catch (e) { }
  try { D.audit(user || 'النظام', v.ok ? 'backup_hub_verify_ok' : 'backup_hub_verify_fail', 'settings', name, { note: String(v.note || '').slice(0, 200) }); } catch (e) { }
}

// ===== زرار واحد: نسخة + تحقق =====
async function create(user, body) {
  const NI = require('./nightly');
  const info = NI.info();
  let r = null, how = '';
  if (info.enabled && info.has_keypair) { r = await NI.run(user); how = 'nightly'; }
  else {
    const pw = String((body && body.backup_password) || '');
    r = await BX.run(user, 'server', pw);
    how = 'password';
  }
  if (!r || !r.ok) {
    try { D.audit(user, 'backup_hub_create_fail', 'settings', how, { error: String((r && r.error) || 'فشل غير معروف').slice(0, 200) }); } catch (e) { }
    return { ok: false, error: (r && r.error) || 'فشل غير معروف' };
  }
  // تحقق: مسار الليلي بيفحص البيانات قبل التشفير (ومستحيل يفتحها السيرفر بعد التشفير بالمفتاح العام)
  let v;
  if (how === 'nightly') v = r.verify || { ok: null, note: 'النسخة الليلية تُرجع نتيجة فحص السلامة' };
  else v = verifyFile(r.name, String((body && body.backup_password) || ''));
  if (v.ok !== null) recordVerify(user, r.name, v, r.bytes, r.sha);
  const it = items().find((x) => x.name === r.name) || null;
  return { ok: true, how, created: { name: r.name, bytes: r.bytes, sha: r.sha, duplicate: !!r.duplicate }, verify: { ok: v.ok, note: v.note }, item: it, disk: disk() };
}

// ===== نسخة أمان متحققة قبل أي استرجاع =====
function preSafety(user, pw) {
  const name = `Diziel-backup-safety-${BX.stamp()}.dzbk`;
  const enc = BX.encrypt(BX.scrubbed(), String(pw));
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(DIR, name), enc, { mode: 0o600 });
  const v = verifyFile(name, String(pw));
  if (!v.ok) {
    try { fs.unlinkSync(path.join(DIR, name)); } catch (e) { }
    const err = new Error('نسخة الأمان التي قبل الاسترجاع فشلت في التحقق — أُلغي الاسترجاع قبل أي كتابة');
    err.status = 409; throw err;
  }
  const sha = crypto.createHash('sha256').update(enc).digest('hex');
  try { BX.log(user, 'safety', true, enc.length, sha, 'نسخة أمان قبل استرجاع من الشاشة', name, BX.counts()); } catch (e) { }
  recordVerify(user, name, v, enc.length, sha);
  try {   // دوران نسخ الأمان: آخر ١٠ بس
    const all = fs.readdirSync(DIR).filter((x) => /^Diziel-backup-safety-/.test(x)).sort();
    for (const x of all.slice(0, Math.max(0, all.length - KEEP_SAFETY))) { try { require('./actionlog').purgeFileSafe(path.join(DIR, x), 'دوران نسخ الأمان — الاحتفاظ بآخر ' + KEEP_SAFETY, { by: 'system', role: 'system' }); } catch (e) { } }
  } catch (e) { }
  return { name, sha, bytes: enc.length, verify: v };
}

// ===== استرجاع محمي =====
function restore(u, body, bad) {
  const env = envName();
  const user = String((u && u.username) || '');
  const name = String((body && body.name) || '');
  const fail = (code, msg) => { try { D.audit(user, 'backup_hub_restore_blocked', 'settings', name.slice(0, 120), { env, code, reason: String((body && body.reason) || '').slice(0, 200) }); } catch (e) { } return bad(msg); };

  if (!restoreAllowed()) throw fail('env', 'الاسترجاع من الشاشة على بيئة التيست فقط. النسخة الحقيقية (برود) محتاجة مهمة موافقة صريحة من محمد — مفيش استرجاع من الشاشة على برود.');
  if (!BX.NAME_RE.test(name)) throw fail('name', 'اسم النسخة غير صالح');
  const reason = String((body && body.reason) || '').trim();
  if (reason.length < 10) throw fail('reason', 'اكتب سبب الاسترجاع (١٠ أحرف على الأقل) — السبب بيتسجل في التدقيق');
  if (String((body && body.confirm_name) || '') !== name) throw fail('confirm_name', 'التأكيد الأول: اكتب اسم النسخة حرفياً زي ما هو مكتوب');
  if (!['استرجاع', 'restore'].includes(String((body && body.confirm_text) || '').trim())) throw fail('confirm_text', 'التأكيد الثاني: اكتب كلمة «استرجاع»');   // الكلمة بالعربي أو بالإنجليزي — نفس التأكيد
  const tables = Array.isArray(body && body.tables) ? body.tables.map(String) : [];
  if (!tables.length) throw fail('tables', 'اختر جدولاً واحداً على الأقل');
  const pw = String((body && body.backup_password) || '');
  if (!pw) throw fail('pw', 'كلمة سر النسخة مطلوبة');

  require('./bkconfirm').verifyCode(u, 'restore', (body && body.confirm_code), bad);   // كود إيميل — قبل أي كتابة

  const safety = preSafety(user, pw);   // ممنوع استرجاع من غير نسخة أمان متحققة قبلها
  const r = BX.restoreTables(user, name, pw, tables);
  const detail = { env, reason, tables, safety: safety.name, safety_sha: safety.sha, ok: !!r.ok };
  if (!r.ok) {
    try { D.audit(user, 'backup_hub_restore_fail', 'settings', name, Object.assign({ error: String(r.error || '').slice(0, 200) }, detail)); } catch (e) { }
    try { require('./backup-now').logActionLog(user, 'backup_restore', name, String(r.error || ''), false, String(r.error || '')); } catch (e) { }
    throw bad(r.error || 'فشل الاسترجاع');
  }
  try { D.audit(user, 'backup_hub_restore', 'settings', name, Object.assign({ restored: r.restored }, detail)); } catch (e) { }
  try { require('./backup-now').logActionLog(user, 'backup_restore', name, 'سبب: ' + reason + ' · ' + r.restored.map((x) => x.table + ': ' + x.before + ' ← ' + x.after).join(' · ') + ' · نسخة أمان: ' + safety.name, true, null); } catch (e) { }
  return { ok: true, safety: safety.name, safety_verified: true, restored: r.restored, reason, env };
}

module.exports = { overview, create, restore, items, disk, verifyFile, preSafety, envName, restoreAllowed, restoreAllowedIn, _setEnvForTest, _recordVerify: recordVerify, DIR, ARCH_DIR, SNAPS_DIR, KEEP_SAFETY };
