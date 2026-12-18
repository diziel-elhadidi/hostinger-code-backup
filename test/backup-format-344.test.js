'use strict';
// test/backup-format-344.test.js — بند 344: dzbk (scrypt) هو الافتراضي، zip خيار تصدير مع تحذير، والاسترجاع بيقرا الاتنين.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BK = require(path.join(ROOT, 'bkcrypto'));
const ZIP = require(path.join(ROOT, 'zipaes'));
const NODE = process.execPath;
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); console.log('PASS ' + name); pass++; }
  catch (e) { console.log('FAIL ' + name + ' -> ' + (e && e.message)); fail++; }
}

const pw = 'Zz-test-344-' + crypto.randomBytes(3).toString('hex');
const payload = crypto.randomBytes(256 * 1024);

t('dzbk_magic_scrypt', () => {
  const enc = BK.encrypt(payload, pw);
  assert.strictEqual(enc.subarray(0, 5).toString(), 'DZBK1');
  assert.ok(enc.length > payload.length);
});

t('dzbk_roundtrip', () => {
  const enc = BK.encrypt(payload, pw);
  assert.ok(BK.decrypt(enc, pw).equals(payload));
});

t('dzbk_wrong_password_refused', () => {
  const enc = BK.encrypt(payload, pw);
  assert.throws(() => BK.decrypt(enc, pw + 'x'));
});

t('dzbk_scrypt_cost_not_pbkdf2_1000', () => {
  const src = fs.readFileSync(path.join(ROOT, 'bkcrypto.js'), 'utf8');
  assert.ok(/scryptSync/.test(src), 'scryptSync missing');
  assert.ok(/N:\s*1\s*<<\s*15/.test(src), 'scrypt N=2^15 missing');
  assert.ok(!/pbkdf2Sync/.test(src), 'bkcrypto must not use pbkdf2');
});

t('zip_legacy_still_readable', () => {
  const z = ZIP.encryptZip('x.db', payload, pw);
  assert.ok(ZIP.decryptZip(z, pw).equals(payload));
});

t('zip_kdf_is_weak_pbkdf2_1000', () => {
  const src = fs.readFileSync(path.join(ROOT, 'zipaes.js'), 'utf8');
  assert.ok(/pbkdf2Sync[\s\S]{0,120}?1000,/.test(src), 'zip 1000-iteration pbkdf2 not found (unexpected)');
});

t('restore_script_reads_dzbk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz344-'));
  const enc = BK.encrypt(payload, pw);
  const inF = path.join(dir, 'in.dzbk'), outF = path.join(dir, 'out.db');
  fs.writeFileSync(inF, enc, { mode: 0o600 });
  const out = execFileSync(NODE, [path.join(ROOT, 'decrypt-backup.js'), inF, outF, pw], { encoding: 'utf8' });
  assert.ok(/dzbk/.test(out), 'format not reported: ' + out);
  assert.ok(fs.readFileSync(outF).equals(payload));
});

t('restore_script_reads_zip_with_warning', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz344-'));
  const z = ZIP.encryptZip('x.db', payload, pw);
  const inF = path.join(dir, 'in.zip'), outF = path.join(dir, 'out.db');
  fs.writeFileSync(inF, z, { mode: 0o600 });
  const out = execFileSync(NODE, [path.join(ROOT, 'decrypt-backup.js'), inF, outF, pw], { encoding: 'utf8' });
  assert.ok(/zip/i.test(out), 'zip format not reported: ' + out);
  assert.ok(/تحذير|PBKDF2/.test(out), 'no weak-kdf warning for zip: ' + out);
  assert.ok(fs.readFileSync(outF).equals(payload));
});

t('restore_script_wrong_password_exits_nonzero', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz344-'));
  const enc = BK.encrypt(payload, pw);
  const inF = path.join(dir, 'in.dzbk'), outF = path.join(dir, 'out.db');
  fs.writeFileSync(inF, enc, { mode: 0o600 });
  let code = 0;
  try { execFileSync(NODE, [path.join(ROOT, 'decrypt-backup.js'), inF, outF, pw + 'x'], { encoding: 'utf8', stdio: 'pipe' }); }
  catch (e) { code = e.status; }
  assert.notStrictEqual(code, 0, 'wrong password accepted');
  assert.ok(!fs.existsSync(outF), 'output written despite wrong password');
});

t('backup_default_is_dzbk_and_zip_optional', () => {
  const src = fs.readFileSync(path.join(ROOT, 'backupx.js'), 'utf8');
  assert.ok(/opts\.format/.test(src), 'no format option');
  assert.ok(/(BK\.)?encrypt\(raw, pw\)/.test(src), 'dzbk default path missing');
  assert.ok(/ZIP_WARN/.test(src), 'zip warning missing');
  assert.ok(/backup_zip_export_warning/.test(src), 'zip warning audit missing');
  assert.ok(!/const enc = encryptZip\(base/.test(src), 'zip is still the unconditional default');
});

t('nightly_writes_single_dzbk', () => {
  const src = fs.readFileSync(path.join(ROOT, 'nightly.js'), 'utf8');
  assert.ok(/AUTO_RE = .*\(dzbk\|zip\)\$/.test(src), 'AUTO_RE does not accept both formats');
  assert.ok(/name = `Diziel-backup-auto-\$\{c\.day\}[^`]*\.dzbk`/.test(src), 'nightly name is not .dzbk');
  // 2026-12-18: التصميم اتقدّم من كلمة سر + scrypt لتظريف مفتاح: مفتاح ملف عشوائي 32 بايت
  // بيتلف بمفتاح المالك (bkkeypair.wrapKey) والقفل بيفتح بمفتاح المالك بس. ده أقوى من scrypt بكلمة سر،
  // فالاختبار بقى يتأكد من المسار ده بدل المسار القديم.
  assert.ok(/const fileKey = crypto\.randomBytes\(32\)/.test(src), 'nightly does not generate a random file key');
  assert.ok(/BK\.encryptKey\(raw, fileKey, kid, wrapped\)/.test(src), 'nightly does not use the wrapped-key dzbk path');
  assert.ok(!/encryptDzbk\(name\.replace/.test(src), 'nightly still writes a second PBKDF2 copy');
});

console.log(`RESULT ${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail}`);
process.exitCode = fail ? 1 : 0;
