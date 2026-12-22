'use strict';
// test/backup-not-off-server.test.js — BACKUP-NOT-OFF-SERVER (٢٢ ديسمبر ٢٠٢٦)
// البند: النسخة اليومية بتتعمل وتقعد على نفس السيرفر، والخروج كان بيحصل لما حد برّه يرفعها بإيده.
// التيست بيشغّل ops/offsite-push.js فعلًا على مجلد مؤقت: وجهة حقيقية (cp) وملف حقيقي،
// وبيتأكد إن سطر الإثبات اللي ops/nightly-delivery.js بيقراه اتكتب بالصدق.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const TOOL = path.join(ROOT, 'ops', 'offsite-push.js');
const offsite = require(TOOL);

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) pass++; else fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); };

const tmp = fs.mkdtempSync(path.join(os.homedir(), 'dzoffsite-'));
const arch = path.join(tmp, 'backups-archive');
const dest = path.join(tmp, 'offsite');
const log = path.join(tmp, 'nightly-proof.log');
fs.mkdirSync(arch, { recursive: true });
fs.mkdirSync(dest, { recursive: true });
const NAME = 'Diziel-backup-auto-2026-12-21-0340.dzbk';
const BODY = Buffer.from('dzbk-test-payload-' + Date.now());
const FILE = path.join(arch, NAME);
fs.writeFileSync(FILE, BODY);
const SHA = crypto.createHash('sha256').update(BODY).digest('hex');
fs.writeFileSync(path.join(arch, 'latest.json'), JSON.stringify({ name: NAME, bytes: BODY.length, sha256: SHA, kid: 'test-key' }));
// النداءات المباشرة في نفس العملية بتقرا البيئة الحقيقية — نوجهها للمجلد المؤقت
process.env.OFFSITE_DIR = arch; process.env.NIGHTLY_LOG = log; process.env.OFFSITE_CMD = '';

function run(args, env) {
  return cp.spawnSync(process.execPath, [TOOL].concat(args), {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { OFFSITE_DIR: arch, NIGHTLY_LOG: log, OFFSITE_CMD: '' }, env || {}),
    timeout: 60000,
  });
}
function proofLines() {
  try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; }
}

