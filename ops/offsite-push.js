'use strict';
// ops/offsite-push.js — خروج النسخة من السيرفر (BACKUP-NOT-OFF-SERVER · ٢٢ ديسمبر ٢٠٢٦).
//
// المشكلة: النسخة اليومية بتتعمل وتتقفل على نفس السيرفر (ops-data/backups-archive)، والخروج
// كان بيحصل لما حد برّه يرفعها بإيده ويكتب سطر uploaded+verified في nightly-proof.log.
// يعني لو السيرفر ضاع، آخر نسخة برّه عمرها ما بتعتمد على السيرفر نفسه.
//
// الحل: السيرفر نفسه بيدفع النسخة لوجهة برّه، وبيكتب نفس سطر الإثبات اللي
// ops/nightly-delivery.js بيقراه (uploaded:true + verified) — فالحالة بتبقى DELIVERED
// بدليل حقيقي، مش بحاجة إن حد يفتكر.
//
// الاستخدام:
//   node ops/offsite-push.js --via command      # OFFSITE_CMD فيه {file} {sha256} {name}
//   node ops/offsite-push.js --via telegram     # ملف على غرفة التحكم (حد ٤٥ ميجا)
//   node ops/offsite-push.js --check            # هل فيه وجهة متظبطة؟ (كود ١ لو لأ)
//
// قواعد مش قابلة للتفاوض:
//   • مفيش وجهة = فشل صريح (كود ١ + OFFSITE_NOT_CONFIGURED). مفيش نجاح بالصمت.
//   • sha256 بيتحسب من الملف قبل الدفع ويتطابق مع latest.json — ملف مختلف = وقف.
//   • مفيش نجاح من غير إثبات: سطر uploaded:true + verified بيتكتب بعد نجاح الدفع بس.
//   • النسخة المحلية ما بتتمسحش أبدًا (الدفع مش نقل).
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const TELEGRAM_MAX_MB = () => Number(process.env.OFFSITE_TELEGRAM_MAX_MB || 45);
const CMD_TIMEOUT_MS = () => Number(process.env.OFFSITE_CMD_TIMEOUT_MS || 900000);

function dataDir() {
  return process.env.DATA_DIR || path.join(os.homedir(), 'domains/dashboard.diziel.app/ops-data');
}
function archiveDir() { return process.env.OFFSITE_DIR || path.join(dataDir(), 'backups-archive'); }
function proofLog() { return process.env.NIGHTLY_LOG || path.join(dataDir(), 'nightly-proof.log'); }

function sha256File(file) {
  return new Promise((res, rej) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    s.on('data', (d) => h.update(d));
    s.on('end', () => res(h.digest('hex')));
    s.on('error', rej);
  });
}

function latestArchive() {
  const dir = archiveDir();
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'latest.json'), 'utf8')); } catch (e) { meta = null; }
  if (!meta || !meta.name) {
    // احتياطي: أحدث .dzbk في المجلد لو الميتاداتا مش موجودة
    let fl = [];
    try { fl = fs.readdirSync(dir).filter((f) => /\.dzbk$/.test(f)).sort(); } catch (e) { fl = []; }
    if (!fl.length) return { error: 'مفيش نسخة في ' + dir };
    meta = { name: fl[fl.length - 1] };
  }
  const file = path.join(dir, meta.name);
  if (!fs.existsSync(file)) return { error: 'الملف مش موجود: ' + file };
  return { meta, file, bytes: fs.statSync(file).size };
}

// سطر الإثبات بنفس شكل nightly-proof.log اللي nightly-delivery.js بيقراه
function writeProof(rec) {
  const line = JSON.stringify(Object.assign({ at: new Date().toISOString() }, rec));
  fs.mkdirSync(path.dirname(proofLog()), { recursive: true });
  fs.appendFileSync(proofLog(), line + '\n');
  return line;
}

function viaCommand(opts) {
  const tpl = String(process.env.OFFSITE_CMD || '').trim();
  if (!tpl) return { ok: false, code: 'OFFSITE_NOT_CONFIGURED', why: 'OFFSITE_CMD فاضي — مفيش طريقة خروج متظبطة' };
  const cmd = tpl.replace(/\{file\}/g, opts.file).replace(/\{sha256\}/g, opts.sha256).replace(/\{name\}/g, opts.name);
  const r = cp.spawnSync('bash', ['-c', cmd], { encoding: 'utf8', timeout: CMD_TIMEOUT_MS(), maxBuffer: 8 * 1024 * 1024 });
  const out = String((r.stdout || '') + (r.stderr || '')).slice(0, 400);
  if (r.status !== 0) return { ok: false, code: 'OFFSITE_CMD_FAILED', why: 'الأمر رجع ' + r.status + ': ' + out, out };
  return { ok: true, via: 'command', verified: 'offsite:command exit=0', out };
}

