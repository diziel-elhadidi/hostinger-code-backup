'use strict';
// ops/offsite-push.js — خروج النسخة من السيرفر (BACKUP-NOT-OFF-SERVER · ٢٢ ديسمبر ٢٠٢٦).
//
// الواقع على السيرفر: rclone مش متسطّب ومفيش أي remote، والسيرفر مالوش اعتماد درايف
// (زي ما ops/nightly-cron.sh سطر ٧ بيقول). الرفع على درايف بيحصل من وكيل برّه السيرفر
// (action_log: instinct-agent · backup_upload · drive).
//
// فالتصميم بقى قسمين، وكل طرف بيعمل اللي يقدر عليه:
//   • السيرفر (الافتراضي: --stage): يتحقق من sha256 ويكتب سطر PENDING_OFFSITE
//     فيه المسار الكامل + الـsha256 + الحجم. مابيرفعش حاجة.
//   • اللي برّه (--via command|telegram): يرفع النسخة، وبعد التحقق بس يكتب
//     uploaded:true + verified — وهو نفس السطر اللي ops/nightly-delivery.js بيقراه،
//     فالحالة بتبقى DELIVERED بدليل مش بحد ما يفتكر.
//
// قواعد:
//   • sha256 بيتحسب من الملف ويتطابق مع latest.json — ملف مختلف = وقف.
//   • مفيش سطر uploaded:true من غير رفع ناجح. السيرفر ما بيكدبش على نفسه.
//   • النسخة المحلية ما بتتمسحش أبدًا.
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
    let fl = [];
    try { fl = fs.readdirSync(dir).filter((f) => /\.dzbk$/.test(f)).sort(); } catch (e) { fl = []; }
    if (!fl.length) return { error: 'مفيش نسخة في ' + dir };
    meta = { name: fl[fl.length - 1] };
  }
  const file = path.join(dir, meta.name);
  if (!fs.existsSync(file)) return { error: 'الملف مش موجود: ' + file };
  return { meta, file, bytes: fs.statSync(file).size };
}

