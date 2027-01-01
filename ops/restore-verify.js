'use strict';
// 387.5 — استرجاع نسخة على بيئة منفصلة + مقارنة الهاشات. قراءة من النسخة، كتابة في بيئة الاسترجاع بس.
// الاستخدام: node ops/restore-verify.js --from <ملف النسخة> [--dest <مسار>] [--force] [--json-out <مسار>]
// ممنوع يلمس قاعدة الشغل: بيرفض أي مسار جوه domains/ أو أي مسار بيساوي قاعدة اللايف.
// PAYGATE-DEFAULT-MODE-MISMATCH (١ يناير ٢٠٢٧): القاعدة المسترجعة لازم تكون فيها مفاتيح البوابات
//   الإلزامية مكتوبة صريح (gatekeys.js). ناقصة = رفض، مش افتراض قيمة — عشان ما نشغّلش نسخة
//   بسلوك مختلف في صمت.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const GK = require('../gatekeys');

const HOME = os.homedir();
const ENV_DIR = process.env.DZ_RESTORE_ENV || path.join(HOME, 'restore-env');
const DEF_DEST = path.join(ENV_DIR, 'data', 'app.db');
const LIVE = [path.join(HOME, 'domains', 'dashboard.diziel.app', 'ops-data', 'app.db'), path.join(HOME, 'domains', 'test.diziel.app', 'ops-data', 'app.db')];

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const flag = (n) => args.includes('--' + n);
const FROM = opt('from'), DEST = path.resolve(opt('dest', DEF_DEST)), FORCE = flag('force'), OUT = opt('json-out');

function die(msg) { console.error('رفض: ' + msg); process.exit(2); }
if (!FROM) die('محتاج --from <ملف النسخة>');
if (!fs.existsSync(FROM)) die('الملف غير موجود: ' + FROM);
const absDest = path.resolve(DEST);
if (LIVE.includes(absDest)) die('هذا المسار هو قاعدة العمل نفسها');
if (absDest.includes(path.sep + 'domains' + path.sep)) die('ممنوع أي مسار جوه domains/');
if (!absDest.startsWith(path.resolve(ENV_DIR) + path.sep)) die('لازم يكون جوه بيئة الاسترجاع: ' + ENV_DIR);
if (fs.existsSync(absDest) && !FORCE) die('المسار موجود بالفعل — استخدم --force للاستبدال');

const FP_SKIP = /^(sqlite_|audit$|backup_|sessions$|trusted_devices$|login_otp$|push_|blocked_devices$|device_|registered_devices$|sec_|landing_|rate_|login_)/;
function scan(file) {                                   // بصمة المحتوى + أعداد الصفوف، من ملف للقراءة فقط
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const ic = db.prepare('PRAGMA integrity_check').get();
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r => r.name);
    const h = crypto.createHash('sha256'), counts = {};
    for (const t of tables) { counts[t] = db.prepare(`SELECT count(*) c FROM "${t}"`).get().c; }
    for (const t of tables.filter(n => !FP_SKIP.test(n))) {
      h.update('\n#' + t + '\n');
      try { const q = t === 'users' ? 'SELECT id,username,name,role,active,email,employee,hr_officer FROM users ORDER BY id' : `SELECT * FROM "${t}" ORDER BY rowid`; for (const r of db.prepare(q).iterate()) h.update(JSON.stringify(r) + '\n'); } catch (e) { }
    }
    return { ok: String(ic.integrity_check || ic['integrity_check'] || Object.values(ic)[0]) === 'ok', integrity: ic, tables, counts, fp: h.digest('hex') };
  } finally { db.close(); }
}

// بوابات: مفتاح إلزامي غايب = النسخة مرفوضة (مش افتراض قيمة)
function gateCheck(file) {
  let db = null;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const r = GK.check(db);
    r.effective = GK.effective(db);
    return r;
  } catch (e) {
    return { ok: false, missing: [], invalid: [], values: {}, error: String((e && e.message) || e) };
  } finally { try { if (db) db.close(); } catch (e) { } }
}

const t0 = Date.now();
fs.mkdirSync(path.dirname(absDest), { recursive: true, mode: 0o700 });
const tmp = absDest + '.tmp-' + crypto.randomBytes(4).toString('hex');
fs.copyFileSync(FROM, tmp); fs.chmodSync(tmp, 0o600);
fs.renameSync(tmp, absDest); fs.chmodSync(absDest, 0o600);
for (const s of ['-wal', '-shm']) { try { fs.unlinkSync(absDest + s); } catch {} }

const src = scan(FROM), dst = scan(absDest);
const gate = gateCheck(absDest);
const diff = [];
for (const t of new Set([...Object.keys(src.counts), ...Object.keys(dst.counts)])) if ((src.counts[t] || 0) !== (dst.counts[t] || 0)) diff.push({ table: t, from: src.counts[t] || 0, to: dst.counts[t] || 0 });
const result = {
  at: new Date().toISOString(), from: FROM, dest: absDest, ms: Date.now() - t0,
  integrity_ok: dst.ok, fp_src: src.fp, fp_dest: dst.fp, fp_match: src.fp === dst.fp,
  tables_src: src.tables.length, tables_dest: dst.tables.length, row_diffs: diff, counts: dst.counts,
  gate_keys_ok: gate.ok, gate_keys_missing: gate.missing, gate_keys_invalid: gate.invalid, gate_values: gate.values,
  verdict: dst.ok && src.fp === dst.fp && diff.length === 0 && gate.ok ? 'نجح' : 'فشل'
};
const permsBad = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { const m = fs.statSync(p).mode & 0o777; if (m !== 0o600) permsBad.push({ path: p, mode: m.toString(8) }); } } })(ENV_DIR);
result.perms_not_600 = permsBad;

if (!gate.ok) console.error('رفض: مفتاح بوابة إلزامي مش مكتوب صريح في القاعدة المسترجعة: ' + JSON.stringify(gate.missing) + (gate.error ? ' (' + gate.error + ')' : ''));

if (OUT) { fs.writeFileSync(OUT, JSON.stringify(result, null, 1), { mode: 0o600 }); }
console.log(JSON.stringify({ verdict: result.verdict, fp_match: result.fp_match, integrity_ok: result.integrity_ok, tables: result.tables_dest, row_diffs: diff.length, perms_not_600: permsBad.length, gate_keys_ok: gate.ok, gate_keys_missing: gate.missing, ms: result.ms, fp: result.fp_dest.slice(0, 16), dest: result.dest }, null, 1));
process.exit(result.verdict === 'نجح' ? 0 : 1);
