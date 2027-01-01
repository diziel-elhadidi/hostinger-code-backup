'use strict';
// ============================================================================
// test/deploy-disk-require-skips-comments-1226.test.js — قرار محمد 263318277 (٢٦ ديسمبر ٢٠٢٦):
//   فحص DISK_REQUIRE لازم يتجاهل سطور التعليقات (// و /* */) قبل الـgrep.
//   العيب اللي وقّف نشر 693e0320: تعليق في ops/load-check.js:4 فيه require('./backuparchive')
//   بالحرف ⇒ البوابة قرأته كأنه استدعاء حقيقي ورفضت النشر (DISK_REQUIRE_MISSING).
//   node test/deploy-disk-require-skips-comments-1226.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const P = path.join(__dirname, '..', 'ops-tools', 'deploy.sh');
const src = fs.readFileSync(P, 'utf8');
const m = /# >>> strip-comments >>>([\s\S]*?)# <<< strip-comments <<</.exec(src);
ok(!!m, 'فيه دالة strip_comments في سكربت النشر (بين الماركرز)');
ok(/strip_comments "\$LIVE\/\$f" \| grep -oE/.test(src), 'فحص الـrequire بيقرا من strip_comments مش من الملف الخام');

if (m) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-strip-'));
  const fx = path.join(dir, 'fixture.js');
  fs.writeFileSync(fx, [
    "const a = require('./real');",
    "// require('./commented-line')",
    "/* require('./block-one') */",
    "const b = 1; /* require('./inline-block') */ const c = require('./real2');",
    '/*',
    "  require('./multi-line')",
    '*/',
    "const d = 'http://example.com'; // require('./after-url')",
  ].join('\n'));
  const fnSrc = m[1].trim();
  const script = path.join(dir, 'run.sh');
  fs.writeFileSync(script, '#!/bin/bash\n' + fnSrc + '\nstrip_comments "$1"\n');
  const out = cp.execFileSync('bash', [script, fx], { encoding: 'utf8' });
  const found = (out.match(/require\(\s*'\.\/([^']+)'\s*\)/g) || []).map((s) => s.replace(/^require\(\s*'\.\//, '').replace(/'\s*\)$/, '')).sort();
  ok(JSON.stringify(found) === JSON.stringify(['real', 'real2']), 'التعليقات (// و /* */ أحادية ومتعددة السطور) اتشالت والاستدعاءات الحقيقية فضلت', found);

  const raw = (fs.readFileSync(fx, 'utf8').match(/require\(\s*'\.\/([^']+)'\s*\)/g) || []).length;
  ok(raw > found.length, 'الـgrep الخام كان هيلقط أكتر من كده (وده اللي وقّف النشر قبل كده)', { raw, kept: found.length });
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
}

console.log('\nDEPLOY-DISK-REQUIRE-SKIPS-COMMENTS: ' + (fail ? 'FAILED ' + fail : 'ALL PASS ' + pass));
process.exit(fail ? 1 : 0);
