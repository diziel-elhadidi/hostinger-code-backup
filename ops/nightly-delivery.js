'use strict';
// ops/nightly-delivery.js — يتحقق إن النسخة الليلية وصلت، ويكتب الحالة في اللوج (أمر main 2026-12-20).
// الاستخدام: node ops/nightly-delivery.js [--check]
//   بدون --check: يطبع حالة أحدث نسخة (DELIVERED / PENDING).
//   --check: لو أحدث نسخة مالهاش سطر رفع وعمرها أكبر من ٦ ساعات → يكتب سطر DELIVERY_FAILED في اللوج.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const H = process.env.HOME || '/home/u203575446';
const LOG = process.env.NIGHTLY_LOG || path.join(H, 'domains/dashboard.diziel.app/ops-data/nightly-proof.log');
const DIR = process.env.NIGHTLY_DIR || path.join(H, 'domains/dashboard.diziel.app/ops-data/backups-protected');
const MAX_AGE_H = 6;
// 2026-12-22 (بند DELIVERED-STALE): «اتسلّم» مش معناها «اتسلّم النهاردة».
// النسخة المتسلّمة الأقدم من ٢٥ ساعة = STALE، مش DELIVERED — وإلا الفحص بيفضل أخضر على نسخة قديمة للأبد.
const MAX_DELIVERED_AGE_H = 25;

function lines() {
  try { return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean); }
  catch (e) { return []; }
}
function sha256(p) {
  return new Promise((res, rej) => {
    const h = crypto.createHash('sha256'); const s = fs.createReadStream(p);
    s.on('data', (d) => h.update(d)); s.on('end', () => res(h.digest('hex'))); s.on('error', rej);
  });
}

(async () => {
  const check = process.argv.includes('--check');
  const all = lines();
  const backups = all.filter((x) => x.name && /\.dzbk$/.test(x.name) && x.bytes);
  if (!backups.length) { console.log('DELIVERY_UNKNOWN: مفيش سطر نسخة في اللوج'); process.exit(check ? 1 : 0); }
  const last = backups[backups.length - 1];
  // 2026-12-21 (أمر محمد عبر main): uploaded:true لوحده مش دليل. لازم سطر verified كمان
  // (سطر الرفع بيكتب عدد الأجزاء وأحجامها بعد list-folder). من غير verified = فشل مش نجاح.
  const upRec = all.find((x) => x.uploaded === true && x.name === last.name) || null;
  const verifiedOk = !!(upRec && upRec.verified && String(upRec.verified).trim());
  const uploaded = !!upRec && verifiedOk;
  const ageH = (Date.now() - Date.parse(last.at)) / 3600000;
  const f = path.join(DIR, last.name);
  let fileOk = 'missing', hashOk = false;
  if (fs.existsSync(f)) {
    fileOk = 'present';
    const h = await sha256(f);
    hashOk = h === last.sha256;
  }
  // 2026-12-22: DELIVERED لازم يكون متحقَّق **وحديث**. القديم المتسلّم = STALE.
  // ٢٥ ديسمبر ٢٠٢٦ (BACKUP-CHECK-FALSE-DELIVERED): الحكم كان من «فيه سطر رفع + العمر» بس،
  // والـsha اللي بيتحسب فوق مش مستخدم في أي حالة — يعني ملف اتغيّر أو اتلف بيتقال عليه DELIVERED.
  // دلوقتي تطابق البصمة شرط للنجاح، واختلافها حالة فشل صريحة.
  const hashMismatch = (fileOk === 'present' && !hashOk);
  const status = (uploaded && ageH <= MAX_DELIVERED_AGE_H && !hashMismatch) ? 'DELIVERED'
    : hashMismatch ? 'HASH_MISMATCH'
    : uploaded ? 'STALE'
    : (upRec && !verifiedOk) ? 'DELIVERY_FAILED'
    : (fileOk === 'missing' && ageH > MAX_AGE_H) ? 'DELIVERY_FAILED'
    : (ageH > MAX_AGE_H ? 'DELIVERY_FAILED' : 'PENDING');
  console.log([status, 'name=' + last.name, 'kid=' + (last.kid || '-'), 'age_h=' + ageH.toFixed(1), 'file=' + fileOk, 'sha_match=' + hashOk].join(' | '));

  if (check && (status === 'DELIVERY_FAILED' || status === 'STALE' || status === 'HASH_MISMATCH')) {
    const already = all.some((x) => x.delivery_failed === true && x.name === last.name);
    if (!already) {
      const rec = {
        at: new Date().toISOString(),
        name: last.name,
        bytes: last.bytes,
        sha256: last.sha256,
        kid: last.kid || null,
        uploaded: false,
        delivery_failed: true,
        reason: hashMismatch
          ? 'بصمة الملف المحلي مش مطابقة للمسجّل في اللوج — الملف اتغيّر أو اتلف'
          : (upRec && !verifiedOk)
          ? 'سطر الرفع موجود uploaded:true بس مفيش verified (مجلد درايف ما اتأكدش) — مش نجاح'
          : (fileOk === 'missing'
            ? 'النسخة المحلية مش موجودة ومفيش رفع متحقق'
            : 'مفيش سطر رفع بعد ' + MAX_AGE_H + ' ساعات من إنشاء النسخة'),
      };
      fs.appendFileSync(LOG, JSON.stringify(rec) + '\n');
      console.log('WROTE_DELIVERY_FAILED');
    } else {
      console.log('DELIVERY_FAILED_ALREADY_LOGGED');
    }
    process.exit(1);
  }
  process.exit(0);
})().catch((e) => { console.log('ERR ' + e.message); process.exit(1); });