function viaTelegram(opts) {
  const token = String(process.env.MONITOR_TELEGRAM_TOKEN || process.env.OFFSITE_TELEGRAM_TOKEN || '').trim();
  const chat = String(process.env.OFFSITE_TELEGRAM_CHAT || process.env.MONITOR_CHAT_ID || '').trim();
  if (!token || !chat) return { ok: false, code: 'OFFSITE_NOT_CONFIGURED', why: 'توكن البوت أو الشات مش متظبط' };
  const maxMb = TELEGRAM_MAX_MB();
  const mb = opts.bytes / (1024 * 1024);
  if (mb > maxMb) return { ok: false, code: 'OFFSITE_TOO_BIG', why: 'الملف ' + mb.toFixed(1) + ' ميجا والحد ' + maxMb + ' — تليجرام مش هيمشي؛ استخدم --via command (rclone/scp/curl)' };
  const args = ['-sS', '--max-time', '600', '-F', 'chat_id=' + chat, '-F', 'document=@' + opts.file, '-F', 'caption=نسخة ' + opts.name + ' · sha256 ' + opts.sha256.slice(0, 16) + '…',
    'https://api.telegram.org/bot' + token + '/sendDocument'];
  const r = cp.spawnSync('curl', args, { encoding: 'utf8', timeout: 660000, maxBuffer: 8 * 1024 * 1024 });
  let j = null; try { j = JSON.parse(String(r.stdout || '')); } catch (e) { j = null; }
  if (r.status !== 0 || !j || j.ok !== true) return { ok: false, code: 'OFFSITE_TELEGRAM_FAILED', why: 'تليجرام مش قبل الملف: ' + String((r.stdout || r.stderr || '')).slice(0, 300) };
  const mid = j.result && j.result.message_id;
  return { ok: true, via: 'telegram', verified: 'offsite:telegram message_id=' + mid };
}

// opts: { via, expect_sha, dry }
async function push(opts) {
  const o = opts || {};
  const a = latestArchive();
  if (a.error) return { ok: false, code: 'NO_ARCHIVE', why: a.error };
  const sha = await sha256File(a.file);
  if (o.expect_sha && String(o.expect_sha) !== sha) {
    return { ok: false, code: 'SHA_MISMATCH', why: 'الملف مش مطابق للميتاداتا: ' + sha + ' ≠ ' + o.expect_sha };
  }
  if (a.meta.sha256 && String(a.meta.sha256) !== sha) {
    return { ok: false, code: 'SHA_MISMATCH', why: 'latest.json بيقول ' + String(a.meta.sha256).slice(0, 16) + '… والملف ' + sha.slice(0, 16) + '…' };
  }
  const info = { file: a.file, name: a.meta.name, bytes: a.bytes, sha256: sha, kid: a.meta.kid || null };
  if (o.dry) return { ok: true, dry: true, info };

  const via = String(o.via || 'none');
  let r;
  if (via === 'command') r = viaCommand(info);
  else if (via === 'telegram') r = viaTelegram(info);
  else r = { ok: false, code: 'OFFSITE_NOT_CONFIGURED', why: 'مفيش وجهة (--via command|telegram)' };
  if (!r.ok) return Object.assign({ ok: false, info }, r);

  const line = writeProof({ name: info.name, bytes: info.bytes, sha256: info.sha256, kid: info.kid, uploaded: true, verified: r.verified, via: r.via, offsite: true });
  return { ok: true, info, via: r.via, verified: r.verified, proof: line };
}

module.exports = { push, latestArchive, sha256File, dataDir, archiveDir, proofLog };

if (require.main === module) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const check = process.argv.includes('--check');
  const via = arg('--via', 'none');
  if (check) {
    const configured = (via === 'command' && process.env.OFFSITE_CMD) || (via === 'telegram' && (process.env.MONITOR_TELEGRAM_TOKEN || process.env.OFFSITE_TELEGRAM_TOKEN));
    if (!configured) { console.log('OFFSITE_NOT_CONFIGURED: مفيش طريقة خروج للنسخة — البند BACKUP-NOT-OFF-SERVER لسه مفتوح'); process.exit(1); }
    console.log('OFFSITE_CONFIGURED via=' + via);
    process.exit(0);
  }
  push({ via, dry: process.argv.includes('--dry') })
    .then((r) => {
      if (r.ok) { console.log('OFFSITE_OK via=' + (r.via || 'dry') + ' name=' + r.info.name + ' bytes=' + r.info.bytes + ' sha256=' + r.info.sha256.slice(0, 16) + '…'); process.exit(0); }
      console.log('OFFSITE_FAILED ' + r.code + ': ' + r.why);
      process.exit(1);
    })
    .catch((e) => { console.log('OFFSITE_FAILED ERR: ' + String((e && e.message) || e)); process.exit(1); });
}
