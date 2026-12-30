'use strict';
// test/envguard-testrun.test.js — تشغيل التيستات على السيرفر (٢٢ ديسمبر ٢٠٢٦)
// الحارس بيمنع «كود جوه شجرة برود + بيانات في /tmp» (ops/tmpguard.js). التيست ده بيثبت:
//   ١) القاعدة نفسها شغالة زي ما هي (مش بنلمسها)
//   ٢) ops/test-run.sh بيعمل المسار المسموح فعلًا: نسخة + .dz-test-env + DATA_DIR في /tmp
//   ٣) والنتيجة إن db.js بيفتح قاعدة عادية من النسخة — مش من شجرة برود
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const { tmpRefusedByGuard } = require('../ops/tmpguard');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) pass++; else fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); };

const PROD_CODE = '/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs';

// ---------- ١) الحارس زي ما هو: بيرفض شجرة برود، ويقبل نسخة ----------
ok('حارس: كود برود + بيانات /tmp = مرفوض', tmpRefusedByGuard('/tmp/dz-test-x', PROD_CODE, {}) === true, null);
ok('حارس: نسخة بره domains + بيانات /tmp = مسموح', tmpRefusedByGuard('/tmp/dz-test-x', '/home/u203575446/run/dz', {}) === false, null);
ok('حارس: برود على بيانات برود = مسموح (الحالة الطبيعية)', tmpRefusedByGuard('/home/u203575446/domains/dashboard.diziel.app/ops-data', PROD_CODE, {}) === false, null);
ok('حارس: تيست بيشاور على بيانات برود = مرفوض', tmpRefusedByGuard('/home/u203575446/domains/dashboard.diziel.app/ops-data', '/home/u203575446/run/dz', {}) === true, null);

// ---------- ٢) ops/test-run.sh موجود وبالشكل الصح ----------
const SH = path.join(ROOT, 'ops', 'test-run.sh');
ok('ops/test-run.sh موجود', fs.existsSync(SH), null);
ok('ops/test-run.sh قابل للتنفيذ', (fs.statSync(SH).mode & 0o111) !== 0, (fs.statSync(SH).mode & 0o777).toString(8));
const sh = fs.readFileSync(SH, 'utf8');
ok('بيحط علامة .dz-test-env', /\.dz-test-env/.test(sh), null);
ok('بيستخدم DATA_DIR تحت /tmp', /mktemp -d \/tmp\//.test(sh), null);

// ---------- ٣) تشغيل حقيقي: نسخة + علامة + قاعدة في /tmp + الحارس عدّى ----------
(async () => {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-run-'));
  // ١) النسخ الأول (بيمسح أي ملف في المجلد، فالبروب بعديه)
  const sync = cp.spawnSync('bash', [SH, '--sync-only'], {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { DZ_TEST_RUN_DIR: runDir, DATA_DIR: '' }),
    timeout: 110000,
  });
  const syncOut = String(sync.stdout || '') + String(sync.stderr || '');
  ok('تشغيل: السكربت عمل النسخة', sync.status === 0 && /TEST_RUN_SYNCED/.test(syncOut), { status: sync.status, out: syncOut.slice(0, 200) });
  ok('تشغيل: العلامة .dz-test-env اتحطت في النسخة', fs.existsSync(path.join(runDir, '.dz-test-env')), null);

  // ٢) البروب بعد النسخ، والتشغيل من غير إعادة نسخ
  const probe = path.join(runDir, 'probe-db.js');
  fs.writeFileSync(probe, "const D=require('./db');console.log('DB_OK '+D.DATA_DIR);");
  const r = cp.spawnSync('bash', [SH, '--no-sync', 'probe-db.js'], {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { DZ_TEST_RUN_DIR: runDir, DATA_DIR: '' }),
    timeout: 110000,
  });
  const out = String(r.stdout || '') + String(r.stderr || '');
  ok('تشغيل: مجلد البيانات اللي اطبع تحت /tmp', /TEST_RUN data=\/tmp\//.test(out), (out.match(/TEST_RUN data=[^\n]*/) || [])[0] || '');
  ok('تشغيل: db.js فتح القاعدة من النسخة (الحارس عدّى)', r.status === 0 && /DB_OK \/tmp\//.test(out), { status: r.status, out: out.slice(-300) });
  ok('تشغيل: مفيش منع من الحارس (وضع drill مقبول)', !/تم منع التشغيل/.test(out) && /وضع تدريب/.test(out), out.slice(0, 200));

  fs.rmSync(runDir, { recursive: true, force: true });
  if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); process.exit(1); }
  console.log('✓ ' + pass + ' فحص ناجح — ENVGUARD-TESTRUN');
  process.exit(0);
})().catch((e) => { console.error('✗ استثناء: ' + String((e && e.stack) || e)); process.exit(1); });
