'use strict';
// نسخة احتياطية ليلية تلقائية 12:00 ص بتوقيت القاهرة (قرار المالك 50994616 عبر Main، الخيار 1).
// بند 432 (2026-12-17، قرار محمد): بقت تتشفر بزوج عام/خاص بدل كلمة سر. السيرفر يشوف العام بس
// (bkkeypair.js)، والخاص بيتسلّم للمالك مرة واحدة وقت التوليد ومابيتخزنش على السيرفر خالص بعد كده.
// التشفير بالعام مايحتاجش الخاص، فالأتمتة فاضلة زي ما هي من غير أي تدخل من المالك كل ليلة —
// اللي بيتغيّر إن فك التشفير (التحقق/الاسترجاع) بقى محتاج الخاص اللي عند المالك، مش ممكن من السيرفر لوحده.
// الملفات القديمة (كلمة سر، MAGIC=DZBK1) لسه بتتقرا هنا للاسترجاع، بس مفيش نسخ جديدة بيها.
// الاحتفاظ: آخر 14 نسخة يومية + 8 نسخ أسبوعية (أقدم نسخة في كل أسبوع). الملفات: Diziel-backup-auto-YYYY-MM-DD-HHMM.dzbk في نفس مجلد النسخ المحمي.
// بند 347 (الموانع — إغلاق مؤكد): بند 432 فوق هو بالظبط الحل. المفتاح الخاص مش موجود على السيرفر خالص
// بعد التوليد (bkkeypair.js)، فسرقة السيرفر بكامله (بيانات + أي مفتاح موجود عليه) مش كافية لفك النسخ —
// لازم الخاص اللي عند المالك برّه (restore-nightly-dzbk2.js أداة استرجاع offline بتاخده من بره السيرفر).
// بند 144 (الموانع — إغلاق مؤكد): alertState() تحت — تنبيه error لو آخر محاولة فشلت (last_ok=0)، وwarn لو
// آخر نجاح أقدم من STALE_H ساعة (26 حاليًا — قرار مالك 51928975 عبر Main، ألغى حد 36 ساعة الأصلي في البند).
// بند 387: integrityCheckRaw() بتتنفذ تلقائيًا مع كل نسخة ليلية (سطر run() أسفل) — فحص سلامة واسترجاع فعلي
// (DatabaseSync قراءة فقط) قبل التشفير، مش مرة شهرية بس. **ملحوظة مهمة**: بعد بند 432، فحص استرجاع حقيقي
// للملف المشفّر النهائي (DZBK2) مستحيل من السيرفر لوحده بالتصميم (هو بالظبط اللي قفل بند 347) — فاختبار
// استرجاع شهري "على بيئة منفصلة" لازم يبقى يدوي من المالك بالمفتاح الخاص عبر restore-nightly-dzbk2.js،
// مش أتمتة سيرفر. ده قرار تصميم أمني، مش فجوة كود — ومحتاج يتسجل كقرار تشغيلي دوري عند محمد.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'); const D = require('./db'), BX = require('./backupx'); const { encryptZip } = require('./zipaes'); const BK = require('./bkcrypto');
const { withRetry, retryGapMs, RETRY_TRIES } = require('./backupretry');   // بند 147: ٣ محاولات بفاصل ٣٠ ثانية
D.db.exec('CREATE TABLE IF NOT EXISTS backup_auto (id INTEGER PRIMARY KEY CHECK (id=1), enabled INTEGER NOT NULL DEFAULT 0, pw_enc TEXT, set_by TEXT, set_at TEXT, last_day TEXT, last_at TEXT, last_ok INTEGER, last_note TEXT)');
for (const c of ['verify_ok INTEGER','verify_at TEXT','verify_note TEXT','last_success_at TEXT','last_tick_at TEXT','last_attempt_at TEXT']) { try { D.db.exec('ALTER TABLE backup_auto ADD COLUMN ' + c); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:22' });} }
const DAILY = 14, WEEKLY = 8, AUTO_RE = /^Diziel-backup-auto-(\d{4}-\d\d-\d\d)-\d{4}\.(dzbk|zip)$/;   // بند 344: dzbk افتراضي، zip القديم لسه مقروء
// بند 347 (2026-12-17): مفتاح ختم كلمة السر بقى برّه DATA_DIR (keyvault) — القراءة بتقع على القديم لحد الترحيل.
const _KV = require('./keyvault'), _KEYR = _KV.resolveRead(D.DATA_DIR, 'bk.key', path.join('keys', 'bk.key'));
const KEYF = _KEYR.path;
function key() {   // مفتاح السيرفر: 32 بايت عشوائي في مجلد منفصل (keys) صلاحياته 700 وبعيد عن مجلد النسخ. لا يُوضع في env لأن تغيير env يعمل Redeploy
  try { const k = fs.readFileSync(KEYF); if (k.length === 32) return k; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:28' });}
  // firstinstall-exception (أمر main 09:32Z): التوليد مسموح فقط لما لا كلمة سر مخزنة (تثبيت أول).
  let _hasPw = false; try { const _r = D.db.prepare("SELECT pw_enc FROM backup_auto WHERE id=1").get(); _hasPw = !!(_r && _r.pw_enc); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:30' });}
  if (_hasPw) { const _e = new Error("مفتاح النسخ مفقود: " + KEYF + " — لن يُولَّد مفتاح جديد تلقائيًا وفيه كلمة سر مخزنة. يجب استرجاع المفتاح الأصلي، أو قرار صريح من المالك ببدء مفتاح جديد."); _e.code = "BK_KEY_MISSING"; throw _e; }
  fs.mkdirSync(path.dirname(KEYF), { recursive: true, mode: 0o700 }); const _nk = crypto.randomBytes(32); fs.writeFileSync(KEYF, _nk, { mode: 0o600, flag: "wx" }); return fs.readFileSync(KEYF);
}
const seal = (pw) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv), ct = Buffer.concat([c.update(String(pw), 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64'); };
const unseal = (s) => { const b = Buffer.from(String(s), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); };

// حاجز قبل الحفظ (أمر main 09:33Z): كلمة السر تُقفل وتُفك فورًا بنفس المفتاح. أي عدم تطابق = رفض الحفظ.
const sealChecked = (pw) => {
  const enc = seal(pw); let back = null;
  try { back = unseal(enc); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:40' }); back = null; }
  if (back !== pw) { const e = new Error("حفظ كلمة سر النسخة مرفوض: القفل والفك غير متطابقين بنفس المفتاح — لم تُخزَّن كلمة السر."); e.code = "BK_SEAL_MISMATCH"; throw e; }
  return enc;
};const cairo = (dt) => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(dt || new Date()).reduce((o, x) => (o[x.type] = x.value, o), {}); return { day: `${f.year}-${f.month}-${f.day}`, h: +f.hour % 24, m: +f.minute }; };
const STALE_H = 26;   // قرار المالك 51928975 (عبر Main): تحذير لو آخر نجاح مضى 26 ساعة — يلغي 36 الخاصة بـ51150381
// بند 432: فحص السلامة على البيانات الخام مباشرة (من غير فك أي تشفير) — بيتنادى قبل التشفير بالعام
// وقت الإنشاء (مفيش فك ممكن بعد كده من السيرفر)، وكمان من verifyFile للملفات القديمة بعد ما تتفك بكلمة سرها.
function integrityCheckRaw(raw) {
  const tmp = path.join(require('node:os').tmpdir(), 'dzver-' + crypto.randomBytes(6).toString('hex') + '.db'); fs.writeFileSync(tmp, raw, { mode: 0o600 });
  try { const { DatabaseSync } = require('node:sqlite'); const b = new DatabaseSync(tmp, { readOnly: true }); const ic = b.prepare('PRAGMA integrity_check').get(); const names = new Set(b.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name)); b.close();
    const live = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name).filter(t => !/^(sessions|backup_|sec_|device_)/.test(t)); const miss = live.filter(t => !names.has(t));
    const okIc = ic && Object.values(ic)[0] === 'ok'; if (!okIc) return { ok: false, note: 'فحص السلامة فشل' }; if (miss.length > 3) return { ok: false, note: 'جداول ناقصة في النسخة: ' + miss.slice(0, 5).join('، ') };
    return { ok: true, note: `سليمة: ${names.size} جدول، فحص السلامة تمام` };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:53' }); return { ok: false, note: 'فشل الفحص: ' + String(e.message).slice(0, 80) }; } finally { try { fs.unlinkSync(tmp); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:53' });} }
}
function verifyFile(name, pw) {   // اختبار استرجاع للملفات القديمة (DZBK1/zip، كلمة سر): بيفك النسخة في ملف مؤقت ويفحص سلامتها. قراءة فقط ولا يلمس قاعدة اللايف
  const f = path.join(BX.DIR, name); let raw; try { const _b = fs.readFileSync(f);
    if (_b.subarray(0, 5).toString() === 'DZBK2') return { ok: null, note: 'الملف ده مشفّر بالمفتاح العام (بند 432) — السيرفر مش قادر يفكه من غير المفتاح الخاص اللي عند المالك. نتيجة الفحص وقت الإنشاء (قبل التشفير) محفوظة في verify_ok/verify_note.' };
    raw = _b.subarray(0, 5).toString() === 'DZBK1' ? BK.decrypt(_b, String(pw)) : require('./zipaes').decryptZip(_b, String(pw));
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:59' }); return { ok: false, note: 'تعذر فتح النسخة: ' + String(e.message).slice(0, 80) }; }
  return integrityCheckRaw(raw);
}
function saveVerify(name, v) { D.db.prepare('UPDATE backup_auto SET verify_ok=?, verify_at=?, verify_note=? WHERE id=1').run(v.ok ? 1 : 0, new Date().toISOString(), (name ? name + ' • ' : '') + v.note); D.audit('النظام', v.ok === null ? 'backup_verify_skip' : v.ok ? 'backup_verify_ok' : 'backup_verify_fail', 'settings', name || 'nightly', { note: v.note }); }
function verifyLatest(by) {   // إعادة فحص الملف الأخير: شغالة بس للملفات القديمة بكلمة سر. الجديدة (DZBK2) اتفحصت وقت الإنشاء ومفيش إعادة فحص من السيرفر لها.
  let fl = []; try { fl = fs.readdirSync(BX.DIR).filter(f => AUTO_RE.test(f)).sort().reverse(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:64' });} if (!fl.length) return { ok: false, error: 'لا توجد نسخة ليلية تُفحص بعد' };
  const name = fl[0]; let raw; try { raw = fs.readFileSync(path.join(BX.DIR, name)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:65' }); return { ok: false, error: 'تعذر فتح الملف' }; }
  if (raw.subarray(0, 5).toString() === 'DZBK2') return { ok: true, name, verified: null, note: 'آخر نسخة مشفّرة بالمفتاح العام — نتيجة الفحص وقت الإنشاء محفوظة، ومفيش إعادة فحص ممكنة من السيرفر (محتاجة الخاص اللي عند المالك).' };
  purgeStoredPassword(by);   // بند 347: مفيش كلمة سر بتتفك من السيرفر
  const r = row(); if (!r || !r.pw_enc) return { ok: false, error: 'آخر نسخة قديمة (بكلمة سر) — كلمة سرها مش متخزنة على السيرفر (بند 347). اكتبها إنت من قسم النسخة الليلية للفحص، أو استرجعها بأداة الاسترجاع اللي معاك.' };
  let pw; try { pw = unseal(r.pw_enc); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:69' }); return { ok: false, error: 'تعذر فك كلمة السر المخزنة' }; } const v = verifyFile(name, pw); saveVerify(name, v); D.audit(by || 'النظام', 'backup_verify_run', 'settings', name, { ok: v.ok }); return { ok: true, name, verified: v.ok, note: v.note };
}
function alertState() { const r = row();
  //   EX-000063: نسخة احتياطية مقفولة = خطر، لا صمت. يلزم تحذير واضح للمالك فيه من متى.
  const TN = (() => { try { return D.isTestEnv() ? 'نسخة التيست الليلية' : 'النسخة الليلية'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:73' }); return 'النسخة الليلية'; } })();
  if (!r || !r.enabled) { const ls = r && (r.last_success_at || r.last_at) ? (r.last_success_at || r.last_at) : null; const since = r && r.set_at ? String(r.set_at).slice(0, 10) : null; const days = ls ? Math.floor((Date.now() - new Date(ls).getTime()) / 864e5) : null;
    return { level: 'error', msg: TN + ' مقفلة' + (since ? ' من ' + since : '') + ' · آخر نسخة ناجحة ' + (ls ? String(ls).slice(0, 10) + (days != null ? ' (منذ ' + days + ' يوم)' : '') : 'ولا مرة') + '. النسخ الاحتياطي متوقف — افتح شاشة النسخ وفعّلها.' }; }
   const ls = r.last_success_at || (r.last_ok ? r.last_at : null), age = ls ? (Date.now() - new Date(ls).getTime()) / 36e5 : null;
  if (r.last_ok === 0 && r.last_note) return { level: 'error', msg: TN + ': آخر محاولة فشلت — ' + r.last_note };
  if (r.verify_ok === 0) return { level: 'error', msg: 'اختبار الاسترجاع لـ' + TN + ' فشل: ' + (r.verify_note || '') };
  if (age == null) { const st = r.set_at ? (Date.now() - new Date(r.set_at).getTime()) / 36e5 : 0; return st > STALE_H ? { level: 'warn', msg: TN + ' متفعلة بس ما اشتغلتش ولا مرة.' } : null; }
  if (age > STALE_H) return { level: 'warn', msg: TN + ': آخر نسخة ناجحة من ' + Math.floor(age) + ' ساعة (أكتر من ' + STALE_H + ').' }; return null; }

// 2026-12-17 (بلاغ main): نظام بيقول «عملت نسخة» وهو بيكتب صفر بايت. أي ملف .db في مجلدات النسخ
// لازم يعدّي فحصين: الحجم > 0، و PRAGMA integrity_check = ok. اللي يسقط بيتكتب في اللوج + سجل التدقيق.
// ملفات -wal / -shm مستثناة: صفر بايت فيها طبيعي بعد checkpoint.
function auditPlainBackups(dirs) {
  const list = Array.isArray(dirs) && dirs.length ? dirs : [
    path.join(D.DATA_DIR, 'backups'),
    path.join(require('node:os').homedir(), 'private-backups-diziel', 'db'),
  ];
  const out = { scanned: 0, bad: [], at: new Date().toISOString() };
  const logf = path.join(D.DATA_DIR, 'backup-guard.log');
  for (const dir of list) {
    let names = [];
    try { names = fs.readdirSync(dir).filter(f => /\.db$/i.test(f)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:94' }); continue; }
    for (const n of names) {
      const f = path.join(dir, n);
      let st; try { st = fs.statSync(f); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:97' }); continue; }
      if (!st.isFile()) continue;
      out.scanned++;
      let why = null;
      if (st.size === 0) why = 'حجم صفر بايت';
      else {
        let b = null;
        try {
          const { DatabaseSync } = require('node:sqlite');
          b = new DatabaseSync(f, { readOnly: true });
          const ic = b.prepare('PRAGMA integrity_check').get();
          const v = ic && Object.values(ic)[0];
          if (String(v) !== 'ok') why = 'integrity_check رجع: ' + String(v).slice(0, 80);
        } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:110' }); why = 'تعذر الفحص: ' + String((e && e.message) || e).slice(0, 80); }
        finally { try { if (b) b.close(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:111' });} }
      }
      if (why) {
        out.bad.push({ file: f, bytes: st.size, why });
        const line = out.at + ' BAD_BACKUP ' + f + ' bytes=' + st.size + ' why=' + why;
        try { fs.appendFileSync(logf, line + '\n', { mode: 0o600 }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:116' });}
        try { D.audit('النظام', 'backup_file_bad', 'settings', n, { file: f, bytes: st.size, why }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:117' });}
        try { console.error('[backup-guard] ' + line); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:118' });}
      }
    }
  }
  return out;
}
function why(e) {   // سبب الفشل بالعربي وبالخطوة المطلوبة (بلاغ المالك 51193236 عبر Main)
  const m = String((e && e.message) || e), c = e && e.code || '';
  if (c === 'BK_NO_KEYPAIR' || /مفيش مفتاح نسخة ليلية مولّد/.test(m)) return 'مفيش زوج مفاتيح نسخة ليلية مولّد لسه. افتح #/backup، ولّد الزوج من قسم النسخة الليلية، احفظ الخاص عندك، وبعدها اضغط شغّل نسخة الآن.';
  if (/Unsupported state|authenticate data|bad decrypt/i.test(m)) return 'مفتاح السيرفر اتغيّر عن اللي اتشفرت بيه كلمة سر نسخة قديمة (غالبًا بعد إعادة نشر). الحل: افتح #/backup واكتب كلمة سر النسخة القديمة تاني في قسم خاص بالملفات القديمة.';
  if (/EACCES|EPERM|EROFS/.test(c + m)) return 'السيرفر غير قادر على الكتابة في مجلد (keys أو النسخ): صلاحيات المجلد على الاستضافة. المطلوب من وكيل الاستضافة. التفاصيل: ' + m.slice(0, 90);
  if (/ENOSPC/.test(c + m)) return 'مساحة الاستضافة خلصت. فضّي مساحة وجرب تاني.';
  return m.slice(0, 160);
}
function diag() { const o = {}; const t = (d) => { try { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); const f = path.join(d, '.w' + process.pid); fs.writeFileSync(f, 'x'); fs.unlinkSync(f); return true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:132' }); return false; } };
  o.keys_writable = t(path.dirname(KEYF)); o.backups_writable = t(BX.DIR); try { const k = fs.readFileSync(KEYF); o.key_ok = k.length === 32; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:133' }); o.key_ok = false; }
  const kp = require('./bkkeypair').activeKey(); o.keypair_ok = !!(kp && kp.public_pem); o.keypair_kid = kp ? kp.kid : null;
  const r = row(); o.key_matches = null; if (r && r.pw_enc && o.key_ok) { try { unseal(r.pw_enc); o.key_matches = true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:135' }); o.key_matches = false; } }   // باقية للملفات القديمة بس
  try { const s = fs.statfsSync(D.DATA_DIR); o.free_mb = Math.round(s.bavail * s.bsize / 1048576); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:136' }); o.free_mb = null; } return o; }
const row = () => D.db.prepare('SELECT * FROM backup_auto WHERE id=1').get();
// بند 347: كلمة سر النسخة الليلية ممنوع تفضل على السيرفر. مفيش أي مسار بيكتب pw_enc (النسخة بقت بالمفتاح العام)،
// وأي قيمة قديمة متبقية بتتمسح أول ما الملف ده يتحمّل — مفتاح السيرفر (keys/bk.key) لسه قادر يفكها، وده اللي البند بيمنعه.
function purgeStoredPassword(by) {
  let r = null; try { r = row(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:141' }); return { purged: false, error: String(e && e.message || e).slice(0, 120) }; }
  if (!r || !r.pw_enc) return { purged: false };
  try {
    D.db.prepare('UPDATE backup_auto SET pw_enc=NULL WHERE id=1').run();
    try { D.audit(by || 'النظام', 'backup_pw_purged', 'settings', 'nightly', { reason: 'بند 347: كلمة سر النسخة الليلية اتشالت من السيرفر', at: new Date().toISOString() }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:145' });}
    return { purged: true };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:147' }); return { purged: false, error: String(e && e.message || e).slice(0, 120) }; }
}
try { purgeStoredPassword('النظام'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:149' });}

function info() { const r = row() || {};   // بند 147: الشاشة بتعرض سبب الفشل بالعربي (last_note) وإعدادات إعادة المحاولة
  const _retry = { tries: RETRY_TRIES, gap_seconds: Math.round(retryGapMs() / 1000), last_note_ar: r.last_note || null }; const kp = require('./bkkeypair').activeKey(); const fl = (() => { try { return fs.readdirSync(BX.DIR).filter(f => AUTO_RE.test(f)).sort().reverse(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:152' }); return []; } })(); return { retry: _retry, enabled: !!r.enabled, has_keypair: !!kp, keypair_kid: kp ? kp.kid : null, keypair_fingerprint: kp ? kp.fingerprint : null, keypair_created_at: kp ? kp.created_at : null, has_password: !!r.pw_enc, set_by: r.set_by || null, set_at: r.set_at || null, last_day: r.last_day || null, last_at: r.last_at || null, last_ok: r.last_ok == null ? null : !!r.last_ok, last_note: r.last_note || null, files: fl.length, newest: fl[0] || null, at: '00:00 بتوقيت القاهرة', keep_daily: DAILY, keep_weekly: WEEKLY, verify_ok: r.verify_ok == null ? null : !!r.verify_ok, verify_at: r.verify_at || null, verify_note: r.verify_note || null, alert: alertState(), diag: (r.last_ok === 0 || alertState()) ? diag() : null }; }
function setup(user, b, bad) {   // بند 432: بقت بس تشغيل/إيقاف. توليد المفتاح راوت منفصل (generateKeypair) عشان الخاص لازم يتعرض مرة واحدة في رد مستقل.
  if (b.enabled === false) { D.db.prepare('UPDATE backup_auto SET enabled=0 WHERE id=1').run(); D.audit(user, 'backup_auto_off', 'settings', 'nightly', {}); return { ok: true, auto: info() }; }
  const kp = require('./bkkeypair').activeKey(); if (!kp) throw bad('ولّد زوج مفاتيح النسخة الليلية الأول من زرار «توليد مفتاح النسخة» قبل التفعيل.');
  const t = new Date().toISOString();
  D.db.prepare('INSERT INTO backup_auto(id,enabled,set_by,set_at) VALUES(1,1,?,?) ON CONFLICT(id) DO UPDATE SET enabled=1, set_by=set_by, set_at=set_at').run(user, t);
  D.audit(user, 'backup_auto_on', 'settings', 'nightly', { keypair_kid: kp.kid, decision: '50994616+432 (عبر Main)' }); return { ok: true, auto: info() };
}
// بند 432: توليد/تدوير زوج المفاتيح. الخاص بيترجع في الرد مرة واحدة بس ومش بيتسجل في أي مكان.
function registerKeypair(user, publicPem, confirmReplace, bad) {
  let r; try { r = require('./bkkeypair').registerPublic(user, publicPem, !!confirmReplace); } catch (e) { throw bad(e.message); }
  D.db.prepare('INSERT INTO backup_auto(id,enabled,set_by,set_at) VALUES(1,0,?,?) ON CONFLICT(id) DO NOTHING').run(user, new Date().toISOString());
  return { ok: true, kid: r.kid, fingerprint: r.fingerprint, bits: r.bits, auto: info() };
}
function weekKey(day) { const d = new Date(day + 'T00:00:00Z'); const w = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - w); return d.toISOString().slice(0, 10); }
function prune() {   // آخر 14 يوم + أقدم نسخة من كل أسبوع لآخر 8 أسابيع
  let fl = []; try { fl = fs.readdirSync(BX.DIR).filter(f => AUTO_RE.test(f)).sort().reverse(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:168' }); return 0; }
  // 2026-12-21 (أمر محمد عبر main): مفيش مسح لنسخة محلية قبل تحقق فعلي من الرفع.
  // اللي بيتشال بس: نسخة عندها سطر رفع متحقق (uploaded:true + verified) وعدّت مدة الاحتفاظ.
  const verifiedNames = (() => { const st = new Set(); try { for (const ln of fs.readFileSync(path.join(D.DATA_DIR, 'nightly-proof.log'), 'utf8').split('\n')) { if (!ln) continue; let j = null; try { j = JSON.parse(ln); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:171' }); continue; } if (j && j.uploaded === true && j.verified && String(j.verified).trim() && j.name) st.add(j.name); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:171' }); } return st; })();
  const keep = new Set(fl.slice(0, DAILY)), weeks = new Map();
  for (const f of fl.slice().reverse()) { const wk = weekKey(f.match(AUTO_RE)[1]); if (!weeks.has(wk)) weeks.set(wk, f); }
  [...weeks.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, WEEKLY).forEach(([, f]) => keep.add(f)); let n = 0; for (const f of fl) if (!keep.has(f) && verifiedNames.has(f)) { try { require('./actionlog').purgeFileSafe(path.join(BX.DIR, f), 'دوران النسخ الأسبوعية — الاحتفاظ بآخر ' + WEEKLY, { by: 'system', role: 'system' }); n++; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:174' });} } return n;
}
let running = false;
// 2026-12-15 (قرار محمد): مسح الصور المنتهية — dry-run افتراضيًا، وسطر واحد في اللوج بالنتيجة
async function imgRetention() {
  try { const R = require('./imgretain'); const out = R.run(); return out; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:179' }); try { require('node:fs').appendFileSync(require('node:path').join(require('./db').DATA_DIR, 'img-retention.log'), new Date().toISOString() + ' ERR ' + String(e && e.message) + '\n'); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:179' });} return null; }
}
async function run(by) {   // يعمل مرة في اليوم (حسب تاريخ القاهرة)، أو يدويًا من المالك
  if (running) return { ok: false, error: 'نسخة شغالة بالفعل' }; running = true; const c = cairo(), r = row();
  try {
    const kp = require('./bkkeypair').activeKey();
    if (!r || !r.enabled || !kp) return { ok: false, error: 'النسخة الليلية لسه ما اتفعّلتش: ولّد زوج مفاتيح النسخة من قسم النسخة الليلية (واحفظ الخاص عندك)، وبعدها اضغط شغّل نسخة الآن.' };
    const fp = (() => { try { return BX.fingerprint(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:186' }); return null; } })(), dup = fp && BX.findDup(fp, 'auto'); if (dup) { const t0 = new Date().toISOString(); D.db.prepare('UPDATE backup_auto SET last_day=?, last_at=?, last_ok=1, last_success_at=?, last_note=? WHERE id=1').run(c.day, t0, t0, 'نسخة مطابقة موجودة بالفعل: ' + dup.name); D.audit(by || 'النظام', 'backup_duplicate_skipped', 'settings', dup.name, { dest: 'auto' }); return { ok: true, duplicate: true, name: dup.name, at: dup.at, msg: `نسخة مطابقة موجودة بالفعل: ${dup.name} (${BX.cairoT(dup.at)} بتوقيت القاهرة)` }; }
    // بند 432 (2026-12-17): مفتاح ملف عشوائي يشفّر البيانات (AES-256-GCM)، ومفتاح الملف نفسه بيتغلّف بالمفتاح العام (RSA-OAEP) ويتسجل جوه نفس الملف (DZBK2).
    // الفحص (integrity_check) بيتعمل على البيانات الخام قبل التشفير — بعد كده مفيش فك ممكن من السيرفر لوحده.
    const raw = BX.scrubbed(), cnt = BX.counts(); const vr = integrityCheckRaw(raw);
    const fileKey = crypto.randomBytes(32); const { kid, wrapped } = require('./bkkeypair').wrapKey(fileKey);
    const name = `Diziel-backup-auto-${c.day}-${String(c.h).padStart(2, '0')}${String(c.m).padStart(2, '0')}.dzbk`;
    const enc = await withRetry('التشفير والكتابة', async () => {
      const _e = BK.encryptKey(raw, fileKey, kid, wrapped);
      fs.mkdirSync(BX.DIR, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(BX.DIR, name), _e, { mode: 0o600 });
      return _e;
    });
    fileKey.fill(0);
    const sha = crypto.createHash('sha256').update(enc).digest('hex');
    const del = prune();
    saveVerify(name, vr); BX.log(by || 'تلقائي (12 ص)', 'server', true, enc.length, sha, 'نسخة ليلية (مفتاح عام ' + kid + ')' + (del ? ' • اتشال ' + del + ' قديمة' : ''), name, cnt, fp); D.db.prepare('UPDATE backup_auto SET last_day=?, last_at=?, last_ok=1, last_success_at=?, last_note=? WHERE id=1').run(c.day, new Date().toISOString(), new Date().toISOString(), name);

    // 2026-12-20 (بند ب من قرار Main): إثبات من طرفنا إن النسخة الليلية اتعملت وارتفعت — مش إثبات استلام.
    // الأجزاء (.part00/01/02) بتتولد عند سكريبت درايف برّه السيرفر، فمكتوب هنا صريح إن الاستلام/الرفع مش متأكدين من السيرفر.
    try {
      fs.appendFileSync(path.join(D.DATA_DIR, 'nightly-proof.log'), JSON.stringify({
        at: new Date().toISOString(), name, bytes: enc.length, sha256: sha, kid,
        status: 'اتعملت على السيرفر', upload: 'مش متأكد من السيرفر', delivery: 'NOT_CONFIRMED',
        parts: 'الأجزاء بتتولد عند سكريبت درايف برّه السيرفر'
      }) + '\n', { mode: 0o600 });
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:211' });}    D.audit(by || 'النظام', 'backup_auto_run', 'settings', name, { bytes: enc.length, sha, pruned: del, keypair_kid: kid, verify_ok: vr.ok }); return { ok: true, name, sha, bytes: enc.length, pruned: del, verify: vr };
  } catch (e) { const m = why(e) + (e && e.attempts ? ' (بعد ' + e.attempts + ' محاولات)' : ''); try { BX.log(by || 'تلقائي (12 ص)', 'server', false, 0, '', 'فشل النسخة الليلية: ' + m); D.db.prepare('UPDATE backup_auto SET last_day=?, last_at=?, last_ok=0, last_note=? WHERE id=1').run(c.day, new Date().toISOString(), m); D.audit(by || 'النظام', 'backup_auto_fail', 'settings', 'nightly', { note: m }); } catch (e2) { try { D.audit(by || 'النظام', 'backup_auto_fail', 'settings', 'nightly', { note: m.slice(0, 160) + ' (وتعذر تسجيل الفشل نفسه: ' + String(e2 && e2.message).slice(0, 60) + ')' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:212' });} } return { ok: false, error: 'فشل النسخة الليلية: ' + m }; }
  finally { running = false; }
}
// 51928975 (عبر Main): ميعاد مرن — آخر نجاح أقدم من 24 ساعة = النسخة مستحقة، وإعادة كل 30 دقيقة لحد النجاح. نبض كل دقيقة + كل محاولة بتتسجل في التدقيق، ومفيش خطأ بيتبلع.
const DUE_H = 24, RETRY_MIN = 30;
const due = (r) => { if (!r || !r.enabled) return false; try { if (!require('./bkkeypair').activeKey()) return false; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:217' }); return false; } const ls = r.last_success_at || (r.last_ok ? r.last_at : null); if (!ls) return true; return Date.now() - new Date(ls).getTime() > DUE_H * 36e5; };
let alertDay = '';
let retDay = '';
let rddDay = '';   // 2026-12-18 (بند 387): اختبار الاسترجاع الشهري — مرة في اليوم كحد أقصى، والشغل الفعلي أول الشهر
let adDay = '';   // 2026-12-14: جوب حذف الحسابات — مرة كل يوم (تاريخ القاهرة)
let imgDay = '';   // 2026-12-15: احتفاظ الصور — مرة كل يوم
// 2026-12-15: فحص عزل بيانات الوكلاء — مرة كل يوم
let isoDay = '';
// 2026-12-16: نسخة يومية للقاعدة المخدومة (VACUUM INTO) — مرة كل يوم بتاريخ القاهرة
let servedDay = '';
let planDay = '';   // UJ-PLAN-8/9: خطط النقل المتكررة — مرة كل يوم (تنبيه الموعد + توليد نسخة)
let stallDay = '';   // PROJ-STALL-ALERT: بنود لوحة الموقف اللي موعدها فات — مرة كل يوم
const LOG_MAX = 10 * 1024 * 1024;   // سقف 10 ميجا لكل لوج + نسخة واحدة قديمة (copytruncate)
function rotateLogs() {
  const out = [];
  for (const f of ['console.log', 'stderr.log']) {
    const p = path.join(__dirname, f);
    try { const st = fs.statSync(p); if (st.size < LOG_MAX) continue; fs.copyFileSync(p, p + '.1'); fs.truncateSync(p, 0); out.push([f, st.size]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:234' });}
  }
  if (out.length) { try { D.audit('النظام', 'log_rotate', 'settings', 'logs', { files: out }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:236' });} }
  return out;
}
   // احتفاظ البيانات: تقرير dry مرة في اليوم (قرار المالك 2026-12-11)
function pruneAutoTasks() {   // 2026-12-14: تقليم المهام الآلية الأقدم من 7 أيام — كان في backup-daily.sh الذي لا أحد يناديه، فمكانه هنا داخل التطبيق
  const cut = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19);
  let list = [];
  try {
    list = D.db.prepare("SELECT id, code FROM tasks WHERE (auto_key LIKE 'edit:%' OR kind='تعديل آلي') AND status NOT IN ('مكتملة','ملغاة') AND replace(substr(COALESCE(created_at,''),1,19),' ','T') < ?").all(cut);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:245' }); return { ok: false, error: String((e || {}).message || e).slice(0, 160) }; }
  if (!list.length) return { ok: true, archived: 0, cut: cut };
  const nowIso = new Date().toISOString();
  try {
    D.tx(() => { for (const r of list) D.db.prepare("UPDATE tasks SET status='ملغاة', updated_at=? WHERE id=? AND status NOT IN ('مكتملة','ملغاة')").run(nowIso, r.id); });
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:250' }); return { ok: false, error: String((e || {}).message || e).slice(0, 160) }; }
  try { D.audit('النظام', 'auto_tasks_archived', 'tasks', String(list.length), { codes: list.map((r) => r.code).slice(0, 50), cut: cut }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:251' });}
  return { ok: true, archived: list.length, codes: list.map((r) => r.code), cut: cut };
}
// 2026-12-16 (أمر main): نسخة يومية للقاعدة **المخدومة** — VACUUM INTO + فحص سلامة + حارس القاعدة الغلط + ضغط + تقليم.
// لماذا هنا: لا cron على الاستضافة (لا crontab/crond)، فالمجدول الوحيد المضمون هو نبض التطبيق.
async function servedDbCopy() {
  const zlib = require('node:zlib');
  const gzipAsync = require('node:util').promisify(zlib.gzip);
  const SRC = path.join(D.DATA_DIR, 'app.db');
  //   2026-12-16 (قرار main): مسار مطلق تحت DATA_DIR — لا معتمد على HOME
  const DIR = path.join(D.DATA_DIR, 'served-copies');
  // 2026-12-16 (قرار main): لو عُملت نسخة اليوم بالفعل لا نكررها — كل restart كان يعمل نسخة زائدة
  try {
    const st = JSON.parse(fs.readFileSync(path.join(D.DATA_DIR, 'served-db-copy.state.json'), 'utf8'));
    if (st && st.day === cairo().day && st.integrity === 'ok' && st.file) return { skipped: true, day: st.day, file: st.file, tables: st.tables, operations: st.operations, integrity: st.integrity };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:266' });}
  // 2026-12-17 (أمر main): الاسم بتاريخ القاهرة — الاسم القديم كان بتاريخ UTC فنسخة ١٧ ديسمبر اسمها 20261216 وبتدوّر ناقصة وهي موجودة.
  const _cz = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).reduce((o, x) => (o[x.type] = x.value, o), {});
  const stamp = `${_cz.year}${_cz.month}${_cz.day}-${_cz.hour}${_cz.minute}${_cz.second}`;
  const base = path.join(DIR, 'app-' + stamp + '.db');
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const { DatabaseSync } = require('node:sqlite');
  const s = new DatabaseSync(SRC, { readOnly: true });
  try { s.exec("VACUUM INTO '" + base.replace(/'/g, "''") + "'"); } finally { s.close(); }
  let out = {};
  const b = new DatabaseSync(base, { readOnly: true });
  try {
    const ic = b.prepare('PRAGMA integrity_check').get();
    const t = b.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table'").get().c;
    const q = (n) => { try { return b.prepare('SELECT count(*) c FROM "' + n + '"').get().c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:280' }); return -1; } };
    out = { integrity: String(Object.values(ic)[0]), tables: t, users: q('users'), parties: q('parties'), operations: q('operations') };
  } finally { b.close(); }
  if (out.integrity !== 'ok') { try { fs.unlinkSync(base); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:283' });} throw new Error('served-db integrity=' + out.integrity); }
  // 2026-12-16 (قرار main): حارس بنيوي ثابت — المخدومة 400 جدول والمتقاعدة 338، فالحد 350
  if (out.tables < 350 || out.tables < 0) { try { fs.unlinkSync(base); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:285' });} throw new Error('served-db wrong-db tables=' + out.tables); }
  const raw = (await fs.promises.stat(base)).size;
  // 2026-12-22 (أداء أول طلب): gzipSync كان بيقفل الـevent loop ٩.٦ ثانية على قاعدة ٦٠MB.
  // نفس المستوى (٩) ونفس البايتات الناتجة، بس غير متزامن — فالطلبات التانية بتتخدم أثناء الضغط.
  const gz = await gzipAsync(await fs.promises.readFile(base), { level: 9 });
  const blob = dzSeal(gz);
  const file = base + '.gz.enc';
  fs.writeFileSync(file, blob, { mode: 0o600 });
  try { fs.unlinkSync(base); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:293' });}
  const sha = crypto.createHash('sha256').update(blob).digest('hex');
  // تقليم: آخر 7 نسخ + أول نسخة في كل شهر
  try {
    const fl = fs.readdirSync(DIR).filter((f) => /^app-\d{8}-\d{6}\.db\.gz\.enc$/.test(f)).sort();
    const keep = new Set(fl.slice(-7));
    for (const m of new Set(fl.map((f) => f.slice(4, 10)))) { const first = fl.find((f) => f.slice(4, 10) === m); if (first) keep.add(first); }
    for (const f of fl) if (!keep.has(f)) { try { fs.unlinkSync(path.join(DIR, f)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:300' });} }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:301' });}
  const rec = Object.assign({ day: cairo().day, file: path.basename(file), enc: 'aes-256-gcm', gz: blob.length, raw, sha256: sha, at: new Date().toISOString() }, out);
  try { fs.writeFileSync(path.join(D.DATA_DIR, 'served-db-copy.state.json'), JSON.stringify(rec), { mode: 0o600 }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:303' });}
  return rec;
}
// 2026-12-16 (قرار main): تشفير النسخة بنفس مفتاح الليلي (DATA_DIR/keys/bk.key) — AES-256-GCM
// الصيغة: 'DZENC1' + iv(12) + tag(16) + ciphertext — نفس بناء seal/unseal فوق بس بترويسة تمييز للملف
function dzSeal(buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([Buffer.from('DZENC1', 'utf8'), iv, c.getAuthTag(), ct]);
}
function dzOpen(blob) {
  const b = Buffer.from(blob);
  if (b.length < 40 || b.subarray(0, 6).toString('utf8') !== 'DZENC1') throw new Error('served-db: bad magic');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(6, 18));
  d.setAuthTag(b.subarray(18, 34));
  return Buffer.concat([d.update(b.subarray(34)), d.final()]);
}

// DOCSCORE-SWEEP-NEVER-CALLED: docscore.sweep() كانت مكتوبة ومصدّرة وصفر نداءات،
// فنوع إشعار «sweep» ظاهر في الشاشة وعمره ما اتبعت. النداء اليومي بقى من هنا،
// مع حارس يوم واحد (نفس نمط باقي مهام الليل).
let dsDay = null;
function docScoreDaily(day) {
  const d = String(day || cairo().day);
  if (dsDay === d) return { skipped: true, day: d };
  dsDay = d;
  const o = require('./docscore').sweep();
  try { D.audit('النظام', 'docscore_sweep', 'settings', d, { expired: (o.expired || []).length, expiring: (o.expiring || []).length, fresh: o.fresh || 0, notified: o.notified || 0 }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:331' });}
  return o;
}

async function tick(src) {
  // 2026-12-14 (main): نبض ساعة للفحص المالي — fin_audit يُكتب بالـtriggers، فغياب الصفوف ليس دليلًا على أن المسار حي.
  try {
    const _last = D.db.prepare("SELECT at FROM action_log WHERE action='fin_audit_tick' ORDER BY id DESC LIMIT 1").get();
    const _lastMs = _last && _last.at ? Date.parse(_last.at) : 0;
    if (!_lastMs || Date.now() - _lastMs >= 3600000) {
      const _c = D.db.prepare('SELECT count(*) n, COALESCE(MAX(id),0) mx FROM fin_audit').get();
      require('./actionlog').log({ action: 'fin_audit_tick', entity: 'fin_audit', entity_id: String(_c.mx), detail: JSON.stringify({ rows: _c.n, last_id: _c.mx }).slice(0, 200), username: 'system', role: 'system', surface: 'server', ip: '-' });
    }
  } catch (e) { try { D.audit('النظام', 'fin_audit_tick_error', 'fin_audit', 'tick', { err: String(e && e.message || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:344' });} }
  try { const _ad = cairo().day; if (adDay !== _ad) { adDay = _ad; const _jr = require('./accountdel').runJob({ by: 'account-delete' }); if (_jr && (_jr.executed.length || _jr.failed.length || _jr.warned.length)) D.audit('النظام','account_delete_job','account_delete_requests','job',{checked:_jr.checked,executed:_jr.executed.length,failed:_jr.failed.length,skipped:_jr.skipped.length,warned:_jr.warned.length}); } } catch (e) { try { D.audit('النظام','account_delete_job_error','account_delete_requests','job',{err:String(e&&e.message||e).slice(0,200)}); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:345' });} }
  // 2026-12-15 (قرار محمد): احتفاظ الصور — مرة واحدة في اليوم، dry-run افتراضيًا
  try { const _is = cairo().day; if (isoDay !== _is) { isoDay = _is; try { require('./agentiso').check(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:347' }); } } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:347' }); }
  try { const _ir = cairo().day; if (imgDay !== _ir) { imgDay = _ir; const _o = imgRetention(); if (_o) D.audit('النظام', 'img_retention_run', 'attachments', String(_o.due || _o.deleted || 0), { dry_run: !!_o.dry_run, due: _o.due, due_mb: _o.due_mb, deleted: _o.deleted, freed_mb: _o.freed_mb, keep_days: _o.keep_days, mode: _o.mode }); } } catch (e) { try { D.audit('النظام', 'img_retention_error', 'attachments', 'tick', { err: String(e && e.message || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:348' });} }
  // 2026-12-16: نسخة القاعدة المخدومة — مرة كل يوم، معزولة تمامًا عن نسخة التطبيق
  try { const _sd = cairo().day; if (servedDay !== _sd) { servedDay = _sd; const _o = await servedDbCopy(); if (_o && _o.skipped) { D.audit('النظام', 'served_db_copy_skip', 'settings', _o.file, { day: _o.day }); } else { D.audit('النظام', 'served_db_copy', 'settings', _o.file, { integrity: _o.integrity, tables: _o.tables, operations: _o.operations, gz: _o.gz }); } } } catch (e) { try { D.audit('النظام', 'served_db_copy_error', 'settings', 'nightly', { err: String(e && e.message || e).slice(0, 200) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:350' });} }
  try { docScoreDaily(cairo().day); } catch (e) { try { D.audit('النظام', 'docscore_sweep_error', 'settings', 'docscore', { err: String((e && e.message) || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:351' });} }   // DOCSCORE-SWEEP-NEVER-CALLED
  try { auditPlainBackups(); } catch (e) { try { D.audit('النظام', 'backup_guard_error', 'settings', 'nightly', { err: String((e && e.message) || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:352' });} }   // حارس النسخ الفاضية
  try { D.db.prepare('UPDATE backup_auto SET last_tick_at=? WHERE id=1').run(new Date().toISOString()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:353' });}
  try { const a = alertState(), cd = cairo().day; if (a && alertDay !== cd) { alertDay = cd; D.audit('النظام', 'backup_alert', 'settings', 'nightly', { level: a.level, msg: a.msg }); } } catch (e) { D.audit('النظام', 'backup_tick_error', 'settings', 'nightly', { err: String(e && e.message || e).slice(0, 160) }); }
  try { const _r0 = row(); require('./fullarch').maybeRun({ nightlyRunning: running, nightlyOkDay: _r0 && _r0.last_ok ? _r0.last_day : null, log: (a, d, x) => { try { D.audit('النظام', a, 'settings', d || 'fullarch', x || {}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:355' });} } }); } catch (e) { try { D.audit('النظام', 'fullarch_hook_error', 'settings', 'fullarch', { err: String(e && e.message || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:355' });} }   // 2026-12-14: أرشيف كامل بعد نجاح الليلي — معزول تمامًا عن نسخة التطبيق
  // بند 387 (١٨ ديسمبر ٢٠٢٦): اختبار استرجاع شهري على بيئة منفصلة — أول الشهر مرة واحدة
  try { const _rdd = cairo().day; if (rddDay !== _rdd) { rddDay = _rdd; const _o = require('./restoredrill').maybeRun({ day: _rdd }); if (_o && !_o.skipped) D.audit('النظام', _o.ok ? 'restore_drill_month_ok' : 'restore_drill_month_fail', 'settings', 'restore', { month: String(_rdd).slice(0, 7) }); } } catch (e) { try { D.audit('النظام', 'restore_drill_error', 'settings', 'restore', { err: String((e && e.message) || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:357' });} }
  // 2026-12-21 (تدقيق): كنس حجوزات الائتمان المنتهية/المقفولة — شغال بس لو بوابة الحجز مفتوحة.
  try { if (require('./warngate').mode('credithold') !== 'off') { const _n = require('./credit-holds').sweepAll(); if (_n) try { D.audit('النظام', 'credit_holds_swept', 'offers', null, { released: _n }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:359' }); } } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:359' }); }
  try { const _obr = require('./ownerbackup').reminder(D); if (_obr && _obr.due) { try { const _nx = require('./notify'); const _ids = require('./backupx').ownerNames ? require('./notify').staffExact(['admin']) : []; if (_ids.length) _nx.notify(_ids, { title: 'نسخة المالك المشفرة مستحقة', body: 'آخر تنزيل للنسخة من ' + (_obr.download_age_days == null ? 'مفيش' : _obr.download_age_days + ' يوم') + '. اعمل نسخة من شاشة النسخ.', url: '/owner/#/backup', tag: 'owner-backup-remind', kind: 'backup', ref_type: 'backup' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:360' }); } } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:360' }); }   // 2026-12-21: تذكير نسخة المالك (بند ١٢٤)
  try { const rd = cairo().day; if (retDay !== rd) { retDay = rd; require('./retention').report(); try { rotateLogs(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:361' });} try { pruneAutoTasks(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:361' });} } } catch (e) { try { D.audit('النظام', 'retention_dry_error', 'settings', 'retention', { err: String(e && e.message || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:361' });} }   // 2026-12-19 (مراجعة أمنية — بند ٢٦): شيلنا تشغيل سكريبت من برة الريبو (private-backups-diziel/tools/retention.js) — أي حد يكتب في المسار ده كان بياخد تنفيذ كود بصلاحية التطبيق كل يوم
  // UJ-PLAN-8/9 (2026-12-20): خطط النقل المتكررة — تنبيه قبل الموعد + توليد نسخة الموعد اللي فات.
  // الإشعار بيروح على notify.js الموجود (مفيش نظام تنبيه تاني)، مرة واحدة في اليوم بتاريخ القاهرة.
  try { const _pd = cairo().day; if (planDay !== _pd) { planDay = _pd;
    const TP = require('./transportplans').get(); const NT = require('./notify');
    const dueR = TP.reminders(_pd) || []; const gen = TP.generateDue(_pd, 'النظام') || { generated: [] };
    for (const d of dueR) { try { NT.safe(() => NT.notify(NT.party(d.party, 'request'), { title: 'موعد خطة نقل', body: 'خطة النقل #' + d.plan + ' موعدها ' + d.next_date + (d.days_left === 0 ? ' (النهاردة)' : ' (بعد ' + d.days_left + ' يوم)'), url: '/#/plans', tag: 'plan-' + d.plan + '-' + d.next_date , type: 'trip'})); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:367' });} }
    if (dueR.length || (gen.generated || []).length) D.audit('النظام', 'transport_plans_daily', 'transport_plans', 'tick', { reminders: dueR.length, generated: (gen.generated || []).length });
  } } catch (e) { try { D.audit('النظام', 'transport_plans_daily_error', 'transport_plans', 'tick', { err: String(e && e.message || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:369' });} }
  // PROJ-STALL-ALERT (2026-12-25): بند في لوحة الموقف موعده عدّى وحالته مش «خلص» → تنبيه للإدارة وغرفة العمليات،
  // مرة واحدة لكل بند/موعد (dash_stall_alerts). اللي فشل إرساله قبل كده بيتحاول تاني في نفس الفحص.
  try { const _dsd = cairo().day; if (stallDay !== _dsd) { stallDay = _dsd; const _o = require('./dashstall').dueScan(_dsd); if (_o && (_o.sent || _o.pending || _o.error)) D.audit('النظام', 'dash_stall_scan', 'dash_items', 'tick', { sent: _o.sent, pending: _o.pending, error: _o.error || null }); } } catch (e) { try { D.audit('النظام', 'dash_stall_scan_error', 'dash_items', 'tick', { err: String((e && e.message) || e).slice(0, 200) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:372' });} }
  const r = row(); if (!due(r)) return { skipped: true };
  if (r.last_attempt_at && Date.now() - new Date(r.last_attempt_at).getTime() < RETRY_MIN * 60000) return { throttled: true };
  try { D.db.prepare('UPDATE backup_auto SET last_attempt_at=? WHERE id=1').run(new Date().toISOString()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:375' });}
  D.audit('النظام', 'backup_auto_attempt', 'settings', 'nightly', { src: src || 'timer' });
  return Promise.resolve(run(null)).then((_o) => {
    // TG-07: رسالة نجاح أسبوعية — الفشل بيوصل، والنجاح كان صامت (nightly.js كان بيكتب audit بس)
    try { require('./ops/backupweekly').maybeSend({ D, result: _o }).catch(() => {}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:379' }); }
    return _o;
  });
}
function start() { const fire = () => Promise.resolve(tick('timer')).catch((e) => { try { D.audit('النظام', 'backup_tick_error', 'settings', 'nightly', { err: String(e && e.message || e).slice(0, 160) }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:383' });} }); setInterval(fire, 60000).unref(); setTimeout(fire, 20000).unref(); }   // أول فحص بعد 20 ثانية من الإقلاع: لو فات الميعاد بيعوّض فورًا
let lastLight = 0;
function lightTick() {   // فحص خفيف مع أي طلب مسجّل (حد أقصى كل 5 دقايق) — قرار 51928975: لو الجدولة وقفت مع recycle أي حركة بتلحقها
  try { socialTick(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:386' });}   // UJ-SOC-3: النشر التلقائي (مقفول لحد ما settings.social_auto = true)
  const n = Date.now(); if (n - lastLight < 5 * 60000) return; lastLight = n;
  // 2026-12-22 (أداء أول طلب): كان بيتنفذ جوه الطلب — أول POST بعد أي restart كان بيستنى نسخة القاعدة اليومية
  // (VACUUM + integrity + ضغط ٦٠MB) قبل ما الرد يخرج. دلوقتي بيتأجل ثانية بعد الرد، والنسخة بتتعمل زي ما هي.
  setTimeout(() => { Promise.resolve(tick('request')).catch((e) => { try { D.audit('النظام', 'backup_tick_error', 'settings', 'nightly', { src: 'request', err: String(e && e.message || e).slice(0, 160) }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:390' });} }); }, 1000).unref();
}
// UJ-SOC-3 (٢٠٢٦-١٢-٢٠): جوب النشر التلقائي على السوشيال.
//   بيشتغل بس لو settings.social_auto === true (مقفول افتراضيًا)، وبيحاول كل ٥ دقايق على الأكثر.
//   الأمان: socialauto.publishOne بيرفض أي بوست مش «معتمد» — والموافقة لازم تكون من شخص غير اللي كتب البوست
//   (socialauto.act 'approve'). يعني الجوب ده ماينشرش حاجة من غير موافقة بشرية، ومابينشرش نفس البوست مرتين.
let lastSocial = 0;
function socialTick(force) {
  const n = Date.now(); if (!force && n - lastSocial < 5 * 60000) return { skipped: 'throttled' };
  lastSocial = n;
  try { const S = D.getSettings() || {}; if (S.social_auto !== true) return { skipped: 'off' }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:400' }); return { skipped: 'no_settings' }; }
  try {
    const SA = require('./socialauto'); const out = SA.dueNow() || [];
    const published = out.filter((x) => x.ok && !x.already).length;
    if (out.length) { try { D.audit('system', 'social_auto_tick', 'social', 'job', { tried: out.length, published }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:404' });} }
    return { tried: out.length, published };
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'nightly.js:socialTick' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:406' });} return { error: String((e && e.message) || e).slice(0, 160) }; }
}
const TOKF = path.join(D.DATA_DIR, 'keys', 'tick.token');   // توكن الكرون في ملف بصلاحيات 600 داخل مجلد البيانات (ops-data) لا في env — تغيير env يمسح الكود
function tickToken() { try { const t = fs.readFileSync(TOKF, 'utf8').trim(); if (t.length >= 32) return t; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:409' });}
  fs.mkdirSync(path.dirname(TOKF), { recursive: true, mode: 0o700 }); const t = crypto.randomBytes(24).toString('hex'); fs.writeFileSync(TOKF, t, { mode: 0o600, flag: 'wx' }); return fs.readFileSync(TOKF, 'utf8').trim(); }
async function tickApi(req, res, send, readBody, ip) {   // endpoint الكرون: /api/backup/tick بتوكن سري (هيدر x-backup-token أو ?token=). من غير دخول — التوكن هو التصريح
  let tok = String(req.headers['x-backup-token'] || '');
  if (!tok) { try { const u = new URL(req.url, 'http://x'); tok = u.searchParams.get('token') || ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'nightly.js:413' });} }
  if (!tok || tok !== tickToken()) { D.audit('النظام', 'backup_tick_denied', 'settings', 'nightly', { ip: String(ip || '').slice(0, 45) }); return send(res, 403, { error: 'غير مصرح' }); }
  try { const r = await tick('cron'); const st = row() || {}; return send(res, 200, { ok: true, result: r && r.ok != null ? r.ok : (r.skipped ? 'skipped' : r.throttled ? 'throttled' : null), last_ok: st.last_ok == null ? null : !!st.last_ok, last_success_at: st.last_success_at || null, last_note: st.last_note || null }); }
  catch (e) { D.audit('النظام', 'backup_tick_error', 'settings', 'nightly', { src: 'cron', err: String(e && e.message || e).slice(0, 160) }); return send(res, 500, { error: 'تعذر فحص النسخة: ' + String(e && e.message || e).slice(0, 120) }); }
}
// بند 432: ما فيش password() بعد كده — محدش غير المالك بالخاص بتاعه يقدر يفك كلمة سر أو مفتاح النسخة الليلية.
// landing.js بقى ليه كلمة سره المستقلة (landing-pw.js)، مش من هنا.
module.exports = { docScoreDaily, socialTick, purgeStoredPassword, withRetry, retryGapMs, RETRY_TRIES, auditPlainBackups, servedDbCopy, dzOpen, sealChecked, unsealForTest: unseal, rotateLogs, pruneAutoTasks, why, diag, verifyLatest, alertState, info, setup, registerKeypair, run, start, prune, AUTO_RE, weekKey, tick, lightTick, tickApi, tickToken, due };
