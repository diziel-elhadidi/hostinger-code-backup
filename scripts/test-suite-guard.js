'use strict';
// ============================================================================
// scripts/test-suite-guard.js — حارس البيلد: التيست لازم يعلن فحص واحد على الأقل
// (٣١ ديسمبر ٢٠٢٦) التيست اللي بيطبع «نجح ٠ · فشل ٠» ويخرج بكود ٠ هو شهادة نجاح بلا
// فحص مسجّل. الهارنس بقى يرفض الحالة دي بنفسه، والحارس ده بيفرضها على مستوى السويت كلها:
//   ok + bad > 0  و  exit === 0  لكل ملف، وإلا السويت بترجع ١.
//
// الاستخدام:
//   node scripts/test-suite-guard.js                      # كل test/*.test.js|cjs
//   node scripts/test-suite-guard.js --pattern ui-        # فلتر بالاسم
//   node scripts/test-suite-guard.js --limit 40 --offset 0 --concurrency 4
//   node scripts/test-suite-guard.js --json > guard.json
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const TESTDIR = path.join(ROOT, 'test');

function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}
const pattern = arg('pattern', '');
const limit = Number(arg('limit', '0')) || 0;
const offset = Number(arg('offset', '0')) || 0;
const concurrency = Math.max(1, Number(arg('concurrency', '4')) || 4);
const asJson = process.argv.includes('--json');
const TIMEOUT_MS = Number(arg('timeout', '150')) * 1000;

const listFile = arg('list', '');
function files() {
  if (listFile) return fs.readFileSync(path.resolve(ROOT, listFile), 'utf8').split('\n').map((x) => x.trim()).filter(Boolean).map((f) => path.basename(f));
  return fs.readdirSync(TESTDIR)
    .filter((f) => /\.test\.(c|m)?js$/.test(f))
    .filter((f) => !pattern || f.includes(pattern))
    .sort();
}

// أنماط العدّاد اللي بيطبعها التيست — كلها مقيسة من مخرجات فعلية في الريبو
const PATTERNS = [
  { re: /النتيجة:\s*نجح\s*(\d+)\s*·\s*فشل\s*(\d+)/, kind: 'harness' },
  { re: /COUNTER\s+ok=(\d+)\s+bad=(\d+)/, kind: 'named' },
  { re: /(\d+)\s*passed[\s,/]+(\d+)\s*failed/, kind: 'self' },
  { re: /(\d+)\s*✓\s*\/\s*(\d+)\s*✗/, kind: 'self' },
  { re: /\bPASS\s+(\d+)\s*\/\s*(\d+)/, kind: 'self' },
  { re: /(\d+)\s*ناجح[،,]?\s*(\d+)\s*فاشل/, kind: 'self' },
  { re: /^OK\b[^\n]*?(\d+)\s*\/\s*(\d+)/m, kind: 'self' },
  { re: /\bOK\s+(\d+)\s*\/\s*(\d+)/, kind: 'self' },
  { re: /\bFAIL(?:ED)?\b\s+(\d+)\s*\/\s*(\d+)/, kind: 'self' }
];

function parseCounts(out) {
  let pass = null, bad = null, kind = null;
  for (const p of PATTERNS) {
    const m = out.match(p.re);
    if (m) { pass = Number(m[1]); bad = Number(m[2]); kind = p.kind; }
  }
  // عدّاد السطور المطبوعة — شبكة أمان لما التيست مايطبعش ملخص
  if (pass === null) {
    const tick = (out.match(/^\s*✓/gm) || []).length;
    const cross = (out.match(/^\s*✗/gm) || []).length;
    if (tick || cross) { pass = tick; bad = cross; kind = 'lines'; }
  }
  return { pass, bad, kind };
}

function runOne(file) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [path.join(TESTDIR, file)], { cwd: ROOT, env: process.env });
    let out = '';
    const cap = (b) => { out += String(b); if (out.length > 400000) out = out.slice(-400000); };
    child.stdout.on('data', cap); child.stderr.on('data', cap);
    let timedOut = false;
    const kill = setTimeout(() => { timedOut = true; try { child.kill('SIGKILL'); } catch (e) { } }, TIMEOUT_MS);
    child.on('close', (code) => {
      clearTimeout(kill);
      const { pass, bad, kind } = parseCounts(out);
      const checks = (pass || 0) + (bad || 0);
      // «مش مقيس — المهلة» حاجة تانية خالص عن «فاشل»: التيست اتقتل قبل ما يخلص
      const verdict = timedOut ? 'TIMEOUT' : (code !== 0 ? 'FAIL' : (checks > 0 ? 'PASS' : 'ZERO-CHECKS'));
      resolve({ file, code, pass, bad, kind, checks, verdict, ms: Date.now() - started });
    });
  });
}

(async () => {
  const list = files();
  const slice = list.slice(offset, limit ? offset + limit : undefined);
  const results = [];
  let i = 0;
  const workers = Array.from({ length: Math.min(concurrency, slice.length) }, async () => {
    while (i < slice.length) {
      const f = slice[i++];
      const r = await runOne(f);
      results.push(r);
      if (!asJson) process.stderr.write((r.verdict === 'PASS' ? '.' : (r.verdict === 'ZERO-CHECKS' ? '0' : 'x')));
    }
  });
  await Promise.all(workers);
  results.sort((a, b) => (a.file < b.file ? -1 : 1));
  const summary = {
    total: results.length,
    pass: results.filter((r) => r.verdict === 'PASS').length,
    fail: results.filter((r) => r.verdict === 'FAIL').length,
    zeroChecks: results.filter((r) => r.verdict === 'ZERO-CHECKS').length,
    timeout: results.filter((r) => r.verdict === 'TIMEOUT').length
  };
  if (asJson) {
    process.stdout.write(JSON.stringify({ summary, results }, null, 1) + '\n');
  } else {
    const bad = results.filter((r) => r.verdict !== 'PASS');
    console.log('\n');
    for (const r of bad) console.log(r.verdict.padEnd(12) + r.file + '  exit=' + r.code + ' ok=' + r.pass + ' bad=' + r.bad + ' (' + r.ms + 'ms)');
    console.log('\nTOTAL ' + summary.total + ' · PASS ' + summary.pass + ' · FAIL ' + summary.fail + ' · ZERO-CHECKS ' + summary.zeroChecks);
  }
  process.exit(summary.fail || summary.zeroChecks ? 1 : 0);
})();
