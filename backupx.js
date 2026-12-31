'use strict';
// نسخة احتياطية مشفرة من داخل النظام (قرار المالك 50181106/50182369/50220437): AES-256-GCM بكلمة سر، من غير باسوردات المستخدمين وأسرار TOTP والمفاتيح وSMTP.
// الاستعادة يدوية (decrypt-backup.js) وبتتطلب إعادة ضبط باسورد لكل مستخدم.
// بند 124 (الموانع): DESTS تحت فيها download (تنزيل على الجهاز) و server (مجلد محمي DIR، mode 0o700/0o600) —
// والتذكير الأسبوعي في public/app.js:1444 (al.backup_age_days > 7 → "نزّلها من #/backup (أسبوعيًا)").
// سجل كل عملية في backup_log (سطر فوق) + backup_last_saved. بدون أسرار (التعليق فوق).
// بند 140 (الموانع — p54h11): restoreTables() تحت — استرجاع جداول مختارة + نسخة أمان قبل أي استبدال (sname/ssha).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), zlib = require('node:zlib'); const { DatabaseSync } = require('node:sqlite'); const D = require('./db'); require('./loginpolicy'); // سياسة أول دخول
D.db.exec('CREATE TABLE IF NOT EXISTS backup_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, user TEXT, dest TEXT NOT NULL, bytes INTEGER, sha TEXT, ok INTEGER NOT NULL, note TEXT)');
for (const [c, t] of [['name', 'TEXT'], ['counts', 'TEXT'], ['place', 'TEXT'], ['fp', 'TEXT']]) if (!D.db.prepare('PRAGMA table_info(backup_log)').all().some(x => x.name === c)) D.db.exec(`ALTER TABLE backup_log ADD COLUMN ${c} ${t}`);   // اسم الملف وأعداد البيانات وقت النسخة (p54h1)
const VERSION = 'p54h16';
// بند 344 (2026-12-17): ZIP-AES بيستخدم PBKDF2 بألف دورة (مواصفة WinZip)، فالأمان كله على قوة كلمة السر — الحد الأدنى بقى 12 حرف
const KEEP = 14, MIN_PW = 16, DIR = path.join(D.DATA_DIR, 'backups-protected');
const DESTS = { download: { label: 'تنزيل على جهازك', on: true }, server: { label: 'مجلد محمي على السيرفر', on: true }, sftp: { label: 'SFTP / تخزين Hostinger منفصل (مجهز، مقفول لحد ما يتجمع الدخول بالخزنة)', on: false }, drive: { label: 'Google Drive (مجهز، مقفول)', on: false } };
const SECRET_SETTING = /(key|secret|token|pass|smtp|private|vapid|webhook)/i;
function scrubbed() {   // لقطة متماسكة + شيل الأسرار
  fs.mkdirSync(path.join(D.DATA_DIR, 'tmp'), { recursive: true }); const tmp = path.join(D.DATA_DIR, 'tmp', `bkx-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    D.db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`); try { fs.chmodSync(tmp, 0o600); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:19' }); } const x = new DatabaseSync(tmp);
    try {
      const has = (t) => x.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
      for (const t of ['sessions', 'trusted_devices', 'login_otp', 'push_keys', 'push_subs', 'blocked_devices', 'registered_devices']) if (has(t)) x.exec(`DELETE FROM "${t}"`);   // x = نسخة مؤقتة (DatabaseSync خام) لا قاعدة العمل — التنظيف داخل النسخة نفسها
      if (has('users')) x.exec("UPDATE users SET hash='', salt='', totp_enabled=0, totp_secret=NULL, totp_recovery=NULL, totp_last=NULL, must_change=1");
      if (has('settings')) for (const r of x.prepare('SELECT k FROM settings').all()) if (SECRET_SETTING.test(r.k)) x.prepare('DELETE FROM settings WHERE k=?').run(r.k);
      x.exec('VACUUM');
    } finally { x.close(); }
    return fs.readFileSync(tmp);
  } finally { for (const f of [tmp, tmp + '-wal', tmp + '-shm', tmp + '-journal']) { try { fs.unlinkSync(f); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:28' });} } }
}
const { encrypt, decrypt } = require('./bkcrypto');
const stamp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).reduce((o, x) => (o[x.type] = x.value, o), {}); return `${f.year}-${f.month}-${f.day}-${f.hour === '24' ? '00' : f.hour}${f.minute}`; };   // بتوقيت القاهرة: 2026-12-02-2136
const { encryptZip } = require('./zipaes'); const ZIP_WARN = 'تحذير: صيغة zip تستخدم PBKDF2 بـ1000 دورة (مواصفة WinZip) — الحماية تعتمد على قوة كلمة السر وحدها. الصيغة الموصى بها dzbk (scrypt).'; const NAME_RE = /^[Dd]iziel-backup-(auto-|safety-|landing-)?[\d-]+\.(dzbk|zip)$/, MAN_RE = /^[Dd]iziel-backup-[\d-]+\.(dzbk|zip)$/;
const placeOf = (dest, ok, name) => !ok || !name ? null : (dest === 'server' || /^(safety)$/.test(dest) ? 'على السيرفر فقط (مجلد النسخ المحمي)، لا على جهازك' : null);   // المكان يظهر في سجل النسخ (طلب المالك 51255264 عبر Main)
const log = (user, dest, ok, bytes, sha, note, name, counts, fp) => D.db.prepare('INSERT INTO backup_log(ts,user,dest,bytes,sha,ok,note,name,counts,place,fp) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(new Date().toISOString(), user, dest, bytes || null, sha || null, ok ? 1 : 0, note || null, name || null, counts ? JSON.stringify(counts) : null, placeOf(dest, ok, name), fp || null);
// بصمة المحتوى: هاش لصفوف الجداول الفعلية (من غير الجلسات والتدقيق وسجلات النسخ وأجهزة الدخول). لأن الملف المشفر بيتغير كل مرة (ملح عشوائي) فالمقارنة بتتم على المحتوى. قرار المالك 51265574 عبر Main: ممنوع تكرار نسخة مطابقة
const cairoT = (iso) => { try { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso)).reduce((o, x) => (o[x.type] = x.value, o), {}); return `${f.year}-${f.month}-${f.day} ${f.hour === '24' ? '00' : f.hour}:${f.minute}`; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:36' }); return String(iso).slice(0, 16); } };
const FP_SKIP = /^(sqlite_|audit$|backup_|sessions$|trusted_devices$|login_otp$|push_|blocked_devices$|device_|registered_devices$|sec_|landing_|rate_|login_)/;
// 2026-12-27 (قرار main): بصمة ناقصة ممنوع تمنع نسخة. لو أي جدول اتخطى، البصمة ترجع null صريح
// (findDup بتتعامل معاها كنسخة جديدة) ونسجّل تحذير واحد باسم الجداول. النسخ نفسه مايفشلش بسبب البصمة.
function fingerprint() { const h = crypto.createHash('sha256'); const ts = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r => r.name).filter(n => !FP_SKIP.test(n));
  const skipped = [];
  for (const t of ts) { h.update('\n#' + t + '\n'); try { const q = t === 'users' ? 'SELECT id,username,name,role,active,email,employee,hr_officer FROM users ORDER BY id' : `SELECT * FROM "${t}" ORDER BY rowid`; for (const r of D.db.prepare(q).iterate()) h.update(JSON.stringify(r) + '\n'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:42' }); skipped.push(t); } }
  if (skipped.length) { try { console.warn('BACKUP_FP_SKIPPED tables=' + skipped.length + ' ' + skipped.join(',')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:43' }); } return null; }
  return h.digest('hex'); }
function findDup(fp, kind) { const rows = D.db.prepare("SELECT ts,name,dest FROM backup_log WHERE ok=1 AND fp=? ORDER BY id DESC LIMIT 20").all(fp); for (const r of rows) { const auto = /^Diziel-backup-auto-/.test(r.name || ''); if (kind === 'auto' ? !auto : (auto || r.dest !== kind)) continue; if (r.dest === 'server' && !fs.existsSync(path.join(DIR, r.name))) continue; return { name: r.name, at: r.ts }; } return null; }
const SUPER = () => String(process.env.DIZIEL_SUPERADMIN || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);   // لو محدد: النسخ للمالك (السوبر أدمن) بالاسم فقط. لو غير محدد: أي أدمن (حتى دور السوبر أدمن)
D.db.exec('CREATE TABLE IF NOT EXISTS owner_accounts (username TEXT PRIMARY KEY, decision_txt TEXT, set_by TEXT, at TEXT)');
try { const OE = 'diziel.eg@gmail.com'; const ow = D.db.prepare("SELECT id,email FROM users WHERE LOWER(username)='elhadidi'").get(); if (ow && !String(ow.email || '').trim() && !D.db.prepare('SELECT 1 FROM users WHERE LOWER(TRIM(email))=?').get(OE)) { D.db.prepare('UPDATE users SET email=? WHERE id=?').run(OE, ow.id); D.audit('النظام', 'owner_email_set', 'users', 'elhadidi', { email: OE, decision: '50878893 (عبر Main)' }); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:48' }); }   // قرار المالك 50878893: إيميل المالك للدخول بجوجل. بيتسجل بس لو فاضي ومش مستخدم — بند 435: اتشال شرط role='admin': البحث ده بالاسم مش بالدور، ومفيش سبب يخلي الباتش يفشل بصمت لو دور الحساب مش 'admin' حرفيًا
const adminNames = () => D.db.prepare("SELECT username FROM users WHERE role='admin'").all().map(r => String(r.username).toLowerCase());
// OWNER-EXEMPT-SINGLE-POINT (2026-12-25): نقطة فشل واحدة للمالك. ownerNames() بتقرا القاعدة في كل نداء، وأي خطأ فيها
// (قاعدة مشغولة/مقفولة/الجدول مش موجود) كان بيرمي استثناء عند ~٢٠ مستدعي، وكل واحد بيتعامل مع الفشل بطريقته
// (البعض false والبعض true) — يعني المالك بيفقد استثناءاته في كل المواضع مرة واحدة. دلوقتي الدالة مبترميش استثناء
// أبدًا: بترجّع آخر قايمة سليمة لمدة أقصاها OWNER_STALE_MS (١٠ دقايق)، وبعدها [] — فشل مقفول، مفيش امتداد
// لاستثناءات مالك اتشال. الفشل بيتسجّل في procsafe مرة كل دقيقة (مش في كل نداء)، والتدقيق مش صالح هنا لأن
// اللي بيفشل هو القاعدة نفسها.
const OWNER_STALE_MS = (() => { const v = process.env.DIZIEL_OWNER_STALE_MS; const n = v === undefined ? 600000 : Number(v); return Number.isFinite(n) && n >= 0 ? n : 600000; })();
let _ownersGood = null, _ownersAt = 0, _ownersNoteAt = 0;
function _ownerNote(err) { const now = Date.now(); if (now - _ownersNoteAt < 60000) return; _ownersNoteAt = now; try { require('./procsafe').note('owner_names_failed', err, { stale_used: !!(_ownersGood && now - _ownersAt <= OWNER_STALE_MS) }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:58' }); } }
function _ownerCacheClear() { _ownersGood = null; _ownersAt = 0; }   // بعد أي تغيير فعلي: ممنوع نخدم قايمة قبل التغيير
const ownerNames = () => {   // حساب المالك: الذي علّمه المالك من النظام + env، بشرط أن يكون أدمن موجودًا فعلًا
  try {
    const ad = adminNames(), dbn = D.db.prepare('SELECT username FROM owner_accounts').all().map(r => String(r.username).toLowerCase()), e = SUPER();
    const out = [...new Set([...dbn, ...e])].filter(n => ad.includes(n));
    _ownersGood = out; _ownersAt = Date.now(); return out.slice();
  } catch (err) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:65' });
    _ownerNote(err);
    if (_ownersGood && Date.now() - _ownersAt <= OWNER_STALE_MS) return _ownersGood.slice();
    return [];
  }
};
const isOwner = (u) => { if (!u || u.role !== 'admin') return false; const sn = ownerNames(); return sn.length > 0 && sn.includes(String(u.username).toLowerCase()); };   // فشل مقفول (9 ديسمبر 2026): لو لا يوجد حساب مالك مطابق لأدمن موجود، لا يوجد سوبر أدمن — لا أي أدمن
function createOwner(user, b, bad) {   // إنشاء حساب المالك (مثلًا elhadidi) بكلمة سر يحددها المالك بنفسه. لا وكيل يحدد كلمة سر ولا يملك الحساب
  const dec = require('./devplan').decisionOf(b, bad), name = String(b.new_username || '').trim().toLowerCase(), full = String(b.new_name || '').trim().replace(/\s+/g, ' ').slice(0, 60), pw = String(b.new_password || '');
  if (!/^[a-z][a-z0-9._-]{2,29}$/.test(name)) throw bad('اسم المستخدم من ٣ إلى ٣٠ حرفًا إنجليزيًا صغيرًا أو أرقامًا أو . _ - ويبدأ بحرف');
  if (name === 'admin') throw bad('اسم admin محجوز لحساب مدير النظام العادي: لا يمكن أن يكون حساب المالك');
  { const cur = ownerNames(); if (cur.length) throw bad(`السوبر أدمن واحد فقط: «${cur[0]}» معلّم بالفعل، ومفيش إنشاء حساب مالك تاني`); if (/^(svc|service|test|demo|agent|system|bot)([._-]|$)/.test(name)) throw bad('حسابات الخدمة والاختبار لا تُعلَّم كمالك (قرار 50262544)'); }
  if (full.length < 2) throw bad('اكتب الاسم الكامل');
  if (pw !== String(b.new_password2 || '')) throw bad('كلمتا السر غير متطابقتين');
  const em = String(b.new_email || '').trim().toLowerCase(); if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) throw bad('الإيميل غير صحيح'); if (em && D.db.prepare('SELECT 1 FROM users WHERE LOWER(TRIM(email))=?').get(em)) throw bad('هذا الإيميل مسجل على حساب آخر'); if (em && !require('./loginpolicy').ok(em)) throw bad('هذا الإيميل ليس في قائمة السماح لأول دخول. المسموح إيميل المالك في login-policy.json فقط.');
  const why = require('./password').weakReason(pw, { staff: true, username: name, name: full }); if (why) throw bad('كلمة السر: ' + why);
  if (D.db.prepare('SELECT 1 FROM users WHERE LOWER(username)=?').get(name)) throw bad('اسم المستخدم هذا موجود بالفعل: علّمه كمالك من القائمة أعلاه');
  const { salt, hash } = D.hashPw(pw);
  D.db.exec('BEGIN'); try { D.db.prepare('INSERT INTO users(username,name,role,salt,hash,email,created_at) VALUES(?,?,?,?,?,?,?)').run(name, full, 'admin', salt, hash, em || null, new Date().toISOString()); D.db.prepare('INSERT OR REPLACE INTO owner_accounts(username,decision_txt,set_by,at) VALUES(?,?,?,?)').run(name, dec.txt, user, new Date().toISOString()); D.db.exec('COMMIT'); } catch (e) { try { D.db.exec('ROLLBACK'); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:83' }); } throw bad('تعذر إنشاء الحساب'); }
  _ownerCacheClear();
  D.audit(user, 'owner_account_create', 'users', name, { decision: dec.txt }); return { ok: true, username: name, owners: ownerNames() };
}
function ownerInfo(u) { return { owners: ownerNames(), env: SUPER(), env_unmatched: SUPER().filter(n => !adminNames().includes(n)), admins: adminNames(), me: u ? String(u.username) : '' }; }
function setOwner(user, b, bad, nf, on) {   // تعليم/إلغاء حساب المالك: بقرار مرجعي، من أدمن مسموح له حاليًا، وفي سجل التدقيق
  const dec = require('./devplan').decisionOf(b, bad), name = String(b.username || '').trim().toLowerCase(); const row = D.db.prepare("SELECT username FROM users WHERE LOWER(username)=? AND role='admin'").get(name); if (!row) throw nf('الحساب غير موجود كأدمن');
  if (on) {   // السوبر أدمن واحد فقط وهو المالك (قرار 50239267/50262544): ممنوع تعليم حساب تاني قبل إلغاء الحالي، وممنوع حسابات الخدمة والاختبار
    const cur = ownerNames(); if (cur.length && !cur.includes(name)) throw bad(`السوبر أدمن واحد فقط وهو المالك: الحالي «${cur[0]}». ألغِ تعليمه أولًا إن أردت استبداله`);
    if (/^(svc|service|test|demo|agent|system|bot)([._-]|$)/.test(name)) throw bad('حسابات الخدمة والاختبار لا تُعلَّم كمالك (قرار 50262544)');
    D.db.prepare('INSERT OR REPLACE INTO owner_accounts(username,decision_txt,set_by,at) VALUES(?,?,?,?)').run(row.username, dec.txt, user, new Date().toISOString()); }
  else { if (!D.db.prepare('SELECT 1 FROM owner_accounts WHERE LOWER(username)=?').get(name)) throw bad('الحساب غير معلَّم كحساب مالك'); D.db.prepare('DELETE FROM owner_accounts WHERE LOWER(username)=?').run(name); }
  _ownerCacheClear();
  D.audit(user, on ? 'owner_account_set' : 'owner_account_unset', 'settings', row.username, { decision: dec.txt }); return { ok: true, owners: ownerNames() };
}
const COUNT_T = [['operations', 'عمليات'], ['ledger', 'قيود'], ['expenses', 'مصروفات'], ['parties', 'أطراف'], ['leads', 'عملاء محتملين'], ['users', 'مستخدمين'], ['trucks', 'شاحنات'], ['drivers', 'سائقين'], ['employees', 'موظفين'], ['attachments', 'مرفقات']];
function counts() { const o = {}; for (const [t, l] of COUNT_T) { try { o[l] = D.db.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:99' });} } return o; }
let last = 0;
async function run(user, dest, pw, opts = {}) {   // بيرجع { ok, name, buf? } أو { ok:false, error } · opts.format = 'dzbk' (افتراضي) | 'zip'
  // 2026-12-21 (UJ-MONEY-04 · قرار main): نسخة بتتاخد والمشغلات المكسورة جواها بتحفظ العيب، وأي استرجاع ليها
  // بيرجّعه. النسخ بيتوقف بصوت عالي لحد ما الإصلاح اليدوي يتنفذ — مش يتخطى بصمت.
  const _dqb = require('./dqtrig').blockReason(D.db);
  if (_dqb) { try { D.audit(user, 'backup_blocked_dqtriggers', 'settings', dest, { reason: _dqb.slice(0, 300) }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:105' });} return { ok: false, error: _dqb }; }
  if (!DESTS[dest] || !DESTS[dest].on) return { ok: false, error: 'هذه الوجهة مجهَّزة ومقفولة حاليًا' };
  if (String(pw || '').length < MIN_PW) return { ok: false, error: `كلمة سر النسخة يجب ألا تقل عن ${MIN_PW} حرفًا. احتفظ بها في مكان آمن: إن ضاعت فلن تُفتح النسخة أبدًا.` };
  const fp = (() => { try { return fingerprint(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:108' }); return null; } })(), dup = fp && (dest === 'server' || dest === 'download') ? findDup(fp, dest) : null;
  if (dup) { D.audit(user, 'backup_duplicate_skipped', 'settings', dup.name, { dest }); return { ok: true, duplicate: true, name: dup.name, at: dup.at, msg: `نسخة مطابقة موجودة بالفعل: ${dup.name} (${cairoT(dup.at)} بتوقيت القاهرة)` }; }
  if (Date.now() - last < 60000) return { ok: false, error: 'انتظر دقيقة بين كل نسخة والأخرى' };
  last = Date.now();
  try {
    // بند 344 (2026-12-17): الافتراضي dzbk — scrypt (N=2^15,r=8,p=1) + AES-256-GCM. الـzip بقى تصدير صريح مع تحذير.
    const cnt = counts(), raw = scrubbed(), base = `Diziel-backup-${stamp()}`, fmt = String(opts.format || 'dzbk').toLowerCase() === 'zip' ? 'zip' : 'dzbk';
    const enc = fmt === 'zip' ? encryptZip(base + '.db', raw, pw) : encrypt(raw, pw);
    const name = base + '.' + fmt, sha = crypto.createHash('sha256').update(enc).digest('hex');
    const warn = fmt === 'zip' ? ZIP_WARN : null;
    if (dest === 'server' || dest === 'download') { fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(DIR, name), enc, { mode: 0o600 }); const all = fs.readdirSync(DIR).filter(f => MAN_RE.test(f)).sort((a, b) => fs.statSync(path.join(DIR, a)).mtimeMs - fs.statSync(path.join(DIR, b)).mtimeMs); for (const f of all.slice(0, Math.max(0, all.length - KEEP))) { try { require('./actionlog').purgeFileSafe(path.join(DIR, f), 'دوران النسخ — الاحتفاظ بآخر ١٤', { by: 'system', role: 'system' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:118' });} } }
    if (warn) { try { D.audit(user, 'backup_zip_export_warning', 'settings', name, { dest, reason: 'zip=PBKDF2-1000' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:119' });} }
    log(user, dest, true, enc.length, sha, 'إصدار ' + VERSION + ' · server.js ' + ((releaseFiles().find(x => x.name === 'server.js') || {}).sha || '').slice(0, 8) + ' · app.js ' + ((releaseFiles().find(x => x.name === 'public/app.js') || {}).sha || '').slice(0, 8), name, cnt, fp); D.audit(user, 'backup_run', 'settings', dest, { bytes: enc.length, name, sha, format: fmt }); return { ok: true, name, sha, bytes: enc.length, format: fmt, warning: warn, buf: dest === 'download' ? enc : null };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:121' }); log(user, dest, false, 0, '', String(e.message).slice(0, 200)); return { ok: false, error: 'فشل عمل النسخة: ' + String(e.message).slice(0, 120) }; }
}

// ===== سجل الملفات: كل ملف باسمه ونوعه وهاشه الحي (محسوب من القرص وقت الطلب) وآخر باتش غيّره وحالته (موجود على لايف / بيتجهز وعليه شغل) (طلب المالك 50550379 و50552860) =====
const ROOT = path.join(__dirname); const REL = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'release-files.json'), 'utf8')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:125' }); return { files: {}, wip: {} }; } })();
const KIND = (n) => /^public\//.test(n) ? (/\.css$/.test(n) ? 'واجهة (تنسيق)' : /\.html$/.test(n) ? 'واجهة (صفحة)' : /\.js$/.test(n) ? 'واجهة (جافاسكربت)' : 'واجهة (ملف)') : /\.js$/.test(n) ? 'كود السيرفر' : /\.json$/.test(n) ? 'إعدادات/بيان' : 'ملف';
const fileShaCache = new Map();
function releaseFiles() {
  const names = []; const addDir = (dir, pre, re) => { let l = []; try { l = fs.readdirSync(dir); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:129' });} for (const f of l.sort()) if (re.test(f) && !/\.bak/.test(f)) names.push(pre + f); };
  addDir(ROOT, '', /\.(js|json)$/); addDir(path.join(ROOT, 'public'), 'public/', /\.(js|css|html)$/);
  return names.map(n => { let st; try { st = fs.statSync(path.join(ROOT, n)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:131' }); return null; } const key = n + '|' + st.size + '|' + st.mtimeMs; let sha = fileShaCache.get(key); if (!sha) { sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, n))).digest('hex'); fileShaCache.set(key, sha); }
    const wip = REL.wip && REL.wip[n]; return { name: n, kind: KIND(n), bytes: st.size, sha, last_patch: (REL.files && REL.files[n]) || 'أساس (قبل p50)', status: wip ? 'بيتجهز وعليه شغل (' + wip + ')' : 'موجود على لايف حاليا', group: ((REL.groups_of || {})[n]) || 'system' }; }).filter(Boolean);
}

// ===== مجموعات وملفات سجل الملفات: المالك يضيف ويعدل ويحذف بنفسه (طلب المالك 50582050)، وكل تغيير بقرار مرجعي وفي سجل التدقيق =====
D.db.exec(`CREATE TABLE IF NOT EXISTS file_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, label TEXT NOT NULL, descr TEXT, sort INTEGER DEFAULT 100, auto INTEGER DEFAULT 0, created_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS file_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, name TEXT NOT NULL, kind TEXT, status TEXT, version TEXT, note TEXT, created_by TEXT, updated_at TEXT)`);
{ const n = D.db.prepare('SELECT COUNT(*) n FROM file_groups').get().n; if (!n) { const ins = D.db.prepare('INSERT INTO file_groups(key,label,descr,sort,auto,created_by,updated_at) VALUES(?,?,?,?,?,?,?)'), t = new Date().toISOString();
  ins.run('system', 'النظام الداخلي (dashboard.diziel.app)', 'ملفات النظام على لايف: بتتحسب من القرص تلقائيًا (هاش حي)', 10, 1, 'النظام', t);
  ins.run('landing', 'صفحة الهبوط (diziel.app)', 'ملفات موقع الهبوط. المالك يضيفها بنفسه أو بقائمة من هوستنجر', 20, 0, 'النظام', t);
  ins.run('apps', 'التطبيقات (محجوزة)', 'مجموعة محجوزة لتطبيقات الهاتف (المرحلة ٣)', 30, 0, 'النظام', t); } }
const RST = ['موجود على لايف حاليا', 'بيتجهز وعليه شغل (patch)', 'مخطط', 'متوقف'];
const RST0 = 'موجود على لايف حاليا';
{ const lg = D.db.prepare("SELECT id FROM file_groups WHERE key='landing'").get(); if (lg) {   // قائمة ملفات صفحة الهبوط الفعلية من وكيل الاستضافة (المسار domains/new.diziel.app/public_html هو الذي يخدم diziel.app). هوستنجر لا يقدم هاشات: الحجم وتاريخ التعديل فقط
  D.db.prepare("UPDATE file_groups SET label='صفحة الهبوط (diziel.app)', descr=? WHERE id=? AND (descr IS NULL OR descr LIKE 'ملفات موقع الهبوط%')").run('المصدر: قائمة وكيل الاستضافة. المسار على هوستنجر: domains/new.diziel.app/public_html (هو اللي بيخدم diziel.app، ومفيش مجلد domains/diziel.app). هوستنجر ما بيقدمش هاشات للملفات دي: متاح الحجم وتاريخ التعديل فقط.', lg.id);
  const L = [['index.html', 'صفحة', '٣٣١ بايت'], ['entry.css', 'تنسيق', '٤٩٥٥٣ بايت'], ['entry.js', 'جافاسكربت', '٣٣١٠١٤ بايت'], ['librefranklin-VVDDC7LB.ttf', 'خط', ''], ['readex-5XJFAOQE.woff', 'خط', ''], ['reem-Z6Z2L6IX.woff', 'خط', ''], ['dz-logo-dark.png', 'لوجو', ''], ['dz-logo-light.png', 'لوجو', ''], ['dz-d.png', 'لوجو', ''], ['parent-logo.jpg', 'لوجو', ''], ['صور jpg (حوالي 30): driver, hero, heavy, light, smart + dzs-* (13) + truck-* (14)', 'صور', 'حوالي ٣٠ ملفًا'], ['default.php.hostinger-placeholder-backup', 'قديم (نسخة placeholder من هوستنجر)', '٤٢٥٥٩ بايت']];
  const has = D.db.prepare('SELECT 1 FROM file_entries WHERE group_id=? AND name=?'), ins = D.db.prepare('INSERT INTO file_entries(group_id,name,kind,status,version,note,created_by,updated_at) VALUES(?,?,?,?,?,?,?,?)');
  for (const [n, kd, sz] of L) if (!has.get(lg.id, n)) ins.run(lg.id, n, kd, RST0, '', 'من قائمة هوستنجر' + (sz ? ' • ' + sz : '') + ' • بدون هاش', 'قائمة وكيل الاستضافة', new Date().toISOString()); } }
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
function registryOp(user, b, bad, nf) {
  const dec = require('./devplan').decisionOf(b, bad), t = new Date().toISOString(), op = String(b.op || ''), A = (act, ref, det) => D.audit(user, act, 'settings', String(ref), Object.assign({ decision: dec.txt }, det || {}));
  const grp = (id) => D.db.prepare('SELECT * FROM file_groups WHERE id=?').get(+id) || (() => { throw nf(); })();
  if (op === 'group_add') { const label = clip(b.label, 80); if (!label) throw bad('اسم المجموعة مطلوب'); if (D.db.prepare('SELECT 1 FROM file_groups WHERE label=?').get(label)) throw bad('توجد مجموعة بالاسم نفسه'); const r = D.db.prepare('INSERT INTO file_groups(key,label,descr,sort,auto,created_by,updated_at) VALUES(NULL,?,?,?,0,?,?)').run(label, clip(b.descr, 300), Math.round(+b.sort) || 100, user, t); A('file_group_add', r.lastInsertRowid, { label }); return { ok: true, id: +r.lastInsertRowid }; }
  if (op === 'group_edit') { const g = grp(b.id), label = clip(b.label, 80); if (!label) throw bad('اسم المجموعة مطلوب'); if (D.db.prepare('SELECT 1 FROM file_groups WHERE label=? AND id<>?').get(label, g.id)) throw bad('توجد مجموعة بالاسم نفسه'); D.db.prepare('UPDATE file_groups SET label=?,descr=?,sort=?,updated_at=? WHERE id=?').run(label, clip(b.descr, 300), Math.round(+b.sort) || g.sort, t, g.id); A('file_group_edit', g.id, { from: g.label, to: label }); return { ok: true }; }
  if (op === 'group_del') { const g = grp(b.id); if (g.auto) throw bad('مجموعة النظام الداخلي بتتحسب من القرص ومينفعش تتحذف'); const n = D.db.prepare('SELECT COUNT(*) n FROM file_entries WHERE group_id=?').get(g.id).n; if (n) throw bad(`المجموعة فيها ${n} ملف. انقلهم أو احذفهم الأول`); D.db.prepare('DELETE FROM file_groups WHERE id=?').run(g.id); A('file_group_del', g.id, { label: g.label }); return { ok: true }; }
  if (op === 'file_add' || op === 'file_edit') { const g = grp(b.group_id), name = clip(b.name, 200); if (!name) throw bad('اسم الملف مطلوب'); if (g.auto) throw bad('ملفات النظام الداخلي تُقرأ من القرص. أضفها في مجموعة أخرى'); const st = RST.includes(b.status) ? b.status : RST[0];
    if (op === 'file_add') { const r = D.db.prepare('INSERT INTO file_entries(group_id,name,kind,status,version,note,created_by,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(g.id, name, clip(b.kind, 60), st, clip(b.version, 60), clip(b.note, 300), user, t); A('file_add', r.lastInsertRowid, { name, group: g.label }); return { ok: true, id: +r.lastInsertRowid }; }
    const e = D.db.prepare('SELECT * FROM file_entries WHERE id=?').get(+b.id); if (!e) throw nf(); D.db.prepare('UPDATE file_entries SET group_id=?,name=?,kind=?,status=?,version=?,note=?,updated_at=? WHERE id=?').run(g.id, name, clip(b.kind, 60), st, clip(b.version, 60), clip(b.note, 300), t, e.id); A('file_edit', e.id, { name, group: g.label }); return { ok: true }; }
  if (op === 'file_del') { const e = D.db.prepare('SELECT * FROM file_entries WHERE id=?').get(+b.id); if (!e) throw nf(); D.db.prepare('DELETE FROM file_entries WHERE id=?').run(e.id); A('file_del', e.id, { name: e.name }); return { ok: true }; }
  throw bad('عملية غير معروفة');
}
const buildInfo = () => { const fl = releaseFiles().map(x => Object.assign(x, { group: 'system' })); const gs = D.db.prepare('SELECT * FROM file_groups ORDER BY sort,id').all(), man = D.db.prepare('SELECT * FROM file_entries ORDER BY id').all(); const sysg = gs.find(g => g.key === 'system');
  const all = fl.map(x => Object.assign(x, { group: sysg ? 'g' + sysg.id : 'system' })).concat(man.map(e => ({ name: e.name, kind: e.kind || '—', bytes: null, sha: '', manual: true, id: e.id, group: 'g' + e.group_id, group_id: e.group_id, status: e.status || RST[0], version: e.version || '', last_patch: e.version || '—', note: e.note || '', by: e.created_by, at: e.updated_at })));
  return { version: VERSION, released_patch: REL.released || VERSION, groups: gs.map(g => ({ id: 'g' + g.id, gid: g.id, label: g.label, descr: g.descr || '', auto: !!g.auto, sort: g.sort })), statuses: RST, files: all, wip_count: all.filter(x => /بيتجهز/.test(x.status)).length }; };
const shaCache = new Map();
function files() {   // النسخ المحفوظة على السيرفر: التاريخ والحجم والهاش (الهاش من سجل النسخ أو يُحسب مرة ويُخزَّن)
  let names = []; try { names = fs.readdirSync(DIR).filter(f => NAME_RE.test(f)).sort((a, b) => fs.statSync(path.join(DIR, b)).mtimeMs - fs.statSync(path.join(DIR, a)).mtimeMs); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:167' });}
  return names.map(f => { const st = fs.statSync(path.join(DIR, f)), key = f + '|' + st.size + '|' + st.mtimeMs; let sha = (D.db.prepare("SELECT sha FROM backup_log WHERE name=? AND ok=1 ORDER BY id DESC LIMIT 1").get(f) || {}).sha; if (!sha) { sha = shaCache.get(key); if (!sha) { sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, f))).digest('hex'); shaCache.set(key, sha); } }
    const lg = D.db.prepare("SELECT counts,user FROM backup_log WHERE name=? AND ok=1 ORDER BY id DESC LIMIT 1").get(f) || {}; let cn = null; try { cn = lg.counts ? JSON.parse(lg.counts) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:169' });} return { name: f, bytes: st.size, at: new Date(st.mtimeMs).toISOString(), sha, counts: cn, by: lg.user || '' }; });
}
function fileBuf(user, name) {   // تنزيل نسخة محفوظة (مشفرة بكلمة سرها وقت العمل): بتتسجل في سجل التدقيق وسجل النسخ
  if (!NAME_RE.test(String(name || ''))) return null; const f = path.join(DIR, name); if (!fs.existsSync(f)) return null; const buf = fs.readFileSync(f), sha = crypto.createHash('sha256').update(buf).digest('hex');
  log(user, 'تنزيل نسخة محفوظة', true, buf.length, sha, null, name); D.audit(user, 'backup_download', 'settings', name, { bytes: buf.length, sha }); return { buf, sha, name };
}
// ===== مشاريع النسخ (النظام الداخلي شغال، وصفحة الهبوط والتطبيقات محجوزين) + حذف نسخة + معاينة استرجاع (قراءة فقط) (طلب المالك 50727742/50730584) =====
const PROJECTS = [{ id: 'system', label: 'النظام الداخلي (dashboard.diziel.app)', on: true }, { id: 'landing', label: 'صفحة الهبوط (diziel.app)', on: false, why: 'النظام لا يقرأ ملفاتها. ويتم النسخ برفع قائمة هاشات وZIP من وكيل الاستضافة: انظر بطاقة «نسخ صفحة الهبوط» أعلاه.' }, { id: 'apps', label: 'التطبيقات', on: false, why: 'محجوزة لتطبيقات الموبايل (المرحلة 3).' }];
function delFile(user, name) {
  if (!NAME_RE.test(String(name || ''))) return { ok: false, error: 'اسم النسخة غير صالح' }; const f = path.join(DIR, name); if (!fs.existsSync(f)) return { ok: false, error: 'النسخة غير موجودة' };
  const st = fs.statSync(f), sha = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); require('./actionlog').purgeFileSafe(f, 'حذف نسخة محفوظة بيد المستخدم', { by: user || 'system', role: 'system' }); log(user, 'حذف نسخة محفوظة', true, st.size, sha, null, name); D.audit(user, 'backup_delete', 'settings', name, { bytes: st.size, sha }); return { ok: true };
}
function previewRestore(user, name, pw) {   // قراءة فقط: يفك النسخة بكلمة سرها في ملف مؤقت ويقارن عدد صفوف كل جدول بالحالي. لا أي كتابة على قاعدة اللايف
  if (!NAME_RE.test(String(name || ''))) return { ok: false, error: 'اسم النسخة غير صالح' }; const f = path.join(DIR, name); if (!fs.existsSync(f)) return { ok: false, error: 'النسخة غير موجودة' };
  let raw; try { const buf = fs.readFileSync(f); if (buf.readUInt32LE(0) === 0x04034b50) { raw = require('./zipaes').decryptZip(buf, String(pw || '')); }
    else {
      // 2026-12-21: decrypt() بيرجّع ملف SQLite خام — الـgunzip كان بيتمسّح على نسخة سليمة ويرمي
      // 'incorrect header check'، فالباك أب كان بيبان مش قابل للفتح وهو سليم. بنقبل الصيغتين (خام أو gzip).
      const d = decrypt(buf, String(pw || '')); const b = Buffer.from(d);
      raw = (b[0] === 0x1f && b[1] === 0x8b) ? zlib.gunzipSync(b) : b;
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:190' }); return { ok: false, error: 'تعذر فتح النسخة: ' + String(e.message).slice(0, 80) }; }
  const tmp = path.join(require('node:os').tmpdir(), 'dzprev-' + crypto.randomBytes(6).toString('hex') + '.db'); fs.writeFileSync(tmp, raw, { mode: 0o600 });
  try { const { DatabaseSync } = require('node:sqlite'); const b = new DatabaseSync(tmp, { readOnly: true }); const names = b.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r => r.name), rows = [];
    for (const t of names) { let nb = null, nc = null; try { nb = b.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:193' });} try { nc = D.db.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:193' });} rows.push({ table: t, backup: nb, current: nc, protected: PROTECTED.test(t) }); } b.close();
    D.audit(user, 'backup_preview_restore', 'settings', name, { tables: rows.length }); return { ok: true, name, tables: rows, note: 'معاينة فقط: لم يُكتب أي شيء. والنسخة دون كلمات مرور المستخدمين وTOTP وSMTP.' };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:195' }); return { ok: false, error: 'تعذر قراءة القاعدة: ' + String(e.message).slice(0, 80) }; } finally { try { fs.unlinkSync(tmp); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:195' });} }
}
// ===== استرجاع جداول مختارة (قرار المالك 51018420 عبر Main: التصميم (أ)، جداول مختارة، ونسخة أمان تلقائية قبل أي كتابة) =====
const PROTECTED = /^(users|settings|sessions|trusted_devices|login_otp|push_keys|push_subs|blocked_devices|registered_devices|owner_accounts|backup_log|backup_auto|sec_confirm|sqlite_.*|.*audit.*)$/i;
function restoreTables(user, name, pw, tables) {
  if (!NAME_RE.test(String(name || ''))) return { ok: false, error: 'اسم النسخة غير صالح' }; const f = path.join(DIR, name); if (!fs.existsSync(f)) return { ok: false, error: 'النسخة غير موجودة' };
  const want = [...new Set((Array.isArray(tables) ? tables : []).map(String))]; if (!want.length) return { ok: false, error: 'اختر جدولاً واحداً على الأقل' }; if (want.length > 80) return { ok: false, error: 'عدد الجداول كبير' };
  for (const t of want) { if (!/^[A-Za-z0-9_]+$/.test(t)) return { ok: false, error: 'اسم جدول غير صالح' }; if (PROTECTED.test(t)) return { ok: false, error: `الجدول ${t} محمي ومينفعش يتسترجع (المستخدمين والإعدادات والجلسات وسجلات التدقيق والنسخ)` }; }
  let raw; try { const buf = fs.readFileSync(f); if (buf.readUInt32LE(0) === 0x04034b50) { raw = require('./zipaes').decryptZip(buf, String(pw || '')); }
    else {
      // 2026-12-21: decrypt() بيرجّع ملف SQLite خام — الـgunzip كان بيتمسّح على نسخة سليمة ويرمي
      // 'incorrect header check'، فالباك أب كان بيبان مش قابل للفتح وهو سليم. بنقبل الصيغتين (خام أو gzip).
      const d = decrypt(buf, String(pw || '')); const b = Buffer.from(d);
      raw = (b[0] === 0x1f && b[1] === 0x8b) ? zlib.gunzipSync(b) : b;
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:210' }); return { ok: false, error: 'تعذر فتح النسخة: ' + String(e.message).slice(0, 80) }; }
  const tmp = path.join(require('node:os').tmpdir(), 'dzrest-' + crypto.randomBytes(6).toString('hex') + '.db'); fs.writeFileSync(tmp, raw, { mode: 0o600 });
  try {
    const ck = new DatabaseSync(tmp, { readOnly: true }); const plan = [];
    try { for (const t of want) { const bc = ck.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name); if (!bc.length) return { ok: false, error: `الجدول ${t} مش موجود في النسخة` }; const lc = D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name); if (!lc.length) return { ok: false, error: `الجدول ${t} مش موجود في النظام الحالي` }; const cols = lc.filter(c => bc.includes(c)); if (!cols.length) return { ok: false, error: `الجدول ${t}: مفيش أعمدة مشتركة` }; plan.push({ t, cols, before: D.db.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n, inbk: ck.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n }); } } finally { ck.close(); }
    // 1) نسخة أمان تلقائية من الحالة الحالية قبل أي كتابة (بنفس كلمة سر النسخة المختارة)
    const sname = `Diziel-backup-safety-${stamp()}.zip`, senc = encryptZip(sname.replace(/\.zip$/, '.db'), scrubbed(), String(pw)), ssha = crypto.createHash('sha256').update(senc).digest('hex'); fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(DIR, sname), senc, { mode: 0o600 });
    const sf = fs.readdirSync(DIR).filter(x => /^Diziel-backup-safety-/.test(x)).sort(); for (const x of sf.slice(0, Math.max(0, sf.length - 10))) { try { require('./actionlog').purgeFileSafe(path.join(DIR, x), 'دوران نسخ الأمان — الاحتفاظ بآخر ١٠', { by: 'system', role: 'system' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:217' });} }
    log(user, 'safety', true, senc.length, ssha, 'نسخة أمان قبل استرجاع جداول', sname, counts());
    // 2) الاسترجاع في معاملة واحدة: لو أي خطأ أو كسر علاقات يتراجع كله
    D.db.exec(`ATTACH DATABASE '${tmp.replace(/'/g, "''")}' AS bk`); D.db.exec('PRAGMA foreign_keys=OFF');
    try {
      D.db.exec('BEGIN'); try { for (const x of plan) { const c = x.cols.map(n => `"${n}"`).join(','); D.db.exec(`DELETE FROM main."${x.t}"`); D.db.exec(`INSERT INTO main."${x.t}"(${c}) SELECT ${c} FROM bk."${x.t}"`); } const bad = D.db.prepare('PRAGMA foreign_key_check').all(); if (bad.length && bad.some(r => plan.some(x => x.t === r.table || x.t === r.parent))) throw new Error('الاسترجاع هيكسر علاقات بين الجداول: اتلغى وما اتغيّرش حاجة'); D.db.exec('COMMIT'); } catch (e) { try { D.db.exec('ROLLBACK'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:222' });} throw e; }
    } finally { try { D.db.exec('DETACH DATABASE bk'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:223' });} D.db.exec('PRAGMA foreign_keys=ON'); }
    D.audit(user, 'backup_restore_tables', 'settings', name, { tables: plan.map(x => ({ t: x.t, before: x.before, from_backup: x.inbk })), safety: sname, safety_sha: ssha, decision: '51018420 (عبر Main)' });
    log(user, 'restore', true, 0, '', 'استرجاع جداول: ' + plan.map(x => x.t).join('، '), name, null);
    return { ok: true, safety: sname, restored: plan.map(x => ({ table: x.t, before: x.before, after: x.inbk })) };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:227' }); return { ok: false, error: 'فشل الاسترجاع (لم يتغيّر شيء): ' + String(e.message).slice(0, 140) }; } finally { try { fs.unlinkSync(tmp); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:227' });} }
}
// آخر حفظ على جهاز المالك (قرار المالك 51116271 عبر Main): اسم المجلد والملف والحجم والوقت بيتسجلوا ويظهروا دايمًا في #/backup
D.db.exec('CREATE TABLE IF NOT EXISTS backup_last_saved (id INTEGER PRIMARY KEY CHECK (id=1), name TEXT, folder TEXT, bytes INTEGER, sha TEXT, verified INTEGER, at TEXT, by TEXT)');
function noteSaved(user, b) { if (b.blocked) return; const nm = String(b.name || '').slice(0, 120); if (!NAME_RE.test(nm)) return; try { D.db.prepare("UPDATE backup_log SET place=? WHERE id=(SELECT MAX(id) FROM backup_log WHERE name=? AND ok=1)").run('على جهازك: ' + (String(b.where || '').slice(0, 200) || 'مجلد التنزيلات') + (b.verified ? ' (متحقق منها)' : ''), nm); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:231' }); } D.db.prepare('INSERT INTO backup_last_saved(id,name,folder,bytes,sha,verified,at,by) VALUES(1,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, folder=excluded.folder, bytes=excluded.bytes, sha=excluded.sha, verified=excluded.verified, at=excluded.at, by=excluded.by').run(nm, String(b.where || '').slice(0, 200), Math.max(0, Math.round(+b.bytes) || 0), String(b.sha || '').slice(0, 64), b.verified ? 1 : 0, new Date().toISOString(), user); }
const lastSaved = () => D.db.prepare('SELECT name,folder,bytes,sha,verified,at,by FROM backup_last_saved WHERE id=1').get() || null;
function status() {
  const rows = D.db.prepare('SELECT id,ts,user,dest,bytes,sha,ok,note,name,counts,place FROM backup_log ORDER BY id DESC LIMIT 30').all().map(r => { try { r.counts = r.counts ? JSON.parse(r.counts) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:234' }); r.counts = null; } return r; }), dl = D.db.prepare("SELECT ts FROM backup_log WHERE ok=1 AND dest='download' ORDER BY id DESC LIMIT 1").get(), fl = files(), dbBytes = (() => { try { return fs.statSync(path.join(D.DATA_DIR, 'app.db')).size; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'backupx.js:234' }); return null; } })();
  return { log: rows, files: fl, files_total_bytes: fl.reduce((a, x) => a + x.bytes, 0), live_counts: counts(), db_bytes: dbBytes, owner_only: ownerNames().length > 0, owner: ownerInfo(null), build: buildInfo(), last_saved: lastSaved(), landing: require('./landing').info(), projects: PROJECTS, dests: Object.entries(DESTS).map(([k, v]) => ({ id: k, label: v.label, on: v.on })), last_download: dl ? dl.ts : null, download_age_days: dl ? Math.floor((Date.now() - Date.parse(dl.ts)) / 86400000) : null, keep: KEEP, min_pw: MIN_PW };
}
module.exports = { cairoT, fingerprint, findDup, noteSaved, restoreTables, PROTECTED, DIR, NAME_RE, counts, log, stamp, ownerNames, createOwner, delFile, previewRestore, PROJECTS, setOwner, ownerInfo, registryOp, VERSION, buildInfo, run, status, files, fileBuf, isOwner, encrypt, decrypt, scrubbed, DESTS };
