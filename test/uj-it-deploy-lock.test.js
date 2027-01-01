'use strict';
// ============================================================================
// UJ-IT-7 · DEPLOY-NO-LOCK — قفل النشر الواحد
// قبل: ops/deploy-lock.sh مش موجود وdeploy-guarded.sh مابياخدش أي قفل،
//       فرافعتين متزامنتين بيمشوا على نفس الشجرة (الموقع وقع ٥٠٣ أربع دقايق).
// بعد: التانية بتترفض بـDEPLOY_REFUSED_LOCKED وكود ٩، والأولى بتفضل ماسكة.
//   node test/uj-it-deploy-lock.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const LOCK_SH = path.join(ROOT, 'ops', 'deploy-lock.sh');
const DEPLOY = path.join(ROOT, 'ops', 'deploy-guarded.sh');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SRC = 'source "$1" || exit 2\n';

(async () => {
  // ---------- الملف والربط في سكربت النشر ----------
  ok(fs.existsSync(LOCK_SH), 'ops/deploy-lock.sh موجود');
  ok(fs.existsSync(LOCK_SH) && (fs.statSync(LOCK_SH).mode & 0o111) !== 0, 'ops/deploy-lock.sh قابل للتنفيذ (chmod +x)');
  if (!fs.existsSync(LOCK_SH)) { console.log('\nFAILS ' + fails + '/' + checks); process.exit(1); }
  const guard = fs.readFileSync(DEPLOY, 'utf8').split('\n');
  const callLine = guard.findIndex((l) => /deploy_lock_acquire/.test(l) && !/^\s*#/.test(l));
  const cdLine = guard.findIndex((l) => /^cd "\$TREE"/.test(l));
  ok(callLine > 0, 'deploy-guarded.sh بينادي deploy_lock_acquire', 'line=' + (callLine + 1));
  ok(cdLine > 0, 'سكربت النشر بيدخل الشجرة بـcd "$TREE"', 'line=' + (cdLine + 1));
  ok(callLine > 0 && cdLine > 0 && callLine < cdLine, 'القفل بيتاخد قبل أي لمس للشجرة', 'lock@' + (callLine + 1) + ' cd@' + (cdLine + 1));
  const gateLine = guard.findIndex((l) => /order-gate\.sh/.test(l));
  ok(gateLine > 0 && callLine < gateLine, 'القفل بيتاخد قبل بوابة الأمر', 'lock@' + (callLine + 1) + ' gate@' + (gateLine + 1));

  // ---------- السلوك: واحدة ماسكة والتانية بتترفض ----------
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-deploy-lock-'));
  const lockFile = path.join(dir, '.deploy.lock');
  const env = Object.assign({}, process.env, { DEPLOY_LOCK_FILE: lockFile });

  const holder = spawn('bash', ['-c', SRC + 'deploy_lock_acquire || exit $?\necho HELD\nsleep 3', 'bash', LOCK_SH], { env });
  let held = '';
  holder.stdout.on('data', (d) => { held += String(d); });
  const t0 = Date.now();
  while (!/HELD/.test(held) && Date.now() - t0 < 8000) await sleep(50);
  ok(/HELD/.test(held), 'الرفعة الأولى خدت القفل', held.trim() || 'timeout');

  const second = spawnSync('bash', ['-c', SRC + 'deploy_lock_acquire || exit $?\necho ACQUIRED', 'bash', LOCK_SH], { env, encoding: 'utf8' });
  ok(second.status === 9, 'الرفعة التانية اتقفلت بكود ٩', 'status=' + second.status + ' out=' + String(second.stdout || '').trim());
  ok(/DEPLOY_REFUSED_LOCKED/.test(String(second.stdout || '')), 'الرسالة بتقول DEPLOY_REFUSED_LOCKED', String(second.stdout || '').trim());
  ok(!/ACQUIRED/.test(String(second.stdout || '')), 'التانية ما وصلتش لتنفيذ النشر');

  const pidInFile = String(fs.readFileSync(lockFile, 'utf8')).trim();
  ok(/^\d+$/.test(pidInFile), 'ملف القفل فيه pid الرفعة الشغالة', pidInFile);

  await new Promise((r) => holder.on('exit', r));
  ok(true, 'الرفعة الأولى خلصت');

  const third = spawnSync('bash', ['-c', SRC + 'deploy_lock_acquire || exit $?\necho ACQUIRED', 'bash', LOCK_SH], { env, encoding: 'utf8' });
  ok(third.status === 0 && /ACQUIRED/.test(String(third.stdout || '')), 'بعد ما الأولى خلصت، القفل اتفتح للتالية', 'status=' + third.status);

  // ---------- مسار ملف القفل مش جوه الشجرة ----------
  const lockSrc = fs.readFileSync(LOCK_SH, 'utf8');
  ok(/private-backups-diziel/.test(lockSrc), 'الملف الافتراضي للقفل بره الشجرة (private-backups-diziel)');

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nRESULT ' + (checks - fails) + '/' + checks + (fails ? ' FAILS=' + fails : ' ALL PASS'));
  process.exit(fails ? 1 : 0);
})();