(async () => {
  // ---------- ١) مفيش وجهة = فشل صريح، مش نجاح بالصمت ----------
  {
    const r = run(['--check'], { OFFSITE_CMD: '' });
    ok('مفيش وجهة: كود خروج ١', r.status === 1, { status: r.status, out: String(r.stdout).slice(0, 120) });
    ok('مفيش وجهة: الرسالة بتقول OFFSITE_NOT_CONFIGURED', /OFFSITE_NOT_CONFIGURED/.test(String(r.stdout)), String(r.stdout).slice(0, 120));
    const p = await offsite.push({ via: 'none' });
    ok('مفيش وجهة: push بيرجع فشل مش ملف إثبات', p.ok === false && p.code === 'OFFSITE_NOT_CONFIGURED', p.code);
    ok('مفيش وجهة: مفيش سطر إثبات اتكتب', proofLines().length === 0, proofLines().length);
  }

  // ---------- ٢) وجهة حقيقية (أمر): النسخة بتطلع فعلًا وسطر الإثبات بيتكتب ----------
  {
    const r = run(['--via', 'command'], { OFFSITE_CMD: 'cp -f {file} ' + dest + '/ && printf "%s" {name}' });
    ok('أمر: كود خروج ٠', r.status === 0, { status: r.status, out: String(r.stdout).slice(0, 200) });
    const landed = path.join(dest, NAME);
    ok('أمر: الملف وصل الوجهة برّه المجلد المحلي', fs.existsSync(landed) && fs.readFileSync(landed).equals(BODY), fs.existsSync(landed) ? 'موجود' : 'مفيش');
    const lines = proofLines();
    ok('أمر: سطر إثبات واحد اتكتب', lines.length === 1, lines.length);
    const rec = lines[0] || {};
    ok('أمر: السطر فيه uploaded:true (اللي nightly-delivery بيقراه)', rec.uploaded === true, rec.uploaded);
    ok('أمر: السطر فيه verified (رفع من غير تحقق مش نجاح)', /offsite:command/.test(String(rec.verified)), rec.verified);
    ok('أمر: الـsha256 في السطر مطابق للملف', rec.sha256 === SHA, { got: rec.sha256, want: SHA });
    ok('أمر: النسخة المحلية ما اتمسحتش (دفع مش نقل)', fs.existsSync(FILE), 'محلي');
  }

  // ---------- ٣) ملف مش مطابق للميتاداتا = وقف ----------
  {
    fs.writeFileSync(path.join(arch, 'latest.json'), JSON.stringify({ name: NAME, bytes: BODY.length, sha256: 'deadbeef'.repeat(8), kid: 'test-key' }));
    const before = proofLines().length;
    const r = await offsite.push({ via: 'command' });
    ok('تلاعب: بيقف بكود SHA_MISMATCH', r.ok === false && r.code === 'SHA_MISMATCH', r.code);
    ok('تلاعب: مفيش سطر إثبات جديد', proofLines().length === before, proofLines().length);
    fs.writeFileSync(path.join(arch, 'latest.json'), JSON.stringify({ name: NAME, bytes: BODY.length, sha256: SHA, kid: 'test-key' }));
  }

  // ---------- ٤) تليجرام: ملف أكبر من الحد بيترفض برسالة واضحة، من غير أي شبكة ----------
  {
    const r = await offsite.push({ via: 'telegram' });
    ok('تليجرام: بيترفض لو الشات/التوكن مش متظبط', r.ok === false && r.code === 'OFFSITE_NOT_CONFIGURED', r.code);
    process.env.MONITOR_TELEGRAM_TOKEN = 'x'; process.env.MONITOR_CHAT_ID = '1'; process.env.OFFSITE_TELEGRAM_MAX_MB = '0';
    const r2 = await offsite.push({ via: 'telegram' });
    ok('تليجرام: ملف أكبر من الحد = OFFSITE_TOO_BIG (مش محاولة فاشلة)', r2.ok === false && r2.code === 'OFFSITE_TOO_BIG', r2.code);
    delete process.env.MONITOR_TELEGRAM_TOKEN; delete process.env.MONITOR_CHAT_ID; delete process.env.OFFSITE_TELEGRAM_MAX_MB;
  }

  // ---------- ٥) الوجهة متظبطة = --check بيقول كده ----------
  {
    const r = run(['--check', '--via', 'command'], { OFFSITE_CMD: 'true' });
    ok('الفحص: وجهة متظبطة بتعدّي', r.status === 0 && /OFFSITE_CONFIGURED/.test(String(r.stdout)), String(r.stdout).slice(0, 120));
  }

  // ---------- ٦) كرون النسخة الليلية: الافتراضي درايف بـrclone، والوجهة متغير واحد ----------
  {
    const cron = fs.readFileSync(path.join(ROOT, 'ops', 'nightly-cron.sh'), 'utf8');
    const lines = cron.split('\n').filter((l) => /^OFFSITE_[A-Z]+=/.test(l) || /^if \[ -z "\$\{OFFSITE_CMD/.test(l)).join('\n');
    ok('الكرون فيه إعداد OFFSITE_VIA/OFFSITE_CMD', /OFFSITE_VIA=/.test(lines) && /OFFSITE_CMD=/.test(lines), lines.slice(0, 120));
    const evalEnv = (env) => {
      const keep = Object.keys(env || {});
      const clear = ['OFFSITE_VIA', 'OFFSITE_CMD', 'OFFSITE_DEST'].filter((k) => keep.indexOf(k) < 0).map((k) => 'unset ' + k + '; ').join('');
      return cp.spawnSync('bash', ['-c', clear + lines + '; printf "%s\\n%s" "$OFFSITE_VIA" "$OFFSITE_CMD"'], { encoding: 'utf8', env: Object.assign({}, process.env, env || {}) }).stdout.split('\n');
    };
    const def = evalEnv({});
    ok('الافتراضي: command مش none', def[0] === 'command', def[0]);
    ok('الافتراضي: rclone على مجلد درايف', /^rclone copy \{file\} gdrive:diziel-backups\/$/.test(def[1]), def[1]);
    const other = evalEnv({ OFFSITE_DEST: 'gdrive:another-dir/' });
    ok('الوجهة بتتغير بمتغير واحد', /gdrive:another-dir\/$/.test(other[1]), other[1]);
    const custom = evalEnv({ OFFSITE_CMD: 'scp {file} host:/b/' });
    ok('أمر كامل بيتحترم لو اتقال', custom[1] === 'scp {file} host:/b/', custom[1]);
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); process.exit(1); }
  console.log('✓ ' + pass + ' فحص ناجح — BACKUP-NOT-OFF-SERVER');
  process.exit(0);
})().catch((e) => { console.error('✗ استثناء: ' + String((e && e.stack) || e)); process.exit(1); });
