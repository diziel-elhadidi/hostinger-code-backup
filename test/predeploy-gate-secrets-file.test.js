'use strict';
// ============================================================================
// predeploy-gate-secrets-file.test.js — 2026-12-25 (أمر محمد 254491777)
//   أسرار الحارس (SHEET_SYNC_KEY/SHEET_SYNC_URL) تتسجّل على السيرفر في ملف ٠٦٠٠
//   بره الشجرة، والبوابة بتقراها من هناك. ممنوع تكون في جيت.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const SRC = fs.readFileSync(path.join(ROOT, 'scripts', 'predeploy-gate.sh'), 'utf8');
const iSrc = SRC.indexOf('.sheet-guard.env');
const iGuard = SRC.indexOf('step "sheet-guard"');
const iGuardBlock = SRC.indexOf('# ٣) حارس الشيت');
ok(iSrc > 0, '١) البوابة بتقرا $HOME/.sheet-guard.env');
ok(iSrc > 0 && iGuardBlock > 0 && iSrc < iGuardBlock, '٢) القراءة قبل خطوة الحارس');
ok(/set -a; \. "\$HOME\/\.sheet-guard\.env"; set \+a/.test(SRC), '٣) بتصدّر المتغيرات (set -a) مش بتقرا وخلاص');
ok(!/SHEET_SYNC_KEY\s*=\s*[A-Za-z0-9_-]{20,}/.test(SRC), '٤) مفيش قيمة مفتاح مكتوبة في السكربت');
ok(!/SHEET_SYNC_URL\s*=\s*https?:/.test(SRC), '٥) مفيش رابط مكتوب في السكربت');
// سلوكيًا: ملف مؤقت ٠٦٠٠ → source → المتغيرات موجودة، والقيم ما بتتطبعش
const tmp = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-gateenv-'));
fs.writeFileSync(path.join(tmp, '.drill'), '');
const envFile = path.join(tmp, '.sheet-guard.env');
fs.writeFileSync(envFile, 'SHEET_SYNC_URL=https://example.test/api/sheet-export\nSHEET_SYNC_KEY=dummy-value-for-test\n', { mode: 0o600 });
const out = execFileSync('bash', ['-c', 'set -a; . "$1"; set +a; printf "%s %s" "${#SHEET_SYNC_URL}" "${#SHEET_SYNC_KEY}"', '_', envFile]).toString();
ok(out === '37 20', '٦) السلوك: المصدر بيدّي المتغيرين للأمر (أطوال بس)', out);
ok((fs.statSync(envFile).mode & 0o777) === 0o600, '٧) الملف ٠٦٠٠');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')'));
process.exit(fail ? 1 : 0);
