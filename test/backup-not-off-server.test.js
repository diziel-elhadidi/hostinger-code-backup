'use strict';
// test/backup-not-off-server.test.js — BACKUP-NOT-OFF-SERVER (٢٢ ديسمبر ٢٠٢٦)
// البند: النسخة اليومية بتتعمل وتقعد على نفس السيرفر، والخروج كان بيحصل لما حد برّه يرفعها بإيده.
// التصميم (بعد ما اتأكد إن rclone مش على السيرفر ومفيش اعتماد درايف):
//   • السيرفر: تحقق من sha256 + سطر PENDING_OFFSITE بالمسار والـsha والحجم.
//   • اللي برّه السيرفر: يرفع ويكتب uploaded:true + verified.
// التيست بيشغّل السكربت الحقيقي على مجلد مؤقت، وكمان بيشغّل ops/nightly-delivery.js
// على نفس اللوج عشان يثبت إن الحالة بتتقرا صح في المرحلتين (PENDING ← DELIVERED).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const TOOL = path.join(ROOT, 'ops', 'offsite-push.js');
const DELIVERY = path.join(ROOT, 'ops', 'nightly-delivery.js');
const offsite = require(TOOL);

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) pass++; else fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); };

const tmp = fs.mkdtempSync(path.join(os.homedir(), 'dzoffsite-'));
const arch = path.join(tmp, 'backups-archive');
const dest = path.join(tmp, 'offsite');
const log = path.join(tmp, 'nightly-proof.log');
fs.mkdirSync(arch, { recursive: true });
fs.mkdirSync(dest, { recursive: true });
const NAME = 'dz-2026-12-21-0340.dzbk';
const BODY = Buffer.from('dzbk-test-payload-' + Date.now());
const FILE = path.join(arch, NAME);
fs.writeFileSync(FILE, BODY);
const SHA = crypto.createHash('sha256').update(BODY).digest('hex');
fs.writeFileSync(path.join(arch, 'latest.json'), JSON.stringify({ name: NAME, bytes: BODY.length, sha256: SHA, kid: 'test-key', status: 'ok' }));
// النداءات المباشرة في نفس العملية بتقرا البيئة الحقيقية — نوجهها للمجلد المؤقت
process.env.OFFSITE_DIR = arch; process.env.NIGHTLY_LOG = log; process.env.OFFSITE_CMD = '';

function run(args, env) {
  return cp.spawnSync(process.execPath, [TOOL].concat(args), {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { OFFSITE_DIR: arch, NIGHTLY_LOG: log, OFFSITE_CMD: '' }, env || {}),
    timeout: 60000,
  });
}
function delivery() {
  return cp.spawnSync(process.execPath, [DELIVERY], {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { NIGHTLY_LOG: log, NIGHTLY_DIR: arch }),
    timeout: 60000,
  }).stdout;
}
function proofLines() {
  try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; }
}

