'use strict';
// ============================================================================
// test/backup-enc-pw-fail-stopped.behavior.test.js
// BACKUP-ENC-PW-FAIL-STOPPED — الباك أب المشفّر واقف لأن كلمة سر التشفير مش على السيرفر.
//   القيمة اللي بيشوفها صاحب القرار: ناتج nightly.run() نفسه (ok / اسم الملف) + العدّاد
//   backup_auto.last_ok اللي شاشة النسخة والتنبيه بيقروا منه.
//   السلوك المطلوب: غياب كلمة السر (أو تلفها) ما يوقفش النسخة — التشفير بالمفتاح العام،
//   فالنسخة تتعمل وتتسجل ناجحة. على النسخة القديمة (بكلمة سر) نفس الحالة بترجع ok:false
//   ومافيش ملف ومافيش last_ok.
//   node test/backup-enc-pw-fail-stopped.behavior.test.js
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, passes = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else { passes++; console.log('✓ ' + label); } };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-pwfail-'));
const BK_DIR = path.join(TMP, 'backups'); fs.mkdirSync(BK_DIR, { recursive: true, mode: 0o700 });

// ---------- قاعدة اللايف (stub) ----------
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
db.exec(`CREATE TABLE backup_auto (id INTEGER PRIMARY KEY CHECK (id=1), enabled INTEGER NOT NULL DEFAULT 0, pw_enc TEXT, set_by TEXT, set_at TEXT, last_day TEXT, last_at TEXT, last_ok INTEGER, last_note TEXT)`);
db.exec(`CREATE TABLE invoices (id INTEGER PRIMARY KEY, total REAL)`);
db.exec(`CREATE TABLE live_meta (k TEXT PRIMARY KEY, v TEXT)`);
db.prepare("INSERT INTO invoices(id,total) VALUES(1,1000)").run();

const stub = (abs, exports) => { require.cache[abs] = { id: abs, filename: abs, loaded: true, exports, children: [], paths: [] }; };
const REPO = path.join(__dirname, '..');

stub(path.join(REPO, 'db.js'), {
  DATA_DIR: TMP, db, now: () => '2026-12-27T12:00:00.000Z', isTestEnv: () => true,
  audit: (u, a, e, c, d) => db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('x', u, a, e, c, JSON.stringify(d || {})),
});

// لقطة "خام" حقيقية: ملف sqlite فيه نفس جداول اللايف — عشان فحص السلامة يعدي زي الإنتاج
const RAW_DB = path.join(TMP, 'raw.db');
(() => { const r = new DatabaseSync(RAW_DB); r.exec('CREATE TABLE audit(id INTEGER PRIMARY KEY, at TEXT)'); r.exec('CREATE TABLE backup_auto(id INTEGER PRIMARY KEY, enabled INTEGER)'); r.exec('CREATE TABLE invoices(id INTEGER PRIMARY KEY, total REAL)'); r.exec('CREATE TABLE live_meta(k TEXT PRIMARY KEY, v TEXT)'); r.close(); })();
const RAW = fs.readFileSync(RAW_DB);

stub(path.join(REPO, 'backupx.js'), {
  DIR: BK_DIR, PROTECTED: [], DESTS: ['server'],
  scrubbed: () => RAW, counts: () => ({ invoices: 1 }),
  log: () => {}, fingerprint: () => null, findDup: () => null,
  cairoT: (x) => String(x), files: () => [],
});

// زوج المفاتيح: السيرفر شايف العام بس — الـstub بيرجّع kid وغلاف
const bkPath = path.join(REPO, 'bkkeypair.js');
if (fs.existsSync(bkPath)) stub(bkPath, { activeKey: () => ({ kid: 'kid-test-1', fingerprint: 'fp-test-1', public_pem: 'x' }), wrapKey: () => ({ kid: 'kid-test-1', wrapped: Buffer.alloc(512, 7) }), registerPublic: () => { throw new Error('not used'); } });

const N = require('../nightly');

const setRow = (pwEnc) => {
  db.prepare("INSERT INTO backup_auto(id,enabled,pw_enc,set_by,set_at,last_ok) VALUES(1,1,?,?,?,NULL) ON CONFLICT(id) DO UPDATE SET enabled=1, pw_enc=excluded.pw_enc, last_ok=NULL, last_note=NULL").run(pwEnc, 'owner', '2026-12-27T00:00:00.000Z');
};
const filesNow = () => { try { return fs.readdirSync(BK_DIR).filter(f => N.AUTO_RE.test(f)); } catch { return []; } };
const lastOk = () => { const r = db.prepare('SELECT last_ok, last_note FROM backup_auto WHERE id=1').get(); return r ? r.last_ok : null; };

(async () => {
  // ---------- ١) كلمة السر مش على السيرفر خالص (pw_enc = NULL) ----------
  setRow(null);
  let before = filesNow().length;
  const r1 = await N.run('اختبار');
  ok(r1 && r1.ok === true, 'PW-FAIL: غياب كلمة السر ما يوقفش النسخة — run() رجع ok:true', JSON.stringify(r1 && (r1.error || r1.name)));
  ok(r1 && typeof r1.name === 'string' && N.AUTO_RE.test(r1.name), 'PW-FAIL: النسخة اتعملت باسم ملف صالح', String(r1 && r1.name));
  const f1 = r1 && r1.name ? path.join(BK_DIR, r1.name) : '';
  ok(!!f1 && fs.existsSync(f1) && fs.statSync(f1).size > 0, 'PW-FAIL: ملف النسخة المشفّر اتكتب على السيرفر', f1 ? 'size=' + (fs.existsSync(f1) ? fs.statSync(f1).size : 0) : 'no name');
  ok(lastOk() === 1, 'PW-FAIL: العدّاد last_ok = 1 (الشاشة بتقرا منه)', 'last_ok=' + String(lastOk()));

  // ---------- ٢) كلمة سر مخزَّنة لكن تالفة (unseal بيفشل) ----------
  setRow('this-is-not-a-valid-sealed-password');
  before = filesNow().length;
  const r2 = await N.run('اختبار');
  ok(r2 && r2.ok === true, 'PW-CORRUPT: كلمة سر تالفة ما توقفش النسخة — run() رجع ok:true', JSON.stringify(r2 && (r2.error || r2.name)));
  ok(r2 && typeof r2.name === 'string' && N.AUTO_RE.test(r2.name), 'PW-CORRUPT: النسخة اتعملت باسم ملف صالح', String(r2 && r2.name));
  const f2 = r2 && r2.name ? path.join(BK_DIR, r2.name) : '';
  ok(!!f2 && fs.existsSync(f2) && fs.statSync(f2).size > 0, 'PW-CORRUPT: ملف النسخة المشفّر اتكتب على السيرفر', f2 ? 'size=' + (fs.existsSync(f2) ? fs.statSync(f2).size : 0) : 'no name');
  ok(lastOk() === 1, 'PW-CORRUPT: العدّاد last_ok = 1 (الشاشة بتقرا منه)', 'last_ok=' + String(lastOk()));

  console.log('\n' + (fails ? 'FAILED: ' + fails + ' فشل · ' + passes + ' نجح' : 'PASSED: ' + passes + ' فحص'));
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  process.exit(fails ? 1 : 0);
})();