function readProof() {
  try {
    return fs.readFileSync(proofLog(), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
  } catch (e) { return []; }
}

function writeProof(rec) {
  const line = JSON.stringify(Object.assign({ at: new Date().toISOString() }, rec));
  fs.mkdirSync(path.dirname(proofLog()), { recursive: true });
  fs.appendFileSync(proofLog(), line + '\n');
  return line;
}

// بيتأكد إن الملف هو اللي في الميتاداتا بالظبط. بيرجع { ok, info } أو { ok:false, code, why }
async function verify(opts) {
  const o = opts || {};
  const a = latestArchive();
  if (a.error) return { ok: false, code: 'NO_ARCHIVE', why: a.error };
  const sha = await sha256File(a.file);
  if (o.expect_sha && String(o.expect_sha) !== sha) return { ok: false, code: 'SHA_MISMATCH', why: 'الملف مش مطابق للمطلوب: ' + sha + ' ≠ ' + o.expect_sha };
  if (a.meta.sha256 && String(a.meta.sha256) !== sha) {
    return { ok: false, code: 'SHA_MISMATCH', why: 'latest.json بيقول ' + String(a.meta.sha256).slice(0, 16) + '… والملف ' + sha.slice(0, 16) + '…' };
  }
  return { ok: true, info: { file: a.file, name: a.meta.name, bytes: a.bytes, sha256: sha, kid: a.meta.kid || null, status: a.meta.status || null } };
}

// اللي بيعمله السيرفر: تحقق + سطر PENDING_OFFSITE (مفيش رفع)
async function stage(opts) {
  const v = await verify(opts);
  if (!v.ok) return v;
  const line = writeProof({
    name: v.info.name, bytes: v.info.bytes, sha256: v.info.sha256, kid: v.info.kid,
    path: v.info.file, archive_status: v.info.status,
    status: 'PENDING_OFFSITE', pending_offsite: true,
  });
  return { ok: true, staged: true, info: v.info, proof: line };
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
  if (mb > maxMb) return { ok: false, code: 'OFFSITE_TOO_BIG', why: 'الملف ' + mb.toFixed(1) + ' ميجا والحد ' + maxMb + ' — استخدم --via command' };
  const args = ['-sS', '--max-time', '600', '-F', 'chat_id=' + chat, '-F', 'document=@' + opts.file, '-F', 'caption=نسخة ' + opts.name + ' · sha256 ' + opts.sha256.slice(0, 16) + '…',
    'https://api.telegram.org/bot' + token + '/sendDocument'];
  const r = cp.spawnSync('curl', args, { encoding: 'utf8', timeout: 660000, maxBuffer: 8 * 1024 * 1024 });
  let j = null; try { j = JSON.parse(String(r.stdout || '')); } catch (e) { j = null; }
  if (r.status !== 0 || !j || j.ok !== true) return { ok: false, code: 'OFFSITE_TELEGRAM_FAILED', why: 'تليجرام مش قبل الملف: ' + String((r.stdout || r.stderr || '')).slice(0, 300) };
  const mid = j.result && j.result.message_id;
  return { ok: true, via: 'telegram', verified: 'offsite:telegram message_id=' + mid };
}

// اللي بيعمله اللي برّه السيرفر: رفع + سطر uploaded+verified (بعد تحقق)
async function upload(opts) {
  const o = opts || {};
  const v = await verify(o);
  if (!v.ok) return v;
  const via = String(o.via || 'none');
  const r = via === 'command' ? viaCommand(v.info) : (via === 'telegram' ? viaTelegram(v.info) : { ok: false, code: 'OFFSITE_NOT_CONFIGURED', why: 'مفيش وجهة (--via command|telegram)' });
  if (!r.ok) return Object.assign({ ok: false, info: v.info }, r);
  const line = writeProof({
    name: v.info.name, bytes: v.info.bytes, sha256: v.info.sha256, kid: v.info.kid,
    path: v.info.file, uploaded: true, verified: r.verified, via: r.via, offsite: true,
  });
  return { ok: true, info: v.info, via: r.via, verified: r.verified, proof: line };
}

// هل أحدث نسخة اتسجلت PENDING_OFFSITE؟ وهل فيه رفع متحقق بعدها؟
function check(opts) {
  const o = opts || {};
  const a = latestArchive();
  const all = readProof();
  const name = o.name || (a.meta && a.meta.name) || (all.filter((x) => x.name && x.bytes).slice(-1)[0] || {}).name || null;
  const staged = all.filter((x) => x.pending_offsite === true && x.name === name).slice(-1)[0] || null;
  const up = all.filter((x) => x.uploaded === true && x.verified && x.name === name).slice(-1)[0] || null;
  return { ok: !!staged, name, staged, uploaded: !!up, uploaded_record: up, error: a.error || null };
}

module.exports = { stage, upload, check, verify, latestArchive, sha256File, readProof, dataDir, archiveDir, proofLog };

if (require.main === module) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const via = arg('--via', '');
  const wantCheck = process.argv.includes('--check');
  if (wantCheck) {
    const r = check();
    if (!r.ok) { console.log('OFFSITE_NOT_STAGED: مفيش سطر PENDING_OFFSITE للنسخة ' + (r.name || '؟') + (r.error ? ' (' + r.error + ')' : '')); process.exit(1); }
    console.log('OFFSITE_STAGED name=' + r.name + ' uploaded=' + (r.uploaded ? 'yes' : 'no') + (r.uploaded ? '' : ' — الرفع من برّه السيرفر لسه مطلوب'));
    process.exit(0);
  }
  const job = via ? upload({ via }) : stage({});
  job.then((r) => {
    if (!r.ok) { console.log('OFFSITE_FAILED ' + r.code + ': ' + r.why); process.exit(1); }
    if (r.staged) { console.log('PENDING_OFFSITE name=' + r.info.name + ' bytes=' + r.info.bytes + ' sha256=' + r.info.sha256.slice(0, 16) + '… path=' + r.info.file); process.exit(0); }
    console.log('OFFSITE_OK via=' + r.via + ' name=' + r.info.name + ' bytes=' + r.info.bytes + ' sha256=' + r.info.sha256.slice(0, 16) + '…');
    process.exit(0);
  }).catch((e) => { console.log('OFFSITE_FAILED ERR: ' + String((e && e.message) || e)); process.exit(1); });
}
