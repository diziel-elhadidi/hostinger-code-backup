#!/usr/bin/env node
// tools/test-verdict.mjs — العدّاد الرسمي لتيستات الديزل (قاعدة محمد ١، ٢٧ ديسمبر ٢٠٢٦).
//
// المصدر: نتيجة منظمة — exit code + سطر الملخص — مش بحث في نص المخرجات.
// يتحقق: نجاح + فشل + كراش + SKIP = الإجمالي المعلن، وإلا الحكم INVALID.
//
//   node tools/test-verdict.mjs test/foo.test.js [test/bar.test.js ...] [--timeout 90] [--cwd DIR]
//
// الخروج: 0 (الملفات اشتغلت) · 2 (خطأ استخدام). الحكم لكل ملف في السطر بتاعه.
// المخرجات: سطر TSV لكل ملف:
//   file  exit  ok  fail  crash  skip  total  verdict  raw_summary
'use strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const argv = process.argv.slice(2);
const files = argv.filter((a) => !a.startsWith('--') && /\.(m?js|cjs|sh)$/.test(a));
const opt = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
const TIMEOUT = Number(opt('timeout', 90)) * 1000;
const CWD = path.resolve(opt('cwd', process.cwd()));

const stripAnsi = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '');

// يقرا سطر الملخص المنظم. بيرجّع {ok,fail,total,kind,raw} أو null.
function parseSummary(out) {
  const lines = stripAnsi(out).split('\n').map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0 && i >= lines.length - 40; i--) {
    const raw = lines[i];
    // 1) PASSED — ✓36 ✗0   /   FAILED — ✓2 ✗28
    let m = raw.match(/^(PASSED|FAILED)\s*[—\-:]*\s*✓\s*(\d+)\s*✗\s*(\d+)/);
    if (m) return { kind: m[1] === 'PASSED' ? 'PASS' : 'FAIL', ok: +m[2], fail: +m[3], total: +m[2] + +m[3], raw };
    // 2) FAILED 103 — 2/30   (عدد الفاشل/الإجمالي)
    m = raw.match(/^(PASSED|FAILED)\s+\S+\s*[—\-:]*\s*(\d+)\s*\/\s*(\d+)/);
    if (m) {
      const bad = +m[2], tot = +m[3];
      return { kind: m[1] === 'PASSED' ? 'PASS' : 'FAIL', ok: tot - bad, fail: bad, total: tot, raw };
    }
    // 3) نجح 21 · فشل 0
    m = raw.match(/نجح\s*(\d+)\s*[·,]\s*فشل\s*(\d+)/);
    if (m) return { kind: +m[2] === 0 ? 'PASS' : 'FAIL', ok: +m[1], fail: +m[2], total: +m[1] + +m[2], raw };
    // 3b) OK 567 — 29/29 فحص
    m = raw.match(/^(OK)\s+\S+\s*[—\-:]*\s*(\d+)\s*\/\s*(\d+)/);
    if (m) return { kind: +m[2] === +m[3] ? 'PASS' : 'FAIL', ok: +m[2], fail: +m[3] - +m[2], total: +m[3], raw };
    // 4) ALL OK   /   OK — ...
    if (/^ALL OK\b/.test(raw) || /^OK\b/.test(raw)) return { kind: 'PASS', ok: null, fail: 0, total: null, raw };
    // 5) SKIP صريح
    if (/^(SKIPPED|SKIP)\b/.test(raw)) return { kind: 'SKIP', ok: 0, fail: 0, total: null, raw };
  }
  return null;
}

function verdictOf(file) {
  const r = spawnSync(process.execPath, [file], { cwd: CWD, encoding: 'utf8', timeout: TIMEOUT, maxBuffer: 64 * 1024 * 1024 });
  const out = stripAnsi((r.stdout || '') + '\n' + (r.stderr || ''));
  const code = r.status === null ? 'TIMEOUT' : String(r.status);
  const sum = parseSummary(out);
  const crashed = r.status === null || (!sum && (/(TypeError|ReferenceError|SyntaxError|RangeError|Uncaught|Cannot read)/i.test(out) || /^\s*CRASH\b/m.test(out)));

  let ok = sum && sum.ok != null ? sum.ok : '';
  let fail = sum && sum.fail != null ? sum.fail : '';
  let total = sum && sum.total != null ? sum.total : '';
  let crash = 0, skip = 0;
  let verdict;

  if (crashed) { crash = 1; verdict = 'CRASH'; }
  else if (sum && sum.kind === 'SKIP') { skip = 1; verdict = 'SKIP'; }
  else if (sum) {
    // تطابق: نجاح + فشل = الإجمالي المعلن
    if (total !== '' && ok !== '' && (+ok + +fail) !== +total) verdict = 'INVALID';
    else verdict = sum.kind;
  } else {
    // مفيش ملخص منظم ⇒ مفيش حكم من النص (قاعدة ١)
    verdict = 'INVALID';
  }
  // تعارض exit code مع الملخص = INVALID
  if (verdict === 'PASS' && code !== '0') verdict = 'INVALID';
  if (verdict === 'FAIL' && code === '0' && !/FAILED/.test(sum ? sum.raw : '')) verdict = 'INVALID';

  const raw = (sum ? sum.raw : '').replace(/\t/g, ' ');
  return [file, code, ok, fail, crash, skip, total, verdict, raw].join('\t');
}

if (!files.length) { console.error('usage: node tools/test-verdict.mjs <testfile> [...]'); process.exit(2); }
console.log(['file', 'exit', 'ok', 'fail', 'crash', 'skip', 'total', 'verdict', 'raw_summary'].join('\t'));
for (const f of files) console.log(verdictOf(f));
process.exit(0);
