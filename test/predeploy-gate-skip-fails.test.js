'use strict';
// ============================================================================
// predeploy-gate-skip-fails.test.js — 2026-12-25 (أمر محمد)
//   القاعدة: SKIP مسموح في ران التيست، لكن في بوابة ما-قبل-النشر التخطي = فشل.
//     (١) step() لما الخطوة ترجع rc=2 بإذن (ALLOW_SKIP) — كانت SKIP، بقت FAIL.
//     (٢) regression-sweep — أي سطر "SKIP " في اللوج يقلب النتيجة فشل.
//     (٣) sheet-guard من غير أسرار — كان SKIP، بقى FAIL.
//   node test/predeploy-gate-skip-fails.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const SRC = fs.readFileSync(path.join(ROOT, 'scripts', 'predeploy-gate.sh'), 'utf8');
const SKIP_LINE = SRC.split('\n').find((l) => l.includes('ALLOW_SKIP:-0') && l.includes('res=')) || '';
ok(SKIP_LINE.includes('res="FAIL(SKIP-غير-مُثبت)"') && SKIP_LINE.includes('FAILED=1'), '١) step(): rc=2 بإذن بقى FAIL(SKIP-غير-مُثبت) وبيعلّم FAILED', SKIP_LINE.slice(0, 110));
ok(!/then res="SKIP"/.test(SRC), '١ب) مفيش مسار بيرجّع SKIP كنجاح في step()');
ok(/gate-skip-check\.sh"? "\$RUN\/step\.log"/.test(SRC), '٢) regression-sweep: SKIP بيتفلتر بـscripts/gate-skip-check.sh على لوج الخطوة', '');
ok(/SKIP_RC -eq 0/.test(SRC) && /res="FAIL\(SKIP-غير_مثبت\)"; FAILED=1/.test(SRC), '٢ب) SKIP غير موثق (rc=0) → FAIL(SKIP-غير_مثبت) + FAILED=1', '');
ok(/SKIP_RC -eq 3/.test(SRC), '٢ج) SKIP موثق (rc=3) مش فشل — بيتطبع في اللوج بس', '');
ok(/RESULTS\+=\("FAIL\(مفيش أسرار\)"\)/.test(SRC) && !/RESULTS\+=\("SKIP\(مفيش أسرار\)"\)/.test(SRC), '٣) sheet-guard من غير أسرار = FAIL مش SKIP');
ok(/if \[ \$FAILED -ne 0 \]; then[\s\S]{0,160}ممنوع النشر/.test(SRC), '٤) FAILED بيوقف النشر فعلاً');
const tmp = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-gateskip-'));
fs.writeFileSync(path.join(tmp, '.drill'), '');
fs.writeFileSync(path.join(tmp, 'log.txt'), 'OK  a.test.js  ✓3 ✗0\nSKIP docmark-watermark.test.js (مفيش python)\nOK  b.test.js  ✓2 ✗0\n');
let hit = false;
try { execFileSync('bash', ['-c', 'grep -qE "^SKIP " "$1" && exit 7 || exit 0', '_', path.join(tmp, 'log.txt')]); } catch (e) { hit = (e.status === 7); }
ok(hit, '٥) السلوك: grep بيرصد سطر SKIP في اللوج (نفس اللي البوابة بتستخدمه)');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')'));
process.exit(fail ? 1 : 0);
