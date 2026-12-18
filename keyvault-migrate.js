'use strict';
// بند 347 — خطوة الحذف (منفصلة، وبعد استرجاع ناجح): ترحيل مفاتيح النسخ من DATA_DIR للمخزن،
// التحقق من إن النسخة في المخزن مطابقة بايت ببايت، وبعدها حذف الأصل.
// الاستخدام: node keyvault-migrate.js            (معاينة فقط، مفيش أي تغيير)
//            node keyvault-migrate.js --apply    (ترحيل + تحقق + حذف الأصل)
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const KV = require('./keyvault');
const D = require('./db');

const ITEMS = [
  { name: 'backup-enc.key', legacy: 'backup-enc.key' },
  { name: 'backup-sync.key', legacy: 'backup-sync.key' },
  { name: 'bk.key', legacy: path.join('keys', 'bk.key') },
];
const apply = process.argv.includes('--apply');
const dataDir = D.DATA_DIR;
const dir = KV.vaultDir();
let bad = 0;
const say = (s) => console.log(s);
say('DATA_DIR=' + dataDir);
say('VAULT=' + dir);
say('MODE=' + (apply ? 'APPLY' : 'DRY-RUN'));
try { KV.assertOutside(dataDir, dir); } catch (e) { say('REFUSED ' + e.message); process.exit(2); }
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);
for (const it of ITEMS) {
  const legacy = path.join(dataDir, it.legacy);
  const vaultPath = path.join(dir, it.name);
  const hasLegacy = fs.existsSync(legacy);
  const hasVault = fs.existsSync(vaultPath);
  let line = it.name + ' legacy=' + (hasLegacy ? 'yes' : 'no') + ' vault=' + (hasVault ? 'yes' : 'no');
  if (hasLegacy && !hasVault) {
    const lb = fs.readFileSync(legacy);
    line += ' bytes=' + lb.length;
    if (!apply) { say('WOULD_MIGRATE ' + line); continue; }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(vaultPath, lb, { mode: 0o600 });
    const vb = fs.readFileSync(vaultPath);
    const same = Buffer.compare(lb, vb) === 0;
    line += ' copy_match=' + same + ' sha=' + sha(vb);
    if (!same) { bad++; say('ABORT_NO_DELETE ' + line); continue; }
    fs.unlinkSync(legacy);
    line += ' legacy_deleted=' + !fs.existsSync(legacy);
  } else if (hasLegacy && hasVault) {
    const same = Buffer.compare(fs.readFileSync(legacy), fs.readFileSync(vaultPath)) === 0;
    line += ' both_present_match=' + same;
    if (!apply) { say('WOULD_DELETE_LEGACY ' + line); continue; }
    if (!same) { bad++; say('ABORT_NO_DELETE ' + line); continue; }
    fs.unlinkSync(legacy);
    line += ' legacy_deleted=' + !fs.existsSync(legacy);
  } else if (!hasLegacy && hasVault) {
    line += ' already_migrated';
  } else {
    line += ' missing_both';
  }
  say((bad ? 'WARN ' : 'OK ') + line);
}
say(bad ? 'RESULT FAIL ' + bad : 'RESULT OK');
process.exit(bad ? 1 : 0);