(async () => {
  // ---------- ١) قبل أي حاجة: مفيش PENDING مسجّل ----------
  {
    const r = run(['--check']);
    ok('قبل: --check بيرفض (مفيش PENDING)', r.status === 1 && /OFFSITE_NOT_STAGED/.test(String(r.stdout)), { status: r.status, out: String(r.stdout).slice(0, 120) });
    ok('قبل: مفيش سطر إثبات', proofLines().length === 0, proofLines().length);
  }

  // ---------- ٢) السيرفر: تحقق + سطر PENDING_OFFSITE، ومفيش رفع ----------
  {
    const r = run([]);
    ok('سيرفر: كود خروج ٠', r.status === 0, { status: r.status, out: String(r.stdout).slice(0, 160) });
    ok('سيرفر: بيطبع PENDING_OFFSITE', /PENDING_OFFSITE/.test(String(r.stdout)), String(r.stdout).slice(0, 120));
    const lines = proofLines();
    ok('سيرفر: سطر واحد اتكتب', lines.length === 1, lines.length);
    const rec = lines[0] || {};
    ok('سيرفر: السطر فيه المسار الكامل', rec.path === FILE, rec.path);
    ok('سيرفر: السطر فيه الحجم', rec.bytes === BODY.length, rec.bytes);
    ok('سيرفر: السطر فيه sha256 الصح', rec.sha256 === SHA, rec.sha256);
    ok('سيرفر: مفيش uploaded:true (مرفعش حاجة)', rec.uploaded !== true, rec.uploaded);
    ok('سيرفر: مفيش ملف في الوجهة (مفيش رفع)', fs.readdirSync(dest).length === 0, fs.readdirSync(dest));
    const c = run(['--check']);
    ok('سيرفر: --check بقى بيعدّي والرفع لسه مطلوب', c.status === 0 && /uploaded=no/.test(String(c.stdout)), String(c.stdout).slice(0, 120));
  }

  // ---------- ٣) nightly-delivery بيقرا اللوج صح في مرحلة PENDING ----------
  {
    const out = delivery();
    ok('تسليم: الحالة PENDING مش DELIVERED ومش crash', /^PENDING/.test(out), out.slice(0, 120));
    ok('تسليم: بيشوف الملف والـsha مطابق', /file=present/.test(out) && /sha_match=true/.test(out), out.slice(0, 160));
  }

  // ---------- ٤) اللي برّه السيرفر: رفع حقيقي + سطر uploaded+verified ----------
  {
    process.env.OFFSITE_CMD = 'cp -f {file} ' + dest + '/';
    const r = await offsite.upload({ via: 'command' });
    ok('رفع: نجح بأمر حقيقي', r.ok === true && r.via === 'command', r.code || r.via);
    const landed = path.join(dest, NAME);
    ok('رفع: الملف وصل الوجهة برّه المجلد المحلي', fs.existsSync(landed) && fs.readFileSync(landed).equals(BODY), fs.existsSync(landed) ? 'موجود' : 'مفيش');
    const rec = proofLines().slice(-1)[0] || {};
    ok('رفع: سطر uploaded:true + verified', rec.uploaded === true && /offsite:command/.test(String(rec.verified)), rec.verified);
    ok('رفع: النسخة المحلية ما اتمسحتش (دفع مش نقل)', fs.existsSync(FILE), 'محلي');
    const out = delivery();
    ok('تسليم: الحالة بقت DELIVERED بعد الرفع', /^DELIVERED/.test(out), out.slice(0, 120));
  }

  // ---------- ٥) ملف مش مطابق للميتاداتا = وقف في المرحلتين ----------
  {
    fs.writeFileSync(path.join(arch, 'latest.json'), JSON.stringify({ name: NAME, bytes: BODY.length, sha256: 'deadbeef'.repeat(8), kid: 'test-key' }));
    const before = proofLines().length;
    const s = await offsite.stage({});
    ok('تلاعب: stage بيقف بـSHA_MISMATCH', s.ok === false && s.code === 'SHA_MISMATCH', s.code);
    const u = await offsite.upload({ via: 'command' });
    ok('تلاعب: upload بيقف بـSHA_MISMATCH', u.ok === false && u.code === 'SHA_MISMATCH', u.code);
    ok('تلاعب: مفيش سطر إثبات جديد', proofLines().length === before, proofLines().length);
    fs.writeFileSync(path.join(arch, 'latest.json'), JSON.stringify({ name: NAME, bytes: BODY.length, sha256: SHA, kid: 'test-key' }));
  }

  // ---------- ٦) كرون النسخة: السيرفر بيعمل stage بس، والرفع مسار منفصل ----------
  {
    const cron = fs.readFileSync(path.join(ROOT, 'ops', 'nightly-cron.sh'), 'utf8');
    const runBlock = (cron.match(/run\)([\s\S]*?);;/m) || [])[1] || '';
    ok('كرون: run بينادي offsite-push', /ops\/offsite-push\.js/.test(runBlock), runBlock.trim().split('\n').slice(-1)[0]);
    ok('كرون: run مابيدفعش بـ--via (السيرفر ما بيرفعش)', !/offsite-push\.js\s+--via/.test(runBlock), null);
    ok('كرون: فيه مسار --offsite للرفع من برّه', /--offsite\)/.test(cron) && /--via/.test(cron.slice(cron.indexOf('--offsite)'))), null);
    ok('كرون: الـcheck بيفحص الـPENDING', /offsite-push\.js --check/.test(cron), null);
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); process.exit(1); }
  console.log('✓ ' + pass + ' فحص ناجح — BACKUP-NOT-OFF-SERVER');
  process.exit(0);
})().catch((e) => { console.error('✗ استثناء: ' + String((e && e.stack) || e)); process.exit(1); });
